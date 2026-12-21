import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { writeGeneratedFileAtomically } from "./write-generated-file.mjs";

const root = new URL("../", import.meta.url);
const manifestPath = new URL("public/assets/hd2d/happymachines-assets/manifest.json", root);
const outputPath = new URL("agent-inc/game/sprite-catalog.generated.ts", root);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (!Number.isInteger(manifest.version) || !Array.isArray(manifest.assets)) {
  throw new Error("The HappyMachines sprite manifest must have an integer version and an assets array.");
}

function paeth(left, above, upperLeft) {
  const estimate = left + above - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const aboveDistance = Math.abs(estimate - above);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  return leftDistance <= aboveDistance && leftDistance <= upperLeftDistance ? left :
    aboveDistance <= upperLeftDistance ? above : upperLeft;
}

function inspectRgbaPng(bytes, id, width, height, frameGrid) {
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > bytes.length) throw new Error(`Sprite ${id} has a truncated PNG chunk.`);
    if (type === "IDAT") chunks.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset = end;
    if (type === "IEND") break;
  }
  if (bytes[24] !== 8 || bytes[25] !== 6) {
    throw new Error(`Sprite ${id} must be an 8-bit RGBA PNG for alpha validation.`);
  }
  const scanlines = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  if (scanlines.length !== (stride + 1) * height) {
    throw new Error(`Sprite ${id} has unexpected decoded PNG data size.`);
  }
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = scanlines[y * (stride + 1)];
    const row = y * stride;
    const source = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const raw = scanlines[source + x];
      const left = x >= 4 ? pixels[row + x - 4] : 0;
      const above = y > 0 ? pixels[row + x - stride] : 0;
      const upperLeft = y > 0 && x >= 4 ? pixels[row + x - stride - 4] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? above :
        filter === 3 ? Math.floor((left + above) / 2) : filter === 4 ? paeth(left, above, upperLeft) : undefined;
      if (predictor === undefined) throw new Error(`Sprite ${id} uses an unsupported PNG filter (${filter}).`);
      pixels[row + x] = raw + predictor;
    }
  }
  let minX = width; let minY = height; let maxX = -1; let maxY = -1; let visiblePixels = 0; let hasPartialAlpha = false;
  const frameVisiblePixels = frameGrid ? new Array(frameGrid.columns * frameGrid.rows).fill(0) : undefined;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const alpha = pixels[(y * width + x) * 4 + 3];
    if (alpha > 0) {
      visiblePixels++;
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      if (frameVisiblePixels) {
        const column = Math.floor(x / frameGrid.frameWidth);
        const row = Math.floor(y / frameGrid.frameHeight);
        frameVisiblePixels[row * frameGrid.columns + column]++;
      }
    }
    if (alpha !== 0 && alpha !== 255) hasPartialAlpha = true;
  }
  return { visiblePixels, boundsInclusive: maxX < 0 ? undefined : [minX, minY, maxX, maxY], hasPartialAlpha,
    hasTransparentPixels: visiblePixels !== width * height, frameVisiblePixels };
}

