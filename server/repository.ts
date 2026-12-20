import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID, type Hash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readFile, readdir, readlink, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type { Tool } from "@github/copilot-sdk";
import { MAX_TEAM_DELEGATION_TASKS } from "./types.js";
import type { RepositorySnapshot } from "./github-repositories.js";

const git = promisify(execFile);
const MAX_FILE = 64 * 1024;
const forbidden = /(^\.|^node_modules$|^vendor$|^dist$|^build$|^(?:private|secrets?|credentials?|tokens?)(?:[._-]|$)|^id_(?:rsa|ed25519)(?:[._-]|$)|\.env(?:\.|$)|\.(?:pem|p12|pfx|key|keystore)$)/i;

export type RepositoryGrant = { path: string; name: string; scope?: "task" | "session" | "edit";
  worktree?: { path: string; branch: string }; remote?: RepositorySnapshot; configuredProject?: string };
export type AccessIntent = { repoHint: string; purpose: string; scope: "read" | "edit" };
export type WorktreeRegistryEntry = { agentId: string; repository: string; path: string; branch: string; recoveryCandidate?: boolean };

/** A saved task branch could not be resumed; the old worktree remains untouched. */
export class WorktreeResumeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorktreeResumeError";
  }
}

/** Keep persisted worktree metadata bounded and inside the app-owned registry layout. */
export function normalizeWorktreeRegistry(root: string, value: unknown, agentIds: ReadonlySet<string>,
  snapshots: readonly RepositorySnapshot[]): WorktreeRegistryEntry[] {
  if (!Array.isArray(value)) return [];
  const absoluteRoot = resolve(root);
  const knownRepositories = new Set(snapshots.filter(snapshot => snapshot && typeof snapshot.fullName === "string")
    .map(snapshot => snapshot.fullName.toLowerCase()));
  const paths = new Set<string>();
  const identities = new Set<string>();
  const normalized: WorktreeRegistryEntry[] = [];
  for (const item of value.slice(-1000)) {
    if (!item || typeof item.agentId !== "string" || !agentIds.has(item.agentId) ||
      typeof item.repository !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(item.repository) ||
      !knownRepositories.has(item.repository.toLowerCase()) || typeof item.path !== "string" || !isAbsolute(item.path) ||
      resolve(item.path) !== item.path || typeof item.branch !== "string" || !item.branch || item.branch.length > 200 ||
      basename(item.path) !== basename(item.branch)) continue;
    const parts = relative(absoluteRoot, item.path).split(sep);
    if (parts.length !== 2 || parts[0] !== item.agentId || !parts[1] || parts[1] === "." || parts[1] === "..") continue;
    const identity = `${item.agentId}\0${item.repository.toLowerCase()}\0${item.branch}`;
    if (paths.has(item.path) || identities.has(identity)) continue;
    paths.add(item.path);
    identities.add(identity);
    normalized.push({ agentId: item.agentId, repository: item.repository, path: item.path, branch: item.branch,
      ...(item.recoveryCandidate === true ? { recoveryCandidate: true } : {}) });
  }
  return normalized;
}

export async function createResearchWorktree(root: string, grant: RepositoryGrant, agentId: string, requestedBranch?: string): Promise<RepositoryGrant> {
  const checked = await validateRepository(grant.path);
  if (checked.path !== grant.path) throw new Error("Repository root changed; refusing to create a worktree.");
  const branch = requestedBranch ?? `agentcorp/${agentId}/${randomUUID()}`;
  await git("git", ["-C", grant.path, "check-ref-format", "--branch", branch], { timeout: 3000 });
  const parent = join(root, agentId);
  await mkdir(parent, { recursive: true });
  if (await realpath(parent) !== parent) throw new Error("Worktree parent must not be a symlink.");
  const destination = join(parent, branch.split("/").at(-1)!);
  await git("git", ["-C", grant.path, "worktree", "add", "-b", branch, destination, "HEAD"], { timeout: 15000 });
  const actual = await realpath(destination);
  if (actual !== destination) throw new Error(`Worktree was created at ${actual}, not the expected path. Inspect it manually; no files were deleted.`);
  return { ...grant, scope: "edit", worktree: { path: actual, branch } };
}

export async function validateResearchWorktree(grant: RepositoryGrant): Promise<void> {
  const tree = grant.worktree;
  if (!tree) return;
  if (await realpath(tree.path) !== tree.path) throw new Error("Isolated worktree moved or became a symlink; refusing to resume.");
  if ((await validateRepository(tree.path)).path !== tree.path) throw new Error("Isolated worktree is no longer a Git worktree.");
  const [original, attached, branch] = await Promise.all([
    git("git", ["-C", grant.path, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 }),
    git("git", ["-C", tree.path, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 }),
    git("git", ["-C", tree.path, "symbolic-ref", "--short", "HEAD"], { timeout: 5000 })
  ]);
  const activeBranch = branch.stdout.trim();
  const sharesGitDirectory = await realpath(original.stdout.trim()) === await realpath(attached.stdout.trim());
  const expectedRemote = remoteRepositoryIdentity(grant.remote?.fullName ?? "");
  let sharesApprovedRemote = false;
  if (!sharesGitDirectory && expectedRemote) {
    const [originalRemote, attachedRemote] = await Promise.all([
      git("git", ["-C", grant.path, "config", "--get", "remote.origin.url"], { timeout: 5000 }).catch(() => ({ stdout: "" })),
      git("git", ["-C", tree.path, "config", "--get", "remote.origin.url"], { timeout: 5000 }).catch(() => ({ stdout: "" })),
    ]);
    sharesApprovedRemote = remoteRepositoryIdentity(originalRemote.stdout) === expectedRemote &&
      remoteRepositoryIdentity(attachedRemote.stdout) === expectedRemote;
  }
  if ((!sharesGitDirectory && !sharesApprovedRemote) ||
    !activeBranch || activeBranch === grant.remote?.ref) {
    throw new Error("Saved worktree no longer belongs to its approved repository or is on the repository's default branch; refusing to resume.");
  }
  // Edit access includes letting the agent choose a task branch. The worktree path and
  // Git common directory bind it to this grant; track its current non-default branch.
  tree.branch = activeBranch;
}

/** Return only the paths needed to run Git inside this validated agent worktree. */
export async function repositorySandboxPaths(grant: RepositoryGrant): Promise<{ repository: string; worktree?: string; gitCommonDir?: string }> {
  const repository = await realpath(grant.path);
  if (repository !== grant.path) throw new Error("Repository root moved or became a symlink; refusing to configure the agent sandbox.");
  if (!grant.worktree || grant.scope !== "edit") return { repository };

  await validateResearchWorktree(grant);
  const [repositoryGit, worktreeGit] = await Promise.all([
    git("git", ["-C", repository, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 }),
    git("git", ["-C", grant.worktree.path, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 })
  ]);
  const [repositoryCommonDir, gitCommonDir] = await Promise.all([
    realpath(repositoryGit.stdout.trim()), realpath(worktreeGit.stdout.trim())
  ]);
  if (repositoryCommonDir !== gitCommonDir) {
    throw new Error("The assigned worktree no longer shares Git metadata with its approved repository.");
  }
  return { repository, worktree: grant.worktree.path, gitCommonDir };
}

