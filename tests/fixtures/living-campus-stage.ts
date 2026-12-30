import { createLiveWorldScene } from "../../agent-inc-live/src/live-world-simulation";
import { LIVE_OFFICE_ENVIRONMENT, loadEnvironmentDefinition, workstationApproachPoint } from "../../agent-inc/game/environment-content";
import { routeThroughEnvironment } from "../../agent-inc/game/live-layout";
import { createWorld } from "../../agent-inc/game/world";
import { livingCampusDraft } from "./living-campus-draft";
import { campusSpatialProposal } from "./campus-spatial-proposals";
import { engineeringPavilionSlice } from "./engineering-pavilion-slice";
import campusContent from "../../agent-inc/game/environments/happymachines.campus.json";
import { withGroundedTransitionMarkers } from "./grounded-transition-markers";
import { characterDefinitionById } from "../../agent-inc/game/character-content";
import { loadAuthoredCharacterArt } from "../../agent-inc/game/authored-character-art";
import { openCourtTrial } from "./open-court-trial";
import { engineeringCourtStudy } from "./engineering-court-study";

declare global {
  interface Window {
    campusStage: {
      projectAgent: (index?: number) => { x: number; y: number } | null;
      projectDesk: (index?: number) => { x: number; y: number } | null;
      projectPoint: (x: number, y: number, z: number) => { x: number; y: number } | null;
      focusAgent: (index: number | null) => void;
      focusEngineering: () => void;
      focusEngineeringPoint: () => void;
      setTilt: (amount: number) => void;
      fitCampus: () => void;
      sampleRoute: (fraction: number) => void;
      sampleMarkerPass: (fraction: number) => void;
      sampleWorker: (index: number) => void;
      showSample: (show: boolean) => void;
      replaceWithTallArt: () => Promise<boolean>;
    };
  }
}

const parameters = new URLSearchParams(location.search);
const clock = Number(parameters.get("hour") ?? "16") / 24;
const proposal = parameters.get("proposal");
if (proposal && proposal !== "garden-court" && proposal !== "lantern-court" && proposal !== "pavilion-slice" &&
    proposal !== "actual-campus" && proposal !== "actual-baseline" && proposal !== "actual-ground-before") throw new Error("Unknown spatial proposal");
const draft = parameters.get("legacy") === "1" ? LIVE_OFFICE_ENVIRONMENT :
  proposal === "actual-campus" || proposal === "actual-baseline" || proposal === "actual-ground-before" ? loadEnvironmentDefinition(campusContent) :
    proposal === "pavilion-slice" ? engineeringPavilionSlice() :
    proposal === "garden-court" || proposal === "lantern-court" ? campusSpatialProposal(proposal) : livingCampusDraft();
if (proposal === "actual-baseline") {
  draft.rearTransitions = undefined;
  draft.wall.windowCenters = [...draft.wall.windowCenters, 6.4];
  draft.plants = draft.plants.map(plant => plant.id === "office-plant-window-right"
    ? { ...plant, position: { x: 6.6, z: -5.36 } } : plant);
}
if (proposal === "actual-ground-before") {
  draft.rearTransitions![0]!.ground = { minX: 5.4, maxX: 7.7, minZ: -9, maxZ: draft.room.back };
}
if (parameters.get("view") === "exterior") {
  draft.camera.position = [0, 18, -26];
}
const selectedDraft = parameters.get("court-study") === "1" ? engineeringCourtStudy(draft, parameters.get("review-footprints") === "1") :
  parameters.get("open-court-trial") === "1" ? openCourtTrial(draft) :
  parameters.get("grounded-markers") === "1" ? withGroundedTransitionMarkers(draft) : draft;
