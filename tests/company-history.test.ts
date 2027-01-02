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
    valuation: { version: 1, value: 120_000 },
  });
});

test("fictional valuation excludes goals overlapping merged assignments and deduplicates verified PRs", () => {
  const objective = (workItemId: string, assignmentId: string) => ({
    workItemId, assignmentId, taskId: "task", agentId: "ceo", goal: "Build", evidence: "Verified", verifiedAt: 1,
  });
  const assignments = [
    { verifiedObjectives: [objective("one", "a"), objective("one", "a"), objective("two", "b")] } as Assignment,
  ];
  const merged = { kind: "reward", source: "merged-pr", assignmentId: "a",
    verifiedPr: { repository: "Acme/Repo", number: 2 } } as ProgressEvent;
  const duplicate = { ...merged, verifiedPr: { repository: "acme/repo", number: 2 } } as ProgressEvent;
  const result = companyHistory({ assignments, progression: [merged, duplicate] });
  assert.equal(result.verifiedGoals, 2);
  assert.equal(result.verifiedMergedPrs, 1);
  assert.deepEqual(result.valuation, { version: 1, value: 120_000 });
});
