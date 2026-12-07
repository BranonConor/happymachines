import { spawn, type ChildProcess } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";
import { safeProviderError } from "./providers.js";

type Preview = { taskId: string; branch: string; port: number; process: ChildProcess; log: string; stopped: boolean; exited: boolean;
  spawned: boolean; spawnSettled: Promise<void>; resolveSpawnSettled: () => void; stopPromise?: Promise<void>;
  privateHome: string; homeCleanup?: Promise<void> };
type PreviewStart = { taskId: string; branch: string; cancelled: boolean;
  controller: AbortController;
  promise: Promise<{ url: string; branch: string }> };

/** Starts only a task's own development server, after the caller has revalidated Edit access. */
export class TaskPreviewManager {
  private readonly previews = new Map<string, Preview>();
  private readonly starts = new Map<string, PreviewStart>();
  private closing = false;

  async start(taskId: string, branch: string, worktreePath: string): Promise<{ url: string; branch: string }> {
    if (this.closing) throw new Error("HappyMachines is shutting down.");
    const key = `${taskId}\u0000${branch}`;
    for (const [previewKey, preview] of this.previews) {
      if (preview.stopped || preview.process.exitCode !== null) this.previews.delete(previewKey);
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
        this.previews.delete(key);
        await this.stopProcess(preview);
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
        this.previews.delete(key);
        await this.stopProcess(preview);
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
    const privateHome = await mkdtemp(join(tmpdir(), "happymachines-preview-"));
    try {
      await writeFile(join(privateHome, ".npmrc"), "", { flag: "wx", mode: 0o600 });
      await writeFile(join(privateHome, "global.npmrc"), "", { flag: "wx", mode: 0o600 });
    } catch (error) {
      await rm(privateHome, { recursive: true, force: true });
      throw error;
    }
    if (this.closing || signal.aborted) {
      await rm(privateHome, { recursive: true, force: true });
      throw new Error(signal.aborted ? "Preview startup was cancelled." : "HappyMachines is shutting down.");
    }
    let child: ChildProcess;
    try {
      child = spawn(manager, args, { cwd: worktreePath, shell: false, detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"], env: previewEnvironment(privateHome, port) });
    } catch (error) {
      await rm(privateHome, { recursive: true, force: true });
      throw new Error(`Could not start the preview with ${manager}: ${redactPreviewText(error)}`);
    }
    let resolveSpawnSettled!: () => void;
    const spawnSettled = new Promise<void>(resolve => { resolveSpawnSettled = resolve; });
    const preview: Preview = { taskId, branch, port, process: child, log: "", stopped: false, exited: false,
      spawned: child.pid !== undefined, spawnSettled, resolveSpawnSettled, privateHome };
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
      void cleanupPreviewHome(preview);
      const log = safePreviewLog(preview.log);
      rejectExited(code !== 0 && code !== null
        ? new Error(`Preview exited (${code}).${log ? ` ${log}` : ""}`)
        : new Error(`Preview stopped before it became ready.${log ? ` ${log}` : ""}`));
    });
    if (this.closing || signal.aborted) {
      this.previews.delete(key);
      await this.stopProcess(preview);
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
      this.previews.delete(key);
      await this.stopProcess(preview);
      throw error;
    }
  }

  private async stopProcess(preview: Preview): Promise<void> {
    preview.stopPromise ??= this.terminateProcess(preview);
    await preview.stopPromise;
  }

  private async terminateProcess(preview: Preview): Promise<void> {
    preview.stopped = true;
    // ChildProcess.pid is undefined until the OS emits `spawn`. Waiting for
    // that event (or a spawn error) closes the cancellation window where an
    // immediately stopped preview could otherwise start after cleanup.
    if (!preview.spawned && preview.process.exitCode === null) await preview.spawnSettled;
    if (preview.exited || preview.process.exitCode !== null || preview.process.pid === undefined) {
      await cleanupPreviewHome(preview);
      return;
    }
    // Listen before sending a signal so an immediate exit cannot slip between
    // the signal and listener registration. Do not remove the private HOME
    // until the process has actually exited; a delayed dev server may still be
    // reading its configuration after SIGTERM.
    const exited = new Promise<void>(resolve => {
      preview.process.once("exit", () => { preview.exited = true; resolve(); });
    });
    if (process.platform !== "win32") {
      try { process.kill(-preview.process.pid, "SIGTERM"); } catch { preview.process.kill("SIGTERM"); }
    } else preview.process.kill("SIGTERM");
    const graceful = await new Promise<boolean>(resolve => {
      const timer = setTimeout(() => {
        resolve(false);
      }, 1_500);
      void exited.then(() => { clearTimeout(timer); resolve(true); });
    });
    if (!graceful) {
      if (preview.process.pid && process.platform !== "win32") {
        try { process.kill(-preview.process.pid, "SIGKILL"); } catch { preview.process.kill("SIGKILL"); }
      } else preview.process.kill("SIGKILL");
      // SIGKILL cannot be caught; wait for the OS exit event before deleting
      // the temporary home or reporting that the preview is stopped.
      await exited;
    }
    await cleanupPreviewHome(preview);
  }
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
