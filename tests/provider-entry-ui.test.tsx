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
  const browser = await chromium.launch({ executablePath: chrome, headless: true   });

  test("a deferred Claude connection cannot enter after Back or a provider switch", {
    skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
  }, async () => {
    const output = await mkdtemp(join(tmpdir(), "happymachines-claude-entry-race-"));
    const browser = await chromium.launch({ executablePath: chrome, headless: true });
    let releaseConnect!: () => void;
    let startedConnect!: () => void;
    const heldConnect = new Promise<void>(resolve => { releaseConnect = resolve; });
    const connectStarted = new Promise<void>(resolve => { startedConnect = resolve; });
    let entryRequests = 0;
    let statusCalls = 0;
    try {
      await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
      const context = await browser.newContext({ viewport: { width: 900, height: 800 } });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
        window.open = () => null;
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";`);
      await context.route("http://office.test/**", async route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture",
          connected: false, error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
        if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (path === "/api/connections") return route.fulfill({ json: [] });
        if (path === "/api/connections/copilot/status") return route.fulfill({ json: { configured: false } });
        if (path === "/api/connections/claude/status") {
          statusCalls++;
          return route.fulfill({ json: { available: true, authenticated: statusCalls > 1, connected: statusCalls > 1 } });
        }
        if (path === "/api/connections/claude/connect") {
          startedConnect();
          await heldConnect;
          return route.fulfill({ json: { state: "waiting", message: "Synthetic terminal sign-in completed." } });
        }
        if (path === "/api/provider-entry") {
          entryRequests++;
          return route.fulfill({ status: 500, json: { error: "Unexpected provider entry" } });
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
        await page.getByRole("button", { name: "Sign in with Claude Code" }).click();
        await connectStarted;
        await page.getByRole("button", { name: "Back to providers" }).click();
        await page.getByRole("button", { name: "Sign in with ChatGPT" }).click();
        releaseConnect();
        await page.waitForTimeout(500);
        assert.equal(entryRequests, 0);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    } finally {
      releaseConnect();
      await browser.close();
      await rm(output, { recursive: true, force: true });
    }
  });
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
      await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} }; window.open = () => null;
        let n = 0; if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-" + String(++n).padStart(12, "0");`);
      await context.route("http://office.test/**", async route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
          error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
        if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (path === "/api/connections") {
          requests.push(path);
          return route.fulfill({ json: ["a", "b"].map(id => ({ id, provider: "chatgpt", label: `Account ${id}`,
            connectedAt: 1, planUsage: true, storageConsentRequired: false })) });
        }
        if (path === "/api/connections/copilot/status") {
          requests.push(path);
          return route.fulfill({ json: { configured: false } });
        }
        if (path === "/api/connections/claude/status") {
          requests.push(path);
          return route.fulfill({ json: { available: true, authenticated: false, connected: false } });
        }
        if (path === "/api/connections/claude/connect") {
          requests.push("claude-connect");
          return route.fulfill({ json: { state: "manual",
            message: "Open your own terminal and run `claude auth login`, then refresh status." } });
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
        await page.getByRole("heading", { name: "Choose your machines." }).waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator(".provider-entry-intro h1").evaluate(element => getComputedStyle(element).fontFamily.startsWith('"Martian Mono"')), true);
        await page.emulateMedia({ reducedMotion: "reduce" });
        assert.equal(await page.locator(".provider-entry-face-star").evaluate(element => getComputedStyle(element).animationName), "none");
        await page.emulateMedia({ reducedMotion: "no-preference" });
        if (width === 1280) {
          await page.evaluate(() => { document.documentElement.dataset.officeTheme = "dark"; });
          if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, "entry-1280-dark.png") });
          await page.evaluate(() => { document.documentElement.dataset.officeTheme = "light"; });
        }
        assert.equal(await page.locator(".provider-entry-choice small").count(), 0);
        if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-initial.png`) });
        assert.ok(requests.every(path => path === "/api/connections" || path === "/api/connections/copilot/status"),
          `Only local connection metadata may load before provider selection: ${requests.join(", ")}`);
        assert.equal(await page.locator("canvas").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).isEnabled(), true);
        assert.equal(await page.getByRole("button", { name: "Sign in with Claude Code" }).isEnabled(), true);
        assert.equal(await page.getByText("Set up GitHub sign-in", { exact: true }).count(), 0);
        assert.equal(await page.getByText(/HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID/).count(), 0);
        await page.getByRole("button", { name: "Sign in with Claude Code" }).click();
        await page.getByRole("heading", { name: "Connect Claude Code" }).waitFor();
        await page.getByText(/Open your own terminal and run `claude auth login`/).waitFor();
        assert.ok(requests.includes("claude-connect"), "the provider button itself starts the provider-owned auth handoff");
        await page.getByRole("button", { name: "Back to providers" }).click();
        const chatgpt = page.getByRole("button", { name: "Sign in with ChatGPT" });
        await chatgpt.focus();
        await page.keyboard.press("Enter");
        const connect = page.getByRole("button", { name: "Continue with ChatGPT" });
        await connect.waitFor({ state: "visible" });
        await page.waitForFunction(() => !Array.from(document.querySelectorAll("button")).find(item => item.textContent === "Continue with ChatGPT")?.disabled);
        assert.equal(await page.getByRole("checkbox").count(), 0);
        assert.equal(await page.getByText(/plaintext|unencrypted|storage consent/i).count(), 0);
        if (process.env.HM_ENTRY_SCREENSHOTS) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-chatgpt.png`) });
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
          await page.waitForTimeout(500);
          await page.getByRole("button", { name: "Back to providers" }).focus();
          await connect.focus();
          assert.ok(await page.evaluate(() => window.scrollY > 0), "keyboard focus must scroll the page to the entry action");
          const account = await connect.boundingBox();
          assert.ok(account && account.y >= 0 && account.y + account.height <= 420, "focused account control must be visible");
        }
        await page.getByText("Use a connected account").click();
        await page.getByLabel("Account", { exact: true }).selectOption("a");
        await page.getByRole("button", { name: "Use account" }).click();
        await oldStarted;
        await page.getByRole("button", { name: "Back to providers" }).click();
        await page.getByRole("button", { name: "Sign in with ChatGPT" }).click();
        await page.getByText("Use a connected account").click();
        await page.getByLabel("Account", { exact: true }).selectOption("b");
        await page.getByRole("button", { name: "Use account" }).click();
        await page.getByRole("alert").getByText("Account changed. Review it and retry.").waitFor();
        releaseOld();
        if (process.env.HM_ENTRY_SCREENSHOTS) {
          await page.getByRole("button", { name: "Retry", exact: true }).scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-bottom.png`) });
        }
        if (width === 1280) {
          await page.evaluate(() => { document.body.style.zoom = "2"; });
          await page.getByRole("button", { name: "Retry", exact: true }).focus();
          const box = await page.getByRole("button", { name: "Retry", exact: true }).boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= 900, "zoomed entry action must be visible");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
          await page.evaluate(() => { document.body.style.zoom = ""; });
        }
        assert.ok(requests.includes(JSON.stringify({ provider: "chatgpt", accountId: "b", model: "model-b" })));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        await page.getByRole("button", { name: "Retry", exact: true }).click();
        await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
        assert.equal(entryAttempts, 2);
        const unavailable = await context.newPage();
        await unavailable.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
          Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Synthetic storage failure"); } });`);
        await unavailable.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        await unavailable.getByRole("button", { name: "Sign in with ChatGPT" }).click();
        assert.equal(await unavailable.locator(".provider-entry-choice small").count(), 0);
        await unavailable.getByRole("alert").getByText(/ChatGPT sign-in is unavailable: Synthetic storage failure/).waitFor();
        assert.equal(await unavailable.getByRole("button", { name: "Continue with ChatGPT" }).isDisabled(), true);
        await unavailable.close();
        if (width === 1280) {
          for (const failure of ["missing", "malformed", "unknown", "failed"] as const) {
            const blocked = await context.newPage();
            let retry = false;
            const mutations: string[] = [];
            await blocked.route("http://office.test/api/**", async route => {
              const path = new URL(route.request().url()).pathname;
              if (route.request().method() !== "GET") mutations.push(path);
              if (path !== "/api/connections/storage-policy") return route.fallback();
              if (retry) return route.fulfill({ json: { policy: "automatic-local-v1" } });
              if (failure === "missing") return route.fulfill({ status: 404 });
              if (failure === "malformed") return route.fulfill({ contentType: "application/json", body: "{" });
              if (failure === "unknown") return route.fulfill({ json: { policy: "unknown" } });
              return route.abort("failed");
            });
            await blocked.goto("http://office.test/", { waitUntil: "domcontentloaded" });
            await blocked.getByRole("button", { name: "Sign in with ChatGPT" }).click();
            await blocked.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor();
            assert.equal(await blocked.getByRole("button", { name: "Continue with ChatGPT" }).isDisabled(), true);
            await blocked.getByText("Use a connected account").click();
            await blocked.getByLabel("Account", { exact: true }).selectOption("a");
            assert.equal(await blocked.getByRole("button", { name: "Use account" }).isDisabled(), true);
            assert.deepEqual(mutations, [], `${failure} policy must not allow credential or entry mutations`);
            retry = true;
            await blocked.getByRole("button", { name: "Retry", exact: true }).click();
            await blocked.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor({ state: "hidden" });
            await blocked.getByRole("button", { name: "Use account" }).waitFor({ state: "visible" });
            assert.equal(await blocked.getByRole("button", { name: "Use account" }).isEnabled(), true, `${failure} retry must enable account entry`);
            await blocked.close();
          }
        }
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

