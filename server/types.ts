import { AGENT_TASK_EVENT_TYPES, type AgentTaskEventType } from "../shared/agent-task-events.js";
export { AGENT_TASK_EVENT_TYPES } from "../shared/agent-task-events.js";
export type { AgentTaskEventType } from "../shared/agent-task-events.js";

export type Phase = "idle" | "thinking" | "working" | "permission" | "interrupted" | "error";
export type GitHubConversationAction = { id: string; kind: "connection" | "approval" | "repository";
  status: "pending" | "completed" | "failed" | "cancelled" | "interrupted"; detail?: string;
  repository?: { fullName: string; url: string; visibility: "private" | "public" } };
export type Message = { id: string; role: "user" | "assistant" | "system"; content: string; pending?: boolean; taskId?: string;
  githubAction?: GitHubConversationAction };
import type { GitHubAgentAction } from "./github-actions.js";
export type StreamedAssistantMessage = { sessionId: string; message: Message & { role: "assistant"; pending: true } };
export type AssistantStreamUpdate = StreamedAssistantMessage | { sessionId: string; discardedMessageId: string };
export type Review = { id: string; kind: string; detail: string; tool: string };
import type { RemoteRepository, RepositorySnapshot } from "./github-repositories.js";
import type { ModelProfile } from "./providers.js";
import type { ProgressEvent } from "./progression.js";
import type { ResumeLedger } from "../shared/agent-resume.js";
import type { Objective } from "../shared/hackathon.js";
import type { CompanyCapability, DepartmentId } from "../shared/company-organization.js";
export type RepositoryRequest = { id: string; repoHint: string; purpose: string; scope: "read" | "edit";
  configuredProject?: string;
  status?: "resolving" | "review" | "cloning" | "error"; candidates?: RemoteRepository[];
  error?: string; progress?: string };
export type UsageSummary = { status: "ready" | "partial" | "unavailable"; measured: number; total: number; tokens: number; calls: number; filesChanged: number; startedAt?: string; updatedAt: number; stale?: boolean };
export const MAX_AGENTS = 16;
/** One manager plus the largest team that can fit in the office. */
export const MAX_TEAM_DELEGATION_TASKS = MAX_AGENTS - 1;
/** Provisioning can add at most two workers to one root goal. */
export const MAX_PROVISIONED_AGENTS_PER_ROOT = 2;
/** Provisioned workers with queued or active work are bounded across the office. */
export const MAX_ACTIVE_PROVISIONED_AGENTS = 4;
/** Latest room state schema; migrations and the saved-state type advance together. */
export const CURRENT_ROOM_SCHEMA_VERSION = 50 as const;
export type PersonaMemory = { id: string; text: string; provenance: string; approvedAt: number };
export type AgentPersona = {
  id: string; name: string; artId: number; appearanceId?: string; characterDefinitionId?: string; createdAt: number; updatedAt: number;
  setupCompleted: boolean;
  profile: { instructions: string; workingStyle: string; specialties: string[]; title: string; rank: string };
  /** Descriptive assignment hints; they never grant repository or provider access. */
  homeDepartmentId?: DepartmentId; capabilities?: CompanyCapability[];
  memories: PersonaMemory[];
  /** Active outgoing connections restrict delegation; no active connections permit eligible coworkers. */
  teamMemberIds?: string[];
  repositoryPolicies?: { fullName: string; read: boolean; write?: boolean; excluded: boolean }[];
};
export type NewAgentProfile = { name?: string; workingStyle?: string; instructions?: string;
  homeDepartmentId?: DepartmentId; capabilities?: CompanyCapability[];
  project?: { fullName: string; access: "read" | "edit" } };
