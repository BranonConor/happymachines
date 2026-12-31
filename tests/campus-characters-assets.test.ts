import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { readRgbaPng } from "./helpers/rgba-png.mjs";

const ROOT = "tests/fixtures/campus-world-experiment";

type Clip = { path: string; size: number; anchor: [number, number]; frames?: number; directions?: string[] };

test("every campus character ships a complete, aligned, unmodified clip set", async () => {
  const manifest = JSON.parse(await readFile(join(ROOT, "review-assets/campus-characters.json"), "utf8")) as {
    directions: string[]; clips: Record<string, Clip>; characters: { id: string; root: string; status: string }[];
  };
  assert.deepEqual(manifest.characters.map(character => character.id),
    ["coworker", "coworker-teal", "coworker-mustard", "coworker-plum"]);
  const silhouettes = new Set<string>();
  for (const character of manifest.characters) {
    assert.equal(character.status, "review candidate");
    const root = join(ROOT, character.root);
    const sums = new Map((await readFile(join(root, "SHA256SUMS"), "utf8")).trim().split("\n")
      .map(line => line.split(/\s+/).reverse() as [string, string]));
    for (const [name, clip] of Object.entries(manifest.clips)) {
      for (const direction of clip.directions ?? manifest.directions) {
        for (let frame = 0; frame < (clip.frames ?? 1); frame++) {
          const path = clip.path.replace("{direction}", direction).replace("{frame}", String(frame).padStart(3, "0"));
          const bytes = await readFile(join(root, path));
          const label = `${character.id}/${path}`;
          assert.equal(createHash("sha256").update(bytes).digest("hex"), sums.get(path), `${label} hash`);
          const image = readRgbaPng(bytes);
          assert.deepEqual([image.width, image.height], [clip.size, clip.size], `${label} size`);
          let bottom = -1;
          for (let offset = 3; offset < image.pixels.length; offset += 4) {
            const alpha = image.pixels[offset]!;
            assert.ok(alpha === 0 || alpha === 255, `${label} has partial alpha`);
            if (alpha) bottom = Math.floor(offset / 4 / image.width) + 1;
          }
          // Feet may bob during a stride, but must stay near the shared ground anchor.
          assert.ok(Math.abs(bottom - clip.anchor[1]) <= 3, `${label} feet at ${bottom}, anchor ${clip.anchor[1]} (${name})`);
          if (name === "idle" && direction === "south") silhouettes.add(createHash("sha256").update(image.pixels).digest("hex"));
        }
      }
    }
  }
  assert.equal(silhouettes.size, manifest.characters.length, "characters are visually distinct");
});
