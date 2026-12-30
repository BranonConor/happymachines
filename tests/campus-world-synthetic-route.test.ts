import assert from "node:assert/strict";
import { test } from "node:test";
import { courtyardRoute, routePosition } from "./fixtures/campus-world-experiment/synthetic-route";

test("synthetic walker follows connected route and reverses at the endpoint", () => {
  const route = [{ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 3, y: 0, z: 4 }];
  assert.deepEqual(routePosition(route, 0), route[0]);
  assert.deepEqual(routePosition(route, 3), route[1]);
  assert.deepEqual(routePosition(route, 7), route[2]);
  assert.deepEqual(routePosition(route, 8), { x: 3, y: 0, z: 3 });
  assert.deepEqual(routePosition(route, 14), route[0]);
  assert.deepEqual(routePosition(route, -1), { x: 1, y: 0, z: 0 });
  assert.ok(courtyardRoute.length >= 3);
  assert.throws(() => routePosition([], 0));
  assert.throws(() => routePosition([route[0]!, route[0]!], 1));
  assert.throws(() => routePosition(route, Infinity));
});
