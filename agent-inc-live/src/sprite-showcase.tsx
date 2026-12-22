import { DeskSceneReview } from "./desk-scene-review";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { AppButton } from "./controls";
import { Input } from "./components/ui/input";
import { DEFAULT_CLASSIC_BOB_AMPLITUDE, DEFAULT_IDLE_SWAY_SPEED, DEFAULT_SEATED_BOB_AMPLITUDE,
  DEFAULT_SEATED_SWAY_AMPLITUDE, characterDefinitionById, loadCharacterDefinitionPack, type CharacterActivityMotion,
  type CharacterDefinition, type CharacterDefinitionPack } from "../../agent-inc/game/character-content";
import { loadAuthoredCharacterArt, type AuthoredCharacterArtDefinition } from "../../agent-inc/game/authored-character-art";
import { createWorld } from "../../agent-inc/game/world";
import { LIVE_OFFICE_ENVIRONMENT, workstationApproachPoint } from "../../agent-inc/game/environment-content";
import { DAY_LENGTH_SECONDS } from "../../agent-inc/game/lighting";
import type { WorldSceneState } from "../../agent-inc/game/scene-state";
import { approvedSpriteUrl, createPixelAsset, loadApprovedSpriteManifest, PIXEL_ASSET_REGISTRY,
  type ApprovedSpriteAsset, type PixelAssetDefinition, type PixelAssetId } from "../../agent-inc/game/asset-registry";
import "../sprite-showcase.css";

type GalleryMode = "proposed" | "current";
type ManifestAsset = ApprovedSpriteAsset;
type ReviewMetadata = ApprovedSpriteAsset;
type TemporarySprite = { name: string; url: string; width: number; height: number; bytes: number; file: File };
type CharacterReviewSheet = { assetId?: string; source?: string; grid: { frameWidth: number; frameHeight: number; columns: number; rows: number } };

const categories = ["All", "Plants", "Characters", "Workstations", "Desk accessories", "Furniture", "Books & storage", "Architecture", "Wall decor", "Other"];
const currentEntries = PIXEL_ASSET_REGISTRY;
const proposedToCurrent: Record<string, PixelAssetId> = {
  "floor-plant-01": "plant-floor", "desk-plant-01": "plant-desk", "monitor-front-01": "monitor-game",
  "modern-sleek-monitor-01": "monitor-live",
  "keyboard": "keyboard", "mouse": "mouse", "bookcase-tall": "bookcase", "poster-good-agents": "poster",
  "sofa-green": "sofa", "chair-front-01": "chair-full",
};
const currentToProposed: Record<string, string> = Object.fromEntries(
  Object.entries(proposedToCurrent).map(([proposed, current]) => [current, proposed]),
);

function canvasUrl(definition: PixelAssetDefinition): string {
  const texture = createPixelAsset(definition.id);
  const canvas = texture.image as HTMLCanvasElement;
  const url = canvas.toDataURL("image/png");
  texture.dispose();
  return url;
}

