import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const output=process.env.HM_NATURE_LAB_OUTPUT,source=process.env.HM_NATURE_LAB_SOURCE;
const chrome=process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":chromium.executablePath();
test("CC0 3D sample renders, orbits and switches treatments without external requests",{
  skip:!output||!source?"Set HM_NATURE_LAB_OUTPUT and HM_NATURE_LAB_SOURCE":!existsSync(chrome)&&"Chromium required",timeout:180_000,
},async()=>{
  assert.ok(output&&source);const root=resolve(output);assert.deepEqual(await readdir(root),[]);
  await build({configFile:false,publicDir:false,logLevel:"silent",base:"./",
    build:{outDir:root,emptyOutDir:false,rollupOptions:{input:"tests/fixtures/cc0-nature-lab/index.html"}}});
  const pageRoot=join(root,"tests/fixtures/cc0-nature-lab");await mkdir(pageRoot,{recursive:true});
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png",join(pageRoot,"actor.png"));
  for(const name of ["tree_oak","rock_largeA","rock_largeD","plant_bushDetailed","grass_leafsLarge","flower_purpleA","cliff_steps_rock","cliff_top_rock"])
    await copyFile(join(source,`${name}.glb`),join(pageRoot,`${name}.glb`));
  const browser=await chromium.launch({executablePath:chrome,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const errors:string[]=[],blocked:string[]=[];
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://lab.test"||route.request().method()!=="GET"){blocked.push(url.href);return route.abort();}
      const file=resolve(root,`.${url.pathname}`);
      if(!file.startsWith(`${root}/`)||!existsSync(file)){errors.push(`Missing ${url.pathname}`);return route.fulfill({status:404});}
      return route.fulfill({contentType:({".html":"text/html",".js":"text/javascript",".png":"image/png",".glb":"model/gltf-binary"} as Record<string,string>)[extname(file)]??"application/octet-stream",body:await readFile(file)});
    });
    const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://lab.test/tests/fixtures/cc0-nature-lab/index.html");
    await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
    const metrics:Record<string,{calls:number;triangles:number;geometries:number;textures:number}>={};
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      for(const style of ["pixel","native"]) for(const light of ["day","evening"]) {
        await page.getByRole("button",{name:style==="pixel"?"Pixel treatment":"Native"}).click();
        await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-style"),style);
        assert.equal(await page.getByRole("button",{name:style==="pixel"?"Pixel treatment":"Native"}).getAttribute("aria-pressed"),"true");
        assert.equal(await page.locator("html").getAttribute("data-light"),light);
        await page.waitForTimeout(300);
        const get=async (name:string)=>Number(await page.locator("html").getAttribute(`data-${name}`));
        metrics[`${style}-${light}-${width}`]={calls:await get("draw-calls"),triangles:await get("triangles"),geometries:await get("geometries"),textures:await get("textures")};
        assert.ok(metrics[`${style}-${light}-${width}`]!.triangles>0);
        await page.screenshot({path:join(root,`${style}-${light}-${width}.png`)});
      }
    }
    await page.setViewportSize({width:1280,height:800});
    const before=await page.locator("canvas").screenshot();const box=await page.locator("canvas").boundingBox();assert.ok(box);
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();
    await page.mouse.move(box.x+box.width*.62,box.y+box.height*.53,{steps:10});await page.mouse.up();await page.waitForTimeout(500);
    const after=await page.locator("canvas").screenshot();assert.notDeepEqual(before,after);
    await page.screenshot({path:join(root,"orbit-day-1280.png")});
    assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
    await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2));await context.close();
  }finally{await browser.close();}
});
