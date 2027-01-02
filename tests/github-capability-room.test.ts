import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { GitHubActions, type GitHubAgentAction } from "../server/github-actions.js";
import { GitHubRepositorySignIn } from "../server/github-oauth.js";
import { startGitHubDeviceConnection } from "../server/github-device-route.js";
import { ConnectionStore } from "../server/connections.js";
import { RoomController } from "../server/room.js";
import type { Adapter, LiveSession, Room } from "../server/types.js";
import type { Store } from "../server/storage.js";
import type { RepositorySource } from "../server/github-repositories.js";

class FixtureAdapter implements Adapter {
  action?: GitHubAgentAction;
  actions = new Map<string, GitHubAgentAction | undefined>();
  private next = 1;
  sent: string[] = [];
  async probe() {}
  async prepareWorkspace(root: string, id: string) { return `${root}/agents/${id}`; }
  private session(sessionId: string): LiveSession {
    return { sessionId, send: async prompt => { this.sent.push(prompt); }, onEvent: () => () => {},
      abort: async () => {}, disconnect: async () => {}, setWorkingDirectory: async () => {},
      getUsage: async () => ({ tokens: 0, calls: 0, filesChanged: 0, startedAt: "" }) };
  }
  async create(...args: Parameters<Adapter["create"]>) {
    const id = `fixture-${this.next++}`;
    this.action = args[9]; this.actions.set(id, this.action);
    return this.session(id);
  }
  async resume(...args: Parameters<Adapter["resume"]>) {
    this.action = args[9]; this.actions.set(args[0], this.action);
    return this.session(args[0]);
  }
  async deleteSession() {}
  async stop() {}
}

async function fixture(t: test.TestContext, repositories?: RepositorySource) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-github-room-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  let saved: Room = { workspace: root, agents: [], connected: false, error: null, revision: 0 };
  let failNextWrite = false;
  const storage: Store = { read: async () => structuredClone(saved), write: async next => {
    if (failNextWrite) { failNextWrite = false; throw new Error("Synthetic durable save failed."); }
    saved = structuredClone(next);
  } };
  const adapter = new FixtureAdapter();
  const room = await RoomController.open(adapter, storage, root, undefined, repositories, undefined, undefined,
    undefined, undefined, undefined, false, undefined, true);
  t.after(() => room.close());
  await room.connect();
  const agent = room.state.agents.find(item => item.id === room.state.ceoAgentId)!;
  const store = new ConnectionStore(join(root, "connections.json"));
  await store.init();
  let ready = false;
  let allowCreation = false, failAfterCreate = false;
  const calls: string[][] = [];
  const actions = new GitHubActions(store, root, async args => {
    calls.push(args);
    if (args[0] === "auth") return JSON.stringify(ready ? [{ login: "fixture", active: true, state: "success", tokenSource: "keyring" }] : []);
    if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
    if (allowCreation && args[0] === "repo" && args[1] === "create") return `https://github.com/${args[2]}`;
    if (allowCreation && args[0] === "repo" && args[1] === "view") {
      if (failAfterCreate) failNextWrite = true;
      return JSON.stringify({ nameWithOwner: args[2], url: `https://github.com/${args[2]}`, isPrivate: true });
    }

    throw new Error("No external mutation is permitted by this fixture.");
  });
  room.setGitHubActions(actions);
  await room.send(agent.id, "Find my repository and implement the original request.");
  const action = adapter.actions.get(agent.sessionId)!;
  assert.ok(action, "CEO receives provider-neutral capability callback");
  return { room, adapter, agent, action, actions, calls, root, storage,
    setReady: () => { ready = true; }, enableCreation: () => { allowCreation = true; },
    failNextSave: () => { failNextWrite = true; }, failRoomSaveAfterCreate: () => { failAfterCreate = true; }, saved: () => saved };
}

