import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { PointerEvent as ReactPointerEvent } from "react";
import { AppButton, SelectField } from "./controls";
import { Input } from "./components/ui/input";
import * as THREE from "three";
import { getPixelAssetDefinition, PIXEL_ASSET_REGISTRY, createPixelAsset, createPixelAssetAnimation } from "../../agent-inc/game/asset-registry";
import { createFloorPlant, PixelArtProp } from "../../agent-inc/game/sprite-preview";
import type { PixelAssetDefinition, PixelAssetId } from "../../agent-inc/game/asset-registry";
import { floorPlantV01Art, floorPlantV02Art, floorPlantV02FoliageArt, floorPlantV02PotArt } from "../../agent-inc/game/sprite-art-design";
import { HD2D_ASSETS, HD2DProp, loadHD2DTexture } from "../../agent-inc/game/hd2d-prop";
import "../design-workbench.css";

type View = "sprite" | "stage" | "compare" | "compose" | "plant-review";
type Background = "transparent" | "checker" | "cream" | "charcoal" | "stage";
type CameraMode = "front" | "isometric" | "office";
type PlantRevision = "baseline" | "plant-floor-v01" | "plant-floor-v02";
type PlantReviewMode = "sprite" | "stage" | "compare";
type PlantLighting = "neutral" | "production" | "dim";
const groups = ["All assets", "Plants", "Workstations", "Desk accessories", "Furniture", "Books & storage", "Architecture", "Wall decor", "Characters"] as const;
const defaultComposition: PixelAssetId[] = ["plant-floor", "monitor-live", "keyboard", "desk-mug"];
const entryById = new Map(PIXEL_ASSET_REGISTRY.map((entry) => [entry.id, entry]));

function spriteUrl(texture: THREE.Texture): string {
  const image = texture.image as HTMLCanvasElement | undefined;
  return image?.toDataURL("image/png") ?? "";
}

function AssetThumb({ entry }: { entry: PixelAssetDefinition }) {
  const source = useMemo(() => {
    if (entry.id === "plant-floor") return HD2D_ASSETS["floor-plant-01"].src;
    const texture = createPixelAsset(entry.id);
    const data = spriteUrl(texture);
    texture.dispose();
    return data;
  }, [entry]);
  return <img className="hm-asset-thumb" src={source} alt="" />;
}

function ThreePreview({ textures, assetIds, background, cameraMode, zoom, exposure, lighting, shadows, orbit, onDragStart }: {
  textures: readonly THREE.Texture[]; assetIds: readonly PixelAssetId[]; background: Background; cameraMode: CameraMode;
  zoom: number; exposure: number; lighting: boolean; shadows: boolean; orbit: { yaw: number; pitch: number };
  onDragStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rootRef = useRef<THREE.Group | null>(null);
  const stageState = useRef({ background, cameraMode, zoom, exposure, lighting, shadows, orbit });
  stageState.current = { background, cameraMode, zoom, exposure, lighting, shadows, orbit };
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    const ambient = new THREE.HemisphereLight(0xf5ead4, 0x463d35, 2.3);
    const key = new THREE.DirectionalLight(0xffd7a4, 3.2);
    key.position.set(-3, 5, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5; key.shadow.camera.right = 5;
    key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
    scene.add(ambient, key);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0xc4a88a, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.03; floor.receiveShadow = true;
    scene.add(floor);
    const root = new THREE.Group(); scene.add(root);
    sceneRef.current = scene; rootRef.current = root;
    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element); resize();
    let frame = 0;
    const render = () => {
      frame = requestAnimationFrame(render);
      const state = stageState.current;
      const distance = state.zoom;
      const yaw = (state.cameraMode === "front" ? 0 : state.cameraMode === "isometric" ? 0.48 : 0.8) + state.orbit.yaw;
      const pitch = Math.max(-0.2, Math.min(0.8,
        (state.cameraMode === "office" ? 0.26 : 0.18) + state.orbit.pitch));
      const target = new THREE.Vector3(0, 0.8, 0);
      camera.position.set(
        Math.sin(yaw) * Math.cos(pitch) * distance,
        target.y + Math.sin(pitch) * distance,
        Math.cos(yaw) * Math.cos(pitch) * distance,
      );
      camera.lookAt(target);
      renderer.toneMappingExposure = state.exposure;
      ambient.intensity = state.lighting ? 1.9 : 0.75;
      key.intensity = state.lighting ? 2.5 : 0;
      key.castShadow = state.shadows;
      floor.visible = state.background === "stage";
      if (state.background === "cream") scene.background = new THREE.Color("#eee5d4");
      else if (state.background === "charcoal") scene.background = new THREE.Color("#20282b");
      else scene.background = null;
      renderer.render(scene, camera);
    };
    render();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) { object.geometry.dispose(); if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose()); else object.material.dispose(); }
      });
      sceneRef.current = null; rootRef.current = null;
      floor.geometry.dispose(); (floor.material as THREE.Material).dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose()); else object.material.dispose();
      }
    });
    root.clear();
    const spacing = textures.length > 1 ? 1.32 : 0;
    textures.forEach((map, index) => {
      const entry = getPixelAssetDefinition(assetIds[index] ?? assetIds[0]);
      const height = textures.length > 1 ? 1.22 : 1.75;
      const ratio = Math.min(1.7, Math.max(0.55, entry.width / entry.height));
      const mesh = PixelArtProp(root, map, (index - (textures.length - 1) / 2) * spacing, height / 2, 0,
        height * ratio, height, { castsShadow: true, alphaTest: 0.16 });
      mesh.receiveShadow = false;
    });
  }, [textures, assetIds]);
  return <div ref={host} className="hm-3d-canvas" onPointerDown={onDragStart} aria-label="Interactive 3D pixel asset preview" />;
}

