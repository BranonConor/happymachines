import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { build } from "vite";
import { RoomController } from "../server/room.js";
import type { Store } from "../server/storage.js";
import type { Adapter, LiveSession, Room } from "../server/types.js";
import { openManageAgents } from "./open-team.js";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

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
    undefined, undefined, undefined, false, undefined, true);
  await room.connect();
  const worker = await room.create(1, { name: "Riley" });
  while (room.state.agents.find(agent => agent.id === worker.id)?.sessionStartup) await new Promise(resolve => setTimeout(resolve, 5));
  return { room, sent, worker };
}

async function assertUncovered(page: Page, selector: string) {
  assert.equal(await page.locator(selector).evaluate(element => {
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return rect.left >= 0 && rect.right <= innerWidth && (hit === element || element.contains(hit));
  }), true, `${selector} is visible and uncovered`);
}

test("the top-right control opens the automatically started CEO chat; coworkers have no prompt entry", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 360_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-ceo-ui-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 780 }, { width: 320, height: 720 }]) {
      const { room, sent, worker } = await fixtureOffice();
      const ceo = room.state.agents.find(agent => agent.id === room.state.ceoAgentId)!;
      const posts: { path: string; body: Record<string, unknown> }[] = [];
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
          else if (path === "/api/send") await room.send(body.agentId as string, body.prompt as string);
          return route.fulfill({ json: room.state });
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
      await toolRequest.getByRole("button", { name: "Deny" }).click();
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
      await access.getByRole("button", { name: "Look up" }).click();
      assert.deepEqual(posts.find(item => item.path === "/api/access-lookup")?.body,
        { agentId: worker.id, id: "worker-access", hint: "other/repo" });
      teammate.accessRequest!.repoHint = "other/repo";
      teammate.accessRequest!.candidates = [{ fullName: "other/repo", privacy: "public",
        defaultBranch: "main", sizeKiB: 20, url: "https://github.com/other/repo.git" }];
      attention.revision += 2;
      await publish(attention);
      await access.getByRole("button", { name: "Read this task" }).click();
      assert.deepEqual(posts.find(item => item.path === "/api/access-decision")?.body,
        { agentId: worker.id, id: "worker-access", choice: "task", repository: "other/repo", fresh: false });

      delete teammate.accessRequest;
      teammate.sessionConnection = "paused";
      attention.revision += 2;
      await publish(attention);
      await panel.getByRole("button", { name: `Reconnect ${worker.name}` }).click();
      assert.equal(posts.filter(item => item.path === "/api/retry").length, 0);
      await page.getByText("Reconnecting may send queued messages and resume eligible team work.").waitFor();
      await page.getByRole("button", { name: "Reconnect now" }).click();
      assert.deepEqual(posts.find(item => item.path === "/api/retry")?.body, { agentId: worker.id });

      await panel.getByRole("button", { name: "Close conversation" }).click();
      await page.waitForFunction(() => document.activeElement?.classList.contains("ceo-chat-button"));
      await marker.click();
      await panel.getByRole("textbox", { name: "Message" }).waitFor();
      assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      await panel.getByRole("button", { name: "Close conversation" }).click();
      await openManageAgents(page);
      await panel.getByRole("button", { name: /Open Riley conversation/ }).click();
      await panel.getByRole("note").filter({ hasText: "New messages go through" }).waitFor();
      assert.equal(await panel.getByRole("textbox", { name: "Message" }).count(), 0);
      assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), `${worker.name} · worker inspector`);
      await shot("inspector");
      await panel.getByRole("button", { name: "Return to CEO" }).click();
      await panel.getByRole("textbox", { name: "Message" }).waitFor();

      // The character in the scene takes the same route as the chat button.
      await panel.getByRole("button", { name: "Close conversation" }).click();
      const target = page.locator(`.keyboard-agent-target[aria-label^="Chat with ${ceo.name} at desk"]`);
      if (await target.count()) {
        await target.evaluate((element: HTMLButtonElement) => element.click());
        await panel.getByRole("textbox", { name: "Message" }).waitFor();
        assert.equal(await panel.getByRole("heading", { level: 2 }).textContent(), ceo.name);
      }
      assert.equal(posts.filter(item => item.path === "/api/send").length, 1);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
