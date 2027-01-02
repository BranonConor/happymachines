import { simulationSecondsForClockTime } from "../../agent-inc/game/lighting";
import { deskPresence, visualBreakStage } from "../../agent-inc/game/desk-behavior";
import { assignLoungeSpots, campusHandoffDestination, campusWorkstationDestination, routeThroughEnvironment,
  type NavigationReservation } from "../../agent-inc/game/live-layout";
import { workstationDefinitionFor, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import type { LiveWorldSceneState, SceneAgent } from "../../agent-inc/game/scene-state";
import { officeSceneActivity, resolveOfficeBehavior } from "./office-behavior";
import { projectWorldActivity, type WorldActivityIntent } from "./world-activity";
import type { WorkstationActorProjection } from "./world-projection";

function makeAgent(id: number): SceneAgent {
  return {
    id, state: "idle", x: 100, z: 100, target: { x: 100, z: 100 },
    route: [], workLeft: 0, workTotal: 0, visitedContext: false,
  };
}

export const LIVE_HANDOFF_PRESENTATION_MS = 6_000;

/** Create presentation state from the selected room. It never owns harness state. */
export function createLiveWorldScene(environment: WorldEnvironmentDefinition, clockTime = 8 / 24): LiveWorldSceneState {
  const lastDeskSlot = Math.max(-1, ...environment.desks.map(desk => desk.slot));
  return {
    mode: "live",
    time: simulationSecondsForClockTime(clockTime, environment.daylightMotion),
    agents: Array.from({ length: lastDeskSlot + 1 }, (_, id) => makeAgent(id)),
    activeAgentSlots: [],
    visualResidents: [],
    commuteMotion: true,
    workflowIndicators: true,
  };
}

/**
 * Project saved harness actors into renderable scene actors. This is
 * presentation-only: unreachable paths or missing visual destinations never
 * delay or change provider work.
 */
export function reconcileLiveWorldScene(
  scene: LiveWorldSceneState,
  workstations: WorkstationActorProjection[],
  occupied: boolean[],
  environment: WorldEnvironmentDefinition,
  now = Date.now(),
  options: { reducedMotion?: boolean; sceneVisible?: boolean } = {},
): Map<number, WorldActivityIntent | null> {
  const minimumDesks = environment.defaultDeskCount;
  const shown = workstations.slice(0, environment.desks.length);
  const lastDeskSlot = Math.max(-1, ...shown.map(workstation => workstation.slot));
  while (scene.agents.length <= lastDeskSlot) scene.agents.push(makeAgent(scene.agents.length));
  scene.agents.length = Math.max(minimumDesks, lastDeskSlot + 1);
  occupied.length = scene.agents.length;
  // Saved desk indices are logical slots, so activity is read by the sorted
  // workstation row while simulation actors remain indexed by their seat ID.
  scene.activeAgentSlots = shown.filter(({ actor }) => !!actor).map(({ slot }) => slot);
  const activity = shown.map(({ actor, workstationRecipeId }) => actor ? projectWorldActivity(actor, now, actor.activeTask,
    workstationDefinitionFor(environment, workstationRecipeId).activityKeywords) : null);
  const behaviors = shown.map(({ slot, actor }, index) => {
    const intent = activity[index];
    if (!actor || !intent) return null;
    const agent = scene.agents[slot]!;
    const behavior = resolveOfficeBehavior(intent, agent.presentationBehavior, now);
    agent.presentationBehavior = {
      ...behavior.memory,
      action: behavior.action,
      overlay: behavior.overlay,
      priority: behavior.priority,
      fallbackUsed: behavior.fallbackUsed,
    };
    return behavior;
  });
  const presence = shown.map(({ actor }, index) => {
    if (!actor) return null;
    const projected = activity[index]?.presence;
    // A live task can supersede a stale idle provider phase. Its character
    // must not take an idle break while the same projection shows work.
    if (projected === "thinking" || projected === "working" || projected === "blocked") return "working";
    if (actor.availabilityUnconfirmed || actor.departing) return "waiting";
    return deskPresence(actor.status, actor.idleSince, now);
  });
  const breakKind = shown.map(({ actor }, index) => {
    if (!actor || actor.meetingTurn || presence[index] !== "break") return "desk";
    const stage = environment.id === "happymachines.office" ? visualBreakStage(actor.idleSince!, now) : 0;
    if (stage === 1) return "desk";
    return (index < minimumDesks) === (stage === 0) ? "coffee" : "lounge";
  });
  const loungeSpots = assignLoungeSpots(breakKind.map(kind => kind === "lounge"), environment);
  const availableCoffee = [...environment.coffee?.breakSpots ?? []];
  const coffeeSpots = breakKind.map((kind, index) => kind === "coffee"
    ? environment.id === "happymachines.office" ? availableCoffee.shift() : environment.coffee?.breakSpots[index]
    : undefined);
  const semanticDestinations = new Map<number, { point: { x: number; z: number }; slot: number }>();
  const reservedWorkstations = new Set(shown.flatMap(({ actor, slot }) => actor
    ? environment.desks.find(desk => desk.slot === slot)?.id ?? [] : []));
  const semanticOccupancy = new Map<object, number>();
  for (const [index, { slot, actor }] of shown.entries()) {
    const intent = activity[index];
    const behavior = behaviors[index];
    const target = intent?.workstationNotice === "research" ?
      { action: "read" as const, kind: "research-desk" as const } :
      intent?.workstationNotice === "checks" || intent?.workstationNotice === "review" ?
        { action: "review" as const, kind: "review-station" as const } : null;
    if (!actor || !target || !behavior || now - (behavior.memory.enteredAt ?? now) < 1_500) continue;
    const source = environment.desks.find(desk => desk.slot === slot);
    if (!source) continue;
    const destination = campusWorkstationDestination(source.id, target.action, target.kind, reservedWorkstations, environment);
    if (!destination) continue;
    const inUse = semanticOccupancy.get(destination.affordance) ?? 0;
    if (inUse >= destination.affordance.capacity) continue;
    const targetProjection = shown.find(item => item.slot === destination.workstation.slot && !item.actor);
    if (!targetProjection) continue;
    semanticDestinations.set(slot, { point: targetProjection.destination, slot: destination.workstation.slot });
    reservedWorkstations.add(destination.workstation.id);
    semanticOccupancy.set(destination.affordance, inUse + 1);
  }
  const handoffAllowed = options.reducedMotion === false && options.sceneVisible === true;
  const handoffDestinations = new Map<number, {
    id: string; partnerSlot: number; point: { x: number; z: number }; route: { x: number; z: number }[]; expiresAt: number;
  }>();
  const reservedHandoffEndpoints = new Set<string>();
  const movingActorReservations = (excludedSlots: ReadonlySet<number>): NavigationReservation[] =>
    scene.agents.flatMap((other, otherSlot) => {
      if (excludedSlots.has(otherSlot) || other.state !== "walking" && other.state !== "returning" ||
          Math.abs(other.x) >= environment.room.halfWidth ||
          other.z <= environment.room.back || other.z >= environment.room.front) return [];
      const reservations: NavigationReservation[] = [{ point: { x: other.x, z: other.z }, radius: 0.18 }];
      if (Math.abs(other.target.x) < environment.room.halfWidth &&
          other.target.z > environment.room.back && other.target.z < environment.room.front &&
          Math.hypot(other.target.x - other.x, other.target.z - other.z) > 0.2) {
        reservations.push({ point: other.target, radius: 0.18 });
      }
      return reservations;
    });
  if (handoffAllowed) {
    const candidates = shown.filter(workstation => workstation.confirmedHandoff)
      .sort((left, right) => left.confirmedHandoff!.id < right.confirmedHandoff!.id ? -1 :
        left.confirmedHandoff!.id > right.confirmedHandoff!.id ? 1 : left.slot - right.slot);
    for (const source of candidates) {
      const handoff = source.confirmedHandoff!;
      if (source.slot >= handoff.partnerSlot || handoff.occurredAt > now ||
          now - handoff.occurredAt >= LIVE_HANDOFF_PRESENTATION_MS || !source.actor) continue;
      const partner = shown.find(workstation => workstation.slot === handoff.partnerSlot);
      if (!partner?.actor || partner.confirmedHandoff?.id !== handoff.id ||
          partner.confirmedHandoff.partnerSlot !== source.slot ||
          partner.confirmedHandoff.occurredAt !== handoff.occurredAt ||
          breakKind[shown.indexOf(source)] !== "desk" || breakKind[shown.indexOf(partner)] !== "desk") continue;
      const participantSlots = new Set([source.slot, partner.slot]);
      const sourcePosition = occupied[source.slot] &&
        Math.abs(scene.agents[source.slot]!.x) < environment.room.halfWidth &&
        scene.agents[source.slot]!.z > environment.room.back &&
        scene.agents[source.slot]!.z < environment.room.front
        ? { x: scene.agents[source.slot]!.x, z: scene.agents[source.slot]!.z } : source.destination;
      const partnerPosition = occupied[partner.slot] &&
        Math.abs(scene.agents[partner.slot]!.x) < environment.room.halfWidth &&
        scene.agents[partner.slot]!.z > environment.room.back &&
        scene.agents[partner.slot]!.z < environment.room.front
        ? { x: scene.agents[partner.slot]!.x, z: scene.agents[partner.slot]!.z } : partner.destination;
      const blockedPoints = scene.activeAgentSlots.flatMap(slot => {
        if (participantSlots.has(slot) || !occupied[slot]) return [];
        const agent = scene.agents[slot]!;
        return [
          ...(Math.abs(agent.x) < environment.room.halfWidth &&
            agent.z > environment.room.back && agent.z < environment.room.front ? [{ x: agent.x, z: agent.z }] : []),
          ...(Math.abs(agent.target.x) < environment.room.halfWidth &&
            agent.target.z > environment.room.back && agent.target.z < environment.room.front ? [agent.target] : []),
        ];
      });
      const destination = campusHandoffDestination([sourcePosition, partnerPosition], reservedHandoffEndpoints,
        environment, movingActorReservations(participantSlots), blockedPoints);
      if (!destination) continue;
      reservedHandoffEndpoints.add(destination.affordance.id);
      for (let index = 0; index < 2; index++) {
        const slot = index === 0 ? source.slot : partner.slot;
        const workstation = index === 0 ? source : partner;
        handoffDestinations.set(slot, {
          id: handoff.id,
          partnerSlot: index === 0 ? partner.slot : source.slot,
          point: destination.points[index]!,
          route: destination.routes[index]!,
          expiresAt: handoff.occurredAt + LIVE_HANDOFF_PRESENTATION_MS,
        });
        if (!workstation.actor) handoffDestinations.delete(slot);
      }
    }
  }
  const activeSemanticDestinations = new Map<number, number>();
  const representedSlots = new Set<number>();
  shown.forEach(({ slot, actor, destination: deskDestination }, workstationIndex) => {
    representedSlots.add(slot);
    const agent = scene.agents[slot]!;
    if (!actor) {
      occupied[slot] = false;
      agent.x = agent.z = 100;
      agent.target = { x: 100, z: 100 };
      agent.route = [];
      agent.taskId = undefined;
      agent.activity = undefined;
      delete agent.presentationBehavior;
      delete agent.presentationHandoff;
      agent.state = "idle";
      agent.deskIdle = false;
      return;
    }
    const behavior = behaviors[workstationIndex];
    const projectedPresence = activity[workstationIndex]?.presence;
    const intent = activity[workstationIndex];
    agent.activity = behavior && intent ? officeSceneActivity(intent, behavior, !!actor.meetingTurn) : undefined;
    const busy = !!actor.meetingTurn || projectedPresence === "thinking" || projectedPresence === "working" || projectedPresence === "blocked";
    const semanticDestination = semanticDestinations.get(slot);
    const handoffDestination = handoffDestinations.get(slot);
    const deskId = environment.desks.find(desk => desk.slot === slot)?.id;
    const zone = actor.departing ? environment.campus?.zones.find(item => !!deskId && item.workstationIds.includes(deskId)) : undefined;
    const connector = zone && environment.campus?.connectors.find(item =>
      item.fromZoneId === zone.id || item.toZoneId === zone.id);
    const departureDestination = connector && (connector.fromZoneId === zone?.id ? connector.from : connector.to);
    const defaultDestination = departureDestination ?? (breakKind[workstationIndex] === "coffee" ? coffeeSpots[workstationIndex] :
      breakKind[workstationIndex] === "lounge" ? loungeSpots[workstationIndex] : null) ??
      semanticDestination?.point ?? deskDestination;
    const destination = handoffDestination?.point ?? defaultDestination;
    if (!destination) {
      // A room pack may be incomplete at runtime despite passing validation
      // earlier (for example, after a hot reload). Keep the last safe visual
      // position and continue projecting the real task state. World placement
      // must never interrupt provider execution or the harness UI.
      occupied[slot] = true;
      agent.route = [];
      agent.target = { x: agent.x, z: agent.z };
      delete agent.presentationHandoff;
      agent.deskIdle = presence[workstationIndex] === "waiting";
      agent.taskId = busy ? slot + 1 : undefined;
      return;
    }
    if (!occupied[slot]) {
      agent.x = defaultDestination?.x ?? destination.x;
      agent.z = defaultDestination?.z ?? destination.z;
    }
    occupied[slot] = true;
    agent.deskIdle = presence[workstationIndex] === "waiting";
    const wasOnHandoffRoute = !!agent.presentationHandoff;
    if (handoffDestination) {
      if (agent.presentationHandoff?.id !== handoffDestination.id ||
          agent.target.x !== destination.x || agent.target.z !== destination.z) {
        agent.route = handoffDestination.route.map(point => ({ ...point }));
      }
      agent.target = { ...destination };
      agent.presentationHandoff = {
        id: handoffDestination.id, partnerSlot: handoffDestination.partnerSlot,
        expiresAt: handoffDestination.expiresAt,
      };
    } else if (wasOnHandoffRoute && (options.reducedMotion === true || options.sceneVisible === false)) {
      agent.x = destination.x;
      agent.z = destination.z;
      agent.route = [];
      agent.target = { ...destination };
      delete agent.presentationHandoff;
    } else if (agent.target.x !== destination.x || agent.target.z !== destination.z) {
      delete agent.presentationHandoff;
      // Characters already in motion briefly reserve their current position
      // and destination. These reservations only affect visual movement.
      const route = routeThroughEnvironment(agent, destination, environment, movingActorReservations(new Set([slot])));
      if (route === null) {
        // The world is a representation of work, never a prerequisite for it.
        agent.route = [];
        agent.target = { x: agent.x, z: agent.z };
      } else {
        agent.route = route;
        agent.target = { ...destination };
        if (semanticDestination) activeSemanticDestinations.set(slot, semanticDestination.slot);
      }
    } else {
      agent.target = { ...destination };
      delete agent.presentationHandoff;
      if (semanticDestination) activeSemanticDestinations.set(slot, semanticDestination.slot);
    }
    agent.taskId = busy ? slot + 1 : undefined;
  });
  for (let slot = 0; slot < scene.agents.length; slot++) {
    if (representedSlots.has(slot)) continue;
    occupied[slot] = false;
    const agent = scene.agents[slot]!;
    agent.x = agent.z = 100;
    agent.target = { x: 100, z: 100 };
    agent.route = [];
    agent.taskId = undefined;
    agent.activity = undefined;
    delete agent.presentationBehavior;
    agent.state = "idle";
    agent.deskIdle = false;
  }
  occupied.length = scene.agents.length;
  const stationActivity = new Map(shown.map(({ slot }, index) => [slot, activity[index] ?? null]));
  for (const [sourceSlot, destinationSlot] of activeSemanticDestinations) {
    const sourceIndex = shown.findIndex(workstation => workstation.slot === sourceSlot);
    stationActivity.set(sourceSlot, null);
    stationActivity.set(destinationSlot, sourceIndex < 0 ? null : activity[sourceIndex] ?? null);
  }
  return stationActivity;
}

/** Advance only the visual position of live-office characters. */
export function moveLiveWorldAgents(scene: LiveWorldSceneState, delta: number, excludedSlot?: number): void {
  for (const id of scene.activeAgentSlots ?? []) {
    if (id === excludedSlot) continue;
    const agent = scene.agents[id];
    if (!agent) continue;
    const waypoint = agent.route[0] ?? agent.target;
    const dx = waypoint.x - agent.x;
    const dz = waypoint.z - agent.z;
    const distance = Math.hypot(dx, dz);
    const busy = agent.taskId !== undefined;
    if (distance > 0.02) {
      const step = Math.min(distance, 2.05 * delta);
      agent.x += dx / distance * step;
      agent.z += dz / distance * step;
      agent.state = busy ? "walking" : "returning";
    } else {
      agent.x = waypoint.x;
      agent.z = waypoint.z;
      if (agent.route.length) agent.route.shift();
      agent.state = agent.route.length || Math.hypot(agent.target.x - agent.x, agent.target.z - agent.z) > 0.02 ?
        busy ? "walking" : "returning" : busy ? "working" : "idle";
    }
  }
}
