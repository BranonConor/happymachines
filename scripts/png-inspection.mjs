import { inflateSync } from "node:zlib";

function paeth(left, above, upperLeft) {
  const estimate = left + above - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const aboveDistance = Math.abs(estimate - above);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  return leftDistance <= aboveDistance && leftDistance <= upperLeftDistance ? left :
    aboveDistance <= upperLeftDistance ? above : upperLeft;
}

export function inspectRgbaPng(bytes, id, width, height, frameGrid) {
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
