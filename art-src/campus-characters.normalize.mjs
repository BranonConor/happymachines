// Rebuilds the review-only campus coworker folders from unmodified PixelLab
// exports. Only integer crops/shifts are applied; no pixel is recoloured.
// Usage: node art-src/campus-characters.normalize.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { readRgbaPng } from "../tests/helpers/rgba-png.mjs";

const ASSETS = "tests/fixtures/campus-world-experiment/review-assets";
// [canvas, sourceX, sourceY] per frame kind; an omitted kind is copied byte for byte.
const TRANSFORMS = {
  "coworker-teal": { walk: [64, 2, 3], typing: [64, 2, 3], idle: [48, 0, 1], seated: [48, 2, 3] },
  "coworker-mustard": {},
  "coworker-plum": { walk: [64, 2, 3], idle: [48, 0, 1] },
};

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function encode(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function reframe(source, [size, fromX, fromY], label) {
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
    const offset = (y * source.width + x) * 4;
    if (source.pixels[offset + 3] === 0) continue;
    const toX = x - fromX; const toY = y - fromY;
    if (toX < 0 || toY < 0 || toX >= size || toY >= size) throw new Error(`${label} would lose an opaque pixel`);
    source.pixels.copy(out, (toY * size + toX) * 4, offset, offset + 4);
  }
  return encode(size, out);
}

for (const [slug, transforms] of Object.entries(TRANSFORMS)) {
  const zip = `art-src/campus-characters-raw/${slug}.zip`;
  const names = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").filter(name => name && !name.endsWith("/"));
  const sums = [];
  for (const name of names.sort()) {
    const original = execFileSync("unzip", ["-p", zip, name]);
    let bytes = original;
    if (name.endsWith(".png")) {
      const kind = name.startsWith("Idle/rotations/") ? "idle" : name.startsWith("Idle/animations/") ? "walk" :
        name.startsWith("Seated_typing/rotations/") ? "seated" : "typing";
      if (transforms[kind]) bytes = reframe(readRgbaPng(original), transforms[kind], `${slug}/${name}`);
    }
    const target = join(ASSETS, slug, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    if (name.endsWith(".png")) sums.push(`${createHash("sha256").update(bytes).digest("hex")}  ${name}`);
  }
  await writeFile(join(ASSETS, slug, "SHA256SUMS"), `${sums.join("\n")}\n`);
  console.log(slug, sums.length, "PNGs", createHash("sha256").update(await readFile(zip)).digest("hex"));
}
