import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";

declare global {
  interface Window {
    syntheticApartmentFeed: { onmessage: (event: { data: string }) => void };
    syntheticSparkTrace: { enabled: boolean; draws: { head: number; direction: number }[]; changedPixels: number | null; samples: number };
  }
}

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

test("visual time preview changes the real scene without changing actor work", {
  skip: !existsSync(chrome) && "A local Chromium installation is required",
}, async t => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent" });
  const now = Date.now();
  const agents = Array.from({ length: 4 }, (_, index) => ({
    id: `agent-${index}`, personaId: `persona-${index}`, assignmentId: `assignment-${index}`, sessionId: `session-${index}`,
    deskIndex: index, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
    createdAt: now, updatedAt: now, idleSince: now, phase: index === 3 ? "thinking" : "idle", activity: "Available", messages: [],
  }));
  const fixture = { schemaVersion: 43, revision: 1, workspace: "/tmp/fixture", connected: true, error: null, agents,
    personas: agents.map((agent, index) => ({ id: agent.personaId, name: `Agent ${index}`, artId: index,
      createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] })),
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [] };
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    for (const { width, colorScheme } of [
      { width: 1280, colorScheme: "light" as const }, { width: 390, colorScheme: "dark" as const },
    ]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce", colorScheme });
    const page = await context.newPage();
    const errors: string[] = [], mutations: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error" && /shader|webglprogram/i.test(message.text())) errors.push(message.text()); });
    await page.addInitScript({ content: `if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
      window.syntheticSparkTrace = { enabled: false, draws: [], changedPixels: null, samples: 0 };
      const drawArrays = WebGL2RenderingContext.prototype.drawArrays;
      WebGL2RenderingContext.prototype.drawArrays = function(mode, first, count) {
        if (window.syntheticSparkTrace.enabled && mode === this.POINTS) {
          const program = this.getParameter(this.CURRENT_PROGRAM);
          const head = program && this.getUniformLocation(program, "head");
          const direction = program && this.getUniformLocation(program, "direction");
          if (head && direction) {
            const value = this.getUniform(program, head);
            window.syntheticSparkTrace.draws.push({ head: value, direction: this.getUniform(program, direction) });
            if (value > .25 && value < .75 && window.syntheticSparkTrace.samples < 15 && !window.syntheticSparkTrace.changedPixels) {
              const width = this.drawingBufferWidth, height = this.drawingBufferHeight;
              const before = new Uint8Array(width * height * 4), after = new Uint8Array(width * height * 4);
              this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, before);
              drawArrays.call(this, mode, first, count);
              this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, after);
              let changed = 0;
              for (let i = 0; i < before.length; i += 4) {
                if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) changed++;
              }
              window.syntheticSparkTrace.samples++;
              window.syntheticSparkTrace.changedPixels = changed;
              return;
            }
          }
        }
        return drawArrays.call(this, mode, first, count);
      };
      window.EventSource = class { onmessage = null; constructor() { window.syntheticApartmentFeed = this; }
        addEventListener() {} close() {} };` });
    await page.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      if (url.hostname !== "apartment.test") return route.abort();
      if (request.method() !== "GET") mutations.push(url.pathname);
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html",
        body: '<link rel="icon" href="data:,"><div id="root"></div><script src="/office.js"></script>' });
      if (url.pathname === "/office.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/api/state") return route.fulfill({ json: fixture });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
      if ((url.pathname.startsWith("/assets/hd2d/") || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/brand/")) &&
        !url.pathname.includes("..") && existsSync(`public${url.pathname}`)) return route.fulfill({ path: `public${url.pathname}` });
      return route.fulfill({ status: 404, body: url.pathname });
    });
    const clockAt = (hour: number, minute: number, dayOffset = 0) => {
      const time = new Date(now);
      time.setDate(time.getDate() + dayOffset);
      time.setHours(hour, minute, 0, 0);
      return time;
    };
    await page.clock.setFixedTime(clockAt(16, 59));
    await page.goto("http://apartment.test/");
    await page.addStyleTag({ content: ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
      "agent-inc-live/overview.css", "agent-inc-live/controls.css", "agent-inc-live/design-system.css",
      "agent-inc-live/src/organization.css"].map(file => readFileSync(file, "utf8")).join("\n") });
    await page.addStyleTag({ content: ".time-slider [data-base-ui-slider-control]{display:flex;width:100%;height:32px}.time-slider [data-slot=slider-track]{flex:1;height:4px}" });
    if (process.env.HM_APARTMENT_SCREENSHOTS && existsSync("dist/assets")) {
      const stylesheet = readdirSync("dist/assets").find(file => /^index-.*\.css$/.test(file));
      if (stylesheet) await page.addStyleTag({ content: readFileSync(`dist/assets/${stylesheet}`, "utf8") });
    }
    const canvas = page.locator(".world-canvas");
    await canvas.waitFor();
    const renderer = await canvas.evaluate(element => {
      const gl = (element as HTMLCanvasElement).getContext("webgl2");
      const extension = gl?.getExtension("WEBGL_debug_renderer_info");
      return extension ? gl?.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
    });
    assert.ok(renderer, "a real WebGL renderer is available");
    const position = (index: number) => page.getByRole("button", { name: `Chat with Agent ${index} at desk ${index + 1}` })
      .evaluate(element => ({ x: parseFloat((element.parentElement as HTMLElement).style.left),
        y: parseFloat((element.parentElement as HTMLElement).style.top) }));
    await page.waitForFunction(() => {
      const target = document.querySelector<HTMLElement>('[data-agent-desk="0"]')?.parentElement;
      return !!target && !target.hidden && !!target.style.left;
    });
    const beforeShift = await position(0);
    await page.clock.setFixedTime(clockAt(17, 0));
    await page.waitForTimeout(500);
    const afterShift = await position(0);
    assert.ok(Math.hypot(beforeShift.x - afterShift.x, beforeShift.y - afterShift.y) > 20,
      "the real 17:00 shift moves the idle actor home");
    await page.clock.setFixedTime(clockAt(7, 59, 1));
    await page.waitForTimeout(500);
    const beforeMorning = await position(0);
    assert.ok(Math.hypot(beforeMorning.x - afterShift.x, beforeMorning.y - afterShift.y) < 3,
      "the actor remains at home at 07:59");
    await page.clock.setFixedTime(clockAt(8, 0, 1));
    await page.waitForTimeout(500);
    const afterMorning = await position(0);
    assert.ok(Math.hypot(beforeMorning.x - afterMorning.x, beforeMorning.y - afterMorning.y) > 20,
      "the real 08:00 shift returns the idle actor to the office");
    await page.clock.setFixedTime(clockAt(16, 59));
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Office time settings/ }).click();
    assert.equal(await page.locator(".time-popover").count(), 1, await page.locator("body").innerText());
    const slider = page.getByRole("slider", { name: "Time of day" });
    await slider.focus();
    await page.keyboard.press("Home");
    for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
    const daytime = await position(0), working = await position(3);
    await page.keyboard.press("End");
    await page.waitForTimeout(500);
    const nighttime = await position(0), workingAtNight = await position(3);
    assert.ok(Math.hypot(daytime.x - nighttime.x, daytime.y - nighttime.y) > 20,
      `idle actor moves to its home: ${JSON.stringify({ daytime, nighttime, value: await slider.getAttribute("aria-valuenow") })}`);
    assert.ok(Math.hypot(working.x - workingAtNight.x, working.y - workingAtNight.y) < 3, "working actor remains in the office");
    const recalled = { ...fixture, revision: 2, agents: agents.map((agent, index) =>
      index === 0 ? { ...agent, phase: "thinking" } : agent) };
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), recalled);
    await page.waitForTimeout(500);
    const afterRecall = await position(0);
    assert.ok(Math.hypot(daytime.x - afterRecall.x, daytime.y - afterRecall.y) <
      Math.hypot(daytime.x - nighttime.x, daytime.y - nighttime.y) * .1,
      `starting work recalls the visual actor: ${JSON.stringify({ daytime, nighttime, afterRecall })}`);
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }),
      { ...fixture, revision: 3 });
    await page.waitForTimeout(500);
    await page.keyboard.press("Home");
    for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
    const returned = await position(0);
    assert.ok(Math.hypot(daytime.x - returned.x, daytime.y - returned.y) <
      Math.hypot(nighttime.x - returned.x, nighttime.y - returned.y) * .25,
    `scrubbing back restores the actor to the office: ${JSON.stringify({ daytime, nighttime, returned })}`);
    await page.keyboard.press("End");
    await page.waitForTimeout(500);
    if (width === 1280) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => { window.syntheticSparkTrace.enabled = true; window.syntheticSparkTrace.draws = []; });
      await page.keyboard.press("Home");
      for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(400);
      const inFlight = await position(0);
      assert.ok(Math.hypot(nighttime.x - inFlight.x, nighttime.y - inFlight.y) > 3, "the actor travels on the scene path");
      assert.ok(Math.hypot(daytime.x - inFlight.x, daytime.y - inFlight.y) > 3, "travel is not an instantaneous jump");
      assert.ok(await page.evaluate(() => window.syntheticSparkTrace.draws.some(draw => draw.direction === -1 && draw.head > 0 && draw.head < 1)),
        "the GPU draws a moving spark toward the office");
      await page.waitForFunction(() => !!window.syntheticSparkTrace.changedPixels || window.syntheticSparkTrace.samples >= 15);
      assert.ok(await page.evaluate(() => (window.syntheticSparkTrace.changedPixels ?? 0) > 0),
        "the spark changes rendered pixels, not just draw calls");
      if (process.env.HM_APARTMENT_SCREENSHOTS) {
        await page.locator(".time-popover").evaluate(element => {
          (element as HTMLElement).style.setProperty("transition", "none", "important");
          (element as HTMLElement).style.setProperty("opacity", "0", "important");
        });
        await page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
        await page.screenshot({ path: `${process.env.HM_APARTMENT_SCREENSHOTS}/apartment-lightning-${width}-${colorScheme}.png` });
        await page.locator(".time-popover").evaluate(element => {
          (element as HTMLElement).style.removeProperty("opacity");
          (element as HTMLElement).style.removeProperty("transition");
        });
      }
      await page.evaluate(() => { window.syntheticSparkTrace.draws = []; });
      await page.keyboard.press("End");
      await page.waitForTimeout(700);
      const reversed = await position(0);
      assert.ok(Math.hypot(nighttime.x - reversed.x, nighttime.y - reversed.y) <
        Math.hypot(nighttime.x - inFlight.x, nighttime.y - inFlight.y), "scrubbing reverses an in-flight commute");
      assert.ok(await page.evaluate(() => window.syntheticSparkTrace.draws.some(draw => draw.direction === 1)),
        "the spark reverses along with the actor");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(200);
      await page.evaluate(() => { window.syntheticSparkTrace.draws = []; });
      await page.keyboard.press("Home");
      for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => window.syntheticSparkTrace.draws.length), 0, "reduced motion suppresses sparks");
      await page.evaluate(() => { window.syntheticSparkTrace.enabled = false; });
      await page.keyboard.press("End");
      await page.waitForTimeout(200);
    }
    await page.keyboard.press("Escape");
    const box = await canvas.boundingBox();
    assert.ok(box);
    if (width <= 540) {
      const control = await page.locator(".camera-tilt-control").boundingBox();
      assert.ok(control && control.x + control.width <= box.x, "camera control occupies a separate scene gutter");
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 900);
    const distance = Math.min(300, box.width * .4);
    for (let index = 0; index < Math.ceil(650 / distance); index++) {
      await page.mouse.move(box.x + box.width / 2 - distance / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + distance / 2, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
    }
    await page.waitForTimeout(600);
    if (process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({ path: `${process.env.HM_APARTMENT_SCREENSHOTS}/apartment-${width}-${colorScheme}.png` });
    assert.equal(await page.locator(".agent-home").count(), 0);
    const manyAgents = Array.from({ length: 16 }, (_, index) => ({ ...agents[0], id: `agent-${index}`,
      personaId: `persona-${index}`, sessionId: `session-${index}`, deskIndex: index }));
    const crowded = { ...fixture, revision: 4, agents: manyAgents,
      personas: manyAgents.map((agent, index) => ({ ...fixture.personas[0], id: agent.personaId,
        name: `Agent ${index}`, artId: index })) };
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), crowded);
    await page.waitForFunction(() => document.querySelectorAll(".keyboard-agent-actions").length === 16);
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".keyboard-agent-actions:not([hidden])").count(), 16);
    assert.equal(await page.locator(".world-canvas").count(), 1);
    const frameP95 = await page.evaluate<number>(`new Promise(resolve => {
      const samples = []; let previous = 0;
      const frame = now => {
        if (previous) samples.push(now - previous);
        previous = now;
        if (samples.length < 30) requestAnimationFrame(frame);
        else resolve(samples.sort((a, b) => a - b)[Math.floor(samples.length * .95)]);
      };
      requestAnimationFrame(frame);
    })`);
    t.diagnostic(`${width}px ${colorScheme}: renderer ${renderer}; 16-agent frame interval p95 ${frameP95.toFixed(1)} ms`);
    assert.ok(frameP95 < 200, "the populated synthetic scene remains responsive");
    if (process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({
      path: `${process.env.HM_APARTMENT_SCREENSHOTS}/apartment-many-${width}-${colorScheme}.png` });
    assert.deepEqual(mutations, []);
    assert.deepEqual(errors, []);
    await context.close();
    }
  } finally { await browser.close(); }
});
