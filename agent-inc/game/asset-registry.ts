import * as THREE from "three";
import {
  agentArt, bookcaseArt, bookSpineArt, chairArt, coffeeCounterArt, contextConsoleArt, coreBodyArt, deskArt, deskDetailArt, deskSurfaceArt,
  happyMachinesNeonArt, keyboardArt, liveNoticeArt, monitorArt, monsteraArt, mouseArt,
  plantPotArt, posterArt, upholsteryArt, loungeFrontArt, loungeSofaArt, stackArt,
} from "./sprite-art-design";
import type { DeskProp } from "./live-layout";
import { SPRITE_CATALOG } from "./sprite-catalog.generated";

export type ApprovedSpriteAsset = {
  id: string;
  file: string;
  width: number;
  height: number;
  anchorPixels?: readonly [number, number] | number[];
  category?: string;
  status?: string;
  source?: string;
  method?: string;
  anchorConvention?: string;
  sha256?: string;
  provenance?: {
    tool: "pxl" | "Pixel Lab";
    parameters: string;
    jobId?: string;
    prompt: string;
    createdAt: string;
  };
  /** Optional renderer capability; art categories alone never enable behavior. */
  sceneBehavior?: "live-monitor" | "floor-plant" | "character-sheet" | "live-completion-notice" | "ceo-location-marker";
  kind?: string;
  frameGrid?: { frameWidth: number; frameHeight: number; columns: number; rows: number };
  /** Explicit approval for room packs to place this PNG in a live or game scene. */
  sceneEligible?: boolean;
};

const APPROVED_ASSET_ROOT = "/assets/hd2d/happymachines-assets/";
const approvedManifest = SPRITE_CATALOG as readonly ApprovedSpriteAsset[];
const approvedManifestById = new Map(approvedManifest.map((asset) => [asset.id, asset]));

/** The design showcase and production renderer share this unchanged approved PNG registry. */
export function loadApprovedSpriteManifest(): Promise<ApprovedSpriteAsset[]> {
  return Promise.resolve([...approvedManifest]);
}

export function approvedSpriteUrl(asset: Pick<ApprovedSpriteAsset, "file">): string {
  return `${APPROVED_ASSET_ROOT}${asset.file}`;
}

/** Read approved art metadata synchronously when scene geometry needs its authored anchor. */
export function approvedSpriteAssetById(id: string): ApprovedSpriteAsset | undefined {
  return approvedManifestById.get(id);
}

