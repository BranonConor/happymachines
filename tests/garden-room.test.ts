import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const output = process.env.HM_GARDEN_ROOM_OUTPUT;
const chrome = process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : chromium.executablePath();
test("standalone garden room renders and selects workers without external traffic", {
  skip: !output ? "Set HM_GARDEN_ROOM_OUTPUT to an empty dedicated directory" : !existsSync(chrome) && "Chromium required",
  timeout: 180_000,
}, async () => {
  assert.ok(output);
  const root=resolve(output);
  assert.deepEqual(await readdir(root),[]);
  await build({configFile:false,publicDir:false,logLevel:"silent",base:"./",
    build:{outDir:root,emptyOutDir:false,rollupOptions:{input:"tests/fixtures/garden-room/index.html"}}});
  const pageRoot=join(root,"tests/fixtures/garden-room");
  await mkdir(pageRoot,{recursive:true});
  await copyFile("public/assets/hd2d/happymachines-assets/candidates/plants/campus-pixellab-landmark-tree-review-01.png",join(pageRoot,"tree.png"));
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png",join(pageRoot,"actor.png"));
  for(const n of [0,1,2,3,9,13]) await copyFile(`tests/fixtures/campus-world-experiment/review-assets/landscape-${n}.png`,join(pageRoot,`landscape-${n}.png`));
  const art=join(root,"art");
  execFileSync(process.execPath,[".local/tools/pxl/bin/pxl.js","build","art-src/campus-world-materials.px.js","--out",art,"--no-preview"],{stdio:"pipe"});
  for(const n of ["world-stone","world-roof","world-timber"]) await copyFile(join(art,"sprites",`${n}.png`),join(pageRoot,`${n}.png`));
  const browser=await chromium.launch({executablePath:chrome,headless:true});
  try {
    const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const blocked:string[]=[], errors:string[]=[];
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://slice.test"||route.request().method()!=="GET") {blocked.push(url.href);return route.abort();}
      const file=resolve(root,`.${url.pathname}`);
      if(!file.startsWith(`${root}/`)||!existsSync(file)) return route.fulfill({status:404,body:"Not found"});
      return route.fulfill({contentType:({".html":"text/html",".js":"text/javascript",".png":"image/png"} as Record<string,string>)[extname(file)]??"application/octet-stream",body:await readFile(file)});
    });
    const page=await context.newPage(); page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://slice.test/tests/fixtures/garden-room/index.html");
    await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
    const position=await page.locator("html").getAttribute("data-walker-position");
    await page.waitForFunction(initial=>document.documentElement.dataset.walkerPosition!==initial,position);
    await page.getByLabel("Select worker").focus();
    assert.equal(await page.getByLabel("Select worker").evaluate(node=>document.activeElement===node),true);
    await page.getByLabel("Select worker").selectOption("worker-1");
    assert.match(await page.locator("#selection").innerText(),/worker-1/);
    await page.getByLabel("Select worker").selectOption("");
    await page.waitForFunction(()=>Boolean(document.documentElement.dataset.actorPoint));
    const point=(await page.locator("html").getAttribute("data-actor-point"))!.split(",").map(Number);
    await page.mouse.click(point[0]!,point[1]!);
    assert.match(await page.locator("#selection").innerText(),/worker-1/);
    const camera=await page.locator("html").getAttribute("data-camera-position");
    await page.mouse.move(1100,650); await page.mouse.down(); await page.mouse.move(1040,600,{steps:5}); await page.mouse.up();
    await page.waitForFunction(initial=>document.documentElement.dataset.cameraPosition!==initial,camera);
    await page.getByRole("button",{name:"Garden",exact:true}).click();
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      if(width===390) {
        await page.reload();
        await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
        await page.waitForFunction(()=>Boolean(document.documentElement.dataset.actorPoint));
        const mobile=(await page.locator("html").getAttribute("data-actor-point"))!.split(",").map(Number);
        assert.ok(mobile[0]! > 0 && mobile[0]! < width && mobile[1]! > 74 && mobile[1]! < 800);
        await page.mouse.click(mobile[0]!,mobile[1]!);
        assert.equal(await page.getByLabel("Select worker").inputValue(),"worker-1");
      }
      if(!await page.locator("#settings").evaluate(node=>(node as HTMLDetailsElement).open)) await page.getByText("View and worker controls").click();
      await page.getByRole("button",{name:"Garden",exact:true}).click();
      for(const mode of ["day","evening"]) {
        await page.getByRole("button",{name:mode==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-light"),mode);
        if(width===390) await page.getByText("View and worker controls").click();
        await page.waitForTimeout(300);
        await page.screenshot({path:join(root,`${mode}-${width}.png`)});
        if(width===390) await page.getByText("View and worker controls").click();
      }
      await page.getByRole("button",{name:"Worktable"}).click();
      assert.equal(await page.locator("html").getAttribute("data-view"),"work");
      if(width===390) await page.getByText("View and worker controls").click();
      await page.waitForTimeout(300); await page.screenshot({path:join(root,`interior-${width}.png`)});
    }
    assert.deepEqual(errors,[]); assert.deepEqual(blocked,[]);
    await context.close();
  } finally { await browser.close(); }
});
