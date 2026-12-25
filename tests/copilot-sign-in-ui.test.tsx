import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("Copilot entry keeps the selector clean and uses a copyable cancellable device modal before automatic entry", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async t => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-copilot-entry-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    t.diagnostic("Fixture build ready");
    for (const width of [320]) {
      const context = await browser.newContext({ viewport: { width, height: 700 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      let starts = 0;
      let cancellations = 0;
      let approved = false;
      let durability = false;
      let statusFailed = false;
      const entries: unknown[] = [];
      const errors: string[] = [];
      let releasePoll!: () => void;
      let pollStarted!: () => void;
      const pollGate = new Promise<void>(resolve => { releasePoll = resolve; });
      const firstPoll = new Promise<void>(resolve => { pollStarted = resolve; });
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        window.fixtureCopyFails = true;
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async value => {
          if (window.fixtureCopyFails) throw new Error("Fixture clipboard denied");
          window.fixtureCopied = value;
        } } });`);
      await context.route("http://office.test/**", async route => {
        const url = new URL(route.request().url()), path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
          error: null, agents: [], providerEntry: "signed-out", providerEntryGeneration: 2,
          defaultModelProfileId: "saved",
          modelProfiles: [{ id: "saved", kind: "openai", engine: "github-copilot", connectionId: "account", model: "model-b" }] } });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
        if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (path === "/api/connections/copilot/status") return statusFailed
          ? route.fulfill({ status: 503, json: { error: "Synthetic GitHub status unavailable." } })
          : route.fulfill({ json: { configured: true } });
        if (path === "/api/connections") return route.fulfill({ json: [
          { id: "account", provider: "copilot", label: "Fixture GitHub", connectedAt: 1 },
          { id: "other", provider: "chatgpt", label: "Unrelated account", connectedAt: 1, planUsage: true },
        ] });
        if (path === "/api/connections/copilot/start") {
          starts++;
          return route.fulfill({ json: { attemptId: route.request().postDataJSON().attemptId, userCode: "TEST-1234",
            verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 60_000, intervalSeconds: .01 } });
        }
        if (path === "/api/connections/copilot/poll") {
          if (starts === 1) {
            pollStarted(); await pollGate;
            return route.fulfill({ json: { status: "completed", connectionId: "account" } });
          }
          return route.fulfill({ json: approved ? { status: "completed", connectionId: "account",
            ...(durability ? { error: "Directory sync failed; durability is unconfirmed." } : {}) } : { status: "pending", retryAfterMs: 1000 } });
        }
        if (path === "/api/connections/copilot/cancel") {
          cancellations++;
          return route.fulfill({ json: { status: "cancelled" } });
        }
        if (path === "/api/connections/copilot/models") {
          assert.equal(url.searchParams.get("id"), "account");
          return route.fulfill({ json: [{ id: "model-a", name: "A" }, { id: "model-b", name: "B" }] });
        }
        if (path === "/api/provider-entry") {
          entries.push(route.request().postDataJSON());
          return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null,
            agents: [], providerEntry: "complete", modelProfiles: [] } });
        }
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
      });
      try {
        await page.goto("http://office.test/");
        const provider = page.getByRole("button", { name: "Sign in with GitHub Copilot" });
        await provider.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
        const modal = page.getByRole("dialog", { name: "Sign in to GitHub" });
        await modal.waitFor();
        await firstPoll;
        t.diagnostic("Device modal and pending poll ready");
        assert.equal(starts, 1);
        assert.equal(await page.locator(".provider-entry-workspace > :not(header):not(.provider-entry-providers):not(.copilot-device-signin)").count(), 0);
        assert.equal(await page.locator(".provider-entry-form, details, select, .provider-entry-banner").count(), 0);
        assert.equal(await modal.getByRole("link", { name: "Open GitHub", exact: true }).getAttribute("href"), "https://github.com/login/device");
        const copy = modal.getByRole("button", { name: "Copy code" });
        await page.waitForFunction(() => document.activeElement?.textContent === "Copy code");
        await copy.click();
        await modal.getByRole("alert").getByText(/Select the code/).waitFor();
        assert.equal(await modal.getByLabel("GitHub one-time code").evaluate(element => getComputedStyle(element).userSelect), "all");
        await page.evaluate(() => { (window as Window & { fixtureCopyFails: boolean }).fixtureCopyFails = false; });
        await copy.click();
        await modal.getByRole("button", { name: "Copied", exact: true }).waitFor();
        assert.equal(await page.evaluate(() => (window as Window & { fixtureCopied: string }).fixtureCopied), "TEST-1234");
        assert.equal(await modal.getByRole("alert").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `copilot-modal-${width}.png`) });
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "hidden" });
        assert.equal(cancellations, 1);
        t.diagnostic("Copy and Escape cancellation verified");
        releasePoll();
        await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[aria-label="Sign in with GitHub Copilot"]')?.disabled);
        assert.deepEqual(entries, [], "late completed poll cannot enter after cancellation");
        await page.getByRole("button", { name: "Continue with GitHub" }).click();
        await modal.waitFor();
        approved = true; durability = true;
        await modal.waitFor({ state: "hidden" });
        await page.locator(".provider-entry-banner").getByText(/durability is unconfirmed/).waitFor();
        t.diagnostic("Unconfirmed completion correctly refused entry");
        assert.deepEqual(entries, [], "unconfirmed authorization must not enter");
        await page.getByRole("button", { name: "Back to providers" }).click();
        approved = false; durability = false; statusFailed = true;
        await provider.click();
        await page.locator(".provider-entry-banner").getByText("Synthetic GitHub status unavailable.").waitFor();
        assert.equal(await page.locator(".provider-entry-form, details, select, [role=status]").count(), 0);
        statusFailed = false;
        await page.getByRole("button", { name: "Retry GitHub sign-in check" }).click();
        await modal.waitFor();
        approved = true;
        await page.locator(".provider-entry").waitFor({ state: "detached" });
        t.diagnostic("Clean completion entered the app");
        assert.deepEqual(entries, [{ provider: "copilot", accountId: "account", model: "model-b", generation: 2 }]);
        assert.equal(await page.getByRole("dialog").count(), 0);
        assert.deepEqual(errors, []);
      } finally { releasePoll(); await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
