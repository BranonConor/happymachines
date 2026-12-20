import { spawn, type ChildProcess } from "node:child_process";
import { access, constants, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { safeProviderError } from "./providers.js";
import { parentBoundCommand } from "./parent-bound-process.js";
import { createPrivateRuntimeHome } from "./private-runtime-home.js";

type Preview = { taskId: string; branch: string; port: number; process: ChildProcess; log: string; stopped: boolean; exited: boolean;
  spawned: boolean; spawnSettled: Promise<void>; resolveSpawnSettled: () => void; stopPromise?: Promise<void>;
  privateHome: string; proxyServer?: Server; proxyConnections?: Set<Socket>; homeCleanup?: Promise<void>; cleanupError?: string };
type PreviewStart = { taskId: string; branch: string; cancelled: boolean;
  controller: AbortController;
  promise: Promise<{ url: string; branch: string }> };
export type TaskPreviewExecutionPolicy = { available: boolean; mode: "macos-restricted" | "linux-restricted" | "unavailable"; description: string };

let restrictedPreviewAvailable: Promise<RunnerProbe> | undefined;
let restrictedLinuxPreviewAvailable: Promise<RunnerProbe> | undefined;
type RunnerProbe = { available: boolean; reason?: string };

/** Starts only a task's own development server, after the caller has revalidated Edit access. */
export class TaskPreviewManager {
  private readonly previews = new Map<string, Preview>();
  private readonly starts = new Map<string, PreviewStart>();
  private closing = false;

  async executionPolicy(): Promise<TaskPreviewExecutionPolicy> {
    if (process.platform === "darwin") {
      restrictedPreviewAvailable ??= probeRestrictedPreviewRunner();
      const probe = await restrictedPreviewAvailable;
      if (!probe.available) return { available: false, mode: "unavailable",
        description: `Branch previews are disabled because macOS could not start the restricted runner${probe.reason ? ` (${probe.reason})` : "."}` };
      return { available: true, mode: "macos-restricted",
        description: "Restricted macOS preview · project and toolchain access, private temporary home, local preview only." };
    }
    if (process.platform === "linux") {
      restrictedLinuxPreviewAvailable ??= probeRestrictedLinuxPreviewRunner();
      const probe = await restrictedLinuxPreviewAvailable;
      if (!probe.available) return { available: false, mode: "unavailable",
        description: `Branch previews are disabled because ${probe.reason ?? "Bubblewrap could not create a private network sandbox with local preview access."}` };
      return { available: true, mode: "linux-restricted",
        description: "Restricted Linux preview · project and toolchain access, private temporary home, isolated network with a local browser relay." };
    }
    return { available: false, mode: "unavailable",
      description: "Branch previews are disabled because this platform has no supported restricted runner." };
  }

  async start(taskId: string, branch: string, worktreePath: string): Promise<{ url: string; branch: string }> {
    if (this.closing) throw new Error("HappyMachines is shutting down.");
    const key = `${taskId}\u0000${branch}`;
    for (const [previewKey, preview] of this.previews) {
      if (preview.cleanupError) {
        await this.stopProcess(preview);
        this.previews.delete(previewKey);
      } else if (preview.stopped || preview.process.exitCode !== null) this.previews.delete(previewKey);
    }
    const active = this.previews.get(key);
    if (active && !active.stopped && active.process.exitCode === null) return { url: `http://127.0.0.1:${active.port}`, branch };
    const pending = this.starts.get(key);
    if (pending) {
      if (!pending.cancelled) return pending.promise;
      await pending.promise.catch(() => undefined);
      return this.start(taskId, branch, worktreePath);
    }
    // A preview is present in both maps while its dev server is starting: the
    // preview entry is needed so stop() can terminate the process, while the
    // start entry deduplicates concurrent requests. Count unique task/branch
    // keys so a starting preview consumes one slot, not two.
    const occupied = new Set([...this.previews.keys(), ...this.starts.keys()]);
    if (occupied.size >= 2) throw new Error("Two branch previews are already running. Stop one before opening another.");
    const operation: PreviewStart = { taskId, branch, cancelled: false, controller: new AbortController(),
      promise: Promise.resolve({ url: "", branch }) };
    operation.promise = this.startServer(taskId, branch, worktreePath, key, operation.controller.signal)
      .finally(() => { if (this.starts.get(key) === operation) this.starts.delete(key); });
    this.starts.set(key, operation);
    return operation.promise;
  }

  status(taskId: string, branch: string): { running: true; url: string; branch: string } | { running: false } {
    const key = `${taskId}\u0000${branch}`;
    const preview = this.previews.get(key);
    if (preview?.cleanupError) throw new Error(preview.cleanupError);
    if (!preview || preview.stopped || preview.process.exitCode !== null) {
      if (preview) this.previews.delete(key);
      return { running: false };
    }
    return { running: true, url: `http://127.0.0.1:${preview.port}`, branch };
  }

  async stop(taskId: string, branch?: string): Promise<void> {
    const starting = [...this.starts.values()].filter(start => start.taskId === taskId && (!branch || start.branch === branch));
    for (const start of starting) {
      start.cancelled = true;
      start.controller.abort();
    }
    const matches = [...this.previews.entries()].filter(([, preview]) => preview.taskId === taskId && (!branch || preview.branch === branch));
    await Promise.all([
      ...matches.map(async ([key, preview]) => {
        await this.stopProcess(preview);
        this.previews.delete(key);
      }),
      ...starting.map(start => start.promise.catch(() => undefined)),
    ]);
  }

  async stopAll(): Promise<void> {
    const starting = [...this.starts.values()];
    for (const start of starting) {
      start.cancelled = true;
      start.controller.abort();
    }
    await Promise.all([
      ...[...this.previews.entries()].map(async ([key, preview]) => {
        await this.stopProcess(preview);
        this.previews.delete(key);
      }),
      ...starting.map(start => start.promise.catch(() => undefined)),
    ]);
  }

  async close(): Promise<void> {
    this.closing = true;
    // Stop any child that is still waiting for its HTTP-ready signal before
    // awaiting the startup promise. Otherwise a hung dev server can hold
    // graceful shutdown open until the full readiness timeout expires.
    await this.stopAll();
    await Promise.all([...this.starts.values()].map(operation => operation.promise.catch(() => undefined)));
    await this.stopAll();
  }

  private async startServer(taskId: string, branch: string, worktreePath: string, key: string,
    signal: AbortSignal): Promise<{ url: string; branch: string }> {
    const policy = await this.executionPolicy();
    if (!policy.available) throw new Error(policy.description);
    const packagePath = join(worktreePath, "package.json");
    let packageData: { scripts?: Record<string, unknown> };
    try { packageData = JSON.parse(await readFile(packagePath, "utf8")) as typeof packageData; }
    catch { throw new Error("This branch does not have a readable package.json to preview."); }
    if (!packageData.scripts || typeof packageData.scripts.dev !== "string" || !packageData.scripts.dev.trim()) {
      throw new Error("This project does not define a `dev` script, so HappyMachines can’t start a preview for it yet.");
    }
    try { await access(join(worktreePath, "node_modules")); }
    catch { throw new Error("This branch has no installed node_modules. Ask the agent to install its project dependencies first."); }
    if (this.closing) throw new Error("HappyMachines is shutting down.");
    if (signal.aborted) throw new Error("Preview startup was cancelled.");

    const port = await availablePort();
    const manager = await packageManager(worktreePath);
    const args = manager === "npm" ? ["run", "dev", "--", "--host", "127.0.0.1", "--port", String(port), "--strictPort"] :
      manager === "pnpm" ? ["run", "dev", "--host", "127.0.0.1", "--port", String(port), "--strictPort"] :
      manager === "yarn" ? ["run", "dev", "--host", "127.0.0.1", "--port", String(port), "--strictPort"] :
      ["run", "dev", "--host", "127.0.0.1", "--port", String(port), "--strictPort"];
    // Preview code comes from an agent-owned branch. Keep the process useful
    // for normal dev servers without forwarding the HappyMachines server's
    // provider, GitHub, or other machine credentials into that code.
    const privateHome = await createPrivateRuntimeHome("preview");
    const sandboxProfilePath = join(privateHome, "preview.sb");
    try {
      await writeFile(join(privateHome, ".npmrc"), "", { flag: "wx", mode: 0o600 });
      await writeFile(join(privateHome, "global.npmrc"), "", { flag: "wx", mode: 0o600 });
      if (process.platform === "darwin") {
        await writeFile(sandboxProfilePath, await previewSandboxProfile(worktreePath, privateHome, manager),
          { flag: "wx", mode: 0o600 });
      }
    } catch (error) {
      await rm(privateHome, { recursive: true, force: true });
      throw error;
    }
    if (this.closing || signal.aborted) {
      await rm(privateHome, { recursive: true, force: true });
      throw new Error(signal.aborted ? "Preview startup was cancelled." : "HappyMachines is shutting down.");
    }
    let child: ChildProcess;
    let proxyServer: Server | undefined;
    let proxyConnections: Set<Socket> | undefined;
    try {
      if (process.platform === "darwin") {
        const command = parentBoundCommand(manager, args, privateHome);
        child = spawn("/usr/bin/sandbox-exec", ["-f", sandboxProfilePath, command.command, ...command.args],
          { cwd: worktreePath, shell: false, detached: true,
          // The open pipe is the supervisor's parent-lifetime signal.
          stdio: ["pipe", "pipe", "pipe"], env: previewEnvironment(privateHome, port) });
      } else {
        const launch = await linuxPreviewLaunch(worktreePath, privateHome, manager, args, port);
        proxyConnections = new Set();
        proxyServer = createLinuxPreviewProxy(port, join(privateHome, "preview.sock"), proxyConnections);
        await listenLoopback(proxyServer, port);
        child = spawn(launch.command, launch.args,
          { cwd: launch.cwd, shell: false, detached: true, stdio: ["pipe", "pipe", "pipe"], env: launch.env });
      }
    } catch (error) {
      await closePreviewProxy(proxyServer, proxyConnections);
      await rm(privateHome, { recursive: true, force: true });
      throw new Error(`Could not start the preview with ${manager}: ${redactPreviewText(error)}`);
    }
    let resolveSpawnSettled!: () => void;
    const spawnSettled = new Promise<void>(resolve => { resolveSpawnSettled = resolve; });
    const preview: Preview = { taskId, branch, port, process: child, log: "", stopped: false, exited: false,
      spawned: child.pid !== undefined, spawnSettled, resolveSpawnSettled, privateHome, proxyServer, proxyConnections };
    let rejectExited!: (error: Error) => void;
    const exited = new Promise<never>((_, reject) => { rejectExited = reject; });
    // The child can exit before the readiness race is installed below.
    void exited.catch(() => undefined);
    this.previews.set(key, preview);
    child.once("spawn", () => {
      preview.spawned = true;
      preview.resolveSpawnSettled();
      // stop() can race the OS creating the child process. Once it exists,
      // honor the already-recorded stop instead of letting it escape cleanup.
      if (preview.stopped) void this.stopProcess(preview);
    });
    child.once("error", error => {
      preview.stopped = true;
      preview.resolveSpawnSettled();
      rejectExited(new Error(`Could not start the preview with ${manager}: ${redactPreviewText(error)}`));
    });
    child.once("exit", code => {
      preview.exited = true;
      preview.stopped = true;
      preview.resolveSpawnSettled();
      // A package script can exit while a forked dev server remains alive.
      // Clean the whole dedicated process group before releasing its home and
      // proxy resources, even when the leader exited without an explicit stop.
      void this.stopProcess(preview).catch(error => console.error("Could not clean up branch preview:", error));
      const log = safePreviewLog(preview.log);
      rejectExited(code !== 0 && code !== null
        ? new Error(`Preview exited (${code}).${log ? ` ${log}` : ""}`)
        : new Error(`Preview stopped before it became ready.${log ? ` ${log}` : ""}`));
    });
    if (this.closing || signal.aborted) {
      await this.stopProcess(preview);
      this.previews.delete(key);
      throw new Error(signal.aborted ? "Preview startup was cancelled." : "HappyMachines is shutting down.");
    }
    const append = (chunk: Buffer) => { preview.log = `${preview.log}${chunk.toString("utf8")}`.slice(-4_000); };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const ready = waitForHttp(port, 30_000, signal);
    try {
      await Promise.race([ready, exited]);
      if (signal.aborted) throw new Error("Preview startup was cancelled.");
      if (preview.stopped || child.exitCode !== null) throw new Error("Preview stopped before it became ready.");
      return { url: `http://127.0.0.1:${port}`, branch };
    } catch (error) {
      await this.stopProcess(preview);
      this.previews.delete(key);
      throw error;
    }
  }

  private async stopProcess(preview: Preview): Promise<void> {
    if (!preview.stopPromise) preview.stopPromise = this.terminateProcess(preview).catch(error => {
      preview.cleanupError = error instanceof Error ? error.message : "Could not confirm branch preview cleanup.";
      preview.stopPromise = undefined;
      throw error;
    });
    await preview.stopPromise;
  }

  private async terminateProcess(preview: Preview): Promise<void> {
    preview.stopped = true;
    // ChildProcess.pid is undefined until the OS emits `spawn`. Waiting for
    // that event (or a spawn error) closes the cancellation window where an
    // immediately stopped preview could otherwise start after cleanup.
    if (!preview.spawned && preview.process.exitCode === null) await preview.spawnSettled;
    if (preview.process.pid === undefined) {
      await closePreviewProxy(preview.proxyServer, preview.proxyConnections);
      await cleanupPreviewHome(preview);
      return;
    }
    // Listen before sending a signal so an immediate exit cannot slip between
    // the signal and listener registration. The process group can outlive its
    // leader, so wait for the group itself and force-kill any remaining child.
    const exited = preview.exited || preview.process.exitCode !== null ? Promise.resolve() : new Promise<void>(resolve => {
      preview.process.once("exit", () => { preview.exited = true; resolve(); });
    });
    // Close the lifetime pipe first. On Linux the in-sandbox relay uses this
    // signal to stop its detached dev-server process group; on macOS it asks
    // the parent-bound command supervisor to stop the same way.
    preview.process.stdin?.end();
    if (!await stopPreviewProcessTree(preview.process)) {
      const message = "Could not confirm the branch-preview process group stopped. Its temporary home was kept for safety; restart HappyMachines after ending the leftover process.";
      preview.cleanupError = message;
      await closePreviewProxy(preview.proxyServer, preview.proxyConnections);
      throw new Error(message);
    }
    preview.cleanupError = undefined;
    // Do not remove the private HOME until the process leader has actually
    // exited; a delayed dev server may still be reading its configuration.
    await exited;
    await closePreviewProxy(preview.proxyServer, preview.proxyConnections);
    await cleanupPreviewHome(preview);
  }
}

async function stopPreviewProcessTree(child: ChildProcess): Promise<boolean> {
  const pid = child.pid;
  if (!pid) return true;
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

function previewEnvironment(privateHome: string, port: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "",
    HOME: privateHome,
    USERPROFILE: privateHome,
    TMPDIR: privateHome,
    TMP: privateHome,
    TEMP: privateHome,
    XDG_CONFIG_HOME: join(privateHome, ".config"),
    npm_config_userconfig: join(privateHome, ".npmrc"),
    npm_config_globalconfig: join(privateHome, "global.npmrc"),
    npm_config_cache: join(privateHome, ".cache", "npm"),
    HOST: "127.0.0.1",
    PORT: String(port),
    CI: "1",
  };
  if (process.platform === "win32") {
    for (const name of ["SystemRoot", "ComSpec", "PATHEXT"]) {
      const value = process.env[name];
      if (value) env[name] = value;
    }
  }
  return env;
}

function probeRestrictedPreviewRunner(): Promise<RunnerProbe> {
  return new Promise(resolveProbe => {
    let child: ChildProcess;
    try {
      child = spawn("/usr/bin/sandbox-exec", ["-p",
        '(version 1)\n(deny default)\n(allow process*)\n(allow signal (target same-sandbox))\n(allow file-read* (subpath "/System") (subpath "/usr") (subpath "/bin"))\n(allow network* (local ip "localhost:*"))',
        "/usr/bin/true"], { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    } catch (error) { resolveProbe({ available: false, reason: safePreviewLog(error instanceof Error ? error.message : String(error)) }); return; }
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
      finish({ available: false, reason: "sandbox-exec did not finish its startup check in time." });
    }, 1_500);
    child.once("error", error => finish({ available: false, reason: safePreviewLog(error.message) }));
    child.once("exit", (code, signal) => finish(code === 0 && !signal
      ? { available: true }
      : { available: false, reason: safePreviewLog(stderr || (signal ? `sandbox-exec exited with ${signal}.` : `sandbox-exec exited with code ${code ?? "unknown"}.`)) }));
  });
}

function probeRestrictedLinuxPreviewRunner(): Promise<RunnerProbe> {
  return (async () => {
    let runner: string;
    try { runner = await resolveExecutable("bwrap"); }
    catch { return { available: false, reason: "Bubblewrap (bwrap) is not installed or not on PATH." }; }
    let ip: string;
    try { ip = await resolveExecutable("ip"); }
    catch { return { available: false, reason: "the `ip` utility is unavailable to configure private loopback networking." }; }
    let nodePath: string;
    try { nodePath = await realpath(process.execPath); }
    catch { return { available: false, reason: "the active Node.js executable could not be resolved." }; }
    const nodeRoot = resolve(dirname(nodePath), "..");
    const nodeInSystem = ["/usr", "/bin", "/sbin"].some(root => isPathInside(nodePath, root));
    const args = ["--die-with-parent", "--new-session", "--unshare-all", "--unshare-net"];
    for (const path of ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc"]) {
      try {
        const source = await realpath(path);
        if ((await stat(source)).isDirectory()) args.push("--ro-bind", source, path);
      } catch { /* This distribution does not have that standard toolchain path. */ }
    }
    if (!nodeInSystem) args.push("--dir", "/toolchain", "--ro-bind", nodeRoot, "/toolchain/node");
    const probeNode = nodeInSystem ? nodePath : `/toolchain/node/${relative(nodeRoot, nodePath)}`;
    const probeScript = `const { spawnSync } = require("node:child_process");
const net = require("node:net");
const result = spawnSync(${JSON.stringify(ip)}, ["link", "set", "lo", "up"], { stdio: "ignore" });
if (result.status !== 0) process.exit(1);
const server = net.createServer(socket => socket.end("ready"));
server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  if (!address || typeof address === "string") process.exit(2);
  const socket = net.createConnection(address.port, "127.0.0.1");
  let received = "";
  socket.setTimeout(1000, () => process.exit(3));
  socket.on("data", chunk => received += chunk.toString());
  socket.on("end", () => { server.close(() => process.exit(received === "ready" ? 0 : 4)); });
  socket.on("error", () => process.exit(5));
});`;
    args.push("--proc", "/proc", "--dev", "/dev", "--clearenv",
      "--setenv", "PATH", "/usr/sbin:/usr/bin:/sbin:/bin",
      "--", probeNode, "-e", probeScript);
    return new Promise<RunnerProbe>(resolveProbe => {
      let child: ChildProcess;
      try { child = spawn(runner, args, { shell: false, stdio: ["ignore", "ignore", "pipe"], env: { PATH: dirname(runner), HOME: tmpdir() } }); }
      catch (error) { resolveProbe({ available: false, reason: safePreviewLog(error instanceof Error ? error.message : String(error)) }); return; }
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
        finish({ available: false, reason: "Bubblewrap did not finish its isolated-network startup check in time." });
      }, 2_000);
      child.once("error", error => finish({ available: false, reason: safePreviewLog(error.message) }));
      child.once("exit", (code, signal) => finish(code === 0 && !signal
        ? { available: true }
        : { available: false, reason: safePreviewLog(stderr || (signal ? `Bubblewrap exited with ${signal}.` : `Bubblewrap exited with code ${code ?? "unknown"}.`)) }));
    });
  })();
}

