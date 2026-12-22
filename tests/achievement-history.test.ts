import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptedHandoffHistory, MAX_VISIBLE_ACCEPTED_HANDOFFS } from "../shared/achievement-history.js";
import { meetingRecommendationCandidates } from "../agent-inc-live/src/meeting-recommendations.js";
import type { Meeting } from "../server/types.js";

function handoff(id: string, agentId = "worker"): Meeting {
  return {
    id, kind: "meeting", status: "completed", agenda: "Work", participantIds: ["manager", agentId],
    sharedText: "", maxTurns: 1, nextIndex: 1, turns: [], summary: "", createdAt: 1, updatedAt: 2,
    owners: [{ agentId, task: `Task ${id}`, taskId: `task-${id}`, assignmentId: `assignment-${id}`,
      status: "completed", outcome: { completedAt: 2, review: {
        decision: "accepted", criteria: ["met"], note: `Reviewed ${id}`, updatedAt: 3, stale: false,
      } } }],
  };
}

test("history only projects explicitly accepted, current handoffs with source attribution", () => {
  const accepted = handoff("accepted");
  const stale = handoff("stale");
  stale.owners[0].outcome!.review!.stale = true;
  const unknown = handoff("unknown");
  delete unknown.owners[0].outcome!.review!.stale;
  const unreviewed = handoff("unreviewed");
  delete unreviewed.owners[0].outcome!.review;
  const changes = handoff("changes");
  changes.owners[0].outcome!.review!.decision = "changes-requested";
  const queued = handoff("queued");
  queued.owners[0].status = "queued";
  const missingTask = handoff("missing");
  delete missingTask.owners[0].taskId;
  const other = handoff("other", "other-worker");
  const meetings = [accepted, stale, unknown, unreviewed, changes, queued, missingTask, other];
  const before = structuredClone(meetings);
  assert.deepEqual(acceptedHandoffHistory(meetings, "worker"), { total: 1, records: [{
    meetingId: "accepted", taskId: "task-accepted", assignmentId: "assignment-accepted",
    task: "Task accepted", note: "Reviewed accepted", reviewedAt: 3,
  }] });
  assert.deepEqual(meetings, before, "projection does not mutate retained evidence");
  assert.equal(acceptedHandoffHistory(meetings, "manager").total, 0);
});

test("history is deduplicated and bounded without changing teammate eligibility", () => {
  const meetings = Array.from({ length: 25 }, (_, i) => {
    const item = handoff(String(i));
    item.owners[0].outcome!.review!.updatedAt = i + 10;
    return item;
  });
  const duplicate = structuredClone(meetings[24]);
  duplicate.id = "duplicate";
  duplicate.owners[0].outcome!.review!.updatedAt = 100;
  meetings.push(duplicate);
  const candidates = [{ id: "manager" }, { id: "worker" }, { id: "excluded" }];
  const eligibleBefore = meetingRecommendationCandidates(candidates, "manager", ["worker"]);
  const history = acceptedHandoffHistory(meetings, "worker");
  assert.equal(history.total, 25);
  assert.equal(history.records.length, MAX_VISIBLE_ACCEPTED_HANDOFFS);
  assert.equal(history.records[0].meetingId, "duplicate");
  assert.equal(history.records.filter(record => record.taskId === "task-24").length, 1);
  assert.deepEqual(meetingRecommendationCandidates(candidates, "manager", ["worker"]), eligibleBefore);
});
