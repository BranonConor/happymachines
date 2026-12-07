import * as THREE from "three";
import type { DeskProp } from "./live-layout";

type Pose = "idle" | "stepA" | "stepB" | "working" | "coffee" | "sitting";
export type Facing = "left" | "right" | "away";
export type AgentArt = Record<Pose, Record<Facing, THREE.CanvasTexture>>;

const workers = [
  { coat: "#79bda5", shade: "#568b8d", deep: "#426a7e", hair: "#49445e", hairLight: "#756480", skin: "#e7af8f", skinLight: "#ffd2a6", accent: "#f5e2a2" },
  { coat: "#b29acb", shade: "#80759f", deep: "#60577f", hair: "#65516a", hairLight: "#9e7887", skin: "#c99074", skinLight: "#eab997", accent: "#f5c39b" },
  { coat: "#d99683", shade: "#ab727d", deep: "#755d78", hair: "#34374f", hairLight: "#65647b", skin: "#aa745b", skinLight: "#d4a27d", accent: "#d5efbc" },
  { coat: "#d9bc78", shade: "#a78673", deep: "#786b78", hair: "#a87962", hairLight: "#d2a477", skin: "#ddab85", skinLight: "#f7caa3", accent: "#a7ddd1" },
  { coat: "#86a9cf", shade: "#617fa9", deep: "#40577e", hair: "#36394d", hairLight: "#656a82", skin: "#b98069", skinLight: "#d9a089", accent: "#e7bf84" },
  { coat: "#e1a7bd", shade: "#b3779c", deep: "#865a7e", hair: "#5b3c40", hairLight: "#996166", skin: "#e4b998", skinLight: "#f6d2af", accent: "#93d7ba" },
  { coat: "#85c5ad", shade: "#568e81", deep: "#426b72", hair: "#252e42", hairLight: "#546378", skin: "#9f654e", skinLight: "#cc9070", accent: "#f4c899" },
  { coat: "#d7ae70", shade: "#ab795f", deep: "#794d56", hair: "#594256", hairLight: "#96728d", skin: "#c99278", skinLight: "#e6b696", accent: "#b9e2e7" },
  { coat: "#9e98d9", shade: "#7778a9", deep: "#565b86", hair: "#6c4738", hairLight: "#aa7857", skin: "#dda98a", skinLight: "#f2c9a6", accent: "#f5db82" },
  { coat: "#cb8d7b", shade: "#a16868", deep: "#765867", hair: "#2c3037", hairLight: "#636975", skin: "#8f604c", skinLight: "#bb866a", accent: "#a9d3ea" },
  { coat: "#9cbd83", shade: "#6f946d", deep: "#506f61", hair: "#936854", hairLight: "#c5916a", skin: "#ebbd9a", skinLight: "#f8d6ac", accent: "#d8a7db" },
  { coat: "#bd90bb", shade: "#956d9e", deep: "#685677", hair: "#3e3943", hairLight: "#746978", skin: "#bd8665", skinLight: "#e1a582", accent: "#8be0d1" },
  { coat: "#88c4cb", shade: "#5b93a7", deep: "#44677d", hair: "#574652", hairLight: "#967083", skin: "#d99d80", skinLight: "#f1c4a0", accent: "#f2c47d" },
  { coat: "#d7a18d", shade: "#ac7c80", deep: "#785f7f", hair: "#42343d", hairLight: "#77606c", skin: "#9a6a51", skinLight: "#c99172", accent: "#b9df89" },
  { coat: "#aec581", shade: "#829b65", deep: "#5a765a", hair: "#7a5650", hairLight: "#b08575", skin: "#e1ab87", skinLight: "#f4c9a5", accent: "#e3b2d8" },
  { coat: "#818ec4", shade: "#616ba0", deep: "#434e7a", hair: "#493b31", hairLight: "#897057", skin: "#c58d6b", skinLight: "#e7b08b", accent: "#eda7a8" },
];
const outline = "#2d3049";

function pixel(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, width: number, height: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function oval(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number, rx: number, ry: number) {
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.floor(rx * Math.sqrt(1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5))));
    pixel(ctx, color, cx - span, cy + dy, span * 2 + 1, 1);
  }
}

function speckle(ctx: CanvasRenderingContext2D, color: string, points: readonly [number, number][]) {
  for (const [x, y] of points) pixel(ctx, color, x, y, 1, 1);
}

function texture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required to draw the office sprites.");
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  return map;
}

const dGlyph = [
  [7, 4, 1, 8], [8, 4, 3, 1],
  [11, 5, 1, 1], [12, 6, 1, 4], [11, 10, 1, 1],
  [8, 11, 3, 1],
] as const;

const semicolonGlyph = [[3, 4, 2, 2], [3, 8, 2, 2], [3, 10, 1, 1], [2, 11, 1, 1]] as const;

export const HAPPY_MACHINES_BADGE = { light: "#0d202b", dark: "#eee8dc", radius: 3 } as const;

export const HAPPY_MACHINES_MARK = [
  { color: "#f1e8d6", rects: [...dGlyph, ...semicolonGlyph] },
] as const;

export const HAPPY_MACHINES_DARK_MARK = [
  { ...HAPPY_MACHINES_MARK[0], color: "#28322e" },
] as const;