type PreviewLaunch = { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv };

/**
 * Run the dev server in a private Linux network namespace. A tiny TCP-to-Unix
 * socket relay is the only path from the host browser to the sandbox: the
 * browser reaches a host listener bound to 127.0.0.1, which forwards bytes to
 * a Unix socket in the preview's private home. The in-sandbox relay then
 * connects only to the dev server's own 127.0.0.1 listener.
 */
async function linuxPreviewLaunch(worktreePath: string, privateHome: string, manager: string,
  managerArgs: string[], port: number): Promise<PreviewLaunch> {
  const runner = await resolveExecutable("bwrap");
  const project = await realpath(worktreePath);
  const home = await realpath(privateHome);
  const nodePath = await realpath(process.execPath);
  const managerPath = await resolveExecutable(manager);
  const nodeRoot = resolve(dirname(nodePath), "..");
  const managerRoot = resolve(dirname(managerPath), "..");
  const nodeInSystem = ["/usr", "/bin", "/sbin"].some(root => isPathInside(nodePath, root));
  const managerInSystem = ["/usr", "/bin", "/sbin"].some(root => isPathInside(managerPath, root));
  const managerInNode = isPathInside(managerPath, nodeRoot);
  // Keep the namespace command alive long enough to observe stdin closing and
  // clean up its detached dev-server group. `--die-with-parent` would kill the
  // wrapper immediately on an abrupt server exit, orphaning that group.
  const args = ["--new-session", "--unshare-all", "--unshare-net"];
  for (const path of ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc"]) {
    try {
      const source = await realpath(path);
      if ((await stat(source)).isDirectory()) args.push("--ro-bind", source, path);
    } catch { /* Optional distribution-specific runtime path. */ }
  }
  if (!nodeInSystem) args.push("--dir", "/toolchain", "--ro-bind", nodeRoot, "/toolchain/node");
  if (!managerInSystem && !managerInNode) args.push("--dir", "/toolchain", "--ro-bind", managerRoot, "/toolchain/package-manager");
  args.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
    "--dir", "/workspace", "--bind", project, "/workspace",
    "--dir", "/happymachines-home", "--bind", home, "/happymachines-home",
    "--chdir", "/workspace", "--clearenv");

  const runtimeBin = nodeInSystem ? dirname(nodePath) : "/toolchain/node/bin";
  const managerBin = managerInSystem ? dirname(managerPath) : managerInNode
    ? (nodeInSystem ? dirname(managerPath) : `/toolchain/node/${relative(nodeRoot, dirname(managerPath))}`)
    : `/toolchain/package-manager/${relative(managerRoot, dirname(managerPath))}`;
  const sandboxPath = [...new Set(["/usr/local/sbin", "/usr/local/bin", "/usr/sbin", "/usr/bin", "/sbin", "/bin",
    runtimeBin, managerBin, "/workspace/node_modules/.bin"])].join(":");
  const socketInSandbox = "/happymachines-home/preview.sock";
  const wrapper = linuxPreviewWrapperSource();
  const env = previewEnvironment("/happymachines-home", port);
  // Do not leak host-only PATH entries into the sandbox, and ensure project
  // scripts resolve binaries from the worktree's installed dependencies.
  env.PATH = sandboxPath;
  for (const [key, value] of Object.entries(env)) if (value !== undefined) args.push("--setenv", key, value);
  const nodeCommand = nodeInSystem ? nodePath : `/toolchain/node/${relative(nodeRoot, nodePath)}`;
  const managerCommand = managerInSystem ? managerPath : managerInNode
    ? (nodeInSystem ? managerPath : `/toolchain/node/${relative(nodeRoot, managerPath)}`)
    : `/toolchain/package-manager/${relative(managerRoot, managerPath)}`;
  args.push("--", nodeCommand, "-e", wrapper, socketInSandbox, String(port), managerCommand, ...managerArgs);
  return { command: runner, args, cwd: project, env: { PATH: dirname(runner), HOME: home, LANG: "C.UTF-8" } };
}

