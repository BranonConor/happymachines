import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HAPPY_MACHINES_FACE, happyMachinesFacePose } from "../../shared/happy-machines-face";
import type { SceneAgent as Agent, SceneRequestStatus as RequestStatus, WorldSceneState } from "./scene-state";
import { deskPropsFor, isLoungeSeat, routeThroughEnvironment, visualCommuteQueuePoints } from "./live-layout";
import { sampleDaylight } from "./lighting";
import { animationFrameAt, interpolatePosition } from "./animation";
import { approvedSpriteAssetById, createPixelAsset, ENVIRONMENT_ASSET_REGISTRY, getPixelAssetDefinition, loadApprovedSpriteTexture, PIXEL_ASSET_REGISTRY, type PixelAssetId } from "./asset-registry";
import { HD2DProp } from "./hd2d-prop";
import { createNormalizedSpriteDepthMaterial, createNormalizedSpriteMaterial, createSpriteNormalMap, normalizeSpriteTexture,
  setNormalizedSpriteFrame } from "./sprite-normalization";
import {
  agentArt,
  coffeeCounterArt, deskDetailArt,
  liveNoticeArt, monitorArt,
  stationNoticeArt, statusLightArt, workflowKitArt,
} from "./sprite-art";
import type { AgentArt, CharacterAppearanceRef, Facing, LiveNoticeActivity } from "./sprite-art";
import type { AuthoredCharacterArt } from "./authored-character-art";
import { authoredCharacterFrameAt, loadAuthoredCharacterArt } from "./authored-character-art";
import { SceneDepthFocus } from "./scene-depth-focus";
import type { Point } from "./geometry";
import { workstationChairVisible } from "./workstation-composition";
import { spatialOverviewFieldOfView, tiltedCameraPosition } from "./camera-tilt";
import { createWorldLighting } from "./world-lighting";
import { createLivingCompanyCamera, livingCompanyPan, resizeLivingCompanyCamera } from "./living-company-camera";
import { livingCompanyCharacterIndex, livingCompanyDirection, loadLivingCompanyCharacter,
  type LivingCompanyCharacter } from "./living-company-characters";
import { createLivingCompanyScene } from "./living-company-scene";
import { createLivingCompanyEffects } from "./living-company-effects";
import { advanceVisualCommutes, isVisualHomeTime, visualCommuteEffects, type VisualCommute } from "./visual-commute";
import {
  DEFAULT_LOUNGE_RUG_PALETTE, DEFAULT_LOUNGE_RUG_SURFACE_Y, GAME_SCENE_PLANT_WIDTH_PER_SIZE, WORKSTATION_ACTIONS, gameSceneWallProfile, plantGroundingFootprintSize, rearShellSolidBounds, rearTransitionGroundBounds, rotateGeometryOffset, wallStructuralParts, validateEnvironmentAssetReferences, validateEnvironmentDefinition,
  validateEnvironmentWallProfile, workstationApproachPoint,
  workstationDefinitionFor, workstationFacing, workstationObject, workstationRotationRadians,
  type EnvironmentCharacterPlacement, type EnvironmentGeometryPlacement, type EnvironmentIdleMotion, type EnvironmentSurfacePalette, type FloorSurfaceRecipe, type SpriteInteractionDefinition, type WorkstationActivityPalette, type WorkstationAffordance, type WorkstationDefinition, type WorkstationObjectDefinition,
  type EnvironmentFloorBounds, type WorkstationTargetKind, type WorldEnvironmentDefinition,
} from "./environment-content";
import { characterAppearanceById, characterCelebrationMotionFor, characterDefinitionById, characterPoseFor, DEFAULT_CHARACTER_ACTIVITY_MOTION,
  DEFAULT_CHARACTER_DEFINITION_ID, DEFAULT_CLASSIC_BOB_AMPLITUDE, DEFAULT_SEATED_BOB_AMPLITUDE,
  DEFAULT_SEATED_SWAY_AMPLITUDE, DEFAULT_IDLE_SWAY_SPEED,
  type CharacterDefinition } from "./character-content";

const liveCoworkerCharacter = characterDefinitionById(DEFAULT_CHARACTER_DEFINITION_ID);

const cutoutYaw = 0;
// A slight backward pitch lets the top-down camera catch a touch more of the
// plant sprites' upper surfaces without changing their authored silhouette.
const PLANT_SPRITE_PITCH = -0.08;

function workstationInteraction(id: WorkstationTargetKind, workstation: WorkstationDefinition): {
  kind: WorkstationTargetKind;
  affordance: WorkstationAffordance;
  hitArea: NonNullable<WorkstationObjectDefinition["interaction"]>["hitArea"];
} {
  const object = workstationObject(id, workstation);
  if (!object.target || !object.interaction) throw new Error(`Environment workstation object ${id} has no interaction definition.`);
  return { kind: object.target, affordance: object.interaction.affordance, hitArea: object.interaction.hitArea };
}

function material(color: number, emissive = 0, intensity = 0) {
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.76, flatShading: true, emissive, emissiveIntensity: intensity,
  });
}

function cssHexColor(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

function floorSurfaceTexture(surfaces: Pick<EnvironmentSurfacePalette, "floorBase" | "floorBoards"> = {
  floorBase: 0x785a51,
  floorBoards: [0xd8af83, 0xcba076, 0xdfb78c, 0xd2a77b, 0xc59a72, 0xdbb287],
}, recipe: FloorSurfaceRecipe): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = recipe.textureSize[0];
  canvas.height = recipe.textureSize[1];
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for the environment floor.");
  ctx.fillStyle = cssHexColor(surfaces.floorBase);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const hash = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  if (recipe.pattern === "square-tile") {
    const [tileWidth, tileHeight] = recipe.tileSize ?? [96, 96];
    const grout = recipe.groutWidth ?? 5;
    for (let row = 0; row * tileHeight < canvas.height; row++) {
      for (let column = 0; column * tileWidth < canvas.width; column++) {
        const seed = hash(column, row);
        const x = column * tileWidth + grout;
        const y = row * tileHeight + grout;
        const width = Math.min(tileWidth - grout * 2, canvas.width - x);
        const height = Math.min(tileHeight - grout * 2, canvas.height - y);
        if (width <= 0 || height <= 0) continue;
        ctx.fillStyle = cssHexColor(surfaces.floorBoards[seed % surfaces.floorBoards.length]);
        ctx.fillRect(x, y, width, height);
        ctx.fillStyle = "#fff0cb20";
        ctx.fillRect(x + 2, y + 2, Math.max(0, width - 4), Math.min(2, height));
        ctx.fillStyle = "#201a2420";
        ctx.fillRect(x, y + height - Math.min(2, height), width, Math.min(2, height));
      }
    }
  } else {
    for (let row = 0; row < Math.ceil(canvas.height / recipe.rowHeight); row++) {
      const y = row * recipe.rowHeight;
      let x = recipe.rowStartOffsets[row % recipe.rowStartOffsets.length];
      let board = 0;
      while (x < canvas.width) {
        const seed = hash(board, row);
        const width = recipe.plankWidthMin + (seed % recipe.plankWidthVariation);
        ctx.fillStyle = cssHexColor(surfaces.floorBoards[seed % surfaces.floorBoards.length]);
        ctx.fillRect(x + 2, y + 2, width - 3, recipe.rowHeight - 3);
        ctx.fillStyle = "#fff0cb20";
        ctx.fillRect(x + 5, y + 4, width - 9, 2);
        ctx.fillStyle = "#573e4a18";
        ctx.fillRect(x + 3, y + recipe.rowHeight - 6, width - 5, 3);
        for (let grain = 0; grain < 7; grain++) {
          const grainY = y + 9 + (hash(board * 7 + grain, row) % Math.max(1, recipe.rowHeight - 18));
          ctx.fillStyle = grain % 2 ? "#633f3920" : "#ffe2ac32";
          ctx.fillRect(x + 12 + (grain % 3) * 8, grainY, width - 36 - (grain % 3) * 15, 1);
        }
        x += width;
        board++;
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  return map;
}

function wovenRugTexture(palette = DEFAULT_LOUNGE_RUG_PALETTE): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for environment rugs.");
  ctx.fillStyle = cssHexColor(palette.base);
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = cssHexColor(palette.border);
  ctx.fillRect(5, 5, 118, 182);
  ctx.fillStyle = cssHexColor(palette.field);
  ctx.fillRect(12, 12, 104, 168);
  for (let y = 18; y < 176; y += 10) {
    for (let x = 18; x < 112; x += 10) {
      ctx.fillStyle = cssHexColor((x + y) % 20 < 10 ? palette.weaveLight : palette.weaveDark);
      ctx.fillRect(x, y, 4, 4);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  return map;
}

function screenHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for monitor light.");
  const glow = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
  glow.addColorStop(0, "#ffffffca");
  glow.addColorStop(0.36, "#ffffff85");
  glow.addColorStop(1, "#ffffff00");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  return map;
}

function steamTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for coffee steam.");
  const fade = ctx.createLinearGradient(0, 0, 0, 96);
  fade.addColorStop(0, "#f3faf000");
  fade.addColorStop(0.23, "#e8f4ef82");
  fade.addColorStop(0.55, "#f5f8eebb");
  fade.addColorStop(0.82, "#edf4efa0");
  fade.addColorStop(1, "#f3faf000");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = fade;
  for (const [x, bend] of [[23, -1], [39, 1]]) {
    ctx.beginPath();
    ctx.moveTo(x, 92);
    ctx.bezierCurveTo(x + bend * 5, 72, x - bend * 8, 59, x + bend * 2, 43);
    ctx.bezierCurveTo(x + bend * 12, 26, x - bend * 6, 15, x, 4);
    ctx.lineWidth = 12;
    ctx.shadowColor = "#f3f8ef99";
    ctx.shadowBlur = 8;
    ctx.filter = "blur(3px)";
    ctx.globalAlpha = 0.78;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.shadowBlur = 0;
    ctx.filter = "none";
    ctx.globalAlpha = 0.16;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  return map;
}

function sconceWashTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for the wall lights.");
  const glow = ctx.createRadialGradient(48, 41, 3, 48, 62, 64);
  glow.addColorStop(0, "#fff2d7e8");
  glow.addColorStop(0.28, "#ffd6a5ad");
  glow.addColorStop(0.65, "#eeb78548");
  glow.addColorStop(1, "#eeb78500");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  return map;
}

function windowFoliageTexture(palette: readonly [string, string, string, string, string]): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for the window garden.");
  for (const [color, y, radius] of [
    [palette[0], 83, 23], [palette[1], 89, 21], [palette[2], 96, 17],
  ] as const) {
    ctx.fillStyle = color;
    for (let x = -15; x < 150; x += 21) {
      ctx.beginPath();
      ctx.ellipse(x + (x % 3) * 3, y - (x % 4) * 4, radius, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 42; i++) {
    const x = (Math.imul(i + 11, 47) % 128 + 128) % 128;
    const y = 67 + (Math.imul(i + 3, 31) % 29);
    ctx.fillStyle = i % 3 ? palette[3] : palette[4];
    ctx.fillRect(x, y, 2 + (i % 3), 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  return map;
}

function block(
  parent: THREE.Object3D, x: number, y: number, z: number,
  width: number, height: number, depth: number, color: number,
  emissive = 0, intensity = 0,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(color, emissive, intensity));
  mesh.position.set(x, y, z);
  mesh.castShadow = height > 0.17;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cutout(
  parent: THREE.Object3D, map: THREE.Texture, x: number, y: number, z: number,
  width: number, height: number, castsShadow = false, normalMap: THREE.Texture | null = createSpriteNormalMap(map),
) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    createNormalizedSpriteMaterial(map, { normalMap }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = cutoutYaw;
  mesh.castShadow = castsShadow;
  mesh.receiveShadow = true;
  if (castsShadow) mesh.customDepthMaterial = createNormalizedSpriteDepthMaterial(map);
  parent.add(mesh);
  return mesh;
}

function monitorWorkingScreenArt(index: number, ink: readonly [number, number]): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 80;
  canvas.height = 42;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for monitor screens.");
  const accent = `#${ink[index % 2].toString(16).padStart(6, "0")}`;
  ctx.fillStyle = accent;
  ctx.fillRect(4, 4, 17, 2);
  ctx.fillStyle = "#606c70";
  ctx.fillRect(4, 10, 4, 2);
  ctx.fillRect(11, 10, 20, 2);
  ctx.fillRect(34, 10, 9, 2);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 16, 3, 2);
  ctx.fillRect(15, 16, 15, 2);
  ctx.fillStyle = "#67636e";
  ctx.fillRect(33, 16, 25, 2);
  ctx.fillRect(4, 22, 18, 2);
  ctx.fillRect(25, 22, 8, 2);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 28, 12, 2);
  ctx.fillStyle = "#5f6a6e";
  ctx.fillRect(23, 28, 27, 2);
  ctx.fillStyle = accent;
  ctx.fillRect(4, 34, 4, 2);
  ctx.fillRect(11, 34, 23, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createSignMascot(animation: NonNullable<NonNullable<WorldEnvironmentDefinition["sign"]>["animation"]>): {
  texture: THREE.CanvasTexture; animate: (time: number, reducedMotion: boolean) => void;
} {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for the animated environment sign.");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  type Pose = { x: number; y: number; r: number; sx: number; sy: number };
  const neutral: Pose = { x: 0, y: 0, r: 0, sx: 0, sy: 0 };
  const poses: Pose[] = animation.gestures.map(({ x, y, rotation, skewX, skewY }) =>
    ({ x, y, r: rotation, sx: skewX, sy: skewY }));
  const random = (min: number, max: number) => min + Math.random() * (max - min);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const easeOut = (t: number) => 1 - (1 - t) ** 2;
  let lastFrame = -1;
  let current = { ...neutral };
  let currentScale = { x: 1, y: 1 };
  let look: { started: number; duration: number; frames: Array<{
    pose: Pose; offset: number; sx: number; sy: number; easing: "ease-out" | "anticipation";
  }> } | null = null;
  let returnAt = Number.POSITIVE_INFINITY;
  let smileUntil = -1;
  let nextLook = random(...animation.lookInterval);
  let nextBlink = random(...animation.blinkInterval);
  let blinkStarted = -1;
  let nextStar = random(...animation.starInterval);
  let starStarted = -1;
  let doubledBlinkAt = -1;
  const startLook = (target: Pose, time: number, fast = false) => {
    const start = { ...current };
    const delta = Object.fromEntries(Object.keys(start).map((key) => [key, target[key as keyof Pose] - start[key as keyof Pose]])) as Record<keyof Pose, number>;
    const anticipation = Object.fromEntries(Object.keys(start).map((key) =>
      [key, start[key as keyof Pose] - delta[key as keyof Pose] * animation.anticipationRatio])) as Pose;
    const overshoot = Object.fromEntries(Object.keys(start).map((key) =>
      [key, target[key as keyof Pose] + delta[key as keyof Pose] * animation.overshootRatio])) as Pose;
    const rebound = Object.fromEntries(Object.keys(start).map((key) =>
      [key, target[key as keyof Pose] - delta[key as keyof Pose] * animation.reboundRatio])) as Pose;
    const keyPose = [start, anticipation, overshoot, rebound, target];
    look = { started: time, duration: fast ? animation.returnDuration : animation.lookDuration, frames: animation.keyframes.map((frame, index) => ({
      pose: keyPose[Math.min(index, keyPose.length - 1)], offset: frame.offset,
      sx: frame.scale[0], sy: frame.scale[1], easing: frame.easing,
    })) };
  };
  const draw = (time: number, reducedMotion: boolean) => {
    if (reducedMotion) {
      current = { ...neutral };
      currentScale = { x: 1, y: 1 };
      look = null;
      blinkStarted = starStarted = -1;
      smileUntil = -1;
    } else {
      if (!look && time >= returnAt) {
        startLook(neutral, time, true);
        returnAt = Number.POSITIVE_INFINITY;
      }
      if (!look && time >= nextLook) {
        const target = poses[Math.floor(Math.random() * poses.length)];
        startLook(target, time);
        returnAt = time + animation.lookDuration + random(...animation.returnPause);
        smileUntil = Math.random() < animation.smileChance ? returnAt + animation.smileDuration : -1;
        nextLook = returnAt + random(...animation.lookInterval);
      }
      if (!look && time >= nextBlink) {
        blinkStarted = time;
        nextBlink = time + random(...animation.blinkInterval);
        doubledBlinkAt = Math.random() < animation.doubleBlinkChance
          ? time + animation.blinkDuration + animation.doubleBlinkDelay : -1;
      }
      if (doubledBlinkAt > 0 && time >= doubledBlinkAt) {
        blinkStarted = time;
        doubledBlinkAt = -1;
      }
      if (time >= nextStar) {
        starStarted = time;
        nextStar = time + random(...animation.starInterval);
      }
      if (look) {
        const progress = Math.min(1, (time - look.started) / look.duration);
        const frameIndex = Math.min(look.frames.length - 2,
          Math.max(0, look.frames.findIndex((frame, i) => i < look!.frames.length - 1 && progress <= look!.frames[i + 1].offset)));
        const from = look.frames[frameIndex];
        const to = look.frames[Math.min(frameIndex + 1, look.frames.length - 1)];
        let segment = (progress - from.offset) / Math.max(0.001, to.offset - from.offset);
        segment = from.easing === "anticipation" ? segment ** 1.7 : easeOut(segment);
        current = {
          x: mix(from.pose.x, to.pose.x, segment), y: mix(from.pose.y, to.pose.y, segment),
          r: mix(from.pose.r, to.pose.r, segment), sx: mix(from.pose.sx, to.pose.sx, segment),
          sy: mix(from.pose.sy, to.pose.sy, segment),
        };
        currentScale = { x: mix(from.sx, to.sx, segment), y: mix(from.sy, to.sy, segment) };
        if (progress >= 1) {
          current = { ...to.pose };
          currentScale = { x: to.sx, y: to.sy };
          look = null;
        }
      }
    }
    const frame = reducedMotion ? 0 : Math.floor(time * animation.frameRate);
    if (frame === lastFrame) return;
    lastFrame = frame;
    ctx.clearRect(0, 0, 384, 96);
    ctx.fillStyle = "#25282a";
    ctx.fillRect(2, 7, 380, 82);
    ctx.fillStyle = "#68645c";
    ctx.fillRect(5, 10, 374, 76);
    ctx.fillStyle = "#333638";
    ctx.fillRect(8, 13, 368, 70);
    ctx.fillStyle = "#c09b69";
    ctx.fillRect(9, 15, 2, 17);
    ctx.fillRect(9, 64, 2, 17);
    ctx.fillStyle = "#c09b69";
    ctx.fillRect(373, 15, 2, 17);
    ctx.fillRect(373, 64, 2, 17);
    ctx.fillStyle = "#71695d";
    ctx.fillRect(17, 77, 350, 1);
    const blinkProgress = blinkStarted < 0 ? -1 : (time - blinkStarted) / animation.blinkDuration;
    const blinkScale = blinkProgress < 0 || blinkProgress >= 1 ? 1 : blinkProgress < animation.blinkCloseFraction
      ? mix(1, animation.blinkClosedScale, blinkProgress / animation.blinkCloseFraction)
      : mix(animation.blinkClosedScale, 1,
        (blinkProgress - animation.blinkCloseFraction) / (1 - animation.blinkCloseFraction));
    const starProgress = starStarted < 0 ? -1 : (time - starStarted) / animation.starDuration;
    const starRotation = starProgress < 0 || starProgress >= 1 ? 0
      : easeOut(Math.min(1, starProgress)) * Math.PI * 2 * animation.starTurns;
    ctx.fillStyle = "#f1e8d6";
    ctx.font = "700 42px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    const scale = canvas.width / 460;
    ctx.translate(192 + current.x * scale, 48 + current.y * scale);
    ctx.rotate(current.r * Math.PI / 180);
    ctx.transform(1, Math.tan(current.sy * Math.PI / 180), Math.tan(current.sx * Math.PI / 180), 1, 0, 0);
    ctx.scale(currentScale.x, currentScale.y);
    ctx.translate(-192, -48);
    ctx.save();
    ctx.translate(148, 48);
    ctx.scale(1, blinkScale);
    ctx.fillText(">", 0, 0);
    ctx.restore();
    if (!reducedMotion && time < smileUntil) {
      ctx.strokeStyle = "#f1e8d6";
      ctx.lineWidth = 4;
      ctx.lineCap = "square";
      ctx.beginPath();
      ctx.moveTo(181, 51);
      ctx.quadraticCurveTo(192, 60, 203, 51);
      ctx.stroke();
    } else {
      ctx.fillText("_", 192, 53);
    }
    ctx.save();
    ctx.translate(236, 48);
    ctx.rotate(starRotation);
    ctx.fillText("*", 0, 0);
    ctx.restore();
    ctx.restore();
    texture.needsUpdate = true;
  };
  draw(0, false);
  const animate = (time: number, reducedMotion: boolean) => draw(time, reducedMotion);
  return { texture, animate };
}

function createProviderFaceSign(): { texture: THREE.CanvasTexture; animate: (time: number, reducedMotion: boolean) => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is required for the animated environment sign.");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const eye = new Path2D(HAPPY_MACHINES_FACE.eye);
  const mouth = new Path2D(HAPPY_MACHINES_FACE.mouth);
  const star = new Path2D(HAPPY_MACHINES_FACE.star);
  let lastFrame = -1;
  const animate = (time: number, reducedMotion: boolean) => {
    const frame = reducedMotion ? 0 : Math.floor(time * 30);
    if (frame === lastFrame) return;
    lastFrame = frame;
    const pose = happyMachinesFacePose(time, reducedMotion);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#25282a";
    ctx.fillRect(2, 7, 380, 82);
    ctx.fillStyle = "#68645c";
    ctx.fillRect(5, 10, 374, 76);
    ctx.fillStyle = "#333638";
    ctx.fillRect(8, 13, 368, 70);
    ctx.fillStyle = "#f8f3e5";
    ctx.save();
    ctx.translate(192, 48);
    ctx.scale(.8, .8);
    ctx.translate(-100, -100);
    ctx.save();
    ctx.translate(70.04135, 95.619);
    ctx.scale(1, pose.eyeScale);
    ctx.translate(-70.04135, -95.619);
    ctx.fill(eye);
    ctx.restore();
    ctx.fill(mouth);
    ctx.save();
    ctx.translate(127.765, 95.65755);
    ctx.rotate(pose.starRotation);
    ctx.translate(-127.765, -95.65755);
    ctx.fill(star);
    ctx.restore();
    ctx.restore();
    texture.needsUpdate = true;
  };
  animate(0, false);
  return { texture, animate };
}

function createSteamEmitter(parent: THREE.Object3D, map: THREE.Texture,
  x: number, y: number, z: number, width: number, height: number) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const wisps = Array.from({ length: 2 }, () => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({
        map, transparent: true, opacity: 0, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false,
      }),
    );
    group.add(mesh);
    return mesh;
  });
  parent.add(group);
  return { group, wisps, width, height };
}

function label(text: string, color = "#4e4762") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is required for environment signs.");
  ctx.fillStyle = "#574c5a";
  ctx.fillRect(4, 4, 248, 56);
  ctx.strokeStyle = "#d4a986";
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = color === "#4e4762" ? "#f9e5bb" : color;
  ctx.font = "bold 25px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(1.65, 0.42, 1);
  return sprite;
}

