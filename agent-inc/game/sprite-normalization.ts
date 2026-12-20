import * as THREE from "three";

/** Shared color, pixel-filtering, and alpha rules for authored sprites placed in the 3D scene. */
export function normalizeSpriteTexture(texture: THREE.Texture): THREE.Texture {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Builds a light-weight tangent normal from sprite alpha edges and painted value changes. */
export function createSpriteNormalMap(texture: THREE.Texture): THREE.CanvasTexture | null {
  const image = texture.image as CanvasImageSource & { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number };
  const width = image.width || image.naturalWidth || 0;
  const height = image.height || image.naturalHeight || 0;
  if (!width || !height) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(image, 0, 0, width, height);
    const source = context.getImageData(0, 0, width, height).data;
    const heights = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
      const offset = i * 4;
      const alpha = source[offset + 3] / 255;
      const luminance = (source[offset] * 0.2126 + source[offset + 1] * 0.7152 + source[offset + 2] * 0.0722) / 255;
      heights[i] = alpha * (0.72 + luminance * 0.28);
    }
    const output = context.createImageData(width, height);
    const heightAt = (x: number, y: number) => heights[
      Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))
    ];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = (heightAt(x - 1, y) - heightAt(x + 1, y)) * 0.9;
        const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * 0.9;
        const length = Math.sqrt(dx * dx + dy * dy + 1);
        const offset = (y * width + x) * 4;
        output.data[offset] = Math.round((dx / length * 0.5 + 0.5) * 255);
        output.data[offset + 1] = Math.round((dy / length * 0.5 + 0.5) * 255);
        output.data[offset + 2] = Math.round((1 / length * 0.5 + 0.5) * 255);
        output.data[offset + 3] = 255;
      }
    }
    context.putImageData(output, 0, 0);
    const normalMap = new THREE.CanvasTexture(canvas);
    normalMap.colorSpace = THREE.NoColorSpace;
    normalMap.flipY = texture.flipY;
    normalMap.magFilter = THREE.NearestFilter;
    normalMap.minFilter = THREE.NearestFilter;
    normalMap.generateMipmaps = false;
    normalMap.needsUpdate = true;
    return normalMap;
  } catch {
    return null;
  }
}

export function createNormalizedSpriteMaterial(
  texture: THREE.Texture,
  options: { alphaTest?: number; unlit?: boolean; emissive?: number; normalMap?: THREE.Texture | null } = {},
): THREE.Material {
  normalizeSpriteTexture(texture);
  const alphaTest = options.alphaTest ?? 0.38;
  if (options.unlit) {
    return new THREE.MeshBasicMaterial({ map: texture, alphaTest, side: THREE.DoubleSide });
  }
  const emissiveColor = options.emissive ? options.emissive : 0x000000;
  return new THREE.MeshStandardMaterial({
    map: texture,
    normalMap: options.normalMap ?? null,
    alphaTest,
    side: THREE.DoubleSide,
    roughness: 1,
    metalness: 0,
    emissive: emissiveColor,
    emissiveMap: options.emissive ? texture : null,
    emissiveIntensity: options.emissive ? 0.1 : 0,
  });
}

/** Rebinds an animated billboard frame and its matching light response together. */
export function setNormalizedSpriteFrame(
  material: THREE.MeshStandardMaterial,
  texture: THREE.Texture,
  normalMap: THREE.Texture | null,
): void {
  const normalMapPresenceChanged = (material.normalMap === null) !== (normalMap === null);
  normalizeSpriteTexture(texture);
  material.map = texture;
  material.normalMap = normalMap;
  if (normalMapPresenceChanged) material.needsUpdate = true;
}

/** Makes cutout shadows follow only the visible pixels in the RGBA sprite. */
export function createNormalizedSpriteDepthMaterial(
  texture: THREE.Texture,
  alphaTest = 0.38,
): THREE.MeshDepthMaterial {
  normalizeSpriteTexture(texture);
  return new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: texture,
    alphaTest,
    side: THREE.DoubleSide,
  });
}
