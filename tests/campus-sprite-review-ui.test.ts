import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

test("review-only campus tree appears in the isolated sprite showcase", {
  timeout: 120_000,
  skip: !process.env.HM_CAMPUS_SPRITE_REVIEW ? "Set HM_CAMPUS_SPRITE_REVIEW to capture review evidence" : false,
}, async () => {
  const evidence = process.env.HM_CAMPUS_SPRITE_REVIEW;
  assert.ok(evidence, "HM_CAMPUS_SPRITE_REVIEW must name an evidence directory");
  const output = await mkdtemp(join(tmpdir(), "campus-sprite-review-"));
  const browser = await chromium.launch({ executablePath: process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath(), headless: true });
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/campus-sprite-review.html" } } });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://campus.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
      const file = resolve(output, url.pathname.slice(1));
      if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" } as Record<string, string>)[extname(file)];
      return route.fulfill({ contentType: contentType ?? "application/octet-stream", body: await readFile(file) });
    });
    await page.goto("http://campus.test/tests/fixtures/campus-sprite-review.html");
    const search = page.getByRole("textbox", { name: "Find a sprite" });
    await search.fill("campus courtyard tree");
    const candidate = page.getByRole("button", { name: /Campus courtyard tree review/i });
    await candidate.click();
    await page.getByText("review candidate; not approved for scene use").first().waitFor();
    await page.screenshot({ path: join(evidence, "tree-showcase.png"), fullPage: true });
    await search.fill("studio oak desk");
    await page.getByRole("button", { name: /Studio oak desk review/i }).first().click();
    await page.getByText("visible pixels").waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(evidence, "approved-desks-showcase.png"), fullPage: true });
    await page.getByRole("button", { name: "Current desk" }).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(evidence, "current-desk-showcase.png"), fullPage: true });
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