function PlantReviewStage({ revision, lighting }: { revision: PlantRevision; lighting: PlantLighting }) {
  const host = useRef<HTMLDivElement>(null);
  const saveStage = () => {
    const canvas = host.current?.querySelector("canvas");
    if (!canvas) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `floor-plant-${revision}-${lighting}.png`;
    link.click();
  };
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(lighting === "dim" ? "#272a27" : "#d9d2c5");
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "low-power" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lighting === "neutral" ? 1 : lighting === "production" ? 1.16 : 0.68;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    element.appendChild(renderer.domElement);

    const floorMaterial = new THREE.MeshStandardMaterial({ color: lighting === "dim" ? 0x696158 : 0xbca88c, roughness: 1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.025;
    floor.receiveShadow = true;
    scene.add(floor);
    const ambient = new THREE.AmbientLight(lighting === "neutral" ? 0xf2eee5 : 0xe7d5dc,
      lighting === "neutral" ? 1.35 : lighting === "production" ? 0.75 : 0.3);
    const bounce = new THREE.HemisphereLight(lighting === "neutral" ? 0xe7e9df : 0xb6c9ce,
      lighting === "neutral" ? 0x79786f : 0x966c80, lighting === "neutral" ? 1.05 : lighting === "production" ? 0.9 : 0.32);
    const sun = new THREE.DirectionalLight(lighting === "neutral" ? 0xf4f0e7 : 0xffd9a2,
      lighting === "neutral" ? 1.4 : lighting === "production" ? 2.4 : 0.65);
    sun.position.set(2, 9, -24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4; sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.012;
    scene.add(ambient, bounce, sun);

    const foliage = createPixelAsset("plant-floor", 0);
    const pot = createPixelAsset("plant-pot", 0);
    const previous = revision === "plant-floor-v01" ? floorPlantV01Art() : null;
    const candidateFoliage = revision === "plant-floor-v02" ? floorPlantV02FoliageArt() : null;
    const candidatePot = revision === "plant-floor-v02" ? floorPlantV02PotArt() : null;
    const root = createFloorPlant(scene, 0, 0, 1, foliage, pot, {
      revision,
      ...(previous ? { candidateMap: previous } : {}),
      ...(candidateFoliage && candidatePot ? { candidateFoliageMap: candidateFoliage, candidatePotMap: candidatePot } : {}),
    });
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    // Production camera angle and FOV, translated closer for a single-object review.
    camera.position.set(0, 3.3, 3.94);
    camera.lookAt(0, 0.54, 0);

    const resize = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element); resize();
    return () => {
      observer.disconnect();
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
          else object.material.dispose();
        }
      });
      foliage.dispose(); pot.dispose(); previous?.dispose(); candidateFoliage?.dispose(); candidatePot?.dispose();
      floor.geometry.dispose(); floorMaterial.dispose();
      ambient.dispose(); bounce.dispose(); sun.dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [revision, lighting]);
  return <div className="hm-plant-stage-wrap"><div ref={host} className={`hm-plant-stage hm-plant-stage-${lighting}`} aria-label={`${revision} complete floor plant, ${lighting} lighting`} /><AppButton className="hm-stage-capture" onClick={saveStage}>Save stage PNG</AppButton></div>;
}

