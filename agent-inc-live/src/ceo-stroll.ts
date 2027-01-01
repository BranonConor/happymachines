import { routeThroughEnvironment } from "../../agent-inc/game/live-layout";
import { DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, environmentFloorObstacleBounds,
  type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import type { Point } from "../../agent-inc/game/geometry";
import type { SceneAgent } from "../../agent-inc/game/scene-state";

const HOME: Point = { x: 6.4, z: 5.25 };
const DESTINATIONS: readonly Point[] = [
  { x: 5.9, z: 1.6 },
  { x: 0, z: -3.6 },
  { x: -5.9, z: 1.2 },
  HOME,
];
const INITIAL_PAUSE = 5;
const CHECK_IN_PAUSE = 4;
const SPEED = 0.9;
const CLEARANCE = 0.3;

// These footprints follow the actual island geometry, rather than the legacy
// workstation metadata (which does not describe the island's buildings).
const ISLAND_OBSTACLES = [
  { id: "engineering", position: { x: -6.1, z: -3.1 }, size: [6.2, 5.3] },
  { id: "design", position: { x: 6.1, z: -1.7 }, size: [5.4, 4.4] },
  { id: "product", position: { x: 0, z: -6.05 }, size: [5.4, 3.4] },
  { id: "ceo-desk", position: { x: 6.4, z: 4.4 }, size: [2.2, 0.9] },
  ...[4.6, 8.2].flatMap(x => [3.4, 5.4].map(z => ({
    id: `pergola-${x}-${z}`, position: { x, z }, size: [0.14, 0.14] as const,
  }))),
  ...[
    [-9, 4.9], [-8.1, 5.3], [-7.1, 5.5], [-6, 5.2], [-5, 5.4],
    [-6.6, 3.2], [-5.4, 3.1], [-4.3, 3.2], [-3.1, 3.8],
    [2.4, 5.4], [3.4, 5.9], [4.6, 6.3], [5.9, 6.3], [7, 6.2], [8.2, 6],
    [3.5, 3.8], [4.5, 3.2], [7.6, 3], [8.8, 3.4],
    [-9, -.3], [-8.7, .8], [8.9, -.4], [8.7, 1], [-8.1, 4.2],
  ].map(([x, z], index) => ({ id: `vegetation-${index}`, position: { x: x!, z: z! }, size: [0.7, 0.7] as const })),
] satisfies WorldEnvironmentDefinition["navigationObstacles"];

/** Navigation is restricted to a rectangle wholly inside the island perimeter. */
export function livingCompanyStrollEnvironment(environment: WorldEnvironmentDefinition): WorldEnvironmentDefinition {
  return {
    ...environment,
    room: { ...environment.room, halfWidth: 9.5, back: -7.4, front: 7.4 },
    desks: [], plants: [], coffee: undefined, floorLamps: [], lounge: undefined,
    navigationObstacles: ISLAND_OBSTACLES, geometryPlacements: [], spritePlacements: [],
    characterPlacements: [], spatialLayout: undefined, rearTransitions: undefined, divider: undefined,
    navigation: { ...DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, ...environment.navigation, characterClearance: CLEARANCE },
  };
}

export function livingCompanyStrollRoute(from: Point, to: Point, environment: WorldEnvironmentDefinition): Point[] | null {
  const nav = livingCompanyStrollEnvironment(environment);
  const clear = (point: Point) => Math.abs(point.x) <= nav.room.halfWidth &&
    point.z >= nav.room.back && point.z <= nav.room.front &&
    environmentFloorObstacleBounds(nav).every(rect => point.x <= rect.minX - CLEARANCE ||
      point.x >= rect.maxX + CLEARANCE || point.z <= rect.minZ - CLEARANCE || point.z >= rect.maxZ + CLEARANCE);
  if (!clear(from) || !clear(to)) return null;
  const route = routeThroughEnvironment(from, to, nav);
  return route === null ? null : [...route, { ...to }];
}

export type CeoStroll = {
  identity: string;
  nextDestination: number;
  pause: number;
  route: Point[];
  started: boolean;
};

export function createCeoStroll(identity: string): CeoStroll {
  return { identity, nextDestination: 0, pause: INITIAL_PAUSE, route: [], started: false };
}

/** Returns true when idle presentation owns this actor's movement for this tick. */
export function advanceCeoStroll(stroll: CeoStroll, agent: SceneAgent, environment: WorldEnvironmentDefinition,
  delta: number, options: { idle: boolean; allowed: boolean }): boolean {
  if (!options.idle) {
    if (!stroll.started) return false;
    agent.route = [];
    agent.target = { x: agent.x, z: agent.z };
    agent.state = agent.taskId === undefined ? "idle" : "working";
    return true;
  }
  if (!options.allowed) {
    agent.route = [];
    agent.target = { x: agent.x, z: agent.z };
    agent.state = "idle";
    return true;
  }
  if (!stroll.started) {
    // Let normal task presentation return the actor home before starting a
    // fresh route; never invent a shortcut from a work or handoff position.
    if (Math.hypot(agent.x - HOME.x, agent.z - HOME.z) > .05) return false;
    stroll.started = true;
  }
  const elapsed = Math.max(0, Math.min(delta, .1));
  if (stroll.pause > 0) {
    stroll.pause = Math.max(0, stroll.pause - elapsed);
    agent.route = [];
    agent.target = { x: agent.x, z: agent.z };
    agent.state = "idle";
    return true;
  }
  if (!stroll.route.length) {
    const destination = DESTINATIONS[stroll.nextDestination]!;
    const route = livingCompanyStrollRoute(agent, destination, environment);
    if (!route) {
      stroll.pause = CHECK_IN_PAUSE;
      agent.route = [];
      agent.target = { x: agent.x, z: agent.z };
      agent.state = "idle";
      return true;
    }
    stroll.route = route;
  }
  const waypoint = stroll.route[0]!;
  const dx = waypoint.x - agent.x, dz = waypoint.z - agent.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= SPEED * elapsed) {
    agent.x = waypoint.x;
    agent.z = waypoint.z;
    stroll.route.shift();
    if (!stroll.route.length) {
      stroll.nextDestination = (stroll.nextDestination + 1) % DESTINATIONS.length;
      stroll.pause = CHECK_IN_PAUSE;
    }
  } else {
    agent.x += dx / distance * SPEED * elapsed;
    agent.z += dz / distance * SPEED * elapsed;
  }
  agent.route = stroll.route.slice(0, -1).map(point => ({ ...point }));
  agent.target = { ...(stroll.route.at(-1) ?? { x: agent.x, z: agent.z }) };
  agent.state = stroll.route.length ? "returning" : "idle";
  agent.deskIdle = false;
  return true;
}
