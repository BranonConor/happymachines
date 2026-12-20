import { spawn, type ChildProcess } from "node:child_process";
import { access, constants, lstat, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { safeProviderError } from "./providers.js";
import { parentBoundCommand } from "./parent-bound-process.js";
import { createPrivateRuntimeHome } from "./private-runtime-home.js";

const CHECK_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 12_000;
const CHECK_SCRIPTS = new Set(["build", "check", "lint", "test", "test:ci", "test:unit", "typecheck", "type-check", "validate"]);
type RunnerProbe = { available: boolean; reason?: string };
const macRestrictedRunnerProbes = new Map<string, Promise<RunnerProbe>>();
const restrictedRunnerProbes = new Map<string, Promise<RunnerProbe>>();

export type AvailableTaskCheck = { name: string; label: string };
export type TaskCheckProfile = { id: string; version: number; fingerprint: string; label: string; checks: string[] };
export type TaskCheckProfiles = { profiles: TaskCheckProfile[]; warning?: string };
export type TaskCheckExecutionPolicy = { available: boolean; mode: "macos-restricted" | "linux-restricted" | "unavailable"; description: string };
export type TaskCheckResult = { id: string; name: string; result: "passed" | "failed" | "blocked"; summary: string;
  durationMs: number; output: string };
const PROCESS_TREE_CLEANUP_ERROR = "Could not confirm the project-check process group stopped. Its temporary home was kept for safety; restart HappyMachines after ending the leftover process.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function profileFingerprint(profile: { id: string; version: number; label: string; checks: string[] }): string {
  return createHash("sha256").update(JSON.stringify(profile)).digest("hex");
}

/** Explicit, bounded project checks for a currently authorized task worktree. */
export class TaskCheckRunner {
  private readonly operations = new Map<string, { stopped: boolean; child?: ChildProcess; done?: Promise<TaskCheckResult>;
    cleanupError?: string }>();

  async available(worktreePath: string): Promise<AvailableTaskCheck[]> {
    const packageData = await readPackage(worktreePath);
    const manager = await packageManager(worktreePath);
    return [...CHECK_SCRIPTS].filter(name => typeof packageData.scripts?.[name] === "string" && packageData.scripts[name]!.trim())
      .map(name => ({ name, label: `${manager} run ${name}` }));
  }

