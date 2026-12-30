import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SyntheticActorAdapter } from "./actor-adapter";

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
camera.layers.enable(1);
const controls = new OrbitControls(camera, renderer.domElement);
const settings = document.querySelector<HTMLDetailsElement>("#settings");
if (settings) settings.open = window.innerWidth > 600;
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
  garden: { target: [-2.2, 1.1, 2.1], zoom: 1.65 },
  studio: { target: [6.1, 1, -1.5], zoom: 2.2 },
} as const;
function focus(view: keyof typeof views) {
  const selected = views[view];
  controls.target.set(selected.target[0], selected.target[1], selected.target[2]);
  camera.position.copy(controls.target).add(view === "workshop"
    ? new THREE.Vector3(-19, 21, 28)
    : new THREE.Vector3(19, 21, 28));
  camera.zoom = selected.zoom;
  controls.update(); camera.updateProjectionMatrix();
  document.querySelectorAll<HTMLButtonElement>("[data-focus]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.focus === view)));
  document.documentElement.dataset.focus = view;
}
function resetCamera() { focus("campus"); }
focus(window.innerWidth <= 600 ? "workshop" : "campus");
const hemi = new THREE.HemisphereLight(0xd6e8df, 0x4c5541, 2.0);
scene.add(hemi);
// Three.js collects visible lights scene-wide; this is a global fill, not a foliage-only light.
const foliageFill = new THREE.AmbientLight(0xc0d5aa, 1.15);
foliageFill.layers.set(1);
scene.add(foliageFill);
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
  paving: new THREE.MeshStandardMaterial({ color: 0xc3b69a, roughness: 1, side: THREE.DoubleSide }),
  edge: new THREE.MeshStandardMaterial({ color: 0x8e816b, roughness: 1 }),
  cliff: new THREE.MeshStandardMaterial({ color: 0x746e5a, roughness: 1 }),
  soil: new THREE.MeshStandardMaterial({ color: 0x5c7046, roughness: 1 }),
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
function terrain(points: readonly (readonly [number, number])[], bottom: number, height: number, top: THREE.Material, side: THREE.Material) {
  const shape = new THREE.Shape();
  points.forEach(([x, z], index) => {
    if (index === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, [top, side]);
  mesh.position.y = bottom;
  mesh.receiveShadow = true; mesh.castShadow = true; scene.add(mesh);
  return mesh;
}
terrain([[-10,-7.7],[-7.6,-8.25],[-3.3,-7.95],[-1.2,-8.45],[3.1,-8.0],
  [5.5,-7.0],[8.6,-6.8],[9.65,-4.7],[9.35,-1.7],[10,.7],[9.7,3.8],
  [8.6,4.7],[8.55,6.6],[6.5,7.35],[4.4,7.1],[2.5,7.75],[.5,7.3],
  [-1.4,7.85],[-3.8,7.45],[-6.3,7.7],[-8.35,6.7],[-8.7,5.25],[-10,4.0],
  [-9.55,1.9],[-10.3,-.4],[-9.65,-2.8]], -.9, .94, mats.grass, mats.cliff);
// Connected retaining shelves meet the pavilion foundations rather than floating planters.
terrain([[-9.9,-6.8],[-8.6,-7.7],[-3.0,-7.65],[-2.65,-6.25],[2.8,-6.6],
  [3.15,-4.5],[1.8,-3.95],[-2.55,-4.15],[-3.0,-.8],[-5.0,-.55],
  [-6.6,-.85],[-9.1,-.35],[-9.85,-1.4]], .03, .3, mats.soil, mats.edge);
terrain([[2.75,-4.5],[4.25,-5.05],[8.65,-4.7],[9.2,-3.5],[9.1,.35],
  [8.25,1.0],[6.8,.85],[5.3,1.12],[3.3,.55],[2.6,-.7]], .03, .25, mats.soil, mats.edge);
terrain([[-9.8,4.25],[-8.6,3.1],[-7.6,3.35],[-6.6,4.45],[-4.8,5.45],
  [-4.05,6.75],[-6.5,7.15],[-8.3,6.4],[-9.0,5.0]], .04, .13, mats.moss, mats.soil);
terrain([[2.5,5.0],[3.6,3.7],[5.6,3.25],[7.9,3.1],[9.2,3.9],
  [8.35,6.35],[6.4,6.95],[4.2,6.85],[3.15,6.1]], .04, .12, mats.moss, mats.soil);
// Irregular, layered garden islands sit alongside a broad winding promenade.
function island(x: number, z: number, rx: number, rz: number, height: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, height, 12), material);
  mesh.scale.set(rx,1,rz); mesh.position.set(x,height/2,z); mesh.receiveShadow = true; mesh.castShadow = true; scene.add(mesh);
}
// Low, overlapping ground patches replace raised planter-like silhouettes.
for (const [x,z,rx,rz] of [[-6.4,4.4,2.8,1.8],[-3.7,3.9,2.7,1.9],
  [5,4.1,2.8,1.7],[7,4.8,2.2,1.4],[3.6,5.1,1.8,1.2],[-9,-.3,1.3,2.5],[9,-1,1,2.5]]) {
  island(x!,z!,rx!,rz!,.045,mats.moss);
}
// A raised garden shelf gives the landmark a grounded middle terrace.
island(-3.7, 2.65, 3.05, 2.05, .42, mats.edge);
const raisedGarden = new THREE.Mesh(new THREE.CylinderGeometry(1,1,.08,24), mats.moss);
raisedGarden.scale.set(2.98,1,1.98); raisedGarden.position.set(-3.7,.45,2.65);
raisedGarden.receiveShadow = true; scene.add(raisedGarden);
for (const [x,z,w] of [[-6.15,3.55,1],[-5.35,4.15,1],[-4.45,4.42,1],
  [-3.45,4.52,1],[-2.45,4.35,1],[-1.55,3.95,.8]]) {
  box(x!, .25, z!, w!, .42, .20, mats.edge);
}
for (let i=0;i<3;i++) box(-.8, .09 + i*.075, 2.45 - i*.23, 1.7, .15, .46, mats.stone);
for (const [x1,z1,x2,z2] of [[-9.2,4.35,-8.4,5.3],[-8.4,5.3,-7.2,5.95],
  [-7.2,5.95,-5.7,6.4],[3.3,5.9,4.5,6.35],[4.5,6.35,6.0,6.38],
  [6.0,6.38,7.4,5.9]]) {
  beamBetween(x1!,z1!,x2!,z2!,.14,.22,mats.edge);
}
function walkway(points: [number, number][], width: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x,z]) => new THREE.Vector3(x, .07, z)));
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = [];
  for (let i=0;i<=40;i++) {
    const p = curve.getPoint(i/40), tangent = curve.getTangent(i/40);
    const nx = -tangent.z * width / 2, nz = tangent.x * width / 2;
    vertices.push(p.x+nx,p.y,p.z+nz,p.x-nx,p.y,p.z-nz);
    uvs.push(0,i/8,1,i/8);
    if (i<40) { const j=i*2; indices.push(j,j+2,j+1,j+1,j+2,j+3); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, mats.paving);
  mesh.receiveShadow = true; scene.add(mesh);
}
walkway([[-3.4,7.3],[-1.8,5.6],[0,4.0],[1.7,2.1],[4.4,.15]], 1.55);
walkway([[-6.0,-.2],[-3.8,.4],[-1.4,1.2],[0,4.0]], .8);
walkway([[1.1,2.9],[2.5,2.1],[3.8,1.4],[5.8,.7]], 1.05);
walkway([[-5.7,-.12],[-4.7,.45],[-3.4,.65],[-1.4,1.15],[.1,3.1]], .68);
walkway([[.1,-3.95],[.6,-2.5],[1.35,-1.0],[1.8,.6],[2.0,1.9]], .72);
for (const [x,z,w,d] of [[-5,-.35,2.4,.85],[-3.4,.1,1.5,.8],[-1.9,.45,1.5,.75],
  [0,-4.1,2.8,.7],[1.8,-3.3,1.2,.7],[3.3,-1.8,1.1,.8]]) {
  island(x!,z!,w!/2,d!/2,.065,mats.stone);
}
function pavilion(cx: number, cz: number, w: number, d: number, h: number, floor: THREE.Material) {
  box(cx, .25, cz, w, .5, d, mats.edge);
  box(cx, .52, cz, w-.12, .08, d-.12, floor);
  box(cx, .55+h/2, cz-d/2+.1, w, h, .2, mats.wall);
  box(cx-w/2+.1, .55+h/2, cz-d/2+.85, .2, h, 1.7, mats.wall);
  for (const x of [cx-w/2+.12, cx+w/2-.12]) for (const z of [cz-d/2+.12, cz+d/2-.12]) box(x, .55+h/2, z, .16, h, .16, mats.dark);
  box(cx, .55+h, cz-d/2+.15, w+.35, .2, .4, mats.dark);
  for (const x of [cx-w/2+.1, cx+w/2-.1]) box(x, .55+h, cz, .2, .18, d+.25, mats.dark);
  box(cx+w/2-.12, 1.65, cz-.6, .04, 1.9, d-1.6, mats.glass);
}
pavilion(-6.1, -3.1, 6.2, 5.3, 2.7, mats.wood);
pavilion(6.1, -1.7, 5.4, 4.4, 2.2, mats.wood);
pavilion(0, -6.05, 5.4, 3.4, 3.5, mats.stone);
// A connected stone plinth and taller enclosed rear volumes establish a hillside section.
box(-2.95,.31,-4.65,.42,.62,3.1,mats.edge);
box(2.85,.3,-4.05,.42,.60,2.4,mats.edge);
box(0,.29,-4.25,5.4,.58,.35,mats.edge);
box(-6.1,.3,-.42,6.0,.6,.3,mats.edge);
box(6.1,.28,.52,5.2,.56,.3,mats.edge);
// The back-of-house tower and studio end bay create distinct inhabited silhouettes.
box(-8.35,2.4,-5.55,1.55,3.75,.48,mats.wall);
box(-8.35,4.35,-5.5,1.9,.19,1.25,mats.roof);
box(-8.35,4.63,-5.78,1.5,.4,.7,mats.dark);
box(2.25,2.55,-7.45,.8,4.0,.48,mats.wall);
box(2.25,4.65,-7.25,1.05,.18,1.2,mats.roof);
box(8.35,1.85,-3.4,.45,2.7,1.1,mats.wall);
box(8.35,3.28,-3.2,1.15,.18,1.65,mats.roof);
// Glazed cutaway end facades retain open sightlines into the rooms.
for (const x of [-8.65,-7.65,-6.65,-5.65,-4.65,-3.65]) {
  box(x,2.0,-5.7,.86,1.9,.035,mats.glass);
  box(x-.46,2.0,-5.66,.08,2.0,.08,mats.dark);
}
for (const z of [-3.35,-2.55,-1.75,-.95]) {
  box(8.78,1.72,z,.04,1.8,.68,mats.glass);
  box(8.75,1.72,z-.38,.08,1.9,.08,mats.dark);
}
box(-2.95,2.95,-5.9,.13,.14,3.0,mats.dark);
box(2.9,2.85,-5.8,.13,.14,2.5,mats.dark);
box(0,2.85,-4.58,5.8,.14,.14,mats.dark);
// A covered rear gallery links the workshop and library rooflines.
box(-2.95,2.6,-5.45,.32,4.15,.42,mats.wall);
box(-2.95,4.32,-5.55,.72,.18,2.2,mats.roof);
const galleryRoof = box(-1.85,3.3,-5.95,2.1,.16,1.55,mats.roof);
galleryRoof.rotation.x = -.24;
for (const x of [-2.7,-1.9,-1.1]) {
  box(x,2.55,-5.2,.65,.95,.04,mats.glass);
  box(x-.36,2.55,-5.16,.08,1.05,.08,mats.dark);
}
// Deep roof edges and stone end bays provide silhouette without roofing over the work areas.
const pitchedWorkshop = box(-7.35,3.69,-5.0,2.3,.16,2.0,mats.roof);
pitchedWorkshop.rotation.x = -.32;
const pitchedStudio = box(7.7,3.15,-3.05,2.15,.16,1.75,mats.roof);
pitchedStudio.rotation.x = .27;
box(-9.0,1.55,-4.95,.34,1.9,1.2,mats.wall);
box(8.7,1.55,-3.25,.32,1.9,1.1,mats.wall);
for (const x of [-8.65,-7.65,-6.65,-5.65,-4.65,-3.65]) {
  box(x,2.8,-5.71,.73,.11,.08,mats.dark);
}
// Asymmetrical roof fragments preserve the cutaway view while giving each building a silhouette.
const workshopRoof = box(-6.1, 3.4, -5.18, 7.0, .16, 1.85, mats.roof);
workshopRoof.rotation.x = -.22;
for (let x=-8.7;x<-3.4;x+=.95) box(x,3.22,-3.3,.1,.12,4.4,mats.wood);
const studioRoof = box(6.1, 3.0, -3.3, 5.9, .16, 1.3, mats.roof);
studioRoof.rotation.x = .28;
for (let x=3.8;x<8.7;x+=1.05) box(x,2.8,-1.7,.1,.12,3.9,mats.wood);
const libraryRoof = box(0,4.28,-7.2,5.9,.18,1.3,mats.roof);
libraryRoof.rotation.x = -.3;
// Three different roof profiles and end walls imply enclosed depth behind the cutaway.
const workshopWing = box(-8.9,2.05,-4.7,.32,3,2.1,mats.wall);
workshopWing.castShadow = true;
const wingRoof = box(-8.8,3.68,-4.65,1.35,.17,2.5,mats.roof);
wingRoof.rotation.z = -.36;
box(-8.72,2.2,-3.62,.12,1.6,.1,mats.dark);
box(-8.72,2.2,-4.12,.12,1.6,.1,mats.dark);
box(2.55,2.0,-6.55,.22,2.9,2.15,mats.wall);
const libraryUpper = box(-.1,4.62,-7.05,4.6,.16,1.6,mats.roof);
libraryUpper.rotation.x = .18;
box(-1.85,3.65,-7.0,.12,1.2,.12,mats.wood);
box(1.7,3.65,-7.0,.12,1.2,.12,mats.wood);
box(8.65,1.65,-2.8,.22,2.25,2.0,mats.wall);
const studioAwning = box(7.7,2.55,-.05,2.0,.12,1.2,mats.roof);
studioAwning.rotation.x = .22;
box(8.55,1.55,.35,.14,1.95,.14,mats.dark);
// Grounded masonry piers, framed side glazing, and overhangs give depth without closing the front.
for (const [x,z,h] of [[-9.05,-5.55,3.2],[-3.18,-5.55,3.2],[2.55,-7.55,3.6],[8.65,-3.78,2.65]]) {
  box(x!, .55+h!/2, z!, .42,h!,.42,mats.wall);
}
for (const z of [-4.7,-3.7,-2.7]) {
  box(-9.0,1.75,z,.055,2.1,.82,mats.glass);
  box(-8.98,1.75,z-.45,.11,2.15,.10,mats.dark);
}
for (const z of [-3.3,-2.4,-1.5]) {
  box(8.65,1.55,z,.055,1.8,.75,mats.glass);
  box(8.62,1.55,z-.43,.1,1.85,.1,mats.dark);
}
box(-6.1,3.36,-5.55,7.3,.16,.28,mats.dark);
box(6.1,2.78,-3.8,6.1,.16,.28,mats.dark);
// Open-front silhouettes: a workshop sawtooth, library clerestory and studio porch.
for (const x of [-7.8,-5.7]) {
  const plane = box(x,3.53,-4.35,1.65,.12,1.55,mats.roof);
  plane.rotation.x = -.35;
  box(x,3.4,-3.68,1.6,.24,.08,mats.glass);
}
for (let x=-1.9;x<=1.9;x+=.8) {
  box(x,3.68,-7.12,.58,.5,.08,mats.glass);
  box(x-.32,3.68,-7.04,.06,.55,.08,mats.dark);
}
box(5.6,1.1,.2,1.4,.1,.75,mats.wood);
for (const x of [5,6.2]) box(x,.8,.2,.1,.6,.1,mats.dark);
box(-2.2,3.65,-7.05,.55,1.4,.55,mats.edge);
for (const x of [-8.85,-7.95,-7.05,-6.15,-5.25,-4.35,-3.45]) box(x,2,-5.62,.06,2.1,.08,mats.dark);
for (const x of [3.55,4.55,5.55,6.55,7.55,8.55]) box(x,1.8,-3.85,.06,1.7,.08,mats.dark);
box(7.7,1.9,-3.85,1.45,.85,.08,mats.rug);
box(4.5,1.7,-3.85,1.15,.85,.08,mats.wall);
for (let i=0;i<3;i++) box(-6.1, .12+i*.1, -.28-i*.25, 2.8, .2, .5, mats.edge);
for (let i=0;i<3;i++) box(6.1, .12+i*.1, .82-i*.25, 2.4, .2, .5, mats.edge);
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
table(-3.9,-4.75,1.0,.65);
box(-3.9,1.15,-4.75,.4,.25,.3,mats.rug);
box(-8.3,1.08,-2.05,.25,.18,.25,mats.lamp);
box(6.2,.58,-1.7,3.8,.06,2.4,mats.rug);
table(6.2,-1.7,2.5,1.05);
for (const x of [5.05,7.35]) for (const z of [-2.5,-.9]) box(x,.67,z,.52,.45,.52,mats.wood);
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
for (let x=4.05;x<5.05;x+=.35) for (let y=1.5;y<2.1;y+=.35) box(x,y,-3.76,.28,.25,.03,mats.stone);
box(8.0,1.1,-2.9,.8,1.05,.48,mats.wood);
for (const y of [.83,1.14,1.45]) box(8, y, -2.63, .67,.05,.1,mats.wall);
box(1.6,.82,-4.8,1.0,.38,.55,mats.rug);
for (const x of [1.2,2.0]) box(x,.6,-4.8,.1,.25,.1,mats.dark);
// A small garden shelter and low stone edging do not occupy the studio sightline.
for (const x of [4.6,8.2]) for (const z of [3.4,5.4]) box(x,1.3,z,.14,2.5,.14,mats.wood);
for (const z of [3.4,5.4]) box(6.4,2.58,z,3.8,.16,.17,mats.wood);
for (let x=4.7;x<=8.1;x+=.55) box(x,2.67,4.4,.12,.12,2.2,mats.wood);
table(6.4,4.4,2.2,.9);
const lanterns: THREE.PointLight[] = [];
for (const [x,z] of [[-2.5,1.5],[2.5,1.5],[-8,-1],[8,-1],[0,-5]]) {
  box(x!, .48, z!, .18, .88, .18, mats.dark);
  box(x!, .9, z!, .29, .3, .29, mats.lamp);
  const light = new THREE.PointLight(0xffc777, 0, 5, 2); light.position.set(x!,1,z!); scene.add(light); lanterns.push(light);
}
const textureLoader = new THREE.TextureLoader();
const foliage: THREE.Mesh[] = [];
async function surface(name: string, material: THREE.MeshStandardMaterial, repeat: number) {
  const texture = await textureLoader.loadAsync(new URL(`${name}.png`, document.baseURI).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat,repeat);
  material.map = texture; material.color.setHex(0xffffff); material.needsUpdate = true;
}
async function plant(file: string, x: number, y: number, z: number, width: number, height: number) {
  const texture = await textureLoader.loadAsync(new URL(file, document.baseURI).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter; texture.minFilter = THREE.NearestFilter;
  const material = new THREE.MeshStandardMaterial({ map: texture, alphaTest: .5, side: THREE.DoubleSide, roughness: 1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y + height / 2, z);
  mesh.layers.enable(1);
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: texture, alphaTest: .5, side: THREE.DoubleSide });
  foliage.push(mesh); scene.add(mesh); return mesh;
}
const actors = [[-7.3,-1.05],[-5.3,-1.05],[-7.3,-3.05],[-5.3,-3.05],[5.3,-.6],[7.1,-.6],[0,-4.75]];
const assets = [plant("tree.png",-5.1,.49,2.4,4.8,4.8),
  ...([
    [-9, 4.9, 0], [-8.1, 5.3, 1], [-7.1, 5.5, 3], [-6.0, 5.2, 9], [-5.0, 5.4, 13],
    [2.4, 5.4, 0], [3.4, 5.9, 3], [4.6, 6.3, 13], [5.9, 6.3, 9], [7, 6.2, 1], [8.2, 6.0, 3],
    [3.5, 3.8, 2], [4.5, 3.2, 0], [7.6, 3.0, 9], [8.8, 3.4, 1],
    [-9, -.3, 9], [-8.7, .8, 1], [8.9, -.4, 0], [8.7, 1.0, 13],
  ] as const).map(([x,z,index]) => plant(`landscape-${index}.png`,x, .05,z,1.2,1.2)),
  ...([
    [-6.0,2.2,0,1.3],[-5.8,3.1,9,1.5],[-5.2,3.8,1,1.15],[-4.4,3.9,3,1.25],
    [-3.6,3.8,13,1.1],[-2.8,3.5,0,1.35],[-2.0,3.0,1,1.1],[-1.8,2.0,2,1.3],
    [-5.2,1.1,2,1.3],[-4.4,1.0,3,1.15],[-3.1,1.0,9,1.3],[-2.2,1.3,13,1.1],
  ] as const).map(([x,z,index,size]) => plant(`landscape-${index}.png`,x,.49,z,size,size))];
