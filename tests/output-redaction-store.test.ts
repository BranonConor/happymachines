import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ChatGPTSignIn, ConnectionStore } from "../server/connections.js";
import { CopilotSignIn } from "../server/copilot-auth.js";
import { OUTPUT_REDACTION_UNAVAILABLE } from "../server/output-redaction.js";

const chat = (id: string) => ({ id, provider: "chatgpt" as const, clientId: "client", subject: id,
  idToken: `${id}-id-canary`, accessToken: `${id}-access-canary`, refreshToken: `${id}-refresh-canary`,
  scopes: ["chatgpt.tokens.use.direct"], expiresAt: 0, updatedAt: 1 });
const copilot = (id: string) => ({ id, provider: "copilot" as const, clientId: "client", subject: id, login: id,
  accessToken: `${id}-access-canary`, refreshToken: `${id}-refresh-canary`,
  expiresAt: 0, refreshExpiresAt: 100_000, updatedAt: 1 });

test("all six secret categories across accounts load privately and retired values survive removal until restart", async () => {
  const root = await mkdtemp(join(tmpdir(), "redaction-store-"));
  try {
    const file = join(root, "connections.json");
    const store = new ConnectionStore(file);
    await store.init();
    const literals: string[] = [];
    for (const id of ["one", "two"]) {
      const c = chat(`chat-${id}`);
      const p = copilot(`copilot-${id}`);
      const token = `claude-${id}-canary`;
      await store.save(c, true);
      await store.saveCopilot(p, true);
      await store.saveClaude(token, "Claude fixture", true);
      literals.push(c.idToken, c.accessToken, c.refreshToken, p.accessToken, p.refreshToken, token);
    }
    const reopened = new ConnectionStore(file);
    await reopened.init();
    for (const value of literals) {
      assert.equal(reopened.outputRedactor.redact(`echo: ${value}`), "echo: [redacted]");
      assert.ok(!JSON.stringify(reopened.list()).includes(value));
      assert.ok(!JSON.stringify(reopened.outputRedactor).includes(value));
    }
    for (const item of reopened.list()) await reopened.remove(item.id);
    for (const value of literals) assert.equal(reopened.outputRedactor.redact(value), "[redacted]");
    const restarted = new ConnectionStore(file);
    await restarted.init();
    assert.equal(restarted.outputRedactor.redact(literals[0]!), literals[0], "retired literals are not persisted");
    assert.ok(!JSON.stringify(restarted.list()).includes("canary"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("candidate registration precedes held and failed writes and covers both sides of rename", async () => {
  const root = await mkdtemp(join(tmpdir(), "redaction-commit-"));
  try {
    const file = join(root, "connections.json");
    const initial = new ConnectionStore(file);
    await initial.init();
    await initial.save(chat("previous"), true);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    const before = new ConnectionStore(file, async () => {}, async () => {
      started();
      await gate;
      throw new Error("synthetic pre-rename failure");
    });
    await before.init();
    const saving = before.save(chat("candidate"), true);
    await entered;
    assert.equal(before.get("candidate"), undefined);
    for (const token of ["candidate-id-canary", "candidate-access-canary", "candidate-refresh-canary"]) {
      assert.equal(before.outputRedactor.redact(token), "[redacted]");
    }
    release();
    await assert.rejects(saving, /pre-rename failure/);
    assert.equal(before.outputRedactor.redact("candidate-access-canary/previous-access-canary"), "[redacted]/[redacted]");
    assert.ok(!(await readFile(file, "utf8")).includes("candidate"));

    const after = new ConnectionStore(file, async () => { throw new Error("synthetic sync failure"); });
    await after.init();
    await assert.rejects(after.save(chat("after-rename"), true), /durability is unconfirmed/);
    assert.equal(after.get("after-rename")?.accessToken, "after-rename-access-canary");
    assert.equal(after.outputRedactor.redact("after-rename-access-canary/previous-access-canary"), "[redacted]/[redacted]");
    await assert.rejects(before.saveClaude("failed-claude-canary"), /pre-rename failure/);
    assert.equal(before.outputRedactor.redact("failed-claude-canary"), "[redacted]");
    await assert.rejects(before.saveCopilot(copilot("failed-copilot")), /pre-rename failure/);
    assert.equal(before.outputRedactor.redact("failed-copilot-refresh-canary"), "[redacted]");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("ChatGPT candidates are registered before a token-bearing verifier can fail", async () => {
  const root = await mkdtemp(join(tmpdir(), "redaction-verifier-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const signIn = new ChatGPTSignIn(store, "fixture", async () => Response.json({
      access_token: "verifier-access-canary", refresh_token: "verifier-refresh-canary", id_token: "verifier-id-canary",
    }), async token => {
      assert.equal(store.outputRedactor.redact(token), "[redacted]");
      assert.equal(store.outputRedactor.redact("verifier-access-canary/verifier-refresh-canary"), "[redacted]/[redacted]");
      throw new Error(`synthetic verifier error ${token}`);
    });
    const attempt = await signIn.startTracked("http://127.0.0.1/callback", "owner", undefined, true);
    await assert.rejects(signIn.complete(new URLSearchParams({
      state: new URL(attempt.authorizeUrl).searchParams.get("state")!, client_id: "fixture-client", code: "fixture",
    })), error => {
      assert.ok(error instanceof Error);
      assert.equal(store.outputRedactor.redact(error.message), "synthetic verifier error [redacted]");
      return true;
    });
    assert.deepEqual(store.list(), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("over-limit initialization and saves surface a fixed error and never commit the oversized candidate", async () => {
  const root = await mkdtemp(join(tmpdir(), "redaction-capacity-"));
  try {
    const file = join(root, "connections.json");
    const contents = JSON.stringify({ hostId: "fixture", credentials: [], claudeCredentials: [
      { id: "oversized", provider: "claude", token: "x".repeat(64 * 1024 + 1), updatedAt: 1 },
    ] });
    await writeFile(file, contents);
    await assert.rejects(new ConnectionStore(file).init(), { message: OUTPUT_REDACTION_UNAVAILABLE });
    assert.equal(await readFile(file, "utf8"), contents);
    const freshFile = join(root, "fresh.json");
    const store = new ConnectionStore(freshFile);
    await store.init();
    await assert.rejects(store.saveClaude("y".repeat(64 * 1024 + 1), undefined, true),
      { message: OUTPUT_REDACTION_UNAVAILABLE });
    assert.deepEqual(store.list(), []);
    assert.equal(store.outputRedactor.redact("anything"), OUTPUT_REDACTION_UNAVAILABLE);
    assert.ok(!(await readFile(freshFile, "utf8")).includes("yyyy"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("failed refresh saves retain both old and newly issued ChatGPT and Copilot literals", async () => {
  for (const phase of ["before-rename", "after-rename"] as const) {
    const root = await mkdtemp(join(tmpdir(), "redaction-refresh-failure-"));
    try {
      const file = join(root, "connections.json");
      const initial = new ConnectionStore(file);
      await initial.init();
      await initial.save(chat("chat"), true);
      await initial.saveCopilot({ ...copilot("copilot"), refreshExpiresAt: Date.now() + 100_000 }, true);
      const failing = new ConnectionStore(file,
        async () => { if (phase === "after-rename") throw new Error("synthetic post-rename failure"); },
        async () => { if (phase === "before-rename") throw new Error("synthetic pre-rename failure"); });
      await failing.init();
      const chatTokens = { access_token: "new-chat-access-canary", refresh_token: "new-chat-refresh-canary", id_token: "new-chat-id-canary" };
      const chatSignIn = new ChatGPTSignIn(failing, "fixture", async () => Response.json(chatTokens));
      await assert.rejects(chatSignIn.accessToken("chat"), /synthetic|durability/);
      const copilotTokens = { access_token: "new-copilot-access-canary", refresh_token: "new-copilot-refresh-canary",
        expires_in: 28_800, refresh_token_expires_in: 15_768_000 };
      const copilotSignIn = new CopilotSignIn(failing, { clientId: "fixture" }, async () => Response.json(copilotTokens));
      await assert.rejects(copilotSignIn.accessToken("copilot"), /synthetic|durability/);
      for (const token of ["chat-id-canary", "chat-access-canary", "chat-refresh-canary",
        "copilot-access-canary", "copilot-refresh-canary", ...Object.values(chatTokens),
        copilotTokens.access_token, copilotTokens.refresh_token]) {
        assert.equal(failing.outputRedactor.redact(token), "[redacted]");
      }
    } finally { await rm(root, { recursive: true, force: true }); }
  }
});
