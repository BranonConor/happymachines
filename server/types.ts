export type Phase = "idle" | "thinking" | "working" | "permission" | "interrupted" | "error";
export type Message = { id: string; role: "user" | "assistant" | "system"; content: string; pending?: boolean };
export type Review = { id: string; kind: string; detail: string; tool: string };
import type { RemoteRepository, RepositorySnapshot } from "./github-repositories.js";
import type { ModelProfile } from "./providers.js";
import type { ProgressEvent } from "./progression.js";
export type RepositoryRequest = { id: string; repoHint: string; purpose: string; scope: "read" | "edit";
  configuredProject?: string;
  status?: "resolving" | "review" | "cloning" | "error"; candidates?: RemoteRepository[];
  error?: string; progress?: string };
export type UsageSummary = { status: "ready" | "partial" | "unavailable"; measured: number; total: number; tokens: number; calls: number; filesChanged: number; startedAt?: string; updatedAt: number; stale?: boolean };
export const MAX_AGENTS = 16;
/** Latest room state schema; migrations and the saved-state type advance together. */
export const CURRENT_ROOM_SCHEMA_VERSION = 35 as const;
export type PersonaMemory = { id: string; text: string; provenance: string; approvedAt: number };
export type AgentPersona = {
  id: string; name: string; artId: number; appearanceId?: string; characterDefinitionId?: string; createdAt: number; updatedAt: number;
  setupCompleted: boolean;
  profile: { instructions: string; workingStyle: string; specialties: string[]; title: string; rank: string };
  memories: PersonaMemory[];
  repositoryPolicies?: { fullName: string; read: boolean; write?: boolean; excluded: boolean }[];
};
export type NewAgentProfile = { name?: string; workingStyle?: string; instructions?: string;
  project?: { fullName: string; access: "read" | "edit" } };
export type AgentTaskStatus = "running" | "completed" | "cancelled" | "failed" | "interrupted";
export type AgentTaskReview = { decision: "accepted" | "changes-requested";
  criteria: ("met" | "needs-work" | "not-checked")[]; note: string; updatedAt: number;
  /** Digest of the task branch content at the moment this review was saved. */
  contentFingerprint?: string;
  /** Request provenance makes a repeated review POST safe after a lost response. */
  requestId?: string; requestFingerprint?: string };
/** Stable user intent; retries are separate AgentTask attempts linked to this record. */
export type AgentWorkItem = { id: string; agentId: string; assignmentId: string; goal: string;
  /** User-grounded review points, carried unchanged across retries. */
  reviewCriteria?: string[]; sourceMeetingId?: string; status: AgentTaskStatus; createdAt: number; updatedAt: number;
  activeRunId?: string; runIds: string[]; delegationProposals?: AgentDelegationProposal[] };
/** Unapproved team-work idea suggested by an agent. It cannot dispatch work by itself. */
export type AgentDelegationProposal = { id: string; rationale: string;
  tasks: { brief: string; suggestedAgentId?: string }[]; status: "pending" | "accepted" | "dismissed";
  createdAt: number; updatedAt: number };
export type AgentDelegationProposalInput = { rationale: string;
  tasks: { brief: string; suggestedAgentId?: string }[] };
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
/** One source of truth for task-event producers and persisted-state validation. */
export const AGENT_TASK_EVENT_TYPES = [
  "task.started", "workspace.started", "workspace.ready", "tool.started", "tool.completed", "tool.failed",
  "tool.unknown", "tool.cancelled", "verification.started", "verification.passed", "verification.failed", "verification.blocked",
  "task.progress", "task.diff.updated", "task.delegated", "task.completed", "task.cancelled", "task.failed",
  "delegation.proposed", "delegation.dismissed",
  "task.interrupted", "task.overlap.detected", "task.scope.expanded", "review.accepted", "review.changes-requested",
] as const;
export type AgentTaskEventType = typeof AGENT_TASK_EVENT_TYPES[number];
/** Event links are opaque IDs: event history can outlive the bounded detailed trace snapshot. */
export type AgentTaskEvent = { id: string; sequence: number; type: AgentTaskEventType; occurredAt: number;
  summary: string; traceStepId?: string; relatedTaskId?: string; paths?: string[];
  /** Verification provenance keeps agent-reported results distinct from checks HappyMachines ran. */
  source?: "agent" | "harness";
  /** Optional idempotency provenance for user actions such as human review. */
  requestId?: string; requestFingerprint?: string };
/** A compact, durable record of a check the agent actually reported running. */
export type AgentVerificationRecord = { id: string; sequence: number; occurredAt: number;
  result: "running" | "passed" | "failed" | "blocked"; summary: string; traceStepId?: string;
  /** Bounded, redacted output excerpt retained for checks run by HappyMachines. */
  output?: string;
  /** Digest of the reviewed worktree content when the check began. */
  codeFingerprint?: string;
  /** Older saved results omit this and are treated as agent-reported. */
  source?: "agent" | "harness" };
/** Latest durable milestone or reported progress that can orient a human or a retried attempt after interruption. */
export type AgentTaskCheckpoint = { id: string; sequence: number; occurredAt: number;
  kind: "workspace-ready" | "tool-completed" | "tool-failed" | "tool-unknown" | "tool-cancelled" | "verification" | "diff-updated" | "progress";
  /** Optional for checkpoints saved before provenance labels were introduced. */
  source?: "harness-observed" | "agent-reported";
  summary: string; repository?: string; branch?: string; traceStepId?: string };
