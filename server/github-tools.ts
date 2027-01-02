import type { GitHubAgentAction } from "./github-actions.js";

export function githubTools(action?: GitHubAgentAction) {
  if (!action) return [];
  return [
    { name: "request_github_connection",
      description: "Ask the user to connect GitHub in chat. Shows a non-executable user-action card; never starts authorization. Separate from model-provider login and gh shell access.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
      skipPermission: true as const, defer: "never" as const,
      handler: (input: unknown, invocation: { sessionId: string }) => action("connect", input, invocation.sessionId) },
    { name: "create_github_repository",
      description: "Create one repository through an explicitly connected GitHub account after scoped user approval. Default private. Does not grant project access. Never retry an ambiguous mutation; check GitHub instead.",
      parameters: { type: "object", properties: { owner: { type: "string" },
        name: { type: "string" }, description: { type: "string", maxLength: 350 },
        visibility: { type: "string", enum: ["private", "public"], default: "private" } },
        required: ["owner", "name", "description"], additionalProperties: false },
      skipPermission: true as const, defer: "never" as const,
      handler: (input: unknown, invocation: { sessionId: string }) => action("create", input, invocation.sessionId) },
    { name: "run_github", description: "Run structured gh CLI repository discovery, issues, PRs and checks through the authorized workspace capability. No auth/token commands, shell interpolation, raw API or file indirection. Existing grants govern repository access; git branch/commit/push use existing execution tools.",
      parameters: { type: "object", properties: { repository: { type: "string" },
        args: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 40 } }, required: ["args"], additionalProperties: false },
      skipPermission: true as const, defer: "never" as const,
      handler: (input: unknown, invocation: { sessionId: string }) => action("run", input, invocation.sessionId) },
  ];
}