if (parameters.get("court-study") === "1" && parameters.get("exterior-lights") === "0") {
  selectedDraft.localLights = selectedDraft.localLights.filter(light => light.groundOwnerId === undefined);
}
const environment = parameters.get("neutral") === "1" ? {
  ...selectedDraft,
  daylight: selectedDraft.daylight.map(frame => ({
    ...frame, sun: 1.2, ambient: 1.2, lamp: 0.25, warmth: 0.15,
    sunColor: 0xffffff, skyColor: 0xffffff, bounceColor: 0xffffff,
  })),
} : selectedDraft;
if (proposal === "pavilion-slice" && parameters.get("roof") === "none") environment.spatialLayout!.overheads = [];
const scene = createLiveWorldScene(environment, clock);
const slot = 5;
const agent = scene.agents[slot]!;
const workstation = environment.desks.find(desk => desk.slot === slot)!;
const routeCase = parameters.get("candidate-route");
if (routeCase && routeCase !== "tree" && routeCase !== "screen") throw new Error("Unknown candidate route");
const destination = routeCase === "tree" ? { x: 7.55, z: -8.65 } :
  routeCase === "screen" ? { x: 6.3, z: -7.3 } : workstationApproachPoint(workstation);
const start = parameters.get("legacy") === "1" ? destination :
  routeCase === "tree" ? { x: 5.05, z: -8.65 } :
  routeCase === "screen" ? { x: 5.05, z: -8.65 } :
  parameters.get("wide-route") === "1" ? { x: 4.2, z: -8 } :
  parameters.get("transition-route") === "1" ? { x: 6.2, z: -7.3 } :
    proposal === "actual-campus" || proposal === "actual-baseline" || proposal === "actual-ground-before" ? environment.campus!.connectors[1]!.to : { x: 4.1, z: -1 };
const route = routeThroughEnvironment(start, destination, environment);
if (!route) throw new Error("The synthetic actor has no route to the engineering workstation.");
const points = [start, ...route, destination];
const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index]!.x, point.z - points[index]!.z));
const totalLength = lengths.reduce((sum, length) => sum + length, 0);
const stationary = parameters.get("motion") === "still";
const empty = parameters.get("empty") === "1";
Object.assign(agent, { ...start, state: stationary ? "working" : "walking", activity: "working", target: destination });
if (stationary) Object.assign(agent, destination);
const occupiedSlots = parameters.get("occupied") === "all" ? environment.desks.map(desk => desk.slot) :
  parameters.get("occupied") === "1" ? [5, 7, 9, 11, 13, 15] : [slot];
