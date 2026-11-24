import assert from "node:assert/strict";
import { test } from "node:test";
import type { SDKMessage, SDKUserMessage, query } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeCodeSession } from "../server/claude.js";
import type { AgentPermissionRequest } from "../server/types.js";

test("Claude runtime streams replies, gates tools through room permission, and resumes in the selected directory", async () => {
  const launches: { cwd: string; resume?: string; close: () => void; interrupt: () => Promise<void>; interruptCount: () => number }[] = [];
  const optionsSeen: Record<string, any>[] = [];
  const requests: AgentPermissionRequest[] = [];
  const invocations: { sessionId: string }[] = [];
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => {
    let closed = false;
    let interrupted = 0;
    const launch = { cwd: args.options.cwd as string, resume: args.options.resume as string | undefined,
      close: () => { closed = true; }, interrupt: async () => { interrupted++; }, interruptCount: () => interrupted };
    launches.push(launch);
    optionsSeen.push(args.options);
    return {
      initializationResult: async () => ({}),
      close: launch.close,
      interrupt: launch.interrupt,
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        yield { type: "system", subtype: "init", session_id: "claude-session" } as SDKMessage;
        for await (const message of args.prompt) {
          if (closed) return;
          const text = typeof message.message.content === "string" ? message.message.content : "";
          assert.equal(text, "Run a reviewed command");
          const decision = await args.options.canUseTool("Bash", { command: "pwd" }, { toolUseID: "tool-1" });
          assert.deepEqual(decision, { behavior: "allow" });
          assert.ok(interrupted >= 0);
          yield { type: "assistant", message: { content: [
            { type: "tool_use", id: "tool-1", name: "Bash", input: { command: "pwd" } },
            { type: "text", text: "Claude reply" }
          ] } } as SDKMessage;
          yield { type: "result", usage: { input_tokens: 2, output_tokens: 3 } } as SDKMessage;
        }
      }
    };
  }) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", token: "oauth-token",
    permission: async (request, invocation) => { requests.push(request); invocations.push(invocation); return { kind: "approve" }; } }, factory);
  assert.equal(optionsSeen[0].env.CLAUDE_CODE_OAUTH_TOKEN, "oauth-token");
  assert.equal(optionsSeen[0].env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB, "1");
  assert.deepEqual(optionsSeen[0].settingSources, []);

  const events: { type: string; data: Record<string, unknown> }[] = [];
  let resolveIdle!: () => void;
  const idleSeen = new Promise<void>(resolve => { resolveIdle = resolve; });
  session.onEvent(event => {
    events.push(event as { type: string; data: Record<string, unknown> });
    if (event.type === "session.idle") resolveIdle();
  });
  await session.send("Run a reviewed command");
  await idleSeen;
  assert.deepEqual(requests[0], { kind: "shell", fullCommandText: "pwd", toolCallId: "tool-1", toolName: "Bash", args: { command: "pwd" } });
  assert.deepEqual(invocations[0], { sessionId: "claude-session" });
  assert.ok(events.some(event => event.type === "tool.execution_start" && event.data.toolCallId === "tool-1"));
  assert.ok(events.some(event => event.type === "assistant.message" && event.data.content === "Claude reply"));
  const usage = await session.getUsage();
  assert.equal(usage.tokens, 5);
  assert.equal(usage.calls, 1);
  assert.equal(usage.filesChanged, 0);
  assert.ok(Number.isFinite(Date.parse(usage.startedAt)));

  await session.setWorkingDirectory("/approved-worktree");
  assert.equal(launches.length, 2);
  assert.equal(launches[1].cwd, "/approved-worktree");
  assert.equal(launches[1].resume, "claude-session");
  assert.equal(launches[0].interruptCount(), 1);
  await session.disconnect();
});

test("Claude runtime denies tools during a meeting without requesting user approval", async () => {
  let queryOptions: Record<string, any> | undefined;
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => {
    queryOptions = args.options;
    return {
      initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        yield { type: "system", subtype: "init", session_id: "meeting-session" } as SDKMessage;
        for await (const _message of args.prompt) { /* Keep the query open until disconnect closes its input. */ }
      }
    };
  }) as unknown as typeof query;
  let approvals = 0;
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", token: "oauth-token",
    isMeetingTurn: () => true, permission: async () => { approvals++; return { kind: "approve" }; } }, factory);
  assert.deepEqual(await queryOptions!.canUseTool("Bash", { command: "pwd" }, { toolUseID: "tool-2" }), {
    behavior: "deny", message: "Meeting handoffs cannot use tools."
  });
  assert.equal(approvals, 0);
  await session.disconnect();
});
