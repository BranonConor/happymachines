import assert from "node:assert/strict";
import { test } from "node:test";
import { blocksProviderEntryRequest, selectProviderEntry } from "../server/provider-entry.js";
import type { Room } from "../server/types.js";

test("entry route blocks office mutations without blocking account setup", () => {
  for (const path of ["/api/create", "/api/retry", "/api/model-profile", "/api/model-default"]) {
    assert.equal(blocksProviderEntryRequest(true, "POST", path), true, path);
    assert.equal(blocksProviderEntryRequest(false, "POST", path), false, path);
  }
  for (const path of ["/api/provider-entry", "/api/connections/chatgpt/start",
    "/api/connections/chatgpt/cancel", "/api/connections/disconnect", "/api/connections/storage-consent"]) {
    assert.equal(blocksProviderEntryRequest(true, "POST", path), false, path);
  }
  assert.equal(blocksProviderEntryRequest(true, "GET", "/api/copilot-models"), true);
  assert.equal(blocksProviderEntryRequest(true, "GET", "/api/connections/chatgpt/models"), false);
});

test("entry route rejects unsupported and stale selections before account calls", async () => {
  const state: Room = { workspace: "/fixture", agents: [], connected: false, error: null, revision: 1, providerEntry: "required" };
  const commits: string[] = [];
  const room = {
    assertProviderEntryRequired() { if (state.providerEntry !== "required") throw new Error("Office entry is not required."); },
    async completeProviderEntry(account: string, model: string) { commits.push(`${account}:${model}`); },
  };
  const signin = { async selectEntry(_account: string, _model: string, commit: () => Promise<void>) { await commit(); } };
  for (const body of [{ provider: "copilot", accountId: "a", model: "m" },
    { provider: "chatgpt", accountId: "", model: "m" }, { provider: "chatgpt", accountId: "a", model: "" }]) {
    await assert.rejects(selectProviderEntry(room, signin, body), /Choose a supported/);
  }
  await selectProviderEntry(room, signin, { provider: "chatgpt", accountId: "a", model: "m" });
  assert.deepEqual(commits, ["a:m"]);
  state.providerEntry = "pending-entry-foundation";
  await assert.rejects(selectProviderEntry(room, signin, { provider: "chatgpt", accountId: "a", model: "m" }), /not required/);
  assert.deepEqual(commits, ["a:m"]);
});
