import type { AgentTask } from "../../server/types";
import { explicitTaskScopePaths, normalizeTaskFilePath, normalizeTaskRepository, taskPathsOverlap } from "../../shared/task-file-scope";

export type TaskOverlap = {
  taskId: string;
  agentName?: string;
  branch?: string;
  status: "running" | "completed" | "partial";
  files: string[];
  scopeUnknown?: boolean;
};

/** Compare durable changed-file manifests for active, completed, or partial attempts in one repository. */
export function findOverlappingTasks(
  task: AgentTask,
  relatedTasks: readonly AgentTask[],
  agentNames?: ReadonlyMap<string, string>,
): TaskOverlap[] {
  const ownRepository = normalizeTaskRepository(task.diffSnapshot?.repository ?? task.repository);
  const ownPaths = taskScope(task);
  if (!ownRepository) return [];
  const ownWorkItem = task.workItemId ?? task.runGroupId ?? task.id;
  return relatedTasks.flatMap(other => {
    const hasPartialChanges = (other.status === "failed" || other.status === "interrupted" || other.status === "cancelled") &&
      (other.diffSnapshot?.files.length ?? 0) > 0;
    if (other.id === task.id || (other.status !== "running" && other.status !== "completed" && !hasPartialChanges) ||
      (other.workItemId ?? other.runGroupId ?? other.id) === ownWorkItem ||
      task.repositoryAccess === "read" || other.repositoryAccess === "read") return [];
    const otherRepository = normalizeTaskRepository(other.diffSnapshot?.repository ?? other.repository);
    if (otherRepository !== ownRepository) return [];
    const otherPaths = taskScope(other);
    // Only an omitted filename makes the path list incomplete. A clipped patch
    // preview still has a complete scope, so it should not create a false conflict.
    // Older persisted snapshots lack fileListTruncated; keep those conservative.
    const incompleteDiff = (task.diffSnapshot?.fileListTruncated ?? task.diffSnapshot?.truncated) === true ||
      (other.diffSnapshot?.fileListTruncated ?? other.diffSnapshot?.truncated) === true;
    const otherStatus = other.status === "running" ? "running" : other.status === "completed" ? "completed" : "partial";
    const activeScopeNotEstablished = task.status === "running" && other.status === "running" &&
      (!ownPaths.size || !otherPaths.size);
    if (incompleteDiff || activeScopeNotEstablished) {
      return [{
        taskId: other.id,
        agentName: other.agentId === task.agentId ? undefined : agentNames?.get(other.agentId),
        branch: other.diffSnapshot?.branch ?? other.branch,
        status: otherStatus,
        files: [],
        scopeUnknown: true,
      }];
    }
    const overlaps = [...ownPaths].flatMap(ownPath => [...otherPaths]
      .filter(otherPath => taskPathsOverlap(ownPath, otherPath))
      .map(otherPath => ({ ownPath, otherPath })));
    if (!overlaps.length) return [];
    // Prefer concrete changed paths for display. If neither task has touched a
    // file yet, show the declared folder/file scopes that caused the hold.
    const changedPaths = new Set((task.diffSnapshot?.files ?? []).map(file => conflictPathKey(file.path)));
    for (const file of other.diffSnapshot?.files ?? []) changedPaths.add(conflictPathKey(file.path));
    const files = [...new Set(overlaps.flatMap(({ ownPath, otherPath }) => {
      const concrete = [...changedPaths].filter(path => taskPathsOverlap(ownPath, path) && taskPathsOverlap(otherPath, path));
      return concrete.length ? concrete.map(displayDiffPath) : [displayDiffPath(ownPath), displayDiffPath(otherPath)];
    }))].sort();
    return [{
      taskId: other.id,
      agentName: other.agentId === task.agentId ? undefined : agentNames?.get(other.agentId),
      branch: other.diffSnapshot?.branch ?? other.branch,
      status: otherStatus,
      files,
    }];
  });
}

function displayDiffPath(path: string) {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

function conflictPathKey(path: string) {
  return normalizeTaskFilePath(path);
}

function taskScope(task: AgentTask) {
  const paths = explicitTaskScopePaths(task.goal);
  for (const criterion of task.reviewCriteria ?? []) {
    for (const path of explicitTaskScopePaths(criterion)) paths.add(path);
  }
  for (const file of task.diffSnapshot?.files ?? []) {
    const path = conflictPathKey(file.path);
    if (path) paths.add(path);
  }
  return paths;
}
