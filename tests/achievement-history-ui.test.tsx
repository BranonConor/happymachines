import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";
import { openManageAgents } from "./open-team.js";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("accepted handoff history is optional and keyboard accessible", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' } });
  const now = Date.now();
  const fixture: Room = {
    revision: 1, workspace: "/synthetic", connected: true, error: null,
    agents: [{ id: "agent", personaId: "agent", assignmentId: "assignment", sessionId: "session",
      name: "Avery", deskIndex: 0, archived: false, workspace: "/synthetic", workspaceKind: "scratch",
      phase: "idle", activity: "Available", sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] }],
    personas: [{ id: "agent", name: "Avery", artId: 0, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
    assignments: [], progression: [], projects: [], worktrees: [],
    resumes: { nextOrdinal: 2, agents: [{ personaId: "agent", creationOrdinal: 1,
      roleChanges: [{ at: now, from: null, to: "Manager" }],
      completions: [{ at: now, taskId: "completed-task", workId: "completed-work", role: "Manager" }] }] },
    meetings: [{ id: "meeting", kind: "meeting", status: "completed", agenda: "Guide",
      participantIds: ["agent"], sharedText: "", maxTurns: 1, nextIndex: 1, turns: [], summary: "",
      createdAt: now, updatedAt: now, owners: [{ agentId: "agent", task: "Update the guide",
        taskId: "task", assignmentId: "assignment", status: "completed", outcome: { completedAt: now,
          review: { decision: "accepted", criteria: [], note: "Checked the guide", updatedAt: now, stale: false } } }] }],
  };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [390, 900]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors: string[] = [];
      const mutations: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `window.EventSource = class { onmessage = null; addEventListener() {} close() {} };` });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "history.test") return route.abort();
        if (route.request().method() !== "GET") mutations.push(url.pathname);
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
        if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        return route.fulfill({ status: 404, body: url.pathname });
      });
      await page.goto("http://history.test/");
      const css = existsSync("dist/assets") ? readdirSync("dist/assets").filter(path => path.endsWith(".css"))
        .map(path => `dist/assets/${path}`) : ["agent-inc/app/styles.css", "agent-inc-live/live.css",
          "agent-inc-live/sdk-chat.css", "agent-inc-live/overview.css", "agent-inc-live/controls.css",
          "agent-inc-live/design-system.css"];
      await page.addStyleTag({ content: css.map(path => readFileSync(path, "utf8")).join("\n") });
      await openManageAgents(page);
      await page.getByRole("tab", { name: "People", exact: true }).click();
      await page.getByRole("button", { name: /Open Avery conversation/ }).click();
      await page.getByRole("button", { name: "Options for Avery" }).click();
      await page.getByRole("menuitem", { name: "Agent settings & more options" }).click();
      const settings = page.getByRole("region", { name: "Avery settings" });
      await settings.getByRole("button", { name: "More options · notes, career, projects & assignments" }).click();
      await settings.getByText("Founding Agent").waitFor();
      await settings.getByText("Level 0 · 1 recorded completed work item").waitFor();
      const roleHistory = settings.getByRole("button", { name: "Role history" });
      await roleHistory.focus();
      await page.keyboard.press("Enter");
      await settings.getByText("No role → Manager").waitFor();
      const toggle = settings.getByRole("button", { name: "Human-accepted handoffs" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.focus();
      await page.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await settings.getByText("Update the guide", { exact: true }).waitFor();
      assert.match(await settings.textContent() ?? "", /Meeting: meeting · Task: task · Assignment: assignment/);
      assert.match(await settings.textContent() ?? "", /Checked the guide/);
      assert.match(await settings.textContent() ?? "", /last saved branch snapshot, not a live check/);
      assert.equal(await settings.evaluate(element => element.scrollWidth <= element.clientWidth), true);
      await page.keyboard.press("Enter");
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      assert.deepEqual(mutations, []);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
