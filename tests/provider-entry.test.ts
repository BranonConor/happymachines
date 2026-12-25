import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChatGPTSignIn, ConnectionStore } from "../server/connections.js";
import { CopilotSignIn } from "../server/copilot-auth.js";
import { blocksProviderEntryRequest, saveModelProfile, selectCopilotProviderEntry, selectProviderEntry } from "../server/provider-entry.js";
import { validateProfile, type ModelProfile } from "../server/providers.js";
import type { Room } from "../server/types.js";

test("entry route blocks office mutations without blocking account setup", () => {
  for (const path of ["/api/create", "/api/retry", "/api/model-profile", "/api/model-default"]) {
    assert.equal(blocksProviderEntryRequest(true, "POST", path), true, path);
    assert.equal(blocksProviderEntryRequest(false, "POST", path), false, path);
  }
  for (const path of ["/api/provider-entry", "/api/sign-out", "/api/connections/chatgpt/start", "/api/connections/chatgpt/poll",
    "/api/connections/chatgpt/cancel", "/api/connections/copilot/start", "/api/connections/copilot/poll",
    "/api/connections/copilot/cancel", "/api/connections/disconnect", "/api/connections/storage-consent"]) {
    assert.equal(blocksProviderEntryRequest(true, "POST", path), false, path);
  }
  assert.equal(blocksProviderEntryRequest(true, "GET", "/api/copilot-models"), true);
  assert.equal(blocksProviderEntryRequest(true, "GET", "/api/connections/chatgpt/models"), false);
});

test("a sign-out during catalog validation rejects stale automatic entry", async () => {
  let generation = 0;
  let committed = false;
  const room = {
    assertProviderEntryRequired(expected = 0) { if (expected !== generation) throw new Error("The workspace was signed out during sign-in."); },
    async completeProviderEntry() { committed = true; }
  };
  await assert.rejects(selectProviderEntry(room, { async selectEntry(_id, _model, commit) {
    generation++; await commit();
  } }, { provider: "chatgpt", accountId: "a", model: "m" }), /signed out during/);
  assert.equal(committed, false);
  await assert.rejects(selectProviderEntry(room, { async selectEntry() { committed = true; } },
    { provider: "chatgpt", accountId: "a", model: "m" }), /signed out during/);
  assert.equal(committed, false);
});

test("entry route rejects unsupported and stale selections before account calls", async () => {
  const state: Room = { workspace: "/fixture", agents: [], connected: false, error: null, revision: 1, providerEntry: "required" };
  const commits: string[] = [];
  const room = {
    assertProviderEntryRequired() { if (state.providerEntry !== "required") throw new Error("Office entry is not required."); },
    async completeProviderEntry(account: string, model: string) { commits.push(`${account}:${model}`); },
  };
  const signin = { async selectEntry(_account: string, _model: string, commit: () => Promise<void>) { await commit(); } };
  for (const body of [{ provider: "copilot", accountId: "a", model: "m" },
    { provider: "chatgpt", accountId: "", model: "m" }, { provider: "chatgpt", accountId: "a", model: "" }]) {
    await assert.rejects(selectProviderEntry(room, signin, body), /Choose a supported/);
  }
  await selectProviderEntry(room, signin, { provider: "chatgpt", accountId: "a", model: "m" });
  assert.deepEqual(commits, ["a:m"]);
  state.providerEntry = "pending-entry-foundation";
  await assert.rejects(selectProviderEntry(room, signin, { provider: "chatgpt", accountId: "a", model: "m" }), /not required/);
  assert.deepEqual(commits, ["a:m"]);
});