export type AgentTaskStatus = "running" | "completed" | "cancelled" | "failed" | "interrupted";
export type AgentTaskReviewVersion = { contentFingerprint: string; headCommit: string };
/** Commit excerpts actually supplied from a direct teammate prerequisite. */
export type PrerequisiteCodeVersion = { agentId: string; commit: string };
export type AgentTaskReview = { decision: "accepted" | "changes-requested";
  criteria: ("met" | "needs-work" | "not-checked")[]; note: string; updatedAt: number;
  /** Digest of the task branch content at the moment this review was saved. */
  contentFingerprint?: string;
  /** Exact source commit when the approval was saved against a clean checkout. */
  reviewedCommit?: string;
  /** Request provenance makes a repeated review POST safe after a lost response. */
  requestId?: string; requestFingerprint?: string;
  /** Stable retry request for manager-owned teammate work after user feedback. */
  revisionRequestId?: string };
/** Advisory machine review, tied to the exact diff and acceptance checklist it saw. */
export type AgentTaskAutomatedReview = { outcome: "ready" | "needs-attention" | "inconclusive";
  summary: string; criteria: { status: "met" | "needs-work" | "unclear"; note: string }[];
  findings: { severity: "info" | "warning" | "blocking"; path?: string; line?: number; title: string; detail: string }[];
  codeFingerprint: string; criteriaFingerprint: string; /** Latest check event included in the review prompt, or 0 if none. */
  verificationSequence?: number; reviewer: string; reviewedAt: number };
/** Stable user intent; retries are separate AgentTask attempts linked to this record. */
export type AgentWorkItem = { id: string; agentId: string; assignmentId: string; goal: string;
  objective?: Objective;
  /** User-grounded review points, carried unchanged across retries. */
  reviewCriteria?: string[]; sourceMeetingId?: string; status: AgentTaskStatus; createdAt: number; updatedAt: number;
  activeRunId?: string; runIds: string[]; delegationProposals?: AgentDelegationProposal[];
  /** Original user work item that bounds an autonomous manager follow-up chain. */
  orchestrationRootWorkItemId?: string;
  /** Durable user stop for this manager request and every delegated descendant. */
  orchestrationCancelledAt?: number;
  /** True until the harness confirms every active descendant turn has stopped. */
  orchestrationStopPending?: boolean;
  /** Number of focused manager follow-up handoffs used for this original request. */
  autonomousFollowUpsUsed?: 0 | 1 | 2 | 3 };
export type AgentDelegationTask = { brief: string; suggestedAgentId?: string; departmentId?: DepartmentId;
  requiredCapabilities?: CompanyCapability[];
  /** Explicit outcomes the teammate can use to guide work and later review. */
  successCriteria?: string[];
  /** Narrow the repository access inherited from the manager's task. */
  repositoryAccess?: "read" | "edit";
  /** One-based positions of prerequisite tasks in the same proposal. */
  dependsOn?: number[] };
/** A saved manager team decision; it queues after completion or a provider failure, but not user cancellation. */
export type AgentDelegationProposal = { id: string; rationale: string;
  tasks: AgentDelegationTask[]; status: "pending" | "accepted" | "dismissed";
  /** Manager task attempt that created this proposal. */
  sourceTaskId?: string; createdAt: number; updatedAt: number; meetingId?: string; waitingReason?: string };
export type AgentDelegationProposalInput = { rationale: string; tasks: AgentDelegationTask[] };
export type AgentPlanStepStatus = "queued" | "running" | "completed" | "blocked" | "cancelled" | "not_run";
export type AgentPlanStep = { id: "workspace" | "implementation" | "verification"; title: string;
  status: AgentPlanStepStatus; evidence?: string; startedAt?: number; completedAt?: number };
/** Harness-owned work outline. Status changes are grounded in observed lifecycle and verification events. */
export type AgentTaskPlan = { version: 1; items: AgentPlanStep[]; updatedAt: number };
/** Bounded provenance for the context actually assembled by the harness. */
export type AgentTaskContextSource = { label: string; references: string[] };
/** Provider-shared plan explicitly emitted for the user; never inferred from private reasoning. */
export type AgentPublishedPlan = { steps: { id: string; title: string; status: "queued" | "running" | "completed" }[];
  updatedAt: number };