export function happyMachinesFavicon(dark: boolean): string {
  const mark = dark ? HAPPY_MACHINES_DARK_MARK : HAPPY_MACHINES_MARK;
  const paths = mark.map(({ color, rects }) =>
    `<path fill="${color}" d="${rects.map(([x, y, width, height]) =>
      `M${x} ${y}h${width}v${height}H${x}z`).join("")}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" rx="${HAPPY_MACHINES_BADGE.radius}" fill="${dark ? HAPPY_MACHINES_BADGE.dark : HAPPY_MACHINES_BADGE.light}"/>${paths}</svg>`;
}

function drawHappyMachinesMark(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  ctx.fillStyle = HAPPY_MACHINES_BADGE.dark;
  ctx.beginPath();
  ctx.roundRect(x, y, 16 * scale, 16 * scale, HAPPY_MACHINES_BADGE.radius * scale);
  ctx.fill();
  for (const { color, rects } of HAPPY_MACHINES_DARK_MARK) {
    for (const [left, top, width, height] of rects) {
      pixel(ctx, color, x + left * scale, y + top * scale, width * scale, height * scale);
    }
  }
}

function drawAgent(ctx: CanvasRenderingContext2D, id: number, pose: Pose, facing: Facing) {
  const { coat, shade, deep, hair, hairLight, skin, skinLight, accent } = workers[id % workers.length];
  const step = pose === "stepA" ? -2 : pose === "stepB" ? 2 : 0;
  const working = pose === "working";
  const left = facing === "left";
  const armY = working ? 22 : pose === "sitting" ? 21 : 24;

  if (pose === "sitting") {
    for (const x of [8, 19]) {
      pixel(ctx, outline, x, 30, 8, 5);
      pixel(ctx, deep, x + 1, 31, 6, 3);
      pixel(ctx, outline, x + (left ? -2 : 1), 34, 8, 3);
      pixel(ctx, shade, x + (left ? -1 : 2), 34, 5, 1);
    }
  } else {
    for (const [legX, footX] of [[11 + step, 8 + step], [19 - step, 18 - step]]) {
      pixel(ctx, outline, legX, 30, 4, 7);
      pixel(ctx, deep, legX + 1, 31, 2, 5);
      pixel(ctx, outline, footX, 36, 7, 3);
      pixel(ctx, shade, footX + 1, 36, 4, 1);
    }
  }
  for (const x of [6, 23]) {
    pixel(ctx, outline, x, armY, 4, 7);
    pixel(ctx, shade, x + 1, armY + 1, 2, 5);
    pixel(ctx, coat, x + 1, armY + 1, 2, 3);
    pixel(ctx, skin, x + 1, armY + 6, 3, 2);
  }
  oval(ctx, outline, 16, 25, 9, 7);
  oval(ctx, deep, 18, 26, 6, 5);
  oval(ctx, coat, 14, 24, 6, 5);
  pixel(ctx, accent, 12, 20, 7, 2);
  pixel(ctx, skinLight, 15, 22, 2, 2);
  pixel(ctx, shade, 11, 28, 3, 2);
  pixel(ctx, outline, 16, 24, 1, 7);
  if (facing === "away") {
    oval(ctx, coat, 16, 25, 7, 6);
    pixel(ctx, shade, 10, 24, 3, 6);
    pixel(ctx, accent, 15, 24, 2, 5);
    pixel(ctx, shade, 20, 26, 3, 3);
    pixel(ctx, accent, 12, 28, 3, 1);
    oval(ctx, outline, 16, 13, 10, 10);
    oval(ctx, hair, 16, 12, 9, 8);
    oval(ctx, hairLight, 13, 9, 5, 3);
    pixel(ctx, skin, 6, 16, 2, 3);
    pixel(ctx, skin, 24, 16, 2, 3);
    if (id % 4 === 1) {
      pixel(ctx, hair, 7, 16, 4, 7);
      pixel(ctx, hair, 22, 16, 4, 7);
    } else if (id % 4 === 2) {
      pixel(ctx, hair, 7, 16, 5, 4);
      pixel(ctx, hairLight, 19, 8, 5, 2);
    } else if (id % 4 === 3) {
      pixel(ctx, accent, 10, 8, 14, 3);
      pixel(ctx, hair, 7, 11, 18, 3);
    } else {
      pixel(ctx, hairLight, 10, 5, 6, 2);
      pixel(ctx, hair, 8, 12, 5, 5);
    }
    if (pose === "coffee") {
      pixel(ctx, outline, 23, 24, 6, 7);
      pixel(ctx, "#fff2d3", 24, 25, 4, 5);
      pixel(ctx, shade, 25, 26, 2, 2);
    }
    if (working) pixel(ctx, accent, 12, 29, 8, 1);
    return;
  }

  oval(ctx, outline, 16, 13, 10, 10);
  oval(ctx, hair, 16, 11, 9, 8);
  oval(ctx, skin, 16, 16, 7, 6);
  oval(ctx, skinLight, left ? 13 : 15, 14, 4, 3);
  pixel(ctx, skin, left ? 25 : 6, 15, 2, 3);

  switch (id % 4) {
    case 0:
      oval(ctx, hair, 14, 7, 8, 4);
      pixel(ctx, hairLight, 10, 5, 6, 2);
      pixel(ctx, hair, left ? 6 : 19, 10, 7, 5);
      break;
    case 1:
      oval(ctx, hair, 16, 7, 9, 5);
      pixel(ctx, hairLight, 12, 5, 6, 2);
      pixel(ctx, hair, 6, 12, 4, 8);
      pixel(ctx, hair, 23, 11, 3, 8);
      pixel(ctx, accent, 12, 22, 8, 2);
      break;
    case 2:
      oval(ctx, hair, 16, 9, 10, 7);
      pixel(ctx, hairLight, 10, 5, 6, 2);
      pixel(ctx, hair, left ? 6 : 22, 12, 4, 6);
      pixel(ctx, outline, 10, 14, 5, 3);
      pixel(ctx, outline, 18, 14, 5, 3);
      pixel(ctx, outline, 15, 15, 3, 1);
      pixel(ctx, skinLight, 11, 15, 3, 1);
      pixel(ctx, skinLight, 19, 15, 3, 1);
      break;
    default:
      oval(ctx, hair, 16, 9, 9, 6);
      pixel(ctx, outline, 7, 9, 18, 3);
      pixel(ctx, accent, 9, 9, 14, 2);
      pixel(ctx, hair, 11, 12, 5, 2);
      pixel(ctx, accent, 20, 24, 3, 2);
      break;
  }

  pixel(ctx, outline, left ? 12 : 19, 16, 2, working ? 1 : 2);
  pixel(ctx, outline, left ? 19 : 12, 16, 1, working ? 1 : 2);
  pixel(ctx, shade, left ? 11 : 21, 18, 1, 1);
  pixel(ctx, "#bd7979", left ? 14 : 16, 20, 3, 1);
  pixel(ctx, accent, 12, 24, 3, 2);
  pixel(ctx, skinLight, 15, 25, 2, 2);
  pixel(ctx, shade, left ? 20 : 11, 27, 2, 2);
  pixel(ctx, accent, left ? 18 : 13, 28, 2, 1);
  if (pose === "coffee") {
    pixel(ctx, outline, left ? 1 : 25, 23, 6, 7);
    pixel(ctx, "#fff2d3", left ? 2 : 26, 24, 4, 5);
    pixel(ctx, shade, left ? 3 : 27, 26, 3, 1);
  }
  if (working) {
    pixel(ctx, accent, 12, 29, 8, 1);
  }
}

export function agentArt(id: number): AgentArt {
  const drawFacing = (pose: Pose, facing: Facing) => texture(32, 40, (ctx) => drawAgent(ctx, id, pose, facing));
  const draw = (pose: Pose): Record<Facing, THREE.CanvasTexture> => ({
    left: drawFacing(pose, "left"),
    right: drawFacing(pose, "right"),
    away: drawFacing(pose, "away"),
  });
  return {
    idle: draw("idle"),
    stepA: draw("stepA"),
    stepB: draw("stepB"),
    working: draw("working"),
    coffee: draw("coffee"),
    sitting: draw("sitting"),
  };
}

const portraits = new Map<number, string>();
export function agentPortrait(id: number): string {
  const cached = portraits.get(id);
  if (cached) return cached;
  const source = document.createElement("canvas");
  source.width = 32; source.height = 40;
  const sourceContext = source.getContext("2d");
  if (!sourceContext) throw new Error("Canvas 2D is required for agent portraits.");
  drawAgent(sourceContext, id, "idle", "right");
  const portrait = document.createElement("canvas");
  portrait.width = portrait.height = 48;
  const context = portrait.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required for agent portraits.");
  context.imageSmoothingEnabled = false;
  context.drawImage(source, 4, 1, 24, 24, 0, 0, 48, 48);
  const image = portrait.toDataURL("image/png");
  portraits.set(id, image);
  return image;
}

export function coffeeCounterArt(variant: "game" | "live" = "game"): THREE.CanvasTexture {
  return texture(96, 56, (ctx) => {
    pixel(ctx, outline, 6, 22, 84, 31);
    pixel(ctx, "#775d70", 8, 27, 80, 23);
    pixel(ctx, "#a17b80", 10, 30, 75, 13);
    pixel(ctx, "#d9ac8e", 12, 30, 70, 3);
    pixel(ctx, "#3c384e", 30, 34, 36, 9);
    pixel(ctx, "#5aa59a", 33, 36, 30, 3);
    pixel(ctx, "#e4c391", 36, 39, 24, 2);
    pixel(ctx, "#f0d3ae", 9, 20, 79, 9);
    pixel(ctx, "#fff0d1", 13, 21, 69, 2);
    if (variant === "live") {
      pixel(ctx, outline, 30, 1, 38, 22);
      pixel(ctx, "#849399", 32, 3, 34, 18);
      pixel(ctx, "#e3e7df", 34, 5, 30, 4);
      pixel(ctx, "#707d84", 35, 8, 28, 2);
      for (const x of [38, 51]) {
        pixel(ctx, outline, x, 11, 10, 3);
        pixel(ctx, "#d5ddda", x + 1, 12, 8, 2);
        pixel(ctx, outline, x + 3, 14, 4, 4);
        pixel(ctx, "#f6f1e4", x + 2, 18, 7, 4);
        pixel(ctx, "#9a6d55", x + 3, 18, 5, 1);
        pixel(ctx, outline, x + 8, 19, 2, 2);
      }
      pixel(ctx, outline, 33, 22, 33, 3);
      pixel(ctx, "#c2cccb", 35, 22, 28, 1);
      pixel(ctx, "#bcc8c5", 65, 11, 2, 9);
      pixel(ctx, outline, 67, 18, 4, 2);
      pixel(ctx, outline, 76, 0, 10, 5);
      pixel(ctx, "#79564a", 77, 1, 8, 3);
      pixel(ctx, outline, 78, 5, 6, 8);
      pixel(ctx, "#b8c5c4", 78, 13, 7, 9);
      pixel(ctx, "#708087", 79, 15, 5, 3);
      pixel(ctx, "#68514d", 80, 19, 3, 2);
    } else {
      pixel(ctx, outline, 35, 3, 27, 18);
      pixel(ctx, "#777087", 38, 5, 21, 14);
      pixel(ctx, "#b9a2aa", 39, 5, 14, 3);
      pixel(ctx, "#3b5260", 42, 9, 13, 8);
      pixel(ctx, "#8be0bd", 44, 11, 9, 3);
      pixel(ctx, outline, 41, 18, 16, 3);
    }
    for (const x of variant === "live" ? [16] : [17, 70]) {
      pixel(ctx, outline, x, 14, 9, 8);
      pixel(ctx, "#f8e6cd", x + 1, 15, 6, 5);
      pixel(ctx, "#82bbad", x + 2, 16, 3, 2);
      if (variant === "game") pixel(ctx, "#f4d5af", x + 2, 11, 2, 3);
    }
    pixel(ctx, outline, 10, 50, 14, 4);
    pixel(ctx, outline, 73, 50, 14, 4);
  });
}

export function chatRoomTitleArt(text = "CHAT ROOM"): THREE.CanvasTexture {
  return texture(256, 64, (ctx) => {
    pixel(ctx, "#3b344d", 5, 8, 246, 49);
    pixel(ctx, "#d5a989", 8, 11, 240, 43);
    pixel(ctx, "#51445c", 13, 15, 230, 35);
    pixel(ctx, "#bce7cd", 18, 20, 6, 25);
    pixel(ctx, "#bce7cd", 232, 20, 6, 25);
    ctx.fillStyle = "#fff0ce";
    ctx.font = "bold 31px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 34);
  });
}

export const HAPPY_MACHINES_WORDMARK = "HappyMachines";
export const PIXEL_LETTERS: Record<string, readonly string[]> = {
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01111", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "11110"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10101", "10011", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
};

export const SIGN_WIDTH = 384;
export const SIGN_HEIGHT = 96;
export const OFFICE_SIGN_TEXT = "HappyMachines HQ";
const signTextX = 80;
const signTextY = 37;
const signScale = 3;
const signAdvance = 18;

export function layoutBrandedSign(displayText: string): { glyphs: readonly (readonly string[])[]; width: number } {
  if (!/^[A-Za-z0-9 -]{1,16}$/.test(displayText) || displayText.trim() !== displayText || displayText.includes("  ")) {
    throw new Error("Office sign text must be 1–16 ASCII letters, digits, spaces or hyphens, without surrounding or repeated spaces.");
  }
  const glyphs = [...displayText.toUpperCase()].map(letter => PIXEL_LETTERS[letter]);
  if (glyphs.some(glyph => !glyph)) throw new Error("Office sign text has an unsupported glyph.");
  const width = (glyphs.length - 1) * signAdvance + 5 * signScale;
  if (signTextX + width > SIGN_WIDTH - 14) throw new Error("Office sign text does not fit the sign.");
  return { glyphs, width };
}

export function drawBrandedSign(ctx: CanvasRenderingContext2D, displayText: string, mark: "smile" = "smile") {
  const { glyphs } = layoutBrandedSign(displayText);
  if (mark !== "smile") throw new Error("Unsupported office sign mark.");
  pixel(ctx, "#111b2a", 2, 7, 380, 82);
  pixel(ctx, "#42616c", 5, 10, 374, 76);
  pixel(ctx, "#172637", 8, 13, 368, 70);
  pixel(ctx, "#74e7cc", 9, 15, 2, 17);
  pixel(ctx, "#74e7cc", 9, 64, 2, 17);
  pixel(ctx, "#b6a1d7", 373, 15, 2, 17);
  pixel(ctx, "#b6a1d7", 373, 64, 2, 17);
  pixel(ctx, "#506577", 17, 77, 350, 1);
  drawHappyMachinesMark(ctx, 21, 32, 2);
  pixel(ctx, "#4edec7", 67, 26, 2, 46);
  for (const [index, rows] of glyphs.entries()) {
    const x = signTextX + index * signAdvance;
      for (const [row, bits] of rows.entries()) {
        for (const [column, bit] of [...bits].entries()) {
          if (bit === "0") continue;
          pixel(ctx, "#34435d", x + column * signScale + 1, signTextY + row * signScale + 2, signScale, signScale);
          pixel(ctx, index < 5 ? "#a7ffe6" : "#e3caf7",
            x + column * signScale, signTextY + row * signScale, signScale, signScale);
        }
      }
  }
  pixel(ctx, "#e6b48a", 327, 77, 35, 2);
  pixel(ctx, "#a7ffe6", 21, 77, 36, 2);
}

export function happyMachinesNeonArt(displayText: string = OFFICE_SIGN_TEXT): THREE.CanvasTexture {
  return texture(SIGN_WIDTH, SIGN_HEIGHT, ctx => drawBrandedSign(ctx, displayText));
}

export function stationNoticeArt(status: "queued" | "assigned" | "working" | "complete" | "failed", progressStep = 0): THREE.CanvasTexture {
  return texture(48, 48, (ctx) => {
    pixel(ctx, "#31334c", 5, 5, 38, 38);
    pixel(ctx, "#f7e9cc", 8, 8, 32, 32);
    pixel(ctx, status === "failed" ? "#d2828c" : "#8bbda9", 10, 10, 28, 3);
    pixel(ctx, "#4a465d", 14, 18, 21, 13);
    pixel(ctx, "#fff2d7", 17, 20, 15, 8);
    pixel(ctx, status === "failed" ? "#d2828c" : "#72b4a5", 20, 22, 9, 2);
    pixel(ctx, "#4a465d", 18, 30, 5, 4);
    pixel(ctx, "#fff0d1", 25, 31, 5, 2);
    const filled = status === "working" ? progressStep : status === "complete" || status === "failed" ? 16 : 0;
    for (let i = 0; i < 16; i++) {
      const side = Math.floor(i / 4);
      const offset = i % 4;
      const x = side === 0 ? 6 + offset * 9 : side === 1 ? 41 : side === 2 ? 33 - offset * 9 : 4;
      const y = side === 0 ? 3 : side === 1 ? 6 + offset * 9 : side === 2 ? 41 : 33 - offset * 9;
      pixel(ctx, i < filled ? status === "failed" ? "#f2a3a3" : "#95f2cc" : "#74617d",
        x, y, side % 2 === 0 ? 8 : 3, side % 2 === 0 ? 3 : 8);
    }
    if (status === "queued" || status === "assigned") {
      pixel(ctx, "#f5b978", 22, 15, 4, 5);
      pixel(ctx, "#f5b978", 22, 33, 4, 3);
    }
  });
}

export type LiveNoticeActivity =
  "idle" | "thinking" | "terminal" | "checks" | "research" | "editing" | "delegating" | "working" | "complete" | "review" | "blocked";

export function liveNoticeArt(activity: LiveNoticeActivity): THREE.CanvasTexture {
  const accents: Record<LiveNoticeActivity, string> = {
    idle: "#a6c9be",
    thinking: "#deb77f", terminal: "#8bbde0", checks: "#79bc9d", research: "#a6c993",
    editing: "#e4a182", delegating: "#b6a0d4", working: "#79c8ba", complete: "#63c792", review: "#9b8bd1", blocked: "#d9858b",
  };
  return texture(48, 48, (ctx) => {
    const accent = accents[activity];
    pixel(ctx, outline, 4, 4, 40, 40);
    pixel(ctx, "#fff8e9", 7, 7, 34, 34);
    pixel(ctx, accent, 9, 9, 30, 4);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = outline;
    ctx.fillStyle = outline;
    switch (activity) {
      case "idle":
        pixel(ctx, outline, 15, 21, 18, 3);
        pixel(ctx, outline, 18, 25, 12, 2);
        pixel(ctx, outline, 21, 29, 6, 2);
        break;
      case "thinking":
        ctx.beginPath();
        ctx.moveTo(15, 18);
        ctx.lineTo(33, 18);
        ctx.lineTo(33, 30);
        ctx.lineTo(21, 30);
        ctx.lineTo(17, 34);
        ctx.lineTo(17, 30);
        ctx.lineTo(15, 30);
        ctx.closePath();
        ctx.stroke();
        for (const x of [19, 24, 29]) pixel(ctx, outline, x, 23, 3, 3);
        break;
      case "terminal":
        pixel(ctx, outline, 13, 17, 22, 18);
        pixel(ctx, "#344b61", 16, 20, 16, 12);
        ctx.strokeStyle = "#fff8e9";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(19, 23);
        ctx.lineTo(23, 26);
        ctx.lineTo(19, 29);
        ctx.moveTo(25, 30);
        ctx.lineTo(30, 30);
        ctx.stroke();
        break;
      case "checks":
        ctx.beginPath();
        ctx.arc(24, 26, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(18, 26);
        ctx.lineTo(22, 30);
        ctx.lineTo(30, 22);
        ctx.stroke();
        break;
      case "complete":
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#2e9a65";
        ctx.beginPath();
        ctx.moveTo(14, 25);
        ctx.lineTo(21, 32);
        ctx.lineTo(35, 16);
        ctx.stroke();
        break;
      case "review":
        ctx.beginPath();
        ctx.arc(21, 21, 8, 0, Math.PI * 2);
        ctx.moveTo(27, 27);
        ctx.lineTo(35, 35);
        ctx.stroke();
        pixel(ctx, outline, 18, 20, 6, 2);
        pixel(ctx, outline, 20, 17, 2, 8);
        break;
      case "research":
        ctx.beginPath();
        ctx.arc(21, 23, 7, 0, Math.PI * 2);
        ctx.moveTo(26, 28);
        ctx.lineTo(34, 36);
        ctx.stroke();
        break;
      case "editing":
        ctx.beginPath();
        ctx.moveTo(15, 33);
        ctx.lineTo(18, 26);
        ctx.lineTo(29, 16);
        ctx.lineTo(34, 21);
        ctx.lineTo(23, 32);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(18, 27);
        ctx.lineTo(23, 32);
        ctx.moveTo(29, 17);
        ctx.lineTo(33, 22);
        ctx.stroke();
        break;
      case "delegating":
        for (const x of [18, 30]) {
          ctx.beginPath();
          ctx.arc(x, 21, 3, 0, Math.PI * 2);
          ctx.moveTo(x - 6, 34);
          ctx.arc(x, 34, 6, Math.PI, 0);
          ctx.stroke();
        }
        break;
      case "working":
        ctx.save();
        ctx.translate(24, 26);
        for (let i = 0; i < 8; i++) {
          ctx.rotate(Math.PI / 4);
          pixel(ctx, outline, -2, -12, 4, 6);
        }
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff8e9";
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      case "blocked":
        ctx.beginPath();
        ctx.moveTo(24, 16);
        ctx.lineTo(35, 35);
        ctx.lineTo(13, 35);
        ctx.closePath();
        ctx.stroke();
        pixel(ctx, outline, 22, 22, 4, 7);
        pixel(ctx, outline, 22, 31, 4, 3);
        break;
      default: {
        const unknown: never = activity;
        throw new Error(`Unknown live notice activity: ${unknown}`);
      }
    }
  });
}

function liveMonitorScreen(ctx: CanvasRenderingContext2D, index: number) {
  const violet = index % 2 === 1;
  const ink = violet ? "#392c63" : "#15505c";
  const bright = violet ? "#f0caff" : "#b7ffe7";
  const accent = violet ? "#be8eee" : "#57e5d2";
  pixel(ctx, ink, 11, 9, 19, 16);
  pixel(ctx, violet ? "#7954af" : "#278a93", 12, 10, 17, 2);
  // Tiny terminal prompt, code rows, and a cursor make the displays read as
  // authored pixel-art computers instead of generic luminous rectangles.
  pixel(ctx, bright, 14, 14, 2, 1);
  pixel(ctx, bright, 16, 15, 2, 1);
  pixel(ctx, bright, 14, 16, 2, 1);
  pixel(ctx, bright, 18, 14, 1, 3);
  pixel(ctx, accent, 21, 14, 7, 1);
  pixel(ctx, accent, 21, 16, 5, 1);
  pixel(ctx, bright, 14, 19, 12, 2);
  pixel(ctx, violet ? "#8966b7" : "#46a8ad", 14, 22, 8, 1);
  pixel(ctx, "#f4d5a4", 27, 22, 2, 2);
}

export function monitorArt(index: number, powered = true, variant: "game" | "live" = "game"): THREE.CanvasTexture {
  return texture(40, 40, (ctx) => {
    const glow = index % 2 ? "#c2a1e2" : "#78d9c3";
    const shell = ["#48515b", "#594d60", "#465b5e", "#675451"][index % 4];
    // Pixel-stepped silhouette, inset glass, chamfer highlights and control
    // strip are drawn as a crisp 40 px asset over the shallow 3D housing.
    pixel(ctx, "#252a35", 4, 5, 32, 26);
    pixel(ctx, outline, 5, 3, 29, 30);
    pixel(ctx, outline, 3, 6, 34, 23);
    pixel(ctx, shell, 6, 5, 28, 25);
    pixel(ctx, "#87908a", 8, 6, 23, 2);
    pixel(ctx, "#a9a08e", 7, 8, 1, 17);
    pixel(ctx, "#343946", 8, 9, 24, 16);
    pixel(ctx, powered ? "#172b38" : "#202832", 10, 11, 20, 12);
    if (powered) {
      if (variant === "live") {
        liveMonitorScreen(ctx, index);
      } else {
        pixel(ctx, glow, 12, 13, 2, 1);
        pixel(ctx, glow, 14, 14, 2, 1);
        pixel(ctx, glow, 12, 15, 2, 1);
        pixel(ctx, "#ffdfaa", 17, 13, 1, 3);
        pixel(ctx, "#568f9c", 20, 13, 8, 1);
        pixel(ctx, glow, 20, 16, 7, 1);
        pixel(ctx, "#ffdfaa", 12, 19, 12, 1);
        pixel(ctx, "#6f9eaa", 12, 21, 8, 1);
      }
    } else {
      pixel(ctx, "#454358", 12, 13, 12, 1);
      pixel(ctx, "#383749", 13, 16, 11, 5);
    }
    pixel(ctx, "#c4b49d", 9, 27, 22, 2);
    pixel(ctx, "#ded0b6", 11, 28, 14, 1);
    pixel(ctx, "#2e3440", 17, 29, 6, 4);
    pixel(ctx, shell, 12, 32, 16, 2);
    pixel(ctx, outline, 9, 34, 23, 2);
    pixel(ctx, "#b7a48f", 11, 34, 18, 1);
    pixel(ctx, powered ? glow : "#777469", 30, 28, 2, 2);
    pixel(ctx, "#e8d5b3", 7, 7, 2, 1);
    pixel(ctx, "#e8d5b3", 31, 7, 2, 1);
  });
}

export function monitorEmissionArt(index: number): THREE.CanvasTexture {
  return texture(40, 40, (ctx) => liveMonitorScreen(ctx, index));
}

export function terminalArt(): THREE.CanvasTexture {
  return texture(42, 50, (ctx) => {
    pixel(ctx, outline, 6, 5, 30, 35);
    pixel(ctx, outline, 8, 3, 26, 39);
    pixel(ctx, "#855f84", 9, 6, 25, 34);
    pixel(ctx, "#c39aaf", 9, 6, 20, 5);
    pixel(ctx, "#fae7cd", 11, 9, 21, 27);
    pixel(ctx, "#fff4db", 12, 10, 18, 3);
    pixel(ctx, "#2d4455", 13, 13, 17, 20);
    pixel(ctx, "#466f77", 14, 14, 13, 3);
    pixel(ctx, "#b1f0d6", 16, 19, 12, 2);
    pixel(ctx, "#81b3aa", 16, 24, 9, 2);
    pixel(ctx, "#f4c898", 16, 28, 11, 1);
    pixel(ctx, "#edf7d9", 20, 31, 3, 2);
    pixel(ctx, outline, 16, 40, 11, 6);
    pixel(ctx, "#9f8296", 18, 41, 7, 3);
    pixel(ctx, outline, 9, 46, 25, 3);
    pixel(ctx, "#f8e8c9", 12, 46, 18, 1);
    speckle(ctx, "#fff9e5", [[12, 7], [13, 7], [11, 13], [12, 13]]);
  });
}

function monsteraLeaf(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  width: number, height: number, angle: number, color: string, highlight: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  oval(ctx, "#204a46", 0, 0, width + 1, height + 1);
  oval(ctx, color, 0, 0, width, height);
  speckle(ctx, highlight, [
    [-Math.floor(width * 0.6), -3], [-Math.floor(width * 0.4), -6],
    [-Math.floor(width * 0.3), 4], [Math.floor(width * 0.4), -5],
    [Math.floor(width * 0.6), 2],
  ]);
  for (const side of [-1, 1]) {
    for (let step = 2; step < width * 0.55; step += 2) {
      pixel(ctx, highlight, side * step, -Math.floor(step * 0.35), 2, 1);
      pixel(ctx, "#256a58", side * step, Math.floor(step * 0.4), 2, 1);
    }
  }
  for (const side of [-1, 1]) {
    for (const [row, depth] of [
      [-Math.floor(height * 0.52), Math.max(3, Math.floor(width * 0.28))],
      [Math.floor(height * 0.18), Math.max(4, Math.floor(width * 0.4))],
    ]) {
      for (let step = 0; step < 4; step++) {
        const bite = Math.round(depth - Math.abs(step - 1.5) * 0.65);
        ctx.clearRect(side < 0 ? -width - 1 : width + 1 - bite, row + step, bite, 1);
      }
    }
    const holeX = side < 0 ? -Math.floor(width * 0.36) : Math.floor(width * 0.36) - 3;
    ctx.clearRect(holeX, -2, 3, 5);
  }
  ctx.clearRect(-2, -height - 1, 4, Math.max(4, Math.floor(height * 0.48)));
  pixel(ctx, "#b9d89b", -1, -height + 5, 2, height * 2 - 9);
  ctx.restore();
}

export function monsteraArt(variant = 0): THREE.CanvasTexture {
  return texture(80, 80, (ctx) => {
    const deep = ["#244d4d", "#344c43", "#26474a"][variant % 3];
    const mid = ["#287e5a", "#3f7954", "#2d765f"][variant % 3];
    const light = ["#a7d99e", "#bbd491", "#a3d6b0"][variant % 3];
    // Pixel-cluster stems are drawn first so overlapping fronds retain depth.
    for (const [x1, y1, x2, y2, shade] of [
      [39, 75, 40, 24, deep], [39, 67, 17, 40, deep], [40, 66, 64, 40, deep],
      [40, 70, 25, 56, "#4a7b50"], [41, 69, 57, 55, "#4a7b50"],
    ] as const) {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let step = 0; step <= steps; step += 3) {
        const px = Math.round(x1 + (x2 - x1) * step / steps);
        const py = Math.round(y1 + (y2 - y1) * step / steps);
        pixel(ctx, shade, px, py, 3, 3);
        if (step % 2 === 0) pixel(ctx, "#8bc194", px + 1, py, 1, 2);
      }
    }
    const leaves = variant % 3 === 0 ? [
      [27, 57, 12, 9, -0.25], [20, 40, 17, 13, -0.32], [58, 41, 17, 13, 0.27],
      [39, 19, 22, 17, 0.07], [13, 55, 12, 10, -0.58], [67, 56, 12, 10, 0.55],
      [45, 35, 15, 12, 0.72], [34, 43, 14, 11, -0.82],
    ] : variant % 3 === 1 ? [
      [29, 57, 12, 9, -0.48], [18, 43, 17, 13, -0.6], [60, 45, 16, 13, 0.42],
      [37, 21, 20, 17, 0.22], [29, 35, 16, 12, 0.62], [52, 33, 16, 12, -0.35],
      [12, 57, 11, 9, -0.35], [47, 52, 13, 10, 0.64],
    ] : [
      [30, 55, 12, 10, -0.3], [20, 42, 16, 13, 0.18], [61, 40, 16, 13, -0.27],
      [41, 18, 21, 17, -0.1], [14, 55, 11, 9, -0.62], [65, 57, 13, 10, 0.48],
      [50, 35, 15, 12, -0.7], [35, 39, 13, 11, 0.76],
    ];
    for (const [index, [x, y, width, height, angle]] of leaves.entries()) {
      const palette = index % 3 === 0 ? ["#4aab77", light] : [mid, index % 2 ? "#79c988" : light];
      monsteraLeaf(ctx, x, y, width, height, angle, palette[0], palette[1]);
    }
    pixel(ctx, deep, 39, 68, 2, 9);
    pixel(ctx, "#8bc194", 40, 72, 1, 5);
  });
}

/**
 * Provisional floor-plant art revision. Unlike monsteraArt (the immutable
 * production baseline), this texture includes its pot and is mounted as one
 * complete, floor-pivoted cutout in the plant review fixture.
 */
export function floorPlantV01Art(): THREE.CanvasTexture {
  const cell = 2;
  return texture(96, 112, (ctx) => {
    const px = (x: number, y: number, color: string) => pixel(ctx, color, x * cell, y * cell, cell, cell);
    const canopyCenter = 24;
    const canopyWidth = 0.72;
    const foliagePx = (x: number, y: number, color: string) =>
      px(canopyCenter + Math.round((x - canopyCenter) * canopyWidth), y, color);
    const ramp = { outline: "#26342d", deep: "#2c5841", shade: "#477247", mid: "#66914f", light: "#a5b568", sun: "#dbbe70" };
    const stem = (x1: number, y1: number, x2: number, y2: number) => {
      x1 = canopyCenter + Math.round((x1 - canopyCenter) * canopyWidth);
      x2 = canopyCenter + Math.round((x2 - canopyCenter) * canopyWidth);
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let step = 0; step <= steps; step++) {
        const x = Math.round(x1 + (x2 - x1) * step / Math.max(steps, 1));
        const y = Math.round(y1 + (y2 - y1) * step / Math.max(steps, 1));
        px(x, y, ramp.shade);
        if (step % 4 === 0) px(x + 1, y, ramp.mid);
      }
    };
    const canopy = (cx: number, cy: number, rows: readonly (readonly [number, number])[], seed: number) => {
      rows.forEach(([offset, width], row) => {
        for (let col = 0; col < width; col++) {
          const x = cx + offset + col, y = cy + row;
          if (x < 1 || x > 46 || y < 1 || y > 40) continue;
          // Small transparent bites separate leaf lobes and keep the crown from becoming a ball.
          if ((row === 3 && (col === width - 2 || col === 2) && seed % 2 === 0) ||
              (row === 5 && col === Math.floor(width / 2) && seed % 3 === 1)) continue;
          const edge = col === 0 || col === width - 1 ||
            (row === rows.length - 1 && col % 3 === 0);
          const topLight = row < 2 && (col + seed) % 3 !== 0;
          const litFleck = (row * 7 + col * 11 + seed * 3) % 9 === 0;
          const shade = row > rows.length * 0.76 || (col < 2 && row > rows.length * 0.56);
          const color = edge ? ramp.deep : topLight ? ramp.light : shade ? ramp.shade : litFleck ? ramp.sun :
            (row + col + seed) % 3 === 0 ? ramp.mid : ramp.shade;
          foliagePx(x, y, color);
        }
      });
    };

    // Branches sit behind the foliage. Stepped paths retain a crisp two-pixel grid.
    stem(23, 43, 24, 10);
    stem(23, 35, 12, 21);
    stem(24, 34, 37, 19);
    stem(23, 39, 12, 31);
    stem(24, 39, 38, 32);
    stem(23, 28, 17, 17);
    stem(25, 28, 32, 16);
    canopy(22, 4, [[5, 2], [3, 6], [2, 9], [1, 12], [0, 14], [0, 14], [1, 12], [2, 10], [3, 7], [5, 3]], 1);
    canopy(12, 13, [[4, 2], [2, 6], [1, 9], [0, 11], [0, 12], [1, 10], [3, 7], [4, 4]], 2);
    canopy(29, 12, [[4, 3], [2, 7], [1, 10], [0, 12], [0, 11], [2, 8], [3, 6], [5, 3]], 4);
    canopy(7, 22, [[4, 3], [2, 7], [1, 11], [0, 12], [0, 11], [2, 8], [3, 5]], 0);
    canopy(5, 18, [[3, 2], [1, 5], [0, 8], [0, 9], [2, 6], [3, 3]], 3);
    canopy(16, 22, [[4, 2], [2, 6], [1, 9], [0, 11], [0, 10], [1, 8], [3, 5]], 3);
    canopy(18, 16, [[3, 2], [1, 5], [0, 8], [0, 9], [2, 7], [4, 4]], 0);
    canopy(27, 22, [[4, 3], [2, 7], [1, 11], [0, 13], [0, 12], [1, 9], [3, 6], [5, 3]], 1);
    canopy(25, 16, [[3, 2], [1, 5], [0, 8], [0, 9], [2, 7], [4, 4]], 2);
    canopy(34, 25, [[4, 2], [2, 6], [1, 9], [0, 10], [0, 9], [2, 6], [3, 4]], 2);
    canopy(10, 29, [[3, 3], [1, 7], [0, 10], [0, 10], [1, 8], [3, 5]], 4);
    canopy(31, 29, [[4, 2], [2, 6], [1, 10], [0, 11], [0, 9], [2, 6], [4, 3]], 0);
    canopy(19, 30, [[3, 2], [1, 5], [0, 8], [0, 9], [2, 7], [4, 4]], 1);
    canopy(25, 31, [[3, 2], [1, 5], [0, 8], [0, 9], [2, 7], [4, 4]], 3);
    // Full authored planter: dark silhouette, thick cream rim, warm shaded ceramic body.
    const row = (y: number, left: number, right: number, fill: string, shade: string) => {
      for (let x = left; x <= right; x++) px(x, y, x < left + 2 ? ramp.outline : x > right - 2 ? ramp.outline : x < left + 6 ? shade : fill);
    };
    row(41, 13, 34, ramp.outline, ramp.outline);
    row(42, 12, 35, "#e8d8b8", "#b7a58a");
    row(43, 13, 34, "#51483b", "#403b32");
    [[44, 14, 33], [45, 13, 34], [46, 13, 34], [47, 14, 33], [48, 14, 33],
      [49, 15, 32], [50, 15, 32], [51, 16, 31], [52, 16, 31]].forEach(([y, left, right]) =>
      row(y, left, right, "#d4c39f", "#97866a"));
    row(53, 17, 30, "#8d775c", "#54483b");
    row(54, 18, 29, ramp.outline, ramp.outline);
    for (let y = 45; y < 52; y += 2) { px(16, y, "#eee2c3"); px(17, y, "#eee2c3"); }
    px(23, 46, "#887858"); px(24, 46, "#887858");
    px(23, 47, "#eee2c3"); px(24, 47, "#eee2c3");
    // Soil and stem connection remain visible above the rim.
    for (let x = 17; x <= 30; x += 3) px(x, 42, "#5d4938");
  });
}

