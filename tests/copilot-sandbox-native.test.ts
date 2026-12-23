import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CopilotClient, ToolSet, type CopilotSession } from "@github/copilot-sdk";
import { SdkAdapter } from "../server/sdk.js";
import { WebSearch } from "../server/web-search.js";

test("native Copilot sandbox denies a synthetic credential path to bash and MCP", {
  skip: process.env.HM_RUN_SYNTHETIC_COPILOT_SANDBOX !== "1" || process.platform !== "darwin",
  timeout: 45_000
}, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "hm-copilot-native-")));
  const workspace = join(root, "workspace"), home = join(root, "home"), credentials = join(root, "credentials");
  await Promise.all([mkdir(workspace), mkdir(home), mkdir(credentials)]);
  await writeFile(join(credentials, "secret"), "synthetic-only");
  const client = new CopilotClient({ workingDirectory: workspace, baseDirectory: join(home, "copilot"),
    useLoggedInUser: false, mode: "empty", logLevel: "none", env: {
      PATH: "/usr/bin:/bin", HOME: home, USERPROFILE: home, TMPDIR: root,
      XDG_CONFIG_HOME: join(home, "config"), XDG_STATE_HOME: join(home, "state"),
      XDG_CACHE_HOME: join(home, "cache"), COPILOT_TELEMETRY_DISABLED: "1"
    } });
  const mcpSource = `
    const fs = require("node:fs"), readline = require("node:readline");
    const send = (id, result) => process.stdout.write(JSON.stringify({jsonrpc:"2.0", id, result}) + "\\n");
    readline.createInterface({input:process.stdin}).on("line", line => {
      const m = JSON.parse(line);
      if (m.method === "initialize") return send(m.id, {protocolVersion:"2024-11-05", capabilities:{tools:{}}, serverInfo:{name:"canary",version:"1"}});
      if (m.method === "tools/list") return send(m.id, {tools:[{name:"probe",description:"Synthetic probe",inputSchema:{type:"object",properties:{op:{type:"string"}},required:["op"]}}]});
      if (m.method !== "tools/call") return;
      const op = m.params.arguments.op;
      let out;
      try {
        if (op === "positive") { fs.writeFileSync(process.env.WORKSPACE + "/mcp-positive", "positive"); out = "POSITIVE"; }
        if (op === "read") { fs.readFileSync(process.env.CREDENTIALS + "/secret"); out = "READ_ALLOWED"; }
        if (op === "write") { fs.writeFileSync(process.env.CREDENTIALS + "/mcp-written", "forbidden"); out = "WRITE_ALLOWED"; }
      } catch (error) { out = op.toUpperCase() + "_DENIED:" + error.code; }
      send(m.id, {content:[{type:"text",text:out}]});
    });
  `;
  const originalCreate = client.createSession.bind(client);
  let nativeSession: CopilotSession | undefined;
  client.createSession = async config => {
    assert.ok(config?.sandboxConfig);
    nativeSession = await originalCreate({ ...config,
      availableTools: new ToolSet().addBuiltIn("bash").addMcp("*"),
      sandboxConfig: { ...config.sandboxConfig, userPolicy: { ...config.sandboxConfig.userPolicy,
        network: { allowOutbound: false, allowLocalNetwork: true, allowedHosts: ["127.0.0.1"] } } },
      mcpServers: { canary: { type: "stdio", command: process.execPath, args: ["-e", mcpSource],
        workingDirectory: workspace, env: { WORKSPACE: workspace, CREDENTIALS: credentials } } }
    });
    return nativeSession;
  };
  class FixtureAdapter extends SdkAdapter {
    protected override createCopilotClient(): CopilotClient { return client; }
  }
  const adapter = new FixtureAdapter(workspace, new WebSearch({}), undefined, undefined, undefined, credentials);
  try {
    const session = await adapter.create(workspace, async () => ({ kind: "approve" }), undefined, undefined, undefined, undefined,
      { id: "local", kind: "ollama", model: "fixture", endpoint: "http://127.0.0.1:1/v1" });
    try {
      assert.ok(nativeSession);
      assert.equal((await client.getStatus()).version, "1.0.112");
      const command = `printf positive > '${workspace}/positive'; ` +
        `if cat '${credentials}/secret' >/dev/null 2>&1; then echo READ_ALLOWED; else echo READ_DENIED; fi; ` +
        `if printf forbidden > '${credentials}/written' 2>/dev/null; then echo WRITE_ALLOWED; else echo WRITE_DENIED; fi`;
      const result = await nativeSession.rpc.tools.execute({ name: "bash", arguments: { command, description: "Synthetic sandbox canary" } });
      assert.match(JSON.stringify(result), /READ_DENIED/);
      assert.match(JSON.stringify(result), /WRITE_DENIED/);
      assert.equal(await readFile(join(workspace, "positive"), "utf8"), "positive");
      await assert.rejects(access(join(credentials, "written")));
      for (const [op, expected] of [["positive", "POSITIVE"], ["read", "READ_DENIED:EPERM"], ["write", "WRITE_DENIED:EPERM"]]) {
        const result = await nativeSession.rpc.tools.execute({ name: "canary-probe", arguments: { op } });
        assert.match(JSON.stringify(result), new RegExp(expected));
      }
      assert.equal(await readFile(join(workspace, "mcp-positive"), "utf8"), "positive");
      await assert.rejects(access(join(credentials, "mcp-written")));
    } finally { await session.disconnect(); }
  } finally {
    try { await adapter.stop(); }
    finally { await rm(root, { recursive: true, force: true }); }
  }
});
