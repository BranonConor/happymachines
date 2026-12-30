import type { Point } from "./geometry";
import { DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, environmentFloorObstacleBounds, rearShellSolidBounds, workstationApproachPoint, type EnvironmentCampusAction, type EnvironmentCampusAffordance, type EnvironmentCampusAffordanceKind, type EnvironmentFloorBounds, type WorkstationDefinition, type WorkstationDecorationKind, type WorkstationPlacementDefinition, type WorldEnvironmentDefinition } from "./environment-content";

export function assignLoungeSpots(idle: readonly boolean[], environment: WorldEnvironmentDefinition,
  reserved: readonly Point[] = []): (Point | null)[] {
  const lounge = environment.lounge;
  if (!lounge) return idle.map(() => null);
  const available = lounge.seatGroups.map(group => group.seats.filter(seat =>
    !reserved.some(point => point.x === seat.x && point.z === seat.z)));
  return idle.map((isIdle, index) => {
    if (!isIdle) return null;
    const preferredGroup = index % lounge.seatGroups.length;
    let groupIndex = -1;
    for (let offset = 0; offset < lounge.seatGroups.length; offset++) {
      const candidate = (preferredGroup + offset) % lounge.seatGroups.length;
      if (available[candidate].length) {
        groupIndex = candidate;
        break;
      }
    }
    // A room may have fewer seats than coworkers. Callers keep overflow at
    // their own workstations rather than inventing an occupied lounge seat.
    if (groupIndex < 0) return null;
    const spot = available[groupIndex].shift();
    if (!spot) throw new RangeError(`No lounge spot for idle worker ${index}`);
    return spot;
  });
}

export function isLoungeSeat(point: Point, environment: WorldEnvironmentDefinition): boolean {
  const lounge = environment.lounge;
  return !!lounge?.seatGroups.some(group => group.seats.some(seat => seat.x === point.x && seat.z === point.z));
}

export type DeskProp = WorkstationDecorationKind;

export function deskPropsFor(index: number,
  workstation: WorkstationDefinition): readonly [DeskProp, DeskProp] {
  const choices = workstation.decorationKinds;
  if (choices.length < 2) throw new RangeError(`Workstation ${workstation.id} needs at least two decoration kinds.`);
  const seed = (Math.imul(index + 19, 0x9e3779b1) ^ Math.imul(index + 7, 0x85ebca6b)) >>> 0;
  const first = seed % choices.length;
  const second = (first + 1 + ((seed >>> 8) % (choices.length - 1))) % choices.length;
  return [choices[first], choices[second]];
}

export function liveDeskCount(workers: number, environment: WorldEnvironmentDefinition): number {
  const maximum = environment.desks.length;
  const minimumVisible = Math.min(maximum, environment.defaultDeskCount + 4);
  return Math.min(maximum, Math.max(minimumVisible, Math.floor(workers)));
}

// Cross between desk sections through the open aisle, not through a divider.
export function routeAroundDividers(from: Point, to: Point, environment: WorldEnvironmentDefinition): Point[] {
  const divider = environment.divider;
  if (!divider) return [];
  const section = (x: number) => x < -divider.x ? -1 : x > divider.x ? 1 : 0;
  if (section(from.x) === section(to.x)) return [];
  return [
    { x: from.x, z: divider.aisleZ },
    { x: to.x, z: divider.aisleZ },
  ];
}

type WalkableRect = EnvironmentFloorBounds;

export type NavigationReservation = { point: Point; radius: number };

function withinWalkableGround(point: Point, environment: WorldEnvironmentDefinition,
  roomInset: number, extensionInset: number): boolean {
  const { room } = environment;
  return Math.abs(point.x) <= room.halfWidth - roomInset &&
    point.z >= room.back + roomInset && point.z <= room.front - roomInset ||
    !!environment.rearTransitions?.some(({ ground }) =>
      point.x >= ground.minX + extensionInset && point.x <= ground.maxX - extensionInset &&
      point.z >= ground.minZ + extensionInset && point.z <= room.back + roomInset);
}

