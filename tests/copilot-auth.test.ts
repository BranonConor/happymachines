import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ConnectionStore, type CopilotCredential } from "../server/connections.js";
import { CopilotSignIn, DEFAULT_GITHUB_OAUTH_CLIENT_ID, copilotOAuthConfiguration,
  copilotRuntimeEnvironment } from "../server/copilot-auth.js";

const access = "fake-access-token-for-offline-tests";
const refresh = "fake-refresh-token-for-offline-tests";
const refreshedAccess = "fake-rotated-access-token-for-tests";
const refreshedRefresh = "fake-rotated-refresh-token-for-tests";

async function withStore(run: (store: ConnectionStore, root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "happymachines-copilot-auth-"));
  try {
    const store = new ConnectionStore(join(root, "connections.json"));
    await store.init();
    await run(store, root);
  } finally { await rm(root, { recursive: true, force: true }); }
}

function deviceResponse(): Response {
  return Response.json({ device_code: "device-code-test-0123456789", user_code: "ABCD-1234",
    verification_uri: "https://github.com/login/device", expires_in: 900, interval: 5 });
}
function tokenResponse(accessToken = access, refreshToken = refresh): Response {
  return Response.json({ access_token: accessToken, refresh_token: refreshToken,
    expires_in: 28_800, refresh_token_expires_in: 15_768_000 });
}
function savedCredential(now: number, patch: Partial<CopilotCredential> = {}): CopilotCredential {
  return { id: "copilot-account", provider: "copilot", clientId: "oauth-client", subject: "12345",
    login: "fixture-user", accessToken: access, refreshToken: refresh,
    expiresAt: now + 60_000, refreshExpiresAt: now + 10_000_000, updatedAt: now,
    storageConsent: "plaintext-v1", ...patch };
}

test("public OAuth client default respects explicit overrides without enabling invalid values", async () => {
  await withStore(async store => {
    const configuration = copilotOAuthConfiguration({});
    assert.equal(configuration.clientId, DEFAULT_GITHUB_OAUTH_CLIENT_ID);
    assert.equal(configuration.clientId, "Ov23ctqiw5rENStSkhey");
    assert.equal(new CopilotSignIn(store, configuration).configured(), true);
    const custom = copilotOAuthConfiguration({ HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID: "custom-client",
      HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET: "custom-secret" });
    assert.deepEqual(custom, { clientId: "custom-client", clientSecret: "custom-secret" });
    assert.equal(new CopilotSignIn(store, custom).configured(), true);
    for (const clientId of ["", " ", "invalid client", "x".repeat(257)]) {
      const overridden = copilotOAuthConfiguration({ HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID: clientId });
      assert.equal(overridden.clientId, clientId);
      assert.equal(new CopilotSignIn(store, overridden).configured(), false);
    }
  });
});

test("configuration failures return safe sign-in messages", async () => {
  await withStore(async store => {
    let now = 1_000_000;
    const missing = new CopilotSignIn(store, {}, async () => { throw new Error("Unexpected request"); }, { now: () => now });
    await assert.rejects(missing.start("browser", true), /GitHub sign-in is not available\. Contact your server administrator\./);
    const disabled = new CopilotSignIn(store, { clientId: "fixture" },
      async () => Response.json({ error: "device_flow_disabled" }), { now: () => now });
    await assert.rejects(disabled.start("browser", true), /GitHub sign-in is not available\. Contact your server administrator\./);
    const incomplete = new CopilotSignIn(store, { clientId: "fixture" },
      async input => String(input).endsWith("/device/code") ? deviceResponse() : Response.json({ access_token: "short" }),
      { now: () => now });
    const attempt = await incomplete.start("browser", true);
    now += 5_000;
    assert.deepEqual(await incomplete.poll("browser", attempt.attemptId),
      { status: "failed", error: "GitHub sign-in could not be completed. Try again or contact your server administrator." });
  });
});

