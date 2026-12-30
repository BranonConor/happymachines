import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { environmentFloorObstacleBounds, geometryPlacementBounds, LIVE_OFFICE_ENVIRONMENT, loadEnvironmentDefinition, rearTransitionGroundBounds,
  validateEnvironmentDefinition, workstationApproachPoint, type WorldEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { environmentNavigationIssues, routeThroughEnvironment } from "../agent-inc/game/live-layout.js";
import { withGroundedTransitionMarkers } from "./fixtures/grounded-transition-markers.js";
import { characterDefinitionById, LIVE_COWORKER_CHARACTER, validateCharacterDefinition } from "../agent-inc/game/character-content.js";
import { validateAuthoredCharacterArt } from "../agent-inc/game/authored-character-art.js";
import { openCourtTrial } from "./fixtures/open-court-trial.js";

async function fixture(): Promise<WorldEnvironmentDefinition> {
  const content = JSON.parse(await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8"));
  const environment = loadEnvironmentDefinition(content);
  environment.wall.windowCenters = environment.wall.windowCenters.filter(x => x !== 6.4);
  environment.localLights = environment.localLights.filter(light => light.groundOwnerId !== "engineering-courtyard");
  environment.geometryPlacements = environment.geometryPlacements.filter(item =>
    item.groundOwnerId !== "engineering-courtyard" && item.id !== "engineering-common-workbench");
  environment.rearTransitions = [{
    id: "engineering-courtyard", ownerZoneId: "engineering-studio",
    opening: { minX: 5.7, maxX: 7.45 },
    ground: { minX: 5.4, maxX: 7.7, minZ: -9, maxZ: environment.room.back },
    groundColor: 0xb9ad91,
  }];
  return environment;
}

test("rear transition validates and routes through a split wall", async () => {
  const environment = await fixture();
  validateEnvironmentDefinition(environment);
  const ground = rearTransitionGroundBounds(environment, environment.rearTransitions![0]!);
  const existingFloorBack = -(environment.room.front - environment.room.back - environment.floor.planeInset) / 2;
  assert.ok(ground.minZ < existingFloorBack && ground.maxZ > existingFloorBack,
    "extension surface overlaps the existing floor plane");
  const solids = environmentFloorObstacleBounds(environment);
  assert.ok(solids.some(item => item.minX < 5 && item.maxX === 5.7 && item.minZ < environment.room.back));
  assert.ok(solids.some(item => item.minX === 7.45 && item.maxX > 8 && item.minZ < environment.room.back));
  const from = { x: 6, z: -5.7 }, to = { x: 6, z: -7.3 };
  assert.deepEqual(routeThroughEnvironment(from, to, environment), []);
  assert.equal(routeThroughEnvironment({ x: 0, z: -5.7 }, { x: 0, z: -7.3 }, environment), null);
  assert.equal(routeThroughEnvironment({ x: 3, z: -6.4 }, { x: 6.2, z: -7.3 }, environment), null,
    "a start inside solid shell must not make the solid traversable");
  const approach = { x: 4, z: -5.7 }, outside = { x: 6.2, z: -7.3 };
  const route = routeThroughEnvironment(approach, outside, environment);
  assert.ok(route);
  const points = [approach, ...route, outside];
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1]!, b = points[index]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .025));
    for (let step = 0; step <= steps; step++) {
      const x = a.x + (b.x - a.x) * step / steps, z = a.z + (b.z - a.z) * step / steps;
      if (Math.abs(z - environment.room.back) < .1) {
        assert.ok(x >= 5.7 + .18 && x <= 7.45 - .18, `crosses solid rear wall at ${x}, ${z}`);
      }
      if (z < environment.room.back) assert.ok(x >= 5.4 + .18 && x <= 7.7 - .18 && z >= -9 + .18);
    }
  }
  assert.deepEqual(environmentNavigationIssues(environment), []);
  for (const desk of environment.desks) {
    assert.ok(routeThroughEnvironment(workstationApproachPoint(desk), { x: 6.2, z: -7.3 }, environment),
      `transition route from ${desk.id}`);
  }
});