function segmentEntersRect(from: Point, to: Point, rect: WalkableRect): boolean {
  if (Math.max(from.x, to.x) <= rect.minX || Math.min(from.x, to.x) >= rect.maxX ||
      Math.max(from.z, to.z) <= rect.minZ || Math.min(from.z, to.z) >= rect.maxZ) return false;
  let enter = 0;
  let leave = 1;
  const axes = [
    { start: from.x, delta: to.x - from.x, min: rect.minX, max: rect.maxX },
    { start: from.z, delta: to.z - from.z, min: rect.minZ, max: rect.maxZ },
  ];
  for (const axis of axes) {
    if (Math.abs(axis.delta) < 1e-8) {
      if (axis.start <= axis.min || axis.start >= axis.max) return false;
      continue;
    }
    const first = (axis.min - axis.start) / axis.delta;
    const second = (axis.max - axis.start) / axis.delta;
    enter = Math.max(enter, Math.min(first, second));
    leave = Math.min(leave, Math.max(first, second));
    if (leave - enter <= 1e-7) return false;
  }
  const middle = (enter + leave) / 2;
  if (middle < 0 || middle > 1) return false;
  const x = from.x + (to.x - from.x) * middle;
  const z = from.z + (to.z - from.z) * middle;
  return x > rect.minX && x < rect.maxX && z > rect.minZ && z < rect.maxZ;
}

/**
 * Find a short, deterministic walk around authored workstation footprints.
 * This is presentation-only navigation: it never reserves a desk or affects
 * the agent's task. Points on obstacle edges are allowed; the small clearance
 * keeps the character from visually clipping through furniture.
 */
