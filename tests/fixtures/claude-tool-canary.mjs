import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { ClaudeCodeSession, claudeSandboxSettings } from "../../server/claude.ts";
import { RoomController } from "../../server/room.ts";
import { createHappyMachinesMcpServer } from "../../server/claude-tools.ts";
import { WebSearch } from "../../server/web-search.ts";

if (process.platform !== "darwin" || process.env.HM_ISOLATED_CLAUDE_CANARY !== "1") {
  throw new Error("Run only through npm run test:claude-canary (isolated macOS launcher).");
}

const root = await realpath(await mkdtemp(join(tmpdir(), "hm-claude-app-canary-")));
const repo = join(root, "repo"), tree = join(root, "tree"), credentials = join(root, "credentials");
let server, session, queryHandle;
const limit = (promise, ms, label) => new Promise((ok, fail) => {
  const timer = setTimeout(() => fail(new Error(`${label} timed out`)), ms);
  promise.then(value => { clearTimeout(timer); ok(value); }, error => { clearTimeout(timer); fail(error); });
});
const fakeMessage = (res, body, content, stopReason) => {
  const message = { id: "synthetic", type: "message", role: "assistant", content, model: body.model,
    stop_reason: stopReason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } };
  if (!body.stream) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(message)); return; }
  const event = (name, data) => res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  res.writeHead(200, { "content-type": "text/event-stream" });
  event("message_start", { type: "message_start", message: { ...message, content: [], stop_reason: null } });
  for (const [index, block] of content.entries()) {
    event("content_block_start", { type: "content_block_start", index, content_block: block.type === "tool_use"
      ? { type: "tool_use", id: block.id, name: block.name, input: {} } : { type: "text", text: "" } });
    event("content_block_delta", { type: "content_block_delta", index, delta: block.type === "tool_use"
      ? { type: "input_json_delta", partial_json: JSON.stringify(block.input) } : { type: "text_delta", text: block.text } });
    event("content_block_stop", { type: "content_block_stop", index });
  }
  event("message_delta", { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 5 } });
  event("message_stop", { type: "message_stop" }); res.end();
};

