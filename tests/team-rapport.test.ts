import assert from "node:assert/strict";
import { test } from "node:test";
import type { Meeting } from "../server/types";
import { teamRapport } from "../shared/team-rapport";

test("rapport counts completed manager handoffs and only current accepted reviews", () => {
  const meeting = (manager: string, owner: Meeting["owners"][number]): Meeting => ({
    id: manager + owner.agentId, kind: "meeting", status: "completed", sourceAgentId: manager,
    agenda: "", participantIds: [manager, owner.agentId], sharedText: "", maxTurns: 2,
    nextIndex: 2, turns: [], summary: "", owners: [owner], createdAt: 0, updatedAt: 0,
  });
  const owner = (status: Meeting["owners"][number]["status"], stale?: boolean): Meeting["owners"][number] => ({
    agentId: "worker", task: "Work", status,
    ...(stale !== undefined ? { outcome: { completedAt: 1,
      review: { decision: "accepted", criteria: [], note: "", updatedAt: 1, stale } } } : {}),
  });
  const meetings = [
    meeting("manager", owner("completed", false)),
    meeting("manager", owner("completed", true)),
    meeting("manager", owner("queued")),
    meeting("other", owner("completed", false)),
  ];
  assert.deepEqual(teamRapport(meetings, "manager", "worker"), { completedHandoffs: 2, acceptedReviews: 1 });
  assert.deepEqual(teamRapport(meetings, "manager", "unknown"), { completedHandoffs: 0, acceptedReviews: 0 });
});