function baselinePlantPreviewUrl(): string {
  const foliage = createPixelAsset("plant-floor", 0);
  const pot = createPixelAsset("plant-pot", 0);
  const canvas = document.createElement("canvas");
  canvas.width = 96; canvas.height = 112;
  const context = canvas.getContext("2d");
  if (context) {
    context.imageSmoothingEnabled = false;
    context.drawImage(foliage.image as HTMLCanvasElement, 8, 0, 80, 80);
    context.drawImage(pot.image as HTMLCanvasElement, 32, 72, 32, 32);
  }
  const url = canvas.toDataURL("image/png");
  foliage.dispose(); pot.dispose();
  return url;
}

function PlantReview({ revision, onRevisionChange, lighting, onLightingChange }: {
  revision: PlantRevision; onRevisionChange: (revision: PlantRevision) => void;
  lighting: PlantLighting; onLightingChange: (lighting: PlantLighting) => void;
}) {
  const [mode, setMode] = useState<PlantReviewMode>("sprite");
  const [pixelScale, setPixelScale] = useState<1 | 4 | 8>(4);
  const baselineUrl = useMemo(baselinePlantPreviewUrl, []);
  const previousMap = useMemo(floorPlantV01Art, []);
  const previousUrl = useMemo(() => spriteUrl(previousMap), [previousMap]);
  const candidateMap = useMemo(floorPlantV02Art, []);
  const candidateUrl = useMemo(() => spriteUrl(candidateMap), [candidateMap]);
  useEffect(() => () => { previousMap.dispose(); candidateMap.dispose(); }, [previousMap, candidateMap]);
  const downloadRawSprite = () => {
    const source = revision === "baseline" ? baselineUrl : revision === "plant-floor-v01" ? previousUrl : candidateUrl;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      const height = revision === "plant-floor-v02" ? 135 : 112;
      canvas.width = 96 * pixelScale; canvas.height = height * pixelScale;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.imageSmoothingEnabled = false;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `floor-plant-${revision}-${pixelScale}x.png`;
      link.click();
    };
    image.src = source;
  };
  const revisions: { id: PlantRevision; label: string; source: string; url: string }[] = [
    { id: "baseline", label: "Immutable baseline", source: "80 × 80 foliage + 32 × 32 planter texture", url: baselineUrl },
    { id: "plant-floor-v01", label: "Previous · v01", source: "96 × 112 complete cutout", url: previousUrl },
    { id: "plant-floor-v02", label: "Candidate · v02", source: "96 × 135 layered sprite", url: candidateUrl },
  ];
  const referenceTriptych = [
    { label: "A · North-star sprite", source: "74 × 135 supplied reference", url: "/design/reviews/floor-plant/reference-a-north-star-sprite.png" },
    { label: "B · Previous implementation", source: "96 × 112 v01 capture", url: "/design/reviews/floor-plant/previous-b-v01.png" },
    { label: "C · Revised candidate", source: "96 × 135 v02 · editable foliage + pot layers", url: candidateUrl },
  ];
  return <section className="hm-plant-review" aria-label="Floor plant review fixture">
    <header className="hm-plant-review-heading">
      <div><span className="hm-eyebrow">REVERSIBLE REVIEW · FLOOR PLANT</span><h2>Plant candidate · v02</h2>
        <p>Reconstructed from the supplied north-star sprite. Production remains on the baseline.</p></div>
      <span className="hm-review-status">WAITING FOR APPROVAL</span>
    </header>
    <div className="hm-plant-reference">
      <img src="/design/reviews/floor-plant/reference-floor-plant-01.png" alt="Reference crop: first floor plant in the sprite sheet" />
      <div><span className="hm-eyebrow">REFERENCE CROP</span><strong>Plants (floor) · first plant from left</strong>
        <small>public/design/sprite-sheet-reference.png · crop [474, 130, 548, 265]</small>
        <p>The foliage is now arranged as ten deliberate rounded clusters around a visible warm trunk. Its crown widens below a tapered top, with richer emeralds and concentrated gold light over a square ivory pot.</p>
        <a href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer">Open full sheet ↗</a>
      </div>
      <aside className="hm-plant-north-star"><span className="hm-eyebrow">OFFICE NORTH STAR</span><a href="/design/reviews/floor-plant/north-star-office.png" target="_blank" rel="noreferrer"><img src="/design/reviews/floor-plant/north-star-office.png" alt="North-star HappyMachines office scene" /></a><span>Use the floor plants at the office edges to judge canopy height, density, and scene scale.</span></aside>
    </div>
    <div className="hm-plant-review-toolbar">
      <div className="hm-view-tabs" role="tablist" aria-label="Plant review view">
        {(["sprite", "stage", "compare"] as const).map((item) => <AppButton key={item} role="tab" aria-selected={mode === item} className={mode === item ? "is-active" : ""} onClick={() => setMode(item)}>{item === "sprite" ? "Raw sprite" : item === "stage" ? "Complete plant" : "A/B/C compare"}</AppButton>)}
      </div>
      <div className="hm-review-options">
        {mode === "sprite" && <SelectField label="Nearest scale" value={pixelScale} onValueChange={(value) => setPixelScale(value as 1 | 4 | 8)} options={[{ value: 1, label: "Native 1×" }, { value: 4, label: "4× integer" }, { value: 8, label: "8× integer" }]} />}
        {mode === "stage" && <SelectField label="Lighting" value={lighting} onValueChange={(value) => onLightingChange(value as PlantLighting)} options={[{ value: "neutral", label: "Neutral inspection" }, { value: "production", label: "Production warm" }, { value: "dim", label: "Dim office" }]} />}
        {mode === "sprite" && <AppButton className="hm-small-action" onClick={downloadRawSprite}>Download selected sprite PNG</AppButton>}
        <span>{mode === "compare" ? "Same 96 × 135 frame · neutral display background" : mode === "sprite" && revision === "plant-floor-v02" ? "96 × 135 source pixels" : "1.52 world units high · floor pivot y=0"}</span>
      </div>
    </div>
    {mode === "sprite" && <div className="hm-plant-raw-grid">
      {revisions.map((item) => <AppButton key={item.id} className={`hm-plant-raw-card ${revision === item.id ? "is-selected" : ""}`} onClick={() => onRevisionChange(item.id)} aria-pressed={revision === item.id}>
        <span className="hm-plant-card-label">{item.label} <small>{item.source}</small></span>
        <span className="hm-plant-raw-image"><img src={item.url} width={96 * pixelScale} height={(item.id === "plant-floor-v02" ? 135 : 112) * pixelScale} style={{ width: 96 * pixelScale, height: (item.id === "plant-floor-v02" ? 135 : 112) * pixelScale, imageRendering: "pixelated" }} alt={`${item.label} at ${pixelScale}× nearest enlargement`} /></span>
        <small>{item.id === "plant-floor-v02" ? "96 × 135 layered sprite" : "96 × 112 comparison canvas"} · transparent background · {pixelScale}× nearest enlargement</small>
      </AppButton>)}
    </div>}
    {mode === "stage" && <div className="hm-plant-stage-review">
      <div className="hm-plant-revision-select" role="group" aria-label="Select plant revision">{revisions.map((item) => <AppButton key={item.id} className={revision === item.id ? "is-selected" : ""} onClick={() => onRevisionChange(item.id)} aria-pressed={revision === item.id}>{item.label}</AppButton>)}</div>
      <PlantReviewStage revision={revision} lighting={lighting} />
      <small>{lighting === "production" ? "Production light colors/intensities, tone mapping, alpha cutoff, and elevated office camera angle; camera distance is tightened to isolate the plant." : lighting === "dim" ? "Dim office light preset · same camera, floor, and cutout settings." : "Neutral inspection light · same camera, floor, and cutout settings."}</small>
    </div>}
    {mode === "compare" && <div className="hm-plant-abc-grid">{referenceTriptych.map((item) => <article key={item.label}>
      <strong>{item.label}</strong><small>{item.source}</small>
      <div className="hm-plant-abc-frame"><img src={item.url} alt={item.label} /></div>
    </article>)}</div>}
    <footer className="hm-plant-review-foot"><span>Material: lit alpha-tested cutout · α 0.2</span><span>Texture: sRGB · nearest min/mag · mipmaps off</span><span>Visible scene shadow follows sprite alpha · no baked floor shadow</span></footer>
  </section>;
}

