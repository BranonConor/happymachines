import assert from "node:assert/strict";
import { test } from "node:test";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";
import { DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, environmentFloorObstacleBounds, geometryPlacementBounds, loadEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content";
import { routeThroughEnvironment } from "../agent-inc/game/live-layout";
import { engineeringCourtStudy } from "./fixtures/engineering-court-study";
import { candidateCourtLayout } from "./fixtures/campus-review-layout";

test("the selectable campus retains neighboring zones and routes through the engineering courtyard", () => {
  const campus = loadEnvironmentDefinition(campusContent);
  const slots = [5, 7, 9, 11, 13, 15];
  assert.deepEqual(campus.desks.map(desk => [desk.id, desk.slot]),
    Array.from({ length: 16 }, (_, slot) => [`office-desk-${String(slot + 1).padStart(2, "0")}`, slot]));
  assert.deepEqual(campus.desks.filter(desk => !slots.includes(desk.slot)).map(desk => [desk.slot, desk.position.x, desk.position.z]),
    [[0, -1, .15], [1, .85, .15], [2, -2.35, 1.75], [3, 2.25, 1.75], [4, -4.7, -.35],
      [6, -6.8, -.35], [8, -4.7, 1.65], [10, -6.8, 1.65], [12, -4.7, 3.65], [14, -6.8, 3.65]]);
  for (const connector of campus.campus!.connectors) {
    assert.notEqual(routeThroughEnvironment(connector.from, connector.to, campus), null, connector.id);
  }
  for (const slot of slots) {
    const desk = campus.desks.find(item => item.slot === slot)!;
    assert.notEqual(routeThroughEnvironment({ x: 6.2, z: -7.3 }, workstationApproachPoint(desk), campus), null, desk.id);
  }
  const bed = campus.geometryPlacements.find(item => item.id === "engineering-courtyard-garden-bed")!;
  assert.equal(bed.groundOwnerId, "engineering-courtyard");
  assert.ok(environmentFloorObstacleBounds(campus).some(box =>
    JSON.stringify(box) === JSON.stringify(geometryPlacementBounds(bed))));
  const lantern = campus.geometryPlacements.find(item => item.id === "engineering-workshop-lantern")!;
  const glow = campus.localLights.find(item => item.id === "engineering-workshop-glow")!;
  assert.deepEqual(glow.position, [lantern.position[0], lantern.position[1] + 1.28, lantern.position[2]]);
  assert.ok(lantern.pieces.some(piece => piece.emissive && piece.intensity));
  assert.ok(environmentFloorObstacleBounds(campus).some(box =>
    JSON.stringify(box) === JSON.stringify(geometryPlacementBounds(lantern))));
});

test("court study preserves neighboring zones and provides an engineering transition", () => {
  const baseline = loadEnvironmentDefinition(campusContent);
  const study = engineeringCourtStudy(baseline);
  assert.deepEqual(study.campus, baseline.campus);
  assert.deepEqual(study.desks.filter(desk => ![5, 7, 9, 11, 13, 15].includes(desk.slot)),
    baseline.desks.filter(desk => ![5, 7, 9, 11, 13, 15].includes(desk.slot)));
  assert.equal(study.desks.length, baseline.desks.length);
  for (const slot of [5, 7, 9, 11, 13, 15]) {
    const desk = study.desks.find(item => item.slot === slot)!;
    assert.notEqual(routeThroughEnvironment({ x: 6.3, z: -7.5 }, workstationApproachPoint(desk), study), null, `slot ${slot}`);
  }
});

test("the grounded landmark beds close the rear edge while preserving court and desk routes", () => {
  const baseline = loadEnvironmentDefinition(campusContent);
  const study = engineeringCourtStudy(baseline, true);
  const solids = environmentFloorObstacleBounds(study);
  const ground = study.rearTransitions![0]!.ground;
  for (const kind of ["tree", "screen"] as const) {
    const point = candidateCourtLayout[kind];
    const box = { minX: point.baseX - point.width / 2, maxX: point.baseX + point.width / 2,
      minZ: point.baseZ - point.depth / 2, maxZ: point.baseZ + point.depth / 2 };
    assert.ok(box.minX >= ground.minX && box.maxX <= ground.maxX && box.minZ >= ground.minZ && box.maxZ <= ground.maxZ);
    assert.ok(solids.some(solid => Object.keys(box).every(key => solid[key as keyof typeof box] === box[key as keyof typeof box])));
    assert.ok(box.minZ <= ground.minZ + 1e-8, `${kind} reaches the rear ground boundary`);
  }
  const tree = candidateCourtLayout.tree;
  const screen = candidateCourtLayout.screen;
  assert.ok(tree.x >= tree.baseX - tree.width / 2 && tree.x <= tree.baseX + tree.width / 2);
  assert.ok(tree.z >= tree.baseZ - tree.depth / 2 && tree.z <= tree.baseZ + tree.depth / 2,
    "tree contact lies within the conservative bed footprint");
  const clearance = study.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance;
  assert.ok(screen.baseX - screen.width / 2 <= ground.minX + clearance);
  assert.ok(screen.baseX + screen.width / 2 >= tree.baseX - tree.width / 2 - 1e-8);
  assert.ok(tree.baseX + tree.width / 2 >= ground.maxX - clearance);
  assert.notEqual(routeThroughEnvironment({ x: 5.05, z: -8.65 }, { x: 7.55, z: -8.65 }, study), null);
  for (const slot of [5, 7, 9, 11, 13, 15]) {
    const desk = study.desks.find(item => item.slot === slot)!;
    assert.notEqual(routeThroughEnvironment({ x: 6.2, z: -7.3 }, workstationApproachPoint(desk), study), null, `slot ${slot}`);
  }
});
