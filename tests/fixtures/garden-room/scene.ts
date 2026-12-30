import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "../campus-world-experiment/actor-adapter";
import { routePosition } from "../campus-world-experiment/synthetic-route";
import { boxGeometry, configureMap } from "../material-courtyard/material-kit";

const stage = document.querySelector<HTMLElement>("#stage");
if (!stage) throw new Error("Missing stage");
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
stage.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x788b79);
const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, .1, 100);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true; orbit.enablePan = false; orbit.minZoom = .7; orbit.maxZoom = 3;
orbit.minPolarAngle = .55; orbit.maxPolarAngle = 1.15;
const views = {
  whole: { target: [0, 1.65, .9], width: 13 },
  work: { target: [-.5, .8, 2.1], width: 7.5 },
} as const;
let view: keyof typeof views = "whole";
function focus(next: keyof typeof views) {
  view = next;
  const target = views[next].target;
  orbit.target.set(target[0], target[1], target[2]);
  camera.position.copy(orbit.target).add(new THREE.Vector3(7, 7.5, 14));
  orbit.update(); resize();
  document.documentElement.dataset.view = next;
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === next)));
}
function resize() {
  const aspect = stage!.clientWidth / stage!.clientHeight;
  const width = views[view].width * (aspect < .8 ? .82 : 1);
  const height = width / aspect;
  camera.left = -width / 2; camera.right = width / 2;
  camera.top = height / 2; camera.bottom = -height / 2;
  camera.updateProjectionMatrix(); renderer.setSize(stage!.clientWidth, stage!.clientHeight);
}
const observer = new ResizeObserver(resize); observer.observe(stage); focus("whole");
const hemi = new THREE.HemisphereLight(0xffeed3, 0x52654d, 1.35); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdfad, 2.35);
sun.position.set(-7, 12, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .5, far: 35 });
sun.shadow.bias = -.0004; scene.add(sun);
const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
const m = {
  soil: material(0x66764b), grass: material(0x7d8b54), masonry: material(0xc0ad8e),
  darkStone: material(0x8e816b), mortar: material(0x8a806e),
  flags: [material(0xc9bca1), material(0xb9a98d), material(0xd5c3a2), material(0xa99c85)],
  wood: material(0x8a5e3b), dark: material(0x333e38), roof: material(0x57665b),
  glass: new THREE.MeshStandardMaterial({ color: 0x9cc7b7, transparent: true, opacity: .22, roughness: .25, depthWrite: false }),
  screen: new THREE.MeshStandardMaterial({ color: 0x476965, emissive: 0x294a49, emissiveIntensity: .65 }),
  glow: new THREE.MeshStandardMaterial({ color: 0xffd69a, emissive: 0xffa64f, emissiveIntensity: .4 }),
  bark: material(0x634733), rug: material(0x9c5e4d),
};
function block(x:number,y:number,z:number,w:number,h:number,d:number,mat:THREE.Material) {
  const mesh = new THREE.Mesh(boxGeometry(w,h,d,2,new THREE.Vector3(x,y,z)), mat);
  mesh.position.set(x,y,z); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); return mesh;
}
function shelf(points: readonly (readonly [number,number])[], y:number, height:number, top:THREE.Material, side:THREE.Material) {
  const shape = new THREE.Shape();
  points.forEach(([x,z],i) => i ? shape.lineTo(x,-z) : shape.moveTo(x,-z)); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth:height, bevelEnabled:false }); geometry.rotateX(-Math.PI/2);
  const mesh = new THREE.Mesh(geometry, [top,side]); mesh.position.y=y; mesh.castShadow=true; mesh.receiveShadow=true; scene.add(mesh);
}
function glassWall(x:number,z:number,width:number,axis:"x"|"z",height=2.7,bottom=.6) {
  const panel=axis==="x" ? block(x,bottom+height/2,z,width,height,.035,m.glass) : block(x,bottom+height/2,z,.035,height,width,m.glass);
  panel.castShadow=false;
  const count=Math.ceil(width/.82);
  for(let i=0;i<=count;i++) {
    const o=-width/2+i*width/count;
    if(axis==="x") block(x+o,bottom+height/2,z,.07,height,.08,m.dark);
    else block(x,bottom+height/2,z+o,.08,height,.07,m.dark);
  }
  for(const y of [bottom,bottom+height*.56,bottom+height]) {
    if(axis==="x") block(x,y,z,width,.07,.08,m.dark);
    else block(x,y,z,.08,.07,width,m.dark);
  }
}
function table(x:number,z:number,w:number,d:number,y:number) {
  block(x,y,z,w,.09,d,m.wood);
  for(const dx of [-w/2+.1,w/2-.1]) for(const dz of [-d/2+.1,d/2-.1]) block(x+dx,y-.3,z+dz,.075,.6,.075,m.dark);
}
function chair(x:number,z:number,back:number) {
  block(x,.45,z,.43,.09,.43,m.wood); block(x,.73,z+back*.22,.43,.52,.08,m.dark);
  for(const dx of [-.16,.16]) for(const dz of [-.15,.15]) block(x+dx,.23,z+dz,.06,.45,.06,m.dark);
}
function lamp(x:number,y:number,z:number) {
  block(x,y,z,.17,.28,.17,m.glow);
  const light=new THREE.PointLight(0xffbd70,0,4,2); light.position.set(x,y,z); scene.add(light); lamps.push(light);
}
const lamps:THREE.PointLight[]=[];

