import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage, SDKUserMessage, query } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ClaudeCodeSession, claudeSandboxSettings, draftClaudeMeetingPlan, draftClaudeTaskReview } from "../server/claude.js";
import { createHappyMachinesMcpServer } from "../server/claude-tools.js";
import { WebSearch } from "../server/web-search.js";
import type { RepositoryGrant } from "../server/repository.js";
import type { AgentPermissionRequest, AgentRuntimeEvent } from "../server/types.js";
import { SdkAdapter } from "../server/sdk.js";
import { validateProfile } from "../server/providers.js";

test("Claude failed results emit one redacted terminal error and reject partial plans and reviews", async () => {
  const secret = "synthetic-secret";
  const failure = { type: "result", subtype: "error_during_execution", is_error: true,
    errors: [`failure ${secret}`], usage: { input_tokens: 1, output_tokens: 1 } } as SDKMessage;
  const factory = ((args: { prompt: string | AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      if (typeof args.prompt === "string") {
        yield { type: "assistant", message: { content: [{ type: "text", text: '{"tasks":[]}' }] } } as SDKMessage;
        yield failure;
      } else {
        yield { type: "system", subtype: "init", session_id: "fixture" } as SDKMessage;
        for await (const _ of args.prompt) {
          yield failure;
          yield { type: "result", subtype: "success", is_error: false, result: "", usage: {} } as SDKMessage;
        }
      }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: secret, apiKey: true,
    sandbox: { enabled: true }, sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }),
    permission: async () => ({ kind: "approve" }) }, factory);
  const events: string[] = [];
  let done!: () => void;
  const terminal = new Promise<void>(resolve => { done = resolve; });
  session.onEvent(event => { events.push(JSON.stringify(event)); if (event.type === "session.error") done(); });
  await session.send("prompt", "task");
  await terminal;
  await session.disconnect();
  assert.equal(events.filter(event => event.includes("session.error")).length, 1);
  assert.equal(events.some(event => event.includes("session.idle") || event.includes(secret)), false);
  assert.match(events[0], /"taskId":"task"/);
  await assert.rejects(draftClaudeMeetingPlan("/fixture", "fixture", secret, "plan", true, factory), /could not complete the plan/);
  await assert.rejects(draftClaudeTaskReview("/fixture", "fixture", secret, "review", true, factory), /could not complete the review/);
});

test("Claude reports an untagged process crash after a successful turn", async () => {
  const secret = "synthetic-secret";
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "fixture" } as SDKMessage;
      for await (const _ of args.prompt) {
        yield { type: "result", subtype: "success", is_error: false, result: "", usage: {} } as SDKMessage;
        throw new Error(`Synthetic process failure ${secret}`);
      }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: secret, apiKey: true,
    sandbox: { enabled: true }, sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }),
    permission: async () => ({ kind: "approve" }) }, factory);
  const events: AgentRuntimeEvent[] = [];
  let done!: () => void;
  const failed = new Promise<void>(resolve => { done = resolve; });
  session.onEvent(event => { events.push(event); if (event.type === "session.error") done(); });
  await session.send("prompt", "task");
  await failed;
  assert.deepEqual(events.map(event => [event.type, event.taskId]), [["session.idle", "task"], ["session.error", undefined]]);
  assert.doesNotMatch(JSON.stringify(events), /synthetic-secret/);
  await assert.rejects(session.send("another prompt"), /not running/);
  await session.disconnect();
});

test("Claude planning and review close and reject promptly when cancelled", async () => {
  for (const kind of ["plan", "review"] as const) {
    let closed = 0;
    const controller = new AbortController();
    const factory = (() => ({
      close: () => { closed++; },
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        await new Promise<void>(() => {});
      }
    })) as unknown as typeof query;
    const pending = kind === "plan"
      ? draftClaudeMeetingPlan("/fixture", "fixture", "synthetic", "plan", true, factory, controller)
      : draftClaudeTaskReview("/fixture", "fixture", "synthetic", "review", true, factory, controller);
    controller.abort();
    await assert.rejects(pending, /disconnected/);
    assert.ok(closed >= 1);
  }
});

