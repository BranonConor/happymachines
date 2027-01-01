import type { Agent, AgentTask, Room } from "../../server/types";
import { taskHasReviewableChanges, taskReviewHasLaterCodeChanges } from "../../server/task-review-evidence";

export type CeoTaskAttention = { task: AgentTask; agent: Agent; review: boolean; retry: boolean };

export function ceoTaskAttention(room: Pick<Room, "agents" | "tasks" | "workItems">): CeoTaskAttention[] {
  const latest = new Map<string, AgentTask>();
  for (const task of room.tasks ?? []) {
    const key = task.workItemId ?? task.runGroupId ?? task.id;
    const current = latest.get(key);
    if (!current || (task.attempt ?? 1) > (current.attempt ?? 1) ||
      ((task.attempt ?? 1) === (current.attempt ?? 1) && task.updatedAt > current.updatedAt)) latest.set(key, task);
  }
  return [...latest.values()].flatMap(task => {
    const workItem = room.workItems?.find(item => item.id === (task.workItemId ?? task.runGroupId));
    const latestRun = workItem?.activeRunId ?? workItem?.runIds.at(-1);
    if (latestRun && latestRun !== task.id) return [];
    const agent = room.agents.find(item => (item.personaId ?? item.id) === task.agentId &&
      item.assignmentId === task.assignmentId && !item.archived);
    if (!agent) return [];
    const review = task.status === "completed" && !!task.repository && !!task.branch &&
      task.repositoryAccess !== "read" && taskHasReviewableChanges(task) &&
      (!task.humanReview || taskReviewHasLaterCodeChanges(task));
    const retry = ["failed", "interrupted"].includes(task.status);
    return review || retry ? [{ task, agent, review, retry }] : [];
  }).sort((a, b) => b.task.updatedAt - a.task.updatedAt);
}
