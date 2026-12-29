import type { AssistantStreamUpdate, StreamedAssistantMessage } from "../../server/types";

const drafts = new Map<string, StreamedAssistantMessage>();
const listeners = new Map<string, Set<() => void>>();
const rosterListeners = new Set<() => void>();
let rosterRevision = 0;

function notifyRoster(): void {
  rosterRevision++;
  rosterListeners.forEach(listener => listener());
}

export function subscribeToStreamedRoster(listener: () => void): () => void {
  rosterListeners.add(listener);
  return () => { rosterListeners.delete(listener); };
}

export function streamedRosterRevision(): number { return rosterRevision; }

export function publishStreamedMessage(update: AssistantStreamUpdate): void {
  if ("discardedMessageId" in update) {
    clearStreamedMessage(update.sessionId, update.discardedMessageId);
    return;
  }
  const previous = drafts.get(update.sessionId);
  drafts.set(update.sessionId, update);
  if (!previous || previous.message.id !== update.message.id ||
      !!previous.message.content.trim() !== !!update.message.content.trim()) notifyRoster();
  listeners.get(update.sessionId)?.forEach(listener => listener());
}

export function clearStreamedMessage(sessionId: string, messageId: string): void {
  if (drafts.get(sessionId)?.message.id !== messageId) return;
  drafts.delete(sessionId);
  notifyRoster();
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
