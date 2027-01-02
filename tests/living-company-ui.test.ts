import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";
import { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT } from "../agent-inc/game/environment-catalog-keys";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";

test("actual HUD mounts the island and exposes only the CEO as a scene chat target", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required", timeout: 360_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "living-company-ui-"));
  const island = loadEnvironmentPacks([{
    fileName: "happymachines.living-company.json",
    content: await readFile(new URL("../agent-inc/game/environments/happymachines.living-company.json", import.meta.url), "utf8"),
  }])[0]!;
  const now = Date.now();
  const names = ["Avery", "Blair", "Casey", "Drew", "Finley", "Gray", "Harper", "Indigo",
    "Jules", "Kai", "Lane", "Morgan", "Noel", "Oakley", "Parker"];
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
      id: `persona-${index}`, name, artId: index, homeDepartmentId: departments[index % departments.length],
      capabilities: [], createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [], worktrees: [], meetings: [], tasks: [],
    nativeWorkforceHistory: { peakObserved: 0, observedDepartures: 0 },
  };
  let instrumented = false;
  await build({ logLevel: "silent", plugins: [{
    name: "observe-island-notices", enforce: "pre",
    transform(code, id) {
      if (id.endsWith("/agent-inc-live/src/office.tsx")) {
        const marker = "        const workstations = projectedEmployees.workstations;";
        assert.equal(code.split(marker).length, 2);
        return code.replace(marker, `${marker}
          Object.assign(globalThis, { fixtureWorkstations: workstations.map(({ slot, actor }) =>
            ({ slot, key: actor?.key, departing: actor?.departing })) });`);
      }
      if (id.endsWith("/agent-inc/game/living-company-effects.ts")) {
        const marker = "  const composite = createLivingCompanyBloomComposite(bloomComposer.renderTarget2.texture);";
        assert.equal(code.split(marker).length, 2);
        return code.replace(marker, `${marker}
          Object.assign(globalThis, { fixtureBloomBound: composite.uniforms.bloomTexture.value === bloomComposer.renderTarget2.texture });`);
      }
      if (!id.endsWith("/agent-inc/game/world.ts")) return;
      const marker = "        notice.position.y += reducedMotion ? 0 : Math.sin(animationTime * 1.45 + i * 0.9) * 0.09;";
      const cameraMarker = "  const activeCamera = islandCamera ?? camera;";
      assert.equal(code.split(marker).length, 2);
      assert.equal(code.split(cameraMarker).length, 2);
      instrumented = true;
      return code.replace(cameraMarker, `${cameraMarker}
        Object.assign(globalThis, { fixtureIslandCamera: islandCamera });`).replace(marker, `${marker}
        if (livingCompany && model && liveNoticeFrames) {
          const cue = Object.entries(liveNoticeFrames).find(([, texture]) =>
            texture === (notice.material as THREE.MeshBasicMaterial).map)?.[0];
          const state = globalThis as typeof globalThis & { fixtureNotices?: Record<number, unknown> };
          (state.fixtureNotices ??= {})[stationPlacements[i].slot] = {
            cue, x: notice.position.x, y: notice.position.y, z: notice.position.z,
            actorX: model.group.position.x, actorY: model.group.position.y, actorZ: model.group.position.z,
          };
        }`);
    },
  }], build: { outDir: output, emptyOutDir: true } });
  assert.ok(instrumented);
  const browser = await launchTestBrowser();
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 740 }]) {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      let pageFixture = { ...fixture, companyExperience: "legacy" };
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => {
        if (message.type() === "warning" && message.text().includes("Could not")) errors.push(message.text());
      });
      await page.addInitScript(`
        ${viewport.width === 1280 ? `localStorage.setItem(${JSON.stringify(ACTIVE_ENVIRONMENT_KEY)}, "happymachines.office");` : ""}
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
        if (url.pathname === "/api/state") return route.fulfill({ json: pageFixture });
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
      await page.goto("http://office.test/");
      await page.locator("canvas.world-canvas").waitFor({ timeout: 45_000 });
      assert.equal(await page.locator(".world-canvas").getAttribute("aria-label"), "Island view of Living Company");
      assert.equal(await page.evaluate(key => localStorage.getItem(key), ACTIVE_ENVIRONMENT_KEY),
        viewport.width === 1280 ? "happymachines.office" : null);
      pageFixture = fixture;
      await page.reload();
      await page.locator("canvas.world-canvas").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(1500);
      assert.equal(await page.evaluate(() => (globalThis as typeof globalThis & { fixtureBloomBound?: boolean }).fixtureBloomBound),
        true, "the running World composite must read the rendered bloom texture");
      assert.equal(await page.locator(".context-lost").count(), 0);
      assert.equal(await page.locator(".world-canvas").getAttribute("aria-label"), "Island view of Living Company");
      await page.waitForFunction(() => document.querySelectorAll(".keyboard-agent-target").length === 1,
        undefined, { timeout: 15_000 });
      assert.match(await page.locator(".keyboard-agent-target").getAttribute("aria-label") ?? "", /Avery/);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), ACTIVE_ENVIRONMENT_KEY),
        viewport.width === 1280 ? "happymachines.office" : null);
      assert.equal(await page.getByRole("navigation", { name: "Campus zones" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Campus overview" }).count(), 0);
      assert.equal(await page.locator(".top-stats button").count(), 1);
      await page.getByRole("button", { name: /^Chat with your CEO, / }).click();
      await page.getByRole("button", { name: "Close conversation" }).click();
      const activation = await page.evaluate(({ eventName, resultName }) => new Promise<unknown>(resolve => {
        window.addEventListener(resultName, event => resolve((event as CustomEvent).detail), { once: true });
        window.dispatchEvent(new CustomEvent(eventName, { detail: { id: "happymachines.office" } }));
      }), { eventName: ENVIRONMENT_ACTIVATION_EVENT, resultName: ENVIRONMENT_ACTIVATION_RESULT_EVENT });
      assert.match(JSON.stringify(activation), /"applied":false/);
      const crossTabActivation = await page.evaluate(({ key, resultName }) => new Promise<unknown>(resolve => {
        window.addEventListener(resultName, event => resolve((event as CustomEvent).detail), { once: true });
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: "happymachines.office:1" }));
      }), { key: ACTIVATE_ENVIRONMENT_KEY, resultName: ENVIRONMENT_ACTIVATION_RESULT_EVENT });
      assert.match(JSON.stringify(crossTabActivation), /"applied":false/);
      assert.equal(await page.locator(".world-canvas").getAttribute("aria-label"), "Island view of Living Company");
      await page.getByRole("button", { name: "Open navigation" }).click();
      assert.equal(await page.getByText("Company history", { exact: true }).isVisible(), true);
      assert.equal(await page.getByText("At least 0 observed at once · at least 0 confirmed departures").isVisible(), true);
      assert.equal(await page.getByText("Fictional valuation: $100,000").isVisible(), true);
      await page.getByRole("tab", { name: "Settings", exact: true }).click();
      await page.getByRole("combobox", { name: "Designated CEO" }).waitFor();
      assert.equal(await page.getByRole("combobox", { name: "Office world" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Open room workbench" }).count(), 0);
      await page.getByRole("complementary", { name: "Navigation" }).getByRole("button", { name: "Close navigation" }).click();
      await page.waitForTimeout(500);
      assert.equal(await page.getByRole("slider", { name: "Camera tilt" }).isVisible(), true);
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `island-${viewport.width}.png`),
      });
      if (process.env.LIVING_COMPANY_SCREENSHOTS && !process.env.LIVING_COMPANY_HUD_ONLY) {
        await page.getByRole("button", { name: /Office time settings/ }).click();
        const clock = page.getByRole("slider", { name: "Time of day" });
        await clock.focus();
        await clock.press("End");
        for (let i = 0; i < 11; i++) await clock.press("ArrowLeft");
        for (const hour of [18, 19, 20, 21, 22]) {
          assert.equal(await clock.getAttribute("aria-valuetext"), `${hour}:00`);
          await page.keyboard.press("Escape");
          await page.waitForTimeout(350);
          await page.screenshot({ path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `atmosphere-${viewport.width}-${hour}.png`) });
          if (hour < 22) {
            await page.getByRole("button", { name: /Office time settings/ }).click();
            await clock.focus();
            await clock.press("ArrowRight");
            await clock.press("ArrowRight");
          }
        }
        await page.getByRole("button", { name: /Office time settings/ }).click();
        assert.equal(await clock.getAttribute("aria-valuetext"), "22:00");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `bloom-night-${viewport.width}.png`) });
        await page.evaluate(() => {
          const camera = (globalThis as typeof globalThis & {
            fixtureIslandCamera: { zoom: number; updateProjectionMatrix(): void };
          }).fixtureIslandCamera;
          camera.zoom = 1.2 ** 4;
          camera.updateProjectionMatrix();
        });
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `bloom-close-${viewport.width}.png`) });
        await page.evaluate(width => {
          const camera = (globalThis as typeof globalThis & {
            fixtureIslandCamera: {
              position: { set(x: number, y: number, z: number): void };
              zoom: number; lookAt(x: number, y: number, z: number): void; updateProjectionMatrix(): void;
            };
          }).fixtureIslandCamera;
          camera.position.set(12.9, 21.8, 25);
          camera.lookAt(-6.1, .8, -3);
          camera.zoom = width < 600 ? 3.3 : 2.2;
          camera.updateProjectionMatrix();
        }, viewport.width);
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `bloom-workshop-${viewport.width}.png`) });
        await page.reload();
        await page.locator("canvas.world-canvas").waitFor({ timeout: 45_000 });
        await page.getByRole("button", { name: "Close conversation" }).click();
        await page.waitForTimeout(500);
      }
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
      await page.waitForTimeout(200); // The panel restores focus on a delayed close timer.
      const slots = await page.evaluate(() => {
        const workstations = (globalThis as typeof globalThis & {
          fixtureWorkstations: { slot: number; key?: string }[];
        }).fixtureWorkstations;
        return ["session-0"].map(key => {
          const station = workstations.find(item => item.key === key);
          if (!station) throw new Error(`Missing workstation for ${key}`);
          return station.slot;
        });
      });
      const send = async (snapshot: typeof fixture) => page.evaluate(value => {
        const feed = (window as unknown as { fixtureFeed: { onmessage: (event: { data: string }) => void } }).fixtureFeed;
        feed.onmessage({ data: JSON.stringify(value) });
      }, snapshot);
      const expectCues = async (expected: readonly string[]) => page.waitForFunction(({ slots, expected }) => {
        const states = (globalThis as typeof globalThis & { fixtureNotices?: Record<number, {
          cue: string; x: number; y: number; z: number; actorX: number; actorY: number; actorZ: number;
        }> }).fixtureNotices;
        return slots.every((slot, index) => {
          const notice = states?.[slot];
          return notice?.cue === expected[index] && notice.x === notice.actorX &&
            notice.z === notice.actorZ && notice.y > notice.actorY;
        });
      }, { slots, expected }, { timeout: 10_000 });
      const active = structuredClone(fixture);
      active.revision = 2;
      active.agents[0]!.phase = "thinking";
      active.agents[1]!.phase = "working";
      const task = (agentIndex: number, eventType: string, title: string) => ({
        id: `task-${agentIndex}`, agentId: `agent-${agentIndex}`, assignmentId: `assignment-${agentIndex}`,
        userMessageId: `message-${agentIndex}`, goal: "Synthetic fixture", status: "running",
        startedAt: now, updatedAt: now, traceIds: eventType === "tool.started" ? ["trace"] : [],
        trace: eventType === "tool.started" ? [{ id: "trace", title, toolName: title, status: "running" }] : [],
        events: [{ id: `event-${agentIndex}`, sequence: 1, type: eventType, occurredAt: now,
          summary: title, ...(eventType === "tool.started" ? { traceStepId: "trace" } : {}) }],
      });
      Object.assign(active, { tasks: [task(0, "task.delegated", "Delegated"), task(1, "tool.started", "Frobulator")] });
      await send(active);
      await expectCues(["delegating"]);
      const stopped = structuredClone(active);
      stopped.revision++;
      stopped.agents[0]!.phase = "permission";
      stopped.agents[1]!.phase = "idle";
      stopped.agents[1]!.idleSince = Date.now();
      Object.assign(stopped, { tasks: [task(0, "task.delegated", "Delegated"),
        { ...task(1, "tool.started", "Frobulator"), status: "cancelled", completedAt: Date.now() }] });
      await send(stopped);
      await expectCues(["blocked"]);
      const finished = structuredClone(stopped);
      finished.revision++;
      finished.agents[0]!.phase = "error";
      Object.assign(finished, { tasks: [task(0, "task.failed", "Failed"),
        { ...task(1, "task.completed", "Completed"), status: "completed", completedAt: Date.now() }] });
      await send(finished);
      await expectCues(["blocked"]);
      active.revision = 5;
      stopped.revision = 6;
      await page.evaluate(snapshots => {
        const feed = (window as unknown as { fixtureFeed: { onmessage: (event: { data: string }) => void } }).fixtureFeed;
        for (const snapshot of snapshots) feed.onmessage({ data: JSON.stringify(snapshot) });
      }, [active, stopped]);
      await expectCues(["blocked"]);
      const joined = structuredClone(fixture);
      joined.revision = 7;
      joined.agents.forEach(agent => { agent.idleSince = Date.now(); });
      joined.personas.push({ ...joined.personas[1]!, id: "persona-00", name: "Ellis" });
      joined.agents.unshift({
        ...joined.agents[1]!, id: "agent-00", name: "Ellis", personaId: "persona-00", sessionId: "session-00",
        assignmentId: "assignment-00", deskIndex: 15,
      });
      await page.evaluate(snapshot => {
        const feed = (window as unknown as { fixtureFeed: { onmessage: (event: { data: string }) => void } }).fixtureFeed;
        feed.onmessage({ data: JSON.stringify(snapshot) });
      }, joined);
      await page.waitForFunction(() => {
        const stations = (globalThis as typeof globalThis & {
          fixtureWorkstations?: { key?: string }[];
        }).fixtureWorkstations;
        return stations?.some(station => station.key === "session-0") &&
          !stations.some(station => station.key === "session-00" || station.key === "session-1");
      });
      assert.equal(await page.locator(".keyboard-agent-target").count(), 1);
      assert.equal(await page.getByRole("button", { name: /Inspect (Ellis|Blair) at desk/ }).count(), 0);
      const nativeWorking = structuredClone(fixture);
      nativeWorking.revision = 8;
      Object.assign(nativeWorking, {
        assignments: [{ id: "assignment-0", sessionId: "session-0", modelProfile: { engine: "chatgpt-plan" } }],
        nativeWorkers: [{ provider: "codex", workerId: "worker-1", agentId: "agent-0", sessionId: "session-0",
          status: "working", firstObservedAt: now, updatedAt: now, taskId: "task-0" }],
        tasks: [{ ...task(0, "tool.started", "Delegated work"), trace: [{
          id: "native-trace", toolCallId: "codex-contractor:worker-1", toolName: "task",
          title: "Delegated work", status: "running", startedAt: now,
        }] }],
      });
      await send(nativeWorking);
      await page.waitForFunction(() => (globalThis as typeof globalThis & {
        fixtureWorkstations?: { key?: string }[];
      }).fixtureWorkstations?.some(station => station.key === "codex:session-0:worker-1"));
      const employeeButton = page.getByRole("button", { name: /^Inspect .* at desk/ });
      await employeeButton.waitFor({ state: "visible", timeout: 10_000 });
      await employeeButton.focus();
      await employeeButton.press("Enter");
      await page.getByText("Codex native subagent · Working").waitFor({ timeout: 10_000 });
      const employeeDetails = page.locator('[aria-label$="employee details"]');
      assert.equal(await employeeDetails.getByRole("textbox").count(), 0);
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `synthetic-worker-active-${viewport.width}.png`),
      });
      const nativeCompleted = structuredClone(nativeWorking);
      nativeCompleted.revision = 9;
      Object.assign(nativeCompleted, {
        nativeWorkers: [{ provider: "codex", workerId: "worker-1", agentId: "agent-0", sessionId: "session-0",
          status: "completed", firstObservedAt: now, updatedAt: now, taskId: "task-0" }],
      });
      await send(nativeCompleted);
      await page.getByText("Codex native subagent · Assignment completed; availability unconfirmed").waitFor();
      assert.equal(await employeeButton.count(), 1);
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `synthetic-worker-unconfirmed-${viewport.width}.png`),
      });
      nativeWorking.revision = 10;
      await send(nativeWorking);
      await page.getByText("Codex native subagent · Working").waitFor();
      const nativeFinished = structuredClone(nativeWorking);
      nativeFinished.revision = 11;
      Object.assign(nativeFinished, { tasks: [{ ...task(0, "task.completed", "Completed"), status: "completed" }],
        nativeWorkers: [{ provider: "codex", workerId: "worker-1", agentId: "agent-0", sessionId: "session-0",
          status: "released", firstObservedAt: now, updatedAt: now, taskId: "task-0" }] });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await send(nativeFinished);
      await page.waitForFunction(() => (globalThis as typeof globalThis & {
        fixtureWorkstations?: { key?: string; departing?: boolean }[];
      }).fixtureWorkstations?.some(station => station.key === "codex:session-0:worker-1" && station.departing));
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `synthetic-worker-departing-${viewport.width}.png`),
      });
      await page.waitForFunction(() => !(globalThis as typeof globalThis & {
        fixtureWorkstations?: { key?: string }[];
      }).fixtureWorkstations?.some(station => station.key === "codex:session-0:worker-1"));
      await page.getByText("Codex native subagent · Released by the runtime").waitFor();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.keyboard.press("Escape");
      if (process.env.LIVING_COMPANY_SCREENSHOTS) await page.screenshot({
        path: join(process.env.LIVING_COMPANY_SCREENSHOTS, `synthetic-worker-released-${viewport.width}.png`),
      });
      joined.revision = 12;
      await send(joined);
      await expectCues(["idle"]);
      if (viewport.width === 1280) {
        const cameraState = () => page.evaluate(() => {
          const camera = (window as unknown as { fixtureIslandCamera: {
            position: { x: number; y: number; z: number }; zoom: number;
          } }).fixtureIslandCamera;
          return { x: camera.position.x, y: camera.position.y, z: camera.position.z, zoom: camera.zoom };
        });
        const canvas = page.locator("canvas.world-canvas");
        const bounds = await canvas.boundingBox();
        assert.ok(bounds);
        const beforePan = await cameraState();
        await page.mouse.move(bounds.x + bounds.width * .85, bounds.y + bounds.height * .7);
        await page.mouse.down();
        await page.mouse.move(bounds.x + bounds.width * .75, bounds.y + bounds.height * .7, { steps: 5 });
        await page.mouse.up();
        await page.waitForFunction(before => {
          const camera = (window as unknown as { fixtureIslandCamera: { position: { x: number; z: number } } }).fixtureIslandCamera;
          return Math.hypot(camera.position.x - before.x, camera.position.z - before.z) > .01;
        }, beforePan);
        const beforeZoom = await cameraState();
        await page.mouse.wheel(0, -200);
        await page.waitForFunction(zoom => (window as unknown as {
          fixtureIslandCamera: { zoom: number };
        }).fixtureIslandCamera.zoom !== zoom, beforeZoom.zoom);
        const beforeTilt = await cameraState();
        const tilt = page.getByRole("slider", { name: "Camera tilt" });
        await tilt.focus();
        await tilt.press("ArrowUp");
        await page.waitForFunction(y => (window as unknown as {
          fixtureIslandCamera: { position: { y: number } };
        }).fixtureIslandCamera.position.y !== y, beforeTilt.y);
        for (const [dx, dy] of [[60, 0], [-60, 0], [0, 60], [0, -60]]) {
          const before = await cameraState();
          const startX = bounds.x + bounds.width * .78, startY = bounds.y + bounds.height * .72;
          await page.mouse.move(startX, startY);
          await page.mouse.down();
          await page.mouse.move(startX + dx, startY + dy, { steps: 4 });
          await page.mouse.up();
          await page.waitForFunction(({ before, dx, dy }) => {
            const camera = (window as unknown as { fixtureIslandCamera: { position: { x: number; z: number } } }).fixtureIslandCamera;
            const x = camera.position.x - before.x, z = camera.position.z - before.z;
            return dx ? x * dx < -.01 && z * dx > .01 : x * dy < -.01 && z * dy < -.01;
          }, { before, dx, dy });
        }
        const supported = await page.locator("canvas.world-canvas").evaluate(canvas => {
          const gl = (canvas as HTMLCanvasElement).getContext("webgl2");
          const extension = gl?.getExtension("WEBGL_lose_context");
          if (!extension) return false;
          (window as unknown as { fixtureContext: WEBGL_lose_context }).fixtureContext = extension;
          extension.loseContext();
          return true;
        });
        assert.ok(supported, "synthetic browser must support WebGL context recovery");
        await page.locator(".context-lost").waitFor({ timeout: 10_000 });
        await page.evaluate(() => {
          const fixture = window as unknown as { fixtureContext: WEBGL_lose_context; fixtureNotices: Record<number, unknown> };
          fixture.fixtureNotices = {};
          fixture.fixtureContext.restoreContext();
        });
        await page.locator(".context-lost").waitFor({ state: "hidden", timeout: 15_000 });
        await page.locator("canvas.world-canvas").waitFor({ timeout: 15_000 });
        await expectCues(["idle", "idle"]);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
