import { launchTestBrowser } from "./test-browser.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";

test("CEO stroll follows its scene target and pauses for chat, attention, hidden tabs and reduced motion", {
  timeout: 480_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-ceo-stroll-"));
  const island = loadEnvironmentPacks([{
    fileName: "happymachines.living-company.json",
    content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8"),
  }])[0]!;
  await build({ logLevel: "silent", plugins: [{
    name: "observe-stroll-scene", enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/agent-inc-live/src/office.tsx")) return;
      const marker = "    sceneRef.current = scene;";
      assert.equal(code.split(marker).length, 2);
      return code.replace(marker, `${marker}\n    Object.assign(globalThis, { fixtureStrollScene: scene });`);
    },
  }], build: { outDir: output, emptyOutDir: true } });
  const browser = await launchTestBrowser();
  try {
    for (const width of [1280, 390]) {
      const now = Date.now();
      const fixture = {
        schemaVersion: 46, revision: 1, workspace: "/synthetic", connected: true, error: null,
        providerEntry: "complete", providerEntryGeneration: 0, modelProfiles: [], companyExperience: "ceo",
        ceoAgentId: "agent-0",
        agents: [{ id: "agent-0", name: "Avery", personaId: "persona-0", assignmentId: "assignment-0",
          sessionId: "session-0", deskIndex: 0, archived: false, workspace: "/synthetic", workspaceKind: "scratch",
          createdAt: now, updatedAt: now, idleSince: now, phase: "idle", activity: "Available", messages: [] }],
        personas: [{ id: "persona-0", name: "Avery", artId: 0, homeDepartmentId: "executive",
          capabilities: [], createdAt: now, updatedAt: now, setupCompleted: true,
          profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
        assignments: [], progression: [], projects: [], worktrees: [], meetings: [], tasks: [], workItems: [],
      };
      const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "no-preference" });
      const page = await context.newPage();
      const errors: string[] = [];
      const writes: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        class FixtureEventSource {
          static CLOSED = 2; readyState = 1; onmessage = null;
          constructor() { window.fixtureFeed = this; }
          addEventListener() {} close() { this.readyState = 2; }
        }
        window.EventSource = FixtureEventSource;
      `);
      await page.route("**/*", async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== "http://office.test" || request.method() !== "GET") {
          writes.push(`${request.method()} ${url.pathname}`);
          return route.abort("blockedbyclient");
        }
        if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
        if (url.pathname === "/api/environment-packs") {
          const id = url.searchParams.get("id");
          return route.fulfill({ json: id ? { environment: id === island.id ? island : LIVE_OFFICE_ENVIRONMENT } :
            { environments: [LIVE_OFFICE_ENVIRONMENT, island], defaultEnvironmentId: LIVE_OFFICE_ENVIRONMENT.id, issues: [] } });
        }
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
        if (url.pathname === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = resolve(output, url.pathname === "/" ? "index.html" : url.pathname.slice(1));
        if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
        return route.fulfill({ contentType: ({
          ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
          ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2",
        } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
      });
      try {
        await page.goto("http://office.test/");
        await page.locator("canvas.world-canvas").waitFor({ timeout: 45_000 });
        const close = page.getByRole("button", { name: "Close conversation" });
        if (await close.isVisible()) await close.click();
        const marker = page.locator(".ceo-location-marker");
        const target = page.locator(".keyboard-agent-target");
        await marker.waitFor({ state: "visible", timeout: 45_000 });
        const pos = () => page.evaluate(() => {
          const scene = (globalThis as typeof globalThis & { fixtureStrollScene: { agents: { x: number; z: number }[] } }).fixtureStrollScene;
          return { x: scene.agents[0]!.x, z: scene.agents[0]!.z };
        });
        const image = async (label: string) => {
          if (process.env.CEO_STROLL_SCREENSHOTS) await page.screenshot({
            path: join(process.env.CEO_STROLL_SCREENSHOTS, `ceo-stroll-${width}-${label}.png`),
          });
        };
        const initial = await pos();
        const initialMarker = await marker.evaluate(element => ({ left: element.style.left, top: element.style.top }));
        const initialTarget = await target.locator("..").evaluate(element => ({ left: element.style.left, top: element.style.top }));
        await image("home");
        await page.waitForFunction(({ x, z }) => {
          const scene = (globalThis as typeof globalThis & { fixtureStrollScene: { agents: { x: number; z: number }[] } }).fixtureStrollScene;
          return Math.hypot(scene.agents[0]!.x - x, scene.agents[0]!.z - z) > .45;
        }, initial, { timeout: 50_000 });
        await image("walking");
        assert.notDeepEqual(await marker.evaluate(element => ({ left: element.style.left, top: element.style.top })), initialMarker);
        assert.notDeepEqual(await target.locator("..").evaluate(element => ({ left: element.style.left, top: element.style.top })), initialTarget);
        await page.waitForFunction(({ x, z }) => {
          const scene = (globalThis as typeof globalThis & { fixtureStrollScene: { agents: { x: number; z: number }[] } }).fixtureStrollScene;
          return Math.hypot(scene.agents[0]!.x - x, scene.agents[0]!.z - z) > 2;
        }, initial, { timeout: 90_000 });
        await image("departed");
        await marker.click({ force: true });
        await close.waitFor();
        await page.waitForTimeout(300);
        const paused = await pos();
        await page.waitForTimeout(800);
        assert.deepEqual(await pos(), paused, "chat pauses the walking actor");
        await image("chat");
        await close.click();
        await page.waitForFunction(({ x, z }) => {
          const scene = (globalThis as typeof globalThis & { fixtureStrollScene: { agents: { x: number; z: number }[] } }).fixtureStrollScene;
          return Math.hypot(scene.agents[0]!.x - x, scene.agents[0]!.z - z) > .15;
        }, paused, { timeout: 20_000 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.waitForTimeout(250);
        const reduced = await pos();
        await page.waitForTimeout(800);
        assert.deepEqual(await pos(), reduced, "reduced motion stops the stroll");
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", { configurable: true, value: true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        const hidden = await pos();
        await page.waitForTimeout(800);
        assert.deepEqual(await pos(), hidden, "hidden tabs do not advance the stroll");
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", { configurable: true, value: false });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await page.waitForFunction(({ x, z }) => {
          const scene = (globalThis as typeof globalThis & { fixtureStrollScene: { agents: { x: number; z: number }[] } }).fixtureStrollScene;
          return Math.hypot(scene.agents[0]!.x - x, scene.agents[0]!.z - z) > .1;
        }, hidden, { timeout: 20_000 });
        await page.evaluate(snapshot => {
          const state = globalThis as typeof globalThis & { fixtureFeed: { onmessage: (event: { data: string }) => void } };
          state.fixtureFeed.onmessage({ data: JSON.stringify(snapshot) });
        }, { ...fixture, revision: 2, agents: [{ ...fixture.agents[0], sessionConnection: "paused" }] });
        await page.waitForTimeout(400);
        const attention = await pos();
        await page.waitForTimeout(800);
        assert.deepEqual(await pos(), attention, "connection recovery pauses the stroll");
        await page.evaluate(snapshot => {
          const state = globalThis as typeof globalThis & { fixtureFeed: { onmessage: (event: { data: string }) => void } };
          state.fixtureFeed.onmessage({ data: JSON.stringify(snapshot) });
        }, { ...fixture, revision: 3, agents: [{ ...fixture.agents[0], phase: "working", activity: "Working" }] });
        await page.waitForFunction(() => {
          const scene = (globalThis as typeof globalThis & {
            fixtureStrollScene: { agents: { state: string; taskId?: number }[] };
          }).fixtureStrollScene;
          return scene.agents[0]!.taskId !== undefined && scene.agents[0]!.state === "working";
        }, undefined, { timeout: 15_000 });
        await page.waitForTimeout(800);
        assert.deepEqual(await pos(), attention, "work stops an in-progress stroll");
        assert.deepEqual(writes, [], "animation makes no provider or persistence requests");
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
