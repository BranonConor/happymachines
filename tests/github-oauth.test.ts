import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ConnectionStore } from "../server/connections.js";
import { GitHubActions, githubCliEnvironment } from "../server/github-actions.js";
import { GitHubKeychain, type GitHubSecretStore } from "../server/github-keychain.js";
import { GitHubRepositorySignIn } from "../server/github-oauth.js";
import { DEFAULT_GITHUB_OAUTH_CLIENT_ID } from "../server/copilot-auth.js";
import { GitHubRepositories } from "../server/github-repositories.js";

const ACCESS = "synthetic-access-token-never-valid";
const REFRESH = "synthetic-refresh-token-never-valid";
const OWNER = "synthetic-browser";
class Secrets implements GitHubSecretStore {
  records = new Map<string, string>();
  calls: string[] = [];
  fail = "";
  async probe() { this.calls.push("probe"); if (this.fail === "probe") throw new Error("Unlock synthetic Keychain."); }
  async read(reference: string) { this.calls.push("read"); if (this.fail === "read") throw new Error("Keychain unavailable."); return this.records.get(reference) ?? null; }
  async write(reference: string, value: string) {
    this.calls.push("write"); this.records.set(reference, value);
    if (this.fail === "write") throw new Error("Synthetic Keychain write failure.");
  }
  async remove(reference: string) {
    this.calls.push("remove"); if (this.fail === "remove") throw new Error("Keychain cleanup failed."); this.records.delete(reference);
  }
}
async function fixture(t: test.TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-github-oauth-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  let saveFailure = false;
  let beforeRename: (() => Promise<void>) | undefined;
  const file = join(root, "connections.json");
  const store = new ConnectionStore(file, undefined, async () => {
    if (saveFailure) throw new Error("Synthetic save failure.");
    await beforeRename?.();
  });
  await store.init();
  const secrets = new Secrets();
  const calls: { url: string; options?: RequestInit }[] = [];
  let clock = 0;
  let tokenResult: unknown = { access_token: ACCESS, refresh_token: REFRESH, expires_in: 7200, refresh_token_expires_in: 86400 };
  let scopes = "read:user, repo";
  let login = "fixture";
  let userStatus = 200;
  let createStatus = 201;
  let hook: ((url: string) => Promise<void>) | undefined;
  const fetcher: typeof fetch = async (url, options) => {
    const path = String(url); calls.push({ url: path, options });
    await hook?.(path);
    if (path.endsWith("/login/device/code")) return Response.json({ device_code: "synthetic-device-code-no-secrets",
      user_code: "ABCD-EFGH", verification_uri: "https://github.com/login/device", expires_in: 900, interval: 1 });
    if (path.endsWith("/login/oauth/access_token")) return Response.json(tokenResult);
    if (path.endsWith("/user")) return Response.json({ login, id: 123 }, { status: userStatus, headers: { "x-oauth-scopes": scopes } });
    if (path.includes("/applications/")) return new Response(null, { status: 204 });
    if (path.endsWith("/repos")) return Response.json({ full_name: "fixture/app", html_url: "https://github.com/fixture/app", private: true }, { status: createStatus });
    if (path.endsWith("/repos/fixture/app")) return Response.json({ full_name: "fixture/app",
      clone_url: "https://github.com/fixture/app.git", html_url: "https://github.com/fixture/app",
      default_branch: "main", private: true, size: 2 });
    throw new Error("Unexpected synthetic URL.");
  };
  const config = { clientId: DEFAULT_GITHUB_OAUTH_CLIENT_ID, clientSecret: "synthetic-oauth-secret" };
  const auth = new GitHubRepositorySignIn(store, secrets, config, fetcher, () => clock);
  const actions = new GitHubActions(store, root, async () => { throw new Error("gh missing in synthetic runtime."); }, () => clock, auth);
  const connect = async () => {
    const attempt = await auth.start(OWNER);
    clock += 1000;
    assert.equal((await auth.poll(OWNER, attempt.attemptId)).status, "completed");
    assert.equal((await actions.check(true)).status, "connected");
    return attempt;
  };
  return { root, file, store, secrets, auth, actions, calls, fetcher, config, connect,
    advance: (amount: number) => { clock += amount; }, now: () => clock,
    token: (value: unknown) => { tokenResult = value; }, scope: (value: string) => { scopes = value; },
    login: (value: string) => { login = value; }, userStatus: (value: number) => { userStatus = value; },
    createStatus: (value: number) => { createStatus = value; }, hook: (value: typeof hook) => { hook = value; },
    failSave: () => { saveFailure = true; }, beforeRename: (value: typeof beforeRename) => { beforeRename = value; } };
}

