import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { ACTIVE_ENVIRONMENT_KEY } from "../agent-inc/game/environment-catalog-keys";
import { loadEnvironmentPacks } from "../agent-inc/game/environment-packs";

declare global {
  interface Window {
    syntheticApartmentFeed: { onmessage: (event: { data: string }) => void };
    syntheticSparkTrace: { enabled: boolean; draws: { head: number; direction: number }[]; changedPixels: number | null; samples: number };
    commuteFrameIntervals: number[];
    commuteWireCounts: number[];
    commuteSparkCounts: number[];
    syntheticAgentMeshes: { figure: { visible: boolean }; backing: { visible: boolean };
      shadow: { visible: boolean }; requestedCharacterDefinitionId: string;
      authoredArt?: { idle: { left: { addEventListener: (type: string, listener: () => void) => void } } } }[];
    syntheticDisposedCount: number;
    syntheticProgramLinks: number;
    syntheticSun: { actual: number; expected: number };
    syntheticScreens: () => { mapped: boolean; emissive: number; glow: number; halo: boolean }[];
    syntheticSign: { texture: { version: number; image: HTMLCanvasElement };
      animate: (time: number, reducedMotion: boolean) => void } | null;
    syntheticGrounding: (index: number) => { distance: number; spritePixels: number; shadowPixels: number };
    syntheticFrameOverride?: { facing: "left" | "right" | "away" | "front"; frame: number | null };
    syntheticRenderer: { info: { render: { calls: number; triangles: number } } };
    syntheticRooms: Map<number, { wire: { visible: boolean }; spark: { visible: boolean }; group: { visible: boolean;
      position: { x: number; z: number }; children: {
      geometry?: { type: string; index: { count: number } | null }; castShadow: boolean; receiveShadow: boolean;
    }[] } }>;
  }
}

const chrome = process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();

