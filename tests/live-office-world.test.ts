import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, environmentFloorObstacleBounds, EnvironmentContentValidationError, LIVE_OFFICE_ENVIRONMENT, loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition,
  validateWorldObjectCatalog, workstationApproachPoint, workstationFacing } from "../agent-inc/game/environment-content.js";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry.js";
import { loadEnvironmentPackManifest, loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";
import { sampleDaylight } from "../agent-inc/game/lighting.js";
import { assignLoungeSpots, campusHandoffDestination, isLoungeSeat, routeThroughEnvironment,
  unreachablePresentationTargets, visualCommuteQueuePoints } from "../agent-inc/game/live-layout.js";
import { createLiveWorldScene, LIVE_HANDOFF_PRESENTATION_MS, moveLiveWorldAgents,
  reconcileLiveWorldScene } from "../agent-inc-live/src/live-world-simulation.js";
import { applyShift } from "../agent-inc-live/src/commute.js";
import { advanceTeamResultReceipt, advanceTeamResultsReceipt, prioritizeTeamManagerUpdates, teamOwnerBadgeLabel,
  teamUpdateCounts, teamUpdatesByManager, type NestedTeamWork, type TeamOwnerUpdate } from "../agent-inc-live/src/team-updates.js";
import { projectRoomToWorkstations, type WorldProjectionRoom } from "../agent-inc-live/src/world-projection.js";
import type { AgentTask, AgentTaskEvent, AgentWorkItem, Meeting } from "../server/types.js";
import { TEAM_FOLLOWUP_PROMPT, TEAM_RECAP_PROMPT, TEAM_RECOVERY_PROMPT } from "../shared/team-recap.js";

test("live routes follow floor axes between office workstations", () => {
  const desks = LIVE_OFFICE_ENVIRONMENT.desks;
  for (const from of desks) for (const to of desks) {
    const start = workstationApproachPoint(from);
    const end = workstationApproachPoint(to);
    const route = routeThroughEnvironment(start, end, LIVE_OFFICE_ENVIRONMENT);
    assert.ok(route, `${from.id} to ${to.id} has a safe route`);
    const points = [start, ...route, end];
    for (let i = 1; i < points.length; i++) {
      assert.ok(Math.abs(points[i].x - points[i - 1].x) < 1e-8 ||
        Math.abs(points[i].z - points[i - 1].z) < 1e-8, `${from.id} to ${to.id} segment ${i} is axis aligned`);
    }
  }
});

test("office workstation routes reach their visual commute queue slots", () => {
  const environment = LIVE_OFFICE_ENVIRONMENT;
  const queues = visualCommuteQueuePoints(environment, environment.desks.length);
  for (const [slot, desk] of environment.desks.entries()) {
    const queue = queues[slot];
    assert.ok(queues.slice(0, slot).every(other => Math.hypot(queue.x - other.x, queue.z - other.z) >= .64));
    const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
    assert.ok(environmentFloorObstacleBounds(environment).every(rect =>
      queue.x <= rect.minX - clearance || queue.x >= rect.maxX + clearance ||
      queue.z <= rect.minZ - clearance || queue.z >= rect.maxZ + clearance), `${desk.id} queue slot is clear`);
    const start = workstationApproachPoint(desk);
    const route = routeThroughEnvironment(start, queue, environment);
    assert.ok(route, `${desk.id} can reach its queue slot`);
    const node = { x: -environment.room.halfWidth + .15, z: environment.room.back + 1.9 };
    assert.ok(routeThroughEnvironment(queue, node, environment), `${desk.id} queue reaches transit node`);
    const points = [start, ...route, queue];
    for (let i = 1; i < points.length; i++) {
      assert.ok(Math.abs(points[i].x - points[i - 1].x) < 1e-8 ||
        Math.abs(points[i].z - points[i - 1].z) < 1e-8);
    }
  }
});

test("orthogonal navigation deterministically finds a shortest clear route around a reservation", () => {
  const environment = {
    ...LIVE_OFFICE_ENVIRONMENT, divider: undefined, desks: [], plants: [], coffee: undefined,
    floorLamps: [], lounge: undefined, navigationObstacles: [], geometryPlacements: [],
    spritePlacements: [], characterPlacements: [],
  };
  const start = { x: -4, z: 0 }, end = { x: 4, z: 0 };
  const reservation = { point: { x: 0, z: 0 }, radius: 1 };
  const route = routeThroughEnvironment(start, end, environment, [reservation]);
  assert.ok(route);
  assert.deepEqual(routeThroughEnvironment(start, end, environment, [reservation]), route);
  const points = [start, ...route, end];
  const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
  const inset = environment.navigation?.waypointInset ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.waypointInset;
  const edge = reservation.radius + clearance;
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1]!, b = points[index]!;
    assert.ok(a.x === b.x || a.z === b.z);
    if (a.x === b.x && Math.abs(a.x) < edge) assert.ok(Math.max(a.z, b.z) <= -edge || Math.min(a.z, b.z) >= edge);
    if (a.z === b.z && Math.abs(a.z) < edge) assert.ok(Math.max(a.x, b.x) <= -edge || Math.min(a.x, b.x) >= edge);
    length += Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
  }
  assert.ok(Math.abs(length - (8 + 2 * (edge + inset))) < 1e-8, `unexpected route length ${length}`);
});

test("office lounge uses the two approved sofa seats per side and returns overflow to desks", () => {
  const environment = LIVE_OFFICE_ENVIRONMENT;
  assert.deepEqual(environment.lounge?.seatGroups.map(group => group.seats.length), [2, 2]);
  assert.equal(environment.lounge?.sofas.length, 2);
  for (const [index, group] of (environment.lounge?.seatGroups ?? []).entries()) {
    const sofa = environment.lounge!.sofas[index];
    assert.ok(group.seats.every(seat => Math.abs(seat.x - sofa.position.x) < sofa.groundingShadow.size[0] / 2 &&
      seat.z === sofa.position.z));
    assert.ok(Math.abs(group.seats[0].x - group.seats[1].x) >= 1);
  }
  const destinations = assignLoungeSpots(Array(12).fill(true), environment);
  assert.deepEqual(assignLoungeSpots(Array(12).fill(true), environment), destinations);
  assert.equal(destinations.filter(Boolean).length, 4);
  assert.equal(new Set(destinations.filter(Boolean).map(point => JSON.stringify(point))).size, 4);
  assert.ok(destinations.filter(point => point !== null).every(point => isLoungeSeat(point, environment)));
  const released = assignLoungeSpots([false, ...Array(11).fill(true)], environment);
  assert.equal(released[0], null);
  assert.equal(released.filter(Boolean).length, 4);
  assert.ok(released[4], "a later idle coworker can use a released seat");
  assert.deepEqual(unreachablePresentationTargets(environment), []);

  const snapshot: WorldProjectionRoom = { agents: Array.from({ length: 16 }, (_, deskIndex) => ({
    id: `agent-${deskIndex}`, sessionId: `session-${deskIndex}`, phase: "idle" as const,
    activity: "Idle", archived: false, deskIndex, createdAt: 0, updatedAt: 0, idleSince: 0,
  })) };
  const workstations = projectRoomToWorkstations(snapshot, environment);
  const scene = createLiveWorldScene(environment);
  reconcileLiveWorldScene(scene, workstations, [], environment, 180_000);
  for (let slot = 4; slot < 16; slot++) {
    assert.deepEqual(scene.agents[slot]?.target, destinations[slot - 4] ?? workstations[slot].destination);
  }
});

test("an employee with unconfirmed availability does not take an inferred idle break", () => {
  const snapshot: WorldProjectionRoom = { agents: [{
    id: "worker", sessionId: "worker-session", phase: "idle", activity: "Availability unconfirmed",
    archived: false, deskIndex: 0, createdAt: 0, updatedAt: 0, idleSince: 0,
  }] };
  const workstations = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  workstations[0].actor!.availabilityUnconfirmed = true;
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const activity = reconcileLiveWorldScene(scene, workstations, [], LIVE_OFFICE_ENVIRONMENT, 180_000);
  assert.equal(activity.get(0)?.presence, "waiting");
  assert.deepEqual(scene.agents[0].target, workstations[0].destination);
});

test("a released employee walks toward a campus connector without appearing busy", async () => {
  const environment = loadEnvironmentPacks([{
    fileName: "happymachines.living-company.json",
    content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8"),
  }])[0]!;
  const desk = environment.desks.find(item => item.id === "living-company-desk-02")!;
  const snapshot: WorldProjectionRoom = { agents: [{
    id: "worker", sessionId: "worker-session", phase: "idle", activity: "Released by the runtime",
    archived: false, deskIndex: desk.slot, createdAt: 0, updatedAt: 0,
  }] };
  const workstations = projectRoomToWorkstations(snapshot, environment);
  const station = workstations.find(item => item.slot === desk.slot)!;
  const scene = createLiveWorldScene(environment);
  const occupied: boolean[] = [];
  reconcileLiveWorldScene(scene, workstations, occupied, environment, 99, { reducedMotion: false, sceneVisible: true });
  station.actor!.departing = true;
  reconcileLiveWorldScene(scene, workstations, occupied, environment, 100, { reducedMotion: false, sceneVisible: true });
  const agent = scene.agents[desk.slot]!;
  const connector = environment.campus!.connectors.find(item => item.toZoneId === "product-office")!;
  assert.deepEqual(agent.target, connector.to);
  assert.equal(agent.taskId, undefined);
  const before = { x: agent.x, z: agent.z };
  moveLiveWorldAgents(scene, 0.1);
  assert.notDeepEqual({ x: agent.x, z: agent.z }, before);
});

function acceptedHandoffRoom(occurredAt: number, deskIndexes: [number, number] = [0, 1]): WorldProjectionRoom {
  const meeting: Meeting = {
    id: "accepted-meeting", kind: "meeting", status: "completed", sourceTaskId: "manager-task",
    sourceAgentId: "manager", agenda: "Coordinate the release", participantIds: ["manager", "worker"],
    sharedText: "", maxTurns: 2, nextIndex: 2, turns: [], summary: "",
    owners: [{ agentId: "worker", task: "Prepare the review", assignmentId: "worker-assignment",
      startApproved: true, status: "running", taskId: "worker-task", handoffFromTaskId: "manager-task",
      queuedAt: occurredAt - 1 }],
    createdAt: occurredAt - 1, updatedAt: occurredAt,
  };
  const event = (id: string, sequence: number, type: AgentTaskEvent["type"], at: number): AgentTaskEvent => ({
    id, sequence, type, occurredAt: at, summary: "Assigned from an approved team handoff.",
  });
  const tasks: AgentTask[] = [
    { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
      goal: "Coordinate the release", status: "running", startedAt: occurredAt - 2, updatedAt: occurredAt,
      traceIds: [], trace: [], events: [event("manager-started", 1, "task.started", occurredAt - 2),
        event("manager-delegated", 2, "task.delegated", occurredAt)] },
    { id: "worker-task", agentId: "worker", assignmentId: "worker-assignment", userMessageId: "worker-prompt",
      goal: "Prepare the review", sourceMeetingId: meeting.id, handoffFromTaskId: "manager-task",
      status: "running", startedAt: occurredAt - 1, updatedAt: occurredAt,
      traceIds: [], trace: [], events: [event("worker-started", 1, "task.started", occurredAt - 1),
        event("worker-delegated", 2, "task.delegated", occurredAt)] },
  ];
  return {
    meetings: [meeting],
    tasks,
    agents: [
      { id: "manager", sessionId: "manager-session", assignmentId: "manager-assignment", phase: "idle",
        activity: "Ready", archived: false, deskIndex: deskIndexes[0], createdAt: occurredAt - 2, updatedAt: occurredAt },
      { id: "worker", sessionId: "worker-session", assignmentId: "worker-assignment", phase: "idle",
        activity: "Ready", archived: false, deskIndex: deskIndexes[1], createdAt: occurredAt - 1, updatedAt: occurredAt },
    ],
  };
}

async function loadCampusEnvironment() {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  return loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
}

