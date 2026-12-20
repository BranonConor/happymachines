import { DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS, type WorkstationActivityKeywords, type WorkstationTaskActivity,
  type WorldWorkstationNotice } from "../../shared/world-activity.js";
import type { AgentTaskEventType } from "../../shared/agent-task-events.js";
import type { WorldActorActivitySnapshot, WorldActivityIntent, WorldRecoveryCue, WorldTaskActivitySnapshot,
  WorldTeamDeskNotice } from "./world-activity-contract";

export type { WorldActivityIntent } from "./world-activity-contract";
type RecoveryCue = WorldRecoveryCue;

function noticeForTool(kind: string): WorldWorkstationNotice {
  switch (kind) {
    case "Terminal": return "terminal";
    case "Checks": return "checks";
    case "Research": return "research";
    case "Editing": return "editing";
    case "Delegating": return "delegating";
    default: return "working";
  }
}

function noticeForLabel(label: string, keywords: WorkstationActivityKeywords): WorldWorkstationNotice {
  const words = (value: string) => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const normalized = words(label);
  const containsKeyword = (keyword: string) => {
    const parts = words(keyword);
    if (!parts.length || parts.length > normalized.length) return false;
    for (let start = 0; start <= normalized.length - parts.length; start++) {
      if (parts.every((part, index) => {
        const word = normalized[start + index]!;
        // Match inflected forms ("testing", "typechecking") while requiring
        // a word boundary so "latest" does not accidentally match "test".
        return word === part || part.length >= 4 && word.startsWith(part);
      })) return true;
    }
    return false;
  };
  const matchOrder: readonly WorkstationTaskActivity[] = ["checks", "terminal", "editing", "research", "delegating"];
  return matchOrder.find(activity => keywords[activity].some(containsKeyword)) ?? "working";
}

type WorldTaskEvent = WorldTaskActivitySnapshot["events"][number];
type TaskEventCue = WorldWorkstationNotice | "tool" | "ignore";

// Keep the world projection intentional and exhaustive as the harness gains
// lifecycle events. The scene gets a small set of useful cues, not raw events.
const TASK_EVENT_CUE: Record<AgentTaskEventType, TaskEventCue> = {
  "task.started": "thinking",
  "workspace.started": "working",
  "workspace.ready": "working",
  "tool.started": "tool",
  "tool.completed": "ignore",
  "tool.failed": "blocked",
  "tool.unknown": "blocked",
  "tool.cancelled": "ignore",
  "verification.started": "checks",
  "verification.passed": "checks",
  "verification.failed": "blocked",
  "verification.blocked": "blocked",
  "task.progress": "thinking",
  "task.plan.updated": "thinking",
  "task.diff.updated": "editing",
  "task.delivery.updated": "working",
  "task.delegated": "delegating",
  "task.completed": "ignore",
  "task.cancelled": "ignore",
  "task.failed": "blocked",
  "delegation.proposed": "delegating",
  "delegation.dismissed": "thinking",
  "task.interrupted": "blocked",
  "task.overlap.detected": "blocked",
  "task.scope.expanded": "thinking",
  "review.automated": "review",
  "review.accepted": "complete",
  "review.changes-requested": "review",
};

function isNewerEvent(candidate: WorldTaskEvent, current: WorldTaskEvent | undefined): boolean {
  return !current || candidate.sequence > current.sequence ||
    candidate.sequence === current.sequence && candidate.id.localeCompare(current.id) > 0;
}

