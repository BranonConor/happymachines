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

async function fixture(t: test.TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-github-room-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  let saved: Room = { workspace: root, agents: [], connected: false, error: null, revision: 0 };
  const storage: Store = { read: async () => structuredClone(saved), write: async next => { saved = structuredClone(next); } };
  const adapter = new FixtureAdapter();
  const room = await RoomController.open(adapter, storage, root, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, false, undefined, true);
  t.after(() => room.close());
  await room.connect();
  const agent = room.state.agents.find(item => item.id === room.state.ceoAgentId)!;
  const store = new ConnectionStore(join(root, "connections.json"));
  await store.init();
  let ready = false;
  const calls: string[][] = [];
  const actions = new GitHubActions(store, root, async args => {
    calls.push(args);
    if (args[0] === "auth") return JSON.stringify(ready ? [{ login: "fixture", active: true, state: "success", tokenSource: "keyring" }] : []);
    if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
    throw new Error("No external mutation is permitted by this fixture.");
  });
  room.setGitHubActions(actions);
  await room.send(agent.id, "Find my repository and implement the original request.");
  const action = adapter.actions.get(agent.sessionId)!;
  assert.ok(action, "CEO receives provider-neutral capability callback");
  return { room, adapter, agent, action, actions, calls, setReady: () => { ready = true; }, saved: () => saved };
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
  await assert.rejects(action("create", { owner: "fixture", name: "app", description: "Synthetic" }), /Read access/);
  assert.ok(!calls.some(args => args[1] === "create"));
});
