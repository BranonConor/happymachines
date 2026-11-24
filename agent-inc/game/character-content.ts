import type { CharacterPose, Facing } from "./sprite-art";

/** Data contract for the existing live-office character sheet and cutout. */
export type CharacterDefinition = {
  id: string;
  version: 1;
  frame: { width: number; height: number };
  render: { width: number; height: number; y: number; z: number };
  facings: readonly Facing[];
  poses: readonly CharacterPose[];
  idle: { bobAmplitude: number; swayAmplitude: number; speed: number };
};

/** Values match the current sprite sheet and renderer so this extraction is visual-only. */
export const LIVE_COWORKER_CHARACTER: CharacterDefinition = {
  id: "happymachines.coworker",
  version: 1,
  frame: { width: 32, height: 40 },
  render: { width: 0.95, height: 1.32, y: 0.67, z: 0 },
  facings: ["left", "right", "away"],
  poses: ["idle", "stepA", "stepB", "working", "coffee", "sitting"],
  idle: { bobAmplitude: 0.04, swayAmplitude: 0.014, speed: 1.6 },
};

export type CharacterMotionState = "idle" | "working" | "moving";

/** Resolve one deterministic sprite pose; the render phase only animates movement in transit. */
export function characterPoseFor(state: CharacterMotionState, seated: boolean, phase: number, reducedMotion: boolean): CharacterPose {
  if (state === "working") return "working";
  if (state === "idle") return seated ? "sitting" : "coffee";
  if (reducedMotion) return "stepA";
  return Math.sin(phase) > 0 ? "stepA" : "stepB";
}

export function validateCharacterDefinition(character: CharacterDefinition): void {
  if (!character.id.trim() || character.frame.width < 1 || character.frame.height < 1 ||
      character.render.width <= 0 || character.render.height <= 0 ||
      !Number.isFinite(character.render.y) || !Number.isFinite(character.render.z) ||
      !character.facings.length || new Set(character.facings).size !== character.facings.length ||
      !character.poses.includes("idle") || new Set(character.poses).size !== character.poses.length ||
      Object.values(character.idle).some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError(`Character ${character.id || "(unnamed)"} has an invalid sprite or animation contract.`);
  }
}

validateCharacterDefinition(LIVE_COWORKER_CHARACTER);
