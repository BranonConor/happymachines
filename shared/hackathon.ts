export const goalCommand = "/goal ";
export const isGoal = (text: string) => /^\/goal\s+\S/.test(text);
export const outcome = (summary?: string) => summary?.trim().split("\n").at(-1)?.match(/^(Goal reached|Goal paused|Another round needed)$/)?.[1];

export type Objective = {
  status: "running" | "paused" | "blocked" | "awaiting-verification" | "completed" | "cancelled" | "resource-limit" | "error";
  reason: string;
  maxTurns: number; turnsUsed: number; maxDurationMs: number; elapsedMs: number; accountedAt: number;
  noProgress: number; progressFingerprints: string[];
  completion?: { evidence: string; verifiedAt: number; taskId: string };
};
export const defaultObjectiveLimits = { maxTurns: 100, maxDurationMs: 30 * 60_000 };
export const objectiveTerminal = (objective: Objective) =>
  ["completed", "cancelled", "resource-limit"].includes(objective.status);

export function newObjective(prompt: string, now: number): Objective {
  let { maxTurns, maxDurationMs } = defaultObjectiveLimits;
  const text = prompt.replace(/^\/goal\s+/, "");
  if (text.startsWith("[")) {
    const limits = text.match(/^\[turns=(\d+) minutes=(\d+)\]\s+\S/);
    if (!limits) throw new Error("Use /goal [turns=100 minutes=30] followed by the objective.");
    maxTurns = Number(limits[1]);
    maxDurationMs = Number(limits[2]) * 60_000;
  }
  if (!Number.isSafeInteger(maxTurns) || maxTurns < 1 || maxTurns > 1000 ||
    !Number.isSafeInteger(maxDurationMs) || maxDurationMs < 60_000 || maxDurationMs > 24 * 60 * 60_000) {
    throw new Error("Objective limits require 1–1000 turns and 1–1440 minutes.");
  }
  return { status: "running", reason: "Working toward the objective; completion requires human verification.",
    maxTurns, maxDurationMs, turnsUsed: 0, elapsedMs: 0, accountedAt: now, noProgress: 0, progressFingerprints: [] };
}

export function validObjective(value: Objective): boolean {
  return !!value && ["running", "paused", "blocked", "awaiting-verification", "completed", "cancelled", "resource-limit", "error"].includes(value.status) &&
    typeof value.reason === "string" && !!value.reason.trim() && value.reason.length <= 1000 &&
    Number.isSafeInteger(value.maxTurns) && value.maxTurns >= 1 && value.maxTurns <= 1000 &&
    Number.isSafeInteger(value.turnsUsed) && value.turnsUsed >= 0 && value.turnsUsed <= value.maxTurns &&
    Number.isSafeInteger(value.maxDurationMs) && value.maxDurationMs >= 60_000 && value.maxDurationMs <= 86_400_000 &&
    Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 && value.elapsedMs <= value.maxDurationMs &&
    Number.isFinite(value.accountedAt) && value.accountedAt > 0 &&
    Number.isInteger(value.noProgress) && value.noProgress >= 0 && value.noProgress <= 2 &&
    Array.isArray(value.progressFingerprints) && value.progressFingerprints.length <= value.turnsUsed &&
    value.progressFingerprints.every(key => typeof key === "string" && /^[a-f0-9]{64}$/.test(key)) &&
    new Set(value.progressFingerprints).size === value.progressFingerprints.length &&
    (value.status !== "completed" || !!value.completion) &&
    (value.completion === undefined || value.status === "completed" && !!value.completion &&
      typeof value.completion.evidence === "string" && !!value.completion.evidence.trim() &&
      value.completion.evidence.length <= 2000 && Number.isFinite(value.completion.verifiedAt) &&
      typeof value.completion.taskId === "string" && /^[0-9a-f-]{36}$/i.test(value.completion.taskId));
}

export function goalInstructions(round: number, objective: Objective) {
  return [
    `HappyMachines objective • attempt ${round}. ${objective.turnsUsed}/${objective.maxTurns} provider turns reserved; ` +
      `${Math.ceil((objective.maxDurationMs - objective.elapsedMs) / 1000)} seconds remain.`,
    "Work toward the user's /goal. Continue only with concrete, observable progress and a safe next step.",
    "Summarize progress, files or deliverables and verification in under 1800 characters. End with one status line.",
    "Goal reached is only a completion report: the objective stops awaiting explicit human verification, never self-approves.",
    "Use Goal paused if blocked, waiting for teammates, awaiting approval or no safe next step. Explain the blocker.",
    "Use Another round needed to continue. Repeated or unobserved progress stops the loop.",
    "Publishing and other consequential external actions require explicit human authorization. A /goal is not that authorization.",
    "This objective's budget covers only this agent. Pause with a blocker if separate team work is required.",
  ].join("\n");
}