test("device sign-in verifies identity, handles pending and slowdown, and stores secrets only in credential records", async () => {
  await withStore(async (store, root) => {
    let now = 1_000_000;
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/device/code")) {
        const request = new URLSearchParams(String(init?.body));
        assert.equal(request.get("client_id"), "oauth-client");
        assert.equal(request.get("scope"), "read:user offline_access");
        return deviceResponse();
      }
      if (url.endsWith("/oauth/access_token")) {
        const request = new URLSearchParams(String(init?.body));
        assert.equal(request.get("grant_type"), "urn:ietf:params:oauth:grant-type:device_code");
        if (calls.filter(call => call.url.endsWith("/oauth/access_token")).length === 1) {
          return Response.json({ error: "authorization_pending" });
        }
        if (calls.filter(call => call.url.endsWith("/oauth/access_token")).length === 2) {
          return Response.json({ error: "slow_down" });
        }
        return tokenResponse();
      }
      if (url === "https://api.github.com/user") {
        assert.equal(store.outputRedactor.redact(`${access}/${refresh}`), "[redacted]/[redacted]");
        return Response.json({ id: 12345, login: "fixture-user", name: "Fixture User" });
      }
      throw new Error("Unexpected fake endpoint.");
    };
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" },
      fetcher, { now: () => now });
    assert.equal(signIn.configured(), true);
    const attempt = await signIn.start("browser-a");
    assert.equal(attempt.userCode, "ABCD-1234");
    assert.equal(attempt.verificationUri, "https://github.com/login/device");
    await assert.rejects(signIn.poll("browser-b", attempt.attemptId), /not found/);
    now += 5_000;
    assert.deepEqual(await signIn.poll("browser-a", attempt.attemptId), { status: "pending", retryAfterMs: 5_000 });
    now += 5_000;
    assert.deepEqual(await signIn.poll("browser-a", attempt.attemptId), { status: "pending", retryAfterMs: 10_000 });
    now += 10_000;
    const result = await signIn.poll("browser-a", attempt.attemptId);
    assert.equal(result.status, "completed");
    const accountId = result.connectionId!;
    const credential = store.getCopilot(accountId)!;
    assert.equal(credential.subject, "12345");
    assert.equal(credential.login, "fixture-user");
    assert.equal(credential.accessToken, access);
    assert.equal(credential.refreshToken, refresh);
    assert.equal(credential.storageConsent, undefined);
    assert.equal(store.list()[0].label, "Fixture User");
    const file = JSON.parse(await readFile(join(root, "connections.json"), "utf8")) as {
      copilotCredentials: CopilotCredential[];
      copilotRegistrations: Record<string, unknown>[];
    };
    assert.equal(file.copilotCredentials[0].accessToken, access);
    assert.deepEqual(file.copilotRegistrations[0], {
      id: accountId, clientId: "oauth-client", subject: "12345", login: "fixture-user", name: "Fixture User"
    });
    assert.equal(JSON.stringify(store.list()).includes(access), false);
    assert.equal(JSON.stringify(store.list()).includes(refresh), false);
    assert.equal(calls.length, 5);
  });
});

test("device sign-in handles cancellation, expiry, provider denial, and identity failure without saving tokens", async () => {
  await withStore(async store => {
    let now = 2_000_000;
    let tokenResult: Response = Response.json({ error: "access_denied" });
    let userResult: Response = Response.json({ id: 54321, login: "verified-user" });
    const fetcher: typeof fetch = async input => {
      const url = String(input);
      if (url.endsWith("/device/code")) return deviceResponse();
      if (url.endsWith("/oauth/access_token")) return tokenResult;
      if (url === "https://api.github.com/user") return userResult;
      throw new Error("Unexpected fake endpoint.");
    };
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client", clientSecret: "fake-client-secret" },
      fetcher, { now: () => now });
    const denied = await signIn.start("browser", true);
    now += 5_000;
    assert.deepEqual(await signIn.poll("browser", denied.attemptId), { status: "cancelled" });
    assert.deepEqual(await signIn.cancel("browser", denied.attemptId), { status: "cancelled" });

    const cancelled = await signIn.start("browser", true);
    assert.deepEqual(await signIn.cancel("browser", cancelled.attemptId), { status: "cancelled" });
    assert.deepEqual(await signIn.poll("browser", cancelled.attemptId), { status: "cancelled" });

    const superseded = await signIn.start("browser", true);
    const replacement = await signIn.start("browser", true);
    assert.deepEqual(await signIn.poll("browser", superseded.attemptId), { status: "cancelled" });
    await signIn.cancel("browser", replacement.attemptId);

    now += 5_000;
    const expired = await signIn.start("browser", true);
    now = expired.expiresAt;
    assert.deepEqual(await signIn.poll("browser", expired.attemptId),
      { status: "failed", error: "The device code expired. Start a new sign-in." });

    tokenResult = tokenResponse();
    now += 5_000;
    const identityFailure = await signIn.start("browser", true);
    userResult = Response.json({ id: null, login: "verified-user" });
    now += 5_000;
    const invalidIdentity = await signIn.poll("browser", identityFailure.attemptId);
    assert.equal(invalidIdentity.status, "failed");
    assert.match(invalidIdentity.error ?? "", /invalid account identity/i);
    assert.equal((invalidIdentity.error ?? "").includes(access), false);
    assert.deepEqual(store.list(), []);
  });
});

