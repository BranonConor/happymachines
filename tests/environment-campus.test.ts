import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { geometryPlacementBounds, validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content.js";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry.js";
import { environmentNavigationIssues, routeThroughEnvironment, visualCommuteQueuePoints } from "../agent-inc/game/live-layout.js";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";
import { livingCampusDraft } from "./fixtures/living-campus-draft.js";

async function loadCampus() {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  return loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
}

test("campus shared content and non-engineering stations match the pre-pavilion baseline", async () => {
  const raw = JSON.parse(await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8"));
  const { desks, geometryPlacements, rearTransitions, ...shared } = raw;
  assert.deepEqual(rearTransitions, [{
    id: "engineering-courtyard", ownerZoneId: "engineering-studio",
    opening: { minX: 3.8, maxX: 8.8 },
    ground: { minX: 3.8, maxX: 8.8, minZ: -10.4, maxZ: -6.4 }, groundColor: 12168593,
  }]);
  assert.deepEqual(shared.wall.windowCenters, [-6.4, -2.05, 2.05]);
  assert.deepEqual(shared.wall.structuralSeams, [-5.2, -3.2, -.95, .95, 3.2]);
  assert.deepEqual(shared.wall.sconceCenters, [-4.2]);
  shared.wall.structuralSeams.push(5.2);
  shared.wall.sconceCenters.push(4.2);
  shared.wall.bookcases.push({ id: "office-bookcase-right", assetId: "bookcase", variant: 1,
    position: [8.3, 1.13, -5.91], size: [1.27, 2.12],
    frame: { offset: [0, -.01, -.17], padding: [.055, .06], depth: .3, color: 6377056 } });
  delete shared.localLights;
  shared.wall.windowCenters = [-6.4, -2.05, 2.05, 6.4];
  const plant = shared.plants.find((item: { id: string }) => item.id === "office-plant-window-right");
  assert.deepEqual(plant.position, { x: 8.5, z: -4.65 });
  plant.position = { x: 6.6, z: -5.36 };
  const non = desks.filter((desk: { slot: number }) => ![5, 7, 9, 11, 13, 15].includes(desk.slot));
  const originalIds = ["campus-research-corridor-wall", "campus-engineering-corridor-wall"];
  const original = geometryPlacements.filter((item: { id: string }) => originalIds.includes(item.id));
  assert.equal(createHash("sha256").update(JSON.stringify({ shared, non, geometryPlacements: original })).digest("hex"),
    "475f9a83f98d3480ac3974dc4daa564a19fc270bf59fb22474fe5e96522d784a");
  assert.deepEqual(desks.map((desk: { id: string; slot: number }) => [desk.id, desk.slot]),
    Array.from({ length: 16 }, (_, index) => [`office-desk-${String(index + 1).padStart(2, "0")}`, index]));
  assert.deepEqual(desks.filter((desk: { slot: number }) => [5, 7, 9, 11, 13, 15].includes(desk.slot))
    .map((desk: { slot: number; position: { x: number; z: number } }) => [desk.slot, desk.position]),
  [[5, { x: 4.65, z: -.8 }], [7, { x: 6.45, z: -1.35 }], [9, { x: 8.2, z: -.8 }],
    [11, { x: 4.65, z: 1.9 }], [13, { x: 6.45, z: 2.45 }], [15, { x: 8.2, z: 1.9 }]]);
  const campus = await loadCampus();
  const zone = campus.campus!.zones.find(item => item.id === "engineering-studio")!.bounds;
  for (const item of campus.geometryPlacements.filter(item => !originalIds.includes(item.id))) {
    const bounds = geometryPlacementBounds(item);
    const allowed = item.groundOwnerId ? campus.rearTransitions![0]!.ground :
      { minX: zone.minX, maxX: zone.maxX, minZ: campus.room.back, maxZ: zone.maxZ };
    assert.ok(bounds.minX >= allowed.minX && bounds.maxX <= allowed.maxX &&
      bounds.minZ >= allowed.minZ && bounds.maxZ <= allowed.maxZ, `${item.id} must stay within its engineering-owned space`);
  }
});

test("the engineering zone is separated from every outer room boundary", async () => {
  const campus = await loadCampus();
  const zone = campus.campus!.zones.find(item => item.id === "engineering-studio")!.bounds;
  const gaps = {
    west: zone.minX + campus.room.halfWidth,
    east: campus.room.halfWidth - zone.maxX,
    north: zone.minZ - campus.room.back,
    south: campus.room.front - zone.maxZ,
  };
  for (const [direction, expected] of Object.entries({ west: 12.85, east: .4, north: 5, south: 2.7 })) {
    assert.ok(Math.abs(gaps[direction as keyof typeof gaps] - expected) < 1e-9, `${direction} boundary gap`);
  }
  assert.equal(campus.spatialLayout, undefined, "the current campus uses the continuous legacy shell");
  assert.ok(campus.wall.sections.some(section => section.region === "full-width"),
    "the legacy rear wall crosses the whole room, outside the engineering zone");
});

test("campus draft maps all workstations to three connected functional zones", async () => {
  const campus = await loadCampus();
  const zones = campus.campus?.zones ?? [];
  assert.equal(zones.length, 3);
  assert.deepEqual([...new Set(zones.flatMap(zone => zone.workstationIds))].sort(),
    campus.desks.map(desk => desk.id).sort());
  assert.ok(zones.every(zone => zone.affordances.length && zone.departmentIds.length));
  const handoff = zones.flatMap(zone => zone.affordances).filter(item => item.kind === "handoff-point");
  assert.equal(handoff.length, 1);
  assert.equal(handoff[0]!.id, "executive-handoff-anchor");
  assert.equal(handoff[0]!.capacity, 2);
  assert.ok(handoff[0]!.supportedActions.includes("handoff"));
  assert.deepEqual(campus.spritePlacements.map(item => item.id),
    ["campus-research-reference-cabinet", "campus-engineering-review-cabinet", "campus-engineering-review-monitor"]);
  assert.deepEqual(campus.geometryPlacements.filter(item => item.id.startsWith("campus-")).map(item => item.id),
    ["campus-research-corridor-wall", "campus-engineering-corridor-wall"]);
  assert.equal(new Set(campus.loungeRugs.map(rug => JSON.stringify(rug.palette))).size, 3,
    "the three studios have distinct authored surfaces");
  const composition = (zoneId: string) => {
    const zone = zones.find(item => item.id === zoneId)!;
    const desks = campus.desks.filter(desk => zone.workstationIds.includes(desk.id));
    return [new Set(desks.map(desk => desk.position.x)).size, new Set(desks.map(desk => desk.position.z)).size];
  };
  assert.deepEqual(composition("research-design-studio"), [2, 3]);
  assert.deepEqual(composition("engineering-studio"), [3, 4]);
  assert.deepEqual(environmentNavigationIssues(campus), []);
  const queues = visualCommuteQueuePoints(campus, campus.desks.length);
  assert.equal(queues.length, campus.desks.length);
  const transit = { x: -campus.room.halfWidth + .15, z: campus.room.back + 1.9 };
  for (const desk of campus.desks) {
    assert.ok(routeThroughEnvironment(workstationApproachPoint(desk), queues[desk.slot]!, campus), desk.id);
    assert.ok(routeThroughEnvironment(queues[desk.slot]!, transit, campus), `transit from ${desk.id}`);
  }
});

test("no authored environment pack restores the removed handoff board or manager-update scene feature", async () => {
  const directory = new URL("../agent-inc/game/environments/", import.meta.url);
  const packNames = (await readdir(directory)).filter(name => name.endsWith(".json"));
  const packs = loadEnvironmentPacks(await Promise.all(packNames.map(async fileName => ({
    fileName,
    content: await readFile(new URL(fileName, directory), "utf8"),
  }))));
  assert.ok(packs.length > 0);
  for (const pack of packs) {
    const serialized = JSON.stringify(pack).toLowerCase();
    assert.ok(!serialized.includes("team-handoff-board"), `${pack.id} must not restore the removed board`);
    assert.ok(!serialized.includes("manager-update"), `${pack.id} must not restore a manager-update scene feature`);
  }
});

test("campus schema rejects overlapping workstation ownership and unknown departments", async () => {
  const source = await loadCampus();
  const duplicateDesk = structuredClone(source);
  Object.assign(duplicateDesk.campus!.zones[1], {
    workstationIds: [...duplicateDesk.campus!.zones[1]!.workstationIds, "office-desk-01"],
  });

  assert.throws(() => validateEnvironmentDefinition(duplicateDesk), /invalid or duplicate campus zone/i);

  const unknownDepartment = structuredClone(source);
  Object.assign(unknownDepartment.campus!.zones[0], { departmentIds: ["untrusted-role"] });
  assert.throws(() => validateEnvironmentDefinition(unknownDepartment), /invalid or duplicate campus zone/i);

  const singlePersonHandoff = structuredClone(source);
  const handoff = singlePersonHandoff.campus!.zones[0]!.affordances.find(item => item.kind === "handoff-point")!;
  Object.assign(handoff, { capacity: 1 });
  assert.throws(() => validateEnvironmentDefinition(singlePersonHandoff), /invalid or duplicate campus affordance/i);

  const invalidRug = structuredClone(source);
  Object.assign(invalidRug.loungeRugs[0]!, { palette: { field: 0xffffff } });
  assert.throws(() => validateEnvironmentDefinition(invalidRug), /lounge rug/i);
});

test("spatial campus connector endpoints cannot be inside furniture", () => {
  const campus = livingCampusDraft();
  const connector = campus.campus!.connectors[0]!;
  Object.assign(connector.from, campus.desks.find(desk => desk.id === "office-desk-01")!.position);
  assert.ok(environmentNavigationIssues(campus).some(issue =>
    issue.path === "campus.connectors[0]" && issue.message.includes("no safe route")));
});

test("isolated three-pavilion draft has bounded walkable architecture", () => {
  const draft = livingCampusDraft();
  validateEnvironmentDefinition(draft);
  assert.deepEqual(environmentNavigationIssues(draft), []);
  assert.equal(draft.spatialLayout?.surfaces.length, 12);
  assert.equal(draft.spatialLayout?.walls.length, 9);
  assert.equal(draft.spatialLayout?.overheads?.[0]?.id, "engineering-courtyard-lintel");
  assert.ok(draft.spatialLayout!.surfaces.some(surface => surface.id === "engineering-courtyard-apron"));
  assert.ok(draft.spatialLayout!.surfaces.some(surface => surface.id === "garden-planter-terrace"));
  const withoutNewPaving = structuredClone(draft);
  withoutNewPaving.spatialLayout!.surfaces = withoutNewPaving.spatialLayout!.surfaces.filter(surface =>
    !["engineering-courtyard-apron", "engineering-west-garden-walk", "engineering-east-garden-walk"].includes(surface.id));
  for (const connector of draft.campus!.connectors) {
    assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, draft),
      routeThroughEnvironment(connector.from, connector.to, withoutNewPaving),
      `${connector.id} route must not be changed by paving`);
  }
  const shorterReturns = structuredClone(draft);
  for (const wall of shorterReturns.spatialLayout!.walls.filter(item =>
    item.id === "engineering-side" || item.id === "engineering-side-east")) {
    wall.bounds.maxZ = 6;
    wall.height = 1.4;
  }
  for (const connector of draft.campus!.connectors) {
    assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, draft),
      routeThroughEnvironment(connector.from, connector.to, shorterReturns),
      `${connector.id} route must not be changed by pavilion returns`);
  }
  const courtyardWallSegments = draft.spatialLayout!.walls.filter(wall =>
    wall.id === "engineering-rear" || wall.id === "engineering-courtyard-pier");
  assert.equal(courtyardWallSegments.length, 2);
  assert.ok(courtyardWallSegments.every(wall => wall.bounds.maxX <= -4.8 || wall.bounds.minX >= 1.6));
  const arbor = draft.geometryPlacements.find(item => item.id === "courtyard-landmark-plinth");
  assert.ok(arbor?.pieces.some(piece => piece.offset[1] > 2 && piece.size[2] > 2));
  assert.ok(arbor?.pieces.some(piece => piece.offset[1] > 2 && piece.size[0] >= 3.8));
  assert.ok(draft.localLights.some(light => light.id === "courtyard-lantern-light" && (light.nightBoost ?? 0) > 0));
  assert.ok(draft.spritePlacements.every(item => item.assetId !== "campus-courtyard-tree-review-01"));
  const invalid = structuredClone(draft);
  Object.assign(invalid.spatialLayout!.walls[0]!.bounds, { minX: -50 });
  assert.throws(() => validateEnvironmentDefinition(invalid), /invalid spatial layout item/i);
  const overlap = structuredClone(draft);
  Object.assign(overlap.spatialLayout!.walls[4]!, { window: undefined });
  Object.assign(overlap.spatialLayout!.walls[4]!.bounds, {
    minX: -8.5, maxX: -7.5, minZ: -7.5, maxZ: -7,
  });

  assert.throws(() => validateEnvironmentDefinition(overlap), /overlaps workstation/i);
  const invalidWindow = structuredClone(draft);
  Object.assign(invalidWindow.spatialLayout!.walls[0]!.window!, { width: 100 });
  assert.throws(() => validateEnvironmentDefinition(invalidWindow), /invalid wall window/i);
  const lowLintel = structuredClone(draft);
  Object.assign(lowLintel.spatialLayout!.overheads![0]!, { bottom: 1 });
  assert.throws(() => validateEnvironmentDefinition(lowLintel), /invalid overhead structure/i);
  const duplicateLintel = structuredClone(draft);
  Object.assign(duplicateLintel.spatialLayout!.overheads![0]!, { id: duplicateLintel.spatialLayout!.walls[0]!.id });
  assert.throws(() => validateEnvironmentDefinition(duplicateLintel), /invalid overhead structure/i);
  const outsideLintel = structuredClone(draft);
  Object.assign(outsideLintel.spatialLayout!.overheads![0]!.bounds, { minX: -50 });
  assert.throws(() => validateEnvironmentDefinition(outsideLintel), /invalid overhead structure/i);
  const noLintel = structuredClone(draft);
  Object.assign(noLintel.spatialLayout!, { overheads: [] });
  const connector = draft.campus!.connectors[1]!;
  assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, draft),
    routeThroughEnvironment(connector.from, connector.to, noLintel),
    "an overhead lintel must not obstruct the courtyard route");
  const blockedConnector = structuredClone(draft);
  Object.assign(blockedConnector.spatialLayout!.walls[0]!.bounds, {
    minX: -3, maxX: -2.1, minZ: -3.8, maxZ: -3,
  });

  assert.ok(environmentNavigationIssues(blockedConnector).some(issue => issue.path === "campus.connectors[0]"));
});

