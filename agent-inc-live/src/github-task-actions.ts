import type { Agent, AgentTask } from "../../server/types";

export function canSetGitHubIntent(task: AgentTask): boolean {
  return task.status === "running" && task.repositoryAccess !== "read";
}

export function selectGitHubActionTasks(tasks: readonly AgentTask[], agent: Pick<Agent,
  "id" | "assignmentId" | "archived" | "review" | "githubConnectionRequest">, ceoAgentId?: string): AgentTask[] {
  if (agent.archived) return [];
  return tasks.filter(task => task.agentId === agent.id && task.assignmentId === agent.assignmentId &&
    (task.id === agent.githubConnectionRequest?.taskId || task.githubCreateIntent || task.githubCreatedRepository ||
      task.githubCreatedRepositories?.length || agent.id === ceoAgentId && canSetGitHubIntent(task) ||
      task.status === "running" && /github/i.test(agent.review?.tool ?? "")));
}