function routeAroundObstacles(from: Point, to: Point, environment: WorldEnvironmentDefinition,
  reservations: readonly NavigationReservation[]): Point[] | null {
  const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
  const inset = environment.navigation?.waypointInset ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.waypointInset;
  const transitions = environment.rearTransitions;
  const shellSolids = rearShellSolidBounds(environment);
  if ([from, to].some(point => shellSolids.some(rect =>
    point.x > rect.minX - clearance && point.x < rect.maxX + clearance &&
    point.z > rect.minZ - clearance && point.z < rect.maxZ + clearance))) return null;
  const inside = (point: Point) => withinWalkableGround(point, environment, 0, clearance);
  if (transitions?.length && (!inside(from) || !inside(to))) return null;
  const bounds: WalkableRect[] = [
    ...environmentFloorObstacleBounds(environment),
    ...reservations.map(({ point, radius }) => ({
      minX: point.x - radius, maxX: point.x + radius,
      minZ: point.z - radius, maxZ: point.z + radius,
    })),
  ].map(rect => ({
    minX: rect.minX - clearance, maxX: rect.maxX + clearance,
    minZ: rect.minZ - clearance, maxZ: rect.maxZ + clearance,
  }));
  const blockers = bounds.filter(rect =>
    !(from.x > rect.minX && from.x < rect.maxX && from.z > rect.minZ && from.z < rect.maxZ) &&
    !(to.x > rect.minX && to.x < rect.maxX && to.z > rect.minZ && to.z < rect.maxZ));
  const clear = (a: Point, b: Point) => {
    if (transitions?.length) {
      if (!inside(a) || !inside(b)) return false;
      if ((a.z < environment.room.back || b.z < environment.room.back) &&
          !transitions.some(({ ground }) => a.x >= ground.minX + clearance && a.x <= ground.maxX - clearance &&
            b.x >= ground.minX + clearance && b.x <= ground.maxX - clearance &&
            Math.min(a.z, b.z) >= ground.minZ + clearance)) return false;
    }
    return blockers.every(rect => !segmentEntersRect(a, b, rect));
  };
  const orthogonalSegment = (a: Point, b: Point): Point[] | null => {
    if (Math.abs(a.x - b.x) < 1e-8 || Math.abs(a.z - b.z) < 1e-8) return clear(a, b) ? [] : null;
    for (const bend of [{ x: b.x, z: a.z }, { x: a.x, z: b.z }]) {
      if (clear(a, bend) && clear(bend, b)) return [bend];
    }
    return null;
  };
  const direct = orthogonalSegment(from, to);
  if (direct) return direct;

  const corners = blockers.flatMap(rect => [
    { x: rect.minX - inset, z: rect.minZ - inset },
    { x: rect.maxX + inset, z: rect.minZ - inset },
    { x: rect.maxX + inset, z: rect.maxZ + inset },
    { x: rect.minX - inset, z: rect.maxZ + inset },
  ]).filter(point => (transitions?.length ? inside(point) : Math.abs(point.x) < environment.room.halfWidth &&
    point.z > environment.room.back && point.z < environment.room.front) &&
    blockers.every(rect => !(point.x > rect.minX && point.x < rect.maxX && point.z > rect.minZ && point.z < rect.maxZ)));
  const points = [from, to, ...corners];
  const distances = points.map(() => Number.POSITIVE_INFINITY);
  const previous = points.map(() => -1);
  const visited = points.map(() => false);
  distances[0] = 0;

  // Manhattan distance is a consistent lower bound for these orthogonal edges.
  for (let step = 0; step < points.length; step++) {
    let current = -1;
    for (let index = 0; index < points.length; index++) {
      if (visited[index]) continue;
      const estimate = distances[index] + Math.abs(points[index].x - to.x) + Math.abs(points[index].z - to.z);
      const currentEstimate = current < 0 ? Number.POSITIVE_INFINITY :
        distances[current] + Math.abs(points[current].x - to.x) + Math.abs(points[current].z - to.z);
      if (current < 0 || estimate < currentEstimate) current = index;
    }
    if (current < 0 || !Number.isFinite(distances[current])) break;
    if (current === 1) break;
    visited[current] = true;
    for (let next = 0; next < points.length; next++) {
      if (visited[next] || next === current || !orthogonalSegment(points[current], points[next])) continue;
      const distance = distances[current] + Math.abs(points[next].x - points[current].x) + Math.abs(points[next].z - points[current].z);
      if (distance < distances[next]) {
        distances[next] = distance;
        previous[next] = current;
      }
    }
  }
  // An empty route means the direct segment is clear. `null` means there is
  // no safe route through the authored room geometry; callers must not turn
  // that into a direct walk through furniture.
  if (previous[1] < 0) return null;
  const route: Point[] = [];
  for (let current = 1; current > 0; current = previous[current]) route.push(points[current]);
  route.reverse();
  const axisRoute: Point[] = [];
  let start = from;
  for (const waypoint of route) {
    const bends = orthogonalSegment(start, waypoint);
    if (!bends) return null;
    axisRoute.push(...bends, waypoint);
    start = waypoint;
  }
  axisRoute.pop(); // The destination is already stored as the agent's target.
  return axisRoute;
}

/** Route between destinations through the open aisle, then around authored floor footprints. */
export function routeThroughEnvironment(from: Point, to: Point,
  environment: WorldEnvironmentDefinition, reservations: readonly NavigationReservation[] = []): Point[] | null {
  const dividerRoute = routeAroundDividers(from, to, environment);
  const waypoints = [...dividerRoute, to];
  const route: Point[] = [];
  let start = from;
  for (const waypoint of waypoints) {
    const segment = routeAroundObstacles(start, waypoint, environment, reservations);
    if (segment === null) return null;
    route.push(...segment);
    if (waypoint !== to) route.push(waypoint);
    start = waypoint;
  }
  return route;
}

