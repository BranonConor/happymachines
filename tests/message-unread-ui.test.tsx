import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("unread indicators follow visible finalized replies independently and survive reload", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-unread-ui-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const now = Date.now();
    const agents = ["Avery", "Blair"].map((name, i) => ({
      id: `agent-${i}`, personaId: `persona-${i}`, assignmentId: `assignment-${i}`, sessionId: `session-${i}`,
      name, deskIndex: i, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
      createdAt: now, updatedAt: now, phase: "idle", activity: "Ready",
      messages: [{ id: `reply-${i}`, role: "assistant", content: `Hello from ${name}` }],
    }));
    const fixture = { revision: 1, workspace: "/tmp/fixture", connected: true, error: null, agents,
      personas: agents.map(agent => ({ id: agent.personaId, name: agent.name, artId: 2, createdAt: now, updatedAt: now,
        setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] })),
      assignments: agents.map(agent => ({ id: agent.assignmentId, personaId: agent.personaId, sessionId: agent.sessionId,
        workspace: "/tmp/fixture", startedAt: now, status: "active", messages: [], modelProfileId: "copilot" })),
      defaultModelProfileId: "copilot", modelProfiles: [{ id: "copilot", kind: "copilot", model: "auto" }],
      progression: [], projects: [], meetings: [], worktrees: [],
    };
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(`window.EventSource = class extends EventTarget {
      onmessage = null;
      constructor() { super(); window.fixtureFeed = this; }
      close() {}
    };`);
    await page.route("http://office.test/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/state") return route.fulfill({ json: fixture });
      if (path === "/api/connections") return route.fulfill({ json: [] });
      if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
      if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
      const file = join(output, path === "/" ? "index.html" : path);
      if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
      return route.fulfill({ contentType, body: await readFile(file) });
    });
    await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Manage agents, 2 with unread messages/ }).click();
    await page.getByRole("tab", { name: "People", exact: true }).click();
    await page.getByRole("button", { name: /Open Avery conversation, unread messages/ }).click();
    await page.getByText("Hello from Avery").waitFor();
    await page.waitForFunction(() => localStorage.getItem("happymachines:message-receipts:v1")?.includes("reply-0"));
    assert.ok(!(await page.evaluate(() => localStorage.getItem("happymachines:message-receipts:v1")))?.includes("reply-1"));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: /Manage agents, 1 with unread messages/ }).click();
    await page.getByRole("tab", { name: "People", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: /Open Avery conversation, unread messages/ }).count(), 0);
    await page.getByRole("button", { name: /Open Blair conversation, unread messages/ }).click();
    await page.getByText("Hello from Blair").waitFor();
    await page.waitForFunction(() => localStorage.getItem("happymachines:message-receipts:v1")?.includes("reply-1"));
    await page.waitForFunction(() => !document.querySelector(".agent-unread-pulse"));
    assert.equal(await page.locator(".agent-unread-pulse").count(), 0);
    await page.evaluate(`(() => {
      Object.defineProperty(document, "hasFocus", { configurable: true, value: () => false });
      window.fixtureFeed.dispatchEvent(new MessageEvent("stream-message", { data: JSON.stringify({
        sessionId: "session-1", message: { id: "stream-1", role: "assistant", content: "Streaming", pending: true },
      }) }));
    })()`);
    await page.locator(".agent-unread-pulse").waitFor({ state: "attached" });
    assert.ok(!(await page.evaluate(() => localStorage.getItem("happymachines:message-receipts:v1")))?.includes("stream-1"),
      "streaming content is not marked read before finalization");
    agents[1].messages.push({ id: "stream-1", role: "assistant", content: "Streaming complete" });
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.getByText("Streaming complete").waitFor();
    assert.ok(!(await page.evaluate(() => localStorage.getItem("happymachines:message-receipts:v1")))?.includes("stream-1"),
      "an unfocused window does not mark the final message read");
    await page.evaluate(`(() => {
      Object.defineProperty(document, "hasFocus", { configurable: true, value: () => true });
      window.dispatchEvent(new Event("focus"));
    })()`);
    await page.waitForFunction(() => localStorage.getItem("happymachines:message-receipts:v1")?.includes("stream-1"));
    await page.evaluate(`window.fixtureFeed.dispatchEvent(new MessageEvent("stream-message", { data: JSON.stringify({
      sessionId: "session-1", message: { id: "stream-1", role: "assistant", content: "Late chunk", pending: true }
    }) }))`);
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".agent-unread-pulse").count(), 0, "a late chunk cannot reopen a finalized, read reply");
    agents[0].archived = true;
    agents[0].messages.push({ id: "archived-reply", role: "assistant", content: "Archived reply" });
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.waitForFunction(() => document.querySelector(".system-toggle")?.getAttribute("aria-label")?.includes("1 with unread"));
    fixture.agents = [agents[1]];
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.waitForFunction(() => !document.querySelector(".agent-unread-pulse"));
    fixture.agents = agents;
    agents[0].archived = false;
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.waitForFunction(() => document.querySelector(".system-toggle")?.getAttribute("aria-label")?.includes("1 with unread"));
    assert.ok(!(await page.evaluate(() => localStorage.getItem("happymachines:message-receipts:v1")))?.includes("archived-reply"));
    agents[1].messages.push(...Array.from({ length: 20 }, (_, i) =>
      ({ id: `batch-${i}`, role: "assistant", content: `Batch message ${i}` })));
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.getByText("Batch message 19").waitFor();
    await page.waitForFunction(() => localStorage.getItem("happymachines:message-receipts:v1")?.includes("batch-19"));
    assert.ok(!(await page.evaluate(() => localStorage.getItem("happymachines:message-receipts:v1")))?.includes("batch-0"),
      "messages outside the transcript viewport remain unread");
    await page.evaluate(`(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === "happymachines:message-receipts:v1") throw new Error("Synthetic storage failure");
        return original.call(this, key, value);
      };
    })()`);
    agents[1].messages.push({ id: "storage-error", role: "assistant", content: "Receipt save fails" });
    fixture.revision++;
    await page.evaluate(snapshot => (window as Window & { fixtureFeed: { onmessage: (event: { data: string }) => void } })
      .fixtureFeed.onmessage({ data: JSON.stringify(snapshot) }), fixture);
    await page.getByText("Receipt save fails").waitFor();
    await page.getByText(/Could not save message status: Synthetic storage failure/).waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
