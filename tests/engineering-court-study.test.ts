import assert from "node:assert/strict";
import { test } from "node:test";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";
import { DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, environmentFloorObstacleBounds, loadEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content";
import { routeThroughEnvironment } from "../agent-inc/game/live-layout";
import { engineeringCourtStudy } from "./fixtures/engineering-court-study";
import { candidateCourtLayout } from "./fixtures/campus-review-layout";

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
