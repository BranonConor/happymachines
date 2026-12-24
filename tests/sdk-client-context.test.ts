import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CopilotClient, type CopilotSession, type ResumeSessionConfig, type SessionConfig } from "@github/copilot-sdk";
import { SdkAdapter, type CopilotClientRouting } from "../server/sdk.js";
import { COPILOT_PROFILE, type ModelProfile } from "../server/providers.js";
import { WebSearch } from "../server/web-search.js";
import { RoomController } from "../server/room.js";
import { FileStore } from "../server/storage.js";

type EventHandler = (event: { type: string; data: { content?: string; message?: string } }) => void;

class FixtureClient extends CopilotClient {
  readonly calls: string[] = [];
  readonly token: string;
  readonly sessionConfigs: (SessionConfig | ResumeSessionConfig | undefined)[] = [];
  startGate?: Promise<void>;
  startError?: Error;
  stopError?: Error;
  accountModels = [{ id: "fixture-model", name: "Fixture model" }];

  constructor(readonly context: string) {
    super({ mode: "empty", baseDirectory: "/fixture", useLoggedInUser: false });
    this.token = `fixture-token-${context}`;
  }
  override async start(): Promise<void> {
    this.calls.push("start");
    await this.startGate;
    if (this.startError) throw this.startError;
  }
  override async stop(): Promise<Error[]> {
    this.calls.push("stop");
    return this.stopError ? [this.stopError] : [];
  }
  override async getAuthStatus(): ReturnType<CopilotClient["getAuthStatus"]> {
    this.calls.push(`probe:${this.token}`);
    return { isAuthenticated: true };
  }
  override async getStatus(): ReturnType<CopilotClient["getStatus"]> {
    return { version: "1.0.112", protocolVersion: 1 };
  }
  override get rpc(): CopilotClient["rpc"] {
    return { models: { list: async ({ gitHubToken }: { gitHubToken: string }) => {
      this.calls.push(`account-models:${gitHubToken}`);
      return { models: this.accountModels };
    } }, sandbox: { getHostSupport: async () => ({ supported: true, capabilities: [
      { name: "shell", supported: true }, { name: "denied_paths", supported: true }, { name: "network", supported: true }
    ] }) } } as unknown as CopilotClient["rpc"];
  }
  override async listModels(): ReturnType<CopilotClient["listModels"]> {
    this.calls.push(`models:${this.token}`);
    return [{ id: `model-${this.context}`, name: this.context }] as Awaited<ReturnType<CopilotClient["listModels"]>>;
  }
  private fixtureSession(id: string): CopilotSession {
    const handlers = new Set<EventHandler>();
    return {
      sessionId: id,
      on: (eventOrHandler: string | EventHandler, handler?: EventHandler) => {
        const listener = typeof eventOrHandler === "string"
          ? (event: Parameters<EventHandler>[0]) => { if (event.type === eventOrHandler) handler?.(event); }
          : eventOrHandler;
        handlers.add(listener);
        return () => handlers.delete(listener);
      },
      send: async ({ prompt }: { prompt: string }) => {
        this.calls.push(`send:${this.token}`);
        const content = prompt === "plan" ? '{"tasks":[]}' :
          '{"outcome":"inconclusive","summary":"fixture","criteria":[{"status":"unclear","note":"fixture"}],"findings":[]}';
        for (const handler of handlers) handler({ type: "assistant.message", data: { content } });
        for (const handler of handlers) handler({ type: "session.idle", data: {} });
      },
      disconnect: async () => { this.calls.push(`disconnect:${id}`); }
    } as unknown as CopilotSession;
  }
  override async createSession(config?: SessionConfig): Promise<CopilotSession> {
    this.sessionConfigs.push(config);
    this.calls.push(`create:${this.token}`);
    const id = `${this.context}-session`;
    return this.fixtureSession(id);
  }
  override async resumeSession(id: string, config?: ResumeSessionConfig): Promise<CopilotSession> {
    this.sessionConfigs.push(config);
    this.calls.push(`resume:${id}:${this.token}`);
    return this.fixtureSession(id);
  }
  override async deleteSession(id: string): Promise<void> {
    this.calls.push(`delete:${id}:${this.token}`);
  }
}