test("Claude entry refreshes native status and finishes after provider-owned sign-in", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-claude-entry-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const context = await browser.newContext();
    const page = await context.newPage();
    let statusCalls = 0;
    let connectCalls = 0;
    let entered = false;
    const entryRequests: unknown[] = [];
    await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
      if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";`);
    await context.route("http://office.test/**", async route => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/api/state") return route.fulfill({ json: { revision: entered ? 2 : 1, workspace: "/fixture",
        connected: false, error: null, agents: [], providerEntry: entered ? "complete" : "required",
        modelProfiles: entered ? [{ id: "claude-native", kind: "anthropic", engine: "claude-code",
          connectionId: "claude-native", model: "default" }] : [] } });
      if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
      if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
      if (path === "/api/connections") return route.fulfill({ json: [] });
      if (path === "/api/connections/copilot/status") return route.fulfill({ json: { configured: false } });
      if (path === "/api/connections/claude/status") {
        statusCalls++;
        const authenticated = statusCalls >= 3;
        return route.fulfill({ json: { available: true, authenticated,
          connected: authenticated && connectCalls >= 2 } });
      }
      if (path === "/api/connections/claude/connect") {
        connectCalls++;
        return route.fulfill({ json: connectCalls === 1
          ? { state: "waiting", message: "Claude Code opened its own Terminal sign-in." }
          : { state: "connected", message: "Using the Claude Code identity already signed in on this machine." } });
      }
      if (path === "/api/provider-entry") {
        const request = route.request().postDataJSON();
        entryRequests.push(request);
        entered = true;
        return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null,
          agents: [], providerEntry: "complete", defaultModelProfileId: "claude-native",
          modelProfiles: [{ id: "claude-native", kind: "anthropic", engine: "claude-code",
            connectionId: "claude-native", model: "default" }] } });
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
      await page.getByRole("button", { name: "Sign in with Claude Code" }).click();
      await page.getByRole("button", { name: "Refresh status" }).waitFor();
      await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden", timeout: 10_000 });
      assert.equal(connectCalls, 2, "native identity activation follows the provider-owned sign-in");
      assert.deepEqual(entryRequests, [{ provider: "claude", accountId: "claude-native", model: "default" }]);
      assert.equal(statusCalls >= 3, true);
    } finally { await context.close(); }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("verified ChatGPT completion resolves the account and catalog before entry", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-entry-journey-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const scenario of ["single", "multiple", "empty", "catalog-error", "ineligible", "cancel-reselect"] as const) {
      const context = await browser.newContext();
      const page = await context.newPage();
      let modelRequests = 0;
      let releaseCancellation!: () => void;
      const cancellationGate = new Promise<void>(resolve => { releaseCancellation = resolve; });
      const entries: unknown[] = [];
      await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        window.open = () => { window.fixtureOpenCount = (window.fixtureOpenCount || 0) + 1;
          const p = {closed: false, location: {href: ""}, close() {this.closed = true}}; window.fixturePopup = p; return p; };`);
      await context.route("http://office.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
          error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
        if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (path === "/api/connections") return route.fulfill({ json: [{ id: "verified", provider: "chatgpt", label: "Existing account",
          connectedAt: 1, planUsage: scenario !== "ineligible", storageConsentRequired: false }] });
        if (path === "/api/connections/chatgpt/start") {
          assert.equal("storageConsent" in route.request().postDataJSON(), false);
          return route.fulfill({ json: { attemptId: "attempt", authorizeUrl: "https://example.test/authorize" } });
        }
        if (path === "/api/connections/chatgpt/cancel") {
          if (scenario === "cancel-reselect") {
            await cancellationGate;
            return route.fulfill({ json: { status: "cancelled" } });
          }
          return route.fulfill({ json: { status: "completed", connectionId: "verified" } });
        }
        if (path === "/api/connections/chatgpt/models") {
          modelRequests++;
          if (scenario === "catalog-error" && modelRequests === 1) return route.fulfill({ status: 503, json: { error: "Synthetic catalog unavailable" } });
          const models = scenario === "empty" && modelRequests === 1 ? [] :
            scenario === "multiple" ? [{ id: "one", name: "One" }, { id: "two", name: "Two" }] : [{ id: "one", name: "One" }];
          return route.fulfill({ json: models });
        }
        if (path === "/api/provider-entry") {
          entries.push(route.request().postDataJSON());
          return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null, agents: [],
            providerEntry: "complete", modelProfiles: [] } });
        }
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml", ".ttf": "font/ttf" } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
      });
      try {
        await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        await page.getByRole("button", { name: "Sign in with ChatGPT" }).click();
        assert.equal(modelRequests, 0);
        assert.deepEqual(entries, []);
        if (scenario === "cancel-reselect") {
          await page.waitForFunction(() => !!(window as Window & { fixturePopup?: { location: { href: string } } }).fixturePopup?.location.href);
          await page.getByRole("button", { name: "Back to providers" }).click();
          const provider = page.getByRole("button", { name: "Sign in with ChatGPT" });
          assert.equal(await provider.isDisabled(), true);
          releaseCancellation();
          await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[aria-label="Sign in with ChatGPT"]')?.disabled);
          await provider.click();
          await page.waitForFunction(() => (window as Window & { fixtureOpenCount: number }).fixtureOpenCount === 2);
          continue;
        }
        await page.getByText("Use a connected account").click();
        await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll("button"));
          const start = buttons.find(button => button.textContent === "Continue with ChatGPT")!;
          const reconnect = buttons.find(button => button.textContent === "Reconnect account")!;
          start.click(); reconnect.click(); start.click();
        });
        await page.waitForFunction(() => !!(window as Window & { fixturePopup?: { location: { href: string } } }).fixturePopup?.location.href);
        assert.equal(await page.evaluate(() => (window as Window & { fixtureOpenCount: number }).fixtureOpenCount), 1);
        assert.equal(await page.evaluate(() => (window as Window & { fixturePopup: { closed: boolean } }).fixturePopup.closed), false);
        assert.equal(await page.getByRole("button", { name: "Continue with ChatGPT" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "Reconnect account" }).isDisabled(), true);
        await page.evaluate(() => { (window as Window & { fixturePopup: { closed: boolean } }).fixturePopup.closed = true; });
        if (scenario === "multiple") {
          await page.getByLabel("Model", { exact: true }).waitFor();
          assert.deepEqual(entries, []);
          await page.getByLabel("Model", { exact: true }).selectOption("two");
          await page.getByRole("button", { name: "Enter office" }).click();
        } else if (scenario === "empty") {
          await page.getByText(/No models are available/).waitFor();
          assert.deepEqual(entries, []);
          await page.getByRole("button", { name: "Retry", exact: true }).click();
        } else if (scenario === "catalog-error") {
          await page.getByText("Synthetic catalog unavailable").waitFor();
          assert.deepEqual(entries, []);
          await page.getByRole("button", { name: "Retry", exact: true }).click();
        } else if (scenario === "ineligible") {
          await page.getByText(/not eligible for plan usage/).waitFor();
          assert.equal(modelRequests, 0);
          assert.deepEqual(entries, []);
          continue;
        }
        await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
        assert.deepEqual(entries, [{ provider: "chatgpt", accountId: "verified", model: scenario === "multiple" ? "two" : "one" }]);
      } finally { releaseCancellation(); await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
