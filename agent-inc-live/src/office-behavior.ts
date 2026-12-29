import type { WorldActivityIntent } from "./world-activity-contract";

export type OfficeBehaviorAction =
  | "idle" | "work" | "wait" | "review" | "handoff" | "unavailable" | "celebrate";
export type OfficeBehaviorOverlay = "approval" | "blocked" | "complete" | "error" | "handoff" | null;
export type OfficeBehaviorMemory = {
  activeRuleId?: string;
  enteredAt?: number;
  oneShotAtByRule: Readonly<Record<string, number>>;
  oneShotUntilByRule: Readonly<Record<string, number>>;
};
export type OfficeBehaviorRule = {
  id: string;
  priority: number;
  matches: (intent: WorldActivityIntent) => boolean;
  action: OfficeBehaviorAction;
  overlay: OfficeBehaviorOverlay;
  oneShot?: boolean;
  cooldownMs?: number;
};
export type OfficeBehaviorResolution = {
  ruleId: string;
  priority: number;
  action: OfficeBehaviorAction;
  overlay: OfficeBehaviorOverlay;
  matchedRuleIds: readonly string[];
  fallbackUsed: boolean;
  triggerOneShot: boolean;
  oneShotActive: boolean;
  memory: OfficeBehaviorMemory;
};
export type OfficeSceneActivity = "thinking" | "working" | "blocked" | "celebrating" | undefined;

export const OFFICE_BEHAVIOR_RULES: readonly OfficeBehaviorRule[] = [
  {
    id: "presence.offline",
    priority: 1_000,
    matches: intent => intent.presence === "away" || intent.recoveryCue === "disconnected",
    action: "unavailable",
    overlay: "error",
  },
  {
    id: "attention.recovery",
    priority: 950,
    matches: intent => intent.recoveryCue === "error" || intent.recoveryCue === "interrupted",
    action: "unavailable",
    overlay: "error",
  },
  {
    id: "attention.review",
    priority: 900,
    matches: intent => intent.workstationNotice === "review",
    action: "review",
    overlay: "approval",
  },
  {
    id: "attention.blocked",
    priority: 850,
    matches: intent => intent.presence === "blocked" || intent.workstationNotice === "blocked",
    action: "wait",
    overlay: "blocked",
  },
  {
    id: "outcome.celebration",
    priority: 700,
    matches: intent => intent.workstationNotice === "complete" && intent.characterCue === "celebrating",
    action: "celebrate",
    overlay: "complete",
    oneShot: true,
    cooldownMs: 6_000,
  },
  {
    id: "outcome.complete",
    priority: 690,
    matches: intent => intent.workstationNotice === "complete",
    action: "wait",
    overlay: "complete",
  },
  {
    id: "activity.handoff",
    priority: 650,
    matches: intent => intent.workstationNotice === "delegating",
    action: "handoff",
    overlay: "handoff",
  },
  {
    id: "activity.verification",
    priority: 640,
    matches: intent => intent.workstationNotice === "checks",
    action: "work",
    overlay: null,
  },
  {
    id: "activity.research",
    priority: 630,
    matches: intent => intent.workstationNotice === "research",
    action: "work",
    overlay: null,
  },
  {
    id: "activity.editing",
    priority: 620,
    matches: intent => intent.workstationNotice === "editing",
    action: "work",
    overlay: null,
  },
  {
    id: "activity.terminal",
    priority: 610,
    matches: intent => intent.workstationNotice === "terminal",
    action: "work",
    overlay: null,
  },
  {
    id: "activity.thinking",
    priority: 500,
    matches: intent => intent.presence === "thinking" || intent.workstationNotice === "thinking",
    action: "work",
    overlay: null,
  },
  {
    id: "activity.working",
    priority: 400,
    matches: intent => intent.presence === "working",
    action: "work",
    overlay: null,
  },
  {
    id: "presence.waiting",
    priority: 100,
    matches: intent => intent.presence === "waiting",
    action: "idle",
    overlay: null,
  },
];