/** Return only the shared Git metadata path needed for branch operations in an Edit worktree. */
export async function repositorySandboxWritableRoots(grant?: RepositoryGrant): Promise<string[]> {
  if (!grant || grant.scope !== "edit" || !grant.worktree) return [];
  const paths = await repositorySandboxPaths(grant);
  return paths.gitCommonDir ? [paths.gitCommonDir] : [];
}

/** Confirm that a publication command is running from the exact approved branch and remote. */
export async function validatePublishWorktree(grant: RepositoryGrant): Promise<{ branch: string; defaultBranch: string }> {
  if (grant.scope !== "edit" || !grant.worktree || !grant.remote?.fullName || !grant.remote.ref ||
    grant.configuredProject?.toLowerCase() !== grant.remote.fullName.toLowerCase()) {
    throw new Error("An active Edit worktree for the approved repository is required to publish changes.");
  }
  const expectedBranch = grant.worktree.branch;
  await validateResearchWorktree(grant);
  const [, branch] = await Promise.all([
    validateGitHubPublicationRemote(grant.worktree.path, grant.remote.fullName),
    git("git", ["-C", grant.worktree.path, "symbolic-ref", "--short", "HEAD"], { timeout: 5000 })
  ]);
  const activeBranch = branch.stdout.trim();
  if (!activeBranch || activeBranch !== expectedBranch || activeBranch === grant.remote.ref) {
    throw new Error("The current branch no longer matches the approved Edit worktree.");
  }
  return { branch: activeBranch, defaultBranch: grant.remote.ref };
}

/** A valid Git worktree is not automatically an agent-owned worktree. Keep
 * resumed edit access inside the app-managed folder for that exact agent. */
export async function validateOwnedResearchWorktree(root: string, agentId: string,
  grant: RepositoryGrant): Promise<void> {
  if (!grant.worktree) return;
  if (!agentId || agentId === "." || agentId === ".." || agentId.includes(sep) || agentId.includes("\\")) {
    throw new Error("Agent identity is invalid; refusing to resume its worktree.");
  }
  const absoluteRoot = resolve(root);
  const agentRoot = join(absoluteRoot, agentId);
  const treePath = grant.worktree.path;
  const relativePath = relative(agentRoot, treePath);
  if (!isAbsolute(treePath) || resolve(treePath) !== treePath || !relativePath ||
    relativePath === "." || relativePath === ".." || relativePath.startsWith(`..${sep}`) ||
    relativePath.includes(sep) || isAbsolute(relativePath)) {
    throw new Error("Saved worktree is outside this agent's managed folder; refusing to resume. The files were preserved.");
  }
  try {
    const [actualRoot, actualAgentRoot, actualTree] = await Promise.all([
      realpath(absoluteRoot), realpath(agentRoot), realpath(treePath)
    ]);
    if (actualRoot !== absoluteRoot || actualAgentRoot !== agentRoot || actualTree !== treePath) {
      throw new Error("Saved worktree path resolves through a symlink; refusing to resume. The files were preserved.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("refusing to resume")) throw error;
    throw new Error("Saved worktree folder is missing or moved; refusing to resume. The files were preserved.");
  }
  await validateResearchWorktree(grant);
}

/** Recover only app-created worktrees that can still be tied to a saved GitHub snapshot.
 * This records metadata; it does not grant repository access or resume an agent session.
 */
export async function recoverResearchWorktrees(root: string, agentIds: ReadonlySet<string>,
  snapshots: readonly RepositorySnapshot[], known: readonly WorktreeRegistryEntry[] = []) {
  let rootInfo;
  try { rootInfo = await lstat(root); } catch { return []; }
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) return [];
  const absoluteRoot = resolve(root);
  let canonicalRoot: string;
  try { canonicalRoot = await realpath(absoluteRoot); } catch { return []; }
  if (canonicalRoot !== absoluteRoot) return [];

  const seenPaths = new Set(known.map(tree => tree?.path).filter((path): path is string => typeof path === "string"));
  const snapshotsByName = new Map<string, RepositorySnapshot>();
  for (const snapshot of snapshots.slice(0, 500)) {
    if (!snapshot || typeof snapshot.fullName !== "string" ||
      !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(snapshot.fullName) ||
      typeof snapshot.path !== "string" || !isAbsolute(snapshot.path) || typeof snapshot.ref !== "string" ||
      !snapshot.ref || snapshot.ref.length > 200 || snapshot.url !== `https://github.com/${snapshot.fullName}.git` ||
      typeof snapshot.commit !== "string" || !/^[0-9a-f]{40,64}$/i.test(snapshot.commit) ||
      !["public", "private"].includes(snapshot.privacy) || !Number.isFinite(snapshot.fetchedAt)) continue;
    const key = snapshot.fullName.toLowerCase();
    const prior = snapshotsByName.get(key);
    if (!prior || snapshot.fetchedAt > prior.fetchedAt) snapshotsByName.set(key, snapshot);
  }

  let agentEntries;
  try { agentEntries = await readdir(absoluteRoot, { withFileTypes: true }); } catch { return []; }
  const recovered: WorktreeRegistryEntry[] = [];
  let inspected = 0;
  for (const agentEntry of agentEntries) {
    if (recovered.length >= 64 || inspected >= 32) break;
    if (!agentEntry.isDirectory() || !agentIds.has(agentEntry.name)) continue;
    const agentPath = join(absoluteRoot, agentEntry.name);
    try { if (await realpath(agentPath) !== agentPath) continue; } catch { continue; }
    let worktreeEntries;
    try { worktreeEntries = await readdir(agentPath, { withFileTypes: true }); } catch { continue; }
    for (const entry of worktreeEntries.slice(0, 64)) {
      if (recovered.length >= 64 || inspected >= 32) break;
      if (!entry.isDirectory()) continue;
      const path = join(agentPath, entry.name);
      if (seenPaths.has(path)) continue;
      inspected++;
      try {
        if (await realpath(path) !== path) continue;
        await validateRepository(path);
        const { stdout: commonDir } = await git("git", ["-C", path, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 });
        const { stdout: remoteUrl } = await git("git", ["--git-dir", commonDir.trim(), "config", "--get", "remote.origin.url"], { timeout: 5000 });
        const repository = remoteRepositoryIdentity(remoteUrl);
        if (!repository) continue;
        const snapshot = snapshotsByName.get(repository);
        if (!snapshot) continue;
        const checkedSnapshot = await validateRepository(snapshot.path);
        if (checkedSnapshot.path !== snapshot.path) continue;
        const grant: RepositoryGrant = { ...checkedSnapshot, name: snapshot.fullName, scope: "edit", remote: snapshot,
          worktree: { path, branch: "" } };
        await validateResearchWorktree(grant);
        const branch = grant.worktree!.branch;
        const row = { agentId: agentEntry.name, repository: snapshot.fullName, path, branch, recoveryCandidate: true };
        recovered.push(row);
        seenPaths.add(path);
      } catch { /* Keep unverified directories inert; never delete or reassign them. */ }
    }
  }
  return recovered;
}

function remoteRepositoryIdentity(value: string): string {
  const input = value.trim();
  // RepositorySnapshot.fullName is an owner/repo identifier, while Git remotes
  // may be HTTPS or SSH URLs. Normalize both forms to the same exact identity.
  if (/^[^/]+\/[^/]+(?:\.git)?$/i.test(input) && !input.includes("://")) {
    return input.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").toLowerCase();
  }
  const remote = input.replace(/^git@github\.com:/i, "https://github.com/");
  try {
    const parsed = new URL(remote);
    if (parsed.hostname.toLowerCase() !== "github.com") return "";
    return parsed.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/i, "").toLowerCase();
  } catch { return ""; }
}

