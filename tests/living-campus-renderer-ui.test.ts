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
const proposalEvidence = process.env.HM_CAMPUS_PROPOSAL_DIRECTORY;
const transitionEvidence = process.env.HM_CAMPUS_TRANSITION_DIRECTORY;
const groundedEvidence = process.env.HM_CAMPUS_GROUNDED_DIRECTORY;
const openCourtEvidence = process.env.HM_CAMPUS_OPEN_COURT_DIRECTORY;
const courtStudyEvidence = process.env.HM_CAMPUS_COURT_STUDY_DIRECTORY;
const candidateCourtEvidence = process.env.HM_CAMPUS_CANDIDATE_COURT_DIRECTORY;
const actualDraftEvidence = process.env.HM_CAMPUS_ACTUAL_DRAFT_DIRECTORY;
const treeReviewEvidence = process.env.HM_CAMPUS_TREE_REVIEW_DIRECTORY;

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

async function clickSyntheticWorker(page: Page, slot = 5) {
  const projected = await page.evaluate(index => window.campusStage.projectAgent(index), slot);
  assert.ok(projected, "the synthetic worker has a projected screen position");
  for (const dy of [0, -6, 6, -12, 12]) {
    for (const dx of [0, -6, 6, -12, 12]) {
      await page.mouse.move(projected.x + dx, projected.y + dy);
      if (await page.locator("html").getAttribute("data-hovered-agent") === String(slot)) {
        await page.mouse.click(projected.x + dx, projected.y + dy);
        assert.equal(await page.locator("html").getAttribute("data-selected-agent"), String(slot));
        return;
      }
    }
  }
  assert.fail("the visible worker could not be picked");
}

