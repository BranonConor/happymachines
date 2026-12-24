import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { CopilotClient, RuntimeConnection } from "@github/copilot-sdk";

test("pinned SDK sends account catalog tokens and dispatches session token providers over RPC", { timeout: 20_000 }, async () => {
  const workspace = await mkdtemp(join(tmpdir(), "happymachines-sdk-contract-"));
  const fixture = fileURLToPath(new URL("./fixtures/copilot-account-rpc.js", import.meta.url));
  const client = new CopilotClient({ workingDirectory: workspace, baseDirectory: workspace, useLoggedInUser: false,
    mode: "empty", logLevel: "none", connection: RuntimeConnection.forStdio({ path: fixture }),
    env: { PATH: process.env.PATH, HOME: workspace, USERPROFILE: workspace } });
  try {
    await client.start();
    const catalog = await client.rpc.models.list({ gitHubToken: "fixture-account-a" });
    assert.equal(catalog.models[0].id, "model-fixture-account-a");
    const requests: string[] = [];
    const provider = (account: string) => async ({ host }: { host: string }) => {
      requests.push(`${account}:${host}`);
      return { kind: "token" as const, accessToken: `fixture-${account}`, expiresIn: 28_800 };
    };
    const first = await client.createSession({ model: "account-a", sessionId: "fixture-session", availableTools: [],
      gitHubTokenProvider: provider("account-a") });
    await first.disconnect();
    const resumed = await client.resumeSession("fixture-session", { model: "account-b", availableTools: [],
      gitHubTokenProvider: provider("account-b") });
    await resumed.disconnect();
    assert.deepEqual(requests, ["account-a:github.com", "account-b:github.com"]);
  } finally {
    await client.stop();
    await rm(workspace, { recursive: true, force: true });
  }
});
