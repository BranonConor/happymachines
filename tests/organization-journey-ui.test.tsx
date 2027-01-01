import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";
import { openManageAgents } from "./open-team.js";

declare global {
  interface Window {
    syntheticFeed: {
      listeners: { error: () => void };
      onmessage: (event: { data: string }) => void;
    };
  }
}

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

test("organization distinguishes interruption, empty and recovered snapshots", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"', "import.meta.glob": "__syntheticGlob" },
    banner: { js: "const __syntheticGlob = () => ({});" } });
  const now = Date.now();
  const empty: Room = { revision: 1, workspace: "/synthetic", connected: true, error: null,
    agents: [], personas: [], assignments: [], progression: [], projects: [], worktrees: [], meetings: [] };
  const populated: Room = { ...empty, revision: 3,
    agents: [{ id: "agent", personaId: "agent", sessionId: "session", name: "Avery", deskIndex: 0,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Available",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] },
    { id: "blair", personaId: "blair", sessionId: "blair-session", name: "Blair", deskIndex: 1,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "working", activity: "Working",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] }],
    personas: [{ id: "agent", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true, teamMemberIds: ["blair"],
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] },
    { id: "blair", name: "Blair", artId: 1, createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }] };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [320, 390, 900]) for (const colorScheme of ["light", "dark"] as const) {
      const reducedMotion = colorScheme === "light";
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
        reducedMotion: reducedMotion ? "reduce" : "no-preference", hasTouch: width <= 540 });
      const errors: string[] = [];
      const mutations: string[] = [];
      const teamRequests: { personaId: string; memberIds: string[] | null; expectedMembers?: string[] | null }[] = [];
      let failNextTeamSave = false;
      let nextTeamRevision = 8;
      let savedRoom = populated;
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript({ content: `
        if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
        window.EventSource = class {
          static CLOSED = 2; readyState = 1; onmessage = null; listeners = {};
          constructor() { window.syntheticFeed = this; }
          addEventListener(name, callback) { this.listeners[name] = callback; }
          close() {}
        };
      ` });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "organization.test") return route.abort();
        if (route.request().method() !== "GET") mutations.push(url.pathname);
        if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
          body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
        if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        if (url.pathname === "/fonts/martian-mono/MartianMono-variable.ttf" ||
          url.pathname === "/brand/happymachines-horizontal-light.svg" ||
          url.pathname === "/brand/happymachines-horizontal-dark.svg" ||
          /^\/brand\/providers\/[a-z-]+\.svg$/.test(url.pathname)) {
          return route.fulfill({ path: `public${url.pathname}` });
        }
        if (url.pathname === "/api/state") return new Promise<void>(() => {});
        if (url.pathname === "/api/persona-delegation-team") {
          const body = route.request().postDataJSON() as typeof teamRequests[number];
          teamRequests.push(body);
          if (failNextTeamSave) {
            failNextTeamSave = false;
            return route.fulfill({ status: 500, json: { error: "Synthetic save failure" } });
          }
          savedRoom = { ...savedRoom, revision: nextTeamRevision++, personas: savedRoom.personas!.map(persona =>
            persona.id === body.personaId ? { ...persona, teamMemberIds: body.memberIds ?? undefined } : persona) };
          return route.fulfill({ json: savedRoom });
        }
        if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
        if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
        return route.fulfill({ status: 404, body: url.pathname });
      });
      await page.goto("http://organization.test/", { waitUntil: "domcontentloaded" });
      await page.evaluate(theme => document.documentElement.setAttribute("data-office-theme", theme), colorScheme);
      const css = existsSync("dist/assets") ? readdirSync("dist/assets").filter(path => path.startsWith("index-") && path.endsWith(".css"))
        .map(path => `dist/assets/${path}`) : ["agent-inc/app/styles.css", "agent-inc-live/live.css",
        "agent-inc-live/sdk-chat.css", "agent-inc-live/overview.css", "agent-inc-live/controls.css",
        "agent-inc-live/design-system.css", "agent-inc-live/src/organization.css"];
      await page.addStyleTag({ content: css.map(path => readFileSync(path, "utf8")).join("\n") });
      if (existsSync("dist/assets")) await page.addStyleTag({ content:
        ["agent-inc-live/sdk-chat.css", "agent-inc-live/src/organization.css"].map(path => readFileSync(path, "utf8")).join("\n") });
      await page.waitForFunction(() => !!window.syntheticFeed);
      if (process.env.HM_OVERVIEW_BENCHMARK) {
        const crowded: Room = { ...populated, revision: 10,
          agents: Array.from({ length: 16 }, (_, index) => ({ ...populated.agents[index % 2],
            id: `agent-${index}`, personaId: `person-${index}`, sessionId: `session-${index}`,
            name: `Synthetic coworker ${index}`, deskIndex: index })),
          personas: Array.from({ length: 16 }, (_, index) => ({ ...populated.personas![index % 2],
            id: `person-${index}`, name: `Synthetic coworker ${index}`, teamMemberIds: undefined })) };
        await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
        await page.waitForSelector(".navigation-toggle");
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.start");
        if (process.env.HM_OVERVIEW_TRACE) {
          await cdp.send("Tracing.start", { categories: "devtools.timeline,blink.user_timing", transferMode: "ReturnAsStream" });
        }
        const results = [];
        for (let index = 0; index < 5; index++) {
          results.push(await page.evaluate(async idle => {
            const durations: number[] = [];
            const observer = new PerformanceObserver(list => {
              for (const entry of list.getEntries()) durations.push(entry.duration);
            });
            observer.observe({ type: "longtask", buffered: false });
            performance.mark("overview-benchmark-start");
            const start = performance.now();
            if (!idle) (document.querySelector(".navigation-toggle") as HTMLButtonElement).click();
            await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
            const paint = performance.now() - start;
            performance.mark("overview-benchmark-paint");
            await new Promise(resolve => setTimeout(resolve, 600));
            observer.disconnect();
            return { paint, longTasks: durations };
          }, Boolean(process.env.HM_OVERVIEW_BENCHMARK_IDLE)));
          if (!process.env.HM_OVERVIEW_BENCHMARK_IDLE) await page.getByRole("button", { name: "Close navigation" }).first().click();
          await page.waitForTimeout(300);
        }
        const profile = await cdp.send("Profiler.stop");
        const fs = await import("node:fs");
        if (process.env.HM_OVERVIEW_TRACE) {
          const complete = new Promise<string>(resolve => cdp.once("Tracing.tracingComplete", event => resolve(event.stream!)));
          await cdp.send("Tracing.end");
          const stream = await complete;
          let trace = "";
          for (;;) {
            const part = await cdp.send("IO.read", { handle: stream });
            trace += part.data;
            if (part.eof) break;
          }
          await cdp.send("IO.close", { handle: stream });
          fs.writeFileSync(process.env.HM_OVERVIEW_TRACE, trace);
        }
        fs.writeFileSync(process.env.HM_OVERVIEW_BENCHMARK, JSON.stringify({ results, profile }, null, 2));
        console.log("Overview benchmark", JSON.stringify(results));
        await page.close();
        return;
      }
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), { ...empty, revision: -1 });
      const clock = page.locator(".time-preview");
      const bounds = await clock.boundingBox();
      assert.ok(bounds && bounds.width <= (width <= 540 ? 32 : 88));
      if (process.env.HM_CLOCK_SCREENSHOTS) {
        console.log(`Clock ${width} ${colorScheme}: ${bounds?.width} x ${bounds?.height}`);
        await page.screenshot({ path: `${process.env.HM_CLOCK_SCREENSHOTS}/clock-${width}-${colorScheme}-closed.png` });
        await clock.hover();
        await page.screenshot({ path: `${process.env.HM_CLOCK_SCREENSHOTS}/clock-${width}-${colorScheme}-hover.png` });
        await page.mouse.move(width / 2, 200);
      }
      assert.match(await clock.getAttribute("aria-labelledby") ?? "", /office-time-value/);
      assert.equal(await page.getByRole("button", { name: /Office time settings .* Scene time advancing/ }).count(), 1);
      await clock.focus();
      assert.equal(await clock.evaluate(element => element.matches(":focus-visible")), true);
      if (process.env.HM_CLOCK_SCREENSHOTS) {
        await page.screenshot({ path: `${process.env.HM_CLOCK_SCREENSHOTS}/clock-${width}-${colorScheme}-focus.png` });
      }
      await page.keyboard.press("Enter");
      const timeSettings = page.locator(".time-popover");
      await timeSettings.waitFor();
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".time-popover")!).opacity === "1");
      const popover = await timeSettings.boundingBox();
      assert.ok(popover && popover.x >= 0 && popover.x + popover.width <= width && popover.width <= 252);
      assert.equal(await timeSettings.evaluate(element => getComputedStyle(element).backgroundColor.endsWith(", 0)")), false);
      assert.equal(await clock.locator(".time-arrow svg").evaluate(element => getComputedStyle(element).transitionDuration),
        reducedMotion ? "0s" : "0.16s");
      if (process.env.HM_CLOCK_SCREENSHOTS) {
        await page.screenshot({ path: `${process.env.HM_CLOCK_SCREENSHOTS}/clock-${width}-${colorScheme}-open.png` });
      }
      assert.equal(await timeSettings.getByText("Scene time advancing").count(), 1);
      const slider = timeSettings.getByRole("slider", { name: "Time of day" });
      await slider.focus();
      const beforeTime = Number(await slider.getAttribute("aria-valuenow"));
      await page.keyboard.press(beforeTime >= 1410 ? "ArrowLeft" : "ArrowRight");
      assert.notEqual(Number(await slider.getAttribute("aria-valuenow")), beforeTime);
      assert.match(await slider.getAttribute("aria-valuetext") ?? "", /^\d\d:\d\d$/);
      assert.equal(await timeSettings.getByText("Scene time paused").count(), 1);
      assert.match(await clock.getAttribute("data-locked") ?? "", /true/);
      const effects = timeSettings.getByRole("switch", { name: "Commute effects" });
      const wasChecked = await effects.getAttribute("aria-checked");
      await effects.click();
      assert.notEqual(await effects.getAttribute("aria-checked"), wasChecked);
      await timeSettings.getByRole("button", { name: "Resume scene time" }).click();
      assert.equal(await timeSettings.getByText("Scene time advancing").count(), 1);
      const realTime = timeSettings.getByRole("switch", { name: "Use real time" });
      await realTime.click();
      assert.equal(await timeSettings.getByText("Using real time").count(), 1);
      assert.equal(await timeSettings.getByRole("button", { name: "Pause scene time" }).isDisabled(), true);
      await realTime.click();
      assert.equal(await timeSettings.getByText("Scene time advancing").count(), 1);
      await page.keyboard.press("Escape");
      await timeSettings.waitFor({ state: "hidden" });
      assert.equal(await clock.evaluate(element => document.activeElement === element), true);
      if (width <= 540) {
        await clock.tap();
        await timeSettings.waitFor();
        await page.waitForFunction(() => getComputedStyle(document.querySelector(".time-popover")!).opacity === "1");
        const track = await timeSettings.locator('[data-slot="slider-track"]').boundingBox();
        assert.ok(track);
        await page.touchscreen.tap(track.x + track.width * .75, track.y + track.height / 2);
        await timeSettings.getByText("Scene time paused").waitFor();
        await timeSettings.getByRole("button", { name: "Resume scene time" }).tap();
        await page.keyboard.press("Escape");
        await timeSettings.waitFor({ state: "hidden" });
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await page.evaluate(() => {
        const left = document.querySelector(".identity")!.getBoundingClientRect();
        const right = document.querySelector(".top-stats")!.getBoundingClientRect();
        const children = [...document.querySelectorAll(".identity .navigation-toggle, .identity .brand-logo, .identity .time-preview, .identity .theme-toggle")]
          .map(element => element.getBoundingClientRect());
        return Math.abs(left.top - right.top) < 1 && left.right <= right.left &&
          children.every(rect => rect.left >= left.left && rect.right <= left.right) &&
          children.every((rect, index) => !index || children[index - 1].right <= rect.left);
      }), true, "HUD controls remain aligned without overlapping");
      if (width <= 540) {
        const time = await page.evaluate(() => {
          const button = document.querySelector(".time-preview")!.getBoundingClientRect();
          const icon = document.querySelector(".time-icon")!.getBoundingClientRect();
          const arrow = getComputedStyle(document.querySelector(".time-arrow")!).display;
          return { button: { left: button.left, right: button.right }, icon: { left: icon.left, right: icon.right }, arrow };
        });
        assert.ok(time.icon.left >= time.button.left && time.icon.right <= time.button.right && time.arrow === "none",
          `Compact time icon stays inside its control: ${JSON.stringify(time)}`);
      }
      const hudButtons = [page.locator(".navigation-toggle"), page.locator(".ceo-chat-button"),
        page.locator(".theme-toggle")];
      assert.equal(await page.locator(".top-stats button").count(), 1, "the CEO chat is the only top-right control");
      assert.equal(await hudButtons[0].locator("svg.lucide-settings-2").count(), 1);
      assert.equal(await hudButtons[0].getAttribute("title"), "Open navigation");
      const buttonStyle = (element: Element) => {
        const style = getComputedStyle(element);
        const icon = getComputedStyle(element.querySelector("svg")!);
        return {
          width: style.width, height: style.height, padding: style.padding, radius: style.borderRadius,
          background: style.backgroundColor, border: style.border, shadow: style.boxShadow,
          color: style.color, transform: style.transform, outline: style.outline,
          iconWidth: icon.width, iconHeight: icon.height, stroke: icon.strokeWidth,
        };
      };
      const groupStyles = await page.evaluate(() => [".identity", ".top-stats"].map(selector => {
        const style = getComputedStyle(document.querySelector(selector)!);
        return { background: style.backgroundColor, border: style.border, radius: style.borderRadius,
          shadow: style.boxShadow, padding: style.padding, height: style.height };
      }));
      assert.deepEqual(groupStyles[0], groupStyles[1], "HUD group surfaces match");
      await page.mouse.move(width / 2, 200);
      const rest = await Promise.all(hudButtons.map(button => button.evaluate(buttonStyle)));
      for (const style of rest.slice(1)) assert.deepEqual(style, rest[0], "HUD action matches Overview at rest");
      assert.equal(rest[2].width, "32px");
      assert.equal(rest[2].height, "32px");
      assert.equal(await hudButtons[2].evaluate(element => {
        const theme = element.getBoundingClientRect();
        const overview = document.querySelector(".navigation-toggle")!.getBoundingClientRect();
        const clock = document.querySelector(".time-preview")!.getBoundingClientRect();
        return Math.abs(theme.top - overview.top) < 1 && Math.abs(theme.top - clock.top) < 1;
      }), true, "Theme, clock, and Overview are vertically aligned");
      if (process.env.HM_HUD_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_HUD_SCREENSHOTS}/hud-${width}-${colorScheme}.png`,
      });
      const hover = [];
      for (const button of hudButtons) {
        await button.hover();
        hover.push(await button.evaluate(buttonStyle));
      }
      for (const style of hover.slice(1)) assert.deepEqual(style, hover[0], "Hover styles match");
      if (process.env.HM_HUD_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_HUD_SCREENSHOTS}/hud-hover-${width}-${colorScheme}.png`,
      });
      await page.mouse.move(width / 2, 200);
      await page.keyboard.press("Tab");
      const focused = [];
      for (const button of hudButtons) {
        await button.focus();
        assert.equal(await button.evaluate(element => element.matches(":focus-visible")), true);
        focused.push(await button.evaluate(buttonStyle));
      }
      for (const style of focused.slice(1)) assert.deepEqual(style, focused[0], "Keyboard focus styles match");
      if (process.env.HM_HUD_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_HUD_SCREENSHOTS}/hud-focus-${width}-${colorScheme}.png`,
      });
      await page.mouse.move(width / 2, 200);
      const active = [];
      for (const button of hudButtons) {
        const rect = await button.boundingBox();
        assert.ok(rect);
        await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await page.mouse.down();
        active.push(await button.evaluate(buttonStyle));
        await page.mouse.move(width / 2, 200);
        await page.mouse.up();
      }
      for (const style of active.slice(1)) assert.deepEqual(style, active[0], "Pressed styles match");
      const disabled = await page.evaluate(() => [".navigation-toggle", ".ceo-chat-button"].map(selector => {
        const element = document.querySelector<HTMLButtonElement>(selector)!;
        element.disabled = true;
        const style = getComputedStyle(element);
        const result = { opacity: style.opacity, pointerEvents: style.pointerEvents };
        element.disabled = false;
        return result;
      }));
      assert.deepEqual(disabled[1], disabled[0], "Disabled styling matches the shared control");
      assert.equal(disabled[1].pointerEvents, "none");
      const themeButton = hudButtons[2];
      const initialThemeLabel = await themeButton.getAttribute("aria-label");
      const initialTheme = await page.locator("html").getAttribute("data-office-theme");
      assert.match(initialThemeLabel ?? "", /^Switch to (light|dark) theme$/);
      assert.match(await themeButton.getAttribute("title") ?? "", /^HUD appearance: /);
      await themeButton.focus();
      await page.keyboard.press("Enter");
      assert.notEqual(await themeButton.getAttribute("aria-label"), initialThemeLabel);
      assert.notEqual(await page.locator("html").getAttribute("data-office-theme"), initialTheme);
      await page.keyboard.press("Space");
      assert.equal(await themeButton.getAttribute("aria-label"), initialThemeLabel);
      assert.equal(await page.locator("html").getAttribute("data-office-theme"), initialTheme);
      if (width <= 540) {
        await themeButton.tap();
        assert.notEqual(await page.locator("html").getAttribute("data-office-theme"), initialTheme);
        await themeButton.tap();
        assert.equal(await page.locator("html").getAttribute("data-office-theme"), initialTheme);
      }
      await page.getByRole("button", { name: "Open navigation" }).focus();
      await page.keyboard.press("Enter");
      const overviewTitle = page.locator(".workspace-navigation-header > span");
      await overviewTitle.waitFor();
      assert.equal(await overviewTitle.evaluate(element => {
        const style = getComputedStyle(element);
        return style.fontFamily.includes("Martian Mono") && style.textTransform === "uppercase" &&
          Math.abs(parseFloat(style.letterSpacing) - parseFloat(style.fontSize) * .05) < .02;
      }), true);
      const overview = page.locator("#workspace-navigation");
      const scrollArea = overview.locator(".workspace-navigation-content");
      assert.equal(await overview.getByText("No agents yet.", { exact: false }).count(), 1);
      assert.ok(await scrollArea.evaluate(element => element.scrollWidth <= element.clientWidth));
      const metricColors = await overview.locator(".overview-office").evaluate(element => [
        getComputedStyle(element).backgroundColor,
        getComputedStyle(element.querySelector(".overview-metrics span")!).color,
      ]);
      const luminances = metricColors.map(value => {
        const [r, g, b] = value.match(/\d+(?:\.\d+)?/g)!.slice(0, 3).map(Number)
          .map(channel => channel / 255)
          .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      });
      assert.ok((Math.max(...luminances) + .05) / (Math.min(...luminances) + .05) >= 4.5,
        "Overview metric labels maintain contrast");
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-empty-${width}-${colorScheme}.png`,
      });
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), { ...populated, revision: 0 });
      assert.equal(await overview.getByText("No agents yet.", { exact: false }).count(), 0);
      assert.equal(await overview.getByRole("region", { name: "Team pulse" }).count(), 1);
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-populated-${width}-${colorScheme}.png`,
      });
      const overviewTabs = overview.getByRole("tablist", { name: "Navigation sections" });
      assert.deepEqual(await overviewTabs.getByRole("tab").allTextContents(), ["Office", "Settings", "Profile"]);
      assert.equal(await overview.locator(".overview-list").first().evaluate(element => getComputedStyle(element).paddingTop), "12px");
      assert.deepEqual(await overviewTabs.evaluate(element => {
        const style = getComputedStyle(element);
        return [style.marginBottom, style.paddingBottom, style.borderBottomWidth];
      }), ["0px", "0px", "1px"]);
      const overviewTabBounds = await overviewTabs.boundingBox();
      const officeCardBounds = await overview.locator(".overview-office").boundingBox();
      assert.ok(overviewTabBounds && officeCardBounds &&
        Math.abs(officeCardBounds.y - overviewTabBounds.y - overviewTabBounds.height - 12) <= 1);
      await overviewTabs.getByRole("tab", { name: "Office" }).focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await overviewTabs.getByRole("tab", { name: "Settings" }).getAttribute("aria-selected"), "true");
      assert.ok(await scrollArea.evaluate(element => element.scrollHeight > element.clientHeight));
      const concurrency = overview.getByRole("combobox", { name: "Team tasks running at once" });
      await concurrency.scrollIntoViewIfNeeded();
      await concurrency.focus();
      await page.keyboard.press("Enter");
      assert.equal(await concurrency.getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await concurrency.getAttribute("aria-expanded"), "false");
      const modelDisclosure = overview.getByRole("button", { name: "Add a model profile" });
      await modelDisclosure.scrollIntoViewIfNeeded();
      await modelDisclosure.focus();
      assert.equal(await modelDisclosure.evaluate(element => element.matches(":focus-visible")), true);
      await page.keyboard.press("Enter");
      assert.equal(await modelDisclosure.getAttribute("aria-expanded"), "true");
      assert.equal(await overview.getByRole("button", { name: "Save profile" }).isDisabled(), true);
      assert.ok(await modelDisclosure.evaluate(element => element.getBoundingClientRect().height >= 40));
      const profileId = overview.getByLabel("Profile ID", { exact: true });
      await profileId.fill("synthetic-draft");
      const settingsScrollTop = await scrollArea.evaluate(element => element.scrollTop);
      await overviewTabs.getByRole("tab", { name: "Profile" }).click();
      assert.equal(await scrollArea.evaluate(element => element.scrollTop), 0);
      assert.equal(await overview.getByRole("region", { name: "Profile and account" }).count(), 1);
      assert.equal(await overview.getByText("Connected accounts", { exact: true }).count(), 1);
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-profile-${width}-${colorScheme}.png`,
      });
      await overviewTabs.getByRole("tab", { name: "Settings" }).click();
      assert.equal(await profileId.inputValue(), "synthetic-draft");
      assert.ok(Math.abs(await scrollArea.evaluate(element => element.scrollTop) - settingsScrollTop) <= 1);
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-model-${width}-${colorScheme}.png`,
      });
      await overview.getByText("Global project access", { exact: true }).scrollIntoViewIfNeeded();
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-projects-${width}-${colorScheme}.png`,
      });
      await scrollArea.evaluate(element => { element.scrollTop = element.scrollHeight; });
      assert.ok(await scrollArea.evaluate(element => element.scrollTop > 0));
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/overview-bottom-${width}-${colorScheme}.png`,
      });
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      await page.locator("#workspace-navigation").getByRole("button", { name: "Close navigation" }).click();
      await openManageAgents(page);
      await page.waitForFunction(() => {
        const title = document.querySelector(".activity-title-row h2");
        return !!title && title.getBoundingClientRect().right <= innerWidth;
      });
      assert.equal(await page.getByRole("tab", { name: "Meetings" }).count(), 0);
      const roster = page.getByRole("region", { name: "Agents and conversations" });
      const titleStyle = await page.locator(".activity-title-row h2").evaluate(element => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return { font: style.fontFamily, transform: style.textTransform, spacing: style.letterSpacing,
          size: style.fontSize, left: rect.left, right: rect.right, width: innerWidth };
      });
      assert.equal(titleStyle.font.includes("Martian Mono") && titleStyle.transform === "uppercase" &&
        Math.abs(parseFloat(titleStyle.spacing) - parseFloat(titleStyle.size) * .05) < .02 &&
        titleStyle.left >= 0 && titleStyle.right <= titleStyle.width, true, JSON.stringify(titleStyle));
      const tabs = page.getByRole("tablist", { name: "Agent views" });
      const organizationTab = tabs.getByRole("tab", { name: "Organization" });
      const peopleTab = tabs.getByRole("tab", { name: "People" });
      assert.deepEqual(await tabs.getByRole("tab").allTextContents(), ["People", "Org"]);
      const compact = await tabs.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return [...element.querySelectorAll('[role="tab"]')].reduce((total, tab) => total + tab.getBoundingClientRect().width, 0) < rect.width;
      });
      assert.equal(compact, true, "Tab labels stay compact rather than filling the panel");
      assert.equal(await peopleTab.getAttribute("aria-selected"), "true");
      for (const tab of [organizationTab, peopleTab]) {
        assert.ok(await tab.evaluate(element => {
          const rect = element.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth;
        }));
        if (reducedMotion) assert.equal(await tab.evaluate(element => getComputedStyle(element).transitionDuration), "0s");
      }
      if (width === 900 && colorScheme === "dark") {
        await organizationTab.hover();
        const hover = tabs.locator(".panel-tabber-hover");
        const orgHover = await hover.evaluate(element => getComputedStyle(element).transform);
        await peopleTab.hover();
        await page.waitForTimeout(220);
        assert.notEqual(orgHover, await hover.evaluate(element => getComputedStyle(element).transform));
        assert.equal(await peopleTab.getAttribute("aria-selected"), "true");
      }
      await peopleTab.focus();
      await page.keyboard.press("ArrowRight");
      const space = page.getByRole("region", { name: "Organization editor" });
      await space.getByText("No active agents. Return to People to add or restore an agent.").waitFor();
      assert.equal(await page.locator(".world-panel").getAttribute("aria-hidden"), "true");
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await space.getByText(/Office updates are disconnected/).waitFor();
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      assert.equal(await space.getByText(/Office updates are disconnected/).count(), 0);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      const graph = space.getByLabel("Delegation canvas", { exact: true });
      await graph.locator('[data-org-link="agent:blair"]').waitFor({ state: "attached" });
      assert.ok((await graph.locator('[data-org-link="agent:blair"]').getAttribute("d"))?.includes(" C "));
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      assert.equal(await graph.locator('[data-org-link="agent:blair"]').count(), 0);
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await space.getByText(/Office updates are disconnected/).waitFor();
      assert.equal(await page.getByRole("button", { name: "Save organization changes" }).isDisabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      assert.equal(await page.getByRole("button", { name: "Save organization changes" }).isEnabled(), true);
      assert.equal(await graph.locator('[data-org-link="agent:blair"]').count(), 0, "disconnected drafts survive reconnection");
      await page.getByRole("button", { name: "Cancel organization changes" }).click();
      assert.equal(await page.locator(".world-panel").getAttribute("aria-hidden"), "false");
      assert.equal(await page.getByRole("tab", { name: "People" }).getAttribute("aria-selected"), "true");
      await roster.getByRole("searchbox", { name: "Find an agent" }).waitFor();
      assert.equal(await roster.getByText("Recent conversations", { exact: true }).count(), 0);
      assert.equal(await roster.getByRole("button", { name: /Open Avery.*conversation/ }).count(), 1);
      const crowded: Room = { ...populated, revision: 40, agents: [
        ...populated.agents,
        ...Array.from({ length: 18 }, (_, index) => ({ ...populated.agents[0], id: `archived-${index}`,
          personaId: `archived-${index}`, sessionId: `archived-session-${index}`, name: `Archived ${index}`,
          deskIndex: undefined, lastDeskIndex: 0, archived: true })),
      ] };
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
      const rosterScroll = page.locator("#system-panel .activity-scroll");
      await roster.getByRole("button", { name: /Open Archived 17 archived conversation/ }).waitFor();
      assert.ok(await rosterScroll.evaluate(element => element.scrollHeight > element.clientHeight),
        `roster must scroll: ${JSON.stringify(await rosterScroll.evaluate(element => {
          const result = []; let node: HTMLElement | null = element as HTMLElement;
          while (node && result.length < 7) { const css = getComputedStyle(node); result.push({
            className: node.className, height: node.clientHeight, scroll: node.scrollHeight,
            display: css.display, minHeight: css.minHeight, flex: css.flex,
          }); node = node.parentElement; }
          return result;
        }))}`);
      const before = await tabs.boundingBox();
      await rosterScroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
      assert.ok(await rosterScroll.evaluate(element => element.scrollTop > 0));
      const after = await tabs.boundingBox(), viewport = await rosterScroll.boundingBox();
      assert.ok(before && after && viewport && Math.abs(before.y - after.y) < 1 &&
        viewport.y >= after.y + after.height - 1, "the tabber stays outside and above scrolling content");
      if (process.env.HM_OVERVIEW_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_OVERVIEW_SCREENSHOTS}/agents-scrolled-${width}-${colorScheme}.png`,
      });
      assert.deepEqual(mutations, []);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});

