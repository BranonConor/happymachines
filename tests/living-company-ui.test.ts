import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { ACTIVE_ENVIRONMENT_KEY } from "../agent-inc/game/environment-catalog-keys";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("actual HUD mounts the island and selects real fixture identities on desktop and mobile", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "living-company-ui-"));
  const island = loadEnvironmentPacks([{
    fileName: "happymachines.living-company.json",
    content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8"),
  }])[0]!;
  const now = Date.now();
  const names = ["Avery", "Blair", "Casey", "Drew"];
  const departments = ["executive", "operations", "research", "quality"];
  const fixture = {
    schemaVersion: 46, revision: 1, workspace: "/synthetic", connected: true, error: null,
    providerEntry: "complete", providerEntryGeneration: 0, modelProfiles: [], companyExperience: "ceo", ceoAgentId: "agent-0",
    agents: names.map((name, index) => ({
      id: `agent-${index}`, name, personaId: `persona-${index}`, assignmentId: `assignment-${index}`,
      sessionId: `session-${index}`, deskIndex: index, archived: false, workspace: "/synthetic",
      workspaceKind: "scratch", createdAt: now, updatedAt: now, idleSince: now, phase: "idle", activity: "Available", messages: [],
    })),
    personas: names.map((name, index) => ({
      id: `persona-${index}`, name, artId: index, homeDepartmentId: departments[index],
      capabilities: [], createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [], worktrees: [], meetings: [], tasks: [],
  };
  await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 740 }]) {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => {
        if (message.type() === "warning" && message.text().includes("Could not")) errors.push(message.text());
      });
      await page.addInitScript(`
        ${viewport.width === 1280 ? `localStorage.setItem(${JSON.stringify(ACTIVE_ENVIRONMENT_KEY)}, ${JSON.stringify(island.id)});` : ""}
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        class FixtureEventSource {
          static CLOSED = 2; readyState = 1; onmessage = null;
          constructor() { window.fixtureFeed = this; }
          addEventListener() {} close() { this.readyState = 2; }
        }
        Object.assign(window, { EventSource: FixtureEventSource });
      `);
      await page.route("**/*", async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== "http://office.test" || request.method() !== "GET") return route.abort("blockedbyclient");
        if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
        if (url.pathname === "/api/environment-packs") {
          const id = url.searchParams.get("id");
          return route.fulfill({ json: id ? { environment: id === island.id ? island : LIVE_OFFICE_ENVIRONMENT } :
            { environments: [LIVE_OFFICE_ENVIRONMENT, island], defaultEnvironmentId: LIVE_OFFICE_ENVIRONMENT.id, issues: [] } });
        }
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (url.pathname === "/api/connections/storage-policy") return route.fulfill({ json: { policy: "automatic-local-v1" } });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = resolve(output, url.pathname === "/" ? "index.html" : url.pathname.slice(1));
        if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
        return route.fulfill({ contentType: ({
          ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
          ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2",
        } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
      });
      await page.goto("http://office.test/");
      await page.getByRole("navigation", { name: "Campus zones" }).waitFor({ timeout: 45_000 });
      await page.locator("canvas.world-canvas").waitFor();
      await page.waitForTimeout(1500);
      assert.equal(await page.locator(".context-lost").count(), 0);
      assert.equal(await page.locator(".world-canvas").getAttribute("aria-label"), "Island view of Living Company");
      await page.getByRole("button", { name: "Close conversation" }).click();
      await page.waitForTimeout(500);
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `island-${viewport.width}.png`),
      });
      const ceo = page.locator('.keyboard-agent-target[aria-label^="Chat with Avery at desk"]');
      await ceo.waitFor({ state: "visible", timeout: 15_000 });
      const bounds = await ceo.boundingBox();
      assert.ok(bounds);
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.getByRole("complementary", { name: /Avery/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Close conversation" }).click();
      await ceo.focus();
      await ceo.press("Enter");
      await page.getByRole("complementary", { name: /Avery/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Close conversation" }).click();
      await page.getByRole("complementary", { name: /Avery/ }).waitFor({ state: "hidden" });
      const worker = page.locator('.keyboard-agent-target[aria-label^="Inspect Blair at desk"]');
      await worker.waitFor({ state: "visible", timeout: 15_000 });
      await worker.focus();
      await worker.press("Enter");
      const inspector = page.getByRole("complementary", { name: /Blair.*worker inspector/i });
      await inspector.waitFor({ timeout: 10_000 });
      assert.equal(await inspector.locator("textarea").count(), 0);
      const joined = structuredClone(fixture);
      joined.revision++;
      joined.personas.push({ ...joined.personas[1]!, id: "persona-00", name: "Ellis" });
      joined.agents.unshift({
        ...joined.agents[1]!, id: "agent-00", name: "Ellis", personaId: "persona-00", sessionId: "session-00",
        assignmentId: "assignment-00", deskIndex: 4,
      });
      await page.evaluate(snapshot => {
        const feed = (window as unknown as { fixtureFeed: { onmessage: (event: { data: string }) => void } }).fixtureFeed;
        feed.onmessage({ data: JSON.stringify(snapshot) });
      }, joined);
      await page.getByRole("button", { name: /Inspect Ellis at desk/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: /Inspect Blair at desk/ }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("complementary", { name: /Blair.*worker inspector/i }).waitFor({ timeout: 10_000 });
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