test("in-flight device polling is cancelled before credentials can commit", async () => {
  await withStore(async store => {
    let now = 3_000_000;
    let entered!: () => void;
    const requestStarted = new Promise<void>(resolve => { entered = resolve; });
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/device/code")) return deviceResponse();
      if (url.endsWith("/oauth/access_token")) {
        entered();
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
        });
      }
      throw new Error("Unexpected fake endpoint.");
    };
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client", clientSecret: "fake-client-secret" },
      fetcher, { now: () => now });
    const attempt = await signIn.start("browser", true);
    now += 5_000;
    const polling = signIn.poll("browser", attempt.attemptId);
    await requestStarted;
    assert.deepEqual(await signIn.cancel("browser", attempt.attemptId), { status: "cancelled" });
    assert.deepEqual(await polling, { status: "cancelled" });
    assert.deepEqual(store.list(), []);
  });
});

test("cancelled or superseded token responses cannot resume identity verification or save credentials", async () => {
  for (const action of ["cancel", "supersede"] as const) {
    for (const delayed of ["fetch", "json"] as const) {
      await withStore(async store => {
        let now = 1_000_000;
        let entered!: () => void;
        let release!: () => void;
        const inFlight = new Promise<void>(resolve => { entered = resolve; });
        const waiting = new Promise<void>(resolve => { release = resolve; });
        let identityCalls = 0;
        const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async input => {
          const url = String(input);
          if (url.endsWith("/device/code")) return deviceResponse();
          if (url.endsWith("/oauth/access_token")) {
            if (delayed === "fetch") { entered(); await waiting; return tokenResponse(); }
            const response = tokenResponse();
            const json = response.json.bind(response);
            response.json = async () => { entered(); await waiting; return json(); };
            return response;
          }
          if (url === "https://api.github.com/user") {
            identityCalls++;
            return Response.json({ id: 12345, login: "fixture-user" });
          }
          throw new Error("Unexpected fake endpoint.");
        }, { now: () => now });
        const attempt = await signIn.start("browser", true);
        now += 5_000;
        const poll = signIn.poll("browser", attempt.attemptId);
        await inFlight;
        if (action === "cancel") assert.deepEqual(await signIn.cancel("browser", attempt.attemptId), { status: "cancelled" });
        else await signIn.start("browser", true);
        release();
        assert.deepEqual(await poll, { status: "cancelled" }, `${action} during ${delayed}`);
        assert.equal(identityCalls, 0);
        assert.deepEqual(store.list(), []);
      });
    }
  }
});

test("a late older startup cannot supersede a newer startup for the same owner", async () => {
  await withStore(async store => {
    let firstEntered!: () => void;
    let release!: (response: Response) => void;
    const entered = new Promise<void>(resolve => { firstEntered = resolve; });
    let requests = 0;
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async () => {
      if (++requests === 1) {
        firstEntered();
        return await new Promise<Response>(resolve => { release = resolve; });
      }
      return deviceResponse();
    });
    const older = signIn.start("browser", true);
    await entered;
    const newer = await signIn.start("browser", true);
    release(deviceResponse());
    await assert.rejects(older, /superseded|cancelled/i);
    assert.equal((await signIn.poll("browser", newer.attemptId)).status, "pending");
  });
});

