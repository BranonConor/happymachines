import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { livingCampusDraft } from "./fixtures/living-campus-draft";
import { routeThroughEnvironment } from "../agent-inc/game/live-layout";
import { environmentFloorObstacleBounds } from "../agent-inc/game/environment-content";

test("landmark study leaves the draft and its connector routes unchanged", () => {
  const before = livingCampusDraft();
  const after = livingCampusDraft();
  assert.deepEqual(after, before);
  for (const connector of before.campus!.connectors) {
    const route = routeThroughEnvironment(connector.from, connector.to, before);
    assert.ok(route);
    assert.deepEqual(routeThroughEnvironment(connector.from, connector.to, after), route);
  }
  assert.ok(after.spritePlacements.every(item => item.assetId !== "campus-pixellab-landmark-tree-review-01"));
});

test("the provisional west stem clears existing floor obstacles at a hypothetical 0.6-unit radius", () => {
  const draft = livingCampusDraft();
  const nearest = (x: number, z: number) => Math.min(...environmentFloorObstacleBounds(draft).map(bounds =>
    Math.hypot(Math.max(bounds.minX - x, 0, x - bounds.maxX), Math.max(bounds.minZ - z, 0, z - bounds.maxZ))));
  assert.ok(nearest(-8.7, 0) > 0.6);
  assert.equal(nearest(-1.5, 0), 0);
  assert.ok(nearest(8.7, 0) < 0.6);
});

const evidence = process.env.HM_CAMPUS_LANDMARK_STUDY;
const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
test("isolated campus-coordinate study measures sampled actor visibility", {
  skip: !evidence ? "Set HM_CAMPUS_LANDMARK_STUDY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 240_000,
}, async () => {
  assert.ok(evidence);
  const output = await mkdtemp(join(tmpdir(), "campus-landmark-study-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/campus-landmark-study.html" } } });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://campus.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
      const file = resolve(output, url.pathname.slice(1));
      if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".png": "image/png" } as Record<string, string>)[extname(file)];
      return route.fulfill({ contentType: contentType ?? "application/octet-stream", body: await readFile(file) });
    });
    const observations: Record<string, unknown> = {};
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const angle of ["front", "back"]) {
        for (const placement of ["center", "west", "east"]) {
          for (const hour of [16, 20]) {
            for (const uplight of hour === 20 ? [0, 1] : [0]) {
              const label = `${placement}-${angle}-${width}-${hour}-light${uplight}`;
              await page.goto(`http://campus.test/tests/fixtures/campus-landmark-study.html?placement=${placement}&angle=${angle}&hour=${hour}&uplight=${uplight}`);
              await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
                undefined, { timeout: 30_000 });
              assert.equal(await page.locator("html").getAttribute("data-error"), null);
              const data = JSON.parse((await page.locator("html").getAttribute("data-metrics")) ?? "{}") as {
                routes: { id: string; points: { x: number; z: number }[] }[];
                metrics: { id: string; unobstructedPixels: number; visiblePixels: number }[];
              };
              assert.equal(data.routes.length, 2);
              for (const route of data.routes) {
                const connector = livingCampusDraft().campus!.connectors.find(item => item.id === route.id)!;
                assert.deepEqual(route.points[0], connector.from);
                assert.deepEqual(route.points.at(-1), connector.to);
              }
              assert.equal(data.metrics.length, 34);
              assert.ok(data.metrics.some(item => item.unobstructedPixels > 10));
              if (placement === "west") {
                assert.ok(data.metrics.filter(item => item.unobstructedPixels >= 10)
                  .every(item => item.visiblePixels >= 0.85 * item.unobstructedPixels),
                `A sampled actor is obscured at ${label}`);
              }
              if (placement === "center" && angle === "front" && width === 1280 && hour === 20 && uplight === 0) {
                const sample = data.metrics.find(item => item.id === "executive-to-engineering-1")!;
                assert.ok(sample.unobstructedPixels >= 10 && sample.visiblePixels < sample.unobstructedPixels * 0.5);
              }
              observations[label] = data;
              await page.screenshot({ path: join(evidence, `${label}.png`) });
            }
          }
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [label, sample, frame] of [
      ...Array.from({ length: 9 }, (_, i) => [`walk-${i}`, 25 + i, i % 8] as const),
      ...Array.from({ length: 4 }, (_, i) => [`work-${i}`, 5, i + 1] as const),
    ]) {
      await page.goto(`http://campus.test/tests/fixtures/campus-landmark-study.html?placement=west&angle=front&hour=20&uplight=1&sample=${sample}&frame=${frame}`);
      await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
        undefined, { timeout: 30_000 });
      assert.equal(await page.locator("html").getAttribute("data-error"), null);
      await page.screenshot({ path: join(evidence, `${label}.png`) });
    }
    assert.deepEqual(errors, []);
    await writeFile(join(evidence, "metrics.json"), JSON.stringify(observations, null, 2));
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