test("accepted handoff uses the authored campus endpoint and returns without changing saved work", async () => {
  const environment = await loadCampusEnvironment();
  const now = 20_000;
  const snapshot = acceptedHandoffRoom(now);
  const saved = structuredClone(snapshot);
  const placements = projectRoomToWorkstations(snapshot, environment);
  assert.deepEqual(placements[0]!.confirmedHandoff, {
    id: "accepted-meeting:worker-task", partnerSlot: 1, occurredAt: now,
  });
  assert.deepEqual(placements[1]!.confirmedHandoff, {
    id: "accepted-meeting:worker-task", partnerSlot: 0, occurredAt: now,
  });

  const affordance = environment.campus!.zones.flatMap(zone => zone.affordances)
    .find(item => item.kind === "handoff-point")!;
  const endpoint = campusHandoffDestination(
    [placements[0]!.destination, placements[1]!.destination], new Set(), environment);
  assert.ok(endpoint);
  assert.equal(endpoint.affordance.id, affordance.id);
  const reversedEndpoint = campusHandoffDestination(
    [placements[1]!.destination, placements[0]!.destination], new Set(), environment);
  assert.ok(reversedEndpoint);
  assert.deepEqual(reversedEndpoint.points, [endpoint.points[1], endpoint.points[0]],
    "the deterministic left/right lanes stay aligned when task ownership is reversed");

  const scene = createLiveWorldScene(environment);
  const occupied: boolean[] = [];
  reconcileLiveWorldScene(scene, placements, occupied, environment, now, {
    reducedMotion: false, sceneVisible: true,
  });
  assert.deepEqual(scene.agents[0]!.target, endpoint.points[0]);
  assert.deepEqual(scene.agents[1]!.target, endpoint.points[1]);
  assert.equal(scene.agents[0]!.presentationHandoff?.id, "accepted-meeting:worker-task");
  assert.equal(scene.agents[1]!.presentationHandoff?.partnerSlot, 0);
  assert.equal(scene.agents[0]!.taskId, 1);
  assert.equal(scene.agents[1]!.taskId, 2);

  for (let step = 0; step < 90; step++) moveLiveWorldAgents(scene, 0.05);
  assert.deepEqual({ x: scene.agents[0]!.x, z: scene.agents[0]!.z }, endpoint.points[0]);
  assert.deepEqual({ x: scene.agents[1]!.x, z: scene.agents[1]!.z }, endpoint.points[1]);
  reconcileLiveWorldScene(scene, placements, occupied, environment, now + LIVE_HANDOFF_PRESENTATION_MS, {
    reducedMotion: false, sceneVisible: true,
  });
  assert.deepEqual(scene.agents[0]!.target, placements[0]!.destination, "the cue returns the manager to its assigned station");
  assert.deepEqual(scene.agents[1]!.target, placements[1]!.destination, "the cue returns the worker to its assigned station");
  assert.equal(scene.agents[0]!.presentationHandoff, undefined);
  assert.deepEqual(snapshot, saved, "presentation never mutates the durable meeting, tasks, or assignments");
});

test("cross-zone accepted handoff routes to the neutral semantic anchor without board art", async () => {
  const environment = await loadCampusEnvironment();
  const now = 20_000;
  const snapshot = acceptedHandoffRoom(now, [0, 5]);
  const placements = projectRoomToWorkstations(snapshot, environment);
  const sourceDesk = environment.desks.find(desk => desk.slot === 0)!;
  const recipientDesk = environment.desks.find(desk => desk.slot === 5)!;
  const zones = environment.campus!.zones;
  assert.notEqual(
    zones.find(zone => zone.workstationIds.includes(sourceDesk.id))!.id,
    zones.find(zone => zone.workstationIds.includes(recipientDesk.id))!.id,
    "the source and recipient start in distinct campus zones",
  );
  const endpoint = campusHandoffDestination(
    [placements[0]!.destination, placements[5]!.destination], new Set(), environment);
  assert.ok(endpoint);
  assert.ok(endpoint.routes[0].length > 0);
  assert.ok(endpoint.routes[1].length > 0);
  assert.equal(endpoint.affordance.id, "executive-handoff-anchor");
  assert.ok(environment.spritePlacements.every(placement => placement.assetId !== "team-handoff-board"));

  const scene = createLiveWorldScene(environment);
  reconcileLiveWorldScene(scene, placements, [], environment, now, {
    reducedMotion: false, sceneVisible: true,
  });
  assert.deepEqual(scene.agents[0]!.target, endpoint.points[0]);
  assert.deepEqual(scene.agents[5]!.target, endpoint.points[1]);
  assert.equal(scene.agents[0]!.presentationHandoff?.partnerSlot, 5);
  assert.equal(scene.agents[5]!.presentationHandoff?.partnerSlot, 0);
});

test("proposed, unapproved, stale, reduced-motion, hidden, and occupied handoffs stay at workstations", async () => {
  const environment = await loadCampusEnvironment();
  const now = 20_000;
  const stationaryOptions = { reducedMotion: false, sceneVisible: true };
  const assertStationary = (snapshot: WorldProjectionRoom, activeEnvironment = environment,
    options = stationaryOptions) => {
    const placements = projectRoomToWorkstations(snapshot, activeEnvironment);
    const scene = createLiveWorldScene(activeEnvironment);
    reconcileLiveWorldScene(scene, placements, [], activeEnvironment, now, options);
    assert.deepEqual(scene.agents[0]!.target, placements[0]!.destination);
    assert.deepEqual(scene.agents[1]!.target, placements[1]!.destination);
    assert.equal(scene.agents[0]!.presentationHandoff, undefined);
    assert.equal(scene.agents[1]!.presentationHandoff, undefined);
  };

  const proposed = acceptedHandoffRoom(now);
  proposed.meetings = [];
  assertStationary(proposed);

  const unapproved = acceptedHandoffRoom(now);
  unapproved.meetings![0]!.owners[0]!.startApproved = false;
  assertStationary(unapproved);

  assertStationary(acceptedHandoffRoom(now - LIVE_HANDOFF_PRESENTATION_MS), environment, stationaryOptions);
  assertStationary(acceptedHandoffRoom(now), environment, { reducedMotion: true, sceneVisible: true });
  assertStationary(acceptedHandoffRoom(now), environment, { reducedMotion: false, sceneVisible: false });
  assertStationary(acceptedHandoffRoom(now), { ...environment, campus: undefined });
  const blockedEnvironment = {
    ...environment,
    navigationObstacles: [...environment.navigationObstacles,
      { id: "blocked-handoff-fixture", position: { x: 0, z: 2.2 }, size: [2, 0.5] as const }],
  };
  assertStationary(acceptedHandoffRoom(now), blockedEnvironment);

  const baseOccupiedSnapshot = acceptedHandoffRoom(now);
  const occupiedSnapshot: WorldProjectionRoom = {
    ...baseOccupiedSnapshot,
    agents: [...baseOccupiedSnapshot.agents, {
      id: "observer", sessionId: "observer-session", assignmentId: "observer-assignment", phase: "working",
      activity: "Working", archived: false, deskIndex: 2, createdAt: now, updatedAt: now,
    }],
  };
  const placements = projectRoomToWorkstations(occupiedSnapshot, environment);
  const scene = createLiveWorldScene(environment);
  const occupied = [false, false, true];
  const endpoint = campusHandoffDestination(
    [placements[0]!.destination, placements[1]!.destination], new Set(), environment);
  assert.ok(endpoint);
  scene.agents[2]!.x = endpoint.points[0].x;
  scene.agents[2]!.z = endpoint.points[0].z;
  scene.agents[2]!.target = { ...endpoint.points[0] };
  scene.agents[2]!.state = "working";
  scene.agents[2]!.taskId = 3;
  reconcileLiveWorldScene(scene, placements, occupied, environment, now, stationaryOptions);
  assert.deepEqual(scene.agents[0]!.target, placements[0]!.destination);
  assert.deepEqual(scene.agents[1]!.target, placements[1]!.destination);
});

test("campus research moves to a spare authored research desk after a brief hold", async () => {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  const environment = loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
  const sourceDesk = environment.desks.find(desk => desk.id === "office-desk-05")!;
  const snapshot: WorldProjectionRoom = { agents: [{
    id: "researcher", sessionId: "researcher-session", phase: "working", activity: "Research",
    archived: false, deskIndex: sourceDesk.slot, createdAt: 1_000, updatedAt: 1_000,
  }] };
  const placements = projectRoomToWorkstations(snapshot, environment);
  const scene = createLiveWorldScene(environment);
  const occupied: boolean[] = [];

  const immediate = reconcileLiveWorldScene(scene, placements, occupied, environment, 10_000);
  assert.equal(immediate.get(sourceDesk.slot)?.workstationNotice, "research",
    "the semantic activity cue is immediate even while movement is held");
  assert.deepEqual(scene.agents[sourceDesk.slot]!.target, placements[sourceDesk.slot]!.destination);

  const settled = reconcileLiveWorldScene(scene, placements, occupied, environment, 11_500);
  const destination = environment.desks.find(desk =>
    desk.slot !== sourceDesk.slot && workstationApproachPoint(desk).x === scene.agents[sourceDesk.slot]!.target.x &&
    workstationApproachPoint(desk).z === scene.agents[sourceDesk.slot]!.target.z);
  assert.ok(destination, "research uses a distinct existing workstation placement");
  assert.ok(environment.campus!.zones.find(zone => zone.id === "research-design-studio")!
    .workstationIds.includes(destination.id));
  assert.equal(settled.get(sourceDesk.slot), null);
  assert.equal(settled.get(destination.slot)?.workstationNotice, "research",
    "the activity indicator follows the worker to its actual destination station");
  assert.deepEqual(snapshot.agents[0]!.deskIndex, sourceDesk.slot,
    "presentation movement never reassigns the durable workstation");
});

test("campus semantic destinations honor authored capacity and occupied desks", async () => {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  const baseEnvironment = loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
  const environment = structuredClone(baseEnvironment);
  const researchAffordance = environment.campus!.zones.find(zone => zone.id === "research-design-studio")!.affordances[0]!;
  researchAffordance.capacity = 1;
  const sourceDesks = ["office-desk-05", "office-desk-07"].map(id =>
    environment.desks.find(desk => desk.id === id)!);
  const snapshot: WorldProjectionRoom = { agents: sourceDesks.map((desk, index) => ({
    id: `researcher-${index}`, sessionId: `researcher-session-${index}`, phase: "working",
    activity: "Research", archived: false, deskIndex: desk.slot, createdAt: 1_000, updatedAt: 1_000,
  })) };
  const placements = projectRoomToWorkstations(snapshot, environment);
  const scene = createLiveWorldScene(environment);
  const occupied: boolean[] = [];
  reconcileLiveWorldScene(scene, placements, occupied, environment, 10_000);
  const activity = reconcileLiveWorldScene(scene, placements, occupied, environment, 11_500);
  const moved = sourceDesks.filter(desk =>
    scene.agents[desk.slot]!.target.x !== placements[desk.slot]!.destination.x ||
    scene.agents[desk.slot]!.target.z !== placements[desk.slot]!.destination.z);
  assert.equal(moved.length, 1, "only one coworker may claim the one-person affordance capacity");
  const mover = moved[0]!;
  const stay = sourceDesks.find(desk => desk.slot !== mover.slot)!;
  assert.equal(activity.get(mover.slot), null, "the origin station stops advertising activity after its coworker moves");
  assert.equal(activity.get(stay.slot)?.workstationNotice, "research");
  const target = environment.desks.find(desk => workstationApproachPoint(desk).x === scene.agents[mover.slot]!.target.x &&
    workstationApproachPoint(desk).z === scene.agents[mover.slot]!.target.z);
  assert.ok(target && !sourceDesks.some(desk => desk.slot === target.slot), "the destination is a distinct desk");
  assert.equal(placements[target.slot]!.actor, null, "the route uses an unoccupied workstation");
  assert.equal(activity.get(target.slot)?.workstationNotice, "research");
  assert.deepEqual(snapshot.agents.map(agent => agent.deskIndex), sourceDesks.map(desk => desk.slot),
    "only scene presentation moves; saved workstation assignments remain unchanged");
});

test("a running handoff remains active in a room without lounge seating", () => {
  const environment = { ...LIVE_OFFICE_ENVIRONMENT, lounge: undefined };
  const meeting: Meeting = { id: "handoff", kind: "review", status: "running", agenda: "Review",
    participantIds: ["speaker", "other"], sharedText: "Material", maxTurns: 1, nextIndex: 0,
    turns: [], summary: "", owners: [], createdAt: 1, updatedAt: 2 };
  const snapshot: WorldProjectionRoom = { meetings: [meeting], agents: [
    { id: "speaker", sessionId: "session", phase: "idle", activity: "Ready", archived: false,
      deskIndex: 0, createdAt: 1, updatedAt: 1, idleSince: 1 },
  ] };
  const placements = projectRoomToWorkstations(snapshot, environment);
  const scene = createLiveWorldScene(environment);
  reconcileLiveWorldScene(scene, placements, [], environment, 200_000);
  assert.deepEqual(scene.agents[0]!.target, placements[0]!.destination);
  assert.equal(scene.agents[0]!.taskId, 1);
});

