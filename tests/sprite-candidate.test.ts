import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { approveSpriteCandidate } from "../scripts/approve-sprite-candidate.mjs";
import { createSpriteCandidate, createSpriteCandidateBundle } from "../scripts/create-sprite-candidate.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourcePng = path.join(root, "public/assets/hd2d/happymachines-assets/plants/floor-plant-01.png");

test("studio cabinet retains its reviewed pixels and ground anchor", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const asset = manifest.assets.find((entry: { id: string }) => entry.id === "studio-file-cabinet-review-01");
  assert.ok(asset);
  assert.equal(asset.sceneEligible, true);
  assert.match(asset.status, /approved for generic room placement/);
  assert.deepEqual(asset.anchorPixels, [20, 45]);
  assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [40, 50, "binary", 1249]);
  assert.deepEqual(asset.boundsInclusive, [5, 3, 36, 44]);
  assert.equal(asset.provenance.tool, "pxl");
  assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), asset.sha256);
});

test("Mint character sheet retains its approved grid, pixels, and provenance", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const asset = manifest.assets.find((entry: { id: string }) => entry.id === "teammate-mint-cardigan-8dir-review-01");
  assert.ok(asset);
  assert.equal(asset.sceneEligible, true);
  assert.equal(asset.sceneBehavior, "character-sheet");
  assert.match(asset.status, /approved for authored character packs/);
  assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
  assert.deepEqual(asset.anchorPixels, [24, 48]);
  assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [192, 96, "binary", 5203]);
  assert.deepEqual(asset.boundsInclusive, [13, 2, 177, 93]);
  assert.equal(asset.provenance.characterId, "8d27aac1-76ce-476f-889b-f0fe3eba2fcf");
  assert.equal(asset.provenance.jobId, "3e5ae1e3-85e8-467a-864b-c4794ae53a55");
  assert.equal(asset.sha256, "a584fdbae783c462ba4884d862feca5da8b3cae32163cf451d0dc2e251dfbd11");
  assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), asset.sha256);
  const unrelated = manifest.assets.find((entry: { id: string }) => entry.id === "team-result-pop");
  assert.equal(unrelated.sceneEligible, false);
  assert.match(unrelated.status, /review candidate/);
});

test("Lilac standing sheet remains distinct from the composite runtime work atlas", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const asset = manifest.assets.find((entry: { id: string }) => entry.id === "teammate-lilac-cardigan-8dir-review-01");
  assert.ok(asset);
  const appearances = JSON.parse(await readFile(path.join(root, "agent-inc/game/characters/happymachines.coworker-appearances.json"), "utf8"));
  assert.equal(appearances.appearances.find((appearance: { id: string }) => appearance.id === "happymachines.coworker.lilac")?.silhouette, "long");
  assert.equal(asset.sceneEligible, true);
  assert.equal(asset.sceneBehavior, "character-sheet");
  assert.match(asset.status, /approved for authored character packs/);
  assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
  assert.deepEqual(asset.anchorPixels, [24, 48]);
  assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [192, 96, "binary", 5322]);
  assert.deepEqual(asset.boundsInclusive, [11, 3, 179, 92]);
  assert.equal(asset.provenance.characterId, "45ec22db-209a-45ec-9f3e-272f145d0905");
  assert.equal(asset.provenance.jobId, "2e475fd1-799c-4721-baee-92b57c334fe6");
  assert.equal(asset.sha256, "95acaa392e739f969ebf027a1ae523b22b1a94e374be07529bea20b1d3cb8acd");
  assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), asset.sha256);
  const characterDefinitions = await Promise.all(["happymachines.coworker.json", "happymachines.studio-copper.json",
    "happymachines.studio-lilac.json"].map(
    file => readFile(path.join(root, "agent-inc/game/characters", file), "utf8")));
  const mappedIntoAuthoredCharacter = characterDefinitions.some(definition =>
    definition.includes(asset.id) || definition.includes(asset.file));
  assert.equal(mappedIntoAuthoredCharacter, false, "standing art alone must not imply a selectable authored character pack");
});

test("Seafoam and Violet approved standing sheets map to standing-only selectable identities", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const expected = [
    ["seafoam", "seafoam-standing-8dir-review-01", "adult man",
      "ff8d7943-a43f-4b0b-ac4d-359e108af9cb", "2b06a676-0070-47a6-bf0c-16805beeecd1",
      "ea89f0dfd3abce5ebc3dbe3ec831d9c67b8b37a2a864c843f2a24135be74407a", 5246, [12, 4, 176, 95],
      "2026-12-21T21:58:35.497604+00:00"],
    ["violet", "violet-standing-8dir-review-01", "adult woman",
      "804413a2-a863-42ca-93a2-7ad48bbbd6f1", "c8a6b6e7-9d85-4069-ac4d-8cc1141a2b42",
      "e1e23288fb43fc7e781633bb74c1f699064e8f96f82af3d1ff8d54a269bea033", 5434, [12, 5, 180, 95],
      "2026-12-21T22:12:23.736538+00:00"],
  ] as const;
  const characterDirectory = path.join(root, "agent-inc/game/characters");
  const definitions = await Promise.all((await readdir(characterDirectory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith(".json"))
    .map(entry => readFile(path.join(characterDirectory, entry.name), "utf8")));
  for (const [name, id, description, jobId, characterId, sha256, opaquePixels, bounds, createdAt] of expected) {
    const asset = manifest.assets.find((entry: { id: string }) => entry.id === id);
    assert.ok(asset);
    assert.equal(asset.category, "characters");
    assert.equal(asset.kind, "spritesheet");
    assert.equal(asset.status, "approved for authored character packs");
    assert.equal(asset.sceneEligible, true);
    assert.equal(asset.sceneBehavior, "character-sheet");
    assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
    assert.deepEqual(asset.anchorPixels, [24, 48]);
    assert.equal(asset.anchorConvention, "Per-frame bottom-center ground anchor; top-left pixel origin");
    assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [192, 96, "binary", opaquePixels]);
    assert.deepEqual(asset.boundsInclusive, bounds);
    assert.equal(asset.source, "Pixel Lab");
    assert.equal(asset.provenance.tool, "Pixel Lab");
    assert.equal(asset.provenance.jobId, jobId);
    assert.equal(asset.provenance.characterId, characterId);
    assert.equal(asset.provenance.createdAt, createdAt);
    assert.match(asset.provenance.parameters, /create_character_pro_flash/);
    assert.match(asset.provenance.prompt, new RegExp(`original ${description}`));
    assert.match(asset.method, /Autonomous quality approval/);
    assert.match(asset.method, /not a pack or runtime assignment/);
    assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), sha256);

    const definition = JSON.parse(await readFile(path.join(characterDirectory, `happymachines.studio-${name}.json`), "utf8"))
      .characters.find((character: { id: string }) => character.id === `happymachines.studio-${name}`);
    assert.ok(definition, `${name} must have a registered authored character identity`);
    assert.equal(definition.spriteArt.staticFallback, "standing");
    assert.equal(definition.spriteArt.idle.assetId, id);
    assert.equal(definition.spriteArt.walking, undefined);
    assert.ok(definitions.some(content => content.includes(id) || content.includes(asset.file)),
      `${name} approved standing art must remain mapped to its authored character`);
  }
});

