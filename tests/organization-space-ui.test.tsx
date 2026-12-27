import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";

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
      const open = async () => {
        await page.getByRole("button", { name: /Manage agents/ }).click();
        await page.getByRole("tab", { name: "Organization" }).click();
        await page.getByRole("region", { name: "Organization editor" }).waitFor();
      };
      await open();
      const space = page.getByRole("region", { name: "Organization editor" });
      const graph = space.getByLabel("Delegation canvas", { exact: true });
      const viewport = space.getByRole("region", { name: "Pan delegation canvas" });
      await page.locator("#system-panel").waitFor({ state: "hidden" });
      assert.equal(await page.locator(".world-panel").getAttribute("aria-hidden"), "true");
      await page.waitForFunction(() => document.activeElement?.textContent === "Organization");
      assert.equal(await page.locator(".world-panel").evaluate(element => (element as HTMLElement).inert), true);
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".world-panel")!).opacity === "0");
      if (colorScheme === "dark") assert.equal(await page.locator(".world-panel").evaluate(element => getComputedStyle(element).transitionDuration), "0s");
      assert.deepEqual(await page.locator(".top-stats button").allTextContents(), ["", "", ""]);
      const help = page.getByRole("button", { name: "Organization canvas help" });
      await help.focus();
      assert.equal(await page.getByRole("tooltip").isVisible(), true);
      await help.click();
      assert.equal(await help.getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await help.getAttribute("aria-expanded"), "false");
      assert.equal(await page.getByRole("tooltip").isVisible(), false);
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
      const grip = graph.getByRole("button", { name: "Move Avery" });
      const node = graph.locator('[data-org-node="avery"]');
      const left = await node.evaluate(element => parseFloat((element as HTMLElement).style.left));
      await grip.focus(); await page.keyboard.press("ArrowRight");
      assert.equal(await node.evaluate(element => parseFloat((element as HTMLElement).style.left)), left + 16);
      {
        const gripBox = await grip.boundingBox();
        assert.ok(gripBox);
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: gripBox.x + 22, y: gripBox.y + 22 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: gripBox.x + 42, y: gripBox.y + 42 }] });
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
        assert.equal(await node.evaluate(element => parseFloat((element as HTMLElement).style.left)), left + 36);
      }
      {
        const sourceBox = await graph.getByRole("button", { name: "Connect from Avery" }).boundingBox();
        const targetBox = await graph.locator('[data-org-node="blair"]').boundingBox();
        assert.ok(sourceBox && targetBox);
        if (width < 500) {
          const cdp = await page.context().newCDPSession(page);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sourceBox.x + 22, y: sourceBox.y + 22 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height / 2 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await cdp.detach();
        } else {
          await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
          await page.mouse.down();
          await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 5 });
          await page.mouse.up();
        }
        assert.equal(await graph.locator('[data-org-link="avery:blair"]').count(), 0);
        await graph.getByRole("button", { name: "Connect from Avery" }).click();
        await graph.getByRole("button", { name: "Connect to Blair" }).click();
      }
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      assert.equal(await graph.locator('[data-org-node="avery"] .org-role').innerText(), "Manager",
        "draft connections do not change the committed role");
      assert.equal(saveCount, 0, "link changes are staged");
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      assert.equal(saveCount, 0, "cancel never saves");
      assert.equal(await page.locator(".world-panel").getAttribute("aria-hidden"), "false");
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
      await page.getByRole("button", { name: /Manage agents/ }).click();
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
          name: `Agent ${index}`, teamMemberIds: [] })) };
      await page.evaluate(snapshot => window.syntheticOrgFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
      await page.getByRole("tab", { name: "Organization" }).click();
      assert.equal(await graph.locator("[data-org-node]").count(), 16);
      assert.equal(await graph.getByRole("button", { name: "Connect from Agent 15" }).isDisabled(), true);
      assert.equal(await graph.getByRole("button", { name: "Move Agent 15" }).isDisabled(), true);
      assert.ok(await viewport.evaluate(element => element.scrollHeight > element.clientHeight));
      const box = await viewport.boundingBox();
      assert.ok(box);
      if (width < 500) {
        const cdp = await page.context().newCDPSession(page);
        const x = box.x + box.width - 12;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: box.y + 650 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: box.y + 450 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await cdp.detach();
      } else {
        await page.mouse.move(box.x + box.width - 12, box.y + 650);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 12, box.y + 450, { steps: 5 });
        await page.mouse.up();
      }
      assert.ok(await viewport.evaluate(element => element.scrollTop > 0), "background gesture pans the crowded canvas");
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      assert.equal(await viewport.evaluate(element => element.scrollTop), 0);
      await page.mouse.move(box.x + box.width - 12, box.y + 450);
      await page.mouse.wheel(0, 180);
      await page.waitForFunction(() => document.querySelector('[aria-label="Pan delegation canvas"]')!.scrollTop > 0);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      await page.mouse.move(box.x + box.width - 12, box.y + 450);
      await page.keyboard.down("Shift");
      await page.mouse.wheel(0, 120);
      await page.keyboard.up("Shift");
      await page.waitForFunction(() => document.querySelector('[aria-label="Pan delegation canvas"]')!.scrollLeft > 0);
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      await viewport.focus();
      await page.keyboard.press("ArrowDown");
      await page.waitForFunction(() => document.querySelector('[aria-label="Pan delegation canvas"]')!.scrollTop > 0);
      await page.keyboard.press("Escape");
      await page.getByRole("tab", { name: "People" }).waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
