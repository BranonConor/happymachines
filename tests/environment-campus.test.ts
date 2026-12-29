import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content.js";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry.js";
import { environmentNavigationIssues, routeThroughEnvironment, visualCommuteQueuePoints } from "../agent-inc/game/live-layout.js";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";
import { livingCampusDraft } from "./fixtures/living-campus-draft.js";

async function loadCampus() {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  return loadEnvironmentPacks([{ fileName: "happymachines.campus.json", content }])[0]!;
}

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
  assert.deepEqual(campus.geometryPlacements.map(item => item.id),
    ["campus-research-corridor-wall", "campus-engineering-corridor-wall"]);
  assert.equal(new Set(campus.loungeRugs.map(rug => JSON.stringify(rug.palette))).size, 3,
    "the three studios have distinct authored surfaces");
  const composition = (zoneId: string) => {
    const zone = zones.find(item => item.id === zoneId)!;
    const desks = campus.desks.filter(desk => zone.workstationIds.includes(desk.id));
    return [new Set(desks.map(desk => desk.position.x)).size, new Set(desks.map(desk => desk.position.z)).size];
  };
  assert.deepEqual(composition("research-design-studio"), [2, 3]);
  assert.deepEqual(composition("engineering-studio"), [3, 2]);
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
  assert.equal(draft.spatialLayout?.surfaces.length, 9);
  assert.equal(draft.spatialLayout?.walls.length, 9);
  assert.ok(draft.spatialLayout!.surfaces.some(surface => surface.id === "garden-planter-terrace"));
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
  Object.assign(overlap.spatialLayout!.walls[4]!.bounds, {
    minX: -8.5, maxX: -7.5, minZ: -7.5, maxZ: -7,
  });

  assert.throws(() => validateEnvironmentDefinition(overlap), /overlaps workstation/i);
  const invalidWindow = structuredClone(draft);
  Object.assign(invalidWindow.spatialLayout!.walls[0]!.window!, { width: 100 });
  assert.throws(() => validateEnvironmentDefinition(invalidWindow), /invalid wall window/i);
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
  for (const id of ["campus-courtyard-tree-review-01", "campus-courtyard-grove-review-01"]) {
    assert.equal(manifest.assets.find(asset => asset.id === id)?.sceneEligible, false);
    const source = livingCampusDraft();
    const draft = { ...source, spritePlacements: [...source.spritePlacements,
      { id: "unapproved-tree", assetId: id, source: "catalog" as const,
        position: [0, 0, 0] as [number, number, number], size: [1, 2] as [number, number] }] };
    assert.throws(() => validateEnvironmentAssetReferences(draft, ENVIRONMENT_ASSET_REGISTRY),
      /references unknown pixel asset/);
  }
});
