import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
const manifestPath = path.join(assetRoot, "manifest.json");

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function inspectPng(bytes, id) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(signature)) {
    throw new Error(`${id}: source must be a PNG image.`);
  }
  let offset = 8;
  let width;
  let height;
  let sawHeader = false;
  let sawData = false;
  let dataEnded = false;
  let sawEnd = false;
  const imageData = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const typeStart = offset + 4;
    const dataStart = offset + 8;
    const crcStart = dataStart + length;
    const nextOffset = crcStart + 4;
    if (nextOffset > bytes.length) throw new Error(`${id}: PNG contains a truncated chunk.`);
    const type = bytes.toString("ascii", typeStart, dataStart);
    if (!/^[A-Za-z]{4}$/.test(type) || crc32(bytes.subarray(typeStart, crcStart)) !== bytes.readUInt32BE(crcStart)) {
      throw new Error(`${id}: PNG has a damaged ${type || "unknown"} chunk.`);
    }
    if (!sawHeader) {
      if (type !== "IHDR" || length !== 13) throw new Error(`${id}: PNG has no valid image header.`);
      width = bytes.readUInt32BE(dataStart);
      height = bytes.readUInt32BE(dataStart + 4);
      sawHeader = true;
    } else if (type === "IHDR") throw new Error(`${id}: PNG contains multiple image headers.`);
    if (type === "IDAT") {
      if (dataEnded) throw new Error(`${id}: PNG image data is split by another chunk.`);
      sawData = true;
      imageData.push(bytes.subarray(dataStart, crcStart));
    } else if (sawData && type !== "IEND") dataEnded = true;
    if (type === "IEND") {
      if (length !== 0 || !sawData) throw new Error(`${id}: PNG has an invalid end chunk.`);
      sawEnd = true;
      offset = nextOffset;
      break;
    }
    offset = nextOffset;
  }
  if (!sawHeader || !sawEnd || offset !== bytes.length) throw new Error(`${id}: PNG is incomplete or has trailing data.`);
  if (!width || !height || width > 4096 || height > 4096 || bytes[24] !== 8 || bytes[25] !== 6 || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] !== 0) {
    throw new Error(`${id}: source must be an 8-bit RGBA PNG up to 4096×4096 pixels.`);
  }
  try {
    const scanlines = inflateSync(Buffer.concat(imageData), { maxOutputLength: (width * 4 + 1) * height });
    if (scanlines.length !== (width * 4 + 1) * height) throw new Error("unexpected pixel data size");
    for (let y = 0; y < height; y++) if (scanlines[y * (width * 4 + 1)] > 4) throw new Error("invalid pixel filter");
  } catch (error) {
    throw new Error(`${id}: PNG pixel data cannot be decoded${error instanceof Error ? ` (${error.message})` : ""}.`);
  }
  return { width, height };
}

function safePart(value, label) {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(value)) {
    throw new Error(`${label} must use lowercase letters, numbers, and hyphens.`);
  }
  return value;
}

