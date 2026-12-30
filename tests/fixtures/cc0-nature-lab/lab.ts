import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const stage=document.querySelector<HTMLElement>("#stage");
if(!stage) throw new Error("Missing stage");
const renderer=new THREE.WebGLRenderer({antialias:false});renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.BasicShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;stage.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x697f6c);
const camera=new THREE.OrthographicCamera(-4,4,4,-4,.1,80);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,.7,0);
controls.minPolarAngle=.3;controls.maxPolarAngle=1.35;camera.position.set(6,7,10);controls.update();
const hemi=new THREE.HemisphereLight(0xffefd7,0x59644b,1.35);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffdda8,2.4);sun.position.set(-5,9,6);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});scene.add(sun);
const lamp=new THREE.PointLight(0xffb76b,0,6,2);lamp.position.set(-1.5,1.7,1);scene.add(lamp);
const ground=new THREE.Mesh(new THREE.BoxGeometry(7,.2,6),new THREE.MeshStandardMaterial({color:0x797b5b,roughness:1}));
ground.position.y=-.12;ground.receiveShadow=true;scene.add(ground);
const loader=new GLTFLoader(), textureLoader=new THREE.TextureLoader();
const files=["tree_oak","rock_largeA","rock_largeD","plant_bushDetailed","grass_leafsLarge","flower_purpleA","cliff_steps_rock","cliff_top_rock"] as const;
const models=new Map<string,THREE.Object3D>();
const loads=files.map(async name=>{
  const gltf=await loader.loadAsync(new URL(`${name}.glb`,document.baseURI).href);
  gltf.scene.traverse(node=>{if(node instanceof THREE.Mesh){node.castShadow=true;node.receiveShadow=true;}});
  models.set(name,gltf.scene);
});
const actor=textureLoader.loadAsync(new URL("actor.png",document.baseURI).href).then(tex=>{
  tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.NearestFilter;tex.minFilter=THREE.NearestFilter;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,alphaTest:.5}));
  sprite.scale.set(.9,1.15,1);sprite.position.set(.35,.64,1.25);scene.add(sprite);
});
let pixel=true;
function resize(){
  const w=stage!.clientWidth,h=stage!.clientHeight,aspect=w/h,width=aspect<.8?6.5:8.5,height=width/aspect;
  Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});camera.updateProjectionMatrix();
  renderer.setSize(pixel?Math.max(1,Math.floor(w/2)):w,pixel?Math.max(1,Math.floor(h/2)):h,false);
  renderer.domElement.style.imageRendering=pixel?"pixelated":"auto";
}
const observer=new ResizeObserver(resize);observer.observe(stage);resize();
document.querySelectorAll<HTMLButtonElement>("button[data-style]").forEach(b=>b.addEventListener("click",()=>{
  pixel=b.dataset.style==="pixel";document.documentElement.dataset.style=b.dataset.style;
  document.querySelectorAll("button[data-style]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));resize();
}));
document.querySelectorAll<HTMLButtonElement>("button[data-light]").forEach(b=>b.addEventListener("click",()=>{
  const evening=b.dataset.light==="evening";sun.intensity=evening?.7:2.4;hemi.intensity=evening?.8:1.35;
  lamp.intensity=evening?5:0;scene.background=new THREE.Color(evening?0x354a4c:0x697f6c);
  document.documentElement.dataset.light=b.dataset.light;
  document.querySelectorAll("button[data-light]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));
}));
Promise.all([...loads,actor]).then(()=>{
  const place=(name:string,x:number,z:number,scale:number,y=0,rotation=0)=>{
    const source=models.get(name);if(!source)throw new Error(`Missing model ${name}`);
    const object=source.clone(true);object.position.set(x,y,z);object.scale.setScalar(scale);object.rotation.y=rotation;scene.add(object);
  };
  place("tree_oak",-1.45,-1.2,1.35);
  place("cliff_top_rock",-2.65,-1.85,1.35);place("cliff_top_rock",-.05,-2.05,1.35);
  place("cliff_steps_rock",1.85,-1.45,1.25);
  place("rock_largeA",-2.15,.1,1.05);place("rock_largeD",1.1,-.8,.85,0,1.2);
  place("rock_largeD",-3,-1.5,.65,0,.4);place("rock_largeA",2.5,-2,.75,0,-.8);
  place("plant_bushDetailed",-.75,-.7,.8);place("plant_bushDetailed",2.1,.3,.65);
  place("grass_leafsLarge",-2.6,.65,.85);place("grass_leafsLarge",.85,-1.65,.8);
  place("flower_purpleA",-.95,.5,1.3);place("flower_purpleA",1.55,-.25,1.2);
  document.documentElement.dataset.ready="true";
  renderer.setAnimationLoop(()=>{
    controls.update();renderer.render(scene,camera);
    document.documentElement.dataset.drawCalls=String(renderer.info.render.calls);
    document.documentElement.dataset.triangles=String(renderer.info.render.triangles);
    document.documentElement.dataset.geometries=String(renderer.info.memory.geometries);
    document.documentElement.dataset.textures=String(renderer.info.memory.textures);
  });
}).catch(error=>{document.documentElement.dataset.error=String(error);console.error("Nature lab failed",error);});
window.addEventListener("pagehide",()=>{renderer.setAnimationLoop(null);observer.disconnect();controls.dispose();renderer.dispose();});