export const OFFICE_BEHAVIOR_FALLBACK = {
  id: "fallback.unknown",
  priority: -1,
  action: "wait" satisfies OfficeBehaviorAction,
  overlay: null,
  fallbackUsed: true,
} as const;

const EMPTY_MEMORY: OfficeBehaviorMemory = {
  oneShotAtByRule: {},
  oneShotUntilByRule: {},
};

export function resolveOfficeBehavior(intent: WorldActivityIntent, previous: OfficeBehaviorMemory | undefined,
  now: number): OfficeBehaviorResolution {
  if (!Number.isFinite(now)) throw new RangeError("Behavior resolution requires a finite clock.");

  const matched = OFFICE_BEHAVIOR_RULES.filter(rule => rule.matches(intent))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const memory = previous ?? EMPTY_MEMORY;
  const rule = matched[0];
  if (!rule) {
    return {
      ruleId: OFFICE_BEHAVIOR_FALLBACK.id,
      priority: OFFICE_BEHAVIOR_FALLBACK.priority,
      action: OFFICE_BEHAVIOR_FALLBACK.action,
      overlay: OFFICE_BEHAVIOR_FALLBACK.overlay,
      matchedRuleIds: [],
      fallbackUsed: true,
      triggerOneShot: false,
      oneShotActive: false,
      memory: {
        ...memory,
        activeRuleId: OFFICE_BEHAVIOR_FALLBACK.id,
        enteredAt: memory.activeRuleId === OFFICE_BEHAVIOR_FALLBACK.id && memory.enteredAt !== undefined
          ? memory.enteredAt : now,
      },
    };
  }

  const alreadyActive = memory.activeRuleId === rule.id;
  const triggerOneShot = !!rule.oneShot && !alreadyActive &&
    now - (memory.oneShotAtByRule[rule.id] ?? Number.NEGATIVE_INFINITY) >= (rule.cooldownMs ?? 0);
  const oneShotUntil = triggerOneShot
    ? Number.isFinite(intent.refreshAt) ? Math.max(now, intent.refreshAt!) : now + 1_200
    : memory.oneShotUntilByRule[rule.id];
  const oneShotAtByRule = triggerOneShot
    ? { ...memory.oneShotAtByRule, [rule.id]: now }
    : memory.oneShotAtByRule;
  const oneShotUntilByRule = triggerOneShot && oneShotUntil !== undefined
    ? { ...memory.oneShotUntilByRule, [rule.id]: oneShotUntil }
    : memory.oneShotUntilByRule;

  return {
    ruleId: rule.id,
    priority: rule.priority,
    action: rule.action,
    overlay: rule.overlay,
    matchedRuleIds: matched.map(candidate => candidate.id),
    fallbackUsed: false,
    triggerOneShot,
    oneShotActive: !!rule.oneShot && (triggerOneShot ||
      (alreadyActive && oneShotUntil !== undefined && now < oneShotUntil)),
    memory: {
      activeRuleId: rule.id,
      enteredAt: alreadyActive && memory.enteredAt !== undefined ? memory.enteredAt : now,
      oneShotAtByRule,
      oneShotUntilByRule,
    },
  };
}

export function officeSceneActivity(intent: WorldActivityIntent,
  behavior: Pick<OfficeBehaviorResolution, "action" | "oneShotActive">, meetingTurn = false): OfficeSceneActivity {
  if (behavior.action === "celebrate") return !meetingTurn && behavior.oneShotActive ? "celebrating" : undefined;
  if (intent.presence === "blocked") return "blocked";
  if (behavior.action === "work" || behavior.action === "handoff" ||
      behavior.action === "review" && intent.presence === "thinking") {
    if (intent.presence === "thinking") return "thinking";
    if (intent.presence === "working") return "working";
  }
  return undefined;
}
