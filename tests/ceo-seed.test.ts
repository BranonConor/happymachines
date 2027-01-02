import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { canonicalGitHubUrl } from "../server/github-repositories.js";
import { RoomController } from "../server/room.js";
import { FileStore, type Store } from "../server/storage.js";
import { MAX_AGENTS, type Adapter, type LiveSession, type Room } from "../server/types.js";

class MemoryStore implements Store {
  saved: Room | null = null;
  async read() { return this.saved ? structuredClone(this.saved) : null; }
  async write(room: Room) { this.saved = structuredClone(room); }
}
class FakeAdapter implements Adapter {
  calls: string[] = [];
  createError?: Error;
  sent: string[] = [];
  private next = 1;
  taskId?: string;
  listeners = new Map<string, (event: unknown) => void>();
  propose?: (proposal: unknown) => Promise<string>;
  proposalsBySession = new Map<string, FakeAdapter["propose"]>();
  private session(id: string): LiveSession {
    return { sessionId: id, onEvent: (listener: (event: unknown) => void) => { this.listeners.set(id, listener); return () => {}; },
      send: async (prompt: string, taskId?: string) => { this.sent.push(prompt); this.taskId = taskId; },
      abort: async () => {}, disconnect: async () => {} } as unknown as LiveSession;
  }
  async probe() { this.calls.push("probe"); }
  async prepareWorkspace(root: string, id: string) { return `${root}/agents/${id}`; }
  async create(...args: unknown[]) {
    this.calls.push("create");
    this.propose = args[8] as FakeAdapter["propose"];
    if (this.createError) throw this.createError;
    const id = `fake-${this.next++}`;
    this.proposalsBySession.set(id, this.propose);
    return this.session(id);
  }
  async resume(...args: unknown[]) {
    this.calls.push("resume");
    this.propose = args[8] as FakeAdapter["propose"];
    this.proposalsBySession.set(args[0] as string, this.propose);
    return this.session(args[0] as string);
  }
  async deleteSession() { this.calls.push("delete"); }
  async stop() {}
}
const open = (adapter: Adapter, store: Store, seed = true, manual = false) => RoomController.open(adapter, store, "/dedicated",
  undefined, undefined, undefined, undefined, undefined, undefined, undefined, manual, undefined, seed);
const returning = async (store: MemoryStore) => {
  await store.write({ workspace: "/dedicated", agents: [], connected: false, error: null, revision: 0 });
};
const ceoOf = (room: RoomController) => room.state.agents.find(agent => agent.id === room.state.ceoAgentId)!;

test("CEO office does not create persistent coworkers or offer new app-managed delegation", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  const worker = await legacy.create(1, { name: "Riley" });
  while (worker.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  const savedWorker = structuredClone(legacy.state.agents.find(agent => agent.id === worker.id)!);
  const room = await open(adapter, store);
  await room.connect();
  assert.deepEqual(room.state.agents.find(agent => agent.id === worker.id)?.messages, savedWorker.messages);
  assert.equal(room.state.agents.find(agent => agent.id === worker.id)?.sessionId, savedWorker.sessionId);
  assert.equal(adapter.proposalsBySession.get(ceoOf(room).sessionId), undefined, "CEO must not receive the app-managed team tool");
  await assert.rejects(room.create(2, { name: "New coworker" }), /only.*CEO/i);
  await assert.rejects(room.setCompanyProvisioningEnabled(true), /native subagents/i);
  await room.send(ceoOf(room).id, "Plan the week");
  assert.deepEqual(adapter.sent, ["Plan the week"]);
  await assert.rejects(room.proposeTeamWork(ceoOf(room).id,
    { rationale: "Ask a coworker", tasks: [{ brief: "Draft notes" }] }), /native subagent/i);
});

