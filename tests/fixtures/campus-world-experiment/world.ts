import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

// Standalone visual experiment: no app, provider, persistence, or production scene imports.
const stage = document.querySelector<HTMLElement>("#stage");
if (!stage) throw new Error("Missing experiment stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x536e68);
const camera = new THREE.OrthographicCamera(-12, 12, 9, -9, .1, 150);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, .8, 0);
controls.enableDamping = true;
controls.minPolarAngle = .45;
controls.maxPolarAngle = 1.17;
controls.minZoom = .7;
controls.maxZoom = 5;
controls.enablePan = false;
const views = {
  campus: { target: [0, .8, 0], zoom: 1 },
  workshop: { target: [-6.1, 1, -3], zoom: 2.2 },
  garden: { target: [-1.4, .8, 2.7], zoom: 1.8 },
  studio: { target: [6.1, 1, -3], zoom: 2.2 },
} as const;
function focus(view: keyof typeof views) {
  const selected = views[view];
  controls.target.set(selected.target[0], selected.target[1], selected.target[2]);
  camera.position.copy(controls.target).add(new THREE.Vector3(19, 21, 28));
  camera.zoom = selected.zoom * (window.innerWidth < 600 && view !== "campus" ? 1.5 : 1);
  controls.update(); camera.updateProjectionMatrix();
  document.querySelectorAll<HTMLButtonElement>("[data-focus]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.focus === view)));
  document.documentElement.dataset.focus = view;
}
function resetCamera() { focus("campus"); }
resetCamera();
const hemi = new THREE.HemisphereLight(0xd6e8df, 0x4c5541, 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffedc4, 3.2);
sun.position.set(-12, 22, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: .5, far: 70 });
sun.shadow.bias = -.0004;
scene.add(sun);
const mats = {
  grass: new THREE.MeshStandardMaterial({ color: 0x6d8250, roughness: 1 }),
  moss: new THREE.MeshStandardMaterial({ color: 0x516a42, roughness: 1 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xc3b69a, roughness: 1 }),
  edge: new THREE.MeshStandardMaterial({ color: 0x8e816b, roughness: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x967047, roughness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x39443d, roughness: 1 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xd8c6a5, roughness: 1 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x4a514b, roughness: 1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x98c6ba, transparent: true, opacity: .25, roughness: .3, depthWrite: false }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x718c4a, roughness: 1 }),
  flower: new THREE.MeshStandardMaterial({ color: 0xcda1a1, roughness: 1 }),
  rug: new THREE.MeshStandardMaterial({ color: 0xa96050, roughness: 1 }),
  screen: new THREE.MeshStandardMaterial({ color: 0x354f52, emissive: 0x253d3b, emissiveIntensity: .4 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xffdc91, emissive: 0xffb55c, emissiveIntensity: .5 }),
};
function box(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); return mesh;
}
function beamBetween(x1: number, z1: number, x2: number, z2: number, y: number, width: number, material: THREE.Material) {
  const mesh = box((x1+x2)/2, y, (z1+z2)/2, Math.hypot(x2-x1, z2-z1), width, width, material);
  mesh.rotation.y = -Math.atan2(z2-z1, x2-x1);
}
box(0, -.55, 0, 20, 1, 16, mats.edge);
box(0, -.02, 0, 20, .1, 16, mats.grass);
// Broad paved cross connects the three independent, open-front buildings.
box(0, .04, 1.5, 4.1, .12, 12.5, mats.stone);
box(0, .04, 1.6, 17.5, .12, 3.1, mats.stone);
for (let x = -8; x <= 8; x += 1.1) for (let z = .35; z <= 2.8; z += 1.15) {
  box(x, .12, z, 1.02, .035, 1.03, (Math.round(x * 10 + z * 10) % 3 === 0) ? mats.wall : mats.stone);
}
for (let z = -4; z <= 6.5; z += 1.12) for (let x = -1.5; x <= 1.5; x += 1.04) {
  if (z < -.25 || z > 3.4) box(x, .12, z, .96, .035, 1.02, mats.stone);
}
function pavilion(cx: number, cz: number, w: number, d: number, floor: THREE.Material) {
  box(cx, .18, cz, w, .36, d, mats.edge);
  box(cx, .38, cz, w-.12, .08, d-.12, floor);
  // Rear wall and a short side return leave the interiors visibly open.
  box(cx, 1.65, cz-d/2+.1, w, 2.6, .2, mats.wall);
  box(cx-w/2+.1, 1.65, cz-d/2+.75, .2, 2.6, 1.5, mats.wall);
  for (const x of [cx-w/2+.12, cx+w/2-.12]) for (const z of [cz-d/2+.12, cz+d/2-.12]) box(x, 1.8, z, .16, 2.85, .16, mats.dark);
  box(cx, 3.23, cz-d/2+.15, w+.35, .22, .45, mats.roof);
  box(cx, 3.23, cz+d/2-.12, w+.35, .18, .2, mats.dark);
  for (const x of [cx-w/2+.1, cx+w/2-.1]) box(x, 3.23, cz, .2, .18, d+.25, mats.dark);
  // Roof at the back, with open rafters across the rest for visibility.
  box(cx, 3.37, cz-d/2+.7, w+.5, .12, 1.55, mats.roof);
  for (let x = cx-w/2+.7; x < cx+w/2; x += 1.05) box(x, 3.27, cz, .11, .13, d, mats.wood);
  box(cx+w/2-.12, 1.65, cz-.6, .04, 1.9, d-1.6, mats.glass);
}
pavilion(-6.1, -3.1, 6.2, 5.3, mats.wood);
pavilion(6.1, -3.1, 6.2, 5.3, mats.wood);
pavilion(0, -6.05, 5.8, 3.4, mats.stone);
// Different roof crowns keep the individual buildings legible in overview.
const workshopRoof = box(-6.1, 3.55, -5.35, 6.8, .14, 1.9, mats.roof);
workshopRoof.rotation.x = -.16;
const studioRoof = box(6.1, 3.55, -5.3, 6.8, .14, 1.9, mats.roof);
studioRoof.rotation.x = .18;
box(0, 3.52, -7.24, 6.2, .15, 1.2, mats.roof);
for (const x of [-8.85,-7.95,-7.05,-6.15,-5.25,-4.35,-3.45]) box(x,2,-5.62,.06,2.1,.08,mats.dark);
for (const x of [3.45,4.35,5.25,6.15,7.05,7.95,8.85]) box(x,2,-5.62,.06,2.1,.08,mats.dark);
box(7.7,1.9,-5.48,1.45,.85,.08,mats.rug);
box(4.5,1.7,-5.46,1.15,.85,.08,mats.wall);
for (const x of [-6.1, 6.1]) {
  box(x, .12, -.23, 2.8, .2, .5, mats.edge);
  box(x, .19, -.3, 2.7, .07, .46, mats.stone);
}
function table(x: number, z: number, w = 1.45, d = .76) {
  box(x, .98, z, w, .13, d, mats.wood);
  for (const dx of [-w/2+.13, w/2-.13]) for (const dz of [-d/2+.13, d/2-.13]) box(x+dx, .68, z+dz, .1, .55, .1, mats.dark);
}
function desk(x: number, z: number) {
  table(x,z);
  box(x, 1.34, z-.23, .62, .43, .08, mats.dark);
  box(x, 1.34, z-.18, .53, .34, .025, mats.screen);
  box(x, 1.07, z+.15, .55, .04, .2, mats.wall);
  box(x, .64, z+.68, .55, .16, .55, mats.dark);
  box(x, .93, z+.91, .55, .6, .1, mats.dark);
}
desk(-7.3,-4.0); desk(-5.3,-4.0); desk(-7.3,-2.05); desk(-5.3,-2.05);
box(6.2,.43,-3.0,3.8,.06,2.4,mats.rug);
table(6.2,-3.0,2.5,1.05);
for (const x of [5.05,7.35]) for (const z of [-3.8,-2.2]) box(x,.67,z,.52,.45,.52,mats.wood);
for (let x = -2; x <= 2; x += .7) {
  box(x,1.4,-7.55,.64,1.9,.26,mats.wood);
  for (let y = .8; y < 2.2; y += .45) box(x,y,-7.36,.55,.06,.22,mats.wall);
}
table(0,-5.7,2.3,.8);
// Workbench shelves, library volumes and a studio pin-up distinguish the interiors.
for (let x=-8.5; x<-3.5; x+=.65) {
  box(x,2.0,-5.46,.06,1.2,.18,mats.dark);
  box(x,1.55,-5.3,.48,.08,.28,mats.wood);
  box(x,2.15,-5.3,.48,.08,.28,mats.wood);
}
for (let x=-1.85; x<2; x+=.28) {
  box(x,1.08,-7.28,.19,.4,.18,Math.round((x+2)*10)%3 ? mats.rug : mats.dark);
  box(x,1.54,-7.28,.19,.36,.18,Math.round((x+2)*10)%2 ? mats.wood : mats.screen);
}
for (let x=4.05;x<5.05;x+=.35) for (let y=1.5;y<2.1;y+=.35) box(x,y,-5.4,.28,.25,.03,mats.stone);
// Courtyard planting beds and an open timber pergola.
for (const [x,z,w,d] of [[-3.1,3.8,2.8,2.2],[3.3,4,2.5,2.2],[-8,4.7,2.2,2.1],[8,4.7,2.2,2.1]]) {
  box(x!, .16, z!, w!, .32, d!, mats.edge);
  box(x!, .34, z!, w!-.15, .1, d!-.15, mats.moss);
  for (let i=0;i<7;i++) {
    const ox = Math.sin(i*4.4)*w!*.37, oz = Math.cos(i*3.1)*d!*.32;
    const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(.25+(i%3)*.07, 0), i%3 === 0 ? mats.flower : mats.leaf);
    shrub.position.set(x!+ox,.56,z!+oz); shrub.castShadow = true; scene.add(shrub);
  }
}
for (const x of [4.6,8.5]) for (const z of [1.0,3.4]) box(x,1.4,z,.15,2.7,.15,mats.wood);
for (const z of [1.0,3.4]) box(6.55,2.75,z,4.1,.16,.17,mats.wood);
for (let x=4.7;x<=8.4;x+=.55) box(x,2.84,2.2,.12,.12,2.7,mats.wood);
table(6.55,2.2,2.2,.9);
const lanterns: THREE.PointLight[] = [];
for (const [x,z] of [[-2.5,1.5],[2.5,1.5],[-8,-1],[8,-1],[0,-5]]) {
  box(x!, .48, z!, .18, .88, .18, mats.dark);
  box(x!, .9, z!, .29, .3, .29, mats.lamp);
  const light = new THREE.PointLight(0xffc777, 0, 5, 2); light.position.set(x!,1,z!); scene.add(light); lanterns.push(light);
}
const textureLoader = new THREE.TextureLoader();
async function surface(name: string, material: THREE.MeshStandardMaterial, repeat: number) {
  const texture = await textureLoader.loadAsync(new URL(`${name}.png`, document.baseURI).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat,repeat);
  material.map = texture; material.color.setHex(0xffffff); material.needsUpdate = true;
}
async function sprite(file: string, x: number, y: number, z: number, width: number, height: number) {
  const texture = await textureLoader.loadAsync(new URL(file, document.baseURI).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: .5 }));
  sprite.scale.set(width,height,1); sprite.position.set(x,y+height/2,z); scene.add(sprite); return sprite;
}
const actors = [[-7.3,-1.05],[-5.3,-1.05],[-7.3,-3.05],[-5.3,-3.05],[5.3,-1.8],[7.1,-2.0],[0,-4.75]];
const assets = [sprite("tree.png",-3.1,.4,3.8,4.4,4.4),
  ...actors.map(([x,z]) => sprite("actor.png",x!, .42,z!, .9,1.15)),
  sprite("actor.png",0,.14,4.5,.9,1.15),
  ...[[-8,4.7],[-7.5,4.6],[-3.9,3.9],[-2.2,3.8],[2.5,4.1],[3.6,4.0],[7.5,4.8],[8.4,4.6],
    [-9,-.3],[-8.3,.1],[8.5,.1],[9,-.3]].map(([x,z]) => sprite("world-plant.png",x!, .35,z!,1.1,1.1))];
