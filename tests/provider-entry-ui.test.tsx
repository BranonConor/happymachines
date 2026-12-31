import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const values = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    assert.equal(values?.length, 3, `Expected RGB color, got ${color}`);
    const linear = values!.map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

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
        assert.equal(await page.getByRole("button", { name: "Sign in with Claude Agent" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "Sign in with Claude Agent" }).getAttribute("aria-describedby"), "claude-entry-reason");
        assert.equal(await page.locator("#claude-entry-reason").textContent(), "Not available");
        assert.equal(await page.getByText("Set up GitHub sign-in", { exact: true }).count(), 0);
        assert.equal(await page.getByText(/HAPPYMACHINES_GITHUB_OAUTH_CLIENT_ID/).count(), 0);
        const chatgpt = page.getByRole("button", { name: "Sign in with ChatGPT" });
        for (const [control, state] of [
          [chatgpt, "normal"], [page.getByRole("button", { name: "Sign in with Claude Agent" }), "disabled"],
        ] as const) {
          const colors = await control.evaluate(element => {
            const style = getComputedStyle(element);
            return { text: style.color, secondary: getComputedStyle(element.querySelector("small")!).color,
              background: style.backgroundColor, border: style.borderColor,
              surround: getComputedStyle(element.parentElement!.parentElement!).backgroundColor };
          });
          assert.ok(contrast(colors.text, colors.background) >= 4.5, `${state} provider text`);
          assert.ok(contrast(colors.secondary, colors.background) >= 4.5, `${state} provider secondary text`);
          assert.ok(contrast(colors.border, colors.surround) >= 3, `${state} provider boundary`);
        }
        await chatgpt.hover();
        const hovered = await chatgpt.evaluate(element => {
          const style = getComputedStyle(element);
          return { text: style.color, secondary: getComputedStyle(element.querySelector("small")!).color,
            background: style.backgroundColor, border: style.borderColor,
            surround: getComputedStyle(element.parentElement!.parentElement!).backgroundColor };
        });
        assert.ok(contrast(hovered.text, hovered.background) >= 4.5, "hover provider text");
        assert.ok(contrast(hovered.secondary, hovered.background) >= 4.5, "hover provider secondary text");
        assert.ok(contrast(hovered.border, hovered.surround) >= 3, "hover provider boundary");
        await chatgpt.focus();
        const focused = await chatgpt.evaluate(element => {
          const style = getComputedStyle(element);
          return { text: style.color, background: style.backgroundColor, outline: style.outlineColor,
            outlineStyle: style.outlineStyle, surround: getComputedStyle(element.parentElement!.parentElement!).backgroundColor };
        });
        assert.ok(contrast(focused.text, focused.background) >= 4.5, "focused provider text");
        assert.notEqual(focused.outlineStyle, "none");
        assert.ok(contrast(focused.outline, focused.surround) >= 3, "provider focus outline");
        await page.keyboard.press("Enter");
        const connect = chatgpt;
        await connect.waitFor({ state: "visible" });
        await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[aria-label="Sign in with ChatGPT"]')?.disabled);
        assert.equal(await page.getByRole("heading", { name: "Connect ChatGPT" }).count(), 0);
        assert.equal(await page.getByRole("button", { name: "Continue with ChatGPT" }).count(), 0);
        await page.getByRole("alert").getByText("Allow pop-ups to connect a ChatGPT account.").waitFor();
        assert.equal(await page.locator(".provider-entry-workspace > :not(header):not(.provider-entry-providers)").count(), 0);
        assert.equal(await page.locator(".provider-entry-form, details, select").count(), 0);
        assert.equal(await page.locator(".provider-entry-banner [role=alert]").count(), 1);
        assert.equal(await page.getByRole("checkbox").count(), 0);
        assert.equal(await page.getByText(/plaintext|unencrypted|storage consent/i).count(), 0);
        if (process.env.HM_ENTRY_SCREENSHOTS) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `entry-${width}-chatgpt.png`) });
        }
        if (width === 320) {
          await page.evaluate(() => window.scrollTo(0, 0));
          const banner = await page.locator(".provider-entry-banner").boundingBox();
          assert.ok(banner && banner.y >= 0 && banner.y + banner.height <= 420, "error banner must stay visible at the bottom");
        }
        assert.equal(entryAttempts, 0);
        if (width === 1280) {
          await page.evaluate(() => { document.body.style.zoom = "2"; });
          await page.getByRole("button", { name: "Dismiss sign-in notice" }).focus();
          const box = await page.getByRole("button", { name: "Dismiss sign-in notice" }).boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= 900, "zoomed entry action must be visible");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
          await page.evaluate(() => { document.body.style.zoom = ""; });
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
        await page.getByRole("button", { name: "Dismiss sign-in notice" }).click();
        assert.equal(await page.locator(".provider-entry-banner").count(), 0);
        const unavailable = await context.newPage();
        await unavailable.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
          Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Synthetic storage failure"); } });`);
        await unavailable.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        await unavailable.getByRole("button", { name: "Sign in with ChatGPT" }).click();
        assert.equal(await unavailable.locator(".provider-entry-choice small").count(), 0);
        await unavailable.getByRole("alert").getByText(/ChatGPT sign-in is unavailable: Synthetic storage failure/).waitFor();
        assert.equal(await unavailable.getByRole("button", { name: "Continue with ChatGPT" }).count(), 0);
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
            assert.equal(await blocked.getByRole("button", { name: "Continue with ChatGPT" }).count(), 0);
            assert.equal(await blocked.locator("details, select").count(), 0);
            assert.deepEqual(mutations, [], `${failure} policy must not allow credential or entry mutations`);
            retry = true;
            await blocked.getByRole("button", { name: "Retry", exact: true }).click();
            await blocked.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor({ state: "hidden" });
            assert.equal(await blocked.getByRole("button", { name: "Sign in with ChatGPT" }).isEnabled(), true, `${failure} retry must enable sign-in`);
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
          assert.equal(await page.locator(".provider-entry-banner, .provider-entry-form, details, select, [role=status]").count(), 0);
          assert.equal(await page.getByRole("button", { name: "Cancel ChatGPT sign-in" }).count(), 0);
          await page.evaluate(() => { (window as Window & { fixturePopup: { closed: boolean } }).fixturePopup.closed = true; });
          const provider = page.getByRole("button", { name: "Sign in with ChatGPT" });
          assert.equal(await provider.isDisabled(), true);
          releaseCancellation();
          await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[aria-label="Sign in with ChatGPT"]')?.disabled);
          await provider.click();
          await page.waitForFunction(() => (window as Window & { fixtureOpenCount: number }).fixtureOpenCount === 2);
          continue;
        }
        await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll("button"));
          const start = buttons.find(button => button.getAttribute("aria-label") === "Sign in with ChatGPT")!;
          start.click(); start.click();
        });
        await page.waitForFunction(() => !!(window as Window & { fixturePopup?: { location: { href: string } } }).fixturePopup?.location.href);
        assert.equal(await page.evaluate(() => (window as Window & { fixtureOpenCount: number }).fixtureOpenCount), 1);
        assert.equal(await page.evaluate(() => (window as Window & { fixturePopup: { closed: boolean } }).fixturePopup.closed), false);
        assert.equal(await page.getByRole("button", { name: "Sign in with ChatGPT" }).isDisabled(), true);
        assert.equal(await page.locator(".provider-entry-banner, .provider-entry-form, details, select, [role=status]").count(), 0);
        await page.evaluate(() => { (window as Window & { fixturePopup: { closed: boolean } }).fixturePopup.closed = true; });
        if (scenario === "multiple") {
          assert.equal(await page.getByLabel("Model", { exact: true }).count(), 0);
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
        assert.deepEqual(entries, [{ provider: "chatgpt", accountId: "verified", model: "one" }]);
      } finally { releaseCancellation(); await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});

