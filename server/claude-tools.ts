import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { repositoryRequestTool, repositoryTool, type AccessIntent, type RepositoryGrant } from "./repository.js";
import type { WebSearch } from "./web-search.js";
import type { AgentDelegationProposalInput } from "./types.js";

type Options = {
  repository?: RepositoryGrant;
  requestAccess?: (intent: AccessIntent) => Promise<string>;
  getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>;
  search: WebSearch;
  isMeetingTurn?: () => boolean;
  proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>;
};

function invocation(toolName: string, args: unknown) {
  return { sessionId: "claude-sdk-mcp", toolCallId: "claude-sdk-mcp", toolName, arguments: args };
}

function resultText(value: unknown, isError = false) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return { content: [{ type: "text" as const, text: text.slice(0, 80_000) }], ...(isError ? { isError: true } : {}) };
}

async function callTool(handler: (args: unknown) => Promise<unknown>, args: unknown, isMeetingTurn?: () => boolean) {
  if (isMeetingTurn?.()) return resultText("Meeting handoffs cannot use tools. Start an ordinary agent turn instead.", true);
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
    timeout: 30_000,
    instructions: "HappyMachines tools follow the user's repository grants. Repository research is read-only and limited to safe tracked files in a verified repository. Access requests only record a request for the user; they do not grant access. Web search sends its query to the configured search provider. Never include secrets in search queries.",
    tools: [
      tool("research_attached_repository", research.description ?? "Read safe tracked files in a repository with a matching grant.", {
        repository: z.string().min(1).max(200),
        action: z.enum(["list", "read"]),
        path: z.string().max(500),
      }, args => callTool(async value => {
        if (!research.handler) throw new Error("Repository research is unavailable in this session.");
        return research.handler(value, invocation("research_attached_repository", value));
      }, args, options.isMeetingTurn)),
      tool("request_repository_access", requestAccess.description ?? "Record a repository access request for the user.", {
        repoHint: z.string().min(1).max(150),
        purpose: z.string().min(1).max(500),
        scope: z.enum(["read", "edit"]),
      }, args => callTool(async value => {
        if (!requestAccess.handler) throw new Error("Repository access requests are unavailable in this session.");
        return requestAccess.handler(value, invocation("request_repository_access", value));
      }, args, options.isMeetingTurn)),
      ...(options.proposeTeamWork ? [tool("propose_team_work", "Suggest up to three small follow-up tasks for the user's team when parallel work would clearly help. Give a concise, user-facing rationale and brief task descriptions; suggested owners are hints only. This saves an unapproved proposal for the user to review and never assigns or starts work.", {
        rationale: z.string().min(1).max(500),
        tasks: z.array(z.object({ brief: z.string().min(1).max(500), suggestedAgentId: z.string().max(80).optional() })).min(1).max(3),
      }, args => callTool(async value => options.proposeTeamWork!(value as AgentDelegationProposalInput), args, options.isMeetingTurn))] : []),
      ...(search?.handler ? [tool("search_web", search.description ?? "Search the public web.", {
        query: z.string().min(1).max(200),
      }, args => callTool(async value => search.handler!(value, invocation("search_web", value)), args, options.isMeetingTurn))] : []),
    ],
  });
}
