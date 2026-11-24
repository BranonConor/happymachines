import { query, type SDKMessage, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentPermissionDecision, AgentPermissionInvocation, AgentPermissionRequest, AgentRuntimeEvent, LiveSession } from "./types.js";

type Permission = (request: AgentPermissionRequest, invocation: AgentPermissionInvocation) => Promise<AgentPermissionDecision>;
type Pending = { resolve(value: SDKUserMessage | null): void };

function claudeEnvironment(token: string): Record<string, string> {
  const allowed = ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TERM", "TMPDIR",
    "USERPROFILE", "TEMP", "TMP", "SystemRoot", "ComSpec", "PATHEXT", "APPDATA", "LOCALAPPDATA"];
  const env: Record<string, string> = {};
  for (const name of allowed) if (process.env[name]) env[name] = process.env[name]!;
  return { ...env, CLAUDE_CODE_OAUTH_TOKEN: token, CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1" };
}

class MessageQueue implements AsyncIterable<SDKUserMessage> {
  private values: SDKUserMessage[] = [];
  private waiters: Pending[] = [];
  private ended = false;
  push(text: string): void {
    if (this.ended) throw new Error("Claude Code session is closed.");
    const message: SDKUserMessage = { type: "user", message: { role: "user", content: text }, parent_tool_use_id: null };
    const waiter = this.waiters.shift();
    if (waiter) waiter.resolve(message); else this.values.push(message);
  }
  close(): void { this.ended = true; for (const waiter of this.waiters.splice(0)) waiter.resolve(null); }
  async *[Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    while (!this.ended) {
      const value = this.values.shift() ?? await new Promise<SDKUserMessage | null>(resolve => this.waiters.push({ resolve }));
      if (value) yield value; else return;
    }
  }
}

