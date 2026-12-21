import assert from "node:assert/strict";
import { test } from "node:test";
import { createBlankEnvironmentDefinition, loadEnvironmentDefinition, validateEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { addEnvironmentWindow, moveEnvironmentWindow, removeEnvironmentWindow, withWindowLightPoolDimension } from "../agent-inc-live/src/environment-edits.js";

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

test("room workbench window edits stay in bounds and keep live and classic walls separate", () => {
  const original = createBlankEnvironmentDefinition("happymachines.window-edit-test", "Window edit test");
  const liveCenters = [...original.wall.windowCenters];
  const classicCenters = [...original.gameScene.wall.windowCenters];
  const moved = moveEnvironmentWindow(original, "live", 0, liveCenters[0]! + 0.25);
  assert.equal(moved.wall.windowCenters[0], liveCenters[0]! + 0.25);
  assert.deepEqual(moved.gameScene.wall.windowCenters, classicCenters);
  assert.deepEqual(original.wall.windowCenters, liveCenters, "editing does not mutate the source room");

  const collision = moveEnvironmentWindow(moved, "live", 0, moved.wall.windowCenters[1]!);
  assert.equal(collision, moved, "overlapping windows are rejected without damaging the draft");
  const added = addEnvironmentWindow(moved, "classic");
  assert.equal(added.gameScene.wall.windowCenters.length, classicCenters.length + 1);
  assert.deepEqual(added.wall.windowCenters, moved.wall.windowCenters);
  validateEnvironmentDefinition(added);

  const removed = removeEnvironmentWindow(added, "classic", added.gameScene.wall.windowCenters.length - 1);
  assert.deepEqual(removed.gameScene.wall.windowCenters, classicCenters);
  assert.equal(moveEnvironmentWindow(removed, "live", 99, 0), removed);
  assert.equal(removeEnvironmentWindow(removed, "classic", -1), removed);
});
