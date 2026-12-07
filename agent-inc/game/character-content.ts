import type { CharacterPose, Facing } from "./sprite-art";
import { animationFrameAt, type AnimationClip } from "./animation";
import { validateAuthoredCharacterArt, type AuthoredCharacterArtDefinition } from "./authored-character-art";
import { CHARACTER_APPEARANCE_PACK_CONTENTS, CHARACTER_DEFINITION_PACK_CONTENTS } from "./character-packs.generated";

export type CharacterPalette = {
  coat: string; shade: string; deep: string; hair: string; hairLight: string;
  skin: string; skinLight: string; accent: string;
};

/** Authored appearance data; renderers consume these colors without owning character identity. */
export type CharacterAppearanceDefinition = {
  id: string;
  version: 1;
  silhouette: "short" | "long" | "curly" | "headband";
  palette: CharacterPalette;
};

export type CharacterAppearancePack = { id: string; version: 1; appearances: readonly CharacterAppearanceDefinition[] };

export type CharacterActivityMotion = Record<"thinking" | "working" | "blocked", {
  bobAmplitude: number;
  swayAmplitude: number;
  speed: number;
  tiltAmplitude: number;
}>;

/** Compatibility value used when older character packs omit classic-scene idle motion. */
export const DEFAULT_CLASSIC_BOB_AMPLITUDE = 0.085;
export const DEFAULT_SEATED_BOB_AMPLITUDE = 0.01;
export const DEFAULT_SEATED_SWAY_AMPLITUDE = 0.007;
export const DEFAULT_IDLE_SWAY_SPEED = 1.05;

/** Version-1 character packs without authored activity motion keep their old still-work appearance. */
export const DEFAULT_CHARACTER_ACTIVITY_MOTION: CharacterActivityMotion = {
  thinking: { bobAmplitude: 0, swayAmplitude: 0, speed: 0, tiltAmplitude: 0 },
  working: { bobAmplitude: 0, swayAmplitude: 0, speed: 0, tiltAmplitude: 0 },
  blocked: { bobAmplitude: 0, swayAmplitude: 0, speed: 0, tiltAmplitude: 0 },
};

const defaultAppearancePackId = "happymachines.coworker-appearances";
export const CHARACTER_APPEARANCE_PACKS: readonly CharacterAppearancePack[] = CHARACTER_APPEARANCE_PACK_CONTENTS
  .map(loadCharacterAppearancePack).sort((left, right) => left.id === defaultAppearancePackId ? -1 :
    right.id === defaultAppearancePackId ? 1 : left.id.localeCompare(right.id));
if (new Set(CHARACTER_APPEARANCE_PACKS.map(pack => pack.id)).size !== CHARACTER_APPEARANCE_PACKS.length) {
  throw new RangeError("Character appearance pack IDs must be unique.");
}
/** Keep the original saved-person order stable, then append new authored packs by ID. */
export const COWORKER_APPEARANCE_PACK = CHARACTER_APPEARANCE_PACKS.find(pack => pack.id === defaultAppearancePackId);
if (!COWORKER_APPEARANCE_PACK) throw new RangeError(`Missing required appearance pack ${defaultAppearancePackId}.`);
export const COWORKER_APPEARANCES: readonly CharacterAppearanceDefinition[] = CHARACTER_APPEARANCE_PACKS
  .flatMap(pack => pack.appearances);

export function characterAppearanceFor(index: number): CharacterAppearanceDefinition {
  const safeIndex = Number.isFinite(index) ? Math.trunc(index) : 0;
  const normalizedIndex = ((safeIndex % COWORKER_APPEARANCES.length) + COWORKER_APPEARANCES.length) % COWORKER_APPEARANCES.length;
  return COWORKER_APPEARANCES[normalizedIndex];
}

export function characterAppearanceById(id: string): CharacterAppearanceDefinition {
  const appearance = COWORKER_APPEARANCES.find((candidate) => candidate.id === id);
  if (!appearance) throw new RangeError(`Unknown character appearance: ${id}`);
  return appearance;
}