/** Claude Code's official Agent SDK adapter. Credentials come from the local account vault. */
export class ClaudeCodeSession {
  static async start(options: { cwd: string; model: string; token: string; sessionId?: string; permission: Permission;
    isMeetingTurn?: () => boolean; guidance?: string }, queryFactory: typeof query = query): Promise<LiveSession> {
    const listeners = new Set<(event: AgentRuntimeEvent) => void>();
    const startTime = new Date().toISOString();
    let tokenCount = 0;
    let calls = 0;
    let filesChanged = 0;
    let currentSessionId = options.sessionId ?? "";
    let cwd = options.cwd;
    let input!: MessageQueue;
    let processQuery!: ReturnType<typeof query>;
    let pump!: Promise<void>;
    const launch = async (resume?: string): Promise<void> => {
      input = new MessageQueue();
      processQuery = queryFactory({ prompt: input, options: {
        cwd, model: options.model, ...(resume ? { resume } : {}),
        settingSources: [], permissionMode: "default", tools: ["Bash", "Read", "Edit", "Write", "Glob", "Grep"],
        env: claudeEnvironment(options.token),
        systemPrompt: options.guidance ? { type: "preset", preset: "claude_code", append: options.guidance } : { type: "preset", preset: "claude_code" },
        canUseTool: async (toolName, toolInput, permissionOptions) => {
          if (options.isMeetingTurn?.()) return { behavior: "deny" as const, message: "Meeting handoffs cannot use tools." };
          const toolCallId = permissionOptions.toolUseID;
          const roomToolName = toolName === "Bash" ? "bash" : toolName === "Read" ? "view" :
            toolName === "Edit" || toolName === "Write" ? "apply_patch" : toolName === "Glob" ? "glob" :
            toolName === "Grep" ? "rg" : toolName;
          for (const listener of listeners) listener({ type: "tool.execution_start", data: {
            toolCallId, toolName: roomToolName, toolTitle: toolName === "Bash" ? "Run command" :
              toolName === "Read" ? "Read file" : toolName === "Edit" || toolName === "Write" ? "Edit files" :
              toolName === "Glob" ? "Find files" : toolName === "Grep" ? "Search files" : toolName,
            arguments: toolInput,
          } });
          const normalized = toolName === "Bash" ? { kind: "shell", fullCommandText: String(toolInput.command ?? ""), path: cwd } :
            ["Read", "Glob", "Grep"].includes(toolName) ? { kind: "read", path: String(toolInput.file_path ?? toolInput.path ?? "") } :
            ["Write", "Edit"].includes(toolName) ? { kind: "write", fileName: String(toolInput.file_path ?? "") } : { kind: "claude-tool" };
          const decision = await options.permission({ ...normalized, toolCallId, toolName, args: toolInput,
            ...(permissionOptions.blockedPath ? { path: permissionOptions.blockedPath } : {}) }, { sessionId: currentSessionId });
          return decision.kind === "approve" ? { behavior: "allow" as const } :
            { behavior: "deny" as const, message: decision.kind === "reject" ? decision.feedback : "User is unavailable." };
        }
      } });
      let resolveSessionId!: (id: string) => void;
      const sessionIdReady = new Promise<string>(resolve => { resolveSessionId = resolve; });
      const init = processQuery.initializationResult();
      pump = (async () => {
        try {
          for await (const message of processQuery) {
            if (message.type === "system" && message.subtype === "init") {
              currentSessionId = message.session_id;
              resolveSessionId(message.session_id);
            }
            if (message.type === "assistant") {
              calls += message.message.content.filter(item => item.type === "tool_use").length;
              const content = message.message.content.filter(item => item.type === "text").map(item => item.text).join("");
              if (content) for (const listener of listeners) listener({ type: "assistant.message", data: { content } });
              filesChanged += message.message.content.filter(item => item.type === "tool_use" && ["Edit", "Write"].includes(item.name)).length;
            }
            if (message.type === "user" && Array.isArray(message.message.content)) {
              // The permission callback only decides whether a tool may run. A tool
              // result is the provider's actual completion signal, so keep trace
              // state running until this message arrives.
              for (const block of message.message.content) {
                if (!block || typeof block !== "object" || (block as { type?: unknown }).type !== "tool_result") continue;
                const result = block as { tool_use_id?: unknown; is_error?: unknown; content?: unknown };
                if (typeof result.tool_use_id !== "string") continue;
                for (const listener of listeners) listener({ type: "tool.execution_complete", data: {
                  toolCallId: result.tool_use_id,
                  ...(result.is_error ? { error: result.content ?? "Tool execution failed." } :
                    { result: result.content ?? message.tool_use_result }),
                } });
              }
            }
            if (message.type === "result") {
              const result = message as Extract<SDKMessage, { type: "result" }>;
              if ("usage" in result && result.usage) tokenCount = Number(result.usage.input_tokens ?? 0) + Number(result.usage.output_tokens ?? 0);
              for (const listener of listeners) listener({ type: "session.idle", data: {} });
            }
            if (message.type === "assistant" && message.error) {
              for (const listener of listeners) listener({ type: "session.error", data: { message: message.error } });
            }
          }
        } catch (error) {
          for (const listener of listeners) listener({ type: "session.error", data: { message: error instanceof Error ? error.message : String(error) } });
        }
      })();
      let timeoutHandle: NodeJS.Timeout;
      const timeout = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error("Claude Code did not initialize in time.")), 30_000);
      });
      try {
        await Promise.race([init, timeout]);
        currentSessionId = await Promise.race([sessionIdReady, timeout]);
      } catch (error) {
        input.close();
        processQuery.close();
        await pump;
        throw error;
      } finally { clearTimeout(timeoutHandle!); }
    };
    await launch(options.sessionId);
    return {
      get sessionId() { return currentSessionId; },
      send: async prompt => { input.push(prompt); },
      abort: async () => { await processQuery.interrupt(); },
      setWorkingDirectory: async path => {
        if (path === cwd) return;
        await processQuery.interrupt();
        input.close();
        processQuery.close();
        await pump;
        cwd = path;
        await launch(currentSessionId);
      },
      getUsage: async () => ({ tokens: tokenCount, calls, filesChanged, startedAt: startTime }),
      onEvent: handler => { listeners.add(handler); return () => listeners.delete(handler); },
      disconnect: async () => { input.close(); processQuery.close(); await pump; }
    };
  }
}