test("Claude SDK initialization closes its query promptly on disconnect", async () => {
  const controller = new AbortController();
  let closed = 0;
  const factory = (() => ({
    initializationResult: () => new Promise<never>(() => {}),
    close: () => { closed++; }, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      await new Promise<void>(() => {});
    }
  })) as unknown as typeof query;
  const pending = ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: "synthetic", apiKey: true,
    abortController: controller, sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }),
    permission: async () => ({ kind: "approve" }) }, factory);
  controller.abort();
  await assert.rejects(pending, /disconnected/);
  assert.ok(closed >= 1);
});

test("disconnect cancels in-flight Claude startup and closes a late session", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-start-cancel-")));
  const credentials = join(root, "credentials");
  const workspace = join(root, "workspace");
  let release!: () => void;
  let started!: () => void;
  let closed = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const waiting = new Promise<void>(resolve => { started = resolve; });
  class FixtureAdapter extends SdkAdapter {
    protected override async startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      assert.equal(options.apiKey, true);
      assert.equal(options.token, "synthetic-key");
      started();
      await gate;
      return { sessionId: "late", send: async () => {}, abort: async () => {}, setWorkingDirectory: async () => {},
        getUsage: async () => ({ tokens: 0, calls: 0, filesChanged: 0, startedAt: "" }),
        onEvent: () => () => {}, disconnect: async () => { closed++; } };
    }
  }
  try {
    await mkdir(credentials);
    await mkdir(workspace);
    const adapter = new FixtureAdapter(root, new WebSearch({}), () => "synthetic-key", undefined, undefined, credentials,
      () => true, async () => [{ id: "fixture", name: "Fixture" }]);
    const profile = validateProfile({ id: "fixture", kind: "anthropic", model: "fixture",
      engine: "claude-code", connectionId: "account" });
    const pending = adapter.create(workspace, async () => ({ kind: "approve" }), undefined, undefined, undefined, undefined, profile);
    await waiting;
    adapter.cancelClaudeOperations("account");
    await assert.rejects(pending, /disconnected/);
    release();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(closed, 1);
  } finally { release(); await rm(root, { recursive: true, force: true }); }
});

test("disconnect cancels planning and review while account validation is in flight", async () => {
  for (const kind of ["plan", "review"] as const) {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const adapter = new SdkAdapter("/fixture", new WebSearch({}), () => "synthetic", undefined, undefined, undefined,
      () => true, async () => { started(); await gate; return [{ id: "fixture", name: "Fixture" }]; });
    const profile = validateProfile({ id: "fixture", kind: "anthropic", model: "fixture",
      engine: "claude-code", connectionId: "account" });
    const pending = kind === "plan" ? adapter.draftMeetingPlan(profile, "plan") : adapter.reviewTaskDiff(profile, "review");
    await waiting;
    adapter.cancelClaudeOperations("different-account");
    adapter.cancelClaudeOperations("account");
    await assert.rejects(pending, /disconnected/);
    release();
    await new Promise(resolve => setImmediate(resolve));
  }
});

