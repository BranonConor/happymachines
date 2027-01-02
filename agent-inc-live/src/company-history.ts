import type { Room } from "../../server/types";

/** Reconstruct accomplishments from durable, explicitly verified records. */
export function companyHistory(room: Pick<Room, "nativeWorkers" | "nativeWorkforceHistory" | "assignments" | "progression">) {
  const verifiedGoals = new Set((room.assignments ?? []).flatMap(assignment =>
    (assignment.verifiedObjectives ?? []).map(objective => objective.workItemId)));
  const mergedPrs = new Set((room.progression ?? []).flatMap(event =>
    event.kind === "reward" && event.source === "merged-pr" && event.verifiedPr
      ? [`${event.verifiedPr.repository.toLowerCase()}#${event.verifiedPr.number}`] : []));
  return {
    recordedHires: room.nativeWorkers?.length ?? 0,
    peakObserved: room.nativeWorkforceHistory?.peakObserved,
    observedDepartures: room.nativeWorkforceHistory?.observedDepartures,
    verifiedGoals: verifiedGoals.size,
    verifiedMergedPrs: mergedPrs.size,
  };
}
