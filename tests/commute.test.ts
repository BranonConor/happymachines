import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_OFFICE_ENVIRONMENT as office } from "../agent-inc/game/environment-content.js";
import { applyShift, isOfficeHours, isVisibleHome, localClockTime, nextShiftChange, shiftProjectionDue } from "../agent-inc-live/src/commute.js";
import { createLiveWorldScene, reconcileLiveWorldScene } from "../agent-inc-live/src/live-world-simulation.js";
import type { WorkstationActorProjection } from "../agent-inc-live/src/world-projection.js";

const hour = (h: number) => new Date(2026, 6, 7, h).getTime();
test("home visibility is bound to the projected snapshot and occupant", () => {
  const identity = { id: "agent-lee", slot: 0, session: "lee", archived: false };
  const projection = { revision: 3, residents: [identity] };
  assert.equal(isVisibleHome(projection, 3, hour(18), identity), true);
  assert.equal(isVisibleHome(projection, 4, hour(18), identity), false, "new room revokes stale homes");
  assert.equal(isVisibleHome(projection, 3, hour(8), identity), false, "morning revokes homes");
  assert.equal(isVisibleHome(null, 3, hour(18), identity), false);
  assert.equal(isVisibleHome(projection, 3, hour(18), { ...identity, session: "replacement" }), false);
  assert.equal(isVisibleHome(projection, 3, hour(18), { ...identity, id: "replacement" }), false);
  assert.equal(isVisibleHome(projection, 3, hour(18), { ...identity, slot: 1 }), false);
  assert.equal(isVisibleHome(projection, 3, hour(18), { ...identity, archived: true }), false);
});
test("local shift changes are exact even without room events", () => {
  assert.equal(nextShiftChange(hour(7)), hour(8));
  assert.equal(nextShiftChange(hour(8)), hour(17));
  assert.equal(nextShiftChange(hour(17)), hour(32));
  assert.equal(isOfficeHours(hour(8) - 1), false);
  assert.equal(isOfficeHours(hour(8)), true);
  assert.equal(isOfficeHours(hour(17) - 1), true);
  assert.equal(isOfficeHours(hour(17)), false);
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
  assert.ok(office.lounge!.seatGroups.some(group => group.seats.some(seat =>
    seat.x === scene.agents[0]!.target.x && seat.z === scene.agents[0]!.target.z)),
  "morning restores the current idle-break destination");
});

test("selected home is revoked on work or meeting recall before and after reprojection", () => {
  const scene = createLiveWorldScene(office);
  const workstation: WorkstationActorProjection = {
    slot: 0, workstationRecipeId: office.desks[0]!.workstationId, destination: { x: 1, z: 1 },
    actor: { name: "Lee", key: "lee", sessionTitle: "Lee", helper: false, activity: "", status: "idle", idleSince: hour(16) },
  };
  const identity = { id: "agent-lee", session: "lee", slot: 0, archived: false };
  const project = (revision: number) => {
    reconcileLiveWorldScene(scene, [workstation], [], office, hour(18));
    const homes = applyShift(scene, [workstation], hour(18));
    return { revision, residents: homes.includes(0) ? [identity] : [] };
  };
  for (const recall of ["work", "meeting"] as const) {
    workstation.actor!.status = "idle";
    workstation.actor!.meetingTurn = false;
    const atHome = project(1);
    assert.equal(isVisibleHome(atHome, 1, hour(18), identity), true);
    if (recall === "work") workstation.actor!.status = "thinking";
    else workstation.actor!.meetingTurn = true;
    assert.equal(isVisibleHome(atHome, 2, hour(18), identity), false, "new snapshot closes stale selection before reprojection");
    assert.equal(isVisibleHome(project(2), 2, hour(18), identity), false);
  }
});

test("office clock follows the same local wall time as shift scheduling", () => {
  assert.equal(localClockTime(hour(8)), 8 / 24);
  assert.equal(localClockTime(hour(17)), 17 / 24);
  assert.equal(localClockTime(new Date(2026, 6, 7, 18, 30).getTime()), 18.5 / 24);
});