/** Classify the current structured tool activity, never the last completed call. */
function noticeForTask(task: WorldTaskActivitySnapshot, keywords: WorkstationActivityKeywords): WorldWorkstationNotice | null {
  // Trace rows are a snapshot and can remain marked `running` after a task has
  // reached a durable terminal state. Only a live task may drive active scene
  // feedback; older task history stays visible in the transcript.
  if (task.status !== "running") return null;
  // The provider trace is a compact snapshot, while task events are the
  // sequenced record. Reconcile them so an old `running` trace row cannot keep
  // the character at work after its completion event has already arrived.
  // Treat sequence as the source of truth so a reconnect or snapshot merge
  // cannot make an older tool appear newer just because its map key was
  // inserted first. A single pass avoids repeated sorting on scene updates.
  const latestEventByTraceStep = new Map<string, WorldTaskEvent>();
  let latestEvent: WorldTaskEvent | undefined;
  for (const event of task.events ?? []) {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0) continue;
    if (isNewerEvent(event, latestEvent)) latestEvent = event;
    if (!event.traceStepId || !event.type.startsWith("tool.")) continue;
    const current = latestEventByTraceStep.get(event.traceStepId);
    if (isNewerEvent(event, current)) latestEventByTraceStep.set(event.traceStepId, event);
  }
  let step: WorldTaskActivitySnapshot["trace"][number] | undefined;
  // Trace order is already chronological. Walk it backwards without copying
  // the whole trace on every room projection.
  for (let index = task.trace.length - 1; index >= 0; index--) {
    const candidate = task.trace[index]!;
    if (candidate.status !== "running") continue;
    const latestStepEvent = latestEventByTraceStep.get(candidate.id);
    if (!latestStepEvent || latestStepEvent.type === "tool.started") {
      step = candidate;
      break;
    }
  }
  if (step) {
    const tool = `${step.toolName ?? ""} ${step.title}`.toLowerCase();
    return noticeForLabel(tool, keywords);
  }

  // The durable task event is enough to keep the scene current while the
  // compact trace snapshot is absent or being reconciled after reconnect.
  // Match each trace's latest event so a completed call never looks active.
  let activeToolEvent: WorldTaskEvent | undefined;
  for (const event of latestEventByTraceStep.values()) {
    if (event.type === "tool.started" && isNewerEvent(event, activeToolEvent)) activeToolEvent = event;
  }
  if (activeToolEvent) {
    return noticeForLabel(activeToolEvent.summary, keywords);
  }

  if (latestEvent) {
    const cue = TASK_EVENT_CUE[latestEvent.type];
    if (cue === "tool") return noticeForLabel(latestEvent.summary, keywords);
    if (cue !== "ignore") return cue;
  }
  // A running task between tool calls is waiting on the model. Historical
  // completed tools are useful in the transcript, but not as current scene state.
  if (task.status === "running") return "thinking";
  return null;
}

function latestTaskEvent(task: WorldTaskActivitySnapshot, type?: string): WorldTaskEvent | undefined {
  return (task.events ?? []).reduce<WorldTaskEvent | undefined>((latest, event) => {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0 || (type && event.type !== type)) return latest;
    return isNewerEvent(event, latest) ? event : latest;
  }, undefined);
}

const teamWorkstationNotice: Record<WorldTeamDeskNotice, WorldWorkstationNotice> = {
  attention: "blocked", review: "review", result: "complete", working: "delegating", queued: "delegating",
};

/**
 * Deterministically projects the current provider-neutral actor snapshot into
 * the small set of scene intents. A reconnect can always rebuild this from
 * current state; no historical animation event is required.
 */