test("profile sign-out returns to login and the same click opens a native provider popup", {
        skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
      }, async () => {
        const output = await mkdtemp(join(tmpdir(), "happymachines-account-ui-"));
        const browser = await chromium.launch({ executablePath: chrome, headless: true });
        try {
          await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
          for (const width of [320, 1280]) {
            const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
            const page = await context.newPage();
            let state = { revision: 1, workspace: "/fixture", connected: false, error: null, agents: [],
              providerEntry: "complete", providerEntryGeneration: 0, defaultModelProfileId: "saved-chatgpt",
              modelProfiles: [{ id: "saved-chatgpt", kind: "openai", engine: "chatgpt-plan", connectionId: "account-a", model: "chosen" }] };
            let accounts = [{ id: "account-a", provider: "chatgpt", label: "Fixture ChatGPT", name: "Fixture User",
              connectedAt: 1, planUsage: true, storageConsentRequired: false },
              { id: "account-b", provider: "copilot", label: "Other GitHub", name: "Other User",
                connectedAt: 1, planUsage: true, storageConsentRequired: false }];
            const mutations: string[] = [];
            let authorized = false;
            let logoutAttempts = 0;
            let starts = 0;
            const errors: string[] = [];
            page.on("pageerror", error => errors.push(error.message));
            await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
              if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";`);
            await context.route("**/*", async route => {
              const url = new URL(route.request().url());
              const path = url.pathname;
              if (url.hostname === "provider.test") {
                authorized = true;
                return route.fulfill({ contentType: "text/html", body: "<title>Fixture provider</title><h1>Fixture authorization completed</h1>" });
              }
              if (url.hostname !== "office.test") return route.abort();
              if (route.request().method() === "POST") mutations.push(path);
              if (path === "/api/state") return route.fulfill({ json: state });
              if (path === "/api/connections") return route.fulfill({ json: accounts });
              if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
              if (path === "/api/connections/copilot/status") return route.fulfill({ json: { configured: false } });
              if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
              if (path === "/api/sign-out") {
                if (++logoutAttempts === 1) return route.fulfill({ status: 409, json: { error: "Stop active work before signing out." } });
                state = { ...state, revision: state.revision + 1, providerEntry: "signed-out",
                  providerEntryGeneration: state.providerEntryGeneration + 1 };
                return route.fulfill({ json: state });
              }
              if (path === "/api/connections/chatgpt/start") {
                starts++;
                assert.equal(route.request().postDataJSON().connectionId, "account-a", "saved account is reauthorized, not silently reused");
                authorized = false;
                return route.fulfill({ json: { attemptId: "12345678-1234-4234-8234-123456789012",
                  authorizeUrl: "http://provider.test/authorize" } });
              }
              if (path === "/api/connections/chatgpt/poll") return route.fulfill({ json: authorized
                ? { status: "completed", connectionId: "account-a" } : { status: "pending" } });
              if (path === "/api/connections/chatgpt/cancel") return route.fulfill({ json: authorized
                ? { status: "completed", connectionId: "account-a" } : { status: "cancelled" } });
              if (path === "/api/connections/chatgpt/models") return route.fulfill({ json: [{ id: "first", name: "First" }, { id: "chosen", name: "Chosen" }] });
              if (path === "/api/provider-entry") {
                assert.deepEqual(route.request().postDataJSON(), { provider: "chatgpt", accountId: "account-a", model: "chosen",
                  generation: state.providerEntryGeneration });
                state = { ...state, revision: state.revision + 1, providerEntry: "complete" };
                return route.fulfill({ json: state });
              }
              if (path === "/api/connections/disconnect") {
                assert.equal(route.request().postDataJSON().id, "account-b");
                accounts = accounts.filter(item => item.id !== "account-b");
                return route.fulfill({ json: { connections: accounts, remoteRevoked: false } });
              }
              if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
              const file = join(output, path === "/" ? "index.html" : path);
              if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
              return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
                ".svg": "image/svg+xml", ".ttf": "font/ttf" } as Record<string, string>)[extname(file)] ?? "application/octet-stream",
                body: await readFile(file) });
            });
            try {
              await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
              await page.getByRole("button", { name: "Open navigation", exact: true }).click();
              await page.getByRole("tab", { name: "Profile", exact: true }).click();
              const profile = page.getByRole("region", { name: "Profile and account" });
              await profile.waitFor({ state: "visible" });
              await profile.getByText("Fixture User", { exact: true }).waitFor();
              const signOut = profile.getByRole("button", { name: "Sign out of HappyMachines" });
              await signOut.focus();
              await page.keyboard.press("Enter");
              await page.getByRole("alert").getByText("Stop active work before signing out.").waitFor();
              assert.equal(await page.getByRole("heading", { name: "Choose your machines." }).count(), 0);
              if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `account-${width}.png`) });
              await signOut.click();
              await page.getByRole("heading", { name: "Choose your machines." }).waitFor();
              await page.getByText(/Signed out of HappyMachines/).waitFor();
              assert.deepEqual(mutations, ["/api/sign-out", "/api/sign-out"], "app sign-out does not remove or revoke accounts");
              assert.equal(accounts.length, 2);
              assert.equal(state.modelProfiles[0].model, "chosen");
              assert.equal(await page.getByRole("button", { name: "Continue with ChatGPT" }).count(), 0);
              const popupOpened = page.waitForEvent("popup");
              await page.getByRole("button", { name: "Sign in with ChatGPT" }).click();
              const popup = await popupOpened;
              await popup.waitForEvent("close");
              await page.getByRole("button", { name: "Open navigation", exact: true }).waitFor();
              assert.equal(starts, 1);
              assert.equal(await page.getByRole("heading", { name: "Connect ChatGPT" }).count(), 0);
              await page.getByRole("button", { name: "Open navigation", exact: true }).click();
              await page.getByRole("tab", { name: "Profile", exact: true }).click();
              await profile.getByRole("button", { name: "Disconnect Other GitHub" }).click();
              await page.getByRole("alert").getByText(/GitHub could not confirm token revocation/).waitFor();
              assert.equal(accounts[0].id, "account-a");
              assert.equal(await page.getByText(/OpenAI could not confirm/).count(), 0);
              await signOut.click();
              await page.getByRole("heading", { name: "Choose your machines." }).waitFor();
              await page.reload({ waitUntil: "domcontentloaded" });
              await page.getByRole("heading", { name: "Choose your machines." }).waitFor();
              assert.equal(starts, 1, "reloading signed-out state never initiates authorization");
              assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
              assert.deepEqual(errors, []);
              if (process.env.HM_ENTRY_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, `signed-out-${width}.png`) });
            } finally { await context.close(); }
          }
        } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