test("agent workstation facing follows the authored quarter-turn", () => {
  assert.equal(workstationFacing({ rotationDegrees: 0 }), "away");
  assert.equal(workstationFacing({ rotationDegrees: 90 }), "left");
  assert.equal(workstationFacing({ rotationDegrees: 180 }), "away");
  assert.equal(workstationFacing({ rotationDegrees: 270 }), "right");
  assert.equal(workstationFacing({}), "away");
});

test("team update badges keep decisions ahead of unread-result cues", () => {
  assert.equal(teamOwnerBadgeLabel("attention", true), "Needs attention");
  assert.equal(teamOwnerBadgeLabel("review", true), "Ready for review");
  assert.equal(teamOwnerBadgeLabel("finished", true), "New result");
  assert.equal(teamOwnerBadgeLabel("working", false), "Working");
});

test("room sprite placements accept approved generic art and reject review-only or behavior-bound assets", () => {
  const placement = (assetId: string) => ({ id: "wall-art", assetId, source: "catalog" as const,
    position: [0, 1, 1] as const, size: [1, 1] as const });
  const withSprite = (assetId: string) => ({ ...LIVE_OFFICE_ENVIRONMENT,
    spritePlacements: [...LIVE_OFFICE_ENVIRONMENT.spritePlacements, placement(assetId)] });

  assert.doesNotThrow(() => validateEnvironmentAssetReferences(
    withSprite("modern-sleek-monitor-01"), ENVIRONMENT_ASSET_REGISTRY));
  assert.throws(() => validateEnvironmentAssetReferences(withSprite("pencil-cup"), ENVIRONMENT_ASSET_REGISTRY),
    /unknown pixel asset catalog:pencil-cup/);
  assert.throws(() => validateEnvironmentAssetReferences(withSprite("office-monstera-01"), ENVIRONMENT_ASSET_REGISTRY),
    /requires floor-plant rendering/);
});

test("team result read receipts move forward only after an explicit acknowledgement", () => {
  const seen = new Map([["another-manager", 8_000], ["lead", 4_000]]);
  assert.equal(advanceTeamResultsReceipt(seen, "lead", undefined), undefined);
  assert.equal(advanceTeamResultsReceipt(seen, "lead", 3_000), undefined);
  assert.equal(advanceTeamResultsReceipt(seen, "lead", Number.NaN), undefined);
  assert.deepEqual([...seen], [["another-manager", 8_000], ["lead", 4_000]], "the saved receipt map stays immutable");
  const advanced = advanceTeamResultsReceipt(seen, "lead", 5_000);
  assert.deepEqual([...advanced ?? []], [["another-manager", 8_000], ["lead", 5_000]]);
});

test("team status summaries include running and waiting work, not just attention items", () => {
  assert.equal(teamUpdateCounts({ attention: 1, review: 2, working: 1, queued: 1, finished: 3, stopped: 1 }),
    "1 needs attention · 2 ready for review · 1 working · 1 waiting · 3 finished · 1 stopped");
});

test("overview prioritizes manager attention, then reviews, unread results, and recent activity", () => {
  const agents = ["quiet", "working", "result-old", "review", "attention", "result-new"].map(id => ({ id }));
  const status = (tone: "attention" | "review" | "result" | "working" | undefined, newestUnseenResult?: number) => ({
    updates: [], detail: "Team status", newestUnseenResult, newestUnseenResultIds: [], shortLabel: "status", tone,
  });
  const statuses = new Map([
    ["quiet", status(undefined)], ["working", status("working")], ["result-old", status("result", 2)],
    ["review", status("review")], ["attention", status("attention")], ["result-new", status("result", 9)],
  ]);

  assert.deepEqual(prioritizeTeamManagerUpdates(agents, statuses, 4).map(item => item.agent.id),
    ["attention", "review", "result-new", "result-old"]);
  assert.deepEqual(prioritizeTeamManagerUpdates(agents, statuses, 0), []);
});

test("nested results count the whole team and same-time late results stay unread", () => {
  const leadTask: AgentTask = { id: "lead-task", agentId: "lead", assignmentId: "lead-assignment",
    userMessageId: "lead-prompt", goal: "Prepare the rollout", status: "completed", startedAt: 1_000,
    completedAt: 3_000, updatedAt: 3_000, traceIds: [], trace: [] };
  const managerTask: AgentTask = { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment",
    sourceMeetingId: "lead-handoff", userMessageId: "manager-prompt", goal: "Coordinate the rollout",
    status: "completed", startedAt: 2_000, completedAt: 4_000, updatedAt: 4_000,
    finalSummary: "Work is underway", traceIds: [], trace: [] };
  const workerTask: AgentTask = { id: "worker-task", agentId: "worker", assignmentId: "worker-assignment",
    sourceMeetingId: "manager-handoff", userMessageId: "worker-prompt", goal: "Review the guide",
    status: "completed", startedAt: 3_000, completedAt: 5_000, updatedAt: 5_000,
    finalSummary: "The guide is ready", traceIds: [], trace: [] };
  const siblingTask: AgentTask = { ...workerTask, id: "sibling-task", agentId: "sibling",
    userMessageId: "sibling-prompt", goal: "Check the sample project", status: "running",
    completedAt: undefined, finalSummary: undefined };
  const leadHandoff: Meeting = { id: "lead-handoff", kind: "meeting", status: "completed",
    sourceTaskId: leadTask.id, sourceAgentId: "lead", participantIds: ["lead", "manager"],
    agenda: "Prepare the rollout", sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 1_000, updatedAt: 5_000, owners: [
      { agentId: "manager", task: "Coordinate the rollout", taskId: managerTask.id, status: "completed" },
    ] };
  const managerHandoff: Meeting = { id: "manager-handoff", kind: "meeting", status: "completed",
    sourceTaskId: managerTask.id, sourceAgentId: "manager", participantIds: ["manager", "worker", "sibling"],
    agenda: "Review the materials", sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 2_000, updatedAt: 5_000, owners: [
      { agentId: "worker", task: "Review the guide", taskId: workerTask.id, status: "completed" },
      { agentId: "sibling", task: "Check the sample project", taskId: siblingTask.id, status: "running" },
    ] };
  const snapshot = { tasks: [leadTask, managerTask, workerTask, siblingTask], meetings: [leadHandoff, managerHandoff] };
  const status = teamUpdatesByManager(snapshot).get("lead");
  assert.equal(status?.shortLabel, "2 new results");
  assert.match(status?.detail ?? "", /1 working/);
  assert.doesNotMatch(status?.detail ?? "", /finished/);
  assert.deepEqual(status?.newestUnseenResultIds, [workerTask.id]);
  const initialNestedWork = status?.updates[0]?.teammates?.[0]?.nestedWork;
  assert.equal(initialNestedWork?.find(work => work.agentId === "worker")?.newResult, true);
  assert.equal(initialNestedWork?.find(work => work.agentId === "sibling")?.newResult, false);

  const acknowledged = advanceTeamResultReceipt(new Map(), "lead", 5_000, status?.newestUnseenResultIds);
  assert.ok(acknowledged);
  const laterSibling: AgentTask = { ...siblingTask, status: "completed", completedAt: 5_000,
    updatedAt: 5_000, finalSummary: "The sample checks out" };
  const refreshed = { ...snapshot, tasks: [...snapshot.tasks.filter(task => task.id !== siblingTask.id), laterSibling],
    meetings: [leadHandoff, { ...managerHandoff, owners: managerHandoff.owners.map(owner => owner.agentId === "sibling"
      ? { ...owner, status: "completed" as const } : owner) }] };
  const nextStatus = teamUpdatesByManager(refreshed, acknowledged).get("lead");
  assert.equal(nextStatus?.shortLabel, "1 new result");
  assert.deepEqual(nextStatus?.newestUnseenResultIds, [laterSibling.id]);
  const refreshedNestedWork = nextStatus?.updates[0]?.teammates?.[0]?.nestedWork;
  assert.equal(refreshedNestedWork?.find(work => work.agentId === "worker")?.newResult, false);
  assert.equal(refreshedNestedWork?.find(work => work.agentId === "sibling")?.newResult, true);
});

test("every authored environment pack runs through the shared world simulation", async () => {
  const directory = new URL("../agent-inc/game/environments/", import.meta.url);
  const fileNames = (await readdir(directory)).filter(fileName => fileName.endsWith(".json"));
  const sources = await Promise.all(fileNames.map(async fileName => ({
    fileName,
    content: await readFile(new URL(fileName, directory), "utf8"),
  })));
  const environments = loadEnvironmentPacks(sources);
  assert.equal(environments.length, fileNames.length);
  assert.deepEqual([...new Set(environments.map(environment => environment.workstationRecipeId))].sort(), [
    "happymachines.cabin-workstation", "happymachines.observatory-workstation", "happymachines.standard-workstation",
  ]);
  assert.deepEqual([...new Set(environments.map(environment => environment.floorLampRecipeId))], ["happymachines.floor-lamp"]);
  assert.deepEqual([...new Set(environments.map(environment => environment.loungeRecipeId).filter(Boolean))].sort(), [
    "happymachines.six-seat-studio-lounge", "happymachines.twelve-seat-lounge",
  ]);
  assert.deepEqual(environments.filter(environment => environment.wallSconceRecipeId)
    .map(environment => environment.wallSconceRecipeId), Array(8).fill("happymachines.classic-wall-sconce"));
  assert.deepEqual([...new Set(environments.map(environment => environment.wallTrimRecipeId).filter(Boolean))].sort(), [
    "happymachines.mist-wall-trim", "happymachines.pine-wall-trim", "happymachines.warm-wall-trim",
  ]);
  assert.deepEqual([...new Set(environments.map(environment => environment.floorRecipeId).filter(Boolean))].sort(), [
    "happymachines.moonwell-tile-floor", "happymachines.wood-plank-floor",
  ]);

  for (const environment of environments) {
    assert.equal(environment.workstation.id, environment.workstationRecipeId,
      `${environment.name} should resolve its shared workstation recipe`);
    assert.ok(environment.floorLampRecipeId, `${environment.name} should resolve its shared floor lamp`);
    assert.ok(environment.wall.sconce, `${environment.name} should resolve its wall light`);
    assert.ok(environment.wall.trim.length, `${environment.name} should resolve its wall trim`);
    assert.ok(environment.floorRecipeId, `${environment.name} should resolve its shared floor material`);
    assert.equal(environment.floor.textureSize.length, 2, `${environment.name} should retain floor texture dimensions`);
    if (environment.loungeRecipeId) {
      assert.ok(environment.lounge?.seatGroups.length, `${environment.name} should resolve its shared lounge layout`);
    }
    const slot = environment.desks[0]?.slot;
    assert.notEqual(slot, undefined, `${environment.name} needs at least one desk`);
    const scene = createLiveWorldScene(environment, 0.5);
    const snapshot: WorldProjectionRoom = { agents: [{ id: "worker", sessionId: "session",
      assignmentId: "assignment", phase: "working", activity: "Working", archived: false,
      deskIndex: slot, createdAt: 1_000, updatedAt: 2_000 }] };
    const placements = projectRoomToWorkstations(snapshot, environment);
    const activity = reconcileLiveWorldScene(scene, placements, [], environment, 3_000);
    assert.ok(scene.activeAgentSlots.includes(slot!), `${environment.name} should project an active desk`);
    assert.equal(placements.find(item => item.slot === slot)?.actor?.name, "worker");
    assert.equal(activity.get(slot!)?.presence, "working");
  }
});

test("environment loader rejects an unknown shared workstation recipe", () => {
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    workstation: undefined, workstationRecipeId: "happymachines.missing-workstation",
  }), /Unknown shared workstation recipe 'happymachines\.missing-workstation'/);
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    floorLamp: undefined, floorLampRecipeId: "happymachines.missing-floor-lamp",
  }), /Unknown shared floor-lamp recipe 'happymachines\.missing-floor-lamp'/);
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    lounge: undefined, loungeRecipeId: "happymachines.missing-lounge",
  }), /Unknown shared lounge recipe 'happymachines\.missing-lounge'/);
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    wall: { ...LIVE_OFFICE_ENVIRONMENT.wall, sconce: undefined }, wallSconceRecipeId: "happymachines.missing-wall-sconce",
  }), /Unknown shared wall-sconce recipe 'happymachines\.missing-wall-sconce'/);
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    wall: { ...LIVE_OFFICE_ENVIRONMENT.wall, trim: undefined }, wallTrimRecipeId: "happymachines.missing-wall-trim",
  }), /Unknown shared wall-trim recipe 'happymachines\.missing-wall-trim'/);
  assert.throws(() => loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    floor: undefined, floorRecipeId: "happymachines.missing-floor",
  }), /Unknown shared floor recipe 'happymachines\.missing-floor'/);
});

