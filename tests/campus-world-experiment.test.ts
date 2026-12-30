import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { execFileSync } from "node:child_process";

const output = process.env.HM_WORLD_EXPERIMENT_OUTPUT;
const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("isolated world renders and controls work without provider or production imports", {
  skip: !output ? "Set HM_WORLD_EXPERIMENT_OUTPUT to a dedicated empty output directory" :
    !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 300_000,
}, async () => {
  assert.ok(output);
  const root = resolve(output);
  assert.deepEqual(await readdir(root), [], "The dedicated output directory must already exist and be empty");
  await build({ configFile: false, publicDir: false, logLevel: "silent", base: "./",
    build: { outDir: root, emptyOutDir: false, rollupOptions: { input: "tests/fixtures/campus-world-experiment/index.html" } } });
  const pageRoot = join(root, "tests/fixtures/campus-world-experiment");
  await mkdir(pageRoot, { recursive: true });
  await copyFile("public/assets/hd2d/happymachines-assets/candidates/plants/campus-pixellab-landmark-tree-review-01.png", join(pageRoot, "tree.png"));
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png", join(pageRoot, "actor.png"));
  const artRoot = join(root, "art");
  execFileSync(process.execPath, [".local/tools/pxl/bin/pxl.js", "build", "art-src/campus-world-materials.px.js", "--out", artRoot, "--no-preview"], { stdio: "pipe" });
  for (const name of ["world-stone", "world-timber", "world-roof", "world-ground", "world-plant"]) {
    await copyFile(join(artRoot, "sprites", `${name}.png`), join(pageRoot, `${name}.png`));
  }
  for (const index of [0, 1, 2, 3, 9, 13]) {
    await copyFile(`tests/fixtures/campus-world-experiment/review-assets/landscape-${index}.png`, join(pageRoot, `landscape-${index}.png`));
  }
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  let testFailure: unknown;
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    const blocked: string[] = [];
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://experiment.test" || route.request().method() !== "GET") {
        blocked.push(route.request().url()); return route.abort();
      }
      const file = resolve(root, `.${url.pathname}`);
      if (!file.startsWith(`${root}/`)) return route.abort();
      if (!existsSync(file)) return route.fulfill({ status: 404, body: "Not found" });
      return route.fulfill({ contentType: ({ ".html": "text/html", ".js": "text/javascript", ".png": "image/png" } as Record<string, string>)[extname(file)] ?? "application/octet-stream", body: await readFile(file) });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto("http://experiment.test/tests/fixtures/campus-world-experiment/index.html");
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    await page.waitForFunction(() => !!document.documentElement.dataset.walkerPosition);
    const initialWalkerPosition = await page.locator("html").getAttribute("data-walker-position");
    await page.waitForFunction(initial => document.documentElement.dataset.walkerPosition !== initial, initialWalkerPosition);
    await page.mouse.click(876, 305);
    assert.match(await page.locator("#selection").innerText(), /worker-7/);
    await page.getByLabel("Select worker").focus();
    assert.equal(await page.getByLabel("Select worker").evaluate(node => document.activeElement === node), true);
    await page.getByLabel("Select worker").selectOption("worker-1");
    assert.match(await page.locator("#selection").innerText(), /worker-1/);
    await page.getByLabel("Select worker").selectOption("");
    await page.setViewportSize({ width: 390, height: 800 });
    await page.reload();
    await page.locator("html[data-ready='true']").waitFor({ timeout: 45_000 });
    assert.equal(await page.locator("html").getAttribute("data-focus"), "workshop");
    await page.screenshot({ path: join(root, "initial-390.png") });
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      if (!await page.locator("#settings").evaluate(node => (node as HTMLDetailsElement).open)) {
        await page.getByText("View and worker controls").click();
      }
      await page.getByRole("button", { name: "Reset view" }).click();
      assert.equal(await page.locator("html").getAttribute("data-focus"), "campus");
      for (const mode of ["day", "golden", "evening"]) {
        if (!await page.locator("#settings").evaluate(node => (node as HTMLDetailsElement).open)) await page.getByText("View and worker controls").click();
        await page.getByRole("button", { name: mode === "golden" ? "Golden hour" : mode === "day" ? "Day" : "Evening" }).click();
        assert.equal(await page.locator("html").getAttribute("data-light"), mode);
        if (width === 390) await page.getByText("View and worker controls").click();
        await page.waitForTimeout(300);
        await page.screenshot({ path: join(root, `${mode}-${width}.png`) });
      }
      if (width === 390) await page.getByText("View and worker controls").click();
      await page.getByRole("button", { name: "Reset view" }).click();
      for (const focus of ["Workshop", "Garden", "Studio"]) {
        if (!await page.locator("#settings").evaluate(node => (node as HTMLDetailsElement).open)) await page.getByText("View and worker controls").click();
        await page.getByRole("button", { name: focus }).click();
        assert.equal(await page.locator("html").getAttribute("data-focus"), focus.toLowerCase());
        if (width === 390) await page.getByText("View and worker controls").click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(root, `${focus.toLowerCase()}-${width}.png`) });
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
    await page.goto("about:blank");
    await context.close();
  } catch (error) {
    testFailure = error;
  } finally {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const closed = await Promise.race([browser.close().then(() => true),
      new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 10_000); })]);
    if (timer) clearTimeout(timer);
    if (!closed && testFailure) throw new AggregateError([testFailure, new Error("Chromium did not close")], "Renderer check and browser cleanup both failed");
    assert.ok(closed, "Chromium must close after the isolated renderer check");
  }
  if (testFailure) throw testFailure;
});
