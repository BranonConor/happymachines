import assert from "node:assert/strict";
import { test } from "node:test";
import { tiltedCameraPosition } from "../agent-inc/game/camera-tilt.js";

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