const walkerIndex = actors.length + 1;
const textures = [surface("world-stone",mats.wall,1), surface("world-timber",mats.wood,1),
  surface("world-roof",mats.roof,1), surface("world-ground",mats.grass,2)];
const modes = {
  day: { sky: 0x536e68, sun: 0xffedc4, sunPower: 3.2, ambient: 2, lamps: 0, emission: .5 },
  golden: { sky: 0x756d62, sun: 0xffbe77, sunPower: 2.6, ambient: 1.55, lamps: 4, emission: 1.3 },
  evening: { sky: 0x334b5b, sun: 0x899fcb, sunPower: .8, ambient: .95, lamps: 8, emission: 2.2 },
};
function setLight(mode: keyof typeof modes) {
  const m = modes[mode]; scene.background = new THREE.Color(m.sky); sun.color.setHex(m.sun); sun.intensity = m.sunPower;
  hemi.intensity = m.ambient; mats.lamp.emissiveIntensity = m.emission;
  lanterns.forEach(light => { light.intensity = m.lamps; });
  document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.light === mode)));
  document.documentElement.dataset.light = mode;
}
document.querySelectorAll<HTMLButtonElement>("[data-light]").forEach(button => button.addEventListener("click", () => {
  const mode = button.dataset.light;
  if (mode === "day" || mode === "golden" || mode === "evening") setLight(mode);
}));
document.querySelector("#reset")?.addEventListener("click", resetCamera);
document.querySelectorAll<HTMLButtonElement>("[data-focus]").forEach(button => button.addEventListener("click", () => {
  const view = button.dataset.focus;
  if (view === "campus" || view === "workshop" || view === "garden" || view === "studio") focus(view);
}));
function resize() {
  const aspect = window.innerWidth/window.innerHeight;
  const vertical = Math.max(17, 26/aspect);
  camera.left = -vertical*aspect/2; camera.right = vertical*aspect/2;
  camera.top = vertical/2; camera.bottom = -vertical/2;
  camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth,window.innerHeight);
}
window.addEventListener("resize", resize); resize(); setLight("day");
window.addEventListener("pagehide", () => { renderer.setAnimationLoop(null); controls.dispose(); renderer.dispose(); });
Promise.all([Promise.all(assets), ...textures]).then(([loaded]) => {
  const walker = loaded[walkerIndex]!;
  document.documentElement.dataset.ready = "true";
  let lastFrame = 0;
  renderer.setAnimationLoop(time => {
    if (time - lastFrame < 50) return;
    lastFrame = time;
    walker.position.x = Math.sin(time/3000)*1.25;
    controls.update(); renderer.render(scene,camera);
  });
}).catch(error => {
  document.documentElement.dataset.error = String(error);
  console.error("Experiment assets failed to load", error);
});
