import { spawn } from "node:child_process";
import { access, stat } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { constants } from "node:fs";
import type { PublicConnection } from "./connections.js";

export const CLAUDE_NATIVE_CONNECTION_ID = "claude-native";
const AUTH_STATUS_TIMEOUT_MS = 10_000;
const MAX_AUTH_STATUS_BYTES = 64 * 1024;
const AUTH_ENVIRONMENT = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TERM",
  "TMPDIR", "USERPROFILE", "TEMP", "TMP", "SystemRoot", "ComSpec", "PATHEXT", "APPDATA",
  "LOCALAPPDATA", "CLAUDE_CONFIG_DIR"] as const;

export type ClaudeCodeIdentityStatus = {
  available: boolean;
  authenticated: boolean;
  connected: boolean;
  error?: string;
};

type NativeClaudeStore = {
  isClaudeNativeEnabled(): boolean;
  isDisconnecting(id: string): boolean;
  epoch(id: string): number;
  setClaudeNativeEnabled(enabled: boolean, guard?: () => void): Promise<void>;
};
type CliResult = { code: number | null; stdout: string };
type IdentityOptions = {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  resolveExecutable?: (env: NodeJS.ProcessEnv, platform: NodeJS.Platform) => Promise<string | undefined>;
  runStatus?: (executable: string, env: NodeJS.ProcessEnv) => Promise<CliResult>;
  openTerminal?: (executable: string, env: NodeJS.ProcessEnv) => Promise<void>;
};

function claudeEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(AUTH_ENVIRONMENT.flatMap(name => source[name] ? [[name, source[name]]] : []));
}

async function findClaudeExecutable(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Promise<string | undefined> {
  const searchPath = env.PATH;
  if (!searchPath) return undefined;
  const candidates = platform === "win32" ? ["claude.exe"] : ["claude"];
  for (const directory of searchPath.split(delimiter)) {
    if (!directory) continue;
    for (const name of candidates) {
      const path = join(directory, name);
      try {
        const info = await stat(path);
        if (!info.isFile() || platform !== "win32" && !(await access(path, constants.X_OK).then(() => true, () => false))) continue;
        return path;
      } catch { /* Continue searching PATH entries. */ }
    }
  }
  return undefined;
}

function runAuthStatus(executable: string, source: NodeJS.ProcessEnv): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ["auth", "status"], {
      env: claudeEnvironment(source), stdio: ["ignore", "pipe", "ignore"]
    });
    let stdout = "";
    let tooLarge = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Claude Code authentication status timed out."));
    }, AUTH_STATUS_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer | string) => {
      if (tooLarge) return;
      stdout += chunk.toString();
      if (Buffer.byteLength(stdout) > MAX_AUTH_STATUS_BYTES) {
        tooLarge = true;
        child.kill("SIGKILL");
        reject(new Error("Claude Code returned an oversized authentication status."));
      }
    });
    child.once("error", error => {
      clearTimeout(timer);
      reject(new Error(`Could not run Claude Code authentication status: ${error.message}`));
    });
    child.once("close", code => {
      clearTimeout(timer);
      if (!tooLarge) resolve({ code, stdout });
    });
  });
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function buildMacTerminalLoginCommand(executable: string, env: NodeJS.ProcessEnv): string {
  const configDirectory = env.CLAUDE_CONFIG_DIR;
  const config = configDirectory ? `export CLAUDE_CONFIG_DIR=${shellQuote(configDirectory)}; ` : "";
  return `${config}${shellQuote(executable)} auth login`;
}

function openMacTerminal(executable: string, env: NodeJS.ProcessEnv): Promise<void> {
  const command = buildMacTerminalLoginCommand(executable, env);
  const script = `tell application "Terminal" to do script ${JSON.stringify(command)}`;
  return new Promise((resolve, reject) => {
    const child = spawn("osascript", ["-e", script], { env: claudeEnvironment(env), stdio: "ignore" });
    child.once("error", error => reject(new Error(`Could not open Claude Code's Terminal sign-in: ${error.message}`)));
    child.once("close", code => code === 0 ? resolve() :
      reject(new Error("Could not open Claude Code's Terminal sign-in. Open Terminal and run `claude auth login`.")));
  });
}

export class ClaudeCodeIdentity {
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;
  private readonly resolveExecutable: NonNullable<IdentityOptions["resolveExecutable"]>;
  private readonly runStatus: NonNullable<IdentityOptions["runStatus"]>;
  private readonly openTerminal: NonNullable<IdentityOptions["openTerminal"]>;
  private readonly activeOperations = new Set<AbortController>();

  constructor(private readonly store: NativeClaudeStore, options: IdentityOptions = {}) {
    this.env = options.env ?? process.env;
    this.platform = options.platform ?? process.platform;
    this.resolveExecutable = options.resolveExecutable ?? findClaudeExecutable;
    this.runStatus = options.runStatus ?? runAuthStatus;
    this.openTerminal = options.openTerminal ?? openMacTerminal;
  }

