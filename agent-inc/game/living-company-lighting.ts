import * as THREE from "three";
import type { LivingCompanyWindow } from "./living-company-buildings";

export type LivingCompanyLightMode = "day" | "golden" | "evening";

const MODES = {
  day: { sun: 0xffe0aa, power: 4.3, ambient: 1.3, position: [-32, 52, -96],
    skyTop: 0x85aab1, skyBottom: 0xd6e1d6, cloud: 0xe7efed, cloudOpacity: .43, lamps: 0, emission: .5,
    screen: 1.3, screenLight: .55, bloom: .18, pool: .24 },
  golden: { sun: 0xffb166, power: 11, ambient: 1.05, position: [-32, 28, -96],
    skyTop: 0x779caa, skyBottom: 0xe7c9a0, cloud: 0xe9d5bd, cloudOpacity: .43, lamps: 1, emission: 1.3,
    screen: 1.1, screenLight: .45, bloom: .4, pool: .3 },
  evening: { sun: 0x9ab5eb, power: 1.15, ambient: .38, position: [48, 60, 88],
    skyTop: 0x0c1828, skyBottom: 0x26374a, cloud: 0x71879f, cloudOpacity: .68, lamps: 11, emission: 3,
    screen: 4, screenLight: 1.5, bloom: .65, pool: 0 },
} as const;

export function livingCompanyTimeBlend(time: number): { from: LivingCompanyLightMode; to: LivingCompanyLightMode; mix: number } {
  const hour = ((time % 1 + 1) % 1) * 24;
  const transition = (from: LivingCompanyLightMode, to: LivingCompanyLightMode, start: number, end: number) => {
    const t = THREE.MathUtils.clamp((hour - start) / (end - start), 0, 1);
    return { from, to, mix: t * t * (3 - 2 * t) };
  };
  if (hour < 5) return transition("evening", "evening", 0, 5);
  if (hour < 9) return transition("evening", "day", 5, 9);
  if (hour < 16) return transition("day", "day", 9, 16);
  if (hour < 18) return transition("day", "golden", 16, 18);
  if (hour < 21) return transition("golden", "evening", 18, 21);
  return transition("evening", "evening", 21, 24);
}

/** Reference island lighting; the caller owns the group and any window meshes. */
export function createLivingCompanyLighting(windows: readonly LivingCompanyWindow[]) {
  const group = new THREE.Group();
  const hemisphere = new THREE.HemisphereLight(0xd6e8df, 0x4c5541, 2);
  const sun = new THREE.DirectionalLight(0xffedc4, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: .5, far: 160 });
  sun.shadow.bias = -.0004;
  const moon = new THREE.DirectionalLight(MODES.evening.sun, 0);
  moon.position.set(...MODES.evening.position);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: .5, far: 160 });
  moon.shadow.bias = -.0004;
  const bounce = new THREE.DirectionalLight(0xffc48b, 0);
  bounce.position.set(12, 12, 16);
  group.add(hemisphere, sun, moon, bounce);

  const setBlend = (from: LivingCompanyLightMode, to: LivingCompanyLightMode, mix: number) => {
    const a = MODES[from], b = MODES[to];
    const value = (key: "power" | "ambient" | "pool") => THREE.MathUtils.lerp(a[key], b[key], mix);
    const color = (target: THREE.Color, first: number, second: number) => target.setHex(first).lerp(new THREE.Color(second), mix);
    if (from === "golden" && to === "evening") {
      sun.color.setHex(MODES.golden.sun);
      sun.position.set(-32, THREE.MathUtils.lerp(28, .5, mix), -96);
      sun.intensity = MODES.golden.power * (1 - mix) ** 2;
      moon.intensity = MODES.evening.power * mix ** 2;
    } else if (from === "evening" && to === "day") {
      sun.color.setHex(MODES.day.sun);
      sun.position.set(-32, THREE.MathUtils.lerp(.5, 52, mix), -96);
      sun.intensity = MODES.day.power * mix ** 2;
      moon.intensity = MODES.evening.power * (1 - mix) ** 2;
    } else {
      sun.color.setHex(a.sun).lerp(new THREE.Color(b.sun), mix);
      sun.intensity = from === "evening" ? 0 : value("power");
      sun.position.set(a.position[0], a.position[1], a.position[2])
        .lerp(new THREE.Vector3(b.position[0], b.position[1], b.position[2]), mix);
      moon.intensity = from === "evening" ? MODES.evening.power : 0;
    }
    sun.castShadow = sun.intensity > 0;
    moon.castShadow = moon.intensity > 0;
    hemisphere.intensity = value("ambient");
    color(hemisphere.color, from === "golden" ? 0xc1d4e0 : 0xd6e8df, to === "golden" ? 0xc1d4e0 : 0xd6e8df);
    color(hemisphere.groundColor, from === "golden" ? 0x586579 : 0x4c5541, to === "golden" ? 0x586579 : 0x4c5541);
    bounce.intensity = THREE.MathUtils.lerp(from === "golden" ? .45 : 0, to === "golden" ? .45 : 0, mix);
    for (const window of windows) {
      const { x, z, bottom, top, width, roomWidth, front, projection, pool, pane } = window;
      const vertices = pool.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (const [index, y, side] of [[0, bottom, -1], [1, bottom, 1], [2, top, -1], [3, top, 1]] as const) {
        const fall = (y - .57) / sun.position.y * projection;
        vertices.setXYZ(index, THREE.MathUtils.clamp(x + side * width / 2 - sun.position.x * fall,
          x - roomWidth / 2 + .12, x + roomWidth / 2 - .12), .571,
        THREE.MathUtils.clamp(z - sun.position.z * fall, z + .12, front));
      }
      vertices.needsUpdate = true;
      pool.geometry.computeBoundingSphere();
      pool.material.opacity = value("pool");
      pool.material.color.copy(sun.color);
      color(pane.color, from === "evening" ? 0x4c6580 : 0xb7d2ba, to === "evening" ? 0x4c6580 : 0xb7d2ba);
    }
    sun.shadow.needsUpdate = true;
    moon.shadow.needsUpdate = true;
  };
  const setMode = (mode: LivingCompanyLightMode) => setBlend(mode, mode, 0);
  setMode("day");
  return { group, hemisphere, sun, moon, bounce, setMode, setBlend };
}

export { MODES as LIVING_COMPANY_LIGHT_MODES };
