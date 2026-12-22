import assert from "node:assert/strict";
import test from "node:test";
import { meetingRecommendationCandidates } from "../agent-inc-live/src/meeting-recommendations.js";

const candidates = [{ id: "manager" }, { id: "writer" }, { id: "reviewer" }, { id: "designer" }];

test("meeting recommendations use the manager's configured team", () => {
  assert.deepEqual(meetingRecommendationCandidates(candidates, "manager", ["reviewer", "writer"]), [
    { id: "writer" }, { id: "reviewer" },
  ]);
});

test("an explicitly empty manager team does not recommend office-wide coworkers", () => {
  assert.deepEqual(meetingRecommendationCandidates(candidates, "manager", []), []);
});

test("the legacy entire-office team recommends all available coworkers except the manager", () => {
  assert.deepEqual(meetingRecommendationCandidates(candidates, "manager"), [
    { id: "writer" }, { id: "reviewer" }, { id: "designer" },
  ]);
});
