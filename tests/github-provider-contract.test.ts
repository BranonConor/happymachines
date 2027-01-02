import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { githubTools } from "../server/github-tools.js";

test("provider-neutral GitHub tool callbacks carry no credentials and share one capability", async () => {
  const calls: unknown[] = [];
  const tools = githubTools(async (action, input, sessionId) => {
    calls.push({ action, input, sessionId });
    return "synthetic outcome";
  });
  assert.deepEqual(tools.map(tool => tool.name), ["request_github_connection", "create_github_repository", "run_github"]);
  assert.deepEqual(githubTools(), [], "observations/non-CEO sessions receive no independent capability");
  await tools[0]!.handler({}, { sessionId: "root" });
  await tools[2]!.handler({ repository: "fixture/app", args: ["issue", "list"] }, { sessionId: "root" });
  assert.deepEqual(calls, [{ action: "connect", input: {}, sessionId: "root" },
    { action: "run", input: { repository: "fixture/app", args: ["issue", "list"] }, sessionId: "root" }]);
});

test("all provider transports wire capability tools without token injection or expanded native permissions", async () => {
  const sdk = await readFile("server/sdk.ts", "utf8");
  const claude = await readFile("server/claude-tools.ts", "utf8");
  const broker = await readFile("server/github-actions.ts", "utf8");
  assert.equal((sdk.match(/tools: this.customTools\(repository, requestAccess, getGrant, proposeTeamWork, githubAction\)/g) ?? []).length, 4);
  assert.equal((sdk.match(/mcpServers: this.claudeMcpServers\(repository, requestAccess, getGrant, proposeTeamWork, githubAction\)/g) ?? []).length, 2);
  for (const name of ["request_github_connection", "create_github_repository", "run_github"]) assert.ok(claude.includes(`tool("${name}"`));
  assert.ok(claude.includes("timeout: options.githubAction ? 310_000 : 30_000"),
    "CEO MCP timeout must accommodate the bounded five-minute user authorization wait");
  assert.ok(broker.includes("...(accessToken ? { GH_TOKEN: accessToken } : {})"),
    "app token is scoped to the mediated server command, not inherited by a provider");
  assert.ok(!sdk.includes("GH_TOKEN:") && !claude.includes("GH_TOKEN:"));
  assert.ok(!broker.includes("GITHUB_TOKEN:"));
  assert.ok(!broker.includes('"auth", "login"'));
  assert.ok(!broker.includes('"auth", "token"'));
});