// Garden floor, steps and a raised planted heart, with architecture only at one edge.
block(0,-.32,0,38,.5,38,m.soil);
block(0,-.035,1,24,.07,20,m.mortar);
for(let row=0;row<33;row++) for(let col=0;col<34;col++) {
  const x=-11+col*.66+(row%2)*.33, z=-7+row*.53;
  const k=(row*31+col*13)%17, w=.59-(k%3)*.035, d=.46-(k%4)*.018;
  const shape=new THREE.Shape();
  shape.moveTo(-w/2+.08,-d/2); shape.lineTo(w/2-.09,-d/2); shape.lineTo(w/2,-d/2+.08);
  shape.lineTo(w/2-.03,d/2-.05); shape.lineTo(w/2-.12,d/2); shape.lineTo(-w/2+.05,d/2-.02);
  shape.lineTo(-w/2,-d/2+.08); shape.closePath();
  const geometry=new THREE.ShapeGeometry(shape); geometry.rotateX(-Math.PI/2);
  const mesh=new THREE.Mesh(geometry,m.flags[k%4]!); mesh.position.set(x,.012,z); mesh.receiveShadow=true; scene.add(mesh);
}
shelf([[.4,-3.3],[2.5,-3.8],[4.4,-3.1],[4.9,-1.7],[4.4,-.5],[3.1,.2],[1.5,-.05],[.45,-1.1]],.02,.47,m.soil,m.darkStone);
shelf([[.8,-3.15],[2.5,-3.48],[4.05,-2.9],[4.35,-1.6],[3.8,-.85],[2.9,-.35],[1.7,-.38],[.9,-1.3]],.49,.12,m.grass,m.masonry);
shelf([[-7,-1],[-5.7,-1.7],[-4.7,-.9],[-4.3,.3],[-5.1,1.3],[-6.8,1.6]],.01,.35,m.soil,m.darkStone);
shelf([[4.8,1.9],[6.8,1],[8,1.8],[8,4.8],[6.7,5.2],[5.3,4.3]],.01,.3,m.soil,m.darkStone);
for(let i=0;i<4;i++) block(-2.2,.09+i*.13,-.8-i*.33,2.1,.18+i*.26,.34,m.flags[2]!);

