import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pullRequestEvidenceScope } from "../server/task-review-evidence.js";
import { createMeetingIntegrationWorktree, previewBranchSetIntegration, publishMeetingIntegrationWorktree, readWorktreeDiff,
  repositoryTool, researchRepository, validatePublishWorktree, validateRepository, type RepositoryGrant } from "../server/repository.js";

test("GitHub review evidence only matches the displayed code at the same clean commit", () => {
  const head = "a".repeat(40);
  assert.equal(pullRequestEvidenceScope(head, head.toUpperCase(), false), "current");
  assert.equal(pullRequestEvidenceScope(head, head, true), "committed-only");
  assert.equal(pullRequestEvidenceScope(head, "b".repeat(40), false), "different");
  assert.equal(pullRequestEvidenceScope(head, undefined, false), "unknown");
  assert.equal(pullRequestEvidenceScope(head, head), "unknown");
});

test("research tool reads only bounded tracked text, refuses secrets, untracked files and symlink escapes", async () => {
  const parent = await mkdtemp(join(tmpdir(), "agentcorp-research-"));
  const root = join(parent, "repo");
  try {
    await mkdir(root);
    execFileSync("git", ["init", "-q", root]);
    await mkdir(join(root, "src"));
    await mkdir(join(root, "private"));
    await writeFile(join(root, "src", "summary.md"), "# Safe tracked summary");
    await writeFile(join(root, "private", "notes.txt"), "not for research");
    await writeFile(join(root, ".env"), "TEST_PLACEHOLDER=not-a-real-secret");
    await writeFile(join(root, "secrets.json"), "{\"example\":\"not a real secret\"}");
    await writeFile(join(root, "scratch.txt"), "untracked");
    await writeFile(join(root, ".gitignore"), "forced-ignored.txt\n");
    await writeFile(join(root, "forced-ignored.txt"), "not for research");
    await writeFile(join(root, "large.txt"), "a".repeat(65 * 1024));
    await writeFile(join(root, "binary.dat"), "text\0binary");
    await writeFile(join(parent, "outside.txt"), "outside repo");
    await symlink(join(parent, "outside.txt"), join(root, "escape.txt"));
    await symlink(parent, join(root, "src", "linked"));
    execFileSync("git", ["-C", root, "add", "src/summary.md", "private/notes.txt", ".env", "secrets.json", "large.txt", "binary.dat", "escape.txt", "src/linked"]);
    execFileSync("git", ["-C", root, "add", "-f", "forced-ignored.txt"]);
    const grant = await validateRepository(root);
    assert.equal(grant.path, await realpath(root));
    const listing = JSON.parse(await researchRepository(grant, "list", "")) as { entries: { path: string; kind: string }[] };
    assert.ok(listing.entries.some(item => item.path === "src" && item.kind === "directory"));
    const srcListing = JSON.parse(await researchRepository(grant, "list", "src")) as { entries: { path: string }[] };
    assert.ok(srcListing.entries.some(item => item.path === "src/summary.md"));
    for (const excluded of [".env", "secrets.json", "private/notes.txt", "scratch.txt", "src/linked", "forced-ignored.txt"]) {
      assert.equal(listing.entries.some(item => item.path === excluded) ||
        srcListing.entries.some(item => item.path === excluded), false);
      await assert.rejects(researchRepository(grant, "read", excluded));
    }
    assert.match(await researchRepository(grant, "read", "src/summary.md"), /Safe tracked summary/);
    let allowed = true;
    let checks = 0;
    const tool = repositoryTool(async identity => {
      checks++;
      if (checks === 2) allowed = false;
      return identity === "Fixture/fixture" && allowed ? grant : undefined;
    });
    await assert.rejects(async () => tool.handler!({ repository: "Fixture/fixture", action: "read", path: "src/summary.md" },
      {} as never), /revoked while research/);
    assert.equal(checks, 2, "policy checked both before and after an in-flight read");
    let current = grant;
    const swapped = repositoryTool(async () => {
      const result = current;
      current = { ...grant, name: "Fixture/another-snapshot" };
      return result;
    });
    await assert.rejects(async () => swapped.handler!({ repository: "Fixture/fixture", action: "list", path: "" },
      {} as never), /identity changed/);
    await assert.rejects(async () => tool.handler!({ repository: "Fixture/other", action: "list", path: "" },
      {} as never), /No effective read access/);
    await assert.rejects(researchRepository(grant, "read", "escape.txt"), /exact tracked/);
    await assert.rejects(researchRepository(grant, "read", "large.txt"), /64 KiB/);
    await assert.rejects(researchRepository(grant, "read", "binary.dat"), /Binary/);
    for (const escape of ["../outside.txt", "/etc/passwd", "src/../../outside.txt", ".git/config"]) {
      await assert.rejects(researchRepository(grant, "read", escape));
    }
    await assert.rejects(validateRepository(join(root, "src")), /root/);
    await assert.rejects(validateRepository("relative/repo"), /absolute/);
    const alias = join(parent, "repo-alias");
    await symlink(root, alias);
    assert.equal((await validateRepository(alias)).path, await realpath(root));
    await assert.rejects(researchRepository({ path: alias, name: "alias" }, "list", ""), /symlink/);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("branch evidence covers omitted text, binary assets, new files, and the check configuration", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-branch-evidence-")));
  try {
    const git = (...args: string[]) => execFileSync("git", ["-C", root, ...args]);
    git("init", "-q", "-b", "main");
    await writeFile(join(root, "a-visible.txt"), "main\n");
    await writeFile(join(root, "y-binary.dat"), Buffer.from([0, 1, 2]));
    await writeFile(join(root, "z-omitted.txt"), "main\n");
    git("add", ".");
    git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-qm", "Initial fixture");
    git("switch", "-qc", "work/review");
    const grant: RepositoryGrant = { path: root, name: "Fixture/evidence", scope: "edit",
      worktree: { path: root, branch: "work/review" } };
    const read = (maxFiles: number, committedOnly = false) =>
      readWorktreeDiff(grant, "work/review", { maxFiles, committedOnly });

    await writeFile(join(root, "a-visible.txt"), "work\n");
    await writeFile(join(root, "y-binary.dat"), Buffer.from([0, 1, 3]));
    await writeFile(join(root, "z-omitted.txt"), "beta\n");
    await writeFile(join(root, "new-file.txt"), "new text\n");
    const first = await read(1);
    const full = await read(60);
    const committed = await read(1, true);
    assert.deepEqual(first.files.map(file => file.path), ["a-visible.txt"]);
    assert.equal(first.fileListTruncated, true);
    assert.equal(first.contentFingerprint, full.contentFingerprint);
    assert.match(full.files.find(file => file.path === "new-file.txt")?.patch ?? "", /\+new text/);

    await writeFile(join(root, "z-omitted.txt"), "zeta\n");
    const changedText = await read(1);
    assert.deepEqual(changedText.files, first.files);
    assert.notEqual(changedText.contentFingerprint, first.contentFingerprint);
    await writeFile(join(root, "y-binary.dat"), Buffer.from([0, 1, 4]));
    const changedBinary = await read(1);
    assert.notEqual(changedBinary.contentFingerprint, changedText.contentFingerprint);
    await writeFile(join(root, "new-file.txt"), "new line\n");
    const changedNewFile = await read(1);
    assert.notEqual(changedNewFile.contentFingerprint, changedBinary.contentFingerprint);
    await mkdir(join(root, ".happymachines"));
    await writeFile(join(root, ".happymachines", "checks.json"), "{}\n");
    const changedProfile = await read(1);
    assert.notEqual(changedProfile.contentFingerprint, changedNewFile.contentFingerprint);
    assert.deepEqual(changedProfile.files, first.files);
    assert.equal((await read(60, true)).contentFingerprint, committed.contentFingerprint);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("single Edit worktree preview compares the worker commit with its default-branch ancestor", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-single-branch-")));
  const repo = join(root, "repo");
  const worktree = join(root, "worker");
  const branch = "work/review";
  const git = (path: string, ...args: string[]) =>
    execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();
  const commit = (path: string, message: string) => git(path, "-c", "user.name=Fixture", "-c",
    "user.email=fixture@example.test", "commit", "-qm", message);
  try {
    await mkdir(repo);
    git(repo, "init", "-qb", "main");
    await writeFile(join(repo, "guide.txt"), "Original guide\n");
    git(repo, "add", "guide.txt");
    commit(repo, "Start guide");
    const baseCommit = git(repo, "rev-parse", "HEAD");
    git(repo, "worktree", "add", "-qb", branch, worktree);

    await writeFile(join(repo, "main-only.txt"), "Default branch change\n");
    git(repo, "add", "main-only.txt");
    commit(repo, "Advance main independently");
    const mainCommit = git(repo, "rev-parse", "HEAD");
    await writeFile(join(worktree, "guide.txt"), "Worker guide\n");
    git(worktree, "add", "guide.txt");
    commit(worktree, "Edit guide");
    const workerCommit = git(worktree, "rev-parse", "HEAD");
    const workerTree = git(worktree, "rev-parse", "HEAD^{tree}");
    const grant: RepositoryGrant = { path: repo, name: "Fixture/review", scope: "edit",
      worktree: { path: worktree, branch } };

    const preview = await previewBranchSetIntegration([grant]);
    const branchDiff = await readWorktreeDiff(grant, branch, { committedOnly: true });
    assert.equal(preview.status, "clean");
    assert.equal(preview.hasChanges, true);
    assert.equal(preview.baseCommit, baseCommit);
    assert.deepEqual(preview.branchCommits, [{ branch, commit: workerCommit }]);
    assert.equal(preview.mergedTree, workerTree);
    assert.deepEqual(preview.files, [{ path: "guide.txt", additions: 1, deletions: 1 }]);
    assert.deepEqual(preview.files, branchDiff.files.map(({ path, additions, deletions }) => ({ path, additions, deletions })));
    assert.match(preview.patch ?? "", /\+Worker guide/);
    assert.doesNotMatch(preview.patch ?? "", /main-only\.txt/);
    assert.equal(git(repo, "rev-parse", "HEAD"), mainCommit);
    assert.equal(git(repo, "status", "--porcelain"), "");
    assert.equal(git(worktree, "symbolic-ref", "--short", "HEAD"), branch);
    assert.equal(git(worktree, "rev-parse", "HEAD"), workerCommit);
    assert.equal(git(worktree, "status", "--porcelain"), "");

    await writeFile(join(worktree, "guide.txt"), "Uncommitted guide\n");
    const dirty = await previewBranchSetIntegration([grant]);
    assert.equal(dirty.status, "uncommitted");
    assert.deepEqual(dirty.branchCommits, [{ branch, commit: workerCommit }]);
    assert.equal(dirty.patch, undefined);
    assert.equal(git(worktree, "diff", "--name-only"), "guide.txt");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("team integration preview supports fifteen independently edited branches", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-fifteen-branches-")));
  const repo = join(root, "repo");
  const git = (directory: string, ...args: string[]) => execFileSync("git", ["-C", directory, ...args], { encoding: "utf8" }).trim();
  const commit = (directory: string, subject: string) => git(directory, "-c", "user.name=Fixture", "-c",
    "user.email=fixture@example.test", "commit", "-qm", subject);
  try {
    await mkdir(repo);
    git(repo, "init", "-qb", "main");
    await writeFile(join(repo, "README.md"), "Start here.\n");
    git(repo, "add", "README.md");
    commit(repo, "Initial project");
    const grants: RepositoryGrant[] = [];
    for (let index = 0; index < 15; index++) {
      const branch = `agent/work-${index + 1}`;
      const worktree = join(root, `worker-${index + 1}`);
      git(repo, "worktree", "add", "-qb", branch, worktree);
      await writeFile(join(worktree, `work-${index + 1}.md`), `Independent result ${index + 1}.\n`);
      git(worktree, "add", `work-${index + 1}.md`);
      commit(worktree, `Add independent result ${index + 1}`);
      grants.push({ path: repo, name: "Fixture/team", scope: "edit", worktree: { path: worktree, branch } });
    }

    const preview = await previewBranchSetIntegration(grants);
    assert.equal(preview.status, "clean");
    assert.equal(preview.branchCommits?.length, 15);
    assert.equal(preview.hasChanges, true);
    assert.deepEqual(preview.files?.map(file => file.path).sort(),
      Array.from({ length: 15 }, (_, index) => `work-${index + 1}.md`).sort());
    assert.match(preview.patch ?? "", /Independent result 15/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("publication requires one approved push destination and the exact reviewed team tree", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "happymachines-publish-guard-")));
  const repo = join(root, "repo");
  const worktrees = join(root, "worktrees");
  const git = (path: string, ...args: string[]) =>
    execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();
  const commit = (path: string, message: string) => git(path, "-c", "user.name=Fixture", "-c",
    "user.email=fixture@example.test", "commit", "-qm", message);
  const fullName = "Fixture/review";
  const url = `https://github.com/${fullName}.git`;
  try {
    await mkdir(repo);
    git(repo, "init", "-qb", "main");
    git(repo, "remote", "add", "origin", url);
    // Keep this fixture offline even if a regression reaches Git transport.
    git(repo, "config", "protocol.allow", "never");
    git(repo, "config", "protocol.https.allow", "never");
    await writeFile(join(repo, "guide.txt"), "Original guide");
    git(repo, "add", "guide.txt");
    commit(repo, "Start guide");
    const baseCommit = git(repo, "rev-parse", "HEAD");
    await writeFile(join(repo, "guide.txt"), "Reviewed guide");
    git(repo, "add", "guide.txt");
    commit(repo, "Edit guide");
    const mergedTree = git(repo, "rev-parse", "HEAD^{tree}");
    const grant: RepositoryGrant = { path: repo, name: fullName, scope: "edit", configuredProject: fullName,
      remote: { fullName, path: repo, url, ref: "main", commit: baseCommit, privacy: "public", fetchedAt: Date.now() } };
    const meetingId = randomUUID();
    const worktree = await createMeetingIntegrationWorktree(worktrees, grant, meetingId,
      { status: "clean", conflicts: [], baseCommit, mergedTree });
    const publish = () => publishMeetingIntegrationWorktree(worktrees, meetingId, grant,
      { ...worktree, baseCommit, mergedTree }, "Reviewed guide", "Team result");
    assert.equal((await validatePublishWorktree({ ...grant, worktree: { ...worktree } })).branch, worktree.branch);
    git(repo, "remote", "set-url", "--add", "--push", "origin", url);
    git(repo, "remote", "set-url", "--add", "--push", "origin", join(root, "other-repository"));
    await assert.rejects(validatePublishWorktree({ ...grant, worktree: { ...worktree } }), /one push destination/);
    await assert.rejects(publish(), /one push destination/);
    assert.equal(git(worktree.path, "rev-parse", "HEAD"), baseCommit);
    assert.equal(git(worktree.path, "write-tree"), mergedTree);

    git(repo, "config", "--unset-all", "remote.origin.pushurl");
    await writeFile(join(worktree.path, "guide.txt"), "Unreviewed guide");
    git(worktree.path, "add", "guide.txt");
    commit(worktree.path, "Unreviewed commit");
    await assert.rejects(publish(), /no longer matches the reviewed team result/);
    assert.equal(git(worktree.path, "show", "HEAD:guide.txt"), "Unreviewed guide");

    const retryMeetingId = randomUUID();
    const retryTree = await createMeetingIntegrationWorktree(worktrees, grant, retryMeetingId,
      { status: "clean", conflicts: [], baseCommit, mergedTree });
    const publishOffline = () => publishMeetingIntegrationWorktree(worktrees, retryMeetingId, grant,
      { ...retryTree, baseCommit, mergedTree }, "Reviewed guide", "Team result");
    await assert.rejects(publishOffline(), /Could not push the combined branch/);
    const reviewedCommit = git(retryTree.path, "rev-parse", "HEAD");
    assert.equal(git(retryTree.path, "rev-parse", "HEAD^{tree}"), mergedTree);
    assert.equal(git(retryTree.path, "rev-list", "--parents", "-1", "HEAD"), `${reviewedCommit} ${baseCommit}`);
    await assert.rejects(publishOffline(), /Could not push the combined branch/);
    assert.equal(git(retryTree.path, "rev-parse", "HEAD"), reviewedCommit);

    // Simulate a successful push followed by a retry after the PR was opened.
    // Every other Git command still runs against the real offline fixture.
    const bin = join(root, "bin");
    await mkdir(bin);
    await writeFile(join(bin, "git"), `#!/bin/sh
if [ "$1" = "-C" ] && [ "$3" = "push" ]; then exit 0; fi
shift_path="${execFileSync("which", ["git"], { encoding: "utf8" }).trim()}"
exec "$shift_path" "$@"
`, { mode: 0o755 });
    await writeFile(join(bin, "gh"), `#!/bin/sh
if [ "$1" != "pr" ] || [ "$2" != "list" ]; then exit 1; fi
cat "$(dirname "$0")/pulls.json"
`, { mode: 0o755 });
    const previousPath = process.env.PATH;
    process.env.PATH = `${bin}:${previousPath ?? ""}`;
    try {
      const candidate = { url: `https://github.com/${fullName}/pull/42`,
        headRefOid: reviewedCommit, isCrossRepository: false };
      await writeFile(join(bin, "pulls.json"), JSON.stringify([{ ...candidate, headRefOid: baseCommit }]));
      await assert.rejects(publishOffline(), /pull request could not be verified/);
      await writeFile(join(bin, "pulls.json"), JSON.stringify([{ ...candidate, isCrossRepository: true }]));
      await assert.rejects(publishOffline(), /could not create its pull request/);
      await writeFile(join(bin, "pulls.json"), JSON.stringify([candidate]));
      assert.deepEqual(await publishOffline(), { commit: reviewedCommit, pullRequestUrl: candidate.url });
    } finally {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