function linuxPreviewWrapperSource(): string {
  return `const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const [socketPath, portText, command, ...args] = process.argv.slice(1);
const port = Number(portText);
let app;
let stopping;
let resolveAppSpawned;
const appSpawned = new Promise(resolve => { resolveAppSpawned = resolve; });
const groupExists = pid => {
  if (!pid) return false;
  try { process.kill(-pid, 0); return true; }
  catch (error) { return error.code !== "ESRCH"; }
};
const stopApp = async () => {
  if (!app) return;
  if (!app.pid) {
    const started = await appSpawned;
    if (!started || !app.pid) return;
  }
  const pid = app.pid;
  if (groupExists(pid)) {
    try { process.kill(-pid, "SIGTERM"); } catch {}
    const deadline = Date.now() + 1200;
    while (Date.now() < deadline && groupExists(pid)) await new Promise(resolve => setTimeout(resolve, 40));
    if (groupExists(pid)) try { process.kill(-pid, "SIGKILL"); } catch {}
    const killDeadline = Date.now() + 800;
    while (Date.now() < killDeadline && groupExists(pid)) await new Promise(resolve => setTimeout(resolve, 40));
  }
};
const shutdown = code => {
  if (stopping) return stopping;
  stopping = (async () => {
    if (relay.listening) relay.close();
    for (const socket of relayConnections) socket.destroy();
    try { fs.unlinkSync(socketPath); } catch {}
    await stopApp();
    process.exit(code);
  })();
  return stopping;
};
const ipResult = spawnSync("ip", ["link", "set", "lo", "up"], { stdio: "ignore" });
if (ipResult.status !== 0) { console.error("Could not enable sandbox loopback networking."); process.exit(125); }
try { fs.unlinkSync(socketPath); } catch (error) { if (error.code !== "ENOENT") throw error; }
const relayConnections = new Set();
const relay = net.createServer(hostSocket => {
  relayConnections.add(hostSocket);
  hostSocket.once("close", () => relayConnections.delete(hostSocket));
  const appSocket = net.createConnection({ host: "127.0.0.1", port });
  hostSocket.pipe(appSocket);
  appSocket.pipe(hostSocket);
  const closeBoth = () => { hostSocket.destroy(); appSocket.destroy(); };
  hostSocket.on("error", closeBoth); appSocket.on("error", closeBoth);
  hostSocket.on("close", closeBoth); appSocket.on("close", closeBoth);
});
relay.listen(socketPath, () => {
  if (stopping) return;
  app = spawn(command, args, { detached: true, stdio: ["ignore", "inherit", "inherit"], env: process.env });
  app.once("spawn", () => { resolveAppSpawned(true); });
  app.once("error", error => { resolveAppSpawned(false); console.error(error.message); void shutdown(127); });
  app.once("exit", (code, signal) => { void shutdown(signal ? 1 : code ?? 1); });
});
relay.once("error", error => { console.error(error.message); void shutdown(125); });
process.stdin.on("end", () => { void shutdown(143); });
process.stdin.on("close", () => { void shutdown(143); });
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => {
  void shutdown(128 + (signal === "SIGINT" ? 2 : signal === "SIGTERM" ? 15 : 1));
});
process.stdin.resume();`;
}