export function campusWorkstationDestination(sourceId: string, action: EnvironmentCampusAction,
  affordanceKind: EnvironmentCampusAffordanceKind, reservedWorkstationIds: ReadonlySet<string>,
  environment: WorldEnvironmentDefinition): { workstation: WorkstationPlacementDefinition; affordance: EnvironmentCampusAffordance } | null {
  const campus = environment.campus;
  const source = environment.desks.find(desk => desk.id === sourceId);
  if (!campus || !source) return null;
  const start = workstationApproachPoint(source);
  let destination: { workstation: WorkstationPlacementDefinition; affordance: EnvironmentCampusAffordance } | null = null;
  let shortestRoute = Number.POSITIVE_INFINITY;
  for (const zone of campus.zones) for (const affordance of zone.affordances) {
    if (affordance.kind !== affordanceKind || !affordance.supportedActions.includes(action) ||
        affordance.capacity < 1) continue;
    for (const workstationId of affordance.workstationIds) {
      if (workstationId === sourceId || reservedWorkstationIds.has(workstationId)) continue;
      const workstation = environment.desks.find(desk => desk.id === workstationId);
      if (!workstation) continue;
      const end = workstationApproachPoint(workstation);
      const route = routeThroughEnvironment(start, end, environment);
      if (route === null) continue;
      const points = [start, ...route, end];
      const distance = points.slice(1).reduce((total, point, index) =>
        total + Math.abs(point.x - points[index]!.x) + Math.abs(point.z - points[index]!.z), 0);
      if (distance < shortestRoute) {
        destination = { workstation, affordance };
        shortestRoute = distance;
      }
    }
  }
  return destination;
}

export type CampusHandoffDestination = {
  affordance: EnvironmentCampusAffordance;
  points: readonly [Point, Point];
  routes: readonly [Point[], Point[]];
};

function handoffStagingPoints(affordance: EnvironmentCampusAffordance): readonly [Point, Point] {
  return [
    { x: affordance.approach.x - 0.48, z: affordance.approach.z },
    { x: affordance.approach.x + 0.48, z: affordance.approach.z },
  ];
}

function presentationPointIsClear(point: Point, environment: WorldEnvironmentDefinition,
  blockedPoints: readonly Point[]): boolean {
  const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
  if (!withinWalkableGround(point, environment, clearance, clearance)) return false;
  if (environmentFloorObstacleBounds(environment).some(rect =>
    point.x > rect.minX - clearance && point.x < rect.maxX + clearance &&
    point.z > rect.minZ - clearance && point.z < rect.maxZ + clearance)) return false;
  return !blockedPoints.some(blocked => Math.hypot(point.x - blocked.x, point.z - blocked.z) < 0.62);
}

/** Reserve one authored two-person endpoint and safe routes for a confirmed, presentation-only handoff. */
export function campusHandoffDestination(sources: readonly [Point, Point],
  reservedEndpointIds: ReadonlySet<string>, environment: WorldEnvironmentDefinition,
  reservations: readonly NavigationReservation[] = [], blockedPoints: readonly Point[] = []): CampusHandoffDestination | null {
  const campus = environment.campus;
  if (!campus) return null;
  const leftIndex = sources[0].x <= sources[1].x ? 0 : 1;
  const rightIndex = 1 - leftIndex;
  let destination: CampusHandoffDestination | null = null;
  let shortestRoute = Number.POSITIVE_INFINITY;
  for (const zone of campus.zones) for (const affordance of zone.affordances) {
    if (affordance.kind !== "handoff-point" || !affordance.supportedActions.includes("handoff") ||
        affordance.capacity < 2 || reservedEndpointIds.has(affordance.id)) continue;
    const [leftPoint, rightPoint] = handoffStagingPoints(affordance);
    if (!presentationPointIsClear(leftPoint, environment, blockedPoints) ||
        !presentationPointIsClear(rightPoint, environment, blockedPoints)) continue;
    const leftRoute = routeThroughEnvironment(sources[leftIndex]!, leftPoint, environment, [
      ...reservations, { point: rightPoint, radius: 0.3 },
    ]);
    if (leftRoute === null) continue;
    const leftPathReservations: NavigationReservation[] = [
      ...reservations,
      ...[sources[leftIndex]!, ...leftRoute, leftPoint].map(point => ({ point, radius: 0.16 })),
      { point: rightPoint, radius: 0.3 },
    ];
    const rightRoute = routeThroughEnvironment(sources[rightIndex]!, rightPoint, environment, leftPathReservations);
    if (rightRoute === null) continue;
    const routes: [Point[], Point[]] = [[], []];
    routes[leftIndex] = leftRoute;
    routes[rightIndex] = rightRoute;
    const points: [Point, Point] = [leftPoint, rightPoint];
    points[leftIndex] = leftPoint;
    points[rightIndex] = rightPoint;
    const distance = routes.reduce((total, route, index) => {
      const start = sources[index]!;
      const path = [start, ...route, points[index]!];
      return total + path.slice(1).reduce((sum, point, pathIndex) =>
        sum + Math.abs(point.x - path[pathIndex]!.x) + Math.abs(point.z - path[pathIndex]!.z), 0);
    }, 0);
    if (distance < shortestRoute || distance === shortestRoute &&
        affordance.id < (destination?.affordance.id ?? "\uffff")) {
      destination = { affordance, points, routes };
      shortestRoute = distance;
    }
  }
  return destination;
}

