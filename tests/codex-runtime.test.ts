import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexAppServerSession } from "../server/codex.js";
import { validateProfile } from "../server/providers.js";
import { SdkAdapter } from "../server/sdk.js";
import type { LiveSession } from "../server/types.js";

const mockCodexConfigReadHelper = `
const makeConfigRead = () => {
  const overrides = process.argv.flatMap((argument, index) => argument === "-c" ? [process.argv[index + 1]] : []);
  const profileOverride = overrides.find(value => value.startsWith("permissions."));
  const profileId = profileOverride?.match(/^permissions\\.([a-z0-9-]+)=/)?.[1];
  const base = profileOverride?.match(/extends=("(?:\\\\.|[^"])*")/)?.[1];
  if (!profileOverride || !profileId || !base) throw new Error("Missing synthetic profile override.");
  const filesystem = Object.fromEntries([...profileOverride.matchAll(/("(?:\\\\.|[^"\\\\])*")="(deny|write)"/g)]
    .map(([, path, access]) => [JSON.parse(path), access]));
  const profile = { description: null, extends: JSON.parse(base), workspace_roots: null,
    filesystem: { glob_scan_max_depth: null, ...filesystem }, network: null };
  const workspaceWrite = { writable_roots: [], network_access: false,
    exclude_tmpdir_env_var: false, exclude_slash_tmp: false };
  const configLayer = { default_permissions: profileId, permissions: { [profileId]: profile },
    sandbox_workspace_write: workspaceWrite };
  const userLayer = { sandbox_mode: "workspace-write",
    sandbox_workspace_write: { writable_roots: ["/synthetic/legacy-root"] } };
  return { config: { ...configLayer }, origins: {},
    layers: [{ name: { type: "sessionFlags" }, version: "mock", config: configLayer },
      { name: { type: "user", file: "/synthetic/codex-home/config.toml", profile: null }, version: "mock", config: userLayer }] };
};
const makePermissionProfileFacts = () => {
  const { config } = makeConfigRead();
  const profileId = config.default_permissions;
  const profile = config.permissions[profileId];
  const writableRoots = Object.entries(profile.filesystem)
    .filter(([, access]) => access === "write")
    .map(([path]) => path === ":tmpdir" ? process.env.TMPDIR : path);
  return {
    activePermissionProfile: { id: profileId, extends: profile.extends },
    sandbox: { type: "workspaceWrite", writableRoots, networkAccess: false,
      excludeTmpdirEnvVar: false, excludeSlashTmp: profile.extends === ":read-only" },
  };
};
`;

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
${mockCodexConfigReadHelper}
const notify = (method, params) => send({ jsonrpc: "2.0", method, params });
let turn = 0;
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ id: message.id, result: {} });
  else if (message.method === "config/read") send({ id: message.id, result: makeConfigRead() });
  else if (message.method === "thread/start" || message.method === "thread/resume")
    send({ id: message.id, result: { thread: { id: "thread-test" }, ...makePermissionProfileFacts() } });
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
    if (event.type === "native_worker.observed") {
      events.push({ type: event.type, taskId: event.taskId, text: `${event.data.workerId}:${event.data.status}` });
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
      { type: "native_worker.observed", taskId: "task-2", text: "current:working" },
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
  const credentialDirectory = join(root, "provider = é😀 \"\\\t\n\u0001\u007f");
  await mkdir(workspace);
  await mkdir(credentialDirectory);
  const binary = join(root, "mock-codex.mjs");
  const argsFile = join(workspace, "codex-args.json");
  const threadParamsFile = join(workspace, "thread-start.json");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  const originalHome = process.env.HAPPYMACHINES_CODEX_HOME;
  const codexHome = join(root, "private = é😀 \"\\\t\n\u0001\u007f");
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
${mockCodexConfigReadHelper}
let turn = 0;
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: makeConfigRead() });
  else if (message.method === "thread/start" || message.method === "thread/resume") {
    if (message.method === "thread/start") writeFileSync(join(process.cwd(), "thread-start.json"), JSON.stringify(message.params));
    else writeFileSync(join(process.cwd(), "thread-resume.json"), JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "thread-test" }, ...makePermissionProfileFacts() } });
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
    assert.ok(profileOverride.includes(`${JSON.stringify(codexHome).replace(/\u007f/g, "\\u007f")}="deny"`));
    assert.ok(profileOverride.includes(`${JSON.stringify(credentialDirectory).replace(/\u007f/g, "\\u007f")}="deny"`));
    assert.ok(profileOverride.endsWith("}}"));
    assert.ok(args.includes("sandbox_workspace_write.writable_roots=[]"));
    assert.ok(args.includes("sandbox_workspace_write.network_access=false"));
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

