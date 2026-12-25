import type { ChatGPTSignIn, ConnectionStore } from "./connections.js";
import type { CopilotSignIn } from "./copilot-auth.js";
import { RETIRED_CHATGPT_PLAN_MODELS, validateProfile, type ModelProfile } from "./providers.js";
import type { RoomController } from "./room.js";

const allowedEntryPosts = new Set(["/api/provider-entry", "/api/sign-out", "/api/connections/chatgpt/start", "/api/connections/chatgpt/poll",
  "/api/connections/chatgpt/cancel", "/api/connections/copilot/start", "/api/connections/copilot/poll",
  "/api/connections/copilot/cancel", "/api/connections/storage-consent", "/api/connections/disconnect"]);

export function blocksProviderEntryRequest(locked: boolean, method: string | undefined, path: string): boolean {
  return locked && (method === "POST" && !allowedEntryPosts.has(path) || path === "/api/copilot-models");
}

export async function selectProviderEntry(room: Pick<RoomController, "assertProviderEntryRequired" | "completeProviderEntry">,
  signin: Pick<ChatGPTSignIn, "selectEntry">,
  body: Record<string, unknown>): Promise<void> {
  const generation = body.generation ?? 0;
  if (typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 0) throw new Error("Invalid office sign-in generation.");
  room.assertProviderEntryRequired(generation);
  if (body.provider !== "chatgpt" || typeof body.accountId !== "string" || typeof body.model !== "string" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(body.accountId) || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(body.model)) {
    throw new Error("Choose a supported provider, connected account and model.");
  }
  const { accountId, model } = body;
  await signin.selectEntry(accountId, model, () => {
    room.assertProviderEntryRequired(generation);
    return room.completeProviderEntry(accountId, model);
  });
}

export async function selectCopilotProviderEntry(room: Pick<RoomController, "assertProviderEntryRequired" | "completeProviderEntryProfile">,
  signIn: Pick<CopilotSignIn, "selectModel">, listModels: (profile: ModelProfile) => Promise<{ id: string; name: string }[]>,
  body: Record<string, unknown>): Promise<void> {
  const generation = body.generation ?? 0;
  if (typeof generation !== "number" || !Number.isSafeInteger(generation) || generation < 0) throw new Error("Invalid office sign-in generation.");
  room.assertProviderEntryRequired(generation);
  if (body.provider !== "copilot" || typeof body.accountId !== "string" || typeof body.model !== "string" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(body.accountId) || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(body.model)) {
    throw new Error("Choose a supported provider, connected account and model.");
  }
  const profile = validateProfile({ id: "copilot-account", kind: "copilot", engine: "github-copilot",
    connectionId: body.accountId, model: body.model });
  await signIn.selectModel(body.accountId, body.model, () => listModels(profile),
    () => {
      room.assertProviderEntryRequired(generation);
      return room.completeProviderEntryProfile(profile);
    });
}

export async function saveModelProfile(room: Pick<RoomController, "addModelProfile">,
  store: Pick<ConnectionStore, "getClaude" | "getCopilot" | "isDisconnecting" | "serialize">,
  signin: Pick<ChatGPTSignIn, "selectModel">, input: unknown, copilotSignIn?: Pick<CopilotSignIn, "selectModel">,
  copilotModels?: (profile: ModelProfile) => Promise<{ id: string; name: string }[]>): Promise<void> {
  const profile = validateProfile(input);
  if (profile.engine === "chatgpt-plan") {
    if (RETIRED_CHATGPT_PLAN_MODELS.has(profile.model)) throw new Error("This model is no longer available.");
    const connectionId = profile.connectionId;
    if (!connectionId) throw new Error("Subscription-backed profiles must name a connected local account.");
    await signin.selectModel(connectionId, profile.model, () => room.addModelProfile(profile));
    return;
  }
  if (profile.engine === "claude-code") {
    const { connectionId } = profile;
    if (!connectionId) throw new Error("Subscription-backed profiles must name a connected local account.");
    await store.serialize(async () => {
      if (store.isDisconnecting(connectionId) || !store.getClaude(connectionId)) {
        throw new Error("Selected Claude Code account is disconnected.");
      }
      await room.addModelProfile(profile);
    });
    return;
  }
  if (profile.engine === "github-copilot") {
    const connectionId = profile.connectionId;
    if (!connectionId || !copilotSignIn || !copilotModels) throw new Error("Connect a GitHub Copilot account before saving this profile.");
    await copilotSignIn.selectModel(connectionId, profile.model,
      async () => copilotModels(profile), async () => room.addModelProfile(profile));
    return;
  }
  await room.addModelProfile(profile);
}