/** Distinct, obstacle-free waiting points near the office transit node. */
export function visualCommuteQueuePoints(environment: WorldEnvironmentDefinition, count: number): Point[] {
  const clearance = environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
  const obstacles = environmentFloorObstacleBounds(environment);
  const node = { x: -environment.room.halfWidth + .15, z: environment.room.back + 1.9 };
  const candidates: Point[] = [];
  for (let x = -environment.room.halfWidth + .65; x <= -environment.room.halfWidth + 3; x += .65) {
    for (let z = environment.room.back + .65; z <= environment.room.front - .65; z += .65) {
      if (obstacles.some(rect => x > rect.minX - clearance && x < rect.maxX + clearance &&
        z > rect.minZ - clearance && z < rect.maxZ + clearance)) continue;
      candidates.push({ x, z });
    }
  }
  candidates.sort((a, b) => Math.hypot(a.x - node.x, a.z - node.z) - Math.hypot(b.x - node.x, b.z - node.z)
    || a.z - b.z || a.x - b.x);
  return candidates.slice(0, count);
}

/**
 * Return workstation IDs that are not mutually reachable through the authored
 * room. Checking every origin matters: a route that starts at the first desk
 * can exist even when a disconnected aisle leaves another pair stranded.
 * The same presentation-only planner is used by live character movement.
 */
export function unreachableWorkstationIds(environment: WorldEnvironmentDefinition): string[] {
  const unreachable = new Set<string>();
  for (const origin of environment.desks) {
    const start = workstationApproachPoint(origin);
    for (const destination of environment.desks) {
      if (origin.id === destination.id) continue;
      if (routeThroughEnvironment(start, workstationApproachPoint(destination), environment) === null) {
        unreachable.add(destination.id);
      }
    }
  }
  return [...unreachable];
}

export type UnreachablePresentationTarget = {
  path: string;
  label: string;
  fromWorkstations: string[];
};

/** Validate the authored break destinations that live characters also visit. */
export function unreachablePresentationTargets(environment: WorldEnvironmentDefinition): UnreachablePresentationTarget[] {
  const targets = [
    ...(environment.coffee?.breakSpots ?? []).map((point, index) => ({
      point, path: `coffee.breakSpots[${index}]`, label: `coffee break spot ${index + 1}`,
    })),
    ...(environment.lounge?.seatGroups ?? []).flatMap(group => group.seats.map((point, index) => ({
      point, path: `lounge.seatGroups[${group.id}].seats[${index}]`,
      label: `lounge seat ${group.id} ${index + 1}`,
    }))),
  ];
  return targets.flatMap(target => {
    const fromWorkstations = environment.desks.filter(desk =>
      routeThroughEnvironment(workstationApproachPoint(desk), target.point, environment) === null)
      .map(desk => desk.id);
    return fromWorkstations.length ? [{ ...target, fromWorkstations }] : [];
  });
}