test("Olive standing sheet preserves its request, provider identity and standing-only character mapping", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const asset = manifest.assets.find((entry: { id: string }) => entry.id === "olive-standing-8dir-review-01");
  const request = JSON.parse(await readFile(path.join(root, "docs/asset-reviews/olive-generation-request.json"), "utf8"));
  const metadata = JSON.parse(await readFile(path.join(root, "docs/asset-reviews/olive-provider-metadata.json"), "utf8"));
  assert.ok(asset);
  assert.equal(asset.status, "approved for authored character packs");
  assert.equal(asset.sceneEligible, true);
  assert.equal(asset.sceneBehavior, "character-sheet");
  assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 });
  assert.deepEqual(asset.anchorPixels, [24, 48]);
  assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [192, 96, "binary", 5089]);
  assert.deepEqual(asset.boundsInclusive, [12, 5, 178, 95]);
  assert.equal(asset.provenance.jobId, "7d062ad7-7e71-4d25-bfb3-4f50d6f9306b");
  assert.equal(asset.provenance.characterId, "c477347b-3233-46c5-8019-d73e6a95f32b");
  assert.equal(metadata.states[0].character.id, asset.provenance.characterId);
  assert.equal(metadata.states[0].character.prompt, request.arguments.description);
  assert.equal(asset.provenance.prompt, request.arguments.description);
  assert.match(request.arguments.description, /original adult man/);
  assert.equal(request.arguments.seed, 2026122126);
  assert.equal(createHash("sha256").update(request.arguments.description).digest("hex"), request.descriptionUtf8Sha256);
  assert.equal(request.descriptionUtf8Sha256, "ba2b90bbb65898c8ad1ef1c2b0f962d95bc879f913959fae6dcd9bbc561d9404");
  assert.equal(asset.sha256, "e9a8e4eac1ccc7d82f3385d3106842828ecb9af59eeeff6dccbff70c90f66bfb");
  assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), asset.sha256);
  const directory = path.join(root, "agent-inc/game/characters");
  const definitionPack = JSON.parse(await readFile(path.join(directory, "happymachines.studio-olive.json"), "utf8"));
  const definition = definitionPack.characters.find((character: { id: string }) => character.id === "happymachines.studio-olive");
  assert.ok(definition);
  assert.equal(definition.spriteArt.staticFallback, "standing");
  assert.equal(definition.spriteArt.idle.assetId, asset.id);
  assert.equal(definition.spriteArt.walking, undefined);
});

test("reviewed directional walking sheets retain their grids, anchors, pixels, and provenance", async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  for (const [name, hash, opaque] of [
    ["mint", "b2e21800c148c8225806e63e36d2f97c6d123b4e1af2ae99d181513a0fe506ff", 14755],
    ["lilac", "54efcfd9d281e2a64d50a9a7cc06f560ae9b60d69d3dcfa940b9259daf4f0702", 15500],
  ] as const) {
    const asset = manifest.assets.find((entry: { id: string }) => entry.id === `teammate-${name}-walk-3dir-review-01`);
    assert.ok(asset);
    assert.equal(asset.sceneEligible, true);
    assert.equal(asset.sceneBehavior, "character-sheet");
    assert.match(asset.status, /approved for authored character packs/);
    assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 8, rows: 3 });
    assert.deepEqual(asset.anchorPixels, [24, 48]);
    assert.deepEqual([asset.width, asset.height, asset.alphaMode, asset.opaquePixels], [384, 144, "binary", opaque]);
    assert.equal(asset.provenance.tool, "Pixel Lab");
    assert.equal(asset.sha256, hash);
    assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), hash);
  }
});

function pngChunk(type: string, data: Buffer) {
  const name = Buffer.from(type, "ascii");
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([name, data])) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([size, name, data, checksum]);
}

function twoPixelPng(alpha: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.from([0, 40, 50, 60, alpha, 0, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(row)), pngChunk("IEND", Buffer.alloc(0))]);
}

function solidRgbaPng(width: number, height: number, color: readonly [number, number, number, number]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    for (let x = 0; x < width; x++) {
      for (let channel = 0; channel < 4; channel++) scanlines[row + 1 + x * 4 + channel] = color[channel];
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(scanlines)), pngChunk("IEND", Buffer.alloc(0))]);
}

