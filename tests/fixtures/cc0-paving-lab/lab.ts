import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { addFlagField } from "../terrain-material-lab/kit";

const stage=document.querySelector<HTMLElement>("#stage");
if(!stage) throw new Error("Missing stage");
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(1);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
stage.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x697f6c);
const camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enablePan=false;
controls.target.set(0,.7,0);camera.position.set(6,7,10);controls.update();
const hemi=new THREE.HemisphereLight(0xffefd7,0x59644b,1.35);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdda8,2.4);sun.position.set(-5,9,6);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});scene.add(sun);
const earth=new THREE.MeshStandardMaterial({color:0x66764e,roughness:1});
const mortar=new THREE.MeshStandardMaterial({color:0x827960,roughness:1});
const ground=new THREE.Mesh(new THREE.BoxGeometry(7,.2,6),mortar);ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const bed=new THREE.Mesh(new THREE.BoxGeometry(7,.28,1.1),earth);bed.position.set(0,.08,-2.5);bed.receiveShadow=true;scene.add(bed);
const mats=[0xc4b397,0xb6a789,0xd1bfa0,0xa99d85].map(color=>new THREE.MeshStandardMaterial({color,roughness:1}));
const jitter=new THREE.Group();addFlagField(jitter,10,7,.6,[-3,-2],mats,"jitter");scene.add(jitter);
const loader=new THREE.TextureLoader();
const load=(name:string)=>loader.loadAsync(new URL(name,document.baseURI).href);
const lamp=new THREE.PointLight(0xffb76b,0,5,2);lamp.position.set(-1.5,1.5,.4);scene.add(lamp);
const plants:THREE.Mesh[]=[];
const positions=[[-2.8,-2.5,0],[-2.1,-2.45,9],[-1.4,-2.5,13],[-.7,-2.45,3],[0,-2.5,2],[.7,-2.45,9],[1.4,-2.5,0],[2.1,-2.45,13],[2.8,-2.5,3]] as const;
const vegetation=positions.map(async ([x,z,n])=>{
  const tex=await load(`landscape-${n}.png`);tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1.05,1.05),new THREE.MeshStandardMaterial({map:tex,alphaTest:.5,side:THREE.DoubleSide}));
  mesh.position.set(x,.76,z);mesh.castShadow=true;scene.add(mesh);plants.push(mesh);
});
const actor=load("actor.png").then(tex=>{
  tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,alphaTest:.5}));
  sprite.scale.set(.9,1.15,1);sprite.position.set(0,.64,.7);scene.add(sprite);
});
const pbr=new THREE.Group();pbr.visible=false;scene.add(pbr);
const material=Promise.all(["Color","NormalGL","Roughness"].map(n=>load(`PavingStones036_1K-JPG_${n}.jpg`))).then(([color,normal,roughness])=>{
  for(const tex of [color,normal,roughness]){tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(2,1.4);}
  color.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(6,4.2),new THREE.MeshStandardMaterial({map:color,normalMap:normal,roughnessMap:roughness,roughness:1}));
  mesh.rotation.x=-Math.PI/2;mesh.position.set(0,.06,.1);mesh.receiveShadow=true;pbr.add(mesh);
});
function resize(){
  const aspect=stage!.clientWidth/stage!.clientHeight,width=aspect<.8?6.5:8.5,height=width/aspect;
  Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});camera.updateProjectionMatrix();renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
const observer=new ResizeObserver(resize);observer.observe(stage);resize();
document.querySelectorAll<HTMLButtonElement>("button[data-mode]").forEach(b=>b.addEventListener("click",()=>{
  jitter.visible=b.dataset.mode==="jitter";pbr.visible=b.dataset.mode==="pbr";document.documentElement.dataset.mode=b.dataset.mode;
  document.querySelectorAll("button[data-mode]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
document.querySelectorAll<HTMLButtonElement>("button[data-light]").forEach(b=>b.addEventListener("click",()=>{
  const evening=b.dataset.light==="evening";sun.intensity=evening?.7:2.4;hemi.intensity=evening?.8:1.35;lamp.intensity=evening?5:0;
  scene.background=new THREE.Color(evening?0x354a4c:0x697f6c);document.documentElement.dataset.light=b.dataset.light;
  document.querySelectorAll("button[data-light]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
Promise.all([...vegetation,actor,material]).then(()=>{
  document.documentElement.dataset.ready="true";
  renderer.setAnimationLoop(()=>{
    plants.forEach(mesh=>mesh.rotation.y=Math.atan2(camera.position.x-mesh.position.x,camera.position.z-mesh.position.z));
    controls.update();renderer.render(scene,camera);
    document.documentElement.dataset.drawCalls=String(renderer.info.render.calls);
    document.documentElement.dataset.triangles=String(renderer.info.render.triangles);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Comparison failed",error);});
window.addEventListener("pagehide",()=>{renderer.setAnimationLoop(null);observer.disconnect();controls.dispose();renderer.dispose();});