/** Art-directed v02 foliage layer: broad leaf canopy, clustered texture, visible warm branchwork. */
export function floorPlantV02FoliageArt(): THREE.CanvasTexture {
  return texture(96, 135, (ctx) => {
    const cell = 2;
    const px = (x: number, y: number, color: string) => pixel(ctx, color, x * cell, y * cell, cell, cell);
    const foliage = new Map<string, string>();
    const put = (x: number, y: number, color: string) => foliage.set(`${x},${y}`, color);
    const trunk = (x: number, y: number, shade = "#67472f") => { pixel(ctx, shade, x * cell, y * cell, cell, cell); };

    // Slender branching core. Drawn first so foliage naturally occludes its ends.
    for (let y = 40; y <= 55; y++) trunk(24, y, y < 44 ? "#795435" : "#62432e");
    const branch = (x1: number, y1: number, x2: number, y2: number) => {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(x1 + (x2 - x1) * i / steps);
        const y = Math.round(y1 + (y2 - y1) * i / steps);
        trunk(x, y);
        if (i % 3 === 0) pixel(ctx, "#a77a4a", x * cell, y * cell, 1, cell);
      }
    };
    branch(24, 37, 15, 20); branch(24, 36, 33, 19);
    branch(24, 30, 19, 16); branch(24, 30, 29, 15);

    // Continuous, asymmetric crown silhouette; its contour is a tree canopy, not a stack of balls.
    const spans: readonly [number, number][] = [
      [22, 26], [19, 29], [16, 32], [13, 35], [10, 38], [8, 40],
      [6, 42], [5, 43], [4, 43], [3, 42], [3, 42], [3, 43],
      [4, 43], [4, 42], [4, 42], [5, 41], [5, 40], [6, 40],
      [6, 39], [7, 39], [7, 38], [8, 38], [8, 37], [9, 37],
      [10, 36], [10, 35], [11, 35], [12, 34], [13, 33], [14, 32],
      [13, 32], [14, 32], [15, 31], [15, 31], [16, 30], [16, 30],
      [17, 29], [18, 28], [19, 27], [20, 26], [21, 25], [22, 24],
    ];
    spans.forEach(([left, right], y) => {
      for (let x = left; x <= right; x++) {
        const edge = x === left || x === right || (x === left + 1 && y % 3 === 0) || (x === right - 1 && y % 4 === 0);
        put(x, y, edge ? "#174c38" : "#236746");
      }
    });

    // Ten irregular leaf clusters give the crown depth. They overlap into the single canopy,
    // with brighter leaf tips and warm blooms biased toward the upper-left light source.
    const clusters = [
      { cx: 22, cy: 4, rx: 3, ry: 4, seed: 2 },
      { cx: 15, cy: 10, rx: 5, ry: 4, seed: 7 },
      { cx: 28, cy: 10, rx: 5, ry: 5, seed: 3 },
      { cx: 9, cy: 17, rx: 4, ry: 5, seed: 9 },
      { cx: 20, cy: 17, rx: 6, ry: 5, seed: 1 },
      { cx: 34, cy: 17, rx: 5, ry: 5, seed: 6 },
      { cx: 11, cy: 25, rx: 5, ry: 5, seed: 4 },
      { cx: 23, cy: 25, rx: 6, ry: 5, seed: 8 },
      { cx: 35, cy: 26, rx: 5, ry: 5, seed: 5 },
      { cx: 23, cy: 32, rx: 7, ry: 6, seed: 10 },
    ] as const;
    for (const { cx, cy, rx, ry, seed } of clusters) {
      for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
        const x = cx + dx; const y = cy + dy;
        if (!foliage.has(`${x},${y}`)) continue;
        const dist = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        if (dist > 1.18 || (dist > 0.84 && (x * 3 + y * 5 + seed) % 3 === 0)) continue;
        const litSide = dx <= 0 && dy <= 0;
        const color = dist > 0.78 ? "#174c38"
          : dist > 0.5 ? "#236746"
          : litSide && (dx + dy + seed) % 3 !== 0 ? "#55a86b" : "#348a55";
        put(x, y, color);
      }
    }
    // Tight, deliberately placed warm leaf tips replace scattered pixel noise.
    for (const [x, y] of [[14, 9], [26, 6], [12, 17], [20, 15], [32, 16], [9, 23], [25, 23], [34, 25], [16, 29], [28, 31]] as const) {
      put(x, y, "#e2c65d");
      put(x - 1, y, "#8dbd69");
      put(x, y + 1, "#8dbd69");
    }
    for (const [point, color] of foliage) {
      const [x, y] = point.split(",").map(Number);
      px(x, y, color);
    }
    // A few fine warm branch accents sit above the leaves so the woody structure reads
    // through the canopy, while most branch tips stay naturally occluded by foliage.
    const visibleBranch = (x1: number, y1: number, x2: number, y2: number) => {
      const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
      for (let i = 0; i <= steps; i++) {
        const x = Math.round(x1 + (x2 - x1) * i / Math.max(steps, 1));
        const y = Math.round(y1 + (y2 - y1) * i / Math.max(steps, 1));
        pixel(ctx, i % 4 === 0 ? "#a77a4a" : "#67472f", x * cell, y * cell, 1, cell);
      }
    };
    visibleBranch(24, 37, 19, 32); visibleBranch(24, 37, 29, 31);
    for (let y = 38; y <= 55; y++) pixel(ctx, y % 6 === 0 ? "#a77a4a" : "#67472f", 24 * cell, y * cell, 1, cell);
  });
}