const pillowAvailable = spawnSync("python3", ["-c", "import PIL"], { encoding: "utf8" }).status === 0;

test("Mint and Lilac work atlases retain reviewed provenance, anchors, and scene eligibility", { skip: pillowAvailable ? false : "Python Pillow is unavailable" }, async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets");
  const manifest = JSON.parse(await readFile(path.join(assetRoot, "manifest.json"), "utf8"));
  const candidates = [
    ["mint", "teammate-mint-work-typing-review-01", "teammate-mint-cardigan-8dir-review-01",
      "9406cf61-c08c-416b-b895-7e29b27ca0b6", "cfd7509910f1864628c8d8d85b27b4391351bdb1c8ea4bbdc7edddb3d619f71b"],
    ["lilac", "teammate-lilac-work-typing-review-01", "teammate-lilac-cardigan-8dir-review-01",
      "dac0670e-c5a1-4510-ac3c-16c335ced4c3", "e2cc101da6277dbf5cb2ebadcb8288fa3c36e7a1cb1a43c6bc1a95e5371ff487"],
  ] as const;
  for (const [, id, , jobId, hash] of candidates) {
    const asset = manifest.assets.find((entry: { id: string }) => entry.id === id);
    assert.ok(asset);
    assert.equal(asset.status, "approved for authored character packs");
    assert.equal(asset.sceneEligible, true);
    assert.equal(asset.sceneBehavior, "character-sheet");
    assert.deepEqual(asset.anchorPixels, [24, 48]);
    assert.equal(asset.anchorConvention, "Per-frame bottom-center ground anchor; top-left pixel origin");
    assert.deepEqual(asset.frameGrid, { frameWidth: 48, frameHeight: 48, columns: 4, rows: 5 });
    assert.equal(asset.alphaMode, "binary");
    assert.equal(asset.opaquePixels, id.includes("mint") ? 15452 : 16256);
    assert.deepEqual(asset.boundsInclusive, id.includes("mint") ? [10, 2, 181, 239] : [10, 3, 181, 239]);
    assert.equal(asset.provenance.tool, "Pixel Lab");
    assert.equal(asset.provenance.jobId, jobId);
    assert.equal(asset.provenance.characterId, id.includes("mint")
      ? "8d27aac1-76ce-476f-889b-f0fe3eba2fcf" : "45ec22db-209a-45ec-9f3e-272f145d0905");
    assert.doesNotMatch(asset.provenance.parameters, /unavailable|not recoverable/i);
    assert.doesNotMatch(asset.provenance.prompt, /NOT RECOVERABLE/);
    if (id.includes("mint")) {
      for (const sourceJob of ["6397a8ab-32c8-429b-bbee-41aad5fe4430", "ac0ae834-69c6-4e52-8629-673c97a5c199",
        "9406cf61-c08c-416b-b895-7e29b27ca0b6", "72421770-be9e-453c-a8e8-5b062454b0d1"]) {
        assert.ok(asset.provenance.parameters.includes(sourceJob));
        assert.ok(asset.provenance.prompt.includes(sourceJob));
      }
    } else {
      assert.ok(asset.provenance.parameters.includes(jobId));
      assert.match(asset.provenance.prompt, /three separate four-frame directional seated-working clips/);
    }
    assert.equal(asset.sha256, hash);
    assert.equal(createHash("sha256").update(await readFile(path.join(assetRoot, asset.file))).digest("hex"), hash);
  }
  const inspected = spawnSync("python3", ["-c", [
    "import json, runpy, sys",
    "from pathlib import Path",
    "from PIL import Image, ImageChops",
    "root = Path(sys.argv[1])",
    "manifest = json.loads((root / 'manifest.json').read_text())",
    "assets = {asset['id']: asset for asset in manifest['assets']}",
    "repo = root.parents[3]",
    "palette_for = runpy.run_path(str(repo / 'scripts/pack-character-work.py'))['approved_palette']",
    "for name, appearance, asset_id, standing_id in [",
    "    ('mint', 'happymachines.coworker.mint', 'teammate-mint-work-typing-review-01', 'teammate-mint-cardigan-8dir-review-01'),",
    "    ('lilac', 'happymachines.coworker.lilac', 'teammate-lilac-work-typing-review-01', 'teammate-lilac-cardigan-8dir-review-01'),",
    "]:",
    "    sheet = Image.open(root / assets[asset_id]['file']).convert('RGBA')",
    "    standing = Image.open(root / assets[standing_id]['file']).convert('RGBA')",
    "    assert sheet.size == (192, 240), (name, sheet.size)",
    "    assert ImageChops.difference(sheet.crop((0, 0, 192, 96)), standing).getbbox() is None, name",
    "    assert set(sheet.getchannel('A').getdata()) <= {0, 255}, name",
    "    palette = set(palette_for(appearance))",
    "    assert all((r, g, b) in palette for r, g, b, a in sheet.getdata() if a), name",
    "    for row in (2, 3, 4):",
    "        frames = [sheet.crop((column * 48, row * 48, (column + 1) * 48, (row + 1) * 48)) for column in range(4)]",
    "        assert len({frame.tobytes() for frame in frames}) == 4, (name, row, 'duplicate frames')",
    "        anchors = []",
    "        for frame in frames:",
    "            alpha = frame.getchannel('A')",
    "            bounds = alpha.getbbox()",
    "            assert bounds, (name, row, 'empty frame')",
    "            bottom = bounds[3] - 1",
    "            xs = [x for x in range(48) if alpha.getpixel((x, bottom))]",
    "            anchors.append((sum(xs) / len(xs), bottom))",
    "        assert max(x for x, _ in anchors) - min(x for x, _ in anchors) <= 1, (name, row, anchors)",
    "        assert {y for _, y in anchors} == {47}, (name, row, anchors)",
  ].join("\n"), assetRoot], { encoding: "utf8" });
  assert.equal(inspected.status, 0, inspected.stderr || inspected.stdout);
});

