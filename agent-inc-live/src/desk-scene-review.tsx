import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { AppButton } from "./controls";
import { approvedSpriteUrl, type ApprovedSpriteAsset } from "../../agent-inc/game/asset-registry";
import { LIVE_OFFICE_ENVIRONMENT, workstationApproachPoint } from "../../agent-inc/game/environment-content";
import { DAY_LENGTH_SECONDS } from "../../agent-inc/game/lighting";
import { normalizeSpriteTexture } from "../../agent-inc/game/sprite-normalization";
import type { WorldSceneState } from "../../agent-inc/game/scene-state";
import { createWorld, type World } from "../../agent-inc/game/world";

function visibleBounds(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable for sprite bounds inspection.");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  let left = image.width, top = image.height, right = 0, bottom = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (data[(y * image.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left || bottom <= top) throw new Error("The sprite has no visible pixels.");
  return { left, top, right, bottom };
}

export function DeskSceneReview({ asset }: { asset: ApprovedSpriteAsset }) {
  const host = useRef<HTMLDivElement>(null);
  const [candidate, setCandidate] = useState(true);
  const [fit, setFit] = useState<"width" | "height">("width");
  const [evening, setEvening] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [error, setError] = useState("");
  const [dimensions, setDimensions] = useState("");
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setError("");
    setDimensions("");
    const base = LIVE_OFFICE_ENVIRONMENT;
    const environment = { ...base, defaultDeskCount: isolated ? 1 : base.defaultDeskCount, camera: { ...base.camera, interaction: {
      ...base.camera.interaction,
      zoom: { ...base.camera.interaction.zoom, maximum: 3.5, focused: 3.2 },
      focus: { ...base.camera.interaction.focus, horizontalOffset: 0 },
    } } };
    const station = environment.desks[1];
    const approach = workstationApproachPoint(station);
    const time = (evening ? 18 : 9) / 24;
    const scene: WorldSceneState = {
      mode: "live", time: ((time - environment.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS,
      agents: [0, 1].map(id => ({ id, ...approach, target: approach, state: "idle", route: [], workLeft: 0, workTotal: 0, visitedContext: false })),
      activeAgentSlots: isolated ? [] : [1], workflowIndicators: false,
    };
    let world: World | undefined;
    let texture: THREE.Texture | undefined;
    let frame = 0;
    let disposed = false;
    void (async () => {
      const loaded = candidate ? normalizeSpriteTexture(await new THREE.TextureLoader().loadAsync(approvedSpriteUrl(asset))) : undefined;
      if (disposed) { loaded?.dispose(); return; }
      texture = loaded;
      const bounds = texture ? visibleBounds(texture.image as HTMLImageElement) : undefined;
      if (bounds) setDimensions(`${bounds.right - bounds.left} × ${bounds.bottom - bounds.top} visible pixels`);
      world = createWorld(element, scene, environment, {
        onAgentHover: () => undefined, onAgentSelect: () => undefined,
        noticeActivityForStation: () => null,
      }, texture && bounds ? { slot: station.slot, texture, bounds, fit } : undefined);
      world.capturePositions();
      if (isolated) world.focusZone(approach);
      else world.focusAgent(1);
      const draw = (time: number) => {
        if (disposed || !world) return;
        try {
          world.render(time / 1000, 0, 1, true, false);
          frame = requestAnimationFrame(draw);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "The review renderer stopped.");
        }
      };
      frame = requestAnimationFrame(draw);
    })().catch(cause => {
      if (!disposed) setError(cause instanceof Error ? cause.message : "The review scene could not load.");
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      if (world) world.dispose();
      else texture?.dispose();
    };
  }, [asset, candidate, evening, fit, isolated]);

  return <section className="hm-character-scene-review" aria-label="Desk candidate in the actual office renderer">
    <header><div><strong>Workstation fit</strong><span>Review the silhouette alongside the production monitor, chair and coworker.</span></div>
      <div className="hm-character-scene-times">
        <AppButton size="sm" variant={evening ? "outline" : "default"} onClick={() => setEvening(false)} aria-pressed={!evening}>Morning</AppButton>
        <AppButton size="sm" variant={evening ? "default" : "outline"} onClick={() => setEvening(true)} aria-pressed={evening}>Evening</AppButton>
      </div>
    </header>
    <div className="hm-character-scene-times px-3">
      <AppButton size="sm" variant={candidate ? "default" : "outline"} aria-pressed={candidate} onClick={() => setCandidate(true)}>Selected artwork</AppButton>
      <AppButton size="sm" variant={!candidate ? "default" : "outline"} aria-pressed={!candidate} onClick={() => setCandidate(false)}>Current desk</AppButton>
      <AppButton size="sm" variant={fit === "width" ? "secondary" : "outline"} disabled={!candidate} aria-pressed={fit === "width"} onClick={() => setFit("width")}>Fit width</AppButton>
      <AppButton size="sm" variant={fit === "height" ? "secondary" : "outline"} disabled={!candidate} aria-pressed={fit === "height"} onClick={() => setFit("height")}>Fit height</AppButton>
      <AppButton size="sm" variant={isolated ? "secondary" : "outline"} aria-pressed={isolated} onClick={() => setIsolated(value => !value)}>Isolate desks</AppButton>
    </div>
    {dimensions && <small className="px-3 text-muted-foreground">{dimensions} · sprite aspect ratio preserved</small>}
    {error ? <p className="hm-character-scene-error" role="alert">{error}</p> :
      <div ref={host} className="hm-character-scene-stage" aria-label="Live desk fit preview" />}
  </section>;
}
