import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";
import { ACTIVE_ENVIRONMENT_KEY } from "../agent-inc/game/environment-catalog-keys";
import { approvedSpriteAssetById, approvedSpriteUrl } from "../agent-inc/game/asset-registry";
import { SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS } from "../shared/agent-character-roster";
import characterIds from "./fixtures/company-campus-character-ids.json";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("company campus maps real identities through picking, focus and streamed changes", {
  skip: "The legacy campus is no longer a selectable live office; Living Company coverage replaces this journey.", timeout: 180_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-company-campus-ui-"));
  const campus = loadEnvironmentPacks([{
    fileName: "happymachines.company-campus.json",
    content: await readFile(new URL("../agent-inc/game/environments/happymachines.company-campus.json", import.meta.url), "utf8"),
  }])[0]!;
  const names = ["Avery", "Blair", "Casey", "Drew", "Ellis", "Finley", "Gray", "Harper",
    "Indigo", "Jules", "Kai", "Lane", "Morgan", "Noel", "Oakley", "Parker"];
  const departments = ["executive", "research", "design", "engineering", "quality", "operations"];
  assert.deepEqual(characterIds, [...SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS]);
  const expectedCharacterImages = await Promise.all(characterIds.map(async id => {
    const pack = JSON.parse(await readFile(new URL(`../agent-inc/game/characters/${id}.json`, import.meta.url), "utf8")) as {
      characters: { spriteArt: { idle: { assetId: string } } }[];
    };
    const asset = approvedSpriteAssetById(pack.characters[0]!.spriteArt.idle.assetId);
    assert.ok(asset?.sceneEligible && asset.status?.startsWith("approved"), `${id} must use approved scene art`);
    return approvedSpriteUrl(asset);
  }));
  for (const id of ["studio-oak-desk-review-02", "studio-task-chair-review-01"]) {
    const asset = approvedSpriteAssetById(id);
    assert.ok(asset?.sceneEligible && asset.status?.startsWith("approved"), `${id} must be approved`);
  }
  const now = Date.now();
  const fixture = {
    schemaVersion: 44, revision: 1, workspace: "/synthetic", connected: true, error: null,
    providerEntry: "complete", providerEntryGeneration: 0, modelProfiles: [], companyExperience: "ceo", ceoAgentId: "agent-0",
    agents: names.map((name, index) => ({
      id: `agent-${index}`, name, personaId: `persona-${index}`, assignmentId: `assignment-${index}`,
      sessionId: `session-${index}`, deskIndex: index, archived: false, workspace: "/synthetic",
      workspaceKind: "scratch", createdAt: now, updatedAt: now, idleSince: now, phase: "idle", activity: "Available", messages: [],
    })),
    personas: names.map((name, index) => ({
      id: `persona-${index}`, name, artId: index, characterDefinitionId: characterIds[index],
      homeDepartmentId: departments[index % departments.length],
      capabilities: [], createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [], worktrees: [], meetings: [], tasks: [],
  };
  let instrumented = false;
  await build({ logLevel: "silent", plugins: [{ name: "trace-campus-sprite-loads", enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/agent-inc/game/world.ts")) return;
      const needle = "  const loadCatalogSprite = (id: string) => {";
      assert.equal(code.split(needle).length, 2);
      instrumented = true;
      return code.replace(needle, `${needle}
        ((globalThis as typeof globalThis & { __campusSpriteLoads?: { environment: string; id: string }[] })
          .__campusSpriteLoads ??= []).push({ environment: environment.id, id });`);
    },
  }], build: { outDir: output, emptyOutDir: true } });
  assert.ok(instrumented);
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 740 }]) {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      const errors: string[] = [], external: string[] = [];
      const images = new Set<string>();
      const mutations: { path: string; body: unknown }[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => {
        if (message.type() === "warning" && message.text().includes("Could not load")) errors.push(message.text());
      });
      page.on("response", response => {
        if (response.url().endsWith(".png") && response.ok()) images.add(new URL(response.url()).pathname);
        else if (response.url().endsWith(".png") && !response.ok()) errors.push(`${response.status()} ${response.url()}`);
      });
      await page.addInitScript(`
        localStorage.setItem(${JSON.stringify(ACTIVE_ENVIRONMENT_KEY)}, ${JSON.stringify(campus.id)});
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        class FixtureEventSource {
          static CLOSED = 2;
          readyState = 1;
          onmessage = null;
          constructor() {
            window.campusTestFeed = this;
          }
          addEventListener() {}
          close() { this.readyState = 2; }
        }
        Object.assign(window, { EventSource: FixtureEventSource });
      `);
      await page.route("**/*", async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== "http://office.test") { external.push(url.href); return route.abort("blockedbyclient"); }
        if (request.method() !== "GET") {
          mutations.push({ path: url.pathname, body: request.postDataJSON() });
          return route.fulfill({ status: 403, json: { error: "Synthetic fixture rejects writes" } });
        }
        if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
        if (url.pathname === "/api/environment-packs") {
          const id = url.searchParams.get("id");
          if (id) return route.fulfill({ json: { environment: id === campus.id ? campus : LIVE_OFFICE_ENVIRONMENT } });
          return route.fulfill({ json: { environments: [LIVE_OFFICE_ENVIRONMENT, campus],
            defaultEnvironmentId: LIVE_OFFICE_ENVIRONMENT.id, issues: [] } });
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
      const navigation = page.getByRole("navigation", { name: "Campus zones" });
      await navigation.waitFor({ timeout: 45_000 });
      await page.locator("canvas.world-canvas").waitFor();
      await page.waitForFunction(() => {
        const loads = (globalThis as unknown as { __campusSpriteLoads?: { environment: string; id: string }[] }).__campusSpriteLoads ?? [];
        return ["studio-oak-desk-review-02", "studio-task-chair-review-01", "modern-sleek-monitor-01"]
          .every(id => loads.some(load => load.environment === "happymachines.company-campus" && load.id === id));
      }, null, { timeout: 15_000 });
      await page.waitForFunction(paths => paths.every(path => performance.getEntriesByType("resource")
        .some(entry => new URL(entry.name).pathname === path)), expectedCharacterImages, { timeout: 45_000 });
      assert.deepEqual(expectedCharacterImages.filter(path => !images.has(path)), []);
      assert.ok([...images].some(path => path.endsWith("/computers/modern-sleek-monitor.png")));
      await page.getByRole("button", { name: "Close conversation" }).click();
      assert.equal(await navigation.getByRole("button").count(), 8);
      await navigation.getByRole("button", { name: /Focus Engineering/ }).click();
      const parker = page.locator('.keyboard-agent-target[aria-label^="Chat with Parker at desk"]');
      await parker.waitFor({ state: "visible", timeout: 15_000 });
      const bounds = await parker.boundingBox();
      assert.ok(bounds);
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.getByRole("complementary", { name: /Parker/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Close conversation" }).click();
      await parker.focus();
      await parker.press("Enter");
      await page.getByRole("complementary", { name: /Parker/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Close conversation" }).click();
      const casey = page.locator('.keyboard-agent-target[aria-label^="Chat with Casey at desk"]');
      assert.ok(Number(await casey.getAttribute("data-agent-desk")) >= 7);
      const changed = structuredClone(fixture);
      changed.revision = 2;
      changed.ceoAgentId = "agent-1";
      changed.personas[2]!.homeDepartmentId = "engineering";
      changed.agents[2]!.sessionId = "reconnected-casey";
      await page.evaluate(snapshot => {
        const feed = (window as unknown as { campusTestFeed: { onmessage: (event: { data: string }) => void } }).campusTestFeed;
        feed.onmessage({ data: JSON.stringify(snapshot) });
      }, changed);
      await page.waitForFunction(() => document.querySelector('.keyboard-agent-target[aria-label^="Chat with Blair at desk"]')
        ?.getAttribute("data-agent-desk") === "0", null, { timeout: 10_000 });
      const caseySlot = Number(await casey.getAttribute("data-agent-desk"));
      assert.ok(caseySlot >= 10 && caseySlot <= 12, `reassigned Casey was at ${caseySlot}`);
      await casey.focus();
      await casey.press("Enter");
      await page.getByRole("complementary", { name: /Casey/ }).waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Close conversation" }).click();
      await navigation.getByRole("button", { name: /Focus CEO office/ }).click();
      const blair = page.locator('.keyboard-agent-target[aria-label^="Chat with Blair at desk"]');
      await blair.focus();
      await blair.press("Enter");
      await page.getByRole("button", { name: "Options for Blair" }).click();
      await page.getByRole("menuitem", { name: "Agent settings & more options" }).click();
      await page.getByRole("button", { name: "Assign desk…" }).click();
      const workspace = page.locator(".scene-desk-popover");
      await workspace.waitFor({ timeout: 10_000 });
      assert.match(await workspace.innerText(), /Currently here: Blair/);
      assert.match(await workspace.innerText(), /Assigning changes saved home desk 2/);
      await workspace.getByRole("button", { name: /Casey/ }).click();
      assert.deepEqual(errors, []);
      assert.deepEqual(external, []);
      assert.deepEqual(mutations, [{ path: "/api/move-desk", body: {
        agentId: "agent-2", deskIndex: 1, expectedDeskIndex: 2, expectedOccupantId: "agent-1",
      } }]);
      await page.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
