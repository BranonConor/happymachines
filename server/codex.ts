import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { access, chmod, mkdir } from "node:fs/promises";
import { delimiter, join, resolve } from "node:path";
import { constants } from "node:fs";
import type { AgentPermissionDecision, AgentPermissionInvocation, AgentPermissionRequest, AgentRuntimeEvent, LiveSession } from "./types.js";

type Permission = (request: AgentPermissionRequest, invocation: AgentPermissionInvocation) => Promise<AgentPermissionDecision>;
type Json = Record<string, unknown>;
type Pending = { resolve(value: unknown): void; reject(error: Error): void; timer: NodeJS.Timeout };

function providerMessage(message: string): string {
  try {
    const parsed = JSON.parse(message) as { detail?: unknown };
    if (typeof parsed.detail === "string") return parsed.detail;
  } catch { /* The app-server may send plain text instead of a JSON error body. */ }
  return message;
}

function codexEnvironment(accessToken: string, codexHome: string): NodeJS.ProcessEnv {
  const allowed = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TERM", "TMPDIR",
    "USERPROFILE", "TEMP", "TMP", "SystemRoot", "ComSpec", "PATHEXT", "APPDATA", "LOCALAPPDATA",
    "XDG_CONFIG_HOME", "CODEX_HOME", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS"];
  const env: NodeJS.ProcessEnv = {};
  for (const name of allowed) if (process.env[name]) env[name] = process.env[name];
  env.ACCESS_TOKEN = accessToken;
  env.CODEX_HOME = codexHome;
  return env;
}

async function codexExecutable(): Promise<string> {
  const configured = process.env.HAPPYMACHINES_CODEX_PATH;
  if (configured) {
    try { await access(configured, constants.X_OK); return configured; }
    catch { throw new Error("The Codex CLI path in HAPPYMACHINES_CODEX_PATH is not executable."); }
  }
  const pathEntries = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const candidates = pathEntries.map(directory => join(directory, process.platform === "win32" ? "codex.exe" : "codex"));
  // The desktop app bundles its Codex CLI outside the shell's standard PATH.
  // The web server may have been launched before that PATH was initialized.
  if (process.platform === "darwin") candidates.push(
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
  );
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch { /* Try the next installed CLI location. */ }
  }
  throw new Error("The Codex CLI is not available to HappyMachines. Install Codex CLI or set HAPPYMACHINES_CODEX_PATH to its executable.");
}

/** Codex app-server over its documented stdio JSON-RPC protocol. */
export class CodexAppServerSession implements LiveSession {
  private child!: ChildProcessWithoutNullStreams;
  private nextId = 0;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(event: AgentRuntimeEvent) => void>();
  private currentTurnId?: string;
  private lastTurnError?: string;
  private cwd: string;
  private codexHome: string;
  private token: string;
  private readonly getToken: () => Promise<string>;
  private readonly model: string;
  private readonly developerInstructions?: string;
  private access: "read" | "edit";
  private sandbox: "read-only" | "workspace-write";
  private calls = 0;
  private tokens = 0;
  private filesChanged = 0;
  private startedAt = new Date().toISOString();
  private stopped = false;
  private restarting = false;

  private constructor(private readonly permission: Permission, cwd: string, codexHome: string, token: string,
    getToken: () => Promise<string>, model: string, developerInstructions?: string, access: "read" | "edit" = "read") {
    this.cwd = cwd;
    this.codexHome = codexHome;
    this.token = token;
    this.getToken = getToken;
    this.model = model;
    this.developerInstructions = developerInstructions;
    this.access = access;
    this.sandbox = access === "edit" ? "workspace-write" : "read-only";
  }

