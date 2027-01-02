import type { AgentRuntimeEvent, NativeWorkerStatus } from "./types.js";

/** Normalize only provider-reported worker identities and states. */
export class CodexWorkerObservations {
  private readonly calls = new Map<string, { order: number; finished: boolean }>();
  private readonly workers = new Map<string, { order: number; status: NativeWorkerStatus; identityConfirmed: boolean }>();

  resetTurn(): void {
    this.calls.clear();
    this.workers.clear();
  }

  observe(item: Record<string, unknown>, phase: "started" | "completed"): AgentRuntimeEvent[] {
    if (item.type !== "collabAgentToolCall" || typeof item.id !== "string" ||
      !item.id || item.id.length > 200) return [];
    let call = this.calls.get(item.id);
    if (!call) {
      if (this.calls.size >= 256) return [];
      call = { order: this.calls.size + 1, finished: false };
      this.calls.set(item.id, call);
    } else if (call.finished || phase === "started") return [];
    if (phase === "completed") call.finished = true;
    if (!item.agentsStates || typeof item.agentsStates !== "object" || Array.isArray(item.agentsStates)) return [];
    const observations: AgentRuntimeEvent[] = [];
    for (const [workerId, value] of Object.entries(item.agentsStates)) {
      if (!/^[\w-]{1,100}$/.test(workerId) || !value || typeof value !== "object" || Array.isArray(value)) continue;
      const rawStatus = (value as Record<string, unknown>).status;
      const status: NativeWorkerStatus | undefined =
        rawStatus === "pendingInit" ? "starting" :
        rawStatus === "running" ? "working" :
        rawStatus === "completed" ? "completed" :
        rawStatus === "errored" ? "failed" :
        rawStatus === "interrupted" ? "interrupted" :
        rawStatus === "shutdown" ? "released" :
        rawStatus === "notFound" ? "unknown" : undefined;
      if (!status) continue;
      const previous = this.workers.get(workerId);
      if (previous && previous.order > call.order) continue;
      if (!previous && this.workers.size >= 128) continue;
      const identityConfirmed = rawStatus !== "notFound";
      this.workers.set(workerId, { order: call.order, status, identityConfirmed });
      if (previous?.status === status && previous.identityConfirmed === identityConfirmed) continue;
      observations.push({ type: "native_worker.observed", data: {
        provider: "codex", workerId, status, identityConfirmed,
      } });
    }
    return observations;
  }
}