async function approveCreation(room: RoomController, agent: Room["agents"][number], pending: Promise<string>) {
  for (let tries = 0; !agent.review && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(agent.review);
  room.decide(agent.id, agent.review.id, true);
  return pending;
}

test("structured auth request pauses the same task and verified completion continues the pending tool", async t => {
  const { room, adapter, agent, action, actions, calls, setReady, saved } = await fixture(t);
  const taskId = room.state.tasks?.find(task => task.status === "running")?.id;
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(agent.githubConnectionRequest?.integration, "github");
  assert.equal(agent.githubConnectionRequest?.taskId, taskId);
  assert.equal(agent.githubConnectionRequest?.status, "required");
  assert.equal(saved().agents.find(item => item.id === agent.id)?.githubConnectionRequest?.status, "interrupted",
    "restart never pretends a process-local waiter survived");
  assert.ok(calls.every(args => args[0] === "auth"), "no login/mutation starts automatically");
  setReady();
  const status = await actions.check(true);
  assert.equal(status.status, "connected");
  await room.completeGitHubConnection(true, status.message);
  assert.match(await pending, /Continue the original task/);
  assert.equal(agent.githubConnectionRequest?.status, "connected");
  assert.equal(room.state.tasks?.find(task => task.status === "running")?.id, taskId);
  assert.equal(adapter.sent.length, 1, "original prompt is not re-sent or restarted");
});

test("concurrent native runtime requests share one connection card and cancelled work never resumes", async t => {
  const { room, agent, action, calls } = await fixture(t);
  const one = action("connect", {});
  const two = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  const id = agent.githubConnectionRequest?.id;
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(agent.githubConnectionRequest?.id, id);
  assert.equal(agent.messages.filter(message => message.githubAction?.id === id).length, 1);
  await room.dismissGitHubConnection(agent.id);
  assert.match(await one, /cancelled/);
  assert.match(await two, /cancelled/);
  assert.equal(agent.githubConnectionRequest?.status, "cancelled");
  assert.equal(agent.messages.find(message => message.githubAction?.id === id)?.githubAction?.status, "cancelled");
  assert.ok(calls.every(args => args[0] === "auth"));
});

test("connection attempts retain ordered failure, cancellation and completion history", async t => {
  const { room, agent, action, actions, setReady, saved } = await fixture(t);
  agent.messages.push({ id: "before-connection", role: "assistant", content: "Before connection." });
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  const id = agent.githubConnectionRequest!.id;
  const index = agent.messages.findIndex(message => message.githubAction?.id === id);
  agent.messages.push({ id: "after-connection", role: "assistant", content: "After connection." });
  await room.beginGitHubConnection(id, "first-attempt");
  await room.completeGitHubConnection(false, "Synthetic Keychain stage failed.");
  const failed = agent.messages.find(message => message.githubAction?.id === "first-attempt")!;
  assert.equal(failed.githubAction?.status, "failed");
  assert.equal(agent.messages[index]?.githubAction?.status, "completed");
  assert.equal(agent.messages[index + 1]?.id, "after-connection");
  await room.beginGitHubConnection(id, "cancelled-attempt");
  await room.cancelGitHubAttempt("cancelled-attempt");
  assert.equal(agent.messages.find(message => message.githubAction?.id === "cancelled-attempt")?.githubAction?.status, "cancelled");
  await room.beginGitHubConnection(id, "final-attempt");
  setReady(); await actions.check(true);
  await room.completeGitHubConnection(true, "Connected.");
  await pending;
  assert.equal(failed.githubAction?.status, "failed", "retry never rewrites the previous terminal failure");
  assert.equal(agent.messages.at(-1)?.githubAction?.id, "final-attempt");
  assert.equal(agent.messages.at(-1)?.githubAction?.status, "completed");
  assert.equal(agent.messages.filter(message => message.githubAction?.id === id).length, 1);
  const persisted = saved().agents.find(item => item.id === agent.id)!.messages;
  assert.equal(persisted[index + 1]?.id, "after-connection");
  assert.deepEqual(persisted.filter(message => message.githubAction).map(message => message.githubAction?.status),
    ["completed", "failed", "cancelled", "completed"]);
});

test("attempt ownership, pending exclusivity and failed persistence prevent connection starts", async t => {
  const { room, agent, action, failNextSave } = await fixture(t);
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  const request = agent.githubConnectionRequest!;
  await assert.rejects(room.beginGitHubConnection("wrong-request", "attempt"), /current task/);
  failNextSave();
  await assert.rejects(room.beginGitHubConnection(request.id, "unsaved"), /Synthetic durable/);
  assert.equal(request.pendingAttemptId, undefined);
  assert.equal(request.status, "required");
  await room.beginGitHubConnection(request.id, "saved");
  await assert.rejects(room.beginGitHubConnection(request.id, "saved"), /already pending/);
  await assert.rejects(room.beginGitHubConnection(request.id, "duplicate"), /already pending/);
  await room.dismissGitHubConnection(agent.id);
  await pending;
  await assert.rejects(room.beginGitHubConnection(request.id, "cancelled"), /current task/);
});

test("concurrent HTTP starts with the same ID cannot fail or clear the acquired attempt", async t => {
  const { room, agent, action, saved, root } = await fixture(t);
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  const request = agent.githubConnectionRequest!;
  const store = new ConnectionStore(join(root, "route-connections.json"));
  await store.init();
  let releaseProbe!: () => void;
  const probe = new Promise<void>(resolve => { releaseProbe = resolve; });
  let enteredProbe!: () => void;
  const entered = new Promise<void>(resolve => { enteredProbe = resolve; });
  let exchanges = 0;
  const signIn = new GitHubRepositorySignIn(store, { probe: async () => { enteredProbe(); await probe; },
    read: async () => null, write: async () => {}, remove: async () => {} },
  { clientId: "synthetic-app" }, async () => {
    exchanges++;
    return Response.json({ device_code: "synthetic-device-code", user_code: "TEST-CODE",
      verification_uri: "https://github.com/login/device", expires_in: 900, interval: 5 });
  });
  t.after(() => signIn.close());
  const server = createServer(async (incoming, response) => {
    assert.equal(incoming.url, "/api/connections/github/start");
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(Buffer.from(chunk));
    try {
      const result = await startGitHubDeviceConnection(JSON.parse(Buffer.concat(chunks).toString()),
        room, signIn, value => value);
      response.writeHead(200, { "content-type": "application/json" }); response.end(JSON.stringify(result));
    } catch (error) {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: error instanceof Error ? error.message : "Failed" }));
    }
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/connections/github/start`;
  const body = { repositoryConsent: true, requestId: request.id, browserId: randomUUID(), attemptId: randomUUID() };
  const post = () => fetch(url, { method: "POST", body: JSON.stringify(body) });
  const first = post(); await entered;
  const duplicate = await post();
  releaseProbe();
  assert.equal(duplicate.status, 400);
  assert.match((await duplicate.json()).error, /already pending/);
  assert.equal(request.pendingAttemptId, body.attemptId);
  assert.equal(request.status, "connecting");
  assert.equal(request.eventId, undefined);
  assert.equal(saved().agents.find(item => item.id === agent.id)?.githubConnectionRequest?.pendingAttemptId, body.attemptId);
  assert.equal(agent.messages.filter(message => message.githubAction?.status === "failed").length, 0);
  const initial = await first;
  assert.equal(initial.status, 200);
  assert.equal((await initial.json()).userCode, "TEST-CODE");
  assert.equal(exchanges, 1);
  assert.equal(request.pendingAttemptId, body.attemptId);
  await signIn.cancel(body.browserId, body.attemptId);
  await room.cancelGitHubAttempt(body.attemptId);
  await room.beginGitHubConnection(request.id, "new-attempt");
  await room.completeGitHubConnection(false, "Stale start failure", { requestId: request.id, attemptId: body.attemptId });
  assert.equal(request.pendingAttemptId, "new-attempt");
  assert.equal(request.status, "connecting");
  await room.dismissGitHubConnection(agent.id); await pending;
});

test("retired saved intent grants no authority and is removed on recovery", async t => {
  const { room, agent, action, actions, setReady, saved, root } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const legacy = { input: { owner: "fixture", name: "legacy", description: "", visibility: "private" },
    login: "fixture", consumed: false };
  Object.assign(task, { githubCreateIntent: legacy });
  setReady(); await actions.check(true);
  const pending = action("create", legacy.input);
  for (let tries = 0; !agent.review && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(agent.review);
  room.decide(agent.id, agent.review.id, false);
  await assert.rejects(pending, /denied/);
  const snapshot = structuredClone(saved());
  await room.close();
  const recovered = await RoomController.open(new FixtureAdapter(), { read: async () => snapshot, write: async () => {} },
    root, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true, undefined, true);
  t.after(() => recovered.close());
  assert.equal("githubCreateIntent" in recovered.state.tasks!.find(item => item.id === task.id)!, false);
});

test("completion cannot forge connection success and repository grants are not created by authentication", async t => {
  const { room, agent, action, actions, setReady } = await fixture(t);
  await assert.rejects(room.completeGitHubConnection(true, "fake success"), /not been verified/);
  setReady();
  await actions.check(true);
  await assert.rejects(action("run", { repository: "fixture/private", args: ["issue", "list"] }), /Read\/Edit/);
  assert.equal(agent.repository, undefined);
  await assert.rejects(action("connect", { token: "synthetic" }), /no credentials/);
  await assert.rejects(action("connect", {}, "unrelated-worker-session"), /another session/);
});

test("missing standing grant uses existing scoped approval rather than bypassing creation authority", async t => {
  const { room, agent, action, actions, setReady, calls } = await fixture(t);
  setReady(); await actions.check(true);
  const pending = action("create", { owner: "fixture", name: "app", description: "Synthetic" });
  for (let tries = 0; !agent.review && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(agent.review);
  assert.match(agent.review.detail, /Account: fixture[\s\S]*fixture\/app[\s\S]*private/);
  room.decide(agent.id, agent.review.id, false);
  await assert.rejects(pending, /denied/);
  assert.ok(!calls.some(args => args[1] === "create"));
});

test("failed approval persistence leaves terminal history and performs no creation", async t => {
  const { room, agent, action, actions, setReady, calls, failNextSave, saved } = await fixture(t);
  setReady(); await actions.check(true);
  failNextSave();
  await assert.rejects(action("create", { owner: "fixture", name: "unsaved", description: "" }), /Synthetic durable/);
  assert.equal(agent.review, undefined);
  const approval = saved().agents.find(item => item.id === agent.id)!.messages
    .find(message => message.githubAction?.kind === "approval");
  assert.equal(approval?.githubAction?.status, "failed");
  assert.ok(!calls.some(args => args[1] === "create"));
});

test("stopping a task resolves authorization waits without replaying work", async t => {
  const { room, agent, action, adapter } = await fixture(t);
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  await room.stop(agent.id);
  assert.match(await pending, /stopped/);
  assert.equal(agent.githubConnectionRequest?.status, "cancelled");
  assert.equal(adapter.sent.length, 1);
});

test("missing capability emits an auth request directly from an attempted runtime action", async t => {
  const { room, agent, action, actions, setReady, calls } = await fixture(t);
  const pending = action("run", { repository: "fixture/app", args: ["issue", "list"] });
  const refused = assert.rejects(pending, /Read\/Edit/);
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(agent.githubConnectionRequest?.status, "required");
  setReady();
  const status = await actions.check(true);
  await room.completeGitHubConnection(true, status.message);
  await refused;
  assert.ok(!calls.some(args => args[0] === "issue"), "auth completion never grants missing repository access");
});

test("task-level Read restriction refuses remote mutation despite successful authentication", async t => {
  const { room, action, actions, setReady, calls } = await fixture(t);
  setReady(); await actions.check(true);
  const task = room.state.tasks?.find(item => item.status === "running");
  assert.ok(task); task.repositoryAccess = "read";
  await assert.rejects(action("create", { owner: "fixture", name: "app", description: "Synthetic" }), /Read access/);
  assert.ok(!calls.some(args => args[1] === "create"));
});

test("restart exposes explicit idempotent linked recovery, never replays the lost tool automatically", async t => {
  const { room, agent, action, actions, setReady, saved, root } = await fixture(t);
  const pending = action("connect", {});
  for (let tries = 0; !agent.githubConnectionRequest && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  const snapshot = structuredClone(saved());
  const originalTask = snapshot.tasks!.find(item => item.status === "running")!;
  const requestId = agent.githubConnectionRequest!.id;
  await room.close(); await pending;
  let recoveredState = snapshot;
  const adapter = new FixtureAdapter();
  const recovered = await RoomController.open(adapter, {
    read: async () => structuredClone(recoveredState),
    write: async state => { recoveredState = structuredClone(state); },
  }, root, undefined, undefined, undefined, undefined, undefined, undefined, undefined, false, undefined, true);
  t.after(() => recovered.close());
  recovered.setGitHubActions(actions);
  await recovered.connect();
  const recoveredAgent = recovered.state.agents.find(item => item.id === agent.id)!;
  assert.equal(recoveredAgent.githubConnectionRequest?.recoveryRequired, true);
  assert.equal(adapter.sent.length, 0, "opening and reconnecting never replay the prompt");
  await assert.rejects(recovered.recoverGitHubTask(agent.id, requestId), /no longer belongs/);
  setReady(); const status = await actions.check(true);
  await recovered.completeGitHubConnection(true, status.message);
  assert.equal(adapter.sent.length, 0, "auth check alone cannot replay interrupted work");
  await recovered.recoverGitHubTask(agent.id, requestId);
  await recovered.recoverGitHubTask(agent.id, requestId);
  const retries = recovered.state.tasks!.filter(item => item.retryOfTaskId === originalTask.id);
  assert.equal(retries.length, 1);
  assert.equal(retries[0]!.runGroupId, originalTask.runGroupId);
  assert.equal(adapter.sent.length, 1, "explicit recovery starts one linked attempt");
});

test("recovery refuses stale session, cancelled request and disconnected account", async t => {
  const { room, agent, actions, setReady } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  task.status = "interrupted";
  setReady(); await actions.check(true);
  agent.githubConnectionRequest = { id: "00000000-0000-4000-8000-000000000001", integration: "github",
    taskId: task.id, sessionId: "stale", status: "connected", recoveryRequired: true, login: "fixture", explanation: "" };
  await assert.rejects(room.recoverGitHubTask(agent.id, agent.githubConnectionRequest.id), /no longer belongs/);
  agent.githubConnectionRequest.sessionId = agent.sessionId;
  agent.githubConnectionRequest.status = "cancelled";
  await assert.rejects(room.recoverGitHubTask(agent.id, agent.githubConnectionRequest.id), /no longer belongs/);
  agent.githubConnectionRequest.status = "connected";
  await actions.disconnect();
  await assert.rejects(room.recoverGitHubTask(agent.id, agent.githubConnectionRequest.id), /same GitHub account/);
});

test("private creation always requires scoped approval and records a durable outcome once", async t => {
  const { room, agent, action, actions, setReady, enableCreation, calls, saved } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const input = { owner: "fixture", name: "intent-app", description: "Synthetic", visibility: "private" as const };
  setReady(); await actions.check(true); enableCreation();
  const result = JSON.parse(await approveCreation(room, agent, action("create", input)));
  assert.equal(result.url, "https://github.com/fixture/intent-app");
  assert.equal(agent.review, undefined);
  assert.equal(saved().agents.find(item => item.id === agent.id)?.messages.filter(message => message.githubAction?.kind === "approval").length, 1);
  assert.equal(task.githubCreatedRepository?.url, result.url);
  assert.equal(agent.repository, undefined);
  assert.deepEqual(room.state.projects, [], "creation never silently adopts a project");
  await assert.rejects(action("create", input), /already attempted/);
});

test("private and public visibility both retain exact scoped approval", async t => {
  const { room, agent, action, actions, setReady, calls } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  setReady(); await actions.check(true);
  const input = { owner: "fixture", name: "intent-app", description: "", visibility: "private" as const };
  for (const variant of [{ ...input, name: "changed" }, { ...input, visibility: "public" as const }, input]) {
    const pending = action("create", variant);
    for (let tries = 0; !agent.review && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.ok(agent.review);
    room.decide(agent.id, agent.review.id, false);
    await assert.rejects(pending, /denied/);
  }
  assert.ok(!calls.some(args => args[1] === "create"));
});

test("adoption refuses uncreated repositories and refuses access without existing verified project discovery", async t => {
  const { room, agent } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  await assert.rejects(room.adoptGitHubRepository(agent.id, task.id, "read"), /verified created repository/);
  task.githubCreatedRepository = { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" };
  await assert.rejects(room.adoptGitHubRepository(agent.id, task.id, "edit"), /unavailable/);
  assert.equal(agent.repository, undefined);
  assert.deepEqual(room.state.projects, []);
});

test("explicit adoption reuses verified project rules and grants only chosen CEO Read access", async t => {
  let lookups = 0;
  const { room, agent } = await fixture(t, {
    lookup: async () => { lookups++; return [{ fullName: "fixture/app", url: "https://github.com/fixture/app.git",
      defaultBranch: "main", privacy: "private", sizeKiB: 1 }]; },
    provision: async () => { throw new Error("Adoption must not clone or edit."); },
    verify: async () => { throw new Error("Adoption must not prepare a worktree."); },
  });

  const task = room.state.tasks!.find(item => item.status === "running")!;
  task.githubCreatedRepository = { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" };
  assert.equal(room.state.projects?.length, 0);
  await room.adoptGitHubRepository(agent.id, task.id, "read");
  assert.ok(lookups >= 2, "existing verified addProject performs fresh identity verification");
  assert.equal(room.state.projects![0]!.sharedRead, false);
  assert.equal(room.state.projects![0]!.sharedWrite, false);
  const persona = room.state.personas!.find(item => item.id === agent.personaId)!;
  assert.deepEqual(persona.repositoryPolicies, [{ fullName: "fixture/app", read: true, excluded: false }]);
  assert.equal(agent.repository, undefined, "adoption does not clone or change the current worktree");
  assert.ok(room.state.personas!.filter(item => item.id !== persona.id).every(item =>
    !item.repositoryPolicies?.some(policy => policy.fullName === "fixture/app")));
});

test("failed approval persistence cannot authorize creation from process-local state", async t => {
  const { room, agent, action, actions, setReady, failNextSave, calls } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const input = { owner: "fixture", name: "failed-save", description: "", visibility: "private" as const };
  setReady(); await actions.check(true); failNextSave();
  await assert.rejects(action("create", input), /durable save failed/);
  const pending = action("create", input);
  for (let tries = 0; !agent.review && tries < 100; tries++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(agent.review);
  room.decide(agent.id, agent.review.id, false);
  await assert.rejects(pending, /denied/);
  assert.ok(!calls.some(args => args[1] === "create"));
});

test("verified creation survives room save failure and restart for adoption without another mutation", async t => {
  const repositories: RepositorySource = {
    lookup: async () => [{ fullName: "fixture/app", url: "https://github.com/fixture/app.git",
      defaultBranch: "main", privacy: "private", sizeKiB: 1 }],
    provision: async () => { throw new Error("No clone"); }, verify: async () => {},
  };
  const { room, agent, action, actions, setReady, enableCreation, failRoomSaveAfterCreate, saved, root, calls } = await fixture(t, repositories);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  setReady(); await actions.check(true); enableCreation();
  failRoomSaveAfterCreate();
  await assert.rejects(approveCreation(room, agent, action("create", { owner: "fixture", name: "app", description: "" })), /durable save failed/);
  let snapshot = structuredClone(saved());
  assert.equal(snapshot.tasks!.find(item => item.id === task.id)?.githubCreatedRepository, undefined);
  await room.close();
  const recovered = await RoomController.open(new FixtureAdapter(), {
    read: async () => structuredClone(snapshot), write: async next => { snapshot = structuredClone(next); },
  }, root, undefined, repositories, undefined, undefined, undefined, undefined, undefined, false, undefined, true);
  t.after(() => recovered.close());
  const restartedStore = new ConnectionStore(join(root, "connections.json"));
  await restartedStore.init();
  const restartedActions = new GitHubActions(restartedStore, root, async () => {
    throw new Error("Reconciliation must not execute GitHub commands.");
  });
  recovered.setGitHubActions(restartedActions);
  assert.equal(recovered.state.tasks!.find(item => item.id === task.id)?.githubCreatedRepository?.url,
    "https://github.com/fixture/app");
  await recovered.adoptGitHubRepository(agent.id, task.id, "read");
  assert.equal(calls.filter(args => args[0] === "repo" && args[1] === "create").length, 1);
  assert.equal(recovered.state.projects?.length, 1);
});

test("two creations in one task retain independent durable outcomes and explicit adoption", async t => {
    const repositories: RepositorySource = {
      lookup: async hint => [{ fullName: hint, url: `https://github.com/${hint}.git`,
        defaultBranch: "main", privacy: "private", sizeKiB: 1 }],
      provision: async () => { throw new Error("No clone"); }, verify: async () => {},
    };
    const { room, agent, action, actions, setReady, enableCreation, root, calls, saved } = await fixture(t, repositories);
    const task = room.state.tasks!.find(item => item.status === "running")!;
    setReady(); await actions.check(true); enableCreation();
    task.githubCreatedRepository = { fullName: "fixture/legacy", url: "https://github.com/fixture/legacy", visibility: "private" };
    for (const name of ["first", "second"]) {
      const input = { owner: "fixture", name, description: "" };
      await approveCreation(room, agent, action("create", input));
    }
    let snapshot = structuredClone(saved());
    await room.close();
    const recovered = await RoomController.open(new FixtureAdapter(), {
      read: async () => structuredClone(snapshot), write: async next => { snapshot = structuredClone(next); },
    }, root, undefined, repositories, undefined, undefined, undefined, undefined, undefined, false, undefined, true);
    t.after(() => recovered.close());
    const store = new ConnectionStore(join(root, "connections.json")); await store.init();
    recovered.setGitHubActions(new GitHubActions(store, root, async () => { throw new Error("No replay"); }));
    assert.deepEqual(recovered.state.tasks!.find(item => item.id === task.id)?.githubCreatedRepositories?.map(item => item.fullName),
      ["fixture/legacy", "fixture/first", "fixture/second"]);
    await recovered.adoptGitHubRepository(agent.id, task.id, "read", "fixture/legacy");
    for (const name of ["first", "second"]) {
      await recovered.adoptGitHubRepository(agent.id, task.id, "read", `fixture/${name}`);
      assert.equal(calls.filter(args => args[1] === "create" && args[2] === `fixture/${name}`).length, 1);
    }
    assert.equal(recovered.state.projects?.length, 3);
});