test("Claude API readiness, create and resume revalidate account and model", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-readiness-")));
  try {
  const profile = validateProfile({ id: "fixture", kind: "anthropic", model: "model-a",
    engine: "claude-code", connectionId: "account" });
  let state: "revoked" | "empty" | "missing" | "ready" = "revoked";
  const adapter = new SdkAdapter(root, new WebSearch({}), () => "synthetic-key", undefined, undefined,
    undefined, () => true, async () => {
      if (state === "revoked") throw new Error("Anthropic rejected this API key");
      return state === "empty" ? [] : [{ id: state === "ready" ? "model-a" : "model-b", name: "Model" }];
    });
  const permission = async () => ({ kind: "approve" as const });
  for (const value of ["revoked", "empty", "missing"] as const) {
    state = value;
    const expected = value === "revoked" ? /rejected/ : /no longer available/;
    await assert.rejects(adapter.probe(profile), expected);
    await assert.rejects(adapter.create(root, permission, undefined, undefined, undefined, undefined, profile), expected);
    await assert.rejects(adapter.resume("session", root, permission, undefined, undefined, undefined, profile), expected);
  }
  state = "ready";
  await adapter.probe(profile);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Claude MCP tools accept ordered manager plans longer than three tasks", async () => {
  const proposal = { rationale: "Split research from implementation.", tasks: [
    { brief: "Review the API", repositoryAccess: "read" as const },
    { brief: "Implement the client", repositoryAccess: "edit" as const },
    { brief: "Review the implementation", repositoryAccess: "read" as const, dependsOn: [2] },
    { brief: "Write a release summary", repositoryAccess: "read" as const, dependsOn: [3] },
  ] };
  const received: unknown[] = [];
  let searchCalls = 0;
  const search = new WebSearch({ provider: "brave", key: "fixture" }, async () => {
    searchCalls++;
    return Response.json({ web: { results: [] } });
  }, () => 10_000);
  let meeting = false;
  const server = createHappyMachinesMcpServer({ search, isMeetingTurn: () => meeting,
    proposeTeamWork: async value => { received.push(value); return "Saved and queued two follow-up tasks."; } });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "happymachines-test", version: "1.0.0" });
  try {
    await server.instance.connect(serverTransport);
    await client.connect(clientTransport);
    const tools = await client.listTools();
    const delegation = tools.tools.find(item => item.name === "propose_team_work");
    assert.ok(delegation, "Claude sessions with team access must expose the manager delegation tool.");
    assert.match(delegation.description ?? "", /queues eligible tasks automatically/i);
    assert.match(delegation.description ?? "", /does not need routine user approval/i);
    const result = await client.callTool({ name: "propose_team_work", arguments: proposal });
    assert.equal(result.isError, undefined);
    assert.deepEqual(received, [proposal]);
    assert.deepEqual(result.content, [{ type: "text", text: "Saved and queued two follow-up tasks." }]);
    const searchResult = await client.callTool({ name: "search_web", arguments: { query: "release notes" } });
    assert.equal(searchResult.isError, undefined);
    assert.equal(searchCalls, 1);
    const deniedResearch = await client.callTool({ name: "research_attached_repository",
      arguments: { repository: "Fixture/fixture", action: "read", path: "README.md" } });
    assert.equal(deniedResearch.isError, true, "registered research still checks repository grants");
    meeting = true;
    const denied = await client.callTool({ name: "propose_team_work", arguments: proposal });
    assert.equal(denied.isError, true);
    assert.equal(received.length, 1, "Meeting turns cannot trigger ordinary team delegation.");
    assert.equal((await client.callTool({ name: "search_web", arguments: { query: "second" } })).isError, true);
    assert.equal(searchCalls, 1);
  } finally {
    await client.close();
    await server.instance.close();
  }
});