test("review-only courtyard trees cannot be placed in a room", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/assets/hd2d/happymachines-assets/manifest.json", import.meta.url), "utf8")) as {
    assets: { id: string; sceneEligible?: boolean }[];
  };
  for (const id of ["campus-courtyard-tree-review-01", "campus-courtyard-grove-review-01",
    "campus-pixellab-landmark-tree-review-01"]) {
    assert.equal(manifest.assets.find(asset => asset.id === id)?.sceneEligible, false);
    const source = livingCampusDraft();
    const draft = { ...source, spritePlacements: [...source.spritePlacements,
      { id: "unapproved-tree", assetId: id, source: "catalog" as const,
        position: [0, 0, 0] as [number, number, number], size: [1, 2] as [number, number] }] };
    assert.throws(() => validateEnvironmentAssetReferences(draft, ENVIRONMENT_ASSET_REGISTRY),
      /references unknown pixel asset/);
  }
});

test("composed geometry footprints follow rotated piece offsets", () => {
  const piece = { offset: [2, 0.5, 0] as const, size: [2, 1, 1] as const, color: 0x777777 };
  const cases = [
    { rotationDegrees: 0 as const, center: [3, 0], half: [1, 0.5] },
    { rotationDegrees: 90 as const, center: [1, -2], half: [0.5, 1] },
    { rotationDegrees: 180 as const, center: [-1, 0], half: [1, 0.5] },
    { rotationDegrees: 270 as const, center: [1, 2], half: [0.5, 1] },
  ];
  for (const { rotationDegrees, center, half } of cases) {
    const bounds = geometryPlacementBounds({ id: "fixture", position: [1, 0, 0], rotationDegrees, pieces: [piece] });
    const expected = [center[0]! - half[0]!, center[0]! + half[0]!, center[1]! - half[1]!, center[1]! + half[1]!];
    [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].forEach((value, index) =>
      assert.ok(Math.abs(value - expected[index]!) < 1e-8, `${rotationDegrees} degrees: ${JSON.stringify(bounds)}`));
  }
});

