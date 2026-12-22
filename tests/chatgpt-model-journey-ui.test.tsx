import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("ChatGPT profile selection recovers per account without stale models or credential details", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 240_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-model-journey-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const lateResult of ["success", "error"] as const) {
      for (const width of [320, 1280]) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
        const page = await context.newPage();
        const fixture = {
          revision: 1, workspace: "/synthetic/fixture", connected: true, error: null,
          agents: [], personas: [], assignments: [], progression: [], projects: [], meetings: [], worktrees: [],
          defaultModelProfileId: "copilot", modelProfiles: [{ id: "copilot", kind: "copilot", model: "auto" }],
        };
        const requests: string[] = [];
        const writes: { path: string; body: unknown }[] = [];
        const errors: string[] = [];
        let releaseA!: () => void;
        const pendingA = new Promise<void>(resolve => { releaseA = resolve; });
        let aRequests = 0;
        let bRequests = 0;
        page.on("pageerror", error => errors.push(error.message));
        await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
        await page.route("http://office.test/**", async route => {
          const url = new URL(route.request().url());
          const path = url.pathname;
          if (path === "/api/state") return route.fulfill({ json: fixture });
          if (path === "/api/connections") return route.fulfill({ json: [
            { id: "account-a", provider: "chatgpt", label: "Account A", connectedAt: 1 },
            { id: "account-b", provider: "chatgpt", label: "Account B", connectedAt: 1 },
          ] });
          if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
          if (path === "/api/connections/chatgpt/models") {
            const id = url.searchParams.get("id")!;
            requests.push(id);
            if (id === "account-a") {
              aRequests++;
              if (aRequests === 1) await pendingA;
              return lateResult === "success" || aRequests > 1
                ? route.fulfill({ json: [{ id: "model-a", name: "Model A" }] })
                : route.fulfill({ status: 401, json: { error: "synthetic-sensitive-error" } });
            }
            bRequests++;
            if (bRequests === 1) return route.fulfill({ status: 401, json: { error: "synthetic-sensitive-error" } });
            if (bRequests === 2) return route.fulfill({ json: [] });
            return route.fulfill({ json: [{ id: "model-b", name: "Model B" }] });
          }
          if (route.request().method() !== "GET") {
            writes.push({ path, body: route.request().postDataJSON() });
            return route.fulfill({ json: fixture });
          }
          if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Synthetic fixture" } });
          const file = join(output, path === "/" ? "index.html" : path);
          if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
          const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
          return route.fulfill({ contentType, body: await readFile(file) });
        });
        try {
          await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
          await page.getByRole("button", { name: "Open Overview" }).click();
          const panel = page.locator("#workspace-navigation");
          await panel.getByRole("button", { name: "Add a model profile" }).click();
          assert.match(await panel.innerText(), /Changing the default affects new agents only/);
          await panel.getByRole("radio", { name: /ChatGPT/ }).check();
          const account = panel.getByRole("combobox", { name: "Signed-in account" });
          const chooseAccount = async (label: string) => {
            await account.click();
            await page.getByRole("option", { name: label, exact: true }).click();
          };
          await chooseAccount("Account A");
          await panel.getByText("Loading models for the selected account…").waitFor();
          assert.equal(await panel.getByRole("button", { name: "Save profile" }).isDisabled(), true);
          await chooseAccount("Account B");
          await panel.getByText(/Could not load models for this account/).waitFor();
          assert.equal(await panel.getByRole("button", { name: "Save profile" }).isDisabled(), true);
          const lateResponse = page.waitForResponse(response => response.url().includes("id=account-a"));
          releaseA();
          await lateResponse;
          assert.equal(await panel.getByText("Model A", { exact: true }).count(), 0);
          assert.equal(await panel.getByText("synthetic-sensitive-error").count(), 0);
          assert.equal(await panel.getByText(/Could not load models for this account/).isVisible(), true);
          await panel.getByRole("button", { name: "Retry model list" }).click();
          await panel.getByText(/No available models were returned/).waitFor();
          assert.equal(await panel.getByRole("button", { name: "Save profile" }).isDisabled(), true);
          await panel.getByRole("button", { name: "Retry model list" }).click();
          const model = panel.getByRole("combobox", { name: "Model", exact: true });
          await model.waitFor();
          assert.equal(await panel.getByRole("button", { name: "Save profile" }).isDisabled(), true);
          await model.click();
          assert.equal(await page.getByRole("option", { name: "Model A", exact: true }).count(), 0);
          await page.getByRole("option", { name: "Model B", exact: true }).click();
          await panel.getByLabel("Profile ID").fill("synthetic_profile");
          const save = panel.getByRole("button", { name: "Save profile" });
          assert.equal(await save.isEnabled(), true);
          await chooseAccount("Account A");
          await model.waitFor();
          assert.equal(await save.isDisabled(), true, "Changing accounts clears the selected model");
          await model.click();
          await page.getByRole("option", { name: "Model A", exact: true }).click();
          assert.equal(await save.isEnabled(), true);
          await chooseAccount("Account B");
          await model.waitFor();
          assert.equal(await save.isDisabled(), true, "Returning to an account still requires a model choice");
          await model.click();
          await page.getByRole("option", { name: "Model B", exact: true }).click();
          assert.equal(await save.isEnabled(), true);
          assert.ok(await panel.locator(".overview-model-form").last().evaluate(element =>
            element.scrollWidth <= element.clientWidth), `Form fits at ${width}px`);
          await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/model-profile")), save.click()]);
          assert.deepEqual(requests, ["account-a", "account-b", "account-b", "account-b", "account-a", "account-b"]);
          assert.deepEqual(writes, [{ path: "/api/model-profile", body: {
            id: "synthetic_profile", kind: "openai", model: "model-b", engine: "chatgpt-plan", connectionId: "account-b",
          } }]);
          assert.deepEqual(errors, []);
        } finally {
          releaseA();
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