test("classic scene title sign can be deliberately omitted from a room pack", () => {
  const environment = loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT,
    gameScene: { ...LIVE_OFFICE_ENVIRONMENT.gameScene, titleSign: null },
  });
  assert.equal(environment.gameScene.titleSign, null);
  assert.doesNotThrow(() => validateEnvironmentDefinition(environment));
});

test("optional scene focus settings are bounded and stay off classic rendering by default", () => {
  assert.ok(LIVE_OFFICE_ENVIRONMENT.camera.backgroundFocus);
  assert.equal(LIVE_OFFICE_ENVIRONMENT.gameScene.camera.backgroundFocus, undefined);
  const invalid = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  invalid.camera.backgroundFocus = { range: 2, falloff: 3, maxBlurPixels: 3 };
  assert.throws(() => validateEnvironmentDefinition(invalid), /invalid camera definition/);
});

test("room validation gives authors the exact desk and plant paths to locate", () => {
  const duplicateDesk = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  const [firstDesk, secondDesk] = duplicateDesk.desks;
  assert.ok(firstDesk && secondDesk);
  secondDesk.position = { ...firstDesk.position };
  assert.throws(() => validateEnvironmentDefinition(duplicateDesk), error =>
    error instanceof EnvironmentContentValidationError && error.path === `desks[${firstDesk.id}].position`);

  const oversizedPlant = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  const plant = oversizedPlant.plants[0];
  assert.ok(plant);
  plant.size = oversizedPlant.room.halfWidth * 2;
  assert.throws(() => validateEnvironmentDefinition(oversizedPlant), error =>
    error instanceof EnvironmentContentValidationError &&
    error.path === `plants[${plant.id}].position | plants[${plant.id}].size`);
});

test("world object catalog validation checks unused recipes and duplicate IDs", async () => {
  const source = await readFile(new URL("../agent-inc/game/objects/catalog.json", import.meta.url), "utf8");
  const catalog = JSON.parse(source) as Record<string, unknown>;
  assert.doesNotThrow(() => validateWorldObjectCatalog(catalog));

  const duplicate = structuredClone(catalog) as typeof catalog;
  const workstations = duplicate.workstations as Array<Record<string, unknown>>;
  workstations.push(structuredClone(workstations[0]!));
  assert.throws(() => validateWorldObjectCatalog(duplicate), /Duplicate workstations recipe ID/);

  const malformedUnused = structuredClone(catalog) as typeof catalog;
  const floors = malformedUnused.floors as Array<Record<string, unknown>>;
  floors.push({ id: "happymachines.unused-broken-floor", definition: { textureSize: [0, 1] } });
  assert.throws(() => validateWorldObjectCatalog(malformedUnused), error =>
    error instanceof Error && "path" in error && String(error.path).startsWith("floors[happymachines.unused-broken-floor]"));

  assert.throws(() => validateWorldObjectCatalog({ ...catalog, version: 2 }), /version must be 1/);
});

test("the HappyMachines Office omits the manager handoff board", async () => {
  const directory = new URL("../agent-inc/game/environments/", import.meta.url);
  const content = await readFile(new URL("happymachines.office.json", directory), "utf8");
  const [office] = loadEnvironmentPacks([{ fileName: "happymachines.office.json", content }]);
  assert.ok(office);
  assert.ok(!office.spritePlacements.some(placement => placement.id === "office-team-handoff-board"));
  assert.deepEqual(unreachablePresentationTargets(office), []);
});

test("bundled room inspection does not route to a team update", async () => {
  const directory = new URL("../agent-inc/game/environments/", import.meta.url);
  const content = await readFile(new URL("happymachines.moonwell-cafe.json", directory), "utf8");
  const [cafe] = loadEnvironmentPacks([{ fileName: "happymachines.moonwell-cafe.json", content }]);
  const board = cafe?.geometryPlacements.find(placement => placement.id === "moonwell-community-board");
  assert.ok(board?.interaction?.affordance === "inspect");
  assert.equal(board.interaction.action, undefined);
  assert.doesNotMatch(board.interaction.description, /team update|handoff/i);
});

test("room-authored sprite actions reject unrecognized harness routes", () => {
  const candidate = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  candidate.spritePlacements = [...candidate.spritePlacements, { id: "invalid-action", assetId: "team-handoff-board", source: "catalog",
    position: [0, 0.065, 0], size: [1, 1.24], interaction: { affordance: "inspect",
      title: "Test", description: "Test", action: "delete-agent" as "open-team-update",
      hitArea: { offset: [0, .45, 0], size: [1.12, 1.4] } } }];
  assert.throws(() => validateEnvironmentDefinition(candidate), /sprite placements for happymachines\.office live room are invalid/);
});

test("a new JSON room pack joins the world without renderer-specific wiring", async () => {
  const sourceUrl = new URL("../agent-inc/game/environments/happymachines.night-studio.json", import.meta.url);
  const authoredRoom = JSON.parse(await readFile(sourceUrl, "utf8")) as Record<string, unknown>;
  authoredRoom.id = "happymachines.test-cafe";
  authoredRoom.name = "Test Cafe";
  (authoredRoom.surfaces as { wall: number }).wall = 0x475569;
  (authoredRoom.desks as { position: { x: number } }[])[0]!.position.x = -5.25;

  const loadedPack = loadEnvironmentPackManifest({ version: 1, defaultEnvironmentId: "happymachines.test-cafe" }, [{
    fileName: "happymachines.test-cafe.json",
    content: JSON.stringify(authoredRoom),
  }]);
  const [environment] = loadedPack.definitions;
  assert.ok(environment);
  assert.equal(loadedPack.defaultEnvironmentId, environment.id);
  assert.equal(environment.surfaces.wall, 0x475569);
  assert.equal(environment.desks[0]?.position.x, -5.25);

  const desk = environment.desks[0]!;
  const scene = createLiveWorldScene(environment, 0.5);
  const placements = projectRoomToWorkstations({ agents: [{ id: "barista", sessionId: "session",
    assignmentId: "assignment", phase: "working", activity: "Preparing a review", archived: false,
    deskIndex: desk.slot, createdAt: 1_000, updatedAt: 2_000 }] }, environment);
  const activity = reconcileLiveWorldScene(scene, placements, [], environment, 3_000);

  assert.equal(environment.name, "Test Cafe");
  assert.ok(scene.activeAgentSlots.includes(desk.slot));
  assert.equal(activity.get(desk.slot)?.presence, "working");
});

test("switching scenes preserves the coworker, task, and clock from the same saved snapshot", async () => {
  const nightStudioFile = new URL("../agent-inc/game/environments/happymachines.night-studio.json", import.meta.url);
  const nightStudio = loadEnvironmentDefinition(JSON.parse(await readFile(nightStudioFile, "utf8")));
  const secondRoom = { ...nightStudio, daylightMotion: { ...nightStudio.daylightMotion, clockOffset: 0.1 } };
  const task: AgentTask = {
    id: "work", agentId: "worker", assignmentId: "assignment", userMessageId: "prompt",
    goal: "Check the room guide", status: "running", startedAt: 2_000, updatedAt: 2_000,
    traceIds: ["check"], trace: [{ id: "check", title: "Run typecheck", toolName: "command",
      status: "running", startedAt: 2_000 }],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "worker", name: "Avery", sessionId: "session", assignmentId: "assignment", phase: "working",
      activity: "Checks", archived: false, deskIndex: 2, createdAt: 1_000, updatedAt: 2_000 }],
    tasks: [task],
  };
  const clockTime = 15.5 / 24;
  for (const environment of [LIVE_OFFICE_ENVIRONMENT, secondRoom]) {
    const scene = createLiveWorldScene(environment, clockTime);
    const placements = projectRoomToWorkstations(snapshot, environment);
    const activity = reconcileLiveWorldScene(scene, placements, [], environment, 3_000);
    const desk = environment.desks.find(desk => desk.slot === 2)!;
    assert.deepEqual(scene.activeAgentSlots, [2]);
    assert.deepEqual({ x: scene.agents[2].x, z: scene.agents[2].z }, workstationApproachPoint(desk));
    assert.equal(activity.get(2)?.workstationNotice, "checks");
    assert.equal(placements.find(placement => placement.slot === 2)?.actor?.activeTask?.id, "work");
    assert.equal(sampleDaylight(scene.time, environment.daylight, environment.daylightMotion).label, "15:30");
  }
  assert.equal(task.status, "running");
});

test("an unreachable visual desk destination keeps the active task projected and the agent at its safe position", () => {
  const task: AgentTask = {
    id: "work", agentId: "worker", assignmentId: "assignment", userMessageId: "prompt",
    goal: "Check the room guide", status: "running", startedAt: 2_000, updatedAt: 2_000,
    traceIds: [], trace: [],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "worker", sessionId: "session", assignmentId: "assignment", phase: "working",
      activity: "Working", archived: false, deskIndex: 2, createdAt: 1_000, updatedAt: 2_000 }],
    tasks: [task],
  };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const workstations = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  const occupied: boolean[] = [];
  reconcileLiveWorldScene(scene, workstations, occupied, LIVE_OFFICE_ENVIRONMENT, 3_000);
  const actor = scene.agents[2]!;
  const safePosition = { x: actor.x, z: actor.z };
  workstations.find(workstation => workstation.slot === 2)!.destination = { x: 10_000, z: 10_000 };

  const activity = reconcileLiveWorldScene(scene, workstations, occupied, LIVE_OFFICE_ENVIRONMENT, 4_000);
  assert.deepEqual({ x: actor.x, z: actor.z }, safePosition);
  assert.equal(actor.taskId, 3);
  assert.equal(activity.get(2)?.presence, "thinking");
  assert.equal(task.status, "running");
});

test("reconciled task activity keeps a stale idle actor at work rather than on break", () => {
  const task: AgentTask = {
    id: "work", agentId: "worker", assignmentId: "assignment", userMessageId: "prompt",
    goal: "Check the room guide", status: "running", startedAt: 200_000, updatedAt: 200_000,
    traceIds: ["check"], trace: [{ id: "check", title: "Run typecheck", status: "running", startedAt: 200_000 }],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "worker", sessionId: "session", assignmentId: "assignment", phase: "idle",
      activity: "Ready", archived: false, deskIndex: 0, createdAt: 1_000, updatedAt: 1_000, idleSince: 1_000 }],
    tasks: [task],
  };
  const before = structuredClone(snapshot);
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const placements = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  const occupied: boolean[] = [];
  const activity = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 201_000);

  assert.equal(activity.get(0)?.workstationNotice, "checks");
  assert.equal(activity.get(0)?.presence, "working");
  assert.deepEqual(scene.agents[0]?.target, placements[0]?.destination);
  assert.equal(scene.agents[0]?.deskIdle, false);
  assert.equal(scene.agents[0]?.taskId, 1);
  moveLiveWorldAgents(scene, 1_000);
  const actor = placements[0]!.actor!;
  const projectedTask = actor.activeTask!;
  actor.activeTask = { ...projectedTask, trace: [] };
  assert.equal(reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 201_001).get(0)?.presence, "thinking");
  assert.deepEqual(scene.agents[0]?.target, placements[0]?.destination);
  actor.activeTask = { ...projectedTask, trace: [], events: [
    { id: "failed", sequence: 1, type: "tool.failed", occurredAt: 201_002, summary: "" },
  ] };
  const blocked = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 201_002).get(0);
  assert.equal(blocked?.presence, "blocked");
  assert.deepEqual(scene.agents[0]?.target, placements[0]?.destination);
  actor.activeTask = { ...projectedTask, status: "completed", completedAt: 201_003, needsHumanAttention: true };
  const completed = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 201_003).get(0);
  assert.equal(completed?.presence, "waiting");
  assert.equal(completed?.workstationNotice, "review");
  assert.equal(completed?.characterCue, undefined, "review attention takes priority over celebration");
  assert.equal(scene.agents[0]?.taskId, undefined);
  const review = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 207_003).get(0);
  assert.equal(review?.workstationNotice, "review");
  assert.equal(review?.presence, "waiting");
  actor.activeTask = { ...projectedTask, status: "cancelled", completedAt: 207_004 };
  const cancelled = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 207_004).get(0);
  assert.equal(cancelled?.presence, "waiting");
  assert.equal(cancelled?.characterCue, undefined);
  assert.deepEqual(scene.agents[0]?.target, LIVE_OFFICE_ENVIRONMENT.coffee!.breakSpots[0],
    "ordinary idle breaks resume after work is cleared");
  assert.deepEqual(snapshot, before, "animation cannot change provider or task state");
});