test("SdkAdapter routes Claude create and resume through scratch sandbox settings", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-adapter-")));
  const credentials = join(root, "credentials");
  const secret = join(credentials, "connections.json");
  const seen: { cwd: string; resume?: string; sandbox: unknown; token: string; apiKey?: string; scrub?: string }[] = [];
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => {
    seen.push({ cwd: args.options.cwd, resume: args.options.resume, sandbox: args.options.sandbox,
      token: args.options.env.CLAUDE_CODE_OAUTH_TOKEN, apiKey: args.options.env.ANTHROPIC_API_KEY,
      scrub: args.options.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB });
    return {
      initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
        for await (const _message of args.prompt) { /* Wait for the session input to close. */ }
      }
    };
  }) as unknown as typeof query;
  class FixtureAdapter extends SdkAdapter {
    protected override startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      return ClaudeCodeSession.start(options, factory);
    }
  }
  try {
    await mkdir(credentials);
    await writeFile(secret, "synthetic");
    const adapter = new FixtureAdapter(root, new WebSearch({}), () => "synthetic-token", undefined, undefined, credentials);
    const scratch = await adapter.prepareWorkspace(root, "fixture");
    assert.equal(scratch, await realpath(scratch));
    const profile = validateProfile({ id: "fixture", kind: "anthropic", model: "fixture",
      engine: "claude-code", connectionId: "fixture-account" });
    const permission = async () => ({ kind: "approve" as const });
    const created = await adapter.create(scratch, permission, undefined, undefined, undefined, undefined, profile);
    await created.send("synthetic message");
    await created.disconnect();
    const resumed = await adapter.resume("saved-session", scratch, permission, undefined, undefined, undefined, profile);
    await resumed.disconnect();
    assert.equal(seen.length, 2);
    assert.equal(seen[0].cwd, scratch);
    assert.equal(seen[1].resume, "saved-session");
    assert.equal(seen[0].token, "synthetic-token");
    for (const launch of seen) assert.deepEqual(launch.sandbox, (await claudeSandboxSettings(scratch, credentials)).sandbox);
    assert.equal(await readFile(secret, "utf8"), "synthetic");
    const apiAdapter = new FixtureAdapter(root, new WebSearch({}), () => "synthetic-api-key", undefined, undefined, credentials,
      () => true, async () => [{ id: "fixture", name: "Fixture" }]);
    const apiSession = await apiAdapter.create(scratch, permission, undefined, undefined, undefined, undefined, profile);
    await apiSession.disconnect();
    assert.equal(seen[2].apiKey, "synthetic-api-key");
    assert.equal(seen[2].token, undefined);
    assert.equal(seen[2].scrub, "1");
    const missing = new FixtureAdapter(root, new WebSearch({}), () => "synthetic-token");
    await assert.rejects(missing.create(scratch, permission, undefined, undefined, undefined, undefined, profile), /credential directory is required/);
    assert.equal(seen.length, 3);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Claude relaunch retains computed credential policy across directory changes and rejects invalid changes before interrupt", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-lifecycle-")));
  const scratch = join(root, "scratch");
  const next = join(root, "next");
  const credentials = join(root, "credentials");
  const repo = join(root, "repo");
  const worktree = join(root, "worktree");
  try {
    await Promise.all([mkdir(scratch), mkdir(next), mkdir(credentials), mkdir(repo)]);
    const git = (...args: string[]) => execFileSync("git", args, { stdio: "pipe" });
    git("init", "-q", repo);
    git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
      "commit", "-q", "--allow-empty", "-m", "fixture");
    git("-C", repo, "worktree", "add", "-qb", "fixture-branch", worktree);
    const grant = { path: repo, name: "fixture", scope: "edit" as const,
      worktree: { path: worktree, branch: "fixture-branch" } };
    const launches: { cwd: string; sandbox: unknown; interrupts: number }[] = [];
    let failNextLaunch = false;
    const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => {
      const launch = { cwd: args.options.cwd as string, sandbox: args.options.sandbox, interrupts: 0 };
      launches.push(launch);
      const fail = failNextLaunch;
      failNextLaunch = false;
      return {
        initializationResult: async () => { if (fail) throw new Error("Synthetic launch failure"); return {}; }, close: () => {},
        interrupt: async () => { launch.interrupts++; },
        async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
          yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
          for await (const _message of args.prompt) { /* Wait for the session input to close. */ }
        }
      };
    }) as unknown as typeof query;
    const policy = (cwd: string, repository?: RepositoryGrant) => claudeSandboxSettings(cwd, credentials, repository);
    const session = await ClaudeCodeSession.start({ cwd: scratch, model: "fixture", token: "synthetic",
      permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: (await policy(scratch)).sandbox, sandboxForDirectory: policy }, factory);
    try {
      await session.setWorkingDirectory(next);
      assert.equal(launches.length, 2);
      assert.equal(launches[1].cwd, next);
      assert.deepEqual(launches[1].sandbox, (await policy(next)).sandbox);
      await session.setWorkingDirectory(worktree, "edit", grant);
      assert.deepEqual(launches[2].sandbox, (await policy(worktree, grant)).sandbox);
      await session.setWorkingDirectory(scratch);
      assert.deepEqual(launches[3].sandbox, (await policy(scratch)).sandbox);
      await assert.rejects(session.setWorkingDirectory(root), /overlaps/);
      assert.equal(launches.length, 4);
      assert.equal(launches[3].interrupts, 0);
      failNextLaunch = true;
      await assert.rejects(session.setWorkingDirectory(next), /Synthetic launch failure/);
      await assert.rejects(session.send("must not queue"), /not running/);
      const alias = join(root, "next-alias");
      await symlink(next, alias);
      await session.setWorkingDirectory(alias);
      assert.equal(launches.length, 6);
      assert.equal(launches[5].cwd, next);
      assert.deepEqual(launches[5].sandbox, (await policy(next)).sandbox);
      await session.setWorkingDirectory(alias);
      assert.equal(launches.length, 6);
      await rename(next, join(root, "moved-next"));
      await symlink(join(root, "moved-next"), next);
      await assert.rejects(session.send("must not queue"), /context changed/);
      await rm(next);
      await rename(join(root, "moved-next"), next);
      await rename(credentials, join(root, "moved-credentials"));
      await symlink(join(root, "moved-credentials"), credentials);
      await assert.rejects(session.send("must not queue"), /symlink/);
    } finally { await session.disconnect(); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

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
          yield { type: "result", subtype: "success", is_error: false, usage: { input_tokens: 2, output_tokens: 3 } } as SDKMessage;
        }
      }
    };
  }) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", token: "oauth-token",
    sandbox: { enabled: true, filesystem: { denyRead: ["/private-fixture"] } },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true, filesystem: { denyRead: ["/private-fixture"] } } }),
    permission: async (request, invocation) => {
      requests.push(request);
      invocations.push(invocation);
      return request.kind === "shell" ? { kind: "approve" } : { kind: "reject", feedback: "Outside standing grant." };
    } }, factory);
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
  assert.deepEqual(requests[0], { kind: "shell", fullCommandText: "pwd", path: "/workspace",
    toolCallId: "tool-1", toolName: "Bash", args: { command: "pwd" } });
  assert.deepEqual(invocations[0], { sessionId: "claude-session" });
  for (const name of ["research_attached_repository", "request_repository_access", "propose_team_work", "search_web"]) {
    assert.deepEqual(await optionsSeen[0].canUseTool(`mcp__happymachines__${name}`, {}, { toolUseID: `mcp-${name}` }),
      { behavior: "allow" });
  }
  assert.equal(requests.length, 1, "registered MCP tools dispatch to their own handlers, not room permission");
  assert.deepEqual(await optionsSeen[0].canUseTool("UnknownTool", {}, { toolUseID: "unknown" }),
    { behavior: "deny", message: "Outside standing grant." });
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
  assert.deepEqual(optionsSeen[1].sandbox, optionsSeen[0].sandbox);
  assert.equal(launches[0].interruptCount(), 1);
  await session.disconnect();
});

