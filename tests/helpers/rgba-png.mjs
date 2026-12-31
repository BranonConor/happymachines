import { inflateSync } from "node:zlib";

// Minimal decoder for the non-interlaced 8-bit RGBA PNGs used by sprite assets.
export function readRgbaPng(bytes) {
  if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" || bytes[24] !== 8 || bytes[25] !== 6 || bytes[28] !== 0) {
    throw new Error("Expected a non-interlaced 8-bit RGBA PNG");
  }
  const width = bytes.readUInt32BE(16); const height = bytes.readUInt32BE(20);
  const data = [];
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    if (bytes.toString("ascii", offset + 4, offset + 8) === "IDAT") data.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const lines = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  if (lines.length !== (stride + 1) * height) throw new Error("Unexpected PNG data size");
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const b = y ? pixels[(y - 1) * stride + x] : 0;
      const c = y && x >= 4 ? pixels[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const predictor = [0, a, b, (a + b) >> 1, paeth][filter];
      if (predictor === undefined) throw new Error(`Unsupported PNG filter ${filter}`);
      pixels[y * stride + x] = lines[y * (stride + 1) + 1 + x] + predictor;
    }
  }
  return { width, height, pixels };
}
