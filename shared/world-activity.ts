/** Semantic work cues shared by the harness projection and room renderer. */
export type WorldWorkstationNotice =
  | "idle"
  | "thinking"
  | "terminal"
  | "checks"
  | "research"
  | "editing"
  | "delegating"
  | "working"
  | "complete"
  | "review"
  | "blocked";

/** Normalized kinds of work that room-authored labels can recognize. */
export type WorkstationTaskActivity = "terminal" | "checks" | "research" | "editing" | "delegating";
export type WorkstationActivityKeywords = Record<WorkstationTaskActivity, readonly string[]>;

export const DEFAULT_WORKSTATION_ACTIVITY_KEYWORDS: WorkstationActivityKeywords = {
  checks: ["test", "check", "lint", "typecheck", "verify", "build"],
  terminal: ["terminal", "shell", "command", "exec", "bash", "powershell"],
  editing: ["edit", "write", "patch", "create file", "apply diff"],
  research: ["search", "read", "inspect", "research", "fetch", "browse"],
  delegating: ["delegate", "subagent", "helper"],
};