export type AgentTaskCheckProfile = { id: string; version: number; label: string; fingerprint: string };
/** Event links are opaque IDs: event history can outlive the bounded detailed trace snapshot. */
export type AgentTaskEvent = { id: string; sequence: number; type: AgentTaskEventType; occurredAt: number;
  summary: string; traceStepId?: string; relatedTaskId?: string; paths?: string[];
  /** Bounded snapshot of a provider-published plan at this point in task history. */
  planSteps?: AgentPublishedPlan["steps"];
  /** Verification provenance keeps agent-reported results distinct from checks HappyMachines ran. */
  source?: "agent" | "harness";
  /** Exact named project profile that selected a harness-run check, when applicable. */
  checkProfile?: AgentTaskCheckProfile;
  /** Optional idempotency provenance for user actions such as human review. */
  requestId?: string; requestFingerprint?: string };
/** A compact, durable record of a check the agent actually reported running. */
export type AgentVerificationRecord = { id: string; sequence: number; occurredAt: number;
  result: "running" | "passed" | "failed" | "blocked"; summary: string; traceStepId?: string;
  checkProfile?: AgentTaskCheckProfile;
  /** Bounded, redacted output excerpt retained for checks run by HappyMachines. */
  output?: string;
  /** Digest of the reviewed worktree content when the check began. */
  codeFingerprint?: string;
  /** Older saved results omit this and are treated as agent-reported. */
  source?: "agent" | "harness" };
/** Latest durable milestone or reported progress that can orient a human or a retried attempt after interruption. */
export type AgentTaskCheckpoint = { id: string; sequence: number; occurredAt: number;
  kind: "workspace-ready" | "tool-completed" | "tool-failed" | "tool-unknown" | "tool-cancelled" | "verification" | "diff-updated" | "delivery-updated" | "progress";
  /** Optional for checkpoints saved before provenance labels were introduced. */
  source?: "harness-observed" | "agent-reported";
  summary: string; repository?: string; branch?: string; traceStepId?: string };
export type AgentTaskDiffSnapshot = { repository: string; branch: string; updatedAt: number; truncated: boolean;
  /** Latest tool-event sequence included when this file list was captured. */
  observedScopeActivitySequence?: number;
  /** Digest of the safe, visible branch diff; lets reviews detect same-size edits. */
  contentFingerprint?: string;
  /** Exact local commit at the selected branch tip, for comparison with remote GitHub evidence. */
  headCommit?: string;
  /** Whether this branch's checked-out worktree currently has uncommitted edits, when checked out. */
  workingTreeDirty?: boolean;
  /** Verified pull request URL for this task branch, retained when GitHub is temporarily unavailable. */
  pullRequestUrl?: string;
  /** Validated GitHub pull request state; checkedAt is evidence time, not a user-visible change. */
  pullRequest?: { url: string; state: "open" | "closed" | "merged"; draft: boolean;
    review: "approved" | "changes-requested" | "review-required" | "none";
    checks: "passing" | "failing" | "pending" | "unknown"; headCommit?: string; checkedAt: number };
  /** Latest authoritative GitHub check for the task branch; absent means not yet confirmed. */
  publication?: { status: "local" | "pushed"; checkedAt: number; commit?: string };
  /** True only when one or more changed file paths are absent from this snapshot. */
  fileListTruncated?: boolean;
  files: { path: string; status: "added" | "modified" | "deleted" | "renamed"; additions: number; deletions: number }[] };