for (const index of occupiedSlots) {
  const worker = scene.agents[index]!;
  const desk = environment.desks.find(item => item.slot === index)!;
  const point = workstationApproachPoint(desk);
  if (index !== slot) Object.assign(worker, point, { state: "working", activity: "working", target: point });
}
scene.activeAgentSlots = empty ? [] : occupiedSlots;
const host = document.getElementById("stage");
if (!host) throw new Error("Synthetic stage is missing.");
const world = createWorld(host, scene, environment, {
  onAgentHover(index) { document.documentElement.dataset.hoveredAgent = index === null ? "" : String(index); },
  onAgentSelect(index) { document.documentElement.dataset.selectedAgent = String(index); },
  noticeActivityForStation: () => null,
});
let sampleSlot = slot;
function sampleRoute(fraction: number) {
  let remaining = Math.max(0, Math.min(1, fraction)) * totalLength;
  for (let index = 0; index < lengths.length; index++) {
    const length = lengths[index]!;
    if (remaining <= length || index === lengths.length - 1) {
      const ratio = length ? Math.min(1, remaining / length) : 1;
      const from = points[index]!, to = points[index + 1]!;
      Object.assign(agent, { x: from.x + (to.x - from.x) * ratio, z: from.z + (to.z - from.z) * ratio,
        state: "walking", target: to });
      break;
    }
    remaining -= length;
  }
  sampleSlot = slot;
  scene.activeAgentSlots = [slot];
  world.capturePositions();
}
function sampleWorker(index: number) {
  if (!occupiedSlots.includes(index)) throw new RangeError("Sample worker was not loaded");
  const desk = environment.desks.find(item => item.slot === index)!;
  const point = workstationApproachPoint(desk);
  Object.assign(scene.agents[index]!, point, { state: "working", activity: "working", target: point });
  sampleSlot = index;
  scene.activeAgentSlots = [index];
  world.capturePositions();
}
const engineeringBounds = environment.campus?.zones.find(zone => zone.id === "engineering-studio")?.bounds;
const engineeringCenter = engineeringBounds ? {
  x: (engineeringBounds.minX + engineeringBounds.maxX) / 2,
  z: (engineeringBounds.minZ + engineeringBounds.maxZ) / 2,
} : { x: 0, z: 6 };
window.campusStage = {
  projectAgent: index => world.projectAgent(index ?? slot),
  projectDesk: index => world.projectDesk(index ?? slot),
  projectPoint: (x, y, z) => world.projectWorldPoint(x, y, z),
  focusAgent: index => world.focusAgent(index),
  focusEngineering: () => world.focusZone(engineeringCenter, engineeringBounds),
  focusEngineeringPoint: () => world.focusZone(engineeringCenter),
  setTilt: amount => world.setCameraTilt(amount),
  fitCampus: () => world.fitCampus(),
  sampleRoute,
  sampleMarkerPass: fraction => {
    if (parameters.get("grounded-markers") !== "1" || !Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
      throw new RangeError("Marker passage sample requires a fraction between zero and one");
    }
    Object.assign(agent, { x: 6.3, z: -5.7 + fraction * .9, state: "walking", target: { x: 6.3, z: -4.8 } });
    sampleSlot = slot;
    scene.activeAgentSlots = [slot];
    world.capturePositions();
  },
  sampleWorker,
  showSample: show => { scene.activeAgentSlots = show ? [sampleSlot] : []; },
  replaceWithTallArt: async () => {
    const definition = characterDefinitionById("happymachines.studio-copper").spriteArt;
    if (!definition) throw new Error("Synthetic character art is missing");
    const replacement = await loadAuthoredCharacterArt(definition);
    replacement.render = { ...replacement.render, height: 3, y: 1.5 };
    world.setAgentCharacterArt(slot, replacement);
    return JSON.stringify(routeThroughEnvironment(start, destination, environment)) === JSON.stringify(route);
  },
};
async function startStage() {
  if (!empty) await Promise.all(occupiedSlots.map(index => world.setAgentCharacterDefinition(index, "happymachines.studio-copper")));
  world.setCameraTilt(Number(parameters.get("tilt") ?? "0"));
  if (parameters.get("view") === "individual") {
    world.focusAgent(slot);
    const canvas = host!.querySelector("canvas");
    if (!canvas) throw new Error("Synthetic stage canvas is missing.");
    for (let index = 0; index < 12; index++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -1, cancelable: true }));
    }
  } else if (parameters.get("view") === "exterior") {
    world.focusZone({ x: 6.3, z: -7.5 }, { minX: 3.8, maxX: 8.8, minZ: -9, maxZ: -6.4 });
  } else if (parameters.get("view") === "court") {
    world.focusZone({ x: 6.2, z: -3 }, { minX: 3.8, maxX: 8.8, minZ: -10.4, maxZ: 4.5 });
  } else if (parameters.get("view") === "court-detail") {
    world.focusZone({ x: 6.3, z: -8.1 }, { minX: 3.8, maxX: 8.8, minZ: -10.4, maxZ: -5.8 });
  } else if (parameters.get("view") === "engineering") window.campusStage.focusEngineering();
  else world.fitCampus();
  document.documentElement.dataset.ready = "true";
  const started = performance.now();
  function tick(now: number) {
    const elapsed = (now - started) / 1000;
    world.capturePositions();
    if (!stationary) {
      let remaining = Math.min(1, elapsed / 8) * totalLength;
      for (let index = 0; index < lengths.length; index++) {
        const length = lengths[index]!;
        if (remaining <= length || index === lengths.length - 1) {
          const ratio = length ? Math.min(1, remaining / length) : 1;
          const from = points[index]!, to = points[index + 1]!;
          agent.x = from.x + (to.x - from.x) * ratio;
          agent.z = from.z + (to.z - from.z) * ratio;
          agent.target = to;
          break;
        }
        remaining -= length;
      }
      if (elapsed >= 8) agent.state = "working";
    }
    world.render(elapsed, 0, 1, true);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  window.addEventListener("pagehide", () => world.dispose(), { once: true });
}
void startStage();