/** Independent 96×135 ceramic pot layer, aligned to the foliage canvas. */
export function floorPlantV02PotArt(): THREE.CanvasTexture {
  const cell = 2;
  return texture(96, 135, (ctx) => {
    const px = (x: number, y: number, color: string) => pixel(ctx, color, x * cell, y * cell, cell, cell);
    // Broad dark lip, pale inset, square shoulders, slightly tapered sides, dark foot.
    for (let x = 13; x <= 34; x++) px(x, 53, "#302c2a");
    for (let x = 14; x <= 33; x++) px(x, 54, x < 17 ? "#302c2a" : "#e9dbc1");
    for (let x = 15; x <= 32; x++) px(x, 55, x < 18 ? "#614f3f" : "#302c2a");
    const rows: readonly [number, number, number][] = [
      [56, 15, 32], [57, 15, 32], [58, 16, 31], [59, 16, 31],
      [60, 17, 30], [61, 17, 30], [62, 18, 29], [63, 18, 29], [64, 19, 28],
    ];
    for (const [y, left, right] of rows) for (let x = left; x <= right; x++) {
      const edge = x === left || x === right;
      const shade = x >= right - 4 || y >= 63;
      px(x, y, edge ? "#302c2a" : shade ? "#b5a185" : x <= left + 2 ? "#f6ead2" : "#e9dbc1");
    }
    for (let x = 19; x <= 28; x++) px(x, 65, "#302c2a");
    // Soil is kept on this layer so foliage and planter can be revised independently.
    for (let x = 17; x <= 30; x++) px(x, 55, x < 20 ? "#61452e" : "#302c2a");
  });
}

