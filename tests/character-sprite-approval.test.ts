import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { approveCharacterSheetCandidate } from "../scripts/approve-character-sheet-candidate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceAssets = path.join(root, "public/assets/hd2d/happymachines-assets");

async function createFixture() {
  const manifest = JSON.parse(await readFile(path.join(sourceAssets, "manifest.json"), "utf8"));
  const approvedAsset = manifest.assets.find((asset: { id: string }) => asset.id === "teammate-mint-celebration-review-01");
  assert.ok(approvedAsset);
  const candidate = { ...approvedAsset, status: "review candidate; not approved for scene use", sceneEligible: false };
  candidate.method = "Imported review candidate; Review-only; not approved for scene use.";
  delete candidate.sceneBehavior;
  delete candidate.anchorPixels;
  delete candidate.anchorConvention;
  delete candidate.alphaMode;
  delete candidate.opaquePixels;
  delete candidate.boundsInclusive;
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-character-approval-"));
  const assetDirectory = path.join(directory, "assets");
  const manifestFile = path.join(assetDirectory, "manifest.json");
  const candidateFile = path.join(assetDirectory, candidate.file);
  await mkdir(path.dirname(candidateFile), { recursive: true });
  await copyFile(path.join(sourceAssets, candidate.file), candidateFile);
  await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [candidate] }));
  return { directory, assetDirectory, manifestFile, candidate, candidateFile };
}

test("dedicated character-sheet approval validates pixels and records the reviewed pack gate", async () => {
  const fixture = await createFixture();
  try {
    const approved = await approveCharacterSheetCandidate({
      id: fixture.candidate.id,
      reviewNotes: "Office renderer checked in all facings at close and room scale under morning and evening light.",
      manifestFile: fixture.manifestFile,
      assetDirectory: fixture.assetDirectory,
      refreshCatalog: async () => undefined,
    });
    assert.equal(approved.sceneEligible, true);
    assert.equal(approved.sceneBehavior, "character-sheet");
    assert.equal(approved.status, "approved for authored character packs");
    assert.deepEqual(approved.anchorPixels, [24, 48]);
    assert.equal(approved.alphaMode, "binary");
    assert.equal(approved.opaquePixels, 9758);
    assert.deepEqual(approved.boundsInclusive, [13, 2, 232, 141]);
    assert.match(approved.method, /Office renderer checked/);
    assert.doesNotMatch(approved.method, /review-only; not approved for scene use/i);
    const saved = JSON.parse(await readFile(fixture.manifestFile, "utf8"));
    assert.equal(saved.assets[0].sceneEligible, true);
    assert.equal(saved.assets[0].sha256, fixture.candidate.sha256);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});

test("character-sheet approval rejects changed pixels and rolls back catalog failures", async () => {
  const changed = await createFixture();
  try {
    await writeFile(changed.candidateFile, Buffer.concat([await readFile(changed.candidateFile), Buffer.from([0])]));
    await assert.rejects(approveCharacterSheetCandidate({
      id: changed.candidate.id, reviewNotes: "Renderer inspected the candidate.",
      manifestFile: changed.manifestFile, assetDirectory: changed.assetDirectory,
      refreshCatalog: async () => undefined,
    }), /changed since it was reviewed/);
  } finally {
    await rm(changed.directory, { recursive: true, force: true });
  }

  const rollback = await createFixture();
  try {
    await assert.rejects(approveCharacterSheetCandidate({
      id: rollback.candidate.id, reviewNotes: "Renderer inspected the candidate.",
      manifestFile: rollback.manifestFile, assetDirectory: rollback.assetDirectory,
      refreshCatalog: async () => { throw new Error("simulated catalog failure"); },
    }), /approval was rolled back/);
    const saved = JSON.parse(await readFile(rollback.manifestFile, "utf8"));
    assert.equal(saved.assets[0].sceneEligible, false);
    assert.match(saved.assets[0].status, /review candidate/);
  } finally {
    await rm(rollback.directory, { recursive: true, force: true });
  }
});

test("character-sheet approval requires renderer notes and refuses generic sprites", async () => {
  const fixture = await createFixture();
  try {
    await assert.rejects(approveCharacterSheetCandidate({
      id: fixture.candidate.id, reviewNotes: "",
      manifestFile: fixture.manifestFile, assetDirectory: fixture.assetDirectory,
      refreshCatalog: async () => undefined,
    }), /renderer review evidence/);
    const saved = JSON.parse(await readFile(fixture.manifestFile, "utf8"));
    saved.assets[0].category = "plants";
    await writeFile(fixture.manifestFile, JSON.stringify(saved));
    await assert.rejects(approveCharacterSheetCandidate({
      id: fixture.candidate.id, reviewNotes: "Renderer inspected the candidate.",
      manifestFile: fixture.manifestFile, assetDirectory: fixture.assetDirectory,
      refreshCatalog: async () => undefined,
    }), /only accepts unapproved character spritesheets/);
  } finally {
    await rm(fixture.directory, { recursive: true, force: true });
  }
});
