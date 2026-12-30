import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";

const stage=document.querySelector<HTMLElement>("#stage"),status=document.querySelector<HTMLElement>("#selection");
if(!stage||!status)throw new Error("Missing lab controls");
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(1);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
stage.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x697f6c);
const camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.target.set(0,.5,0);
orbit.minPolarAngle=.55;orbit.maxPolarAngle=1.3;camera.position.set(6,7,10);orbit.update();
const hemi=new THREE.HemisphereLight(0xffefd7,0x59644b,1.35);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdda8,2.4);sun.position.set(-5,9,6);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});scene.add(sun);
const lamp=new THREE.PointLight(0xffb76b,0,5,2);lamp.position.set(-1.5,1.5,.4);scene.add(lamp);
const ground=new THREE.Mesh(new THREE.BoxGeometry(7,.2,6),new THREE.MeshStandardMaterial({color:0x827960,roughness:1}));
ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const bank=new THREE.Mesh(new THREE.BoxGeometry(4,.3,1.7),new THREE.MeshStandardMaterial({color:0x758257,roughness:1}));
bank.position.set(-.6,.15,-1);bank.receiveShadow=true;bank.castShadow=true;scene.add(bank);
const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(.37,0),new THREE.MeshStandardMaterial({color:0x9a896d,roughness:1}));
stone.position.set(-.6,.37,-1);stone.scale.set(1.7,.7,.85);stone.castShadow=true;stone.receiveShadow=true;scene.add(stone);
const loader=new THREE.TextureLoader();
const load=async(name:string)=>{
  const tex=await loader.loadAsync(new URL(name,document.baseURI).href);
  tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;return tex;
};
const directions=["south","south-west","west","north-west","north","north-east","east","south-east"];
const textures=Promise.all(directions.map(d=>load(`${d}.png`)));
const baseline=load("landscape-13.png"),actorTexture=load("actor.png");
const plane=new THREE.PlaneGeometry(3,3);
let adapter:SyntheticActorAdapter|undefined, generated:THREE.Texture[]=[],old:THREE.Texture,card:THREE.Mesh,depth:THREE.MeshDepthMaterial;
let material:THREE.MeshStandardMaterial,style="generated",lastDirection=-1;
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
function announce(id:string|null){status!.textContent=id?`Selected ${id}`:"No worker selected";}
function resize(){
  const aspect=stage!.clientWidth/stage!.clientHeight,width=aspect<.8?6.5:8.5,height=width/aspect;
  Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});camera.updateProjectionMatrix();
  renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
const observer=new ResizeObserver(resize);observer.observe(stage);resize();
document.querySelectorAll<HTMLButtonElement>("button[data-style]").forEach(b=>b.addEventListener("click",()=>{
  style=b.dataset.style??"generated";lastDirection=-1;document.documentElement.dataset.style=style;
  document.querySelectorAll("button[data-style]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelectorAll<HTMLButtonElement>("button[data-light]").forEach(b=>b.addEventListener("click",()=>{
  const evening=b.dataset.light==="evening";sun.intensity=evening?.7:2.4;hemi.intensity=evening?.8:1.35;
  lamp.intensity=evening?5:0;scene.background=new THREE.Color(evening?0x354a4c:0x697f6c);
  document.documentElement.dataset.light=b.dataset.light;
  document.querySelectorAll("button[data-light]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelector("#select")?.addEventListener("click",()=>announce(adapter?.select("worker-1")??null));
let down:THREE.Vector2|null=null;
renderer.domElement.addEventListener("pointerdown",e=>{down=new THREE.Vector2(e.clientX,e.clientY);});
renderer.domElement.addEventListener("pointerup",e=>{
  if(!down||down.distanceTo(new THREE.Vector2(e.clientX,e.clientY))>5)return;down=null;
  const box=renderer.domElement.getBoundingClientRect();
  pointer.set((e.clientX-box.left)/box.width*2-1,-((e.clientY-box.top)/box.height)*2+1);
  ray.setFromCamera(pointer,camera);announce(adapter?.pick(ray)??null);
});
Promise.all([textures,baseline,actorTexture]).then(([views,base,actor])=>{
  generated=views;old=base;
  material=new THREE.MeshStandardMaterial({map:generated[0],alphaTest:.5,side:THREE.DoubleSide,roughness:1});
  depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:generated[0],alphaTest:.5,side:THREE.DoubleSide});
  card=new THREE.Mesh(plane,material);card.position.set(-.6,1.32,-1);card.castShadow=true;card.customDepthMaterial=depth;scene.add(card);
  adapter=new SyntheticActorAdapter(scene,actor);adapter.upsert("worker-1",{x:1.4,y:0,z:1.2});
  document.documentElement.dataset.ready="true";
  renderer.setAnimationLoop(()=>{
    orbit.update();card.rotation.y=Math.atan2(camera.position.x-card.position.x,camera.position.z-card.position.z);
    const theta=Math.atan2(camera.position.x-orbit.target.x,camera.position.z-orbit.target.z);
    const direction=(Math.round(theta/(Math.PI/4))+8)%8;
    if(direction!==lastDirection){
      material.map=style==="generated"?generated[direction]!:old;depth.map=material.map;
      material.needsUpdate=true;depth.needsUpdate=true;lastDirection=direction;
      document.documentElement.dataset.direction=String(direction);
    }
    renderer.render(scene,camera);
    const position=adapter!.get("worker-1")!.position.clone().project(camera),rect=renderer.domElement.getBoundingClientRect();
    document.documentElement.dataset.actorX=String(rect.left+(position.x+1)*rect.width/2);
    document.documentElement.dataset.actorY=String(rect.top+(1-position.y)*rect.height/2);
    document.documentElement.dataset.drawCalls=String(renderer.info.render.calls);
    document.documentElement.dataset.triangles=String(renderer.info.render.triangles);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Cluster lab failed",error);});
window.addEventListener("pagehide",()=>{
  renderer.setAnimationLoop(null);observer.disconnect();orbit.dispose();adapter?.dispose();
  plane.dispose();material?.dispose();depth?.dispose();generated.forEach(t=>t.dispose());old?.dispose();renderer.dispose();
});