/** Composite preview/export texture for the two editable v02 layers. */
export function floorPlantV02Art(): THREE.CanvasTexture {
  const foliage = floorPlantV02FoliageArt();
  const pot = floorPlantV02PotArt();
  const map = texture(96, 135, (ctx) => {
    ctx.drawImage(foliage.image as HTMLCanvasElement, 0, 0);
    ctx.drawImage(pot.image as HTMLCanvasElement, 0, 0);
  });
  foliage.dispose(); pot.dispose();
  return map;
}

export function plantPotArt(index = 0): THREE.CanvasTexture {
  return texture(32, 32, (ctx) => {
    const pots = ["#bd8960", "#8d7b70", "#b27c67", "#a58b62"];
    const pot = pots[index % pots.length];
    pixel(ctx, "#284747", 5, 5, 22, 3);
    pixel(ctx, "#f0d7a9", 7, 6, 18, 2);
    pixel(ctx, "#293d3d", 7, 8, 18, 2);
    pixel(ctx, "#473e3e", 8, 10, 16, 15);
    pixel(ctx, pot, 9, 10, 14, 13);
    pixel(ctx, "#d7aa78", 10, 11, 2, 10);
    pixel(ctx, "#e2bb88", 12, 12, 1, 8);
    pixel(ctx, "#694d46", 23, 12, 2, 10);
    pixel(ctx, "#4e4545", 10, 23, 12, 3);
    pixel(ctx, "#ead0a1", 12, 26, 8, 1);
    // Small painted tile motif anchors the pot to the office's retro-computer world.
    const emblems = ["#77c9b3", "#d4b77d", "#c49ad9", "#b8d7dc"];
    pixel(ctx, "#3a4545", 14, 15, 4, 5);
    pixel(ctx, emblems[index % emblems.length], 15, 16, 2, 3);
  });
}