test("rear transition rejects invalid ownership, bounds and wall fixtures", async () => {
  const environment = await fixture();
  const invalid = structuredClone(environment);
  invalid.rearTransitions![0]!.ownerZoneId = "unknown";
  assert.throws(() => validateEnvironmentDefinition(invalid), /rear transition/i);
  const badBounds = structuredClone(environment);
  badBounds.rearTransitions![0]!.ground.maxX = 20;
  assert.throws(() => validateEnvironmentDefinition(badBounds), /rear transition/i);
  const overlap = structuredClone(environment);
  overlap.rearTransitions = [...overlap.rearTransitions!, { ...structuredClone(overlap.rearTransitions![0]!), id: "other" }];
  assert.throws(() => validateEnvironmentDefinition(overlap), /rear transition/i);
  const conflict = structuredClone(environment);
  conflict.wall.windowCenters = [...conflict.wall.windowCenters, 6.4];
  assert.throws(() => validateEnvironmentDefinition(conflict), /rear transition.*window/i);
  const seam = structuredClone(environment);
  seam.wall.structuralSeams = [...seam.wall.structuralSeams, 6];
  assert.throws(() => validateEnvironmentDefinition(seam), /rear transition.*detail/i);
  const bookcase = structuredClone(environment);
  bookcase.wall.bookcases = [...bookcase.wall.bookcases,
    { ...structuredClone(bookcase.wall.bookcases[0]!), id: "in-opening", position: [6.3, 1.13, -5.91] }];
  assert.throws(() => validateEnvironmentDefinition(bookcase), /rear transition.*detail/i);
  const narrow = structuredClone(environment);
  narrow.rearTransitions![0]!.opening.maxX = 5.8;
  assert.throws(() => validateEnvironmentDefinition(narrow), /rear transition/i);
  const incompatible = structuredClone(environment);
  incompatible.spatialLayout = { groundColor: 0, surfaces: [], walls: [] };
  assert.throws(() => validateEnvironmentDefinition(incompatible), /rear transition/i);
});

test("legacy office without transitions retains its routes and obstacles", () => {
  const office = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  const absent = structuredClone(office);
  delete absent.rearTransitions;
  validateEnvironmentDefinition(absent);
  assert.deepEqual(environmentFloorObstacleBounds(office), environmentFloorObstacleBounds(absent));
  const a = workstationApproachPoint(office.desks[0]!), b = workstationApproachPoint(office.desks[5]!);
  assert.deepEqual(routeThroughEnvironment(a, b, office), routeThroughEnvironment(a, b, absent));
});

test("exterior lights require a matching owned ground and preserve legacy light validation", async () => {
  const environment = await fixture();
  const light = { id: "courtyard-test-light", groundOwnerId: "engineering-courtyard",
    position: [6.2, 1, -8] as const, color: 0xffc885, intensity: 1, distance: 4, decay: 2, nightBoost: 2 };
  const withLight = { ...environment, localLights: [...environment.localLights, light] };
  assert.doesNotThrow(() => validateEnvironmentDefinition(withLight));
  assert.equal(loadEnvironmentDefinition(JSON.parse(JSON.stringify(withLight))).localLights.at(-1)?.groundOwnerId, light.groundOwnerId);
  for (const [x, z] of [[5.4, -9], [7.7, -6.4]] as const) {
    assert.doesNotThrow(() => validateEnvironmentDefinition({ ...environment, localLights: [
      { ...light, position: [x, 1, z] },
    ] }));
  }
  for (const invalid of [
    { ...light, groundOwnerId: "unknown" },
    { ...light, groundOwnerId: "" },
    { ...light, position: [5.39, 1, -8] as const },
    { ...light, position: [6.2, 1, -9.01] as const },
    { ...light, position: [6.2, 1, -6.3] as const },
    { ...light, position: [6.2, -1, -8] as const },
    { ...light, groundOwnerId: undefined },
  ]) assert.throws(() => validateEnvironmentDefinition({ ...environment, localLights: [invalid] }), /local point-light/i);
  const legacy = structuredClone(LIVE_OFFICE_ENVIRONMENT);
  assert.doesNotThrow(() => validateEnvironmentDefinition(legacy));
  assert.throws(() => validateEnvironmentDefinition({ ...legacy, localLights: [light] }), /local point-light/i);
});

test("the engineering courtyard is wider while remaining within its owner's corridor", async () => {
  const content = JSON.parse(await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8"));
  const environment = loadEnvironmentDefinition(content);
  const transition = environment.rearTransitions![0]!;
  const owner = environment.campus!.zones.find(zone => zone.id === transition.ownerZoneId)!;
  assert.ok(transition.ground.maxX - transition.ground.minX >= 4.5);
  assert.ok(transition.ground.minX >= owner.bounds.minX && transition.ground.maxX <= owner.bounds.maxX);
  for (const outside of [{ x: 4.2, z: -8 }, { x: 8.4, z: -8 }]) {
    assert.ok(routeThroughEnvironment({ x: 6.2, z: -5.7 }, outside, environment));
  }
  assert.deepEqual(environmentNavigationIssues(environment), []);
  const narrow = structuredClone(environment);
  narrow.rearTransitions![0]!.ground = { minX: 5.4, maxX: 7.7, minZ: -9, maxZ: environment.room.back };
  assert.deepEqual(environmentFloorObstacleBounds(environment), environmentFloorObstacleBounds(narrow));
  for (const connector of environment.campus!.connectors) {
    assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, environment),
      routeThroughEnvironment(connector.from, connector.to, narrow), connector.id);
  }
});

