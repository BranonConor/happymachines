import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import * as THREE from "three";
import { approvedSpriteAssetById, ENVIRONMENT_ASSET_REGISTRY, loadApprovedSpriteManifest, loadApprovedSpriteTexture } from "../agent-inc/game/asset-registry";
import { LIVE_OFFICE_ENVIRONMENT, validateEnvironmentAssetReferences } from "../agent-inc/game/environment-content";
import { HD2DProp } from "../agent-inc/game/hd2d-prop";
import { sampleDaylight, simulationSecondsForClockTime } from "../agent-inc/game/lighting";
import { createWorldLighting } from "../agent-inc/game/world-lighting";
import { livingCampusDraft } from "./fixtures/living-campus-draft";

const id = "campus-pixellab-landmark-tree-review-01";
test("review art cannot enter room content or production sprite loading", async () => {
  const asset = approvedSpriteAssetById(id);
  assert.ok(asset);
  assert.notEqual(asset.sceneEligible, true);
  assert.ok(!ENVIRONMENT_ASSET_REGISTRY.some(entry => entry.id === `catalog:${id}`));
  await assert.rejects(loadApprovedSpriteTexture(id), /not eligible for scene rendering/i);
  assert.throws(() => HD2DProp(new THREE.Scene(), asset, new THREE.Texture(), [0, 0, 0], 3.2), /scene-approved/);
  const room = livingCampusDraft();
  const exportedRoom = JSON.parse(JSON.stringify({ ...room, spritePlacements: [...room.spritePlacements,
    { id: "invalid-review-art", assetId: id, source: "catalog", position: [0, 0, 0], size: [3.2, 3.2] }] }));
  assert.throws(() => validateEnvironmentAssetReferences(exportedRoom, ENVIRONMENT_ASSET_REGISTRY), /unknown pixel asset/);
});

test("all review-only catalog assets remain ineligible for rooms and production loading", async () => {
  const review = (await loadApprovedSpriteManifest()).filter(asset => asset.sceneEligible !== true);
  assert.ok(review.some(asset => asset.id === id));
  for (const asset of review) {
    assert.ok(!ENVIRONMENT_ASSET_REGISTRY.some(entry => entry.id === `catalog:${asset.id}`), asset.id);
    await assert.rejects(loadApprovedSpriteTexture(asset.id), /not eligible for scene rendering/i);
    assert.throws(() => HD2DProp(new THREE.Scene(), asset, new THREE.Texture(), [0, 0, 0], 1), /scene-approved/);
    const room = livingCampusDraft();
    const serialized = JSON.parse(JSON.stringify({ ...room, spritePlacements: [...room.spritePlacements,
      { id: "invalid-review-art", assetId: asset.id, source: "catalog", position: [0, 0, 0], size: [1, 1] }] }));
    assert.throws(() => validateEnvironmentAssetReferences(serialized, ENVIRONMENT_ASSET_REGISTRY), /unknown pixel asset/);
  }
});