  static async start(options: { cwd: string; model: string; token: string; getToken: () => Promise<string>; sessionId?: string; permission: Permission; developerInstructions?: string; access?: "read" | "edit" }): Promise<CodexAppServerSession> {
    const codexHome = resolve(process.env.HAPPYMACHINES_CODEX_HOME || process.env.CODEX_HOME || join(process.cwd(), ".local", "codex"));
    await mkdir(codexHome, { recursive: true, mode: 0o700 });
    await chmod(codexHome, 0o700);
    const client = new CodexAppServerSession(options.permission, options.cwd, codexHome, options.token, async () => {
      const next = await options.getToken();
      if (!next) throw new Error("Reconnect the ChatGPT account before sending another message.");
      return next;
    }, options.model, options.developerInstructions, options.access);
    await client.launch();
    try {
      const result = options.sessionId
        ? await client.request("thread/resume", client.threadOptions(options.sessionId))
        : await client.request("thread/start", { cwd: options.cwd, model: options.model,
          approvalPolicy: "on-request", sandbox: client.sandbox, developerInstructions: client.accessInstructions() });
      const thread = (result as { thread?: { id?: string } }).thread;
      if (!thread?.id) throw new Error("Codex app-server did not return a thread ID.");
      client.sessionId = thread.id;
      return client;
    } catch (error) {
      await client.disconnect().catch(() => {});
      throw error;
    }
  }

  sessionId = "";

  private accessInstructions(): string {
    return [this.developerInstructions, this.access === "edit" ?
      "The user granted Edit access to the repository assigned to this task. You may read and change files in the current working directory. Make requested code changes directly; do not describe this assignment as read-only or ask the user to reconnect to grant the same access. Keep your work in this directory. HappyMachines manages the task branch for you." :
      "The current repository permission is Read access only. You may inspect files but must not change repository files. If the task requires code changes, ask the user to switch this assignment to Edit access."]
      .filter(Boolean).join("\n\n");
  }

  private threadOptions(threadId: string): Json {
    return { threadId, cwd: this.cwd, model: this.model, approvalPolicy: "on-request",
      sandbox: this.sandbox, developerInstructions: this.accessInstructions() };
  }

  static async checkAvailable(): Promise<void> {
    await codexExecutable();
  }

  private async launch(): Promise<void> {
    const binary = await codexExecutable();
    const args = ["app-server", "--listen", "stdio://",
      "-c", "model_provider=\"openai_chatgpt_plan\"",
      "-c", "model_providers.openai_chatgpt_plan.name=\"ChatGPT plan\"",
      "-c", "model_providers.openai_chatgpt_plan.base_url=\"https://api.openai.com/v1\"",
      "-c", "model_providers.openai_chatgpt_plan.env_key=\"ACCESS_TOKEN\"",
      "-c", "model_providers.openai_chatgpt_plan.wire_api=\"responses\"",
      "-c", "model_providers.openai_chatgpt_plan.requires_openai_auth=false",
      "-c", "model_providers.openai_chatgpt_plan.supports_websockets=false",
      "-c", "shell_environment_policy.ignore_default_excludes=false"];
    this.child = spawn(binary, args, { cwd: this.cwd, env: codexEnvironment(this.token, this.codexHome), stdio: "pipe" });
    const lines = createInterface({ input: this.child.stdout });
    lines.on("line", line => {
      try { this.receive(JSON.parse(line) as Json); }
      catch (error) { this.emit({ type: "session.error", data: { message: `Invalid Codex app-server message: ${String(error)}` } }); }
    });
    this.child.stderr.on("data", () => { /* Codex diagnostics may contain commands or paths; do not forward them to the UI. */ });
    this.child.on("error", error => this.failPending(new Error(`Could not start Codex app-server: ${error.message}`)));
    this.child.on("exit", code => {
      if (!this.stopped && !this.restarting && code !== 0) this.emit({ type: "session.error", data: { message: `Codex app-server exited (${code ?? "unknown status"}).` } });
      this.failPending(new Error("Codex app-server exited."));
    });
    await this.request("initialize", { clientInfo: { name: "happymachines", title: "HappyMachines", version: "0.1.0" } });
    this.notify("initialized", {});
  }

