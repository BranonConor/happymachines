import assert from "node:assert/strict";
import { test } from "node:test";
import { createBlankEnvironmentDefinition, loadEnvironmentDefinition, validateEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { withWindowLightPoolDimension } from "../agent-inc-live/src/environment-edits.js";

test("window light pool dimensions edit independently and survive room export and reload", () => {
  const original = createBlankEnvironmentDefinition("happymachines.light-pool-test", "Light pool test");
  const widthChanged = withWindowLightPoolDimension(original, 0, 3.15);
  assert.deepEqual(widthChanged.wall.window.sunlight.poolSize, [3.15, original.wall.window.sunlight.poolSize[1]]);

  const edited = withWindowLightPoolDimension(widthChanged, 1, 4.25);
  assert.deepEqual(edited.wall.window.sunlight.poolSize, [3.15, 4.25]);
  validateEnvironmentDefinition(edited);

  const reloaded = loadEnvironmentDefinition(JSON.parse(JSON.stringify(edited)));
  validateEnvironmentDefinition(reloaded);
  assert.deepEqual(reloaded.wall.window.sunlight.poolSize, [3.15, 4.25]);
  assert.deepEqual(original.wall.window.sunlight.poolSize, [2.05, 2.2], "edits leave the source room untouched");
});

test("invalid window light pool values do not corrupt an environment draft", () => {
  const original = createBlankEnvironmentDefinition("happymachines.light-pool-invalid-test", "Light pool test");
  assert.equal(withWindowLightPoolDimension(original, 0, 0), original);
  assert.equal(withWindowLightPoolDimension(original, 1, Number.NaN), original);
});