  async profiles(worktreePath: string): Promise<TaskCheckProfiles> {
    const available = new Set((await this.available(worktreePath)).map(check => check.name));
    const manifestPath = join(worktreePath, ".happymachines", "checks.json");
    let raw: string;
    try {
      const directoryInfo = await lstat(join(worktreePath, ".happymachines"));
      if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink()) {
        return { profiles: [], warning: ".happymachines must be a regular project directory." };
      }
      const manifestInfo = await lstat(manifestPath);
      if (!manifestInfo.isFile() || manifestInfo.isSymbolicLink()) {
        return { profiles: [], warning: "Project check profiles must be a regular file, not a link." };
      }
      if (manifestInfo.size > 16_384) return { profiles: [], warning: "Project check profile file is too large (16 KB maximum)." };
      raw = await readFile(manifestPath, "utf8");
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return { profiles: [], warning: "Could not read the project check profile file." };
      const choose = (...names: string[]) => names.find(name => available.has(name));
      const checks = [choose("typecheck", "type-check", "check"), choose("lint"),
        choose("test:ci", "test:unit", "test"), choose("build")].filter((name): name is string => Boolean(name));
      if (!checks.length) return { profiles: [] };
      const profile = { id: "node-default", version: 1, label: "Recommended checks", checks };
      return { profiles: [{ ...profile, fingerprint: profileFingerprint(profile) }] };
    }
    if (Buffer.byteLength(raw, "utf8") > 16_384) return { profiles: [], warning: "Project check profile file is too large (16 KB maximum)." };
    try {
      const manifest: unknown = JSON.parse(raw);
      if (!isRecord(manifest) || manifest.version !== 1 || !Array.isArray(manifest.profiles) ||
          manifest.profiles.length < 1 || manifest.profiles.length > 8) throw new Error();
      const ids = new Set<string>();
      const profiles = manifest.profiles.map((entry): TaskCheckProfile => {
        if (!isRecord(entry) || typeof entry.id !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(entry.id) ||
            !Number.isSafeInteger(entry.version) || (entry.version as number) < 1 || (entry.version as number) > 10_000 ||
            ids.has(entry.id) || typeof entry.label !== "string" || !entry.label.trim() || entry.label.length > 60 ||
            !Array.isArray(entry.checks) || entry.checks.length < 1 || entry.checks.length > 8 ||
            entry.checks.some(name => typeof name !== "string" || !CHECK_SCRIPTS.has(name) || !available.has(name)) ||
            new Set(entry.checks).size !== entry.checks.length) throw new Error();
        ids.add(entry.id);
        const profile = { id: entry.id, version: entry.version as number, label: entry.label.trim(), checks: entry.checks as string[] };
        return { ...profile, fingerprint: profileFingerprint(profile) };
      });
      return { profiles };
    } catch {
      return { profiles: [], warning: "Project check profiles are invalid. Fix .happymachines/checks.json or run individual supported checks." };
    }
  }

  async executionPolicy(): Promise<TaskCheckExecutionPolicy> {
    if (process.platform === "darwin") {
      try {
        await access("/usr/bin/sandbox-exec", constants.X_OK);
        const probe = macRestrictedRunnerProbes.get("darwin") ?? probeMacRestrictedRunner();
        macRestrictedRunnerProbes.set("darwin", probe);
        const result = await probe;
        if (!result.available) return { available: false, mode: "unavailable",
          description: `macOS could not start the restricted runner${result.reason ? ` (${result.reason})` : ""}, so project checks are disabled.` };
        return { available: true, mode: "macos-restricted",
          description: "Restricted macOS process: reads the project and toolchain, writes only in this worktree and a temporary home, and has no network access." };
      } catch {
        return { available: false, mode: "unavailable",
          description: "Project checks are disabled because the macOS restricted runner is unavailable." };
      }
    }
    if (process.platform === "linux") {
      const runner = await findBubblewrap();
      if (!runner) return { available: false, mode: "unavailable",
        description: "Project checks are disabled because Bubblewrap (bwrap) is not installed or not on PATH." };
      const probe = restrictedRunnerProbes.get(runner) ?? probeLinuxRestrictedRunner(runner);
      restrictedRunnerProbes.set(runner, probe);
      const result = await probe;
      if (!result.available) return { available: false, mode: "unavailable",
        description: `Project checks are disabled because Bubblewrap could not create the required private, network-isolated sandbox${result.reason ? ` (${result.reason})` : ""}.` };
      return { available: true, mode: "linux-restricted",
        description: "Restricted Linux process: reads the project and toolchain, writes only in this worktree and a temporary home, and has no network access." };
    }
    return { available: false, mode: "unavailable",
      description: "Project checks are disabled because this platform has no supported restricted runner configured." };
  }

  async run(taskId: string, worktreePath: string, name: string,
    beforeStart?: () => Promise<void>): Promise<TaskCheckResult> {
    const [result] = await this.runSequence(taskId, worktreePath, [name], async () => { await beforeStart?.(); });
    return result;
  }

  async runSequence(taskId: string, worktreePath: string, names: string[],
    beforeStart?: (name: string) => Promise<void>, afterCheck?: (result: TaskCheckResult) => Promise<TaskCheckResult>): Promise<TaskCheckResult[]> {
    if (this.operations.has(taskId)) throw new Error("A check is already running for this task.");
    if (!names.length || names.some(name => !CHECK_SCRIPTS.has(name))) throw new Error("Choose supported project checks.");
    const operation: { stopped: boolean; child?: ChildProcess; done?: Promise<TaskCheckResult>; cleanupError?: string } = { stopped: false };
    this.operations.set(taskId, operation);
    const done = (async () => {
      const results: TaskCheckResult[] = [];
      for (const name of names) {
        await beforeStart?.(name);
        let result = await this.runCheck(operation, taskId, worktreePath, name);
        if (afterCheck) result = await afterCheck(result);
        results.push(result);
        if (result.result === "blocked") break;
      }
      return results;
    })().finally(() => {
      if (this.operations.get(taskId) === operation) this.operations.delete(taskId);
    });
    operation.done = done.then(results => results.at(-1)!);
    return done;
  }

  async stop(taskId: string): Promise<void> {
    const operation = this.operations.get(taskId);
    if (!operation) return;
    operation.stopped = true;
    if (operation.child) terminate(operation.child);
    await operation.done?.catch(error => { if (operation.cleanupError) throw error; });
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.operations.keys()].map(taskId => this.stop(taskId)));
  }

  private async runCheck(operation: { stopped: boolean; child?: ChildProcess; cleanupError?: string }, taskId: string, worktreePath: string,
    name: string): Promise<TaskCheckResult> {
    const startedAt = Date.now();
    let privateHome: string | undefined;
    try {
      const packageData = await readPackage(worktreePath);
      if (typeof packageData.scripts?.[name] !== "string" || !packageData.scripts[name]!.trim()) {
        throw new Error(`This project does not define the ${name} check.`);
      }
      try { await access(join(worktreePath, "node_modules")); }
      catch { throw new Error("This branch has no installed node_modules. Ask the agent to install its dependencies first."); }
      const manager = await packageManager(worktreePath);
      const policy = await this.executionPolicy();
      if (!policy.available) throw new Error(policy.description);
      privateHome = await createPrivateRuntimeHome("check");
      await writeFile(join(privateHome, ".npmrc"), "", { flag: "wx", mode: 0o600 });
      await writeFile(join(privateHome, "global.npmrc"), "", { flag: "wx", mode: 0o600 });
      const args = manager === "npm" ? ["run", name, "--if-present"] : ["run", name];
      if (operation.stopped) return { id: randomUUID(), name, result: "blocked",
        summary: `${manager} run ${name} · blocked · stopped by user`, durationMs: Date.now() - startedAt, output: "" };
      const launch = policy.mode === "macos-restricted"
        ? await macCheckLaunch(worktreePath, privateHome, manager, args)
        : await linuxCheckLaunch(worktreePath, privateHome, manager, args);
      const { code, output } = await runChild(launch.command, launch.args,
        launch.cwd, launch.env, operation, launch.keepStdinOpen);
      const durationMs = Date.now() - startedAt;
      const result = code === 0 ? "passed" : code === 124 || code === 130 ? "blocked" : "failed";
      const sandboxLabel = policy.mode === "macos-restricted" ? "macOS restricted sandbox" : "Linux restricted sandbox";
      const summary = `${manager} run ${name} · ${result} · ${sandboxLabel}${result === "blocked" ? code === 124 ? " · time limit reached" : " · stopped by user" : ` · exit code ${code}`}`;
      return { id: randomUUID(), name, result, durationMs, summary, output: safeOutput(output) };
    } finally {
      if (privateHome && operation.cleanupError) {
        console.error(`${PROCESS_TREE_CLEANUP_ERROR} Temporary home retained at ${privateHome}`);
      } else if (privateHome) await rm(privateHome, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function probeMacRestrictedRunner(): Promise<RunnerProbe> {
  return new Promise(resolveProbe => {
    let child: ChildProcess;
    try {
      child = spawn("/usr/bin/sandbox-exec", ["-p",
        '(version 1)\n(deny default)\n(allow process*)\n(allow signal (target same-sandbox))\n(allow file-read* (subpath "/System") (subpath "/usr") (subpath "/bin"))',
        "/usr/bin/true"], { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    } catch (error) {
      resolveProbe({ available: false, reason: safeProbeReason(error) });
      return;
    }
    let settled = false;
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-1_000); });
    const finish = (result: RunnerProbe) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveProbe(result);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({ available: false, reason: "timed out" });
    }, 1_500);
    child.once("error", error => finish({ available: false, reason: safeProbeReason(error) }));
    child.once("exit", (code, signal) => finish(code === 0 && !signal
      ? { available: true }
      : { available: false, reason: safeProbeReason(stderr || (signal ? `exited with ${signal}` : `exited with code ${code ?? "unknown"}`)) }));
  });
}

