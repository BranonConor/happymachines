import React from "react";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ModelPicker, newProviderDraft, ProviderPicker } from "../agent-inc-live/src/provider-picker";

test("provider grid exposes eight choices with exactly one selected", () => {
  const html = renderToStaticMarkup(<ProviderPicker value="ollama" onChange={() => {}} />);
  assert.equal(html.match(/role="radio"/g)?.length, 8);
  assert.equal(html.match(/aria-checked="true"/g)?.length, 1);
  assert.match(html, /githubcopilot.svg/);
  assert.match(html, /Ollama/);
});

test("subscription drafts have the correct backing kind and no inherited endpoint", () => {
  const draft = newProviderDraft("chatgpt-plan", "home");
  assert.equal(draft.kind, "openai");
  assert.equal(draft.engine, "chatgpt-plan");
  assert.equal(draft.id, "home");
  assert.equal(draft.endpoint, "");
  assert.equal(draft.credentialEnv, "");
  assert.equal(newProviderDraft("claude-code").kind, "anthropic");
  assert.equal(newProviderDraft("anthropic").engine, "");
  assert.equal(newProviderDraft("ollama").endpoint, "http://127.0.0.1:11434/v1");
});

test("profile selection shows the runtime, profile name and model", () => {
  const html = renderToStaticMarkup(<ModelPicker label="Default for new agents" profiles={[
    { id: "studio", kind: "openai", model: "test-model", engine: "chatgpt-plan" }
  ]} value="studio" onChange={() => {}} retired={new Set()} />);
  assert.match(html, /aria-label="Default for new agents"/);
  assert.match(html, /ChatGPT · studio/);
  assert.match(html, /test-model/);
});
