import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build, type Rollup } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("banner variants remain readable and independently operable in a scrollable stack", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const built = await build({ configFile: false, logLevel: "silent", define: { "process.env.NODE_ENV": JSON.stringify("production") }, build: {
    write: false, cssCodeSplit: false, minify: false,
    lib: { entry: resolve("tests/fixtures/banner-fixture.tsx"), formats: ["iife"], name: "BannerFixture" },
  } }) as Rollup.RollupOutput | Rollup.RollupOutput[];
  const outputs = Array.isArray(built) ? built.flatMap(result => result.output) : built.output;
  const js = outputs.find(item => item.type === "chunk");
  const css = outputs.find(item => item.type === "asset" && item.fileName.endsWith(".css"));
  assert.ok(js && css);
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const width of [320, 1280]) {
      for (const theme of ["light", "dark"]) {
        const page = await browser.newPage({ viewport: { width, height: 600 }, reducedMotion: "reduce" });
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.setContent(`<html data-office-theme="${theme}"><body><div id="root"></div></body></html>`);
        await page.addStyleTag({ content: String(css.source) });
        await page.addScriptTag({ content: js.code });
        await page.locator(".hm-banner").first().waitFor();
        assert.deepEqual(errors, []);
        assert.equal(await page.locator(".hm-banner").count(), 4);
        assert.equal(await page.getByRole("alert").count(), 1);
        assert.equal(await page.getByRole("status").count(), 3);
        for (const variant of ["error", "success", "info", "warning"]) {
          const banner = page.locator(`.hm-banner--${variant}`);
          const button = banner.getByRole("button", { name: `Dismiss ${variant}` });
          await button.scrollIntoViewIfNeeded();
          for (const state of ["normal", "hover", "focus", "disabled"] as const) {
            if (state === "hover") await button.hover();
            if (state === "focus") { await page.mouse.move(0, 0); await button.focus(); }
            const target = state === "disabled" ? banner.getByRole("button", { name: "Unavailable" }) : button;
            const colors = await target.evaluate(element => {
              const style = getComputedStyle(element);
              const container = getComputedStyle(element.closest(".hm-banner")!);
              return { text: style.color, background: style.backgroundColor, surface: container.backgroundColor,
                border: style.borderColor, outline: style.outlineColor, outlineStyle: style.outlineStyle };
            });
            const background = colors.background === "rgba(0, 0, 0, 0)" ? colors.surface : colors.background;
            assert.ok(contrast(colors.text, background) >= 4.5, `${variant} ${state} text: ${JSON.stringify(colors)}`);
            assert.ok(contrast(colors.border, background) >= 3, `${variant} ${state} border: ${JSON.stringify(colors)}`);
            if (state === "focus") {
              assert.notEqual(colors.outlineStyle, "none");
              assert.ok(contrast(colors.outline, colors.surface) >= 3, `${variant} focus outline`);
            }
          }
          const colors = await banner.evaluate(element => {
            const style = getComputedStyle(element);
            return { text: style.color, background: style.backgroundColor, border: style.borderColor };
          });
          assert.ok(contrast(colors.text, colors.background) >= 4.5);
          assert.ok(contrast(colors.border, colors.background) >= 3);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        for (const variant of ["error", "success", "info", "warning"]) {
          await page.getByRole("button", { name: `Dismiss ${variant}` }).focus();
          await page.keyboard.press("Enter");
          assert.equal(await page.locator(`.hm-banner--${variant}`).count(), 0);
        }
        await page.close();
      }
    }
  } finally { await browser.close(); }
});

function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const values = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
    assert.equal(values?.length, 3, `Expected RGB color, got ${color}`);
    const linear = values!.map(value => {
      const channel = value / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
