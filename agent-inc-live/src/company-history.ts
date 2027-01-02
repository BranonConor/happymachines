import type { Room } from "../../server/types";

export const FICTIONAL_VALUATION_POLICY_V1 = {
  version: 1, startingValue: 100_000, verifiedGoal: 5_000, mergedPullRequest: 15_000,
} as const;

/** Reconstruct accomplishments from durable, explicitly verified records. */
export function companyHistory(room: Pick<Room, "nativeWorkers" | "nativeWorkforceHistory" | "assignments" | "progression">) {
  const verifiedGoals = new Map<string, Set<string>>();
  for (const assignment of room.assignments ?? []) {
    for (const objective of assignment.verifiedObjectives ?? []) {
      const owners = verifiedGoals.get(objective.workItemId) ?? new Set<string>();
      owners.add(objective.assignmentId);
      verifiedGoals.set(objective.workItemId, owners);
    }
  }
  const mergedPrs = new Set<string>();
  const mergedAssignments = new Set<string>();
  for (const event of room.progression ?? []) {
    if (event.kind !== "reward" || event.source !== "merged-pr" || !event.verifiedPr) continue;
    mergedPrs.add(`${event.verifiedPr.repository.toLowerCase()}#${event.verifiedPr.number}`);
    if (event.assignmentId) mergedAssignments.add(event.assignmentId);
  }
  const separatelyValuedGoals = [...verifiedGoals.values()].filter(owners =>
    [...owners].every(id => !mergedAssignments.has(id))).length;
  const policy = FICTIONAL_VALUATION_POLICY_V1;
  return {
    recordedHires: room.nativeWorkers?.length ?? 0,
    peakObserved: room.nativeWorkforceHistory?.peakObserved,
    observedDepartures: room.nativeWorkforceHistory?.observedDepartures,
    verifiedGoals: verifiedGoals.size,
    verifiedMergedPrs: mergedPrs.size,
    valuation: { version: policy.version, value: policy.startingValue +
      separatelyValuedGoals * policy.verifiedGoal + mergedPrs.size * policy.mergedPullRequest },
  };
}
