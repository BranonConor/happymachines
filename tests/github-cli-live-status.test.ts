import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ConnectionStore } from "../server/connections.js";
import { GitHubActions } from "../server/github-actions.js";

test("opt-in supported gh status and identity agree inside the private execution profile", {
  skip: process.env.HM_GITHUB_REAL_STATUS !== "1" && "Requires explicit permission for supported gh status and identity checks",
  timeout: 360_000,
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-github-read-only-status-")));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const status = await new GitHubActions(store, root).check(true);
    assert.equal(status.status, "connected", status.message);
    assert.equal(status.secureStorage, true);
    t.diagnostic("Live supported CLI status and read-only identity check agree. No token was extracted, no authorization was initiated, and no external resource was mutated.");
  } finally { await rm(root, { recursive: true, force: true }); }
});
