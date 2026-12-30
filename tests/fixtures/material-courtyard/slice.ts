import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";
import { routePosition } from "../campus-world-experiment/synthetic-route";
import { boxGeometry, configureMap } from "./material-kit";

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
  whole: { target: [-.4,1.5,1.5], zoom: .91 },
  garden: { target: [1, .8, 2.6], zoom: 1.25 },
  interior: { target: [-1.4,1.45,-1.35], zoom: 1.35 },
} as const;
function focus(view: keyof typeof views) {
  const { target, zoom } = views[view];
  controls.target.set(target[0],target[1],target[2]); camera.position.copy(controls.target).add(new THREE.Vector3(8,8,17));
  camera.zoom = zoom * (window.innerWidth <= 600 && view === "whole" ? 1.2 : 1);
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
  tread: new THREE.MeshStandardMaterial({color:0xb8a789,roughness:1}),
  wood: new THREE.MeshStandardMaterial({color:0x956b44,roughness:1}),
  dark: new THREE.MeshStandardMaterial({color:0x343e38,roughness:1}),
  roof: new THREE.MeshStandardMaterial({color:0x59655a,roughness:1}),
  glass: new THREE.MeshStandardMaterial({color:0xa7cec0,transparent:true,opacity:.22,roughness:.25,depthWrite:false}),
  screen: new THREE.MeshStandardMaterial({color:0x36575a,emissive:0x254244,emissiveIntensity:.7}),
  light: new THREE.MeshStandardMaterial({color:0xffd798,emissive:0xffb664,emissiveIntensity:.5}),
  rug: new THREE.MeshStandardMaterial({color:0xa76550,roughness:1}),
};
function block(x:number,y:number,z:number,w:number,h:number,d:number,material:THREE.Material) {
  const mesh = new THREE.Mesh(boxGeometry(w,h,d,2,new THREE.Vector3(x,y,z)),material);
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
  for(let i=0;i<count;i++) block(x,base+stepHeight*(i+.5),z-i*run,width,stepHeight*(i+1),run+.02,mat.tread);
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
// The courtyard continues beyond the frame rather than ending at a floating slab.
block(0,-.17,0,45,.4,45,mat.ground);
// Irregular, rising garden shelves frame the court rather than a single lawn.
terrace([[-10,-7],[9,-7],[9,-4],[6,-3.3],[3.4,-3.8],[-1,-3.5],[-5,-3.4],[-8,-2.2],[-10,-2]],.04,.5,mat.soil,mat.edge);
terrace([[-9,-6],[8,-6],[8,-4.8],[5,-4.3],[2,-4.7],[-2,-4.5],[-6,-4.1],[-9,-3.7]],.52,.43,mat.soil,mat.stone);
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
roofSection(-1.25,-3.0,7.8,2.2,3.7,.85);
// A raised glazed clerestory and sheltered entrance give the pavilion depth.
roofSection(-2.2,-2.95,4.0,2.0,4.25,.56);
for(const x of [-4.1,-3.15,-2.2,-1.25,-.3]) block(x,4.02,-1.98,.09,.55,.09,mat.dark);
block(-2.2,3.82,-1.98,3.8,.08,.08,mat.dark);
block(-2.2,4.25,-1.98,3.8,.08,.08,mat.dark);
const clerestory=block(-2.2,4.02,-1.98,3.8,.4,.04,mat.glass); clerestory.castShadow=false;
for(let x=-4.5;x<=2;x+=1.05) block(x,3.48,-1.65,.13,.16,3.45,mat.wood);
block(-1.25,3.6,.24,7.8,.2,.3,mat.dark);
// The masonry return and deep canopy create a sheltered threshold at the left.
block(-5.3,1.85,-1.2,.8,2.55,5.25,mat.stone);
block(-5.35,3.2,-1.1,1.2,.26,5.6,mat.dark);
block(-5.25,3.37,-1.1,1.5,.18,5.8,mat.roof);
// A deep garden-facing colonnade is glazed at the sides and open at the door.
for (const x of [-4.5,-.35,2.1]) block(x,2.08,.7,.13,2.85,.13,mat.dark);
block(-1.2,3.48,.7,6.8,.18,.2,mat.dark);
for (const z of [.6,1.15,1.7]) block(-1.2,3.57,z,6.9,.13,.12,mat.wood);
block(-1.2,3.72,1.14,7.1,.12,1.35,mat.roof);
for(const z of [-3.1,-1.8,-.5,.8]) {
  block(-5.78,1.95,z,.04,1.5,.8,mat.glass);
  block(-5.82,1.95,z-.4,.1,1.6,.1,mat.dark);
}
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
terrace([[5.7,-2.7],[8,-3],[9,-2],[9,1],[7.8,2.4],[6.3,1.9],[5.3,.8]],.02,.52,mat.soil,mat.edge);
terrace([[-9,2],[-7.6,1],[-6,1.4],[-5.7,3.2],[-6.3,5],[-8.5,5.4],[-9.5,4]],.02,.35,mat.soil,mat.edge);
steps(-.1,1.4,2.5,4,.05,.13,.34);
// Independently shaped stone flags form an occupied court, not a tiled ribbon.
const flagMaterials = [mat.paving, mat.tread, mat.edge];
block(0,.025,5.4,18,.04,8,mat.edge);
for(let row=0;row<17;row++) for(let col=0;col<24;col++) {
  const x=-8.5+col*.72+(row%2)*.36, z=1.65+row*.48;
  const seed=(row*37+col*17)%11;
  const flag = new THREE.Shape();
  const inset=.03+(seed%3)*.018;
  flag.moveTo(-.34+inset,-.22); flag.lineTo(.22,-.22);
  flag.lineTo(.34,-.13+inset); flag.lineTo(.33,.17);
  flag.lineTo(.22,.22); flag.lineTo(-.29,.21);
  flag.lineTo(-.34,.1); flag.closePath();
  const geometry=new THREE.ShapeGeometry(flag); geometry.rotateX(-Math.PI/2);
  const mesh=new THREE.Mesh(geometry,flagMaterials[seed===1?2:seed<5?1:0]);
  mesh.position.set(x,.055,z); mesh.receiveShadow=true; scene.add(mesh);
}
table(-1.7,3.65,2.4,1.15,.86);
for(const x of [-2.4,-1]) for(const z of [2.85,4.42]) {
  block(x,.47,z,.47,.12,.46,mat.wood); block(x,.74,z+(z<3.5?-.23:.23),.47,.52,.09,mat.dark);
  for(const dx of [-.16,.16]) block(x+dx,.23,z,.07,.45,.07,mat.dark);
}
block(-1.35,.95,3.6,.44,.07,.32,mat.dark);
block(-2.05,.94,3.65,.24,.1,.2,mat.rug);
block(-1.7,1.0,3.75,.12,.15,.12,mat.stone);
// A timber garden room provides a spatial boundary beyond the court.
for(const x of [3.8,6.6]) for(const z of [3.5,6.1]) block(x,1.45,z,.17,2.9,.17,mat.wood);
for(const z of [3.5,6.1]) block(5.2,2.95,z,3.1,.16,.17,mat.wood);
for(let x=3.9;x<=6.5;x+=.42) block(x,3.05,4.8,.12,.12,2.9,mat.wood);
table(5.2,4.8,1.65,.85,.85);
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
  const tex=configureMap(await loader.loadAsync(new URL(name,document.baseURI).href));
  material.map=tex; material.color.setHex(0xffffff); material.needsUpdate=true;
}
const vegetation = [
  [2.4,1.2,0,1.25],[3.35,1.2,2,1.2],[4.1,1.8,9,1.25],[3.8,2.65,3,1.35],
  [3.0,3.1,13,1.2],[2.1,3.0,1,1.3],[1.6,2.35,9,1.1],[1.8,1.5,3,1.1],
  [-5,1.5,1,1.3],[-4.3,1.3,9,1.2],[-3.7,1.5,2,1.25],[-3.5,2.5,13,1.3],[-4.5,3,3,1.3],
  [2.4,2.4,2,.95],[3.6,2.1,0,1.0],[-4.8,2.3,0,1.0],[-3.9,2.8,9,1.0],
  [5.0,1.3,2,1.6],[5.9,2.4,13,1.45],[6.9,3.2,9,1.5],
  [-6.2,1.8,9,1.6],[-6.3,3.4,2,1.4],[-5.6,4.4,3,1.3],
  [4.5,6.8,0,1.45],[5.5,7.1,1,1.6],[6.7,6.7,13,1.4],
  [6.4,-1.7,9,1.5],[7.2,-1.0,13,1.5],[7.7,.1,2,1.3],[6.8,.8,3,1.4],
  [-7.8,2,13,1.4],[-7.1,2.7,9,1.3],[-7.6,3.8,2,1.5],
] as const;
const assets=[plant("tree.png",3.1,.42,2.0,4.2,4.8),
  ...vegetation.map(([x,z,n,s])=>plant(`landscape-${n}.png`,x,z>3.7?.08:x<0?.3:.42,z,s,s)),
  texture("world-stone.png",mat.stone),texture("world-roof.png",mat.roof),
  texture("world-timber.png",mat.wood)];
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
  const aspect=stage!.clientWidth/stage!.clientHeight, vertical=Math.max(10,11/aspect);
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
  adapter.upsert("worker-3",{x:-2.35,y:.64,z:-.65});
  const route=[{x:.05,y:.15,z:4.7},{x:.15,y:.15,z:3.6},{x:.25,y:.15,z:2.6},{x:.05,y:.15,z:1.9}];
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
    controls.update();
    document.documentElement.dataset.cameraPosition = camera.position.toArray().map(n=>n.toFixed(3)).join(",");
    renderer.render(scene,camera);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Slice assets failed to load",error);});
