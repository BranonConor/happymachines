import type { AgentTask, Phase } from "../../server/types";
import { roomActors, type Actor, type RecoveryCause, type Room as OfficeRoom, type Status } from "./room";
import { workstationApproachPoint, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import type { Point } from "../../agent-inc/game/geometry";

/** The small, provider-neutral slice of saved room data needed by the world. */
export type WorldProjectionRoom = {
  agents: readonly {
    id: string;
    name?: string;
    sessionId: string;
    personaId?: string;
    assignmentId?: string;
    archived: boolean;
    deskIndex: number | null;
    phase: Phase;
    activity: string;
    createdAt: number;
    updatedAt: number;
    idleSince?: number;
    persona?: number;
  }[];
  personas?: readonly { id: string; name: string }[];
  tasks?: readonly AgentTask[];
  workItems?: readonly { activeRunId?: string }[];
};

export type WorldDeskActor = Actor & { idleSince?: number; activeTask?: AgentTask };
export type WorkstationActorProjection = { workstationId: string; slot: number; actor: WorldDeskActor | null; destination: Point };

function taskIsLater(candidate: AgentTask, current: AgentTask): boolean {
  const candidateWorkItem = candidate.workItemId ?? candidate.runGroupId;
  const currentWorkItem = current.workItemId ?? current.runGroupId;
  if (candidateWorkItem && candidateWorkItem === currentWorkItem &&
      (candidate.attempt ?? 0) !== (current.attempt ?? 0)) {
    return (candidate.attempt ?? 0) > (current.attempt ?? 0);
  }
  if (candidate.updatedAt !== current.updatedAt) return candidate.updatedAt > current.updatedAt;
  if (candidate.startedAt !== current.startedAt) return candidate.startedAt > current.startedAt;
  if ((candidate.attempt ?? 0) !== (current.attempt ?? 0)) return (candidate.attempt ?? 0) > (current.attempt ?? 0);
  return candidate.id > current.id;
}

function projectPhase(phase: Phase, activity: string): { status: Status; recoveryCause?: RecoveryCause } {
  switch (phase) {
    case "idle": return { status: "idle" };
    case "thinking": return { status: "thinking" };
    case "working": return { status: "tool" };
    case "permission": return { status: "blocked" };
    case "interrupted": return { status: "blocked", recoveryCause: "interrupted" };
    case "error": return { status: "blocked", recoveryCause: activity.startsWith("Provider disconnected") ? "disconnected" : "error" };
    default: {
      const unreachable: never = phase;
      throw new Error(`Cannot project unknown agent phase: ${unreachable}`);
    }
  }
}

export function projectOfficeRoom(room: WorldProjectionRoom | null): OfficeRoom {
  if (!room) return { currentSessionId: "", sessions: [] };
  return {
    currentSessionId: "",
    sessions: room.agents.map(agent => {
      const projected = projectPhase(agent.phase, agent.activity);
      return {
        sessionId: agent.sessionId,
        status: agent.archived ? "offline" : projected.status,
        recoveryCause: agent.archived ? undefined : projected.recoveryCause,
        activity: agent.activity,
        tools: [],
        subagents: [],
        updatedAt: agent.updatedAt,
        seenAt: agent.createdAt,
      };
    }),
  };
}

/**
 * Adapt saved harness state into the legacy office actor feed.
 * This is presentation-only: it never writes task, agent, or workspace state.
 */
function projectAgentsByLogicalSlot(room: WorldProjectionRoom): Map<number, WorldDeskActor> {
  const personasById = new Map((room.personas ?? []).map(persona => [persona.id, persona.name]));
  const names = new Map(room.agents.map(agent => [agent.sessionId,
    personasById.get(agent.personaId ?? "") || agent.name || agent.id]));
  const sessions = projectOfficeRoom(room).sessions;
  const bySession = new Map(roomActors({ currentSessionId: "", sessions }).map(actor => [actor.key, {
    ...actor,
    name: names.get(actor.key) ?? actor.name,
  }]));

  const active = room.agents.filter((agent): agent is typeof agent & { deskIndex: number } =>
    !agent.archived && agent.deskIndex !== null);
  const activeRunIds = new Set((room.workItems ?? []).flatMap(item => item.activeRunId ? [item.activeRunId] : []));
  const latestTasks = new Map<string, AgentTask>();
  for (const task of room.tasks ?? []) {
    if (!Number.isFinite(task.updatedAt)) continue;
    const key = JSON.stringify([task.agentId, task.assignmentId]);
    const current = latestTasks.get(key);
    const taskIsActive = activeRunIds.has(task.id) || task.status === "running";
    const currentIsActive = current ? activeRunIds.has(current.id) || current.status === "running" : false;
    // WorkItem.activeRunId is authoritative. Status is the compatibility
    // fallback for older snapshots, then timestamps and attempt numbers make
    // historical selection deterministic without letting a late diff refresh
    // from an older attempt roll the scene back to that run.
    if (!current || (taskIsActive && !currentIsActive) ||
        (taskIsActive === currentIsActive && taskIsLater(task, current))) {
      latestTasks.set(key, task);
    }
  }

  // A room definition supplies the actual workstation slots. Keep this
  // projection sparse so stale or malformed saved desk indices cannot cause
  // an oversized array allocation before the room filters them out.
  const slots = new Map<number, WorldDeskActor>();
  const orderedActive = active.filter(agent => Number.isSafeInteger(agent.deskIndex) && agent.deskIndex >= 0 && Number.isFinite(agent.updatedAt))
    .sort((left, right) => left.updatedAt - right.updatedAt || (left.id < right.id ? 1 : left.id > right.id ? -1 : 0));
  for (const agent of orderedActive) {
    const actor = bySession.get(agent.sessionId);
    // Tasks are owned by the persistent agent record. Persona IDs describe
    // the reusable character profile and can differ from that record ID.
    const latestTask = agent.assignmentId ? latestTasks.get(JSON.stringify([agent.id, agent.assignmentId])) : undefined;
    if (!actor) continue;
    slots.set(agent.deskIndex, {
      ...actor,
      idleSince: agent.phase === "idle" ? agent.idleSince ?? agent.updatedAt : undefined,
      updatedAt: agent.updatedAt,
      // Keep the latest outcome available to the scene adapter so it can
      // reconcile a stale provider phase after completion or cancellation.
      activeTask: latestTask,
    });
  }
  return slots;
}

/**
 * Bind logical saved desk slots to the selected room's stable workstation IDs.
 * Empty desks are included so reconciliation can clear stale scene actors.
 */
export function projectRoomToWorkstations(
  room: WorldProjectionRoom,
  environment: WorldEnvironmentDefinition,
): WorkstationActorProjection[] {
  const actors = projectAgentsByLogicalSlot(room);
  return [...environment.desks].sort((left, right) => left.slot - right.slot).map((workstation) => {
    const point = workstationApproachPoint(workstation);
    return { workstationId: workstation.id, slot: workstation.slot, actor: actors.get(workstation.slot) ?? null, destination: point };
  });
}
