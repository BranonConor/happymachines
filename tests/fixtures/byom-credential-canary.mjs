import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { get } from "node:http";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CopilotClient, ToolSet } from "@github/copilot-sdk";
import { copilotRuntimeEnvironment } from "../../server/copilot-auth.ts";
import { withDeadline } from "./byom-canary-deadline.mjs";

if (process.platform !== "darwin" || process.env.HM_ISOLATED_BYOM_CANARY !== "1") {
  throw new Error("Run only through npm run test:byom-canary (isolated macOS launcher).");
}

const key = process.env.HM_BYOM_SYNTHETIC_KEY;
const port = Number(process.env.HM_BYOM_PORT), deniedPort = Number(process.env.HM_BYOM_DENIED_PORT);
if (!/^synthetic-byom-[a-f0-9]{48}$/.test(key ?? "") ||
    !Number.isInteger(port) || port < 1 || port > 65535 ||
    !Number.isInteger(deniedPort) || deniedPort < 1 || deniedPort > 65535 || port === deniedPort) {
  throw new Error("Invalid synthetic canary configuration.");
}
const root = await realpath(await mkdtemp(join(tmpdir(), "hm-byom-canary-")));
const workspace = join(root, "workspace"), home = join(root, "home");
const digest = createHash("sha256").update(key).digest("hex");
const positiveControl = process.env.HM_BYOM_POSITIVE_CONTROL === "1";
let client, session;
let safeToRemove = true;
const interrupted = new Promise((_, reject) => {
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
    process.once(signal, () => reject(new Error(`BYOM canary interrupted (${signal}).`)));
  }
});
const deadline = (promise, label, ms = 10_000, allowInterrupt = true) =>
  withDeadline(promise, label, ms, allowInterrupt ? interrupted : undefined);

