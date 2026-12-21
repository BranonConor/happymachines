import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { SPRITE_CATALOG } from "../agent-inc/game/sprite-catalog.generated";
import { approveCharacterSheetCandidate } from "../scripts/approve-character-sheet-candidate.mjs";

test("Rose standing sheet keeps its reviewed pixels, frame grid and character-sheet gate", async () => {
  const assetRoot = path.resolve("public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const id = "teammate-rose-cardigan-8dir-review-01";
  const asset = manifest.assets.find((entry: { id: string }) => entry.id === id);
  assert.ok(asset);
  assert.equal(asset.status, "approved for authored character packs");
  assert.equal(asset.sceneBehavior, "character-sheet");
  assert.equal(asset.sceneEligible, true);
  assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
  assert.deepEqual(asset.anchorPixels, [24, 48]);
  assert.equal(asset.alphaMode, "binary");
  const bytes = await readFile(path.join(assetRoot, asset.file));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "6a35c83d7e7db1c48a629849ce99192fbf951a702d696123e62df10024d98b17");
  assert.equal(asset.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.ok(SPRITE_CATALOG.some(entry => entry.id === id && entry.sceneEligible === true));

  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-rose-"));
  try {
    const candidate = { ...asset, status: "review candidate", sceneEligible: false };
    delete candidate.sceneBehavior;
    const manifestFile = path.join(directory, "manifest.json");
    const destination = path.join(directory, asset.file);
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(path.join(assetRoot, asset.file), destination);
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [candidate] }));
    const reviewed = await approveCharacterSheetCandidate({
      id, reviewNotes: "Review fixture: validate the recorded Rose sheet.",
      manifestFile, assetDirectory: directory, refreshCatalog: async () => undefined,
    });
    assert.equal(reviewed.opaquePixels, 5514);
    assert.deepEqual(reviewed.boundsInclusive, [12, 2, 180, 93]);
    assert.equal(reviewed.alphaMode, "binary");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
