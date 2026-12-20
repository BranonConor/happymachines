import assert from "node:assert/strict";
import { test } from "node:test";
import { isTeamPulseAttentionStatus, summarizeTeamPulse } from "../agent-inc-live/src/work-pulse";

test("team pulse surfaces failures and requested changes separately from routine work", () => {
  assert.deepEqual(summarizeTeamPulse([
    "Failed", "Interrupted", "Changes requested", "In progress", "Queued", "Waiting",
    "Ready to review", "Review again", "Finished", "Accepted", "Stopped",
  ]), {
    attention: 3,
    working: 1,
    waiting: 2,
    review: 2,
  });
  assert.equal(isTeamPulseAttentionStatus("Failed"), true);
  assert.equal(isTeamPulseAttentionStatus("Changes requested"), true);
  assert.equal(isTeamPulseAttentionStatus("Review again"), false);
});
