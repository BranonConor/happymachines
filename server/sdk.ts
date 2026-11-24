import { BuiltInTools, CopilotClient, ToolSet, type PermissionRequestResult, type SessionEvent, type Tool } from "@github/copilot-sdk";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import type { Adapter, AgentPermissionDecision, AgentPermissionRequest, AgentRuntimeEvent, LiveSession } from "./types.js";
import { repositoryTool, repositoryRequestTool, validateRepository, validateResearchWorktree, type AccessIntent, type RepositoryGrant } from "./repository.js";
import { WebSearch } from "./web-search.js";
import { COPILOT_PROFILE, sessionModel, type ModelProfile } from "./providers.js";
import { ClaudeCodeSession } from "./claude.js";
import { CodexAppServerSession } from "./codex.js";

function officeInstructions(workspace: string, search: WebSearch, repository?: RepositoryGrant): string {
  const access = repository?.scope === "edit" && repository.worktree ?
    `Current repository access: Edit access is enabled for ${repository.name}. Your working directory is the assigned task branch at ${repository.worktree.path}; make requested changes there. Do not say the repository is unavailable or read-only, and do not ask the user to grant the same access again.` :
    repository ? `Current repository access: Read access only for ${repository.name}. You may inspect it, but do not change its files. Ask the user to switch to Edit access if the task requires code changes.` :
    "No repository is currently assigned to this agent. Ask the user to select one in HappyMachines if the task needs repository access.";
  return `This is a local experiment. Your initial scratch directory is ${workspace}. ${access} To create another office agent, the user clicks + at a desk; chat does not create office agents. For GitHub repository research, call research_attached_repository with the exact owner/repo in its repository argument; office-wide or persona read access may already be available without an attached assignment grant. If the user has already granted Edit access to the requested repository, continue with that access; HappyMachines prepares a task branch automatically. Do not ask them to prepare or approve the same code work again. If the repository is not available or has only Read access, explain which access is needed conversationally. Never guess a local path or ask the user to run Git commands. Use research_attached_repository for tracked-file research only when a matching Read or Edit grant exists. Do not describe branch mechanics unless they matter to the task. Do not claim filesystem isolation. Web search capability: ${search.capability.reason} ${search.capability.available ? "Use search_web for current public web information; cite source URLs and never claim a search succeeded on error. Never send secrets in queries." : "Do not claim to have searched the web; hosted search is not guaranteed for this model or provider."}`;
}

function subscriptionInstructions(workspace: string, personaGuidance: string, runtime: "Codex" | "Claude Code",
  repository?: RepositoryGrant): string {
  const access = repository?.scope === "edit" && repository.worktree ?
    `Current repository access: Edit access is enabled for ${repository.name}. Your working directory is the assigned task branch at ${repository.worktree.path}. Make requested changes there; do not call this session read-only or ask the user to grant the same access again. HappyMachines manages branch setup for you.` :
    repository ? `Current repository access: Read access only for ${repository.name}. You may inspect it but must not change its files. Ask the user to switch to Edit access if changes are needed.` :
    "No repository is currently assigned. Ask the user to select one in HappyMachines if the task needs repository access.";
  const runtimeNotes = runtime === "Codex" ?
    "The sandbox follows the current access setting: Read access is read-only; Edit access allows changes in the assigned task branch. Actions beyond that directory may still need approval." :
    "HappyMachines applies repository access and routes tool approvals. Do not describe an application access choice as an OS-level sandbox.";
  return `You are an agent in the HappyMachines local office. Your current working directory is ${workspace}. ${access} Use only the tools this runtime exposes. HappyMachines repository lookup, repository access requests, and web search tools are not available in this runtime; do not claim to have used them. Work in the current directory or the repository the user selected in HappyMachines. If another repository or path is needed, ask the user to configure access in the app; do not guess a local path. The user controls repository access in the HappyMachines interface. ${runtimeNotes}\n\n${personaGuidance}`;
}

export function restrictToolsDuringMeeting(tools: Tool[], isMeetingTurn?: () => boolean): Tool[] {
  return tools.map(tool => {
    const handler = tool.handler;
    return { ...tool, ...(handler ? { handler: async (...args: Parameters<typeof handler>) => {
      if (isMeetingTurn?.()) throw new Error("Meeting handoffs cannot use tools; start an ordinary agent turn instead.");
      return handler(...args);
    } } : {}) };
  });
}

