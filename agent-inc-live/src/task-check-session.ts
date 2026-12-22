type CheckResult = {
  name: string;
  result: "passed" | "failed" | "blocked";
  summary: string;
  output: string;
  codeFingerprint?: string;
};

type CheckState = {
  running: boolean;
  stopping: boolean;
  result: CheckResult | null;
  error: string;
};

type RunRequest = { action: "run"; name: string } |
  { action: "run-recommended"; profileId: string; profileFingerprint: string };

const emptyState: CheckState = { running: false, stopping: false, result: null, error: "" };

export function taskCheckFreshness(checked?: string, displayed?: string): "current" | "stale" | "unknown" {
  return !checked || !displayed ? "unknown" : checked === displayed ? "current" : "stale";
}

export class TaskCheckSession {
  private states: Record<string, CheckState> = {};
  private listeners = new Set<() => void>();

  constructor(private readonly request: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {}

  getSnapshot = () => this.states;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private update(taskId: string, patch: Partial<CheckState>) {
    this.states = { ...this.states, [taskId]: { ...(this.states[taskId] ?? emptyState), ...patch } };
    for (const listener of this.listeners) listener();
  }

  async run(taskId: string, request: RunRequest) {
    const state = this.states[taskId];
    if (state?.running || state?.stopping) return;
    this.update(taskId, { running: true, result: null, error: "" });
    try {
      const response = await this.request("/api/task-checks", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId, ...request }) });
      const result = await response.json() as Partial<CheckResult> & { error?: string };
      if (!response.ok) throw new Error(result.error || "Project check could not run.");
      if (!result.result || !["passed", "failed", "blocked"].includes(result.result) || !result.summary) {
        throw new Error("Project check returned an incomplete result.");
      }
      this.update(taskId, { result: { name: result.name ?? (request.action === "run" ? request.name : "Recommended checks"),
        result: result.result, summary: result.summary, output: result.output ?? "", codeFingerprint: result.codeFingerprint } });
    } catch (error) {
      this.update(taskId, { error: error instanceof Error ? error.message : "Project check failed." });
    } finally {
      this.update(taskId, { running: false });
    }
  }

  async stop(taskId: string) {
    const state = this.states[taskId];
    if (!state?.running || state.stopping) return;
    this.update(taskId, { stopping: true, error: "" });
    try {
      const response = await this.request("/api/task-checks", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "stop", taskId }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Project check could not stop.");
    } catch (error) {
      this.update(taskId, { error: error instanceof Error ? error.message : "Project check could not stop." });
    } finally {
      this.update(taskId, { stopping: false });
    }
  }
}
