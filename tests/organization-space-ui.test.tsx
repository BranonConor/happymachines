import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";
import { openManageAgents, openNavigation } from "./open-team.js";

declare global {
  interface Window { syntheticOrgFeed: { onmessage: (event: { data: string }) => void; listeners: Record<string, () => void> } }
}

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("immersive organization stages and safely saves real delegation scopes", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"', "import.meta.glob": "__syntheticGlob" },
    banner: { js: "const __syntheticGlob = () => ({});" } });
  const css = readdirSync("dist/assets").filter(path => path.startsWith("index-") && path.endsWith(".css"))
    .map(path => readFileSync(`dist/assets/${path}`, "utf8")).join("\n");
  const now = Date.now();
  const initial: Room = { revision: 1, workspace: "/synthetic", connected: true, error: null,
    agents: ["Avery", "Blair", "Casey", "Former"].map((name, index) => ({
      id: name.toLowerCase(), personaId: name.toLowerCase(), sessionId: `session-${index}`, name, deskIndex: index,
      archived: index === 3, workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Available",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [],
    })),
    personas: ["Avery", "Blair", "Casey", "Former"].map((name, index) => ({
      id: name.toLowerCase(), name, artId: index, createdAt: now, updatedAt: now, setupCompleted: true,
      ...(index === 0 ? { characterDefinitionId: "happymachines.studio-mint" } : {}),
      ...(index === 0 ? { teamMemberIds: ["blair", "former"] } : index === 1 ? { teamMemberIds: [] } : {}),
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [],
    })), assignments: [], progression: [], projects: [], worktrees: [], meetings: [] };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [320, 390, 900]) for (const colorScheme of ["light", "dark"] as const) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
        reducedMotion: colorScheme === "dark" ? "reduce" : "no-preference", hasTouch: width < 500,
        timezoneId: "Asia/Tokyo" });
      let saved = structuredClone(initial);
      let saveCount = 0;
      let failAt = 0;
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `
        if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
        window.EventSource = class { static CLOSED = 2; readyState = 1; onmessage = null; listeners = {};
          constructor() { window.syntheticOrgFeed = this; }
          addEventListener(name, callback) { this.listeners[name] = callback; } close() {} };
      ` });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "orgspace.test") return route.abort();
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
        if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if ((url.pathname.startsWith("/assets/hd2d/") || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/brand/")) &&
          !url.pathname.includes("..") && existsSync(`public${url.pathname}`)) return route.fulfill({ path: `public${url.pathname}` });
        if (url.pathname === "/api/state") return new Promise<void>(() => {});
        if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (url.pathname === "/api/create") return route.fulfill({ status: 500, json: { error: "Synthetic creation failure" } });
        if (url.pathname === "/api/persona-delegation-team") {
          saveCount++;
          const body = route.request().postDataJSON() as { personaId: string; memberIds: string[] | null; expectedMembers: string[] | null };
          if (failAt === saveCount) return route.fulfill({ status: 500, json: { error: "Synthetic save failure" } });
          const persona = saved.personas!.find(item => item.id === body.personaId)!;
          if (JSON.stringify(persona.teamMemberIds ?? null) !== JSON.stringify(body.expectedMembers)) {
            return route.fulfill({ status: 409, json: { error: "Team changed elsewhere" } });
          }
          saved = { ...saved, revision: saved.revision + 1, personas: saved.personas!.map(item =>
            item.id === body.personaId ? { ...item, teamMemberIds: body.memberIds ?? undefined } : item) };
          return route.fulfill({ json: saved });
        }
        return route.fulfill({ status: 404, body: url.pathname });
      });
      await page.goto("http://orgspace.test/", { waitUntil: "domcontentloaded" });
      await page.addStyleTag({ content: css });
      await page.evaluate(theme => document.documentElement.setAttribute("data-office-theme", theme), colorScheme);
      await page.waitForFunction(() => !!window.syntheticOrgFeed);
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
      await openNavigation(page);
      await page.getByRole("button", { name: "Add agent", exact: true }).click();
      assert.equal(await page.getByRole("region", { name: "Agents and conversations" }).count(), 0);
      assert.equal(await page.getByRole("region", { name: "Add an agent" }).isVisible(), true);
      assert.equal(await page.getByRole("combobox", { name: "Choose an office repository" }).innerText(), "No project yet");
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) {
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/new-agent-${width}-${colorScheme}.png` });
      }
      await page.getByLabel("Name", { exact: true }).fill("Synthetic coworker");
      await page.getByLabel("Instructions", { exact: true }).fill("Preserve this draft.");
      await page.getByRole("button", { name: "Create agent" }).click();
      await page.getByRole("region", { name: "Add an agent" }).getByRole("alert").getByText("Synthetic creation failure").waitFor();
      assert.equal(await page.getByLabel("Name", { exact: true }).inputValue(), "Synthetic coworker");
      assert.equal(await page.getByRole("region", { name: "Add an agent" }).locator("textarea").last().inputValue(), "Preserve this draft.");
      await page.getByRole("button", { name: "Back to agents" }).click();
      const avatar = page.locator(".worker-headshot").first();
      await avatar.waitFor();
      await page.waitForFunction(() => {
        const canvas = document.querySelector(".worker-headshot") as HTMLCanvasElement | null;
        if (!canvas) return false;
        return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
      });
      const expectedHeadshot = await page.evaluate(async () => {
        const image = new Image();
        image.src = "/assets/hd2d/happymachines-assets/candidates/characters/teammate-mint-work-typing-review-01.png";
        await image.decode();
        const frame = document.createElement("canvas");
        frame.width = frame.height = 48;
        const context = frame.getContext("2d")!;
        context.drawImage(image, 0, 0, 48, 48, 0, 0, 48, 48);
        const pixels = context.getImageData(0, 0, 48, 48).data;
        let left = 48, right = -1, top = 48, bottom = -1;
        for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
          if (!pixels[(y * 48 + x) * 4 + 3]) continue;
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
        const size = Math.min(48, Math.max(right - left + 1, Math.ceil((bottom - top + 1) * .5)));
        const x = Math.max(0, Math.min(48 - size, Math.round((left + right + 1 - size) / 2)));
        const y = Math.max(0, Math.min(48 - size, top));
        const expected = document.createElement("canvas");
        expected.width = expected.height = 32;
        const crop = expected.getContext("2d")!;
        crop.imageSmoothingEnabled = false;
        crop.drawImage(frame, x, y, size, size, 0, 0, 32, 32);
        return expected.toDataURL();
      });
      await page.waitForFunction(expected =>
        (document.querySelector(".worker-headshot") as HTMLCanvasElement).toDataURL() === expected, expectedHeadshot);
      assert.equal(await page.locator(".worker-headshot").evaluateAll(canvases => canvases.every(element => {
        const canvas = element as HTMLCanvasElement;
        return canvas.width === 32 && canvas.height === 32 &&
          canvas.getContext("2d")!.getImageData(0, 0, 32, 32).data.some((value, index) => index % 4 === 3 && value > 0);
      })), true, "authored and legacy roster portraits contain head crops");
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/people-${width}-${colorScheme}.png` });
      const open = async () => {
        await openManageAgents(page);
        await page.getByRole("tab", { name: "Organization" }).click();
        await page.getByRole("region", { name: "Organization editor" }).waitFor();
      };
      await page.getByRole("tab", { name: "Organization" }).click();
      await page.getByRole("region", { name: "Organization editor" }).waitFor();
      const space = page.getByRole("region", { name: "Organization editor" });
      const graph = space.getByLabel("Delegation canvas", { exact: true });
      const viewport = space.getByRole("region", { name: "Pan delegation canvas" });
      await page.locator("#system-panel").waitFor({ state: "hidden" });
      const worldPanel = page.locator(".world-panel");
      assert.equal(await worldPanel.getAttribute("aria-hidden"), "true");
      await page.waitForFunction(() => document.activeElement === document.querySelector(".org-space-heading h1"));
      assert.equal(await worldPanel.evaluate(element => (element as HTMLElement).inert), true);
      const cameraTilt = page.getByRole("slider", { name: "Camera tilt" });
      if (await cameraTilt.count()) {
        await cameraTilt.evaluate(element => (element as HTMLElement).focus());
        assert.equal(await cameraTilt.evaluate(element => document.activeElement === element),
          false, "hidden world controls cannot receive keyboard focus");
      }
      for (let index = 0; index < 24; index++) {
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest(".world-panel")), false,
          "forward keyboard navigation skips the hidden world");
      }
      for (let index = 0; index < 8; index++) {
        await page.keyboard.press("Shift+Tab");
        assert.equal(await page.evaluate(() => !!document.activeElement?.closest(".world-panel")), false,
          "reverse keyboard navigation skips the hidden world");
      }
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".world-panel")!).opacity === "0");
      if (colorScheme === "dark") assert.equal(await page.locator(".world-panel").evaluate(element => getComputedStyle(element).transitionDuration), "0s");
      assert.deepEqual(await page.locator(".top-stats button").allTextContents(), ["", "", ""]);
      const help = page.getByRole("button", { name: "Organization canvas help" });
      await help.focus();
      assert.equal(await page.getByRole("dialog", { name: "Organization canvas help" }).count(), 0);
      await help.click();
      assert.equal(await help.getAttribute("aria-expanded"), "true");
      assert.equal(await page.getByRole("dialog", { name: "Organization canvas help" }).isVisible(), true);
      await viewport.click({ position: { x: 8, y: 450 } });
      assert.equal(await help.getAttribute("aria-expanded"), "false");
      await help.click();
      await page.keyboard.press("Escape");
      assert.equal(await help.getAttribute("aria-expanded"), "false");
      await page.getByRole("dialog", { name: "Organization canvas help" }).waitFor({ state: "hidden" });
      assert.equal(await space.isVisible(), true);
      await page.getByRole("heading", { name: "Organization" }).focus();
      assert.ok(await graph.locator('[data-org-link="avery:blair"]').getAttribute("d"));
      assert.equal(await graph.locator('[data-org-node="former"]').count(), 0);
      assert.equal(await graph.locator(".org-floating-sprite").count(), 3);
      assert.equal(await space.getByText(/office-wide|entire office/i).count(), 0);
      assert.equal(await space.getByText(/saved restrictions remain|delegation paused|eligible coworker/i).count(), 0);
      assert.deepEqual(saved.personas!.find(persona => persona.id === "blair")!.teamMemberIds, []);
      assert.equal(await graph.locator('[data-org-node="avery"] .org-node-grip').count(), 0);
      assert.equal(await graph.locator('[data-org-node="avery"] .org-person-card').innerText(), "Avery\nManager");
      assert.equal(await graph.locator('[data-org-node="blair"] .org-role').count(), 0);
      await graph.locator('[data-org-node="avery"] canvas').waitFor();
      await page.waitForFunction(() => (document.querySelector('[data-org-node="avery"] canvas') as HTMLCanvasElement)?.width === 48);
      assert.equal(await page.evaluate(async () => {
        const image = new Image();
        image.src = "/assets/hd2d/happymachines-assets/candidates/characters/teammate-mint-work-typing-review-01.png";
        await image.decode();
        const expected = document.createElement("canvas");
        expected.width = expected.height = 48;
        const context = expected.getContext("2d")!;
        context.drawImage(image, 0, 0, 48, 48, 0, 0, 48, 48);
        const actual = document.querySelector('[data-org-node="avery"] canvas') as HTMLCanvasElement;
        return actual.toDataURL() === expected.toDataURL();
      }), true, "authored south-facing sprite is used unchanged");
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/org-space-${width}-${colorScheme}.png` });
      }
      if (colorScheme === "light" && (width === 320 || width === 900)) {
        for (let index = 0; index < 24; index++) await graph.getByRole("button", { name: "Zoom out" }).click();
        const minimumScale = await graph.locator(".org-graph-world").evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
        assert.ok(minimumScale <= .026, `minimum supported scale is reachable: ${minimumScale}`);
        const port = graph.getByRole("button", { name: "Connect from Avery" });
        const bounds = await port.boundingBox();
        assert.ok(bounds && bounds.width >= 43.9 && bounds.height >= 43.9, "source hit area remains 44 screen pixels at minimum zoom");
        const hit = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [hit] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await cdp.detach();
        } else await page.mouse.click(hit.x, hit.y);
        const choices = page.getByRole("dialog", { name: "Choose connection source" });
        assert.equal(await choices.isVisible(), true, `overlapping connectors offer named choices: ${JSON.stringify({
          hit, element: await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 250), hit),
          ports: await graph.locator(".org-node-output").evaluateAll(elements => elements.map(element => {
            const rect = element.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
          })),
        })}`);
        if (process.env.HM_ORG_SPACE_SCREENSHOTS) await page.screenshot({
          path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/org-connector-choice-${width}-${colorScheme}.png` });
        await choices.getByRole("button", { name: "Avery" }).click();
        assert.equal(await port.getAttribute("aria-pressed"), "true");
        const destination = await graph.getByRole("button", { name: "Connect to Casey" }).boundingBox();
        assert.ok(destination);
        const destinationPoint = { x: destination.x + destination.width / 2, y: destination.y + destination.height / 2 };
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [destinationPoint] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await cdp.detach();
        } else await page.mouse.click(destinationPoint.x, destinationPoint.y);
        await page.getByRole("dialog", { name: "Choose connection destination" }).getByRole("button", { name: "Casey" }).click();
        assert.equal(await graph.locator('[data-org-link="avery:casey"]').count(), 1, "minimum-zoom selection stages the intended connection");
        await page.getByRole("button", { name: "Cancel organization changes" }).click();
        await page.getByRole("tab", { name: "Organization" }).click();
        await space.waitFor();
        assert.equal(await graph.locator('[data-org-link="avery:casey"]').count(), 0, "cancel discards the minimum-zoom edit");
      }
      const grip = graph.getByRole("button", { name: "Move Avery" });
      const node = graph.locator('[data-org-node="avery"]');
      const scale = await graph.locator(".org-graph-world").evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
      assert.ok(scale > 0 && scale <= 1);
      const viewportBox = await viewport.boundingBox();
      assert.ok(viewportBox);
      for (const card of await graph.locator(".org-person-card").all()) {
        const box = await card.boundingBox();
        assert.ok(box && box.x >= viewportBox.x && box.y >= viewportBox.y &&
          box.x + box.width <= viewportBox.x + viewportBox.width &&
          box.y + box.height <= viewportBox.y + viewportBox.height, "initial view fits every card");
      }
      const left = await node.evaluate(element => parseFloat((element as HTMLElement).style.left));
      await grip.focus(); await page.keyboard.press("ArrowRight");
      assert.equal(await node.evaluate(element => parseFloat((element as HTMLElement).style.left)), left + 16);
      {
        const gripBox = await grip.boundingBox();
        assert.ok(gripBox);
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: gripBox.x + gripBox.width / 2, y: gripBox.y + gripBox.height / 2 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: gripBox.x + gripBox.width / 2 + 20, y: gripBox.y + gripBox.height / 2 + 20 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(gripBox.x + 22, gripBox.y + 22);
          await page.mouse.down();
          await page.mouse.move(gripBox.x + 42, gripBox.y + 42, { steps: 5 });
          assert.equal(await grip.evaluate(element => getComputedStyle(element).animationName),
            colorScheme === "dark" ? "none" : "org-pickup-sway");
          if (process.env.HM_ORG_SPACE_SCREENSHOTS && colorScheme === "light") {
            const startTransform = await grip.evaluate(element => getComputedStyle(element).transform);
            await page.waitForTimeout(300);
            assert.notEqual(await grip.evaluate(element => getComputedStyle(element).transform), startTransform);
            await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/org-pickup-${width}-${colorScheme}.png` });
          }
          await page.mouse.up();
        }
        assert.ok(Math.abs(await node.evaluate(element => parseFloat((element as HTMLElement).style.left)) - (left + 16 + 20 / scale)) < .1);
      }
      const savedPosition = await node.evaluate(element => ({
        x: parseFloat((element as HTMLElement).style.left), y: parseFloat((element as HTMLElement).style.top),
      }));
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      await page.getByRole("tab", { name: "Organization" }).click();
      await space.waitFor();
      assert.deepEqual(await node.evaluate(element => ({
        x: parseFloat((element as HTMLElement).style.left), y: parseFloat((element as HTMLElement).style.top),
      })), savedPosition, "node position survives exit and re-entry");
      const reopened = await viewport.boundingBox();
      const reopenedCard = await grip.boundingBox();
      assert.ok(reopened && reopenedCard && reopenedCard.x >= reopened.x && reopenedCard.x + reopenedCard.width <= reopened.x + reopened.width &&
        reopenedCard.y >= reopened.y && reopenedCard.y + reopenedCard.height <= reopened.y + reopened.height, "saved position is fitted on re-entry");
      if (width === 900 && colorScheme === "light") {
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.addStyleTag({ content: css });
        await page.waitForFunction(() => !!window.syntheticOrgFeed);
        await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
        await open();
        assert.deepEqual(await node.evaluate(element => ({
          x: parseFloat((element as HTMLElement).style.left), y: parseFloat((element as HTMLElement).style.top),
        })), savedPosition, "node position survives a full reload");
        await page.evaluate(() => {
          localStorage.setItem("hm:org-position:v1:avery", JSON.stringify({ x: -200000, y: -100000 }));
          localStorage.setItem("hm:org-position:v1:blair", JSON.stringify({ x: 200000, y: 100000 }));
        });
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.addStyleTag({ content: css });
        await page.waitForFunction(() => !!window.syntheticOrgFeed);
        await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
        await open();
        const extent = await viewport.boundingBox();
        assert.ok(extent);
        for (const card of await graph.locator(".org-person-card").all()) {
          const box = await card.boundingBox();
          assert.ok(box && box.x >= extent.x && box.y >= extent.y && box.x + box.width <= extent.x + extent.width &&
            box.y + box.height <= extent.y + extent.height, "far-apart saved cards fit without changing their positions");
        }
        assert.equal(await node.evaluate(element => parseFloat((element as HTMLElement).style.left)), -200000);
        await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
          key: "hm:org-position:v1:avery", newValue: JSON.stringify({ x: -199000, y: -100000 }),
        })));
        await page.waitForFunction(() => (document.querySelector('[data-org-node="avery"]') as HTMLElement).style.left === "-199000px");
        await graph.getByRole("button", { name: "Arrange nodes" }).click();
        await page.evaluate(`window.originalSetItem = Storage.prototype.setItem;
          Storage.prototype.setItem = function() { throw new Error("Synthetic storage failure"); };`);
        await grip.focus();
        await page.keyboard.press("ArrowRight");
        await space.getByRole("alert").getByText(/Could not save the canvas layout/).waitFor();
        await page.evaluate(`Storage.prototype.setItem = window.originalSetItem;`);
        const cycle = { ...saved, revision: saved.revision + 1,
          agents: saved.agents.map(agent => agent.id === "former" ? { ...agent, archived: false } : agent),
          personas: saved.personas!.map(persona => ({
            ...persona, teamMemberIds: persona.id === "avery" ? ["blair"] : persona.id === "blair" ?
              ["avery", "casey"] : persona.id === "former" ? ["casey"] : [],
          })) };
        await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), cycle);
        await graph.locator('[data-org-link="blair:avery"]').waitFor({ state: "attached" });
        await graph.getByRole("button", { name: "Arrange nodes" }).click();
        const cyclePositions = await graph.locator("[data-org-node]").evaluateAll(elements => Object.fromEntries(
          elements.map(element => [element.getAttribute("data-org-node"), {
            x: parseFloat((element as HTMLElement).style.left), y: parseFloat((element as HTMLElement).style.top),
          }])));
        assert.ok(cyclePositions.avery.y < cyclePositions.blair.y,
          "a source cycle disconnected from the chosen root still gets a parent-relative spanning tree");
        assert.equal(new Set(Object.values(cyclePositions).map(point => `${point.x},${point.y}`)).size, 4,
          "cyclic and multi-parent graph nodes do not overlap");
        saved = { ...saved, revision: cycle.revision + 1 };
        await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
        await graph.locator('[data-org-node="former"]').waitFor({ state: "detached" });
        for (const edge of ["left", "right", "top", "bottom"] as const) {
          await graph.getByRole("button", { name: "Arrange nodes" }).click();
          const card = await grip.boundingBox();
          const region = await viewport.boundingBox();
          assert.ok(card && region);
          const original = await viewport.locator(".org-graph-world").evaluate(element => {
            const matrix = new DOMMatrix(getComputedStyle(element).transform);
            return { x: matrix.e, y: matrix.f };
          });
          await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
          await page.mouse.down();
          await page.mouse.move(edge === "left" ? region.x + 2 : edge === "right" ? region.x + region.width - 2 : card.x + card.width / 2,
            edge === "top" ? region.y + 2 : edge === "bottom" ? region.y + region.height - 2 : card.y + card.height / 2,
            { steps: 4 });
          await page.waitForTimeout(200);
          const shifted = await viewport.locator(".org-graph-world").evaluate(element => {
            const matrix = new DOMMatrix(getComputedStyle(element).transform);
            return { x: matrix.e, y: matrix.f };
          });
          await page.mouse.up();
          assert.ok(edge === "left" ? shifted.x > original.x : edge === "right" ? shifted.x < original.x :
            edge === "top" ? shifted.y > original.y : shifted.y < original.y, `dragging near ${edge} auto-pans`);
        }
      }
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      {
        const sourceBox = await graph.getByRole("button", { name: "Connect from Avery" }).boundingBox();
        const targetBox = await graph.locator('[data-org-node="blair"]').boundingBox();
        assert.ok(sourceBox && targetBox);
        const target = { x: Math.max(viewportBox.x + 1, targetBox.x - 8), y: targetBox.y + targetBox.height / 2 };
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sourceBox.x + sourceBox.width / 2, y: sourceBox.y + sourceBox.height / 2 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [target] });
          await page.waitForFunction(() => document.querySelector('[data-org-node="blair"]')?.getAttribute("data-link-target") === "true");
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
          await page.mouse.down();
          await page.mouse.move(target.x, target.y, { steps: 5 });
          await page.waitForFunction(() => document.querySelector('[data-org-node="blair"]')?.getAttribute("data-link-target") === "true");
          await page.mouse.up();
        }
        assert.equal(await graph.locator('[data-org-link="avery:blair"]').count(), 0);
        await graph.getByRole("button", { name: "Connect from Avery" }).click();
        await graph.getByRole("button", { name: "Connect to Blair" }).click();
      }
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      assert.equal(await graph.locator('[data-org-node="avery"] .org-role').count(), 0,
        "role preview reflects draft connections");
      assert.equal(saveCount, 0, "link changes are staged");
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      assert.equal(saveCount, 0, "cancel never saves");
      assert.equal(await page.locator(".world-panel").getAttribute("aria-hidden"), "false");
      assert.equal(await worldPanel.evaluate(element => (element as HTMLElement).inert), false,
        "the world becomes keyboard-operable again when the organization editor closes");
      await page.getByRole("button", { name: "Close Manage" }).click();
      const tilt = page.getByRole("slider", { name: "Camera tilt" });
      assert.ok((await tilt.boundingBox())!.width >= 44, "tilt slider retains a touch-sized target");
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/office-overhead-${width}-${colorScheme}.png` });
      }
      await tilt.focus();
      await page.keyboard.press("ArrowUp");
      assert.equal(await tilt.inputValue(), "1");
      assert.equal(await page.evaluate(() => localStorage.getItem("hm:camera-tilt:v1")), "0.01");
      await tilt.fill("100");
      assert.equal(await tilt.getAttribute("aria-valuetext"), "100 percent toward floor level");
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/office-tilt-${width}-${colorScheme}.png` });
      }
      await openManageAgents(page);
      await page.getByRole("tab", { name: "Organization" }).click();
      await space.waitFor();
      await page.locator("#system-panel").waitFor({ state: "detached" });
      await page.waitForFunction(() => document.activeElement?.textContent === "Organization");
      assert.equal(await graph.locator('[data-org-link="avery:blair"]').count(), 1);
      await graph.getByRole("button", { name: "Connect from Avery" }).focus();
      await page.keyboard.press("Enter");
      assert.equal(await graph.getByRole("button", { name: "Connect from Avery" }).getAttribute("aria-pressed"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await page.getByRole("dialog", { name: "Discard organization changes?" }).count(), 0);
      assert.equal(await graph.getByRole("button", { name: "Connect from Avery" }).getAttribute("aria-pressed"), "false");
      await grip.click();
      assert.equal(await space.getByLabel("Avery's team controls").count(), 0);
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      await graph.getByRole("button", { name: "Connect from Blair" }).click();
      await graph.getByRole("button", { name: "Connect to Casey" }).focus();
      await graph.getByRole("button", { name: "Connect to Casey" }).click();
      failAt = saveCount + 2;
      await page.getByRole("button", { name: "Save organization changes" }).click();
      await space.getByRole("alert").getByText(/1 of 2 teams confirmed saved/).waitFor();
      assert.deepEqual(saved.personas!.find(persona => persona.id === "avery")!.teamMemberIds, ["former"]);
      assert.equal(await graph.locator('[data-org-node="avery"] .org-role').count(), 0,
        "archived recipients do not count as active connections");
      assert.deepEqual(saved.personas!.find(persona => persona.id === "blair")!.teamMemberIds, []);
      await page.getByRole("button", { name: "Save organization changes" }).click();
      await page.getByRole("tab", { name: "People" }).waitFor();
      assert.deepEqual(saved.personas!.find(persona => persona.id === "blair")!.teamMemberIds, ["casey"]);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.addStyleTag({ content: css });
      await page.waitForFunction(() => !!window.syntheticOrgFeed);
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
      await open();
      assert.equal(await graph.locator('[data-org-link="avery:former"]').count(), 0);
      const restored = { ...saved, revision: saved.revision + 1,
        agents: saved.agents.map(agent => agent.id === "former" ? { ...agent, archived: false } : agent) };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), restored);
      await graph.locator('[data-org-link="avery:former"]').waitFor({ state: "attached" });
      assert.deepEqual(saved.personas!.find(persona => persona.id === "avery")!.teamMemberIds, ["former"]);
      saved = { ...saved, revision: restored.revision + 1 };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
      await graph.locator('[data-org-link="avery:former"]').waitFor({ state: "detached" });
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Connect to Blair" }).click();
      saved = { ...saved, revision: saved.revision + 1, personas: saved.personas!.map(persona =>
        persona.id === "avery" ? { ...persona, teamMemberIds: [] } : persona) };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
      const beforeConflict = saveCount;
      await page.getByRole("button", { name: "Save organization changes" }).click();
      await space.getByRole("alert").getByText(/changed elsewhere/).waitFor();
      assert.equal(saveCount, beforeConflict, "stale drafts fail preflight before any request");
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      await page.getByRole("tab", { name: "Organization" }).click();
      await graph.getByRole("button", { name: "Connect from Casey" }).click();
      await graph.getByRole("button", { name: "Connect to Blair" }).click();
      assert.equal(saved.personas!.find(persona => persona.id === "casey")!.teamMemberIds, undefined);
      assert.equal(await graph.locator('[data-org-link="casey:blair"]').count(), 1);
      await page.getByRole("button", { name: "Save organization changes" }).click();
      assert.deepEqual(saved.personas!.find(persona => persona.id === "casey")!.teamMemberIds, ["blair"]);
      await page.getByRole("tab", { name: "Organization" }).click();
      await graph.getByRole("button", { name: "Connect from Casey" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      await page.getByRole("button", { name: "Save organization changes" }).click();
      assert.equal(saved.personas!.find(persona => persona.id === "casey")!.teamMemberIds, undefined);
      await page.getByRole("tab", { name: "Organization" }).click();
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Connect to Blair" }).click();
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      assert.deepEqual(saved.personas!.find(persona => persona.id === "avery")!.teamMemberIds, []);
      await page.getByRole("tab", { name: "Organization" }).click();
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Connect to Blair" }).click();
      await page.getByRole("button", { name: "Save organization changes" }).click();
      assert.deepEqual(saved.personas!.find(persona => persona.id === "avery")!.teamMemberIds, ["blair"]);
      await page.getByRole("tab", { name: "Organization" }).click();
      assert.ok(await viewport.evaluate(element => element.scrollHeight >= element.clientHeight));
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      const empty = { ...saved, revision: saved.revision + 10, agents: [], personas: [] };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      await page.getByRole("tab", { name: "Organization" }).click();
      await space.getByText("No active agents. Return to People to add or restore an agent.").waitFor();
      assert.equal(await graph.locator("[data-org-node]").count(), 0);
      if (process.env.HM_ORG_SPACE_SCREENSHOTS) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.HM_ORG_SPACE_SCREENSHOTS}/org-empty-${width}-${colorScheme}.png` });
      }
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      const crowded: Room = { ...saved, revision: empty.revision + 1,
        agents: Array.from({ length: 16 }, (_, index) => ({ ...initial.agents[0], id: `agent-${index}`,
          personaId: `agent-${index}`, sessionId: `session-${index}`, name: `Agent ${index}`, deskIndex: index })),
        personas: Array.from({ length: 15 }, (_, index) => ({ ...initial.personas![0], id: `agent-${index}`,
          name: `Agent ${index}`, teamMemberIds: index < 4 ? [`agent-${index + 1}`] :
            index === 6 ? ["agent-4"] : index === 7 ? ["agent-8"] : index === 8 ? ["agent-7"] : [] })) };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
      await page.getByRole("tab", { name: "Organization" }).click();
      assert.equal(await graph.locator("[data-org-node]").count(), 16);
      assert.equal(await graph.getByRole("button", { name: "Connect from Agent 15" }).isDisabled(), true);
      assert.equal(await graph.getByRole("button", { name: "Move Agent 15" }).isDisabled(), true);
      assert.equal(await graph.locator('[data-org-node="agent-0"] .org-node-input svg').count(), 1);
      assert.equal(await graph.locator('[data-org-link="agent-7:agent-8"]').count(), 1);
      assert.equal(await graph.locator('[data-org-link="agent-8:agent-7"]').count(), 1);
      const positionsBeforeDraft = await graph.locator("[data-org-node]").evaluateAll(nodes =>
        nodes.map(node => [(node as HTMLElement).style.left, (node as HTMLElement).style.top]));
      await graph.getByRole("button", { name: "Connect from Agent 6" }).click();
      assert.equal(await graph.getByRole("button", { name: "Connect to Agent 0" }).isEnabled(), true);
      await graph.getByRole("button", { name: "Connect to Agent 0" }).click();
      assert.equal(await graph.locator('[data-org-link="agent-6:agent-0"]').count(), 1);
      assert.deepEqual(await graph.locator("[data-org-node]").evaluateAll(nodes =>
        nodes.map(node => [(node as HTMLElement).style.left, (node as HTMLElement).style.top])), positionsBeforeDraft,
      "editing a multi-parent graph does not move its nodes");
      const fittedScale = await graph.locator(".org-graph-world").evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
      const fitBounds = await viewport.boundingBox();
      assert.ok(fitBounds);
      for (const card of await graph.locator(".org-person-card").all()) {
        const bounds = await card.boundingBox();
        assert.ok(bounds && bounds.x >= fitBounds.x && bounds.y >= fitBounds.y &&
          bounds.x + bounds.width <= fitBounds.x + fitBounds.width &&
          bounds.y + bounds.height <= fitBounds.y + fitBounds.height, "all 16 cards fit initially");
      }
      if (width < 500) {
        const cdp = await page.context().newCDPSession(page);
        const y = fitBounds.y + fitBounds.height - 160;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 1, x: 90, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 1, x: 90, y }, { id: 2, x: 160, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ id: 1, x: 60, y }, { id: 2, x: 190, y }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await cdp.detach();
      } else {
        await page.mouse.move(fitBounds.x + fitBounds.width / 2, fitBounds.y + fitBounds.height / 2);
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, -80);
        await page.keyboard.up("Control");
      }
      await page.waitForFunction(previous => new DOMMatrix(getComputedStyle(document.querySelector(".org-graph-world")!).transform).a > previous, fittedScale);
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      const zoomForPan = async () => {
        await viewport.focus();
        for (let index = 0; index < 17; index++) await page.keyboard.press("+");
      };
      await zoomForPan();
      const zoomAnchor = await viewport.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const x = Math.min(120, bounds.width / 2), y = Math.min(150, bounds.height / 2);
        const world = element.querySelector(".org-graph-world")!;
        const matrix = new DOMMatrix(getComputedStyle(world).transform);
        const before = { x: (x - matrix.e) / matrix.a, y: (y - matrix.f) / matrix.a };
        for (let i = 0; i < 3; i++) element.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true, cancelable: true, ctrlKey: true, deltaY: 15,
          clientX: bounds.left + x, clientY: bounds.top + y,
        }));
        return { ...before, pointerX: x, pointerY: y };
      });
      await page.waitForTimeout(100);
      const actualAnchor = await viewport.evaluate((element, anchor) => {
        const matrix = new DOMMatrix(getComputedStyle(element.querySelector(".org-graph-world")!).transform);
        return { x: (anchor.pointerX - matrix.e) / matrix.a, y: (anchor.pointerY - matrix.f) / matrix.a };
      }, zoomAnchor);
      assert.ok(Math.abs(actualAnchor.x - zoomAnchor.x) < 2 && Math.abs(actualAnchor.y - zoomAnchor.y) < 2,
        "consecutive zoom events retain the point under the pointer");
      const box = await viewport.boundingBox();
      assert.ok(box);
      const offset = () => viewport.locator(".org-graph-world").evaluate(element => {
        const matrix = new DOMMatrix(getComputedStyle(element).transform);
        return { x: matrix.e, y: matrix.f };
      });
      const panStart = await viewport.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        for (let y = bounds.bottom - 30; y > bounds.top + 220; y -= 30) {
          for (let x = bounds.right - 20; x > bounds.left + 10; x -= 30) {
            const hit = document.elementFromPoint(x, y);
            if (hit && element.contains(hit) && !hit.closest("[data-org-node]")) return { x, y };
          }
        }
        return null;
      });
      assert.ok(panStart, "canvas has blank space for panning");
      const beforePan = await offset();
      if (width < 500) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [panStart] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: panStart.x, y: panStart.y - 200 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await cdp.detach();
      } else {
        await page.mouse.move(panStart.x, panStart.y);
        await page.mouse.down();
        await page.mouse.move(panStart.x, panStart.y - 200, { steps: 5 });
        await page.mouse.up();
      }
      assert.ok((await offset()).y < beforePan.y - 100, "background gesture pans the crowded canvas");
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      await zoomForPan();
      const beforeWheel = await offset();
      await page.mouse.move(box.x + box.width - 12, box.y + 450);
      await page.mouse.wheel(0, 180);
      await page.waitForFunction(previous => new DOMMatrix(getComputedStyle(document.querySelector(".org-graph-world")!).transform).f < previous, beforeWheel.y);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      await zoomForPan();
      const beforeShift = await offset();
      await page.mouse.move(box.x + box.width - 12, box.y + 450);
      await page.keyboard.down("Shift");
      await page.mouse.wheel(0, 120);
      await page.keyboard.up("Shift");
      await page.waitForFunction(previous => new DOMMatrix(getComputedStyle(document.querySelector(".org-graph-world")!).transform).e < previous, beforeShift.x);
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      await zoomForPan();
      await viewport.focus();
      const beforeKeyboard = await offset();
      await page.keyboard.press("ArrowDown");
      await page.waitForFunction(previous => new DOMMatrix(getComputedStyle(document.querySelector(".org-graph-world")!).transform).f < previous, beforeKeyboard.y);
      await page.keyboard.press("Escape");
      await page.getByRole("tab", { name: "People" }).waitFor();
      await page.waitForFunction(() => {
        const active = document.activeElement;
        return active?.getAttribute("role") === "tab" && active.getAttribute("aria-label") === "People" &&
          active.getAttribute("aria-selected") === "true";
      });
      const rosterScroll = page.locator("#system-panel .activity-list-scroll");
      const rosterTabs = page.getByRole("tablist", { name: "Agent views" });
      assert.ok(await rosterScroll.evaluate(element => element.scrollHeight > element.clientHeight));
      await rosterScroll.evaluate(element => { element.scrollTop = 100; });
      const tabTop = (await rosterTabs.boundingBox())!.y;
      await rosterScroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
      assert.ok(await rosterScroll.evaluate(element => element.scrollTop > 0));
      const bottomTabTop = (await rosterTabs.boundingBox())!.y;
      assert.ok(Math.abs(bottomTabTop - tabTop) <= 1, `roster tabber stays fixed while scrolling (${tabTop} → ${bottomTabTop})`);
      const tabBackground = await rosterTabs.evaluate(element => {
        const background = getComputedStyle(element, "::before");
        return { color: background.backgroundColor, left: background.left, right: background.right };
      });
      assert.equal(tabBackground.color.endsWith(", 0)") || tabBackground.left !== "-16px" || tabBackground.right !== "-16px",
        false, `sticky background covers the side margins: ${JSON.stringify(tabBackground)}`);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
