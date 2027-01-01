import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import type { AgentTaskEvent, Room } from "../server/types";
import { ACTIVE_ENVIRONMENT_KEY } from "../agent-inc/game/environment-catalog-keys";
import { LIVE_OFFICE_ENVIRONMENT } from "../agent-inc/game/environment-content";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";
import { projectRoomToWorkstations } from "../agent-inc-live/src/world-projection";
import { SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS } from "../shared/agent-character-roster";
import { livingCampusDraft } from "./fixtures/living-campus-draft";
import { openManageAgents } from "./open-team.js";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();
const hardwareProfile = process.env.HM_CAMPUS_HARDWARE_PROFILE === "1";
const screenshotDirectory = process.env.HM_CAMPUS_SCREENSHOT_DIRECTORY ?? tmpdir();

function colorLuminance(rgb: readonly number[]) {
  return rgb.slice(0, 3).map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  }).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index]!, 0);
}

function contrastRatio(foreground: readonly number[], background: readonly number[]) {
  const top = colorLuminance(foreground), bottom = colorLuminance(background);
  return (Math.max(top, bottom) + .05) / (Math.min(top, bottom) + .05);
}

test("16-agent campus navigation and accepted handoff render at desktop and narrow widths", {
  skip: "The legacy campus navigation and room selector were removed from the live office.",
  timeout: process.env.HM_LIVING_CAMPUS_DRAFT === "1" ? 300_000 : 180_000,
}, async t => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-campus-ui-"));
  await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
  const campus = process.env.HM_LIVING_CAMPUS_DRAFT === "1" ? livingCampusDraft() : loadEnvironmentPacks([{
    fileName: "happymachines.campus.json",
    content: await readFile(join(process.cwd(), "agent-inc/game/environments/happymachines.campus.json"), "utf8"),
  }])[0]!;
  const now = Date.now();
  const handoffAt = now;
  const fixture = {
    schemaVersion: 44, revision: 1, workspace: "/tmp/fixture", connected: true, error: null,
    providerEntry: "complete", providerEntryGeneration: 0, modelProfiles: [],
    agents: Array.from({ length: 16 }, (_, index) => ({
      id: `agent-${index + 1}`, personaId: `persona-${index + 1}`, assignmentId: `assignment-${index + 1}`,
      sessionId: `session-${index + 1}`, deskIndex: index, archived: false, workspace: "/tmp/fixture",
      workspaceKind: "scratch", createdAt: now, updatedAt: now, idleSince: now, phase: "thinking",
      activity: "Working", messages: [],
    })),
    personas: Array.from({ length: 16 }, (_, index) => ({
      id: `persona-${index + 1}`, name: `Avery ${index + 1}`, artId: 0,
      characterDefinitionId: SELECTABLE_AGENT_CHARACTER_DEFINITION_IDS[index],
      createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [], worktrees: [],
    meetings: [{
      id: "synthetic-accepted-handoff", kind: "meeting", status: "completed", sourceTaskId: "synthetic-manager-task",
      sourceAgentId: "agent-1", agenda: "Coordinate the release", participantIds: ["agent-1", "agent-2"],
      sharedText: "", maxTurns: 2, nextIndex: 2, turns: [], summary: "",
      owners: [{ agentId: "agent-2", assignmentId: "assignment-2", task: "Prepare the review",
        startApproved: true, status: "running", taskId: "synthetic-worker-task",
        handoffFromTaskId: "synthetic-manager-task", queuedAt: handoffAt }],
      createdAt: handoffAt - 1, updatedAt: handoffAt,
    }],
    tasks: [
      { id: "synthetic-manager-task", agentId: "agent-1", assignmentId: "assignment-1",
        userMessageId: "manager-prompt", goal: "Coordinate the release", status: "running",
        startedAt: handoffAt - 2, updatedAt: handoffAt, traceIds: [], trace: [],
        events: [
          { id: "manager-started", sequence: 1, type: "task.started", occurredAt: handoffAt - 2, summary: "" },
          { id: "manager-delegated", sequence: 2, type: "task.delegated", occurredAt: handoffAt, summary: "Assigned" },
        ] },
      { id: "synthetic-worker-task", agentId: "agent-2", assignmentId: "assignment-2",
        userMessageId: "worker-prompt", goal: "Prepare the review", sourceMeetingId: "synthetic-accepted-handoff",
        handoffFromTaskId: "synthetic-manager-task", status: "running",
        startedAt: handoffAt - 1, updatedAt: handoffAt, traceIds: [], trace: [],
        events: [
          { id: "worker-started", sequence: 1, type: "task.started", occurredAt: handoffAt - 1, summary: "" },
          { id: "worker-delegated", sequence: 2, type: "task.delegated", occurredAt: handoffAt, summary: "Assigned" },
        ] },
    ],
  };
  const baseRoom = structuredClone(fixture) as unknown as Room;
  const sourceTask = baseRoom.tasks![0]!;
  const workerTask = baseRoom.tasks![1]!;
  const sourceMeeting = baseRoom.meetings![0]!;
  const lifecycleEvent = (id: string, type: AgentTaskEvent["type"], summary: string, sequence: number): AgentTaskEvent => ({
    id, sequence, type, occurredAt: now + sequence, summary,
  });
  const lifecycleStates: { name: string; room: Room; activeTaskId?: string }[] = [
    { name: "idle", room: {
      ...structuredClone(baseRoom), meetings: [], tasks: [],
      agents: baseRoom.agents.map(agent => ({ ...agent, phase: "idle" as const, activity: "Waiting" })),
    } },
    { name: "research", room: {
      ...structuredClone(baseRoom), meetings: [],
      tasks: [{ ...sourceTask, events: [lifecycleEvent("research-tool", "tool.started", "Read project guidance", 1)] }],
      agents: baseRoom.agents.map(agent => agent.id === sourceTask.agentId
        ? { ...agent, phase: "working" as const, activity: "Researching" } : agent),
    }, activeTaskId: sourceTask.id },
    { name: "proposed", room: {
      ...structuredClone(baseRoom), meetings: [],
      tasks: [{ ...sourceTask, events: [lifecycleEvent("proposed", "delegation.proposed", "Suggested a teammate", 1)] }],
    }, activeTaskId: sourceTask.id },
    { name: "accepted-handoff", room: structuredClone(baseRoom), activeTaskId: workerTask.id },
    { name: "implementation", room: {
      ...structuredClone(baseRoom),
      tasks: [sourceTask, { ...workerTask, events: [
        lifecycleEvent("worker-started", "task.started", "Started implementation", 1),
        lifecycleEvent("implementation-tool", "tool.started", "Edit implementation", 2),
      ] }],
      agents: baseRoom.agents.map(agent => agent.id === workerTask.agentId
        ? { ...agent, phase: "working" as const, activity: "Implementing" } : agent),
    }, activeTaskId: workerTask.id },
    { name: "approval", room: {
      ...structuredClone(baseRoom),
      meetings: [{ ...sourceMeeting, owners: [{ ...sourceMeeting.owners[0]!, status: "completed" }] }],
      tasks: [sourceTask, { ...workerTask, status: "completed", completedAt: now + 3, updatedAt: now + 3,
        humanReview: { decision: "accepted", criteria: [], note: "Approved in synthetic replay.", updatedAt: now + 3 },
        events: [lifecycleEvent("review-accepted", "review.accepted", "Human review accepted", 3)] }],
    } },
    { name: "error", room: {
      ...structuredClone(baseRoom),
      meetings: [{ ...sourceMeeting, owners: [{ ...sourceMeeting.owners[0]!, status: "failed" }] }],
      tasks: [sourceTask, { ...workerTask, status: "failed", error: "Synthetic failure",
        events: [lifecycleEvent("worker-failed", "task.failed", "Synthetic failure", 4)] }],
      agents: baseRoom.agents.map(agent => agent.id === workerTask.agentId
        ? { ...agent, phase: "error" as const, activity: "Synthetic failure" } : agent),
    } },
    { name: "verification", room: {
      ...structuredClone(baseRoom),
      tasks: [sourceTask, { ...workerTask, events: [
        lifecycleEvent("verification-started", "verification.started", "Run checks", 5),
      ] }],
    }, activeTaskId: workerTask.id },
    { name: "completion", room: {
      ...structuredClone(baseRoom),
      meetings: [{ ...sourceMeeting, owners: [{ ...sourceMeeting.owners[0]!, status: "completed" }] }],
      tasks: [sourceTask, { ...workerTask, status: "completed", completedAt: now + 6, updatedAt: now + 6,
        finalSummary: "Synthetic work completed.",
        events: [lifecycleEvent("worker-completed", "task.completed", "Completed", 6)] }],
    } },
  ];
  const browser = await chromium.launch({ executablePath: chrome, headless: !hardwareProfile,
    args: hardwareProfile ? ["--enable-gpu"] : [] });
  try {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 740 }]) {
      const context = await browser.newContext({
        viewport, reducedMotion: viewport.width === 1280 ? "no-preference" : "reduce",
      });
      const page = await context.newPage();
      const errors: string[] = [];
      const mutations: string[] = [];
      const requests: string[] = [];
      let pageFixture: Room | undefined;
      page.on("pageerror", error => errors.push(error.message));
      page.on("request", request => requests.push(request.url()));
      await page.addInitScript(`
        localStorage.setItem(${JSON.stringify(ACTIVE_ENVIRONMENT_KEY)}, ${JSON.stringify(campus.id)});
        window.EventSource = class { onmessage = null; addEventListener() {} close() {} };
        if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
        window.__longTasks = [];
        new PerformanceObserver(list => window.__longTasks.push(...list.getEntries().map(entry =>
          ({ start: entry.startTime, duration: entry.duration })))).observe({ type: "longtask", buffered: true });
      `);
      await context.route("**/*", async route => {
        const url = new URL(route.request().url());
        if (url.origin !== "http://office.test") return route.abort("blockedbyclient");
        if (route.request().method() !== "GET") mutations.push(route.request().url());
        if (url.pathname === "/api/state") {
          if (!pageFixture) {
            pageFixture = structuredClone(fixture) as unknown as Room;
            const freshHandoffAt = Date.now();
            pageFixture.meetings![0]!.updatedAt = freshHandoffAt;
            pageFixture.meetings![0]!.owners[0]!.queuedAt = freshHandoffAt;
            pageFixture.tasks![0]!.events![1]!.occurredAt = freshHandoffAt;
            pageFixture.tasks![1]!.events![1]!.occurredAt = freshHandoffAt;
          }
          return route.fulfill({ json: pageFixture });
        }
        if (url.pathname === "/api/environment-packs" && url.searchParams.get("id") === campus.id) {
          return route.fulfill({ json: { environment: campus } });
        }
        if (process.env.HM_LIVING_CAMPUS_DRAFT === "1" &&
            url.pathname === "/api/environment-packs" && !url.searchParams.has("id")) {
          return route.fulfill({ json: { environments: [LIVE_OFFICE_ENVIRONMENT, campus],
            defaultEnvironmentId: LIVE_OFFICE_ENVIRONMENT.id, issues: [] } });
        }
        if (url.pathname === "/api/search-capability") return route.fulfill({
          json: { available: false, reason: "Synthetic fixture" },
        });
        if (url.pathname === "/api/connections/storage-policy") return route.fulfill({
          json: { policy: "automatic-local-v1" },
        });
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const path = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        const file = resolve(output, path);
        if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
        return route.fulfill({
          contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" } as Record<string, string>)[extname(file)] ??
              "application/octet-stream",
          body: await readFile(file),
        });
      });
      await page.goto("http://office.test/");
      await page.evaluate(() => document.documentElement.setAttribute("data-office-theme", "dark"));

      const navigation = page.getByRole("navigation", { name: "Campus zones" });
      try {
        await navigation.waitFor({ state: "visible", timeout: 45_000 });
      } catch (error) {
        console.error("Campus UI diagnostics", {
          errors, requests, body: (await page.locator("body").innerText()).slice(0, 3_000),
          activeEnvironment: await page.evaluate(key => localStorage.getItem(key), ACTIVE_ENVIRONMENT_KEY),
          longTasks: await page.evaluate(() => (window as unknown as { __longTasks: unknown }).__longTasks),
        });
        throw error;
      }
      const controls = navigation.getByRole("button");
      t.diagnostic(`startup long tasks: ${JSON.stringify(await page.evaluate(() =>
        (window as unknown as { __longTasks: unknown }).__longTasks))}`);
      for (const asset of ["copper-idle-typing", "teammate-mint-walk", "teammate-lilac-work",
        "olive-standing"]) {
        assert.ok(requests.some(url => url.includes(asset)), `the authored fixture requests ${asset}`);
      }
      assert.equal(await controls.count(), 4, "overview plus three connected zone controls");
      const zoneControls = controls.filter({ hasText: /active/ });
      assert.equal(await zoneControls.count(), 3);
      assert.match(await zoneControls.nth(0).getAttribute("aria-label") ?? "", /4 active coworkers/);
      assert.match(await zoneControls.nth(1).getAttribute("aria-label") ?? "", /6 active coworkers/);
      assert.match(await zoneControls.nth(2).getAttribute("aria-label") ?? "", /6 active coworkers/);
      await controls.first().focus();
      for (let index = 0; index < 3; index++) {
        await page.keyboard.press("Tab");
        const zone = zoneControls.nth(index);
        assert.equal(await zone.evaluate(element => document.activeElement === element), true,
          `Tab reaches campus zone ${index + 1}`);
        const focusStyle = await zone.evaluate(element => {
          const style = getComputedStyle(element);
          return { visible: element.matches(":focus-visible"), outline: style.outlineStyle, boxShadow: style.boxShadow };
        });
        assert.equal(focusStyle.visible, true, `campus zone ${index + 1} exposes keyboard focus`);
        assert.ok(focusStyle.outline !== "none" || focusStyle.boxShadow !== "none",
          `campus zone ${index + 1} has a visible focus treatment`);
      }
      await page.keyboard.press("Enter");
      await page.locator("canvas").first().waitFor({ state: "visible", timeout: 10_000 });
      await page.waitForTimeout(viewport.width === 1280 ? 1_200 : 400);
      await page.addStyleTag({ content: "*, *::before, *::after { transition-duration: 0s !important; }" });
      const campusContrast: Record<string, number> = {};
      for (const theme of ["light", "dark"]) {
        await page.evaluate(value => document.documentElement.setAttribute("data-office-theme", value), theme);
        await page.waitForTimeout(200);
        const colors = await page.evaluate(() => {
          const label = document.querySelector(".campus-zone small");
          const button = label?.closest(".campus-zone");
          if (!label || !button) throw new Error("Campus zone metadata is unavailable for contrast sampling.");
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!context) throw new Error("Canvas color sampling is unavailable.");
          const background = getComputedStyle(button).backgroundColor;
          context.fillStyle = "#fff";
          context.fillRect(0, 0, 1, 1);
          context.fillStyle = getComputedStyle(label).color;
          context.fillRect(0, 0, 1, 1);
          const foregroundData = context.getImageData(0, 0, 1, 1).data;
          const foreground = [foregroundData[0]!, foregroundData[1]!, foregroundData[2]!];
          context.fillStyle = "#000";
          context.fillRect(0, 0, 1, 1);
          context.fillStyle = background;
          context.fillRect(0, 0, 1, 1);
          const blackData = context.getImageData(0, 0, 1, 1).data;
          const backgroundOnBlack = [blackData[0]!, blackData[1]!, blackData[2]!];
          context.fillStyle = "#fff";
          context.fillRect(0, 0, 1, 1);
          context.fillStyle = background;
          context.fillRect(0, 0, 1, 1);
          const whiteData = context.getImageData(0, 0, 1, 1).data;
          const backgroundOnWhite = [whiteData[0]!, whiteData[1]!, whiteData[2]!];
          return {
            foreground,
            backgrounds: [backgroundOnBlack, backgroundOnWhite],
          };
        });
        campusContrast[theme] = Math.min(...colors.backgrounds.map(background =>
          contrastRatio(colors.foreground, background)));
      }
      await page.evaluate(() => document.documentElement.setAttribute("data-office-theme", "dark"));
      assert.ok(campusContrast.light >= 4.5 && campusContrast.dark >= 4.5,
        `campus metadata contrast remains at least 4.5:1 over the translucent card's full backdrop range: ${JSON.stringify(campusContrast)}`);
      t.diagnostic(`${viewport.width}x${viewport.height}: campus metadata contrast worst-case light=${campusContrast.light.toFixed(2)}:1 dark=${campusContrast.dark.toFixed(2)}:1`);
      if (viewport.width === 390) {
        const motion = await zoneControls.first().evaluate(element => ({
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          transitionProperty: getComputedStyle(element).transitionProperty,
        }));
        assert.equal(motion.reducedMotion, true);
        assert.equal(motion.transitionProperty, "none", "reduced motion removes campus control transitions");
      }
      if (hardwareProfile && viewport.width === 1280) {
        const renderer = await page.locator(".world-host canvas").first().evaluate(element => {
          const canvas = element as HTMLCanvasElement;
          const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
          const info = context?.getExtension("WEBGL_debug_renderer_info");
          return info && context ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unavailable";
        });
        const browserCdp = await browser.newBrowserCDPSession();
        const gpuInfo = await browserCdp.send("SystemInfo.getInfo");
        await browserCdp.detach();
        const gpu = gpuInfo.gpu as {
          devices: Array<{ deviceString: string; driverVendor: string; driverVersion: string }>;
          featureStatus: Record<string, string>;
        };
        t.diagnostic(`Chrome ${browser.version()}; renderer=${renderer}; device=${gpu.devices[0]?.deviceString}; ` +
          `driver=${gpu.devices[0]?.driverVendor} ${gpu.devices[0]?.driverVersion}; ` +
          `WebGL=${gpu.featureStatus.webgl}; GPU compositing=${gpu.featureStatus.gpu_compositing}`);
        assert.doesNotMatch(renderer, /swiftshader|llvmpipe|software rasterizer/i,
          "headful campus scene must use a hardware-backed WebGL renderer");
        assert.match(renderer, /Apple M1|Apple.*Metal/i);
        assert.equal(gpu.featureStatus.webgl, "enabled");
        assert.equal(gpu.featureStatus.gpu_compositing, "enabled");
      }
      await page.screenshot({ path: join(screenshotDirectory, `happymachines-handoff-${viewport.width}.png`) });
      for (let index = 0; index < 3; index++) {
        await zoneControls.nth(index).click();
        await page.waitForTimeout(viewport.width === 1280 ? 800 : 100);
        await page.screenshot({ path: join(screenshotDirectory, `happymachines-campus-zone-${index}-${viewport.width}.png`) });
      }
      await controls.getByText("Campus overview").click();
      await page.screenshot({ path: join(screenshotDirectory, `happymachines-campus-${viewport.width}.png`) });
      if (process.env.HM_LIVING_CAMPUS_DRAFT === "1" && viewport.width === 1280) {
        for (const [label, steps] of [["morning", 16], ["afternoon", 32], ["evening", 40]] as const) {
          await page.getByRole("button", { name: /Office time settings/ }).click();
          const slider = page.getByRole("slider", { name: "Time of day" });
          await slider.focus();
          await slider.press("Home");
          for (let step = 0; step < steps; step++) await slider.press("ArrowRight");
          assert.equal(await slider.getAttribute("aria-valuenow"), String(steps * 30));
          await page.keyboard.press("Escape");
          await controls.getByText("Campus overview").click();
          await page.waitForTimeout(500);
          await page.screenshot({ path: join(screenshotDirectory, `campus-${label}-overview.png`) });
          await zoneControls.nth(2).click();
          await page.waitForTimeout(800);
          await page.screenshot({ path: join(screenshotDirectory, `campus-${label}-engineering.png`) });
        }
      }
      const frameIntervals = await page.evaluate<number[]>(`new Promise(resolveSamples => {
        const samples = [];
        let previous = 0;
        const sample = time => {
          if (previous) samples.push(time - previous);
          previous = time;
          if (samples.length < 60) requestAnimationFrame(sample);
          else resolveSamples(samples);
        };
        requestAnimationFrame(sample);
      })`);
      const sortedIntervals = [...frameIntervals].sort((left, right) => left - right);
      const p95 = sortedIntervals[Math.floor(sortedIntervals.length * 0.95)]!;
      const maximum = sortedIntervals.at(-1)!;
      t.diagnostic(`${viewport.width}x${viewport.height}: 16-agent RAF frame interval p95=${p95.toFixed(1)}ms, max=${maximum.toFixed(1)}ms`);
      if (viewport.width === 1280 && process.env.HM_LIVING_CAMPUS_DRAFT === "1") {
        await page.getByRole("button", { name: "Open Overview" }).click();
        await page.getByRole("tab", { name: "Settings", exact: true }).click();
        for (const [label, isCampus] of [
          ["HappyMachines Office", false], ["HappyMachines Campus", true],
          ["HappyMachines Office", false], ["HappyMachines Campus", true],
        ] as const) {
          const previousCanvas = await page.locator(".world-host canvas").elementHandle();
          assert.ok(previousCanvas);
          await page.getByRole("combobox", { name: "Office world" }).click();
          await page.getByRole("option", { name: new RegExp(label) }).click();
          await page.waitForFunction(canvas => !canvas.isConnected, previousCanvas, { timeout: 45_000 });
          await page.locator(".world-host canvas").waitFor({ state: "visible", timeout: 45_000 });
          assert.equal(await page.locator(".world-host canvas").count(), 1);
          if (isCampus) await navigation.waitFor({ state: "visible", timeout: 45_000 });
          else await navigation.waitFor({ state: "hidden", timeout: 45_000 });
          await previousCanvas.dispose();
        }
        await page.getByRole("complementary", { name: "Overview" }).getByRole("button", { name: "Close Overview" }).click();
      }
      await openManageAgents(page);
      await page.getByRole("button", { name: /Open Avery 1 conversation/ }).click();
      const split = page.locator("#agent-panel-split");
      for (const theme of ["light", "dark"]) {
        await page.evaluate(value => document.documentElement.setAttribute("data-office-theme", value), theme);
        const clipping = await split.evaluate(element => {
          const style = getComputedStyle(element);
          const shell = element.closest('[data-slot="drawer-popup"]');
          if (!shell) throw new Error("Chat drawer shell is missing.");
          return {
            overflow: style.overflow,
            topLeft: style.borderTopLeftRadius,
            topRight: style.borderTopRightRadius,
            shellLeft: getComputedStyle(shell).borderTopLeftRadius,
            shellRight: getComputedStyle(shell).borderTopRightRadius,
          };
        });
        assert.equal(clipping.overflow, "hidden", "chat split clips its child surfaces");
        assert.equal(clipping.topLeft, clipping.shellLeft, "chat split follows the shell's left corner");
        assert.equal(clipping.topRight, clipping.shellRight, "chat split follows the shell's right corner");
        await page.screenshot({ path: join(screenshotDirectory, `happymachines-chat-${theme}-${viewport.width}.png`) });
      }
      if (viewport.width === 1280 && process.env.HM_LIVING_CAMPUS_DRAFT !== "1") {
        for (const stage of lifecycleStates) {
          pageFixture = structuredClone(stage.room);
          const projection = projectRoomToWorkstations(stage.room, campus);
          if (stage.activeTaskId) {
            assert.ok(projection.some(item => item.actor?.activeTask?.id === stage.activeTaskId),
              `${stage.name} is projected into the production workstation scene`);
          }
          await page.reload();
          await page.locator("canvas").first().waitFor({ state: "visible", timeout: 10_000 });
          await page.waitForTimeout(200);
          await page.screenshot({ path: join(screenshotDirectory, `happymachines-campus-lifecycle-${stage.name}.png`) });
        }
      }
      assert.deepEqual(mutations, [], "camera navigation and lifecycle replay must not mutate room state");
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