test("live scene reconciliation attaches the pure behavior rule without changing the saved task", () => {
  const task: AgentTask = {
    id: "behavior-task", agentId: "worker", assignmentId: "assignment", userMessageId: "prompt",
    goal: "Run the configured checks", status: "running", startedAt: 1_000, updatedAt: 2_000,
    traceIds: [], trace: [],
    events: [{ id: "checks-started", sequence: 1, type: "verification.started", occurredAt: 2_000,
      summary: "Run the configured checks." }],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "worker", sessionId: "session", assignmentId: "assignment", phase: "working",
      activity: "Running checks", archived: false, deskIndex: 0, createdAt: 1_000, updatedAt: 2_000 }],
    tasks: [task],
  };
  const before = structuredClone(snapshot);
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const placements = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  reconcileLiveWorldScene(scene, placements, [], LIVE_OFFICE_ENVIRONMENT, 2_100);

  assert.equal(scene.agents[0]?.presentationBehavior?.activeRuleId, "activity.verification");
  assert.equal(scene.agents[0]?.activity, "working");
  assert.deepEqual(snapshot, before, "behavior resolution cannot mutate durable room state");
});

test("a stale workstation recipe falls back without taking down live agent activity", () => {
  const snapshot: WorldProjectionRoom = { agents: [{ id: "worker", sessionId: "session",
    assignmentId: "assignment", phase: "working", activity: "Running checks", archived: false,
    deskIndex: 0, createdAt: 1_000, updatedAt: 2_000 }] };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const placements = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  placements.find(item => item.slot === 0)!.workstationRecipeId = "missing-after-hot-reload";

  const activity = reconcileLiveWorldScene(scene, placements, [], LIVE_OFFICE_ENVIRONMENT, 3_000);

  assert.equal(scene.agents[0]?.activity, "working");
  assert.equal(activity.get(0)?.presence, "working");
  assert.equal(snapshot.agents[0]?.phase, "working", "visual fallback must not mutate harness state");
});

test("the completion placard expires from the recorded finish time without another room update", () => {
  const task: AgentTask = {
    id: "work", agentId: "worker", assignmentId: "assignment", userMessageId: "prompt", goal: "Read the guide",
    status: "completed", startedAt: 1_000, completedAt: 2_000, updatedAt: 7_000,
    traceIds: [], trace: [], events: [{ id: "done", type: "task.completed", summary: "Finished", sequence: 1, occurredAt: 2_000 }],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "worker", sessionId: "session", assignmentId: "assignment", phase: "idle",
      activity: "Ready", archived: false, deskIndex: 0, createdAt: 1_000, updatedAt: 2_000, idleSince: 2_000 }],
    tasks: [task],
  };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const placements = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  const occupied: boolean[] = [];
  const completed = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 7_999);
  assert.equal(completed.get(0)?.workstationNotice, "complete");
  assert.equal(completed.get(0)?.characterCue, "celebrating");
  assert.equal(scene.agents[0]?.activity, "celebrating");
  assert.equal(completed.get(0)?.refreshAt, 8_000);
  const after = reconcileLiveWorldScene(scene, placements, occupied, LIVE_OFFICE_ENVIRONMENT, 8_000);
  assert.equal(after.get(0)?.workstationNotice, null);
  assert.equal(scene.agents[0]?.activity, undefined);
  assert.equal(after.get(0)?.refreshAt, undefined);
});

test("late updates to a previous task leave the manager's current work on the desk", () => {
  const previous: AgentTask = {
    id: "previous", workItemId: "first-item", agentId: "lead", assignmentId: "assignment", userMessageId: "first-prompt",
    goal: "Ask the team to read the guides", status: "completed", startedAt: 1_000, updatedAt: 6_000,
    traceIds: [], trace: [], events: [{ id: "done", type: "task.completed", summary: "Finished", sequence: 1, occurredAt: 2_000 }],
  };
  const current: AgentTask = {
    ...previous, id: "current", workItemId: "second-item", userMessageId: "second-prompt",
    goal: "Run the project checks", status: "running", startedAt: 3_000, updatedAt: 3_000, events: [],
    traceIds: ["check"], trace: [{ id: "check", title: "Run typecheck", status: "running", startedAt: 3_000 }],
  };
  const snapshot: WorldProjectionRoom = {
    agents: [{ id: "lead", sessionId: "session", assignmentId: "assignment", phase: "working",
      activity: "Checks", archived: false, deskIndex: 0, createdAt: 1_000, updatedAt: 3_000 }],
    tasks: [current, previous],
    workItems: [
      { id: "first-item", activeRunId: previous.id, runIds: [previous.id] },
      { id: "second-item", activeRunId: current.id, runIds: [current.id] },
    ],
  };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const placements = projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT);
  assert.equal(placements[0]?.actor?.activeTask?.id, current.id);
  assert.equal(reconcileLiveWorldScene(scene, placements, [], LIVE_OFFICE_ENVIRONMENT, 6_000).get(0)?.workstationNotice, "checks");

  // The provider's new activity can arrive before the task snapshot.
  const withoutCurrent = projectRoomToWorkstations({ ...snapshot, tasks: [previous] }, LIVE_OFFICE_ENVIRONMENT);
  assert.equal(reconcileLiveWorldScene(scene, withoutCurrent, [], LIVE_OFFICE_ENVIRONMENT, 6_000).get(0)?.workstationNotice, "checks");

  const settledRetry: AgentTask = {
    ...current, id: "retry", attempt: 2, status: "cancelled", startedAt: 4_000, updatedAt: 4_000, completedAt: 4_000,
  };
  const withStaleAttempt = projectRoomToWorkstations({ ...snapshot, tasks: [settledRetry, current, previous], workItems: [
    snapshot.workItems![0]!,
    { id: "second-item", activeRunId: settledRetry.id, runIds: [current.id, settledRetry.id] },
  ] }, LIVE_OFFICE_ENVIRONMENT);
  assert.equal(withStaleAttempt[0]?.actor?.activeTask?.id, settledRetry.id);
});

test("a saved team result lights the leader's desk until viewed, while a blocker takes priority", () => {
  const meeting: Meeting = { id: "handoff", kind: "meeting", status: "completed", sourceTaskId: "lead-task",
    sourceAgentId: "lead", participantIds: ["lead", "writer", "reviewer"], agenda: "Compare guides",
    sharedText: "", summary: "Read the existing guides", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 1_000, updatedAt: 5_000, owners: [
      { agentId: "writer", task: "Compare guides", status: "completed",
        outcome: { completedAt: 4_000, finalSummary: "The short guide is most useful for new hires." } },
      { agentId: "reviewer", task: "Draft recommendations", status: "running" },
    ] };
  const snapshot: WorldProjectionRoom = { meetings: [meeting], agents: [
    { id: "lead", sessionId: "manager-session", phase: "idle", activity: "Ready", archived: false,
      assignmentId: "lead-assignment", deskIndex: 0, createdAt: 1_000, updatedAt: 3_000, idleSince: 3_000 },
  ], tasks: [{
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "prompt",
    goal: "Compare guides", status: "completed", startedAt: 1_000, completedAt: 3_000, updatedAt: 3_000,
    traceIds: [], trace: [],
  }] };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const occupied: boolean[] = [];
  const seen = new Map<string, number>();
  const notice = (now = 9_000) => reconcileLiveWorldScene(scene, projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT),
    occupied, LIVE_OFFICE_ENVIRONMENT, now).get(0);
  const teamUpdate = () => teamUpdatesByManager(snapshot, seen).get("lead");
  assert.equal(teamUpdate()?.shortLabel, "1 new result");
  assert.equal(teamUpdate()?.updates[0]?.teammates?.[0]?.agentId, "writer");
  assert.deepEqual(notice(), { presence: "waiting", workstationNotice: null, recoveryCue: null });

  meeting.owners[1]!.status = "failed";
  assert.equal(notice(9_000)?.workstationNotice, null, "team failures do not add a scene-specific manager notice");
  assert.equal(teamUpdate()?.newestUnseenResult, 4_000);
  meeting.owners[1]!.status = "completed";
  meeting.owners[1]!.outcome = { completedAt: 5_000,
    review: { decision: "accepted", criteria: [], note: "", updatedAt: 5_000, stale: true } };
  assert.equal(notice(9_000)?.workstationNotice, null);
  delete meeting.owners[1]!.outcome;
  meeting.owners[1]!.status = "running";
  seen.set("lead", teamUpdate()!.newestUnseenResult!);
  assert.deepEqual(notice(), { presence: "waiting", workstationNotice: null, recoveryCue: null });
  assert.equal(teamUpdate()?.shortLabel, "1 working");

  meeting.updatedAt = 6_000;
  assert.equal(notice()?.workstationNotice, null);
  meeting.owners[1]!.status = "queued";
  assert.equal(notice()?.workstationNotice, null);
  assert.equal(teamUpdate()?.shortLabel, "1 waiting");
  meeting.owners[1]!.status = "completed";
  meeting.owners[1]!.outcome = { completedAt: 5_500, finalSummary: "Adopt the short guide." };
  assert.equal(teamUpdate()?.newestUnseenResult, 5_500);
  assert.equal(notice()?.workstationNotice, null);
  seen.set("lead", 5_500);
  assert.equal(notice()?.workstationNotice, null);
});

test("queued team work always says whether it awaits a prerequisite or a start", () => {
  const meeting: Meeting = {
    id: "queued-handoff", kind: "meeting", status: "completed", sourceTaskId: "lead-task", sourceAgentId: "lead",
    participantIds: ["lead", "researcher", "writer", "reviewer"], agenda: "Prepare a project update",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000, updatedAt: 2_000,
    owners: [
      { agentId: "researcher", task: "Find evidence", status: "running" },
      { agentId: "writer", task: "Draft the update", status: "queued", dependsOn: ["researcher"] },
      { agentId: "reviewer", task: "Review the update", status: "queued" },
    ],
  };
  const teammates = teamUpdatesByManager({ meetings: [meeting] }).get("lead")?.updates[0]?.teammates;
  assert.equal(teammates?.find(teammate => teammate.agentId === "writer")?.detail,
    "Waiting for prerequisite teammate work to finish.");
  assert.equal(teammates?.find(teammate => teammate.agentId === "reviewer")?.detail,
    "Waiting for this teammate to start the task.");
});

test("a cancelled teammate stays stopped when its task record is unavailable", () => {
  const meeting: Meeting = {
    id: "cancelled-handoff", kind: "meeting", status: "completed", sourceTaskId: "lead-task", sourceAgentId: "lead",
    participantIds: ["lead", "researcher"], agenda: "Prepare a project update", sharedText: "", summary: "",
    turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000, updatedAt: 2_000,
    owners: [{ agentId: "researcher", task: "Find evidence", status: "cancelled", taskId: "pruned-task" }],
  };
  const update = teamUpdatesByManager({ meetings: [meeting] }).get("lead");
  assert.equal(update?.updates[0]?.state, "stopped");
  assert.equal(update?.updates[0]?.teammates?.[0]?.state, "stopped");
  assert.equal(update?.updates[0]?.counts.stopped, 1);
});

test("team updates pair delegated success checks with saved human review", () => {
  const meeting: Meeting = {
    id: "reviewed-handoff", kind: "meeting", status: "completed", sourceTaskId: "lead-task", sourceAgentId: "lead",
    participantIds: ["lead", "researcher"], agenda: "Prepare a project update", sharedText: "", summary: "",
    turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000, updatedAt: 2_000,
    owners: [{ agentId: "researcher", task: "Find evidence", status: "completed",
      reviewCriteria: ["Cite two sources.", "Explain the recommendation."],
      outcome: { completedAt: 2_000, repository: null, review: {
        decision: "changes-requested", criteria: ["met", "needs-work"], note: "Clarify the reasoning.", updatedAt: 2_000,
      } } }],
  };
  const update = teamUpdatesByManager({ meetings: [meeting] }).get("lead")?.updates[0]?.teammates?.[0];
  assert.deepEqual(update?.successChecks, [
    { criterion: "Cite two sources.", status: "met" },
    { criterion: "Explain the recommendation.", status: "needs-work" },
  ]);
});

