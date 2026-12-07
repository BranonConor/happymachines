import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, readdir, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type { Tool } from "@github/copilot-sdk";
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
  const [remote, branch] = await Promise.all([
    git("git", ["-C", grant.worktree.path, "remote", "get-url", "origin"], { timeout: 5000 }),
    git("git", ["-C", grant.worktree.path, "symbolic-ref", "--short", "HEAD"], { timeout: 5000 })
  ]);
  const activeBranch = branch.stdout.trim();
  if (remoteRepositoryIdentity(remote.stdout) !== grant.remote.fullName.toLowerCase() ||
    !activeBranch || activeBranch !== expectedBranch || activeBranch === grant.remote.ref) {
    throw new Error("The current branch or GitHub remote no longer matches the approved Edit worktree.");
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
  files?: { path: string; additions: number; deletions: number }[];
  patch?: string;
  truncated?: boolean;
  /** Internal Git tree for the clean combined result; never needed by the browser. */
  mergedTree?: string;
};

/** Preview the combined merge of a small team branch set without changing worktrees or indexes. */
export async function previewBranchSetIntegration(grants: readonly RepositoryGrant[]): Promise<BranchIntegrationPreview> {
  if (grants.length < 2 || grants.length > 4 || grants.some(grant => !grant.worktree || grant.scope !== "edit")) {
    throw new Error("Choose two to four approved task branches before checking their combined merge.");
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
  if (statuses.some(result => result.stdout.length > 0)) return { status: "uncommitted", conflicts: [] };

  const root = grants[0].worktree!.path;
  const branches = [...new Set(grants.map(grant => grant.worktree!.branch))];
  if (branches.length !== grants.length) throw new Error("The team handoff contains the same branch more than once.");
  await Promise.all(branches.map(branch => git("git", ["-C", root, "check-ref-format", "--branch", branch], { timeout: 3000 })));
  const refs = branches.map(branch => `refs/heads/${branch}`);
  const branchCommits = await Promise.all(refs.map(async (ref, index) => ({
    branch: branches[index],
    commit: (await git("git", ["-C", root, "rev-parse", "--verify", `${ref}^{commit}`], { timeout: 5000 })).stdout.trim()
  })));
  let mergeBase: string;
  try {
    mergeBase = (await git("git", ["-C", root, "merge-base", "--octopus", ...refs], { timeout: 10000 })).stdout.trim();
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
  for (const branchRef of refs) {
    try {
      const result = await git("git", ["-C", root, "merge-tree", "--write-tree", "--name-only", "-z", "--no-messages",
        `--merge-base=${mergedTree}`, mergedTree, branchRef], { timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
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
  for (let index = 0; index + 2 < stats.length; index += 3) {
    const [additions, deletions, path] = stats.slice(index, index + 3);
    if (!path) continue;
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
  return { status: "clean", conflicts: [], baseCommit: mergeBase, branchCommits, previewedAt: Date.now(), files,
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
  // Use a stable identity so a retry after a server restart can find and
  // validate the integration worktree created just before the process stopped.
  const branch = `agentcorp/integration/${meetingId}`;
  await git("git", ["-C", grant.path, "check-ref-format", "--branch", branch], { timeout: 3000 });
  const parent = join(resolve(root), "integrations", meetingId);
  await mkdir(parent, { recursive: true });
  if (await realpath(parent) !== parent) throw new Error("Integration worktree folder must not be a symlink.");
  const destination = join(parent, meetingId);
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
  const [remote, head, tree, status, untracked] = await Promise.all([
    git("git", ["-C", path, "remote", "get-url", "origin"], { timeout: 5000 }),
    git("git", ["-C", path, "rev-parse", "--verify", "HEAD^{commit}"], { timeout: 5000 }),
    git("git", ["-C", path, "write-tree"], { timeout: 5000 }),
    git("git", ["-C", path, "status", "--porcelain=v1", "-z", "--untracked-files=all"], { timeout: 5000 }),
    git("git", ["-C", path, "ls-files", "--others", "--exclude-standard", "-z"], { timeout: 5000 }),
  ]);
  const fullName = grant.remote.fullName;
  if (remoteRepositoryIdentity(remote.stdout) !== fullName.toLowerCase()) {
    throw new Error("The combined branch no longer points at its approved GitHub repository.");
  }
  let commit = head.stdout.trim();
  if (commit === integration.baseCommit) {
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
    commit = (await git("git", ["-C", path, "rev-parse", "--verify", "HEAD^{commit}"], { timeout: 5000 })).stdout.trim();
  } else {
    // Recover a crash after commit but before the meeting record was saved.
    const [commitTree, parents, afterCommitStatus] = await Promise.all([
      git("git", ["-C", path, "rev-parse", "--verify", "HEAD^{tree}"], { timeout: 5000 }),
      git("git", ["-C", path, "rev-list", "--parents", "-n", "1", "HEAD"], { timeout: 5000 }),
      git("git", ["-C", path, "status", "--porcelain=v1", "-z", "--untracked-files=all"], { timeout: 5000 }),
    ]);
    const commitParts = parents.stdout.trim().split(/\s+/);
    if (commitTree.stdout.trim() !== integration.mergedTree || commitParts.length !== 2 || commitParts[1] !== integration.baseCommit ||
      afterCommitStatus.stdout.length) {
      throw new Error("The combined branch contains edits beyond the reviewed team result. It was left unchanged.");
    }
  }
  if (!/^[0-9a-f]{40,64}$/i.test(commit)) throw new Error("Git did not return a valid combined commit.");
  try {
    await git("git", ["-C", path, "push", "--set-upstream", "origin", integration.branch], {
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
  try {
    const existing = (await git("gh", ["pr", "view", integration.branch, "--repo", fullName, "--json", "url", "--jq", ".url"], {
      cwd: path, timeout: 15_000, maxBuffer: 4096,
    })).stdout.trim();
    if (validPrUrl(existing)) return { commit, pullRequestUrl: existing };
  } catch { /* No existing pull request; create one below. */ }
  try {
    const created = await git("gh", ["pr", "create", "--repo", fullName, "--head", integration.branch,
      "--base", grant.remote.ref, "--title", title.replace(/[\r\n]+/g, " ").trim(), "--body", body], {
      cwd: path, timeout: 60_000, maxBuffer: 16 * 1024,
    });
    const pullRequestUrl = created.stdout.split(/\s+/).find(validPrUrl);
    if (!pullRequestUrl) throw new Error("GitHub did not return a pull request URL.");
    return { commit, pullRequestUrl };
  } catch {
    throw new Error("The reviewed branch was pushed, but GitHub could not create its pull request. The branch is preserved; retry from this handoff or open it in GitHub.");
  }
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

/** Read a bounded, redacted branch diff against the repository default branch. */
export async function readWorktreeDiff(grant: RepositoryGrant, branchName?: string): Promise<{
  repository: string;
  branch: string;
  files: WorktreeDiffFile[];
  truncated: boolean;
  fileListTruncated: boolean;
  contentFingerprint: string;
}> {
  if (!grant.worktree || grant.scope !== "edit") throw new Error("This agent does not have an approved edit worktree.");
  await validateResearchWorktree(grant);
  const root = grant.worktree.path;
  const branch = branchName ?? grant.worktree.branch;
  await git("git", ["-C", root, "check-ref-format", "--branch", branch], { timeout: 3000 });
  const { stdout: defaultBranch } = await git("git", ["-C", root, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { timeout: 3000 })
    .catch(async () => ({ stdout: grant.remote?.ref ?? "main" }));
  const baseBranch = grant.remote?.ref || defaultBranch.trim().replace(/^origin\//, "") || "main";
  const baseRef = await resolveRef(root, [`refs/remotes/origin/${baseBranch}`, `refs/heads/${baseBranch}`, baseBranch]);
  const targetRef = await resolveRef(root, [`refs/heads/${branch}`]);
  const { stdout: mergeBase } = await git("git", ["-C", root, "merge-base", baseRef, targetRef], { timeout: 5000 });
  const { stdout: currentBranch } = await git("git", ["-C", root, "branch", "--show-current"], { timeout: 5000 });
  const working = currentBranch.trim() === branch;
  const diffArgs = working ? [mergeBase.trim()] : [mergeBase.trim(), targetRef];
  const { stdout: changedPaths } = await git("git", ["-C", root, "diff", "--name-status", "--no-renames", "-z", ...diffArgs], {
    timeout: 10000, maxBuffer: 2 * 1024 * 1024
  });
  const changes: { path: string; code: string; untracked: boolean }[] = [];
  const changedEntries = changedPaths.split("\0").filter(Boolean);
  for (let index = 0; index + 1 < changedEntries.length; index += 2) {
    const code = changedEntries[index];
    const path = changedEntries[index + 1];
    try { if (safeRelative(path) === path) changes.push({ path, code, untracked: false }); }
    catch { /* Exclude hidden, ignored, private, and sensitive paths. */ }
  }
  if (working) {
    const { stdout: status } = await git("git", ["-C", root, "status", "--porcelain=v1", "-z", "--untracked-files=all"], {
      timeout: 10000, maxBuffer: 2 * 1024 * 1024
    });
    const entries = status.split("\0").filter(Boolean);
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      if (entry.length < 4 || entry.slice(0, 2) !== "??") continue;
      const path = entry.slice(3);
      try { if (safeRelative(path) === path && !changes.some(change => change.path === path)) changes.push({ path, code: "A", untracked: true }); }
      catch { /* Keep sensitive paths out of the review. */ }
    }
  }

  const files: WorktreeDiffFile[] = [];
  let totalBytes = 0;
  let truncated = false;
  const visibleChanges = changes.slice(0, 60);
  let fileListTruncated = changes.length > visibleChanges.length;
  const patches = new Array<string>(visibleChanges.length);
  let nextPatch = 0;
  const readNextPatch = async (): Promise<void> => {
    while (nextPatch < visibleChanges.length) {
      const index = nextPatch++;
      const change = visibleChanges[index];
      const pathspec = `:(literal)${change.path}`;
      const args = change.untracked
        ? ["-C", root, "diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", "--", "/dev/null", pathspec]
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
  const fingerprint = createHash("sha256");
  fingerprint.update(`${grant.name.toLowerCase()}\0${branch}\0`);
  // Include the complete safe path list and full (unclipped) patch text. The
  // UI diff can be clipped for display without making same-size code edits
  // invisible to verification freshness checks.
  for (const change of changes) fingerprint.update(`${change.code}\0${change.path}\0`);
  for (let index = 0; index < visibleChanges.length; index++) {
    fingerprint.update(`${visibleChanges[index]!.path}\0${patches[index] ?? ""}\0`);
  }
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
  return { repository: grant.name, branch, files, truncated, fileListTruncated, contentFingerprint: fingerprint.digest("hex") };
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
    description: "When a task needs a GitHub repository that is not available to you, call this tool with an owner/repo or repository name hint, purpose, and intended read/edit scope. HappyMachines will apply the user's repository access settings. A repository already granted Edit access is prepared automatically; never claim access to a repository the user has not added and authorized. Do not ask the user to prepare a branch or approve routine changes again.",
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
