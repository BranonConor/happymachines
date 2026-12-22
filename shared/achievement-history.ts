import type { Meeting } from "../server/types.js";

export const MAX_VISIBLE_ACCEPTED_HANDOFFS = 20;

/** A read-only view of retained human reviews; it never creates rewards. */
export function acceptedHandoffHistory(meetings: readonly Meeting[], personaId: string) {
  const records = meetings.flatMap(meeting => meeting.owners.flatMap(owner => {
    const review = owner.outcome?.review;
    if (owner.agentId !== personaId || owner.status !== "completed" || !owner.taskId ||
      review?.decision !== "accepted" || review.stale !== false) return [];
    return [{
      meetingId: meeting.id,
      taskId: owner.taskId,
      assignmentId: owner.assignmentId,
      task: owner.task,
      note: review.note,
      reviewedAt: review.updatedAt,
    }];
  })).sort((a, b) => b.reviewedAt - a.reviewedAt || a.meetingId.localeCompare(b.meetingId));
  const seen = new Set<string>();
  const unique = records.filter(record => {
    if (seen.has(record.taskId)) return false;
    seen.add(record.taskId);
    return true;
  });
  return { total: unique.length, records: unique.slice(0, MAX_VISIBLE_ACCEPTED_HANDOFFS) };
}