  async status(): Promise<ClaudeCodeIdentityStatus> {
    const executable = await this.resolveExecutable(this.env, this.platform);
    if (!executable) {
      return { available: false, authenticated: false, connected: false,
        error: "Claude Code CLI was not found on the HappyMachines server PATH. Install Claude Code and restart the server." };
    }
    try {
      const result = await this.runStatus(executable, this.env);
      let parsed: unknown;
      try { parsed = JSON.parse(result.stdout); }
      catch { throw new Error("Claude Code did not return valid JSON from `claude auth status`. Update Claude Code and retry."); }
      if (!parsed || typeof parsed !== "object" || typeof (parsed as { loggedIn?: unknown }).loggedIn !== "boolean") {
        throw new Error("Claude Code returned an unsupported authentication status. Update Claude Code and retry.");
      }
      const authenticated = (parsed as { loggedIn: boolean }).loggedIn;
      if (result.code !== (authenticated ? 0 : 1)) {
        throw new Error(`Claude Code returned an inconsistent authentication status (exit ${result.code ?? "unknown"}, loggedIn ${authenticated}). Run \`claude auth status\` in Claude Code's own terminal and retry.`);
      }
      return { available: true, authenticated,
        connected: authenticated && this.store.isClaudeNativeEnabled() &&
          !this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID) };
    } catch (error) {
      return { available: true, authenticated: false, connected: false,
        error: error instanceof Error ? error.message : "Could not check Claude Code authentication status." };
    }
  }

  async connect(): Promise<{ state: "connected" | "waiting" | "manual" | "unavailable"; message: string }> {
    const epoch = this.store.epoch(CLAUDE_NATIVE_CONNECTION_ID);
    const assertCurrent = () => {
      if (this.store.epoch(CLAUDE_NATIVE_CONNECTION_ID) !== epoch ||
        this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID)) {
        throw new Error("Claude Code connection was cancelled by a disconnect; reconnect explicitly to continue.");
      }
    };
    const executable = await this.resolveExecutable(this.env, this.platform);
    assertCurrent();
    if (!executable) {
      return { state: "unavailable",
        message: "Claude Code CLI was not found on the HappyMachines server PATH. Install Claude Code and restart the server." };
    }
    const status = await this.status();
    assertCurrent();
    if (status.error) return { state: "unavailable", message: status.error };
    if (status.authenticated) {
      await this.store.setClaudeNativeEnabled(true, assertCurrent);
      return { state: "connected", message: "Using the Claude Code identity already signed in on this machine." };
    }
    if (this.platform !== "darwin") {
      return { state: "manual", message: "Automatic terminal launch is not supported on this platform. Open your own terminal, run `claude auth login`, then refresh Claude Code status. HappyMachines will not relay sign-in codes or credentials." };
    }
    await this.store.setClaudeNativeEnabled(true, assertCurrent);
    try {
      await this.openTerminal(executable, this.env);
      assertCurrent();
      return { state: "waiting", message: "Claude Code opened its own Terminal sign-in. Choose any authentication method offered there. HappyMachines does not receive sign-in codes or credentials." };
    } catch (error) {
      if (this.store.epoch(CLAUDE_NATIVE_CONNECTION_ID) === epoch &&
        !this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID)) {
        await this.store.setClaudeNativeEnabled(false, assertCurrent);
      }
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    for (const operation of this.activeOperations) operation.abort();
    await this.store.setClaudeNativeEnabled(false);
  }

  beginOperation(): { signal: AbortSignal; release(): void } {
    if (this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID) || !this.store.isClaudeNativeEnabled()) {
      throw new Error("The native Claude Code identity is being disconnected or is not connected.");
    }
    const operation = new AbortController();
    this.activeOperations.add(operation);
    return {
      signal: operation.signal,
      release: () => { this.activeOperations.delete(operation); }
    };
  }

  async requireExecutable(): Promise<string> {
    if (this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID)) {
      throw new Error("The native Claude Code identity is being disconnected; retry after disconnect finishes.");
    }
    const status = await this.status();
    if (status.error) throw new Error(status.error);
    if (!status.connected) throw new Error(status.authenticated
      ? "Connect the native Claude Code identity in HappyMachines before using this agent profile."
      : "Claude Code is not signed in. Run `claude auth login` in Claude Code's own terminal, then reconnect it in HappyMachines.");
    const executable = await this.resolveExecutable(this.env, this.platform);
    if (!executable) throw new Error("Claude Code CLI is no longer available on the HappyMachines server PATH.");
    if (this.store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID) || !this.store.isClaudeNativeEnabled()) {
      throw new Error("The native Claude Code identity was disconnected while checking the CLI.");
    }
    return executable;
  }

  async models(): Promise<{ id: string; name: string }[]> {
    await this.requireExecutable();
    return [{ id: "default", name: "Claude Code default" }];
  }

  connection(status: ClaudeCodeIdentityStatus): PublicConnection | undefined {
    return status.connected ? {
      id: CLAUDE_NATIVE_CONNECTION_ID, provider: "claude", label: "Claude Code CLI identity",
      connectedAt: 0, planUsage: false, storageConsentRequired: false
    } : undefined;
  }
}
