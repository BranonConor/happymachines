import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyCamera, resizeLivingCompanyCamera, tiltLivingCompanyCamera } from "../agent-inc/game/living-company-camera";

test("island camera preserves the reference orthographic framing and tilt limits", () => {
  const camera = createLivingCompanyCamera();
  resizeLivingCompanyCamera(camera, 1440, 900);
  assert.equal(camera.top, 8.75);
  assert.equal(camera.bottom, -10.75);
  assert.ok(Math.abs(camera.left + 15.6) < 1e-10);
  assert.ok(Math.abs(camera.right - 15.6) < 1e-10);
  const direction = camera.getWorldDirection(new THREE.Vector3());
  const initialAzimuth = Math.atan2(-direction.x, -direction.z);
  tiltLivingCompanyCamera(camera, 1);
  const tilted = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(Math.abs(Math.atan2(-tilted.x, -tilted.z) - initialAzimuth) < 1e-10);
  assert.ok(Math.abs(Math.acos(-tilted.y) - 1.29) < 1e-10);
  tiltLivingCompanyCamera(camera, 0);
  assert.ok(camera.position.distanceTo(new THREE.Vector3(19, 21.8, 28)) < 1e-10);
  assert.throws(() => resizeLivingCompanyCamera(camera, 0, 900), RangeError);
  assert.throws(() => tiltLivingCompanyCamera(camera, Number.NaN), RangeError);
});

test("narrow viewport expands vertical framing without changing the target", () => {
  const camera = createLivingCompanyCamera();
  resizeLivingCompanyCamera(camera, 390, 844);
  assert.ok(Math.abs((camera.right - camera.left) - 26) < 1e-10);
  assert.ok(camera.top - camera.bottom > 56);
});
