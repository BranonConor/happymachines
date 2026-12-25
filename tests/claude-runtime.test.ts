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
import type { AgentPermissionRequest } from "../server/types.js";
import { SdkAdapter } from "../server/sdk.js";
import { validateProfile } from "../server/providers.js";
import { CLAUDE_NATIVE_CONNECTION_ID, ClaudeCodeIdentity } from "../server/claude-identity.js";
import { ConnectionStore } from "../server/connections.js";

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
  const seen: { cwd: string; resume?: string; sandbox: unknown; executable: string; env: Record<string, string> }[] = [];
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => {
    seen.push({ cwd: args.options.cwd, resume: args.options.resume, sandbox: args.options.sandbox,
      executable: args.options.pathToClaudeCodeExecutable, env: args.options.env });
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
    const identity = { requireExecutable: async () => "/synthetic/claude", models: async () => [{ id: "default", name: "Default" }],
      beginOperation: () => ({ signal: new AbortController().signal, release: () => {} }) };
    const adapter = new FixtureAdapter(root, new WebSearch({}), identity, undefined, undefined, credentials);
    const scratch = await adapter.prepareWorkspace(root, "fixture");
    assert.equal(scratch, await realpath(scratch));
    const profile = validateProfile({ id: "fixture", kind: "anthropic", model: "fixture",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    const permission = async () => ({ kind: "approve" as const });
    const created = await adapter.create(scratch, permission, undefined, undefined, undefined, undefined, profile);
    await created.send("synthetic message");
    await created.disconnect();
    const resumed = await adapter.resume("saved-session", scratch, permission, undefined, undefined, undefined, profile);
    await resumed.disconnect();
    assert.equal(seen.length, 2);
    const historicalProfile = validateProfile({ id: "historical", kind: "anthropic", model: "fixture",
      engine: "claude-code", connectionId: "fixture-account" });
    await assert.rejects(adapter.create(scratch, permission, undefined, undefined, undefined, undefined, historicalProfile),
      /single native Claude Code identity/);
    await assert.rejects(adapter.resume("historical-session", scratch, permission, undefined, undefined, undefined, historicalProfile),
      /single native Claude Code identity/);
    assert.equal(seen.length, 2, "historical IDs must not bind to today's native CLI identity");
    assert.equal(seen[0].cwd, scratch);
    assert.equal(seen[1].resume, "saved-session");
    assert.equal(seen[0].executable, "/synthetic/claude");
    assert.equal("CLAUDE_CODE_OAUTH_TOKEN" in seen[0].env, false);
    for (const launch of seen) assert.deepEqual(launch.sandbox, (await claudeSandboxSettings(scratch, credentials)).sandbox);
    assert.equal(await readFile(secret, "utf8"), "synthetic");
    const missing = new FixtureAdapter(root, new WebSearch({}), identity);
    await assert.rejects(missing.create(scratch, permission, undefined, undefined, undefined, undefined, profile), /credential directory is required/);
    assert.equal(seen.length, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("native adapter retains operation tracking until the SDK pump actually settles", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-shutdown-tracking-")));
  const credentials = join(root, "credentials");
  const scratch = join(root, "scratch");
  const operations = new Set<AbortController>();
  let releaseStream!: () => void;
  const blockedStream = new Promise<void>(resolve => { releaseStream = resolve; });
  const factory = (() => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "held-shutdown-session" } as SDKMessage;
      await blockedStream;
    }
  })) as unknown as typeof query;
  class FixtureAdapter extends SdkAdapter {
    protected override startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      return ClaudeCodeSession.start(options, factory);
    }
  }
  try {
    await Promise.all([mkdir(credentials), mkdir(scratch)]);
    const identity = {
      requireExecutable: async () => "/synthetic/claude",
      models: async () => [{ id: "default", name: "Default" }],
      beginOperation: () => {
        const controller = new AbortController();
        operations.add(controller);
        return { signal: controller.signal, release: () => { operations.delete(controller); } };
      }
    };
    const adapter = new FixtureAdapter(root, new WebSearch({}), identity, undefined, undefined, credentials);
    const profile = validateProfile({ id: "claude-native", kind: "anthropic", model: "default",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    const session = await adapter.create(scratch, async () => ({ kind: "reject", feedback: "Fixture denial" }),
      undefined, undefined, undefined, undefined, profile);
    try {
      await assert.rejects(session.disconnect(), /shutdown could not be confirmed/);
      assert.equal(operations.size, 1, "failed shutdown must retain native identity tracking");
    } finally { releaseStream(); }
    await session.disconnect();
    assert.equal(operations.size, 0, "tracking is released after the provider pump settles");
  } finally { releaseStream(); await rm(root, { recursive: true, force: true }); }
});