test("courtyard ground cannot extend into an adjacent owner's corridor", async () => {
  const environment = await fixture();
  const owner = environment.campus!.zones.find(zone => zone.id === "engineering-studio")!;
  const invalid = structuredClone(environment);
  invalid.rearTransitions![0]!.ground.minX = owner.bounds.minX - .01;
  assert.throws(() => validateEnvironmentDefinition(invalid), /rear transition/i);
  const invalidEast = structuredClone(environment);
  invalidEast.rearTransitions![0]!.ground.maxX = owner.bounds.maxX + .01;
  assert.throws(() => validateEnvironmentDefinition(invalidEast), /rear transition/i);
  const stacked = structuredClone(environment);
  const neighbor = stacked.campus!.zones.find(zone => zone.id === "executive-studio")!;
  neighbor.bounds = { minX: -3.4, maxX: 6, minZ: -5, maxZ: -2 };
  for (const affordance of neighbor.affordances) affordance.approach.z = -3;
  for (const connector of stacked.campus!.connectors) {
    if (connector.fromZoneId === neighbor.id) connector.from.z = -3;
    if (connector.toZoneId === neighbor.id) connector.to.z = -3;
  }
  assert.throws(() => validateEnvironmentDefinition(stacked), /rear transition/i);
});

test("composed ground and overhead pieces currently retain conservative collision", async () => {
  const environment = await fixture();
  const ground = { id: "ground-block", position: [1, 0, -4] as const,
    pieces: [{ offset: [0, .4, 0] as const, size: [1, .8, .4] as const, color: 0 }] };
  const elevated = { id: "raised-beam", position: [1, 0, -3] as const,
    pieces: [{ offset: [0, 3, 0] as const, size: [1, .2, .4] as const, color: 0 }] };
  environment.geometryPlacements = [...environment.geometryPlacements, ground, elevated];
  const obstacles = environmentFloorObstacleBounds(environment);
  for (const expected of [
    { minX: .5, maxX: 1.5, minZ: -4.2, maxZ: -3.8 },
    { minX: .5, maxX: 1.5, minZ: -3.2, maxZ: -2.8 },
  ]) assert.ok(obstacles.some(obstacle => JSON.stringify(obstacle) === JSON.stringify(expected)));
  const route = routeThroughEnvironment({ x: .3, z: -4.7 }, { x: 1.7, z: -3.3 }, environment);
  assert.ok(route === null || route.length > 0, "ground-level obstacle cannot be crossed directly");
});

test("separately grounded markers keep a route open without a headroom exemption", async () => {
  const source = await fixture();
  const environment = withGroundedTransitionMarkers(source);
  const from = { x: 6.3, z: -5.7 }, to = { x: 6.3, z: -4.8 };
  assert.deepEqual(routeThroughEnvironment(from, to, environment), []);
  const blockers = environmentFloorObstacleBounds(environment);
  for (const x of [5.25, 7.85]) {
    assert.ok(blockers.some(rect => x > rect.minX && x < rect.maxX && -5.25 > rect.minZ && -5.25 < rect.maxZ));
    const across = routeThroughEnvironment({ x, z: -5.7 }, { x, z: -4.8 }, environment);
    assert.ok(across === null || across.length > 0, `marker at ${x} must block the direct segment`);
  }
  assert.deepEqual(environmentNavigationIssues(environment), []);
  const joined = structuredClone(environment);
  const markers = joined.geometryPlacements.filter(item => item.id.startsWith("test-transition-marker-"));
  joined.geometryPlacements = [...joined.geometryPlacements.filter(item => !item.id.startsWith("test-transition-marker-")), {
    id: "joined-markers", position: [6.55, 0, -5.25], pieces: markers.flatMap(marker => marker.pieces.map(piece => ({
      ...piece, offset: [marker.position[0] - 6.55 + piece.offset[0], piece.offset[1], piece.offset[2]] as const,
    }))),
  }];
  const joinedRoute = routeThroughEnvironment(from, to, joined);
  assert.ok(joinedRoute === null || joinedRoute.length > 0, "joining pieces in one fixture closes the passage conservatively");
  assert.equal(source.geometryPlacements.some(item => item.id.startsWith("test-transition-marker-")), false);
});

