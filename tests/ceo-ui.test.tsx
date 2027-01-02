import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { type Page } from "playwright-core";
import { build } from "vite";
import { RoomController } from "../server/room.js";
import type { Store } from "../server/storage.js";
import type { Adapter, LiveSession, Room } from "../server/types.js";

async function fixtureOffice() {
  let saved: Room = { workspace: "/dedicated", agents: [], connected: false, error: null, revision: 0 };
  const store: Store = { read: async () => structuredClone(saved), write: async room => { saved = structuredClone(room); } };
  const sent: string[] = [];
  let next = 1;
  const session = (sessionId: string) => ({ sessionId, onEvent: () => () => {}, send: async (prompt: string) => { sent.push(prompt); },
    abort: async () => {}, disconnect: async () => {} }) as unknown as LiveSession;
  const adapter: Adapter = {
    probe: async () => {}, prepareWorkspace: async (root, id) => `${root}/agents/${id}`,
    create: async () => session(`fake-${next++}`), resume: async id => session(id),
    deleteSession: async () => {}, stop: async () => {},
  };
  const room = await RoomController.open(adapter, store, "/dedicated", undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, false, undefined, false);
  const worker = await room.create(1, { name: "Riley" });
  while (room.state.agents.find(agent => agent.id === worker.id)?.sessionStartup) await new Promise(resolve => setTimeout(resolve, 5));
  const migrated = await RoomController.open(adapter, store, "/dedicated", undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, false, undefined, true);
  await migrated.connect();
  return { room: migrated, sent, worker };
}

async function assertUncovered(page: Page, selector: string) {
  assert.equal(await page.locator(selector).evaluate(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return rect.left >= 0 && rect.right <= innerWidth && (hit === element || element.contains(hit));
  }), true, `${selector} is visible and uncovered`);
}

