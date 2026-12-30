import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { boxGeometry, configureMap } from "./fixtures/material-courtyard/material-kit";

test("box materials use dimension-aware UVs and align adjacent unrotated faces", () => {
  const a = boxGeometry(2, 1, .5, 2, new THREE.Vector3(1, .5, 0));
  const b = boxGeometry(4, 1, .5, 2, new THREE.Vector3(4, .5, 0));
  const read = (g: THREE.BufferGeometry) => {
    const p = g.getAttribute("position"), n = g.getAttribute("normal"), uv = g.getAttribute("uv");
    const out: { x:number; y:number; u:number; v:number }[] = [];
    for (let i=0;i<p.count;i++) if (n.getZ(i) > .5) out.push({x:p.getX(i), y:p.getY(i), u:uv.getX(i), v:uv.getY(i)});
    return out;
  };
  const fa = read(a), fb = read(b);
  assert.equal(Math.max(...fa.map(p => p.u)) - Math.min(...fa.map(p => p.u)), 1);
  assert.equal(Math.max(...fb.map(p => p.u)) - Math.min(...fb.map(p => p.u)), 2);
  assert.equal(Math.max(...fa.map(p => p.u)), Math.min(...fb.map(p => p.u)));
  assert.equal(Math.max(...fa.map(p => p.v)), Math.max(...fb.map(p => p.v)));
  assert.throws(() => boxGeometry(1, 1, 1, 0));
  a.dispose(); b.dispose();
});

test("maps use repeat and nearest sampling without geometry changing shared texture state", () => {
  const map = configureMap(new THREE.Texture());
  const before = map.repeat.clone();
  const small = boxGeometry(.5, 1, 2, 2), large = boxGeometry(8, 3, 5, 2);
  assert.ok(map.repeat.equals(before));
  assert.equal(map.wrapS, THREE.RepeatWrapping);
  assert.equal(map.wrapT, THREE.RepeatWrapping);
  assert.equal(map.magFilter, THREE.NearestFilter);
  assert.equal(map.minFilter, THREE.NearestFilter);
  assert.equal(map.generateMipmaps, false);
  small.dispose(); large.dispose(); map.dispose();
});
