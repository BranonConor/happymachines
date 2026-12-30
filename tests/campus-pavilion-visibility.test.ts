import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
const evidence = process.env.HM_PAVILION_VISIBILITY_DIRECTORY;

async function actorPixels(page: Page, index: number, save?: string) {
  await page.evaluate(() => window.campusStage.showSample(true));
  await page.waitForTimeout(100);
  const point = await page.evaluate(index => window.campusStage.projectAgent(index), index);
  assert.ok(point);
  const withActor = await page.screenshot(save ? { path: save } : {});
  await page.evaluate(() => window.campusStage.showSample(false));
  await page.waitForTimeout(100);
  const withoutActor = await page.screenshot();
  return page.evaluate(async ({ a, b, point }) => {
    const images = await Promise.all([a, b].map(data => fetch(`data:image/png;base64,${data}`)
      .then(response => response.blob()).then(blob => createImageBitmap(blob))));
    const canvas = document.createElement("canvas");
    canvas.width = images[0]!.width;
    canvas.height = images[0]!.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(images[0]!, 0, 0);
    const left = context.getImageData(0, 0, canvas.width, canvas.height);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(images[1]!, 0, 0);
    const right = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let y = Math.max(0, Math.floor(point.y - 65)); y < Math.min(left.height, point.y + 65); y++) {
      for (let x = Math.max(0, Math.floor(point.x - 45)); x < Math.min(left.width, point.x + 45); x++) {
        const i = (y * left.width + x) * 4;
        if (Math.max(...[0, 1, 2].map(channel => Math.abs(left.data[i + channel]! - right.data[i + channel]!))) > 8) count++;
      }
    }
    return count;
  }, { a: withActor.toString("base64"), b: withoutActor.toString("base64"), point });
}

test("isolated pavilion route samples compare actor visibility with and without eaves", {
  skip: !evidence ? "Set HM_PAVILION_VISIBILITY_DIRECTORY for renderer evidence" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 240_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "campus-pavilion-visibility-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://campus.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
      const file = resolve(output, url.pathname.slice(1));
      if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
      const type = ({ ".html": "text/html", ".js": "text/javascript", ".png": "image/png" } as Record<string, string>)[extname(file)];
      return route.fulfill({ contentType: type ?? "application/octet-stream", body: await readFile(file) });
    });
    const page = await context.newPage();
    const observations: Record<string, Record<string, number>> = {};
    for (const width of [1280, 390]) for (const hour of [8, 20]) for (const roof of ["none", "present"]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=pavilion-slice&view=engineering&hour=${hour}&motion=still&occupied=all&roof=${roof}`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(400);
      const samples: Record<string, number> = {};
      for (let index = 0; index <= 8; index++) {
        await page.evaluate(index => window.campusStage.sampleRoute(index / 8), index);
        samples[`route-${index}`] = await actorPixels(page, 5,
          evidence && index === 1 ? join(evidence, `${roof}-${width}-${hour}-route1.png`) : undefined);
      }
      for (const slot of [5, 7, 9, 11, 13, 15]) {
        await page.evaluate(slot => window.campusStage.sampleWorker(slot), slot);
        samples[`desk-${slot}`] = await actorPixels(page, slot);
      }
      observations[`${roof}-${width}-${hour}`] = samples;
      if (roof === "present") {
        await page.evaluate(() => window.campusStage.sampleRoute(1 / 8));
        await page.waitForTimeout(100);
        const point = await page.evaluate(() => window.campusStage.projectAgent(5));
        assert.ok(point);
        let picked = false;
        for (const dy of [0, -6, 6, -12, 12]) {
          for (const dx of [0, -6, 6, -12, 12]) {
            await page.mouse.move(point.x + dx, point.y + dy);
            if (await page.locator("html").getAttribute("data-hovered-agent") === "5") {
              await page.mouse.click(point.x + dx, point.y + dy);
              picked = await page.locator("html").getAttribute("data-selected-agent") === "5";
              break;
            }
          }
          if (picked) break;
        }
        assert.ok(picked, `sampled courtyard actor must be pickable at ${width}px, ${hour}:00`);
      }
    }
    for (const width of [1280, 390]) for (const hour of [8, 20]) {
      const reference = observations[`none-${width}-${hour}`]!;
      const actual = observations[`present-${width}-${hour}`]!;
      for (let index = 0; index <= 8; index++) {
        const key = `route-${index}`;
        assert.ok(actual[key]! >= reference[key]! * .8,
          `${width}px at ${hour}: ${key} visibility ${actual[key]}/${reference[key]} below 80% of no-eave baseline`);
      }
    }
    if (evidence) await writeFile(join(evidence, "metrics.json"), JSON.stringify(observations, null, 2));
    console.log(JSON.stringify(observations));
    await context.close();
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
