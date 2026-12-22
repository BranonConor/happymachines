import assert from "node:assert/strict";
import test from "node:test";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content.js";
import { sampleDaylight, simulationSecondsForClockTime } from "../agent-inc/game/lighting.js";

test("clock-time previews sample the requested morning and evening across room offsets", () => {
  const { daylight, daylightMotion } = LIVE_OFFICE_ENVIRONMENT;
  for (const clockOffset of [0, 0.1, 0.35, 0.9]) {
    const motion = { ...daylightMotion, clockOffset };
    for (const [clock, label] of [[0, "00:00"], [9 / 24, "09:00"], [18 / 24, "18:00"], [23.5 / 24, "23:30"]] as const) {
      const time = simulationSecondsForClockTime(clock, motion);
      assert.ok(time >= 0 && time < 240);
      assert.equal(sampleDaylight(time, daylight, motion).label, label);
    }
  }
});
