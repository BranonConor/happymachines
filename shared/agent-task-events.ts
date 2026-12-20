/** Provider-neutral lifecycle and delivery signals owned by the harness. */
export const AGENT_TASK_EVENT_TYPES = [
  "task.started", "workspace.started", "workspace.ready", "tool.started", "tool.completed", "tool.failed",
  "tool.unknown", "tool.cancelled", "verification.started", "verification.passed", "verification.failed", "verification.blocked",
  "task.progress", "task.plan.updated", "task.diff.updated", "task.delivery.updated", "task.delegated", "task.completed", "task.cancelled", "task.failed",
  "delegation.proposed", "delegation.dismissed",
  "task.interrupted", "task.overlap.detected", "task.scope.expanded", "review.automated", "review.accepted", "review.changes-requested",
] as const;

export type AgentTaskEventType = typeof AGENT_TASK_EVENT_TYPES[number];