for (const campusMode of [false, true]) test(
  `visual time preview changes the ${campusMode ? "campus" : "office"} scene without changing actor work`, {
  skip: "The legacy office and campus are no longer selectable in the live app; Living Company has separate scene coverage.",
}, async t => {
  const bundle = await build({ entryPoints: ["agent-inc-live/src/office.tsx"], bundle: true, write: false,
    platform: "browser", format: "iife", loader: { ".css": "empty" },
    define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent",
    plugins: [{ name: "observe-agent-visibility", setup(plugin) {
      if (campusMode) {
        plugin.onLoad({ filter: /agent-inc\/game\/environment-catalog\.ts$/ }, args => {
          const source = readFileSync(args.path, "utf8");
          const glob = /import\.meta\.glob<string>\([^;]+\);/g;
          assert.equal([...source.matchAll(glob)].length, 2);
          return { contents: source.replace(glob, "{};"), loader: "ts",
            resolveDir: args.path.slice(0, args.path.lastIndexOf("/")) };
        });
      }
      plugin.onLoad({ filter: /agent-inc\/game\/world\.ts$/ }, args => {
        const source = readFileSync(process.env.HM_SCENE_WORLD_SOURCE ?? args.path, "utf8");
        const marker = "const agentMeshes = simulation.agents.map((agent) => makeAgentModel(agent.id));";
        assert.ok(source.includes(marker));
        const rendererMarker = 'const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });';
        const roomMarker = "apartmentRooms.set(slot, { group, home, path, wire, spark });";
        const sunMarker = "ambient.color.setHex(light.skyColor)";
        const groundingMarker = "const focusedAgent = focusIndex === null ? undefined : simulation.agents[focusIndex];";
        const frameMarker = "if (frame !== (model.figure.material as THREE.MeshStandardMaterial).map) {";
        const sceneStateMarker = "let lastLightingUpdate = -Infinity;";
        assert.ok(source.includes(rendererMarker));
        assert.ok(source.includes(roomMarker));
        assert.ok(source.includes(sunMarker));
        assert.ok(source.includes(groundingMarker));
        assert.ok(source.includes(frameMarker));
        assert.ok(source.includes(sceneStateMarker));
        return { contents: source.replace(marker, `${marker}\nObject.assign(window, { syntheticAgentMeshes: agentMeshes });`)
          .replace(rendererMarker, `${rendererMarker}\nObject.assign(window, { syntheticRenderer: renderer });`)
          .replace(roomMarker, `${roomMarker}\nObject.assign(window, { syntheticRooms: apartmentRooms });`)
          .replace(sceneStateMarker, `${sceneStateMarker}
            Object.assign(window, {
              syntheticSign: signMascot,
              syntheticScreens: () => monitorScreens.map((screen, index) => ({
                mapped: !!screen?.material.map, emissive: screen?.material.emissiveIntensity ?? 0,
                glow: screenGlows[index].intensity, halo: !!monitorHalos[index]?.visible
              }))
            });`)
          .replace("const frame = faceFront ? authored.front!", "let frame = faceFront ? authored.front!")
          .replace(frameMarker, `if (index === 0 && window.syntheticFrameOverride && authored) {
            const { facing, frame: frameIndex } = window.syntheticFrameOverride;
            const override = facing === "front" ? authored.front :
              frameIndex === null ? authored.idle[facing] : authored.walking[facing]?.frames[frameIndex];
            if (!override) throw new Error("Missing synthetic grounding frame.");
            frame = override;
          }\n${frameMarker}`)
          .replace(sunMarker, `Object.assign(window, { syntheticSun: { actual: sunlight.position.y,
            expected: THREE.MathUtils.lerp(light.sunY, environment.lightingRig.sun.nightPosition[1], moonShare) } });\n${sunMarker}`)
          .replace(groundingMarker, `window.syntheticGrounding = (index) => {
            const model = agentMeshes[index], objects = scene.children.map(object => [object, object.visible]);
            const previousMaterial = model.figure.material, previousBacking = model.backing.visible;
            const material = new THREE.MeshBasicMaterial({ map: previousMaterial.map, transparent: true, alphaTest: .5, side: THREE.DoubleSide });
            const gl = renderer.getContext(), width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
            const sprite = new Uint8Array(width * height * 4), shadow = new Uint8Array(width * height * 4);
            try {
              scene.children.forEach(object => { object.visible = object === model.group; });
              model.group.visible = model.figure.visible = true; model.backing.visible = false; model.figure.material = material;
              renderer.render(scene, camera); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, sprite);
              scene.children.forEach(object => { object.visible = object === model.shadow; });
              model.shadow.visible = true;
              renderer.render(scene, camera); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, shadow);
              let bottom = height, spritePixels = 0, shadowPixels = 0;
              for (let i = 0; i < width * height; i++) {
                if (sprite[i * 4 + 3] > 128) { spritePixels++; bottom = Math.min(bottom, Math.floor(i / width)); }
                if (shadow[i * 4 + 3] > 8) shadowPixels++;
              }
              let distance = Infinity;
              for (let y = bottom; y <= Math.min(height - 1, bottom + 1); y++) for (let x = 0; x < width; x++) {
                if (sprite[(y * width + x) * 4 + 3] <= 128) continue;
                for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
                  const sx = x + dx, sy = y + dy;
                  if (sx >= 0 && sx < width && sy >= 0 && sy < height && shadow[(sy * width + sx) * 4 + 3] > 8)
                    distance = Math.min(distance, Math.hypot(dx, dy));
                }
              }
              return { distance, spritePixels, shadowPixels };
            } finally {
              objects.forEach(([object, visible]) => { object.visible = visible; });
              model.figure.material = previousMaterial; model.backing.visible = previousBacking; material.dispose();
            }
          };\n${groundingMarker}`),
          loader: "ts", resolveDir: args.path.slice(0, args.path.lastIndexOf("/")) };
      });
    } }] });
  if (process.env.HM_SCENE_BUNDLE) writeFileSync(process.env.HM_SCENE_BUNDLE, bundle.outputFiles[0].text);
  const now = Date.now();
  // Keep the idle fixture at its desk while the clock is scrubbed, rather than starting an unrelated break.
  const agents = Array.from({ length: 4 }, (_, index) => ({
    id: `agent-${index}`, personaId: `persona-${index}`, assignmentId: `assignment-${index}`, sessionId: `session-${index}`,
    deskIndex: index, archived: false, workspace: "/tmp/fixture", workspaceKind: "scratch",
    createdAt: now, updatedAt: now, idleSince: now + 7 * 86400_000,
    phase: index === 3 ? "thinking" : "idle", activity: "Available", messages: [],
  }));
  const fixture = { schemaVersion: 43, revision: 1, workspace: "/tmp/fixture", connected: true, error: null, agents,
    personas: agents.map((agent, index) => ({ id: agent.personaId, name: `Agent ${index}`, artId: index,
      ...(index === 0 ? { characterDefinitionId: "happymachines.studio-mint" } : {}),
      createdAt: now, updatedAt: now, setupCompleted: true,
      profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [] })),
    assignments: [], progression: [], projects: [], meetings: [], worktrees: [] };
  const campus = campusMode ? loadEnvironmentPacks([{
    fileName: "happymachines.campus.json",
    content: readFileSync("agent-inc/game/environments/happymachines.campus.json", "utf8"),
  }])[0] : undefined;
  const hardware = process.env.HM_APARTMENT_HARDWARE === "1";
  if (hardware) assert.ok(existsSync("dist/assets"), "build the production styles before hardware profiling");
  const browser = await chromium.launch({ executablePath: chrome, headless: !hardware,
    args: hardware ? ["--enable-gpu"] : [] });
  try {
    for (const { width, colorScheme } of [
      { width: 1280, colorScheme: "light" as const }, { width: 390, colorScheme: "dark" as const },
    ]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: "reduce", colorScheme });
    const page = await context.newPage();
    const errors: string[] = [], mutations: string[] = [];
    let releaseMint = () => {};
    const mintGate = new Promise<void>(resolve => { releaseMint = resolve; });
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && /shader|webglprogram/i.test(message.text()) ||
        message.type() === "warning" && /No safe visual commute route/.test(message.text())) errors.push(message.text());
    });
    await page.addInitScript({ content: `if (!crypto.randomUUID) crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
      ${campusMode
        ? `localStorage.setItem(${JSON.stringify(ACTIVE_ENVIRONMENT_KEY)}, "happymachines.campus");` : ""}
      window.syntheticSparkTrace = { enabled: false, draws: [], changedPixels: null, samples: 0 };
      window.syntheticProgramLinks = 0;
      const linkProgram = WebGL2RenderingContext.prototype.linkProgram;
      WebGL2RenderingContext.prototype.linkProgram = function(program) {
        window.syntheticProgramLinks++;
        return linkProgram.call(this, program);
      };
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
      if (campus && url.pathname === "/api/environment-packs" && url.searchParams.get("id") === campus.id)
        return route.fulfill({ json: { environment: campus } });
      if (url.pathname === "/api/search-capability") return route.fulfill({ json: { available: false, reason: "Synthetic fixture" } });
      if (width === 1280 && url.pathname.includes("teammate-mint-work-typing-review-01.png")) {
        return mintGate.then(() => route.fulfill({ path: `public${url.pathname}` }));
      }
      if (width === 1280 && url.pathname.includes("teammate-blue-jacket-8dir-review-01.png")) return route.abort();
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
    await page.goto("http://apartment.test/", { waitUntil: "domcontentloaded" });
    await page.addStyleTag({ content: ["agent-inc/app/styles.css", "agent-inc-live/live.css", "agent-inc-live/sdk-chat.css",
      "agent-inc-live/overview.css", "agent-inc-live/controls.css", "agent-inc-live/design-system.css",
      "agent-inc-live/src/organization.css"].map(file => readFileSync(file, "utf8")).join("\n") });
    await page.addStyleTag({ content: ".time-slider [data-base-ui-slider-control]{display:flex;width:100%;height:32px}.time-slider [data-slot=slider-track]{flex:1;height:4px}.time-popover [data-slot=switch]{display:inline-flex;width:32px;height:18.4px}" });
    if ((process.env.HM_APARTMENT_SCREENSHOTS || hardware) && existsSync("dist/assets")) {
      const stylesheet = readdirSync("dist/assets").find(file => /^index-.*\.css$/.test(file));
      if (stylesheet) await page.addStyleTag({ content: readFileSync(`dist/assets/${stylesheet}`, "utf8") });
    }
    const canvas = page.locator(".world-canvas");
    await canvas.waitFor();
    if (campus) await page.getByText("HappyMachines Campus", { exact: true }).waitFor();
    if (width === 1280) {
      await page.waitForFunction(() => window.syntheticAgentMeshes?.[0]?.requestedCharacterDefinitionId === "happymachines.studio-mint");
      assert.equal(await page.evaluate(() => window.syntheticAgentMeshes[0].figure.visible), false, "old sprite is hidden while official art loads");
      assert.equal(await page.evaluate(() => window.syntheticAgentMeshes[0].backing.visible), false);
      releaseMint();
      await page.waitForFunction(() => window.syntheticAgentMeshes[0].figure.visible);
    }
    await page.getByRole("button", { name: /Office time settings/ }).click();
    await page.getByRole("switch", { name: "Use real time" }).click();
    await page.keyboard.press("Escape");
    const renderer = await canvas.evaluate(element => {
      const gl = (element as HTMLCanvasElement).getContext("webgl2");
      const extension = gl?.getExtension("WEBGL_debug_renderer_info");
      return extension ? gl?.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
    });
    assert.ok(renderer, "a real WebGL renderer is available");
    if (hardware) assert.doesNotMatch(renderer, /swiftshader|llvmpipe|software rasterizer/i);
    await page.waitForFunction(() => window.syntheticScreens?.()[3]?.emissive === 1.25);
    const screens = await page.evaluate(() => window.syntheticScreens());
    assert.ok(screens.slice(0, 3).every(screen => !screen.mapped && !screen.emissive && !screen.glow && !screen.halo),
      `idle screens are off: ${JSON.stringify(screens)}`);
    assert.ok(screens[3].mapped && screens[3].emissive > 1 && screens[3].glow > 0 && screens[3].halo,
      `working screen emits light: ${JSON.stringify(screens[3])}`);
    assert.ok(await page.evaluate(() => !!window.syntheticSign), "the office sign is present");
    if (!campus) {
      const signFrames = await page.evaluate(() => {
        const sign = window.syntheticSign!;
        sign.animate(0, true);
        const still = sign.texture.image.toDataURL();
        const version = sign.texture.version;
        sign.animate(1, true);
        const reducedVersion = sign.texture.version;
        sign.animate(6.8 * .3, false);
        const animated = sign.texture.image.toDataURL();
        sign.animate(2, true);
        return { still, version, reducedVersion, animated, returned: sign.texture.image.toDataURL() };
      });
      assert.equal(signFrames.version, signFrames.reducedVersion, "reduced motion does not redraw the static sign");
      assert.notEqual(signFrames.still, signFrames.animated, "the star visibly animates");
      assert.equal(signFrames.still, signFrames.returned, "reduced motion restores the exact still pose");
    }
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
    assert.deepEqual(await page.evaluate(() => window.syntheticSun.actual), await page.evaluate(() => window.syntheticSun.expected),
      "daylight uses the authored dynamic sun height without a fixed overhead clamp");
    if (width === 1280) {
      await page.keyboard.press("Escape");
      const tilt = page.getByRole("slider", { name: "Camera tilt" });
      const originalTilt = Number(await tilt.getAttribute("aria-valuenow"));
      await page.emulateMedia({ reducedMotion: "no-preference" });
      for (const key of ["Home", "End"]) {
        await tilt.focus();
        await page.keyboard.press(key);
        await page.waitForTimeout(150);
        if (key === "End" && process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({
          path: `${process.env.HM_APARTMENT_SCREENSHOTS}/morning-tilt-${width}-${colorScheme}.png` });
        for (const index of [0, 1, 3]) {
          const contact = await page.evaluate(index => window.syntheticGrounding(index), index);
          assert.ok(contact.spritePixels > 0 && contact.shadowPixels > 0 && contact.distance <= 1,
            `${key} tilt, sprite ${index} visibly touches its shadow: ${JSON.stringify(contact)}`);
        }
        for (const facing of ["left", "right", "away", "front"] as const) {
          for (const frame of facing === "front" ? [null] : [null, 0, 7]) {
            await page.evaluate(value => { window.syntheticFrameOverride = value; }, { facing, frame });
            await page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
            const contact = await page.evaluate(() => window.syntheticGrounding(0));
            assert.ok(contact.spritePixels > 0 && contact.shadowPixels > 0 && contact.distance <= 1,
              `${key} tilt, ${facing} frame ${frame} touches its shadow: ${JSON.stringify(contact)}`);
          }
        }
      }
      await page.evaluate(() => { delete window.syntheticFrameOverride; });
      await tilt.focus();
      await page.keyboard.press("Home");
      for (let step = 0; step < originalTilt; step++) await page.keyboard.press("ArrowRight");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.getByRole("button", { name: /Office time settings/ }).click();
      await slider.focus();
    }
    const morningSun = await page.evaluate(() => window.syntheticSun.actual);
    if (process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({
      path: `${process.env.HM_APARTMENT_SCREENSHOTS}/daylight-${width}-${colorScheme}.png` });
    for (let index = 0; index < 15; index++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    assert.notEqual(await page.evaluate(() => window.syntheticSun.actual), morningSun,
      "the directional light changes with the scene time");
    assert.equal(await page.evaluate(() => window.syntheticSun.actual), await page.evaluate(() => window.syntheticSun.expected));
    if (width === 1280) {
      const contact = await page.evaluate(() => window.syntheticGrounding(3));
      assert.ok(contact.spritePixels > 0 && contact.shadowPixels > 0 && contact.distance <= 1,
        `afternoon sprite touches its shadow: ${JSON.stringify(contact)}`);
    }
    if (process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({
      path: `${process.env.HM_APARTMENT_SCREENSHOTS}/afternoon-${width}-${colorScheme}.png` });
    await page.keyboard.press("Home");
    for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(200);
    const daytime = await position(0), working = await position(3);
    await page.keyboard.press("End");
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(() => window.syntheticSun.actual), await page.evaluate(() => window.syntheticSun.expected),
      "night lighting retains the authored sun and moon interpolation");
    if (process.env.HM_APARTMENT_SCREENSHOTS) await page.screenshot({
      path: `${process.env.HM_APARTMENT_SCREENSHOTS}/night-${width}-${colorScheme}.png` });
    if (width === 1280) {
      const contact = await page.evaluate(() => window.syntheticGrounding(3));
      assert.ok(contact.spritePixels > 0 && contact.shadowPixels > 0 && contact.distance <= 1,
        `night sprite touches its shadow: ${JSON.stringify(contact)}`);
    }
    const nighttime = await position(0), workingAtNight = await position(3);
    assert.ok(Math.hypot(daytime.x - nighttime.x, daytime.y - nighttime.y) > 20,
      `idle actor moves to its home: ${JSON.stringify({ daytime, nighttime, value: await slider.getAttribute("aria-valuenow") })}`);
    assert.ok(Math.hypot(working.x - workingAtNight.x, working.y - workingAtNight.y) < 3, "working actor remains in the office");
    const recalled = { ...fixture, revision: 2, agents: agents.map((agent, index) =>
      index === 0 ? { ...agent, phase: "thinking" } : agent) };
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), recalled);
    await page.waitForFunction(() => window.syntheticScreens()[0].emissive === 1.25);
    const recalledPosition = await page.waitForFunction(({ daytime, nighttime }) => {
      const target = document.querySelector<HTMLElement>('[data-agent-desk="0"]')?.parentElement;
      if (!target) return false;
      const x = parseFloat(target.style.left), y = parseFloat(target.style.top);
      return Math.hypot(daytime.x - x, daytime.y - y) < Math.hypot(daytime.x - nighttime.x, daytime.y - nighttime.y) * .1 && { x, y };
    }, { daytime, nighttime });
    const afterRecall = await recalledPosition.jsonValue();
    assert.ok(afterRecall);
    assert.ok(Math.hypot(daytime.x - afterRecall.x, daytime.y - afterRecall.y) <
      Math.hypot(daytime.x - nighttime.x, daytime.y - nighttime.y) * .1,
      `starting work recalls the visual actor: ${JSON.stringify({ daytime, nighttime, afterRecall })}`);
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }),
      { ...fixture, revision: 3 });
    await page.waitForFunction(() => {
      const screen = window.syntheticScreens()[0];
      return !screen.mapped && !screen.emissive && !screen.glow && !screen.halo;
    });
    await page.waitForTimeout(500);
    await page.keyboard.press("Home");
    for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
    const returnedPosition = await page.waitForFunction(({ daytime, nighttime }) => {
      const target = document.querySelector<HTMLElement>('[data-agent-desk="0"]')?.parentElement;
      if (!target) return false;
      const x = parseFloat(target.style.left), y = parseFloat(target.style.top);
      return Math.hypot(daytime.x - x, daytime.y - y) < Math.hypot(nighttime.x - x, nighttime.y - y) * .25 && { x, y };
    }, { daytime, nighttime });
    const returned = await returnedPosition.jsonValue();
    assert.ok(returned);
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
      const beforeReverse = await position(0);
      await page.evaluate(() => { window.syntheticSparkTrace.draws = []; });
      await page.keyboard.press("End");
      await page.waitForFunction(({ nighttime, beforeReverse }) => {
        const target = document.querySelector<HTMLElement>('[data-agent-desk="0"]')?.parentElement;
        if (!target) return false;
        const x = parseFloat(target.style.left), y = parseFloat(target.style.top);
        return Math.hypot(nighttime.x - x, nighttime.y - y) <
          Math.hypot(nighttime.x - beforeReverse.x, nighttime.y - beforeReverse.y) - 1;
      }, { nighttime, beforeReverse }, { timeout: 5000 });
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
    await page.waitForFunction(() => window.syntheticAgentMeshes.slice(0, 16).every(model => !!model.authoredArt));
    assert.equal(await page.evaluate(() => new Set(window.syntheticAgentMeshes.slice(0, 16)
      .map(model => model.authoredArt?.idle.left)).size), 1, "identical characters share frame textures");
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".keyboard-agent-actions:not([hidden])").count(), 16);
    assert.equal(await page.locator(".world-canvas").count(), 1);
    if (!process.env.HM_SCENE_WORLD_SOURCE) {
      const room = await page.evaluate(() => {
        const children = window.syntheticRooms.get(0)!.group.children;
        const batches = children.filter(child => child.geometry?.type === "BufferGeometry" && child.geometry.index);
        return batches.map(child => ({ indices: child.geometry!.index!.count,
          castShadow: child.castShadow, receiveShadow: child.receiveShadow }));
      });
      assert.deepEqual(room, [
        { indices: 144, castShadow: true, receiveShadow: true },
      ], "room boxes retain triangles and shadow behavior when batched");
    }
    assert.equal(await page.evaluate(() => [...window.syntheticRooms.values()].filter(room => room.group.visible).length), 16);
    if (campus) {
      const positions = await page.evaluate(() => [...window.syntheticRooms.values()]
        .map(room => ({ x: room.group.position.x, z: room.group.position.z })));
      assert.equal(new Set(positions.map(point => point.x)).size, 4);
      assert.equal(new Set(positions.map(point => point.z)).size, 4);
    }
    if (width === 1280 && process.env.HM_SCENE_PROFILE) {
      const session = await page.context().newCDPSession(page);
      await session.send("Profiler.enable");
      await session.send("Profiler.setSamplingInterval", { interval: 1000 });
      await session.send("Profiler.start");
      const samples = await page.evaluate<number[]>(`new Promise(resolve => {
        const samples = []; let previous = 0;
        const frame = now => {
          if (previous) samples.push(now - previous);
          previous = now;
          if (samples.length < 240) requestAnimationFrame(frame); else resolve(samples);
        }; requestAnimationFrame(frame);
      })`);
      const { profile } = await session.send("Profiler.stop");
      writeFileSync(process.env.HM_SCENE_PROFILE, JSON.stringify({ samples, profile }));
      t.diagnostic(`render info ${JSON.stringify(await page.evaluate(() => window.syntheticRenderer.info.render))}`);
      await session.detach();
      const sorted = samples.toSorted((a, b) => a - b);
      t.diagnostic(`profile warm frame p50 ${sorted[120].toFixed(1)}ms p95 ${sorted[228].toFixed(1)}ms`);
    }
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
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: /Office time settings/ }).click();
    const crowdedSlider = page.getByRole("slider", { name: "Time of day" });
    await crowdedSlider.focus();
    await page.evaluate(() => { window.syntheticProgramLinks = 0; });
    const transitionSession = width === 1280 && process.env.HM_SCENE_PROFILE
      ? await page.context().newCDPSession(page) : null;
    if (transitionSession) {
      await transitionSession.send("Profiler.enable");
      await transitionSession.send("Profiler.setSamplingInterval", { interval: 1000 });
      await transitionSession.send("Profiler.start");
    }
    await page.evaluate(`(() => {
      window.commuteFrameIntervals = [];
      window.commuteWireCounts = [];
      window.commuteSparkCounts = [];
      let previous = performance.now();
      const sample = now => {
        window.commuteFrameIntervals.push(now - previous);
        const rooms = [...window.syntheticRooms.values()];
        window.commuteWireCounts.push(rooms.filter(room => room.wire.visible).length);
        window.commuteSparkCounts.push(rooms.filter(room => room.spark.visible).length);
        previous = now;
        if (window.commuteFrameIntervals.length < 120) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    })()`);
    await page.keyboard.press("Home");
    for (let index = 0; index < 16; index++) await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(1000);
    await page.waitForFunction(() => window.commuteFrameIntervals.length >= 120);
    if (transitionSession && process.env.HM_SCENE_PROFILE) {
      const { profile } = await transitionSession.send("Profiler.stop");
      writeFileSync(`${process.env.HM_SCENE_PROFILE}.transition`, JSON.stringify(profile));
      await transitionSession.detach();
    }
    const largestFrame = await page.evaluate<number>(() => Math.max(...window.commuteFrameIntervals));
    t.diagnostic(`${width}px ${colorScheme}: 16-agent transition maximum sampled frame interval ${largestFrame.toFixed(1)} ms`);
    t.diagnostic(`${width}px ${colorScheme}: transition shader links ${await page.evaluate(() => window.syntheticProgramLinks)}`);
    assert.ok(largestFrame < 1000, "starting simultaneous commutes does not freeze the scene");
    const effects = await page.evaluate(() => ({
      maxWires: Math.max(...window.commuteWireCounts),
      maxSparks: Math.max(...window.commuteSparkCounts),
    }));
    assert.equal(effects.maxWires, 1, "the populated scene draws only the currently traveling shared-route wire");
    assert.ok(effects.maxSparks > 0, "moving commuters retain their spark");
    if (width === 1280) {
      const failedArt = { ...crowded, revision: 5, personas: crowded.personas.map((persona, index) =>
        index === 0 ? { ...persona, characterDefinitionId: "happymachines.studio-blue" } : persona) };
      const warning = page.waitForEvent("console", { predicate: message =>
        message.type() === "warning" && message.text().includes("sprite hidden") });
      await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), failedArt);
      await warning;
      await page.waitForFunction(() => !window.syntheticAgentMeshes[0].shadow.visible);
      assert.equal(await page.evaluate(() => window.syntheticAgentMeshes[0].figure.visible), false, "failed art never restores the old sprite");
      assert.equal(await page.evaluate(() => window.syntheticAgentMeshes[0].backing.visible), false);
      await page.evaluate(() => {
        window.syntheticDisposedCount = 0;
        window.syntheticAgentMeshes[1].authoredArt!.idle.left.addEventListener("dispose", () => { window.syntheticDisposedCount++; });
      });
      const firstFallback = { ...failedArt, revision: 6, personas: failedArt.personas.map((persona, index) =>
        index === 0 ? { ...persona, characterDefinitionId: "happymachines.coworker" } : persona) };
      await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), firstFallback);
      await page.waitForFunction(() => window.syntheticAgentMeshes[0].figure.visible);
      assert.equal(await page.evaluate(() => window.syntheticDisposedCount), 0, "replacing one character retains frames shared by others");
      const allFallback = { ...firstFallback, revision: 7, personas: firstFallback.personas.map(persona =>
        ({ ...persona, characterDefinitionId: "happymachines.coworker" })) };
      await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }), allFallback);
      await page.waitForFunction(() => window.syntheticDisposedCount === 1);
      assert.equal(await page.evaluate(() => window.syntheticAgentMeshes.slice(0, 16).every(model => model.figure.visible)), true);
    }
    await page.evaluate(snapshot => window.syntheticApartmentFeed.onmessage({ data: JSON.stringify(snapshot) }),
      { ...fixture, revision: 8 });
    await page.waitForFunction(() => [...window.syntheticRooms.values()].filter(room => room.group.visible).length === 4);
    assert.deepEqual(mutations, []);
    assert.deepEqual(errors, []);
    await context.close();
    }
  } finally { await browser.close(); }
});
