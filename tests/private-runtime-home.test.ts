import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cleanAbandonedPrivateRuntimeHomes, createPrivateRuntimeHome } from "../server/private-runtime-home.js";

const ownerFile = ".happymachines-owner.json";

test("startup cleanup removes only stale private runtime homes with dead owners", async t => {
  const abandoned = await createPrivateRuntimeHome("check");
  const active = await createPrivateRuntimeHome("preview");
  const ownerMissing = await createPrivateRuntimeHome("check");
  const directories = [abandoned, active, ownerMissing];
  t.after(() => Promise.all(directories.map(directory => rm(directory, { recursive: true, force: true }))));

  const old = Date.now() - 120_000;
  await writeFile(join(abandoned, ownerFile), JSON.stringify({ version: 1, pid: 2_147_483_647, createdAt: old }));
  await writeFile(join(active, ownerFile), JSON.stringify({ version: 1, pid: process.pid, createdAt: old }));
  await rm(join(ownerMissing, ownerFile));
  for (const directory of directories) await utimes(directory, old / 1000, old / 1000);

  assert.equal(await cleanAbandonedPrivateRuntimeHomes(), 1);
  await assert.rejects(access(abandoned), { code: "ENOENT" });
  assert.equal(JSON.parse(await readFile(join(active, ownerFile), "utf8")).pid, process.pid,
    "a live owner's private home must remain available");
  await access(ownerMissing);
});

test("startup cleanup ignores young runtime homes even when their owner is gone", async t => {
  const young = await createPrivateRuntimeHome("check");
  t.after(() => rm(young, { recursive: true, force: true }));
  await writeFile(join(young, ownerFile), JSON.stringify({ version: 1, pid: 2_147_483_647, createdAt: Date.now() }));

  assert.equal(await cleanAbandonedPrivateRuntimeHomes(), 0);
  await access(young);
});
