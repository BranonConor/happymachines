import { strict as assert } from "node:assert";
import { test } from "node:test";
import { advanceVisualCommutes, isVisualHomeTime, visualCommuteEffects } from "../agent-inc/game/visual-commute";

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

test("commuters share the route serially, pause, and handle recalls and removal", () => {
  const residents = Array.from({ length: 4 }, (_, slot) => ({ slot, identity: `agent-${slot}`, eligible: true }));
  let state = advanceVisualCommutes(new Map(), residents, 12 / 24, 0, false);
  let sawQueue = false;
  let sawPause = false;
  for (let i = 0; i < 160; i++) {
    state = advanceVisualCommutes(state, residents, 18 / 24, .2, false);
    const values = [...state.values()];
    assert.ok(values.filter(item => item.progress > 1 / 3 && item.progress < 1).length <= 1);
    sawQueue ||= values.filter(item => item.progress === 1 / 3).length > 1;
    sawPause ||= values.some(item => (item.pause ?? 0) > 0);
  }
  assert.ok(sawQueue && sawPause);
  assert.ok([...state.values()].every(item => item.progress === 1));
  const recalled = residents.map(item => item.slot === 2 ? { ...item, eligible: false } : item);
  for (let i = 0; i < 30; i++) state = advanceVisualCommutes(state, recalled, 18 / 24, .2, false);
  assert.equal(state.get(2)?.progress, 0);
  assert.equal(state.get(0)?.progress, 1);
  state = advanceVisualCommutes(state, recalled.slice(1), 8 / 24, .2, false);
  assert.equal(state.has(0), false);
  state = advanceVisualCommutes(state, recalled.slice(1), 8 / 24, 0, true);
  assert.ok([...state.values()].every(item => item.progress === 0));
});

test("commute effects follow motion without drawing waiting residents' full routes", () => {
  const residents = Array.from({ length: 16 }, (_, slot) => ({ slot, identity: `agent-${slot}`, eligible: true }));
  let state = advanceVisualCommutes(new Map(), residents, 12 / 24, 0, false);
  let sawConcurrentSparks = false;
  let sawSharedWire = false;
  let sawWaiting = false;
  for (let i = 0; i < 400; i++) {
    const previous = state;
    state = advanceVisualCommutes(previous, residents, 18 / 24, .2, false);
    const effects = [...state].map(([slot, current]) => visualCommuteEffects(previous.get(slot), current, false));
    assert.ok(effects.filter(effect => effect.wire).length <= 1);
    sawConcurrentSparks ||= effects.filter(effect => effect.spark).length > 1;
    sawSharedWire ||= effects.some(effect => effect.wire);
    sawWaiting ||= [...state.values()].filter(item => item.progress === 1 / 3).length > 1 &&
      effects.filter(effect => effect.wire).length <= 1;
  }
  assert.ok(sawConcurrentSparks && sawSharedWire && sawWaiting);
  assert.ok([...state.values()].every(item => item.progress === 1));
  assert.deepEqual(visualCommuteEffects({ identity: "old", progress: .5 }, { identity: "new", progress: .6 }, false),
    { delta: 0, wire: false, spark: false });
  assert.deepEqual(visualCommuteEffects({ identity: "a", progress: .5 }, { identity: "a", progress: .6 }, true),
    { delta: .6 - .5, wire: false, spark: false });
});