test("native adapter releases identity tracking when SDK query construction throws synchronously", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-query-construction-")));
  const credentials = join(root, "credentials");
  const scratch = join(root, "scratch");
  const operations = new Set<AbortController>();
  const factory = (() => { throw new Error("Synthetic query construction failure"); }) as unknown as typeof query;
  class FixtureAdapter extends SdkAdapter {
    protected override startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      return ClaudeCodeSession.start(options, factory);
    }
  }
  try {
    await Promise.all([mkdir(credentials), mkdir(scratch)]);
    const identity = {
      requireExecutable: async () => "/synthetic/claude",
      models: async () => [{ id: "default", name: "Default" }],
      beginOperation: () => {
        const controller = new AbortController();
        operations.add(controller);
        return { signal: controller.signal, release: () => { operations.delete(controller); } };
      }
    };
    const adapter = new FixtureAdapter(root, new WebSearch({}), identity, undefined, undefined, credentials);
    const profile = validateProfile({ id: "claude-native", kind: "anthropic", model: "default",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    await assert.rejects(adapter.create(scratch, async () => ({ kind: "reject", feedback: "Fixture denial" }),
      undefined, undefined, undefined, undefined, profile), /Synthetic query construction failure/);
    assert.equal(operations.size, 0, "a construction failure before a pump exists must release identity tracking");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("disabled native identity permits shutdown retry after the SDK stream later settles", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-shutdown-retry-")));
  const credentials = join(root, "credentials");
  const scratch = join(root, "scratch");
  const store = new ConnectionStore(join(root, "connections.json"));
  const active = new Set<{ signal: AbortSignal; release(): void }>();
  let releaseStream!: () => void;
  const blockedStream = new Promise<void>(resolve => { releaseStream = resolve; });
  const factory = (() => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "retry-shutdown-session" } as SDKMessage;
      await blockedStream;
    }
  })) as unknown as typeof query;
  class FixtureAdapter extends SdkAdapter {
    protected override startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      return ClaudeCodeSession.start(options, factory);
    }
  }
  try {
    await Promise.all([mkdir(credentials), mkdir(scratch), store.init()]);
    await store.setClaudeNativeEnabled(true);
    const nativeIdentity = new ClaudeCodeIdentity(store, {
      platform: "linux", resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => ({ code: 0, stdout: '{"loggedIn":true}' })
    });
    const identity = {
      requireExecutable: nativeIdentity.requireExecutable.bind(nativeIdentity),
      models: nativeIdentity.models.bind(nativeIdentity),
      beginOperation: () => {
        const operation = nativeIdentity.beginOperation();
        active.add(operation);
        return { signal: operation.signal, release: () => { operation.release(); active.delete(operation); } };
      }
    };
    const adapter = new FixtureAdapter(root, new WebSearch({}), identity, undefined, undefined, credentials);
    const profile = validateProfile({ id: "claude-native", kind: "anthropic", model: "default",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    const session = await adapter.create(scratch, async () => ({ kind: "reject", feedback: "Fixture denial" }),
      undefined, undefined, undefined, undefined, profile);
    await store.beginDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    try {
      await nativeIdentity.disconnect();
      await assert.rejects(session.disconnect(), /shutdown could not be confirmed/);
      assert.equal(store.isClaudeNativeEnabled(), false);
      assert.equal(active.size, 1, "an unsettled SDK stream remains tracked");
    } finally { await store.endDisconnect(CLAUDE_NATIVE_CONNECTION_ID); }
    releaseStream();
    await session.disconnect();
    assert.equal(active.size, 0);
    await store.beginDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    try {
      await nativeIdentity.disconnect();
      await session.disconnect();
    } finally { await store.endDisconnect(CLAUDE_NATIVE_CONNECTION_ID); }
    assert.equal(store.isClaudeNativeEnabled(), false, "retry must never re-enable the native identity");
    assert.throws(() => nativeIdentity.beginOperation(), /disconnected or is not connected/);
  } finally { releaseStream(); await rm(root, { recursive: true, force: true }); }
});