test("starting a replacement cancels an older startup even if the replacement fails, without affecting another owner", async () => {
  await withStore(async store => {
    const releases: ((response: Response) => void)[] = [];
    let entered!: () => void;
    const bothEntered = new Promise<void>(resolve => { entered = resolve; });
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async () => {
      if (releases.length === 2) return new Response(null, { status: 503 });
      return await new Promise<Response>(resolve => {
        releases.push(resolve);
        if (releases.length === 2) entered();
      });
    });
    const old = signIn.start("browser-a", true);
    const other = signIn.start("browser-b", true);
    await bothEntered;
    await assert.rejects(signIn.start("browser-a", true), /503/);
    releases[0](deviceResponse());
    releases[1](deviceResponse());
    await assert.rejects(old, /cancelled/i);
    const active = await other;
    assert.equal((await signIn.poll("browser-b", active.attemptId)).status, "pending");
    assert.deepEqual(store.list(), []);
  });
});

test("expired token responses do not trigger account verification", async () => {
  await withStore(async store => {
    let now = 1_000_000;
    let entered!: () => void;
    let release!: (response: Response) => void;
    const inFlight = new Promise<void>(resolve => { entered = resolve; });
    let identityCalls = 0;
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async input => {
      const url = String(input);
      if (url.endsWith("/device/code")) return deviceResponse();
      if (url.endsWith("/oauth/access_token")) {
        entered();
        return await new Promise<Response>(resolve => { release = resolve; });
      }
      identityCalls++;
      return Response.json({ id: 12345, login: "fixture-user" });
    }, { now: () => now });
    const attempt = await signIn.start("browser", true);
    now += 5_000;
    const poll = signIn.poll("browser", attempt.attemptId);
    await inFlight;
    now = attempt.expiresAt;
    release(tokenResponse());
    assert.match((await poll).error ?? "", /expired/i);
    assert.equal(identityCalls, 0);
    assert.deepEqual(store.list(), []);
  });
});

test("credential write failures reconcile queued cancellation at the commit point", async () => {
  for (const postCommit of [false, true]) {
    const root = await mkdtemp(join(tmpdir(), "happymachines-copilot-write-"));
    try {
      const file = join(root, "connections.json");
      await new ConnectionStore(file).init();
      let entered!: () => void;
      let release!: () => void;
      const writing = new Promise<void>(resolve => { entered = resolve; });
      const wait = new Promise<void>(resolve => { release = resolve; });
      const fail = async () => { entered(); await wait; throw new Error("synthetic write failure"); };
      const store = new ConnectionStore(file, postCommit ? fail : async () => {}, postCommit ? async () => {} : fail);
      await store.init();
      let now = 1_000_000;
      const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async input => {
        const url = String(input);
        if (url.endsWith("/device/code")) return deviceResponse();
        if (url.endsWith("/oauth/access_token")) return tokenResponse();
        if (url === "https://api.github.com/user") return Response.json({ id: 12345, login: "fixture-user" });
        throw new Error("Unexpected fake endpoint.");
      }, { now: () => now });
      const attempt = await signIn.start("browser", true);
      now += 5_000;
      const poll = signIn.poll("browser", attempt.attemptId);
      await writing;
      const cancel = signIn.cancel("browser", attempt.attemptId);
      release();
      const [result, cancelled] = await Promise.all([poll, cancel]);
      assert.equal(result.status, postCommit ? "completed" : "failed");
      assert.equal(cancelled.status, result.status);
      assert.match(result.error ?? "", postCommit ? /durability is unconfirmed/ : /could not save/i);
      assert.match(cancelled.error ?? "", postCommit ? /durability is unconfirmed/ : /could not save/i);
      assert.equal(store.list().length, postCommit ? 1 : 0);
      if (postCommit) assert.match((await signIn.poll("browser", attempt.attemptId)).error ?? "", /durability is unconfirmed/);
    } finally { await rm(root, { recursive: true, force: true }); }
  }
});

test("expiry while verifying identity prevents a credential commit", async () => {
  await withStore(async store => {
    let now = 1_000_000;
    let entered!: () => void;
    let release!: (response: Response) => void;
    const verifying = new Promise<void>(resolve => { entered = resolve; });
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async input => {
      const url = String(input);
      if (url.endsWith("/device/code")) return deviceResponse();
      if (url.endsWith("/oauth/access_token")) return tokenResponse();
      if (url === "https://api.github.com/user") {
        entered();
        return await new Promise<Response>(resolve => { release = resolve; });
      }
      throw new Error("Unexpected fake endpoint.");
    }, { now: () => now });
    const attempt = await signIn.start("browser", true);
    now += 5_000;
    const pending = signIn.poll("browser", attempt.attemptId);
    await verifying;
    now = attempt.expiresAt;
    release(Response.json({ id: 12345, login: "fixture-user" }));
    assert.match((await pending).error ?? "", /expired/i);
    assert.deepEqual(store.list(), []);
  });
});

