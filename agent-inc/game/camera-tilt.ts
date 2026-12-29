import * as THREE from "three";

export function tiltedCameraPosition(
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  amount: number,
): [number, number, number] {
  const [x, y, z] = position;
  if (amount <= 0) return [x, y, z];
  const dx = x - target[0], dy = y - target[1], dz = z - target[2];
  const horizontal = Math.hypot(dx, dz);
  const distance = Math.hypot(horizontal, dy);
  if (!distance || !horizontal) return [x, y, z];
  const initialAngle = Math.atan2(dy, horizontal);
  const lowerAngle = Math.min(initialAngle, Math.PI / 10);
  const angle = initialAngle + (lowerAngle - initialAngle) * Math.max(0, Math.min(1, amount));
  const scale = distance * Math.cos(angle) / horizontal;
  return [target[0] + dx * scale, target[1] + distance * Math.sin(angle), target[2] + dz * scale];
}

/** Fit a bounded cutaway at its authored camera pose without clipping its near corners. */
export function spatialOverviewFieldOfView(
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  bounds: { halfWidth: number; back: number; front: number; height: number },
  aspect: number,
  minimum: number,
): number {
  const camera = new THREE.PerspectiveCamera(minimum, aspect, 0.1, 100);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  let tangent = Math.tan(THREE.MathUtils.degToRad(minimum / 2));
  for (const x of [-bounds.halfWidth, bounds.halfWidth]) {
    for (const y of [0, bounds.height]) {
      for (const z of [bounds.back, bounds.front]) {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
        if (point.z >= -camera.near) throw new RangeError("Spatial overview extends behind the camera.");
        tangent = Math.max(tangent, Math.abs(point.y / point.z) * 1.08, Math.abs(point.x / point.z) * 1.08 / aspect);
      }
    }
  }
  return THREE.MathUtils.radToDeg(2 * Math.atan(tangent));
}
