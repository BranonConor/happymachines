import * as THREE from "three";
import type { LivingCompanyWindow } from "./living-company-buildings";

export type LivingCompanyLightMode = "day" | "golden" | "evening";

const MODES = {
  day: { sun: 0xffe0aa, power: 4.3, ambient: 1.3, position: [-32, 52, -96] },
  golden: { sun: 0xffb166, power: 11, ambient: 1.05, position: [-32, 28, -96] },
  evening: { sun: 0x9ab5eb, power: 1.15, ambient: .38, position: [48, 60, 88] },
} as const;

/** Reference island lighting; the caller owns the group and any window meshes. */
export function createLivingCompanyLighting(windows: readonly LivingCompanyWindow[]) {
  const group = new THREE.Group();
  const hemisphere = new THREE.HemisphereLight(0xd6e8df, 0x4c5541, 2);
  const sun = new THREE.DirectionalLight(0xffedc4, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: .5, far: 160 });
  sun.shadow.bias = -.0004;
  const bounce = new THREE.DirectionalLight(0xffc48b, 0);
  bounce.position.set(12, 12, 16);
  group.add(hemisphere, sun, bounce);

  const setMode = (mode: LivingCompanyLightMode) => {
    const settings = MODES[mode];
    sun.color.setHex(settings.sun);
    sun.intensity = settings.power;
    sun.position.set(settings.position[0], settings.position[1], settings.position[2]);
    hemisphere.intensity = settings.ambient;
    hemisphere.color.setHex(mode === "golden" ? 0xc1d4e0 : 0xd6e8df);
    hemisphere.groundColor.setHex(mode === "golden" ? 0x586579 : 0x4c5541);
    bounce.intensity = mode === "golden" ? .45 : 0;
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
      pool.material.opacity = mode === "evening" ? 0 : mode === "golden" ? .3 : .24;
      pool.material.color.setHex(settings.sun);
      pane.color.setHex(mode === "evening" ? 0x4c6580 : 0xb7d2ba);
    }
    sun.shadow.needsUpdate = true;
  };
  setMode("day");
  return { group, hemisphere, sun, bounce, setMode };
}
