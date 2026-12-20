import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { TaskCheckRunner } from "../server/task-checks.js";

test("Linux project checks can write only to their worktree and private home, with no external network", {
  skip: process.platform !== "linux" && "Linux Bubblewrap boundary check",
}, async t => runBoundaryScenario(t, "linux-restricted", true));

test("macOS project checks can write only to their worktree and private home, with no external network", {
  skip: process.platform !== "darwin" && "macOS restricted sandbox boundary check",
}, async t => runBoundaryScenario(t, "macos-restricted", false));

async function runBoundaryScenario(t: TestContext, expectedMode: string, hasIsolatedTmp: boolean) {
  try {
    const response = await fetch("http://1.1.1.1", { signal: AbortSignal.timeout(2_500) });
    await response.body?.cancel();
  } catch {
    if (process.env.HM_REQUIRE_SANDBOX_NETWORK_PREFLIGHT === "1") {
      throw new Error("The host must reach the boundary-test endpoint before the restricted check can prove network isolation.");
    }
    t.skip("The host has no direct connectivity to the boundary-test endpoint.");
    return;
  }
  const hostHome = process.env.HOME;
  assert.ok(hostHome, "CI must provide a host home directory for the outside-worktree sentinel");
  const root = await mkdtemp(join(tmpdir(), "happymachines-sandbox-runtime-"));
  const worktree = join(root, "worktree");
  const nodeModules = join(worktree, "node_modules");
  const sentinel = join(hostHome, `.happymachines-host-secret-${randomUUID()}.txt`);
  const hostOutsideWrite = join(hostHome, `.happymachines-host-write-escape-${randomUUID()}.txt`);
  const tmpOutsideWrite = join(tmpdir(), `happymachines-sandbox-escape-${randomUUID()}.txt`);
  t.after(async () => {
    await rm(sentinel, { force: true });
    await rm(root, { recursive: true, force: true });
    await rm(hostOutsideWrite, { force: true });
    await rm(tmpOutsideWrite, { force: true });
  });
  await mkdir(nodeModules, { recursive: true });
  await writeFile(sentinel, "host-only secret", { flag: "wx", mode: 0o600 });
  await writeFile(join(worktree, "package.json"), JSON.stringify({
    name: "sandbox-boundary-fixture", version: "1.0.0", private: true,
    scripts: { test: "node boundary-check.cjs" },
  }));
  await writeFile(join(worktree, "boundary-check.cjs"), `
    const fs = require("node:fs");
    const hostSecretPath = ${JSON.stringify(sentinel)};
    const hostOutsideWritePath = ${JSON.stringify(hostOutsideWrite)};
    const tmpOutsideWritePath = ${JSON.stringify(tmpOutsideWrite)};
    let hostSecretReadable = false;
    let sandboxTmpWritable = false;
    let externalNetworkBlocked = false;
    try { fs.readFileSync(hostSecretPath, "utf8"); hostSecretReadable = true; } catch {}
    try { fs.writeFileSync(hostOutsideWritePath, "escaped"); } catch {}
    try { fs.writeFileSync(tmpOutsideWritePath, "escaped"); sandboxTmpWritable = true; } catch {}
    try {
      const homeProbe = require("node:path").join(process.env.HOME, "happymachines-write-probe");
      fs.writeFileSync(homeProbe, "allowed");
    } catch { process.exitCode = 1; }
    fetch("http://1.1.1.1", { signal: AbortSignal.timeout(1500) })
      .then(() => { process.exitCode = 1; })
      .catch(() => { externalNetworkBlocked = true; })
      .finally(() => fs.writeFileSync("sandbox-evidence.json", JSON.stringify({ hostSecretReadable,
        sandboxTmpWritable, externalNetworkBlocked })));
  `);
  const runner = new TaskCheckRunner();
  const policy = await runner.executionPolicy();
  assert.equal(policy.available, true, policy.description);
  assert.equal(policy.mode, expectedMode);
  const result = await runner.run(randomUUID(), worktree, "test");
  assert.equal(result.result, "passed", `${result.summary}\n${result.output}`);
  const evidence = JSON.parse(await readFile(join(worktree, "sandbox-evidence.json"), "utf8")) as {
    hostSecretReadable: boolean; sandboxTmpWritable: boolean; externalNetworkBlocked: boolean;
  };
  assert.equal(evidence.hostSecretReadable, false, "the check must not read a host file outside its worktree");
  assert.equal(evidence.sandboxTmpWritable, hasIsolatedTmp,
    hasIsolatedTmp ? "Linux should have an isolated writable temporary /tmp" : "macOS should redirect temporary files into its private home");
  assert.equal(evidence.externalNetworkBlocked, true, "the check must not reach an external host");
  await assert.rejects(readFile(hostOutsideWrite, "utf8"), { code: "ENOENT" },
    "writes beside the assigned worktree must not appear on the host");
  if (hasIsolatedTmp) {
    await assert.rejects(readFile(tmpOutsideWrite, "utf8"), { code: "ENOENT" },
      "writes to the sandbox's temporary /tmp must not appear on the host");
  }
}
