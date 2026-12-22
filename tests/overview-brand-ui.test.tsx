import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();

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
    for (const width of [320, 1280]) {
      for (const theme of ["light", "dark"]) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce" });
        const page = await context.newPage();
        const errors: string[] = [];
        const writes: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.addInitScript(`localStorage.setItem("agentcorp-harness-theme", "${theme}");
          window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
        await page.route("http://office.test/**", async route => {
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
          const open = page.getByRole("button", { name: "Open workspace navigation" });
          await page.keyboard.press("Tab");
          await open.focus();
          await page.keyboard.press("Enter");
          const panel = page.locator("#workspace-navigation");
          const summary = panel.locator(".overview-office");
          await summary.waitFor();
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
          const close = panel.getByRole("button", { name: "Close Overview" });
          await close.focus();
          assert.ok(await close.evaluate(element => {
            const style = getComputedStyle(element);
            return style.outlineStyle !== "none" && style.outlineWidth !== "0px" || style.boxShadow !== "none";
          }), "Keyboard focus is visible");
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-summary.png`) });
          }
          const error = panel.locator(".overview-connection");
          await error.scrollIntoViewIfNeeded();
          assert.match(await error.innerText(), /Synthetic connection error/);
          assert.ok(await error.evaluate(element => element.scrollWidth <= element.clientWidth), "Error content fits");
          if (process.env.OFFICE_SCREENSHOT_DIR) {
            await page.screenshot({ path: join(process.env.OFFICE_SCREENSHOT_DIR, `overview-${theme}-${width}-error.png`) });
          }
          const disabled = panel.getByRole("button", { name: "Connect Claude Code" });
          assert.equal(await disabled.isDisabled(), true);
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
          await close.click();
          assert.equal(await page.getByRole("button", { name: "Open workspace navigation" }).getAttribute("aria-expanded"), "false");
          await page.getByRole("button", { name: /Manage agents/ }).click();
          const otherPanel = page.locator("#system-panel");
          await otherPanel.waitFor({ state: "visible" });
          assert.equal(await otherPanel.evaluate(element => {
            const probe = document.createElement("div");
            probe.style.backgroundColor = "var(--popover)";
            element.appendChild(probe);
            const same = getComputedStyle(element).backgroundColor === getComputedStyle(probe).backgroundColor;
            probe.remove();
            return same;
          }), true, "Unselected drawer retains its popover surface");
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
