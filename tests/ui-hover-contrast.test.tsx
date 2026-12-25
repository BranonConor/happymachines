import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import tailwindcss from "@tailwindcss/vite";
import { build, type Rollup } from "vite";

const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("representative polished controls retain text contrast on hover and focus", {
  skip: !existsSync(chrome) && "A local Chromium installation is required", timeout: 120_000,
}, async () => {
  const built = await build({ configFile: false, plugins: [tailwindcss()], logLevel: "silent",
    define: { "process.env.NODE_ENV": JSON.stringify("production") }, build: {
      write: false, cssCodeSplit: false, minify: false,
      lib: { entry: resolve("tests/fixtures/ui-contrast-fixture.tsx"), formats: ["iife"], name: "ContrastFixture" },
    } }) as Rollup.RollupOutput | Rollup.RollupOutput[];
  const outputs = Array.isArray(built) ? built.flatMap(result => result.output) : built.output;
  const js = outputs.find(item => item.type === "chunk");
  const css = outputs.find(item => item.type === "asset" && item.fileName.endsWith(".css"));
  assert.ok(js && css);
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      await page.setContent(`<html data-office-theme="${theme}"><body><div id="root"></div></body></html>`);
      await page.addStyleTag({ content: String(css.source) });
      await page.addScriptTag({ content: js.code });
      await page.getByRole("button", { name: "Primary" }).waitFor();
      const selectors = ["Primary", "Outline", "Secondary", "Ghost", "Other tab", "Settings disclosure",
        "Objective details", "Agent name Agent status", "Agent status", "Changed file", "Asset library link"];
      for (const name of selectors) {
        const target = name.startsWith("Agent ") ? page.locator(".org-person") : page.getByText(name, { exact: true });
        const text = name === "Agent status" ? target.locator("small") : target;
        for (const state of ["normal", "hover", "focus"]) {
          await page.mouse.move(0, 0);
          if (state === "hover") await target.hover();
          if (state === "focus") {
            await target.focus();
            assert.equal(await target.evaluate(element => document.activeElement === element), true, `${name} is focusable`);
          }
          const ratio = await text.evaluate(element => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const context = canvas.getContext("2d")!;
            const layers: Element[] = [];
            for (let node: Element | null = element; node; node = node.parentElement) layers.unshift(node);
            context.fillStyle = "#fff";
            context.fillRect(0, 0, 1, 1);
            for (const node of layers) {
              context.fillStyle = getComputedStyle(node).backgroundColor;
              context.fillRect(0, 0, 1, 1);
            }
            const background = context.getImageData(0, 0, 1, 1).data;
            const bg = [background[0], background[1], background[2]];
            context.fillStyle = getComputedStyle(element).color;
            context.fillRect(0, 0, 1, 1);
            const foreground = context.getImageData(0, 0, 1, 1).data;
            const luminances = [0, 0];
            const colors = [bg, [foreground[0], foreground[1], foreground[2]]];
            for (let color = 0; color < 2; color++) {
              for (let i = 0; i < 3; i++) {
                const channel = colors[color][i] / 255;
                luminances[color] += [0.2126, 0.7152, 0.0722][i] *
                  (channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
              }
            }
            const [a, b] = luminances;
            return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
          });
          assert.ok(ratio >= 4.5, `${theme} ${name} ${state}: ${ratio.toFixed(2)}:1`);
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
});
