import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { spatialOverviewFieldOfView, tiltedCameraPosition } from "../agent-inc/game/camera-tilt.js";

test("camera tilt follows a bounded arc around the target", () => {
  const position: [number, number, number] = [0, 15, 20];
  const target: [number, number, number] = [0, .4, 0];
  assert.deepEqual(tiltedCameraPosition(position, target, 0), position);
  const lower = tiltedCameraPosition(position, target, 1);
  assert.ok(lower[1] < position[1]);
  assert.ok(lower[2] > position[2]);
  assert.ok(Math.abs(Math.hypot(lower[0] - target[0], lower[1] - target[1], lower[2] - target[2]) -
    Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2])) < 1e-10);
  assert.deepEqual(tiltedCameraPosition(position, target, 2), lower);
  assert.deepEqual(tiltedCameraPosition(position, target, -1), position);
});

test("spatial overview fits near and far corners at desktop and narrow aspect ratios", () => {
  const position: [number, number, number] = [0, 18, 26];
  const target: [number, number, number] = [0, 0.4, 0];
  const bounds = { halfWidth: 11, back: -10, front: 10, height: 2.6 };
  for (const aspect of [1280 / 800, 318 / 740]) {
    for (const tilt of [0, 0.5, 1]) {
      const tiltedPosition = tiltedCameraPosition(position, target, tilt);
      const camera = new THREE.PerspectiveCamera(spatialOverviewFieldOfView(tiltedPosition, target, bounds, aspect, 28), aspect, 0.1, 100);
      camera.position.set(...tiltedPosition);
      camera.lookAt(...target);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      for (const x of [-bounds.halfWidth, bounds.halfWidth]) for (const y of [0, bounds.height]) {
        for (const z of [bounds.back, bounds.front]) {
          const point = new THREE.Vector3(x, y, z).project(camera);
          assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1, JSON.stringify({ aspect, tilt, x, y, z, point }));
        }
      }
    }
  }
});
