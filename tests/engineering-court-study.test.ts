import assert from "node:assert/strict";
import { test } from "node:test";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";
import { environmentFloorObstacleBounds, loadEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content";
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

test("review footprints block travel and preserve desk approaches through the courtyard", () => {
  const baseline = loadEnvironmentDefinition(campusContent);
  const study = engineeringCourtStudy(baseline, true);
  const solids = environmentFloorObstacleBounds(study);
  const ground = study.rearTransitions![0]!.ground;
  for (const [kind, offset] of [["tree", .65], ["screen", .45]] as const) {
    const point = candidateCourtLayout[kind];
    const box = { minX: point.x - point.width / 2, maxX: point.x + point.width / 2,
      minZ: point.z - point.depth / 2, maxZ: point.z + point.depth / 2 };
    assert.ok(box.minX >= ground.minX && box.maxX <= ground.maxX && box.minZ >= ground.minZ && box.maxZ <= ground.maxZ);
    assert.ok(solids.some(solid => Object.keys(box).every(key => solid[key as keyof typeof box] === box[key as keyof typeof box])));
    const route = routeThroughEnvironment({ x: point.x, z: point.z + offset }, { x: point.x, z: point.z - offset }, study);
    assert.ok(route && route.length > 0, `${kind} requires a traversable detour, got ${JSON.stringify(route)}`);
  }
  for (const slot of [5, 7, 9, 11, 13, 15]) {
    const desk = study.desks.find(item => item.slot === slot)!;
    assert.notEqual(routeThroughEnvironment({ x: 6.2, z: -7.3 }, workstationApproachPoint(desk), study), null, `slot ${slot}`);
  }
});
