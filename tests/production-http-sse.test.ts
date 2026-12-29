import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { get, request, type IncomingMessage } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { COPILOT_PROFILE } from "../server/providers.js";
import { canonicalGitHubUrl, type RemoteRepository, type RepositorySnapshot, type RepositorySource } from "../server/github-repositories.js";
import { RoomController } from "../server/room.js";
import { FileStore } from "../server/storage.js";
import type { Adapter, Agent, AgentRuntimeEvent, LiveSession, Room } from "../server/types.js";
import { TEAM_FOLLOWUP_PROMPT, TEAM_RECAP_PROMPT } from "../shared/team-recap.js";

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

class ReviewSeedSession implements LiveSession {
  private readonly listeners = new Set<(event: AgentRuntimeEvent) => void>();
  constructor(readonly sessionId: string) {}
  async send(prompt: string, taskId?: string): Promise<void> {
    if (!prompt.includes(TEAM_RECAP_PROMPT) && !prompt.includes(TEAM_FOLLOWUP_PROMPT)) return;
    queueMicrotask(() => {
      this.emit(fixtureEvent("assistant.message", { content: "Synthetic fixture recap complete." }, taskId));
      this.emit(fixtureEvent("session.idle", {}, taskId));
    });
  }
  async abort(): Promise<void> {}
  async setWorkingDirectory(): Promise<void> {}
  async getUsage(): Promise<{ tokens: number; calls: number; filesChanged: number; startedAt: string }> {
    return { tokens: 0, calls: 0, filesChanged: 0, startedAt: new Date().toISOString() };
  }
  onEvent(handler: (event: AgentRuntimeEvent) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }
  emit(event: AgentRuntimeEvent): void {
    for (const listener of this.listeners) listener(event);
  }
  async disconnect(): Promise<void> { this.listeners.clear(); }
}

class ReviewSeedAdapter implements Adapter {
  readonly sessions = new Map<string, ReviewSeedSession>();
  async probe(): Promise<void> {}
  async prepareWorkspace(root: string, agentId: string): Promise<string> {
    const workspace = join(root, "agents", agentId);
    await mkdir(workspace, { recursive: true });
    return workspace;
  }
  async create(...args: Parameters<Adapter["create"]>): Promise<LiveSession> {
    const sessionId = args[2] ?? `review-seed-${this.sessions.size + 1}`;
    const session = new ReviewSeedSession(sessionId);
    this.sessions.set(sessionId, session);
    return session;
  }
  async resume(id: string): Promise<LiveSession> {
    const session = this.sessions.get(id) ?? new ReviewSeedSession(id);
    this.sessions.set(id, session);
    return session;
  }
  async deleteSession(id: string): Promise<void> { this.sessions.delete(id); }
  async stop(): Promise<void> {}
}

const fixtureEvent = (type: string, data: Record<string, unknown> = {}, taskId?: string): AgentRuntimeEvent =>
  ({ type, data, ...(taskId ? { taskId } : {}) }) as AgentRuntimeEvent;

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