function labelFromId(id: string): string {
  return id.replace(/-\d+$/, "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function imageBase64(bytes: ArrayBuffer): string {
  const values = new Uint8Array(bytes);
  let binary = "";
  for (let offset = 0; offset < values.length; offset += 0x8000) {
    binary += String.fromCharCode(...values.subarray(offset, Math.min(offset + 0x8000, values.length)));
  }
  return btoa(binary);
}

const copperCardiganSceneArt: AuthoredCharacterArtDefinition = {
  render: { width: 0.95, height: 1.32, y: 0.67, z: 0 },
  idle: {
    source: "/assets/hd2d/happymachines-assets/candidates/characters/copper-idle-typing-review-01.png",
    grid: { frameWidth: 48, frameHeight: 48, columns: 9, rows: 4 },
    frames: {
      left: { row: 0, column: 3 },
      right: { row: 0, column: 1 },
      away: { row: 0, column: 2 },
    },
  },
  poseClips: {
    working: {
      left: { row: 3, columns: [1, 2, 3, 4, 5, 6, 7, 8], framesPerSecond: 8, loop: true },
      right: { row: 1, columns: [1, 2, 3, 4, 5, 6, 7, 8], framesPerSecond: 8, loop: true },
      away: { row: 2, columns: [1, 2, 3, 4, 5, 6, 7, 8], framesPerSecond: 8, loop: true },
    },
  },
  walking: {
    source: "/assets/hd2d/happymachines-assets/candidates/characters/copper-walk-directions-review-01.png",
    grid: { frameWidth: 48, frameHeight: 48, columns: 8, rows: 4 },
    rows: { left: 3, right: 1, away: 2 },
    columns: [0, 1, 2, 3, 4, 5, 6, 7], framesPerSecond: 10, loop: true,
  },
};

const celebrationReviewCandidates = {
  "teammate-copper-celebration-review-01": {
    appearance: "copper",
    source: "/assets/hd2d/happymachines-assets/candidates/characters/teammate-copper-celebration-review-01.png",
  },
  "teammate-mint-celebration-review-01": {
    appearance: "mint",
    source: "/assets/hd2d/happymachines-assets/candidates/characters/teammate-mint-celebration-review-01.png",
  },
  "teammate-lilac-celebration-review-01": {
    appearance: "lilac",
    source: "/assets/hd2d/happymachines-assets/candidates/characters/teammate-lilac-celebration-review-01.png",
  },
} as const;

function CharacterCelebrationSceneReview({ appearance, source }: {
  appearance: "copper" | "mint" | "lilac"; source: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [timeOfDay, setTimeOfDay] = useState<"morning" | "evening">("morning");
  const [facing, setFacing] = useState<"left" | "right" | "away">("right");
  const [closeView, setCloseView] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setError("");
    const position = { x: 0, z: 4.8 };
    const target = facing === "left" ? { x: -1.2, z: position.z } :
      facing === "away" ? { x: position.x, z: position.z - 1.2 } : { x: 1.2, z: position.z };
    const scene: WorldSceneState = {
      mode: "live", time: 0,
      agents: [{ id: 1, state: "walking", activity: "celebrating", ...position, target, route: [],
        workLeft: 0, workTotal: 0, visitedContext: false }],
      activeAgentSlots: [0], workflowIndicators: false,
    };
    const minute = timeOfDay === "morning" ? 9 * 60 : 18 * 60;
    scene.time = ((minute / 1440 - LIVE_OFFICE_ENVIRONMENT.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS;

    let world: ReturnType<typeof createWorld> | null = null;
    let frame = 0;
    let disposed = false;
    try {
      const base = LIVE_OFFICE_ENVIRONMENT;
      const environment = { ...base, camera: { ...base.camera, interaction: {
        ...base.camera.interaction,
        zoom: { ...base.camera.interaction.zoom, maximum: 3.5, focused: 3.2 },
        focus: { ...base.camera.interaction.focus, horizontalOffset: 0 },
      } } };
      world = createWorld(element, scene, environment, {
        onAgentHover: () => undefined, onAgentSelect: () => undefined,
        noticeActivityForStation: () => null,
      });
      world.capturePositions();
      const activeWorld = world;
      const character = characterDefinitionById(`happymachines.studio-${appearance}`);
      if (!character.spriteArt) throw new Error(`The approved ${appearance} character pack has no authored art.`);
      const art: AuthoredCharacterArtDefinition = {
        ...character.spriteArt,
        activityClips: {
          ...character.spriteArt.activityClips,
          celebrating: {
            source,
            grid: { frameWidth: 48, frameHeight: 48, columns: 5, rows: 3 },
            clips: {
              right: { row: 0, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
              away: { row: 1, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
              left: { row: 2, columns: [0, 1, 2, 3, 4], framesPerSecond: 8, loop: true, pingPong: true },
            },
          },
        },
      };
      void loadAuthoredCharacterArt(art).then((loadedArt) => {
        if (disposed) { loadedArt.dispose(); return; }
        activeWorld.setAgentCharacterArt(0, loadedArt);
        if (closeView) activeWorld.focusAgent(0);
        const draw = (time: number) => {
          if (disposed) return;
          try {
            activeWorld.capturePositions();
            activeWorld.render(time / 1000, 0, 1, true, false);
            frame = window.requestAnimationFrame(draw);
          } catch (cause) {
            disposed = true;
            window.cancelAnimationFrame(frame);
            activeWorld.dispose();
            setError(cause instanceof Error ? cause.message : "The celebration preview stopped.");
          }
        };
        frame = window.requestAnimationFrame(draw);
      }).catch((cause: unknown) => {
        if (disposed) return;
        world?.dispose();
        world = null;
        setError(cause instanceof Error ? cause.message : "The celebration preview could not load.");
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The celebration preview could not load.");
    }
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      world?.dispose();
    };
  }, [appearance, closeView, facing, source, timeOfDay]);

  const label = appearance[0].toUpperCase() + appearance.slice(1);
  return <section className="hm-character-scene-review" aria-label={`${label} celebration in the office scene`}>
    <header><div><strong>Celebration preview</strong><span>Actual office renderer · {label} · review only</span></div>
      <div className="hm-character-scene-times" aria-label="Preview lighting">
        <AppButton size="sm" variant={timeOfDay === "morning" ? "default" : "outline"} aria-pressed={timeOfDay === "morning"}
          onClick={() => setTimeOfDay("morning")}>Morning</AppButton>
        <AppButton size="sm" variant={timeOfDay === "evening" ? "default" : "outline"} aria-pressed={timeOfDay === "evening"}
          onClick={() => setTimeOfDay("evening")}>Evening</AppButton>
      </div>
    </header>
    <div className="hm-character-scene-times px-3" aria-label="Celebration preview controls">
      {(["left", "right", "away"] as const).map(direction =>
        <AppButton key={direction} size="sm" variant={facing === direction ? "secondary" : "outline"} aria-pressed={facing === direction}
          onClick={() => setFacing(direction)}>{direction === "away" ? "Facing away" : `Facing ${direction}`}</AppButton>)}
      <AppButton size="sm" variant="outline" aria-pressed={closeView}
        onClick={() => setCloseView(value => !value)}>{closeView ? "Full room" : "Close view"}</AppButton>
    </div>
    {error ? <p className="hm-character-scene-error" role="status">Scene preview unavailable: {error}</p> :
      <div ref={host} className="hm-character-scene-stage" aria-label={`Celebrating ${label}, facing ${facing}, in ${timeOfDay} light`} />}
  </section>;
}

function CharacterSceneReview() {
  const host = useRef<HTMLDivElement>(null);
  const [timeOfDay, setTimeOfDay] = useState<"morning" | "evening">("morning");
  const [motion, setMotion] = useState<"idle" | "walk" | "typing">("walk");
  const [closeView, setCloseView] = useState(true);
  const [candidate, setCandidate] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setError("");
    const startPosition = motion === "typing" ? workstationApproachPoint(LIVE_OFFICE_ENVIRONMENT.desks[0]) : { x: 0, z: 4.8 };
    const scene: WorldSceneState = {
      mode: "live", time: 0,
      agents: [{ id: 1, state: motion === "typing" ? "working" : "idle", ...startPosition, target: startPosition, route: [],
        workLeft: 0, workTotal: 0, visitedContext: false }],
      activeAgentSlots: [0], workflowIndicators: false,
    };
    let world: ReturnType<typeof createWorld> | null = null;
    let frame = 0;
    let disposed = false;
    const minute = timeOfDay === "morning" ? 9 * 60 : 18 * 60;
    scene.time = ((minute / 1440 - LIVE_OFFICE_ENVIRONMENT.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS;
    try {
      const base = LIVE_OFFICE_ENVIRONMENT;
      const environment = { ...base, camera: { ...base.camera, interaction: {
        ...base.camera.interaction,
        zoom: { ...base.camera.interaction.zoom, maximum: 3.5, focused: 3.2 },
        focus: { ...base.camera.interaction.focus, horizontalOffset: 0 },
      } } };
      world = createWorld(element, scene, environment, {
        onAgentHover: () => undefined, onAgentSelect: () => undefined,
        noticeActivityForStation: () => null,
      });
      world.capturePositions();
      const activeWorld = world;
      const artwork = candidate ? loadAuthoredCharacterArt(copperCardiganSceneArt) : Promise.resolve(null);
      void artwork.then((art) => {
        if (disposed) { art?.dispose(); return; }
        activeWorld.setAgentCharacterArt(0, art);
        if (closeView) activeWorld.focusAgent(0);
        let start: number | undefined;
        const draw = (time: number) => {
          if (disposed) return;
          try {
            start ??= time;
            const agent = scene.agents[0];
            const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (motion === "walk" && !reducedMotion) {
              // The front corridor is clear of desks. Move at a constant rate in both directions.
              const progress = ((time - start) / 1000 / 4) % 2;
              agent.x = -2 + (progress <= 1 ? progress : 2 - progress) * 4;
              agent.target = { x: progress < 1 ? 2.4 : -2.4, z: agent.z };
              agent.state = "walking";
            }
            activeWorld.capturePositions();
            activeWorld.render(time / 1000, 0, 1, true, false);
            frame = window.requestAnimationFrame(draw);
          } catch (cause) {
            disposed = true;
            window.cancelAnimationFrame(frame);
            activeWorld.dispose();
            const message = cause instanceof Error ? cause.message : "The character scene preview stopped.";
            setError(message);
          }
        };
        frame = window.requestAnimationFrame(draw);
      }).catch((cause: unknown) => {
        if (disposed) return;
        world?.dispose();
        world = null;
        setError(cause instanceof Error ? cause.message : "The character scene preview could not load.");
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The character scene preview could not load.");
    }
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      world?.dispose();
    };
  }, [timeOfDay, motion, candidate, closeView]);

  return <section className="hm-character-scene-review" aria-label="Copper cardigan candidate in the office scene">
    <header><div><strong>Room-scale preview</strong><span>Actual office renderer · approved studio character</span></div>
      <div className="hm-character-scene-times" aria-label="Preview lighting">
        <AppButton size="sm" variant={timeOfDay === "morning" ? "default" : "outline"} aria-pressed={timeOfDay === "morning"} onClick={() => setTimeOfDay("morning")}>Morning</AppButton>
        <AppButton size="sm" variant={timeOfDay === "evening" ? "default" : "outline"} aria-pressed={timeOfDay === "evening"} onClick={() => setTimeOfDay("evening")}>Evening</AppButton>
      </div>
    </header>
    <div className="hm-character-scene-times px-3">
      <AppButton size="sm" variant={candidate ? "default" : "outline"} aria-pressed={candidate} onClick={() => setCandidate(true)}>PixelLab artwork</AppButton>
      <AppButton size="sm" variant={!candidate ? "default" : "outline"} aria-pressed={!candidate} onClick={() => setCandidate(false)}>Current art</AppButton>
      {(["idle", "walk", "typing"] as const).map(mode =>
        <AppButton key={mode} size="sm" variant={motion === mode ? "secondary" : "outline"} aria-pressed={motion === mode}
          onClick={() => setMotion(mode)}>{mode === "idle" ? "Idle" : mode === "walk" ? "Walking" : "Typing"}</AppButton>)}
      <AppButton size="sm" variant="outline" aria-pressed={closeView} onClick={() => setCloseView(value => !value)}>{closeView ? "Full room" : "Close view"}</AppButton>
    </div>
    {error ? <p className="hm-character-scene-error" role="status">Scene preview unavailable: {error}</p> :
      <div ref={host} className="hm-character-scene-stage" aria-label={`Candidate shown in the office in ${timeOfDay} light`} />}
  </section>;
}

function categoryFor(asset: ApprovedSpriteAsset): string {
  const folder = asset.file.replace(/^candidates\//, "").split("/")[0];
  const map: Record<string, string> = {
    plants: "Plants", characters: "Characters", computers: "Workstations", furniture: "Furniture",
    props: "Desk accessories", books: "Books & storage", architecture: "Architecture", surfaces: "Other",
    lighting: "Other", decor: "Wall decor", composites: "Workstations", shadows: "Other", branding: "Other",
  };
  return map[folder] ?? "Props";
}

const spriteFacings = ["left", "right", "away"] as const;
type SpriteFacing = typeof spriteFacings[number];
type IdleFacingMap = Record<SpriteFacing, number>;
type WalkingTuning = { rows: Record<SpriteFacing, number>; frames: number; framesPerSecond: number; loop: boolean };
type ActivityMotionState = keyof CharacterActivityMotion;
type IdleMotionTuning = NonNullable<CharacterDefinition["idle"]>;
type CharacterTuningDraft = { version: 1; idleFacingMap: IdleFacingMap; walking: WalkingTuning;
  activityMotion: CharacterActivityMotion; idleMotion: IdleMotionTuning };
const characterTuningDraftKey = "happymachines.sprite-review.character-tuning.v1";
const defaultIdleFacingMap: IdleFacingMap = { left: 0, right: 1, away: 2 };
const defaultWalkingTuning: WalkingTuning = { rows: { left: 3, right: 1, away: 2 }, frames: 6, framesPerSecond: 8, loop: true };
const defaultActivityMotion: CharacterActivityMotion = {
  thinking: { bobAmplitude: 0.018, swayAmplitude: 0.012, speed: 1.15, tiltAmplitude: 0.006 },
  working: { bobAmplitude: 0.01, swayAmplitude: 0.006, speed: 1.55, tiltAmplitude: 0.002 },
  blocked: { bobAmplitude: 0, swayAmplitude: 0.008, speed: 0.72, tiltAmplitude: 0.022 },
  celebrating: { bobAmplitude: 0.09, speed: 6.5 },
};
const defaultIdleMotion: IdleMotionTuning = { bobAmplitude: 0.025, swayAmplitude: 0.01, speed: 1.4,
  classicBobAmplitude: DEFAULT_CLASSIC_BOB_AMPLITUDE, seatedBobAmplitude: DEFAULT_SEATED_BOB_AMPLITUDE,
  seatedSwayAmplitude: DEFAULT_SEATED_SWAY_AMPLITUDE, swaySpeed: DEFAULT_IDLE_SWAY_SPEED };

function loadCharacterTuningDraft(): CharacterTuningDraft {
  const fallback = (): CharacterTuningDraft => ({ version: 1,
    idleFacingMap: { ...defaultIdleFacingMap },
    walking: { ...defaultWalkingTuning, rows: { ...defaultWalkingTuning.rows } },
    activityMotion: Object.fromEntries(Object.entries(defaultActivityMotion).map(([state, values]) => [state, { ...values }])) as CharacterActivityMotion,
    idleMotion: { ...defaultIdleMotion },
  });
  try {
    const raw = window.localStorage.getItem(characterTuningDraftKey);
    if (!raw || raw.length > 16_384) return fallback();
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return fallback();
    const draft = value as Partial<CharacterTuningDraft>;
    const idle = draft.idleFacingMap;
    const walking = draft.walking;
    const motion = draft.activityMotion;
    const idleMotion = { ...defaultIdleMotion, ...draft.idleMotion };
    const validIdle = idle && spriteFacings.every(facing => Number.isInteger(idle[facing]) && idle[facing] >= 0 && idle[facing] < 8);
    const validWalk = walking && walking.rows && spriteFacings.every(facing => Number.isInteger(walking.rows[facing]) && walking.rows[facing] >= 0 && walking.rows[facing] < 4) &&
      Number.isInteger(walking.frames) && walking.frames >= 2 && walking.frames <= 6 &&
      Number.isFinite(walking.framesPerSecond) && walking.framesPerSecond >= 1 && walking.framesPerSecond <= 16 && typeof walking.loop === "boolean";
    const validMotion = motion && (["thinking", "working", "blocked"] as const).every(state => {
      const item = motion[state];
      return item && Number.isFinite(item.bobAmplitude) && item.bobAmplitude >= 0 && item.bobAmplitude <= 0.08 &&
        Number.isFinite(item.swayAmplitude) && item.swayAmplitude >= 0 && item.swayAmplitude <= 0.05 &&
        Number.isFinite(item.speed) && item.speed >= 0 && item.speed <= 3 &&
        Number.isFinite(item.tiltAmplitude) && item.tiltAmplitude >= 0 && item.tiltAmplitude <= 0.04;
    }) && (!motion.celebrating || Number.isFinite(motion.celebrating.bobAmplitude) &&
      motion.celebrating.bobAmplitude >= 0 && motion.celebrating.bobAmplitude <= 0.2 &&
      Number.isFinite(motion.celebrating.speed) && motion.celebrating.speed >= 0 && motion.celebrating.speed <= 8);
    const validIdleMotion = Number.isFinite(idleMotion.bobAmplitude) && idleMotion.bobAmplitude >= 0 && idleMotion.bobAmplitude <= 0.2 &&
      Number.isFinite(idleMotion.swayAmplitude) && idleMotion.swayAmplitude >= 0 && idleMotion.swayAmplitude <= 0.15 &&
      Number.isFinite(idleMotion.speed) && idleMotion.speed >= 0 && idleMotion.speed <= 8 &&
      Number.isFinite(idleMotion.classicBobAmplitude) && idleMotion.classicBobAmplitude! >= 0 && idleMotion.classicBobAmplitude! <= 0.2 &&
      Number.isFinite(idleMotion.seatedBobAmplitude) && idleMotion.seatedBobAmplitude! >= 0 && idleMotion.seatedBobAmplitude! <= 0.2 &&
      Number.isFinite(idleMotion.seatedSwayAmplitude) && idleMotion.seatedSwayAmplitude! >= 0 && idleMotion.seatedSwayAmplitude! <= 0.15 &&
      Number.isFinite(idleMotion.swaySpeed) && idleMotion.swaySpeed! >= 0 && idleMotion.swaySpeed! <= 8;
    if (draft.version !== 1 || !validIdle || !validWalk || !validMotion || !validIdleMotion) return fallback();
    const activityMotion = Object.fromEntries((["thinking", "working", "blocked"] as const)
      .map(state => [state, { ...motion[state] }])) as Pick<CharacterActivityMotion, "thinking" | "working" | "blocked">;
    return { version: 1, idleFacingMap: { ...idle }, walking: { ...walking, rows: { ...walking.rows } },
      activityMotion: { ...activityMotion, celebrating: motion.celebrating ? { ...motion.celebrating } : undefined },
      idleMotion };
  } catch {
    return fallback();
  }
}

function ActivityMotionTuner({ motion, onChange }: {
  motion: CharacterActivityMotion; onChange: (next: CharacterActivityMotion) => void;
}) {
  const celebration = motion.celebrating ?? { bobAmplitude: 0.09, speed: 6.5 };
  const controls = [
    { key: "bobAmplitude", label: "Bob", max: 0.08, step: 0.002, suffix: "m" },
    { key: "swayAmplitude", label: "Sway", max: 0.05, step: 0.002, suffix: "m" },
    { key: "speed", label: "Speed", max: 3, step: 0.05, suffix: "×" },
    { key: "tiltAmplitude", label: "Tilt", max: 0.04, step: 0.001, suffix: "rad" },
  ] as const;
  return <section className="hm-clip-tuner" aria-label="Activity motion tuning">
    <div className="hm-clip-tuner-heading"><strong>Activity motion</strong>
      <small>Small body movement for real task phases. It changes only the character display, never the task.</small></div>
    {(["thinking", "working", "blocked"] as const).map((state) => <fieldset className="hm-activity-motion-state" key={state}>
      <legend>{state[0]!.toUpperCase() + state.slice(1)}</legend>
      {controls.map(({ key, label, max, step, suffix }) => <label className="hm-clip-tuner-control" key={key}>
        <span>{label}</span><strong>{motion[state][key]} {suffix}</strong>
        <input type="range" min="0" max={max} step={step} value={motion[state][key]}
          onChange={(event) => onChange({ ...motion, [state]: { ...motion[state], [key]: Number(event.target.value) } })} />
      </label>)}
    </fieldset>)}
    <fieldset className="hm-activity-motion-state">
      <legend>Celebrating</legend>
      <label className="hm-clip-tuner-control"><span>Bounce</span><strong>{celebration.bobAmplitude} m</strong>
        <input type="range" min="0" max="0.2" step="0.002" value={celebration.bobAmplitude}
          onChange={(event) => onChange({ ...motion, celebrating: { ...celebration, bobAmplitude: Number(event.target.value) } })} />
      </label>
      <label className="hm-clip-tuner-control"><span>Speed</span><strong>{celebration.speed} ×</strong>
        <input type="range" min="0" max="8" step="0.05" value={celebration.speed}
          onChange={(event) => onChange({ ...motion, celebrating: { ...celebration, speed: Number(event.target.value) } })} />
      </label>
    </fieldset>
  </section>;
}

function IdleMotionTuner({ motion, onChange }: { motion: IdleMotionTuning; onChange: (next: IdleMotionTuning) => void }) {
  const controls = [
    { key: "bobAmplitude", label: "Standing bob", max: 0.2, step: 0.002, suffix: "m" },
    { key: "swayAmplitude", label: "Standing sway", max: 0.15, step: 0.002, suffix: "rad" },
    { key: "classicBobAmplitude", label: "Classic-scene bob", max: 0.2, step: 0.002, suffix: "m" },
    { key: "seatedBobAmplitude", label: "Seated bob", max: 0.2, step: 0.002, suffix: "m" },
    { key: "seatedSwayAmplitude", label: "Seated sway", max: 0.15, step: 0.002, suffix: "rad" },
    { key: "speed", label: "Bob speed", max: 8, step: 0.05, suffix: "×" },
    { key: "swaySpeed", label: "Sway speed", max: 8, step: 0.05, suffix: "×" },
  ] as const;
  return <section className="hm-clip-tuner" aria-label="Idle motion tuning">
    <div className="hm-clip-tuner-heading"><strong>Idle motion</strong>
      <small>Adjust how this character settles while standing or seated. Motion respects reduced-motion settings.</small></div>
    <fieldset className="hm-activity-motion-state hm-idle-motion-controls">
      <legend>Posture</legend>
      {controls.map(({ key, label, max, step, suffix }) => <label className="hm-clip-tuner-control" key={key}>
        <span>{label}</span><strong>{motion[key] ?? 0} {suffix}</strong>
        <input type="range" min="0" max={max} step={step} value={motion[key] ?? 0}
          onChange={(event) => onChange({ ...motion, [key]: Number(event.target.value) })} />
      </label>)}
    </fieldset>
  </section>;
}

function useCopySnippet(snippet: string) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch { setCopied(false); }
  };
  return { copied, copy };
}

/** Maps the still views in the review idle atlas to the three facings used by the engine. */
function IdleAtlasMapper({ source, columns, onChange }: {
  source: string; columns: IdleFacingMap; onChange: (next: IdleFacingMap) => void;
}) {
  const snippet = useMemo(() => JSON.stringify({
    grid: { frameWidth: 68, frameHeight: 68, columns: 8, rows: 1 },
    frames: Object.fromEntries(spriteFacings.map((facing) => [facing, { row: 0, column: columns[facing] }])),
  }, null, 2), [columns]);
  const { copied, copy } = useCopySnippet(snippet);

  const frameStyle = (column: number): CSSProperties => ({
    backgroundImage: `url("${source}")`,
    backgroundPosition: `${(column / 7) * 100}% 0`,
  });

  return <section className="hm-clip-tuner" aria-label="Idle facing mapper">
    <div className="hm-clip-tuner-heading"><strong>Idle facing mapper</strong>
      <small>Choose which still view the engine uses for each facing.</small></div>
    <div className="hm-idle-frame-grid" aria-label="Eight idle views">
      {Array.from({ length: 8 }, (_, column) => <span className="hm-clip-tuner-frame" key={column}
        role="img" aria-label={`Idle view ${column + 1}`} style={frameStyle(column)} />)}
    </div>
    {spriteFacings.map((facing) => <label className="hm-clip-tuner-control" key={facing}>
      <span>{facing === "away" ? "Away" : facing === "left" ? "Left" : "Right"} view</span>
      <select value={columns[facing]} onChange={(event) => onChange({ ...columns, [facing]: Number(event.target.value) })}>
        {Array.from({ length: 8 }, (_, column) => <option key={column} value={column}>View {column + 1}</option>)}
      </select>
    </label>)}
    <small className="hm-clip-tuner-note">The view labels start at 1; copied sprite coordinates start at 0.</small>
    <pre className="hm-clip-tuner-config">{snippet}</pre>
    <AppButton size="sm" variant="outline" onClick={copy}>{copied ? "Copied" : "Copy facing map"}</AppButton>
    <small className="hm-clip-tuner-note">Review only. The atlas has no approved facing map, so these selections are intentionally editable.</small>
  </section>;
}

/** Tunes an actual looping walk sequence and emits the authored walking-sheet fields. */
function WalkingClipTuner({ source, tuning, onChange }: {
  source: string; tuning: WalkingTuning; onChange: (next: WalkingTuning) => void;
}) {
  const [facing, setFacing] = useState<SpriteFacing>("right");
  const [frame, setFrame] = useState(0);
  const { rows, frames, framesPerSecond, loop } = tuning;
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    setFrame(0);
    if (reducedMotion) return;
    const timer = window.setInterval(() => setFrame((current) => current + 1 < frames ? current + 1 : loop ? 0 : current), 1000 / framesPerSecond);
    return () => window.clearInterval(timer);
  }, [facing, frames, framesPerSecond, loop, reducedMotion]);

  const snippet = useMemo(() => JSON.stringify({
    grid: { frameWidth: 68, frameHeight: 68, columns: 6, rows: 4 },
    rows,
    columns: Array.from({ length: frames }, (_, index) => index),
    framesPerSecond,
    loop,
  }, null, 2), [frames, framesPerSecond, loop, rows]);
  const { copied, copy } = useCopySnippet(snippet);
  const style: CSSProperties = {
    width: 68, height: 68,
    backgroundImage: `url("${source}")`, backgroundSize: "408px 272px",
    backgroundPosition: `-${frame * 68}px -${rows[facing] * 68}px`,
  };

  return <section className="hm-clip-tuner" aria-label="Walking animation clip tuner">
    <div className="hm-clip-tuner-preview">
      <span className="hm-clip-tuner-frame" role="img" aria-label={`Walking frame ${frame + 1} of ${frames}`} style={style} />
      <div><strong>Walking clip tuner</strong><small>{reducedMotion ? "Preview paused for reduced motion" : `${frames} frames · ${framesPerSecond} fps`}</small></div>
    </div>
    <label className="hm-clip-tuner-control">Preview facing
      <select value={facing} onChange={(event) => setFacing(event.target.value as SpriteFacing)}>
        {spriteFacings.map((item) => <option value={item} key={item}>{item[0].toUpperCase() + item.slice(1)} · row {rows[item] + 1}</option>)}
      </select>
    </label>
    <div className="hm-clip-tuner-row-map">{spriteFacings.map((item) => <label key={item}>{item[0].toUpperCase() + item.slice(1)} row
      <select value={rows[item]} onChange={(event) => onChange({ ...tuning, rows: { ...rows, [item]: Number(event.target.value) } })}>
        {[0, 1, 2, 3].map((row) => <option value={row} key={row}>Row {row + 1}</option>)}
      </select>
    </label>)}</div>
    <small className="hm-clip-tuner-note">The row labels start at 1; copied sprite coordinates start at 0.</small>
    <label className="hm-clip-tuner-control">Frames <strong>{frames}</strong>
      <input type="range" min="2" max="6" step="1" value={frames} onChange={(event) => onChange({ ...tuning, frames: Number(event.target.value) })} />
    </label>
    <label className="hm-clip-tuner-control">Speed <strong>{framesPerSecond} fps</strong>
      <input type="range" min="1" max="16" step="1" value={framesPerSecond} onChange={(event) => onChange({ ...tuning, framesPerSecond: Number(event.target.value) })} />
    </label>
    <label className="hm-clip-tuner-loop"><input type="checkbox" checked={loop} onChange={(event) => onChange({ ...tuning, loop: event.target.checked })} /> Loop animation</label>
    <pre className="hm-clip-tuner-config">{snippet}</pre>
    <AppButton size="sm" variant="outline" onClick={copy}>{copied ? "Copied" : "Copy walking settings"}</AppButton>
    <small className="hm-clip-tuner-note">Review only. Row mapping and cadence stay editable until the sprite is approved for a character pack.</small>
  </section>;
}

/** Previews the exact authored facing map and walking clip without registering it in the live renderer. */
function CharacterMotionPreview({ character, idleSource, walkingSource }: {
  character: CharacterDefinition; idleSource: string; walkingSource?: string;
}) {
  const art = character.spriteArt!;
  const walking = art.walking;
  const [facing, setFacing] = useState<SpriteFacing>("right");
  const [frame, setFrame] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    setFrame(0);
    if (!walking || reducedMotion || walking.columns.length < 2) return;
    const timer = window.setInterval(() => setFrame(current => {
      const next = current + 1;
      return next < walking.columns.length ? next : walking.loop ? 0 : current;
    }), 1000 / walking.framesPerSecond);
    return () => window.clearInterval(timer);
  }, [walking, facing, reducedMotion]);

  const scale = Math.max(2, Math.min(5, Math.floor(150 / Math.max(character.frame.width, character.frame.height))));
  const spriteFrameStyle = (source: string, grid: CharacterReviewSheet["grid"], row: number, column: number): CSSProperties => ({
    width: character.frame.width * scale,
    height: character.frame.height * scale,
    backgroundImage: `url("${source}")`,
    backgroundSize: `${grid.columns * grid.frameWidth * scale}px ${grid.rows * grid.frameHeight * scale}px`,
    backgroundPosition: `-${column * grid.frameWidth * scale}px -${row * grid.frameHeight * scale}px`,
    imageRendering: "pixelated",
  });
  const idlePose = character.activityPoses.idle.standing;
  const idleFrame = art.idle.poses?.[idlePose]?.[facing] ?? art.idle.frames[facing];
  const walkingColumn = walking?.columns[frame] ?? walking?.columns[0] ?? 0;

  return <section className="hm-character-motion-preview" aria-label={`${character.id} motion preview`}>
    <div className="hm-character-motion-heading">
      <div><strong>{walking ? "Motion preview" : "Standing-only preview"}</strong><small>{walking
        ? reducedMotion ? "Animation paused by reduced-motion preference" : `${walking.columns.length} frames · ${walking.framesPerSecond} fps`
        : "Static standing frame is reused for movement and unsupported poses"}</small></div>
      <label>Facing<select value={facing} onChange={event => { setFacing(event.target.value as SpriteFacing); setFrame(0); }}>
        {spriteFacings.map(direction => <option value={direction} key={direction}>{direction === "away" ? "Away" : direction[0]!.toUpperCase() + direction.slice(1)}</option>)}
      </select></label>
    </div>
    <div className="hm-character-motion-stage">
      <figure><div className="hm-character-motion-frame" role="img" aria-label={`${idlePose} pose facing ${facing}`}
        style={spriteFrameStyle(idleSource, art.idle.grid, idleFrame.row, idleFrame.column)} /><figcaption>Standing idle</figcaption></figure>
      {walking && walkingSource && <figure><div className="hm-character-motion-frame" role="img" aria-label={`Walking frame ${frame + 1} facing ${facing}`}
        style={spriteFrameStyle(walkingSource, walking.grid, walking.rows[facing], walkingColumn)} /><figcaption>Walking</figcaption></figure>}
    </div>
  </section>;
}

function Showcase() {
  const [savedTuningDraft] = useState(loadCharacterTuningDraft);
  const [assets, setAssets] = useState<ApprovedSpriteAsset[]>([]);
  const [mode, setMode] = useState<GalleryMode>("proposed");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("office-monstera-01");
  const [folioAnchor, setFolioAnchor] = useState<[number, number]>([13, 31]);
  const [anchorCopied, setAnchorCopied] = useState(false);
  const [genericAnchor, setGenericAnchor] = useState<[number, number]>([0, 0]);
  const [genericApprovalCopied, setGenericApprovalCopied] = useState(false);
  const [idleFacingMap, setIdleFacingMap] = useState<IdleFacingMap>(savedTuningDraft.idleFacingMap);
  const [walkingTuning, setWalkingTuning] = useState<WalkingTuning>(savedTuningDraft.walking);
  const [activityMotion, setActivityMotion] = useState<CharacterActivityMotion>(savedTuningDraft.activityMotion);
  const [idleMotion, setIdleMotion] = useState<IdleMotionTuning>(savedTuningDraft.idleMotion);
  const [tuningSaveAvailable, setTuningSaveAvailable] = useState(true);
  const [characterDraftError, setCharacterDraftError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [temporarySprite, setTemporarySprite] = useState<TemporarySprite | null>(null);
  const [temporarySpriteError, setTemporarySpriteError] = useState("");
  const [candidateId, setCandidateId] = useState("");
  const [candidateCategory, setCandidateCategory] = useState("other");
  const [candidateTool, setCandidateTool] = useState<"" | "pxl" | "Pixel Lab">("");
  const [candidateParameters, setCandidateParameters] = useState("");
  const [candidatePrompt, setCandidatePrompt] = useState("");
  const [candidateJobId, setCandidateJobId] = useState("");
  const [candidateExportError, setCandidateExportError] = useState("");
  const [reviewPack, setReviewPack] = useState<CharacterDefinitionPack | null>(null);
  const [reviewPackError, setReviewPackError] = useState("");
  const localPreviewGeneration = useRef(0);

  useEffect(() => {
    let active = true;
    loadApprovedSpriteManifest().then((manifest) => {
      if (active) setAssets(manifest);
    }).catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "Sprite library could not be loaded."); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (temporarySprite) URL.revokeObjectURL(temporarySprite.url);
  }, [temporarySprite?.url]);
  useEffect(() => () => { localPreviewGeneration.current += 1; }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(characterTuningDraftKey, JSON.stringify({ version: 1, idleFacingMap,
        walking: walkingTuning, activityMotion, idleMotion } satisfies CharacterTuningDraft));
      setTuningSaveAvailable(true);
    } catch {
      setTuningSaveAvailable(false);
    }
  }, [activityMotion, idleFacingMap, idleMotion, walkingTuning]);

  const previewLocalSprite = (file?: File) => {
    const generation = ++localPreviewGeneration.current;
    setTemporarySpriteError("");
    if (!file) return;
    if (file.type !== "image/png") {
      setTemporarySpriteError("Choose a PNG file to keep the pixel edges crisp.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setTemporarySpriteError("This preview is limited to PNG files under 12 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (generation !== localPreviewGeneration.current) {
        URL.revokeObjectURL(url);
        return;
      }
      if (image.naturalWidth > 4096 || image.naturalHeight > 4096) {
        URL.revokeObjectURL(url);
        setTemporarySpriteError("This preview is limited to images no larger than 4096 × 4096 pixels.");
        return;
      }
      setTemporarySprite({ name: file.name, url, width: image.naturalWidth, height: image.naturalHeight, bytes: file.size, file });
      setCandidateId(file.name.replace(/\.png$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "new-sprite");
      setCandidateParameters("");
      setCandidatePrompt("");
      setCandidateJobId("");
      setCandidateExportError("");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (generation !== localPreviewGeneration.current) return;
      setTemporarySpriteError("That PNG could not be opened as an image.");
    };
    image.src = url;
  };

  const downloadCandidateBundle = async () => {
    if (!temporarySprite) return;
    setCandidateExportError("");
    try {
      const bundle = { version: 1, asset: { id: candidateId, category: candidateCategory, tool: candidateTool,
        parameters: candidateParameters, prompt: candidatePrompt,
        ...(candidateTool === "Pixel Lab" ? { jobId: candidateJobId } : {}) },
        imageBase64: imageBase64(await temporarySprite.file.arrayBuffer()) };
      const blob = new Blob([JSON.stringify(bundle)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${candidateId || "sprite-candidate"}.review-candidate.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setCandidateExportError(error instanceof Error ? error.message : "Candidate bundle could not be prepared.");
    }
  };

  const loadReviewPack = async (file?: File) => {
    setReviewPackError("");
    setReviewPack(null);
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setReviewPackError("Choose a character pack JSON file smaller than 1 MB.");
      return;
    }
    try {
      const pack = loadCharacterDefinitionPack(JSON.parse(await file.text()));
      if (pack.reviewOnly !== true) {
        throw new RangeError("Only review-only character packs can be opened here. Live character packs cannot be previewed or changed.");
      }
      const resolveSheet = (sheet: CharacterReviewSheet) => {
        const asset = sheet.assetId
          ? assets.find(candidate => candidate.id === sheet.assetId)
          : sheet.source?.startsWith("/assets/hd2d/happymachines-assets/")
            ? assets.find(candidate => `/assets/hd2d/happymachines-assets/${candidate.file}` === sheet.source)
            : undefined;
        if (!asset || asset.category !== "characters" || asset.width !== sheet.grid.frameWidth * sheet.grid.columns ||
            asset.height !== sheet.grid.frameHeight * sheet.grid.rows) {
          throw new RangeError(`Character sheet ${sheet.assetId ?? sheet.source ?? "(missing source)"} is not a matching reviewed character asset.`);
        }
        return asset;
      };
      for (const character of pack.characters) {
        if (!character.spriteArt) throw new RangeError(`Character ${character.id} has no authored sprite sheets to preview.`);
        resolveSheet(character.spriteArt.idle);
        if (character.spriteArt.walking) resolveSheet(character.spriteArt.walking);
        else if (character.spriteArt.staticFallback !== "standing") {
          throw new RangeError(`Character ${character.id} has no walking sheet or declared standing fallback.`);
        }
      }
      setReviewPack(pack);
    } catch (error) {
      setReviewPackError(error instanceof Error ? error.message : "That character pack could not be validated.");
    }
  };

  const reviewSheetAsset = (sheet: CharacterReviewSheet) =>
    sheet.assetId ? assets.find(asset => asset.id === sheet.assetId) :
      assets.find(asset => `/assets/hd2d/happymachines-assets/${asset.file}` === sheet.source);

  const currentImageUrls = useMemo<Map<string, string>>(() => new Map(currentEntries.map((entry) => [entry.id, canvasUrl(entry)])), []);
  const visibleItems = useMemo(() => {
    const items = mode === "proposed" ? assets : currentEntries;
    return items.filter((item) => {
      const itemCategory = mode === "proposed" ? categoryFor(item as ManifestAsset) : (item as PixelAssetDefinition).group;
      const name = mode === "proposed" ? labelFromId(item.id) : (item as PixelAssetDefinition).name;
      return (category === "All" || itemCategory.toLowerCase() === category.toLowerCase()) &&
        name.toLowerCase().includes(query.trim().toLowerCase());
    });
  }, [assets, category, currentEntries, mode, query]);

  const selectedProposal = mode === "proposed" ? assets.find((asset) => asset.id === selectedId) :
    assets.find((asset) => asset.id === currentToProposed[selectedId]);
  const selectedCurrent = mode === "current" ? currentEntries.find((entry) => entry.id === selectedId) :
    currentEntries.find((entry) => entry.id === proposedToCurrent[selectedId]);
  const selectedProposalName = selectedProposal ? labelFromId(selectedProposal.id) : "";
  const selectedCharacterReview = selectedProposal?.category === "characters" &&
    (selectedProposal.sceneEligible !== true || selectedProposal.sceneBehavior === "character-sheet");
  const selectedFolioReview = selectedProposal?.id === "task-folio-review-01";
  const selectedGeneralCandidate = !!selectedProposal && selectedProposal.sceneEligible !== true &&
    !selectedCharacterReview && !selectedFolioReview;
  useEffect(() => {
    if (!selectedGeneralCandidate || !selectedProposal) return;
    const anchor = selectedProposal.anchorPixels;
    setGenericAnchor(anchor ? [Number(anchor[0]) || 0, Number(anchor[1]) || 0] :
      [Math.floor(selectedProposal.width / 2), selectedProposal.height]);
    setGenericApprovalCopied(false);
  }, [selectedGeneralCandidate, selectedProposal?.id]);
  useEffect(() => {
    if (!selectedFolioReview || !selectedProposal) return;
    const anchor = (selectedProposal as ReviewMetadata).anchorPixels ?? [0, 0];
    setFolioAnchor([Number(anchor[0]) || 0, Number(anchor[1]) || 0]);
    setAnchorCopied(false);
  }, [selectedFolioReview, selectedProposal?.id]);
  const characterReviewAssets = selectedCharacterReview
    ? assets.filter((asset) => asset.category === "characters" && (asset.sceneEligible !== true || asset.sceneBehavior === "character-sheet"))
      .sort((left, right) => left.id.localeCompare(right.id))
    : [];
  const downloadCharacterDraft = () => {
    const idleAsset = characterReviewAssets.find(asset => asset.id === "mara-idle-directions-review-01");
    const walkingAsset = characterReviewAssets.find(asset => asset.id === "mara-walk-directions-review-01");
    if (!idleAsset || !walkingAsset) {
      setCharacterDraftError("The idle and walking review sheets must both be available before exporting this draft.");
      return;
    }
    setCharacterDraftError("");
    try {
      const pack = loadCharacterDefinitionPack({
        id: "happymachines.mara-review-01",
        version: 1,
        reviewOnly: true,
        characters: [{
          id: "happymachines.mara-review-01",
          version: 1,
          frame: { width: 68, height: 68 },
          render: { width: 0.95, height: 1.32, y: 0.67, z: 0 },
          facings: ["left", "right", "away"],
          poses: ["idle", "stepA", "stepB", "working", "coffee", "sitting"],
          activityPoses: { idle: { standing: "idle", seated: "sitting" }, working: "working", moving: "walking" },
          clips: { walking: { frames: ["stepA", "stepB"], framesPerSecond: walkingTuning.framesPerSecond, loop: walkingTuning.loop } },
          activityMotion,
          idle: idleMotion,
          spriteArt: {
            render: { width: 0.95, height: 1.32, y: 0.67, z: 0 },
            idle: {
              source: `/assets/hd2d/happymachines-assets/${idleAsset.file}`,
              grid: { frameWidth: 68, frameHeight: 68, columns: 8, rows: 1 },
              frames: Object.fromEntries(spriteFacings.map(facing => [facing, { row: 0, column: idleFacingMap[facing] }])),
            },
            walking: {
              source: `/assets/hd2d/happymachines-assets/${walkingAsset.file}`,
              grid: { frameWidth: 68, frameHeight: 68, columns: 6, rows: 4 },
              rows: walkingTuning.rows,
              columns: Array.from({ length: walkingTuning.frames }, (_, index) => index),
              framesPerSecond: walkingTuning.framesPerSecond,
              loop: walkingTuning.loop,
            },
          },
        }],
      });
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "happymachines.mara-review-01.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setCharacterDraftError("");
    } catch (error) {
      setCharacterDraftError(error instanceof Error ? error.message : "The character pack draft could not be validated.");
    }
  };

  const selectItem = (item: ApprovedSpriteAsset | PixelAssetDefinition) => setSelectedId(item.id);
  const itemName = (item: ApprovedSpriteAsset | PixelAssetDefinition) => mode === "proposed"
    ? labelFromId(item.id) : (item as PixelAssetDefinition).name;
  const itemUrl = (item: ApprovedSpriteAsset | PixelAssetDefinition) => mode === "proposed"
    ? approvedSpriteUrl(item as ApprovedSpriteAsset) : currentImageUrls.get(item.id) ?? "";
  const itemDimensions = (item: ApprovedSpriteAsset | PixelAssetDefinition) => `${item.width} × ${item.height}`;
  const candidateMetadataReady = /^[a-z0-9][a-z0-9-]*$/.test(candidateId) &&
    /^[a-z0-9][a-z0-9-]*$/.test(candidateCategory) && candidateParameters.trim().length > 0 &&
    candidatePrompt.trim().length > 0 && (candidateTool !== "Pixel Lab" || candidateJobId.trim().length > 0);

  return <main className="hm-showcase">
    <header className="hm-showcase-header">
      <a className="hm-showcase-brand" href="/" aria-label="Return to HappyMachines office"><img src="/brand/happymachines-horizontal-light.svg" alt="HappyMachines" /></a>
      <div className="hm-showcase-title"><span>ASSET LIBRARY</span><h1>Browse assets</h1></div>
      <nav className="hm-showcase-scene-links" aria-label="Scene preview">
        <a className="hm-back-office is-quiet" href="/workbench">Room workbench <span aria-hidden="true">↗</span></a>
        <a className="hm-back-office" href="/?assetMode=hd2d">HD-2D office <span aria-hidden="true">↗</span></a>
        <a className="hm-back-office is-quiet" href="/?assetMode=procedural">Compare procedural</a>
      </nav>
    </header>

    <section className="hm-showcase-controls" aria-label="Sprite library filters">
      <div className="hm-showcase-mode" role="tablist" aria-label="Asset version">
        <AppButton role="tab" variant={mode === "proposed" ? "default" : "outline"} aria-selected={mode === "proposed"} onClick={() => { setMode("proposed"); setCategory("All"); setSelectedId("office-monstera-01"); }}>Proposed <span>{assets.length || "—"}</span></AppButton>
        <AppButton role="tab" variant={mode === "current" ? "default" : "outline"} aria-selected={mode === "current"} onClick={() => { setMode("current"); setCategory("All"); setSelectedId("plant-floor"); }}>Current <span>{currentEntries.length}</span></AppButton>
      </div>
      <label className="hm-showcase-search"><span aria-hidden="true">⌕</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a sprite" aria-label="Find a sprite" /></label>
      <div className="hm-showcase-categories" aria-label="Sprite categories">
        {categories.map((item) => <AppButton key={item} variant={category === item ? "secondary" : "ghost"} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</AppButton>)}
      </div>
      <details className="hm-showcase-tools">
        <summary>Review or import assets</summary>
        <div className="hm-showcase-local-preview">
        <label>Preview a local PNG<Input type="file" accept="image/png,.png" aria-label="Choose a PNG to preview locally"
          onChange={(event) => previewLocalSprite(event.currentTarget.files?.[0])} /></label>
        <span>Temporary preview only · never added to the office or asset catalog</span>
        {temporarySpriteError && <span role="alert">{temporarySpriteError}</span>}
        <label>Review a character pack<Input type="file" accept="application/json,.json" aria-label="Choose a review-only character pack JSON"
          disabled={!assets.length} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void loadReviewPack(file);
          }} /></label>
        <span>Validation and preview only · never added to the live office</span>
        {reviewPackError && <span role="alert">{reviewPackError}</span>}
        {reviewPack && <AppButton size="sm" variant="outline" onClick={() => setReviewPack(null)}>Clear pack preview</AppButton>}
        </div>
      </details>
    </section>

    <div className="hm-showcase-layout">
      <section className="hm-showcase-gallery" aria-label={`${mode} sprites`}>
        <div className="hm-showcase-section-title"><h2>{mode === "proposed" ? "Proposed assets" : "Current assets"}</h2><span>{visibleItems.length} sprites</span></div>
        {loadError && mode === "proposed" ? <p className="hm-showcase-empty">{loadError}</p> : visibleItems.length === 0 ? <p className="hm-showcase-empty">No sprites match this filter.</p> :
          <div className="hm-showcase-grid">{visibleItems.map((item) => {
            const selected = item.id === selectedId;
            const name = itemName(item);
            const isCurrent = mode === "current";
            return <button type="button" key={item.id} className={`hm-sprite-card ${selected ? "is-selected" : ""}`} aria-pressed={selected} onClick={() => selectItem(item)}>
              <span className="hm-sprite-card-image"><img src={itemUrl(item)} alt="" loading="lazy" /></span>
              <span className="hm-sprite-card-meta"><strong>{name}</strong><small>{itemDimensions(item)} px · {isCurrent ? "Current" : (item as ManifestAsset).sceneEligible === true ? "Approved" : "Proposed"}</small></span>
            </button>;
          })}</div>}
      </section>

      <aside className="hm-showcase-detail" aria-label="Selected sprite north star and recreation">
        <div className="hm-showcase-detail-heading"><div><span>{reviewPack ? "CHARACTER PACK REVIEW" : temporarySprite ? "LOCAL PREVIEW" : selectedGeneralCandidate ? "SPRITE REVIEW" : "ASSET RECREATION"}</span><h2>{reviewPack?.id || temporarySprite?.name || selectedProposalName || selectedCurrent?.name || "Choose a sprite"}</h2></div>
          {(temporarySprite || selectedProposal) && <span className="hm-showcase-dimensions">{temporarySprite
            ? `${temporarySprite.width} × ${temporarySprite.height} px` : `${selectedProposal!.width} × ${selectedProposal!.height} px`}</span>}
        </div>
        {reviewPack ? <section className="hm-character-pack-import" aria-label="Imported character pack review">
          <div className="hm-character-review-notice"><strong>Validated review-only pack · not in the live office</strong>
            <span>{reviewPack.id} · {reviewPack.characters.length} character{reviewPack.characters.length === 1 ? "" : "s"}. The pack remains temporary in this browser tab.</span></div>
          <div className="hm-character-pack-import-list">{reviewPack.characters.map(character => {
            const art = character.spriteArt!;
            const idle = reviewSheetAsset(art.idle)!;
            const walking = art.walking ? reviewSheetAsset(art.walking) : undefined;
            return <article className="hm-character-review-card is-sprite-sheet" key={character.id}>
              <header><strong>{character.id}</strong><span>{character.frame.width} × {character.frame.height} px frames</span></header>
              <div className="hm-character-pack-sheet-grid">
                <figure><img src={approvedSpriteUrl(idle)} alt={`${character.id} idle sheet`} /><figcaption>Idle · {art.idle.grid.columns} × {art.idle.grid.rows} frames</figcaption></figure>
                {walking && art.walking && <figure><img src={approvedSpriteUrl(walking)} alt={`${character.id} walking sheet`} />
                  <figcaption>Walking · {art.walking.grid.columns} × {art.walking.grid.rows} frames</figcaption></figure>}
              </div>
              <CharacterMotionPreview character={character} idleSource={approvedSpriteUrl(idle)}
                walkingSource={walking ? approvedSpriteUrl(walking) : undefined} />
              <small>{walking ? "Animation settings validated" : "Static standing fallback validated"} · review only</small>
            </article>;
          })}</div>
        </section> : temporarySprite ? <section className="hm-local-sprite-review" aria-label="Temporary local sprite preview">
          <div className="hm-character-review-notice"><strong>Temporary preview · not saved</strong>
            <span>This image stays in this browser tab until you download a review bundle. It is never approved or used in the live scene automatically.</span></div>
          <article className="hm-local-sprite-card">
            <header><strong>{temporarySprite.name}</strong><span>{(temporarySprite.bytes / 1024).toFixed(1)} KB</span></header>
            <div className="hm-candidate-bundle-form" aria-label="Review candidate details">
              <label>Asset ID<Input value={candidateId} onChange={event => setCandidateId(event.target.value)} autoComplete="off" maxLength={64} /></label>
              <label>Category ID<Input value={candidateCategory} onChange={event => setCandidateCategory(event.target.value)} autoComplete="off" maxLength={64} /></label>
              <label>Created with<select value={candidateTool} onChange={event => setCandidateTool(event.target.value as "" | "pxl" | "Pixel Lab")}>
                <option value="">Choose a tool…</option><option value="pxl">pxl</option><option value="Pixel Lab">Pixel Lab</option>
              </select></label>
              {candidateTool === "Pixel Lab" && <label>Generation job ID<Input value={candidateJobId} onChange={event => setCandidateJobId(event.target.value)} maxLength={256} /></label>}
              <label className="is-wide">Generation settings<Input value={candidateParameters} onChange={event => setCandidateParameters(event.target.value)} placeholder="Canvas size, palette, model settings…" maxLength={2048} /></label>
              <label className="is-wide">Exact prompt<textarea value={candidatePrompt} onChange={event => setCandidatePrompt(event.target.value)} rows={3} maxLength={8000} /></label>
              <div className="is-wide">
                <AppButton size="sm" onClick={() => void downloadCandidateBundle()} disabled={!candidateMetadataReady}>Download review bundle</AppButton>
                <p>Run <code>npm run world:asset-candidate -- --bundle &lt;file&gt;</code> in the project, then reload the app. It refreshes the review catalog automatically; the image stays out of rooms until separately approved.</p>
                {candidateExportError && <span role="alert">{candidateExportError}</span>}
              </div>
            </div>
            <div className="hm-local-sprite-previews">
              <figure><div className="hm-local-sprite-art is-native"><img src={temporarySprite.url} alt={`${temporarySprite.name} at its original size`} /></div><figcaption>Original size</figcaption></figure>
              <figure><div className="hm-local-sprite-art is-enlarged"><img src={temporarySprite.url} alt={`${temporarySprite.name} enlarged for pixel review`}
                style={{ width: `${temporarySprite.width * Math.max(1, Math.min(8, Math.floor(400 / Math.max(temporarySprite.width, temporarySprite.height))))}px`,
                  height: `${temporarySprite.height * Math.max(1, Math.min(8, Math.floor(400 / Math.max(temporarySprite.width, temporarySprite.height))))}px` }} /></div><figcaption>Enlarged with crisp pixels</figcaption></figure>
            </div>
            <footer><span>Use this view to inspect silhouette, palette, and transparency before staging art.</span>
              <AppButton size="sm" variant="outline" onClick={() => { localPreviewGeneration.current += 1; setTemporarySprite(null); setTemporarySpriteError(""); }}>Clear preview</AppButton></footer>
          </article>
        </section> : selectedProposal?.id.startsWith("studio-oak-desk-review-") && selectedProposal.sceneEligible === true ?
          <DeskSceneReview asset={selectedProposal} /> : selectedGeneralCandidate && selectedProposal ? <section className="hm-local-sprite-review" aria-label="Review-only sprite candidate">
          <div className="hm-character-review-notice"><strong>Review candidate · not in the live office</strong>
            <span>{selectedProposal.status ?? "This sprite is not approved for scene use."} Review the pixels, then choose where it touches the ground before allowing generic room placement.</span></div>
          {selectedProposal.id.startsWith("studio-oak-desk-review-") && <DeskSceneReview asset={selectedProposal} />}
          <article className="hm-local-sprite-card">
            <header><strong>{selectedProposalName}</strong><span>{selectedProposal.file}</span></header>
            <div className="hm-local-sprite-previews">
              <figure><div className="hm-local-sprite-art is-native"><img src={approvedSpriteUrl(selectedProposal)} alt={`${selectedProposalName} at original size`} /></div><figcaption>Original pixels</figcaption></figure>
              <figure><div className="hm-local-sprite-art is-enlarged"><button type="button" className="hm-review-anchor-target"
                aria-label={`Choose ground-contact point on ${selectedProposalName}`} onClick={event => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const x = Math.max(0, Math.min(selectedProposal.width, Math.round((event.clientX - rect.left) / rect.width * selectedProposal.width)));
                  const y = Math.max(0, Math.min(selectedProposal.height, Math.round((event.clientY - rect.top) / rect.height * selectedProposal.height)));
                  setGenericAnchor([x, y]);
                }} style={{ width: `${selectedProposal.width * Math.max(1, Math.min(8, Math.floor(400 / Math.max(selectedProposal.width, selectedProposal.height))))}px`,
                  height: `${selectedProposal.height * Math.max(1, Math.min(8, Math.floor(400 / Math.max(selectedProposal.width, selectedProposal.height))))}px` }}>
                <img src={approvedSpriteUrl(selectedProposal)} alt="" />
                <span className="hm-folio-anchor" style={{ left: `${genericAnchor[0] / selectedProposal.width * 100}%`,
                  top: `${genericAnchor[1] / selectedProposal.height * 100}%` }} />
              </button></div><figcaption>Click the ground-contact point · arrow keys below also work</figcaption></figure>
            </div>
            <div className="hm-folio-anchor-controls" aria-label="Choose generic sprite placement anchor">
              <label>X <output>{genericAnchor[0]} px</output><input type="range" min="0" max={selectedProposal.width} value={genericAnchor[0]}
                onChange={event => setGenericAnchor(([_, y]) => [Number(event.target.value), y])} /></label>
              <label>Y <output>{genericAnchor[1]} px</output><input type="range" min="0" max={selectedProposal.height} value={genericAnchor[1]}
                onChange={event => setGenericAnchor(([x]) => [x, Number(event.target.value)])} /></label>
              <AppButton size="sm" variant="outline" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(`npm run world:asset-approve -- --id ${selectedProposal.id} --anchor ${genericAnchor.join(",")}`);
                  setGenericApprovalCopied(true);
                  window.setTimeout(() => setGenericApprovalCopied(false), 1400);
                } catch { setGenericApprovalCopied(false); }
              }}>{genericApprovalCopied ? "Copied" : "Copy approval command"}</AppButton>
            </div>
            <dl className="hm-folio-review-metadata">
              <div><dt>Dimensions</dt><dd>{selectedProposal.width} × {selectedProposal.height} px</dd></div>
              <div><dt>Source</dt><dd>{selectedProposal.source ?? selectedProposal.provenance?.tool ?? "Not recorded"}</dd></div>
              <div><dt>Build notes</dt><dd>{selectedProposal.method ?? "Not recorded"}</dd></div>
              <div><dt>Anchor</dt><dd>{selectedProposal.anchorConvention ?? (selectedProposal.anchorPixels ? `${selectedProposal.anchorPixels[0]}, ${selectedProposal.anchorPixels[1]} px` : "Not set")}</dd></div>
              {selectedProposal.provenance && <>
                <div><dt>Tool settings</dt><dd>{selectedProposal.provenance.parameters}</dd></div>
                {selectedProposal.provenance.jobId && <div><dt>Generation ID</dt><dd>{selectedProposal.provenance.jobId}</dd></div>}
                <div><dt>Prompt</dt><dd>{selectedProposal.provenance.prompt}</dd></div>
                <div><dt>Created</dt><dd>{selectedProposal.provenance.createdAt}</dd></div>
              </>}
              {selectedProposal.sha256 && <div><dt>SHA-256</dt><dd><code>{selectedProposal.sha256}</code></dd></div>}
            </dl>
            <footer className="hm-candidate-approval-note">Approval enables generic room placement after the catalog rebuild. Character sheets and special scene behaviors stay on their dedicated review path.</footer>
          </article>
        </section> : selectedFolioReview && selectedProposal ? <section className="hm-folio-review" aria-label="Task folio art review">
          <div className="hm-character-review-notice"><strong>Review candidate · not in the live office</strong>
            <span>This desk prop is isolated for review. Its placement anchor is provisional, and no room uses it yet.</span></div>
          <article className="hm-folio-review-card">
            <header><div><strong>Task folio</strong><span>Pixel art · transparent PNG</span></div><span>{selectedProposal.width} × {selectedProposal.height} px</span></header>
            <div className="hm-folio-review-previews">
              <figure><div className="hm-folio-review-art is-native"><img src={approvedSpriteUrl(selectedProposal)} alt="Task folio at native pixel size" /></div><figcaption>Native pixels</figcaption></figure>
              <figure><div className="hm-folio-review-art is-scaled"><span className="hm-folio-scaled-sprite">
                <span className="hm-folio-anchor" style={{
                  left: `${(folioAnchor[0] / selectedProposal.width) * 100}%`,
                  top: `${(folioAnchor[1] / selectedProposal.height) * 100}%`,
                }} />
                <img src={approvedSpriteUrl(selectedProposal)} alt="Task folio enlarged with its provisional anchor marked" />
              </span></div><figcaption>Enlarged · anchor marked</figcaption></figure>
            </div>
            <div className="hm-folio-anchor-controls" aria-label="Tune folio placement anchor">
              <label>X <output>{folioAnchor[0]} px</output><input type="range" min="0" max={selectedProposal.width - 1} value={folioAnchor[0]}
                onChange={(event) => setFolioAnchor(([, y]) => [Number(event.target.value), y])} /></label>
              <label>Y <output>{folioAnchor[1]} px</output><input type="range" min="0" max={selectedProposal.height - 1} value={folioAnchor[1]}
                onChange={(event) => setFolioAnchor(([x]) => [x, Number(event.target.value)])} /></label>
              <AppButton size="sm" variant="outline" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(JSON.stringify({ anchorPixels: folioAnchor }, null, 2));
                  setAnchorCopied(true);
                  window.setTimeout(() => setAnchorCopied(false), 1400);
                } catch { setAnchorCopied(false); }
              }}>{anchorCopied ? "Copied" : "Copy anchor"}</AppButton>
            </div>
            <dl className="hm-folio-review-metadata">
              <div><dt>Status</dt><dd>{selectedProposal.status}</dd></div>
              <div><dt>Anchor</dt><dd>{(selectedProposal as ReviewMetadata).anchorConvention ?? "Not specified"}</dd></div>
              <div><dt>Made with</dt><dd>{(selectedProposal as ReviewMetadata).source ?? "Source not recorded"}</dd></div>
              <div><dt>Build notes</dt><dd>{(selectedProposal as ReviewMetadata).method ?? "No build notes recorded"}</dd></div>
            </dl>
          </article>
        </section> : selectedCharacterReview ? <section className="hm-character-review" aria-label="Character art review candidates">
          <div className="hm-character-review-notice"><strong>Character artwork</strong>
            <span>Approved sheets are available through character packs. Other exports remain available for comparison.</span></div>
          {characterReviewAssets.some(asset => asset.id === "teammate-copper-cardigan-8dir-review-01") && <CharacterSceneReview />}
          {selectedProposal && celebrationReviewCandidates[selectedProposal.id as keyof typeof celebrationReviewCandidates] &&
            <CharacterCelebrationSceneReview
              {...celebrationReviewCandidates[selectedProposal.id as keyof typeof celebrationReviewCandidates]} />}
          <div className="hm-character-review-grid">{characterReviewAssets.map((asset) => <article className={`hm-character-review-card ${asset.id.includes("directions-review") ? "is-sprite-sheet" : ""} ${asset.id.startsWith("mara-alternate-") ? "is-48px-character" : ""}`} key={asset.id}>
            <header><strong>{labelFromId(asset.id)}</strong><span>{asset.width} × {asset.height} px</span></header>
            <div className="hm-character-review-art"><img src={approvedSpriteUrl(asset)} alt={`${labelFromId(asset.id)} review candidate`} /></div>
            {asset.id.startsWith("mara-alternate-") && <small>48px static facing · no walk cycle · review only</small>}
            {asset.id === "mara-idle-directions-review-01" && <IdleAtlasMapper source={approvedSpriteUrl(asset)} columns={idleFacingMap} onChange={setIdleFacingMap} />}
            {(asset.id === "mara-walk-directions-review-01" || asset.id === "copper-walk-directions-review-01") && <div className="hm-walk-preview-grid" data-frames={asset.frameGrid?.columns} aria-label="Animated walking direction preview">{[
              ["South", 0], ["East", 1], ["North", 2], ["West", 3],
            ].map(([direction, row]) => <div className="hm-walk-preview" key={direction}>
              <span className="hm-walk-preview-frame" role="img" aria-label={`${direction} walk animation`} style={{
                "--walk-sheet": `url("${approvedSpriteUrl(asset)}")`, "--walk-row": `${Number(row) * 33.333333}%`,
              } as CSSProperties} />
              <small>{direction}</small>
            </div>)}</div>}
            {asset.id === "mara-walk-directions-review-01" && <WalkingClipTuner source={approvedSpriteUrl(asset)} tuning={walkingTuning} onChange={setWalkingTuning} />}
            <small>{asset.status}</small>
          </article>)}</div>
          {characterReviewAssets.some(asset => asset.id === "mara-idle-directions-review-01") &&
            characterReviewAssets.some(asset => asset.id === "mara-walk-directions-review-01") &&
            <div className="hm-character-review-export-wrap">
            <ActivityMotionTuner motion={activityMotion} onChange={setActivityMotion} />
            <IdleMotionTuner motion={idleMotion} onChange={setIdleMotion} />
            <small className={`hm-character-tuning-save ${tuningSaveAvailable ? "is-saved" : "is-unavailable"}`} role="status">
              {tuningSaveAvailable ? "Tuning changes save in this browser." : "Browser storage is unavailable; download the pack draft to keep these settings."}
            </small>
            <div className="hm-character-review-export">
              <div><strong>Character pack draft</strong><small>Includes your current facing, walk, idle, and activity-motion settings. It downloads a review-only JSON file and does not change the live office.</small></div>
              <AppButton size="sm" onClick={downloadCharacterDraft}>Download character pack draft</AppButton>
              {characterDraftError && <span role="alert">{characterDraftError}</span>}
            </div></div>}
        </section> : <div className="hm-showcase-comparison">
          <article className="hm-showcase-preview">
            <header><strong>NORTH STAR</strong><span>{selectedProposal ? "Supplied reference PNG" : "No reference PNG mapped"}</span></header>
            {selectedProposal ? <div className="hm-showcase-art"><img src={approvedSpriteUrl(selectedProposal)} alt={`${selectedProposalName}, north star reference`} /></div> :
              <div className="hm-showcase-empty-art"><span>REFERENCE</span><p>Select a proposed PNG to load its north star artwork.</p></div>}
          </article>
          <article className="hm-showcase-preview is-recreation">
            <header><strong>{selectedProposal?.id === "office-monstera-01" || selectedProposal?.id === "modern-sleek-monitor-01" ? "LIVE OFFICE SPRITE · V01" : "PIXELLAB RECREATION · V01"}</strong><span>{selectedProposal?.id === "office-monstera-01" ? "109 × 117 px · transparent PNG" : selectedProposal?.id === "modern-sleek-monitor-01" ? "48 × 48 px · transparent PNG" : selectedProposal?.id === "floor-plant-01" ? "148 × 270 px · transparent PNG" : "Recreation not started"}</span></header>
            {selectedProposal?.id === "office-monstera-01" || selectedProposal?.id === "modern-sleek-monitor-01" ? <div className="hm-showcase-art"><img src={approvedSpriteUrl(selectedProposal)} alt={`${selectedProposalName}, proposed sprite used in the live office`} /></div> :
              selectedProposal?.id === "floor-plant-01" ? <div className="hm-showcase-art"><img src="/design/reviews/floor-plant/pixellab-north-star-v01.png" alt="PixelLab recreation of the north-star floor plant" /></div> :
              <div className="hm-showcase-empty-art"><span>IN QUEUE</span><p>A PixelLab PNG recreation has not been made for this sprite yet.</p></div>}
          </article>
        </div>}
        <p className="hm-showcase-note">{selectedCharacterReview
          ? "Candidate artwork is shown at native pixels with nearest-neighbor scaling. The live office continues using its current procedural characters."
          : "The supplied north star stays unchanged. This PixelLab pass is a separate transparent PNG, scaled with nearest-neighbor pixels for review."}</p>
      </aside>
    </div>
  </main>;
}

export function mountSpriteShowcase(root: HTMLElement) {
  document.documentElement.classList.add("hm-showcase-document");
  createRoot(root).render(<Showcase />);
}
