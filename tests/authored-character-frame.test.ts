import assert from "node:assert/strict";
import { test } from "node:test";
import { authoredCharacterFrameAt, type CharacterArtworkFrames } from "../agent-inc/game/authored-character-art.js";
import { characterCelebrationMotionFor, characterDefinitionById, characterPoseFor,
  validateCharacterDefinition } from "../agent-inc/game/character-content.js";
import type { CharacterPose, Facing } from "../agent-inc/game/sprite-art.js";

const art: CharacterArtworkFrames<string> = {
  idle: { left: "idle-left", right: "idle-right", away: "idle-away" },
  poses: { working: { left: "working-left", right: "working-right", away: "working-away" } },
  idleClips: {
    left: { frames: ["idle-left-1", "idle-left-2"], framesPerSecond: 2, loop: true },
    right: { frames: ["idle-right-1", "idle-right-2"], framesPerSecond: 2, loop: true },
    away: { frames: ["idle-away-1", "idle-away-2"], framesPerSecond: 2, loop: true },
  },
  poseClips: {
    working: {
      left: { frames: ["work-left-1", "work-left-2"], framesPerSecond: 2, loop: true },
      right: { frames: ["work-right-1", "work-right-2"], framesPerSecond: 2, loop: true },
      away: { frames: ["work-away-1", "work-away-2"], framesPerSecond: 2, loop: true },
    },
  },
  walking: {
    left: { frames: ["walk-left-1", "walk-left-2"], framesPerSecond: 2, loop: true },
    right: { frames: ["walk-right-1", "walk-right-2"], framesPerSecond: 2, loop: true },
    away: { frames: ["walk-away-1", "walk-away-2"], framesPerSecond: 2, loop: true },
  },
};

test("authored activity clips follow the data-selected work pose and facing", () => {
  const character = characterDefinitionById("happymachines.coworker");
  const pose = characterPoseFor("working", false, 0, 0, false, character);
  assert.equal(pose, "working");
  assert.equal(authoredCharacterFrameAt(art, "working", pose, "right", 0.6, 0, false), "work-right-2");
  assert.equal(authoredCharacterFrameAt(art, "working", pose, "left", 0.6, 0, false), "work-left-2");
});

test("missing authored action clips fall back to the static authored pose and then idle art", () => {
  const noWorkingClip = { ...art, poseClips: {} };
  const pose = "working" satisfies CharacterPose;
  assert.equal(authoredCharacterFrameAt(noWorkingClip, "working", pose, "away", 5, 0, false), "working-away");
  assert.equal(authoredCharacterFrameAt({ ...noWorkingClip, poses: {} }, "working", pose, "away", 5, 0, false),
    "idle-away");
});

test("reduced motion holds the first authored action frame", () => {
  assert.equal(authoredCharacterFrameAt(art, "working", "working", "right", 8, 0.5, true), "work-right-1");
});

test("an authored idle clip takes priority over its still pose", () => {
  assert.equal(authoredCharacterFrameAt(art, "idle", "idle", "left", 0.6, 0, false), "idle-left-2");
});

test("celebration motion is character-authored and older packs keep the established fallback", () => {
  const character = characterDefinitionById("happymachines.coworker");
  assert.deepEqual(characterCelebrationMotionFor(character), { bobAmplitude: 0.09, speed: 6.5 });
  const customCharacter = { ...character, activityMotion: { ...character.activityMotion!,
    celebrating: { bobAmplitude: 0.16, speed: 3.1 } } };
  assert.deepEqual(characterCelebrationMotionFor(customCharacter), { bobAmplitude: 0.16, speed: 3.1 });
  const legacyCharacter = { ...character, activityMotion: { thinking: character.activityMotion!.thinking,
    working: character.activityMotion!.working, blocked: character.activityMotion!.blocked } };
  assert.deepEqual(characterCelebrationMotionFor(legacyCharacter), { bobAmplitude: 0.09, speed: 6.5 });
  validateCharacterDefinition(legacyCharacter);
  assert.throws(() => validateCharacterDefinition({ ...character,
    activityMotion: { ...character.activityMotion!, celebrating: { bobAmplitude: 0.21, speed: 6.5 } } }), /invalid sprite or animation contract/);
});