test("CEO startup preserves legacy coworker data in a saved room file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "happymachines-legacy-ceo-"));
  try {
    const path = join(directory, "room.json");
    const store = new FileStore(path);
    await store.write({ workspace: "/dedicated", agents: [], connected: false, error: null, revision: 0 });
    const adapter = new FakeAdapter();
    const legacy = await open(adapter, store, false);
    const worker = await legacy.create(1, { name: "Riley", instructions: "Keep the history." });
    while (worker.sessionStartup) await new Promise(resolve => setImmediate(resolve));
    await legacy.close();
    const originalPersona = structuredClone(legacy.state.personas!.find(persona => persona.id === worker.personaId));
    const originalAssignment = structuredClone(legacy.state.assignments!.find(assignment => assignment.id === worker.assignmentId));
    const migrated = await open(adapter, new FileStore(path));
    const reloaded = await new FileStore(path).read() as Room;
    assert.equal(migrated.state.agents.find(agent => agent.id === worker.id)?.sessionId, worker.sessionId);
    assert.deepEqual(reloaded.personas!.find(persona => persona.id === worker.personaId), originalPersona);
    assert.deepEqual(reloaded.assignments!.find(assignment => assignment.id === worker.assignmentId), originalAssignment);
    assert.notEqual(migrated.state.ceoAgentId, worker.id);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a legacy team tool cannot delegate after its session becomes CEO", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  const worker = await legacy.create(1, { name: "Riley" });
  while (worker.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  await legacy.close();
  const room = await open(adapter, store);
  await room.connect();
  const handler = adapter.proposalsBySession.get(worker.sessionId);
  assert.ok(handler, "the running legacy session received its team tool");
  await room.setCompanyExperience("ceo", worker.id);
  await assert.rejects(handler({ rationale: "Ask a coworker", tasks: [{ brief: "Draft notes" }] }), /native subagent/i);
  await room.close();
});

test("native worker observations survive restart without inventing a live session", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  await room.connect();
  const ceo = ceoOf(room);
  await room.send(ceo.id, "Delegate a task");
  const emit = adapter.listeners.get(ceo.sessionId)!;
  emit({ type: "native_worker.observed", taskId: adapter.taskId,
    data: { provider: "codex", workerId: "not-found", status: "unknown", identityConfirmed: false } });
  assert.equal(room.state.nativeWorkers?.length, 0, "an unconfirmed ID does not create a worker");
  const observation = (status: "starting" | "working" | "completed" | "released") => emit({
    type: "native_worker.observed", taskId: adapter.taskId,
    data: { provider: "codex", workerId: "worker-1", status, identityConfirmed: true },
  });
  observation("starting");
  assert.equal(room.state.nativeWorkers?.length, 1);
  assert.equal(room.state.nativeWorkers?.[0].status, "starting");
  observation("released");
  observation("released");
  assert.deepEqual(room.state.nativeWorkforceHistory, { peakObserved: 1, observedDepartures: 1 });
  emit({ type: "native_worker.observed", taskId: adapter.taskId,
    data: { provider: "codex", workerId: "worker-1", status: "unknown", identityConfirmed: false } });
  assert.equal(room.state.nativeWorkers?.[0].status, "released", "an unconfirmed lookup cannot undo release evidence");
  observation("working");
  observation("completed");
  assert.equal(room.state.nativeWorkers?.[0].status, "completed");
  observation("starting");
  assert.equal(room.state.nativeWorkers?.length, 1);
  emit({ type: "session.idle", taskId: adapter.taskId, data: {} });
  assert.equal(room.state.nativeWorkers?.[0].status, "unknown", "end of turn does not prove release");
  await room.send(ceo.id, "Continue the task");
  observation("starting");
  assert.equal(room.state.nativeWorkers?.length, 1, "resumption does not create another employee");
  await room.close();
  const reloaded = await open(adapter, store);
  assert.equal(reloaded.state.nativeWorkers?.[0].status, "unknown");
  assert.equal(reloaded.state.nativeWorkers?.[0].workerId, "worker-1");
  assert.deepEqual(reloaded.state.nativeWorkforceHistory, { peakObserved: 1, observedDepartures: 1 });
  assert.equal(reloaded.state.agents.length, 1);
  await reloaded.close();
});

