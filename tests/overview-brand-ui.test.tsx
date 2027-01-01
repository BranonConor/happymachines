import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Locator, type Page } from "playwright-core";
import { build } from "vite";
import { openManageAgents, openNavigation } from "./open-team.js";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

const readDrawerMotion = (locator: Locator) => locator.evaluate(element => {
  const style = getComputedStyle(element);
  const properties = style.transitionProperty.split(",");
  const durationValues = style.transitionDuration.split(",");
  const delayValues = style.transitionDelay.split(",");
  const durationsMs: number[] = [];
  const delaysMs: number[] = [];
  for (let index = 0; index < properties.length; index++) {
    const duration = durationValues[index % durationValues.length]!.trim();
    const delay = delayValues[index % delayValues.length]!.trim();
    const durationAmount = Number.parseFloat(duration);
    const delayAmount = Number.parseFloat(delay);
    durationsMs.push(duration.endsWith("ms") ? durationAmount : durationAmount * 1000);
    delaysMs.push(delay.endsWith("ms") ? delayAmount : delayAmount * 1000);
  }
  return { property: style.transitionProperty, durationsMs, delaysMs };
});

const readFocusState = (target: Locator) => target.evaluate(element => {
  const rect = element.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const style = getComputedStyle(element);
  return {
    focused: document.activeElement === element,
    visibleFocus: style.outlineStyle !== "none" && style.outlineWidth !== "0px" || style.boxShadow !== "none",
    inBounds: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
    uncovered: hit === element || element.contains(hit),
  };
});

const assertVisibleFocus = async (page: Page, target: Locator, expectedText: string, label: string) => {
  await target.waitFor();
  await page.waitForFunction(text => document.activeElement?.textContent === text, expectedText);
  const state = await readFocusState(target);
  assert.ok(state.focused && state.visibleFocus && state.inBounds && state.uncovered,
    `${label}: ${JSON.stringify(state)}`);
};