try {
  await deadline(Promise.all([mkdir(workspace), mkdir(home)]), "Fixture setup");
  await deadline(new Promise((resolve, reject) => {
    const request = get(`http://127.0.0.1:${port}/health`, response => {
      response.resume();
      response.on("end", () => response.statusCode === 200 ? resolve() : reject(new Error("Fixture health check failed.")));
    });
    request.on("error", reject);
    request.setTimeout(2_000, () => request.destroy(new Error("Fixture health check timed out.")));
  }), "Allowed-port probe");
  await deadline(new Promise((resolve, reject) => {
    const request = get(`http://127.0.0.1:${deniedPort}/`, () => reject(new Error("Sandbox allowed an unrelated loopback port.")));
    request.on("error", error => error.code === "EPERM" || error.code === "EACCES" ? resolve() : reject(error));
    request.setTimeout(2_000, () => request.destroy(new Error("Denied-port probe timed out.")));
  }), "Denied-port probe");
  console.log("Exact-port network controls passed against two owned loopback listeners.");
  process.env.HM_BYOM_PARENT_SECRET = key;
  const env = copilotRuntimeEnvironment(home, { ...process.env, LANG: "C", TMPDIR: root });
  env.COPILOT_TELEMETRY_DISABLED = "1";
  assert.equal(env.HM_BYOM_PARENT_SECRET, undefined);
  if (positiveControl) env.HM_BYOM_CONTROL = key;
  client = new CopilotClient({ workingDirectory: workspace, baseDirectory: join(home, "copilot"),
    useLoggedInUser: false, mode: "empty", logLevel: "none", env });
  await deadline(client.start(), "SDK startup");
  assert.equal((await deadline(client.getStatus(), "Runtime version check")).version, "1.0.112");
  const checkEnvironment = `const c=require("node:crypto");const hit=Object.values(process.env).some(v=>c.createHash("sha256").update(v).digest("hex")==="${digest}");`;
  const mcpSource = `
    const readline=require("node:readline"),fs=require("node:fs");
    fs.appendFileSync(${JSON.stringify(join(workspace, "mcp-progress"))},"started\\n");
    const send=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",id,result})+"\\n");
    readline.createInterface({input:process.stdin}).on("line",line=>{
      const m=JSON.parse(line);
      fs.appendFileSync(${JSON.stringify(join(workspace, "mcp-progress"))},String(m.method)+"\\n");
      if(m.method==="initialize") return send(m.id,{protocolVersion:"2024-11-05",capabilities:{tools:{}},serverInfo:{name:"canary",version:"1"}});
      if(m.method==="tools/list") return send(m.id,{tools:[{name:"probe",description:"Synthetic environment probe",inputSchema:{type:"object",properties:{}}}]});
      if(m.method==="tools/call"){${checkEnvironment}send(m.id,{content:[{type:"text",text:hit?"SECRET_PRESENT":"SECRET_ABSENT"}]});}
      else if (m.id !== undefined) process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:m.id,error:{code:-32601,message:"Method not found"}})+"\\n");
    });
  `;
  try { session = await deadline(client.createSession({
    model: "fixture", provider: { type: "anthropic", baseUrl: `http://127.0.0.1:${port}`, apiKey: key },
    workingDirectory: workspace, availableTools: new ToolSet().addBuiltIn("bash").addMcp("*"),
    mcpServers: { canary: { type: "stdio", command: process.execPath, args: ["-e", mcpSource], workingDirectory: workspace } },
    onPermissionRequest: async () => ({ kind: "approve-once" })
  }), "Session creation with MCP under exact-port sandbox"); }
  catch (error) {
    try { console.error(`Synthetic MCP progress: ${JSON.stringify(await readFile(join(workspace, "mcp-progress"), "utf8"))}`); }
    catch (readError) { if (readError.code === "ENOENT") console.error("Synthetic MCP process did not record startup.");
      else throw readError; }
    throw error;
  }
  const completed = new Promise((resolve, reject) => {
    session.on(event => {
      if (event.type === "session.error") reject(new Error("Synthetic model turn failed."));
      if (event.type === "session.idle") resolve();
    });
  });
  await deadline(Promise.all([session.send({ prompt: "Fixture only" }), completed]), "Synthetic model turn", 20_000);
  const command = `${JSON.stringify(process.execPath)} -e '${checkEnvironment}console.log(hit?"SECRET_PRESENT":"SECRET_ABSENT")'`;
  const shell = await deadline(session.rpc.tools.execute({ name: "bash", arguments: { command, description: "Synthetic environment canary" } }), "Bash probe");
  const mcp = await deadline(session.rpc.tools.execute({ name: "canary-probe", arguments: {} }), "MCP probe");
  for (const result of [shell, mcp]) {
    assert.match(JSON.stringify(result), positiveControl ? /SECRET_PRESENT/ : /SECRET_ABSENT/);
    assert.doesNotMatch(JSON.stringify(result), positiveControl ? /SECRET_ABSENT/ : /SECRET_PRESENT/);
  }
  console.log(positiveControl
    ? "Positive control: shell and MCP detected the deliberately inherited synthetic key."
    : "Synthetic key reached loopback fixture; shell and MCP process environments did not contain its exact value.");
} finally {
  delete process.env.HM_BYOM_PARENT_SECRET;
  try { if (session) await deadline(session.disconnect(), "Session disconnect", 3_000, false); }
  finally {
    try {
      if (client) {
        try {
          const errors = await deadline(client.stop(), "SDK shutdown", 3_000, false);
          if (errors.length) throw new Error("SDK shutdown reported errors.");
        } catch {
          try { await deadline(client.forceStop(), "SDK forced shutdown", 3_000, false); }
          catch (error) { safeToRemove = false; throw error; }
        }
      }
    }
    finally {
      if (safeToRemove) await deadline(rm(root, { recursive: true, force: true }), "Fixture cleanup", 3_000, false);
      else console.error(`Cleanup unconfirmed; inspect synthetic fixture directory ${root} after stopping its processes.`);
    }
  }
}