const textures = [surface("world-stone",mats.wall,1), surface("world-stone",mats.paving,1)];
const modes = {
  day: { sky: 0x536e68, sun: 0xffedc4, sunPower: 3.2, ambient: 2, foliage: 1.15, lamps: 0, emission: .5 },
  golden: { sky: 0x756d62, sun: 0xffbe77, sunPower: 2.6, ambient: 1.55, foliage: .95, lamps: 4, emission: 1.3 },
  evening: { sky: 0x334b5b, sun: 0x899fcb, sunPower: .8, ambient: .95, foliage: .7, lamps: 8, emission: 2.2 },
};
function setLight(mode: keyof typeof modes) {
  const m = modes[mode]; scene.background = new THREE.Color(m.sky); sun.color.setHex(m.sun); sun.intensity = m.sunPower;
  hemi.intensity = m.ambient; mats.lamp.emissiveIntensity = m.emission;
  foliageFill.intensity = m.foliage;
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
  const aspect = stage!.clientWidth/stage!.clientHeight;
  const vertical = Math.max(17, 26/aspect);
  camera.left = -vertical*aspect/2; camera.right = vertical*aspect/2;
  camera.top = vertical/2; camera.bottom = -vertical/2;
  camera.updateProjectionMatrix(); renderer.setSize(stage!.clientWidth,stage!.clientHeight);
}
window.addEventListener("resize", resize); resize(); setLight("day");
const stageObserver = new ResizeObserver(resize);
stageObserver.observe(stage);
let adapter: SyntheticActorAdapter | undefined;
let sharedActorTexture: THREE.Texture | undefined;
window.addEventListener("pagehide", () => { renderer.setAnimationLoop(null); stageObserver.disconnect(); adapter?.dispose(); sharedActorTexture?.dispose(); controls.dispose(); renderer.dispose(); });
Promise.all([Promise.all(assets), Promise.all(textures), textureLoader.loadAsync(new URL("actor.png", document.baseURI).href)]).then(([, , actorTexture]) => {
  sharedActorTexture = actorTexture;
  actorTexture.colorSpace = THREE.SRGBColorSpace;
  actorTexture.magFilter = THREE.NearestFilter; actorTexture.minFilter = THREE.NearestFilter;
  adapter = new SyntheticActorAdapter(scene, actorTexture);
  actors.forEach(([x,z], index) => adapter!.upsert(`worker-${index + 1}`, { x: x!, y: .56, z: z! }));
  adapter.upsert("walker", { x: 0, y: .14, z: 4.5 });
  const chooser = document.querySelector<HTMLSelectElement>("#worker-select");
  function showSelection(selected: string | null) {
    if (chooser) chooser.value = selected ?? "";
    const status = document.querySelector("#selection");
    if (status) status.textContent = selected ? `Selected: ${selected} (synthetic)` : "No worker selected";
  }
  chooser?.addEventListener("change", () => showSelection(adapter!.select(chooser.value || null)));
  const raycaster = new THREE.Raycaster();
  let down: { x: number; y: number } | undefined;
  renderer.domElement.addEventListener("pointerdown", event => { down = { x: event.clientX, y: event.clientY }; });
  renderer.domElement.addEventListener("pointerup", event => {
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) { down = undefined; return; }
    down = undefined;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
    showSelection(adapter!.pick(raycaster));
  });
  document.documentElement.dataset.ready = "true";
  let lastFrame = 0;
  renderer.setAnimationLoop(time => {
    if (time - lastFrame < 50) return;
    lastFrame = time;
    adapter!.upsert("walker", { x: Math.sin(time/3000)*1.25, y: .14, z: 4.5 });
    for (const mesh of foliage) mesh.rotation.y = Math.atan2(camera.position.x - mesh.position.x, camera.position.z - mesh.position.z);
    controls.update(); renderer.render(scene,camera);
  });
}).catch(error => {
  document.documentElement.dataset.error = String(error);
  console.error("Experiment assets failed to load", error);
});