export function characterAppearanceIndexById(id: string): number {
  const index = COWORKER_APPEARANCES.findIndex((candidate) => candidate.id === id);
  if (index < 0) throw new RangeError(`Unknown character appearance: ${id}`);
  return index;
}

export function hasCharacterAppearance(id: string): boolean {
  return COWORKER_APPEARANCES.some((candidate) => candidate.id === id);
}

export function validateCharacterAppearances(appearances: readonly CharacterAppearanceDefinition[]): void {
  if (!Array.isArray(appearances) || appearances.length === 0) {
    throw new RangeError("At least one character appearance is required.");
  }
  const ids = new Set<string>();
  for (const candidate of appearances as readonly unknown[]) {
    const appearance = candidate && typeof candidate === "object" ? candidate as Partial<CharacterAppearanceDefinition> : {};
    const id = typeof appearance.id === "string" ? appearance.id : "";
    const palette = appearance.palette && typeof appearance.palette === "object" ? appearance.palette as Partial<CharacterPalette> : {};
    const paletteKeys: (keyof CharacterPalette)[] = ["coat", "shade", "deep", "hair", "hairLight", "skin", "skinLight", "accent"];
    if (!id.trim() || ids.has(id) || appearance.version !== 1 ||
        !["short", "long", "curly", "headband"].includes(appearance.silhouette ?? "") ||
        paletteKeys.some((key) => typeof palette[key] !== "string" || !/^#[\da-f]{6}$/i.test(palette[key]!))) {
      throw new RangeError(`Character appearance ${id || "(unnamed)"} has an invalid id, version, silhouette, or palette.`);
    }
    ids.add(id);
  }
}

export function loadCharacterAppearancePack(content: unknown): CharacterAppearancePack {
  const pack = content && typeof content === "object" && !Array.isArray(content)
    ? content as Partial<CharacterAppearancePack> : {};
  if (pack.version !== 1 || typeof pack.id !== "string" || !/^happymachines\.[a-z0-9.-]+$/.test(pack.id) ||
      !Array.isArray(pack.appearances)) {
    throw new RangeError("Character appearance pack must have a namespaced ID, version 1, and an appearances list.");
  }
  validateCharacterAppearances(pack.appearances);
  if (pack.appearances.some(appearance => !appearance.id.startsWith("happymachines."))) {
    throw new RangeError(`Character appearance pack ${pack.id} contains an appearance without a namespaced ID.`);
  }
  return pack as CharacterAppearancePack;
}

/** Data contract for the existing live-office character sheet and cutout. */
export type CharacterDefinition = {
  id: string;
  version: 1;
  frame: { width: number; height: number };
  render: { width: number; height: number; y: number; z: number };
  facings: readonly Facing[];
  poses: readonly CharacterPose[];
  /** Activity-to-pose choices are content so characters can share the renderer with different behavior. */
  activityPoses: {
    idle: { standing: CharacterPose; seated: CharacterPose };
    working: CharacterPose;
    /** Optional, backward-compatible pose choices for provider-neutral task phases. */
    thinking?: CharacterPose;
    blocked?: CharacterPose;
    moving: "walking";
  };
  clips: { walking: AnimationClip<CharacterPose> };
  /** Small renderer-space motions for real harness phases; these never affect agent execution. */
  activityMotion?: CharacterActivityMotion;
  /** Optional imported pixel sheets. Omit to keep using the procedural renderer. */
  spriteArt?: AuthoredCharacterArtDefinition;
  idle: { bobAmplitude: number; swayAmplitude: number; speed: number; classicBobAmplitude?: number;
    seatedBobAmplitude?: number; seatedSwayAmplitude?: number; swaySpeed?: number };
};

/** A set of compatible, authored character contracts. */
export type CharacterDefinitionPack = {
  id: string;
  version: 1;
  /** Review drafts can be validated and previewed, but are never exposed to the live office registry. */
  reviewOnly?: boolean;
  characters: readonly CharacterDefinition[];
};

const defaultDefinitionPackId = "happymachines.coworker";
export const CHARACTER_DEFINITION_PACKS: readonly CharacterDefinitionPack[] = CHARACTER_DEFINITION_PACK_CONTENTS
  .filter(content => !(content && typeof content === "object" && "reviewOnly" in content && content.reviewOnly === true))
  .map(loadCharacterDefinitionPack).sort((left, right) => left.id === defaultDefinitionPackId ? -1 :
    right.id === defaultDefinitionPackId ? 1 : left.id.localeCompare(right.id));
if (new Set(CHARACTER_DEFINITION_PACKS.map(pack => pack.id)).size !== CHARACTER_DEFINITION_PACKS.length) {
  throw new RangeError("Character definition pack IDs must be unique.");
}
if (new Set([...CHARACTER_APPEARANCE_PACKS, ...CHARACTER_DEFINITION_PACKS].map(pack => pack.id)).size !==
    CHARACTER_APPEARANCE_PACKS.length + CHARACTER_DEFINITION_PACKS.length) {
  throw new RangeError("Character definition and appearance pack IDs must be unique across all packs.");
}
export const COWORKER_DEFINITION_PACK = CHARACTER_DEFINITION_PACKS.find(pack => pack.id === defaultDefinitionPackId);
if (!COWORKER_DEFINITION_PACK) throw new RangeError(`Missing required character definition pack ${defaultDefinitionPackId}.`);
export const LIVE_COWORKER_CHARACTER = COWORKER_DEFINITION_PACK.characters[0]!;

export const DEFAULT_CHARACTER_DEFINITION_ID = LIVE_COWORKER_CHARACTER.id;

/** Stable, data-discovered content registry; renderers select contracts by ID. */
export const CHARACTER_DEFINITIONS: readonly CharacterDefinition[] = CHARACTER_DEFINITION_PACKS.flatMap(pack => pack.characters);

export function characterDefinitionById(id: string): CharacterDefinition {
  const definition = CHARACTER_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!definition) throw new RangeError(`Unknown character definition: ${id}`);
  return definition;
}

