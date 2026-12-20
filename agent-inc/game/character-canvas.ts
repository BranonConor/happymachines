import { characterAppearanceById, characterAppearanceFor } from "./character-appearance-content";

export type CharacterPose = "idle" | "stepA" | "stepB" | "working" | "coffee" | "sitting";
export type Facing = "left" | "right" | "away";
export type CharacterAppearanceRef = number | string;

const outline = "#2d3049";
function pixel(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, width: number, height: number) {
  ctx.fillStyle = color; ctx.fillRect(x, y, width, height);
}
function oval(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number, rx: number, ry: number) {
  for (let dy = -ry; dy <= ry; dy++) {
    const span = Math.floor(rx * Math.sqrt(1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5))));
    pixel(ctx, color, cx - span, cy + dy, span * 2 + 1, 1);
  }
}

export function drawAgent(ctx: CanvasRenderingContext2D, id: CharacterAppearanceRef, pose: CharacterPose, facing: Facing) {
  const appearance = typeof id === "string" ? characterAppearanceById(id) : characterAppearanceFor(id);
  const { coat, shade, deep, hair, hairLight, skin, skinLight, accent } = appearance.palette;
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
    oval(ctx, outline, 16, 13, 10, 10);
    oval(ctx, hair, 16, 12, 9, 8);
    oval(ctx, hairLight, 13, 9, 5, 3);
    pixel(ctx, skin, 6, 16, 2, 3);
    pixel(ctx, skin, 24, 16, 2, 3);
    if (appearance.silhouette === "long") {
      pixel(ctx, hair, 7, 16, 4, 7);
      pixel(ctx, hair, 22, 16, 4, 7);
    } else if (appearance.silhouette === "curly") {
      pixel(ctx, hair, 7, 16, 5, 4);
      pixel(ctx, hairLight, 19, 8, 5, 2);
    } else if (appearance.silhouette === "headband") {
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

  switch (appearance.silhouette) {
    case "short":
      oval(ctx, hair, 14, 7, 8, 4);
      pixel(ctx, hairLight, 10, 5, 6, 2);
      pixel(ctx, hair, left ? 6 : 19, 10, 7, 5);
      break;
    case "long":
      oval(ctx, hair, 16, 7, 9, 5);
      pixel(ctx, hairLight, 12, 5, 6, 2);
      pixel(ctx, hair, 6, 12, 4, 8);
      pixel(ctx, hair, 23, 11, 3, 8);
      pixel(ctx, accent, 12, 22, 8, 2);
      break;
    case "curly":
      oval(ctx, hair, 16, 9, 10, 7);
      pixel(ctx, hairLight, 10, 5, 6, 2);
      pixel(ctx, hair, left ? 6 : 22, 12, 4, 6);
      pixel(ctx, outline, 10, 14, 5, 3);
      pixel(ctx, outline, 18, 14, 5, 3);
      pixel(ctx, outline, 15, 15, 3, 1);
      pixel(ctx, skinLight, 11, 15, 3, 1);
      pixel(ctx, skinLight, 19, 15, 3, 1);
      break;
    case "headband":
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
  if (pose === "coffee") {
    pixel(ctx, outline, left ? 1 : 25, 23, 6, 7);
    pixel(ctx, "#fff2d3", left ? 2 : 26, 24, 4, 5);
    pixel(ctx, shade, left ? 3 : 27, 26, 3, 1);
  }
  if (working) {
    pixel(ctx, accent, 12, 29, 8, 1);
  }
}


const portraits = new Map<CharacterAppearanceRef, string>();
export function agentPortrait(id: CharacterAppearanceRef): string {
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
