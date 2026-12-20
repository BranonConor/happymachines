import type { Meeting } from "../../server/types";
import type { AgentTask } from "../../server/types";
import { taskReviewHasLaterCodeChanges } from "../../server/task-review-evidence";

export type CachedMeetingPreview<T> = {
  meetingId: string;
  meetingUpdatedAt: number;
  taskRevision: string;
  preview: T;
};

/** Capture the task facts that can change which exact code is in a handoff. */
export function meetingPreviewTaskRevision(meeting: Pick<Meeting, "id" | "owners"> | undefined,
  tasks: readonly AgentTask[]): string {
  if (!meeting) return "";
  return meeting.owners.map(owner => {
    const task = owner.taskId ? tasks.find(item => item.id === owner.taskId && item.agentId === owner.agentId &&
      item.sourceMeetingId === meeting.id) : undefined;
    return [owner.agentId, owner.taskId ?? "", owner.status, owner.repositoryAccess ?? "",
      task?.status ?? "missing", task?.updatedAt ?? 0, task?.assignmentId ?? "", task?.repository ?? "",
      task?.repositoryAccess ?? "", task?.branch ?? "",
      task?.diffSnapshot?.headCommit ?? "", task?.diffSnapshot?.contentFingerprint ?? "",
      task?.humanReview?.decision ?? "", task?.humanReview?.reviewedCommit ?? "",
      task?.humanReview?.contentFingerprint ?? "", task?.humanReview?.updatedAt ?? 0].join("\0");
  }).join("\x01");
}

/** A branch check is valid only for the exact saved handoff and task revisions it checked. */
export function currentMeetingPreview<T>(cached: CachedMeetingPreview<T> | null,
  meeting: Pick<Meeting, "id" | "updatedAt" | "owners"> | undefined,
  tasks: readonly AgentTask[]): T | undefined {
  return cached && meeting?.id === cached.meetingId && meeting.updatedAt === cached.meetingUpdatedAt &&
    meetingPreviewTaskRevision(meeting, tasks) === cached.taskRevision
    ? cached.preview : undefined;
}

/** Count exact current reviews included in the saved combined branch. */
export function meetingIntegrationReviewProgress(meeting: Pick<Meeting, "id" | "owners" | "integrationWorktree"> | undefined,
  tasks: readonly AgentTask[]): { accepted: number; total: number; ready: boolean } {
  const integration = meeting?.integrationWorktree;
  if (!meeting || !integration || !meeting.owners.length) return { accepted: 0, total: 0, ready: false };
  const branchCommits = new Map(integration.branchCommits.map(item => [item.branch, item.commit]));
  const codeBranches: { branch: string; commit: string }[] = [];
  let accepted = 0;
  let total = 0;
  let ready = true;
  for (const owner of meeting.owners) {
    const task = owner.taskId ? tasks.find(item => item.id === owner.taskId && item.agentId === owner.agentId &&
      item.sourceMeetingId === meeting.id) : undefined;
    if (task && owner.repositoryAccess && task.repositoryAccess && owner.repositoryAccess !== task.repositoryAccess) {
      total++;
      ready = false;
      continue;
    }
    if (owner.repositoryAccess === "read" || task?.repositoryAccess === "read") {
      if (owner.status !== "completed") ready = false;
      continue;
    }
    total++;
    const review = task?.humanReview;
    if (owner.status !== "completed" || !task || task.status !== "completed" || !task.repository ||
      task.repository.toLowerCase() !== integration.repository.toLowerCase() || !task.branch ||
      review?.decision !== "accepted" || !review.reviewedCommit || taskReviewHasLaterCodeChanges(task) ||
      branchCommits.get(task.branch) !== review.reviewedCommit) {
      ready = false;
      continue;
    }
    accepted++;
    codeBranches.push({ branch: task.branch, commit: review.reviewedCommit });
  }
  return { accepted, total, ready: ready && codeBranches.length > 0 && codeBranches.length === branchCommits.size };
}

/** Match the saved combined branch to every current, explicitly accepted code result. */
export function meetingIntegrationReadyForPublish(meeting: Pick<Meeting, "id" | "owners" | "integrationWorktree"> | undefined,
  tasks: readonly AgentTask[]): boolean {
  return meetingIntegrationReviewProgress(meeting, tasks).ready;
}
