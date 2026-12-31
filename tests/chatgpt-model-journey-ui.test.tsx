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
        let cancelRequests = 0;
        let serverForgotAttempt = false;
        let policyAvailable = false;
        const connectRequests: { path: string; body: unknown }[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.addInitScript(`if (!crypto.randomUUID) Object.defineProperty(crypto, "randomUUID", { value: () => "00000000-0000-4000-8000-000000000001" });
          window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
          window.open = () => { window.testOpenCount = (window.testOpenCount || 0) + 1;
            return (window.testAuthPopup = { closed: false, location: { href: "" }, close() { this.closed = true; } }); };`);
        await page.route("http://office.test/**", async route => {
          const url = new URL(route.request().url());
          const path = url.pathname;
          if (path === "/api/state") return route.fulfill({ json: fixture });
          if (path === "/api/connections/storage-policy") return policyAvailable
            ? route.fulfill({ json: { policy: "automatic-local-v1" } })
            : route.fulfill({ status: 404 });
          if (path === "/api/connections") return route.fulfill({ json: [
            { id: "account-a", provider: "chatgpt", label: "Account A", connectedAt: 1, planUsage: true, storageConsentRequired: false },
            { id: "account-b", provider: "chatgpt", label: "Account B", connectedAt: 1, planUsage: true, storageConsentRequired: false },
          ] });
          if (path === "/api/connections/chatgpt/start" || path === "/api/connections/claude/connect") {
            connectRequests.push({ path, body: route.request().postDataJSON() });
            return path.endsWith("/start")
              ? route.fulfill({ json: { attemptId: "fake-attempt", authorizeUrl: "http://synthetic.invalid/authorize" } })
              : route.fulfill({ json: { id: "fake-claude", provider: "claude", label: "Fake", connectedAt: 1,
                planUsage: true, storageConsentRequired: false } });
          }
          if (path === "/api/connections/chatgpt/cancel") {
            cancelRequests++;
            if (serverForgotAttempt) return route.fulfill({ json: { status: "unknown" } });
            return cancelRequests === 1 ? route.fulfill({ status: 503, json: { error: "Synthetic cancellation failure" } })
              : route.fulfill({ json: { status: "cancelled" } });
          }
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
            if (bRequests === 1) return route.fulfill({ status: 422, json: {
              error: "Plaintext credential storage consent is required. Review and allow storage for this account in Connected accounts."
            } });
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
          await page.getByRole("button", { name: "Open navigation" }).click();
          const panel = page.locator("#workspace-navigation");
          await panel.getByRole("tab", { name: "Profile", exact: true }).click();
          assert.doesNotMatch(await panel.innerText(), /unencrypted|plaintext|storage consent/i);
          const chatgptStart = panel.getByRole("button", { name: "Continue with ChatGPT" });
          await panel.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor();
          assert.equal(await chatgptStart.isDisabled(), true);
          await panel.getByLabel("Claude Code setup token").fill("fake-claude-token-with-thirty-characters");
          assert.equal(await panel.getByRole("button", { name: "Connect Claude Code" }).isDisabled(), true);
          for (const reconnect of await panel.getByRole("button", { name: "Reconnect", exact: true }).all()) {
            assert.equal(await reconnect.isDisabled(), true);
          }
          assert.equal(connectRequests.length, 0);
          policyAvailable = true;
          await panel.getByRole("button", { name: "Retry", exact: true }).click();
          await panel.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor({ state: "hidden" });
          await panel.evaluate(element => {
            const buttons = Array.from(element.querySelectorAll("button"));
            const start = buttons.find(button => button.textContent === "Continue with ChatGPT")!;
            const reconnect = buttons.find(button => button.textContent === "Reconnect")!;
            reconnect.click(); start.click(); reconnect.click();
          });
          await page.waitForFunction(() => !!(window as Window & { testAuthPopup?: { location: { href: string } } }).testAuthPopup?.location.href);
          assert.equal(await page.evaluate(() => (window as Window & { testOpenCount: number }).testOpenCount), 1);
          assert.equal(await page.evaluate(() => (window as Window & { testAuthPopup: { closed: boolean } }).testAuthPopup.closed), false);
          assert.equal(await chatgptStart.isDisabled(), true);
          for (const reconnect of await panel.getByRole("button", { name: "Reconnect", exact: true }).all()) {
            assert.equal(await reconnect.isDisabled(), true);
          }
          const cancel = panel.getByRole("button", { name: "Cancel sign-in" });
          await cancel.focus();
          await page.keyboard.press("Enter");
          await panel.getByText(/Could not confirm cancellation/).waitFor();
          assert.equal(await chatgptStart.isDisabled(), true);
          await panel.getByRole("button", { name: "Check cancellation" }).click();
          await panel.getByText("ChatGPT sign-in cancelled. Existing accounts were kept.").waitFor();
          await chatgptStart.click();
          await page.waitForFunction(() => !!(window as Window & { testAuthPopup?: { location: { href: string } } }).testAuthPopup?.location.href);
          await page.evaluate(() => { (window as Window & { testAuthPopup: { closed: boolean } }).testAuthPopup.closed = true; });
          await panel.getByText("ChatGPT sign-in cancelled. Existing accounts were kept.").waitFor();
          assert.equal(cancelRequests, 3);
          await page.evaluate(() => sessionStorage.setItem("happymachines.chatgpt.attempt", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"));
          serverForgotAttempt = true;
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.getByRole("button", { name: "Open navigation" }).click();
          await panel.getByRole("tab", { name: "Profile", exact: true }).click();
          await panel.getByText(/sign-in outcome is unknown because the server no longer has this attempt/i).waitFor();
          assert.equal(await panel.getByText("Account A", { exact: true }).count(), 2);
          assert.equal(await panel.getByText("Account B", { exact: true }).count(), 2);
          assert.equal(await chatgptStart.isDisabled(), true);
          const acknowledge = panel.getByRole("button", { name: "Acknowledge unknown outcome" });
          await acknowledge.focus();
          await page.keyboard.press("Enter");
          await panel.getByText(/previous sign-in outcome remains unknown/i).waitFor();
          assert.equal(await page.evaluate(() => sessionStorage.getItem("happymachines.chatgpt.attempt")), null);
          serverForgotAttempt = false;
          await chatgptStart.click();
          await panel.getByRole("button", { name: "Cancel sign-in" }).click();
          await panel.getByText("ChatGPT sign-in cancelled. Existing accounts were kept.").waitFor();
          assert.deepEqual(writes, [], "Startup, sign-in and recovery do not request default-model changes");
          const claudeToken = "fake-claude-token-with-thirty-characters";
          await panel.getByLabel("Claude Code setup token").fill(claudeToken);
          const claudeSave = panel.getByRole("button", { name: "Connect Claude Code" });
          await claudeSave.click();
          await panel.getByLabel("Claude Code setup token").waitFor();
          await page.waitForFunction(() => (document.querySelector('input[placeholder="Paste token from claude setup-token"]') as HTMLInputElement)?.value === "");
          assert.equal(connectRequests[0].path, "/api/connections/chatgpt/start");
          const startBody = connectRequests[0].body as { storageConsent?: boolean; browserId: string };
          assert.equal(startBody.storageConsent, undefined);
          assert.equal((connectRequests[0].body as { connectionId?: string }).connectionId, "account-a");
          assert.match(startBody.browserId, /^[a-f0-9-]{36}$/);
          assert.equal(connectRequests[1].path, "/api/connections/chatgpt/start");
          assert.equal(connectRequests[2].path, "/api/connections/chatgpt/start");
          assert.deepEqual(connectRequests[3], { path: "/api/connections/claude/connect",
            body: { token: claudeToken } });
          const overflow = await panel.locator('[role="tabpanel"]:visible .overview-model').first().evaluate(element =>
            [...element.querySelectorAll("*")].filter(child => child.getBoundingClientRect().right > element.getBoundingClientRect().right + 1)
              .map(child => `${child.tagName}.${child.className}: ${Math.round(child.getBoundingClientRect().right - element.getBoundingClientRect().right)}px`));
          assert.deepEqual(overflow, [], `Connected accounts fits at ${width}px`);
          await panel.getByRole("tab", { name: "Settings", exact: true }).click();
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
          assert.ok(await panel.locator('[role="tabpanel"]:visible .overview-model-form').last().evaluate(element =>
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
