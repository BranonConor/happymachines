import assert from "node:assert/strict";
import { test } from "node:test";
import { observedCodexEmployees, projectObservedEmployees } from "../agent-inc-live/src/native-workforce";
import type { AgentTask, NativeWorker } from "../server/types";
import type { WorkstationActorProjection } from "../agent-inc-live/src/world-projection";

const ceo = { id: "ceo", sessionId: "root-thread", assignmentId: "assignment" };
const worker = (id: string, status: NativeWorker["status"] = "working"): NativeWorker => ({
  provider: "codex", workerId: id, agentId: "ceo", sessionId: "root-thread",
  status, firstObservedAt: 1, updatedAt: 2, taskId: `task-${id}`,
});
const task = (status: AgentTask["status"], worker: string, traceStatus: "running" | "done" = "running"): AgentTask => ({
  id: `task-${worker}`, agentId: "ceo", assignmentId: "assignment", userMessageId: "message", goal: "Work",
  status, startedAt: 1, updatedAt: 2, traceIds: [worker],
  trace: [{ id: worker, toolCallId: `codex-contractor:${worker}`, toolName: "task",
    title: "Delegated work", status: traceStatus, startedAt: 1 }],
});

test("only current identity-bearing Codex observations create scene employees", () => {
  const first = task("running", "worker-a");
  const employees = observedCodexEmployees(ceo, [worker("worker-a"), worker("worker-b"), worker("worker-c", "completed")],
    [first, task("completed", "worker-b"), task("running", "worker-c", "done")]);
  assert.equal(employees.length, 2);
  assert.equal(employees[0].id, "codex:root-thread:worker-a");
  assert.equal(employees[1].status, "completed");
  assert.deepEqual(observedCodexEmployees(ceo, [], [first]), []);
  assert.deepEqual(observedCodexEmployees({ ...ceo, sessionId: "other" }, [worker("worker-a")], [first]), []);
  assert.deepEqual(observedCodexEmployees(ceo, [worker("worker-a")], [{ ...first, assignmentId: "other" }]), []);
});

test("completed workers remain unconfirmed while the CEO turn is active, then leave on release", () => {
  const [employee] = observedCodexEmployees(ceo, [worker("a", "completed")], [task("running", "a")]);
  const stations: WorkstationActorProjection[] = [{
    slot: 1, workstationRecipeId: "seat", destination: { x: 0, z: 0 }, actor: null,
  }];
  const actor = projectObservedEmployees(stations, [employee], new Map()).workstations[0].actor!;
  assert.equal(actor.status, "idle");
  assert.equal(actor.availabilityUnconfirmed, true);
  assert.match(actor.activity, /availability unconfirmed/);
  assert.deepEqual(observedCodexEmployees(ceo, [worker("a", "released")], [task("running", "a")]), []);
  assert.deepEqual(observedCodexEmployees(ceo, [worker("a", "completed")], [task("completed", "a")]), []);
});

test("a confirmed initializing worker appears without claiming it is working", () => {
  const employees = observedCodexEmployees(ceo, [worker("a", "starting")], [task("running", "a")]);
  assert.equal(employees[0]?.status, "starting");
  const stations: WorkstationActorProjection[] = [{
    slot: 1, workstationRecipeId: "seat", destination: { x: 0, z: 0 }, actor: null,
  }];
  assert.equal(projectObservedEmployees(stations, employees, new Map()).workstations[0].actor?.activity, "Starting delegated work");
  assert.equal(projectObservedEmployees(stations, employees, new Map()).workstations[0].actor?.status, "thinking");
  assert.deepEqual(observedCodexEmployees(ceo, [worker("a", "unknown")], [task("running", "a")]), []);
});

test("observed employees retain seats across reorder without replacing a real actor", () => {
  const employees = observedCodexEmployees(ceo, [worker("a"), worker("b")], [task("running", "a"), task("running", "b")]);
  const workstations: WorkstationActorProjection[] = [0, 1, 2].map(slot => ({
    slot, workstationRecipeId: `seat-${slot}`, destination: { x: 0, z: 0 }, actor: null,
  }));
  workstations[0].actor = { key: "ceo", name: "CEO", sessionTitle: "CEO", status: "idle", activity: "", helper: false };
  const first = projectObservedEmployees(workstations, employees, new Map());
  const second = projectObservedEmployees(workstations, [...employees].reverse(), first.slots);
  assert.equal(first.unplaced, 0);
  assert.deepEqual([...second.slots].sort(), [...first.slots].sort());
  assert.equal(first.workstations[0].actor?.key, "ceo");
  assert.equal(projectObservedEmployees(workstations.slice(0, 2), employees, new Map()).unplaced, 1);
});
