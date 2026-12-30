import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";

const output=process.env.HM_CC0_LAB_OUTPUT,source=process.env.HM_CC0_LAB_SOURCE;
const chrome=process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":chromium.executablePath();
test("CC0 material comparison renders matched viewpoints without external requests",{
  skip:!output||!source?"Set HM_CC0_LAB_OUTPUT and HM_CC0_LAB_SOURCE":!existsSync(chrome)&&"Chromium required",timeout:180_000,
},async()=>{
  assert.ok(output&&source);const root=resolve(output);assert.deepEqual(await readdir(root),[]);
  await build({configFile:false,publicDir:false,logLevel:"silent",base:"./",
    build:{outDir:root,emptyOutDir:false,rollupOptions:{input:"tests/fixtures/cc0-paving-lab/index.html"}}});
  const pageRoot=join(root,"tests/fixtures/cc0-paving-lab");await mkdir(pageRoot,{recursive:true});
  await copyFile("public/assets/hd2d/happymachines-assets/characters/agent-idle-front-01.png",join(pageRoot,"actor.png"));
  for(const n of [0,2,3,9,13]) await copyFile(`tests/fixtures/campus-world-experiment/review-assets/landscape-${n}.png`,join(pageRoot,`landscape-${n}.png`));
  for(const map of ["Color","NormalGL","Roughness"]) {
    const file=`PavingStones036_1K-JPG_${map}.jpg`;await copyFile(join(source,file),join(pageRoot,file));
  }
  const browser=await chromium.launch({executablePath:chrome,headless:true});
  try{
    const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const errors:string[]=[],blocked:string[]=[];
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://lab.test"||route.request().method()!=="GET"){blocked.push(url.href);return route.abort();}
      const file=resolve(root,`.${url.pathname}`);
      if(!file.startsWith(`${root}/`)||!existsSync(file)){errors.push(`Missing ${url.pathname}`);return route.fulfill({status:404});}
      return route.fulfill({contentType:({".html":"text/html",".js":"text/javascript",".png":"image/png",".jpg":"image/jpeg"} as Record<string,string>)[extname(file)]??"application/octet-stream",body:await readFile(file)});
    });
    const page=await context.newPage();page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://lab.test/tests/fixtures/cc0-paving-lab/index.html");
    await page.locator("html[data-ready='true']").waitFor({timeout:45_000});
    const metrics:Record<string,{calls:number;triangles:number}>={};
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      for(const mode of ["jitter","pbr"]) for(const light of ["day","evening"]) {
        await page.getByRole("button",{name:mode==="jitter"?"Jittered geometry":"CC0 PBR"}).click();
        await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-mode"),mode);
        assert.equal(await page.locator("html").getAttribute("data-light"),light);
        assert.equal(await page.getByRole("button",{name:mode==="jitter"?"Jittered geometry":"CC0 PBR"}).getAttribute("aria-pressed"),"true");
        assert.equal(await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).getAttribute("aria-pressed"),"true");
        await page.waitForTimeout(300);
        metrics[`${mode}-${light}-${width}`]={calls:Number(await page.locator("html").getAttribute("data-draw-calls")),triangles:Number(await page.locator("html").getAttribute("data-triangles"))};
        assert.ok(metrics[`${mode}-${light}-${width}`]!.calls>0);
        await page.screenshot({path:join(root,`${mode}-${light}-${width}.png`)});
      }
    }
    assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
    await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2));await context.close();
  }finally{await browser.close();}
});