test("shift projection notices local clock changes before an obsolete deadline", () => {
  const deadline = nextShiftChange(hour(18));
  assert.equal(shiftProjectionDue(hour(19), deadline, false), false);
  assert.equal(shiftProjectionDue(hour(16), deadline, false), true, "backward adjustment into office hours");
  assert.equal(shiftProjectionDue(hour(8), nextShiftChange(hour(16)), true), false);
  assert.equal(shiftProjectionDue(hour(7), nextShiftChange(hour(16)), true), true);
  assert.equal(shiftProjectionDue(hour(32), deadline, false), true);
});

test("local boundaries follow daylight saving and timezone changes", () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    for (const [before, start, end, nextStart] of [
      ["2026-03-08T11:59:59.999Z", "2026-03-08T12:00:00Z", "2026-03-08T21:00:00Z", "2026-03-09T12:00:00Z"],
      ["2026-11-01T12:59:59.999Z", "2026-11-01T13:00:00Z", "2026-11-01T22:00:00Z", "2026-11-02T13:00:00Z"],
    ]) {
      assert.equal(isOfficeHours(Date.parse(before)), false);
      assert.equal(nextShiftChange(Date.parse(before)), Date.parse(start));
      assert.equal(isOfficeHours(Date.parse(start)), true);
      assert.equal(nextShiftChange(Date.parse(start)), Date.parse(end));
      assert.equal(isOfficeHours(Date.parse(end)), false);
      assert.equal(nextShiftChange(Date.parse(end)), Date.parse(nextStart));
    }
    assert.equal(nextShiftChange(Date.parse("2026-03-08T02:00:00Z")), Date.parse("2026-03-08T12:00:00Z"));
    assert.equal(nextShiftChange(Date.parse("2026-11-01T01:00:00Z")), Date.parse("2026-11-01T13:00:00Z"));
    const instant = Date.parse("2026-07-07T21:30:00Z");
    assert.equal(isOfficeHours(instant), false);
    const deadline = nextShiftChange(instant);
    process.env.TZ = "America/Los_Angeles";
    assert.equal(isOfficeHours(instant), true);
    assert.equal(shiftProjectionDue(instant, deadline, false), true);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("restart and lighting previews do not determine the real shift", () => {
  const workstation: WorkstationActorProjection = {
    slot: 0, workstationRecipeId: office.desks[0]!.workstationId, destination: { x: 1, z: 1 },
    actor: { name: "Lee", key: "lee", sessionTitle: "Lee", helper: false, activity: "", status: "idle", idleSince: hour(16) },
  };
  const snapshot = structuredClone(workstation);
  for (const preview of [0, 0.5, 0.99]) {
    const scene = createLiveWorldScene(office, preview);
    reconcileLiveWorldScene(scene, [workstation], [], office, hour(18));
    assert.deepEqual(applyShift(scene, [workstation], hour(18)), [0]);
    assert.deepEqual(workstation, snapshot);
    const restarted = createLiveWorldScene(office, preview);
    reconcileLiveWorldScene(restarted, [workstation], [], office, hour(32));
    assert.deepEqual(applyShift(restarted, [workstation], hour(32)), []);
    assert.deepEqual(restarted.activeAgentSlots, [0]);
    workstation.actor!.meetingTurn = true;
    reconcileLiveWorldScene(scene, [workstation], [], office, hour(18));
    assert.deepEqual(applyShift(scene, [workstation], hour(18)), []);
    assert.equal(scene.agents[0]!.taskId, 1);
    workstation.actor!.meetingTurn = false;
    workstation.actor!.status = "thinking";
    reconcileLiveWorldScene(scene, [workstation], [], office, hour(18));
    assert.deepEqual(applyShift(scene, [workstation], hour(18)), []);
    assert.equal(scene.agents[0]!.taskId, 1);
    workstation.actor!.status = "idle";
    delete workstation.actor!.meetingTurn;
    workstation.actor!.activeTask = { version: 1, id: "task", status: "running", updatedAt: hour(18),
      needsHumanAttention: false, events: [], trace: [] };
    reconcileLiveWorldScene(scene, [workstation], [], office, hour(18));
    assert.deepEqual(applyShift(scene, [workstation], hour(18)), []);
    assert.equal(scene.agents[0]!.taskId, 1, "a running task overrides a stale idle provider phase");
    delete workstation.actor!.activeTask;
  }
});
