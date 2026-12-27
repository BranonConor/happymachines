export type TeamSuccessCheck = { criterion: string; status: "met" | "needs-work" | "not-checked" | "not-reviewed" |
  "advisory-met" | "advisory-needs-work" | "advisory-unclear" };

/** Pair saved handoff checks with any human review; absence stays explicit. */
export function teamSuccessChecks(criteria: readonly string[] | undefined,
  review: readonly ("met" | "needs-work" | "not-checked")[] | undefined,
  advisoryReview?: readonly ("met" | "needs-work" | "unclear")[]): TeamSuccessCheck[] | undefined {
  if (!criteria?.length) return undefined;
  return criteria.slice(0, 8).map((criterion, index) => {
    const advisory = advisoryReview?.[index];
    const advisoryStatus = advisory === "met" ? "advisory-met" : advisory === "needs-work" ? "advisory-needs-work" :
      advisory === "unclear" ? "advisory-unclear" : undefined;
    return { criterion, status: review?.[index] ?? advisoryStatus ?? "not-reviewed" };
  });
}

export function teamSuccessCheckLabel(status: TeamSuccessCheck["status"]): string {
  switch (status) {
    case "met": return "met";
    case "needs-work": return "needs work";
    case "not-checked": return "not checked";
    case "not-reviewed": return "not reviewed";
    case "advisory-met": return "automated review: appears met";
    case "advisory-needs-work": return "automated review: needs work";
    case "advisory-unclear": return "automated review: unclear";
  }
}

export function teamSuccessCheckSummary(checks: readonly TeamSuccessCheck[] | undefined, total: number): string {
  const advisory = checks?.filter(check => check.status.startsWith("advisory-")) ?? [];
  if (advisory.length) return `Advisory review · ${advisory.filter(check => check.status === "advisory-met").length}/${total} appear met`;
  return `Done checks · ${checks?.filter(check => check.status === "met").length ?? 0}/${total} met`;
}

/** Archived references remain saved, but only active outgoing connections restrict delegation. */
export function activeDelegationTeam(teamMemberIds: readonly string[] | undefined,
  activeAgentIds: readonly string[]): string[] | undefined {
  const active = new Set(activeAgentIds);
  const members = teamMemberIds?.filter(id => active.has(id));
  return members?.length ? members : undefined;
}

/** Whether an agent is inside the effective delegation roster. */
export function teamAllowsDelegationTo(teamMemberIds: readonly string[] | undefined, agentId: string): boolean {
  return !teamMemberIds?.length || teamMemberIds.includes(agentId);
}

export type DelegationTeamOption = { id: string; name: string; availability: string; role?: string; specialties?: string[];
  projectAccess?: string; projectAccessDetail?: string };

/** Keep removed-but-selected teammates visible so a manager can clean up its saved roster. */
export function delegationTeamOptions(selectedIds: readonly string[] | undefined,
  activeOptions: readonly DelegationTeamOption[], savedPersonas: readonly { id: string; name: string }[]): DelegationTeamOption[] {
  const activeIds = new Set(activeOptions.map(option => option.id));
  const personaNames = new Map(savedPersonas.map(persona => [persona.id, persona.name]));
  const formerOptions = [...new Set(selectedIds ?? [])].filter(id => !activeIds.has(id)).map(id => ({
    id,
    name: personaNames.get(id) ?? "Former teammate",
    availability: "Former teammate",
  }));
  return [...activeOptions, ...formerOptions];
}

/** Whether this manager currently has at least one available teammate to delegate to. */
export function hasAvailableTeamDelegate(managerId: string, teamMemberIds: readonly string[] | undefined,
  availableAgentIds: readonly string[], activeAgentIds: readonly string[]): boolean {
  const team = activeDelegationTeam(teamMemberIds, activeAgentIds);
  return availableAgentIds.some(agentId => agentId !== managerId && teamAllowsDelegationTo(team, agentId));
}
