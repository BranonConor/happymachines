import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { UPGRADES } from "../server/progression.js";
import { openNavigation } from "./open-team.js";

const fixtureStyles = () => (existsSync("dist/assets")
  ? readdirSync("dist/assets").filter(path => path.endsWith(".css")).map(path => `dist/assets/${path}`)
  : ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
    "agent-inc-live/overview.css", "agent-inc-live/controls.css"])
  .map(file => readFileSync(file, "utf8")).join("\n");

test("Store drilldown, purchase, agent portraits and overlay copy remain usable", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({
    entryPoints: ["agent-inc-live/src/office.tsx"],
    bundle: true, write: false, platform: "browser", format: "iife",
    loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const now = Date.now() - 100_000;
  const messages = [
    { id: "agent-1", role: "assistant", content: "Hello from the agent." },
    { id: "user-1", role: "user", content: "Please check the office." },
    { id: "agent-2", role: "assistant", content: Array(18).fill("The office is ready. All clear.").join("\n\n") },
    { id: "system-1", role: "system", content: "Office event recorded." },
  ];
  const assignment = (id: string, time: number) => ({
    id, personaId: "persona-1", sessionId: `session-${id}`, workspace: "/tmp/fixture",
    startedAt: time - 1000, endedAt: time - 500, status: "completed",
    messages: [{ id: `u-${id}`, role: "user", content: "Do a task" },
      { id: `a-${id}`, role: "assistant", content: "Task complete" }],
  });
  const assignments = [assignment("old-1", now), assignment("old-2", now + 1000)];
  const room = {
    revision: 1, workspace: "/tmp/fixture", connected: true, error: null, ceoAgentId: "agent-1",
    agents: [{
      id: "agent-1", personaId: "persona-1", sessionId: "session-1", deskIndex: 0,
      archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
      createdAt: now, updatedAt: now + 2000, phase: "idle", activity: "Available", messages,
    }],
    personas: [{
      id: "persona-1", name: "Avery", artId: 2, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "",
        specialties: [], title: "Engineer", rank: "Associate" }, memories: [],
    }, {
      id: "retired-1", name: "Morgan", artId: 3, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "",
        specialties: [], title: "Researcher", rank: "Associate" }, memories: [],
    }],
    assignments, progression: assignments.map((item, index) => ({
      id: `assignment:${item.id}:`, kind: "reward", source: "assignment", sourceId: item.id,
      personaId: "persona-1", evidence: "Confirmed completed task", specialty: "Engineering",
      xp: 20, credits: 8, at: now + index * 1000,
    })),
    projects: [{
      repository: { fullName: "owner/repo", url: "https://github.com/owner/repo.git",
        defaultBranch: "main", privacy: "public", sizeKiB: 20 },
      sharedRead: true, sharedWrite: true,
    }], meetings: [], worktrees: [],
  };
  const browser = await launchTestBrowser();
  try {
    for (const width of [390, 320, 900]) {
      const fixture = structuredClone(room);
      const context = await browser.newContext({ viewport: { width, height: 740 }, colorScheme: "light" });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `
        Object.defineProperty(navigator, "clipboard", { value: {
          writeText: async text => { window.copiedMarkdown = text; }
        } });
        window.EventSource = class {
          onmessage = null;
          addEventListener() {}
          close() {}
        };
      ` });
      await page.route("http://office.test/**", route => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/") return route.fulfill({
          contentType: "text/html", body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>',
        });
        if (path === "/office.js") return route.fulfill({
          contentType: "text/javascript", body: bundle.outputFiles[0].text,
        });
        if (path === "/api/state") return route.fulfill({ json: fixture });
        if (path === "/api/search-capability") return route.fulfill({
          json: { available: false, reason: "Search unavailable in fixture" },
        });
        if (path === "/api/upgrade-purchase") {
          const request = route.request().postDataJSON() as { upgradeId: string; confirmed: boolean };
          assert.equal(request.confirmed, true);
          assert.equal(request.upgradeId, "garden");
          fixture.progression.push({
            id: "purchase:garden", kind: "purchase", upgradeId: "garden", credits: -12, at: Date.now(),
          } as (typeof room.progression)[number]);
          fixture.revision++;
          return route.fulfill({ json: fixture });
        }
        return route.fulfill({ status: 404, body: path });
      });
      await page.goto("http://office.test/");
      await page.addStyleTag({ content: fixtureStyles() });
      await page.waitForTimeout(300);
      assert.ok(await page.locator(".ceo-chat-button").count(),
        `Office did not render: ${errors.join("; ")}; ${await page.locator("body").innerHTML()}`);
      await openNavigation(page);
      const overview = page.getByRole("region", { name: "Office overview" });
      await overview.waitFor();
      await overview.getByRole("button", { name: "Open Store" }).click();
      const store = page.getByRole("region", { name: "Office Store" });
      await store.waitFor();
      assert.equal(await store.getByRole("button", { name: /Preview & buy/ }).count(), UPGRADES.length);
      await page.keyboard.press("Escape");
      await overview.waitFor();
      await overview.getByRole("button", { name: "Open Store" }).click();
      page.once("dialog", dialog => dialog.accept());
      await store.getByRole("button", { name: /Preview & buy · 12/ }).click();
      await store.getByText("Installed", { exact: true }).waitFor();
      assert.match(await store.textContent() ?? "", /4 credits/);
      await page.getByRole("button", { name: "Back to Overview" }).click();
      assert.match(await overview.textContent() ?? "", /1 installed/);
      await page.locator("#workspace-navigation").getByRole("button", { name: "Close navigation" }).click();
      await page.getByRole("button", { name: /Chat with your CEO, Avery/ }).click();
      const conversation = page.getByRole("region", { name: "CEO conversation" });
      await conversation.waitFor();
      await conversation.getByText(messages[0].content).waitFor();
      assert.equal(await conversation.locator(".conversation-message").count(), messages.length);
      const bubble = conversation.locator(".conversation-message.assistant .message-bubble").first();
      await bubble.getByRole("button", { name: "Copy assistant message as Markdown" }).click({ force: true });
      await page.waitForFunction(() => !!(window as Window & { copiedMarkdown?: string }).copiedMarkdown);
      assert.equal(await page.evaluate(() => (window as Window & { copiedMarkdown?: string }).copiedMarkdown), messages[0].content);
      await page.getByRole("button", { name: "Options for Avery" }).click();
      await page.getByRole("menuitem", { name: "Agent settings & more options" }).click();
      const settings = page.getByRole("region", { name: "Avery settings" });
      await settings.waitFor();
      assert.equal(await settings.getByText("Assignment history", { exact: true }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
});

