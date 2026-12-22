export function meetingRecommendationCandidates<T extends { id: string }>(
  candidates: readonly T[],
  managerId: string,
  teamMemberIds?: readonly string[],
): T[] {
  const team = teamMemberIds === undefined ? undefined : new Set(teamMemberIds);
  return candidates.filter(candidate => candidate.id !== managerId && (team === undefined || team.has(candidate.id)));
}
