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

test("objective controls show durable stops and require human evidence at normal and narrow widths", {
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
  objective.turnsUsed = 7;
  const fixture: Room = {
    revision: 1, connected: true, error: null, workspace: "/mock-objective",
    agents: [{ id: "agent", personaId: "agent", assignmentId: "assignment", sessionId: "session",
      name: "Avery", deskIndex: 0, archived: false, workspace: "/mock-objective", workspaceKind: "scratch",
      phase: "thinking", activity: "Working", sessionConnection: "ready", createdAt: now, updatedAt: now,
      messages: [{ id: "message", role: "user", content: goal }] }],
    personas: [{ id: "agent", name: "Avery", artId: 0, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [],
    tasks: [{ id: "task", agentId: "agent", assignmentId: "assignment", userMessageId: "message",
      goal, status: "running", workItemId: "work", runGroupId: "work", attempt: 7,
      startedAt: now, updatedAt: now, traceIds: [], trace: [] }],
    workItems: [{ id: "work", agentId: "agent", assignmentId: "assignment", goal,
      status: "running", createdAt: now, updatedAt: now, runIds: ["task"], activeRunId: "task", objective }],
  };
  const requests: { action: string; evidence?: string; workItemId: string; taskId?: string }[] = [];
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [1200, 390]) {
      objective.status = "running";
      delete objective.completion;
      fixture.agents[0].phase = "thinking";
      fixture.revision++;
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `window.EventSource = class {
        onmessage = null; addEventListener() {} close() {}
      };` });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "objective.test") return route.abort();
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
        if (url.pathname === "/office.js") return route.fulfill({
          contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Mock only" } });
        if (url.pathname === "/api/objective-control") {
          const request = route.request().postDataJSON() as typeof requests[number];
          requests.push(request);
          assert.equal(request.workItemId, "work");
          objective.status = request.action === "pause" ? "paused" : request.action === "resume" ?
            "awaiting-verification" : request.action === "verify" ? "completed" : "cancelled";
          objective.reason = `Mock ${objective.status}; no provider was called.`;
          fixture.agents[0].phase = "idle";
          fixture.tasks![0].status = "completed";
          if (request.action === "verify") objective.completion = { evidence: request.evidence!, taskId: "task", verifiedAt: now };
          fixture.revision++;
          return route.fulfill({ json: fixture });
        }
        return route.fulfill({ status: 404, body: `Unexpected mock route: ${url.pathname}` });
      });
      await page.goto("http://objective.test/", { waitUntil: "networkidle" });
      const builtCss = existsSync("dist/assets") ? readdirSync("dist/assets").filter(path => path.endsWith(".css")) : [];
      const css = builtCss.length ? builtCss.map(path => `dist/assets/${path}`) :
        ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
          "agent-inc-live/overview.css", "agent-inc-live/controls.css"];
      await page.addStyleTag({ content: css.map(path => readFileSync(path, "utf8")).join("\n") });
      await page.getByRole("button", { name: /Manage agents/ }).click();
      await page.getByRole("tab", { name: "Agents", exact: true }).click();
      await page.getByRole("button", { name: "People", exact: true }).click();
      await page.getByRole("button", { name: /Open Avery conversation/ }).click();
      const controls = page.getByRole("region", { name: "Hackathons" });
      await controls.getByText(/Objective progress and stop controls · running/).click();
      await controls.getByText(/7 \/ 100 provider turns reserved/).waitFor();
      await controls.getByRole("button", { name: "Pause objective", exact: true }).click();
      await controls.getByRole("button", { name: "Resume objective", exact: true }).click();
      const verify = controls.getByRole("button", { name: "Verify completion", exact: true });
      assert.equal(await verify.isDisabled(), true);
      await controls.getByLabel("I inspected every criterion: human verification evidence")
        .fill("I inspected the release notes and checked every requested change.");
      assert.equal(await verify.isEnabled(), true);
      assert.equal(await verify.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth;
      }), true, `verification button fits ${width}px`);
      await verify.click();
      await controls.getByText(/Human verification: I inspected/).waitFor();
      await controls.getByRole("button", { name: "Cancel objective" }).waitFor({ state: "hidden" });
      assert.equal(await controls.getByRole("button", { name: "Resume objective" }).count(), 0);
      assert.equal(await controls.getByRole("button", { name: "Cancel objective" }).count(), 0);
      assert.deepEqual(errors, []);
      await page.close();
    }
    assert.deepEqual(requests.map(request => request.action), ["pause", "resume", "verify", "pause", "resume", "verify"]);
    assert.equal(requests.filter(request => request.action === "verify").every(request => !!request.evidence), true);
  } finally { await browser.close(); }
});