test("shared lighting preserves the previous world rig calculations", () => {
  for (const environment of [LIVE_OFFICE_ENVIRONMENT, livingCampusDraft()]) {
    const { lightingPalette: p, lightingResponse: r, lightingRig: rig } = environment;
    const ambient = new THREE.AmbientLight();
    const bounce = new THREE.HemisphereLight();
    const sun = new THREE.DirectionalLight();
    const update = createWorldLighting(environment, ambient, bounce, sun);
    for (const hour of [8, 16, 20, 2]) {
      const light = sampleDaylight(simulationSecondsForClockTime(hour / 24, environment.daylightMotion),
        environment.daylight, environment.daylightMotion);
      const moon = light.moon / r.moonStrengthReference;
      const share = light.sun + light.moon > 0 ? light.moon / (light.sun + light.moon) : 0;
      update(light);
      assert.deepEqual(sun.color.toArray(), new THREE.Color(light.sunColor).lerp(new THREE.Color(p.moonDirect), share)
        .multiply(new THREE.Color(rig.sun.tint)).toArray());
      assert.equal(sun.intensity, (light.sun * r.directSunScale + light.moon * r.directMoonScale) * rig.sun.intensityScale);
      assert.deepEqual(sun.position.toArray(), [
        THREE.MathUtils.lerp(light.sunX, rig.sun.nightPosition[0], share),
        THREE.MathUtils.lerp(light.sunY, rig.sun.nightPosition[1], share),
        THREE.MathUtils.lerp(rig.sun.position[2], rig.sun.nightPosition[2], share),
      ]);
      assert.deepEqual(ambient.color.toArray(), new THREE.Color(light.skyColor).lerp(new THREE.Color(p.moonAmbient), moon * r.moonAmbientBlend)
        .lerp(new THREE.Color(p.warmAmbient), light.lamp * (r.warmthBase - moon * r.warmthNightReduction))
        .multiply(new THREE.Color(rig.ambient.tint)).toArray());
      assert.equal(ambient.intensity, light.ambient * r.ambientIntensityScale * rig.ambient.intensityScale);
      assert.deepEqual(bounce.color.toArray(), new THREE.Color(light.bounceColor).lerp(new THREE.Color(p.moonBounce), moon * r.moonAmbientBlend)
        .multiply(new THREE.Color(rig.hemisphere.skyTint)).toArray());
      assert.deepEqual(bounce.groundColor.toArray(), new THREE.Color(p.groundBounce).multiply(new THREE.Color(rig.hemisphere.groundTint)).toArray());
      assert.equal(bounce.intensity, light.ambient * r.hemisphereIntensityScale * rig.hemisphere.intensityScale);
    }
  }
});

