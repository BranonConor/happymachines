import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SDKMessage, SDKUserMessage, query } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ClaudeCodeSession, claudeSandboxSettings } from "../server/claude.js";
import { createHappyMachinesMcpServer } from "../server/claude-tools.js";
import { WebSearch } from "../server/web-search.js";
import type { RepositoryGrant } from "../server/repository.js";
import type { AgentPermissionRequest } from "../server/types.js";

test("Claude MCP tools accept ordered manager plans longer than three tasks", async () => {
  const proposal = { rationale: "Split research from implementation.", tasks: [
    { brief: "Review the API", repositoryAccess: "read" as const },
    { brief: "Implement the client", repositoryAccess: "edit" as const },
    { brief: "Review the implementation", repositoryAccess: "read" as const, dependsOn: [2] },
    { brief: "Write a release summary", repositoryAccess: "read" as const, dependsOn: [3] },
  ] };
  const received: unknown[] = [];
  let meeting = false;
  const server = createHappyMachinesMcpServer({ search: new WebSearch({}), isMeetingTurn: () => meeting,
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
    meeting = true;
    const denied = await client.callTool({ name: "propose_team_work", arguments: proposal });
    assert.equal(denied.isError, true);
    assert.equal(received.length, 1, "Meeting turns cannot trigger ordinary team delegation.");
  } finally {
    await client.close();
    await server.instance.close();
  }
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
      permission: async () => ({ kind: "reject", feedback: "Fixture denial" }), sandbox: await policy(scratch), sandboxForDirectory: policy }, factory);
    try {
      await session.setWorkingDirectory(next);
      assert.equal(launches.length, 2);
      assert.equal(launches[1].cwd, next);
      assert.deepEqual(launches[1].sandbox, await policy(next));
      await session.setWorkingDirectory(worktree, "edit", grant);
      assert.deepEqual(launches[2].sandbox, await policy(worktree, grant));
      await session.setWorkingDirectory(scratch);
      assert.deepEqual(launches[3].sandbox, await policy(scratch));
      await assert.rejects(session.setWorkingDirectory(root), /overlaps/);
      assert.equal(launches.length, 4);
      assert.equal(launches[3].interrupts, 0);
      failNextLaunch = true;
      await assert.rejects(session.setWorkingDirectory(next), /Synthetic launch failure/);
      await session.setWorkingDirectory(next);
      assert.equal(launches.length, 6);
      assert.deepEqual(launches[5].sandbox, await policy(next));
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
          yield { type: "result", usage: { input_tokens: 2, output_tokens: 3 } } as SDKMessage;
        }
      }
    };
  }) as unknown as typeof query;
  const session = await ClaudeCodeSession.start({ cwd: "/workspace", model: "claude-sonnet", token: "oauth-token",
    sandbox: { enabled: true, filesystem: { denyRead: ["/private-fixture"] } },
    sandboxForDirectory: async () => ({ enabled: true, filesystem: { denyRead: ["/private-fixture"] } }),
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
  assert.deepEqual(requests[0], { kind: "shell", fullCommandText: "pwd", path: "/workspace",
    toolCallId: "tool-1", toolName: "Bash", args: { command: "pwd" } });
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
  assert.deepEqual(optionsSeen[1].sandbox, optionsSeen[0].sandbox);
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
    sandbox: { enabled: true }, sandboxForDirectory: async () => ({ enabled: true }),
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
      assert.deepEqual(scratchSettings.filesystem, { denyRead: [credentialDirectory], denyWrite: [credentialDirectory] });
      assert.equal(scratchSettings.failIfUnavailable, true);
      assert.equal(scratchSettings.allowUnsandboxedCommands, false);
      const read = await claudeSandboxSettings(repo, credentialDirectory, { path: repo, name: "fixture" });
      assert.deepEqual(read.filesystem, { denyRead: [credentialDirectory], denyWrite: [repo, credentialDirectory] });
      const edit = await claudeSandboxSettings(worktree, credentialDirectory,
        { path: repo, name: "fixture", scope: "edit", worktree: { path: worktree, branch: "fixture-branch" } });
      assert.deepEqual(edit.filesystem, { denyRead: [credentialDirectory], denyWrite: [repo, credentialDirectory],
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