function HD2DPlantStage({ lighting }: { lighting: "neutral" | "scene" }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let texture: THREE.Texture | null = null;
    let observer: ResizeObserver | null = null;
    let mesh: THREE.Mesh | null = null;
    let depthMaterial: THREE.Material | null = null;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#d9d2c5");
    // Keep the fixed-angle sprite nearly front-on so the WebGL previews match
    // the source PNG's apparent height while still revealing the ground plane.
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
    camera.position.set(0, 1.78, 2.66);
    camera.lookAt(0, 0.56, 0);
    const floorGeometry = new THREE.PlaneGeometry(3.4, 3.4);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: lighting === "scene" ? 0x9b755a : 0xd9d2c5, roughness: 1 });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.015;
    floor.receiveShadow = true;
    scene.add(floor);
    const ambient = new THREE.HemisphereLight(0xf4ead9, 0x675244, lighting === "scene" ? 1.05 : 1.6);
    const key = new THREE.DirectionalLight(lighting === "scene" ? 0xffd3a0 : 0xffffff, lighting === "scene" ? 2.15 : 1.25);
    key.position.set(-2.8, 6, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = -2; key.shadow.camera.right = 2;
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    scene.add(ambient, key);
    const render = () => {
      if (!renderer || disposed) return;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    void loadHD2DTexture("floor-plant-01").then((loaded) => {
      if (disposed) { loaded.dispose(); return; }
      texture = loaded;
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "low-power" });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = lighting === "scene" ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = lighting === "scene" ? 1.05 : 1;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      element.appendChild(renderer.domElement);
      mesh = HD2DProp(scene, "floor-plant-01", loaded, [0, 0, 0], 1.52,
        { lighting: lighting === "scene" ? "scene" : "neutral", castShadow: true });
      depthMaterial = mesh.customDepthMaterial ?? null;
      observer = new ResizeObserver(render);
      observer.observe(element);
      render();
    }).catch((error: unknown) => {
      if (!disposed) console.error("Unable to load authored HD-2D proof asset", error);
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      if (mesh) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.customDepthMaterial?.dispose(); scene.remove(mesh); }
      texture?.dispose();
      floorGeometry.dispose(); floorMaterial.dispose(); ambient.dispose(); key.dispose();
      renderer?.dispose(); renderer?.domElement.remove();
    };
  }, [lighting]);
  return <div ref={host} className="hm-hd2d-stage" aria-label={`Authored floor plant rendered with ${lighting} lighting`} />;
}

