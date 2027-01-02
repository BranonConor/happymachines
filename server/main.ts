import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, realpathSync } from "node:fs";
import { readFile, mkdir, readdir, realpath, writeFile, link, unlink } from "node:fs/promises";
import { resolve, join, extname, dirname, parse } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { FileStore, StoreConflictError } from "./storage.js";
import { SdkAdapter } from "./sdk.js";
import { CopilotClient } from "@github/copilot-sdk";
import { RoomController } from "./room.js";
import { TaskPreviewManager } from "./task-preview.js";
import { TaskCheckRunner } from "./task-checks.js";
import { cleanAbandonedPrivateRuntimeHomes } from "./private-runtime-home.js";
import { GitHubRepositories } from "./github-repositories.js";
import { GitHubActions } from "./github-actions.js";
import { GitHubRepositorySignIn } from "./github-oauth.js";
import { GitHubKeychain } from "./github-keychain.js";
import { providerCredentialLiterals } from "./providers.js";
import { ChatGPTSignIn } from "./connections.js";
import { CopilotSignIn, copilotOAuthConfiguration, copilotRuntimeEnvironment } from "./copilot-auth.js";
import { openPrivateConnectionStore } from "./connection-ownership.js";
import { blocksProviderEntryRequest, saveModelProfile, selectCopilotProviderEntry, selectProviderEntry } from "./provider-entry.js";
import { connectionAction, CONNECTION_STORAGE_POLICY } from "./connection-actions.js";
import { listWorktreeBranches, readWorktreeDiff, validateOwnedResearchWorktree } from "./repository.js";
import { staticPathForRequest } from "./static-routes.js";
import type { NewAgentProfile } from "./types.js";
import { LIVE_OFFICE_ENVIRONMENT, validateEnvironmentAssetReferences, validateEnvironmentDefinition, type WorldEnvironmentDefinition } from "../agent-inc/game/environment-content.js";
import { ENVIRONMENT_ASSET_REGISTRY } from "../agent-inc/game/asset-registry.js";
import { inspectEnvironmentPackManifest, loadEnvironmentPacks, type EnvironmentPackSource } from "../agent-inc/game/environment-packs.js";
import { environmentNavigationIssues } from "../agent-inc/game/live-layout.js";

const root = dirname(fileURLToPath(import.meta.url));
// PR discovery is optional metadata. Keep the local diff path responsive when
// GitHub CLI auth or network access is slow; subsequent refreshes can pick up
// the URL from GitHubRepositories' short-lived cache.
async function pullRequestStatusQuick(fullName: string, branch: string) {
  const lookup = repositories.pullRequestStatus(fullName, branch).catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<undefined>(resolveDeadline => {
    timer = setTimeout(() => resolveDeadline(undefined), 750);
  });
  try { return await Promise.race([lookup, deadline]); }
  finally { if (timer) clearTimeout(timer); }
}
// Keep direct launches from bypassing the exact runtime pin and failing later
// inside a provider SDK with a less useful error. `.nvmrc` is the source of truth.
const requiredNode = (await readFile(resolve(root, "../.nvmrc"), "utf8")).trim();
if (process.versions.node !== requiredNode) {
  throw new Error(`HappyMachines requires Node.js ${requiredNode}; found ${process.versions.node}. Start it with npm run dev or npm run start so the project launcher can select the pinned runtime.`);
}

const args = process.argv.slice(2);
const value = (flag: string): string | undefined => {
  const at = args.indexOf(flag);
  return at < 0 ? undefined : args[at + 1];
};
if (args.some(arg => arg.startsWith("--") && !["--workspace", "--port", "--state", "--max-team-tasks", "--max-task-history", "--manual-provider-startup", "--migrate-provider-store"].includes(arg))) {
  throw new Error("Use npm run dev, or pass --workspace ./sandbox [--port 4174] [--state .local/state.json] [--max-team-tasks 3] [--max-task-history 500] [--manual-provider-startup] [--migrate-provider-store].");
}
// A clean, app-owned default lets the common `npm run dev` workflow work
// without making the repository itself the agent's writable workspace.
const selected = resolve(value("--workspace") ?? resolve(root, "../.local/workspaces/default-dev"));
const workspace = await (async () => {
  await mkdir(selected, { recursive: true });
  const path = await realpath(selected);
  if (path === homedir() || path === parse(path).root || path === process.cwd()) throw new Error("Choose a dedicated directory, not home, root, or this repository.");
  const entries = await readdir(path);
  if (entries.length && !entries.includes(".deskbound-workspace")) throw new Error("Workspace must be empty or already marked as a Deskbound workspace.");
  if (!entries.length) await writeFile(join(path, ".deskbound-workspace"), "Deskbound dedicated working directory\n", { flag: "wx" });
  return path;
})();
const port = Number(value("--port") ?? process.env.HAPPYMACHINES_PORT ?? "4174");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be 1–65535.");
const maxTeamTasks = Number(value("--max-team-tasks") ?? "3");
if (!Number.isInteger(maxTeamTasks) || maxTeamTasks < 1 || maxTeamTasks > 8) {
  throw new Error("Maximum automatic team tasks must be an integer from 1 to 8.");
}
const maxTaskHistory = Number(value("--max-task-history") ?? "500");
if (!Number.isInteger(maxTaskHistory) || maxTaskHistory < 50 || maxTaskHistory > 5_000) {
  throw new Error("Maximum task history must be an integer from 50 to 5,000.");
}
process.env.HAPPYMACHINES_CODEX_HOME ??= resolve(root, "../.local/codex");
const staticDir = resolve(root, "../dist");
const connectionStore = await openPrivateConnectionStore(resolve(root, "../.local"), args.includes("--migrate-provider-store"));
const chatGPTSignIn = new ChatGPTSignIn(connectionStore, "HappyMachines");
const githubRepositorySignIn = new GitHubRepositorySignIn(connectionStore, new GitHubKeychain(), copilotOAuthConfiguration());
const githubActions = new GitHubActions(connectionStore, workspace, undefined, Date.now, githubRepositorySignIn);
const copilotSignIn = new CopilotSignIn(connectionStore, copilotOAuthConfiguration());
const copilotRuntimeRoot = resolve(root, "../.local/copilot-accounts");
const adapter = new SdkAdapter(workspace, undefined, id => connectionStore.getClaude(id)?.token,
  id => chatGPTSignIn.planAccessToken(id), {
    contextForProfile: profile => {
      if (profile.engine !== "github-copilot") return { id: "ambient" };
      if (!profile.connectionId) throw new Error("GitHub Copilot account profiles must name a connected local account.");
      return { id: `copilot-account:${profile.connectionId}` };
    },
    createClient: context => {
      if (context.id === "ambient") return new CopilotClient({ workingDirectory: workspace });
      const match = /^copilot-account:([a-f0-9]{24})$/.exec(context.id);
      if (!match) throw new Error("Invalid Copilot account runtime context.");
      const baseDirectory = resolve(copilotRuntimeRoot, match[1]);
      mkdirSync(baseDirectory, { recursive: true, mode: 0o700 });
      chmodSync(baseDirectory, 0o700);
      if (realpathSync(baseDirectory) !== baseDirectory) throw new Error("Copilot account runtime directory moved or became a symlink.");
      return new CopilotClient({ workingDirectory: workspace, baseDirectory, useLoggedInUser: false,
        env: copilotRuntimeEnvironment(baseDirectory), logLevel: "none", mode: "empty" });
    },
    tokenProviderForProfile: profile => profile.engine === "github-copilot" && profile.connectionId
      ? copilotSignIn.tokenProvider(profile.connectionId) : undefined,
    tokenForProfile: profile => profile.engine === "github-copilot" && profile.connectionId
      ? copilotSignIn.accessToken(profile.connectionId) : Promise.resolve(undefined)
  }, connectionStore.credentialDirectory);
