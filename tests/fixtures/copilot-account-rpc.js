// Offline JSON-RPC runtime fixture for the pinned SDK contract test.
let buffer = Buffer.alloc(0);
const pending = new Map();
let nextId = 1000;

function send(message) {
  const body = Buffer.from(JSON.stringify(message));
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
}
function reply(id, result) { send({ jsonrpc: "2.0", id, result }); }

function handle(message) {
  if (!message.method) {
    const callback = pending.get(message.id);
    if (callback) { pending.delete(message.id); callback(message); }
    return;
  }
  const { id, method, params = {} } = message;
  if (method === "connect") return reply(id, { protocolVersion: 3 });
  if (method === "models.list") return reply(id, { models: [{ id: `model-${params.gitHubToken}`, name: "Fixture model" }] });
  if (method === "session.create" || method === "session.resume") {
    const requestId = nextId++;
    pending.set(requestId, response => {
      if (response.result?.accessToken !== `fixture-${params.model}`) {
        return send({ jsonrpc: "2.0", id, error: { code: -32000, message: "Incorrect account token" } });
      }
      reply(id, { sessionId: params.sessionId });
    });
    return send({ jsonrpc: "2.0", id: requestId, method: "gitHubToken.getToken", params: {
      registrationId: params.gitHubTokenProviderRegistrationId, sessionId: params.sessionId,
      host: "github.com", reason: "initial"
    } });
  }
  if (method === "session.detach" || method === "session.options.update") return reply(id, { success: true });
  return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unhandled method ${method}` } });
}

process.stdin.on("data", chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const end = buffer.indexOf("\r\n\r\n");
    if (end < 0) break;
    const match = /Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, end).toString());
    if (!match) throw new Error("Missing content length");
    const length = Number(match[1]);
    if (buffer.length < end + 4 + length) break;
    const body = buffer.subarray(end + 4, end + 4 + length);
    buffer = buffer.subarray(end + 4 + length);
    handle(JSON.parse(body.toString()));
  }
});