test("Claude initialization failure closes its query and never returns a session", async () => {
  let closed = 0;
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => { throw new Error("Synthetic initialization failure"); },
    close: () => { closed++; },
    interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      for await (const _message of args.prompt) { /* Wait for cleanup to close the input. */ }
    }
  })) as unknown as typeof query;
  await assert.rejects(ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: "synthetic",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory), /Synthetic initialization failure/);
  assert.equal(closed, 1);
});

test("Claude rejects a send if the session closes while its sandbox context is checked", async () => {
  let release!: () => void;
  let started!: () => void;
  const checking = new Promise<void>(resolve => { started = resolve; });
  const wait = new Promise<void>(resolve => { release = resolve; });
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
      for await (const _message of args.prompt) { /* Wait for cleanup to close the input. */ }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: "synthetic",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => { started(); await wait; return { cwd, sandbox: { enabled: true } }; } }, factory);
  const sending = session.send("not queued");
  await checking;
  await session.disconnect();
  release();
  await assert.rejects(sending, /session changed/);
});

test("Claude disconnect prevents directory transition from launching another query", async () => {
  for (const stage of ["sandbox", "interrupt"] as const) {
    let release!: () => void;
    let started!: () => void;
    let launches = 0;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const checking = new Promise<void>(resolve => { started = resolve; });
    const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => {
      launches++;
      return {
        initializationResult: async () => ({}), close: () => {},
        interrupt: async () => { if (stage === "interrupt") { started(); await wait; } },
        async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
          yield { type: "system", subtype: "init", session_id: "fixture" } as SDKMessage;
          for await (const _ of args.prompt) { /* Wait for disconnect. */ }
        }
      };
    }) as unknown as typeof query;
    const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", token: "synthetic",
      permission: async () => ({ kind: "approve" }), sandbox: { enabled: true },
      sandboxForDirectory: async cwd => {
        if (stage === "sandbox") { started(); await wait; }
        return { cwd, sandbox: { enabled: true } };
      } }, factory);
    const moving = session.setWorkingDirectory("/other");
    await checking;
    await session.disconnect();
    release();
    await assert.rejects(moving, /disconnected/);
    await assert.rejects(session.setWorkingDirectory("/other"), /disconnected/);
    assert.equal(launches, 1, stage);
  }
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
    sandbox: { enabled: true }, sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }),
    isMeetingTurn: () => true, permission: async () => { approvals++; return { kind: "approve" }; } }, factory);
  assert.deepEqual(await queryOptions!.canUseTool("Bash", { command: "pwd" }, { toolUseID: "tool-2" }), {
    behavior: "deny", message: "Meeting handoffs cannot use tools."
  });
  assert.equal(approvals, 0);
  await session.disconnect();
});

