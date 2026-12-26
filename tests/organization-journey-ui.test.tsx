import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";

declare global {
  interface Window {
    syntheticFeed: {
      listeners: { error: () => void };
      onmessage: (event: { data: string }) => void;
    };
  }
}

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("organization distinguishes interruption, empty and recovered snapshots", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"', "import.meta.glob": "__syntheticGlob" },
    banner: { js: "const __syntheticGlob = () => ({});" } });
  const now = Date.now();
  const empty: Room = { revision: 1, workspace: "/synthetic", connected: true, error: null,
    agents: [], personas: [], assignments: [], progression: [], projects: [], worktrees: [], meetings: [] };
  const populated: Room = { ...empty, revision: 2,
    agents: [{ id: "agent", personaId: "agent", sessionId: "session", name: "Avery", deskIndex: 0,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Available",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] },
    { id: "blair", personaId: "blair", sessionId: "blair-session", name: "Blair", deskIndex: 1,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "working", activity: "Working",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] }],
    personas: [{ id: "agent", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true, teamMemberIds: ["blair"],
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] },
    { id: "blair", name: "Blair", artId: 1, createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }] };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [390, 900]) for (const colorScheme of ["light", "dark"] as const) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce" });
      const errors: string[] = [];
      const mutations: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `
        if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
        window.EventSource = class {
          static CLOSED = 2; readyState = 1; onmessage = null; listeners = {};
          constructor() { window.syntheticFeed = this; }
          addEventListener(name, callback) { this.listeners[name] = callback; }
          close() {}
        };
      ` });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "organization.test") return route.abort();
        if (route.request().method() !== "GET") mutations.push(url.pathname);
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
        if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if (url.pathname === "/api/state") return new Promise<void>(() => {});
        if (url.pathname === "/api/persona-delegation-team") {
          const body = route.request().postDataJSON() as { personaId: string; memberIds: string[] | null };
          return route.fulfill({ json: { ...populated, revision: 7, personas: populated.personas!.map(persona =>
            persona.id === body.personaId ? { ...persona, teamMemberIds: body.memberIds ?? undefined } : persona) } });
        }
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
        return route.fulfill({ status: 404, body: url.pathname });
      });
      await page.goto("http://organization.test/", { waitUntil: "domcontentloaded" });
      await page.evaluate(theme => document.documentElement.setAttribute("data-office-theme", theme), colorScheme);
      const css = existsSync("dist/assets") ? readdirSync("dist/assets").filter(path => path.endsWith(".css"))
        .map(path => `dist/assets/${path}`) : ["agent-inc/app/styles.css", "agent-inc-live/live.css",
        "agent-inc-live/sdk-chat.css", "agent-inc-live/overview.css", "agent-inc-live/controls.css",
        "agent-inc-live/design-system.css", "agent-inc-live/src/organization.css"];
      await page.addStyleTag({ content: css.map(path => readFileSync(path, "utf8")).join("\n") });
      await page.waitForFunction(() => !!window.syntheticFeed);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      await page.getByRole("button", { name: /Manage agents/ }).click();
      assert.equal(await page.getByRole("tab", { name: "Meetings" }).count(), 0);
      const roster = page.getByRole("region", { name: "Agents and conversations" });
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await roster.getByText(/showing the last received office data/i).waitFor();
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-empty-${width}-${colorScheme}.png`,
      });
      await roster.getByRole("button", { name: /People Recent/ }).click();
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/people-empty-${width}-${colorScheme}.png`,
      });
      await roster.getByRole("button", { name: /Organization Map/ }).click();
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      await roster.getByRole("region", { name: "Organization chart" }).waitFor();
      await roster.getByText("Connections show delegation scope, not reporting lines.", { exact: false }).waitFor();
      assert.equal(await roster.getByRole("list", { name: "Avery's selected teammates" })
        .getByRole("button", { name: "Open Blair's conversation" }).count(), 1);
      await roster.getByText("Office-wide delegation").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-populated-${width}-${colorScheme}.png`,
      });
      await roster.getByRole("button", { name: /People Recent/ }).click();
      await roster.getByText("Recent conversations").waitFor();
      assert.equal(await roster.getByRole("button", { name: /Open Avery.*conversation/ }).count(), 1);
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/people-${width}-${colorScheme}.png`,
      });
      await roster.getByRole("button", { name: /Organization Map/ }).click();
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await roster.getByText(/showing the last received office data/i).waitFor();
      assert.equal(await roster.getByRole("button", { name: "Open Avery's conversation" }).count(), 1);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      assert.equal(await roster.getByText(/showing the last received office data/i).count(), 0);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 3, connected: false, error: "Synthetic provider unavailable" });
      assert.equal(await roster.getByText(/showing the last received office data/i).count(), 0,
        "provider availability is not feed availability");
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 4 });
      assert.equal(await roster.evaluate(element => element.scrollWidth <= element.clientWidth), true);
      await roster.getByRole("button", { name: "Edit Avery's team" }).focus();
      await page.keyboard.press("Enter");
      const team = page.getByRole("region", { name: "Delegation team" });
      await team.getByText("Delegation team", { exact: true }).waitFor();
      await team.getByRole("combobox", { name: "Who can receive assignments" }).click();
      await page.getByRole("option", { name: "Entire office" }).click();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await roster.getByRole("button", { name: "Edit Avery's team" }).click();
      await roster.getByRole("button", { name: /People Recent/ }).click();
      await roster.getByRole("button", { name: /Organization Map/ }).click();
      await roster.getByRole("button", { name: "Edit Avery's team" }).click();
      await team.getByText("Draft kept in this session until saved or discarded.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-editor-${width}-${colorScheme}.png`,
      });
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await team.getByText(/Team changes can be saved when live office updates reconnect/).waitFor();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isDisabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 4 });
      assert.equal(await team.getByText(/Team changes can be saved when live office updates reconnect/).count(), 0);
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 5, personas: populated.personas!.map(persona =>
          persona.id === "agent" ? { ...persona, teamMemberIds: [] } : persona) });
      await team.getByText(/This team changed elsewhere/).waitFor();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isDisabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 6 });
      await team.getByRole("button", { name: "Save team" }).click();
      await roster.locator(".org-team").waitFor({ state: "hidden" });
      assert.equal(await roster.locator(".org-team").count(), 0);
      assert.deepEqual(mutations, ["/api/persona-delegation-team"]);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
