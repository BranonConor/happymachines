import type { Point } from "./geometry";
import type { VisualResident } from "./visual-commute";

/** Renderable actor states shared by the game and the live agent office. */
export type SceneAgentState = "idle" | "walking" | "working" | "returning";
export type SceneAgentActivity = "thinking" | "working" | "blocked" | "celebrating";

/** Mutable movement/presentation data consumed by the world renderer. */
export type SceneAgent = {
  id: number;
  state: SceneAgentState;
  /** Presentation-only work phase; it never controls task execution. */
  activity?: SceneAgentActivity;
  /** Render-only behavior rule state; never persisted as harness task data. */
  presentationBehavior?: {
    activeRuleId?: string;
    enteredAt?: number;
    action?: "idle" | "work" | "wait" | "review" | "handoff" | "unavailable" | "celebrate";
    overlay?: "approval" | "blocked" | "complete" | "error" | "handoff" | null;
    priority?: number;
    fallbackUsed?: boolean;
    oneShotAtByRule: Readonly<Record<string, number>>;
    oneShotUntilByRule: Readonly<Record<string, number>>;
  };
  /** Render-only campus handoff movement; never persisted as assignment or task state. */
  presentationHandoff?: { id: string; partnerSlot: number; expiresAt: number };
  deskIdle?: boolean;
  x: number;
  z: number;
  target: Point;
  route: Point[];
  taskId?: number;
  workLeft: number;
  workTotal: number;
  visitedContext: boolean;
};

export type SceneRequestStatus = "queued" | "assigned" | "working" | "complete" | "failed";
export type SceneRequestKind = "chat" | "context";
export type SceneRequest = {
  id: number;
  stationId: number;
  title: string;
  kind: SceneRequestKind;
  status: SceneRequestStatus;
  agentId?: number;
  reward: number;
  progress: number;
  loss?: number;
  resolvedAt?: number;
};

/** Shared render-only actor and clock data. */
type WorldSceneBase = {
  time: number;
  agents: SceneAgent[];
};

/** Standalone game state includes its own progression and request queue. */
export type GameWorldSceneState = WorldSceneBase & {
  mode: "game";
  requests: SceneRequest[];
  progress: { capacity: number; context: boolean; workflow: number };
};

/** Live office state contains only harness-derived presentation data. */
export type LiveWorldSceneState = WorldSceneBase & {
  mode: "live";
  activeAgentSlots: number[];
  /** Visual-only shift preview; it never changes the harness or work schedule. */
  visualResidents?: VisualResident[];
  commuteMotion?: boolean;
  workflowIndicators: boolean;
};

/** Renderer input is explicit about whether it represents gameplay or live work. */
export type WorldSceneState = GameWorldSceneState | LiveWorldSceneState;
