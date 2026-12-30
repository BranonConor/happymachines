import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { flagCell, flagGeometry } from "./fixtures/terrain-material-lab/kit";

test("flag geometry is deterministic, bounded and rejects invalid dimensions",()=>{
  assert.deepEqual(flagCell(2,3,.6,11,.025),flagCell(2,3,.6,11,.025));
  const rawA=flagCell(0,0,.6,11,0),rawB=flagCell(1,0,.6,11,0);
  assert.deepEqual(rawA[1],rawB[0]); assert.deepEqual(rawA[2],rawB[3]);
  const inset=flagCell(0,0,.6,11,.025);
  assert.notDeepEqual(inset[1],rawA[1]);
  assert.throws(()=>flagCell(0,0,.6,11,.3));
  const geometry=flagGeometry(inset,.06);geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox && Math.abs(geometry.boundingBox.max.y-.06)<1e-6);
  geometry.dispose();
});

const output=process.env.HM_TERRAIN_LAB_OUTPUT;
const chrome=process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":chromium.executablePath();
test("material comparison renders both methods at desktop and mobile in both lights",{
  skip:!output?"Set HM_TERRAIN_LAB_OUTPUT to an empty dedicated directory":!existsSync(chrome)&&"Chromium required",timeout:180_000,
},async()=>{
  assert.ok(output);
  const root=resolve(output);assert.deepEqual(await readdir(root),[]);
  await build({configFile:false,publicDir:false,logLevel:"silent",base:"./",
    build:{outDir:root,emptyOutDir:false,rollupOptions:{input:"tests/fixtures/terrain-material-lab/index.html"}}});
  const pageRoot=join(root,"tests/fixtures/terrain-material-lab");await mkdir(pageRoot,{recursive:true});
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png",join(pageRoot,"actor.png"));
  for(const n of [0,2,3,9,13]) await copyFile(`tests/fixtures/campus-world-experiment/review-assets/landscape-${n}.png`,join(pageRoot,`landscape-${n}.png`));
  const browser=await chromium.launch({executablePath:chrome,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const errors:string[]=[],blocked:string[]=[];
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://lab.test"||route.request().method()!=="GET"){blocked.push(url.href);return route.abort();}
      const file=resolve(root,`.${url.pathname}`);
      if(!file.startsWith(`${root}/`)||!existsSync(file)){errors.push(`Missing ${url.pathname}`);return route.fulfill({status:404});}
      return route.fulfill({contentType:({".html":"text/html",".js":"text/javascript",".png":"image/png"} as Record<string,string>)[extname(file)]??"application/octet-stream",body:await readFile(file)});
    });
    const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://lab.test/tests/fixtures/terrain-material-lab/index.html");
    await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      for(const mode of ["grid","jitter"]) for(const light of ["day","evening"]) {
        await page.getByRole("button",{name:mode==="grid"?"Regular":"Jittered"}).click();
        await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-mode"),mode);
        assert.equal(await page.locator("html").getAttribute("data-light"),light);
        await page.waitForTimeout(300);
        await page.screenshot({path:join(root,`${mode}-${light}-${width}.png`)});
      }
    }
    assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);await context.close();
  }finally{await browser.close();}
});
