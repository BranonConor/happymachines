import { ChatGPTSignIn } from "../../server/connections.js";
import { openOwnedConnectionStore, openPrivateConnectionStore } from "../../server/connection-ownership.js";

const file = process.argv[2];
try {
  const mode = process.argv[3];
  const store = mode === "private" || mode === "migrate" || mode?.startsWith("fail-init-")
    ? await openPrivateConnectionStore(file, mode === "migrate", async phase => {
      if (mode === `fail-init-${phase}`) throw new Error(`injected ${phase} failure`);
    })
    : await openOwnedConnectionStore(file);
  if (process.argv[3] === "fail-after-open") throw new Error("injected startup failure");
  let delayed = false;
  const signin = new ChatGPTSignIn(store, "fixture", async () => {
    process.send?.({ event: "network" });
    if (delayed) await new Promise<void>(resolve => process.stdin.once("data", () => {
      process.stdin.destroy();
      resolve();
    }));
    return Response.json({ access_token: "rotated-access", refresh_token: "rotated-refresh" });
  });
  process.send?.({ event: "ready", hostId: store.hostId() });
  process.on("message", async message => {
    try {
      if (message === "refresh" || message === "refresh-delayed") {
        delayed = message === "refresh-delayed";
        await signin.accessToken("account");
        if (process.connected) process.send?.({ event: "refreshed", credential: store.get("account") });
      } else if (message === "disconnect") {
        await store.beginDisconnect("account");
        await store.remove("account");
        await store.endDisconnect("account");
        process.send?.({ event: "disconnected", registration: store.registration("account") });
      } else if (message === "stop") {
        process.disconnect();
      }
    } catch (error) {
      if (process.connected) process.send?.({ event: "error", message: String(error) });
      else { console.error(error); process.exitCode = 1; }
    }
  });
} catch (error) {
  process.send?.({ event: "failed", message: String(error) });
  process.exitCode = 1;
  process.disconnect();
}
