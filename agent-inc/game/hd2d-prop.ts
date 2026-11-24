import * as THREE from "three";
import { loadApprovedSpriteManifest, loadApprovedSpriteTexture, type ApprovedSpriteAsset } from "./asset-registry";
import { PixelArtProp } from "./sprite-preview";

export type HD2DAssetId = "floor-plant-01" | "office-monstera-01";

/** Runtime metadata mirrors the authored extraction manifest; source PNGs stay untouched. */
export const HD2D_ASSETS: Record<HD2DAssetId, {
  src: string;
  width: number;
  height: number;
  anchor: readonly [number, number];
  alphaMode: "binary";
}> = {
  "floor-plant-01": {
    src: "/assets/hd2d/happymachines-assets/plants/floor-plant-01.png",
    width: 94,
    height: 130,
    anchor: [48 / 94, 119 / 130],
    alphaMode: "binary",
  },
  "office-monstera-01": {
    src: "/assets/hd2d/happymachines-assets/plants/office-monstera-01.png",
    width: 109,
    height: 117,
    anchor: [0.5, 114 / 117],
    alphaMode: "binary",
  },
};

export async function loadHD2DTexture(id: HD2DAssetId): Promise<THREE.Texture> {
  const { texture } = await loadApprovedSpriteTexture(id);
  return texture;
}

export { loadApprovedSpriteManifest };

/** Place one authored PNG as a fixed-angle world sprite, aligned by its manifest anchor. */
export function HD2DProp(parent: THREE.Object3D, source: ApprovedSpriteAsset | HD2DAssetId, texture: THREE.Texture,
  position: readonly [number, number, number], worldHeight: number,
  options: { lighting?: "neutral" | "scene"; castShadow?: boolean; receiveShadow?: boolean } = {}) {
  const asset: ApprovedSpriteAsset = typeof source === "string" ? {
    id: source,
    file: HD2D_ASSETS[source].src.replace("/assets/hd2d/happymachines-assets/", ""),
    width: HD2D_ASSETS[source].width,
    height: HD2D_ASSETS[source].height,
    anchorPixels: [HD2D_ASSETS[source].anchor[0] * HD2D_ASSETS[source].width,
      HD2D_ASSETS[source].anchor[1] * HD2D_ASSETS[source].height],
  } : source;
  const worldWidth = worldHeight * asset.width / asset.height;
  const [anchorPixelX, anchorPixelY] = asset.anchorPixels ?? [asset.width / 2, asset.height];
  const anchorX = anchorPixelX / asset.width;
  const anchorY = anchorPixelY / asset.height;
  const neutral = options.lighting === "neutral";
  // Keep a direct, neutral-sprite comparison mode for art review without
  // changing the production scene's geometry or simulation state.
  const spriteLighting = new URLSearchParams(window.location.search).get("spriteLighting");
  const lighting = options.lighting ?? (spriteLighting === "legacy" ? "neutral" : "scene");
  const mesh = PixelArtProp(parent, texture,
    position[0] + (0.5 - anchorX) * worldWidth,
    position[1] + (anchorY - 0.5) * worldHeight,
    position[2], worldWidth, worldHeight,
    { lighting: neutral ? "neutral" : lighting, alphaTest: 0.1,
      castsShadow: options.castShadow, receiveShadow: options.receiveShadow, alphaTestedShadow: true });
  return mesh;
}
