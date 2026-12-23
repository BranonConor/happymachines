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
  const root = await mkdtemp(join(tmpdir(), "happymachines-codex-turns-"));
  const binary = join(root, "mock-codex.mjs");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { appendFileSync } from "node:fs";
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
const notify = (method, params) => send({ jsonrpc: "2.0", method, params });
let turn = 0;
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ id: message.id, result: {} });
  else if (message.method === "thread/start" || message.method === "thread/resume")
    send({ id: message.id, result: { thread: { id: "thread-test" } } });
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
  const session = await CodexAppServerSession.start({ cwd: root, codexHome: join(root, "home"), model: "test",
    token: "token", getToken: async () => "token", permission: async () => ({ kind: "reject", feedback: "Not permitted" }) });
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
    assert.equal(await readFile(join(root, "interrupts"), "utf8"), "turn-2\n");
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
    assert.equal(await readFile(join(root, "interrupts"), "utf8"), "turn-2\nturn-4\n");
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
  const root = await mkdtemp(join(tmpdir(), "happymachines-codex-"));
  const binary = join(root, "mock-codex.mjs");
  const argsFile = join(root, "codex-args.json");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  const originalHome = process.env.HAPPYMACHINES_CODEX_HOME;
  const codexHome = join(root, "private-codex-home");
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
writeFileSync(join(process.cwd(), "codex-args.json"), JSON.stringify(process.argv));
writeFileSync(join(process.cwd(), "codex-home-path"), process.env.CODEX_HOME || "");
const rl = readline.createInterface({ input: process.stdin });
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
let turn = 0;
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "thread/start" || message.method === "thread/resume") {
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "thread-test" } } });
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
  const session = await CodexAppServerSession.start({ cwd: root, model: "gpt-5.4", token: "access-token",
    getToken: async () => "access-token", permission: async (request, invocation) => {
      assert.equal(request.kind, "shell");
      assert.equal(request.fullCommandText, "pwd");
      assert.equal(invocation.sessionId, "thread-test");
      return { kind: "approve" };
    } });
  try {
    assert.equal(session.sessionId, "thread-test");
    assert.ok(JSON.parse(await readFile(argsFile, "utf8")).includes("shell_environment_policy.ignore_default_excludes=false"));
    assert.equal(await readFile(join(root, "codex-home-path"), "utf8"), codexHome);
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
    const second = completed("Codex turn 1");
    await session.send("resumed turn", "task-resumed");
    await second;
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
const rl = readline.createInterface({ input: process.stdin });
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "thread/start") {
    writeFileSync(join(process.cwd(), "thread-start.json"), JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "team-thread" } } });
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
  const adapter = new SdkAdapter(root, undefined, undefined, async connectionId => connectionId === "test-account" ? "access-token" : undefined);
  try {
    const profile = validateProfile({ id: "team-test", kind: "openai", model: "gpt-5.4",
      engine: "chatgpt-plan", connectionId: "test-account" });
    const activeSession = await adapter.create(root, async () => {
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
    const threadStart = JSON.parse(await readFile(join(root, "thread-start.json"), "utf8")) as {
      dynamicTools?: { name: string }[]; developerInstructions?: string;
    };
    assert.ok(threadStart.dynamicTools?.some(tool => tool.name === "propose_team_work"), "Codex must receive the delegation tool schema.");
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