test("room deserialization rejects malformed new outcome collections before provider startup", async t => {
  const { saved, root } = await fixture(t);
  const valid = { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" };
  for (const value of [{}, null, [null], [{ ...valid, url: "javascript:bad" }], Array(1001).fill(valid)]) {
    const snapshot = structuredClone(saved());
    Object.assign(snapshot.tasks![0]!, { githubCreatedRepositories: value });
    const adapter = new FixtureAdapter();
    await assert.rejects(RoomController.open(adapter, {
      read: async () => snapshot, write: async () => { throw new Error("Invalid state cannot be saved"); },
    }, root, undefined, undefined, undefined, undefined, undefined, undefined, undefined, false, undefined, true),
    /GitHub creation/);
    assert.equal(adapter.sent.length, 0);
  }
});

test("mixed room and private history keeps latest room result across repeated reconciliation and restart", async t => {
  const repositories: RepositorySource = {
    lookup: async hint => [{ fullName: hint, url: `https://github.com/${hint}.git`,
      defaultBranch: "main", privacy: "private", sizeKiB: 1 }],
    provision: async () => { throw new Error("No external action"); }, verify: async () => {},
  };
  const { room, agent, root, saved } = await fixture(t, repositories);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const first = { fullName: "fixture/first", url: "https://github.com/fixture/first", visibility: "private" as const };
  const second = { ...first, fullName: "fixture/second", url: "https://github.com/fixture/second" };
  task.githubCreatedRepositories = [first, second]; task.githubCreatedRepository = second;
  const store = new ConnectionStore(join(root, "ordering.json")); await store.init();
  const reference = JSON.stringify([task.agentId, task.assignmentId, task.id]);
  await store.reserveGitHubMutation("first", () => {});
  await store.saveGitHubCreationResult("first", `${reference}:first`, first);
  const actions = new GitHubActions(store, root, async () => { throw new Error("No GitHub action"); });
  room.setGitHubActions(actions); room.setGitHubActions(actions);
  assert.deepEqual(task.githubCreatedRepositories, [first, second]);
  assert.equal(task.githubCreatedRepository?.fullName, second.fullName);
  await room.adoptGitHubRepository(agent.id, task.id, "read", first.fullName);
  await room.adoptGitHubRepository(agent.id, task.id, "read", second.fullName);
  let snapshot = structuredClone(saved());
  await room.close();
  const recovered = await RoomController.open(new FixtureAdapter(), {
    read: async () => structuredClone(snapshot), write: async next => { snapshot = structuredClone(next); },
  }, root, undefined, repositories, undefined, undefined, undefined, undefined, undefined, false, undefined, true);
  t.after(() => recovered.close());
  recovered.setGitHubActions(actions); recovered.setGitHubActions(actions);
  const restored = recovered.state.tasks!.find(item => item.id === task.id)!;
  assert.deepEqual(restored.githubCreatedRepositories, [first, second]);
  assert.equal(restored.githubCreatedRepository?.fullName, second.fullName);
});
