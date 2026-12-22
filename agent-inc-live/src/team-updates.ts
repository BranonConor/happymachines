import type { Agent, AgentPersona, AgentTask, AgentVerificationRecord, AgentWorkItem, Meeting, ProjectPolicy } from "../../server/types";
import { TEAM_RECAP_PROMPT, TEAM_RECOVERY_PROMPT, TEAM_FOLLOWUP_PROMPT } from "../../shared/team-recap.js";
import { taskHasReviewableChanges, taskReviewHasLaterCodeChanges, taskVerificationSequence,
  verificationHasLaterCodeChanges } from "../../server/task-review-evidence";
import { changesRequestedMeetingDependency, failedMeetingDependency, usedEarlierPrerequisiteCode } from "../../server/meeting-dependencies";
import { teamSuccessChecks, type TeamSuccessCheck } from "../../shared/team-delegation.js";

const states = ["attention", "review", "working", "queued", "finished", "stopped"] as const;
type TeamState = typeof states[number];

export type TeamDeskNotice = "attention" | "review" | "result" | "working" | "queued";
export type TeamResultReceipt = { at: number; ids: string[] };

export function hasTeamDeskNotice(tone: string | undefined): tone is TeamDeskNotice {
  return tone === "attention" || tone === "review" || tone === "result" || tone === "working" || tone === "queued";
}

/** Return a forward-only read receipt for deliberate team-result acknowledgements. */
export function advanceTeamResultsReceipt(seen: ReadonlyMap<string, number>, managerId: string,
  newestResult: number | undefined): Map<string, number> | undefined {
  if (!managerId || newestResult === undefined || !Number.isFinite(newestResult) || newestResult <= 0 ||
    newestResult <= (seen.get(managerId) ?? 0)) return undefined;
  return new Map(seen).set(managerId, newestResult);
}

export function advanceTeamResultReceipt(seen: ReadonlyMap<string, TeamResultReceipt>, managerId: string,
  newestResult: number | undefined, resultIds: readonly string[] | undefined): Map<string, TeamResultReceipt> | undefined {
  const current = seen.get(managerId);
  if (!managerId || newestResult === undefined || !Number.isFinite(newestResult) || newestResult <= 0 ||
    !resultIds?.length || current && newestResult < current.at) return undefined;
  const ids = (newestResult === current?.at ? [...new Set([...current.ids, ...resultIds])] : [...new Set(resultIds)])
    .slice(-256);
  return new Map(seen).set(managerId, { at: newestResult, ids });
}

const stateLabel: Record<TeamState, string> = {
  attention: "need attention", review: "ready for review", working: "working",
  queued: "waiting", finished: "finished", stopped: "stopped",
};

type TeamUpdate = {
  id: string;
  meetingId?: string;
  orchestrationRootWorkItemId?: string;
  orchestrationStopped?: boolean;
  orchestrationStopPending?: boolean;
  canStopOrchestration?: boolean;
  updatedAt: number;
  goal: string;
  detail?: string;
  state: TeamState;
  counts: Partial<Record<TeamState, number>>;
  teammates?: TeamOwnerUpdate[];
  plannedTasks?: { brief: string; suggestedAgentId?: string; successCriteria?: string[] }[];
  newResults: number;
  latestNewResultAt?: number;
  newestUnseenResultIds?: string[];
};

export type TeamOwnerUpdate = {
  agentId: string;
  /** Exact saved teammate run represented by this row. */
  taskId?: string;
  brief: string;
  successCriteria?: string[];
  successChecks?: TeamSuccessCheck[];
  verification?: TeamVerificationUpdate;
  state: TeamState;
  ownerState?: TeamState;
  detail?: string;
  /** Saved teammate response, separate from progress and review status. */
  result?: string;
  /** Current automated review note; omitted when it no longer matches the code. */
  reviewAdvisory?: string;
  reviewTask?: { taskId: string; repository: string; branch: string };
  revisionTask?: { taskId: string; repository: string; branch: string };
  recoveryTaskId?: string;
  retry?: { taskId: string | null; assignmentId?: string };
  newResultAt?: number;
  newResultCount?: number;
  newResultIds?: string[];
  reassignedFrom?: string;
  usedEarlierCode?: boolean;
  reconnecting?: boolean;
  reconnectAvailable?: boolean;
  nestedWork?: NestedTeamWork[];
};

export type NestedTeamWork = {
  agentId: string;
  meetingId: string;
  depth: number;
  taskId?: string;
  brief: string;
  successCriteria?: string[];
  successChecks?: TeamSuccessCheck[];
  verification?: TeamVerificationUpdate;
  state: TeamState;
  detail?: string;
  result?: string;
  reviewAdvisory?: string;
  resultAt?: number;
  resultId?: string;
  newResult?: boolean;
  reviewTask?: { taskId: string; repository: string; branch: string };
  retry?: TeamOwnerUpdate["retry"];
};

export type TeamVerificationUpdate = { source: "HappyMachines" | "Agent-reported";
  result: AgentVerificationRecord["result"]; current: boolean; summary: string };

