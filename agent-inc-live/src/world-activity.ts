import type { LiveNoticeActivity } from "../../agent-inc/game/sprite-art";
import type { AgentTask } from "../../server/types";
import type { Actor } from "./room";

export type WorldActivityIntent = {
  /** Presentation-only movement category; it never feeds back into task execution. */
  presence: "away" | "waiting" | "thinking" | "working" | "blocked";
  /** Existing authored workstation placard state, or null when no placard is needed. */
  workstationNotice: LiveNoticeActivity | null;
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

/** Classify structured tool metadata without projecting private reasoning or raw input. */
function noticeForTask(task: AgentTask): LiveNoticeActivity | null {
  const latestEvent = task.events?.at(-1);
  if (latestEvent?.type === "verification.failed" || latestEvent?.type === "verification.blocked" ||
    latestEvent?.type === "tool.failed" || latestEvent?.type === "task.failed") return "blocked";
  if (latestEvent?.type === "verification.passed") return "checks";

  const step = [...task.trace].reverse().find(item => item.status === "running") ?? task.trace.at(-1);
  if (!step) return task.status === "running" ? "thinking" : null;
  const tool = `${step.toolName ?? ""} ${step.title}`.toLowerCase();
  if (/test|check|lint|typecheck|verify|build/.test(tool)) return "checks";
  if (/terminal|shell|command|exec|bash|powershell/.test(tool)) return "terminal";
  if (/edit|write|patch|create file|apply diff/.test(tool)) return "editing";
  if (/search|read|inspect|research|fetch|browse/.test(tool)) return "research";
  if (/delegate|subagent|helper/.test(tool)) return "delegating";
  return "working";
}

/**
 * Deterministically projects the current provider-neutral actor snapshot into
 * the small set of scene intents. A reconnect can always rebuild this from
 * current state; no historical animation event is required.
 */
export function projectWorldActivity(actor: Pick<Actor, "status" | "activity" | "recentTool">, now = Date.now(), task?: AgentTask): WorldActivityIntent {
  if (actor.status === "offline") return { presence: "away", workstationNotice: null };
  if (actor.status === "blocked") return { presence: "blocked", workstationNotice: "blocked" };
  const taskNotice = task ? noticeForTask(task) : null;
  if (taskNotice) return { presence: taskNotice === "blocked" ? "blocked" :
    actor.status === "thinking" || taskNotice === "thinking" ? "thinking" : "working", workstationNotice: taskNotice };
  if (actor.status === "idle") return { presence: "waiting", workstationNotice: null };
  if (actor.status === "thinking") {
    const delegation = actor.activity === "Helpers at work";
    const recent = actor.recentTool;
    const workstationNotice = delegation ? "delegating" : recent && now >= recent.at && now - recent.at < 5_000 ?
      noticeForTool(recent.kind) : "thinking";
    return { presence: "thinking", workstationNotice };
  }
  return { presence: "working", workstationNotice: noticeForTool(actor.activity as NonNullable<Actor["recentTool"]>["kind"]) };
}
