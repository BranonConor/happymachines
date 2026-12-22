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
const authError = "GitHub Copilot CLI is not signed in for the HappyMachines server environment. " +
  "Sign in there, then retry setup. If you changed the server environment, restart HappyMachines first. Not authenticated";

test("Copilot setup and restored connection recovery fit mobile viewports without hiding errors", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-setup-ui-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true } });
    for (const viewport of [{ width: 393, height: 852 }, { width: 320, height: 568 }, { width: 1280, height: 900 }]) {
      for (const startup of [false, true]) {
        const now = Date.now();
        const agent = {
          id: "agent-1", personaId: "persona-1", assignmentId: "assignment-1", sessionId: "session-1",
          name: "Avery", deskIndex: 0, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
          createdAt: now, updatedAt: now, phase: "error", activity: authError, messages: [],
          sessionConnection: "failed", sessionStartup: startup ? "failed" : undefined,
        };
        const fixture = {
          revision: 1, workspace: "/tmp/fixture", connected: false, error: null, agents: [agent],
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
        await page.addInitScript(`window.EventSource = class { onmessage = null; addEventListener() {} close() {} };`);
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
          await page.getByRole("button", { name: /Manage agents/ }).click();
          await page.getByRole("button", { name: "Open Avery's conversation", exact: true }).click();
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
          assert.match(await banner.innerText(), /Retry checks the connection; it does not sign you in/);
          assert.match(await alert.innerText(), /Retry checks the connection; it does not sign you in/);
          assert.equal(agent.sessionConnection, "failed");
          await screenshot("retry-error");
          const help = page.getByRole("dialog", { name: "Connect Copilot to this server" });
          await alert.getByRole("button", { name: "Copilot setup help" }).click();
          await help.waitFor();
          await page.keyboard.press("Escape");
          await help.waitFor({ state: "hidden" });
          await page.getByRole("button", { name: "Dismiss error" }).click();
          await page.getByRole("button", { name: "Copilot setup help" }).click();
          await help.waitFor();
          assert.match(await help.innerText(), /COPILOT_GITHUB_TOKEN/);
          assert.match(await help.innerText(), /keychain/i);
          assert.match(await help.innerText(), /Copilot Requests/);
          assert.match(await help.innerText(), /Classic tokens are not supported/);
          assert.match(await help.innerText(), /restart HappyMachines/i);
          assert.ok((await help.getByRole("link", { name: "GitHub's one-time device flow" }).getAttribute("href"))
            ?.startsWith("https://docs.github.com/"));
          assert.equal(await help.locator("input").count(), 0, "No credential entry in the browser");
          assert.ok(await help.evaluate(element => {
            const rect = element.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
          }));
          await screenshot("help");
          await page.keyboard.press("Escape");
          await help.waitFor({ state: "hidden" });
          assert.equal(await page.getByRole("button", { name: "Copilot setup help" }).evaluate(
            element => element === document.activeElement), true);
          recover = true;
          await retry.click();
          await page.locator(".conversation-setup-failure").waitFor({ state: "hidden" });
          assert.equal(await page.getByRole("button", { name: "Copilot setup help" }).count(), 0);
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