async function validateGitHubPublicationRemote(path: string, fullName: string): Promise<void> {
  const [fetch, push] = await Promise.all([
    git("git", ["-C", path, "remote", "get-url", "origin"], { timeout: 5000 }),
    git("git", ["-C", path, "remote", "get-url", "--push", "--all", "origin"], { timeout: 5000 }),
  ]);
  const targets = push.stdout.trim().split(/\r?\n/);
  const matches = (url: string) => /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)/i.test(url) &&
    remoteRepositoryIdentity(url) === fullName.toLowerCase();
  if (!matches(fetch.stdout.trim()) || targets.length !== 1 || !matches(targets[0])) {
    throw new Error("Origin must have one push destination matching the approved GitHub repository.");
  }
}

export type WorktreeDiffFile = {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  additions: number;
  deletions: number;
  patch: string;
  binary?: boolean;
};

export type AgentWorktreeBranch = { path: string; branch: string; current?: boolean; label?: string; recoveryCandidate?: boolean };

export type BranchIntegrationPreview = {
  status: "clean" | "conflicts" | "uncommitted";
  conflicts: string[];
  baseCommit?: string;
  branchCommits?: { branch: string; commit: string }[];
  previewedAt?: number;
  hasChanges?: boolean;
  files?: { path: string; additions: number; deletions: number }[];
  patch?: string;
  truncated?: boolean;
  /** Internal Git tree for the clean combined result; never needed by the browser. */
  mergedTree?: string;
};

