import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createNormalizedSpriteMaterial, setNormalizedSpriteFrame } from "../agent-inc/game/sprite-normalization.js";

function pixelTexture(color: readonly [number, number, number, number]) {
  return new THREE.DataTexture(new Uint8Array(color), 1, 1, THREE.RGBAFormat);
}

test("animated pixel sprite frames keep nearest sampling and their matching normal map", () => {
  const initial = pixelTexture([120, 80, 70, 255]);
  const nextFrame = pixelTexture([150, 95, 80, 255]);
  const frameNormals = pixelTexture([128, 128, 255, 255]);
  const nextFrameNormals = pixelTexture([142, 128, 250, 255]);
  const material = createNormalizedSpriteMaterial(initial) as THREE.MeshStandardMaterial;

  setNormalizedSpriteFrame(material, nextFrame, frameNormals);
  const compiledVersion = material.version;
  setNormalizedSpriteFrame(material, initial, nextFrameNormals);

  assert.equal(material.map, initial);
  assert.equal(material.normalMap, nextFrameNormals);
  assert.equal(material.version, compiledVersion, "switching between lit frames should reuse the same shader variant");
  assert.equal(nextFrame.magFilter, THREE.NearestFilter);
  assert.equal(nextFrame.minFilter, THREE.NearestFilter);
  assert.equal(nextFrame.generateMipmaps, false);
});