const repositories = await GitHubRepositories.open(resolve(root, "../.local/repos"), resolve(root, ".."),
  fullName => githubRepositorySignIn.repositoryMetadata(fullName));
const statePath = resolve(value("--state") ?? resolve(root, "../.local/happymachines-dev-state.json"));
const removedRuntimeHomes = await cleanAbandonedPrivateRuntimeHomes();
if (removedRuntimeHomes) console.log(`Cleaned up ${removedRuntimeHomes} abandoned private check/preview ${removedRuntimeHomes === 1 ? "folder" : "folders"}.`);
const releaseStateOwnership = await FileStore.acquireOwnership(statePath);
const room = await RoomController.open(adapter, new FileStore(statePath),
  workspace, resolve(root, "../.local/worktrees"), repositories, undefined, undefined, maxTeamTasks, maxTaskHistory,
  undefined, args.includes("--manual-provider-startup"), connectionStore.outputRedactor, true);
room.setGitHubActions(githubActions);
const taskPreviews = new TaskPreviewManager();
const taskChecks = new TaskCheckRunner();

async function stopTaskPreviews(filter: { agentId?: string; repository?: string }): Promise<void> {
  const repository = filter.repository?.toLowerCase();
  const taskIds = new Set((room.state.tasks ?? []).filter(task =>
    (!filter.agentId || task.agentId === filter.agentId) &&
    (!repository || task.repository?.toLowerCase() === repository)).map(task => task.id));
  await Promise.all([...taskIds].map(taskId => taskPreviews.stop(taskId)));
}

async function stopTaskChecks(filter: { agentId?: string; repository?: string }): Promise<void> {
  const repository = filter.repository?.toLowerCase();
  const taskIds = new Set((room.state.tasks ?? []).filter(task =>
    (!filter.agentId || task.agentId === filter.agentId) &&
    (!repository || task.repository?.toLowerCase() === repository)).map(task => task.id));
  await Promise.all([...taskIds].map(taskId => taskChecks.stop(taskId)));
}

async function stopIneligibleTaskPreviews(filter: { agentId?: string; repository?: string }): Promise<void> {
  const repository = filter.repository?.toLowerCase();
  const tasks = (room.state.tasks ?? []).filter(task =>
    (!filter.agentId || task.agentId === filter.agentId) &&
    (!repository || task.repository?.toLowerCase() === repository));
  await Promise.all(tasks.map(async task => {
    if (!await room.taskReviewGrant(task.id, task.branch)) await taskPreviews.stop(task.id);
  }));
}

async function stopIneligibleTaskChecks(filter: { agentId?: string; repository?: string }): Promise<void> {
  const repository = filter.repository?.toLowerCase();
  const tasks = (room.state.tasks ?? []).filter(task =>
    (!filter.agentId || task.agentId === filter.agentId) &&
    (!repository || task.repository?.toLowerCase() === repository));
  await Promise.all(tasks.map(async task => {
    if (!await room.taskReviewGrant(task.id, task.branch)) await taskChecks.stop(task.id);
  }));
}

