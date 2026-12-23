import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexAppServerSession } from "../server/codex.js";
import { validateProfile } from "../server/providers.js";
import { SdkAdapter } from "../server/sdk.js";
import type { LiveSession } from "../server/types.js";

test("Codex associates notifications with the acknowledged turn across completion, cancellation, and restart", { timeout: 20_000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-turns-")));
  const workspace = join(root, "workspace");
  const credentialDirectory = join(root, "provider-credentials");
  await mkdir(workspace);
  await mkdir(credentialDirectory);
  const binary = join(root, "mock-codex.mjs");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { appendFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
const notify = (method, params) => send({ jsonrpc: "2.0", method, params });
let turn = 0;
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ id: message.id, result: {} });
  else if (message.method === "config/read") send({ id: message.id, result: { config: {}, origins: {}, layers: [] } });
  else if (message.method === "thread/start" || message.method === "thread/resume")
    send({ id: message.id, result: { thread: { id: "thread-test" }, activePermissionProfile: { id: "happymachines-read" } } });
  else if (message.method === "turn/start") {
    turn++;
    const id = "turn-" + turn;
    if (turn === 5) {
      notify("item/agentMessage/delta", { turnId: id, delta: "unacknowledged" });
      send({ id: message.id, result: {} });
      continue;
    }
    if (turn > 1) {
      notify("turn/started", { turn: { id: "turn-" + (turn - 1) } });
      notify("item/agentMessage/delta", { turnId: "turn-" + (turn - 1), delta: "stale-before-response" });
    }
    notify("turn/started", { turn: { id } });
    notify("item/agentMessage/delta", { turnId: id, delta: "early-" + turn });
    if (turn === 4) {
      setTimeout(() => send({ id: message.id, result: { turn: { id } } }), 50);
    } else {
      send({ id: message.id, result: { turn: { id } } });
    }
    if (turn !== 2 && turn !== 4) {
      notify("turn/completed", { turn: { id, status: "completed" } });
    } else if (turn === 2) {
      for (const params of [
        { threadId: "thread-test", item: { id: "untagged", senderThreadId: "thread-test", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", receiverThreadIds: ["untagged"], agentsStates: { untagged: { status: "running" } } } },
        { threadId: "other-thread", turnId: id, item: { id: "wrong-thread", senderThreadId: "thread-test", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", receiverThreadIds: ["wrong-thread"], agentsStates: { "wrong-thread": { status: "running" } } } },
        { threadId: "thread-test", turnId: "turn-1", item: { id: "stale", senderThreadId: "thread-test", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", receiverThreadIds: ["stale"], agentsStates: { stale: { status: "running" } } } },
        { threadId: "thread-test", turnId: id, item: { id: "wrong-sender", senderThreadId: "other-thread", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", receiverThreadIds: ["wrong-sender"], agentsStates: { "wrong-sender": { status: "running" } } } },
        { threadId: "thread-test", turnId: id, item: { id: "current", senderThreadId: "thread-test", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed", receiverThreadIds: ["current"], agentsStates: { current: { status: "running" } } } }
      ]) {
        notify("item/started", params);
        notify("item/completed", params);
      }
      notify("item/agentMessage/delta", { turnId: "turn-1", delta: "stale" });
      notify("item/agentMessage/delta", { turnId: "unknown", delta: "unknown" });
      notify("item/completed", { turnId: "turn-1", item: { type: "agentMessage", text: "stale final" } });
      notify("turn/completed", { turn: { id: "turn-1", status: "completed" } });
      notify("turn/started", { turn: { id: "unknown" } });
      notify("item/agentMessage/delta", { turnId: id, delta: "current" });
      notify("item/agentMessage/delta", { delta: "legacy" });
      notify("item/completed", { turnId: id, item: { type: "agentMessage", text: "current final" } });
    }
  } else if (message.method === "turn/interrupt") {
    appendFileSync("interrupts", message.params.turnId + "\\n");
    send({ id: message.id, result: {} });
    notify("turn/completed", { turn: { id: message.params.turnId, status: "interrupted" } });
    notify("item/agentMessage/delta", { turnId: message.params.turnId, delta: "after-cancel" });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  const session = await CodexAppServerSession.start({ cwd: workspace, codexHome: join(root, "home"),
    credentialDirectory, model: "test", token: "token", getToken: async () => "token",
    permission: async () => ({ kind: "reject", feedback: "Not permitted" }) });
  const events: { type: string; taskId?: string; text?: string }[] = [];
  const contractorEvents: { taskId?: string; id?: string }[] = [];
  session.onEvent(event => {
    if (event.type === "tool.execution_start") {
      contractorEvents.push({ taskId: event.taskId, id: event.data.toolCallId });
      return;
    }
    events.push({ type: event.type, taskId: event.taskId,
    ...(event.type === "assistant.message_delta" ? { text: event.data.deltaContent } :
      event.type === "assistant.message" ? { text: event.data.content } : {}) });
  });
  const waitFor = (type: string, taskId: string) => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`Timed out waiting for ${type} on ${taskId}.`)); }, 5_000);
    const off = session.onEvent(event => {
      if (event.type !== type || event.taskId !== taskId) return;
      clearTimeout(timer);
      off();
      resolve();
    });
  });
  try {
    const firstDone = waitFor("session.idle", "task-1");
    await session.send("first", "task-1");
    await firstDone;
    const secondFinal = waitFor("assistant.message", "task-2");
    await session.send("second", "task-2");
    await secondFinal;
    assert.deepEqual(contractorEvents, [{ taskId: "task-2", id: "codex-contractor:current" }]);
    await session.abort();
    assert.equal(await readFile(join(workspace, "interrupts"), "utf8"), "turn-2\n");
    const thirdDone = waitFor("session.idle", "task-3");
    await session.send("after cancellation", "task-3");
    await thirdDone;
    assert.deepEqual(events, [
      { type: "assistant.message_delta", taskId: "task-1", text: "early-1" },
      { type: "session.idle", taskId: "task-1" },
      { type: "assistant.message_delta", taskId: "task-2", text: "early-2" },
      { type: "assistant.message_delta", taskId: "task-2", text: "current" },
      { type: "assistant.message_delta", taskId: "task-2", text: "legacy" },
      { type: "assistant.message", taskId: "task-2", text: "current final" },
      { type: "assistant.message_delta", taskId: "task-3", text: "early-3" },
      { type: "session.idle", taskId: "task-3" },
    ]);
    const starting = session.send("cancel while starting", "task-4");
    const cancelling = session.abort();
    await Promise.all([starting, cancelling]);
    assert.equal(await readFile(join(workspace, "interrupts"), "utf8"), "turn-2\nturn-4\n");
    await assert.rejects(session.send("missing turn ID", "task-5"), /did not return a turn ID/);
    const recoveryDone = waitFor("session.idle", "task-6");
    await session.send("after failed start", "task-6");
    await recoveryDone;
    assert.ok(!events.some(event => event.text === "unacknowledged"));
    await session.setWorkingDirectory(join(root, "home"));
    const restartDone = waitFor("session.idle", "task-7");
    await session.send("after restart", "task-7");
    await restartDone;
    assert.deepEqual(events.slice(-2), [
      { type: "assistant.message_delta", taskId: "task-7", text: "early-1" },
      { type: "session.idle", taskId: "task-7" },
    ]);
  } finally {
    await session.disconnect();
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});

test("Codex app-server streams turns, applies room permission decisions, and resumes on repository changes", { timeout: 20_000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-")));
  const workspace = join(root, "workspace");
  const credentialDirectory = join(root, "provider-credentials");
  await mkdir(workspace);
  await mkdir(credentialDirectory);
  const binary = join(root, "mock-codex.mjs");
  const argsFile = join(workspace, "codex-args.json");
  const threadParamsFile = join(workspace, "thread-start.json");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  const originalHome = process.env.HAPPYMACHINES_CODEX_HOME;
  const codexHome = join(root, "private-codex-home");
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
writeFileSync(join(process.cwd(), "codex-args.json"), JSON.stringify(process.argv));
writeFileSync(join(process.cwd(), "codex-home-path"), process.env.CODEX_HOME || "");
writeFileSync(join(process.cwd(), "user-home-path"), process.env.HOME || "");
writeFileSync(join(process.cwd(), "tmpdir-path"), process.env.TMPDIR || "");
const rl = readline.createInterface({ input: process.stdin });
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
let turn = 0;
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: { config: {}, origins: {}, layers: [] } });
  else if (message.method === "thread/start" || message.method === "thread/resume") {
    if (message.method === "thread/start") writeFileSync(join(process.cwd(), "thread-start.json"), JSON.stringify(message.params));
    else writeFileSync(join(process.cwd(), "thread-resume.json"), JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "thread-test" }, activePermissionProfile: { id: "happymachines-read" } } });
  } else if (message.method === "turn/start") {
    turn++;
    send({ jsonrpc: "2.0", id: message.id, result: { turn: { id: "turn-" + turn } } });
    send({ jsonrpc: "2.0", method: "turn/started", params: { turn: { id: "turn-" + turn } } });
    send({ jsonrpc: "2.0", id: 900 + turn, method: "item/commandExecution/requestApproval",
      params: { itemId: "command-" + turn, command: "pwd", cwd: process.cwd() } });
  } else if (message.id >= 901 && message.result?.decision === "accept") {
    const current = message.id - 900;
    for (const [tool, status] of [["spawnAgent", "running"], ["wait", "completed"]]) {
      const params = {
        threadId: "thread-test", turnId: "turn-" + current, item: { type: "collabAgentToolCall", id: tool + current, senderThreadId: "thread-test", tool, status: "completed",
          receiverThreadIds: ["contractor-" + current], agentsStates: { ["contractor-" + current]: { status } } }
      };
      send({ jsonrpc: "2.0", method: "item/started", params });
      send({ jsonrpc: "2.0", method: "item/completed", params });
    }
    send({ jsonrpc: "2.0", method: "item/agentMessage/delta", params: { delta: "Codex turn " + current } });
    send({ jsonrpc: "2.0", method: "item/completed", params: { item: { type: "agentMessage", id: "message-" + current, text: "Codex turn " + current } } });
    send({ jsonrpc: "2.0", method: "turn/completed", params: { turn: { id: "turn-" + current, status: "completed" } } });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  process.env.HAPPYMACHINES_CODEX_HOME = codexHome;
  const session = await CodexAppServerSession.start({ cwd: workspace, credentialDirectory, model: "gpt-5.4", token: "access-token",
    getToken: async () => "access-token", permission: async (request, invocation) => {
      assert.equal(request.kind, "shell");
      assert.equal(request.fullCommandText, "pwd");
      assert.equal(invocation.sessionId, "thread-test");
      return { kind: "approve" };
    } });
  try {
    assert.equal(session.sessionId, "thread-test");
    const args = JSON.parse(await readFile(argsFile, "utf8")) as string[];
    assert.ok(args.includes("shell_environment_policy.ignore_default_excludes=false"));
    assert.ok(args.includes('default_permissions="happymachines-read"'));
    const profileOverride = args.find(argument => argument.startsWith("permissions.happymachines-read="));
    assert.ok(profileOverride);
    assert.ok(profileOverride.includes(JSON.stringify(codexHome)));
    assert.ok(profileOverride.includes(JSON.stringify(credentialDirectory)));
    assert.ok(!args.some(argument => argument.startsWith("sandbox_workspace_write.")));
    const threadStart = JSON.parse(await readFile(threadParamsFile, "utf8")) as Record<string, unknown>;
    assert.equal(threadStart.permissions, "happymachines-read");
    assert.ok(!("sandbox" in threadStart));
    assert.equal(await readFile(join(workspace, "codex-home-path"), "utf8"), codexHome);
    assert.equal(await readFile(join(workspace, "user-home-path"), "utf8"), codexHome);
    const scratchDirectory = await readFile(join(workspace, "tmpdir-path"), "utf8");
    assert.ok(scratchDirectory.startsWith(join(await realpath(tmpdir()), "happymachines-codex-scratch-")));
    assert.ok(!scratchDirectory.startsWith(codexHome));
    assert.equal((await stat(scratchDirectory)).mode & 0o777, 0o700);
    assert.equal((await stat(codexHome)).mode & 0o777, 0o700);
    const completed = (expected: string) => new Promise<void>((resolve, reject) => {
      let answer = "";
      const contractorEvents: string[] = [];
      const timeout = setTimeout(() => { off(); reject(new Error("Codex test turn timed out.")); }, 10_000);
      const off = session.onEvent(event => {
        if (event.type === "assistant.message_delta") answer += event.data.deltaContent;
        if ((event.type === "tool.execution_start" || event.type === "tool.execution_complete") &&
          event.data.toolCallId?.startsWith("codex-contractor:")) contractorEvents.push(event.type);
        if (event.type === "session.error") { clearTimeout(timeout); off(); reject(new Error(event.data.message)); }
        if (event.type === "session.idle") {
          clearTimeout(timeout); off();
          try {
            assert.equal(answer, expected);
            assert.deepEqual(contractorEvents, ["tool.execution_start", "tool.execution_complete"]);
            resolve();
          } catch (error) { reject(error); }
        }
      });
    });
    const first = completed("Codex turn 1");
    await session.send("first turn", "task-first");
    await first;
    const newRepository = join(root, "new-repository");
    await mkdir(newRepository);
    await session.setWorkingDirectory(newRepository);
    const threadResume = JSON.parse(await readFile(join(newRepository, "thread-resume.json"), "utf8")) as Record<string, unknown>;
    assert.equal(threadResume.permissions, "happymachines-read");
    assert.equal(threadResume.cwd, newRepository);
    assert.ok(!("sandbox" in threadResume));
    const second = completed("Codex turn 1");
    await session.send("resumed turn", "task-resumed");
    await second;
    await session.disconnect();
    await assert.rejects(stat(scratchDirectory));
  } finally {
    await session.disconnect();
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    if (originalHome === undefined) delete process.env.HAPPYMACHINES_CODEX_HOME;
    else process.env.HAPPYMACHINES_CODEX_HOME = originalHome;
    await rm(root, { recursive: true, force: true });
  }
});

test("Codex app-server routes autonomous team delegation through the room tool", { timeout: 20_000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-team-")));
  const workspace = join(root, "workspace");
  const credentialDirectory = join(root, "provider-credentials");
  await mkdir(workspace);
  await mkdir(credentialDirectory);
  const binary = join(root, "mock-codex.mjs");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  const originalHome = process.env.HAPPYMACHINES_CODEX_HOME;
  const proposal = { rationale: "Split research from implementation.", tasks: [
    { brief: "Review the API", repositoryAccess: "read" },
    { brief: "Implement the client", repositoryAccess: "edit" },
  ] };
  const received: unknown[] = [];
  let permissionCalls = 0;
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const rl = readline.createInterface({ input: process.stdin });
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: { config: {}, origins: {}, layers: [] } });
  else if (message.method === "thread/start") {
    writeFileSync(join(process.cwd(), "thread-start.json"), JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "team-thread" }, activePermissionProfile: { id: "happymachines-read" } } });
  }
  else if (message.method === "turn/start") {
    send({ jsonrpc: "2.0", id: message.id, result: { turn: { id: "team-turn" } } });
    send({ jsonrpc: "2.0", method: "turn/started", params: { turn: { id: "team-turn" } } });
    send({ jsonrpc: "2.0", id: 901, method: "item/tool/call", params: {
      itemId: "delegation-item", callId: "delegation-call", tool: "propose_team_work",
      arguments: ${JSON.stringify(proposal)}
    } });
  } else if (message.id === 901) {
    if (message.result?.success) {
      send({ jsonrpc: "2.0", method: "item/started", params: { item: { type: "dynamicToolCall", id: "delegation-item", tool: "propose_team_work", arguments: {} } } });
      send({ jsonrpc: "2.0", method: "item/completed", params: { item: { type: "dynamicToolCall", id: "delegation-item", tool: "propose_team_work", success: true } } });
      send({ jsonrpc: "2.0", method: "item/agentMessage/delta", params: { delta: "The team is on it." } });
      send({ jsonrpc: "2.0", method: "turn/completed", params: { turn: { id: "team-turn", status: "completed" } } });
    }
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  process.env.HAPPYMACHINES_CODEX_HOME = join(root, "private-codex-home");
  let session: LiveSession | undefined;
  const adapter = new SdkAdapter(workspace, undefined, undefined,
    async connectionId => connectionId === "test-account" ? "access-token" : undefined, undefined, credentialDirectory);
  try {
    const profile = validateProfile({ id: "team-test", kind: "openai", model: "gpt-5.4",
      engine: "chatgpt-plan", connectionId: "test-account" });
    const activeSession = await adapter.create(workspace, async () => {
      permissionCalls++;
      return { kind: "reject", feedback: "No approval expected." };
    },
      undefined, undefined, undefined, undefined, profile, undefined, "", async proposalValue => {
        received.push(proposalValue);
        return "Saved and queued two follow-up tasks.";
      });
    session = activeSession;
    const idle = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => { off(); reject(new Error("Codex team delegation did not finish.")); }, 10_000);
      const off = activeSession.onEvent(event => {
        if (event.type === "session.error") { clearTimeout(timeout); off(); reject(new Error(event.data.message)); }
        if (event.type === "session.idle") { clearTimeout(timeout); off(); resolve(); }
      });
    });
    await activeSession.send("Coordinate the team.");
    await idle;
    assert.equal(received.length, 1);
    assert.deepEqual(received[0], proposal);
    assert.equal(permissionCalls, 0, "registered dynamic team tools use their own handler");
    const threadStart = JSON.parse(await readFile(join(workspace, "thread-start.json"), "utf8")) as {
      dynamicTools?: { name: string }[]; developerInstructions?: string; permissions?: string; sandbox?: unknown;
    };
    assert.ok(threadStart.dynamicTools?.some(tool => tool.name === "propose_team_work"), "Codex must receive the delegation tool schema.");
    assert.equal(threadStart.permissions, "happymachines-read");
    assert.equal(threadStart.sandbox, undefined);
    assert.match(threadStart.developerInstructions ?? "", /independent workstreams or specialist knowledge/);
    assert.match(threadStart.developerInstructions ?? "", /Keep ownership of integration/);
    assert.match(threadStart.developerInstructions ?? "", /do not ask for approval for routine delegation/);
  } finally {
    await session?.disconnect();
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    if (originalHome === undefined) delete process.env.HAPPYMACHINES_CODEX_HOME;
    else process.env.HAPPYMACHINES_CODEX_HOME = originalHome;
    await rm(root, { recursive: true, force: true });
  }
});

