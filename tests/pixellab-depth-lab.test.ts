import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const output=process.env.HM_DEPTH_LAB_OUTPUT,source=process.env.HM_DEPTH_LAB_SOURCE;
const chrome=process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":chromium.executablePath();
test("generated cluster renders, orbits and supports synthetic pointer selection",{
  skip:!output||!source?"Set HM_DEPTH_LAB_OUTPUT and HM_DEPTH_LAB_SOURCE":!existsSync(chrome)&&"Chromium required",timeout:180_000,
},async()=>{
  assert.ok(output&&source);const root=resolve(output);assert.deepEqual(await readdir(root),[]);
  await build({configFile:false,publicDir:false,logLevel:"silent",base:"./",
    build:{outDir:root,emptyOutDir:false,rollupOptions:{input:"tests/fixtures/pixellab-depth-lab/index.html"}}});
  const pageRoot=join(root,"tests/fixtures/pixellab-depth-lab");await mkdir(pageRoot,{recursive:true});
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png",join(pageRoot,"actor.png"));
  await copyFile("tests/fixtures/campus-world-experiment/review-assets/landscape-13.png",join(pageRoot,"landscape-13.png"));
  for(const name of ["south","south-west","west","north-west","north","north-east","east","south-east"])
    await copyFile(join(source,`${name}.png`),join(pageRoot,`${name}.png`));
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
    await page.goto("http://lab.test/tests/fixtures/pixellab-depth-lab/index.html");
    await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
    const metrics:Record<string,{calls:number;triangles:number}>={};
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      for(const style of ["generated","baseline"])for(const light of ["day","evening"]) {
        await page.getByRole("button",{name:style==="generated"?"PixelLab cluster":"Existing foliage"}).click();
        await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-style"),style);
        assert.equal(await page.locator("html").getAttribute("data-light"),light);
        await page.waitForTimeout(300);
        metrics[`${style}-${light}-${width}`]={calls:Number(await page.locator("html").getAttribute("data-draw-calls")),triangles:Number(await page.locator("html").getAttribute("data-triangles"))};
        assert.ok(metrics[`${style}-${light}-${width}`]!.triangles>0);
        await page.screenshot({path:join(root,`${style}-${light}-${width}.png`)});
      }
      const x=Number(await page.locator("html").getAttribute("data-actor-x")),y=Number(await page.locator("html").getAttribute("data-actor-y"));
      await page.mouse.click(x,y);assert.equal(await page.locator("#selection").textContent(),"Selected worker-1");
      await page.getByRole("button",{name:"Select worker"}).focus();await page.keyboard.press("Enter");
      assert.equal(await page.locator("#selection").textContent(),"Selected worker-1");
    }
    await page.setViewportSize({width:1280,height:800});await page.getByRole("button",{name:"PixelLab cluster"}).click();
    await page.getByRole("button",{name:"Day"}).click();await page.waitForTimeout(300);
    const before=await page.locator("canvas").screenshot();const direction=await page.locator("html").getAttribute("data-direction");
    const box=await page.locator("canvas").boundingBox();assert.ok(box);
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();
    await page.mouse.move(box.x+box.width*.65,box.y+box.height*.52,{steps:10});await page.mouse.up();await page.waitForTimeout(500);
    assert.notEqual(await page.locator("html").getAttribute("data-direction"),direction);
    assert.notDeepEqual(before,await page.locator("canvas").screenshot());
    await page.screenshot({path:join(root,"generated-orbit-1280.png")});
    assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
    await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2));await context.close();
  }finally{await browser.close();}
});
