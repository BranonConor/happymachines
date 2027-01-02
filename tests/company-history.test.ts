import assert from "node:assert/strict";
import { test } from "node:test";
import { companyHistory } from "../agent-inc-live/src/company-history";
import type { Assignment } from "../server/types";
import type { ProgressEvent } from "../server/progression";

test("company history counts unique verified outcomes, not provider completion claims", () => {
  const objective = { workItemId: "goal-1", taskId: "task-1", agentId: "ceo", assignmentId: "assignment",
    goal: "Build", evidence: "Verified by user", verifiedAt: 1 };
  const assignment = { verifiedObjectives: [objective, objective] } as Assignment;
  const merged = { kind: "reward", source: "merged-pr", verifiedPr: { repository: "Acme/Repo", number: 2 } } as ProgressEvent;
  const unverified = { kind: "reward", source: "merged-pr" } as ProgressEvent;
  assert.deepEqual(companyHistory({ assignments: [assignment], progression: [merged, merged, unverified] }), {
    recordedHires: 0, peakObserved: undefined, observedDepartures: undefined, verifiedGoals: 1, verifiedMergedPrs: 1,
  });
});
