import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { repositoryRequestTool, repositoryTool, type AccessIntent, type RepositoryGrant } from "./repository.js";
import type { WebSearch } from "./web-search.js";
import { MAX_TEAM_DELEGATION_TASKS, type AgentDelegationProposalInput } from "./types.js";
import { COMPANY_CAPABILITIES, COMPANY_DEPARTMENT_IDS } from "../shared/company-organization.js";
import type { GitHubAgentAction } from "./github-actions.js";

type Options = {
  repository?: RepositoryGrant;
  requestAccess?: (intent: AccessIntent) => Promise<string>;
  getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>;
  search: WebSearch;
  proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>;
  githubAction?: GitHubAgentAction;
};

function invocation(toolName: string, args: unknown) {
  return { sessionId: "claude-sdk-mcp", toolCallId: "claude-sdk-mcp", toolName, arguments: args };
}

function resultText(value: unknown, isError = false) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return { content: [{ type: "text" as const, text: text.slice(0, 80_000) }], ...(isError ? { isError: true } : {}) };
}

async function callTool(handler: (args: unknown) => Promise<unknown>, args: unknown) {
  try { return resultText(await handler(args)); }
  catch (error) { return resultText(error instanceof Error ? error.message : String(error), true); }
}

/** Same bounded HappyMachines tools used by the Copilot runtime, served in-process over Claude's SDK MCP transport. */
export function createHappyMachinesMcpServer(options: Options) {
  const getGrant = options.getGrant ?? (async (fullName: string) =>
    options.repository?.remote?.fullName === fullName ? options.repository : undefined);
  const research = repositoryTool(getGrant);
  const requestAccess = repositoryRequestTool(options.requestAccess ?? (async () => {
    throw new Error("Repository access requests are not available in this session.");
  }));
  const search = options.search.tool();

  return createSdkMcpServer({
    name: "happymachines",
    version: "1.0.0",
    alwaysLoad: true,
    timeout: options.githubAction ? 310_000 : 30_000,
    instructions: "HappyMachines tools follow the user's repository grants. Repository research is read-only and limited to safe tracked files in a verified repository. The access tool checks saved grants and prepares a workspace for authorized edits. Direct the user to agent settings when access is missing. Web search sends its query to the configured search provider. Never include secrets in search queries.",
    tools: [
      ...(options.githubAction ? [
        tool("request_github_connection", "Show a user-action card to connect GitHub. Never starts authorization.", {},
          args => callTool(value => options.githubAction!("connect", value), args)),
        tool("create_github_repository", "Create one GitHub repository with scoped user approval, default private. Does not grant project or shell access. Never retry ambiguous creation.", {
          owner: z.string(), name: z.string(), description: z.string().max(350),
          visibility: z.enum(["private", "public"]).optional(),
        }, args => callTool(value => options.githubAction!("create", value), args)),
        tool("run_github", "Run structured gh discovery, issues, pull requests and checks through existing repository policies. No auth/token commands, raw API, file indirection or shell interpolation.", {
          repository: z.string().optional(), args: z.array(z.string()).min(2).max(40),
        }, args => callTool(value => options.githubAction!("run", value), args)),
      ] : []),
      tool("research_attached_repository", research.description ?? "Read safe tracked files in a repository with a matching grant.", {
        repository: z.string().min(1).max(200),
        action: z.enum(["list", "read"]),
        path: z.string().max(500),
      }, args => callTool(async value => {
        if (!research.handler) throw new Error("Repository research is unavailable in this session.");
        return research.handler(value, invocation("research_attached_repository", value));
      }, args)),
      tool("request_repository_access", requestAccess.description ?? "Check existing repository access.", {
        repoHint: z.string().min(1).max(150),
        purpose: z.string().min(1).max(500),
        scope: z.enum(["read", "edit"]),
      }, args => callTool(async value => {
        if (!requestAccess.handler) throw new Error("Repository access requests are unavailable in this session.");
        return requestAccess.handler(value, invocation("request_repository_access", value));
      }, args)),
      ...(options.proposeTeamWork ? [tool("propose_team_work", `Assign up to ${MAX_TEAM_DELEGATION_TASKS} independent workstreams to teammates as part of this task. Give a concise, user-facing rationale and brief tasks. Add successCriteria when you can state a clear deliverable or check (up to 8 per task). Use departmentId as a preference and requiredCapabilities only when every listed capability is needed. Allowed departments: ${COMPANY_DEPARTMENT_IDS.join(", ")}; allowed capabilities: ${COMPANY_CAPABILITIES.join(", ")}. A department is descriptive and never grants access; required capabilities are checked against the eligible roster. Use dependsOn only when a task needs another result, with one-based positions in the tasks array. For repository work, set repositoryAccess to read for research or edit for changes. Omit it to inherit the current task's access. Suggested owners are hints. HappyMachines queues eligible tasks automatically when your current turn finishes. Delegation does not need routine user approval. Each teammate keeps their own repository access, and safe scheduling can queue work until a teammate is available or bundle ordered steps when fewer teammates are available.`, {
        rationale: z.string().min(1).max(500),
        tasks: z.array(z.object({ brief: z.string().min(1).max(500), suggestedAgentId: z.string().max(80).optional(),
          departmentId: z.enum(COMPANY_DEPARTMENT_IDS).optional(),
          requiredCapabilities: z.array(z.enum(COMPANY_CAPABILITIES)).min(1).max(COMPANY_CAPABILITIES.length).optional(),
          successCriteria: z.array(z.string().min(1).max(500)).min(1).max(8).optional(),
          repositoryAccess: z.enum(["read", "edit"]).optional(),
          dependsOn: z.array(z.number().int().min(1).max(MAX_TEAM_DELEGATION_TASKS)).max(MAX_TEAM_DELEGATION_TASKS - 1).optional() })).min(1).max(MAX_TEAM_DELEGATION_TASKS),
      }, args => callTool(async value => options.proposeTeamWork!(value as AgentDelegationProposalInput), args))] : []),
      ...(search?.handler ? [tool("search_web", search.description ?? "Search the public web.", {
        query: z.string().min(1).max(200),
      }, args => callTool(async value => search.handler!(value, invocation("search_web", value)), args))] : []),
    ],
  });
}