export type DeskArtReview = {
  slot: number;
  texture: THREE.Texture;
  bounds: { left: number; top: number; right: number; bottom: number };
  fit: "width" | "height";
};

function desk(scene: THREE.Object3D, x: number, z: number, index: number,
  track: <T extends THREE.Texture>(art: T) => T, variant: "game" | "live",
  equipment: THREE.Object3D, workstation: WorkstationDefinition, review?: DeskArtReview, monitorDepth = 0) {
  const place = (object: WorkstationObjectDefinition) => ({
    x: x + object.offset[0], y: object.offset[1], z: z + object.offset[2],
    width: object.size[0], height: object.size[1],
  });
  const deskObject = workstationObject("desk", workstation);
  const computerObject = workstationObject("computer", workstation);
  const chairObject = workstationObject("chair", workstation);
  const deskPosition = place(deskObject);
  const computerPosition = place(computerObject);
  const chairPosition = place(chairObject);
  let deskMesh: THREE.Mesh;
  if (review?.slot === index) {
    const { bounds, texture, fit } = review;
    const image = texture.image as { width: number; height: number };
    // Match the visible footprint or height of the existing desk while preserving
    // the candidate's aspect ratio. The original desktop spans 61 × 48 pixels.
    const referenceWidth = deskPosition.width * 61 / 80;
    const referenceHeight = deskPosition.height * 48 / 70;
    const pixelScale = fit === "width" ? referenceWidth / (bounds.right - bounds.left) :
      referenceHeight / (bounds.bottom - bounds.top);
    const worldWidth = image.width * pixelScale;
    const worldHeight = image.height * pixelScale;
    const anchorX = (bounds.left + bounds.right) / 2;
    const groundY = deskPosition.y + deskPosition.height * (0.5 - 67 / 70);
    deskMesh = cutout(scene, track(normalizeSpriteTexture(texture)),
      deskPosition.x + (image.width / 2 - anchorX) * pixelScale,
      groundY + (bounds.bottom - image.height / 2) * pixelScale,
      deskPosition.z, worldWidth, worldHeight, deskObject.castsShadow);
  } else {
    deskMesh = cutout(scene, track(workstationArt(deskObject.assetId, index, variant, deskObject.variant)), deskPosition.x, deskPosition.y, deskPosition.z,
      deskPosition.width, deskPosition.height, deskObject.castsShadow);
  }
  const monitor = cutout(equipment, track(workstationArt(computerObject.assetId, index, variant, computerObject.variant)), computerPosition.x, computerPosition.y,
    computerPosition.z + monitorDepth, computerPosition.width, computerPosition.height, computerObject.castsShadow);
  const chair = cutout(equipment, track(workstationArt(chairObject.assetId, index, variant, chairObject.variant)), chairPosition.x, chairPosition.y,
    chairPosition.z, chairPosition.width, chairPosition.height, chairObject.castsShadow);
  if (variant === "live") {
    for (const [slot, kind] of deskPropsFor(index, workstation).entries()) {
      const decoration = workstation.decorationSlots[slot];
      if (!decoration) throw new Error(`Workstation ${workstation.id} has no decoration slot ${slot}.`);
      const prop = cutout(equipment, track(deskDetailArt(kind, index)),
        x + decoration.offset[0], decoration.offset[1], z + decoration.offset[2], decoration.size[0], decoration.size[1]);
      if (kind === "plant") prop.rotation.x = PLANT_SPRITE_PITCH;
    }
  }
  return { monitor, chair, desk: deskMesh };
}

/** Resolve authored workstation art through the shared catalog. Live screens still reflect task activity. */
function workstationArt(assetId: string, index: number, variant: "game" | "live", fixedVariant?: number): THREE.CanvasTexture {
  const definition = PIXEL_ASSET_REGISTRY.find((asset) => asset.id === assetId);
  if (!definition) throw new RangeError(`No workstation renderer is registered for pixel asset ${assetId}.`);
  const artVariant = fixedVariant ?? index % definition.variants;
  if (artVariant >= definition.variants) {
    throw new RangeError(`Workstation asset ${assetId} has no variant ${artVariant}.`);
  }
  if (definition.sceneBehavior === "live-monitor") return monitorArt(artVariant, true, variant);
  return definition.create(artVariant);
}

function createAgent(id: number, shadowTexture: THREE.Texture, frames: AgentArt, normalMap: THREE.Texture | null) {
  const frameImage = frames.idle.away.image;
  if (frameImage instanceof HTMLCanvasElement && (frameImage.width !== liveCoworkerCharacter.frame.width ||
      frameImage.height !== liveCoworkerCharacter.frame.height)) {
    throw new RangeError(`Coworker sprite frame must be ${liveCoworkerCharacter.frame.width}×${liveCoworkerCharacter.frame.height}px.`);
  }
  const group = new THREE.Group();
  const character = liveCoworkerCharacter;
  const backing = cutout(group, frames.idle.away, 0.035, character.render.y + 0.01, -0.065,
    character.render.width + 0.04, character.render.height + 0.03, false, normalMap);
  (backing.material as THREE.MeshStandardMaterial).color.setHex(0x766577);
  (backing.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
  backing.castShadow = false;
  backing.receiveShadow = false;
  const figure = cutout(group, frames.idle.away, 0, character.render.y, character.render.z,
    character.render.width, character.render.height, true, normalMap);
  setNormalizedSpriteFrame(figure.material as THREE.MeshStandardMaterial, frames.idle.away, normalMap);
  setNormalizedSpriteFrame(backing.material as THREE.MeshStandardMaterial, frames.idle.away, normalMap);
  backing.rotation.y = 0;
  figure.rotation.y = 0;
  group.rotation.y = cutoutYaw;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.38),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 3;
  return { group, backing, figure, frames, authoredArt: undefined as AuthoredCharacterArt | undefined,
    characterDefinition: character as CharacterDefinition,
    characterDefinitionId: DEFAULT_CHARACTER_DEFINITION_ID, requestedCharacterDefinitionId: DEFAULT_CHARACTER_DEFINITION_ID,
    facing: "away" as Facing, shadow, idleBlend: 0 };
}

const spriteFeet = new WeakMap<THREE.Texture, { x: number; y: number }>();
function spriteFoot(texture: THREE.Texture): { x: number; y: number } {
  const cached = spriteFeet.get(texture);
  if (cached) return cached;
  const canvas = texture.image;
  if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("Agent sprite frame must be a canvas.");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D is required to ground agent sprites.");
  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height).data;
  for (let y = height - 1; y >= 0; y--) {
    let total = 0, count = 0;
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] >= 97) { total += x + 0.5; count++; }
    }
    if (count) {
      const foot = { x: total / count / width - 0.5, y: 0.5 - (y + 1) / height };
      spriteFeet.set(texture, foot);
      return foot;
    }
  }
  throw new Error("Agent sprite frame has no opaque pixels to ground.");
}

export type World = {
  capturePositions: () => void;
  setUpgrades: (ids: readonly string[]) => void;
  render: (elapsed: number, previewOffset: number, alpha: number, advanced: boolean, darkTheme?: boolean) => void;
  focusAgent: (index: number | null) => void;
  focusZone: (point: Point, bounds?: EnvironmentFloorBounds) => void;
  fitCampus: () => void;
  setCameraTilt: (amount: number) => void;
  setAgentPersona: (index: number, persona: CharacterAppearanceRef) => void;
  setAgentCharacterArt: (index: number, art: AuthoredCharacterArt | null) => void;
  setAgentCharacterDefinition: (index: number, characterId: string) => Promise<void>;
  setLivingCompanyIdentity: (index: number, identity: string) => Promise<void>;
  projectDesk: (index: number) => { x: number; y: number } | null;
  projectAgent: (index: number) => { x: number; y: number } | null;
  projectAgentHead: (index: number) => { x: number; y: number } | null;
  projectWorldPoint: (x: number, y: number, z: number) => { x: number; y: number } | null;
  dispose: () => void;
};

export type WorldInteraction = {
  onAgentHover: (index: number | null, clientX: number, clientY: number) => void;
  onAgentSelect: (index: number) => void;
  onWorkstationNoticeSelect?: (slot: number) => void;
  onDeskHover?: (index: number | null, kind: WorkstationTargetKind, affordance: WorkstationAffordance,
    clientX: number, clientY: number, placementId: string | null, deskId: string | null,
    workstationId: string | null) => void;
  onDeskSelect?: (index: number, kind: WorkstationTargetKind, affordance: WorkstationAffordance,
    clientX: number, clientY: number, placementId: string, deskId: string,
    workstationId: string) => void;
  onSpriteHover?: (interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }> | null,
    clientX: number, clientY: number, placementId: string | null) => void;
  onSpriteSelect?: (interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>,
    clientX: number, clientY: number, placementId: string) => void;
  onEmptySelect?: (clientX: number, clientY: number) => void;
  onFocusCleared?: (clientX: number, clientY: number) => void;
  noticeActivityForStation?: (index: number) => LiveNoticeActivity | null;
  recoveryCueForStation?: (index: number) => "interrupted" | "error" | "disconnected" | null;
};