const profile = (id: string): ModelProfile => ({ id, kind: "copilot", model: "auto" });
const permission = async () => ({ kind: "approve" as const });

test("SDK operations retain the immutable client context selected for each profile", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-client-context-")));
  const workspace = join(root, "workspace"), credentials = join(root, "credentials");
  await Promise.all([mkdir(workspace), mkdir(credentials)]);
  const clients = new Map<string, FixtureClient>();
  const routing: CopilotClientRouting = {
    contextForProfile: selected => ({ id: selected.id }),
    createClient: context => {
      assert.ok(Object.isFrozen(context));
      const client = new FixtureClient(context.id);
      clients.set(context.id, client);
      return client;
    }
  };
  const adapter = new SdkAdapter(workspace, new WebSearch({}), undefined, undefined, routing, credentials);
  const a = profile("account-a");
  const b = profile("account-b");
  try {
    const [sessionA, sessionB] = await Promise.all([
      adapter.create(workspace, permission, undefined, undefined, undefined, undefined, a),
      adapter.create(workspace, permission, undefined, undefined, undefined, undefined, b)
    ]);
    assert.equal(sessionA.sessionId, "account-a-session");
    assert.equal(sessionB.sessionId, "account-b-session");
    await adapter.resume(sessionA.sessionId, workspace, permission, undefined, undefined, undefined, a);
    await adapter.probe(b);
    assert.deepEqual(await adapter.listModels(b), [{ id: "model-account-b", name: "account-b" }]);
    assert.deepEqual(await adapter.draftMeetingPlan(a, "plan"), []);
    assert.equal((await adapter.reviewTaskDiff(b, "review")).outcome, "inconclusive");
    await adapter.deleteSession(sessionA.sessionId, a);
    const callsA = clients.get(a.id)!.calls;
    const callsB = clients.get(b.id)!.calls;
    assert.equal(callsA.filter(call => call === "start").length, 1);
    assert.equal(callsB.filter(call => call === "start").length, 1);
    assert.ok(callsA.includes("resume:account-a-session:fixture-token-account-a"));
    assert.ok(callsA.includes("delete:account-a-session:fixture-token-account-a"));
    assert.ok(callsA.includes("send:fixture-token-account-a"));
    assert.ok(callsB.includes("models:fixture-token-account-b"));
    assert.ok(callsB.includes("send:fixture-token-account-b"));
    assert.ok(callsA.every(call => !call.includes("fixture-token-account-b")));
    assert.ok(callsB.every(call => !call.includes("fixture-token-account-a")));
    await sessionA.disconnect();
    await sessionB.disconnect();
  } finally {
    await adapter.stop();
    await rm(root, { recursive: true, force: true });
  }
  assert.equal(clients.get(a.id)!.calls.filter(call => call === "stop").length, 1);
  assert.equal(clients.get(b.id)!.calls.filter(call => call === "stop").length, 1);
});

