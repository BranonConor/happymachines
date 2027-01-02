import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ConnectionStore } from "../server/connections.js";
import { GitHubActions, githubCliEnvironment, validateGitHubCreate, validateGitHubRun,
  githubAuthEvidence, type GitHubRunner } from "../server/github-actions.js";
import { mergeGitHubOutcomes } from "../server/github-outcomes.js";

const account = (login = "fixture", tokenSource = "keyring") => JSON.stringify([{ login, active: true, state: "success", tokenSource }]);
const create = { owner: "fixture", name: "app", description: "Synthetic application" };
async function fixture(t: test.TestContext, override?: GitHubRunner) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-github-actions-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = new ConnectionStore(join(root, "connections.json"));
  await store.init();
  const calls: { args: string[]; cwd: string; profile?: string }[] = [];
  const run: GitHubRunner = async (args, cwd, profile) => {
    calls.push({ args, cwd, profile });
    if (override) return override(args, cwd, profile);
    if (args[0] === "auth") return account();
    if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
    if (args[0] === "repo" && args[1] === "create") return "https://github.com/fixture/app\n";
    if (args[0] === "repo" && args[1] === "view") return JSON.stringify({ nameWithOwner: "fixture/app",
      url: "https://github.com/fixture/app", isPrivate: true });
    return "synthetic result";
  };
  return { root, store, calls, run, actions: new GitHubActions(store, root, run) };
}

test("secure capability detection projects metadata, pins execution identity and never inherits tokens", async t => {
  const { actions, calls, root } = await fixture(t);
  assert.equal((await actions.check()).status, "connected");
  const count = calls.length;
  await actions.check();
  assert.equal(calls.length, count, "status is cached");
  assert.equal(calls[0]!.profile, undefined, "only initial supported status uses the host profile");
  assert.ok(calls[1]!.profile?.startsWith(root));
  assert.equal(calls[2]!.profile, calls[1]!.profile, "identity and execution use the same profile");
  const profile = calls[1]!.profile!;
  const text = await readFile(join(profile, "hosts.yml"), "utf8");
  assert.ok(text.includes("user: fixture"));
  assert.ok(!text.includes("token"));
  assert.equal((await stat(profile)).mode & 0o777, 0o700);
  assert.equal((await stat(join(profile, "hosts.yml"))).mode & 0o777, 0o600);
  const env = githubCliEnvironment("/synthetic/home", "/synthetic/bin");
  for (const key of ["GH_TOKEN", "GITHUB_TOKEN", "COPILOT_GITHUB_TOKEN", "OPENAI_API_KEY", "ANTHROPIC_API_KEY",
    "GH_CONFIG_DIR", "NODE_OPTIONS", "HTTP_PROXY", "SSH_AUTH_SOCK"]) assert.equal(env[key], undefined);
  assert.ok(calls.every(call => !call.args.includes("--show-token") && call.args[1] !== "token"));
});

for (const tokenSource of ["oauth_token", "GH_TOKEN", "default"]) {
  test(`refuses ${tokenSource} storage without credentials or login`, async t => {
    const { actions, calls } = await fixture(t, async () => account("fixture", tokenSource));
    const status = await actions.check(true);
    assert.equal(status.status, "failed");
    assert.match(status.message, /secure keyring/);
    assert.equal(calls.length, 1);
    await assert.rejects(actions.create(create, async () => true), /secure keyring/);
    assert.ok(calls.every(call => call.args[0] === "auth"));
  });
}

test("rejects identity mismatch in the isolated execution environment", async t => {
  const { actions } = await fixture(t, async args => args[0] === "auth" ? account() :
    JSON.stringify({ login: "other", id: 456 }));
  assert.match((await actions.check()).message, /identity/);
});

test("disconnect persists across restart without logging out shared gh", async t => {
  const { actions, calls, store, root, run } = await fixture(t);
  await actions.check();
  await actions.disconnect();
  const count = calls.length;
  const next = new GitHubActions(store, root, run);
  assert.equal((await next.check()).status, "disconnected");
  assert.equal(calls.length, count);
  assert.equal((await next.check(true)).status, "connected");
  assert.ok(calls.every(call => call.args[1] !== "logout"));
});

test("disconnect during identity verification cannot restore capability", async t => {
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { started = resolve; });
  const { actions, store } = await fixture(t, async args => {
    if (args[0] === "auth") return account();
    started(); await gate;
    return JSON.stringify({ login: "fixture", id: 123 });
  });
  const checking = actions.check(true);
  await ready;
  await actions.disconnect();
  release();
  assert.equal((await checking).status, "disconnected");
  assert.equal(store.gitHubCapability().disabled, true);
});