test("Claude sandbox config retains credential denies for scratch, repository and worktree contexts", async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-sandbox-")));
    const credentialDirectory = join(root, "provider-credentials");
    const scratch = join(root, "scratch");
    const repo = join(root, "repo");
    const worktree = join(root, "worktree");
    const git = (...args: string[]) => execFileSync("git", args, { stdio: "pipe" });
    try {
      await Promise.all([mkdir(credentialDirectory), mkdir(scratch), mkdir(repo)]);
      await writeFile(join(credentialDirectory, "connections.json"), "synthetic");
      git("init", "-q", repo);
      git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
        "commit", "-q", "--allow-empty", "-m", "fixture");
      git("-C", repo, "worktree", "add", "-qb", "fixture-branch", worktree);
      const scratchSettings = await claudeSandboxSettings(scratch, credentialDirectory);
      assert.deepEqual(scratchSettings.sandbox.filesystem, { denyRead: [credentialDirectory], denyWrite: [credentialDirectory] });
      assert.equal(scratchSettings.sandbox.failIfUnavailable, true);
      assert.equal(scratchSettings.sandbox.allowUnsandboxedCommands, false);
      const read = await claudeSandboxSettings(repo, credentialDirectory, { path: repo, name: "fixture" });
      assert.deepEqual(read.sandbox.filesystem, { denyRead: [credentialDirectory], denyWrite: [repo, credentialDirectory] });
      const edit = await claudeSandboxSettings(worktree, credentialDirectory,
        { path: repo, name: "fixture", scope: "edit", worktree: { path: worktree, branch: "fixture-branch" } });
      assert.deepEqual(edit.sandbox.filesystem, { denyRead: [credentialDirectory], denyWrite: [repo, credentialDirectory],
        allowWrite: [worktree, await realpath(join(repo, ".git"))] });
      const sibling = `${credentialDirectory}-other`;
      await mkdir(sibling);
      await claudeSandboxSettings(sibling, credentialDirectory);
      const gitCredentials = join(repo, ".git", "credentials");
      await mkdir(gitCredentials);
      await assert.rejects(claudeSandboxSettings(worktree, gitCredentials,
        { path: repo, name: "fixture", scope: "edit", worktree: { path: worktree, branch: "fixture-branch" } }), /overlaps/);
      await assert.rejects(claudeSandboxSettings(root, credentialDirectory), /overlaps/);
      await assert.rejects(claudeSandboxSettings(credentialDirectory, credentialDirectory), /overlaps/);
      const alias = join(root, "credential-alias");
      await symlink(credentialDirectory, alias);
      await assert.rejects(claudeSandboxSettings(scratch, alias), /symlink/);
      await rename(credentialDirectory, join(root, "moved"));
      await symlink(join(root, "moved"), credentialDirectory);
      await assert.rejects(claudeSandboxSettings(scratch, credentialDirectory), /symlink/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
});