test("current failed teammate checks need attention, while stale failures stay labeled stale", () => {
  const fingerprint = "a".repeat(64);
  const leadTask: AgentTask = { id: "lead-task", agentId: "lead", assignmentId: "lead-assignment",
    userMessageId: "lead-prompt", goal: "Ship the update", status: "completed", startedAt: 1_000,
    completedAt: 2_000, updatedAt: 2_000, traceIds: [], trace: [] };
  const workerTask: AgentTask = { id: "worker-task", agentId: "worker", assignmentId: "worker-assignment",
    sourceMeetingId: "team-handoff", userMessageId: "worker-prompt", goal: "Update the docs", status: "completed",
    startedAt: 1_200, completedAt: 2_500, updatedAt: 2_500, traceIds: [], trace: [], repositoryAccess: "edit",
    repository: "example/project", branch: "agent/docs", diffSnapshot: { repository: "example/project",
      branch: "agent/docs", updatedAt: 2_400, truncated: false, contentFingerprint: fingerprint,
      files: [{ path: "README.md", status: "modified", additions: 2, deletions: 1 }] },
    verifications: [{ id: "check-1", sequence: 1, occurredAt: 2_300, result: "failed",
      summary: "npm run test failed", source: "harness", codeFingerprint: fingerprint }] };
  const meeting: Meeting = { id: "team-handoff", kind: "meeting", status: "completed", sourceTaskId: leadTask.id,
    sourceAgentId: "lead", participantIds: ["lead", "worker"], agenda: "Ship the update", sharedText: "", summary: "",
    turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000, updatedAt: 2_500,
    owners: [{ agentId: "worker", assignmentId: workerTask.assignmentId, task: workerTask.goal,
      taskId: workerTask.id, status: "completed", reviewCriteria: ["Tests pass."] }] };

  const current = teamUpdatesByManager({ tasks: [leadTask, workerTask], meetings: [meeting] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(current?.state, "attention");
  assert.deepEqual(current?.verification, { source: "HappyMachines", result: "failed", current: true,
    summary: "npm run test failed" });
  assert.equal(current?.reviewTask?.taskId, workerTask.id, "the manager can still open the diff to inspect the failure");

  const staleTask: AgentTask = { ...workerTask, diffSnapshot: { ...workerTask.diffSnapshot!,
    contentFingerprint: "b".repeat(64) } };
  const stale = teamUpdatesByManager({ tasks: [leadTask, staleTask], meetings: [meeting] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(stale?.state, "review", "a failed check on older code must not be treated as a current failure");
  assert.equal(stale?.verification?.current, false);
  assert.equal(stale?.reviewTask?.taskId, workerTask.id);
});

test("direct and nested team updates follow the current revision evidence and exact review route", () => {
  const fingerprint = "c".repeat(64);
  const leadTask: AgentTask = { id: "lead-task", agentId: "lead", assignmentId: "lead-assignment",
    userMessageId: "lead-prompt", goal: "Ship the update", status: "completed", startedAt: 1_000,
    completedAt: 4_000, updatedAt: 4_000, traceIds: [], trace: [] };
  const managerTask: AgentTask = { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment",
    sourceMeetingId: "lead-handoff", userMessageId: "manager-prompt", goal: "Coordinate the docs", status: "completed",
    startedAt: 1_200, completedAt: 3_000, updatedAt: 3_000, traceIds: [], trace: [] };
  const workerTask: AgentTask = { id: "worker-task", agentId: "worker", assignmentId: "worker-assignment",
    sourceMeetingId: "manager-handoff", userMessageId: "worker-prompt", goal: "Update the setup guide", status: "completed",
    startedAt: 2_000, completedAt: 3_500, updatedAt: 3_500, traceIds: [], trace: [], repositoryAccess: "edit",
    repository: "example/project", branch: "agent/setup-guide", diffSnapshot: { repository: "example/project",
      branch: "agent/setup-guide", updatedAt: 3_400, truncated: false, contentFingerprint: fingerprint,
      files: [{ path: "README.md", status: "modified", additions: 2, deletions: 1 }] },
    verifications: [{ id: "nested-check", sequence: 1, occurredAt: 3_300, result: "failed",
      summary: "npm run test failed", source: "harness", codeFingerprint: fingerprint }] };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Ship the update",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000,
    updatedAt: 4_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{ agentId: "manager",
    assignmentId: managerTask.assignmentId, task: managerTask.goal, taskId: managerTask.id, status: "completed" }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [{ agentId: "worker",
    assignmentId: workerTask.assignmentId, task: workerTask.goal, taskId: workerTask.id, status: "completed" }]);

  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask, workerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "attention");
  assert.equal(update?.nestedWork?.[0]?.state, "attention");
  assert.deepEqual(update?.nestedWork?.[0]?.verification, { source: "HappyMachines", result: "failed", current: true,
    summary: "npm run test failed" });
  assert.deepEqual(update?.nestedWork?.[0]?.reviewTask, { taskId: workerTask.id,
    repository: "example/project", branch: "agent/setup-guide" });

  const original: AgentTask = { ...workerTask, humanReview: { decision: "changes-requested",
    criteria: ["needs-work" as const], note: "Fix the check.", updatedAt: 3_600, revisionRequestId: "revision-request" } };
  nested.owners[0]!.reviewCriteria = ["Tests pass."];
  nested.owners[0]!.outcome = { completedAt: 3_500, repository: original.repository!, review: original.humanReview! };
  const revisionFingerprint = "d".repeat(64);
  const revision: AgentTask = { ...workerTask, id: "worker-revision", requestId: "revision-request",
    retryOfTaskId: original.id, humanReview: undefined, startedAt: 3_700, completedAt: 4_500, updatedAt: 4_500,
    diffSnapshot: { ...workerTask.diffSnapshot!, contentFingerprint: revisionFingerprint, updatedAt: 4_400 },
    verifications: [{ id: "revision-check", sequence: 1, occurredAt: 4_300, result: "passed",
      summary: "Revision checks pass", source: "harness", codeFingerprint: revisionFingerprint }] };
  const assertRows = (attempt: AgentTask | undefined, check: (row: NestedTeamWork | TeamOwnerUpdate) => void,
    archived = false, editRevoked = false) => {
    const updates = teamUpdatesByManager({ agents: [{ id: "worker", archived,
      assignmentId: "worker-assignment", personaId: "worker-persona" }],
      personas: [{ id: "worker-persona", name: "Worker", repositoryPolicies: editRevoked
        ? [{ fullName: "example/project", read: true, write: false, excluded: false }] : [] }],
      projects: [{ repository: { fullName: "example/project", url: "https://github.com/example/project",
        defaultBranch: "main", privacy: "public", sizeKiB: 1 }, sharedWrite: true }],
      tasks: [leadTask, managerTask, original, ...(attempt ? [attempt] : [])],
      meetings: [topLevel, nested] });
    const nestedRow = updates.get("lead")?.updates[0]?.teammates?.[0]?.nestedWork?.[0];
    const directRow = updates.get("manager")?.updates[0]?.teammates?.[0];
    assert.ok(nestedRow);
    assert.ok(directRow);
    check(nestedRow);
    check(directRow);
  };
  assertRows(undefined, row => {
    assert.equal(row.state, "queued");
    assert.equal(row.verification, undefined);
    assert.equal(row.successChecks?.[0]?.status, "not-reviewed");
  });
  assertRows(undefined, row => {
    assert.equal(row.state, "attention");
    assert.match(row.detail ?? "", /teammate is archived/i);
  }, true);
  assertRows(undefined, row => {
    assert.equal(row.state, "attention");
    assert.match(row.detail ?? "", /no longer has Edit access to example\/project/i);
  }, false, true);
  assertRows({ ...revision, status: "running", verifications: [], completedAt: undefined }, row => {
    assert.equal(row.state, "working");
    assert.equal(row.verification, undefined);
    assert.equal(row.successChecks?.[0]?.status, "not-reviewed");
  });
  assertRows(revision, row => {
    assert.equal(row.state, "review");
    assert.deepEqual(row.verification, { source: "HappyMachines", result: "passed", current: true,
      summary: "Revision checks pass" });
    assert.equal(row.reviewTask?.taskId, revision.id);
    assert.equal(row.successChecks?.[0]?.status, "not-reviewed");
  });
  assertRows({ ...revision, humanReview: { decision: "accepted", criteria: ["met"], note: "", updatedAt: 4_600,
    contentFingerprint: revisionFingerprint } }, row => {
    assert.equal(row.state, "finished");
    assert.equal(row.verification?.result, "passed");
    assert.equal(row.successChecks?.[0]?.status, "met");
  });
  assertRows({ ...revision, agentId: "unrelated" }, row => {
    assert.equal(row.state, "attention");
    assert.equal(row.verification, undefined);
    assert.equal(row.successChecks?.[0]?.status, "not-reviewed");
    assert.equal(row.reviewTask, undefined);
  });

});

test("team updates keep saved teammate results separate from current review notes", () => {
  const fingerprint = "e".repeat(64);
  const task = (id: string, agentId: string, goal: string, sourceMeetingId?: string): AgentTask => ({
    id, agentId, assignmentId: `${agentId}-assignment`, userMessageId: `${id}-prompt`, goal,
    status: "completed", startedAt: 1_000, completedAt: 3_000, updatedAt: 3_000, traceIds: [], trace: [],
    ...(sourceMeetingId ? { sourceMeetingId } : {}), repository: "example/project", repositoryAccess: "edit",
    branch: `agent/${id}`, finalSummary: `${id} implemented the requested change`,
    diffSnapshot: { repository: "example/project", branch: `agent/${id}`, updatedAt: 2_900,
      truncated: false, contentFingerprint: fingerprint,
      files: [{ path: "README.md", status: "modified", additions: 1, deletions: 0 }] },
    automatedReview: { outcome: "needs-attention", summary: `${id} review found one open criterion`, criteria: [],
      findings: [], codeFingerprint: fingerprint, criteriaFingerprint: "f".repeat(64), verificationSequence: 0,
      reviewer: "reviewer", reviewedAt: 2_950 },
  });
  const lead = task("lead", "lead", "Coordinate the update");
  const manager = task("manager", "manager", "Review the update", "lead-meeting");
  const worker = task("worker", "worker", "Edit the guide", "manager-meeting");
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owner: Meeting["owners"][number]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, owner.agentId], agenda: "Update docs", sharedText: "", summary: "", turns: [],
    maxTurns: 1, nextIndex: 0, createdAt: 1_000, updatedAt: 3_000, owners: [owner],
  });
  const meetings = [
    handoff("lead-meeting", lead.id, "lead", { agentId: "manager", assignmentId: manager.assignmentId,
      task: manager.goal, taskId: manager.id, status: "completed" }),
    handoff("manager-meeting", manager.id, "manager", { agentId: "worker", assignmentId: worker.assignmentId,
      task: worker.goal, taskId: worker.id, status: "completed" }),
  ];
  const updates = teamUpdatesByManager({ tasks: [lead, manager, worker], meetings });
  const direct = updates.get("lead")?.updates[0]?.teammates?.[0];
  const nested = direct?.nestedWork?.[0];
  assert.equal(direct?.result, "manager implemented the requested change");
  assert.equal(direct?.reviewAdvisory, "manager review found one open criterion");
  assert.equal(nested?.result, "worker implemented the requested change");
  assert.equal(nested?.reviewAdvisory, "worker review found one open criterion");

  const staleWorker = { ...worker, diffSnapshot: { ...worker.diffSnapshot!, contentFingerprint: "a".repeat(64) } };
  const stale = teamUpdatesByManager({ tasks: [lead, manager, staleWorker], meetings })
    .get("lead")?.updates[0]?.teammates?.[0]?.nestedWork?.[0];
  assert.equal(stale?.result, "worker implemented the requested change");
  assert.equal(stale?.reviewAdvisory, undefined, "stale review notes must not be presented as current");
});

test("team updates follow a long revision chain to the active teammate attempt", () => {
  const root: AgentTask = { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "manager-prompt", goal: "Update the guide", status: "completed", startedAt: 1,
    completedAt: 2, updatedAt: 2, traceIds: [], trace: [] };
  const revisions: AgentTask[] = Array.from({ length: 10 }, (_, index) => ({
    id: `revision-task-${index}`, ...(index ? { requestId: `revision-request-${index}`,
      retryOfTaskId: `revision-task-${index - 1}` } : {}),
    agentId: "worker", assignmentId: "worker-assignment", sourceMeetingId: "handoff",
    userMessageId: `worker-prompt-${index}`, goal: "Update the guide", status: index === 9 ? "running" : "completed",
    startedAt: 10 + index, updatedAt: 20 + index, ...(index < 9 ? { completedAt: 20 + index,
      humanReview: { decision: "changes-requested", criteria: ["needs-work" as const], note: "Continue.",
        updatedAt: 20 + index, revisionRequestId: `revision-request-${index + 1}` } } : {}),
    traceIds: [], trace: [], repositoryAccess: "edit", repository: "example/project", branch: `agent/revision-${index}`,
  } as AgentTask));
  const handoff: Meeting = { id: "handoff", kind: "meeting", status: "completed", sourceTaskId: root.id,
    sourceAgentId: root.agentId, participantIds: ["manager", "worker"], agenda: root.goal, sharedText: "",
    summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 2, updatedAt: 3,
    owners: [{ agentId: "worker", assignmentId: "worker-assignment", task: "Update the guide",
      taskId: revisions[0]!.id, status: "completed" }] };

  const update = teamUpdatesByManager({ tasks: [root, ...revisions], meetings: [handoff] })
    .get("manager")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "working");
  assert.deepEqual(update?.revisionTask, { taskId: "revision-task-9", repository: "example/project",
    branch: "agent/revision-9" });
});

