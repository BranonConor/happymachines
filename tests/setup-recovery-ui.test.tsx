import { launchTestBrowser, isTestBrowserAvailable } from "./test-browser.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";

const authError = "GitHub Copilot CLI is not signed in for the HappyMachines server environment. " +
  "Sign in there, then retry setup. If you changed the server environment, restart HappyMachines first. Not authenticated";

test("Copilot setup and restored connection recovery fit mobile viewports without hiding errors", {
  skip: !isTestBrowserAvailable && "A local Chromium installation is required",
  timeout: 240_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-setup-ui-"));
  const browser = await launchTestBrowser();
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const viewport of [{ width: 393, height: 852 }, { width: 320, height: 568 }, { width: 1280, height: 900 }]) {
      for (const mode of ["paused", "failed", "startup"] as const) {
        const startup = mode === "startup";
        const now = Date.now();
        const agent = {
          id: "agent-1", personaId: "persona-1", assignmentId: "assignment-1", sessionId: "session-1",
          name: "Avery", deskIndex: 0, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
          createdAt: now, updatedAt: now, phase: "error", activity: authError, messages: [],
          sessionConnection: mode === "paused" ? "paused" : "failed", sessionStartup: startup ? "failed" : undefined,
        };
        const fixture = {
          revision: 1, workspace: "/tmp/fixture", connected: false, error: null, agents: [agent], ceoAgentId: agent.id,
          personas: [{ id: "persona-1", name: "Avery", artId: 2, createdAt: now, updatedAt: now,
            setupCompleted: true, profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" },
            memories: [] }],
          assignments: [{ id: "assignment-1", personaId: "persona-1", sessionId: "session-1",
            workspace: "/tmp/fixture", startedAt: now, status: "active", messages: [], modelProfileId: "copilot" }],
          defaultModelProfileId: "copilot", modelProfiles: [{ id: "copilot", kind: "copilot", model: "auto" }],
          progression: [], projects: [], meetings: [], worktrees: [],
        };
        const context = await browser.newContext({ viewport });
        const page = await context.newPage();
        const errors: string[] = [];
        const posts: string[] = [];
        let recover = false;
        page.on("pageerror", error => errors.push(error.message));
        await page.addInitScript(`if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
          window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
        await page.route("http://office.test/**", async route => {
          const path = new URL(route.request().url()).pathname;
          if (path === "/api/state") return route.fulfill({ json: fixture });
          if (path === "/api/connections") return route.fulfill({ json: [] });
          if (path === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Fixture" } });
          if (route.request().method() === "POST") {
            posts.push(path);
            assert.equal(path, "/api/retry", "Recovery help must not change provider accounts or assignments");
            if (!recover) return route.fulfill({ status: 422, json: { error: authError } });
            agent.sessionConnection = "ready";
            agent.sessionStartup = undefined;
            agent.phase = "idle";
            agent.activity = "Ready to chat";
            fixture.connected = true;
            fixture.revision++;
            return route.fulfill({ json: fixture });
          }
          if (path.startsWith("/api/")) return route.fulfill({ status: 404, json: { error: "Fixture route unavailable" } });
          const file = join(output, path === "/" ? "index.html" : path);
          if (!resolve(file).startsWith(resolve(output) + "/")) return route.abort();
          const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
            ".svg": "image/svg+xml" } as Record<string, string>)[extname(file)] ?? "application/octet-stream";
          return route.fulfill({ contentType, body: await readFile(file) });
        });
        try {
          await page.goto("http://office.test/", { waitUntil: "domcontentloaded" });
          await page.getByRole("button", { name: /Chat with your CEO, Avery/ }).click();
          if (mode === "paused") {
            assert.equal(await page.getByText("Agent connection paused", { exact: true }).count(), 0);
            assert.equal(await page.getByRole("button", { name: /Hackathon/ }).count(), 0);
            const reconnect = page.getByRole("button", { name: "Reconnect agent", exact: true });
            await reconnect.focus();
            await page.keyboard.press("Enter");
            await page.getByText(/Reconnecting may send queued messages/).waitFor();
            for (const theme of ["light", "dark"]) {
              await page.evaluate(value => document.documentElement.setAttribute("data-office-theme", value), theme);
              await page.waitForFunction(() => {
                const element = document.querySelector<HTMLElement>(".conversation-reconnect");
                if (!element) return false;
                const probe = document.createElement("span");
                probe.style.backgroundColor = "var(--popover)";
                probe.style.color = "var(--popover-foreground)";
                element.append(probe);
                const actual = getComputedStyle(element);
                const expected = getComputedStyle(probe);
                const matches = actual.backgroundColor === expected.backgroundColor && actual.color === expected.color;
                probe.remove();
                return matches;
              });
              const colors = await page.locator(".conversation-reconnect").evaluate(element => ({
                background: getComputedStyle(element).backgroundColor,
                token: getComputedStyle(element).getPropertyValue("--popover").trim(),
                foreground: getComputedStyle(element).color,
              }));
              if (theme === "dark") assert.ok(!/rgb\(255, 255, 255\)/.test(colors.background), JSON.stringify(colors));
              assert.ok(await page.locator(".conversation-reconnect").evaluate(element => {
                const rect = element.getBoundingClientRect();
                return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
              }), `Recovery help fits ${viewport.width}px in ${theme}`);
              if (process.env.OFFICE_SCREENSHOT_DIR) await page.screenshot({
                path: join(process.env.OFFICE_SCREENSHOT_DIR, `paused-${viewport.width}-${theme}.png`),
              });
            }
            assert.deepEqual(posts, [], "opening recovery does not reconnect or release work");
            await page.keyboard.press("Escape");
            await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Reconnect agent");
            assert.equal(await reconnect.evaluate(element => element === document.activeElement), true);
            await reconnect.click();
            recover = true;
            await page.getByRole("button", { name: "Reconnect now", exact: true }).click();
            await reconnect.waitFor({ state: "hidden" });
            assert.deepEqual(posts, ["/api/retry"]);
            assert.deepEqual(errors, []);
            continue;
          }
          const banner = page.locator(".conversation-setup-failure");
          const fitsPanel = () => banner.evaluate(element => {
            const rect = element.getBoundingClientRect();
            const parent = element.parentElement!.getBoundingClientRect();
            return rect.left >= parent.left && rect.right <= parent.right + 1 &&
              rect.top >= 0 && rect.bottom <= innerHeight && element.scrollWidth <= element.clientWidth;
          });
          await banner.waitFor();
          assert.ok(await fitsPanel(), `Collapsed recovery fits its panel at ${viewport.width}x${viewport.height}`);
          await banner.getByRole("button", { name: "Technical details" }).click();
          assert.ok(await fitsPanel(), "Expanded technical details must not overflow the drawer");
          const screenshot = async (stage: string) => {
            if (process.env.OFFICE_SCREENSHOT_DIR) await page.screenshot({
              path: join(process.env.OFFICE_SCREENSHOT_DIR, `copilot-${startup ? "setup" : "restored"}-${viewport.width}-${stage}.png`),
            });
          };
          await screenshot("expanded");
          const retry = page.getByRole("button", { name: startup ? "Retry setup" : "Retry agent connection", exact: true });
          await retry.click();
          const alert = page.locator(".storage-error");
          await alert.waitFor();
          assert.equal(await alert.evaluate(element => getComputedStyle(element).position), "fixed",
            "The error must remain viewport-anchored despite Alert's relative utility");
          assert.ok(await alert.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
          }), `Error fits ${viewport.width}x${viewport.height}`);
          assert.match(await banner.innerText(), /Contact your server administrator/);
          assert.match(await alert.innerText(), /Contact your server administrator/);
          assert.equal(agent.sessionConnection, "failed");
          await screenshot("retry-error");
          const help = page.getByRole("dialog", { name: "Copilot connection" });
          await alert.getByRole("button", { name: "Copilot connection help" }).click();
          await help.waitFor();
          await page.keyboard.press("Escape");
          await help.waitFor({ state: "hidden" });
          await page.getByRole("button", { name: "Dismiss error" }).click();
          await page.getByRole("button", { name: "Copilot connection help" }).click();
          await help.waitFor();
          assert.match(await help.innerText(), /Contact your server administrator/);
          assert.equal(await help.locator("input").count(), 0, "No credential entry in the browser");
          assert.ok(await help.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
          }));
          await screenshot("help");
          await page.keyboard.press("Escape");
          await help.waitFor({ state: "hidden" });
          assert.equal(await page.getByRole("button", { name: "Copilot connection help" }).evaluate(
            element => element === document.activeElement), true);
          recover = true;
          await retry.click();
          await page.locator(".conversation-setup-failure").waitFor({ state: "hidden" });
          assert.equal(await page.getByRole("button", { name: "Copilot connection help" }).count(), 0);
          assert.deepEqual(posts, ["/api/retry", "/api/retry"]);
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
