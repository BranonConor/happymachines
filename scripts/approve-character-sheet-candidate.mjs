import { createHash, randomUUID } from "node:crypto";
import { open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectRgbaPng } from "./png-inspection.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
const manifestPath = path.join(assetRoot, "manifest.json");

/** Promote a renderer-reviewed character sheet through the dedicated content gate. */
export async function approveCharacterSheetCandidate({ id, reviewNotes, manifestFile = manifestPath,
  assetDirectory = assetRoot, refreshCatalog = () => import("./generate-sprite-catalog.mjs") }) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    throw new Error("Asset ID must use lowercase letters, numbers, and hyphens.");
  }
  if (typeof reviewNotes !== "string" || !reviewNotes.trim() || reviewNotes.length > 2000) {
    throw new Error("Record the renderer review evidence before approving a character sheet.");
  }

  const lockPath = `${manifestFile}.candidate.lock`;
  const nextManifestPath = `${manifestFile}.${randomUUID()}.tmp`;
  const restorePath = `${manifestFile}.${randomUUID()}.restore`;
  let lock;
  let ownsLock = false;
  let original;
  try {
    lock = await open(lockPath, "wx");
    ownsLock = true;
    original = await readFile(manifestFile);
    const manifest = JSON.parse(original.toString("utf8"));
    if (!manifest || !Array.isArray(manifest.assets) || !Number.isInteger(manifest.version)) {
      throw new Error("The sprite manifest is invalid.");
    }
    const index = manifest.assets.findIndex(asset => asset?.id === id);
    if (index < 0) throw new Error(`Character sheet candidate "${id}" was not found.`);
    const asset = manifest.assets[index];
    if (asset.sceneEligible === true) throw new Error(`Character sheet "${id}" is already approved for scene use.`);
    if (!String(asset.status ?? "").toLowerCase().includes("review candidate")) {
      throw new Error(`Character sheet "${id}" is not marked as a review candidate.`);
    }
    if (asset.category !== "characters" || asset.kind !== "spritesheet" || asset.sceneBehavior !== undefined) {
      throw new Error("Dedicated character-sheet approval only accepts unapproved character spritesheets.");
    }
    if (typeof asset.file !== "string" || !asset.file.startsWith("candidates/") ||
        asset.file.includes("\\") || asset.file.split("/").some(part => !part || part === "." || part === "..")) {
      throw new Error("Only imported character candidate files can be approved.");
    }
    const grid = asset.frameGrid;
    if (!grid || !Number.isInteger(grid.frameWidth) || !Number.isInteger(grid.frameHeight) ||
        !Number.isInteger(grid.columns) || !Number.isInteger(grid.rows) ||
        grid.frameWidth < 1 || grid.frameHeight < 1 || grid.columns < 1 || grid.rows < 1 ||
        grid.frameWidth * grid.columns !== asset.width || grid.frameHeight * grid.rows !== asset.height) {
      throw new Error("Character sheet frame grid must exactly match its image dimensions.");
    }
    if (typeof asset.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(asset.sha256)) {
      throw new Error("Character sheet candidate must have a recorded SHA-256 digest.");
    }

    const [imagePath, realAssetDirectory] = await Promise.all([
      realpath(path.resolve(assetDirectory, asset.file)), realpath(assetDirectory),
    ]);
    const relativePath = path.relative(realAssetDirectory, imagePath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      throw new Error("Character candidate file path escapes the asset folder.");
    }
    const image = await readFile(imagePath);
    if (createHash("sha256").update(image).digest("hex") !== asset.sha256.toLowerCase()) {
      throw new Error("Character candidate changed since it was reviewed; import and review it again before approval.");
    }
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (image.length < 24 || !image.subarray(0, 8).equals(signature) || image.toString("ascii", 12, 16) !== "IHDR") {
      throw new Error("Character candidate image is not a valid PNG.");
    }
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    if (width !== asset.width || height !== asset.height) {
      throw new Error("Character candidate image dimensions do not match its manifest entry.");
    }
    const pixels = inspectRgbaPng(image, id, width, height, grid);
    if (pixels.hasPartialAlpha) throw new Error("Character sprite sheets must use binary alpha.");
    if (!pixels.frameVisiblePixels || pixels.frameVisiblePixels.some(count => count === 0)) {
      throw new Error("Every character sheet frame must contain visible pixels.");
    }

    const anchorPixels = [Math.floor(grid.frameWidth / 2), grid.frameHeight];
    const priorMethod = (asset.method ?? "Character sheet")
      .replace(/Review-only; not approved for scene use\.?/gi, "").trim();
    const approvedAsset = {
      ...asset,
      anchorPixels,
      anchorConvention: "Per-frame bottom-center ground anchor; top-left pixel origin",
      status: "approved for authored character packs",
      sceneEligible: true,
      sceneBehavior: "character-sheet",
      rgba: true,
      alphaMode: "binary",
      opaquePixels: pixels.visiblePixels,
      boundsInclusive: pixels.boundsInclusive,
      method: `${priorMethod} ${reviewNotes.trim()}`.trim(),
    };
    manifest.assets[index] = approvedAsset;
    await writeFile(nextManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    await rename(nextManifestPath, manifestFile);
    try {
      await refreshCatalog();
    } catch (error) {
      await writeFile(restorePath, original, { flag: "wx" });
      await rename(restorePath, manifestFile);
      throw new Error(`Character approval was rolled back because the catalog could not be regenerated. ${error instanceof Error ? error.message : String(error)}`);
    }
    return approvedAsset;
  } finally {
    await rm(nextManifestPath, { force: true });
    await rm(restorePath, { force: true });
    await lock?.close();
    if (ownsLock) await rm(lockPath, { force: true });
  }
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key === "--help" || key === "-h") return { help: true };
    if (key !== "--id" && key !== "--review-notes") throw new Error(`Unknown option: ${key}`);
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`${key} needs a value.`);
    options[key === "--id" ? "id" : "reviewNotes"] = value;
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write("Approve one renderer-reviewed character sheet for authored packs. The fixed per-frame anchor, file digest, frame grid, alpha, and visible frames are validated before the catalog changes.\n\n" +
      "Usage: npm run world:character-asset-approve -- --id <candidate-id> --review-notes <renderer evidence>\n");
    return;
  }
  if (!options.id || !options.reviewNotes) throw new Error("Both --id and --review-notes are required.");
  const asset = await approveCharacterSheetCandidate(options);
  process.stdout.write(`Approved ${asset.id} for authored character packs at ${asset.anchorPixels.join(",")}; the catalog is refreshed.\n`);
}

const invokedPath = process.argv[1] ? await realpath(process.argv[1]).catch(() => "") : "";
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; });
}