test("isolated tree review compares grounded candidate and samples a safe route", {
  skip: !treeReviewEvidence ? "Set HM_CAMPUS_TREE_REVIEW_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  assert.ok(treeReviewEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-tree-review-"));
  let browser: Browser | undefined;
  try {
    let injected = false;
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      plugins: [{ name: "test-only-tree-injection", enforce: "pre", transform(code, id) {
        if (!id.endsWith("/agent-inc/game/world.ts")) return;
        const needle = "  const scene = new THREE.Scene();";
        assert.equal(code.split(needle).length, 2);
        injected = true;
        return `import { attachReviewCandidates } from "/tests/fixtures/campus-review-injection.ts";\n` +
          code.replace(needle, `${needle}\n  attachReviewCandidates(scene);`);
      } }],
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    assert.ok(injected);
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 20]) {
      await page.setViewportSize({ width, height: 800 });
      for (const view of ["court", "court-detail"]) for (const review of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-tree-only=1&review-candidates=${review}&candidate-route=tree&view=${view}&hour=${hour}&motion=still`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (review) await page.locator("html[data-review-ready='true']").waitFor({ timeout: 45_000 });
        await page.evaluate(() => window.campusStage.sampleRoute(.5));
        await page.waitForTimeout(300);
        await clickSyntheticWorker(page);
        await page.screenshot({ path: join(treeReviewEvidence, `${view}-${review}-${hour}-${width}.png`) });
      }
      for (const review of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-tree-only=1&review-candidates=${review}&candidate-route=tree&view=court&hour=${hour}&motion=still`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (review) await page.locator("html[data-review-ready='true']").waitFor({ timeout: 45_000 });
        for (const fraction of [0, .25, .5, .75, 1]) {
          await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
          await page.waitForTimeout(150);
          await clickSyntheticWorker(page);
          await page.screenshot({ path: join(treeReviewEvidence, `route-${review}-${fraction}-${hour}-${width}.png`) });
        }
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("actual campus draft renders occupied and walking with optional isolated review overlay", {
  skip: !actualDraftEvidence ? "Set HM_CAMPUS_ACTUAL_DRAFT_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 240_000,
}, async () => {
  assert.ok(actualDraftEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-actual-court-"));
  let browser: Browser | undefined;
  try {
    let injected = false;
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      plugins: [{ name: "test-only-candidate-injection", enforce: "pre", transform(code, id) {
        if (!id.endsWith("/agent-inc/game/world.ts")) return;
        const needle = "  const scene = new THREE.Scene();";
        assert.equal(code.split(needle).length, 2);
        injected = true;
        return `import { attachReviewCandidates } from "/tests/fixtures/campus-review-injection.ts";\n` +
          code.replace(needle, `${needle}\n  attachReviewCandidates(scene);`);
      } }],
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    assert.ok(injected);
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 18, 20]) {
      await page.setViewportSize({ width, height: 800 });
      for (const overlay of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&review-candidates=${overlay}&view=court&hour=${hour}&motion=still&occupied=1`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (overlay) await page.locator("html[data-review-ready='true']").waitFor({ timeout: 45_000 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(actualDraftEvidence, `occupied-overlay-${overlay}-${hour}-${width}.png`) });
      }
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&view=court&hour=${hour}&transition-route=1&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      for (const fraction of [0, .35, .7, 1]) {
        await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
        await page.waitForTimeout(250);
        await clickSyntheticWorker(page);
        await page.screenshot({ path: join(actualDraftEvidence, `walking-${fraction}-${hour}-${width}.png`) });
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("isolated instrumented createWorld compares review candidates without changing room content", {
  skip: !candidateCourtEvidence ? "Set HM_CAMPUS_CANDIDATE_COURT_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 300_000,
}, async () => {
  assert.ok(candidateCourtEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-review-only-world-"));
  let browser: Browser | undefined;
  try {
    let injected = false;
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      plugins: [{ name: "test-only-candidate-injection", enforce: "pre", transform(code, id) {
        if (!id.endsWith("/agent-inc/game/world.ts")) return;
        const needle = "  const scene = new THREE.Scene();";
        assert.equal(code.split(needle).length, 2, "review injection must match exactly one world scene");
        injected = true;
        return `import { attachReviewCandidates } from "/tests/fixtures/campus-review-injection.ts";\n` +
          code.replace(needle, `${needle}\n  attachReviewCandidates(scene);`);
      } }],
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    assert.ok(injected);
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 20]) {
      await page.setViewportSize({ width, height: 800 });
      for (const review of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-candidates=${review}&view=court&hour=${hour}&motion=still&occupied=all`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (review) {
          await page.waitForFunction(() => document.documentElement.dataset.reviewReady || document.documentElement.dataset.reviewError);
          assert.equal(await page.locator("html").getAttribute("data-review-error"), null);
        }
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(candidateCourtEvidence, `review-${review}-${hour}-${width}.png`) });
      }
      for (const review of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-candidates=${review}&view=court&hour=${hour}&transition-route=1&motion=still`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (review) await page.locator("html[data-review-ready='true']").waitFor({ timeout: 45_000 });
        for (const fraction of [0, .35, .7]) {
          await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
          await page.waitForTimeout(250);
          await clickSyntheticWorker(page);
          await page.screenshot({ path: join(candidateCourtEvidence, `walking-${review}-${fraction}-${hour}-${width}.png`) });
        }
      }
      for (const kind of ["tree", "screen"]) for (const review of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-candidates=${review}&candidate-route=${kind}&view=court&hour=${hour}&motion=still`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        if (review) await page.locator("html[data-review-ready='true']").waitFor({ timeout: 45_000 });
        for (const fraction of [0, .5, 1]) {
          await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
          await page.waitForTimeout(250);
          await page.screenshot({ path: join(candidateCourtEvidence, `${kind}-${review}-${fraction}-${hour}-${width}.png`) });
          await clickSyntheticWorker(page);
        }
      }
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&review-footprints=1&review-candidates=1&candidate-route=tree&view=court-detail&hour=${hour}&motion=still`);
      await page.locator("html[data-review-ready='true'][data-ready='true']").waitFor({ timeout: 45_000 });
      await page.evaluate(() => window.campusStage.sampleRoute(.5));
      await page.waitForTimeout(500);
      await clickSyntheticWorker(page);
      await page.screenshot({ path: join(candidateCourtEvidence, `court-detail-${hour}-${width}.png`) });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const lightingSamples: number[] = [];
    for (const enabled of [0, 1]) {
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&exterior-lights=${enabled}&view=court&hour=20&motion=still&empty=1`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(500);
      const point = await page.evaluate(() => window.campusStage.projectPoint(6.3, .03, -8.8));
      assert.ok(point);
      const image = await page.screenshot({ path: join(candidateCourtEvidence, `exterior-lights-${enabled}-20-1280.png`) });
      lightingSamples.push(await page.evaluate(async ({ image, point }) => {
        const element = new Image();
        element.src = `data:image/png;base64,${image}`;
        await element.decode();
        const canvas = document.createElement("canvas");
        canvas.width = element.width; canvas.height = element.height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Cannot inspect exterior lighting");
        context.drawImage(element, 0, 0);
        const pixel = context.getImageData(Math.round(point.x), Math.round(point.y), 1, 1).data;
        return pixel[0]! + pixel[1]! + pixel[2]!;
      }, { image: image.toString("base64"), point }));
    }
    assert.ok(lightingSamples[1]! > lightingSamples[0]! + 15,
      `owned exterior sources should illuminate the court: ${lightingSamples}`);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("engineering court study renders occupied and walking synthetic views", {
  skip: !courtStudyEvidence ? "Set HM_CAMPUS_COURT_STUDY_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  assert.ok(courtStudyEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-court-study-"));
  let browser: Browser | undefined;
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 18, 20]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&view=court&hour=${hour}&motion=still&occupied=all`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(courtStudyEvidence, `occupied-${hour}-${width}.png`) });
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&court-study=1&view=court&hour=${hour}&transition-route=1&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      for (const fraction of [0, .35, .7]) {
        await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
        await page.waitForTimeout(250);
        await clickSyntheticWorker(page);
        await page.screenshot({ path: join(courtStudyEvidence, `walking-${fraction}-${hour}-${width}.png`) });
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("open court trial renders occupied and walking synthetic campus views", {
  skip: !openCourtEvidence ? "Set HM_CAMPUS_OPEN_COURT_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  assert.ok(openCourtEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-open-court-"));
  let browser: Browser | undefined;
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } } });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 18, 20]) {
      await page.setViewportSize({ width, height: 800 });
      for (const trial of [0, 1]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&open-court-trial=${trial}&view=engineering&hour=${hour}&motion=still&occupied=all`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(openCourtEvidence, `occupied-${trial}-${hour}-${width}.png`) });
      }
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&open-court-trial=1&view=engineering&hour=${hour}&transition-route=1&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      for (const fraction of [0, .35, .7]) {
        await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
        await page.waitForTimeout(250);
        await clickSyntheticWorker(page);
        await page.screenshot({ path: join(openCourtEvidence, `walking-${fraction}-${hour}-${width}.png`) });
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("grounded marker alternative renders and picks a synthetic actor after art replacement", {
  skip: !groundedEvidence ? "Set HM_CAMPUS_GROUNDED_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  assert.ok(groundedEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-grounded-markers-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&grounded-markers=1&view=engineering&hour=8&transition-route=1&motion=still");
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      for (const fraction of [0, .5, 1]) {
        await page.evaluate(value => window.campusStage.sampleMarkerPass(value), fraction);
        await page.waitForTimeout(300);
        await clickSyntheticWorker(page);
        await page.screenshot({ path: join(groundedEvidence, `markers-${width}-${fraction}.png`) });
      }
      assert.equal(await page.evaluate(() => window.campusStage.replaceWithTallArt()), true);
      await page.waitForTimeout(300);
      await clickSyntheticWorker(page);
      await page.screenshot({ path: join(groundedEvidence, `markers-${width}-tall-replacement.png`) });
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("actual campus rear transition renders with synthetic occupied and walking views", {
  skip: !transitionEvidence ? "Set HM_CAMPUS_TRANSITION_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 240_000,
}, async () => {
  assert.ok(transitionEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-transition-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const width of [1280, 390]) for (const hour of [8, 18, 20]) {
      await page.setViewportSize({ width, height: 800 });
      const pixels: number[][] = [];
      for (const kind of ["actual-baseline", "actual-ground-before", "actual-campus"]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=${kind}&view=engineering&hour=${hour}&motion=still&occupied=all`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        await page.waitForTimeout(600);
        assert.equal(await page.locator("canvas").count(), 1);
        const screenshot = await page.screenshot({ path: join(transitionEvidence, `${kind}-${hour}-${width}.png`) });
        if (width === 1280 && hour === 8 && kind !== "actual-ground-before") {
          const point = await page.evaluate(() => window.campusStage.projectPoint(6.4, 1.7, -6.4));
          assert.ok(point);
          pixels.push(await page.evaluate(async ({ image, point }) => {
            const element = new Image();
            element.src = `data:image/png;base64,${image}`;
            await element.decode();
            const canvas = document.createElement("canvas");
            canvas.width = element.width;
            canvas.height = element.height;
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Cannot inspect renderer screenshot");
            context.drawImage(element, 0, 0);
            return Array.from(context.getImageData(Math.round(point.x), Math.round(point.y), 1, 1).data);
          }, { image: screenshot.toString("base64"), point }));
        }
      }
      if (pixels.length) assert.ok(pixels[0]!.slice(0, 3).some((value, index) =>
        Math.abs(value - pixels[1]![index]!) > 20), `rear opening must visibly replace the window: ${JSON.stringify(pixels)}`);
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&view=engineering&hour=${hour}&transition-route=1&motion=still`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      for (const fraction of [0, .2, .4]) {
        await page.evaluate(value => window.campusStage.sampleRoute(value), fraction);
        await page.waitForTimeout(300);
        assert.ok(await page.evaluate(() => window.campusStage.projectAgent()));
        await page.screenshot({ path: join(transitionEvidence, `walking-${fraction}-${hour}-${width}.png`) });
        await clickSyntheticWorker(page);
      }
      if (hour === 8 || hour === 20) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=actual-campus&view=engineering&hour=${hour}&wide-route=1&motion=still`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        await page.evaluate(() => window.campusStage.sampleRoute(0));
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(transitionEvidence, `wide-route-${hour}-${width}.png`) });
        await clickSyntheticWorker(page);
      }
    }
    for (const kind of ["actual-ground-before", "actual-campus"]) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=${kind}&view=exterior&hour=8&motion=still&occupied=all`);
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(transitionEvidence, `${kind}-exterior-8-1280.png`) });
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("isolated spatial proposals render occupied day and evening views", {
  skip: !proposalEvidence ? "Set HM_CAMPUS_PROPOSAL_DIRECTORY to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required", timeout: 180_000,
}, async () => {
  assert.ok(proposalEvidence);
  const output = await mkdtemp(join(tmpdir(), "happymachines-spatial-proposals-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const kind of ["actual-campus", "garden-court", "lantern-court", "pavilion-slice"]) for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const view of ["overview", "engineering"]) for (const hour of [8, 18, 20]) {
        await page.goto(`http://campus.test/tests/fixtures/living-campus-stage.html?proposal=${kind}&view=${view}&hour=${hour}&motion=still&occupied=all`);
        await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
        await page.waitForTimeout(600);
        const points = await page.evaluate(() => Array.from({ length: 16 }, (_, slot) => window.campusStage.projectAgent(slot)));
        assert.ok(points.every(Boolean), `${kind}: all synthetic slots must project`);
        await page.screenshot({ path: join(proposalEvidence, `${kind}-${view}-${hour}-${width}.png`) });
        if ((kind === "actual-campus" || kind === "pavilion-slice") &&
            view === "engineering" && hour === 18) await clickSyntheticWorker(page);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?proposal=pavilion-slice&view=engineering&hour=18");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.waitForTimeout(1000);
    const start = await page.evaluate(() => window.campusStage.projectAgent());
    await page.waitForTimeout(3000);
    const middle = await page.evaluate(() => window.campusStage.projectAgent());
    await page.screenshot({ path: join(proposalEvidence, "pavilion-slice-walking-18-1280.png") });
    await page.waitForTimeout(5000);
    const end = await page.evaluate(() => window.campusStage.projectAgent());
    assert.ok(start && middle && end && Math.hypot(start.x - middle.x, start.y - middle.y) > 5 &&
      Math.hypot(middle.x - end.x, middle.y - end.y) > 5, "the synthetic worker must traverse the sampled route");
    await clickSyntheticWorker(page);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("engineering zone focus fits occupied desk anchors across resize without changing worker focus", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-zone-focus-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await installRoutes(context, output);
    const page = await context.newPage();
    await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?motion=still&occupied=1");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.evaluate(() => window.campusStage.focusAgent(5));
    await page.waitForTimeout(300);
    const workerBefore = await page.evaluate(() => window.campusStage.projectDesk(7));
    assert.ok(workerBefore);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => window.campusStage.focusEngineeringPoint());
    await page.waitForTimeout(300);
    const baselineScale = await page.evaluate(() => [0, 1.15].map(y => window.campusStage.projectPoint(-4.1, y, 5)));
    assert.ok(baselineScale[0] && baselineScale[1]);
    const baselineSpan = Math.hypot(baselineScale[0].x - baselineScale[1].x, baselineScale[0].y - baselineScale[1].y);
    await page.evaluate(() => window.campusStage.focusEngineering());
    const metrics: Record<string, number> = {};
    for (const width of [1280, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(300);
      const points = await page.evaluate(() => [5, 7, 9, 11, 13, 15].map(slot => window.campusStage.projectDesk(slot)));
      assert.ok(points.every(point => point && point.x >= width * .05 && point.x <= width * .95 &&
        point.y >= 40 && point.y <= 760), `zone desk anchors must fit at ${width}px: ${JSON.stringify(points)}`);
      const corners = await page.evaluate(() => [-7, 7].flatMap(x => [3, 9].flatMap(z =>
        [0, 2.2].map(y => window.campusStage.projectPoint(x, y, z)))));
      assert.ok(corners.every(point => point && point.x >= width * .02 && point.x <= width * .98 &&
        point.y >= 16 && point.y <= 784), `zone bounds must fit at ${width}px: ${JSON.stringify(corners)}`);
      const actorScale = await page.evaluate(() => [0, 1.15].map(y => window.campusStage.projectPoint(-4.1, y, 5)));
      assert.ok(actorScale[0] && actorScale[1]);
      metrics[String(width)] = Math.hypot(actorScale[0].x - actorScale[1].x, actorScale[0].y - actorScale[1].y);
      if (evidence) await page.screenshot({ path: join(evidence, `zone-fit-${width}.png`) });
      if (width === 390) await clickSyntheticWorker(page);
    }
    console.log("projected 1.15-unit vertical span in pixels:", { baselineNarrow: baselineSpan, bounded: metrics });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => window.campusStage.setTilt(.5));
    await page.waitForTimeout(300);
    const tiltedCorners = await page.evaluate(() => [-7, 7].flatMap(x => [3, 9].flatMap(z =>
      [0, 2.2].map(y => window.campusStage.projectPoint(x, y, z)))));
    assert.ok(tiltedCorners.every(point => point && point.x >= 0 && point.x <= 390 && point.y >= 0 && point.y <= 800),
      `zone fit must update after tilt: ${JSON.stringify(tiltedCorners)}`);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => window.campusStage.setTilt(0));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.campusStage.focusAgent(5));
    await page.waitForTimeout(300);
    const workerAfter = await page.evaluate(() => window.campusStage.projectDesk(7));
    assert.ok(workerAfter && Math.hypot(workerAfter.x - workerBefore.x, workerAfter.y - workerBefore.y) < 2,
      `zone fit must not change worker focus: ${JSON.stringify({ workerBefore, workerAfter })}`);
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

test("manual input interrupts a spatial zone transition without camera drift", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const output = await mkdtemp(join(tmpdir(), "happymachines-zone-interrupt-"));
  let browser: Browser | undefined;
  try {
    await build({
      configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/living-campus-stage.html" } },
    });
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
    await installRoutes(context, output);
    const page = await context.newPage();
    for (const input of ["wheel", "drag"] as const) {
      await page.goto("http://campus.test/tests/fixtures/living-campus-stage.html?motion=still");
      await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
      await page.waitForTimeout(600);
      const overview = await page.evaluate(() => window.campusStage.projectDesk(0));
      await page.evaluate(() => window.campusStage.focusEngineering());
      await page.waitForTimeout(150);
      const beforeInput = await page.evaluate(() => window.campusStage.projectDesk(0));
      if (input === "wheel") {
        await page.evaluate(() => document.querySelector("canvas")!.dispatchEvent(
          new WheelEvent("wheel", { deltaY: -1, cancelable: true })));
      } else {
        await page.mouse.move(195, 400);
        await page.mouse.down();
        await page.mouse.move(225, 430);
        await page.mouse.up();
      }
      await page.waitForTimeout(100);
      const adjusted = await page.evaluate(() => window.campusStage.projectDesk(0));
      assert.ok(beforeInput && adjusted && Math.hypot(beforeInput.x - adjusted.x, beforeInput.y - adjusted.y) > 2,
        `${input} must actually change the view`);
      await page.waitForTimeout(800);
      const settled = await page.evaluate(() => window.campusStage.projectDesk(0));
      assert.ok(adjusted && settled && Math.hypot(adjusted.x - settled.x, adjusted.y - settled.y) < 2,
        `${input} must interrupt both zone motion and FOV easing: ${JSON.stringify({ adjusted, settled })}`);
      await page.evaluate(() => window.campusStage.fitCampus());
      await page.waitForTimeout(1200);
      const restored = await page.evaluate(() => window.campusStage.projectDesk(0));
      assert.ok(overview && restored && Math.hypot(overview.x - restored.x, overview.y - restored.y) < 2,
        "overview must remain recoverable after zone interruption");
    }
    await context.close();
  } finally {
    await browser?.close();
    await rm(output, { recursive: true, force: true });
  }
});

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