/** Durable user intent and outcome for one conversational work turn. */
export type AgentTask = {
  id: string; agentId: string; assignmentId: string; userMessageId: string; goal: string; requestId?: string;
  /** Hash of the accepted send intent, used to reject request-ID reuse after reconnect. */
  requestFingerprint?: string; stopRequestId?: string;
  githubCreatedRepository?: { fullName: string; url: string; visibility: "private" | "public" };
  githubCreatedRepositories?: { fullName: string; url: string; visibility: "private" | "public" }[];
  /** Stable, at-most-once request for the manager's automatic post-handoff recap. */
  teamRecapRequestId?: string;
  /** Initial automatic team recap plus one retry for a failed turn that produced no reply. */
  teamRecapAttempts?: 1 | 2;
  /** Source manager task whose failed handoff this one bounded recovery decision addresses. */
  teamRecoverySourceTaskId?: string;
  /** Durable cap: one initial recovery decision plus one retry if interrupted before delegation. */
  teamRecoveryAttempts?: 1 | 2;
  workItemId?: string; runGroupId?: string; attempt?: number; retryOfTaskId?: string; handoffFromTaskId?: string; freshWorktree?: boolean;
  /** Manager-proposed team work, mirrored from its stable work item for display and automatic scheduling. */
  delegationProposals?: AgentDelegationProposal[];
  /** A stable recovery affordance when a prior task branch cannot be resumed safely. */
  recoveryAction?: "fresh-worktree";
  reviewCriteria?: string[];
  /** Latest completed, user-visible assistant response for this run. Never private reasoning. */
  finalSummary?: string;
  humanReview?: AgentTaskReview;
  automatedReview?: AgentTaskAutomatedReview;
  sourceMeetingId?: string;
  plan?: AgentTaskPlan;
  contextSources?: AgentTaskContextSource[];
  prerequisiteCode?: PrerequisiteCodeVersion[];
  /** Names of saved context groups omitted because the safe prompt budget was full. No omitted text is stored. */
  omittedContextSources?: string[];
  publishedPlan?: AgentPublishedPlan;
  diffSnapshot?: AgentTaskDiffSnapshot;
  verifications?: AgentVerificationRecord[];
  checkpoint?: AgentTaskCheckpoint;
  eventSequence?: number; events?: AgentTaskEvent[];
  status: AgentTaskStatus; startedAt: number; updatedAt: number; completedAt?: number;
  repository?: string; branch?: string; repositoryAccess?: "read" | "edit"; traceIds: string[]; trace: AgentTraceStep[]; error?: string;
};
/** User-curated repository facts shared with agents who have access to this project. */
export type ProjectMemory = { id: string; text: string; provenance: string; approvedAt: number };
export type ProjectPolicy = { repository: RemoteRepository; sharedRead: boolean; sharedWrite?: boolean;
  memories?: ProjectMemory[] };
export type Assignment = {
  id: string; personaId: string; sessionId: string; workspace: string;
  modelProfileId?: string; modelProfile?: ModelProfile;
  personaGuidance?: string;
  repository?: RepositoryGrant; startedAt: number; endedAt?: number; outcome?: string;
  status: "active" | "completed" | "interrupted"; messages: Message[];
  retention?: "keep" | "delete-sdk";
  /** Human verification, retained independently of the bounded task history. No XP is awarded. */
  verifiedObjectives?: { workItemId: string; taskId: string; agentId: string; assignmentId: string;
    goal: string; evidence: string; verifiedAt: number }[];
  followUps?: { meetingId: string; task: string }[];
};
export type MeetingIntegrationWorktree = { repository: string; path: string; branch: string; baseCommit: string; mergedTree?: string;
  branchCommits: { branch: string; commit: string }[]; createdAt: number; commit?: string;
  pullRequestUrl?: string; publishedAt?: number };