test("existing character validation allows taller cutouts without changing conservative routes", async () => {
  const tall = structuredClone(LIVE_COWORKER_CHARACTER);
  tall.render.height = 10;
  tall.render.y = 5;
  assert.doesNotThrow(() => validateCharacterDefinition(tall));
  const art = structuredClone(characterDefinitionById("happymachines.studio-copper").spriteArt!);
  art.render.height = 10;
  art.render.y = 5;
  assert.doesNotThrow(() => validateAuthoredCharacterArt(art));
  const environment = withGroundedTransitionMarkers(await fixture());
  const from = { x: 6.3, z: -5.7 }, to = { x: 6.3, z: -4.8 };
  assert.deepEqual(routeThroughEnvironment(from, to, environment), []);
});

test("rotated multi-piece fixtures remain solid at and above character-height boundaries", async () => {
  const environment = await fixture();
  for (const bottom of [1.32, 1.33, 100]) {
    const placement = { id: "boundary-fixture", position: [1, 0, -4] as const, rotationDegrees: 90 as const,
      pieces: [
        { offset: [-1, bottom + .1, 0] as const, size: [.4, .2, .4] as const, color: 0 },
        { offset: [1, .5, 0] as const, size: [.4, 1, .4] as const, color: 0 },
      ] };
    environment.geometryPlacements = [placement];
    const bounds = geometryPlacementBounds(placement);
    assert.ok(bounds.minZ < -4.9 && bounds.maxZ > -3.1);
    assert.ok(environmentFloorObstacleBounds(environment).some(item =>
      item.minX === bounds.minX && item.maxX === bounds.maxX && item.minZ === bounds.minZ && item.maxZ === bounds.maxZ));
  }
});

test("exterior fixtures require an explicit existing ground owner and fit completely inside it", async () => {
  const environment = await fixture();
  const placement = { id: "courtyard-fixture", position: [6.5, 0, -8] as const,
    groundOwnerId: "engineering-courtyard",
    pieces: [{ offset: [0, .4, 0] as const, size: [.5, .8, .5] as const, color: 0 }] };
  environment.geometryPlacements = [...environment.geometryPlacements, placement];
  assert.doesNotThrow(() => validateEnvironmentDefinition(environment));
  const outside = structuredClone(environment);
  Object.assign(outside.geometryPlacements.at(-1)!, { position: [7.6, 0, -8] });
  assert.throws(() => validateEnvironmentDefinition(outside), /geometry|ground/i);
  const unknown = structuredClone(environment);
  Object.assign(unknown.geometryPlacements.at(-1)!, { groundOwnerId: "unknown" });
  assert.throws(() => validateEnvironmentDefinition(unknown), /geometry|ground/i);
  const missing = structuredClone(environment);
  delete (missing.geometryPlacements.at(-1)! as { groundOwnerId?: string }).groundOwnerId;
  assert.throws(() => validateEnvironmentDefinition(missing), /geometry/i);
  const straddle = structuredClone(environment);
  Object.assign(straddle.geometryPlacements.at(-1)!, { position: [6.5, 0, -6.4] });
  assert.throws(() => validateEnvironmentDefinition(straddle), /geometry|ground/i);
  const rotated = structuredClone(environment);
  Object.assign(rotated.geometryPlacements.at(-1)!, {
    position: [5.65, 0, -8], rotationDegrees: 90,
    pieces: [{ offset: [0, .4, 0], size: [.5, .8, 1], color: 0 }],
  });
  assert.throws(() => validateEnvironmentDefinition(rotated), /geometry|ground/i);
  const interactive = structuredClone(environment);
  Object.assign(interactive.geometryPlacements.at(-1)!, { interaction: {
    affordance: "inspect", title: "Test", description: "Test",
    hitArea: { offset: [0, 0, 0], size: [.5, .5] },
  } });
  assert.throws(() => validateEnvironmentDefinition(interactive), /geometry|ground/i);
  const obstacle = environmentFloorObstacleBounds(environment);
  assert.ok(obstacle.some(item => item.minX === 6.25 && item.maxX === 6.75 &&
    item.minZ === -8.25 && item.maxZ === -7.75));
});

test("open court composition trial maintains routes and authored obstacles", async () => {
  const content = JSON.parse(await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8"));
  const environment = openCourtTrial(loadEnvironmentDefinition(content));
  assert.deepEqual(environmentNavigationIssues(environment), []);
  for (const desk of environment.desks) assert.ok(
    routeThroughEnvironment(workstationApproachPoint(desk), { x: 6.3, z: -7.5 }, environment), desk.id);
  for (const x of [4.4, 8.2]) assert.ok(environmentFloorObstacleBounds(environment)
    .some(bounds => bounds.minX < x && bounds.maxX > x && bounds.minZ < -8.35 && bounds.maxZ > -8.35));
});
