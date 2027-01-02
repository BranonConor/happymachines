import assert from "node:assert/strict";
import { test } from "node:test";
import { CodexWorkerObservations } from "../server/codex-worker-observations";

test("Codex worker observations distinguish completion, resumption and release", () => {
  const observer = new CodexWorkerObservations();
  const item = (id: string, status: string) => ({
    type: "collabAgentToolCall", id, agentsStates: { worker: { status, message: "private" } },
    prompt: "private",
  });
  const status = (id: string, value: string) => observer.observe(item(id, value), "started");
  assert.deepEqual(status("spawn", "running"), [
    { type: "native_worker.observed", data: { provider: "codex", workerId: "worker", status: "working", identityConfirmed: true } },
  ]);
  const expected = (workerStatus: "completed" | "working" | "released") => [
    { type: "native_worker.observed", data: { provider: "codex", workerId: "worker", status: workerStatus, identityConfirmed: true } },
  ];
  assert.deepEqual(status("wait", "completed"), expected("completed"));
  assert.deepEqual(status("resume", "running"), expected("working"));
  assert.deepEqual(status("close", "shutdown"), expected("released"));
  assert.deepEqual(observer.observe(item("wait", "running"), "completed"), []);
  assert.deepEqual(observer.observe(item("close", "shutdown"), "completed"), []);
  observer.resetTurn();
  assert.deepEqual(status("missing", "notFound"), [{
    type: "native_worker.observed", data: { provider: "codex", workerId: "worker", status: "unknown", identityConfirmed: false },
  }]);
  assert.deepEqual(status("initializing", "pendingInit"), [{
    type: "native_worker.observed", data: { provider: "codex", workerId: "worker", status: "starting", identityConfirmed: true },
  }]);
  assert.deepEqual(status("new-turn", "running"), expected("working"));
});

test("newer worker observations override late earlier calls", () => {
  const observer = new CodexWorkerObservations();
  const item = (id: string, status?: string) => ({ type: "collabAgentToolCall", id,
    agentsStates: status ? { worker: { status } } : {} });
  assert.deepEqual(observer.observe(item("old"), "started"), []);
  assert.equal(observer.observe(item("new", "completed"), "started").length, 1);
  assert.deepEqual(observer.observe(item("old", "running"), "completed"), []);
});
