const ATTENTION_STATUSES = new Set(["Failed", "Interrupted", "Changes requested"]);

export type TeamPulseCounts = {
  attention: number;
  working: number;
  waiting: number;
  review: number;
};

export function isTeamPulseAttentionStatus(status: string): boolean {
  return ATTENTION_STATUSES.has(status);
}

export function delegationManagerForMeeting<TMeeting extends {
  id: string;
  automaticDelegation?: true;
  sourceAgentId?: string;
}, TAgent extends { id: string; sessionId: string }>(
  meetingId: string | undefined,
  meetings: readonly TMeeting[],
  activeAgents: readonly TAgent[],
): TAgent | undefined {
  if (!meetingId) return undefined;
  const meeting = meetings.find(item => item.id === meetingId && item.automaticDelegation);
  return meeting?.sourceAgentId
    ? activeAgents.find(agent => agent.id === meeting.sourceAgentId)
    : undefined;
}

export function summarizeTeamPulse(statuses: Iterable<string>): TeamPulseCounts {
  const counts: TeamPulseCounts = { attention: 0, working: 0, waiting: 0, review: 0 };
  for (const status of statuses) {
    if (isTeamPulseAttentionStatus(status)) counts.attention += 1;
    else if (status === "In progress") counts.working += 1;
    else if (status === "Waiting" || status === "Queued") counts.waiting += 1;
    else if (status === "Ready to review" || status === "Review again") counts.review += 1;
  }
  return counts;
}