test("workforce history retains peak concurrency and counts distinct release transitions", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  await room.connect();
  const ceo = ceoOf(room);
  await room.send(ceo.id, "Delegate work");
  const emit = adapter.listeners.get(ceo.sessionId)!;
  const observe = (workerId: string, status: "working" | "released") => emit({
    type: "native_worker.observed", taskId: adapter.taskId,
    data: { provider: "codex", workerId, status, identityConfirmed: true },
  });
  observe("a", "working");
  observe("b", "working");
  observe("a", "released");
  observe("a", "released");
  observe("a", "working");
  observe("a", "released");
  assert.deepEqual(room.state.nativeWorkforceHistory, { peakObserved: 2, observedDepartures: 2 });
  await room.close();
  const reloaded = await open(adapter, store);
  assert.deepEqual(reloaded.state.nativeWorkforceHistory, { peakObserved: 2, observedDepartures: 2 });
  await reloaded.close();
});

test("schema 48 workforce history migrates without discarding observations", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  await room.connect();
  const ceo = ceoOf(room);
  await room.send(ceo.id, "Delegate work");
  adapter.listeners.get(ceo.sessionId)!({ type: "native_worker.observed", taskId: adapter.taskId,
    data: { provider: "codex", workerId: "released-worker", status: "released", identityConfirmed: true } });
  await room.close();
  store.saved!.schemaVersion = 48;
  delete store.saved!.nativeWorkforceHistory;
  const migrated = await open(adapter, store);
  assert.equal(migrated.state.nativeWorkers?.[0].workerId, "released-worker");
  assert.deepEqual(migrated.state.nativeWorkforceHistory, { peakObserved: 0, observedDepartures: 1 });
  await migrated.close();
  store.saved!.schemaVersion = 48;
  store.saved!.nativeWorkforceHistory = null as never;
  await assert.rejects(open(adapter, store), /Saved workforce history is invalid/);
});

test("a new office holds one provider-unbound CEO identity and binds it at provider entry", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  const first = await open(adapter, store);
  const identity = first.state.pendingCeo!;
  assert.ok(identity.name);
  assert.deepEqual([first.state.agents.length, first.state.ceoAgentId], [0, undefined]);
  const restarted = await open(adapter, store);
  assert.deepEqual(restarted.state.pendingCeo, identity);
  await restarted.completeProviderEntry("account", "gpt-6.1-sol");
  await restarted.connect();
  const ceo = ceoOf(restarted);
  assert.deepEqual([ceo.id, ceo.name, ceo.sessionStartup, restarted.state.pendingCeo], [identity.id, identity.name, undefined, undefined]);
  assert.equal(restarted.state.agents.length, 1);
  const again = await open(adapter, store);
  await again.connect();
  assert.equal(again.state.agents.length, 1);
  assert.equal(adapter.calls.filter(call => call === "create").length, 1);
  assert.deepEqual(adapter.sent, [], "startup sends no prompt");
});

test("startup is idempotent under concurrency and survives restart", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  await Promise.all([room.connect(), room.connect(), room.connect()]);
  assert.equal(adapter.calls.filter(call => call === "create").length, 1);
  const { id, sessionId, sessionStartup } = ceoOf(room);
  assert.equal(sessionStartup, undefined);
  await room.activateCeo();
  await room.send(id, "Plan the week");
  assert.equal(adapter.sent.length, 1);
  const restarted = await open(adapter, store);
  await restarted.connect();
  assert.deepEqual([restarted.state.agents.length, ceoOf(restarted).id, ceoOf(restarted).sessionId], [1, id, sessionId]);
  assert.equal(adapter.calls.filter(call => call === "create").length, 1);
});

test("manual startup creates a new CEO but never restores an existing session without reconnect", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const fresh = await open(adapter, store, true, true);
  await fresh.connect();
  assert.equal(adapter.calls.filter(call => call === "create").length, 1);
  const restored = await open(adapter, store, true, true);
  await restored.connect();
  assert.equal(ceoOf(restored).sessionConnection, "paused");
  assert.equal(adapter.calls.filter(call => call === "resume").length, 0);
  await restored.retryAgent(ceoOf(restored).id);
  assert.equal(adapter.calls.filter(call => call === "resume").length, 1);
  assert.deepEqual(adapter.sent, []);
});

test("failed automatic startup is visible, restart-safe and retryable", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  adapter.createError = new Error("Provider unavailable");
  await room.connect();
  assert.equal(ceoOf(room).sessionStartup, "failed");
  assert.match(ceoOf(room).activity, /Provider unavailable/);
  const restarted = await open(adapter, store);
  await restarted.connect();
  assert.equal(adapter.calls.filter(call => call === "create").length, 1, "restart does not retry on its own");
  adapter.createError = undefined;
  await restarted.retryAgent(ceoOf(restarted).id);
  assert.equal(ceoOf(restarted).sessionStartup, undefined);
});

