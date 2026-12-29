export const DESK_IDLE_MS = 120_000;
export const VISUAL_BREAK_PERIOD_MS = 120_000;

export type DeskPresence = "working" | "waiting" | "break" | "unavailable";

export function deskPresence(
  status: "thinking" | "tool" | "blocked" | "idle" | "offline",
  idleSince: number | undefined,
  now: number,
): DeskPresence {
  if (status === "idle") {
    if (idleSince === undefined || !Number.isFinite(idleSince)) {
      throw new Error("Idle agent has no valid idle start time");
    }
    return now - idleSince >= DESK_IDLE_MS ? "break" : "waiting";
  }
  return status === "offline" ? "unavailable" : "working";
}

export function nextDeskBreak(
  agents: readonly { status: "thinking" | "tool" | "blocked" | "idle" | "offline";
    idleSince?: number }[],
  now: number,
): number {
  return agents.reduce((next, agent) => {
    if (agent.status !== "idle" || deskPresence(agent.status, agent.idleSince, now) === "break") return next;
    return Math.min(next, agent.idleSince! + DESK_IDLE_MS);
  }, Infinity);
}

/** Cycles idle presentation between the desk, coffee, and lounge. */
export function visualBreakStage(idleSince: number, now: number): number {
  return Math.max(0, Math.floor((now - idleSince - DESK_IDLE_MS) / VISUAL_BREAK_PERIOD_MS)) % 3;
}

export function nextVisualBreakChange(
  agents: readonly { status: "thinking" | "tool" | "blocked" | "idle" | "offline"; idleSince?: number }[],
  now: number,
): number {
  return agents.reduce((next, agent) => {
    if (agent.status !== "idle" || deskPresence(agent.status, agent.idleSince, now) !== "break") return next;
    const start = agent.idleSince! + DESK_IDLE_MS;
    return Math.min(next, start + (Math.floor((now - start) / VISUAL_BREAK_PERIOD_MS) + 1) * VISUAL_BREAK_PERIOD_MS);
  }, Infinity);
}
