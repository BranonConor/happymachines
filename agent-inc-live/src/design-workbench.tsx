import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Copy, Download, FlipHorizontal2, LocateFixed, Minus, Plus, Redo2, RotateCcw, RotateCw, Save, Trash2, Undo2, Upload } from "lucide-react";
import { AppButton, SelectField } from "./controls";
import { addEnvironmentWindow, moveEnvironmentWindow, removeEnvironmentWindow, withWindowLightPoolDimension,
  type EnvironmentWindowScope } from "./environment-edits";
import { Input } from "./components/ui/input";
import { Checkbox } from "./components/ui/checkbox";
import { Textarea } from "./components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "./components/ui/alert";
import { Badge } from "./components/ui/badge";
import { Field, FieldGroup, FieldLabel } from "./components/ui/field";
import { Slider } from "./components/ui/slider";
import { Switch } from "./components/ui/switch";
import * as THREE from "three";
import { approvedSpriteAssetById, approvedSpriteUrl, ENVIRONMENT_ASSET_REGISTRY, getPixelAssetDefinition, PIXEL_ASSET_REGISTRY, createPixelAsset, createPixelAssetAnimation, type ApprovedSpriteAsset } from "../../agent-inc/game/asset-registry";
import { COWORKER_APPEARANCES, DEFAULT_CHARACTER_DEFINITION_ID } from "../../agent-inc/game/character-content";
import { createBlankEnvironmentDefinition, DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, DEFAULT_LOUNGE_RUG_PALETTE, DEFAULT_LIVE_MONITOR_SCREEN, DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS, DEFAULT_WORKSTATION_ACTIVITY_PALETTE, DEFAULT_WORKSTATION_PRESENTATION, EnvironmentContentValidationError, LIVE_OFFICE_ENVIRONMENT, MAX_WALL_STRUCTURAL_PARTS, MAX_WORKSTATION_SLOT, WALL_STRUCTURAL_SHAPES, WORKSTATION_ACTIONS, WORKSTATION_ROTATION_FIXTURE, environmentFloorObstacleBounds, geometryPlacementBounds, loadEnvironmentDefinition, normalizeEnvironmentLightingRig, plantFootprintBounds, validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint, workstationFootprintBounds, type EnvironmentCharacterPlacement, type EnvironmentDaylightKeyframe, type EnvironmentGeometryPlacement, type EnvironmentLightingPalette, type EnvironmentLightingRig, type EnvironmentNavigationObstacle, type EnvironmentPointLight, type EnvironmentSpritePlacement, type EnvironmentNavigationTuning, type WallStructuralBlockDefinition, type WallStructuralShape, type WorkstationIdleContent, type WorkstationPresentationDefinition, type WorkstationRecoveryCue, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import type { LiveNoticeActivity } from "../../agent-inc/game/sprite-art";
import { environmentNavigationIssues } from "../../agent-inc/game/live-layout";
import { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, CUSTOM_ENVIRONMENT_INDEX_KEY, ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT, ENVIRONMENT_ACTIVATION_RESULT_KEY, customEnvironmentDraftKey, loadWorldEnvironmentCatalog, refreshWorldEnvironmentCatalog } from "../../agent-inc/game/environment-catalog";
import { createWorld } from "../../agent-inc/game/world";
import { simulationSecondsForClockTime } from "../../agent-inc/game/lighting";
import { initialProgress, Simulation } from "../../agent-inc/game/simulation";
import type { WorldSceneState } from "../../agent-inc/game/scene-state";
import { createFloorPlant, PixelArtProp } from "../../agent-inc/game/sprite-preview";
import { type PixelAssetDefinition, type PixelAssetId } from "../../agent-inc/game/asset-registry";
import { floorPlantV01Art, floorPlantV02Art, floorPlantV02FoliageArt, floorPlantV02PotArt } from "../../agent-inc/game/sprite-art-design";
import "../design-workbench.css";

type View = "sprite" | "stage" | "compare" | "compose" | "plant-review" | "environment";
type Background = "transparent" | "checker" | "cream" | "charcoal" | "stage";
type CameraMode = "front" | "isometric" | "office";
type PlantRevision = "baseline" | "plant-floor-v01" | "plant-floor-v02";
type PlantReviewMode = "sprite" | "stage" | "compare";
type PlantLighting = "neutral" | "production" | "dim";
type DraftImageAsset = { version: 1; id: string; name: string; dataUrl: string; width: number; height: number; x: number; z: number };
const DRAFT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
async function readDraftImage(file: File, placement = { x: 0, z: 1 }): Promise<DraftImageAsset> {
  if (!(file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/webp") || file.size > DRAFT_IMAGE_MAX_BYTES || !file.size) {
    throw new Error("Choose a PNG, JPEG, or WebP image smaller than 5 MB.");
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onerror = () => reject(new Error("The image could not be read."));
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
  const image = new Image(); image.src = dataUrl;
  try { await image.decode(); } catch { throw new Error("The selected file is not a supported image."); }
  if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 2048 || image.naturalHeight > 2048) throw new Error("Draft images must be no larger than 2048 × 2048 pixels.");
  return { version: 1, id: `draft-image-${crypto.randomUUID()}`, name: file.name, dataUrl, width: image.naturalWidth, height: image.naturalHeight, ...placement };
}
function validateDraftImageBundle(value: unknown): DraftImageAsset {
  if (!value || typeof value !== "object") throw new Error("Draft image bundle is invalid.");
  const item = value as DraftImageAsset;
  if (item.version !== 1 || typeof item.id !== "string" || !/^draft-image-[a-f0-9-]{36}$/.test(item.id) || typeof item.name !== "string" ||
      typeof item.dataUrl !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(item.dataUrl) ||
      !Number.isInteger(item.width) || item.width < 1 || item.width > 2048 || !Number.isInteger(item.height) || item.height < 1 || item.height > 2048 ||
      !Number.isFinite(item.x) || !Number.isFinite(item.z) || item.dataUrl.length > DRAFT_IMAGE_MAX_BYTES * 1.5) throw new Error("Draft image bundle is invalid or exceeds supported image limits.");
  return item;
}
function defaultSpriteCandidateId(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, "").normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return `workbench-${stem || "sprite"}-${crypto.randomUUID().slice(0, 8)}`;
}
async function pngDataForCandidate(draft: DraftImageAsset): Promise<Blob> {
  const source = await fetch(draft.dataUrl).then(response => response.blob());
  const bitmap = await createImageBitmap(source);
  const canvas = document.createElement("canvas");
  canvas.width = draft.width;
  canvas.height = draft.height;
  const context = canvas.getContext("2d");
  if (!context) { bitmap.close(); throw new Error("Could not prepare the image for sprite review."); }
  context.drawImage(bitmap, 0, 0, draft.width, draft.height);
  bitmap.close();
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob
    ? resolve(blob) : reject(new Error("Could not encode the image as a PNG.")), "image/png"));
  if (png.size > 12 * 1024 * 1024) throw new Error("The review PNG is larger than the 12 MB asset limit.");
  return png;
}
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}
const groups = ["All assets", "Plants", "Workstations", "Desk accessories", "Furniture", "Books & storage", "Architecture", "Wall decor", "Characters"] as const;
const defaultComposition: PixelAssetId[] = ["plant-floor", "monitor-live", "keyboard", "desk-mug"];
const entryById = new Map(PIXEL_ASSET_REGISTRY.map((entry) => [entry.id, entry]));
function requiredReviewSprite(id: string): ApprovedSpriteAsset {
  const asset = approvedSpriteAssetById(id);
  if (!asset || !asset.file || !Number.isFinite(asset.width) || asset.width <= 0 ||
      !Number.isFinite(asset.height) || asset.height <= 0) {
    throw new Error(`The HD-2D review needs a valid catalog sprite ${id}.`);
  }
  return asset;
}
// This editor deliberately previews a review candidate. Production scene loaders
// still require sceneEligible, so unapproved art cannot leak into the live room.
const hd2dFloorPlant = requiredReviewSprite("floor-plant-01");
type FloorBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type SpritePlacementScope = "shared" | "classic";
type GeometryPlacementScope = "live" | "classic";

function spritePlacementsForScope(environment: WorldEnvironmentDefinition, scope: SpritePlacementScope) {
  return scope === "shared" ? environment.spritePlacements : environment.gameScene.spritePlacements;
}

function updateSpritePlacementsForScope(environment: WorldEnvironmentDefinition, scope: SpritePlacementScope,
  update: (placements: readonly EnvironmentSpritePlacement[]) => EnvironmentSpritePlacement[]): WorldEnvironmentDefinition {
  return scope === "shared"
    ? { ...environment, spritePlacements: update(environment.spritePlacements) }
    : { ...environment, gameScene: { ...environment.gameScene, spritePlacements: update(environment.gameScene.spritePlacements) } };
}

function geometryPlacementsForScope(environment: WorldEnvironmentDefinition, scope: GeometryPlacementScope) {
  return scope === "live" ? environment.geometryPlacements ?? [] : environment.gameScene.geometryPlacements ?? [];
}

function updateGeometryPlacementsForScope(environment: WorldEnvironmentDefinition, scope: GeometryPlacementScope,
  update: (placements: readonly EnvironmentGeometryPlacement[]) => EnvironmentGeometryPlacement[]): WorldEnvironmentDefinition {
  return scope === "live"
    ? { ...environment, geometryPlacements: update(environment.geometryPlacements ?? []) }
    : { ...environment, gameScene: { ...environment.gameScene,
      geometryPlacements: update(environment.gameScene.geometryPlacements ?? []) } };
}

function geometryRoomForScope(environment: WorldEnvironmentDefinition, scope: GeometryPlacementScope) {
  return scope === "live" ? environment.room : environment.gameScene.room;
}

function workstationName(recipe: WorldEnvironmentDefinition["workstation"]) {
  return recipe.name?.trim() || (recipe.id.split(".").at(-1) ?? recipe.id).replaceAll("-", " ");
}

function overlapsFloor(a: FloorBounds, b: FloorBounds) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

/** Find a deterministic, in-bounds spot for new room content without stacking it at the origin. */
function findOpenFloorPosition(environment: WorldEnvironmentDefinition, width: number, depth: number) {
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const obstacles: FloorBounds[] = environmentFloorObstacleBounds(environment);
  const step = Math.max(0.5, Math.min(0.9, Math.min(width, depth) * 0.7));
  for (let z = environment.room.back + halfDepth; z <= environment.room.front - halfDepth; z += step) {
    for (let x = -environment.room.halfWidth + halfWidth; x <= environment.room.halfWidth - halfWidth; x += step) {
      const candidate = { minX: x - halfWidth, maxX: x + halfWidth, minZ: z - halfDepth, maxZ: z + halfDepth };
      if (obstacles.every(obstacle => !overlapsFloor(candidate, obstacle))) return { x, z };
    }
  }
  return undefined;
}

function classicFloorObstacleBounds(environment: WorldEnvironmentDefinition): FloorBounds[] {
  return [
    ...environment.desks.map(workstationFootprintBounds),
    ...environment.gameScene.geometryPlacements.map(geometryPlacementBounds),
    ...environment.gameScene.plants.map(plant => ({ minX: plant.position.x - plant.size * 0.4,
      maxX: plant.position.x + plant.size * 0.4, minZ: plant.position.z - plant.size * 0.4,
      maxZ: plant.position.z + plant.size * 0.4 })),
    ...environment.spritePlacements.flatMap(({ position, contact }) => contact ? [{
      minX: position[0] - contact.size[0] / 2, maxX: position[0] + contact.size[0] / 2,
      minZ: position[2] - contact.size[1] / 2, maxZ: position[2] + contact.size[1] / 2,
    }] : []),
    ...environment.gameScene.spritePlacements.flatMap(({ position, contact }) => contact ? [{
      minX: position[0] - contact.size[0] / 2, maxX: position[0] + contact.size[0] / 2,
      minZ: position[2] - contact.size[1] / 2, maxZ: position[2] + contact.size[1] / 2,
    }] : []),
    ...(environment.gameScene.core ? [{
      minX: environment.gameScene.core.position.x - environment.gameScene.core.form.contactShadow.size[0] / 2,
      maxX: environment.gameScene.core.position.x + environment.gameScene.core.form.contactShadow.size[0] / 2,
      minZ: environment.gameScene.core.position.z - environment.gameScene.core.form.contactShadow.size[1] / 2,
      maxZ: environment.gameScene.core.position.z + environment.gameScene.core.form.contactShadow.size[1] / 2,
    }] : []),
    ...(environment.gameScene.coffeeCounter ? [{
      minX: environment.gameScene.coffeeCounter.position.x - environment.gameScene.coffeeCounter.contact.width / 2,
      maxX: environment.gameScene.coffeeCounter.position.x + environment.gameScene.coffeeCounter.contact.width / 2,
      minZ: environment.gameScene.coffeeCounter.position.z - environment.gameScene.coffeeCounter.contact.depth / 2,
      maxZ: environment.gameScene.coffeeCounter.position.z + environment.gameScene.coffeeCounter.contact.depth / 2,
    }] : []),
  ];
}

function findOpenClassicFloorPosition(environment: WorldEnvironmentDefinition, width: number, depth: number) {
  const room = environment.gameScene.room;
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const obstacles = classicFloorObstacleBounds(environment);
  const step = Math.max(0.5, Math.min(0.9, Math.min(width, depth) * 0.7));
  for (let z = room.back + halfDepth; z <= room.front - halfDepth; z += step) {
    for (let x = -room.halfWidth + halfWidth; x <= room.halfWidth - halfWidth; x += step) {
      const candidate = { minX: x - halfWidth, maxX: x + halfWidth, minZ: z - halfDepth, maxZ: z + halfDepth };
      if (obstacles.every(obstacle => !overlapsFloor(candidate, obstacle))) return { x, z };
    }
  }
  return undefined;
}

function findOpenGeometryPosition(environment: WorldEnvironmentDefinition, pieces: EnvironmentGeometryPlacement["pieces"], scope: GeometryPlacementScope = "live") {
  const relative = geometryPlacementBounds({ id: "candidate", position: [0, 0, 0], pieces });
  const room = geometryRoomForScope(environment, scope);
  const obstacles = scope === "live" ? environmentFloorObstacleBounds(environment) : classicFloorObstacleBounds(environment);
  const width = relative.maxX - relative.minX;
  const depth = relative.maxZ - relative.minZ;
  const step = Math.max(0.5, Math.min(0.9, Math.min(width, depth) * 0.7));
  const minX = -room.halfWidth - relative.minX;
  const maxX = room.halfWidth - relative.maxX;
  const minZ = room.back - relative.minZ;
  const maxZ = room.front - relative.maxZ;
  for (let z = minZ; z <= maxZ; z += step) {
    for (let x = minX; x <= maxX; x += step) {
      const candidate = { minX: relative.minX + x, maxX: relative.maxX + x,
        minZ: relative.minZ + z, maxZ: relative.maxZ + z };
      if (obstacles.every((obstacle) => !overlapsFloor(candidate, obstacle))) return { x, z };
    }
  }
  return undefined;
}

function geometryRecipeDimensions(pieces: EnvironmentGeometryPlacement["pieces"]): [number, number, number] {
  return [0, 1, 2].map((axis) => Math.max(...pieces.map((piece) =>
    Math.abs(piece.offset[axis]) + piece.size[axis] / 2)) * 2) as [number, number, number];
}

