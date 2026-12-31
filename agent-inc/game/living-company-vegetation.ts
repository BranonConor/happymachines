import * as THREE from "three";

const AZIMUTH = Math.atan2(19, 28);
const PLACEMENTS = [
  [-9, 4.9, 0], [-8.1, 5.3, 1], [-7.1, 5.5, 3], [-6, 5.2, 9], [-5, 5.4, 13],
  [-6.6, 3.2, 2], [-5.4, 3.1, 0], [-4.3, 3.2, 1], [-3.1, 3.8, 3],
  [2.4, 5.4, 0], [3.4, 5.9, 3], [4.6, 6.3, 13], [5.9, 6.3, 9], [7, 6.2, 1], [8.2, 6, 3],
  [3.5, 3.8, 2], [4.5, 3.2, 0], [7.6, 3, 9], [8.8, 3.4, 1],
  [-9, -.3, 9], [-8.7, .8, 1], [8.9, -.4, 0], [8.7, 1, 13],
] as const;

export type LivingCompanyVegetation = {
  group: THREE.Group;
  planes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
};

/** Place the reference vegetation using textures owned by the caller. */
export function createLivingCompanyVegetation(
  tree: THREE.Texture,
  landscape: ReadonlyMap<number, THREE.Texture>,
): LivingCompanyVegetation {
  for (const [, , index] of PLACEMENTS) {
    if (!landscape.has(index)) throw new Error(`Missing living company landscape texture ${index}.`);
  }
  const group = new THREE.Group();
  const planes: LivingCompanyVegetation["planes"] = [];
  const sprite = (texture: THREE.Texture, x: number, y: number, z: number, width: number, height: number) => {
    const geometry = new THREE.PlaneGeometry(width, height);
    geometry.translate(0, .5 * height, 0);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: texture, alphaTest: .5, side: THREE.DoubleSide,
    }));
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, map: texture, alphaTest: .5, side: THREE.DoubleSide,
    });
    mesh.position.set(x, y, z);
    mesh.rotation.order = "YXZ";
    mesh.rotation.y = AZIMUTH;
    mesh.castShadow = true;
    group.add(mesh);
    planes.push(mesh);
  };
  sprite(tree, -8.1, .2, 4.2, 4.4, 4.4);
  for (const [x, z, index] of PLACEMENTS) sprite(landscape.get(index)!, x, .22, z, 1.2, 1.2);
  return { group, planes };
}

/** Keep sprite-plane lean in step with the reference camera tilt. */
export function tiltLivingCompanyVegetation(vegetation: LivingCompanyVegetation, polar: number): void {
  if (!Number.isFinite(polar)) throw new RangeError("Living company vegetation requires a finite camera angle.");
  const lean = THREE.MathUtils.lerp(.30, Math.PI / 2 - 1.17,
    THREE.MathUtils.clamp((polar - .45) / (1.17 - .45), 0, 1));
  vegetation.planes.forEach(plane => { plane.rotation.x = -lean; });
}