async function validateRuntimeWorkspace(workspace: string, repository?: RepositoryGrant): Promise<void> {
  if (await realpath(workspace) !== workspace) throw new Error("Agent working directory moved or became a symlink; refusing to start or resume.");
  if (!repository) return;
  if ((await validateRepository(repository.path)).path !== repository.path) {
    throw new Error("Repository grant no longer matches its original directory.");
  }
  if (repository.worktree) await validateResearchWorktree(repository);
}

function permissionResult(decision: AgentPermissionDecision): PermissionRequestResult {
  switch (decision.kind) {
    case "approve": return { kind: "approve-once" };
    case "reject": return { kind: "reject", feedback: decision.feedback };
    case "unavailable": return { kind: "user-not-available" };
  }
}

function runtimeEvent(event: SessionEvent): AgentRuntimeEvent | undefined {
  switch (event.type) {
    case "assistant.message_delta":
      return { type: event.type, data: { deltaContent: event.data.deltaContent }, ...(event.agentId ? { agentId: event.agentId } : {}) };
    case "assistant.message":
      return { type: event.type, data: { content: event.data.content }, ...(event.agentId ? { agentId: event.agentId } : {}) };
    case "tool.execution_start":
      return { type: event.type, data: { toolCallId: event.data.toolCallId, toolName: event.data.toolName,
        toolTitle: event.data.toolTitle, arguments: event.data.arguments,
        ...(event.data.mcpServerName ? { mcpServerName: event.data.mcpServerName } : {}),
        ...(event.data.mcpConfigServerName ? { mcpConfigServerName: event.data.mcpConfigServerName } : {}),
        ...(event.data.mcpToolName ? { mcpToolName: event.data.mcpToolName } : {}) },
        ...(event.agentId ? { agentId: event.agentId } : {}) };
    case "tool.execution_complete":
      return { type: event.type, data: { toolCallId: event.data.toolCallId,
        ...(event.data.result !== undefined ? { result: event.data.result } : {}),
        ...(event.data.error ? { error: event.data.error } : {}) }, ...(event.agentId ? { agentId: event.agentId } : {}) };
    case "session.idle": return { type: event.type, data: {}, ...(event.agentId ? { agentId: event.agentId } : {}) };
    case "session.error": return { type: event.type, data: { message: event.data.message }, ...(event.agentId ? { agentId: event.agentId } : {}) };
    default: return undefined;
  }
}

export class SdkAdapter implements Adapter {
  private client: CopilotClient | null = null;
  private starting: Promise<CopilotClient> | null = null;
  constructor(private readonly workspace: string, readonly search = new WebSearch({
    provider: process.env.AGENTCORP_SEARCH_PROVIDER, key: process.env.AGENTCORP_BRAVE_API_KEY
  }), private readonly claudeToken?: (connectionId: string) => string | undefined,
    private readonly chatGPTAccessToken?: (connectionId: string) => Promise<string | undefined>) {}
  private tools(): ToolSet {
    const tools = new ToolSet().addBuiltIn(BuiltInTools.Isolated).addBuiltIn(["bash", "view", "rg", "glob", "apply_patch"]);
    tools.addCustom("research_attached_repository").addCustom("request_repository_access");
    if (this.search.capability.available) tools.addCustom("search_web");
    return tools;
  }

  private customTools(repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, isMeetingTurn?: () => boolean) {
    const searchTool = this.search.tool();
    const tools = [repositoryTool(getGrant ?? (async fullName => repository?.remote?.fullName === fullName ? repository : undefined)),
      repositoryRequestTool(requestAccess ?? (async () => { throw new Error("Repository requests are not available."); })),
      ...(searchTool ? [searchTool] : [])];
    return restrictToolsDuringMeeting(tools, isMeetingTurn);
  }

  private async ready(): Promise<CopilotClient> {
    if (this.client) return this.client;
    if (!this.starting) this.starting = (async () => {
      const client = new CopilotClient({
        workingDirectory: this.workspace,
        baseDirectory: join(homedir(), ".copilot"),
        useLoggedInUser: true,
        logLevel: "none",
        mode: "empty"
      });
      try {
        await client.start();
        this.client = client;
        return client;
      } catch (error) {
        await client.stop().catch(() => []);
        throw error;
      }
    })();
    try { return await this.starting; } finally { this.starting = null; }
  }