const ids = new Set();
const validationMetadata = new Map();
const assets = manifest.assets
  .filter((asset) => !(asset && typeof asset.id === "string" && asset.id.includes("generative-alternate")))
  .map(({ id, file, width, height, anchorPixels, category, status, sceneEligible, sceneBehavior, sha256, kind, frameGrid,
    source, method, anchorConvention, provenance, rgba, alphaMode, opaquePixels, boundsInclusive }) => {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || ids.has(id)) {
      throw new Error(`Invalid or duplicate sprite asset ID: ${String(id)}`);
    }
    ids.add(id);
    if (typeof file !== "string" || file.startsWith("/") || file.includes("\\") ||
        file.split("/").some((part) => !part || part === "." || part === "..") || !file.endsWith(".png")) {
      throw new Error(`Sprite ${id} must use a safe, relative PNG path.`);
    }
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 4096 || height > 4096) {
      throw new Error(`Sprite ${id} must have valid pixel dimensions between 1 and 4096.`);
    }
    if (anchorPixels !== undefined && (!Array.isArray(anchorPixels) || anchorPixels.length !== 2 ||
        anchorPixels.some((value) => typeof value !== "number" || !Number.isFinite(value)) ||
        anchorPixels[0] < 0 || anchorPixels[0] > width || anchorPixels[1] < 0 || anchorPixels[1] > height)) {
      throw new Error(`Sprite ${id} has an anchor outside its pixel bounds.`);
    }
    if (category !== undefined && typeof category !== "string") throw new Error(`Sprite ${id} has an invalid category.`);
    if (status !== undefined && typeof status !== "string") throw new Error(`Sprite ${id} has an invalid review status.`);
    if (source !== undefined && typeof source !== "string") throw new Error(`Sprite ${id} has an invalid source description.`);
    if (method !== undefined && typeof method !== "string") throw new Error(`Sprite ${id} has invalid build notes.`);
    if (anchorConvention !== undefined && typeof anchorConvention !== "string") throw new Error(`Sprite ${id} has an invalid anchor convention.`);
    if (provenance !== undefined && (!provenance || typeof provenance !== "object" ||
        !["pxl", "Pixel Lab"].includes(provenance.tool) || typeof provenance.parameters !== "string" ||
        !provenance.parameters.trim() || typeof provenance.prompt !== "string" || !provenance.prompt.trim() ||
        typeof provenance.createdAt !== "string" || !Number.isFinite(Date.parse(provenance.createdAt)) ||
        provenance.jobId !== undefined && (typeof provenance.jobId !== "string" || !provenance.jobId.trim()) ||
        provenance.tool === "Pixel Lab" && !((typeof provenance.jobId === "string" && provenance.jobId.trim()) ||
          (typeof provenance.characterId === "string" && provenance.characterId.trim())) ||
        provenance.characterId !== undefined && (typeof provenance.characterId !== "string" || !provenance.characterId.trim()))) {
      throw new Error(`Sprite ${id} has incomplete asset provenance.`);
    }
    if (alphaMode !== undefined && !["binary", "opaque"].includes(alphaMode)) {
      throw new Error(`Sprite ${id} has an invalid alpha mode.`);
    }
    validationMetadata.set(id, { rgba, alphaMode, opaquePixels, boundsInclusive });
    if (sceneEligible !== undefined && typeof sceneEligible !== "boolean") {
      throw new Error(`Sprite ${id} has an invalid scene eligibility flag.`);
    }
    if (sceneBehavior !== undefined && !["live-monitor", "floor-plant", "character-sheet", "live-completion-notice"].includes(sceneBehavior)) {
      throw new Error(`Sprite ${id} has an unsupported scene behavior: ${String(sceneBehavior)}.`);
    }
    if (sceneBehavior !== undefined && sceneEligible !== true) {
      throw new Error(`Sprite ${id} must be scene-eligible before it can declare a scene behavior.`);
    }
    if (sceneBehavior === "character-sheet" && (kind !== "spritesheet" || !frameGrid)) {
      throw new Error(`Character sprite ${id} must declare a spritesheet frame grid.`);
    }
    if (sha256 !== undefined && (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(sha256))) {
      throw new Error(`Sprite ${id} has an invalid SHA-256 digest.`);
    }
    if (kind === "spritesheet") {
      if (!frameGrid || !Number.isInteger(frameGrid.frameWidth) || !Number.isInteger(frameGrid.frameHeight) ||
          !Number.isInteger(frameGrid.columns) || !Number.isInteger(frameGrid.rows) ||
          frameGrid.frameWidth < 1 || frameGrid.frameHeight < 1 || frameGrid.columns < 1 || frameGrid.rows < 1 ||
          frameGrid.frameWidth * frameGrid.columns !== width || frameGrid.frameHeight * frameGrid.rows !== height) {
        throw new Error(`Sprite sheet ${id} must declare a frame grid that exactly matches its image dimensions.`);
      }
    } else if (frameGrid !== undefined) {
      throw new Error(`Sprite ${id} declares a frame grid but is not marked as a spritesheet.`);
    }
    return {
    id,
    file,
    width,
    height,
    ...(Array.isArray(anchorPixels) ? { anchorPixels } : {}),
    ...(typeof category === "string" ? { category } : {}),
    ...(typeof status === "string" ? { status } : {}),
    ...(typeof source === "string" ? { source } : {}),
    ...(typeof method === "string" ? { method } : {}),
    ...(typeof anchorConvention === "string" ? { anchorConvention } : {}),
    ...(sceneEligible === true ? { sceneEligible: true } : {}),
    ...(sceneBehavior ? { sceneBehavior } : {}),
    ...(typeof sha256 === "string" ? { sha256 } : {}),
    ...(provenance ? { provenance } : {}),
    ...(kind === "spritesheet" ? { kind, frameGrid } : {}),
    };
  })
  .sort((a, b) => a.id.localeCompare(b.id));

