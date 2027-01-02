import assert from "node:assert/strict";
import { test } from "node:test";
import { observedCodexEmployees, projectObservedEmployees } from "../agent-inc-live/src/native-workforce";
import type { AgentTask, Assignment } from "../server/types";
import type { WorkstationActorProjection } from "../agent-inc-live/src/world-projection";

const ceo = { id: "ceo", sessionId: "root-thread", assignmentId: "assignment" };
const assignment = { id: "assignment", sessionId: "root-thread", modelProfile: { engine: "chatgpt-plan" } } as Assignment;
const task = (status: AgentTask["status"], worker: string, traceStatus: "running" | "done" = "running"): AgentTask => ({
  id: `task-${worker}`, agentId: "ceo", assignmentId: "assignment", userMessageId: "message", goal: "Work",
  status, startedAt: 1, updatedAt: 2, traceIds: [worker],
  trace: [{ id: worker, toolCallId: `codex-contractor:${worker}`, toolName: "task",
    title: "Delegated work", status: traceStatus, startedAt: 1 }],
});

test("only running, identity-bearing Codex worker observations create scene employees", () => {
  const first = task("running", "worker-a");
  first.trace.push({ ...first.trace[0], id: "duplicate", startedAt: 2 });
  const employees = observedCodexEmployees(ceo, [assignment], [first, task("completed", "worker-b"),
    task("running", "worker-c", "done")]);
  assert.equal(employees.length, 1);
  assert.equal(employees[0].id, "codex:root-thread:worker-a");
  assert.deepEqual(observedCodexEmployees(ceo, [], [first]), []);
  assert.deepEqual(observedCodexEmployees({ ...ceo, sessionId: "other" }, [assignment], [first]), []);
  assert.deepEqual(observedCodexEmployees(ceo, [{ ...assignment, modelProfile: { ...assignment.modelProfile!, engine: "claude-code" } }], [first]), []);
  assert.deepEqual(observedCodexEmployees(ceo, [assignment], [{ ...first, assignmentId: "other" }]), []);
});

test("observed employees retain seats across reorder without replacing a real actor", () => {
  const employees = observedCodexEmployees(ceo, [assignment], [task("running", "a"), task("running", "b")]);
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