test("the top-right control opens the automatically started CEO chat; coworkers have no prompt entry", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required", timeout: 360_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-ceo-ui-"));
  const browser = await launchTestBrowser();
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 780 }, { width: 320, height: 720 }]) {
      const { room, sent, worker } = await fixtureOffice();
      const ceo = room.state.agents.find(agent => agent.id === room.state.ceoAgentId)!;
      const posts: { path: string; body: Record<string, unknown> }[] = [];
      let responseRoom: Room | undefined;
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      page.setDefaultTimeout(10_000);
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(`if (!crypto.randomUUID) crypto.randomUUID = () => "12345678-1234-4234-8234-123456789012";
      window.EventSource = class extends EventTarget {
        onmessage = null;
        constructor() { super(); window.fixtureFeed = this; }
        close() {}
      };`);
      await page.route("http://office.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/api/state") return route.fulfill({ json: room.state });
        if (path === "/api/connections") return route.fulfill({ json: [] });
        if (route.request().method() === "POST") {
          const body = route.request().postDataJSON() as Record<string, unknown>;
          posts.push({ path, body });
          if (path === "/api/ceo-activate") await room.activateCeo();
          else if (path === "/api/send" && !body.retryOfTaskId) await room.send(body.agentId as string, body.prompt as string);
          else if (path === "/api/task-diff") return route.fulfill({ json: { available: true, taskId: body.taskId,
            repository: "fixture/project", branch: body.branch ?? "work/review", contentFingerprint: "a".repeat(64), headCommit: "b".repeat(40),
            files: [{ path: "review.ts", status: "modified", additions: 1, deletions: 0, patch: "" }],
            branches: [{ branch: body.branch ?? "work/review", current: true }] } });
          else if (path === "/api/task-checks") return route.fulfill({ json: { checks: [], profiles: [],
            executionPolicy: { available: false, description: "Synthetic fixture" } } });
          return route.fulfill({ json: responseRoom ?? room.state });
        }
        if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
        const file = join(output, path === "/" ? "index.html" : path);
        if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
        return route.fulfill({ body: await readFile(file), contentType: ({ ".html": "text/html", ".js": "text/javascript",
          ".css": "text/css", ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream" });
      });
      const shot = async (name: string) => {
        if (process.env.CEO_SCREENSHOTS) await page.screenshot({ path: join(process.env.CEO_SCREENSHOTS, `${name}-${viewport.width}.png`) });
      };
      await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
      const button = page.getByRole("button", { name: `Chat with your CEO, ${ceo.name}`, exact: true });
      await button.waitFor();
      const marker = page.getByRole("button", { name: `Chat with CEO ${ceo.name} in the office` });
      await marker.waitFor({ state: "visible", timeout: 20_000 });
      assert.equal(await page.locator(".ceo-location-marker").count(), 1);
      assert.deepEqual(await marker.locator("img").evaluate((image: HTMLImageElement) => ({
        loaded: image.complete && image.naturalWidth === 15 && image.naturalHeight === 15,
        width: image.getBoundingClientRect().width,
        animation: getComputedStyle(image).animationName,
      })), { loaded: true, width: 30, animation: "none" });
      assert.equal(await page.locator(".top-stats button").count(), 1);
      for (const selector of [".navigation-toggle", ".theme-toggle", ".ceo-chat-button"]) await assertUncovered(page, selector);
      assert.equal(await page.locator("#system-panel").isVisible(), false, "the office is not covered until asked");
      await shot("hud");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      assert.equal(await marker.locator("img").evaluate(image => getComputedStyle(image).animationName), "ceo-marker-float");
      await page.emulateMedia({ reducedMotion: "reduce" });
      if (process.env.CEO_SCREENSHOTS) {
        await page.getByRole("button", { name: /Office time settings/ }).click();
        const clock = page.getByRole("slider", { name: "Time of day" });
        await clock.focus();
        await clock.press("End");
        for (let i = 0; i < 3; i++) await clock.press("ArrowLeft");
        assert.equal(await clock.getAttribute("aria-valuetext"), "22:00");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        await shot("star-night");
      }

      await button.focus();
      await page.keyboard.press("Enter");
      const panel = page.locator("#system-panel");
      await panel.getByRole("textbox", { name: "Message" }).waitFor();
      assert.equal(await panel.locator(".chat-back").count(), 0);
      assert.equal(await panel.getByRole("button", { name: "Close conversation" }).count(), 1);
      assert.equal(await panel.getByRole("button", { name: "Activate CEO" }).count(), 0);
      assert.equal(await panel.getByRole("button", { name: "Reconnect agent" }).count(), 0);
      assert.deepEqual(posts.filter(item => item.path !== "/api/usage"), [], "opening the chat changes nothing");
      await panel.getByRole("textbox", { name: "Message" }).fill("Plan our launch");
      await panel.getByRole("button", { name: "Send message" }).click();
      await page.waitForTimeout(200);
      assert.deepEqual(posts.filter(item => item.path === "/api/send").map(item => item.body.agentId), [ceo.id]);
      assert.equal(sent.length, 1);
      await shot("chat");

      const publish = async (snapshot: Room) => page.evaluate(value => {
        const feed = (window as unknown as { fixtureFeed: { onmessage: (event: { data: string }) => void } }).fixtureFeed;
        feed.onmessage({ data: JSON.stringify(value) });
      }, snapshot);
      const attention = structuredClone(room.state);
      const teammate = attention.agents.find(agent => agent.id === worker.id)!;
      teammate.review = { id: "worker-review", kind: "shell", tool: "shell", detail: "echo safe" };
      attention.revision++;
      await publish(attention);
      const toolRequest = panel.getByRole("group", { name: `Tool permission request from ${worker.name}` });
      await toolRequest.waitFor();
      assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      assert.match(await toolRequest.textContent() ?? "", /echo safe/);
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/decision")),
        toolRequest.getByRole("button", { name: "Deny" }).click()]);
      assert.deepEqual(posts.find(item => item.path === "/api/decision")?.body,
        { agentId: worker.id, id: "worker-review", allow: false });

      delete teammate.review;
      teammate.accessRequest = { id: "worker-access", repoHint: "owner/repo", purpose: "Read source",
        scope: "read", status: "review", candidates: [{ fullName: "owner/repo", privacy: "public",
          defaultBranch: "main", sizeKiB: 20, url: "https://github.com/owner/repo.git" }] };
      attention.revision += 2;
      await publish(attention);
      const access = panel.getByRole("group", { name: `Repository access request from ${worker.name}` });
      await access.waitFor();
      await access.scrollIntoViewIfNeeded();
      await shot("attention");
      await access.getByLabel(`Repository name or owner/repo for ${worker.name}`).fill("other/repo");
      assert.equal(await access.getByRole("button", { name: "Read this task" }).isDisabled(), true);
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/access-lookup")),
        access.getByRole("button", { name: "Look up" }).click()]);
      assert.deepEqual(posts.find(item => item.path === "/api/access-lookup")?.body,
        { agentId: worker.id, id: "worker-access", hint: "other/repo" });
      teammate.accessRequest!.repoHint = "other/repo";
      teammate.accessRequest!.candidates = [{ fullName: "other/repo", privacy: "public",
        defaultBranch: "main", sizeKiB: 20, url: "https://github.com/other/repo.git" }];
      attention.revision += 2;
      await publish(attention);
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/access-decision")),
        access.getByRole("button", { name: "Read this task" }).click()]);
      assert.deepEqual(posts.find(item => item.path === "/api/access-decision")?.body,
        { agentId: worker.id, id: "worker-access", choice: "task", repository: "other/repo", fresh: false });

      delete teammate.accessRequest;
      teammate.sessionConnection = "paused";
      attention.revision += 2;
      await publish(attention);
      await panel.getByRole("button", { name: `Reconnect ${worker.name}` }).click();
      assert.equal(posts.filter(item => item.path === "/api/retry").length, 0);
      await page.getByText("Reconnecting may send queued messages and resume eligible team work.").waitFor();
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/retry")),
        page.getByRole("button", { name: "Reconnect now" }).click()]);
      assert.deepEqual(posts.find(item => item.path === "/api/retry")?.body, { agentId: worker.id });

      const taskState = structuredClone(room.state);
      const taskWorker = taskState.agents.find(agent => agent.id === worker.id)!;
      const now = Date.now();
      taskState.projects = [{ repository: { fullName: "fixture/project", name: "project", owner: "fixture",
        defaultBranch: "main", privacy: "public", sizeKiB: 1, url: "https://github.com/fixture/project.git" },
        sharedRead: true, sharedWrite: true }];
      taskState.tasks = [
        { id: "review-task", agentId: worker.id, assignmentId: worker.assignmentId!, userMessageId: "review-message",
          goal: "Review synthetic work", status: "completed", startedAt: now, updatedAt: now, traceIds: [], trace: [],
          repository: "fixture/project", branch: "work/review", repositoryAccess: "edit",
          diffSnapshot: { repository: "fixture/project", branch: "work/review", updatedAt: now, truncated: false,
            files: [{ path: "review.ts", status: "modified", additions: 1, deletions: 0 }] } },
        { id: "failed-task", agentId: worker.id, assignmentId: worker.assignmentId!, userMessageId: "failed-message",
          goal: "Recover synthetic work", status: "failed", error: "Synthetic workspace error",
          recoveryAction: "fresh-worktree", startedAt: now, updatedAt: now, traceIds: [], trace: [] },
      ];
      taskWorker.phase = "idle";
      taskWorker.sessionConnection = undefined;
      taskState.revision += 20;
      await publish(taskState);
      const reviewCard = panel.getByRole("region", { name: `${worker.name} task needs attention` }).filter({ hasText: "Ready for review" });
      await reviewCard.getByRole("button", { name: "Review changes" }).click();
      await panel.getByRole("heading", { name: "Review result" }).waitFor();
      await page.getByText("review.ts", { exact: true }).first().waitFor();
      assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      if (viewport.width <= 600) {
        const code = await panel.locator(".code-canvas-panel").boundingBox();
        const conversation = await panel.locator(".conversation-panel").boundingBox();
        assert.ok(code && conversation && code.width > viewport.width - 50 &&
          conversation.width > viewport.width - 50 && code.y + code.height <= conversation.y + 1,
        "the code canvas and review stack at narrow widths");
        const apps = await panel.locator(".computer-app-switcher").boundingBox();
        const actions = await panel.locator(".agent-canvas-heading-actions").boundingBox();
        const heading = await panel.locator(".agent-canvas-heading").boundingBox();
        assert.ok(apps && actions && heading && apps.y + apps.height <= actions.y + 1 &&
          actions.x >= heading.x && actions.x + actions.width <= heading.x + heading.width,
        "canvas app tabs and review controls fit on separate rows");
      }
      await shot("pending-review");
      await panel.getByRole("button", { name: "Back to chat" }).click();
      await panel.getByRole("button", { name: "Close code canvas" }).click();
      const failureCard = panel.getByRole("region", { name: `${worker.name} task needs attention` }).filter({ hasText: "Work failed" });
      await failureCard.scrollIntoViewIfNeeded();
      await shot("failed-task");
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/send")),
        failureCard.getByRole("button", { name: "Start fresh from default branch" }).click()]);
      const retryPost = posts.filter(item => item.path === "/api/send").at(-1)?.body;
      assert.deepEqual({ ...retryPost, requestId: undefined }, {
        agentId: worker.id, prompt: "Recover synthetic work", retryOfTaskId: "failed-task",
        requestId: undefined, freshWorktree: true,
      });
      assert.match(String(retryPost?.requestId), /^[0-9a-f-]{36}$/i);

      taskWorker.repository = { path: "/dedicated/fixture", name: "fixture/project", scope: "edit",
        remote: taskState.projects[0].repository };
      taskState.worktrees = [{ agentId: worker.id, repository: "fixture/project", path: "/dedicated/recovered",
        branch: "work/recovered", recoveryCandidate: true }];
      taskState.tasks.push({ id: "interrupted-task", agentId: worker.id, assignmentId: worker.assignmentId!,
        userMessageId: "interrupted-message", goal: "Reconnect recovered work", status: "interrupted",
        startedAt: now, updatedAt: now, traceIds: [], trace: [], repository: "fixture/project" });
      taskState.revision += 2;
      responseRoom = taskState;
      await publish(taskState);
      await panel.getByRole("button", { name: `Options for ${ceo.name}` }).click();
      await page.getByRole("menuitem", { name: "Agent settings & more options" }).click();
      const recovered = panel.getByRole("region", { name: "Recovered work that needs review" });
      await shot("recovered-settings");
      await recovered.getByText("work/recovered").waitFor();
      assert.match(await recovered.textContent() ?? "", new RegExp(worker.name));
      await Promise.all([page.waitForResponse(response => response.url().endsWith("/api/recovered-worktree-link")),
        recovered.getByRole("button", { name: "Reconnect to task" }).click()]);
      assert.deepEqual(posts.find(item => item.path === "/api/recovered-worktree-link")?.body,
        { agentId: worker.id, taskId: "interrupted-task", repository: "fixture/project", branch: "work/recovered" });
      await recovered.getByRole("button", { name: "Review branch" }).click();
      await panel.getByRole("button", { name: "Close code canvas" }).waitFor();
      await page.waitForFunction(() => document.body.textContent?.includes("review.ts"));
      assert.ok(posts.some(item => item.path === "/api/task-diff" && item.body.branch === "work/recovered"),
        "the recovered branch is loaded for the coworker");
      await panel.getByRole("button", { name: "Close code canvas" }).click();

      await panel.getByRole("button", { name: "Close conversation" }).click();
      await page.waitForFunction(() => document.activeElement?.classList.contains("ceo-chat-button"));
      assert.equal(await page.getByRole("button", { name: /Chat with your CEO, .*work needs attention/ }).count(), 1);
      await marker.click();
      await panel.getByRole("textbox", { name: "Message" }).waitFor();
      assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      await panel.getByRole("button", { name: "Close conversation" }).click();
      await page.waitForFunction(() => document.activeElement?.matches(".ceo-chat-button, .ceo-location-marker"));
      await page.getByRole("button", { name: /Open navigation/ }).click();
      await page.waitForFunction(() => document.getElementById("workspace-navigation")?.getAttribute("aria-hidden") === "false");
      assert.equal(await page.getByRole("button", { name: /Manage agents/ }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Add agent" }).count(), 0);
      assert.equal(await page.getByRole("tab", { name: "People", exact: true }).count(), 0);
      assert.equal(await page.getByRole("tab", { name: "Org", exact: true }).count(), 0);
      await page.locator("#workspace-navigation").getByRole("button", { name: "Close navigation" }).click();
      assert.equal(await page.locator(`.keyboard-agent-target[aria-label*="${worker.name}"]`).count(), 0);

      // The character in the scene takes the same route as the chat button.
      const target = page.locator(`.keyboard-agent-target[aria-label^="Chat with ${ceo.name} at desk"]`);
      if (await target.count()) {
        await target.evaluate((element: HTMLButtonElement) => element.click());
        await panel.getByRole("textbox", { name: "Message" }).waitFor();
        assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      }
      assert.equal(posts.filter(item => item.path === "/api/send").length, 2);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