function latestTeamVerification(task: AgentTask | undefined): TeamVerificationUpdate | undefined {
  if (!task?.verifications?.length) return undefined;
  const verification = task.verifications.reduce((latest, item) => item.sequence > latest.sequence ? item : latest);
  return { source: verification.source === "harness" ? "HappyMachines" : "Agent-reported",
    result: verification.result, current: !verificationHasLaterCodeChanges(task, verification), summary: verification.summary };
}

export function teamOwnerRetry(owner: Meeting["owners"][number], task?: AgentTask): TeamOwnerUpdate["retry"] {
  if (owner.status !== "failed" && owner.status !== "interrupted") return undefined;
  // Replacing an invalid worktree has its own recovery action in chat.
  if (task?.recoveryAction === "fresh-worktree") return undefined;
  return { taskId: owner.taskId ?? null, assignmentId: owner.assignmentId };
}

export const teamOwnerLabel: Record<TeamState, string> = {
  attention: "Needs attention", review: "Ready for review", working: "Working",
  queued: "Waiting", finished: "Finished", stopped: "Stopped",
};

/** Keep urgent work visible when its new-result receipt has not been read yet. */
export function teamOwnerBadgeLabel(state: TeamState, hasNewResult: boolean): string {
  return state === "attention" || state === "review" ? teamOwnerLabel[state] :
    hasNewResult ? "New result" : teamOwnerLabel[state];
}

function successChecksFor(criteria: readonly string[] | undefined, task: AgentTask | undefined,
  savedReview?: { criteria: readonly ("met" | "needs-work" | "not-checked")[] }): TeamSuccessCheck[] | undefined {
  const humanCriteria = task?.humanReview?.criteria ?? savedReview?.criteria;
  if (humanCriteria && !(task && taskReviewHasLaterCodeChanges(task))) {
    return teamSuccessChecks(criteria, humanCriteria);
  }
  const automated = currentAutomatedReview(task);
  return teamSuccessChecks(criteria, undefined, automated?.criteria.map(item => item.status));
}

function currentAutomatedReview(task: AgentTask | undefined): AgentTask["automatedReview"] | undefined {
  const automated = task?.automatedReview;
  const fingerprint = task?.diffSnapshot?.contentFingerprint;
  const verificationSequence = task ? taskVerificationSequence(task) : 0;
  const reviewedSequence = automated?.verificationSequence ?? (verificationSequence ? -1 : 0);
  const automatedIsCurrent = !!automated && !!fingerprint && automated.codeFingerprint === fingerprint &&
    reviewedSequence === verificationSequence;
  return automatedIsCurrent ? automated : undefined;
}

