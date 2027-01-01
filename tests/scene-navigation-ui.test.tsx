import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";
test("scene navigation focuses agents and restores camera follow after a pan", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-scene-navigation-"));
  await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
  const now = Date.now();
  const fixture = {
    schemaVersion: 39, revision: 1, workspace: "/tmp/fixture", connected: true, error: null, ceoAgentId: "agent-1",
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
  const browser = await launchTestBrowser();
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
      await page.route("**/*", async route => {
        if (route.request().method() !== "GET") mutations.push(route.request().url());
        const url = new URL(route.request().url());
        if (url.origin !== "http://office.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
        const path = url.pathname;
        if (path === "/api/state") return route.fulfill({ json: fixture });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, body: path });
        const file = resolve(output, path === "/" ? "index.html" : path.slice(1));
        if (!file.startsWith(`${resolve(output)}/`)) return route.abort("blockedbyclient");
        return route.fulfill({ body: await readFile(file), contentType: ({
          ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2",
        } as Record<string, string>)[extname(file)] ?? "application/octet-stream" });
      });
      await page.goto("http://office.test/");
      const target = page.locator(".keyboard-agent-target[data-agent-desk='0']");
      await target.waitFor({ state: "attached" });
      assert.equal(await target.getAttribute("aria-label"), "Chat with Avery at desk 1");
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
      await page.getByRole("button", { name: "Close conversation" }).waitFor();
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
      await page.getByRole("button", { name: "Close conversation" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("region", { name: "CEO conversation" }).waitFor({ state: "hidden" });
      assert.deepEqual(mutations, []);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