const evidence = process.env.HM_CAMPUS_ASSET_FIT;
const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
test("isolated asset fit evidence uses the shared world lighting and camera", {
  skip: !evidence ? "Set HM_CAMPUS_ASSET_FIT to an existing evidence directory" :
    !existsSync(chrome) && "A local Chromium installation is required",
  timeout: 120_000,
}, async () => {
  assert.ok(evidence);
  const output = await mkdtemp(join(tmpdir(), "campus-fit-review-"));
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    await build({ configFile: false, logLevel: "silent", publicDir: "public",
      build: { outDir: output, emptyOutDir: true, rollupOptions: { input: "tests/fixtures/campus-asset-fit.html" } } });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://campus.test" || route.request().method() !== "GET") return route.abort("blockedbyclient");
      const variant = /^\/review-tree\/frame_([0-3])\.png$/.exec(url.pathname);
      if (variant) {
        const directory = process.env.HM_CAMPUS_TREE_VARIANTS;
        if (!directory) return route.abort("blockedbyclient");
        const bytes = await readFile(join(directory, `frame_${variant[1]}.png`));
        const hashes = [
          "7a54caab18839cf77400b107905a2501fc1952c03243556455f9697c4a26dc23",
          "72a9d1ffb81cef93fe5c65379f337e2dbd2a04794164b20acd4706d32580c15c",
          "ed21f3335da5f8a1897717d4baa5fde41f9d4aeef2ebb7d899808668699857bb",
          "f5d6aba4502ebd6fb458a9a981845fe4ffce135797ce67144ced4d083178eda8",
        ];
        assert.equal(createHash("sha256").update(bytes).digest("hex"), hashes[Number(variant[1])]);
        return route.fulfill({ contentType: "image/png", body: bytes });
      }
      const file = resolve(output, url.pathname.slice(1));
      if (!file.startsWith(`${resolve(output)}/`)) return route.abort();
      const contentType = ({ ".html": "text/html", ".js": "text/javascript", ".png": "image/png" } as Record<string, string>)[extname(file)];
      return route.fulfill({ contentType: contentType ?? "application/octet-stream", body: await readFile(file) });
    });
    for (const set of ["tree", "architecture", "grass"]) {
      for (const view of ["overview", "close"]) {
        await page.setViewportSize({ width: 1280, height: 800 });
        for (const hour of [8, 16, 20]) {
          await page.goto(`http://campus.test/tests/fixtures/campus-asset-fit.html?set=${set}&view=${view}&hour=${hour}`);
          await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
            undefined, { timeout: 30_000 });
          assert.equal(await page.locator("html").getAttribute("data-error"), null);
          await page.screenshot({ path: join(evidence, `${set}-${view}-${hour}.png`) });
        }
        for (const width of [1280, 390]) {
          await page.setViewportSize({ width, height: 800 });
          for (const hour of [8, 16, 20]) {
            await page.goto(`http://campus.test/tests/fixtures/campus-asset-fit.html?set=composition&view=overview&hour=${hour}`);
            await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
              undefined, { timeout: 30_000 });
            assert.equal(await page.locator("html").getAttribute("data-error"), null);
            const actorPixels = JSON.parse((await page.locator("html").getAttribute("data-actor-pixels")) ?? "[]") as number[];
            assert.equal(actorPixels.length, 2);
            assert.ok(actorPixels.every(count => count >= 10), `${width}px at ${hour}: actor visible pixels ${actorPixels}`);
            const joins = JSON.parse((await page.locator("html").getAttribute("data-joins")) ?? "[]") as
              { overlap: number; depthOffset: number }[];
            assert.equal(joins.length, 5);
            assert.ok(joins.every(join => join.overlap > 0 && join.overlap < 0.25 && join.depthOffset < 0.051),
              `review-frame bounding spans or depths do not meet: ${JSON.stringify(joins)}`);
            await page.screenshot({ path: join(evidence, `composition-${hour}-${width}.png`) });
          }
        }
        await page.setViewportSize({ width: 390, height: 800 });
        for (const hour of [8, 20]) {
          await page.goto(`http://campus.test/tests/fixtures/campus-asset-fit.html?set=grass&view=close&hour=${hour}`);
          await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
            undefined, { timeout: 30_000 });
          assert.equal(await page.locator("html").getAttribute("data-error"), null);
          await page.screenshot({ path: join(evidence, `grass-close-${hour}-390.png`) });
        }
      }
    }
    if (process.env.HM_CAMPUS_TREE_VARIANTS) {
      await page.setViewportSize({ width: 1280, height: 800 });
      const observations: Record<string, number[]> = {};
      const renderTree = async (label: string, query: string) => {
        await page.goto(`http://campus.test/tests/fixtures/campus-asset-fit.html?set=tree-motion&${query}`);
        await page.waitForFunction(() => document.documentElement.dataset.ready === "true" || !!document.documentElement.dataset.error,
          undefined, { timeout: 30_000 });
        assert.equal(await page.locator("html").getAttribute("data-error"), null);
        const pixels = JSON.parse((await page.locator("html").getAttribute("data-actor-pixels")) ?? "[]") as number[];
        assert.equal(pixels.length, 2);
        observations[label] = pixels;
        await page.screenshot({ path: join(evidence, `${label}.png`) });
      };
      for (let variant = 0; variant < 4; variant++) {
        await renderTree(`tree-variant-${variant}`, `variant=${variant}&hour=16&actorX=-0.5&actorZ=4`);
      }
      for (const angle of ["overview", "tilt"]) {
        for (const hour of [8, 20]) {
          for (const [position, x, z] of [["front", -2.65, 4], ["behind", -2.65, 2], ["side", -0.5, 3]] as const) {
            await renderTree(`tree-motion-${angle}-${hour}-${position}`, `variant=0&angle=${angle}&hour=${hour}&actorX=${x}&actorZ=${z}`);
          }
          const front = observations[`tree-motion-${angle}-${hour}-front`]!;
          const behind = observations[`tree-motion-${angle}-${hour}-behind`]!;
          assert.ok(front[0]! > 10 && behind[0]! > 10, "working reference should be visible");
          assert.ok(front[1]! > behind[1]!, "the isolated tree should occlude the behind sample");
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await renderTree("tree-motion-narrow-16", "variant=0&hour=16&actorX=-2.65&actorZ=4");
      await writeFile(join(evidence, "actor-visibility.json"), JSON.stringify(observations, null, 2));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await rm(output, { recursive: true, force: true });
  }
});
