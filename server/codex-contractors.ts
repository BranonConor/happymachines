import type { AgentRuntimeEvent } from "./types.js";

type State = "running" | "done" | "error" | "cancelled" | "unknown";

function observedState(value: unknown): State | undefined {
  switch (value) {
    case "pendingInit": case "running": return "running";
    case "completed": return "done";
    case "errored": return "error";
    case "interrupted": case "shutdown": return "cancelled";
    case "notFound": return "unknown";
    default: return undefined;
  }
}

/** Track a provider thread rather than each spawn/send/wait tool invocation. */
export class CodexContractors {
  private readonly states = new Map<string, State>();
  reset() { this.states.clear(); }

  observe(item: Record<string, unknown>): AgentRuntimeEvent[] {
    const events: AgentRuntimeEvent[] = [];
    if (item.type !== "collabAgentToolCall") return events;
    const reported = item.agentsStates && typeof item.agentsStates === "object"
      ? item.agentsStates as Record<string, { status?: unknown }> : {};
    const ids = new Set([
      ...Object.keys(reported),
      ...(Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds : []),
    ]);
    for (const id of ids) {
      if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) continue;
      const previous = this.states.get(id);
      const state = observedState(reported[id]?.status) ??
        (item.tool === "spawnAgent" && item.status === "completed" ? "running" : undefined);
      if (!state || previous === state || state === "unknown") continue;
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
      this.states.set(id, state);
    }
    return events;
  }
}
