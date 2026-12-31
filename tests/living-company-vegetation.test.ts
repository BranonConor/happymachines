import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyVegetation, tiltLivingCompanyVegetation } from "../agent-inc/game/living-company-vegetation";

test("reference vegetation shares caller textures and synchronizes its shadow planes", () => {
  const tree = new THREE.Texture();
  const landscape = new Map([0, 1, 2, 3, 9, 13].map(index => [index, new THREE.Texture()]));
  const vegetation = createLivingCompanyVegetation(tree, landscape);
  assert.equal(vegetation.planes.length, 24);
  assert.equal(vegetation.group.parent, null);
  assert.ok(vegetation.planes.every(plane => plane.castShadow &&
    (plane.customDepthMaterial as THREE.MeshDepthMaterial).map === plane.material.map));
  tiltLivingCompanyVegetation(vegetation, 1.17);
  assert.ok(vegetation.planes.every(plane => Math.abs(plane.rotation.x - (1.17 - Math.PI / 2)) < 1e-10));
  assert.throws(() => tiltLivingCompanyVegetation(vegetation, Number.NaN), RangeError);
  assert.throws(() => createLivingCompanyVegetation(tree, new Map()), /Missing living company landscape texture/);
  vegetation.planes.forEach(plane => {
    plane.geometry.dispose();
    plane.material.dispose();
    plane.customDepthMaterial?.dispose();
  });
  tree.dispose();
  landscape.forEach(texture => texture.dispose());
});
