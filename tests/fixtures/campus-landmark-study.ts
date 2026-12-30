import * as THREE from "three";
import { spatialOverviewFieldOfView } from "../../agent-inc/game/camera-tilt";
import { sampleDaylight, simulationSecondsForClockTime } from "../../agent-inc/game/lighting";
import { routeThroughEnvironment } from "../../agent-inc/game/live-layout";
import { createNormalizedSpriteDepthMaterial, createNormalizedSpriteMaterial, createSpriteNormalMap } from "../../agent-inc/game/sprite-normalization";
import { createWorldLighting } from "../../agent-inc/game/world-lighting";
import { livingCampusDraft } from "./living-campus-draft";

// Schematic geometry uses draft coordinates, never createWorld or an environment pack.
const env = livingCampusDraft();
const params = new URLSearchParams(location.search);
const locations = {
  center: [-1.5, 0],
  west: [-8.7, 0],
  east: [8.7, 0],
} as const;
const locationName = params.get("placement") ?? "center";
if (!(locationName in locations)) throw new Error("Unknown landmark placement");
const [treeX, treeZ] = locations[locationName as keyof typeof locations];
const hour = Number(params.get("hour") ?? "20");
const root = document.getElementById("stage");
if (!root) throw new Error("Missing stage");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171b1b);
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setSize(root.clientWidth, root.clientHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
root.appendChild(renderer.domElement);
const position: [number, number, number] = [...env.camera.position];
if (params.get("angle") === "back") position[2] = -position[2];
const camera = new THREE.PerspectiveCamera(env.camera.fieldOfView, root.clientWidth / root.clientHeight, 0.1, 100);
camera.position.set(...position);
camera.lookAt(...env.camera.target);
const boundsHeight = Math.max(...env.spatialLayout!.walls.map(wall => wall.height + 0.09),
  ...(env.spatialLayout!.overheads ?? []).map(item => item.bottom + item.height));
camera.fov = spatialOverviewFieldOfView(position, env.camera.target,
  { ...env.room, height: boundsHeight }, camera.aspect, env.camera.fieldOfView);
camera.updateProjectionMatrix();
const light = sampleDaylight(simulationSecondsForClockTime(hour / 24, env.daylightMotion), env.daylight, env.daylightMotion);
const ambient = new THREE.AmbientLight();
const bounce = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
createWorldLighting(env, ambient, bounce, sun)(light);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -env.camera.shadowExtent;
sun.shadow.camera.right = env.camera.shadowExtent;
sun.shadow.camera.top = env.camera.shadowExtent;
sun.shadow.camera.bottom = -env.camera.shadowExtent;
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.006;
scene.add(ambient, bounce, sun);
const night = THREE.MathUtils.clamp(1 - light.sun / env.lightingResponse.nightSunReference, 0, 1);
for (const definition of env.localLights) {
  const lamp = new THREE.PointLight(definition.color, definition.intensity * (1 + (definition.nightBoost ?? 0) * night),
    definition.distance, definition.decay);
  lamp.position.set(...definition.position);
  scene.add(lamp);
}
if (params.get("uplight") === "1") {
  const uplight = new THREE.PointLight(0xffd5a1, 7 * night, 4, 2);
  uplight.position.set(treeX + 0.8, 1.8, treeZ + 0.9);
  scene.add(uplight);
}
renderer.toneMappingExposure = 1.34 - night * 0.16;
function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), new THREE.MeshStandardMaterial({ color }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}
box(0, -0.08, 0, 22, 0.12, 20, env.spatialLayout!.groundColor);
for (const surface of env.spatialLayout!.surfaces) {
  const b = surface.bounds;
  box((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2, b.maxX - b.minX, 0.025, b.maxZ - b.minZ, surface.color);
}
for (const wall of env.spatialLayout!.walls) {
  const b = wall.bounds;
  // Solid proxies deliberately do not model authored windows or production wall materials.
  box((b.minX + b.maxX) / 2, wall.height / 2, (b.minZ + b.maxZ) / 2,
    b.maxX - b.minX, wall.height, b.maxZ - b.minZ, wall.color);
}
for (const desk of env.desks) box(desk.position.x, 0.4, desk.position.z, 1.3, 0.8, 0.65, 0x94704d);
for (const placement of env.geometryPlacements) {
  const rotation = (placement.rotationDegrees ?? 0) * Math.PI / 180;
  for (const piece of placement.pieces) {
    const [x, y, z] = piece.offset;
    box(placement.position[0] + x * Math.cos(rotation) + z * Math.sin(rotation),
      placement.position[1] + y, placement.position[2] - x * Math.sin(rotation) + z * Math.cos(rotation),
      piece.size[0], piece.size[1], piece.size[2], piece.color);
  }
}
const rootUrl = "/assets/hd2d/happymachines-assets/";
const loader = new THREE.TextureLoader();
const treeFile = "candidates/plants/campus-pixellab-landmark-tree-review-01.png";
const walkFile = "candidates/characters/copper-walk-directions-review-01.png";
const workFile = "candidates/characters/copper-idle-typing-review-01.png";
void Promise.all([loader.loadAsync(rootUrl + treeFile), loader.loadAsync(rootUrl + walkFile),
  loader.loadAsync(rootUrl + workFile)]).then(([texture, walkSheet, workSheet]) => {
  const tree = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 4.3),
    createNormalizedSpriteMaterial(texture, { normalMap: createSpriteNormalMap(texture) }));
  tree.position.set(treeX, (115 / 128 - 0.5) * 4.3, treeZ);
  tree.castShadow = true;
  tree.customDepthMaterial = createNormalizedSpriteDepthMaterial(texture);
  scene.add(tree);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Missing frame context");
  const actorTexture = new THREE.CanvasTexture(canvas);
  const actor = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.32),
    createNormalizedSpriteMaterial(actorTexture));
  actor.castShadow = false;
  scene.add(actor);
  const pixelBuffer = () => {
    const gl = renderer.getContext();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const result = new Uint8Array(size.x * size.y * 4);
    gl.readPixels(0, 0, size.x, size.y, gl.RGBA, gl.UNSIGNED_BYTE, result);
    return result;
  };
  const difference = (a: Uint8Array, b: Uint8Array) => {
    let count = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count++;
    }
    return count;
  };
  const routes = env.campus!.connectors.map(connector => {
    const waypoints = routeThroughEnvironment(connector.from, connector.to, env);
    if (!waypoints) throw new Error(`Missing route for ${connector.id}`);
    return { id: connector.id, points: [connector.from, ...waypoints, connector.to] };
  });
  const pointAlong = (points: { x: number; z: number }[], fraction: number) => {
    const distances = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z));
    let d = distances.reduce((a, b) => a + b, 0) * fraction;
    for (let i = 0; i < distances.length; i++) {
      if (d <= distances[i]! || i === distances.length - 1) {
        const t = distances[i] ? d / distances[i]! : 0;
        return { x: THREE.MathUtils.lerp(points[i]!.x, points[i + 1]!.x, t),
          z: THREE.MathUtils.lerp(points[i]!.z, points[i + 1]!.z, t) };
      }
      d -= distances[i]!;
    }
    throw new Error("Invalid route");
  };
  const samples = [
    ...env.desks.map((desk, index) => ({ id: desk.id, x: desk.position.x, z: desk.position.z,
      working: true, frame: index % 8 + 1 })),
    ...routes.flatMap(route => Array.from({ length: 9 }, (_, i) => ({ id: `${route.id}-${i}`,
      ...pointAlong(route.points, i / 8), working: false, frame: i % 8 }))),
  ];
  const metrics = samples.map(sample => {
    context.clearRect(0, 0, 48, 48);
    context.drawImage((sample.working ? workSheet : walkSheet).image, sample.frame * 48,
      sample.working ? 48 : 0, 48, 48, 0, 0, 48, 48);
    actorTexture.needsUpdate = true;
    actor.position.set(sample.x, 0.67, sample.z);
    tree.visible = false;
    actor.visible = true; renderer.render(scene, camera); const full = pixelBuffer();
    actor.visible = false; renderer.render(scene, camera); const empty = pixelBuffer();
    tree.visible = true;
    actor.visible = true; renderer.render(scene, camera); const withTree = pixelBuffer();
    actor.visible = false; renderer.render(scene, camera); const withoutActor = pixelBuffer();
    const unobstructedPixels = difference(full, empty);
    const visiblePixels = difference(withTree, withoutActor);
    return { ...sample, unobstructedPixels, visiblePixels };
  });
  const sampleIndex = Number(params.get("sample") ?? "29");
  if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= samples.length) throw new Error("Invalid sample");
  const selected = samples[sampleIndex]!;
  const frame = Number(params.get("frame") ?? selected.frame);
  if (!Number.isInteger(frame) || frame < 0 || frame > 7 || (selected.working && frame === 0)) throw new Error("Invalid frame");
  context.clearRect(0, 0, 48, 48);
  context.drawImage((selected.working ? workSheet : walkSheet).image, frame * 48,
    selected.working ? 48 : 0, 48, 48, 0, 0, 48, 48);
  actorTexture.needsUpdate = true;
  actor.position.set(selected.x, 0.67, selected.z);
  actor.visible = true;
  renderer.render(scene, camera);
  document.documentElement.dataset.metrics = JSON.stringify({ routes, tree: [treeX, treeZ], metrics });
  document.documentElement.dataset.ready = "true";
}).catch(error => {
  document.documentElement.dataset.error = error instanceof Error ? error.message : String(error);
});
