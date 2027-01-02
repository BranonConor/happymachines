import type { Message } from "../../server/types";

export function visibleConversationMessages(messages: readonly Message[]): Message[] {
  const visible: Message[] = [];
  const repliesByTask = new Map<string, Set<string>>();
  let legacyReplies = new Set<string>();
  for (const message of messages) {
    if ((message.role === "system" && message.content.trim() === "Turn stopped by user.") ||
      message.content.startsWith("Trusted-local autonomy enabled") ||
      message.content.startsWith("Trusted-local autoapproval:")) continue;
    if (message.role === "user") legacyReplies = new Set<string>();
    if (message.role === "assistant" && !message.pending && !message.githubAction) {
      const key = message.content.normalize("NFKC").replace(/[\u00a0\s]+/g, " ").trim();
      if (!key) continue;
      let replies = legacyReplies;
      if (message.taskId) {
        replies = repliesByTask.get(message.taskId) ?? new Set<string>();
        repliesByTask.set(message.taskId, replies);
      }
      if (replies.has(key)) continue;
      replies.add(key);
    }
    visible.push(message);
  }
  return visible;
}
