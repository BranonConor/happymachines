import assert from "node:assert/strict";
import { test } from "node:test";
import { characterDefinitionById } from "../agent-inc/game/character-content.js";
import { workstationChairVisible } from "../agent-inc/game/workstation-composition.js";

test("only loaded seated-work artwork at its own desk replaces the separate chair", () => {
  for (const identity of ["copper", "mint", "lilac"]) {
    const art = characterDefinitionById(`happymachines.studio-${identity}`).spriteArt!;
    for (const facing of ["left", "right", "away"] as const) {
      const input = {
        office: true, active: true, atDesk: true, nearDesk: true,
        artLoaded: true, art, pose: "working" as const, facing,
        motionState: "working" as const, celebrating: false,
      };
      assert.equal(workstationChairVisible(input), false, `${identity} ${facing} contains its chair`);
      for (const motionState of ["thinking", "blocked"] as const) {
        assert.equal(workstationChairVisible({ ...input, motionState }), false);
      }
      for (const guard of [
        { office: false }, { active: false }, { atDesk: false }, { nearDesk: false },
        { artLoaded: false }, { pose: "idle" as const }, { motionState: "moving" as const },
        { celebrating: true },
      ]) assert.equal(workstationChairVisible({ ...input, ...guard }), true);
      assert.equal(workstationChairVisible({ ...input, art: { ...art, poseClips: {} } }), true,
        "a missing directional clip must not hide furniture");
      assert.equal(workstationChairVisible({
        ...input, art: { ...art, idle: { ...art.idle, assetId: "another-sheet" } },
      }), true, "unreviewed sheets must not inherit the embedded-chair assumption");
    }
  }
  const art = characterDefinitionById("happymachines.studio-rose").spriteArt!;
  assert.equal(workstationChairVisible({
    office: true, active: true, atDesk: true, nearDesk: true, artLoaded: true, art,
    pose: "working", facing: "away", motionState: "working", celebrating: false,
  }), true, "standing-only fallback retains the separate chair");
});
