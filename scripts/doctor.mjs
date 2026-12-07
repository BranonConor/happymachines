#!/usr/bin/env node
import { access, constants, lstat, readFile, readdir, statfs } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const expectedNode = packageJson.engines?.node;
const expectedNpm = packageJson.packageManager?.replace(/^npm@/, "");
const checks = [];
const worktreeNotes = [];

function report(label, ok, detail, warning = false) {
  checks.push({ label, ok, warning, detail });
}

async function measureTree(rootPath) {
  const pending = [rootPath];
  let bytes = 0;
  let files = 0;
  while (pending.length) {
    const directory = pending.pop();
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) {
      if (error?.code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) pending.push(filePath);
      else if (entry.isFile()) {
        try {
          bytes += (await lstat(filePath)).size;
          files += 1;
        } catch (error) {
          if (error?.code !== "ENOENT") throw error;
        }
      }
    }
  }
  return { bytes, files };
}

const nodeVersion = process.versions.node;
const npmVersion = spawnSync("npm", ["--version"], { encoding: "utf8" });
const actualNpm = npmVersion.status === 0 ? npmVersion.stdout.trim() : "unavailable";
report("Pinned Node.js", nodeVersion === expectedNode, `${nodeVersion} (project requires ${expectedNode})`);
report("Pinned npm", actualNpm === expectedNpm, `${actualNpm} (project requires ${expectedNpm})`);

for (const dependency of ["vite", "tsx", "typescript"]) {
  try {
    await access(path.join(root, "node_modules", dependency, "package.json"), constants.R_OK);
    report(`Dependency: ${dependency}`, true, "installed");
  } catch {
    report(`Dependency: ${dependency}`, false, "missing; run npm install");
  }
}

