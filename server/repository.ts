import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import type { Tool } from "@github/copilot-sdk";
import type { RepositorySnapshot } from "./github-repositories.js";

const git = promisify(execFile);
const MAX_FILE = 64 * 1024;
const forbidden = /(^\.|^node_modules$|^vendor$|^dist$|^build$|^(?:private|secrets?|credentials?|tokens?)(?:[._-]|$)|^id_(?:rsa|ed25519)(?:[._-]|$)|\.env(?:\.|$)|\.(?:pem|p12|pfx|key|keystore)$)/i;

export type RepositoryGrant = { path: string; name: string; scope?: "task" | "session" | "edit";
  worktree?: { path: string; branch: string }; remote?: RepositorySnapshot; configuredProject?: string };
export type AccessIntent = { repoHint: string; purpose: string; scope: "read" | "edit" };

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

export type AgentWorktreeBranch = { path: string; branch: string; current?: boolean; label?: string };

/** Return only branches attached to worktrees owned by this agent. */
export async function listWorktreeBranches(grant: RepositoryGrant,
  candidates: readonly AgentWorktreeBranch[] = []): Promise<AgentWorktreeBranch[]> {
  if (!grant.worktree || grant.scope !== "edit") return [];
  const uniqueTrees = new Map<string, AgentWorktreeBranch>();
  for (const candidate of [grant.worktree, ...candidates]) {
    if (candidate?.path && !uniqueTrees.has(candidate.path)) uniqueTrees.set(candidate.path, candidate);
  }
  const validTrees = await Promise.all([...uniqueTrees.values()].map(async candidate => {
    const candidateGrant: RepositoryGrant = { ...grant, worktree: { ...candidate } };
    try {
      await validateResearchWorktree(candidateGrant);
      const branch = candidateGrant.worktree!.branch;
      return { path: candidate.path, branch, current: candidate.path === grant.worktree!.path, label: branch };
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
  for (const change of changes.slice(0, 60)) {
    let patch = "";
    try {
      const pathspec = `:(literal)${change.path}`;
      const args = change.untracked
        ? ["-C", root, "diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", "--", "/dev/null", pathspec]
        : ["-C", root, "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", ...diffArgs, "--", pathspec];
      patch = (await git("git", args, { timeout: 10000, maxBuffer: 512 * 1024 })).stdout;
    } catch (error) {
      const result = error as { code?: number; stdout?: string };
      if (result.code === 1 && typeof result.stdout === "string") patch = result.stdout;
      else throw error;
    }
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
    if (totalBytes >= 240_000) { truncated = true; break; }
  }
  if (changes.length > 60) truncated = true;
  return { repository: grant.name, branch, files, truncated };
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