/** Preview one or more team branches without changing worktrees or indexes. */
export async function previewBranchSetIntegration(grants: readonly RepositoryGrant[]): Promise<BranchIntegrationPreview> {
  if (!grants.length || grants.length > MAX_TEAM_DELEGATION_TASKS ||
    grants.some(grant => !grant.worktree || grant.scope !== "edit")) {
    throw new Error(`Choose one to ${MAX_TEAM_DELEGATION_TASKS} approved task branches before checking the team changes.`);
  }
  await Promise.all(grants.map(validateResearchWorktree));
  if (grants.some(grant => grant.remote?.fullName?.toLowerCase() !== grants[0].remote?.fullName?.toLowerCase())) {
    throw new Error("The task branches belong to different approved repositories.");
  }
  const commonGitDirs = await Promise.all(grants.map(async grant => {
    const result = await git("git", ["-C", grant.worktree!.path, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 5000 });
    return realpath(result.stdout.trim());
  }));
  if (commonGitDirs.some(path => path !== commonGitDirs[0])) {
    throw new Error("The task branches do not share the same verified local repository.");
  }
  const statuses = await Promise.all(grants.map(grant =>
    git("git", ["-C", grant.worktree!.path, "status", "--porcelain=v1", "-z", "--untracked-files=all"], {
      timeout: 10000, maxBuffer: 2 * 1024 * 1024
    })));

  const root = grants[0].worktree!.path;
  const branches = [...new Set(grants.map(grant => grant.worktree!.branch))];
  if (branches.length !== grants.length) throw new Error("The team handoff contains the same branch more than once.");
  await Promise.all(branches.map(branch => git("git", ["-C", root, "check-ref-format", "--branch", branch], { timeout: 3000 })));
  const refs = branches.map(branch => `refs/heads/${branch}`);
  const branchCommits = await Promise.all(refs.map(async (ref, index) => ({
    branch: branches[index],
    commit: (await git("git", ["-C", root, "rev-parse", "--verify", `${ref}^{commit}`], { timeout: 5000 })).stdout.trim()
  })));
  if (statuses.some(result => result.stdout.length > 0)) {
    return { status: "uncommitted", conflicts: [], branchCommits, previewedAt: Date.now() };
  }
  const commits = branchCommits.map(item => item.commit);
  let mergeBase: string;
  try {
    // A lone editor's branch uses the same baseline as its individual review.
    const mergeInputs = commits.length === 1
      ? [await resolveWorktreeBaseRef(root, grants[0].remote?.ref), ...commits] : commits;
    mergeBase = (await git("git", ["-C", root, "merge-base", "--octopus", ...mergeInputs], { timeout: 10000 })).stdout.trim();
  } catch {
    throw new Error("Git could not find a shared base for these branches. No worktree or branch was changed.");
  }
  let mergedTree: string;
  try {
    mergedTree = (await git("git", ["-C", root, "rev-parse", "--verify", `${mergeBase}^{tree}`], { timeout: 5000 })).stdout.trim();
  } catch {
    throw new Error("Git could not read the shared base tree. No worktree or branch was changed.");
  }
  const baseTree = mergedTree;
  for (const commit of commits) {
    try {
      const result = await git("git", ["-C", root, "merge-tree", "--write-tree", "--name-only", "-z", "--no-messages",
        `--merge-base=${baseTree}`, mergedTree, commit], { timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
      mergedTree = result.stdout.split("\0").filter(Boolean)[0]?.trim() ?? result.stdout.trim();
      if (!/^[a-f0-9]{40,64}$/i.test(mergedTree)) throw new Error("Git returned an invalid preview tree.");
    } catch (error) {
      const result = error as { code?: number; stdout?: string };
      if (result.code !== 1 || typeof result.stdout !== "string") {
        throw new Error("Git could not preview the combined branches. No worktree or branch was changed.");
      }
      const fields = result.stdout.split("\0").filter(Boolean);
      // --name-only output starts with the preview tree ID, followed by conflict paths.
      const conflicts = fields.slice(1).flatMap(path => {
        try { return safeRelative(path) === path ? [path] : []; }
        catch { return []; }
      }).slice(0, 40);
      return { status: "conflicts", conflicts, baseCommit: mergeBase, branchCommits, previewedAt: Date.now() };
    }
  }
  const { stdout: rawStats } = await git("git", ["-C", root, "diff", "--no-ext-diff", "--no-color", "--no-renames", "--numstat", "-z", baseTree, mergedTree], {
    encoding: "buffer", timeout: 10000, maxBuffer: 512 * 1024
  });
  const stats = rawStats.toString("utf8").split("\0");
  const candidates: { path: string; additions: number; deletions: number }[] = [];
  let omittedPaths = false;
  for (const entry of stats) {
    if (!entry) continue;
    // With --no-renames, each NUL-terminated record is one tab-delimited
    // pair of counts followed by a path, which may itself contain tabs.
    const firstTab = entry.indexOf("\t");
    const secondTab = entry.indexOf("\t", firstTab + 1);
    if (firstTab < 0 || secondTab < 0) {
      omittedPaths = true;
      continue;
    }
    const additions = entry.slice(0, firstTab);
    const deletions = entry.slice(firstTab + 1, secondTab);
    const path = entry.slice(secondTab + 1);
    try {
      if (safeRelative(path) !== path || additions === "-" || deletions === "-") {
        omittedPaths = true;
        continue;
      }
    } catch {
      omittedPaths = true;
      continue;
    }
    if (candidates.length >= 200) {
      omittedPaths = true;
      continue;
    }
    candidates.push({ path, additions: Number(additions) || 0, deletions: Number(deletions) || 0 });
  }
  const files = candidates;
  // Only request patches for safe, bounded text paths. The branch set may include
  // secret-like or binary assets that must not be returned to the browser.
  const diff = files.length ? await git("git", ["-C", root, "diff", "--no-ext-diff", "--no-color", "--no-renames",
    "--unified=3", baseTree, mergedTree, "--", ...files.map(file => file.path)], {
      timeout: 15000, maxBuffer: 2 * 1024 * 1024
    }) : { stdout: "" };
  const maxPatchLength = 80 * 1024;
  return { status: "clean", conflicts: [], baseCommit: mergeBase, branchCommits, previewedAt: Date.now(), files, hasChanges: baseTree !== mergedTree,
    patch: diff.stdout.slice(0, maxPatchLength), truncated: diff.stdout.length > maxPatchLength || omittedPaths, mergedTree };
}

/** Materialize a previously checked team preview into a separate, app-owned review worktree. */
export async function createMeetingIntegrationWorktree(root: string, grant: RepositoryGrant, meetingId: string,
  preview: BranchIntegrationPreview): Promise<{ path: string; branch: string }> {
  if (preview.status !== "clean" || !preview.baseCommit || !preview.mergedTree || !grant.remote?.fullName ||
    !/^[0-9a-f-]{36}$/i.test(meetingId)) throw new Error("A clean, verified team preview is required.");
  const repository = await validateRepository(grant.path);
  if (repository.path !== grant.path) throw new Error("Repository root changed; refusing to create a review worktree.");
  const base = await git("git", ["-C", grant.path, "rev-parse", "--verify", `${preview.baseCommit}^{commit}`], { timeout: 5000 });
  const tree = await git("git", ["-C", grant.path, "rev-parse", "--verify", `${preview.mergedTree}^{tree}`], { timeout: 5000 });
  if (base.stdout.trim() !== preview.baseCommit || tree.stdout.trim() !== preview.mergedTree) {
    throw new Error("The saved team preview is no longer available in this repository.");
  }
  for (const expected of preview.branchCommits ?? []) {
    const actual = await git("git", ["-C", grant.path, "rev-parse", "--verify", `refs/heads/${expected.branch}^{commit}`], { timeout: 5000 });
    if (actual.stdout.trim() !== expected.commit) throw new Error(`Branch ${expected.branch} changed after the preview. Check conflicts again.`);
  }
  // Each source version gets its own branch. Retrying the same preview after
  // an interrupted save can recover it without overwriting an older version.
  const version = createHash("sha256").update(JSON.stringify([
    grant.remote.fullName.toLowerCase(), preview.baseCommit, preview.mergedTree,
    preview.branchCommits?.map(({ branch, commit }) => [branch, commit]),
  ])).digest("hex").slice(0, 24);
  const branch = `agentcorp/integration/${meetingId}-${version}`;
  await git("git", ["-C", grant.path, "check-ref-format", "--branch", branch], { timeout: 3000 });
  const parent = join(resolve(root), "integrations", meetingId);
  await mkdir(parent, { recursive: true });
  if (await realpath(parent) !== parent) throw new Error("Integration worktree folder must not be a symlink.");
  const destination = join(parent, basename(branch));
  let existingDestination = false;
  try {
    const info = await lstat(destination);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error("The saved team review path is not a regular directory; it was left untouched.");
    }
    existingDestination = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (existingDestination) {
    const entries = await readdir(destination);
    if (entries.length) {
      const recovered = { path: destination, branch };
      // A crash can occur after Git attaches the worktree but before the room
      // saves its identity. Reuse it only when its repository and generated
      // branch match, and its contents are either untouched base or exactly
      // the reviewed merge tree. Never overwrite edits made after the crash.
      await validateMeetingIntegrationWorktree(root, meetingId, grant, recovered);
      const [head, indexTree, baseTree] = await Promise.all([
        git("git", ["-C", destination, "rev-parse", "--verify", "HEAD^{commit}"], { timeout: 5000 }),
        git("git", ["-C", destination, "write-tree"], { timeout: 5000 }),
        git("git", ["-C", grant.path, "rev-parse", "--verify", `${preview.baseCommit}^{tree}`], { timeout: 5000 }),
      ]);
      if (head.stdout.trim() !== preview.baseCommit) {
        throw new Error("The existing team review branch has a different base commit; it was left untouched.");
      }
      if (indexTree.stdout.trim() === preview.mergedTree) {
        const [workingDiff, untracked] = await Promise.all([
          git("git", ["-C", destination, "diff-files", "--quiet"], { timeout: 5000 }).then(() => false, () => true),
          git("git", ["-C", destination, "ls-files", "--others", "--exclude-standard"], { timeout: 5000 }),
        ]);
        if (workingDiff || untracked.stdout.trim()) {
          throw new Error("The existing team review branch has additional local edits; it was left untouched.");
        }
        return recovered;
      }
      if (indexTree.stdout.trim() !== baseTree.stdout.trim()) {
        throw new Error("The existing team review branch does not match the saved preview; it was left untouched.");
      }
      const [workingDiff, untracked] = await Promise.all([
        git("git", ["-C", destination, "diff-files", "--quiet"], { timeout: 5000 }).then(() => false, () => true),
        git("git", ["-C", destination, "ls-files", "--others", "--exclude-standard"], { timeout: 5000 }),
      ]);
      if (workingDiff || untracked.stdout.trim()) {
        throw new Error("The existing team review branch has local edits; it was left untouched.");
      }
    }
  }
  if (!existingDestination || !(await readdir(destination)).length) {
    const [branchRef, branchHead] = await Promise.all([
      git("git", ["-C", grant.path, "for-each-ref", "--format=%(refname)", `refs/heads/${branch}`], { timeout: 5000 }),
      git("git", ["-C", grant.path, "rev-parse", "--verify", `refs/heads/${branch}^{commit}`], { timeout: 5000 })
        .catch(() => ({ stdout: "" })),
    ]);
    if (branchRef.stdout.trim()) {
      if (branchHead.stdout.trim() !== preview.baseCommit) {
        throw new Error("The generated review branch already exists at a different commit; it was left untouched.");
      }
      // Recover the narrow crash window after the branch was created but before
      // Git had attached the worktree to it.
      await git("git", ["-C", grant.path, "worktree", "add", destination, branch], { timeout: 15000 });
    } else {
      await git("git", ["-C", grant.path, "worktree", "add", "-b", branch, destination, preview.baseCommit], { timeout: 15000 });
    }
  }
  const actual = await realpath(destination);
  if (actual !== destination) throw new Error(`Review worktree was created at ${actual}, not the expected path. Inspect it manually; no files were deleted.`);
  try {
    await git("git", ["-C", actual, "read-tree", "-mu", preview.mergedTree], { timeout: 15000, maxBuffer: 2 * 1024 * 1024 });
  } catch (error) {
    throw new Error(`The review branch ${branch} was created at ${actual}, but Git could not populate it. The worktree was preserved for inspection: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { path: actual, branch };
}

export async function validateMeetingIntegrationWorktree(root: string, meetingId: string, repository: RepositoryGrant,
  worktree: { path: string; branch: string }): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(meetingId)) throw new Error("Meeting identity is invalid.");
  const prefix = `agentcorp/integration/${meetingId}`;
  if (worktree.branch !== prefix && !(worktree.branch.startsWith(`${prefix}-`) &&
    /^[0-9a-f]{24}$/.test(worktree.branch.slice(prefix.length + 1)))) {
    throw new Error("This review branch does not belong to the handoff.");
  }
  const parent = join(resolve(root), "integrations", meetingId);
  const relativePath = relative(parent, worktree.path);
  if (!isAbsolute(worktree.path) || resolve(worktree.path) !== worktree.path || !relativePath || relativePath.includes(sep) ||
    relativePath === "." || relativePath === ".." || relativePath.startsWith(`..${sep}`) ||
    basename(worktree.path) !== basename(worktree.branch)) {
    throw new Error("Saved review worktree is outside its managed folder.");
  }
  const [actualRoot, actualParent, actualTree] = await Promise.all([realpath(resolve(root)), realpath(parent), realpath(worktree.path)]);
  if (actualRoot !== resolve(root) || actualParent !== parent || actualTree !== worktree.path) throw new Error("Saved review worktree resolves through a symlink.");
  const checked = { ...worktree };
  await validateResearchWorktree({ ...repository, scope: "edit", worktree: checked });
  if (checked.branch !== worktree.branch) throw new Error("Saved review worktree changed branches; refusing to show it.");
}

/** Read the saved combined result from Git objects rather than the mutable checkout. */
export async function readMeetingIntegrationDiff(root: string, meetingId: string, grant: RepositoryGrant,
  result: { path: string; branch: string; baseCommit: string; mergedTree?: string; commit?: string }) {
  await validateMeetingIntegrationWorktree(root, meetingId, grant, result);
  const target = result.mergedTree ?? result.commit;
  if (!target || ![target, result.baseCommit].every(id => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(id))) {
    throw new Error("The combined result has no saved code version. Rebuild the combined review branch.");
  }
  const preview = await readCodeDiffFiles(result.path, [`${result.baseCommit}^{tree}`, `${target}^{tree}`], 60, true);
  let headCommit: string | undefined;
  if (result.commit && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(result.commit)) {
    const commit = result.commit;
    const tree = target === commit ? undefined : await git("git",
      ["-C", result.path, "rev-parse", "--verify", `${commit}^{tree}`], { timeout: 5000 }).catch(() => undefined);
    if (target === commit || tree?.stdout.trim() === target) headCommit = commit;
  }
  return { repository: grant.name, branch: result.branch, ...preview, headCommit, workingTreeDirty: false };
}

/** Commit and publish only the exact, freshly-reviewed combined team tree. */
export async function publishMeetingIntegrationWorktree(root: string, meetingId: string, grant: RepositoryGrant,
  integration: { path: string; branch: string; baseCommit: string; mergedTree: string }, title: string,
  body: string): Promise<{ commit: string; pullRequestUrl: string }> {
  if (!grant.remote?.fullName || !grant.remote.ref || grant.configuredProject?.toLowerCase() !== grant.remote.fullName.toLowerCase() ||
    !/^[0-9a-f]{40,64}$/i.test(integration.baseCommit) || !/^[0-9a-f]{40,64}$/i.test(integration.mergedTree)) {
    throw new Error("A current Edit grant and verified GitHub repository are required to publish the team result.");
  }
  if (!title.trim() || title.length > 200 || body.length > 8_000) throw new Error("The pull request details are invalid.");
  await validateMeetingIntegrationWorktree(root, meetingId, grant, integration);
  const path = integration.path;
  const fullName = grant.remote.fullName;
  const baseRef = grant.remote.ref;
  const [, head] = await Promise.all([
    validateGitHubPublicationRemote(path, fullName),
    git("git", ["-C", path, "rev-parse", "--verify", "HEAD^{commit}"], { timeout: 5000 }),
  ]);
  if (head.stdout.trim() === integration.baseCommit) {
    const [tree, status, untracked] = await Promise.all([
      git("git", ["-C", path, "write-tree"], { timeout: 5000 }),
      // A normal status refresh tries to lock the same index as write-tree.
      git("git", ["--no-optional-locks", "-C", path, "status", "--porcelain=v1", "-z", "--untracked-files=all"], { timeout: 5000 }),
      git("git", ["-C", path, "ls-files", "--others", "--exclude-standard", "-z"], { timeout: 5000 }),
    ]);
    if (tree.stdout.trim() !== integration.mergedTree || status.stdout.length === 0 ||
      untracked.stdout.trim() || (await git("git", ["-C", path, "diff-files", "--quiet"], { timeout: 5000 }).then(() => false, () => true))) {
      throw new Error("The combined review branch changed after it was prepared. Recheck the team preview before publishing.");
    }
    if (tree.stdout.trim() === (await git("git", ["-C", path, "rev-parse", "--verify", `${integration.baseCommit}^{tree}`], { timeout: 5000 })).stdout.trim()) {
      throw new Error("The team branches have no combined changes to publish.");
    }
    try {
      await git("git", ["-C", path, "-c", "user.name=HappyMachines", "-c", "user.email=happymachines@users.noreply.github.com",
        "-c", "core.hooksPath=/dev/null", "commit", "-m", "Combine reviewed HappyMachines team work"], {
        timeout: 15000, maxBuffer: 1024 * 1024,
      });
    } catch {
      throw new Error("Could not create the local team review commit. The combined branch was preserved for inspection.");
    }
  }
  // Verify a new commit and a resumed publication in the same way. Push the
  // verified commit ID so a later local branch move cannot change the payload.
  const branchRef = `refs/heads/${integration.branch}`;
  const [committed, afterCommitStatus] = await Promise.all([
    git("git", ["-C", path, "show", "-s", "--no-show-signature", "--no-notes", "--format=%H%n%T%n%P", branchRef], { timeout: 5000 }),
    git("git", ["--no-optional-locks", "-C", path, "status", "--porcelain=v1", "-z", "--untracked-files=all"], { timeout: 5000 }),
  ]);
  const [commit, committedTree, parent] = committed.stdout.trim().split("\n");
  if (committedTree !== integration.mergedTree || parent !== integration.baseCommit || afterCommitStatus.stdout.length) {
    throw new Error("The combined branch no longer matches the reviewed team result. Its local files were preserved.");
  }
  if (!/^[a-f0-9]{40,64}$/i.test(commit)) throw new Error("Git did not return a valid combined commit.");
  await validateGitHubPublicationRemote(path, fullName);
  try {
    await git("git", ["-C", path, "push", "--no-mirror", "--no-tags", "--no-follow-tags", "--recurse-submodules=no", "origin",
      `${commit}:${branchRef}`], {
      timeout: 120_000, maxBuffer: 1024 * 1024,
    });
  } catch {
    throw new Error("Could not push the combined branch. The local reviewed branch and commit were preserved; check GitHub access and retry.");
  }
  const validPrUrl = (value: string) => {
    try {
      const url = new URL(value);
      const parts = url.pathname.split("/");
      return url.protocol === "https:" && url.hostname.toLowerCase() === "github.com" && !url.port &&
        !url.search && !url.hash && parts.length === 5 && parts[1].toLowerCase() === fullName.split("/")[0].toLowerCase() &&
        parts[2].toLowerCase() === fullName.split("/")[1].toLowerCase() && parts[3] === "pull" && /^[1-9][0-9]*$/.test(parts[4]) &&
        url.href === value;
    } catch { return false; }
  };
  const findReviewedPullRequest = async (): Promise<string | undefined> => {
    const { stdout } = await git("gh", ["pr", "list", "--repo", fullName, "--state", "open",
      "--head", integration.branch, "--base", baseRef,
      "--json", "url,headRefOid,isCrossRepository"], {
      cwd: path, timeout: 15_000, maxBuffer: 64 * 1024,
    });
    const candidates: { url: string; headRefOid: string; isCrossRepository: boolean }[] = JSON.parse(stdout);
    const sameRepository = candidates.filter(candidate => candidate.isCrossRepository === false);
    const matching = sameRepository.find(candidate => candidate.headRefOid === commit && validPrUrl(candidate.url));
    if (matching) return matching.url;
    if (sameRepository.length) throw new Error("GitHub has an open pull request for this branch, but its head could not be matched to the reviewed commit. Retry from this handoff.");
  };
  let existing: string | undefined;
  try { existing = await findReviewedPullRequest(); }
  catch (error) {
    throw new Error("The reviewed branch was pushed, but its pull request could not be verified on GitHub. Retry from this handoff.", { cause: error });
  }
  if (existing) return { commit, pullRequestUrl: existing };
  try {
    await git("gh", ["pr", "create", "--repo", fullName, "--head", integration.branch,
      "--base", baseRef, "--title", title.replace(/[\r\n]+/g, " ").trim(), "--body", body], {
      cwd: path, timeout: 60_000, maxBuffer: 16 * 1024,
    });
  } catch {
    throw new Error("The reviewed branch was pushed, but GitHub could not create its pull request. The branch is preserved; retry from this handoff or open it in GitHub.");
  }
  const pullRequestUrl = await findReviewedPullRequest().catch(() => undefined);
  if (!pullRequestUrl) {
    throw new Error("GitHub created the pull request, but the reviewed commit could not be verified yet. Retry from this handoff.");
  }
  return { commit, pullRequestUrl };
}

/** Return only branches attached to worktrees owned by this agent. */
export async function listWorktreeBranches(grant: RepositoryGrant,
  candidates: readonly AgentWorktreeBranch[] = []): Promise<AgentWorktreeBranch[]> {
  if (!grant.worktree || grant.scope !== "edit") return [];
  const uniqueTrees = new Map<string, AgentWorktreeBranch>();
  for (const candidate of candidates) {
    if (candidate?.path && !uniqueTrees.has(candidate.path)) uniqueTrees.set(candidate.path, candidate);
  }
  if (grant.worktree?.path) {
    const recovered = candidates.some(candidate => candidate.path === grant.worktree!.path && candidate.recoveryCandidate);
    uniqueTrees.set(grant.worktree.path, { ...grant.worktree, recoveryCandidate: recovered });
  }
  const validTrees = await Promise.all([...uniqueTrees.values()].map(async candidate => {
    const candidateGrant: RepositoryGrant = { ...grant, worktree: { ...candidate } };
    try {
      await validateResearchWorktree(candidateGrant);
      const branch = candidateGrant.worktree!.branch;
      return { path: candidate.path, branch, current: candidate.path === grant.worktree!.path, label: branch,
        ...(candidate.recoveryCandidate ? { recoveryCandidate: true } : {}) };
    } catch {
      return null;
    }
  }));
  const branches = new Map<string, AgentWorktreeBranch>();
  for (const item of validTrees) if (item) branches.set(item.branch, item);
  const root = grant.worktree.path;
  const defaultBranch = grant.remote?.ref || "main";
  // A repository's default branch is a baseline, never an agent work item.
  branches.delete(defaultBranch);
  return [...branches.values()].sort((a, b) => Number(b.current) - Number(a.current) || a.branch.localeCompare(b.branch));
}

const CHECK_PROFILE_PATH = ".happymachines/checks.json";
const MAX_WORKING_EVIDENCE_BYTES = 128 * 1024 * 1024;

function missingPath(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function workingEvidenceStat(file: string) {
  try {
    // A removed tracked file can now sit under a directory replaced by a
    // symlink. Treat the original path as absent without opening its target.
    const parent = dirname(file);
    if (await realpath(parent) !== parent) return null;
    return await lstat(file, { bigint: true });
  } catch (error) {
    if (missingPath(error)) return null;
    throw error;
  }
}

function evidenceFileStamp(stat: NonNullable<Awaited<ReturnType<typeof workingEvidenceStat>>>): string {
  return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
}

async function hashWorkingEvidence(root: string, paths: readonly string[], fingerprint: Hash) {
  const stamps: { file: string; stamp?: string }[] = [];
  const buffer = Buffer.allocUnsafe(128 * 1024);
  const deadline = Date.now() + 10_000;
  let remaining = MAX_WORKING_EVIDENCE_BYTES;
  for (const path of paths) {
    const file = join(root, path);
    const info = await workingEvidenceStat(file);
    const stamp = info ? evidenceFileStamp(info) : undefined;
    stamps.push({ file, stamp });
    if (!info) {
      fingerprint.update(`${path}\0missing\0`);
      continue;
    }
    if (path === CHECK_PROFILE_PATH && (!info.isFile() || info.size > 16_384n)) {
      fingerprint.update(`${path}\0invalid-profile\0`);
      continue;
    }
    if (info.isSymbolicLink()) {
      fingerprint.update(`${path}\0symlink\0`).update(await readlink(file, { encoding: "buffer" })).update("\0");
      continue;
    }
    if (!info.isFile()) throw new Error("Commit or restore nested repository changes before collecting review evidence.");
    if (info.size > BigInt(remaining)) throw new Error("Commit large local changes before collecting review evidence.");
    const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = await handle.stat({ bigint: true });
      if (!opened.isFile() || evidenceFileStamp(opened) !== stamp || await realpath(file) !== file) {
        throw new Error("The branch changed while collecting review evidence. Try again.");
      }
      const fileDigest = createHash("sha256");
      for (;;) {
        if (remaining < 0 || Date.now() > deadline) throw new Error("Commit large local changes before collecting review evidence.");
        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, remaining + 1), null);
        if (!bytesRead) break;
        remaining -= bytesRead;
        fileDigest.update(buffer.subarray(0, bytesRead));
      }
      fingerprint.update(`${path}\0${opened.mode & 0o111n}\0${fileDigest.digest("hex")}\0`);
    } finally {
      await handle.close();
    }
  }
  return stamps;
}

async function resolveWorktreeBaseRef(root: string, configuredBranch?: string): Promise<string> {
  const { stdout: defaultBranch } = await git("git", ["-C", root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { timeout: 3000 })
    .catch(() => ({ stdout: "" }));
  const branch = configuredBranch || defaultBranch.trim().replace(/^origin\//, "") || "main";
  return resolveRef(root, [`refs/remotes/origin/${branch}`, `refs/heads/${branch}`, branch]);
}

/** Read a bounded branch diff and fingerprint the code separately from the preview. */
export async function readWorktreeDiff(grant: RepositoryGrant, branchName?: string,
  options: { committedOnly?: boolean; maxFiles?: number } = {}): Promise<{
  repository: string;
  branch: string;
  files: WorktreeDiffFile[];
  truncated: boolean;
  fileListTruncated: boolean;
  contentFingerprint: string;
  headCommit: string;
  workingTreeDirty?: boolean;
}> {
  if (!grant.worktree || grant.scope !== "edit") throw new Error("This agent does not have an approved edit worktree.");
  await validateResearchWorktree(grant);
  const root = grant.worktree.path;
  const branch = branchName ?? grant.worktree.branch;
  await git("git", ["-C", root, "check-ref-format", "--branch", branch], { timeout: 3000 });
  const baseRef = await resolveWorktreeBaseRef(root, grant.remote?.ref);
  const targetRef = await resolveRef(root, [`refs/heads/${branch}`]);
  const { stdout: headCommitOutput } = await git("git", ["-C", root, "rev-parse", "--verify", `${targetRef}^{commit}`], { timeout: 3000 });
  const headCommit = headCommitOutput.trim();
  const { stdout: mergeBase } = await git("git", ["-C", root, "merge-base", baseRef, headCommit], { timeout: 5000 });
  const { stdout: currentBranch } = options.committedOnly ? { stdout: "" } :
    await git("git", ["-C", root, "branch", "--show-current"], { timeout: 5000 });
  const working = !options.committedOnly && currentBranch.trim() === branch;
  const readStatus = () => git("git", ["-C", root, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], {
    timeout: 10000, maxBuffer: 2 * 1024 * 1024
  });
  const workingStatus = working ? (await readStatus()).stdout : undefined;
  const workingTreeDirty = workingStatus === undefined ? undefined : workingStatus.length > 0;
  const workingPaths = new Set<string>();
  const untrackedChanges: { path: string; code: string; untracked: boolean }[] = [];
  if (workingStatus !== undefined) {
    for (const entry of workingStatus.split("\0").filter(Boolean)) {
      const path = entry.slice(3);
      try {
        if (!path || safeRelative(path) !== path) continue;
        workingPaths.add(path);
        if (entry.startsWith("?? ")) untrackedChanges.push({ path, code: "A", untracked: true });
      } catch { /* Keep sensitive paths out of the review. */ }
    }
    // This bounded config contributes to verification evidence even when
    // ignored in Git. Its contents are never part of the preview.
    workingPaths.add(CHECK_PROFILE_PATH);
  }
  const fingerprint = createHash("sha256");
  fingerprint.update(`branch-evidence-v2\0${grant.name.toLowerCase()}\0${branch}\0${mergeBase.trim()}\0${headCommit}\0`);
  const fileStamps = await hashWorkingEvidence(root, [...workingPaths].sort(), fingerprint);

  const diffArgs = working ? [mergeBase.trim()] : [mergeBase.trim(), headCommit];
  const preview = await readCodeDiffFiles(root, diffArgs, options.maxFiles ?? 60, options.committedOnly === true, untrackedChanges);
  if (working) {
    // Reject a preview assembled while one of its inputs was being replaced.
    const changed = () => new Error("The branch changed while collecting review evidence. Try again.");
    const [status, head, checkedOutBranch] = await Promise.all([
      readStatus(),
      git("git", ["-C", root, "rev-parse", "--verify", "HEAD"], { timeout: 3000 }),
      git("git", ["-C", root, "branch", "--show-current"], { timeout: 3000 }),
    ]);
    if (status.stdout !== workingStatus || head.stdout.trim() !== headCommit || checkedOutBranch.stdout.trim() !== branch) throw changed();
    for (const { file, stamp } of fileStamps) {
      const stat = await workingEvidenceStat(file);
      if ((stat ? evidenceFileStamp(stat) : undefined) !== stamp) throw changed();
    }
  }
  return { repository: grant.name, branch, ...preview, contentFingerprint: fingerprint.digest("hex"), headCommit, workingTreeDirty };
}

async function readCodeDiffFiles(root: string, diffArgs: readonly string[], maxFiles: number, markExcluded: boolean,
  untrackedChanges: readonly { path: string; code: string; untracked: boolean }[] = []) {
  const { stdout: changedPaths } = await git("git", ["-C", root, "diff", "--name-status", "--no-renames", "-z", ...diffArgs], {
    timeout: 10000, maxBuffer: 2 * 1024 * 1024
  });
  const changes: { path: string; code: string; untracked: boolean }[] = [];
  const changedEntries = changedPaths.split("\0").filter(Boolean);
  let excludedPaths = false;
  for (let index = 0; index + 1 < changedEntries.length; index += 2) {
    const code = changedEntries[index];
    const path = changedEntries[index + 1];
    try { if (safeRelative(path) === path) changes.push({ path, code, untracked: false }); }
    catch { excludedPaths = true; }
  }
  const shownPaths = new Set(changes.map(change => change.path));
  for (const change of untrackedChanges) if (!shownPaths.has(change.path)) changes.push(change);

  const files: WorktreeDiffFile[] = [];
  let totalBytes = 0;
  let truncated = false;
  const visibleChanges = changes.slice(0, maxFiles);
  let fileListTruncated = changes.length > visibleChanges.length || markExcluded && excludedPaths;
  const patches = new Array<string>(visibleChanges.length);
  let nextPatch = 0;
  const readNextPatch = async (): Promise<void> => {
    while (nextPatch < visibleChanges.length) {
      const index = nextPatch++;
      const change = visibleChanges[index];
      const pathspec = `:(literal)${change.path}`;
      const args = change.untracked
        ? ["-C", root, "diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", "--", "/dev/null", change.path]
        : ["-C", root, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", ...diffArgs, "--", pathspec];
      try {
        patches[index] = (await git("git", args, { timeout: 10000, maxBuffer: 512 * 1024 })).stdout;
      } catch (error) {
        const result = error as { code?: number; stdout?: string };
        if (result.code === 1 && typeof result.stdout === "string") patches[index] = result.stdout;
        else throw error;
      }
    }
  };
  // Diffing each file separately keeps output bounded. A small worker pool
  // avoids serial process startup latency without flooding the machine with
  // Git processes when a task changes many files.
  await Promise.all(Array.from({ length: Math.min(4, visibleChanges.length) }, () => readNextPatch()));
  for (let index = 0; index < visibleChanges.length; index++) {
    const change = visibleChanges[index];
    let patch = patches[index];
    const binary = patch.includes("\nBinary files ") || patch.startsWith("Binary files ");
    const patchBudget = Math.min(36_000, Math.max(0, 240_000 - totalBytes));
    if (patch.length > patchBudget) {
      patch = `${patch.slice(0, patchBudget)}\n… diff clipped for display …`;
      truncated = true;
    }
    totalBytes += patch.length;
    let additions = 0;
    let deletions = 0;
    for (const line of patch.split("\n")) {
      if (line.startsWith("+++") || line.startsWith("---")) continue;
      if (line.startsWith("+")) additions++;
      else if (line.startsWith("-")) deletions++;
    }
    files.push({ path: change.path, status: change.code === "??" || change.code.includes("A") ? "added" :
      change.code.includes("D") ? "deleted" : change.code.includes("R") ? "renamed" : "modified",
      additions, deletions, patch, ...(binary ? { binary: true } : {}) });
    if (totalBytes >= 240_000) {
      truncated = true;
      if (index + 1 < visibleChanges.length) fileListTruncated = true;
      break;
    }
  }
  if (fileListTruncated) truncated = true;
  return { files, truncated, fileListTruncated };
}

async function resolveRef(root: string, refs: string[]): Promise<string> {
  for (const ref of refs) {
    try {
      const { stdout } = await git("git", ["-C", root, "rev-parse", "--verify", `${ref}^{commit}`], { timeout: 3000 });
      return stdout.trim();
    } catch { /* Try the next trusted ref spelling. */ }
  }
  throw new Error("The repository's default branch or selected branch could not be found.");
}

export async function validateRepository(path: string): Promise<RepositoryGrant> {
  if (!isAbsolute(path)) throw new Error("Enter an absolute path to a local Git repository.");
  const root = await realpath(path);
  const { stdout } = await git("git", ["-C", root, "rev-parse", "--show-toplevel"], { timeout: 5000 });
  if (await realpath(stdout.trim()) !== root) throw new Error("Select the Git repository root, not a subfolder.");
  return { path: root, name: basename(root) };
}

function safeRelative(path: string): string {
  if (typeof path !== "string" || path.length > 500 || path.includes("\0") || path.includes("\\") || isAbsolute(path)) {
    throw new Error("Use a relative repository path.");
  }
  const parts = path.split("/").filter(Boolean);
  if (parts.some(part => part === ".." || part === "." || forbidden.test(part))) {
    throw new Error("Hidden, ignored, private or sensitive paths are not available to the research tool.");
  }
  return parts.join("/");
}

async function tracked(root: string): Promise<string[]> {
  const { stdout } = await git("git", ["-C", root, "ls-files", "-z", "--stage"], {
    encoding: "buffer", timeout: 10000, maxBuffer: 4 * 1024 * 1024
  });
  const entries = stdout.toString("utf8").split("\0").filter(Boolean);
  if (entries.length > 10000) throw new Error("Repository exceeds the research tool's 10,000-file limit.");
  const candidates = entries.flatMap(entry => {
    if (!entry.startsWith("100") || !entry.includes("\t")) return [];
    const path = entry.slice(entry.indexOf("\t") + 1);
    try { return safeRelative(path) === path ? [path] : []; } catch { return []; }
  });
  if (!candidates.length) return [];
  const ignored = await new Promise<Set<string>>((resolveResult, reject) => {
    const child = spawn("git", ["-C", root, "check-ignore", "--no-index", "-z", "--stdin"]);
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on("data", chunk => output.push(chunk as Buffer));
    child.stderr.on("data", chunk => errors.push(chunk as Buffer));
    child.on("error", reject);
    child.on("close", code => {
      if (code !== 0 && code !== 1) reject(new Error(`Could not check ignored repository paths: ${Buffer.concat(errors).toString("utf8")}`));
      else resolveResult(new Set(Buffer.concat(output).toString("utf8").split("\0").filter(Boolean)));
    });
    child.stdin.end(`${candidates.join("\0")}\0`);
  });
  return candidates.filter(path => !ignored.has(path));
}

export async function researchRepository(grant: RepositoryGrant, action: string, path: string): Promise<string> {
  if (await realpath(grant.path) !== grant.path) throw new Error("Granted repository moved or became a symlink; access revoked until reselected.");
  const relativePath = safeRelative(path);
  const files = await tracked(grant.path);
  if (action === "list") {
    const matches = files.filter(file => !relativePath || file.startsWith(`${relativePath}/`) || file === relativePath);
    const entries = new Map<string, "directory" | "file">();
    for (const file of matches) {
      const suffix = relativePath && file !== relativePath ? file.slice(relativePath.length + 1) : file;
      const next = suffix.split("/")[0];
      const name = relativePath && file === relativePath ? relativePath : relativePath ? `${relativePath}/${next}` : next;
      entries.set(name, suffix.includes("/") ? "directory" : "file");
    }
    const children = [...entries].map(([name, kind]) => ({ path: name, kind }));
    return JSON.stringify({ repository: grant.name, directory: relativePath || ".",
      entries: children.slice(0, 100), remaining: Math.max(0, children.length - 100) });
  }
  if (action !== "read" || !relativePath || !files.includes(relativePath)) {
    throw new Error("Read requires an exact tracked, non-sensitive file path; list files first.");
  }
  const file = resolve(grant.path, relativePath);
  if (!file.startsWith(`${grant.path}${sep}`)) throw new Error("Path escapes the granted repository.");
  let parent = grant.path;
  for (const part of relativePath.split("/").slice(0, -1)) {
    parent = resolve(parent, part);
    if (!(await lstat(parent)).isDirectory()) throw new Error("Symlinked directories are not readable.");
  }
  const actual = await realpath(file);
  if (actual !== file) throw new Error("Symlinked files are not readable.");
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_FILE) throw new Error("Only regular text files up to 64 KiB may be read.");
    const content = await handle.readFile("utf8");
    if (content.includes("\0")) throw new Error("Binary files are not readable.");
    return JSON.stringify({ repository: grant.name, path: relativePath, content });
  } finally {
    await handle.close();
  }
}

export function repositoryTool(getGrant: (fullName: string) => Promise<RepositoryGrant | undefined>): Tool {
  return {
    name: "research_attached_repository",
    description: "Read tracked files in an authorized GitHub repository. Always specify its exact owner/repo identity as repository, even when only one is available. Use action=list with path=\"\" to discover root entries, and action=read with a relative tracked file path. If access is not granted, call request_repository_access. This tool cannot read ignored, hidden, secret-like, symlinked, binary or oversized files or write anything.",
    parameters: {
      type: "object",
      properties: { repository: { type: "string" }, action: { type: "string", enum: ["list", "read"] }, path: { type: "string" } },
      required: ["repository", "action", "path"],
      additionalProperties: false
    },
    handler: async (args: unknown) => {
      if (!args || typeof args !== "object" || !("repository" in args) || !("action" in args) || !("path" in args) ||
        typeof args.repository !== "string" || typeof args.action !== "string" || typeof args.path !== "string") throw new Error("Invalid research request.");
      const grant = await getGrant(args.repository);
      if (!grant) throw new Error("No effective read access to this verified GitHub repository. Request access first.");
      const identity = JSON.stringify([grant.path, grant.name, grant.remote?.url, grant.remote?.ref,
        grant.remote?.commit, grant.worktree?.path, grant.worktree?.branch]);
      const result = await researchRepository(grant.worktree ? { ...grant, path: grant.worktree.path } : grant, args.action, args.path);
      const current = await getGrant(args.repository);
      if (!current || JSON.stringify([current.path, current.name, current.remote?.url, current.remote?.ref,
        current.remote?.commit, current.worktree?.path, current.worktree?.branch]) !== identity) {
        throw new Error("Repository access was revoked while research was running or its identity changed.");
      }
      return result;
    }
  };
}

export function repositoryRequestTool(request: (intent: AccessIntent) => Promise<string>): Tool {
  return {
    name: "request_repository_access",
    description: "Check a GitHub repository's existing Read or Edit access using an owner/repo or repository name, purpose, and scope. With Read access, use the returned exact name with research_attached_repository. With Edit access, HappyMachines prepares the workspace automatically. If access is missing, ask the user to add the repository in agent settings.",
    parameters: {
      type: "object",
      properties: {
        repoHint: { type: "string" }, purpose: { type: "string" },
        scope: { type: "string", enum: ["read", "edit"] }
      },
      required: ["repoHint", "purpose", "scope"], additionalProperties: false
    },
    handler: async (args: unknown) => {
      if (!args || typeof args !== "object" || !("repoHint" in args) || !("purpose" in args) || !("scope" in args) ||
        typeof args.repoHint !== "string" || typeof args.purpose !== "string" ||
        (args.scope !== "read" && args.scope !== "edit") ||
        args.repoHint.length > 150 || !args.repoHint.trim() || args.purpose.length > 500 || !args.purpose.trim()) {
        throw new Error("Provide a repository hint, purpose, and read/edit scope.");
      }
      return request({ repoHint: args.repoHint, purpose: args.purpose, scope: args.scope });
    }
  };
}
