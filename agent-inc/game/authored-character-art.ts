import * as THREE from "three";
import type { CharacterPose, Facing } from "./sprite-art";
import { animationFrameAt, type AnimationClip } from "./animation";
import { loadSpriteSheet, validateSpriteSheetGrid, type SpriteSheetFrames, type SpriteSheetGrid } from "./sprite-sheet";
import { SPRITE_CATALOG } from "./sprite-catalog.generated";

const facings: readonly Facing[] = ["left", "right", "away"];
const characterPoses: readonly CharacterPose[] = ["idle", "stepA", "stepB", "working", "coffee", "sitting"];

/** Authored sprite coordinates for the three facings used by the office camera. */
export type DirectionalSpriteCoordinates = Record<Facing, { row: number; column: number }>;
export type AuthoredSpriteClip = {
  row: number;
  columns: readonly number[];
  framesPerSecond: number;
  loop: boolean;
  pingPong?: boolean;
};
export type AuthoredCharacterActivity = "celebrating";
export type AuthoredActivityClipSheet = {
  assetId?: string;
  source?: string;
  grid: SpriteSheetGrid;
  clips: Partial<Record<Facing, AuthoredSpriteClip>>;
};

/** Data needed to turn authored sheets into character animation clips. */
export type AuthoredCharacterArtDefinition = {
  render: { width: number; height: number; y: number; z: number };
  idle: {
    assetId?: string;
    source?: string;
    grid: SpriteSheetGrid;
    frames: DirectionalSpriteCoordinates;
    /** Optional standing frame facing the viewer, for non-office surfaces. */
    front?: { row: number; column: number };
    /** Optional working/seated pose overrides from the same authored atlas. */
    poses?: Partial<Record<CharacterPose, DirectionalSpriteCoordinates>>;
    /** Optional subtle idle motion, authored per facing from the same sheet. */
    clips?: Partial<Record<Facing, AuthoredSpriteClip>>;
  };
  /** Optional multi-frame clips for named poses, authored in the idle sheet grid. */
  poseClips?: Partial<Record<CharacterPose, Partial<Record<Facing, AuthoredSpriteClip>>>>;
  /** Optional event clips stored in their own reviewed sheet. */
  activityClips?: Partial<Record<AuthoredCharacterActivity, AuthoredActivityClipSheet>>;
  /** Standing-only sheets keep their idle frame while moving or performing unsupported poses. */
  staticFallback?: "standing";
  walking?: {
    assetId?: string;
    source?: string;
    grid: SpriteSheetGrid;
    rows: Record<Facing, number>;
    columns: readonly number[];
    framesPerSecond: number;
    loop: boolean;
  };
};

export type AuthoredCharacterArt = {
  render: AuthoredCharacterArtDefinition["render"];
  idle: Record<Facing, THREE.CanvasTexture>;
  front?: THREE.CanvasTexture;
  poses: Partial<Record<CharacterPose, Record<Facing, THREE.CanvasTexture>>>;
  idleClips: Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>;
  poseClips: Partial<Record<CharacterPose, Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>>>;
  activityClips: Partial<Record<AuthoredCharacterActivity, Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>>>;
  walking: Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>;
  dispose: () => void;
};

/** Minimal renderer-neutral frame shape used to choose the current authored pose. */
export type CharacterArtworkFrames<TFrame> = {
  idle: Record<Facing, TFrame>;
  poses: Partial<Record<CharacterPose, Record<Facing, TFrame>>>;
  idleClips: Partial<Record<Facing, AnimationClip<TFrame>>>;
  poseClips: Partial<Record<CharacterPose, Partial<Record<Facing, AnimationClip<TFrame>>>>>;
  activityClips?: Partial<Record<AuthoredCharacterActivity, Partial<Record<Facing, AnimationClip<TFrame>>>>>;
  walking: Partial<Record<Facing, AnimationClip<TFrame>>>;
};

