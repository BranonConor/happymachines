import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import type { Room } from "../server/types.js";

declare global {
  interface Window {
    syntheticFeed: {
      listeners: { error: () => void };
      onmessage: (event: { data: string }) => void;
    };
  }
}

test("CEO provisioning settings disclose bounded opt-in and persist the choice accessibly", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"', "import.meta.glob": "__syntheticGlob" },
    banner: { js: "const __syntheticGlob = () => ({});" } });
  const now = Date.now();
  const initial: Room = { revision: 4, workspace: "/synthetic", connected: true, error: null,
    companyExperience: "legacy", ceoAgentId: "ceo", companyProvisioningEnabled: false,
    agents: [{ id: "ceo", personaId: "ceo", sessionId: "ceo-session", name: "Avery", deskIndex: 0,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Available",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] }],
    personas: [{ id: "ceo", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
    assignments: [], progression: [], projects: [], worktrees: [], meetings: [] };
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark",
      reducedMotion: "reduce", hasTouch: true });
    const errors: string[] = [];
    let saved = initial;
    const choices: boolean[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript({ content: `
      if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
      window.EventSource = class { static CLOSED = 2; readyState = 1; onmessage = null; listeners = {};
        constructor() { window.syntheticFeed = this; }
        addEventListener(name, callback) { this.listeners[name] = callback; } close() {} };
    ` });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "provisioning.test") return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
        body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
      if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/state") return new Promise<void>(() => {});
      if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
      if (url.pathname === "/api/company-provisioning") {
        const body = route.request().postDataJSON() as { enabled: boolean };
        choices.push(body.enabled);
        saved = { ...saved, revision: saved.revision + 1, companyProvisioningEnabled: body.enabled };
        return route.fulfill({ json: saved });
      }
      if (url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/brand/")) {
        return route.fulfill({ path: `public${url.pathname}` });
      }
      return route.fulfill({ status: 404, body: url.pathname });
    });
    await page.goto("http://provisioning.test/", { waitUntil: "domcontentloaded" });
    const css = existsSync("dist/assets")
      ? readdirSync("dist/assets").filter(path => path.startsWith("index-") && path.endsWith(".css"))
        .map(path => readFileSync(`dist/assets/${path}`, "utf8"))
      : ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
        "agent-inc-live/overview.css", "agent-inc-live/controls.css", "agent-inc-live/design-system.css"];
    await page.addStyleTag({ content: css.join("\n") });
    await page.waitForFunction(() => !!window.syntheticFeed);
    await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), initial);
    saved = { ...initial, revision: initial.revision + 1, companyExperience: "ceo" };
    await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const settings = page.getByRole("tablist", { name: "Navigation sections" }).getByRole("tab", { name: "Settings" });
    await settings.click();
    const provisioning = page.getByRole("combobox", { name: "Automatic worker provisioning" });
    await provisioning.scrollIntoViewIfNeeded();
    assert.equal(await provisioning.isDisabled(), false);
    assert.match(await provisioning.innerText(), /Off · existing roster only/);
    const response = page.waitForResponse(result => result.url().endsWith("/api/company-provisioning"));
    await provisioning.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const savedResponse = await response;
    assert.equal(savedResponse.status(), 200);
    assert.equal((await savedResponse.json() as Room).companyProvisioningEnabled, true);
    assert.deepEqual(choices, [true]);
    assert.match(await provisioning.innerText(), /On · bounded and no access inheritance/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
