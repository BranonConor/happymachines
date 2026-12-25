import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ClaudeApiAccounts } from "../server/claude-api.js";
import { ConnectionStore } from "../server/connections.js";
import { saveModelProfile, selectClaudeProviderEntry } from "../server/provider-entry.js";
import { ChatGPTSignIn } from "../server/connections.js";
import { claudeDisconnectMessage } from "../agent-inc-live/src/provider-disconnect.js";

test("Claude disconnect guidance distinguishes legacy tokens from API keys", () => {
  assert.match(claudeDisconnectMessage(true), /Claude setup token.*Claude account Settings/);
  assert.doesNotMatch(claudeDisconnectMessage(true), /API key|Anthropic Console/);
  assert.match(claudeDisconnectMessage(false), /API key.*Anthropic Console/);
});

test("Claude API key validates catalog, persists privately and revalidates entry", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-api-"));
  const key = `sk-ant-api-${"fixture".repeat(8)}`;
  try {
    const file = join(root, "credentials.json");
    const store = new ConnectionStore(file);
    await store.init();
    const calls: string[] = [];
    const accounts = new ClaudeApiAccounts(store, async (input, init) => {
      assert.equal(new Headers(init?.headers).get("x-api-key"), key);
      assert.equal(init?.redirect, "error");
      const url = new URL(String(input));
      calls.push(url.searchParams.get("after_id") ?? "");
      return Response.json(url.searchParams.has("after_id") ?
        { data: [{ id: "model-b", display_name: "Model B" }], has_more: false, last_id: "model-b" } :
        { data: [{ id: "model-a", display_name: "Model A" }], has_more: true, last_id: "model-a" });
    });
    const account = await accounts.connect(key, "Fixture");
    assert.equal(JSON.stringify(account).includes(key), false);
    assert.equal(JSON.stringify(store.list()).includes(key), false);
    assert.equal(store.outputRedactor.redact(key), "[redacted]");
    assert.equal(store.getClaude(account.id)?.auth, "api-key");
    assert.equal((await readFile(file, "utf8")).includes(key), true);
    assert.deepEqual(await accounts.models(account.id), [{ id: "model-a", name: "Model A" }, { id: "model-b", name: "Model B" }]);
    const commits: unknown[] = [];
    const room = { assertProviderEntryRequired() {}, async completeProviderEntryProfile(profile: unknown) { commits.push(profile); } };
    await assert.rejects(selectClaudeProviderEntry(room, accounts, { provider: "claude", accountId: account.id, model: "missing" }), /no longer available/);
    await selectClaudeProviderEntry(room, accounts, { provider: "claude", accountId: account.id, model: "model-b" });
    assert.equal(commits.length, 1);
    const saved: unknown[] = [];
    await saveModelProfile({ async addModelProfile(profile) { saved.push(profile); } }, store,
      new ChatGPTSignIn(store, "fixture"), { id: "claude-profile", kind: "anthropic",
        engine: "claude-code", connectionId: account.id, model: "model-a" }, undefined, undefined, accounts);
    assert.equal(saved.length, 1);
    assert.equal(calls.length, 10);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Claude API failure and disconnect races cannot create or select an account", async t => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-api-race-"));
  const key = `sk-ant-api-${"fixture".repeat(8)}`;
  try {
    const store = new ConnectionStore(join(root, "credentials.json"));
    await store.init();
    const denied = new ClaudeApiAccounts(store, async () => Response.json({ error: { message: key } }, { status: 401 }));
    await assert.rejects(denied.connect(key, "Fixture"), error => error instanceof Error && !error.message.includes(key));
    assert.deepEqual(store.list(), []);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Promise<void>(resolve => { started = resolve; });
    let delayed = false;
    const accounts = new ClaudeApiAccounts(store, async () => {
      if (delayed) { started(); await gate; }
      return Response.json({ data: [{ id: "model-a", display_name: "Model A" }], has_more: false });
    });

    await t.test("disconnect aborts direct catalog, selection, and reconnect pagination", async () => {
      for (const kind of ["models", "select", "connect"] as const) {
        const root = await mkdtemp(join(tmpdir(), "hm-claude-catalog-cancel-"));
        const key = `sk-ant-api-${"fixture".repeat(8)}`;
        try {
          const store = new ConnectionStore(join(root, "credentials.json"));
          await store.init();
          let delay = false;
          let calls = 0;
          let release!: () => void;
          let started!: () => void;
          const gate = new Promise<void>(resolve => { release = resolve; });
          const waiting = new Promise<void>(resolve => { started = resolve; });
          const accounts = new ClaudeApiAccounts(store, async () => {
            if (delay) { calls++; started(); await gate; return Response.json({
              data: [{ id: "model-a", display_name: "Model A" }], has_more: true, last_id: "model-a" }); }
            return Response.json({ data: [{ id: "model-a", display_name: "Model A" }], has_more: false });
          });
          const account = await accounts.connect(key, "Fixture");
          delay = true;
          const pending = kind === "models" ? accounts.models(account.id) : kind === "select"
            ? accounts.select(account.id, "model-a", async () => assert.fail("must not commit"))
            : accounts.connect(key, "Fixture");
          await waiting;
          await store.beginDisconnect(account.id);
          accounts.cancel(account.id);
          await assert.rejects(pending, /changed/);
          release();
          await new Promise(resolve => setImmediate(resolve));
          assert.equal(calls, 1, `${kind} must not request page two`);
          await store.endDisconnect(account.id);
        } finally { await rm(root, { recursive: true, force: true }); }
      }
    });
    const account = await accounts.connect(key, "Fixture");
    delayed = true;
    let committed = false;
    const selection = accounts.select(account.id, "model-a", async () => { committed = true; });
    await waiting;
    await store.beginDisconnect(account.id);
    await store.remove(account.id);
    await store.endDisconnect(account.id);
    release();
    await assert.rejects(selection, /changed/);
    assert.equal(committed, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});
