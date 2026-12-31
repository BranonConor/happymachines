import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyTerrain } from "../agent-inc/game/living-company-terrain";

test("reference island terrain is a self-contained scene component", () => {
  const rock = new THREE.MeshStandardMaterial();
  const grass = new THREE.MeshStandardMaterial();
  const moss = new THREE.MeshStandardMaterial();
  const terrain = createLivingCompanyTerrain({ rock, grass, moss });
  assert.equal(terrain.group.parent, null);
  assert.equal(terrain.group.children.length, 12);
  assert.equal(terrain.occluders.length, 12);
  assert.equal(terrain.cliff.material, rock);
  assert.equal(terrain.cliff.geometry.getAttribute("position").count, 26 * 8 * 6);
  assert.equal(terrain.cliff.geometry.getAttribute("uv").count, 26 * 8 * 6);
  assert.ok(terrain.cliff.castShadow && terrain.cliff.receiveShadow);
  terrain.cliff.geometry.computeBoundingBox();
  const bounds = terrain.cliff.geometry.boundingBox!;
  assert.ok(bounds.min.y < -8.4);
  assert.ok(bounds.max.y > 0);
  terrain.group.traverse(object => {
    if (object instanceof THREE.Mesh) object.geometry.dispose();
  });
  rock.dispose();
  grass.dispose();
  moss.dispose();
});
