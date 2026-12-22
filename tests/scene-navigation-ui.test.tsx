import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("scene navigation focuses agents and restores camera follow after a pan", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({
    entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const now = Date.now();
  const fixture = {
    schemaVersion: 39, revision: 1, workspace: "/tmp/fixture", connected: true, error: null,
    agents: [{
      id: "agent-1", personaId: "persona-1", assignmentId: "assignment-1", sessionId: "session-1",
      deskIndex: 0, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
      createdAt: now, updatedAt: now, idleSince: now, phase: "thinking", activity: "Working", messages: [],
    }],
    personas: [{
      id: "persona-1", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    }],
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [],
  };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 740 }]) {
      const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      const errors: string[] = [];
      const mutations: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `window.EventSource = class {
        onmessage = null; addEventListener() {} close() {}
      };` });
      await page.route("http://office.test/**", route => {
        if (route.request().method() !== "GET") mutations.push(route.request().url());
        const path = new URL(route.request().url()).pathname;
        if (path === "/") return route.fulfill({
          contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>',
        });
        if (path === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if (path === "/api/state") return route.fulfill({ json: fixture });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        return route.fulfill({ status: 404, body: path });
      });
      await page.goto("http://office.test/");
      await page.addStyleTag({ content: ["agent-inc/app/styles.css", "agent-inc-live/live.css",
        "agent-inc-live/sdk-chat.css", "agent-inc-live/overview.css", "agent-inc-live/controls.css",
        "agent-inc-live/design-system.css"].map(file => readFileSync(file, "utf8")).join("\n") });
      const target = page.getByRole("button", { name: "Chat with Avery at desk 1" });
      await target.waitFor({ state: "attached" });
      await page.waitForFunction(() => {
        const target = document.querySelector<HTMLElement>(".keyboard-agent-actions");
        return target && !target.hidden && target.style.left !== "";
      });
      const position = () => page.locator(".keyboard-agent-actions").evaluate(element => ({
        x: parseFloat((element as HTMLElement).style.left), y: parseFloat((element as HTMLElement).style.top),
      }));
      const canvas = page.locator(".world-canvas");
      const box = await canvas.boundingBox();
      assert.ok(box);
      const drag = async () => {
        await page.mouse.move(box.x + 30, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + 140, box.y + box.height / 2, { steps: 5 });
        await page.mouse.up();
        await page.waitForTimeout(200);
      };
      if (viewport.width < 700) {
        const original = await position();
        await drag();
        const panned = await position();
        assert.ok(Math.hypot(panned.x - original.x, panned.y - original.y) > 10, "drag pans the narrow scene");
      }
      await target.focus();
      assert.equal(await target.evaluate(element => document.activeElement === element), true);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(200);
      await page.getByRole("button", { name: "Back to agents" }).waitFor();
      if (viewport.width >= 700) {
        const focused = await position();
        await drag();
        const panned = await position();
        assert.ok(Math.hypot(panned.x - focused.x, panned.y - focused.y) > 10, "drag pans the focused scene");
        await target.focus();
        assert.equal(await target.evaluate(element => document.activeElement === element), true);
        await page.keyboard.press("Enter");
        await page.waitForTimeout(200);
        const refocused = await position();
        assert.ok(Math.hypot(refocused.x - focused.x, refocused.y - focused.y) < 3,
          "keyboard reselect should restore camera follow");
      }
      await page.getByRole("button", { name: "Back to agents" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
      assert.deepEqual(mutations, []);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});