test("walking frames stay centered near their ground anchor and have distinct poses", { skip: pillowAvailable ? false : "Python Pillow is unavailable" }, async () => {
  const assetRoot = path.join(root, "public/assets/hd2d/happymachines-assets/candidates/characters");
  for (const name of ["mint", "lilac"]) {
    const inspected = spawnSync("python3", ["-c", [
      "from PIL import Image",
      "import json,sys",
      "im=Image.open(sys.argv[1]).convert('RGBA')",
      "rows=[]",
      "for row in range(3):",
      " frames=[im.crop((i*48,row*48,(i+1)*48,(row+1)*48)) for i in range(8)]",
      " rows.append({'bounds':[f.getchannel('A').getbbox() for f in frames],'unique':len({f.tobytes() for f in frames})})",
      "print(json.dumps(rows))",
    ].join("\n"), path.join(assetRoot, `teammate-${name}-walk-3dir-review-01.png`)], { encoding: "utf8" });
    assert.equal(inspected.status, 0, inspected.stderr);
    const rows: { bounds: [number, number, number, number][]; unique: number }[] = JSON.parse(inspected.stdout);
    assert.equal(rows.length, 3);
    for (const row of rows) {
      assert.equal(row.bounds.length, 8);
      assert.equal(row.unique, 8);
      for (const [left, top, right, bottom] of row.bounds) {
        assert.ok(left < 24 && right > 24 && top > 0 && bottom >= 44 && bottom <= 47,
          `${name} frame does not fit its 48px canvas and [24,48] ground anchor`);
      }
    }
  }
});

