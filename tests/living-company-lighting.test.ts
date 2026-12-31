import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyBuildings } from "../agent-inc/game/living-company-buildings";
import { createLivingCompanyLighting } from "../agent-inc/game/living-company-lighting";

test("reference light modes update the sun and bounded window pools", () => {
  const material = new THREE.MeshStandardMaterial();
  const buildings = createLivingCompanyBuildings({
    moss: material, stone: material, edge: material, wood: material, dark: material,
    wall: material, roof: material, glass: material, rug: material, screen: material, monitor: material,
  });
  const lighting = createLivingCompanyLighting(buildings.windows);
  assert.deepEqual(lighting.sun.position.toArray(), [-32, 52, -96]);
  assert.equal(lighting.sun.intensity, 4.3);
  for (const mode of ["day", "golden", "evening"] as const) {
    lighting.setMode(mode);
    for (const window of buildings.windows) {
      const vertices = window.pool.geometry.getAttribute("position");
      for (let index = 0; index < vertices.count; index++) {
        assert.ok(vertices.getX(index) >= window.x - window.roomWidth / 2 + .119);
        assert.ok(vertices.getX(index) <= window.x + window.roomWidth / 2 - .119);
        assert.ok(vertices.getZ(index) >= window.z + .119);
        assert.ok(vertices.getZ(index) <= window.front + .001);
      }
      assert.equal(window.pool.material.opacity, mode === "evening" ? 0 : mode === "golden" ? .3 : .24);
    }
  }
  assert.equal(lighting.sun.intensity, 1.15);
  assert.equal(lighting.bounce.intensity, 0);
  lighting.setMode("golden");
  assert.equal(lighting.bounce.intensity, .45);
});