export type AgentTaskDiffSnapshot = { repository: string; branch: string; updatedAt: number; truncated: boolean;
  /** Digest of the safe, visible branch diff; lets reviews detect same-size edits. */
  contentFingerprint?: string;
  /** Verified pull request URL for this task branch, retained when GitHub is temporarily unavailable. */
  pullRequestUrl?: string;
  /** True only when one or more changed file paths are absent from this snapshot. */
  fileListTruncated?: boolean;
  files: { path: string; status: "added" | "modified" | "deleted" | "renamed"; additions: number; deletions: number }[] };
/** Durable user intent and outcome for one conversational work turn. */
export type AgentTask = {
  id: string; agentId: string; assignmentId: string; userMessageId: string; goal: string; requestId?: string;
  /** Hash of the accepted send intent, used to reject request-ID reuse after reconnect. */
  requestFingerprint?: string; stopRequestId?: string;
  workItemId?: string; runGroupId?: string; attempt?: number; retryOfTaskId?: string; freshWorktree?: boolean;
  /** Unapproved team-work ideas proposed during this attempt, mirrored from its stable work item for display. */
  delegationProposals?: AgentDelegationProposal[];
  /** A stable recovery affordance when a prior task branch cannot be resumed safely. */
  recoveryAction?: "fresh-worktree";
  reviewCriteria?: string[];
  /** Latest completed, user-visible assistant response for this run. Never private reasoning. */
  finalSummary?: string;
  humanReview?: AgentTaskReview;
  sourceMeetingId?: string;
  plan?: AgentTaskPlan;
  contextSources?: AgentTaskContextSource[];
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
  followUps?: { meetingId: string; task: string }[];
};
export type Meeting = {
  id: string; kind: "meeting" | "review";
  status: "open" | "running" | "completed" | "cancelled" | "interrupted";
  /** Completed task this follow-up continues, when started from a task trace. */
  sourceTaskId?: string;
  agenda: string; participantIds: string[]; sharedText: string; repository?: string;
  maxTurns: number; nextIndex: number;
  /** Request currently being executed, retained across restarts to make client retries safe. */
  activeTurnRequestId?: string;
  activeTurnRequestFingerprint?: string;
  turns: { agentId: string; handoffText: string; response: string; at: number;
    requestId?: string; requestFingerprint?: string }[];
  /** Editable, unapproved work plan. Stored separately from owners so refresh never approves work. */
  draftPlan?: { revision: number; summary: string;
    owners: { agentId: string; task: string; dependsOn?: string[] }[]; updatedAt: number };
  /** Bounded manager audit trail for changing the owner of queued work. */
  reassignments?: { fromAgentId: string; toAgentId: string; task: string; at: number }[];
  summary: string; owners: { agentId: string; task: string; assignmentId?: string; startApproved?: boolean; queuedAt?: number;
    dependsOn?: string[]; status?: "queued" | "running" | "completed" | "failed" | "interrupted" | "cancelled";
    taskId?: string; error?: string; waitingReason?: string;
    /** Compact evidence retained with the handoff even after old task history is pruned. */
    outcome?: { completedAt: number; checkpoint?: string; finalSummary?: string;
      verifications?: { result: "passed" | "failed" | "blocked"; summary: string }[];
      review?: { decision: AgentTaskReview["decision"]; criteria: AgentTaskReview["criteria"]; note: string; updatedAt: number };
      diff?: { repository?: string; branch?: string; pullRequestUrl?: string;
        files: { path: string; status: "added" | "modified" | "deleted" | "renamed";
        additions: number; deletions: number }[]; truncated?: boolean; fileListTruncated?: boolean } } }[];
  createdAt: number; updatedAt: number; error?: string;
  /** App-managed combined review branch; worker branches remain untouched. */
  integrationWorktree?: { repository: string; path: string; branch: string; baseCommit: string; mergedTree?: string;
    branchCommits: { branch: string; commit: string }[]; createdAt: number; commit?: string;
    pullRequestUrl?: string; publishedAt?: number };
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
  /** Provider session bootstrap is asynchronous; the agent remains visible while it starts. */
  sessionStartup?: "starting" | "failed";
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
export type QueuedPrompt = { agentId: string; assignmentId: string; requestId: string; prompt: string; createdAt: number };
export type Room = { schemaVersion?: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | typeof CURRENT_ROOM_SCHEMA_VERSION; personas?: AgentPersona[]; assignments?: Assignment[];
  tasks?: AgentTask[];
  workItems?: AgentWorkItem[];
  /** User messages waiting for an agent's active or starting turn to finish. */
  queuedPrompts?: QueuedPrompt[];
  /** @deprecated Migrated to queuedPrompts when loading schema version 33. */
  queuedStartupPrompts?: QueuedPrompt[];
  meetings?: Meeting[];
  progression?: ProgressEvent[];
  projects?: ProjectPolicy[];
  modelProfiles?: ModelProfile[]; defaultModelProfileId?: string;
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
  | { type: "tool.execution_complete"; data: { toolCallId?: string; result?: unknown; error?: unknown; cancelled?: boolean } }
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
  draftMeetingPlan?(profile: ModelProfile, context: string): Promise<{ agentId: string; task: string; criteria: string[]; dependsOn: string[] }[]>;
  listModels?(): Promise<{ id: string; name: string }[]>;
  prepareWorkspace(root: string, agentId: string): Promise<string>;
  create(workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    sessionId?: string, repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    isMeetingTurn?: () => boolean, personaGuidance?: string,
    proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>): Promise<LiveSession>;
  resume(id: string, workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    isMeetingTurn?: () => boolean, personaGuidance?: string,
    proposeTeamWork?: (proposal: AgentDelegationProposalInput) => Promise<string>): Promise<LiveSession>;
  deleteSession(id: string): Promise<void>;
  stop(): Promise<void>;
}