const token = randomBytes(32).toString("hex");
const origin = `http://127.0.0.1:${port}`;

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}
async function payload(request: IncomingMessage, maxBytes = 50_000): Promise<Record<string, unknown>> {
  if (request.headers["content-type"] !== "application/json") throw new Error("Expected application/json.");
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > maxBytes) throw new Error("Request too large.");
  }
  const parsed: unknown = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Expected a JSON object.");
  return parsed as Record<string, unknown>;
}
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ico": "image/x-icon"
};
const environmentPacksDir = resolve(root, "../agent-inc/game/environments");
const environmentManifestPath = resolve(root, "../agent-inc/game/world-content-manifest.json");
const eventStreams = new Set<ServerResponse>();
const officeMutations = new Set<ServerResponse>();
let signingOut = false;
async function readEnvironmentPackSources(): Promise<EnvironmentPackSource[]> {
  const names = (await readdir(environmentPacksDir)).filter(name => name.endsWith(".json")).sort();
  return Promise.all(names.map(async fileName => ({ fileName, content: await readFile(join(environmentPacksDir, fileName), "utf8") })));
}
const server = createServer(async (request, response) => {
  try {
    if (shutdownOperation) return json(response, 503, { error: "HappyMachines is shutting down." });
    if (request.headers.host !== `127.0.0.1:${port}`) return json(response, 403, { error: "Use the printed loopback URL." });
    const url = new URL(request.url ?? "/", origin);
    if (url.pathname === "/auth/openai/callback" && request.method === "GET") {
      try {
        await chatGPTSignIn.complete(url.searchParams);
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        response.end('<!doctype html><title>ChatGPT connected</title><main style="font:16px system-ui;max-width:36rem;margin:15vh auto"><h1>ChatGPT connected</h1><p>Your ChatGPT account is connected. Sign-in checks continue automatically in HappyMachines. You can close this window.</p><button onclick="window.close()">Close this window</button></main><script>window.close()</script>');
      } catch (error) {
        response.writeHead(400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        const detail = String(error instanceof Error ? error.message : error).replace(/[&<>"']/g, char =>
          ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
        response.end(`<!doctype html><title>Sign-in failed</title><main style="font:16px system-ui;max-width:36rem;margin:15vh auto"><h1>ChatGPT sign-in failed</h1><p>${detail}</p><p>Return to HappyMachines and start a new sign-in.</p></main>`);
      }
      return;
    }
    if (url.pathname === "/" && request.method === "GET") {
      response.setHeader("Set-Cookie", `deskbound=${token}; HttpOnly; SameSite=Strict; Path=/`);
    }
    if (url.pathname.startsWith("/api/")) {
      const cookies = request.headers.cookie?.split(";").map(item => item.trim()) ?? [];
      if (!cookies.includes(`deskbound=${token}`)) return json(response, 403, { error: "Open the app at the printed URL first." });
      if (request.method === "POST" && request.headers.origin !== origin) return json(response, 403, { error: "Invalid request origin." });
      if (blocksProviderEntryRequest(room.providerEntryLocked() || signingOut, request.method, url.pathname)) {
        return json(response, 409, { error: "Choose a provider, account and model before entering the office." });
      }
      if (url.pathname === "/api/sign-out" && request.method === "POST") {
        if (signingOut || officeMutations.size) return json(response, 409, {
          error: "Wait for the current office action to finish before signing out. Your workspace was not changed." });
        signingOut = true;
        try {
          await room.signOut();
          return json(response, 200, room.state);
        } finally { signingOut = false; }
      }
      if (request.method === "POST" && !url.pathname.startsWith("/api/connections/")) officeMutations.add(response);
      if (url.pathname === "/api/provider-entry" && request.method === "POST") {
        const body = await payload(request);
        if (body.provider === "copilot") {
          await selectCopilotProviderEntry(room, copilotSignIn, profile => adapter.listModels(profile), body);
        } else await selectProviderEntry(room, chatGPTSignIn, body);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/environment-packs" && request.method === "GET") {
        const sources = await readEnvironmentPackSources();
        const manifest = await readFile(environmentManifestPath, "utf8");
        const catalog = inspectEnvironmentPackManifest(manifest, sources);
        const id = url.searchParams.get("id");
        if (id) {
          if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(id)) return json(response, 400, { error: "Invalid environment ID." });
          const environment = catalog.definitions.find(item => item.id === id);
          return environment ? json(response, 200, { environment }) : json(response, 404, { error: "Environment pack not found." });
        }
        return json(response, 200, { environments: catalog.definitions, issues: catalog.issues,
          defaultEnvironmentId: catalog.defaultEnvironmentId ?? LIVE_OFFICE_ENVIRONMENT.id });
      }
      if (url.pathname === "/api/environment-packs" && request.method === "POST") {
        const body = await payload(request, 300_000);
        const environment = body.environment as WorldEnvironmentDefinition | undefined;
        if (!environment || typeof environment !== "object") throw new Error("Choose a valid room to add as an environment pack.");
        validateEnvironmentDefinition(environment);
        validateEnvironmentAssetReferences(environment, ENVIRONMENT_ASSET_REGISTRY);
        const navigationIssue = environmentNavigationIssues(environment)[0];
        if (navigationIssue) throw new Error(`${navigationIssue.path}: ${navigationIssue.message}`);
        if (!/^happymachines\.custom-[a-z0-9-]{8,64}$/.test(environment.id)) {
          throw new Error("New environment pack IDs must use the happymachines.custom- prefix and a unique suffix.");
        }
        const fileName = `${environment.id}.json`;
        const sources = await readEnvironmentPackSources();
        if (sources.some(source => source.fileName === fileName)) return json(response, 409, { error: "An environment with this ID already exists." });
        const serialized = JSON.stringify(environment, null, 2);
        // Run the same pack/manifest checks used by the build before making the
        // durable source file visible to the runtime catalog.
        loadEnvironmentPacks([{ fileName, content: serialized }], [LIVE_OFFICE_ENVIRONMENT.id]);
        const manifest = await readFile(environmentManifestPath, "utf8");
        const inspection = inspectEnvironmentPackManifest(manifest, [...sources, { fileName, content: serialized }]);
        const addedIssue = inspection.issues.find(issue => issue.fileName === fileName);
        if (addedIssue) throw new Error(`${addedIssue.path ? `${addedIssue.path}: ` : ""}${addedIssue.message}`);
        const destination = join(environmentPacksDir, fileName);
        const temporary = join(environmentPacksDir, `.${fileName}.${randomBytes(8).toString("hex")}.tmp`);
        try {
          await writeFile(temporary, serialized, { flag: "wx", mode: 0o600 });
          await link(temporary, destination); // exclusive: never replace an existing authored room
        } finally {
          await unlink(temporary).catch(() => undefined);
        }
        return json(response, 201, { environment, fileName });
      }
      if (url.pathname === "/api/events" && request.method === "GET") {
        eventStreams.add(response);
        response.writeHead(200, {
          "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive", "X-Accel-Buffering": "no"
        });
        const unsubscribe = room.subscribe(state => response.write(`data: ${JSON.stringify(state)}\n\n`));
        const unsubscribeStream = room.subscribeStream(update =>
          response.write(`event: stream-message\ndata: ${JSON.stringify(update)}\n\n`));
        const heartbeat = setInterval(() => response.write(": heartbeat\n\n"), 20_000);
        response.once("close", () => { eventStreams.delete(response); clearInterval(heartbeat); unsubscribe(); unsubscribeStream(); });
        return;
      }
      if (url.pathname === "/api/state" && request.method === "GET") return json(response, 200, room.state);
      if (url.pathname === "/api/company-experience" && request.method === "POST") {
        const body = await payload(request);
        if (body.mode !== "legacy" && body.mode !== "ceo" ||
          body.ceoAgentId !== undefined && body.ceoAgentId !== null && typeof body.ceoAgentId !== "string") {
          throw new Error("Choose the legacy or CEO company experience and a valid CEO agent.");
        }
        await room.setCompanyExperience(body.mode, body.ceoAgentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/ceo-activate" && request.method === "POST") {
        const body = await payload(request);
        if (body.modelProfileId !== undefined && typeof body.modelProfileId !== "string") {
          throw new Error("Choose a valid model profile for your CEO.");
        }
        await room.activateCeo(body.modelProfileId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/company-provisioning" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.enabled !== "boolean") throw new Error("Choose whether CEO worker provisioning is on or off.");
        await room.setCompanyProvisioningEnabled(body.enabled);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/team-concurrency" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.value !== "number" || !Number.isInteger(body.value)) {
          throw new Error("Choose a team task limit from 1 to 8.");
        }
        await room.setTeamConcurrency(body.value as number);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/provider-reconnect-preset" && request.method === "POST") {
        const body = await payload(request);
        await room.setProviderReconnectPreset(body.value);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/task-events" && request.method === "GET") {
        const taskId = url.searchParams.get("taskId");
        const after = Number(url.searchParams.get("after") ?? 0);
        const limit = Number(url.searchParams.get("limit") ?? 100);
        if (!taskId || !Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 256) {
          throw new Error("Choose a task and a valid event cursor.");
        }
        const task = room.state.tasks?.find(item => item.id === taskId);
        if (!task) return json(response, 404, { error: "Task not found." });
        const history = task.events ?? [];
        const events = history.filter(event => event.sequence > after).slice(0, limit);
        const oldestSequence = history[0]?.sequence ?? (task.eventSequence ?? 0) + 1;
        return json(response, 200, { taskId, after, cursor: task.eventSequence ?? 0, oldestSequence, events,
          hasMore: events.at(-1)?.sequence !== undefined && events.at(-1)!.sequence < (task.eventSequence ?? 0),
          truncated: after < oldestSequence - 1 });
      }
      if (url.pathname === "/api/agent-diff" && request.method === "GET") {
        const agentId = url.searchParams.get("agentId");
        if (!agentId) throw new Error("Choose an agent to review.");
        const agent = room.state.agents.find(item => item.id === agentId);
        if (!agent) return json(response, 404, { error: "Agent not found." });
        if (!agent.repository?.worktree || agent.repository.scope !== "edit") {
          return json(response, 200, { available: false, reason: "Assign this agent an approved edit worktree to review code changes here." });
        }
        await validateOwnedResearchWorktree(resolve(root, "../.local/worktrees"), agent.id, agent.repository);
        const repositoryName = agent.repository.remote?.fullName?.toLowerCase();
        const candidates = repositoryName ? (room.state.worktrees ?? []).filter(tree => tree.agentId === agent.id &&
          tree.repository.toLowerCase() === repositoryName) : [];
        const branches = await listWorktreeBranches(agent.repository, candidates);
        if (!branches.length) return json(response, 200, { available: false,
          reason: "No agent-created branches are available yet. They’ll appear here when the agent starts work.", branches: [] });
        const requestedBranch = url.searchParams.get("branch");
        const selected = requestedBranch ? branches.find(item => item.branch === requestedBranch) :
          branches.find(item => item.path === agent.repository!.worktree!.path) ?? branches[0];
        if (requestedBranch && !selected) return json(response, 404, { error: "That branch is no longer available." });
        if (!selected) return json(response, 200, { available: false,
          reason: "No agent-created branches are available yet. They’ll appear here when the agent starts work.", branches: [] });
        const diff = await readWorktreeDiff({ ...agent.repository,
          worktree: { path: selected.path, branch: selected.branch } }, selected.branch);
        const branchTaskSnapshot = [...(room.state.tasks ?? [])].reverse().find(task => task.agentId === agent.id &&
          task.repository?.toLowerCase() === repositoryName && task.branch === selected.branch)?.diffSnapshot;
        const pullRequest = agent.repository.remote
          ? await pullRequestStatusQuick(agent.repository.remote.fullName, selected.branch) : undefined;
        const pullRequestUrl = pullRequest?.url ?? branchTaskSnapshot?.pullRequestUrl;
        const taskPublication = branchTaskSnapshot?.publication;
        return json(response, 200, { available: true, ...diff,
          branches: branches.map(item => ({ branch: item.branch, label: item.label ?? item.branch, current: item.current === true,
            ...(item.recoveryCandidate ? { recoveryCandidate: true } : {}) })),
          ...(pullRequestUrl ? { pullRequestUrl } : {}), ...(pullRequest ? { pullRequest } :
            branchTaskSnapshot?.pullRequest ? { pullRequest: branchTaskSnapshot.pullRequest } : {}),
          ...(taskPublication ? { publication: taskPublication } : {}) });
      }
      if (url.pathname === "/api/meeting-integration-diff" && request.method === "GET") {
        const meetingId = url.searchParams.get("meetingId");
        if (!meetingId || !/^[0-9a-f-]{36}$/i.test(meetingId)) throw new Error("Choose a team handoff to review.");
        return json(response, 200, { available: true, ...await room.getMeetingIntegrationDiff(meetingId, pullRequestStatusQuick) });
      }
      if (url.pathname === "/api/task-diff" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100) throw new Error("Choose a task to review.");
        if (body.branch !== undefined && (typeof body.branch !== "string" || body.branch.length > 250)) {
          throw new Error("Choose a valid branch to review.");
        }
        const task = room.state.tasks?.find(item => item.id === body.taskId);
        if (!task) return json(response, 404, { error: "Task not found." });
        const agent = room.state.agents.find(item => item.id === task.agentId);
        if (!agent || !task.repository || !task.branch) {
          return json(response, 200, { available: false, reason: "This task has no approved edit worktree." });
        }
        const grant = await room.taskReviewGrant(task.id, body.branch);
        if (!grant?.worktree) return json(response, 200, { available: false,
          reason: "This branch is no longer available with the agent’s current Edit access." });
        const repositoryName = task.repository.toLowerCase();
        const candidates = (room.state.worktrees ?? []).filter(tree => tree.agentId === agent.id &&
          tree.repository.toLowerCase() === repositoryName);
        const branches = await listWorktreeBranches(grant, candidates);
        const selected = branches.find(item => item.branch === grant.worktree!.branch);
        if (!selected) return json(response, 404, { error: "The task branch is no longer available." });
        const selectedGrant = { ...grant, worktree: { path: selected.path, branch: selected.branch } };
        const diff = await readWorktreeDiff(selectedGrant, selected.branch);
        if (!await room.taskReviewGrant(task.id, selected.branch)) {
          return json(response, 403, { error: "Edit access changed while loading this branch." });
        }
        const snapshot = { repository: task.repository, branch: diff.branch,
          updatedAt: Date.now(), truncated: diff.truncated, fileListTruncated: diff.fileListTruncated,
          contentFingerprint: diff.contentFingerprint, headCommit: diff.headCommit, workingTreeDirty: diff.workingTreeDirty,
          files: diff.files.map(file => ({ path: file.path, status: file.status, additions: file.additions, deletions: file.deletions })) };
        await room.recordTaskDiffSnapshot(task.id, snapshot);
        const fetchedPullRequest = selectedGrant.remote
          ? await pullRequestStatusQuick(selectedGrant.remote.fullName, selected.branch) : undefined;
        if (!await room.taskReviewGrant(task.id, selected.branch)) {
          return json(response, 403, { error: "Edit access changed while loading this branch." });
        }
        if (fetchedPullRequest) await room.recordTaskRemoteStatus(task.id, snapshot.repository, selected.branch,
          { pullRequest: fetchedPullRequest });
        const savedSnapshot = room.state.tasks?.find(item => item.id === task.id)?.diffSnapshot;
        const latestSnapshot = savedSnapshot?.branch === selected.branch &&
          savedSnapshot.repository.toLowerCase() === snapshot.repository.toLowerCase() ? savedSnapshot : undefined;
        const pullRequest = latestSnapshot?.pullRequest ?? fetchedPullRequest;
        const publication = latestSnapshot?.publication;
        return json(response, 200, { available: true, ...diff,
          branches: branches.map(item => ({ branch: item.branch, label: item.branch, current: item.current === true,
            ...(item.recoveryCandidate ? { recoveryCandidate: true } : {}) })),
          taskId: task.id, ...((pullRequest?.url ?? latestSnapshot?.pullRequestUrl)
            ? { pullRequestUrl: pullRequest?.url ?? latestSnapshot?.pullRequestUrl } : {}),
          ...(pullRequest ? { pullRequest } : latestSnapshot?.pullRequest ? { pullRequest: latestSnapshot.pullRequest } : {}),
          ...(publication ? { publication } : {}) });
      }
      if (url.pathname === "/api/task-checks" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100) throw new Error("Choose a task to verify.");
        if (body.action !== "list" && body.action !== "run" && body.action !== "run-recommended" && body.action !== "stop") {
          throw new Error("Choose whether to list, run, or stop project checks.");
        }
        if (body.action === "stop") {
          await taskChecks.stop(body.taskId);
          return json(response, 200, { stopped: true });
        }
        const task = room.state.tasks?.find(item => item.id === body.taskId);
        if (!task) return json(response, 404, { error: "Task not found." });
        const checkedBranch = task.branch;
        const grant = checkedBranch && await room.taskReviewGrant(task.id, checkedBranch);
        if (!grant || !grant.worktree) return json(response, 403, { error: "This task no longer has an approved Edit branch to verify." });
        const worktree = grant.worktree;
        if (worktree.branch !== checkedBranch) {
          return json(response, 409, { error: "This task branch is no longer checked out in its workspace. Checks require the task branch to be active." });
        }
        const availableChecks = await taskChecks.available(worktree.path);
        const profileSet = await taskChecks.profiles(worktree.path);
        if (body.action === "list") return json(response, 200, { taskId: task.id, branch: worktree.branch,
          checks: availableChecks, profiles: profileSet.profiles, profileWarning: profileSet.warning,
          executionPolicy: await taskChecks.executionPolicy() });
        let names: string[];
        let selectedProfile: (typeof profileSet.profiles)[number] | undefined;
        if (body.action === "run-recommended") {
          if (typeof body.profileId !== "string" || typeof body.profileFingerprint !== "string") {
            throw new Error("Choose a current project check profile.");
          }
          selectedProfile = profileSet.profiles.find(profile => profile.id === body.profileId &&
            profile.fingerprint === body.profileFingerprint);
          if (!selectedProfile) throw new Error("This project check profile changed. Refresh the code panel and choose it again.");
          names = selectedProfile.checks;
        } else {
          if (typeof body.name !== "string" || body.name.length > 80) throw new Error("Choose a supported project check.");
          if (!availableChecks.some(check => check.name === body.name)) throw new Error("Choose a check defined by this project's package scripts.");
          names = [body.name];
        }
        const checkProfile = selectedProfile ? { id: selectedProfile.id, version: selectedProfile.version,
          label: selectedProfile.label, fingerprint: selectedProfile.fingerprint } : undefined;
        let beforeCheck: Awaited<ReturnType<typeof readWorktreeDiff>> | undefined;
        let profileFingerprint: string | undefined;
        let currentCheckName = names[0];
        let resultSaved = false;
        let result;
        try {
          result = await taskChecks.runSequence(task.id, worktree.path, names, async name => {
            currentCheckName = name;
            resultSaved = false;
            beforeCheck = await readWorktreeDiff(grant, checkedBranch);
            if (beforeCheck.workingTreeDirty === undefined) throw new Error("This task branch is no longer checked out.");
            profileFingerprint ??= beforeCheck.contentFingerprint;
            if (beforeCheck.contentFingerprint !== profileFingerprint) {
              throw new Error("The branch changed between recommended checks. The remaining checks were stopped.");
            }
            const commandLabel = availableChecks.find(check => check.name === name)?.label ?? name;
            await room.recordHarnessTaskCheckStarted(task.id, name, beforeCheck.contentFingerprint, checkProfile, commandLabel);
          }, async checkResult => {
            if (!beforeCheck) return { ...checkResult, result: "blocked", summary: `${checkResult.name} · blocked · source snapshot was unavailable` };
            if (!await room.taskReviewGrant(task.id, checkedBranch)) {
              const blocked = { ...checkResult, result: "blocked" as const,
                summary: `${checkResult.name} · blocked · Edit access changed while the check was running` };
              await room.recordHarnessTaskVerification(task.id, blocked.result, blocked.summary, beforeCheck.contentFingerprint,
                blocked.output, checkProfile);
              resultSaved = true;
              return blocked;
            }
            const afterCheck = await readWorktreeDiff(grant, checkedBranch);
            const changedDuringCheck = afterCheck.workingTreeDirty === undefined || beforeCheck.contentFingerprint !== afterCheck.contentFingerprint;
            const finalResult = changedDuringCheck ? { ...checkResult, result: "blocked" as const,
              summary: `${checkResult.name} · blocked · code changed while the check was running; rerun it on the latest code` } : checkResult;
            const latestSnapshot = { repository: task.repository!, branch: afterCheck.branch, updatedAt: Date.now(),
              truncated: afterCheck.truncated, fileListTruncated: afterCheck.fileListTruncated,
              contentFingerprint: afterCheck.contentFingerprint, headCommit: afterCheck.headCommit, workingTreeDirty: afterCheck.workingTreeDirty,
              files: afterCheck.files.map(file => ({ path: file.path, status: file.status, additions: file.additions, deletions: file.deletions })) };
            await room.recordTaskDiffSnapshot(task.id, latestSnapshot);
            await room.recordHarnessTaskVerification(task.id, finalResult.result, finalResult.summary,
              beforeCheck.contentFingerprint, finalResult.output, checkProfile);
            resultSaved = true;
            return finalResult;
          });
        } catch (error) {
          if (beforeCheck && !resultSaved) await room.recordHarnessTaskVerification(task.id, "blocked",
            `${currentCheckName} · blocked · could not finish: ${error instanceof Error ? error.message : String(error)}`,
            beforeCheck.contentFingerprint, undefined, checkProfile).catch(() => undefined);
          throw error;
        }
        return json(response, 200, body.action === "run" ? { ...result[0], codeFingerprint: profileFingerprint } : {
          name: selectedProfile ? `${selectedProfile.label} · v${selectedProfile.version}` : "Recommended project checks", result: result.some(item => item.result === "blocked") || result.length < names.length ? "blocked" :
            result.some(item => item.result === "failed") ? "failed" : "passed",
          codeFingerprint: profileFingerprint,
          summary: `${selectedProfile ? `${selectedProfile.label} · profile v${selectedProfile.version}\n` : ""}${result.map(item => item.summary).join("\n")}`,
          output: result.filter(item => item.output).map(item => `${item.name}\n${item.output}`).join("\n\n").slice(-6000),
          checks: result.map(item => ({ name: item.name, result: item.result, summary: item.summary })),
        });
      }
      if (url.pathname === "/api/task-preview" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100) throw new Error("Choose a task to preview.");
        if (body.branch !== undefined && (typeof body.branch !== "string" || body.branch.length > 250)) {
          throw new Error("Choose a valid agent branch to preview.");
        }
        if (body.action !== "start" && body.action !== "stop" && body.action !== "status") {
          throw new Error("Choose whether to start, stop, or check the preview.");
        }
        if (body.action === "stop") {
          await taskPreviews.stop(body.taskId, body.branch);
          return json(response, 200, { stopped: true });
        }
        const task = room.state.tasks?.find(item => item.id === body.taskId);
        if (!task) return json(response, 404, { error: "Task not found." });
        const grant = await room.taskReviewGrant(task.id, body.branch);
        if (!grant?.worktree) {
          // A status request is also a policy boundary: an already-running preview
          // must not survive after its task loses Edit access.
          await taskPreviews.stop(task.id, body.branch);
          return json(response, 403, { error: "This branch no longer has Edit access for its agent." });
        }
        if (body.action === "status") return json(response, 200, {
          ...taskPreviews.status(task.id, grant.worktree.branch),
          executionPolicy: await taskPreviews.executionPolicy(),
        });
        const result = await taskPreviews.start(task.id, grant.worktree.branch, grant.worktree.path);
        // Recheck policy after launch in case repository access changed during startup.
        if (!await room.taskReviewGrant(task.id, grant.worktree.branch)) {
          await taskPreviews.stop(task.id, grant.worktree.branch);
          return json(response, 403, { error: "Edit access changed while the preview was starting." });
        }
        return json(response, 200, { running: true, ...result });
      }
      if (url.pathname === "/api/task-review" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100) throw new Error("Choose a task to review.");
        if (body.decision !== "accepted" && body.decision !== "changes-requested") throw new Error("Choose an accepted result or request changes.");
        if (!Array.isArray(body.criteria) || body.criteria.length > 8 ||
          body.criteria.some(status => status !== "met" && status !== "needs-work" && status !== "not-checked")) {
          throw new Error("Review each saved completion check before saving.");
        }
        if (typeof body.note !== "string" || body.note.length > 2000) throw new Error("Review notes must be 2,000 characters or fewer.");
        if (typeof body.requestId !== "string") throw new Error("Invalid task review request ID.");
        await room.reviewTask(body.taskId, body.decision, body.criteria, body.note, body.requestId, body.version);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/task-automated-review" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100 ||
            body.reviewerProfileId !== undefined && (typeof body.reviewerProfileId !== "string" || body.reviewerProfileId.length > 64)) {
          throw new Error("Choose a completed task and a valid reviewer profile.");
        }
        await room.reviewTaskDiff(body.taskId, body.reviewerProfileId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/task-revision" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100 || typeof body.requestId !== "string") {
          throw new Error("Choose a reviewed task and a valid revision request ID.");
        }
        await room.startTaskRevision(body.taskId, body.requestId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/delegation-proposal-dismiss" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || typeof body.proposalId !== "string") {
          throw new Error("Choose a team suggestion to dismiss.");
        }
        await room.dismissDelegationProposal(body.taskId, body.proposalId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/connections/github/status" && request.method === "GET") return json(response, 200, githubActions.status());
      if (request.method === "POST" && ["/api/connections/github/start", "/api/connections/github/poll",
        "/api/connections/github/cancel"].includes(url.pathname)) {
        const body = await payload(request);
        if (typeof body.browserId !== "string" || !/^[a-f0-9-]{36}$/i.test(body.browserId) ||
          typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/i.test(body.attemptId)) throw new Error("Invalid GitHub sign-in attempt.");
        if (url.pathname.endsWith("/start")) {
          if (body.repositoryConsent !== true) throw new Error("Approve GitHub repository permission before connecting.");
          if (body.requestId !== undefined) {
            if (typeof body.requestId !== "string") throw new Error("Choose the current connection request.");
            await room.beginGitHubConnection(body.requestId, body.attemptId);
          }
          try { return json(response, 200, await githubRepositorySignIn.start(body.browserId, body.attemptId)); }
          catch (error) {
            await room.completeGitHubConnection(false, connectionStore.outputRedactor.finish(error instanceof Error ? error.message : "Could not connect."));
            throw error;
          }
        }
        const outcome = url.pathname.endsWith("/cancel") ? await githubRepositorySignIn.cancel(body.browserId, body.attemptId) :
          await githubRepositorySignIn.poll(body.browserId, body.attemptId);
        if (outcome.status === "completed") {
          const status = await githubActions.check(false, true);
          if (status.status !== "connected") {
            await room.completeGitHubConnection(false, status.message);
            return json(response, 200, { status: "failed", error: status.message });
          }
          await room.completeGitHubConnection(true, "GitHub connected. Continue the original task within its existing permissions.");
        }
        if (outcome.status === "failed") await room.completeGitHubConnection(false, outcome.error ?? "Could not connect.");
        if (outcome.status === "cancelled") await room.cancelGitHubAttempt(body.attemptId);
        return json(response, 200, outcome);
      }
      if (request.method === "POST" && ["/api/connections/github/recover",
        "/api/connections/github/adopt"].includes(url.pathname)) {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose the CEO.");
        if (url.pathname.endsWith("/recover")) {
          if (typeof body.requestId !== "string") throw new Error("Choose the original authorization request.");
          await room.recoverGitHubTask(body.agentId, body.requestId);
        } else {
          if (typeof body.taskId !== "string") throw new Error("Choose the original task.");
          {
            if (body.access !== "read" && body.access !== "edit") throw new Error("Choose Read or Edit access.");
            if (body.fullName !== undefined && typeof body.fullName !== "string") throw new Error("Choose a created repository.");
            await room.adoptGitHubRepository(body.agentId, body.taskId, body.access, body.fullName);
          }
        }
        return json(response, 200, room.state);
      }
      if (request.method === "POST" && ["/api/connections/github/check", "/api/connections/github/disconnect",
        "/api/connections/github/dismiss"].includes(url.pathname)) {
        const body = await payload(request);
        if (url.pathname.endsWith("/dismiss")) {
          if (typeof body.agentId !== "string") throw new Error("Choose an agent.");
          await room.dismissGitHubConnection(body.agentId);
          return json(response, 200, room.state);
        }
        if (url.pathname.endsWith("/disconnect")) {
          const status = await githubActions.disconnect();
          await room.completeGitHubConnection(false, status.message);
          return json(response, 200, status);
        }
        const status = await githubActions.check(true);
        await room.completeGitHubConnection(status.status === "connected", status.message);
        return json(response, 200, status);
      }
      if (url.pathname === "/api/connections" && request.method === "GET") return json(response, 200, connectionStore.list());
      if (url.pathname === "/api/connections/storage-policy" && request.method === "GET") {
        return json(response, 200, CONNECTION_STORAGE_POLICY);
      }
      if (url.pathname === "/api/connections/copilot/status" && request.method === "GET") {
        return json(response, 200, { configured: copilotSignIn.configured() });
      }
      if (request.method === "POST" && ["/api/connections/chatgpt/start", "/api/connections/chatgpt/poll", "/api/connections/chatgpt/cancel", "/api/connections/storage-consent",
        "/api/connections/copilot/start", "/api/connections/copilot/poll", "/api/connections/copilot/cancel",
        "/api/connections/claude/connect"].includes(url.pathname)) {
        return json(response, 200, await connectionAction(url.pathname, await payload(request), connectionStore,
          chatGPTSignIn, copilotSignIn, origin));
      }
      if (url.pathname === "/api/connections/disconnect" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.id !== "string") throw new Error("Choose an account to disconnect.");
        const provider = connectionStore.list().find(item => item.id === body.id)?.provider;
        if (!provider) throw new Error("Selected account was not found.");
        await connectionStore.beginDisconnect(body.id);
        try {
          await room.disconnectProviderAccount(provider === "chatgpt" ? "chatgpt-plan" :
            provider === "copilot" ? "github-copilot" : "claude-code", body.id);
          if (provider === "copilot") await adapter.disconnectCopilotAccount(body.id);
          const remoteRevoked = provider === "chatgpt" ? await chatGPTSignIn.revoke(body.id) :
            provider === "copilot" ? await copilotSignIn.revoke(body.id) : null;
          await connectionStore.remove(body.id);
          return json(response, 200, { connections: connectionStore.list(), remoteRevoked });
        } finally {
          if (provider === "chatgpt") chatGPTSignIn.endDisconnect(body.id);
          if (provider === "copilot") copilotSignIn.endDisconnect(body.id);
          await connectionStore.endDisconnect(body.id);
        }
      }
      if (url.pathname === "/api/connections/chatgpt/models" && request.method === "GET") {
        const id = url.searchParams.get("id");
        if (!id) throw new Error("Choose a ChatGPT account.");
        return json(response, 200, await chatGPTSignIn.models(id));
      }
      if (url.pathname === "/api/connections/copilot/models" && request.method === "GET") {
        const id = url.searchParams.get("id");
        if (!id) throw new Error("Choose a GitHub Copilot account.");
        const profile = { id: "copilot-account", kind: "copilot", engine: "github-copilot",
          connectionId: id, model: "auto" } as const;
        return json(response, 200, await adapter.listModels(profile));
      }
      if (url.pathname === "/api/search-capability" && request.method === "GET") return json(response, 200, adapter.search.capability);
      if (url.pathname === "/api/create" && request.method === "POST") {
        const body = await payload(request);
        if (!Number.isInteger(body.deskIndex)) throw new Error("Choose an empty desk.");
        if (body.requestId !== undefined && typeof body.requestId !== "string") throw new Error("Invalid agent creation request ID.");
        let profile: NewAgentProfile | undefined;
        if (body.profile !== undefined) {
          if (!body.profile || typeof body.profile !== "object" || Array.isArray(body.profile)) throw new Error("Invalid agent profile.");
          const candidate = body.profile as Record<string, unknown>;
          if (candidate.name !== undefined && typeof candidate.name !== "string") throw new Error("Invalid agent name.");
          if (candidate.workingStyle !== undefined && typeof candidate.workingStyle !== "string") throw new Error("Invalid working style.");
          if (candidate.instructions !== undefined && typeof candidate.instructions !== "string") throw new Error("Invalid agent instructions.");
          let project: NewAgentProfile["project"];
          if (candidate.project !== undefined) {
            if (!candidate.project || typeof candidate.project !== "object" || Array.isArray(candidate.project)) throw new Error("Invalid project access.");
            const selected = candidate.project as Record<string, unknown>;
            if (typeof selected.fullName !== "string" || !["read", "edit"].includes(String(selected.access))) throw new Error("Choose a verified project and Read or Edit access.");
            project = { fullName: selected.fullName, access: selected.access as "read" | "edit" };
          }
          profile = { name: candidate.name as string | undefined, workingStyle: candidate.workingStyle as string | undefined,
            instructions: candidate.instructions as string | undefined, project };
        }
        await room.create(body.deskIndex as number, profile, body.requestId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/send" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.prompt !== "string" || typeof body.agentId !== "string") throw new Error("Choose an agent and a text prompt.");
        if (body.requestId !== undefined && typeof body.requestId !== "string") throw new Error("Invalid send request ID.");
        if (body.retryOfTaskId !== undefined && typeof body.retryOfTaskId !== "string") throw new Error("Invalid previous task ID.");
        if (body.freshWorktree !== undefined && typeof body.freshWorktree !== "boolean") throw new Error("Invalid worktree recovery option.");
        await room.send(body.agentId, body.prompt, undefined, body.requestId as string | undefined,
          body.retryOfTaskId as string | undefined, undefined, undefined, body.freshWorktree as boolean | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/objective-control" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.workItemId !== "string" ||
          !["pause", "resume", "cancel", "verify"].includes(String(body.action)) ||
          body.taskId !== undefined && typeof body.taskId !== "string" ||
          body.evidence !== undefined && typeof body.evidence !== "string") {
          throw new Error("Choose an objective and a valid control action.");
        }
        await room.controlObjective(body.workItemId, body.action as "pause" | "resume" | "cancel" | "verify",
          body.taskId as string | undefined, body.evidence as string | undefined);
        return json(response, 200, room.state);
      }
      if ((url.pathname === "/api/queue-prompt" || url.pathname === "/api/queue-startup-prompt") && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.prompt !== "string" || typeof body.agentId !== "string" || typeof body.requestId !== "string") {
          throw new Error("Choose an agent and a text prompt.");
        }
        await room.queuePrompt(body.agentId, body.prompt, body.requestId);
        return json(response, 200, room.state);
      }
      if ((url.pathname === "/api/cancel-queued-prompts" || url.pathname === "/api/cancel-startup-prompts") && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent.");
        await room.cancelQueuedPrompts(body.agentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/cancel-queued-prompt" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.requestId !== "string") {
          throw new Error("Choose a queued message.");
        }
        await room.cancelQueuedPrompt(body.agentId, body.requestId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/retry-queued-prompt" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.requestId !== "string") {
          throw new Error("Choose a queued message.");
        }
        await room.retryQueuedPrompt(body.agentId, body.requestId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-followup-retry" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || typeof body.agentId !== "string" ||
          (body.taskId !== null && typeof body.taskId !== "string")) {
          throw new Error("Choose the teammate and their interrupted attempt.");
        }
        await room.startMeetingFollowUps(body.meetingId, { agentId: body.agentId, taskId: body.taskId });
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-review-refresh" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || typeof body.agentId !== "string" || typeof body.taskId !== "string") {
          throw new Error("Choose the teammate and their previous review.");
        }
        await room.refreshMeetingReview(body.meetingId, body.agentId, body.taskId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-followup-cancel" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || typeof body.agentId !== "string") {
          throw new Error("Choose a queued follow-up to cancel.");
        }
        await room.cancelQueuedMeetingFollowUp(body.meetingId, body.agentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-followup-reassign" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || typeof body.fromAgentId !== "string" ||
          typeof body.toAgentId !== "string") {
          throw new Error("Choose a queued or cancelled task and a teammate to reassign it to.");
        }
        await room.reassignQueuedMeetingFollowUp(body.meetingId, body.fromAgentId, body.toAgentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-integration-preview" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string") throw new Error("Choose a completed handoff.");
        const { mergedTree: _mergedTree, ...preview } = await room.previewMeetingIntegration(body.meetingId);
        return json(response, 200, preview);
      }
      if (url.pathname === "/api/meeting-integration-create" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string") throw new Error("Choose a completed handoff.");
        return json(response, 200, { integrationWorktree: await room.createMeetingIntegration(body.meetingId), room: room.state });
      }
      if (url.pathname === "/api/meeting-integration-publish" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string") throw new Error("Choose a completed handoff.");
        return json(response, 200, { integrationWorktree: await room.publishMeetingIntegration(body.meetingId), room: room.state });
      }
      if (url.pathname === "/api/decision" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.id !== "string" || typeof body.agentId !== "string" || typeof body.allow !== "boolean") throw new Error("Invalid permission decision.");
        room.decide(body.agentId, body.id, body.allow);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/retry" && request.method === "POST") {
        const body = await payload(request);
        if (body.agentId !== undefined) {
          if (typeof body.agentId !== "string") throw new Error("Choose an agent to reconnect.");
          await room.retryAgent(body.agentId);
        } else {
          await room.connect(true);
        }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/archive" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent to archive.");
        await room.archive(body.agentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/move-desk" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || !Number.isInteger(body.deskIndex) ||
          !Number.isInteger(body.expectedDeskIndex) ||
          !(body.expectedOccupantId === null || typeof body.expectedOccupantId === "string")) {
          throw new Error("Choose an agent, its current desk, target desk, and its current occupant (or empty).");
        }
        await room.moveDesk(body.agentId, body.deskIndex as number, body.expectedDeskIndex as number,
          body.expectedOccupantId as string | null);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/restore" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || body.deskIndex !== undefined && !Number.isInteger(body.deskIndex)) {
          throw new Error("Choose an agent and an optional desk to restore.");
        }
        await room.restore(body.agentId, body.deskIndex as number | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/send-home" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || body.confirmedAgentId !== body.agentId) {
          throw new Error("Explicit confirmation for this agent is required.");
        }
        await room.sendHome(body.agentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/fire" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || body.confirmedAgentId !== body.agentId ||
          !["keep", "delete-sdk"].includes(String(body.retention))) throw new Error("Explicit confirmation and retention choice are required.");
        await room.fire(body.agentId, body.retention as "keep" | "delete-sdk");
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/new-assignment" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || (body.outcome !== undefined && typeof body.outcome !== "string") ||
          (body.modelProfileId !== undefined && typeof body.modelProfileId !== "string")) {
          throw new Error("Choose a persona and optional outcome.");
        }
        await room.newAssignment(body.agentId, body.outcome as string | undefined, body.modelProfileId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/outcome-confirm" && request.method === "POST") {
        const body = await payload(request);
        await room.confirmOutcome(body as Parameters<typeof room.confirmOutcome>[0]);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/pr-confirm" && request.method === "POST") {
        const body = await payload(request);
        await room.confirmMergedPr(body as Parameters<typeof room.confirmMergedPr>[0]);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/promotion" && request.method === "POST") {
        const body = await payload(request);
        await room.promote(body.personaId as string, body.rank as number, body.confirmed as boolean);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/upgrade-purchase" && request.method === "POST") {
        const body = await payload(request);
        await room.purchase(body.upgradeId as Parameters<typeof room.purchase>[0], body.confirmed as boolean);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/model-profile" && request.method === "POST") {
        const body = await payload(request);
        await saveModelProfile(room, connectionStore, chatGPTSignIn, body, copilotSignIn, profile => adapter.listModels(profile));
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/model-default" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.id !== "string") throw new Error("Choose a model profile.");
        await room.chooseDefaultModelProfile(body.id);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/copilot-models" && request.method === "GET") {
        return json(response, 200, await room.listCopilotModels());
      }
      if (url.pathname === "/api/persona-profile" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string" || typeof body.name !== "string" ||
          typeof body.artId !== "number" || typeof body.workingStyle !== "string" ||
          body.appearanceId !== undefined && typeof body.appearanceId !== "string" ||
          body.characterDefinitionId !== undefined && typeof body.characterDefinitionId !== "string" ||
          body.homeDepartmentId !== undefined && body.homeDepartmentId !== null && typeof body.homeDepartmentId !== "string" ||
          body.capabilities !== undefined && (!Array.isArray(body.capabilities) ||
            !body.capabilities.every(item => typeof item === "string")) ||
          !Array.isArray(body.specialties) || !body.specialties.every(item => typeof item === "string") ||
          typeof body.title !== "string" || typeof body.rank !== "string" ||
          typeof body.instructions !== "string") throw new Error("Invalid persona profile.");
        await room.editPersona(body.personaId, {
          name: body.name, artId: body.artId,
          ...(typeof body.appearanceId === "string" ? { appearanceId: body.appearanceId } : {}),
          ...(typeof body.characterDefinitionId === "string" ? { characterDefinitionId: body.characterDefinitionId } : {}),
          ...(body.homeDepartmentId !== undefined ? { homeDepartmentId: body.homeDepartmentId } : {}),
          ...(Array.isArray(body.capabilities) ? { capabilities: body.capabilities } : {}),
          instructions: body.instructions, workingStyle: body.workingStyle,
          specialties: body.specialties as string[], title: body.title, rank: body.rank
        });
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-delegation-team" && request.method === "POST") {
        const { personaId, memberIds, expectedMembers } = await payload(request);
        if (typeof personaId !== "string" || memberIds !== null &&
          (!Array.isArray(memberIds) || !memberIds.every(id => typeof id === "string")) ||
          expectedMembers !== undefined && expectedMembers !== null &&
          (!Array.isArray(expectedMembers) || !expectedMembers.every(id => typeof id === "string"))) {
          throw new Error("Choose a manager and a list of teammates.");
        }
        await room.setDelegationTeam(personaId, memberIds as string[] | null, expectedMembers as string[] | null | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-guidance" && request.method === "GET") {
        const personaId = url.searchParams.get("personaId");
        if (!personaId) throw new Error("Choose a persona to preview.");
        return json(response, 200, room.guidancePreview(personaId));
      }
      if (url.pathname === "/api/persona-setup-complete" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string") throw new Error("Choose a persona to complete setup.");
        await room.completePersonaSetup(body.personaId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-memory" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string" || typeof body.text !== "string" ||
          typeof body.provenance !== "string") throw new Error("Note and provenance are required.");
        await room.addMemory(body.personaId, body.text, body.provenance);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-memory-remove" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string" || typeof body.memoryId !== "string") throw new Error("Choose a memory note.");
        await room.removeMemory(body.personaId, body.memoryId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/repository" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || !(body.path === null || typeof body.path === "string")) throw new Error("Choose an agent and an absolute repository path, or null to revoke.");
        await room.setRepository(body.agentId, body.path);
        if (body.path === null) { await stopTaskPreviews({ agentId: body.agentId }); await stopTaskChecks({ agentId: body.agentId }); }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-lookup" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.hint !== "string") throw new Error("Enter a GitHub repository name or owner/repo.");
        return json(response, 200, await room.lookupProject(body.hint));
      }
      if (url.pathname === "/api/project-policy" && request.method === "POST") {
        const body = await payload(request);
        if (!body.repository || typeof body.repository !== "object" || Array.isArray(body.repository) ||
          typeof body.sharedRead !== "boolean" ||
          !(body.sharedWrite === undefined || typeof body.sharedWrite === "boolean")) throw new Error("Select a verified project and sharing policy.");
        await room.addProject(body.repository as Parameters<typeof room.addProject>[0], body.sharedRead, body.sharedWrite ?? false);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-memory" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || typeof body.text !== "string" || typeof body.provenance !== "string") {
          throw new Error("Choose a project and provide a note with its source.");
        }
        await room.addProjectMemory(body.fullName, body.text, body.provenance);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-memory-update" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || typeof body.memoryId !== "string" ||
          typeof body.text !== "string" || typeof body.provenance !== "string") {
          throw new Error("Choose a project note and provide text with its source.");
        }
        await room.updateProjectMemory(body.fullName, body.memoryId, body.text, body.provenance);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-memory-remove" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || typeof body.memoryId !== "string") throw new Error("Choose a project note.");
        await room.removeProjectMemory(body.fullName, body.memoryId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-share" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || typeof body.sharedRead !== "boolean") throw new Error("Select a project and sharing policy.");
        await room.shareProject(body.fullName, body.sharedRead);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-write" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || typeof body.sharedWrite !== "boolean") throw new Error("Select a project and write eligibility.");
        await room.setProjectWrite(body.fullName, body.sharedWrite);
        if (!body.sharedWrite) { await stopTaskPreviews({ repository: body.fullName }); await stopTaskChecks({ repository: body.fullName }); }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-access" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || !["none", "read", "edit"].includes(String(body.access))) {
          throw new Error("Select a project and Read access, Edit access or No access.");
        }
        await room.setProjectAccess(body.fullName, body.access as "none" | "read" | "edit");
        if (body.access !== "edit") { await stopTaskPreviews({ repository: body.fullName }); await stopTaskChecks({ repository: body.fullName }); }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-worktree" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.fullName !== "string") throw new Error("Select an agent and verified project.");
        await room.prepareProjectWorktree(body.agentId, body.fullName);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/recovered-worktree-link" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.taskId !== "string" ||
          typeof body.repository !== "string" || typeof body.branch !== "string") {
          throw new Error("Choose an interrupted task and recovered branch.");
        }
        await room.linkRecoveredWorktree(body.agentId, body.taskId, body.repository, body.branch);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-project" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string" || typeof body.fullName !== "string" ||
          !["read", "write", "remove", "exclude", "inherit"].includes(String(body.choice))) throw new Error("Select a persona and project policy.");
        await room.setPersonaProject(body.personaId, body.fullName, body.choice as "read" | "write" | "remove" | "exclude" | "inherit");
        if (body.choice !== "write") { await stopIneligibleTaskPreviews({ repository: body.fullName }); await stopIneligibleTaskChecks({ repository: body.fullName }); }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/access-request" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent.");
        room.guidedAccess(body.agentId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/access-lookup" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.id !== "string" || typeof body.hint !== "string") throw new Error("Invalid repository lookup.");
        await room.findRepository(body.agentId, body.id, body.hint);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/access-decision" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.id !== "string" ||
          !["deny", "task", "session", "persona", "office", "edit"].includes(String(body.choice)) ||
          !(body.repository === undefined || typeof body.repository === "string") ||
          !(body.fresh === undefined || typeof body.fresh === "boolean")) throw new Error("Invalid repository decision.");
        await room.decideAccess(body.agentId, body.id, body.choice as "deny" | "task" | "session" | "persona" | "office" | "edit",
          body.repository, body.fresh === true);
        if (body.choice !== "edit") { await stopTaskPreviews({ agentId: body.agentId }); await stopTaskChecks({ agentId: body.agentId }); }
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/access-revoke" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent.");
        await room.revokeRepository(body.agentId);
        await stopTaskPreviews({ agentId: body.agentId }); await stopTaskChecks({ agentId: body.agentId });
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/usage" && request.method === "POST") {
        await payload(request);
        await room.refreshUsage();
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/stop" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent to stop.");
        if (body.requestId !== undefined && typeof body.requestId !== "string") throw new Error("Invalid stop request ID.");
        await room.stop(body.agentId, "user", body.requestId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/team-stop" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.workItemId !== "string") throw new Error("Choose a team request to stop.");
        await room.stopOrchestration(body.workItemId);
        return json(response, 200, room.state);
      }
      return json(response, 404, { error: "Unknown API route." });
    }
    if (request.method !== "GET" || url.pathname.includes("..")) return json(response, 404, { error: "Not found." });
    const staticPath = staticPathForRequest(url.pathname);
    const file = resolve(staticDir, `.${staticPath}`);
    if (!file.startsWith(staticDir + "/")) return json(response, 404, { error: "Not found." });
    try {
      const data = await readFile(file);
      response.writeHead(200, { "Content-Type": mime[extname(file)] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      response.end(data);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return json(response, 404, { error: "Not found." });
      throw error;
    }
  } catch (error) {
    const message = connectionStore.outputRedactor.redact(error instanceof Error ? error.message : String(error),
      providerCredentialLiterals(process.env,
        room.state.modelProfiles?.flatMap(profile => profile.credentialEnv ? [profile.credentialEnv] : []) ?? []));
    console.error("Request failed:", message);
    const stateConflict = error instanceof StoreConflictError;
    json(response, stateConflict ? 409 : error instanceof SyntaxError ? 400 : 422, { error: message });
    if (stateConflict) {
      // This process has stale in-memory state. Stop it after returning the
      // conflict so it cannot keep accepting actions that will never persist.
      process.exitCode = 1;
      void shutdown();
    }
  } finally { officeMutations.delete(response); }
});
let shutdownOperation: Promise<void> | undefined;
function shutdown(): Promise<void> {
  // All shutdown callers share one cleanup operation. A failure stopping a
  // preview must not skip room recovery or leave the state-owner lock behind.
  shutdownOperation ??= closeServerResources();
  return shutdownOperation;
}

