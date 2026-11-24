import type { LiveNoticeActivity } from "../../agent-inc/game/sprite-art";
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

/**
 * Deterministically projects the current provider-neutral actor snapshot into
 * the small set of scene intents. A reconnect can always rebuild this from
 * current state; no historical animation event is required.
 */
export function projectWorldActivity(actor: Pick<Actor, "status" | "activity" | "recentTool">, now = Date.now()): WorldActivityIntent {
  if (actor.status === "offline") return { presence: "away", workstationNotice: null };
  if (actor.status === "idle") return { presence: "waiting", workstationNotice: null };
  if (actor.status === "blocked") return { presence: "blocked", workstationNotice: "blocked" };
  if (actor.status === "thinking") {
    const delegation = actor.activity === "Helpers at work";
    const recent = actor.recentTool;
    const workstationNotice = delegation ? "delegating" : recent && now >= recent.at && now - recent.at < 5_000 ?
      noticeForTool(recent.kind) : "thinking";
    return { presence: "thinking", workstationNotice };
  }
  return { presence: "working", workstationNotice: noticeForTool(actor.activity as NonNullable<Actor["recentTool"]>["kind"]) };
}
