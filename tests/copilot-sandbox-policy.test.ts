import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rename, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { CopilotClient, SandboxConfig } from "@github/copilot-sdk";
import { SdkAdapter } from "../server/sdk.js";
import { WebSearch } from "../server/web-search.js";
import type { RepositoryGrant } from "../server/repository.js";

test("Copilot policy follows scratch and repository lifecycle, and rejects unsafe transitions", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-copilot-policy-")));
  const scratch = join(root, "scratch"), next = join(root, "next"), credentials = join(root, "credentials");
  const repo = join(root, "repo"), tree = join(root, "tree");
  const configs: SandboxConfig[] = [];
  const directories: string[] = [];
  const createdDirectories: string[] = [];
  let version = "1.0.112", supported = true, deniedPaths = true, network = true, updateAccepted = true, sends = 0, failDirectory = false;
  let onAuth: (() => Promise<void>) | undefined;
  let updateGate: Promise<void> | undefined;
  let updateStarted: (() => void) | undefined;
  const session = {
    sessionId: "fixture",
    rpc: {
      options: { update: async ({ sandboxConfig }: { sandboxConfig: SandboxConfig }) => {
        configs.push(sandboxConfig); updateStarted?.(); await updateGate; return { success: updateAccepted };
      } },
      metadata: { setWorkingDirectory: async ({ workingDirectory }: { workingDirectory: string }) => {
        if (failDirectory) throw new Error("Synthetic metadata failure");
        directories.push(workingDirectory);
      } },
      plan: { readSqlTodosWithDependencies: async () => ({ rows: [] }) }
    },
    send: async () => { sends++; },
    disconnect: async () => {}, abort: async () => {}
  };
  const client = {
    start: async () => {}, stop: async () => [],
    getStatus: async () => ({ version }),
    getAuthStatus: async () => { await onAuth?.(); return { isAuthenticated: true }; },
    rpc: { sandbox: { getHostSupport: async () => ({ supported, capabilities: [
      { name: "shell", supported: true }, { name: "denied_paths", supported: deniedPaths },
      { name: "network", supported: network }
    ] }) } },
    createSession: async ({ sandboxConfig, workingDirectory }: { sandboxConfig: SandboxConfig; workingDirectory: string }) => {
      configs.push(sandboxConfig); createdDirectories.push(workingDirectory); return session;
    },
    resumeSession: async (_id: string, { sandboxConfig, workingDirectory }: { sandboxConfig: SandboxConfig; workingDirectory: string }) => {
      configs.push(sandboxConfig); createdDirectories.push(workingDirectory); return session;
    }
  } as unknown as CopilotClient;
  class FixtureAdapter extends SdkAdapter {
    protected override createCopilotClient(): CopilotClient { return client; }
  }
  const permission = async () => ({ kind: "approve" as const });
  try {
    await Promise.all([mkdir(scratch), mkdir(next), mkdir(credentials), mkdir(repo)]);
    const git = (...args: string[]) => execFileSync("git", args, { stdio: "pipe", env: {
      PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1"
    } });
    git("init", "-q", repo);
    git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-q", "--allow-empty", "-m", "fixture");
    git("-C", repo, "worktree", "add", "-q", "-b", "fixture", tree);
    const grant: RepositoryGrant = { path: repo, name: "fixture", scope: "edit", worktree: { path: tree, branch: "fixture" } };
    const adapter = new FixtureAdapter(scratch, new WebSearch({}), undefined, undefined, undefined, credentials);
    const created = await adapter.create(scratch, permission);
    assert.equal(createdDirectories.at(-1), scratch);
    assert.deepEqual(configs[0], {
      enabled: true, addCurrentWorkingDirectory: false, sandboxMcpServers: true, sandboxLspServers: true,
      sandboxExtensions: true, allowBypass: false, allowDevToolAccess: true,
      userPolicy: { filesystem: { readwritePaths: [scratch], deniedPaths: [credentials] },
        network: { allowOutbound: true, allowLocalNetwork: false } }
    });
    await created.send("fixture");
    await created.setWorkingDirectory(tree, "edit", grant);
    assert.deepEqual(configs[1].userPolicy?.filesystem, { readonlyPaths: [repo],
      readwritePaths: [tree, await realpath(join(repo, ".git"))], deniedPaths: [credentials] });
    await created.setWorkingDirectory(scratch);
    assert.deepEqual(configs[2], configs[0]);
    await created.setWorkingDirectory(scratch, "read", { path: repo, name: "fixture", scope: "session" });
    assert.deepEqual(configs[3].userPolicy?.filesystem, { readonlyPaths: [repo], deniedPaths: [credentials] });
    await created.setWorkingDirectory(scratch);
    updateAccepted = false;
    await assert.rejects(created.setWorkingDirectory(next), /did not apply/);
    assert.deepEqual(directories, [tree, scratch, scratch, scratch]);
    await assert.rejects(created.send("fixture"), /transition is unconfirmed/);
    updateAccepted = true;
    await created.setWorkingDirectory(scratch);
    failDirectory = true;
    await assert.rejects(created.setWorkingDirectory(next), /Synthetic metadata failure/);
    await assert.rejects(created.send("fixture"), /transition is unconfirmed/);
    failDirectory = false;
    await created.setWorkingDirectory(scratch);
    await assert.rejects(created.setWorkingDirectory(root), /overlaps/);
    const alias = join(root, "alias");
    await symlink(credentials, alias);
    await assert.rejects(created.setWorkingDirectory(alias), /overlaps/);
    const scratchAlias = join(root, "scratch-alias");
    await symlink(next, scratchAlias);
    await created.setWorkingDirectory(scratchAlias);
    assert.equal(directories.at(-1), next);
    assert.deepEqual(configs.at(-1)?.userPolicy?.filesystem, { readwritePaths: [next], deniedPaths: [credentials] });
    await created.setWorkingDirectory(scratch);
    let release!: () => void, started!: () => void;
    updateGate = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Promise<void>(resolve => { started = resolve; });
    updateStarted = started;
    const switching = created.setWorkingDirectory(next);
    await waiting;
    await assert.rejects(created.send("fixture"), /transition is unconfirmed/);
    await assert.rejects(created.setWorkingDirectory(scratch), /already in progress/);
    release();
    await switching;
    updateGate = undefined;
    updateStarted = undefined;
    await created.setWorkingDirectory(scratch);
    supported = false;
    await assert.rejects(created.send("fixture"), /backend unavailable/);
    supported = true;
    network = false;
    await assert.rejects(adapter.create(scratch, permission), /capability network unavailable/);
    network = true;
    deniedPaths = false;
    await assert.rejects(adapter.resume("fixture", scratch, permission), /denied_paths/);
    deniedPaths = true;
    version = "1.0.111";
    await assert.rejects(adapter.create(scratch, permission), /cannot enforce/);
    version = "1.0.112";
    const resumed = await adapter.resume("fixture", scratch, permission);
    assert.deepEqual(configs.at(-1), configs[0]);
    assert.equal(createdDirectories.at(-1), scratch);
    await resumed.disconnect();
    const resumedEdit = await adapter.resume("fixture", scratch, permission, grant);
    assert.equal(createdDirectories.at(-1), tree);
    assert.deepEqual(configs.at(-1)?.userPolicy?.filesystem, { readonlyPaths: [repo],
      readwritePaths: [tree, await realpath(join(repo, ".git"))], deniedPaths: [credentials] });
    await resumedEdit.disconnect();
    for (const operation of ["create", "resume"] as const) {
      const mutable = join(root, `mutable-${operation}`);
      await mkdir(mutable);
      onAuth = async () => { await rename(mutable, `${mutable}-original`); await symlink(next, mutable); };
      const previousCount = createdDirectories.length;
      await assert.rejects(operation === "create" ? adapter.create(mutable, permission) :
        adapter.resume("fixture", mutable, permission), /became a symlink/);
      assert.equal(createdDirectories.length, previousCount);
      onAuth = undefined;
    }
    await rename(credentials, join(root, "moved"));
    await symlink(join(root, "moved"), credentials);
    await assert.rejects(created.send("fixture"), /symlink/);
    await rm(credentials);
    await mkdir(credentials);
    await assert.rejects(created.send("fixture"), /changed identity/);
    await assert.rejects(adapter.resume("fixture", scratch, permission), /changed identity/);
    assert.equal(sends, 1);
    await created.disconnect();
    await adapter.stop();
  } finally { await rm(root, { recursive: true, force: true }); }
});