function safeProbeReason(value: unknown): string {
  return safeProviderError(value, process.env)
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

type CheckLaunch = { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; keepStdinOpen?: boolean };

async function macCheckLaunch(worktreePath: string, privateHome: string, manager: string, managerArgs: string[]): Promise<CheckLaunch> {
  const sandboxProfilePath = join(privateHome, "check.sb");
  await writeFile(sandboxProfilePath, await sandboxProfile(worktreePath, privateHome, manager), { flag: "wx", mode: 0o600 });
  const command = parentBoundCommand(manager, managerArgs, privateHome);
  return { command: "/usr/bin/sandbox-exec", args: ["-f", sandboxProfilePath, command.command, ...command.args], cwd: worktreePath,
    env: checkEnvironment(privateHome), keepStdinOpen: true };
}

/**
 * Build an empty Linux mount namespace. Only system toolchain directories and
 * the one Node/package-manager installation are readable; the branch and a
 * private home are the only host directories mounted writable. `--unshare-all`
 * includes a private network namespace, so project checks cannot reach hosts.
 */
async function linuxCheckLaunch(worktreePath: string, privateHome: string, manager: string, managerArgs: string[]): Promise<CheckLaunch> {
  const runner = await findBubblewrap();
  if (!runner) throw new Error("Bubblewrap is no longer available; this project check was not started.");
  const project = await realpath(worktreePath);
  const nodePath = await realpath(process.execPath);
  const managerPath = await resolveExecutable(manager);
  const nodeRoot = resolve(dirname(nodePath), "..");
  const managerRoot = resolve(dirname(managerPath), "..");
  const nodeInSystem = ["/usr", "/bin", "/sbin"].some(root => isWithin(nodePath, root));
  const managerInSystem = ["/usr", "/bin", "/sbin"].some(root => isWithin(managerPath, root));
  const managerInNode = isWithin(managerPath, nodeRoot);
  const args = ["--die-with-parent", "--new-session", "--unshare-all", "--unshare-net"];
  for (const path of ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc"]) {
    try {
      const source = await realpath(path);
      if ((await stat(source)).isDirectory()) args.push("--ro-bind", source, path);
    } catch { /* This distribution does not have that standard toolchain path. */ }
  }
  if (!nodeInSystem) {
    args.push("--dir", "/toolchain");
    args.push("--ro-bind", nodeRoot, "/toolchain/node");
  }
  if (!managerInSystem && !managerInNode) {
    args.push("--dir", "/toolchain");
    args.push("--ro-bind", managerRoot, "/toolchain/package-manager");
  }
  args.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
    "--dir", "/workspace", "--bind", project, "/workspace",
    "--dir", "/happymachines-home", "--bind", await realpath(privateHome), "/happymachines-home",
    "--chdir", "/workspace", "--clearenv");

  const runtimeBin = nodeInSystem ? dirname(nodePath) : "/toolchain/node/bin";
  const managerBin = managerInSystem ? dirname(managerPath) : managerInNode ?
    (nodeInSystem ? dirname(managerPath) : `/toolchain/node/${relative(nodeRoot, dirname(managerPath))}`) :
    `/toolchain/package-manager/${relative(managerRoot, dirname(managerPath))}`;
  const path = [...new Set(["/usr/local/sbin", "/usr/local/bin", "/usr/sbin", "/usr/bin", "/sbin", "/bin",
    runtimeBin, managerBin, "/workspace/node_modules/.bin"])].join(":");
  const env = checkEnvironment("/happymachines-home", path);
  for (const [key, value] of Object.entries(env)) if (value !== undefined) args.push("--setenv", key, value);
  const managerCommand = managerInSystem ? managerPath : managerInNode ?
    (nodeInSystem ? managerPath : `/toolchain/node/${relative(nodeRoot, managerPath)}`) :
    `/toolchain/package-manager/${relative(managerRoot, managerPath)}`;
  // Keep the check's lifetime tied to HappyMachines even if the server is
  // killed without its graceful shutdown path. The supervisor and the command
  // it starts both remain inside the same Bubblewrap sandbox; its private-home
  // path is the mounted sandbox path, never a host path.
  const command = parentBoundCommand(managerCommand, managerArgs, "/happymachines-home");
  const nodeCommand = nodeInSystem ? nodePath : `/toolchain/node/${relative(nodeRoot, nodePath)}`;
  args.push("--", nodeCommand, ...command.args);
  // The only process outside the namespace is bwrap itself. Give it a minimal
  // environment too; the namespaced check gets its own allowlisted variables
  // via --setenv above.
  return { command: runner, args, cwd: project, env: { PATH: dirname(runner), HOME: privateHome, LANG: "C.UTF-8" },
    keepStdinOpen: true };
}

