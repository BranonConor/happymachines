import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Route } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("synthetic chat to code review keeps in-flight checks on their own tasks", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-check-journey-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const now = Date.now();
    const repository = { fullName: "fixture/project", name: "project", owner: "fixture", defaultBranch: "main" };
    const fixture = {
      revision: 1, schemaVersion: 39, connected: true, error: null, workspace: "/synthetic",
      agents: ["a", "b"].map((id, deskIndex) => ({
        id, personaId: id, sessionId: id, assignmentId: id, deskIndex, archived: false,
        workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Ready",
        createdAt: now, updatedAt: now, messages: [
          { id: `request-${id}`, role: "user", content: `Review ${id}` },
          { id: `reply-${id}`, taskId: `task-${id}`, role: "assistant", content: `Finished ${id}` },
        ],
      })),
      personas: ["a", "b"].map((id, artId) => ({
        id, name: id === "a" ? "Avery" : "Blair", artId, createdAt: now, updatedAt: now, setupCompleted: true,
        profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
      })),
      tasks: ["a", "b"].map(id => ({
        id: `task-${id}`, agentId: id, assignmentId: id, userMessageId: `request-${id}`,
        goal: `Review ${id}`, status: "completed", startedAt: now - 10, updatedAt: now, completedAt: now,
        traceIds: [`tool-${id}`], trace: [{ id: `tool-${id}`, title: "Run command", toolName: "shell",
          inputSummary: JSON.stringify({ command: "npm test -- synthetic-private-argument" }), status: "error", startedAt: now }],
        events: [{ id: `event-${id}`, type: "tool.failed", sequence: 1, occurredAt: now,
          summary: "A synthetic check failed", traceStepId: `tool-${id}` }],
        repository: repository.fullName, branch: `work/${id}`, repositoryAccess: "edit",
        diffSnapshot: { repository: repository.fullName, branch: `work/${id}`, updatedAt: now,
          files: [{ path: `${id}.ts`, status: "modified", additions: 1, deletions: 0 }], truncated: false },
      })),
      assignments: [], progression: [], projects: [{ repository, sharedRead: true, sharedWrite: true }],
      meetings: [], worktrees: [],
    };
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      const errors: string[] = [];
      const requests: string[] = [];
      const unexpectedWrites: string[] = [];
      const pending = new Map<string, Route>();
      let aFingerprint = "a".repeat(64);
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
      await page.route("http://office.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/state") return route.fulfill({ json: fixture });
        if (path === "/api/connections") return route.fulfill({ json: [] });
        if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (path === "/api/task-diff") {
          const { taskId } = route.request().postDataJSON() as { taskId: string };
          const id = taskId === "task-a" ? "a" : "b";
          return route.fulfill({ json: { available: true, taskId, repository: repository.fullName, branch: `work/${id}`,
            contentFingerprint: id === "a" ? aFingerprint : "b".repeat(64), headCommit: "c".repeat(40),
            workingTreeDirty: false, files: [{ path: `${id}.ts`, status: "modified", additions: 1, deletions: 0, patch: "" }],
            branches: [{ branch: `work/${id}`, current: true }] } });
        }
        if (path === "/api/task-checks") {
          const { action, taskId } = route.request().postDataJSON() as { action: string; taskId: string };
          requests.push(`${taskId}:${action}`);
          if (action === "list") return route.fulfill({ json: { checks: [{ name: "test", label: "npm run test" }],
            profiles: [], executionPolicy: { available: true, description: "Synthetic check" } } });
          if (action === "stop") return route.fulfill({ json: { stopped: true } });
          pending.set(taskId, route);
          return;
        }
        if (path.startsWith("/api/")) {
          if (route.request().method() !== "GET") unexpectedWrites.push(path);
          return route.fulfill({ status: 404, json: { error: "Synthetic fixture" } });
        }
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        try {
          const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
          return route.fulfill({ contentType, body: await readFile(file) });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return route.fulfill({ status: 404 });
          throw error;
        }
      });
      try {
        await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
        const openAgent = async (name: string) => {
          await page.getByRole("button", { name: /Manage agents/ }).click();
          await page.getByRole("tab", { name: "Agents", exact: true }).click();
          await page.getByRole("button", { name: "People", exact: true }).click();
          await page.getByRole("button", { name: `Open ${name} conversation` }).click();
        };
        const openComputer = async (name: string) => {
          await page.getByRole("button", { name: `Open ${name}’s computer` }).click();
          await page.getByLabel("Run a project check").waitFor();
        };
        await openAgent("Avery");
        await page.locator("#chat-prompt").fill("A synthetic draft");
        await page.getByRole("button", { name: "Show work details" }).click();
        await page.getByRole("button", { name: "Show 1 key work updates" }).click();
        await page.getByText("Run npm test", { exact: true }).waitFor();
        assert.equal(await page.getByText("synthetic-private-argument").count(), 0);
        await openComputer("Avery");
        await page.getByRole("button", { name: "Run check", exact: true }).click();
        await page.getByRole("button", { name: "Stop check" }).waitFor();
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Open Blair conversation" }).click();
        await openComputer("Blair");
        assert.equal(await page.getByRole("button", { name: "Run check", exact: true }).isEnabled(), true);
        await page.getByRole("button", { name: "Run check", exact: true }).click();
        await page.getByRole("button", { name: "Stop check" }).waitFor();
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Open Avery conversation" }).click();
        assert.equal(await page.locator("#chat-prompt").inputValue(), "A synthetic draft");
        await openComputer("Avery");
        const stopResponse = page.waitForResponse(response => response.url().endsWith("/api/task-checks") &&
          response.request().postDataJSON().action === "stop");
        await page.getByRole("button", { name: "Stop check" }).click();
        await stopResponse;
        assert.ok(requests.includes("task-a:stop"));
        assert.ok(!requests.includes("task-b:stop"));
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Open Blair conversation" }).click();
        await openComputer("Blair");
        await pending.get("task-a")!.fulfill({ json: { name: "test", result: "passed", summary: "Synthetic pass",
          output: "", codeFingerprint: "a".repeat(64) } });
        assert.equal(await page.getByText("Synthetic pass").count(), 0);
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Open Avery conversation" }).click();
        await openComputer("Avery");
        await pending.get("task-b")!.fulfill({ status: 500, json: { error: "Synthetic B failure" } });
        await page.getByText("Harness check · passed · matches last diff").waitFor();
        assert.equal(await page.getByText("Synthetic B failure").count(), 0);
        aFingerprint = "d".repeat(64);
        await page.getByText("Harness check · passed · earlier code; rerun").waitFor({ timeout: 10_000 });
        assert.ok(await page.getByLabel("Run a project check").evaluate(element => element.scrollWidth <= element.clientWidth),
          "check controls fit without horizontal overflow");
        await page.getByRole("button", { name: "Back to agents" }).click();
        await page.getByRole("button", { name: "Open Blair conversation" }).click();
        await openComputer("Blair");
        await page.getByText("Synthetic B failure").waitFor();
        assert.deepEqual(errors, []);
        assert.deepEqual(unexpectedWrites, []);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
