import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildMacTerminalLoginCommand, ClaudeCodeIdentity, CLAUDE_NATIVE_CONNECTION_ID } from "../server/claude-identity.js";
import { ConnectionStore } from "../server/connections.js";

test("native auth status runs a fake CLI with credentials filtered and reports login without entitlement claims", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-native-status-"));
  const bin = join(root, "bin");
  const cli = join(bin, "claude");
  const store = new ConnectionStore(join(root, "connections.json"));
  try {
    await mkdir(bin);
    await store.init();
    await writeFile(cli, `#!/bin/sh
if [ "\${ANTHROPIC_API_KEY+x}" = x ] || [ "\${CLAUDE_CODE_OAUTH_TOKEN+x}" = x ]; then
  exit 3
fi
printf '%s' '{"loggedIn":false,"authMethod":"none","configDirectory":"/not-read"}'
exit 1
`);
    await chmod(cli, 0o700);
    const identity = new ClaudeCodeIdentity(store, {
      env: { PATH: bin, HOME: root, ANTHROPIC_API_KEY: "synthetic-env-canary",
        CLAUDE_CODE_OAUTH_TOKEN: "synthetic-cli-canary" },
      platform: "linux"
    });
    const status = await identity.status();
    assert.deepEqual(status, { available: true, authenticated: false, connected: false });
    const login = await identity.connect();
    assert.equal(login.state, "manual");
    assert.match(login.message, /run `claude auth login`/);
    assert.equal(store.isClaudeNativeEnabled(), false);
    assert.doesNotMatch(await readFile(join(root, "connections.json"), "utf8"), /synthetic-(?:env|cli)-canary|configDirectory/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("native identity connects, selects only CLI default, and disconnects without signing out", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-native-lifecycle-"));
  const store = new ConnectionStore(join(root, "connections.json"));
  let authenticated = false;
  const launched: string[] = [];
  try {
    await store.init();
    const identity = new ClaudeCodeIdentity(store, {
      platform: "darwin",
      env: { HOME: root, PATH: "/synthetic" },
      resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => ({ code: authenticated ? 0 : 1, stdout: JSON.stringify({ loggedIn: authenticated }) }),
      openTerminal: async executable => { launched.push(executable); }
    });
    const login = await identity.connect();
    assert.equal(login.state, "waiting");
    assert.match(login.message, /own Terminal sign-in/);
    assert.deepEqual(launched, ["/synthetic/claude"]);
    assert.deepEqual(await identity.status(), { available: true, authenticated: false, connected: false });
    authenticated = true;
    const status = await identity.status();
    assert.deepEqual(status, { available: true, authenticated: true, connected: true });
    assert.equal(identity.connection(status)?.id, CLAUDE_NATIVE_CONNECTION_ID);
    assert.equal(identity.connection(status)?.planUsage, false);
    assert.deepEqual(await identity.models(), [{ id: "default", name: "Claude Code default" }]);
    const operation = identity.beginOperation();
    await identity.disconnect();
    assert.equal(operation.signal.aborted, true);
    operation.release();
    assert.deepEqual(await identity.status(), { available: true, authenticated: true, connected: false });
    assert.equal(store.isClaudeNativeEnabled(), false);
    const persisted = await readFile(join(root, "connections.json"), "utf8");
    assert.match(persisted, /"claudeNativeEnabled":false/);
    assert.doesNotMatch(persisted, /token|oauth|claudeCredentials/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Terminal login explicitly exports configured Claude config with shell-safe quoting", () => {
  const command = buildMacTerminalLoginCommand("/synthetic/claude's binary",
    { CLAUDE_CONFIG_DIR: "/tmp/claude's config; touch /tmp/never-run" });
  assert.equal(command,
    "export CLAUDE_CONFIG_DIR='/tmp/claude'\\''s config; touch /tmp/never-run'; '/synthetic/claude'\\''s binary' auth login");
  assert.equal(buildMacTerminalLoginCommand("/synthetic/claude", {}), "'/synthetic/claude' auth login");
});

test("disconnect invalidates an executable check already in flight", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-native-race-"));
  const store = new ConnectionStore(join(root, "connections.json"));
  let release!: () => void;
  let started!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  let resolutions = 0;
  try {
    await store.init();
    await store.setClaudeNativeEnabled(true);
    const identity = new ClaudeCodeIdentity(store, {
      platform: "linux", runStatus: async () => ({ code: 0, stdout: '{"loggedIn":true}' }),
      resolveExecutable: async () => {
        resolutions++;
        if (resolutions === 2) { started(); await blocked; }
        return "/synthetic/claude";
      }
    });
    const check = identity.requireExecutable();
    await entered;
    await store.beginDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    const disconnect = identity.disconnect();
    release();
    await assert.rejects(check, /disconnected while checking/);
    await disconnect;
    await store.endDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    assert.equal(store.isClaudeNativeEnabled(), false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("a completed disconnect invalidates a held native connect status check", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-connect-disconnect-race-"));
  const store = new ConnectionStore(join(root, "connections.json"));
  let release!: () => void;
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  try {
    await store.init();
    await store.setClaudeNativeEnabled(true);
    const identity = new ClaudeCodeIdentity(store, {
      platform: "darwin",
      resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => { started(); await waiting; return { code: 0, stdout: '{"loggedIn":true}' }; },
      openTerminal: async () => { throw new Error("A stale connect must not open Terminal."); }
    });
    const connecting = identity.connect();
    await entered;
    await store.beginDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    await identity.disconnect();
    await store.endDisconnect(CLAUDE_NATIVE_CONNECTION_ID);
    release();
    await assert.rejects(connecting, /cancelled by a disconnect/);
    assert.equal(store.isClaudeNativeEnabled(), false);
  } finally { release(); await rm(root, { recursive: true, force: true }); }
});

test("missing, malformed and failed CLI status remain actionable and never enable an identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "hm-claude-native-failure-"));
  const store = new ConnectionStore(join(root, "connections.json"));
  try {
    await store.init();
    const missing = new ClaudeCodeIdentity(store, { env: { PATH: "" }, platform: "linux" });
    const missingStatus = await missing.status();
    assert.equal(missingStatus.available, false);
    assert.match(missingStatus.error ?? "", /Install Claude Code/);
    assert.equal((await missing.connect()).state, "unavailable");

    const malformed = new ClaudeCodeIdentity(store, {
      platform: "linux", resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => ({ code: 0, stdout: '{"loggedIn":"yes"}' })
    });
    const malformedStatus = await malformed.status();
    assert.equal(malformedStatus.available, true);
    assert.match(malformedStatus.error ?? "", /unsupported authentication status/);
    assert.equal((await malformed.connect()).state, "unavailable");
    assert.equal(store.isClaudeNativeEnabled(), false);

    const unsuccessful = new ClaudeCodeIdentity(store, {
      platform: "linux", resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => ({ code: 1, stdout: '{"loggedIn":true}' })
    });
    const unsuccessfulStatus = await unsuccessful.status();
    assert.equal(unsuccessfulStatus.connected, false);
    assert.match(unsuccessfulStatus.error ?? "", /inconsistent authentication status/);

    const failed = new ClaudeCodeIdentity(store, {
      platform: "linux", resolveExecutable: async () => "/synthetic/claude",
      runStatus: async () => { throw new Error("synthetic process failure"); }
    });
    assert.match((await failed.status()).error ?? "", /synthetic process failure/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
