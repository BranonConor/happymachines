import { randomUUID } from "node:crypto";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { realpath } from "node:fs/promises";
import { MAX_AGENTS, type Adapter, type Agent, type AgentPersona, type AgentTask, type AgentTaskEventType, type AgentPermissionDecision, type AgentPermissionRequest, type NewAgentProfile,
  type AgentRuntimeEvent, type AgentTraceStep, type LiveSession, type Meeting, type Review, type Room, type RepositoryRequest } from "./types.js";
import type { Store } from "./storage.js";
import { createResearchWorktree, validateRepository, validateResearchWorktree, type AccessIntent, type RepositoryGrant } from "./repository.js";
import { uniqueAgentName } from "../agent-inc-live/src/room.js";
import { CACHE_AGE_MS, validateRemoteRepository, type RemoteRepository, type RepositorySnapshot, type RepositorySource } from "./github-repositories.js";
import { CHATGPT_PLAN_DEFAULT_MODEL, COPILOT_PROFILE, RETIRED_CHATGPT_PLAN_MODELS, safeProviderError, sessionModel, validateProfile, type ModelProfile } from "./providers.js";
import { progression, RANKS, SPECIALTIES, UPGRADES, assignmentEvidence, reviewEvidence,
  type ProgressEvent, type Specialty, type UpgradeId } from "./progression.js";
import { verifyMergedPullRequest, type MergedPullRequest } from "./merged-pr.js";
import { MAX_GUIDANCE_LENGTH, MAX_MEMORIES, personaGuidance } from "./persona-guidance.js";

const EXPIRE_MS = 90_000;
const MEETING_TIMEOUT_MS = 120_000;
const STREAM_UI_INTERVAL_MS = 50;
const STREAM_SAVE_INTERVAL_MS = 1_500;
export type StreamedMessage = { sessionId: string; message: { id: string; role: "assistant"; content: string; pending: true } };
type Pending = { agentId: string; resolve: (decision: AgentPermissionDecision) => void; timer: NodeJS.Timeout };
type PendingAccess = { agentId: string; resolve: (result: string) => void; timer: NodeJS.Timeout };
const CODE_TASK = /\b(code|implement|build|fix|refactor|edit|change|branch|pull request|\bpr\b)\b/i;
const PUBLISH_COMMAND_PARTS = [
  /^git push(?:\s+(?:-[A-Za-z]+|--[A-Za-z-]+|origin|HEAD|[A-Za-z0-9._/:+-]+))*$/,
  /^gh pr create(?:\s+(?:--[A-Za-z-]+|[A-Za-z0-9._/:+-]+))*$/,
  /^gh pr view(?:\s+(?:--[A-Za-z-]+|[A-Za-z0-9._/:+-]+))*$/,
];
function isPublishCommand(command: string): boolean {
  const parts = command.trim().split(/\s+&&\s+/);
  return parts.length > 0 && parts.length <= 3 && parts.every(part => PUBLISH_COMMAND_PARTS.some(pattern => pattern.test(part)));
}

function summarizeToolPayload(value: unknown, limit = 700): string | undefined {
  if (value === undefined || value === null) return undefined;
  let source: string;
  if (typeof value === "string") source = value;
  else if (Array.isArray(value) || typeof value !== "object") source = String(value);
  else {
    const safeEntries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !/(token|secret|password|credential|authorization|cookie|api.?key)/i.test(key))
      .slice(0, 8);
    source = JSON.stringify(Object.fromEntries(safeEntries));
  }
  return source.replace(/\s+/g, " ").trim().slice(0, limit) || undefined;
}

function verificationCommand(inputSummary?: string): boolean {
  if (!inputSummary) return false;
  let command = inputSummary;
  try {
    const parsed = JSON.parse(inputSummary) as { command?: unknown };
    if (typeof parsed.command === "string") command = parsed.command;
  } catch { /* Some providers give a plain command string. */ }
  return /(?:^|&&|;|\|\|)\s*(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|typecheck|check|lint)\b|(?:npx\s+)?(?:tsc\s+--noEmit|vitest(?:\s|$)|jest(?:\s|$)|pytest(?:\s|$)|python\s+-m\s+pytest\b|cargo\s+(?:test|check|clippy)\b|go\s+test\b))/i.test(command);
}

function verificationWasBlocked(errorSummary?: string): boolean {
  return !!errorSummary && /\b(denied|rejected|not authorized|not permitted|unavailable|approval required)\b/i.test(errorSummary);
}

async function isInsideWorktree(target: string, root: string): Promise<boolean> {
  if (!isAbsolute(target)) return false;
  const trustedRoot = await realpath(root);
  let candidate = resolve(target);
  const suffix: string[] = [];
  while (true) {
    try {
      const actual = await realpath(candidate);
      const resolvedTarget = resolve(actual, ...suffix);
      const fromRoot = relative(trustedRoot, resolvedTarget);
      return fromRoot === "" || fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
      const parent = dirname(candidate);
      if (parent === candidate) return false;
      suffix.unshift(basename(candidate));
      candidate = parent;
    }
  }
}

export class RoomController {
  readonly state: Room;
  private sessions = new Map<string, LiveSession>();
  private unsubscribers = new Map<string, () => void>();
  private listeners = new Set<(room: Room) => void>();
  private streamListeners = new Set<(update: StreamedMessage) => void>();
  private pendingStreamMessages = new Map<string, StreamedMessage>();
  private streamUiTimer?: NodeJS.Timeout;
  private streamSaveTimer?: NodeJS.Timeout;
  private pending = new Map<string, Pending>();
  private access = new Map<string, PendingAccess>();
  private saving: Promise<void> = Promise.resolve();
  private connecting: Promise<void> | null = null;
  private creating = new Set<number>();
  private lifecycle = new Set<string>();
  private stopped = new Set<string>();
  private stopping = new Set<string>();
  private armedTaskGrants = new Set<string>();
  private permissionEpochs = new Map<string, string>();
  private clones = new Map<string, AbortController>();
  private lookups = new Map<string, number>();
  private meetingTurns = new Map<string, { meetingId: string; start: number; handoffText: string; timer: NodeJS.Timeout }>();
  private economyQueue: Promise<void> = Promise.resolve();

  private constructor(private readonly adapter: Adapter, private readonly store: Store, state: Room,
    private readonly worktreeRoot: string, private readonly repositories?: RepositorySource,
    private readonly meetingTimeoutMs = MEETING_TIMEOUT_MS,
    private readonly verifyPr: (repository: string, number: number) => Promise<MergedPullRequest> = verifyMergedPullRequest) {
    this.state = state;
  }

