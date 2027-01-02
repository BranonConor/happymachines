import type { Agent, AgentTask, Message } from "../../server/types";

export function selectGitHubActionMessages(messages: readonly Message[], tasks: readonly AgentTask[],
  agent: Pick<Agent, "id" | "assignmentId" | "archived">): { message: Message; task?: AgentTask }[] {
  return messages.filter(message => message.role === "assistant" && !!message.githubAction)
    .map(message => ({ message, task: agent.archived ? undefined : tasks.find(task => task.id === message.taskId &&
      task.agentId === agent.id && task.assignmentId === agent.assignmentId) }));
}