export function bookSpineArt(): THREE.CanvasTexture {
  return texture(16, 32, (ctx) => {
    pixel(ctx, "#292d3b", 1, 1, 14, 30);
    pixel(ctx, "#d8c49c", 2, 2, 12, 27);
    pixel(ctx, "#fff0c9", 3, 3, 2, 24);
    pixel(ctx, "#77605a", 12, 3, 1, 24);
    pixel(ctx, "#8ba999", 4, 5, 7, 3);
    pixel(ctx, "#415461", 4, 9, 7, 1);
    pixel(ctx, "#b78970", 4, 12, 6, 2);
    pixel(ctx, "#596978", 4, 16, 7, 1);
    pixel(ctx, "#e6d7b5", 4, 20, 6, 1);
    pixel(ctx, "#8c7898", 4, 23, 7, 2);
    pixel(ctx, "#342f3c", 2, 28, 12, 1);
  });
}

export function upholsteryArt(index = 0): THREE.CanvasTexture {
  return texture(32, 32, (ctx) => {
    const palettes = [
      ["#416e61", "#588b77", "#89ad90", "#31574f"],
      ["#625777", "#79698b", "#a38ba1", "#4f4967"],
      ["#815f58", "#a77b69", "#c29a7c", "#694e50"],
      ["#486478", "#638198", "#93a9ac", "#3d5369"],
    ];
    const [shadow, base, light, edge] = palettes[index % palettes.length];
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, 32, 32);
    pixel(ctx, edge, 0, 0, 32, 3);
    pixel(ctx, base, 2, 3, 28, 26);
    pixel(ctx, light, 3, 4, 26, 2);
    // Broad pixel seams and tufted panels read at gameplay scale; the small
    // weave clusters stay inside those authored shapes rather than becoming noise.
    for (const seamX of [10, 21]) {
      pixel(ctx, shadow, seamX, 7, 1, 18);
      pixel(ctx, light, seamX + 1, 7, 1, 17);
    }
    for (const y of [13, 22]) {
      pixel(ctx, shadow, 4, y, 24, 1);
      pixel(ctx, light, 5, y + 1, 22, 1);
    }
    for (const [x, y] of [[6, 8], [16, 8], [25, 8], [6, 17], [16, 17], [25, 17], [6, 26], [16, 26], [25, 26]]) {
      pixel(ctx, light, x, y, 2, 1);
      pixel(ctx, shadow, x + 2, y + 2, 2, 1);
    }
    pixel(ctx, edge, 2, 27, 28, 2);
  });
}

export function bookcaseArt(index: number): THREE.CanvasTexture {
  return texture(64, 96, (ctx) => {
    const spines = ["#89c2a3", "#dfae83", "#b79bd3", "#d78e85", "#a1bad1", "#ead09b"];
    pixel(ctx, outline, 5, 3, 54, 91);
    pixel(ctx, "#866475", 8, 6, 48, 85);
    pixel(ctx, "#b58a7e", 9, 7, 46, 4);
    pixel(ctx, "#39394d", 12, 12, 40, 68);
    for (let shelf = 0; shelf < 3; shelf++) {
      const bottom = 33 + shelf * 22;
      for (let book = 0; book < 7; book++) {
        const height = 12 + (book * 3 + shelf * 5 + index * 2) % 7;
        const x = 13 + book * 6;
        pixel(ctx, outline, x, bottom - height, 5, height);
        pixel(ctx, spines[(book + shelf + index) % spines.length], x + 1, bottom - height + 1, 3, height - 2);
        pixel(ctx, "#f9e4be", x + 2, bottom - height + 4, 1, 2);
      }
      pixel(ctx, "#c39a82", 10, bottom, 44, 4);
      pixel(ctx, "#f1d0a1", 12, bottom, 37, 1);
    }
    pixel(ctx, "#6b576b", 12, 81, 40, 8);
    pixel(ctx, "#d6aa88", 15, 82, 34, 2);
    pixel(ctx, outline, 9, 91, 46, 3);
  });
}

