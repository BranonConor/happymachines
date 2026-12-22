import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("fresh entry is keyboard accessible and does not request model catalogs before action", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-entry-ui-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const width of [320, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      const requests: string[] = [];
      const errors: string[] = [];
      let entryAttempts = 0;
      let releaseOld!: () => void;
      const oldModel = new Promise<void>(resolve => { releaseOld = resolve; });
      let oldRequested!: () => void;
      const oldStarted = new Promise<void>(resolve => { oldRequested = resolve; });
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript("window.EventSource = class { onmessage = null; addEventListener() {} close() {} };");
      await page.route("http://office.test/**", async route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
          error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
        if (path === "/api/connections") {
          requests.push(path);
          return route.fulfill({ json: ["a", "b"].map(id => ({ id, provider: "chatgpt", label: `Account ${id}`,
            connectedAt: 1, planUsage: true, storageConsentRequired: false })) });
        }
        if (path === "/api/connections/copilot/status") {
          requests.push(path);
          return route.fulfill({ json: { configured: false,
            accountRuntimeMessage: "Copilot account runtime is disabled pending token-isolation verification." } });
        }
        if (path === "/api/connections/chatgpt/models") {
          const id = url.searchParams.get("id");
          requests.push(`models:${id}`);
          if (id === "a") { oldRequested(); await oldModel; }
          return route.fulfill({ json: [{ id: `model-${id}`, name: `Model ${id}` }] });
        }
        if (path === "/api/provider-entry") {
          requests.push(JSON.stringify(route.request().postDataJSON()));
          entryAttempts++;
          if (entryAttempts === 1) return route.fulfill({ status: 409, json: { error: "Account changed. Review it and retry." } });
          return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null, agents: [],
            providerEntry: "complete", defaultModelProfileId: "chatgpt",
            modelProfiles: [{ id: "chatgpt", kind: "openai", engine: "chatgpt-plan", connectionId: "b", model: "model-b" }] } });
        }
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
        return route.fulfill({ contentType, body: await readFile(file) });
      });
      try {
        await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        await page.getByRole("heading", { name: "Choose how your office works" }).waitFor();
        assert.ok(requests.every(path => path === "/api/connections"),
          `Only local connection metadata may load before provider selection: ${requests.join(", ")}`);
        assert.equal(await page.locator("canvas").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const copilot = page.getByRole("radio", { name: "GitHub Copilot" });
        await copilot.focus();
        await page.keyboard.press("Space");
        await page.getByRole("region", { name: "GitHub Copilot account sign-in" }).waitFor();
        await page.getByText(/GitHub Copilot sign-in is not configured for this server/).waitFor();
        await page.getByText(/Copilot account runtime is disabled pending token-isolation verification/).waitFor();
        await page.getByRole("radio", { name: "Claude Code" }).check();
        await page.getByText(/may require Anthropic approval/).waitFor();
        await page.getByRole("radio", { name: "ChatGPT" }).check();
        await page.getByRole("button", { name: "Load connected accounts" }).click();
        await page.getByLabel("Account", { exact: true }).selectOption("a");
        await oldStarted;
        await page.getByLabel("Account", { exact: true }).selectOption("b");
        await page.getByRole("option", { name: "Model b" }).waitFor({ state: "attached" });
        releaseOld();
        await page.getByLabel("Model", { exact: true }).selectOption("model-b");
        await page.getByRole("button", { name: "Enter office" }).click();
        await page.getByRole("alert").getByText("Account changed. Review it and retry.").waitFor();
        assert.equal(await page.getByRole("option", { name: "Model a" }).count(), 0);
        assert.ok(requests.includes(JSON.stringify({ provider: "chatgpt", accountId: "b", model: "model-b" })));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        await page.getByRole("button", { name: "Enter office" }).click();
        await page.getByRole("heading", { name: "Choose how your office works" }).waitFor({ state: "hidden" });
        assert.equal(entryAttempts, 2);
      } finally {
        releaseOld();
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