function ownerOutcome(owner: Meeting["owners"][number], owners: Meeting["owners"], task?: AgentTask,
  tasksByRequestId?: ReadonlyMap<string, AgentTask>, archivedAgentIds?: ReadonlySet<string>,
  currentAssignmentIds?: ReadonlyMap<string, string>, editAccess?: ReadonlyMap<string, boolean>): Pick<TeamOwnerUpdate, "state" | "detail" | "result" | "reviewAdvisory"> & {
    actionableReviewTask?: AgentTask;
    evidenceTask: AgentTask | undefined;
    resultAt?: number;
    resultId?: string;
  } {
  // An automatic review can queue a revision while its teammate finishes
  // another turn. Follow that durable request so the manager sees live
  // progress instead of an old "needs changes" result.
  let currentOwner = owner;
  let currentTask = task;
  const visited = new Set<string>();
  while (currentTask) {
    const review = currentTask.humanReview;
    const requestId = review?.decision === "changes-requested" ? review.revisionRequestId : undefined;
    if (!requestId || visited.has(requestId)) break;
    visited.add(requestId);
    const revision = tasksByRequestId?.get(requestId);
    if (!revision) {
      if (archivedAgentIds?.has(currentTask.agentId)) return { evidenceTask: undefined, state: "attention",
        detail: "The requested revision is blocked because this teammate is archived." };
      const currentAssignmentId = currentAssignmentIds?.get(currentTask.agentId);
      if (currentAssignmentId && currentAssignmentId !== currentTask.assignmentId) return {
        evidenceTask: undefined, state: "attention",
        detail: "The requested revision is blocked because this teammate moved to a different assignment.",
      };
      const canEdit = currentTask.repository && currentTask.repositoryAccess === "edit"
        ? editAccess?.get(`${currentTask.agentId}\0${currentTask.repository.toLowerCase()}`) : undefined;
      if (canEdit === false) return { evidenceTask: undefined, state: "attention",
        detail: `The requested revision is blocked because this teammate no longer has Edit access to ${currentTask.repository}.` };
      return { evidenceTask: undefined, state: "queued", detail: "Revision is waiting for the teammate to become free." };
    }
    if (revision.agentId !== currentTask.agentId || revision.retryOfTaskId !== currentTask.id) {
      return { evidenceTask: undefined, state: "attention", detail: "The saved revision could not be linked to this teammate's work." };
    }
    if (revision.status === "running") {
      const step = revision.publishedPlan?.steps.find(item => item.status === "running")?.title;
      return { evidenceTask: revision, state: "working", detail: step ? `Revising: ${step}` : "Working through the requested changes." };
    }
    if (revision.status === "failed" || revision.status === "interrupted") {
      return { evidenceTask: revision, state: "attention", detail: revision.error ?? "The teammate could not finish the requested revision." };
    }
    if (revision.status === "cancelled") return { evidenceTask: revision, state: "stopped" };
    currentTask = revision;
    currentOwner = { ...currentOwner, taskId: revision.id, status: "completed", outcome: undefined };
  }
  owner = currentOwner;
  task = currentTask;
  switch (owner.status) {
    case "failed":
    case "interrupted":
      return { evidenceTask: task, state: "attention", detail: owner.error ?? task?.error ??
        (owner.status === "failed" ? "A teammate could not finish this task." : "A teammate's work was interrupted.") };
    case "cancelled":
      return { evidenceTask: task, state: "stopped" };
    case "running": {
      const currentStep = task?.publishedPlan?.steps.find(step => step.status === "running");
      return { evidenceTask: task, state: "working", detail: currentStep?.title ? `Current step: ${currentStep.title}` : undefined };
    }
    case "completed": {
      const review = task?.humanReview ?? owner.outcome?.review;
      if (review?.decision === "changes-requested") {
        return { evidenceTask: task, state: "attention", detail: "A teammate's result needs changes." };
      }
      const verification = latestTeamVerification(task);
      if (verification?.current && (verification.result === "failed" || verification.result === "blocked")) {
        return { evidenceTask: task, state: "attention", detail: `${verification.source} check ${verification.result}: ${verification.summary}`,
          actionableReviewTask: task };
      }
      const reviewIsStale = task ? taskReviewHasLaterCodeChanges(task) : owner.outcome?.review?.stale;
      if (reviewIsStale) return { evidenceTask: task, state: "review", detail: "New code needs your review.", actionableReviewTask: task };
      const hasChanges = task ? taskHasReviewableChanges(task) : !!owner.outcome?.diff?.files.length;
      const summary = task?.finalSummary ?? owner.outcome?.finalSummary;
      const state = !review && hasChanges ? "review" : "finished";
      const advisory = state === "review" ? currentAutomatedReview(task) : undefined;
      // Keep `detail` compatible for existing saved consumers. The UI reads
      // the explicit result/review fields and avoids rendering this alias twice.
      return { evidenceTask: task, state, detail: advisory?.summary ?? summary,
        result: summary, reviewAdvisory: advisory?.summary,
        ...(state === "finished" ? { resultAt: task?.completedAt ?? owner.outcome?.completedAt,
          resultId: task?.id ?? owner.taskId } : {}),
        ...(!review && hasChanges && task ? { actionableReviewTask: task } : {}) };
    }
    default: {
      const blocked = owner.dependsOn?.length &&
        (failedMeetingDependency(owners, owner.agentId) || changesRequestedMeetingDependency(owners, owner.agentId));
      return blocked ? { evidenceTask: task, state: "attention", detail: owner.waitingReason ??
        "An earlier task in this handoff needs attention." } : { evidenceTask: task, state: "queued",
          detail: owner.waitingReason?.trim() || (owner.dependsOn?.length
            ? "Waiting for prerequisite teammate work to finish."
            : "Waiting for this teammate to start the task.") };
    }
  }
}

function activeRevisionTask(task: AgentTask | undefined, tasksById: ReadonlyMap<string, AgentTask>,
  tasksByRequestId: ReadonlyMap<string, AgentTask>): AgentTask | undefined {
  if (!task) return undefined;
  if (task.status === "running" && task.retryOfTaskId) {
    const parent = tasksById.get(task.retryOfTaskId);
    if (parent?.agentId === task.agentId && parent.humanReview?.decision === "changes-requested" &&
      parent.humanReview.revisionRequestId === task.requestId) return task;
  }
  let current = task;
  const visited = new Set<string>();
  while (true) {
    const review = current.humanReview;
    const requestId = review?.decision === "changes-requested" ? review.revisionRequestId : undefined;
    if (!requestId || visited.has(requestId)) return undefined;
    visited.add(requestId);
    const revision = tasksByRequestId.get(requestId);
    if (!revision) return undefined;
    if (revision.agentId !== current.agentId || revision.retryOfTaskId !== current.id) return undefined;
    if (revision.status === "running") return revision;
    if (revision.status !== "completed") return undefined;
    current = revision;
  }
  return undefined;
}

export type TeamUpdateRoom = {
  agents?: readonly (Pick<Agent, "id" | "archived"> & Partial<Pick<Agent, "assignmentId" | "personaId">>)[];
  agentReconnects?: readonly Pick<Agent, "id" | "providerReconnect" | "phase" | "sessionConnection">[];
  personas?: readonly Pick<AgentPersona, "id" | "name" | "repositoryPolicies">[];
  projects?: readonly Pick<ProjectPolicy, "repository" | "sharedWrite">[];
  tasks?: readonly AgentTask[];
  meetings?: readonly Meeting[];
  workItems?: readonly Pick<AgentWorkItem, "id" | "activeRunId" | "runIds" | "delegationProposals" | "orchestrationRootWorkItemId" | "orchestrationCancelledAt" | "orchestrationStopPending">[];
};

