import assert from "node:assert/strict";
import { test } from "node:test";
import { CodexContractors } from "../server/codex-contractors";
import { contractorsFor } from "../agent-inc-live/src/contractors";
import type { AgentTask } from "../server/types";

test("Codex observes worker status across spawn, wait and close calls without exposing prompts", () => {
  const tracker = new CodexContractors();
  const observed = (tool: string, state: string) => tracker.observe({
    type: "collabAgentToolCall", tool, status: "completed",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status: state, message: "private" } },
    prompt: "private user data",
  });
  const started = observed("spawnAgent", "running");
  assert.equal(started.length, 1);
  assert.equal(started[0].type, "tool.execution_start");
  assert.deepEqual(observed("wait", "running"), []);
  const finished = observed("wait", "completed");
  assert.equal(finished.length, 1);
  assert.equal(finished[0].type, "tool.execution_complete");
  assert.deepEqual(observed("closeAgent", "shutdown"), []);
  assert.ok(!JSON.stringify([...started, ...finished]).includes("private"));
  assert.equal(observed("followupTask", "running")[0].type, "tool.execution_start");
  assert.equal(observed("wait", "errored")[0].type, "tool.execution_complete");
});

test("contractor list collapses repeated thread work and avoids showing finished turns as running", () => {
  const task: AgentTask = {
    id: "task", agentId: "manager", assignmentId: "assignment", userMessageId: "prompt", goal: "Test",
    status: "completed", startedAt: 0, updatedAt: 0, traceIds: ["first", "second", "other"], trace: [
      { id: "first", title: "Delegated work", toolName: "task", toolCallId: "worker", status: "done", startedAt: 1 },
      { id: "second", title: "Delegated work", toolName: "task", toolCallId: "worker", status: "running", startedAt: 2 },
      { id: "other", title: "Command", toolName: "bash", status: "done", startedAt: 3 },
    ],
  };
  assert.deepEqual(contractorsFor([task], "manager"), [{ id: "task:worker", status: "unknown", startedAt: 2 }]);
  assert.deepEqual(contractorsFor([task], "someone-else"), []);
});