function HD2DPlantProof() {
  const asset = HD2D_ASSETS["floor-plant-01"];
  return <section className="hm-plant-review hm-hd2d-proof" aria-label="Authored floor plant HD-2D proof">
    <header className="hm-plant-review-heading">
      <div><span className="hm-eyebrow">HD-2D PIPELINE · PROOF OF CONCEPT</span><h2>Floor plant 01</h2>
        <p>One untouched extracted PNG shown directly and through the shared world-sprite primitive.</p></div>
      <span className="hm-review-status">PRODUCTION SCENE UNCHANGED</span>
    </header>
    <div className="hm-hd2d-comparison">
      <article><strong>A · Original PNG</strong><small>{asset.width} × {asset.height} · native pixels</small>
        <div className="hm-hd2d-source"><img src={asset.src} width={asset.width} height={asset.height} alt="Authored floor plant 01 source PNG" /></div>
      </article>
      <article><strong>B · Neutral WebGL</strong><small>Unlit source colors · nearest sampling</small><HD2DPlantStage lighting="neutral" /></article>
      <article><strong>C · Office-lit WebGL</strong><small>Warm key light · alpha-tested shadow caster</small><HD2DPlantStage lighting="scene" /></article>
    </div>
    <footer className="hm-plant-review-foot"><span>Source PNG and manifest preserved in public/assets/hd2d/happymachines-assets</span>
      <span>Native 94 × 130 texture · sRGB · nearest min/mag · mipmaps off · binary alpha</span>
      <span>World height 1.52 · manifest ground anchor · one plane</span></footer>
  </section>;
}

