#!/usr/bin/env node

// Losslessly expand pxl's indexed PNG output to the repository's required
// 8-bit RGBA format. Pixel colors and alpha values are copied as-is.
import { readFile, writeFile } from "node:fs/promises";
import { deflateSync, inflateSync } from "node:zlib";

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  throw new Error("Usage: node scripts/pxl-png-to-rgba.mjs <indexed.png> <rgba.png>");
}

const input = await readFile(inputPath);
if (input.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Input is not a PNG.");
let width = 0; let height = 0; let depth = 0; let colorType = 0;
let palette; let transparency; const compressed = [];
for (let offset = 8; offset + 12 <= input.length;) {
  const length = input.readUInt32BE(offset);
  const kind = input.toString("ascii", offset + 4, offset + 8);
  const data = input.subarray(offset + 8, offset + 8 + length);
  if (data.length !== length) throw new Error("PNG has a truncated chunk.");
  if (kind === "IHDR") {
    width = data.readUInt32BE(0); height = data.readUInt32BE(4);
    depth = data[8]; colorType = data[9];
    if (depth !== 8 || colorType !== 3 || data[12] !== 0) {
      throw new Error("Expected a non-interlaced 8-bit indexed PNG from pxl.");
    }
  } else if (kind === "PLTE") palette = data;
  else if (kind === "tRNS") transparency = data;
  else if (kind === "IDAT") compressed.push(data);
  else if (kind === "IEND") break;
  offset += length + 12;
}
if (!width || !height || !palette || palette.length % 3 !== 0) throw new Error("PNG is missing valid image or palette data.");

// Undo the PNG row filters on the one-byte palette indices.
const packed = inflateSync(Buffer.concat(compressed));
const indexed = Buffer.alloc(width * height);
const paeth = (a, b, c) => {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
for (let y = 0; y < height; y++) {
  const source = y * (width + 1); const filter = packed[source];
  for (let x = 0; x < width; x++) {
    const raw = packed[source + 1 + x]; const left = x ? indexed[y * width + x - 1] : 0;
    const above = y ? indexed[(y - 1) * width + x] : 0;
    const upperLeft = y && x ? indexed[(y - 1) * width + x - 1] : 0;
    const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? above :
      filter === 3 ? Math.floor((left + above) / 2) : filter === 4 ? paeth(left, above, upperLeft) : undefined;
    if (predictor === undefined) throw new Error(`Unsupported PNG filter ${filter} on row ${y}.`);
    indexed[y * width + x] = (raw + predictor) & 255;
  }
}

const rgba = Buffer.alloc(width * height * 4);
for (let i = 0; i < indexed.length; i++) {
  const color = indexed[i]; const entry = color * 3; const alpha = transparency?.[color] ?? 255;
  if (entry + 2 >= palette.length) throw new Error(`Pixel ${i} references a missing palette color.`);
  if (alpha !== 0 && alpha !== 255) throw new Error(`Pixel ${i} has non-binary alpha ${alpha}.`);
  rgba[i * 4] = palette[entry]; rgba[i * 4 + 1] = palette[entry + 1];
  rgba[i * 4 + 2] = palette[entry + 2]; rgba[i * 4 + 3] = alpha;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const chunk = (kind, data) => {
  const type = Buffer.from(kind); const body = Buffer.concat([type, data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const header = Buffer.alloc(4); header.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, body, checksum]);
};
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
const rows = Buffer.alloc(height * (width * 4 + 1));
for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
await writeFile(outputPath, Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
  chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
]));
console.log(`Expanded indexed PNG to lossless ${width}×${height} RGBA: ${outputPath}`);