/** Add a validated, review-only sprite file and manifest entry without granting scene access. */
export async function createSpriteCandidate({ sourcePath, sourceBytes, id, category, tool, parameters, prompt, jobId, characterId, frameGrid, manualSource,
  manifestFile = manifestPath, assetDirectory = assetRoot, createdAt = new Date().toISOString() }) {
  id = safePart(id, "Asset ID");
  category = safePart(category, "Asset category");
  const isManual = manualSource !== undefined;
  if (isManual && (typeof manualSource !== "string" || !manualSource.trim())) throw new Error("Manual imports must record where the asset came from.");
  if (!isManual && tool !== "pxl" && tool !== "Pixel Lab") throw new Error('Tool must be "pxl" or "Pixel Lab".');
  if (!isManual && tool === "Pixel Lab" && ![jobId, characterId].some(value => typeof value === "string" && value.trim())) {
    throw new Error("Pixel Lab candidates must include their generation job or character ID.");
  }
  if (!isManual && (typeof parameters !== "string" || !parameters.trim())) throw new Error("Record the generation parameters.");
  if (!isManual && (typeof prompt !== "string" || !prompt.trim())) throw new Error("Record the exact generation prompt.");
  if (!Number.isFinite(Date.parse(createdAt))) throw new Error("Candidate creation date must be a valid ISO date.");

  if (!sourceBytes && !sourcePath) throw new Error("Provide a PNG file or candidate bundle image.");
  const source = sourceBytes ? Buffer.from(sourceBytes) : await readFile(sourcePath);
  const { width, height } = inspectPng(source, id);
  if (frameGrid !== undefined && (!frameGrid || !Number.isInteger(frameGrid.frameWidth) || !Number.isInteger(frameGrid.frameHeight) ||
      !Number.isInteger(frameGrid.columns) || !Number.isInteger(frameGrid.rows) || frameGrid.frameWidth < 1 ||
      frameGrid.frameHeight < 1 || frameGrid.columns < 1 || frameGrid.rows < 1 ||
      frameGrid.frameWidth * frameGrid.columns !== width || frameGrid.frameHeight * frameGrid.rows !== height)) {
    throw new Error(`${id}: sprite frame grid must use positive integers and match the PNG dimensions exactly.`);
  }
  const relativeFile = `candidates/${category}/${id}.png`;
  const destination = path.join(assetDirectory, relativeFile);
  const nextManifestPath = `${manifestFile}.${randomUUID()}.tmp`;
  const lockPath = `${manifestFile}.candidate.lock`;
  let createdImage = false;
  let ownsLock = false;
  let lock;
  try {
    lock = await open(lockPath, "wx");
    ownsLock = true;
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    if (!manifest || !Array.isArray(manifest.assets) || !Number.isInteger(manifest.version)) {
      throw new Error("The sprite manifest is invalid.");
    }
    if (manifest.assets.some(asset => asset?.id === id)) {
      throw new Error(`Sprite ID "${id}" already exists; candidates are never overwritten.`);
    }
    await mkdir(path.dirname(destination), { recursive: true });
    const imageFile = await open(destination, "wx");
    createdImage = true;
    try {
      await imageFile.writeFile(source);
    } finally {
      await imageFile.close();
    }
    const sha256 = createHash("sha256").update(source).digest("hex");
    const asset = {
      id,
      file: relativeFile,
      category,
      width,
      height,
      rgba: true,
      kind: frameGrid ? "spritesheet" : "sprite",
      ...(frameGrid ? { frameGrid } : {}),
      status: "review candidate; not approved for scene use",
      sceneEligible: false,
      anchorConvention: "unset; choose and verify the ground-contact point before approval",
      source: isManual ? "manual import" : tool,
      method: "Original PNG copied unchanged by scripts/create-sprite-candidate.mjs",
      sha256,
      provenance: isManual ? { type: "manual import", origin: manualSource.trim(), importedAt: createdAt } :
        { tool, parameters: parameters.trim(), ...(jobId ? { jobId: jobId.trim() } : {}),
          ...(characterId ? { characterId: characterId.trim() } : {}), prompt: prompt.trim(), createdAt },
    };
    const nextManifest = { ...manifest, assets: [...manifest.assets, asset] };
    await writeFile(nextManifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, { flag: "wx" });
    await rename(nextManifestPath, manifestFile);
    return asset;
  } catch (error) {
    if (createdImage) await rm(destination, { force: true });
    await rm(nextManifestPath, { force: true });
    throw error;
  } finally {
    await lock?.close();
    if (ownsLock) await rm(lockPath, { force: true });
  }
}

