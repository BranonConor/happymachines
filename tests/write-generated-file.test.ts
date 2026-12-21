import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { writeGeneratedFileAtomically } from "../scripts/write-generated-file.mjs";

test("concurrent generated-file replacements never expose partial contents", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "happymachines-generated-file-"));
  const target = path.join(directory, "catalog.ts");
  const allowed = new Set(["previous", ...Array.from({ length: 8 }, (_, index) => `${index}:` + "x".repeat(256_000))]);
  try {
    await writeFile(target, "previous");
    let reading = true;
    const reads = (async () => {
      while (reading) {
        const contents = await readFile(target, "utf8");
        assert.ok(allowed.has(contents), `reader observed partial generated content (${contents.length} chars)`);
      }
    })();
    await Promise.all([...allowed].slice(1).map(contents => writeGeneratedFileAtomically(target, contents)));
    reading = false;
    await reads;
    assert.ok(allowed.has(await readFile(target, "utf8")));
    assert.deepEqual(await readdir(directory), ["catalog.ts"]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
