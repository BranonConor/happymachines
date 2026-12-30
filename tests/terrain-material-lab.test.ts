import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { build } from "vite";
import { flagCell, flagGeometry } from "./fixtures/terrain-material-lab/kit";
import { bankGeometry, inset, polygonArea, stoneLayout } from "./fixtures/terrain-material-lab/family";

test("stone family covers the bounded field before joints and bank ends align",()=>{
  const contains=(points:readonly (readonly [number,number])[],x:number,z:number)=>{
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const a=points[i]!,b=points[j]!;
      if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
    }
    return inside;
  };
  for(const seed of [0,11,29,101]) {
    const layout=stoneLayout(10,7,.6,seed);
    const raw=layout.reduce((sum,s)=>sum+polygonArea(s.points),0);
    const insetArea=layout.reduce((sum,s)=>sum+polygonArea(inset(s.points,.018)),0);
    assert.ok(Math.abs(raw-25.2)<1e-8);
    assert.ok(insetArea/raw>.85 && insetArea/raw<1);
    assert.ok(layout.length>35 && layout.length<140);
    for(let z=0;z<137;z++) for(let x=0;x<193;x++) {
      const px=(x+.371)*6/193,pz=(z+.613)*4.2/137;
      assert.equal(layout.filter(s=>contains(s.points,px,pz)).length,1,`coverage at ${px},${pz}, seed ${seed}`);
    }
  }
  const bank=bankGeometry(1,1.15,.42);bank.computeBoundingBox();
  assert.ok(bank.boundingBox && Math.abs(bank.boundingBox.max.x-bank.boundingBox.min.x-1)<1e-6);
  const positions=bank.getAttribute("position");
  const ends=[-0.5,0.5].map(x=>{
    const points=new Set<string>();
    for(let i=0;i<positions.count;i++) if(Math.abs(positions.getX(i)-x)<1e-6)
      points.add(`${positions.getY(i).toFixed(5)},${positions.getZ(i).toFixed(5)}`);
    return [...points].sort();
  });
  assert.ok(ends[0]!.length>=4);assert.deepEqual(ends[0],ends[1]);
  bank.dispose();
});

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
  for(const name of ["family-stone-a","family-stone-b","family-wall","family-fern","family-flower","family-shrub"])
    await copyFile(join("tests/fixtures/terrain-material-lab/review-assets",`${name}.png`),join(pageRoot,`${name}.png`));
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
    const metrics:Record<string,{calls:number;triangles:number}>={};
    for(const width of [1280,390]) {
      await page.setViewportSize({width,height:800});
      for(const mode of ["grid","jitter","family"]) for(const light of ["day","evening"]) {
        await page.getByRole("button",{name:mode==="grid"?"Regular":mode==="jitter"?"Jittered":"Family"}).click();
        await page.getByRole("button",{name:light==="day"?"Day":"Evening"}).click();
        assert.equal(await page.locator("html").getAttribute("data-mode"),mode);
        assert.equal(await page.locator("html").getAttribute("data-light"),light);
        await page.waitForTimeout(300);
        metrics[`${mode}-${light}-${width}`]={
          calls:Number(await page.locator("html").getAttribute("data-draw-calls")),
          triangles:Number(await page.locator("html").getAttribute("data-triangles")),
        };
        assert.ok(metrics[`${mode}-${light}-${width}`]!.calls>0);
        await page.screenshot({path:join(root,`${mode}-${light}-${width}.png`)});
      }
    }
    assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
    await writeFile(join(root,"metrics.json"),JSON.stringify(metrics,null,2));await context.close();
  }finally{await browser.close();}
});