export function hasCharacterDefinition(id: string): boolean {
  return CHARACTER_DEFINITIONS.some((candidate) => candidate.id === id);
}

export type CharacterMotionState = "idle" | "thinking" | "working" | "blocked" | "moving";

/** Resolve one deterministic sprite pose; the render phase only animates movement in transit. */
export function characterPoseFor(
  state: CharacterMotionState,
  seated: boolean,
  elapsedSeconds: number,
  characterIndex: number,
  reducedMotion: boolean,
  character: CharacterDefinition = LIVE_COWORKER_CHARACTER,
): CharacterPose {
  if (state === "thinking") return character.activityPoses.thinking ?? character.activityPoses.working;
  if (state === "blocked") return character.activityPoses.blocked ?? character.activityPoses.working;
  if (state === "working") return character.activityPoses.working;
  if (state === "idle") return seated ? character.activityPoses.idle.seated : character.activityPoses.idle.standing;
  const clip = character.clips.walking;
  // Offset each character slightly so a row of agents does not walk in unison.
  return animationFrameAt(clip, elapsedSeconds, characterIndex / Math.PI, reducedMotion);
}

export function validateCharacterDefinition(character: CharacterDefinition): void {
  const candidate = character as unknown;
  const value = candidate && typeof candidate === "object" ? candidate as Partial<CharacterDefinition> : {};
  const record = (item: unknown): item is Record<string, unknown> => !!item && typeof item === "object";
  const frame = value.frame;
  const render = value.render;
  const activity = value.activityPoses;
  const idleActivity = activity?.idle;
  const walking = value.clips?.walking;
  const activityMotion = value.activityMotion;
  const spriteArt = value.spriteArt;
  const poses = Array.isArray(value.poses) ? value.poses : [];
  const facings = Array.isArray(value.facings) ? value.facings : [];
  const idleMotion = value.idle;
  const id = typeof value.id === "string" ? value.id : "";
  const positiveInteger = (number: unknown) => Number.isInteger(number) && (number as number) > 0;
  const finitePositive = (number: unknown) => typeof number === "number" && Number.isFinite(number) && number > 0;
  const validPoses = ["idle", "stepA", "stepB", "working", "coffee", "sitting"];
  const validFacings = ["left", "right", "away"];
  const walkingFrames = walking && Array.isArray(walking.frames) ? walking.frames : [];
  const valid = id.trim().length > 0 && value.version === 1 &&
    // Procedural characters still use the renderer's original 32×40 sheet.
    // Imported art owns its frame grid and can use another consistent size
    // (for example the project's 48px character canvas contract).
    record(frame) && positiveInteger(frame.width) && positiveInteger(frame.height) &&
    (spriteArt
      ? frame.width === spriteArt.idle?.grid?.frameWidth && frame.height === spriteArt.idle?.grid?.frameHeight &&
        spriteArt.walking?.grid?.frameWidth === frame.width && spriteArt.walking?.grid?.frameHeight === frame.height
      : frame.width === 32 && frame.height === 40) &&
    record(render) && finitePositive(render.width) && finitePositive(render.height) &&
    typeof render.y === "number" && Number.isFinite(render.y) &&
    typeof render.z === "number" && Number.isFinite(render.z) &&
    facings.length === validFacings.length && validFacings.every((facing) => facings.includes(facing)) &&
    poses.length > 0 && poses.every((pose) => validPoses.includes(String(pose))) && poses.includes("idle") && new Set(poses).size === poses.length &&
    record(activity) && record(idleActivity) && poses.includes(idleActivity.standing as CharacterPose) &&
    poses.includes(idleActivity.seated as CharacterPose) && poses.includes(activity.working as CharacterPose) &&
    (activity.thinking === undefined || poses.includes(activity.thinking as CharacterPose)) &&
    (activity.blocked === undefined || poses.includes(activity.blocked as CharacterPose)) && activity.moving === "walking" &&
    !!walking && walkingFrames.length > 0 && walkingFrames.length <= 16 && walkingFrames.every((pose) => poses.includes(pose)) &&
    finitePositive(walking.framesPerSecond) && typeof walking.loop === "boolean" &&
    (activityMotion === undefined || record(activityMotion) && (["thinking", "working", "blocked"] as const).every((state) => {
      const motion = activityMotion[state];
      return record(motion) && typeof motion.bobAmplitude === "number" && Number.isFinite(motion.bobAmplitude) &&
        motion.bobAmplitude >= 0 && motion.bobAmplitude <= 0.2 &&
        typeof motion.swayAmplitude === "number" && Number.isFinite(motion.swayAmplitude) &&
        motion.swayAmplitude >= 0 && motion.swayAmplitude <= 0.15 &&
        typeof motion.speed === "number" && Number.isFinite(motion.speed) && motion.speed >= 0 && motion.speed <= 8 &&
        typeof motion.tiltAmplitude === "number" && Number.isFinite(motion.tiltAmplitude) &&
        motion.tiltAmplitude >= 0 && motion.tiltAmplitude <= 0.08;
    })) &&
    record(idleMotion) && typeof idleMotion.bobAmplitude === "number" && Number.isFinite(idleMotion.bobAmplitude) &&
      idleMotion.bobAmplitude >= 0 && idleMotion.bobAmplitude <= 0.2 &&
      (idleMotion.classicBobAmplitude === undefined || typeof idleMotion.classicBobAmplitude === "number" &&
        Number.isFinite(idleMotion.classicBobAmplitude) && idleMotion.classicBobAmplitude >= 0 && idleMotion.classicBobAmplitude <= 0.2) &&
      (idleMotion.seatedBobAmplitude === undefined || typeof idleMotion.seatedBobAmplitude === "number" &&
        Number.isFinite(idleMotion.seatedBobAmplitude) && idleMotion.seatedBobAmplitude >= 0 && idleMotion.seatedBobAmplitude <= 0.2) &&
      (idleMotion.seatedSwayAmplitude === undefined || typeof idleMotion.seatedSwayAmplitude === "number" &&
        Number.isFinite(idleMotion.seatedSwayAmplitude) && idleMotion.seatedSwayAmplitude >= 0 && idleMotion.seatedSwayAmplitude <= 0.15) &&
      (idleMotion.swaySpeed === undefined || typeof idleMotion.swaySpeed === "number" &&
        Number.isFinite(idleMotion.swaySpeed) && idleMotion.swaySpeed >= 0 && idleMotion.swaySpeed <= 8) &&
      typeof idleMotion.swayAmplitude === "number" && Number.isFinite(idleMotion.swayAmplitude) &&
      idleMotion.swayAmplitude >= 0 && idleMotion.swayAmplitude <= 0.15 &&
      typeof idleMotion.speed === "number" && Number.isFinite(idleMotion.speed) &&
      idleMotion.speed >= 0 && idleMotion.speed <= 8;
  if (!valid) {
    throw new RangeError(`Character ${id || "(unnamed)"} has an invalid sprite or animation contract.`);
  }
  if (spriteArt !== undefined) validateAuthoredCharacterArt(spriteArt);
}

