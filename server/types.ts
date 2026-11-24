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
export type PersonaMemory = { id: string; text: string; provenance: string; approvedAt: number };
export type AgentPersona = {
  id: string; name: string; artId: number; createdAt: number; updatedAt: number;
  setupCompleted: boolean;
  profile: { instructions: string; workingStyle: string; specialties: string[]; title: string; rank: string };
  memories: PersonaMemory[];
  repositoryPolicies?: { fullName: string; read: boolean; write?: boolean; excluded: boolean }[];
};
export type NewAgentProfile = { name?: string; workingStyle?: string; instructions?: string;
  project?: { fullName: string; access: "read" | "edit" } };
export type AgentTaskStatus = "running" | "completed" | "cancelled" | "failed" | "interrupted";
export type AgentTaskEventType = "task.started" | "workspace.started" | "workspace.ready" | "tool.started" |
  "tool.completed" | "tool.failed" | "verification.passed" | "verification.failed" | "verification.blocked" |
  "task.diff.updated" | "task.completed" | "task.cancelled" | "task.failed" | "task.interrupted";
/** Event links are opaque IDs: event history can outlive the bounded detailed trace snapshot. */
export type AgentTaskEvent = { id: string; sequence: number; type: AgentTaskEventType; occurredAt: number;
  summary: string; traceStepId?: string };
export type AgentTaskDiffSnapshot = { repository: string; branch: string; updatedAt: number; truncated: boolean;
  files: { path: string; status: "added" | "modified" | "deleted" | "renamed"; additions: number; deletions: number }[] };
/** Durable user intent and outcome for one conversational work turn. */
export type AgentTask = {
  id: string; agentId: string; assignmentId: string; userMessageId: string; goal: string; requestId?: string; stopRequestId?: string;
  runGroupId?: string; attempt?: number; retryOfTaskId?: string;
  diffSnapshot?: AgentTaskDiffSnapshot;
  eventSequence?: number; events?: AgentTaskEvent[];
  status: AgentTaskStatus; startedAt: number; updatedAt: number; completedAt?: number;
  repository?: string; branch?: string; traceIds: string[]; trace: AgentTraceStep[]; error?: string;
};
export type ProjectPolicy = { repository: RemoteRepository; sharedRead: boolean; sharedWrite?: boolean };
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
  agenda: string; participantIds: string[]; sharedText: string; repository?: string;
  maxTurns: number; nextIndex: number;
  turns: { agentId: string; handoffText: string; response: string; at: number }[];
  summary: string; owners: { agentId: string; task: string; assignmentId?: string }[];
  createdAt: number; updatedAt: number; error?: string;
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
  verification?: "passed" | "failed" | "blocked";
  status: "running" | "done" | "error";
  startedAt: number;
  completedAt?: number;
};
export type Room = { schemaVersion?: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13; personas?: AgentPersona[]; assignments?: Assignment[];
  tasks?: AgentTask[];
  meetings?: Meeting[];
  progression?: ProgressEvent[];
  projects?: ProjectPolicy[];
  modelProfiles?: ModelProfile[]; defaultModelProfileId?: string;
  agents: Agent[]; error: string | null; connected: boolean; workspace: string; revision: number;
  knownRepositories?: string[]; usage?: UsageSummary;
  snapshots?: RepositorySnapshot[];
  worktrees?: { agentId: string; repository: string; path: string; branch: string }[] };
export type LegacyRoom = {
  agent: (Omit<Agent, "deskIndex" | "archived" | "archivedAt" | "lastDeskIndex" | "workspace" | "workspaceKind" | "createdAt" | "updatedAt"> & { x: number; y: number }) | null;
  error: string | null;
  connected: boolean;
  workspace: string;
  revision: number;
};
import type { AccessIntent, RepositoryGrant } from "./repository.js";

/** Application-owned subset of agent events consumed by the room. Runtime SDKs translate into this contract. */
export type AgentRuntimeEvent =
  | { type: "assistant.message_delta"; data: { deltaContent: string }; agentId?: string }
  | { type: "assistant.message"; data: { content: string }; agentId?: string }
  | { type: "tool.execution_start"; data: { toolCallId?: string; toolName?: string; toolTitle?: string; arguments?: unknown; mcpServerName?: string;
      mcpConfigServerName?: string; mcpToolName?: string }; agentId?: string }
  | { type: "tool.execution_complete"; data: { toolCallId?: string; result?: unknown; error?: unknown }; agentId?: string }
  | { type: "session.idle"; data: Record<string, never>; agentId?: string }
  | { type: "session.error"; data: { message?: string }; agentId?: string };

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
  send(prompt: string): Promise<void>;
  abort(): Promise<void>;
  setWorkingDirectory(path: string, access?: "read" | "edit"): Promise<void>;
  getUsage(): Promise<{ tokens: number; calls: number; filesChanged: number; startedAt: string }>;
  onEvent(handler: (event: AgentRuntimeEvent) => void): () => void;
  disconnect(): Promise<void>;
}
export interface Adapter {
  probe(profile?: ModelProfile): Promise<void>;
  listModels?(): Promise<{ id: string; name: string }[]>;
  prepareWorkspace(root: string, agentId: string): Promise<string>;
  create(workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    sessionId?: string, repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    isMeetingTurn?: () => boolean, personaGuidance?: string): Promise<LiveSession>;
  resume(id: string, workspace: string, permission: (request: AgentPermissionRequest, invocation?: AgentPermissionInvocation) => Promise<AgentPermissionDecision>,
    repository?: RepositoryGrant, requestAccess?: (intent: AccessIntent) => Promise<string>,
    getGrant?: (fullName: string) => Promise<RepositoryGrant | undefined>, profile?: ModelProfile,
    isMeetingTurn?: () => boolean, personaGuidance?: string): Promise<LiveSession>;
  deleteSession(id: string): Promise<void>;
  stop(): Promise<void>;
}
