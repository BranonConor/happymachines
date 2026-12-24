import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("Claude API-key entry validates account and model before entering", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000
}, async t => {
  const output = await mkdtemp(join(tmpdir(), "hm-claude-entry-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const page = await browser.newPage();
    const key = `sk-ant-api-${"fixture".repeat(8)}`;
    let connected = false;
    const entries: unknown[] = [];
    await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };`);
    await page.route("http://office.test/**", async route => {
      const url = new URL(route.request().url()), path = url.pathname;
      if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
        error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
      if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
      if (path === "/api/connections") return route.fulfill({ json: connected ?
        [{ id: "fixture", provider: "claude", label: "Anthropic API key", connectedAt: 1, planUsage: false }] : [] });
      if (path === "/api/connections/claude/api-key") {
        assert.equal(route.request().postDataJSON().key, key);
        connected = true;
        return route.fulfill({ json: { id: "fixture", provider: "claude", label: "Anthropic API key", connectedAt: 1, planUsage: false } });
      }
      if (path === "/api/connections/claude/models") return route.fulfill({ json: [{ id: "model-a", name: "Model A" }, { id: "model-b", name: "Model B" }] });
      if (path === "/api/provider-entry") {
        entries.push(route.request().postDataJSON());
        return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null, agents: [], providerEntry: "complete", modelProfiles: [] } });
      }
      if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
      const file = join(output, path === "/" ? "index.html" : path);
      if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
      return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
    });

    await t.test("Claude failed new-key attempt cannot enter using a previously selected account", {
      skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000
    }, async () => {
      const output = await mkdtemp(join(tmpdir(), "hm-claude-intent-"));
      const browser = await chromium.launch({ executablePath: chrome, headless: true });
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      try {
        await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
        const page = await browser.newPage();
        const entries: unknown[] = [];
        await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };`);
        await page.route("http://office.test/**", async route => {
          const path = new URL(route.request().url()).pathname;
          if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
            error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
          if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
          if (path === "/api/connections") return route.fulfill({ json: [
            { id: "account-b", provider: "claude", label: "Account B", connectedAt: 1, planUsage: false }] });
          if (path === "/api/connections/claude/models") return route.fulfill({ json: [
            { id: "model-a", name: "Model A" }, { id: "model-b", name: "Model B" }] });
          if (path === "/api/connections/claude/api-key") {
            await gate;
            return route.fulfill({ status: 401, json: { error: "Synthetic key rejected" } });
          }
          if (path === "/api/provider-entry") {
            entries.push(route.request().postDataJSON());
            return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null,
              agents: [], providerEntry: "complete", modelProfiles: [] } });
          }
          if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture unavailable" } });
          const file = join(output, path === "/" ? "index.html" : path);
          if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
          return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
        });
        await page.goto("http://office.test/");
        await page.getByRole("button", { name: "Sign in with Claude Agent" }).click();
        await page.getByText("Use a connected API key").click();
        await page.getByLabel("Account", { exact: true }).selectOption("account-b");
        await page.getByRole("button", { name: "Use account" }).click();
        await page.getByLabel("Model", { exact: true }).selectOption("model-b");
        await page.getByLabel("Anthropic API key").fill(`sk-ant-api-${"fixture".repeat(8)}`);
        await page.getByRole("button", { name: "Connect API key" }).click();
        await page.getByText("Checking your API key with Anthropic…").waitFor();
        assert.equal(await page.getByRole("button", { name: "Enter office" }).count(), 0);
        release();
        await page.getByText("Synthetic key rejected").waitFor();
        assert.deepEqual(entries, []);
        await page.getByLabel("Account", { exact: true }).selectOption("account-b");
        await page.getByRole("button", { name: "Use account" }).click();
        await page.getByLabel("Model", { exact: true }).selectOption("model-b");
        await page.getByRole("button", { name: "Enter office" }).click();
        await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
        assert.deepEqual(entries, [{ provider: "claude", accountId: "account-b", model: "model-b" }]);
      } finally { release(); await browser.close(); await rm(output, { recursive: true, force: true }); }
    });
    await page.goto("http://office.test/");
    await page.getByRole("button", { name: "Sign in with Claude Agent" }).click();
    await page.getByLabel("Anthropic API key").fill(key);
    await page.getByRole("button", { name: "Connect API key" }).click();
    await page.getByLabel("Model", { exact: true }).selectOption("model-b");
    assert.equal(await page.getByLabel("Anthropic API key").inputValue(), "");
    await page.getByRole("button", { name: "Enter office" }).click();
    await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
    assert.deepEqual(entries, [{ provider: "claude", accountId: "fixture", model: "model-b" }]);
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