/** Validate and stage a downloaded showcase bundle using the same review-only intake path. */
export async function createSpriteCandidateBundle({ bundle, manifestFile = manifestPath, assetDirectory = assetRoot,
  createdAt = new Date().toISOString() }) {
  if (!bundle || typeof bundle !== "object" || Array.isArray(bundle) || bundle.version !== 1 ||
    !bundle.asset || typeof bundle.asset !== "object" || Array.isArray(bundle.asset) || typeof bundle.imageBase64 !== "string" ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(bundle.imageBase64)) {
    throw new Error("Candidate bundle format is invalid.");
  }
  const allowed = new Set(["id", "category", "tool", "parameters", "prompt", "jobId", "characterId", "frameGrid", "manualSource"]);
  if (Object.keys(bundle.asset).some(key => !allowed.has(key))) throw new Error("Candidate bundle metadata contains unsupported fields.");
  const sourceBytes = Buffer.from(bundle.imageBase64, "base64");
  if (sourceBytes.byteLength > 12 * 1024 * 1024 || sourceBytes.toString("base64") !== bundle.imageBase64) {
    throw new Error("Candidate bundle image is invalid or exceeds the 12 MB image limit.");
  }
  return createSpriteCandidate({ ...bundle.asset, sourceBytes, manifestFile, assetDirectory, createdAt });
}

function parseArgs(args) {
  const options = {};
  const keys = new Map([["--image", "sourcePath"], ["--bundle", "bundlePath"], ["--id", "id"], ["--category", "category"],
    ["--tool", "tool"], ["--parameters", "parameters"], ["--prompt", "prompt"], ["--job-id", "jobId"],
    ["--character-id", "characterId"], ["--frame-width", "frameWidth"], ["--frame-height", "frameHeight"],
    ["--columns", "columns"], ["--rows", "rows"], ["--origin", "origin"]]);
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (key === "--help" || key === "-h") return { help: true };
    const name = keys.get(key);
    if (!name) throw new Error(`Unknown option: ${key}`);
    const value = args[++index];
    if (!value || value.startsWith("--")) throw new Error(`${key} needs a value.`);
    options[name] = value;
  }
  const gridKeys = ["frameWidth", "frameHeight", "columns", "rows"];
  if (gridKeys.some(key => options[key] !== undefined)) {
    if (gridKeys.some(key => options[key] === undefined || !/^\d+$/.test(options[key]))) {
      throw new Error("Sprite sheets need positive integer frame width, frame height, columns, and rows.");
    }
    options.frameGrid = Object.fromEntries(gridKeys.map(key => [key, Number(options[key])]));
    for (const key of gridKeys) delete options[key];
  }
  return options;
}

async function main() {
  const args = process.argv.slice(2);
  const isManual = args[0] === "manual" && args[1] === "import";
  const options = parseArgs(isManual ? args.slice(2) : args);
  if (options.help) {
    process.stdout.write("Stage an artwork file as a review-only sprite candidate. Staging never approves scene use.\n\n" +
      'Usage: npm run world:asset-candidate -- --image <png> --id <slug> --category <slug> --tool pxl|"Pixel Lab" --parameters <text> --prompt <exact prompt> [--job-id <id> | --character-id <id>] [--frame-width <px> --frame-height <px> --columns <count> --rows <count>]\n' +
      '   or: npm run world:asset-candidate -- manual import --image <png> --id <slug> --category <slug> --origin <source description>\n' +
      "   or: npm run world:asset-candidate -- --bundle <review-candidate.json>\n");
    return;
  }
  if (options.bundlePath) {
    const bundleFile = await readFile(options.bundlePath);
    if (bundleFile.byteLength > 20 * 1024 * 1024) throw new Error("Candidate bundle must be smaller than 20 MB.");
    const bundle = JSON.parse(bundleFile.toString("utf8"));
    const asset = await createSpriteCandidateBundle({ bundle });
    await refreshSpriteCatalog(asset.id);
    return;
  }
  if (isManual) options.manualSource = options.origin;
  const asset = await createSpriteCandidate(options);
  await refreshSpriteCatalog(asset.id);
}

async function refreshSpriteCatalog(id) {
  try {
    await import("./generate-sprite-catalog.mjs");
  } catch (error) {
    throw new Error(`Review candidate ${id} was saved, but the asset catalog could not refresh. Run npm run world:generate before using the candidate. ${error instanceof Error ? error.message : String(error)}`);
  }
  process.stdout.write(`Added review candidate ${id}; the sprite catalog is refreshed and scene use remains disabled. Reload the app to review it.\n`);
}

const invokedPath = process.argv[1] ? await realpath(process.argv[1]).catch(() => "") : "";
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 1; });
}