test("create defaults private, requires policy authorization and verifies returned identity", async t => {
  const { actions, calls } = await fixture(t);
  let detail = "";
  await assert.rejects(actions.create(create, async () => false), /denied/);
  assert.ok(!calls.some(call => call.args[1] === "create"));
  const result = JSON.parse(await actions.create(create, async request => {
    detail = request.detail;
    assert.equal(request.highImpact, false);
    return true;
  }));
  assert.match(detail, /Account: fixture[\s\S]*fixture\/app[\s\S]*private/);
  assert.equal(result.url, "https://github.com/fixture/app");
  assert.equal(result.adoptionRequired, true);
  const mutation = calls.find(call => call.args[1] === "create")!;
  assert.ok(mutation.args.includes("--private"));
  assert.ok(mutation.profile);
  await assert.rejects(actions.create(create, async () => true), /already attempted/);
  assert.equal(calls.filter(call => call.args[1] === "create").length, 1);
});

for (const failure of ["timeout", "conflict", "unexpected-url", "identity"]) {
  test(`creation ${failure} is not retried, including after restart`, async t => {
    const { actions, calls, store, root, run } = await fixture(t, async args => {
      if (args[0] === "auth") return account();
      if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
      if (args[1] === "create") {
        if (failure === "timeout" || failure === "conflict") throw new Error(failure);
        return failure === "unexpected-url" ? "https://example.com/app" : "https://github.com/fixture/app";
      }
      return JSON.stringify({ nameWithOwner: "other/app", url: "https://github.com/other/app", isPrivate: false });
    });
    await assert.rejects(actions.create(create, async () => true), /uncertain/);
    const next = new GitHubActions(store, root, run);
    await assert.rejects(next.create(create, async () => true), /already attempted/);
    assert.equal(calls.filter(call => call.args[1] === "create").length, 1);
    assert.ok(!(await readFile(join(root, "connections.json"), "utf8")).includes("Synthetic application"),
      "mutation audit stores no prompts or credentials");
  });
}

test("revocation or cancellation after approval prevents mutation", async t => {
  const { actions, calls, store } = await fixture(t);
  await assert.rejects(actions.create(create, async () => { await actions.disconnect(); return true; }), /changed/);
  assert.ok(!calls.some(call => call.args[1] === "create"));
  assert.equal(store.gitHubCapability().disabled, true, "post-approval identity check cannot undo disconnect");
  assert.equal(actions.status().status, "disconnected");
});

test("operation errors with valid auth preserve connected status", async t => {
  const { actions } = await fixture(t, async args => {
    if (args[0] === "auth") return account();
    if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
    throw new Error("Synthetic issue unavailable");
  });

  await actions.check(true);
  await assert.rejects(actions.execute({ repository: "fixture/app", args: ["issue", "list"] }, async () => true),
    /issue unavailable/);
  assert.equal(actions.status().status, "connected");
});

test("operation errors expire only on authoritative failed status, not status-check transport failure", async t => {
  for (const mode of ["revoked", "offline", "disconnect"] as const) {
    let failed = false;
    const { actions, store } = await fixture(t, async args => {
      if (args[0] === "auth") {
        if (failed && mode === "offline") throw new Error("Synthetic network unavailable");
        if (failed && mode === "revoked") return JSON.stringify([{ login: "fixture", active: true, state: "failure", tokenSource: "keyring" }]);
        return account();
      }
      if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
      failed = true;
      if (mode === "disconnect") await actions.disconnect();
      throw new Error("Synthetic operation failure");
    });
    await actions.check(true);
    await assert.rejects(actions.execute({ repository: "fixture/app", args: ["issue", "list"] }, async () => true), /operation failure/);
    assert.equal(actions.status().status, mode === "revoked" ? "expired" : mode === "disconnect" ? "disconnected" : "connected");
    if (mode === "offline") {
      assert.equal((await actions.check()).status, "connected", "normal refresh cannot infer expiry from transport failure");
      await assert.rejects(actions.execute({ repository: "fixture/app", args: ["issue", "list"] }, async () => true), /operation failure/);
      assert.equal(actions.status().status, "connected");
    }
    if (mode === "disconnect") assert.equal(store.gitHubCapability().disabled, true);
  }
});

test("repository creation validates explicit inputs", () => {
  assert.equal(validateGitHubCreate(create).visibility, "private");
  for (const value of [{ ...create, owner: "--help" }, { ...create, name: "../bad" },
    { ...create, name: "x.git" }, { ...create, visibility: "internal" },
    { ...create, description: "secret\ncommand" }, { ...create, token: "synthetic" }]) {
    assert.throws(() => validateGitHubCreate(value));
  }
});

test("structured CLI supports broad routine operations but refuses credential/host/shell bypasses", () => {
  for (const args of [["repo", "list"], ["search", "repos", "app"], ["issue", "create", "--title", "Fix", "--body", "Details"],
    ["pr", "checks"], ["run", "view", "123"]]) assert.ok(validateGitHubRun({ args, repository: "fixture/app" }));
  for (const args of [["auth", "token"], ["api", "user"], ["extension", "exec", "x"],
    ["repo", "delete", "fixture/app"], ["pr", "merge"], ["pr", "view", "--repo=other/app"],
    ["pr", "view", "-Rother/app"], ["pr", "view", "--jq", "env"],
    ["issue", "create", "--body-file", "/secret"], ["pr", "view", "--hostname", "example.com"]]) {
    assert.throws(() => validateGitHubRun({ args, repository: "fixture/app" }));
  }
});

