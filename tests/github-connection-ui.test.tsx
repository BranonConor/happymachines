import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import test from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

test("GitHub card verifies desktop/mobile states without login, credential input or external navigation", { timeout: 180_000 }, async () => {
  const output = await mkdtemp(join(tmpdir(), "hm-github-card-"));
  // Playwright's default chromium launch uses its headless shell, never system Chrome.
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
            posts.push(path);
            bodies.push(JSON.parse(route.request().postData() || "{}"));
          }
          if (path.endsWith("/cancel")) return route.fulfill({ json: { status: "cancelled" } });
          if (failure && path.endsWith("/start")) return route.fulfill({ status: 503, json: { error: "Unlock synthetic Keychain and try again." } });
          if (path.endsWith("/start")) {
            const body = JSON.parse(route.request().postData() || "{}");
            return route.fulfill({ json: { attemptId: body.attemptId, userCode: "ABCD-EFGH",
              verificationUri: "https://github.com/login/device", expiresAt: Date.now() + 900_000, intervalSeconds: 1 } });
          }
          if (path.endsWith("/poll")) return route.fulfill({ json: { status: connected ? "completed" : "pending", retryAfterMs: 1000 } });
          if (path.endsWith("/disconnect")) connected = false;
          return route.fulfill({ json: { configured: true, secureStorage: connected,
            status: connected ? "connected" : "required", ...(connected ? { login: "fixture" } : {}),
            message: connected ? "GitHub connected as fixture." : "Connect GitHub to use authorized repositories." } });
        }
        if (path === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
          ${css.map(file => `<link rel="stylesheet" href="/assets/${file}">`).join("")}<div id="root"></div><script type="module" src="/assets/${entry}"></script>` });
        const file = resolve(output, path.slice(1));
        if (!file.startsWith(resolve(output) + "/")) return route.abort();
        return route.fulfill({ body: await readFile(file), contentType: ({ ".js": "text/javascript", ".css": "text/css" } as Record<string, string>)[extname(file)] ?? "application/octet-stream" });
      });
      try {
        await page.goto("https://office.test/");
        const card = page.getByRole("region", { name: "CEO GitHub connection request" });
        await page.locator('section[aria-label="CEO GitHub connection request"]').scrollIntoViewIfNeeded()
          .catch(reason => { throw new Error(`${String(reason)}\nSynthetic browser errors: ${errors.join("; ")}\n${documentSummary(posts)}`); });
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        assert.deepEqual(posts, [], "rendering never auto-authorizes");
        assert.ok(await card.getByRole("button", { name: "Connect GitHub", exact: true })
          .evaluate(button => button.getBoundingClientRect().height >= 44), "mobile-sized touch target");
        assert.equal(await page.locator('input[type="password"], textarea').count(), 0);
        assert.equal(await card.locator("input").count(), 0, "no credentials entered into chat");
        assert.equal(await card.evaluate(node => !!node.closest('[data-slot="message"]')), true);
        assert.equal(await page.getByRole("dialog").count(), 0, "actions never take over chat");
        await page.getByRole("textbox", { name: "Message CEO" }).fill("Keep the original context");
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await card.getByText("Enter code", { exact: false }).waitFor();
        await card.getByRole("link", { name: "Open GitHub" }).waitFor();
        assert.equal((bodies.at(-1)?.repositoryConsent), true);
        assert.equal(await card.locator("code").count(), 0, "no CLI commands in ordinary chat");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        connected = true;
        await card.getByRole("button", { name: "Disconnect GitHub" }).waitFor();
        assert.equal(await card.getByRole("heading").textContent(), "GitHub · fixture");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await card.getByRole("button", { name: "Disconnect GitHub" }).click();
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        failure = true;
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await card.getByRole("button", { name: "Try again" }).waitFor();
        assert.equal(await card.getByText("Unlock synthetic Keychain and try again.").isVisible(), false, "diagnostics collapsed");
        await card.getByRole("button", { name: "Details", exact: true }).click();
        await card.getByText("Unlock synthetic Keychain and try again.").waitFor();
        failure = false;
        await card.getByRole("button", { name: "Try again" }).click();
        await card.getByRole("button", { name: "Cancel sign-in" }).waitFor();
        await card.getByRole("button", { name: "Cancel sign-in" }).focus();
        await page.keyboard.press("Enter");
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        await card.getByRole("button", { name: "Cancel GitHub request" }).click();
        assert.ok(posts.includes("/api/connections/github/dismiss"));
        assert.ok(posts.every(path => !/login|token|create/.test(path)));
        connected = true;
        await page.goto("https://office.test/?recovery=1&system=1");
        await page.getByText(/task was interrupted/).waitFor();
        const beforeRecovery = posts.length;
        await Promise.all([page.waitForResponse("**/api/connections/github/recover"),
          page.getByRole("button", { name: "Resume linked task" }).click()]);
        assert.deepEqual(posts.slice(beforeRecovery), ["/api/connections/github/recover"]);
        await page.goto("https://office.test/?actions=1");
        await page.getByRole("button", { name: "Repository creation intent", exact: true }).click();
        await page.getByRole("textbox", { name: "Owner", exact: true }).fill("fixture");
        await page.getByRole("textbox", { name: "Repository name", exact: true }).fill("app");
        await page.getByRole("textbox", { name: "Description", exact: true }).fill("Synthetic");
        const beforeIntent = posts.length;
        await page.getByRole("button", { name: "Save exact task intent" }).click();
        await page.getByText("Authorized fixture/app (private) as fixture for this task only.").waitFor();
        assert.deepEqual(posts.slice(beforeIntent), ["/api/connections/github/intent"]);
        assert.deepEqual(bodies.at(-1)?.input, { owner: "fixture", name: "app", description: "Synthetic", visibility: "private" });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.goto("https://office.test/?adopt=1");
        await page.getByRole("link", { name: "fixture/app", exact: true }).waitFor();
        const beforeAdopt = posts.length;
        await Promise.all([page.waitForResponse("**/api/connections/github/adopt"),
          page.getByRole("button", { name: "Add project with Read access" }).click()]);
        assert.deepEqual(posts.slice(beforeAdopt), ["/api/connections/github/adopt"]);
        assert.equal(bodies.at(-1)?.access, "read");
        await page.goto("https://office.test/?adopt=1&multi=1&system=1");
        await page.getByRole("combobox", { name: "Created repository", exact: true }).click();
        await page.getByRole("option", { name: "fixture/first" }).click();
        await page.getByRole("link", { name: "fixture/first", exact: true }).waitFor();
        await Promise.all([page.waitForResponse("**/api/connections/github/adopt"),
          page.getByRole("button", { name: "Add project with Read access" }).click()]);
        assert.equal(bodies.at(-1)?.fullName, "fixture/first");
        await page.goto("https://office.test/?actions=1&consume=1");
        await page.getByRole("button", { name: "Repository creation intent", exact: true }).click();
        await page.getByRole("textbox", { name: "Owner", exact: true }).fill("fixture");
        await page.getByRole("textbox", { name: "Repository name", exact: true }).fill("first");
        await page.getByRole("button", { name: "Save exact task intent" }).click();
        await page.getByRole("link", { name: "fixture/first", exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Save exact task intent" }).isDisabled(), true);
        await page.getByRole("textbox", { name: "Repository name", exact: true }).fill("second");
        await page.getByRole("button", { name: "Save exact task intent" }).click();
        await page.getByRole("link", { name: "fixture/second", exact: true }).waitFor();
        assert.equal((bodies.at(-1)?.input as { name: string }).name, "second");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.goto("https://office.test/?approval=1&system=1");
        const approval = page.getByRole("region", { name: "GitHub action approval" });
        await approval.scrollIntoViewIfNeeded();
        assert.equal(await approval.evaluate(node => !!node.closest('[data-slot="message"]')), true);
        await approval.getByText(/Account: fixture/).waitFor();
        const beforeDecision = posts.length;
        await Promise.all([page.waitForResponse("**/api/decision"), approval.getByRole("button", { name: "Deny", exact: true }).click()]);
        assert.equal(bodies.at(-1)?.allow, false);
        await Promise.all([page.waitForResponse("**/api/decision"), approval.getByRole("button", { name: "Allow once", exact: true }).click()]);
        assert.equal(bodies.at(-1)?.allow, true);
        assert.deepEqual(posts.slice(beforeDecision), ["/api/decision", "/api/decision"]);
        assert.equal(await page.getByRole("dialog").count(), 0);
        await page.getByRole("textbox", { name: "Message CEO" }).fill("Chat remains usable");
        assert.ok(await page.locator('[data-slot="message-scroller-viewport"]').evaluate(node => node.scrollHeight > node.clientHeight),
          "long transcript scrolls independently of the composer");
        await page.goto("https://office.test/?first=1&system=1");
        const firstIntent = page.getByRole("button", { name: "Repository creation intent", exact: true });
        await firstIntent.click();
        await page.getByRole("textbox", { name: "Owner", exact: true }).fill("fixture");
        await page.getByRole("textbox", { name: "Repository name", exact: true }).fill("first");
        await page.getByRole("button", { name: "Save exact task intent" }).click();
        await page.getByText("Authorized fixture/first (private) as fixture for this task only.").waitFor();
        assert.equal(await firstIntent.evaluate(node => !!node.closest('[data-slot="message"]')), true);
        await page.getByText("Objective · attempt 2", { exact: true }).waitFor();
        assert.deepEqual(errors, []);
        if (process.env.HM_GITHUB_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_GITHUB_SCREENSHOTS, `github-${viewport.width}.png`) });
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});

function documentSummary(posts: string[]) { return `Synthetic requests: ${posts.join(", ")}`; }