export function createWorld(host: HTMLElement, simulation: WorldSceneState,
  environment: WorldEnvironmentDefinition, interaction?: WorldInteraction, deskArtReview?: DeskArtReview): World {
  validateEnvironmentDefinition(environment);
  validateEnvironmentAssetReferences(environment, ENVIRONMENT_ASSET_REGISTRY);
  const isLive = simulation.mode === "live";
  const livingCompany = isLive && environment.id === "happymachines.living-company";
  const variant = simulation.mode;
  const gameProgress = simulation.mode === "game" ? simulation.progress : undefined;
  const gameRequests = simulation.mode === "game" ? simulation.requests : [];
  const isSlotActive = (slot: number) => isLive
    ? simulation.activeAgentSlots.includes(slot)
    : slot < (gameProgress?.capacity ?? 0);
  const workflowLevel = () => isLive
    ? (simulation.workflowIndicators ? 1 : 0)
    : (gameProgress?.workflow ?? 0);
  const lightingPalette = environment.lightingPalette;
  const lightingResponse = environment.lightingResponse;
  const moonAmbient = new THREE.Color(lightingPalette.moonAmbient);
  const nightFoliage = new THREE.Color(lightingPalette.nightFoliage);
  const gameScene = environment.gameScene;
  const coreDefinition = gameScene.core;
  const coreDisplay = coreDefinition?.position ?? { x: 0, z: 0 };
  const coreScale = coreDefinition?.scale ?? 1;
  const gameRoom = gameScene.room;
  const gameWallProfile = gameSceneWallProfile(environment);
  const cameraInteraction = isLive ? environment.camera.interaction : gameScene.camera.interaction;
  if (!isLive) validateEnvironmentWallProfile(gameWallProfile, gameRoom, PIXEL_ASSET_REGISTRY);
  if (isLive && !interaction?.noticeActivityForStation) {
    throw new Error(`Live environment ${environment.name} needs a workstation activity source.`);
  }
  const room = isLive ? environment.room : gameRoom;
  const spatialLayout = isLive ? environment.spatialLayout : undefined;
  const rearTransitions = isLive ? environment.rearTransitions : undefined;
  const rearSolids = rearTransitions?.length ? rearShellSolidBounds(environment) : undefined;
  const wallProfile = isLive ? { ...environment.wall, surfaces: environment.surfaces,
    ...(spatialLayout ? { sections: [], windowCenters: [], structuralSeams: [], structuralBlocks: [],
      sconceCenters: [], bookcases: [], posters: [], trim: [] } : {}) } : gameWallProfile;
  const windowXs = wallProfile.windowCenters;
  const wallWindow = wallProfile.window;
  const wallSeam = wallProfile.seam;
  const wallSconce = wallProfile.sconce;
  const cameraBase = new THREE.Vector3(...(isLive ? environment.camera.position : gameScene.camera.position));
  const cameraTarget = new THREE.Vector3(...(isLive ? environment.camera.target : gameScene.camera.target));
  const coffeeDefinition = environment.coffee;
  const gameCoffeeCounter = gameScene.coffeeCounter;
  const coffeePosition = (isLive ? coffeeDefinition?.position : gameCoffeeCounter?.position) ?? { x: 0, z: 0 };
  const divider = environment.divider;
  const loungeSofas = environment.lounge?.sofas ?? [];
  const defaultDeskCount = environment.defaultDeskCount;
  const stableDeskPlacements = [...environment.desks].sort((left, right) => left.slot - right.slot);
  const stationPlacements = isLive ? stableDeskPlacements : stableDeskPlacements.slice(0, defaultDeskCount);
  const stationFacingBySlot = new Map(stationPlacements.map(placement => [placement.slot, workstationFacing(placement)]));
  // Workstation contents are authored relative to their own origin; each parent
  // group applies the placement translation and facing exactly once.
  const stationPositions = stationPlacements.map(() => ({ x: 0, z: 0 }));
  const lastDeskSlot = Math.max(-1, ...stationPlacements.map(placement => placement.slot));
  const agentDeskPositions: (Point | undefined)[] = Array.from({ length: lastDeskSlot + 1 });
  const defaultDeskSlots = new Set<number>();
  stationPlacements.forEach((placement, index) => {
    agentDeskPositions[placement.slot] = workstationApproachPoint(placement);
    if (index < defaultDeskCount) defaultDeskSlots.add(placement.slot);
  });
  const scene = new THREE.Scene();
  const artTextures: THREE.Texture[] = [];
  const trackedTextures = new Set<THREE.Texture>();
  const spriteNormalMaps = new WeakMap<THREE.Texture, THREE.Texture | null>();
  const ownedNormalMaps = new Set<THREE.Texture>();
  const catalogSpriteLoads = new Map<string, ReturnType<typeof loadApprovedSpriteTexture>>();
  const ambientCharacterMotions: { figure: THREE.Mesh; baseY: number; baseRotation: number;
    motion: EnvironmentIdleMotion }[] = [];
  const ambientSpriteMotions: { sprite: THREE.Mesh; baseY: number; baseRotation: number;
    motion: EnvironmentIdleMotion }[] = [];
  let worldDisposed = false;
  let islandFailure: unknown;
  const track = <T extends THREE.Texture>(art: T): T => {
    if (!trackedTextures.has(art)) {
      trackedTextures.add(art);
      artTextures.push(art);
    }
    return art;
  };
  const normalMapForSprite = (texture: THREE.Texture): THREE.Texture | null => {
    if (spriteNormalMaps.has(texture)) return spriteNormalMaps.get(texture) ?? null;
    const normalMap = createSpriteNormalMap(texture);
    if (normalMap) ownedNormalMaps.add(normalMap);
    spriteNormalMaps.set(texture, normalMap);
    return normalMap;
  };
  const setSpriteFrame = (material: THREE.MeshStandardMaterial, texture: THREE.Texture) => {
    if (material.normalMap) ownedNormalMaps.add(material.normalMap);
    setNormalizedSpriteFrame(material, texture, normalMapForSprite(texture));
  };
  const loadCatalogSprite = (id: string) => {
    let load = catalogSpriteLoads.get(id);
    if (!load) {
      load = loadApprovedSpriteTexture(id).catch((error: unknown) => {
        catalogSpriteLoads.delete(id);
        throw error;
      });
      catalogSpriteLoads.set(id, load);
    }
    return load;
  };
  // Studio furniture is approved, catalog-backed art. Retain procedural
  // fallbacks while textures load and fit each new silhouette to its existing placement.
  const studioOffice = isLive && environment.id === "happymachines.office";
  const campusHomes = isLive && environment.id === "happymachines.campus";
  const residentialOffice = studioOffice || campusHomes;
  const studioWorkstations = residentialOffice || (isLive && environment.id === "happymachines.company-campus");
  const replaceOfficeSprite = (mesh: THREE.Mesh, assetId: string, fit: "width" | "height",
    onReady?: () => void, enabled = residentialOffice) => {
    if (!enabled) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    const legacyMap = material.map?.image as HTMLCanvasElement | undefined;
    const old = (mesh.geometry as THREE.PlaneGeometry).parameters;
    if (!legacyMap || !legacyMap.width || !legacyMap.height) return;
    const context = legacyMap.getContext("2d");
    if (!context) return;
    const pixels = context.getImageData(0, 0, legacyMap.width, legacyMap.height).data;
    let left = legacyMap.width, top = legacyMap.height, right = 0, bottom = 0;
    for (let y = 0; y < legacyMap.height; y++) for (let x = 0; x < legacyMap.width; x++) {
      if (!pixels[(y * legacyMap.width + x) * 4 + 3]) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
    }
    if (right <= left || bottom <= top) return;
    const referenceWidth = old.width * (right - left) / legacyMap.width;
    const referenceHeight = old.height * (bottom - top) / legacyMap.height;
    const referenceX = mesh.position.x + old.width * ((left + right) / 2 / legacyMap.width - 0.5);
    const ground = mesh.position.y + old.height * (0.5 - bottom / legacyMap.height);
    void loadCatalogSprite(assetId).then(({ asset, texture }) => {
      if (worldDisposed) { texture.dispose(); return; }
      const image = texture.image as HTMLImageElement;
      const canvas = document.createElement("canvas");
      canvas.width = image.width; canvas.height = image.height;
      const boundsContext = canvas.getContext("2d");
      if (!boundsContext) return;
      boundsContext.drawImage(image, 0, 0);
      const rgba = boundsContext.getImageData(0, 0, image.width, image.height).data;
      let minX = image.width, minY = image.height, maxX = 0, maxY = 0;
      for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
        if (!rgba[(y * image.width + x) * 4 + 3]) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x + 1); maxY = Math.max(maxY, y + 1);
      }
      if (maxX <= minX || maxY <= minY) return;
      const scale = fit === "width" ? referenceWidth / (maxX - minX) : referenceHeight / (maxY - minY);
      const [anchorX, anchorY] = asset.anchorPixels ?? [(minX + maxX) / 2, maxY];
      track(texture);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(image.width * scale, image.height * scale);
      mesh.position.x = referenceX + (image.width / 2 - anchorX) * scale;
      mesh.position.y = ground + (anchorY - image.height / 2) * scale;
      setSpriteFrame(material, texture);
      if (mesh.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
        mesh.customDepthMaterial.map = texture;
        mesh.customDepthMaterial.needsUpdate = true;
      }
      onReady?.();
    }).catch((error: unknown) => console.warn(`Could not load studio furniture ${assetId}:`, error));
  };
  const steamMap = isLive ? track(steamTexture()) : null;
  const steamEmitters: ReturnType<typeof createSteamEmitter>[] = [];
  const addSteam = (parent: THREE.Object3D, x: number, y: number, z: number,
    width: number, height: number) => {
    if (!steamMap) throw new Error(`Coffee steam is not enabled for ${environment.name} in this view.`);
    const emitter = createSteamEmitter(parent, steamMap, x, y, z, width, height);
    steamEmitters.push(emitter);
    return emitter.group;
  };
  const camera = new THREE.PerspectiveCamera(isLive ? environment.camera.fieldOfView : gameScene.camera.fieldOfView, 1, 0.1, 100);
  camera.position.copy(cameraBase);
  camera.lookAt(cameraTarget);
  const islandCamera = livingCompany ? createLivingCompanyCamera() : null;
  const activeCamera = islandCamera ?? camera;
  let island: ReturnType<typeof createLivingCompanyScene> | null = null;
  let islandEffects: ReturnType<typeof createLivingCompanyEffects> | null = null;
  const drawingBufferSize = new THREE.Vector2();
  const renderer = new THREE.WebGLRenderer({ antialias: livingCompany, alpha: !livingCompany, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const depthFocus = isLive && !livingCompany && environment.camera.backgroundFocus
    ? new SceneDepthFocus(renderer, environment.camera.backgroundFocus) : null;
  renderer.domElement.className = "world-canvas";
  renderer.domElement.setAttribute("aria-label", `${livingCompany ? "Island" : "Perspective"} view of ${environment.name}`);
  renderer.domElement.setAttribute("role", "img");
  host.appendChild(renderer.domElement);
  let contextLost = false;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    host.classList.add("context-lost");
  };
  const onContextRestored = () => {
    contextLost = false;
    renderer.shadowMap.needsUpdate = true;
    host.classList.remove("context-lost");
  };
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);
  const skyMaterial = new THREE.ShaderMaterial({
    depthWrite: false,
    side: THREE.BackSide,
    toneMapped: false,
    uniforms: {
      uDay: { value: 0.7 },
      uWarm: { value: 0.8 },
      uTime: { value: 0 },
      uSun: { value: new THREE.Vector3(1, 1, -1) },
      uSkyTint: { value: new THREE.Color(0x89d9d0) },
      uUpperNight: { value: new THREE.Color(gameScene.skyPalette.upperNight) },
      uUpperDay: { value: new THREE.Color(gameScene.skyPalette.upperDay) },
      uHorizonNight: { value: new THREE.Color(gameScene.skyPalette.horizonNight) },
      uHorizonDay: { value: new THREE.Color(gameScene.skyPalette.horizonDay) },
      uCoronaNight: { value: new THREE.Color(gameScene.skyPalette.coronaNight) },
      uCoronaDay: { value: new THREE.Color(gameScene.skyPalette.coronaDay) },
      uWarmthColor: { value: new THREE.Color(gameScene.skyPalette.warmth) },
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDirection;
      uniform float uDay;
      uniform float uWarm;
      uniform float uTime;
      uniform vec3 uSun;
      uniform vec3 uSkyTint;
      uniform vec3 uUpperNight;
      uniform vec3 uUpperDay;
      uniform vec3 uHorizonNight;
      uniform vec3 uHorizonDay;
      uniform vec3 uCoronaNight;
      uniform vec3 uCoronaDay;
      uniform vec3 uWarmthColor;
      float hash(vec3 p) {
        return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }
      void main() {
        vec3 direction = normalize(vDirection);
        float horizon = smoothstep(-0.48, 0.65, direction.y);
        vec3 upper = mix(uUpperNight, uUpperDay, uDay);
        upper = mix(upper, uSkyTint, 0.2 * uDay);
        vec3 lower = mix(uHorizonNight, uHorizonDay, uDay);
        vec3 color = mix(lower, upper, horizon);
        color += uWarmthColor * uWarm * uDay * (1.0 - horizon);
        float corona = pow(max(dot(direction, normalize(uSun)), 0.0), 16.0);
        color += corona * mix(uCoronaNight, uCoronaDay, uDay) * (0.5 + uWarm * 0.5);
        vec3 cell = floor(direction * 180.0);
        float star = step(0.999, hash(cell)) * pow(1.0 - uDay, 3.0) * 0.2;
        color += vec3(star);
        float dust = (hash(floor(direction * 380.0 + uTime * 0.14)) - 0.5) * 0.018;
        gl_FragColor = vec4(clamp(color + dust, 0.0, 1.0), 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(45, 24, 14), skyMaterial);
  sky.renderOrder = -1;
  sky.visible = !isLive;
  scene.add(sky);
  const ambient = new THREE.AmbientLight(environment.lightingRig.ambient.tint,
    0.75 * environment.lightingRig.ambient.intensityScale);
  const skyBounce = new THREE.HemisphereLight(environment.lightingRig.hemisphere.skyTint,
    environment.lightingRig.hemisphere.groundTint, 0.9 * environment.lightingRig.hemisphere.intensityScale);
  scene.add(ambient, skyBounce);
  const sunlight = new THREE.DirectionalLight(environment.lightingRig.sun.tint,
    2.4 * environment.lightingRig.sun.intensityScale);
  const applyWorldLighting = createWorldLighting(environment, ambient, skyBounce, sunlight);
  sunlight.position.set(...environment.lightingRig.sun.position);
  sunlight.castShadow = true;
  const shadowSize = host.clientWidth < 980 || matchMedia("(pointer: coarse)").matches ? 1024 : 2048;
  sunlight.shadow.mapSize.set(shadowSize, shadowSize);
  sunlight.shadow.radius = 0.8;
  const shadowExtent = isLive ? environment.camera.shadowExtent : gameScene.camera.shadowExtent;
  sunlight.shadow.camera.left = -shadowExtent;
  sunlight.shadow.camera.right = shadowExtent;
  sunlight.shadow.camera.top = shadowExtent;
  sunlight.shadow.camera.bottom = -shadowExtent;
  sunlight.shadow.bias = -0.00025;
  sunlight.shadow.normalBias = 0.006;
  scene.add(sunlight);
  const coreGlowForm = coreDefinition?.form.glow;
  const coreGlow = coreDefinition && coreGlowForm
    ? new THREE.PointLight(coreDefinition.glowColor, coreGlowForm.intensity,
      coreGlowForm.distance * coreScale, coreGlowForm.decay)
    : null;
  if (coreGlow && coreGlowForm) coreGlow.position.set(coreDisplay.x, coreGlowForm.height * coreScale, coreDisplay.z);
  const coffeeGlow = isLive
    ? coffeeDefinition ? new THREE.PointLight(coffeeDefinition.glow.color, coffeeDefinition.glow.intensity,
      coffeeDefinition.glow.distance, coffeeDefinition.glow.decay) : null
    : gameCoffeeCounter ? new THREE.PointLight(gameCoffeeCounter.glow.color, gameCoffeeCounter.glow.intensity,
      gameCoffeeCounter.glow.distance, gameCoffeeCounter.glow.decay) : null;
  const coffeeGlowOffset = isLive ? coffeeDefinition?.glow.offset : gameCoffeeCounter?.glow.offset;
  if (coffeeGlow && coffeeGlowOffset) {
    coffeeGlow.position.set(coffeePosition.x + coffeeGlowOffset[0], coffeeGlowOffset[1],
      coffeePosition.z + coffeeGlowOffset[2]);
  }
  const workstationFill = environment.lightingRig.workstationFill;
  const deskGlow = new THREE.PointLight(workstationFill.color, 1.1 * workstationFill.intensityScale,
    workstationFill.distance, workstationFill.decay);
  deskGlow.position.set(...workstationFill.position);
  const authoredLocalLights = environment.localLights.filter(definition => isLive || definition.groundOwnerId === undefined).map(definition => {
    const light = new THREE.PointLight(definition.color, definition.intensity, definition.distance, definition.decay);
    light.position.set(...definition.position);
    scene.add(light);
    return { light, definition };
  });
  if (coffeeGlow) scene.add(coffeeGlow);
  scene.add(deskGlow);
  if (coreGlow) scene.add(coreGlow);

  const floorRecipe = isLive ? environment.floor : gameScene.floor;
  block(scene, 0, -0.3, 0, room.halfWidth * 2, floorRecipe.edgeHeight, room.front - room.back,
    isLive ? environment.surfaces.floorEdge : gameScene.surfaces.floorEdge);
  const floorMap = track(floorSurfaceTexture(isLive ? environment.surfaces : gameScene.surfaces, floorRecipe));
  floorMap.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const apartment = new THREE.Group();
  const apartmentRooms = new Map<number, { group: THREE.Group; home: Point; path: THREE.CatmullRomCurve3;
    wire: THREE.Line; spark: THREE.Points; route?: { identity: string; first: THREE.CurvePath<THREE.Vector3>;
      second: THREE.CurvePath<THREE.Vector3> } | null; routeIdentity?: string }>();
  const commutePoint = (room: NonNullable<ReturnType<typeof apartmentRooms.get>>, progress: number) => {
    if (room.route && progress <= 1 / 3) return room.route.first.getPoint(progress * 3);
    if (room.route && progress <= 2 / 3) return room.route.second.getPoint(progress * 3 - 1);
    return room.path.getPoint(progress);
  };
  const floorRoute = (from: Point, to: Point) => {
    const waypoints = routeThroughEnvironment(from, to, environment);
    if (!waypoints) return null;
    const points = [from, ...waypoints, to];
    const route = new THREE.CurvePath<THREE.Vector3>();
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1], b = points[index];
      if (Math.hypot(a.x - b.x, a.z - b.z) > 1e-6) {
        route.add(new THREE.LineCurve3(new THREE.Vector3(a.x, .14, a.z), new THREE.Vector3(b.x, .14, b.z)));
      }
    }
    if (!route.curves.length) route.add(new THREE.LineCurve3(
      new THREE.Vector3(from.x, .14, from.z), new THREE.Vector3(to.x, .14, to.z)));
    return route;
  };
  const apartmentLights: THREE.PointLight[] = [];
  let commuteProgress = new Map<number, VisualCommute>();
  if (residentialOffice) {
    const makeCommuteWire = (path: THREE.CatmullRomCurve3) => {
      const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.getPoints(48)),
        new THREE.ShaderMaterial({
          uniforms: { ink: { value: new THREE.Color(environment.lightingRig.workstationFill.color) }, offset: { value: 0 } },
          vertexShader: `attribute float lineDistance; varying float distanceAlong;
            void main() { distanceAlong = lineDistance; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform vec3 ink; uniform float offset; varying float distanceAlong;
            void main() { if (mod(distanceAlong - offset, 0.25) > 0.12) discard; gl_FragColor = vec4(ink, 0.4); }`,
          transparent: true, depthWrite: false,
        }));
      wire.computeLineDistances();
      return wire;
    };
    const makeCommuteSpark = (path: THREE.CatmullRomCurve3) => {
      const points = path.getPoints(128);
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      geometry.setAttribute("progress", new THREE.Float32BufferAttribute(points.map((_point, index) => index / 128), 1));
      const material = new THREE.ShaderMaterial({
        uniforms: { ink: { value: new THREE.Color(environment.lightingRig.workstationFill.color) },
          head: { value: 0 }, direction: { value: 1 }, time: { value: 0 } },
        vertexShader: `attribute float progress; uniform float time; varying float along;
          void main() {
            along = progress;
            vec3 p = position;
            float jag = sin(progress * 157.0 + time * 18.0) * sin(progress * 83.0 - time * 11.0);
            p.x += jag * .13; p.z += jag * .13; p.y += .10;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = 4.0;
          }`,
        fragmentShader: `uniform vec3 ink; uniform float head; uniform float direction; varying float along;
          void main() {
            float behind = (head - along) * direction;
            if (behind < 0.0 || behind > .16) discard;
            float fade = (1.0 - behind / .16) * (1.0 - smoothstep(.25, .5, length(gl_PointCoord - .5)));
            gl_FragColor = vec4(mix(ink, vec3(1.0), .65), fade);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const spark = new THREE.Points(geometry, material);
      spark.visible = false;
      return spark;
    };
    const transitNode = new THREE.Mesh(new THREE.SphereGeometry(.14, 12, 8),
      new THREE.MeshStandardMaterial({ color: environment.lightingRig.workstationFill.color,
        emissive: environment.lightingRig.workstationFill.color, emissiveIntensity: 1.5 }));
    transitNode.position.set(-room.halfWidth + .15, .16, room.back + 1.9);
    apartment.add(transitNode);
    const homeColumns = campusHomes ? 4 : 2;
    const homeSpacing = campusHomes ? { x: 2.2, z: 1.9 } : { x: 2.75, z: 2.15 };
    const rowCount = Math.ceil((Math.max(-1, ...stationPlacements.map(placement => placement.slot)) + 1) / homeColumns);
    for (let row = 0; row < rowCount; row += 2) {
      const localLight = new THREE.PointLight(environment.lightingRig.workstationFill.color, 0, 6, 2);
      localLight.position.set(-room.halfWidth - (campusHomes ? 4.8 : 2.9), 2.7,
        room.back + 1.7 + row * homeSpacing.z);
      apartmentLights.push(localLight);
      apartment.add(localLight);
    }
    const queues = visualCommuteQueuePoints(environment, Math.max(-1, ...stationPlacements.map(placement => placement.slot)) + 1);
    if (queues.length <= Math.max(-1, ...stationPlacements.map(placement => placement.slot))) {
      console.warn("Not enough clear office commute queue positions; affected agents remain in the office.");
    }
    for (const { slot } of stationPlacements) {
      if (!queues[slot]) continue;
      const home = { x: -room.halfWidth - (campusHomes ? 1.5 : 1.8) - (slot % homeColumns) * homeSpacing.x,
        z: room.back + 1.2 + Math.floor(slot / homeColumns) * homeSpacing.z };
      const group = new THREE.Group();
      group.position.set(home.x, 0, home.z);
      group.scale.setScalar(campusHomes ? 1.1 : 1.3);
      const roomBlocks: THREE.Mesh[] = [];
      roomBlocks.push(block(group, 0, -.16, 0, 1.9, .18, 1.45, environment.surfaces.floorEdge));
      const roomFloor = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 1.37),
        new THREE.MeshStandardMaterial({ map: floorMap, roughness: .8 }));
      roomFloor.rotation.x = -Math.PI / 2;
      roomFloor.position.y = -.06;
      roomFloor.receiveShadow = true;
      group.add(roomFloor);
      roomBlocks.push(block(group, 0, .48, -.69, 1.9, .96, .1, environment.surfaces.themes.light.wall));
      roomBlocks.push(block(group, -.91, .3, 0, .08, .6, 1.45, environment.surfaces.floorEdge));
      roomBlocks.push(block(group, .91, .3, 0, .08, .6, 1.45, environment.surfaces.floorEdge));
      roomBlocks.push(block(group, slot % 2 ? -.38 : .38, .62, -.62, .46, .42, .05,
        environment.lightingRig.workstationFill.color, environment.lightingRig.workstationFill.color, .8));
      roomBlocks.push(block(group, slot % 2 ? -.38 : .38, .62, -.58, .035, .42, .035, environment.surfaces.floorEdge));
      roomBlocks.push(block(group, slot % 2 ? -.38 : .38, .62, -.57, .46, .035, .035, environment.surfaces.floorEdge));
      const batches = new Map<string, THREE.Mesh[]>();
      for (const mesh of roomBlocks) {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const key = `${mat.color.getHex()}:${mat.emissive.getHex()}:${mat.emissiveIntensity}:${mesh.castShadow}`;
        const batch = batches.get(key) ?? [];
        batch.push(mesh);
        batches.set(key, batch);
      }
      for (const batch of batches.values()) {
        if (batch.length < 2) continue;
        const geometries = batch.map(mesh => {
          mesh.updateMatrix();
          return mesh.geometry.clone().applyMatrix4(mesh.matrix);
        });
        const merged = mergeGeometries(geometries);
        geometries.forEach(geometry => geometry.dispose());
        if (!merged) throw new Error("Could not merge apartment geometry.");
        const combined = new THREE.Mesh(merged, batch[0].material);
        combined.castShadow = batch[0].castShadow;
        combined.receiveShadow = true;
        group.add(combined);
        batch.forEach((mesh, index) => {
          group.remove(mesh);
          mesh.geometry.dispose();
          if (index) (mesh.material as THREE.Material).dispose();
        });
      }
      const desk = agentDeskPositions[slot] ?? { x: 0, z: 0 };
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(desk.x, .14, desk.z),
        new THREE.Vector3(queues[slot].x, .14, queues[slot].z),
        new THREE.Vector3(-room.halfWidth + .15, .14, room.back + 1.9),
        new THREE.Vector3(home.x, .14, home.z),
      ]);
      const wire = makeCommuteWire(path);
      const spark = makeCommuteSpark(path);
      apartment.add(group, wire, spark);
      apartmentRooms.set(slot, { group, home, path, wire, spark });
    }
    void loadCatalogSprite("studio-lounge-sofa-review-01").then(({ texture }) => {
      if (worldDisposed) { texture.dispose(); return; }
      track(texture);
      for (const [slot, { group }] of apartmentRooms) {
        cutout(group, texture, slot % 2 ? .4 : -.4, .34, -.22, .9, .68, false, normalMapForSprite(texture));
      }
    }).catch((error: unknown) => console.warn("Could not load apartment furniture", error));
    for (const [assetId, parity] of [["office-monstera-01", 0], ["studio-bookcase-review-01", 1]] as const) {
      void loadCatalogSprite(assetId).then(({ texture }) => {
        if (worldDisposed) { texture.dispose(); return; }
        track(texture);
        for (const [slot, { group }] of apartmentRooms) {
          if (slot % 2 !== parity) continue;
          cutout(group, texture, parity ? -.63 : .63, .34, -.4, .38, .68, false, normalMapForSprite(texture));
        }
      }).catch((error: unknown) => console.warn(`Could not load apartment furnishing ${assetId}`, error));
    }
    apartment.visible = false;
    scene.add(apartment);
  }
  if (isLive && divider) {
    floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
    floorMap.repeat.set(room.halfWidth * 2 / (gameRoom.halfWidth * 2), (room.front - room.back) / (gameRoom.front - gameRoom.back));
  }
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(room.halfWidth * 2 - floorRecipe.planeInset, room.front - room.back - floorRecipe.planeInset),
    new THREE.MeshPhysicalMaterial({
      map: spatialLayout ? null : floorMap, color: spatialLayout?.groundColor ?? 0xffffff,
      roughness: 0.62, metalness: 0.015,
      clearcoat: 0.24, clearcoatRoughness: 0.34,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = floorRecipe.planeY;
  floor.receiveShadow = true;
  scene.add(floor);
  for (const transition of rearTransitions ?? []) {
    const { minX, maxX, minZ, maxZ } = rearTransitionGroundBounds(environment, transition);
    const ground = block(scene, (minX + maxX) / 2, floorRecipe.planeY - .024, (minZ + maxZ) / 2,
      maxX - minX, .05, maxZ - minZ, transition.groundColor);
    ground.receiveShadow = true;
  }
  if (spatialLayout) {
    for (const [index, surface] of spatialLayout.surfaces.entries()) {
      const { minX, maxX, minZ, maxZ } = surface.bounds;
      const slab = block(scene, (minX + maxX) / 2, floorRecipe.planeY - 0.025, (minZ + maxZ) / 2,
        maxX - minX, 0.06, maxZ - minZ, surface.color);
      slab.receiveShadow = true;
      slab.material.polygonOffset = true;
      slab.material.polygonOffsetFactor = 0;
      slab.material.polygonOffsetUnits = -index;
      if (surface.material === "wood") slab.material.map = floorMap;
    }
    for (const wall of spatialLayout.walls) {
      const { minX, maxX, minZ, maxZ } = wall.bounds;
      const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
      const width = maxX - minX, depth = maxZ - minZ, ground = floorRecipe.planeY;
      block(scene, x, ground + wall.height + 0.045, z, width + 0.06, 0.09, depth + 0.06, environment.surfaces.trim);
      if (!wall.window) {
        block(scene, x, ground + wall.height / 2, z, width, wall.height, depth, wall.color);
        continue;
      }
      const opening = wall.window;
      const side = (width - opening.width) / 2;
      const header = wall.height - opening.sill - opening.height;
      for (const direction of [-1, 1]) {
        block(scene, x + direction * (opening.width + side) / 2, ground + wall.height / 2, z,
          side, wall.height, depth, wall.color);
      }
      block(scene, x, ground + opening.sill / 2, z, opening.width, opening.sill, depth, wall.color);
      block(scene, x, ground + opening.sill + opening.height + header / 2, z,
        opening.width, header, depth, wall.color);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(opening.width, opening.height),
        new THREE.MeshStandardMaterial({ color: wallWindow.exterior.glassColor, transparent: true, opacity: 0.28,
          roughness: 0.3, side: THREE.DoubleSide, depthWrite: false }));
      glass.position.set(x, ground + opening.sill + opening.height / 2, z);
      scene.add(glass);
      for (const direction of [-1, 1]) {
        block(scene, x + direction * opening.width / 2, ground + opening.sill + opening.height / 2, z,
          0.08, opening.height, depth + 0.04, environment.surfaces.trim);
      }
      for (const y of [opening.sill, opening.sill + opening.height]) {
        block(scene, x, ground + y, z, opening.width, 0.08, depth + 0.04, environment.surfaces.trim);
      }
      block(scene, x, ground + opening.sill + opening.height / 2, z,
        0.08, opening.height, depth + 0.04, environment.surfaces.trim);
    }
    for (const overhead of spatialLayout.overheads ?? []) {
      const { minX, maxX, minZ, maxZ } = overhead.bounds;
      block(scene, (minX + maxX) / 2, floorRecipe.planeY + overhead.bottom + overhead.height / 2,
        (minZ + maxZ) / 2, maxX - minX, overhead.height, maxZ - minZ, overhead.color);
    }
  }
  const floorShade = new THREE.Mesh(
    new THREE.PlaneGeometry(room.halfWidth * 2 - floorRecipe.planeInset, room.front - room.back - floorRecipe.planeInset),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uSunSide: { value: 0 }, uNight: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uSunSide;
        uniform float uNight;
        void main() {
          float nearEdge = smoothstep(0.15, 0.98, 1.0 - vUv.y);
          float corners = smoothstep(0.15, 1.0, abs(vUv.x - 0.5) * 2.0);
          float awayFromSun = max(0.0, -uSunSide * (vUv.x - 0.5) * 2.0);
          float shade = nearEdge * (0.11 + 0.12 * corners + 0.12 * awayFromSun + 0.06 * uNight);
          gl_FragColor = vec4(0.10, 0.065, 0.13, shade);
        }
      `,
    }),
  );
  floorShade.rotation.x = -Math.PI / 2;
  floorShade.position.y = floorRecipe.shadeY;
  scene.add(floorShade);
  if (isLive) {
    const rugMap = track(wovenRugTexture(environment.surfaces.loungeRug));
    for (const { position, size, palette, surfaceY = DEFAULT_LOUNGE_RUG_SURFACE_Y } of environment.loungeRugs) {
      const rug = new THREE.Mesh(
        new THREE.PlaneGeometry(size[0], size[1]),
        new THREE.MeshStandardMaterial({ map: palette ? track(wovenRugTexture(palette)) : rugMap, roughness: 1 }),
      );
      rug.rotation.x = -Math.PI / 2;
      rug.position.set(position.x, surfaceY, position.z);
      rug.receiveShadow = true;
      scene.add(rug);
    }
  }
  const wall = wallProfile.surfaces.wall;
  const trim = isLive ? environment.surfaces.trim : gameScene.surfaces.trim;
  const liveWallMeshes: THREE.Mesh[] = [];
  const solidRanges = (x: number, width: number): [number, number][] => {
    if (!rearSolids) return [[x, width]];
    return rearSolids.flatMap(solid => {
      const start = Math.max(x - width / 2, solid.minX), end = Math.min(x + width / 2, solid.maxX);
      return end > start ? [[(start + end) / 2, end - start] as [number, number]] : [];
    });
  };
  const wallBlock = (x: number, y: number, width: number, height: number, depth = 0.2) => {
    for (const [center, length] of solidRanges(x, width)) {
      const section = block(scene, center, y, room.back, length, height, depth, wall);
      section.material.emissive.setHex(wallProfile.surfaces.wallEmissive);
      section.material.emissiveIntensity = wallProfile.surfaces.wallEmissiveIntensity;
      if (isLive) liveWallMeshes.push(section);
    }
  };
  for (const section of wallProfile.sections) {
    if (section.region === "full-width") {
      wallBlock(0, section.centerY, room.halfWidth * 2, section.height, section.depth);
      continue;
    }
    let wallStart = -room.halfWidth;
    for (const x of windowXs) {
      const openingStart = x - wallWindow.openingHalfWidth;
      wallBlock((wallStart + openingStart) / 2, section.centerY,
        openingStart - wallStart, section.height, section.depth);
      wallStart = x + wallWindow.openingHalfWidth;
    }
    wallBlock((wallStart + room.halfWidth) / 2, section.centerY,
      room.halfWidth - wallStart, section.height, section.depth);
  }
  if (!spatialLayout) {
    for (const [center, length] of solidRanges(0, room.halfWidth * 2)) {
      const wallCap = block(scene, center, wallProfile.cap.centerY,
        room.back + wallProfile.cap.zOffset, length, wallProfile.cap.height, wallProfile.cap.depth,
        wallProfile.surfaces.wallCap);
      if (isLive) liveWallMeshes.push(wallCap);
    }
  }
  for (const x of wallProfile.structuralSeams) {
    block(scene, x, wallSeam.centerY, room.back + wallSeam.zOffset,
      ...wallSeam.size, wallSeam.color);
  }
  for (const detail of wallProfile.structuralBlocks ?? []) {
    for (const part of wallStructuralParts(detail.shape, detail.size, detail.parts)) {
      block(scene,
        detail.position[0] + part.offset[0],
        detail.position[1] + part.offset[1],
        room.back + detail.position[2] + part.offset[2],
        ...part.size, part.color ?? detail.color, part.emissive ?? 0, part.intensity ?? 0);
    }
  }
  let lampHaloMap: THREE.Texture | null = isLive && spatialLayout ? track(screenHaloTexture()) : null;
  let neonHalo: THREE.Mesh | null = null;
  let neonLight: THREE.PointLight | null = null;
  let signMascot: ReturnType<typeof createSignMascot> | null = null;
  const environmentSign = spatialLayout ? undefined : environment.sign;
  if (environmentSign && (isLive || gameScene.titleSign)) {
  lampHaloMap = isLive ? track(screenHaloTexture()) : null;
  if (isLive) {
    for (const piece of environmentSign.frame) {
      block(scene,
        environmentSign.position[0] + piece.offset[0],
        environmentSign.position[1] + piece.offset[1],
        room.back + environmentSign.position[2] + piece.offset[2],
        piece.size[0], piece.size[1], piece.size[2], piece.color);
    }
  }
  neonHalo = lampHaloMap ? new THREE.Mesh(
    new THREE.PlaneGeometry(...environmentSign.halo.size),
    new THREE.MeshBasicMaterial({
      map: lampHaloMap, color: environmentSign.halo.color, transparent: true, opacity: environmentSign.halo.opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  ) : null;
  if (neonHalo) {
    neonHalo.position.set(
      environmentSign.position[0] + environmentSign.halo.offset[0],
      environmentSign.position[1] + environmentSign.halo.offset[1],
      room.back + environmentSign.position[2] + environmentSign.halo.offset[2],
    );
    scene.add(neonHalo);
  }
  neonLight = isLive ? new THREE.PointLight(
    environmentSign.light.color, 0, environmentSign.light.distance, environmentSign.light.decay,
  ) : null;
  if (neonLight) {
    neonLight.position.set(
      environmentSign.position[0] + environmentSign.light.offset[0],
      environmentSign.position[1] + environmentSign.light.offset[1],
      room.back + environmentSign.position[2] + environmentSign.light.offset[2],
    );
    scene.add(neonLight);
  }
  signMascot = environmentSign.animation?.kind === "happymachines-mascot"
    ? studioOffice ? createProviderFaceSign() : createSignMascot(environmentSign.animation) : null;
  if (signMascot) track(signMascot.texture);
  const titleMap = signMascot?.texture ?? (environmentSign.source === "catalog" ? null :
    track(createPixelAsset(environmentSign.assetId as PixelAssetId, environmentSign.variant ?? 0)));
  const titleMaterial = new THREE.MeshBasicMaterial({
    ...(titleMap ? { map: titleMap } : {}),
    color: titleMap ? 0xffffff : 0x777777,
    transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, toneMapped: !isLive,
  });
  const gameTitleSign = environment.gameScene.titleSign ?? {
    position: environmentSign.position, size: environmentSign.size,
  };
  const title = new THREE.Mesh(
    new THREE.PlaneGeometry(isLive ? environmentSign.size[0] : gameTitleSign.size[0],
      isLive ? environmentSign.size[1] : gameTitleSign.size[1]),
    titleMaterial,
  );
  title.position.set(
    isLive ? environmentSign.position[0] : gameTitleSign.position[0],
    isLive ? environmentSign.position[1] : gameTitleSign.position[1],
    room.back + (isLive ? environmentSign.position[2] : gameTitleSign.position[2]),
  );
  scene.add(title);
  if (environmentSign.source === "catalog") {
    void loadCatalogSprite(environmentSign.assetId).then(({ texture }) => {
      if (worldDisposed) {
        texture.dispose();
        return;
      }
      track(texture);
      titleMaterial.map = texture;
      titleMaterial.color.set(0xffffff);
      titleMaterial.needsUpdate = true;
    }).catch((error: unknown) => console.warn(`Could not load environment sign ${environmentSign.assetId}:`, error));
  }
  }
  for (const trimPiece of wallProfile.trim) {
    for (const [center, length] of solidRanges(0, room.halfWidth * 2 - trimPiece.widthInset)) {
      block(scene, center, trimPiece.centerY, room.back + trimPiece.zOffset,
        length, trimPiece.height, trimPiece.depth, trimPiece.color);
    }
  }
  const foliageMaterial = new THREE.MeshBasicMaterial({
    map: track(windowFoliageTexture(wallWindow.exterior.foliagePalette)), transparent: true, alphaTest: 0.03,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const windowSkyMaterials: THREE.MeshBasicMaterial[] = [];
  for (const x of windowXs) {
    if (isLive) {
      const windowSky = new THREE.Mesh(new THREE.PlaneGeometry(...wallWindow.skySize),
        new THREE.MeshBasicMaterial({ color: wallWindow.exterior.skyBaseColor, toneMapped: false }));
      windowSky.position.set(x, room.windowY, room.back - 0.19);
      scene.add(windowSky);
      windowSkyMaterials.push(windowSky.material as THREE.MeshBasicMaterial);
    }
    const foliage = new THREE.Mesh(new THREE.PlaneGeometry(...wallWindow.foliageSize), foliageMaterial);
    foliage.position.set(x, room.windowY, room.back - 0.14);
    scene.add(foliage);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(...wallWindow.glassSize),
      new THREE.MeshPhysicalMaterial({
        color: wallWindow.exterior.glassColor,
        transparent: true, opacity: 0.14, roughness: 0.12, metalness: 0,
        clearcoat: 0.9, clearcoatRoughness: 0.08,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    glass.position.set(x, room.windowY, room.back + wallWindow.glassZOffset);
    scene.add(glass);
    block(scene, x, wallWindow.sill.y, room.back + wallWindow.sill.zOffset, ...wallWindow.sill.size, trim);
    block(scene, x, wallWindow.header.y, room.back + wallWindow.header.zOffset, ...wallWindow.header.size, trim);
    for (const offset of wallWindow.mullions.offsets) {
      block(scene, x + offset, room.windowY, room.back + wallWindow.mullions.zOffset, ...wallWindow.mullions.size, trim);
    }
  }
  for (const poster of wallProfile.posters) {
    const [x, y, z] = poster.position;
    const [width, height] = poster.size;
    const asset = PIXEL_ASSET_REGISTRY.find((definition) => definition.id === poster.assetId);
    if (!asset) throw new RangeError(`Wall profile references unknown pixel asset ${poster.assetId}.`);
    cutout(scene, track(asset.create(poster.variant)), x, y, z, width, height);
  }
  const wallWashMap = isLive ? track(sconceWashTexture()) : null;
  const sconces = wallProfile.sconceCenters.map((x) => {
    const wash = wallWashMap ? new THREE.Mesh(
      new THREE.PlaneGeometry(...wallSconce.wash.size),
      new THREE.MeshBasicMaterial({
        map: wallWashMap, transparent: true, depthWrite: false, toneMapped: false,
        blending: THREE.AdditiveBlending, opacity: 0,
      }),
    ) : null;
    if (wash) {
      wash.position.set(x, wallSconce.wash.position[0], room.back + wallSconce.wash.position[1]);
      scene.add(wash);
    }
    block(scene, x, wallSconce.mount.y, room.back + wallSconce.mount.zOffset,
      ...wallSconce.mount.size, wallSconce.mount.color);
    const bulb = block(scene, x, wallSconce.bulb.y, room.back + wallSconce.bulb.zOffset,
      ...wallSconce.bulb.size, wallSconce.bulb.color, wallSconce.bulb.emissive, wallSconce.bulb.intensity);
    const glow = new THREE.PointLight(wallSconce.light.color, 0, wallSconce.light.distance, wallSconce.light.decay);
    glow.position.set(x, wallSconce.light.y, room.back + wallSconce.light.zOffset);
    scene.add(glow);
    return { bulb, glow, wash };
  });
  const floorLamps = lampHaloMap ? environment.floorLamps.map(({ position }) => {
    const { x, z } = position;
    const lamp = environment.floorLamp;
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(...lamp.pool.size),
      new THREE.MeshBasicMaterial({
        map: lampHaloMap, color: lamp.pool.color, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, lamp.pool.y, z + lamp.pool.zOffset);
    scene.add(pool);
    block(scene, x, lamp.base.centerY, z, ...lamp.base.size, lamp.base.color);
    block(scene, x, lamp.pole.centerY, z, ...lamp.pole.size, lamp.pole.color);
    const shade = block(scene, x, lamp.shade.centerY, z, ...lamp.shade.size,
      lamp.shade.color, lamp.shade.emissive, lamp.shade.intensity);
    block(scene, x, lamp.shadeCap.centerY, z, ...lamp.shadeCap.size, lamp.shadeCap.color);
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(...lamp.halo.size),
      new THREE.MeshBasicMaterial({
        map: lampHaloMap, color: lamp.halo.color, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0,
      }),
    );
    halo.position.set(x, lamp.halo.y, z + lamp.halo.zOffset);
    scene.add(halo);
    const glow = new THREE.PointLight(lamp.light.color, 0, lamp.light.distance, lamp.light.decay);
    glow.position.set(x, lamp.light.y, z + lamp.light.zOffset);
    scene.add(glow);
    return { shade, glow, halo, pool };
  }) : [];
  if (isLive && divider) {
    const length = divider.endZ - divider.startZ;
    const middle = (divider.startZ + divider.endZ) / 2;
    const structure = divider.structure;
    for (const x of [-divider.x, divider.x]) {
      block(scene, x, structure.base.centerY, middle, structure.base.size[0], structure.base.size[1], length, structure.base.color);
      block(scene, x, structure.cap.centerY, middle, structure.cap.size[0], structure.cap.size[1], length, structure.cap.color);
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(length - structure.glass.endInset, structure.glass.height),
        new THREE.MeshBasicMaterial({
          color: structure.glass.color, transparent: true, opacity: structure.glass.opacity,
          depthWrite: false, side: THREE.DoubleSide,
        }),
      );
      glass.rotation.y = Math.PI / 2;
      glass.position.set(x, structure.glass.centerY, middle);
      scene.add(glass);
      block(scene, x, structure.rail.centerY, middle, structure.rail.size[0], structure.rail.size[1], length, structure.rail.color);
      const postPositions = { start: divider.startZ, middle, end: divider.endZ };
      for (const location of structure.posts.locations) {
        block(scene, x, structure.posts.centerY, postPositions[location],
          structure.posts.size[0], structure.posts.size[1], structure.posts.size[2], structure.posts.color);
      }
    }
  }

  // Bookcases are room content in both presentations. The game-scene profile
  // can reposition the same authored recipe without duplicating its renderer.
  for (const bookcase of wallProfile.bookcases) {
    const [x, y, z] = bookcase.position;
    const [width, height] = bookcase.size;
    const frame = bookcase.frame!;
    const asset = PIXEL_ASSET_REGISTRY.find((definition) => definition.id === bookcase.assetId);
    if (!asset) throw new RangeError(`Environment ${environment.id} references unknown pixel asset ${bookcase.assetId}.`);
    const bookcaseFrame = block(scene, x + frame.offset[0], y + frame.offset[1], z + frame.offset[2],
      width + frame.padding[0] * 2, height + frame.padding[1] * 2, frame.depth, frame.color);
    const bookcaseMesh = cutout(scene, track(asset.create(bookcase.variant)), x, y, z, width, height);
    replaceOfficeSprite(bookcaseMesh, "studio-bookcase-review-01", "height", () => { bookcaseFrame.visible = false; });
  }

  let core: THREE.Mesh | undefined;
  if (!isLive && coreDefinition) {
    const form = coreDefinition.form;
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(form.rug.radius * coreScale, form.rug.radius * coreScale,
        form.rug.thickness * coreScale, form.rug.segments), material(form.rug.color),
    );
    rug.position.set(coreDisplay.x, form.rug.thickness * coreScale * form.rug.centerYMultiplier, coreDisplay.z);
    rug.receiveShadow = true;
    scene.add(rug);
    const coreArt = track(createPixelAsset(
      coreDefinition.source === "catalog" ? "core-body" : coreDefinition.assetId as PixelAssetId,
      coreDefinition.variant ?? 0,
    ));
    const coreBack = cutout(scene, coreArt, coreDisplay.x + form.backing.offset[0] * coreScale,
      form.backing.offset[1] * coreScale, coreDisplay.z + form.backing.offset[2] * coreScale,
      form.backing.size[0] * coreScale, form.backing.size[1] * coreScale);
    const coreBackMaterial = coreBack.material as THREE.MeshStandardMaterial;
    coreBackMaterial.color.setHex(form.backing.tint);
    coreBackMaterial.emissiveIntensity = 0;
    coreBack.castShadow = false;
    core = cutout(scene, coreArt, coreDisplay.x + form.body.offset[0] * coreScale,
      form.body.offset[1] * coreScale, coreDisplay.z + form.body.offset[2] * coreScale,
      form.body.size[0] * coreScale, form.body.size[1] * coreScale);
    const coreMaterial = core.material as THREE.MeshStandardMaterial;
    coreMaterial.emissive.setHex(0xffffff);
    coreMaterial.emissiveMap = coreArt;
    if (coreDefinition.source === "catalog") {
      void loadCatalogSprite(coreDefinition.assetId).then(({ texture }) => {
        if (worldDisposed) {
          texture.dispose();
          return;
        }
        track(texture);
        coreBackMaterial.map = texture;
        coreMaterial.map = texture;
        coreMaterial.emissiveMap = texture;
        coreBackMaterial.needsUpdate = true;
        coreMaterial.needsUpdate = true;
      }).catch((error: unknown) => console.warn(`Could not load environment core ${coreDefinition.assetId}:`, error));
    }
    const coreLabel = label(coreDefinition.label);
    coreLabel.position.set(coreDisplay.x + form.labelOffset[0] * coreScale,
      form.labelOffset[1] * coreScale, coreDisplay.z + form.labelOffset[2] * coreScale);
    coreLabel.scale.multiplyScalar(coreScale);
    scene.add(coreLabel);
  }

  const counter = isLive ? coffeeDefinition?.counter : gameCoffeeCounter;
  if (counter) {
    const counterArt = isLive ? track(coffeeCounterArt(variant)) : track(createPixelAsset(
      gameCoffeeCounter?.source === "catalog" ? "coffee-counter-game" : gameCoffeeCounter!.assetId as PixelAssetId,
      gameCoffeeCounter?.variant ?? 0,
    ));
    const counterSprite = cutout(scene, counterArt,
      coffeePosition.x, counter.y, coffeePosition.z, counter.width, counter.height, true);
    replaceOfficeSprite(counterSprite, "studio-coffee-counter-review-01", "width");
    if (!isLive && gameCoffeeCounter?.source === "catalog") {
      void loadCatalogSprite(gameCoffeeCounter.assetId).then(({ texture }) => {
        if (worldDisposed) {
          texture.dispose();
          return;
        }
        track(texture);
        const material = counterSprite.material as THREE.MeshStandardMaterial;
        setSpriteFrame(material, texture);
      }).catch((error: unknown) => console.warn(`Could not load game-scene coffee counter ${gameCoffeeCounter.assetId}:`, error));
    }
    if (isLive && coffeeDefinition) {
      for (const cup of coffeeDefinition.cups) {
        const [cupX, cupY] = cup.anchor;
        const [width, height] = cup.steamSize;
        addSteam(scene, coffeePosition.x + (cupX / 96 - 0.5) * counter.width,
          counter.y + (0.5 - cupY / 56) * counter.height, coffeePosition.z + 0.12, width, height);
      }
    }
  }
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const shadowContext = shadowCanvas.getContext("2d");
  if (!shadowContext) throw new Error("Canvas 2D is required for contact shadows.");
  const shadowGradient = shadowContext.createRadialGradient(32, 32, 3, 32, 32, 31);
  shadowGradient.addColorStop(0, "#302838a8");
  shadowGradient.addColorStop(0.25, "#3028388a");
  shadowGradient.addColorStop(0.65, "#30283832");
  shadowGradient.addColorStop(1, "#29233500");
  shadowContext.fillStyle = shadowGradient;
  shadowContext.fillRect(0, 0, 64, 64);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  shadowTexture.magFilter = THREE.LinearFilter;
  const contacts: { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; opacity: number }[] = [];
  const contact = (parent: THREE.Object3D, x: number, z: number, width: number, depth: number,
    y = floorRecipe.contactY, opacity = 0.54) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity, toneMapped: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.renderOrder = 3;
    parent.add(mesh);
    contacts.push({ mesh, opacity });
  };
  if (!isLive && coreDefinition) {
    const shadow = coreDefinition.form.contactShadow;
    contact(scene, coreDisplay.x, coreDisplay.z, shadow.size[0] * coreScale, shadow.size[1] * coreScale,
      shadow.y * coreScale);
  }
  if (isLive && coffeeDefinition) {
    contact(scene, coffeePosition.x, coffeePosition.z,
      coffeeDefinition.contact.size[0], coffeeDefinition.contact.size[1], coffeeDefinition.contact.y);
  } else if (!isLive && gameCoffeeCounter) {
    const coffeeContact = gameCoffeeCounter.contact;
    contact(scene, coffeePosition.x, coffeePosition.z, coffeeContact.width, coffeeContact.depth);
  }
  for (const sofa of loungeSofas) {
    const bodyAsset = PIXEL_ASSET_REGISTRY.find((asset) => asset.id === sofa.body.assetId);
    const frontAsset = PIXEL_ASSET_REGISTRY.find((asset) => asset.id === sofa.front.assetId);
    if (!bodyAsset || !frontAsset) throw new RangeError(`Environment ${environment.id} has an unknown lounge sofa sprite.`);
    const sofaBody = cutout(scene, track(bodyAsset.create(sofa.body.variant)),
      sofa.position.x + sofa.body.offset[0], sofa.body.centerY + sofa.body.offset[1],
      sofa.position.z + sofa.body.offset[2], sofa.body.size[0], sofa.body.size[1], true);
    const sofaFront = cutout(scene, track(frontAsset.create(sofa.front.variant)),
      sofa.position.x + sofa.front.offset[0], sofa.front.centerY + sofa.front.offset[1],
      sofa.position.z + sofa.front.offset[2], sofa.front.size[0], sofa.front.size[1]);
    replaceOfficeSprite(sofaBody, "studio-lounge-sofa-review-01", "width", () => { sofaFront.visible = false; });
    contact(scene,
      sofa.position.x + sofa.groundingShadow.offset[0], sofa.position.z + sofa.groundingShadow.offset[1],
      sofa.groundingShadow.size[0], sofa.groundingShadow.size[1], sofa.groundingShadow.y, sofa.groundingShadow.opacity);
  }
  for (const placement of environment.characterPlacements) {
    const character = characterDefinitionById(placement.characterDefinitionId);
    const appearance = characterAppearanceById(placement.appearanceId);
    const frames = agentArt(appearance.id);
    const facing = placement.facing ?? "away";
    const pose = placement.pose ?? "idle";
    const sprite = frames[pose][facing];
    for (const directions of Object.values(frames)) {
      for (const texture of Object.values(directions)) if (texture !== sprite) texture.dispose();
    }
    const texture = track(sprite);
    const scale = placement.scale ?? 1;
    const width = character.render.width * scale;
    const height = character.render.height * scale;
    const [x, y, z] = placement.position;
    const figure = cutout(scene, texture, x, y + character.render.y * scale, z + character.render.z,
      width, height, placement.castsShadow ?? true);
    if (placement.idleMotion) ambientCharacterMotions.push({ figure, baseY: figure.position.y,
      baseRotation: figure.rotation.z, motion: placement.idleMotion });
    contact(scene, x, z, Math.max(0.35, width * 0.78), Math.max(0.25, width * 0.56), floorRecipe.contactY, 0.5);
    // Keep room dressing available immediately with the established procedural
    // sprite, then replace it with approved authored idle art when its sheets
    // finish loading. A missing file never affects the room or agent harness.
    if (pose === "idle" && character.spriteArt) {
      void loadAuthoredCharacterArt(character.spriteArt).then(art => {
        if (worldDisposed) {
          art.dispose();
          return;
        }
        const authoredFrame = art.poses[pose]?.[facing] ?? art.idle[facing];
        for (const frame of Object.values(art.idle)) if (frame !== authoredFrame) frame.dispose();
        for (const directions of Object.values(art.poses)) {
          for (const poseFrame of Object.values(directions)) if (poseFrame !== authoredFrame) poseFrame.dispose();
        }
        for (const clip of Object.values(art.idleClips)) {
          for (const clipFrame of clip.frames) if (clipFrame !== authoredFrame) clipFrame.dispose();
        }
        for (const framesForFacing of Object.values(art.walking)) {
          for (const walkingFrame of framesForFacing.frames) walkingFrame.dispose();
        }
        track(authoredFrame);
        const spriteMaterial = figure.material as THREE.MeshStandardMaterial;
        setSpriteFrame(spriteMaterial, authoredFrame);
        if (figure.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
          figure.customDepthMaterial.map = authoredFrame;
          figure.customDepthMaterial.needsUpdate = true;
        }
      }).catch(() => {
        // The procedural room-character sprite remains as the safe fallback.
      });
    }
  }
  const makeAgentModel = (id: number) => {
    const frames = agentArt(id);
    Object.values(frames).flatMap((directions) => Object.values(directions)).forEach(track);
    const model = createAgent(id, shadowTexture, frames, normalMapForSprite(frames.idle.away));
    if (livingCompany) model.group.rotation.y = Math.atan2(19, 28);
    const mugSteam = steamMap ? addSteam(model.group, 0.35, 0.62, 0.12, 0.24, 0.38) : null;
    if (mugSteam) mugSteam.visible = false;
    const halo = isLive ? new THREE.Mesh(
      new THREE.RingGeometry(0.37, 0.49, 48),
      new THREE.MeshBasicMaterial({ color: environment.lightingPalette.agentFocusHalo, transparent: true, opacity: 0,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    ) : null;
    if (halo) {
      halo.rotation.x = -Math.PI / 2;
      halo.renderOrder = 4;
      halo.visible = false;
      scene.add(halo);
    }
    scene.add(model.group, model.shadow);
    return { ...model, mugSteam, halo };
  };
  const agentMeshes = simulation.agents.map((agent) => makeAgentModel(agent.id));
  const spriteFootPosition = new THREE.Vector3();
  const sharedCharacterArt = new Map<string, { refs: number; promise: Promise<AuthoredCharacterArt> }>();
  const acquireCharacterArt = async (id: string, definition: NonNullable<CharacterDefinition["spriteArt"]>) => {
    let entry = sharedCharacterArt.get(id);
    if (!entry) {
      entry = { refs: 0, promise: loadAuthoredCharacterArt(definition) };
      sharedCharacterArt.set(id, entry);
    }
    const shared = entry;
    shared.refs++;
    try {
      const art = await shared.promise;
      let released = false;
      return { ...art, dispose() {
        if (released) return;
        released = true;
        if (--shared.refs === 0) {
          if (sharedCharacterArt.get(id) === shared) sharedCharacterArt.delete(id);
          art.dispose();
        }
      } };
    } catch (error) {
      if (--shared.refs === 0 && sharedCharacterArt.get(id) === shared) sharedCharacterArt.delete(id);
      throw error;
    }
  };
  const personas: CharacterAppearanceRef[] = agentMeshes.map((_, index) => index);
  const characterLoadTokens = new Map<number, number>();
  const setAgentPersona = (index: number, persona: CharacterAppearanceRef) => {
    while (agentMeshes.length <= index) {
      agentMeshes.push(makeAgentModel(agentMeshes.length));
      personas.push(agentMeshes.length - 1);
    }
    const model = agentMeshes[index];
    if (!model || personas[index] === persona) return;
    const frames = agentArt(persona);
    Object.values(frames).flatMap(directions => Object.values(directions)).forEach(track);
    model.frames = frames;
    personas[index] = persona;
  };
  const setAgentCharacterArt = (index: number, art: AuthoredCharacterArt | null) => {
    if (!Number.isInteger(index) || index < 0) {
      art?.dispose();
      throw new RangeError("Character art requires a non-negative agent index.");
    }
    characterLoadTokens.set(index, (characterLoadTokens.get(index) ?? 0) + 1);
    if (worldDisposed) {
      art?.dispose();
      return;
    }
    while (agentMeshes.length <= index) {
      agentMeshes.push(makeAgentModel(agentMeshes.length));
      personas.push(agentMeshes.length - 1);
    }
    const model = agentMeshes[index];
    if (!model) {
      art?.dispose();
      throw new RangeError(`No agent model exists at index ${index}.`);
    }
    model.figure.visible = model.backing.visible = true;
    model.authoredArt?.dispose();
    model.authoredArt = art ?? undefined;
    if (art) {
      model.figure.geometry.dispose();
      model.figure.geometry = new THREE.PlaneGeometry(art.render.width, art.render.height);
      model.figure.position.y = art.render.y;
      model.figure.position.z = art.render.z;
      model.backing.geometry.dispose();
      model.backing.geometry = new THREE.PlaneGeometry(art.render.width + 0.04, art.render.height + 0.03);
      model.backing.position.y = art.render.y + 0.01;
      model.backing.position.z = -0.065;
      const frame = art.idle[model.facing];
      setSpriteFrame(model.figure.material as THREE.MeshStandardMaterial, frame);
      if (model.figure.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
        model.figure.customDepthMaterial.map = frame;
        model.figure.customDepthMaterial.needsUpdate = true;
      }
      setSpriteFrame(model.backing.material as THREE.MeshStandardMaterial, frame);
    } else {
      const character = model.characterDefinition;
      model.figure.geometry.dispose();
      model.figure.geometry = new THREE.PlaneGeometry(character.render.width, character.render.height);
      model.figure.position.y = character.render.y;
      model.figure.position.z = character.render.z;
      model.backing.geometry.dispose();
      model.backing.geometry = new THREE.PlaneGeometry(character.render.width + 0.04,
        character.render.height + 0.03);
      model.backing.position.y = character.render.y + 0.01;
      model.backing.position.z = -0.065;
      // Drop disposed authored textures immediately instead of waiting for the
      // next animation tick to replace the material maps.
      const frame = model.frames.idle[model.facing];
      setSpriteFrame(model.figure.material as THREE.MeshStandardMaterial, frame);
      if (model.figure.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
        model.figure.customDepthMaterial.map = frame;
        model.figure.customDepthMaterial.needsUpdate = true;
      }
      setSpriteFrame(model.backing.material as THREE.MeshStandardMaterial, frame);
    }
  };
  const setAgentCharacterDefinition = async (index: number, characterId: string) => {
    if (!Number.isInteger(index) || index < 0) throw new RangeError("Character definition requires a non-negative agent index.");
    if (worldDisposed) return;
    while (agentMeshes.length <= index) {
      agentMeshes.push(makeAgentModel(agentMeshes.length));
      personas.push(agentMeshes.length - 1);
    }
    const model = agentMeshes[index];
    if (!model) throw new RangeError(`No agent model exists at index ${index}.`);
    if (model.requestedCharacterDefinitionId === characterId) return;
    const token = (characterLoadTokens.get(index) ?? 0) + 1;
    characterLoadTokens.set(index, token);
    model.requestedCharacterDefinitionId = characterId;
    const definition = characterDefinitionById(characterId);
    if (!definition.spriteArt) {
      if (characterLoadTokens.get(index) === token) {
        model.characterDefinition = definition;
        model.characterDefinitionId = characterId;
        setAgentCharacterArt(index, null);
      }
      return;
    }
    model.figure.visible = model.backing.visible = false;
    let art: AuthoredCharacterArt;
    try {
      art = await acquireCharacterArt(characterId, definition.spriteArt);
    } catch (error) {
      if (!worldDisposed && characterLoadTokens.get(index) === token) {
        model.characterDefinition = definition;
        model.characterDefinitionId = characterId;
      }
      throw error;
    }
    if (worldDisposed || characterLoadTokens.get(index) !== token) {
      art.dispose();
      return;
    }
    model.characterDefinition = definition;
    model.characterDefinitionId = characterId;
    setAgentCharacterArt(index, art);
  };
  const livingCharacterLoads = new Map<number, Promise<LivingCompanyCharacter>>();
  const livingCharacters = new Map<number, { identity: string; art: LivingCompanyCharacter }>();
  const livingCharacterRequests = new Map<number, string>();
  const setLivingCompanyIdentity = async (index: number, identity: string) => {
    if (!livingCompany) return;
    if (!Number.isInteger(index) || index < 0 || !identity) throw new RangeError("Living Company identity requires a valid slot and ID.");
    while (agentMeshes.length <= index) {
      agentMeshes.push(makeAgentModel(agentMeshes.length));
      personas.push(agentMeshes.length - 1);
    }
    if (livingCharacterRequests.get(index) === identity) return;
    livingCharacterRequests.set(index, identity);
    livingCharacters.delete(index);
    const model = agentMeshes[index]!;
    model.figure.visible = model.backing.visible = false;
    const characterIndex = livingCompanyCharacterIndex(identity);
    let pending = livingCharacterLoads.get(characterIndex);
    if (!pending) {
      pending = loadLivingCompanyCharacter(characterIndex, track, () => worldDisposed);
      livingCharacterLoads.set(characterIndex, pending);
    }
    try {
      const art = await pending;
      if (worldDisposed || livingCharacterRequests.get(index) !== identity) return;
      livingCharacters.set(index, { identity, art });
      model.figure.material.dispose();
      model.figure.material = createNormalizedSpriteMaterial(art.idle.south, { unlit: true, alphaTest: .5 });
      model.figure.visible = true;
      model.backing.visible = false;
    } catch (error) {
      if (!worldDisposed) islandFailure = error;
      throw error;
    }
  };
  let previousPositions = simulation.agents.map(({ x, z }) => ({ x, z }));
  const contextRoom = new THREE.Group();
  const contextStation = environment.contextStation;
  contextRoom.visible = !isLive && !!contextStation && !!gameProgress?.context;
  const lockedContext = new THREE.Group();
  lockedContext.visible = !isLive && !!contextStation && !gameProgress?.context;
  if (!isLive && contextStation) {
    const [platformX, platformY, platformZ] = contextStation.platform.position;
    const [platformWidth, platformHeight, platformDepth] = contextStation.platform.size;
    block(contextRoom, platformX, platformY, platformZ, platformWidth, platformHeight, platformDepth,
      contextStation.platform.color);
    const [consoleX, consoleY, consoleZ] = contextStation.console.position;
    const [consoleWidth, consoleHeight] = contextStation.console.size;
    const consoleArt = track(createPixelAsset(
      contextStation.console.source === "catalog" ? "context-console" : contextStation.console.assetId as PixelAssetId,
      contextStation.console.variant ?? 0,
    ));
    const consoleSprite = cutout(contextRoom, consoleArt, consoleX, consoleY, consoleZ, consoleWidth, consoleHeight);
    if (contextStation.console.source === "catalog") {
      void loadCatalogSprite(contextStation.console.assetId).then(({ texture }) => {
        if (worldDisposed) {
          texture.dispose();
          return;
        }
        track(texture);
        const material = consoleSprite.material as THREE.MeshStandardMaterial;
        setSpriteFrame(material, texture);
      }).catch((error: unknown) => console.warn(`Could not load context-station console ${contextStation.console.assetId}:`, error));
    }
    contact(contextRoom, contextStation.console.contact.position.x, contextStation.console.contact.position.z,
      contextStation.console.contact.size[0], contextStation.console.contact.size[1],
      contextStation.console.contact.y, contextStation.console.contact.opacity);
    contextStation.materials.forEach((item) => {
      const [x, y, z] = item.position;
      cutout(contextRoom, track(createPixelAsset(item.assetId as PixelAssetId, item.variant ?? 0)),
        x, y, z, item.size[0], item.size[1]);
      contact(contextRoom, item.contact.position.x, item.contact.position.z, item.contact.size[0],
        item.contact.size[1], item.contact.y, item.contact.opacity);
    });
    const contextLabel = label("CONTEXT");
    contextLabel.position.set(...contextStation.labelPosition);
    contextRoom.add(contextLabel);
    scene.add(contextRoom);
    const ghostLabel = label("CONTEXT  ?");
    ghostLabel.position.set(...contextStation.lockedLabelPosition);
    lockedContext.add(ghostLabel);
    scene.add(lockedContext);
  }
  const stations = stationPlacements.map((placement) => {
    const station = new THREE.Group();
    station.position.set(placement.position.x, 0, placement.position.z);
    station.rotation.y = workstationRotationRadians(placement);
    scene.add(station);
    return station;
  });
  const deskEquipment = stationPositions.map((_, index) => {
    const equipment = new THREE.Group();
    equipment.visible = !isLive || index < defaultDeskCount;
    stations[index].add(equipment);
    return equipment;
  });
  const chairs: THREE.Mesh[] = [];
  const chairBySlot = new Map<number, THREE.Mesh>();
  const stationWorkstations = stationPlacements.map((placement) => workstationDefinitionFor(environment, placement.workstationId));
  const monitorDepth = residentialOffice ? -.18 : 0;
  const monitors = stationPositions.map(({ x, z }, index) => {
    const station = stations[index];
    const equipment = deskEquipment[index];
    // Workstation children use placement-local coordinates; the station group
    // owns the authored position and quarter-turn.
    const workstation = stationWorkstations[index];
    const furniture = desk(station, 0, 0, stationPlacements[index].slot, track, variant, equipment, workstation, deskArtReview, monitorDepth);
    chairs.push(furniture.chair);
    chairBySlot.set(stationPlacements[index].slot, furniture.chair);
    if (deskArtReview?.slot !== stationPlacements[index].slot) {
      replaceOfficeSprite(furniture.desk, "studio-oak-desk-review-02", "height", undefined, studioWorkstations);
    }
    replaceOfficeSprite(furniture.chair, "studio-task-chair-review-01", "height", undefined, studioWorkstations);
    for (const object of workstation.objects) {
      const shadow = object.groundingShadow;
      if (shadow) contact(equipment, shadow.offset[0], shadow.offset[1] + (object.id === "computer" ? monitorDepth : 0),
        shadow.size[0], shadow.size[1], shadow.y, shadow.opacity);
    }
    return furniture.monitor;
  });
  const computerDefinitions = stationWorkstations.map((workstation) => workstationObject("computer", workstation));
  const screenDefinitions = computerDefinitions.map((computer) => computer.screen ?? null);
  const workingScreenFrames = screenDefinitions.map((screen, index) => {
    if (!screen) return null;
    const activity = stationWorkstations[index].activityPalette?.activity;
    return track(monitorWorkingScreenArt(stationPlacements[index].slot,
      [activity?.terminal ?? 0x527c78, activity?.editing ?? 0x706286]));
  });
  const monitorScreens = stationPositions.map(({ x, z }, index) => {
    const screenDefinition = screenDefinitions[index];
    const computerDefinition = computerDefinitions[index];
    if (!screenDefinition) return null;
    const screenMaterial = new THREE.MeshStandardMaterial({
      transparent: true, opacity: 1, alphaTest: 0.02, side: THREE.DoubleSide,
      depthWrite: false, roughness: 0.9, color: 0x101518, emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(...screenDefinition.size), screenMaterial,
    );
    screen.position.set(computerDefinition.offset[0] + screenDefinition.offset[0],
      computerDefinition.offset[1] + screenDefinition.offset[1],
      computerDefinition.offset[2] + screenDefinition.offset[2] + monitorDepth);
    screen.visible = true;
    deskEquipment[index].add(screen);
    return screen;
  });
  if (isLive) {
    stationPositions.forEach(({ x, z }, index) => {
      const workstation = stationWorkstations[index];
      deskPropsFor(stationPlacements[index].slot, workstation).forEach((kind, slot) => {
        const decoration = workstation.decorationSlots[slot];
        const steam = workstation.decorationEffects[kind]?.steam;
        if (!decoration) throw new Error(`Workstation ${workstation.id} has no decoration slot ${slot}.`);
        if (steam) addSteam(deskEquipment[index],
          decoration.offset[0] + steam.offset[0],
          decoration.offset[1] + steam.offset[1],
          decoration.offset[2] + steam.offset[2],
          steam.size[0], steam.size[1]);
      });
    });
  }
  computerDefinitions.forEach((computerDefinition, stationIndex) => {
  const replacementSprite = computerDefinition.replacementSprite;
  if (replacementSprite && !livingCompany) void loadCatalogSprite(replacementSprite.assetId.replace(/^catalog:/, "")).then(({ asset, texture }) => {
    if (worldDisposed) {
      texture.dispose();
      return;
    }
    track(texture);
    const index = stationIndex;
    {
      const fallback = monitors[index];
      const anchor: readonly [number, number, number] = [
        computerDefinition.offset[0] + replacementSprite.anchorOffset[0],
        computerDefinition.offset[1] + replacementSprite.anchorOffset[1],
        computerDefinition.offset[2] + replacementSprite.anchorOffset[2] + monitorDepth,
      ];
      const monitor = HD2DProp(deskEquipment[index], asset, texture, anchor, replacementSprite.height,
        { lighting: "scene", castShadow: true, receiveShadow: true });
      fallback.parent?.remove(fallback);
      fallback.geometry.dispose();
      const fallbackMaterial = fallback.material;
      if (Array.isArray(fallbackMaterial)) fallbackMaterial.forEach((item) => item.dispose());
      else fallbackMaterial.dispose();
      monitors[index] = monitor;
      deskTargets.set(monitor, { index: stationPlacements[index].slot,
        placementId: stationPlacements[index].id, deskId: stationPlacements[index].id,
        workstationId: stationPlacements[index].workstationId,
        ...workstationInteraction("computer", stationWorkstations[index]) });
    }
  }).catch((error: unknown) => console.warn(`Could not load workstation sprite ${replacementSprite.assetId}:`, error));
  });
  const haloMap = lampHaloMap;
  const workstationActivityPalettes = stationWorkstations.map((workstation) => workstation.activityPalette as WorkstationActivityPalette);
  const workstationPresentations = stationWorkstations.map((workstation) => workstation.presentation!);
  const monitorHalos = haloMap ? stationPositions.map(({ x, z }, index) => {
    const presentation = workstationPresentations[index].activityHalo;
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(...presentation.size),
      new THREE.MeshBasicMaterial({
        map: haloMap, color: workstationActivityPalettes[index].activity.idle,
        transparent: true, opacity: 0.38, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      }),
    );
    halo.position.set(x + presentation.offset[0], presentation.offset[1], z + presentation.offset[2] + monitorDepth);
    deskEquipment[index].add(halo);
    return halo;
  }) : [];
  const screenGlows = stationPositions.map((_position, index) => {
    const presentation = workstationPresentations[index].screenGlow;
    const glow = new THREE.PointLight(workstationActivityPalettes[index].activity.idle, 0,
      presentation.distance, presentation.decay);
    glow.position.set(...presentation.offset);
    glow.position.z += monitorDepth;
    deskEquipment[index].add(glow);
    return glow;
  });
  const stationLights = stationPositions.map((_position, index) => {
    const presentation = workstationPresentations[index].statusLight;
    const mesh = cutout(deskEquipment[index], track(statusLightArt()), ...presentation.offset,
      presentation.size[0], presentation.size[1]);
    return mesh;
  });
  const workflowKits = (isLive ? [] : stationPositions).map(({ x, z }, index) => {
    const kit = cutout(stations[index], track(workflowKitArt()), -0.58, 0.79, -0.49, 0.36, 0.34);
    const kitMaterial = kit.material as THREE.MeshStandardMaterial;
    kitMaterial.emissive.setHex(0xffffff);
    kitMaterial.emissiveMap = kitMaterial.map;
    return kit;
  });
  const noticeFrames: Record<RequestStatus, THREE.CanvasTexture[]> = {
    queued: [track(stationNoticeArt("queued"))],
    assigned: [track(stationNoticeArt("assigned"))],
    working: Array.from({ length: 17 }, (_, step) => track(stationNoticeArt("working", step))),
    complete: [track(stationNoticeArt("complete"))],
    failed: [track(stationNoticeArt("failed"))],
  };
  const liveNoticeFrames: Record<LiveNoticeActivity, THREE.Texture> | null = isLive ? {
    idle: track(liveNoticeArt("idle")),
    thinking: track(liveNoticeArt("thinking")),
    terminal: track(liveNoticeArt("terminal")),
    checks: track(liveNoticeArt("checks")),
    research: track(liveNoticeArt("research")),
    editing: track(liveNoticeArt("editing")),
    delegating: track(liveNoticeArt("delegating")),
    working: track(liveNoticeArt("working")),
    complete: track(liveNoticeArt("complete")),
    review: track(liveNoticeArt("review")),
    blocked: track(liveNoticeArt("blocked")),
  } : null;
  // Give the workstation light the same meaning as its activity placard. This
  // keeps the scene legible from the room view without adding new sprite art.
  const notices = stationPositions.map((_position, index) => {
    const presentation = workstationPresentations[index].notice;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...(isLive ? presentation.liveSize ?? presentation.size : presentation.size)),
      new THREE.MeshBasicMaterial({
        map: liveNoticeFrames?.thinking ?? noticeFrames.queued[0], transparent: true, alphaTest: 0.25,
        depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...presentation.offset);
    stations[index].add(mesh);
    return mesh;
  });
  const leaves = track(createPixelAsset("plant-floor"));
  const plantNormalMap = createSpriteNormalMap(leaves);
  if (plantNormalMap) track(plantNormalMap);
  const plantArtwork = new Map<string, { texture: THREE.CanvasTexture; normalMap: THREE.Texture | null }>([
    ["plant-floor:0", { texture: leaves, normalMap: plantNormalMap }],
  ]);
  const fallbackPlantArt = plantArtwork.get("plant-floor:0")!;
  const approvedPlantLoads = new Map<string, Promise<{
    asset: Awaited<ReturnType<typeof loadApprovedSpriteTexture>>["asset"];
    texture: THREE.Texture;
    normalMap: THREE.Texture | null;
  }>>();
  const loadApprovedPlant = (assetId: string) => {
    const catalogId = assetId.slice("catalog:".length);
    let load = approvedPlantLoads.get(catalogId);
    if (!load) {
      load = loadCatalogSprite(catalogId).then(({ asset, texture }) => {
        if (worldDisposed) {
          texture.dispose();
          throw new Error("World was disposed before its plant art loaded.");
        }
        track(texture);
        const normalMap = createSpriteNormalMap(texture);
        if (normalMap) track(normalMap);
        return { asset, texture, normalMap };
      });
      approvedPlantLoads.set(catalogId, load);
    }
    return load;
  };
  const plantArtFor = (assetId: string, variant: number) => {
    if (assetId.startsWith("catalog:")) {
      const catalogAsset = approvedSpriteAssetById(assetId.slice("catalog:".length));
      if (!catalogAsset || catalogAsset.category !== "plants" || catalogAsset.sceneEligible !== true) {
        throw new RangeError(`No approved plant sprite is registered for pixel asset ${assetId}.`);
      }
    } else {
      const definition = getPixelAssetDefinition(assetId as PixelAssetId);
      if (definition.group !== "Plants" || definition.sceneBehavior !== "floor-plant") {
        throw new RangeError(`No floor-plant scene treatment is registered for pixel asset ${assetId}.`);
      }
    }
    const key = `${assetId}:${variant}`;
    let art = plantArtwork.get(key);
    if (!art) {
      // Catalog sprites load asynchronously. Use the approved procedural
      // fallback until their registered image is ready; passing `catalog:*`
      // through createPixelAsset would incorrectly treat it as a built-in ID.
      if (assetId.startsWith("catalog:")) {
        plantArtwork.set(key, fallbackPlantArt);
        return fallbackPlantArt;
      }
      const texture = track(createPixelAsset(assetId as PixelAssetId, variant));
      const normalMap = createSpriteNormalMap(texture);
      if (normalMap) track(normalMap);
      art = { texture, normalMap };
      plantArtwork.set(key, art);
    }
    return art;
  };
  const applyApprovedPlantArt = (assetId: string, plant: THREE.Mesh, baseX: number,
    plantHeight: number, flipX: boolean) => {
    if (!assetId.startsWith("catalog:")) return;
    void loadApprovedPlant(assetId).then(({ asset, texture, normalMap }) => {
      const previousMaterial = plant.material;
      plant.material = makePlantMaterial(texture, normalMap);
      if (Array.isArray(previousMaterial)) previousMaterial.forEach(material => material.dispose());
      else previousMaterial.dispose();
      const anchor = asset.anchorPixels ?? [asset.width / 2, asset.height];
      const plantWidth = plantHeight * (asset.width / asset.height);
      plant.position.x = baseX + (0.5 - anchor[0] / asset.width) * plantWidth;
      plant.position.y = (anchor[1] / asset.height - 0.5) * plantHeight;
      const previousGeometry = plant.geometry;
      plant.geometry = new THREE.PlaneGeometry(plantWidth, plantHeight);
      previousGeometry.dispose();
      plant.scale.x = flipX ? -1 : 1;
    }).catch((error: unknown) => {
      if (!worldDisposed) console.warn(`Could not load environment plant ${assetId}:`, error);
    });
  };
  const environmentPlantMeshes: Array<{ mesh: THREE.Mesh; assetId: string; height: number }> = [];
  const plantLighting = {
    daylight: { value: 0.8 },
    night: { value: 0 },
    warmth: { value: 0.8 },
    sunSide: { value: 0 },
  };
  const makePlantMaterial = (texture: THREE.Texture, normalMap: THREE.Texture | null) => {
    const plantMaterial = createNormalizedSpriteMaterial(texture, { normalMap }) as THREE.MeshStandardMaterial;
    plantMaterial.roughness = 0.94;
    plantMaterial.normalScale.set(0.28, 0.28);
    plantMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uPlantDaylight: plantLighting.daylight,
        uPlantNight: plantLighting.night,
        uPlantWarmth: plantLighting.warmth,
        uPlantSunSide: plantLighting.sunSide,
      });
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>
        uniform float uPlantDaylight;
        uniform float uPlantNight;
        uniform float uPlantWarmth;
        uniform float uPlantSunSide;`,
      ).replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float plantAlpha = texture2D(map, vMapUv).a;
        float plantDayTint = clamp(uPlantDaylight, 0.0, 1.0);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.89, 0.95), clamp(uPlantNight, 0.0, 1.0));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.025, 1.02, 0.99), plantDayTint);
        float plantFacing = clamp(0.72 + (vMapUv.x - 0.5) * uPlantSunSide * 0.72, 0.42, 1.0);
        float plantGreen = smoothstep(0.015, 0.16, diffuseColor.g - diffuseColor.r * 0.56);
        float plantSunLayer = plantAlpha * plantGreen * plantFacing * plantDayTint * 0.075;`,
      ).replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.78 + uPlantWarmth * 0.08, 0.52) * plantSunLayer;`,
      );
    };
    plantMaterial.customProgramCacheKey = () => "happymachines-normalized-plant-sun-layer-v2";
    return plantMaterial;
  };
  const plants = (isLive ? environment.plants : gameScene.plants).map(({ id, assetId, variant, position, size, flipX }) => ({
    id, assetId, variant, x: position.x, z: position.z, size, flipX,
  }));
  const plantBaseZ = (z: number, height: number) =>
    z + Math.sin(-PLANT_SPRITE_PITCH) * height * 0.5;
  plants.forEach(({ assetId, variant, x, z, size, flipX }) => {
    const art = plantArtFor(assetId, variant);
    // Match the proposed sprite's transparent padding to its pot-ground anchor.
    const plantHeight = 1.44 * size;
    const plantWidth = GAME_SCENE_PLANT_WIDTH_PER_SIZE * size;
    const plantAnchorY = (114 / 117 - 0.5) * plantHeight;
    const plant = cutout(scene, art.texture, x, plantAnchorY, z, plantWidth, plantHeight, true);
    plant.rotation.x = PLANT_SPRITE_PITCH;
    plant.material.dispose();
    plant.material = makePlantMaterial(art.texture, art.normalMap);
    if (flipX) plant.scale.x = -1;
    environmentPlantMeshes.push({ mesh: plant, assetId, height: plantHeight });
    applyApprovedPlantArt(assetId, plant, x, plantHeight, flipX);
    // Pitching the cutout shifts its bottom edge slightly toward the camera;
    // center the grounding shadow under that visible pot edge, not the plane origin.
    const [contactWidth, contactDepth] = plantGroundingFootprintSize(size);
    contact(scene, x, plantBaseZ(z, plantHeight), contactWidth, contactDepth, floorRecipe.contactY, 0.46);
  });
  const spritePlacements = [...(isLive ? [] : gameScene.spritePlacements), ...environment.spritePlacements];
  const registerSpriteMotion = (sprite: THREE.Mesh, placement: (typeof spritePlacements)[number]) => {
    if (placement.idleMotion) ambientSpriteMotions.push({ sprite, baseY: sprite.position.y,
      baseRotation: sprite.rotation.z, motion: placement.idleMotion });
  };
  for (const placement of spritePlacements) {
    if (placement.source === "catalog") {
      void loadCatalogSprite(placement.assetId).then(({ asset, texture }) => {
        if (worldDisposed) {
          texture.dispose();
          return;
        }
        track(texture);
        const anchor = asset.anchorPixels ?? [asset.width / 2, asset.height];
        const x = placement.position[0] + (0.5 - anchor[0] / asset.width) * placement.size[0];
        const y = placement.position[1] + (anchor[1] / asset.height - 0.5) * placement.size[1];
        const sprite = cutout(scene, texture, x, y, placement.position[2],
          placement.size[0], placement.size[1], placement.castsShadow ?? false);
        registerSpriteMotion(sprite, placement);
        if (placement.flipX) sprite.scale.x = -1;
        if (placement.contact) contact(scene, placement.position[0], placement.position[2],
          placement.contact.size[0], placement.contact.size[1], placement.contact.y, placement.contact.opacity);
      }).catch((error: unknown) => console.warn(`Could not load environment sprite ${placement.assetId}:`, error));
    } else {
      const texture = track(createPixelAsset(placement.assetId as PixelAssetId, placement.variant ?? 0));
      const sprite = cutout(scene, texture, placement.position[0], placement.position[1], placement.position[2],
        placement.size[0], placement.size[1], placement.castsShadow ?? false);
      registerSpriteMotion(sprite, placement);
      if (placement.flipX) sprite.scale.x = -1;
      if (placement.contact) contact(scene, placement.position[0], placement.position[2],
        placement.contact.size[0], placement.contact.size[1], placement.contact.y, placement.contact.opacity);
    }
  }
  const geometryPlacements: readonly EnvironmentGeometryPlacement[] = isLive
    ? environment.geometryPlacements
    : gameScene.geometryPlacements;
  for (const placement of geometryPlacements) {
    const fixture = new THREE.Group();
    fixture.position.set(...placement.position);
    fixture.rotation.y = (placement.rotationDegrees ?? 0) * Math.PI / 180;
    for (const piece of placement.pieces) {
      block(fixture,
        piece.offset[0], piece.offset[1], piece.offset[2],
        piece.size[0], piece.size[1], piece.size[2], piece.color, piece.emissive ?? 0, piece.intensity ?? 0);
    }
    scene.add(fixture);
  }
  const upgrades = new Map<string, THREE.Object3D>();
  if (isLive) {
    const gardenDefinition = environment.upgrades?.garden;
    if (gardenDefinition) {
      const garden = new THREE.Group();
      for (const { assetId, variant, position, height, flipX } of gardenDefinition.plants) {
        const art = plantArtFor(assetId, variant);
        const plantHeight = height;
        const plantWidth = plantHeight * (109 / 117);
        const plantAnchorY = (114 / 117 - 0.5) * plantHeight;
        const plant = cutout(garden, art.texture, position.x, plantAnchorY, position.z, plantWidth, plantHeight, true);
        plant.rotation.x = PLANT_SPRITE_PITCH;
        plant.material.dispose();
        plant.material = makePlantMaterial(art.texture, art.normalMap);
        if (flipX) plant.scale.x = -1;
        applyApprovedPlantArt(assetId, plant, position.x, plantHeight, flipX);
        environmentPlantMeshes.push({ mesh: plant, assetId, height: plantHeight });
        contact(garden, position.x, plantBaseZ(position.z, plantHeight), 0.64, 0.44, floorRecipe.contactY, 0.46);
      }
      scene.add(garden);
      upgrades.set("garden", garden);
    }
    const rugDefinition = environment.upgrades?.rug;
    if (rugDefinition) {
      const loungeRug = new THREE.Mesh(new THREE.CylinderGeometry(rugDefinition.radius, rugDefinition.radius, 0.02, 24),
        material(rugDefinition.color));
      loungeRug.position.set(rugDefinition.position.x, rugDefinition.y, rugDefinition.position.z);
      scene.add(loungeRug);
      upgrades.set("rug", loungeRug);
    }
    const lampFixtures = environment.upgrades?.lamp?.fixtures;
    if (lampFixtures) {
      const lanterns = new THREE.Group();
      for (const fixture of lampFixtures) {
        block(lanterns, fixture.position.x, fixture.centerY, fixture.position.z, ...fixture.size,
          fixture.color, fixture.emissive, fixture.intensity);
      }
      scene.add(lanterns);
      upgrades.set("lamp", lanterns);
    }
    for (const object of upgrades.values()) object.visible = false;
  }
  const catalogPlantAssets = new Set(environmentPlantMeshes
    .map(({ assetId }) => assetId)
    .filter(assetId => assetId.startsWith("catalog:")));
  for (const assetId of catalogPlantAssets) {
    const spriteId = assetId.slice("catalog:".length);
    void loadCatalogSprite(spriteId).then(({ texture }) => {
      if (worldDisposed) {
        texture.dispose();
        return;
      }
      track(texture);
      const normalMap = createSpriteNormalMap(texture);
      if (normalMap) track(normalMap);
      const asset = approvedSpriteAssetById(spriteId);
      if (!asset) throw new RangeError(`No approved sprite metadata is registered for plant ${spriteId}.`);
      const anchor = asset.anchorPixels ?? [asset.width / 2, asset.height];
      environmentPlantMeshes.filter(plant => plant.assetId === assetId).forEach(({ mesh, height }) => {
        const plantMaterial = mesh.material as THREE.MeshStandardMaterial;
        const width = height * (asset.width / asset.height);
        mesh.geometry.dispose();
        mesh.geometry = new THREE.PlaneGeometry(width, height);
        mesh.position.x += (0.5 - anchor[0] / asset.width) * width;
        mesh.position.y = (anchor[1] / asset.height - 0.5) * height;
        plantMaterial.map = texture;
        plantMaterial.normalMap = normalMap;
        plantMaterial.emissiveMap = null;
        if (mesh.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
          mesh.customDepthMaterial.map = texture;
          mesh.customDepthMaterial.needsUpdate = true;
        }
        plantMaterial.needsUpdate = true;
      });
    }).catch((error: unknown) => console.warn(`Could not load environment plant sprite ${spriteId}:`, error));
  }
  const specks: THREE.Mesh[] = [];
  const coreSpecks = coreDefinition?.form.specks;
  for (let i = 0; !isLive && coreSpecks && i < coreSpecks.count; i++) {
    const speck = block(scene,
      coreDisplay.x + (coreSpecks.start[0] + (i % 3) * coreSpecks.spacing) * coreScale,
      (coreSpecks.start[1] + (i % 2) * coreSpecks.alternateHeight) * coreScale,
      coreDisplay.z + (coreSpecks.start[2] + Math.floor(i / 3) * coreSpecks.rowDepth) * coreScale,
      coreSpecks.size * coreScale, coreSpecks.size * coreScale, coreSpecks.size * coreScale,
      coreSpecks.color, coreSpecks.color, 0.8);
    specks.push(speck);
  }
  const beamTextureCanvas = document.createElement("canvas");
  beamTextureCanvas.width = 128;
  beamTextureCanvas.height = 128;
  const context = beamTextureCanvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is required for sunlight pools.");
  const image = context.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const across = Math.max(0, 1 - Math.abs((x + 0.5) / 64 - 1));
      const along = (y + 0.5) / 128;
      const fade = Math.min(1, along * 9, (1 - along) * 5);
      const index = (y * 128 + x) * 4;
      image.data[index] = image.data[index + 1] = image.data[index + 2] = 255;
      image.data[index + 3] = Math.round(220 * across ** 1.4 * fade);
    }
  }
  context.putImageData(image, 0, 0);
  const beamTexture = new THREE.CanvasTexture(beamTextureCanvas);
  beamTexture.minFilter = THREE.LinearFilter;
  const poolCanvas = document.createElement("canvas");
  poolCanvas.width = poolCanvas.height = 64;
  const poolContext = poolCanvas.getContext("2d");
  if (!poolContext) throw new Error("Canvas 2D is required for sunlight pools.");
  const poolGradient = poolContext.createRadialGradient(32, 32, 3, 32, 32, 32);
  poolGradient.addColorStop(0, "#ffffffcc");
  poolGradient.addColorStop(0.65, "#ffffff80");
  poolGradient.addColorStop(1, "#ffffff00");
  poolContext.fillStyle = poolGradient;
  poolContext.fillRect(0, 0, 64, 64);
  const poolTexture = new THREE.CanvasTexture(poolCanvas);
  poolTexture.minFilter = THREE.LinearFilter;
  const beams = windowXs.map((x) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([
      0, 1, 1, 1, 0, 0, 1, 0,
    ]), 2));
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    const material = new THREE.MeshBasicMaterial({
      map: beamTexture, color: 0xffc990, transparent: true, opacity: 0, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const shaft = new THREE.Mesh(geometry, material);
    shaft.renderOrder = 2;
    scene.add(shaft);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(...wallWindow.sunlight.poolSize),
      new THREE.MeshBasicMaterial({
        map: poolTexture, transparent: true, opacity: 0, depthWrite: false,
        color: 0xffd6ad, blending: THREE.AdditiveBlending,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.renderOrder = 2;
    scene.add(pool);
    return { x, shaft, pool };
  });

  let zoom = 1;
  let panX = 0;
  let panZ = 0;
  let dragging = false;
  let previousX = 0;
  let previousY = 0;
  let pointerTravel = 0;
  let selectedAgent: number | null = null;
  let focusIndex: number | null = null;
  let zoneFocus: Point | null = null;
  let zoneBounds: EnvironmentFloorBounds | null = null;
  let cachedZoneFitZoom: number | null = null;
  let focusCameraPanned = false;
  let focusBlend = 0;
  let focusedZoom = cameraInteraction.zoom.focused;
  type CameraView = { panX: number; panZ: number; zoom: number; spatialFocusBlend: number };
  let viewBeforeFocus: CameraView | null = null;
  let returningView: CameraView | null = null;
  let spatialFocusBlend = 0;
  let spatialFocusOverride: number | null = null;
  const interruptViewReturn = () => {
    // A spatial camera's FOV is part of the view, independently of zoom and pan.
    if (returningView && spatialLayout) spatialFocusOverride = spatialFocusBlend;
    returningView = null;
  };
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pickableFigures: THREE.Object3D[] = [];
  const figureIndices = new WeakMap<THREE.Object3D, number>();
  const deskTargets = new WeakMap<THREE.Object3D, {
    index: number; placementId: string; deskId: string; workstationId: string;
    kind: WorkstationTargetKind; affordance: WorkstationAffordance;
  }>();
  const inspectTargets = new WeakMap<THREE.Object3D, {
    placementId: string; interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>;
  }>();
  const chairInteraction = workstationInteraction("chair", environment.workstation);
  const computerInteraction = workstationInteraction("computer", environment.workstation);
  const interactionTargets: THREE.Object3D[] = stationPositions.map(({ x, z }, index) => {
    const equipment = deskEquipment[index];
    const stationChairInteraction = workstationInteraction("chair", stationWorkstations[index]);
    const stationComputerInteraction = workstationInteraction("computer", stationWorkstations[index]);
    const addTarget = (interaction: ReturnType<typeof workstationInteraction>) => {
      const { offset, size } = interaction.hitArea;
      const target = new THREE.Mesh(
        new THREE.PlaneGeometry(size[0], size[1]),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
      );
      target.position.set(offset[0], offset[1], offset[2]);
      target.rotation.y = -workstationRotationRadians(stationPlacements[index]);
      target.name = `${stationPlacements[index].id}-${interaction.kind}-interaction`;
      equipment.add(target);
      deskTargets.set(target, {
        index: stationPlacements[index].slot, placementId: stationPlacements[index].id,
        deskId: stationPlacements[index].id, workstationId: stationPlacements[index].workstationId,
        kind: interaction.kind, affordance: interaction.affordance,
      });
      return target;
    };
    return [addTarget(stationChairInteraction), addTarget(stationComputerInteraction)];
  }).flat();
  const addInspectTarget = (position: readonly [number, number, number], placementId: string,
    inspect: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>, rotationDegrees: 0 | 90 | 180 | 270 = 0) => {
    const [offsetX, offsetY, offsetZ] = inspect.hitArea.offset;
    const [width, height] = inspect.hitArea.size;
    const [rotatedOffsetX, , rotatedOffsetZ] = rotateGeometryOffset([offsetX, 0, offsetZ], rotationDegrees);
    const target = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    target.rotation.y = rotationDegrees * Math.PI / 180;
    target.position.set(position[0] + rotatedOffsetX, position[1] + offsetY, position[2] + rotatedOffsetZ);
    target.translateZ(0.02);
    target.name = `${placementId}-inspect-interaction`;
    scene.add(target);
    inspectTargets.set(target, { placementId, interaction: inspect });
    interactionTargets.push(target);
  };
  for (const poster of wallProfile.posters) {
    if (poster.interaction?.affordance === "inspect") addInspectTarget(poster.position, poster.id, poster.interaction);
  }
  for (const placement of geometryPlacements) {
    if (placement.interaction) addInspectTarget(placement.position, placement.id, placement.interaction,
      placement.rotationDegrees ?? 0);
  }
  for (const placement of spritePlacements) {
    const interaction = placement.interaction;
    if (!interaction) continue;
    const [offsetX, offsetY, offsetZ] = interaction.hitArea.offset;
    const [width, height] = interaction.hitArea.size;
    if (interaction.affordance === "inspect") {
      addInspectTarget(placement.position, placement.id, interaction);
      continue;
    }
    const target = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    target.position.set(placement.position[0] + offsetX, placement.position[1] + offsetY, placement.position[2] + offsetZ);
    target.name = `${placement.id}-${interaction.affordance}-interaction`;
    scene.add(target);
    interactionTargets.push(target);
    const deskPlacement = stationPlacements.find((desk) => desk.id === interaction.deskId);
    if (!deskPlacement) throw new Error(`Sprite interaction ${placement.id} references unknown desk ${interaction.deskId}.`);
    deskTargets.set(target, {
      index: deskPlacement.slot,
      placementId: placement.id,
      deskId: interaction.deskId,
      workstationId: deskPlacement.workstationId,
      kind: WORKSTATION_ACTIONS[interaction.affordance].target,
      affordance: interaction.affordance,
    });
  }
  // Rotate the workstation layout as a unit, but keep its flat pixel-art
  // planes facing the camera so cardinal turns never make them edge-on.
  stationPlacements.forEach((placement, index) => {
    const counterRotation = -workstationRotationRadians(placement);
    if (!counterRotation) return;
    stations[index].traverse((object) => {
      if (object instanceof THREE.Mesh && object.geometry instanceof THREE.PlaneGeometry) {
        object.rotation.y = counterRotation;
      }
    });
  });
  const spriteAlphaMasks = new WeakMap<HTMLCanvasElement, Uint8Array>();
  const noticeSlots = new Map(notices.map((notice, index) => [notice as THREE.Object3D, stationPlacements[index].slot]));
  let pickableSlotsKey = "";
  const pickTarget = (event: PointerEvent): { kind: "agent"; index: number; affordance?: never; placementId?: never } |
    { kind: "notice"; index: number } |
    ({ kind: WorkstationTargetKind; index: number; placementId: string; deskId: string; workstationId: string;
      affordance: WorkstationAffordance }) |
    { kind: "inspect"; placementId: string; interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }> } | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1);
    raycaster.setFromCamera(pointer, activeCamera);
    const activeSlots = isLive
      ? [...new Set([...simulation.activeAgentSlots, ...commuteProgress.keys()])]
      : Array.from({ length: gameProgress?.capacity ?? 0 }, (_value, index) => index);
    const activeSlotsKey = activeSlots.join(",");
    if (pickableSlotsKey !== activeSlotsKey || pickableFigures.length !== activeSlots.length) {
      pickableSlotsKey = activeSlotsKey;
      pickableFigures.length = 0;
      for (const index of activeSlots) {
        if (index >= agentMeshes.length) continue;
        const figure = agentMeshes[index].figure;
        pickableFigures.push(figure);
        figureIndices.set(figure, index);
      }
    }
    const targets = [...pickableFigures, ...interactionTargets];
    if (interaction?.onWorkstationNoticeSelect) {
      for (const notice of notices) if (notice.visible) targets.push(notice);
    }
    for (const hit of raycaster.intersectObjects(targets)) {
      const inspectTarget = inspectTargets.get(hit.object);
      if (inspectTarget) return { kind: "inspect", ...inspectTarget };
      const deskTarget = deskTargets.get(hit.object);
      const noticeSlot = noticeSlots.get(hit.object);
      const index = deskTarget?.index ?? noticeSlot ?? figureIndices.get(hit.object) ?? -1;
      if (index < 0) continue;
      if (deskTarget) return { ...deskTarget };
      const map = (hit.object as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>).material.map;
      if (!hit.uv || !map || !(map.image instanceof HTMLCanvasElement)) continue;
      const image = map.image;
      const x = Math.min(image.width - 1, Math.floor(hit.uv.x * image.width));
      const y = Math.min(image.height - 1, Math.floor((1 - hit.uv.y) * image.height));
      let alpha = spriteAlphaMasks.get(image);
      if (!alpha) {
        const pixels = image.getContext("2d")?.getImageData(0, 0, image.width, image.height).data;
        if (!pixels) continue;
        alpha = new Uint8Array(image.width * image.height);
        for (let pixel = 0; pixel < alpha.length; pixel += 1) alpha[pixel] = pixels[pixel * 4 + 3];
        spriteAlphaMasks.set(image, alpha);
      }
      if (alpha[y * image.width + x] > 48) return { kind: noticeSlot === undefined ? "agent" : "notice", index };
    }
    return null;
  };
  const onDown = (event: PointerEvent) => {
    dragging = true;
    pointerTravel = 0;
    previousX = event.clientX;
    previousY = event.clientY;
    renderer.domElement.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (interaction && !dragging) {
      const target = pickTarget(event);
      renderer.domElement.style.cursor = target ? "pointer" : "grab";
      interaction.onAgentHover(target?.kind === "agent" || target?.kind === "notice" ? target.index : null, event.clientX, event.clientY);
      interaction.onSpriteHover?.(target?.kind === "inspect" ? target.interaction : null,
        event.clientX, event.clientY, target?.kind === "inspect" ? target.placementId : null);
      const deskTarget = target && "deskId" in target ? target : null;
      interaction.onDeskHover?.(deskTarget?.index ?? null,
        deskTarget?.kind === "chair" ? deskTarget.kind : "computer",
        deskTarget?.affordance ?? computerInteraction.affordance,
        event.clientX, event.clientY,
        deskTarget?.placementId ?? null, deskTarget?.deskId ?? null, deskTarget?.workstationId ?? null);
    }
    if (!dragging) return;
    const dx = event.clientX - previousX;
    const dy = event.clientY - previousY;
    pointerTravel += Math.hypot(dx, dy);
    if (interaction && pointerTravel <= 5) return;
    interruptViewReturn();
    if (focusIndex !== null || zoneFocus) {
      focusCameraPanned = true;
      if (zoneFocus && spatialLayout) spatialFocusOverride = spatialFocusBlend;
      zoneFocus = null;
    }
    interaction?.onAgentHover(null, event.clientX, event.clientY);
    interaction?.onSpriteHover?.(null, event.clientX, event.clientY, null);
    interaction?.onDeskHover?.(null, "chair", chairInteraction.affordance, event.clientX, event.clientY, null, null, null);
    if (islandCamera) {
      const offset = livingCompanyPan(islandCamera, dx, dy, Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
      panX = THREE.MathUtils.clamp(panX + offset.x, -10 - cameraTarget.x, 10 - cameraTarget.x);
      panZ = THREE.MathUtils.clamp(panZ + offset.z, -8 - cameraTarget.z, 8 - cameraTarget.z);
    } else {
      panX = THREE.MathUtils.clamp(panX - dx * cameraInteraction.pan.sensitivity[0] / zoom,
        -cameraInteraction.pan.bounds[0], cameraInteraction.pan.bounds[0]);
      panZ = THREE.MathUtils.clamp(panZ - dy * cameraInteraction.pan.sensitivity[1] / zoom,
        -cameraInteraction.pan.bounds[1], cameraInteraction.pan.bounds[1]);
    }
    previousX = event.clientX;
    previousY = event.clientY;
  };
  const onUp = (event: PointerEvent) => {
    if (interaction && dragging && pointerTravel <= 5 && event.type === "pointerup") {
      const target = pickTarget(event);
      if (target?.kind === "agent") interaction.onAgentSelect(target.index);
      else if (target?.kind === "notice") interaction.onWorkstationNoticeSelect?.(target.index);
      else if (target?.kind === "inspect") interaction.onSpriteSelect?.(target.interaction,
        event.clientX, event.clientY, target.placementId);
      else if (target) interaction.onDeskSelect?.(target.index, target.kind, target.affordance,
        event.clientX, event.clientY, target.placementId, target.deskId, target.workstationId);
      else {
        if (focusIndex !== null) {
          focusIndex = null;
          selectedAgent = null;
          returningView = isLive ? viewBeforeFocus : null;
          spatialFocusOverride = returningView?.spatialFocusBlend ?? null;
          viewBeforeFocus = null;
          focusCameraPanned = false;
          interaction.onFocusCleared?.(event.clientX, event.clientY);
        }
        interaction.onEmptySelect?.(event.clientX, event.clientY);
      }
    }
    dragging = false;
  };
  const onLeave = () => {
    interaction?.onAgentHover(null, 0, 0);
    interaction?.onSpriteHover?.(null, 0, 0, null);
    interaction?.onDeskHover?.(null, "chair", chairInteraction.affordance, 0, 0, null, null, null);
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    interruptViewReturn();
    const current = focusIndex !== null ? focusedZoom : zoom;
    const next = THREE.MathUtils.clamp(current * (event.deltaY > 0 ? 0.9 : 1.1),
      cameraInteraction.zoom.minimum, cameraInteraction.zoom.maximum);
    if (zoneFocus && spatialLayout) spatialFocusOverride = spatialFocusBlend;
    zoneFocus = null;
    if (focusIndex !== null) focusedZoom = next;
    else zoom = next;
  };
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  if (interaction) canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  let spatialOverviewFov = 0;
  let spatialFocusFov = 0;
  let spatialStandardFov = 0;
  let cameraTilt = 0;
  const fitSpatialCamera = () => {
    if (!spatialLayout) return;
    spatialOverviewFov = spatialOverviewFieldOfView(
      tiltedCameraPosition(environment.camera.position, environment.camera.target, cameraTilt), environment.camera.target,
      { ...room, height: Math.max(0, ...spatialLayout.walls.map(wall => wall.height + 0.09),
        ...(spatialLayout.overheads ?? []).map(item => item.bottom + item.height)) },
      camera.aspect, environment.camera.fieldOfView);
    spatialFocusFov = Math.min(spatialOverviewFov, spatialStandardFov);
    camera.fov = THREE.MathUtils.lerp(spatialOverviewFov, spatialFocusFov, spatialFocusBlend);
    camera.updateProjectionMatrix();
  };
  const resize = () => {
    cachedZoneFitZoom = null;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(livingCompany ? 1 : Math.min(window.devicePixelRatio || 1, width < 700 ? 1.25 : 1.5));
    renderer.setSize(width, height, false);
    if (islandCamera) resizeLivingCompanyCamera(islandCamera, width, height);
    if (island) {
      renderer.getDrawingBufferSize(drawingBufferSize);
      island.resize(drawingBufferSize.x, drawingBufferSize.y);
    }
    islandEffects?.resize(width, height);
    const aspect = width / height;
    const minimumHalfWidth = isLive ?
      THREE.MathUtils.lerp(7.3, room.halfWidth + 2.6, THREE.MathUtils.smoothstep(width, 390, 900)) : 4.7;
    const cameraDistance = cameraBase.distanceTo(new THREE.Vector3(0, 0.4, 0));
    camera.aspect = aspect;
    const standardFov = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.max(Math.tan(THREE.MathUtils.degToRad(28 / 2)), minimumHalfWidth / (cameraDistance * aspect))),
    );
    if (spatialLayout) {
      spatialStandardFov = standardFov;
      fitSpatialCamera();
    } else {
      camera.fov = standardFov;
      camera.updateProjectionMatrix();
    }
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionPreference.matches;
  const updateMotionPreference = (event: MediaQueryListEvent) => { reducedMotion = event.matches; };
  motionPreference.addEventListener("change", updateMotionPreference);
  let lastRenderTime = performance.now() / 1000;
  let lastPreviewOffset = 0;
  let lastRoomKey = "";
  let lastShadowUpdate = -Infinity;
  let lastLightingUpdate = -Infinity;
  let lastDiscreteRefresh = -Infinity;
  if (liveNoticeFrames) {
    void loadCatalogSprite("task-complete-pop").then(({ asset, texture }) => {
      if (worldDisposed || asset.sceneBehavior !== "live-completion-notice") {
        texture.dispose();
        return;
      }
      track(texture);
      liveNoticeFrames.complete = texture;
      // Re-project once the approved pixel art is ready so an active cue updates promptly.
      lastDiscreteRefresh = -Infinity;
    }).catch((error: unknown) => console.warn("Could not load task completion cue:", error));
  }
  let lastDarkTheme: boolean | null = null;
  let lastVisibleDesks = -1;
  let light = sampleDaylight(0, environment.daylight, environment.daylightMotion);
  let night = THREE.MathUtils.clamp(1 - light.sun / lightingResponse.nightSunReference, 0, 1);
  let moonStrength = light.moon / lightingResponse.moonStrengthReference;
  let daylightShadow = Math.min(1, light.sun / lightingResponse.shadowSunReference);
  let appliedCameraZoom = Number.NaN;
  let appliedCameraX = Number.NaN;
  let appliedCameraZ = Number.NaN;
  let appliedCameraTilt = Number.NaN;
  const projected = new THREE.Vector3();
  const projectPoint = (x: number, y: number, z: number) => {
    projected.set(x, y, z).project(activeCamera);
    if (projected.z < -1 || projected.z > 1) return null;
    return { x: (projected.x + 1) * host.clientWidth / 2, y: (1 - projected.y) * host.clientHeight / 2 };
  };
  const zoneFitZoom = () => {
    if (islandCamera) return focusedZoom;
    if (!spatialLayout || !zoneFocus || !zoneBounds) return focusedZoom;
    if (cachedZoneFitZoom !== null) return cachedZoneFitZoom;
    const position = tiltedCameraPosition(environment.camera.position, environment.camera.target, cameraTilt);
    const fitCamera = new THREE.PerspectiveCamera(spatialFocusFov, camera.aspect, camera.near, camera.far);
    fitCamera.position.set(position[0] + zoneFocus.x, position[1], position[2] + zoneFocus.z);
    fitCamera.lookAt(cameraTarget.x + zoneFocus.x, cameraTarget.y, cameraTarget.z + zoneFocus.z);
    fitCamera.updateMatrixWorld();
    const overlaps = (other: EnvironmentFloorBounds) => other.minX <= zoneBounds!.maxX && other.maxX >= zoneBounds!.minX &&
      other.minZ <= zoneBounds!.maxZ && other.maxZ >= zoneBounds!.minZ;
    const height = Math.max(0, ...spatialLayout.walls.filter(wall => overlaps(wall.bounds)).map(wall => wall.height),
      ...(spatialLayout.overheads ?? []).filter(item => overlaps(item.bounds)).map(item => item.bottom + item.height));
    let extent = 0;
    for (const x of [zoneBounds.minX, zoneBounds.maxX]) for (const z of [zoneBounds.minZ, zoneBounds.maxZ]) {
      for (const y of [0, height]) {
        const point = new THREE.Vector3(x, y, z).applyMatrix4(fitCamera.matrixWorldInverse);
        if (point.z >= -fitCamera.near) return cachedZoneFitZoom = cameraInteraction.zoom.minimum;
        extent = Math.max(extent, Math.abs(point.y / point.z), Math.abs(point.x / point.z) / camera.aspect);
      }
    }
    return cachedZoneFitZoom = THREE.MathUtils.clamp(.92 * Math.tan(THREE.MathUtils.degToRad(spatialFocusFov / 2)) / extent,
      cameraInteraction.zoom.minimum, focusedZoom);
  };
  island = livingCompany ? (() => {
    const actorRoots = new Set<THREE.Object3D>(agentMeshes.flatMap(model =>
      [model.group, model.shadow, ...(model.halo ? [model.halo] : [])]));
    for (const root of scene.children) {
      if (!actorRoots.has(root)) root.traverse(object => object.layers.set(1));
    }
    for (const notice of notices) {
      scene.add(notice);
      notice.layers.set(0);
      notice.rotation.y = Math.atan2(19, 28);
    }
    const result = createLivingCompanyScene(track, () => worldDisposed);
    scene.add(result.group);
    scene.background = new THREE.Color(0x536e68);
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = true;
    renderer.getDrawingBufferSize(drawingBufferSize);
    result.resize(drawingBufferSize.x, drawingBufferSize.y);
    if (islandCamera && renderer.extensions.has("EXT_color_buffer_float")) {
      islandEffects = createLivingCompanyEffects(renderer, scene, islandCamera, result.glowing);
      islandEffects.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
    } else console.warn("Living Company postprocessing is unavailable; rendering without SSAO and bloom.");
    void result.ready.catch((error: unknown) => { if (!worldDisposed) islandFailure = error; });
    return result;
  })() : null;

  return {
    setAgentPersona,
    setAgentCharacterArt,
    setAgentCharacterDefinition,
    setLivingCompanyIdentity,
    setCameraTilt(amount) {
      if (Number.isFinite(amount)) {
        cameraTilt = THREE.MathUtils.clamp(amount, 0, 1);
        cachedZoneFitZoom = null;
        fitSpatialCamera();
      }
    },
    setUpgrades(ids: readonly string[]) {
      for (const [id, object] of upgrades) object.visible = ids.includes(id);
    },
    capturePositions() {
      previousPositions = simulation.agents.map(({ x, z }) => ({ x, z }));
    },
    focusAgent(index) {
      const next = index !== null && index >= 0 && (isSlotActive(index) || commuteProgress.has(index)) ? index : null;
      if (next !== null && selectedAgent === null) {
        viewBeforeFocus = { panX, panZ, zoom, spatialFocusBlend };
      } else if (next === null && selectedAgent !== null) {
        returningView = isLive ? viewBeforeFocus : null;
        spatialFocusOverride = returningView?.spatialFocusBlend ?? null;
        viewBeforeFocus = null;
      }
      if (next !== null) {
        returningView = null;
        spatialFocusOverride = null;
      }
      if (next !== null && next !== selectedAgent) focusedZoom = cameraInteraction.zoom.focused;
      zoneFocus = null;
      focusCameraPanned = false;
      selectedAgent = next;
      focusIndex = selectedAgent;
    },
    focusZone(point, bounds) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) {
        throw new RangeError("Campus focus requires finite world coordinates.");
      }
      if (bounds && (![bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(Number.isFinite) ||
        bounds.minX >= bounds.maxX || bounds.minZ >= bounds.maxZ)) {
        throw new RangeError("Campus focus bounds must be finite and nonempty.");
      }
      if (!zoneFocus && selectedAgent === null && !viewBeforeFocus) {
        viewBeforeFocus = { panX, panZ, zoom, spatialFocusBlend };
      }
      zoneFocus = {
        x: THREE.MathUtils.clamp(point.x, -cameraInteraction.focus.panBounds[0], cameraInteraction.focus.panBounds[0]),
        z: THREE.MathUtils.clamp(point.z, -cameraInteraction.focus.panBounds[1], cameraInteraction.focus.panBounds[1]),
      };
      zoneBounds = bounds ? { ...bounds } : null;
      cachedZoneFitZoom = null;
      spatialFocusOverride = null;
      focusIndex = null;
      selectedAgent = null;
      returningView = null;
      focusedZoom = cameraInteraction.zoom.focused;
      focusCameraPanned = false;
    },
    fitCampus() {
      zoneFocus = null;
      focusIndex = null;
      selectedAgent = null;
      viewBeforeFocus = null;
      returningView = null;
      spatialFocusOverride = null;
      focusCameraPanned = false;
      panX = 0;
      panZ = 0;
      zoom = THREE.MathUtils.clamp(1, cameraInteraction.zoom.minimum, cameraInteraction.zoom.maximum);
      focusedZoom = cameraInteraction.zoom.focused;
    },
    projectDesk(index) {
      const desk = stationPlacements.find(placement => placement.slot === index)?.position;
      return desk ?
        projectPoint(desk.x, 1.4, desk.z) : null;
    },
    projectAgent(index) {
      const agent = simulation.agents[index];
      const model = agentMeshes[index];
      return agent && model?.group.visible && agent.x < 50 ?
        projectPoint(model.group.position.x, livingCompany ? model.group.position.y + .7 : 1.15, model.group.position.z) : null;
    },
    projectAgentHead(index) {
      const agent = simulation.agents[index];
      const model = agentMeshes[index];
      if (!agent || !model?.group.visible || !model.figure.visible || agent.x >= 50) return null;
      const head = model.figure.localToWorld(spriteFootPosition.set(0, model.figure.geometry.parameters.height / 2, 0));
      return projectPoint(head.x, head.y, head.z);
    },
    projectWorldPoint: projectPoint,
    render(elapsed: number, previewOffset: number, alpha: number, advanced: boolean, darkTheme = false) {
      if (islandFailure) throw new Error("Could not load Living Company scene assets.", { cause: islandFailure });
      const now = performance.now() / 1000;
      const frameDelta = Math.max(0, Math.min(0.05, now - lastRenderTime));
      const commuteMovement = new Map<number, number>();
      lastRenderTime = now;
      if (residentialOffice && simulation.mode === "live") {
        const clock = sampleDaylight(simulation.time, environment.daylight, environment.daylightMotion, previewOffset).time;
        const previousCommutes = commuteProgress;
        commuteProgress = advanceVisualCommutes(previousCommutes, simulation.visualResidents ?? [], clock, frameDelta,
          reducedMotion || simulation.commuteMotion === false);
        const residents = new Map((simulation.visualResidents ?? []).map(resident => [resident.slot, resident]));
        apartment.visible = (isVisualHomeTime(clock) && [...residents.values()].some(resident => resident.eligible)) ||
          [...commuteProgress.values()].some(commute => commute.progress > 0);
        apartmentLights.forEach(localLight => { localLight.intensity = apartment.visible ? 18 : 0; });
        for (const [slot, room] of apartmentRooms) {
          const current = commuteProgress.get(slot);
          const progress = current?.progress ?? 0;
          const { delta, wire, spark } = visualCommuteEffects(previousCommutes.get(slot), current,
            reducedMotion || simulation.commuteMotion === false);
          room.group.visible = residents.has(slot);
          room.wire.visible = residents.has(slot) && wire;
          (room.wire.material as THREE.ShaderMaterial).uniforms.offset.value =
            reducedMotion || simulation.commuteMotion === false ? 0 : elapsed * .3;
          commuteMovement.set(slot, delta);
          room.spark.visible = residents.has(slot) && spark;
          const sparkUniforms = (room.spark.material as THREE.ShaderMaterial).uniforms;
          sparkUniforms.head.value = progress;
          if (delta !== 0) sparkUniforms.direction.value = Math.sign(delta);
          sparkUniforms.time.value = elapsed;
        }
      }
      const animationTime = elapsed;
      island?.animate(animationTime, reducedMotion);
      if (signMascot) signMascot.animate(animationTime, reducedMotion);
      for (const { figure, baseY, baseRotation, motion } of ambientCharacterMotions) {
        const wave = reducedMotion ? 0 : Math.sin(animationTime * motion.speed + (motion.phase ?? 0));
        figure.position.y = baseY + wave * motion.bobAmplitude;
        figure.rotation.z = baseRotation + wave * motion.swayAmplitude;
      }
      for (const { sprite, baseY, baseRotation, motion } of ambientSpriteMotions) {
        const wave = reducedMotion ? 0 : Math.sin(animationTime * motion.speed + (motion.phase ?? 0));
        sprite.position.y = baseY + wave * motion.bobAmplitude;
        sprite.rotation.z = baseRotation + wave * motion.swayAmplitude;
      }
      const roomKey = isLive
        ? `${simulation.activeAgentSlots.join(",")}/${workflowLevel()}`
        : `${gameProgress?.capacity ?? 0}/${!!gameProgress?.context}/${workflowLevel()}`;
      const roomChanged = roomKey !== lastRoomKey;
      const themeChanged = isLive && darkTheme !== lastDarkTheme;
      const previewChanged = previewOffset !== lastPreviewOffset;
      if ((advanced && now - lastShadowUpdate >= 0.12) || previewChanged ||
        roomKey !== lastRoomKey || themeChanged) {
        renderer.shadowMap.needsUpdate = true;
        lastShadowUpdate = now;
      }
      if (themeChanged) {
        const wallTheme = darkTheme ? environment.surfaces.themes.dark : environment.surfaces.themes.light;
        for (const mesh of liveWallMeshes) {
          const wallMaterial = mesh.material as THREE.MeshStandardMaterial;
          wallMaterial.color.setHex(wallTheme.wall);
          wallMaterial.emissive.setHex(wallTheme.wallEmissive);
          wallMaterial.emissiveIntensity = wallTheme.wallEmissiveIntensity;
        }
        lastDarkTheme = darkTheme;
      }
      lastPreviewOffset = previewOffset;
      lastRoomKey = roomKey;
      const lightingRefresh = now - lastLightingUpdate >= 1 / 15 || previewChanged || themeChanged;
      if (lightingRefresh) {
        light = sampleDaylight(simulation.time, environment.daylight, environment.daylightMotion, previewOffset);
        if (island) {
          const bloomStrength = island.setTime(light.time);
          islandEffects?.setBloomStrength(bloomStrength);
        }
        moonStrength = light.moon / lightingResponse.moonStrengthReference;
        night = THREE.MathUtils.clamp(1 - light.sun / lightingResponse.nightSunReference, 0, 1);
        daylightShadow = Math.min(1, light.sun / lightingResponse.shadowSunReference);
        for (const { light: localLight, definition } of authoredLocalLights) {
          localLight.intensity = definition.intensity * (1 + (definition.nightBoost ?? 0) * night);
        }
        for (const windowSky of windowSkyMaterials) {
          windowSky.color.setHex(light.skyColor).lerp(moonAmbient, moonStrength * lightingResponse.moonWindowBlend);
        }
        plantLighting.daylight.value = THREE.MathUtils.clamp(light.sun / lightingResponse.plantDaylightReference, 0, 1);
        plantLighting.night.value = night;
        plantLighting.warmth.value = light.warmth;
        plantLighting.sunSide.value = THREE.MathUtils.clamp(light.sunX / lightingResponse.sunSideReference, -1, 1);
        foliageMaterial.color.setHex(0xffffff).lerp(nightFoliage, moonStrength * lightingResponse.foliageNightBlend);
        applyWorldLighting(light);
        const shadeMaterial = floorShade.material as THREE.ShaderMaterial;
        shadeMaterial.uniforms.uSunSide.value = THREE.MathUtils.clamp(light.sunX / lightingResponse.sunSideReference, -1, 1) * daylightShadow;
        shadeMaterial.uniforms.uNight.value = night;
        contacts.forEach(({ mesh, opacity }) => {
          mesh.material.opacity = opacity * (0.72 + daylightShadow * 0.28);
        });
        if (coreGlow) coreGlow.intensity = 0.9 + night * 1.35 + light.lamp * 0.35;
        if (coffeeGlow) {
          coffeeGlow.intensity = isLive
            ? (coffeeDefinition?.glow.intensity ?? 0) + night * (coffeeDefinition?.glow.nightBoost ?? 0)
            : (gameCoffeeCounter?.glow.intensity ?? 0) + night * (gameCoffeeCounter?.glow.nightBoost ?? 0);
        }
        deskGlow.intensity = (0.3 + light.lamp * 1.3) * workstationFill.intensityScale;
        sconces.forEach(({ bulb, glow, wash }) => {
          (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = light.lamp * (isLive ? 1 : 0.75);
          glow.intensity = light.lamp * (isLive ? 3.0 : 1.65);
          if (wash) (wash.material as THREE.MeshBasicMaterial).opacity = Math.min(0.46, 0.07 + light.lamp * 0.2);
        });
        floorLamps.forEach(({ shade, glow, halo, pool }) => {
          (shade.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + light.lamp * 0.58;
          glow.intensity = 0.45 + light.lamp * 2.25;
          (halo.material as THREE.MeshBasicMaterial).opacity = Math.min(0.58, 0.1 + light.lamp * 0.25);
          (pool.material as THREE.MeshBasicMaterial).opacity = Math.min(0.4, 0.06 + light.lamp * 0.18);
        });
        monitors.forEach((_monitor, index) => {
          const slot = stationPlacements[index].slot;
          const active = simulation.agents[slot]?.state === "working";
          const activity = isLive ? interaction?.noticeActivityForStation?.(slot) ?? "idle" : undefined;
          if (isLive) {
            const recoveryCue = interaction?.recoveryCueForStation?.(slot);
            const workstationActivityPalette = workstationActivityPalettes[index];
            const color = recoveryCue
              ? workstationActivityPalette.recovery[recoveryCue]
              : workstationActivityPalette.activity[activity ?? "idle"];
            const halo = monitorHalos[index];
            if (halo) {
              const haloMaterial = halo.material as THREE.MeshBasicMaterial;
              haloMaterial.color.setHex(color);
              haloMaterial.opacity = 0.2 + night * 0.1 + (active ? 0.04 : 0);
            }
            screenGlows[index].color.setHex(color);
          }
          screenGlows[index].intensity = isSlotActive(slot) && active ? 0.6 + night * 0.65 : 0;
        });
        skyMaterial.uniforms.uDay.value = Math.min(1, light.sun / lightingResponse.shadowSunReference);
        skyMaterial.uniforms.uWarm.value = light.warmth;
        (skyMaterial.uniforms.uSkyTint.value as THREE.Color).setHex(light.skyColor);
        (skyMaterial.uniforms.uSun.value as THREE.Vector3).copy(sunlight.position).normalize();
        for (const { x, shaft, pool } of beams) {
          const windowLight = wallWindow.sunlight;
          const fall = (room.windowY - windowLight.floorY) / (sunlight.position.y - room.windowY);
          const endX = x + (x - sunlight.position.x) * fall;
          const endZ = room.back + (room.back - sunlight.position.z) * fall;
          const insideRoom = THREE.MathUtils.clamp((room.halfWidth - 0.9 - Math.abs(endX)) / 0.7, 0, 1);
          const vertices = (shaft.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
          vertices.set([
            x - windowLight.sourceWidth / 2, room.windowY + windowLight.sourceHeightOffset, room.back + windowLight.sourceZOffset,
            x + windowLight.sourceWidth / 2, room.windowY + windowLight.sourceHeightOffset, room.back + windowLight.sourceZOffset,
            endX - windowLight.floorWidth / 2, windowLight.floorY, endZ,
            endX + windowLight.floorWidth / 2, windowLight.floorY, endZ,
          ]);
          shaft.geometry.attributes.position.needsUpdate = true;
          shaft.geometry.computeBoundingSphere();
          (shaft.material as THREE.MeshBasicMaterial).color.copy(sunlight.color);
          (shaft.material as THREE.MeshBasicMaterial).opacity = (daylightShadow * lightingResponse.sunShaftBlend +
            moonStrength * lightingResponse.moonShaftBlend) * insideRoom;
          (pool.material as THREE.MeshBasicMaterial).color.copy(sunlight.color);
          (pool.material as THREE.MeshBasicMaterial).opacity = (light.sun / lightingResponse.shadowSunReference *
            lightingResponse.sunPoolBlend + moonStrength * lightingResponse.moonPoolBlend) * insideRoom;
          pool.position.set(endX, windowLight.poolY, endZ);
        }
        lastLightingUpdate = now;
      }
      steamEmitters.forEach(({ wisps, width, height }, emitterIndex) => {
        wisps.forEach((wisp, layer) => {
          const phase = reducedMotion ? (layer ? 0.66 : 0.3) :
            (animationTime * 0.32 + emitterIndex * 0.17 + layer * 0.5) % 1;
          const sway = reducedMotion ? 0 : Math.sin(animationTime * 1.1 + emitterIndex + layer * 1.7) *
            width * 0.16 * phase;
          wisp.position.set(sway, height * (0.42 + phase * 0.56), 0.012 + layer * 0.02);
          wisp.scale.set(1 + phase * 0.35, 1 + phase * 0.18, 1);
          wisp.material.opacity = 0.62 * Math.sin(Math.PI * phase);
        });
      });
      if (neonHalo) {
        (neonHalo.material as THREE.MeshBasicMaterial).opacity =
          0.26 + night * 0.12 + (reducedMotion ? 0 : Math.sin(animationTime * 1.1) * 0.015);
      }
      if (neonLight) neonLight.intensity = 0.45 + night * 0.6;
      renderer.toneMappingExposure = livingCompany ? 1.15 : 1.34 - night * 0.16;
      skyMaterial.uniforms.uTime.value = reducedMotion ? 0 : simulation.time;
      while (agentMeshes.length < simulation.agents.length) {
        agentMeshes.push(makeAgentModel(agentMeshes.length));
        personas.push(agentMeshes.length - 1);
      }
      if (isLive) {
        deskEquipment.forEach((equipment, index) => {
          const slot = stationPlacements[index].slot;
          const agent = simulation.agents[slot];
          const occupied = index < defaultDeskCount ||
            (isSlotActive(slot) && !!agent && agent.x < 50);
          if (equipment.visible !== occupied) equipment.visible = occupied;
        });
      }
      const busy = simulation.agents.some((a) => a.taskId !== undefined);
      if (core) {
        (core.material as THREE.MeshStandardMaterial).emissiveIntensity = (busy ? 0.65 : 0.37) + (reducedMotion ? 0 : Math.sin(animationTime * 2.2) * 0.1);
        core.position.y = (0.95 + (reducedMotion ? 0 : Math.sin(animationTime * 1.9) * 0.035)) * coreScale;
      }
      contextRoom.visible = !isLive && !!gameProgress?.context;
      lockedContext.visible = !isLive && !gameProgress?.context;
      if (isLive) {
        const count = stationPositions.length;
        if (count !== lastVisibleDesks) {
          stations.forEach((station, index) => { station.visible = index < count; });
          host.dataset.visibleDesks = String(count);
          lastVisibleDesks = count;
        }
      }
      const refreshDiscrete = advanced || roomChanged || now - lastDiscreteRefresh >= 0.1;
      if (refreshDiscrete) {
        stationLights.forEach((light, i) => {
          const slot = stationPlacements[i].slot;
          const active = simulation.agents[slot]?.state === "working";
          const statusColors = workstationPresentations[i].statusLight;
          (light.material as THREE.MeshStandardMaterial).emissiveIntensity = isSlotActive(slot) ? active ? 1.1 : 0.45 : 0;
          (light.material as THREE.MeshStandardMaterial).color.setHex(isSlotActive(slot)
            ? active ? statusColors.workingColor : statusColors.idleColor
            : statusColors.unavailableColor);
        });
        monitors.forEach((monitor, i) => {
          const slot = stationPlacements[i].slot;
          const active = isSlotActive(slot) && simulation.agents[slot]?.state === "working";
          const monitorScreen = monitorScreens[i];
          if (monitorScreen) {
            const screenMaterial = monitorScreen.material as THREE.MeshStandardMaterial;
            const screenTexture = active ? workingScreenFrames[i] : null;
            if (screenMaterial.map !== screenTexture) {
              screenMaterial.map = screenTexture;
              screenMaterial.emissiveMap = screenTexture;
              screenMaterial.needsUpdate = true;
            }
            screenMaterial.color.setHex(active ? 0xffffff : 0x101518);
            screenMaterial.emissive.setHex(active ? 0xffffff : 0x000000);
            screenMaterial.opacity = 1;
            screenMaterial.emissiveIntensity = active ? 1.25 : 0;
          }
          if (isLive && monitorHalos[i]) monitorHalos[i].visible = active;
        });
        workflowKits.forEach((kit, i) => {
          kit.visible = isSlotActive(stationPlacements[i].slot) && workflowLevel() > 0;
          (kit.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.18 + workflowLevel() * 0.1;
        });
        notices.forEach((notice, i) => {
          const slot = stationPlacements[i].slot;
          const request = gameRequests.find((r) => r.stationId === slot &&
            (r.status === "queued" || r.status === "assigned" || r.status === "working" ||
              (isLive && r.status === "failed"))) ??
            gameRequests.find((r) => r.stationId === slot && r.resolvedAt !== undefined &&
              simulation.time - r.resolvedAt < 2.5);
          const deskIdle = isLive && simulation.agents[slot]?.deskIdle &&
            simulation.agents[slot]?.state === "idle";
          const projectedActivity = isLive ? interaction?.noticeActivityForStation?.(slot) : undefined;
          // A person can be idle while a completed edit is waiting for review.
          // Keep explicit task/recovery notices visible; use the small idle
          // placard only when the projection has no more specific signal.
          const liveActivity = isLive ? projectedActivity ?? (deskIdle ? "idle" : undefined) : undefined;
          notice.visible = (isLive ? !!liveActivity : !!request || !!deskIdle) && isSlotActive(slot);
          if (!notice.visible) return;
          if (liveNoticeFrames) {
            const activity = liveActivity;
            if (!activity) throw new Error(`Missing live notice activity for station ${slot}`);
            (notice.material as THREE.MeshBasicMaterial).map = liveNoticeFrames[activity];
            const compactIdleNotice = deskIdle && activity === "idle";
            notice.scale.setScalar((compactIdleNotice ? 0.65 : 1) * (livingCompany ? .65 : 1));
            (notice.material as THREE.MeshBasicMaterial).opacity = compactIdleNotice ? 0.7 : 1;
          } else {
            if (!request) throw new Error(`Missing request for station ${slot}`);
            const step = request.status === "working" ? Math.min(16, Math.floor(request.progress * 16)) : 0;
            (notice.material as THREE.MeshBasicMaterial).map = noticeFrames[request.status][step];
          }
        });
        lastDiscreteRefresh = now;
      }
      notices.forEach((notice, i) => {
        if (!notice.visible) return;
        const model = livingCompany ? agentMeshes[stationPlacements[i].slot] : undefined;
        if (model) notice.position.set(model.group.position.x, model.group.position.y + 1.5, model.group.position.z);
        else notice.position.y = 2.06;
        notice.position.y += reducedMotion ? 0 : Math.sin(animationTime * 1.45 + i * 0.9) * 0.09;
        notice.rotation.z = reducedMotion ? 0 : Math.sin(animationTime * 0.95 + i) * 0.025;
      });
      chairs.forEach(chair => { chair.visible = true; });
      agentMeshes.forEach((model, index) => {
        const agent: Agent = simulation.agents[index];
        const commute = commuteProgress.get(index);
        model.group.visible = !!agent && (!isLive || isSlotActive(index) || !!commute);
        model.shadow.visible = model.group.visible && model.figure.visible;
        if (!model.group.visible) {
          if (model.halo) model.halo.visible = false;
          if (model.mugSteam) model.mugSteam.visible = false;
          return;
        }
        const position = interpolatePosition(previousPositions[index], agent, alpha);
        const room = apartmentRooms.get(index);
        if (room && commute && commute.progress > 0) {
          if (commute.progress < 1 && room.routeIdentity !== commute.identity) {
            const queue = room.path.points[1], node = room.path.points[2];
            const first = floorRoute(position, queue);
            const second = floorRoute(queue, node);
            room.routeIdentity = commute.identity;
            room.route = first && second ? { identity: commute.identity, first, second } : null;
            if (!room.route) console.warn(`No safe visual commute route for station ${index}; actor remains in the office.`);
            room.path.points[0].set(position.x, .14, position.z);
            room.wire.geometry.setFromPoints(Array.from({ length: 49 }, (_, i) => commutePoint(room, i / 48)));
            room.wire.computeLineDistances();
            room.spark.geometry.setFromPoints(Array.from({ length: 129 }, (_, i) => commutePoint(room, i / 128)));
          }
          if (room.route !== null) {
            const point = commutePoint(room, commute.progress);
            position.x = point.x;
            position.z = point.z;
          } else {
            room.wire.visible = room.spark.visible = false;
          }
        } else if (room) {
          room.route = undefined;
          room.routeIdentity = undefined;
        }
        const atDesk = isLive && agent.target.x === agentDeskPositions[index]?.x &&
          agent.target.z === agentDeskPositions[index]?.z;
        const seated = isLive && !commute?.progress && agent.state === "idle" &&
          (atDesk || !defaultDeskSlots.has(index) && isLoungeSeat(agent.target, environment));
        model.idleBlend = THREE.MathUtils.damp(model.idleBlend, agent.state === "idle" ? 1 : 0, 5, frameDelta);
        const activityMotion = isLive && agent.state === "working" && agent.activity !== "celebrating"
          ? (model.characterDefinition.activityMotion ?? DEFAULT_CHARACTER_ACTIVITY_MOTION)[agent.activity ?? "working"] : undefined;
        const activityBlend = activityMotion ? 1 - model.idleBlend : 0;
        const celebrationMotion = characterCelebrationMotionFor(model.characterDefinition);
        const celebrationClip = agent.activity === "celebrating"
          ? model.authoredArt?.activityClips?.celebrating?.[model.facing] : undefined;
        const celebrationBounce = isLive && agent.activity === "celebrating" && !celebrationClip && !reducedMotion
          ? Math.max(0, Math.sin(animationTime * celebrationMotion.speed + index)) * celebrationMotion.bobAmplitude : 0;
        const idleBob = Math.sin(animationTime * model.characterDefinition.idle.speed + index) *
          (seated ? model.characterDefinition.idle.seatedBobAmplitude ?? DEFAULT_SEATED_BOB_AMPLITUDE : isLive ? model.characterDefinition.idle.bobAmplitude :
            model.characterDefinition.idle.classicBobAmplitude ?? DEFAULT_CLASSIC_BOB_AMPLITUDE) * model.idleBlend;
        const activityBob = activityMotion
          ? Math.sin(animationTime * activityMotion.speed + index) * activityMotion.bobAmplitude * activityBlend : 0;
        const islandFloor = island && (
          position.x >= -9.2 && position.x <= -3 && position.z >= -5.75 && position.z <= -.45 ||
          position.x >= 3.4 && position.x <= 8.8 && position.z >= -3.9 && position.z <= .5 ||
          position.x >= -2.7 && position.x <= 2.7 && position.z >= -7.75 && position.z <= -4.35
        ) ? .55 : 0;
        model.group.position.set(position.x,
          islandFloor + (seated ? 0.14 : 0) + (reducedMotion ? 0 : idleBob + activityBob + celebrationBounce),
          position.z);
        const idleSway = Math.sin(animationTime * (model.characterDefinition.idle.swaySpeed ?? DEFAULT_IDLE_SWAY_SPEED) + index) *
          (seated ? model.characterDefinition.idle.seatedSwayAmplitude ?? DEFAULT_SEATED_SWAY_AMPLITUDE :
            model.characterDefinition.idle.swayAmplitude) * model.idleBlend;
        const activitySway = activityMotion
          ? Math.sin(animationTime * activityMotion.speed * 0.8 + index) * activityMotion.swayAmplitude * activityBlend : 0;
        const activityTilt = activityMotion
          ? (index % 2 ? -1 : 1) * activityMotion.tiltAmplitude * activityBlend : 0;
        model.group.rotation.z = reducedMotion ? 0 : idleSway + activitySway + activityTilt;
        model.shadow.scale.setScalar(index === selectedAgent && isLive ? 1.22 : 1);
        (model.shadow.material as THREE.MeshBasicMaterial).opacity =
          (index === selectedAgent && isLive ? 0.7 : 0.54) * (0.72 + daylightShadow * 0.28);
        const commuting = !!commute && commute.progress > 0 && commute.progress < 1 && room?.route !== null;
        if (model.halo) {
          model.halo.visible = model.figure.visible && (index === selectedAgent || commuting) && agent.x < 50;
          if (model.halo.visible) {
            model.halo.position.set(position.x, livingCompany ? islandFloor + .105 : 0.105, position.z);
            model.halo.scale.setScalar(reducedMotion ? 1 : 1 + Math.sin(animationTime * 2.4) * 0.045);
            (model.halo.material as THREE.MeshBasicMaterial).opacity =
              reducedMotion ? 0.4 : 0.35 + Math.sin(animationTime * 2.4) * 0.11;
          }
        }
        if (agent.state === "idle") {
          model.facing = (Math.floor((reducedMotion ? 0 : animationTime) / 8) + index) % 2 ? "right" : "left";
        } else if (agent.state === "working") {
          model.facing = stationFacingBySlot.get(index) ?? "away";
        } else {
          const waypoint = agent.route[0] ?? agent.target;
          const dx = waypoint.x - agent.x;
          const dz = waypoint.z - agent.z;
          if (dz < -Math.abs(dx) * 0.85 && Math.abs(dz) > 0.2) model.facing = "away";
          else if (Math.abs(dx) > 0.2) model.facing = dx < 0 ? "left" : "right";
          else if (dz > 0.2) model.facing = "left";
        }
        if (model.mugSteam) {
          model.mugSteam.visible = model.figure.visible && isSlotActive(index) && agent.state === "idle" && !seated;
          model.mugSteam.position.x = model.facing === "left" ? -0.35 : 0.35;
        }
        if (commuting && room) {
          const progress = commute!.progress;
          const direction = commutePoint(room, Math.min(1, progress + .001))
            .sub(commutePoint(room, Math.max(0, progress - .001)))
            .multiplyScalar((commuteMovement.get(index) ?? 0) < 0 ? -1 : 1);
          model.facing = direction.x < 0 ? "left" : "right";
        }
        const motionState = commuting ? "moving" : agent.activity === "celebrating" ? "idle" :
          agent.state === "working" ? agent.activity ?? "working" : agent.state === "idle" ? "idle" : "moving";
        if (livingCompany) {
          const entry = livingCharacters.get(index);
          if (!entry) {
            model.figure.visible = model.backing.visible = false;
            return;
          }
          const waypoint = agent.route[0] ?? agent.target;
          const direction = livingCompanyDirection(waypoint.x - agent.x, waypoint.z - agent.z);
          const moving = motionState === "moving";
          const typing = agent.state === "working" && atDesk;
          const frame = moving ? entry.art.walk[direction][reducedMotion ? 0 : Math.floor(animationTime / .13) % 8] :
            typing ? entry.art.typing[reducedMotion ? 0 : Math.floor(animationTime / .24) % 5] :
              entry.art.idle["south-east"];
          if (!frame) throw new Error(`Missing Living Company character animation frame for ${entry.identity}.`);
          const large = moving || typing;
          const width = large ? 1.32 : .99;
          const height = large ? 1.68 : 1.26;
          if (model.figure.geometry.parameters.width !== width || model.figure.geometry.parameters.height !== height) {
            model.figure.geometry.dispose();
            model.figure.geometry = new THREE.PlaneGeometry(width, height);
          }
          model.figure.position.set(0, .5775, 0);
          model.figure.rotation.order = "YXZ";
          const polar = islandCamera ? new THREE.Spherical().setFromVector3(islandCamera.position.clone()
            .sub(new THREE.Vector3(panX + cameraTarget.x, cameraTarget.y, panZ + cameraTarget.z))).phi : 1.17;
          model.figure.rotation.x = -THREE.MathUtils.lerp(.30, Math.PI / 2 - 1.17,
            THREE.MathUtils.clamp((polar - .45) / (1.17 - .45), 0, 1));
          const material = model.figure.material as THREE.MeshBasicMaterial;
          if (material.map !== frame) {
            material.map = frame;
            material.needsUpdate = true;
            if (model.figure.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
              model.figure.customDepthMaterial.map = frame;
              model.figure.customDepthMaterial.alphaTest = .5;
              model.figure.customDepthMaterial.needsUpdate = true;
            }
          }
          model.figure.visible = true;
          model.backing.visible = false;
          return;
        }
        const pose = characterPoseFor(motionState, seated, animationTime, index, reducedMotion, model.characterDefinition);
        const authored = model.authoredArt;
        const chair = chairBySlot.get(index);
        const deskPosition = agentDeskPositions[index];
        if (chair) chair.visible = workstationChairVisible({
          office: studioWorkstations, active: isSlotActive(index), atDesk,
          nearDesk: !!deskPosition && Math.hypot(position.x - deskPosition.x, position.z - deskPosition.z) < 0.2,
          artLoaded: !!authored?.poseClips.working?.[model.facing]?.frames.length,
          art: model.characterDefinition.spriteArt, pose, facing: model.facing, motionState,
          celebrating: agent.activity === "celebrating",
        });
        const faceFront = agent.state === "idle" && !commuting && authored?.front &&
          (Math.floor((reducedMotion ? 0 : animationTime) / 8) + index) % 3 === 0;
        const frame = faceFront ? authored.front! : authored ? authoredCharacterFrameAt(authored, motionState, pose, model.facing,
          animationTime, index / Math.PI, reducedMotion, agent.activity === "celebrating" ? "celebrating" : undefined)
          : model.frames[pose][model.facing];
        if (frame !== (model.figure.material as THREE.MeshStandardMaterial).map) {
          setSpriteFrame(model.figure.material as THREE.MeshStandardMaterial, frame);
          if (model.figure.customDepthMaterial instanceof THREE.MeshDepthMaterial) {
            model.figure.customDepthMaterial.map = frame;
            model.figure.customDepthMaterial.needsUpdate = true;
          }
          setSpriteFrame(model.backing.material as THREE.MeshStandardMaterial, frame);
        }
      });
      specks.forEach((speck, i) => {
        speck.position.y = 2.2 + (reducedMotion ? 0 : Math.sin(animationTime * 1.2 + i * 2.1) * 0.15);
        speck.visible = busy || i % 3 === 0;
      });
      if (zoneFocus && !focusCameraPanned) {
        const easing = reducedMotion ? 1 : 1 - Math.exp(-frameDelta * 7);
        panX = THREE.MathUtils.lerp(panX, zoneFocus.x, easing);
        panZ = THREE.MathUtils.lerp(panZ, zoneFocus.z, easing);
        zoom = THREE.MathUtils.lerp(zoom, zoneFitZoom(), easing);
      } else if (focusIndex !== null && (isSlotActive(focusIndex) || commuteProgress.has(focusIndex)) && !focusCameraPanned) {
        const agent = agentMeshes[focusIndex].group.position;
        const easing = reducedMotion ? 1 : 1 - Math.exp(-frameDelta * 7);
        panX = THREE.MathUtils.lerp(panX, THREE.MathUtils.clamp(agent.x + cameraInteraction.focus.horizontalOffset,
          -cameraInteraction.focus.panBounds[0], cameraInteraction.focus.panBounds[0]), easing);
        panZ = THREE.MathUtils.lerp(panZ, THREE.MathUtils.clamp(agent.z,
          -cameraInteraction.focus.panBounds[1], cameraInteraction.focus.panBounds[1]), easing);
        zoom = THREE.MathUtils.lerp(zoom, focusedZoom, easing);
      } else if (returningView) {
        const easing = reducedMotion ? 1 : 1 - Math.exp(-frameDelta * 7);
        panX = THREE.MathUtils.lerp(panX, returningView.panX, easing);
        panZ = THREE.MathUtils.lerp(panZ, returningView.panZ, easing);
        zoom = THREE.MathUtils.lerp(zoom, returningView.zoom, easing);
        if (Math.abs(panX - returningView.panX) < 0.005 &&
          Math.abs(panZ - returningView.panZ) < 0.005 &&
          Math.abs(zoom - returningView.zoom) < 0.005) {
          panX = returningView.panX;
          panZ = returningView.panZ;
          zoom = returningView.zoom;
          returningView = null;
        }
      }
      if (spatialLayout) {
        const target = spatialFocusOverride ?? (zoneFocus || focusIndex !== null ? 1 : 0);
        const easing = reducedMotion ? 1 : 1 - Math.exp(-frameDelta * 7);
        spatialFocusBlend = THREE.MathUtils.lerp(spatialFocusBlend, target, easing);
        const fieldOfView = THREE.MathUtils.lerp(spatialOverviewFov, spatialFocusFov, spatialFocusBlend);
        if (fieldOfView !== camera.fov) {
          camera.fov = fieldOfView;
          camera.updateProjectionMatrix();
        }
      }
      if (zoom !== appliedCameraZoom || panX !== appliedCameraX || panZ !== appliedCameraZ || cameraTilt !== appliedCameraTilt) {
        const zoomChanged = zoom !== appliedCameraZoom;
        camera.zoom = zoom;
        const [x, y, z] = tiltedCameraPosition(cameraBase.toArray(), cameraTarget.toArray(), cameraTilt);
        camera.position.set(x + panX, y, z + panZ);
        camera.lookAt(panX + cameraTarget.x, cameraTarget.y, panZ + cameraTarget.z);
        if (zoomChanged) camera.updateProjectionMatrix();
        if (islandCamera) {
          islandCamera.position.copy(camera.position);
          islandCamera.lookAt(panX + cameraTarget.x, cameraTarget.y, panZ + cameraTarget.z);
          islandCamera.zoom = zoom;
          resizeLivingCompanyCamera(islandCamera, Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
          const polar = new THREE.Spherical().setFromVector3(islandCamera.position.clone()
            .sub(new THREE.Vector3(panX + cameraTarget.x, cameraTarget.y, panZ + cameraTarget.z))).phi;
          island?.tilt(polar);
        }
        sky.position.copy(camera.position);
        appliedCameraZoom = zoom;
        appliedCameraX = panX;
        appliedCameraZ = panZ;
        appliedCameraTilt = cameraTilt;
      }
      agentMeshes.forEach(model => {
        if (!model.shadow.visible) return;
        const frame = (model.figure.material as THREE.MeshStandardMaterial).map;
        if (!frame) throw new Error("Visible agent sprite is missing its frame.");
        const foot = spriteFoot(frame);
        const { width, height } = model.figure.geometry.parameters;
        const position = model.figure.localToWorld(spriteFootPosition.set(foot.x * width, foot.y * height, 0));
        // Project the visible foot through the camera onto the floor so padding and bob cannot detach its contact shadow.
        if (islandCamera) {
          const floor = model.group.position.y > .3 ? .57 : .05;
          const direction = islandCamera.getWorldDirection(new THREE.Vector3());
          const distance = (floor - position.y) / direction.y;
          model.shadow.position.set(position.x + direction.x * distance, floor, position.z + direction.z * distance);
        } else {
          const distance = (floorRecipe.contactY - camera.position.y) / (position.y - camera.position.y);
          model.shadow.position.set(camera.position.x + (position.x - camera.position.x) * distance,
            floorRecipe.contactY, camera.position.z + (position.z - camera.position.z) * distance);
        }
      });
      const focusedAgent = focusIndex === null ? undefined : simulation.agents[focusIndex];
      const focusActive = !!depthFocus && focusIndex !== null && (isSlotActive(focusIndex) || commuteProgress.has(focusIndex)) &&
        !focusCameraPanned && focusedAgent !== undefined && focusedAgent.x < 50;
      focusBlend = THREE.MathUtils.lerp(focusBlend, focusActive ? 1 : 0,
        reducedMotion ? 1 : 1 - Math.exp(-frameDelta * 6));
      if (!contextLost) {
        if (islandEffects) islandEffects.render();
        else if (depthFocus && focusedAgent && focusBlend > 0.005) {
          const placement = stationPlacements.find((item) => item.slot === focusIndex);
          const visualPosition = agentMeshes[focusIndex!].group.position;
          const focusPoint = new THREE.Vector3(visualPosition.x, 0.9, visualPosition.z);
          if (placement) {
            focusPoint.x = (focusPoint.x + placement.position.x) / 2;
            focusPoint.z = (focusPoint.z + placement.position.z) / 2;
          }
          depthFocus.render(scene, camera, focusPoint, focusBlend);
        } else renderer.render(scene, activeCamera);
      }
    },
    dispose() {
      observer.disconnect();
      motionPreference.removeEventListener("change", updateMotionPreference);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      if (interaction) canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      worldDisposed = true;
      islandEffects?.dispose();
      host.classList.remove("context-lost");
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          object.customDepthMaterial?.dispose();
          if (object.material instanceof THREE.MeshBasicMaterial && object.material.map === beamTexture) {
            object.material.map = null;
          }
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((item) => {
            if (item instanceof THREE.MeshStandardMaterial && item.normalMap) ownedNormalMaps.add(item.normalMap);
            item.dispose();
          });
        }
        if (object instanceof THREE.Sprite) {
          object.material.map?.dispose();
          object.material.dispose();
        }
        if (object instanceof THREE.Points) {
          object.geometry.dispose();
          object.material.dispose();
        }
        if (object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(item => item.dispose());
        }
      });
      beamTexture.dispose();
      poolTexture.dispose();
      shadowTexture.dispose();
      ownedNormalMaps.forEach((normalMap) => normalMap.dispose());
      depthFocus?.dispose();
      agentMeshes.forEach((agent) => agent.authoredArt?.dispose());
      artTextures.forEach((art) => art.dispose());
      renderer.dispose();
      if (isLive) delete host.dataset.visibleDesks;
      canvas.remove();
    },
  };
}