test("Overview anchor uses production theme CSS and preserves accessible states", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-overview-brand-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    const fixture = {
      revision: 1, workspace: "/synthetic/fixture", connected: false, error: "Synthetic connection error",
      agents: [], personas: [], assignments: [], progression: [], projects: [], meetings: [], worktrees: [],
    };
    for (const width of [320, 540, 720, 1280]) {
      for (const theme of ["light", "dark"]) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
        const page = await context.newPage();
        const errors: string[] = [];
        const writes: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.addInitScript(`localStorage.setItem("agentcorp-harness-theme", "${theme}");
          window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
        if (width === 320 && theme === "light") {
          await page.addInitScript(`(() => {
            const getContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (...args) {
              if (args[0] === "webgl" || args[0] === "webgl2") return null;
              return getContext.apply(this, args);
            };
          })();`);
        }
        await context.route("http://office.test/**", async route => {
          const path = new URL(route.request().url()).pathname;
          if (route.request().method() !== "GET") {
            writes.push(path);
            return route.fulfill({ status: 403, json: { error: "Synthetic fixture is read-only" } });
          }
          if (path === "/api/state") return route.fulfill({ json: fixture });
          if (path === "/api/connections") return route.fulfill({ json: [] });
          if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
          if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Synthetic fixture" } });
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
          const open = page.getByRole("button", { name: "Open navigation" });
          assert.ok(await open.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return rect.left >= 0 && rect.right <= innerWidth && (hit === element || element.contains(hit));
          }), "Overview entry point is visible and reachable");
          assert.equal(await page.locator(".identity").evaluate(element => getComputedStyle(element).backgroundColor),
            theme === "light" ? "rgb(255, 255, 255)" : "rgb(37, 40, 42)");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "HUD fits viewport");
          assert.equal(await page.locator(".navigation-toggle-label").count(), 0);
          for (const control of await page.locator(".identity button, .top-stats button").all()) {
            assert.ok(await control.evaluate(element => {
              const rect = element.getBoundingClientRect();
              const parent = element.closest(".identity, .top-stats")!.getBoundingClientRect();
              const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight &&
                rect.left >= parent.left && rect.right <= parent.right &&
                (hit === element || element.contains(hit));
            }), `HUD control is in bounds and uncovered: ${await control.getAttribute("aria-label")}`);
          }
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `hud-${theme}-${width}.png`) });
          }
          await page.keyboard.press("Tab");
          await open.focus();
          await page.keyboard.press("Enter");
          const panel = page.locator("#workspace-navigation");
          const summary = panel.locator(".overview-office");
          await summary.waitFor();
          const reducedOverviewMotion = await readDrawerMotion(panel);
          assert.ok(reducedOverviewMotion.durationsMs.every(duration => duration <= 1),
            "All Overview drawer transition durations respect reduced motion");
          assert.ok(reducedOverviewMotion.delaysMs.every(delay => Math.abs(delay) <= 1),
            "All Overview drawer transition delays respect reduced motion");
          assert.ok(reducedOverviewMotion.property.split(",").map(property => property.trim()).includes("transform"),
            "Overview drawer retains its transform transition property");
          const reducedOverviewAnimations = await panel.evaluate(element =>
            [...element.querySelectorAll(".activity-view, .workspace-navigation-content > *")]
              .map(content => getComputedStyle(content).animationName));
          assert.ok(reducedOverviewAnimations.length > 0);
          assert.ok(reducedOverviewAnimations.every(animation => animation === "none"),
            "Overview content entrance animations are disabled for reduced motion");
          await page.waitForFunction(() => {
            const rect = document.querySelector("#workspace-navigation")?.getBoundingClientRect();
            return rect && rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
          });
          assert.equal(await page.locator("html").getAttribute("data-office-theme"), theme);
          assert.ok(await panel.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
          }), `Drawer bounds at ${width}px in ${theme}`);
          const colors = await summary.evaluate(element => {
            const style = getComputedStyle(element);
            const label = getComputedStyle(element.querySelector(".overview-metrics span")!);
            return { background: style.backgroundColor, foreground: style.color, muted: label.color };
          });
          assert.equal(colors.background, theme === "light" ? "rgb(240, 243, 241)" : "rgb(48, 57, 54)");
          assert.equal(colors.foreground, theme === "light" ? "rgb(37, 40, 42)" : "rgb(242, 244, 246)");
          assert.equal(await panel.evaluate(element => getComputedStyle(element).backgroundColor),
            theme === "light" ? "rgb(255, 255, 255)" : "rgb(37, 40, 42)");
          const contrast = (a: string, b: string) => {
            const luminance = (value: string) => {
              const channels = value.match(/\d+(?:\.\d+)?/g)!.slice(0, 3).map(Number)
                .map(channel => channel / 255)
                .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
              return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
            };
            const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
            return (values[0] + 0.05) / (values[1] + 0.05);
          };
          assert.ok(contrast(colors.foreground, colors.background) >= 4.5, "Summary text contrast");
          assert.ok(contrast(colors.muted, colors.background) >= 4.5, "Summary label contrast");
          assert.ok(await summary.evaluate(element => element.scrollWidth <= element.clientWidth), "Summary fits without horizontal overflow");
          const close = panel.getByRole("button", { name: "Close navigation" });
          await close.focus();
          assert.ok(await close.evaluate(element => {
            const style = getComputedStyle(element);
            return style.outlineStyle !== "none" && style.outlineWidth !== "0px" || style.boxShadow !== "none";
          }), "Keyboard focus is visible");
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-summary.png`) });
          }
          await panel.getByRole("tab", { name: "Settings", exact: true }).click();
          const error = panel.locator(".overview-connection");
          await error.scrollIntoViewIfNeeded();
          assert.match(await error.innerText(), /Synthetic connection error/);
          assert.ok(await error.evaluate(element => element.scrollWidth <= element.clientWidth), "Error content fits");
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-error.png`) });
          }
          await panel.getByRole("tab", { name: "Profile", exact: true }).click();
          const disabled = panel.getByRole("button", { name: "Connect Claude Code" });
          assert.equal(await disabled.isDisabled(), true);
          await panel.getByRole("tab", { name: "Settings", exact: true }).click();
          const disclosure = panel.getByRole("button", { name: "Add a model profile" });
          await disclosure.click();
          assert.equal(await disclosure.getAttribute("aria-expanded"), "true");
          assert.equal(await panel.getByRole("button", { name: "Save profile" }).isDisabled(), true);
          assert.ok(await disclosure.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const panelRect = element.closest("#workspace-navigation")!.getBoundingClientRect();
            return rect.left >= panelRect.left && rect.right <= panelRect.right;
          }), "Expanded control fits the drawer");
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-expanded.png`) });
          }
          const slowFrameSession = width === 320 && theme === "light"
            ? await context.newCDPSession(page) : null;
          if (slowFrameSession) await slowFrameSession.send("Emulation.setCPUThrottlingRate", { rate: 4 });
          await panel.getByRole("tab", { name: "Office", exact: true }).click();
          const storeEntry = panel.getByRole("button", { name: "Open Store" });
          await storeEntry.scrollIntoViewIfNeeded();
          await storeEntry.focus();
          await page.keyboard.press("Enter");
          const storeBack = page.getByRole("button", { name: "Back to Overview" });
          await storeBack.waitFor();
          await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Back to Overview");
          const waitForReturnedStoreFocus = async () => {
            await storeEntry.waitFor();
            await page.waitForFunction(() => document.activeElement?.textContent === "Open Store →", null,
              { timeout: slowFrameSession ? 10_000 : 2_000 });
            await page.waitForFunction(() => {
              const element = document.activeElement;
              if (!(element instanceof HTMLElement)) return false;
              const rect = element.getBoundingClientRect();
              const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
              return hit === element || element.contains(hit);
            }, null, { timeout: slowFrameSession ? 10_000 : 2_000 }).catch(async error => {
              const state = await page.evaluate(() => {
                const element = document.activeElement;
                const drawer = document.querySelector<HTMLElement>("#workspace-navigation");
                const content = document.querySelector<HTMLElement>(".workspace-navigation-content");
                const rect = element instanceof HTMLElement ? element.getBoundingClientRect() : null;
                return {
                  rect: rect?.toJSON(),
                  scrollTop: content?.scrollTop,
                  expanded: document.querySelector(".navigation-toggle")?.getAttribute("aria-expanded"),
                  transform: drawer ? getComputedStyle(drawer).transform : null,
                  transitionDuration: drawer ? getComputedStyle(drawer).transitionDuration : null,
                };
              });
              throw new Error(`${width}px ${theme}: Store focus did not return visibly: ${JSON.stringify(state)}; ${error}`);
            });
          };
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `store-${theme}-${width}.png`) });
          }
          await page.keyboard.press("Escape");
          await waitForReturnedStoreFocus();
          const returnedFocus = await storeEntry.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            const style = getComputedStyle(element);
            const visibleFocus = style.outlineStyle !== "none" && style.outlineWidth !== "0px" || style.boxShadow !== "none";
            return { visibleFocus, inBounds: rect.top >= 0 && rect.bottom <= innerHeight,
              uncovered: hit === element || element.contains(hit), focusVisible: element.matches(":focus-visible") };
          });
          assert.ok(returnedFocus.visibleFocus && returnedFocus.inBounds && returnedFocus.uncovered,
            `Returned focus at ${width}px in ${theme}: ${JSON.stringify(returnedFocus)}`);
          if (slowFrameSession) {
            for (let cycle = 0; cycle < 2; cycle++) {
              await storeEntry.focus();
              await page.keyboard.press("Enter");
              await storeBack.waitFor();
              await page.keyboard.press("Escape");
              await waitForReturnedStoreFocus();
            }
            await slowFrameSession.send("Emulation.setCPUThrottlingRate", { rate: 1 });
          }
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-return.png`) });
          }
          await page.keyboard.press("Enter");
          await storeBack.waitFor();
          await storeBack.click();
          await storeEntry.waitFor();
          await page.waitForFunction(() => document.activeElement?.textContent === "Open Store →");
          await page.keyboard.press("Escape");
          await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Open navigation");
          await open.click();
          await summary.waitFor();
          await close.click();
          assert.equal(await page.getByRole("button", { name: "Open navigation" }).getAttribute("aria-expanded"), "false");
          if (width === 320 && theme === "light") {
            await page.getByText("3D office unavailable").waitFor();
          }
          const manageButton = page.locator(".system-toggle");
          await openNavigation(page);
          await manageButton.focus();
          await page.keyboard.press("Enter");
          const otherPanel = page.locator("#system-panel");
          await otherPanel.waitFor({ state: "visible" });
          await page.waitForFunction(() => {
            const panel = document.querySelector("#system-panel");
            return !!panel && panel.contains(document.activeElement);
          });
          const reducedManagementMotion = await readDrawerMotion(otherPanel);
          assert.ok(reducedManagementMotion.durationsMs.every(duration => duration <= 1),
            "All management drawer transition durations respect reduced motion");
          assert.ok(reducedManagementMotion.delaysMs.every(delay => Math.abs(delay) <= 1),
            "All management drawer transition delays respect reduced motion");
          assert.ok(reducedManagementMotion.property.split(",").map(property => property.trim()).includes("transform"),
            "Management drawer retains its transform transition property");
          const managementContent = otherPanel.locator(".activity-view").first();
          await managementContent.waitFor();
          assert.equal(await managementContent.evaluate(element => getComputedStyle(element).animationName), "none",
            "Management content entrance animations are disabled for reduced motion");
          assert.equal(await otherPanel.evaluate(element => {
            const probe = document.createElement("div");
            probe.style.backgroundColor = "var(--popover)";
            element.appendChild(probe);
            const same = getComputedStyle(element).backgroundColor === getComputedStyle(probe).backgroundColor;
            probe.remove();
            return same;
          }), true, "Unselected drawer retains its popover surface");
          await page.keyboard.press("Escape");
          await otherPanel.waitFor({ state: "hidden" });
          await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Open navigation"));
          if ((width === 320 || width === 1280) && theme === "light") {
            const standardPage = await context.newPage();
            await standardPage.emulateMedia({ reducedMotion: "no-preference" });
            await standardPage.addInitScript(`localStorage.setItem("agentcorp-harness-theme", "${theme}");
              window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
            standardPage.on("pageerror", error => errors.push(error.message));
            await standardPage.goto("http://office.test/", { waitUntil: "domcontentloaded" });
            await standardPage.getByRole("button", { name: "Open navigation" }).click();
            const standardOverview = standardPage.locator("#workspace-navigation");
            await standardOverview.waitFor({ state: "visible" });
            const standardOverviewMotion = await readDrawerMotion(standardOverview);
            assert.ok(standardOverviewMotion.durationsMs.every(duration => duration === 240),
              "Overview drawer keeps all normal transition durations");
            assert.ok(standardOverviewMotion.delaysMs.every(delay => Math.abs(delay) <= 1),
              "Overview drawer preserves its normal transition delays");
            assert.equal(standardOverviewMotion.property, reducedOverviewMotion.property,
              "Overview drawer preserves transition properties between motion preferences");
            const standardStoreEntry = standardOverview.getByRole("button", { name: "Open Store" });
            await standardStoreEntry.scrollIntoViewIfNeeded();
            await standardStoreEntry.focus();
            await standardPage.keyboard.press("Enter");
            const standardStoreBack = standardPage.getByRole("button", { name: "Back to Overview" });
            await standardStoreBack.waitFor();
            await standardPage.keyboard.press("Escape");
            await assertVisibleFocus(standardPage, standardStoreEntry, "Open Store →",
              `${width}px normal-motion Store Escape return`);
            await standardStoreEntry.focus();
            await standardPage.keyboard.press("Enter");
            await standardStoreBack.waitFor();
            await standardStoreBack.click();
            await assertVisibleFocus(standardPage, standardStoreEntry, "Open Store →",
              `${width}px normal-motion Store back-button return`);
            await standardOverview.getByRole("button", { name: "Close navigation" }).click();
            await standardPage.getByRole("button", { name: "Open navigation" }).waitFor();
            await openManageAgents(standardPage);
            const standardManagement = standardPage.locator("#system-panel");
            await standardManagement.waitFor({ state: "visible" });
            const standardManagementMotion = await readDrawerMotion(standardManagement);
            assert.ok(standardManagementMotion.durationsMs.every(duration => duration === 240),
              "Management drawer keeps all normal transition durations");
            assert.ok(standardManagementMotion.delaysMs.every(delay => Math.abs(delay) <= 1),
              "Management drawer preserves its normal transition delays");
            assert.equal(standardManagementMotion.property, reducedManagementMotion.property,
              "Management drawer preserves transition properties between motion preferences");
          }
          assert.deepEqual(writes, []);
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
