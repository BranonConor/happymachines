import type { AgentTask, AgentTaskReviewVersion, AgentVerificationRecord } from "./types.js";

export function isTaskReviewVersion(value: unknown): value is AgentTaskReviewVersion {
  if (!value || typeof value !== "object") return false;
  const { contentFingerprint, headCommit } = value as Partial<AgentTaskReviewVersion>;
  return typeof contentFingerprint === "string" && /^[0-9a-f]{64}$/.test(contentFingerprint) &&
    typeof headCommit === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(headCommit);
}

export function sameTaskReviewVersion(expected: AgentTaskReviewVersion, current: AgentTaskReviewVersion): boolean {
  return expected.contentFingerprint === current.contentFingerprint && expected.headCommit === current.headCommit;
}

/** GitHub checks and reviews describe a PR's committed head. */
export function pullRequestEvidenceScope(headCommit?: string, pullRequestHead?: string, workingTreeDirty?: boolean) {
  if (!headCommit || !pullRequestHead) return "unknown";
  if (headCommit.toLowerCase() !== pullRequestHead.toLowerCase()) return "different";
  return workingTreeDirty ? "committed-only" : workingTreeDirty === false ? "current" : "unknown";
}

/** Compare exact code when available. Use recorded changes for older results. */
export function verificationHasLaterCodeChanges(
  task: Pick<AgentTask, "events" | "diffSnapshot">,
  verification: AgentVerificationRecord,
): boolean {
  if (verification.codeFingerprint && task.diffSnapshot?.contentFingerprint) {
    return verification.codeFingerprint !== task.diffSnapshot.contentFingerprint;
  }
  return (task.events ?? []).some(event => event.type === "task.diff.updated" && event.sequence > verification.sequence) ||
    (task.diffSnapshot?.updatedAt ?? 0) > verification.occurredAt;
}

/** Keep review models aware of check provenance and whether the check covered this exact diff. */
export function taskReviewVerificationEvidence(
  task: Pick<AgentTask, "verifications">,
  reviewedFingerprint: string,
) {
  return (task.verifications ?? []).slice(-4).map(verification => ({
    result: verification.result,
    source: verification.source ?? "agent",
    freshness: verification.source === "harness"
      ? verification.codeFingerprint === reviewedFingerprint ? "current" : verification.codeFingerprint ? "stale" : "unknown"
      : "reported, not independently verified",
    summary: verification.summary,
    ...(verification.checkProfile ? { checkProfile: {
      label: verification.checkProfile.label,
      version: verification.checkProfile.version,
    } } : {}),
    ...(verification.source === "harness" && verification.output ? { output: verification.output.slice(-1_800) } : {}),
  }));
}

/** Monotonic boundary for check records included in an advisory review. */
export function taskVerificationSequence(task: Pick<AgentTask, "verifications">): number {
  return Math.max(0, ...(task.verifications ?? []).map(item => Number.isSafeInteger(item.sequence) ? item.sequence : 0));
}

export function taskReviewHasLaterCodeChanges(
  task: Pick<AgentTask, "repository" | "branch" | "events" | "diffSnapshot" | "humanReview">,
): boolean {
  const review = task.humanReview;
  if (review?.decision !== "accepted") return false;
  if (task.repository && task.branch) {
    const current = task.diffSnapshot?.contentFingerprint;
    if (review.reviewedCommit && task.diffSnapshot?.headCommit && review.reviewedCommit !== task.diffSnapshot.headCommit) return true;
    if (review.contentFingerprint) return review.contentFingerprint !== current;
    // Older reviews did not record the exact code they covered.
    if (current) return true;
  }
  return (task.events ?? []).some(event => event.type === "task.diff.updated" && event.occurredAt > review.updatedAt) ||
    (task.diffSnapshot?.updatedAt ?? 0) > review.updatedAt;
}

export function taskHasReviewableChanges(
  task: Pick<AgentTask, "repositoryAccess" | "repository" | "branch" | "diffSnapshot">,
): boolean {
  return task.repositoryAccess !== "read" &&
    Boolean(task.repository && task.branch && task.diffSnapshot?.files.length);
}
