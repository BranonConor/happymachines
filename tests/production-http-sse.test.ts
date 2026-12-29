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
import { RoomController } from "../server/room.js";
import { FileStore } from "../server/storage.js";
import type { Adapter, LiveSession, Room } from "../server/types.js";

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
