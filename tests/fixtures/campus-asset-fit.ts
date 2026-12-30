import * as THREE from "three";
import { spatialOverviewFieldOfView, tiltedCameraPosition } from "../../agent-inc/game/camera-tilt";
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
const grass = params.get("set") === "grass";
const composition = params.get("set") === "composition";
const treeReview = params.get("set") === "tree-motion";
if (architecture || composition || treeReview || grass) {
  const header = document.querySelector("header");
  if (!header) throw new Error("Missing review label.");
  header.textContent = grass ? "ISOLATED ASSET REVIEW · grass candidate · not a room or approval" : composition || treeReview
    ? "ISOLATED CONCEPT STUDY · review-only assets · not a room or approval"
    : "ISOLATED REVIEW · not a room or approval | Left to right: screen, pier, window, planter · approved character and desk";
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
const cameraPosition = treeReview && params.get("angle") === "tilt"
  ? tiltedCameraPosition(env.camera.position, env.camera.target, 0.35)
  : env.camera.position;
camera.position.set(...cameraPosition);
camera.lookAt(...env.camera.target);
const layout = env.spatialLayout!;
camera.fov = spatialOverviewFieldOfView(cameraPosition, env.camera.target,
  composition || treeReview ? { ...env.room, halfWidth: 5.1, back: -4, front: 5, height: 4.3 }
    : { ...env.room, height: Math.max(...layout.walls.map(wall => wall.height + 0.09),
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
  worldHeight: number, x: number, z = 0, url = rootUrl + file) {
  const texture = await textureLoader.loadAsync(url);
  if (texture.image.width !== width || texture.image.height !== height) throw new Error(`Unexpected dimensions for ${file}`);
  const normal = createSpriteNormalMap(texture);
  const worldWidth = worldHeight * width / height;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldWidth, worldHeight),
    createNormalizedSpriteMaterial(texture, { normalMap: normal }));
  mesh.position.set(x + (0.5 - anchor[0] / width) * worldWidth, (anchor[1] / height - 0.5) * worldHeight, z);
  mesh.userData.reviewFile = file;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
  scene.add(mesh);
}
async function characterReference(x = -0.9, z = 0, pose: "idle" | "walking" | "working" = "idle") {
  const file = pose === "walking" ? "copper-walk-directions-review-01.png" :
    pose === "working" ? "copper-idle-typing-review-01.png" : "teammate-mint-cardigan-8dir-review-01.png";
  const sheet = await textureLoader.loadAsync(`${rootUrl}candidates/characters/${file}`);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot create character reference frame.");
  context.drawImage(sheet.image, pose === "idle" ? 0 : 48, pose === "working" ? 48 : 0, 48, 48, 0, 0, 48, 48);
  sheet.dispose();
  const texture = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.32),
    createNormalizedSpriteMaterial(texture, { normalMap: createSpriteNormalMap(texture) }));
  mesh.position.set(x, 0.67, z);
  mesh.name = treeReview ? `review-actor-${pose}` : composition ? "review-actor" : "";
  mesh.castShadow = !(composition || treeReview);
  mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
  scene.add(mesh);
}
function block(x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshStandardMaterial({ color }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}
if (composition || treeReview) {
  // Deliberately separate geometry: no environment pack or candidate placement is created.
  block(0, 0.02, -1.15, 9.2, 0.04, 5.2, 0xb69b77);
  block(0, 0.025, 3.15, 9.2, 0.05, 3.4, 0xc3b49b);
  block(0, 2.44, -3.48, 9.1, 0.18, 0.25, 0x39413f);
  block(-4.48, 1.18, -1.15, 0.18, 2.36, 4.65, 0xe2d9c5);
  block(4.48, 1.18, -1.15, 0.18, 2.36, 4.65, 0xe2d9c5);
  block(0, 0.06, 0.8, 4.1, 0.08, 2, 0x607a70);
  block(-2.2, 0.38, 0.35, 1.3, 0.12, 0.75, 0x94704d);
  block(-2.65, 0.18, 0.35, 0.12, 0.36, 0.6, 0x39413f);
  block(-1.75, 0.18, 0.35, 0.12, 0.36, 0.6, 0x39413f);
}
const variant = Number(params.get("variant") ?? "0");
if (treeReview && (!Number.isInteger(variant) || variant < 0 || variant > 3)) throw new Error("Invalid tree variant.");
const treePath = treeReview ? `/review-tree/frame_${variant}.png` : "";
const assets = composition || treeReview ? [
  sprite("candidates/architecture/campus-architecture-screen-pilot-01.png", 128, 128, [64, 117], 2.8, -3.45, -3.35),
  ...[-2.2, 0, 2.2].map(x =>
    sprite("candidates/architecture/campus-architecture-window-pilot-01.png", 128, 128, [64, 114], 2.8, x, -3.35)),
  ...[-1.1, 1.1, 3.35].map(x =>
    sprite("candidates/architecture/campus-architecture-pier-pilot-01.png", 128, 128, [64, 117], 2.8, x, -3.3)),
  sprite("candidates/architecture/campus-architecture-planter-pilot-01.png", 128, 128, [64, 114], 2.4, 3.1, 2.7),
  sprite("candidates/plants/campus-pixellab-landmark-tree-review-01.png", 128, 128, [64, 115], 4.3, -2.65, 3.0,
    treeReview ? treePath : undefined),
  sprite("candidates/furniture/studio-oak-desk-review-02.png", 80, 70, [40, 54], 1.2, 1.3, 0),
  characterReference(0.1, 0.55, treeReview ? "working" : "idle"),
  characterReference(treeReview ? Number(params.get("actorX") ?? "-2.65") : 1.45,
    treeReview ? Number(params.get("actorZ") ?? "4") : 3.4, treeReview ? "walking" : "idle"),
] : architecture ? [
  sprite("candidates/architecture/campus-architecture-screen-pilot-01.png", 128, 128, [64, 117], 2.2, -4.8),
  sprite("candidates/architecture/campus-architecture-pier-pilot-01.png", 128, 128, [64, 117], 2.2, -2.8),
  sprite("candidates/architecture/campus-architecture-window-pilot-01.png", 128, 128, [64, 114], 2.2, 1.6),
  sprite("candidates/architecture/campus-architecture-planter-pilot-01.png", 128, 128, [64, 114], 2.2, 4.3),
] : [
  grass
    ? sprite("candidates/plants/campus-courtyard-grass-pilot-01.png", 128, 128, [64, 117], 1.2, -2.3)
    : sprite("candidates/plants/campus-pixellab-landmark-tree-review-01.png", 128, 128, [64, 115], 3.2, -2.3),
  sprite("plants/office-monstera-01.png", 109, 117, [54.5, 114], 1.52, 2.3),
];
void Promise.all([
  ...assets,
  ...(composition || treeReview ? [] : [
    sprite("candidates/furniture/studio-oak-desk-review-02.png", 80, 70, [40, 54], 1.2, 0),
    characterReference(),
  ]),
]).then(() => {
  renderer.render(scene, camera);
  if (composition || treeReview) {
    const gl = renderer.getContext();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const pixels = () => {
      const buffer = new Uint8Array(size.x * size.y * 4);
      gl.readPixels(0, 0, size.x, size.y, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
      return buffer;
    };
    const baseline = pixels();
    const visibility: number[] = [];
    const actors = scene.children.filter(child => child.name.startsWith("review-actor"));
    if (treeReview) actors.sort((a, b) => b.name.localeCompare(a.name));
    for (const actor of actors) {
      actor.visible = false;
      renderer.render(scene, camera);
      const withoutActor = pixels();
      let changed = 0;
      for (let i = 0; i < baseline.length; i += 4) {
        if (baseline[i] !== withoutActor[i] || baseline[i + 1] !== withoutActor[i + 1] ||
          baseline[i + 2] !== withoutActor[i + 2]) changed++;
      }
      visibility.push(changed);
      actor.visible = true;
    }
    document.documentElement.dataset.actorPixels = JSON.stringify(visibility);
    const windows = scene.children.filter(item => String(item.userData.reviewFile ?? "").includes("architecture-window"))
      .sort((a, b) => a.position.x - b.position.x);
    const piers = scene.children.filter(item => String(item.userData.reviewFile ?? "").includes("architecture-pier"))
      .sort((a, b) => a.position.x - b.position.x);
    const span = (item: THREE.Object3D, left: number, right: number) => ({
      left: item.position.x + (left / 128 - 0.5) * 2.8,
      right: item.position.x + (right / 128 - 0.5) * 2.8,
      z: item.position.z,
    });
    const joins = [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]].map(([windowIndex, pierIndex]) => {
      const window = span(windows[windowIndex!]!, 29, 99);
      const pier = span(piers[pierIndex!]!, 44, 84);
      return { overlap: Math.min(window.right, pier.right) - Math.max(window.left, pier.left),
        depthOffset: Math.abs(window.z - pier.z) };
    });
    document.documentElement.dataset.joins = JSON.stringify(joins);
    renderer.render(scene, camera);
  }
  document.documentElement.dataset.ready = "true";
}).catch(error => {
  document.documentElement.dataset.error = error instanceof Error ? error.message : String(error);
});
