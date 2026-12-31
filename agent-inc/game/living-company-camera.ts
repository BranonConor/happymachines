import * as THREE from "three";

const INITIAL_OFFSET = new THREE.Vector3(19, 21, 28);
const INITIAL_POLAR = new THREE.Spherical().setFromVector3(INITIAL_OFFSET).phi;
const MAX_POLAR = 1.29;

/** Match the approved island's orthographic view without owning a renderer. */
export function createLivingCompanyCamera(): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-12, 12, 9, -9, .1, 150);
  camera.position.copy(INITIAL_OFFSET).add(new THREE.Vector3(0, .8, 0));
  camera.lookAt(0, .8, 0);
  return camera;
}

/** OrbitControls' orthographic, ground-plane pan used by the approved reference. */
export function livingCompanyPan(camera: THREE.OrthographicCamera, dx: number, dy: number,
  width: number, height: number): THREE.Vector3 {
  camera.updateMatrix();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  const up = new THREE.Vector3().crossVectors(camera.up, right);
  return right.multiplyScalar(-dx * (camera.right - camera.left) / camera.zoom / width)
    .addScaledVector(up, dy * (camera.top - camera.bottom) / camera.zoom / height);
}

export function resizeLivingCompanyCamera(camera: THREE.OrthographicCamera, width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError("Living company camera requires a positive viewport.");
  }
  const aspect = width / height;
  const polar = new THREE.Spherical().setFromVector3(camera.position.clone().sub(cameraTarget(camera))).phi;
  const overheadFit = 1 + 1.1 * Math.max(0, Math.cos(polar) - Math.cos(INITIAL_POLAR));
  const vertical = Math.max(19.5, 26 / aspect) * overheadFit;
  camera.left = -vertical * aspect / 2;
  camera.right = vertical * aspect / 2;
  camera.top = vertical / 2 - 1;
  camera.bottom = -vertical / 2 - 1;
  camera.updateProjectionMatrix();
}

function cameraTarget(camera: THREE.OrthographicCamera): THREE.Vector3 {
  return camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(INITIAL_OFFSET.length()));
}

/** Tilt in the approved angular range while preserving target, distance and azimuth. */
export function tiltLivingCompanyCamera(camera: THREE.OrthographicCamera, amount: number): void {
  if (!Number.isFinite(amount)) throw new RangeError("Living company camera tilt must be finite.");
  const target = cameraTarget(camera);
  const offset = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
  offset.phi = THREE.MathUtils.lerp(INITIAL_POLAR, MAX_POLAR, THREE.MathUtils.clamp(amount, 0, 1));
  camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(offset));
  camera.lookAt(target);
}
