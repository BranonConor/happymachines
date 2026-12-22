import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { newObjective } from "../shared/hackathon.js";
import type { Room } from "../server/types.js";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("a renderer failure leaves synthetic task updates and controls available", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({
    entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const now = Date.now();
  const goal = "/goal Draft the release notes";
  const objective = newObjective(goal, now);
  const fixture: Room = {
    revision: 1, connected: true, error: null, workspace: "/mock-render-failure",
    agents: [{ id: "agent", personaId: "agent", assignmentId: "assignment", sessionId: "session",
      name: "Avery", deskIndex: 0, archived: false, workspace: "/mock-render-failure", workspaceKind: "scratch",
      phase: "thinking", activity: "Working", sessionConnection: "ready", createdAt: now, updatedAt: now,
      messages: [{ id: "message", role: "user", content: goal }] }],
    personas: [{ id: "agent", name: "Avery", artId: 0, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [],
    tasks: [{ id: "task", agentId: "agent", assignmentId: "assignment", userMessageId: "message",
      goal, status: "running", workItemId: "work", runGroupId: "work", attempt: 1,
      startedAt: now, updatedAt: now, traceIds: [], trace: [] }],
    workItems: [{ id: "work", agentId: "agent", assignmentId: "assignment", goal,
      status: "running", createdAt: now, updatedAt: now, runIds: ["task"], activeRunId: "task", objective }],
  };
  const original = structuredClone(fixture);
  const requests: string[] = [];
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript({ content: `
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
        if (kind === "webgl" || kind === "webgl2") throw new Error("Injected renderer failure");
        return getContext.call(this, kind, ...args);
      };
      window.EventSource = class {
        constructor() { window.mockOfficeFeed = this; }
        onmessage = null; addEventListener() {} close() {}
      };
    ` });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "scene-failure.test") return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
        body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
      if (url.pathname === "/office.js") return route.fulfill({
        contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Mock only" } });
      if (url.pathname === "/api/objective-control") {
        const request = route.request().postDataJSON() as { action: string; workItemId: string };
        requests.push(`${request.action}:${request.workItemId}`);
        assert.deepEqual(request, { action: "pause", workItemId: "work" });
        objective.status = "paused";
        fixture.revision++;
        return route.fulfill({ json: fixture });
      }
      return route.fulfill({ status: 404, body: `Unexpected mock route: ${url.pathname}` });
    });
    await page.goto("http://scene-failure.test/", { waitUntil: "networkidle" });
    const builtCss = existsSync("dist/assets") ? readdirSync("dist/assets").filter(path => path.endsWith(".css")) : [];
    const css = builtCss.length ? builtCss.map(path => `dist/assets/${path}`) :
      ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
        "agent-inc-live/overview.css", "agent-inc-live/controls.css"];
    await page.addStyleTag({ content: css.map(file => readFileSync(file, "utf8")).join("\n") });
    await page.getByText("3D office unavailable", { exact: true }).waitFor();
    assert.deepEqual(fixture, original, "renderer failure must not mutate synthetic harness state");
    assert.deepEqual(requests, [], "renderer failure must not issue task controls");

    fixture.revision++;
    objective.turnsUsed = 7;
    await page.evaluate(snapshot => {
      const feed = (window as unknown as { mockOfficeFeed: { onmessage: (event: { data: string }) => void } }).mockOfficeFeed;
      feed.onmessage({ data: JSON.stringify(snapshot) });
    }, fixture);
    const manage = page.getByRole("region", { name: "Live Copilot office" })
      .getByRole("button", { name: "Manage agents", exact: true });
    await manage.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("tab", { name: "Agents", exact: true }).click();
    await page.getByRole("button", { name: "People", exact: true }).click();
    await page.getByRole("button", { name: /Open Avery conversation/ }).click();
    const controls = page.getByRole("region", { name: "Hackathons" });
    await controls.getByText(/Objective progress and stop controls · running/).click();
    await controls.getByText(/7 \/ 100 provider turns reserved/).waitFor();
    assert.equal(fixture.tasks![0]!.status, "running");
    await controls.getByRole("button", { name: "Pause objective", exact: true }).click();
    await controls.getByText(/Objective progress and stop controls · paused/).waitFor();
    assert.deepEqual(requests, ["pause:work"]);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
