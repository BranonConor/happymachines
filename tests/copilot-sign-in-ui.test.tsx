import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("Copilot sign-in polls repeated pending responses through slowdown and completion", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-copilot-ui-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const page = await browser.newPage();
    let polls = 0;
    let phase: "pending" | "cancel-race" | "unmount-race" = "pending";
    let releasePoll: (() => void) | undefined;
    let pollEntered: (() => void) | undefined;
    let cancelRequests = 0;
    let catalogRequests = 0;
    let statusFailure = false;
    let statusGate: Promise<void> | undefined;
    let statusRequested: (() => void) | undefined;
    let statusSequence: boolean[] = [];
    let startFailure = false;
    let legacyStartFailure = false;
    let legacyPollFailure = false;
    let legacyPollHttpFailure = false;
    let policyFailure = false;
    let startRequests = 0;
    let allStartRequests = 0;
    await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
      let n = 0; if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-" + String(++n).padStart(12, "0");`);
    await page.route("http://office.test/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
        error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
      if (path === "/api/connections") return route.fulfill({ json: [] });
      if (path === "/api/connections/storage-policy") return policyFailure
        ? route.fulfill({ status: 404 })
        : route.fulfill({ json: { policy: "automatic-local-v1" } });
      if (path === "/api/connections/copilot/status") {
        statusRequested?.();
        await statusGate;
        return statusFailure
          ? route.fulfill({ status: 503, json: { error: "Synthetic status failure." } })
          : route.fulfill({ json: { configured: statusSequence.shift() ?? true } });
      }
      if (path === "/api/connections/copilot/start") allStartRequests++;
      if (path === "/api/connections/copilot/start" && startFailure)
        return route.fulfill({ status: 503, json: { error: "Synthetic start failure." } });
      if (path === "/api/connections/copilot/start" && legacyStartFailure)
        return route.fulfill({ status: 422, json: { error: "Device flow is disabled for the configured GitHub OAuth App. Enable it in the app settings and try again." } });
      if (path === "/api/connections/copilot/start") {
        startRequests++;
        assert.equal("storageConsent" in route.request().postDataJSON(), false);
        return route.fulfill({ json: {
        attemptId: route.request().postDataJSON().attemptId ?? "12345678-1234-1234-1234-123456789012",
        userCode: "TEST-1234", verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 60_000, intervalSeconds: 0.01
        } });
      }
      if (path === "/api/connections/copilot/poll") {
        if (legacyPollHttpFailure) return route.fulfill({ status: 503, json: {
          error: "OAuth App is missing the read:user scope."
        } });
        if (legacyPollFailure) return route.fulfill({ json: { status: "failed",
          error: "GitHub did not return expiring user and refresh tokens. Confirm offline_access is supported for this OAuth App and start a new sign-in." } });
        if (phase !== "pending") {
          pollEntered?.();
          await new Promise<void>(resolve => { releasePoll = resolve; });
          return route.fulfill({ json: { status: "completed", connectionId: "late-account" } });
        }
        polls++;
        return route.fulfill({ json: polls <= 3 ? { status: "pending", retryAfterMs: 1 } :
          polls === 4 ? { status: "pending", retryAfterMs: 1_100 } : {
            status: "completed", connectionId: "account", error: "Directory sync failed; durability is unconfirmed."
          } });
      }
      if (path === "/api/connections/copilot/cancel") {
        cancelRequests++;
        return route.fulfill({ json: startFailure || legacyStartFailure ? { status: "cancelled" } : phase === "cancel-race"
          ? { status: "failed", error: "Synthetic save failed." } : { status: "unknown" } });
      }
      if (path === "/api/connections/copilot/models") { catalogRequests++; return route.fulfill({ status: 500 }); }
      if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
      const file = join(output, path === "/" ? "index.html" : path);
      if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
      return route.fulfill({ contentType, body: await readFile(file) });
    });

    await page.goto("http://office.test/");
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).waitFor();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).evaluate(button => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await page.getByRole("heading", { name: "Connect GitHub" }).waitFor();
    assert.equal(await page.getByRole("checkbox").count(), 0);
    assert.equal(await page.getByText(/plaintext|unencrypted|storage consent/i).count(), 0);
    assert.equal(await page.getByText(/HAPPYMACHINES_GITHUB_OAUTH|read:user|offline_access|server owner/i).count(), 0);
    await page.getByText("TEST-1234").waitFor();
    assert.equal(startRequests, 1, "provider selection starts exactly one attempt");
    if (process.env.HM_ENTRY_SCREENSHOTS) {
      await page.getByText("TEST-1234").scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(process.env.HM_ENTRY_SCREENSHOTS, "entry-copilot-device.png") });
    }
    await page.getByText(/GitHub account connected\./).waitFor({ timeout: 9_000 });
    await page.getByText(/durability is unconfirmed/).waitFor();
    assert.equal(polls, 5);
    assert.equal(catalogRequests, 0);
    assert.equal(await page.getByRole("button", { name: "Retry model list" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Enter office" }).count(), 0);

    phase = "cancel-race";
    let inFlight = new Promise<void>(resolve => { pollEntered = resolve; });
    await page.getByRole("button", { name: "Continue with GitHub" }).click();
    await inFlight;
    await page.getByRole("button", { name: "Cancel sign-in" }).click();
    await page.getByRole("alert").getByText("Synthetic save failed.").waitFor();
    releasePoll?.();
    await page.waitForTimeout(100);
    assert.equal(await page.getByText(/GitHub account connected\./).count(), 0);

    phase = "unmount-race";
    inFlight = new Promise<void>(resolve => { pollEntered = resolve; });
    await page.getByRole("button", { name: "Continue with GitHub" }).click();
    await inFlight;
    await page.getByRole("button", { name: "Back to providers" }).click();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByText(/sign-in outcome is unknown because the server no longer has this attempt/i).waitFor();
    assert.ok(cancelRequests >= 3);
    assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).count(), 0);
    assert.ok(await page.evaluate(() => sessionStorage.getItem("happymachines.copilot.attempt")));
    await page.getByRole("button", { name: "Acknowledge unknown outcome" }).click();
    assert.equal(await page.evaluate(() => sessionStorage.getItem("happymachines.copilot.attempt")), null);
    releasePoll?.();
    await page.waitForTimeout(100);
    assert.equal(await page.getByText(/GitHub account connected\./).count(), 0);
    assert.equal(catalogRequests, 0);

    await page.evaluate(() => sessionStorage.setItem("happymachines.copilot.attempt", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"));
    await page.reload();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByText(/sign-in outcome is unknown because the server no longer has this attempt/i).waitFor();
    assert.ok(await page.evaluate(() => sessionStorage.getItem("happymachines.copilot.attempt")));
    await page.getByRole("button", { name: "Acknowledge unknown outcome" }).click();
    assert.equal(await page.evaluate(() => sessionStorage.getItem("happymachines.copilot.attempt")), null);
    await page.getByRole("button", { name: "Back to providers" }).click();
    statusFailure = true;
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByRole("alert").getByText("Synthetic status failure.").waitFor();
    assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).isDisabled(), true);
    assert.equal(await page.getByText("Checking GitHub sign-in setup…").count(), 0);
    statusFailure = false;
    startFailure = true;
    let releaseStatus!: () => void;
    statusGate = new Promise<void>(resolve => { releaseStatus = resolve; });
    const statusStarted = new Promise<void>(resolve => { statusRequested = resolve; });
    const startsBeforeRetry = allStartRequests;
    await page.getByRole("button", { name: "Retry GitHub sign-in check" }).click({ timeout: 3000 });
    await statusStarted;
    await page.getByText("Checking GitHub sign-in setup…").waitFor();
    assert.equal(await page.getByText("Synthetic status failure.").count(), 0);
    releaseStatus();
    statusGate = undefined;
    await page.getByRole("alert").getByText("Synthetic start failure.").waitFor();
    assert.equal(allStartRequests, startsBeforeRetry + 1, "retry starts exactly one sign-in after the status check succeeds");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("happymachines.copilot.attempt")), null);
    statusFailure = true;
    await page.reload();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByRole("alert").getByText("Synthetic status failure.").waitFor();
    await page.getByRole("button", { name: "Back to providers" }).click();
    statusFailure = false;
    statusSequence = [false];
    await page.reload();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByText("GitHub sign-in is unavailable. Try again or contact your server administrator.").waitFor();
    assert.equal(await page.getByText(/HAPPYMACHINES_GITHUB_OAUTH|read:user|offline_access|server owner/i).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).isDisabled(), true);
    await page.getByRole("button", { name: "Back to providers" }).click();
    startFailure = false;
    legacyStartFailure = true;
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByRole("alert").getByText("GitHub sign-in could not be completed. Try again or contact your server administrator.").waitFor();
    assert.equal(await page.getByText(/OAuth App|offline_access|device flow is disabled/i).count(), 0);
    policyFailure = true;
    await page.reload();
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor();
    assert.equal(await page.getByRole("button", { name: "Continue with GitHub" }).isDisabled(), true);
    const previousStarts = startRequests;
    policyFailure = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.getByRole("alert").getByText(/Provider sign-in is unavailable/).waitFor({ state: "hidden" });
    await page.getByRole("alert").getByText("GitHub sign-in could not be completed. Try again or contact your server administrator.").waitFor();
    assert.equal(startRequests, previousStarts, "A failed sign-in does not count as a successful start");
    legacyStartFailure = false;
    legacyPollFailure = true;
    await page.getByRole("button", { name: "Continue with GitHub" }).click();
    await page.getByRole("alert").getByText("GitHub sign-in could not be completed. Try again or contact your server administrator.").waitFor();
    assert.equal(await page.getByText(/OAuth App|offline_access|device flow is disabled/i).count(), 0);
    legacyPollFailure = false;
    legacyPollHttpFailure = true;
    await page.getByRole("button", { name: "Continue with GitHub" }).click();
    await page.getByRole("alert").getByText(/GitHub sign-in could not be completed.*Check the outcome/).waitFor();
    assert.equal(await page.getByText(/OAuth App|read:user|scope/i).count(), 0);
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("Copilot sign-in selects the connected account and model before entering the office", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-copilot-entry-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const page = await browser.newPage();
    let connected = false;
    const entries: unknown[] = [];
    await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
      if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";`);
    await page.route("http://office.test/**", async route => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
        error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
      if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
      if (path === "/api/connections/copilot/status") return route.fulfill({ json: { configured: true } });
      if (path === "/api/connections") return route.fulfill({ json: connected
        ? [{ id: "fixture-account", provider: "copilot", label: "Fixture", connectedAt: 1 }] : [] });
      if (path === "/api/connections/copilot/start") return route.fulfill({ json: {
        attemptId: route.request().postDataJSON().attemptId, userCode: "TEST-1234",
        verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 60_000, intervalSeconds: 0.01
      } });
      if (path === "/api/connections/copilot/poll") {
        connected = true;
        return route.fulfill({ json: { status: "completed", connectionId: "fixture-account" } });
      }
      if (path === "/api/connections/copilot/models") {
        assert.equal(url.searchParams.get("id"), "fixture-account");
        return route.fulfill({ json: [{ id: "model-a", name: "Model A" }, { id: "model-b", name: "Model B" }] });
      }
      if (path === "/api/provider-entry") {
        entries.push(route.request().postDataJSON());
        return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false, error: null,
          agents: [], providerEntry: "complete", modelProfiles: [] } });
      }
      if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
      const file = join(output, path === "/" ? "index.html" : path);
      if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
      return route.fulfill({ contentType, body: await readFile(file) });
    });

    await page.goto("http://office.test/");
    await page.getByRole("button", { name: "Sign in with GitHub Copilot" }).click();
    await page.getByLabel("Model", { exact: true }).selectOption("model-b");
    await page.getByRole("button", { name: "Enter office" }).click();
    await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
    assert.deepEqual(entries, [{ provider: "copilot", accountId: "fixture-account", model: "model-b" }]);
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("Copilot entry preserves account intent and reports uncertain or unavailable selections", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-copilot-races-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const scenario of ["overlap", "overlap-loading", "reverse-model", "reverse-submit", "durability", "cancel", "recovery", "empty", "error", "delayed-selection"] as const) {
      const context = await browser.newContext({ viewport: { width: 320, height: 600 }, hasTouch: true });
      const page = await context.newPage();
      const entries: unknown[] = [];
      const catalogs: string[] = [];
      let release!: () => void;
      let started!: () => void;
      const pollGate = new Promise<void>(resolve => { release = resolve; });
      const pollStarted = new Promise<void>(resolve => { started = resolve; });
      let releaseCatalog!: () => void;
      let catalogStarted!: () => void;
      const catalogGate = new Promise<void>(resolve => { releaseCatalog = resolve; });
      const catalogRequested = new Promise<void>(resolve => { catalogStarted = resolve; });
      let releaseStatus!: () => void;
      const statusGate = new Promise<void>(resolve => { releaseStatus = resolve; });
      let startRequests = 0;
      await page.addInitScript(`window.EventSource = class { addEventListener() {} close() {} };
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";`);
      if (scenario === "recovery") await page.addInitScript(() =>
        sessionStorage.setItem("happymachines.copilot.attempt", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"));
      await page.route("http://office.test/**", async route => {
        const url = new URL(route.request().url()), path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: { revision: 1, workspace: "/fixture", connected: false,
          error: null, agents: [], providerEntry: "required", modelProfiles: [] } });
        if (path === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (path === "/api/connections/copilot/status") {
          if (scenario === "delayed-selection") await statusGate;
          return route.fulfill({ json: { configured: true } });
        }
        if (path === "/api/connections") return route.fulfill({ json: [
          { id: "a", provider: "copilot", label: "Account A", connectedAt: 1 },
          { id: "b", provider: "copilot", label: "Account B", connectedAt: 1 }
        ] });
        if (path === "/api/connections/copilot/start") {
          startRequests++;
          return route.fulfill({ json: {
            attemptId: route.request().postDataJSON().attemptId, userCode: "TEST-1234",
            verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 60_000, intervalSeconds: 0.01
          } });
        }
        if (path === "/api/connections/copilot/poll") {
          started();
          await pollGate;
          return route.fulfill({ json: { status: "completed", connectionId: "a",
            ...(scenario === "durability" ? { error: "Directory sync failed; durability is unconfirmed." } : {}) } });
        }
        if (path === "/api/connections/copilot/cancel") return route.fulfill({ json: { status: "completed", connectionId: "a" } });
        if (path === "/api/connections/copilot/models") {
          const id = url.searchParams.get("id") ?? "";
          catalogs.push(id);
          if (scenario === "overlap-loading" && id === "b") { catalogStarted(); await catalogGate; }
          if (scenario === "error") return route.fulfill({ status: 503, json: { error: "Catalog unavailable." } });
          if (scenario === "empty") return route.fulfill({ json: [] });
          return route.fulfill({ json: id === "b" ? [{ id: "b1", name: "B one" }, { id: "b2", name: "B two" }] :
            [{ id: "a1", name: "A one" }] });
        }
        if (path === "/api/provider-entry") {
          entries.push(route.request().postDataJSON());
          if (scenario === "reverse-submit") return route.fulfill({ status: 503, json: { error: "Synthetic entry failure." } });
          return route.fulfill({ json: { revision: 2, workspace: "/fixture", connected: false,
            error: null, agents: [], providerEntry: "complete", modelProfiles: [] } });
        }
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
        return route.fulfill({ contentType, body: await readFile(file) });
      });
      try {
        await page.goto("http://office.test/");
        const provider = page.getByRole("button", { name: "Sign in with GitHub Copilot" });
        await provider.focus();
        await page.keyboard.press("Enter");
        if (scenario === "recovery") {
          await page.getByText("GitHub account connected.", { exact: true }).waitFor();
          assert.deepEqual(catalogs, []);
          assert.deepEqual(entries, []);
        } else if (scenario === "delayed-selection") {
          await page.getByText("Use a connected account").click();
          await page.getByLabel("Account", { exact: true }).selectOption("b");
          releaseStatus();
          await page.getByRole("button", { name: "Continue with GitHub" }).waitFor({ state: "visible" });
          await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>(".copilot-device-signin button")?.disabled);
          assert.equal(startRequests, 0, "selecting an account cancels a delayed automatic start");
          await page.getByRole("button", { name: "Use account" }).click();
          await page.getByLabel("Model", { exact: true }).selectOption("b2");
          await page.getByRole("button", { name: "Enter office" }).click();
          await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
          assert.deepEqual(entries, [{ provider: "copilot", accountId: "b", model: "b2" }]);
        } else if (scenario === "empty" || scenario === "error") {
          await page.getByText("Use a connected account").click();
          await page.getByLabel("Account", { exact: true }).selectOption("b");
          await page.getByRole("button", { name: "Use account" }).click();
          await page.getByRole("alert").getByText(scenario === "empty" ? /No models are available/ : /Catalog unavailable/).waitFor();
          assert.deepEqual(entries, []);
          assert.deepEqual(catalogs, ["b"]);
        } else if (scenario === "reverse-model" || scenario === "reverse-submit") {
          await pollStarted;
          await page.getByText("Use a connected account").click();
          await page.getByLabel("Account", { exact: true }).selectOption("b");
          await page.getByRole("button", { name: "Use account" }).click();
          await page.getByLabel("Model", { exact: true }).waitFor();
          if (scenario === "reverse-submit") await page.getByLabel("Model", { exact: true }).selectOption("b2");
          if (scenario === "reverse-model") await page.getByLabel("Model", { exact: true }).selectOption("b2");
          else {
            await page.getByRole("button", { name: "Enter office" }).click();
            await page.getByRole("alert").getByText(/Could not enter the office/).waitFor();
          }
          release();
          await page.getByText("GitHub account connected.", { exact: true }).waitFor();
          await page.waitForTimeout(250);
          assert.deepEqual(catalogs, ["b"]);
          assert.deepEqual(entries, scenario === "reverse-submit"
            ? [{ provider: "copilot", accountId: "b", model: "b2" }] : []);
          assert.equal(await page.getByLabel("Model", { exact: true }).inputValue(), "b2");
          if (scenario === "reverse-model") {
            await page.getByRole("button", { name: "Enter office" }).click();
            await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
            assert.deepEqual(entries, [{ provider: "copilot", accountId: "b", model: "b2" }]);
          }
        } else {
          await pollStarted;
          if (scenario === "overlap" || scenario === "overlap-loading") {
            await page.getByText("Use a connected account").click();
            await page.getByLabel("Account", { exact: true }).selectOption("b");
            await page.getByRole("button", { name: "Use account" }).click();
            if (scenario === "overlap-loading") await catalogRequested;
            else await page.getByLabel("Model", { exact: true }).waitFor();
            release();
            await page.getByText("GitHub account connected.", { exact: true }).waitFor();
            releaseCatalog();
            await page.getByLabel("Model", { exact: true }).waitFor();
            assert.deepEqual(catalogs, ["b"]);
            assert.deepEqual(entries, []);
            await page.getByLabel("Model", { exact: true }).selectOption("b2");
            await page.getByRole("button", { name: "Enter office" }).click();
            await page.getByRole("heading", { name: "Choose your machines." }).waitFor({ state: "hidden" });
            assert.deepEqual(entries, [{ provider: "copilot", accountId: "b", model: "b2" }]);
          } else if (scenario === "cancel") {
            await page.getByRole("button", { name: "Cancel sign-in" }).click();
            await page.getByText("GitHub account connected.", { exact: true }).waitFor();
            release();
            assert.deepEqual(catalogs, []);
            assert.deepEqual(entries, []);
          } else {
            release();
            await page.getByText(/durability is unconfirmed/).waitFor();
            assert.deepEqual(catalogs, []);
            assert.deepEqual(entries, []);
            assert.equal(await page.getByRole("heading", { name: "Connect GitHub" }).isVisible(), true);
          }
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      } finally {
        release();
        releaseCatalog();
        releaseStatus();
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