export function workflowKitArt(): THREE.CanvasTexture {
  return texture(28, 24, (ctx) => {
    pixel(ctx, outline, 3, 10, 23, 11);
    pixel(ctx, "#72617c", 4, 11, 20, 8);
    pixel(ctx, "#9c83a1", 5, 11, 15, 3);
    pixel(ctx, "#d1a58c", 7, 6, 13, 6);
    pixel(ctx, "#f2d5a1", 8, 7, 10, 3);
    pixel(ctx, "#eff5d3", 11, 3, 11, 7);
    pixel(ctx, "#77b9a4", 12, 4, 7, 2);
    pixel(ctx, "#f7deaa", 13, 7, 6, 1);
    pixel(ctx, "#aad4b0", 6, 16, 14, 2);
    pixel(ctx, outline, 4, 21, 21, 2);
  });
}

export function deskArt(index: number): THREE.CanvasTexture {
  return texture(80, 70, (ctx) => {
    const top = index % 2 ? "#ead4bb" : "#f3ddba";
    pixel(ctx, outline, 13, 21, 57, 20);
    pixel(ctx, outline, 9, 25, 58, 17);
    pixel(ctx, "#785e78", 11, 30, 57, 16);
    pixel(ctx, "#a97e7f", 10, 26, 56, 15);
    pixel(ctx, "#f8e8c7", 17, 19, 49, 8);
    pixel(ctx, top, 13, 24, 52, 10);
    pixel(ctx, "#fff4d6", 20, 19, 39, 2);
    pixel(ctx, "#d4af9b", 13, 32, 52, 3);
    pixel(ctx, "#9a6d79", 14, 37, 52, 4);
    pixel(ctx, "#efbda2", 19, 32, 26, 2);
    pixel(ctx, "#564664", 14, 42, 10, 22);
    pixel(ctx, "#8c687e", 15, 43, 6, 18);
    pixel(ctx, "#d8a69c", 16, 45, 2, 5);
    pixel(ctx, "#564664", 58, 41, 10, 22);
    pixel(ctx, "#8c687e", 60, 42, 6, 17);
    pixel(ctx, "#d8a69c", 60, 45, 2, 5);
    pixel(ctx, outline, 12, 62, 13, 5);
    pixel(ctx, outline, 56, 61, 14, 5);
    pixel(ctx, "#382d4b", 28, 37, 4, 2);
    pixel(ctx, "#382d4b", 46, 37, 4, 2);
    speckle(ctx, "#fff7de", [[21, 22], [23, 22], [59, 23], [61, 23]]);
  });
}

export function deskSurfaceArt(index: number): THREE.CanvasTexture {
  return texture(96, 48, (ctx) => {
    const boards = ["#c9986c", "#d0a276", "#c39167", "#d1a276"];
    ctx.fillStyle = "#987253";
    ctx.fillRect(0, 0, 96, 48);
    ctx.fillStyle = boards[index % boards.length];
    ctx.fillRect(3, 3, 90, 42);
    for (let row = 0; row < 3; row++) {
      const y = 5 + row * 13;
      ctx.fillStyle = boards[(index + row + 1) % boards.length];
      ctx.fillRect(5, y, 86, 11);
      ctx.fillStyle = "#e9c69b";
      ctx.fillRect(7, y + 1, 82, 1);
      ctx.fillStyle = "#8a674d";
      ctx.fillRect(5, y + 10, 86, 1);
      for (let grain = 0; grain < 5; grain++) {
        const gx = 10 + ((index * 17 + row * 23 + grain * 19) % 70);
        ctx.fillStyle = grain % 2 ? "#673c3510" : "#ffe0a618";
        ctx.fillRect(gx, y + 3 + grain % 5, 8 + grain % 4 * 3, 1);
      }
      ctx.fillStyle = "#ffe1aa";
      ctx.fillRect(12 + (index * 7 + row * 13) % 66, y + 5, 2, 1);
    }
    ctx.fillStyle = "#f3bf82";
    ctx.fillRect(4, 3, 88, 2);
    ctx.fillStyle = "#382b35";
    ctx.fillRect(3, 44, 90, 2);
  });
}

export function deskDetailArt(kind: DeskProp, index: number): THREE.CanvasTexture {
  return texture(32, 32, (ctx) => {
    const accent = ["#e3b38f", "#acd9c4", "#c4acdd", "#efd09d"][index % 4];
    switch (kind) {
      case "plant":
        pixel(ctx, "#477767", 13, 7, 5, 18);
        pixel(ctx, "#6db093", 5, 10, 11, 5);
        pixel(ctx, "#417e73", 19, 7, 9, 6);
        pixel(ctx, "#a1c68e", 10, 5, 8, 5);
        pixel(ctx, outline, 10, 22, 14, 9);
        pixel(ctx, "#a67979", 12, 23, 10, 6);
        pixel(ctx, accent, 13, 24, 8, 2);
        break;
      case "mug":
        pixel(ctx, outline, 8, 16, 18, 15);
        pixel(ctx, accent, 10, 17, 14, 12);
        pixel(ctx, "#fff3db", 11, 17, 10, 3);
        pixel(ctx, outline, 25, 19, 5, 8);
        pixel(ctx, accent, 26, 21, 3, 4);
        break;
      case "lamp":
        pixel(ctx, "#e6c997", 15, 18, 3, 10);
        pixel(ctx, outline, 8, 11, 20, 9);
        pixel(ctx, accent, 10, 12, 16, 6);
        pixel(ctx, "#fff1bb", 13, 18, 10, 3);
        pixel(ctx, outline, 10, 27, 15, 3);
        pixel(ctx, "#e6c997", 13, 28, 9, 1);
        break;
      case "books":
        pixel(ctx, outline, 4, 23, 26, 8);
        pixel(ctx, "#8db2a2", 6, 24, 21, 2);
        pixel(ctx, accent, 8, 27, 20, 2);
        pixel(ctx, outline, 10, 13, 15, 11);
        pixel(ctx, "#a792bd", 12, 14, 11, 9);
        pixel(ctx, "#f4e1bc", 13, 15, 2, 6);
        break;
      case "notes":
        pixel(ctx, outline, 7, 9, 19, 22);
        pixel(ctx, "#f1d89a", 9, 11, 15, 17);
        pixel(ctx, accent, 13, 9, 7, 3);
        pixel(ctx, "#a28285", 11, 17, 11, 2);
        pixel(ctx, "#a28285", 11, 21, 7, 2);
        pixel(ctx, "#fff1c0", 20, 25, 4, 3);
        break;
      case "headphones":
        pixel(ctx, outline, 8, 10, 16, 4);
        pixel(ctx, outline, 6, 14, 5, 15);
        pixel(ctx, outline, 21, 14, 5, 15);
        pixel(ctx, accent, 9, 11, 14, 2);
        pixel(ctx, "#ac8eac", 8, 18, 3, 8);
        pixel(ctx, "#ac8eac", 21, 18, 3, 8);
        pixel(ctx, outline, 8, 28, 17, 2);
        break;
    }
  });
}

export function keyboardArt(index = 0): THREE.CanvasTexture {
  return texture(48, 24, (ctx) => {
    const accents = ["#8bd6c4", "#d6ae78", "#bd9add", "#8fc4d0"];
    const accent = accents[index % accents.length];
    pixel(ctx, outline, 1, 3, 46, 19);
    pixel(ctx, "#252d39", 3, 2, 42, 19);
    pixel(ctx, "#52616b", 4, 3, 40, 2);
    pixel(ctx, "#3e4853", 3, 5, 42, 14);
    for (let row = 0; row < 3; row++) {
      const count = row === 2 ? 10 : 12;
      const gap = row === 2 ? 3 : 2;
      for (let key = 0; key < count; key++) {
        const x = 5 + key * (row === 2 ? 4 : 3);
        pixel(ctx, row === 0 && key === 0 ? accent : "#aab4ae", x, 7 + row * 3, gap, 2);
        pixel(ctx, "#e1d6bc", x, 7 + row * 3, gap - 1, 1);
      }
    }
    pixel(ctx, "#d5c8ad", 12, 17, 24, 1);
    pixel(ctx, "#131b24", 3, 20, 42, 1);
  });
}

export function mouseArt(index = 0): THREE.CanvasTexture {
  return texture(20, 24, (ctx) => {
    const accents = ["#8bd6c4", "#d6ae78", "#bd9add", "#8fc4d0"];
    const accent = accents[index % accents.length];
    pixel(ctx, outline, 5, 1, 10, 21);
    pixel(ctx, "#303944", 4, 3, 12, 16);
    pixel(ctx, "#68727a", 6, 4, 8, 8);
    pixel(ctx, accent, 9, 4, 2, 5);
    pixel(ctx, "#a6aba7", 7, 14, 6, 2);
    pixel(ctx, "#e2d4b5", 6, 19, 8, 1);
  });
}

export function chairArt(): THREE.CanvasTexture {
  return texture(40, 54, (ctx) => {
    pixel(ctx, outline, 8, 6, 26, 30);
    pixel(ctx, outline, 6, 9, 30, 24);
    pixel(ctx, "#6c608a", 9, 8, 24, 25);
    pixel(ctx, "#9b83ab", 11, 8, 20, 19);
    pixel(ctx, "#c9aecc", 14, 10, 14, 13);
    pixel(ctx, "#f1d9d0", 15, 10, 9, 2);
    pixel(ctx, outline, 7, 33, 28, 8);
    pixel(ctx, "#8b77a1", 10, 33, 23, 5);
    pixel(ctx, "#c7acc3", 12, 33, 14, 2);
    pixel(ctx, outline, 19, 41, 5, 8);
    pixel(ctx, "#6a5f80", 20, 41, 2, 6);
    pixel(ctx, outline, 10, 48, 24, 4);
    pixel(ctx, "#b2a2b8", 14, 48, 14, 1);
    speckle(ctx, "#f8e4d7", [[14, 15], [17, 14], [28, 23]]);
  });
}

