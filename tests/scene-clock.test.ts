import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceSceneClock, DAY_LENGTH_SECONDS } from "../agent-inc/game/lighting";

test("presentation clock advances fifteen minutes in five seconds", () => {
  const start = DAY_LENGTH_SECONDS * 17 / 24;
  assert.equal(advanceSceneClock(start, 5), start + DAY_LENGTH_SECONDS / 96);
  assert.equal(advanceSceneClock(start, 480), start + DAY_LENGTH_SECONDS);
  assert.equal(advanceSceneClock(start, -1), start);
});
