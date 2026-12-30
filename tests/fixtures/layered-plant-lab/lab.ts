import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";
import { placement, viewSector, type Bounds } from "./placement";
import { checkGeneratedOcclusion } from "./occlusion";

const stage=document.querySelector<HTMLElement>("#stage"),status=document.querySelector<HTMLElement>("#selection");
if(!stage||!status)throw new Error("Missing lab controls");
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(1);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
stage.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x697f6c);
const camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.target.set(0,.45,0);
orbit.minPolarAngle=.65;orbit.maxPolarAngle=1.3;camera.position.set(6,7,10);orbit.update();
const hemi=new THREE.HemisphereLight(0xffefd7,0x59644b,1.35);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdda8,2.4);sun.position.set(-5,9,6);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});scene.add(sun);
const lamp=new THREE.PointLight(0xffb76b,0,5,2);lamp.position.set(-1.5,1.5,.4);scene.add(lamp);
const ground=new THREE.Mesh(new THREE.BoxGeometry(7,.2,6),new THREE.MeshStandardMaterial({color:0x827960,roughness:1}));
ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const bank=new THREE.Mesh(new THREE.CylinderGeometry(1.45,1.65,.3,9),new THREE.MeshStandardMaterial({color:0x758257,roughness:1}));
bank.scale.z=.65;bank.position.set(-.6,.15,-.7);bank.receiveShadow=true;bank.castShadow=true;scene.add(bank);
const rockMaterial=new THREE.MeshStandardMaterial({color:0xa69679,roughness:1});
for(const [x,z,r] of [[-.8,-.55,.42],[-.18,-.9,.26]] as const) {
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(r,0),rockMaterial);
  rock.position.set(x,.31,z);rock.scale.set(1.05,.63,.83);rock.castShadow=true;rock.receiveShadow=true;scene.add(rock);
}
const loader=new THREE.TextureLoader();
const load=async(name:string)=>{
  const tex=await loader.loadAsync(new URL(name,document.baseURI).href);
  tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;return tex;
};
const directions=["south","south-west","west","north-west","north","north-east","east","south-east"];
type Frame={texture:THREE.Texture;bounds:Bounds};
function frame(texture:THREE.Texture):Frame {
  const image=texture.image as HTMLImageElement,canvas=document.createElement("canvas");
  canvas.width=image.width;canvas.height=image.height;
  const context=canvas.getContext("2d",{willReadFrequently:true});if(!context)throw new Error("Cannot inspect sprite");
  context.drawImage(image,0,0);const data=context.getImageData(0,0,image.width,image.height).data;
  let left=image.width,top=image.height,right=0,bottom=0;
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++)if(data[(y*image.width+x)*4+3]!>=128) {
    left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
  }
  const bounds={width:image.width,height:image.height,left,top,right,bottom};
  placement(bounds,1);return {texture,bounds};
}
type Card={mesh:THREE.Mesh;material:THREE.MeshStandardMaterial;depth:THREE.MeshDepthMaterial;height:number;frames:Frame[];sector:number|null};
const cards:Card[]=[];
function createCard(frames:Frame[],height:number,x:number,z:number) {
  const material=new THREE.MeshStandardMaterial({map:frames[0]!.texture,alphaTest:.5,side:THREE.DoubleSide,roughness:1});
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:frames[0]!.texture,alphaTest:.5,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),material);mesh.position.set(x,.3,z);
  mesh.castShadow=true;mesh.customDepthMaterial=depth;scene.add(mesh);
  const card:Card={mesh,material,depth,height,frames,sector:null};cards.push(card);return card;
}
function setFrame(card:Card,index:number){
  const f=card.frames[index]!,p=placement(f.bounds,card.height);
  card.mesh.geometry.dispose();card.mesh.geometry=new THREE.PlaneGeometry(p.width,p.height);
  card.mesh.geometry.translate(p.x,p.y,0);
  card.material.map=f.texture;card.depth.map=f.texture;card.material.needsUpdate=true;card.depth.needsUpdate=true;
}
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
let adapter:SyntheticActorAdapter|undefined,actorTexture:THREE.Texture|undefined,mode="layered",layers:Card[]=[];
function announce(id:string|null){status!.textContent=id?`Selected ${id}`:"No worker selected";}
function resize(){
  const aspect=stage!.clientWidth/stage!.clientHeight,width=aspect<.8?4.5:8.5,height=width/aspect;
  Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});camera.updateProjectionMatrix();renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
