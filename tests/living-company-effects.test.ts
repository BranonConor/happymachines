import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyBloomComposite } from "../agent-inc/game/living-company-effects";

test("island composite samples the live bloom render target rather than a cloned uniform", () => {
  const target = new THREE.WebGLRenderTarget(16, 16);
  const composite = createLivingCompanyBloomComposite(target.texture);
  assert.equal(composite.uniforms.bloomTexture!.value, target.texture);
  assert.equal(composite.uniforms.bloomMix!.value, .22);
  composite.dispose();
  target.dispose();
});