export async function loadApprovedSpriteTexture(id: string): Promise<{ asset: ApprovedSpriteAsset; texture: THREE.Texture }> {
  const asset = approvedSpriteAssetById(id);
  if (!asset) throw new RangeError(`Unknown HappyMachines sprite: ${id}`);
  if (asset.sceneEligible !== true) {
    throw new RangeError(`HappyMachines sprite ${id} is a review-only asset and is not eligible for scene rendering.`);
  }
  const texture = await new THREE.TextureLoader().loadAsync(approvedSpriteUrl(asset));
  const image = texture.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined;
  const width = image?.naturalWidth ?? image?.width;
  const height = image?.naturalHeight ?? image?.height;
  if (width !== asset.width || height !== asset.height) {
    texture.dispose();
    throw new RangeError(`Sprite ${asset.id} loaded at ${width ?? "unknown"}×${height ?? "unknown"}; its catalog size is ${asset.width}×${asset.height}.`);
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
  return { asset, texture };
}

export type PixelAssetGroup = "Characters" | "Plants" | "Workstations" | "Desk accessories" |
  "Furniture" | "Books & storage" | "Architecture" | "Wall decor";
export type PixelAssetId =
  | "agent" | "plant-floor" | "plant-desk" | "plant-pot"
  | "monitor-game" | "monitor-live" | "monitor-off"
  | "desk-surface" | "desk-full" | "keyboard" | "mouse" | `desk-${DeskProp}`
  | "chair-fabric" | "chair-full" | "sofa" | "sofa-front" | "bookcase" | "book-spine" | "book-stack"
  | "office-sign" | "poster" | "coffee-counter" | "coffee-counter-game" | "core-body" | "context-console" | "notice-idle";

export type PixelAssetDefinition = {
  id: PixelAssetId;
  name: string;
  group: PixelAssetGroup;
  width: number;
  height: number;
  implementation: "CanvasTexture · pixel sprite" | "CanvasTexture · surface tile";
  description: string;
  variants: number;
  /** Renderer capabilities for assets with a shared scene-specific treatment. */
  sceneBehavior?: "live-monitor" | "floor-plant" | "character-sheet";
  create: (variant: number) => THREE.CanvasTexture;
};

const deskProps: readonly DeskProp[] = ["plant", "mug", "lamp", "books", "notes", "headphones"];
const definitions: PixelAssetDefinition[] = [
  { id: "agent", name: "Agent · idle front", group: "Characters", width: 32, height: 40,
    implementation: "CanvasTexture · pixel sprite", description: "Production character sprite from the animated agent sheet.", variants: 16,
    create: (i) => {
      const poses = agentArt(i);
      const selected = poses.idle.away;
      for (const pose of Object.values(poses)) for (const [facing, texture] of Object.entries(pose)) {
        if (facing !== "away" || pose !== poses.idle) texture.dispose();
      }
      return selected;
    } },
  { id: "plant-floor", name: "Floor plant", group: "Plants", width: 80, height: 80,
    implementation: "CanvasTexture · pixel sprite", description: "Fixed-view foliage sprite used by dimensional floor planters.", variants: 3,
    sceneBehavior: "floor-plant",
    create: (i) => monsteraArt(i) },
  { id: "plant-desk", name: "Desk plant", group: "Plants", width: 32, height: 32,
    implementation: "CanvasTexture · pixel sprite", description: "Compact pixel-art plant used as a desk accessory.", variants: 4,
    create: (i) => deskDetailArt("plant", i) },
  { id: "plant-pot", name: "Planter front", group: "Plants", width: 32, height: 32,
    implementation: "CanvasTexture · pixel sprite", description: "Pixel planter finish applied to the shared 3D pot form.", variants: 4,
    create: (i) => plantPotArt(i) },
  { id: "monitor-game", name: "CRT · terminal", group: "Workstations", width: 40, height: 40,
    implementation: "CanvasTexture · pixel sprite", description: "Terminal display and monitor silhouette used in the simulation office.", variants: 4,
    create: (i) => monitorArt(i, true, "game") },
  { id: "monitor-live", name: "CRT · live activity", group: "Workstations", width: 40, height: 40,
    implementation: "CanvasTexture · pixel sprite", description: "Monitor sprite with compact activity UI for the live office.", variants: 4,
    sceneBehavior: "live-monitor",
    create: (i) => monitorArt(i, true, "live") },
  { id: "monitor-off", name: "CRT · idle screen", group: "Workstations", width: 40, height: 40,
    implementation: "CanvasTexture · pixel sprite", description: "Powered-down display state used by unoccupied desks.", variants: 4,
    create: (i) => monitorArt(i, false, "live") },
  { id: "desk-surface", name: "Desk surface", group: "Workstations", width: 96, height: 48,
    implementation: "CanvasTexture · surface tile", description: "Shared authored wood top texture for dimensional desks.", variants: 4,
    create: (i) => deskSurfaceArt(i) },
  { id: "desk-full", name: "Desk · full sprite", group: "Workstations", width: 80, height: 70,
    implementation: "CanvasTexture · pixel sprite", description: "Complete isolated workstation sprite available in the asset library.", variants: 4,
    create: (i) => deskArt(i) },
  { id: "keyboard", name: "Keyboard", group: "Desk accessories", width: 48, height: 24,
    implementation: "CanvasTexture · pixel sprite", description: "Top-facing keyboard sprite with per-desk accent keys.", variants: 4,
    create: (i) => keyboardArt(i) },
  { id: "mouse", name: "Mouse", group: "Desk accessories", width: 20, height: 24,
    implementation: "CanvasTexture · pixel sprite", description: "Top-facing mouse sprite matched to the keyboard palette.", variants: 4,
    create: (i) => mouseArt(i) },
  ...deskProps.map((kind) => ({
    id: `desk-${kind}` as const, name: `Desk ${kind}`, group: "Desk accessories" as const,
    width: 32, height: 32, implementation: "CanvasTexture · pixel sprite" as const,
    description: `Pixel illustration used for the ${kind} desk prop.`, variants: 4,
    create: (i: number) => deskDetailArt(kind, i),
  })),
  { id: "chair-fabric", name: "Chair upholstery", group: "Furniture", width: 32, height: 32,
    implementation: "CanvasTexture · surface tile", description: "Pixel-panel textile applied to the dimensional chair shell.", variants: 4,
    create: (i) => upholsteryArt(i) },
  { id: "chair-full", name: "Chair · full sprite", group: "Furniture", width: 40, height: 54,
    implementation: "CanvasTexture · pixel sprite", description: "Complete isolated chair sprite available in the asset library.", variants: 1,
    create: () => chairArt() },
  { id: "sofa", name: "Lounge sofa", group: "Furniture", width: 112, height: 64,
    implementation: "CanvasTexture · pixel sprite", description: "Illustrated sofa assembly asset used in the lounge preview.", variants: 2,
    create: (i) => loungeSofaArt(i % 2 ? "right" : "left") },
  { id: "sofa-front", name: "Sofa front", group: "Furniture", width: 112, height: 28,
    implementation: "CanvasTexture · pixel sprite", description: "Front-facing upholstery detail used on the production sofa shell.", variants: 2,
    create: (i) => loungeFrontArt(i % 2 ? "right" : "left") },
  { id: "bookcase", name: "Bookshelf", group: "Books & storage", width: 64, height: 96,
    implementation: "CanvasTexture · pixel sprite", description: "Compact illustrated bookcase asset from the production sprite library.", variants: 4,
    create: (i) => bookcaseArt(i) },
  { id: "book-spine", name: "Book spines", group: "Books & storage", width: 16, height: 32,
    implementation: "CanvasTexture · pixel sprite", description: "Repeatable book detail used on the dimensional office shelf.", variants: 1,
    create: () => bookSpineArt() },
  { id: "book-stack", name: "Book stack", group: "Books & storage", width: 40, height: 52,
    implementation: "CanvasTexture · pixel sprite", description: "Stacked illustrated books used as standalone-game set dressing.", variants: 2,
    create: (i) => stackArt(i) },
  { id: "office-sign", name: "Office sign", group: "Architecture", width: 384, height: 96,
    implementation: "CanvasTexture · pixel sprite", description: "Shared HappyMachines neon-sign sprite for the office wall.", variants: 1,
    create: () => happyMachinesNeonArt() },
  { id: "coffee-counter", name: "Coffee counter", group: "Architecture", width: 96, height: 56,
    implementation: "CanvasTexture · pixel sprite", description: "Pixel-faced counter finish in the live office.", variants: 1,
    create: () => coffeeCounterArt("live") },
  { id: "coffee-counter-game", name: "Coffee counter · game", group: "Architecture", width: 96, height: 56,
    implementation: "CanvasTexture · pixel sprite", description: "Standalone-room coffee counter sprite.", variants: 1,
    create: () => coffeeCounterArt("game") },
  { id: "core-body", name: "AI Core", group: "Architecture", width: 48, height: 64,
    implementation: "CanvasTexture · pixel sprite", description: "Classic-scene focal computer core.", variants: 1,
    create: () => coreBodyArt() },
  { id: "context-console", name: "Context console", group: "Architecture", width: 64, height: 63,
    implementation: "CanvasTexture · pixel sprite", description: "Standalone room's contextual interaction console.", variants: 1,
    create: () => contextConsoleArt() },
  { id: "poster", name: "Wall poster", group: "Wall decor", width: 48, height: 64,
    implementation: "CanvasTexture · pixel sprite", description: "Small illustrative wall print used around the office.", variants: 3,
    create: (i) => posterArt(i) },
  { id: "notice-idle", name: "Station notice · idle", group: "Architecture", width: 48, height: 48,
    implementation: "CanvasTexture · pixel sprite", description: "Status placard displayed above assigned workstations.", variants: 1,
    create: () => liveNoticeArt("idle") },
];

export const PIXEL_ASSET_REGISTRY: readonly PixelAssetDefinition[] = definitions;
/** IDs that room packs may use without introducing new renderer code. */
export const ENVIRONMENT_ASSET_REGISTRY = [
  ...definitions.map(({ id, variants, sceneBehavior }) => ({ id, variants, ...(sceneBehavior ? { sceneBehavior } : {}) })),
  ...approvedManifest.filter((asset) => asset.sceneEligible)
    .map((asset) => ({ id: `catalog:${asset.id}`, variants: 1, sceneEligible: true,
      ...(asset.sceneBehavior ? { sceneBehavior: asset.sceneBehavior } : {}) })),
] as const;
const byId = new Map(definitions.map((definition) => [definition.id, definition]));

export function getPixelAssetDefinition(id: PixelAssetId): PixelAssetDefinition {
  const definition = byId.get(id);
  if (!definition) throw new RangeError(`Unknown HappyMachines pixel asset: ${id}`);
  return definition;
}

export function createPixelAsset(id: PixelAssetId, variant = 0): THREE.CanvasTexture {
  const definition = getPixelAssetDefinition(id);
  const index = ((Math.trunc(variant) % definition.variants) + definition.variants) % definition.variants;
  return definition.create(index);
}

export function createPixelAssetAnimation(id: PixelAssetId, variant = 0): readonly THREE.CanvasTexture[] {
  if (id !== "agent") return [createPixelAsset(id, variant)];
  const art = agentArt(variant);
  const frames = [art.idle.away, art.stepA.away, art.stepB.away, art.working.away, art.coffee.away];
  const retained = new Set(frames);
  for (const pose of Object.values(art)) for (const texture of Object.values(pose)) {
    if (!retained.has(texture)) texture.dispose();
  }
  return frames;
}
