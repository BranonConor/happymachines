import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

test("ordered GitHub interactions retain desktop/mobile history, scoped decisions and inline retry", { timeout: 180_000 }, async () => {
  const output = await mkdtemp(join(tmpdir(), "hm-github-card-"));
  const browser = await chromium.launch({ headless: true });
  try {
    await build({ logLevel: "silent", build: { outDir: output, emptyOutDir: true,
      rollupOptions: { input: resolve("tests/fixtures/github-connection.tsx") } } });
    const assets = await readdir(join(output, "assets"));
    const entry = assets.find(file => /^github-connection-.*\.js$/.test(file))!;
    const css = assets.filter(file => file.endsWith(".css"));
    for (const viewport of [{ width: 1280, height: 850 }, { width: 390, height: 780 }]) {
      const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const errors: string[] = [];
      const posts: string[] = [];
      const bodies: Record<string, unknown>[] = [];
      let connected = false;
      let failure = false;
      page.on("pageerror", error => errors.push(error.message));
      await context.route("https://office.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.startsWith("/api/")) {
          if (route.request().method() === "POST") {
            posts.push(path); bodies.push(JSON.parse(route.request().postData() || "{}"));
          }
          if (path.endsWith("/cancel")) return route.fulfill({ json: { status: "cancelled" } });
          if (failure && path.endsWith("/start")) return route.fulfill({ status: 503,
            json: { error: "macOS Keychain probe cleanup failed (NoStorageAccess)." } });
          if (path.endsWith("/start")) {
            const body = JSON.parse(route.request().postData() || "{}");
            return route.fulfill({ json: { attemptId: body.attemptId, userCode: "ABCD-EFGH",
              verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 900_000, intervalSeconds: 1 } });
          }
          if (path.endsWith("/poll")) return route.fulfill({ json: { status: connected ? "completed" : "pending", retryAfterMs: 1000 } });
          return route.fulfill({ json: { configured: true, secureStorage: connected,
            status: connected ? "connected" : "required", message: connected ? "GitHub connected." : "Connect GitHub." } });
        }
        if (path === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
          ${css.map(file => `<link rel="stylesheet" href="/assets/${file}">`).join("")}<div id="root"></div><script type="module" src="/assets/${entry}"></script>` });
        const file = resolve(output, path.slice(1));
        if (!file.startsWith(resolve(output) + "/")) return route.abort();
        return route.fulfill({ body: await readFile(file), contentType: ({ ".js": "text/javascript", ".css": "text/css" } as Record<string, string>)[extname(file)] ?? "application/octet-stream" });
      });
      const order = async () => {
        const text = await page.locator('[data-slot="message-scroller-content"]').innerText();
        assert.ok(text.indexOf("I checked the request.") < text.indexOf("Later context stays after the action."));
        const actionIndex = text.indexOf("GitHub connection requested.") >= 0 ?
          text.indexOf("GitHub connection requested.") : text.indexOf("I need you to connect GitHub");
        if (actionIndex >= 0) assert.ok(text.indexOf("I checked the request.") < actionIndex &&
          actionIndex < text.indexOf("Later context stays after the action."));
        if (text.includes("GitHub connected. Continuing your task.")) assert.ok(
          text.indexOf("GitHub connected. Continuing your task.") > text.indexOf("Later context stays after the action."));
      };
      try {
        await page.goto("https://office.test/?system=1");
        const card = page.getByRole("region", { name: "CEO GitHub connection request" });
        await card.scrollIntoViewIfNeeded();
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        assert.deepEqual(posts, []);
        assert.equal(await card.getByRole("heading").count(), 0);
        assert.equal(await page.getByRole("button", { name: "Repository creation intent" }).count(), 0);
        await order();
        await page.getByRole("textbox", { name: "Message CEO" }).fill("Chat remains usable");
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await card.getByText("Enter code", { exact: false }).waitFor();
        assert.equal(bodies.at(-1)?.repositoryConsent, true);
        connected = true;
        await page.getByText("GitHub connected. Continuing your task.", { exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Connect GitHub", exact: true }).count(), 0);
        await order();
        const icons = await page.locator('[data-slot="trace-icon"] svg').evaluateAll(nodes =>
          nodes.map(node => Number.parseFloat(getComputedStyle(node).width)));
        assert.ok(icons.length > 0 && icons.every(width => width <= 14), `Trace SVG widths: ${JSON.stringify(icons)}`);
        connected = false; failure = true;
        await page.goto("https://office.test/");
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await page.getByRole("button", { name: "Try again" }).waitFor();
        assert.equal(await page.getByText(/NoStorageAccess/).isVisible(), false);
        await page.getByRole("button", { name: "Details", exact: true }).click();
        await page.getByText(/NoStorageAccess/).waitFor();
        failure = false;
        await page.getByRole("button", { name: "Try again" }).click();
        await page.getByRole("button", { name: "Cancel sign-in" }).focus();
        await page.keyboard.press("Enter");
        await page.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        await page.getByText("Sign-in cancelled.", { exact: true }).waitFor();
        assert.equal(await page.getByText("Couldn’t connect. Try again.", { exact: true }).count(), 1,
          "retry and cancellation retain the previous failed attempt row");
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        await page.getByText("Connection cancelled.", { exact: true }).waitFor();
        assert.ok(posts.includes("/api/connections/github/dismiss"));
        await page.goto("https://office.test/?approval=1&system=1");
        const approval = page.getByRole("region", { name: "Action approval" });
        await approval.scrollIntoViewIfNeeded();
        await approval.getByText(/Account: fixture/).waitFor();
        await approval.getByRole("button", { name: "Deny", exact: true }).click();
        await page.getByText("GitHub action denied or cancelled.", { exact: true }).waitFor();
        assert.equal(bodies.at(-1)?.allow, false);
        assert.equal(await page.getByRole("button", { name: "Allow once" }).count(), 0);
        await page.goto("https://office.test/?approval=1");
        await page.getByRole("button", { name: "Allow once" }).click();
        await page.getByText("GitHub action approved once.", { exact: true }).waitFor();
        assert.equal(bodies.at(-1)?.allow, true);
        await page.goto("https://office.test/?adopt=1");
        await page.getByRole("link", { name: "fixture/app", exact: true }).waitFor();
        await page.getByRole("combobox", { name: "Created repository", exact: true }).click();
        await page.getByRole("option", { name: "fixture/first" }).click();
        await page.getByRole("link", { name: "fixture/first", exact: true }).waitFor();
        await Promise.all([page.waitForResponse("**/api/connections/github/adopt"),
          page.getByRole("button", { name: "Add project with Read access" }).click()]);
        assert.equal(bodies.at(-1)?.access, "read");
        assert.equal(bodies.at(-1)?.fullName, "fixture/first");
        assert.ok(posts.every(path => !/intent|login|token|create/.test(path)));
        assert.equal(await page.getByRole("dialog").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