test("Codex keeps the active working directory after a rejected switch and rejects retries", { timeout: 20_000 }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-switch-reject-")));
  const workspace = join(root, "workspace");
  const credentialDirectory = join(root, "provider-credentials");
  const codexHome = join(root, "codex-home");
  const binary = join(root, "mock-codex.mjs");
  const observedCwdFile = join(root, "turn-cwd.txt");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await Promise.all([mkdir(workspace), mkdir(credentialDirectory), mkdir(codexHome)]);
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
${mockCodexConfigReadHelper}
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: makeConfigRead() });
  else if (message.method === "thread/start" || message.method === "thread/resume")
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "switch-thread" }, ...makePermissionProfileFacts() } });
  else if (message.method === "turn/start") {
    writeFileSync(${JSON.stringify(observedCwdFile)}, process.cwd());
    send({ jsonrpc: "2.0", id: message.id, result: { turn: { id: "synthetic-turn" } } });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  let session: CodexAppServerSession | undefined;
  try {
    session = await CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
      token: "synthetic-token", getToken: async () => "synthetic-token",
      permission: async () => ({ kind: "reject", feedback: "Not permitted" }) });
    await assert.rejects(session.setWorkingDirectory(credentialDirectory), /overlaps protected runtime data|overlaps protected/);
    await assert.rejects(session.setWorkingDirectory(credentialDirectory), /overlaps protected runtime data|overlaps protected/,
      "retrying the same rejected destination must validate again instead of returning early");
    await session.send("synthetic send after rejected switch");
    assert.equal(await readFile(observedCwdFile, "utf8"), workspace,
      "the still-live app-server must remain attached to its original working directory");
  } finally {
    await session?.disconnect();
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});