/** Resolve the authored frame for one harness state, keeping all timing presentational. */
export function authoredCharacterFrameAt<TFrame>(art: CharacterArtworkFrames<TFrame>,
  motionState: "idle" | "moving" | "thinking" | "working" | "blocked", pose: CharacterPose,
  facing: Facing, elapsedSeconds: number, phaseOffset: number, reducedMotion: boolean,
  activity?: AuthoredCharacterActivity): TFrame {
  const walking = motionState === "moving" ? art.walking[facing] : undefined;
  if (walking?.frames.length) return animationFrameAt(walking, elapsedSeconds, phaseOffset, reducedMotion);
  const activityClip = activity ? art.activityClips?.[activity]?.[facing] : undefined;
  if (activityClip?.frames.length) return animationFrameAt(activityClip, elapsedSeconds, phaseOffset, reducedMotion);
  const poseClip = art.poseClips[pose]?.[facing];
  if (poseClip?.frames.length) return animationFrameAt(poseClip, elapsedSeconds, phaseOffset, reducedMotion);
  const idleClip = motionState === "idle" ? art.idleClips[facing] : undefined;
  if (idleClip?.frames.length) return animationFrameAt(idleClip, elapsedSeconds, phaseOffset, reducedMotion);
  const authoredPose = art.poses[pose]?.[facing];
  if (authoredPose !== undefined) return authoredPose;
  return art.idle[facing];
}

export function pingPongFrames<TFrame>(frames: readonly TFrame[]): TFrame[] {
  return frames.length > 2 ? [...frames, ...frames.slice(1, -1).reverse()] : [...frames];
}

function safeAssetPath(path: string): boolean {
  return path.startsWith("/assets/hd2d/") && !path.includes("..") && !path.includes("\\");
}

type CatalogSprite = { id: string; file: string; width: number; height: number;
  status?: string; sceneBehavior?: string; sceneEligible?: boolean;
  frameGrid?: { frameWidth: number; frameHeight: number; columns: number; rows: number } };
const spriteById = new Map<string, CatalogSprite>((SPRITE_CATALOG as readonly CatalogSprite[]).map(asset => [asset.id, asset]));
const spriteRoot = "/assets/hd2d/happymachines-assets/";

function sourceFor(sheet: { assetId?: string; source?: string; grid: SpriteSheetGrid }, label: string): string {
  if (sheet.assetId && sheet.source) {
    throw new RangeError(`Authored ${label} sheet must use either a catalog asset ID or a local path, not both.`);
  }
  if (sheet.assetId) {
    const asset = spriteById.get(sheet.assetId);
    if (!asset || asset.status !== "approved for authored character packs" ||
        asset.sceneBehavior !== "character-sheet" || asset.sceneEligible !== true) {
      throw new RangeError(`Authored ${label} sheet must reference an approved, scene-eligible character sprite in the asset catalog.`);
    }
    if (asset.width !== sheet.grid.frameWidth * sheet.grid.columns ||
        asset.height !== sheet.grid.frameHeight * sheet.grid.rows) {
      throw new RangeError(`Authored ${label} sheet dimensions do not match asset ${sheet.assetId}.`);
    }
    if (!asset.frameGrid || asset.frameGrid.frameWidth !== sheet.grid.frameWidth ||
        asset.frameGrid.frameHeight !== sheet.grid.frameHeight || asset.frameGrid.columns !== sheet.grid.columns ||
        asset.frameGrid.rows !== sheet.grid.rows) {
      throw new RangeError(`Authored ${label} sheet frame grid does not match asset ${sheet.assetId}.`);
    }
    return `${spriteRoot}${asset.file}`;
  }
  // Keep the original local-path contract working for existing content while
  // new authored packs move to reviewed, manifest-backed asset IDs.
  if (sheet.source && safeAssetPath(sheet.source)) return sheet.source;
  throw new RangeError(`Authored ${label} sheet must reference an approved asset ID or a local HD-2D asset path.`);
}

function validateCoordinates(grid: SpriteSheetGrid, coordinates: DirectionalSpriteCoordinates): void {
  for (const facing of facings) {
    const point = coordinates[facing];
    if (!point || !Number.isInteger(point.row) || !Number.isInteger(point.column) ||
        point.row < 0 || point.row >= grid.rows || point.column < 0 || point.column >= grid.columns) {
      throw new RangeError(`Authored ${facing} sprite coordinates are outside the declared frame grid.`);
    }
  }
}