function readCustomEnvironments(): WorldEnvironmentDefinition[] {
  try {
    const ids: unknown = JSON.parse(window.localStorage.getItem(CUSTOM_ENVIRONMENT_INDEX_KEY) ?? "[]");
    if (!Array.isArray(ids)) return [];
    return ids.filter((id): id is string => typeof id === "string").slice(-24).flatMap((id) => {
      try {
        const value: unknown = JSON.parse(window.localStorage.getItem(`${customEnvironmentDraftKey(id)}.base`) ?? "null");
        if (!value) return [];
        const definition = loadEnvironmentDefinition(value);
        validateEnvironmentAssetReferences(definition, ENVIRONMENT_ASSET_REGISTRY);
        return [definition];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function saveCustomEnvironmentIndex(environments: readonly WorldEnvironmentDefinition[]) {
  try {
    window.localStorage.setItem(CUSTOM_ENVIRONMENT_INDEX_KEY, JSON.stringify(environments.slice(-24).map((item) => item.id)));
  } catch {
    // A private browsing/storage limit should not interrupt room authoring.
  }
}

function environmentPackSource(environment: WorldEnvironmentDefinition) {
  const packPlacements = (placements: readonly EnvironmentGeometryPlacement[]) => placements.map((placement) => {
    if (!placement.recipeId) return placement;
    const { pieces: _resolvedPieces, ...authoredReference } = placement;
    return authoredReference;
  });
  return {
    ...environment,
    geometryPlacements: packPlacements(environment.geometryPlacements),
    gameScene: { ...environment.gameScene, geometryPlacements: packPlacements(environment.gameScene.geometryPlacements) },
  };
}

function readEnvironmentDraft(definition: WorldEnvironmentDefinition): WorldEnvironmentDefinition {
  try {
    const serialized = window.localStorage.getItem(customEnvironmentDraftKey(definition.id));
    if (!serialized) return definition;
    const candidate = JSON.parse(serialized) as WorldEnvironmentDefinition;
    if (!candidate || typeof candidate !== "object" || candidate.id !== definition.id || !candidate.room ||
        !candidate.wall || !candidate.gameScene || !Array.isArray(candidate.desks) ||
        !Array.isArray(candidate.plants) || !Array.isArray(candidate.floorLamps) ||
        !Array.isArray(candidate.loungeRugs) || !Array.isArray(candidate.daylight)) return definition;
    const migratePlacements = (placements: readonly EnvironmentSpritePlacement[]) =>
      Array.isArray(placements) ? placements.map((placement) => {
        const legacyInteraction = placement.interaction as (NonNullable<EnvironmentSpritePlacement["interaction"]> & {
          deskIndex?: number; deskId?: string;
        }) | undefined;
        if (!legacyInteraction || legacyInteraction.deskId || !Number.isInteger(legacyInteraction.deskIndex)) return placement;
        const desk = Array.isArray(candidate.desks) ? candidate.desks[legacyInteraction.deskIndex!] : undefined;
        if (!desk) return placement;
        const { deskIndex: _legacyDeskIndex, ...interaction } = legacyInteraction;
        return { ...placement, interaction: { ...interaction, deskId: desk.id } };
      }) : placements;
    const migrated: WorldEnvironmentDefinition = {
      ...candidate,
      lounge: (() => {
        const legacy = candidate.lounge as (WorldEnvironmentDefinition["lounge"] & {
          seats?: readonly { x: number; z: number }[]; seatsPerWing?: number;
        }) | undefined;
        if (!legacy || Array.isArray(legacy.seatGroups)) return legacy;
        const seats = legacy.seats ?? [];
        const groupSize = legacy.seatsPerWing ?? Math.ceil(seats.length / 2);
        return { seatGroups: [
          { id: "left", seats: seats.slice(0, groupSize) },
          { id: "right", seats: seats.slice(groupSize) },
        ].filter((group) => group.seats.length), sofas: legacy.sofas ?? [] };
      })(),
      floor: { ...definition.floor, ...(candidate.floor ?? {}),
        planeY: candidate.floor?.planeY ?? definition.floor.planeY,
        shadeY: candidate.floor?.shadeY ?? definition.floor.shadeY,
        contactY: candidate.floor?.contactY ?? definition.floor.contactY },
      daylightMotion: candidate.daylightMotion ?? definition.daylightMotion,
      lightingPalette: candidate.lightingPalette ?? definition.lightingPalette,
      lightingRig: normalizeEnvironmentLightingRig(candidate.lightingRig ?? definition.lightingRig),
      lightingResponse: candidate.lightingResponse ?? definition.lightingResponse,
      navigation: { ...DEFAULT_ENVIRONMENT_NAVIGATION_TUNING, ...(candidate.navigation ?? {}) },
      characterPlacements: candidate.characterPlacements ?? [],
      navigationObstacles: candidate.navigationObstacles ?? [],
      spritePlacements: migratePlacements(candidate.spritePlacements ?? []),
      geometryPlacements: candidate.geometryPlacements ?? [],
      gameScene: { ...candidate.gameScene,
        floor: { ...definition.gameScene.floor, ...(candidate.gameScene?.floor ?? {}),
          planeY: candidate.gameScene?.floor?.planeY ?? definition.gameScene.floor.planeY,
          shadeY: candidate.gameScene?.floor?.shadeY ?? definition.gameScene.floor.shadeY,
          contactY: candidate.gameScene?.floor?.contactY ?? definition.gameScene.floor.contactY },
        spritePlacements: migratePlacements(candidate.gameScene?.spritePlacements ?? []),
        geometryPlacements: candidate.gameScene?.geometryPlacements ?? [] },
    };
    // Keep an invalid-but-editable draft available after refresh so the
    // workbench can show its validation issue and the author can fix it.
    // Renderer/export validation remains strict at the points of use.
    return migrated;
  } catch {
    return definition;
  }
}

function spriteUrl(texture: THREE.Texture): string {
  const image = texture.image as HTMLCanvasElement | undefined;
  return image?.toDataURL("image/png") ?? "";
}

function AssetThumb({ entry }: { entry: PixelAssetDefinition }) {
  const source = useMemo(() => {
    if (entry.id === "plant-floor") return approvedSpriteUrl(hd2dFloorPlant);
    const texture = createPixelAsset(entry.id);
    const data = spriteUrl(texture);
    texture.dispose();
    return data;
  }, [entry]);
  return <img className="hm-asset-thumb" src={source} alt="" />;
}

function WorldEnvironmentStage({ environment, previewMinute, mode }: {
  environment: WorldEnvironmentDefinition; previewMinute: number; mode: "live" | "game";
}) {
  const host = useRef<HTMLDivElement>(null);
  const previewMinuteRef = useRef(previewMinute);
  previewMinuteRef.current = previewMinute;
  const [error, setError] = useState<string | null>(null);
  const simulation = useMemo<WorldSceneState>(() => mode === "live"
    ? { mode: "live", time: 0, agents: [], activeAgentSlots: [], workflowIndicators: true }
    : new Simulation(initialProgress(), environment), [environment, mode]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let world: ReturnType<typeof createWorld> | null = null;
    let frame = 0;
    let disposed = false;
    try {
      world = createWorld(element, simulation, environment, {
        onAgentHover: () => undefined,
        onAgentSelect: () => undefined,
        noticeActivityForStation: () => null,
      });
      simulation.time = simulationSecondsForClockTime(previewMinuteRef.current / 1440, environment.daylightMotion);
      world.capturePositions();
      const draw = (time: number) => {
        if (disposed || !world) return;
        try {
          simulation.time = simulationSecondsForClockTime(previewMinuteRef.current / 1440, environment.daylightMotion);
          world.render(time / 1000, 0, 1, true, false);
          frame = window.requestAnimationFrame(draw);
        } catch (cause) {
          // Keep a bad draft or GPU hiccup inside the preview instead of leaving a
          // failing animation loop that spams errors over the rest of the workbench.
          disposed = true;
          window.cancelAnimationFrame(frame);
          world.dispose();
          world = null;
          const message = cause instanceof Error ? cause.message : "The environment preview stopped while rendering.";
          setError(message);
        }
      };
      frame = window.requestAnimationFrame(draw);
      setError(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The environment preview could not be rendered.";
      setError(message);
    }
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      world?.dispose();
    };
  }, [environment, mode, simulation]);

  return <div className="hm-environment-stage-wrap">
    <div ref={host} className="hm-environment-world-stage" aria-label={`${environment.name} rendered with the production world renderer`} />
    {error ? <Alert variant="destructive"><AlertTitle>Preview could not load</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
  </div>;
}

function EnvironmentOverview() {
  const [environment, setEnvironment] = useState<WorldEnvironmentDefinition>(() => readEnvironmentDraft(LIVE_OFFICE_ENVIRONMENT));
  const [draftImage, setDraftImage] = useState<DraftImageAsset | null>(null);
  const [draftImageIssue, setDraftImageIssue] = useState<string | null>(null);
  const [draftCandidateId, setDraftCandidateId] = useState("");
  const [draftCandidateCategory, setDraftCandidateCategory] = useState("props");
  const [candidateCommandCopied, setCandidateCommandCopied] = useState(false);
  const draftImageInput = useRef<HTMLInputElement>(null);
  const draftImageBundleInput = useRef<HTMLInputElement>(null);
  const [draggingDraftImage, setDraggingDraftImage] = useState(false);
  const [builtInEnvironments, setBuiltInEnvironments] = useState<WorldEnvironmentDefinition[]>([LIVE_OFFICE_ENVIRONMENT]);
  const [environmentPackIssues, setEnvironmentPackIssues] = useState<{ fileName: string; message: string; path?: string }[]>([]);
  const [savingEnvironmentPack, setSavingEnvironmentPack] = useState(false);
  const [environmentPackNotice, setEnvironmentPackNotice] = useState<string | null>(null);
  const [customEnvironments, setCustomEnvironments] = useState<WorldEnvironmentDefinition[]>(readCustomEnvironments);
  const environmentRef = useRef(environment);
  const pendingEnvironmentDraftRef = useRef<WorldEnvironmentDefinition | null>(null);
  const environmentDraftSaveTimerRef = useRef<number | null>(null);
  const [environmentDraftSaveState, setEnvironmentDraftSaveState] = useState<"saved" | "saving" | "unavailable">("saved");
  const roomHistoryRef = useRef<{ undo: WorldEnvironmentDefinition[]; redo: WorldEnvironmentDefinition[]; lastEditAt: number }>({ undo: [], redo: [], lastEditAt: 0 });
  const [roomHistoryState, setRoomHistoryState] = useState({ canUndo: false, canRedo: false });
  const [workstationKeywordDrafts, setWorkstationKeywordDrafts] = useState<Record<string, string>>({});
  const mapSvgRef = useRef<SVGSVGElement>(null);
  const [previewEnvironment, setPreviewEnvironment] = useState(environment);
  const [layoutEditing, setLayoutEditing] = useState(false);
  const [draggingDeskId, setDraggingDeskId] = useState<string | null>(null);
  const [draggingCoffee, setDraggingCoffee] = useState(false);
  const [draggingGameCore, setDraggingGameCore] = useState(false);
  const [draggingGameTitleSign, setDraggingGameTitleSign] = useState(false);
  const [draggingWallPosterId, setDraggingWallPosterId] = useState<string | null>(null);
  const [draggingPlantId, setDraggingPlantId] = useState<string | null>(null);
  const [draggingRugId, setDraggingRugId] = useState<string | null>(null);
  const [draggingLampId, setDraggingLampId] = useState<string | null>(null);
  const [draggingRoomLightId, setDraggingRoomLightId] = useState<string | null>(null);
  const [draggingSpriteId, setDraggingSpriteId] = useState<string | null>(null);
  const [draggingCharacterId, setDraggingCharacterId] = useState<string | null>(null);
  const [draggingObstacleId, setDraggingObstacleId] = useState<string | null>(null);
  const [draggingGeometryId, setDraggingGeometryId] = useState<string | null>(null);
  const [selectedDeskId, setSelectedDeskId] = useState(LIVE_OFFICE_ENVIRONMENT.desks[0]?.id ?? "");
  const [selectedCoffee, setSelectedCoffee] = useState(false);
  const [selectedGameCore, setSelectedGameCore] = useState(false);
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(null);
  const [selectedLampId, setSelectedLampId] = useState<string | null>(null);
  const [selectedRoomLightId, setSelectedRoomLightId] = useState<string | null>(null);
  const [selectedSpriteId, setSelectedSpriteId] = useState<string | null>(null);
  const [newSpriteScope, setNewSpriteScope] = useState<SpritePlacementScope>("shared");
  const [selectedSpriteScope, setSelectedSpriteScope] = useState<SpritePlacementScope>("shared");
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [selectedObstacleId, setSelectedObstacleId] = useState<string | null>(null);
  const [selectedGeometryId, setSelectedGeometryId] = useState<string | null>(null);
  const [newGeometryScope, setNewGeometryScope] = useState<GeometryPlacementScope>("live");
  const [selectedGeometryScope, setSelectedGeometryScope] = useState<GeometryPlacementScope>("live");
  const [geometryRecipeName, setGeometryRecipeName] = useState("");

  const flushEnvironmentDraftSave = useCallback(() => {
    if (environmentDraftSaveTimerRef.current !== null) {
      window.clearTimeout(environmentDraftSaveTimerRef.current);
      environmentDraftSaveTimerRef.current = null;
    }
    const draft = pendingEnvironmentDraftRef.current;
    if (!draft) return;
    pendingEnvironmentDraftRef.current = null;
    try {
      window.localStorage.setItem(customEnvironmentDraftKey(draft.id), JSON.stringify(draft));
      setEnvironmentDraftSaveState("saved");
    } catch {
      // Keep editing usable, but tell the author this draft is not recoverable from browser storage.
      setEnvironmentDraftSaveState("unavailable");
    }
  }, []);
  const scheduleEnvironmentDraftSave = useCallback((draft: WorldEnvironmentDefinition) => {
    pendingEnvironmentDraftRef.current = draft;
    setEnvironmentDraftSaveState("saving");
    if (environmentDraftSaveTimerRef.current !== null) window.clearTimeout(environmentDraftSaveTimerRef.current);
    environmentDraftSaveTimerRef.current = window.setTimeout(flushEnvironmentDraftSave, 350);
  }, [flushEnvironmentDraftSave]);
  useEffect(() => {
    const flushOnPageHide = () => flushEnvironmentDraftSave();
    window.addEventListener("pagehide", flushOnPageHide);
    return () => {
      window.removeEventListener("pagehide", flushOnPageHide);
      flushEnvironmentDraftSave();
    };
  }, [flushEnvironmentDraftSave]);

  useEffect(() => {
    let active = true;
    void loadWorldEnvironmentCatalog().then(catalog => {
      if (!active) return;
      setBuiltInEnvironments(catalog.environments);
      setEnvironmentPackIssues(catalog.issues);
    }).catch(error => console.warn("Could not load authored room catalog", error));
    return () => { active = false; };
  }, []);
  const [selectedWallBlockId, setSelectedWallBlockId] = useState<string | null>(null);
  const [selectedWallPosterId, setSelectedWallPosterId] = useState<string | null>(null);
  const [draggingWallBlockId, setDraggingWallBlockId] = useState<string | null>(null);
  const [newCharacterAppearanceId, setNewCharacterAppearanceId] = useState(COWORKER_APPEARANCES[0]?.id ?? "");
  const [newSpriteAssetId, setNewSpriteAssetId] = useState<string>(ENVIRONMENT_ASSET_REGISTRY[0]?.id ?? "poster");
  const [newPlantAssetId, setNewPlantAssetId] = useState<string>(LIVE_OFFICE_ENVIRONMENT.plants[0]?.assetId ?? "plant-floor");
  const [selectedLightKeyframe, setSelectedLightKeyframe] = useState(0);
  const [previewMinute, setPreviewMinute] = useState(12 * 60);
  const [previewMode, setPreviewMode] = useState<"live" | "game">("live");
  const [importIssue, setImportIssue] = useState<string | null>(null);
  const [workstationIssue, setWorkstationIssue] = useState<string | null>(null);
  const [placementIssue, setPlacementIssue] = useState<string | null>(null);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [activationNotice, setActivationNotice] = useState<string | null>(null);
  const roomFileInput = useRef<HTMLInputElement>(null);
  const importedEnvironmentRef = useRef<WorldEnvironmentDefinition | null>(null);
  const validationIssue = useMemo(() => {
    try {
      validateEnvironmentDefinition(environment);
      validateEnvironmentAssetReferences(environment, ENVIRONMENT_ASSET_REGISTRY);
      const navigationIssue = environmentNavigationIssues(environment)[0];
      if (navigationIssue) throw new EnvironmentContentValidationError(navigationIssue.path, navigationIssue.message);
      return null;
    } catch (error) {
      return {
        path: error instanceof EnvironmentContentValidationError ? error.path : undefined,
        message: error instanceof Error ? error.message : "Room content could not be validated.",
      };
    }
  }, [environment]);
  const validationTarget = useMemo(() => {
    if (!validationIssue?.path) return null;
    const path = validationIssue.path;
    const ids = [...path.matchAll(/\[([^\]]+)\]/g)].map(match => match[1]).filter(id => !/^\d+$/.test(id));
    const id = ids[0];
    if (!id) return null;
    if (path.startsWith("desks[") && environment.desks.some(item => item.id === id)) return { kind: "desk", id };
    if (path.startsWith("plants[") && environment.plants.some(item => item.id === id)) return { kind: "plant", id };
    if (path.startsWith("floorLamps[") && environment.floorLamps.some(item => item.id === id)) return { kind: "lamp", id };
    if (path.startsWith("localLights[") && environment.localLights.some(item => item.id === id)) return { kind: "light", id };
    if (path.startsWith("characterPlacements[") && environment.characterPlacements.some(item => item.id === id)) return { kind: "character", id };
    if (path.startsWith("navigationObstacles[") && environment.navigationObstacles.some(item => item.id === id)) return { kind: "obstacle", id };
    if (path.startsWith("wall.posters[") && environment.wall.posters?.some(item => item.id === id)) return { kind: "poster", id };
    if (path.startsWith("wall.structuralBlocks[") && environment.wall.structuralBlocks?.some(item => item.id === id)) return { kind: "wall block", id };
    if (path.includes("geometryPlacements[") && geometryPlacementsForScope(environment, path.startsWith("gameScene.") ? "classic" : "live").some(item => item.id === id)) {
      return { kind: "geometry", id, scope: path.startsWith("gameScene.") ? "classic" as const : "live" as const };
    }
    if (path.includes("spritePlacements[") && spritePlacementsForScope(environment, path.startsWith("gameScene.") ? "classic" : "shared").some(item => item.id === id)) {
      return { kind: "prop", id, scope: path.startsWith("gameScene.") ? "classic" as const : "shared" as const };
    }
    return null;
  }, [environment, validationIssue]);
  const locateValidationTarget = () => {
    if (!validationTarget) return;
    setSelectedDeskId(""); setSelectedCoffee(false); setSelectedGameCore(false);
    setSelectedPlantId(null); setSelectedLampId(null); setSelectedRoomLightId(null);
    setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null);
    setSelectedGeometryId(null); setSelectedWallBlockId(null); setSelectedWallPosterId(null);
    switch (validationTarget.kind) {
      case "desk": setSelectedDeskId(validationTarget.id); break;
      case "plant": setSelectedPlantId(validationTarget.id); break;
      case "lamp": setSelectedLampId(validationTarget.id); break;
      case "light": setSelectedRoomLightId(validationTarget.id); break;
      case "character": setSelectedCharacterId(validationTarget.id); break;
      case "obstacle": setSelectedObstacleId(validationTarget.id); break;
      case "poster": setSelectedWallPosterId(validationTarget.id); break;
      case "wall block": setSelectedWallBlockId(validationTarget.id); break;
      case "geometry": setSelectedGeometryId(validationTarget.id); setSelectedGeometryScope(validationTarget.scope === "classic" ? "classic" : "live"); break;
      case "prop": setSelectedSpriteId(validationTarget.id); setSelectedSpriteScope(validationTarget.scope === "classic" ? "classic" : "shared"); break;
    }
    setLayoutEditing(true);
    window.requestAnimationFrame(() => document.querySelector(".hm-environment-layout")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  useEffect(() => {
    setActivationNotice(null);
  }, [environment.id]);
  useEffect(() => {
    const receiveActivationResult = (event: Event) => {
      let result: { id?: unknown; message?: unknown } | null = null;
      if (event.type === ENVIRONMENT_ACTIVATION_RESULT_EVENT) {
        result = (event as CustomEvent<{ id?: unknown; message?: unknown }>).detail;
      } else if ((event as StorageEvent).key === ENVIRONMENT_ACTIVATION_RESULT_KEY) {
        try { result = JSON.parse(window.localStorage.getItem(ENVIRONMENT_ACTIVATION_RESULT_KEY) ?? "null"); }
        catch { result = null; }
      }
      if (result?.id === environmentRef.current.id && typeof result.message === "string") setActivationNotice(result.message);
    };
    window.addEventListener(ENVIRONMENT_ACTIVATION_RESULT_EVENT, receiveActivationResult);
    window.addEventListener("storage", receiveActivationResult);
    return () => {
      window.removeEventListener(ENVIRONMENT_ACTIVATION_RESULT_EVENT, receiveActivationResult);
      window.removeEventListener("storage", receiveActivationResult);
    };
  }, []);
  useEffect(() => {
    if (selectedDeskId && !environment.desks.some((desk) => desk.id === selectedDeskId)) setSelectedDeskId(environment.desks[0]?.id ?? "");
  }, [environment, selectedDeskId]);
  useEffect(() => {
    if (selectedGameCore && (selectedDeskId || selectedCoffee || selectedPlantId || selectedLampId || selectedRoomLightId || selectedSpriteId || selectedCharacterId || selectedObstacleId || selectedGeometryId)) {
      setSelectedGameCore(false);
    }
  }, [selectedCharacterId, selectedCoffee, selectedDeskId, selectedGameCore, selectedGeometryId, selectedLampId, selectedObstacleId, selectedPlantId, selectedRoomLightId, selectedSpriteId]);
  const room = environment.room;
  const map = { x: 34, y: 28, width: 632, height: 504 };
  const x = (worldX: number) => map.x + ((worldX + room.halfWidth) / (room.halfWidth * 2)) * map.width;
  const y = (worldZ: number) => map.y + ((worldZ - room.back) / (room.front - room.back)) * map.height;
  const gameRoom = environment.gameScene.room;
  const gameX = (worldX: number) => map.x + ((worldX + gameRoom.halfWidth) / (gameRoom.halfWidth * 2)) * map.width;
  const gameY = (worldZ: number) => map.y + ((worldZ - gameRoom.back) / (gameRoom.front - gameRoom.back)) * map.height;
  const selectedDesk = environment.desks.find((desk) => desk.id === selectedDeskId);
  const selectedPlant = environment.plants.find((plant) => plant.id === selectedPlantId);
  const selectedLamp = environment.floorLamps.find((lamp) => lamp.id === selectedLampId);
  const selectedRoomLight = environment.localLights.find((light) => light.id === selectedRoomLightId);
  const selectedSprite = selectedSpriteId
    ? spritePlacementsForScope(environment, selectedSpriteScope).find((sprite) => sprite.id === selectedSpriteId)
    : undefined;
  const allSpritePlacements = [
    ...environment.spritePlacements.map(sprite => ({ sprite, scope: "shared" as const })),
    ...environment.gameScene.spritePlacements.map(sprite => ({ sprite, scope: "classic" as const })),
  ];
  const allGeometryPlacements = [
    ...geometryPlacementsForScope(environment, "live").map(item => ({ item, scope: "live" as const })),
    ...geometryPlacementsForScope(environment, "classic").map(item => ({ item, scope: "classic" as const })),
  ];
  const selectedCharacter = environment.characterPlacements.find((character) => character.id === selectedCharacterId);
  const selectedObstacle = environment.navigationObstacles.find((obstacle) => obstacle.id === selectedObstacleId);
  const selectedGeometry = selectedGeometryId
    ? geometryPlacementsForScope(environment, selectedGeometryScope).find((item) => item.id === selectedGeometryId)
    : undefined;
  const selectedGeometryInteraction = selectedGeometry?.interaction;
  const selectedWallBlock = (environment.wall.structuralBlocks ?? []).find((piece) => piece.id === selectedWallBlockId);
  const lightKeyframe = environment.daylight[selectedLightKeyframe] ?? environment.daylight[0];
  const setRoom = (next: WorldEnvironmentDefinition) => {
    const previous = environmentRef.current;
    const history = roomHistoryRef.current;
    if (previous.id !== next.id) {
      history.undo = [];
      history.redo = [];
      history.lastEditAt = 0;
    } else if (previous !== next) {
      const now = Date.now();
      // Text edits and pointer drags can emit many changes. Keep those bursts
      // as one useful undo step instead of saving every intermediate pixel.
      if (!history.lastEditAt || now - history.lastEditAt > 650) {
        history.undo = [...history.undo.slice(-39), JSON.parse(JSON.stringify(previous)) as WorldEnvironmentDefinition];
      }
      history.redo = [];
      history.lastEditAt = now;
    }
    setRoomHistoryState({ canUndo: history.undo.length > 0, canRedo: history.redo.length > 0 });
    environmentRef.current = next;
    setEnvironment(next);
    scheduleEnvironmentDraftSave(next);
  };
  const clearRoomHistory = () => {
    roomHistoryRef.current = { undo: [], redo: [], lastEditAt: 0 };
    setRoomHistoryState({ canUndo: false, canRedo: false });
  };
  const undoRoomEdit = () => {
    const history = roomHistoryRef.current;
    const previous = history.undo.pop();
    if (!previous) return;
    history.redo.push(JSON.parse(JSON.stringify(environmentRef.current)) as WorldEnvironmentDefinition);
    history.lastEditAt = 0;
    environmentRef.current = previous;
    setEnvironment(previous);
    setPreviewEnvironment(previous);
    scheduleEnvironmentDraftSave(previous);
    setRoomHistoryState({ canUndo: history.undo.length > 0, canRedo: history.redo.length > 0 });
  };
  const redoRoomEdit = () => {
    const history = roomHistoryRef.current;
    const next = history.redo.pop();
    if (!next) return;
    history.undo.push(JSON.parse(JSON.stringify(environmentRef.current)) as WorldEnvironmentDefinition);
    history.lastEditAt = 0;
    environmentRef.current = next;
    setEnvironment(next);
    setPreviewEnvironment(next);
    scheduleEnvironmentDraftSave(next);
    setRoomHistoryState({ canUndo: history.undo.length > 0, canRedo: history.redo.length > 0 });
  };
  useEffect(() => {
    const handleUndoRedo = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) redoRoomEdit();
      else undoRoomEdit();
    };
    window.addEventListener("keydown", handleUndoRedo);
    return () => window.removeEventListener("keydown", handleUndoRedo);
  });
  const coffeePositionLimits = (coffee: NonNullable<WorldEnvironmentDefinition["coffee"]>, room: WorldEnvironmentDefinition["room"]) => {
    const xRadius = Math.max(coffee.counter.width, coffee.contact.size[0]) / 2;
    const zRadius = Math.max(coffee.contact.size[1] / 2, 0.5);
    const breakOffsets = coffee.breakSpots.map(spot => ({ x: spot.x - coffee.position.x, z: spot.z - coffee.position.z }));
    return {
      minX: Math.max(-room.halfWidth + xRadius, -room.halfWidth - coffee.glow.offset[0], ...breakOffsets.map(offset => -room.halfWidth - offset.x)),
      maxX: Math.min(room.halfWidth - xRadius, room.halfWidth - coffee.glow.offset[0], ...breakOffsets.map(offset => room.halfWidth - offset.x)),
      minZ: Math.max(room.back + zRadius, room.back - coffee.glow.offset[2], ...breakOffsets.map(offset => room.back - offset.z)),
      maxZ: Math.min(room.front - zRadius, room.front - coffee.glow.offset[2], ...breakOffsets.map(offset => room.front - offset.z)),
    };
  };
  const deskPositionLimits = (desk: WorldEnvironmentDefinition["desks"][number], room: WorldEnvironmentDefinition["room"]) => {
    const footprint = workstationFootprintBounds(desk);
    const approach = workstationApproachPoint(desk);
    const xOffsets = [0, footprint.minX - desk.position.x, footprint.maxX - desk.position.x, approach.x - desk.position.x];
    const zOffsets = [0, footprint.minZ - desk.position.z, footprint.maxZ - desk.position.z, approach.z - desk.position.z];
    return {
      minX: -room.halfWidth - Math.min(...xOffsets),
      maxX: room.halfWidth - Math.max(...xOffsets),
      minZ: room.back - Math.min(...zOffsets),
      maxZ: room.front - Math.max(...zOffsets),
    };
  };
  const clampDeskPosition = (desk: WorldEnvironmentDefinition["desks"][number], room: WorldEnvironmentDefinition["room"], position: { x: number; z: number }) => {
    const limits = deskPositionLimits(desk, room);
    return {
      x: Math.max(limits.minX, Math.min(limits.maxX, position.x)),
      z: Math.max(limits.minZ, Math.min(limits.maxZ, position.z)),
    };
  };
  const roomPointLimits = (room: WorldEnvironmentDefinition["room"]) => ({
    minX: -room.halfWidth,
    maxX: room.halfWidth,
    minZ: room.back,
    maxZ: room.front,
  });
  const clampRoomPoint = (room: WorldEnvironmentDefinition["room"], position: { x: number; z: number }) => {
    const limits = roomPointLimits(room);
    return {
      x: Math.max(limits.minX, Math.min(limits.maxX, position.x)),
      z: Math.max(limits.minZ, Math.min(limits.maxZ, position.z)),
    };
  };
  const plantPositionLimits = (plant: WorldEnvironmentDefinition["plants"][number], room: WorldEnvironmentDefinition["room"]) => {
    const footprint = plantFootprintBounds(plant);
    const xOffsets = [footprint.minX - plant.position.x, footprint.maxX - plant.position.x];
    const zOffsets = [footprint.minZ - plant.position.z, footprint.maxZ - plant.position.z];
    return {
      minX: -room.halfWidth - Math.min(...xOffsets),
      maxX: room.halfWidth - Math.max(...xOffsets),
      minZ: room.back - Math.min(...zOffsets),
      maxZ: room.front - Math.max(...zOffsets),
    };
  };
  const clampPlantPosition = (plant: WorldEnvironmentDefinition["plants"][number], room: WorldEnvironmentDefinition["room"], position: { x: number; z: number }) => {
    const limits = plantPositionLimits(plant, room);
    return {
      x: Math.max(limits.minX, Math.min(limits.maxX, position.x)),
      z: Math.max(limits.minZ, Math.min(limits.maxZ, position.z)),
    };
  };
  const clampSpritePosition = (sprite: EnvironmentSpritePlacement, room: WorldEnvironmentDefinition["room"], position: { x: number; z: number }) => {
    const interaction = sprite.interaction;
    if (!interaction) return clampRoomPoint(room, position);
    const [offsetX, , offsetZ] = interaction.hitArea.offset;
    const [width] = interaction.hitArea.size;
    const depthBias = interaction.affordance === "inspect" ? 0.02 : 0;
    const xOffsets = [0, offsetX - width / 2, offsetX + width / 2];
    const zOffsets = [0, offsetZ + depthBias];
    return {
      x: Math.max(-room.halfWidth - Math.min(...xOffsets), Math.min(room.halfWidth - Math.max(...xOffsets), position.x)),
      z: Math.max(room.back - Math.min(...zOffsets), Math.min(room.front - Math.max(...zOffsets), position.z)),
    };
  };
  const moveDeskToMapPoint = (deskId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const desk = current.desks.find(item => item.id === deskId);
    if (!desk) return;
    const currentRoom = current.room;
    const position = clampDeskPosition(desk, currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    setRoom({ ...current, desks: current.desks.map((desk) => desk.id === deskId
      ? { ...desk, position: { ...desk.position, ...position } }
      : desk) });
  };
  const moveCoffeeToMapPoint = (clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    const current = environmentRef.current;
    if (!svg || !matrix || !current.coffee) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const room = current.room;
    const limits = coffeePositionLimits(current.coffee, room);
    const nextX = Math.max(limits.minX,
      Math.min(limits.maxX, ((local.x - map.x) / map.width) * room.halfWidth * 2 - room.halfWidth));
    const nextZ = Math.max(limits.minZ,
      Math.min(limits.maxZ, room.back + ((local.y - map.y) / map.height) * (room.front - room.back)));
    const dx = nextX - current.coffee.position.x;
    const dz = nextZ - current.coffee.position.z;
    setRoom({ ...current, coffee: {
      ...current.coffee,
      position: { x: nextX, z: nextZ },
      breakSpots: current.coffee.breakSpots.map((spot) => ({ x: spot.x + dx, z: spot.z + dz })),
    } });
  };
  const moveGameCoreToMapPoint = (clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    const current = environmentRef.current;
    const core = current.gameScene.core;
    if (!svg || !matrix || !core) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const room = current.gameScene.room;
    const scale = core.scale ?? 1;
    const halfWidth = core.form.contactShadow.size[0] * scale / 2;
    const halfDepth = core.form.contactShadow.size[1] * scale / 2;
    const nextX = Math.max(-room.halfWidth + halfWidth, Math.min(room.halfWidth - halfWidth,
      ((local.x - map.x) / map.width) * room.halfWidth * 2 - room.halfWidth));
    const nextZ = Math.max(room.back + halfDepth, Math.min(room.front - halfDepth,
      room.back + ((local.y - map.y) / map.height) * (room.front - room.back)));
    const next = { ...current, gameScene: { ...current.gameScene, core: { ...core, position: { x: nextX, z: nextZ } } } };
    setRoom(next);
  };
  const moveGameTitleSignToMapPoint = (clientX: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    const current = environmentRef.current;
    const titleSign = current.gameScene.titleSign;
    if (!svg || !matrix || !titleSign) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = 0;
    const local = point.matrixTransform(matrix.inverse());
    const room = current.gameScene.room;
    const xPosition = Math.max(-room.halfWidth + titleSign.size[0] / 2,
      Math.min(room.halfWidth - titleSign.size[0] / 2,
        ((local.x - map.x) / map.width) * room.halfWidth * 2 - room.halfWidth));
    updateGameTitleSign({ position: [xPosition, titleSign.position[1], titleSign.position[2]] });
  };
  const moveWallPosterToMapPoint = (posterId: string, clientX: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = 0;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const nextPosters = current.wall.posters.map(poster => {
      if (poster.id !== posterId) return poster;
      const half = poster.size[0] / 2;
      const xPosition = Math.max(-current.room.halfWidth + half, Math.min(current.room.halfWidth - half,
        ((local.x - map.x) / map.width) * current.room.halfWidth * 2 - current.room.halfWidth));
      return { ...poster, position: [xPosition, poster.position[1], poster.position[2]] as const };
    });
    setRoom({ ...current, wall: { ...current.wall, posters: nextPosters } });
  };
  const movePlantToMapPoint = (plantId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const currentRoom = current.room;
    const plant = current.plants.find((item) => item.id === plantId);
    if (!plant) return;
    const position = clampPlantPosition(plant, currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    setRoom({ ...current, plants: current.plants.map((plant) => plant.id === plantId
      ? { ...plant, position }
      : plant) });
  };
  const moveRugToMapPoint = (rugId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const rug = current.loungeRugs.find(item => item.id === rugId);
    if (!rug) return;
    const position = {
      x: Math.max(-current.room.halfWidth + rug.size[0] / 2, Math.min(current.room.halfWidth - rug.size[0] / 2,
        ((local.x - map.x) / map.width) * current.room.halfWidth * 2 - current.room.halfWidth)),
      z: Math.max(current.room.back + rug.size[1] / 2, Math.min(current.room.front - rug.size[1] / 2,
        current.room.back + ((local.y - map.y) / map.height) * (current.room.front - current.room.back))),
    };
    setRoom({ ...current, loungeRugs: current.loungeRugs.map(item => item.id === rugId ? { ...item, position } : item) });
  };
  const moveLampToMapPoint = (lampId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const currentRoom = current.room;
    const position = clampRoomPoint(currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    setRoom({ ...current, floorLamps: current.floorLamps.map((lamp) => lamp.id === lampId
      ? { ...lamp, position }
      : lamp) });
  };
  const moveRoomLightToMapPoint = (lightId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const currentRoom = current.room;
    const position = clampRoomPoint(currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    setRoom({ ...current, localLights: current.localLights.map(light => light.id === lightId
      ? { ...light, position: [position.x, light.position[1], position.z] }
      : light) });
  };
  const moveSpriteToMapPoint = (spriteId: string, clientX: number, clientY: number, scope = selectedSpriteScope) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const currentScope = scope;
    const currentRoom = currentScope === "shared" ? current.room : current.gameScene.room;
    const placements = spritePlacementsForScope(current, currentScope);
    const sprite = placements.find((item) => item.id === spriteId);
    if (!sprite) return;
    const position = clampSpritePosition(sprite, currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    const next = updateSpritePlacementsForScope(current, currentScope, items => items.map((sprite) => sprite.id === spriteId
      ? { ...sprite, position: [position.x, sprite.position[1], position.z] }
      : sprite));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const moveDraftImageToMapPoint = (clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix || !draftImage) return;
    const point = svg.createSVGPoint(); point.x = clientX; point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    setDraftImage({ ...draftImage, x: Math.max(-environment.room.halfWidth, Math.min(environment.room.halfWidth, ((local.x - map.x) / map.width) * environment.room.halfWidth * 2 - environment.room.halfWidth)),
      z: Math.max(environment.room.back, Math.min(environment.room.front, environment.room.back + ((local.y - map.y) / map.height) * (environment.room.front - environment.room.back))) });
  };
  const exportDraftImage = () => {
    if (!draftImage) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(draftImage, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `${draftImage.id}.json`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportSpriteCandidate = async () => {
    if (!draftImage) return;
    try {
      const id = draftCandidateId.trim();
      const category = draftCandidateCategory.trim();
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !/^[a-z0-9][a-z0-9-]*$/.test(category)) {
        throw new Error("Asset ID and category must use lowercase letters, numbers, and hyphens.");
      }
      const png = await pngDataForCandidate(draftImage);
      const bundle = {
        version: 1,
        asset: { id, category, manualSource: "User-supplied image imported from the HappyMachines environment workbench" },
        imageBase64: bytesToBase64(new Uint8Array(await png.arrayBuffer())),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = `${id}.candidate.json`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDraftImageIssue(null);
    } catch (error) {
      setDraftImageIssue(error instanceof Error ? error.message : "Review candidate could not be exported.");
    }
  };
  const copyCandidateCommand = async () => {
    if (!draftCandidateId) return;
    try {
      await navigator.clipboard.writeText(`npm run world:asset-candidate -- --bundle PATH_TO_${draftCandidateId.replace(/[^A-Za-z0-9]+/g, "_").toUpperCase()}_CANDIDATE_JSON`);
      setCandidateCommandCopied(true);
      window.setTimeout(() => setCandidateCommandCopied(false), 1400);
    } catch {
      setCandidateCommandCopied(false);
    }
  };
  const importDraftImage = async (file?: File, bundle = false) => {
    if (!file) return;
    try {
      let image: DraftImageAsset;
      if (bundle) {
        if (file.size > DRAFT_IMAGE_MAX_BYTES * 1.5) throw new Error("Draft image bundle exceeds the 7.5 MB limit.");
        const parsed = validateDraftImageBundle(JSON.parse(await file.text()));
        const decoded = await fetch(parsed.dataUrl).then(response => response.blob());
        if (decoded.size > DRAFT_IMAGE_MAX_BYTES || decoded.type !== parsed.dataUrl.slice(5, parsed.dataUrl.indexOf(";"))) throw new Error("Draft image bundle contains an unsupported or oversized image.");
        const checked = await readDraftImage(new File([decoded], parsed.name, { type: decoded.type }), { x: parsed.x, z: parsed.z });
        image = { ...checked, id: parsed.id };
      } else image = await readDraftImage(file, { x: 0, z: 1 });
      setDraftImage(image);
      setDraftCandidateId(defaultSpriteCandidateId(image.name));
      setDraftImageIssue(null);
    } catch (error) { setDraftImageIssue(error instanceof Error ? error.message : "Draft image could not be imported."); }
    finally { if (draftImageInput.current) draftImageInput.current.value = ""; if (draftImageBundleInput.current) draftImageBundleInput.current.value = ""; }
  };
  const moveCharacterToMapPoint = (characterId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const currentRoom = current.room;
    const position = clampRoomPoint(currentRoom, {
      x: ((local.x - map.x) / map.width) * currentRoom.halfWidth * 2 - currentRoom.halfWidth,
      z: currentRoom.back + ((local.y - map.y) / map.height) * (currentRoom.front - currentRoom.back),
    });
    setRoom({ ...current, characterPlacements: current.characterPlacements.map((character) => character.id === characterId
      ? { ...character, position: [position.x, character.position[1], position.z] }
      : character) });
  };
  const moveObstacleToMapPoint = (obstacleId: string, clientX: number, clientY: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const obstacle = current.navigationObstacles.find((item) => item.id === obstacleId);
    if (!obstacle) return;
    const [width, depth] = obstacle.size;
    const nextPosition = {
      x: Math.max(-current.room.halfWidth + width / 2, Math.min(current.room.halfWidth - width / 2,
        ((local.x - map.x) / map.width) * current.room.halfWidth * 2 - current.room.halfWidth)),
      z: Math.max(current.room.back + depth / 2, Math.min(current.room.front - depth / 2,
        current.room.back + ((local.y - map.y) / map.height) * (current.room.front - current.room.back))),
    };
    setRoom({ ...current, navigationObstacles: current.navigationObstacles.map((item) => item.id === obstacleId
      ? { ...item, position: nextPosition }
      : item) });
  };
  const chooseEnvironment = (next: WorldEnvironmentDefinition) => {
    const draft = readEnvironmentDraft(next);
    clearRoomHistory();
    importedEnvironmentRef.current = null;
    setImportedFileName(null);
    environmentRef.current = draft;
    setEnvironment(draft);
    setPreviewEnvironment(draft);
    setLayoutEditing(false);
    setDraggingDeskId(null);
    setDraggingPlantId(null);
    setDraggingLampId(null);
    setDraggingRoomLightId(null);
    setDraggingSpriteId(null);
    setDraggingCharacterId(null);
    setDraggingObstacleId(null);
    setSelectedLampId(null);
    setSelectedRoomLightId(null);
    setSelectedPlantId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
    setSelectedObstacleId(null);
  };
  const resetLayout = () => {
    clearRoomHistory();
    if (importedEnvironmentRef.current) {
      const original = importedEnvironmentRef.current;
      try { window.localStorage.removeItem(customEnvironmentDraftKey(original.id)); } catch { /* Storage may be unavailable. */ }
      environmentRef.current = original;
      setEnvironment(original);
      setPreviewEnvironment(original);
      setLayoutEditing(false);
      setDraggingDeskId(null);
      setDraggingPlantId(null);
      setDraggingLampId(null);
      setDraggingRoomLightId(null);
      setDraggingSpriteId(null);
      setDraggingCharacterId(null);
      setDraggingObstacleId(null);
      setSelectedDeskId(original.desks[0]?.id ?? "");
      setSelectedLampId(null);
      setSelectedRoomLightId(null);
      setSelectedPlantId(null);
      setSelectedSpriteId(null);
      setSelectedCharacterId(null);
      setSelectedObstacleId(null);
      return;
    }
    const original = [...builtInEnvironments, ...customEnvironments, WORKSTATION_ROTATION_FIXTURE].find((item) => item.id === environment.id);
    if (original) {
      try { window.localStorage.removeItem(customEnvironmentDraftKey(original.id)); } catch { /* Storage may be unavailable. */ }
      environmentRef.current = original;
      setEnvironment(original);
      setPreviewEnvironment(original);
      setLayoutEditing(false);
      setDraggingDeskId(null);
      setDraggingPlantId(null);
      setDraggingLampId(null);
      setDraggingSpriteId(null);
      setDraggingCharacterId(null);
      setDraggingObstacleId(null);
      setSelectedLampId(null);
      setSelectedPlantId(null);
      setSelectedSpriteId(null);
      setSelectedCharacterId(null);
      setSelectedObstacleId(null);
    }
  };
  const rotateDesk = (deskId: string, direction: -1 | 1) => {
    const current = environmentRef.current;
    const next = { ...current, desks: current.desks.map((desk) => {
      if (desk.id !== deskId) return desk;
      const rotation = ((desk.rotationDegrees ?? 0) + direction * 90 + 360) % 360;
      const rotated = { ...desk, rotationDegrees: rotation as 0 | 90 | 180 | 270 };
      return { ...rotated, position: { ...desk.position, ...clampDeskPosition(rotated, current.room, desk.position) } };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLightKeyframe = (field: "sun" | "ambient" | "lamp" | "warmth" |
    keyof Pick<EnvironmentDaylightKeyframe, "sunColor" | "skyColor" | "bounceColor">, value: number) => {
    const current = environmentRef.current;
    const next = {
      ...current,
      daylight: current.daylight.map((keyframe, index) => index === selectedLightKeyframe
        ? { ...keyframe, [field]: value }
        : keyframe),
    };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLightingResponse = (field: "directSunScale" | "directMoonScale" | "ambientIntensityScale" |
    "foliageNightBlend", value: number) => {
    const current = environmentRef.current;
    const next = { ...current, lightingResponse: { ...current.lightingResponse, [field]: value } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLightingPalette = (field: keyof EnvironmentLightingPalette, value: number) => {
    const current = environmentRef.current;
    const next = { ...current, lightingPalette: { ...current.lightingPalette, [field]: value } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLoungeRugPalette = (field: keyof typeof DEFAULT_LOUNGE_RUG_PALETTE, value: number) => {
    const current = environmentRef.current;
    const next = { ...current, surfaces: { ...current.surfaces,
      loungeRug: { ...DEFAULT_LOUNGE_RUG_PALETTE, ...(current.surfaces.loungeRug ?? {}), [field]: value } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateGameSceneSurface = (field: "floorBase" | "floorEdge" | "trim", value: number) => {
    const current = environmentRef.current;
    const next = { ...current, gameScene: { ...current.gameScene,
      surfaces: { ...current.gameScene.surfaces, [field]: value } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateGameSceneFloorBoard = (index: number, value: number) => {
    const current = environmentRef.current;
    const floorBoards = current.gameScene.surfaces.floorBoards.map((color, boardIndex) => boardIndex === index ? value : color);
    const next = { ...current, gameScene: { ...current.gameScene,
      surfaces: { ...current.gameScene.surfaces, floorBoards } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateFloorRecipe = (scene: "live" | "classic", field: "planeY" | "shadeY" | "contactY", value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const next = scene === "live"
      ? { ...current, floor: { ...current.floor, [field]: value } }
      : { ...current, gameScene: { ...current.gameScene,
        floor: { ...current.gameScene.floor, [field]: value } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateFloorPattern = (scene: "live" | "classic", pattern: "wood-plank" | "square-tile") => {
    const current = environmentRef.current;
    const recipe = scene === "live" ? current.floor : current.gameScene.floor;
    const nextRecipe = { ...recipe, pattern };
    const next = scene === "live" ? { ...current, floor: nextRecipe }
      : { ...current, gameScene: { ...current.gameScene, floor: nextRecipe } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateTileRecipe = (scene: "live" | "classic", field: "tileSize" | "groutWidth", value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const recipe = scene === "live" ? current.floor : current.gameScene.floor;
    const nextRecipe = field === "tileSize"
      ? { ...recipe, tileSize: [value, value] as const }
      : { ...recipe, groutWidth: value };
    const next = scene === "live" ? { ...current, floor: nextRecipe }
      : { ...current, gameScene: { ...current.gameScene, floor: nextRecipe } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLightingRig = <K extends keyof EnvironmentLightingRig>(light: K, patch: Partial<EnvironmentLightingRig[K]>) => {
    const current = environmentRef.current;
    const next = { ...current, lightingRig: {
      ...current.lightingRig,
      [light]: { ...current.lightingRig[light], ...patch },
    } as EnvironmentLightingRig };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateLightingRigScale = (light: keyof EnvironmentLightingRig, value: number) => {
    updateLightingRig(light, { intensityScale: value } as Partial<EnvironmentLightingRig[typeof light]>);
  };
  const updateRoomLight = (lightId: string, patch: Partial<EnvironmentPointLight>) => {
    const current = environmentRef.current;
    const next = { ...current, localLights: current.localLights.map(light => light.id === lightId ? { ...light, ...patch } : light) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateCoffeeGlow = (patch: Partial<NonNullable<WorldEnvironmentDefinition["coffee"]>["glow"]>) => {
    const current = environmentRef.current;
    if (!current.coffee) return;
    const next = { ...current, coffee: { ...current.coffee, glow: { ...current.coffee.glow, ...patch } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateGameCore = (patch: Partial<NonNullable<WorldEnvironmentDefinition["gameScene"]["core"]>>) => {
    const current = environmentRef.current;
    if (!current.gameScene.core) return;
    const next = { ...current, gameScene: { ...current.gameScene, core: { ...current.gameScene.core, ...patch } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateGameTitleSign = (patch: Partial<NonNullable<WorldEnvironmentDefinition["gameScene"]["titleSign"]>>) => {
    const current = environmentRef.current;
    const defaultSign = LIVE_OFFICE_ENVIRONMENT.gameScene.titleSign;
    if (!defaultSign) return;
    const titleSign = { ...(current.gameScene.titleSign ?? defaultSign), ...patch };
    const next = { ...current, gameScene: { ...current.gameScene, titleSign } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addGameTitleSign = () => {
    const current = environmentRef.current;
    const template = LIVE_OFFICE_ENVIRONMENT.gameScene.titleSign;
    if (!template) return;
    const next = { ...current, gameScene: { ...current.gameScene,
      titleSign: current.gameScene.titleSign ?? { position: [...template.position] as [number, number, number],
        size: [...template.size] as [number, number] } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeGameTitleSign = () => {
    const current = environmentRef.current;
    const next = { ...current, gameScene: { ...current.gameScene, titleSign: null } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const selectGameCore = () => {
    setSelectedGameCore(true);
    setSelectedDeskId(""); setSelectedCoffee(false); setSelectedPlantId(null); setSelectedLampId(null);
    setSelectedRoomLightId(null); setSelectedSpriteId(null); setSelectedCharacterId(null);
    setSelectedObstacleId(null); setSelectedGeometryId(null); setSelectedWallBlockId(null);
  };
  const addGameCore = () => {
    const current = environmentRef.current;
    if (current.gameScene.core) { selectGameCore(); return; }
    const template = LIVE_OFFICE_ENVIRONMENT.gameScene.core;
    if (!template) return;
    const room = current.gameScene.room;
    const halfWidth = template.form.contactShadow.size[0] * (template.scale ?? 1) / 2;
    const halfDepth = template.form.contactShadow.size[1] * (template.scale ?? 1) / 2;
    const next = { ...current, gameScene: { ...current.gameScene, core: { ...template,
      position: { x: 0, z: Math.max(room.back + halfDepth, Math.min(room.front - halfDepth, -0.5)) } } } };
    setRoom(next);
    setPreviewEnvironment(next);
    selectGameCore();
  };
  const removeGameCore = () => {
    const next = { ...environmentRef.current, gameScene: { ...environmentRef.current.gameScene, core: undefined } };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedGameCore(false);
  };
  const selectRoomLight = (lightId: string) => {
    setSelectedRoomLightId(lightId);
    setSelectedDeskId(""); setSelectedCoffee(false); setSelectedPlantId(null); setSelectedLampId(null);
    setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null); setSelectedWallBlockId(null);
  };
  const addRoomLight = () => {
    const current = environmentRef.current;
    if (current.localLights.length >= 32) {
      setPlacementIssue("This room has reached the limit of 32 local lights.");
      return;
    }
    const id = `local-light-${Date.now().toString(36)}`;
    const light: EnvironmentPointLight = { id, position: [0, 2.2, 0], color: 0xffc879, intensity: 0.35, distance: 5, decay: 2, nightBoost: 0.5 };
    const next = { ...current, localLights: [...current.localLights, light] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    selectRoomLight(id);
  };
  const removeRoomLight = (lightId: string) => {
    const next = { ...environmentRef.current, localLights: environmentRef.current.localLights.filter(light => light.id !== lightId) };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedRoomLightId(null);
  };
  const lightingRigColor = (light: "ambient" | "hemisphere" | "sun" | "workstationFill",
    field: "color" | "skyTint" | "groundTint" | "tint"): number => light === "hemisphere"
      ? environment.lightingRig.hemisphere[field === "groundTint" ? "groundTint" : "skyTint"]
      : light === "ambient" ? environment.lightingRig.ambient.tint : light === "sun"
        ? environment.lightingRig.sun.tint : environment.lightingRig.workstationFill.color;
  const updateShadowExtent = (value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const next = { ...current, camera: { ...current.camera, shadowExtent: value } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWindowSunlight = (field: "sourceWidth" | "floorWidth", value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const next = { ...current, wall: { ...current.wall, window: { ...current.wall.window,
      sunlight: { ...current.wall.window.sunlight, [field]: value } } } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWindowLightPoolDimension = (axis: 0 | 1, value: number) => {
    const next = withWindowLightPoolDimension(environmentRef.current, axis, value);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const windowCentersFor = (scope: EnvironmentWindowScope) => scope === "live"
    ? environment.wall.windowCenters : environment.gameScene.wall.windowCenters;
  const addWallWindow = (scope: EnvironmentWindowScope) => {
    const current = environmentRef.current;
    const next = addEnvironmentWindow(current, scope);
    if (next === current) {
      setPlacementIssue("There isn’t enough clear wall space for another window.");
      return;
    }
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const moveWallWindow = (scope: EnvironmentWindowScope, index: number, direction: -1 | 1) => {
    const current = environmentRef.current;
    const center = windowCentersFor(scope)[index];
    if (center === undefined) return;
    const next = moveEnvironmentWindow(current, scope, index, center + direction * 0.25);
    if (next === current) {
      setPlacementIssue("That window cannot move there; keep it inside the wall and clear of the other openings.");
      return;
    }
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeWallWindow = (scope: EnvironmentWindowScope, index: number) => {
    const next = removeEnvironmentWindow(environmentRef.current, scope, index);
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateRoomBounds = (field: "halfWidth" | "back" | "front", value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const nextValue = Math.round(value * 100) / 100;
    const nextRoom = { ...current.room, [field]: nextValue };
    // Keep enough depth for a valid room when either edge is adjusted.
    if (nextRoom.front - nextRoom.back < 2) {
      if (field === "back") nextRoom.back = nextRoom.front - 2;
      else nextRoom.front = nextRoom.back + 2;
    }
    const next = { ...current, room: nextRoom };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateNavigationTuning = (field: keyof EnvironmentNavigationTuning, value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const next = {
      ...current,
      navigation: {
        ...DEFAULT_ENVIRONMENT_NAVIGATION_TUNING,
        ...current.navigation,
        [field]: Math.round(value * 1000) / 1000,
      },
    };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const colorValue = (value: number) => `#${value.toString(16).padStart(6, "0")}`;
  const formatClock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  const resizePlant = (plantId: string, direction: -1 | 1) => {
    const current = environmentRef.current;
    const next = { ...current, plants: current.plants.map((plant) => {
      if (plant.id !== plantId) return plant;
      const resized = { ...plant, size: Math.round(Math.max(0.35, Math.min(2.5, plant.size + direction * 0.05)) * 100) / 100 };
      return { ...resized, position: clampPlantPosition(resized, current.room, resized.position) };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addPlant = () => {
    const current = environmentRef.current;
    const template = current.plants[0];
    const size = template?.size ?? 1;
    const placementPoint = findOpenFloorPosition(current, 0.62 * size, 0.42 * size);
    if (!placementPoint) {
      setPlacementIssue("There isn’t enough clear floor space for another plant. Move an item or widen the room first.");
      return;
    }
    const catalogAsset = newPlantAssetId.startsWith("catalog:");
    const assetId = catalogAsset || newPlantAssetId === "plant-floor" ? newPlantAssetId : "catalog:office-monstera-01";
    const id = `plant-${assetId.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}-${Date.now().toString(36)}`;
    const next = { ...current, plants: [...current.plants, { id, assetId, variant: 0,
      position: placementPoint, size, flipX: false }] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId("");
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
    setSelectedPlantId(id);
  };
  const removePlant = (plantId: string) => {
    const next = { ...environmentRef.current, plants: environmentRef.current.plants.filter(plant => plant.id !== plantId) };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedPlantId(null);
  };
  const flipPlant = (plantId: string) => {
    const current = environmentRef.current;
    const next = { ...current, plants: current.plants.map((plant) => plant.id === plantId
      ? { ...plant, flipX: !plant.flipX }
      : plant) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addSpritePlacement = () => {
    const catalogAsset = newSpriteAssetId.startsWith("catalog:");
    const assetId = catalogAsset ? newSpriteAssetId.slice("catalog:".length) : newSpriteAssetId;
    const source = environmentRef.current;
    const placementPoint = newSpriteScope === "shared"
      ? findOpenFloorPosition(source, 0.7, 0.45)
      : findOpenClassicFloorPosition(source, 0.7, 0.45);
    if (!placementPoint) {
      setPlacementIssue("There isn’t enough clear floor space for another prop. Move an item or widen the room first.");
      return;
    }
    const id = `prop-${assetId.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}-${Date.now().toString(36)}`;
    const placement: EnvironmentSpritePlacement = {
      id,
      assetId,
      ...(catalogAsset ? { source: "catalog" as const } : { variant: 0 }),
      position: [placementPoint.x, 0.32, placementPoint.z] as [number, number, number],
      size: [0.7, 0.7] as [number, number],
      castsShadow: catalogAsset,
    };
    const next = updateSpritePlacementsForScope(source, newSpriteScope,
      placements => [...placements, placement]);
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId("");
    setSelectedPlantId(null);
    setSelectedSpriteId(id);
    setSelectedSpriteScope(newSpriteScope);
  };
  const addCharacterPlacement = () => {
    if (!newCharacterAppearanceId) return;
    const current = environmentRef.current;
    const placementPoint = findOpenFloorPosition(current, 0.64, 0.64);
    if (!placementPoint) {
      setPlacementIssue("There isn’t enough clear floor space for another character. Move an item or widen the room first.");
      return;
    }
    const id = `character-${newCharacterAppearanceId.split(".").at(-1)}-${Date.now().toString(36)}`;
    const placement: EnvironmentCharacterPlacement = {
      id,
      appearanceId: newCharacterAppearanceId,
      characterDefinitionId: DEFAULT_CHARACTER_DEFINITION_ID,
      position: [placementPoint.x, 0, placementPoint.z],
      facing: "away",
      pose: "idle",
      scale: 1,
      castsShadow: true,
    };
    const next = { ...current, characterPlacements: [...current.characterPlacements, placement] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId("");
    setSelectedPlantId(null);
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(id);
  };
  const updateCharacterPlacement = (characterId: string, patch: Partial<EnvironmentCharacterPlacement>) => {
    const current = environmentRef.current;
    const next = { ...current, characterPlacements: current.characterPlacements.map(character => character.id === characterId
      ? { ...character, ...patch }
      : character) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeCharacterPlacement = (characterId: string) => {
    const next = { ...environmentRef.current, characterPlacements: environmentRef.current.characterPlacements.filter(character => character.id !== characterId) };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedCharacterId(null);
  };
  const updateSpritePlacement = (spriteId: string, patch: Partial<EnvironmentSpritePlacement>) => {
    const current = environmentRef.current;
    const next = updateSpritePlacementsForScope(current, selectedSpriteScope, placements => placements.map(sprite => sprite.id === spriteId
      ? { ...sprite, ...patch } : sprite));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const resizeSprite = (spriteId: string, direction: -1 | 1) => {
    const current = environmentRef.current;
    const next = updateSpritePlacementsForScope(current, selectedSpriteScope, placements => placements.map((sprite) => {
      if (sprite.id !== spriteId) return sprite;
      const size = Math.round(Math.max(0.15, Math.min(4, sprite.size[0] + direction * 0.05)) * 100) / 100;
      const ratio = sprite.size[1] / sprite.size[0];
      return { ...sprite, size: [size, Math.round(size * ratio * 100) / 100] as [number, number] };
    }));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const flipSprite = (spriteId: string) => {
    const current = environmentRef.current;
    const next = updateSpritePlacementsForScope(current, selectedSpriteScope, placements => placements.map((sprite) => sprite.id === spriteId
      ? { ...sprite, flipX: !sprite.flipX } : sprite));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateSpriteInteraction = (spriteId: string, action: string) => {
    const current = environmentRef.current;
    const next = updateSpritePlacementsForScope(current, selectedSpriteScope, placements => placements.map((sprite) => {
      if (sprite.id !== spriteId) return sprite;
      if (!action) return { ...sprite, interaction: undefined };
      const affordance = action as NonNullable<EnvironmentSpritePlacement["interaction"]>["affordance"];
      const hitArea = sprite.interaction?.hitArea ?? {
        offset: [0, sprite.size[1] * 0.5, 0] as [number, number, number],
        size: [Math.max(0.25, sprite.size[0]), Math.max(0.25, sprite.size[1])] as [number, number],
      };
      if (affordance === "inspect") return {
        ...sprite,
        interaction: {
          affordance,
          title: sprite.interaction?.affordance === "inspect" ? sprite.interaction.title : sprite.id,
          description: sprite.interaction?.affordance === "inspect" ? sprite.interaction.description : "A small detail in this room.",
          hitArea,
        },
      };
      return {
        ...sprite,
        interaction: {
          affordance,
          deskId: sprite.interaction && sprite.interaction.affordance !== "inspect"
            ? sprite.interaction.deskId : environmentRef.current.desks[0]?.id ?? "",
          hitArea,
        },
      };
    }));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateSpriteInteractionDesk = (spriteId: string, deskId: string) => {
    const current = environmentRef.current;
    const next = updateSpritePlacementsForScope(current, selectedSpriteScope, placements => placements.map((sprite) => sprite.id === spriteId &&
      sprite.interaction && sprite.interaction.affordance !== "inspect"
      ? { ...sprite, interaction: { ...sprite.interaction, deskId } }
      : sprite));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeSprite = (spriteId: string) => {
    const next = updateSpritePlacementsForScope(environmentRef.current, selectedSpriteScope,
      placements => placements.filter(sprite => sprite.id !== spriteId));
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedSpriteId(null);
  };
  const addFloorLamp = () => {
    const current = environmentRef.current;
    const placementPoint = findOpenFloorPosition(current, 0.64, 0.64);
    if (!placementPoint) {
      setPlacementIssue("There isn’t enough clear floor space for another lamp. Move an item or widen the room first.");
      return;
    }
    const id = `floor-lamp-${Date.now().toString(36)}`;
    const next = { ...current, floorLamps: [...current.floorLamps, { id, position: placementPoint }] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId("");
    setSelectedPlantId(null);
    setSelectedSpriteId(null);
    setSelectedLampId(id);
  };
  const removeFloorLamp = (lampId: string) => {
    const next = { ...environmentRef.current, floorLamps: environmentRef.current.floorLamps.filter((lamp) => lamp.id !== lampId) };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedLampId(null);
  };
  const addLoungeRug = () => {
    const current = environmentRef.current;
    const size: readonly [number, number] = [2.4, 1.6];
    const position = findOpenFloorPosition(current, size[0], size[1]);
    if (!position) {
      setPlacementIssue("There isn’t enough clear floor space for another rug. Move an item or widen the room first.");
      return;
    }
    const rug = { id: `lounge-rug-${Date.now().toString(36)}`, position, size };
    const next = { ...current, loungeRugs: [...current.loungeRugs, rug] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeLoungeRug = (rugId: string) => {
    const next = { ...environmentRef.current, loungeRugs: environmentRef.current.loungeRugs.filter(rug => rug.id !== rugId) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const resizeLoungeRug = (rugId: string, axis: 0 | 1, amount: number) => {
    const current = environmentRef.current;
    const nextRugs = current.loungeRugs.map(rug => {
      if (rug.id !== rugId) return rug;
      const size: [number, number] = [...rug.size];
      size[axis] = Math.max(axis === 0 ? 0.8 : 0.6, Math.min(axis === 0 ? 8 : 6, size[axis] + amount));
      const position = {
        x: Math.max(-current.room.halfWidth + size[0] / 2, Math.min(current.room.halfWidth - size[0] / 2, rug.position.x)),
        z: Math.max(current.room.back + size[1] / 2, Math.min(current.room.front - size[1] / 2, rug.position.z)),
      };
      return { ...rug, size, position };
    });
    const next = { ...current, loungeRugs: nextRugs };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addWallPoster = () => {
    const current = environmentRef.current;
    const size: readonly [number, number] = [0.66, 0.81];
    const edge = size[0] / 2;
    const candidates = Array.from({ length: Math.ceil(current.room.halfWidth * 5) * 2 + 1 }, (_, index) =>
      Math.max(-current.room.halfWidth + edge, Math.min(current.room.halfWidth - edge, (index - Math.ceil(current.room.halfWidth * 5)) * 0.2)))
      .sort((a, b) => Math.abs(a) - Math.abs(b));
    const xPosition = candidates.find(x =>
      current.wall.posters.every(poster => Math.abs(poster.position[0] - x) >= (poster.size[0] + size[0]) / 2 + 0.12) &&
      current.wall.bookcases.every(bookcase => Math.abs(bookcase.position[0] - x) >= (bookcase.size[0] + size[0]) / 2 + 0.12) &&
      current.wall.windowCenters.every(center => Math.abs(center - x) >= current.wall.window.openingHalfWidth + edge + 0.12) &&
      current.wall.sconceCenters.every(center => Math.abs(center - x) >= edge + 0.2));
    if (xPosition === undefined) {
      setPlacementIssue("There isn’t enough clear wall space for another poster. Move or resize a wall item first.");
      return;
    }
    const poster = { id: `wall-poster-${Date.now().toString(36)}`, assetId: "poster", variant: 0,
      position: [xPosition, 1.65, current.room.back + 0.27] as const, size };
    const next = { ...current, wall: { ...current.wall, posters: [...current.wall.posters, poster] } };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const resizeWallPoster = (posterId: string, axis: 0 | 1, amount: number) => {
    const current = environmentRef.current;
    const nextPosters = current.wall.posters.map(poster => {
      if (poster.id !== posterId) return poster;
      const size: [number, number] = [...poster.size];
      size[axis] = Math.max(0.25, Math.min(axis === 0 ? 4 : 5, size[axis] + amount));
      const xPosition = Math.max(-current.room.halfWidth + size[0] / 2,
        Math.min(current.room.halfWidth - size[0] / 2, poster.position[0]));
      return { ...poster, size, position: [xPosition, poster.position[1], poster.position[2]] as const };
    });
    const next = { ...current, wall: { ...current.wall, posters: nextPosters } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeWallPoster = (posterId: string) => {
    const next = { ...environmentRef.current, wall: { ...environmentRef.current.wall,
      posters: environmentRef.current.wall.posters.filter(poster => poster.id !== posterId) } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addNavigationObstacle = () => {
    const current = environmentRef.current;
    const position = findOpenFloorPosition(current, 1, 1);
    if (!position) {
      setPlacementIssue("There isn’t enough clear floor space for another walk blocker. Move an item or widen the room first.");
      return;
    }
    const id = `walk-blocker-${Date.now().toString(36)}`;
    const next = { ...current, navigationObstacles: [...current.navigationObstacles, { id, position, size: [1, 1] as const }] };
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId("");
    setSelectedPlantId(null);
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
    setSelectedObstacleId(id);
  };
  const removeNavigationObstacle = (obstacleId: string) => {
    const next = { ...environmentRef.current, navigationObstacles: environmentRef.current.navigationObstacles.filter((item) => item.id !== obstacleId) };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedObstacleId(null);
  };
  const addGeometryFixture = (recipe: "table" | "bench" | "display") => {
    const current = environmentRef.current;
    const footprint = recipe === "table" ? [1.35, 1.15] : recipe === "bench" ? [1.45, 0.62] : [0.9, 0.9];
    const position = newGeometryScope === "live"
      ? findOpenFloorPosition(current, footprint[0], footprint[1])
      : findOpenClassicFloorPosition(current, footprint[0], footprint[1]);
    if (!position) {
      setPlacementIssue("There isn’t enough clear floor space for another fixture. Move an item or widen the room first.");
      return;
    }
    const id = `${recipe}-${Date.now().toString(36)}`;
    const piece = (offset: [number, number, number], size: [number, number, number], color: number) => ({ offset, size, color });
    const fixture: EnvironmentGeometryPlacement = {
      id,
      position: [position.x, 0, position.z],
      rotationDegrees: 0,
      pieces: recipe === "table" ? [
        piece([0, 0.66, 0], [1.35, 0.16, 1.15], 0x9b6545),
        piece([-0.52, 0.32, -0.42], [0.12, 0.64, 0.12], 0x563b35),
        piece([0.52, 0.32, -0.42], [0.12, 0.64, 0.12], 0x563b35),
        piece([-0.52, 0.32, 0.42], [0.12, 0.64, 0.12], 0x563b35),
        piece([0.52, 0.32, 0.42], [0.12, 0.64, 0.12], 0x563b35),
      ] : recipe === "bench" ? [
        piece([0, 0.38, 0], [1.45, 0.16, 0.58], 0x8b654d),
        piece([0, 0.72, -0.23], [1.45, 0.5, 0.1], 0x684b40),
        piece([-0.58, 0.19, 0], [0.12, 0.38, 0.48], 0x51423c),
        piece([0.58, 0.19, 0], [0.12, 0.38, 0.48], 0x51423c),
      ] : [
        piece([0, 0.18, 0], [0.9, 0.36, 0.9], 0x69564c),
        piece([0, 0.55, 0], [0.72, 0.38, 0.72], 0xb68c65),
        piece([0, 0.92, 0], [0.9, 0.12, 0.9], 0x80614e),
      ],
    };
    const next = updateGeometryPlacementsForScope(current, newGeometryScope,
      placements => [...placements, fixture]);
    setPlacementIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null);
    setSelectedGeometryId(id);
    setSelectedGeometryScope(newGeometryScope);
  };
  const rotateGeometryFixture = (geometryId: string, direction: -1 | 1) => {
    const current = environmentRef.current;
    const room = geometryRoomForScope(current, selectedGeometryScope);
    const next = updateGeometryPlacementsForScope(current, selectedGeometryScope, placements => placements.map(item => {
      if (item.id !== geometryId) return item;
      const degrees = (((item.rotationDegrees ?? 0) + direction * 90 + 360) % 360) as 0 | 90 | 180 | 270;
      const rotated = { ...item, rotationDegrees: degrees };
      const bounds = geometryPlacementBounds(rotated);
      const minX = bounds.minX - rotated.position[0];
      const maxX = bounds.maxX - rotated.position[0];
      const minZ = bounds.minZ - rotated.position[2];
      const maxZ = bounds.maxZ - rotated.position[2];
      const position: [number, number, number] = [
        Math.max(-room.halfWidth - minX, Math.min(room.halfWidth - maxX, rotated.position[0])),
        rotated.position[1],
        Math.max(room.back - minZ, Math.min(room.front - maxZ, rotated.position[2])),
      ];
      return { ...rotated, position };
    }));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const moveGeometryToMapPoint = (geometryId: string, clientX: number, clientY: number, scope = selectedGeometryScope) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint(); point.x = clientX; point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const room = geometryRoomForScope(current, scope);
    const item = geometryPlacementsForScope(current, scope).find(candidate => candidate.id === geometryId);
    if (!item) return;
    const bounds = geometryPlacementBounds(item);
    const minX = bounds.minX - item.position[0];
    const maxX = bounds.maxX - item.position[0];
    const minZ = bounds.minZ - item.position[2];
    const maxZ = bounds.maxZ - item.position[2];
    const worldX = ((local.x - map.x) / map.width) * room.halfWidth * 2 - room.halfWidth;
    const worldZ = room.back + ((local.y - map.y) / map.height) * (room.front - room.back);
    const position: [number, number, number] = [
      Math.max(-room.halfWidth - minX, Math.min(room.halfWidth - maxX, worldX)),
      item.position[1],
      Math.max(room.back - minZ, Math.min(room.front - maxZ, worldZ)),
    ];
    const next = updateGeometryPlacementsForScope(current, scope, placements => placements.map(candidate => candidate.id === geometryId ? { ...candidate, position } : candidate));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const removeGeometryFixture = (geometryId: string) => {
    const next = updateGeometryPlacementsForScope(environmentRef.current, selectedGeometryScope,
      placements => placements.filter(item => item.id !== geometryId));
    setRoom(next); setPreviewEnvironment(next); setSelectedGeometryId(null);
  };
  const updateGeometryPiece = (geometryId: string, pieceIndex: number, update: (piece: EnvironmentGeometryPlacement["pieces"][number]) => EnvironmentGeometryPlacement["pieces"][number]) => {
    const current = environmentRef.current;
    const next = updateGeometryPlacementsForScope(current, selectedGeometryScope, placements => placements.map(item => item.id === geometryId
      ? (({ recipeId: _detachedRecipeId, ...detached }) => ({ ...detached,
        pieces: item.pieces.map((piece, index) => index === pieceIndex ? update(piece) : piece) }))(item)
      : item));
    setRoom(next); setPreviewEnvironment(next);
  };
  const updateGeometryInspection = (geometryId: string, update: (interaction: NonNullable<EnvironmentGeometryPlacement["interaction"]> | undefined) => EnvironmentGeometryPlacement["interaction"]) => {
    const current = environmentRef.current;
    const next = updateGeometryPlacementsForScope(current, selectedGeometryScope, placements => placements.map(item => item.id === geometryId
      ? { ...item, interaction: update(item.interaction) }
      : item));
    setRoom(next); setPreviewEnvironment(next);
  };
  const addGeometryPiece = (geometryId: string) => {
    const current = environmentRef.current;
    const next = updateGeometryPlacementsForScope(current, selectedGeometryScope, placements => placements.map(item => item.id === geometryId
      ? (({ recipeId: _detachedRecipeId, ...detached }) => ({ ...detached,
        pieces: [...item.pieces, { offset: [0, 0.25, 0] as const, size: [0.35, 0.35, 0.35] as const, color: 0x8b735d }] }))(item)
      : item));
    setRoom(next); setPreviewEnvironment(next);
  };
  const removeGeometryPiece = (geometryId: string, pieceIndex: number) => {
    const current = environmentRef.current;
    const item = geometryPlacementsForScope(current, selectedGeometryScope).find(candidate => candidate.id === geometryId);
    if (!item || item.pieces.length <= 1) return;
    const next = updateGeometryPlacementsForScope(current, selectedGeometryScope, placements => placements.map(candidate => candidate.id === geometryId
      ? (({ recipeId: _detachedRecipeId, ...detached }) => ({ ...detached,
        pieces: candidate.pieces.filter((_, index) => index !== pieceIndex) }))(candidate)
      : candidate));
    setRoom(next); setPreviewEnvironment(next);
  };
  const addGeometryRecipe = (recipeId: string) => {
    const current = environmentRef.current;
    const recipe = current.geometryRecipes?.find((item) => item.id === recipeId);
    if (!recipe) return;
    const position = findOpenGeometryPosition(current, recipe.pieces, newGeometryScope);
    if (!position) {
      setPlacementIssue("There isn’t enough clear floor space for another fixture. Move an item or widen the room first.");
      return;
    }
    const fixture: EnvironmentGeometryPlacement = {
      id: `${recipeId}-${Date.now().toString(36)}`, recipeId,
      position: [position.x, 0, position.z], rotationDegrees: 0, pieces: recipe.pieces,
    };
    const next = updateGeometryPlacementsForScope(current, newGeometryScope, placements => [...placements, fixture]);
    setPlacementIssue(null); setRoom(next); setPreviewEnvironment(next);
    setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null);
    setSelectedCharacterId(null); setSelectedObstacleId(null); setSelectedGeometryId(fixture.id);
    setSelectedGeometryScope(newGeometryScope);
  };
  const saveSelectedGeometryAsRecipe = () => {
    if (!selectedGeometry) return;
    const id = geometryRecipeName.trim();
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(id)) {
      setPlacementIssue("Use a short recipe name with letters, numbers, dots, dashes, or underscores.");
      return;
    }
    const current = environmentRef.current;
    const recipe = { id, pieces: selectedGeometry.pieces };
    const recipes = current.geometryRecipes ?? [];
    const nextRecipes = recipes.some((item) => item.id === id)
      ? recipes.map((item) => item.id === id ? recipe : item)
      : [...recipes, recipe];
    const refreshRecipeInstances = (placements: readonly EnvironmentGeometryPlacement[]) => placements.map((item) => item.id === selectedGeometry.id || item.recipeId === id
      ? { ...item, recipeId: id, pieces: recipe.pieces }
      : item);
    const next = { ...current, geometryRecipes: nextRecipes,
      geometryPlacements: refreshRecipeInstances(current.geometryPlacements),
      gameScene: { ...current.gameScene, geometryPlacements: refreshRecipeInstances(current.gameScene.geometryPlacements) },
      wall: { ...current.wall, structuralBlocks: (current.wall.structuralBlocks ?? []).map((item) => item.recipeId === id
        ? { ...item, shape: "custom" as const, parts: recipe.pieces, size: geometryRecipeDimensions(recipe.pieces) }
        : item) } };
    setPlacementIssue(null); setRoom(next); setPreviewEnvironment(next); setGeometryRecipeName("");
  };
  const addWallStructuralBlock = () => {
    const current = environmentRef.current;
    const blocks = current.wall.structuralBlocks ?? [];
    const id = `wall-detail-${Date.now().toString(36)}`;
    const piece: WallStructuralBlockDefinition = {
      id,
      position: [0, current.room.windowY, 0.35],
      size: [0.55, 0.45, 0.35],
      color: 0x756b61,
      shape: "cuboid",
    };
    const next = { ...current, wall: { ...current.wall, structuralBlocks: [...blocks, piece] } };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedWallBlockId(id);
    setSelectedDeskId("");
    setSelectedPlantId(null);
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
    setSelectedObstacleId(null);
  };
  const addWallStructuralRecipe = (recipeId: string) => {
    const current = environmentRef.current;
    const recipe = current.geometryRecipes?.find((item) => item.id === recipeId);
    if (!recipe) return;
    if (recipe.pieces.length > MAX_WALL_STRUCTURAL_PARTS) {
      setPlacementIssue(`This recipe has more than ${MAX_WALL_STRUCTURAL_PARTS} pieces and is too large for a wall detail.`);
      return;
    }
    const block: WallStructuralBlockDefinition = {
      id: `wall-${recipeId}-${Date.now().toString(36)}`,
      recipeId,
      position: [0, current.room.windowY, 0.35],
      size: geometryRecipeDimensions(recipe.pieces),
      color: recipe.pieces[0].color,
      shape: "custom",
      parts: recipe.pieces,
    };
    const next = { ...current, wall: { ...current.wall,
      structuralBlocks: [...(current.wall.structuralBlocks ?? []), block] } };
    setPlacementIssue(null); setRoom(next); setPreviewEnvironment(next);
    setSelectedWallBlockId(block.id); setSelectedGeometryId(null); setSelectedDeskId("");
    setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null);
    setSelectedCharacterId(null); setSelectedObstacleId(null);
  };
  const updateWallStructuralBlock = (blockId: string, update: (piece: WallStructuralBlockDefinition) => WallStructuralBlockDefinition) => {
    const current = environmentRef.current;
    const next = { ...current, wall: { ...current.wall, structuralBlocks: (current.wall.structuralBlocks ?? []).map(piece => {
      if (piece.id !== blockId) return piece;
      const updated = update(piece);
      const geometryChanged = JSON.stringify([piece.shape, piece.parts, piece.size, piece.color]) !==
        JSON.stringify([updated.shape, updated.parts, updated.size, updated.color]);
      if (!piece.recipeId || !geometryChanged) return updated;
      const { recipeId: _detachedRecipeId, ...detached } = updated;
      return detached;
    }) } };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWallStructuralPart = (blockId: string, partIndex: number, update: (part: NonNullable<WallStructuralBlockDefinition["parts"]>[number]) => NonNullable<WallStructuralBlockDefinition["parts"]>[number]) => {
    updateWallStructuralBlock(blockId, piece => ({ ...piece, shape: "custom", parts: (piece.parts ?? []).map((part, index) => index === partIndex ? update(part) : part) }));
  };
  const addWallStructuralPart = (blockId: string) => updateWallStructuralBlock(blockId, piece => {
    const parts = piece.parts ?? [];
    return parts.length >= MAX_WALL_STRUCTURAL_PARTS ? piece : {
      ...piece, shape: "custom", parts: [...parts, { offset: [0, 0, 0] as const, size: [0.25, 0.25, 0.25] as const }],
    };
  });
  const removeWallStructuralPart = (blockId: string, partIndex: number) => updateWallStructuralBlock(blockId, piece => {
    const parts = (piece.parts ?? []).filter((_, index) => index !== partIndex);
    return { ...piece, shape: "custom", parts: parts.length ? parts : [{ offset: [0, 0, 0], size: [0.25, 0.25, 0.25] }] };
  });
  const removeWallStructuralBlock = (blockId: string) => {
    const current = environmentRef.current;
    const next = { ...current, wall: { ...current.wall, structuralBlocks: (current.wall.structuralBlocks ?? []).filter(piece => piece.id !== blockId) } };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedWallBlockId(null);
  };
  const moveWallBlockToMapPoint = (blockId: string, clientX: number) => {
    const svg = mapSvgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = svg.createSVGPoint(); point.x = clientX; point.y = 0;
    const local = point.matrixTransform(matrix.inverse());
    const current = environmentRef.current;
    const block = (current.wall.structuralBlocks ?? []).find(item => item.id === blockId);
    if (!block) return;
    const halfWidth = Math.max(0, current.room.halfWidth - block.size[0] / 2);
    const worldX = ((local.x - map.x) / map.width) * current.room.halfWidth * 2 - current.room.halfWidth;
    const position: [number, number, number] = [
      Math.max(-halfWidth, Math.min(halfWidth, worldX)), block.position[1], block.position[2],
    ];
    updateWallStructuralBlock(blockId, item => ({ ...item, position }));
  };
  const nudgeWallBlock = (blockId: string, direction: -1 | 1, coarse = false) => {
    const current = environmentRef.current;
    const block = (current.wall.structuralBlocks ?? []).find(item => item.id === blockId);
    if (!block) return;
    const halfWidth = Math.max(0, current.room.halfWidth - block.size[0] / 2);
    const step = coarse ? 0.5 : 0.1;
    const position: [number, number, number] = [
      Math.max(-halfWidth, Math.min(halfWidth, block.position[0] + direction * step)),
      block.position[1], block.position[2],
    ];
    updateWallStructuralBlock(blockId, item => ({ ...item, position }));
  };
  const resizeNavigationObstacle = (obstacleId: string, axis: 0 | 1, direction: -1 | 1) => {
    const current = environmentRef.current;
    const next = { ...current, navigationObstacles: current.navigationObstacles.map((obstacle) => {
      if (obstacle.id !== obstacleId) return obstacle;
      const size = [...obstacle.size] as [number, number];
      size[axis] = Math.round(Math.max(0.25, Math.min(axis === 0 ? current.room.halfWidth * 2 : current.room.front - current.room.back, size[axis] + direction * 0.25)) * 100) / 100;
      const position = { ...obstacle.position };
      if (axis === 0) position.x = Math.max(-current.room.halfWidth + size[0] / 2, Math.min(current.room.halfWidth - size[0] / 2, position.x));
      else position.z = Math.max(current.room.back + size[1] / 2, Math.min(current.room.front - size[1] / 2, position.z));
      return { ...obstacle, position, size };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const addWorkstation = () => {
    const current = environmentRef.current;
    const template = current.desks[0];
    if (!template) return;
    const stepX = Math.max(0.45, template.footprint.size[0] * 0.55);
    const stepZ = Math.max(0.45, template.footprint.size[1] * 0.7);
    let position: { x: number; z: number } | undefined;
    for (let z = current.room.back + 0.5; z <= current.room.front - 0.25 && !position; z += stepZ) {
      for (let x = -current.room.halfWidth + 0.5; x <= current.room.halfWidth - 0.5; x += stepX) {
        const candidate = { ...template, position: { x, z } };
        const bounds = workstationFootprintBounds(candidate);
        const inside = bounds.minX >= -current.room.halfWidth && bounds.maxX <= current.room.halfWidth &&
          bounds.minZ >= current.room.back && bounds.maxZ <= current.room.front;
        const overlaps = inside && current.desks.some((desk) => {
          const occupied = workstationFootprintBounds(desk);
          return bounds.minX < occupied.maxX && bounds.maxX > occupied.minX &&
            bounds.minZ < occupied.maxZ && bounds.maxZ > occupied.minZ;
        });
        if (inside && !overlaps) { position = { x, z }; break; }
      }
    }
    if (!position) {
      setWorkstationIssue("There isn’t enough clear floor space for another workstation. Widen the room or move an existing item first.");
      return;
    }
    setWorkstationIssue(null);
    const deskPrefix = `${current.id.replace(/[^a-z0-9-]/gi, "-")}-desk-`;
    let deskNumber = 1;
    while (current.desks.some((desk) => desk.id === `${deskPrefix}${String(deskNumber).padStart(2, "0")}`)) deskNumber++;
    const id = `${deskPrefix}${String(deskNumber).padStart(2, "0")}`;
    const slot = Math.max(-1, ...current.desks.map((desk) => desk.slot)) + 1;
    if (slot > MAX_WORKSTATION_SLOT) {
      setWorkstationIssue("This room has reached the maximum number of stable desk positions.");
      return;
    }
    const next = { ...current, desks: [...current.desks, { ...template, id, slot, position }] };
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId(id);
    setSelectedPlantId(null);
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
  };
  const removeWorkstation = (deskId: string) => {
    const current = environmentRef.current;
    if (current.desks.length <= 1) {
      setWorkstationIssue("A room needs at least one workstation.");
      return;
    }
    const removedIndex = current.desks.findIndex((desk) => desk.id === deskId);
    if (removedIndex < 0) return;
    const clearDeskInteraction = (placement: EnvironmentSpritePlacement): EnvironmentSpritePlacement =>
      placement.interaction && placement.interaction.affordance !== "inspect" && placement.interaction.deskId === deskId
        ? { ...placement, interaction: undefined }
        : placement;
    // Keep the remaining authored slot IDs intact. Saved agent desk indices
    // refer to these logical seats, so compacting the array here would silently
    // move agents to a different workstation after a layout edit.
    const desks = current.desks.filter((desk) => desk.id !== deskId);
    const next = {
      ...current,
      desks,
      defaultDeskCount: Math.min(current.defaultDeskCount, desks.length),
      spritePlacements: current.spritePlacements.map(clearDeskInteraction),
      gameScene: { ...current.gameScene, spritePlacements: current.gameScene.spritePlacements.map(clearDeskInteraction) },
    };
    setWorkstationIssue(null);
    setRoom(next);
    setPreviewEnvironment(next);
    setSelectedDeskId(desks[Math.min(removedIndex, desks.length - 1)]?.id ?? "");
    setSelectedPlantId(null);
    setSelectedLampId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
  };
  const changeDeskWorkstation = (deskId: string, workstationId: string) => {
    const current = environmentRef.current;
    if (workstationId !== current.workstation.id && !current.workstations?.some((recipe) => recipe.id === workstationId)) return;
    const next = { ...current, desks: current.desks.map((desk) => desk.id === deskId ? { ...desk, workstationId } : desk) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const createWorkstationStyle = (deskId: string) => {
    const current = environmentRef.current;
    const sourceDesk = current.desks.find((desk) => desk.id === deskId);
    if (!sourceDesk) return;
    const sourceRecipe = [current.workstation, ...(current.workstations ?? [])]
      .find((recipe) => recipe.id === sourceDesk.workstationId) ?? current.workstation;
    const ids = new Set([current.workstation, ...(current.workstations ?? [])].map((recipe) => recipe.id));
    let suffix = 2;
    let id = `${sourceRecipe.id}.variant-${suffix}`;
    while (ids.has(id)) id = `${sourceRecipe.id}.variant-${++suffix}`;
    const recipe = { ...sourceRecipe, id, name: `${workstationName(sourceRecipe)} variation ${suffix}`,
      objects: sourceRecipe.objects.map((object) => ({ ...object })) };
    const next = { ...current, workstations: [...(current.workstations ?? []), recipe],
      desks: current.desks.map((desk) => desk.id === deskId ? { ...desk, workstationId: id } : desk) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationArtwork = (workstationId: string, objectId: "desk" | "chair" | "computer", assetId: string) => {
    const current = environmentRef.current;
    if (!PIXEL_ASSET_REGISTRY.some((asset) => asset.id === assetId)) return;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]) => recipe.id !== workstationId ? recipe : {
      ...recipe,
      objects: recipe.objects.map((object) => object.id !== objectId ? object : {
        ...object,
        assetId,
        variant: undefined,
        ...(objectId === "computer" && assetId !== "monitor-live" ? { screen: undefined, replacementSprite: undefined } : {}),
      }),
    };
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationIdleScreen = (workstationId: string, selection: string) => {
    const current = environmentRef.current;
    const screenAsset: WorkstationIdleContent | undefined = selection.startsWith("catalog:")
      ? { assetId: selection.slice("catalog:".length), source: "catalog" as const }
      : selection === "brand-mark" || selection === "off" ? selection : undefined;
    if (!screenAsset || screenAsset !== "brand-mark" && screenAsset !== "off" &&
        !ENVIRONMENT_ASSET_REGISTRY.some((asset) => asset.id === selection)) return;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]) => recipe.id !== workstationId ? recipe : {
      ...recipe,
      objects: recipe.objects.map((object) => object.id !== "computer" ? object : {
        ...object,
        screen: { ...(object.screen ?? DEFAULT_LIVE_MONITOR_SCREEN), idleContent: screenAsset },
      }),
    };
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const renameWorkstationStyle = (workstationId: string, name: string) => {
    const current = environmentRef.current;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]) => recipe.id === workstationId
      ? { ...recipe, name }
      : recipe;
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationObjectNumber = (workstationId: string, objectId: "desk" | "chair" | "computer",
    property: "offset" | "size", index: number, value: number) => {
    if (!Number.isFinite(value)) return;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]) => recipe.id !== workstationId ? recipe : {
      ...recipe,
      objects: recipe.objects.map((object) => {
        if (object.id !== objectId) return object;
        if (property === "offset") {
          const offset = [...object.offset] as [number, number, number];
          offset[index] = value;
          return { ...object, offset };
        }
        const size = [...object.size] as [number, number];
        size[index] = Math.max(0.05, value);
        return { ...object, size };
      }),
    };
    const current = environmentRef.current;
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationPresentationNumber = (workstationId: string,
    cue: "activityHalo" | "screenGlow" | "statusLight" | "notice",
    property: "offset" | "size" | "liveSize" | "distance" | "decay", index: number, value: number) => {
    if (!Number.isFinite(value)) return;
    const current = environmentRef.current;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]): WorldEnvironmentDefinition["workstation"] => {
      if (recipe.id !== workstationId) return recipe;
      const presentation = recipe.presentation ?? DEFAULT_WORKSTATION_PRESENTATION;
      let nextPresentation: WorkstationPresentationDefinition = presentation;
      if (cue === "screenGlow" && property === "offset") {
        if (index < 0 || index > 2) return recipe;
        const offset = [...presentation.screenGlow.offset] as [number, number, number];
        offset[index] = Math.max(-8, Math.min(8, value));
        nextPresentation = { ...presentation, screenGlow: { ...presentation.screenGlow, offset } };
      } else if (cue === "screenGlow" && (property === "distance" || property === "decay")) {
        nextPresentation = { ...presentation, screenGlow: { ...presentation.screenGlow,
          [property]: Math.min(property === "distance" ? 20 : 8, Math.max(0.1, value)) } };
      } else if (cue === "notice" && property === "liveSize") {
        const liveSize = [...(presentation.notice.liveSize ?? [0.7, 0.7])] as [number, number];
        if (index < 0 || index > 1) return recipe;
        liveSize[index] = Math.min(8, Math.max(0.05, value));
        nextPresentation = { ...presentation, notice: { ...presentation.notice, liveSize } };
      } else if (cue === "activityHalo" || cue === "statusLight" || cue === "notice") {
        if (property !== "offset" && property !== "size" || index < 0 || index > (property === "offset" ? 2 : 1)) return recipe;
        const target = presentation[cue];
        const key = property;
        const values = [...target[key]] as number[];
        values[index] = property === "offset" ? Math.max(-8, Math.min(8, value)) : Math.max(0.05, Math.min(8, value));
        if (cue === "activityHalo") {
          nextPresentation = { ...presentation, activityHalo: property === "offset"
            ? { ...presentation.activityHalo, offset: values as [number, number, number] }
            : { ...presentation.activityHalo, size: values as [number, number] } };
        } else if (cue === "statusLight") {
          nextPresentation = { ...presentation, statusLight: property === "offset"
            ? { ...presentation.statusLight, offset: values as [number, number, number] }
            : { ...presentation.statusLight, size: values as [number, number] } };
        } else {
          nextPresentation = { ...presentation, notice: property === "offset"
            ? { ...presentation.notice, offset: values as [number, number, number] }
            : { ...presentation.notice, size: values as [number, number] } };
        }
      } else return recipe;
      return { ...recipe, presentation: nextPresentation };
    };
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const resetWorkstationPresentation = (workstationId: string) => {
    const current = environmentRef.current;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]): WorldEnvironmentDefinition["workstation"] =>
      recipe.id === workstationId ? { ...recipe, presentation: DEFAULT_WORKSTATION_PRESENTATION,
        activityPalette: DEFAULT_WORKSTATION_ACTIVITY_PALETTE,
        activityKeywords: { checks: [...DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.checks],
          terminal: [...DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.terminal],
          editing: [...DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.editing],
          research: [...DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.research],
          delegating: [...DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS.delegating] } } : recipe;
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setWorkstationKeywordDrafts(drafts => Object.fromEntries(Object.entries(drafts)
      .filter(([key]) => !key.startsWith(`${workstationId}:`))));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationActivityColor = (workstationId: string, group: "activity" | "recovery",
    activity: LiveNoticeActivity | WorkstationRecoveryCue, value: string) => {
    const color = Number.parseInt(value.slice(1), 16);
    if (!Number.isFinite(color)) return;
    const current = environmentRef.current;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]): WorldEnvironmentDefinition["workstation"] => {
      if (recipe.id !== workstationId) return recipe;
      const palette = recipe.activityPalette ?? DEFAULT_WORKSTATION_ACTIVITY_PALETTE;
      return { ...recipe, activityPalette: { ...palette, [group]: { ...palette[group], [activity]: color } } };
    };
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const updateWorkstationActivityKeywords = (workstationId: string, activity: "checks" | "terminal" | "editing" | "research" | "delegating", raw: string) => {
    const words = [...new Set(raw.split(/[\n,]/).map(word => word.trim().toLowerCase()).filter(Boolean))]
      .slice(0, 20).map(word => word.slice(0, 40));
    const current = environmentRef.current;
    const update = (recipe: WorldEnvironmentDefinition["workstation"]): WorldEnvironmentDefinition["workstation"] => {
      if (recipe.id !== workstationId) return recipe;
      const keywords = recipe.activityKeywords ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS;
      return { ...recipe, activityKeywords: { ...keywords, [activity]: words } };
    };
    const next = { ...current, workstation: update(current.workstation),
      ...(current.workstations ? { workstations: current.workstations.map(update) } : {}) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const downloadDraft = () => {
    const draft = { ...environment, id: `${environment.id}.draft-${Date.now()}`, name: `${environment.name} draft` };
    const url = URL.createObjectURL(new Blob([JSON.stringify(environmentPackSource(draft), null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${draft.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const addEnvironmentPack = async () => {
    if (savingEnvironmentPack || validationIssue) return;
    setSavingEnvironmentPack(true);
    setEnvironmentPackNotice(null);
    try {
      const pack = environmentPackSource({ ...environmentRef.current, id: `happymachines.custom-${crypto.randomUUID()}` });
      const response = await fetch("/api/environment-packs", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ environment: pack }),
      });
      const result = await response.json() as { error?: string; environment?: WorldEnvironmentDefinition; fileName?: string };
      if (!response.ok || !result.environment) throw new Error(result.error ?? "The environment pack could not be saved.");
      const catalog = await refreshWorldEnvironmentCatalog();
      setBuiltInEnvironments(catalog.environments);
      setEnvironmentPackIssues(catalog.issues);
      clearRoomHistory();
      importedEnvironmentRef.current = null;
      setImportedFileName(result.fileName ?? `${pack.id}.json`);
      setRoom(result.environment);
      setPreviewEnvironment(result.environment);
      setEnvironmentPackNotice(`${result.environment.name} is now a reusable environment pack.`);
    } catch (error) {
      setEnvironmentPackNotice(error instanceof Error ? error.message : "The environment pack could not be saved.");
    } finally {
      setSavingEnvironmentPack(false);
    }
  };
  const openRoomDraft = (draft: WorldEnvironmentDefinition) => {
    clearRoomHistory();
    const nextCustom = [...customEnvironments, draft].slice(-24);
    setCustomEnvironments(nextCustom);
    saveCustomEnvironmentIndex(nextCustom);
    try { window.localStorage.setItem(`${customEnvironmentDraftKey(draft.id)}.base`, JSON.stringify(draft)); } catch { /* Storage may be unavailable. */ }
    importedEnvironmentRef.current = null;
    setImportedFileName(null);
    setRoom(draft);
    setPreviewEnvironment(draft);
    setLayoutEditing(false);
    setDraggingDeskId(null);
    setDraggingPlantId(null);
    setDraggingLampId(null);
    setDraggingRoomLightId(null);
    setDraggingSpriteId(null);
    setDraggingCharacterId(null);
    setSelectedDeskId(draft.desks[0]?.id ?? "");
    setSelectedLampId(null);
    setSelectedRoomLightId(null);
    setSelectedPlantId(null);
    setSelectedSpriteId(null);
    setSelectedCharacterId(null);
  };
  const createRoomDraft = () => {
    const source = environmentRef.current;
    openRoomDraft({ ...source, id: `happymachines.custom-${crypto.randomUUID()}`, name: `${source.name} · new room` });
  };
  const createBlankRoomDraft = () => {
    openRoomDraft(createBlankEnvironmentDefinition(`happymachines.custom-${crypto.randomUUID()}`, "Blank room"));
  };
  const importRoomPack = async (file?: File) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const source = loadEnvironmentDefinition(parsed);
      // Imported files may use a built-in ID or a downloadable draft ID. Give
      // each browser-local import its own stable app ID so it cannot shadow a
      // checked-in pack and the live office can resolve it from the room index.
      const imported = { ...source, id: `happymachines.custom-${crypto.randomUUID()}` };
      validateEnvironmentDefinition(imported);
      validateEnvironmentAssetReferences(imported, ENVIRONMENT_ASSET_REGISTRY);
      clearRoomHistory();
      const nextCustom = [...customEnvironments, imported].slice(-24);
      setCustomEnvironments(nextCustom);
      saveCustomEnvironmentIndex(nextCustom);
      try { window.localStorage.setItem(`${customEnvironmentDraftKey(imported.id)}.base`, JSON.stringify(imported)); } catch { /* Storage may be unavailable. */ }
      importedEnvironmentRef.current = imported;
      setRoom(imported);
      setPreviewEnvironment(imported);
      setLayoutEditing(false);
      setDraggingDeskId(null);
      setDraggingPlantId(null);
      setDraggingLampId(null);
      setDraggingRoomLightId(null);
      setDraggingSpriteId(null);
      setDraggingCharacterId(null);
      setDraggingObstacleId(null);
      setSelectedLampId(null);
      setSelectedRoomLightId(null);
      setSelectedPlantId(null);
      setSelectedSpriteId(null);
      setSelectedCharacterId(null);
      setSelectedObstacleId(null);
      setSelectedDeskId(imported.desks[0]?.id ?? "");
      setImportedFileName(file.name);
      setImportIssue(null);
    } catch (error) {
      setImportIssue(error instanceof Error ? error.message : "This room file could not be imported.");
    } finally {
      if (roomFileInput.current) roomFileInput.current.value = "";
    }
  };
  const nudgeDesk = (deskId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const next = { ...current, desks: current.desks.map((desk) => desk.id === deskId
      ? { ...desk, position: { ...desk.position, ...clampDeskPosition(desk, current.room,
        { x: desk.position.x + xDelta, z: desk.position.z + zDelta }) } }
      : desk) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgePlant = (plantId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const next = { ...current, plants: current.plants.map((plant) => plant.id === plantId
      ? { ...plant, position: clampPlantPosition(plant, current.room,
        { x: plant.position.x + xDelta, z: plant.position.z + zDelta }) }
      : plant) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeLamp = (lampId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const next = { ...current, floorLamps: current.floorLamps.map((lamp) => lamp.id === lampId
      ? { ...lamp, position: clampRoomPoint(current.room,
        { x: lamp.position.x + xDelta, z: lamp.position.z + zDelta }) }
      : lamp) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeRoomLight = (lightId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    if (!key.startsWith("Arrow")) return;
    const current = environmentRef.current;
    const xDelta = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
    const zDelta = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
    const next = { ...current, localLights: current.localLights.map(light => {
      if (light.id !== lightId) return light;
      const position = clampRoomPoint(current.room, { x: light.position[0] + xDelta, z: light.position[2] + zDelta });
      return { ...light, position: [position.x, light.position[1], position.z] as [number, number, number] };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeSprite = (spriteId: string, key: string, coarse = false, scope = selectedSpriteScope) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const currentRoom = scope === "shared" ? current.room : current.gameScene.room;
    const next = updateSpritePlacementsForScope(current, scope, placements => placements.map((sprite) => {
      if (sprite.id !== spriteId) return sprite;
      const position = clampSpritePosition(sprite, currentRoom,
        { x: sprite.position[0] + xDelta, z: sprite.position[2] + zDelta });
      return { ...sprite, position: [position.x, sprite.position[1], position.z] as [number, number, number] };
    }));
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeCharacter = (characterId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const next = { ...current, characterPlacements: current.characterPlacements.map((character) => {
      if (character.id !== characterId) return character;
      const position = clampRoomPoint(current.room,
        { x: character.position[0] + xDelta, z: character.position[2] + zDelta });
      return { ...character, position: [position.x, character.position[1], position.z] as [number, number, number] };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeNavigationObstacle = (obstacleId: string, key: string, coarse = false) => {
    if (!layoutEditing) return;
    const step = coarse ? 1 : 0.25;
    const delta = key.startsWith("Arrow") ? step : 0;
    if (!delta) return;
    const xDelta = key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0;
    const zDelta = key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0;
    const current = environmentRef.current;
    const next = { ...current, navigationObstacles: current.navigationObstacles.map((obstacle) => {
      if (obstacle.id !== obstacleId) return obstacle;
      const [width, depth] = obstacle.size;
      return { ...obstacle, position: {
        x: Math.max(-current.room.halfWidth + width / 2, Math.min(current.room.halfWidth - width / 2, obstacle.position.x + xDelta)),
        z: Math.max(current.room.back + depth / 2, Math.min(current.room.front - depth / 2, obstacle.position.z + zDelta)),
      } };
    }) };
    setRoom(next);
    setPreviewEnvironment(next);
  };
  const nudgeGeometryFixture = (geometryId: string, key: string, coarse = false, scope = selectedGeometryScope) => {
    if (!layoutEditing || !key.startsWith("Arrow")) return;
    const step = coarse ? 1 : 0.25;
    const xDelta = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
    const zDelta = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
    const current = environmentRef.current;
    const room = geometryRoomForScope(current, scope);
    const next = updateGeometryPlacementsForScope(current, scope, placements => placements.map(item => {
      if (item.id !== geometryId) return item;
      const bounds = geometryPlacementBounds(item);
      const minX = bounds.minX - item.position[0];
      const maxX = bounds.maxX - item.position[0];
      const minZ = bounds.minZ - item.position[2];
      const maxZ = bounds.maxZ - item.position[2];
      const position: [number, number, number] = [
        Math.max(-room.halfWidth - minX, Math.min(room.halfWidth - maxX, item.position[0] + xDelta)),
        item.position[1],
        Math.max(room.back - minZ, Math.min(room.front - maxZ, item.position[2] + zDelta)),
      ];
      return { ...item, position };
    }));
    setRoom(next); setPreviewEnvironment(next);
  };

  return <section className="hm-environment-overview" aria-label="Environment content overview">
    <header className="hm-environment-heading">
      <div><span className="hm-eyebrow">AUTHORED WORLD CONTENT</span><label className="hm-environment-name">Room name<Input value={environment.name} onChange={(event) => {
        const next = { ...environmentRef.current, name: event.currentTarget.value };
        setRoom(next);
        setPreviewEnvironment(next);
      }} /></label><p>Adjust workstation positions, check the room rules, and download a draft room pack.</p></div>
      <Badge variant={validationIssue ? "destructive" : "secondary"}>{validationIssue ? "Needs attention" : "Content valid"}</Badge>
    </header>
    <div className="hm-environment-choices" role="tablist" aria-label="Environment preview">
      {[
        ...builtInEnvironments.map((definition) => ({
          definition,
          label: definition.id === LIVE_OFFICE_ENVIRONMENT.id ? "Live office" : definition.name,
        })),
        ...customEnvironments.map((definition) => ({ definition, label: readEnvironmentDraft(definition).name })),
        { definition: WORKSTATION_ROTATION_FIXTURE, label: "Rotation fixture" },
      ].map(({ definition, label }) => <AppButton key={definition.id} role="tab" aria-selected={environment.id === definition.id} className={environment.id === definition.id ? "is-active" : ""} onClick={() => chooseEnvironment(definition)}>{environment.id === definition.id ? environment.name : label}</AppButton>)}
      <AppButton size="sm" variant="outline" onClick={createRoomDraft}><Plus aria-hidden="true" /> New room</AppButton>
      <AppButton size="sm" variant="outline" onClick={createBlankRoomDraft}><Plus aria-hidden="true" /> Blank room</AppButton>
    </div>
    {validationIssue ? <Alert variant="destructive"><AlertTitle>Room content needs a fix</AlertTitle><AlertDescription>
      {validationIssue.path ? <><code>{validationIssue.path}</code> · </> : null}{validationIssue.message}
      {validationTarget ? <AppButton size="sm" variant="outline" className="mt-2" onClick={locateValidationTarget}><LocateFixed aria-hidden="true" /> Locate {validationTarget.kind}</AppButton> : null}
    </AlertDescription></Alert> : null}
    {environmentPackIssues.map((issue) => <Alert key={issue.fileName} variant="destructive">
      <AlertTitle>{issue.fileName} needs a fix</AlertTitle>
      <AlertDescription>{issue.path ? <><code>{issue.path}</code> · </> : null}{issue.message}</AlertDescription>
    </Alert>)}
    <div className="hm-environment-layout">
      <div className="hm-environment-map-wrap">
        <div className="hm-environment-map-heading"><strong>Room plan</strong><div className="hm-environment-actions">
          <span>{layoutEditing ? "Drag a room item to move it · arrow keys nudge" : "Select a room item to inspect"}</span>
          <input ref={draftImageInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => void importDraftImage(event.currentTarget.files?.[0])} />
          <input ref={draftImageBundleInput} type="file" accept="application/json,.json" hidden onChange={event => void importDraftImage(event.currentTarget.files?.[0], true)} />
          <AppButton size="sm" variant="outline" onClick={() => draftImageInput.current?.click()}><Upload aria-hidden="true" /> Import draft image</AppButton>
          {draftImage ? <><AppButton size="sm" variant="outline" onClick={exportDraftImage}>Export draft image</AppButton><AppButton size="sm" variant="outline" onClick={() => draftImageBundleInput.current?.click()}>Reimport bundle</AppButton><AppButton size="sm" variant="outline" onClick={() => setDraftImage(null)}>Remove draft</AppButton></> : null}
          <AppButton size="sm" variant={layoutEditing ? "default" : "outline"} onClick={() => { setLayoutEditing(!layoutEditing); setDraggingDeskId(null); setDraggingPlantId(null); setDraggingRugId(null); setDraggingWallPosterId(null); setDraggingLampId(null); setDraggingRoomLightId(null); setDraggingSpriteId(null); setDraggingCharacterId(null); setDraggingObstacleId(null); setDraggingGeometryId(null); }}>{layoutEditing ? "Done editing" : "Edit layout"}</AppButton>
        </div></div>
        {draftImageIssue ? <Alert variant="destructive"><AlertTitle>Draft image unavailable</AlertTitle><AlertDescription>{draftImageIssue}</AlertDescription></Alert> : null}
        {draftImage ? <p role="status">Review-only image · {draftImage.name} · {draftImage.width} × {draftImage.height}px · drag the preview to place it. This marker is local to the workbench and is excluded from room exports and production content.</p> : null}
        {draftImage ? <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3" aria-label="Stage imported art for review">
          <label className="grid min-w-48 gap-1 text-sm">Asset ID<Input value={draftCandidateId} onChange={event => setDraftCandidateId(event.currentTarget.value)} /></label>
          <label className="grid min-w-32 gap-1 text-sm">Category<Input value={draftCandidateCategory} onChange={event => setDraftCandidateCategory(event.currentTarget.value)} /></label>
          <AppButton size="sm" variant="outline" onClick={() => void exportSpriteCandidate()}><Download aria-hidden="true" /> Export review bundle</AppButton>
          <AppButton size="sm" variant="outline" onClick={() => void copyCandidateCommand()}><Copy aria-hidden="true" /> {candidateCommandCopied ? "Copied" : "Copy import command"}</AppButton>
          <p className="basis-full text-sm text-muted-foreground">Saves a PNG candidate for the repository’s review queue. Run the copied command in the repository, replacing the path placeholder with the downloaded file’s path. It stays out of the scene until review and explicit approval.</p>
        </div> : null}
        <svg ref={mapSvgRef} className={`hm-environment-map ${layoutEditing ? "is-editing" : ""}`} viewBox="0 0 700 560" role="group" aria-label={`${environment.name} top-down room plan`} onPointerMove={(event) => {
          if (draggingDeskId) moveDeskToMapPoint(draggingDeskId, event.clientX, event.clientY);
          else if (draggingDraftImage) moveDraftImageToMapPoint(event.clientX, event.clientY);
          else if (draggingCoffee) moveCoffeeToMapPoint(event.clientX, event.clientY);
          else if (draggingGameCore) moveGameCoreToMapPoint(event.clientX, event.clientY);
          else if (draggingGameTitleSign) moveGameTitleSignToMapPoint(event.clientX);
          else if (draggingWallPosterId) moveWallPosterToMapPoint(draggingWallPosterId, event.clientX);
          else if (draggingPlantId) movePlantToMapPoint(draggingPlantId, event.clientX, event.clientY);
          else if (draggingRugId) moveRugToMapPoint(draggingRugId, event.clientX, event.clientY);
          else if (draggingLampId) moveLampToMapPoint(draggingLampId, event.clientX, event.clientY);
          else if (draggingRoomLightId) moveRoomLightToMapPoint(draggingRoomLightId, event.clientX, event.clientY);
          else if (draggingSpriteId) moveSpriteToMapPoint(draggingSpriteId, event.clientX, event.clientY);
          else if (draggingCharacterId) moveCharacterToMapPoint(draggingCharacterId, event.clientX, event.clientY);
          else if (draggingObstacleId) moveObstacleToMapPoint(draggingObstacleId, event.clientX, event.clientY);
          else if (draggingGeometryId) moveGeometryToMapPoint(draggingGeometryId, event.clientX, event.clientY);
          else if (draggingWallBlockId) moveWallBlockToMapPoint(draggingWallBlockId, event.clientX);
        }} onPointerUp={() => {
          if (draggingDeskId || draggingCoffee || draggingGameCore || draggingGameTitleSign || draggingWallPosterId || draggingPlantId || draggingRugId || draggingLampId || draggingRoomLightId || draggingSpriteId || draggingCharacterId || draggingObstacleId || draggingGeometryId || draggingWallBlockId) setPreviewEnvironment(environmentRef.current);
          setDraggingDraftImage(false);
          setDraggingDeskId(null);
          setDraggingCoffee(false);
          setDraggingGameCore(false);
          setDraggingGameTitleSign(false);
          setDraggingWallPosterId(null);
          setDraggingPlantId(null);
          setDraggingRugId(null);
          setDraggingLampId(null);
          setDraggingRoomLightId(null);
          setDraggingSpriteId(null);
          setDraggingCharacterId(null);
          setDraggingObstacleId(null);
          setDraggingGeometryId(null);
          setDraggingWallBlockId(null);
        }} onPointerCancel={() => {
          if (draggingDeskId || draggingCoffee || draggingGameCore || draggingGameTitleSign || draggingWallPosterId || draggingPlantId || draggingRugId || draggingLampId || draggingRoomLightId || draggingSpriteId || draggingCharacterId || draggingObstacleId || draggingGeometryId || draggingWallBlockId) setPreviewEnvironment(environmentRef.current);
          setDraggingDraftImage(false);
          setDraggingDeskId(null);
          setDraggingCoffee(false);
          setDraggingGameCore(false);
          setDraggingGameTitleSign(false);
          setDraggingWallPosterId(null);
          setDraggingPlantId(null);
          setDraggingRugId(null);
          setDraggingLampId(null);
          setDraggingRoomLightId(null);
          setDraggingSpriteId(null);
          setDraggingCharacterId(null);
          setDraggingObstacleId(null);
          setDraggingGeometryId(null);
          setDraggingWallBlockId(null);
        }}>
          <rect x={map.x} y={map.y} width={map.width} height={map.height} rx="12" className="hm-room-floor" />
          {draftImage ? <image href={draftImage.dataUrl} x={x(draftImage.x) - 27} y={y(draftImage.z) - 27} width="54" height="54" preserveAspectRatio="xMidYMid meet" role="img" aria-label={`Review-only draft image ${draftImage.name}; draggable`} style={{ cursor: "grab", outline: "2px dashed #8b5cf6" }} onPointerDown={event => { event.preventDefault(); event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId); setDraggingDraftImage(true); moveDraftImageToMapPoint(event.clientX, event.clientY); }} /> : null}
          <path d={`M ${map.x} ${map.y + 8} H ${map.x + map.width}`} className="hm-room-back-wall" />
          <text x={map.x + 14} y={map.y + 25} className="hm-room-label">BACK WALL</text>
          {environment.wall.posters.map(poster => {
            const width = Math.max(12, gameX(poster.position[0] + poster.size[0] / 2) - gameX(poster.position[0] - poster.size[0] / 2));
            const selected = selectedWallPosterId === poster.id;
            return <g key={`poster:${poster.id}`} className={`hm-room-wall-poster ${selected ? "is-selected" : ""} ${draggingWallPosterId === poster.id ? "is-dragging" : ""}`}
              role="button" tabIndex={0} aria-pressed={selected} aria-label={`${poster.id}, wall poster${layoutEditing ? ", draggable along wall" : ""}`}
              onPointerDown={event => {
                setSelectedWallPosterId(poster.id); setSelectedWallBlockId(null);
                if (!layoutEditing || event.button !== 0) return;
                event.preventDefault(); event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                setDraggingWallPosterId(poster.id); moveWallPosterToMapPoint(poster.id, event.clientX);
              }}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedWallPosterId(poster.id); }
                if (layoutEditing && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                  event.preventDefault();
                  const step = event.shiftKey ? 1 : 0.25;
                  const current = environmentRef.current;
                  const item = current.wall.posters.find(candidate => candidate.id === poster.id);
                  if (item) {
                    const delta = event.key === "ArrowLeft" ? -step : step;
                    const xPosition = Math.max(-current.room.halfWidth + item.size[0] / 2, Math.min(current.room.halfWidth - item.size[0] / 2, item.position[0] + delta));
                    const next = { ...current, wall: { ...current.wall, posters: current.wall.posters.map(candidate => candidate.id === poster.id ? { ...candidate, position: [xPosition, candidate.position[1], candidate.position[2]] as const } : candidate) } };
                    setRoom(next); setPreviewEnvironment(next);
                  }
                }
              }}>
              <rect x={gameX(poster.position[0]) - width / 2} y={map.y + 40} width={width} height={Math.max(14, width * poster.size[1] / poster.size[0])} rx="3" className="hm-room-wall-poster-shape" />
            </g>;
          })}
          {environment.gameScene.titleSign ? <g className={`hm-room-geometry-target ${draggingGameTitleSign ? "is-dragging" : ""}`}
            role={layoutEditing ? "button" : "img"} tabIndex={layoutEditing ? 0 : undefined}
            aria-label={`Classic scene title sign${layoutEditing ? ", draggable along back wall" : ""}`}
            onPointerDown={event => {
              if (!layoutEditing || event.button !== 0) return;
              event.preventDefault(); event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
              setDraggingGameTitleSign(true); moveGameTitleSignToMapPoint(event.clientX);
            }}
            onKeyDown={event => {
              if (!layoutEditing || !event.key.startsWith("Arrow")) return;
              event.preventDefault();
              const sign = environmentRef.current.gameScene.titleSign;
              if (!sign) return;
              const step = event.shiftKey ? 1 : 0.25;
              const delta = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
              const halfWidth = sign.size[0] / 2;
              updateGameTitleSign({ position: [Math.max(-gameRoom.halfWidth + halfWidth,
                Math.min(gameRoom.halfWidth - halfWidth, sign.position[0] + delta)), sign.position[1], sign.position[2]] });
            }}>
            <rect x={gameX(environment.gameScene.titleSign.position[0] - environment.gameScene.titleSign.size[0] / 2)}
              y={map.y + 22} width={gameX(environment.gameScene.titleSign.position[0] + environment.gameScene.titleSign.size[0] / 2) - gameX(environment.gameScene.titleSign.position[0] - environment.gameScene.titleSign.size[0] / 2)}
              height="12" rx="3" className="hm-room-geometry" />
            <text x={gameX(environment.gameScene.titleSign.position[0])} y={map.y + 31} textAnchor="middle" className="hm-room-geometry-label">SIGN</text>
          </g> : null}
          {environment.loungeRugs.map((rug) => <rect key={rug.id} x={x(rug.position.x - rug.size[0] / 2)} y={y(rug.position.z - rug.size[1] / 2)} width={x(rug.position.x + rug.size[0] / 2) - x(rug.position.x - rug.size[0] / 2)} height={y(rug.position.z + rug.size[1] / 2) - y(rug.position.z - rug.size[1] / 2)} rx="8" className={`hm-room-rug ${draggingRugId === rug.id ? "is-dragging" : ""}`} role={layoutEditing ? "button" : "img"} tabIndex={layoutEditing ? 0 : undefined} aria-label={`${rug.id}${layoutEditing ? ", draggable lounge rug" : ""}`} onPointerDown={event => {
            if (!layoutEditing || event.button !== 0) return;
            event.preventDefault(); event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
            setDraggingRugId(rug.id); moveRugToMapPoint(rug.id, event.clientX, event.clientY);
          }} onKeyDown={event => {
            if (!layoutEditing || !event.key.startsWith("Arrow")) return;
            event.preventDefault();
            const current = environmentRef.current;
            const item = current.loungeRugs.find(entry => entry.id === rug.id);
            if (!item) return;
            const step = event.shiftKey ? 0.5 : 0.1;
            const position = {
              x: Math.max(-current.room.halfWidth + item.size[0] / 2, Math.min(current.room.halfWidth - item.size[0] / 2, item.position.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0))),
              z: Math.max(current.room.back + item.size[1] / 2, Math.min(current.room.front - item.size[1] / 2, item.position.z + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0))),
            };
            setRoom({ ...current, loungeRugs: current.loungeRugs.map(entry => entry.id === rug.id ? { ...entry, position } : entry) });
          }} />)}
          {environment.coffee ? <g className={`hm-room-coffee hm-room-coffee-target ${selectedCoffee ? "is-selected" : ""} ${draggingCoffee ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedCoffee} aria-label={`Coffee counter${layoutEditing ? ", draggable fixture" : ""}`} onPointerDown={(event) => {
            setSelectedCoffee(true); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null);
            if (layoutEditing && event.button === 0) { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setDraggingCoffee(true); moveCoffeeToMapPoint(event.clientX, event.clientY); }
          }} onClick={() => { setSelectedCoffee(true); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); }} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedCoffee(true); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); }
            if (layoutEditing && event.key.startsWith("Arrow")) {
              event.preventDefault();
              const current = environmentRef.current;
              if (current.coffee) {
                const room = current.room;
                const step = event.shiftKey ? 1 : 0.25;
                const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
                const dz = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
                const limits = coffeePositionLimits(current.coffee, room);
                const nextX = Math.max(limits.minX, Math.min(limits.maxX, current.coffee.position.x + dx));
                const nextZ = Math.max(limits.minZ, Math.min(limits.maxZ, current.coffee.position.z + dz));
                const moveX = nextX - current.coffee.position.x;
                const moveZ = nextZ - current.coffee.position.z;
                const next = { ...current, coffee: { ...current.coffee, position: { x: nextX, z: nextZ }, breakSpots: current.coffee.breakSpots.map((spot) => ({ x: spot.x + moveX, z: spot.z + moveZ })) } };
                setRoom(next);
                setPreviewEnvironment(next);
              }
            }
          }}>
            <rect x={x(environment.coffee.position.x - environment.coffee.counter.width / 2)} y={y(environment.coffee.position.z + 0.5)} width={x(environment.coffee.position.x + environment.coffee.counter.width / 2) - x(environment.coffee.position.x - environment.coffee.counter.width / 2)} height={Math.max(8, y(environment.coffee.position.z - 0.5) - y(environment.coffee.position.z + 0.5))} rx="5" className="hm-room-counter" />
            {environment.coffee.breakSpots.map((spot, index) => <circle key={`break-${index}`} cx={x(spot.x)} cy={y(spot.z)} r="3" className="hm-room-break-spot" />)}
          </g> : null}
          {environment.gameScene.core ? (() => {
            const core = environment.gameScene.core;
            const halfWidth = core.form.contactShadow.size[0] * (core.scale ?? 1) / 2;
            const halfDepth = core.form.contactShadow.size[1] * (core.scale ?? 1) / 2;
            const left = gameX(core.position.x - halfWidth);
            const right = gameX(core.position.x + halfWidth);
            const top = gameY(core.position.z - halfDepth);
            const bottom = gameY(core.position.z + halfDepth);
            return <g className={`hm-room-geometry-target ${selectedGameCore ? "is-selected" : ""} ${draggingGameCore ? "is-dragging" : ""}`}
              role="button" tabIndex={0} aria-pressed={selectedGameCore}
              aria-label={`Classic scene ${core.label}${layoutEditing ? ", draggable" : ""}`}
              onPointerDown={event => {
                selectGameCore();
                if (layoutEditing && event.button === 0) { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setDraggingGameCore(true); moveGameCoreToMapPoint(event.clientX, event.clientY); }
              }}
              onClick={selectGameCore}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectGameCore(); }
                if (layoutEditing && event.key.startsWith("Arrow")) {
                  event.preventDefault();
                  const current = environmentRef.current;
                  const activeCore = current.gameScene.core;
                  if (!activeCore) return;
                  const step = event.shiftKey ? 1 : 0.25;
                  const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
                  const dz = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
                  const room = current.gameScene.room;
                  const halfWidth = activeCore.form.contactShadow.size[0] * (activeCore.scale ?? 1) / 2;
                  const halfDepth = activeCore.form.contactShadow.size[1] * (activeCore.scale ?? 1) / 2;
                  const next = { ...current, gameScene: { ...current.gameScene, core: { ...activeCore, position: {
                    x: Math.max(-room.halfWidth + halfWidth, Math.min(room.halfWidth - halfWidth, activeCore.position.x + dx)),
                    z: Math.max(room.back + halfDepth, Math.min(room.front - halfDepth, activeCore.position.z + dz)),
                  } } } };
                  setRoom(next);
                  setPreviewEnvironment(next);
                }
              }}>
              <rect x={left} y={top} width={right - left} height={bottom - top} rx="6" className="hm-room-geometry" />
              <text x={(left + right) / 2} y={(top + bottom) / 2 + 3} textAnchor="middle" className="hm-room-geometry-label">CORE</text>
            </g>;
          })() : null}
          {(environment.lounge?.seatGroups ?? []).flatMap(group => group.seats).map((seat, index) => <rect key={`seat-${index}`} x={x(seat.x) - 5} y={y(seat.z) - 4} width="10" height="8" rx="2" className="hm-room-seat" />)}
          {environment.plants.map((plant) => <g key={plant.id} className={`hm-room-plant-target ${selectedPlantId === plant.id ? "is-selected" : ""} ${draggingPlantId === plant.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedPlantId === plant.id} aria-label={`${plant.id}${layoutEditing ? ", draggable plant" : ""}`} onPointerDown={(event) => {
            setSelectedPlantId(plant.id);
            setSelectedLampId(null);
            setSelectedDeskId("");
            setSelectedSpriteId(null);
            if (layoutEditing && event.button === 0) {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDraggingPlantId(plant.id);
              movePlantToMapPoint(plant.id, event.clientX, event.clientY);
            }
          }} onClick={() => { setSelectedPlantId(plant.id); setSelectedDeskId(""); setSelectedSpriteId(null); }} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedPlantId(plant.id); setSelectedLampId(null); setSelectedDeskId(""); setSelectedSpriteId(null); }
            if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedPlantId(plant.id); setSelectedLampId(null); setSelectedDeskId(""); setSelectedSpriteId(null); nudgePlant(plant.id, event.key, event.shiftKey); }
          }}>
            <circle cx={x(plant.position.x)} cy={y(plant.position.z)} r={Math.max(4, 6 * plant.size)} className="hm-room-plant" />
            <circle cx={x(plant.position.x)} cy={y(plant.position.z)} r={Math.max(7, 9 * plant.size)} className="hm-room-plant-focus" />
          </g>)}
          {allSpritePlacements.map(({ sprite, scope }) => <g key={`${scope}:${sprite.id}`} className={`hm-room-sprite-target ${selectedSpriteId === sprite.id && selectedSpriteScope === scope ? "is-selected" : ""} ${draggingSpriteId === sprite.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedSpriteId === sprite.id && selectedSpriteScope === scope} aria-label={`${sprite.assetId}${scope === "classic" ? ", classic scene only" : ""}${layoutEditing ? ", draggable prop" : ""}`} onPointerDown={(event) => {
            setSelectedSpriteId(sprite.id);
            setSelectedSpriteScope(scope);
            setSelectedPlantId(null);
            setSelectedLampId(null);
            setSelectedDeskId("");
            if (layoutEditing && event.button === 0) {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDraggingSpriteId(sprite.id);
              moveSpriteToMapPoint(sprite.id, event.clientX, event.clientY, scope);
            }
          }} onClick={() => { setSelectedSpriteId(sprite.id); setSelectedSpriteScope(scope); setSelectedPlantId(null); setSelectedLampId(null); setSelectedDeskId(""); }} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedSpriteId(sprite.id); setSelectedSpriteScope(scope); setSelectedPlantId(null); setSelectedLampId(null); setSelectedDeskId(""); }
            if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedSpriteId(sprite.id); setSelectedSpriteScope(scope); setSelectedPlantId(null); setSelectedLampId(null); setSelectedDeskId(""); nudgeSprite(sprite.id, event.key, event.shiftKey, scope); }
          }}>
            <circle cx={scope === "shared" ? x(sprite.position[0]) : gameX(sprite.position[0])} cy={scope === "shared" ? y(sprite.position[2]) : gameY(sprite.position[2])} r="5" className={`hm-room-sprite ${scope === "classic" ? "is-classic-only" : ""}`} />
            <circle cx={scope === "shared" ? x(sprite.position[0]) : gameX(sprite.position[0])} cy={scope === "shared" ? y(sprite.position[2]) : gameY(sprite.position[2])} r="9" className="hm-room-sprite-focus" />
          </g>)}
          {environment.characterPlacements.map((character) => <g key={character.id} className={`hm-room-character-target ${selectedCharacterId === character.id ? "is-selected" : ""} ${draggingCharacterId === character.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedCharacterId === character.id} aria-label={`${character.id}${layoutEditing ? ", draggable character" : ""}`} onPointerDown={(event) => {
            setSelectedCharacterId(character.id);
            setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null);
            if (layoutEditing && event.button === 0) {
              event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
              setDraggingCharacterId(character.id);
              moveCharacterToMapPoint(character.id, event.clientX, event.clientY);
            }
          }} onClick={() => { setSelectedCharacterId(character.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); }} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedCharacterId(character.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); }
            if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedCharacterId(character.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); nudgeCharacter(character.id, event.key, event.shiftKey); }
          }}>
            <circle cx={x(character.position[0])} cy={y(character.position[2])} r="6" className="hm-room-character" />
            <circle cx={x(character.position[0])} cy={y(character.position[2])} r="10" className="hm-room-character-focus" />
          </g>)}
          {environment.navigationObstacles.map((obstacle) => {
            const [width, depth] = obstacle.size;
            const left = x(obstacle.position.x - width / 2);
            const top = y(obstacle.position.z - depth / 2);
            const rectWidth = x(obstacle.position.x + width / 2) - left;
            const rectHeight = y(obstacle.position.z + depth / 2) - top;
            return <g key={obstacle.id} className={`hm-room-obstacle-target ${selectedObstacleId === obstacle.id ? "is-selected" : ""} ${draggingObstacleId === obstacle.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedObstacleId === obstacle.id} aria-label={`${obstacle.id}, walk blocker${layoutEditing ? ", draggable" : ""}`} onPointerDown={(event) => {
              setSelectedObstacleId(obstacle.id);
              setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null);
              if (layoutEditing && event.button === 0) {
                event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
                setDraggingObstacleId(obstacle.id);
                moveObstacleToMapPoint(obstacle.id, event.clientX, event.clientY);
              }
            }} onClick={() => { setSelectedObstacleId(obstacle.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); }} onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedObstacleId(obstacle.id); setSelectedDeskId(""); }
              if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedObstacleId(obstacle.id); nudgeNavigationObstacle(obstacle.id, event.key, event.shiftKey); }
            }}>
              <rect x={left} y={top} width={rectWidth} height={rectHeight} rx="4" className="hm-room-obstacle" />
              <text x={left + rectWidth / 2} y={top + rectHeight / 2 + 3} textAnchor="middle" className="hm-room-obstacle-label">WALK BLOCKER</text>
            </g>;
          })}
          {allGeometryPlacements.map(({ item, scope }) => {
            const mapX = scope === "live" ? x : gameX;
            const mapY = scope === "live" ? y : gameY;
            const minX = Math.min(...item.pieces.map(piece => piece.offset[0] - piece.size[0] / 2));
            const maxX = Math.max(...item.pieces.map(piece => piece.offset[0] + piece.size[0] / 2));
            const minZ = Math.min(...item.pieces.map(piece => piece.offset[2] - piece.size[2] / 2));
            const maxZ = Math.max(...item.pieces.map(piece => piece.offset[2] + piece.size[2] / 2));
            const centerX = mapX(item.position[0]), centerY = mapY(item.position[2]);
            const left = mapX(item.position[0] + minX), top = mapY(item.position[2] + minZ);
            const width = mapX(item.position[0] + maxX) - left, height = mapY(item.position[2] + maxZ) - top;
            const bounds = geometryPlacementBounds(item);
            const targetLeft = mapX(bounds.minX), targetTop = mapY(bounds.minZ);
            const targetWidth = mapX(bounds.maxX) - targetLeft, targetHeight = mapY(bounds.maxZ) - targetTop;
            const selected = selectedGeometryId === item.id && selectedGeometryScope === scope;
            return <g key={`${scope}:${item.id}`} className={`hm-room-geometry-target ${selected ? "is-selected" : ""} ${draggingGeometryId === item.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`${item.id}, ${scope === "classic" ? "classic scene" : "live office"} fixture${layoutEditing ? ", draggable" : ""}`} onPointerDown={event => {
              setSelectedGeometryId(item.id); setSelectedGeometryScope(scope); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null);
              if (layoutEditing && event.button === 0) { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setDraggingGeometryId(item.id); moveGeometryToMapPoint(item.id, event.clientX, event.clientY, scope); }
            }} onClick={() => { setSelectedGeometryId(item.id); setSelectedGeometryScope(scope); setSelectedDeskId(""); setSelectedObstacleId(null); }} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedGeometryId(item.id); setSelectedGeometryScope(scope); }
              if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedGeometryId(item.id); setSelectedGeometryScope(scope); nudgeGeometryFixture(item.id, event.key, event.shiftKey, scope); }
            }}>
              <rect x={targetLeft} y={targetTop} width={targetWidth} height={targetHeight} fill="transparent" />
              <g transform={`rotate(${-(item.rotationDegrees ?? 0)} ${centerX} ${centerY})`}>
                <rect x={left} y={top} width={width} height={height} rx="4" className="hm-room-geometry" />
                <text x={left + width / 2} y={top + height / 2 + 3} textAnchor="middle" className="hm-room-geometry-label">FIXTURE</text>
              </g>
            </g>;
          })}
          {environment.floorLamps.map((lamp) => <g key={lamp.id} className={`hm-room-lamp hm-room-lamp-target ${selectedLampId === lamp.id ? "is-selected" : ""} ${draggingLampId === lamp.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedLampId === lamp.id} aria-label={`${lamp.id}${layoutEditing ? ", draggable floor lamp" : ""}`} onPointerDown={(event) => {
            setSelectedLampId(lamp.id);
            setSelectedDeskId("");
            setSelectedPlantId(null);
            setSelectedSpriteId(null);
            if (layoutEditing && event.button === 0) {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDraggingLampId(lamp.id);
              moveLampToMapPoint(lamp.id, event.clientX, event.clientY);
            }
          }} onClick={() => { setSelectedLampId(lamp.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedSpriteId(null); }} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedLampId(lamp.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedSpriteId(null); }
            if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedLampId(lamp.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedSpriteId(null); nudgeLamp(lamp.id, event.key, event.shiftKey); }
          }}><circle cx={x(lamp.position.x)} cy={y(lamp.position.z)} r="8" /><path d={`M ${x(lamp.position.x)} ${y(lamp.position.z) - 5} v 10`} /><circle cx={x(lamp.position.x)} cy={y(lamp.position.z)} r="12" className="hm-room-lamp-focus" /></g>)}
          {environment.localLights.map(light => <g key={light.id} className={`hm-room-local-light ${selectedRoomLightId === light.id ? "is-selected" : ""} ${draggingRoomLightId === light.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selectedRoomLightId === light.id} aria-label={`${light.id}${layoutEditing ? ", draggable local light" : ", local light"}`} onPointerDown={event => {
            selectRoomLight(light.id);
            if (layoutEditing && event.button === 0) {
              event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
              setDraggingRoomLightId(light.id);
              moveRoomLightToMapPoint(light.id, event.clientX, event.clientY);
            }
          }} onClick={() => selectRoomLight(light.id)} onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectRoomLight(light.id); }
            if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); selectRoomLight(light.id); nudgeRoomLight(light.id, event.key, event.shiftKey); }
          }}>
            <circle cx={x(light.position[0])} cy={y(light.position[2])} r="10" fill={colorValue(light.color)} />
            <path d={`M ${x(light.position[0]) - 4} ${y(light.position[2])} h 8 M ${x(light.position[0])} ${y(light.position[2]) - 4} v 8`} className="hm-room-local-light-glyph" />
            <circle cx={x(light.position[0])} cy={y(light.position[2])} r="16" className="hm-room-local-light-focus" />
          </g>)}
          {environment.divider && <line x1={x(environment.divider.x)} x2={x(environment.divider.x)} y1={y(environment.divider.startZ)} y2={y(environment.divider.endZ)} className="hm-room-divider" />}
          {(environment.wall.structuralBlocks ?? []).map((piece) => {
            const centerX = x(piece.position[0]);
            const centerY = y(environment.room.back + piece.position[2]);
            const width = Math.max(12, x(piece.position[0] + piece.size[0] / 2) - x(piece.position[0] - piece.size[0] / 2));
            const selected = selectedWallBlockId === piece.id;
            return <g key={`wall:${piece.id}`} className={`hm-room-wall-detail ${selected ? "is-selected" : ""} ${draggingWallBlockId === piece.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`${piece.id}, wall detail${layoutEditing ? ", draggable along wall" : ""}`} onPointerDown={event => {
              setSelectedWallBlockId(piece.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null);
              setSelectedCharacterId(null); setSelectedObstacleId(null); setSelectedGeometryId(null);
              if (layoutEditing && event.button === 0) {
                event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
                setDraggingWallBlockId(piece.id); moveWallBlockToMapPoint(piece.id, event.clientX);
              }
            }} onClick={() => setSelectedWallBlockId(piece.id)} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedWallBlockId(piece.id); }
              if (layoutEditing && event.key === "ArrowLeft") { event.preventDefault(); setSelectedWallBlockId(piece.id); nudgeWallBlock(piece.id, -1, event.shiftKey); }
              if (layoutEditing && event.key === "ArrowRight") { event.preventDefault(); setSelectedWallBlockId(piece.id); nudgeWallBlock(piece.id, 1, event.shiftKey); }
            }}>
              <rect x={centerX - width / 2} y={centerY - 6} width={width} height={12} rx="4" className="hm-room-wall-detail-shape" />
              <text x={centerX} y={centerY + 3} textAnchor="middle" className="hm-room-wall-detail-label">WALL</text>
            </g>;
          })}
          {environment.desks.map((desk, index) => {
            const bounds = workstationFootprintBounds(desk);
            const approach = workstationApproachPoint(desk);
            const left = x(bounds.minX);
            const top = y(bounds.minZ);
            const width = x(bounds.maxX) - left;
            const height = y(bounds.maxZ) - top;
            const selected = desk.id === selectedDeskId;
            return <g key={desk.id} className={`${selected ? "is-selected" : ""} ${draggingDeskId === desk.id ? "is-dragging" : ""}`} role="button" tabIndex={0} aria-pressed={selected} aria-label={`Desk ${desk.slot + 1}${layoutEditing ? ", draggable workstation" : ""}`} onPointerDown={(event) => {
              setSelectedDeskId(desk.id);
              setSelectedPlantId(null);
              setSelectedLampId(null);
              setSelectedSpriteId(null);
              if (layoutEditing && event.button === 0) {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                setDraggingDeskId(desk.id);
                moveDeskToMapPoint(desk.id, event.clientX, event.clientY);
              }
            }} onClick={() => { setSelectedDeskId(desk.id); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); }} onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedDeskId(desk.id); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); }
              if (layoutEditing && event.key.startsWith("Arrow")) { event.preventDefault(); setSelectedDeskId(desk.id); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); nudgeDesk(desk.id, event.key, event.shiftKey); }
            }}>
              <rect x={left} y={top} width={width} height={height} rx="7" className="hm-room-desk" />
              <circle cx={x(approach.x)} cy={y(approach.z)} r="5" className="hm-room-approach" />
              <text x={left + width / 2} y={top + height / 2 + 4} textAnchor="middle" className="hm-room-desk-label">{`D${index + 1}`}</text>
            </g>;
          })}
          <text x={map.x + 14} y={map.y + map.height - 12} className="hm-room-label">{environment.desks.length} WORKSTATIONS</text>
        </svg>
        <div className="hm-environment-legend"><span><i className="hm-legend-desk" /> Workstation</span><span><i className="hm-legend-approach" /> Approach point</span><span><i className="hm-legend-plant" /> Plant</span><span><i className="hm-legend-amenity" /> Room fixture</span><span><i className="hm-legend-lamp" /> Floor lamp</span><span><i className="hm-legend-obstacle" /> Walk blocker</span></div>
      </div>
      <aside className="hm-environment-details">
        <div className="hm-environment-map-heading"><strong>Room bounds</strong><Badge variant="outline">world units</Badge></div>
        <div className="hm-environment-bounds-grid">
          <label>Half width<Input type="number" min="2" max="40" step="0.5" value={room.halfWidth} onChange={(event) => { if (event.currentTarget.value) updateRoomBounds("halfWidth", Number(event.currentTarget.value)); }} /></label>
          <label>Back edge<Input type="number" min="-40" max="38" step="0.5" value={room.back} onChange={(event) => { if (event.currentTarget.value) updateRoomBounds("back", Number(event.currentTarget.value)); }} /></label>
          <label>Front edge<Input type="number" min="-38" max="40" step="0.5" value={room.front} onChange={(event) => { if (event.currentTarget.value) updateRoomBounds("front", Number(event.currentTarget.value)); }} /></label>
        </div>
        <div className="hm-environment-map-heading"><strong>Agent movement</strong><Badge variant="outline">world units</Badge></div>
        <div className="hm-environment-navigation-grid">
          <label>Furniture clearance<Input type="number" min="0" max="1.5" step="0.01" value={environment.navigation?.characterClearance ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.characterClearance} onChange={(event) => { if (event.currentTarget.value) updateNavigationTuning("characterClearance", Number(event.currentTarget.value)); }} /></label>
          <label>Route corner inset<Input type="number" min="0" max="0.25" step="0.005" value={environment.navigation?.waypointInset ?? DEFAULT_ENVIRONMENT_NAVIGATION_TUNING.waypointInset} onChange={(event) => { if (event.currentTarget.value) updateNavigationTuning("waypointInset", Number(event.currentTarget.value)); }} /></label>
        </div>
        {placementIssue ? <Alert variant="destructive"><AlertDescription>{placementIssue}</AlertDescription></Alert> : null}
        {(["live", "classic"] as const).map(scope => {
          const centers = windowCentersFor(scope);
          const label = scope === "live" ? "Live office windows" : "Classic scene windows";
          return <section className="hm-environment-window-editor" key={scope} aria-label={label}>
            <div className="hm-environment-map-heading hm-environment-props-heading"><strong>{label}</strong>
              <div className="hm-environment-inline-actions"><Badge variant="outline">{centers.length}</Badge>
                <AppButton size="sm" variant="outline" onClick={() => addWallWindow(scope)}><Plus aria-hidden="true" /> Add window</AppButton>
              </div>
            </div>
            {centers.length ? <div className="hm-environment-sprite-list" aria-label={label}>{centers.map((center, index) => <div className="hm-environment-rug-row" key={`${scope}-window-${index}`}>
              <span className="hm-environment-sprite-copy"><strong>Window {index + 1}</strong><small>Wall position · x {center.toFixed(2)}</small></span>
              <div className="hm-environment-inline-actions">
                <AppButton size="sm" variant="outline" aria-label={`Move ${scope} window ${index + 1} left`} onClick={() => moveWallWindow(scope, index, -1)}><Minus aria-hidden="true" /></AppButton>
                <AppButton size="sm" variant="outline" aria-label={`Move ${scope} window ${index + 1} right`} onClick={() => moveWallWindow(scope, index, 1)}><Plus aria-hidden="true" /></AppButton>
                <AppButton size="sm" variant="destructive" aria-label={`Remove ${scope} window ${index + 1}`} onClick={() => removeWallWindow(scope, index)}><Trash2 aria-hidden="true" /></AppButton>
              </div>
            </div>)}</div> : <p className="hm-environment-props-empty">No windows on this wall.</p>}
          </section>;
        })}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Wall details</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{environment.wall.structuralBlocks?.length ?? 0}</Badge><AppButton size="sm" variant="outline" onClick={addWallStructuralBlock}><Plus aria-hidden="true" /> Add</AppButton></div></div>
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Wall posters</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{environment.wall.posters.length}</Badge><AppButton size="sm" variant="outline" onClick={addWallPoster}><Plus aria-hidden="true" /> Add poster</AppButton></div></div>
        {environment.wall.posters.length ? <div className="hm-environment-sprite-list" aria-label="Wall posters">{environment.wall.posters.map(poster => <div key={poster.id} className={`hm-environment-rug-row ${selectedWallPosterId === poster.id ? "is-selected" : ""}`}>
          <button type="button" className="hm-environment-sprite-copy" onClick={() => { setSelectedWallPosterId(poster.id); setSelectedWallBlockId(null); }}><strong>{poster.id}</strong><small>{poster.size[0].toFixed(2)} × {poster.size[1].toFixed(2)} · x {poster.position[0].toFixed(1)}</small></button>
          <div className="hm-environment-inline-actions"><AppButton size="sm" variant="outline" aria-label={`Make ${poster.id} narrower`} onClick={() => resizeWallPoster(poster.id, 0, -0.1)}><Minus aria-hidden="true" /></AppButton><AppButton size="sm" variant="outline" aria-label={`Make ${poster.id} wider`} onClick={() => resizeWallPoster(poster.id, 0, 0.1)}><Plus aria-hidden="true" /></AppButton><AppButton size="sm" variant="outline" aria-label={`Make ${poster.id} shorter`} onClick={() => resizeWallPoster(poster.id, 1, -0.1)}><Minus aria-hidden="true" /></AppButton><AppButton size="sm" variant="outline" aria-label={`Make ${poster.id} taller`} onClick={() => resizeWallPoster(poster.id, 1, 0.1)}><Plus aria-hidden="true" /></AppButton><AppButton size="sm" variant="destructive" aria-label={`Remove ${poster.id}`} onClick={() => removeWallPoster(poster.id)}><Trash2 aria-hidden="true" /></AppButton></div>
        </div>)}</div> : <p className="hm-environment-props-empty">No posters on this wall. Add one to place art from the shared asset library.</p>}
        <p className="hm-environment-props-empty">Add reusable wall shapes and tune them in the renderer preview.</p>
        {environment.geometryRecipes?.length ? <div className="hm-environment-inline-actions" aria-label="Place a wall detail from a geometry recipe">{environment.geometryRecipes.map(recipe => <AppButton key={recipe.id} size="sm" variant="outline" disabled={recipe.pieces.length > MAX_WALL_STRUCTURAL_PARTS} onClick={() => addWallStructuralRecipe(recipe.id)}><Plus aria-hidden="true" /> {recipe.id}</AppButton>)}</div> : null}
        {(environment.wall.structuralBlocks ?? []).length ? <div className="hm-environment-sprite-list" aria-label="Wall details">{(environment.wall.structuralBlocks ?? []).map((piece) => <button type="button" key={piece.id} className={`hm-environment-sprite-row ${selectedWallBlockId === piece.id ? "is-selected" : ""}`} onClick={() => { setSelectedWallBlockId(piece.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null); }}>
          <span className="hm-environment-obstacle-swatch" style={{ backgroundColor: colorValue(piece.color) }} aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{piece.id}</strong><small>{piece.recipeId ? `Recipe ${piece.recipeId} · ` : ""}{piece.size.map(value => value.toFixed(2)).join(" × ")} · x {piece.position[0].toFixed(1)}</small></span>
        </button>)}</div> : <p className="hm-environment-props-empty">No authored wall details in this room.</p>}
        {selectedWallBlock ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED WALL DETAIL</span><strong>{selectedWallBlock.id}</strong>
          {selectedWallBlock.recipeId ? <p className="hm-environment-props-empty">Linked to the {selectedWallBlock.recipeId} recipe. Moving keeps it linked; changing its shape or pieces makes this copy independent.</p> : null}
          <SelectField label="Wall shape" value={selectedWallBlock.shape ?? "cuboid"} onValueChange={(value) => updateWallStructuralBlock(selectedWallBlock.id, piece => value === "custom"
            ? { ...piece, shape: "custom", parts: piece.parts?.length ? piece.parts : [{ offset: [0, 0, 0], size: [piece.size[0] * 0.6, piece.size[1] * 0.6, piece.size[2] * 0.6] }] }
            : { ...piece, shape: value as WallStructuralShape, parts: undefined })} options={WALL_STRUCTURAL_SHAPES.map(shape => ({ value: shape.id, label: shape.label }))} />
          <div className="hm-environment-bounds-grid">
            {(["X", "Y", "Wall depth"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" step="0.05" value={selectedWallBlock.position[axis]} onChange={(event) => { if (event.currentTarget.value) { const position = [...selectedWallBlock.position] as [number, number, number]; position[axis] = Number(event.currentTarget.value); updateWallStructuralBlock(selectedWallBlock.id, piece => ({ ...piece, position })); } }} /></label>)}
          </div>
          <div className="hm-environment-bounds-grid">
            {(["Width", "Height", "Depth"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" min="0.05" step="0.05" value={selectedWallBlock.size[axis]} onChange={(event) => { if (event.currentTarget.value) { const size = [...selectedWallBlock.size] as [number, number, number]; size[axis] = Number(event.currentTarget.value); updateWallStructuralBlock(selectedWallBlock.id, piece => ({ ...piece, size })); } }} /></label>)}
          </div>
          <div className="hm-environment-rotation"><label className="hm-environment-prop-field">Color<Input type="color" value={colorValue(selectedWallBlock.color)} onChange={(event) => updateWallStructuralBlock(selectedWallBlock.id, piece => ({ ...piece, color: Number.parseInt(event.currentTarget.value.slice(1), 16) }))} /></label><AppButton size="sm" variant="destructive" onClick={() => removeWallStructuralBlock(selectedWallBlock.id)}><Trash2 aria-hidden="true" /> Remove</AppButton></div>
          {selectedWallBlock.shape === "custom" ? <div className="hm-environment-wall-parts">
            <div className="hm-environment-map-heading"><strong>Pieces</strong><AppButton size="sm" variant="outline" disabled={(selectedWallBlock.parts?.length ?? 0) >= MAX_WALL_STRUCTURAL_PARTS} onClick={() => addWallStructuralPart(selectedWallBlock.id)}><Plus aria-hidden="true" /> Add piece</AppButton></div>
            {(selectedWallBlock.parts ?? []).map((part, partIndex) => <div className="hm-environment-wall-part" key={`${selectedWallBlock.id}-part-${partIndex}`}>
              <strong>Piece {partIndex + 1}</strong>
              <div className="hm-environment-bounds-grid">
                {(["X", "Y", "Depth"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" step="0.05" value={part.offset[axis]} onChange={event => { if (event.currentTarget.value) { const offset = [...part.offset] as [number, number, number]; offset[axis] = Number(event.currentTarget.value); updateWallStructuralPart(selectedWallBlock.id, partIndex, item => ({ ...item, offset })); } }} /></label>)}
              </div>
              <div className="hm-environment-bounds-grid">
                {(["Width", "Height", "Depth"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" min="0.05" step="0.05" value={part.size[axis]} onChange={event => { if (event.currentTarget.value) { const size = [...part.size] as [number, number, number]; size[axis] = Number(event.currentTarget.value); updateWallStructuralPart(selectedWallBlock.id, partIndex, item => ({ ...item, size })); } }} /></label>)}
              </div>
              <div className="hm-environment-rotation"><label className="hm-environment-prop-field">Piece color<Input type="color" value={colorValue(part.color ?? selectedWallBlock.color)} onChange={event => updateWallStructuralPart(selectedWallBlock.id, partIndex, item => ({ ...item, color: Number.parseInt(event.currentTarget.value.slice(1), 16) }))} /></label><AppButton size="sm" variant="outline" onClick={() => removeWallStructuralPart(selectedWallBlock.id, partIndex)}><Trash2 aria-hidden="true" /> Remove piece</AppButton></div>
              <div className="hm-environment-emission-toggle"><Checkbox id={`wall-piece-glow-${selectedWallBlock.id}-${partIndex}`} checked={(part.intensity ?? 0) > 0} onCheckedChange={checked => updateWallStructuralPart(selectedWallBlock.id, partIndex, item => checked
                ? { ...item, emissive: item.emissive ?? item.color ?? selectedWallBlock.color, intensity: item.intensity || 1 }
                : (({ emissive: _emissive, intensity: _intensity, ...withoutGlow }) => withoutGlow)(item))} /><label htmlFor={`wall-piece-glow-${selectedWallBlock.id}-${partIndex}`}>Glow</label></div>
              {(part.intensity ?? 0) > 0 ? <div className="hm-environment-emission-fields">
                <label>Glow color<Input type="color" value={colorValue(part.emissive ?? part.color ?? selectedWallBlock.color)} onChange={event => updateWallStructuralPart(selectedWallBlock.id, partIndex, item => ({ ...item, emissive: Number.parseInt(event.currentTarget.value.slice(1), 16) }))} /></label>
                <label>Strength<Input type="number" min="0.1" max="8" step="0.1" value={part.intensity ?? 1} onChange={event => { if (event.currentTarget.value) updateWallStructuralPart(selectedWallBlock.id, partIndex, item => ({ ...item, intensity: Math.max(0.1, Math.min(8, Number(event.currentTarget.value))) })); }} /></label>
              </div> : null}
            </div>)}
            <p className="hm-environment-props-empty">Piece positions are centered on the wall detail. Each piece can use its own color or inherit the detail color.</p>
          </div> : null}
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Walk blockers</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{environment.navigationObstacles.length}</Badge><AppButton size="sm" variant="outline" onClick={addNavigationObstacle}><Plus aria-hidden="true" /> Add</AppButton></div></div>
        <p className="hm-environment-props-empty">These floor zones keep walking characters from passing through furniture. They never pause agent work.</p>
        {environment.navigationObstacles.length ? <div className="hm-environment-sprite-list" aria-label="Walk blockers">{environment.navigationObstacles.map((obstacle) => <button type="button" key={obstacle.id} className={`hm-environment-sprite-row ${selectedObstacleId === obstacle.id ? "is-selected" : ""}`} onClick={() => { setSelectedObstacleId(obstacle.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); }}>
          <span className="hm-environment-obstacle-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{obstacle.id}</strong><small>{obstacle.size[0].toFixed(2)} × {obstacle.size[1].toFixed(2)} · {obstacle.position.x.toFixed(1)}, {obstacle.position.z.toFixed(1)}</small></span>
        </button>)}</div> : <p className="hm-environment-props-empty">No extra walk blockers in this room.</p>}
        {selectedObstacle ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED WALK BLOCKER</span><strong>{selectedObstacle.id}</strong><span>Position {selectedObstacle.position.x.toFixed(2)}, {selectedObstacle.position.z.toFixed(2)}</span>
          <div className="hm-environment-rotation" aria-label="Walk blocker size"><span>Width</span><AppButton size="icon-sm" variant="outline" aria-label="Make walk blocker narrower" disabled={selectedObstacle.size[0] <= 0.25} onClick={() => resizeNavigationObstacle(selectedObstacle.id, 0, -1)}><Minus aria-hidden="true" /></AppButton><strong>{selectedObstacle.size[0].toFixed(2)}</strong><AppButton size="icon-sm" variant="outline" aria-label="Make walk blocker wider" onClick={() => resizeNavigationObstacle(selectedObstacle.id, 0, 1)}><Plus aria-hidden="true" /></AppButton></div>
          <div className="hm-environment-rotation" aria-label="Walk blocker depth"><span>Depth</span><AppButton size="icon-sm" variant="outline" aria-label="Make walk blocker shallower" disabled={selectedObstacle.size[1] <= 0.25} onClick={() => resizeNavigationObstacle(selectedObstacle.id, 1, -1)}><Minus aria-hidden="true" /></AppButton><strong>{selectedObstacle.size[1].toFixed(2)}</strong><AppButton size="icon-sm" variant="outline" aria-label="Make walk blocker deeper" onClick={() => resizeNavigationObstacle(selectedObstacle.id, 1, 1)}><Plus aria-hidden="true" /></AppButton><AppButton size="sm" variant="destructive" onClick={() => removeNavigationObstacle(selectedObstacle.id)}><Trash2 aria-hidden="true" /> Remove</AppButton></div>
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Composed fixtures</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{allGeometryPlacements.length}</Badge><AppButton size="sm" variant="outline" onClick={() => addGeometryFixture("table")}><Plus aria-hidden="true" /> Table</AppButton><AppButton size="sm" variant="outline" onClick={() => addGeometryFixture("bench")}><Plus aria-hidden="true" /> Bench</AppButton><AppButton size="sm" variant="outline" onClick={() => addGeometryFixture("display")}><Plus aria-hidden="true" /> Display</AppButton></div></div>
        <div className="hm-environment-prop-add"><SelectField label="Add fixture to" value={newGeometryScope} onValueChange={value => setNewGeometryScope(value as GeometryPlacementScope)} options={[{ value: "live", label: "Live office" }, { value: "classic", label: "Classic only" }]} /></div>
        <p className="hm-environment-props-empty">Start with a reusable shape, then move it and edit its box pieces. Drag a fixture on the room plan to place it.</p>
        {environment.geometryRecipes?.length ? <div className="hm-environment-inline-actions" aria-label="Reusable geometry recipes">{environment.geometryRecipes.map(recipe => <AppButton key={recipe.id} size="sm" variant="outline" onClick={() => addGeometryRecipe(recipe.id)}><Plus aria-hidden="true" /> {recipe.id}</AppButton>)}</div> : null}
        {allGeometryPlacements.length ? <div className="hm-environment-sprite-list" aria-label="Composed fixtures">{allGeometryPlacements.map(({ item, scope }) => <button type="button" key={`${scope}:${item.id}`} className={`hm-environment-sprite-row ${selectedGeometryId === item.id && selectedGeometryScope === scope ? "is-selected" : ""}`} onClick={() => { setSelectedGeometryId(item.id); setSelectedGeometryScope(scope); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); setSelectedObstacleId(null); }}>
          <span className="hm-environment-geometry-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{item.id}</strong><small>{scope === "classic" ? "Classic only · " : "Live office · "}{item.pieces.length} box pieces · {item.rotationDegrees ?? 0}° · {item.position[0].toFixed(1)}, {item.position[2].toFixed(1)}</small></span>
        </button>)}</div> : <p className="hm-environment-props-empty">No composed fixtures in this room yet.</p>}
        {selectedGeometry ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED FIXTURE · {selectedGeometryScope === "classic" ? "CLASSIC ONLY" : "LIVE OFFICE"}</span><strong>{selectedGeometry.id}</strong><span>{selectedGeometry.pieces.length} box pieces · {selectedGeometry.rotationDegrees ?? 0}°{selectedGeometry.recipeId ? ` · recipe ${selectedGeometry.recipeId}` : " · custom geometry"}</span>
          <div className="hm-environment-object-fields"><label>Save as reusable recipe<Input maxLength={64} value={geometryRecipeName} placeholder={selectedGeometry.recipeId ?? selectedGeometry.id} onChange={event => setGeometryRecipeName(event.currentTarget.value)} /></label><AppButton size="sm" variant="outline" onClick={saveSelectedGeometryAsRecipe}><Save aria-hidden="true" /> Save recipe</AppButton></div>
          <details className="hm-environment-workstation-geometry">
            <summary>Interaction</summary>
            <div className="hm-environment-emission-toggle"><Checkbox id={`fixture-inspection-${selectedGeometry.id}`} checked={!!selectedGeometry.interaction} onCheckedChange={checked => updateGeometryInspection(selectedGeometry.id, interaction => checked
              ? interaction ?? { affordance: "inspect", title: "Room feature", description: "A detail in this environment.", hitArea: { offset: [0, 0.8, 0], size: [1.2, 1.2] } }
              : undefined)} /><label htmlFor={`fixture-inspection-${selectedGeometry.id}`}>Show a description when clicked</label></div>
            {selectedGeometryInteraction ? <div className="hm-environment-object-fields">
              <label>Title<Input maxLength={80} value={selectedGeometryInteraction.title} onChange={event => updateGeometryInspection(selectedGeometry.id, interaction => interaction ? { ...interaction, title: event.currentTarget.value } : undefined)} /></label>
              <label>Description<Input maxLength={500} value={selectedGeometryInteraction.description} onChange={event => updateGeometryInspection(selectedGeometry.id, interaction => interaction ? { ...interaction, description: event.currentTarget.value } : undefined)} /></label>
              <div className="hm-environment-bounds-grid" aria-label="Inspection click target offset">{(["X offset", "Y offset", "Z offset"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" step="0.05" value={selectedGeometryInteraction.hitArea.offset[axis]} onChange={event => {
                if (!event.currentTarget.value) return;
                const currentInteraction = selectedGeometryInteraction;
                const offset = [...currentInteraction.hitArea.offset] as [number, number, number]; offset[axis] = Number(event.currentTarget.value);
                updateGeometryInspection(selectedGeometry.id, interaction => interaction
                  ? { ...interaction, hitArea: { ...interaction.hitArea, offset } } : undefined);
              }} /></label>)}</div>
              <div className="hm-environment-bounds-grid" aria-label="Inspection click target size">{(["Width", "Height"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" min="0.1" step="0.05" value={selectedGeometryInteraction.hitArea.size[axis]} onChange={event => {
                if (!event.currentTarget.value) return;
                const currentInteraction = selectedGeometryInteraction;
                const size = [...currentInteraction.hitArea.size] as [number, number]; size[axis] = Number(event.currentTarget.value);
                updateGeometryInspection(selectedGeometry.id, interaction => interaction
                  ? { ...interaction, hitArea: { ...interaction.hitArea, size } } : undefined);
              }} /></label>)}</div>
            </div> : null}
          </details>
          <div className="hm-environment-rotation" aria-label="Fixture rotation"><span>Turn</span><AppButton size="icon-sm" variant="outline" aria-label="Rotate fixture counterclockwise" onClick={() => rotateGeometryFixture(selectedGeometry.id, -1)}><RotateCcw aria-hidden="true" /></AppButton><AppButton size="icon-sm" variant="outline" aria-label="Rotate fixture clockwise" onClick={() => rotateGeometryFixture(selectedGeometry.id, 1)}><RotateCw aria-hidden="true" /></AppButton><small>Quarter turns</small></div>
          <div className="hm-environment-bounds-grid">{(["X", "Y", "Z"] as const).map((axis, index) => <label key={axis}>{axis}<Input type="number" step="0.05" value={selectedGeometry.position[index]} onChange={event => {
            if (!event.currentTarget.value) return;
            const position = [...selectedGeometry.position] as [number, number, number]; position[index] = Number(event.currentTarget.value);
            const next = updateGeometryPlacementsForScope(environmentRef.current, selectedGeometryScope,
              placements => placements.map(item => item.id === selectedGeometry.id ? { ...item, position } : item));
            setRoom(next); setPreviewEnvironment(next);
          }} /></label>)}</div>
          <div className="hm-environment-geometry-pieces" aria-label="Fixture box pieces">
            {selectedGeometry.pieces.map((piece, pieceIndex) => <details key={`${selectedGeometry.id}-piece-${pieceIndex}`} className="hm-environment-workstation-geometry">
              <summary>Box {pieceIndex + 1}</summary>
              <div className="hm-environment-object-fields">
                {(["X offset", "Y offset", "Z offset"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" step="0.05" value={piece.offset[axis]} onChange={event => {
                  if (!event.currentTarget.value) return;
                  const offset = [...piece.offset] as [number, number, number]; offset[axis] = Number(event.currentTarget.value);
                  updateGeometryPiece(selectedGeometry.id, pieceIndex, item => ({ ...item, offset }));
                }} /></label>)}
                {(["Width", "Height", "Depth"] as const).map((label, axis) => <label key={label}>{label}<Input type="number" min="0.05" step="0.05" value={piece.size[axis]} onChange={event => {
                  if (!event.currentTarget.value) return;
                  const size = [...piece.size] as [number, number, number]; size[axis] = Number(event.currentTarget.value);
                  updateGeometryPiece(selectedGeometry.id, pieceIndex, item => ({ ...item, size }));
                }} /></label>)}
              </div>
              <div className="hm-environment-rotation"><label className="hm-environment-prop-field">Color<Input type="color" value={colorValue(piece.color)} onChange={event => updateGeometryPiece(selectedGeometry.id, pieceIndex, item => ({ ...item, color: Number.parseInt(event.currentTarget.value.slice(1), 16) }))} /></label>
                <AppButton size="sm" variant="outline" disabled={selectedGeometry.pieces.length <= 1} onClick={() => removeGeometryPiece(selectedGeometry.id, pieceIndex)}><Trash2 aria-hidden="true" /> Remove box</AppButton>
              </div>
              <div className="hm-environment-emission-toggle"><Checkbox id={`fixture-piece-glow-${selectedGeometry.id}-${pieceIndex}`} checked={(piece.intensity ?? 0) > 0} onCheckedChange={checked => updateGeometryPiece(selectedGeometry.id, pieceIndex, item => checked
                ? { ...item, emissive: item.emissive ?? item.color, intensity: item.intensity || 1 }
                : (({ emissive: _emissive, intensity: _intensity, ...withoutGlow }) => withoutGlow)(item))} /><label htmlFor={`fixture-piece-glow-${selectedGeometry.id}-${pieceIndex}`}>Glow</label></div>
              {(piece.intensity ?? 0) > 0 ? <div className="hm-environment-emission-fields">
                <label>Glow color<Input type="color" value={colorValue(piece.emissive ?? piece.color)} onChange={event => updateGeometryPiece(selectedGeometry.id, pieceIndex, item => ({ ...item, emissive: Number.parseInt(event.currentTarget.value.slice(1), 16) }))} /></label>
                <label>Strength<Input type="number" min="0.1" max="8" step="0.1" value={piece.intensity ?? 1} onChange={event => { if (event.currentTarget.value) updateGeometryPiece(selectedGeometry.id, pieceIndex, item => ({ ...item, intensity: Math.max(0.1, Math.min(8, Number(event.currentTarget.value))) })); }} /></label>
              </div> : null}
            </details>)}
          </div>
          <AppButton size="sm" variant="outline" onClick={() => addGeometryPiece(selectedGeometry.id)}><Plus aria-hidden="true" /> Add box</AppButton>
          <div className="hm-environment-rotation"><AppButton size="sm" variant="destructive" onClick={() => removeGeometryFixture(selectedGeometry.id)}><Trash2 aria-hidden="true" /> Remove fixture</AppButton></div>
        </div> : null}
        <div className="hm-environment-map-heading"><strong>Workstations</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{environment.desks.length}</Badge><AppButton size="sm" variant="outline" onClick={addWorkstation}><Plus aria-hidden="true" /> Add</AppButton></div></div>
        {workstationIssue ? <Alert variant="destructive"><AlertDescription>{workstationIssue}</AlertDescription></Alert> : null}
        <div className="hm-environment-desk-list">{environment.desks.map((desk) => <button type="button" key={desk.id} className={`hm-environment-desk ${selectedDeskId === desk.id ? "is-selected" : ""}`} onClick={() => { setSelectedDeskId(desk.id); setSelectedPlantId(null); setSelectedSpriteId(null); }}>
          <span className="hm-environment-desk-number">{String(desk.slot + 1).padStart(2, "0")}</span><span><strong>Desk {desk.slot + 1}</strong><small>{desk.position.x.toFixed(2)}, {desk.position.z.toFixed(2)} · {desk.rotationDegrees ?? 0}°</small></span><span className="hm-environment-desk-dot" />
        </button>)}</div>
        {selectedDesk ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED WORKSTATION</span><strong>{selectedDesk.id}</strong><span>Position {selectedDesk.position.x.toFixed(2)}, {selectedDesk.position.z.toFixed(2)}</span><span>Facing {selectedDesk.rotationDegrees ?? 0}° · approach point {workstationApproachPoint(selectedDesk).x.toFixed(2)}, {workstationApproachPoint(selectedDesk).z.toFixed(2)}</span>
          {(() => {
            const recipes = [environment.workstation, ...(environment.workstations ?? [])];
            const recipe = recipes.find((item) => item.id === selectedDesk.workstationId) ?? environment.workstation;
            const artFor = (objectId: "desk" | "chair" | "computer") => recipe.objects.find((object) => object.id === objectId)?.assetId ?? "";
            const computerScreen = recipe.objects.find((object) => object.id === "computer")?.screen;
            const idleContent = computerScreen?.idleContent;
            const idleScreenValue = typeof idleContent === "object" ? `catalog:${idleContent.assetId}` : idleContent ?? "brand-mark";
            const idleScreenOptions = [
              { value: "brand-mark", label: "HappyMachines mark" },
              { value: "off", label: "Dark screen" },
              ...ENVIRONMENT_ASSET_REGISTRY.filter((asset) => asset.id.startsWith("catalog:"))
                .map((asset) => ({ value: asset.id, label: asset.id.slice("catalog:".length).replaceAll(/[-.]/g, " ") })),
            ];
            const assetOptions = (objectId: "desk" | "chair" | "computer") => PIXEL_ASSET_REGISTRY
              .filter((asset) => objectId === "desk"
                ? asset.id === "desk-surface" || asset.id === "desk-full"
                : objectId === "chair"
                  ? asset.id === "chair-fabric" || asset.id === "chair-full"
                  : asset.id === "monitor-game" || asset.id === "monitor-live" || asset.id === "monitor-off")
              .map((asset) => ({ value: asset.id, label: asset.name }));
            const geometryEditor = (objectId: "desk" | "chair" | "computer", label: string) => {
              const object = recipe.objects.find((item) => item.id === objectId);
              if (!object) return null;
              return <details className="hm-environment-workstation-geometry" key={objectId}>
                <summary>{label} placement &amp; size</summary>
                <FieldGroup className="hm-environment-object-fields">
                  {(["X", "Y", "Z"] as const).map((axis, index) => {
                    const id = `${recipe.id}-${objectId}-offset-${axis.toLowerCase()}`;
                    return <Field key={`offset-${axis}`}>
                    <FieldLabel htmlFor={id}>{axis} offset</FieldLabel>
                    <Input id={id} type="number" step="0.01" value={object.offset[index]} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationObjectNumber(recipe.id, objectId, "offset", index, Number(event.currentTarget.value));
                    }} />
                  </Field>;
                  })}
                  {(["Width", "Height"] as const).map((axis, index) => {
                    const id = `${recipe.id}-${objectId}-size-${axis.toLowerCase()}`;
                    return <Field key={`size-${axis}`}>
                    <FieldLabel htmlFor={id}>{axis}</FieldLabel>
                    <Input id={id} type="number" min="0.05" step="0.01" value={object.size[index]} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationObjectNumber(recipe.id, objectId, "size", index, Number(event.currentTarget.value));
                    }} />
                  </Field>;
                  })}
                </FieldGroup>
              </details>;
            };
            const cueTupleEditor = (cue: "activityHalo" | "screenGlow" | "statusLight" | "notice",
              property: "offset" | "size", label: string, values: readonly number[]) => <div className="hm-environment-cue-editor">
              <strong>{label}</strong>
              <FieldGroup className="hm-environment-object-fields">
                {values.map((value, index) => {
                  const axis = property === "offset" ? ["X", "Y", "Z"][index] : ["Width", "Height"][index];
                  const id = `${recipe.id}-${cue}-${property}-${index}`;
                  return <Field key={id}>
                    <FieldLabel htmlFor={id}>{axis} {property === "offset" ? "offset" : "size"}</FieldLabel>
                    <Input id={id} type="number" step="0.01" value={value} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationPresentationNumber(recipe.id, cue, property, index, Number(event.currentTarget.value));
                    }} />
                  </Field>;
                })}
              </FieldGroup>
            </div>;
            const activityPalette = recipe.activityPalette ?? DEFAULT_WORKSTATION_ACTIVITY_PALETTE;
            const paletteEditor = (group: "activity" | "recovery", title: string,
              activities: readonly (LiveNoticeActivity | WorkstationRecoveryCue)[]) => <div className="hm-environment-cue-palette">
              <strong>{title}</strong>
              <div className="hm-environment-cue-colors">
                {activities.map(activity => <label key={`${group}-${activity}`}>
                  <span>{activity}</span>
                  <Input type="color" value={colorValue(group === "activity"
                    ? activityPalette.activity[activity as LiveNoticeActivity]
                    : activityPalette.recovery[activity as WorkstationRecoveryCue])}
                    aria-label={`${title} ${activity} color`}
                    onChange={event => updateWorkstationActivityColor(recipe.id, group, activity, event.currentTarget.value)} />
                </label>)}
              </div>
            </div>;
            const activityKeywords = recipe.activityKeywords ?? DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS;
            const keywordEditor = (activity: "checks" | "terminal" | "editing" | "research" | "delegating") => {
              const id = `${recipe.id}-activity-keywords-${activity}`;
              const key = `${recipe.id}:${activity}`;
              return <Field key={key}>
                <FieldLabel htmlFor={id}>{activity}</FieldLabel>
                <Textarea id={id} rows={2} value={workstationKeywordDrafts[key] ?? activityKeywords[activity].join(", ")}
                  aria-describedby={`${id}-hint`}
                  onChange={event => {
                    const value = event.currentTarget.value;
                    setWorkstationKeywordDrafts(current => ({ ...current, [key]: value }));
                  }}
                  onBlur={event => {
                    updateWorkstationActivityKeywords(recipe.id, activity, event.currentTarget.value);
                    setWorkstationKeywordDrafts(current => { const next = { ...current }; delete next[key]; return next; });
                  }} />
                <small id={`${id}-hint`} className="hm-environment-keyword-hint">Comma or line separated · up to 20 phrases</small>
              </Field>;
            };
            return <div className="hm-environment-workstation-style">
              <label>Furniture design name<Input value={workstationName(recipe)} onChange={(event) => renameWorkstationStyle(recipe.id, event.currentTarget.value)} /></label>
              <div className="hm-environment-inline-actions">
                <SelectField label="Furniture design" value={recipe.id} onValueChange={(value) => changeDeskWorkstation(selectedDesk.id, value)} options={recipes.map((item) => ({ value: item.id, label: workstationName(item) }))} />
                <AppButton size="sm" variant="outline" onClick={() => createWorkstationStyle(selectedDesk.id)}><Plus aria-hidden="true" /> Create variation</AppButton>
              </div>
              <div className="hm-environment-workstation-art">
                <SelectField label="Desk artwork" value={artFor("desk")} onValueChange={(value) => updateWorkstationArtwork(recipe.id, "desk", value)} options={assetOptions("desk")} />
                <SelectField label="Chair artwork" value={artFor("chair")} onValueChange={(value) => updateWorkstationArtwork(recipe.id, "chair", value)} options={assetOptions("chair")} />
                <SelectField label="Computer artwork" value={artFor("computer")} onValueChange={(value) => updateWorkstationArtwork(recipe.id, "computer", value)} options={assetOptions("computer")} />
              </div>
              <SelectField label="Idle computer screen" value={idleScreenOptions.some((option) => option.value === idleScreenValue) ? idleScreenValue : "brand-mark"}
                onValueChange={(value) => updateWorkstationIdleScreen(recipe.id, value)} options={idleScreenOptions} />
              <div className="hm-environment-workstation-geometry-list">
                {geometryEditor("desk", "Desk")}
                {geometryEditor("chair", "Chair")}
                {geometryEditor("computer", "Computer")}
              </div>
              <details className="hm-environment-workstation-geometry hm-environment-cues">
                <summary>Activity cues</summary>
                <div className="hm-environment-cue-actions">
                  <span>Custom layout for this furniture design</span>
                  <AppButton size="sm" variant="outline" onClick={() => resetWorkstationPresentation(recipe.id)}>Reset activity cues</AppButton>
                </div>
                <div className="hm-environment-cue-grid">
                  {cueTupleEditor("activityHalo", "offset", "Activity halo position", recipe.presentation?.activityHalo.offset ?? DEFAULT_WORKSTATION_PRESENTATION.activityHalo.offset)}
                  {cueTupleEditor("activityHalo", "size", "Activity halo size", recipe.presentation?.activityHalo.size ?? DEFAULT_WORKSTATION_PRESENTATION.activityHalo.size)}
                  {cueTupleEditor("screenGlow", "offset", "Screen glow position", recipe.presentation?.screenGlow.offset ?? DEFAULT_WORKSTATION_PRESENTATION.screenGlow.offset)}
                  {cueTupleEditor("statusLight", "offset", "Status light position", recipe.presentation?.statusLight.offset ?? DEFAULT_WORKSTATION_PRESENTATION.statusLight.offset)}
                  {cueTupleEditor("statusLight", "size", "Status light size", recipe.presentation?.statusLight.size ?? DEFAULT_WORKSTATION_PRESENTATION.statusLight.size)}
                  {cueTupleEditor("notice", "offset", "Work placard position", recipe.presentation?.notice.offset ?? DEFAULT_WORKSTATION_PRESENTATION.notice.offset)}
                  {cueTupleEditor("notice", "size", "Work placard size", recipe.presentation?.notice.size ?? DEFAULT_WORKSTATION_PRESENTATION.notice.size)}
                </div>
                <div className="hm-environment-cue-palette-grid">
                  {paletteEditor("activity", "Work activity", ["idle", "thinking", "terminal", "checks", "research", "editing", "delegating", "working", "complete", "review", "blocked"])}
                  {paletteEditor("recovery", "Recovery", ["interrupted", "error", "disconnected"])}
                </div>
                <div className="hm-environment-cue-keywords">
                  <strong>Match tool labels to activities</strong>
                  <p>These safe words select a cue from real tool labels.</p>
                  <div>{(["checks", "terminal", "editing", "research", "delegating"] as const).map(keywordEditor)}</div>
                </div>
                <FieldGroup className="hm-environment-object-fields hm-environment-glow-fields">
                  <Field>
                    <FieldLabel htmlFor={`${recipe.id}-screen-glow-distance`}>Screen glow reach</FieldLabel>
                    <Input id={`${recipe.id}-screen-glow-distance`} type="number" min="0.1" max="20" step="0.1" value={recipe.presentation?.screenGlow.distance ?? DEFAULT_WORKSTATION_PRESENTATION.screenGlow.distance} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationPresentationNumber(recipe.id, "screenGlow", "distance", 0, Number(event.currentTarget.value));
                    }} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${recipe.id}-screen-glow-decay`}>Screen glow falloff</FieldLabel>
                    <Input id={`${recipe.id}-screen-glow-decay`} type="number" min="0.1" max="8" step="0.1" value={recipe.presentation?.screenGlow.decay ?? DEFAULT_WORKSTATION_PRESENTATION.screenGlow.decay} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationPresentationNumber(recipe.id, "screenGlow", "decay", 0, Number(event.currentTarget.value));
                    }} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${recipe.id}-placard-live-width`}>Active placard width</FieldLabel>
                    <Input id={`${recipe.id}-placard-live-width`} type="number" min="0.05" max="8" step="0.01" value={recipe.presentation?.notice.liveSize?.[0] ?? DEFAULT_WORKSTATION_PRESENTATION.notice.liveSize?.[0] ?? 0.7} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationPresentationNumber(recipe.id, "notice", "liveSize", 0, Number(event.currentTarget.value));
                    }} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${recipe.id}-placard-live-height`}>Active placard height</FieldLabel>
                    <Input id={`${recipe.id}-placard-live-height`} type="number" min="0.05" max="8" step="0.01" value={recipe.presentation?.notice.liveSize?.[1] ?? DEFAULT_WORKSTATION_PRESENTATION.notice.liveSize?.[1] ?? 0.7} onChange={(event) => {
                      if (event.currentTarget.value) updateWorkstationPresentationNumber(recipe.id, "notice", "liveSize", 1, Number(event.currentTarget.value));
                    }} />
                  </Field>
                </FieldGroup>
              </details>
            </div>;
          })()}
          <div className="hm-environment-rotation" aria-label="Workstation orientation">
            <span>Facing</span>
            <AppButton size="icon-sm" variant="outline" aria-label="Rotate workstation counterclockwise"
              title="Rotate counterclockwise" onClick={() => rotateDesk(selectedDesk.id, -1)}><RotateCcw aria-hidden="true" /></AppButton>
            <strong>{selectedDesk.rotationDegrees ?? 0}°</strong>
            <AppButton size="icon-sm" variant="outline" aria-label="Rotate workstation clockwise"
              title="Rotate clockwise" onClick={() => rotateDesk(selectedDesk.id, 1)}><RotateCw aria-hidden="true" /></AppButton>
            <AppButton size="sm" variant="destructive" aria-label="Remove workstation" title="Remove workstation"
              disabled={environment.desks.length <= 1} onClick={() => removeWorkstation(selectedDesk.id)}><Trash2 aria-hidden="true" /> Remove</AppButton>
          </div>
        </div> : null}
        {selectedCoffee && environment.coffee ? <div className="hm-environment-selection">
          <span className="hm-eyebrow">SELECTED ROOM FIXTURE</span>
          <strong>Coffee counter</strong>
          <span>Position {environment.coffee.position.x.toFixed(2)}, {environment.coffee.position.z.toFixed(2)}</span>
          <small>Drag it in the room plan to move the counter and its break spots together.</small>
          <details className="hm-environment-workstation-geometry hm-environment-cues">
            <summary>Counter glow</summary>
            <div className="hm-environment-cue-grid">
              <label className="hm-environment-color-control"><span>Glow color</span>
                <Input type="color" value={colorValue(environment.coffee.glow.color)} aria-label="Coffee counter glow color"
                  onChange={event => updateCoffeeGlow({ color: Number.parseInt(event.target.value.slice(1), 16) })} />
              </label>
              {([ { field: "intensity" as const, label: "Brightness", min: 0, max: 3, step: 0.01 },
                { field: "nightBoost" as const, label: "Night boost", min: 0, max: 5, step: 0.05 },
                { field: "distance" as const, label: "Reach", min: 0.1, max: 20, step: 0.1 },
                { field: "decay" as const, label: "Falloff", min: 0.1, max: 8, step: 0.1 },
              ]).map(({ field, label, min, max, step }) => <label className="hm-environment-light-control" key={field}>
                <span>{label}<strong>{environment.coffee!.glow[field].toFixed(2)}</strong></span>
                <Slider min={min} max={max} step={step} value={[environment.coffee!.glow[field]]} aria-label={`Coffee counter ${label.toLowerCase()}`}
                  onValueChange={values => updateCoffeeGlow({ [field]: Number(Array.isArray(values) ? values[0] : values) })} />
              </label>)}
            </div>
          </details>
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Classic scene Core</strong>
          {environment.gameScene.core
            ? <AppButton size="sm" variant="outline" onClick={removeGameCore}><Trash2 aria-hidden="true" /> Remove</AppButton>
            : <AppButton size="sm" variant="outline" onClick={addGameCore}><Plus aria-hidden="true" /> Add AI Core</AppButton>}
        </div>
        {selectedGameCore && environment.gameScene.core ? <div className="hm-environment-selection">
          <span className="hm-eyebrow">SELECTED CLASSIC SCENE FIXTURE</span>
          <strong>{environment.gameScene.core.label}</strong>
          <span>Position {environment.gameScene.core.position.x.toFixed(2)}, {environment.gameScene.core.position.z.toFixed(2)}</span>
          <small>Drag the Core marker in the room plan. This edits only the classic scene pack.</small>
          <label>Label<Input maxLength={48} value={environment.gameScene.core.label}
            onChange={event => updateGameCore({ label: event.currentTarget.value })} /></label>
          <div className="hm-environment-bounds-grid">
            <label>Scale<Input type="number" min="0.5" max="1.5" step="0.05" value={environment.gameScene.core.scale ?? 1}
              onChange={event => { const value = Number(event.currentTarget.value); if (Number.isFinite(value)) updateGameCore({ scale: Math.max(0.5, Math.min(1.5, value)) }); }} /></label>
            <label className="hm-environment-color-control"><span>Glow color</span><Input type="color" value={colorValue(environment.gameScene.core.glowColor)}
              aria-label="Classic scene Core glow color" onChange={event => updateGameCore({ glowColor: Number.parseInt(event.currentTarget.value.slice(1), 16) })} /></label>
          </div>
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Classic scene title sign</strong>
          {environment.gameScene.titleSign
            ? <AppButton size="sm" variant="outline" onClick={removeGameTitleSign}><Trash2 aria-hidden="true" /> Remove</AppButton>
            : <AppButton size="sm" variant="outline" onClick={addGameTitleSign}><Plus aria-hidden="true" /> Add sign</AppButton>}
        </div>
        {environment.gameScene.titleSign ? <div className="hm-environment-selection">
          <span className="hm-eyebrow">ROOM-BRANDED FIXTURE</span>
          <small>Adjust this room’s sign without changing its animated mascot or the shared renderer.</small>
          <div className="hm-environment-bounds-grid">
            {(["X", "Y", "Z"] as const).map((axis, index) => <label key={axis}>Position {axis}
              <Input type="number" step="0.05" value={environment.gameScene.titleSign!.position[index]}
                onChange={event => {
                  const value = Number(event.currentTarget.value);
                  if (!Number.isFinite(value)) return;
                  const position = [...(environment.gameScene.titleSign?.position ?? LIVE_OFFICE_ENVIRONMENT.gameScene.titleSign!.position)] as [number, number, number];
                  position[index] = value;
                  updateGameTitleSign({ position });
                }} />
            </label>)}
            {(["Width", "Height"] as const).map((axis, index) => <label key={axis}>{axis}
              <Input type="number" min="0.1" max="8" step="0.05" value={environment.gameScene.titleSign!.size[index]}
                onChange={event => {
                  const value = Number(event.currentTarget.value);
                  if (!Number.isFinite(value) || value <= 0) return;
                  const size = [...(environment.gameScene.titleSign?.size ?? LIVE_OFFICE_ENVIRONMENT.gameScene.titleSign!.size)] as [number, number];
                  size[index] = value;
                  updateGameTitleSign({ size });
                }} />
            </label>)}
          </div>
        </div> : <p className="hm-environment-props-empty">This room has no title sign.</p>}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Room characters</strong><Badge variant="outline">{environment.characterPlacements.length}</Badge></div>
        <div className="hm-environment-prop-add"><SelectField label="Choose character look" value={newCharacterAppearanceId} onValueChange={setNewCharacterAppearanceId} options={COWORKER_APPEARANCES.map((appearance) => ({ value: appearance.id, label: appearance.id.replace(/^happymachines\\.coworker\\./, "") }))} /><AppButton size="sm" onClick={addCharacterPlacement}><Plus aria-hidden="true" /> Add character</AppButton></div>
        {environment.characterPlacements.length ? <div className="hm-environment-sprite-list" aria-label="Room characters">{environment.characterPlacements.map((character) => <button type="button" key={character.id} className={`hm-environment-sprite-row ${selectedCharacterId === character.id ? "is-selected" : ""}`} onClick={() => { setSelectedCharacterId(character.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedSpriteId(null); setSelectedLampId(null); }}>
          <span className="hm-environment-character-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{character.id}</strong><small>{character.appearanceId.split(".").at(-1)} · {character.position[0].toFixed(1)}, {character.position[2].toFixed(1)}</small></span>
        </button>)}</div> : <p className="hm-environment-props-empty">No ambient characters in this room.</p>}
        {selectedCharacter ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED CHARACTER</span><strong>{selectedCharacter.id}</strong><span>Position {selectedCharacter.position[0].toFixed(2)}, {selectedCharacter.position[2].toFixed(2)}</span>
          <SelectField label="Appearance" value={selectedCharacter.appearanceId} onValueChange={(value) => updateCharacterPlacement(selectedCharacter.id, { appearanceId: value })} options={COWORKER_APPEARANCES.map((appearance) => ({ value: appearance.id, label: appearance.id.split(".").at(-1) ?? appearance.id }))} />
          <SelectField label="Facing" value={selectedCharacter.facing ?? "away"} onValueChange={(value) => updateCharacterPlacement(selectedCharacter.id, { facing: value as EnvironmentCharacterPlacement["facing"] })} options={[{ value: "away", label: "Away" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }]} />
          <SelectField label="Pose" value={selectedCharacter.pose ?? "idle"} onValueChange={(value) => updateCharacterPlacement(selectedCharacter.id, { pose: value as EnvironmentCharacterPlacement["pose"] })} options={[{ value: "idle", label: "Standing" }, { value: "sitting", label: "Sitting" }, { value: "working", label: "Working" }, { value: "coffee", label: "Coffee break" }]} />
          <div className="hm-environment-light-control">
            <span>Ground shadow<strong>{selectedCharacter.castsShadow === false ? "Off" : "On"}</strong></span>
            <Switch aria-label="Show character ground shadow" checked={selectedCharacter.castsShadow !== false}
              onCheckedChange={(checked) => updateCharacterPlacement(selectedCharacter.id, { castsShadow: checked })} />
            <small>Turn this off for characters intentionally floating or drawn as a wall projection.</small>
          </div>
          <div className="hm-environment-light-control">
            <span>Idle movement<strong>{selectedCharacter.idleMotion ? "On" : "Off"}</strong></span>
            <Switch aria-label="Animate ambient character" checked={!!selectedCharacter.idleMotion}
              onCheckedChange={(checked) => updateCharacterPlacement(selectedCharacter.id, { idleMotion: checked
                ? selectedCharacter.idleMotion ?? { bobAmplitude: 0.012, swayAmplitude: 0.008, speed: 0.9, phase: 0 }
                : undefined })} />
            <small>Small room-authored motion. Reduced-motion preferences keep this character still.</small>
          </div>
          {selectedCharacter.idleMotion ? <div className="hm-environment-light-controls">
            <label className="hm-environment-light-control">
              <span>Bob<strong>{selectedCharacter.idleMotion.bobAmplitude.toFixed(3)}</strong></span>
              <Slider min={0} max={0.08} step={0.002} value={[selectedCharacter.idleMotion.bobAmplitude]} aria-label="Character bob amplitude"
                onValueChange={(values) => updateCharacterPlacement(selectedCharacter.id, { idleMotion: { ...selectedCharacter.idleMotion!, bobAmplitude: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
            <label className="hm-environment-light-control">
              <span>Sway<strong>{selectedCharacter.idleMotion.swayAmplitude.toFixed(3)}</strong></span>
              <Slider min={0} max={0.12} step={0.002} value={[selectedCharacter.idleMotion.swayAmplitude]} aria-label="Character sway amplitude"
                onValueChange={(values) => updateCharacterPlacement(selectedCharacter.id, { idleMotion: { ...selectedCharacter.idleMotion!, swayAmplitude: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
            <label className="hm-environment-light-control">
              <span>Speed<strong>{selectedCharacter.idleMotion.speed.toFixed(1)}×</strong></span>
              <Slider min={0.2} max={4} step={0.1} value={[selectedCharacter.idleMotion.speed]} aria-label="Character idle movement speed"
                onValueChange={(values) => updateCharacterPlacement(selectedCharacter.id, { idleMotion: { ...selectedCharacter.idleMotion!, speed: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
          </div> : null}
          <div className="hm-environment-rotation"><span>Size</span><AppButton size="icon-sm" variant="outline" aria-label="Make character smaller" disabled={(selectedCharacter.scale ?? 1) <= 0.5} onClick={() => updateCharacterPlacement(selectedCharacter.id, { scale: Math.max(0.5, Math.round(((selectedCharacter.scale ?? 1) - 0.05) * 100) / 100) })}><Minus aria-hidden="true" /></AppButton><strong>{(selectedCharacter.scale ?? 1).toFixed(2)}×</strong><AppButton size="icon-sm" variant="outline" aria-label="Make character larger" disabled={(selectedCharacter.scale ?? 1) >= 2} onClick={() => updateCharacterPlacement(selectedCharacter.id, { scale: Math.min(2, Math.round(((selectedCharacter.scale ?? 1) + 0.05) * 100) / 100) })}><Plus aria-hidden="true" /></AppButton><AppButton size="icon-sm" variant="destructive" aria-label="Remove character" title="Remove character" onClick={() => removeCharacterPlacement(selectedCharacter.id)}><Trash2 aria-hidden="true" /></AppButton></div>
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Lighting</strong><Badge variant="outline">Room draft</Badge></div>
        <div className="hm-environment-light-controls">
          <label className="hm-environment-light-control">
            <span>Window light width<strong>{environment.wall.window.sunlight.sourceWidth.toFixed(2)}</strong></span>
            <Slider min={0.5} max={environment.wall.window.openingHalfWidth * 2} step={0.05} value={[environment.wall.window.sunlight.sourceWidth]} aria-label="Window light source width"
              onValueChange={(values) => updateWindowSunlight("sourceWidth", Number(Array.isArray(values) ? values[0] : values))} />
            <small>Sets the width of each sun or moon beam where it passes through a window.</small>
          </label>
          <label className="hm-environment-light-control">
            <span>Floor light width<strong>{environment.wall.window.sunlight.floorWidth.toFixed(2)}</strong></span>
            <Slider min={0.5} max={5} step={0.05} value={[environment.wall.window.sunlight.floorWidth]} aria-label="Window light floor width"
              onValueChange={(values) => updateWindowSunlight("floorWidth", Number(Array.isArray(values) ? values[0] : values))} />
            <small>Sets how wide each beam spreads across the floor.</small>
          </label>
          <label className="hm-environment-light-control">
            <span>Floor pool width<strong>{environment.wall.window.sunlight.poolSize[0].toFixed(2)}</strong></span>
            <Slider min={0.25} max={Math.max(0.5, environment.room.halfWidth * 2)} step={0.05}
              value={[environment.wall.window.sunlight.poolSize[0]]} aria-label="Window light floor pool width"
              onValueChange={(values) => updateWindowLightPoolDimension(0, Number(Array.isArray(values) ? values[0] : values))} />
            <small>Sets the width of the soft light patch on the floor.</small>
          </label>
          <label className="hm-environment-light-control">
            <span>Floor pool depth<strong>{environment.wall.window.sunlight.poolSize[1].toFixed(2)}</strong></span>
            <Slider min={0.25} max={Math.max(0.5, environment.room.front - environment.room.back)} step={0.05}
              value={[environment.wall.window.sunlight.poolSize[1]]} aria-label="Window light floor pool depth"
              onValueChange={(values) => updateWindowLightPoolDimension(1, Number(Array.isArray(values) ? values[0] : values))} />
            <small>Sets how far the soft light patch reaches into the room.</small>
          </label>
          <label className="hm-environment-light-control hm-environment-shadow-extent">
            <span>Shadow framing<strong>{environment.camera.shadowExtent.toFixed(1)}</strong></span>
            <Slider min={4} max={30} step={0.5} value={[environment.camera.shadowExtent]} aria-label="Shadow framing"
              onValueChange={(values) => updateShadowExtent(Number(Array.isArray(values) ? values[0] : values))} />
            <small>Controls how much of the room is covered by directional shadows.</small>
          </label>
          <SelectField label="Lighting moment" value={String(selectedLightKeyframe)} onValueChange={(value) => setSelectedLightKeyframe(Number(value))} options={environment.daylight.map((keyframe, index) => ({ value: String(index), label: formatClock(Math.round(keyframe.time * 1440) % 1440) }))} />
          {lightKeyframe ? ([
            { field: "sun" as const, label: "Sunlight", max: 4 },
            { field: "ambient" as const, label: "Ambient light", max: 2 },
            { field: "lamp" as const, label: "Desk lamps", max: 2 },
            { field: "warmth" as const, label: "Warmth", max: 1 },
          ]).map(({ field, label, max }) => <label className="hm-environment-light-control" key={field}>
            <span>{label}<strong>{lightKeyframe[field].toFixed(2)}</strong></span>
            <Slider min={0} max={max} step={0.01} value={[lightKeyframe[field]]} aria-label={label}
              onValueChange={(values) => updateLightKeyframe(field, Number(Array.isArray(values) ? values[0] : values))} />
          </label>) : null}
          {lightKeyframe ? <div className="hm-environment-color-controls" aria-label="Daylight colors">
            {([
              { field: "sunColor" as const, label: "Sunlight" },
              { field: "skyColor" as const, label: "Sky" },
              { field: "bounceColor" as const, label: "Ground bounce" },
            ]).map(({ field, label }) => <label className="hm-environment-color-control" key={field}>
              <span>{label}</span><Input type="color" value={colorValue(lightKeyframe[field])} aria-label={`${label} color`}
                onChange={(event) => updateLightKeyframe(field, Number.parseInt(event.target.value.slice(1), 16))} />
            </label>)}
          </div> : null}
          <label className="hm-environment-light-control hm-environment-preview-time">
            <span>Preview time<strong>{formatClock(previewMinute)}</strong></span>
            <Slider min={0} max={1410} step={30} value={[previewMinute]} aria-label="Renderer preview time"
              onValueChange={(values) => setPreviewMinute(Number(Array.isArray(values) ? values[0] : values))} />
          </label>
          <span className="hm-eyebrow">Room response</span>
          {([
            { field: "directSunScale" as const, label: "Sunlight response", min: 0.2, max: 2.5 },
            { field: "directMoonScale" as const, label: "Moonlight response", min: 0.1, max: 1.5 },
            { field: "ambientIntensityScale" as const, label: "Ambient fill", min: 0.2, max: 1.5 },
            { field: "foliageNightBlend" as const, label: "Night foliage tint", min: 0, max: 1 },
          ]).map(({ field, label, min, max }) => <label className="hm-environment-light-control" key={field}>
            <span>{label}<strong>{environment.lightingResponse[field].toFixed(2)}</strong></span>
            <Slider min={min} max={max} step={0.01} value={[environment.lightingResponse[field]]} aria-label={label}
              onValueChange={(values) => updateLightingResponse(field, Number(Array.isArray(values) ? values[0] : values))} />
          </label>)}
          <span className="hm-eyebrow">Room light rig</span>
          {([
            { light: "ambient" as const, label: "Ambient strength", value: environment.lightingRig.ambient.intensityScale },
            { light: "hemisphere" as const, label: "Sky bounce strength", value: environment.lightingRig.hemisphere.intensityScale },
            { light: "sun" as const, label: "Sun strength", value: environment.lightingRig.sun.intensityScale },
            { light: "workstationFill" as const, label: "Workstation fill strength", value: environment.lightingRig.workstationFill.intensityScale },
          ]).map(({ light, label, value }) => <label className="hm-environment-light-control" key={light}>
            <span>{label}<strong>{value.toFixed(2)}</strong></span>
            <Slider min={0} max={4} step={0.01} value={[value]} aria-label={label}
              onValueChange={(values) => updateLightingRigScale(light,
                Number(Array.isArray(values) ? values[0] : values))} />
          </label>)}
          <div className="hm-environment-color-controls" aria-label="Room light rig colors">
            {([
              { light: "ambient" as const, field: "tint" as const, label: "Ambient tint" },
              { light: "hemisphere" as const, field: "skyTint" as const, label: "Sky bounce tint" },
              { light: "hemisphere" as const, field: "groundTint" as const, label: "Ground bounce tint" },
              { light: "sun" as const, field: "tint" as const, label: "Sun tint" },
              { light: "workstationFill" as const, field: "color" as const, label: "Workstation fill" },
            ]).map(({ light, field, label }) => <label className="hm-environment-color-control" key={`${light}-${field}`}>
              <span>{label}</span><Input type="color" value={colorValue(lightingRigColor(light, field))} aria-label={`${label} light color`}
                onChange={(event) => updateLightingRig(light,
                  { [field]: Number.parseInt(event.target.value.slice(1), 16) } as Partial<EnvironmentLightingRig[typeof light]>)} />
            </label>)}
          </div>
          <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Local lights</strong><Badge variant="outline">{environment.localLights.length}/32</Badge></div>
          <div className="hm-environment-prop-add">
            <span className="hm-environment-props-empty">Small room lights with optional night glow.</span>
            <AppButton size="sm" variant="outline" disabled={environment.localLights.length >= 32} onClick={addRoomLight}><Plus aria-hidden="true" /> Add light</AppButton>
          </div>
          {environment.localLights.length ? <div className="hm-environment-sprite-list" aria-label="Room local lights">
            {environment.localLights.map(light => <button type="button" key={light.id} className={`hm-environment-sprite-row ${selectedRoomLightId === light.id ? "is-selected" : ""}`} onClick={() => selectRoomLight(light.id)}>
              <span className="hm-environment-sprite-swatch" aria-hidden="true" style={{ backgroundColor: colorValue(light.color) }} />
              <span className="hm-environment-sprite-copy"><strong>{light.id}</strong><small>Intensity {light.intensity.toFixed(2)} · reach {light.distance.toFixed(1)}</small></span>
            </button>)}
          </div> : <p className="hm-environment-props-empty">No local lights. Existing room lighting still works as usual.</p>}
          {selectedRoomLight ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED ROOM LIGHT</span><strong>{selectedRoomLight.id}</strong>
            <div className="hm-environment-color-controls" aria-label="Selected room light properties">
              <label className="hm-environment-color-control"><span>Color</span><Input type="color" value={colorValue(selectedRoomLight.color)} aria-label="Local light color" onChange={event => updateRoomLight(selectedRoomLight.id, { color: Number.parseInt(event.target.value.slice(1), 16) })} /></label>
              {(["x", "y", "z"] as const).map((axis, index) => <label className="hm-environment-number-control" key={axis}><span>Position {axis.toUpperCase()}</span><Input type="number" step="0.1" value={selectedRoomLight.position[index]} aria-label={`Local light position ${axis}`} onChange={event => {
                const position: [number, number, number] = [...selectedRoomLight.position];
                const raw = Number(event.target.value);
                position[index] = index === 0 ? Math.max(-environment.room.halfWidth, Math.min(environment.room.halfWidth, raw))
                  : index === 1 ? Math.max(0, Math.min(30, raw))
                    : Math.max(environment.room.back, Math.min(environment.room.front, raw));
                updateRoomLight(selectedRoomLight.id, { position });
              }} /></label>)}
            </div>
            {([ { field: "intensity" as const, label: "Brightness", max: 20, step: 0.05 }, { field: "distance" as const, label: "Reach", max: 80, step: 0.1 }, { field: "decay" as const, label: "Falloff", max: 8, step: 0.1 }, { field: "nightBoost" as const, label: "Night glow", max: 8, step: 0.05 } ]).map(({ field, label, max, step }) => <label className="hm-environment-light-control" key={field}>
              <span>{label}<strong>{(selectedRoomLight[field] ?? 0).toFixed(2)}</strong></span><Slider min={field === "distance" || field === "decay" ? 0.1 : 0} max={max} step={step} value={[selectedRoomLight[field] ?? 0]} aria-label={label} onValueChange={values => updateRoomLight(selectedRoomLight.id, { [field]: Number(Array.isArray(values) ? values[0] : values) })} />
            </label>)}
            <div className="hm-environment-rotation"><span>Placement</span><AppButton size="icon-sm" variant="destructive" aria-label="Remove local light" title="Remove local light" onClick={() => removeRoomLight(selectedRoomLight.id)}><Trash2 aria-hidden="true" /></AppButton></div>
          </div> : null}
          <span className="hm-eyebrow">Night and warmth colors</span>
          <div className="hm-environment-color-controls" aria-label="Room lighting colors">
            {([
              { field: "moonDirect" as const, label: "Moonlight" },
              { field: "moonAmbient" as const, label: "Moon fill" },
              { field: "moonBounce" as const, label: "Moon bounce" },
              { field: "warmAmbient" as const, label: "Warm fill" },
              { field: "nightFoliage" as const, label: "Night foliage" },
              { field: "groundBounce" as const, label: "Ground bounce" },
            ]).map(({ field, label }) => <label className="hm-environment-color-control" key={field}>
              <span>{label}</span><Input type="color" value={colorValue(environment.lightingPalette[field])}
                aria-label={`${label} color`} onChange={(event) => updateLightingPalette(field,
                  Number.parseInt(event.target.value.slice(1), 16))} />
            </label>)}
          </div>
          <span className="hm-eyebrow">Lounge rug palette</span>
          <div className="hm-environment-color-controls" aria-label="Lounge rug colors">
            {([
              { field: "base" as const, label: "Rug base" },
              { field: "border" as const, label: "Rug border" },
              { field: "field" as const, label: "Rug field" },
              { field: "weaveLight" as const, label: "Light weave" },
              { field: "weaveDark" as const, label: "Dark weave" },
            ]).map(({ field, label }) => <label className="hm-environment-color-control" key={field}>
              <span>{label}</span><Input type="color" value={colorValue(environment.surfaces.loungeRug?.[field] ?? DEFAULT_LOUNGE_RUG_PALETTE[field])}
                aria-label={`${label} color`} onChange={event => updateLoungeRugPalette(field,
                  Number.parseInt(event.target.value.slice(1), 16))} />
            </label>)}
          </div>
          <span className="hm-eyebrow">Classic scene finishes</span>
          <div className="hm-environment-color-controls" aria-label="Classic scene finishes">
            {([
              { field: "floorBase" as const, label: "Floor base" },
              { field: "floorEdge" as const, label: "Floor edge" },
              { field: "trim" as const, label: "Window trim" },
            ]).map(({ field, label }) => <label className="hm-environment-color-control" key={field}>
              <span>{label}</span><Input type="color" value={colorValue(environment.gameScene.surfaces[field])}
                aria-label={`${label} color`} onChange={(event) => updateGameSceneSurface(field,
                  Number.parseInt(event.target.value.slice(1), 16))} />
            </label>)}
          </div>
          <span className="hm-eyebrow">Classic floor boards</span>
          <div className="hm-environment-color-controls" aria-label="Classic floor board colors">
            {environment.gameScene.surfaces.floorBoards.map((color, index) => <label className="hm-environment-color-control" key={index}>
              <span>Board {index + 1}</span><Input type="color" value={colorValue(color)} aria-label={`Classic floor board ${index + 1} color`}
                onChange={(event) => updateGameSceneFloorBoard(index, Number.parseInt(event.target.value.slice(1), 16))} />
            </label>)}
          </div>
          <span className="hm-eyebrow">Floor placement</span>
          <div className="hm-environment-floor-placement" aria-label="Floor surface recipes">
            {([ { scene: "live" as const, label: "Office floor" }, { scene: "classic" as const, label: "Classic floor" } ]).map(({ scene, label }) => {
              const recipe = scene === "live" ? environment.floor : environment.gameScene.floor;
              return <div className="hm-environment-number-control" key={scene}>
                <SelectField label={`${label} pattern`} value={recipe.pattern ?? "wood-plank"}
                  onValueChange={value => updateFloorPattern(scene, value as "wood-plank" | "square-tile")}
                  options={[{ value: "wood-plank", label: "Wood planks" }, { value: "square-tile", label: "Square tile" }]} />
                {recipe.pattern === "square-tile" ? <div className="hm-environment-floor-placement">
                  <label className="hm-environment-number-control"><span>Tile size</span><Input type="number" min="16" max="512" step="8"
                    value={recipe.tileSize?.[0] ?? 96} aria-label={`${label} tile size`}
                    onChange={event => updateTileRecipe(scene, "tileSize", Number(event.target.value))} /></label>
                  <label className="hm-environment-number-control"><span>Grout width</span><Input type="number" min="1" max="24" step="1"
                    value={recipe.groutWidth ?? 5} aria-label={`${label} grout width`}
                    onChange={event => updateTileRecipe(scene, "groutWidth", Number(event.target.value))} /></label>
                </div> : null}
              </div>;
            })}
          </div>
          <div className="hm-environment-floor-placement" aria-label="Floor placement heights">
            {([
              { scene: "live" as const, field: "planeY" as const, label: "Office floor" },
              { scene: "live" as const, field: "shadeY" as const, label: "Office floor shade" },
              { scene: "live" as const, field: "contactY" as const, label: "Office contact shadow" },
              { scene: "classic" as const, field: "planeY" as const, label: "Classic floor" },
              { scene: "classic" as const, field: "shadeY" as const, label: "Classic floor shade" },
              { scene: "classic" as const, field: "contactY" as const, label: "Classic contact shadow" },
            ]).map(({ scene, field, label }) => {
              const value = scene === "live" ? environment.floor[field] : environment.gameScene.floor[field];
              return <label className="hm-environment-number-control" key={`${scene}-${field}`}>
                <span>{label}</span><Input type="number" step="0.001" value={value}
                  aria-label={`${label} height`} onChange={(event) => updateFloorRecipe(scene, field, Number(event.target.value))} />
              </label>;
            })}
          </div>
        </div>
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Plants</strong><Badge variant="outline">{environment.plants.length}</Badge></div>
        <div className="hm-environment-prop-add">
          <SelectField label="Plant artwork" value={newPlantAssetId} onValueChange={setNewPlantAssetId} options={ENVIRONMENT_ASSET_REGISTRY.filter((asset) => asset.id === "plant-floor" || asset.id.startsWith("catalog:")).map((asset) => ({ value: asset.id, label: asset.id }))} />
          <AppButton size="sm" onClick={addPlant}><Plus aria-hidden="true" /> Add plant</AppButton>
        </div>
        {environment.plants.length ? <div className="hm-environment-sprite-list" aria-label="Placed plants">{environment.plants.map((plant) => <button type="button" key={plant.id} className={`hm-environment-sprite-row ${selectedPlantId === plant.id ? "is-selected" : ""}`} onClick={() => { setSelectedPlantId(plant.id); setSelectedDeskId(""); setSelectedLampId(null); setSelectedSpriteId(null); setSelectedCharacterId(null); }}>
          <span className="hm-environment-sprite-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{plant.assetId}</strong><small>{plant.id} · {plant.position.x.toFixed(1)}, {plant.position.z.toFixed(1)}</small></span>
        </button>)}</div> : <p className="hm-environment-props-empty">No plants in this room yet.</p>}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Floor lamps</strong><Badge variant="outline">{environment.floorLamps.length}</Badge></div>
        <div className="hm-environment-lamp-list" aria-label="Floor lamps">
          {environment.floorLamps.map((lamp) => <button type="button" key={lamp.id} className={`hm-environment-lamp-row ${selectedLampId === lamp.id ? "is-selected" : ""}`} onClick={() => { setSelectedLampId(lamp.id); setSelectedDeskId(""); setSelectedPlantId(null); setSelectedSpriteId(null); }}>
            <span className="hm-environment-lamp-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{lamp.id}</strong><small>{lamp.position.x.toFixed(1)}, {lamp.position.z.toFixed(1)}</small></span>
          </button>)}
        </div>
        <AppButton size="sm" variant="outline" onClick={addFloorLamp}><Plus aria-hidden="true" /> Add floor lamp</AppButton>
        {selectedLamp ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED FLOOR LAMP</span><strong>{selectedLamp.id}</strong><span>Position {selectedLamp.position.x.toFixed(2)}, {selectedLamp.position.z.toFixed(2)}</span>
          <div className="hm-environment-rotation"><span>Placement</span><AppButton size="icon-sm" variant="destructive" aria-label="Remove floor lamp" title="Remove floor lamp" onClick={() => removeFloorLamp(selectedLamp.id)}><Trash2 aria-hidden="true" /></AppButton></div>
        </div> : null}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Lounge rugs</strong><div className="hm-environment-inline-actions"><Badge variant="outline">{environment.loungeRugs.length}</Badge><AppButton size="sm" variant="outline" onClick={addLoungeRug}><Plus aria-hidden="true" /> Add rug</AppButton></div></div>
        {environment.loungeRugs.length ? <div className="hm-environment-rug-list" aria-label="Lounge rugs">{environment.loungeRugs.map(rug => <div className="hm-environment-rug-row" key={rug.id}>
          <span className="hm-environment-sprite-copy"><strong>{rug.id}</strong><small>Position {rug.position.x.toFixed(1)}, {rug.position.z.toFixed(1)}</small></span>
          <div className="hm-environment-rug-size" aria-label={`${rug.id} size`}>
            <span>W</span><AppButton size="icon-sm" variant="outline" aria-label={`Narrow ${rug.id}`} disabled={rug.size[0] <= 0.8} onClick={() => resizeLoungeRug(rug.id, 0, -0.2)}><Minus aria-hidden="true" /></AppButton><strong>{rug.size[0].toFixed(1)}</strong><AppButton size="icon-sm" variant="outline" aria-label={`Widen ${rug.id}`} disabled={rug.size[0] >= 8} onClick={() => resizeLoungeRug(rug.id, 0, 0.2)}><Plus aria-hidden="true" /></AppButton>
            <span>D</span><AppButton size="icon-sm" variant="outline" aria-label={`Shallow ${rug.id}`} disabled={rug.size[1] <= 0.6} onClick={() => resizeLoungeRug(rug.id, 1, -0.2)}><Minus aria-hidden="true" /></AppButton><strong>{rug.size[1].toFixed(1)}</strong><AppButton size="icon-sm" variant="outline" aria-label={`Deepen ${rug.id}`} disabled={rug.size[1] >= 6} onClick={() => resizeLoungeRug(rug.id, 1, 0.2)}><Plus aria-hidden="true" /></AppButton>
          </div>
          <AppButton size="icon-sm" variant="ghost" aria-label={`Remove ${rug.id}`} title={`Remove ${rug.id}`} onClick={() => removeLoungeRug(rug.id)}><Trash2 aria-hidden="true" /></AppButton>
        </div>)}</div> : <p className="hm-environment-props-empty">No rugs in this room yet. Add one, then drag it on the room plan.</p>}
        <div className="hm-environment-map-heading hm-environment-props-heading"><strong>Props</strong><Badge variant="outline">{allSpritePlacements.length}</Badge></div>
        <div className="hm-environment-prop-add"><SelectField label="Choose registered prop" value={newSpriteAssetId} onValueChange={setNewSpriteAssetId} options={ENVIRONMENT_ASSET_REGISTRY.map((asset) => ({ value: asset.id, label: asset.id }))} /><SelectField label="Add to scene" value={newSpriteScope} onValueChange={value => setNewSpriteScope(value as SpritePlacementScope)} options={[{ value: "shared", label: "Both scenes" }, { value: "classic", label: "Classic only" }]} /><AppButton size="sm" onClick={addSpritePlacement}><Plus aria-hidden="true" /> Add prop</AppButton></div>
        {allSpritePlacements.length ? <div className="hm-environment-sprite-list" aria-label="Placed props">{allSpritePlacements.map(({ sprite, scope }) => <button type="button" key={`${scope}:${sprite.id}`} className={`hm-environment-sprite-row ${selectedSpriteId === sprite.id && selectedSpriteScope === scope ? "is-selected" : ""}`} onClick={() => { setSelectedSpriteId(sprite.id); setSelectedSpriteScope(scope); setSelectedDeskId(""); setSelectedPlantId(null); }}>
          <span className="hm-environment-sprite-swatch" aria-hidden="true" /><span className="hm-environment-sprite-copy"><strong>{sprite.assetId}</strong><small>{scope === "classic" ? "Classic only · " : "Both scenes · "}{sprite.id} · {sprite.position[0].toFixed(1)}, {sprite.position[2].toFixed(1)}</small></span><span className="hm-environment-sprite-variant">{sprite.source === "catalog" ? "Art" : `v${sprite.variant ?? 0}`}</span>
        </button>)}</div> : <p className="hm-environment-props-empty">No props in this room yet.</p>}
        {selectedSprite ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED PROP</span><strong>{selectedSprite.id}</strong><span>{selectedSprite.assetId}{selectedSprite.source === "catalog" ? " · catalog artwork" : " · procedural sprite"}</span><span>Position {selectedSprite.position[0].toFixed(2)}, {selectedSprite.position[2].toFixed(2)}</span>
          <div className="hm-environment-rotation" aria-label="Prop appearance">
            <span>Size</span>
            <AppButton size="icon-sm" variant="outline" aria-label="Make prop smaller" title="Make prop smaller" disabled={selectedSprite.size[0] <= 0.15} onClick={() => resizeSprite(selectedSprite.id, -1)}><Minus aria-hidden="true" /></AppButton>
            <strong>{selectedSprite.size[0].toFixed(2)}×</strong>
            <AppButton size="icon-sm" variant="outline" aria-label="Make prop larger" title="Make prop larger" disabled={selectedSprite.size[0] >= 4} onClick={() => resizeSprite(selectedSprite.id, 1)}><Plus aria-hidden="true" /></AppButton>
            <AppButton size="sm" variant="outline" aria-label="Flip prop horizontally" title="Flip prop horizontally" onClick={() => flipSprite(selectedSprite.id)}><FlipHorizontal2 aria-hidden="true" /> Flip</AppButton>
            <AppButton size="icon-sm" variant="destructive" aria-label="Remove prop" title="Remove prop" onClick={() => removeSprite(selectedSprite.id)}><Trash2 aria-hidden="true" /></AppButton>
          </div>
          <div className="hm-environment-prop-add">
            <SelectField label="Scene action" value={selectedSprite.interaction?.affordance ?? ""} onValueChange={(value) => updateSpriteInteraction(selectedSprite.id, value)} options={[{ value: "", label: "No interaction" }, { value: "inspect", label: "Show info card" }, ...Object.entries(WORKSTATION_ACTIONS).map(([value, action]) => ({ value, label: action.label }))]} />
            {selectedSprite.interaction?.affordance === "inspect" ? <>
              <label className="hm-environment-prop-field">Card title<Input value={selectedSprite.interaction.title} onChange={event => {
                const value = event.target.value;
                const next = updateSpritePlacementsForScope(environmentRef.current, selectedSpriteScope, placements => placements.map(sprite => sprite.id === selectedSprite.id &&
                  sprite.interaction?.affordance === "inspect" ? { ...sprite, interaction: { ...sprite.interaction, title: value } } : sprite));
                setRoom(next); setPreviewEnvironment(next);
              }} /></label>
              <label className="hm-environment-prop-field">Card description<Textarea rows={3} value={selectedSprite.interaction.description} onChange={event => {
                const value = event.target.value;
                const next = updateSpritePlacementsForScope(environmentRef.current, selectedSpriteScope, placements => placements.map(sprite => sprite.id === selectedSprite.id &&
                  sprite.interaction?.affordance === "inspect" ? { ...sprite, interaction: { ...sprite.interaction, description: value } } : sprite));
                setRoom(next); setPreviewEnvironment(next);
              }} /></label>
            </> : selectedSprite.interaction ? <SelectField label="Connected desk" value={selectedSprite.interaction.deskId} onValueChange={(value) => updateSpriteInteractionDesk(selectedSprite.id, value)} options={environment.desks.map((desk) => ({ value: desk.id, label: `Desk ${desk.slot + 1} · ${desk.id}` }))} /> : null}
          </div>
          <div className="hm-environment-light-control">
            <span>Idle movement<strong>{selectedSprite.idleMotion ? "On" : "Off"}</strong></span>
            <Switch aria-label="Animate decorative prop" checked={!!selectedSprite.idleMotion}
              onCheckedChange={(checked) => updateSpritePlacement(selectedSprite.id, { idleMotion: checked
                ? selectedSprite.idleMotion ?? { bobAmplitude: 0.008, swayAmplitude: 0.004, speed: 0.7, phase: 0 }
                : undefined })} />
            <small>Subtle room-authored motion. Reduced-motion preferences keep props still.</small>
          </div>
          {selectedSprite.idleMotion ? <div className="hm-environment-light-controls">
            <label className="hm-environment-light-control">
              <span>Bob<strong>{selectedSprite.idleMotion.bobAmplitude.toFixed(3)}</strong></span>
              <Slider min={0} max={0.08} step={0.002} value={[selectedSprite.idleMotion.bobAmplitude]} aria-label="Prop bob amplitude"
                onValueChange={(values) => updateSpritePlacement(selectedSprite.id, { idleMotion: { ...selectedSprite.idleMotion!, bobAmplitude: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
            <label className="hm-environment-light-control">
              <span>Sway<strong>{selectedSprite.idleMotion.swayAmplitude.toFixed(3)}</strong></span>
              <Slider min={0} max={0.12} step={0.002} value={[selectedSprite.idleMotion.swayAmplitude]} aria-label="Prop sway amplitude"
                onValueChange={(values) => updateSpritePlacement(selectedSprite.id, { idleMotion: { ...selectedSprite.idleMotion!, swayAmplitude: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
            <label className="hm-environment-light-control">
              <span>Speed<strong>{selectedSprite.idleMotion.speed.toFixed(1)}×</strong></span>
              <Slider min={0.2} max={4} step={0.1} value={[selectedSprite.idleMotion.speed]} aria-label="Prop idle movement speed"
                onValueChange={(values) => updateSpritePlacement(selectedSprite.id, { idleMotion: { ...selectedSprite.idleMotion!, speed: Number(Array.isArray(values) ? values[0] : values) } })} />
            </label>
          </div> : null}
        </div> : null}
        {selectedPlant ? <div className="hm-environment-selection"><span className="hm-eyebrow">SELECTED PLANT</span><strong>{selectedPlant.id}</strong><span>Position {selectedPlant.position.x.toFixed(2)}, {selectedPlant.position.z.toFixed(2)}</span><span>{selectedPlant.assetId} · {selectedPlant.flipX ? "facing left" : "facing right"}</span>
          <div className="hm-environment-rotation" aria-label="Plant appearance">
            <span>Size</span>
            <AppButton size="icon-sm" variant="outline" aria-label="Make plant smaller" title="Make plant smaller" disabled={selectedPlant.size <= 0.35} onClick={() => resizePlant(selectedPlant.id, -1)}><Minus aria-hidden="true" /></AppButton>
            <strong>{selectedPlant.size.toFixed(2)}×</strong>
            <AppButton size="icon-sm" variant="outline" aria-label="Make plant larger" title="Make plant larger" disabled={selectedPlant.size >= 2.5} onClick={() => resizePlant(selectedPlant.id, 1)}><Plus aria-hidden="true" /></AppButton>
            <AppButton size="sm" variant="outline" aria-label="Flip plant horizontally" title="Flip plant horizontally" onClick={() => flipPlant(selectedPlant.id)}><FlipHorizontal2 aria-hidden="true" /> Flip</AppButton>
            <AppButton size="icon-sm" variant="destructive" aria-label="Remove plant" title="Remove plant" onClick={() => removePlant(selectedPlant.id)}><Trash2 aria-hidden="true" /></AppButton>
          </div>
        </div> : null}
      </aside>
    </div>
    <section className="hm-environment-renderer-proof"><div className="hm-environment-map-heading"><strong>Renderer preview</strong><SelectField label="Preview mode" value={previewMode} onValueChange={(value) => setPreviewMode(value as "live" | "game")} options={[{ value: "live", label: "Live office" }, { value: "game", label: "Classic scene" }]} /><span>Same world renderer · {formatClock(previewMinute)} · separate from the live office</span></div><WorldEnvironmentStage environment={previewEnvironment} previewMinute={previewMinute} mode={previewMode} /></section>
    {importIssue ? <Alert variant="destructive"><AlertTitle>Room import failed</AlertTitle><AlertDescription>{importIssue}</AlertDescription></Alert> : null}
    <footer className="hm-environment-footer"><span>Source</span><code>{importedFileName ?? (environment.id === WORKSTATION_ROTATION_FIXTURE.id ? "agent-inc/game/environment-content.ts" : `agent-inc/game/environments/${environment.id}.json`)}</code><span>·</span><span className={`hm-environment-save-state ${environmentDraftSaveState === "unavailable" ? "is-warning" : ""}`} role="status" aria-live="polite">{environmentDraftSaveState === "saving" ? "Saving draft…" : environmentDraftSaveState === "unavailable" ? "Draft not saved — download it to keep your changes." : "Draft autosaved"}</span><input ref={roomFileInput} type="file" accept=".json,application/json" hidden onChange={event => void importRoomPack(event.currentTarget.files?.[0])} /><AppButton size="sm" variant="outline" disabled={!roomHistoryState.canUndo} aria-label="Undo room edit" title="Undo (⌘Z / Ctrl+Z)" onClick={undoRoomEdit}><Undo2 aria-hidden="true" /> Undo</AppButton><AppButton size="sm" variant="outline" disabled={!roomHistoryState.canRedo} aria-label="Redo room edit" title="Redo (⌘⇧Z / Ctrl+Shift+Z)" onClick={redoRoomEdit}><Redo2 aria-hidden="true" /> Redo</AppButton><AppButton size="sm" variant="outline" onClick={() => roomFileInput.current?.click()}><Upload aria-hidden="true" /> Import room</AppButton><AppButton size="sm" variant="outline" onClick={resetLayout}>Reset layout</AppButton><AppButton size="sm" variant="outline" disabled={!!validationIssue || environment.id === WORKSTATION_ROTATION_FIXTURE.id} onClick={() => {
      // Make the latest edit visible to the office before it reads this
      // browser-local draft. Otherwise a quick click can activate the
      // previous version while the 350 ms autosave is still pending.
      flushEnvironmentDraftSave();
      try {
        window.localStorage.setItem(ACTIVE_ENVIRONMENT_KEY, environment.id);
        window.localStorage.setItem(ACTIVATE_ENVIRONMENT_KEY, `${environment.id}:${Date.now()}`);
      } catch { /* Direct same-tab activation below does not require storage. */ }
      // Storage events only reach other tabs. Notify the live office in this
      // tab too, so activation works in the same window when storage is blocked.
      window.dispatchEvent(new CustomEvent(ENVIRONMENT_ACTIVATION_EVENT, {
        detail: { id: environment.id, environment: environmentRef.current },
      }));
    }}>Use in office</AppButton><AppButton size="sm" variant="outline" onClick={() => void addEnvironmentPack()} disabled={!!validationIssue || savingEnvironmentPack}><Save aria-hidden="true" />{savingEnvironmentPack ? "Adding…" : "Add as environment"}</AppButton><AppButton size="sm" onClick={downloadDraft} disabled={!!validationIssue}>Download room draft</AppButton>{activationNotice && <span role="status">{activationNotice}</span>}{environmentPackNotice && <span role="status">{environmentPackNotice}</span>}</footer>
  </section>;
}

function ThreePreview({ textures, assetIds, background, cameraMode, zoom, exposure, lighting, shadows, orbit, onDragStart }: {
  textures: readonly THREE.Texture[]; assetIds: readonly PixelAssetId[]; background: Background; cameraMode: CameraMode;
  zoom: number; exposure: number; lighting: boolean; shadows: boolean; orbit: { yaw: number; pitch: number };
  onDragStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rootRef = useRef<THREE.Group | null>(null);
  const stageState = useRef({ background, cameraMode, zoom, exposure, lighting, shadows, orbit });
  stageState.current = { background, cameraMode, zoom, exposure, lighting, shadows, orbit };
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    const ambient = new THREE.HemisphereLight(0xf5ead4, 0x463d35, 2.3);
    const key = new THREE.DirectionalLight(0xffd7a4, 3.2);
    key.position.set(-3, 5, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5; key.shadow.camera.right = 5;
    key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
    scene.add(ambient, key);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0xc4a88a, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.03; floor.receiveShadow = true;
    scene.add(floor);
    const root = new THREE.Group(); scene.add(root);
    sceneRef.current = scene; rootRef.current = root;
    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element); resize();
    let frame = 0;
    const render = () => {
      frame = requestAnimationFrame(render);
      const state = stageState.current;
      const distance = state.zoom;
      const yaw = (state.cameraMode === "front" ? 0 : state.cameraMode === "isometric" ? 0.48 : 0.8) + state.orbit.yaw;
      const pitch = Math.max(-0.2, Math.min(0.8,
        (state.cameraMode === "office" ? 0.26 : 0.18) + state.orbit.pitch));
      const target = new THREE.Vector3(0, 0.8, 0);
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * distance,
        target.y + Math.sin(pitch) * distance,
        Math.cos(yaw) * Math.cos(pitch) * distance,
      );
      camera.lookAt(target);
      renderer.toneMappingExposure = state.exposure;
      ambient.intensity = state.lighting ? 1.9 : 0.75;
      key.intensity = state.lighting ? 2.5 : 0;
      key.castShadow = state.shadows;
      floor.visible = state.background === "stage";
      if (state.background === "cream") scene.background = new THREE.Color("#eee5d4");
      else if (state.background === "charcoal") scene.background = new THREE.Color("#20282b");
      else scene.background = null;
      renderer.render(scene, camera);
    };
    render();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) { object.geometry.dispose(); if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose()); else object.material.dispose(); }
      });
      sceneRef.current = null; rootRef.current = null;
      floor.geometry.dispose(); (floor.material as THREE.Material).dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose()); else object.material.dispose();
      }
    });
    root.clear();
    const spacing = textures.length > 1 ? 1.32 : 0;
    textures.forEach((map, index) => {
      const entry = getPixelAssetDefinition(assetIds[index] ?? assetIds[0]);
      const height = textures.length > 1 ? 1.22 : 1.75;
      const ratio = Math.min(1.7, Math.max(0.55, entry.width / entry.height));
      const mesh = PixelArtProp(root, map, (index - (textures.length - 1) / 2) * spacing, height / 2, 0,
        height * ratio, height, { castsShadow: true, alphaTest: 0.16 });
      mesh.receiveShadow = false;
    });
  }, [textures, assetIds]);
  return <div ref={host} className="hm-3d-canvas" onPointerDown={onDragStart} aria-label="Interactive 3D pixel asset preview" />;
}

function PlantReviewStage({ revision, lighting }: { revision: PlantRevision; lighting: PlantLighting }) {
  const host = useRef<HTMLDivElement>(null);
  const saveStage = () => {
    const canvas = host.current?.querySelector("canvas");
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `floor-plant-${revision}-${lighting}.png`;
    link.click();
  };
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(lighting === "dim" ? "#272a27" : "#d9d2c5");
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "low-power" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lighting === "neutral" ? 1 : lighting === "production" ? 1.16 : 0.68;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    element.appendChild(renderer.domElement);

    const floorMaterial = new THREE.MeshStandardMaterial({ color: lighting === "dim" ? 0x696158 : 0xbca88c, roughness: 1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.025;
    floor.receiveShadow = true;
    scene.add(floor);
    const ambient = new THREE.AmbientLight(lighting === "neutral" ? 0xf2eee5 : 0xe7d5dc,
      lighting === "neutral" ? 1.35 : lighting === "production" ? 0.75 : 0.3);
    const bounce = new THREE.HemisphereLight(lighting === "neutral" ? 0xe7e9df : 0xb6c9ce,
      lighting === "neutral" ? 0x79786f : 0x966c80, lighting === "neutral" ? 1.05 : lighting === "production" ? 0.9 : 0.32);
    const sun = new THREE.DirectionalLight(lighting === "neutral" ? 0xf4f0e7 : 0xffd9a2,
      lighting === "neutral" ? 1.4 : lighting === "production" ? 2.4 : 0.65);
    sun.position.set(2, 9, -24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4; sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.012;
    scene.add(ambient, bounce, sun);

    const foliage = createPixelAsset("plant-floor", 0);
    const pot = createPixelAsset("plant-pot", 0);
    const previous = revision === "plant-floor-v01" ? floorPlantV01Art() : null;
    const candidateFoliage = revision === "plant-floor-v02" ? floorPlantV02FoliageArt() : null;
    const candidatePot = revision === "plant-floor-v02" ? floorPlantV02PotArt() : null;
    const root = createFloorPlant(scene, 0, 0, 1, foliage, pot, {
      revision,
      ...(previous ? { candidateMap: previous } : {}),
      ...(candidateFoliage && candidatePot ? { candidateFoliageMap: candidateFoliage, candidatePotMap: candidatePot } : {}),
    });
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    // Production camera angle and FOV, translated closer for a single-object review.
    camera.position.set(0, 3.3, 3.94);
    camera.lookAt(0, 0.54, 0);

    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element); resize();
    return () => {
      observer.disconnect();
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      foliage.dispose(); pot.dispose(); previous?.dispose(); candidateFoliage?.dispose(); candidatePot?.dispose();
      floor.geometry.dispose(); floorMaterial.dispose();
      ambient.dispose(); bounce.dispose(); sun.dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [revision, lighting]);
  return <div className="hm-plant-stage-wrap"><div ref={host} className={`hm-plant-stage hm-plant-stage-${lighting}`} aria-label={`${revision} complete floor plant, ${lighting} lighting`} /><AppButton className="hm-stage-capture" onClick={saveStage}>Save stage PNG</AppButton></div>;
}

function baselinePlantPreviewUrl(): string {
  const foliage = createPixelAsset("plant-floor", 0);
  const pot = createPixelAsset("plant-pot", 0);
  const canvas = document.createElement("canvas");
  canvas.width = 96; canvas.height = 112;
  const context = canvas.getContext("2d");
  if (context) {
    context.imageSmoothingEnabled = false;
    context.drawImage(foliage.image as HTMLCanvasElement, 8, 0, 80, 80);
    context.drawImage(pot.image as HTMLCanvasElement, 32, 72, 32, 32);
  }
  const url = canvas.toDataURL("image/png");
  foliage.dispose(); pot.dispose();
  return url;
}

function PlantReview({ revision, onRevisionChange, lighting, onLightingChange }: {
  revision: PlantRevision; onRevisionChange: (revision: PlantRevision) => void;
  lighting: PlantLighting; onLightingChange: (lighting: PlantLighting) => void;
}) {
  const [mode, setMode] = useState<PlantReviewMode>("sprite");
  const [pixelScale, setPixelScale] = useState<1 | 4 | 8>(4);
  const baselineUrl = useMemo(baselinePlantPreviewUrl, []);
  const previousMap = useMemo(floorPlantV01Art, []);
  const previousUrl = useMemo(() => spriteUrl(previousMap), [previousMap]);
  const candidateMap = useMemo(floorPlantV02Art, []);
  const candidateUrl = useMemo(() => spriteUrl(candidateMap), [candidateMap]);
  useEffect(() => () => { previousMap.dispose(); candidateMap.dispose(); }, [previousMap, candidateMap]);
  const downloadRawSprite = () => {
    const source = revision === "baseline" ? baselineUrl : revision === "plant-floor-v01" ? previousUrl : candidateUrl;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const height = revision === "plant-floor-v02" ? 135 : 112;
      canvas.width = 96 * pixelScale; canvas.height = height * pixelScale;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `floor-plant-${revision}-${pixelScale}x.png`;
      link.click();
    };
    image.src = source;
  };
  const revisions: { id: PlantRevision; label: string; source: string; url: string }[] = [
    { id: "baseline", label: "Immutable baseline", source: "80 × 80 foliage + 32 × 32 planter texture", url: baselineUrl },
    { id: "plant-floor-v01", label: "Previous · v01", source: "96 × 112 complete cutout", url: previousUrl },
    { id: "plant-floor-v02", label: "Candidate · v02", source: "96 × 135 layered sprite", url: candidateUrl },
  ];
  const referenceTriptych = [
    { label: "A · North-star sprite", source: "74 × 135 supplied reference", url: "/design/reviews/floor-plant/reference-a-north-star-sprite.png" },
    { label: "B · Previous implementation", source: "96 × 112 v01 capture", url: "/design/reviews/floor-plant/previous-b-v01.png" },
    { label: "C · Revised candidate", source: "96 × 135 v02 · editable foliage + pot layers", url: candidateUrl },
  ];
  return <section className="hm-plant-review" aria-label="Floor plant review fixture">
    <header className="hm-plant-review-heading">
      <div><span className="hm-eyebrow">REVERSIBLE REVIEW · FLOOR PLANT</span><h2>Plant candidate · v02</h2>
        <p>Reconstructed from the supplied north-star sprite. Production remains on the baseline.</p></div>
      <span className="hm-review-status">WAITING FOR APPROVAL</span>
    </header>
    <div className="hm-plant-reference">
      <img src="/design/reviews/floor-plant/reference-floor-plant-01.png" alt="Reference crop: first floor plant in the sprite sheet" />
      <div><span className="hm-eyebrow">REFERENCE CROP</span><strong>Plants (floor) · first plant from left</strong>
        <small>public/design/sprite-sheet-reference.png · crop [474, 130, 548, 265]</small>
        <p>The foliage is now arranged as ten deliberate rounded clusters around a visible warm trunk. Its crown widens below a tapered top, with richer emeralds and concentrated gold light over a square ivory pot.</p>
        <a href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer">Open full sheet ↗</a>
      </div>
      <aside className="hm-plant-north-star"><span className="hm-eyebrow">OFFICE NORTH STAR</span><a href="/design/reviews/floor-plant/north-star-office.png" target="_blank" rel="noreferrer"><img src="/design/reviews/floor-plant/north-star-office.png" alt="North-star HappyMachines office scene" /></a><span>Use the floor plants at the office edges to judge canopy height, density, and scene scale.</span></aside>
    </div>
    <div className="hm-plant-review-toolbar">
      <div className="hm-view-tabs" role="tablist" aria-label="Plant review view">
        {(["sprite", "stage", "compare"] as const).map((item) => <AppButton key={item} role="tab" aria-selected={mode === item} className={mode === item ? "is-active" : ""} onClick={() => setMode(item)}>{item === "sprite" ? "Raw sprite" : item === "stage" ? "Complete plant" : "A/B/C compare"}</AppButton>)}
      </div>
      <div className="hm-review-options">
        {mode === "sprite" && <SelectField label="Nearest scale" value={pixelScale} onValueChange={(value) => setPixelScale(value as 1 | 4 | 8)} options={[{ value: 1, label: "Native 1×" }, { value: 4, label: "4× integer" }, { value: 8, label: "8× integer" }]} />}
        {mode === "stage" && <SelectField label="Lighting" value={lighting} onValueChange={(value) => onLightingChange(value as PlantLighting)} options={[{ value: "neutral", label: "Neutral inspection" }, { value: "production", label: "Production warm" }, { value: "dim", label: "Dim office" }]} />}
        {mode === "sprite" && <AppButton className="hm-small-action" onClick={downloadRawSprite}>Download selected sprite PNG</AppButton>}
        <span>{mode === "compare" ? "Same 96 × 135 frame · neutral display background" : mode === "sprite" && revision === "plant-floor-v02" ? "96 × 135 source pixels" : "1.52 world units high · floor pivot y=0"}</span>
      </div>
    </div>
    {mode === "sprite" && <div className="hm-plant-raw-grid">
      {revisions.map((item) => <AppButton key={item.id} className={`hm-plant-raw-card ${revision === item.id ? "is-selected" : ""}`} onClick={() => onRevisionChange(item.id)} aria-pressed={revision === item.id}>
        <span className="hm-plant-card-label">{item.label} <small>{item.source}</small></span>
        <span className="hm-plant-raw-image"><img src={item.url} width={96 * pixelScale} height={(item.id === "plant-floor-v02" ? 135 : 112) * pixelScale} style={{ width: 96 * pixelScale, height: (item.id === "plant-floor-v02" ? 135 : 112) * pixelScale, imageRendering: "pixelated" }} alt={`${item.label} at ${pixelScale}× nearest enlargement`} /></span>
        <small>{item.id === "plant-floor-v02" ? "96 × 135 layered sprite" : "96 × 112 comparison canvas"} · transparent background · {pixelScale}× nearest enlargement</small>
      </AppButton>)}
    </div>}
    {mode === "stage" && <div className="hm-plant-stage-review">
      <div className="hm-plant-revision-select" role="group" aria-label="Select plant revision">{revisions.map((item) => <AppButton key={item.id} className={revision === item.id ? "is-selected" : ""} onClick={() => onRevisionChange(item.id)} aria-pressed={revision === item.id}>{item.label}</AppButton>)}</div>
      <PlantReviewStage revision={revision} lighting={lighting} />
      <small>{lighting === "production" ? "Production light colors/intensities, tone mapping, alpha cutoff, and elevated office camera angle; camera distance is tightened to isolate the plant." : lighting === "dim" ? "Dim office light preset · same camera, floor, and cutout settings." : "Neutral inspection light · same camera, floor, and cutout settings."}</small>
    </div>}
    {mode === "compare" && <div className="hm-plant-abc-grid">{referenceTriptych.map((item) => <article key={item.label}>
      <strong>{item.label}</strong><small>{item.source}</small>
      <div className="hm-plant-abc-frame"><img src={item.url} alt={item.label} /></div>
    </article>)}</div>}
    <footer className="hm-plant-review-foot"><span>Material: lit alpha-tested cutout · α 0.2</span><span>Texture: sRGB · nearest min/mag · mipmaps off</span><span>Visible scene shadow follows sprite alpha · no baked floor shadow</span></footer>
  </section>;
}

function HD2DPlantStage({ lighting }: { lighting: "neutral" | "scene" }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let texture: THREE.Texture | null = null;
    let observer: ResizeObserver | null = null;
    let mesh: THREE.Mesh | null = null;
    let depthMaterial: THREE.Material | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#d9d2c5");
    // Keep the fixed-angle sprite nearly front-on so the WebGL previews match
    // the source PNG's apparent height while still revealing the ground plane.
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
    camera.position.set(0, 1.78, 2.66);
    camera.lookAt(0, 0.56, 0);
    const floorGeometry = new THREE.PlaneGeometry(3.4, 3.4);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: lighting === "scene" ? 0x9b755a : 0xd9d2c5, roughness: 1 });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    floor.receiveShadow = true;
    scene.add(floor);
    const ambient = new THREE.HemisphereLight(0xf4ead9, 0x675244, lighting === "scene" ? 1.05 : 1.6);
    const key = new THREE.DirectionalLight(lighting === "scene" ? 0xffd3a0 : 0xffffff, lighting === "scene" ? 2.15 : 1.25);
    key.position.set(-2.8, 6, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2;
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    scene.add(ambient, key);
    const render = () => {
      if (!renderer || disposed) return;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    void new THREE.TextureLoader().loadAsync(approvedSpriteUrl(hd2dFloorPlant)).then((loaded) => {
      if (disposed) { loaded.dispose(); return; }
      const image = loaded.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined;
      const width = image?.naturalWidth ?? image?.width;
      const height = image?.naturalHeight ?? image?.height;
      if (width !== hd2dFloorPlant.width || height !== hd2dFloorPlant.height) {
        loaded.dispose();
        throw new Error(`Review sprite loaded at ${width ?? "unknown"}×${height ?? "unknown"}; catalog says ${hd2dFloorPlant.width}×${hd2dFloorPlant.height}.`);
      }
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.magFilter = THREE.NearestFilter;
      loaded.minFilter = THREE.NearestFilter;
      loaded.generateMipmaps = false;
      loaded.anisotropy = 1;
      loaded.needsUpdate = true;
      texture = loaded;
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "low-power" });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = lighting === "scene" ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = lighting === "scene" ? 1.05 : 1;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      element.appendChild(renderer.domElement);
      const worldHeight = 1.52;
      const worldWidth = worldHeight * hd2dFloorPlant.width / hd2dFloorPlant.height;
      const [anchorX, anchorY] = hd2dFloorPlant.anchorPixels ?? [hd2dFloorPlant.width / 2, hd2dFloorPlant.height];
      mesh = PixelArtProp(scene, loaded,
        (0.5 - anchorX / hd2dFloorPlant.width) * worldWidth,
        (anchorY / hd2dFloorPlant.height - 0.5) * worldHeight,
        0, worldWidth, worldHeight,
        { lighting: lighting === "scene" ? "scene" : "neutral", castsShadow: true, alphaTest: 0.1 });
      depthMaterial = mesh.customDepthMaterial ?? null;
      observer = new ResizeObserver(render);
      observer.observe(element);
      render();
    }).catch((error: unknown) => {
      if (!disposed) console.error("Unable to load authored HD-2D proof asset", error);
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      if (mesh) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.customDepthMaterial?.dispose(); scene.remove(mesh); }
      texture?.dispose();
      floorGeometry.dispose(); floorMaterial.dispose(); ambient.dispose(); key.dispose();
      renderer?.dispose(); renderer?.domElement.remove();
    };
  }, [lighting]);
  return <div ref={host} className="hm-hd2d-stage" aria-label={`Authored floor plant rendered with ${lighting} lighting`} />;
}

function HD2DPlantProof() {
  const asset = hd2dFloorPlant;
  const assetUrl = approvedSpriteUrl(asset);
  return <section className="hm-plant-review hm-hd2d-proof" aria-label="Authored floor plant HD-2D proof">
    <header className="hm-plant-review-heading">
      <div><span className="hm-eyebrow">HD-2D PIPELINE · PROOF OF CONCEPT</span><h2>Floor plant 01</h2>
        <p>One untouched extracted PNG shown directly and through the shared world-sprite primitive.</p></div>
      <span className="hm-review-status">PRODUCTION SCENE UNCHANGED</span>
    </header>
    <div className="hm-hd2d-comparison">
      <article><strong>A · Original PNG</strong><small>{asset.width} × {asset.height} · native pixels</small>
        <div className="hm-hd2d-source"><img src={assetUrl} width={asset.width} height={asset.height} alt="Authored floor plant 01 source PNG" /></div>
      </article>
      <article><strong>B · Neutral WebGL</strong><small>Unlit source colors · nearest sampling</small><HD2DPlantStage lighting="neutral" /></article>
      <article><strong>C · Office-lit WebGL</strong><small>Warm key light · alpha-tested shadow caster</small><HD2DPlantStage lighting="scene" /></article>
    </div>
    <footer className="hm-plant-review-foot"><span>Source PNG and manifest preserved in public/assets/hd2d/happymachines-assets</span>
      <span>Native 94 × 130 texture · sRGB · nearest min/mag · mipmaps off · binary alpha</span>
      <span>World height 1.52 · manifest ground anchor · one plane</span></footer>
  </section>;
}

function Workbench() {
  const [activeGroup, setActiveGroup] = useState<string>("All assets");
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<PixelAssetId>("plant-floor");
  const [variant, setVariant] = useState(0);
  const [view, setView] = useState<View>("plant-review");
  const [background, setBackground] = useState<Background>("checker");
  const [cameraMode, setCameraMode] = useState<CameraMode>("isometric");
  const [zoom, setZoom] = useState(5.6);
  const [pixelScale, setPixelScale] = useState(6);
  const [exposure, setExposure] = useState(1.05);
  const [lighting, setLighting] = useState(true);
  const [shadows, setShadows] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const [composition, setComposition] = useState<PixelAssetId[]>(defaultComposition);
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);
  const [orbit, setOrbit] = useState({ yaw: 0, pitch: 0 });
  const [plantRevision, setPlantRevision] = useState<PlantRevision>("plant-floor-v02");
  const [plantLighting, setPlantLighting] = useState<PlantLighting>("neutral");
  const active = getPixelAssetDefinition(activeId);
  const animation = useMemo(() => activeId === "agent" ? createPixelAssetAnimation("agent", variant) : [], [activeId, variant]);
  const texture = useMemo(() => activeId === "agent" ? animation[frame % Math.max(1, animation.length)] : createPixelAsset(activeId, variant), [activeId, variant, animation, frame]);
  const alternate = useMemo(() => createPixelAsset(activeId, (variant + 1) % active.variants), [activeId, variant, active]);
  const compositionTextures = useMemo(() => composition.map((id) => createPixelAsset(id)), [composition]);
  const filtered = PIXEL_ASSET_REGISTRY.filter((entry) =>
    (activeGroup === "All assets" || entry.group === activeGroup) &&
    `${entry.name} ${entry.group} ${entry.description} ${entry.id}`.toLowerCase().includes(query.toLowerCase()));
  const textureUrl = spriteUrl(texture);
  const alternateUrl = spriteUrl(alternate);

  useEffect(() => {
    setVariant(0); setFrame(0);
  }, [activeId]);
  useEffect(() => {
    if (!playing || activeId !== "agent") return;
    const timer = window.setInterval(() => setFrame((value) => value + 1), 220);
    return () => window.clearInterval(timer);
  }, [playing, activeId]);
  useEffect(() => () => alternate.dispose(), [alternate]);
  useEffect(() => {
    if (activeId === "agent") return;
    return () => texture.dispose();
  }, [texture, activeId]);
  useEffect(() => () => animation.forEach((map) => map.dispose()), [animation]);
  useEffect(() => () => compositionTextures.forEach((map) => map.dispose()), [compositionTextures]);
  useEffect(() => {
    if (!dragPoint) return;
    const move = (event: PointerEvent) => {
      if (event.buttons === 0) { setDragPoint(null); return; }
      setOrbit((value) => ({
        yaw: value.yaw + (event.clientX - dragPoint.x) * 0.008,
        pitch: Math.max(-0.4, Math.min(0.55, value.pitch - (event.clientY - dragPoint.y) * 0.006)),
      }));
      setDragPoint({ x: event.clientX, y: event.clientY });
    };
    const up = () => setDragPoint(null);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [dragPoint]);

  const selectAsset = (id: PixelAssetId) => { setActiveId(id); setView(id === "plant-floor" ? "plant-review" : "sprite"); };
  const toggleComposition = (id: PixelAssetId) => setComposition((items) =>
    items.includes(id) ? items.filter((item) => item !== id) : [...items, id].slice(-7));
  const stageClass = `hm-preview-stage hm-bg-${background}`;
  const sourceWidth = activeId === "plant-floor" ? hd2dFloorPlant.width : active.width;
  const sourceHeight = activeId === "plant-floor" ? hd2dFloorPlant.height : active.height;
  const currentImage = <img className="hm-pixel-image" src={activeId === "plant-floor" ? approvedSpriteUrl(hd2dFloorPlant) : textureUrl} alt={`${active.name} at ${sourceWidth} by ${sourceHeight} pixels`} style={{ width: sourceWidth * pixelScale, height: sourceHeight * pixelScale }} />;
  const dragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragPoint({ x: event.clientX, y: event.clientY });
  };

  return <main className="hm-design" data-active-asset={activeId}>
    <header className="hm-design-header">
      <a className="hm-brand" href="/" aria-label="Return to HappyMachines office"><img src="/brand/happymachines-face-light.svg" alt="" /><span>HAPPY<span className="hm-brand-star">&gt;_*</span>MACHINES</span></a>
      <div className="hm-header-copy"><span className="hm-eyebrow">INTERNAL TOOL · VISUAL SYSTEM</span><h1>Asset workbench</h1></div>
      <div className="hm-build-badge"><i /> Shared production assets <span>{PIXEL_ASSET_REGISTRY.length} registered</span></div>
    </header>
    <div className="hm-workbench-layout">
      <aside className="hm-library">
        <div className="hm-library-head"><div><span className="hm-eyebrow">LIBRARY</span><h2>Environment assets</h2></div><span className="hm-count">{filtered.length}</span></div>
        <label className="hm-search"><span>⌕</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sprites" aria-label="Search sprites" /></label>
        <nav className="hm-groups" aria-label="Asset categories">{groups.map((group) => <AppButton key={group} variant={activeGroup === group ? "secondary" : "ghost"} aria-pressed={activeGroup === group} className={activeGroup === group ? "is-active" : ""} onClick={() => setActiveGroup(group)}>{group}<span>{group === "All assets" ? PIXEL_ASSET_REGISTRY.length : PIXEL_ASSET_REGISTRY.filter((entry) => entry.group === group).length}</span></AppButton>)}</nav>
        <div className="hm-asset-list">{filtered.map((entry) => <article key={entry.id} className={`hm-asset-row ${activeId === entry.id ? "is-selected" : ""}`}>
          <AppButton variant={activeId === entry.id ? "secondary" : "ghost"} className="hm-asset-select" onClick={() => selectAsset(entry.id)} aria-current={activeId === entry.id}>
            <span className="hm-thumb-wrap"><AssetThumb entry={entry} /></span>
            <span className="hm-asset-name"><strong>{entry.id === "plant-floor" ? "Floor plant 01" : entry.name}</strong><small>{entry.id === "plant-floor" ? "94 × 130 · Plants" : `${entry.width} × ${entry.height} · ${entry.group}`}</small></span>
          </AppButton>
          <AppButton variant="ghost" className={`hm-compose-add ${composition.includes(entry.id) ? "is-added" : ""}`} title={composition.includes(entry.id) ? "Remove from composition" : "Add to composition"} aria-label={composition.includes(entry.id) ? `Remove ${entry.name} from composition` : `Add ${entry.name} to composition`} onClick={() => toggleComposition(entry.id)}>{composition.includes(entry.id) ? "✓" : "+"}</AppButton>
        </article>)}{filtered.length === 0 && <p className="hm-library-empty" role="status">No assets match this search.</p>}</div>
        <div className="hm-library-footer"><span className="hm-live-dot" /> Changes appear in the shared asset source</div>
      </aside>
      <section className="hm-inspector">
        <div className="hm-asset-titlebar">
          <div className="hm-asset-heading"><span className="hm-eyebrow">{active.group.toUpperCase()} / {activeId === "plant-floor" ? "AUTHORED PNG · HD-2D" : active.implementation.toUpperCase()}</span><h2>{activeId === "plant-floor" ? "Floor plant 01" : active.name}</h2><p>{activeId === "plant-floor" ? "Approved extracted sprite with its original PNG and manifest preserved." : active.description}</p></div>
          {activeId !== "plant-floor" && <div className="hm-variant"><SelectField label="Variant" value={variant} onValueChange={(value) => { setVariant(value); setFrame(0); }} options={Array.from({ length: active.variants }, (_, i) => ({ value: i, label: `Variant ${String(i + 1).padStart(2, "0")}` }))} /></div>}
        </div>
        <div className="hm-toolbar">
          <div className="hm-view-tabs" role="tablist" aria-label="Preview mode">{(["sprite", "stage", "compare", "compose", ...(activeId === "plant-floor" ? ["plant-review" as const] : []), "environment"] as const).map((mode) => <AppButton key={mode} variant={view === mode ? "secondary" : "ghost"} role="tab" aria-selected={view === mode} className={view === mode ? "is-active" : ""} onClick={() => setView(mode)}>{mode === "sprite" ? "2D sprite" : mode === "stage" ? "3D stage" : mode === "compare" ? "Compare" : mode === "compose" ? "Composition" : mode === "plant-review" ? "HD-2D proof" : "Room layout"}</AppButton>)}</div>
          {view !== "environment" && activeId !== "plant-floor" && <div className="hm-toolbar-meta"><span>{active.width} × {active.height} px</span><code>NEAREST / NO MIPMAP</code></div>}
        </div>
        {view === "environment" ? <EnvironmentOverview /> : view === "plant-review" ? <HD2DPlantProof /> : <div className={stageClass}>
          {view === "sprite" && <div className="hm-sprite-view">{currentImage}<div className="hm-image-caption">Original sprite · {active.width} × {active.height} px</div></div>}
          {view === "stage" && <ThreePreview textures={[texture]} assetIds={[activeId]} background={background} cameraMode={cameraMode} zoom={zoom} exposure={exposure} lighting={lighting} shadows={shadows} orbit={orbit} onDragStart={dragStart} />}
          {view === "compare" && <div className="hm-compare-view"><div className="hm-compare-card"><span>SELECTED · VARIANT {variant + 1}</span>{currentImage}</div><div className="hm-compare-divider"><span>VS</span></div><div className="hm-compare-card"><span>ALTERNATE · VARIANT {(variant + 1) % active.variants + 1}</span><img className="hm-pixel-image" src={alternateUrl} alt="Alternate variant" style={{ width: active.width * pixelScale, height: active.height * pixelScale }} /></div></div>}
          {view === "compose" && <div className="hm-3d-view"><ThreePreview textures={compositionTextures} assetIds={composition} background="stage" cameraMode={cameraMode} zoom={zoom + Math.max(0, composition.length - 2) * 0.65} exposure={exposure} lighting={lighting} shadows={shadows} orbit={orbit} onDragStart={dragStart} /><div className="hm-compose-label">{composition.length} sprites · click + in the library to arrange a set</div></div>}
        </div>}
        <div className="hm-inspector-grid">
          <section className="hm-control-panel"><div className="hm-section-heading"><div><span className="hm-eyebrow">RENDER PREVIEW</span><h3>Inspection controls</h3></div><AppButton className="hm-small-action" onClick={() => { setBackground("checker"); setCameraMode("isometric"); setZoom(5.6); setExposure(1.05); setLighting(true); setShadows(true); }}>Reset</AppButton></div>
            <div className="hm-control-grid">
              <SelectField label="Background" value={background} onValueChange={(value) => setBackground(value as Background)} options={[{ value: "transparent", label: "Transparent" }, { value: "checker", label: "Checkerboard" }, { value: "cream", label: "Warm cream" }, { value: "charcoal", label: "Charcoal" }, { value: "stage", label: "Lit floor stage" }]} />
              <SelectField label="Camera" value={cameraMode} onValueChange={(value) => setCameraMode(value as CameraMode)} options={[{ value: "front", label: "Front" }, { value: "isometric", label: "Isometric" }, { value: "office", label: "Office view" }]} />
              <label className="hm-range">Pixel scale <span>{pixelScale}×</span><input type="range" min="3" max="12" value={pixelScale} onChange={(event) => setPixelScale(Number(event.target.value))} /></label>
              <label className="hm-range">3D zoom <span>{zoom.toFixed(1)}</span><input type="range" min="3.2" max="9" step="0.1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
              <label className="hm-range">Exposure <span>{exposure.toFixed(2)}</span><input type="range" min="0.45" max="1.8" step="0.05" value={exposure} onChange={(event) => setExposure(Number(event.target.value))} /></label>
              <div className="hm-toggles"><AppButton aria-pressed={lighting} onClick={() => setLighting(!lighting)}><i className={lighting ? "on" : ""} /> Lighting</AppButton><AppButton aria-pressed={shadows} onClick={() => setShadows(!shadows)}><i className={shadows ? "on" : ""} /> Shadows</AppButton>{activeId === "agent" && <AppButton aria-pressed={playing} onClick={() => setPlaying(!playing)}><i className={playing ? "on" : ""} /> {playing ? "Pause" : "Play"}</AppButton>}</div>
            </div>
          </section>
          <section className="hm-reference-panel"><div className="hm-section-heading"><div><span className="hm-eyebrow">ART DIRECTION</span><h3>Sprite sheet reference</h3></div><a href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer">Open ↗</a></div><a className="hm-reference-image" href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer"><img src="/design/sprite-sheet-reference.png" alt="HappyMachines environment sprite sheet reference" /></a><p>Use the approved sheet to check pixel density, silhouette and palette consistency.</p></section>
        </div>
        <footer className="hm-source-footer"><span>SHARED SOURCE</span><code>agent-inc/game/asset-registry.ts</code><span className="hm-footer-sep">·</span><span>PRODUCTION PRIMITIVE</span><code>PixelArtProp</code></footer>
      </section>
    </div>
  </main>;
}

export function mountDesignWorkbench(root: HTMLElement) {
  document.documentElement.classList.add("hm-design-document");
  createRoot(root).render(<Workbench />);
}
