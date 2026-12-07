import type { LiveNoticeActivity } from "../../agent-inc/game/sprite-art";
import { DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS, type WorkstationActivityKeywords, type WorkstationTaskActivity } from "../../agent-inc/game/environment-content";
import type { AgentTask, AgentTaskEvent } from "../../server/types";
import type { Actor, RecoveryCause } from "./room";

export type RecoveryCue = RecoveryCause | "disconnected";

export type WorldActivityIntent = {
  /** Presentation-only movement category; it never feeds back into task execution. */
  presence: "away" | "waiting" | "thinking" | "working" | "blocked";
  /** Existing authored workstation placard state, or null when no placard is needed. */
  workstationNotice: LiveNoticeActivity | null;
  /** A distinct color treatment over the existing blocked placard; no new art. */
  recoveryCue: RecoveryCue | null;
};

function noticeForTool(kind: NonNullable<Actor["recentTool"]>["kind"]): LiveNoticeActivity {
  switch (kind) {
    case "Terminal": return "terminal";
    case "Checks": return "checks";
    case "Research": return "research";
    case "Editing": return "editing";
    case "Delegating": return "delegating";
    default: return "working";
  }
}

function noticeForLabel(label: string, keywords: WorkstationActivityKeywords): LiveNoticeActivity {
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

function isNewerEvent(candidate: AgentTaskEvent, current: AgentTaskEvent | undefined): boolean {
  return !current || candidate.sequence > current.sequence ||
    candidate.sequence === current.sequence && candidate.id.localeCompare(current.id) > 0;
}

/** Classify the current structured tool activity, never the last completed call. */
function noticeForTask(task: AgentTask, keywords: WorkstationActivityKeywords): LiveNoticeActivity | null {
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
  const latestEventByTraceStep = new Map<string, AgentTaskEvent>();
  let latestEvent: AgentTaskEvent | undefined;
  for (const event of task.events ?? []) {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0) continue;
    if (isNewerEvent(event, latestEvent)) latestEvent = event;
    if (!event.traceStepId || !event.type.startsWith("tool.")) continue;
    const current = latestEventByTraceStep.get(event.traceStepId);
    if (isNewerEvent(event, current)) latestEventByTraceStep.set(event.traceStepId, event);
  }
  let step: AgentTask["trace"][number] | undefined;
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
  let activeToolEvent: AgentTaskEvent | undefined;
  for (const event of latestEventByTraceStep.values()) {
    if (event.type === "tool.started" && isNewerEvent(event, activeToolEvent)) activeToolEvent = event;
  }
  if (activeToolEvent) {
    return noticeForLabel(activeToolEvent.summary, keywords);
  }

  if (latestEvent?.type === "verification.failed" || latestEvent?.type === "verification.blocked" ||
    latestEvent?.type === "tool.failed" || latestEvent?.type === "task.failed" ||
    latestEvent?.type === "task.interrupted") return "blocked";
  if (latestEvent?.type === "verification.passed") return "checks";
  // A running task between tool calls is waiting on the model. Historical
  // completed tools are useful in the transcript, but not as current scene state.
  if (task.status === "running") return "thinking";
  return null;
}

function latestTaskEvent(task: AgentTask): AgentTaskEvent | undefined {
  return (task.events ?? []).reduce<AgentTaskEvent | undefined>((latest, event) => {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0) return latest;
    return isNewerEvent(event, latest) ? event : latest;
  }, undefined);
}

function needsHumanAttention(task: AgentTask): boolean {
  return task.status === "completed" && task.repositoryAccess === "edit" &&
    !!task.diffSnapshot?.files.length &&
    (!task.humanReview || task.humanReview.decision === "changes-requested");
}

/**
 * Deterministically projects the current provider-neutral actor snapshot into
 * the small set of scene intents. A reconnect can always rebuild this from
 * current state; no historical animation event is required.
 */
export function projectWorldActivity(actor: Pick<Actor, "status" | "activity" | "recentTool" | "recoveryCause" | "updatedAt">,
  now = Date.now(), task?: AgentTask, keywords: WorkstationActivityKeywords = DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS): WorldActivityIntent {
  if (actor.status === "offline") return {
    presence: "away", workstationNotice: "blocked", recoveryCue: "disconnected",
  };
  // A saved task outcome can be newer than a provider phase restored as
  // `tool` or `thinking`. Reconcile both directions, but keep any newer live
  // agent update and explicit recovery cause intact.
  if (task && !actor.recoveryCause && task.updatedAt >= (actor.updatedAt ?? task.updatedAt)) {
    if (task.status === "failed" || task.status === "interrupted") {
      const recoveryCue: RecoveryCue = task.status === "interrupted" ? "interrupted" : "error";
      return { presence: "blocked", workstationNotice: "blocked", recoveryCue };
    }
    if (task.status === "completed") {
      const completedEvent = latestTaskEvent(task);
      const completionIsFresh = now >= task.updatedAt && now - task.updatedAt < 6_000;
      if (completionIsFresh && completedEvent?.type === "task.completed") {
        return { presence: "waiting", workstationNotice: "complete", recoveryCue: null };
      }
      return { presence: "waiting", workstationNotice: needsHumanAttention(task) ? "review" : null, recoveryCue: null };
    }
    if (task.status === "cancelled") {
      return { presence: "waiting", workstationNotice: null, recoveryCue: null };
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
  if (task && needsHumanAttention(task) && (actor.status === "idle" || actor.status === "thinking") &&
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
  if (actor.status === "idle") return { presence: "waiting", workstationNotice: null, recoveryCue: null };
  if (actor.status === "thinking") {
    const delegation = actor.activity === "Helpers at work";
    const recent = actor.recentTool;
    const workstationNotice = delegation ? "delegating" : recent && now >= recent.at && now - recent.at < 5_000 ?
      noticeForTool(recent.kind) : "thinking";
    return { presence: "thinking", workstationNotice, recoveryCue: null };
  }
  return { presence: "working", workstationNotice: noticeForTool(actor.activity as NonNullable<Actor["recentTool"]>["kind"]),
    recoveryCue: null };
}