export type EnvironmentNavigationIssue = { path: string; message: string };

/**
 * Apply the same movement reachability rules at every room-content boundary.
 * This is presentation validation only; it never gates harness execution.
 */
export function environmentNavigationIssues(environment: WorldEnvironmentDefinition): EnvironmentNavigationIssue[] {
  const unreachable = unreachableWorkstationIds(environment);
  const issues: EnvironmentNavigationIssue[] = unreachable.length ? [{
    path: `desks[${unreachable[0]}].approachPoint`,
    message: `Environment ${environment.id} has workstations without safe routes between every workstation pair: ${unreachable.join(", ")}.`,
  }] : [];
  const campus = environment.campus;
  if (campus) {
    const connected = new Map(campus.zones.map(zone => [zone.id, new Set<string>()]));
    campus.connectors.forEach((connector, index) => {
      const endpoints = [
        { point: connector.from, zoneId: connector.fromZoneId },
        { point: connector.to, zoneId: connector.toZoneId },
      ];
      const invalidEndpoint = environment.spatialLayout && endpoints.find(({ point, zoneId }) => {
        const zone = campus.zones.find(candidate => candidate.id === zoneId);
        const desk = environment.desks.find(candidate => candidate.id === zone?.workstationIds[0]);
        return !zone || !presentationPointIsClear(point, environment, []) ||
          !desk || routeThroughEnvironment(point, workstationApproachPoint(desk), environment) === null;
      });
      if (invalidEndpoint || routeThroughEnvironment(connector.from, connector.to, environment) === null) {
        issues.push({
          path: `campus.connectors[${index}]`,
          message: `Environment ${environment.id} campus connector "${connector.id}" has no safe route.`,
        });
        return;
      }
      connected.get(connector.fromZoneId)?.add(connector.toZoneId);
      connected.get(connector.toZoneId)?.add(connector.fromZoneId);
    });
    const start = campus.zones[0]?.id;
    const reached = new Set(start ? [start] : []);
    const queue = [...reached];
    for (let index = 0; index < queue.length; index++) {
      for (const neighbor of connected.get(queue[index]!) ?? []) {
        if (reached.has(neighbor)) continue;
        reached.add(neighbor);
        queue.push(neighbor);
      }
    }
    const disconnected = campus.zones.filter(zone => !reached.has(zone.id));
    if (disconnected.length) {
      issues.push({
        path: "campus.connectors",
        message: `Environment ${environment.id} campus zones are disconnected: ${disconnected.map(zone => zone.id).join(", ")}.`,
      });
    }
    for (const zone of campus.zones) for (const affordance of zone.affordances) {
      if (affordance.kind !== "handoff-point" || !affordance.supportedActions.includes("handoff")) continue;
      const points = handoffStagingPoints(affordance);
      const unreachableDesk = environment.desks.find(desk => points.some(point =>
        !presentationPointIsClear(point, environment, []) ||
        routeThroughEnvironment(workstationApproachPoint(desk), point, environment) === null));
      if (unreachableDesk) {
        issues.push({
          path: `campus.zones[${zone.id}].affordances[${affordance.id}]`,
          message: `Environment ${environment.id} handoff point "${affordance.id}" is not safely reachable from every workstation.`,
        });
      }
    }
  }
  for (const target of unreachablePresentationTargets(environment)) {
    issues.push({
      path: target.path,
      message: `Environment ${environment.id} ${target.label} cannot be reached from workstation${target.fromWorkstations.length === 1 ? "" : "s"} ${target.fromWorkstations.join(", ")}.`,
    });
  }
  return issues;
}
