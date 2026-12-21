import type { Meeting } from "../server/types.js";

export type TeamRapport = { completedHandoffs: number; acceptedReviews: number };

/** Collaboration history reflects completed work and retained reviews, not invented personality scores. */
export function teamRapport(meetings: readonly Meeting[], managerId: string, teammateId: string): TeamRapport {
  let completedHandoffs = 0;
  let acceptedReviews = 0;
  for (const meeting of meetings) {
    if (meeting.sourceAgentId !== managerId) continue;
    const owner = meeting.owners.find(item => item.agentId === teammateId);
    if (!owner || owner.status !== "completed") continue;
    completedHandoffs++;
    if (owner.outcome?.review?.decision === "accepted" && !owner.outcome.review.stale) acceptedReviews++;
  }
  return { completedHandoffs, acceptedReviews };
}
