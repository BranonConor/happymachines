import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyBuildings } from "../agent-inc/game/living-company-buildings";

test("reference pavilions are reusable scene content with their window lighting hooks", () => {
  const material = new THREE.MeshStandardMaterial();
  const buildings = createLivingCompanyBuildings({
    moss: material, stone: material, edge: material, wood: material, dark: material,
    wall: material, roof: material, glass: material, rug: material, screen: material, monitor: material,
  });

  assert.equal(buildings.group.parent, null);
  assert.equal(buildings.windows.length, 3);
  assert.deepEqual(buildings.windows.map(window => window.x), [-6.1, 6.1, 0]);
  assert.ok(buildings.windows.every(window => window.pool.parent === buildings.group));
  assert.ok(buildings.group.children.length > 100);
  buildings.group.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose();
      if (object.material !== material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(item => item.dispose());
      }
    }
  });
  material.dispose();
});

test("reference-style monitor geometry is present in all four offices", () => {
  const material = new THREE.MeshStandardMaterial();
  const monitor = new THREE.MeshStandardMaterial();
  const buildings = createLivingCompanyBuildings({
    moss: material, stone: material, edge: material, wood: material, dark: material,
    wall: material, roof: material, glass: material, rug: material, screen: material, monitor,
  });
  const positions = buildings.group.children.filter((object): object is THREE.Mesh =>
    object instanceof THREE.Mesh && object.material === monitor).map(mesh => mesh.position.toArray());
  assert.equal(positions.length, 7);
  for (const [x, z] of [[-7.3, -4.18], [6.2, -1.88], [0, -5.88], [6.4, 4.22]]) {
    assert.ok(positions.some(position => Math.abs(position[0] - x) < .001 && Math.abs(position[2] - z) < .001));
  }
});
