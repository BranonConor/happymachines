import type { ChatGPTSignIn } from "./connections.js";
import type { RoomController } from "./room.js";

const allowedEntryPosts = new Set(["/api/provider-entry", "/api/connections/chatgpt/start",
  "/api/connections/chatgpt/cancel", "/api/connections/storage-consent", "/api/connections/disconnect"]);

export function blocksProviderEntryRequest(locked: boolean, method: string | undefined, path: string): boolean {
  return locked && (method === "POST" && !allowedEntryPosts.has(path) || path === "/api/copilot-models");
}

export async function selectProviderEntry(room: Pick<RoomController, "assertProviderEntryRequired" | "completeProviderEntry">,
  signin: Pick<ChatGPTSignIn, "selectEntry">,
  body: Record<string, unknown>): Promise<void> {
  room.assertProviderEntryRequired();
  if (body.provider !== "chatgpt" || typeof body.accountId !== "string" || typeof body.model !== "string" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(body.accountId) || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(body.model)) {
    throw new Error("Choose a supported provider, connected account and model.");
  }
  const { accountId, model } = body;
  await signin.selectEntry(accountId, model, () => room.completeProviderEntry(accountId, model));
}
