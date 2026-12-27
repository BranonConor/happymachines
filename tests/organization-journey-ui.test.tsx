import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Room } from "../server/types.js";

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
          if (!process.env.HM_OVERVIEW_BENCHMARK_IDLE) await page.getByRole("button", { name: "Close Overview" }).first().click();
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
      assert.equal(await page.getByRole("button", { name: /Office time settings .* Following local time/ }).count(), 1);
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
      assert.equal(await timeSettings.getByText("Following local time").count(), 1);
      const slider = timeSettings.getByRole("slider", { name: "Time of day" });
      await slider.focus();
      const beforeTime = Number(await slider.getAttribute("aria-valuenow"));
      await page.keyboard.press(beforeTime >= 1410 ? "ArrowLeft" : "ArrowRight");
      assert.notEqual(Number(await slider.getAttribute("aria-valuenow")), beforeTime);
      assert.match(await slider.getAttribute("aria-valuetext") ?? "", /^\d\d:\d\d$/);
      assert.equal(await timeSettings.getByText("Lighting locked").count(), 1);
      assert.match(await clock.getAttribute("data-locked") ?? "", /true/);
      const effects = timeSettings.getByRole("switch", { name: "Commute effects" });
      const wasChecked = await effects.getAttribute("aria-checked");
      await effects.click();
      assert.notEqual(await effects.getAttribute("aria-checked"), wasChecked);
      await timeSettings.getByRole("button", { name: "Return to local time" }).click();
      assert.equal(await timeSettings.getByText("Following local time").count(), 1);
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
        await timeSettings.getByText("Lighting locked").waitFor();
        await timeSettings.getByRole("button", { name: "Return to local time" }).tap();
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
      const hudButtons = [page.locator(".navigation-toggle"), page.locator(".add-agent-button"),
        page.locator(".system-toggle"), page.locator(".theme-toggle")];
      assert.equal(await hudButtons[0].locator("svg.lucide-settings-2").count(), 1);
      assert.equal(await hudButtons[0].getAttribute("title"), "Open Overview");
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
      assert.equal(rest[3].width, "32px");
      assert.equal(rest[3].height, "32px");
      assert.equal(await hudButtons[3].evaluate(element => {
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
      const disabled = await page.evaluate(() => [".navigation-toggle", ".add-agent-button"].map(selector => {
        const element = document.querySelector<HTMLButtonElement>(selector)!;
        element.disabled = true;
        const style = getComputedStyle(element);
        const result = { opacity: style.opacity, pointerEvents: style.pointerEvents };
        element.disabled = false;
        return result;
      }));
      assert.deepEqual(disabled[1], disabled[0], "Disabled styling matches the shared control");
      assert.equal(disabled[1].pointerEvents, "none");
      const themeButton = hudButtons[3];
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
      await page.getByRole("button", { name: "Open Overview" }).focus();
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
      const overviewTabs = overview.getByRole("tablist", { name: "Overview sections" });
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
      await page.locator("#workspace-navigation").getByRole("button", { name: "Close Overview" }).click();
      await page.getByRole("button", { name: /Manage agents/ }).click();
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
      const tabs = roster.getByRole("tablist", { name: "Agent views" });
      const organizationTab = tabs.getByRole("tab", { name: "Organization" });
      const peopleTab = tabs.getByRole("tab", { name: "People" });
      assert.deepEqual(await tabs.getByRole("tab").allTextContents(), ["People", "Org"]);
      const compact = await tabs.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return [...element.querySelectorAll('[role="tab"]')].reduce((total, tab) => total + tab.getBoundingClientRect().width, 0) < rect.width;
      });
      assert.equal(compact, true, "Tab labels stay compact rather than filling the panel");
      assert.equal(await peopleTab.getAttribute("aria-selected"), "true");
      await organizationTab.click();
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await roster.getByText(/showing the last received office data/i).waitFor();
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), empty);
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-empty-${width}-${colorScheme}.png`,
      });
      assert.equal(await organizationTab.getAttribute("aria-selected"), "true");
      await peopleTab.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(await organizationTab.evaluate(element => element.matches(":focus-visible")), true);
      assert.equal(await organizationTab.evaluate(element => getComputedStyle(element).outlineStyle), "solid");
      for (const tab of [organizationTab, peopleTab]) {
        assert.ok(await tab.evaluate(element => {
          const rect = element.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth;
        }));
        assert.equal(await tab.evaluate(element => getComputedStyle(element).transitionDuration), "0s");
      }
      if (width === 900 && colorScheme === "light") {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await organizationTab.hover();
        assert.notEqual(await organizationTab.evaluate(element => getComputedStyle(element).transitionDuration), "0s");
        const hover = tabs.locator(".panel-tabber-hover");
        const orgHover = await hover.evaluate(element => getComputedStyle(element).transform);
        await peopleTab.hover();
        await page.waitForTimeout(220);
        const peopleHover = await hover.evaluate(element => getComputedStyle(element).transform);
        assert.notEqual(orgHover, peopleHover, "Hover underline follows the hovered tab");
        assert.equal(await organizationTab.getAttribute("aria-selected"), "true");
        assert.equal(await organizationTab.evaluate(element => getComputedStyle(element, "::after").opacity), "1");
        await page.emulateMedia({ reducedMotion: "reduce" });
        await organizationTab.focus();
      }
      await page.keyboard.press("ArrowLeft");
      assert.equal(await peopleTab.getAttribute("aria-selected"), "true");
      assert.equal(await peopleTab.evaluate(element => element === document.activeElement), true);
      assert.equal(await peopleTab.getAttribute("aria-controls"), await roster.getByRole("tabpanel").getAttribute("id"));
      await roster.getByText("Your office is ready for its first agent.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/people-empty-${width}-${colorScheme}.png`,
      });
      await page.keyboard.press("ArrowRight");
      assert.equal(await organizationTab.getAttribute("aria-selected"), "true");
      assert.equal(await organizationTab.getAttribute("aria-controls"), await roster.getByRole("tabpanel").getAttribute("id"));
      const crowded: Room = { ...populated, revision: 2, agents: Array.from({ length: 16 }, (_, index) => ({
        ...populated.agents[index % 2], id: `crowded-${index}`, personaId: `crowded-${index}`,
        sessionId: `crowded-session-${index}`, name: `Coworker ${index}`, deskIndex: index,
      })), personas: Array.from({ length: 16 }, (_, index) => ({
        ...populated.personas![index % 2], id: `crowded-${index}`, name: `Coworker ${index}`, teamMemberIds: undefined,
      })) };
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
      await roster.getByRole("region", { name: "Organization chart" }).waitFor();
      assert.equal(await roster.locator(".org-roster-content").evaluate(element => getComputedStyle(element).paddingTop), "12px");
      const rosterScroll = page.locator("#system-panel .activity-scroll");
      const canvasViewport = roster.getByRole("region", { name: "Pan delegation canvas" });
      for (let attempt = 0; attempt < 2; attempt++) {
        await peopleTab.click();
        await organizationTab.click();
        await page.waitForTimeout(100);
        assert.ok(await canvasViewport.evaluate(element => element.scrollHeight > element.clientHeight + 100));
        assert.ok(await rosterScroll.evaluate(element => element.scrollTop <= 1), "Org opens at the top");
        assert.equal(await canvasViewport.evaluate(element => element.scrollTop), 0);
        const top = await tabs.boundingBox();
        await canvasViewport.evaluate(element => { element.scrollTop = element.scrollHeight; });
        await page.waitForTimeout(100);
        const bottom = await tabs.boundingBox();
        assert.ok(top && bottom && Math.abs(top.y - bottom.y) <= 6, `Agent tabs stay at the top while scrolling: ${JSON.stringify({ top, bottom })}`);
      }
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      await roster.getByRole("region", { name: "Organization chart" }).waitFor();
      await roster.getByText("Office-wide", { exact: true }).waitFor();
      const tabBounds = await tabs.boundingBox();
      const canvasBounds = await roster.locator(".org-graph").boundingBox();
      assert.ok(tabBounds && canvasBounds && Math.abs(canvasBounds.y - tabBounds.y - tabBounds.height - 12) <= 1);
      assert.equal(await roster.getByText("How work moves", { exact: true }).count(), 0);
      assert.equal(await roster.locator(".org-canvas-caption").count(), 0);
      assert.ok((await roster.locator('[data-org-link="agent:blair"]').getAttribute("d"))?.includes(" C "));
      await canvasViewport.evaluate(element => { element.scrollTop = 0; });
      await roster.evaluate(element => { element.closest(".activity-scroll")!.scrollTop = 0; });
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-populated-${width}-${colorScheme}.png`,
      });
      const graph = roster.getByLabel("Delegation canvas", { exact: true });
      assert.equal(await graph.getByRole("button", { name: "Connect from Avery" }).evaluate(element => {
        const rect = element.getBoundingClientRect();
        return rect.width >= 44 && rect.height >= 44;
      }), true);
      await graph.getByRole("button", { name: "Connect from Avery" }).focus();
      await page.keyboard.press("Enter");
      await graph.getByRole("button", { name: "Remove connection to Blair" }).focus();
      await page.keyboard.press("Enter");
      const graphTeam = page.getByRole("region", { name: "Delegation team" });
      assert.equal(await graphTeam.getByRole("checkbox").first().isChecked(), false);
      assert.equal(await graphTeam.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await graphTeam.getByRole("button", { name: "Discard draft" }).click();
      await graph.getByRole("button", { name: "Close team controls" }).click();
      await graph.getByRole("button", { name: "Connect from Blair" }).click();
      await graph.getByRole("button", { name: "Connect to Avery" }).click();
      await roster.getByText(/Choose selected teammates in Blair's team settings/).waitFor();
      assert.equal(await page.getByRole("region", { name: "Delegation team" }).getByRole("button", { name: "Save team" }).isDisabled(), true);
      await graph.getByRole("button", { name: "Close team controls" }).click();
      const sourcePort = graph.getByRole("button", { name: "Connect from Avery" });
      const targetNode = graph.locator('[data-org-node="blair"]');
      await graph.scrollIntoViewIfNeeded();
      const sourceBox = await sourcePort.boundingBox();
      const targetBox = await targetNode.boundingBox();
      assert.ok(sourceBox && targetBox);
      await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 5 });
      await page.mouse.up();
      assert.equal(await graphTeam.getByRole("checkbox").first().isChecked(), false);
      await graphTeam.getByRole("button", { name: "Discard draft" }).click();
      await graph.getByRole("button", { name: "Close team controls" }).click();
      const grip = graph.getByRole("button", { name: "Move Avery's node" });
      const node = graph.locator('[data-org-node="agent"]');
      const beforeMove = await node.boundingBox();
      await grip.focus();
      await page.keyboard.press("ArrowRight");
      const afterMove = await node.boundingBox();
      assert.ok(beforeMove && afterMove && afterMove.x - beforeMove.x === 16);
      const gripBox = await grip.boundingBox();
      assert.ok(gripBox);
      await page.mouse.move(gripBox.x + 22, gripBox.y + 22);
      await page.mouse.down();
      await page.mouse.move(gripBox.x + 42, gripBox.y + 42, { steps: 5 });
      await page.mouse.up();
      assert.ok(await node.evaluate(element => parseFloat((element as HTMLElement).style.top) >= 44));
      const viewportBox = await canvasViewport.boundingBox();
      assert.ok(viewportBox);
      await page.mouse.move(viewportBox.x + viewportBox.width - 12, viewportBox.y + 220);
      await page.mouse.down();
      await page.mouse.move(viewportBox.x + viewportBox.width - 12, viewportBox.y + 120, { steps: 5 });
      await page.mouse.up();
      assert.ok(await canvasViewport.evaluate(element => element.scrollTop > 0), "Background drag pans without editing");
      await graph.getByRole("button", { name: "Arrange nodes" }).click();
      assert.equal(await canvasViewport.evaluate(element => element.scrollTop), 0);
      assert.equal(await node.evaluate(element => parseFloat((element as HTMLElement).style.top)), 24);
      if (width < 540) {
        await graph.getByRole("button", { name: "Connect from Avery" }).tap();
        await graph.getByRole("button", { name: "Remove connection to Blair" }).tap();
        assert.equal(await graphTeam.getByRole("checkbox").first().isChecked(), false);
        await graphTeam.getByRole("button", { name: "Discard draft" }).tap();
        await graph.getByRole("button", { name: "Close team controls" }).tap();
        const cdp = await page.context().newCDPSession(page);
        const x = viewportBox.x + viewportBox.width - 12;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: viewportBox.y + 220 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: viewportBox.y + 120 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        assert.ok(await canvasViewport.evaluate(element => element.scrollTop > 0), "Touch pans the canvas");
        await graph.getByRole("button", { name: "Arrange nodes" }).tap();
        await cdp.detach();
      }
      await peopleTab.click();
      await roster.getByRole("searchbox", { name: "Find an agent" }).waitFor();
      const peopleTabBounds = await tabs.boundingBox();
      const searchBounds = await roster.locator(".agent-roster-search").boundingBox();
      assert.ok(peopleTabBounds && searchBounds &&
        Math.abs(searchBounds.y - peopleTabBounds.y - peopleTabBounds.height - 12) <= 1);
      assert.equal(await roster.getByText("Recent conversations", { exact: true }).count(), 0);
      assert.equal(await roster.getByRole("button", { name: /Open Avery.*conversation/ }).count(), 1);
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/people-${width}-${colorScheme}.png`,
      });
      await organizationTab.click();
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await roster.getByText(/showing the last received office data/i).waitFor();
      assert.equal(await graph.getByRole("button", { name: "Open Avery's conversation" }).count(), 1);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), populated);
      assert.equal(await roster.getByText(/showing the last received office data/i).count(), 0);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 4, connected: false, error: "Synthetic provider unavailable" });
      assert.equal(await roster.getByText(/showing the last received office data/i).count(), 0,
        "provider availability is not feed availability");
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 5 });
      assert.equal(await roster.evaluate(element => element.scrollWidth <= element.clientWidth), true);
      await roster.getByRole("button", { name: "Edit Avery's team" }).focus();
      await page.keyboard.press("Enter");
      const team = page.getByRole("region", { name: "Delegation team" });
      await team.getByText("Delegation team", { exact: true }).waitFor();
      await team.getByRole("combobox", { name: "Who can receive assignments" }).click();
      await page.getByRole("option", { name: "Entire office" }).click();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await graph.getByRole("button", { name: "Close team controls" }).click();
      await peopleTab.click();
      await organizationTab.click();
      await roster.getByRole("button", { name: "Edit Avery's team" }).click();
      await team.getByText("Draft kept in this session until saved or discarded.").waitFor();
      if (process.env.HM_ORG_SCREENSHOTS) await page.screenshot({
        path: `${process.env.HM_ORG_SCREENSHOTS}/org-editor-${width}-${colorScheme}.png`,
      });
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await page.evaluate(() => window.syntheticFeed.listeners.error());
      await team.getByText(/Team changes can be saved when live office updates reconnect/).waitFor();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isDisabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 5 });
      assert.equal(await team.getByText(/Team changes can be saved when live office updates reconnect/).count(), 0);
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 6, personas: populated.personas!.map(persona =>
          persona.id === "agent" ? { ...persona, teamMemberIds: [] } : persona) });
      await team.getByText(/This team changed elsewhere/).waitFor();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isDisabled(), true);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 7 });
      failNextTeamSave = true;
      await team.getByRole("button", { name: "Save team" }).click();
      await page.getByText("Synthetic save failure").waitFor();
      await team.getByText("Draft kept in this session until saved or discarded.").waitFor();
      assert.equal(await team.getByRole("button", { name: "Save team" }).isEnabled(), true);
      await team.getByRole("button", { name: "Save team" }).click();
      await team.getByRole("button", { name: "Discard draft" }).waitFor({ state: "hidden" });
      await graph.getByRole("button", { name: "Close team controls" }).click();
      await roster.getByRole("button", { name: "Edit Avery's team" }).click();
      await team.getByRole("combobox", { name: "Who can receive assignments" }).click();
      await page.getByRole("option", { name: "Selected teammates" }).click();
      await graph.getByRole("button", { name: "Close team controls" }).click();
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Connect to Blair" }).click();
      assert.equal(await team.getByRole("checkbox").first().isChecked(), true);
      await team.getByRole("button", { name: "Save team" }).click();
      await team.getByRole("button", { name: "Discard draft" }).waitFor({ state: "hidden" });
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }),
        { ...populated, revision: 10 });
      await graph.locator('[data-org-link="agent:blair"]').waitFor({ state: "attached" });
      await graph.getByRole("button", { name: "Close team controls" }).click();
      savedRoom = { ...populated, revision: 11,
        agents: [...populated.agents, { ...populated.agents[1], id: "former", personaId: "former",
          sessionId: "former-session", name: "Former", archived: true }],
        personas: [...populated.personas!.map(persona => persona.id === "agent"
          ? { ...persona, teamMemberIds: ["blair", "former"] } : persona),
          { ...populated.personas![1], id: "former", name: "Former" }],
      };
      nextTeamRevision = 12;
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), savedRoom);
      await graph.getByRole("button", { name: "Connect from Avery" }).click();
      await graph.getByRole("button", { name: "Remove connection to Blair" }).click();
      await team.getByText("Former teammates stay selected until you remove them here.").waitFor();
      assert.equal(await team.getByRole("checkbox", { name: /Former/ }).isChecked(), true);
      await team.getByRole("button", { name: "Save team" }).click();
      await roster.getByText("Some saved teammates are no longer active. Review them in Teammates.").waitFor();
      assert.deepEqual(mutations, ["/api/persona-delegation-team", "/api/persona-delegation-team", "/api/persona-delegation-team", "/api/persona-delegation-team"]);
      assert.deepEqual(teamRequests, [
        { personaId: "agent", memberIds: null, expectedMembers: ["blair"] },
        { personaId: "agent", memberIds: null, expectedMembers: ["blair"] },
        { personaId: "agent", memberIds: ["blair"], expectedMembers: null },
        { personaId: "agent", memberIds: ["former"], expectedMembers: ["blair", "former"] },
      ]);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), {
        ...savedRoom, revision: 13, agents: [...savedRoom.agents, { ...populated.agents[1], id: "unknown",
          personaId: "unknown", sessionId: "unknown-session", name: "Unknown" }],
      });
      assert.equal(await graph.getByRole("button", { name: "Connect from Unknown" }).isDisabled(), true);
      assert.equal(await graph.getByRole("button", { name: "Edit Unknown's team" }).isDisabled(), true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.addStyleTag({ content: css.map(path => readFileSync(path, "utf8")).join("\n") });
      await page.evaluate(theme => document.documentElement.setAttribute("data-office-theme", theme), colorScheme);
      await page.waitForFunction(() => !!window.syntheticFeed);
      await page.evaluate(snapshot => window.syntheticFeed.onmessage({ data: JSON.stringify(snapshot) }), savedRoom);
      await page.getByRole("button", { name: /Manage agents/ }).click();
      await page.getByRole("tab", { name: "Organization" }).click();
      await graph.getByRole("button", { name: "Edit Avery's team" }).click();
      await team.getByText("Former teammates stay selected until you remove them here.").waitFor();
      assert.equal(await team.getByRole("checkbox", { name: /Former/ }).isChecked(), true);
      assert.equal(await team.getByRole("checkbox", { name: /Blair/ }).isChecked(), false);
      assert.equal(await team.getByRole("button", { name: "Save team" }).isDisabled(), true);
      await page.getByRole("button", { name: "Close Manage" }).click();
      await page.getByRole("button", { name: /Manage agents/ }).click();
      assert.equal(await page.getByRole("tab", { name: "People" }).getAttribute("aria-selected"), "true");
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