// Stone workshop sits sideways along the court; its glazed corner frames a furnished interior.
block(-4.55,.27,-3.05,3.8,.54,4.2,m.masonry);
block(-4.55,.57,-3.05,3.75,.09,4.1,m.wood);
block(-6.35,2.1,-3.05,.26,3.05,4.2,m.masonry);
block(-4.55,2.1,-5.05,3.75,3.05,.25,m.masonry);
block(-2.72,2.1,-4.55,.27,3.05,1,m.masonry);
glassWall(-2.72,-2.45,3.1,"z",2.65,.62);
glassWall(-4.75,-.98,3.2,"x",2.65,.62);
for(const x of [-6.4,-2.7]) for(const z of [-5.05,-1]) block(x,2.12,z,.23,3.1,.23,m.dark);
block(-4.55,3.63,-3.05,4.2,.2,4.6,m.dark);
const roof=block(-4.55,3.85,-3.05,4.7,.18,4.9,m.roof); roof.rotation.z=.08;
// Low rear wing and roof overhang create a second mass behind the workshop.
block(-3.55,1.35,-6.15,5.3,1.7,1.8,m.masonry);
block(-3.55,2.25,-6.15,5.7,.2,2.2,m.dark);
block(-3.55,2.4,-6.15,5.9,.13,2.35,m.roof);
for(const z of [-4.6,-3.7,-2.8,-1.9,-1.2]) block(-4.55,3.55,z,4.05,.1,.11,m.wood);
// Shelving and work surface are readable through the glazed edge.
for(const y of [1,1.48,1.96,2.44,2.92]) block(-5.4,y,-4.82,1.55,.07,.33,m.wood);
for(let i=0;i<6;i++) for(const y of [1.2,1.7,2.2,2.7]) block(-6.0+i*.24,y,-4.64,.13,.31,.16,i%3===0?m.rug:m.dark);
table(-4.5,-2.95,1.4,.7,1.33);
block(-4.5,1.67,-3.2,.58,.38,.07,m.dark); block(-4.5,1.67,-3.15,.48,.28,.025,m.screen);
block(-4.8,.65,-1.6,1.3,.04,.65,m.rug);
for(const x of [-5.6,-3.3]) { block(x,3.3,-2.8,.035,.45,.035,m.dark); lamp(x,3.05,-2.8); }