test("team updates stop safely when saved revision links form a cycle", () => {
  const manager: AgentTask = { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "manager-prompt", goal: "Update the guide", status: "completed", startedAt: 1,
    completedAt: 2, updatedAt: 2, traceIds: [], trace: [] };
  const review = (revisionRequestId: string) => ({ decision: "changes-requested" as const,
    criteria: ["needs-work" as const], note: "Continue.", updatedAt: 20, revisionRequestId });
  const first: AgentTask = { id: "revision-first", requestId: "revision-first-request",
    retryOfTaskId: "revision-second", agentId: "worker", assignmentId: "worker-assignment",
    sourceMeetingId: "handoff", userMessageId: "worker-first-prompt", goal: "Update the guide",
    status: "completed", startedAt: 10, updatedAt: 20, completedAt: 20, humanReview: review("revision-second-request"),
    traceIds: [], trace: [], repositoryAccess: "edit", repository: "example/project", branch: "agent/first" };
  const second: AgentTask = { ...first, id: "revision-second", requestId: "revision-second-request",
    retryOfTaskId: "revision-first", userMessageId: "worker-second-prompt", humanReview: review("revision-first-request"),
    branch: "agent/second" };
  const handoff: Meeting = { id: "handoff", kind: "meeting", status: "completed", sourceTaskId: manager.id,
    sourceAgentId: manager.agentId, participantIds: ["manager", "worker"], agenda: manager.goal, sharedText: "",
    summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 2, updatedAt: 3,
    owners: [{ agentId: "worker", assignmentId: "worker-assignment", task: "Update the guide",
      taskId: first.id, status: "completed" }] };

  const update = teamUpdatesByManager({ tasks: [manager, first, second], meetings: [handoff] })
    .get("manager")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "attention");
  assert.equal(update?.revisionTask, undefined);
});

test("a manager team update includes a teammate's current published step", () => {
  const leadTask: AgentTask = {
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "lead-prompt",
    goal: "Prepare a project update", status: "completed", startedAt: 1_000, completedAt: 2_000, updatedAt: 2_000,
    traceIds: [], trace: [],
  };
  const workerTask: AgentTask = {
    id: "worker-task", agentId: "writer", assignmentId: "writer-assignment", userMessageId: "writer-prompt",
    goal: "Refresh the setup guide", status: "running", startedAt: 2_000, updatedAt: 3_000, traceIds: [], trace: [],
    publishedPlan: { updatedAt: 3_000, steps: [
      { id: "1", title: "Review the current guide", status: "completed" },
      { id: "2", title: "Clarify setup steps", status: "running" },
      { id: "3", title: "Check the result", status: "queued" },
    ] },
  };
  const meeting: Meeting = {
    id: "team-handoff", kind: "meeting", status: "completed", sourceTaskId: leadTask.id, sourceAgentId: "lead",
    participantIds: ["lead", "writer"], agenda: "Prepare a project update", sharedText: "", summary: "",
    turns: [], maxTurns: 1, nextIndex: 0, createdAt: 2_000, updatedAt: 3_000,
    owners: [{ agentId: "writer", assignmentId: "writer-assignment", task: workerTask.goal,
      taskId: workerTask.id, status: "running" }],
  };

  const update = teamUpdatesByManager({ tasks: [leadTask, workerTask], meetings: [meeting] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "working");
  assert.equal(update?.detail, "Current step: Clarify setup steps");
});

test("team updates keep completed recovery visible without clearing the original failure", () => {
  const source: AgentTask = { id: "source", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "source-prompt", goal: "Coordinate onboarding", status: "completed", startedAt: 1_000,
    completedAt: 2_000, updatedAt: 2_000, traceIds: [], trace: [] };
  const recovery: AgentTask = { id: "recovery", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "recovery-prompt", goal: TEAM_RECOVERY_PROMPT, teamRecoverySourceTaskId: source.id,
    status: "completed", startedAt: 3_000, completedAt: 4_000, updatedAt: 4_000,
    finalSummary: "Setup prerequisites confirmed.", traceIds: [], trace: [] };
  const handoff: Meeting = { id: "original-handoff", kind: "meeting", status: "completed",
    sourceTaskId: source.id, sourceAgentId: "manager", participantIds: ["manager", "writer"],
    agenda: "Coordinate onboarding", sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 2_000, updatedAt: 4_000, owners: [{ agentId: "writer", assignmentId: "writer-assignment",
      task: "Check the onboarding notes", status: "failed", error: "The notes check stopped halfway." }] };
  const recoveryHandoff: Meeting = { ...handoff, id: "recovery-handoff", sourceTaskId: recovery.id,
    agenda: "Recovery follow-up", updatedAt: 5_000, owners: [{ agentId: "writer", assignmentId: "writer-assignment",
      task: "Confirm setup prerequisites", status: "completed" }] };

  const status = teamUpdatesByManager({ tasks: [source, recovery], meetings: [handoff, recoveryHandoff] }).get("manager");
  const recoveryUpdate = status?.updates.find(update => update.meetingId === recoveryHandoff.id);
  assert.equal(recoveryUpdate?.teammates?.[0]?.state, "finished");
  assert.equal(recoveryUpdate?.teammates?.[0]?.brief, "Confirm setup prerequisites");
  assert.equal(status?.updates.some(update => update.id === `recovery:${recovery.id}`), false,
    "the saved follow-up handoff should represent recovery without a duplicate status row");
  assert.equal(status?.updates.find(update => update.meetingId === handoff.id)?.teammates?.[0]?.state, "attention");
  assert.equal(status?.tone, "attention", "the completed recovery must not hide the unresolved original failure");
});

test("team updates surface a recovery decision that saved no safe follow-up", () => {
  const source: AgentTask = { id: "source", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "source-prompt", goal: "Coordinate onboarding", status: "completed", startedAt: 1_000,
    completedAt: 2_000, updatedAt: 2_000, traceIds: [], trace: [] };
  const recovery: AgentTask = { id: "recovery", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "recovery-prompt", goal: TEAM_RECOVERY_PROMPT, teamRecoverySourceTaskId: source.id,
    status: "completed", startedAt: 3_000, completedAt: 4_000, updatedAt: 4_000,
    finalSummary: "The repository token is unavailable, so no safe follow-up can run.", traceIds: [], trace: [] };
  const status = teamUpdatesByManager({ tasks: [source, recovery] }).get("manager");
  const recoveryUpdate = status?.updates.find(update => update.id === `recovery:${recovery.id}`);
  assert.equal(recoveryUpdate?.state, "attention");
  assert.equal(recoveryUpdate?.detail, recovery.finalSummary);
});

test("team updates surface a failed recap while keeping saved team work available", () => {
  const source: AgentTask = { id: "source", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "source-prompt", goal: "Coordinate onboarding", status: "completed", startedAt: 1_000,
    completedAt: 2_000, updatedAt: 2_000, teamRecapRequestId: "recap-request", teamRecapAttempts: 1,
    delegationProposals: [{ id: "proposal", rationale: "Gather a teammate's view.", status: "accepted",
      createdAt: 1_500, updatedAt: 1_600, meetingId: "handoff", tasks: [{ brief: "Collect setup steps." }] }],
    traceIds: [], trace: [] };
  const recap: AgentTask = { id: "recap", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "recap-prompt", requestId: "recap-request", goal: TEAM_RECAP_PROMPT, status: "failed",
    startedAt: 3_000, completedAt: 4_000, updatedAt: 4_000,
    error: "Provider ended before the recap was ready.", traceIds: [], trace: [] };
  const status = teamUpdatesByManager({ tasks: [source, recap] }).get("manager");
  const update = status?.updates.find(item => item.id === `recap:${recap.id}`);
  assert.equal(update?.goal, "Team recap needs attention");
  assert.equal(update?.state, "attention");
  assert.match(update?.detail ?? "", /team results are still saved/i);
});

test("team updates show a running or failed autonomous follow-up decision", () => {
  const source: AgentTask = { id: "source", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "source-prompt", goal: "Coordinate onboarding", status: "completed", startedAt: 1_000,
    completedAt: 2_000, updatedAt: 2_000, teamRecapRequestId: "decision-request",
    delegationProposals: [{ id: "proposal", rationale: "Draft the onboarding guide.", status: "accepted",
      createdAt: 1_500, updatedAt: 1_600, meetingId: "handoff", tasks: [{ brief: "Draft the guide." }] }],
    traceIds: [], trace: [] };
  const root: AgentWorkItem = { id: "root-item", agentId: source.agentId, assignmentId: source.assignmentId,
    goal: source.goal, status: "completed", createdAt: 1_000, updatedAt: 2_000, runIds: [source.id] };
  const decision: AgentTask = { id: "decision", agentId: "manager", assignmentId: "manager-assignment",
    userMessageId: "decision-prompt", requestId: "decision-request", goal: TEAM_FOLLOWUP_PROMPT,
    status: "running", startedAt: 3_000, updatedAt: 3_000, workItemId: "decision-item", traceIds: [], trace: [] };
  const decisionItem: AgentWorkItem = { id: "decision-item", agentId: decision.agentId,
    assignmentId: decision.assignmentId, goal: TEAM_FOLLOWUP_PROMPT, status: "running", createdAt: 3_000,
    updatedAt: 3_000, runIds: [decision.id], orchestrationRootWorkItemId: root.id };
  const running = teamUpdatesByManager({ tasks: [source, decision], workItems: [root, decisionItem] })
    .get("manager")?.updates.find(update => update.id === `followup:${decision.id}`);
  assert.equal(running?.state, "working");

  decision.status = "failed";
  decision.error = "Provider ended before the manager finished.";
  const failed = teamUpdatesByManager({ tasks: [source, decision], workItems: [root, decisionItem] })
    .get("manager")?.updates.find(update => update.id === `followup:${decision.id}`);
  assert.equal(failed?.goal, "Follow-up decision");
  assert.equal(failed?.state, "attention");
  assert.match(failed?.detail ?? "", /team results are still saved/i);

  const recovered = { ...decision, id: "recovered-decision", requestId: "recovered-request", status: "completed" as const,
    startedAt: 5_000, updatedAt: 6_000, finalSummary: "The saved work is complete; nothing more needs delegation." };
  source.teamRecapRequestId = recovered.requestId;
  const recoveredItem: AgentWorkItem = { ...decisionItem, id: "recovered-decision-item", goal: TEAM_FOLLOWUP_PROMPT,
    status: "completed", createdAt: recovered.startedAt, updatedAt: recovered.updatedAt, runIds: [recovered.id] };
  const afterRecovery = teamUpdatesByManager({ tasks: [source, decision, recovered],
    workItems: [root, decisionItem, recoveredItem] }).get("manager");
  assert.ok(!afterRecovery?.updates.some(update => update.id === `followup:${decision.id}`),
    "a successful later check for the same manager request clears only the stale decision warning");
});

test("the manager desk shows its own task without a team-update scene signal", () => {
  const managerTask: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
    goal: "Edit the team plan", status: "running", startedAt: 2_000, updatedAt: 3_000, traceIds: [], trace: [],
  };
  const teammateTask: AgentTask = {
    id: "teammate-task", agentId: "writer", assignmentId: "writer-assignment", userMessageId: "writer-prompt",
    goal: "Update the project guide", status: "running", startedAt: 2_500, updatedAt: 3_000, traceIds: [], trace: [],
  };
  const meeting: Meeting = {
    id: "manager-handoff", kind: "meeting", status: "completed", sourceTaskId: managerTask.id,
    sourceAgentId: "manager", participantIds: ["manager", "writer"], agenda: managerTask.goal,
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 2_000, updatedAt: 3_000, owners: [{ agentId: "writer", assignmentId: "writer-assignment",
      task: teammateTask.goal, taskId: teammateTask.id, status: "running" }],
  };
  const manager: WorldProjectionRoom["agents"][number] = {
    id: "manager", sessionId: "manager-session", assignmentId: "manager-assignment",
    phase: "working", activity: "Editing", archived: false, deskIndex: 2, createdAt: 1_000, updatedAt: 3_000,
  };
  const snapshot: WorldProjectionRoom = { agents: [manager], tasks: [managerTask, teammateTask], meetings: [meeting] };
  const scene = createLiveWorldScene(LIVE_OFFICE_ENVIRONMENT);
  const notice = (now: number) => reconcileLiveWorldScene(scene,
    projectRoomToWorkstations(snapshot, LIVE_OFFICE_ENVIRONMENT), [], LIVE_OFFICE_ENVIRONMENT, now).get(2);

  assert.equal(notice(3_500)?.workstationNotice, "thinking",
    "the manager's own active turn takes priority over the team cue between tool calls");
  managerTask.status = "completed";
  managerTask.completedAt = 4_000;
  managerTask.updatedAt = 4_000;
  manager.phase = "idle";
  manager.activity = "Ready";
  manager.updatedAt = 4_000;
  manager.idleSince = 4_000;
  assert.equal(notice(11_000)?.workstationNotice, null,
    "teammate work remains available in team updates without a scene-specific manager signal");
});

