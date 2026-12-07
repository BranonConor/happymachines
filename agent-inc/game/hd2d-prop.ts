import * as THREE from "three";
import { loadApprovedSpriteManifest, loadApprovedSpriteTexture, type ApprovedSpriteAsset } from "./asset-registry";
import { PixelArtProp } from "./sprite-preview";

/** Load any scene-approved catalog sprite; art metadata lives in the shared manifest. */
export async function loadHD2DTexture(id: string): Promise<THREE.Texture> {
  const { texture } = await loadApprovedSpriteTexture(id);
  return texture;
}

export { loadApprovedSpriteManifest };

/** Place one authored PNG as a fixed-angle world sprite, aligned by its manifest anchor. */
export function HD2DProp(parent: THREE.Object3D, asset: ApprovedSpriteAsset, texture: THREE.Texture,
  position: readonly [number, number, number], worldHeight: number,
  options: { lighting?: "neutral" | "scene"; castShadow?: boolean; receiveShadow?: boolean } = {}) {
  if (asset.sceneEligible !== true || !Number.isFinite(asset.width) || asset.width <= 0 ||
      !Number.isFinite(asset.height) || asset.height <= 0 ||
      !position.every(Number.isFinite) || !Number.isFinite(worldHeight) || worldHeight <= 0) {
    throw new RangeError(`HD-2D prop ${asset.id} needs a scene-approved asset and finite positive dimensions.`);
  }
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
