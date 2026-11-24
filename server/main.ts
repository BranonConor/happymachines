import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, mkdir, readdir, realpath, writeFile } from "node:fs/promises";
import { resolve, join, extname, dirname, parse } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { FileStore } from "./storage.js";
import { SdkAdapter } from "./sdk.js";
import { RoomController } from "./room.js";
import { GitHubRepositories } from "./github-repositories.js";
import { CHATGPT_PLAN_DEFAULT_MODEL, safeProviderError } from "./providers.js";
import { ChatGPTSignIn, ConnectionStore } from "./connections.js";
import { listWorktreeBranches, readWorktreeDiff } from "./repository.js";
import type { NewAgentProfile } from "./types.js";

const args = process.argv.slice(2);
const value = (flag: string): string | undefined => {
  const at = args.indexOf(flag);
  return at < 0 ? undefined : args[at + 1];
};
if (!value("--workspace") || args.some(arg => arg.startsWith("--") && !["--workspace", "--port", "--state"].includes(arg))) {
  throw new Error("Pass a dedicated directory: npm run dev -- --workspace ./sandbox [--port 4173] [--state .local/state.json]");
}
const selected = resolve(value("--workspace")!);
const workspace = await (async () => {
  await mkdir(selected, { recursive: true });
  const path = await realpath(selected);
  if (path === homedir() || path === parse(path).root || path === process.cwd()) throw new Error("Choose a dedicated directory, not home, root, or this repository.");
  const entries = await readdir(path);
  if (entries.length && !entries.includes(".deskbound-workspace")) throw new Error("Workspace must be empty or already marked as a Deskbound workspace.");
  if (!entries.length) await writeFile(join(path, ".deskbound-workspace"), "Deskbound dedicated working directory\n", { flag: "wx" });
  return path;
})();
const port = Number(value("--port") ?? "4173");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be 1–65535.");
const root = dirname(fileURLToPath(import.meta.url));
process.env.HAPPYMACHINES_CODEX_HOME ??= resolve(root, "../.local/codex");
const staticDir = resolve(root, "../dist");
const connectionStore = new ConnectionStore(resolve(root, "../.local/connections.json"));
await connectionStore.init();
const chatGPTSignIn = new ChatGPTSignIn(connectionStore, "HappyMachines");
const adapter = new SdkAdapter(workspace, undefined, id => connectionStore.getClaude(id)?.token,
  async id => chatGPTSignIn.planAccessToken(id).catch(() => undefined));
const repositories = await GitHubRepositories.open(resolve(root, "../.local/repos"), resolve(root, ".."));
const room = await RoomController.open(adapter, new FileStore(resolve(value("--state") ?? resolve(root, "../.local/state.json"))),
  workspace, resolve(root, "../.local/worktrees"), repositories);

async function useFirstChatGPTAccountForNewAgents(): Promise<void> {
  if (room.state.agents.length || room.state.defaultModelProfileId !== "copilot" || room.state.modelProfiles?.length !== 1) return;
  const account = connectionStore.list().find(item => item.provider === "chatgpt" && item.planUsage);
  if (!account) return;
  const profile = { id: `codex-${account.id.slice(0, 8)}`, kind: "openai" as const, model: CHATGPT_PLAN_DEFAULT_MODEL,
    engine: "chatgpt-plan" as const, connectionId: account.id };
  try {
    // A stored connection can be expired or revoked while still appearing in the
    // local account list. Probe it before making it the default so stale account
    // state cannot prevent a fresh room from starting.
    await adapter.probe(profile);
  } catch (error) {
    console.warn("Skipping automatic ChatGPT agent setup:", safeProviderError(error, process.env));
    return;
  }
  await room.addModelProfile(profile);
  await room.chooseDefaultModelProfile(profile.id);
}
await useFirstChatGPTAccountForNewAgents();