test("Codex validates runtime-home aliases and protected overlaps before chmod", async () => {
  const scenarios: { name: string; makeHome: (root: string, credentialDirectory: string) => Promise<string> }[] = [
    { name: "symlink to credential directory", makeHome: async (root, credentialDirectory) => {
      const alias = join(root, "codex-home-alias");
      await symlink(credentialDirectory, alias, "dir");
      return alias;
    } },
    { name: "credential directory itself", makeHome: async (_root, credentialDirectory) => credentialDirectory },
  ];

  for (const scenario of scenarios) {
    const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-home-alias-")));
    const workspace = join(root, "workspace");
    const credentialDirectory = join(root, "provider-credentials");
    await Promise.all([mkdir(workspace), mkdir(credentialDirectory)]);
    await chmod(credentialDirectory, 0o755);
    const codexHome = await scenario.makeHome(root, credentialDirectory);
    try {
      await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
        token: "synthetic-token", getToken: async () => "synthetic-token",
        permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }));
      assert.equal((await stat(credentialDirectory)).mode & 0o777, 0o755,
        "invalid runtime-home aliases must not change protected-directory permissions");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test("Codex revalidates effective profile configuration after thread creation", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-config-race-")));
  const workspace = join(root, "workspace");
  const codexHome = join(root, "codex-home");
  const credentialDirectory = join(root, "provider-credentials");
  const binary = join(root, "mock-codex.mjs");
  const threadStartFile = join(root, "thread-start.json");
  const turnStartFile = join(root, "turn-start.json");
  const configReadCountFile = join(root, "config-read-count.txt");
  const original = process.env.HAPPYMACHINES_CODEX_PATH;
  await Promise.all([mkdir(workspace), mkdir(codexHome), mkdir(credentialDirectory)]);
  await writeFile(binary, `#!/usr/bin/env node
import readline from "node:readline";
import { readFileSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("codex-cli 0.138.0"); process.exit(0); }
const send = message => process.stdout.write(JSON.stringify(message) + "\\n");
${mockCodexConfigReadHelper}
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") {
    let count = 0;
    try { count = Number(readFileSync(${JSON.stringify(configReadCountFile)}, "utf8")); } catch {}
    count++;
    writeFileSync(${JSON.stringify(configReadCountFile)}, String(count));
    const result = makeConfigRead();
    if (count > 1) result.config.sandbox_workspace_write.writable_roots = ["/synthetic/legacy-root"];
    send({ jsonrpc: "2.0", id: message.id, result });
  } else if (message.method === "thread/start") {
    writeFileSync(${JSON.stringify(threadStartFile)}, JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "race-thread" }, ...makePermissionProfileFacts() } });
  } else if (message.method === "turn/start") {
    writeFileSync(${JSON.stringify(turnStartFile)}, JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { turn: { id: "unexpected-turn" } } });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  try {
    await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
      token: "synthetic-token", getToken: async () => "synthetic-token",
      permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }), /pinned permission-profile configuration/);
    assert.equal(await readFile(configReadCountFile, "utf8"), "2");
    await readFile(threadStartFile, "utf8");
    await assert.rejects(readFile(turnStartFile), { code: "ENOENT" },
      "the session must close before a turn can execute when post-start config verification fails");
  } finally {
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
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
${mockCodexConfigReadHelper}
for await (const line of rl) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: makeConfigRead() });
  else if (message.method === "thread/start") {
    writeFileSync(join(process.cwd(), "thread-start.json"), JSON.stringify(message.params));
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "team-thread" }, ...makePermissionProfileFacts() } });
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
      undefined, undefined, undefined, undefined, profile, "", async proposalValue => {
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

test("Codex rejects conflicting effective config and incomplete configuration layers", async () => {
  const cases: { name: string; mutate: string; error: RegExp }[] = [
    { name: "effective legacy roots", mutate: "effective-roots", error: /pinned permission-profile configuration/ },
    { name: "overridden profile definition", mutate: "profile", error: /different filesystem rules/ },
    { name: "legacy managed profile override", mutate: "managed", error: /legacy managed config can override/ },
    { name: "unreadable null layer", mutate: "null-layer", error: /unreadable configuration layer/ },
    { name: "unavailable layer list", mutate: "missing-layers", error: /all loaded configuration layers/ },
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
${mockCodexConfigReadHelper}
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") {
    writeFileSync(${JSON.stringify(configReadFile)}, JSON.stringify(message.params));
    const result = makeConfigRead();
    if (${JSON.stringify(scenario.mutate)} === "effective-roots")
      result.config.sandbox_workspace_write.writable_roots = ["/synthetic/legacy-root"];
    else if (${JSON.stringify(scenario.mutate)} === "profile")
      result.config.permissions["happymachines-read"].filesystem["/unexpected"] = "write";
    else if (${JSON.stringify(scenario.mutate)} === "managed")
      result.layers.push({ name: { type: "legacyManagedConfigTomlFromFile", file: "/synthetic/managed_config.toml" },
        version: "mock", config: { permissions: { "happymachines-read": { extends: ":danger-full-access" } } } });
    else if (${JSON.stringify(scenario.mutate)} === "null-layer")
      result.layers[1].config = null;
    else if (${JSON.stringify(scenario.mutate)} === "missing-layers")
      delete result.layers;
    send({ jsonrpc: "2.0", id: message.id, result });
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

test("Codex permission profiles gate targets without a verified native backend", () => {
  for (const [platform, architecture] of [
    ["darwin", "arm64"], ["darwin", "x64"], ["linux", "arm64"], ["linux", "x64"],
  ] as const) {
    assert.doesNotThrow(() => CodexAppServerSession.assertPermissionProfilePlatform(platform, architecture));
  }
  for (const [platform, architecture] of [
    ["win32", "x64"], ["win32", "arm64"], ["freebsd", "x64"], ["linux", "arm"],
  ] as const) {
    assert.throws(() => CodexAppServerSession.assertPermissionProfilePlatform(platform, architecture),
      /not enabled.*no legacy sandbox fallback/);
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
${mockCodexConfigReadHelper}
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: makeConfigRead() });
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

test("Codex fails closed when the no-turn sandbox projection includes unapproved writable paths", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-codex-sandbox-projection-")));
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
${mockCodexConfigReadHelper}
for await (const line of readline.createInterface({ input: process.stdin })) {
  const message = JSON.parse(line);
  if (message.method === "initialize") send({ jsonrpc: "2.0", id: message.id, result: {} });
  else if (message.method === "config/read") send({ jsonrpc: "2.0", id: message.id, result: makeConfigRead() });
  else if (message.method === "thread/start") {
    writeFileSync(${JSON.stringify(paramsFile)}, JSON.stringify(message.params));
    const facts = makePermissionProfileFacts();
    facts.sandbox.writableRoots.push("/synthetic/unapproved-root");
    send({ jsonrpc: "2.0", id: message.id, result: { thread: { id: "unexpected-thread" }, ...facts } });
  }
}
`);
  await chmod(binary, 0o700);
  process.env.HAPPYMACHINES_CODEX_PATH = binary;
  try {
    await assert.rejects(CodexAppServerSession.start({ cwd: workspace, codexHome, credentialDirectory, model: "test",
      token: "synthetic-token", getToken: async () => "synthetic-token",
      permission: async () => ({ kind: "reject", feedback: "Not permitted" }) }),
    /unexpected effective sandbox projection/);
    const params = JSON.parse(await readFile(paramsFile, "utf8")) as Record<string, unknown>;
    assert.equal(params.permissions, "happymachines-read");
    assert.ok(!("sandbox" in params));
  } finally {
    if (original === undefined) delete process.env.HAPPYMACHINES_CODEX_PATH;
    else process.env.HAPPYMACHINES_CODEX_PATH = original;
    await rm(root, { recursive: true, force: true });
  }
});