const observer=new ResizeObserver(resize);observer.observe(stage);resize();
document.querySelectorAll<HTMLButtonElement>("button[data-mode]").forEach(b=>b.addEventListener("click",()=>{
  mode=b.dataset.mode??"layered";document.documentElement.dataset.mode=mode;layers.forEach(c=>c.mesh.visible=mode==="layered");
  document.querySelectorAll("button[data-mode]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelectorAll<HTMLButtonElement>("button[data-light]").forEach(b=>b.addEventListener("click",()=>{
  const evening=b.dataset.light==="evening";sun.intensity=evening?.7:2.4;hemi.intensity=evening?.8:1.35;lamp.intensity=evening?5:0;
  scene.background=new THREE.Color(evening?0x354a4c:0x697f6c);document.documentElement.dataset.light=b.dataset.light;
  document.querySelectorAll("button[data-light]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelector("#select")?.addEventListener("click",()=>announce(adapter?.select("worker-1")??null));
let down:THREE.Vector2|null=null;
renderer.domElement.addEventListener("pointerdown",e=>{down=new THREE.Vector2(e.clientX,e.clientY);});
renderer.domElement.addEventListener("pointerup",e=>{
  if(!down)return;const distance=down.distanceTo(new THREE.Vector2(e.clientX,e.clientY));down=null;if(distance>5)return;
  const box=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-box.left)/box.width*2-1,-((e.clientY-box.top)/box.height)*2+1);
  ray.setFromCamera(pointer,camera);announce(adapter?.pick(ray)??null);
});
Promise.all([Promise.all(directions.map(d=>load(`${d}.png`))),Promise.all([0,2,3,9].map(n=>load(`landscape-${n}.png`))),load("actor.png")])
  .then(([views,plants,actor])=>{
    Object.assign(window,{checkGeneratedOcclusion:()=>checkGeneratedOcclusion(views[0]!)});
    const frames=views.map(frame);
    Object.assign(window,{generatedPlacements:()=>frames.map(({bounds})=>({bounds,placed:placement(bounds,.85)}))});
    const main=createCard(frames,.85,-.65,-.84);
    layers=[createCard([frame(plants[0]!)],.68,-1.35,-1.1),
      createCard([frame(plants[1]!)],.44,.05,-1.04),
      createCard([frame(plants[2]!)],.52,-1.15,-.28),
      createCard([frame(plants[3]!)],.48,-.05,-.27)];
    for(const c of layers)setFrame(c,0);
    actorTexture=actor;adapter=new SyntheticActorAdapter(scene,actor);adapter.upsert("worker-1",{x:1.2,y:0,z:1.1});
    document.documentElement.dataset.ready="true";
    renderer.setAnimationLoop(()=>{
      orbit.update();
      for(const c of cards)c.mesh.rotation.y=Math.atan2(camera.position.x-c.mesh.position.x,camera.position.z-c.mesh.position.z);
      const angle=Math.atan2(camera.position.x-orbit.target.x,camera.position.z-orbit.target.z),sector=viewSector(angle,main.sector);
      if(sector!==main.sector){main.sector=sector;setFrame(main,sector);document.documentElement.dataset.direction=String(sector);}
      renderer.render(scene,camera);
      const pos=adapter!.get("worker-1")!.position.clone().project(camera),rect=renderer.domElement.getBoundingClientRect();
      document.documentElement.dataset.actorX=String(rect.left+(pos.x+1)*rect.width/2);
      document.documentElement.dataset.actorY=String(rect.top+(1-pos.y)*rect.height/2);
      document.documentElement.dataset.drawCalls=String(renderer.info.render.calls);
      document.documentElement.dataset.triangles=String(renderer.info.render.triangles);
    });
  }).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Layered study failed",error);});
window.addEventListener("pagehide",()=>{
  renderer.setAnimationLoop(null);observer.disconnect();orbit.dispose();adapter?.dispose();actorTexture?.dispose();
  for(const c of cards){c.mesh.geometry.dispose();c.material.dispose();c.depth.dispose();for(const f of c.frames)f.texture.dispose();}
  ground.geometry.dispose();(ground.material as THREE.Material).dispose();bank.geometry.dispose();(bank.material as THREE.Material).dispose();
  scene.traverse(o=>{if(o instanceof THREE.Mesh&&o.material===rockMaterial)o.geometry.dispose();});rockMaterial.dispose();renderer.dispose();
});