function Workbench() {
  const [activeGroup, setActiveGroup] = useState<string>("All assets");
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<PixelAssetId>("plant-floor");
  const [variant, setVariant] = useState(0);
  const [view, setView] = useState<View>("plant-review");
  const [background, setBackground] = useState<Background>("checker");
  const [cameraMode, setCameraMode] = useState<CameraMode>("isometric");
  const [zoom, setZoom] = useState(5.6);
  const [pixelScale, setPixelScale] = useState(6);
  const [exposure, setExposure] = useState(1.05);
  const [lighting, setLighting] = useState(true);
  const [shadows, setShadows] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const [composition, setComposition] = useState<PixelAssetId[]>(defaultComposition);
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);
  const [orbit, setOrbit] = useState({ yaw: 0, pitch: 0 });
  const [plantRevision, setPlantRevision] = useState<PlantRevision>("plant-floor-v02");
  const [plantLighting, setPlantLighting] = useState<PlantLighting>("neutral");
  const active = getPixelAssetDefinition(activeId);
  const animation = useMemo(() => activeId === "agent" ? createPixelAssetAnimation("agent", variant) : [], [activeId, variant]);
  const texture = useMemo(() => activeId === "agent" ? animation[frame % Math.max(1, animation.length)] : createPixelAsset(activeId, variant), [activeId, variant, animation, frame]);
  const alternate = useMemo(() => createPixelAsset(activeId, (variant + 1) % active.variants), [activeId, variant, active]);
  const compositionTextures = useMemo(() => composition.map((id) => createPixelAsset(id)), [composition]);
  const filtered = PIXEL_ASSET_REGISTRY.filter((entry) =>
    (activeGroup === "All assets" || entry.group === activeGroup) &&
    `${entry.name} ${entry.group} ${entry.description} ${entry.id}`.toLowerCase().includes(query.toLowerCase()));
  const textureUrl = spriteUrl(texture);
  const alternateUrl = spriteUrl(alternate);

  useEffect(() => {
    setVariant(0); setFrame(0);
  }, [activeId]);
  useEffect(() => {
    if (!playing || activeId !== "agent") return;
    const timer = window.setInterval(() => setFrame((value) => value + 1), 220);
    return () => window.clearInterval(timer);
  }, [playing, activeId]);
  useEffect(() => () => alternate.dispose(), [alternate]);
  useEffect(() => {
    if (activeId === "agent") return;
    return () => texture.dispose();
  }, [texture, activeId]);
  useEffect(() => () => animation.forEach((map) => map.dispose()), [animation]);
  useEffect(() => () => compositionTextures.forEach((map) => map.dispose()), [compositionTextures]);
  useEffect(() => {
    if (!dragPoint) return;
    const move = (event: PointerEvent) => {
      if (event.buttons === 0) { setDragPoint(null); return; }
      setOrbit((value) => ({
        yaw: value.yaw + (event.clientX - dragPoint.x) * 0.008,
        pitch: Math.max(-0.4, Math.min(0.55, value.pitch - (event.clientY - dragPoint.y) * 0.006)),
      }));
      setDragPoint({ x: event.clientX, y: event.clientY });
    };
    const up = () => setDragPoint(null);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [dragPoint]);

  const selectAsset = (id: PixelAssetId) => { setActiveId(id); setView(id === "plant-floor" ? "plant-review" : "sprite"); };
  const toggleComposition = (id: PixelAssetId) => setComposition((items) =>
    items.includes(id) ? items.filter((item) => item !== id) : [...items, id].slice(-7));
  const stageClass = `hm-preview-stage hm-bg-${background}`;
  const sourceWidth = activeId === "plant-floor" ? HD2D_ASSETS["floor-plant-01"].width : active.width;
  const sourceHeight = activeId === "plant-floor" ? HD2D_ASSETS["floor-plant-01"].height : active.height;
  const currentImage = <img className="hm-pixel-image" src={activeId === "plant-floor" ? HD2D_ASSETS["floor-plant-01"].src : textureUrl} alt={`${active.name} at ${sourceWidth} by ${sourceHeight} pixels`} style={{ width: sourceWidth * pixelScale, height: sourceHeight * pixelScale }} />;
  const dragStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragPoint({ x: event.clientX, y: event.clientY });
  };

  return <main className="hm-design" data-active-asset={activeId}>
    <header className="hm-design-header">
      <a className="hm-brand" href="/" aria-label="Return to HappyMachines office"><img src="/brand/happymachines-icon-light.svg" alt="" /><span>HAPPY<span className="hm-brand-star">&gt;_*</span>MACHINES</span></a>
      <div className="hm-header-copy"><span className="hm-eyebrow">INTERNAL TOOL · VISUAL SYSTEM</span><h1>Asset workbench</h1></div>
      <div className="hm-build-badge"><i /> Shared production assets <span>{PIXEL_ASSET_REGISTRY.length} registered</span></div>
    </header>
    <div className="hm-workbench-layout">
      <aside className="hm-library">
        <div className="hm-library-head"><div><span className="hm-eyebrow">LIBRARY</span><h2>Environment assets</h2></div><span className="hm-count">{filtered.length}</span></div>
        <label className="hm-search"><span>⌕</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search sprites" aria-label="Search sprites" /></label>
        <nav className="hm-groups" aria-label="Asset categories">{groups.map((group) => <AppButton key={group} className={activeGroup === group ? "is-active" : ""} onClick={() => setActiveGroup(group)}>{group}<span>{group === "All assets" ? PIXEL_ASSET_REGISTRY.length : PIXEL_ASSET_REGISTRY.filter((entry) => entry.group === group).length}</span></AppButton>)}</nav>
        <div className="hm-asset-list">{filtered.map((entry) => <article key={entry.id} className={`hm-asset-row ${activeId === entry.id ? "is-selected" : ""}`}>
          <AppButton className="hm-asset-select" onClick={() => selectAsset(entry.id)} aria-current={activeId === entry.id}>
            <span className="hm-thumb-wrap"><AssetThumb entry={entry} /></span>
            <span className="hm-asset-name"><strong>{entry.id === "plant-floor" ? "Floor plant 01" : entry.name}</strong><small>{entry.id === "plant-floor" ? "94 × 130 · Plants" : `${entry.width} × ${entry.height} · ${entry.group}`}</small></span>
          </AppButton>
          <AppButton className={`hm-compose-add ${composition.includes(entry.id) ? "is-added" : ""}`} title={composition.includes(entry.id) ? "Remove from composition" : "Add to composition"} aria-label={composition.includes(entry.id) ? `Remove ${entry.name} from composition` : `Add ${entry.name} to composition`} onClick={() => toggleComposition(entry.id)}>{composition.includes(entry.id) ? "✓" : "+"}</AppButton>
        </article>)}</div>
        <div className="hm-library-footer"><span className="hm-live-dot" /> Changes appear in the shared asset source</div>
      </aside>
      <section className="hm-inspector">
        <div className="hm-asset-titlebar">
          <div className="hm-asset-heading"><span className="hm-eyebrow">{active.group.toUpperCase()} / {activeId === "plant-floor" ? "AUTHORED PNG · HD-2D" : active.implementation.toUpperCase()}</span><h2>{activeId === "plant-floor" ? "Floor plant 01" : active.name}</h2><p>{activeId === "plant-floor" ? "Approved extracted sprite with its original PNG and manifest preserved." : active.description}</p></div>
          {activeId !== "plant-floor" && <div className="hm-variant"><SelectField label="Variant" value={variant} onValueChange={(value) => { setVariant(value); setFrame(0); }} options={Array.from({ length: active.variants }, (_, i) => ({ value: i, label: `Variant ${String(i + 1).padStart(2, "0")}` }))} /></div>}
        </div>
        <div className="hm-toolbar">
          <div className="hm-view-tabs" role="tablist" aria-label="Preview mode">{(["sprite", "stage", "compare", "compose", ...(activeId === "plant-floor" ? ["plant-review" as const] : [])] as const).map((mode) => <AppButton key={mode} role="tab" aria-selected={view === mode} className={view === mode ? "is-active" : ""} onClick={() => setView(mode)}>{mode === "sprite" ? "2D sprite" : mode === "stage" ? "3D stage" : mode === "compare" ? "Compare" : mode === "compose" ? "Composition" : "HD-2D proof"}</AppButton>)}</div>
          {activeId !== "plant-floor" && <div className="hm-toolbar-meta"><span>{active.width} × {active.height} px</span><code>NEAREST / NO MIPMAP</code></div>}
        </div>
        {view === "plant-review" ? <HD2DPlantProof /> : <div className={stageClass}>
          {view === "sprite" && <div className="hm-sprite-view">{currentImage}<div className="hm-image-caption">Original sprite · {active.width} × {active.height} px</div></div>}
          {view === "stage" && <ThreePreview textures={[texture]} assetIds={[activeId]} background={background} cameraMode={cameraMode} zoom={zoom} exposure={exposure} lighting={lighting} shadows={shadows} orbit={orbit} onDragStart={dragStart} />}
          {view === "compare" && <div className="hm-compare-view"><div className="hm-compare-card"><span>SELECTED · VARIANT {variant + 1}</span>{currentImage}</div><div className="hm-compare-divider"><span>VS</span></div><div className="hm-compare-card"><span>ALTERNATE · VARIANT {(variant + 1) % active.variants + 1}</span><img className="hm-pixel-image" src={alternateUrl} alt="Alternate variant" style={{ width: active.width * pixelScale, height: active.height * pixelScale }} /></div></div>}
          {view === "compose" && <div className="hm-3d-view"><ThreePreview textures={compositionTextures} assetIds={composition} background="stage" cameraMode={cameraMode} zoom={zoom + Math.max(0, composition.length - 2) * 0.65} exposure={exposure} lighting={lighting} shadows={shadows} orbit={orbit} onDragStart={dragStart} /><div className="hm-compose-label">{composition.length} sprites · click + in the library to arrange a set</div></div>}
        </div>}
        <div className="hm-inspector-grid">
          <section className="hm-control-panel"><div className="hm-section-heading"><div><span className="hm-eyebrow">RENDER PREVIEW</span><h3>Inspection controls</h3></div><AppButton className="hm-small-action" onClick={() => { setBackground("checker"); setCameraMode("isometric"); setZoom(5.6); setExposure(1.05); setLighting(true); setShadows(true); }}>Reset</AppButton></div>
            <div className="hm-control-grid">
              <SelectField label="Background" value={background} onValueChange={(value) => setBackground(value as Background)} options={[{ value: "transparent", label: "Transparent" }, { value: "checker", label: "Checkerboard" }, { value: "cream", label: "Warm cream" }, { value: "charcoal", label: "Charcoal" }, { value: "stage", label: "Lit floor stage" }]} />
              <SelectField label="Camera" value={cameraMode} onValueChange={(value) => setCameraMode(value as CameraMode)} options={[{ value: "front", label: "Front" }, { value: "isometric", label: "Isometric" }, { value: "office", label: "Office view" }]} />
              <label className="hm-range">Pixel scale <span>{pixelScale}×</span><input type="range" min="3" max="12" value={pixelScale} onChange={(event) => setPixelScale(Number(event.target.value))} /></label>
              <label className="hm-range">3D zoom <span>{zoom.toFixed(1)}</span><input type="range" min="3.2" max="9" step="0.1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
              <label className="hm-range">Exposure <span>{exposure.toFixed(2)}</span><input type="range" min="0.45" max="1.8" step="0.05" value={exposure} onChange={(event) => setExposure(Number(event.target.value))} /></label>
              <div className="hm-toggles"><AppButton aria-pressed={lighting} onClick={() => setLighting(!lighting)}><i className={lighting ? "on" : ""} /> Lighting</AppButton><AppButton aria-pressed={shadows} onClick={() => setShadows(!shadows)}><i className={shadows ? "on" : ""} /> Shadows</AppButton>{activeId === "agent" && <AppButton aria-pressed={playing} onClick={() => setPlaying(!playing)}><i className={playing ? "on" : ""} /> {playing ? "Pause" : "Play"}</AppButton>}</div>
            </div>
          </section>
          <section className="hm-reference-panel"><div className="hm-section-heading"><div><span className="hm-eyebrow">ART DIRECTION</span><h3>Sprite sheet reference</h3></div><a href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer">Open ↗</a></div><a className="hm-reference-image" href="/design/sprite-sheet-reference.png" target="_blank" rel="noreferrer"><img src="/design/sprite-sheet-reference.png" alt="HappyMachines environment sprite sheet reference" /></a><p>Use the approved sheet to check pixel density, silhouette and palette consistency.</p></section>
        </div>
        <footer className="hm-source-footer"><span>SHARED SOURCE</span><code>agent-inc/game/asset-registry.ts</code><span className="hm-footer-sep">·</span><span>PRODUCTION PRIMITIVE</span><code>PixelArtProp</code></footer>
      </section>
    </div>
  </main>;
}

export function mountDesignWorkbench(root: HTMLElement) {
  document.documentElement.classList.add("hm-design-document");
  createRoot(root).render(<Workbench />);
}