test("account probe, create and resume reject an empty or stale model catalog", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-account-catalog-")));
  const workspace = join(root, "workspace"), credentials = join(root, "credentials");
  await Promise.all([mkdir(workspace), mkdir(credentials)]);
  const client = new FixtureClient("copilot-account:account-a");
  const routing: CopilotClientRouting = {
    contextForProfile: () => ({ id: client.context }),
    createClient: () => client,
    tokenForProfile: async () => "fake-account-a",
    tokenProviderForProfile: () => async () => ({ kind: "token", accessToken: "fake-account-a", expiresIn: 28_800 })
  };
  const adapter = new SdkAdapter(workspace, new WebSearch({}), undefined, undefined, routing, credentials);
  const selected: ModelProfile = { id: "account", kind: "copilot", engine: "github-copilot",
    connectionId: "account-a", model: "fixture-model" };
  const store = new FileStore(join(root, "state.json"));
  await store.write({ workspace, agents: [], connected: false, error: null, revision: 1 });
  const room = await RoomController.open(adapter, store, workspace, join(root, "worktrees"));
  try {
    await room.addModelProfile(selected);
    await room.chooseDefaultModelProfile(selected.id);
    for (const models of [[], [{ id: "different-model", name: "Different" }]]) {
      client.accountModels = models;
      await assert.rejects(adapter.probe(selected), /model is no longer available/);
      await assert.rejects(room.connect(true), /model is no longer available/);
      assert.equal(room.state.connected, false);
      await assert.rejects(adapter.create(workspace, permission, undefined, undefined, undefined, undefined, selected), /model is no longer available/);
      await assert.rejects(adapter.resume("session", workspace, permission, undefined, undefined, undefined, selected), /model is no longer available/);
    }
    assert.equal(client.sessionConfigs.length, 0);
    client.accountModels = [{ id: "fixture-model", name: "Fixture model" }];
    await adapter.probe(selected);
  } finally {
    await room.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("default routing preserves one ambient client across existing profiles", async () => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), "happymachines-client-ambient-")));
  const client = new FixtureClient("ambient");
  class AmbientAdapter extends SdkAdapter {
    protected override createCopilotClient(): CopilotClient { return client; }
  }
  const adapter = new AmbientAdapter(workspace, new WebSearch({}));
  try {
    await adapter.probe(COPILOT_PROFILE);
    await adapter.probe(profile("other-model"));
    await adapter.listModels();
    assert.equal(client.calls.filter(call => call === "start").length, 1);
    assert.equal(client.calls.filter(call => call.startsWith("probe:")).length, 3);
  } finally {
    await adapter.stop();
    await rm(workspace, { recursive: true, force: true });
  }
});

test("GitHub Copilot account operations route models and sessions to the selected account", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-account-context-")));
  const workspace = join(root, "workspace"), credentials = join(root, "credentials");
  await Promise.all([mkdir(workspace), mkdir(credentials)]);
  const clients = new Map<string, FixtureClient>();
  const accountProfile: ModelProfile = {
    id: "profile-account-a", kind: "copilot", engine: "github-copilot", connectionId: "account-a", model: "fixture-model"
  };
  const routing: CopilotClientRouting = {
    contextForProfile: selected => ({ id: `copilot-account:${selected.connectionId}` }),
    createClient: context => {
      const client = new FixtureClient(context.id);
      clients.set(context.id, client);
      return client;
    },
    tokenProviderForProfile: selected => async () => ({ kind: "token", accessToken: `fake-${selected.connectionId}`, expiresIn: 28_800 }),
    tokenForProfile: async selected => `fake-${selected.connectionId}`
  };
  const adapter = new SdkAdapter(workspace, new WebSearch({}), undefined, undefined, routing, credentials);
  try {
    const other = { ...accountProfile, id: "profile-b", connectionId: "account-b" };
    assert.deepEqual(await adapter.listModels(accountProfile), [{ id: "fixture-model", name: "Fixture model" }]);
    await adapter.probe(other);
    const session = await adapter.create(workspace, permission, undefined, undefined, undefined, undefined, accountProfile);
    const resumed = await adapter.resume("existing-session", workspace, permission, undefined, undefined, undefined, other);
    const events: string[] = [];
    session.onEvent(event => events.push(event.type));
    await session.send("plan");
    assert.ok(events.includes("assistant.message"));
    assert.ok(events.includes("session.idle"));
    await adapter.draftMeetingPlan(accountProfile, "plan");
    await adapter.reviewTaskDiff(other, "review");
    await adapter.deleteSession("existing-session", other);
    for (const [id, client] of clients) {
      const account = id.slice("copilot-account:".length);
      assert.ok(client.calls.includes(`account-models:fake-${account}`));
      for (const config of client.sessionConfigs) {
        assert.ok(config?.gitHubTokenProvider);
        assert.deepEqual(await config.gitHubTokenProvider({ host: "github.com", reason: "initial" }),
          { kind: "token", accessToken: `fake-${account}`, expiresIn: 28_800 });
      }
    }
    await session.disconnect();
    await resumed.disconnect();
  } finally {
    await adapter.stop();
    await rm(root, { recursive: true, force: true });
  }
});