test("an actively working manager stays working while delegated work waits", () => {
  const leadTask: AgentTask = {
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "lead-prompt",
    goal: "Coordinate the project", status: "completed", startedAt: 1_000, completedAt: 2_000, updatedAt: 2_000,
    traceIds: [], trace: [],
  };
  const managerTask: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
    goal: "Gather research", status: "running", startedAt: 2_000, updatedAt: 3_000, traceIds: [], trace: [],
    publishedPlan: { updatedAt: 3_000, steps: [{ id: "1", title: "Synthesize findings", status: "running" }] },
  };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Coordinate the project",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 1_000, updatedAt: 3_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{
    agentId: "manager", assignmentId: "manager-assignment", task: managerTask.goal, taskId: managerTask.id,
    status: "running",
  }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [{
    agentId: "researcher", assignmentId: "researcher-assignment", task: "Find recent evidence", status: "queued",
  }]);

  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "working");
  assert.match(update?.detail ?? "", /Current step: Synthesize findings/);
  assert.match(update?.detail ?? "", /Delegated work: 1 waiting/);

  managerTask.delegationProposals = [{ id: "proposal", rationale: "Get a second opinion.",
    tasks: [{ brief: "Review the evidence." }], status: "pending", waitingReason: "Will start after this turn ends.",
    createdAt: 2_500, updatedAt: 2_500 }];
  const pendingUpdate = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(pendingUpdate?.state, "working");
  assert.match(pendingUpdate?.detail ?? "", /Current step: Synthesize findings/);
  assert.match(pendingUpdate?.detail ?? "", /Will start after this turn ends/);
});

test("pending manager plans show their planned tasks without claiming assignments have started", () => {
  const task: AgentTask = {
    id: "manager-plan", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "prompt",
    goal: "Prepare a launch plan", status: "running", startedAt: 1_000, updatedAt: 2_000,
    traceIds: [], trace: [], delegationProposals: [{ id: "proposal", rationale: "Split the work.", status: "pending",
      tasks: [
        { brief: "Check the release notes.", suggestedAgentId: "writer", repositoryAccess: "read",
          successCriteria: ["Confirm dates and links.", "List missing release notes."] },
        { brief: "Review the launch checklist." },
      ], createdAt: 1_500, updatedAt: 1_500 }],
  };

  const update = teamUpdatesByManager({ tasks: [task] }).get("manager")?.updates[0];
  assert.equal(update?.state, "queued");
  assert.equal(update?.counts.queued, 2);
  assert.match(update?.detail ?? "", /assigned when this turn finishes/);
  assert.deepEqual(update?.plannedTasks, [
    { brief: "Check the release notes.", suggestedAgentId: "writer",
      successCriteria: ["Confirm dates and links.", "List missing release notes."] },
    { brief: "Review the launch checklist." },
  ]);
  assert.equal(update?.teammates, undefined, "proposed work must not appear as an active teammate handoff");
  assert.equal(update?.meetingId, undefined, "a pending plan must not imply a handoff exists already");
});

test("team update points managers to a teammate's fresh-workspace recovery", () => {
  const task: AgentTask = {
    id: "broken-attempt", agentId: "writer", assignmentId: "writer-assignment", userMessageId: "prompt",
    goal: "Update the guide", status: "interrupted", startedAt: 1_000, updatedAt: 2_000,
    recoveryAction: "fresh-worktree", traceIds: [], trace: [],
  };
  const meeting: Meeting = {
    id: "handoff-recovery", kind: "meeting", status: "completed", sourceTaskId: "manager-task",
    sourceAgentId: "manager", participantIds: ["manager", "writer"], agenda: "Update the guide",
    sharedText: "", summary: "Update the guide", turns: [], maxTurns: 1, nextIndex: 0,
    createdAt: 1_000, updatedAt: 2_000,
    owners: [{ agentId: "writer", assignmentId: "writer-assignment", task: task.goal,
      taskId: task.id, status: "interrupted" }],
  };
  const update = teamUpdatesByManager({ tasks: [task], meetings: [meeting] }).get("manager")?.updates[0]?.teammates?.[0];
  assert.equal(update?.taskId, task.id, "the row retains the exact delegated run for conversation navigation");
  assert.equal(update?.recoveryTaskId, task.id);
  assert.equal(update?.retry, undefined, "A damaged workspace must not offer an ordinary retry.");
});

test("a manager's saved handoff stays visible when its provider turn fails", () => {
  const task: AgentTask = {
    id: "manager-attempt", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "prompt",
    goal: "Prepare a project update", status: "failed", startedAt: 1_000, completedAt: 2_000, updatedAt: 2_000,
    error: "Provider connection dropped.", traceIds: [], trace: [],
    delegationProposals: [{ id: "saved-plan", sourceTaskId: "manager-attempt", rationale: "Split research and drafting.",
      tasks: [{ brief: "Draft the project update." }], status: "pending", createdAt: 1_500, updatedAt: 1_500 }],
  };

  const update = teamUpdatesByManager({ tasks: [task] }).get("manager")?.updates[0];
  assert.equal(update?.state, "attention");
  assert.match(update?.detail ?? "", /saved team plan is being continued/i);
  assert.equal(update?.counts.attention, 1);
});

test("a manager's failure stays visible while delegated teammates continue working", () => {
  const leadTask: AgentTask = {
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "lead-prompt",
    goal: "Prepare a project update", status: "completed", startedAt: 1_000, completedAt: 2_000, updatedAt: 2_000,
    traceIds: [], trace: [],
  };
  const managerTask: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
    goal: "Gather research", status: "failed", startedAt: 2_000, completedAt: 3_000, updatedAt: 3_000,
    error: "The research manager could not complete its task.", traceIds: [], trace: [],
  };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Prepare a project update",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000,
    updatedAt: 3_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{
    agentId: "manager", assignmentId: "manager-assignment", task: "Gather research", taskId: managerTask.id,
    status: "failed", error: managerTask.error,
  }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [{
    agentId: "researcher", assignmentId: "researcher-assignment", task: "Find recent evidence", status: "running",
  }]);

  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "attention");
  assert.match(update?.detail ?? "", /research manager could not complete/);
  assert.match(update?.detail ?? "", /Delegated work: 1 working/);
});

test("a stopped manager stays visibly stopped while delegated teammates continue working", () => {
  const leadTask: AgentTask = {
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "lead-prompt",
    goal: "Prepare a project update", status: "completed", startedAt: 1_000, completedAt: 2_000, updatedAt: 2_000,
    traceIds: [], trace: [],
  };
  const managerTask: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
    goal: "Gather research", status: "cancelled", startedAt: 2_000, completedAt: 3_000, updatedAt: 3_000,
    traceIds: [], trace: [],
  };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Prepare a project update",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000,
    updatedAt: 3_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{
    agentId: "manager", assignmentId: "manager-assignment", task: "Gather research", taskId: managerTask.id,
    status: "cancelled",
  }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [{
    agentId: "researcher", assignmentId: "researcher-assignment", task: "Find recent evidence", status: "running",
  }]);

  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "working", "the team is still active even though the manager turn stopped");
  assert.match(update?.detail ?? "", /teammate's turn was stopped/i);
  assert.match(update?.detail ?? "", /Delegated work: 1 working/);
});

test("a manager's review link stays visible while delegated teammates continue working", () => {
  const leadTask: AgentTask = {
    id: "lead-task", agentId: "lead", assignmentId: "lead-assignment", userMessageId: "lead-prompt",
    goal: "Coordinate the project", status: "completed", startedAt: 1_000, completedAt: 4_000, updatedAt: 4_000,
    traceIds: [], trace: [],
  };
  const managerTask: AgentTask = {
    id: "manager-task", agentId: "manager", assignmentId: "manager-assignment", userMessageId: "manager-prompt",
    goal: "Implement the project update", status: "completed", startedAt: 2_000, completedAt: 3_000, updatedAt: 3_000,
    repository: "owner/repo", branch: "manager-update", repositoryAccess: "edit",
    diffSnapshot: { repository: "owner/repo", branch: "manager-update", updatedAt: 3_000, truncated: false,
      files: [{ path: "README.md", status: "modified", additions: 1, deletions: 0 }] },
    traceIds: [], trace: [],
  };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Coordinate the project",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000,
    updatedAt: 4_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{
    agentId: "manager", assignmentId: "manager-assignment", task: managerTask.goal, taskId: managerTask.id,
    status: "completed",
  }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [{
    agentId: "researcher", assignmentId: "researcher-assignment", task: "Find supporting research", status: "running",
  }]);

  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(update?.state, "review");
  assert.deepEqual(update?.reviewTask, { taskId: managerTask.id, repository: "owner/repo", branch: "manager-update" });
  assert.match(update?.detail ?? "", /Delegated work: 1 working/);

  nested.owners[0]!.status = "failed";
  nested.owners[0]!.error = "The researcher could not finish.";
  const blockedUpdate = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  assert.equal(blockedUpdate?.state, "attention");
  assert.deepEqual(blockedUpdate?.reviewTask, { taskId: managerTask.id, repository: "owner/repo", branch: "manager-update" });
  assert.match(blockedUpdate?.detail ?? "", /Delegated work: 1 need attention/);
});

test("top-level team updates expose retry only for the failed nested worker's saved assignment", () => {
  const leadTask: AgentTask = { id: "lead-task", agentId: "lead", assignmentId: "lead-assignment",
    userMessageId: "lead-prompt", goal: "Coordinate the docs", status: "completed", startedAt: 1_000,
    completedAt: 4_000, updatedAt: 4_000, traceIds: [], trace: [] };
  const managerTask: AgentTask = { id: "manager-task", agentId: "manager", assignmentId: "manager-assignment",
    sourceMeetingId: "lead-handoff", userMessageId: "manager-prompt", goal: "Research and update the docs",
    status: "completed", startedAt: 1_200, completedAt: 3_000, updatedAt: 3_000, traceIds: [], trace: [] };
  const handoff = (id: string, sourceTaskId: string, sourceAgentId: string, owners: Meeting["owners"]): Meeting => ({
    id, kind: "meeting", status: "completed", sourceTaskId, sourceAgentId,
    participantIds: [sourceAgentId, ...owners.map(owner => owner.agentId)], agenda: "Coordinate the docs",
    sharedText: "", summary: "", turns: [], maxTurns: 1, nextIndex: 0, createdAt: 1_000,
    updatedAt: 4_000, owners,
  });
  const topLevel = handoff("lead-handoff", leadTask.id, "lead", [{ agentId: "manager",
    assignmentId: managerTask.assignmentId, task: managerTask.goal, taskId: managerTask.id, status: "completed" }]);
  const nested = handoff("manager-handoff", managerTask.id, "manager", [
    { agentId: "worker", assignmentId: "worker-assignment", task: "Update setup guide", taskId: "worker-task", status: "interrupted" },
    { agentId: "sibling", assignmentId: "sibling-assignment", task: "Check links", status: "running" },
  ]);
  const update = teamUpdatesByManager({ tasks: [leadTask, managerTask], meetings: [topLevel, nested] })
    .get("lead")?.updates[0]?.teammates?.[0];
  const worker = update?.nestedWork?.find(work => work.agentId === "worker");
  const sibling = update?.nestedWork?.find(work => work.agentId === "sibling");
  assert.deepEqual(worker?.retry, { taskId: "worker-task", assignmentId: "worker-assignment" });
  assert.equal(worker?.meetingId, "manager-handoff");
  assert.equal(sibling?.retry, undefined);
});
