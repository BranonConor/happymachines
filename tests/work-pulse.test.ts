import assert from "node:assert/strict";
import { test } from "node:test";
import { delegationManagerForMeeting, isTeamPulseAttentionStatus, summarizeTeamPulse } from "../agent-inc-live/src/work-pulse";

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

test("team pulse routes delegated attention to its manager's team update", () => {
  const meetings = [
    { id: "manual", sourceAgentId: "manager", automaticDelegation: undefined },
    { id: "delegated", sourceAgentId: "manager", automaticDelegation: true as const },
  ];
  const managers = [{ id: "manager", sessionId: "manager-session" }];
  assert.equal(delegationManagerForMeeting("delegated", meetings, managers), managers[0]);
  assert.equal(delegationManagerForMeeting("manual", meetings, managers), undefined);
  assert.equal(delegationManagerForMeeting("missing", meetings, managers), undefined);
});
