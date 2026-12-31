import * as THREE from "three";

// The island outline and rock strata are extracted from the approved
// c2ac0898d48dc4688b362ba810554c98266fed33 campus experiment.
const PERIMETER: readonly (readonly [number, number])[] = [
  [-10.2, -8.2], [-7, -8.5], [-3.4, -8.1], [.3, -8.4], [4, -8.1], [7.6, -8.5], [10.3, -8.2],
  [10.5, -5.5], [10.1, -3], [10.5, -.4], [10.2, 2.4], [10.6, 5.1], [10.2, 8.2],
  [7.6, 8.7], [5.3, 8.1], [2.5, 8.5], [-.2, 8.1], [-3, 8.6], [-5.7, 8.2], [-8.2, 8.5], [-10.3, 8.1],
  [-10.5, 5.3], [-10.1, 2.7], [-10.5, 0], [-10.2, -2.8], [-10.6, -5.4],
];

const ROCK_RINGS = [
  { y: .03, scale: 1 }, { y: -1.2, scale: .99 }, { y: -2.2, scale: .96 },
  { y: -3.2, scale: .90 }, { y: -4.1, scale: .87 }, { y: -5.3, scale: .82 },
  { y: -7.0, scale: .68 }, { y: -8.1, scale: .42 }, { y: -8.6, scale: .13 },
] as const;

export type LivingCompanyTerrainMaterials = {
  rock: THREE.Material;
  grass: THREE.Material;
  moss: THREE.Material;
};

/** Create only geometry; the existing World owns the scene, camera and renderer. */
export function createLivingCompanyTerrain(materials: LivingCompanyTerrainMaterials): {
  group: THREE.Group;
  cliff: THREE.Mesh;
  occluders: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const positions: number[] = [];
  const uvs: number[] = [];
  const point = (index: number, ring: number): [number, number, number] => {
    const [x, z] = PERIMETER[index]!;
    const layer = ROCK_RINGS[ring]!;
    const rough = ring === 0 ? 1 : 1 + .06 * Math.sin(index * 9.7 + ring * 2.1);
    return [x * layer.scale * rough, layer.y + (ring === 0 ? 0 : .23 * Math.sin(index * 5.3 + ring)),
      z * layer.scale * rough];
  };
  for (let ring = 0; ring < ROCK_RINGS.length - 1; ring++) {
    for (let index = 0; index < PERIMETER.length; index++) {
      const next = (index + 1) % PERIMETER.length;
      const a = point(index, ring), b = point(next, ring), c = point(index, ring + 1), d = point(next, ring + 1);
      const front = Math.abs(PERIMETER[index]![1]) > Math.abs(PERIMETER[index]![0]) * .72 &&
        Math.abs(PERIMETER[next]![1]) > Math.abs(PERIMETER[next]![0]) * .72;
      for (const vertex of [a, b, c, b, d, c]) {
        positions.push(...vertex);
        uvs.push((front ? vertex[0] : vertex[2]) * .5, vertex[1] * .5);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const cliff = new THREE.Mesh(geometry, materials.rock);
  cliff.castShadow = true;
  cliff.receiveShadow = true;
  group.add(cliff);

  const shape = new THREE.Shape();
  PERIMETER.forEach(([x, z], index) => index ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const ground = new THREE.Mesh(new THREE.ShapeGeometry(shape), materials.grass);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = .03;
  ground.receiveShadow = true;
  group.add(ground);
  const occluders: THREE.Mesh[] = [cliff, ground];
  for (const [x, y, z, width, depth] of [
    [-6.4, -1.5, 8, 1.3, .24], [-1.3, -2.3, 7.45, 1.1, .22], [5.3, -1.3, 8.05, 1.2, .22],
    [9.6, -2, 4, .22, 1.1], [9.3, -3, -1, .22, 1.0],
  ] as const) {
    const ledge = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), materials.rock);
    ledge.scale.set(width, .22, depth);
    ledge.position.set(x, y, z);
    ledge.castShadow = true;
    ledge.receiveShadow = true;
    const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), materials.moss);
    moss.scale.set(width * .72, .08, depth * .75);
    moss.position.set(x, y + .22, z);
    group.add(ledge, moss);
    occluders.push(ledge, moss);
  }
  return { group, cliff, occluders };
}