test("production HTTP/SSE reconnect replays fresh state and redacts synthetic provider output", {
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
    const seedRoom = await RoomController.open(new SeedAdapter(), new FileStore(statePath),
      workspace, join(root, ".local/worktrees"), undefined,
      undefined, undefined, undefined, undefined, undefined, true);
    await seedRoom.completeProviderEntryProfile(COPILOT_PROFILE);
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

    const created = await requestJson(port, "/api/create", "POST", cookie, {
      deskIndex: 0,
      profile: { name: "Synthetic coworker", workingStyle: "Test fixture", instructions: "Use only synthetic fixture behavior." },
    });
    assert.equal(created.status, 200, created.raw);
    const createdState = stateFrom(created.value);
    const agentId = createdState.agents[0]?.id;
    assert.ok(agentId);
    const readyDeadline = Date.now() + 5_000;
    let readyState = createdState;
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

    const secondCreated = await requestJson(port, "/api/create", "POST", cookie, {
      deskIndex: 1,
      profile: { name: "Synthetic Beta", workingStyle: "Test fixture", instructions: "Use only synthetic fixture behavior." },
    });
    assert.equal(secondCreated.status, 200, secondCreated.raw);
    const secondAgentId = stateFrom(secondCreated.value).agents.find(agent => agent.deskIndex === 1)?.id;
    assert.ok(secondAgentId);
    const secondReadyDeadline = Date.now() + 5_000;
    let secondReadyState = stateFrom(secondCreated.value);
    while (Date.now() < secondReadyDeadline &&
      !secondReadyState.agents.some(agent => agent.id === secondAgentId && agent.sessionConnection === "ready")) {
      await new Promise(resolve => setTimeout(resolve, 25));
      secondReadyState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
    }
    assert.ok(secondReadyState.agents.some(agent => agent.id === secondAgentId && agent.sessionConnection === "ready"));

    const chrome = process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
    const browser = await chromium.launch({ executablePath: chrome, headless: true });
    const browserErrors: string[] = [];
    try {
      const firstContext = await browser.newContext();
      const firstPage = await firstContext.newPage();
      firstPage.on("pageerror", error => browserErrors.push(error.message));
      await firstPage.goto(`http://127.0.0.1:${port}/`);
      await firstPage.getByRole("button", { name: "Manage agents" }).waitFor({ state: "visible", timeout: 15_000 });
      await firstPage.getByRole("button", { name: "Manage agents" }).click();
      await firstPage.getByRole("button", { name: "Open Synthetic coworker conversation" }).click();
      await firstPage.getByRole("textbox", { name: "Message" }).fill("fixture-hold: independent root alpha");
      await firstPage.getByRole("button", { name: "Send message" }).click();
      await firstPage.getByRole("button", { name: "Stop agent response" }).waitFor({ state: "visible", timeout: 5_000 });

      await firstPage.getByRole("button", { name: "Close conversation" }).click();
      await firstPage.getByRole("button", { name: "Manage agents" }).click();
      await firstPage.getByRole("button", { name: "Open Synthetic Beta conversation" }).click();
      await firstPage.getByRole("textbox", { name: "Message" }).fill("Complete independent root beta.");
      await firstPage.getByRole("button", { name: "Send message" }).click();
      await firstPage.getByText(/Synthetic fixture completed/).waitFor({ state: "visible", timeout: 8_000 });

      await firstPage.getByRole("button", { name: "Close conversation" }).click();
      await firstPage.getByRole("button", { name: "Manage agents" }).click();
      await firstPage.getByRole("button", { name: "Open Synthetic coworker conversation" }).click();
      await firstPage.getByRole("button", { name: "Stop agent response" }).click();
      await firstContext.close();

      const secondContext = await browser.newContext();
      const reopenedPage = await secondContext.newPage();
      reopenedPage.on("pageerror", error => browserErrors.push(error.message));
      await reopenedPage.goto(`http://127.0.0.1:${port}/`);
      await reopenedPage.getByRole("button", { name: "Manage agents" }).waitFor({ state: "visible", timeout: 15_000 });
      await reopenedPage.getByRole("button", { name: "Manage agents" }).click();
      await reopenedPage.getByRole("button", { name: "Open Synthetic Beta conversation" }).click();
      await reopenedPage.getByText(/Synthetic fixture completed/).waitFor({ state: "visible", timeout: 5_000 });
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

    const companyMode = await requestJson(port, "/api/company-experience", "POST", cookie, {
      mode: "ceo", ceoAgentId: agentId,
    });
    assert.equal(companyMode.status, 200, companyMode.raw);
    const createCoworker = async (deskIndex: number, name: string) => {
      const result = await requestJson(port, "/api/create", "POST", cookie, {
        deskIndex,
        profile: { name, workingStyle: "Test fixture", instructions: "Use only synthetic fixture behavior." },
      });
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
    await createCoworker(2, "Synthetic Gamma");
    await createCoworker(3, "Synthetic Delta");
    const companyBrowser = await chromium.launch({ executablePath: chrome, headless: true });
    const companyBrowserErrors: string[] = [];
    try {
      const companyContext = await companyBrowser.newContext();
      const companyPage = await companyContext.newPage();
      companyPage.on("pageerror", error => companyBrowserErrors.push(error.message));
      await companyPage.goto(`http://127.0.0.1:${port}/`);
      const manageAgents = companyPage.getByRole("button", { name: "Manage agents" });
      if (await manageAgents.isVisible().catch(() => false)) {
        await manageAgents.click();
        await companyPage.getByRole("button", { name: "Open Synthetic coworker conversation" }).click();
      }
      const alphaPrompt = `fixture-ceo:alpha:${fixtureSecret.slice(-6)}`;
      await companyPage.getByRole("textbox", { name: "Message" }).fill(alphaPrompt);
      await companyPage.getByRole("button", { name: "Send message" }).click();
      await companyPage.getByText("Synthetic alpha root was delegated.").waitFor({ state: "visible", timeout: 10_000 });
      const alphaRootDeadline = Date.now() + 5_000;
      let alphaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      while (Date.now() < alphaRootDeadline &&
        !alphaState.workItems?.some(item => item.agentId === agentId && item.goal.includes(alphaPrompt))) {
        await new Promise(resolve => setTimeout(resolve, 25));
        alphaState = stateFrom((await requestJson(port, "/api/state", "GET", cookie)).value);
      }
      const alphaRoot = alphaState.workItems?.find(item => item.agentId === agentId && item.goal.includes(alphaPrompt));
      assert.ok(alphaRoot, "the CEO root persists in production room state");

      const betaPrompt = `fixture-ceo:beta:${fixtureSecret.slice(-4)}`;
      await companyPage.getByRole("textbox", { name: "Message" }).fill(betaPrompt);
      await companyPage.getByRole("button", { name: "Send message" }).click();
      await companyPage.getByText("Synthetic beta root was delegated.").waitFor({ state: "visible", timeout: 10_000 });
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

      await companyPage.getByRole("button", { name: /^Team update:/ }).click();
      const alphaUpdate = companyPage.locator("li").filter({ hasText: alphaPrompt });
      await alphaUpdate.getByRole("button", { name: "Stop team request" }).click();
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

test("production browser review and fake publication use isolated production HTTP handlers", {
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
  const adapter = new ReviewSeedAdapter();
  let room: RoomController | undefined;
  let serverProcess: ChildProcess | undefined;
  let browser: import("playwright-core").Browser | undefined;
  let serverOutput = "";
  const browserRequests: string[] = [];
  const fakeCommandLog = join(root, ".local", "fake-publish.log");
  const fakeGhState = join(root, ".local", "fake-gh-created");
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
    room = await RoomController.open(adapter, new FileStore(statePath), workspace, worktreeRoot, repositorySource,
      undefined, undefined, undefined, undefined, undefined, true);
    await room.completeProviderEntryProfile(COPILOT_PROFILE);
    const waitFor = async (predicate: () => boolean, description: string, timeoutMs = 12_000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline && !predicate()) await new Promise(resolve => setTimeout(resolve, 20));
      assert.ok(predicate(), `Timed out waiting for ${description}.`);
    };
    const createReadyAgent = async (deskIndex: number, name: string): Promise<Agent> => {
      const agent = await room!.create(deskIndex, {
        name, workingStyle: "Synthetic fixture teammate", instructions: "Use only the isolated fixture.",
      });
      await waitFor(() => room!.state.agents.some(item => item.id === agent.id &&
        item.sessionConnection === "ready"), `${name} to become ready`);
      return agent;
    };
    const [verifiedRepository] = await room.lookupProject(repoFullName);
    assert.ok(verifiedRepository);
    await room.addProject(verifiedRepository, true, true);
    const manager = await createReadyAgent(0, "Synthetic Review Manager");
    const engineer = await createReadyAgent(1, "Synthetic Review Engineer");
    const quality = await createReadyAgent(2, "Synthetic Review Quality");
    for (const agent of [manager, engineer, quality]) await room.setPersonaProject(agent.id, repoFullName, "write");
    await room.setTeamConcurrency(1);
    await room.setDelegationTeam(manager.id, [engineer.id, quality.id]);
    await room.setCompanyExperience("ceo", manager.id);
    const goal = `Coordinate an isolated production review in ${repoFullName}.`;
    await room.send(manager.id, goal);
    const sourceTask = room.state.tasks?.find(task => task.agentId === manager.id && task.status === "running");
    assert.ok(sourceTask);
    const managerSession = adapter.sessions.get(manager.sessionId);
    const engineerSession = adapter.sessions.get(engineer.sessionId);
    const qualitySession = adapter.sessions.get(quality.sessionId);
    assert.ok(managerSession && engineerSession && qualitySession);
    await room.proposeTeamWork(manager.id, {
      rationale: "Complete a dependent synthetic implementation and quality pass for production-route verification.",
      tasks: [
        { brief: "Add the synthetic implementation note.", suggestedAgentId: engineer.id, repositoryAccess: "edit",
          successCriteria: ["The implementation note is committed on the isolated branch."] },
        { brief: "Add the synthetic quality note after implementation.", suggestedAgentId: quality.id, repositoryAccess: "edit",
          dependsOn: [1], successCriteria: ["The quality note is committed after implementation."] },
      ],
    });
    managerSession.emit(fixtureEvent("session.idle", {}, sourceTask.id));
    await waitFor(() => !!room!.state.meetings?.some(meeting => meeting.sourceTaskId === sourceTask.id),
      "the delegated handoff");
    await waitFor(() => !!room!.state.meetings?.find(item => item.sourceTaskId === sourceTask.id)?.owners[0]?.taskId,
      "the implementation owner task");
    const meeting = room.state.meetings!.find(item => item.sourceTaskId === sourceTask.id)!;
    const waitForOwner = async (agentId: string, label: string) => {
      await waitFor(() => {
        const owner = room!.state.meetings?.find(item => item.id === meeting.id)?.owners.find(item => item.agentId === agentId);
        const task = owner?.taskId ? room!.state.tasks?.find(item => item.id === owner.taskId) : undefined;
        return !!task?.branch;
      }, `${label} edit worktree`);
      const owner = room!.state.meetings!.find(item => item.id === meeting.id)!.owners.find(item => item.agentId === agentId)!;
      const task = room!.state.tasks!.find(item => item.id === owner.taskId)!;
      const ownerGrant = await room!.taskReviewGrant(task.id, task.branch);
      if (!ownerGrant?.worktree) throw new Error(`${label} did not retain an Edit worktree.`);
      return { owner, task, worktree: ownerGrant.worktree };
    };
    const implementation = await waitForOwner(engineer.id, "implementation");
    await mkdir(join(implementation.worktree.path, "docs"), { recursive: true });
    await writeFile(join(implementation.worktree.path, "docs", "synthetic-implementation.md"),
      "Synthetic implementation evidence from the isolated production-handler fixture.\n");
    runGit(implementation.worktree.path, "add", "docs/synthetic-implementation.md");
    commit(implementation.worktree.path, "Add synthetic implementation note");
    engineerSession.emit(fixtureEvent("assistant.message", { content: "Committed the synthetic implementation note." }, implementation.task.id));
    engineerSession.emit(fixtureEvent("session.idle", {}, implementation.task.id));
    const qualityWork = await waitForOwner(quality.id, "quality");
    await mkdir(join(qualityWork.worktree.path, "docs"), { recursive: true });
    await writeFile(join(qualityWork.worktree.path, "docs", "synthetic-quality.md"),
      "Synthetic quality evidence after the implementation dependency completed.\n");
    runGit(qualityWork.worktree.path, "add", "docs/synthetic-quality.md");
    commit(qualityWork.worktree.path, "Add synthetic quality note");
    qualitySession.emit(fixtureEvent("assistant.message", { content: "Committed the synthetic quality note." }, qualityWork.task.id));
    qualitySession.emit(fixtureEvent("session.idle", {}, qualityWork.task.id));
    managerSession.emit(fixtureEvent("assistant.message", { content: "The isolated task is ready for human review." }, sourceTask.id));
    await waitFor(() => room!.state.meetings?.find(item => item.id === meeting.id)?.status === "completed" &&
      !!room!.state.meetings?.find(item => item.id === meeting.id)?.integrationWorktree,
    "the completed handoff and combined review branch");
    const ownerTasks = [implementation.task, qualityWork.task];
    assert.ok(ownerTasks.every(task => task.status === "completed"), "both dependent work items complete before review");
    assert.equal(room.state.meetings!.find(item => item.id === meeting.id)?.integrationWorktree?.branchCommits.length, 2);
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
        HAPPYMACHINES_FIXTURE_EXEC_LOG: fakeCommandLog, HAPPYMACHINES_FIXTURE_GH_STATE: fakeGhState },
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

    const chrome = process.platform === "darwin"
      ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) browserRequests.push(url.pathname);
    });
    page.on("pageerror", error => { browserRequests.push(`pageerror:${error.message}`); });
    await page.goto(`http://127.0.0.1:${port}/`);
    const manageAgents = page.getByRole("button", { name: "Manage agents" });
    if (await manageAgents.isVisible().catch(() => false)) {
      await manageAgents.click();
      await page.getByRole("button", { name: `Open ${manager.name} conversation` }).click();
    }

    const beforeReviewPublish = await page.evaluate(async meetingId => {
      const response = await fetch("/api/meeting-integration-publish", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingId }),
      });
      return { status: response.status, text: await response.text() };
    }, meeting.id);
    assert.notEqual(beforeReviewPublish.status, 200, "production publish handler rejects an unreviewed exact tree");
    assert.match(beforeReviewPublish.text, /no longer ready to publish/);
    for (const reviewer of [engineer, quality]) {
      await page.getByRole("button", { name: "Show work details" }).first().click();
      await page.getByRole("button", { name: `Review ${reviewer.name}'s changes` }).click({ timeout: 15_000 });
      await page.getByRole("button", { name: "Open task branch" }).click({ timeout: 10_000 });
      await page.getByRole("button", { name: "Review result" }).click({ timeout: 10_000 });
      await page.getByRole("combobox", { name: "Review check 1" }).click();
      await page.getByRole("option", { name: "Met" }).click();
      await page.getByRole("button", { name: "Accept result" }).click();
      await page.getByRole("status").filter({ hasText: "Result accepted" }).waitFor({ state: "visible", timeout: 10_000 });
      await page.getByRole("button", { name: "Back to chat" }).click();
      const returnToCeo = page.getByRole("button", { name: "Return to CEO" });
      if (await returnToCeo.isVisible()) await returnToCeo.click();
      const backToManager = page.getByRole("button", { name: `Back to ${manager.name}` });
      if (await backToManager.isVisible()) await backToManager.click();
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

    await page.getByRole("button", { name: /^Team update:/ }).click({ timeout: 15_000 });
    await page.getByRole("button", { name: `Open handoff for ${goal}` }).click({ timeout: 15_000 });
    await page.getByRole("button", { name: "Check team changes" }).click({ timeout: 15_000 });
    await page.getByText("Ready to publish").waitFor({ state: "visible", timeout: 15_000 });
    await page.getByRole("button", { name: "Publish team pull request" }).click();
    await page.getByText("Team work published").waitFor({ state: "visible", timeout: 15_000 });
    await context.close();

    const reopenedContext = await browser.newContext();
    const reopenedPage = await reopenedContext.newPage();
    reopenedPage.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) browserRequests.push(url.pathname);
    });
    reopenedPage.on("pageerror", error => { browserRequests.push(`pageerror:${error.message}`); });
    await reopenedPage.goto(`http://127.0.0.1:${port}/`);
    await reopenedPage.getByRole("button", { name: /^Team update:/ }).click({ timeout: 15_000 });
    await reopenedPage.getByRole("button", { name: `Open handoff for ${goal}` }).click({ timeout: 15_000 });
    await reopenedPage.getByText("Team work published").waitFor({ state: "visible", timeout: 10_000 });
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
    assert.ok(browserRequests.includes("/api/meeting-integration-preview"));
    assert.ok(browserRequests.includes("/api/meeting-integration-publish"));
    assert.ok(!browserRequests.some(path => path.startsWith("pageerror:")), browserRequests.join("\n"));
    const intercepted = await readFile(fakeCommandLog, "utf8");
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