for (const asset of assets) {
  const { rgba, alphaMode, opaquePixels, boundsInclusive } = validationMetadata.get(asset.id);
  const bytes = await readFile(new URL(`public/assets/hd2d/happymachines-assets/${asset.file}`, root));
  const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(pngSignature) || bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`Sprite ${asset.id} is not a valid PNG with an IHDR header.`);
  }
  // Check the actual file, not only the manifest's declared dimensions. This
  // also ensures any authored pixel anchor is in bounds for the shipped image.
  const imageWidth = bytes.readUInt32BE(16);
  const imageHeight = bytes.readUInt32BE(20);
  if (imageWidth !== asset.width || imageHeight !== asset.height) {
    throw new Error(`Sprite ${asset.id} dimensions do not match its PNG (${asset.width}×${asset.height} in the manifest, ${imageWidth}×${imageHeight} in the file).`);
  }
  if (asset.sceneEligible && !asset.anchorPixels) {
    throw new Error(`Scene-eligible sprite ${asset.id} must define an anchorPixels point.`);
  }
  if (asset.sha256 && createHash("sha256").update(bytes).digest("hex") !== asset.sha256.toLowerCase()) {
    throw new Error(`Sprite ${asset.id} no longer matches its manifest SHA-256 digest; review and update the manifest deliberately.`);
  }
  if (rgba !== undefined && rgba !== true) throw new Error(`Sprite ${asset.id} must declare RGBA when color format metadata is present.`);
  const alpha = inspectRgbaPng(bytes, asset.id, imageWidth, imageHeight, asset.frameGrid);
  if (opaquePixels !== undefined && alpha.visiblePixels !== opaquePixels) {
    throw new Error(`Sprite ${asset.id} visible-pixel count does not match the manifest (${alpha.visiblePixels} decoded, ${opaquePixels} declared).`);
  }
  if (boundsInclusive !== undefined && JSON.stringify(alpha.boundsInclusive) !== JSON.stringify(boundsInclusive)) {
    throw new Error(`Sprite ${asset.id} visible-pixel bounds do not match the manifest (${JSON.stringify(alpha.boundsInclusive)} decoded, ${JSON.stringify(boundsInclusive)} declared).`);
  }
  if (alphaMode === "binary" && alpha.hasPartialAlpha) {
    throw new Error(`Sprite ${asset.id} declares binary alpha but contains partially transparent pixels.`);
  }
  if (alphaMode === "opaque" && alpha.hasTransparentPixels) {
    throw new Error(`Sprite ${asset.id} declares opaque alpha but contains transparent pixels.`);
  }
  if (alpha.frameVisiblePixels?.some((visiblePixels) => visiblePixels === 0)) {
    const emptyFrames = alpha.frameVisiblePixels.flatMap((visiblePixels, index) => visiblePixels === 0 ? [index] : []);
    throw new Error(`Sprite sheet ${asset.id} contains empty frame${emptyFrames.length === 1 ? "" : "s"}: ${emptyFrames.join(", ")}.`);
  }
}

const contents = `/** Generated from public/assets/hd2d/happymachines-assets/manifest.json. Do not edit by hand. */\n` +
  `export const SPRITE_CATALOG_VERSION = ${JSON.stringify(manifest.version)} as const;\n` +
  `export const SPRITE_CATALOG = ${JSON.stringify(assets, null, 2)} as const;\n`;
if (process.argv.includes("--check")) {
  let current = "";
  try { current = await readFile(outputPath, "utf8"); }
  catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  if (current !== contents) {
    throw new Error("Generated sprite catalog is stale. Run `npm run world:generate` and commit the generated file.");
  }
  console.log(`Sprite catalog is current (${assets.length} entries, ${assets.filter((asset) => asset.sceneEligible).length} scene-eligible); PNG pixels, alpha, anchors, and declared frame grids validated.`);
} else {
  await writeGeneratedFileAtomically(outputPath, contents);
  console.log(`Generated shared sprite catalog with ${assets.length} entries (${assets.filter((asset) => asset.sceneEligible).length} scene-eligible); PNG dimensions, decoded alpha bounds, alpha mode, anchors, frame grids and populated animation frames, and recorded SHA-256 digests validated.`);
}
