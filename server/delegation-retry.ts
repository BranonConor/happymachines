import type { AgentTaskEventType } from "../shared/agent-task-events.js";

/**
 * Only retry failures that are very likely to be transient and happened before
 * the agent invoked any tools. Anything else may have side effects and belongs
 * in the user's review queue.
 */
export function isSafeAutomaticDelegationRetry(error: string | undefined, traceCount: number,
  hasAssistantOutput = false, savedEvents: readonly AgentTaskEventType[] = []): boolean {
  // Workspace preparation is harness setup, not agent execution; it may have
  // completed before a clear connection refusal. Only observed tool calls
  // make replay unsafe when provider trace rows are missing.
  const hasObservedToolCall = savedEvents.some(type => type.startsWith("tool."));
  // Saved task events are a second source of truth for activity. A provider
  // adapter can miss a trace update during a disconnect even though the
  // harness already observed a tool or workspace action; never replay then.
  if (!error || traceCount !== 0 || hasAssistantOutput || hasObservedToolCall) return false;
  const value = error.toLowerCase();
  // A reset/timeout can happen after a provider accepted the prompt. Only
  // retry clear pre-acceptance failures or an explicit rate-limit rejection.
  return /\b(eai_again|econnrefused|enetunreach|ehostunreach|enotfound)\b/.test(value) ||
    /\brate limit(?:ed)?\b/.test(value) || /\bhttp\s*429\b/.test(value);
}
