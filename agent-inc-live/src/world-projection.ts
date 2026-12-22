import type { AgentTask, Phase } from "../../server/types";
import { taskReviewHasLaterCodeChanges } from "../../server/task-review-evidence";
import { roomActors, type Actor, type RecoveryCause, type Room as OfficeRoom, type Status } from "./room";
import type { WorldTaskActivitySnapshot } from "./world-activity-contract";
import { workstationApproachPoint, type WorldEnvironmentDefinition } from "../../agent-inc/game/environment-content";
import type { Point } from "../../agent-inc/game/geometry";
import { hasTeamDeskNotice, teamUpdatesByManager, type TeamDeskNotice, type TeamResultReceipt, type TeamUpdateRoom } from "./team-updates";

/** The small, provider-neutral slice of saved room data needed by the world. */
export type WorldProjectionRoom = Omit<TeamUpdateRoom, "agents"> & {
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
};

export type WorldDeskActor = Actor & {
  idleSince?: number;
  activeTask?: WorldTaskActivitySnapshot;
  teamTone?: TeamDeskNotice;
  meetingTurn?: boolean;
};
export type WorkstationActorProjection = { workstationRecipeId: string; slot: number; actor: WorldDeskActor | null; destination: Point };

function taskIsLater(candidate: AgentTask, current: AgentTask): boolean {
  if (candidate.startedAt !== current.startedAt) return candidate.startedAt > current.startedAt;
  if (candidate.updatedAt !== current.updatedAt) return candidate.updatedAt > current.updatedAt;
  return candidate.id > current.id;
}

/** Convert the durable harness record to the small scene-facing activity contract. */
function projectTaskActivity(task: AgentTask | undefined): WorldTaskActivitySnapshot | undefined {
  if (!task) return undefined;
  const needsHumanAttention = task.status === "completed" && task.repositoryAccess === "edit" &&
    (taskReviewHasLaterCodeChanges(task) || !!task.diffSnapshot?.files.length &&
      (!task.humanReview || task.humanReview.decision === "changes-requested"));
  return {
    version: 1,
    id: task.id,
    status: task.status,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
    needsHumanAttention,
    events: (task.events ?? []).map(({ id, sequence, type, occurredAt, summary, traceStepId }) =>
      ({ id, sequence, type, occurredAt, summary: type === "tool.started" ? summary : "", traceStepId })),
    trace: task.trace.map(({ id, title, toolName, status }) => ({ id, title, toolName, status })),
  };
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
function projectAgentsByLogicalSlot(room: WorldProjectionRoom,
  teamResultsSeenThrough?: ReadonlyMap<string, number | TeamResultReceipt>): Map<number, WorldDeskActor> {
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
  const workItems = new Map((room.workItems ?? []).map(item => [item.id, item]));
  const teamUpdates = teamUpdatesByManager(room, teamResultsSeenThrough);
  const meetingSpeakers = new Set((room.meetings ?? []).flatMap(meeting => {
    if (meeting.status !== "running" || !Number.isSafeInteger(meeting.nextIndex) ||
        meeting.nextIndex < 0 || !meeting.participantIds.length) return [];
    const speaker = meeting.participantIds[meeting.nextIndex % meeting.participantIds.length];
    return speaker ? [speaker] : [];
  }));
  const latestAttempts = new Map<string, AgentTask>();
  for (const task of room.tasks ?? []) {
    if (!Number.isFinite(task.updatedAt)) continue;
    const group = task.workItemId ?? task.runGroupId ?? task.id;
    const key = JSON.stringify([task.agentId, task.assignmentId, group]);
    const current = latestAttempts.get(key);
    const activeRunId = workItems.get(group)?.activeRunId;
    const attempt = task.attempt ?? 1;
    const currentAttempt = current?.attempt ?? 1;
    if (!current || task.id === activeRunId || (current.id !== activeRunId &&
      (attempt > currentAttempt || (attempt === currentAttempt && taskIsLater(task, current))))) {
      latestAttempts.set(key, task);
    }
  }

  // Resolve retries within each work item first. A late review or teammate
  // update on another work item must not replace the agent's current task.
  const latestTasks = new Map<string, AgentTask>();
  for (const task of latestAttempts.values()) {
    const key = JSON.stringify([task.agentId, task.assignmentId]);
    const current = latestTasks.get(key);
    const taskIsActive = task.status === "running";
    const currentIsActive = current?.status === "running";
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
    const teamTone = teamUpdates.get(agent.id)?.tone;
    slots.set(agent.deskIndex, {
      ...actor,
      idleSince: agent.phase === "idle" ? agent.idleSince ?? agent.updatedAt : undefined,
      updatedAt: agent.updatedAt,
      // Keep the latest outcome available to the scene adapter so it can
      // reconcile a stale provider phase after completion or cancellation.
      activeTask: projectTaskActivity(latestTask),
      teamTone: hasTeamDeskNotice(teamTone) ? teamTone : undefined,
      meetingTurn: meetingSpeakers.has(agent.id),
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
  teamResultsSeenThrough?: ReadonlyMap<string, number | TeamResultReceipt>,
): WorkstationActorProjection[] {
  const actors = projectAgentsByLogicalSlot(room, teamResultsSeenThrough);
  return [...environment.desks].sort((left, right) => left.slot - right.slot).map((workstation) => {
    const point = workstationApproachPoint(workstation);
    // `id` identifies this desk placement; `workstationId` identifies the
    // content recipe the renderer uses to build its computer and activity UI.
    return { workstationRecipeId: workstation.workstationId, slot: workstation.slot, actor: actors.get(workstation.slot) ?? null, destination: point };
  });
}