export type Meeting = {
  id: string; kind: "meeting" | "review";
  status: "open" | "running" | "completed" | "cancelled" | "interrupted";
  /** Completed task this follow-up continues, when started from a task trace. */
  sourceTaskId?: string;
  /** Retain the manager identity when the source task ages out of history. */
  sourceAgentId?: string;
  automaticDelegation?: true;
  agenda: string; participantIds: string[]; sharedText: string; repository?: string;
  /** Inherited repository scope for automatic handoffs. Omitted for manual handoffs. */
  requiresRepositoryEdit?: boolean;
  maxTurns: number; nextIndex: number;
  /** Request currently being executed, retained across restarts to make client retries safe. */
  activeTurnRequestId?: string;
  activeTurnRequestFingerprint?: string;
  turns: { agentId: string; handoffText: string; response: string; at: number;
    requestId?: string; requestFingerprint?: string }[];
  /** Editable work plan for explicit user-led handoffs. Stored separately from owners. */
  draftPlan?: { revision: number; summary: string;
    owners: { agentId: string; task: string; dependsOn?: string[] }[]; updatedAt: number };
  /** Bounded manager audit trail for changing the owner of queued work. */
  reassignments?: { fromAgentId: string; toAgentId: string; task: string; at: number; fromTaskId?: string;
    /** A queued assignment moved automatically after its owner left the manager's team. */
    automatic?: true }[];
  summary: string; owners: { agentId: string; task: string; assignmentId?: string; /** Scheduler authorization, including policy-authorized automatic delegation. */ startApproved?: boolean; queuedAt?: number;
    repositoryAccess?: "read" | "edit";
    dependsOn?: string[]; reviewCriteria?: string[]; status?: "queued" | "running" | "completed" | "failed" | "interrupted" | "cancelled";
    taskId?: string; handoffFromTaskId?: string; priorTaskIds?: string[]; error?: string; waitingReason?: string;
    /** At most one automatic retry, reserved for transient failures before any tool use. */
    automaticRetryCount?: 0 | 1;
    /** Compact evidence retained with the handoff even after old task history is pruned. */
    outcome?: { completedAt: number; checkpoint?: string; finalSummary?: string;
      /** Null identifies a task without a recorded repository. Older outcomes may omit this. */
      repository?: string | null;
      prerequisiteCode?: PrerequisiteCodeVersion[];
      verifications?: { result: "passed" | "failed" | "blocked"; summary: string }[];
      review?: { decision: AgentTaskReview["decision"]; criteria: AgentTaskReview["criteria"]; note: string; updatedAt: number;
        /** Freshness at the last retained branch snapshot. Older records may omit this. */
        stale?: boolean };
      diff?: { repository?: string; branch?: string; headCommit?: string; pullRequestUrl?: string;
        files: { path: string; status: "added" | "modified" | "deleted" | "renamed";
        additions: number; deletions: number }[]; truncated?: boolean; fileListTruncated?: boolean } } }[];
  createdAt: number; updatedAt: number; error?: string;
  /** App-managed combined review branch; worker branches remain untouched. */
  integrationWorktree?: MeetingIntegrationWorktree;
  /** Earlier local branches and PRs kept when a newly accepted revision makes another delivery current. */
  integrationHistory?: MeetingIntegrationWorktree[];
  /** First explicit combined-branch preview with a clean or conflicting result. */
  integrationPreviewObservedAt?: number;
  /** First explicit combined-branch preview that found merge conflicts. */
  integrationConflictObservedAt?: number;
  /** A failed automatic preparation stays visible and is retried only when approved source commits change. */
  integrationPreparation?: { branchCommits: { branch: string; commit: string }[]; error: string; updatedAt: number };
};
export type Agent = {
  id: string;
  personaId?: string;
  assignmentId?: string;
  deskIndex: number | null;
  archived: boolean;
  archivedAt?: number;
  lastDeskIndex?: number;
  workspace: string;
  workspaceKind: "root" | "scratch";
  createdAt: number;
  updatedAt: number;
  /** Most recent time a person sent this agent a message; stable across agent progress events. */
  lastUserMessageAt?: number;
  idleSince?: number;
  sessionId: string;
  /** Client request identity makes agent creation safe to retry after a lost response. */
  creationRequestId?: string;
  /** Hash of the normalized create request; prevents reusing an ID for different input. */
  creationRequestFingerprint?: string;
  /** Provisioned identity provenance and per-root idempotency slot; never implies repository access. */
  provisioning?: { rootWorkItemId: string; ordinal: number };
  /** Provider session bootstrap is asynchronous; the agent remains visible while it starts. */
  sessionStartup?: "starting" | "failed" | "deferred";
  /** Connection state of this process's live provider session; reset when the server starts. */
  sessionConnection?: "starting" | "ready" | "failed" | "paused";
  /** False while the dedicated scratch directory is being created; older saved agents are ready by default. */
  workspaceReady?: false;
  /** Bounded provider reconnect retry survives a server restart; it never resumes task execution. */
  providerReconnect?: { attempt: number; nextAttemptAt: number; assignmentId: string };
  phase: Phase;
  activity: string;
  messages: Message[];
  trace?: AgentTraceStep[];
  review?: Review;
  repository?: RepositoryGrant;
  accessRequest?: RepositoryRequest;
  githubConnectionRequest?: { id: string; integration: "github"; taskId?: string; sessionId: string;
    status: "required" | "connecting" | "connected" | "failed" | "cancelled" | "interrupted";
    explanation: string; recoveryRequired?: boolean; login?: string; eventId?: string; pendingAttemptId?: string };
  persona?: number;
  name?: string;
};
export type AgentTraceStep = {
  id: string;
  title: string;
  toolCallId?: string;
  toolName?: string;
  inputSummary?: string;
  outputSummary?: string;
  /** Legacy field accepted only so saved rows can be sanitized on recovery; never emitted to clients. */
  progressSummary?: string;
  progressToolName?: string;
  verification?: "passed" | "failed" | "blocked";
  status: "running" | "done" | "error" | "unknown" | "cancelled";
  startedAt: number;
  completedAt?: number;
};
export type ProviderReconnectPreset = "quick" | "steady" | "patient";
export type QueuedPrompt = { agentId: string; assignmentId: string; requestId: string; prompt: string; createdAt: number;
  /** Delivery may have reached the provider before a crash or connection failure. Never replay it automatically. */
  deliveryState?: "needs-review"; recoveryTaskId?: string; deliveryError?: string };
