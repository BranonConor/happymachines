import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { chmod, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChatGPTSignIn, ConnectionStore } from "../server/connections.js";
import { connectionAction, CONNECTION_STORAGE_POLICY } from "../server/connection-actions.js";
import { CopilotSignIn } from "../server/copilot-auth.js";
import { SdkAdapter } from "../server/sdk.js";
import { validateProfile } from "../server/providers.js";

test("entry revalidates the catalog and serializes account changes with commit", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-entry-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const credential = { id: "account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh",
      scopes: ["chatgpt.tokens.use.direct"], expiresAt: Date.now() + 600_000, updatedAt: 1 };
    await store.save(credential, true);
    let release!: () => void;
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const wait = new Promise<void>(resolve => { release = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      entered();
      await wait;
      return Response.json({ models: [{ slug: "model", visibility: "list" }] });
    });
    let commits = 0;
    const selection = signin.selectEntry("account", "model", async () => { commits++; });
    await started;
    await store.remove("account");
    release();
    await assert.rejects(selection, /account changed/);
    assert.equal(commits, 0);
    await assert.rejects(signin.selectEntry("missing", "model", async () => { commits++; }), /account|plan usage/i);
    await store.save(credential, true);
    await assert.rejects(signin.selectEntry("account", "missing", async () => { commits++; }), /no longer available/);
    await signin.selectEntry("account", "model", async () => { commits++; });
    assert.equal(commits, 1);
    await store.beginDisconnect("account");
    await assert.rejects(signin.selectEntry("account", "model", async () => { commits++; }), /being disconnected/);
    await assert.rejects(store.save(credential, true), /being disconnected/);
    await store.endDisconnect("account");
    let releaseCommit!: () => void;
    let startedCommit!: () => void;
    const committing = new Promise<void>(resolve => { startedCommit = resolve; });
    const holdCommit = new Promise<void>(resolve => { releaseCommit = resolve; });
    const selected = signin.selectEntry("account", "model", async () => {
      startedCommit();
      await holdCommit;
      commits++;
    });
    await committing;
    let disconnectStarted = false;
    const disconnect = store.beginDisconnect("account").then(() => { disconnectStarted = true; });
    await Promise.resolve();
    assert.equal(disconnectStarted, false);
    releaseCommit();
    await selected;
    await disconnect;
    assert.equal(commits, 2);
    await store.endDisconnect("account");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("cancelling an exchanging ChatGPT attempt prevents a late credential write", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-cancel-oauth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const exchanging = new Promise<void>(resolve => { entered = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      entered();
      await waiting;
      return new Response(JSON.stringify({ access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id" }));
    }, async () => ({ sub: "subject" }));
    const start = await signin.startTracked("http://127.0.0.1/callback", "client-a", undefined, true);
    const state = new URL(start.authorizeUrl).searchParams.get("state")!;
    const callback = signin.complete(new URLSearchParams({ state, code: "fake", client_id: "client" }));
    await exchanging;
    await assert.rejects(signin.cancel("client-b", start.attemptId), /not found/i);
    assert.equal((await signin.cancel("client-a", start.attemptId)).status, "cancelled");
    release();
    await assert.rejects(callback, /cancelled/i);
    assert.deepEqual(store.list(), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("supersession is limited to the same browser and selected account", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-supersede-oauth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const credential = { id: "existing", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh", scopes: ["openid"], expiresAt: 1, updatedAt: 1 };
    await store.save(credential, true);
    const signin = new ChatGPTSignIn(store, "test");
    const old = await signin.startTracked("http://127.0.0.1/callback", "browser-a", undefined, true);
    const otherBrowser = await signin.startTracked("http://127.0.0.1/callback", "browser-b", undefined, true);
    const otherAccount = await signin.startTracked("http://127.0.0.1/callback", "browser-a", "existing", true);
    const replacement = await signin.startTracked("http://127.0.0.1/callback", "browser-a", undefined, true, old.attemptId);
    await assert.rejects(signin.complete(new URLSearchParams({ state: new URL(old.authorizeUrl).searchParams.get("state")!, code: "fake" })), /state did not match/);
    assert.equal((await signin.cancel("browser-a", old.attemptId)).status, "cancelled");
    for (const unaffected of [otherBrowser, otherAccount]) {
      await assert.rejects(signin.complete(new URLSearchParams({
        state: new URL(unaffected.authorizeUrl).searchParams.get("state")!, error: "access_denied"
      })), /cancelled/);
    }
    assert.equal((await signin.cancel("browser-b", otherBrowser.attemptId)).status, "failed");
    assert.equal((await signin.cancel("browser-a", otherAccount.attemptId)).status, "failed");
    assert.equal((await signin.cancel("browser-a", replacement.attemptId)).status, "cancelled");
    assert.equal(store.get("existing")?.accessToken, "fake-access");
    await assert.rejects(signin.startTracked("http://127.0.0.1/callback", "browser-b", undefined, true, old.attemptId), /not found/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("ChatGPT polling is owner-scoped and does not cancel pending or exchanging authorization", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-poll-oauth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const exchanging = new Promise<void>(resolve => { entered = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      entered(); await waiting;
      return Response.json({ access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id" });
    }, async () => ({ sub: "subject" }));
    const start = await signin.startTracked("http://127.0.0.1/callback", "client-a");
    assert.deepEqual(await signin.poll("client-a", start.attemptId), { status: "pending" });
    await assert.rejects(signin.poll("client-b", start.attemptId), /not found/);
    const callback = signin.complete(new URLSearchParams({ state: new URL(start.authorizeUrl).searchParams.get("state")!,
      code: "fake", client_id: "client" }));
    await exchanging;
    assert.deepEqual(await signin.poll("client-a", start.attemptId), { status: "exchanging" });
    release(); await callback;
    const status = await signin.poll("client-a", start.attemptId);
    assert.equal(status.status, "completed");
    assert.equal(status.connectionId, store.list()[0].id);
    assert.doesNotMatch(JSON.stringify(status), /fake-access|fake-refresh|fake-id/);
    assert.deepEqual(await signin.poll("client-a", "missing"), { status: "unknown" });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a server restart reports an unknown attempt without modifying existing records", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-oauth-restart-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const credential = { id: "existing", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh", scopes: ["openid"], expiresAt: 1, updatedAt: 1 };
    await store.save(credential, true);
    const before = store.list();
    const prior = new ChatGPTSignIn(store, "test");
    const attempt = await prior.startTracked("http://127.0.0.1/callback", "browser", "existing", true);
    const restarted = new ChatGPTSignIn(store, "test");
    assert.deepEqual(await restarted.cancel("browser", attempt.attemptId), { status: "unknown" });
    await assert.rejects(restarted.complete(new URLSearchParams({
      state: new URL(attempt.authorizeUrl).searchParams.get("state")!, code: "fake", client_id: "client"
    })), /state did not match/);
    assert.deepEqual(store.list(), before);
    assert.equal(store.get("existing")?.accessToken, "fake-access");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("superseding an exchanging attempt prevents its late callback from saving", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-supersede-exchange-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const exchanging = new Promise<void>(resolve => { entered = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      entered();
      await waiting;
      return new Response(JSON.stringify({ access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id" }));
    }, async () => ({ sub: "subject" }));
    const old = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true);
    const callback = signin.complete(new URLSearchParams({ state: new URL(old.authorizeUrl).searchParams.get("state")!,
      code: "fake", client_id: "client" }));
    await exchanging;
    const replacement = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true, old.attemptId);
    release();
    await assert.rejects(callback, /cancelled/);
    assert.deepEqual(store.list(), []);
    assert.equal((await signin.cancel("browser", replacement.attemptId)).status, "cancelled");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("an attempt that expires during token exchange cannot commit", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const root = await mkdtemp(join(tmpdir(), "happymachines-expired-exchange-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const exchanging = new Promise<void>(resolve => { entered = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      entered();
      await waiting;
      return new Response(JSON.stringify({ access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id" }));
    }, async () => ({ sub: "subject" }));
    const attempt = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true);
    const callback = signin.complete(new URLSearchParams({ state: new URL(attempt.authorizeUrl).searchParams.get("state")!,
      code: "fake", client_id: "client" }));
    await exchanging;
    t.mock.timers.setTime(1_600_001);
    release();
    await assert.rejects(callback, /expired/);
    assert.equal((await signin.cancel("browser", attempt.attemptId)).status, "failed");
    assert.deepEqual(store.list(), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("cancellation in the rename window waits and reports the committed outcome", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-commit-oauth-"));
  const file = join(root, "connections.json");
  try {
    await new ConnectionStore(file).init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const staged = new Promise<void>(resolve => { entered = resolve; });
    const store = new ConnectionStore(file, async () => {}, async () => { entered(); await waiting; });
    await store.init();
    const signin = new ChatGPTSignIn(store, "test", async () => new Response(JSON.stringify({
      access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id"
    })), async () => ({ sub: "subject" }));
    const attempt = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true);
    const state = new URL(attempt.authorizeUrl).searchParams.get("state")!;
    const callback = signin.complete(new URLSearchParams({ state, code: "fake", client_id: "client" }));
    await staged;
    let settled = false;
    const cancellation = signin.cancel("browser", attempt.attemptId).then(result => { settled = true; return result; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(settled, false);
    release();
    await callback;
    const outcome = await cancellation;
    assert.equal(outcome.status, "completed");
    assert.equal(outcome.connectionId, store.list()[0].id);
    assert.equal((await signin.cancel("browser", attempt.attemptId)).connectionId, outcome.connectionId);
    await assert.rejects(signin.cancel("other-browser", attempt.attemptId), /not found/);
    assert.equal(store.list().length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a post-rename sync failure is reported as completed with unconfirmed durability", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-oauth-sync-"));
  const file = join(root, "connections.json");
  try {
    await new ConnectionStore(file).init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const syncing = new Promise<void>(resolve => { entered = resolve; });
    const store = new ConnectionStore(file, async () => { entered(); await waiting; throw new Error("sync failure"); });
    await store.init();
    const signin = new ChatGPTSignIn(store, "test", async () => new Response(JSON.stringify({
      access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id"
    })), async () => ({ sub: "subject" }));
    const attempt = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true);
    const callback = signin.complete(new URLSearchParams({ state: new URL(attempt.authorizeUrl).searchParams.get("state")!,
      code: "fake", client_id: "client" }));
    await syncing;
    const cancellation = signin.cancel("browser", attempt.attemptId);
    release();
    await assert.rejects(callback, /durability is unconfirmed/);
    const outcome = await cancellation;
    assert.equal(outcome.status, "completed");
    assert.match(outcome.error!, /durability is unconfirmed/);
    assert.equal(store.list().length, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a queued cancellation reports a pre-rename write failure instead of cancellation", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-oauth-staging-failure-"));
  const file = join(root, "connections.json");
  try {
    await new ConnectionStore(file).init();
    let release!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const staged = new Promise<void>(resolve => { entered = resolve; });
    const store = new ConnectionStore(file, async () => {}, async () => {
      entered();
      await waiting;
      throw new Error("synthetic staging failure");
    });
    await store.init();
    const signin = new ChatGPTSignIn(store, "test", async () => new Response(JSON.stringify({
      access_token: "fake-access", refresh_token: "fake-refresh", id_token: "fake-id"
    })), async () => ({ sub: "subject" }));
    const attempt = await signin.startTracked("http://127.0.0.1/callback", "browser", undefined, true);
    const callback = signin.complete(new URLSearchParams({ state: new URL(attempt.authorizeUrl).searchParams.get("state")!,
      code: "fake", client_id: "client" }));
    await staged;
    const cancellation = signin.cancel("browser", attempt.attemptId);
    release();
    await assert.rejects(callback, /synthetic staging failure/);
    const outcome = await cancellation;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /synthetic staging failure/);
    assert.deepEqual(store.list(), []);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("denial, wrong identity, wrong registration and failed writes retain previous credentials", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-oauth-errors-"));
  const directory = join(root, "local");
  const file = join(directory, "connections.json");
  const original = join(root, "original");
  try {
    const store = new ConnectionStore(file);
    await store.init();
    const credential = { id: "existing", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-old", refreshToken: "fake-refresh", scopes: ["openid"], expiresAt: 1, updatedAt: 1 };
    await store.save(credential, true);
    const before = await readFile(file, "utf8");
    let subject = "wrong-subject";
    const signin = new ChatGPTSignIn(store, "test", async () => new Response(JSON.stringify({
      access_token: "fake-new", refresh_token: "fake-refresh", id_token: "fake-id"
    })), async () => ({ sub: subject }));
    const start = () => signin.startTracked("http://127.0.0.1/callback", "browser", "existing", true);
    const callback = (url: string, extra: Record<string, string>) => signin.complete(new URLSearchParams({
      state: new URL(url).searchParams.get("state")!, ...extra
    }));
    const denial = await start();
    await assert.rejects(callback(denial.authorizeUrl, { error: "access_denied" }), /cancelled/);
    assert.equal((await signin.cancel("browser", denial.attemptId)).status, "failed");
    const wrongClient = await start();
    await assert.rejects(callback(wrongClient.authorizeUrl, { code: "fake", client_id: "other-client" }), /different client/);
    const wrongAccount = await start();
    await assert.rejects(callback(wrongAccount.authorizeUrl, { code: "fake", client_id: "client" }), /did not match/);
    subject = "subject";
    const writeFailure = await start();
    await rename(directory, original);
    await writeFile(directory, "not a directory");
    await assert.rejects(callback(writeFailure.authorizeUrl, { code: "fake", client_id: "client" }));
    assert.equal((await signin.cancel("browser", writeFailure.attemptId)).status, "failed");
    assert.equal(store.get("existing")?.accessToken, "fake-old");
    await rm(directory);
    await rename(original, directory);
    assert.equal(await readFile(file, "utf8"), before);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("connection API uses automatic local storage and does not claim failed saves", async () => {
  assert.deepEqual(CONNECTION_STORAGE_POLICY, { policy: "automatic-local-v1" });
  const root = await mkdtemp(join(tmpdir(), "happymachines-consent-api-"));
  const directory = join(root, "local");
  const file = join(directory, "connections.json");
  const original = join(root, "original");
  try {
    const store = new ConnectionStore(file);
    await store.init();
    const signIn = new ChatGPTSignIn(store, "test");
    const copilotSignIn = new CopilotSignIn(store, {});
    const invoke = (path: string, body: Record<string, unknown>) =>
      connectionAction(path, body, store, signIn, copilotSignIn, "http://127.0.0.1:1234");
    const claude = { token: "fake-claude-token-with-thirty-characters" };
    const before = await readFile(file, "utf8");
    await assert.rejects(invoke("/api/connections/chatgpt/start", {}), /sign-in client/i);
    await assert.rejects(invoke("/api/connections/copilot/start", { browserId: "test-browser" }), /sign-in attempt/i);
    await assert.rejects(invoke("/api/connections/copilot/start", { storageConsent: true, browserId: "invalid browser" }), /sign-in client/i);
    await assert.rejects(invoke("/api/connections/copilot/start", { storageConsent: true, browserId: "test-browser" }), /sign-in attempt/i);
    await assert.rejects(invoke("/api/connections/copilot/start", { storageConsent: true, browserId: "test-browser",
      attemptId: "11111111-1111-4111-8111-111111111111" }), /GitHub sign-in is not available\. Contact your server administrator\./);
    await assert.rejects(invoke("/api/connections/copilot/poll", { browserId: "test-browser", attemptId: "bad" }), /sign-in attempt/i);
    assert.equal(await readFile(file, "utf8"), before);
    assert.deepEqual(store.list(), []);
    const result = await invoke("/api/connections/claude/connect", claude) as { id: string };
    assert.equal(store.list()[0].storageConsentRequired, false);
    assert.equal(store.getClaude(result.id)?.storageConsent, undefined);
    const stored = JSON.parse(await readFile(file, "utf8")) as { claudeCredentials: { token: string; storageConsent?: string }[] };
    assert.equal(stored.claudeCredentials[0].token, claude.token);
    assert.equal(stored.claudeCredentials[0].storageConsent, undefined);
    const start = await invoke("/api/connections/chatgpt/start", { browserId: "test-browser" }) as { authorizeUrl: string; attemptId: string };
    assert.equal(new URL(start.authorizeUrl).searchParams.get("redirect_uri"), "http://127.0.0.1:1234/auth/openai/callback");
    await assert.rejects(invoke("/api/connections/chatgpt/cancel", { browserId: "other-browser", attemptId: start.attemptId }), /not found/);
    assert.deepEqual(await invoke("/api/connections/chatgpt/cancel", { browserId: "test-browser", attemptId: start.attemptId }), { status: "cancelled" });
    const saved = await readFile(file, "utf8");
    await rename(directory, original);
    await writeFile(directory, "not a directory");
    await assert.rejects(invoke("/api/connections/storage-consent", { id: result.id, provider: "claude", storageConsent: true }));
    await assert.rejects(invoke("/api/connections/claude/connect", { token: "another-fake-claude-token-with-thirty-characters", storageConsent: true }));
    assert.equal(store.list().length, 1);
    await rm(directory);
    await rename(original, directory);
    assert.equal(await readFile(file, "utf8"), saved);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("server startup and OAuth callback do not select a default model profile", async () => {
  const source = await readFile(new URL("../server/main.ts", import.meta.url), "utf8");
  const startup = source.slice(0, source.indexOf("const server = createServer"));
  const callback = source.slice(source.indexOf('if (url.pathname === "/auth/openai/callback"'),
    source.indexOf('if (url.pathname === "/" && request.method === "GET")'));
  assert.ok(callback.includes("await chatGPTSignIn.complete(url.searchParams)"));
  assert.match(callback, /Sign-in checks continue automatically in HappyMachines/);
  assert.doesNotMatch(callback, /select it as an agent engine/);
  for (const section of [startup, callback]) {
    assert.doesNotMatch(section, /chooseDefaultModelProfile|addModelProfile|useFirstChatGPTAccountForNewAgents|adapter\.probe/);
  }
});

test("legacy credentials refresh without fabricating historical consent", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-consent-"));
  const file = join(root, "connections.json");
  const legacy = { id: "legacy", provider: "chatgpt" as const, clientId: "client", subject: "subject",
    idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh",
    scopes: ["openid", "chatgpt.tokens.use.direct"], expiresAt: 0, updatedAt: 1 };
  const claude = { id: "legacy-claude", provider: "claude", token: "fake-claude", label: "Existing Claude", updatedAt: 1 };
  const contents = JSON.stringify({ hostId: "legacy-host", credentials: [legacy], claudeCredentials: [claude] });
  try {
    await writeFile(file, contents);
    const store = new ConnectionStore(file);
    await store.init();
    assert.deepEqual(store.list().map(item => item.storageConsentRequired), [false, false]);
    assert.equal(await readFile(file, "utf8"), contents);
    let calls = 0;
    const signin = new ChatGPTSignIn(store, "test", async () => {
      calls++;
      return new Response(JSON.stringify({ access_token: "fake-new-access", refresh_token: "fake-new-refresh" }), { status: 200 });
    });
    await assert.rejects(store.allowStorage(legacy.id, "chatgpt", false), /storage consent is required/i);
    await assert.rejects(store.allowStorage("missing", "chatgpt", true), /not found/);
    assert.equal(await readFile(file, "utf8"), contents);
    assert.equal(await signin.planAccessToken(legacy.id), "fake-new-access");
    assert.equal(calls, 1);
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.get(legacy.id)?.refreshToken, "fake-new-refresh");
    assert.equal(reopened.getClaude(claude.id)?.token, claude.token);
    assert.deepEqual(reopened.list().map(item => item.storageConsentRequired), [false, false]);
    assert.equal(reopened.get(legacy.id)?.storageConsent, undefined);
    assert.equal(reopened.getClaude(claude.id)?.storageConsent, undefined);
    assert.doesNotMatch(JSON.stringify(reopened.list()), /fake-(?:new-|claude|id|access|refresh)/);
    await reopened.allowStorage(claude.id, "claude", true);
    const final = new ConnectionStore(file);
    await final.init();
    assert.equal(final.getClaude(claude.id)?.token, claude.token);
    assert.deepEqual(final.list().map(item => item.storageConsentRequired), [false, false]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("OAuth attempts reject stale states and do not fabricate storage consent", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-consent-oauth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let calls = 0;
    const signin = new ChatGPTSignIn(store, "test", async () => {
      calls++;
      return new Response(JSON.stringify({ access_token: "fake-access", refresh_token: "fake-refresh",
        id_token: "fake-id", scope: "openid" }), { status: 200 });
    }, async () => ({ sub: "subject" }));
    const attempt = new URL(signin.start("http://127.0.0.1/callback"));
    await assert.rejects(signin.complete(new URLSearchParams({ state: "different-state", code: "fake", client_id: "client" })), /state did not match/);
    assert.equal(calls, 0);
    await signin.complete(new URLSearchParams({ state: attempt.searchParams.get("state")!, code: "fake", client_id: "client" }));
    assert.equal(calls, 1);
    assert.equal(store.list()[0].storageConsentRequired, false);
    assert.equal(store.get(store.list()[0].id)?.storageConsent, undefined);
    await assert.rejects(signin.complete(new URLSearchParams({ state: attempt.searchParams.get("state")!, code: "fake", client_id: "client" })), /state did not match/);
    assert.equal(calls, 1);
    const saved = await readFile(join(root, "connections.json"), "utf8");
    const cancelled = new URL(signin.start("http://127.0.0.1/callback", store.list()[0].id, true));
    await assert.rejects(signin.complete(new URLSearchParams({ state: cancelled.searchParams.get("state")!, error: "access_denied" })), /cancelled/);
    assert.equal(calls, 1);
    assert.equal(await readFile(join(root, "connections.json"), "utf8"), saved);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("initializing an existing legacy connection file preserves its bytes and hardens permissions", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-legacy-connections-"));
  const directory = join(root, "local");
  const file = join(directory, "connections.json");
  const legacy = `{
  "hostId": "urn:uuid:existing-host",
  "credentials": [{
    "id": "legacy-account", "provider": "chatgpt", "clientId": "client", "subject": "subject",
    "idToken": "fake-id", "accessToken": "fake-access", "refreshToken": "fake-refresh",
    "scopes": ["openid"], "expiresAt": 123, "updatedAt": 100
  }]
}
`;
  try {
    await mkdir(directory);
    await writeFile(file, legacy);
    await chmod(directory, 0o755);
    await chmod(file, 0o644);
    const store = new ConnectionStore(file);
    await store.init();
    await store.init();
    const restored = new ConnectionStore(file);
    await restored.init();
    assert.equal(await readFile(file, "utf8"), legacy);
    assert.equal(restored.hostId(), "urn:uuid:existing-host");
    assert.equal(restored.get("legacy-account")?.refreshToken, "fake-refresh");
    if (process.platform !== "win32") {
      assert.equal((await stat(directory)).mode & 0o777, 0o700);
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    }
    const claude = await restored.saveClaude("fake-claude-token", undefined, true);
    const updated = await readFile(file, "utf8");
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(await readFile(file, "utf8"), updated);
    assert.equal(reopened.hostId(), "urn:uuid:existing-host");
    assert.equal(reopened.get("legacy-account")?.refreshToken, "fake-refresh");
    assert.equal(reopened.getClaude(claude.id)?.token, "fake-claude-token");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("initializing a missing connection file persists a stable host ID", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-new-connections-"));
  const file = join(root, "local", "connections.json");
  try {
    const store = new ConnectionStore(file);
    await store.init();
    const initial = await readFile(file, "utf8");
    assert.equal(JSON.parse(initial).hostId, store.hostId());
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.hostId(), store.hostId());
    assert.equal(await readFile(file, "utf8"), initial);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("initializing an unreadable connection file reports an error without replacing it", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-invalid-connections-"));
  const file = join(root, "connections.json");
  const invalid = "{ not valid json";
  try {
    await writeFile(file, invalid);
    await assert.rejects(new ConnectionStore(file).init(), /unreadable; refusing to replace/);
    assert.equal(await readFile(file, "utf8"), invalid);
    const invalidShape = JSON.stringify({ hostId: "existing", credentials: null });
    await writeFile(file, invalidShape);
    await assert.rejects(new ConnectionStore(file).init(), /unreadable; refusing to replace/);
    assert.equal(await readFile(file, "utf8"), invalidShape);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("provider vault persists credentials privately while exposing only public connection metadata", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-connections-"));
  const file = join(root, ".local", "connections.json");
  try {
    const store = new ConnectionStore(file);
    await store.init();
    const claude = await store.saveClaude("claude-oauth-secret-token-value", undefined, true);
    assert.equal(claude.provider, "claude");
    assert.equal(JSON.stringify(store.list()).includes("claude-oauth-secret"), false);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(join(root, ".local"))).mode & 0o777, 0o700);

    const restored = new ConnectionStore(file);
    await restored.init();
    assert.equal(restored.getClaude(claude.id)?.token, "claude-oauth-secret-token-value");
    await restored.remove(claude.id);
    assert.deepEqual(restored.list(), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("ChatGPT sign-in creates PKCE state and only accounts with plan scope yield inference tokens", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-chatgpt-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const signin = new ChatGPTSignIn(store, "HappyMachines");
    const authorization = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback", undefined, true));
    assert.equal(authorization.searchParams.get("response_type"), "code");
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorization.searchParams.get("code_challenge"));
    assert.ok(authorization.searchParams.get("state"));
    assert.ok(authorization.searchParams.get("nonce"));
    assert.match(authorization.searchParams.get("scope") ?? "", /chatgpt\.tokens\.use\.direct/);

    const base = { id: "openai-account", provider: "chatgpt" as const, clientId: "client-id", subject: "subject",
      idToken: "id-token", accessToken: "openai-access-secret", refreshToken: "refresh-secret",
      scopes: ["openid", "chatgpt.tokens.use.direct"], expiresAt: Date.now() + 3_600_000, updatedAt: Date.now() };
    await store.save(base, true);
    assert.equal(await signin.planAccessToken(base.id), "openai-access-secret");
    assert.equal(JSON.stringify(store.list()).includes("openai-access-secret"), false);
    await store.save({ ...base, id: "signin-only", scopes: ["openid"] }, true);
    await assert.rejects(signin.planAccessToken("signin-only"), /did not grant plan usage/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("ChatGPT OAuth callback exchanges the matching PKCE state and stores a verified public account", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-chatgpt-oauth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    let expectedChallenge = "";
    let verifiedNonce = "";
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/oauth/token")) {
        const form = new URLSearchParams(String(init?.body ?? ""));
        assert.equal(form.get("grant_type"), "authorization_code");
        assert.equal(form.get("redirect_uri"), "http://127.0.0.1:4173/auth/openai/callback");
        assert.equal(createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url"), expectedChallenge);
        return new Response(JSON.stringify({ access_token: "private-access-token", refresh_token: "private-refresh-token",
          id_token: "signed-id-token", scope: "openid profile offline_access chatgpt.tokens.use.direct", expires_in: 3600 }),
        { status: 200, headers: { "content-type": "application/json" } });
      }
      assert.equal(url.pathname, "/v1/models");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer private-access-token");
      return new Response(JSON.stringify({ models: [
        { slug: "gpt-plan", display_name: "Plan model", visibility: "list" },
        { slug: "hidden", display_name: "Hidden model", visibility: "hidden" }
      ] }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const signin = new ChatGPTSignIn(store, "HappyMachines", fetcher, async (token, clientId, nonce) => {
      assert.equal(token, "signed-id-token");
      assert.equal(clientId, "registered-client");
      verifiedNonce = nonce;
      return { sub: "chatgpt-subject", email: "person@example.test", name: "Example", nonce };
    });
    const authorize = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback", undefined, true));
    expectedChallenge = authorize.searchParams.get("code_challenge")!;
    const nonce = authorize.searchParams.get("nonce")!;
    await signin.complete(new URLSearchParams({ state: authorize.searchParams.get("state")!, code: "one-time-code",
      client_id: "registered-client" }));
    assert.equal(verifiedNonce, nonce);
    const [account] = store.list();
    assert.equal(account.provider, "chatgpt");
    assert.equal(account.label, "person@example.test");
    assert.equal(account.email, "person@example.test");
    assert.equal(account.name, "Example");
    assert.equal(account.planUsage, true);
    assert.equal(JSON.stringify(store.list()).includes("private-access-token"), false);
    assert.deepEqual(await signin.models(account.id), [{ id: "gpt-plan", name: "Plan model" }]);
    const reconnect = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback", account.id, true));
    assert.equal(reconnect.searchParams.get("client_id"), "registered-client");
    assert.equal(reconnect.searchParams.get("id_token_hint"), "signed-id-token");
    assert.equal(reconnect.searchParams.get("login_hint"), "person@example.test");
    assert.equal(store.list().length, 1, "continuing with a saved identity must not create another connection");
    await assert.rejects(signin.complete(new URLSearchParams({ state: authorize.searchParams.get("state")!, code: "replay",
      client_id: "registered-client" })), /expired or state did not match/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("ChatGPT refresh is single-flight and disconnect revokes the rotated refresh token", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-chatgpt-refresh-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const credential = { id: "refresh-account", provider: "chatgpt" as const, clientId: "client-id", subject: "subject",
      idToken: "id-token", accessToken: "expired-access", refreshToken: "old-refresh",
      scopes: ["openid", "chatgpt.tokens.use.direct"], expiresAt: Date.now() - 1, updatedAt: Date.now() };
    await store.save(credential, true);
    let refreshCalls = 0;
    let revokedToken = "";
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/oauth/token")) {
        refreshCalls++;
        assert.equal(new URLSearchParams(String(init?.body ?? "")).get("refresh_token"), "old-refresh");
        await new Promise(resolve => setTimeout(resolve, 20));
        return new Response(JSON.stringify({ access_token: "rotated-access", refresh_token: "rotated-refresh",
          scope: "openid chatgpt.tokens.use.direct", expires_in: 3600 }), { status: 200 });
      }
      if (url.pathname.endsWith("/.well-known/openid-configuration")) {
        return new Response(JSON.stringify({ revocation_endpoint: "https://auth.openai.com/revoke" }), { status: 200 });
      }
      revokedToken = new URLSearchParams(String(init?.body ?? "")).get("token") ?? "";
      return new Response(null, { status: 200 });
    };
    const signin = new ChatGPTSignIn(store, "HappyMachines", fetcher, async () => ({ sub: "subject" }));
    const second = new ChatGPTSignIn(store, "HappyMachines", fetcher);
    assert.deepEqual(await Promise.all([signin.accessToken(credential.id), second.accessToken(credential.id)]),
      ["rotated-access", "rotated-access"]);
    assert.equal(refreshCalls, 1);
    assert.equal(await signin.revoke(credential.id), true);
    assert.equal(revokedToken, "rotated-refresh");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed credential mutations preserve memory and disk and do not poison later writes", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-connection-failure-"));
  const directory = join(root, "local");
  const file = join(directory, "connections.json");
  const original = join(root, "original");
  const credential = { id: "account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
    idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh", scopes: ["openid"],
    expiresAt: 123, updatedAt: 100 };
  try {
    const store = new ConnectionStore(file);
    await store.init();
    await store.save(credential, true);
    const claude = await store.saveClaude("fake-existing-claude-token", undefined, true);
    const before = await readFile(file, "utf8");
    const beforeList = store.list();
    await rename(directory, original);
    await writeFile(directory, "not a directory");
    await assert.rejects(store.save({ ...credential, accessToken: "fake-unsaved" }));
    await assert.rejects(store.save({ ...credential, id: "fake-unsaved-account" }, true));
    await assert.rejects(store.saveClaude("fake-new-claude-token", undefined, true));
    await assert.rejects(store.remove(claude.id));
    await assert.rejects(store.remove(credential.id));
    assert.deepEqual(store.list(), beforeList);
    assert.equal(store.get(credential.id)?.accessToken, "fake-access");
    assert.equal(store.getClaude(claude.id)?.token, "fake-existing-claude-token");
    await rm(directory);
    await rename(original, directory);
    assert.equal(await readFile(file, "utf8"), before);
    await store.save({ ...credential, accessToken: "fake-saved" });
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.get(credential.id)?.accessToken, "fake-saved");
    assert.equal(reopened.getClaude(claude.id)?.token, "fake-existing-claude-token");
    assert.deepEqual(reopened.list(), store.list());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("save snapshots credential fields at invocation before queued writes", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-connection-snapshot-"));
  const file = join(root, "connections.json");
  try {
    const store = new ConnectionStore(file);
    await store.init();
    const credential = { id: "original-account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
      idToken: "fake-id", accessToken: "fake-original", refreshToken: "fake-refresh", scopes: ["openid"],
      expiresAt: 123, updatedAt: 100 };
    const save = store.save(credential, true);
    credential.id = "changed-account";
    credential.accessToken = "fake-changed";
    credential.scopes.push("changed-scope");
    await save;
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.get("changed-account"), undefined);
    assert.equal(reopened.get("original-account")?.accessToken, "fake-original");
    assert.deepEqual(reopened.get("original-account")?.scopes, ["openid"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("queued writes use committed snapshots and report post-rename sync failures honestly", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-connection-queue-"));
  const file = join(root, "connections.json");
  const credential = { id: "account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
    idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh", scopes: ["openid"],
    expiresAt: 123, updatedAt: 100 };
  try {
    await new ConnectionStore(file).init();
    let syncs = 0;
    const store = new ConnectionStore(file, async () => {
      if (++syncs === 1) throw new Error("injected directory sync failure");
    });
    await store.init();
    const first = store.save(credential, true);
    const second = store.saveClaude("fake-queued-claude-token", undefined, true);
    const third = store.save({ ...credential, id: "second-account" }, true);
    await assert.rejects(first, /file was replaced.*durability is unconfirmed/);
    const [claude] = await Promise.all([second, third]);
    assert.equal(store.get(credential.id)?.accessToken, "fake-access");
    assert.equal(store.getClaude(claude.id)?.token, "fake-queued-claude-token");
    assert.equal(store.get("second-account")?.subject, "subject");
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.deepEqual(reopened.list(), store.list());
    assert.equal(reopened.getClaude(claude.id)?.token, "fake-queued-claude-token");
    assert.equal(syncs, 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed refresh leaves the existing credential unchanged and permits retry", async () => {
  const root = await mkdtemp(join(tmpdir(), "happymachines-refresh-failure-"));
  const directory = join(root, "local");
  const file = join(directory, "connections.json");
  const original = join(root, "original");
  const credential = { id: "account", provider: "chatgpt" as const, clientId: "client", subject: "subject",
    idToken: "fake-id", accessToken: "fake-access", refreshToken: "fake-refresh",
    scopes: ["openid", "chatgpt.tokens.use.direct"], expiresAt: 0, updatedAt: 100 };
  try {
    const store = new ConnectionStore(file);
    await store.init();
    await store.save(credential, true);
    const retrieved = store.get(credential.id)!;
    retrieved.accessToken = "fake-mutated";
    retrieved.scopes.push("fake-scope");
    assert.equal(store.get(credential.id)?.accessToken, "fake-access");
    assert.deepEqual(store.get(credential.id)?.scopes, credential.scopes);
    const signin = new ChatGPTSignIn(store, "test", async () => new Response(JSON.stringify({
      access_token: "fake-rotated-access", refresh_token: "fake-rotated-refresh", expires_in: 3600
    }), { status: 200 }));
    await rename(directory, original);
    await writeFile(directory, "not a directory");
    await assert.rejects(signin.accessToken(credential.id));
    assert.deepEqual(store.get(credential.id), credential);
    await rm(directory);
    await rename(original, directory);
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.deepEqual(reopened.get(credential.id), credential);
    assert.equal(await signin.accessToken(credential.id), "fake-rotated-access");
    const afterRetry = new ConnectionStore(file);
    await afterRetry.init();
    assert.equal(afterRetry.get(credential.id)?.refreshToken, "fake-rotated-refresh");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
