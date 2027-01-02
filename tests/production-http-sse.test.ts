import { launchTestBrowser } from "./test-browser.js";
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { get, request, type IncomingMessage } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "vite";
import { COPILOT_PROFILE } from "../server/providers.js";
import { canonicalGitHubUrl, type RemoteRepository, type RepositorySnapshot, type RepositorySource } from "../server/github-repositories.js";
import { RoomController } from "../server/room.js";
import { FileStore } from "../server/storage.js";
import type { Adapter, Agent, LiveSession, Room } from "../server/types.js";

type JsonResult = { status: number; value: unknown; raw: string };
type SseRecord = { event: string; data: unknown };

class SeedAdapter implements Adapter {
  async probe(): Promise<void> {}
  async prepareWorkspace(root: string, agentId: string): Promise<string> {
    return join(root, "agents", agentId);
  }
  async create(..._args: Parameters<Adapter["create"]>): Promise<LiveSession> {
    throw new Error("The isolated state seeder must not create provider sessions.");
  }
  async resume(..._args: Parameters<Adapter["resume"]>): Promise<LiveSession> {
    throw new Error("The isolated state seeder must not resume provider sessions.");
  }
  async deleteSession(): Promise<void> {}
  async stop(): Promise<void> {}
}

class HistoricalSeedAdapter extends SeedAdapter {
  private nextSession = 0;
  override async create(_workspace: string, _permission: Parameters<Adapter["create"]>[1],
    sessionId?: string): Promise<LiveSession> {
    return {
      sessionId: sessionId ?? `historical-fixture-${++this.nextSession}`,
      async send() {}, async abort() {}, async setWorkingDirectory() {},
      async getUsage() { return { tokens: 0, calls: 0, filesChanged: 0, startedAt: new Date(0).toISOString() }; },
      onEvent() { return () => {}; }, async disconnect() {},
    };
  }
}

async function waitForHistoricalStartup(agent: Agent): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (agent.sessionStartup && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(!agent.sessionStartup, `Historical fixture session did not start: ${agent.name}`);
}

class EventStreamTap {
  readonly records: SseRecord[] = [];
  rawText = "";
  private buffer = "";
  private eventName = "message";
  private dataLines: string[] = [];
  private intentionallyClosed = false;
  private failure: Error | undefined;

  constructor(private readonly response: IncomingMessage) {
    response.setEncoding("utf8");
    response.on("data", chunk => this.consume(String(chunk)));
    response.on("error", error => { if (!this.intentionallyClosed) this.failure = error; });
  }

  private consume(chunk: string): void {
    this.rawText += chunk;
    this.buffer += chunk;
    while (true) {
      const newline = this.buffer.indexOf("\n");
      if (newline < 0) break;
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) {
        if (this.dataLines.length) {
          try {
            this.records.push({ event: this.eventName, data: JSON.parse(this.dataLines.join("\n")) as unknown });
          } catch (error) {
            this.failure = error instanceof Error ? error : new Error(String(error));
          }
        }
        this.eventName = "message";
        this.dataLines = [];
      } else if (line.startsWith(":")) {
        continue;
      } else if (line.startsWith("event:")) {
        this.eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        this.dataLines.push(line.slice(5).trimStart());
      }
    }
  }

  async waitFor(predicate: (record: SseRecord) => boolean, timeoutMs = 5_000): Promise<SseRecord> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.failure) throw this.failure;
      const record = this.records.find(predicate);
      if (record) return record;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out waiting for an SSE event; received ${this.records.length} event(s).`);
  }

  close(): void {
    this.intentionallyClosed = true;
    this.response.destroy();
  }
}

async function unusedPort(): Promise<number> {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  await new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return address.port;
}

function requestJson(port: number, path: string, method: "GET" | "POST", cookie?: string,
  payload?: unknown): Promise<JsonResult> {
  const origin = `http://127.0.0.1:${port}`;
  const body = payload === undefined ? undefined : JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const client = request({
      hostname: "127.0.0.1",
      port,
      path,
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body), origin } : {}),
      },
    }, response => {
      let raw = "";
      response.setEncoding("utf8");
      response.on("data", chunk => { raw += String(chunk); });
      response.on("end", () => {
        let value: unknown;
        try { value = raw ? JSON.parse(raw) as unknown : undefined; }
        catch (error) { reject(error); return; }
        resolve({ status: response.statusCode ?? 0, value, raw });
      });
    });
    client.on("error", reject);
    if (body) client.write(body);
    client.end();
  });
}

async function openEventStream(port: number, cookie: string): Promise<EventStreamTap> {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const client = get(`http://127.0.0.1:${port}/api/events`, { headers: { cookie } }, resolve);
    client.on("error", reject);
  });
  assert.equal(response.statusCode, 200);
  return new EventStreamTap(response);
}

function stateFrom(value: unknown): Room {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  return value as Room;
}