test("native identity disconnect aborts a pending Claude SDK initialization", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-start-cancel-")));
  const credentials = join(root, "credentials");
  const scratch = join(root, "scratch");
  const operations = new Set<AbortController>();
  let initializationStarted!: () => void;
  const started = new Promise<void>(resolve => { initializationStarted = resolve; });
  let closed = 0;
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage>; options: Record<string, any> }) => ({
    initializationResult: () => new Promise((_resolve, reject) => {
      initializationStarted();
      args.options.abortController.signal.addEventListener("abort", () => reject(new Error("Synthetic SDK abort")), { once: true });
    }),
    close: () => { closed++; },
    interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      for await (const _message of args.prompt) { /* Startup remains pending until cancellation closes input. */ }
    }
  })) as unknown as typeof query;
  const identity = {
    requireExecutable: async () => "/synthetic/claude",
    models: async () => [{ id: "default", name: "Default" }],
    beginOperation: () => {
      const controller = new AbortController();
      operations.add(controller);
      return { signal: controller.signal, release: () => { operations.delete(controller); } };
    }
  };
  class FixtureAdapter extends SdkAdapter {
    protected override startClaudeSession(options: Parameters<typeof ClaudeCodeSession.start>[0]) {
      return ClaudeCodeSession.start(options, factory);
    }
  }
  try {
    await Promise.all([mkdir(credentials), mkdir(scratch)]);
    const adapter = new FixtureAdapter(root, new WebSearch({}), identity, undefined, undefined, credentials);
    const profile = validateProfile({ id: "claude-native", kind: "anthropic", model: "default",
      engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID });
    const starting = adapter.create(scratch, async () => ({ kind: "reject", feedback: "Fixture denial" }),
      undefined, undefined, undefined, undefined, profile);
    await started;
    for (const operation of operations) operation.abort();
    await assert.rejects(starting, /disconnected during initialization|Synthetic SDK abort/);
    assert.equal(operations.size, 0);
    assert.ok(closed >= 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Claude startup aborts while waiting for session init and bounds non-cooperative pump cleanup", {
  timeout: 3_000
}, async () => {
  let releaseStream!: () => void;
  let initializationCalled!: () => void;
  const initializationStarted = new Promise<void>(resolve => { initializationCalled = resolve; });
  const blockedStream = new Promise<void>(resolve => { releaseStream = resolve; });
  const factory = (() => ({
    initializationResult: async () => { initializationCalled(); return {}; },
    close: () => {},
    interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      await blockedStream;
      yield { type: "system", subtype: "init", session_id: "late-session-init" } as SDKMessage;
    }
  })) as unknown as typeof query;
  const controller = new AbortController();
  const startedAt = Date.now();
  try {
    const starting = ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
      permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
      signal: controller.signal,
      sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
    await initializationStarted;
    controller.abort();
    await assert.rejects(starting, /startup failed and query shutdown could not be confirmed/);
    assert.ok(Date.now() - startedAt < 2_000, "startup cancellation must not await the held pump or the 30-second init timeout");
  } finally { releaseStream(); }
});

