import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS } from "../shared/agent-character-roster";
import { inspectEnvironmentPackManifest } from "../agent-inc/game/environment-packs";
import { openManageAgents } from "./open-team.js";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("production office remains interactive across drawers and a 16-agent night transition", {
  skip: process.env.HM_OFFICE_HARDWARE_STRESS !== "1" || !existsSync(chrome),
  timeout: 180_000,
}, async t => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-office-stress-"));
  await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true,
    sourcemap: process.env.HM_OFFICE_PROFILE ? "hidden" : false } });
  const now = new Date();
  now.setHours(16, 59, 0, 0);
  const timestamp = now.getTime();
  const directory = "agent-inc/game/environments";
  const sources = await Promise.all((await readdir(directory)).filter(name => name.endsWith(".json")).sort()
    .map(async fileName => ({ fileName, content: await readFile(join(directory, fileName), "utf8") })));
  const catalog = inspectEnvironmentPackManifest(await readFile("agent-inc/game/world-content-manifest.json", "utf8"), sources);
  const catalogStatuses: number[] = [];
  const workers: string[] = [];
  const fixture = {
    schemaVersion: 44, revision: 1, workspace: "/tmp/fixture", connected: true, error: null,
    providerEntry: "complete", providerEntryGeneration: 0, modelProfiles: [],
    agents: Array.from({ length: 16 }, (_, index) => ({
      id: `agent-${index}`, personaId: `persona-${index}`, assignmentId: `assignment-${index}`,
      sessionId: `session-${index}`, deskIndex: index, archived: false, workspace: "/tmp/fixture",
      workspaceKind: "scratch", createdAt: timestamp, updatedAt: timestamp,
      idleSince: timestamp + 86_400_000, phase: "idle", activity: "Available", messages: [],
    })),
    personas: Array.from({ length: 16 }, (_, index) => ({
      id: `persona-${index}`, name: `Agent ${index}`, artId: index,
      characterDefinitionId: SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[index],
      createdAt: timestamp, updatedAt: timestamp, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [], meetings: [], tasks: [], worktrees: [],
  };
  const browser = await chromium.launch({ executablePath: chrome, headless: false, args: ["--enable-gpu"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" });
    const page = await context.newPage();
    const errors: string[] = [];
    const mutations: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("worker", worker => workers.push(worker.url()));
    await page.addInitScript(`
      window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
      if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
      window.__longTasks = [];
      new PerformanceObserver(list => window.__longTasks.push(...list.getEntries().map(entry =>
        ({ start: entry.startTime, duration: entry.duration })))).observe({ type: "longtask", buffered: true });
      window.__frameIntervals = [];
      let previousFrame;
      function recordFrame(time) {
        if (previousFrame !== undefined) window.__frameIntervals.push(time - previousFrame);
        previousFrame = time;
        requestAnimationFrame(recordFrame);
      }
      requestAnimationFrame(recordFrame);
    `);
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== "http://office.test") return route.abort("blockedbyclient");
      if (request.method() !== "GET") mutations.push(url.pathname);
      if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
      if (url.pathname === "/api/environment-packs") {
        catalogStatuses.push(200);
        return route.fulfill({ json: { environments: catalog.definitions, issues: catalog.issues,
          defaultEnvironmentId: catalog.defaultEnvironmentId } });
      }
      if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
      if (url.pathname === "/api/search-capability") return route.fulfill({
        json: { available: false, reason: "Synthetic fixture" },
      });
      if (url.pathname === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
      const file = resolve(output, url.pathname === "/" ? "index.html" : url.pathname.slice(1));
      if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
      return route.fulfill({
        contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
          ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" } as Record<string, string>)[extname(file)] ??
            "application/octet-stream",
        body: await readFile(file),
      });
    });
    await page.clock.setFixedTime(now);
    await page.goto("http://office.test/");
    const canvas = page.locator(".world-host canvas").first();
    await canvas.waitFor({ state: "visible", timeout: 45_000 });
    await page.waitForFunction(() => document.querySelectorAll(".keyboard-agent-actions:not([hidden])").length === 16,
      undefined, { timeout: 45_000 });
    const renderer = await canvas.evaluate(element => {
      const gl = (element as HTMLCanvasElement).getContext("webgl2");
      const extension = gl?.getExtension("WEBGL_debug_renderer_info");
      return gl && extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) as string : "unavailable";
    });
    assert.doesNotMatch(renderer, /swiftshader|llvmpipe|software rasterizer|unavailable/i);
    const session = await context.newCDPSession(page);
    await session.send("Profiler.enable");
    await session.send("Profiler.setSamplingInterval", { interval: 1000 });
    const clockBefore = await page.evaluate(() => performance.now());
    await session.send("Profiler.start");
    const clockAfter = await page.evaluate(() => performance.now());
    await page.evaluate(() => { (window as unknown as { __longTasks: unknown[] }).__longTasks = []; });
    await page.evaluate(() => { (window as unknown as { __frameIntervals: number[] }).__frameIntervals = []; });
    now.setHours(17, 0, 0, 0);
    await page.clock.setFixedTime(now);
    try {
      for (let iteration = 0; iteration < 4; iteration++) {
        t.diagnostic(`drawer cycle ${iteration + 1}`);
        await page.getByRole("button", { name: "Open navigation" }).click();
        const overview = page.getByRole("complementary", { name: "Navigation" });
        await overview.getByRole("tab", { name: "Settings", exact: true }).click();
        await overview.getByRole("combobox", { name: "Designated CEO" }).waitFor();
        await overview.getByRole("button", { name: "Close navigation" }).click({ timeout: 10_000 });
        await openManageAgents(page);
        await page.getByRole("button", { name: /Open Agent 0 conversation/ }).click();
        await page.getByRole("button", { name: "Options for Agent 0" }).click();
        await page.getByText("Agent settings & more options", { exact: true }).click();
        await page.getByRole("button", { name: "Back to conversation" }).click();
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Close Manage" }).click();
        await page.locator("#system-panel").waitFor({ state: "hidden" });
        if (iteration === 1 || iteration === 2) {
          now.setHours(iteration === 1 ? 8 : 17, 0, 0, 0);
          await page.clock.setFixedTime(now);
        }
      }
      if (process.env.HM_OFFICE_STRESS_SCREENSHOT) await page.screenshot({ path: process.env.HM_OFFICE_STRESS_SCREENSHOT });
    } catch (error) {
      t.diagnostic(`drawer failure; body=${(await page.locator("body").innerText()).slice(0, 3_000)}; ` +
        `controls=${JSON.stringify(await page.locator("button").evaluateAll(buttons => buttons.map(button =>
          ({ label: button.getAttribute("aria-label"), text: button.textContent, expanded: button.getAttribute("aria-expanded") }))))}; ` +
        `long tasks=${JSON.stringify(await page.evaluate(() => (window as unknown as { __longTasks: unknown }).__longTasks))}`);
      throw error;
    } finally {
      const { profile } = await session.send("Profiler.stop");
      await session.detach();
      const tasks = await page.evaluate(() =>
        (window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks);
      const largest = [...tasks].sort((a, b) => b.duration - a.duration).slice(0, 5);
      const nodes = new Map(profile.nodes.map(node => [node.id, node]));
      const parents = new Map<number, number>();
      for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
      const samples = largest.map(() => new Map<string, number>());
      let elapsed = (clockBefore + clockAfter) / 2;
      profile.samples?.forEach((id, index) => {
        const delta = (profile.timeDeltas?.[index] ?? 0) / 1000;
        elapsed += delta;
        const taskIndex = largest.findIndex(task => elapsed >= task.start && elapsed < task.start + task.duration);
        if (taskIndex < 0) return;
        const frames: string[] = [];
        let current: number | undefined = id;
        while (current !== undefined && frames.length < 6) {
          const node = nodes.get(current);
          if (!node) break;
          const frame = node.callFrame;
          frames.push(`${frame.functionName || "(anonymous)"} ${frame.url}:${frame.lineNumber + 1}:${frame.columnNumber}`);
          current = parents.get(current);
        }
        const key = frames.join(" <- ");
        samples[taskIndex]!.set(key, (samples[taskIndex]!.get(key) ?? 0) + delta);
      });
      t.diagnostic(`Approximate CPU/long-task correlation; profiler start bracket ${clockBefore.toFixed(1)}–${clockAfter.toFixed(1)} ms: ` +
        JSON.stringify(largest.map((task, index) => ({ ...task, stacks: [...samples[index]!]
          .sort((a, b) => b[1] - a[1]).slice(0, 4) }))));
      if (process.env.HM_OFFICE_PROFILE) {
        await writeFile(process.env.HM_OFFICE_PROFILE, JSON.stringify(profile));
        const indexUrl = profile.nodes.find(node => /\/assets\/index-.*\.js$/.test(node.callFrame.url))?.callFrame.url;
        if (indexUrl) {
          const indexMap = new URL(indexUrl).pathname.split("/").at(-1)! + ".map";
          await copyFile(join(output, "assets", indexMap), `${process.env.HM_OFFICE_PROFILE}.map`);
        }
        const worldUrl = profile.nodes.find(node => /\/assets\/world-.*\.js$/.test(node.callFrame.url))?.callFrame.url;
        if (worldUrl) {
          const worldMap = new URL(worldUrl).pathname.split("/").at(-1)! + ".map";
          await copyFile(join(output, "assets", worldMap), `${process.env.HM_OFFICE_PROFILE}.world.map`);
        }
      }
    }
    const longTasks = await page.evaluate(() =>
      (window as unknown as { __longTasks: { start: number; duration: number }[] }).__longTasks);
    const intervals = await page.evaluate(() =>
      (window as unknown as { __frameIntervals: number[] }).__frameIntervals);
    const sortedIntervals = [...intervals].sort((a, b) => a - b);
    t.diagnostic(`Chrome ${browser.version()}; ${renderer}; four drawer cycles, ` +
      `${longTasks.length} long tasks, maximum ${Math.max(0, ...longTasks.map(task => task.duration)).toFixed(1)} ms; ` +
      `largest ${JSON.stringify([...longTasks].sort((a, b) => b.duration - a.duration).slice(0, 5))}; ` +
      `${intervals.length} frame intervals, p95 ${(sortedIntervals[Math.floor(sortedIntervals.length * .95)] ?? 0).toFixed(1)} ms, ` +
      `max ${Math.max(0, ...intervals).toFixed(1)} ms; catalog statuses ${JSON.stringify(catalogStatuses)}; workers ${JSON.stringify(workers)}`);
    assert.ok(catalogStatuses.includes(200));
    assert.ok(workers.some(url => url.includes("environment-catalog-worker")));
    assert.ok(longTasks.every(task => task.duration < 3_000), "no multi-second route-planning stall during drawer cycles");
    assert.deepEqual(mutations, []);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
