import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validateCatalog } from "../agent-inc/game/environment-catalog-validation";
import { inspectEnvironmentPackManifest, loadEnvironmentPacks } from "../agent-inc/game/environment-packs";

test("catalog worker validation preserves strict runtime and bundled pack results", async () => {
  const content = await readFile(new URL("../agent-inc/game/environments/happymachines.campus.json", import.meta.url), "utf8");
  const valid = JSON.parse(content) as unknown;
  const invalid = { version: 1, id: "happymachines.invalid" };
  const sources = [
    { fileName: "happymachines.campus.json", content },
    { fileName: "happymachines.invalid.json", content: invalid },
  ];
  const manifest = JSON.stringify({ version: 1, defaultEnvironmentId: "happymachines.campus" });
  assert.deepEqual(validateCatalog({ kind: "bundled", manifest, sources }),
    { kind: "bundled", inspection: inspectEnvironmentPackManifest(manifest, sources) });
  assert.deepEqual(validateCatalog({ kind: "runtime", environments: [valid] }), {
    kind: "runtime", definitions: loadEnvironmentPacks([sources[0]!]),
  });
  assert.throws(() => validateCatalog({ kind: "runtime", environments: [valid, invalid] }),
    /Room pack validation failed/);
});
