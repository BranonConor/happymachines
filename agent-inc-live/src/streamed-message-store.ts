import type { AssistantStreamUpdate, StreamedAssistantMessage } from "../../server/types";

const drafts = new Map<string, StreamedAssistantMessage>();
const listeners = new Map<string, Set<() => void>>();

export function publishStreamedMessage(update: AssistantStreamUpdate): void {
  if ("discardedMessageId" in update) {
    clearStreamedMessage(update.sessionId, update.discardedMessageId);
    return;
  }
  drafts.set(update.sessionId, update);
  listeners.get(update.sessionId)?.forEach(listener => listener());
}

export function clearStreamedMessage(sessionId: string, messageId: string): void {
  if (drafts.get(sessionId)?.message.id !== messageId) return;
  drafts.delete(sessionId);
  listeners.get(sessionId)?.forEach(listener => listener());
}

export function getStreamedMessage(sessionId: string): StreamedAssistantMessage | null {
  return drafts.get(sessionId) ?? null;
}

export function subscribeToStreamedMessage(sessionId: string, listener: () => void): () => void {
  let current = listeners.get(sessionId);
  if (!current) listeners.set(sessionId, current = new Set());
  current.add(listener);
  return () => {
    current?.delete(listener);
    if (!current?.size) listeners.delete(sessionId);
  };
}