test("closing combined team changes returns to the manager's Team update with their chat draft", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({
    entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const now = Date.now();
  const repository = { fullName: "owner/repo", url: "https://github.com/owner/repo.git",
    defaultBranch: "main", privacy: "public", sizeKiB: 20 };
  const branch = "team/combined";
  const goal = "Combine the team's implementation";
  const fixture = {
    revision: 1, schemaVersion: 6, connected: true, error: null, workspace: "/tmp/fixture", ceoAgentId: "manager",
    agents: ["manager", "worker-a", "worker-b"].map((id, deskIndex) => ({
      id, personaId: id, sessionId: id, assignmentId: id, deskIndex, archived: false,
      workspace: "/tmp/fixture", workspaceKind: "scratch", phase: "idle", activity: "Ready",
      createdAt: now, updatedAt: now, messages: [],
    })),
    personas: ["manager", "worker-a", "worker-b"].map((id, artId) => ({
      id, name: ["Avery", "Blair", "Casey"][artId], artId, createdAt: now, updatedAt: now,
      setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })),
    assignments: [], progression: [], projects: [{ repository, sharedRead: true, sharedWrite: true }],
    worktrees: [], tasks: [],
    meetings: [{
      id: "team-review", kind: "review", status: "completed", sourceTaskId: "manager-task", sourceAgentId: "manager",
      agenda: goal, participantIds: ["worker-a", "worker-b"], sharedText: "", summary: goal,
      maxTurns: 2, nextIndex: 2, turns: [], createdAt: now, updatedAt: now,
      owners: ["worker-a", "worker-b"].map(agentId => ({
        agentId, task: `Implement ${agentId}`, status: "completed", outcome: { completedAt: now },
      })),
      integrationWorktree: { repository: repository.fullName, path: "/tmp/fixture/team", branch, baseCommit: "a".repeat(40),
        branchCommits: [{ branch: "worker/a", commit: "b".repeat(40) }, { branch: "worker/b", commit: "c".repeat(40) }],
        createdAt: now, commit: "d".repeat(40) },
    }],
  };
  const browser = await launchTestBrowser({ args: ["--unsafely-treat-insecure-origin-as-secure=http://office.test"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript({ content: `window.EventSource = class {
      onmessage = null; addEventListener() {} close() {}
    };` });
    const diffRequests: string[] = [];
    await page.route("http://office.test/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/") return route.fulfill({
        contentType: "text/html", body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>',
      });
      if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Search off" } });
      if (url.pathname === "/api/meeting-integration-diff") {
        diffRequests.push(url.searchParams.get("meetingId") ?? "");
        return route.fulfill({ json: { available: true, integrationId: "team-review", branch, repository: repository.fullName, files: [] } });
      }
      return route.fulfill({ status: 404, body: url.pathname });
    });
    await page.goto("http://office.test/");
    await page.addStyleTag({ content: fixtureStyles() });
    await page.getByRole("button", { name: /Chat with your CEO, Avery/ }).click();
    const draft = "Please check the combined implementation before publishing.";
    await page.locator("#chat-prompt").fill(draft);
    await page.getByRole("button", { name: /^Team update:/ }).click();
    const openCombined = page.getByRole("button", { name: "Open combined changes" });
    await openCombined.click();
    await page.getByText("No displayable changes", { exact: true }).waitFor();
    assert.ok(diffRequests.includes("team-review"), "The saved combined diff was requested");
    await page.getByRole("button", { name: "Close code canvas" }).click();
    await openCombined.waitFor();
    assert.equal(await page.locator("#chat-prompt").inputValue(), draft);
    assert.equal(await page.getByRole("button", { name: "Options for Avery" }).count(), 1);
    assert.equal(await page.getByRole("button", { name: "Close code canvas" }).count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test("conversations do not offer manual team planning", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({
    entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const now = Date.now();
  const goal = "Review code and document a guide";
  const task = { id: "source-task", agentId: "manager", assignmentId: "manager",
    userMessageId: "request", goal, status: "completed", startedAt: now - 10, updatedAt: now,
    completedAt: now, traceIds: [], trace: [] };
  const fixture = {
    revision: 1, schemaVersion: 6, connected: true, error: null, workspace: "/tmp/fixture", ceoAgentId: "manager",
    agents: ["manager", "writer", "reviewer"].map((id, deskIndex) => ({
      id, personaId: id, sessionId: id, assignmentId: id, deskIndex, archived: false,
      workspace: "/tmp/fixture", workspaceKind: "scratch", phase: "idle", activity: "Ready",
      createdAt: now, updatedAt: now,
      messages: id === "manager" ? [
        { id: "request", role: "user", content: goal },
        { id: "reply", taskId: task.id, role: "assistant", content: "The first pass is complete." },
      ] : [],
    })),
    personas: [
      { id: "manager", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true,
        teamMemberIds: ["writer"], profile: { instructions: "", workingStyle: "", specialties: [],
          title: "Engineering lead", rank: "" }, memories: [] },
      { id: "writer", name: "Blair", artId: 1, createdAt: now, updatedAt: now, setupCompleted: true,
        profile: { instructions: "", workingStyle: "", specialties: [], title: "Software engineer", rank: "" }, memories: [] },
      { id: "reviewer", name: "Casey", artId: 2, createdAt: now, updatedAt: now, setupCompleted: true,
        profile: { instructions: "", workingStyle: "", specialties: [], title: "Quality reviewer", rank: "" }, memories: [] },
    ],
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [], tasks: [task],
  };
  const manualRequests: string[] = [];
  const browser = await launchTestBrowser({ args: ["--unsafely-treat-insecure-origin-as-secure=http://office.test"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
    page.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/meeting-create")) manualRequests.push(request.url());
    });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript({ content: `window.EventSource = class {
      onmessage = null; addEventListener() {} close() {}
    };` });
    await page.route("http://office.test/**", route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/") return route.fulfill({
        contentType: "text/html", body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>',
      });
      if (pathname === "/office.js") return route.fulfill({
        contentType: "text/javascript", body: bundle.outputFiles[0].text,
      });
      if (pathname === "/api/state") return route.fulfill({ json: fixture });
      if (pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Search off" } });
      return route.fulfill({ status: 404, body: pathname });
    });
    await page.goto("http://office.test/");
    await page.addStyleTag({ content: fixtureStyles() });
    await page.getByRole("button", { name: /Chat with your CEO, Avery/ }).click();
    assert.equal(await page.getByRole("button", { name: "Continue with a team" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Plan this request with a team" }).count(), 0);
    assert.equal(await page.getByRole("tab", { name: "Meetings" }).count(), 0);
    assert.deepEqual(manualRequests, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
