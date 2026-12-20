import type { WorldWorkstationNotice } from "../../shared/world-activity.js";
import type { AgentTaskEventType } from "../../shared/agent-task-events.js";

/** Small presentation contract between the live harness adapter and the office scene. */
export type WorldRecoveryCue = "error" | "interrupted" | "disconnected";
export type WorldTeamDeskNotice = "attention" | "review" | "result" | "working" | "queued";
export type WorldActorActivitySnapshot = {
  status: "idle" | "thinking" | "tool" | "blocked" | "offline";
  activity: string;
  recentTool?: { kind: string; at: number };
  recoveryCause?: WorldRecoveryCue;
  updatedAt?: number;
  teamTone?: WorldTeamDeskNotice;
};
export type WorldTaskActivitySnapshot = {
  version: 1;
  id: string;
  status: "running" | "completed" | "cancelled" | "failed" | "interrupted";
  updatedAt: number;
  completedAt?: number;
  needsHumanAttention: boolean;
  events: readonly { id: string; sequence: number; type: AgentTaskEventType; occurredAt: number;
    summary: string; traceStepId?: string }[];
  trace: readonly { id: string; title: string; toolName?: string;
    status: "running" | "done" | "error" | "unknown" | "cancelled" }[];
};
export type WorldActivityIntent = {
  /** Presentation-only movement category; it never feeds back into task execution. */
  presence: "away" | "waiting" | "thinking" | "working" | "blocked";
  /** Existing authored workstation placard state, or null when no placard is needed. */
  workstationNotice: WorldWorkstationNotice | null;
  /** A short presentation-only cue for the character renderer. */
  characterCue?: "celebrating";
  /** A distinct color treatment over the existing blocked placard; no new art. */
  recoveryCue: WorldRecoveryCue | null;
  /** Wall-clock expiry for a short-lived placard. No new harness event is required. */
  refreshAt?: number;
};