test("Codex refuses profile threads when loaded config has legacy sandbox settings or missing layers", async () => {
  const cases: { name: string; configRead: Record<string, unknown>; error: RegExp }[] = [
    { name: "effective legacy mode", configRead: { config: { sandbox_mode: "workspace-write" }, origins: {}, layers: [] },
      error: /legacy sandbox configuration/ },
    { name: "layered legacy writable roots", configRead: { config: {}, origins: {},
      layers: [{ name: { type: "user" }, config: { sandbox_workspace_write: { writable_roots: ["/synthetic/legacy-root"] } } }] },
    error: /legacy sandbox configuration/ },
    { name: "unavailable layer list", configRead: { config: {}, origins: {} },
      error: /all loaded configuration layers/ },
  ];

  for (const scenario of cases) {
    const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-legacy-config-")));
    const binary = join(root, "mock-codex.mjs");
    const workspace = join(root, "workspace");
    const codexHome = join(root, "codex-home");
    const credentialDirectory = join(root, "provider-credentials");
    const configReadFile = join(root, "config-read.json");
    const threadStartFile = join(root, "thread-start.json");
    const original = process.env.HAPPYMACHINES_CODEX_PATH;
    await Promise.all([mkdir(workspace), mkdir(credentialDirectory), mkdir(codexHome)]);
    await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") {
    writeFileSync(${JSON.stringify(configReadFile)}, JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: ${JSON.stringify(scenario.configRead)} });
  } else if (message.method === "thread/start") {
    writeFileSync(${JSON.stringify(threadStartFile)}, JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "unexpected-thread" }, activePermissionProfile: { id: "happymachines-read" } } });
  }
}
`);
    await chmod(binary, 0o700);
    process.env.HAPPYMACHINES_CODEX_PATH = binary;
    try {
      await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
        token: "synthetic-token", getToken: async () => "synthetic-token",
        permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }), scenario.error, scenario.name);
      const request = JSON.parse(await readFile(configReadFile, "utf8")) as Record<string, unknown>;
      assert.equal(request.includeLayers, true);
      assert.equal(request.cwd, workspace);
      await assert.rejects(readFile(threadStartFile), { code: "ENOENT" }, "must not create a thread after failed config verification");
    } finally {
      if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
      else process.env.HAPPYMACHINES_CODEX_PATH = original;
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("Codex rejects unverified executable versions without starting the app-server", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-version-")));
  const binary = join(root, "mock-codex.mjs");
  const workspace = join(root, "workspace");
  const codexHome = join(root, "codex-home");
  const credentialDirectory = join(root, "provider-credentials");
  const started = join(root, "app-server-started");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await Promise.all([mkdir(workspace), mkdir(credentialDirectory), mkdir(codexHome)]);
  await writeFile(binary, `#!/usr/bin/env node
import { writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.139.0"); process.exit(0); }
writeFileSync(${JSON.stringify(started)}, "started");
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  try {
    await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
      token: "synthetic-token", getToken: async () => "synthetic-token",
      permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }),
    /unsupported.*require exactly codex-cli 0\.138\.0.*no legacy sandbox fallback/i);
    await assert.rejects(readFile(started));
  } finally {
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});

test("Codex fails closed when the app-server selects another permission profile", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-profile-")));
  const binary = join(root, "mock-codex.mjs");
  const workspace = join(root, "workspace");
  const codexHome = join(root, "codex-home");
  const credentialDirectory = join(root, "provider-credentials");
  const paramsFile = join(root, "thread-start.json");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await Promise.all([mkdir(workspace), mkdir(credentialDirectory), mkdir(codexHome)]);
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: { config: {}, origins: {}, layers: [] } });
  else if (message.method === "thread/start") {
    writeFileSync(${JSON.stringify(paramsFile)}, JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "mismatched-thread" }, activePermissionProfile: { id: ":workspace" } } });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  try {
    await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
      token: "synthetic-token", getToken: async () => "synthetic-token",
      permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }),
    /did not select the required HappyMachines permission profile.*no legacy sandbox fallback/i);
    const params = JSON.parse(await readFile(paramsFile, "utf8")) as Record<string, unknown>;
    assert.equal(params.permissions, "happymachines-read");
    assert.ok(!("sandbox" in params));
  } finally {
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});