test("cancellation during identity verification remains cancelled if the provider ignores abort", async () => {
  await withStore(async store => {
    let now = 1_000_000;
    let entered!: () => void;
    let release!: (response: Response) => void;
    const verifying = new Promise<void>(resolve => { entered = resolve; });
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async input => {
      const url = String(input);
      if (url.endsWith("/device/code")) return deviceResponse();
      if (url.endsWith("/oauth/access_token")) return tokenResponse();
      if (url === "https://api.github.com/user") {
        entered();
        return await new Promise<Response>(resolve => { release = resolve; });
      }
      throw new Error("Unexpected fake endpoint.");
    }, { now: () => now });
    const attempt = await signIn.start("browser", true);
    now += 5_000;
    const pending = signIn.poll("browser", attempt.attemptId);
    await verifying;
    assert.deepEqual(await signIn.cancel("browser", attempt.attemptId), { status: "cancelled" });
    release(Response.json({ id: 12345, login: "fixture-user" }));
    assert.deepEqual(await pending, { status: "cancelled" });
    assert.deepEqual(store.list(), []);
  });
});

test("startup cancellation and unknown recovery prevent delayed starts from creating an attempt", async () => {
  await withStore(async store => {
    let entered!: () => void;
    let release!: (response: Response) => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async () => {
      entered();
      return await new Promise<Response>(resolve => { release = resolve; });
    });
    const id = "11111111-1111-4111-8111-111111111111";
    const pending = signIn.start("browser", true, id);
    await started;
    await assert.rejects(signIn.cancel("other-browser", id), /not found/);
    assert.deepEqual(await signIn.cancel("browser", id), { status: "cancelled" });
    release(deviceResponse());
    await assert.rejects(pending, /cancelled/i);
    await assert.rejects(signIn.poll("browser", id), /not found/);
    await assert.rejects(signIn.start("browser", true, id), /no longer available/);

    const unknownId = "22222222-2222-4222-8222-222222222222";
    assert.deepEqual(await signIn.cancel("browser", unknownId), { status: "unknown" });
    await assert.rejects(signIn.start("browser", true, unknownId), /no longer available/);
    assert.deepEqual(store.list(), []);
  });
});

test("refresh rotates credentials atomically, enforces GitHub host binding, and preserves rotation for disconnect revocation", async () => {
  await withStore(async store => {
    let now = 4_000_000;
    await store.saveCopilot(savedCredential(now), true);
    let finishRefresh!: (response: Response) => void;
    let refreshStarted!: () => void;
    const started = new Promise<void>(resolve => { refreshStarted = resolve; });
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith("/oauth/access_token")) {
        refreshStarted();
        return await new Promise<Response>(resolve => { finishRefresh = resolve; });
      }
      if (url.endsWith("/grant")) return new Response(null, { status: 204 });
      throw new Error("Unexpected fake endpoint.");
    };
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client", clientSecret: "fake-client-secret" },
      fetcher, { now: () => now });
    const pending = signIn.accessToken("copilot-account");
    await started;
    await store.beginDisconnect("copilot-account");
    finishRefresh(tokenResponse(refreshedAccess, refreshedRefresh));
    await assert.rejects(pending, /disconnected while refreshing/i);
    assert.equal(await signIn.revoke("copilot-account"), true);
    const revoke = calls.find(call => call.url.endsWith("/grant"))!;
    assert.equal(revoke.init?.method, "DELETE");
    assert.equal(JSON.parse(String(revoke.init?.body)).access_token, refreshedAccess);
    assert.equal(signIn.configured(), true);
    await store.remove("copilot-account");
    signIn.endDisconnect("copilot-account");
    await store.endDisconnect("copilot-account");
    for (const token of [access, refresh, refreshedAccess, refreshedRefresh]) {
      assert.equal(store.outputRedactor.redact(token), "[redacted]", "late output includes retired and uncommitted rotation tokens");
    }
    assert.deepEqual(store.list().map(item => ({ disconnected: item.disconnected, provider: item.provider })),
      [{ disconnected: true, provider: "copilot" }]);
  });
});