  async probe(profile: ModelProfile = COPILOT_PROFILE): Promise<void> {
    sessionModel(profile);
    if (profile.engine === "claude-code") {
      if (!profile.connectionId || !this.claudeToken?.(profile.connectionId)) throw new Error("Connect a Claude Code account in Settings before selecting this engine.");
      return;
    }
    if (profile.engine === "chatgpt-plan") {
      if (!profile.connectionId || !await this.chatGPTAccessToken?.(profile.connectionId)) throw new Error("Connect ChatGPT with plan usage enabled before selecting this engine.");
      await CodexAppServerSession.checkAvailable();
      return;
    }
    if (profile.kind !== "copilot") {
      await this.ready();
      return;
    }
    const status = await (await this.ready()).getAuthStatus();
    if (!status.isAuthenticated) throw new Error(`GitHub Copilot CLI is not signed in. Run "copilot login" in your terminal, then click Retry connection. ${status.statusMessage ?? ""}`.trim());
  }
  async listModels(): Promise<{ id: string; name: string }[]> {
    await this.probe();
    return (await (await this.ready()).listModels()).map(({ id, name }) => ({ id, name }));
  }
  async prepareWorkspace(root: string, agentId: string): Promise<string> {
    const parent = join(root, "agents");
    await mkdir(parent, { recursive: true });
    if (await realpath(parent) !== parent) throw new Error("Agent folder parent must not be a symlink.");
    const folder = join(parent, agentId);
    await mkdir(folder);
    await writeFile(join(folder, ".deskbound-workspace"), "AgentCorp dedicated agent working directory\n", { flag: "wx" });
    return folder;
  }
  async create(workspace: string, permission: (request: AgentPermissionRequest, invocation?: { sessionId: string; managedSettingsEnabled?: boolean }) => Promise<AgentPermissionDecision>, sessionId?: string, repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,   getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile: ModelProfile = COPILOT_PROFILE, isMeetingTurn?: () => boolean, personaGuidance = ""): Promise<LiveSession> {
    await validateRuntimeWorkspace(workspace, repository);
    if (profile.engine === "chatgpt-plan") {
      const token = profile.connectionId ? await this.chatGPTAccessToken?.(profile.connectionId) : undefined;
      if (!token) throw new Error("Connect ChatGPT with plan usage enabled before selecting this engine.");
      const cwd = repository?.worktree?.path ?? repository?.path ?? workspace;
      return CodexAppServerSession.start({ cwd, model: profile.model, token,
        getToken: async () => {
          const next = profile.connectionId ? await this.chatGPTAccessToken?.(profile.connectionId) : undefined;
          if (!next) throw new Error("Reconnect the ChatGPT account before continuing this session.");
          return next;
        }, ...(sessionId ? { sessionId } : {}), permission,
        access: repository?.scope === "edit" && repository.worktree ? "edit" : "read",
        developerInstructions: subscriptionInstructions(cwd, personaGuidance, "Codex", repository) });
    }
    if (profile.engine === "claude-code") {
      const token = profile.connectionId ? this.claudeToken?.(profile.connectionId) : undefined;
      if (!token) throw new Error("Connect a Claude Code account in Settings before selecting this engine.");
      return ClaudeCodeSession.start({ cwd: repository?.worktree?.path ?? repository?.path ?? workspace, model: profile.model, token,
        ...(sessionId ? { sessionId } : {}), permission, isMeetingTurn,
        guidance: subscriptionInstructions(repository?.worktree?.path ?? repository?.path ?? workspace, personaGuidance, "Claude Code", repository) });
    }
    const model = sessionModel(profile);
    const client = await this.ready();
    const session = await client.createSession({
      sessionId,
      ...model,
      streaming: true,
      workingDirectory: repository?.worktree?.path ?? workspace,
      availableTools: this.tools(),
      tools: this.customTools(repository, requestAccess, getGrant, isMeetingTurn),
      onPermissionRequest: (request, invocation) => permission(request as AgentPermissionRequest, invocation).then(permissionResult),
      systemMessage: { mode: "append", content: `${officeInstructions(workspace, this.search, repository)}\n\n${personaGuidance}` }
    });
    return this.wrap(session);
  }