function isWithin(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

async function findBubblewrap(): Promise<string | undefined> {
  try { return await resolveExecutable("bwrap"); } catch { return undefined; }
}

function probeLinuxRestrictedRunner(runner: string): Promise<RunnerProbe> {
  return new Promise(resolveProbe => {
    let child: ChildProcess;
    const args = ["--die-with-parent", "--new-session", "--unshare-all", "--unshare-net"];
    for (const path of ["/usr", "/bin", "/sbin", "/lib", "/lib64"]) {
      try {
        const source = realpathSync(path);
        if (statSync(source).isDirectory()) args.push("--ro-bind", source, path);
      } catch { /* This distribution does not have that standard path. */ }
    }
    args.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--", "/usr/bin/true");
    try {
      child = spawn(runner, args, { shell: false, stdio: ["ignore", "ignore", "pipe"], env: { PATH: dirname(runner), LANG: "C.UTF-8" } });
    } catch (error) { resolveProbe({ available: false, reason: safeProbeReason(error) }); return; }
    let settled = false;
    let stderr = "";
    child.stderr?.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-1_000); });
    const finish = (result: RunnerProbe) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveProbe(result);
    };
    const timer = setTimeout(() => { child.kill("SIGKILL"); finish({ available: false, reason: "timed out" }); }, 2_000);
    child.once("error", error => finish({ available: false, reason: safeProbeReason(error) }));
    child.once("exit", (code, signal) => finish(code === 0 && !signal
      ? { available: true }
      : { available: false, reason: safeProbeReason(stderr || (signal ? `exited with ${signal}` : `exited with code ${code ?? "unknown"}`)) }));
  });
}

