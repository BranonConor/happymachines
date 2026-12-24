import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopilotClient, ToolSet } from "@github/copilot-sdk";
import { copilotRuntimeEnvironment } from "../../server/copilot-auth.ts";

if (process.platform !== "darwin" || process.env.HM_ISOLATED_BYOM_CANARY !== "1") {
  throw new Error("Run only through npm run test:byom-canary (isolated macOS launcher).");
}

const root = await realpath(await mkdtemp(join(tmpdir(), "hm-byom-canary-")));
const workspace = join(root, "workspace"), home = join(root, "home");
const key = `synthetic-byom-${randomBytes(24).toString("hex")}`;
const digest = createHash("sha256").update(key).digest("hex");
const positiveControl = process.env.HM_BYOM_POSITIVE_CONTROL === "1";
let requests = 0, authenticated = true;
let client, session;
const mock = createServer(async (request, response) => {
  for await (const _chunk of request) { /* Consume only the synthetic request. */ }
  requests++;
  authenticated &&= request.method === "POST" && request.url === "/v1/messages" && request.headers["x-api-key"] === key;
  response.writeHead(200, { "content-type": "text/event-stream" });
  const event = (name, data) => response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  event("message_start", { type: "message_start", message: { id: "fixture", type: "message",
    role: "assistant", content: [], model: "fixture", stop_reason: null, stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 0 } } });
  event("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
  event("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "fixture" } });
  event("content_block_stop", { type: "content_block_stop", index: 0 });
  event("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null },
    usage: { output_tokens: 1 } });
  event("message_stop", { type: "message_stop" });
  response.end();
});

try {
  await Promise.all([mkdir(workspace), mkdir(home)]);
  await new Promise((resolve, reject) => { mock.once("error", reject); mock.listen(0, "127.0.0.1", resolve); });
  const address = mock.address();
  assert.ok(address && typeof address !== "string");
  process.env.HM_BYOM_PARENT_SECRET = key;
  const env = copilotRuntimeEnvironment(home, { ...process.env, LANG: "C", TMPDIR: root });
  env.COPILOT_TELEMETRY_DISABLED = "1";
  assert.equal(env.HM_BYOM_PARENT_SECRET, undefined);
  if (positiveControl) env.HM_BYOM_CONTROL = key;
  client = new CopilotClient({ workingDirectory: workspace, baseDirectory: join(home, "copilot"),
    useLoggedInUser: false, mode: "empty", logLevel: "none", env });
  await client.start();
  assert.equal((await client.getStatus()).version, "1.0.112");
  const checkEnvironment = `const c=require("node:crypto");const hit=Object.values(process.env).some(v=>c.createHash("sha256").update(v).digest("hex")==="${digest}");`;
  const mcpSource = `
    const readline=require("node:readline");
    const send=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",id,result})+"\\n");
    readline.createInterface({input:process.stdin}).on("line",line=>{
      const m=JSON.parse(line);
      if(m.method==="initialize") return send(m.id,{protocolVersion:"2024-11-05",capabilities:{tools:{}},serverInfo:{name:"canary",version:"1"}});
      if(m.method==="tools/list") return send(m.id,{tools:[{name:"probe",description:"Synthetic environment probe",inputSchema:{type:"object",properties:{}}}]});
      if(m.method==="tools/call"){${checkEnvironment}send(m.id,{content:[{type:"text",text:hit?"SECRET_PRESENT":"SECRET_ABSENT"}]});}
    });
  `;
  session = await client.createSession({
    model: "fixture", provider: { type: "anthropic", baseUrl: `http://127.0.0.1:${address.port}`, apiKey: key },
    workingDirectory: workspace, availableTools: new ToolSet().addBuiltIn("bash").addMcp("*"),
    mcpServers: { canary: { type: "stdio", command: process.execPath, args: ["-e", mcpSource], workingDirectory: workspace } },
    onPermissionRequest: async () => ({ kind: "approve-once" })
  });
  const completed = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Synthetic model turn timed out.")), 20_000);
    session.on(event => {
      if (event.type === "session.error") { clearTimeout(timer); reject(new Error("Synthetic model turn failed.")); }
      if (event.type === "session.idle") { clearTimeout(timer); resolve(); }
    });
  });
  await session.send({ prompt: "Fixture only" });
  await completed;
  assert.ok(requests > 0 && authenticated, "The loopback fixture must receive the synthetic API key.");
  const command = `${JSON.stringify(process.execPath)} -e '${checkEnvironment}console.log(hit?"SECRET_PRESENT":"SECRET_ABSENT")'`;
  const shell = await session.rpc.tools.execute({ name: "bash", arguments: { command, description: "Synthetic environment canary" } });
  const mcp = await session.rpc.tools.execute({ name: "canary-probe", arguments: {} });
  for (const result of [shell, mcp]) {
    assert.match(JSON.stringify(result), positiveControl ? /SECRET_PRESENT/ : /SECRET_ABSENT/);
    assert.doesNotMatch(JSON.stringify(result), positiveControl ? /SECRET_ABSENT/ : /SECRET_PRESENT/);
  }
  console.log(positiveControl
    ? "Positive control: shell and MCP detected the deliberately inherited synthetic key."
    : "Synthetic key reached loopback fixture; shell and MCP process environments did not contain its exact value.");
} finally {
  delete process.env.HM_BYOM_PARENT_SECRET;
  try { if (session) await session.disconnect(); }
  finally {
    try { if (client) await client.stop(); }
    finally {
      await new Promise(resolve => mock.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  }
}