test("character appearance packer uses the selected canonical palette and can align ground contact", { skip: pillowAvailable ? false : "Python Pillow is unavailable" }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-character-appearance-"));
  try {
    const source = path.join(directory, "directions");
    const output = path.join(directory, "lilac-packed.png");
    await mkdir(source);
    const sourcePng = solidRgbaPng(48, 48, [0xb2, 0x9a, 0xcb, 0xff]);
    for (const direction of ["south", "east", "north", "west", "south-east", "north-east", "north-west", "south-west"]) {
      await writeFile(path.join(source, `${direction}.png`), sourcePng);
    }
    const packed = spawnSync("python3", [path.join(root, "scripts/pack-character-appearance.py"),
      "--appearance-id", "happymachines.coworker.lilac", source, output], { cwd: root, encoding: "utf8" });
    assert.equal(packed.status, 0, packed.stderr || packed.stdout);
    assert.match(packed.stdout, /Packed 8 frames for happymachines\.coworker\.lilac/);

    const inspected = spawnSync("python3", ["-c",
      "from PIL import Image; import json,sys; im=Image.open(sys.argv[1]).convert('RGBA'); pixels=list(im.getdata()); print(json.dumps({'size':im.size,'alphas':sorted({p[3] for p in pixels}),'colors':sorted({p[:3] for p in pixels if p[3]} )}))",
      output], { cwd: root, encoding: "utf8" });
    assert.equal(inspected.status, 0, inspected.stderr || inspected.stdout);
    assert.deepEqual(JSON.parse(inspected.stdout), { size: [192, 96], alphas: [255], colors: [[0xb2, 0x9a, 0xcb]] });

    const floatingSource = path.join(directory, "floating");
    const alignedOutput = path.join(directory, "aligned.png");
    await mkdir(floatingSource);
    const createFrames = spawnSync("python3", ["-c", [
      "from PIL import Image",
      "from pathlib import Path",
      "import sys",
      "source=Path(sys.argv[1])",
      "directions=('south','east','north','west','south-east','north-east','north-west','south-west')",
      "for direction in directions:",
      " im=Image.new('RGBA',(48,48),(0,0,0,0))",
      " for y in range(10,40):",
      "  for x in range(12,36): im.putpixel((x,y),(178,154,203,255))",
      " im.save(source/f'{direction}.png')",
    ].join("\n"), floatingSource], { cwd: root, encoding: "utf8" });
    assert.equal(createFrames.status, 0, createFrames.stderr);
    const aligned = spawnSync("python3", [path.join(root, "scripts/pack-character-appearance.py"),
      "--appearance-id", "happymachines.coworker.lilac", "--align-ground-contact", floatingSource, alignedOutput],
    { cwd: root, encoding: "utf8" });
    assert.equal(aligned.status, 0, aligned.stderr || aligned.stdout);
    assert.match(aligned.stdout, /ground-shifts=8,8,8,8,8,8,8,8/);
    const anchors = spawnSync("python3", ["-c", [
      "from PIL import Image",
      "import json,sys",
      "im=Image.open(sys.argv[1]).convert('RGBA')",
      "rows=[]",
      "for i in range(8):",
      " x=(i%4)*48; y=(i//4)*48",
      " visible=[py-y for py in range(y,y+48) for px in range(x,x+48) if im.getpixel((px,py))[3]]",
      " rows.append([min(visible),max(visible)])",
      "print(json.dumps(rows))",
    ].join("\n"), alignedOutput], { cwd: root, encoding: "utf8" });
    assert.equal(anchors.status, 0, anchors.stderr);
    assert.deepEqual(JSON.parse(anchors.stdout), Array.from({ length: 8 }, () => [18, 47]));

    const unknownAppearance = spawnSync("python3", [path.join(root, "scripts/pack-character-appearance.py"),
      "--appearance-id", "happymachines.coworker.unknown", source, path.join(directory, "unknown.png")],
    { cwd: root, encoding: "utf8" });
    assert.notEqual(unknownAppearance.status, 0);
    assert.match(unknownAppearance.stderr, /Unknown coworker appearance/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("walking packer preserves the frame grid and rejects clipped or missing frames", { skip: pillowAvailable ? false : "Python Pillow is unavailable" }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-character-walk-"));
  try {
    const source = path.join(directory, "source");
    const output = path.join(directory, "walk.png");
    const createFrames = spawnSync("python3", ["-c", [
      "from pathlib import Path",
      "from PIL import Image",
      "import sys",
      "root=Path(sys.argv[1])",
      "for direction in ('east','north','west'):",
      " p=root/direction; p.mkdir(parents=True)",
      " for i in range(8):",
      "  im=Image.new('RGBA',(64,64)); im.paste((178,154,203,255),(24+i%2,16,40+i%2,54)); im.save(p/f'frame_{i:03}.png')",
    ].join("\n"), source], { cwd: root, encoding: "utf8" });
    assert.equal(createFrames.status, 0, createFrames.stderr);
    const pack = (destination: string) => spawnSync("python3", [path.join(root, "scripts/pack-character-walk.py"),
      "--appearance-id", "happymachines.coworker.lilac", source, destination], { cwd: root, encoding: "utf8" });
    const packed = pack(output);
    assert.equal(packed.status, 0, packed.stderr);
    assert.match(packed.stdout, /3 directions x 8 frames/);
    assert.match(packed.stdout, /off-palette=0/);
    const inspected = spawnSync("python3", ["-c",
      "from PIL import Image; import json,sys; im=Image.open(sys.argv[1]).convert('RGBA'); print(json.dumps([im.size,sorted(set(im.getchannel('A').getdata()))]))",
      output], { cwd: root, encoding: "utf8" });
    assert.equal(inspected.status, 0, inspected.stderr);
    assert.deepEqual(JSON.parse(inspected.stdout), [[384, 144], [0, 255]]);

    const frame = path.join(source, "east", "frame_000.png");
    const originalFrame = await readFile(frame);
    const clip = spawnSync("python3", ["-c",
      "from PIL import Image; import sys; im=Image.open(sys.argv[1]); im.putpixel((0,0),(1,2,3,255)); im.save(sys.argv[1])",
      frame], { encoding: "utf8" });
    assert.equal(clip.status, 0, clip.stderr);
    const clipped = pack(path.join(directory, "clipped.png"));
    assert.notEqual(clipped.status, 0);
    assert.match(clipped.stderr, /crop would clip visible pixels/);
    await writeFile(frame, originalFrame);
    await rm(path.join(source, "north", "frame_007.png"));
    const missing = pack(path.join(directory, "missing.png"));
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /expected exactly 8 sequential frames/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("catalog validates declared pixel metadata without changing its deterministic output", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-pixel-validation-"));
  try {
    const scripts = path.join(directory, "scripts");
    const assets = path.join(directory, "public/assets/hd2d/happymachines-assets");
    const output = path.join(directory, "agent-inc/game/sprite-catalog.generated.ts");
    const manifestFile = path.join(assets, "manifest.json");
    await Promise.all([mkdir(scripts, { recursive: true }), mkdir(assets, { recursive: true }),
      mkdir(path.dirname(output), { recursive: true })]);
    await Promise.all([copyFile(path.join(root, "scripts/generate-sprite-catalog.mjs"), path.join(scripts, "generate-sprite-catalog.mjs")),
      copyFile(path.join(root, "scripts/png-inspection.mjs"), path.join(scripts, "png-inspection.mjs")),
      copyFile(path.join(root, "scripts/write-generated-file.mjs"), path.join(scripts, "write-generated-file.mjs"))]);
    const generate = () => spawnSync(process.execPath, [path.join(scripts, "generate-sprite-catalog.mjs")], { encoding: "utf8" });
    const entry = { id: "pixel-check", file: "pixel-check.png", width: 2, height: 1,
      rgba: true, alphaMode: "binary", opaquePixels: 1, boundsInclusive: [0, 0, 0, 0] };
    const writeEntry = (patch: Record<string, unknown>) =>
      writeFile(manifestFile, JSON.stringify({ version: 1, assets: [{ ...entry, ...patch }] }));
    await writeFile(path.join(assets, entry.file), twoPixelPng(255));
    await writeEntry({});
    let result = generate();
    assert.equal(result.status, 0, result.stderr);
    const validOutput = await readFile(output, "utf8");
    result = generate();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(output, "utf8"), validOutput);

    for (const [patch, message] of [
      [{ rgba: false }, /must declare RGBA/],
      [{ alphaMode: "unknown" }, /invalid alpha mode/],
      [{ alphaMode: "opaque" }, /contains transparent pixels/],
      [{ opaquePixels: 2 }, /visible-pixel count/],
      [{ boundsInclusive: [0, 0, 1, 0] }, /visible-pixel bounds/],
    ] as const) {
      await writeEntry(patch);
      result = generate();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, message);
      assert.equal(await readFile(output, "utf8"), validOutput, "failed validation must not publish a catalog");
    }
    await writeEntry({});
    await writeFile(path.join(assets, entry.file), twoPixelPng(128));
    result = generate();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /contains partially transparent pixels/);
    assert.equal(await readFile(output, "utf8"), validOutput);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("sprite showcase bundle stages a safe review candidate without hand-editing the manifest", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-bundle-"));
  try {
    const assets = path.join(directory, "assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const png = await readFile(sourcePng);
    const candidate = await createSpriteCandidateBundle({
      bundle: { version: 1, asset: { id: "fern-floor-import", category: "plants", tool: "pxl",
        parameters: "canvas=96x135", prompt: "Create a small fern." }, imageBase64: png.toString("base64") },
      manifestFile, assetDirectory: assets, createdAt: "2026-12-16T12:00:00.000Z",
    });
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    assert.equal(candidate.sceneEligible, false);
    assert.equal("prompt" in candidate.provenance ? candidate.provenance.prompt : undefined, "Create a small fern.");
    assert.equal(manifest.assets[0].id, "fern-floor-import");
    assert.deepEqual(await readFile(path.join(assets, candidate.file)), png);
    const damagedPng = Buffer.from(png);
    const idatStart = damagedPng.indexOf("IDAT");
    const idatLength = damagedPng.readUInt32BE(idatStart - 4);
    damagedPng[idatStart + 4 + idatLength] ^= 1;
    await assert.rejects(createSpriteCandidateBundle({ bundle: {
      version: 1, asset: { id: "damaged-fern", category: "plants", tool: "pxl", parameters: "x", prompt: "y" },
      imageBase64: damagedPng.toString("base64"),
    }, manifestFile, assetDirectory: assets }), /damaged IDAT chunk/);
    assert.equal(JSON.parse(await readFile(manifestFile, "utf8")).assets.length, 1,
      "damaged source must not leave a partial manifest entry");
    await assert.rejects(createSpriteCandidateBundle({ bundle: {
      version: 1, asset: { id: "invalid", category: "plants", tool: "pxl", parameters: "x", prompt: "y", assetDirectory: "/tmp/outside" },
      imageBase64: png.toString("base64"),
    }, manifestFile, assetDirectory: assets }), /unsupported fields/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("manual sprite imports record origin without fabricated generation provenance", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-manual-sprite-"));
  try {
    const assets = path.join(directory, "assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const png = await readFile(sourcePng);
    const candidate = await createSpriteCandidateBundle({ bundle: {
      version: 1, asset: { id: "fern-manual-import", category: "plants", manualSource: "Artist supplied PNG, received 2026-12-16" },
      imageBase64: png.toString("base64"),
    }, manifestFile, assetDirectory: assets, createdAt: "2026-12-16T12:00:00.000Z" });
    assert.equal(candidate.sceneEligible, false);
    assert.equal(candidate.source, "manual import");
    assert.deepEqual(candidate.provenance, { type: "manual import", origin: "Artist supplied PNG, received 2026-12-16", importedAt: "2026-12-16T12:00:00.000Z" });
    assert.equal("prompt" in candidate.provenance, false);
    assert.equal("jobId" in candidate.provenance, false);
    await assert.rejects(createSpriteCandidateBundle({ bundle: {
      version: 1, asset: { id: "missing-origin", category: "plants", manualSource: "  " }, imageBase64: png.toString("base64"),
    }, manifestFile, assetDirectory: assets }), /where the asset came from/);
    await assert.rejects(createSpriteCandidateBundle({ bundle: {
      version: 1, asset: { id: "bad-image", category: "plants", manualSource: "Artist supplied" }, imageBase64: "bm90IGEgcG5n",
    }, manifestFile, assetDirectory: assets }), /must be a PNG/);
    assert.equal(JSON.parse(await readFile(manifestFile, "utf8")).assets.length, 1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("sprite candidate intake records an exact frame grid and Pixel Lab character provenance", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-sheet-candidate-"));
  try {
    const assets = path.join(directory, "assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const candidate = await createSpriteCandidate({ sourcePath: sourcePng, id: "seated-teammate-review",
      category: "characters", tool: "Pixel Lab", characterId: "pixel-lab-character-id", parameters: "47x65 frames; 2 columns × 2 rows; four frames",
      prompt: "Create the same seated typing pose in four directions.", frameGrid: { frameWidth: 47, frameHeight: 65, columns: 2, rows: 2 },
      manifestFile, assetDirectory: assets, createdAt: "2026-12-21T00:00:00.000Z" });
    assert.equal(candidate.kind, "spritesheet");
    assert.deepEqual(candidate.frameGrid, { frameWidth: 47, frameHeight: 65, columns: 2, rows: 2 });
    assert.equal(candidate.sceneEligible, false);
    assert.deepEqual(candidate.provenance, { tool: "Pixel Lab", characterId: "pixel-lab-character-id",
      parameters: "47x65 frames; 2 columns × 2 rows; four frames",
      prompt: "Create the same seated typing pose in four directions.", createdAt: "2026-12-21T00:00:00.000Z" });
    await assert.rejects(createSpriteCandidate({ sourcePath: sourcePng, id: "bad-seated-teammate-review",
      category: "characters", tool: "Pixel Lab", characterId: "pixel-lab-character-id", parameters: "bad grid",
      prompt: "Create the same seated typing pose.", frameGrid: { frameWidth: 48, frameHeight: 48, columns: 4, rows: 2 },
      manifestFile, assetDirectory: assets }), /frame grid.*match the PNG dimensions/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("candidate bundle command refreshes the review catalog automatically", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-bundle-cli-"));
  try {
    const scripts = path.join(directory, "scripts");
    const assets = path.join(directory, "public/assets/hd2d/happymachines-assets");
    const generatedCatalog = path.join(directory, "agent-inc/game/sprite-catalog.generated.ts");
    const manifestFile = path.join(assets, "manifest.json");
    const bundleFile = path.join(directory, "fern.review-candidate.json");
    await Promise.all([mkdir(scripts, { recursive: true }), mkdir(assets, { recursive: true }),
      mkdir(path.dirname(generatedCatalog), { recursive: true })]);
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    await Promise.all([copyFile(path.join(root, "scripts/create-sprite-candidate.mjs"), path.join(scripts, "create-sprite-candidate.mjs")),
      copyFile(path.join(root, "scripts/generate-sprite-catalog.mjs"), path.join(scripts, "generate-sprite-catalog.mjs")),
      copyFile(path.join(root, "scripts/png-inspection.mjs"), path.join(scripts, "png-inspection.mjs")),
      copyFile(path.join(root, "scripts/write-generated-file.mjs"), path.join(scripts, "write-generated-file.mjs"))]);
    const png = await readFile(sourcePng);
    await writeFile(bundleFile, JSON.stringify({ version: 1, asset: { id: "fern-cli-review", category: "plants",
      tool: "pxl", parameters: "canvas=96x135", prompt: "Create a small fern." }, imageBase64: png.toString("base64") }));
    const result = spawnSync(process.execPath, [path.join(scripts, "create-sprite-candidate.mjs"), "--bundle", bundleFile], {
      cwd: directory, encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const catalogSource = await readFile(generatedCatalog, "utf8");
    const catalogJson = catalogSource.match(/export const SPRITE_CATALOG = ([\s\S]*?) as const;/)?.[1];
    assert.ok(catalogJson);
    const catalog = JSON.parse(catalogJson) as Array<Record<string, unknown>>;
    const candidate = catalog.find(asset => asset.id === "fern-cli-review");
    assert.ok(candidate);
    assert.equal(candidate.sceneEligible, undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("explicit sprite approval records a checked anchor and unlocks generic room placement", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-approval-"));
  try {
    const assets = path.join(directory, "public/assets/hd2d/happymachines-assets");
    const manifestFile = path.join(assets, "manifest.json");
    const scripts = path.join(directory, "scripts");
    const generatedCatalog = path.join(directory, "agent-inc/game/sprite-catalog.generated.ts");
    await Promise.all([mkdir(assets, { recursive: true }), mkdir(scripts, { recursive: true }),
      mkdir(path.dirname(generatedCatalog), { recursive: true })]);
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const candidate = await createSpriteCandidate({ sourcePath: sourcePng, id: "fern-approval-review",
      category: "plants", tool: "pxl", parameters: "canvas=94x130", prompt: "Review this fern.",
      manifestFile, assetDirectory: assets });
    const character = await createSpriteCandidate({ sourcePath: sourcePng, id: "person-approval-review",
      category: "characters", tool: "pxl", parameters: "canvas=94x130", prompt: "Review this character.",
      manifestFile, assetDirectory: assets });
    const effect = await createSpriteCandidate({ sourcePath: sourcePng, id: "complete-pop-review",
      category: "vfx", tool: "pxl", parameters: "canvas=94x130", prompt: "Review a task completion mark.",
      manifestFile, assetDirectory: assets });
    const marker = await createSpriteCandidate({ sourcePath: sourcePng, id: "ceo-marker-review",
      category: "vfx", tool: "pxl", parameters: "canvas=94x130", prompt: "Review a CEO marker.",
      manifestFile, assetDirectory: assets });
    await assert.rejects(approveSpriteCandidate({ id: candidate.id, anchorPixels: [95, 20], manifestFile,
      assetDirectory: assets, refreshCatalog: async () => undefined }), /inside the 94×130 image/);
    await assert.rejects(approveSpriteCandidate({ id: character.id, anchorPixels: [1, 1], manifestFile,
      assetDirectory: assets, refreshCatalog: async () => undefined }), /dedicated review flow/);
    await assert.rejects(approveSpriteCandidate({ id: effect.id, anchorPixels: [47, 65], manifestFile,
      assetDirectory: assets, refreshCatalog: async () => undefined }), /explicit supported scene behavior/);
    await assert.rejects(approveSpriteCandidate({ id: effect.id, anchorPixels: [46, 65],
      sceneBehavior: "live-completion-notice", manifestFile, assetDirectory: assets,
      refreshCatalog: async () => undefined }), /center pivot/);
    await assert.rejects(approveSpriteCandidate({ id: candidate.id, anchorPixels: [47, 129], manifestFile,
      assetDirectory: assets, refreshCatalog: async () => { throw new Error("simulated catalog failure"); } }), /rolled back/);
    assert.equal(JSON.parse(await readFile(manifestFile, "utf8")).assets[0].sceneEligible, false,
      "failed catalog generation must roll approval back");
    await Promise.all([copyFile(path.join(root, "scripts/approve-sprite-candidate.mjs"), path.join(scripts, "approve-sprite-candidate.mjs")),
      copyFile(path.join(root, "scripts/generate-sprite-catalog.mjs"), path.join(scripts, "generate-sprite-catalog.mjs")),
      copyFile(path.join(root, "scripts/png-inspection.mjs"), path.join(scripts, "png-inspection.mjs")),
      copyFile(path.join(root, "scripts/write-generated-file.mjs"), path.join(scripts, "write-generated-file.mjs"))]);
    const result = spawnSync(process.execPath, [path.join(scripts, "approve-sprite-candidate.mjs"),
      "--id", candidate.id, "--anchor", "47,129"], { cwd: directory, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const catalogSource = await readFile(generatedCatalog, "utf8");
    const catalogJson = catalogSource.match(/export const SPRITE_CATALOG = ([\s\S]*?) as const;/)?.[1];
    assert.ok(catalogJson);
    const catalog = JSON.parse(catalogJson) as Array<Record<string, unknown>>;
    const approved = catalog.find(asset => asset.id === candidate.id);
    assert.equal(approved?.sceneEligible, true);
    assert.deepEqual(approved?.anchorPixels, [47, 129]);
    assert.equal(approved?.status, "approved for generic room placement");
    const effectResult = await approveSpriteCandidate({ id: effect.id, anchorPixels: [47, 65],
      sceneBehavior: "live-completion-notice", manifestFile, assetDirectory: assets,
      refreshCatalog: async () => {
        const generated = spawnSync(process.execPath, [path.join(scripts, "generate-sprite-catalog.mjs")],
          { cwd: directory, encoding: "utf8" });
        if (generated.status !== 0) throw new Error(generated.stderr || generated.stdout);
      } });
    assert.equal(effectResult.sceneBehavior, "live-completion-notice");
    assert.equal(effectResult.status, "approved for live task completion cue");
    const effectCatalogSource = await readFile(generatedCatalog, "utf8");
    const effectCatalogJson = effectCatalogSource.match(/export const SPRITE_CATALOG = ([\s\S]*?) as const;/)?.[1];
    assert.ok(effectCatalogJson);
    const effectCatalog = JSON.parse(effectCatalogJson) as Array<Record<string, unknown>>;
    const approvedEffect = effectCatalog.find(asset => asset.id === effect.id);
    assert.equal(approvedEffect?.sceneEligible, true);
    assert.equal(approvedEffect?.sceneBehavior, "live-completion-notice");
    const approvedMarker = await approveSpriteCandidate({ id: marker.id, anchorPixels: [47, 65],
      sceneBehavior: "ceo-location-marker", manifestFile, assetDirectory: assets,
      refreshCatalog: async () => {
        const generated = spawnSync(process.execPath, [path.join(scripts, "generate-sprite-catalog.mjs")],
          { cwd: directory, encoding: "utf8" });
        if (generated.status !== 0) throw new Error(generated.stderr || generated.stdout);
      } });
    assert.equal(approvedMarker.status, "approved for CEO location marker");
    assert.equal(approvedMarker.sceneBehavior, "ceo-location-marker");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("sprite candidate intake records provenance and keeps new art out of production scenes", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-candidate-"));
  try {
    const assets = path.join(directory, "public/assets/hd2d/happymachines-assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const candidate = await createSpriteCandidate({ sourcePath: sourcePng, id: "fern-floor-review",
      category: "plants", tool: "pxl", parameters: "canvas=96x135; palette=office-green",
      prompt: "Create a compact fern with a tapered terracotta pot.", createdAt: "2026-12-16T12:00:00.000Z",
      manifestFile, assetDirectory: assets });
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    assert.equal(candidate.sceneEligible, false);
    assert.match(candidate.status, /review candidate/);
    assert.equal("tool" in candidate.provenance ? candidate.provenance.tool : undefined, "pxl");
    assert.equal("prompt" in candidate.provenance ? candidate.provenance.prompt : undefined,
      "Create a compact fern with a tapered terracotta pot.");
    assert.match(candidate.sha256, /^[a-f0-9]{64}$/);
    assert.equal(manifest.assets[0].id, candidate.id);
    assert.equal((await stat(path.join(assets, candidate.file))).size, (await stat(sourcePng)).size);

    const scripts = path.join(directory, "scripts");
    const generatedCatalog = path.join(directory, "agent-inc/game/sprite-catalog.generated.ts");
    await Promise.all([mkdir(scripts, { recursive: true }), mkdir(path.dirname(generatedCatalog), { recursive: true })]);
    await Promise.all([copyFile(path.join(root, "scripts/generate-sprite-catalog.mjs"), path.join(scripts, "generate-sprite-catalog.mjs")),
      copyFile(path.join(root, "scripts/png-inspection.mjs"), path.join(scripts, "png-inspection.mjs")),
      copyFile(path.join(root, "scripts/write-generated-file.mjs"), path.join(scripts, "write-generated-file.mjs"))]);
    const generated = spawnSync(process.execPath, [path.join(scripts, "generate-sprite-catalog.mjs")], { encoding: "utf8" });
    assert.equal(generated.status, 0, generated.stderr || generated.stdout);
    const catalogSource = await readFile(generatedCatalog, "utf8");
    const catalogJson = catalogSource.match(/export const SPRITE_CATALOG = ([\s\S]*?) as const;/)?.[1];
    assert.ok(catalogJson, "the candidate must be present in the generated review catalog");
    const catalog = JSON.parse(catalogJson) as Array<Record<string, unknown>>;
    const reviewedAsset = catalog.find(asset => asset.id === candidate.id);
    assert.ok(reviewedAsset);
    assert.equal(reviewedAsset.sceneEligible, undefined, "review candidates must not become room-placeable");
    assert.deepEqual(reviewedAsset.provenance, candidate.provenance);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("sprite candidate intake refuses duplicate IDs and never overwrites an existing file", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-candidate-"));
  try {
    const assets = path.join(directory, "assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [{ id: "fern-floor-review" }] }));
    await assert.rejects(createSpriteCandidate({ sourcePath: sourcePng, id: "fern-floor-review",
      category: "plants", tool: "pxl", parameters: "size=96", prompt: "Same id",
      manifestFile, assetDirectory: assets }), /already exists/);
    assert.equal(JSON.parse(await readFile(manifestFile, "utf8")).assets.length, 1);
    await assert.rejects(stat(path.join(assets, "candidates/plants/fern-floor-review.png")), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("sprite candidate intake leaves another process's manifest lock alone", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-sprite-candidate-"));
  try {
    const assets = path.join(directory, "assets");
    const manifestFile = path.join(assets, "manifest.json");
    await mkdir(assets, { recursive: true });
    await writeFile(manifestFile, JSON.stringify({ version: 1, assets: [] }));
    const lockFile = `${manifestFile}.candidate.lock`;
    await writeFile(lockFile, "owned by another process");
    await assert.rejects(createSpriteCandidate({ sourcePath: sourcePng, id: "fern-floor-review",
      category: "plants", tool: "pxl", parameters: "size=96", prompt: "Review this sprite",
      manifestFile, assetDirectory: assets }), { code: "EEXIST" });
    assert.equal(await readFile(lockFile, "utf8"), "owned by another process");
    await assert.rejects(stat(path.join(assets, "candidates/plants/fern-floor-review.png")), { code: "ENOENT" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
