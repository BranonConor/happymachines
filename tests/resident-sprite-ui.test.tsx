import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("resident headshots share work without changing authored or fallback pixels", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async () => {
  const bundle = await build({ stdin: { resolveDir: process.cwd(), sourcefile: "resident-fixture.tsx",
    loader: "tsx", contents: `
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { ResidentSprite } from "./agent-inc-live/src/resident-sprite";
      import { drawAgent } from "./agent-inc/game/character-canvas";
      const root = createRoot(document.getElementById("root")!);
      (window as any).show = (characterId?: string, appearance = 0, head = true) => root.render(
        <>{Array.from({ length: 8 }, (_, i) =>
          <ResidentSprite key={i} appearance={appearance} characterId={characterId} front head={head} />)}</>);
      (window as any).reference = (appearance: number, head: boolean) => {
        const source = document.createElement("canvas");
        source.width = 32; source.height = 40;
        const ctx = source.getContext("2d")!;
        drawAgent(ctx, appearance, "idle", "right");
        if (!head) return source.toDataURL();
        const pixels = ctx.getImageData(0, 0, 32, 40).data;
        let left = 32, right = -1, top = 40, bottom = -1;
        for (let y = 0; y < 40; y++) for (let x = 0; x < 32; x++) {
          if (!pixels[(y * 32 + x) * 4 + 3]) continue;
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
        const size = Math.min(32, 40, Math.max(right - left + 1, Math.ceil((bottom - top + 1) * .5)));
        const x = Math.max(0, Math.min(32 - size, Math.round((left + right + 1 - size) / 2)));
        const y = Math.max(0, Math.min(40 - size, top));
        const result = document.createElement("canvas");
        result.width = result.height = 32;
        const crop = result.getContext("2d")!;
        crop.imageSmoothingEnabled = false;
        crop.drawImage(source, x, y, size, size, 0, 0, 32, 32);
        return result.toDataURL();
      };
    ` }, bundle: true, write: false, platform: "browser", format: "iife",
    define: { "process.env.NODE_ENV": '"production"' } });
  const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--disable-gpu"] });
  try {
    const page = await browser.newPage();
    let blockArt = true;
    let loadWarnings = 0;
    page.on("console", message => {
      if (message.type() === "warning" && message.text().includes("Could not load home resident art")) loadWarnings++;
    });
    await page.addInitScript(() => {
      const original = CanvasRenderingContext2D.prototype.getImageData;
      (window as any).readbacks = 0;
      CanvasRenderingContext2D.prototype.getImageData = function (...args) {
        (window as any).readbacks++;
        return original.apply(this, args);
      };
    });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://resident.test") return route.abort();
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
        body: '<div id="root"></div><script src="/fixture.js"></script>' });
      if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname.startsWith("/assets/hd2d/") && blockArt) return route.fulfill({ status: 503 });
      if (url.pathname.startsWith("/assets/hd2d/") && !url.pathname.includes("..") &&
          existsSync(`public${url.pathname}`)) return route.fulfill({ path: `public${url.pathname}` });
      return route.fulfill({ status: 404 });
    });
    await page.goto("http://resident.test/");
    await page.evaluate(() => (window as any).show());
    await page.waitForFunction(() => document.querySelectorAll("canvas").length === 8 &&
      [...document.querySelectorAll("canvas")].every(canvas => canvas.width === 32 && canvas.height === 32));
    const fallback = await page.locator("canvas").first().evaluate(canvas => canvas.toDataURL());
    assert.equal(await page.evaluate(() => (window as any).readbacks), 1, "identical fallback crops are calculated once");
    assert.equal(fallback, await page.evaluate(() => (window as any).reference(0, true)),
      "fallback crop matches the original algorithm");
    await page.evaluate(() => { (window as any).readbacks = 1; });
    await page.evaluate(() => (window as any).show("happymachines.studio-mint"));
    await assertEventually(() => loadWarnings > 0);
    assert.ok(await page.locator("canvas").evaluateAll((canvases, expected) =>
      canvases.every(canvas => canvas.toDataURL() === expected), fallback), "failed art retains the fallback");
    blockArt = false;
    await page.evaluate(() => (window as any).show(undefined, 1));
    const retryInterim = await page.evaluate(() => (window as any).reference(1, true));
    await page.waitForFunction(expected =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() === expected), retryInterim);
    await page.evaluate(() => { (window as any).readbacks = 1; });
    await page.evaluate(() => (window as any).show("happymachines.studio-mint"));
    await page.waitForFunction(previous =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() !== previous), fallback);
    const authored = await page.locator("canvas").first().evaluate(canvas => canvas.toDataURL());
    assert.notEqual(authored, fallback);
    assert.equal(await page.evaluate(() => (window as any).readbacks), 2, "identical authored crops are calculated once");
    await page.evaluate(() => (window as any).show());
    await page.waitForFunction(expected =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() === expected), fallback);
    await page.evaluate(() => (window as any).show("happymachines.studio-mint"));
    await page.waitForFunction(expected =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() === expected), authored);
    assert.equal(await page.evaluate(() => (window as any).readbacks), 2, "switching back reuses exact pixels");
    await page.evaluate(() => (window as any).show(undefined, 1));
    const other = await page.evaluate(() => (window as any).reference(1, true));
    await page.waitForFunction(expected =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() === expected), other);
    assert.notEqual(other, fallback, "different legacy appearances remain distinct");
    await page.evaluate(() => (window as any).show(undefined, 0, false));
    const full = await page.evaluate(() => (window as any).reference(0, false));
    await page.waitForFunction(expected =>
      [...document.querySelectorAll("canvas")].every(canvas => canvas.toDataURL() === expected), full);
  } finally {
    await browser.close();
  }
});

async function assertEventually(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail("Expected resident art failure was not reported");
}