export function loadCharacterDefinitionPack(content: unknown): CharacterDefinitionPack {
  const pack = content && typeof content === "object" && !Array.isArray(content)
    ? content as Partial<CharacterDefinitionPack> : {};
  if (pack.version !== 1 || typeof pack.id !== "string" || !/^happymachines\.[a-z0-9.-]+$/.test(pack.id) ||
      (pack.reviewOnly !== undefined && typeof pack.reviewOnly !== "boolean") ||
      !Array.isArray(pack.characters) || pack.characters.length === 0) {
    throw new RangeError("Character definition pack must have a namespaced ID, version 1, and a non-empty characters list.");
  }
  for (const definition of pack.characters) {
    validateCharacterDefinition(definition);
    if (!definition.id.startsWith(`${pack.id}.`) && definition.id !== pack.id) {
      throw new RangeError(`Character definition ${definition.id} is outside pack ${pack.id}.`);
    }
  }
  if (new Set(pack.characters.map(({ id }) => id)).size !== pack.characters.length) {
    throw new RangeError(`Character definition IDs in ${pack.id} must be unique.`);
  }
  return { ...pack, characters: pack.characters.map(definition => ({ ...definition,
    // Preserve the former classic-scene motion for older packs while making
    // the behavior an explicit, reviewable character-content choice.
    idle: { ...definition.idle,
      classicBobAmplitude: definition.idle.classicBobAmplitude ?? DEFAULT_CLASSIC_BOB_AMPLITUDE,
      seatedBobAmplitude: definition.idle.seatedBobAmplitude ?? DEFAULT_SEATED_BOB_AMPLITUDE,
      seatedSwayAmplitude: definition.idle.seatedSwayAmplitude ?? DEFAULT_SEATED_SWAY_AMPLITUDE,
      swaySpeed: definition.idle.swaySpeed ?? DEFAULT_IDLE_SWAY_SPEED,
    },
  })) } as CharacterDefinitionPack;
}

if (new Set(CHARACTER_DEFINITIONS.map(({ id }) => id)).size !== CHARACTER_DEFINITIONS.length ||
    new Set(COWORKER_APPEARANCES.map(({ id }) => id)).size !== COWORKER_APPEARANCES.length) {
  throw new RangeError("Character and appearance IDs must be unique across all packs.");
}