test("navigation avoids the rendered position of rotated geometry", () => {
  const draft = livingCampusDraft();
  const environment = { ...draft, desks: [], plants: [], floorLamps: [], navigationObstacles: [],
    lounge: undefined, coffee: undefined, spatialLayout: undefined, spritePlacements: [], characterPlacements: [],
    geometryPlacements: [{ id: "fixture", position: [1, 0, 0] as const, rotationDegrees: 90 as const,
      pieces: [{ offset: [2, 0.5, 0] as const, size: [2, 1, 1] as const, color: 0x777777 }] }] };
  const route = routeThroughEnvironment({ x: 0, z: -2 }, { x: 2, z: -2 }, environment);
  assert.ok(route && route.length > 0, "route must detour around the rotated obstacle");
  const points = [{ x: 0, z: -2 }, ...route, { x: 2, z: -2 }];
  for (let index = 1; index < points.length; index++) {
    const from = points[index - 1]!, to = points[index]!;
    if (from.z === to.z) {
      assert.ok(from.z <= -3 || from.z >= -1 || Math.max(from.x, to.x) <= 0.5 || Math.min(from.x, to.x) >= 1.5);
    } else {
      assert.equal(from.x, to.x, "route segments must be orthogonal");
      assert.ok(from.x <= 0.5 || from.x >= 1.5 || Math.max(from.z, to.z) <= -3 || Math.min(from.z, to.z) >= -1);
    }
  }
});
