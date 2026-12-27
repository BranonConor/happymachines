import { strict as assert } from "node:assert";
import { test } from "node:test";
import { advanceVisualCommutes, isVisualHomeTime } from "../agent-inc/game/visual-commute";

test("visual home time follows clock preview boundaries", () => {
  assert.equal(isVisualHomeTime((16 * 60 + 59) / 1440), false);
  assert.equal(isVisualHomeTime(17 / 24), true);
  assert.equal(isVisualHomeTime((7 * 60 + 59) / 1440), true);
  assert.equal(isVisualHomeTime(8 / 24), false);
  assert.equal(isVisualHomeTime(8 / 24 - Number.EPSILON), false);
  assert.equal(isVisualHomeTime(-1 / 24), true);
});

test("visual travel reverses without duplicating actors or changing work eligibility", () => {
  const resident = { slot: 2, identity: "session-a", eligible: true };
  let state = advanceVisualCommutes(new Map(), [resident], 12 / 24, 0, false);
  assert.equal(state.get(2)?.progress, 0);
  state = advanceVisualCommutes(state, [resident], 18 / 24, .2, false);
  const outward = state.get(2)!.progress;
  assert.ok(outward > 0 && outward < 1);
  state = advanceVisualCommutes(state, [resident], 12 / 24, .1, false);
  assert.ok(state.get(2)!.progress < outward);
  assert.equal(state.size, 1);
  state = advanceVisualCommutes(state, [{ ...resident, eligible: false }], 18 / 24, 1, true);
  assert.equal(state.get(2)?.progress, 0);
  state = advanceVisualCommutes(state, [{ ...resident, identity: "session-b" }], 18 / 24, 0, false);
  assert.equal(state.get(2)?.progress, 1);
  assert.equal(advanceVisualCommutes(state, [], 18 / 24, 0, false).size, 0);
});
