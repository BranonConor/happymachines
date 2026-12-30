import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";
import { routePosition } from "../campus-world-experiment/synthetic-route";

const stage = document.querySelector<HTMLElement>("#stage");
if (!stage) throw new Error("Missing scene stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
stage.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x69847a);
const camera = new THREE.OrthographicCamera(-8,8,8,-8,.1,100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.enablePan = false; controls.minZoom = .8; controls.maxZoom = 3.5;
controls.minPolarAngle = .55; controls.maxPolarAngle = 1.15;
const views = {
  whole: { target: [0,1,0], zoom: 1 },
  garden: { target: [1, .6, 2.1], zoom: 1.35 },
  interior: { target: [-1,1.3,-1.45], zoom: 1.5 },
} as const;
function focus(view: keyof typeof views) {
  const { target, zoom } = views[view];
  controls.target.set(target[0],target[1],target[2]); camera.position.copy(controls.target).add(new THREE.Vector3(13,13,19));
  camera.zoom = zoom * (window.innerWidth <= 600 && view === "whole" ? 1.12 : 1);
  camera.updateProjectionMatrix(); controls.update();
  document.documentElement.dataset.view = view;
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
}
focus("whole");
const hemi = new THREE.HemisphereLight(0xe4e9d8,0x59644b,1.5); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe7bb,2.6);
sun.position.set(-7,15,9); sun.castShadow = true; sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{ left:-10,right:10,top:10,bottom:-10,near:.5,far:40 });
sun.shadow.bias = -.0005; scene.add(sun);
const mat = {
  stone: new THREE.MeshStandardMaterial({color:0xc2b295,roughness:1}),
  edge: new THREE.MeshStandardMaterial({color:0x938776,roughness:1}),
  ground: new THREE.MeshStandardMaterial({color:0x718452,roughness:1}),
  soil: new THREE.MeshStandardMaterial({color:0x526c46,roughness:1}),
  paving: new THREE.MeshStandardMaterial({color:0xc6b89a,roughness:1}),
  wood: new THREE.MeshStandardMaterial({color:0x956b44,roughness:1}),
  dark: new THREE.MeshStandardMaterial({color:0x343e38,roughness:1}),
  roof: new THREE.MeshStandardMaterial({color:0x59655a,roughness:1}),
  glass: new THREE.MeshStandardMaterial({color:0xa7cec0,transparent:true,opacity:.22,roughness:.25,depthWrite:false}),
  screen: new THREE.MeshStandardMaterial({color:0x36575a,emissive:0x254244,emissiveIntensity:.7}),
  light: new THREE.MeshStandardMaterial({color:0xffd798,emissive:0xffb664,emissiveIntensity:.5}),
  rug: new THREE.MeshStandardMaterial({color:0xa76550,roughness:1}),
};
function block(x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
  mesh.position.set(x,y,z); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); return mesh;
}
function terrace(points: readonly (readonly [number,number])[], y:number, height:number, top:THREE.Material, side:THREE.Material) {
  const shape = new THREE.Shape();
  points.forEach(([x,z],i) => i ? shape.lineTo(x,-z) : shape.moveTo(x,-z)); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape,{depth:height,bevelEnabled:false}); geometry.rotateX(-Math.PI/2);
  const mesh = new THREE.Mesh(geometry,[top,side]); mesh.position.y=y; mesh.castShadow=true; mesh.receiveShadow=true; scene.add(mesh);
}
function framedGlass(x:number,z:number,width:number,height:number,axis:"x"|"z",bottom:number) {
  const panel = axis === "x" ? block(x,bottom+height/2,z,width,height,.045,mat.glass) : block(x,bottom+height/2,z,.045,height,width,mat.glass);
  panel.castShadow=false;
  for(let n=0;n<=Math.round(width/.7);n++) {
    const offset=-width/2+n*width/Math.round(width/.7);
    if(axis==="x") block(x+offset,bottom+height/2,z,.085,height,.1,mat.dark);
    else block(x,bottom+height/2,z+offset,.1,height,.085,mat.dark);
  }
  for(const y of [bottom,bottom+height*.52,bottom+height]) {
    if(axis==="x") block(x,y,z,width,.09,.11,mat.dark);
    else block(x,y,z,.11,.09,width,mat.dark);
  }
}
function roofSection(x:number,z:number,width:number,depth:number,eave:number,rise:number) {
  const len=Math.hypot(width/2,rise), angle=Math.atan2(rise,width/2);
  for(const side of [-1,1]) {
    const slab=block(x+side*width/4,eave+rise/2,z,len,.18,depth,mat.roof); slab.rotation.z=-side*angle;
    for(const end of [-1,1]) {
      const fascia=block(x+side*width/4,eave+rise/2,z+end*depth/2,len,.23,.14,mat.dark); fascia.rotation.z=-side*angle;
    }
  }
  block(x,eave+rise,z,.14,.16,depth+.2,mat.dark);
}
function steps(x:number,z:number,width:number,count:number,base:number,stepHeight:number,run:number) {
  for(let i=0;i<count;i++) block(x,base+stepHeight*(i+.5),z-i*run,width,stepHeight*(i+1),run+.02,mat.stone);
}
function table(x:number,z:number,w:number,d:number,y:number) {
  block(x,y,z,w,.12,d,mat.wood);
  for(const dx of [-w/2+.12,w/2-.12]) for(const dz of [-d/2+.12,d/2-.12]) block(x+dx,y-.3,z+dz,.09,.6,.09,mat.dark);
}
function workstation(x:number,z:number) {
  table(x,z,1.45,.75,1.32);
  block(x,1.68,z-.24,.66,.42,.09,mat.dark); block(x,1.68,z-.18,.56,.32,.025,mat.screen);
  block(x,1.4,z+.14,.45,.04,.16,mat.stone);
  block(x,1.03,z+.65,.48,.12,.48,mat.dark); block(x,1.28,z+.87,.48,.48,.09,mat.dark);
}
// One raised workshop and one lower garden; no other buildings.
terrace([[-5.7,-4.4],[2.5,-4.5],[4.4,-3.3],[5.3,-1.3],[5.5,2.8],[3.9,4.8],[.8,5.25],[-2.2,4.8],[-5.4,3.8],[-6,1]],-.65,.7,mat.ground,mat.edge);
terrace([[-5.25,-3.95],[2.5,-3.95],[2.9,-2.8],[2.8,.2],[1.5,.75],[-4.8,.75]],.05,.48,mat.stone,mat.edge);
block(-1.25,.57,-1.7,7.2,.1,4.25,mat.wood);
block(-1.25,2.05,-3.8,7.3,2.95,.28,mat.stone);
block(-4.75,2.05,-2.25,.28,2.95,3.1,mat.stone);
block(2.2,2.05,-3.15,.35,2.95,1.3,mat.stone);
framedGlass(2.2,-1.35,2.35,2.5,"z",.65);
framedGlass(.95,.38,2.4,2.5,"x",.65);
for(const x of [-4.75,2.2]) for(const z of [-3.8,.4]) {
  block(x,2.06,z,.38,3,.38,mat.stone); block(x,3.62,z,.55,.18,.55,mat.dark);
}
roofSection(-1.25,-3.05,7.8,1.65,3.7,.85);
for(let x=-4.5;x<=2;x+=1.05) block(x,3.48,-1.65,.13,.16,3.45,mat.wood);
block(-1.25,3.6,.24,7.8,.2,.3,mat.dark);
// Shelves, workstations and a distinct shared workbench.
for(let x=-4.35;x<=1.8;x+=.8) {
  block(x,1.75,-3.56,.7,2.15,.35,mat.wood);
  for(const y of [.92,1.38,1.84,2.3,2.75]) block(x,y,-3.34,.62,.06,.24,mat.stone);
  for(const y of [1.12,1.57,2.02]) for(const dx of [-.22,0,.22]) block(x+dx,y,-3.25,.14,.3,.14,dx===0?mat.rug:mat.dark);
}
workstation(-3.3,-2.0); workstation(-1.4,-2.0); workstation(.5,-2.0);
table(-4.05,-.35,1.0,.62,1.3);
block(-4.05,1.41,-.35,.42,.1,.3,mat.rug);
block(-3.7,.67,-.3,1.1,.04,.7,mat.rug);
// Stepped garden beds and a continuous court connecting the entrance.
terrace([[1.1,.8],[2.1,.45],[3.55,.75],[4.45,1.45],[4.5,2.75],[3.5,3.55],[2.0,3.4],[1.15,2.65]],.06,.36,mat.soil,mat.stone);
terrace([[-5.4,1.4],[-4.5,.85],[-3.4,1.05],[-3.0,2.2],[-3.5,3.4],[-4.8,3.7],[-5.5,3]],.06,.24,mat.soil,mat.stone);
steps(-.1,1.4,2.5,4,.05,.13,.34);
for(let row=0;row<5;row++) for(let col=0;col<7;col++) {
  const x=-2.65+col*.75+(row%2)*.18, z=2.3+row*.48;
  if(x>1.3 && z<3.6) continue;
  block(x,.095,z,.69,.07,.43,(row+col)%5===0?mat.stone:mat.paving);
}
table(-1.2,3.35,1.35,.72,.84);
for(const x of [-1.8,-.6]) block(x,.55,4,.42,.12,.42,mat.wood);
const lamps:THREE.PointLight[]=[];
function lamp(x:number,y:number,z:number) {
  block(x,y,z,.22,.33,.22,mat.light);
  const l=new THREE.PointLight(0xffbf78,0,4.5,2); l.position.set(x,y,z); scene.add(l); lamps.push(l);
}
for(const [x,z] of [[-4.3,1.4],[.9,1.3],[3.8,3.2]]) { block(x!, .45,z!,.12,.75,.12,mat.dark); lamp(x!, .88,z!); }
for(const x of [-3.6,-.6,1.3]) { block(x,3.3,-1.4,.04,.4,.04,mat.dark); lamp(x,3.08,-1.4); }