test("production HTTP/SSE native observations do not create managed employees or grant authority", {
  timeout: 180_000,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "production-native-observation-"));
  const environment = {
    PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: root, TMPDIR: join(root, "tmp"),
    HAPPYMACHINES_CODEX_HOME: join(root, "codex"), GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  };
  let serverProcess: ChildProcess | undefined;
  let stream: EventStreamTap | undefined;
  let serverOutput = "";
  try {
    await mkdir(join(root, "tmp"), { recursive: true });
    await mkdir(join(root, ".local/worktrees"), { recursive: true });
    await mkdir(join(root, "workspace"), { recursive: true });
    await writeFile(join(root, "workspace/.deskbound-workspace"), "Synthetic observation fixture\n");
    const workspace = await realpath(join(root, "workspace"));
    await Promise.all([
      cp("server", join(root, "server"), { recursive: true }),
      cp("shared", join(root, "shared"), { recursive: true }),
      cp("agent-inc-live/src/room.ts", join(root, "agent-inc-live/src/room.ts")),
      cp("agent-inc/game", join(root, "agent-inc/game"), { recursive: true }),
      cp(".nvmrc", join(root, ".nvmrc")),
      cp("package.json", join(root, "package.json")),
      symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir"),
    ]);
    await build({ logLevel: "silent", build: { outDir: join(root, "dist"), emptyOutDir: true } });
    await writeFile(join(root, "server/sdk.ts"),
      await readFile(new URL("./fixtures/fake-sdk-adapter.mjs", import.meta.url), "utf8"));
    execFileSync("git", ["init", "-q", "--template=/dev/null", root], { env: environment });
    execFileSync("git", ["-C", root, "remote", "add", "origin", "https://github.com/example/example.git"],
      { env: environment });
    const statePath = join(root, ".local/room-state.json");
    const seed = await RoomController.open(new SeedAdapter(), new FileStore(statePath), workspace,
      join(root, ".local/worktrees"), undefined, undefined, undefined, undefined, undefined, undefined, true);
    await seed.completeProviderEntryProfile(COPILOT_PROFILE);
    await seed.close();
    const port = await unusedPort();
    const denyNetwork = fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url));
    serverProcess = spawn(process.execPath, ["--import", "tsx", "--import", denyNetwork,
      join(root, "server/main.ts"), "--workspace", workspace, "--state", statePath,
      "--port", String(port), "--manual-provider-startup"], {
      cwd: root, env: environment, stdio: ["ignore", "pipe", "pipe"],
    });
    serverProcess.stdout!.on("data", chunk => { serverOutput += String(chunk); });
    serverProcess.stderr!.on("data", chunk => { serverOutput += String(chunk); });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start: ${serverOutput}`)), 12_000);
      serverProcess!.on("exit", (code, signal) => {
        clearTimeout(timeout);
        reject(new Error(`Server exited before ready (${code ?? signal}): ${serverOutput}`));
      });
      serverProcess!.stdout!.on("data", chunk => {
        if (!String(chunk).includes("HappyMachines SDK office:")) return;
        clearTimeout(timeout);
        resolve();
      });
    });
    const cookie = await new Promise<string>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/`, response => {
        response.resume();
        const header = response.headers["set-cookie"]?.[0];
        header ? resolve(header.split(";")[0]!) : reject(new Error("Missing session cookie."));
      }).on("error", reject);
    });
    stream = await openEventStream(port, cookie);
    await stream.waitFor(record => record.event === "message");
    const activated = await requestJson(port, "/api/ceo-activate", "POST", cookie, {});
    assert.equal(activated.status, 200, activated.raw);
    const initial = stateFrom(activated.value);
    const agentId = initial.ceoAgentId;
    assert.ok(agentId);
    const readyDeadline = Date.now() + 10_000;
    let ready = initial;
    while (Date.now() < readyDeadline && !ready.agents.some(agent =>
      agent.id === agentId && agent.sessionConnection === "ready")) {
      await new Promise(resolve => setTimeout(resolve, 25));
      ready = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    }
    assert.ok(ready.agents.some(agent => agent.id === agentId && agent.sessionConnection === "ready"));
    let sent = await requestJson(port, "/api/send", "POST", cookie,
      { agentId, prompt: "fixture-native-observation" });
    while (sent.status === 422 && sent.raw.includes("not active in the office") && Date.now() < readyDeadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
      sent = await requestJson(port, "/api/send", "POST", cookie,
        { agentId, prompt: "fixture-native-observation" });
    }
    assert.equal(sent.status, 200, sent.raw);
    const observed = await stream.waitFor(record => record.event === "message" &&
      !!(record.data as Room).nativeWorkers?.some(worker =>
        worker.workerId === "fixture-native-worker" && worker.status === "working"), 10_000);
    const observedState = stateFrom(observed.data);
    assert.deepEqual(observedState.agents.map(agent => [agent.id, agent.sessionId, agent.repository]),
      ready.agents.map(agent => [agent.id, agent.sessionId, agent.repository]));
    assert.deepEqual(observedState.personas?.map(persona => persona.id), initial.personas?.map(persona => persona.id));
    assert.deepEqual(observedState.assignments?.map(assignment => assignment.id), initial.assignments?.map(assignment => assignment.id));
    for (const [path, body] of [
      ["/api/create", { deskIndex: 1, profile: { name: "Synthetic coworker" } }],
      ["/api/send", { agentId: "fixture-native-worker", prompt: "Try to direct the observed worker" }],
      ["/api/persona-project", { personaId: "fixture-native-worker", fullName: "Synthetic/project", choice: "write" }],
      ["/api/meeting-integration-publish", { meetingId: "fixture-native-worker" }],
    ] as const) {
      const denied = await requestJson(port, path, "POST", cookie, body);
      assert.equal(denied.status, 422, `${path} unexpectedly granted authority: ${denied.raw}`);
    }
    const released = await stream.waitFor(record => record.event === "message" &&
      !!(record.data as Room).nativeWorkers?.some(worker =>
        worker.workerId === "fixture-native-worker" && worker.status === "released"), 10_000);
    assert.equal(stateFrom(released.data).nativeWorkforceHistory?.observedDepartures, 1);
    const afterDenials = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    assert.deepEqual(afterDenials.personas?.map(persona => persona.repositoryPolicies),
      ready.personas?.map(persona => persona.repositoryPolicies));
    assert.deepEqual(afterDenials.projects, ready.projects);
    const stopped = await requestJson(port, "/api/stop", "POST", cookie, { agentId });
    assert.equal(stopped.status, 200, stopped.raw);
    const teamProbe = await requestJson(port, "/api/send", "POST", cookie,
      { agentId, prompt: "fixture-check-team-tool" });
    assert.equal(teamProbe.status, 200, teamProbe.raw);
    const teamProbeResult = await stream.waitFor(record => record.event === "message" &&
      !!(record.data as Room).agents.find(agent => agent.id === agentId)?.messages.some(message =>
        message.content === "Fixture team tool unavailable."), 10_000);
    assert.ok(!stateFrom(teamProbeResult.data).agents.find(agent => agent.id === agentId)?.messages.some(message =>
      message.content === "Fixture team tool available."));
  } finally {
    stream?.close();
    if (serverProcess?.exitCode === null && serverProcess.signalCode === null) {
      serverProcess.kill("SIGTERM");
      await Promise.race([
        once(serverProcess, "exit"),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Isolated server did not stop: ${serverOutput}`)), 8_000)),
      ]);
    }
    await rm(root, { recursive: true, force: true });
  }
});

test("production HTTP/SSE reconnect replays and redacts historical manager output", {
  timeout: 180_000,
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "production-http-sse-"));
  const tempEnvironment = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: root,
    TMPDIR: join(root, "tmp"),
    HAPPYMACHINES_CODEX_HOME: join(root, "codex"),
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  };
  const fixtureSecret = "synthetic-sse-canary-9a7f";
  let serverProcess: ChildProcess | undefined;
  let firstStream: EventStreamTap | undefined;
  let reconnectStream: EventStreamTap | undefined;
  let serverOutput = "";
  try {
    await mkdir(join(root, "tmp"), { recursive: true });
    await mkdir(join(root, ".local"), { recursive: true });
    await mkdir(join(root, "workspace"), { recursive: true });
    await mkdir(join(root, ".local/worktrees"), { recursive: true });
    await mkdir(join(root, "tests/fixtures"), { recursive: true });
    await writeFile(join(root, "workspace/.deskbound-workspace"), "Synthetic HTTP/SSE fixture\n");
    const workspace = await realpath(join(root, "workspace"));
    await Promise.all([
      cp("server", join(root, "server"), { recursive: true }),
      cp("shared", join(root, "shared"), { recursive: true }),
      cp("agent-inc-live/src/room.ts", join(root, "agent-inc-live/src/room.ts")),
      cp("agent-inc/game", join(root, "agent-inc/game"), { recursive: true }),
      cp("tests/fixtures/deny-provider-fetch.mjs", join(root, "tests/fixtures/deny-provider-fetch.mjs"), { recursive: true }),
      cp(".nvmrc", join(root, ".nvmrc")),
      cp("package.json", join(root, "package.json")),
      symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir"),
    ]);
    await build({ logLevel: "silent", build: { outDir: join(root, "dist"), emptyOutDir: true } });
    await writeFile(join(root, "server/sdk.ts"),
      await readFile(new URL("./fixtures/fake-sdk-adapter.mjs", import.meta.url), "utf8"));
    execFileSync("git", ["init", "-q", "--template=/dev/null", root], { env: tempEnvironment });
    execFileSync("git", ["-C", root, "remote", "add", "origin", "https://github.com/example/example.git"],
      { env: tempEnvironment });

    const statePath = join(root, ".local", "room-state.json");
    const seedRoom = await RoomController.open(new HistoricalSeedAdapter(), new FileStore(statePath),
      workspace, join(root, ".local/worktrees"), undefined,
      undefined, undefined, undefined, undefined, undefined, true);
    await seedRoom.completeProviderEntryProfile(COPILOT_PROFILE);
    for (const [desk, name] of [[1, "Synthetic coworker"], [2, "Synthetic Beta"],
      [3, "Synthetic Gamma"], [4, "Synthetic Delta"]] as const) {
      const historicalAgent = await seedRoom.create(desk, {
        name, workingStyle: "Test fixture", instructions: "Use only synthetic fixture behavior.",
      });
      await waitForHistoricalStartup(historicalAgent);
    }
    await seedRoom.close();

    const port = await unusedPort();
    const denyNetwork = fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url));
    serverProcess = spawn(process.execPath, [
      "--import", "tsx",
      "--import", denyNetwork,
      join(root, "server/main.ts"),
      "--workspace", workspace,
      "--state", statePath,
      "--port", String(port),
      "--manual-provider-startup",
    ], {
      cwd: root,
      env: { ...tempEnvironment, HAPPYMACHINES_FIXTURE_API_KEY: fixtureSecret },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProcess.stdout!.on("data", chunk => { serverOutput += String(chunk); });
    serverProcess.stderr!.on("data", chunk => { serverOutput += String(chunk); });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start: ${serverOutput}`)), 12_000);
      serverProcess!.on("exit", (code, signal) => {
        clearTimeout(timeout);
        reject(new Error(`Server exited before ready (${code ?? signal}): ${serverOutput}`));
      });
      serverProcess!.stdout!.on("data", chunk => {
        if (!String(chunk).includes("HappyMachines SDK office:")) return;
        clearTimeout(timeout);
        resolve();
      });
    });

    const cookie = await new Promise<string>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/`, response => {
        response.resume();
        const header = response.headers["set-cookie"]?.[0];
        header ? resolve(header.split(";")[0]!) : reject(new Error("Missing isolated server session cookie."));
      }).on("error", reject);
    });

    firstStream = await openEventStream(port, cookie);
    const initialRecord = await firstStream.waitFor(record => record.event === "message");
    const initialState = stateFrom(initialRecord.data);
    assert.equal(initialState.providerEntry, "complete");
    const initialRevision = initialState.revision ?? 0;

    const agentId = initialState.agents.find(agent => agent.name === "Synthetic coworker")?.id;
    assert.ok(agentId);
    assert.notEqual(agentId, initialState.ceoAgentId, "historical manager is not the CEO");
    const reconnected = await requestJson(port, "/api/retry", "POST", cookie, { agentId });
    assert.equal(reconnected.status, 200, reconnected.raw);
    const readyDeadline = Date.now() + 5_000;
    let readyState = stateFrom(reconnected.value);
    while (Date.now() < readyDeadline && !readyState.agents.some(agent => agent.id === agentId && agent.sessionConnection === "ready")) {
      await new Promise(resolve => setTimeout(resolve, 25));
      readyState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    }
    assert.ok(readyState.agents.some(agent => agent.id === agentId && agent.sessionConnection === "ready"),
      `Synthetic session did not become ready: ${serverOutput}`);

    const beforeSend = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    assert.ok((beforeSend.revision ?? 0) > initialRevision);
    const sendDeadline = Date.now() + 5_000;
    let sent = await requestJson(port, "/api/send", "POST", cookie, {
      agentId, prompt: "Run the synthetic stream fixture.",
    });
    while (sent.status === 422 && sent.raw.includes("not active in the office") && Date.now() < sendDeadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
      sent = await requestJson(port, "/api/send", "POST", cookie, {
        agentId, prompt: "Run the synthetic stream fixture.",
      });
    }
    assert.equal(sent.status, 200, sent.raw);

    const pending = await firstStream.waitFor(record => {
      if (record.event !== "stream-message" || !record.data || typeof record.data !== "object") return false;
      const message = (record.data as { message?: { pending?: boolean } }).message;
      return message?.pending === true;
    });
    const pendingMessage = (pending.data as { message: { content: string; pending: boolean } }).message;
    assert.equal(pendingMessage.content, "", "the reconnect draft is intentionally empty until the redacted final output");
    const firstStreamRaw = firstStream.rawText;
    firstStream.close();
    firstStream = undefined;

    reconnectStream = await openEventStream(port, cookie);
    const reconnectRecord = await reconnectStream.waitFor(record => record.event === "message");
    const reconnectState = stateFrom(reconnectRecord.data);
    assert.ok((reconnectState.revision ?? 0) > initialRevision, "reconnect receives a newer saved room snapshot");
    const replay = await reconnectStream.waitFor(record => {
      if (record.event !== "stream-message" || !record.data || typeof record.data !== "object") return false;
      const message = (record.data as { message?: { pending?: boolean } }).message;
      return message?.pending === true;
    });
    const replayMessage = (replay.data as { message: { content: string; pending: boolean } }).message;
    assert.equal(replayMessage.pending, true);
    assert.equal(replayMessage.content, "");

    const completedDeadline = Date.now() + 5_000;
    let completedState = reconnectState;
    while (Date.now() < completedDeadline) {
      completedState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      const agent = completedState.agents.find(item => item.id === agentId);
      const final = agent?.messages.slice().reverse().find(message => message.role === "assistant" && !message.pending);
      if (final?.content.includes("[redacted]")) break;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const completedAgent = completedState.agents.find(item => item.id === agentId);
    const finalMessage = completedAgent?.messages.slice().reverse().find(message => message.role === "assistant" && !message.pending);
    assert.ok(finalMessage, `Final assistant message was not saved: ${serverOutput}`);
    assert.ok(finalMessage.content.includes("[redacted]"), `Expected redaction in final provider output: ${serverOutput}`);
    assert.ok(!finalMessage.content.includes(fixtureSecret));
    assert.ok((completedState.revision ?? 0) > (reconnectState.revision ?? 0), "the final output advances persisted state");
    assert.ok(!JSON.stringify(completedState).includes(fixtureSecret));
    assert.ok(!firstStreamRaw.includes(fixtureSecret));
    assert.ok(!reconnectStream.rawText.includes(fixtureSecret));
    assert.doesNotMatch(serverOutput, /Provider network access is disabled/);

    const secondAgentId = initialState.agents.find(agent => agent.name === "Synthetic Beta")?.id;
    assert.ok(secondAgentId);
    const secondCreated = await requestJson(port, "/api/retry", "POST", cookie, { agentId: secondAgentId });
    assert.equal(secondCreated.status, 200, secondCreated.raw);
    const secondReadyDeadline = Date.now() + 5_000;
    let secondReadyState = stateFrom(secondCreated.value);
    while (Date.now() < secondReadyDeadline &&
      !secondReadyState.agents.some(agent => agent.id === secondAgentId && agent.sessionConnection === "ready")) {
      await new Promise(resolve => setTimeout(resolve, 25));
      secondReadyState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    }
    assert.ok(secondReadyState.agents.some(agent => agent.id === secondAgentId && agent.sessionConnection === "ready"));

    const browser = await launchTestBrowser();
    const browserErrors: string[] = [];
    try {
      const firstContext = await browser.newContext();
      const firstPage = await firstContext.newPage();
      firstPage.on("pageerror", error => browserErrors.push(error.message));
      await firstPage.goto(`http://127.0.0.1:${port}/`);
      await firstPage.locator(".ceo-chat-button").waitFor({ state: "visible", timeout: 15_000 });
      assert.equal((await requestJson(port, "/api/send", "POST", cookie,
        { agentId, prompt: "fixture-hold: independent root alpha" })).status, 200);
      assert.equal((await requestJson(port, "/api/send", "POST", cookie,
        { agentId: secondAgentId, prompt: "Complete independent root beta." })).status, 200);
      const betaDeadline = Date.now() + 8_000;
      while (Date.now() < betaDeadline) {
        const state = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
        if (state.tasks?.some(task => task.agentId === secondAgentId && task.status === "completed")) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.equal((await requestJson(port, "/api/stop", "POST", cookie, { agentId })).status, 200);
      await firstContext.close();

      const secondContext = await browser.newContext();
      const reopenedPage = await secondContext.newPage();
      reopenedPage.on("pageerror", error => browserErrors.push(error.message));
      await reopenedPage.goto(`http://127.0.0.1:${port}/`);
      const finalState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      const alphaTask = finalState.tasks?.find(task => task.agentId === agentId && task.goal.includes("independent root alpha"));
      const betaTask = finalState.tasks?.find(task => task.agentId === secondAgentId && task.goal.includes("independent root beta"));
      assert.equal(alphaTask?.status, "cancelled", "stopping Alpha cancels only Alpha's root");
      assert.equal(betaTask?.status, "completed", "Beta's independent root survives client close and reopen");
      assert.deepEqual(browserErrors, []);
      await secondContext.close();
    } finally {
      await browser.close();
    }

    const reconnectHistoricalAgent = async (deskIndex: number, name: string) => {
      const historical = initialState.agents.find(agent => agent.deskIndex === deskIndex && agent.name === name);
      assert.ok(historical);
      const result = await requestJson(port, "/api/retry", "POST", cookie, { agentId: historical.id });
      assert.equal(result.status, 200, result.raw);
      const id = stateFrom(result.value).agents.find(agent => agent.deskIndex === deskIndex)?.id;
      assert.ok(id);
      const readyDeadline = Date.now() + 5_000;
      let state = stateFrom(result.value);
      while (Date.now() < readyDeadline &&
        !state.agents.some(agent => agent.id === id && agent.sessionConnection === "ready")) {
        await new Promise(resolve => setTimeout(resolve, 25));
        state = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      assert.ok(state.agents.some(agent => agent.id === id && agent.sessionConnection === "ready"));
      return id;
    };
    await reconnectHistoricalAgent(3, "Synthetic Gamma");
    await reconnectHistoricalAgent(4, "Synthetic Delta");
    const companyBrowser = await launchTestBrowser();
    const companyBrowserErrors: string[] = [];
    try {
      const companyContext = await companyBrowser.newContext();
      const companyPage = await companyContext.newPage();
      companyPage.on("pageerror", error => companyBrowserErrors.push(error.message));
      await companyPage.goto(`http://127.0.0.1:${port}/`);
      const alphaPrompt = `fixture-ceo:alpha:${fixtureSecret.slice(-6)}`;
      assert.equal((await requestJson(port, "/api/send", "POST", cookie, { agentId, prompt: alphaPrompt })).status, 200);
      const alphaRootDeadline = Date.now() + 5_000;
      let alphaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      while (Date.now() < alphaRootDeadline &&
        !alphaState.workItems?.some(item => item.agentId === agentId && item.goal.includes(alphaPrompt))) {
        await new Promise(resolve => setTimeout(resolve, 25));
        alphaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      const alphaRoot = alphaState.workItems?.find(item => item.agentId === agentId && item.goal.includes(alphaPrompt));
      assert.ok(alphaRoot, "the historical manager root persists in production room state");
      while (Date.now() < alphaRootDeadline && !alphaState.tasks?.some(task =>
        task.id === alphaRoot.runIds[0] && task.status === "completed")) {
        await new Promise(resolve => setTimeout(resolve, 25));
        alphaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      assert.ok(alphaState.tasks?.some(task => task.id === alphaRoot.runIds[0] && task.status === "completed"));

      const betaPrompt = `fixture-ceo:beta:${fixtureSecret.slice(-4)}`;
      assert.equal((await requestJson(port, "/api/send", "POST", cookie, { agentId, prompt: betaPrompt })).status, 200);
      const betaDeadline = Date.now() + 8_000;
      let betaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      let betaRoot = betaState.workItems?.find(item => item.agentId === agentId && item.goal.includes(betaPrompt));
      while (Date.now() < betaDeadline && (!betaRoot || !betaState.tasks?.some(task =>
        task.handoffFromTaskId === betaRoot!.runIds[0] && task.status === "completed"))) {
        await new Promise(resolve => setTimeout(resolve, 25));
        betaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
        betaRoot = betaState.workItems?.find(item => item.agentId === agentId && item.goal.includes(betaPrompt));
      }
      assert.ok(betaRoot);
      assert.ok(betaState.tasks?.some(task => task.handoffFromTaskId === betaRoot!.runIds[0] && task.status === "completed"),
        "Beta's delegated task completes independently");

      assert.equal((await requestJson(port, "/api/team-stop", "POST", cookie, { workItemId: alphaRoot.id })).status, 200);
      const stopDeadline = Date.now() + 8_000;
      let stoppedState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      const alphaDescendantStopped = () => stoppedState.tasks?.some(task =>
        task.handoffFromTaskId === alphaRoot.runIds[0] && task.status === "cancelled") ?? false;
      while (Date.now() < stopDeadline && !alphaDescendantStopped()) {
        await new Promise(resolve => setTimeout(resolve, 25));
        stoppedState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      assert.ok(stoppedState.workItems?.find(item => item.id === alphaRoot.id)?.orchestrationCancelledAt,
        `Alpha cancellation was not persisted; CEO UI: ${(await companyPage.locator("body").innerText()).slice(-2_000)}`);
      const savedAlpha = stoppedState.workItems?.find(item => item.id === alphaRoot.id);
      assert.ok(savedAlpha?.orchestrationCancelledAt, "stopping Alpha cancels only that CEO orchestration root");
      assert.ok(alphaDescendantStopped(), `Alpha descendants were not cancelled: ${JSON.stringify({
        tasks: stoppedState.tasks?.map(task => ({ id: task.id, status: task.status, handoffFromTaskId: task.handoffFromTaskId })),
        workItems: stoppedState.workItems?.map(item => ({ id: item.id, goal: item.goal,
          root: item.orchestrationRootWorkItemId, runIds: item.runIds })),
      })}`);
      assert.ok(stoppedState.tasks?.some(task => task.handoffFromTaskId === betaRoot!.runIds[0] && task.status === "completed"),
        "stopping Alpha leaves Beta's delegated task completed");
      assert.deepEqual(companyBrowserErrors, []);
      await companyContext.close();
    } finally {
      await companyBrowser.close();
    }
  } finally {
    firstStream?.close();
    reconnectStream?.close();
    if (serverProcess?.exitCode === null && serverProcess.signalCode === null) {
      serverProcess.kill("SIGTERM");
      await Promise.race([
        once(serverProcess, "exit"),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Isolated server did not stop cleanly: ${serverOutput}`)), 8_000)),
      ]);
    }
    await rm(root, { recursive: true, force: true });
  }
});

test("historical non-CEO research delivery, review and fake publication use production HTTP handlers", {
  timeout: 240_000,
}, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "production-company-review-")));
  const workspace = join(root, "workspace");
  const worktreeRoot = join(root, ".local", "worktrees");
  const statePath = join(root, ".local", "room-state.json");
  const tempEnvironment = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: root,
    TMPDIR: join(root, "tmp"),
    HAPPYMACHINES_CODEX_HOME: join(root, "codex"),
    GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
  };
  const repoFullName = "Synthetic/production-e2e";
  let room: RoomController | undefined;
  let serverProcess: ChildProcess | undefined;
  let browser: import("playwright-core").Browser | undefined;
  let serverOutput = "";
  const browserRequests: string[] = [];
  const fakeCommandLog = join(root, ".local", "fake-publish.log");
  const fakeGhState = join(root, ".local", "fake-gh-created");
  const fakeStageLog = join(root, ".local", "fake-company-stages.log");
  const runGit = (directory: string, ...args: string[]) =>
    execFileSync("git", ["-C", directory, ...args], { encoding: "utf8" }).trim();
  const commit = (directory: string, message: string) => runGit(directory, "-c", "user.name=Fixture",
    "-c", "user.email=fixture@example.test", "commit", "-qm", message);
  try {
    await mkdir(join(root, "tmp"), { recursive: true });
    await mkdir(join(root, ".local"), { recursive: true });
    await mkdir(workspace, { recursive: true });
    await mkdir(join(root, "tests", "fixtures"), { recursive: true });
    execFileSync("git", ["init", "-q", "--template=/dev/null", root], { env: tempEnvironment });
    runGit(root, "remote", "add", "origin", canonicalGitHubUrl("Synthetic/app-harness"));
    await writeFile(join(workspace, ".deskbound-workspace"), "Synthetic production review fixture\n");
    await writeFile(join(workspace, "README.md"), "Isolated production-server review fixture.\n");
    execFileSync("git", ["init", "-q", "-b", "main", workspace], { env: tempEnvironment });
    runGit(workspace, "add", ".deskbound-workspace", "README.md");
    commit(workspace, "Initialize isolated review repository");
    runGit(workspace, "remote", "add", "origin", canonicalGitHubUrl(repoFullName));

    const repository: RemoteRepository = {
      fullName: repoFullName, url: canonicalGitHubUrl(repoFullName), defaultBranch: "main",
      privacy: "public", sizeKiB: 4,
    };
    const repositorySource: RepositorySource = {
      async lookup(hint) {
        assert.ok(hint.toLowerCase().includes(repoFullName.toLowerCase()));
        return [repository];
      },
      async provision(repo): Promise<RepositorySnapshot> {
        return { fullName: repo.fullName, path: workspace, url: repo.url, ref: repo.defaultBranch,
          commit: runGit(workspace, "rev-parse", "HEAD"), privacy: repo.privacy, fetchedAt: Date.now() };
      },
      async verify() {},
    };
    room = await RoomController.open(new HistoricalSeedAdapter(), new FileStore(statePath), workspace, worktreeRoot, repositorySource,
      undefined, undefined, undefined, undefined, undefined, true);
    await room.completeProviderEntryProfile(COPILOT_PROFILE);
    const [verifiedRepository] = await room.lookupProject(repoFullName);
    assert.ok(verifiedRepository);
    await room.addProject(verifiedRepository, true, true);
    for (const [desk, name, access] of [
      [1, "Synthetic Review Manager", "edit"], [2, "Synthetic Review Engineer", "edit"],
      [3, "Synthetic Review Quality", "edit"], [4, "Synthetic Review Research", "read"],
    ] as const) {
      const historicalAgent = await room.create(desk, {
        name, workingStyle: "Synthetic fixture teammate", instructions: "Use only the isolated fixture.",
        project: { fullName: repoFullName, access },
      });
      await waitForHistoricalStartup(historicalAgent);
    }
    await room.close();
    room = undefined;

    const bin = join(root, "bin");
    await mkdir(bin, { recursive: true });
    const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    await writeFile(join(bin, "git"), `#!/bin/sh
if [ "$1" = "-C" ] && [ "$3" = "push" ]; then
  printf 'git push intercepted\\n' >> "$HAPPYMACHINES_FIXTURE_EXEC_LOG"
  exit 0
fi
clone=
destination=
for arg do
  if [ "$arg" = "clone" ]; then clone=yes; fi
  if [ -n "$clone" ]; then destination="$arg"; fi
done
if [ -n "$clone" ]; then
  printf 'git clone intercepted\\n' >> "$HAPPYMACHINES_FIXTURE_EXEC_LOG"
  "${realGit}" clone --local "$HAPPYMACHINES_FIXTURE_REPO_PATH" "$destination" || exit $?
  exec "${realGit}" -C "$destination" remote set-url origin "$HAPPYMACHINES_FIXTURE_REPO_URL"
fi
exec "${realGit}" "$@"
`, { mode: 0o755 });
    await writeFile(join(bin, "gh"), `#!/bin/sh
printf 'gh %s %s intercepted\\n' "$1" "$2" >> "$HAPPYMACHINES_FIXTURE_EXEC_LOG"
if [ "$1" != "pr" ]; then exit 2; fi
case "$2" in
  list)
    if [ -f "$HAPPYMACHINES_FIXTURE_GH_STATE" ]; then
      head=$("${realGit}" -C "$PWD" rev-parse HEAD) || exit 1
      printf '[{"url":"https://github.com/${repoFullName}/pull/42","headRefOid":"%s","isCrossRepository":false}]' "$head"
    else
      printf '[]'
    fi
    ;;
  create) touch "$HAPPYMACHINES_FIXTURE_GH_STATE" ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });

    await Promise.all([
      cp("server", join(root, "server"), { recursive: true }),
      cp("shared", join(root, "shared"), { recursive: true }),
      cp("agent-inc-live/src/room.ts", join(root, "agent-inc-live/src/room.ts")),
      cp("agent-inc/game", join(root, "agent-inc/game"), { recursive: true }),
      cp("tests/fixtures/deny-provider-fetch.mjs", join(root, "tests/fixtures/deny-provider-fetch.mjs")),
      cp(".nvmrc", join(root, ".nvmrc")),
      cp("package.json", join(root, "package.json")),
      symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"), "dir"),
    ]);
    await build({ logLevel: "silent", build: { outDir: join(root, "dist"), emptyOutDir: true } });
    await writeFile(join(root, "server/sdk.ts"),
      await readFile(new URL("./fixtures/fake-sdk-adapter.mjs", import.meta.url), "utf8"));

    const port = await unusedPort();
    const denyNetwork = fileURLToPath(new URL("./fixtures/deny-provider-fetch.mjs", import.meta.url));
    serverProcess = spawn(process.execPath, [
      "--import", "tsx",
      "--import", denyNetwork,
      join(root, "server/main.ts"),
      "--workspace", workspace,
      "--state", statePath,
      "--port", String(port),
      "--manual-provider-startup",
    ], {
      cwd: root,
      env: { ...tempEnvironment, PATH: `${bin}:${tempEnvironment.PATH}`,
        HAPPYMACHINES_FIXTURE_EXEC_LOG: fakeCommandLog, HAPPYMACHINES_FIXTURE_GH_STATE: fakeGhState,
        HAPPYMACHINES_FIXTURE_STAGE_LOG: fakeStageLog, HAPPYMACHINES_FIXTURE_GITHUB_REPO: repoFullName,
        HAPPYMACHINES_FIXTURE_REPO_PATH: workspace, HAPPYMACHINES_FIXTURE_REPO_URL: canonicalGitHubUrl(repoFullName) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProcess.stdout!.on("data", chunk => { serverOutput += String(chunk); });
    serverProcess.stderr!.on("data", chunk => { serverOutput += String(chunk); });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Server did not start: ${serverOutput}`)), 12_000);
      serverProcess!.on("exit", (code, signal) => {
        clearTimeout(timeout);
        reject(new Error(`Server exited before ready (${code ?? signal}): ${serverOutput}`));
      });
      serverProcess!.stdout!.on("data", chunk => {
        if (!String(chunk).includes("HappyMachines SDK office:")) return;
        clearTimeout(timeout);
        resolve();
      });
    });

    const cookie = await new Promise<string>((resolve, reject) => {
      get(`http://127.0.0.1:${port}/`, response => {
        response.resume();
        const header = response.headers["set-cookie"]?.[0];
        header ? resolve(header.split(";")[0]!) : reject(new Error("Missing isolated production-server session cookie."));
      }).on("error", reject);
    });
    const reconnectReadyAgent = async (deskIndex: number, name: string): Promise<Agent> => {
      const before = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      const historical = before.agents.find(agent => agent.deskIndex === deskIndex && agent.name === name);
      assert.ok(historical, `${name} was preserved from the historical office.`);
      assert.notEqual(historical.id, before.ceoAgentId);
      const created = await requestJson(port, "/api/retry", "POST", cookie, { agentId: historical.id });
      assert.equal(created.status, 200, created.raw);
      let state = stateFrom(created.value);
      const createdAgent = state.agents.find(agent => agent.deskIndex === deskIndex);
      assert.ok(createdAgent, `${name} was reconnected through the production HTTP route.`);
      const readyDeadline = Date.now() + 10_000;
      while (Date.now() < readyDeadline &&
        !state.agents.some(agent => agent.id === createdAgent.id && agent.sessionConnection === "ready")) {
        await new Promise(resolve => setTimeout(resolve, 25));
        state = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      assert.ok(state.agents.some(agent => agent.id === createdAgent.id && agent.sessionConnection === "ready"),
        `${name} synthetic session did not become ready: ${JSON.stringify(state.agents.find(agent => agent.id === createdAgent.id))}\n${serverOutput}`);
      return state.agents.find(agent => agent.id === createdAgent.id)!;
    };
    const manager = await reconnectReadyAgent(1, "Synthetic Review Manager");
    const engineer = await reconnectReadyAgent(2, "Synthetic Review Engineer");
    const quality = await reconnectReadyAgent(3, "Synthetic Review Quality");
    const researcher = await reconnectReadyAgent(4, "Synthetic Review Research");
    const post = async (path: string, body: object) => {
      const result = await requestJson(port, path, "POST", cookie, body);
      assert.equal(result.status, 200, result.raw);
      return stateFrom(result.value);
    };
    for (const agent of [manager, engineer, quality]) {
      await post("/api/persona-project", { personaId: agent.id, fullName: repoFullName, choice: "write" });
    }
    await post("/api/persona-project", { personaId: researcher.id, fullName: repoFullName, choice: "read" });
    await post("/api/team-concurrency", { value: 1 });
    await post("/api/persona-delegation-team", {
      personaId: manager.id, memberIds: [engineer.id, quality.id, researcher.id],
    });
    const goal = `fixture-ceo:delivery:prod-e2e for an isolated production review in ${repoFullName}.`;

    browser = await launchTestBrowser();
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) browserRequests.push(url.pathname);
    });
    page.on("pageerror", error => { browserRequests.push(`pageerror:${error.message}`); });
    await page.goto(`http://127.0.0.1:${port}/`);
    await post("/api/send", { agentId: manager.id, prompt: goal });
    const stageDeadline = Date.now() + 30_000;
    let deliveryState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    let sourceTask = deliveryState.tasks?.find(task => task.agentId === manager.id && task.goal === goal);
    const deliveryComplete = () => {
      const currentTask = deliveryState.tasks?.find(task => task.agentId === manager.id && task.goal === goal);
      const currentMeeting = currentTask && deliveryState.meetings?.find(item => item.sourceTaskId === currentTask.id);
      const ownerTasks = currentMeeting?.owners.map(owner =>
        owner.taskId ? deliveryState.tasks?.find(task => task.id === owner.taskId) : undefined);
      return currentMeeting?.status === "completed" &&
        ownerTasks?.length === 3 && ownerTasks.every(task => task?.status === "completed");
    };
    while (Date.now() < stageDeadline && !deliveryComplete()) {
      await new Promise(resolve => setTimeout(resolve, 25));
      deliveryState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      const currentSourceTask = deliveryState.tasks?.find(task => task.agentId === manager.id && task.goal === goal);
      sourceTask = currentSourceTask;
    }
    assert.ok(deliveryComplete(), `Production-server research → engineering → quality did not finish: ${JSON.stringify({
      tasks: deliveryState.tasks?.map(task => ({ id: task.id, agentId: task.agentId, goal: task.goal,
        status: task.status, access: task.repositoryAccess, repository: task.repository, branch: task.branch, error: task.error })),
      meetings: deliveryState.meetings?.map(item => ({ id: item.id, sourceTaskId: item.sourceTaskId, status: item.status,
        integrationWorktree: item.integrationWorktree && {
          branch: item.integrationWorktree.branch, branchCommits: item.integrationWorktree.branchCommits,
        },
        owners: item.owners.map(owner => ({ agentId: owner.agentId, status: owner.status, dependsOn: owner.dependsOn,
          taskId: owner.taskId, waitingReason: owner.waitingReason })) })),
      agents: deliveryState.agents.map(agent => ({ id: agent.id, name: agent.name, phase: agent.phase,
        connection: agent.sessionConnection, access: agent.repository?.scope })),
      project: deliveryState.projects?.map(item => ({ repository: item.repository.fullName,
        sharedRead: item.sharedRead, sharedWrite: item.sharedWrite })),
      managerPolicy: deliveryState.personas?.find(persona => persona.id === manager.id)?.repositoryPolicies,
      serverOutput,
    })}`);
    assert.ok(sourceTask);
    const meeting = deliveryState.meetings?.find(item => item.sourceTaskId === sourceTask.id);
    assert.ok(meeting);
    const ownerTask = (agentId: string) => {
      const id = meeting!.owners.find(owner => owner.agentId === agentId)?.taskId;
      return deliveryState.tasks!.find(task => task.id === id)!;
    };
    const researchTask = ownerTask(researcher.id);
    const implementationTask = ownerTask(engineer.id);
    const qualityTask = ownerTask(quality.id);
    assert.equal(researchTask.status, "completed");
    assert.equal(researchTask.repositoryAccess, "read");
    assert.equal(researchTask.branch, undefined, "read-only research has no edit branch");
    assert.equal(implementationTask.repositoryAccess, "edit");
    assert.equal(qualityTask.repositoryAccess, "edit");
    assert.deepEqual(meeting.owners.find(owner => owner.agentId === engineer.id)?.dependsOn, [researcher.id]);
    assert.deepEqual(meeting.owners.find(owner => owner.agentId === quality.id)?.dependsOn, [engineer.id]);
    const researchAssignment = deliveryState.assignments!.find(assignment => assignment.id === researchTask.assignmentId)!;
    assert.ok(researchAssignment.messages.some(message =>
      message.content.includes("Fixture baseline: README.md identifies the isolated production-server review fixture.")));
    assert.deepEqual((await readFile(fakeStageLog, "utf8")).trim().split("\n"), ["research", "engineering", "quality"],
      "the real production scheduler dispatched each dependent stage in order");
    const ownerTasks = [implementationTask, qualityTask];
    assert.equal(meeting.owners.length, 3);

    const createIntegration = await page.evaluate(async meetingId => {
      const response = await fetch("/api/meeting-integration-create", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }),
      });
      return { status: response.status, text: await response.text() };
    }, meeting.id);
    assert.equal(createIntegration.status, 200, createIntegration.text);
    const beforeReviewPublish = await page.evaluate(async meetingId => {
      const response = await fetch("/api/meeting-integration-publish", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }),
      });
      return { status: response.status, text: await response.text() };
    }, meeting.id);
    assert.notEqual(beforeReviewPublish.status, 200, "production publish handler rejects an unreviewed exact tree");
    assert.match(beforeReviewPublish.text, /no longer ready to publish/);
    for (const task of ownerTasks) {
      const diff = await page.evaluate(async taskId => {
        const response = await fetch("/api/task-diff", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId }),
        });
        return { status: response.status, value: await response.json() };
      }, task.id);
      assert.equal(diff.status, 200);
      assert.equal(diff.value.available, true);
      const review = await page.evaluate(async payload => {
        const response = await fetch("/api/task-review", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        return { status: response.status, text: await response.text() };
      }, { taskId: task.id, decision: "accepted", criteria: task.reviewCriteria?.map(() => "met") ?? [],
        note: "", requestId: randomUUID(), version: diff.value });
      assert.equal(review.status, 200, review.text);
    }
    const afterReview = stateFrom(await page.evaluate(async () => {
      const response = await fetch("/api/state");
      if (!response.ok) throw new Error(`Could not read the reviewed fixture state (${response.status}).`);
      return response.json();
    }));
    for (const ownerTask of ownerTasks) {
      const reviewedTask = afterReview.tasks?.find(task => task.id === ownerTask.id);
      assert.equal(reviewedTask?.humanReview?.decision, "accepted");
      assert.equal(reviewedTask?.humanReview?.reviewedCommit, reviewedTask?.diffSnapshot?.headCommit,
        "the production UI records acceptance against the exact saved branch commit");
    }

    const preview = await page.evaluate(async meetingId => {
      const response = await fetch("/api/meeting-integration-preview", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }),
      });
      return { status: response.status, text: await response.text() };
    }, meeting.id);
    assert.equal(preview.status, 200, preview.text);
    const publish = await page.evaluate(async meetingId => {
      const response = await fetch("/api/meeting-integration-publish", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }),
      });
      return { status: response.status, text: await response.text() };
    }, meeting.id);
    assert.equal(publish.status, 200, publish.text);
    await context.close();

    const reopenedContext = await browser.newContext();
    const reopenedPage = await reopenedContext.newPage();
    reopenedPage.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) browserRequests.push(url.pathname);
    });
    reopenedPage.on("pageerror", error => { browserRequests.push(`pageerror:${error.message}`); });
    await reopenedPage.goto(`http://127.0.0.1:${port}/`);
    const publishedState = stateFrom(await reopenedPage.evaluate(async () => {
      const response = await fetch("/api/state");
      if (!response.ok) throw new Error(`Could not read the reopened fixture state (${response.status}).`);
      return response.json();
    }));
    const published = publishedState.meetings?.find(item => item.id === meeting.id)?.integrationWorktree;
    assert.equal(published?.pullRequestUrl, `https://github.com/${repoFullName}/pull/42`);
    assert.ok(published?.commit);
    const publishedTree = runGit(published!.path, "rev-parse", "HEAD^{tree}");
    assert.equal(publishedTree, published!.mergedTree, "the published commit tree is the exact combined tree that was reviewed");
    assert.deepEqual(runGit(published!.path, "ls-tree", "--name-only", `${publishedTree}:docs`).split("\n").sort(),
      ["synthetic-implementation.md", "synthetic-quality.md"],
      "the reviewed delivery contains both dependent worktree changes");
    assert.ok(browserRequests.includes("/api/task-review"));
    assert.ok(browserRequests.includes("/api/task-diff"));
    assert.ok(browserRequests.includes("/api/meeting-integration-create"));
    assert.ok(browserRequests.includes("/api/meeting-integration-preview"));
    assert.ok(browserRequests.includes("/api/meeting-integration-publish"));
    assert.ok(!browserRequests.some(path => path.startsWith("pageerror:")), browserRequests.join("\n"));
    const intercepted = await readFile(fakeCommandLog, "utf8");
    assert.match(intercepted, /git clone intercepted/);
    assert.match(intercepted, /git push intercepted/);
    assert.match(intercepted, /gh pr list intercepted/);
    assert.match(intercepted, /gh pr create intercepted/);
    assert.doesNotMatch(serverOutput, /Provider network access is disabled/);
    await reopenedContext.close();
  } finally {
    await room?.close();
    await browser?.close();
    if (serverProcess?.exitCode === null && serverProcess.signalCode === null) {
      serverProcess.kill("SIGTERM");
      await Promise.race([
        once(serverProcess, "exit"),
        new Promise((_, reject) => setTimeout(() => reject(new Error(`Isolated review server did not stop cleanly: ${serverOutput}`)), 8_000)),
      ]);
    }
    await rm(root, { recursive: true, force: true });
  }
});
