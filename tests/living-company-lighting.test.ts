import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createLivingCompanyBuildings } from "../agent-inc/game/living-company-buildings";
import { createLivingCompanyLighting, livingCompanyTimeBlend, LIVING_COMPANY_LIGHT_MODES } from "../agent-inc/game/living-company-lighting";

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
  assert.equal(lighting.sun.intensity, 0);
  assert.equal(lighting.moon.intensity, 1.15);
  assert.deepEqual(lighting.moon.position.toArray(), [48, 60, 88]);
  assert.equal(lighting.bounce.intensity, 0);
  lighting.setMode("golden");
  assert.equal(lighting.bounce.intensity, .45);
});

test("island clock interpolates continuously between reference modes and wraps at midnight", () => {
  const lighting = createLivingCompanyLighting([]);
  const apply = (hour: number) => {
    const blend = livingCompanyTimeBlend(hour / 24);
    lighting.setBlend(blend.from, blend.to, blend.mix);
    return lighting.sun.intensity + lighting.moon.intensity;
  };
  assert.equal(apply(12), 4.3);
  assert.equal(apply(18), 11);
  assert.equal(apply(22), 1.15);
  assert.equal(apply(0), apply(24));
  assert.ok(apply(17) > apply(16));
  assert.ok(apply(17) < apply(18));
  assert.ok(apply(19.5) < apply(18));
  assert.ok(apply(19.5) > apply(21));
  for (const boundary of [5, 9, 16, 18, 21, 24]) {
    assert.ok(Math.abs(apply(boundary - .0001) - apply(boundary + .0001)) < .001);
  }
});

test("sun descends behind the island while reference moonlight rises", () => {
  const lighting = createLivingCompanyLighting([]);
  let previousElevation = Infinity;
  let previousSun = Infinity;
  let previousMoon = -Infinity;
  for (const hour of [18, 18.5, 19, 19.5, 20, 20.5, 20.99]) {
    const { from, to, mix } = livingCompanyTimeBlend(hour / 24);
    lighting.setBlend(from, to, mix);
    assert.deepEqual([lighting.sun.position.x, lighting.sun.position.z], [-32, -96]);
    assert.ok(lighting.sun.position.y <= previousElevation);
    assert.ok(lighting.sun.intensity <= previousSun);
    assert.ok(lighting.moon.intensity >= previousMoon);
    previousElevation = lighting.sun.position.y;
    previousSun = lighting.sun.intensity;
    previousMoon = lighting.moon.intensity;
  }
});

test("night atmosphere darkens gradually without changing day or golden-hour sky", () => {
  const { day, golden, evening } = LIVING_COMPANY_LIGHT_MODES;
  assert.deepEqual([day.skyTop, day.skyBottom, golden.skyTop, golden.skyBottom],
    [0x85aab1, 0xd6e1d6, 0x779caa, 0xe7c9a0]);
  const luminance = (hex: number) => {
    const color = new THREE.Color(hex);
    return .2126 * color.r + .7152 * color.g + .0722 * color.b;
  };
  assert.ok(luminance(evening.skyTop) < luminance(0x17283d));
  assert.ok(luminance(evening.skyBottom) < luminance(0x394b60));
  let previousNightWeight = 0;
  for (const hour of [18, 18.5, 19, 19.5, 20, 20.5, 21, 22]) {
    const { from, to, mix } = livingCompanyTimeBlend(hour / 24);
    const nightWeight = (from === "evening" ? 1 - mix : 0) + (to === "evening" ? mix : 0);
    assert.ok(nightWeight >= previousNightWeight && nightWeight <= 1);
    previousNightWeight = nightWeight;
  }
  assert.equal(previousNightWeight, 1);
});

test("reference night emissive and bloom anchors ramp from golden hour", () => {
  const { golden, evening } = LIVING_COMPANY_LIGHT_MODES;
  assert.deepEqual([golden.lamps, golden.emission, golden.screen, golden.screenLight, golden.bloom],
    [1, 1.3, 1.1, .45, .4]);
  assert.deepEqual([evening.lamps, evening.emission, evening.screen, evening.screenLight, evening.bloom],
    [11, 3, 4, 1.5, .65]);
  for (const key of ["lamps", "emission", "screen", "screenLight", "bloom"] as const) {
    let previous = golden[key] as number;
    for (const hour of [18.5, 19, 19.5, 20, 20.5, 21]) {
      const { mix } = livingCompanyTimeBlend(hour / 24);
      const value = THREE.MathUtils.lerp(golden[key], evening[key], hour === 21 ? 1 : mix);
      assert.ok(value >= previous);
      previous = value;
    }
    assert.equal(previous, evening[key]);
  }
});