  async resume(id: string, workspace: string, permission: (request: AgentPermissionRequest, invocation?: { sessionId: string; managedSettingsEnabled?: boolean }) => Promise<AgentPermissionDecision>, repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,   getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile: ModelProfile = COPILOT_PROFILE, isMeetingTurn?: () => boolean, personaGuidance = ""): Promise<LiveSession> {
    await validateRuntimeWorkspace(workspace, repository);
    if (profile.engine === "chatgpt-plan") {
      const token = profile.connectionId ? await this.chatGPTAccessToken?.(profile.connectionId) : undefined;
      if (!token) throw new Error("Connect ChatGPT with plan usage enabled before selecting this engine.");
      const cwd = repository?.worktree?.path ?? repository?.path ?? workspace;
      return CodexAppServerSession.start({ cwd, model: profile.model, token,
        getToken: async () => {
          const next = profile.connectionId ? await this.chatGPTAccessToken?.(profile.connectionId) : undefined;
          if (!next) throw new Error("Reconnect the ChatGPT account before continuing this session.");
          return next;
        }, sessionId: id, permission, access: repository?.scope === "edit" && repository.worktree ? "edit" : "read",
        developerInstructions: subscriptionInstructions(cwd, personaGuidance, "Codex", repository) });
    }
    if (profile.engine === "claude-code") {
      const token = profile.connectionId ? this.claudeToken?.(profile.connectionId) : undefined;
      if (!token) throw new Error("Connect a Claude Code account in Settings before selecting this engine.");
      return ClaudeCodeSession.start({ cwd: repository?.worktree?.path ?? repository?.path ?? workspace, model: profile.model, token,
        sessionId: id, permission, isMeetingTurn,
        guidance: subscriptionInstructions(repository?.worktree?.path ?? repository?.path ?? workspace, personaGuidance, "Claude Code", repository) });
    }
    const model = sessionModel(profile);
    const client = await this.ready();
    const session = await client.resumeSession(id, {
      ...model,
      workingDirectory: repository?.worktree?.path ?? workspace,
      streaming: true,
      availableTools: this.tools(),
      tools: this.customTools(repository, requestAccess, getGrant, isMeetingTurn),
      continuePendingWork: false,
      onPermissionRequest: (request, invocation) => permission(request as AgentPermissionRequest, invocation).then(permissionResult),
      systemMessage: { mode: "append", content: `${officeInstructions(workspace, this.search, repository)}\n\n${personaGuidance}` }
    });
    return this.wrap(session);
  }

  async deleteSession(id: string): Promise<void> {
    await (await this.ready()).deleteSession(id);
  }

  private wrap(session: Awaited<ReturnType<CopilotClient["createSession"]>>): LiveSession {
    return {
      sessionId: session.sessionId,
      send: async (prompt: string) => { await session.send({ prompt }); },
      abort: () => session.abort(),
      setWorkingDirectory: async path => { await session.rpc.metadata.setWorkingDirectory({ workingDirectory: path }); },
      getUsage: async () => {
        const metrics = await session.rpc.usage.getMetrics();
        if (!metrics.tokenDetails) throw new Error("SDK did not provide token counts for this session.");
        return { tokens: Object.values(metrics.tokenDetails).reduce((sum, detail) => sum + (detail?.tokenCount ?? 0), 0),
          calls: Object.values(metrics.modelMetrics).reduce((sum, model) => sum + (model?.requests.count ?? 0), 0),
          filesChanged: metrics.codeChanges.filesModifiedCount, startedAt: metrics.sessionStartTime };
      },
      onEvent: (handler: (event: AgentRuntimeEvent) => void) => session.on(event => {
        const normalized = runtimeEvent(event);
        if (normalized) handler(normalized);
      }),
      disconnect: () => session.disconnect()
    };
  }

  async stop(): Promise<void> {
    if (this.client) {
      const client = this.client;
      this.client = null;
      const errors = await client.stop();
      if (errors.length) throw new AggregateError(errors, "SDK shutdown reported errors");
    }
  }
}
