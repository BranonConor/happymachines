import assert from "node:assert/strict";
import { test } from "node:test";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";
import { loadEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content";
import { routeThroughEnvironment } from "../agent-inc/game/live-layout";
import { engineeringCourtStudy } from "./fixtures/engineering-court-study";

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
