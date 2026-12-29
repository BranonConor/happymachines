import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HAPPY_MACHINES_FACE, happyMachinesFacePose } from "../shared/happy-machines-face";

test("scene face uses the provider paths and keyframe timing", () => {
  const css = readFileSync("agent-inc-live/overview.css", "utf8");
  assert.match(css, /provider-face-star 6\.8s cubic-bezier\(\.65, 0, \.35, 1\)/);
  assert.match(css, /provider-face-blink 3\.8s cubic-bezier\(\.65, 0, \.35, 1\)/);
  assert.match(css, /0%, 24%, 38%, 100%.*rotate\(0\).*35%.*rotate\(360deg\)/);
  assert.match(css, /0%, 71%, 74%, 100%.*scaleY\(1\).*72\.5%.*scaleY\(\.12\)/);
  assert.ok(HAPPY_MACHINES_FACE.eye.startsWith("M60 108.238"));
  assert.ok(Math.abs(happyMachinesFacePose(3.8 * .725, false).eyeScale - .12) < 1e-8);
  assert.ok(Math.abs(happyMachinesFacePose(6.8 * .35, false).starRotation - 2 * Math.PI) < 1e-8);
  assert.deepEqual(happyMachinesFacePose(6.8 * .3, true), { eyeScale: 1, starRotation: 0 });
});