for (const [label, script] of [
  ["Sprite catalog", "scripts/generate-sprite-catalog.mjs"],
  ["Character catalog", "scripts/generate-character-packs.mjs"],
]) {
  const result = spawnSync(process.execPath, [script, "--check"], { cwd: root, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  report(label, result.status === 0, result.status === 0 ? "up to date" : output || "could not validate catalog");
}

try {
  const filesystem = await statfs(root);
  const freeBytes = Number(filesystem.bavail) * Number(filesystem.bsize);
  const free = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(freeBytes / 1024 ** 3);
  report("Free disk space", true, `${free} GB available`, freeBytes < 1024 ** 3);
} catch (error) {
  report("Free disk space", true, `could not read (${error instanceof Error ? error.message : String(error)})`, true);
}

try {
  const worktreeRoot = path.resolve(root, ".local/worktrees");
  const statePath = path.resolve(root, ".local/happymachines-dev-state.json");
  const ownerLockPath = `${statePath}.owner`;
  let savedWorktrees = [];
  let stateAvailable = true;
  try {
    const state = JSON.parse(await readFile(statePath, "utf8"));
    savedWorktrees = Array.isArray(state.worktrees) ? state.worktrees : [];
  } catch (error) {
    if (error?.code === "ENOENT") stateAvailable = false;
    else throw new Error(`could not read saved room state (${error instanceof Error ? error.message : String(error)})`);
  }
  try {
    const ownerPid = Number((await readFile(ownerLockPath, "utf8")).trim());
    let ownerActive = false;
    if (Number.isSafeInteger(ownerPid) && ownerPid > 1) {
      try { process.kill(ownerPid, 0); ownerActive = true; }
      catch (error) { ownerActive = error?.code !== "ESRCH"; }
    }
    report("Room state owner", ownerActive, ownerActive
      ? `currently open by HappyMachines process ${ownerPid}`
      : "a stale startup lock will be cleared on the next launch", !ownerActive);
  } catch (error) {
    if (error?.code === "ENOENT") report("Room state owner", true, "no HappyMachines server currently owns the saved room");
    else report("Room state owner", true, `could not read ownership lock (${error instanceof Error ? error.message : String(error)})`, true);
  }
  const linkedPaths = new Set(savedWorktrees
    .filter((tree) => typeof tree?.path === "string")
    .map((tree) => path.resolve(tree.path)));
  const agents = await readdir(worktreeRoot, { withFileTypes: true }).catch(error => {
    if (error?.code === "ENOENT") return [];
    throw error;
  });
  let worktreeCount = 0;
  let unlinkedCount = 0;
  const unlinkedWorktrees = [];
  for (const agent of agents) {
    if (!agent.isDirectory()) continue;
    const agentPath = path.join(worktreeRoot, agent.name);
    const taskEntries = await readdir(agentPath, { withFileTypes: true }).catch(error => {
      if (error?.code === "ENOENT") return [];
      throw error;
    });
    for (const task of taskEntries) {
      if (!task.isDirectory()) continue;
      worktreeCount += 1;
      const taskPath = path.resolve(agentPath, task.name);
      if (linkedPaths.has(taskPath)) continue;
      unlinkedCount += 1;
      const branchResult = spawnSync("git", ["-C", taskPath, "branch", "--show-current"], {
        cwd: root,
        encoding: "utf8",
        timeout: 3000,
      });
      const statusResult = spawnSync("git", ["-C", taskPath, "status", "--porcelain"], {
        cwd: root,
        encoding: "utf8",
        timeout: 3000,
      });
      const branch = branchResult.status === 0 ? branchResult.stdout.trim() : "branch unavailable";
      const changedPaths = statusResult.status === 0
        ? statusResult.stdout.split(/\r?\n/).filter(Boolean).length
        : null;
      unlinkedWorktrees.push({
        agent: agent.name.slice(0, 8),
        task: task.name.slice(0, 8),
        branch,
        changedPaths,
      });
    }
  }
  const usage = await measureTree(worktreeRoot);
  const megabytes = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(usage.bytes / 1024 ** 2);
  const detail = `${worktreeCount} task folder(s), ${megabytes} MB across ${usage.files.toLocaleString("en-US")} files`;
  const unlinkedNote = unlinkedCount
    ? `${unlinkedCount} folder(s) are not linked to the saved room${stateAvailable ? "" : " (no saved room state found)"}; preserved under .local/worktrees for review`
    : stateAvailable ? "all folders match saved room records" : "no work folders need recovery";
  report("Agent worktrees", true, `${detail}; ${unlinkedNote}`, unlinkedCount > 0);
  for (const tree of unlinkedWorktrees) {
    const changes = tree.changedPaths === null ? "working tree status unavailable" :
      tree.changedPaths === 0 ? "clean working tree" : `${tree.changedPaths} uncommitted path(s)`;
    worktreeNotes.push(`  · ${tree.agent}/${tree.task} · ${tree.branch} · ${changes}`);
  }
} catch (error) {
  report("Agent worktrees", true, `could not measure (${error instanceof Error ? error.message : String(error)})`, true);
}

// A localhost fetch is not available in every managed shell or CI sandbox.
// Keep the normal doctor focused on the installed toolchain; opt in when the
// caller specifically wants an HTTP check of a running app.
const checkApp = process.argv.includes("--check-app") || process.env.HAPPYMACHINES_CHECK_APP === "1";
if (checkApp) {
  const portFlag = process.argv.findIndex((argument) => argument === "--port");
  const port = Number(portFlag >= 0 ? process.argv[portFlag + 1] : process.env.HAPPYMACHINES_PORT ?? 4174);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    report("Local app", false, "port must be a number from 1 to 65535");
  } else {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) });
      if (!response.ok) {
        report("Local app", false, `port ${port} responded with HTTP ${response.status}`);
      } else {
        const html = await response.text();
        const isHappyMachines = /<title>\s*HappyMachines\b/i.test(html) && /id=["']root["']/i.test(html);
        report("Local app", isHappyMachines, isHappyMachines
          ? `HappyMachines is responding at http://127.0.0.1:${port}`
          : `port ${port} answered, but its page does not look like HappyMachines; check the port or restart the app`);
      }
    } catch (error) {
      const cause = error instanceof Error && "cause" in error ? error.cause : undefined;
      const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
      if (code === "ECONNREFUSED") {
        report("Local app", true, `nothing responding on port ${port}; start it with npm run dev`, true);
      } else {
        const detail = error instanceof Error ? error.message : String(error);
        report("Local app", true, `could not check port ${port} (${detail}); check local network permissions`, true);
      }
    }
  }
}

for (const check of checks) {
  const marker = check.ok ? (check.warning ? "!" : "✓") : "✗";
  process.stdout.write(`${marker} ${check.label}: ${check.detail}\n`);
}
for (const note of worktreeNotes) process.stdout.write(`${note}\n`);
const failures = checks.filter((check) => !check.ok);
const warnings = checks.filter((check) => check.warning);
process.stdout.write(`\n${failures.length} problem(s), ${warnings.length} note(s).\n`);
if (failures.length) process.exitCode = 1;
