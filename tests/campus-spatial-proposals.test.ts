import assert from "node:assert/strict";
import { test } from "node:test";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry";
import { environmentFloorObstacleBounds, loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint } from "../agent-inc/game/environment-content";
import { environmentNavigationIssues, routeThroughEnvironment, visualCommuteQueuePoints } from "../agent-inc/game/live-layout";
import { livingCampusDraft } from "./fixtures/living-campus-draft";
import { campusSpatialProposal } from "./fixtures/campus-spatial-proposals";
import { engineeringPavilionSlice } from "./fixtures/engineering-pavilion-slice";
import campusContent from "../agent-inc/game/environments/happymachines.campus.json";

test("isolated spatial proposals retain capacity and validate their actual routes", () => {
  const baseline = livingCampusDraft();
  for (const kind of ["garden-court", "lantern-court"] as const) {
    const proposal = campusSpatialProposal(kind);
    validateEnvironmentDefinition(proposal);
    validateEnvironmentAssetReferences(proposal, ENVIRONMENT_ASSET_REGISTRY);
    assert.deepEqual(proposal.desks.map(desk => [desk.slot, desk.id]), baseline.desks.map(desk => [desk.slot, desk.id]));
    assert.deepEqual(environmentNavigationIssues(proposal), [], kind);
    const target = proposal.campus!.connectors[1]!.to;
    for (const desk of proposal.desks) {
      assert.notEqual(routeThroughEnvironment(workstationApproachPoint(desk), target, proposal), null, `${kind}: ${desk.id}`);
    }
    for (const connector of proposal.campus!.connectors) {
      const route = routeThroughEnvironment(connector.from, connector.to, proposal);
      assert.notEqual(route, null, `${kind}: ${connector.id}`);
      const points = [connector.from, ...route!, connector.to];
      const length = points.slice(1).reduce((sum, point, index) =>
        sum + Math.hypot(point.x - points[index]!.x, point.z - points[index]!.z), 0);
      let total = 0, paved = 0;
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]!, to = points[index]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / .1));
        for (let step = 0; step < steps; step++) {
          const x = from.x + (to.x - from.x) * (step + .5) / steps;
          const z = from.z + (to.z - from.z) * (step + .5) / steps;
          total++;
          if (proposal.spatialLayout!.surfaces.some(({ bounds }) =>
            x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ)) paved++;
        }
      }
      console.log(`${kind} ${connector.id}: ${length.toFixed(2)} units, ${paved}/${total} samples on authored surfaces`);
    }
  }
});

test("isolated engineering slice preserves workstation identity and navigability", () => {
  const slice = engineeringPavilionSlice();
  validateEnvironmentDefinition(slice);
  validateEnvironmentAssetReferences(slice, ENVIRONMENT_ASSET_REGISTRY);
  assert.deepEqual(slice.desks.map(desk => [desk.slot, desk.id]), livingCampusDraft().desks.map(desk => [desk.slot, desk.id]));
  assert.deepEqual(environmentNavigationIssues(slice), []);
  const baseline = engineeringPavilionSlice();
  baseline.spatialLayout!.overheads = campusSpatialProposal("lantern-court").spatialLayout!.overheads;
  assert.deepEqual(environmentFloorObstacleBounds(slice), environmentFloorObstacleBounds(baseline));
  for (const connector of slice.campus!.connectors) {
    assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, slice),
      routeThroughEnvironment(connector.from, connector.to, baseline), connector.id);
  }
  for (const desk of slice.desks) {
    assert.notEqual(routeThroughEnvironment(workstationApproachPoint(desk), slice.campus!.connectors[1]!.to, slice), null, desk.id);
    assert.deepEqual(routeThroughEnvironment(workstationApproachPoint(desk), slice.campus!.connectors[1]!.to, slice),
      routeThroughEnvironment(workstationApproachPoint(desk), baseline.campus!.connectors[1]!.to, baseline), desk.id);
  }
  const queues = visualCommuteQueuePoints(slice, slice.desks.length);
  assert.equal(queues.length, slice.desks.length);
  const transit = { x: -slice.room.halfWidth + .15, z: slice.room.back + 1.9 };
  for (const desk of slice.desks) {
    assert.ok(routeThroughEnvironment(workstationApproachPoint(desk), queues[desk.slot]!, slice), `queue from ${desk.id}`);
    assert.ok(routeThroughEnvironment(queues[desk.slot]!, transit, slice), `transit from ${desk.id}`);
  }
});

test("pavilion study cannot be transplanted into the current campus shell unchanged", () => {
  const actual = loadEnvironmentDefinition(campusContent);
  const slice = engineeringPavilionSlice();
  const engineering = new Set(actual.campus!.zones.find(zone => zone.id === "engineering-studio")!.workstationIds);
  const otherMoves = actual.desks.filter(desk =>
    !engineering.has(desk.id) &&
    JSON.stringify(desk.position) !== JSON.stringify(slice.desks.find(item => item.id === desk.id)!.position));
  assert.equal(otherMoves.length, 10, "the current study moves all ten non-engineering workstations");
  assert.ok(slice.campus!.zones.find(zone => zone.id === "engineering-studio")!.bounds.maxZ > actual.room.front,
    "the study's engineering floor extends beyond the existing room");
  const directTransfer = structuredClone(actual);
  directTransfer.spatialLayout = structuredClone(slice.spatialLayout);
  assert.throws(() => validateEnvironmentDefinition(directTransfer), /spatial layout/i);
});
