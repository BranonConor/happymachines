import type { ChatGPTSignIn, ConnectionStore } from "./connections.js";
import type { CopilotSignIn } from "./copilot-auth.js";
import { CLAUDE_NATIVE_CONNECTION_ID, type ClaudeCodeIdentity } from "./claude-identity.js";
import { RETIRED_CHATGPT_PLAN_MODELS, validateProfile, type ModelProfile } from "./providers.js";
import type { RoomController } from "./room.js";

const allowedEntryPosts = new Set(["/api/provider-entry", "/api/connections/chatgpt/start",
  "/api/connections/chatgpt/cancel", "/api/connections/copilot/start", "/api/connections/copilot/poll",
  "/api/connections/copilot/cancel", "/api/connections/claude/connect", "/api/connections/storage-consent",
  "/api/connections/disconnect"]);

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

export async function selectCopilotProviderEntry(room: Pick<RoomController, "assertProviderEntryRequired" | "completeProviderEntryProfile">,
  signIn: Pick<CopilotSignIn, "selectModel">, listModels: (profile: ModelProfile) => Promise<{ id: string; name: string }[]>,
  body: Record<string, unknown>): Promise<void> {
  room.assertProviderEntryRequired();
  if (body.provider !== "copilot" || typeof body.accountId !== "string" || typeof body.model !== "string" ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(body.accountId) || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(body.model)) {
    throw new Error("Choose a supported provider, connected account and model.");
  }
  const profile = validateProfile({ id: "copilot-account", kind: "copilot", engine: "github-copilot",
    connectionId: body.accountId, model: body.model });
  await signIn.selectModel(body.accountId, body.model, () => listModels(profile),
    () => room.completeProviderEntryProfile(profile));
}

export async function selectClaudeProviderEntry(
  room: Pick<RoomController, "assertProviderEntryRequired" | "completeProviderEntryProfile">,
  store: Pick<ConnectionStore, "serialize" | "isClaudeNativeEnabled" | "isDisconnecting">,
  identity: Pick<ClaudeCodeIdentity, "models">, body: Record<string, unknown>): Promise<void> {
  room.assertProviderEntryRequired();
  if (body.provider !== "claude" || body.accountId !== CLAUDE_NATIVE_CONNECTION_ID || body.model !== "default") {
    throw new Error("Choose the native Claude Code identity and its default model.");
  }
  const profile: ModelProfile = { id: CLAUDE_NATIVE_CONNECTION_ID, kind: "anthropic",
    engine: "claude-code", connectionId: CLAUDE_NATIVE_CONNECTION_ID, model: "default" };
  await store.serialize(async () => {
    if (store.isDisconnecting(CLAUDE_NATIVE_CONNECTION_ID)) {
      throw new Error("The native Claude Code identity is being disconnected.");
    }
    if (!store.isClaudeNativeEnabled()) throw new Error("Connect the native Claude Code identity before entering the office.");
    const models = await identity.models();
    if (!models.some(model => model.id === profile.model)) throw new Error("Claude Code's default model is unavailable.");
    room.assertProviderEntryRequired();
    await room.completeProviderEntryProfile(profile);
  });
}

export async function saveModelProfile(room: Pick<RoomController, "addModelProfile">,
  store: Pick<ConnectionStore, "getCopilot" | "isDisconnecting" | "serialize">,
  signin: Pick<ChatGPTSignIn, "selectModel">, input: unknown, copilotSignIn?: Pick<CopilotSignIn, "selectModel">,
  copilotModels?: (profile: ModelProfile) => Promise<{ id: string; name: string }[]>,
  claudeModels?: (profile: ModelProfile) => Promise<{ id: string; name: string }[]>): Promise<void> {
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
    if (connectionId !== CLAUDE_NATIVE_CONNECTION_ID || !claudeModels) {
      throw new Error("Claude Code profiles must use the single native CLI identity.");
    }
    await store.serialize(async () => {
      if (store.isDisconnecting(connectionId)) throw new Error("The native Claude Code identity is being disconnected.");
      const models = await claudeModels(profile);
      if (!models.some(model => model.id === profile.model)) throw new Error("Claude Code's default model is unavailable.");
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
