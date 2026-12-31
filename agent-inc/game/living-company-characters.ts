import * as THREE from "three";

const livingCompanyAssets = () =>
  import.meta.glob<string>("../../tests/fixtures/campus-world-experiment/review-assets/coworker*/**/*.png",
    { eager: true, query: "?url", import: "default" });
const roots = ["coworker", "coworker-teal", "coworker-mustard", "coworker-plum"] as const;
export const LIVING_COMPANY_DIRECTIONS = [
  "south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west",
] as const;
type Direction = typeof LIVING_COMPANY_DIRECTIONS[number];

/** Presentation is stable per durable identity and never changes the saved persona. */
export function livingCompanyCharacterIndex(identity: string): number {
  let hash = 2166136261;
  for (const character of identity) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  return (hash >>> 0) % roots.length;
}

export function livingCompanyDirection(dx: number, dz: number): Direction {
  const azimuth = Math.atan2(19, 28);
  const right = dx * Math.cos(azimuth) - dz * Math.sin(azimuth);
  const toward = dx * Math.sin(azimuth) + dz * Math.cos(azimuth);
  return LIVING_COMPANY_DIRECTIONS[(Math.round(Math.atan2(right, toward) / (Math.PI / 4)) + 8) % 8]!;
}

export type LivingCompanyCharacter = {
  idle: Record<Direction, THREE.CanvasTexture>;
  seated: Record<Direction, THREE.CanvasTexture>;
  walk: Record<Direction, THREE.CanvasTexture[]>;
  typing: THREE.CanvasTexture[];
};

/** Load the specifically approved MVP art; missing frames are errors, never substitutions. */
export async function loadLivingCompanyCharacter(index: number,
  track: <T extends THREE.Texture>(texture: T) => T, disposed: () => boolean): Promise<LivingCompanyCharacter> {
  const root = roots[index];
  if (!root) throw new RangeError(`Unknown Living Company character ${index}.`);
  const assets = livingCompanyAssets();
  const load = async (path: string) => {
    const key = `../../tests/fixtures/campus-world-experiment/review-assets/${root}/${path}`;
    const url = assets[key];
    if (!url) throw new Error(`Missing Living Company character frame ${root}/${path}.`);
    const image = new Image();
    image.src = url;
    await image.decode();
    if (disposed()) throw new Error("Living Company scene was disposed while character art was loading.");
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is required for Living Company character art.");
    context.drawImage(image, 0, 0);
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = texture.minFilter = THREE.NearestFilter;
    return texture;
  };
  const directions = await Promise.all(LIVING_COMPANY_DIRECTIONS.map(async direction => {
    const [idle, seated, ...walk] = await Promise.all([
      load(`Idle/rotations/${direction}.png`),
      load(`Seated_typing/rotations/${direction}.png`),
      ...Array.from({ length: 8 }, (_, frame) =>
        load(`Idle/animations/Courtyard_walk/${direction}/frame_${String(frame).padStart(3, "0")}.png`)),
    ]);
    if (!idle || !seated) throw new Error(`Missing Living Company ${direction} character art.`);
    return [direction, { idle, seated, walk }] as const;
  }));
  const typing = await Promise.all(Array.from({ length: 5 }, (_, frame) =>
    load(`Seated_typing/animations/Desk_typing/north-east/frame_${String(frame).padStart(3, "0")}.png`)));
  return {
    idle: Object.fromEntries(directions.map(([direction, frames]) => [direction, frames.idle])) as LivingCompanyCharacter["idle"],
    seated: Object.fromEntries(directions.map(([direction, frames]) => [direction, frames.seated])) as LivingCompanyCharacter["seated"],
    walk: Object.fromEntries(directions.map(([direction, frames]) => [direction, frames.walk])) as LivingCompanyCharacter["walk"],
    typing,
  };
}