function createLinuxPreviewProxy(port: number, socketPath: string, connections: Set<Socket>): Server {
  return createServer(hostSocket => {
    connections.add(hostSocket);
    hostSocket.once("close", () => connections.delete(hostSocket));
    const sandboxSocket = createConnection(socketPath);
    sandboxSocket.once("error", () => hostSocket.destroy());
    hostSocket.once("error", () => sandboxSocket.destroy());
    hostSocket.pipe(sandboxSocket);
    sandboxSocket.pipe(hostSocket);
  });
}

function listenLoopback(server: Server, port: number): Promise<void> {
  if (server.listening) return Promise.resolve();
  return new Promise((resolveListen, reject) => {
    const onError = (error: Error) => { server.off("listening", onListening); reject(error); };
    const onListening = () => { server.off("error", onError); resolveListen(); };
    server.once("error", onError);
    server.once("listening", onListening);
    if (!server.address()) server.listen({ port, host: "127.0.0.1", exclusive: true });
  });
}

async function closePreviewProxy(server?: Server, connections?: Set<Socket>): Promise<void> {
  for (const socket of connections ?? []) socket.destroy();
  if (!server?.listening) return;
  await new Promise<void>(resolveClose => server.close(() => resolveClose()));
}

async function previewSandboxProfile(worktreePath: string, privateHome: string, manager: string): Promise<string> {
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
    "(allow process*)",
    // The in-sandbox lifetime supervisor must be able to stop its own command
    // tree. Keep signaling inside this sandbox rather than granting access to
    // unrelated host processes.
    "(allow signal (target same-sandbox))",
    "(allow sysctl-read)",
    `(allow file-read* ${readRules})`,
    '(allow file-read* (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))',
    `(allow file-write* ${writeRules} (literal "/dev/null"))`,
    // The page preview only needs a loopback listener. Keep project code from
    // exposing a dev server on the machine's LAN or making outbound requests.
    '(allow network* (local ip "localhost:*"))',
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
  throw new Error(`Could not locate ${command} for the restricted preview runner.`);
}