test("routine CLI actions use existing policy and pinned execution, never bypass repository denial", async t => {
  const { actions, calls } = await fixture(t);
  const input = { repository: "fixture/app", args: ["issue", "list"] };
  await assert.rejects(actions.execute(input, async () => false), /outside/);
  assert.ok(!calls.some(call => call.args[0] === "issue"));
  assert.equal(await actions.execute(input, async request => {
    assert.equal(request.repository, "fixture/app"); assert.equal(request.write, false); return true;
  }, () => true, "/synthetic/worktree"), "synthetic result");
  const call = calls.find(item => item.args[0] === "issue")!;
  assert.deepEqual(call.args, ["issue", "list", "--repo", "fixture/app"]);
  assert.equal(call.cwd, "/synthetic/worktree");
  assert.ok(call.profile);
});

test("legacy single outcome and per-mutation results coexist without losing either repository", async t => {
  const { actions, store } = await fixture(t);
  const reference = JSON.stringify(["ceo", "assignment", "task"]);
  await store.reserveGitHubMutation("legacy", () => {});
  await store.saveGitHubCreationResult("legacy", reference, { fullName: "fixture/legacy",
    url: "https://github.com/fixture/legacy", visibility: "private" });
  await store.reserveGitHubMutation("new", () => {});
  await store.saveGitHubCreationResult("new", `${reference}:new`, { fullName: "fixture/new",
    url: "https://github.com/fixture/new", visibility: "private" });
  assert.deepEqual(actions.creationResults(reference).map(result => result.fullName), ["fixture/legacy", "fixture/new"]);
});

test("one auth classifier treats incomplete evidence consistently across refresh and operation errors", async t => {
  const valid = { login: "fixture", active: true, state: "success", tokenSource: "keyring" };
  const cases: { value: unknown; evidence: "valid" | "invalid" | "unknown" }[] = [
    { value: [valid], evidence: "valid" }, { value: [], evidence: "invalid" },
    ...[null, {}, [null], [{}], [valid, valid]].map(value => ({ value, evidence: "unknown" as const })),
    ...Object.keys(valid).flatMap(key => {
      const missing: Record<string, unknown> = { ...valid }; delete missing[key];
      return [{ value: [missing], evidence: "unknown" as const },
        { value: [{ ...valid, [key]: null }], evidence: "unknown" as const }];
    }),
    ...["oauth_token", "GH_TOKEN", "default"].map(tokenSource => ({ value: [{ ...valid, tokenSource }], evidence: "invalid" as const })),
    { value: [{ ...valid, state: "failure" }], evidence: "invalid" },
    { value: [{ ...valid, login: "other" }], evidence: "invalid" },
    { value: [{ ...valid, state: "unrecognized" }], evidence: "unknown" },
    { value: [{ ...valid, tokenSource: "unrecognized" }], evidence: "unknown" },
  ];
  for (const entry of cases) {
    assert.equal(githubAuthEvidence(entry.value, "fixture"), entry.evidence);
    for (const path of ["refresh", "operation"] as const) {
      let changed = false;
      const { actions, calls } = await fixture(t, async args => {
        if (args[0] === "auth") return changed ? JSON.stringify(entry.value) : account();
        if (args[0] === "api") return JSON.stringify({ login: "fixture", id: 123 });
        throw new Error("Synthetic operation failed");
      });
      await actions.check(true); changed = true;
      if (path === "refresh") await actions.check(false, true);
      else await assert.rejects(actions.execute({ repository: "fixture/app", args: ["issue", "list"] }, async () => true), /operation failed/);
      assert.equal(actions.status().status, entry.evidence === "invalid" ? "expired" : "connected", `${path} ${JSON.stringify(entry.value)}`);
      if (entry.evidence === "unknown") {
        await assert.rejects(actions.create(create, async () => true), /changed/);
        assert.ok(!calls.some(call => call.args[1] === "create"));
      }
    }
  }
});

test("creation outcome validation rejects malformed and unbounded collections", () => {
  const valid = { fullName: "fixture/app", url: "https://github.com/fixture/app", visibility: "private" };
  for (const value of [null, {}, [null], [1], [{ ...valid, url: "javascript:bad" }],
    [{ ...valid, fullName: "fixture/../bad" }], [{ ...valid, visibility: "internal" }],
    [{ ...valid, token: "synthetic" }], Array(1001).fill(valid)]) {
    assert.throws(() => mergeGitHubOutcomes(value));
  }
});

test("reconciliation preserves room order for overlapping private outcomes and appends only missing results", () => {
  const first = { fullName: "fixture/first", url: "https://github.com/fixture/first", visibility: "private" as const };
  const second = { ...first, fullName: "fixture/second", url: "https://github.com/fixture/second" };
  const third = { ...first, fullName: "fixture/third", url: "https://github.com/fixture/third" };
  const room = [first, second];
  const once = mergeGitHubOutcomes(room, [second], [first]);
  const twice = mergeGitHubOutcomes(once, [second], [first]);
  assert.deepEqual(twice, room);
  assert.deepEqual(mergeGitHubOutcomes(twice, [first, third]), [first, second, third]);
});