test("CEO provisioning settings disclose bounded opt-in and persist the choice accessibly", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"', "import.meta.glob": "__syntheticGlob" },
    banner: { js: "const __syntheticGlob = () => ({});" } });
  const now = Date.now();
  const initial: Room = { revision: 4, workspace: "/synthetic", connected: true, error: null,
    companyExperience: "legacy", ceoAgentId: "ceo", companyProvisioningEnabled: false,
    agents: [{ id: "ceo", personaId: "ceo", sessionId: "ceo-session", name: "Avery", deskIndex: 0,
      archived: false, workspace: "/synthetic", workspaceKind: "scratch", phase: "idle", activity: "Available",
      sessionConnection: "ready", createdAt: now, updatedAt: now, messages: [] }],
    personas: [{ id: "ceo", name: "Avery", artId: 0, createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] }],
    assignments: [], progression: [], projects: [], worktrees: [], meetings: [] };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark",
      reducedMotion: "reduce", hasTouch: true });
    const errors: string[] = [];
    let saved = initial;
    const choices: boolean[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript({ content: `
      if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
      window.EventSource = class { static CLOSED = 2; readyState = 1; onmessage = null; listeners = {};
        constructor() { window.syntheticFeed = this; }
        addEventListener(name, callback) { this.listeners[name] = callback; } close() {} };
    ` });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "provisioning.test") return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
        body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
      if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/state") return new Promise<void>(() => {});
      if (url.pathname === "/api/connections") return route.fulfill({ json: [] });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
      if (url.pathname === "/api/company-provisioning") {
        const body = route.request().postDataJSON() as { enabled: boolean };
        choices.push(body.enabled);
        saved = { ...saved, revision: saved.revision + 1, companyProvisioningEnabled: body.enabled };
        return route.fulfill({ json: saved });
      }
      if (url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/brand/")) {
        return route.fulfill({ path: `public${url.pathname}` });
      }
      return route.fulfill({ status: 404, body: url.pathname });
    });
    await page.goto("http://provisioning.test/", { waitUntil: "domcontentloaded" });
    const css = existsSync("dist/assets")
      ? readdirSync("dist/assets").filter(path => path.startsWith("index-") && path.endsWith(".css"))
        .map(path => readFileSync(`dist/assets/${path}`, "utf8"))
      : ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
        "agent-inc-live/overview.css", "agent-inc-live/controls.css", "agent-inc-live/design-system.css"];
    await page.addStyleTag({ content: css.join("\n") });
    await page.waitForFunction(() => !!window.syntheticFeed);
    await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), initial);
    saved = { ...initial, revision: initial.revision + 1, companyExperience: "ceo" };
    await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), saved);
    await page.getByRole("button", { name: "Open navigation" }).click();
    const settings = page.getByRole("tablist", { name: "Navigation sections" }).getByRole("tab", { name: "Settings" });
    await settings.click();
    const provisioning = page.getByRole("combobox", { name: "Automatic worker provisioning" });
    await provisioning.scrollIntoViewIfNeeded();
    assert.equal(await provisioning.isDisabled(), false);
    assert.match(await provisioning.innerText(), /Off · existing roster only/);
    const response = page.waitForResponse(result => result.url().endsWith("/api/company-provisioning"));
    await provisioning.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const savedResponse = await response;
    assert.equal(savedResponse.status(), 200);
    assert.equal((await savedResponse.json() as Room).companyProvisioningEnabled, true);
    assert.deepEqual(choices, [true]);
    assert.match(await provisioning.innerText(), /On · bounded and no access inheritance/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