async function sandboxProfile(worktreePath: string, privateHome: string, manager: string): Promise<string> {
  const project = await realpath(worktreePath);
  const tempHome = await realpath(privateHome);
  const runtime = await realpath(process.execPath);
  const managerPath = await resolveExecutable(manager);
  const runtimeRoot = resolve(dirname(runtime), "..", "..");
  const managerRoot = resolve(dirname(managerPath), "..", "..");
  const readableRoots = new Set([
    "/System", "/usr", "/bin", "/sbin", "/Library", "/private/etc", "/private/var/db/dyld",
    project, tempHome, runtimeRoot, managerRoot,
  ]);
  const readRules = [...readableRoots].map(path => `(subpath ${JSON.stringify(path)})`).join(" ");
  const writeRules = [`(subpath ${JSON.stringify(project)})`, `(subpath ${JSON.stringify(tempHome)})`].join(" ");
  return [
    "(version 1)",
    "(deny default)",
    // Allow the package manager to start its shell and project-local tools;
    // filesystem and network access remain governed by the narrower rules.
    "(allow process*)",
    // The in-sandbox lifetime supervisor must be able to stop its own command
    // tree. Keep signaling inside this sandbox rather than granting access to
    // unrelated host processes.
    "(allow signal (target same-sandbox))",
    "(allow sysctl-read)",
    `(allow file-read* ${readRules})`,
    `(allow file-read* (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))`,
    `(allow file-write* ${writeRules} (literal "/dev/null"))`,
  ].join("\n");
}