test("refresh success is persisted and token providers reject other hosts and disconnected accounts", async () => {
  await withStore(async store => {
    let now = 5_000_000;
    await store.saveCopilot(savedCredential(now), true);
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async (_input, init) => {
      const request = new URLSearchParams(String(init?.body));
      assert.equal(request.get("client_id"), "oauth-client");
      assert.equal(request.get("grant_type"), "refresh_token");
      assert.equal(request.has("client_secret"), false);
      return tokenResponse(refreshedAccess, refreshedRefresh);
    }, { now: () => now });
    const provider = signIn.tokenProvider("copilot-account");
    await assert.rejects(async () => { await provider({ host: "github.enterprise.example", reason: "initial" }); },
      /only connected to github\.com/i);
    const token = await provider({ host: "https://github.com/", reason: "initial" });
    assert.equal(token.kind, "token");
    assert.equal(token.accessToken, refreshedAccess);
    assert.equal(store.getCopilot("copilot-account")?.refreshToken, refreshedRefresh);
    await store.remove("copilot-account");
    await assert.rejects(async () => { await provider({ host: "github.com", reason: "initial" }); }, /disconnected/i);
  });
});

test("Copilot refresh is shared by sign-in instances using the same store", async () => {
  await withStore(async store => {
    const now = 5_000_000;
    await store.saveCopilot(savedCredential(now));
    let calls = 0;
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    const fetcher: typeof fetch = async () => {
      calls++;
      entered();
      await gate;
      return tokenResponse(refreshedAccess, refreshedRefresh);
    };
    const first = new CopilotSignIn(store, { clientId: "oauth-client" }, fetcher, { now: () => now });
    const second = new CopilotSignIn(store, { clientId: "oauth-client" }, fetcher, { now: () => now });
    const a = first.accessToken("copilot-account");
    await started;
    const b = second.accessToken("copilot-account");
    release();
    assert.deepEqual(await Promise.all([a, b]), [refreshedAccess, refreshedAccess]);
    assert.equal(calls, 1);
    assert.equal(store.getCopilot("copilot-account")?.refreshToken, refreshedRefresh);
  });
});

test("Copilot model selection rejects disconnected accounts before catalog access or profile commit", async () => {
  await withStore(async store => {
    let fetches = 0;
    let catalogCalls = 0;
    let commits = 0;
    const signIn = new CopilotSignIn(store, { clientId: "oauth-client" }, async () => {
      fetches++;
      throw new Error("Unexpected provider request.");
    });
    await assert.rejects(signIn.selectModel("copilot-account", "copilot-model", async () => {
      catalogCalls++;
      return [{ id: "copilot-model" }];
    }, async () => { commits++; }), /disconnected/);
    assert.equal(fetches, 0);
    assert.equal(catalogCalls, 0);
    assert.equal(commits, 0);
  });
});

test("Copilot account runtimes receive an isolated environment without credentials or custom CLI overrides", () => {
  const environment = copilotRuntimeEnvironment("/private/copilot-home", {
    PATH: "/usr/bin", LANG: "en_US.UTF-8", HOME: "/private/user-home", COPILOT_GITHUB_TOKEN: "fake-canary",
    GITHUB_TOKEN: "another-canary", HAPPYMACHINES_GITHUB_OAUTH_CLIENT_SECRET: "server-secret",
    NODE_OPTIONS: "--require attacker.js", COPILOT_CLI_PATH: "/unreviewed/runtime",
    HTTPS_PROXY: "https://proxy.example", HTTPS_PROXY_AUTH: "proxy-secret",
    HTTP_PROXY: "http://user:password@proxy.example"
  });
  assert.deepEqual(environment, {
    PATH: "/usr/bin", LANG: "en_US.UTF-8", HTTPS_PROXY: "https://proxy.example",
    HOME: "/private/copilot-home", USERPROFILE: "/private/copilot-home"
  });
  assert.equal(JSON.stringify(environment).includes("canary"), false);
  assert.equal(JSON.stringify(environment).includes("server-secret"), false);
  assert.equal(JSON.stringify(environment).includes("proxy-secret"), false);
});
