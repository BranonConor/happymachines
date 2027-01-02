import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { GitHubActions, type GitHubAgentAction } from "../server/github-actions.js";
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
  await room.dismissGitHubConnection(agent.id);
  assert.match(await one, /cancelled/);
  assert.match(await two, /cancelled/);
  assert.equal(agent.githubConnectionRequest?.status, "cancelled");
  assert.ok(calls.every(args => args[0] === "auth"));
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
  await assert.rejects(room.setGitHubCreateIntent(room.state.ceoAgentId!, task.id,
    { owner: "fixture", name: "app", description: "" }), /mutation authority/);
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

test("exact user-authored private creation intent is account/task bound and consumed once without repeat approval", async t => {
  const { room, agent, action, actions, setReady, enableCreation, calls, saved } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const input = { owner: "fixture", name: "intent-app", description: "Synthetic", visibility: "private" as const };
  await assert.rejects(room.setGitHubCreateIntent(agent.id, task.id, input), /connect GitHub/);
  setReady(); await actions.check(true); enableCreation();
  await assert.rejects(room.setGitHubCreateIntent(agent.id, "stale-task", input), /active CEO task/);
  await room.setGitHubCreateIntent(agent.id, task.id, input);
  assert.equal(calls.some(args => args[1] === "create"), false, "saving intent is not executable");
  const result = JSON.parse(await action("create", input));
  assert.equal(result.url, "https://github.com/fixture/intent-app");
  assert.equal(agent.review, undefined, "exact private user intent avoids redundant approval");
  assert.equal(task.githubCreateIntent?.consumed, true);
  assert.equal(saved().tasks!.find(item => item.id === task.id)?.githubCreateIntent?.consumed, true);
  assert.equal(task.githubCreatedRepository?.url, result.url);
  assert.equal(agent.repository, undefined);
  assert.deepEqual(room.state.projects, [], "creation never silently adopts a project");
  await assert.rejects(action("create", input), /already attempted/);
  await assert.rejects(room.setGitHubCreateIntent(agent.id, task.id, input), /already consumed/);
});

test("changed intent details or account and public visibility retain scoped approval", async t => {
  const { room, agent, action, actions, setReady, calls } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  setReady(); await actions.check(true);
  const input = { owner: "fixture", name: "intent-app", description: "", visibility: "private" as const };
  await room.setGitHubCreateIntent(agent.id, task.id, input);
  for (const variant of [{ ...input, name: "changed" }, { ...input, visibility: "public" as const }, input]) {
    if (variant === input) task.githubCreateIntent!.login = "another-account";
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

test("failed intent persistence cannot authorize creation from process-local state", async t => {
  const { room, agent, action, actions, setReady, failNextSave, calls } = await fixture(t);
  const task = room.state.tasks!.find(item => item.status === "running")!;
  const input = { owner: "fixture", name: "failed-save", description: "", visibility: "private" as const };
  setReady(); await actions.check(true); failNextSave();
  await assert.rejects(room.setGitHubCreateIntent(agent.id, task.id, input), /durable save failed/);
  assert.equal(task.githubCreateIntent, undefined);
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
  await room.setGitHubCreateIntent(agent.id, task.id, { owner: "fixture", name: "app", description: "" });
  failRoomSaveAfterCreate();
  await assert.rejects(action("create", { owner: "fixture", name: "app", description: "" }), /durable save failed/);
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
      await room.setGitHubCreateIntent(agent.id, task.id, input);
      await action("create", input);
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