async function resolveExecutable(command: string): Promise<string> {
  for (const directory of (process.env.PATH ?? "").split(delimiter).filter(Boolean)) {
    const candidate = join(directory, command);
    try {
      await access(candidate, constants.X_OK);
      return await realpath(candidate);
    } catch { /* Search the remaining PATH entries. */ }
  }
  throw new Error(`Could not locate ${command} for the restricted project-check runner.`);
}

async function readPackage(worktreePath: string): Promise<{ scripts?: Record<string, unknown> }> {
  try { return JSON.parse(await readFile(join(worktreePath, "package.json"), "utf8")) as { scripts?: Record<string, unknown> }; }
  catch { throw new Error("This branch does not have a readable package.json."); }
}

async function packageManager(path: string): Promise<string> {
  for (const [file, manager] of [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lockb", "bun"], ["bun.lock", "bun"]] as const) {
    try { await access(join(path, file)); return manager; } catch { /* Try the next lockfile. */ }
  }
  return "npm";
}

function checkEnvironment(privateHome: string, path = process.env.PATH ?? ""): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: path, HOME: privateHome, USERPROFILE: privateHome,
    TMPDIR: process.platform === "linux" ? "/tmp" : privateHome,
    TMP: process.platform === "linux" ? "/tmp" : privateHome,
    TEMP: process.platform === "linux" ? "/tmp" : privateHome, CI: "1",
    XDG_CONFIG_HOME: join(privateHome, ".config"), npm_config_userconfig: join(privateHome, ".npmrc"),
    npm_config_globalconfig: join(privateHome, "global.npmrc"), npm_config_cache: join(privateHome, ".cache", "npm") };
  if (process.platform === "win32") for (const name of ["SystemRoot", "ComSpec", "PATHEXT"]) {
    const value = process.env[name]; if (value) env[name] = value;
  }
  return env;
}