async function closeServerResources(): Promise<void> {
  if (server.listening) server.close();
  for (const stream of eventStreams) stream.end();
  try {
    await githubRepositorySignIn.close();
  } catch {
    console.error("Could not finish GitHub sign-in cleanup. Review GitHub Settings before reconnecting.");
    process.exitCode = 1;
  }
  try {
    await taskChecks.stopAll();
  } catch (error) {
    console.error("Could not stop every project check cleanly:", error);
    process.exitCode = 1;
  }
  try {
    await taskPreviews.close();
  } catch (error) {
    console.error("Could not stop every branch preview cleanly:", error);
    process.exitCode = 1;
  }
  try {
    await room.close();
  } catch (error) {
    console.error("Shutdown:", error);
    process.exitCode = 1;
  } finally {
    try {
      await releaseStateOwnership();
    } catch (error) {
      console.error("Could not release room state ownership:", error);
      process.exitCode = 1;
    }
  }
}
server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(`HappyMachines could not start at ${origin}: that port is already in use. The existing app may already be running; keep using it or choose another port with --port.`);
  } else if (error.code === "EPERM" || error.code === "EACCES") {
    console.error(`HappyMachines could not bind to ${origin}: local network access was denied. Allow this app to listen on localhost, then start it again.`);
  } else {
    console.error(`HappyMachines could not start its local server at ${origin}: ${error.message}`);
  }
  process.exitCode = 1;
  void shutdown();
});
server.listen(port, "127.0.0.1", () => {
  console.log(`HappyMachines SDK office: ${origin}\nTool workspace: ${workspace}\nRuntime: Node.js ${process.versions.node} (${process.execPath})`);
  if (args.includes("--manual-provider-startup")) console.log("Provider session restoration is paused until an explicit reconnect.");
  void room.connect().catch(error => console.error("SDK connection:", error));
});
process.on("SIGINT", () => { void shutdown(); });
process.on("SIGTERM", () => { void shutdown(); });
