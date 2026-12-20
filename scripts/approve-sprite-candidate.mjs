import { createHash, randomUUID } from "node:crypto";
import { open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
const manifestPath = path.join(assetRoot, "manifest.json");

/** Approve one reviewed generic sprite. The caller must choose its ground-contact pixel. */
export async function approveSpriteCandidate({ id, anchorPixels, manifestFile = manifestPath, assetDirectory = assetRoot,
  refreshCatalog = () => import("./generate-sprite-catalog.mjs") }) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    throw new Error("Asset ID must use lowercase letters, numbers, and hyphens.");
  }
  if (!Array.isArray(anchorPixels) || anchorPixels.length !== 2 ||
      anchorPixels.some(value => typeof value !== "number" || !Number.isFinite(value))) {
    throw new Error("Choose the ground-contact anchor as two pixel coordinates, such as --anchor 21,60.");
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
    if (index < 0) throw new Error(`Sprite candidate "${id}" was not found.`);
    const asset = manifest.assets[index];
    if (asset.sceneEligible === true) throw new Error(`Sprite "${id}" is already approved for scene use.`);
    if (!String(asset.status ?? "").toLowerCase().includes("review candidate")) {
      throw new Error(`Sprite "${id}" is not marked as a review candidate.`);
    }
    if (asset.category === "characters" || asset.kind === "spritesheet" || asset.sceneBehavior) {
      throw new Error("Character sheets and behavior-bound sprites need their dedicated review flow; only generic room art can use this approval command.");
    }
    if (typeof asset.file !== "string" || !asset.file.startsWith("candidates/")) {
      throw new Error("Only imported candidate files can be approved by this command.");
    }
    const [imagePath, realAssetDirectory] = await Promise.all([
      realpath(path.resolve(assetDirectory, asset.file)), realpath(assetDirectory),
    ]);
    const relativePath = path.relative(realAssetDirectory, imagePath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) throw new Error("Candidate file path escapes the asset folder.");
    const image = await readFile(imagePath);
    if (asset.sha256 && createHash("sha256").update(image).digest("hex") !== asset.sha256.toLowerCase()) {
      throw new Error("Candidate image changed since it was reviewed; import and review it again before approval.");
    }
    if (image.length < 24 || image.toString("ascii", 12, 16) !== "IHDR") throw new Error("Candidate image is not a valid PNG.");
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    if (!width || !height || width !== asset.width || height !== asset.height) {
      throw new Error("Candidate image dimensions do not match its manifest entry.");
    }
    if (anchorPixels[0] < 0 || anchorPixels[0] > width || anchorPixels[1] < 0 || anchorPixels[1] > height) {
      throw new Error(`Anchor must stay inside the ${width}×${height} image.`);
    }

    const approvedAsset = { ...asset, anchorPixels, anchorConvention:
      "Top-left pixel origin; anchor chosen during explicit candidate approval.",
      status: "approved for generic room placement", sceneEligible: true };
    manifest.assets[index] = approvedAsset;
    await writeFile(nextManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    await rename(nextManifestPath, manifestFile);
    try {
      await refreshCatalog();
    } catch (error) {
      await writeFile(restorePath, original, { flag: "wx" });
      await rename(restorePath, manifestFile);
      throw new Error(`Approval was rolled back because the catalog could not be regenerated. ${error instanceof Error ? error.message : String(error)}`);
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
    if (key !== "--id" && key !== "--anchor") throw new Error(`Unknown option: ${key}`);
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`${key} needs a value.`);
    options[key === "--id" ? "id" : "anchor"] = value;
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write("Approve one reviewed generic sprite for room placement. Character sheets and special behavior remain on their dedicated review path.\n\n" +
      "Usage: npm run world:asset-approve -- --id <candidate-id> --anchor <x,y>\n");
    return;
  }
  if (!options.id || !options.anchor) throw new Error("Both --id and --anchor are required.");
  const anchorPixels = options.anchor.split(",").map(value => value.trim()).map(Number);
  const asset = await approveSpriteCandidate({ id: options.id, anchorPixels });
  process.stdout.write(`Approved ${asset.id} for generic room placement at ${anchorPixels.join(",")}; the catalog is refreshed.\n`);
}

const invokedPath = process.argv[1] ? await realpath(process.argv[1]).catch(() => "") : "";
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; });
}