  static async open(adapter: Adapter, store: Store, workspace: string, worktreeRoot = resolve(".local/worktrees"),
    repositories?: RepositorySource, meetingTimeoutMs = MEETING_TIMEOUT_MS,
    verifyPr: (repository: string, number: number) => Promise<MergedPullRequest> = verifyMergedPullRequest): Promise<RoomController> {
    if (!Number.isInteger(meetingTimeoutMs) || meetingTimeoutMs < 1 || meetingTimeoutMs > MEETING_TIMEOUT_MS) {
      throw new Error("Meeting timeout must be a positive bounded number of milliseconds.");
    }
    const saved = await store.read();
    if (saved && saved.workspace !== workspace) throw new Error(`Saved sessions belong to ${saved.workspace}. Choose that workspace or move .local/state.json aside deliberately.`);
    if (saved && !("agents" in saved) && !("agent" in saved)) throw new Error("Unrecognized saved room format; state was not changed.");
    if (saved && "schemaVersion" in saved && saved.schemaVersion !== undefined && saved.schemaVersion !== 2 && saved.schemaVersion !== 3 && saved.schemaVersion !== 4 && saved.schemaVersion !== 5 && saved.schemaVersion !== 6 && saved.schemaVersion !== 7 && saved.schemaVersion !== 8 && saved.schemaVersion !== 9 && saved.schemaVersion !== 10 && saved.schemaVersion !== 11 && saved.schemaVersion !== 12 && saved.schemaVersion !== 13) {
      throw new Error("Unknown state schema; state was not changed.");
    }
    const now = Date.now();
    const state: Room = saved
      ? "agents" in saved
        ? saved
        : { agents: saved.agent ? [{ ...saved.agent, deskIndex: 0, archived: false, workspace, workspaceKind: "root", createdAt: now, updatedAt: now }] : [], error: saved.error, connected: saved.connected, workspace, revision: saved.revision }
      : { agents: [], error: null, connected: false, workspace, revision: 0 };
    if (Array.isArray(state.agents)) {
      for (const agent of state.agents) {
        delete (agent as Agent & { trustedLocal?: boolean }).trustedLocal;
        agent.archived ??= false;
        if (state.schemaVersion === undefined) {
          agent.createdAt ??= now;
          agent.updatedAt ??= agent.createdAt;
        }
      }
    }
    if (!Array.isArray(state.agents) || state.agents.filter(agent => !agent.archived).length > MAX_AGENTS ||
      state.agents.some((agent, index) => !agent.id || !agent.sessionId || !agent.workspace ||
        !(agent.workspaceKind === "root" && agent.workspace === workspace ||
          agent.workspaceKind === "scratch" && /^[0-9a-f-]{36}$/.test(agent.id) &&
          (agent.workspace === join(workspace, "agents", agent.id) ||
            !!agent.assignmentId && /^[0-9a-f-]{36}$/.test(agent.assignmentId) &&
            agent.workspace === join(workspace, "agents", agent.assignmentId))) ||
        (agent.archived ? agent.deskIndex !== null :
          !Number.isInteger(agent.deskIndex) || agent.deskIndex === null ||
          agent.deskIndex < 0 || agent.deskIndex >= MAX_AGENTS) ||
        (agent.lastDeskIndex !== undefined && (!Number.isInteger(agent.lastDeskIndex) ||
          agent.lastDeskIndex < 0 || agent.lastDeskIndex >= MAX_AGENTS)) ||
        (agent.idleSince !== undefined && (!Number.isFinite(agent.idleSince) || agent.idleSince < 0)) ||
        state.agents.findIndex(other => other.id === agent.id || other.sessionId === agent.sessionId ||
          !agent.archived && !other.archived && other.deskIndex === agent.deskIndex) !== index)) {
      throw new Error("Saved agent roster is invalid; state was not changed.");
    }
    const room = new RoomController(adapter, store, state, worktreeRoot, repositories, meetingTimeoutMs, verifyPr);
    room.state.connected = false;
    room.state.error = null;
    if (room.state.usage) room.state.usage.stale = true;
    room.state.knownRepositories ??= [];
    room.state.worktrees ??= [];
    room.state.snapshots ??= [];
    const used = new Set<number>();
    const names = new Set(room.state.agents.map(agent => agent.name).filter((name): name is string => !!name));
    const assigned = new Set<string>();
    for (const agent of [...room.state.agents].sort((a, b) => Number(a.archived) - Number(b.archived) || (a.deskIndex ?? a.lastDeskIndex ?? 0) - (b.deskIndex ?? b.lastDeskIndex ?? 0))) {
      if (agent.phase === "idle") agent.idleSince ??= agent.updatedAt;
      if (agent.persona === undefined) agent.persona = Array.from({ length: MAX_AGENTS }, (_, i) => i).find(i => !used.has(i)) ?? (agent.lastDeskIndex ?? 0);
      if (!Number.isInteger(agent.persona) || agent.persona < 0 || agent.persona >= MAX_AGENTS ||
        (!agent.archived && used.has(agent.persona))) throw new Error("Saved sprite personas collide or are invalid; state was not changed.");
      if (!agent.archived) used.add(agent.persona);
      if (state.schemaVersion !== undefined && agent.name && assigned.has(agent.name)) {
        throw new Error("Saved agent names collide; state was not changed.");
      }
      const name = agent.name && !assigned.has(agent.name) ? agent.name : uniqueAgentName(agent.sessionId, names);
      agent.name = name;
      names.add(name);
      assigned.add(name);
      if (agent.accessRequest && agent.phase === "idle") {
        agent.accessRequest = { ...agent.accessRequest, status: "error", candidates: undefined, progress: undefined,
          purpose: agent.accessRequest.purpose === "Research or work on a local repository" ?
            "Research or edit a GitHub repository" : agent.accessRequest.purpose,
          error: "Recheck the GitHub owner/repo after restart; no clone has started." };
      } else {
        agent.accessRequest = undefined;
      }
      if (agent.repository?.scope === "task") agent.repository = undefined;
      if (agent.repository && !room.state.knownRepositories.includes(agent.repository.path)) room.state.knownRepositories.push(agent.repository.path);
    }
    if (state.schemaVersion !== undefined) {
      if (!Array.isArray(state.personas) || !Array.isArray(state.assignments)) {
        throw new Error("Saved persona roster is invalid; state was not changed.");
      }
      const ids = new Set<string>();
      const names = new Set<string>();
      for (const persona of state.personas) {
        if (!persona?.id || ids.has(persona.id) || !persona.name?.trim() ||
          names.has(persona.name.trim().toLocaleLowerCase()) ||
          !Number.isInteger(persona.artId) || persona.artId < 0 || persona.artId >= MAX_AGENTS ||
          !persona.profile || !Array.isArray(persona.profile.specialties) || !Array.isArray(persona.memories) ||
          [persona.profile.workingStyle, persona.profile.title, persona.profile.rank].some(value => typeof value !== "string" || value.length > 1000) ||
          persona.profile.specialties.length > 20 || persona.profile.specialties.some(value => typeof value !== "string" || !value.trim() || value.length > 80) ||
          persona.memories.some(note => !note?.id || typeof note.text !== "string" || !note.text.trim() || note.text.length > 2000 ||
            typeof note.provenance !== "string" || !note.provenance.trim() || note.provenance.length > 500 ||
            !Number.isFinite(note.approvedAt))) {
          throw new Error("Saved persona roster is invalid; state was not changed.");
        }
        ids.add(persona.id);
        names.add(persona.name.trim().toLocaleLowerCase());
      }
      const assignmentIds = new Set<string>();
      const sdkIds = new Set<string>();
      for (const assignment of state.assignments) {
        if (!assignment?.id || assignmentIds.has(assignment.id) || !ids.has(assignment.personaId) ||
          !assignment.sessionId || sdkIds.has(assignment.sessionId) || !Array.isArray(assignment.messages) ||
          !["active", "completed", "interrupted"].includes(assignment.status) ||
          (state.schemaVersion === 6 && (typeof assignment.personaGuidance !== "string" ||
            assignment.personaGuidance.length > MAX_GUIDANCE_LENGTH))) {
          throw new Error("Saved assignment history is invalid; state was not changed.");
        }
        assignmentIds.add(assignment.id);
        sdkIds.add(assignment.sessionId);
      }
      if (state.agents.some(agent => {
        const persona = state.personas!.find(item => item.id === agent.personaId);
        const assignment = state.assignments!.find(item => item.id === agent.assignmentId);
        return !persona || !assignment || persona.id !== agent.id ||
          persona.name !== agent.name || persona.artId !== agent.persona ||
          assignment.personaId !== persona.id || assignment.sessionId !== agent.sessionId ||
          assignment.workspace !== agent.workspace || assignment.status !== "active" ||
          JSON.stringify(assignment.messages) !== JSON.stringify(agent.messages);
      }) || state.assignments.some(item => item.status === "active" &&
        !state.agents.some(agent => agent.assignmentId === item.id))) {
        throw new Error("Saved agent/assignment linkage is invalid; state was not changed.");
      }
    } else {
      state.schemaVersion = 2;
      state.personas = state.agents.map(agent => ({
        id: agent.id, name: agent.name!, artId: agent.persona!, createdAt: agent.createdAt,
        updatedAt: agent.updatedAt, setupCompleted: true,
        profile: { instructions: "", workingStyle: "", specialties: [], title: "", rank: "" }, memories: [], repositoryPolicies: []
      }));
      state.assignments = state.agents.map(agent => ({
        id: agent.id, personaId: agent.id, sessionId: agent.sessionId, workspace: agent.workspace,
        repository: agent.repository, startedAt: agent.createdAt, status: "active" as const, messages: agent.messages
      }));
      for (const agent of state.agents) {
        agent.personaId = agent.id;
        agent.assignmentId = agent.id;
      }
    }
    if (state.schemaVersion === 2) {
      state.projects = [];
      for (const agent of state.agents) {
        const remote = agent.repository?.remote;
        if (!remote || agent.repository?.scope === "task") continue;
        if (!state.projects.some(project => project.repository.fullName.toLowerCase() === remote.fullName.toLowerCase())) {
          state.projects.push({ repository: { fullName: remote.fullName, url: remote.url, defaultBranch: remote.ref,
            privacy: remote.privacy, sizeKiB: 0 }, sharedRead: false });
        }
        state.personas!.find(persona => persona.id === agent.personaId)!.repositoryPolicies ??= [];
        state.personas!.find(persona => persona.id === agent.personaId)!.repositoryPolicies!.push({
          fullName: remote.fullName, read: true, excluded: false
        });
      }
      state.schemaVersion = 3;
    }
    if (state.schemaVersion === 3) {
      state.meetings = [];
      state.schemaVersion = 4;
    }
    if (state.schemaVersion === 4) {
      state.progression = [];
      state.schemaVersion = 5;
    }
    if (state.schemaVersion === 5) {
      for (const persona of state.personas!) {
        persona.profile.instructions = "";
        persona.setupCompleted = true;
      }
      // Existing SDK sessions never received profile guidance. Preserve that behavior on resume.
      for (const assignment of state.assignments!) assignment.personaGuidance = "";
      state.schemaVersion = 6;
    }
    if (state.schemaVersion === 6) {
      state.tasks = [];
      state.schemaVersion = 7;
    }
    if (state.schemaVersion === 7) {
      for (const task of state.tasks ?? []) {
        task.trace ??= state.agents.find(agent => agent.id === task.agentId)?.trace
          ?.filter(step => task.traceIds.includes(step.id)).map(step => ({ ...step, title: step.title.slice(0, 200),
            ...(step.toolName ? { toolName: step.toolName.slice(0, 100) } : {}),
            ...(step.toolCallId ? { toolCallId: step.toolCallId.slice(0, 200) } : {}),
            ...(step.inputSummary ? { inputSummary: step.inputSummary.slice(0, 1000) } : {}),
            ...(step.outputSummary ? { outputSummary: step.outputSummary.slice(0, 1000) } : {}) })) ?? [];
      }
      state.schemaVersion = 8;
    }
    if (state.schemaVersion === 8) state.schemaVersion = 9;
    if (state.schemaVersion === 9) state.schemaVersion = 10;
    if (state.schemaVersion === 10) {
      for (const task of state.tasks ?? []) {
        const oldTrace = task.trace ?? [];
        task.events = oldTrace.map((step, index) => ({ id: `migrated-${step.id}`, sequence: index + 1,
          type: step.status === "running" ? "tool.started" : step.status === "error" ? "tool.failed" : "tool.completed",
          occurredAt: step.completedAt ?? step.startedAt, summary: step.title.slice(0, 1000), traceStepId: step.id }));
        task.eventSequence = task.events.length;
      }
      state.schemaVersion = 11;
    }
    if (state.schemaVersion === 11) state.schemaVersion = 12;
    if (state.schemaVersion === 12) state.schemaVersion = 13;
    if (state.schemaVersion !== undefined) state.schemaVersion = 13;
    for (const task of state.tasks ?? []) {
      task.runGroupId ??= task.id;
      task.attempt ??= 1;
      task.events ??= [];
      task.eventSequence ??= task.events.at(-1)?.sequence ?? 0;
    }
    if (!Array.isArray(state.tasks) || state.tasks.length > 500 || state.tasks.some((task, index) =>
      !task?.id || state.tasks!.findIndex(other => other.id === task.id) !== index ||
      typeof task.runGroupId !== "string" || !/^[0-9a-f-]{36}$/i.test(task.runGroupId) ||
      !Number.isSafeInteger(task.attempt) || task.attempt! < 1 ||
      task.retryOfTaskId !== undefined && (typeof task.retryOfTaskId !== "string" || !/^[0-9a-f-]{36}$/i.test(task.retryOfTaskId) || task.retryOfTaskId === task.id) ||
      !state.personas!.some(persona => persona.id === task.agentId) ||
      !state.assignments!.some(assignment => assignment.id === task.assignmentId && assignment.personaId === task.agentId &&
        assignment.messages.some(message => message.id === task.userMessageId && message.role === "user")) ||
      typeof task.goal !== "string" || !task.goal.trim() || task.goal.length > 12000 ||
      task.requestId !== undefined && (typeof task.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(task.requestId) ||
        state.tasks!.some((other, otherIndex) => otherIndex !== index && other?.requestId === task.requestId)) ||
      task.stopRequestId !== undefined && (typeof task.stopRequestId !== "string" || !/^[0-9a-f-]{36}$/i.test(task.stopRequestId) ||
        state.tasks!.some((other, otherIndex) => otherIndex !== index && other?.stopRequestId === task.stopRequestId)) ||
      !["running", "completed", "cancelled", "failed", "interrupted"].includes(task.status) ||
      !Number.isFinite(task.startedAt) || !Number.isFinite(task.updatedAt) ||
      task.completedAt !== undefined && !Number.isFinite(task.completedAt) ||
      task.repository !== undefined && (typeof task.repository !== "string" || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(task.repository)) ||
      task.branch !== undefined && (typeof task.branch !== "string" || task.branch.length > 200) ||
      !Array.isArray(task.traceIds) || task.traceIds.length > 64 || task.traceIds.some(id => typeof id !== "string" || !id) ||
      !Array.isArray(task.trace) || task.trace.length > 64 || task.trace.some(step => !step?.id || !task.traceIds.includes(step.id) || typeof step.title !== "string" ||
        step.title.length > 200 || step.toolName !== undefined && (typeof step.toolName !== "string" || step.toolName.length > 100) ||
        step.toolCallId !== undefined && (typeof step.toolCallId !== "string" || step.toolCallId.length > 200) ||
        step.inputSummary !== undefined && (typeof step.inputSummary !== "string" || step.inputSummary.length > 1000) ||
        step.outputSummary !== undefined && (typeof step.outputSummary !== "string" || step.outputSummary.length > 1000) ||
        step.verification !== undefined && !["passed", "failed", "blocked"].includes(step.verification) ||
        !["running", "done", "error"].includes(step.status) || !Number.isFinite(step.startedAt) ||
        step.completedAt !== undefined && !Number.isFinite(step.completedAt)) ||
      !Number.isSafeInteger(task.eventSequence) || task.eventSequence! < 0 || !Array.isArray(task.events) || task.events.length > 256 ||
      (task.events.length === 0 ? task.eventSequence !== 0 : task.events.at(-1)!.sequence !== task.eventSequence) ||
      task.events.some((event, eventIndex) => !event?.id || task.events!.findIndex(other => other.id === event.id) !== eventIndex ||
        !Number.isSafeInteger(event.sequence) || event.sequence < 1 ||
        event.sequence > task.eventSequence! || (eventIndex > 0 && task.events![eventIndex - 1].sequence >= event.sequence) ||
        typeof event.type !== "string" || !["task.started", "workspace.started", "workspace.ready", "tool.started", "tool.completed", "task.diff.updated",
          "verification.passed", "verification.failed", "verification.blocked",
          "tool.failed", "task.completed", "task.cancelled", "task.failed", "task.interrupted"].includes(event.type) ||
        !Number.isFinite(event.occurredAt) || typeof event.summary !== "string" || event.summary.length > 1000 ||
        event.traceStepId !== undefined && (typeof event.traceStepId !== "string" || !event.traceStepId || event.traceStepId.length > 200)) ||
      task.diffSnapshot !== undefined && (!task.diffSnapshot || typeof task.diffSnapshot.repository !== "string" ||
        !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(task.diffSnapshot.repository) ||
        task.diffSnapshot.repository !== task.repository || typeof task.diffSnapshot.branch !== "string" ||
        task.diffSnapshot.branch !== task.branch || task.diffSnapshot.branch.length > 200 ||
        !Number.isFinite(task.diffSnapshot.updatedAt) || typeof task.diffSnapshot.truncated !== "boolean" ||
        !Array.isArray(task.diffSnapshot.files) || task.diffSnapshot.files.length > 60 ||
        task.diffSnapshot.files.some(file => !file || typeof file.path !== "string" || !file.path.trim() ||
          file.path.length > 1024 || file.path.includes("\0") || !["added", "modified", "deleted", "renamed"].includes(file.status) ||
          !Number.isSafeInteger(file.additions) || file.additions < 0 || !Number.isSafeInteger(file.deletions) || file.deletions < 0)) ||
      task.error !== undefined && (typeof task.error !== "string" || task.error.length > 1000) ||
      task.status === "running" && state.tasks!.some((other, otherIndex) => otherIndex !== index && !!other &&
        other.agentId === task.agentId && other.status === "running"))) {
      throw new Error("Saved task history is invalid; state was not changed.");
    }
    const tasksById = new Map(state.tasks!.map(task => [task.id, task]));
    if (state.tasks!.some(task => {
      if (!task.retryOfTaskId) return false;
      const previous = tasksById.get(task.retryOfTaskId);
      return !!previous && (previous.agentId !== task.agentId || previous.goal !== task.goal ||
        previous.runGroupId !== task.runGroupId || previous.attempt! + 1 !== task.attempt ||
        !["failed", "interrupted", "cancelled"].includes(previous.status));
    })) throw new Error("Saved task attempt history is invalid; state was not changed.");
    if (state.personas!.some(persona => typeof persona.profile.instructions !== "string" ||
      persona.profile.instructions.length > 600 || typeof persona.setupCompleted !== "boolean")) {
      throw new Error("Saved persona instructions are invalid; state was not changed.");
    }
    if (!Array.isArray(state.meetings) || state.meetings.some((meeting, index) =>
      !meeting?.id || state.meetings!.findIndex(other => other.id === meeting.id) !== index ||
      !["meeting", "review"].includes(meeting.kind) ||
      !["open", "running", "completed", "cancelled", "interrupted"].includes(meeting.status) ||
      typeof meeting.agenda !== "string" || !meeting.agenda.trim() || typeof meeting.sharedText !== "string" ||
      meeting.sharedText.length > 6000 || meeting.agenda.length > 1000 ||
      meeting.repository !== undefined && (typeof meeting.repository !== "string" ||
        !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(meeting.repository)) ||
      !Array.isArray(meeting.participantIds) || meeting.participantIds.length < 2 || meeting.participantIds.length > 4 ||
      new Set(meeting.participantIds).size !== meeting.participantIds.length ||
      meeting.participantIds.some(id => !state.personas!.some(persona => persona.id === id)) ||
      !Number.isInteger(meeting.maxTurns) || meeting.maxTurns < 1 || meeting.maxTurns > 8 ||
      !Number.isInteger(meeting.nextIndex) || meeting.nextIndex < 0 || meeting.nextIndex > meeting.maxTurns ||
      !Array.isArray(meeting.turns) || meeting.turns.length !== meeting.nextIndex ||
      meeting.turns.some((turn, turnIndex) => turn.agentId !== meeting.participantIds[turnIndex % meeting.participantIds.length] ||
        typeof turn.response !== "string" || typeof turn.handoffText !== "string" ||
        turn.response.length > 6000 || turn.handoffText.length > 4000 || !Number.isFinite(turn.at)) ||
      typeof meeting.summary !== "string" || meeting.summary.length > 4000 ||
      !Array.isArray(meeting.owners) || meeting.owners.some(owner =>
        !owner || !meeting.participantIds.includes(owner.agentId) || typeof owner.task !== "string" ||
        !owner.task.trim() || owner.task.length > 500 ||
        owner.assignmentId !== undefined && !state.assignments!.some(assignment => assignment.id === owner.assignmentId)) ||
      !Number.isFinite(meeting.createdAt) || !Number.isFinite(meeting.updatedAt))) {
      throw new Error("Saved meeting history is invalid; state was not changed.");
    }
    for (const meeting of state.meetings) {
      if (meeting.status === "running") {
        meeting.status = "interrupted";
        meeting.error = "Turn interrupted by restart; review the agent transcript before starting another handoff.";
        meeting.updatedAt = Date.now();
      }
    }
    state.projects ??= [];
    if (!Array.isArray(state.projects) || state.projects.some((project, index) =>
      !project?.repository || !validateRemoteRepository(project.repository) ||
      typeof project.sharedRead !== "boolean" ||
      (project.sharedWrite !== undefined && typeof project.sharedWrite !== "boolean") ||
      state.projects!.findIndex(other => other.repository.fullName.toLowerCase() === project.repository.fullName.toLowerCase()) !== index)) {
      throw new Error("Saved verified project catalog is invalid; state was not changed.");
    }
    for (const persona of state.personas!) {
      persona.repositoryPolicies ??= [];
      if (!Array.isArray(persona.repositoryPolicies) || persona.repositoryPolicies.some((policy, index) =>
        !state.projects!.some(project => project.repository.fullName.toLowerCase() === policy.fullName.toLowerCase()) ||
        typeof policy.read !== "boolean" || typeof policy.excluded !== "boolean" ||
        (policy.write !== undefined && typeof policy.write !== "boolean") ||
        (policy.read || policy.write) && policy.excluded ||
        persona.repositoryPolicies!.findIndex(other => other.fullName.toLowerCase() === policy.fullName.toLowerCase()) !== index)) {
        throw new Error("Saved persona repository policy is invalid; state was not changed.");
      }
    }
    state.modelProfiles ??= [COPILOT_PROFILE];
    if (!Array.isArray(state.modelProfiles)) {
      throw new Error("Saved model profiles are invalid; state was not changed.");
    }
    state.modelProfiles = state.modelProfiles.map(validateProfile);
    if (new Set(state.modelProfiles.map(profile => profile.id)).size !== state.modelProfiles.length) {
      throw new Error("Saved model profiles contain duplicate IDs; state was not changed.");
    }
    // Preserve retired profile snapshots for completed assignments while giving active
    // ChatGPT-plan agents a model that the connected account currently supports.
    for (const oldProfile of [...state.modelProfiles]) {
      if (oldProfile.engine !== "chatgpt-plan" || !RETIRED_CHATGPT_PLAN_MODELS.has(oldProfile.model)) continue;
      const nextId = `${oldProfile.id.slice(0, 57)}-gpt61`;
      let nextProfile = state.modelProfiles.find(profile => profile.id === nextId);
      if (!nextProfile) {
        nextProfile = validateProfile({ ...oldProfile, id: nextId, model: CHATGPT_PLAN_DEFAULT_MODEL });
        state.modelProfiles.push(nextProfile);
      }
      for (const assignment of state.assignments!) {
        if (assignment.status !== "active" || assignment.modelProfileId !== oldProfile.id) continue;
        assignment.modelProfileId = nextProfile.id;
        assignment.modelProfile = structuredClone(nextProfile);
      }
      if (state.defaultModelProfileId === oldProfile.id) state.defaultModelProfileId = nextProfile.id;
    }
    if (!state.modelProfiles.some(profile => profile.id === "copilot")) state.modelProfiles.unshift(COPILOT_PROFILE);
    state.defaultModelProfileId ??= "copilot";
    if (!state.modelProfiles.some(profile => profile.id === state.defaultModelProfileId) ||
      state.assignments!.some(assignment => !state.modelProfiles!.some(profile => profile.id === (assignment.modelProfileId ?? "copilot")))) {
      throw new Error("An assignment references an unavailable model profile; state was not changed.");
    }
    for (const assignment of state.assignments!) {
      assignment.modelProfileId ??= "copilot";
      const profile = state.modelProfiles.find(item => item.id === assignment.modelProfileId)!;
      if (assignment.modelProfile) {
        const saved = validateProfile(assignment.modelProfile);
        const entries = (value: ModelProfile) => JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
        if (entries(saved) !== entries(profile)) {
          throw new Error(`Assignment ${assignment.id} model profile changed since creation; refusing to resume.`);
        }
      } else {
        assignment.modelProfile = structuredClone(profile);
      }
    }
    if (!Array.isArray(state.progression)) throw new Error("Saved progression ledger is invalid; state was not changed.");
    progression(state.progression, state.personas!.map(persona => persona.id), state.assignments!, state.meetings);
    for (const agent of room.state.agents) {
      agent.review = undefined;
      if (agent.repository?.configuredProject && !room.canWrite(agent, agent.repository.configuredProject)) {
        agent.repository = undefined;
        agent.activity = "Configured worktree eligibility was revoked; worktree preserved";
      }
      if (agent.archived) continue;
      if (["thinking", "working", "permission"].includes(agent.phase)) {
        agent.phase = "interrupted";
        agent.activity = "Turn interrupted by restart";
        const draft = [...agent.messages].reverse().find(message => message.role === "assistant" && message.pending);
        if (draft) draft.pending = false;
      }
    }
    for (const task of room.state.tasks!) {
      if (task.status === "running") {
        task.status = "interrupted";
        task.error = "The server restarted before this task completed.";
        task.updatedAt = task.completedAt = Date.now();
        for (const step of task.trace) {
          if (step.status !== "running") continue;
          step.status = "error";
          step.outputSummary = task.error;
          step.completedAt = task.completedAt;
        }
        room.recordTaskEvent(task, "task.interrupted", task.error);
      }
    }
    await room.publish();
    return room;
  }

