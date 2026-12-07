import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { CHARACTER_DEFINITION_PACK_CONTENTS } from "../agent-inc/game/character-packs.generated.ts";
import { loadCharacterDefinitionPack } from "../agent-inc/game/character-content.ts";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const publicRoot = resolve(root, "public");
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});
let inspectedSheets = 0;

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function readPng(bytes, description) {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(pngSignature)) {
    throw new Error(`${description} is not a readable PNG.`);
  }
  let offset = 8;
  let width;
  let height;
  let sawHeader = false;
  let sawData = false;
  let sawEnd = false;
  let dataEnded = false;
  const imageData = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const typeStart = offset + 4;
    const dataStart = offset + 8;
    const crcStart = dataStart + length;
    const nextOffset = crcStart + 4;
    if (nextOffset > bytes.length) throw new Error(`${description} contains a truncated PNG chunk.`);
    const type = bytes.toString("ascii", typeStart, dataStart);
    const checksum = bytes.readUInt32BE(crcStart);
    if (crc32(bytes.subarray(typeStart, crcStart)) !== checksum) {
      throw new Error(`${description} has a damaged ${type} chunk checksum.`);
    }
    if (!sawHeader) {
      if (type !== "IHDR" || length !== 13) throw new Error(`${description} has no valid PNG header.`);
      width = bytes.readUInt32BE(dataStart);
      height = bytes.readUInt32BE(dataStart + 4);
      if (!width || !height) throw new Error(`${description} has empty image dimensions.`);
      sawHeader = true;
    } else if (type === "IHDR") {
      throw new Error(`${description} contains more than one PNG header.`);
    }
    if (type === "IDAT") {
      if (dataEnded) throw new Error(`${description} has non-contiguous PNG image data.`);
      sawData = true;
      imageData.push(bytes.subarray(dataStart, crcStart));
    } else if (sawData && type !== "IEND") {
      dataEnded = true;
    }
    if (type === "IEND") {
      if (length !== 0 || !sawData) throw new Error(`${description} has an invalid PNG end chunk.`);
      sawEnd = true;
      offset = nextOffset;
      break;
    }
    offset = nextOffset;
  }
  if (!sawEnd || offset !== bytes.length) throw new Error(`${description} is incomplete or has trailing data after PNG end.`);
  try {
    // A valid header alone can still describe a corrupt image. Decode the
    // compressed scanline stream here so bad art is caught before it reaches
    // the browser's canvas texture loader.
    inflateSync(Buffer.concat(imageData));
  } catch (error) {
    throw new Error(`${description} has invalid compressed image data: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { width, height };
}

function describeSource(packId, characterId, label) {
  return `Character pack ${packId}, ${characterId}, ${label} sheet`;
}

async function validateLocalSheet(pack, character, label, sheet) {
  if (!sheet?.source) return;
  const description = describeSource(pack.id, character.id, label);
  if (!sheet.source.startsWith("/assets/hd2d/") || sheet.source.includes("..") ||
      sheet.source.includes("\\") || !sheet.source.toLowerCase().endsWith(".png")) {
    throw new Error(`${description} must use a safe PNG path under /assets/hd2d/.`);
  }
  const file = resolve(publicRoot, sheet.source.slice(1));
  const pathFromPublic = relative(publicRoot, file);
  if (!pathFromPublic || pathFromPublic.startsWith("..") || isAbsolute(pathFromPublic)) {
    throw new Error(`${description} resolves outside the public asset folder.`);
  }
  let bytes;
  try {
    const actualFile = await realpath(file);
    const actualRelativePath = relative(await realpath(publicRoot), actualFile);
    if (!actualRelativePath || actualRelativePath.startsWith("..") || isAbsolute(actualRelativePath)) {
      throw new Error("resolves outside the public asset folder");
    }
    bytes = await readFile(actualFile);
  } catch (error) {
    throw new Error(`${description} could not be safely read at ${sheet.source}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const { width, height } = readPng(bytes, description);
  const expectedWidth = sheet.grid.frameWidth * sheet.grid.columns;
  const expectedHeight = sheet.grid.frameHeight * sheet.grid.rows;
  if (width !== expectedWidth || height !== expectedHeight) {
    throw new Error(`${description} is ${width}×${height}px; its declared frame grid requires ${expectedWidth}×${expectedHeight}px.`);
  }
  inspectedSheets += 1;
}

for (const content of CHARACTER_DEFINITION_PACK_CONTENTS) {
  const pack = loadCharacterDefinitionPack(content);
  for (const character of pack.characters) {
    await validateLocalSheet(pack, character, "idle", character.spriteArt?.idle);
    await validateLocalSheet(pack, character, "walking", character.spriteArt?.walking);
  }
}

console.log(`Validated character PNG integrity and frame grids (${inspectedSheets} local sheet(s), including review-only drafts).`);