export function validateAuthoredCharacterArt(definition: AuthoredCharacterArtDefinition): void {
  if (!definition || typeof definition !== "object") throw new RangeError("Authored character art definition is required.");
  const idle = definition.idle;
  const walking = definition.walking;
  const render = definition.render;
  if (!render || !Number.isFinite(render.width) || render.width <= 0 || !Number.isFinite(render.height) || render.height <= 0 ||
      !Number.isFinite(render.y) || !Number.isFinite(render.z) ||
      !idle || !idle.grid || !idle.frames ||
      (walking && (!walking.grid || !walking.rows || typeof walking.rows !== "object")) ||
      (walking ? definition.staticFallback !== undefined : definition.staticFallback !== "standing")) {
    throw new RangeError("Authored character sheets need valid sprite grids and frame maps.");
  }
  validateSpriteSheetGrid(idle.grid);
  sourceFor(idle, "idle");
  if (walking) {
    validateSpriteSheetGrid(walking.grid);
    sourceFor(walking, "walking");
  } else if (idle.poses !== undefined || idle.clips !== undefined ||
      definition.poseClips !== undefined || definition.activityClips !== undefined) {
    throw new RangeError("Standing-only character art cannot define authored action poses or animation clips.");
  }
  validateCoordinates(idle.grid, idle.frames);
  if (idle.front && (!Number.isInteger(idle.front.row) || !Number.isInteger(idle.front.column) ||
      idle.front.row < 0 || idle.front.row >= idle.grid.rows ||
      idle.front.column < 0 || idle.front.column >= idle.grid.columns)) {
    throw new RangeError("Authored front sprite coordinates are outside the declared frame grid.");
  }
  if (idle.poses !== undefined) {
    if (!idle.poses || typeof idle.poses !== "object" || Array.isArray(idle.poses) ||
        Object.keys(idle.poses).some(pose => !characterPoses.includes(pose as CharacterPose))) {
      throw new RangeError("Authored pose frames must use supported character pose names.");
    }
    for (const [pose, coordinates] of Object.entries(idle.poses)) {
      if (!coordinates) throw new RangeError(`Authored pose ${pose} is missing its directional frame map.`);
      validateCoordinates(idle.grid, coordinates);
    }
  }
  if (idle.clips !== undefined) {
    if (!idle.clips || typeof idle.clips !== "object" || Array.isArray(idle.clips)) {
      throw new RangeError("Authored idle clips must be a facing-to-clip map.");
    }
    for (const facing of facings) {
      const clip = idle.clips[facing];
      if (clip === undefined) continue;
      if (!clip || !Number.isInteger(clip.row) || clip.row < 0 || clip.row >= idle.grid.rows ||
          !Array.isArray(clip.columns) || clip.columns.length === 0 || clip.columns.length > 16 ||
          clip.columns.some(column => !Number.isInteger(column) || column < 0 || column >= idle.grid.columns) ||
          new Set(clip.columns).size !== clip.columns.length ||
          !Number.isFinite(clip.framesPerSecond) || clip.framesPerSecond <= 0 || typeof clip.loop !== "boolean" ||
          (clip.pingPong !== undefined && typeof clip.pingPong !== "boolean")) {
        throw new RangeError(`Authored idle clip for ${facing} must have a valid row, unique columns, positive frame rate, and loop setting.`);
      }
    }
    if (Object.keys(idle.clips).some(facing => !facings.includes(facing as Facing))) {
      throw new RangeError("Authored idle clips can only define supported facings.");
    }
  }
  if (definition.poseClips !== undefined) {
    const poseClips = definition.poseClips;
    if (!poseClips || typeof poseClips !== "object" || Array.isArray(poseClips) ||
        Object.keys(poseClips).some(pose => !characterPoses.includes(pose as CharacterPose))) {
      throw new RangeError("Authored pose clips must map supported character poses to directional clips.");
    }
    for (const [pose, clips] of Object.entries(poseClips) as [CharacterPose, Partial<Record<Facing, AuthoredSpriteClip>>][]) {
      if (!clips || typeof clips !== "object" || Array.isArray(clips) ||
          Object.keys(clips).some(facing => !facings.includes(facing as Facing))) {
        throw new RangeError(`Authored ${pose} clips must only define supported facings.`);
      }
      for (const [facing, clip] of Object.entries(clips) as [Facing, AuthoredSpriteClip][]) {
        if (!clip || !Number.isInteger(clip.row) || clip.row < 0 || clip.row >= idle.grid.rows ||
            !Array.isArray(clip.columns) || clip.columns.length === 0 || clip.columns.length > 16 ||
            clip.columns.some(column => !Number.isInteger(column) || column < 0 || column >= idle.grid.columns) ||
            new Set(clip.columns).size !== clip.columns.length ||
            !Number.isFinite(clip.framesPerSecond) || clip.framesPerSecond <= 0 || typeof clip.loop !== "boolean" ||
            (clip.pingPong !== undefined && typeof clip.pingPong !== "boolean")) {
          throw new RangeError(`Authored ${pose} clip for ${facing} must have a valid row, unique columns, positive frame rate, and loop setting.`);
        }
      }
    }
  }
  if (definition.activityClips !== undefined) {
    const activityClips = definition.activityClips;
    if (!activityClips || typeof activityClips !== "object" || Array.isArray(activityClips) ||
        Object.keys(activityClips).some(activity => activity !== "celebrating")) {
      throw new RangeError("Authored activity clips must use supported visual activity names.");
    }
    for (const [activity, sheet] of Object.entries(activityClips) as
      [AuthoredCharacterActivity, AuthoredActivityClipSheet][]) {
      if (!sheet || typeof sheet !== "object" || !sheet.grid || !sheet.clips ||
          typeof sheet.clips !== "object" || Array.isArray(sheet.clips)) {
        throw new RangeError(`Authored ${activity} activity sheet needs a grid and facing clips.`);
      }
      validateSpriteSheetGrid(sheet.grid);
      sourceFor(sheet, `${activity} activity`);
      if (Object.keys(sheet.clips).some(facing => !facings.includes(facing as Facing))) {
        throw new RangeError(`Authored ${activity} clips must only define supported facings.`);
      }
      for (const [facing, clip] of Object.entries(sheet.clips) as [Facing, AuthoredSpriteClip][]) {
        if (!clip || !Number.isInteger(clip.row) || clip.row < 0 || clip.row >= sheet.grid.rows ||
            !Array.isArray(clip.columns) || clip.columns.length === 0 || clip.columns.length > 16 ||
            clip.columns.some(column => !Number.isInteger(column) || column < 0 || column >= sheet.grid.columns) ||
            new Set(clip.columns).size !== clip.columns.length ||
            !Number.isFinite(clip.framesPerSecond) || clip.framesPerSecond <= 0 || typeof clip.loop !== "boolean" ||
            (clip.pingPong !== undefined && typeof clip.pingPong !== "boolean")) {
          throw new RangeError(`Authored ${activity} clip for ${facing} must have a valid row, unique columns, positive frame rate, and loop setting.`);
        }
      }
    }
  }
  if (walking) {
    for (const facing of facings) {
      if (!Number.isInteger(walking.rows[facing]) || walking.rows[facing] < 0 || walking.rows[facing] >= walking.grid.rows) {
        throw new RangeError(`Authored walking row for ${facing} is outside the declared frame grid.`);
      }
    }
    if (!Array.isArray(walking.columns) || walking.columns.length === 0 ||
        walking.columns.some(column => !Number.isInteger(column) || column < 0 || column >= walking.grid.columns) ||
        new Set(walking.columns).size !== walking.columns.length ||
        !Number.isFinite(walking.framesPerSecond) || walking.framesPerSecond <= 0 || typeof walking.loop !== "boolean") {
      throw new RangeError("Authored walking clip must have unique valid columns, a positive frame rate, and a loop setting.");
    }
  }
}