test("initial GitHub status never probes storage, checks host auth, or initiates consent", async t => {
  const f = await fixture(t);
  assert.equal(f.actions.status().status, "required");
  assert.deepEqual(f.secrets.calls, []);
  assert.deepEqual(f.calls, []);
  assert.ok(githubCliEnvironment("/synthetic", "/usr/bin:/bin").PATH?.includes("/usr/local/bin"));
  assert.ok(githubCliEnvironment("/synthetic", "/usr/bin:/bin").PATH?.includes("/opt/homebrew/bin"));
  await assert.rejects(new GitHubKeychain("linux").probe(), /macOS Keychain/);
});
test("unavailable secure storage prevents device consent entirely", async t => {
  const f = await fixture(t); f.secrets.fail = "probe";
  await assert.rejects(f.auth.start(OWNER), /Keychain/);
  assert.equal(f.calls.length, 0);
  assert.equal(f.store.gitHubOAuth(), undefined);
});
test("approved app asks for explicit repository scope, with no secret in browser or JSON metadata", async t => {
  const f = await fixture(t); const attempt = await f.connect();
  const body = new URLSearchParams(String(f.calls[0]!.options?.body));
  assert.equal(body.get("client_id"), DEFAULT_GITHUB_OAUTH_CLIENT_ID);
  assert.equal(body.get("scope"), "repo read:user offline_access");
  assert.equal(body.get("client_secret"), null);
  assert.equal(attempt.verificationUri, "https://github.com/login/device");
  assert.ok(!JSON.stringify(attempt).includes(ACCESS));
  const disk = await readFile(f.file, "utf8");
  assert.ok(!disk.includes(ACCESS) && !disk.includes(REFRESH));
  assert.equal(f.store.gitHubOAuth()?.login, "fixture");
  assert.match(f.store.outputRedactor.finish(ACCESS), /REDACTED|redacted/i);
  assert.equal((await f.auth.poll(OWNER, attempt.attemptId)).status, "completed");
  assert.equal(f.calls.filter(call => call.url.endsWith("/login/oauth/access_token")).length, 1);
});
test("restart recovers only this app's keychain reference; identity/scopes are freshly checked", async t => {
  const f = await fixture(t); await f.connect();
  const nextStore = new ConnectionStore(f.file); await nextStore.init();
  const next = new GitHubRepositorySignIn(nextStore, f.secrets, f.config, f.fetcher, f.now);
  assert.equal((await next.verify()).login, "fixture");
  f.login("other");
  await assert.rejects(next.verify(), /account changed/);
  f.login("fixture"); f.scope("read:user");
  await assert.rejects(next.verify(), /permission was not granted/);
});
test("cancel before startup, during probe and pending polls cannot persist or resume credentials", async t => {
  const f = await fixture(t);
  await f.auth.cancel(OWNER, "cancelled-before-start");
  await assert.rejects(f.auth.start(OWNER, "cancelled-before-start"), /ended/);
  let release!: () => void;
  f.secrets.probe = () => new Promise<void>(resolve => { release = resolve; });
  const start = f.auth.start(OWNER, "cancel-during-probe");
  const cancelled = f.auth.cancel(OWNER, "cancel-during-probe");
  release();
  await assert.rejects(start, /cancelled/);
  assert.equal((await cancelled).status, "cancelled");
  assert.equal(f.calls.length, 0);
  assert.equal(f.store.gitHubOAuth(), undefined);
});
test("device pending, slow-down, denial and expiry are bounded and non-executable", async t => {
  const f = await fixture(t); const attempt = await f.auth.start(OWNER);
  assert.equal((await f.auth.poll(OWNER, attempt.attemptId)).status, "pending");
  assert.equal(f.calls.length, 1);
  f.advance(1000); f.token({ error: "slow_down" });
  assert.equal((await f.auth.poll(OWNER, attempt.attemptId)).retryAfterMs, 6000);
  const count = f.calls.length;
  await f.auth.poll(OWNER, attempt.attemptId); assert.equal(f.calls.length, count);
  f.advance(6000); f.token({ error: "access_denied" });
  assert.equal((await f.auth.poll(OWNER, attempt.attemptId)).status, "cancelled");
  const expired = await f.auth.start(OWNER); f.advance(901_000);
  assert.equal((await f.auth.poll(OWNER, expired.attemptId)).status, "failed");
  assert.equal(f.store.gitHubOAuth(), undefined);
});
for (const failure of ["write", "read", "scope", "save"] as const) {
  test(`failed ${failure} never connects, revokes/discards acquired token and surfaces failure`, async t => {
    const f = await fixture(t); const attempt = await f.auth.start(OWNER);
    if (failure === "write" || failure === "read") f.secrets.fail = failure;
    if (failure === "scope") f.scope("read:user");
    if (failure === "save") f.failSave();
    f.advance(1000);
    const result = await f.auth.poll(OWNER, attempt.attemptId);
    assert.equal(result.status, "failed");
    assert.ok(result.error);
    assert.equal(f.store.gitHubOAuth(), undefined);
    assert.equal(f.secrets.records.size, 0);
    assert.ok(f.calls.some(call => call.options?.method === "DELETE"));
    assert.ok(!JSON.stringify(result).includes(ACCESS));
  });
}
test("cancel racing a returned access token cleans up and does not continue original task", async t => {
  const f = await fixture(t); const attempt = await f.auth.start(OWNER); f.advance(1000);
  let started!: () => void; let release!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  f.hook(async url => { if (url.endsWith("/login/oauth/access_token")) {
    started(); await new Promise<void>(resolve => { release = resolve; });
  } });
  const polling = f.auth.poll(OWNER, attempt.attemptId); await ready;
  const cancel = f.auth.cancel(OWNER, attempt.attemptId); release();
  assert.equal((await polling).status, "cancelled");
  assert.equal((await cancel).status, "cancelled");
  assert.equal(f.store.gitHubOAuth(), undefined);
  assert.ok(f.calls.some(call => call.options?.method === "DELETE"));
});
test("safe private REST creation works without gh and remains approval-/identity-/durability-gated", async t => {
  const f = await fixture(t); await f.connect();
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => false), /denied/);
  assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 0);
  const result = JSON.parse(await f.actions.create({ owner: "fixture", name: "app", description: "" }, async request => {
    assert.match(request.detail, /Account: fixture/); assert.match(request.detail, /Visibility: private/); return true;
  }, () => true, "original-task"));
  assert.equal(result.url, "https://github.com/fixture/app");
  assert.equal(result.adoptionRequired, true);
  assert.equal(f.actions.creationResults("original-task").length, 1);
  const mutation = f.calls.find(call => call.url.endsWith("/repos"))!;
  assert.equal(JSON.parse(String(mutation.options?.body)).private, true);
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /already attempted/);
  assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 1);
});
for (const status of [422, 500]) {
  test(`REST creation ${status} is uncertain and never blindly retried`, async t => {
    const f = await fixture(t); await f.connect(); f.createStatus(status);
    await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /uncertain/);
    await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /already attempted/);
    assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 1);
  });
}
test("disconnect wins pending approval and remains durably disabled even if keychain cleanup fails", async t => {
  const f = await fixture(t); await f.connect();
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => {
    await f.actions.disconnect(); return true;
  }), /identity or task changed/i);
  assert.equal(f.store.gitHubCapability().disabled, true);
  assert.equal(f.secrets.records.size, 0);
  assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 0);
  await f.connect(); f.secrets.fail = "remove";
  await assert.rejects(f.actions.disconnect(), /cleanup failed/);
  const next = new ConnectionStore(f.file); await next.init();
  assert.equal(next.gitHubCapability().disabled, true);
});
test("valid identity survives transient API failure; authoritative expiry blocks all mutations", async t => {
  const f = await fixture(t); await f.connect(); f.userStatus(503);
  assert.equal((await f.actions.check(false, true)).status, "connected");
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /identity or task/);
  f.userStatus(401); assert.equal((await f.actions.check(false, true)).status, "expired");
  assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 0);
});
test("expiring tokens rotate in Keychain, not JSON; failed rotation disables rather than retrying stale refresh", async t => {
  const f = await fixture(t); await f.connect();
  f.advance(7_200_000);
  assert.equal(await f.auth.accessToken(), ACCESS);
  const rotations = f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token"));
  assert.equal(rotations.length, 1);
  f.advance(7_200_000); f.secrets.fail = "write";
  await assert.rejects(f.auth.accessToken(), /could not be committed securely/);
  assert.equal(f.store.gitHubCapability().disabled, true);
  await assert.rejects(f.auth.accessToken(), /Connect GitHub first/);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 2);
  assert.ok(!(await readFile(f.file, "utf8")).includes(REFRESH));
});
test("public-client disconnect deletes local token but truthfully requires GitHub for remote revocation", async t => {
  const f = await fixture(t); await f.connect();
  const publicClient = new GitHubRepositorySignIn(f.store, f.secrets, { clientId: DEFAULT_GITHUB_OAUTH_CLIENT_ID }, f.fetcher, f.now);
  await f.store.saveGitHubCapability(true);
  assert.equal(await publicClient.disconnect(), false);
  assert.equal(f.secrets.records.size, 0);
  assert.equal(f.store.gitHubOAuth(), undefined);
});
test("private adoption metadata uses only the connected product account and existing project validator, without gh", async t => {
  const f = await fixture(t); await f.connect();
  const repositories = new GitHubRepositories(f.root, "fixture", async () => Response.json({}, { status: 404 }),
    async () => { throw new Error("No gh installed."); }, name => f.auth.repositoryMetadata(name));
  assert.equal((await repositories.lookup("fixture/app"))[0]?.privacy, "private");
  await f.actions.disconnect();
  assert.equal(await f.auth.repositoryMetadata("fixture/app"), undefined, "disconnected app never supplies credentials");
});
test("completed device polls cannot undo a later disconnect, including through the connection continuation check", async t => {
  const f = await fixture(t); const attempt = await f.connect();
  await f.actions.disconnect();
  assert.equal((await f.auth.poll(OWNER, attempt.attemptId)).status, "cancelled");
  assert.equal((await f.actions.check(false, true)).status, "disconnected");
  const next = new ConnectionStore(f.file); await next.init();
  assert.equal(next.gitHubCapability().disabled, true);
  assert.equal(f.secrets.records.size, 0);
});
test("invalid cross-host metadata is refused before reading any keychain entry", async t => {
  const f = await fixture(t);
  await f.store.saveGitHubOAuth({ reference: "another-host-reference", clientId: DEFAULT_GITHUB_OAUTH_CLIENT_ID, subject: "123", login: "fixture" });
  await assert.rejects(f.auth.verify(), /reference is invalid/);
  await assert.rejects(f.actions.disconnect(), /reference is invalid/);
  assert.deepEqual(f.secrets.calls, []);
});
test("shutdown clears pending sign-in references and never continues or stores the task", async t => {
  const f = await fixture(t); const attempt = await f.auth.start(OWNER);
  await f.auth.close();
  await assert.rejects(f.auth.poll(OWNER, attempt.attemptId), /restarted/);
  assert.equal(f.store.gitHubOAuth(), undefined);
  assert.equal(f.calls.length, 1);
});
test("REST transport timeout is durably reserved and never repeated", async t => {
  const f = await fixture(t); await f.connect();
  f.hook(async url => { if (url.endsWith("/repos")) throw new Error("Synthetic timeout."); });
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /uncertain/);
  await assert.rejects(f.actions.create({ owner: "fixture", name: "app", description: "" }, async () => true), /already attempted/);
  assert.equal(f.calls.filter(call => call.url.endsWith("/repos")).length, 1);
});
test("unavailable remote revocation and failed Keychain cleanup are surfaced, never success-shaped", async t => {
  const f = await fixture(t);
  const auth = new GitHubRepositorySignIn(f.store, f.secrets, { clientId: DEFAULT_GITHUB_OAUTH_CLIENT_ID }, f.fetcher, f.now);
  const attempt = await auth.start(OWNER); f.advance(1000);
  f.secrets.fail = "remove";
  f.secrets.write = async (reference, value) => { f.secrets.records.set(reference, value); throw new Error("Write failure."); };
  const result = await auth.poll(OWNER, attempt.attemptId);
  assert.equal(result.status, "failed");
  assert.match(result.error ?? "", /GitHub Settings/);
  assert.match(result.error ?? "", /cleanup failed/);
  assert.ok(!JSON.stringify(result).includes(ACCESS));
});
test("three simultaneous callers share one rotating-token exchange from the first Keychain read", async t => {
  const f = await fixture(t); await f.connect(); f.advance(7_200_000);
  const next = "synthetic-new-access-token-never-valid";
  f.token({ access_token: next, refresh_token: "synthetic-new-refresh-token-never-valid",
    expires_in: 7200, refresh_token_expires_in: 86400 });
  assert.deepEqual(await Promise.all([f.auth.accessToken(), f.auth.accessToken(), f.auth.accessToken()]), [next, next, next]);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 1);
  assert.ok([...f.secrets.records.values()][0]?.includes(next));
  assert.equal(await f.auth.accessToken(), next);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 1);
});
for (const failure of ["timeout", "malformed", "error"] as const) {
  test(`uncertain refresh ${failure} is quarantined across restart without another exchange`, async t => {
    const f = await fixture(t); await f.connect(); f.advance(7_200_000);
    if (failure === "timeout") f.hook(async url => { if (url.endsWith("/login/oauth/access_token")) throw new Error("Lost response."); });
    else f.token(failure === "error" ? { error: "bad_refresh_token" } : {});
    await assert.rejects(f.auth.accessToken());
    assert.equal(f.store.gitHubCapability().disabled, true);
    await assert.rejects(f.auth.accessToken());
    const nextStore = new ConnectionStore(f.file); await nextStore.init();
    const next = new GitHubRepositorySignIn(nextStore, f.secrets, f.config, f.fetcher, f.now);
    await assert.rejects(next.accessToken());
    assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 1);
  });
}
test("durable in-flight refresh marker blocks restart even before a failure handler can disable", async t => {
  const f = await fixture(t); await f.connect(); f.advance(7_200_000);
  await f.store.saveGitHubRefreshPending(true);
  const nextStore = new ConnectionStore(f.file); await nextStore.init();
  const next = new GitHubRepositorySignIn(nextStore, f.secrets, f.config, f.fetcher, f.now);
  await assert.rejects(next.accessToken(), /refresh outcome is uncertain/);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 0);
});
test("disconnect racing a rotating-token response stays authoritative for all simultaneous callers", async t => {
  const f = await fixture(t); await f.connect(); f.advance(7_200_000);
  let ready!: () => void; let release!: () => void;
  const started = new Promise<void>(resolve => { ready = resolve; });
  f.hook(async url => { if (url.endsWith("/login/oauth/access_token")) {
    ready(); await new Promise<void>(resolve => { release = resolve; });
  } });
  const callers = Promise.allSettled([f.auth.accessToken(), f.auth.accessToken(), f.auth.accessToken()]);
  await started;
  await assert.rejects(f.auth.start(OWNER), /authorization is being checked/);
  const disconnecting = f.actions.disconnect(); release();
  const results = await callers; await disconnecting;
  assert.ok(results.every(result => result.status === "rejected"));
  assert.equal(f.store.gitHubCapability().disabled, true);
  assert.equal(f.secrets.records.size, 0);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 1);
});
test("disconnect during pending-marker persistence prevents the refresh exchange", async t => {
  const f = await fixture(t); await f.connect(); f.advance(7_200_000);
  let ready!: () => void; let release!: () => void;
  const started = new Promise<void>(resolve => { ready = resolve; });
  const paused = new Promise<void>(resolve => { release = resolve; });
  f.beforeRename(async () => { f.beforeRename(undefined); ready(); await paused; });
  const refreshing = f.auth.accessToken();
  const result = Promise.allSettled([refreshing]);
  await started;
  const disconnecting = f.actions.disconnect();
  release();
  const [outcome] = await result;
  await disconnecting;
  assert.equal(outcome?.status, "rejected");
  assert.equal(f.store.gitHubCapability().disabled, true);
  assert.equal(f.secrets.records.size, 0);
  const nextStore = new ConnectionStore(f.file); await nextStore.init();
  assert.equal(nextStore.gitHubCapability().disabled, true);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 0);
});
test("refresh cannot exchange before its marker is durable, and cannot retry after marker-clear failure", async t => {
  const f = await fixture(t); await f.connect(); f.advance(7_200_000);
  const persist = f.store.saveGitHubRefreshPending.bind(f.store);
  f.store.saveGitHubRefreshPending = async () => { throw new Error("Synthetic marker storage failure."); };
  await assert.rejects(f.auth.accessToken(), /marker storage failure/);
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 0);
  f.store.saveGitHubRefreshPending = async (pending, guard) => {
    if (!pending) throw new Error("Synthetic marker clear failure.");
    await persist(pending, guard);
  };
  await assert.rejects(f.auth.accessToken(), /could not be committed securely/);
  assert.equal(f.store.gitHubRefreshPending(), true);
  assert.equal(f.store.gitHubCapability().disabled, true);
  const nextStore = new ConnectionStore(f.file); await nextStore.init();
  const next = new GitHubRepositorySignIn(nextStore, f.secrets, f.config, f.fetcher, f.now);
  await assert.rejects(next.accessToken());
  assert.equal(f.calls.filter(call => String(call.options?.body).includes("grant_type=refresh_token")).length, 1);
});