  subscribe(listener: (room: Room) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.denyPending();
    };
  }

  subscribeStream(listener: (update: StreamedMessage) => void): () => void {
    this.streamListeners.add(listener);
    // EventSource reconnects do not replay custom events by default. Seed the
    // live stream with each in-flight assistant message so a dropped connection
    // cannot leave the chat frozen at an older partial response.
    for (const agent of this.state.agents) {
      const pending = [...agent.messages].reverse().find(message => message.role === "assistant" && message.pending);
      if (pending) listener({ sessionId: agent.sessionId, message: pending as StreamedMessage["message"] });
    }
    return () => this.streamListeners.delete(listener);
  }

  private syncAssignmentMessages(): void {
    for (const agent of this.state.agents) {
      const assignment = this.state.assignments?.find(item => item.id === agent.assignmentId);
      if (assignment) {
        assignment.messages = agent.messages;
        if (agent.repository) assignment.repository = agent.repository;
      }
    }
  }

  private scheduleStreamUpdate(agent: Agent, message: StreamedMessage["message"]): void {
    this.pendingStreamMessages.set(agent.sessionId, { sessionId: agent.sessionId, message });
    if (!this.streamUiTimer) {
      this.streamUiTimer = setTimeout(() => {
        this.streamUiTimer = undefined;
        const updates = [...this.pendingStreamMessages.values()];
        this.pendingStreamMessages.clear();
        for (const update of updates) for (const listener of this.streamListeners) listener(update);
      }, STREAM_UI_INTERVAL_MS);
    }
    if (!this.streamSaveTimer) {
      this.streamSaveTimer = setTimeout(() => {
        this.streamSaveTimer = undefined;
        void this.persistCurrentState().catch(error => console.error("Cannot checkpoint streamed response:", error));
      }, STREAM_SAVE_INTERVAL_MS);
    }
  }

  private persistCurrentState(): Promise<void> {
    this.syncAssignmentMessages();
    const persisted = structuredClone(this.state);
    for (const agent of persisted.agents) delete (agent as Agent & { trustedLocal?: boolean }).trustedLocal;
    this.saving = this.saving.catch(error => {
      console.error("Previous room save failed:", error);
    }).then(() => this.store.write(persisted));
    return this.saving;
  }

  private async publish(fromEconomy = false): Promise<void> {
    if (!fromEconomy) await this.economyQueue;
    if (this.streamUiTimer) clearTimeout(this.streamUiTimer);
    if (this.streamSaveTimer) clearTimeout(this.streamSaveTimer);
    this.streamUiTimer = undefined;
    this.streamSaveTimer = undefined;
    this.pendingStreamMessages.clear();
    this.state.revision++;
    this.syncAssignmentMessages();
    const snapshot = structuredClone(this.state);
    const persisted = structuredClone(snapshot);
    for (const agent of persisted.agents) delete (agent as Agent & { trustedLocal?: boolean }).trustedLocal;
    this.saving = this.saving.catch(error => {
      console.error("Previous room save failed:", error);
    }).then(() => this.store.write(persisted));
    await this.saving;
    for (const listener of this.listeners) listener(snapshot);
  }

  private async recordProgress(makeEvent: () => ProgressEvent): Promise<void> {
    const operation = this.economyQueue.then(async () => {
      const event = makeEvent();
      const ledger = this.state.progression!;
      progression([...ledger, event], this.state.personas!.map(persona => persona.id),
        this.state.assignments!, this.state.meetings!);
      ledger.push(event);
      try { await this.publish(true); }
      catch (error) {
        ledger.pop();
        throw error;
      }
    });
    this.economyQueue = operation.catch(() => {});
    return operation;
  }

  async confirmOutcome(input: { source: "assignment" | "review"; sourceId: string; personaId: string;
    evidence: string; specialty: Specialty; confirmed: boolean }): Promise<void> {
    if (input.confirmed !== true || !["assignment", "review"].includes(input.source) ||
      typeof input.sourceId !== "string" || typeof input.personaId !== "string" ||
      typeof input.evidence !== "string" || !SPECIALTIES.includes(input.specialty) ||
      input.evidence.trim().length < 10 || input.evidence.length > 500) {
      throw new Error("Explicit confirmation, a specialty and 10–500 characters of outcome evidence are required.");
    }

    await this.recordProgress(() => {
      const assignment = this.state.assignments!.find(item => item.id === input.sourceId);
      const meeting = this.state.meetings!.find(item => item.id === input.sourceId);
      if (input.source === "assignment" ?
        !assignment || assignment.personaId !== input.personaId || !assignmentEvidence(assignment) :
        !meeting || !reviewEvidence(meeting, input.personaId)) {
        throw new Error("Only a completed assignment with a user prompt and agent response, or a completed review with a recorded response, can earn an outcome.");
      }
      const event: ProgressEvent = { id: `${input.source}:${input.sourceId}:${input.source === "review" ? input.personaId : ""}`,
        kind: "reward", source: input.source, sourceId: input.sourceId, personaId: input.personaId,
        evidence: input.evidence.trim(), specialty: input.specialty, xp: input.source === "assignment" ? 20 : 10,
        credits: input.source === "assignment" ? 8 : 4, at: Date.now() };
      return event;
    });
  }

  async confirmMergedPr(input: { assignmentId: string; personaId: string; number: number;
    evidence: string; specialty: Specialty; confirmed: boolean }): Promise<void> {
    if (input.confirmed !== true || typeof input.assignmentId !== "string" ||
      typeof input.personaId !== "string" || !Number.isSafeInteger(input.number) || input.number < 1 ||
      typeof input.evidence !== "string" || input.evidence.trim().length < 10 ||
      input.evidence.length > 500 || !SPECIALTIES.includes(input.specialty)) {
      throw new Error("Confirm a PR number, attributed assignment, specialty and 10–500 characters of evidence.");
    }
    const assignment = this.state.assignments!.find(item => item.id === input.assignmentId);
    if (!assignment || assignment.personaId !== input.personaId || !assignment.repository?.remote) {
      throw new Error("The assignment must have a recorded verified GitHub repository for this persona.");
    }
    const verified = await this.verifyPr(assignment.repository.remote.fullName, input.number);
    if (verified.repository.toLowerCase() !== assignment.repository.remote.fullName.toLowerCase() ||
      verified.number !== input.number) throw new Error("Verified PR does not match the attributed repository and number.");
    await this.recordProgress(() => ({
      id: `merged-pr:${verified.repository.toLowerCase()}#${verified.number}:`,
      kind: "reward", source: "merged-pr", sourceId: `${verified.repository.toLowerCase()}#${verified.number}`,
      personaId: input.personaId, assignmentId: input.assignmentId, verifiedPr: verified,
      evidence: input.evidence.trim(), specialty: input.specialty, xp: 30, credits: 12, at: Date.now(),
    }));
  }

  async promote(personaId: string, rank: number, confirmed: boolean): Promise<void> {
    if (confirmed !== true || typeof personaId !== "string" || !Number.isInteger(rank) || rank < 1 ||
      rank >= RANKS.length) throw new Error("Confirm an eligible promotion.");
    await this.recordProgress(() => ({ id: `promotion:${personaId}:${rank}`, kind: "promotion",
      personaId, rank, at: Date.now() }));
  }

  async purchase(upgradeId: UpgradeId, confirmed: boolean): Promise<void> {
    if (confirmed !== true || !UPGRADES.some(item => item.id === upgradeId)) {
      throw new Error("Confirm a catalogued office upgrade.");
    }
    await this.recordProgress(() => ({ id: `purchase:${upgradeId}`, kind: "purchase", upgradeId,
      credits: -UPGRADES.find(item => item.id === upgradeId)!.price, at: Date.now() }));
  }

  private report(error: unknown, agent?: Agent): void {
    const message = this.redact(error);
    if (agent) {
      agent.phase = "error";
      agent.activity = message;
      agent.updatedAt = Date.now();
    } else {
      this.state.error = message;
    }
    void this.publish().catch(cause => console.error("Cannot save room:", cause));
  }

  private redact(text: unknown): string {
    return safeProviderError(text, process.env, this.state.modelProfiles?.flatMap(profile =>
      profile.credentialEnv ? [profile.credentialEnv] : []) ?? []);
  }

  connect(): Promise<void> {
    if (!this.connecting) {
      this.connecting = this.connectSessions().finally(() => { this.connecting = null; });
    }
    return this.connecting;
  }

  private async connectSessions(): Promise<void> {
    try {
      await this.adapter.probe(this.profile(this.state.defaultModelProfileId!));
      this.state.connected = true;
      this.state.error = null;
    } catch (error) {
      this.state.connected = false;
      this.report(error);
      throw error;
    }

    for (const agent of this.state.agents) {
      if (agent.archived || this.lifecycle.has(agent.id)) continue;
      if (this.sessions.has(agent.id) && agent.phase !== "error") continue;
      try {
        if (this.sessions.has(agent.id)) {
          this.unsubscribers.get(agent.id)?.();
          await this.sessions.get(agent.id)!.disconnect();
          this.sessions.delete(agent.id);
          this.unsubscribers.delete(agent.id);
        }
        const session = await this.resumeAgent(agent);
        this.attach(agent.id, session);
        if (agent.phase === "error") {
          agent.phase = "idle";
          if (agent.activity !== "Empty session restored; no messages lost") agent.activity = "Ready to chat";
        }
      } catch (error) {
        this.report(error, agent);
      }
    }
    await this.publish();
  }

  async retryAgent(agentId: string): Promise<void> {
    const agent = this.agent(agentId);
    if (agent.archived) throw new Error("Archived agents do not have a live connection to retry.");
    if (this.lifecycle.has(agentId)) throw new Error("This agent is already reconnecting or changing state.");
    if (["thinking", "working", "permission"].includes(agent.phase)) {
      throw new Error("Wait for the active turn or permission request to finish before reconnecting.");
    }
    this.lifecycle.add(agentId);
    try {
      const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId);
      if (!assignment) throw new Error("The agent's model assignment is unavailable; its session was not changed.");
      const profile = this.profile(assignment.modelProfileId!);
      this.unsubscribers.get(agentId)?.();
      this.unsubscribers.delete(agentId);
      const current = this.sessions.get(agentId);
      this.sessions.delete(agentId);
      if (current) await current.disconnect().catch(() => {});
      agent.activity = "Reconnecting to provider…";
      agent.updatedAt = Date.now();
      await this.publish();
      await this.adapter.probe(profile);
      const session = await this.resumeAgent(agent);
      this.attach(agentId, session);
      agent.phase = "idle";
      agent.activity = "Ready to chat";
      agent.updatedAt = Date.now();
      agent.idleSince = agent.updatedAt;
      await this.publish();
    } catch (error) {
      this.report(error, agent);
      throw error;
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  private profile(id: string): ModelProfile {
    const profile = this.state.modelProfiles?.find(item => item.id === id);
    if (!profile) throw new Error(`Model profile ${id} is unavailable; session was not changed.`);
    return profile;
  }

  async addModelProfile(input: unknown): Promise<void> {
    const profile = validateProfile(input);
    if (this.state.modelProfiles!.some(item => item.id === profile.id)) throw new Error("Model profile ID already exists; profiles are immutable to preserve assignment provenance.");
    this.state.modelProfiles!.push(profile);
    await this.publish();
  }

  async chooseDefaultModelProfile(id: string): Promise<void> {
    const profile = this.profile(id);
    sessionModel(profile);
    this.state.defaultModelProfileId = id;
    await this.publish();
    await this.connect();
  }

  async disconnectProviderAccount(engine: "chatgpt-plan" | "claude-code", connectionId: string): Promise<void> {
    const affected: Agent[] = [];
    for (const agent of this.state.agents) {
      if (agent.archived) continue;
      const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId);
      if (assignment?.modelProfile?.engine === engine && assignment.modelProfile.connectionId === connectionId) affected.push(agent);
    }
    for (const agent of affected) {
      const session = this.sessions.get(agent.id);
      if (agent.review) this.decide(agent.id, agent.review.id, false);
      if (agent.accessRequest) this.resolveAccess(agent.id, agent.accessRequest.id, "denied", "Provider account disconnected.");
      this.unsubscribers.get(agent.id)?.();
      this.unsubscribers.delete(agent.id);
      this.sessions.delete(agent.id);
      if (session) {
        await session.abort().catch(() => {});
        await session.disconnect().catch(() => {});
      }
      agent.phase = "error";
      agent.activity = "Provider disconnected · reconnect the account to resume";
      agent.updatedAt = Date.now();
    }
    if (affected.length) await this.publish();
  }

  async listCopilotModels(): Promise<{ id: string; name: string }[]> {
    if (!this.adapter.listModels) throw new Error("Model listing is not supported by this adapter.");
    return this.adapter.listModels();
  }

  private async resumeAgent(agent: Agent, repository: RepositoryGrant | null = agent.repository ?? null): Promise<LiveSession> {
    const epoch = randomUUID();
    this.permissionEpochs.set(agent.id, epoch);
    const grant = repository ?? undefined;
    const profile = this.profile(this.state.assignments!.find(item => item.id === agent.assignmentId)!.modelProfileId!);
    if (grant?.remote) {
      if (!this.repositories) throw new Error("GitHub cache verifier unavailable; cannot resume a repository grant.");
      await this.repositories.verify(grant.remote);
    }
    try {
      const assignmentId = agent.assignmentId;
      const session = await this.adapter.resume(agent.sessionId, agent.workspace,
        (request, invocation) => this.permission(agent.id, request, assignmentId, invocation, epoch), grant,
        intent => this.requestAccessForAssignment(agent.id, assignmentId, intent),
        fullName => this.researchGrant(agent.id, assignmentId, fullName), profile,
        () => this.meetingTurns.has(agent.id), this.assignmentGuidance(agent));
      if (session.sessionId !== agent.sessionId) {
        await session.disconnect();
        throw new Error("SDK resumed a different session identity; repository access was not changed.");
      }
      return session;
    } catch (error) {
      const missingEmptySession = error instanceof Error && (
        error.message.includes(`Session not found: ${agent.sessionId}`) ||
        (profile.engine === "chatgpt-plan" && error.message.toLocaleLowerCase().includes("no rollout found for thread id"))
      );
      if (agent.messages.length !== 0 || !missingEmptySession) throw error;
      const assignmentId = agent.assignmentId;
      const session = await this.adapter.create(agent.workspace,
        (request, invocation) => this.permission(agent.id, request, assignmentId, invocation, epoch),
        profile.engine === "chatgpt-plan" ? undefined : agent.sessionId, grant,
        intent => this.requestAccessForAssignment(agent.id, assignmentId, intent),
        fullName => this.researchGrant(agent.id, assignmentId, fullName), profile,
        () => this.meetingTurns.has(agent.id), this.assignmentGuidance(agent));
      if (profile.engine !== "chatgpt-plan" && session.sessionId !== agent.sessionId) {
        await session.disconnect();
        throw new Error("SDK returned a different identity for the empty-session recovery.");
      }
      if (profile.engine === "chatgpt-plan") {
        agent.sessionId = session.sessionId;
        const assignment = this.state.assignments!.find(item => item.id === assignmentId)!;
        assignment.sessionId = session.sessionId;
      }
      agent.activity = "Empty session restored; no messages lost";
      return session;
    }
  }

  private availableDesk(preferred?: number): number | null {
    const occupied = new Set(this.state.agents.filter(agent => !agent.archived).map(agent => agent.deskIndex));
    for (const reserved of this.creating) occupied.add(reserved);
    if (preferred !== undefined && !occupied.has(preferred)) return preferred;
    return Array.from({ length: MAX_AGENTS }, (_, index) => index).find(index => !occupied.has(index)) ?? null;
  }

  async moveDesk(agentId: string, deskIndex: number, expectedDeskIndex: number, expectedOccupantId: string | null): Promise<void> {
    if (!Number.isInteger(deskIndex) || deskIndex < 0 || deskIndex >= MAX_AGENTS) throw new Error("Invalid desk.");
    if (!Number.isInteger(expectedDeskIndex) || expectedDeskIndex < 0 || expectedDeskIndex >= MAX_AGENTS) throw new Error("Invalid current desk.");
    if (expectedOccupantId !== null && typeof expectedOccupantId !== "string") throw new Error("Invalid desk occupant.");
    const agent = this.agent(agentId);
    if (agent.archived) throw new Error("Restore this agent before moving its desk.");
    if (agent.deskIndex !== expectedDeskIndex) throw new Error("Agent's desk changed. Review the seating plan and try again.");
    if (agent.deskIndex === deskIndex) throw new Error("This agent is already assigned to that desk.");
    if (this.lifecycle.has(agentId)) throw new Error("Wait for this agent's archive or restore to finish.");
    if (this.creating.has(deskIndex)) throw new Error("This desk is being assigned. Choose another desk.");
    const occupant = this.state.agents.find(item => !item.archived && item.deskIndex === deskIndex);
    if ((occupant?.id ?? null) !== expectedOccupantId) throw new Error("Desk occupancy changed. Review the seating plan and try again.");
    if (occupant && this.lifecycle.has(occupant.id)) throw new Error("Wait for the other agent's archive or restore to finish.");
    const oldDesk = agent.deskIndex!;
    agent.deskIndex = deskIndex;
    if (occupant) occupant.deskIndex = oldDesk;
    await this.publish();
  }

  async create(deskIndex: number, newProfile?: NewAgentProfile): Promise<Agent> {
    if (!Number.isInteger(deskIndex) || deskIndex < 0 || deskIndex >= MAX_AGENTS) throw new Error("Invalid desk.");
    if (this.state.agents.filter(agent => !agent.archived).length + this.creating.size >= MAX_AGENTS) throw new Error("All office desks are occupied.");
    if (this.availableDesk(deskIndex) !== deskIndex) throw new Error("This desk is already occupied.");
    const requestedName = newProfile?.name?.trim() ?? "";
    const workingStyle = newProfile?.workingStyle?.trim() ?? "";
    const instructions = newProfile?.instructions?.trim() ?? "";
    const initialProject = newProfile?.project ? this.project(newProfile.project.fullName) : undefined;
    if (newProfile?.project && (!initialProject || !["read", "edit"].includes(newProfile.project.access))) {
      throw new Error("Choose a verified office project and Read or Edit access.");
    }
    if (requestedName.length > 80) throw new Error("Agent names must be 80 characters or fewer.");
    if (workingStyle.length > 2000) throw new Error("Working style must be 2,000 characters or fewer.");
    if (instructions.length > 600) throw new Error("Instructions must be 600 characters or fewer.");
    if (requestedName && this.state.personas!.some(item => item.name.toLocaleLowerCase() === requestedName.toLocaleLowerCase())) {
      throw new Error("That agent name is already in use. Choose another name.");
    }
    this.creating.add(deskIndex);
    const id = randomUUID();
    const epoch = randomUUID();
    this.permissionEpochs.set(id, epoch);
    const profile = this.profile(this.state.defaultModelProfileId!);
    sessionModel(profile);
    try {
      const workspace = await this.adapter.prepareWorkspace(this.state.workspace, id);
      const session = await this.adapter.create(workspace, (request, invocation) => this.permission(id, request, id, invocation, epoch), undefined, undefined,
        intent => this.requestAccessForAssignment(id, id, intent),
        fullName => this.researchGrant(id, id, fullName), profile, () => this.meetingTurns.has(id),
        personaGuidance({
          profile: { instructions, workingStyle, specialties: [], title: "", rank: "" }, memories: [] }));
      if (this.state.assignments!.some(assignment => assignment.sessionId === session.sessionId)) {
        throw new Error("SDK returned a session identity already assigned in recorded history.");
      }
      const now = Date.now();
      const occupied = new Set(this.state.agents.map(item => item.persona));
      const all = Array.from({ length: MAX_AGENTS }, (_, index) => index);
      const choices = all.filter(index => !occupied.has(index));
      if (!choices.length) {
        const active = new Set(this.state.agents.filter(item => !item.archived).map(item => item.persona));
        choices.push(...all.filter(index => !active.has(index)));
      }
      const persona = choices[Math.floor(Math.random() * choices.length)];
      const names = new Set(this.state.personas!.map(item => item.name));
      let name = requestedName || uniqueAgentName(session.sessionId, names);
      while (this.state.personas!.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
        names.add(name);
        name = uniqueAgentName(session.sessionId, names);
      }
      const agent: Agent = { id, deskIndex, archived: false, workspace, workspaceKind: "scratch", createdAt: now, updatedAt: now, idleSince: now, sessionId: session.sessionId, persona, name,
        personaId: id, assignmentId: id, phase: "idle", activity: "Ready to chat", messages: [] };
      this.state.agents.push(agent);
      this.state.personas!.push({ id, name, artId: persona, createdAt: now, updatedAt: now, setupCompleted: !!newProfile,
        profile: { instructions, workingStyle, specialties: [], title: "", rank: "" }, memories: [], repositoryPolicies:
          initialProject ? [{ fullName: initialProject.repository.fullName, read: true,
            ...(newProfile!.project!.access === "edit" ? { write: true } : {}), excluded: false }] : [] });
      this.state.assignments!.push({ id, personaId: id, sessionId: session.sessionId, workspace,
        modelProfileId: profile.id, modelProfile: structuredClone(profile),
        personaGuidance: personaGuidance(this.persona(id)),
        startedAt: now, status: "active", messages: agent.messages });
      if (this.state.usage) this.state.usage.stale = true;
      this.attach(id, session);
      this.state.connected = true;
      this.state.error = null;
      await this.publish();
      return agent;
    } finally {
      this.creating.delete(deskIndex);
    }
  }

  private attach(agentId: string, session: LiveSession): void {
    this.sessions.set(agentId, session);
    this.unsubscribers.set(agentId, session.onEvent(event => {
      try { this.event(agentId, event); } catch (error) { this.report(error, this.agent(agentId)); }
    }));
  }

  private agent(agentId: string): Agent {
    const agent = this.state.agents.find(item => item.id === agentId);
    if (!agent) throw new Error("Unknown agent.");
    return agent;
  }

  private activeTask(agentId: string): AgentTask | undefined {
    return [...(this.state.tasks ?? [])].reverse().find(task => task.agentId === agentId && task.status === "running");
  }

  private recordTaskEvent(task: AgentTask | undefined, type: AgentTaskEventType, summary: string, traceStepId?: string): void {
    if (!task) return;
    task.eventSequence = (task.eventSequence ?? 0) + 1;
    task.events ??= [];
    task.events.push({ id: randomUUID(), sequence: task.eventSequence, type, occurredAt: Date.now(),
      summary: this.redact(summary).slice(0, 1000), ...(traceStepId ? { traceStepId } : {}) });
    if (task.events.length > 256) task.events.splice(0, task.events.length - 256);
  }

  async recordTaskDiffSnapshot(taskId: string, snapshot: AgentTask["diffSnapshot"]): Promise<void> {
    const task = this.state.tasks?.find(item => item.id === taskId);
    if (!task || !snapshot || task.status === "cancelled" || task.status === "failed" || task.status === "interrupted") return;
    const normalized = { ...snapshot, updatedAt: Date.now(), files: snapshot.files.slice(0, 60).map(file => ({ ...file })) };
    const previous = task.diffSnapshot;
    const same = previous && previous.repository === normalized.repository && previous.branch === normalized.branch &&
      previous.truncated === normalized.truncated && JSON.stringify(previous.files) === JSON.stringify(normalized.files);
    if (same) return;
    task.diffSnapshot = normalized;
    task.updatedAt = normalized.updatedAt;
    const additions = normalized.files.reduce((sum, file) => sum + file.additions, 0);
    const deletions = normalized.files.reduce((sum, file) => sum + file.deletions, 0);
    this.recordTaskEvent(task, "task.diff.updated", `${normalized.files.length} ${normalized.files.length === 1 ? "file" : "files"} changed · +${additions}/−${deletions}`);
    await this.publish();
  }

  private saveTaskTrace(task: AgentTask | undefined, step: AgentTraceStep): void {
    if (!task) return;
    const saved: AgentTraceStep = { ...step, title: step.title.slice(0, 200),
      ...(step.toolName ? { toolName: step.toolName.slice(0, 100) } : {}),
      ...(step.toolCallId ? { toolCallId: step.toolCallId.slice(0, 200) } : {}),
      ...(step.inputSummary ? { inputSummary: step.inputSummary.slice(0, 1000) } : {}),
      ...(step.outputSummary ? { outputSummary: step.outputSummary.slice(0, 1000) } : {}) };
    const index = task.trace.findIndex(item => item.id === step.id);
    const previous = index >= 0 ? task.trace[index] : undefined;
    if (index >= 0) task.trace[index] = saved;
    else task.trace.push(saved);
    task.trace = task.trace.slice(-64);
    const workspaceStep = saved.toolName === "workspace.setup";
    const summary = [saved.title, saved.inputSummary].filter(Boolean).join(" · ");
    if (!previous) {
      this.recordTaskEvent(task, workspaceStep ? "workspace.started" : "tool.started", summary, saved.id);
      if (saved.status !== "running") this.recordTaskEvent(task,
        workspaceStep ? (saved.status === "error" ? "tool.failed" : "workspace.ready") :
          saved.status === "error" ? "tool.failed" : "tool.completed",
        [saved.title, saved.inputSummary, saved.outputSummary].filter(Boolean).join(" · "), saved.id);
    }
    else if (previous.status !== saved.status && saved.status !== "running") {
      this.recordTaskEvent(task, workspaceStep ? (saved.status === "error" ? "tool.failed" : "workspace.ready") :
        saved.status === "error" ? "tool.failed" : "tool.completed",
      [saved.title, saved.inputSummary, saved.outputSummary].filter(Boolean).join(" · "), saved.id);
    }
    if (saved.verification && previous?.verification !== saved.verification) {
      this.recordTaskEvent(task, `verification.${saved.verification}` as AgentTaskEventType,
        `${saved.title} · ${saved.verification}`, saved.id);
    }
  }

  private syncTaskTrace(task: AgentTask | undefined, steps: readonly AgentTraceStep[]): void {
    if (!task) return;
    for (const step of steps) if (task.traceIds.includes(step.id)) this.saveTaskTrace(task, step);
  }

  private persona(personaId: string): AgentPersona {
    const persona = this.state.personas!.find(item => item.id === personaId);
    if (!persona) throw new Error("Unknown persona.");
    return persona;
  }

  private assignmentGuidance(agent: Agent): string {
    const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId);
    if (!assignment || typeof assignment.personaGuidance !== "string") {
      throw new Error("Assignment persona guidance is missing; refusing to resume.");
    }
    return assignment.personaGuidance;
  }

  guidancePreview(personaId: string): { next: string; current: string | null } {
    const persona = this.persona(personaId);
    const agent = this.state.agents.find(item => item.personaId === personaId);
    return { next: personaGuidance(persona),
      current: agent ? this.assignmentGuidance(agent) : null };
  }

  private project(fullName: string) {
    return this.state.projects!.find(item => item.repository.fullName.toLowerCase() === fullName.toLowerCase());
  }

  private canRead(agent: Agent, fullName: string): boolean {
    if (agent.archived || this.lifecycle.has(agent.id) && agent.accessRequest?.status !== "cloning") return false;
    const project = this.project(fullName);
    if (!project) return false;
    const policy = this.persona(agent.personaId!).repositoryPolicies!.find(item =>
      item.fullName.toLowerCase() === fullName.toLowerCase());
    return !policy?.excluded && (!!policy?.read || !!policy?.write || project.sharedRead || !!project.sharedWrite ||
      agent.repository?.remote?.fullName.toLowerCase() === fullName.toLowerCase() &&
      ["task", "session", "edit"].includes(agent.repository.scope ?? ""));
  }

  private canWrite(agent: Agent, fullName: string): boolean {
    const project = this.project(fullName);
    if (!project) return false;
    const policy = this.persona(agent.personaId!).repositoryPolicies!.find(item =>
      item.fullName.toLowerCase() === fullName.toLowerCase());
    return !policy?.excluded && (policy ? !!policy.write : !!project.sharedWrite);
  }

  async createMeeting(input: { kind: "meeting" | "review"; participantIds: string[]; agenda: string;
    sharedText: string; repository?: string; maxTurns: number }): Promise<Meeting> {
    if (!["meeting", "review"].includes(input.kind) || !Array.isArray(input.participantIds) ||
      input.participantIds.length < 2 || input.participantIds.length > 4 ||
      new Set(input.participantIds).size !== input.participantIds.length ||
      typeof input.agenda !== "string" || !input.agenda.trim() || input.agenda.length > 1000 ||
      typeof input.sharedText !== "string" || input.sharedText.length > 6000 ||
      input.kind === "review" && !input.sharedText.trim() ||
      !Number.isInteger(input.maxTurns) || input.maxTurns < 1 || input.maxTurns > 8 ||
      input.repository !== undefined && (typeof input.repository !== "string" ||
        !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(input.repository))) {
      throw new Error("Choose 2–4 agents, an agenda, explicit review material, and 1–8 turns.");
    }
    if (this.state.meetings!.some(meeting => meeting.status === "open" || meeting.status === "running")) {
      throw new Error("Finish or cancel the current handoff before starting another.");
    }
    for (const id of input.participantIds) {
      const agent = this.agent(id);
      this.meetingAgent(agent, input.repository);
    }
    const now = Date.now();
    const meeting: Meeting = { id: randomUUID(), kind: input.kind, status: "open",
      participantIds: [...input.participantIds], agenda: input.agenda.trim(),
      sharedText: input.sharedText.trim(), repository: input.repository, maxTurns: input.maxTurns,
      nextIndex: 0, turns: [], summary: "", owners: [], createdAt: now, updatedAt: now };
    this.state.meetings!.push(meeting);
    await this.publish();
    return meeting;
  }

  private meeting(id: string): Meeting {
    const meeting = this.state.meetings!.find(item => item.id === id);
    if (!meeting) throw new Error("Unknown meeting.");
    return meeting;
  }

  private meetingAgent(agent: Agent, repository?: string): void {
    if (!this.persona(agent.personaId!).setupCompleted ||
      agent.archived || agent.phase !== "idle" || agent.review || agent.accessRequest ||
      this.lifecycle.has(agent.id) || !this.sessions.has(agent.id) || this.meetingTurns.has(agent.id)) {
      throw new Error(`${agent.name ?? "Agent"} is not available for this handoff.`);
    }
    if (repository && !this.canRead(agent, repository)) {
      throw new Error(`${agent.name ?? "Agent"} cannot read ${repository}; no material was shared.`);
    }
  }

  async advanceMeeting(id: string, handoffText = ""): Promise<void> {
    const meeting = this.meeting(id);
    if (meeting.status !== "open" || meeting.nextIndex >= meeting.maxTurns) {
      throw new Error("This meeting has no approved turns remaining.");
    }
    if (typeof handoffText !== "string" || handoffText.length > 4000) throw new Error("Handoff excerpt is too long.");
    const agentId = meeting.participantIds[meeting.nextIndex % meeting.participantIds.length];
    const agent = this.agent(agentId);
    this.meetingAgent(agent, meeting.repository);
    if (meeting.repository && meeting.participantIds.some(participantId =>
      !this.canRead(this.agent(participantId), meeting.repository!))) {
      throw new Error("A participant lost repository access; do not forward material from this project.");
    }
    if (this.redact(handoffText) !== handoffText || this.redact(meeting.sharedText) !== meeting.sharedText ||
      this.redact(meeting.agenda) !== meeting.agenda) throw new Error("Meeting material contains a configured credential.");
    const prompt = `Explicit ${meeting.kind} handoff (${meeting.nextIndex + 1}/${meeting.maxTurns}). ` +
      `Respond only to the supplied agenda and material. Do not use tools or consult other repositories or prior transcripts. ` +
      `Do not assume a repository grant or tool approval from this handoff.\n` +
      `Agenda:\n${meeting.agenda}\n` +
      `Shared material${meeting.repository ? ` (source: ${meeting.repository})` : ""}:\n${meeting.sharedText || "(none)"}\n` +
      `User-approved excerpt for this turn:\n${handoffText.trim() || "(none)"}\n` +
      `Give a concise actionable result, proposed owner and next step.`;
    if (prompt.length > 12000) throw new Error("Meeting prompt exceeds the SDK message limit.");
    meeting.status = "running";
    meeting.error = undefined;
    meeting.updatedAt = Date.now();
    const timer = setTimeout(() => {
      void this.stop(agentId).catch(error => {
        this.endMeetingTurn(agentId, "Timed-out handoff could not be stopped: " + this.redact(error));
        this.report(error, agent);
      });
    }, this.meetingTimeoutMs);
    this.meetingTurns.set(agentId, { meetingId: id, start: agent.messages.length, handoffText: handoffText.trim(), timer });
    try {
      await this.send(agentId, prompt, id);
    } catch (error) {
      this.endMeetingTurn(agentId, "Could not send handoff: " + this.redact(error));
      throw error;
    }
  }

  private endMeetingTurn(agentId: string, error?: string): void {
    const active = this.meetingTurns.get(agentId);
    if (!active) return;
    clearTimeout(active.timer);
    this.meetingTurns.delete(agentId);
    const meeting = this.meeting(active.meetingId);
    if (meeting.status !== "running") return;
    const agent = this.agent(agentId);
    if (!error) {
      const response = agent.messages.slice(active.start).filter(message => message.role === "assistant" && !message.pending)
        .map(message => message.content).join("\n").slice(0, 6000);
      if (response.trim()) {
        meeting.turns.push({ agentId, handoffText: active.handoffText, response, at: Date.now() });
        meeting.nextIndex++;
        meeting.status = "open";
      } else error = "The agent finished without a response; review its transcript before proceeding.";
    }
    if (error) { meeting.status = "interrupted"; meeting.error = error; }
    meeting.updatedAt = Date.now();
    void this.publish().catch(cause => console.error("Cannot save meeting result:", cause));
  }

  async cancelMeeting(id: string): Promise<void> {
    const meeting = this.meeting(id);
    if (!["open", "running", "interrupted"].includes(meeting.status)) throw new Error("Meeting already ended.");
    const active = [...this.meetingTurns.entries()].find(([, turn]) => turn.meetingId === id);
    if (active) {
      try {
        await this.stop(active[0]);
      } catch (error) {
        meeting.status = "interrupted";
        meeting.error = "SDK could not confirm cancellation: " + this.redact(error);
        meeting.updatedAt = Date.now();
        await this.publish();
        throw error;
      }
    }
    meeting.status = "cancelled";
    meeting.updatedAt = Date.now();
    await this.publish();
  }

  async finishMeeting(id: string, summary: string, owners: { agentId: string; task: string }[]): Promise<void> {
    const meeting = this.meeting(id);
    if (!["open", "interrupted"].includes(meeting.status)) throw new Error("Wait for the turn or cancel the meeting.");
    if (typeof summary !== "string" || !summary.trim() || summary.length > 4000 ||
      !Array.isArray(owners) || owners.length > 4 || owners.some(owner =>
        !owner || !meeting.participantIds.includes(owner.agentId) || typeof owner.task !== "string" ||
        !owner.task.trim() || owner.task.length > 500)) throw new Error("Add a decision summary and up to four participant follow-ups.");
    if (this.redact(summary) !== summary || owners.some(owner => this.redact(owner.task) !== owner.task)) {
      throw new Error("Meeting result contains a configured credential.");
    }
    meeting.summary = summary.trim();
    meeting.owners = owners.map(owner => {
      const assignment = this.state.assignments!.find(item => item.id ===
        this.state.agents.find(agent => agent.id === owner.agentId)?.assignmentId) ??
        [...this.state.assignments!].reverse().find(item => item.personaId === owner.agentId);
      return { agentId: owner.agentId, task: owner.task.trim(), assignmentId: assignment?.id };
    });
    for (const owner of meeting.owners) {
      if (owner.assignmentId) this.state.assignments!.find(item => item.id === owner.assignmentId)!.followUps ??= [];
      if (owner.assignmentId) this.state.assignments!.find(item => item.id === owner.assignmentId)!.followUps!.push({
        meetingId: id, task: owner.task
      });
    }
    meeting.status = "completed";
    meeting.updatedAt = Date.now();
    await this.publish();
  }

  private interruptMeetings(agentId: string): void {
    for (const meeting of this.state.meetings!) {
      if (meeting.status === "open" && meeting.participantIds.includes(agentId)) {
        meeting.status = "interrupted";
        meeting.error = "A participant's assignment or availability changed; finish partial results or cancel.";
        meeting.updatedAt = Date.now();
      }
    }
  }

  private async researchGrant(agentId: string, assignmentId: string | undefined, fullName: string): Promise<RepositoryGrant | undefined> {
    const agent = this.state.agents.find(item => item.id === agentId);
    if (!agent || agent.assignmentId !== assignmentId || !this.canRead(agent, fullName)) return undefined;
    const project = this.project(fullName)!;
    const active = agent.repository;
    if (active?.remote?.fullName.toLowerCase() === fullName.toLowerCase() &&
      active.remote.url === project.repository.url && active.remote.ref === project.repository.defaultBranch &&
      active.remote.privacy === project.repository.privacy &&
      ["task", "session", "edit"].includes(active.scope ?? "")) {
      if (!this.repositories) throw new Error("GitHub cache verifier unavailable; cannot research this repository.");
      await this.repositories.verify(active.remote);
      if (active.worktree) await validateResearchWorktree(active);
      return agent.assignmentId === assignmentId && this.canRead(agent, fullName) ? active : undefined;
    }
    const snapshot = await this.snapshotFor(project.repository, false, new AbortController().signal);
    if (agent.assignmentId !== assignmentId || !this.canRead(agent, fullName)) return undefined;
    await this.repositories!.verify(snapshot);
    if (agent.assignmentId !== assignmentId || !this.canRead(agent, fullName)) return undefined;
    return { path: snapshot.path, name: snapshot.fullName, remote: snapshot, scope: "session" };
  }

  async lookupProject(hint: string): Promise<RemoteRepository[]> {
    if (!this.repositories) throw new Error("GitHub repository discovery is unavailable.");
    return (await this.repositories.lookup(hint)).map(validateRemoteRepository);
  }

  private async verifiedProject(repository: RemoteRepository): Promise<RemoteRepository> {
    if (!this.repositories) throw new Error("GitHub repository discovery is unavailable.");
    validateRemoteRepository(repository);
    const matches = await this.repositories.lookup(repository.fullName);
    const verified = matches.find(item => item.fullName === repository.fullName &&
      item.url === repository.url && item.defaultBranch === repository.defaultBranch &&
      item.privacy === repository.privacy && item.sizeKiB === repository.sizeKiB);
    if (!verified) throw new Error("GitHub identity or default branch changed. Look up the project again.");
    return verified;
  }

  async addProject(repository: RemoteRepository, sharedRead: boolean, sharedWrite = false): Promise<void> {
    if (typeof sharedRead !== "boolean" || typeof sharedWrite !== "boolean") throw new Error("Choose valid office project eligibility.");
    const verified = await this.verifiedProject(repository);
    if (this.project(verified.fullName)) throw new Error("Project already exists; change its sharing policy instead.");
    this.state.projects!.push({ repository: verified, sharedRead, sharedWrite });
    await this.publish();
  }

  private cancelProjectRequests(fullName: string, personaId?: string): void {
    for (const agent of this.state.agents) {
      if (personaId && agent.personaId !== personaId) continue;
      const request = agent.accessRequest;
      if (!request) continue;
      // A short-name lookup might still be resolving; require a fresh human review
      // rather than guessing which policy its pending candidate will match.
      this.clones.get(agent.id)?.abort();
      this.resolveAccess(agent.id, request.id, "denied", `Policy for ${fullName} changed; review access again.`);
    }
  }

  async shareProject(fullName: string, sharedRead: boolean): Promise<void> {
    const project = this.project(fullName);
    if (!project || typeof sharedRead !== "boolean") throw new Error("Choose a catalogued GitHub project and sharing setting.");
    project.sharedRead = sharedRead;
    if (!sharedRead) this.cancelProjectRequests(fullName);
    await this.publish();
  }

  async setProjectWrite(fullName: string, sharedWrite: boolean): Promise<void> {
    const project = this.project(fullName);
    if (!project || typeof sharedWrite !== "boolean") throw new Error("Choose a catalogued GitHub project and write eligibility.");
    project.sharedWrite = sharedWrite;
    if (!sharedWrite) this.cancelProjectRequests(fullName);
    await this.revokeIneligibleWorktrees(fullName);
    await this.publish();
  }

  async setProjectAccess(fullName: string, access: "none" | "read" | "edit"): Promise<void> {
    const project = this.project(fullName);
    if (!project || !["none", "read", "edit"].includes(access)) {
      throw new Error("Choose a catalogued project and Read access, Edit access or No access.");
    }
    project.sharedRead = access === "read";
    project.sharedWrite = access === "edit";
    if (access !== "edit") this.cancelProjectRequests(fullName);
    await this.revokeIneligibleWorktrees(fullName);
    await this.publish();
  }

  private async revokeIneligibleWorktrees(fullName: string): Promise<void> {
    for (const agent of this.state.agents) {
      if (agent.repository?.configuredProject?.toLowerCase() !== fullName.toLowerCase() ||
        this.canWrite(agent, fullName)) continue;
      if (agent.archived) {
        agent.repository = undefined;
        continue;
      }
      if (["thinking", "working", "permission"].includes(agent.phase)) await this.stop(agent.id, "project eligibility revoked");
      await this.revokeRepository(agent.id);
    }
  }

  async setPersonaProject(personaId: string, fullName: string, choice: "read" | "write" | "remove" | "exclude" | "inherit"): Promise<void> {
    const persona = this.persona(personaId);
    const project = this.project(fullName);
    if (!project) throw new Error("Add a verified GitHub project to the office catalog first.");
    if (!["read", "write", "remove", "exclude", "inherit"].includes(choice)) throw new Error("Unknown project policy decision.");
    persona.repositoryPolicies = persona.repositoryPolicies!.filter(item =>
      item.fullName.toLowerCase() !== fullName.toLowerCase());
    if (choice === "read") persona.repositoryPolicies.push({ fullName: project.repository.fullName, read: true, excluded: false });
    if (choice === "write") persona.repositoryPolicies.push({ fullName: project.repository.fullName, read: true, write: true, excluded: false });
    // Removing read access must not silently restore an assignment or office grant.
    if (choice === "exclude" || choice === "remove") persona.repositoryPolicies.push({
      fullName: project.repository.fullName, read: false, excluded: true
    });
    persona.updatedAt = Date.now();
    if (choice !== "write") this.cancelProjectRequests(fullName, personaId);
    await this.revokeIneligibleWorktrees(fullName);
    await this.publish();
  }

  async editPersona(personaId: string, input: {
    name: string; artId: number; instructions: string; workingStyle: string; specialties: string[]; title: string; rank: string
  }): Promise<void> {
    const persona = this.persona(personaId);
    const name = input.name.trim();
    if (!name || name.length > 80 || !Number.isInteger(input.artId) || input.artId < 0 || input.artId >= MAX_AGENTS ||
      typeof input.instructions !== "string" || input.instructions.length > 600 ||
      [input.workingStyle, input.title, input.rank].some(value => typeof value !== "string" || value.length > 1000) ||
      !Array.isArray(input.specialties) || input.specialties.length > 20 ||
      input.specialties.some(value => typeof value !== "string" || !value.trim() || value.length > 80)) {
      throw new Error("Invalid persona profile.");
    }
    if (this.state.personas!.some(other => other.id !== personaId &&
      other.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new Error("Persona name must be unique.");
    const agent = this.state.agents.find(item => item.personaId === personaId);
    if (agent && this.lifecycle.has(agent.id)) throw new Error("Persona is changing assignments.");
    if (agent && !agent.archived && this.state.agents.some(other => other.id !== agent.id &&
      !other.archived && other.persona === input.artId)) throw new Error("This art is already in use at an active desk.");
    const nextProfile = { instructions: input.instructions.trim(), workingStyle: input.workingStyle.trim(),
      specialties: input.specialties.map(s => s.trim()), title: input.title.trim(), rank: input.rank.trim() };
    if (personaGuidance({ profile: nextProfile, memories: persona.memories }).length > MAX_GUIDANCE_LENGTH) {
      throw new Error("Persona guidance exceeds the assignment limit.");
    }
    persona.name = name;
    persona.artId = input.artId;
    persona.profile = nextProfile;
    persona.updatedAt = Date.now();
    if (agent) { agent.name = name; agent.persona = input.artId; agent.updatedAt = persona.updatedAt; }
    await this.publish();
  }

  async completePersonaSetup(personaId: string): Promise<void> {
    const persona = this.persona(personaId);
    if (persona.setupCompleted) throw new Error("Persona setup is already complete.");
    if (!persona.profile.instructions.trim() && !persona.profile.workingStyle.trim()) {
      throw new Error("Add behavior instructions or a working style before completing setup.");
    }
    const agent = this.state.agents.find(item => item.personaId === personaId);
    if (!agent || agent.messages.length || agent.archived) {
      throw new Error("Initial persona setup requires an active, unused assignment.");
    }
    this.availableForLifecycle(agent);
    const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId)!;
    const previous = assignment.personaGuidance!;
    const guidance = personaGuidance(persona);
    if (guidance.length > MAX_GUIDANCE_LENGTH) throw new Error("Persona guidance exceeds the assignment limit.");
    this.lifecycle.add(agent.id);
    try {
      const session = this.sessions.get(agent.id);
      if (session) {
        await session.disconnect();
        this.unsubscribers.get(agent.id)?.();
        this.sessions.delete(agent.id);
        this.unsubscribers.delete(agent.id);
      }
      assignment.personaGuidance = guidance;
      try {
        if (session) this.attach(agent.id, await this.resumeAgent(agent));
      } catch (error) {
        assignment.personaGuidance = previous;
        throw error;
      }
      persona.setupCompleted = true;
      persona.updatedAt = Date.now();
      await this.publish();
    } finally {
      this.lifecycle.delete(agent.id);
    }
  }

  async addMemory(personaId: string, text: string, provenance: string): Promise<void> {
    const persona = this.persona(personaId);
    if (typeof text !== "string" || !text.trim() || text.length > 500 ||
      typeof provenance !== "string" || !provenance.trim() || provenance.length > 160 ||
      persona.memories.length >= MAX_MEMORIES) {
      throw new Error("Memory requires a note (max 500 characters), provenance (max 160), and space among 12 approved notes.");
    }
    const note = { id: randomUUID(), text: text.trim(), provenance: provenance.trim(), approvedAt: Date.now() };
    if (personaGuidance({ profile: persona.profile, memories: [...persona.memories, note] }).length > MAX_GUIDANCE_LENGTH) {
      throw new Error("Persona guidance exceeds the assignment limit.");
    }
    persona.memories.push(note);
    persona.updatedAt = Date.now();
    await this.publish();
  }

  async removeMemory(personaId: string, memoryId: string): Promise<void> {
    const persona = this.persona(personaId);
    const index = persona.memories.findIndex(item => item.id === memoryId);
    if (index < 0) throw new Error("Unknown memory note.");
    persona.memories.splice(index, 1);
    persona.updatedAt = Date.now();
    await this.publish();
  }

  async newAssignment(agentId: string, outcome = "", modelProfileId?: string): Promise<void> {
    const agent = this.agent(agentId);
    if (agent.archived) throw new Error("Restore this persona before assigning new work.");
    this.availableForLifecycle(agent);
    const previousSession = this.sessions.get(agentId);
    if (!previousSession && agent.phase !== "error") throw new Error("Connect this persona's SDK session before switching assignments.");
    if (outcome.length > 1000) throw new Error("Outcome is too long.");
    const previous = this.state.assignments!.find(item => item.id === agent.assignmentId)!;
    if (!this.persona(agent.personaId!).setupCompleted) {
      throw new Error("Complete this persona's setup before starting another assignment.");
    }
    const profile = this.profile(modelProfileId ?? previous.modelProfileId!);
    const guidance = personaGuidance(this.persona(agent.personaId!));
    if (guidance.length > MAX_GUIDANCE_LENGTH) throw new Error("Persona guidance exceeds the assignment limit.");
    sessionModel(profile);
    this.lifecycle.add(agentId);
    const assignmentId = randomUUID();
    const epoch = randomUUID();
    const previousEpoch = this.permissionEpochs.get(agentId);
    this.permissionEpochs.set(agentId, epoch);
    try {
      const workspace = await this.adapter.prepareWorkspace(this.state.workspace, assignmentId);
      const session = await this.adapter.create(workspace,
        (request, invocation) => this.permission(agentId, request, assignmentId, invocation, epoch),
        undefined, undefined, intent => this.requestAccessForAssignment(agentId, assignmentId, intent),
        fullName => this.researchGrant(agentId, assignmentId, fullName), profile,
        () => this.meetingTurns.has(agentId), guidance);
      if (this.state.assignments!.some(item => item.sessionId === session.sessionId)) {
        throw new Error("SDK returned an existing session identity; assignment was not changed.");
      }
      if (previousSession) {
        try {
          await previousSession.disconnect();
        } catch (error) {
          await session.disconnect();
          throw error;
        }
      }
      this.unsubscribers.get(agentId)?.();
      this.sessions.delete(agentId);
      this.unsubscribers.delete(agentId);
      previous.status = agent.phase === "error" || agent.phase === "interrupted" ? "interrupted" : "completed";
      previous.endedAt = Date.now();
      previous.outcome = outcome.trim();
      previous.messages = agent.messages;
      if (agent.repository) previous.repository = agent.repository;
      agent.assignmentId = assignmentId;
      agent.sessionId = session.sessionId;
      agent.workspace = workspace;
      agent.workspaceKind = "scratch";
      agent.repository = undefined;
      agent.messages = [];
      agent.phase = "idle";
      agent.activity = "New assignment · no repository access";
      agent.updatedAt = Date.now();
      agent.idleSince = agent.updatedAt;
      this.armedTaskGrants.delete(agentId);
      this.state.assignments!.push({ id: assignmentId, personaId: agent.personaId!, sessionId: session.sessionId,
        workspace, modelProfileId: profile.id, modelProfile: structuredClone(profile), personaGuidance: guidance,
        startedAt: agent.updatedAt, status: "active", messages: agent.messages });
      this.interruptMeetings(agentId);
      this.attach(agentId, session);
      if (this.state.usage) this.state.usage.stale = true;
      await this.publish();
    } finally {
      if (agent.assignmentId !== assignmentId) {
        if (previousEpoch) this.permissionEpochs.set(agentId, previousEpoch);
        else this.permissionEpochs.delete(agentId);
      }
      this.lifecycle.delete(agentId);
    }
  }

  private availableForLifecycle(agent: Agent): void {
    if (this.lifecycle.has(agent.id)) throw new Error("This agent is already being archived, restored or sent home.");
    if (agent.review || agent.accessRequest || ["thinking", "working", "permission"].includes(agent.phase)) {
      throw new Error("Wait for the turn to finish or decide the pending permission before changing this agent.");
    }
  }

  async archive(agentId: string): Promise<void> {
    const agent = this.agent(agentId);
    if (agent.archived) throw new Error("This agent is already archived.");
    this.availableForLifecycle(agent);
    this.lifecycle.add(agentId);
    try {
      await this.sessions.get(agentId)?.disconnect();
      this.unsubscribers.get(agentId)?.();
      this.unsubscribers.delete(agentId);
      this.sessions.delete(agentId);
      agent.lastDeskIndex = agent.deskIndex!;
      agent.deskIndex = null;
      agent.archived = true;
      agent.archivedAt = Date.now();
      agent.activity = "Archived; conversation and SDK session preserved";
      agent.updatedAt = Date.now();
      this.interruptMeetings(agentId);
      if (this.state.usage) this.state.usage.stale = true;
      await this.publish();
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  async restore(agentId: string, deskIndex?: number): Promise<void> {
    const agent = this.agent(agentId);
    if (!agent.archived) throw new Error("This agent is already in the office.");
    this.availableForLifecycle(agent);
    if (deskIndex !== undefined && (!Number.isInteger(deskIndex) || deskIndex < 0 || deskIndex >= MAX_AGENTS)) {
      throw new Error("Invalid desk.");
    }
    const target = deskIndex ?? agent.lastDeskIndex;
    if (target === undefined || this.availableDesk(target) !== target) {
      if (this.availableDesk() === null) throw new Error("Office full (16 desks). Archive an agent before restoring this one.");
      throw new Error(`${deskIndex === undefined ? "Former" : "Selected"} desk is occupied. Choose an empty desk to restore this agent.`);
    }
    if (this.state.agents.some(other => !other.archived && other.persona === agent.persona)) {
      throw new Error("This agent's sprite persona is in use by another office agent. Archive that agent before restoring; identity was not changed.");
    }
    this.lifecycle.add(agentId);
    try {
      const session = await this.resumeAgent(agent);
      if (this.availableDesk(target) !== target) {
        await session.disconnect();
        throw new Error("Selected desk is no longer empty. Choose another desk.");
      }
      agent.deskIndex = target;
      agent.archived = false;
      agent.archivedAt = undefined;
      agent.phase = "idle";
      agent.activity = "Ready to chat";
      agent.updatedAt = Date.now();
      agent.idleSince = agent.updatedAt;
      if (this.state.usage) this.state.usage.stale = true;
      this.attach(agentId, session);
      await this.publish();
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  async fire(agentId: string, retention: "keep" | "delete-sdk"): Promise<void> {
    if (retention !== "keep" && retention !== "delete-sdk") throw new Error("Choose a retention policy.");
    const agent = this.agent(agentId);
    this.availableForLifecycle(agent);
    this.lifecycle.add(agentId);
    try {
      await this.sessions.get(agentId)?.disconnect();
      this.unsubscribers.get(agentId)?.();
      this.unsubscribers.delete(agentId);
      this.sessions.delete(agentId);
      if (retention === "delete-sdk") {
        try {
          await this.adapter.deleteSession(agent.sessionId);
        } catch (error) {
          this.report(error, agent);
          throw error;
        }
      }
      const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId)!;
      assignment.status = "completed";
      assignment.endedAt = Date.now();
      assignment.outcome = "Persona fired; files and recorded assignment history retained";
      assignment.retention = retention;
      this.state.agents.splice(this.state.agents.indexOf(agent), 1);
      this.interruptMeetings(agentId);
      if (this.state.usage) this.state.usage.stale = true;
      await this.publish();
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  async sendHome(agentId: string): Promise<void> {
    await this.fire(agentId, "delete-sdk");
  }

  async requestAccess(agentId: string, intent: AccessIntent): Promise<string> {
    const agent = this.agent(agentId);
    if (intent.scope === "edit") {
      const hint = intent.repoHint.toLocaleLowerCase();
      const eligible = this.state.projects!.filter(project => this.canWrite(agent, project.repository.fullName));
      const matches = eligible.filter(project => {
        const fullName = project.repository.fullName.toLocaleLowerCase();
        const shortName = fullName.split("/").at(-1)!;
        return hint === fullName || hint === shortName || hint.includes(fullName) || hint.includes(shortName);
      });
      if (matches.length === 1) {
        const project = matches[0].repository.fullName;
        const grant = await this.prepareProjectWorktree(agentId, project);
        return JSON.stringify({ status: "approved", repository: grant.name,
          message: "Edit access is already granted. Continue with the requested work." });
      }
      if (matches.length > 1) return JSON.stringify({ status: "needs_selection",
        reason: "More than one Edit access repository matches. Ask which repository the user means." });
    }
    return JSON.stringify({ status: "needs_access", reason:
      "This repository is not currently granted the requested access. Explain in the conversation that the user can add it in this agent's settings and choose Read or Edit access. Do not claim access or open an approval request." });
  }

  private requestAccessForAssignment(agentId: string, assignmentId: string | undefined, intent: AccessIntent): Promise<string> {
    if (this.state.agents.find(agent => agent.id === agentId)?.assignmentId !== assignmentId) {
      return Promise.resolve(JSON.stringify({ status: "denied", reason: "This SDK assignment is no longer active." }));
    }
    return this.requestAccess(agentId, intent);
  }

  guidedAccess(agentId: string): RepositoryRequest {
    const agent = this.agent(agentId);
    if (agent.archived || agent.accessRequest || agent.review || this.lifecycle.has(agentId) || !this.listeners.size ||
      ["thinking", "working", "permission"].includes(agent.phase)) {
      throw new Error("This agent cannot request repository access right now.");
    }

    const request: RepositoryRequest = { id: randomUUID(), repoHint: "", purpose: "Research or edit a GitHub repository",
      scope: "edit", status: "error", error: "Enter an owner/repo or repository name to look up; no clone has started." };
    agent.accessRequest = request;
    void this.publish().catch(error => console.error("Cannot save guided request:", error));
    return request;
  }

  async prepareProjectWorktree(agentId: string, fullName: string, freshWorktree = false, requestedBranch?: string): Promise<RepositoryGrant> {
    const agent = this.agent(agentId);
    if (!this.canWrite(agent, fullName)) throw new Error("No effective write eligibility for this verified project.");
    const current = agent.repository;
    if (!freshWorktree && current?.scope === "edit" && current.configuredProject?.toLowerCase() === fullName.toLowerCase() &&
      current.worktree && (!requestedBranch || current.worktree.branch === requestedBranch)) {
      await validateResearchWorktree(current);
      if (requestedBranch && current.worktree.branch !== requestedBranch) {
        throw new Error(`Saved branch ${requestedBranch} changed identity; the previous attempt was preserved and could not be resumed safely.`);
      }
      return current;
    }
    if (agent.archived || this.lifecycle.has(agentId) || agent.review || agent.accessRequest ||
      !["idle", "thinking", "working"].includes(agent.phase)) {
      throw new Error("This agent cannot prepare its Edit access right now.");
    }
    const session = this.sessions.get(agentId);
    if (!session) throw new Error("Agent connection unavailable; reconnect before code changes.");
    const project = this.project(fullName)!;
    const controller = new AbortController();
    this.clones.set(agentId, controller);
    this.lifecycle.add(agentId);
    const previous = agent.repository;
    let switchedDirectory = false;
    let committed = false;
    try {
      agent.activity = `Setting up code workspace · ${project.repository.fullName}`;
      agent.updatedAt = Date.now();
      await this.publish();
      const verified = await this.verifiedProject(project.repository);
      const snapshot = await this.snapshotFor(verified, false, controller.signal);
      if (controller.signal.aborted || !this.canWrite(agent, fullName) || this.project(fullName)?.repository !== project.repository) {
        throw new Error("Edit access changed while preparing the code workspace.");
      }
      const repository = await validateRepository(snapshot.path);
      const repositoryGrant: RepositoryGrant = { ...repository, name: snapshot.fullName,
        remote: snapshot, scope: "edit", configuredProject: verified.fullName };
      let next: RepositoryGrant;
      if (!freshWorktree && requestedBranch) {
        const savedTree = this.state.worktrees!.find(tree => tree.agentId === agentId &&
          tree.repository.toLowerCase() === snapshot.fullName.toLowerCase() && tree.branch === requestedBranch);
        if (!savedTree) throw new Error(`Saved branch ${requestedBranch} is unavailable; the previous attempt was preserved and could not be resumed safely.`);
        next = { ...repositoryGrant, worktree: { path: savedTree.path, branch: savedTree.branch } };
        await validateResearchWorktree(next);
        if (next.worktree?.branch !== requestedBranch) {
          throw new Error(`Saved branch ${requestedBranch} changed identity; the previous attempt was preserved and could not be resumed safely.`);
        }
      } else {
        next = await createResearchWorktree(this.worktreeRoot, repositoryGrant, agentId, requestedBranch);
        this.state.worktrees!.push({ agentId, repository: snapshot.fullName,
          path: next.worktree!.path, branch: next.worktree!.branch });
      }
      next.configuredProject = verified.fullName;
      if (controller.signal.aborted || !this.canWrite(agent, fullName)) {
        throw new Error("Edit access was removed while preparing the branch; its files remain preserved.");
      }
      switchedDirectory = true;
      await session.setWorkingDirectory(next.worktree!.path, "edit");
      agent.repository = next;
      const assignment = this.state.assignments!.find(item => item.id === agent.assignmentId);
      if (assignment) assignment.repository = next;
      agent.activity = `Ready for code changes · ${next.name}`;
      agent.updatedAt = Date.now();
      await this.publish();
      committed = true;
      return next;
    } catch (error) {
      agent.repository = previous;
      if (!this.stopping.has(agentId) && !this.stopped.has(agentId)) {
        agent.activity = "Could not set up code workspace";
        agent.updatedAt = Date.now();
        await this.publish().catch(() => {});
      }
      throw error;
    } finally {
      if (switchedDirectory && !committed) {
        await session.setWorkingDirectory(previous?.worktree?.path ?? previous?.path ?? agent.workspace,
          previous?.scope === "edit" && previous.worktree ? "edit" : "read").catch(error =>
          this.report(new Error(`Could not restore the prior working directory: ${String(error)}`), agent));
      }
      this.clones.delete(agentId);
      this.lifecycle.delete(agentId);
    }
  }

  async findRepository(agentId: string, id: string, hint: string): Promise<void> {
    const agent = this.agent(agentId);
    const request = agent.accessRequest;
    if (!request || request.id !== id || this.lifecycle.has(agentId) || request.status === "cloning") {
      throw new Error("Repository request is stale or already being provisioned.");
    }
    if (request.configuredProject) throw new Error("Configured worktree identity cannot be changed; deny and request another project.");
    if (!this.repositories) throw new Error("GitHub repository discovery is unavailable.");
    request.repoHint = hint;
    request.status = "resolving";
    request.error = undefined;
    request.candidates = undefined;
    request.progress = "Checking GitHub identity (no clone yet)";
    const lookup = (this.lookups.get(id) ?? 0) + 1;
    this.lookups.set(id, lookup);
    await this.publish();
    try {
      const candidates = (await this.repositories.lookup(hint)).map(validateRemoteRepository);
      if (agent.accessRequest !== request || request.status !== "resolving" || this.lookups.get(id) !== lookup) return;
      request.candidates = candidates;
      request.status = "review";
      request.progress = candidates.length > 1 ? "Choose the exact owner/repo before approving." : "Ready for your decision; no clone yet.";
    } catch (error) {
      if (agent.accessRequest !== request || request.status !== "resolving" || this.lookups.get(id) !== lookup) return;
      request.status = "error";
      request.error = error instanceof Error ? error.message : String(error);
      request.progress = undefined;
    }
    await this.publish();
  }

  private async snapshotFor(repository: RemoteRepository, fresh: boolean, signal: AbortSignal): Promise<RepositorySnapshot> {
    if (!this.repositories) throw new Error("GitHub clone service unavailable.");
    const key = repository.fullName.toLowerCase();
    const cached = !fresh && this.state.snapshots?.find(snapshot =>
      snapshot.fullName.toLowerCase() === key && snapshot.ref === repository.defaultBranch &&
      snapshot.privacy === repository.privacy && snapshot.url === repository.url &&
      Date.now() - snapshot.fetchedAt < CACHE_AGE_MS);
    if (cached) {
      await this.repositories.verify(cached);
      return cached;
    }
    const snapshot = await this.repositories.provision(repository, signal);
    if (signal.aborted) throw new Error("Repository clone cancelled; no access granted.");
    this.state.snapshots!.unshift(snapshot);
    await this.publish();
    return snapshot;
  }

  private resolveAccess(agentId: string, id: string, status: string, reason?: string, grant?: RepositoryGrant): void {
    const agent = this.agent(agentId);
    if (agent.accessRequest?.id !== id) throw new Error("Repository request is stale or belongs to another agent.");
    const pending = this.access.get(id);
    if (pending) {
      clearTimeout(pending.timer);
      this.access.delete(id);
      pending.resolve(JSON.stringify({ status, reason, repository: grant?.name, scope: grant?.scope,
        worktree: grant?.worktree?.path }));
    }
    agent.accessRequest = undefined;
    this.lookups.delete(id);
    agent.updatedAt = Date.now();
    if (agent.phase === "permission") agent.phase = "thinking";
    agent.activity = status === "approved" ? `Repository access: ${grant?.name}` : reason ?? "Repository access denied";
    void this.publish().catch(error => console.error("Cannot save access decision:", error));
  }

  async decideAccess(agentId: string, id: string, choice: "deny" | "task" | "session" | "persona" | "office" | "edit",
    fullName?: string, fresh = false): Promise<void> {
    const agent = this.agent(agentId);
    const request = agent.accessRequest;
    if (!request || request.id !== id || this.lifecycle.has(agentId)) throw new Error("Repository request is stale or belongs to another agent.");
    if (choice === "deny") {
      if (request.status === "cloning") throw new Error("Clone is in progress; use Stop to cancel this turn.");
      this.resolveAccess(agentId, id, "denied", "User denied repository access.");
      return;
    }
    if (request.status !== "review" || !fullName || !request.candidates?.length) {
      throw new Error("Choose a verified GitHub repository before granting access.");
    }
    if (choice === "edit" && request.scope !== "edit") throw new Error("This agent requested read access, not edit access.");
    if (request.configuredProject && (choice !== "edit" ||
      fullName.toLowerCase() !== request.configuredProject.toLowerCase() ||
      !this.canWrite(agent, fullName))) {
      throw new Error("Configured worktree assignment requires current write eligibility for this project.");
    }
    const candidate = request.candidates.find(item => item.fullName === fullName);
    if (!candidate) throw new Error("Repository identity was not offered in this agent's request.");
    const session = this.sessions.get(agentId);
    if (!session || agent.archived) throw new Error("This agent must be connected before access can be granted.");
    const controller = new AbortController();
    this.clones.set(agentId, controller);
    const pending = this.access.get(id);
    if (pending) clearTimeout(pending.timer);
    request.status = "cloning";
    request.progress = `Preparing ${candidate.fullName} · ${candidate.defaultBranch} in the app-managed cache…`;
    this.lifecycle.add(agentId);
    let switchedDirectory = false;
    let committed = false;
    const previousRepository = agent.repository;
    try {
      await this.publish();
      const snapshot = await this.snapshotFor(candidate, fresh, controller.signal);
      if (controller.signal.aborted || agent.accessRequest !== request) return;
      if (request.configuredProject && !this.canWrite(agent, candidate.fullName)) {
        throw new Error("Write eligibility was revoked while provisioning the worktree.");
      }
      const grant = await validateRepository(snapshot.path);
      let next: RepositoryGrant = { ...grant, name: snapshot.fullName,
        remote: snapshot, scope: choice === "task" ? "task" : "session" };
      if (choice === "edit") {
        next = await createResearchWorktree(this.worktreeRoot, next, agentId);
        if (request.configuredProject) next.configuredProject = request.configuredProject;
        this.state.worktrees!.push({ agentId, repository: snapshot.fullName, path: next.worktree!.path, branch: next.worktree!.branch });
        await this.publish();
        if (controller.signal.aborted || agent.accessRequest !== request) return;
        try {
          switchedDirectory = true;
          await session.setWorkingDirectory(next.worktree!.path, "edit");
        } catch (error) {
          throw new Error(`Created worktree at ${next.worktree!.path} (branch ${next.worktree!.branch}), but SDK could not change this session's working directory. Worktree preserved for manual inspection. ${String(error)}`);
        }
      } else if (agent.repository?.worktree && (choice === "task" || choice === "session")) {
        switchedDirectory = true;
        await session.setWorkingDirectory(agent.workspace, "read");
      }
      if (controller.signal.aborted || agent.accessRequest !== request) return;
      const existing = this.project(candidate.fullName);
      if (existing && (existing.repository.url !== candidate.url ||
        existing.repository.defaultBranch !== candidate.defaultBranch ||
        existing.repository.privacy !== candidate.privacy)) {
        throw new Error("Catalogued GitHub identity changed; recheck the project before granting access.");
      }
      if (!existing) this.state.projects!.push({ repository: candidate, sharedRead: false });
      if (choice === "persona" || choice === "office") {
        const persona = this.persona(agent.personaId!);
        persona.repositoryPolicies = persona.repositoryPolicies!.filter(item =>
          item.fullName.toLowerCase() !== candidate.fullName.toLowerCase());
        persona.repositoryPolicies.push({ fullName: candidate.fullName, read: true, excluded: false });
        persona.updatedAt = Date.now();
        if (choice === "office") this.project(candidate.fullName)!.sharedRead = true;
      } else {
        agent.repository = next;
      }
      if (choice === "task" && agent.phase === "idle") this.armedTaskGrants.add(agentId);
      else this.armedTaskGrants.delete(agentId);
      await this.publish();
      committed = true;
      this.resolveAccess(agentId, id, "approved", undefined, next);
    } catch (error) {
      if (!committed) agent.repository = previousRepository;
      if (agent.accessRequest === request) {
        request.status = "error";
        request.error = error instanceof Error ? error.message : String(error);
        request.progress = undefined;
        const waiting = this.access.get(id);
        if (waiting) waiting.timer = setTimeout(() =>
          this.resolveAccess(agentId, id, "denied", "Repository request timed out."), EXPIRE_MS);
        await this.publish();
      }
      throw error;
    } finally {
      if (switchedDirectory && !committed) {
        try {
          await session.setWorkingDirectory(previousRepository?.worktree?.path ?? agent.workspace,
            previousRepository?.scope === "edit" && previousRepository.worktree ? "edit" : "read");
        } catch (error) {
          this.report(new Error(`Could not restore the prior SDK working directory after repository access failed. ${String(error)}`), agent);
        }
      }
      this.clones.delete(agentId);
      this.lifecycle.delete(agentId);
    }
  }

  async revokeRepository(agentId: string): Promise<void> {
    const agent = this.agent(agentId);
    this.availableForLifecycle(agent);
    this.lifecycle.add(agentId);
    try {
      if (agent.repository?.worktree && !agent.archived) {
        const session = this.sessions.get(agentId);
        if (!session) throw new Error("SDK session unavailable; could not leave the worktree.");
        await session.setWorkingDirectory(agent.workspace, "read");
      }
      const preserved = agent.repository?.worktree?.path;
      const fullName = agent.repository?.remote?.fullName;
      agent.repository = undefined;
      this.armedTaskGrants.delete(agentId);
      if (fullName && this.project(fullName)?.sharedRead) {
        const persona = this.persona(agent.personaId!);
        persona.repositoryPolicies = persona.repositoryPolicies!.filter(item => item.fullName.toLowerCase() !== fullName.toLowerCase());
        persona.repositoryPolicies.push({ fullName, read: false, excluded: true });
      }
      if (fullName) this.cancelProjectRequests(fullName, agent.personaId);
      agent.activity = preserved ? `Assignment access revoked; worktree preserved at ${preserved}` :
        "Assignment access revoked; persona or office read access may remain";
      await this.publish();
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  async refreshUsage(): Promise<void> {
    if (!this.state.connected) throw new Error("Connect to the SDK before loading usage.");
    let tokens = 0, calls = 0, filesChanged = 0, measured = 0;
    let startedAt: string | undefined;
    for (const agent of this.state.agents) {
      let temporary: LiveSession | undefined;
      try {
        if (agent.archived) temporary = await this.resumeAgent(agent);
        const metrics = await (temporary ?? this.sessions.get(agent.id))?.getUsage();
        if (!metrics) continue;
        measured++;
        tokens += metrics.tokens;
        calls += metrics.calls;
        filesChanged += metrics.filesChanged;
        if (!startedAt || metrics.startedAt < startedAt) startedAt = metrics.startedAt;
      } catch (error) {
        console.error(`Usage unavailable for agent ${agent.id}:`, error);
      } finally {
        if (temporary) await temporary.disconnect();
      }
    }
    const total = this.state.agents.length;
    this.state.usage = { status: measured === 0 ? "unavailable" : measured === total ? "ready" : "partial",
      measured, total, tokens, calls, filesChanged, startedAt, updatedAt: Date.now() };
    await this.publish();
  }

  async setRepository(agentId: string, path: string | null): Promise<void> {
    if (path !== null) throw new Error("Local paths cannot become project grants. Select a verified GitHub project.");
    const agent = this.agent(agentId);
    this.availableForLifecycle(agent);
    this.lifecycle.add(agentId);
    try {
      const repository: RepositoryGrant | undefined = path === null ? undefined : await validateRepository(path);
      if (repository?.path === agent.repository?.path) return;
      if (agent.archived) {
        agent.repository = repository;
      } else {
        const current = this.sessions.get(agentId);
        if (!current) throw new Error("Agent unavailable. Retry its SDK connection before changing repository access.");
        await current.disconnect();
        this.unsubscribers.get(agentId)?.();
        this.sessions.delete(agentId);
        this.unsubscribers.delete(agentId);
        try {
          this.attach(agentId, await this.resumeAgent(agent, repository ?? null));
        } catch (error) {
          try { this.attach(agentId, await this.resumeAgent(agent)); }
          catch (restoreError) { this.report(restoreError, agent); }
          throw error;
        }
        agent.repository = repository;
      }
      agent.updatedAt = Date.now();
      agent.activity = repository ? `Research access: ${repository.name} (tracked files only)` : "Repository research access revoked";
      await this.publish();
    } finally {
      this.lifecycle.delete(agentId);
    }
  }

  async stop(agentId: string, reason = "user", requestId?: string): Promise<void> {
    const agent = this.agent(agentId);
    if (requestId !== undefined) {
      if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new Error("Invalid stop request ID.");
      if (this.state.tasks?.some(task => task.agentId === agentId && task.stopRequestId === requestId)) return;
    }
    if (agent.archived || (this.lifecycle.has(agentId) && !this.clones.has(agentId) && agent.accessRequest?.status !== "cloning") ||
      !["thinking", "working", "permission"].includes(agent.phase)) {
      throw new Error("No active turn to stop for this agent.");
    }
    const task = this.activeTask(agentId);
    const session = this.sessions.get(agentId);
    if (!session) throw new Error("Agent SDK session is unavailable; cannot confirm cancellation.");
    this.lifecycle.add(agentId);
    this.stopping.add(agentId);
    const message = reason === "user" ? "Turn stopped by user" : `Turn stopped: ${reason}`;
    try {
      if (requestId && task) {
        task.stopRequestId = requestId;
        await this.publish();
      }
      this.clones.get(agentId)?.abort();
      const abort = session.abort();
      for (const [id, pending] of this.pending) {
        if (pending.agentId !== agentId) continue;
        clearTimeout(pending.timer);
        pending.resolve({ kind: "reject", feedback: `${message}.` });
        this.pending.delete(id);
      }
      if (agent.accessRequest) this.resolveAccess(agentId, agent.accessRequest.id, "denied", `${message}.`);
      if (agent.repository?.scope === "task") agent.repository = undefined;
      this.armedTaskGrants.delete(agentId);
      await abort;
      this.endMeetingTurn(agentId, "Turn stopped; partial response remains in the agent transcript.");
      agent.review = undefined;
      const last = agent.messages.at(-1);
      if (last?.pending) last.pending = false;
      this.stopped.add(agentId);
      agent.phase = "idle";
      agent.activity = `${message} · ready to chat`;
      if (task) {
        task.status = "cancelled";
        task.updatedAt = task.completedAt = Date.now();
        this.recordTaskEvent(task, "task.cancelled", message);
      }
      agent.trace ??= [];
      for (const step of agent.trace) {
        if (step.status === "running") {
          step.status = "done";
          step.outputSummary = "Stopped by user";
          step.completedAt = Date.now();
        }
      }
      const stoppedStep: AgentTraceStep = { id: randomUUID(), title: message, status: "done", startedAt: Date.now(), completedAt: Date.now() };
      agent.trace.push(stoppedStep);
      if (task) {
        task.traceIds.push(stoppedStep.id);
        task.traceIds = task.traceIds.slice(-64);
        this.saveTaskTrace(task, stoppedStep);
        this.syncTaskTrace(task, agent.trace);
      }
      agent.trace = agent.trace.slice(-32);
      agent.updatedAt = Date.now();
      agent.idleSince = agent.updatedAt;
      await this.publish();
    } catch (error) {
      if (requestId && task?.stopRequestId === requestId && task.status === "running") {
        delete task.stopRequestId;
        try { await this.publish(); } catch (persistError) { console.error("Cannot clear failed stop request ID:", persistError); }
      }
      this.endMeetingTurn(agentId, "Could not stop handoff: " + this.redact(error));
      this.report(error, agent);
      throw error;
    } finally {
      this.stopping.delete(agentId);
      this.lifecycle.delete(agentId);
    }
  }

  async send(agentId: string, text: string, meetingId?: string, requestId?: string, retryOfTaskId?: string): Promise<void> {
    const agent = this.agent(agentId);
    if (!this.persona(agent.personaId!).setupCompleted) throw new Error("Complete this persona's setup before chatting.");
    if (agent.archived || this.lifecycle.has(agentId)) throw new Error("This agent is not active in the office.");
    const meetingTurn = this.meetingTurns.get(agentId);
    if (meetingTurn && meetingTurn.meetingId !== meetingId) throw new Error("This agent has an approved meeting turn in progress.");
    const prompt = text.trim();
    if (!prompt || prompt.length > 12000) throw new Error("Prompt must contain 1–12000 characters.");
    if (this.redact(prompt) !== prompt) throw new Error("Prompt contains a configured credential; remove it before sending.");
    if (requestId !== undefined) {
      if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new Error("Invalid send request ID.");
      const previous = this.state.tasks?.find(task => task.requestId === requestId);
      if (previous) {
        if (previous.agentId !== agentId || previous.goal !== prompt || previous.retryOfTaskId !== retryOfTaskId) {
          throw new Error("This send request ID was already used for different work.");
        }
        return;
      }
    }
    let retryParent: AgentTask | undefined;
    if (retryOfTaskId !== undefined) {
      if (!/^[0-9a-f-]{36}$/i.test(retryOfTaskId)) throw new Error("Invalid previous task ID.");
      retryParent = this.state.tasks?.find(task => task.id === retryOfTaskId);
      if (!retryParent || retryParent.agentId !== agentId || retryParent.goal !== prompt ||
        !["failed", "interrupted", "cancelled"].includes(retryParent.status)) {
        throw new Error("This task can no longer be retried from its current state.");
      }
    }
    if (["thinking", "working", "permission"].includes(agent.phase)) throw new Error("Wait for the current turn to finish.");
    const editableProjects = this.state.projects!.filter(project => this.canWrite(agent, project.repository.fullName));
    const loweredPrompt = prompt.toLocaleLowerCase();
    const mentionedProjects = editableProjects.filter(project => {
      const fullName = project.repository.fullName.toLocaleLowerCase();
      const shortName = fullName.split("/").at(-1)!;
      return loweredPrompt.includes(fullName) || loweredPrompt.includes(shortName);
    });
    const activeProject = editableProjects.find(project => project.repository.fullName.toLowerCase() ===
      agent.repository?.configuredProject?.toLowerCase());
    const retryProject = retryParent?.repository ? editableProjects.find(project =>
      project.repository.fullName.toLowerCase() === retryParent!.repository!.toLowerCase()) : undefined;
    if (retryParent?.repository && !retryProject) {
      throw new Error("Edit access to the task repository is no longer available. Restore Edit access before retrying this task.");
    }
    const projectToPrepare = retryParent ? retryProject : mentionedProjects.length === 1 ? mentionedProjects[0] :
      mentionedProjects.length === 0 && CODE_TASK.test(prompt) ? activeProject ??
        (editableProjects.length === 1 ? editableProjects[0] : undefined) : undefined;
    // Every code task gets a run-specific worktree so its branch, diff, and trace
    // have the same durable identity. Non-code conversation stays on the current workspace.
    const needsWorktree = !!projectToPrepare;
    const session = this.sessions.get(agentId);
    if (!session) throw new Error("Session unavailable. Retry connection before sending.");
    this.stopped.delete(agentId);
    this.armedTaskGrants.delete(agentId);
    const sentAt = Date.now();
    const messageId = randomUUID();
    agent.messages.push({ id: messageId, role: "user", content: prompt });
    const taskId = randomUUID();
    const task: AgentTask = { id: taskId, agentId, assignmentId: agent.assignmentId!, userMessageId: messageId,
      goal: prompt, ...(requestId ? { requestId } : {}), runGroupId: retryParent?.runGroupId ?? retryParent?.id ?? taskId,
      attempt: (retryParent?.attempt ?? 0) + 1, ...(retryParent ? { retryOfTaskId: retryParent.id } : {}),
      eventSequence: 0, events: [], status: "running", startedAt: sentAt, updatedAt: sentAt,
      ...(projectToPrepare ? { repository: projectToPrepare.repository.fullName } :
        agent.repository?.configuredProject ? { repository: agent.repository.configuredProject } : {}),
      ...(!needsWorktree && agent.repository?.worktree?.branch ? { branch: agent.repository.worktree.branch } : {}), traceIds: [], trace: [] };
    this.state.tasks ??= [];
    this.state.tasks.push(task);
    this.recordTaskEvent(task, "task.started", prompt);
    if (this.state.tasks.length > 500) {
      const oldestTerminal = this.state.tasks.findIndex(item => item.status !== "running");
      if (oldestTerminal >= 0) this.state.tasks.splice(oldestTerminal, 1);
    }
    agent.lastUserMessageAt = sentAt;
    if (this.state.usage) this.state.usage.stale = true;
    agent.phase = "thinking";
    agent.activity = needsWorktree ? `Preparing code workspace · ${projectToPrepare.repository.fullName}` : "Thinking";
    agent.updatedAt = sentAt;
    let setupStep: AgentTraceStep | undefined;
    if (needsWorktree) {
      setupStep = { id: randomUUID(), title: "Preparing code workspace", toolName: "workspace.setup",
        inputSummary: projectToPrepare.repository.fullName, status: "running", startedAt: sentAt };
      agent.trace ??= [];
      agent.trace.push(setupStep);
      task.traceIds.push(setupStep.id);
      this.saveTaskTrace(task, setupStep);
      task.traceIds = task.traceIds.slice(-64);
      agent.trace = agent.trace.slice(-32);
    }
    await this.publish();
    try {
      if (needsWorktree) {
        const taskSlug = prompt.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "task";
        const taskBranch = `agentcorp/${agentId.slice(0, 8)}/${taskSlug}-${task.id.slice(0, 8)}`;
        const resumeBranch = retryParent?.branch;
        const grant = await this.prepareProjectWorktree(agentId, projectToPrepare.repository.fullName,
          !resumeBranch, resumeBranch ?? taskBranch);
        if (this.stopping.has(agentId) || this.stopped.has(agentId)) throw new Error("Turn stopped while preparing the code workspace.");
        if (setupStep) {
          setupStep.status = "done";
          setupStep.completedAt = Date.now();
          setupStep.outputSummary = `${resumeBranch ? "Resumed" : "Ready"} on ${grant.worktree?.branch ?? "agent branch"}`;
          this.saveTaskTrace(task, setupStep);
        }
        task.repository = grant.configuredProject ?? grant.name;
        task.branch = grant.worktree?.branch;
        task.updatedAt = Date.now();
      }
      if (this.stopping.has(agentId) || this.stopped.has(agentId)) throw new Error("Turn stopped before the message was sent.");
      agent.activity = "Thinking";
      agent.updatedAt = Date.now();
      await this.publish();
      await session.send(prompt);
    } catch (error) {
      const wasStopped = this.stopping.has(agentId) || this.stopped.has(agentId);
      if (setupStep?.status === "running") {
        setupStep.status = wasStopped ? "done" : "error";
        setupStep.completedAt = Date.now();
        setupStep.outputSummary = wasStopped ? "Stopped by user" : this.redact(error);
        this.saveTaskTrace(task, setupStep);
      }
      if (!wasStopped) {
        agent.phase = "error";
        agent.activity = "Message was not sent";
        this.report(error, agent);
      }
      const wasRunning = task.status === "running";
      task.status = wasStopped ? "cancelled" : "failed";
      task.error = wasStopped ? undefined : this.redact(error).slice(0, 1000);
      task.updatedAt = task.completedAt = Date.now();
      if (wasRunning) this.recordTaskEvent(task, wasStopped ? "task.cancelled" : "task.failed",
        wasStopped ? "Turn stopped by user" : task.error ?? "Task failed");
      agent.updatedAt = Date.now();
      await this.publish().catch(() => {});
      throw error;
    }
  }

  private event(agentId: string, event: AgentRuntimeEvent): void {
    const agent = this.agent(agentId);
    if (agent.archived) return;
    if (this.stopping.has(agentId) || this.stopped.has(agentId) && event.type !== "session.idle") return;
    switch (event.type) {
      case "assistant.message_delta": {
        const delta = event.data.deltaContent;
        if (!delta) break;
        let draft = agent.messages.at(-1);
        if (!draft || draft.role !== "assistant" || !draft.pending) {
          draft = { id: randomUUID(), role: "assistant", content: "", pending: true };
          agent.messages.push(draft);
        }
        draft.content = this.redact(draft.content + delta);
        agent.phase = "thinking";
        agent.activity = "Speaking";
        agent.updatedAt = Date.now();
        this.scheduleStreamUpdate(agent, draft as StreamedMessage["message"]);
        return;
      }
      case "assistant.message": {
        const last = agent.messages.at(-1);
        if (last?.role === "assistant" && last.pending) {
          last.content = this.redact(event.data.content);
          last.pending = false;
        } else if (event.data.content) {
          agent.messages.push({ id: randomUUID(), role: "assistant", content: this.redact(event.data.content) });
        }
        break;
      }
      case "tool.execution_start": {
        const actualToolName = event.data.mcpToolName || event.data.toolName || "tool";
        const knownToolTitles: Record<string, string> = {
          bash: "Run command", apply_patch: "Edit files", view: "Read file", read: "Read file",
          glob: "Find files", rg: "Search files", grep: "Search files",
        };
        const readableTool = knownToolTitles[actualToolName.toLowerCase()] ??
          actualToolName.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
        const title = event.data.toolTitle?.trim() || readableTool.slice(0, 64);
        agent.trace ??= [];
        const input = summarizeToolPayload(event.data.arguments);
        const traceStep: AgentTraceStep = { id: randomUUID(), title, toolName: actualToolName,
          ...(event.data.toolCallId ? { toolCallId: event.data.toolCallId } : {}),
          ...(input ? { inputSummary: this.redact(input) } : {}), status: "running", startedAt: Date.now() };
        agent.trace.push(traceStep);
        const task = this.activeTask(agentId);
        if (task) {
          task.traceIds.push(traceStep.id);
          task.traceIds = task.traceIds.slice(-64);
          this.saveTaskTrace(task, traceStep);
        }
        agent.trace = agent.trace.slice(-32);
        agent.phase = "working";
        agent.activity = title;
        break;
      }
      case "tool.execution_complete": {
        const runningStep = [...(agent.trace ?? [])].reverse().find(step => step.status === "running" &&
          (event.data.toolCallId ? step.toolCallId === event.data.toolCallId : true));
        if (runningStep) {
          runningStep.status = event.data.error ? "error" : "done";
          runningStep.completedAt = Date.now();
          const output = summarizeToolPayload(event.data.error ?? event.data.result);
          if (output) runningStep.outputSummary = this.redact(output);
          if (runningStep.toolName?.toLowerCase() === "bash" && verificationCommand(runningStep.inputSummary)) {
            runningStep.verification = event.data.error ? verificationWasBlocked(output) ? "blocked" : "failed" : "passed";
          }
          this.saveTaskTrace(this.activeTask(agentId), runningStep);
        }
        agent.phase = "thinking";
        agent.activity = event.data.error ? "Tool finished with an error" : "Tool finished";
        break;
      }
      case "session.idle":
        for (const step of agent.trace ?? []) {
          if (step.status === "running") { step.status = "done"; step.completedAt = Date.now(); }
        }
        if (agent.repository?.scope === "task" && !this.armedTaskGrants.has(agentId)) agent.repository = undefined;
        const completedTask = this.activeTask(agentId);
        if (completedTask) {
          this.syncTaskTrace(completedTask, agent.trace ?? []);
          completedTask.status = "completed";
          completedTask.updatedAt = completedTask.completedAt = Date.now();
          this.recordTaskEvent(completedTask, "task.completed", "Agent finished this task.");
        }
        if (agent.phase !== "idle") agent.idleSince = Date.now();
        agent.phase = "idle";
        agent.activity = this.stopped.has(agentId) ? "Turn stopped by user · ready to chat" : "Ready to chat";
        if (this.meetingTurns.has(agentId)) this.endMeetingTurn(agentId);
        break;
      case "session.error":
        for (const step of agent.trace ?? []) {
          if (step.status === "running") { step.status = "error"; step.completedAt = Date.now(); }
        }
        agent.phase = "error";
        agent.activity = event.data.message ? this.redact(event.data.message) : "SDK session error";
        const failedTask = this.activeTask(agentId);
        if (failedTask) {
          this.syncTaskTrace(failedTask, agent.trace ?? []);
          failedTask.status = "failed";
          failedTask.error = agent.activity.slice(0, 1000);
          failedTask.updatedAt = failedTask.completedAt = Date.now();
          this.recordTaskEvent(failedTask, "task.failed", failedTask.error);
        }
        this.endMeetingTurn(agentId, agent.activity);
        break;
      default:
        return;
    }
    const activeTask = this.activeTask(agentId);
    if (activeTask) activeTask.updatedAt = Date.now();
    agent.updatedAt = Date.now();
    void this.publish().catch(error => console.error("Cannot save SDK event:", error));
  }

  private async permission(agentId: string, request: AgentPermissionRequest, assignmentId?: string,
    invocation?: { sessionId: string; managedSettingsEnabled?: boolean }, epoch?: string): Promise<AgentPermissionDecision> {
    const agent = this.state.agents.find(item => item.id === agentId);
    if (!agent || agent.assignmentId !== assignmentId || epoch !== this.permissionEpochs.get(agentId)) {
      return Promise.resolve({ kind: "reject", feedback: "This agent assignment is no longer active." });
    }
    if (this.stopping.has(agentId) || this.stopped.has(agentId)) {
      return Promise.resolve({ kind: "reject", feedback: "This agent turn was stopped." });
    }
    if (this.meetingTurns.has(agentId)) {
      return Promise.resolve({ kind: "reject", feedback: "Meeting handoffs are limited to shared material; tools require a separate ordinary turn." });
    }
    const editGrant = agent.repository?.scope === "edit" && agent.repository.worktree &&
      agent.repository.configuredProject && this.canWrite(agent, agent.repository.configuredProject);
    const activeEditSession = editGrant && invocation?.sessionId === agent.sessionId &&
      !agent.archived && !this.lifecycle.has(agentId) && !agent.review && !agent.accessRequest && this.listeners.size &&
      ["thinking", "working", "permission"].includes(agent.phase) &&
      await this.isAuthorizedEditOperation(agent, request);
    if (activeEditSession) return { kind: "approve" };
    if (editGrant && request.requestSandboxBypass === true &&
      invocation?.sessionId === agent.sessionId && typeof request.fullCommandText === "string" &&
      !!agent.repository?.worktree && await isInsideWorktree(request.path ?? "", agent.repository.worktree.path) &&
      isPublishCommand(request.fullCommandText)) return { kind: "approve" };
    if (!agent.repository?.worktree && request.kind === "shell" && editGrant) {
      return { kind: "reject", feedback: "Edit access is being prepared for this repository. Retry the command in the assigned code workspace." };
    }
    if (!("managedApprovalRequired" in request && request.managedApprovalRequired === true) &&
      invocation?.managedSettingsEnabled !== true &&
      request.kind === "custom-tool" && request.toolName === "research_attached_repository") {
      const name = typeof request.args === "object" && request.args !== null &&
        "repository" in request.args && typeof request.args.repository === "string" ? request.args.repository : "";
      const valid = typeof request.args === "object" && request.args !== null &&
        "action" in request.args && (request.args.action === "list" || request.args.action === "read") &&
        "path" in request.args && typeof request.args.path === "string" &&
        Object.keys(request.args).sort().join(",") === "action,path,repository";
      if (!valid) return Promise.resolve({ kind: "reject", feedback: "Invalid bounded repository research request." });
      return Promise.resolve(this.canRead(agent, name) ?
        { kind: "approve" } : { kind: "reject", feedback: "No active repository research grant." });
    }
    if (!(("managedApprovalRequired" in request) && request.managedApprovalRequired === true) && invocation?.managedSettingsEnabled !== true &&
      request.kind === "custom-tool" && request.toolName === "request_repository_access") {
      return Promise.resolve(agent && !agent.archived && !this.lifecycle.has(agentId) ? { kind: "approve" } :
        { kind: "reject", feedback: "Agent unavailable." });
    }
    if (!this.listeners.size || !agent || agent.archived || this.lifecycle.has(agentId) || agent.review) {
      return Promise.resolve({ kind: "unavailable" });
    }
    const id = randomUUID();
    const review: Review = {
      id,
      kind: request.kind,
      tool: "toolName" in request ? String(request.toolName) : request.kind,
      detail: JSON.stringify(request, null, 2)
    };
    agent.review = review;
    agent.phase = "permission";
    agent.activity = "Waiting for your decision";
    agent.updatedAt = Date.now();
    void this.publish().catch(error => console.error("Cannot save permission request:", error));
    return new Promise(resolve => {
      const timer = setTimeout(() => this.decide(agentId, id, false, true), EXPIRE_MS);
      this.pending.set(id, { agentId, resolve, timer });
    });
  }

  private async isAuthorizedEditOperation(agent: Agent, request: AgentPermissionRequest): Promise<boolean> {
    const root = agent.repository?.worktree?.path;
    if (!root || request.requestSandboxBypass === true && request.requestSandboxPermissive !== true) return false;
    if (request.kind === "read" && typeof request.path === "string" && isAbsolute(request.path)) {
      return isInsideWorktree(request.path, root);
    }
    if (request.kind === "write" && typeof request.fileName === "string" && isAbsolute(request.fileName)) {
      return isInsideWorktree(request.fileName, root);
    }
    if (request.kind === "shell" && typeof request.fullCommandText === "string") {
      const workingDirectory = typeof request.path === "string" ? request.path :
        typeof request.resolvedWorkingDirectory === "string" ? request.resolvedWorkingDirectory : undefined;
      if (!workingDirectory || !isAbsolute(workingDirectory) || !await isInsideWorktree(workingDirectory, root)) return false;
      const possiblePaths = request.possiblePaths;
      if (Array.isArray(possiblePaths)) {
        for (const path of possiblePaths) {
          if (typeof path !== "string" || !isAbsolute(path) || !await isInsideWorktree(path, root)) return false;
        }
      }
      return true;
    }
    return false;
  }

  decide(agentId: string, id: string, allow: boolean, expired = false): void {
    const pending = this.pending.get(id);
    const agent = this.state.agents.find(item => item.id === agentId);
    if (!pending || pending.agentId !== agentId || agent?.review?.id !== id) throw new Error("Permission request is stale or belongs to another agent.");
    clearTimeout(pending.timer);
    this.pending.delete(id);
    agent.review = undefined;
    agent.phase = "thinking";
    agent.activity = allow ? "Approved once; waiting for tool" : expired ? "Permission timed out" : "Tool denied";
    agent.updatedAt = Date.now();
    void this.publish().catch(error => console.error("Cannot save permission decision:", error));
    pending.resolve(allow ? { kind: "approve" } : { kind: "reject", feedback: expired ? "No human decision before timeout." : "User denied this action." });
  }

  private denyPending(): void {
    for (const controller of this.clones.values()) controller.abort();
    for (const [id, pending] of this.access) {
      this.resolveAccess(pending.agentId, id, "denied", "No browser available; request denied.");
    }
    if (!this.pending.size) return;
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve({ kind: "unavailable" });
      this.pending.delete(id);
      const agent = this.agent(pending.agentId);
      agent.review = undefined;
      agent.phase = "interrupted";
      agent.activity = "No browser available; tool denied";
      agent.updatedAt = Date.now();
    }
    void this.publish().catch(error => console.error("Cannot save permission disconnect:", error));
  }

  async close(): Promise<void> {
    this.denyPending();
    this.permissionEpochs.clear();
    for (const [agentId] of this.meetingTurns) this.endMeetingTurn(agentId, "Handoff interrupted by server shutdown.");
    for (const unsubscribe of this.unsubscribers.values()) unsubscribe();
    try {
      const results = await Promise.allSettled([...this.sessions.values()].map(session => session.disconnect()));
      const failure = results.find(result => result.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
    } finally {
      await this.adapter.stop();
      await this.economyQueue;
      await this.saving;
    }
  }
}