// Outdoor worktable and seating intentionally occupy the near court.
table(-1,2.25,2.25,1.05,.83);
for(const x of [-1.75,-.25]) for(const z of [1.45,3.05]) chair(x,z,z<2?-1:1);
block(-1.35,.9,2.15,.44,.06,.3,m.dark); block(-.62,.91,2.3,.25,.07,.19,m.rug);
block(-1,.98,2.25,.1,.18,.1,m.glow);
for(const [x,z] of [[-3.1,1.1],[3.8,1.1],[4.9,3.2]]) {
  block(x!,.35,z!,.09,.65,.09,m.dark); lamp(x!,.76,z!);
}
// Low walls and irregular boulders define the garden without walling in workers.
for(const [x,z,s] of [[1,-.3,.5],[3.9,.05,.6],[4.5,-2.6,.7],[-5.8,1.1,.45],[5,4.3,.5]]) {
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(s!,0),m.darkStone);
  rock.position.set(x!,s!*.4,z!); rock.scale.set(1,.65,.8); rock.castShadow=true; rock.receiveShadow=true; scene.add(rock);
}
const loader=new THREE.TextureLoader(), foliage:THREE.Mesh[]=[];
async function plant(file:string,x:number,y:number,z:number,w:number,h:number) {
  const tex=await loader.loadAsync(new URL(file,document.baseURI).href);
  tex.colorSpace=THREE.SRGBColorSpace; tex.magFilter=THREE.NearestFilter; tex.minFilter=THREE.NearestFilter;
  const mat=new THREE.MeshStandardMaterial({map:tex,alphaTest:.5,side:THREE.DoubleSide,roughness:1});
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat); mesh.position.set(x,y+h/2,z); mesh.castShadow=true;
  mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:tex,alphaTest:.5,side:THREE.DoubleSide});
  foliage.push(mesh); scene.add(mesh);
}
async function texture(file:string,mat:THREE.MeshStandardMaterial) {
  const map=configureMap(await loader.loadAsync(new URL(file,document.baseURI).href));
  mat.map=map; mat.color.setHex(0xffffff); mat.needsUpdate=true;
}
const plants = [
  [1.1,-2.8,0,1.2],[1.7,-2.7,9,1.2],[2.5,-3.1,13,1.4],[3.4,-2.8,2,1.3],
  [4,-2.2,3,1.2],[3.8,-1.5,9,1.35],[3.3,-.8,0,1.2],[2.4,-.7,13,1.1],[1.4,-.9,3,1.2],
  [-6.5,-.5,9,1.4],[-5.8,.2,2,1.4],[-5.1,.4,13,1.1],[-6.2,1,3,1.2],
  [5.3,1.7,2,1.4],[6.1,2.1,13,1.3],[7,2.5,9,1.5],[5.6,3.4,0,1.2],[6.6,4,3,1.4],
  [-7,3.6,13,1.4],[-6,4.8,9,1.5],[5.6,-3.5,2,1.6],[6.7,-2.7,3,1.4],
  [1.1,-1.7,13,1.15],[2,-.55,0,1.1],[3.75,-1,13,1.15],[4.3,-1.8,2,1.1],
  [-5.6,-.5,3,1.2],[5.2,2.8,9,1.25],[6.4,3.1,2,1.15],
] as const;
const assets = [
  plant("tree.png",2.6,.57,-2.1,4.8,5.2),
  ...plants.map(([x,z,n,s])=>plant(`landscape-${n}.png`,x,x>0&&x<4.5&&z<0?.61:x < -4.5 && z<1.6?.36:x>4.8&&z>1?.31:-.06,z,s,s)),
  texture("world-stone.png",m.masonry), texture("world-timber.png",m.wood), texture("world-roof.png",m.roof),
];
const modes={day:{sky:0x788b79,sun:2.35,ambient:1.35,lamps:0,emission:.4},evening:{sky:0x364c50,sun:.8,ambient:.9,lamps:4,emission:1.8}} as const;
function light(mode:keyof typeof modes) {
  const value=modes[mode]; scene.background=new THREE.Color(value.sky); sun.intensity=value.sun; hemi.intensity=value.ambient;
  m.glow.emissiveIntensity=value.emission; lamps.forEach(l=>l.intensity=value.lamps);
  document.documentElement.dataset.light=mode;
  document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.light===mode)));
}
document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.light==="day"||b.dataset.light==="evening") light(b.dataset.light);}));
document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.view==="whole"||b.dataset.view==="work") focus(b.dataset.view);}));
const settings=document.querySelector<HTMLDetailsElement>("#settings"); if(settings) settings.open=window.innerWidth>600;
light("day");
let adapter:SyntheticActorAdapter|undefined, actorTexture:THREE.Texture|undefined;
window.addEventListener("pagehide",()=>{renderer.setAnimationLoop(null);observer.disconnect();adapter?.dispose();actorTexture?.dispose();orbit.dispose();renderer.dispose();});
Promise.all([...assets,loader.loadAsync(new URL("actor.png",document.baseURI).href)]).then(results=>{
  actorTexture=results[results.length-1] as THREE.Texture;
  actorTexture.colorSpace=THREE.SRGBColorSpace; actorTexture.magFilter=THREE.NearestFilter; actorTexture.minFilter=THREE.NearestFilter;
  adapter=new SyntheticActorAdapter(scene,actorTexture);
  adapter.upsert("worker-1",{x:-2.3,y:.06,z:3.75});
  adapter.upsert("worker-2",{x:.3,y:.06,z:1.1});
  const route=[{x:1.2,y:.06,z:4.3},{x:2.1,y:.06,z:3.5},{x:2.7,y:.06,z:2.3},{x:2.8,y:.06,z:1.5}];
  adapter.upsert("walker",routePosition(route,0));
  const select=document.querySelector<HTMLSelectElement>("#worker"), status=document.querySelector<HTMLElement>("#selection");
  function show(id:string|null) { if(select) select.value=id??""; if(status) status.textContent=id?`Selected: ${id} (synthetic)`:"No worker selected"; }
  select?.addEventListener("change",()=>show(adapter!.select(select.value||null)));
  const raycaster=new THREE.Raycaster(); let down:{x:number;y:number}|undefined;
  renderer.domElement.addEventListener("pointerdown",e=>{down={x:e.clientX,y:e.clientY};});
  renderer.domElement.addEventListener("pointerup",e=>{
    if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5){down=undefined;return;} down=undefined;
    const rect=renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera); show(adapter!.pick(raycaster));
  });
  document.documentElement.dataset.ready="true";
  let last=0;
  renderer.setAnimationLoop(time=>{
    if(time-last<50) return; last=time;
    const pos=routePosition(route,time*.0004); adapter!.upsert("walker",pos);
    document.documentElement.dataset.walkerPosition=`${pos.x.toFixed(3)},${pos.z.toFixed(3)}`;
    foliage.forEach(mesh=>mesh.rotation.y=Math.atan2(camera.position.x-mesh.position.x,camera.position.z-mesh.position.z));
    orbit.update(); renderer.render(scene,camera);
    document.documentElement.dataset.cameraPosition=camera.position.toArray().map(n=>n.toFixed(3)).join(",");
    const actor=adapter!.get("worker-1");
    if(actor) {
      const p=actor.position.clone().project(camera), rect=renderer.domElement.getBoundingClientRect();
      document.documentElement.dataset.actorPoint=`${(rect.left+(p.x+1)*rect.width/2).toFixed(1)},${(rect.top+(1-p.y)*rect.height/2).toFixed(1)}`;
    }
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Garden assets failed to load",error);});
