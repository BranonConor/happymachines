import * as THREE from "three";
import { floorPlantV01Art, floorPlantV02FoliageArt, floorPlantV02PotArt } from "./sprite-art-design";
import { createNormalizedSpriteDepthMaterial, createNormalizedSpriteMaterial } from "./sprite-normalization";

/** Rendering primitives scoped to the /design playground and its comparison fixtures. */
export function PixelArtProp(
  parent: THREE.Object3D, map: THREE.Texture, x: number, y: number, z: number,
  width: number, height: number, options: { castsShadow?: boolean; alphaTest?: number; emissive?: number;
    lighting?: "neutral" | "scene" | "stylized"; receiveShadow?: boolean; alphaTestedShadow?: boolean } = {},
) {
  const alphaTest = options.alphaTest ?? 0.38;
  const neutral = options.lighting === "neutral";
  const material = createNormalizedSpriteMaterial(map, {
    alphaTest,
    unlit: neutral,
    emissive: options.lighting === "stylized" ? 0xffffff : options.emissive,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = options.castsShadow ?? false;
  mesh.receiveShadow = options.receiveShadow ?? true;
  if (options.alphaTestedShadow !== false && mesh.castShadow) {
    mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(map, alphaTest);
  }
  parent.add(mesh);
  return mesh;
}

export type FloorPlantRevision = "baseline" | "plant-floor-v01" | "plant-floor-v02";

export function createFloorPlant(parent: THREE.Object3D, x: number, z: number, size: number,
  foliageMap: THREE.Texture, potMap: THREE.Texture,
  options: { revision?: FloorPlantRevision; candidateMap?: THREE.Texture;
    candidateFoliageMap?: THREE.Texture; candidatePotMap?: THREE.Texture } = {}) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  parent.add(group);
  if (options.revision === "plant-floor-v01") {
    const height = 1.52 * size;
    PixelArtProp(group, options.candidateMap ?? floorPlantV01Art(), 0, height / 2, 0.205 * size,
      height * (96 / 112), height, { castsShadow: true, alphaTest: 0.2 });
    return group;
  }
  if (options.revision === "plant-floor-v02") {
    const height = 1.52 * size;
    const width = height * (96 / 135);
    PixelArtProp(group, options.candidateFoliageMap ?? floorPlantV02FoliageArt(), 0, height / 2, 0.205 * size,
      width, height, { castsShadow: true, alphaTest: 0.2 });
    PixelArtProp(group, options.candidatePotMap ?? floorPlantV02PotArt(), 0, height / 2, 0.207 * size,
      width, height, { castsShadow: true, alphaTest: 0.2 });
    return group;
  }
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * size, 0.16 * size, 0.3 * size, 8),
    new THREE.MeshPhysicalMaterial({ color: 0xb98968, roughness: 0.86, clearcoat: 0.06 }));
  pot.position.set(0, 0.16 * size, 0); pot.castShadow = true; pot.receiveShadow = true; group.add(pot);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.235 * size, 0.22 * size, 0.055 * size, 8),
    new THREE.MeshStandardMaterial({ color: 0xe0c49a, roughness: 0.88 }));
  rim.position.set(0, 0.3 * size, 0); rim.castShadow = true; group.add(rim);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * size, 0.19 * size, 0.018 * size, 8),
    new THREE.MeshStandardMaterial({ color: 0x55473c, roughness: 0.88 }));
  soil.position.set(0, 0.331 * size, 0); group.add(soil);
  PixelArtProp(group, foliageMap, 0, 0.3 * size + 0.61 * size, 0,
    1.22 * size, 1.22 * size, { castsShadow: true, alphaTest: 0.2 });
  const potFace = new THREE.Mesh(new THREE.PlaneGeometry(0.68 * size, 0.46 * size),
    new THREE.MeshStandardMaterial({ map: potMap, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 1 }));
  potFace.position.set(0, 0.17 * size, 0.205 * size);
  potFace.castShadow = true; group.add(potFace);
  return group;
}
