import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { addFlagField } from "./kit";
import { bankGeometry, foliageCluster, makeStoneField } from "./family";
import { configureMap } from "../material-courtyard/material-kit";

const stage=document.querySelector<HTMLElement>("#stage");
if(!stage) throw new Error("Missing stage");
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(1); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.15;
stage.append(renderer.domElement);
const scene=new THREE.Scene(); scene.background=new THREE.Color(0x697f6c);
const camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
const orbit=new OrbitControls(camera,renderer.domElement); orbit.enableDamping=true; orbit.enablePan=false;
orbit.target.set(0,.7,0); camera.position.set(6,7,10); orbit.update();
const hemi=new THREE.HemisphereLight(0xffefd7,0x59644b,1.35); scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdda8,2.4); sun.position.set(-5,9,6); sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024); Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25}); scene.add(sun);
const mats=[0xc4b397,0xb6a789,0xd1bfa0,0xa99d85].map(color=>new THREE.MeshStandardMaterial({color,roughness:1}));
const mortar=new THREE.MeshStandardMaterial({color:0x827960,roughness:1});
const earth=new THREE.MeshStandardMaterial({color:0x66764e,roughness:1});
const ground=new THREE.Mesh(new THREE.BoxGeometry(7,.2,6),mortar); ground.position.y=-.12; ground.receiveShadow=true; scene.add(ground);
const bed=new THREE.Mesh(new THREE.BoxGeometry(7,.28,1.1),earth); bed.position.set(0,.08,-2.5); bed.receiveShadow=true; scene.add(bed);
const grid=new THREE.Group(), jittered=new THREE.Group();
addFlagField(grid,10,7,.6,[-3,-2],mats,"grid"); addFlagField(jittered,10,7,.6,[-3,-2],mats,"jitter");
scene.add(grid,jittered); jittered.visible=false;
const baseline=new THREE.Group(); scene.add(baseline); baseline.add(bed);
const loader=new THREE.TextureLoader(), plants:THREE.Mesh[]=[];
const positions=[[-2.8,-2.5,0],[-2.1,-2.45,9],[-1.4,-2.5,13],[-.7,-2.45,3],[0,-2.5,2],[.7,-2.45,9],[1.4,-2.5,0],[2.1,-2.45,13],[2.8,-2.5,3]] as const;
const loads=positions.map(async ([x,z,n])=>{
  const tex=await loader.loadAsync(new URL(`landscape-${n}.png`,document.baseURI).href);
  tex.colorSpace=THREE.SRGBColorSpace; tex.magFilter=THREE.NearestFilter; tex.minFilter=THREE.NearestFilter;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1.05,1.05),new THREE.MeshStandardMaterial({map:tex,alphaTest:.5,side:THREE.DoubleSide}));
  mesh.position.set(x,.76,z); mesh.castShadow=true; baseline.add(mesh); plants.push(mesh);
});
const actorPromise=loader.loadAsync(new URL("actor.png",document.baseURI).href).then(tex=>{
  tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;
  const actor=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,alphaTest:.5}));
  actor.scale.set(.9,1.15,1); actor.position.set(0,.64,.7); scene.add(actor);
});
const family=new THREE.Group();scene.add(family);family.visible=false;
const familyPromise=Promise.all(["family-stone-a","family-stone-b","family-wall","family-fern","family-flower","family-shrub"].map(async name=>{
  const tex=await loader.loadAsync(new URL(`${name}.png`,document.baseURI).href);
  return configureMap(tex);
})).then(textures=>{
  const stoneMats=textures.slice(0,2).map(map=>new THREE.MeshStandardMaterial({map,roughness:1}));
  family.add(makeStoneField(stoneMats));
  const wallMat=new THREE.MeshStandardMaterial({map:textures[2],roughness:1});
  for(let i=0;i<7;i++) {
    const bank=new THREE.Mesh(bankGeometry(1,1.15,.42),earth);bank.position.set(i-3,.0,-2.5);
    bank.castShadow=true;bank.receiveShadow=true;family.add(bank);
    const wall=new THREE.Mesh(new THREE.BoxGeometry(1,.28,.16),wallMat);wall.position.set(i-3,.14,-1.98);
    wall.castShadow=true;wall.receiveShadow=true;family.add(wall);
  }
  for(let i=0;i<7;i++) {
    const cluster=foliageCluster(textures.slice(3),i%3===0?[0,1,2]:i%3===1?[2,0,1]:[1,2,0]);
    cluster.position.set(i-3,.42,-2.45);family.add(cluster);
  }
});
const lamp=new THREE.PointLight(0xffb76b,0,5,2);lamp.position.set(-1.5,1.5,.4);scene.add(lamp);
function resize(){
  const aspect=stage!.clientWidth/stage!.clientHeight;
  const width=aspect<.8?6.5:8.5, height=width/aspect;
  camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;
  camera.updateProjectionMatrix();renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
const observer=new ResizeObserver(resize);observer.observe(stage);resize();
document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(b=>b.addEventListener("click",()=>{
  const mode=b.dataset.mode;grid.visible=mode==="grid";jittered.visible=mode==="jitter";
  baseline.visible=mode!=="family";family.visible=mode==="family";
  document.documentElement.dataset.mode=mode;
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(b=>b.addEventListener("click",()=>{
  const evening=b.dataset.light==="evening";sun.intensity=evening?.7:2.4;hemi.intensity=evening?.8:1.35;
  lamp.intensity=evening?5:0;scene.background=new THREE.Color(evening?0x354a4c:0x697f6c);
  document.documentElement.dataset.light=b.dataset.light;
  document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
Promise.all([...loads,actorPromise,familyPromise]).then(()=>{
  document.documentElement.dataset.ready="true";
  renderer.setAnimationLoop(()=>{
    plants.forEach(mesh=>mesh.rotation.y=Math.atan2(camera.position.x-mesh.position.x,camera.position.z-mesh.position.z));
    orbit.update();renderer.render(scene,camera);
    document.documentElement.dataset.drawCalls=String(renderer.info.render.calls);
    document.documentElement.dataset.triangles=String(renderer.info.render.triangles);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Material lab failed",error);});
window.addEventListener("pagehide",()=>{renderer.setAnimationLoop(null);observer.disconnect();orbit.dispose();renderer.dispose();});
