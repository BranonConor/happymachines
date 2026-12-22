import assert from "node:assert/strict";
import { test } from "node:test";
import { authoredCharacterFrameAt, validateAuthoredCharacterArt, type AuthoredCharacterArtDefinition,
  pingPongFrames, type AuthoredSpriteClip, type CharacterArtworkFrames } from "../agent-inc/game/authored-character-art.js";
import { characterCelebrationMotionFor, characterDefinitionById, characterPoseFor,
  validateCharacterDefinition } from "../agent-inc/game/character-content.js";
import { CHARACTER_DEFINITIONS as selectableCharacterDefinitions } from "../agent-inc/game/character-definition-catalog.js";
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

test("standing-only styles resolve their own approved art across modes and directions", () => {
  for (const [name, assetId] of [
    ["rose", "teammate-rose-cardigan-8dir-review-01"],
    ["gold", "teammate-gold-jacket-8dir-review-01"],
    ["blue", "teammate-blue-jacket-8dir-review-01"],
    ["aqua", "teammate-aqua-pullover-8dir-review-01"],
    ["plum", "teammate-plum-jacket-8dir-review-01"],
    ["blush", "blush-standing-8dir-review-01"],
    ["indigo", "indigo-standing-8dir-review-01"],
    ["cedar", "cedar-standing-8dir-review-01"],
    ["saffron", "saffron-standing-8dir-review-01"],
    ["seafoam", "seafoam-standing-8dir-review-01"],
    ["olive", "olive-standing-8dir-review-01"],
    ["terracotta", "terracotta-standing-8dir-review-01"],
    ["violet", "violet-standing-8dir-review-01"],
  ] as const) {
    const character = characterDefinitionById(`happymachines.studio-${name}`);
    const definition = character.spriteArt!;
    assert.equal(definition.staticFallback, "standing");
    assert.equal(definition.idle.assetId, assetId);
    assert.deepEqual(definition.idle.grid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
    assert.deepEqual(definition.idle.frames, {
      left: { row: 0, column: 3 }, right: { row: 0, column: 1 }, away: { row: 0, column: 2 },
    });
    assert.equal(definition.walking, undefined);
    assert.equal(definition.poseClips, undefined);
    assert.equal(definition.activityClips, undefined);
    assert.equal(character.clips.walking, undefined);
    assert.ok(selectableCharacterDefinitions.some(item =>
      item.id === character.id && item.staticFallback));
    assert.doesNotThrow(() => validateCharacterDefinition(character));
    assert.equal(characterPoseFor("moving", false, 1, 0, false, character),
      character.activityPoses.idle.standing);
    assert.throws(() => validateAuthoredCharacterArt({ ...definition, staticFallback: undefined }),
      /valid sprite grids and frame maps/);
    assert.throws(() => validateAuthoredCharacterArt({ ...definition, poseClips: { working: {} } }),
      /Standing-only character art cannot define authored action poses or animation clips/);
    for (const invalidAssetId of ["missing-standing-sheet", "mara-idle-directions-review-01",
      "teammate-copper-break-review-01"]) {
      assert.throws(() => validateAuthoredCharacterArt({ ...definition,
        idle: { ...definition.idle, assetId: invalidAssetId } }), /approved, scene-eligible character sprite/);
    }

    const frames: Record<Facing, string> = {
      left: `${assetId}:0:3`, right: `${assetId}:0:1`, away: `${assetId}:0:2`,
    };
    const staticArtwork: CharacterArtworkFrames<string> = {
      idle: frames,
      poses: {},
      idleClips: {},
      poseClips: {},
      walking: {},
    };
    for (const facing of ["left", "right", "away"] as const) {
      for (const [state, pose] of [
        ["idle", "coffee"], ["moving", "stepA"], ["thinking", "working"],
        ["working", "working"], ["blocked", "working"], ["idle", "sitting"],
      ] as const) {
        assert.equal(authoredCharacterFrameAt(staticArtwork, state, pose, facing, 1, 0, false), frames[facing]);
        assert.equal(authoredCharacterFrameAt(staticArtwork, state, pose, facing, 7, 0, true), frames[facing]);
      }
      assert.equal(authoredCharacterFrameAt(staticArtwork, "idle", "idle", facing, 1, 0, false, "celebrating"),
        frames[facing]);
    }
  }
});

test("selectable catalog retains the animated and standing-only styles", () => {
  const styles = selectableCharacterDefinitions.filter(item => item.id.startsWith("happymachines.studio-"));
  assert.deepEqual(styles.map(item => [item.id, item.staticFallback]), [
    ["happymachines.studio-aqua", true], ["happymachines.studio-blue", true],
    ["happymachines.studio-blush", true], ["happymachines.studio-cedar", true],
    ["happymachines.studio-copper", false], ["happymachines.studio-gold", true],
    ["happymachines.studio-indigo", true],
    ["happymachines.studio-lilac", false], ["happymachines.studio-mint", false],
    ["happymachines.studio-olive", true],
    ["happymachines.studio-plum", true], ["happymachines.studio-rose", true],
    ["happymachines.studio-saffron", true], ["happymachines.studio-seafoam", true],
    ["happymachines.studio-terracotta", true], ["happymachines.studio-violet", true],
  ]);
});

test("rejected Copper coffee sheet cannot be selected and standing idle uses the previous fallback", () => {
  const character = characterDefinitionById("happymachines.studio-copper");
  const artwork = character.spriteArt!;
  assert.equal(characterPoseFor("idle", false, 0, 0, false, character), "coffee");
  assert.equal(characterPoseFor("idle", true, 0, 0, false, character), "sitting");
  assert.equal(Object.hasOwn(artwork.activityClips ?? {}, "coffee"), false);
  assert.equal(artwork.poseClips?.coffee, undefined);
  assert.equal(artwork.idle.poses?.coffee, undefined);
  assert.equal(artwork.idle.clips, undefined);
  assert.equal(artwork.idle.assetId, "copper-idle-typing-review-01");
  assert.deepEqual(artwork.idle.frames, {
    left: { row: 0, column: 3 }, right: { row: 0, column: 1 }, away: { row: 0, column: 2 },
  });
  const fallback: CharacterArtworkFrames<string> = { ...art, idleClips: {}, poses: {}, poseClips: {} };
  for (const facing of ["left", "right", "away"] as const) {
    assert.equal(authoredCharacterFrameAt(fallback, "idle", "coffee", facing, 0.6, 0, false), `idle-${facing}`);
    assert.equal(authoredCharacterFrameAt(fallback, "idle", "coffee", facing, 4, 0, true), `idle-${facing}`);
  }
  assert.throws(() => validateAuthoredCharacterArt({ ...artwork, activityClips: {
    ...artwork.activityClips,
    celebrating: {
      assetId: "teammate-copper-break-review-01",
      grid: { frameWidth: 48, frameHeight: 48, columns: 5, rows: 2 },
      clips: { right: { row: 0, columns: [0, 1, 2, 3, 4], framesPerSecond: 2, loop: true } },
    },
  } }), /approved, scene-eligible character sprite/);
  for (const name of ["mint", "lilac", "coworker"]) {
    assert.equal(Object.hasOwn(characterDefinitionById(`happymachines.${name === "coworker" ? name : `studio-${name}`}`)
      .spriteArt?.activityClips ?? {}, "coffee"), false);
  }
  assert.doesNotThrow(() => validateAuthoredCharacterArt(artwork));
});

test("celebration clips override idle art, hold their first frame for reduced motion, and fall back when absent", () => {
  const loopFrames = pingPongFrames(["neutral", "lift", "cheer", "hold", "return"]);
  assert.deepEqual(loopFrames, ["neutral", "lift", "cheer", "hold", "return", "hold", "cheer", "lift"]);
  const looping: CharacterArtworkFrames<string> = { ...art, activityClips: { celebrating: {
    left: { frames: loopFrames, framesPerSecond: 8, loop: true },
  } } };
  assert.equal(authoredCharacterFrameAt(looping, "idle", "idle", "left", 0.63, 0, false, "celebrating"), "hold");
  assert.equal(authoredCharacterFrameAt(looping, "idle", "idle", "left", 0.88, 0, false, "celebrating"), "lift");
  const celebrating: CharacterArtworkFrames<string> = {
    ...art,
    activityClips: { celebrating: {
      left: { frames: ["celebrate-left-1", "celebrate-left-2"], framesPerSecond: 2, loop: true },
    } },
  };
  assert.equal(authoredCharacterFrameAt(celebrating, "idle", "idle", "left", 0.6, 0, false, "celebrating"),
    "celebrate-left-2");
  assert.equal(authoredCharacterFrameAt(celebrating, "idle", "idle", "left", 8, 0.5, true, "celebrating"),
    "celebrate-left-1");
  assert.equal(authoredCharacterFrameAt(celebrating, "idle", "idle", "right", 0.6, 0, false, "celebrating"),
    "idle-right-2");
  assert.equal(authoredCharacterFrameAt(art, "idle", "idle", "left", 0.6, 0, false, "celebrating"),
    "idle-left-2");
});

test("reviewed Mint and Lilac standing and walk grids resolve through the character catalog", () => {
  for (const name of ["mint", "lilac"]) {
    const definition: AuthoredCharacterArtDefinition = {
      render: { width: 0.95, height: 1.32, y: 0.67, z: 0 },
      idle: {
        assetId: `teammate-${name}-cardigan-8dir-review-01`,
        grid: { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 },
        frames: { right: { row: 0, column: 1 }, away: { row: 0, column: 2 }, left: { row: 0, column: 3 } },
      },
      walking: {
        assetId: `teammate-${name}-walk-3dir-review-01`,
        grid: { frameWidth: 48, frameHeight: 48, columns: 8, rows: 3 },
        rows: { right: 0, away: 1, left: 2 },
        columns: [0, 1, 2, 3, 4, 5, 6, 7], framesPerSecond: 10, loop: true,
      },
    };
    const walking = definition.walking;
    assert.ok(walking);
    assert.doesNotThrow(() => validateAuthoredCharacterArt(definition));
    assert.throws(() => validateAuthoredCharacterArt({ ...definition,
      walking: { ...walking, grid: { ...walking.grid, rows: 4 } } }), /dimensions/);
    assert.throws(() => validateAuthoredCharacterArt({ ...definition,
      walking: { ...walking, rows: { ...walking.rows, left: 3 } } }), /walking row/);
    const withCelebration: AuthoredCharacterArtDefinition = { ...definition, activityClips: { celebrating: {
      source: "/assets/hd2d/happymachines-assets/candidates/characters/celebration-review.png",
      grid: { frameWidth: 48, frameHeight: 48, columns: 5, rows: 3 },
      clips: {
        right: { row: 0, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
        away: { row: 1, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
        left: { row: 2, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
      },
    } } };
    assert.doesNotThrow(() => validateAuthoredCharacterArt(withCelebration));
    assert.throws(() => validateAuthoredCharacterArt({ ...withCelebration, activityClips: {
      celebrating: { ...withCelebration.activityClips!.celebrating!, clips: {
        right: { row: 0, columns: [1, 1], framesPerSecond: 8, loop: true },
      } },
    } }), /unique columns/);
    assert.throws(() => validateAuthoredCharacterArt({ ...withCelebration, activityClips: {
      celebrating: { ...withCelebration.activityClips!.celebrating!, source: undefined,
        assetId: "unapproved-celebration-sheet" },
    } }), /approved, scene-eligible character sprite/);
  }
});

test("Mint and Lilac authored packs select complete work clips without replacing standing or walking art", () => {
  for (const name of ["mint", "lilac"]) {
    const id = `happymachines.studio-${name}`;
    const character = characterDefinitionById(id);
    const art = character.spriteArt!;
    assert.ok(art.walking);
    const workAsset = `teammate-${name}-work-typing-review-01`;
    const walkingAsset = `teammate-${name}-walk-3dir-review-01`;
    assert.ok(selectableCharacterDefinitions.some(definition => definition.id === id));
    assert.equal(art.idle.assetId, workAsset);
    assert.equal(art.walking.assetId, walkingAsset);
    const celebration = art.activityClips?.celebrating;
    assert.equal(celebration?.assetId, `teammate-${name}-celebration-review-01`);
    assert.deepEqual(celebration?.grid, { frameWidth: 48, frameHeight: 48, columns: 5, rows: 3 });
    const celebrationRows: Record<Facing, number> = { left: 2, right: 0, away: 1 };
    for (const facing of ["left", "right", "away"] as const) {
      assert.deepEqual(celebration?.clips[facing], {
        row: celebrationRows[facing], columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true,
      });
    }
    assert.deepEqual(art.idle.frames, {
      left: { row: 0, column: 3 },
      right: { row: 0, column: 1 },
      away: { row: 0, column: 2 },
    });
    assert.deepEqual(art.idle.poses?.working, {
      left: { row: 4, column: 0 },
      right: { row: 2, column: 0 },
      away: { row: 3, column: 0 },
    });
    assert.doesNotThrow(() => validateAuthoredCharacterArt(art));
    validateCharacterDefinition(character);
    assert.equal(characterPoseFor("working", false, 0, 0, false, character), "working");

    const rows: Record<Facing, number> = { left: 4, right: 2, away: 3 };
    const clips = art.poseClips!.working!;
    const clipFor = (facing: Facing) => {
      const clip = clips[facing]!;
      return {
        frames: clip.columns.map(column => `${workAsset}:${clip.row}:${column}`),
        framesPerSecond: clip.framesPerSecond,
        loop: clip.loop,
      };
    };
    const artwork: CharacterArtworkFrames<string> = {
      idle: { left: "idle-left", right: "idle-right", away: "idle-away" },
      poses: {},
      idleClips: {},
      poseClips: { working: { left: clipFor("left"), right: clipFor("right"), away: clipFor("away") } },
      walking: {
        left: { frames: ["walk-left"], framesPerSecond: 10, loop: true },
        right: { frames: ["walk-right"], framesPerSecond: 10, loop: true },
        away: { frames: ["walk-away"], framesPerSecond: 10, loop: true },
      },
    };
    for (const facing of ["left", "right", "away"] as const) {
      assert.equal(clips[facing]?.row, rows[facing]);
      assert.deepEqual(clips[facing]?.columns, [0, 1, 2, 3]);
      assert.equal(clips[facing]?.framesPerSecond, 8);
      assert.equal(authoredCharacterFrameAt(artwork, "working", "working", facing, 0.25, 0, false),
        `${workAsset}:${rows[facing]}:2`);
      assert.equal(authoredCharacterFrameAt(artwork, "working", "working", facing, 5, 0, true),
        `${workAsset}:${rows[facing]}:0`);
    }
  }
  assert.equal(characterDefinitionById("happymachines.studio-copper").spriteArt?.idle.assetId,
    "copper-idle-typing-review-01");
});

test("Copper celebration maps the approved three-facing loop without replacing existing authored art", () => {
  const character = characterDefinitionById("happymachines.studio-copper");
  const art = character.spriteArt!;
  assert.ok(art.walking);
  const assetId = "teammate-copper-celebration-review-01";
  const celebration = art.activityClips?.celebrating;
  assert.ok(selectableCharacterDefinitions.some(definition => definition.id === character.id));
  assert.equal(art.idle.assetId, "copper-idle-typing-review-01");
  assert.equal(art.walking.assetId, "copper-walk-directions-review-01");
  assert.equal(celebration?.assetId, assetId);
  assert.deepEqual(celebration?.grid, { frameWidth: 48, frameHeight: 48, columns: 5, rows: 3 });
  assert.deepEqual(art.poseClips?.working?.left?.columns, [1, 2, 3, 4, 5, 6, 7, 8]);

  const rows: Record<Facing, number> = { left: 2, right: 0, away: 1 };
  for (const facing of ["left", "right", "away"] as const) {
    const clip: AuthoredSpriteClip | undefined = celebration?.clips[facing];
    assert.deepEqual(clip, {
      row: rows[facing], columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true,
    });
  }
  assert.doesNotThrow(() => validateAuthoredCharacterArt(art));
  validateCharacterDefinition(character);

  const runtimeClip = (facing: Facing) => {
    const clip = celebration!.clips[facing]!;
    const rowFrames = clip.columns.map(column => `${assetId}:${clip.row}:${column}`);
    return {
      frames: pingPongFrames(rowFrames),
      framesPerSecond: clip.framesPerSecond,
      loop: clip.loop,
    };
  };
  const runtimeArt: CharacterArtworkFrames<string> = {
    ...art,
    idle: { left: "idle-left", right: "idle-right", away: "idle-away" },
    poses: {},
    idleClips: {},
    poseClips: {},
    walking: {
      left: { frames: ["walk-left"], framesPerSecond: 10, loop: true },
      right: { frames: ["walk-right"], framesPerSecond: 10, loop: true },
      away: { frames: ["walk-away"], framesPerSecond: 10, loop: true },
    },
    activityClips: { celebrating: {
      left: runtimeClip("left"),
      right: runtimeClip("right"),
      away: runtimeClip("away"),
    } },
  };
  for (const facing of ["left", "right", "away"] as const) {
    assert.equal(authoredCharacterFrameAt(runtimeArt, "idle", "idle", facing, 0.25, 0, false, "celebrating"),
      `${assetId}:${rows[facing]}:2`);
    assert.equal(authoredCharacterFrameAt(runtimeArt, "idle", "idle", facing, 0.625, 0, false, "celebrating"),
      `${assetId}:${rows[facing]}:3`);
    assert.equal(authoredCharacterFrameAt(runtimeArt, "idle", "idle", facing, 1, 0, true, "celebrating"),
      `${assetId}:${rows[facing]}:0`);
  }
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
