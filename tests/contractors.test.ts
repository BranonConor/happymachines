import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CodexContractors } from "../server/codex-contractors";
import { ContractorList, contractorsFor } from "../agent-inc-live/src/contractors";
import type { AgentTask } from "../server/types";

test("Codex observes worker status across spawn, wait and close calls without exposing prompts", () => {
  const tracker = new CodexContractors();
  let call = 0;
  const observed = (tool: string, state: string) => tracker.observe({
    type: "collabAgentToolCall", id: `call-${++call}`, tool, status: "inProgress",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status: state, message: "private" } },
    prompt: "private user data",
  }, "started");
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

test("Codex does not infer a worker state from an unreported spawn result", () => {
  const tracker = new CodexContractors();
  assert.deepEqual(tracker.observe({
    type: "collabAgentToolCall", id: "one", tool: "spawnAgent", status: "completed",
    receiverThreadIds: ["worker-1"], agentsStates: {},
  }, "started"), []);
  assert.deepEqual(tracker.observe({
    type: "collabAgentToolCall", id: "two", tool: "spawnAgent", status: "completed",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status: "notFound" } },
  }, "started"), []);
  assert.deepEqual(tracker.observe({
    type: "collabAgentToolCall", id: "three", tool: "spawnAgent", status: "completed",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status: "pendingInit" } },
  }, "started"), []);
});

test("Codex ignores duplicate and late notifications for a finished call", () => {
  const tracker = new CodexContractors();
  const item = { type: "collabAgentToolCall", id: "call-1", tool: "wait",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status: "completed" } } };
  const orphan = { ...item, id: "orphan" };
  assert.deepEqual(tracker.observe({ ...orphan, status: "completed" }, "completed"), []);
  assert.deepEqual(tracker.observe({ ...orphan, status: "inProgress" }, "started"), []);
  assert.equal(tracker.observe({ ...item, status: "inProgress" }, "started").length, 2);
  assert.deepEqual(tracker.observe({ ...item, status: "completed" }, "completed"), []);
  assert.deepEqual(tracker.observe({ ...item, status: "completed" }, "completed"), []);
  assert.deepEqual(tracker.observe({ ...item, status: "inProgress",
    agentsStates: { "worker-1": { status: "running" } } }, "started"), []);
  assert.deepEqual(tracker.observe({ ...item, id: "older-wait", status: "completed",
    agentsStates: { "worker-1": { status: "running" } } }, "completed"), []);
});

test("Codex keeps newer overlapping call observations over older late completions", () => {
  const tracker = new CodexContractors();
  const call = (id: string, state?: string) => ({
    type: "collabAgentToolCall", id, tool: "wait", status: "inProgress",
    receiverThreadIds: ["worker-1"], agentsStates: state ? { "worker-1": { status: state } } : {},
  });
  assert.deepEqual(tracker.observe(call("old"), "started"), []);
  assert.equal(tracker.observe(call("new", "completed"), "started").length, 2);
  assert.deepEqual(tracker.observe(call("old", "running"), "completed"), []);
  assert.deepEqual(tracker.observe(call("new", "completed"), "completed"), []);
});

test("Codex does not let older calls supersede a newer unconfirmed observation", () => {
  for (const status of ["pendingInit", "notFound", "futureStatus"]) {
    const tracker = new CodexContractors();
    const item = (id: string, workerStatus?: string) => ({
      type: "collabAgentToolCall", id, tool: "wait",
      receiverThreadIds: ["worker-1"], agentsStates: workerStatus ? { "worker-1": { status: workerStatus } } : {},
    });
    assert.deepEqual(tracker.observe(item("old"), "started"), []);
    assert.deepEqual(tracker.observe(item("new", status), "started"), []);
    assert.deepEqual(tracker.observe(item("old", "running"), "completed"), []);
    assert.equal(tracker.observe(item("new", "running"), "completed").length, 1);
  }
});

test("Codex preserves terminal state and its high-water mark after a newer unknown report", () => {
  const tracker = new CodexContractors();
  const item = (id: string, workerStatus?: string) => ({
    type: "collabAgentToolCall", id, tool: "wait",
    receiverThreadIds: ["worker-1"], agentsStates: workerStatus ? { "worker-1": { status: workerStatus } } : {},
  });
  assert.equal(tracker.observe(item("initial", "completed"), "started").length, 2);
  assert.deepEqual(tracker.observe(item("old"), "started"), []);
  assert.deepEqual(tracker.observe(item("new", "notFound"), "started"), []);
  assert.deepEqual(tracker.observe(item("old", "errored"), "completed"), []);
});

test("Codex marks a previously running worker unconfirmed when the provider cannot find it", () => {
  const tracker = new CodexContractors();
  const item = (id: string, status: string) => ({
    type: "collabAgentToolCall", id, tool: "wait", status: "inProgress",
    receiverThreadIds: ["worker-1"], agentsStates: { "worker-1": { status } },
  });
  assert.equal(tracker.observe(item("one", "running"), "started").length, 1);
  assert.deepEqual(tracker.observe(item("two", "notFound"), "started"), [{
    type: "tool.execution_complete", data: { toolCallId: "codex-contractor:worker-1", unknown: true },
  }]);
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
  assert.deepEqual(contractorsFor([task], "manager"), [{ id: "task:worker", status: "unknown", startedAt: 2, source: "Provider" }]);
  assert.deepEqual(contractorsFor([task], "someone-else"), []);
});

test("contractor UI shows observed provider and bounded progress under the owning manager", () => {
  const task: AgentTask = {
    id: "task", agentId: "manager", assignmentId: "assignment", userMessageId: "prompt", goal: "Test",
    status: "running", startedAt: 0, updatedAt: 0, traceIds: ["first"], trace: [
      { id: "first", title: "Delegated work", toolName: "task", toolCallId: "claude-task:worker",
        progressToolName: "Read", status: "running", startedAt: 1 },
    ],
  };
  const rendered = renderToStaticMarkup(createElement(ContractorList, { contractors: contractorsFor([task], "manager") }));
  assert.match(rendered, /Claude-reported · Working · Using Read/);
  assert.equal(renderToStaticMarkup(createElement(ContractorList, { contractors: contractorsFor([task], "other") })), "");
});
