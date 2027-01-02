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
      let connected = false;
      let failure = false;
      page.on("pageerror", error => errors.push(error.message));
      await context.route("http://office.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.startsWith("/api/")) {
          if (route.request().method() === "POST") posts.push(path);
          if (failure) return route.fulfill({ status: 503, json: { error: "Synthetic status unavailable." } });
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
        await page.goto("http://office.test/");
        const card = page.getByRole("region", { name: "CEO GitHub connection request" });
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        assert.deepEqual(posts, [], "rendering never auto-authorizes");
        assert.ok(await card.getByRole("button", { name: "Connect GitHub", exact: true })
          .evaluate(button => button.getBoundingClientRect().height >= 44), "mobile-sized touch target");
        assert.equal(await page.locator('input[type="password"], textarea, input[type="text"]').count(), 0);
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await card.getByRole("button", { name: "Check authorization and resume" }).waitFor();
        await card.getByText(/cannot guarantee/).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        connected = true;
        await card.getByRole("button", { name: "Check authorization and resume" }).click();
        await card.getByRole("button", { name: "Disconnect GitHub" }).waitFor();
        assert.equal(await card.getByRole("heading").textContent(), "GitHub · fixture");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await card.getByRole("button", { name: "Disconnect GitHub" }).click();
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).waitFor();
        failure = true;
        await card.getByRole("button", { name: "Connect GitHub", exact: true }).click();
        await card.getByRole("button", { name: "Retry connection check" }).waitFor();
        failure = false;
        await card.getByRole("button", { name: "Retry connection check" }).click();
        await card.getByRole("button", { name: "Check authorization and resume" }).waitFor();
        await card.getByRole("button", { name: "Cancel GitHub request" }).click();
        assert.ok(posts.includes("/api/connections/github/dismiss"));
        assert.ok(posts.every(path => !/start|login|token|create/.test(path)));
        assert.deepEqual(errors, []);
        if (process.env.HM_GITHUB_SCREENSHOTS) await page.screenshot({ path: join(process.env.HM_GITHUB_SCREENSHOTS, `github-${viewport.width}.png`) });
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await rm(output, { recursive: true, force: true }); }
});