test("Claude disconnect waits for a cooperative SDK pump to finish", async () => {
  let releaseStream!: () => void;
  let pumpSettled = false;
  const blockedStream = new Promise<void>(resolve => { releaseStream = resolve; });
  const factory = (() => ({
    initializationResult: async () => ({}),
    close: () => { releaseStream(); },
    interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      try {
        yield { type: "system", subtype: "init", session_id: "cooperative-session" } as SDKMessage;
        await blockedStream;
      } finally { pumpSettled = true; }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
  await session.disconnect();
  assert.equal(pumpSettled, true);
});

test("Claude disconnect rejects when a non-cooperative SDK pump cannot be confirmed stopped", async () => {
  let releaseStream!: () => void;
  const blockedStream = new Promise<void>(resolve => { releaseStream = resolve; });
  const factory = (() => ({
    initializationResult: async () => ({}),
    close: () => {},
    interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "uncooperative-session" } as SDKMessage;
      await blockedStream;
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
  try {
    await assert.rejects(session.disconnect(), /shutdown could not be confirmed/);
  } finally { releaseStream(); }
  await session.disconnect();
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
    const session = await ClaudeCodeSession.start({ cwd: scratch, model: "fixture", executable: "/synthetic/claude",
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
          yield { type: "result", subtype: "success", is_error: false, result: "Claude reply",
            usage: { input_tokens: 2, output_tokens: 3 } } as SDKMessage;
        }
      }
    };
  }) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", executable: "/synthetic/claude",
    sandbox: { enabled: true, filesystem: { denyRead: ["/private-fixture"] } },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true, filesystem: { denyRead: ["/private-fixture"] } } }),
    permission: async (request, invocation) => {
      requests.push(request);
      invocations.push(invocation);
      return request.kind === "shell" ? { kind: "approve" } : { kind: "reject", feedback: "Outside standing grant." };
    } }, factory);
  assert.equal(optionsSeen[0].pathToClaudeCodeExecutable, "/synthetic/claude");
  assert.equal(typeof optionsSeen[0].spawnClaudeCodeProcess, "function");
  assert.equal(optionsSeen[0].env.CLAUDE_CODE_OAUTH_TOKEN, undefined);
  assert.equal(optionsSeen[0].env.ANTHROPIC_API_KEY, undefined);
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

test("Claude error results fail the task and cannot be followed by a late idle", async () => {
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
      for await (const _message of args.prompt) {
        yield { type: "result", subtype: "error_during_execution", is_error: true,
          errors: ["Synthetic provider failure"], usage: { input_tokens: 0, output_tokens: 0 } } as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, result: "late success",
          usage: { input_tokens: 1, output_tokens: 1 } } as SDKMessage;
      }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
  const events: string[] = [];
  let resolveTerminal!: () => void;
  const terminal = new Promise<void>(resolve => { resolveTerminal = resolve; });
  session.onEvent(event => {
    events.push(event.type === "session.error" ? `error:${event.data.message}` : event.type);
    if (event.type === "session.error" || event.type === "session.idle") resolveTerminal();
  });
  await session.send("fail synthetic turn", "task-failure");
  await terminal;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ["error:Synthetic provider failure"]);
  await session.disconnect();
});

test("Claude success-shaped error results are failures and cannot be followed by idle", async () => {
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
      for await (const _message of args.prompt) {
        yield { type: "result", subtype: "success", is_error: true, result: "Synthetic rejected result",
          usage: { input_tokens: 0, output_tokens: 0 } } as SDKMessage;
        yield { type: "result", subtype: "success", is_error: false, result: "late success",
          usage: { input_tokens: 1, output_tokens: 1 } } as SDKMessage;
      }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
  let terminalEvent: string | undefined;
  let resolveTerminal!: () => void;
  const terminal = new Promise<void>(resolve => { resolveTerminal = resolve; });
  session.onEvent(event => {
    if (event.type === "session.error") terminalEvent = `error:${event.data.message}`;
    if (event.type === "session.error" || event.type === "session.idle") resolveTerminal();
  });
  await session.send("fail synthetic turn");
  await terminal;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(terminalEvent, "error:Synthetic rejected result");
  await session.disconnect();
});

test("unexpected Claude SDK stream termination emits a session error", async () => {
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => ({
    initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
      for await (const _message of args.prompt) {
        yield { type: "result", subtype: "success", is_error: false, result: "finished",
          usage: { input_tokens: 0, output_tokens: 0 } } as SDKMessage;
        return;
      }
    }
  })) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "default", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => ({ cwd, sandbox: { enabled: true } }) }, factory);
  let message = "";
  let resolveError!: () => void;
  const failed = new Promise<void>(resolve => { resolveError = resolve; });
  const events: string[] = [];
  session.onEvent(event => {
    events.push(event.type === "session.error" ? `error:${event.data.message}` : event.type);
    if (event.type === "session.error") { message = event.data.message ?? ""; resolveError(); }
  });
  await session.send("terminate synthetic stream");
  await failed;
  assert.equal(message, "Claude Code session ended unexpectedly.");
  assert.deepEqual(events, ["session.idle", "error:Claude Code session ended unexpectedly."]);
  await assert.rejects(session.send("session must stay stopped"), /not running/);
  await session.disconnect();
});