test("saved subscription profiles validate the live account binding and ChatGPT model catalog", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-model-profile-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const credential = { id: "chatgpt-account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh",
      scopes: ["chatgpt.tokens.use.direct"], expiresAt: Date.now() + 600_000, updatedAt: 1 };
    await store.save(credential, true);
    const claudeAccount = await store.saveClaude("c".repeat(40), "Claude fixture", true);
    const signin = new ChatGPTSignIn(store, "test", async () =>
      Response.json({ models: [{ slug: "supported-model", visibility: "list" }] }));
    const profiles: ModelProfile[] = [];
    const room = { async addModelProfile(input: unknown) { profiles.push(validateProfile(input)); } };

    await saveModelProfile(room, store, signin, { id: "chatgpt-supported", kind: "openai", model: "supported-model",
      engine: "chatgpt-plan", connectionId: "chatgpt-account" });
    assert.equal(profiles[0].connectionId, "chatgpt-account");
    await assert.rejects(saveModelProfile(room, store, signin, { id: "chatgpt-unsupported", kind: "openai",
      model: "unlisted-model", engine: "chatgpt-plan", connectionId: "chatgpt-account" }), /no longer available/);
    await assert.rejects(saveModelProfile(room, store, signin, { id: "chatgpt-missing", kind: "openai",
      model: "supported-model", engine: "chatgpt-plan", connectionId: "missing-account" }), /account|plan usage/i);
    await assert.rejects(saveModelProfile(room, store, signin, { id: "claude-missing", kind: "anthropic",
      model: "claude-sonnet-4-5", engine: "claude-code", connectionId: "missing-account" }), /disconnected/);

    await saveModelProfile(room, store, signin, { id: "claude-connected", kind: "anthropic",
      model: "claude-sonnet-4-5", engine: "claude-code", connectionId: claudeAccount.id });
    assert.equal(profiles.length, 2);
    assert.equal(profiles[1].connectionId, claudeAccount.id);

    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const requestStarted = new Promise<void>(resolve => { entered = resolve; });
    const delayedSignin = new ChatGPTSignIn(store, "test", async () => {
      entered();
      await waiting;
      return Response.json({ models: [{ slug: "supported-model", visibility: "list" }] });
    });

    const pending = saveModelProfile(room, store, delayedSignin, { id: "chatgpt-raced", kind: "openai",
      model: "supported-model", engine: "chatgpt-plan", connectionId: "chatgpt-account" });
    await requestStarted;
    await store.remove("chatgpt-account");
    release();
    await assert.rejects(pending, /account changed/);
    assert.equal(profiles.length, 2, "a concurrent account change must not persist a profile");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Copilot account entry and profile save validate the selected account and catalog", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-copilot-profile-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const now = Date.now();
    const credential = { id: "copilot-account", provider: "copilot" as const, clientId: "oauth-client",
      subject: "12345", login: "fixture-user", accessToken: "fake-access-token-for-offline-tests",
      refreshToken: "fake-refresh-token-for-offline-tests", expiresAt: now + 8 * 60 * 60_000,
      refreshExpiresAt: now + 30 * 24 * 60 * 60_000, updatedAt: now };
    await store.saveCopilot(credential, true);
    let networkCalls = 0;
    let modelCalls = 0;
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client", clientSecret: "fake-secret" }, async () => {
      networkCalls++;
      throw new Error("Unexpected provider request.");
    });
    const models = async () => {
      modelCalls++;
      return [{ id: "gpt-6.1-sol", name: "GPT-6.1 Sol" }];
    };
    const profiles: ModelProfile[] = [];
    const room = {
      assertProviderEntryRequired() {},
      async completeProviderEntryProfile(input: unknown) { profiles.push(validateProfile(input)); },
      async addModelProfile(input: unknown) { profiles.push(validateProfile(input)); }
    };
    await selectCopilotProviderEntry(room, signIn, models, {
      provider: "copilot", accountId: "copilot-account", model: "gpt-6.1-sol"
    });
    await saveModelProfile(room, store, new ChatGPTSignIn(store, "fixture"), {
      id: "copilot-saved", kind: "copilot", model: "gpt-6.1-sol", engine: "github-copilot",
      connectionId: "copilot-account"
    }, signIn, models);
    await assert.rejects(selectCopilotProviderEntry(room, signIn, models, {
      provider: "copilot", accountId: "copilot-account", model: "unavailable"
    }), /no longer available/);
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    const pending = selectCopilotProviderEntry(room, signIn, async () => {
      entered();
      await waiting;
      return models();
    }, { provider: "copilot", accountId: "copilot-account", model: "gpt-6.1-sol" });
    await started;
    await store.remove("copilot-account");
    release();
    await assert.rejects(pending, /account changed/);
    assert.equal(networkCalls, 0);
    assert.equal(modelCalls, 4);
    assert.equal(profiles.length, 2);
    assert.ok(profiles.every(profile => profile.connectionId === "copilot-account"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