function isPathInside(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function cleanupPreviewHome(preview: Preview): Promise<void> {
  preview.homeCleanup ??= rm(preview.privateHome, { recursive: true, force: true }).then(() => undefined);
  return preview.homeCleanup;
}

function safePreviewLog(log: string): string {
  return redactPreviewText(log)
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .trim()
    .slice(-900);
}

function redactPreviewText(value: unknown): string {
  const credentialNames = Object.keys(process.env).filter(name =>
    /(token|secret|password|credential|api[_-]?key)/i.test(name));
  return safeProviderError(value, process.env, credentialNames);
}

async function packageManager(path: string): Promise<string> {
  for (const [file, manager] of [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lockb", "bun"], ["bun.lock", "bun"]] as const) {
    try { await access(join(path, file)); return manager; } catch { /* Try next lockfile. */ }
  }
  return "npm";
}

async function availablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return server.close(() => reject(new Error("Could not reserve a preview port.")));
      server.close(error => error ? reject(error) : resolve(address.port));
    });
  });
}

async function waitForHttp(port: number, timeoutMs: number, signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (!signal.aborted && Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(800)]) });
      // Readiness means the server is answering requests. Some valid dev
      // servers return 404 at `/` when their app is mounted elsewhere; that
      // should still let the user open the preview and inspect the response.
      // Keep retrying only on server errors, which commonly occur while the
      // app is still starting.
      if (response.status < 500) {
        await response.body?.cancel();
        return;
      }
      lastError = new Error(`The preview returned HTTP ${response.status} at its root URL.`);
    }
    catch (error) {
      if (signal.aborted) throw new Error("Preview readiness check was canceled.");
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (signal.aborted) throw new Error("Preview readiness check was canceled.");
  throw new Error(`The preview did not become ready in time.${lastError ? ` ${String(lastError)}` : ""}`);
}