export type TeamManagerUpdateStatus = {
  updates: TeamUpdate[];
  detail: string;
  newestUnseenResult?: number;
  newestUnseenResultIds: string[];
  shortLabel: string;
  tone: TeamDeskNotice | undefined;
};

/** Keep the overview focused on the managers whose team work needs attention first. */
export function prioritizeTeamManagerUpdates<T extends { id: string }>(
  agents: readonly T[], statuses: ReadonlyMap<string, TeamManagerUpdateStatus>, limit = 3,
) {
  const priority = (tone: TeamDeskNotice | undefined) => tone === "attention" ? 0 : tone === "review" ? 1 :
    tone === "result" ? 2 : tone === "working" ? 3 : tone === "queued" ? 4 : 5;
  return agents.flatMap(agent => {
    const status = statuses.get(agent.id);
    return status ? [{ agent, status }] : [];
  }).sort((left, right) => priority(left.status.tone) - priority(right.status.tone) ||
    (right.status.newestUnseenResult ?? 0) - (left.status.newestUnseenResult ?? 0) ||
    left.agent.id.localeCompare(right.agent.id))
    .slice(0, Math.max(0, Math.floor(limit)));
}

export function teamUpdatesByManager(room: TeamUpdateRoom | undefined,
  seenThrough?: ReadonlyMap<string, number | TeamResultReceipt>): Map<string, TeamManagerUpdateStatus> {
  const tasks = room?.tasks ?? [];
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const tasksByRequestId = new Map(tasks.flatMap(task => task.requestId ? [[task.requestId, task] as const] : []));
  const archivedAgentIds = new Set((room?.agents ?? []).filter(agent => agent.archived).map(agent => agent.id));
  const currentAssignmentIds = new Map((room?.agents ?? []).flatMap(agent => agent.assignmentId
    ? [[agent.id, agent.assignmentId] as const] : []));
  const personasById = new Map((room?.personas ?? []).map(persona => [persona.id, persona]));
  const editAccess = new Map<string, boolean>();
  for (const agent of room?.agents ?? []) {
    if (!agent.personaId) continue;
    const persona = personasById.get(agent.personaId);
    if (!persona) continue;
    for (const project of room?.projects ?? []) {
      const name = project.repository.fullName.toLowerCase();
      const policy = persona.repositoryPolicies?.find(item => item.fullName.toLowerCase() === name);
      editAccess.set(`${agent.id}\0${name}`, !policy?.excluded && (policy ? !!policy.write : !!project.sharedWrite));
    }
  }
  const items = new Map((room?.workItems ?? []).map(item => [item.id, item]));
  const meetings = (room?.meetings ?? []).filter(meeting => meeting.sourceTaskId && meeting.status === "completed");
  const meetingsBySourceTask = new Map<string, Meeting[]>();
  for (const meeting of meetings) {
    const sourceTaskId = meeting.sourceTaskId!;
    const children = meetingsBySourceTask.get(sourceTaskId) ?? [];
    children.push(meeting);
    meetingsBySourceTask.set(sourceTaskId, children);
  }
  const delegatedProgress = (task: AgentTask, managerId: string, visited = new Set<string>(), depth = 1): {
    states: TeamState[]; details: string[]; latestCompletedAt: number; work: NestedTeamWork[];
  } => {
    if (visited.has(task.id)) return { states: [], details: [], latestCompletedAt: 0, work: [] };
    const nextVisited = new Set(visited).add(task.id);
    const states: TeamState[] = [];
    const details: string[] = [];
    const work: NestedTeamWork[] = [];
    let latestCompletedAt = 0;
    for (const childMeeting of meetingsBySourceTask.get(task.id) ?? []) {
      if (childMeeting.sourceAgentId !== task.agentId) continue;
      for (const owner of childMeeting.owners) {
        const savedChildTask = owner.taskId ? tasksById.get(owner.taskId) : undefined;
        const childTask = savedChildTask?.agentId === owner.agentId && savedChildTask.sourceMeetingId === childMeeting.id
          ? savedChildTask : undefined;
        const outcome = ownerOutcome(owner, childMeeting.owners, childTask, tasksByRequestId, archivedAgentIds,
          currentAssignmentIds, editAccess);
        const nested = childTask ? delegatedProgress(childTask, managerId, nextVisited, depth + 1) : undefined;
        const reviewTask = outcome.actionableReviewTask;
        const pendingProposal = childTask?.delegationProposals?.find(proposal => proposal.status === "pending");
        const reviewTarget = (outcome.state === "review" || outcome.state === "attention") && reviewTask?.repositoryAccess !== "read" &&
          reviewTask?.repository && reviewTask.branch
          ? { taskId: reviewTask.id, repository: reviewTask.repository, branch: reviewTask.branch } : undefined;
        const resultAt = outcome.state === "finished" ? outcome.resultAt : undefined;
        const resultId = outcome.state === "finished" ? outcome.resultId ?? childTask?.id ??
          `${childMeeting.id}:${owner.agentId}:${owner.task}` : undefined;
        const receipt = seenThrough?.get(managerId);
        const seenAt = typeof receipt === "number" ? receipt : receipt?.at ?? 0;
        const newResult = resultAt !== undefined && resultId !== undefined && (resultAt > seenAt ||
          resultAt === seenAt && typeof receipt !== "number" && !receipt?.ids.includes(resultId));
        work.push({ agentId: owner.agentId, meetingId: childMeeting.id, depth, taskId: childTask?.id,
          brief: owner.task, successCriteria: owner.reviewCriteria,
          successChecks: successChecksFor(owner.reviewCriteria, outcome.evidenceTask,
            outcome.evidenceTask === childTask ? owner.outcome?.review : undefined),
          verification: latestTeamVerification(outcome.evidenceTask),
          state: pendingProposal ? "queued" : outcome.state,
          detail: pendingProposal?.waitingReason ?? outcome.detail,
          result: outcome.result, reviewAdvisory: outcome.reviewAdvisory,
          resultAt, resultId, newResult,
          reviewTask: reviewTarget, retry: teamOwnerRetry(owner, childTask) });
        if (nested?.work.length) work.push(...nested.work);
        if (pendingProposal) {
          states.push("queued");
          details.push(pendingProposal.waitingReason ?? "Waiting for the teammate's team to start.");
        } else if (nested?.states.length && outcome.state === "finished") {
          states.push(...nested.states);
          details.push(...nested.details);
        } else {
          states.push(outcome.state);
          if (outcome.detail) details.push(outcome.detail);
        }
        latestCompletedAt = Math.max(latestCompletedAt, childTask?.completedAt ?? owner.outcome?.completedAt ?? 0,
          nested?.latestCompletedAt ?? 0);
      }
    }
    return { states, details, latestCompletedAt,
      work: [...new Map(work.map(item => [item.taskId ?? `${item.meetingId}:${item.agentId}:${item.brief}`, item])).values()] };
  };
  const handoffTaskIds = new Set(meetings.map(meeting => meeting.sourceTaskId));
  const byManager = new Map<string, TeamUpdate[]>();
  const add = (managerId: string, update: TeamUpdate) => {
    const updates = byManager.get(managerId) ?? [];
    updates.push(update);
    byManager.set(managerId, updates);
  };

  for (const meeting of meetings) {
    const sourceTask = tasksById.get(meeting.sourceTaskId!);
    const sourceItem = sourceTask ? items.get(sourceTask.workItemId ?? sourceTask.runGroupId ?? sourceTask.id) : undefined;
    const orchestrationRootWorkItemId = sourceItem?.orchestrationRootWorkItemId ??
      (meeting.automaticDelegation ? sourceItem?.id : undefined);
    const rootItem = orchestrationRootWorkItemId ? items.get(orchestrationRootWorkItemId) : undefined;
    const managerId = meeting.sourceAgentId ?? tasksById.get(meeting.sourceTaskId!)?.agentId;
    if (!managerId || !meeting.owners.length) continue;
    const teammates = meeting.owners.map<TeamOwnerUpdate>(owner => {
      const savedTask = owner.taskId ? tasksById.get(owner.taskId) : undefined;
      const task = savedTask?.agentId === owner.agentId ? savedTask : undefined;
      const baseOutcome = ownerOutcome(owner, meeting.owners, task, tasksByRequestId, archivedAgentIds,
        currentAssignmentIds, editAccess);
      const nested = task ? delegatedProgress(task, managerId) : undefined;
      const pendingProposal = task?.delegationProposals?.find(proposal => proposal.status === "pending");
      const incompleteNested = nested?.states.filter(state => state !== "finished" && state !== "stopped") ?? [];
      const nestedCounts: Partial<Record<TeamState, number>> = {};
      for (const state of incompleteNested) nestedCounts[state] = (nestedCounts[state] ?? 0) + 1;
      const nestedSummary = states.flatMap(state => nestedCounts[state]
        ? [`${nestedCounts[state]} ${stateLabel[state]}`] : []).join(", ");
      const nestedState = states.find((state): state is Exclude<TeamState, "finished" | "stopped"> =>
        incompleteNested.some(candidate => candidate === state)) ?? "working";
      const nestedDetail = pendingProposal
        ? pendingProposal.waitingReason ?? "Waiting for the teammate's team to start."
        : incompleteNested.length
          ? `Delegated work: ${nestedSummary}.`
          : nested?.details.join(" · ");
      let outcome: Pick<TeamOwnerUpdate, "state" | "detail" | "result" | "reviewAdvisory"> = baseOutcome;
      if (baseOutcome.state === "attention" || baseOutcome.state === "review") {
        outcome = { ...baseOutcome, state: baseOutcome.state === "review" && nestedState === "attention" ? "attention" : baseOutcome.state,
          detail: [baseOutcome.detail, nestedDetail].filter(Boolean).join(" · ") || undefined };
      } else if (pendingProposal) {
        outcome = { ...baseOutcome, state: baseOutcome.state === "working" ? "working" : "queued",
          detail: [baseOutcome.detail, pendingProposal.waitingReason ?? "Waiting for the teammate's team to start."]
            .filter(Boolean).join(" · ") };
      } else if (incompleteNested.length) {
        outcome = { ...baseOutcome, state: baseOutcome.state === "working" ? "working" : nestedState,
          detail: [baseOutcome.detail, baseOutcome.state === "stopped" ? "This teammate's turn was stopped." : undefined,
            `Delegated work: ${nestedSummary}.`].filter(Boolean).join(" · ") };
      } else if (nested?.states.length) {
        outcome = { ...baseOutcome, detail: [baseOutcome.detail, ...nested.details].filter(Boolean).join(" · ") || undefined };
      }
      const actionableReviewTask = baseOutcome.actionableReviewTask;
      const reviewTask = (baseOutcome.state === "review" || baseOutcome.state === "attention") && actionableReviewTask?.repositoryAccess !== "read" &&
        actionableReviewTask?.repository && actionableReviewTask.branch ?
        { taskId: actionableReviewTask.id, repository: actionableReviewTask.repository, branch: actionableReviewTask.branch } : undefined;
      const connection = room?.agentReconnects?.find(agent => agent.id === owner.agentId);
      const reconnecting = connection?.sessionConnection !== "paused" && !!connection?.providerReconnect;
      const reconnectAvailable = connection?.sessionConnection === "paused" || connection?.phase === "error" && !reconnecting;
      if (reconnectAvailable && outcome.state === "queued") {
        outcome = { ...outcome, state: "attention" };
      }
      const activeRevision = activeRevisionTask(task, tasksById, tasksByRequestId);
      const revisionTask = activeRevision?.repositoryAccess !== "read" && activeRevision?.repository && activeRevision.branch
        ? { taskId: activeRevision.id, repository: activeRevision.repository, branch: activeRevision.branch } : undefined;
      const receipt = seenThrough?.get(managerId);
      const seenAt = typeof receipt === "number" ? receipt : receipt?.at ?? 0;
      const candidates = [
        ...(baseOutcome.state === "finished" && baseOutcome.result && baseOutcome.resultAt !== undefined
          ? [{ at: baseOutcome.resultAt, id: baseOutcome.resultId ?? task?.id ?? `${meeting.id}:${owner.agentId}:${owner.task}` }] : []),
        ...(nested?.work.filter(item => item.state === "finished" && item.resultAt !== undefined)
          .map(item => ({ at: item.resultAt!, id: item.resultId ?? item.taskId ?? `${item.meetingId}:${item.agentId}:${item.brief}` })) ?? []),
      ].filter(result => Number.isFinite(result.at) && (result.at > seenAt ||
        result.at === seenAt && typeof receipt !== "number" && !receipt?.ids.includes(result.id)));
      const resultTimestamps = candidates.map(result => result.at);
      const newResultCount = candidates.length;
      const newResultAt = newResultCount ? Math.max(...resultTimestamps) : undefined;
      const newResultIds = newResultAt === undefined ? [] : [...new Set(candidates
        .filter(result => result.at === newResultAt).map(result => result.id))];
      const reassignment = meeting.reassignments?.slice().reverse().find(change =>
        change.toAgentId === owner.agentId && change.task === owner.task);
      const visibleOutcome = { state: outcome.state, detail: outcome.detail,
        result: outcome.result, reviewAdvisory: outcome.reviewAdvisory };
      return { agentId: owner.agentId, taskId: task?.id, brief: owner.task, successCriteria: owner.reviewCriteria,
      successChecks: successChecksFor(owner.reviewCriteria, baseOutcome.evidenceTask,
          baseOutcome.evidenceTask === task ? owner.outcome?.review : undefined),
        verification: latestTeamVerification(baseOutcome.evidenceTask),
        ...visibleOutcome, ownerState:
        reconnectAvailable && outcome.state === "attention" ? "attention" : baseOutcome.state, reviewTask, revisionTask,
        ...(nested?.work.length ? { nestedWork: nested.work } : {}),
        ...(reconnecting ? { detail: [outcome.detail, "The teammate is reconnecting. Queued work will start when their session returns."].filter(Boolean).join(" · ") } :
          reconnectAvailable ? { detail: [outcome.detail, "The teammate's session is offline. Reconnect them before they can take more work."].filter(Boolean).join(" · ") } : {}),
        recoveryTaskId: task?.recoveryAction === "fresh-worktree" ? task.id : undefined,
        retry: teamOwnerRetry(owner, task), newResultAt, newResultCount, newResultIds,
        ...(reconnecting ? { reconnecting: true } : {}),
        ...(reconnectAvailable ? { reconnectAvailable: true } : {}),
        usedEarlierCode: usedEarlierPrerequisiteCode(meeting, owner, tasksById),
        reassignedFrom: reassignment?.automatic ? reassignment.fromAgentId : undefined };
    }).sort((a, b) => teamUpdatePriority(a.state, a.newResultAt) - teamUpdatePriority(b.state, b.newResultAt) ||
      (b.newResultAt ?? 0) - (a.newResultAt ?? 0));
    const counts: TeamUpdate["counts"] = {};
    for (const teammate of teammates) {
      const ownerState = teammate.ownerState ?? teammate.state;
      counts[ownerState] = (counts[ownerState] ?? 0) + 1;
      for (const work of teammate.nestedWork ?? []) counts[work.state] = (counts[work.state] ?? 0) + 1;
    }
    const state = states.find(state => counts[state])!;
    const rootTasks = orchestrationRootWorkItemId ? (room?.workItems ?? [])
      .filter(item => item.id === orchestrationRootWorkItemId || item.orchestrationRootWorkItemId === orchestrationRootWorkItemId)
      .flatMap(item => item.runIds.map(id => tasksById.get(id)).filter((task): task is AgentTask => !!task)) : [];
    const rootHasRunningTask = rootTasks.some(task => task.status === "running");
    const orchestrationStopped = !!rootItem?.orchestrationCancelledAt && !rootItem.orchestrationStopPending && !rootHasRunningTask &&
      !counts.working && !counts.queued;
    const newResults = teammates.filter(teammate => teammate.newResultAt !== undefined);
    add(managerId, { id: meeting.id, meetingId: meeting.id, orchestrationRootWorkItemId,
      orchestrationStopped,
      orchestrationStopPending: !!rootItem?.orchestrationCancelledAt && !orchestrationStopped &&
        (!!rootItem.orchestrationStopPending || rootHasRunningTask || !!(counts.working || counts.queued)),
      canStopOrchestration: !!orchestrationRootWorkItemId && !orchestrationStopped &&
        (!!rootItem?.orchestrationCancelledAt || rootHasRunningTask || !!(counts.working || counts.queued)),
      updatedAt: meeting.updatedAt, goal: meeting.agenda,
      state, counts, teammates, newResults: teammates.reduce((total, teammate) => total + (teammate.newResultCount ?? 0), 0),
      newestUnseenResultIds: [...new Set(teammates.filter(teammate => teammate.newResultAt ===
        (newResults.length ? Math.max(...newResults.map(result => result.newResultAt!)) : undefined))
        .flatMap(teammate => teammate.newResultIds ?? []))],
      latestNewResultAt: newResults.length ? Math.max(...newResults.map(result => result.newResultAt!)) : undefined,
      detail: teammates.find(update => update.state === state && update.detail)?.detail });
  }
  for (const task of tasks) {
    if (task.goal !== TEAM_RECOVERY_PROMPT || !task.teamRecoverySourceTaskId ||
      !tasksById.has(task.teamRecoverySourceTaskId)) continue;
    const item = items.get(task.workItemId ?? task.runGroupId ?? task.id);
    const proposals = item?.delegationProposals ?? task.delegationProposals ?? [];
    const proposal = proposals.find(candidate => candidate.sourceTaskId === task.id) ??
      proposals.find(candidate => candidate.meetingId && room?.meetings?.some(meeting =>
        meeting.id === candidate.meetingId && meeting.sourceTaskId === task.id));
    const followUp = proposal?.meetingId
      ? room?.meetings?.find(meeting => meeting.id === proposal.meetingId && meeting.sourceTaskId === task.id)
      : room?.meetings?.find(meeting => meeting.sourceTaskId === task.id);
    // A saved follow-up already has its own handoff row with owner, status, and result details.
    // Keep the extra recovery decision row only when there is no handoff to represent it.
    if (followUp) continue;
    let state: TeamState;
    let detail: string;
    if (task.status === "running") {
      state = "working";
      detail = "The manager is reviewing saved team results for one safe follow-up.";
    } else if (task.status === "failed" || task.status === "interrupted") {
      state = "attention";
      detail = task.error ?? task.checkpoint?.summary ?? "The manager could not finish the recovery decision.";
    } else if (task.status === "cancelled") {
      state = "stopped";
      detail = "The recovery decision was stopped.";
    } else {
      state = "attention";
      detail = task.finalSummary ?? task.checkpoint?.summary ??
        "No follow-up was saved. Review the manager’s update for the remaining blocker.";
    }
    const counts: TeamUpdate["counts"] = { [state]: 1 };
    add(task.agentId, { id: `recovery:${task.id}`, updatedAt: task.updatedAt,
      goal: "Recovery decision", state, counts, newResults: 0, detail });
  }
  for (const task of tasks) {
    if (task.goal !== TEAM_FOLLOWUP_PROMPT || !["running", "failed", "interrupted", "cancelled"].includes(task.status)) continue;
    const item = items.get(task.workItemId ?? task.runGroupId ?? task.id);
    if (!item?.orchestrationRootWorkItemId) continue;
    const rootId = item.orchestrationRootWorkItemId;
    const supersededBySuccessfulCheck = ["failed", "interrupted"].includes(task.status) && tasks.some(candidate => {
      if (candidate.id === task.id || candidate.agentId !== task.agentId || candidate.assignmentId !== task.assignmentId ||
        candidate.goal !== TEAM_FOLLOWUP_PROMPT || candidate.status !== "completed" || candidate.startedAt <= task.startedAt) return false;
      const candidateItem = items.get(candidate.workItemId ?? candidate.runGroupId ?? candidate.id);
      return candidateItem?.orchestrationRootWorkItemId === rootId;
    });
    if (supersededBySuccessfulCheck) continue;
    const proposal = (item.delegationProposals ?? task.delegationProposals ?? []).find(candidate =>
      candidate.status === "pending" || candidate.status === "accepted" && !!candidate.meetingId);
    const handoff = room?.meetings?.some(meeting => meeting.sourceTaskId === task.id);
    // Saved proposals and resulting handoffs already have their own visible rows.
    if (proposal || handoff) continue;
    const state: TeamState = task.status === "running" ? "working"
      : task.status === "cancelled" ? "stopped" : "attention";
    const detail = task.status === "running"
      ? "The manager is checking which remaining gaps need teammate work."
      : task.status === "cancelled"
        ? "The follow-up check was stopped; no additional task was assigned."
        : "The manager’s follow-up check could not finish. Team results are still saved; ask for an update.";
    add(task.agentId, { id: `followup:${task.id}`, updatedAt: task.updatedAt,
      goal: "Follow-up decision", state, counts: { [state]: 1 }, newResults: 0, detail });
  }
  for (const task of tasks) {
    if (task.goal !== TEAM_RECAP_PROMPT || !["failed", "interrupted"].includes(task.status) || !task.requestId) continue;
    const source = tasks.find(candidate => candidate.agentId === task.agentId &&
      candidate.assignmentId === task.assignmentId && candidate.teamRecapRequestId === task.requestId &&
      candidate.delegationProposals?.some(proposal => proposal.status === "accepted" && !!proposal.meetingId));
    if (!source) continue;
    add(task.agentId, { id: `recap:${task.id}`, updatedAt: task.updatedAt,
      goal: "Team recap needs attention", state: "attention", counts: { attention: 1 }, newResults: 0,
      detail: "The recap could not finish. Team results are still saved; ask the manager for another recap." });
  }
  for (const task of tasks) {
    if (handoffTaskIds.has(task.id) || !["running", "completed", "failed", "interrupted"].includes(task.status)) continue;
    const item = items.get(task.workItemId ?? task.runGroupId ?? task.id);
    if (item && (item.activeRunId ?? item.runIds.at(-1)) !== task.id) continue;
    const proposal = (item?.delegationProposals ?? task.delegationProposals)?.find(candidate => candidate.status === "pending");
    if (!proposal) continue;
    const sourceFailed = task.status === "failed" || task.status === "interrupted";
    add(task.agentId, { id: proposal.id, updatedAt: proposal.updatedAt, goal: task.goal,
      state: sourceFailed ? "attention" : "queued",
      counts: { [sourceFailed ? "attention" : "queued"]: proposal.tasks.length }, newResults: 0,
      plannedTasks: proposal.tasks.map(item => ({ brief: item.brief,
        ...(item.suggestedAgentId !== undefined ? { suggestedAgentId: item.suggestedAgentId } : {}),
        ...(item.successCriteria?.length ? { successCriteria: [...item.successCriteria] } : {}) })),
      detail: proposal.waitingReason ?? (sourceFailed
        ? "The manager turn ended early. Its saved team plan is being continued without repeating that request."
        : task.status === "running" ? "Teammates will be assigned when this turn finishes." : "Finding available teammates.") });
  }

  return new Map([...byManager].map(([managerId, updates]) => {
    const sorted = updates.sort((a, b) =>
      teamUpdatePriority(a.state, a.latestNewResultAt) - teamUpdatePriority(b.state, b.latestNewResultAt) ||
      (b.latestNewResultAt ?? 0) - (a.latestNewResultAt ?? 0) || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
    const counts: TeamUpdate["counts"] = {};
    let newResults = 0;
    let newestUnseenResult = 0;
    for (const update of sorted) {
      for (const state of states) counts[state] = (counts[state] ?? 0) + (update.counts[state] ?? 0);
      newResults += update.newResults;
      newestUnseenResult = Math.max(newestUnseenResult, update.latestNewResultAt ?? 0);
    }
    const state = states.find(state => counts[state])!;
    const resultLabel = newResults ? `${newResults} new ${newResults === 1 ? "result" : "results"}` : "";
    const tone = state === "attention" || state === "review" ? state : newResults ? "result" :
      state === "finished" || state === "stopped" ? undefined : state;
    const remainingCounts = { ...counts, finished: Math.max(0, (counts.finished ?? 0) - newResults) };
    return [managerId, { updates: sorted, detail: [resultLabel, teamUpdateCounts(remainingCounts)].filter(Boolean).join(" · "),
      newestUnseenResult: newestUnseenResult || undefined,
      newestUnseenResultIds: [...new Set(sorted.filter(update => update.latestNewResultAt === newestUnseenResult)
        .flatMap(update => update.newestUnseenResultIds ?? []))],
      shortLabel: tone === "result" ? resultLabel : teamUpdateCounts({ [state]: counts[state] }), tone }] as const;
  }));
}

function teamUpdatePriority(state: TeamState, newResultAt?: number): number {
  if (state === "attention") return 0;
  if (state === "review") return 1;
  if (newResultAt !== undefined) return 2;
  return states.indexOf(state) + 1;
}

export function teamUpdateCounts(counts: TeamUpdate["counts"]): string {
  return states.flatMap(state => counts[state] ? [
    `${counts[state]} ${state === "attention" && counts[state] === 1 ? "needs attention" : stateLabel[state]}`,
  ] : []).join(" · ");
}