test("migration keeps existing coworkers and sessions, and gives the new CEO no shared grants", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  const worker = await legacy.create(0, { name: "Riley" });
  while (worker.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  store.saved!.projects = [{ repository: { fullName: "acme/app", url: canonicalGitHubUrl("acme/app"),
    defaultBranch: "main", privacy: "public", sizeKiB: 1 }, sharedRead: true, sharedWrite: true }];
  const before = structuredClone(legacy.state.agents[0]);
  const room = await open(adapter, store);
  assert.equal(room.state.agents.length, 2);
  const kept = room.state.agents.find(agent => agent.id === worker.id)!;
  assert.deepEqual([kept.sessionId, kept.name, kept.deskIndex, kept.messages], [before.sessionId, before.name, before.deskIndex, before.messages]);
  const persona = room.state.personas!.find(item => item.id === room.state.ceoAgentId)!;
  assert.deepEqual(persona.repositoryPolicies, [{ fullName: "acme/app", read: false, excluded: true }]);
  assert.equal(ceoOf(room).repository, undefined);
});

test("an existing designated CEO is preserved untouched", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  const worker = await legacy.create(3, { name: "Morgan" });
  while (worker.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  await legacy.setCompanyExperience("ceo", worker.id);
  await legacy.setCompanyExperience("legacy");
  const room = await open(adapter, store);
  assert.deepEqual([room.state.agents.length, room.state.ceoAgentId, room.state.companyExperience, room.state.pendingCeo],
    [1, worker.id, "legacy", undefined]);
  assert.equal(ceoOf(room).sessionId, worker.sessionId);
});

test("a full office seeds a virtual-seat CEO without disturbing legacy identities", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  for (let desk = 0; desk < MAX_AGENTS; desk++) {
    const agent = await legacy.create(desk, { name: `Legacy ${desk}` });
    while (agent.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  }
  const before = structuredClone(legacy.state.agents);
  await legacy.close();
  const room = await open(adapter, store);
  const ceo = ceoOf(room);
  assert.equal(ceo.deskIndex, MAX_AGENTS);
  assert.equal(room.state.pendingCeo, undefined);
  assert.equal(room.state.agents.length, MAX_AGENTS + 1);
  assert.deepEqual(room.state.agents.slice(0, MAX_AGENTS).map(({ id, sessionId, deskIndex, messages }) =>
    ({ id, sessionId, deskIndex, messages })), before.map(({ id, sessionId, deskIndex, messages }) =>
    ({ id, sessionId, deskIndex, messages })));
  await room.connect();
  await room.activateCeo();
  const persona = room.state.personas!.find(item => item.id === ceo.personaId)!;
  await room.editPersona(persona.id, { name: persona.name, artId: persona.artId, ...persona.profile });
  const overlappingLegacy = room.state.agents.find(agent => agent.id !== ceo.id && agent.persona === ceo.persona)!;
  await room.archive(overlappingLegacy.id);
  await room.restore(overlappingLegacy.id);
  assert.equal(overlappingLegacy.archived, false);
  await room.send(ceo.id, "Work without changing the legacy roster");
  assert.equal(room.state.tasks?.at(-1)?.agentId, ceo.id);
  adapter.listeners.get(ceo.sessionId)!({ type: "session.idle", taskId: adapter.taskId, data: {} });
  await assert.rejects(room.setCompanyExperience("ceo", before[0].id), /Archive the current CEO/);
  await room.archive(ceo.id);
  await room.restore(ceo.id);
  assert.equal(ceo.deskIndex, MAX_AGENTS);
  await room.close();
  store.saved!.agents.sort((a, b) => Number(b.id === ceo.id) - Number(a.id === ceo.id));
  const reopened = await open(adapter, store);
  assert.equal(ceoOf(reopened).id, ceo.id);
  assert.equal(ceoOf(reopened).deskIndex, MAX_AGENTS);
  assert.equal(reopened.state.agents.length, MAX_AGENTS + 1);
  await reopened.archive(ceo.id);
  await reopened.setCompanyExperience("ceo", before[0].id);
  await assert.rejects(reopened.restore(ceo.id), /Choose an available legacy desk/);
  await reopened.close();
  const redesignated = await open(adapter, store);
  assert.equal(ceoOf(redesignated).id, before[0].id);
  assert.ok(redesignated.state.agents.find(agent => agent.id === ceo.id)?.archived);
  await redesignated.close();
});