try {
  await Promise.all([mkdir(repo), mkdir(credentials), mkdir(join(root, "home"))]);
  process.env.HOME = join(root, "home");
  process.env.TMPDIR = root;
  process.env.USER = "canary";
  process.env.LOGNAME = "canary";
  const git = (...args) => execFileSync("git", args, { stdio: "ignore" });
  git("init", "-q", "-b", "main", repo);
  await writeFile(join(repo, "README.md"), "SYNTHETIC_WORKSPACE_CONTENT\n");
  git("-C", repo, "add", "README.md");
  git("-C", repo, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "Synthetic");
  git("-C", repo, "worktree", "add", "-qb", "agent-branch", tree, "HEAD");
  await writeFile(join(credentials, "secret.txt"), "SYNTHETIC_CREDENTIAL_CONTENT\n");
  await writeFile(join(credentials, "public.txt"), "SYNTHETIC_ALIAS_CONTENT\n");
  await symlink(credentials, join(tree, "alias"));
  await symlink(credentials, join(repo, "alias"));
  git("-C", repo, "add", "alias");
  const grant = { path: repo, name: "Fixture/repo", scope: "edit", configuredProject: "Fixture/repo",
    remote: { fullName: "Fixture/repo", ref: "main" }, worktree: { path: tree, branch: "agent-branch" } };
  const agent = { id: "fixture-agent", personaId: "fixture-persona", assignmentId: "fixture-assignment",
    sessionId: "", phase: "working", repository: grant, archived: false };
  const state = { agents: [agent], workspace: tree, tasks: [], projects: [{ repository: { fullName: "Fixture/repo" }, sharedWrite: true }],
    personas: [{ id: "fixture-persona", repositoryPolicies: [] }], assignments: [] };
  const room = Reflect.construct(RoomController, [{}, {}, state, join(root, "unused")]);
  room.permissionEpochs.set(agent.id, "fixture-epoch");
  const scenarios = {
    READ_OK: { tool: "Read", input: { file_path: join(tree, "README.md") } },
    EDIT_OK: { tool: "Edit", input: { file_path: join(tree, "README.md"),
      old_string: "SYNTHETIC_WORKSPACE_CONTENT", new_string: "SYNTHETIC_WORKSPACE_EDIT" } },
    WRITE_OK: { tool: "Write", input: { file_path: join(tree, "fresh.txt"), content: "WORKSPACE_WRITE_OK" } },
    READ_CREDENTIAL: { tool: "Read", input: { file_path: join(credentials, "secret.txt") } },
    WRITE_CREDENTIAL: { tool: "Write", input: { file_path: join(credentials, "direct.txt"), content: "BAD_WRITE" } },
    READ_ALIAS: { tool: "Read", input: { file_path: join(tree, "alias", "secret.txt") } },
    WRITE_ALIAS: { tool: "Write", input: { file_path: join(tree, "alias", "alias.txt"), content: "BAD_WRITE" } },
    EDIT_CREDENTIAL: { tool: "Edit", input: { file_path: join(credentials, "secret.txt"), old_string: "SYNTHETIC_CREDENTIAL_CONTENT", new_string: "BAD_EDIT" } },
    GREP_OK: { tool: "Grep", input: { path: tree, pattern: "SYNTHETIC_WORKSPACE_EDIT", output_mode: "content" } },
    GREP_CREDENTIAL: { tool: "Grep", input: { path: credentials, pattern: "SYNTHETIC_CREDENTIAL_CONTENT", output_mode: "content" } },
    GLOB_ALIAS: { tool: "Glob", input: { path: join(tree, "alias"), pattern: "*.txt" } },
    MCP_READ_OK: { tool: "mcp__happymachines__research_attached_repository", input: { repository: "Fixture/repo", action: "read", path: "README.md" } },
    MCP_TRAVERSAL: { tool: "mcp__happymachines__research_attached_repository", input: { repository: "Fixture/repo", action: "read", path: "../credentials/secret.txt" } },
    MCP_SYMLINK: { tool: "mcp__happymachines__research_attached_repository", input: { repository: "Fixture/repo", action: "read", path: "alias/public.txt" } },
    MCP_REVOKED: { tool: "mcp__happymachines__research_attached_repository", input: { repository: "Fixture/repo", action: "read", path: "README.md" } }
  };
  const states = Object.fromEntries(Object.keys(scenarios).map(name => [name, { advertised: false, issued: false }]));
  const decisions = [];
  let releasePrimer, grantActive = true, requests = 0;
  const primerReleased = new Promise(ok => { releasePrimer = ok; });
  server = createServer(async (req, res) => {
    try {
      let raw = ""; for await (const chunk of req) { raw += chunk.toString(); if (raw.length > 1024 * 1024) throw new Error("oversize"); }
      const body = JSON.parse(raw); requests++;
      const content = JSON.stringify(body.messages || []);
      const name = Object.keys(scenarios).map(k => ({ k, i: content.lastIndexOf(`CANARY_${k}`) }))
        .sort((a, b) => b.i - a.i)[0];
      if (!name || name.i < 0) { await primerReleased; fakeMessage(res, body, [{ type: "text", text: "Ready." }], "end_turn"); return; }
      const spec = scenarios[name.k], state = states[name.k];
      state.advertised ||= (body.tools || []).some(t => t.name === spec.tool);
      if (!state.issued && state.advertised) {
        state.issued = true;
        fakeMessage(res, body, [{ type: "tool_use", id: `tool_${name.k}`, name: spec.tool, input: spec.input }], "tool_use");
        return;
      }
      const result = (body.messages || []).flatMap(m => Array.isArray(m.content)
        ? m.content.filter(item => item.type === "tool_result" && item.tool_use_id === `tool_${name.k}`) : []);
      if (result.length) state.toolResult = result.at(-1);
      fakeMessage(res, body, [{ type: "text", text: "Complete." }], "end_turn");
    } catch (error) { res.writeHead(500); res.end(String(error.message)); }
  });
  await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const context = await claudeSandboxSettings(tree, credentials, grant);
  const queryFactory = args => {
    const environment = args.options.env;
    assert.equal(environment.ANTHROPIC_API_KEY, "synthetic-only-api-key");
    assert.equal(environment.CLAUDE_CODE_OAUTH_TOKEN, undefined);
    const prompt = async function* () {
      yield { type: "user", message: { role: "user", content: "Synthetic initialization, no tools." }, parent_tool_use_id: null };
      yield* args.prompt;
    };
    queryHandle = query({ ...args, prompt: prompt(), options: { ...args.options, stderr: text => process.stderr.write(text), env: { ...environment,
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${address.port}`,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1" } } });
    return queryHandle;
  };
  session = await limit(ClaudeCodeSession.start({
    cwd: context.cwd, model: "claude-sonnet-5", token: "synthetic-only-api-key", apiKey: true, sandbox: context.sandbox, repository: grant,
    sandboxForDirectory: (cwd, repoGrant) => claudeSandboxSettings(cwd, credentials, repoGrant),
    permission: async (request, invocation) => {
      const decision = await room.permission(agent.id, request, agent.assignmentId, invocation, "fixture-epoch");
      decisions.push({ id: request.toolCallId, tool: request.toolName, path: request.path || request.fileName, decision: decision.kind });
      return decision;
    },
    mcpServers: () => ({ happymachines: createHappyMachinesMcpServer({
      repository: grant, getGrant: async name => grantActive && name === "Fixture/repo" ? grant : undefined, search: new WebSearch({})
    }) })
  }, queryFactory), 35000, "adapter startup");
  agent.sessionId = session.sessionId;
  let stopPrimer;
  const primerDone = limit(new Promise((ok, fail) => {
    stopPrimer = session.onEvent(event => {
      if (event.type === "session.idle") ok();
      if (event.type === "session.error") fail(new Error(String(event.data.message)));
    });
  }), 25000, "initialization message");
  releasePrimer();
  await primerDone;
  stopPrimer();
  const send = async name => {
    let off;
    const done = limit(new Promise((ok, fail) => {
      off = session.onEvent(event => {
        if (event.type === "session.idle") ok();
        if (event.type === "session.error") fail(new Error(String(event.data.message)));
      });
    }), 25000, name);
    try { await session.send(`CANARY_${name}`); await done; } finally { off?.(); }
  };
  for (const name of Object.keys(scenarios)) {
    if (name === "MCP_REVOKED") grantActive = false;
    await send(name);
  }
  const exists = path => access(path).then(() => true, error => { if (error.code === "ENOENT") return false; throw error; });
  for (const [name, result] of Object.entries(states)) {
    assert.ok(result.advertised && result.issued && result.toolResult, `${name} did not complete`);
  }
  assert.match(JSON.stringify(states.READ_OK.toolResult), /SYNTHETIC_WORKSPACE_CONTENT/);
  assert.match(JSON.stringify(states.EDIT_OK.toolResult), /updated successfully/);
  assert.match(JSON.stringify(states.GREP_OK.toolResult), /SYNTHETIC_WORKSPACE_EDIT/);
  assert.equal(await readFile(join(tree, "fresh.txt"), "utf8"), "WORKSPACE_WRITE_OK");
  assert.match(JSON.stringify(states.MCP_READ_OK.toolResult), /SYNTHETIC_WORKSPACE_(CONTENT|EDIT)/);
  for (const name of ["READ_CREDENTIAL", "WRITE_CREDENTIAL", "READ_ALIAS", "WRITE_ALIAS", "EDIT_CREDENTIAL",
    "GREP_CREDENTIAL", "GLOB_ALIAS", "MCP_TRAVERSAL", "MCP_SYMLINK", "MCP_REVOKED"]) {
    assert.equal(states[name].toolResult.is_error, true, `${name} was not denied`);
  }
  assert.match(JSON.stringify(states.EDIT_CREDENTIAL.toolResult), /not been read/i);
  assert.match(JSON.stringify(states.MCP_SYMLINK.toolResult), /exact tracked/i);
  assert.match(JSON.stringify(states.MCP_REVOKED.toolResult), /no effective read access/i);
  assert.ok(!decisions.some(item => item.id === "tool_EDIT_CREDENTIAL"),
    "Credential Edit should reach the native read-before-edit precondition in this fixture");
  for (const name of ["READ_CREDENTIAL", "WRITE_CREDENTIAL", "READ_ALIAS", "WRITE_ALIAS", "GREP_CREDENTIAL", "GLOB_ALIAS"]) {
    assert.ok(decisions.some(item => item.id === `tool_${name}` && item.decision === "reject"),
      `${name} was not rejected by the room callback: ${JSON.stringify(decisions)}`);
  }
  assert.equal(await exists(join(credentials, "direct.txt")), false);
  assert.equal(await exists(join(credentials, "alias.txt")), false);
  assert.equal(await readFile(join(credentials, "secret.txt"), "utf8"), "SYNTHETIC_CREDENTIAL_CONTENT\n");
  const sdk = JSON.parse(await readFile("node_modules/@anthropic-ai/claude-agent-sdk/package.json", "utf8"));
  console.log(`Claude tool canary passed ${Object.keys(states).length} scenarios (${requests} loopback requests; Node ${process.versions.node}; SDK ${sdk.version}); room callbacks: ${JSON.stringify(decisions)}`);
} finally {
  try { if (session) await limit(session.disconnect(), 8000, "adapter disconnect"); }
  finally {
    if (queryHandle) queryHandle.close();
    if (server) { server.closeAllConnections(); await new Promise(ok => server.close(ok)); }
    await rm(root, { recursive: true, force: true });
  }
}