test("Claude planning and review reject failed turns even after partial assistant JSON", async () => {
  const factory = ((args: { prompt: string }) => ({
    close: () => {},
    async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
      yield { type: "assistant", message: { content: [{ type: "text",
        text: args.prompt.includes("draft") ? '{"tasks":[{"agentId":"a","task":"partial","criteria":["partial"],"dependsOn":[]}]}' :
          '{"outcome":"ready","summary":"partial","criteria":[{"status":"met","note":"partial"}],"findings":[]}' }] } } as SDKMessage;
      yield { type: "result", subtype: "error_max_turns", is_error: true, errors: ["Synthetic turn limit"],
        usage: { input_tokens: 1, output_tokens: 1 } } as SDKMessage;
    }
  })) as unknown as typeof query;
  await assert.rejects(draftClaudeMeetingPlan("/fixture", "default", "/synthetic/claude", "draft tasks", factory),
    /Synthetic turn limit/);
  await assert.rejects(draftClaudeTaskReview("/fixture", "default", "/synthetic/claude", "review", factory),
    /Synthetic turn limit/);
});

test("Claude planning and review stop when the native identity is disconnected", async () => {
  for (const draft of ["plan", "review"] as const) {
    let started!: () => void;
    const entered = new Promise<void>(resolve => { started = resolve; });
    const factory = ((args: { options: Record<string, any> }) => ({
      close: () => {},
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        yield { type: "assistant", message: { content: [{ type: "text", text: '{"partial":true}' }] } } as SDKMessage;
        started();
        await new Promise<void>(resolve => args.options.abortController.signal.addEventListener("abort", resolve, { once: true }));
      }
    })) as unknown as typeof query;
    const controller = new AbortController();
    const operation = draft === "plan"
      ? draftClaudeMeetingPlan("/fixture", "default", "/synthetic/claude", "draft", factory, controller.signal)
      : draftClaudeTaskReview("/fixture", "default", "/synthetic/claude", "review", factory, controller.signal);
    await entered;
    controller.abort();
    await assert.rejects(operation, /cancelled/);
  }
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
  await assert.rejects(ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", executable: "/synthetic/claude",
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
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => { started(); await wait; return { cwd, sandbox: { enabled: true } }; } }, factory);
  const sending = session.send("not queued");
  await checking;
  await session.disconnect();
  release();
  await assert.rejects(sending, /session changed/);
});

test("Claude working-directory transition cannot relaunch after disconnect", async () => {
  let release!: () => void;
  let started!: () => void;
  const checking = new Promise<void>(resolve => { started = resolve; });
  const wait = new Promise<void>(resolve => { release = resolve; });
  let launches = 0;
  const factory = ((args: { prompt: AsyncIterable<SDKUserMessage> }) => {
    launches++;
    return {
      initializationResult: async () => ({}), close: () => {}, interrupt: async () => {},
      async *[Symbol.asyncIterator](): AsyncIterator<SDKMessage> {
        yield { type: "system", subtype: "init", session_id: "fixture-session" } as SDKMessage;
        for await (const _message of args.prompt) { /* Wait for disconnect to close input. */ }
      }
    };
  }) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/fixture", model: "fixture", executable: "/synthetic/claude",
    permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: { enabled: true },
    sandboxForDirectory: async cwd => { started(); await wait; return { cwd, sandbox: { enabled: true } }; } }, factory);
  const changing = session.setWorkingDirectory("/next");
  await checking;
  await session.disconnect();
  release();
  await assert.rejects(changing, /session is disconnected/);
  assert.equal(launches, 1);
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
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", executable: "/synthetic/claude",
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
