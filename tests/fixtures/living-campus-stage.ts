import { createLiveWorldScene } from "../../agent-inc-live/src/live-world-simulation";
import { LIVE_OFFICE_ENVIRONMENT, workstationApproachPoint } from "../../agent-inc/game/environment-content";
import { routeThroughEnvironment } from "../../agent-inc/game/live-layout";
import { createWorld } from "../../agent-inc/game/world";
import { livingCampusDraft } from "./living-campus-draft";
import { campusSpatialProposal } from "./campus-spatial-proposals";
import { engineeringPavilionSlice } from "./engineering-pavilion-slice";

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
    };
  }
}

const parameters = new URLSearchParams(location.search);
const clock = Number(parameters.get("hour") ?? "16") / 24;
const proposal = parameters.get("proposal");
if (proposal && proposal !== "garden-court" && proposal !== "lantern-court" && proposal !== "pavilion-slice") throw new Error("Unknown spatial proposal");
const draft = parameters.get("legacy") === "1" ? LIVE_OFFICE_ENVIRONMENT :
  proposal === "pavilion-slice" ? engineeringPavilionSlice() :
    proposal === "garden-court" || proposal === "lantern-court" ? campusSpatialProposal(proposal) : livingCampusDraft();
const environment = parameters.get("neutral") === "1" ? {
  ...draft,
  daylight: draft.daylight.map(frame => ({
    ...frame, sun: 1.2, ambient: 1.2, lamp: 0.25, warmth: 0.15,
    sunColor: 0xffffff, skyColor: 0xffffff, bounceColor: 0xffffff,
  })),
} : draft;
const scene = createLiveWorldScene(environment, clock);
const slot = 5;
const agent = scene.agents[slot]!;
const workstation = environment.desks.find(desk => desk.slot === slot)!;
const destination = workstationApproachPoint(workstation);
const start = parameters.get("legacy") === "1" ? destination : { x: 4.1, z: -1 };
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
window.campusStage = {
  projectAgent: index => world.projectAgent(index ?? slot),
  projectDesk: index => world.projectDesk(index ?? slot),
  projectPoint: (x, y, z) => world.projectWorldPoint(x, y, z),
  focusAgent: index => world.focusAgent(index),
  focusEngineering: () => world.focusZone({ x: 0, z: 6 }, environment.campus!.zones.find(zone => zone.id === "engineering-studio")!.bounds),
  focusEngineeringPoint: () => world.focusZone({ x: 0, z: 6 }),
  setTilt: amount => world.setCameraTilt(amount),
  fitCampus: () => world.fitCampus(),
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
