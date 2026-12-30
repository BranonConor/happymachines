import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { build } from "vite";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : chromium.executablePath();
const evidence = process.env.HM_CAMPUS_STAGE_DIRECTORY;

async function installRoutes(context: BrowserContext, output: string) {
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://campus.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
    const file = resolve(output, url.pathname.slice(1));
    if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
    return route.fulfill({
      contentType: ({ ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
        ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png" } as Record<string, string>)[extname(file)] ??
        "application/octet-stream",
      body: await readFile(file),
    });
  });
}

async function clickSyntheticWorker(page: Page) {
  const projected = await page.evaluate(() => window.campusStage.projectAgent());
  assert.ok(projected, "the synthetic worker has a projected screen position");
  for (const dy of [0, -6, 6, -12, 12]) {
    for (const dx of [0, -6, 6, -12, 12]) {
      await page.mouse.move(projected.x + dx, projected.y + dy);
      if (await page.locator("html").getAttribute("data-hovered-agent") === "5") {
        await page.mouse.click(projected.x + dx, projected.y + dy);
        assert.equal(await page.locator("html").getAttribute("data-selected-agent"), "5");
        return;
      }
    }
  }
  assert.fail("the visible worker could not be picked");
}

test("isolated production renderer captures a synthetic actor and fixed lighting views", {
  skip: !evidence ? "Set HM_CAMPUS_STAGE_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 180_000,
}, async () => {
  assert.ok(evidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-campus-stage-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "warning" && message.text().includes("Could not load")) errors.push(message.text());
    });
    await installRoutes(context, output);
    for (const [view, hour, empty] of [
      ["overview", 16, true], ["overview", 8, false], ["overview", 16, false], ["overview", 18, false], ["overview", 20, false],
      ["engineering", 8, false], ["engineering", 16, false], ["engineering", 18, false], ["engineering", 20, false],
      ["individual", 16, false], ["individual", 8, false], ["individual", 20, false],
    ] as const) {
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?view=${view}&hour=${hour}&motion=still&empty=${empty ? 1 : 0}`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(evidence, `${view}-${hour}${empty ? "-empty" : ""}.png`) });
    }
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?view=individual&hour=12&motion=still&neutral=1");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(evidence, "individual-neutral.png") });
    await clickSyntheticWorker(page);
    await page.setViewportSize({ width: 390, height: 740 });
    for (const view of ["overview", "engineering"] as const) {
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?view=${view}&hour=16&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(evidence, `${view}-16-390.png`) });
    }
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const hour of [8, 18, 20]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?view=engineering&hour=${hour}&motion=still&occupied=1`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        await page.waitForTimeout(1200);
        const projected = await page.evaluate(() => [5, 7, 9, 11, 13, 15].map(slot => window.campusStage.projectAgent(slot)));
        assert.ok(projected.every(Boolean), "all six synthetic engineering occupants must be active");
        await page.screenshot({ path: join(evidence, `engineering-occupied-${hour}-${width}.png`) });
      }
    }
    await page.setViewportSize({ width: 390, height: 740 });
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?view=individual&hour=16&motion=still&tilt=1");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(evidence, "individual-tilted-390.png") });
    await clickSyntheticWorker(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?view=overview&hour=16&motion=still&tilt=1");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(evidence, "overview-tilted.png") });
    assert.equal(errors.length, 0, errors.join("\n"));
    await context.close();
    if (process.env.HM_CAMPUS_STAGE_VIDEO === "1") {
      const videoContext = await browser.newContext({
        viewport: { width: 1280, height: 800 }, recordVideo: { dir: evidence, size: { width: 1280, height: 800 } },
      });
      await installRoutes(videoContext, output);
      const movingPage = await videoContext.newPage();
      movingPage.on("pageerror", error => errors.push(error.message));
      const video = movingPage.video();
      assert.ok(video);
      await movingPage.goto("http://campus.test/tests/fixtures/living-campus-stage.html?view=individual&hour=16");
      await movingPage.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await movingPage.waitForTimeout(16_000);
      await videoContext.close();
      await video.saveAs(join(evidence, "individual-walk-work.webm"));
      assert.equal(errors.length, 0, errors.join("\n"));
    }
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("manual camera input interrupts a return from agent focus", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-camera-audit-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installRoutes(context, output);
    const page = await context.newPage();
    const drift: Record<string, number> = {};
    for (const [scene, input] of [
      ["legacy", "wheel"], ["legacy", "drag"], ["campus", "wheel"], ["campus", "drag"],
    ] as const) {
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?legacy=${scene === "legacy" ? 1 : 0}&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(1000);
      const overview = await page.evaluate(() => window.campusStage.projectDesk(0));
      assert.ok(overview);
      await page.evaluate(() => window.campusStage.focusAgent(5));
      await page.waitForTimeout(1200);
      const focused = await page.evaluate(() => window.campusStage.projectDesk());
      if (input === "wheel") {
        await page.evaluate(() => {
          window.campusStage.focusAgent(null);
          document.querySelector("canvas")!.dispatchEvent(new WheelEvent("wheel", { deltaY: -1, cancelable: true }));
        });
      } else {
        await page.mouse.move(640, 400);
        await page.mouse.down();
        await page.evaluate(() => window.campusStage.focusAgent(null));
        await page.mouse.move(710, 440);
        await page.mouse.up();
      }
      await page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const afterInput = await page.evaluate(() => window.campusStage.projectDesk());
      const afterReference = await page.evaluate(() => window.campusStage.projectDesk(0));
      await page.waitForTimeout(800);
      await page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const settled = await page.evaluate(() => window.campusStage.projectDesk());
      const settledReference = await page.evaluate(() => window.campusStage.projectDesk(0));
      assert.ok(focused && afterInput && settled);
      assert.ok(afterReference && settledReference);
      assert.ok(Math.hypot(focused.x - afterInput.x, focused.y - afterInput.y) > 2,
        `${input} must actually change the view`);
      drift[`${scene}-${input}`] = Math.hypot(settled.x - afterInput.x, settled.y - afterInput.y);
      drift[`${scene}-${input}-reference`] = Math.hypot(settledReference.x - afterReference.x, settledReference.y - afterReference.y);
      if (scene === "campus") {
        await page.evaluate(() => window.campusStage.focusAgent(5));
        await page.waitForTimeout(1000);
        await page.evaluate(() => window.campusStage.focusAgent(null));
        await page.waitForTimeout(1200);
        const restored = await page.evaluate(() => window.campusStage.projectDesk(0));
        assert.ok(restored && Math.hypot(restored.x - settledReference.x, restored.y - settledReference.y) < 2,
          "refocusing and returning must preserve the interrupted view, including its field of view");
        await page.evaluate(() => window.campusStage.fitCampus());
        await page.waitForTimeout(1200);
        const fitted = await page.evaluate(() => window.campusStage.projectDesk(0));
        assert.ok(fitted && Math.hypot(fitted.x - overview.x, fitted.y - overview.y) < 2,
          "fit campus must restore the original overview after manual interruption");
      }
    }
    assert.ok(Object.values(drift).every(value => value < 2),
      `camera should stay at the manually adjusted view, not resume the old return: ${JSON.stringify(drift)}`);
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?legacy=1&motion=still");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.evaluate(() => window.campusStage.focusAgent(5));
    await page.waitForTimeout(1200);
    const focused = await page.evaluate(() => window.campusStage.projectDesk());
    await page.evaluate(() => window.campusStage.focusAgent(null));
    await page.waitForTimeout(900);
    const returned = await page.evaluate(() => window.campusStage.projectDesk());
    assert.ok(focused && returned);
    assert.ok(Math.hypot(focused.x - returned.x, focused.y - returned.y) > 20,
      "without manual input, clearing focus still returns the camera");
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});
