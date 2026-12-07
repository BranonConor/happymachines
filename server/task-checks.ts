import { spawn, type ChildProcess } from "node:child_process";
import { access, constants, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { safeProviderError } from "./providers.js";

const CHECK_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 12_000;
const CHECK_SCRIPTS = new Set(["build", "check", "lint", "test", "test:ci", "test:unit", "typecheck", "type-check", "validate"]);
let restrictedRunnerProbe: Promise<boolean> | undefined;

export type AvailableTaskCheck = { name: string; label: string };
export type TaskCheckExecutionPolicy = { available: boolean; mode: "macos-restricted" | "unavailable"; description: string };
export type TaskCheckResult = { id: string; name: string; result: "passed" | "failed" | "blocked"; summary: string;
  durationMs: number; output: string };

/** Explicit, bounded project checks for a currently authorized task worktree. */
export class TaskCheckRunner {
  private readonly operations = new Map<string, { stopped: boolean; child?: ChildProcess; done?: Promise<TaskCheckResult> }>();

  async available(worktreePath: string): Promise<AvailableTaskCheck[]> {
    const packageData = await readPackage(worktreePath);
    return [...CHECK_SCRIPTS].filter(name => typeof packageData.scripts?.[name] === "string" && packageData.scripts[name]!.trim())
      .map(name => ({ name, label: `npm run ${name}` }));
  }

  async executionPolicy(): Promise<TaskCheckExecutionPolicy> {
    if (process.platform !== "darwin") return { available: false, mode: "unavailable",
      description: "Project checks are disabled because this platform has no supported restricted runner configured." };
    try {
      await access("/usr/bin/sandbox-exec", constants.X_OK);
      restrictedRunnerProbe ??= probeRestrictedRunner();
      if (!await restrictedRunnerProbe) return { available: false, mode: "unavailable",
        description: "macOS could not start the restricted runner in this environment, so project checks are disabled." };
      return { available: true, mode: "macos-restricted",
        description: "Restricted macOS process: reads the project and toolchain, writes only in this worktree and a temporary home, and has no network access." };
    } catch {
      return { available: false, mode: "unavailable",
        description: "Project checks are disabled because the macOS restricted runner is unavailable." };
    }
  }

  async run(taskId: string, worktreePath: string, name: string,
    beforeStart?: () => Promise<void>): Promise<TaskCheckResult> {
    if (this.operations.has(taskId)) throw new Error("A check is already running for this task.");
    if (!CHECK_SCRIPTS.has(name)) throw new Error("Choose one of the supported project checks.");
    const operation: { stopped: boolean; child?: ChildProcess; done?: Promise<TaskCheckResult> } = { stopped: false };
    this.operations.set(taskId, operation);
    const done = (async () => {
      await beforeStart?.();
      return this.runCheck(operation, taskId, worktreePath, name);
    })().finally(() => {
      if (this.operations.get(taskId) === operation) this.operations.delete(taskId);
    });
    operation.done = done;
    return done;
  }

  async stop(taskId: string): Promise<void> {
    const operation = this.operations.get(taskId);
    if (!operation) return;
    operation.stopped = true;
    if (operation.child) terminate(operation.child);
    await operation.done?.catch(() => undefined);
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.operations.keys()].map(taskId => this.stop(taskId)));
  }

  private async runCheck(operation: { stopped: boolean; child?: ChildProcess }, taskId: string, worktreePath: string,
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
      privateHome = await mkdtemp(join(tmpdir(), "happymachines-check-"));
      await writeFile(join(privateHome, ".npmrc"), "", { flag: "wx", mode: 0o600 });
      await writeFile(join(privateHome, "global.npmrc"), "", { flag: "wx", mode: 0o600 });
      const args = manager === "npm" ? ["run", name, "--if-present"] : ["run", name];
      if (operation.stopped) return { id: randomUUID(), name, result: "blocked",
        summary: `${manager} run ${name} · blocked · stopped by user`, durationMs: Date.now() - startedAt, output: "" };
      const sandboxProfilePath = join(privateHome, "check.sb");
      await writeFile(sandboxProfilePath, await sandboxProfile(worktreePath, privateHome, manager), { flag: "wx", mode: 0o600 });
      const { code, output } = await runChild("/usr/bin/sandbox-exec", ["-f", sandboxProfilePath, manager, ...args],
        worktreePath, checkEnvironment(privateHome), operation);
      const durationMs = Date.now() - startedAt;
      const result = code === 0 ? "passed" : code === 124 || code === 130 ? "blocked" : "failed";
      const summary = `${manager} run ${name} · ${result} · macOS restricted sandbox${result === "blocked" ? code === 124 ? " · time limit reached" : " · stopped by user" : ` · exit code ${code}`}`;
      return { id: randomUUID(), name, result, durationMs, summary, output: safeOutput(output) };
    } finally {
      if (privateHome) await rm(privateHome, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function probeRestrictedRunner(): Promise<boolean> {
  return new Promise(resolveProbe => {
    let child: ChildProcess;
    try {
      child = spawn("/usr/bin/sandbox-exec", ["-p",
        '(version 1)\n(deny default)\n(allow process*)\n(allow file-read* (subpath "/System") (subpath "/usr") (subpath "/bin"))',
        "/usr/bin/true"], { shell: false, stdio: "ignore" });
    } catch { resolveProbe(false); return; }
    let settled = false;
    const finish = (available: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveProbe(available);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(false);
    }, 1_500);
    child.once("error", () => finish(false));
    child.once("exit", (code, signal) => finish(code === 0 && !signal));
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
    "(allow signal (target self))",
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

function checkEnvironment(privateHome: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH ?? "", HOME: privateHome, USERPROFILE: privateHome,
    TMPDIR: privateHome, TMP: privateHome, TEMP: privateHome, CI: "1",
    XDG_CONFIG_HOME: join(privateHome, ".config"), npm_config_userconfig: join(privateHome, ".npmrc"),
    npm_config_globalconfig: join(privateHome, "global.npmrc"), npm_config_cache: join(privateHome, ".cache", "npm") };
  if (process.platform === "win32") for (const name of ["SystemRoot", "ComSpec", "PATHEXT"]) {
    const value = process.env[name]; if (value) env[name] = value;
  }
  return env;
}

function runChild(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv,
  operation: { stopped: boolean; child?: ChildProcess }): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(command, args, { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] }); }
    catch (error) { reject(new Error(`Could not start the project check: ${safeProviderError(error, process.env)}`)); return; }
    let output = "";
    operation.child = child;
    if (operation.stopped) terminate(child);
    const append = (chunk: Buffer) => { output = `${output}${chunk.toString("utf8")}`.slice(-MAX_OUTPUT_CHARS); };
    child.stdout?.on("data", append); child.stderr?.on("data", append);
    let timedOut = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    const requestStop = () => {
      terminate(child);
      if (!killTimer) killTimer = setTimeout(() => kill(child), 1_500);
    };
    const timeout = setTimeout(() => { timedOut = true; requestStop(); }, CHECK_TIMEOUT_MS);
    if (operation.stopped) requestStop();
    child.once("error", error => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      operation.child = undefined;
      reject(new Error(`Could not start the project check: ${safeProviderError(error, process.env)}`));
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      operation.child = undefined;
      if (timedOut) { resolve({ code: 124, output }); return; }
      if (signal || operation.stopped) { resolve({ code: 130, output }); return; }
      resolve({ code: code ?? 1, output });
    });
  });
}

function terminate(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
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
