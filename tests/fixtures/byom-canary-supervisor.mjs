import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { withDeadline } from "./byom-canary-deadline.mjs";

if (process.platform !== "darwin" || process.env.HM_BYOM_SUPERVISOR !== "1") {
  throw new Error("Run only through npm run test:byom-canary.");
}

const key = `synthetic-byom-${randomBytes(24).toString("hex")}`;
let requests = 0, authenticated = true, deniedRequests = 0;
const mock = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200).end("fixture");
    return;
  }
  for await (const _chunk of request) { /* Synthetic fixture only. */ }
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
const denied = createServer((_request, response) => { deniedRequests++; response.end("unexpected"); });
const listen = server => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => { server.off("error", reject); resolve(server.address().port); });
});
const close = server => new Promise((resolve, reject) => {
  if (!server.listening) return resolve();
  server.closeAllConnections();
  server.close(error => error ? reject(error) : resolve());
});
async function runWorker(port, deniedPort, positiveControl) {
  const profile = `(version 1) (allow default) (deny network-outbound) (allow network-outbound (remote ip "localhost:${port}"))`;
  const child = spawn("/usr/bin/sandbox-exec", ["-p", profile, process.execPath, "--import", "tsx",
    "tests/fixtures/byom-credential-canary.mjs"], {
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, HM_ISOLATED_BYOM_CANARY: "1", HM_BYOM_PORT: String(port),
      HM_BYOM_DENIED_PORT: String(deniedPort), HM_BYOM_SYNTHETIC_KEY: key,
      HM_BYOM_POSITIVE_CONTROL: positiveControl ? "1" : "0" }
  });
  const forward = signal => child.kill(signal);
  const onTerm = () => forward("SIGTERM");
  const onInt = () => forward("SIGINT");
  const onHup = () => forward("SIGHUP");
  process.once("SIGTERM", onTerm);
  process.once("SIGINT", onInt);
  process.once("SIGHUP", onHup);
  try { await new Promise((resolve, reject) => {
    let timedOut = false;
    let killer, lastResort;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      killer = setTimeout(() => {
        child.kill("SIGKILL");
        lastResort = setTimeout(() => {
          child.unref();
          reject(new Error("BYOM worker did not report exit after SIGKILL; inspect its processes and temporary files."));
        }, 5_000);
      }, 15_000);
    }, 75_000);
    child.once("error", error => { clearTimeout(timer); clearTimeout(killer); clearTimeout(lastResort); reject(error); });
    child.once("exit", (code, signal) => {
      clearTimeout(timer); clearTimeout(killer); clearTimeout(lastResort);
      if (timedOut) reject(new Error("BYOM canary worker exceeded its deadline; verify no descendants remain before removing its temporary files."));
      else if (code !== 0) reject(new Error(`BYOM canary worker failed (${signal ?? code}).`));
      else resolve();
    });
  }); } finally {
    process.off("SIGTERM", onTerm);
    process.off("SIGINT", onInt);
    process.off("SIGHUP", onHup);
  }
}

try {
  const port = await withDeadline(listen(mock), "Fixture listener", 3_000);
  const deniedPort = await withDeadline(listen(denied), "Denied-port listener", 3_000);
  for (const positiveControl of [true, false]) {
    const before = requests;
    await runWorker(port, deniedPort, positiveControl);
    assert.ok(requests > before && authenticated, "Each fake turn must reach only the intended fixture with its synthetic key.");
    assert.equal(deniedRequests, 0, "The unrelated owned loopback listener must not receive a request.");
  }
} finally {
  await withDeadline(Promise.all([close(mock), close(denied)]), "Fixture listener cleanup", 3_000);
}
