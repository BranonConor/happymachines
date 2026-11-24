import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexAppServerSession } from "../server/codex.js";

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
      const timeout = setTimeout(() => { off(); reject(new Error("Codex test turn timed out.")); }, 10_000);
      const off = session.onEvent(event => {
        if (event.type === "assistant.message_delta") answer += event.data.deltaContent;
        if (event.type === "session.error") { clearTimeout(timeout); off(); reject(new Error(event.data.message)); }
        if (event.type === "session.idle") {
          clearTimeout(timeout); off();
          try { assert.equal(answer, expected); resolve(); } catch (error) { reject(error); }
        }
      });
    });
    const first = completed("Codex turn 1");
    await session.send("first turn");
    await first;
    const newRepository = join(root, "new-repository");
    await mkdir(newRepository);
    await session.setWorkingDirectory(newRepository);
    const second = completed("Codex turn 1");
    await session.send("resumed turn");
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
