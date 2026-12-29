import * as THREE from "three";
import { spatialOverviewFieldOfView } from "../../agent-inc/game/camera-tilt";
import { sampleDaylight, simulationSecondsForClockTime } from "../../agent-inc/game/lighting";
import { createNormalizedSpriteDepthMaterial, createNormalizedSpriteMaterial, createSpriteNormalMap } from "../../agent-inc/game/sprite-normalization";
import { createWorldLighting } from "../../agent-inc/game/world-lighting";
import { livingCampusDraft } from "./living-campus-draft";

// This isolated comparison is never passed to createWorld or an environment pack.
const env = livingCampusDraft();
const params = new URLSearchParams(location.search);
const hour = Number(params.get("hour") ?? "16");
const close = params.get("view") === "close";
const architecture = params.get("set") === "architecture";
if (architecture) {
  const header = document.querySelector("header");
  if (!header) throw new Error("Missing review label.");
  header.textContent = "ISOLATED REVIEW · not a room or approval | Left to right: screen, pier, window, planter · approved character and desk";
}
const root = document.getElementById("stage");
if (!root) throw new Error("Missing review stage.");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171b1b);
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(root.clientWidth, root.clientHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
root.appendChild(renderer.domElement);
const aspect = root.clientWidth / root.clientHeight;
const camera = new THREE.PerspectiveCamera(env.camera.fieldOfView, aspect, 0.1, 100);
camera.position.set(...env.camera.position);
camera.lookAt(...env.camera.target);
const layout = env.spatialLayout!;
camera.fov = spatialOverviewFieldOfView(env.camera.position, env.camera.target,
  { ...env.room, height: Math.max(...layout.walls.map(wall => wall.height + 0.09),
    ...(layout.overheads ?? []).map(item => item.bottom + item.height)) }, aspect, env.camera.fieldOfView);
if (close) {
  const distance = new THREE.Vector3(...env.camera.position).distanceTo(new THREE.Vector3(0, 0.4, 0));
  const minimumHalfWidth = THREE.MathUtils.lerp(7.3, env.room.halfWidth + 2.6, THREE.MathUtils.smoothstep(root.clientWidth, 390, 900));
  camera.fov = Math.min(camera.fov, THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(
    Math.tan(THREE.MathUtils.degToRad(14)), minimumHalfWidth / (distance * aspect)))));
  camera.zoom = env.camera.interaction.zoom.focused;
}
camera.updateProjectionMatrix();
const light = sampleDaylight(simulationSecondsForClockTime(hour / 24, env.daylightMotion), env.daylight, env.daylightMotion);
const ambient = new THREE.AmbientLight();
const bounce = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
createWorldLighting(env, ambient, bounce, sun)(light);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 0.8;
sun.shadow.camera.left = -env.camera.shadowExtent;
sun.shadow.camera.right = env.camera.shadowExtent;
sun.shadow.camera.top = env.camera.shadowExtent;
sun.shadow.camera.bottom = -env.camera.shadowExtent;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.006;
scene.add(ambient, bounce, sun);
const night = THREE.MathUtils.clamp(1 - light.sun / env.lightingResponse.nightSunReference, 0, 1);
for (const definition of env.localLights) {
  const local = new THREE.PointLight(definition.color, definition.intensity * (1 + (definition.nightBoost ?? 0) * night),
    definition.distance, definition.decay);
  local.position.set(...definition.position);
  scene.add(local);
}
renderer.toneMappingExposure = 1.34 - night * 0.16;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), new THREE.MeshStandardMaterial({ color: layout.groundColor }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const textureLoader = new THREE.TextureLoader();
const rootUrl = "/assets/hd2d/happymachines-assets/";
async function sprite(file: string, width: number, height: number, anchor: readonly [number, number],
  worldHeight: number, x: number) {
  const texture = await textureLoader.loadAsync(rootUrl + file);
  if (texture.image.width !== width || texture.image.height !== height) throw new Error(`Unexpected dimensions for ${file}`);
  const normal = createSpriteNormalMap(texture);
  const worldWidth = worldHeight * width / height;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldWidth, worldHeight),
    createNormalizedSpriteMaterial(texture, { normalMap: normal }));
  mesh.position.set(x + (0.5 - anchor[0] / width) * worldWidth, (anchor[1] / height - 0.5) * worldHeight, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
  scene.add(mesh);
}
async function characterReference() {
  const sheet = await textureLoader.loadAsync(`${rootUrl}candidates/characters/teammate-mint-cardigan-8dir-review-01.png`);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot create character reference frame.");
  context.drawImage(sheet.image, 0, 0, 48, 48, 0, 0, 48, 48);
  sheet.dispose();
  const texture = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.32),
    createNormalizedSpriteMaterial(texture, { normalMap: createSpriteNormalMap(texture) }));
  mesh.position.set(-0.9, 0.67, 0);
  mesh.castShadow = true;
  mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
  scene.add(mesh);
}
const assets = architecture ? [
  sprite("candidates/architecture/campus-architecture-screen-pilot-01.png", 128, 128, [64, 117], 2.2, -4.8),
  sprite("candidates/architecture/campus-architecture-pier-pilot-01.png", 128, 128, [64, 117], 2.2, -2.8),
  sprite("candidates/architecture/campus-architecture-window-pilot-01.png", 128, 128, [64, 114], 2.2, 1.6),
  sprite("candidates/architecture/campus-architecture-planter-pilot-01.png", 128, 128, [64, 114], 2.2, 4.3),
] : [
  sprite("candidates/plants/campus-pixellab-landmark-tree-review-01.png", 128, 128, [64, 115], 3.2, -2.3),
  sprite("plants/office-monstera-01.png", 109, 117, [54.5, 114], 1.52, 2.3),
];
void Promise.all([
  ...assets,
  sprite("candidates/furniture/studio-oak-desk-review-02.png", 80, 70, [40, 54], 1.2, 0),
  characterReference(),
]).then(() => {
  renderer.render(scene, camera);
  document.documentElement.dataset.ready = "true";
}).catch(error => {
  document.documentElement.dataset.error = error instanceof Error ? error.message : String(error);
});