export type CompanyExperience = "legacy" | "ceo";
export type NativeWorkerStatus = "unknown" | "starting" | "working" | "completed" | "failed" | "interrupted" | "released";
export type NativeWorker = { provider: "codex"; workerId: string; agentId: string; sessionId: string;
  status: NativeWorkerStatus; firstObservedAt: number; updatedAt: number; taskId: string };
export type Room = { schemaVersion?: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | typeof CURRENT_ROOM_SCHEMA_VERSION;
  companyExperience?: CompanyExperience; ceoAgentId?: string;
  /** Provider-unbound CEO identity, held until a model profile allows a native agent. */
  pendingCeo?: { id: string; name: string; createdAt: number };
  /** Explicit CEO-only worker provisioning; omitted and migrated values mean disabled. */
  companyProvisioningEnabled?: boolean;
  personas?: AgentPersona[]; assignments?: Assignment[];
  tasks?: AgentTask[];
  /** Observations only; these records do not own provider sessions or permissions. */
  nativeWorkers?: NativeWorker[];
  /** Lower bounds: older observations and unavailable provider signals cannot be reconstructed. */
  nativeWorkforceHistory?: { peakObserved: number; observedDepartures: number };
  workItems?: AgentWorkItem[];
  /** User messages waiting for an agent's active or starting turn to finish. */
  queuedPrompts?: QueuedPrompt[];
  /** @deprecated Migrated to queuedPrompts when loading schema version 33. */
  queuedStartupPrompts?: QueuedPrompt[];
  meetings?: Meeting[];
  progression?: ProgressEvent[];
  resumes?: ResumeLedger;
  projects?: ProjectPolicy[];
  modelProfiles?: ModelProfile[]; defaultModelProfileId?: string;
  /** App entry gate, not provider credential revocation. The foundation marker is inert provenance. */
  providerEntry?: "pending-entry-foundation" | "required" | "complete" | "signed-out";
  /** Incremented on app sign-out so stale sign-in requests cannot reopen the workspace. */
  providerEntryGeneration?: number;
  agents: Agent[]; error: string | null; connected: boolean; workspace: string; revision: number;
  /** Persisted limit for concurrently running approved team follow-up tasks. */
  teamConcurrency?: number;
  /** Delay profile for automatic provider reconnection; does not retry task execution. */
  providerReconnectPreset?: ProviderReconnectPreset;
  knownRepositories?: string[]; usage?: UsageSummary;
  snapshots?: RepositorySnapshot[];
  worktrees?: { agentId: string; repository: string; path: string; branch: string; recoveryCandidate?: boolean }[] };
