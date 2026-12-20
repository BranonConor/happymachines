import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("local quality metrics aggregate task outcomes without exposing private task data", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-metrics-"));
  const statePath = join(root, "private-fixture-state.json");
  try {
    await writeFile(statePath, JSON.stringify({
      workItems: [
        { id: "SECRET_ITEM_ID_A", status: "completed" },
        { id: "SECRET_ITEM_ID_B", status: "failed" },
      ],
      meetings: [
        { id: "SECRET_CLEAN_REVIEW", integrationPreviewObservedAt: 10_000 },
        { id: "SECRET_CONFLICTING_REVIEW", integrationPreviewObservedAt: 20_000,
          integrationConflictObservedAt: 21_000 },
      ],
      tasks: [
        { id: "SECRET_TASK_OLD", workItemId: "SECRET_ITEM_ID_A", attempt: 1, status: "failed",
          goal: "SECRET_PROMPT", repository: "SECRET_REPOSITORY", error: "Private failure detail" },
        { id: "SECRET_TASK_DONE", workItemId: "SECRET_ITEM_ID_A", attempt: 2, status: "completed",
          startedAt: 1_000, completedAt: 61_000, diffSnapshot: { files: [{ path: "SECRET_PATH" }] },
          humanReview: { decision: "changes-requested", updatedAt: 121_000 },
          verifications: [{ result: "passed" }], events: [{ type: "task.overlap.detected" }] },
        { id: "SECRET_TASK_FAILED", workItemId: "SECRET_ITEM_ID_B", attempt: 1, status: "failed",
          verifications: [{ result: "failed" }] },
      ],
    }));

    const output = execFileSync(process.execPath, ["scripts/harness-metrics.mjs", "--state", statePath], { encoding: "utf8" });
    assert.match(output, /Work items completed: 50% \(1\/2\) of terminal items/);
    assert.match(output, /Median request-to-reviewable-result time: 1\.0 min/);
    assert.match(output, /Tasks recovered after failure\/interruption: 50% \(1\/2\)/);
    assert.match(output, /Reported verification pass rate: 50% \(1\/2\)/);
    assert.match(output, /Work items with an observed parallel-edit overlap: 100% \(1\/1\) of completed items/);
    assert.match(output, /Team reviews with an observed merge conflict: 50% \(1\/2\) of checked team reviews/);
    assert.match(output, /Median wait for human review: 1\.0 min/);
    assert.match(output, /Reviewed latest results that requested changes: 100% \(1\/1\)/);
    assert.doesNotMatch(output, /SECRET_|Private failure detail|private-fixture-state/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