function cell(sheet: SpriteSheetFrames, row: number, column: number): THREE.CanvasTexture {
  const texture = sheet.frames[row]?.[column];
  if (!texture) throw new RangeError(`Sprite frame [${row}, ${column}] is missing from its loaded sheet.`);
  return texture;
}

/**
 * Load approved character sheets and their declared authored clips. The caller
 * owns the returned textures and must call dispose().
 */
export async function loadAuthoredCharacterArt(definition: AuthoredCharacterArtDefinition): Promise<AuthoredCharacterArt> {
  validateAuthoredCharacterArt(definition);
  const activityEntries = Object.entries(definition.activityClips ?? {}) as
    [AuthoredCharacterActivity, AuthoredActivityClipSheet][];
  const loads = [
    loadSpriteSheet(sourceFor(definition.idle, "idle"), definition.idle.grid),
    ...(definition.walking ? [loadSpriteSheet(sourceFor(definition.walking, "walking"), definition.walking.grid)] : []),
    ...activityEntries.map(([activity, sheet]) =>
      loadSpriteSheet(sourceFor(sheet, `${activity} activity`), sheet.grid)),
  ];
  const sheetResults = await Promise.allSettled(loads);
  const idleResult = sheetResults[0]!;
  const walkingResult = definition.walking ? sheetResults[1] : undefined;
  const activityResults = sheetResults.slice(definition.walking ? 2 : 1);
  const failedResult = sheetResults.find(result => result.status === "rejected");
  if (failedResult?.status === "rejected") {
    for (const result of sheetResults) if (result.status === "fulfilled") result.value.dispose();
    throw failedResult.reason;
  }
  if (idleResult.status !== "fulfilled" || walkingResult?.status === "rejected") {
    throw new Error("Could not load authored character art.");
  }
  const idleSheet = idleResult.value;
  const walkingSheet = walkingResult?.status === "fulfilled" ? walkingResult.value : undefined;
  const activitySheets = new Map(activityEntries.map(([activity], index) =>
    [activity, activityResults[index]!.status === "fulfilled" ? activityResults[index]!.value : undefined] as const));
  const dispose = () => {
    idleSheet.dispose();
    walkingSheet?.dispose();
    for (const sheet of activitySheets.values()) sheet?.dispose();
  };
  try {
    const idle = Object.fromEntries(facings.map(facing => {
      const { row, column } = definition.idle.frames[facing];
      return [facing, cell(idleSheet, row, column)];
    })) as Record<Facing, THREE.CanvasTexture>;
    const poses: Partial<Record<CharacterPose, Record<Facing, THREE.CanvasTexture>>> = {};
    for (const [pose, coordinates] of Object.entries(definition.idle.poses ?? {}) as [CharacterPose, DirectionalSpriteCoordinates][]) {
      poses[pose] = Object.fromEntries(facings.map(facing => {
        const { row, column } = coordinates[facing];
        return [facing, cell(idleSheet, row, column)];
      })) as Record<Facing, THREE.CanvasTexture>;
    }
    const idleClips: Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>> = {};
    for (const facing of facings) {
      const clip = definition.idle.clips?.[facing];
      if (!clip) continue;
      idleClips[facing] = {
        frames: clip.pingPong ? pingPongFrames(clip.columns.map(column => cell(idleSheet, clip.row, column))) :
          clip.columns.map(column => cell(idleSheet, clip.row, column)),
        framesPerSecond: clip.framesPerSecond,
        loop: clip.loop,
      };
    }
    const poseClips: AuthoredCharacterArt["poseClips"] = {};
    for (const [pose, clips] of Object.entries(definition.poseClips ?? {}) as
      [CharacterPose, Partial<Record<Facing, AuthoredSpriteClip>>][]) {
      poseClips[pose] = Object.fromEntries(Object.entries(clips).map(([facing, clip]) => [facing, {
        frames: clip!.pingPong ? pingPongFrames(clip!.columns.map(column => cell(idleSheet, clip!.row, column))) :
          clip!.columns.map(column => cell(idleSheet, clip!.row, column)),
        framesPerSecond: clip!.framesPerSecond,
        loop: clip!.loop,
      }])) as Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>;
    }
    const activityClips: AuthoredCharacterArt["activityClips"] = {};
    for (const [activity, sheetDefinition] of activityEntries) {
      const sheet = activitySheets.get(activity);
      if (!sheet) throw new RangeError(`Authored ${activity} activity sheet did not load.`);
      activityClips[activity] = Object.fromEntries(Object.entries(sheetDefinition.clips).map(([facing, clip]) => [facing, {
        frames: clip!.pingPong ? pingPongFrames(clip!.columns.map(column => cell(sheet, clip!.row, column))) :
          clip!.columns.map(column => cell(sheet, clip!.row, column)),
        framesPerSecond: clip!.framesPerSecond,
        loop: clip!.loop,
      }])) as Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>>;
    }
    const walking: Partial<Record<Facing, AnimationClip<THREE.CanvasTexture>>> = {};
    if (definition.walking && walkingSheet) {
      for (const facing of facings) {
        walking[facing] = {
          frames: definition.walking.columns.map(column => cell(walkingSheet, definition.walking!.rows[facing], column)),
          framesPerSecond: definition.walking.framesPerSecond,
          loop: definition.walking.loop,
        };
      }
    }
    return {
      render: definition.render,
      idle,
      front: definition.idle.front && cell(idleSheet, definition.idle.front.row, definition.idle.front.column),
      poses,
      idleClips,
      poseClips,
      activityClips,
      walking,
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