const loader=new THREE.TextureLoader(), foliage:THREE.Mesh[]=[];
async function plant(file:string,x:number,y:number,z:number,w:number,h:number) {
  const tex=await loader.loadAsync(new URL(file,document.baseURI).href); tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=THREE.NearestFilter; tex.minFilter=THREE.NearestFilter;
  const m=new THREE.MeshStandardMaterial({map:tex,alphaTest:.5,side:THREE.DoubleSide,roughness:1});
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m); mesh.position.set(x,y+h/2,z); mesh.castShadow=true;
  mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:tex,alphaTest:.5,side:THREE.DoubleSide});
  foliage.push(mesh); scene.add(mesh);
}
async function texture(name:string,material:THREE.MeshStandardMaterial) {
  const tex=await loader.loadAsync(new URL(name,document.baseURI).href);
  tex.colorSpace=THREE.SRGBColorSpace; tex.magFilter=THREE.NearestFilter; tex.minFilter=THREE.NearestFilter;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; material.map=tex; material.color.setHex(0xffffff); material.needsUpdate=true;
}
const vegetation = [
  [2.4,1.2,0,1.25],[3.35,1.2,2,1.2],[4.1,1.8,9,1.25],[3.8,2.65,3,1.35],
  [3.0,3.1,13,1.2],[2.1,3.0,1,1.3],[1.6,2.35,9,1.1],[1.8,1.5,3,1.1],
  [-5,1.5,1,1.3],[-4.3,1.3,9,1.2],[-3.7,1.5,2,1.25],[-3.5,2.5,13,1.3],[-4.5,3,3,1.3],
  [2.4,2.4,2,.95],[3.6,2.1,0,1.0],[-4.8,2.3,0,1.0],[-3.9,2.8,9,1.0],
] as const;
const assets=[plant("tree.png",3.1,.42,2.0,3.4,3.9),
  ...vegetation.map(([x,z,n,s])=>plant(`landscape-${n}.png`,x,x<0?.3:.42,z,s,s)),
  texture("world-stone.png",mat.stone),texture("world-roof.png",mat.roof)];