export type LegacyRoom = {
  agent: (Omit<Agent, "deskIndex" | "archived" | "archivedAt" | "lastDeskIndex" | "workspace" | "workspaceKind" | "createdAt" | "updatedAt"> & { x: number; y: number }) | null;
  error: string | null;
  connected: boolean;
  workspace: string;
  revision: number;
};
import type { AccessIntent, RepositoryGrant } from "./repository.js";

/** Application-owned subset of agent events consumed by the room. Runtime SDKs translate into this contract. */
export type AgentRuntimeEvent = (
  | { type: "assistant.message_delta"; data: { deltaContent: string } }
  | { type: "assistant.message"; data: { content: string } }
  | { type: "assistant.plan_updated"; data: { steps: AgentPublishedPlan["steps"] } }
  | { type: "tool.execution_start"; data: { toolCallId?: string; toolName?: string; toolTitle?: string; arguments?: unknown; mcpServerName?: string;
      mcpConfigServerName?: string; mcpToolName?: string } }
  | { type: "tool.execution_progress"; data: { toolCallId: string; summary: string; toolName?: string } }
  | { type: "tool.execution_complete"; data: { toolCallId?: string; result?: unknown; error?: unknown; cancelled?: boolean; unknown?: boolean } }
  | { type: "native_worker.observed"; data: { provider: "codex"; workerId: string; status: NativeWorkerStatus;
      /** False when the provider could not confirm that an ID exists. */
      identityConfirmed: boolean } }
  | { type: "session.idle"; data: Record<string, never> }
  | { type: "session.error"; data: { message?: string } }
) & { agentId?: string; /** Persistent task/run identity for correlating streamed events across retries. */ taskId?: string };

/** Provider-neutral permission payload. Runtime-specific fields are preserved for review and policy checks. */
export type AgentPermissionRequest = {
  kind: string;
  toolCallId?: string;
  toolName?: string;
  args?: unknown;
  managedApprovalRequired?: boolean;
  requestSandboxBypass?: boolean;
  fullCommandText?: string;
  fileName?: string;
  path?: string;
  [key: string]: unknown;
};
export type AgentPermissionDecision =
  | { kind: "approve" }
  | { kind: "reject"; feedback: string }
  | { kind: "unavailable" };
export type AgentPermissionInvocation = { sessionId: string; managedSettingsEnabled?: boolean };

export interface LiveSession {
  sessionId: string;
  send(prompt: string, taskId?: string): Promise<void>;
  abort(): Promise<void>;
  setWorkingDirectory(path: string, access?: "read" | "edit", repository?: RepositoryGrant): Promise<void>;
  getUsage(): Promise<{ tokens: number; calls: number; filesChanged: number; startedAt: string }>;
  onEvent(handler: (event: AgentRuntimeEvent) => void): () => void;
  disconnect(): Promise<void>;
}
export interface Adapter {
  probe(profile?: ModelProfile): Promise<void>;
  /** Drafts from the supplied bounded context in a separate, tool-free session. Results are unapproved suggestions. */
  /** Advisory review in a new tool-free session; never changes the human review decision. */
  reviewTaskDiff?(profile: ModelProfile, context: string): Promise<Omit<AgentTaskAutomatedReview,
    "codeFingerprint" | "criteriaFingerprint" | "verificationSequence" | "reviewer" | "reviewedAt">>;
  listModels?(profile?: ModelProfile): Promise<{ id: string; name: string }[]>;
  prepareWorkspace(root: string, agentId: string): Promise<string>;
  create(workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    sessionId?: string, repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    personaGuidance?: string,
    proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>,
    githubAction?: GitHubAgentAction): Promise<LiveSession>;
  resume(id: string, workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    personaGuidance?: string,
    proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>,
    githubAction?: GitHubAgentAction): Promise<LiveSession>;
  deleteSession(id: string, profile?: ModelProfile): Promise<void>;
  stop(): Promise<void>;
}
