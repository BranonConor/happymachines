import type { AgentTask, Meeting, PrerequisiteCodeVersion } from "./types.js";

type MeetingDependencyOwner = {
  agentId: string;
  status?: string;
  dependsOn?: readonly string[];
  outcome?: { review?: { decision?: string } };
};

type MeetingPlanOwner = { agentId: string; task: string; dependsOn?: readonly string[] };

export function validPrerequisiteCode(value: unknown): value is PrerequisiteCodeVersion[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 3 &&
    value.every(entry => entry && typeof entry.agentId === "string" && entry.agentId.length > 0 &&
      entry.agentId.length <= 200 && typeof entry.commit === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(entry.commit));
}

/** Compare only committed versions actually supplied to a completed Read task. */
export function usedEarlierPrerequisiteCode(meeting: Meeting, owner: Meeting["owners"][number],
  tasks: ReadonlyMap<string, AgentTask>, currentCommits?: ReadonlyMap<string, string>): boolean {
  if (owner.status !== "completed" || !owner.dependsOn?.length) return false;
  const candidate = owner.taskId ? tasks.get(owner.taskId) : undefined;
  const task = candidate?.agentId === owner.agentId && candidate.sourceMeetingId === meeting.id ? candidate : undefined;
  if ((owner.repositoryAccess ?? task?.repositoryAccess) !== "read") return false;
  const evidence = task?.prerequisiteCode ?? owner.outcome?.prerequisiteCode;
  return evidence?.some(({ agentId, commit }) => {
    const source = meeting.owners.find(item => item.agentId === agentId && item.status === "completed");
    if (!source?.taskId || !owner.dependsOn?.includes(agentId)) return false;
    const candidate = tasks.get(source.taskId);
    const sourceTask = candidate?.agentId === agentId && candidate.sourceMeetingId === meeting.id ? candidate : undefined;
    const latest = currentCommits?.get(source.taskId) ?? sourceTask?.diffSnapshot?.headCommit ?? source.outcome?.diff?.headCommit;
    return !!latest && latest.toLowerCase() !== commit.toLowerCase();
  }) ?? false;
}

/** Compare a retried handoff submission without depending on form array order. */
export function sameMeetingPlan(
  leftSummary: string,
  leftOwners: readonly MeetingPlanOwner[],
  rightSummary: string,
  rightOwners: readonly MeetingPlanOwner[],
): boolean {
  const fingerprint = (summary: string, owners: readonly MeetingPlanOwner[]) => JSON.stringify({
    summary: summary.trim(),
    owners: owners.map(owner => ({ agentId: owner.agentId, task: owner.task.trim(),
      dependsOn: [...(owner.dependsOn ?? [])].sort() }))
      .sort((left, right) => left.agentId.localeCompare(right.agentId)),
  });
  return fingerprint(leftSummary, leftOwners) === fingerprint(rightSummary, rightOwners);
}

/** Check that a handoff has one owner per agent and forms a valid dependency DAG. */
export function validMeetingOwnerDependencies(owners: readonly MeetingDependencyOwner[]): boolean {
  const byAgent = new Map(owners.map(owner => [owner.agentId, owner]));
  if (byAgent.size !== owners.length) return false;

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (agentId: string): boolean => {
    if (visiting.has(agentId)) return false;
    if (visited.has(agentId)) return true;
    const owner = byAgent.get(agentId);
    if (!owner) return false;
    visiting.add(agentId);
    for (const dependency of owner.dependsOn ?? []) {
      if (dependency === agentId || !byAgent.has(dependency) || !visit(dependency)) return false;
    }
    visiting.delete(agentId);
    visited.add(agentId);
    return true;
  };
  return [...byAgent.keys()].every(visit);
}

/** Find a failed or interrupted prerequisite anywhere in an owner's dependency chain. */
export function failedMeetingDependency<T extends MeetingDependencyOwner>(
  owners: readonly T[],
  agentId: string,
): T | undefined {
  const visited = new Set<string>([agentId]);
  const visit = (currentAgentId: string): T | undefined => {
    const current = owners.find(owner => owner.agentId === currentAgentId);
    for (const dependencyId of current?.dependsOn ?? []) {
      if (visited.has(dependencyId)) continue;
      visited.add(dependencyId);
      const dependency = owners.find(owner => owner.agentId === dependencyId);
      if (dependency?.status === "failed" || dependency?.status === "interrupted" || dependency?.status === "cancelled") return dependency;
      const nested = visit(dependencyId);
      if (nested) return nested;
    }
    return undefined;
  };
  return visit(agentId);
}

/** Find a prerequisite awaiting revision anywhere in an owner's dependency chain. */
export function changesRequestedMeetingDependency<T extends MeetingDependencyOwner>(
  owners: readonly T[],
  agentId: string,
): T | undefined {
  const visited = new Set<string>([agentId]);
  const visit = (currentAgentId: string): T | undefined => {
    const current = owners.find(owner => owner.agentId === currentAgentId);
    for (const dependencyId of current?.dependsOn ?? []) {
      if (visited.has(dependencyId)) continue;
      visited.add(dependencyId);
      const dependency = owners.find(owner => owner.agentId === dependencyId);
      if (dependency?.status === "completed" && dependency.outcome?.review?.decision === "changes-requested") return dependency;
      const nested = visit(dependencyId);
      if (nested) return nested;
    }
    return undefined;
  };
  return visit(agentId);
}