const token = randomBytes(32).toString("hex");
const origin = `http://127.0.0.1:${port}`;

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}
async function payload(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (request.headers["content-type"] !== "application/json") throw new Error("Expected application/json.");
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 50_000) throw new Error("Request too large.");
  }
  const parsed: unknown = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Expected a JSON object.");
  return parsed as Record<string, unknown>;
}
const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".ico": "image/x-icon"
};
const server = createServer(async (request, response) => {
  try {
    if (request.headers.host !== `127.0.0.1:${port}`) return json(response, 403, { error: "Use the printed loopback URL." });
    const url = new URL(request.url ?? "/", origin);
    if (url.pathname === "/auth/openai/callback" && request.method === "GET") {
      try {
        await chatGPTSignIn.complete(url.searchParams);
        await useFirstChatGPTAccountForNewAgents();
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        response.end('<!doctype html><title>ChatGPT connected</title><main style="font:16px system-ui;max-width:36rem;margin:15vh auto"><h1>ChatGPT connected</h1><p>Your ChatGPT account is connected to HappyMachines. Return to the app to select it as an agent engine.</p><button onclick="window.close()">Close this window</button></main>');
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
      if (url.pathname === "/api/events" && request.method === "GET") {
        response.writeHead(200, {
          "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive", "X-Accel-Buffering": "no"
        });
        const unsubscribe = room.subscribe(state => response.write(`data: ${JSON.stringify(state)}\n\n`));
        const unsubscribeStream = room.subscribeStream(update =>
          response.write(`event: stream-message\ndata: ${JSON.stringify(update)}\n\n`));
        const heartbeat = setInterval(() => response.write(": heartbeat\n\n"), 20_000);
        request.on("close", () => { clearInterval(heartbeat); unsubscribe(); unsubscribeStream(); });
        return;
      }
      if (url.pathname === "/api/state" && request.method === "GET") return json(response, 200, room.state);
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
        const pullRequestUrl = agent.repository.remote && diff.branch ?
          await repositories.pullRequestUrl(agent.repository.remote.fullName, diff.branch) : undefined;
        return json(response, 200, { available: true, ...diff,
          branches: branches.map(item => ({ branch: item.branch, label: item.label ?? item.branch, current: item.current === true })),
          ...(pullRequestUrl ? { pullRequestUrl } : {}) });
      }
      if (url.pathname === "/api/task-diff" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.taskId !== "string" || body.taskId.length > 100) throw new Error("Choose a task to review.");
        const task = room.state.tasks?.find(item => item.id === body.taskId);
        if (!task) return json(response, 404, { error: "Task not found." });
        const agent = room.state.agents.find(item => item.id === task.agentId);
        if (!agent || !agent.repository?.worktree || agent.repository.scope !== "edit") {
          return json(response, 200, { available: false, reason: "This task has no approved edit worktree." });
        }
        const repositoryName = agent.repository.remote?.fullName?.toLowerCase();
        if (!repositoryName || !task.repository || task.repository.toLowerCase() !== repositoryName || !task.branch) {
          return json(response, 200, { available: false, reason: "The task branch is not ready to review." });
        }
        const candidates = (room.state.worktrees ?? []).filter(tree => tree.agentId === agent.id &&
          tree.repository.toLowerCase() === repositoryName);
        const branches = await listWorktreeBranches(agent.repository, candidates);
        const selected = branches.find(item => item.branch === task.branch);
        if (!selected) return json(response, 404, { error: "The task branch is no longer available." });
        const diff = await readWorktreeDiff({ ...agent.repository,
          worktree: { path: selected.path, branch: selected.branch } }, selected.branch);
        await room.recordTaskDiffSnapshot(task.id, { repository: task.repository, branch: diff.branch,
          updatedAt: Date.now(), truncated: diff.truncated,
          files: diff.files.map(file => ({ path: file.path, status: file.status, additions: file.additions, deletions: file.deletions })) });
        const pullRequestUrl = agent.repository.remote ?
          await repositories.pullRequestUrl(agent.repository.remote.fullName, diff.branch) : undefined;
        return json(response, 200, { available: true, ...diff,
          branches: branches.map(item => ({ branch: item.branch, label: item.branch, current: item.current === true })),
          taskId: task.id, ...(pullRequestUrl ? { pullRequestUrl } : {}) });
      }
      if (url.pathname === "/api/connections" && request.method === "GET") return json(response, 200, connectionStore.list());
      if (url.pathname === "/api/connections/chatgpt/start" && request.method === "POST") {
        const body = await payload(request);
        if (body.connectionId !== undefined && typeof body.connectionId !== "string") throw new Error("Invalid ChatGPT account selection.");
        const redirectUri = `${origin}/auth/openai/callback`;
        return json(response, 200, { authorizeUrl: chatGPTSignIn.start(redirectUri, body.connectionId as string | undefined) });
      }
      if (url.pathname === "/api/connections/disconnect" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.id !== "string") throw new Error("Choose an account to disconnect.");
        const provider = connectionStore.list().find(item => item.id === body.id)?.provider;
        if (!provider) throw new Error("Selected account was not found.");
        await room.disconnectProviderAccount(provider === "chatgpt" ? "chatgpt-plan" : "claude-code", body.id);
        const remoteRevoked = provider === "chatgpt" ? await chatGPTSignIn.revoke(body.id) : null;
        await connectionStore.remove(body.id);
        return json(response, 200, { connections: connectionStore.list(), remoteRevoked });
      }
      if (url.pathname === "/api/connections/chatgpt/models" && request.method === "GET") {
        const id = url.searchParams.get("id");
        if (!id) throw new Error("Choose a ChatGPT account.");
        return json(response, 200, await chatGPTSignIn.models(id));
      }
      if (url.pathname === "/api/connections/claude/connect" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.token !== "string" || body.token.length < 30 || body.token.length > 4096 || /\s/.test(body.token)) {
          throw new Error("Paste the OAuth token generated by `claude setup-token`.");
        }
        if (body.label !== undefined && (typeof body.label !== "string" || body.label.length > 80)) throw new Error("Invalid Claude account label.");
        return json(response, 200, await connectionStore.saveClaude(body.token, (body.label as string | undefined)?.trim() || "Claude Code account"));
      }
      if (url.pathname === "/api/search-capability" && request.method === "GET") return json(response, 200, adapter.search.capability);
      if (url.pathname === "/api/create" && request.method === "POST") {
        const body = await payload(request);
        if (!Number.isInteger(body.deskIndex)) throw new Error("Choose an empty desk.");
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
        await room.create(body.deskIndex as number, profile);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/send" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.prompt !== "string" || typeof body.agentId !== "string") throw new Error("Choose an agent and a text prompt.");
        if (body.requestId !== undefined && typeof body.requestId !== "string") throw new Error("Invalid send request ID.");
        if (body.retryOfTaskId !== undefined && typeof body.retryOfTaskId !== "string") throw new Error("Invalid previous task ID.");
        await room.send(body.agentId, body.prompt, undefined, body.requestId as string | undefined, body.retryOfTaskId as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-create" && request.method === "POST") {
        const body = await payload(request);
        await room.createMeeting(body as Parameters<typeof room.createMeeting>[0]);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-advance" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || body.handoffText !== undefined && typeof body.handoffText !== "string") {
          throw new Error("Choose a meeting and an optional approved excerpt.");
        }
        await room.advanceMeeting(body.meetingId, body.handoffText as string | undefined);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-cancel" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string") throw new Error("Choose a meeting to cancel.");
        await room.cancelMeeting(body.meetingId);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/meeting-finish" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.meetingId !== "string" || typeof body.summary !== "string" ||
          !Array.isArray(body.owners)) throw new Error("Provide a meeting decision and owners.");
        await room.finishMeeting(body.meetingId, body.summary, body.owners as { agentId: string; task: string }[]);
        return json(response, 200, room.state);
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
          await room.connect();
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
        await room.addModelProfile(body);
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
          !Array.isArray(body.specialties) || !body.specialties.every(item => typeof item === "string") ||
          typeof body.title !== "string" || typeof body.rank !== "string" ||
          typeof body.instructions !== "string") throw new Error("Invalid persona profile.");
        await room.editPersona(body.personaId, {
          name: body.name, artId: body.artId, instructions: body.instructions, workingStyle: body.workingStyle,
          specialties: body.specialties as string[], title: body.title, rank: body.rank
        });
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
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-access" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.fullName !== "string" || !["none", "read", "edit"].includes(String(body.access))) {
          throw new Error("Select a project and Read access, Edit access or No access.");
        }
        await room.setProjectAccess(body.fullName, body.access as "none" | "read" | "edit");
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/project-worktree" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string" || typeof body.fullName !== "string") throw new Error("Select an agent and verified project.");
        await room.prepareProjectWorktree(body.agentId, body.fullName);
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/persona-project" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.personaId !== "string" || typeof body.fullName !== "string" ||
          !["read", "write", "remove", "exclude", "inherit"].includes(String(body.choice))) throw new Error("Select a persona and project policy.");
        await room.setPersonaProject(body.personaId, body.fullName, body.choice as "read" | "write" | "remove" | "exclude" | "inherit");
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
        return json(response, 200, room.state);
      }
      if (url.pathname === "/api/access-revoke" && request.method === "POST") {
        const body = await payload(request);
        if (typeof body.agentId !== "string") throw new Error("Choose an agent.");
        await room.revokeRepository(body.agentId);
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
      return json(response, 404, { error: "Unknown API route." });
    }
    if (request.method !== "GET" || url.pathname.includes("..")) return json(response, 404, { error: "Not found." });
    const staticPath = url.pathname === "/" || url.pathname === "/design" || url.pathname === "/design/"
      ? "/index.html" : url.pathname;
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
    const message = safeProviderError(error, process.env,
      room.state.modelProfiles?.flatMap(profile => profile.credentialEnv ? [profile.credentialEnv] : []) ?? []);
    console.error("Request failed:", message);
    json(response, error instanceof SyntaxError ? 400 : 422, { error: message });
  }
});
server.listen(port, "127.0.0.1", () => console.log(`HappyMachines SDK office: ${origin}\nTool workspace: ${workspace}`));
void room.connect().catch(error => console.error("SDK connection:", error));
let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close();
  try { await room.close(); } catch (error) { console.error("Shutdown:", error); process.exitCode = 1; }
}
process.on("SIGINT", () => { void shutdown(); });
process.on("SIGTERM", () => { void shutdown(); });