export function projectWorldActivity(actor: WorldActorActivitySnapshot,
  now = Date.now(), task?: WorldTaskActivitySnapshot, keywords: WorkstationActivityKeywords = DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS): WorldActivityIntent {
  // Work from a teammate can light the manager's desk while the manager is
  // idle. This cue never changes the manager's presence or recovery state.
  const teamNotice = actor.status === "idle" && actor.teamTone ? teamWorkstationNotice[actor.teamTone] : null;
  if (actor.status === "offline") return {
    presence: "away", workstationNotice: "blocked", recoveryCue: "disconnected",
  };
  // A saved task outcome can be newer than a provider phase restored as
  // `tool` or `thinking`. Reconcile both directions, but keep any newer live
  // agent update and explicit recovery cause intact.
  if (task && task.status !== "running" && !actor.recoveryCause) {
    const endedAt = task.completedAt ?? latestTaskEvent(task, `task.${task.status}`)?.occurredAt;
    const terminalAt = endedAt ?? task.updatedAt;
    if (actor.status === "idle" || terminalAt >= (actor.updatedAt ?? terminalAt)) {
      if (task.status === "failed" || task.status === "interrupted") {
        const recoveryCue: RecoveryCue = task.status === "interrupted" ? "interrupted" : "error";
        return { presence: "blocked", workstationNotice: "blocked", recoveryCue };
      }
      if (task.status === "completed") {
        // Celebration is temporary. A teammate waiting on a person takes
        // precedence while the manager is idle.
        if (teamNotice === "blocked" || teamNotice === "review") {
          return { presence: "waiting", workstationNotice: teamNotice, recoveryCue: null };
        }
        const expiresAt = endedAt === undefined ? undefined : endedAt + 6_000;
        if (endedAt !== undefined && expiresAt !== undefined && now >= endedAt && now < expiresAt) {
          return { presence: "waiting", workstationNotice: "complete", recoveryCue: null,
            characterCue: "celebrating", refreshAt: expiresAt };
        }
        return { presence: "waiting", workstationNotice: task.needsHumanAttention ? "review" : teamNotice, recoveryCue: null };
      }
      return { presence: "waiting", workstationNotice: teamNotice, recoveryCue: null };
    }
  }
  const latestEvent = task ? latestTaskEvent(task) : undefined;
  // Event history is sequenced and can be newer than the compact task status
  // during a persistence/reconnect window. Only the newest event can clear a
  // stale running trace; an old terminal event must not hide newer activity.
  if (latestEvent && task?.status === "running" && !actor.recoveryCause && actor.status !== "blocked") {
    if (latestEvent.type === "task.failed" || latestEvent.type === "task.interrupted") {
      const recoveryCue: RecoveryCue = latestEvent.type === "task.interrupted" ? "interrupted" : "error";
      return { presence: "blocked", workstationNotice: "blocked", recoveryCue };
    }
    if (latestEvent.type === "task.completed" || latestEvent.type === "task.cancelled") {
      return { presence: "waiting", workstationNotice: null, recoveryCue: null };
    }
  }
  // A provider phase update can arrive after the task's completion snapshot.
  // Keep the review cue derived from the durable task while the agent is idle
  // or chatting, rather than letting a newer conversational update erase it.
  // Active tool work and recovery signals retain priority above this reminder.
  if (task?.needsHumanAttention && (actor.status === "idle" || actor.status === "thinking") &&
    !actor.recoveryCause) {
    return { presence: actor.status === "thinking" ? "thinking" : "waiting", workstationNotice: "review", recoveryCue: null };
  }
  const recoveryCue = actor.recoveryCause ?? (actor.status === "idle" ?
    (task?.status === "interrupted" ? "interrupted" : task?.status === "failed" ? "error" : null) : null);
  if (recoveryCue) return { presence: "blocked", workstationNotice: "blocked", recoveryCue };
  if (actor.status === "blocked") return { presence: "blocked", workstationNotice: "blocked", recoveryCue: null };
  const taskNotice = task ? noticeForTask(task, keywords) : null;
  if (taskNotice) return { presence: taskNotice === "blocked" ? "blocked" :
    actor.status === "thinking" || taskNotice === "thinking" ? "thinking" : "working",
    workstationNotice: taskNotice, recoveryCue: null };
  if (actor.status === "idle") return { presence: "waiting", workstationNotice: teamNotice, recoveryCue: null };
  if (actor.status === "thinking") {
    const delegation = actor.activity === "Helpers at work";
    const recent = actor.recentTool;
    const workstationNotice = delegation ? "delegating" : recent && now >= recent.at && now - recent.at < 5_000 ?
      noticeForTool(recent.kind) : "thinking";
    return { presence: "thinking", workstationNotice, recoveryCue: null };
  }
  return { presence: "working", workstationNotice: noticeForTool(actor.activity),
    recoveryCue: null };
}