export function loungeSofaArt(side: "left" | "right"): THREE.CanvasTexture {
  return texture(112, 64, (ctx) => {
    const fabric = side === "left" ? "#598c82" : "#82708f";
    const highlight = side === "left" ? "#a7c5ae" : "#c4aec0";
    const shade = side === "left" ? "#355f61" : "#645773";
    pixel(ctx, outline, 8, 16, 96, 40);
    pixel(ctx, fabric, 11, 18, 90, 34);
    pixel(ctx, highlight, 13, 19, 86, 5);
    for (let i = 0; i < 3; i++) {
      const x = 14 + i * 29;
      pixel(ctx, outline, x, 25, 27, 17);
      pixel(ctx, fabric, x + 2, 26, 23, 13);
      pixel(ctx, highlight, x + 3, 27, 19, 3);
      pixel(ctx, shade, x + 3, 39, 21, 2);
      pixel(ctx, outline, x, 42, 27, 11);
      pixel(ctx, highlight, x + 2, 43, 23, 4);
      pixel(ctx, fabric, x + 2, 47, 23, 4);
    }
    pixel(ctx, outline, 4, 35, 13, 21);
    pixel(ctx, outline, 95, 35, 13, 21);
    pixel(ctx, fabric, 6, 37, 9, 15);
    pixel(ctx, fabric, 97, 37, 9, 15);
    pixel(ctx, highlight, 7, 38, 7, 3);
    pixel(ctx, highlight, 98, 38, 7, 3);
    pixel(ctx, shade, 16, 54, 80, 3);
    pixel(ctx, outline, 18, 56, 10, 6);
    pixel(ctx, outline, 84, 56, 10, 6);
    pixel(ctx, "#bd997b", 20, 56, 6, 4);
    pixel(ctx, "#bd997b", 86, 56, 6, 4);
    const pillowX = side === "left" ? 17 : 76;
    pixel(ctx, outline, pillowX, 30, 17, 13);
    pixel(ctx, side === "left" ? "#e6c49e" : "#b5d7c1", pillowX + 2, 31, 13, 10);
    pixel(ctx, "#fff0d3", pillowX + 4, 32, 8, 2);
  });
}

export function loungeFrontArt(side: "left" | "right"): THREE.CanvasTexture {
  return texture(112, 28, (ctx) => {
    const fabric = side === "left" ? "#598c82" : "#82708f";
    const highlight = side === "left" ? "#b2d4bc" : "#d0bbcf";
    const shade = side === "left" ? "#355f61" : "#645773";
    pixel(ctx, outline, 7, 3, 98, 21);
    pixel(ctx, fabric, 9, 5, 94, 16);
    pixel(ctx, highlight, 10, 6, 92, 3);
    pixel(ctx, shade, 9, 19, 94, 3);
    for (const x of [38, 74]) pixel(ctx, shade, x, 10, 2, 11);
    pixel(ctx, outline, 3, 2, 10, 23);
    pixel(ctx, outline, 99, 2, 10, 23);
    pixel(ctx, highlight, 5, 4, 6, 3);
    pixel(ctx, highlight, 101, 4, 6, 3);
  });
}

export function coreBodyArt(): THREE.CanvasTexture {
  return texture(48, 64, (ctx) => {
    pixel(ctx, outline, 7, 46, 36, 14);
    pixel(ctx, "#765b68", 9, 47, 31, 11);
    pixel(ctx, "#b18683", 10, 48, 24, 5);
    pixel(ctx, "#e2b698", 11, 48, 19, 2);
    pixel(ctx, "#533f53", 11, 55, 28, 2);
    pixel(ctx, "#e6c4a4", 13, 55, 6, 1);
    pixel(ctx, "#e6c4a4", 28, 55, 6, 1);
    pixel(ctx, outline, 10, 59, 8, 3);
    pixel(ctx, outline, 32, 59, 8, 3);

    pixel(ctx, outline, 9, 11, 32, 36);
    pixel(ctx, "#775c73", 11, 13, 27, 32);
    pixel(ctx, "#a8838d", 12, 14, 22, 3);
    pixel(ctx, "#d9b49f", 12, 18, 2, 23);
    pixel(ctx, "#4c465d", 15, 18, 20, 23);
    pixel(ctx, "#356a74", 17, 20, 16, 17);
    pixel(ctx, "#579e96", 18, 21, 13, 11);
    pixel(ctx, "#9bd4ae", 19, 22, 9, 6);
    pixel(ctx, "#e8e6af", 21, 24, 4, 4);
    pixel(ctx, "#fff1ba", 22, 24, 2, 2);
    pixel(ctx, "#377778", 20, 30, 10, 2);
    pixel(ctx, "#f7d9a5", 19, 39, 3, 2);
    pixel(ctx, "#8dd2aa", 24, 39, 3, 2);
    pixel(ctx, "#f7d9a5", 29, 39, 3, 2);

    pixel(ctx, outline, 7, 8, 36, 5);
    pixel(ctx, "#9c7882", 9, 8, 32, 3);
    pixel(ctx, "#f2c9a5", 11, 8, 24, 1);
    pixel(ctx, "#533f53", 6, 42, 36, 5);
    pixel(ctx, "#d4a48e", 9, 42, 27, 2);
    pixel(ctx, "#f8e3b9", 10, 43, 15, 1);
    speckle(ctx, "#fce6bd", [[12, 15], [36, 15], [12, 48], [39, 48]]);
  });
}

export function contextConsoleArt(): THREE.CanvasTexture {
  return texture(64, 63, (ctx) => {
    pixel(ctx, outline, 13, 8, 41, 36);
    pixel(ctx, "#706493", 16, 6, 34, 35);
    pixel(ctx, "#ad9cc6", 18, 7, 26, 30);
    pixel(ctx, "#eddaee", 20, 9, 23, 25);
    pixel(ctx, "#34485c", 22, 13, 20, 19);
    pixel(ctx, "#517883", 23, 14, 15, 3);
    pixel(ctx, "#a5f0cc", 25, 19, 13, 2);
    pixel(ctx, "#b9d5e2", 25, 24, 8, 2);
    pixel(ctx, "#f8e4aa", 25, 29, 12, 1);
    pixel(ctx, outline, 7, 39, 50, 17);
    pixel(ctx, "#866f9c", 9, 40, 46, 13);
    pixel(ctx, "#c6b3d0", 12, 40, 38, 8);
    pixel(ctx, "#f9ebd8", 14, 41, 31, 2);
    pixel(ctx, outline, 10, 51, 10, 11);
    pixel(ctx, "#706184", 12, 52, 7, 8);
    pixel(ctx, outline, 44, 51, 10, 11);
    pixel(ctx, "#706184", 46, 52, 6, 8);
    speckle(ctx, "#fff9e5", [[19, 11], [20, 11], [50, 43], [51, 43]]);
  });
}

export function stackArt(index: number): THREE.CanvasTexture {
  return texture(40, 52, (ctx) => {
    pixel(ctx, outline, 6, 36, 29, 11);
    pixel(ctx, "#ab829e", 9, 36, 23, 8);
    pixel(ctx, "#f7e7c7", 11, 36, 17, 2);
    pixel(ctx, outline, 9, 25, 25, 10);
    pixel(ctx, index % 2 ? "#91ceb0" : "#e3b695", 12, 26, 19, 5);
    pixel(ctx, "#fff0d1", 13, 26, 10, 1);
    pixel(ctx, outline, 4, 15, 25, 9);
    pixel(ctx, "#9d90bb", 7, 16, 19, 5);
    pixel(ctx, "#e6d5ef", 8, 16, 9, 1);
    pixel(ctx, outline, 14, 6, 22, 9);
    pixel(ctx, "#e5bd91", 17, 7, 16, 6);
    pixel(ctx, "#f9e8b7", 18, 7, 11, 1);
    pixel(ctx, outline, 12, 47, 22, 3);
    speckle(ctx, "#ebdcce", [[8, 19], [10, 20], [20, 29], [14, 40]]);
  });
}

export function posterArt(index: number): THREE.CanvasTexture {
  return texture(36, 44, (ctx) => {
    pixel(ctx, outline, 2, 3, 32, 38);
    pixel(ctx, "#ab8ea7", 4, 4, 28, 35);
    pixel(ctx, "#eedadd", 6, 6, 24, 32);
    pixel(ctx, index % 2 ? "#d99b97" : "#83b9ae", 8, 8, 20, 27);
    oval(ctx, "#fff2d4", index % 2 ? 20 : 16, 19, 5, 7);
    pixel(ctx, "#474964", 15, 22, 11, 3);
    pixel(ctx, "#f4ddac", 10, 29, 12, 2);
    speckle(ctx, "#fff9e5", [[8, 7], [9, 7], [27, 34]]);
  });
}

export function statusLightArt(): THREE.CanvasTexture {
  return texture(20, 26, (ctx) => {
    pixel(ctx, "#302d4a", 3, 4, 14, 19);
    pixel(ctx, "#726b92", 5, 5, 10, 14);
    pixel(ctx, "#a0f3d2", 6, 7, 8, 8);
    pixel(ctx, "#fff4d4", 8, 8, 3, 3);
    pixel(ctx, "#302d4a", 6, 22, 9, 3);
  });
}