const modes={day:{sky:0x69847a,sun:2.6,ambient:1.5,lamps:0,emission:.5},evening:{sky:0x354c56,sun:.8,ambient:.9,lamps:4,emission:1.8}} as const;
function light(mode:keyof typeof modes) {
  const m=modes[mode]; scene.background=new THREE.Color(m.sky); sun.intensity=m.sun; hemi.intensity=m.ambient;
  mat.light.emissiveIntensity=m.emission; lamps.forEach(l=>l.intensity=m.lamps);
  document.documentElement.dataset.light=mode;
  document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.light===mode)));
}
document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.light==="day"||b.dataset.light==="evening") light(b.dataset.light);}));
document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.view==="whole"||b.dataset.view==="garden"||b.dataset.view==="interior") focus(b.dataset.view);}));
const settings=document.querySelector<HTMLDetailsElement>("#settings"); if(settings) settings.open=window.innerWidth>600;
function resize() {
  const aspect=stage!.clientWidth/stage!.clientHeight, vertical=Math.max(11.8,14/aspect);
  camera.left=-vertical*aspect/2; camera.right=vertical*aspect/2; camera.top=vertical/2; camera.bottom=-vertical/2;
  camera.updateProjectionMatrix(); renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
const observer=new ResizeObserver(resize); observer.observe(stage); resize(); light("day");
let adapter:SyntheticActorAdapter|undefined, actorTexture:THREE.Texture|undefined;
window.addEventListener("pagehide",()=>{renderer.setAnimationLoop(null);observer.disconnect();adapter?.dispose();actorTexture?.dispose();controls.dispose();renderer.dispose();});
Promise.all([...assets,loader.loadAsync(new URL("actor.png",document.baseURI).href)]).then(results=>{
  actorTexture=results[results.length-1] as THREE.Texture; actorTexture.colorSpace=THREE.SRGBColorSpace;
  actorTexture.magFilter=THREE.NearestFilter; actorTexture.minFilter=THREE.NearestFilter;
  adapter=new SyntheticActorAdapter(scene,actorTexture);
  adapter.upsert("worker-1",{x:-3.3,y:.64,z:-1.1}); adapter.upsert("worker-2",{x:-1.4,y:.64,z:-1.1});
  adapter.upsert("worker-3",{x:.5,y:.64,z:-1.1});
  const route=[{x:-2.7,y:.15,z:4.2},{x:-2.5,y:.15,z:2.8},{x:-1.5,y:.15,z:2.2},{x:-.1,y:.15,z:1.9}];
  adapter.upsert("walker",routePosition(route,0));
  const select=document.querySelector<HTMLSelectElement>("#worker"), status=document.querySelector<HTMLElement>("#selection");
  function show(id:string|null) { if(select) select.value=id??""; if(status) status.textContent=id?`Selected: ${id} (synthetic)`:"No worker selected"; }
  select?.addEventListener("change",()=>show(adapter!.select(select.value||null)));
  const raycaster=new THREE.Raycaster(); let down:{x:number;y:number}|undefined;
  renderer.domElement.addEventListener("pointerdown",e=>{down={x:e.clientX,y:e.clientY};});
  renderer.domElement.addEventListener("pointerup",e=>{
    if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5){down=undefined;return;} down=undefined;
    const r=renderer.domElement.getBoundingClientRect(); raycaster.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera); show(adapter!.pick(raycaster));
  });
  document.documentElement.dataset.ready="true";
  let lastFrame=0;
  renderer.setAnimationLoop(time=>{
    if(time-lastFrame<50) return;
    lastFrame=time;
    const pos=routePosition(route,time*.0005); adapter!.upsert("walker",pos);
    document.documentElement.dataset.walkerPosition=`${pos.x.toFixed(3)},${pos.z.toFixed(3)}`;
    foliage.forEach(mesh=>mesh.rotation.y=Math.atan2(camera.position.x-mesh.position.x,camera.position.z-mesh.position.z));
    controls.update(); renderer.render(scene,camera);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Slice assets failed to load",error);});