  private receive(message: Json): void {
    if (typeof message.id === "number" && typeof message.method === "string") {
      void this.serverRequest(message.id, message.method, (message.params ?? {}) as Json);
      return;
    }
    if (typeof message.id === "number") {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error && typeof message.error === "object") pending.reject(new Error(String((message.error as Json).message ?? "Codex request failed.")));
      else pending.resolve(message.result);
      return;
    }
    if (typeof message.method !== "string") return;
    const params = (message.params ?? {}) as Json;
    if (message.method === "error") {
      const error = params.error as Json | undefined;
      if (params.willRetry === false && typeof error?.message === "string") {
        this.lastTurnError = providerMessage(error.message);
      }
    } else if (message.method === "item/agentMessage/delta") {
      const delta = params.delta;
      if (typeof delta === "string") this.emit({ type: "assistant.message_delta", data: { deltaContent: delta } });
    } else if (message.method === "item/started") {
      const item = params.item as Json | undefined;
      if (item?.type === "commandExecution") {
        this.calls++;
        this.emit({ type: "tool.execution_start", data: { toolCallId: String(item.id ?? ""), toolName: "bash",
          toolTitle: "Run command", arguments: { command: String(item.command ?? ""), cwd: String(item.cwd ?? this.cwd) } } });
      }
    } else if (message.method === "item/completed") {
      const item = params.item as Json | undefined;
      if (item?.type === "fileChange") this.filesChanged++;
      if (item?.type === "commandExecution") {
        const exitCode = typeof item.exitCode === "number" ? item.exitCode : undefined;
        const status = typeof item.status === "string" ? item.status : undefined;
        const failed = exitCode !== undefined ? exitCode !== 0 : status === "failed" || status === "error";
        this.emit({ type: "tool.execution_complete", data: { toolCallId: String(item.id ?? ""),
          ...(failed ? { error: { ...(exitCode !== undefined ? { exitCode } : {}), ...(status ? { status } : {}) } } :
            { result: { ...(exitCode !== undefined ? { exitCode } : {}), ...(status ? { status } : {}) } }) } });
      }
      if (item?.type === "agentMessage" && typeof item.text === "string") this.emit({ type: "assistant.message", data: { content: item.text } });
    } else if (message.method === "turn/started") {
      const turn = params.turn as Json | undefined;
      this.currentTurnId = typeof turn?.id === "string" ? turn.id : undefined;
    } else if (message.method === "turn/completed") {
      const turn = params.turn as Json | undefined;
      this.currentTurnId = undefined;
      if (turn?.status === "completed") this.emit({ type: "session.idle", data: {} });
      else {
        const error = turn?.error as Json | undefined;
        const detail = typeof error?.message === "string" ? providerMessage(error.message) : this.lastTurnError;
        this.emit({ type: "session.error", data: { message: detail ?? `Codex turn ${String(turn?.status ?? "failed")}.` } });
      }
      this.lastTurnError = undefined;
    } else if (message.method === "thread/tokenUsage/updated") {
      const usage = params.tokenUsage as Json | undefined;
      this.tokens = Number(usage?.total ?? this.tokens);
    }
  }

  private async serverRequest(id: number, method: string, params: Json): Promise<void> {
    const itemId = typeof params.itemId === "string" ? params.itemId : randomUUID();
    const command = typeof params.command === "string" ? params.command : "";
    const cwd = typeof params.cwd === "string" ? params.cwd : this.cwd;
    const isFileChange = method === "item/fileChange/requestApproval";
    if (["item/commandExecution/requestApproval", "item/fileChange/requestApproval", "item/permissions/requestApproval"].includes(method)) {
      const toolCallId = typeof params.approvalId === "string" ? params.approvalId : itemId;
      const toolName = isFileChange ? "apply_patch" : "bash";
      const reason = typeof params.reason === "string" ? params.reason : "Codex requests permission to act outside its read-only sandbox.";
      const decision = await this.permission({ kind: isFileChange ? "write" : "shell", toolCallId, toolName,
        ...(command ? { fullCommandText: command } : { fullCommandText: reason }),
        ...(isFileChange ? { fileName: typeof params.grantRoot === "string" ? params.grantRoot : cwd } : { path: cwd }),
        args: params, requestSandboxBypass: method === "item/permissions/requestApproval" }, { sessionId: this.sessionId });
      const response = decision.kind === "approve" ? { decision: "accept" } : { decision: "decline" };
      this.reply(id, response);
      return;
    }
    this.replyError(id, -32601, `Unsupported Codex app-server request: ${method}`);
  }

  private request(method: string, params: Json): Promise<unknown> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Codex app-server request ${method} timed out.`)); }, 30_000);
      this.pending.set(id, { resolve, reject, timer });
      try { this.write({ jsonrpc: "2.0", id, method, params }); }
      catch (error) { this.pending.delete(id); clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); }
    });
  }
  private notify(method: string, params: Json): void { this.write({ jsonrpc: "2.0", method, params }); }
  private reply(id: number, result: Json): void { this.write({ jsonrpc: "2.0", id, result }); }
  private replyError(id: number, code: number, message: string): void { this.write({ jsonrpc: "2.0", id, error: { code, message } }); }
  private write(message: Json): void {
    if (!this.child?.stdin.writable) throw new Error("Codex app-server is not running.");
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }
  private failPending(error: Error): void { for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(error); } this.pending.clear(); }
  private emit(event: AgentRuntimeEvent): void { for (const handler of this.listeners) handler(event); }

  async send(prompt: string): Promise<void> {
    if (!this.sessionId) throw new Error("Codex thread is not initialized.");
    const nextToken = await this.getToken();
    if (nextToken !== this.token) { this.token = nextToken; await this.restart(); }
    this.lastTurnError = undefined;
    await this.request("turn/start", { threadId: this.sessionId, input: [{ type: "text", text: prompt }] });
  }
  async abort(): Promise<void> {
    if (this.currentTurnId) await this.request("turn/interrupt", { threadId: this.sessionId, turnId: this.currentTurnId });
  }
  async setWorkingDirectory(path: string, access: "read" | "edit" = "read"): Promise<void> {
    if (path === this.cwd && access === this.access) return;
    if (this.currentTurnId) throw new Error("Codex can switch repositories after its active turn has finished.");
    this.cwd = path;
    this.access = access;
    this.sandbox = access === "edit" ? "workspace-write" : "read-only";
    await this.restart();
  }
  async getUsage(): Promise<{ tokens: number; calls: number; filesChanged: number; startedAt: string }> {
    return { tokens: this.tokens, calls: this.calls, filesChanged: this.filesChanged, startedAt: this.startedAt };
  }
  onEvent(handler: (event: AgentRuntimeEvent) => void): () => void { this.listeners.add(handler); return () => this.listeners.delete(handler); }
  async disconnect(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.failPending(new Error("Codex app-server disconnected."));
    const child = this.child;
    if (child.exitCode !== null || child.signalCode !== null) return;
    await new Promise<void>(resolve => {
      let timer: NodeJS.Timeout;
      const finish = () => { clearTimeout(timer); child.off("exit", finish); child.off("close", finish); resolve(); };
      child.once("exit", finish);
      child.once("close", finish);
      timer = setTimeout(() => { child.kill("SIGKILL"); }, 3_000);
      if (!child.kill("SIGTERM")) finish();
    });
  }

  private async restart(): Promise<void> {
    this.restarting = true;
    const old = this.child;
    this.failPending(new Error("Restarting Codex app-server."));
    if (old && old.exitCode === null) await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, 2_000);
      old.once("exit", () => { clearTimeout(timer); resolve(); });
      old.kill();
    });
    try {
      await this.launch();
      await this.request("thread/resume", this.threadOptions(this.sessionId));
    } finally { this.restarting = false; }
  }
}