test("full legacy room file migrates without changing its sixteen saved sessions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "happymachines-full-legacy-"));
  const path = join(directory, "room.json");
  const adapter = new FakeAdapter();
  try {
    const store = new FileStore(path);
    await store.write({ workspace: "/dedicated", agents: [], connected: false, error: null, revision: 0 });
    const legacy = await open(adapter, store, false);
    for (let desk = 0; desk < MAX_AGENTS; desk++) {
      const agent = await legacy.create(desk);
      while (agent.sessionStartup) await new Promise(resolve => setImmediate(resolve));
    }
    await legacy.close();
    const saved = JSON.parse(await readFile(path, "utf8")) as Room;
    saved.schemaVersion = 49;
    await writeFile(path, JSON.stringify(saved));
    const migrated = await open(adapter, new FileStore(path));
    assert.equal(ceoOf(migrated).deskIndex, MAX_AGENTS);
    assert.deepEqual(migrated.state.agents.slice(0, MAX_AGENTS).map(({ id, sessionId, deskIndex, messages }) =>
      ({ id, sessionId, deskIndex, messages })), saved.agents.map(({ id, sessionId, deskIndex, messages }) =>
      ({ id, sessionId, deskIndex, messages })));
    assert.deepEqual(migrated.state.assignments?.slice(0, MAX_AGENTS), saved.assignments);
    await migrated.close();
    const reopened = await open(adapter, new FileStore(path));
    assert.equal(reopened.state.agents.length, MAX_AGENTS + 1);
    assert.equal(ceoOf(reopened).deskIndex, MAX_AGENTS);
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("restoring a dormant CEO never contacts the provider; firing one seeds a replacement", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const room = await open(adapter, store);
  const { id } = ceoOf(room);
  await room.archive(id);
  assert.equal(room.state.agents.length, 1, "an archived CEO keeps the designation");
  await room.restore(id);
  assert.equal(ceoOf(room).sessionStartup, "deferred");
  await room.fire(id, "delete-sdk");
  assert.notEqual(room.state.ceoAgentId, id);
  assert.equal(ceoOf(room).sessionStartup, "deferred");
  assert.deepEqual(adapter.calls, []);
  await open(adapter, store);
});

test("delegation never hands work to a dormant CEO, even when it holds the first desk", async () => {
  const adapter = new FakeAdapter(), store = new MemoryStore();
  await returning(store);
  const legacy = await open(adapter, store, false);
  const ready = async (agent: { sessionStartup?: string }) => {
    while (agent.sessionStartup) await new Promise(resolve => setImmediate(resolve));
  };
  await ready(await legacy.create(3, { name: "Riley" }));
  await ready(await legacy.create(4, { name: "Morgan" }));
  const room = await open(adapter, store);
  assert.equal(ceoOf(room).deskIndex, 0);
  const dormantId = ceoOf(room).id;
  const manager = room.state.agents.find(agent => agent.name === "Morgan")!;
  const riley = room.state.agents.find(agent => agent.name === "Riley")!;
  await room.connect(true);
  ceoOf(room).sessionStartup = "deferred";
  await room.send(manager.id, "Plan a small release");
  await adapter.propose!({ rationale: "Split the work", tasks: [{ brief: "Draft notes" }] });
  const emit = adapter.listeners.get(manager.sessionId)!;
  emit({ type: "assistant.message", taskId: adapter.taskId, data: { content: "Delegated." } });
  emit({ type: "session.idle", taskId: adapter.taskId, data: {} });
  const deadline = Date.now() + 2_000;
  while (!room.state.meetings?.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(room.state.meetings?.[0]?.owners.map(owner => owner.agentId), [riley.id]);
  assert.equal(room.state.agents.find(agent => agent.id === dormantId)!.sessionStartup, "deferred");
});
