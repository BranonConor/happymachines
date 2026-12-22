import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChatGPTSignIn, ConnectionStore } from "../server/connections.js";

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
    const claude = await restored.saveClaude("fake-claude-token");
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
    const claude = await store.saveClaude("claude-oauth-secret-token-value");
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
    const authorization = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback"));
    assert.equal(authorization.searchParams.get("response_type"), "code");
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authorization.searchParams.get("code_challenge"));
    assert.ok(authorization.searchParams.get("state"));
    assert.ok(authorization.searchParams.get("nonce"));
    assert.match(authorization.searchParams.get("scope") ?? "", /chatgpt\.tokens\.use\.direct/);

    const base = { id: "openai-account", provider: "chatgpt" as const, clientId: "client-id", subject: "subject",
      idToken: "id-token", accessToken: "openai-access-secret", refreshToken: "refresh-secret",
      scopes: ["openid", "chatgpt.tokens.use.direct"], expiresAt: Date.now() + 3_600_000, updatedAt: Date.now() };
    await store.save(base);
    assert.equal(await signin.planAccessToken(base.id), "openai-access-secret");
    assert.equal(JSON.stringify(store.list()).includes("openai-access-secret"), false);
    await store.save({ ...base, id: "signin-only", scopes: ["openid"] });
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
    const authorize = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback"));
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
    const reconnect = new URL(signin.start("http://127.0.0.1:4173/auth/openai/callback", account.id));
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
    await store.save(credential);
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
    assert.deepEqual(await Promise.all([signin.accessToken(credential.id), signin.accessToken(credential.id)]),
      ["rotated-access", "rotated-access"]);
    assert.equal(refreshCalls, 1);
    assert.equal(await signin.revoke(credential.id), true);
    assert.equal(revokedToken, "rotated-refresh");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
