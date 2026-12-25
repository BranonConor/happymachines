import { ChatGPTSignIn, ConnectionStore } from "./connections.js";
import { CopilotSignIn } from "./copilot-auth.js";

export const CONNECTION_STORAGE_POLICY = Object.freeze({ policy: "automatic-local-v1" as const });

export async function connectionAction(path: string, body: Record<string, unknown>, store: ConnectionStore,
  signIn: ChatGPTSignIn, copilotSignIn: CopilotSignIn, origin: string): Promise<unknown> {
  if (path === "/api/connections/chatgpt/start") {
    if (body.connectionId !== undefined && typeof body.connectionId !== "string") throw new Error("Invalid ChatGPT account selection.");
    if (typeof body.browserId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(body.browserId)) throw new Error("Invalid sign-in client.");
    if (body.supersedes !== undefined && (typeof body.supersedes !== "string" || !/^[a-f0-9-]{36}$/.test(body.supersedes))) throw new Error("Invalid sign-in attempt.");
    return signIn.startTracked(`${origin}/auth/openai/callback`, body.browserId, body.connectionId as string | undefined,
      undefined, body.supersedes as string | undefined);
  }
  if (path === "/api/connections/chatgpt/cancel") {
    if (typeof body.browserId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(body.browserId) ||
      typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/.test(body.attemptId)) throw new Error("Invalid sign-in attempt.");
    return signIn.cancel(body.browserId, body.attemptId);
  }
  if (path === "/api/connections/copilot/start") {
    if (typeof body.browserId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(body.browserId)) throw new Error("Invalid sign-in client.");
    if (typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/i.test(body.attemptId)) {
      throw new Error("Invalid sign-in attempt.");
    }
    return copilotSignIn.start(body.browserId, undefined, body.attemptId);
  }
  if (path === "/api/connections/copilot/poll" || path === "/api/connections/copilot/cancel") {
    if (typeof body.browserId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(body.browserId) ||
      typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/.test(body.attemptId)) throw new Error("Invalid sign-in attempt.");
    return path.endsWith("/poll")
      ? copilotSignIn.poll(body.browserId, body.attemptId)
      : copilotSignIn.cancel(body.browserId, body.attemptId);
  }
  if (path === "/api/connections/storage-consent") {
    if (typeof body.id !== "string" || (body.provider !== "chatgpt" && body.provider !== "claude" && body.provider !== "copilot")) throw new Error("Choose an account.");
    await store.allowStorage(body.id, body.provider, body.storageConsent);
    return { connections: store.list() };
  }
  if (path === "/api/connections/claude/connect") {
    throw new Error("Claude subscription sign-in is unavailable. Connect an Anthropic API key instead.");
  }
  throw new Error("Unknown connection action.");
}