test("shutdown awaits all in-flight starts and stops all clients even if one stop fails", async () => {
  const clients = new Map<string, FixtureClient>();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const adapter = new SdkAdapter("/fixture", new WebSearch({}), undefined, undefined, {
    contextForProfile: selected => ({ id: selected.id }),
    createClient: context => {
      const client = new FixtureClient(context.id);
      if (context.id === "a") client.startGate = gate;
      if (context.id === "b") client.stopError = new Error("fixture shutdown error");
      clients.set(context.id, client);
      return client;
    }
  });
  const pending = adapter.probe(profile("a"));
  await adapter.probe(profile("b"));
  const shutdown = adapter.stop();
  const rejected = assert.rejects(pending, /shutting down/);
  release();
  await rejected;
  await assert.rejects(shutdown, error => error instanceof AggregateError &&
    error.errors.some(item => item instanceof Error && item.message === "fixture shutdown error"));
  assert.equal(clients.get("a")!.calls.filter(call => call === "stop").length, 1);
  assert.equal(clients.get("b")!.calls.filter(call => call === "stop").length, 1);
  await assert.rejects(adapter.probe(profile("c")), /shutting down/);
});

test("a failed start is cleaned up and may be retried without affecting another context", async () => {
  const clients: FixtureClient[] = [];
  const adapter = new SdkAdapter("/fixture", new WebSearch({}), undefined, undefined, {
    contextForProfile: selected => ({ id: selected.id }),
    createClient: context => {
      const client = new FixtureClient(context.id);
      if (context.id === "a" && !clients.some(item => item.context === "a")) client.startError = new Error("start failed");
      clients.push(client);
      return client;
    }
  });
  try {
    await adapter.probe(profile("b"));
    await assert.rejects(adapter.probe(profile("a")), /start failed/);
    await adapter.probe(profile("a"));
    assert.equal(clients.filter(client => client.context === "b").length, 1);
    assert.equal(clients.filter(client => client.context === "a").length, 2);
    assert.equal(clients[1].calls.filter(call => call === "stop").length, 1);
  } finally { await adapter.stop(); }
});

test("concurrent operations share one startup and invalid contexts do not fall back", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let created = 0;
  const client = new FixtureClient("a");
  client.startGate = gate;
  const adapter = new SdkAdapter("/fixture", new WebSearch({}), undefined, undefined, {
    contextForProfile: selected => ({ id: selected.id === "invalid" ? "" :
      selected.engine === "github-copilot" && !selected.connectionId ? "ambient" : selected.id }),
    createClient: () => { created++; return client; }
  });
  try {
    const first = adapter.probe(profile("a"));
    const second = adapter.probe(profile("a"));
    await assert.rejects(adapter.probe(profile("invalid")), /Invalid Copilot runtime context/);
    await assert.rejects(adapter.deleteSession("legacy-id", {
      id: "copilot-missing", kind: "copilot", engine: "github-copilot", model: "fixture-model"
    }), /must name a connected local account/i);
    release();
    await Promise.all([first, second]);
    assert.equal(created, 1);
    assert.equal(client.calls.filter(call => call === "start").length, 1);
  } finally { await adapter.stop(); }
});

test("startup reports cleanup errors instead of hiding them", async () => {
  const client = new FixtureClient("failed");
  client.startError = new Error("start failed");
  client.stopError = new Error("cleanup failed");
  const adapter = new SdkAdapter("/fixture", new WebSearch({}), undefined, undefined, {
    contextForProfile: () => ({ id: "failed" }),
    createClient: () => client
  });
  try {
    await assert.rejects(adapter.probe(profile("failed")), error => error instanceof AggregateError &&
      error.errors.some(item => item instanceof Error && item.message === "start failed") &&
      error.errors.some(item => item instanceof AggregateError &&
        item.errors.some(nested => nested instanceof Error && nested.message === "cleanup failed")));
  } finally { await adapter.stop(); }
});
