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
      const context = await browser.newContext({ viewport: { width, height: width === 320 ? 420 : 900 }, hasTouch: width === 320 });
      const page = await context.newPage();
      const requests: string[] = [];
      const errors: string[] = [];
      let entryAttempts = 0;
      let releaseOld!: () => void;
      const oldModel = new Promise<void>(resolve => { releaseOld = resolve; });
      let oldRequested!: () => void;
      const oldStarted = new Promise<void>(resolve => { oldRequested = resolve; });
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
        let n = 0; if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-" + String(++n).padStart(12, "0");`);
      await context.route("http://office.test/**", async route => {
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
        await page.getByRole("img", { name: "HappyMachines" }).waitFor();
        assert.equal(await page.locator(".provider-entry-choice small").count(), 0);
        if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-initial.png`) });
        assert.ok(requests.every(path => path === "/api/connections"),
          `Only local connection metadata may load before provider selection: ${requests.join(", ")}`);
        assert.equal(await page.locator("canvas").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const copilot = page.getByRole("radio", { name: "GitHub Copilot" });
        await copilot.focus();
        await page.keyboard.press("Space");
        await page.getByRole("region", { name: "GitHub Copilot account sign-in" }).waitFor();
        await page.getByText(/GitHub Copilot sign-in is not configured for this server/).waitFor();
        await page.getByText(/Office entry is unavailable until Copilot token isolation is verified/).waitFor();
        assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).getAttribute("aria-describedby"), "copilot-setup-reason");
        assert.equal(await page.getByRole("button", { name: "Enter office" }).getAttribute("aria-describedby"), "copilot-entry-reason");
        await page.getByText("Why is office entry unavailable?").click();
        await page.getByText(/Copilot account runtime is disabled pending token-isolation verification/).waitFor();
        if (width === 1280) {
          await page.setViewportSize({ width, height: 600 });
          await page.getByText("Server owner setup", { exact: true }).click();
          await page.evaluate(() => window.scrollTo(0, 0));
          const intro = page.locator(".provider-entry-intro");
          const before = await intro.boundingBox();
          await page.mouse.wheel(0, 500);
          await page.waitForFunction(() => window.scrollY > 50);
          const after = await intro.boundingBox();
          assert.ok(before && after && after.y >= 23 && after.y < before.y, "desktop intro should remain sticky while the document scrolls");
          assert.equal(await intro.evaluate(element => getComputedStyle(element).position), "sticky");
          await page.setViewportSize({ width, height: 400 });
          assert.equal(await intro.evaluate(element => getComputedStyle(element).position), "static");
          await page.setViewportSize({ width, height: 900 });
        }
        if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-copilot.png`) });
        await page.getByRole("radio", { name: "Claude Agent" }).check();
        await page.getByText(/may require Anthropic approval/).waitFor();
        assert.equal(await page.getByRole("button", { name: "Continue with Claude Agent" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "Continue with Claude Agent" }).getAttribute("aria-describedby"), "claude-entry-reason");
        await page.getByRole("radio", { name: "ChatGPT" }).check();
        await page.getByText(/access and refresh tokens are stored unencrypted in a local plaintext file/i).waitFor();
        await page.getByText(/other processes running as your user, administrators, and backups/i).waitFor();
        const consent = page.getByRole("checkbox", { name: /plaintext storage for this ChatGPT/ });
        const connect = page.getByRole("button", { name: "Continue with ChatGPT" });
        assert.equal(await connect.isDisabled(), true);
        await consent.check();
        assert.equal(await connect.isEnabled(), true);
        await consent.focus();
        await page.keyboard.press("Tab");
        assert.equal(await connect.evaluate(element => element === document.activeElement), true);
        await consent.uncheck();
        await page.waitForFunction(() => {
          const button = Array.from(document.querySelectorAll("button")).find(item => item.textContent === "Continue with ChatGPT");
          return button?.disabled === true;
        });
        if (process.env.HM_ENTRY_SCREENSHOTS) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-chatgpt.png`) });
          await consent.scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-consent.png`) });
        }
        if (width === 320) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.mouse.wheel(0, 600);
          await page.waitForFunction(() => window.scrollY > 0);
          await page.evaluate(() => window.scrollTo(0, 0));
          const cdp = await context.newCDPSession(page);
          await cdp.send("Input.synthesizeScrollGesture", { x: 160, y: 300, yDistance: -450, gestureSourceType: "touch" });
          await page.waitForFunction(() => window.scrollY > 0);
          await cdp.detach();
          await page.getByLabel("Account", { exact: true }).focus();
          assert.ok(await page.evaluate(() => window.scrollY > 0), "keyboard focus must scroll the page to the entry action");
          const account = await page.getByLabel("Account", { exact: true }).boundingBox();
          assert.ok(account && account.y >= 0 && account.y + account.height <= 420, "focused account control must be visible");
        }
        await page.getByRole("button", { name: "Load connected accounts" }).click();
        await page.getByLabel("Account", { exact: true }).selectOption("a");
        await oldStarted;
        await page.getByLabel("Account", { exact: true }).selectOption("b");
        await page.getByRole("option", { name: "Model b" }).waitFor({ state: "attached" });
        releaseOld();
        await page.getByLabel("Model", { exact: true }).selectOption("model-b");
        if (process.env.HM_ENTRY_SCREENSHOTS) {
          await page.getByRole("button", { name: "Enter office" }).scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-bottom.png`) });
        }
        if (width === 1280) {
          await page.evaluate(() => { document.body.style.zoom = "2"; });
          await page.getByRole("button", { name: "Enter office" }).focus();
          const box = await page.getByRole("button", { name: "Enter office" }).boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= 900, "zoomed entry action must be visible");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
          await page.evaluate(() => { document.body.style.zoom = ""; });
        }
        await page.getByRole("button", { name: "Enter office" }).click();
        await page.getByRole("alert").getByText("Account changed. Review it and retry.").waitFor();
        assert.equal(await page.getByRole("option", { name: "Model a" }).count(), 0);
        assert.ok(requests.includes(JSON.stringify({ provider: "chatgpt", accountId: "b", model: "model-b" })));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        await page.getByRole("button", { name: "Enter office" }).click();
        await page.getByRole("heading", { name: "Choose how your office works" }).waitFor({ state: "hidden" });
        assert.equal(entryAttempts, 2);
        const unavailable = await context.newPage();
        await unavailable.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
          Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Synthetic storage failure"); } });`);
        await unavailable.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        await unavailable.getByRole("radio", { name: "ChatGPT" }).waitFor();
        assert.equal(await unavailable.locator(".provider-entry-choice small").count(), 0);
        await unavailable.getByRole("alert").getByText(/ChatGPT sign-in is unavailable: Synthetic storage failure/).waitFor();
        await unavailable.getByRole("radio", { name: "ChatGPT" }).check();
        await unavailable.getByRole("checkbox", { name: /plaintext storage for this ChatGPT/ }).check();
        assert.equal(await unavailable.getByRole("button", { name: "Continue with ChatGPT" }).isDisabled(), true);
        await unavailable.close();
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
