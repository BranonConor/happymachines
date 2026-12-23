import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ChatGPTSignIn, ConnectionStore } from "../server/connections.js";

const credential = { id: "account-a", provider: "chatgpt" as const, clientId: "client-a", subject: "subject-a",
  email: "a@example.test", idToken: "secret-id-a", accessToken: "secret-access-a", refreshToken: "secret-refresh-a",
  scopes: ["chatgpt.tokens.use.direct"], expiresAt: 0, updatedAt: 1 };
const other = { ...credential, id: "account-b", clientId: "client-b", subject: "subject-b",
  idToken: "secret-id-b", accessToken: "secret-access-b", refreshToken: "secret-refresh-b" };
const callback = (url: string) => new URLSearchParams({ state: new URL(url).searchParams.get("state")!, code: "fake" });

test("disconnect retains only selected registration and reconnect validates its identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-registration-"));
  try {
    const file = join(root, "connections.json");
    const store = new ConnectionStore(file);
    await store.init();
    await store.save(credential, true);
    await store.save(other, true);
    const signin = new ChatGPTSignIn(store, "test", async () => Response.json({
      access_token: "new-access", refresh_token: "new-refresh", id_token: "new-id"
    }), async token => ({ sub: token === "new-id" ? "subject-a" : "wrong" }));
    const stale = await signin.startTracked("http://127.0.0.1/auth/openai/callback", "one", credential.id, true);
    await store.beginDisconnect(credential.id);
    await assert.rejects(signin.startTracked("http://127.0.0.1/auth/openai/callback", "two", credential.id, true), /being disconnected/);
    await store.remove(credential.id);
    await store.endDisconnect(credential.id);
    await assert.rejects(signin.complete(callback(stale.authorizeUrl)), /disconnected during sign-in/);
    const disk = await readFile(file, "utf8");
    assert.doesNotMatch(disk, /secret-(?:id|access|refresh)-a|new-(?:id|access|refresh)/);
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.get(credential.id), undefined);
    assert.deepEqual(reopened.registration(credential.id), { id: credential.id, clientId: credential.clientId,
      subject: credential.subject, email: credential.email });
    assert.equal(reopened.list().find(item => item.id === credential.id)?.disconnected, true);
    assert.equal(reopened.get(other.id)?.accessToken, other.accessToken);
    const wrongIdentity = new ChatGPTSignIn(reopened, "test", async () => Response.json({
      access_token: "wrong-access", refresh_token: "wrong-refresh", id_token: "wrong-id"
    }), async () => ({ sub: "subject-b" }));
    const wrong = await wrongIdentity.startTracked("http://127.0.0.1/auth/openai/callback", "one", credential.id, true);
    await assert.rejects(wrongIdentity.complete(callback(wrong.authorizeUrl)), /did not match the selected account/);
    assert.equal(reopened.get(credential.id), undefined);
    const wrongClient = await wrongIdentity.startTracked("http://127.0.0.1/auth/openai/callback", "one", credential.id, true);
    const params = callback(wrongClient.authorizeUrl);
    params.set("client_id", "client-b");
    await assert.rejects(wrongIdentity.complete(params), /different client registration/);
    const again = new ChatGPTSignIn(reopened, "test", async () => Response.json({
      access_token: "new-access", refresh_token: "new-refresh", id_token: "new-id", scope: "chatgpt.tokens.use.direct"
    }), async () => ({ sub: "subject-a" }));
    const attempt = await again.startTracked("http://127.0.0.1/auth/openai/callback", "one", credential.id, true);
    const url = new URL(attempt.authorizeUrl);
    assert.equal(url.searchParams.get("client_id"), credential.clientId);
    assert.equal(url.searchParams.get("ext_agent_host_id"), reopened.hostId());
    assert.equal(url.searchParams.has("id_token_hint"), false);
    assert.equal(url.searchParams.has("agent_name_hint"), false);
    await again.complete(callback(attempt.authorizeUrl));
    assert.equal(reopened.get(credential.id)?.accessToken, "new-access");
    assert.equal(reopened.list().find(item => item.id === credential.id)?.disconnected, undefined);
    assert.equal(reopened.get(other.id)?.accessToken, other.accessToken);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("disconnect mutations preserve transactional outcomes before and after rename", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-persistence-"));
  try {
    const file = join(root, "connections.json");
    const initial = new ConnectionStore(file);
    await initial.init();
    await initial.save(credential, true);
    let failRename = true;
    const before = new ConnectionStore(file, async () => {}, async () => {
      if (failRename) throw new Error("injected pre-rename failure");
    });

    await before.init();
    await assert.rejects(before.remove(credential.id), /pre-rename failure/);
    assert.equal(before.get(credential.id)?.accessToken, credential.accessToken);
    assert.equal((await readFile(file, "utf8")).includes(credential.refreshToken), true);
    failRename = false;
    await before.remove(credential.id);
    await before.save(credential, true);
    const after = new ConnectionStore(file, async () => { throw new Error("injected directory-sync failure"); });
    await after.init();
    await assert.rejects(after.remove(credential.id), /durability is unconfirmed/);
    assert.equal(after.get(credential.id), undefined);
    assert.equal(after.registration(credential.id)?.clientId, credential.clientId);
    const disk = await readFile(file, "utf8");
    assert.doesNotMatch(disk, /secret-(?:id|access|refresh)-a/);
    const reopened = new ConnectionStore(file);
    await reopened.init();
    assert.equal(reopened.get(credential.id), undefined);
    assert.deepEqual(reopened.registration(credential.id), after.registration(credential.id));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("backoff does not hold the mutation queue and an unconfirmed revoke still permits local removal", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-backoff-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    await store.save(credential, true);
    let release!: () => void;
    let started!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    let now = 0;
    const signin = new ChatGPTSignIn(store, "test", async input =>
      String(input).includes("openid-configuration") ? Response.json({ revocation_endpoint: "https://auth.openai.com/revoke" })
        : new Response(null, { status: 503 }), async () => ({ sub: credential.subject }), {
      now: () => now, random: () => 0, delay: async ms => { started(); await waiting; now += ms; }
    });
    await store.beginDisconnect(credential.id);
    const revocation = signin.revoke(credential.id);
    await entered;
    await store.save(other, true);
    await assert.rejects(signin.accessToken(credential.id), /being disconnected/);
    release();
    assert.equal(await revocation, false);
    await store.remove(credential.id);
    signin.endDisconnect(credential.id);
    await store.endDisconnect(credential.id);
    assert.equal(store.get(credential.id), undefined);
    assert.equal(store.get(other.id)?.accessToken, other.accessToken);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("revocation retries transient failures within budget and does not retry permanent or rate-limited responses", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-retry-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    await store.save(credential, true);
    let now = 0;
    const delays: number[] = [];
    const timing = { now: () => now, random: () => 0, delay: async (ms: number) => { delays.push(ms); now += ms; }, requestTimeoutMs: 5 };
    let calls = 0;
    let responses = [503, 200];
    const signin = new ChatGPTSignIn(store, "test", async (input, init) => {
      if (String(input).includes("openid-configuration")) return Response.json({ revocation_endpoint: "https://auth.openai.com/revoke" });
      calls++;
      assert.equal(new URLSearchParams(String(init?.body)).get("token"), credential.refreshToken);
      const status = responses.shift()!;
      return new Response(null, { status, headers: status === 503 ? { "retry-after": "1" } : {} });
    }, async () => ({ sub: credential.subject }), timing);
    assert.equal(await signin.revoke(credential.id), true);
    assert.equal(calls, 2);
    assert.deepEqual(delays, [1000]);
    for (const status of [400, 401, 429]) {
      calls = 0; responses = [status, 200];
      assert.equal(await signin.revoke(credential.id), false);
      assert.equal(calls, 1);
    }
    calls = 0; responses = [503, 503, 503, 200];
    assert.equal(await signin.revoke(credential.id), false);
    assert.equal(calls, 3);
    let timeouts = 0;
    const hung = new ChatGPTSignIn(store, "test", async () => { timeouts++; return new Promise<Response>(() => {}); },
      async () => ({ sub: credential.subject }), timing);
    assert.equal(await hung.revoke(credential.id), false);
    assert.equal(timeouts, 3);
    let longWaitCalls = 0;
    const limited = new ChatGPTSignIn(store, "test", async () => {
      longWaitCalls++;
      return new Response(null, { status: 503, headers: { "retry-after": "60" } });
    }, async () => ({ sub: credential.subject }), timing);
    assert.equal(await limited.revoke(credential.id), false);
    assert.equal(longWaitCalls, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("refresh finishing during disconnect revokes the rotated token without committing it", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-refresh-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    await store.save(credential, true);
    let release!: () => void;
    let started!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    let revoked = "";
    const signin = new ChatGPTSignIn(store, "test", async (input, init) => {
      const url = String(input);
      if (url.endsWith("/oauth/token")) {
        started(); await wait;
        return Response.json({ access_token: "rotated-access", refresh_token: "rotated-refresh" });
      }
      if (url.includes("openid-configuration")) return Response.json({ revocation_endpoint: "https://auth.openai.com/revoke" });
      revoked = new URLSearchParams(String(init?.body)).get("token")!;
      return new Response(null, { status: 200 });
    });

    const refreshing = signin.accessToken(credential.id);
    await entered;
    await store.beginDisconnect(credential.id);
    release();
    await assert.rejects(refreshing, /disconnected while refreshing/);
    assert.equal(await signin.revoke(credential.id), true);
    assert.equal(revoked, "rotated-refresh");
    await store.remove(credential.id);
    await store.endDisconnect(credential.id);
    assert.equal(store.get(credential.id), undefined);
    for (const token of [credential.accessToken, credential.refreshToken, credential.idToken, "rotated-access", "rotated-refresh"]) {
      assert.equal(store.outputRedactor.redact(token), "[redacted]", "late output remains protected after disconnect");
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a new-registration attempt begun during disconnect cannot restore the same account", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-new-attempt-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    const id = createHash("sha256").update(`${credential.clientId}:${credential.subject}`).digest("hex").slice(0, 24);
    await store.save({ ...credential, id }, true);
    const signin = new ChatGPTSignIn(store, "test", async () => Response.json({
      access_token: "new-access", refresh_token: "new-refresh", id_token: "new-id"
    }), async () => ({ sub: credential.subject }));
    await store.beginDisconnect(id);
    const attempt = await signin.startTracked("http://127.0.0.1/auth/openai/callback", "browser", undefined, true);
    await store.remove(id);
    await store.endDisconnect(id);
    const params = callback(attempt.authorizeUrl);
    params.set("client_id", credential.clientId);
    await assert.rejects(signin.complete(params), /disconnected during sign-in/);
    assert.equal(store.get(id), undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a timed-out in-flight refresh cannot restore tokens after local disconnect", async () => {
  const root = await mkdtemp(join(tmpdir(), "disconnect-refresh-timeout-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    await store.save(credential, true);
    let release!: () => void;
    let started!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    const signin = new ChatGPTSignIn(store, "test", async () => {
      started(); await wait;
      return Response.json({ access_token: "late-access", refresh_token: "late-refresh" });
    }, async () => ({ sub: credential.subject }), {
      now: Date.now, delay: async () => {}, random: () => 0, refreshWaitTimeoutMs: 5
    });
    const refreshing = signin.accessToken(credential.id);
    await entered;
    await store.beginDisconnect(credential.id);
    assert.equal(await signin.revoke(credential.id), false);
    await store.remove(credential.id);
    signin.endDisconnect(credential.id);
    await store.endDisconnect(credential.id);
    release();
    await assert.rejects(refreshing, /disconnected while refreshing/);
    assert.equal(store.get(credential.id), undefined);
    assert.doesNotMatch(await readFile(join(root, "connections.json"), "utf8"), /late-(?:access|refresh)/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
