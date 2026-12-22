import assert from "node:assert/strict";
import { test } from "node:test";
import { TaskCheckSession, taskCheckFreshness } from "../agent-inc-live/src/task-check-session";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test("checks stay with their originating task across navigation and concurrent runs", async () => {
  const pending = new Map<string, ReturnType<typeof deferred<Response>>>();
  const requests: { taskId: string; action: string }[] = [];
  const session = new TaskCheckSession(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { taskId: string; action: string };
    requests.push(body);
    const next = deferred<Response>();
    pending.set(`${body.taskId}:${body.action}`, next);
    return next.promise;
  });
  const a = session.run("a", { action: "run", name: "test" });
  const b = session.run("b", { action: "run", name: "lint" });
  assert.equal(session.getSnapshot().a.running, true);
  assert.equal(session.getSnapshot().b.running, true);
  const stop = session.stop("a");
  assert.deepEqual(requests.map(({ taskId, action }) => `${taskId}:${action}`), ["a:run", "b:run", "a:stop"]);
  pending.get("a:stop")!.resolve(Response.json({ stopped: true }));
  await stop;
  assert.equal(session.getSnapshot().a.running, true);
  pending.get("b:run")!.resolve(Response.json({ error: "B failed" }, { status: 500 }));
  pending.get("a:run")!.resolve(Response.json({ name: "test", result: "passed", summary: "Passed", codeFingerprint: "a" }));
  await Promise.all([a, b]);
  assert.equal(session.getSnapshot().a.result?.summary, "Passed");
  assert.equal(session.getSnapshot().a.error, "");
  assert.equal(session.getSnapshot().b.error, "B failed");
  assert.equal(session.getSnapshot().b.result, null);
});

test("a pending stop cannot affect a new run and unsubscribed listeners are not called", async () => {
  const run = deferred<Response>();
  const stop = deferred<Response>();
  let calls = 0;
  const session = new TaskCheckSession(async (_url, init) => {
    calls++;
    return JSON.parse(String(init?.body)).action === "stop" ? stop.promise : run.promise;
  });
  let notifications = 0;
  const unsubscribe = session.subscribe(() => { notifications++; });
  const running = session.run("a", { action: "run", name: "test" });
  const stopping = session.stop("a");
  unsubscribe();
  const before = notifications;
  run.resolve(Response.json({ name: "test", result: "passed", summary: "Finished" }));
  await running;
  await session.run("a", { action: "run", name: "test" });
  assert.equal(calls, 2);
  assert.equal(session.getSnapshot().a.stopping, true);
  stop.resolve(Response.json({ error: "Stop failed" }, { status: 500 }));
  await stopping;
  assert.equal(session.getSnapshot().a.error, "Stop failed");
  assert.equal(notifications, before);
});

test("check freshness requires the actual checked and currently displayed code fingerprints", () => {
  assert.equal(taskCheckFreshness("one", "one"), "current");
  assert.equal(taskCheckFreshness("one", "two"), "stale");
  assert.equal(taskCheckFreshness(undefined, "one"), "unknown");
  assert.equal(taskCheckFreshness("one", undefined), "unknown");
});
