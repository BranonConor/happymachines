import assert from "node:assert/strict";
import { test } from "node:test";
import { ceoTaskAttention } from "../agent-inc-live/src/ceo-task-attention";
import type { Agent, AgentTask, Room } from "../server/types";

const agent = { id: "worker", personaId: "worker", assignmentId: "assignment", archived: false } as Agent;
const task = (id: string, overrides: Partial<AgentTask> = {}): AgentTask => ({
  id, agentId: "worker", assignmentId: "assignment", userMessageId: id, goal: id,
  status: "failed", startedAt: 1, updatedAt: 1, traceIds: [], trace: [], ...overrides,
});
const project = (tasks: AgentTask[], workItems: Room["workItems"] = []) =>
  ceoTaskAttention({ agents: [agent], tasks, workItems });

test("CEO attention only includes current reviewable or failed work", () => {
  const review = task("review", { status: "completed", repository: "owner/repo", branch: "work",
    repositoryAccess: "edit", diffSnapshot: { repository: "owner/repo", branch: "work", updatedAt: 1,
      files: [{ path: "a.ts", status: "modified", additions: 1, deletions: 0 }], truncated: false } });
  const accepted = task("accepted", { ...review, id: "accepted",
    humanReview: { decision: "accepted", criteria: [], note: "", updatedAt: 1 } });
  const old = task("old", { workItemId: "group", attempt: 1 });
  const running = task("running", { workItemId: "group", attempt: 2, status: "running" });
  const failed = task("failed", { recoveryAction: "fresh-worktree" });
  assert.deepEqual(project([review, accepted, old, running, failed]).map(item =>
    [item.task.id, item.review, item.retry]), [["review", true, false], ["failed", false, true]]);
  assert.deepEqual(ceoTaskAttention({ agents: [{ ...agent, assignmentId: "new" }], tasks: [failed], workItems: [] }), []);
  assert.equal(ceoTaskAttention({ agents: [{ ...agent, personaId: "other-persona" }],
    tasks: [failed], workItems: [] })[0]?.agent.id, "worker");
});
