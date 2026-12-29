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
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs.js";
import { projectRoomToWorkstations } from "../agent-inc-live/src/world-projection";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("16-agent campus navigation and accepted handoff render at desktop and narrow widths", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async t => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-campus-ui-"));
  await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
  const campus = loadEnvironmentPacks([{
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
      id: `persona-${index + 1}`, name: `Avery ${index + 1}`, artId: 0, createdAt: now, updatedAt: now,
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
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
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
      `);
      await context.route("http://office.test/**", async route => {
        if (route.request().method() !== "GET") mutations.push(route.request().url());
        const url = new URL(route.request().url());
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

      const navigation = page.getByRole("navigation", { name: "Campus zones" });
      try {
        await navigation.waitFor({ state: "visible", timeout: 10_000 });
      } catch (error) {
        console.error("Campus UI diagnostics", {
          errors, requests, body: (await page.locator("body").innerText()).slice(0, 3_000),
          activeEnvironment: await page.evaluate(key => localStorage.getItem(key), ACTIVE_ENVIRONMENT_KEY),
        });
        throw error;
      }
      const controls = navigation.getByRole("button");
      assert.equal(await controls.count(), 4, "overview plus three connected zone controls");
      const zoneControls = controls.filter({ hasText: /active/ });
      assert.equal(await zoneControls.count(), 3);
      assert.match(await zoneControls.nth(0).getAttribute("aria-label") ?? "", /4 active coworkers/);
      assert.match(await zoneControls.nth(1).getAttribute("aria-label") ?? "", /6 active coworkers/);
      assert.match(await zoneControls.nth(2).getAttribute("aria-label") ?? "", /6 active coworkers/);
      await page.locator("canvas").first().waitFor({ state: "visible", timeout: 10_000 });
      await page.waitForTimeout(viewport.width === 1280 ? 1_200 : 400);
      await page.screenshot({ path: `/tmp/happymachines-handoff-${viewport.width}.png` });
      for (let index = 0; index < 3; index++) await zoneControls.nth(index).click();
      await controls.getByText("Campus overview").click();
      await page.screenshot({ path: `/tmp/happymachines-campus-${viewport.width}.png` });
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
      if (viewport.width === 1280) {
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
          await page.screenshot({ path: `/tmp/happymachines-campus-lifecycle-${stage.name}.png` });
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
