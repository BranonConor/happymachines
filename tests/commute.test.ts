import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_OFFICE_ENVIRONMENT as office } from "../agent-inc/game/environment-content.js";
import { applyShift, localClockTime, nextShiftChange } from "../agent-inc-live/src/commute.js";
import { createLiveWorldScene, reconcileLiveWorldScene } from "../agent-inc-live/src/live-world-simulation.js";
import type { WorkstationActorProjection } from "../agent-inc-live/src/world-projection.js";

const hour = (h: number) => new Date(2026, 6, 7, h).getTime();
test("local shift changes are exact even without room events", () => {
  assert.equal(nextShiftChange(hour(7)), hour(8));
  assert.equal(nextShiftChange(hour(8)), hour(17));
  assert.equal(nextShiftChange(hour(17)), hour(32));
});
test("idle agents go home, work recalls them immediately, morning restores normal breaks", () => {
  const scene = createLiveWorldScene(office);
  const occupied: boolean[] = [];
  const workstation: WorkstationActorProjection = {
    slot: 0, workstationRecipeId: office.desks[0]!.workstationId, destination: { x: 1, z: 1 },
    actor: { name: "Lee", key: "lee", sessionTitle: "Lee", helper: false, activity: "", status: "idle", idleSince: hour(16) },
  };
  function project(now: number) {
    reconcileLiveWorldScene(scene, [workstation], occupied, office, now);
    return applyShift(scene, [workstation], now);
  }
  assert.deepEqual(project(hour(17)), [0]);
  assert.deepEqual(scene.activeAgentSlots, []);
  workstation.actor!.status = "thinking";
  assert.deepEqual(project(hour(18)), []);
  assert.deepEqual(scene.activeAgentSlots, [0]);
  assert.equal(scene.agents[0]!.taskId, 1);
  workstation.actor!.status = "idle";
  assert.deepEqual(project(hour(31)), [0]);
  assert.deepEqual(project(hour(32)), []);
  assert.deepEqual(scene.agents[0]!.target, office.coffee!.breakSpots[0]);
});

test("office clock follows the same local wall time as shift scheduling", () => {
  assert.equal(localClockTime(hour(8)), 8 / 24);
  assert.equal(localClockTime(hour(17)), 17 / 24);
  assert.equal(localClockTime(new Date(2026, 6, 7, 18, 30).getTime()), 18.5 / 24);
});
