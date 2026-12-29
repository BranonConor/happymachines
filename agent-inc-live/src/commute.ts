import type { LiveWorldSceneState } from "../../agent-inc/game/scene-state";
import type { WorkstationActorProjection } from "./world-projection";

/** Local wall-clock fraction shared by the office lighting and shift schedule. */
export function localClockTime(now = Date.now()): number {
  const date = new Date(now);
  return (date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000) / 86400;
}

/** Shift boundaries use the browser's current local timezone, including DST. */
export function isOfficeHours(now: number): boolean {
  const hour = new Date(now).getHours();
  return hour >= 8 && hour < 17;
}

export type HomeResidentIdentity = { id: string; slot: number; session: string };
export type HomeProjection = { revision: number; residents: HomeResidentIdentity[] };

/** Never apply home eligibility from a different room snapshot or shift. */
export function isVisibleHome(projection: HomeProjection | null, revision: number, now: number,
  resident: HomeResidentIdentity & { archived: boolean }): boolean {
  return !!projection && projection.revision === revision && !isOfficeHours(now) && !resident.archived &&
    projection.residents.some(home => home.slot === resident.slot && home.session === resident.session && home.id === resident.id);
}

/** Also detect a changed local shift after a clock or timezone adjustment. */
export function shiftProjectionDue(now: number, nextProjectionAt: number, projectedOfficeHours: boolean | null): boolean {
  return now >= nextProjectionAt || projectedOfficeHours !== null && isOfficeHours(now) !== projectedOfficeHours;
}

export function nextShiftChange(now: number): number {
  const next = new Date(now);
  const hour = next.getHours();
  return next.setHours(hour < 8 ? 8 : hour < 17 ? 17 : 32, 0, 0, 0);
}

export function homeEligible(scene: LiveWorldSceneState, { slot, actor }: WorkstationActorProjection): boolean {
  const agent = scene.agents[slot];
  return !!agent && !!actor && actor.status === "idle" && actor.activeTask?.status !== "running" &&
    agent.activity !== "celebrating" && agent.taskId === undefined &&
    scene.activeAgentSlots.includes(slot);
}

export function applyShift(scene: LiveWorldSceneState, workstations: WorkstationActorProjection[], now: number) {
  const homes: number[] = [];
  if (isOfficeHours(now)) return homes;
  for (const workstation of workstations) {
    const { slot, destination } = workstation;
    const agent = scene.agents[slot];
    if (!agent || !homeEligible(scene, workstation)) continue;
    homes.push(slot);
    // Keep the invisible model at the arrival point, ready even if scene time is paused.
    agent.route = [];
    agent.x = destination.x;
    agent.z = destination.z;
    agent.target = { ...destination };
    agent.state = "idle";
  }
  scene.activeAgentSlots = scene.activeAgentSlots.filter(slot => !homes.includes(slot));
  return homes;
}
