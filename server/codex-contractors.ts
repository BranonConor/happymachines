import type { AgentRuntimeEvent } from "./types.js";

type State = "running" | "done" | "error" | "cancelled" | "unknown";

function observedState(value: unknown): State | undefined {
  switch (value) {
    case "running": return "running";
    case "pendingInit": return "unknown";
    case "completed": return "done";
    case "errored": return "error";
    case "interrupted": case "shutdown": return "cancelled";
    case "notFound": return "unknown";
    default: return undefined;
  }
}

/** Track a provider thread rather than each spawn/send/wait tool invocation. */
export class CodexContractors {
  private readonly states = new Map<string, { state: State; order: number }>();
  private readonly calls = new Map<string, { order: number; finished: boolean }>();
  reset() { this.states.clear(); this.calls.clear(); }

  observe(item: Record<string, unknown>, phase: "started" | "completed"): AgentRuntimeEvent[] {
    const events: AgentRuntimeEvent[] = [];
    if (item.type !== "collabAgentToolCall" || typeof item.id !== "string" || !item.id || item.id.length > 200) return events;
    let call = this.calls.get(item.id);
    if (call && phase === "started") return events;
    if (!call) {
      if (this.calls.size >= 256) return events;
      call = { order: this.calls.size + 1, finished: phase === "completed" };
      this.calls.set(item.id, call);
      if (call.finished) return events;
    }
    if (call.finished) return events;
    if (phase === "completed") call.finished = true;
    const reported = item.agentsStates && typeof item.agentsStates === "object"
      ? item.agentsStates as Record<string, { status?: unknown }> : {};
    const ids = new Set([
      ...Object.keys(reported),
      ...(Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds : []),
    ]);
    for (const id of ids) {
      if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) continue;
      const prior = this.states.get(id);
      if (!prior && this.states.size >= 128) continue;
      if (prior && prior.order > call.order) continue;
      const previous = prior?.state;
      const rawStatus = reported[id]?.status;
      const state = observedState(rawStatus) ?? (typeof rawStatus === "string" ? "unknown" : undefined);
      if (!state) continue;
      if (state === "unknown") {
        if (previous === "running") {
          events.push({ type: "tool.execution_complete", data: { toolCallId: `codex-contractor:${id}`, unknown: true } });
        }
        this.states.set(id, { state: previous && previous !== "running" ? previous : state, order: call.order });
        continue;
      }
      if (previous && previous !== "running" && previous !== "unknown" && state === "running" &&
        !["sendInput", "sendMessage", "followupTask", "resumeAgent"].includes(String(item.tool))) continue;
      if (previous === state) {
        this.states.set(id, { state, order: call.order });
        continue;
      }
      // Closing a successfully completed worker doesn't undo delivered work.
      if (previous && previous !== "running" && state === "cancelled" && item.tool === "closeAgent") continue;
      const toolCallId = `codex-contractor:${id}`;
      if (!previous || previous !== "running") {
        events.push({ type: "tool.execution_start", data: { toolCallId, toolName: "task", toolTitle: "Delegated work" } });
      }
      if (state !== "running") {
        events.push({ type: "tool.execution_complete", data: {
          toolCallId, ...(state === "done" ? { result: { status: "completed" } } :
            state === "error" ? { error: { status: "failed" } } : { cancelled: true }),
        } });
      }
      this.states.set(id, { state, order: call.order });
    }
    return events;
  }
}