function runChild(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv,
  operation: { stopped: boolean; child?: ChildProcess; cleanupError?: string }, keepStdinOpen = false): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(command, args, { cwd, env, shell: false, detached: process.platform !== "win32",
      stdio: [keepStdinOpen ? "pipe" : "ignore", "pipe", "pipe"] }); }
    catch (error) { reject(new Error(`Could not start the project check: ${safeProviderError(error, process.env)}`)); return; }
    let output = "";
    operation.child = child;
    if (operation.stopped) terminate(child);
    const append = (chunk: Buffer) => { output = `${output}${chunk.toString("utf8")}`.slice(-MAX_OUTPUT_CHARS); };
    child.stdout?.on("data", append); child.stderr?.on("data", append);
    let timedOut = false;
    let settled = false;
    let treeCleanup: Promise<boolean> | undefined;
    let timeout: ReturnType<typeof setTimeout>;
    const cleanupTree = () => treeCleanup ??= stopProcessTree(child).then(confirmed => {
      // Do not wait for ChildProcess's `close` event to report a failed kill:
      // a surviving descendant may have inherited stdout/stderr and keep the
      // streams open indefinitely. The caller must be released while the
      // temporary HOME is retained for the still-running process.
      if (!confirmed && !settled) {
        operation.cleanupError = PROCESS_TREE_CLEANUP_ERROR;
        settled = true;
        clearTimeout(timeout);
        operation.child = undefined;
        reject(new Error(PROCESS_TREE_CLEANUP_ERROR));
      }
      return confirmed;
    });
    const requestStop = () => {
      terminate(child);
      void cleanupTree();
    };
    timeout = setTimeout(() => { timedOut = true; requestStop(); }, CHECK_TIMEOUT_MS);
    if (operation.stopped) requestStop();
    // Start cleanup at leader exit, not `close`: a child process may inherit
    // stdout/stderr and keep those streams open until its process group ends.
    child.once("exit", () => { void cleanupTree(); });
    child.once("error", error => {
      settled = true;
      clearTimeout(timeout);
      operation.child = undefined;
      reject(new Error(`Could not start the project check: ${safeProviderError(error, process.env)}`));
    });
    child.once("close", (code, signal) => {
      clearTimeout(timeout);
      // The package-manager process can exit while a script it launched is
      // still alive. Always drain the dedicated process group before returning
      // a result, and wait for `close` so the final stdout/stderr chunks land.
      void cleanupTree().then(confirmed => {
        if (settled) return;
        settled = true;
        operation.child = undefined;
        if (!confirmed) {
          operation.cleanupError = PROCESS_TREE_CLEANUP_ERROR;
          reject(new Error(PROCESS_TREE_CLEANUP_ERROR));
          return;
        }
        if (timedOut) { resolve({ code: 124, output }); return; }
        if (signal || operation.stopped) { resolve({ code: 130, output }); return; }
        resolve({ code: code ?? 1, output });
      });
    });
  });
}

async function stopProcessTree(child: ChildProcess): Promise<boolean> {
  // A stop can race the OS creating the child. Waiting for the spawn outcome
  // prevents “no PID yet” from being mistaken for “the process tree is gone”.
  if (!child.pid && child.exitCode === null) {
    await new Promise<void>(resolveStart => {
      const finish = () => {
        child.off("spawn", finish);
        child.off("error", finish);
        child.off("exit", finish);
        resolveStart();
      };
      child.once("spawn", finish);
      child.once("error", finish);
      child.once("exit", finish);
    });
  }
  const pid = child.pid;
  if (!pid) return child.exitCode !== null;
  if (process.platform === "win32") {
    if (child.exitCode === null) child.kill("SIGTERM");
    return child.exitCode !== null;
  }
  const groupExists = (): boolean => {
    try { process.kill(-pid, 0); return true; }
    catch (error) { return (error as NodeJS.ErrnoException).code !== "ESRCH"; }
  };
  if (!groupExists()) return true;
  try { process.kill(-pid, "SIGTERM"); } catch { /* The group may have exited between checks. */ }
  const gracefulDeadline = Date.now() + 1_500;
  while (Date.now() < gracefulDeadline && groupExists()) await new Promise(resolve => setTimeout(resolve, 50));
  if (!groupExists()) return true;
  try { process.kill(-pid, "SIGKILL"); } catch { /* The group may have exited between checks. */ }
  const killDeadline = Date.now() + 1_000;
  while (Date.now() < killDeadline && groupExists()) await new Promise(resolve => setTimeout(resolve, 50));
  return !groupExists();
}

function terminate(child: ChildProcess): void {
  if (child.exitCode !== null) return;
  if (!child.pid) {
    // ChildProcess.kill() before the spawn event does not reliably stop the
    // process that is about to be created. Repeat the signal once it has a PID.
    child.once("spawn", () => terminate(child));
    return;
  }
  if (process.platform !== "win32") { try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); } }
  else child.kill("SIGTERM");
}

function kill(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform !== "win32") { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } }
  else child.kill("SIGKILL");
}

function safeOutput(output: string): string {
  const credentialNames = Object.keys(process.env).filter(name => /(token|secret|password|credential|api[_-]?key)/i.test(name));
  return safeProviderError(output.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""),
    process.env, credentialNames).trim().slice(-MAX_OUTPUT_CHARS);
}
