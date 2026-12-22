import type { AuthoredCharacterArtDefinition } from "./authored-character-art";
import type { CharacterPose, Facing } from "./sprite-art";

type ChairComposition = {
  office: boolean;
  active: boolean;
  atDesk: boolean;
  nearDesk: boolean;
  artLoaded: boolean;
  art?: AuthoredCharacterArtDefinition;
  pose: CharacterPose;
  facing: Facing;
  motionState: "idle" | "moving" | "thinking" | "working" | "blocked";
  celebrating: boolean;
};

// Only these reviewed working clips include furniture in the character pixels.
const WORK_ART_WITH_CHAIR = new Set([
  "copper-idle-typing-review-01",
  "teammate-mint-work-typing-review-01",
  "teammate-lilac-work-typing-review-01",
]);

export function workstationChairVisible(input: ChairComposition): boolean {
  const { art, facing } = input;
  return !(input.office && input.active && input.atDesk && input.nearDesk && input.artLoaded &&
    input.motionState !== "idle" && input.motionState !== "moving" && !input.celebrating &&
    input.pose === "working" && !!art?.idle.assetId && WORK_ART_WITH_CHAIR.has(art.idle.assetId) &&
    !!art.poseClips?.working?.[facing]?.columns.length);
}
