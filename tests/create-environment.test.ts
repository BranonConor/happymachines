import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createBlankEnvironmentDefinition, validateEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { loadEnvironmentPackManifest } from "../agent-inc/game/environment-packs.js";
import { createLiveWorldScene } from "../agent-inc-live/src/live-world-simulation.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts/create-environment.mjs");

function createRoom(args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
  });
}

test("world:new previews a room from a built-in template without writing it", () => {
  const result = createRoom(["--name", "Test Cabin", "--template", "happymachines.night-studio", "--dry-run"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Valid room pack: happymachines\.test-cabin \(Test Cabin\)/);
  assert.match(result.stdout, /No file was written/);
});

test("blank room scaffold validates, joins the shared catalog loader, and creates live scene state", () => {
  const blank = createBlankEnvironmentDefinition("happymachines.test-blank-room", "Blank Test Room");
  validateEnvironmentDefinition(blank);
  assert.equal(blank.defaultDeskCount, 1);
  assert.equal(blank.desks.length, 1, "the scaffold retains one required starter workstation");
  assert.equal(blank.plants.length, 0);
  assert.equal(blank.spritePlacements.length, 0);
  assert.equal(blank.geometryPlacements.length, 0);
  assert.equal(blank.characterPlacements.length, 0);
  assert.equal(blank.sign, undefined, "the blank scaffold should not inherit HappyMachines branding");
  assert.equal(blank.gameScene.titleSign, undefined);

  const loaded = loadEnvironmentPackManifest({ version: 1, defaultEnvironmentId: blank.id }, [{
    fileName: `${blank.id}.json`, content: JSON.stringify(blank),
  }]);
  assert.deepEqual(loaded.definitions.map(environment => environment.id), [blank.id]);
  const scene = createLiveWorldScene(blank, 0.5);
  assert.equal(scene.mode, "live");
  assert.equal(scene.agents.length, 1);
  assert.deepEqual(scene.activeAgentSlots, []);
});

test("world:new previews a blank room without writing it", () => {
  const result = createRoom(["--name", "Empty Cabin", "--blank", "--dry-run"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Valid room pack: happymachines\.empty-cabin \(Empty Cabin\)/);
  assert.match(result.stdout, /Based on a blank room scaffold\. No file was written/);
});

test("world:new accepts a workbench-exported room pack as configuration", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-world-new-"));
  try {
    const source = await readFile(path.join(root, "agent-inc/game/environments/happymachines.night-studio.json"), "utf8");
    const from = path.join(directory, "room-draft.json");
    await writeFile(from, source);
    const result = createRoom(["--name", "Imported Test Room", "--from", from, "--dry-run"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Valid room pack: happymachines\.imported-test-room \(Imported Test Room\)/);
    assert.match(result.stdout, /Based on room-draft\.json\. No file was written/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("world:new rejects unknown template names without making room files", () => {
  const result = createRoom(["--name", "Missing Room", "--template", "missing.template", "--dry-run"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Template "missing\.template" was not found/);
});
