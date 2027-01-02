import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { codexExecutable } from "../server/codex-executable.js";

test("runtime manifest and lock pin the supported Codex package", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const lock = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));
  assert.equal(manifest.dependencies["@openai/codex"], "0.138.0");
  assert.equal(lock.packages[""].dependencies["@openai/codex"], "0.138.0");
  assert.equal(lock.packages["node_modules/@openai/codex"].version, "0.138.0");
});

async function executable(t: test.TestContext) {
  const root = await mkdtemp(join(tmpdir(), "hm-codex-package-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const binary = join(root, "codex");
  await writeFile(binary, "#!/bin/sh\nexit 0\n");
  await chmod(binary, 0o700);
  return binary;
}

test("default Codex selection uses the packaged binary rather than ambient PATH or desktop app", async t => {
  const bundledPath = await executable(t);
  assert.equal(await codexExecutable({ configuredPath: "", bundledPath }), bundledPath);
});

test("explicit Codex override remains authoritative and never falls back when invalid", async t => {
  const bundledPath = await executable(t);
  const configuredPath = await executable(t);
  assert.equal(await codexExecutable({ configuredPath, bundledPath }), configuredPath);
  await assert.rejects(codexExecutable({ configuredPath: `${configuredPath}-missing`, bundledPath }),
    /HAPPYMACHINES_CODEX_PATH is not executable/);
});

test("missing packaged Codex fails explicitly instead of selecting a host CLI", async t => {
  const binary = await executable(t);
  await assert.rejects(codexExecutable({ configuredPath: "", bundledPath: `${binary}-missing` }),
    /packaged Codex CLI is unavailable.*optional platform packages/);
});
