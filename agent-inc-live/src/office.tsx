import { contractorsFor, ContractorList } from "./contractors";
import { Organization } from "./organization";
import { ModelPicker, ProviderMark, ProviderPicker, newProviderDraft } from "./provider-picker";
import { claudeDisconnectMessage } from "./provider-disconnect";
import { CopilotSetupHelp, COPILOT_AUTH_SUMMARY, isCopilotAuthenticationError } from "./copilot-setup";
import { CopilotSignIn } from "./copilot-sign-in";
import { ChatGPTSignInSession, type SignInView } from "./chatgpt-sign-in";
import { HappyMachinesFace } from "./happy-machines-face";
import { ProviderEntryDither } from "./provider-entry-dither";
import { goalCommand, isGoal, defaultObjectiveLimits, objectiveTerminal } from "../../shared/hackathon";
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AppButton, IconButton, Disclosure, SelectField, Toggle } from "./controls";
import "./shadcn.css";
import "../../agent-inc/app/styles.css";
import "../live.css";
import "../sdk-chat.css";
import "../overview.css";
import "../controls.css";
import "../design-system.css";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "./components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./components/ui/dropdown-menu";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from "./components/ui/empty";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./components/ui/alert";
import { Badge } from "./components/ui/badge";
import { Separator } from "./components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "./components/ui/field";
import { MessageScrollerProvider, MessageScroller, MessageScrollerViewport, MessageScrollerContent, MessageScrollerButton } from "./components/ui/message-scroller";
import { Drawer, DrawerContent, DrawerTrigger, DrawerClose } from "./components/ui/drawer";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./components/ui/dialog";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "./components/ui/resizable";
import type { GroupImperativeHandle } from "react-resizable-panels";
import { Checkbox } from "./components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "./components/ui/radio-group";
import { Slider } from "./components/ui/slider";
import { Button } from "./components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { MenuIcon, PlusIcon, XIcon, ArrowLeftIcon, ArrowUpRightIcon, CodeXmlIcon, PanelLeftCloseIcon, SunIcon, MoonIcon, MoreHorizontalIcon, MoreVerticalIcon, Trash2Icon, ChevronDownIcon, PlayIcon, PauseIcon, Clock3Icon, GitBranchIcon, LoaderCircleIcon, CheckIcon, TerminalIcon, MonitorIcon, SquareIcon, CircleAlertIcon, SearchIcon, UsersIcon } from "lucide-react";
import { MAX_AGENTS, type Agent as ServerAgent, type AgentTask, type Meeting as ServerMeeting, type Room as ServerRoom } from "../../server/types";
import type { LiveWorldSceneState } from "../../agent-inc/game/scene-state";
import { DAY_LENGTH_SECONDS, sampleDaylight } from "../../agent-inc/game/lighting";
import { nextDeskBreak } from "../../agent-inc/game/desk-behavior";
import { agentPortrait, type CharacterAppearanceRef } from "../../agent-inc/game/character-canvas";
import { characterAppearanceFor, characterAppearanceIndexById, COWORKER_APPEARANCES } from "../../agent-inc/game/character-appearance-content";
import { CHARACTER_DEFINITIONS, DEFAULT_CHARACTER_DEFINITION_ID } from "../../agent-inc/game/character-definition-catalog";
import { effectiveAgentCharacterDefinitionId, isSelectableAgentCharacterDefinition, reservedAgentCharacterDefinitionIds } from "../../shared/agent-character-roster";
import type { World } from "../../agent-inc/game/world";
import { effectiveProjectAccess, roomActors } from "./room";
import { type WorldActivityIntent } from "./world-activity";
import { projectOfficeRoom, projectRoomToWorkstations, type WorldDeskActor as DeskActor } from "./world-projection";
import { Homes } from "./homes";
import { applyShift, isOfficeHours, isVisibleHome, localClockTime, nextShiftChange, shiftProjectionDue, type HomeProjection } from "./commute";
import { createLiveWorldScene, moveLiveWorldAgents, reconcileLiveWorldScene } from "./live-world-simulation";
import type { Actor, PersonaRepositoryPolicy, ProjectPolicy, Room as OfficeRoom, Status } from "./room";
import { findOverlappingTasks } from "./task-conflicts";
import { advanceTeamResultReceipt, hasTeamDeskNotice, prioritizeTeamManagerUpdates, teamOwnerBadgeLabel, teamOwnerLabel,
  teamOwnerRetry, teamUpdateCounts, teamUpdatesByManager, type TeamOwnerUpdate, type TeamResultReceipt } from "./team-updates";
import { TeamUpdateGoal } from "./team-update-goal";
import { currentMeetingPreview, meetingIntegrationReviewProgress, meetingPreviewTaskRevision,
  type CachedMeetingPreview } from "./meeting-preview-cache";
import { failedMeetingDependency } from "../../server/meeting-dependencies";
import { TEAM_RECAP_PROMPT } from "../../shared/team-recap";
import { acceptedHandoffHistory } from "../../shared/achievement-history";
import { delegationTeamOptions, hasAvailableTeamDelegate, teamSuccessCheckLabel, teamSuccessCheckSummary } from "../../shared/team-delegation";
import { meetingRecommendationCandidates } from "./meeting-recommendations";
import { isTaskReviewVersion, pullRequestEvidenceScope, taskHasReviewableChanges, taskReviewHasLaterCodeChanges, verificationHasLaterCodeChanges } from "../../server/task-review-evidence";
import { subscribeToOfficeRoom, type OfficeFeedStatus } from "./office-room-feed";
import { TaskCheckSession, taskCheckFreshness } from "./task-check-session";
import type { CodeDiffFile } from "./code-diff-workspace";
import { greetingForPersona } from "./greeting";
import { delegationManagerForMeeting, isTeamPulseAttentionStatus, summarizeTeamPulse } from "./work-pulse";
import type { ModelProfile } from "../../server/providers";
import type { RemoteRepository } from "../../server/github-repositories";
import { progression, RANKS, SPECIALTIES, UPGRADES, assignmentEvidence, reviewEvidence,
  type ProgressEvent, type Specialty } from "../../server/progression";
import { LIVE_OFFICE_ENVIRONMENT, WORKSTATION_ACTIONS, loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint, type WorldEnvironmentDefinition, type WorkstationAffordance,
  type SpriteInteractionDefinition } from "../../agent-inc/game/environment-content";
import { environmentNavigationIssues } from "../../agent-inc/game/live-layout";
import { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT, ENVIRONMENT_ACTIVATION_RESULT_KEY } from "../../agent-inc/game/environment-catalog-keys";
import type { EnvironmentPackIssue } from "../../agent-inc/game/environment-packs";

// Keep task history, trace rendering, and its supporting controls out of the
// initial office bundle. The conversation view is fetched the first time a
// person opens an agent chat, then stays cached by the browser.
const ConversationTranscript = lazy(() => import("./conversation-transcript")
  .then(module => ({ default: module.ConversationTranscript })));
const TaskHumanReview = lazy(() => import("./task-human-review")
  .then(module => ({ default: module.TaskHumanReview })));
const CodeDiffWorkspace = lazy(() => import("./code-diff-workspace")
  .then(module => ({ default: module.CodeDiffWorkspace })));
const RunHistory = lazy(() => import("./run-history")
  .then(module => ({ default: module.RunHistory })));
// Markdown parsing is only needed once visible conversation or meeting text
// contains formatted content. Keep its parser and GFM plugin out of startup.
const MarkdownRenderer = lazy(() => import("./markdown")
  .then(module => ({ default: module.SafeMarkdown })));

function SafeMarkdown({ content, preview = false }: { content: string; preview?: boolean }) {
  return <Suspense fallback={content}><MarkdownRenderer content={content} preview={preview} /></Suspense>;
}

const LIVE_ENVIRONMENT = LIVE_OFFICE_ENVIRONMENT;
const worldEnvironmentKey = ACTIVE_ENVIRONMENT_KEY;
const STEP = 1 / 30;
const connectedStatus = "Live local agent runtime";
const themeKey = "agentcorp-harness-theme";
const teamResultsSeenKey = "happymachines:team-results-seen:v2";
function readTeamResultsSeen(): Map<string, TeamResultReceipt> {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(teamResultsSeenKey) ??
      localStorage.getItem("happymachines:team-results-seen:v1") ?? "[]");
    if (Array.isArray(entries)) {
      return new Map(entries.flatMap(entry => {
        if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || entry[0].length > 100) return [];
        const value = entry[1];
        if (typeof value === "number" && Number.isFinite(value) && value > 0) return [[entry[0], { at: value, ids: [] }]];
        if (value && typeof value === "object" && typeof value.at === "number" && Number.isFinite(value.at) &&
          value.at > 0 && Array.isArray(value.ids) && value.ids.every((id: unknown) => typeof id === "string" && id.length <= 200)) {
          return [[entry[0], { at: value.at, ids: value.ids.slice(-256) }]];
        }
        return [];
      }));
    }
  } catch { /* A blocked or unavailable preference store keeps receipts session-only. */ }
  return new Map();
}
const diffBranchPreferenceKey = (agentId: string, repository?: string) =>
  `hm:agent-diff-branch:${agentId}:${repository?.trim().toLowerCase() || "default"}`;
const diffTaskPreferenceKey = (agentId: string) => `hm:agent-diff-task:${agentId}`;
const retiredChatGPTPlanModels = new Set(["gpt-5.4"]);
const teamWorkstreams = [
  { label: "engineering", request: /\b(?:code|implement|build|fix|refactor|feature|api|bug)\b/i,
    fit: /\b(?:engineering|engineer|developer|software|frontend|backend|coding|technical)\b/i },
  { label: "product and design", request: /\b(?:design|redesign|ux|ui|user experience|visual|interaction|usability|polish)\b/i,
    fit: /\b(?:product|designer|design|ux|ui|visual|interaction|researcher)\b/i },
  { label: "research", request: /\b(?:research|investigate|compare|evaluate|explore|analy[sz]e)\b/i,
    fit: /\b(?:research|analyst|analysis|strategy|data|science)\b/i },
  { label: "review", request: /\b(?:review|audit|security|test|testing|validate|validation|verify|qa)\b/i,
    fit: /\b(?:review|security|quality|audit|testing|qa)\b/i },
  { label: "documentation", request: /\b(?:document|documentation|readme|guide|write up)\b/i,
    fit: /\b(?:documentation|technical writer|writer|docs|content)\b/i },
  { label: "operations", request: /\b(?:deploy|release|migrate|monitor|instrument|performance|reliability|infrastructure)\b/i,
    fit: /\b(?:operations|devops|infrastructure|reliability|sre|release|performance|platform)\b/i },
];
function agentMatchesRosterSearch(agent: ServerAgent, rawQuery: string, displayName: string): boolean {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (!query) return true;
  const latestMessage = agent.messages.at(-1)?.content ?? "";
  const deskLabel = agent.archived ? `former desk ${(agent.lastDeskIndex ?? 0) + 1}` : `home desk ${(agent.deskIndex ?? 0) + 1}`;
  return [displayName, agent.activity, latestMessage, deskLabel, agent.phase, agent.sessionStartup ?? "", agent.sessionConnection ?? "",
    agent.archived ? "archived" : ""]
    .some(value => value.toLocaleLowerCase().includes(query));
}
const requestedWorkstreams = (prompt: string) => teamWorkstreams.filter(stream => stream.request.test(prompt));
const hasActionChecklist = (prompt: string): boolean => prompt.split("\n").filter(line =>
  /^\s*(?:[-*•]|\d+[.)])\s+/.test(line) &&
  /\b(?:add|build|change|create|design|document|fix|implement|improve|migrate|remove|replace|review|update|write)\b/i.test(line),
).length >= 3;
const hasIndependentWorkstreams = (prompt: string): boolean => {
  // Commas, semicolons, bullets, and connective phrases often separate work
  // without the user explicitly saying "team". Keep this as a gentle option:
  // it only reveals the review-first planner and never dispatches work.
  const clauses = prompt.split(/\r?\n|[,.!?;]+|\b(?:then|also|plus|separately|and)\b/i)
    .map(clause => clause.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
  const action = /\b(?:add|build|change|create|design|document|fix|implement|improve|investigate|migrate|remove|replace|research|review|test|validate|update|write)\b/i;
  const workstreams = new Set(clauses
    .filter(clause => action.test(clause))
    .flatMap(clause => requestedWorkstreams(clause).map(stream => stream.label)));
  return workstreams.size >= 2;
};
const shouldRouteToTeamPlanner = (prompt: string): boolean => {
  const request = prompt.trim();
  if (!request || /\b(?:don't|do not|without|avoid|no)\b.{0,32}\b(?:team|agents|parallel)\b/i.test(request)) return false;
  const explicitlyRequested = /\b(?:plan|split|delegate|coordinate|assign|work|run|build|implement)\b.{0,64}\b(?:team|agents|parallel|between|across)\b/i.test(request) ||
    /\b(?:team|multiple agents|several agents|in parallel)\b.{0,64}\b(?:plan|split|delegate|coordinate|assign|work|run|build|implement)\b/i.test(request);
  // A multi-discipline request is a strong team signal even when the user does
  // not know to ask for a team. A short, explicit action checklist is another
  // useful signal. This is an optional user-planned handoff; managers may also
  // delegate autonomously during ordinary work.
  const spansMultipleWorkstreams = requestedWorkstreams(request).length >= 2 &&
    (/\b(?:and|also|then|plus|separately)\b/i.test(request) || /\n\s*(?:[-*•]|\d+[.)])\s/.test(request));
  return explicitlyRequested || spansMultipleWorkstreams || hasIndependentWorkstreams(request) || hasActionChecklist(request);
};
type AgentPersona = {
  id: string; name: string; artId: number; appearanceId?: string; characterDefinitionId?: string; createdAt: number; updatedAt: number;
  setupCompleted?: boolean;
  profile: { workingStyle: string; specialties: string[]; title: string; rank: string; instructions?: string };
  memories: { id: string; text: string; provenance: string; approvedAt: number }[];
  repositoryPolicies?: PersonaRepositoryPolicy[];
  teamMemberIds?: string[];
};
type Assignment = {
  id: string; personaId: string; sessionId: string; workspace: string;
  repository?: ServerAgent["repository"]; startedAt: number; endedAt?: number;
  outcome?: string; status: "active" | "completed" | "interrupted";
  messages: ServerAgent["messages"]; modelProfileId?: string; modelProfile?: ModelProfile;
};
type SdkAgent = ServerAgent & { personaId?: string; assignmentId?: string };
function RepositoryAccessSwitch({ value, disabled, repository, onChange }: {
  value: "none" | "read" | "edit"; disabled: boolean; repository: string; onChange: (value: "read" | "edit") => void;
}) {
  return <RadioGroup value={value === "none" ? "" : value} disabled={disabled}
    onValueChange={next => { if (next === "read" || next === "edit") onChange(next); }}
    className={`repository-access-switch ${value === "edit" ? "is-edit" : ""} ${value === "none" ? "is-none" : ""}`}
    aria-label={`Repository access for ${repository}`}>
    {(["read", "edit"] as const).map(access => <label className="repository-access-option" key={access}>
      <RadioGroupItem value={access} aria-label={`${access === "read" ? "Read" : "Edit"} access for ${repository}`} />
      <span>{access === "read" ? "Read" : "Edit"}</span>
    </label>)}
  </RadioGroup>;
}
type Meeting = ServerMeeting;
type HandoffRoute = { meetingId: string; managerId?: string };
type MeetingIntegrationPreview = { repository: string; branches: string[];
  status: "clean" | "conflicts" | "uncommitted" | "unavailable"; conflicts: string[]; detail?: string;
  integrationReady: boolean; preparable: boolean; blockers: string[];
  savedBranchStatus?: "current" | "outdated";
  verificationEvidence: { agentName: string; status: "current" | "stale" | "failed" | "blocked" | "running" | "missing";
    summary: string }[];
  earlierPrerequisiteReviews?: string[];
  baseCommit?: string; branchCommits?: { branch: string; commit: string }[]; previewedAt?: number;
  files?: { path: string; additions: number; deletions: number }[]; patch?: string; truncated?: boolean; fileListTruncated?: boolean };
type MeetingIntegrationWorktree = NonNullable<Meeting["integrationWorktree"]>;
type SdkRoom = ServerRoom & { agents: SdkAgent[]; personas?: AgentPersona[]; assignments?: Assignment[];
  projects?: ProjectPolicy[]; meetings?: Meeting[] };
function createsMeetingDependencyCycle(
  dependencies: Readonly<Record<string, readonly string[]>>,
  taskAgentId: string,
  prerequisiteAgentId: string,
): boolean {
  const visited = new Set<string>();
  const reachesTask = (agentId: string): boolean => {
    if (agentId === taskAgentId) return true;
    if (visited.has(agentId)) return false;
    visited.add(agentId);
    return (dependencies[agentId] ?? []).some(reachesTask);
  };
  return reachesTask(prerequisiteAgentId);
}
function explicitMeetingActionItems(sources: readonly string[], participants: readonly { id: string; name: string }[]) {
  const items: { task: string; agentId?: string; dependsOnAgentId?: string }[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    let inActionSection = false;
    for (const line of source.split(/\r?\n/)) {
      const trimmed = line.trim();
      const heading = trimmed.replace(/^#{1,4}\s*/, "").replace(/:$/, "").trim();
      if (/^(?:action items?|next steps?|follow[- ]?ups?|proposed tasks?|task plan|work plan|assignments?)$/i.test(heading)) {
        inActionSection = true;
        continue;
      }
      if (/^(?:acceptance criteria|done when|definition of done|review criteria|verification|checks?|test plan|risks?|notes?)$/i.test(heading)) {
        inActionSection = false;
        continue;
      }
      const match = trimmed.match(/^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]\]\s+)(.+)$/);
      // Owner-labeled lines are explicit even when they are not formatted as
      // Markdown bullets (for example, "Nadia West: Update the status page").
      const candidate = (match?.[1] ?? trimmed).trim();
      if (!candidate) continue;
      const label = candidate.match(/^@?\[([^\]]+)\]\s*(?::|—|-)\s*(.+)$/) ??
        candidate.match(/^@?(.+?)\s*(?::|—|-)\s+(.+)$/);
      const ownerName = label?.[1]?.trim().replace(/^@/, "").toLocaleLowerCase();
      const namedOwner = ownerName && participants.find(participant =>
        participant.name.toLocaleLowerCase() === ownerName);
      // Generic bullets are task candidates only in an explicit action section.
      // This avoids treating acceptance checks, risks, or meeting notes as jobs.
      if (!inActionSection && !namedOwner) continue;
      const taskText = (namedOwner && label ? label[2] : candidate).trim();
      // Only create dependency links from an explicit, recognizable participant
      // name. Natural-language implications are left for the user to review.
      const dependencyLabel = taskText.match(/\s+\((?:after|depends on)\s*:?\s*([^)]+)\)\s*$/i);
      const dependencyName = dependencyLabel?.[1]?.trim().toLocaleLowerCase();
      const dependencyOwner = dependencyName && participants.find(participant =>
        participant.name.toLocaleLowerCase() === dependencyName);
      const task = (dependencyOwner && dependencyLabel ? taskText.slice(0, dependencyLabel.index).trim() : taskText).slice(0, 500);
      const key = task.toLocaleLowerCase().replace(/\s+/g, " ");
      if (!task || seen.has(key)) continue;
      seen.add(key);
      items.push({ task, ...(namedOwner ? { agentId: namedOwner.id } : {}),
        ...(dependencyOwner ? { dependsOnAgentId: dependencyOwner.id } : {}) });
      if (items.length >= 12) return items;
    }
  }
  return items;
}
type ProviderConnection = { id: string; provider: "chatgpt" | "claude" | "copilot"; label: string; connectedAt: number;
  planUsage: boolean; storageConsentRequired: boolean; disconnected?: boolean; email?: string; name?: string };
type AgentDiffSnapshot = { available: boolean; reason?: string; repository?: string; branch?: string; taskId?: string; integrationId?: string; contentFingerprint?: string;
  files?: CodeDiffFile[]; truncated?: boolean; fileListTruncated?: boolean; headCommit?: string; workingTreeDirty?: boolean; pullRequestUrl?: string;
  pullRequest?: { url: string; state: "open" | "closed" | "merged"; draft: boolean;
    review: "approved" | "changes-requested" | "review-required" | "none";
    checks: "passing" | "failing" | "pending" | "unknown"; headCommit?: string; checkedAt: number };
  publication?: { status: "local" | "pushed"; checkedAt: number; commit?: string };
  branches?: { branch: string; label?: string; current: boolean; recoveryCandidate?: boolean }[] };
type DiffLoadState = { snapshot: AgentDiffSnapshot | null; loading: boolean; error: string | null; updatedAt: number | null };
function personaFor(room: SdkRoom | null, agent: SdkAgent | undefined): AgentPersona | undefined {
  return room?.personas?.find(persona => persona.id === agent?.personaId);
}
function agentName(room: SdkRoom | null, agent: SdkAgent | undefined): string {
  return personaFor(room, agent)?.name || agent?.name || agent?.id || "Agent";
}
function writableProjectsForAgent(room: SdkRoom | null, agent: SdkAgent | undefined): Set<string> {
  const projects = new Set(effectiveProjectAccess(room?.projects ?? [], personaFor(room, agent)?.repositoryPolicies)
    .filter(project => project.write).map(project => project.project.repository.fullName.toLowerCase()));
  if (agent?.repository?.scope === "edit" && agent.repository.remote?.fullName) {
    projects.add(agent.repository.remote.fullName.toLowerCase());
  }
  return projects;
}
function workUpdateLabel(timestamp: number, now: number): string {
  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < 60_000) return "Updated just now";
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} hr ago`;
  return `Updated ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(timestamp)}`;
}
function agentArt(room: SdkRoom | null, agent: SdkAgent): CharacterAppearanceRef {
  const persona = personaFor(room, agent);
  return persona?.appearanceId ?? persona?.artId ?? agent.persona ?? 0;
}
function appearanceName(id: string): string {
  const name = id.split(".").at(-1) ?? id;
  return name.replaceAll("-", " ").replace(/\b\w/g, letter => letter.toLocaleUpperCase());
}
function isActive(agent: SdkAgent): agent is SdkAgent & { deskIndex: number } {
  return !agent.archived && agent.deskIndex !== null;
}
function delegationAvailability(agent: SdkAgent, persona?: AgentPersona): string {
  if (agent.archived) return "Archived";
  if (agent.sessionConnection === "paused") return "Connection paused";
  if (agent.sessionStartup === "failed") return "Setup failed";
  if (agent.workspaceReady === false) return "Preparing workspace";
  if (persona?.setupCompleted === false) return "Setup needed";
  if (agent.providerReconnect) return "Reconnecting";
  if (agent.sessionStartup === "starting" || agent.sessionConnection === "starting") return "Starting";
  if (agent.sessionConnection === "failed") return "Connection failed";
  if (agent.phase === "interrupted") return "Interrupted";
  if (agent.phase === "error") return "Needs attention";
  if (agent.phase === "permission") return "Needs your approval";
  if (agent.phase === "idle") return "Ready";
  return "Working";
}
function setupFailureSummary(detail: string | undefined): string {
  if (isCopilotAuthenticationError(detail)) return `${COPILOT_AUTH_SUMMARY} Your agent and conversation are saved.`;
  if (detail && /\bENOSPC\b|no space left on device|disk is full/i.test(detail)) {
    return "This computer is out of storage. Free some space, then retry; your agent setup is saved.";
  }
  if (detail && /\b(?:EACCES|EPERM)\b|operation not permitted/i.test(detail)) {
    return "The system blocked a step needed to start this agent. Check HappyMachines’ access to its workspace, then retry; your setup is saved.";
  }
  if (detail && /not signed in|invalid api key|authentication required|unauthorized|\b401\b/i.test(detail)) {
    return "The provider did not accept its sign-in. Check the provider account or credentials, then retry; your setup is saved.";
  }
  if (detail && /timeout|timed out|ECONN|network|provider.*(?:offline|unavailable)/i.test(detail)) {
    return "The agent provider did not respond in time. Your setup is saved; retry when the provider is available.";
  }
  return "HappyMachines could not start this agent session. Your setup is saved, and you can safely retry.";
}
function providerProfileRuntime(room: SdkRoom | null, profileId: string): { label: string; detail: string; tone: "ready" | "attention" | "quiet" } {
  const assignments = new Map((room?.assignments ?? []).map(assignment => [assignment.id, assignment]));
  const assignedAgents = (room?.agents ?? []).filter(agent => {
    if (agent.archived || !agent.assignmentId) return false;
    const assignment = assignments.get(agent.assignmentId);
    return assignment?.status === "active" && assignment.modelProfileId === profileId;
  });
  if (!assignedAgents.length) return { label: "Not in use", detail: "No active agent session uses this profile.", tone: "quiet" };

  // Count each session in exactly one bucket: provider reconnect state takes
  // precedence, then setup, then a usable session or one needing attention.
  const reconnecting = assignedAgents.filter(agent => agent.sessionConnection !== "paused" && (agent.providerReconnect ||
    agent.phase === "error" && /^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(agent.activity))).length;
  const starting = assignedAgents.filter(agent => agent.sessionConnection !== "paused" && !agent.providerReconnect &&
    (agent.sessionConnection === "starting" || agent.sessionStartup === "starting")).length;
  // A healthy-looking phase is only a saved conversation state. Call a
  // provider ready after this server process has actually attached its session.
  const ready = assignedAgents.filter(agent => !agent.providerReconnect && agent.sessionConnection === "ready" &&
    agent.sessionStartup !== "failed" && ["idle", "thinking", "working", "permission"].includes(agent.phase)).length;
  const attention = assignedAgents.length - ready - reconnecting - starting;
  if (ready && !attention && !reconnecting && !starting) return { label: "Ready", detail: `${ready} active agent session${ready === 1 ? "" : "s"}.`, tone: "ready" };
  if (starting && !ready && !reconnecting && !attention) return { label: "Starting", detail: `${starting} agent session${starting === 1 ? "" : "s"} starting.`, tone: "quiet" };
  if (ready || reconnecting || starting) {
    const parts = [ready ? `${ready} ready` : "", starting ? `${starting} starting` : "",
      reconnecting ? `${reconnecting} reconnecting` : "", attention ? `${attention} need attention` : ""].filter(Boolean);
    return { label: "Mixed", detail: parts.join(" · "), tone: attention ? "attention" : "quiet" };
  }
  return { label: "Needs attention", detail: `${attention} agent session${attention === 1 ? "" : "s"} need attention.`, tone: "attention" };
}
async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 403) return response;
  const body = await response.clone().json().catch(() => null) as { error?: string } | null;
  if (body?.error !== "Open the app at the printed URL first.") return response;
  // A restarted local server rotates its in-memory session token. Refresh the
  // same-origin cookie and retry once so an already-open UI recovers cleanly.
  await fetch("/", { cache: "no-store" });
  return fetch(input, init);
}

async function post(path: string, body: Record<string, unknown>): Promise<SdkRoom> {
  const response = await apiFetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: SdkRoom & { error?: string } = await response.json();
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

function updatePersonas(world: World | undefined, room: SdkRoom): void {
  if (!world) return;
  for (const agent of room.agents) {
    if (isActive(agent)) {
      world.setAgentPersona(agent.deskIndex, agentArt(room, agent));
      const persona = personaFor(room, agent);
      const characterId = effectiveAgentCharacterDefinitionId(persona ?? {});
      void world.setAgentCharacterDefinition(agent.deskIndex, characterId).catch((error: unknown) => {
        // Authored character art is presentation-only. A bad/missing sheet must
        // leave the existing procedural appearance in place, not leak an
        // unhandled rejection into the live office UI.
        console.warn(`Could not load character art for ${agent.name}; keeping the current appearance.`, error);
      });
    }
  }
}

const QUEUED_PROMPTS_STORAGE_KEY = "happymachines.queued-prompts.v2";
const LEGACY_QUEUED_PROMPTS_STORAGE_KEY = "happymachines.queued-startup-prompt.v1";
type QueuedPrompt = { agentId: string; prompt: string; requestId: string; deliveryState?: "needs-review"; recoveryTaskId?: string; deliveryError?: string };
function readQueuedPrompts(): QueuedPrompt[] {
  try {
    const value = sessionStorage.getItem(QUEUED_PROMPTS_STORAGE_KEY) ??
      sessionStorage.getItem(LEGACY_QUEUED_PROMPTS_STORAGE_KEY);
    if (!value) return [];
    const parsed = JSON.parse(value) as unknown;
    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    return candidates.filter((item): item is QueuedPrompt => !!item && typeof item === "object" &&
      typeof (item as QueuedPrompt).agentId === "string" &&
      typeof (item as QueuedPrompt).prompt === "string" &&
      typeof (item as QueuedPrompt).requestId === "string");
  } catch {
    return [];
  }
}
function saveQueuedPrompts(queued: readonly QueuedPrompt[]): void {
  try {
    if (queued.length) sessionStorage.setItem(QUEUED_PROMPTS_STORAGE_KEY, JSON.stringify(queued));
    else sessionStorage.removeItem(QUEUED_PROMPTS_STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_QUEUED_PROMPTS_STORAGE_KEY);
  } catch { /* Storage may be unavailable. */ }
}

function DelegationTeamSettings({ manager, coworkers, onSave, updatesAvailable }: {
  manager: AgentPersona;
  coworkers: { id: string; name: string; role?: string; specialties?: string[]; availability: string;
    projectAccess?: string; projectAccessDetail?: string }[];
  onSave: (memberIds: string[] | null) => Promise<boolean>;
  updatesAvailable: boolean;
}) {
  const [scope, setScope] = useState<"office" | "team">(manager.teamMemberIds === undefined ? "office" : "team");
  const [memberIds, setMemberIds] = useState(manager.teamMemberIds ?? []);
  const [saving, setSaving] = useState(false);
  const changed = scope === "office" ? manager.teamMemberIds !== undefined :
    manager.teamMemberIds === undefined || manager.teamMemberIds.length !== memberIds.length ||
    memberIds.some(id => !manager.teamMemberIds?.includes(id));
  const save = async () => {
    setSaving(true);
    try {
      await onSave(scope === "office" ? null : memberIds);
    } finally {
      setSaving(false);
    }
  };
  return <section className="panel-section flex flex-col gap-3" aria-label="Delegation team">
    <div>
      <h4>Delegation team</h4>
      <p>Delegation runs automatically; work waits when a teammate is busy, still setting up, or lacks project access. Adding a teammate here never grants repository access.</p>
    </div>
    <SelectField<"office" | "team"> label="Who can receive assignments" value={scope}
      onValueChange={setScope} disabled={saving} options={[
        { value: "office", label: "Entire office" },
        { value: "team", label: "Selected teammates" },
      ]} />
    {scope === "team" && <fieldset className="flex flex-col gap-2" disabled={saving}>
      <legend className="mb-2 text-sm font-medium">Teammates</legend>
      <p className="text-xs text-muted-foreground">Role, availability, and project access are shown for each person. Access is checked again for every assignment.</p>
      {coworkers.some(coworker => coworker.availability === "Former teammate") &&
        <p className="text-muted-foreground">Former teammates stay selected until you remove them here.</p>}
      {coworkers.length === 0 && <p>No coworkers yet. Add an agent to build this team.</p>}
      {coworkers.map(coworker => {
        const checked = memberIds.includes(coworker.id);
        return <div key={coworker.id} className="flex min-w-0 flex-col gap-0.5">
          <label className="flex min-w-0 items-center gap-2 text-sm">
            <Checkbox checked={checked} disabled={saving || !checked && memberIds.length >= MAX_AGENTS - 1}
              onCheckedChange={next => setMemberIds(ids => next ? [...ids, coworker.id] : ids.filter(id => id !== coworker.id))} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{coworker.name}</span>
              {(coworker.role || coworker.specialties?.length) && <small className="block truncate text-muted-foreground">
                {[coworker.role, ...(coworker.specialties ?? [])].filter(Boolean).join(" · ")}
              </small>}
            </span>
            <span className="ml-auto flex shrink-0 flex-col items-end">
              <small className="text-muted-foreground">{coworker.availability}</small>
              <small className="text-muted-foreground">{coworker.projectAccess ?? "No repo access"}</small>
            </span>
          </label>
          {coworker.projectAccessDetail && coworker.projectAccessDetail !== "No verified project access" &&
            <details className="ml-7 text-xs">
              <summary className="cursor-pointer text-muted-foreground">Project grants</summary>
              <ul className="mt-1 grid gap-0.5 text-muted-foreground">
                {coworker.projectAccessDetail.split("\n").map(entry => <li key={entry} className="break-words">{entry}</li>)}
              </ul>
            </details>}
        </div>;
      })}
      {memberIds.length === 0 && <p className="text-muted-foreground">With no teammates selected, new automatic assignments pause.</p>}
    </fieldset>}
    {!updatesAvailable && <p role="status">Team changes can be saved when live office updates reconnect. Your selections remain here.</p>}
    <Button type="button" size="sm" className="self-start" disabled={saving || !changed || !updatesAvailable} onClick={() => void save()}>
      {saving ? "Saving…" : "Save team"}
    </Button>
  </section>;
}

function LiveOffice() {
  const [sdkRoom, setSdkRoom] = useState<SdkRoom | null>(null);
  const [recoveryNow, setRecoveryNow] = useState(() => Date.now());
  const [recoveryRetryingId, setRecoveryRetryingId] = useState<string | null>(null);
  const [workRetryingTaskId, setWorkRetryingTaskId] = useState<string | null>(null);
  const [activeEnvironment, setActiveEnvironment] = useState<WorldEnvironmentDefinition>(LIVE_ENVIRONMENT);
  const [builtInWorldEnvironments, setBuiltInWorldEnvironments] = useState<WorldEnvironmentDefinition[]>([LIVE_ENVIRONMENT]);
  const [customWorldEnvironments, setCustomWorldEnvironments] = useState<WorldEnvironmentDefinition[]>([]);
  const [worldCatalogRetry, setWorldCatalogRetry] = useState(0);
  const [worldCatalogError, setWorldCatalogError] = useState(false);
  const [worldCatalogIssues, setWorldCatalogIssues] = useState<EnvironmentPackIssue[]>([]);
  const worldEnvironments = useMemo(() => [...builtInWorldEnvironments, ...customWorldEnvironments], [builtInWorldEnvironments, customWorldEnvironments]);
  const sceneClockRef = useRef<number | null>(null);
  const [connection, setConnection] = useState("Connecting to local Copilot SDK…");
  const [officeFeedStatus, setOfficeFeedStatus] = useState<OfficeFeedStatus>({ state: "connecting" });
  const [panelOpen, setPanelOpen] = useState(false);
  const [showAllWork, setShowAllWork] = useState(false);
  const [workSearch, setWorkSearch] = useState("");
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [combinedReviewMeetingId, setCombinedReviewMeetingId] = useState<string | null>(null);
  const [taskReviewId, setTaskReviewId] = useState<string | null>(null);
  const [canvasLayoutOpen, setCanvasLayoutOpen] = useState(false);
  const [computerApp, setComputerApp] = useState<"code" | "history" | "preview">("code");
  const [taskPreview, setTaskPreview] = useState<{ taskId: string; branch: string; url: string } | null>(null);
  const [taskPreviewLoading, setTaskPreviewLoading] = useState(false);
  const [taskPreviewError, setTaskPreviewError] = useState("");
  const [taskPreviewPolicy, setTaskPreviewPolicy] = useState<{ available: boolean; description: string }>({
    available: false, description: "Checking preview restrictions…",
  });
  const [taskCheckOptions, setTaskCheckOptions] = useState<{ name: string; label: string }[]>([]);
  const [taskCheckProfiles, setTaskCheckProfiles] = useState<{ id: string; version: number; fingerprint: string; label: string; checks: string[] }[]>([]);
  const [taskCheckProfileId, setTaskCheckProfileId] = useState("");
  const [taskCheckProfileWarning, setTaskCheckProfileWarning] = useState("");
  const [taskCheckPolicy, setTaskCheckPolicy] = useState<{ available: boolean; description: string }>({
    available: false, description: "Checking project-check restrictions…",
  });
  const [taskCheckName, setTaskCheckName] = useState("");
  const [taskCheckSession] = useState(() => new TaskCheckSession(apiFetch));
  const taskCheckStates = useSyncExternalStore(taskCheckSession.subscribe, taskCheckSession.getSnapshot);
  const [taskCheckError, setTaskCheckError] = useState("");
  const [preferredChatWidth, setPreferredChatWidth] = useState(() => {
    try {
      // Keep chat compact beside the code diff by default. Preserve an explicit
      // user resize from earlier sessions.
      // v3 starts with a narrower default after older versions could save an
      // oversized split. A deliberate resize in v3 remains stable afterward.
      const saved = Number(window.localStorage.getItem("hm:code-chat-width-v3"));
      return Number.isFinite(saved) && saved >= 320 && saved <= 640 ? saved : 400;
    } catch { return 400; }
  });
  const canvasGroupRef = useRef<GroupImperativeHandle | null>(null);
  const [agentDiffState, setAgentDiff] = useState<DiffLoadState>({
    snapshot: null, loading: false, error: null, updatedAt: null,
  });
  const [combinedDiff, setCombinedDiff] = useState<DiffLoadState>({ snapshot: null, loading: false, error: null, updatedAt: null });
  const [combinedDiffRetry, setCombinedDiffRetry] = useState(0);
  const agentDiff = combinedReviewMeetingId ? combinedDiff : agentDiffState;
  const [selectedDiffPath, setSelectedDiffPath] = useState("");
  const [selectedDiffBranch, setSelectedDiffBranch] = useState("");
  const [selectedDiffTaskId, setSelectedDiffTaskId] = useState("");
  const selectedDiffBranchRef = useRef("");
  const [leftMenuOpen, setLeftMenuOpen] = useState(false);
  const [rosterView, setRosterView] = useState<"people" | "organization">("organization");
  const [tab, setTab] = useState<"store" | "agents" | "meetings">("agents");
  const [teamDrilldown, setTeamDrilldown] = useState<{ managerId: string; teammateId: string } | null>(null);
  const [handoffRoute, setHandoffRoute] = useState<HandoffRoute | null>(null);
  const handoffHeading = useRef<HTMLHeadingElement>(null);
  const [teamResultsSeen, setTeamResultsSeen] = useState(readTeamResultsSeen);
  const teamResultsSeenRef = useRef(teamResultsSeen);
  const [agentSearch, setAgentSearch] = useState("");
  const [meetingKind, setMeetingKind] = useState<Meeting["kind"]>("meeting");
  const [meetingParticipants, setMeetingParticipants] = useState<string[]>([]);
  const preparedMeetingDraftRef = useRef(false);
  const preparedMeetingSourceTaskIdRef = useRef<string | undefined>(undefined);
  const [meetingAgenda, setMeetingAgenda] = useState("");
  const [meetingSharedText, setMeetingSharedText] = useState("");
  const [meetingRepository, setMeetingRepository] = useState("");
  const [meetingMaxTurns, setMeetingMaxTurns] = useState(4);
  const [meetingId, setMeetingId] = useState("");
  const [meetingHandoffs, setMeetingHandoffs] = useState<Record<string, string>>({});
  const [meetingSummary, setMeetingSummary] = useState("");
  const [meetingOwners, setMeetingOwners] = useState<Record<string, string>>({});
  const [meetingDependencies, setMeetingDependencies] = useState<Record<string, string[]>>({});
  const meetingDraftValues = useRef({ meetingId: "", summary: "", owners: {} as Record<string, string>,
    dependencies: {} as Record<string, string[]> });
  const meetingDraftSaveTimers = useRef(new Map<string, number>());
  const meetingDraftRevisions = useRef(new Map<string, number>());
  const hydratedMeetingDraft = useRef("");
  const [meetingDraftNotice, setMeetingDraftNotice] = useState("");
  const [meetingDraftSave, setMeetingDraftSave] = useState<{
    meetingId: string; status: "saving" | "saved" | "error";
  } | null>(null);
  const [meetingBusy, setMeetingBusy] = useState(false);
  const [retryingTeamOwner, setRetryingTeamOwner] = useState<string | null>(null);
  const [meetingActionPending, setMeetingActionPending] = useState<string | null>(null);
  const [meetingPlanBusy, setMeetingPlanBusy] = useState(false);
  const [meetingPreviewBusy, setMeetingPreviewBusy] = useState(false);
  const [meetingIntegrationBusy, setMeetingIntegrationBusy] = useState(false);
  const [meetingIntegrationPublishBusy, setMeetingIntegrationPublishBusy] = useState(false);
  const [meetingPublishFailure, setMeetingPublishFailure] = useState<{
    meetingId: string; branch: string; message: string;
  } | null>(null);
  const [meetingPreviewResult, setMeetingPreview] = useState<CachedMeetingPreview<MeetingIntegrationPreview> | null>(null);
  const [timeSettingsOpen, setTimeSettingsOpen] = useState(false);
  const [timeSliderValue, setTimeSliderValue] = useState<number[]>([480]);
  const [timeLocked, setTimeLocked] = useState(false);
  const [, forceClockRender] = useState(0);
  const [selected, setSelected] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [teamUpdateOpenFor, setTeamUpdateOpenFor] = useState<string | null>(null);
  const [requestingTeamRecap, setRequestingTeamRecap] = useState(false);
  const [hover, setHover] = useState<{ sessionId: string; name: string; x: number; y: number } | null>(null);
  const [furnitureHover, setFurnitureHover] = useState<{
    deskIndex: number; placementId: string; deskId: string; workstationId: string;
    kind: "computer" | "chair"; affordance: WorkstationAffordance; x: number; y: number;
  } | null>(null);
  const [sceneDeskPopover, setSceneDeskPopover] = useState<{
    deskId: string; workstationId: string; x: number; y: number;
  } | null>(null);
  const [inspectHover, setInspectHover] = useState<{ title: string; action?: "open-team-update";
    placementId: string; x: number; y: number } | null>(null);
  const [sceneInspectPopover, setSceneInspectPopover] = useState<{
    interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>;
    placementId: string; x: number; y: number;
  } | null>(null);
  const [chatDrafts, setChatDrafts] = useState(() => new Map<string, string>());
  const updateChatDraft = (agentId: string, text: string, restoreIfEmpty = false) => {
    setChatDrafts(current => {
      if ((restoreIfEmpty && current.has(agentId)) || (current.get(agentId) ?? "") === text) return current;
      const next = new Map(current);
      if (text) next.set(agentId, text);
      else next.delete(agentId);
      return next;
    });
  };
  const [queuedPrompt, setQueuedPrompt] = useState<{ agentId: string; prompt: string } | null>(null);
  const queuedPromptRef = useRef<QueuedPrompt[]>(readQueuedPrompts());
  const legacyQueueSyncs = useRef(new Set<string>());
  const legacyQueueMigration = useRef(false);
  const createRequestRef = useRef<{ fingerprint: string; id: string } | null>(null);
  const sendRequestIds = useRef(new Map<string, string>());
  const meetingTurnRequestIds = useRef(new Map<string, string>());
  const workRetryRequestIds = useRef(new Map<string, string>());
  const stopRequestIds = useRef(new Map<string, string>());
  const [repoHint, setRepoHint] = useState("");
  const [projectHint, setProjectHint] = useState("");
  const [projectCandidates, setProjectCandidates] = useState<RemoteRepository[]>([]);
  const [projectCandidate, setProjectCandidate] = useState("");
  const [projectLookingUp, setProjectLookingUp] = useState(false);
  const [projectChooserOpen, setProjectChooserOpen] = useState(false);
  const [projectAccessChoice, setProjectAccessChoice] = useState<"read" | "write">("read");
  const [projectSaving, setProjectSaving] = useState(false);
  const [selectedRepository, setSelectedRepository] = useState("");
  const [freshSnapshot, setFreshSnapshot] = useState(false);
  const [actionError, setActionError] = useState("");
  const [searchCapability, setSearchCapability] = useState("Checking web search availability…");
  const [drawerPortalContainer, setDrawerPortalContainer] = useState<HTMLElement | null>(null);
  const attachDrawerPortal = useCallback((node: HTMLDivElement | null) => {
    setDrawerPortalContainer(current => current === node ? current : node);
  }, []);
  const [deskBusy, setDeskBusy] = useState(false);
  const [agentCreationPending, setAgentCreationPending] = useState(false);
  const [newHireOpen, setNewHireOpen] = useState(false);
  const [newHireDraft, setNewHireDraft] = useState({ name: "", workingStyle: "", instructions: "", project: "", projectAccess: "read" as "read" | "edit" });
  const chatOptionsOpen = useRef(false);
  const [editingRepoHint, setEditingRepoHint] = useState(false);
  const [confirmAgentId, setConfirmAgentId] = useState<string | null>(null);
  const [confirmIdentity, setConfirmIdentity] = useState("");
  const [retention, setRetention] = useState<"keep" | "delete-sdk">("keep");
  const [confirmError, setConfirmError] = useState("");
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [assignmentAgentId, setAssignmentAgentId] = useState<string | null>(null);
  const [assignmentOutcome, setAssignmentOutcome] = useState("");
  const [assignmentModelProfileId, setAssignmentModelProfileId] = useState("");
  const [assignmentSubmitting, setAssignmentSubmitting] = useState(false);
  const [providerConnections, setProviderConnections] = useState<ProviderConnection[]>([]);
  const [providerPolicy, setProviderPolicy] = useState<"checking" | "ready" | "unavailable">("checking");
  const [providerPolicyAttempt, setProviderPolicyAttempt] = useState(0);
  const [entryProvider, setEntryProvider] = useState<"chatgpt" | "copilot" | "claude" | "">("");
  const [entryAutoCopilot, setEntryAutoCopilot] = useState(false);
  const [entrySubmitting, setEntrySubmitting] = useState(false);
  const [entryWorking, setEntryWorking] = useState(false);
  const [entryAccountId, setEntryAccountId] = useState("");
  const [entryModels, setEntryModels] = useState<{ id: string; name: string }[]>([]);
  const [entryModel, setEntryModel] = useState("");
  const [entryIssue, setEntryIssue] = useState("");
  const entryEpoch = useRef(0);
  const entryCommit = useRef(false);
  const entrySignInEpoch = useRef<number | null>(null);
  const copilotEntryIntent = useRef<{ attemptId: string; epoch: number } | null>(null);
  const entryComplete = useRef<(id: string) => void>(() => {});
  const [providerBusy, setProviderBusy] = useState(false);
  const [chatgptSignInView, setChatgptSignInView] = useState<SignInView | null>(null);
  const [chatgptSignInReady, setChatgptSignInReady] = useState(false);
  const chatgptSignIn = useRef<ChatGPTSignInSession | null>(null);
  const chatgptStartLocked = useRef(false);
  const [outcomeTarget, setOutcomeTarget] = useState<{ source: "assignment" | "review"; sourceId: string; personaId: string } | null>(null);
  const [outcomeEvidence, setOutcomeEvidence] = useState("");
  const [outcomeSpecialty, setOutcomeSpecialty] = useState<Specialty>("Engineering");
  const [outcomeConfirmed, setOutcomeConfirmed] = useState(false);
  const [claudeTokenDraft, setClaudeTokenDraft] = useState("");
  const [claudeLabelDraft, setClaudeLabelDraft] = useState("");
  const [chatgptCatalog, setChatgptCatalog] = useState<{
    provider: "chatgpt-plan" | "github-copilot" | "claude-code"; accountId: string; attempt: number; status: "loading" | "error" | "ready";
    models: { id: string; name: string }[]; error?: string;
  } | null>(null);
  const [chatgptCatalogAttempt, setChatgptCatalogAttempt] = useState(0);
  const [modelDraft, setModelDraft] = useState(() => newProviderDraft("ollama"));
  const matchingAccounts = providerConnections.filter(item => !item.disconnected && item.provider ===
    (modelDraft.engine === "chatgpt-plan" ? "chatgpt" : modelDraft.engine === "github-copilot" ? "copilot" : "claude") &&
    (modelDraft.engine !== "claude-code" || !item.planUsage));
  const missingAccount = !!modelDraft.engine && !matchingAccounts.some(item => item.id === modelDraft.connectionId);
  const currentChatgptCatalog = chatgptCatalog?.provider === modelDraft.engine && chatgptCatalog?.accountId === modelDraft.connectionId &&
    chatgptCatalog.attempt === chatgptCatalogAttempt ? chatgptCatalog : null;
  const chatgptCatalogLoading = modelDraft.engine === "chatgpt-plan" && !missingAccount &&
    (!currentChatgptCatalog || currentChatgptCatalog.status === "loading");
  const chatgptModelAvailable = modelDraft.engine !== "chatgpt-plan" ||
    (currentChatgptCatalog?.status === "ready" &&
      currentChatgptCatalog.models.some(item => item.id === modelDraft.model));
  const copilotModelAvailable = modelDraft.engine !== "github-copilot" ||
    (currentChatgptCatalog?.status === "ready" && currentChatgptCatalog.models.some(item => item.id === modelDraft.model));
  const claudeModelAvailable = modelDraft.engine !== "claude-code" ||
    (currentChatgptCatalog?.status === "ready" && currentChatgptCatalog.models.some(item => item.id === modelDraft.model));
  const [copilotModels, setCopilotModels] = useState<{ id: string; name: string }[] | null>(null);
  const [profileEditingId, setProfileEditingId] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState({
    name: "", appearanceId: COWORKER_APPEARANCES[0].id, characterDefinitionId: DEFAULT_CHARACTER_DEFINITION_ID,
    workingStyle: "", instructions: "", specialties: "", title: "",
  });
  const [guidancePreview, setGuidancePreview] = useState<{ next: string; current: string | null } | null>(null);
  const [guidanceLoading, setGuidanceLoading] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, { text: string; provenance: string }>>({});
  const [profileBusy, setProfileBusy] = useState(false);
  const [themePreference, setThemePreference] = useState<"system" | "light" | "dark">(() => {
    const saved = localStorage.getItem(themeKey);
    return saved === "light" || saved === "dark" ? saved : "system";
  });
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const host = useRef<HTMLDivElement>(null);
  const [sceneAvailability, setSceneAvailability] = useState<"context-lost" | "unavailable" | null>(null);
  const [sceneAttempt, setSceneAttempt] = useState(0);
  const activityToggle = useRef<HTMLButtonElement>(null);
  const activityClose = useRef<HTMLButtonElement>(null);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const navigationClose = useRef<HTMLButtonElement>(null);
  const timeValueRef = useRef<HTMLSpanElement>(null);
  const timePopoverValueRef = useRef<HTMLSpanElement>(null);
  const timeSliderRef = useRef<HTMLDivElement>(null);
  const timeSliderActive = useRef(false);
  const timeSettingsOpenRef = useRef(false);
  const projectedAgentPositions = useRef(new WeakMap<HTMLDivElement, { x: number; y: number }>());
  const agentFocusTargets = useRef(new Map<number, HTMLDivElement>());
  const agentDetailBack = useRef<HTMLButtonElement>(null);
  const chatOptionsButton = useRef<HTMLButtonElement>(null);
  const restoreChatScroll = useRef<number | null>(null);
  const returnAgentFocus = useRef<"edit" | "settings" | null>(null);
  const storeEntry = useRef<HTMLButtonElement>(null);
  const storeBack = useRef<HTMLButtonElement>(null);
  const storeReturnClosing = useRef(false);
  const sceneRef = useRef<LiveWorldSceneState | null>(null);
  const worldRef = useRef<World | null>(null);
  const [homeProjection, setHomeProjection] = useState<HomeProjection | null>(null);
  const [commuteEffects, setCommuteEffects] = useState(true);
  const projectCommute = useCallback((slot: number) => worldRef.current?.projectDesk(slot) ?? null, []);
  const reportSceneFailure = useRef<((error: unknown) => void) | null>(null);
  const refreshWorld = useRef<((room: SdkRoom, updateAppearance?: boolean) => void) | null>(null);
  const preserveFocusUntil = useRef(0);
  const actorsRef = useRef<(DeskActor | null)[]>([]);
  const hoverDeskRef = useRef<number | null>(null);
  const sceneFurnitureHoverRef = useRef<{
    index: number; placementId: string; deskId: string; workstationId: string;
    kind: "computer" | "chair"; affordance: WorkstationAffordance;
  } | null>(null);
  const hoverLabelRef = useRef<HTMLDivElement>(null);
  const furnitureActionsRef = useRef<HTMLDivElement>(null);
  const furnitureHoverTimer = useRef<number | null>(null);
  const confirmCheckboxRef = useRef<HTMLInputElement>(null);
  const confirmTriggerRef = useRef<HTMLButtonElement>(null);
  const agentMenuTriggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const chatScroll = useRef<HTMLDivElement>(null);
  const followTail = useRef(true);
  const seenReviews = useRef(new Set<string>());
  const focusedKey = useRef("");
  const selectedRef = useRef("");
  const returnFocus = useRef(false);
  const timeLockedRef = useRef(false);
  useEffect(() => { timeLockedRef.current = timeLocked; }, [timeLocked]);
  useEffect(() => { timeSettingsOpenRef.current = timeSettingsOpen; }, [timeSettingsOpen]);
  useLayoutEffect(() => {
    if (!canvasLayoutOpen) {
      canvasGroupRef.current?.setLayout({ codeCanvas: 0, conversation: 100 });
      return;
    }
    const group = document.getElementById("agent-panel-split");
    if (!group) return;
    let frame = 0;
    const applyPreferredWidth = () => {
      const width = group.getBoundingClientRect().width;
      if (width <= 0) return;
      // The drawer is capped at the canvas width on wide displays, so using
      // window.innerWidth here made the conversation much narrower than the
      // saved pixel preference. Measure the actual resizable group instead.
      const chatPercent = Math.max(18, Math.min(65, preferredChatWidth / width * 100));
      canvasGroupRef.current?.setLayout({ codeCanvas: 100 - chatPercent, conversation: chatPercent });
    };
    const scheduleWidth = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(applyPreferredWidth);
    };
    applyPreferredWidth();
    // Keep the saved conversation width stable while the drawer animates and
    // when the viewport changes. The observer watches the split container, so
    // dragging the divider itself does not fight the user's pointer.
    const observer = new ResizeObserver(scheduleWidth);
    observer.observe(group);
    window.addEventListener("resize", scheduleWidth);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", scheduleWidth);
    };
  }, [canvasLayoutOpen, preferredChatWidth]);
  const roomRef = useRef<SdkRoom | null>(null);
  const room = useMemo(() => projectOfficeRoom(sdkRoom), [sdkRoom]);
  const darkTheme = themePreference === "system" ? systemDark : themePreference === "dark";
  useLayoutEffect(() => {
    document.documentElement.dataset.officeTheme = darkTheme ? "dark" : "light";
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!favicon) throw new Error("HappyMachines favicon link is missing.");
    favicon.href = darkTheme ? "/brand/happymachines-face-dark.svg" : "/brand/happymachines-face-light.svg";
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColor) themeColor.content = darkTheme ? "#171717" : "#ffffff";
  }, [darkTheme]);
  useEffect(() => {
    const preference = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  const toggleTheme = () => {
    const next = darkTheme ? "light" : "dark";
    try {
      localStorage.setItem(themeKey, next);
      setThemePreference(next);
      setActionError("");
    } catch (error) {
      setActionError(`Theme preference could not be saved: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const updateRoom = (next: SdkRoom) => {
    const current = roomRef.current;
    if (current && next.revision < current.revision) return;
    setConnection(next.connected ? connectedStatus : next.error || "SDK connection unavailable");
    if (current && next.revision === current.revision) return;
    const previousSelected = selectedRef.current;
    const previouslySelectedAgent = roomRef.current?.agents.find(agent => agent.sessionId === previousSelected);
    const updatedSelectedAgent = previouslySelectedAgent && next.agents.find(agent => agent.id === previouslySelectedAgent.id);
    roomRef.current = next;
    // A provider may assign its real session ID after the optimistic agent row
    // has already been focused. Keep the same person selected across that swap.
    if (updatedSelectedAgent && updatedSelectedAgent.sessionId !== previousSelected) {
      selectedRef.current = updatedSelectedAgent.sessionId;
      setSelected(updatedSelectedAgent.sessionId);
      const index = actorsRef.current.findIndex(actor => actor?.key === previousSelected);
      focusedKey.current = `${updatedSelectedAgent.sessionId}:${updatedSelectedAgent.archived ? "archived" : index}`;
    }
    setSdkRoom(next);
    refreshWorld.current?.(next);
    for (const agent of next.agents) {
      const requestId = agent.review?.id ?? agent.accessRequest?.id;
      if (!agent.archived && requestId && !seenReviews.current.has(requestId)) {
        seenReviews.current.add(requestId);
        selectActor(agent.sessionId);
      }
    }
  };
  const receiveRoom = useEffectEvent(updateRoom);
  const act = async (path: string, body: Record<string, unknown>): Promise<boolean> => {
    try {
      setActionError("");
      updateRoom(await post(path, body));
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      return false;
    }
  };
  const refreshProviderConnections = async () => {
    const response = await apiFetch("/api/connections", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load provider connections.");
    setProviderConnections(await response.json() as ProviderConnection[]);
  };
  const submitEntry = async (accountId: string, model: string, epoch: number, provider: "chatgpt" | "copilot" | "claude" = "chatgpt") => {
    if (entryEpoch.current !== epoch || entryCommit.current) return;
    entryCommit.current = true;
    setEntrySubmitting(true);
    try {
      const entered = await act("provider-entry", { provider, accountId, model });
      if (!entered && entryEpoch.current === epoch) setEntryIssue("Could not enter the office. Retry or choose another account.");
    } finally {
      entryCommit.current = false;
      setEntrySubmitting(false);
    }
  };
  const prepareEntry = async (accountId: string, epoch = ++entryEpoch.current, provider: "chatgpt" | "copilot" | "claude" = "chatgpt") => {
    if (entryCommit.current || providerPolicy !== "ready") return;
    setEntryAccountId(accountId);
    setEntryModels([]);
    setEntryModel("");
    setEntryIssue("");
    setEntryWorking(true);
    const active = () => epoch === entryEpoch.current && roomRef.current?.providerEntry === "required";
    try {
      const accountsResponse = await apiFetch("/api/connections", { cache: "no-store" });
      if (!accountsResponse.ok) throw new Error("Could not load connected accounts. Retry.");
      const accounts = await accountsResponse.json() as ProviderConnection[];
      if (!active()) return;
      setProviderConnections(accounts);
      const account = accounts.find(item => item.provider === provider && item.id === accountId);
      if (!account || account.disconnected || (provider === "chatgpt" && !account.planUsage) || (provider === "claude" && account.planUsage)) {
        throw new Error(provider === "chatgpt" ? "This account is not eligible for plan usage. Reconnect it and allow plan usage." :
          "This account is disconnected. Reconnect it and try again.");
      }
      const response = await apiFetch(`/api/connections/${provider}/models?id=${encodeURIComponent(accountId)}`, { cache: "no-store" });
      const result = await response.json() as { id: string; name: string }[] | { error?: string };
      if (!response.ok || !Array.isArray(result)) throw new Error(!Array.isArray(result) && result.error || "Could not load models. Retry.");
      if (!active()) return;
      const models = provider === "chatgpt" ? result.filter(item => !retiredChatGPTPlanModels.has(item.id)) : result;
      if (!models.length) throw new Error("No models are available for this account. Retry or reconnect.");
      if (models.length === 1) {
        await submitEntry(accountId, models[0].id, epoch, provider);
      } else {
        setEntryModels(models);
      }
    } catch (error) {
      if (active()) setEntryIssue(error instanceof Error ? error.message : String(error));
    } finally {
      if (active()) setEntryWorking(false);
    }
  };
  entryComplete.current = id => {
    const epoch = entrySignInEpoch.current;
    entrySignInEpoch.current = null;
    if (epoch !== null && epoch === entryEpoch.current) void prepareEntry(id, epoch);
  };
  useEffect(() => () => { entryEpoch.current++; entrySignInEpoch.current = null; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setProviderPolicy("checking");
    void apiFetch("/api/connections/storage-policy", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Provider sign-in is unavailable. Update the server and try again.");
        const result: unknown = await response.json();
        if (!result || typeof result !== "object" || !("policy" in result) || result.policy !== "automatic-local-v1") {
          throw new Error("Provider sign-in is unavailable. Update the server and try again.");
        }
        if (!controller.signal.aborted) setProviderPolicy("ready");
      }).catch(() => {
        if (!controller.signal.aborted) setProviderPolicy("unavailable");
      });
    return () => controller.abort();
  }, [providerPolicyAttempt]);
  const onCopilotConnected = async (id?: string, freshAttemptId?: string) => {
    const intent = copilotEntryIntent.current;
    await refreshProviderConnections();
    if (id && freshAttemptId && intent?.attemptId === freshAttemptId && intent.epoch === entryEpoch.current &&
      copilotEntryIntent.current === intent) {
      copilotEntryIntent.current = null;
      await prepareEntry(id, intent.epoch, "copilot");
    }
  };
  const onCopilotSettingsConnected = async (id?: string) => {
    await refreshProviderConnections();
    if (id) setModelDraft(draft => draft.engine === "github-copilot" ? { ...draft, connectionId: id, model: "" } : draft);
  };
  useEffect(() => {
    const browserKey = "happymachines.chatgpt.browser";
    const attemptKey = "happymachines.chatgpt.attempt";
    let session: ChatGPTSignInSession;
    try {
      const browserId = sessionStorage.getItem(browserKey) ?? crypto.randomUUID();
      sessionStorage.setItem(browserKey, browserId);
      const savedAttempt = sessionStorage.getItem(attemptKey);
      if (savedAttempt && !/^[a-f0-9-]{36}$/.test(savedAttempt)) throw new Error("The saved sign-in reference is invalid.");
      session = new ChatGPTSignInSession(browserId, apiFetch, view => {
        chatgptStartLocked.current = view.busy;
        setChatgptSignInView(view);
        setProviderBusy(view.busy);
      }, refreshProviderConnections, Date.now, 120_000, {
        save: id => sessionStorage.setItem(attemptKey, id),
        clear: () => sessionStorage.removeItem(attemptKey)
      }, id => entryComplete.current(id));
      chatgptSignIn.current = session;
      setChatgptSignInReady(true);
      if (savedAttempt) void session.recover(savedAttempt);
    } catch (error) {
      setActionError(`ChatGPT sign-in is unavailable: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    const onPageHide = () => { void session.cancel(true); };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      chatgptSignIn.current = null;
      chatgptStartLocked.current = false;
      session.dispose();
    };
  }, []);
  useEffect(() => {
    if (!selected && leftMenuOpen) void refreshProviderConnections().catch(error =>
      setActionError(error instanceof Error ? error.message : String(error)));
  }, [selected, leftMenuOpen]);
  useEffect(() => {
    if (sdkRoom?.providerEntry === "required") void refreshProviderConnections().catch(error =>
      setActionError(error instanceof Error ? error.message : String(error)));
  }, [sdkRoom?.providerEntry]);
  useEffect(() => {
    if (!modelDraft.engine || !modelDraft.connectionId || missingAccount) {
      return;
    }
    let live = true;
    const provider = modelDraft.engine;
    const accountId = modelDraft.connectionId;
    const attempt = chatgptCatalogAttempt;
    setChatgptCatalog({ provider, accountId, attempt, status: "loading", models: [] });
    void apiFetch(`/api/connections/${provider === "chatgpt-plan" ? "chatgpt" : provider === "github-copilot" ? "copilot" : "claude"}/models?id=${encodeURIComponent(accountId)}`, { cache: "no-store" })
      .then(async response => {
        const result = await response.json() as { id: string; name: string }[] | { error?: string };
        if (!response.ok || !Array.isArray(result)) {
          throw new Error("Could not load models for this account. Check its connection above, then retry.");
        }
        if (live) {
          const models = provider === "chatgpt-plan" ? result.filter(item => !retiredChatGPTPlanModels.has(item.id)) : result;
          setChatgptCatalog({ provider, accountId, attempt, status: "ready", models });
          setModelDraft(draft => draft.engine === provider && draft.connectionId === accountId &&
            !models.some(item => item.id === draft.model) ? { ...draft, model: "" } : draft);
        }
      }).catch(error => {
        if (live) setChatgptCatalog({ provider, accountId, attempt, status: "error", models: [],
          error: error instanceof Error ? error.message : String(error) });
      });
    return () => { live = false; };
  }, [modelDraft.engine, modelDraft.connectionId, missingAccount, chatgptCatalogAttempt]);
  const connectChatGPT = async (connectionId?: string) => {
    if (chatgptStartLocked.current) return;
    if (providerPolicy !== "ready") {
      if (roomRef.current?.providerEntry !== "required") setActionError("Provider sign-in is unavailable. Update the server and try again.");
      return;
    }
    const session = chatgptSignIn.current;
    if (!session) { setActionError(current => current || "ChatGPT sign-in is unavailable. Reload the app and try again."); return; }
    setActionError("");
    chatgptStartLocked.current = true;
    let popup: Window | null;
    try { popup = window.open("about:blank", "happymachines-chatgpt-auth", "popup,width=520,height=720"); }
    catch (error) {
      chatgptStartLocked.current = false;
      setActionError(`Could not open ChatGPT sign-in: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (!popup) { chatgptStartLocked.current = false; setActionError("Allow pop-ups to connect a ChatGPT account."); return; }
    if (roomRef.current?.providerEntry === "required") {
      entrySignInEpoch.current = ++entryEpoch.current;
      setEntryAccountId(""); setEntryModels([]); setEntryIssue("");
    }
    try {
      const pending = session.start(popup, connectionId);
      await pending;
    } catch (error) {
      popup.close();
      chatgptStartLocked.current = false;
      setActionError(error instanceof Error ? error.message : String(error));
    }
  };
  const disconnectChatGPT = async (id: string) => {
    setProviderBusy(true);
    try {
      const response = await apiFetch("/api/connections/disconnect", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const result = await response.json() as { connections?: ProviderConnection[]; remoteRevoked?: boolean | null; error?: string };
      if (!response.ok || !Array.isArray(result.connections)) throw new Error(result.error ?? "Could not disconnect the account.");
      setProviderConnections(result.connections);
      setChatgptCatalog(null);
      setModelDraft(draft => draft.connectionId === id ? { ...draft, model: "" } : draft);
      const previous = providerConnections.find(item => item.id === id);
      const provider = previous?.provider;
      if (previous?.provider === "claude") setActionError(claudeDisconnectMessage(previous.planUsage));
      else if (result.remoteRevoked === false) setActionError("Disconnected locally. OpenAI could not confirm remote token revocation; you can also remove HappyMachines in ChatGPT Settings.");
      if (provider === "copilot" && result.remoteRevoked === false) {
        setActionError("Disconnected locally. GitHub could not confirm token revocation; remove HappyMachines from your GitHub application authorizations if you want to revoke it remotely.");
      }
    } catch (error) { setActionError(error instanceof Error ? error.message : String(error)); }
    finally { setProviderBusy(false); }
  };
  const connectClaude = async () => {
    setActionError("");
    if (providerPolicy !== "ready") { setActionError("Provider sign-in is unavailable. Update the server and try again."); return; }
    setProviderBusy(true);
    const key = claudeTokenDraft;
    const epoch = ++entryEpoch.current;
    if (roomRef.current?.providerEntry === "required") {
      setEntryAccountId(""); setEntryModels([]); setEntryModel(""); setEntryIssue("");
    }
    setClaudeTokenDraft("");
    try {
      const response = await apiFetch("/api/connections/claude/api-key", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key,
          ...(claudeLabelDraft.trim() ? { label: claudeLabelDraft.trim() } : {}) }) });
      const result = await response.json() as ProviderConnection | { error?: string };
      if (!response.ok || !("provider" in result)) throw new Error((result as { error?: string }).error ?? "Could not connect Claude Code.");
      setClaudeTokenDraft(""); setClaudeLabelDraft("");
      await refreshProviderConnections();
      if (roomRef.current?.providerEntry === "required" && entryEpoch.current === epoch) {
        await prepareEntry(result.id, epoch, "claude");
      }
    } catch (error) {
      if (entryEpoch.current === epoch) setActionError(error instanceof Error ? error.message : String(error));
    }
    finally { setProviderBusy(false); }
  };
  const createAgent = async (deskIndex: number, profile?: { name: string; workingStyle: string; instructions: string;
    project?: { fullName: string; access: "read" | "edit" } }): Promise<boolean> => {
    const fingerprint = JSON.stringify([deskIndex, profile ?? null]);
    if (createRequestRef.current?.fingerprint !== fingerprint) {
      createRequestRef.current = { fingerprint, id: crypto.randomUUID() };
    }
    const requestId = createRequestRef.current.id;
    const previousIds = new Set(roomRef.current?.agents.map(agent => agent.id) ?? []);
    setAgentCreationPending(true);
    setActionError("");
    setSettingsOpen(false);
    setProfileEditingId(null);
    setSelected("");
    selectedRef.current = "";
    unfocusActor();
    closeCanvasImmediately();
    setTab("agents");
    setPanelOpen(true);
    try {
      const next = await post("create", { deskIndex, requestId, ...(profile ? { profile } : {}) });
      updateRoom(next);
      const created = next.agents.find(agent => agent.creationRequestId === requestId) ??
        next.agents.find(agent => !previousIds.has(agent.id));
      if (!created) throw new Error("Agent created, but the new agent was not found in the office response.");
      if (createRequestRef.current?.id === requestId) createRequestRef.current = null;
      setNewHireOpen(false);
      selectActor(created.sessionId);
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      return false;
    } finally { setAgentCreationPending(false); }
  };
  const openDeskChoice = (agentId: string) => {
    const agent = roomRef.current?.agents.find(item => item.id === agentId);
    const deskIndex = firstEmptyDesk ?? agent?.deskIndex ?? agent?.lastDeskIndex ?? availableDeskSlots[0];
    if (deskIndex === undefined) return;
    const placement = activeEnvironment.desks.find(desk => desk.slot === deskIndex);
    if (!placement) return;
    const point = worldRef.current?.projectDesk(deskIndex);
    const hostRect = host.current?.getBoundingClientRect();
    if (point && hostRect) setSceneDeskPopover({ deskId: placement.id, workstationId: placement.workstationId,
      x: hostRect.left + point.x, y: hostRect.top + point.y });
  };
  const openSceneDeskPopover = (deskIndex: number) => {
    const placement = activeEnvironment.desks.find(desk => desk.slot === deskIndex);
    if (!placement) return;
    const point = worldRef.current?.projectDesk(deskIndex);
    const hostRect = host.current?.getBoundingClientRect();
    if (point && hostRect) setSceneDeskPopover({ deskId: placement.id, workstationId: placement.workstationId,
      x: hostRect.left + point.x, y: hostRect.top + point.y });
  };
  const meetingAction = async (path: string, body: Record<string, unknown>): Promise<SdkRoom | null> => {
    setMeetingBusy(true);
    setMeetingActionPending(path);
    try {
      setActionError("");
      const next = await post(path, body);
      updateRoom(next);
      return next;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      setMeetingBusy(false);
      setMeetingActionPending(null);
    }
  };
  const previewMeetingBranches = async () => {
    if (!currentMeeting || meetingPreviewBusy) return;
    const checkedMeeting = currentMeeting;
    const checkedTasks = sdkRoom?.tasks ?? [];
    const checkedTaskRevision = meetingPreviewTaskRevision(checkedMeeting, checkedTasks);
    setMeetingPreviewBusy(true);
    setMeetingPreview(null);
    setActionError("");
    try {
      const response = await apiFetch("/api/meeting-integration-preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: checkedMeeting.id }),
      });
      const data = await response.json() as MeetingIntegrationPreview & { error?: string };
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
      setMeetingPreview({ meetingId: checkedMeeting.id, meetingUpdatedAt: checkedMeeting.updatedAt,
        taskRevision: checkedTaskRevision, preview: data });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setMeetingPreviewBusy(false);
    }
  };
  const createMeetingReviewBranch = async () => {
    if (!currentMeeting || meetingIntegrationBusy) return;
    setMeetingIntegrationBusy(true);
    setActionError("");
    try {
      const response = await apiFetch("/api/meeting-integration-create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: currentMeeting.id }),
      });
      const data = await response.json() as { integrationWorktree?: MeetingIntegrationWorktree; room?: SdkRoom; error?: string };
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
      if (data.room) updateRoom(data.room);
      if (!data.integrationWorktree) throw new Error("The review branch was created but its details were not returned.");
      setMeetingPreview(current => current?.meetingId === currentMeeting.id ? null : current);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setMeetingIntegrationBusy(false);
    }
  };
  const publishMeetingPullRequest = async () => {
    const integration = currentMeeting?.integrationWorktree;
    if (!currentMeeting || !integration || meetingIntegrationPublishBusy) return;
    setMeetingIntegrationPublishBusy(true);
    setMeetingPublishFailure(null);
    try {
      const response = await apiFetch("/api/meeting-integration-publish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: currentMeeting.id }),
      });
      const data = await response.json() as { integrationWorktree?: MeetingIntegrationWorktree; room?: SdkRoom; error?: string };
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
      if (data.room) updateRoom(data.room);
      if (!data.integrationWorktree?.pullRequestUrl) throw new Error("The team branch was published, but GitHub did not return a pull request link.");
    } catch (error) {
      setMeetingPublishFailure({ meetingId: currentMeeting.id, branch: integration.branch,
        message: error instanceof Error ? error.message : String(error) });
    } finally {
      setMeetingIntegrationPublishBusy(false);
    }
  };
  const lookupProject = async () => {
    setProjectLookingUp(true);
    setProjectCandidates([]);
    setProjectCandidate("");
    setActionError("");
    try {
      const response = await apiFetch("/api/project-lookup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hint: projectHint.trim() }),
      });
      const result: RemoteRepository[] | { error?: string } = await response.json();
      if (!response.ok) throw new Error(!Array.isArray(result) && result.error || `Lookup failed (${response.status})`);
      if (!Array.isArray(result)) throw new Error("Invalid GitHub repository lookup response.");
      setProjectCandidates(result);
      setProjectCandidate(result.length === 1 ? result[0].fullName : "");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setProjectLookingUp(false);
    }
  };

  const closeCanvasImmediately = () => {
    setCombinedReviewMeetingId(null);
    setTaskReviewId(null);
    setCanvasOpen(false);
    setCanvasLayoutOpen(false);
  };
  const toggleCanvas = () => {
    const nextOpen = !canvasOpen;
    if (!nextOpen) {
      if (combinedReviewMeetingId && focusedHandoff) {
        openTeamHandoff(focusedHandoff, handoffRoute?.managerId);
        return;
      }
      if (combinedReviewMeetingId && returnManager) {
        selectActor(returnManager.sessionId, { openTeamUpdate: true });
        return;
      }
      setTaskReviewId(null);
      setCombinedReviewMeetingId(null);
    }
    setCanvasOpen(nextOpen);
    setCanvasLayoutOpen(nextOpen);
  };
  const rememberChatWidth = () => {
    requestAnimationFrame(() => {
      const width = document.getElementById("conversation")?.getBoundingClientRect().width;
      if (!width || !Number.isFinite(width)) return;
      const nextWidth = Math.round(Math.max(320, Math.min(640, width)));
      setPreferredChatWidth(nextWidth);
      try { window.localStorage.setItem("hm:code-chat-width-v3", String(nextWidth)); } catch { /* Storage is optional. */ }
    });
  };
  const clearSelection = () => {
    selectedRef.current = "";
    focusedKey.current = ":-1";
    setSelected("");
    setTeamDrilldown(null);
    setHandoffRoute(null);
    setTeamUpdateOpenFor(null);
    closeCanvasImmediately();
    setSettingsOpen(false);
    setProfileEditingId(null);
    restoreChatScroll.current = null;
    returnAgentFocus.current = null;
    chatOptionsOpen.current = false;
    setHover(null);
    hoverDeskRef.current = null;
  };
  const unfocusActor = () => {
    try { worldRef.current?.focusAgent(null); }
    catch (error) { reportSceneFailure.current?.(error); }
    clearSelection();
  };
  const backToActivity = () => {
    closeCanvasImmediately();
    unfocusActor();
    setNewHireOpen(false);
    setTab("agents");
  };
  const backToConversation = () => {
    returnAgentFocus.current = settingsOpen ? "settings" : "edit";
    setSettingsOpen(false);
    setProfileEditingId(null);
    chatOptionsOpen.current = false;
  };
  const openSettings = () => {
    closeCanvasImmediately();
    setTeamUpdateOpenFor(null);
    restoreChatScroll.current = chatScroll.current?.scrollTop ?? 0;
    followTail.current = false;
    chatOptionsOpen.current = false;
    setSettingsOpen(true);
  };
  useLayoutEffect(() => {
    if (!panelOpen || !selected) return;
    if (settingsOpen || profileEditingId) agentDetailBack.current?.focus();
    else if (returnAgentFocus.current) {
      chatOptionsButton.current?.focus();
      returnAgentFocus.current = null;
    }
  }, [panelOpen, selected, settingsOpen, profileEditingId]);
  const backToOverview = () => {
    storeReturnClosing.current = true;
    setTeamUpdateOpenFor(null);
    setPanelOpen(false);
    setTab("agents");
    setLeftMenuOpen(true);
  };
  const closeActivity = () => {
    unfocusActor();
    setNewHireOpen(false);
    if (tab === "store") setTab("agents");
    returnFocus.current = true;
    setPanelOpen(false);
    closeCanvasImmediately();
    chatOptionsOpen.current = false;
  };
  const closeConfirmation = () => {
    setConfirmAgentId(null);
    setConfirmIdentity("");
    setRetention("keep");
    setConfirmError("");
    window.setTimeout(() => confirmTriggerRef.current?.focus(), 0);
  };

  const selectActor = (key: string, { openTeamUpdate = false, returnToHandoff }: {
    openTeamUpdate?: boolean; returnToHandoff?: HandoffRoute;
  } = {}) => {
    const agent = roomRef.current?.agents.find(item => item.sessionId === key);
    const index = agent?.deskIndex ?? -1;
    if (!agent) return;
    selectedRef.current = key;
    setHover(null);
    hoverDeskRef.current = null;
    try {
      const world = worldRef.current;
      world?.focusAgent(agent.archived ? null : index);
      if (world && !agent.archived && index >= 0) {
        const point = world.projectAgent(index);
        const actor = actorsRef.current[index];
        if (point && actor) setHover({ sessionId: actor.key, name: actor.name, ...point });
        hoverDeskRef.current = index;
      }
    } catch (error) { reportSceneFailure.current?.(error); }
    focusedKey.current = `${key}:${agent.archived ? "archived" : index}`;
    setSelected(key);
    setTeamDrilldown(null);
    setHandoffRoute(returnToHandoff ?? null);
    setTeamUpdateOpenFor(openTeamUpdate ? agent.id : null);
    closeCanvasImmediately();
    setSettingsOpen(false);
    setPanelOpen(true);
    setTab("agents");
    chatOptionsOpen.current = false;
  };
  const openCombinedChanges = (meeting: Meeting, origin: HandoffRoute | { managerId: string }) => {
    if (!meeting.integrationWorktree) return;
    const agents = roomRef.current?.agents ?? [];
    const hostAgent = agents.find(agent => agent.id === meeting.sourceAgentId && isActive(agent)) ??
      agents.find(agent => isActive(agent) && meeting.owners.some(owner => owner.agentId === agent.id));
    if (!hostAgent) {
      setActionError("Open the combined changes from an active teammate's computer.");
      return;
    }
    selectActor(hostAgent.sessionId, { returnToHandoff: "meetingId" in origin ? origin : undefined });
    if (!("meetingId" in origin)) setTeamDrilldown({ managerId: origin.managerId, teammateId: hostAgent.id });
    setCombinedReviewMeetingId(meeting.id);
    setCombinedDiff({ snapshot: null, loading: true, error: null, updatedAt: null });
    setSelectedDiffPath("");
    setComputerApp("code");
    setCanvasOpen(true);
    setCanvasLayoutOpen(true);
  };
  const reviewWorkItem = (item: { sessionId?: string; taskId?: string; branch?: string; repository?: string },
    returnToHandoff?: HandoffRoute) => {
    if (!item.sessionId) return;
    const agent = roomRef.current?.agents.find(candidate => candidate.sessionId === item.sessionId);
    if (agent && item.branch) {
      try { window.localStorage.setItem(diffBranchPreferenceKey(agent.id, item.repository ?? agent.repository?.remote?.fullName), item.branch); }
      catch { /* Keep branch selection session-only when storage is unavailable. */ }
    }
    if (agent && item.taskId) {
      try { window.localStorage.setItem(diffTaskPreferenceKey(agent.id), item.taskId); }
      catch { /* Keep task selection session-only when storage is unavailable. */ }
    }
    selectActor(item.sessionId, { returnToHandoff });
    if (item.taskId) setSelectedDiffTaskId(item.taskId);
    if (item.branch) {
      selectedDiffBranchRef.current = item.branch;
      setSelectedDiffBranch(item.branch);
    }
    setCanvasOpen(true);
    setCanvasLayoutOpen(true);
  };
  const openRecoveredTask = (taskId?: string) => {
    if (!taskId) return;
    const task = roomRef.current?.tasks?.find(item => item.id === taskId);
    if (!task) return;
    if (task.branch && task.repository) {
      setSelectedDiffTaskId(task.id);
      try { window.localStorage.setItem(diffTaskPreferenceKey(task.agentId), task.id); }
      catch { /* Keep the selected recovery attempt for this session. */ }
      selectedDiffBranchRef.current = task.branch;
      setSelectedDiffBranch(task.branch);
      try { window.localStorage.setItem(diffBranchPreferenceKey(task.agentId, task.repository), task.branch); }
      catch { /* Keep the selected branch for this session. */ }
      setCanvasOpen(true);
      setCanvasLayoutOpen(true);
      return;
    }
    const taskRecord = document.getElementById(`task-progress-${task.id}`) ??
      document.getElementById(`task-message-${task.id}`);
    taskRecord?.focus();
    taskRecord?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const focusTaskInConversation = (taskId: string) => {
    const focus = () => {
      const taskRecord = document.getElementById(`task-progress-${taskId}`) ??
        document.getElementById(`task-message-${taskId}`);
      if (!taskRecord) return false;
      taskRecord.focus();
      taskRecord.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    };
    window.requestAnimationFrame(() => {
      if (!focus()) window.setTimeout(focus, 80);
    });
  };

  useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      if (panelOpen) {
        if (tab === "store" && !selected) storeBack.current?.focus();
        else if (!taskReviewId && (selected || !document.activeElement?.closest("#system-panel"))) activityClose.current?.focus();
      } else if (returnFocus.current) {
        returnFocus.current = false;
        activityToggle.current?.focus();
      }
    }, 50);
    return () => window.clearTimeout(focusTimer);
  }, [panelOpen, selected, tab]);

  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (sceneInspectPopover) {
          setSceneInspectPopover(null);
        } else if (sceneDeskPopover) {
          setSceneDeskPopover(null);
        } else if (confirmAgentId) {
          if (!confirmSubmitting) closeConfirmation();
        } else if (assignmentAgentId && !assignmentSubmitting) {
          setAssignmentAgentId(null);
        } else if (chatOptionsOpen.current) {
          chatOptionsOpen.current = false;
          chatOptionsButton.current?.focus();
        }
        else if (selectedRef.current && (settingsOpen || profileEditingId)) backToConversation();
        else if (selectedRef.current) backToActivity();
        else if (tab === "store") backToOverview();
        else closeActivity();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelOpen, tab, selected, settingsOpen, profileEditingId, confirmAgentId, confirmSubmitting, assignmentAgentId, assignmentSubmitting, sceneDeskPopover, sceneInspectPopover, deskBusy]);

  useEffect(() => {
    if (!leftMenuOpen) return;
    if (!document.activeElement?.closest("#workspace-navigation")) navigationClose.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setLeftMenuOpen(false);
      navigationToggle.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [leftMenuOpen]);

  useLayoutEffect(() => {
    if (selected) return;
    if (panelOpen && tab === "store") storeBack.current?.focus();
  }, [panelOpen, selected, tab, leftMenuOpen]);

  useEffect(() => {
    if (confirmAgentId) confirmCheckboxRef.current?.focus();
  }, [confirmAgentId]);

  useLayoutEffect(() => {
    if (!panelOpen || !selected || settingsOpen || setupOpen || !chatScroll.current?.querySelector(".conversation-view")) return;
    followTail.current = true;
    const scroll = chatScroll.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [selected, panelOpen]);

  useEffect(() => {
    if (!panelOpen || selected || tab === "store") return;
    const frame = window.requestAnimationFrame(() => chatScroll.current?.scrollTo({ top: 0, behavior: "instant" }));
    return () => window.cancelAnimationFrame(frame);
  }, [panelOpen, selected, tab]);

  // Start in the familiar office immediately, then restore the saved or
  // manifest-selected room in the background. Other room packs are fetched
  // only when someone opens the room picker or workbench.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { loadCustomEnvironmentDrafts, loadDefaultWorldEnvironment, loadWorldEnvironment } =
          await import("../../agent-inc/game/environment-catalog");
        let custom: WorldEnvironmentDefinition[] = [];
        let savedId = "";
        try {
          custom = loadCustomEnvironmentDrafts(window.localStorage);
          savedId = window.localStorage.getItem(worldEnvironmentKey) ?? "";
        } catch { /* Browser storage can be disabled. */ }
        if (active) setCustomWorldEnvironments(custom);
        const savedCustom = custom.find(environment => environment.id === savedId);
        const savedBuiltIn = savedId ? await loadWorldEnvironment(savedId) : undefined;
        const fallback = savedCustom || savedBuiltIn || await loadDefaultWorldEnvironment();
        if (active) setActiveEnvironment(fallback);
      } catch (error) {
        if (!active) return;
        console.warn("Could not restore the saved office room; keeping the built-in office active.", error);
        setActiveEnvironment(LIVE_ENVIRONMENT);
        setWorldCatalogError(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!leftMenuOpen) return;
    let active = true;
    void import("../../agent-inc/game/environment-catalog").then(({ loadWorldEnvironmentCatalog }) =>
      loadWorldEnvironmentCatalog()).then(catalog => {
      if (!active) return;
      setBuiltInWorldEnvironments(catalog.environments);
      setWorldCatalogIssues(catalog.issues);
      setWorldCatalogError(false);
    }).catch(error => {
      if (!active) return;
      console.warn("Could not load room catalog", error);
      setWorldCatalogError(true);
    });
    return () => { active = false; };
  }, [leftMenuOpen, worldCatalogRetry]);

  useLayoutEffect(() => {
    const scroll = chatScroll.current;
    if (scroll?.querySelector(".conversation-view") && selected && followTail.current) scroll.scrollTop = scroll.scrollHeight;
  }, [sdkRoom?.revision, selected]);

  useEffect(() => {
    if (!sdkRoom) return;
    const assignedSlots = sdkRoom.agents.filter(isActive).map(agent => agent.deskIndex);
    if (assignedSlots.some(slot => !activeEnvironment.desks.some(desk => desk.slot === slot))) {
      setActiveEnvironment(LIVE_ENVIRONMENT);
      // Do not restore an incompatible custom room on every reload. The
      // built-in office supports the full desk range and is the stable fallback.
      try { window.localStorage.setItem(worldEnvironmentKey, LIVE_ENVIRONMENT.id); }
      catch { /* The in-memory fallback still protects this session. */ }
    }
  }, [sdkRoom, activeEnvironment]);

  useEffect(() => {
    let active = true;
    let latestActivation = 0;
    const refreshCustomRooms = async (event: Event) => {
      const storageEvent = event.type === "storage" ? event as StorageEvent : null;
      if (storageEvent && storageEvent.key !== null && storageEvent.key !== ACTIVE_ENVIRONMENT_KEY && storageEvent.key !== ACTIVATE_ENVIRONMENT_KEY && storageEvent.key !== "happymachines.custom-environments.v1" &&
          !storageEvent.key.startsWith("happymachines.environment-draft.v1.")) return;
      const activationRequested = event.type === ENVIRONMENT_ACTIVATION_EVENT || storageEvent?.key === ACTIVATE_ENVIRONMENT_KEY;
      const activation = activationRequested ? ++latestActivation : undefined;
      const activationDetail = event.type === ENVIRONMENT_ACTIVATION_EVENT
        ? (event as CustomEvent<unknown>).detail : null;
      const activationRecord = activationDetail && typeof activationDetail === "object"
        ? activationDetail as { id?: unknown; environment?: unknown } : null;
      let requestedId = typeof activationDetail === "string" ? activationDetail
        : typeof activationRecord?.id === "string" ? activationRecord.id : "";
      try {
        const { loadCustomEnvironmentDrafts, loadWorldEnvironment } =
          await import("../../agent-inc/game/environment-catalog");
        if (!active) return;
        let custom: WorldEnvironmentDefinition[];
        try { custom = loadCustomEnvironmentDrafts(window.localStorage); } catch { custom = []; }
        setCustomWorldEnvironments(custom);
        if (activationRequested) {
          try { requestedId ||= window.localStorage.getItem(ACTIVE_ENVIRONMENT_KEY) ?? ""; } catch { /* Keep the current room. */ }
          let requested = custom.find(environment => environment.id === requestedId) || await loadWorldEnvironment(requestedId);
          // Same-tab activation can still work when browser storage is
          // unavailable: the authoring view supplies its already validated
          // draft directly. Cross-tab activation continues to resolve by ID.
          if (!requested && activationRecord?.id === requestedId && activationRecord.environment) {
            try {
              const candidate = loadEnvironmentDefinition(activationRecord.environment);
              validateEnvironmentDefinition(candidate);
              const { ENVIRONMENT_ASSET_REGISTRY } = await import("../../agent-inc/game/asset-registry");
              validateEnvironmentAssetReferences(candidate, ENVIRONMENT_ASSET_REGISTRY);
              if (candidate.id === requestedId && environmentNavigationIssues(candidate).length === 0) requested = candidate;
            } catch {
              // Invalid direct payloads follow the normal unavailable-room path.
            }
          }
          if (!active || activation !== latestActivation) return;
          const assignedSlots = roomRef.current?.agents.filter(isActive).map(agent => agent.deskIndex) ?? [];
          const applied = !!requested && assignedSlots.every(slot => requested.desks.some(desk => desk.slot === slot));
          const result = {
            id: requestedId,
            applied,
            message: !requested ? "That saved room is unavailable or invalid." : applied
              ? `${requested.name} is now active in the office.`
              : "This room does not include every active agent’s desk. Keep those desk slots or move the agents before switching rooms.",
            at: Date.now(),
          };
          try { window.localStorage.setItem(ENVIRONMENT_ACTIVATION_RESULT_KEY, JSON.stringify(result)); } catch { /* Same-tab feedback still works. */ }
          window.dispatchEvent(new CustomEvent(ENVIRONMENT_ACTIVATION_RESULT_EVENT, { detail: result }));
          if (applied && requested) {
            setActiveEnvironment(requested);
          }
        }
      } catch (error) {
        if (!active) return;
        console.warn("Could not load the requested office room.", error);
        setWorldCatalogError(true);
        if (activationRequested && activation === latestActivation) {
          const result = { id: requestedId, applied: false,
            message: "Room options couldn’t load. Your current room is still active; try again in a moment.", at: Date.now() };
          try { window.localStorage.setItem(ENVIRONMENT_ACTIVATION_RESULT_KEY, JSON.stringify(result)); } catch { /* Same-tab feedback still works. */ }
          window.dispatchEvent(new CustomEvent(ENVIRONMENT_ACTIVATION_RESULT_EVENT, { detail: result }));
        }
      }
    };
    window.addEventListener("storage", refreshCustomRooms);
    window.addEventListener(ENVIRONMENT_ACTIVATION_EVENT, refreshCustomRooms);
    return () => {
      active = false;
      window.removeEventListener("storage", refreshCustomRooms);
      window.removeEventListener(ENVIRONMENT_ACTIVATION_EVENT, refreshCustomRooms);
    };
  }, []);

  useEffect(() => subscribeToOfficeRoom((next: SdkRoom) => receiveRoom(next), setConnection, setOfficeFeedStatus), []);

  useEffect(() => {
    let disposed = false;
    void apiFetch("/api/search-capability").then(async response => {
      if (!response.ok) throw new Error(`Local server returned ${response.status}`);
      const capability: unknown = await response.json();
      if (!capability || typeof capability !== "object" || !("reason" in capability) ||
        typeof capability.reason !== "string" || !("available" in capability) ||
        typeof capability.available !== "boolean") throw new Error("Invalid search capability");
      if (!disposed) setSearchCapability(capability.reason);
    }).catch(error => {
      if (!disposed) setSearchCapability(`Web search status unavailable: ${error instanceof Error ? error.message : String(error)}`);
    });
    return () => { disposed = true; };
  }, []);

  useEffect(() => {
    const sceneHost = host.current;
    if (!sceneHost) return;
    setSceneAvailability(null);
    const scene = createLiveWorldScene(activeEnvironment,
      timeLockedRef.current ? sceneClockRef.current ?? localClockTime() : localClockTime());
    sceneRef.current = scene;
    const occupied: boolean[] = [];
    let activity = new Map<number, WorldActivityIntent | null>();
    let nextProjectionAt = Infinity;
    let projectedOfficeHours: boolean | null = null;
    let world: World | undefined;
    let disposed = false;
    let worldFailureReported = false;
    let contextLost = false;
    const clearSceneOverlays = () => {
      if (furnitureHoverTimer.current !== null) window.clearTimeout(furnitureHoverTimer.current);
      furnitureHoverTimer.current = null;
      hoverDeskRef.current = null;
      sceneFurnitureHoverRef.current = null;
      setHover(null);
      setFurnitureHover(null);
      setInspectHover(null);
      setSceneDeskPopover(null);
      setSceneInspectPopover(null);
    };
    const failWorldPresentation = (error: unknown) => {
      if (worldFailureReported) return;
      worldFailureReported = true;
      nextProjectionAt = Infinity;
      const failedWorld = world;
      world = undefined;
      worldRef.current = null;
      clearSceneOverlays();
      for (const target of agentFocusTargets.current.values()) target.hidden = true;
      try { failedWorld?.dispose(); }
      catch { /* Keep live agent controls available if renderer cleanup fails. */ }
      sceneHost.querySelector(":scope > .world-canvas")?.remove();
      console.warn("Could not display the office scene.", error);
      setSceneAvailability("unavailable");
    };
    reportSceneFailure.current = failWorldPresentation;
    const onSceneContextLost = () => {
      if (worldFailureReported) return;
      contextLost = true;
      clearSceneOverlays();
      for (const target of agentFocusTargets.current.values()) target.hidden = true;
      setSceneAvailability("context-lost");
    };
    const onSceneContextRestored = () => {
      contextLost = false;
      if (!worldFailureReported) setSceneAvailability(null);
    };
    sceneHost.addEventListener("webglcontextlost", onSceneContextLost, true);
    sceneHost.addEventListener("webglcontextrestored", onSceneContextRestored, true);
    const syncScene = (snapshot: SdkRoom, updateAppearance = true) => {
      if (worldFailureReported) return;
      try {
        const now = Date.now();
        world?.capturePositions();
        const workstations = projectRoomToWorkstations(snapshot, activeEnvironment, teamResultsSeenRef.current);
        const actors: (DeskActor | null)[] = [];
        for (const workstation of workstations) actors[workstation.slot] = workstation.actor;
        actorsRef.current = actors;
        activity = reconcileLiveWorldScene(scene, workstations, occupied, activeEnvironment, now);
        const homes = applyShift(scene, workstations, now);
        projectedOfficeHours = isOfficeHours(now);
        const residents = workstations.flatMap(({ slot, actor }) => {
          const agent = actor && snapshot.agents.find(candidate =>
            isActive(candidate) && candidate.deskIndex === slot && candidate.sessionId === actor.key);
          return homes.includes(slot) && agent ? [{ id: agent.id, slot, session: agent.sessionId }] : [];
        });
        setHomeProjection(previous => previous?.revision === snapshot.revision &&
          JSON.stringify(previous.residents) === JSON.stringify(residents) ? previous : { revision: snapshot.revision, residents });
        nextProjectionAt = Math.min(
          nextShiftChange(now),
          nextDeskBreak(actors.filter((actor): actor is DeskActor => !!actor), now),
          ...Array.from(activity.values(), intent => intent?.refreshAt ?? Infinity),
        );
        if (updateAppearance && world) {
          updatePersonas(world, snapshot);
          world.setUpgrades((snapshot.progression ?? []).filter(event => event.kind === "purchase").map(event => event.upgradeId));
        }
      } catch (error) { failWorldPresentation(error); }
    };
    clearSceneOverlays();
    actorsRef.current = [];
    refreshWorld.current = syncScene;
    if (roomRef.current) syncScene(roomRef.current);
    void import("../../agent-inc/game/world").then(({ createWorld }) => {
      if (disposed || worldFailureReported || !host.current) return;
      world = createWorld(host.current, scene, activeEnvironment, {
        onAgentHover(index) {
          if (selectedRef.current) {
            const focusedIndex = actorsRef.current.findIndex(actor => actor?.key === selectedRef.current);
            index = focusedIndex < 0 ? null : focusedIndex;
          }
          const actor = index === null ? undefined : actorsRef.current[index];
          if (hoverDeskRef.current === index) return;
          hoverDeskRef.current = index;
          const position = index === null ? null : world?.projectAgent(index);
          setHover(actor && position ? { sessionId: actor.key, name: actor.name, ...position } : null);
        },
        onAgentSelect(index) {
          const actor = actorsRef.current[index];
          if (actor) selectActor(actor.key);
        },
        onWorkstationNoticeSelect(slot) {
          const actor = actorsRef.current[slot];
          if (actor) selectActor(actor.key, { openTeamUpdate: hasTeamDeskNotice(actor.teamTone) });
        },
        onDeskHover(index, kind, affordance, _clientX, _clientY, placementId, deskId, workstationId) {
          if (furnitureHoverTimer.current !== null) window.clearTimeout(furnitureHoverTimer.current);
          const previous = sceneFurnitureHoverRef.current;
          if ((index === null && previous === null) ||
              (previous?.index === index && previous.placementId === placementId && previous.deskId === deskId &&
                previous.kind === kind && previous.affordance === affordance)) return;
          if (index === null) {
            furnitureHoverTimer.current = window.setTimeout(() => {
              if (!furnitureActionsRef.current?.matches(":hover")) {
                sceneFurnitureHoverRef.current = null;
                setFurnitureHover(null);
              }
            }, 180);
            return;
          }
          if (!placementId || !deskId || !workstationId) return;
          sceneFurnitureHoverRef.current = { index, placementId, deskId, workstationId, kind, affordance };
          hoverDeskRef.current = null;
          const position = world?.projectDesk(index);
          if (!position) return;
          setHover(null);
          setFurnitureHover({ deskIndex: index, placementId, deskId, workstationId, kind, affordance, ...position });
        },
        onDeskSelect(index, _kind, affordance, clientX, clientY, _placementId, deskId, workstationId) {
          const placement = activeEnvironment.desks.find(desk => desk.id === deskId && desk.workstationId === workstationId);
          if (!placement) return;
          index = placement.slot;
          if (WORKSTATION_ACTIONS[affordance].behavior === "open-agent-computer") {
            const occupant = roomRef.current?.agents.find(agent => isActive(agent) && agent.deskIndex === index);
            if (!occupant) return;
            selectActor(occupant.sessionId);
            setCanvasOpen(true);
            setCanvasLayoutOpen(true);
            return;
          }
          setSceneDeskPopover({ deskId: placement.id, workstationId: placement.workstationId, x: clientX, y: clientY });
        },
        onSpriteHover(spriteInteraction, clientX, clientY, placementId) {
          if (!spriteInteraction) {
            setInspectHover(null);
            return;
          }
          const hostBounds = host.current?.getBoundingClientRect();
          if (placementId && hostBounds) setInspectHover(previous => previous?.placementId === placementId ? previous : {
            title: spriteInteraction.action === "open-team-update" ? "Open Team update" : spriteInteraction.title,
            action: spriteInteraction.action,
            placementId, x: clientX - hostBounds.left, y: clientY - hostBounds.top,
          });
          hoverDeskRef.current = null;
          setHover(null);
          setFurnitureHover(null);
        },
        onSpriteSelect(spriteInteraction, clientX, clientY, placementId) {
          if (spriteInteraction.action === "open-team-update") {
            const snapshot = roomRef.current;
            const manager = snapshot?.agents.find(agent => agent.sessionId === selectedRef.current && !agent.archived);
            const hasTeamUpdate = manager && teamUpdatesByManager(snapshot ?? undefined, teamResultsSeenRef.current).has(manager.id);
            if (manager && hasTeamUpdate) {
              selectActor(manager.sessionId, { openTeamUpdate: true });
              return;
            }
          }
          setSceneInspectPopover({ interaction: spriteInteraction, placementId, x: clientX, y: clientY });
        },
        onEmptySelect(clientX, clientY) {
          // The floating canvas dock overlaps the scene edge visually. If a
          // pointer event reaches the scene underneath it, keep the focused
          // agent selected so the dock behaves as a normal panel control.
          if (Date.now() < preserveFocusUntil.current || document.elementFromPoint(clientX, clientY)?.closest(".canvas-tabber")) return;
          if (selectedRef.current) unfocusActor();
        },
        onFocusCleared(clientX, clientY) {
          if (Date.now() < preserveFocusUntil.current || document.elementFromPoint(clientX, clientY)?.closest(".canvas-tabber")) return;
          clearSelection();
        },
        noticeActivityForStation(index) {
          const actor = actorsRef.current[index];
          const current = activity.get(index)?.workstationNotice ?? null;
          const recentTool = actor?.recentTool;
          if (actor?.status === "thinking" && !actor.activeTask && recentTool &&
              current !== "thinking" && current !== "blocked" &&
              Date.now() >= recentTool.at + 5_000) return "thinking";
          return current;
        },
        recoveryCueForStation(index) {
          return activity.get(index)?.recoveryCue ?? null;
        },
      });
      worldRef.current = world;
      if (roomRef.current) syncScene(roomRef.current);
      const index = actorsRef.current.findIndex(actor => actor?.key === selectedRef.current);
      if (world && index >= 0) {
        world.focusAgent(index);
        const point = world.projectAgent(index);
        const actor = actorsRef.current[index];
        if (point && actor) setHover({ sessionId: actor.key, name: actor.name, ...point });
        hoverDeskRef.current = index;
      }
    }).catch(error => {
      if (!disposed) failWorldPresentation(error);
    });
    let raf = 0;
    let last = performance.now();
    let accumulator = 0;
    let animationTime = last / 1000;
    let shownClockSecond = -1;
    const captureWorldPositions = () => {
      if (contextLost) return;
      try {
        world?.capturePositions();
      } catch (error) {
        failWorldPresentation(error);
      }
    };
    const onVisibility = () => {
      last = performance.now();
      accumulator = 0;
      captureWorldPositions();
    };
    const frame = (now: number) => {
      if (!worldFailureReported && roomRef.current &&
          shiftProjectionDue(Date.now(), nextProjectionAt, projectedOfficeHours)) syncScene(roomRef.current, false);
      const elapsed = Math.min((now - last) / 1000, 0.2);
      last = now;
      if (!document.hidden) {
        // Movement runs independently of lighting, including when the user previews a fixed hour.
        accumulator += Math.min(elapsed, 0.05);
        if (!timeLockedRef.current) {
          scene.time = ((localClockTime() - activeEnvironment.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS;
        }
        let advanced = false;
        while (accumulator >= STEP) {
          captureWorldPositions();
          if (!worldFailureReported && !contextLost) {
            try { moveLiveWorldAgents(scene, STEP); }
            catch (error) { failWorldPresentation(error); }
          }
          accumulator -= STEP;
          advanced = true;
        }
        animationTime += elapsed;
        try {
          world?.render(animationTime, 0, accumulator / STEP, advanced,
            document.documentElement.dataset.officeTheme === "dark");
        } catch (error) {
          failWorldPresentation(error);
        }
        const currentClockSecond = Math.floor(sampleDaylight(scene.time, activeEnvironment.daylight, activeEnvironment.daylightMotion).time * 1440);
        if (currentClockSecond !== shownClockSecond && timeValueRef.current) {
          const currentDaylight = sampleDaylight(scene.time, activeEnvironment.daylight, activeEnvironment.daylightMotion);
          const label = currentDaylight.label;
          timeValueRef.current.textContent = label;
          if (timePopoverValueRef.current) timePopoverValueRef.current.textContent = label;
          if (timeSettingsOpenRef.current && !timeSliderActive.current) {
            setTimeSliderValue([Math.round(currentDaylight.time * 48) * 30 % 1440]);
          }
          shownClockSecond = currentClockSecond;
        }
        if (world && !contextLost && host.current) {
          try {
            if (hoverDeskRef.current !== null && hoverLabelRef.current) {
              const position = world.projectAgent(hoverDeskRef.current);
              hoverLabelRef.current.hidden = !position;
              if (position) {
                hoverLabelRef.current.style.left = `${position.x}px`;
                hoverLabelRef.current.style.top = `${position.y}px`;
              }
            }
            if (sceneFurnitureHoverRef.current && furnitureActionsRef.current) {
              const position = world.projectDesk(sceneFurnitureHoverRef.current.index);
              furnitureActionsRef.current.hidden = !position;
              if (position) {
                furnitureActionsRef.current.style.left = `${position.x}px`;
                furnitureActionsRef.current.style.top = `${position.y}px`;
              }
            }
            agentFocusTargets.current.forEach((target, deskIndex) => {
              const position = world?.projectAgent(deskIndex);
              if (target.hidden === !!position) target.hidden = !position;
              if (position) {
                const previous = projectedAgentPositions.current.get(target);
                if (!previous || Math.abs(position.x - previous.x) > 0.35 || Math.abs(position.y - previous.y) > 0.35) {
                  target.style.left = `${position.x}px`;
                  target.style.top = `${position.y}px`;
                  projectedAgentPositions.current.set(target, position);
                }
              }
            });
          } catch (error) {
            failWorldPresentation(error);
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(frame);
    return () => {
      sceneClockRef.current = sampleDaylight(scene.time, activeEnvironment.daylight, activeEnvironment.daylightMotion).time;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      sceneHost.removeEventListener("webglcontextlost", onSceneContextLost, true);
      sceneHost.removeEventListener("webglcontextrestored", onSceneContextRestored, true);
      disposed = true;
      refreshWorld.current = null;
      reportSceneFailure.current = null;
      try { world?.dispose(); }
      catch (error) { console.warn("Could not fully dispose the previous office scene.", error); }
      worldRef.current = null;
      sceneRef.current = null;
    };
  }, [activeEnvironment, sceneAttempt, sdkRoom?.providerEntry, !!sdkRoom]);

  const names = useMemo(() => new Map(sdkRoom?.agents.map(agent => [agent.sessionId, agentName(sdkRoom, agent)]) ?? []), [sdkRoom]);
  const relatedTaskNames = useMemo(() => new Map(sdkRoom?.agents.map(agent => [agent.id, agentName(sdkRoom, agent)]) ?? []), [sdkRoom]);
  const actors = useMemo(() => roomActors(room).map(actor => ({ ...actor, name: names.get(actor.key) ?? actor.name })), [room, names]);
  useEffect(() => {
    const timer = window.setInterval(() => setRecoveryNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const recoveryItems = useMemo(() => {
    const tasks = sdkRoom?.tasks ?? [];
    return (sdkRoom?.agents ?? []).flatMap(agent => {
      if (agent.archived) return [];
      const task = tasks.filter(item => item.agentId === (agent.personaId ?? agent.id) &&
        (!agent.assignmentId || item.assignmentId === agent.assignmentId))
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      const reconnecting = agent.sessionConnection !== "paused" && agent.phase === "error" && /^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(agent.activity);
      const hasFailure = agent.phase === "permission" || agent.phase === "interrupted" ||
        (agent.phase === "error" && !reconnecting) || task?.status === "interrupted" || task?.status === "failed";
      const staleMinutes = task?.status === "running" && (agent.phase === "thinking" || agent.phase === "working")
        ? Math.floor(Math.max(0, recoveryNow - task.updatedAt) / 60_000) : 0;
      const stale = !hasFailure && staleMinutes >= 3;
      const recovery = agent.sessionConnection === "paused" ? "Connection paused" : agent.phase === "permission" ? "Permission needed" :
        agent.phase === "interrupted" ? "Work interrupted" : reconnecting ? "Reconnecting" :
          agent.phase === "error" ? "Agent needs attention" :
        task?.status === "interrupted" ? "Work interrupted" : task?.status === "failed" ? "Work failed" :
        stale ? "No recent update" : null;
      if (!recovery) return [];
      const detail = agent.sessionConnection === "paused" ? "Reconnect to restore this session; queued messages and eligible team work may resume." :
        stale ? `No new activity for ${staleMinutes} minutes. Long operations can take time; this task is still running.` :
        agent.phase === "permission" || agent.phase === "error" || agent.phase === "interrupted" ? agent.activity :
        task?.error || task?.checkpoint?.summary || task?.goal || "Open the conversation to review this work.";
      return [{ id: agent.id, sessionId: agent.sessionId, name: agentName(sdkRoom, agent), recovery,
        canReconnect: agent.sessionConnection === "paused" || agent.phase === "error" && !reconnecting,
        detail: detail.length > 180 ? `${detail.slice(0, 177)}…` : detail, stale,
        updatedAt: Math.max(agent.updatedAt, task?.updatedAt ?? 0) }];
    }).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sdkRoom?.agents, sdkRoom?.tasks, sdkRoom?.personas, recoveryNow]);
  const activeAgents = useMemo(() => sdkRoom?.agents.filter(isActive) ?? [], [sdkRoom?.agents]);
  const recentWorkItems = useMemo(() => {
    const workItems = sdkRoom?.workItems ?? [];
    const tasks = sdkRoom?.tasks ?? [];
    const taskById = new Map(tasks.map(task => [task.id, task]));
    const latestAttemptByWorkItem = new Map<string, typeof tasks[number]>();
    for (const attempt of tasks) {
      for (const id of new Set([attempt.workItemId, attempt.runGroupId].filter((value): value is string => !!value))) {
        const current = latestAttemptByWorkItem.get(id);
        if (!current || (attempt.attempt ?? 1) > (current.attempt ?? 1) ||
          ((attempt.attempt ?? 1) === (current.attempt ?? 1) && attempt.updatedAt > current.updatedAt)) {
          latestAttemptByWorkItem.set(id, attempt);
        }
      }
    }
    const completedTasks = workItems.map(workItem => {
      // Attempt history is ordered by the work item, not by last activity:
      // a delayed diff refresh can update an older run after a retry starts.
      const latestRunId = workItem.activeRunId ?? workItem.runIds.at(-1);
      const task = (latestRunId ? taskById.get(latestRunId) : undefined) ?? latestAttemptByWorkItem.get(workItem.id);
      const agent = sdkRoom?.agents.find(item => (item.personaId ?? item.id) === workItem.agentId);
      const diff = task?.diffSnapshot;
      const additions = diff?.files.reduce((total, file) => total + file.additions, 0) ?? 0;
      const deletions = diff?.files.reduce((total, file) => total + file.deletions, 0) ?? 0;
      const latestVerification = task?.verifications?.at(-1);
      const codeChangedAfterVerification = !!task && !!latestVerification &&
        verificationHasLaterCodeChanges(task, latestVerification);
      const reviewIsStale = !!task && taskReviewHasLaterCodeChanges(task);
      const status = workItem.status === "running" ? "In progress" : workItem.status === "completed"
        ? reviewIsStale ? "Review again" : task?.humanReview?.decision === "accepted" ? "Accepted"
          : task?.humanReview?.decision === "changes-requested" ? "Changes requested"
            : task && taskHasReviewableChanges(task) ? "Ready to review" : "Finished"
        :
        workItem.status === "failed" ? "Failed" : workItem.status === "interrupted" ? "Interrupted" : "Stopped";
      const activeAgent = sdkRoom?.agents.find(candidate => (candidate.personaId ?? candidate.id) === workItem.agentId &&
        candidate.assignmentId === (task?.assignmentId ?? workItem.assignmentId) && !candidate.archived);
      const canRetry = !!task && !!activeAgent && !workItem.sourceMeetingId &&
        ["failed", "interrupted", "cancelled"].includes(task.status) &&
        !["thinking", "working", "permission"].includes(activeAgent.phase);
      const detail = task?.error || (task?.status === "completed" && task.finalSummary) ||
        task?.checkpoint?.summary || task?.goal || workItem.goal;
        return { id: workItem.id, taskId: task?.id, meetingId: workItem.sourceMeetingId,
        name: agent ? agentName(sdkRoom!, agent) : "Agent", sessionId: agent?.sessionId,
        goal: workItem.goal, detail, status, updatedAt: workItem.updatedAt,
        attempt: task?.attempt, branch: task?.branch, repository: task?.repository, files: diff?.files.length ?? 0,
        additions, deletions, checks: task?.verifications?.length ?? 0,
        latestVerification: latestVerification ? {
          result: latestVerification.result,
          summary: latestVerification.summary,
          codeChangedAfter: codeChangedAfterVerification,
        } : undefined,
        retryTaskId: canRetry ? task?.id : undefined, retryAgentId: canRetry ? task?.agentId : undefined };
    });
    const queuedFollowUps = (sdkRoom?.meetings ?? []).flatMap(meeting => meeting.status === "completed"
      ? meeting.owners.filter(owner => owner.status === "queued" && owner.startApproved).map(owner => {
        const agent = sdkRoom?.agents.find(item => item.id === owner.agentId);
        return { id: `queued:${meeting.id}:${owner.agentId}`, meetingId: meeting.id,
          name: agent ? agentName(sdkRoom!, agent) : "Agent", sessionId: agent?.sessionId,
          goal: owner.task, detail: owner.waitingReason ?? "Queued and waiting to start.",
          status: owner.waitingReason ? "Waiting" : "Queued", updatedAt: owner.queuedAt ?? meeting.updatedAt,
          attempt: undefined, branch: undefined, files: undefined, additions: 0, deletions: 0, checks: 0,
          latestVerification: undefined,
          retryTaskId: undefined, retryAgentId: undefined };
      }) : []);
    return [...completedTasks, ...queuedFollowUps].sort((first, second) => second.updatedAt - first.updatedAt);
  }, [sdkRoom?.workItems, sdkRoom?.tasks, sdkRoom?.meetings, sdkRoom?.agents, sdkRoom?.personas]);
  const visibleWorkItems = useMemo(() => {
    const query = workSearch.trim().toLocaleLowerCase();
    const matches = showAllWork && query ? recentWorkItems.filter(item =>
      `${item.name} ${item.goal} ${item.detail} ${item.status} ${item.branch ?? ""}`
        .toLocaleLowerCase().includes(query)) : recentWorkItems;
    if (showAllWork) return matches;
    // Keep the compact overview focused on work that needs a decision or attention.
    // The full list remains chronological so older work is still easy to find.
    const attentionRank = (status: string) => {
      if (["Failed", "Interrupted", "Changes requested"].includes(status)) return 0;
      if (["Ready to review", "Review again"].includes(status)) return 1;
      if (["Waiting", "Queued"].includes(status)) return 2;
      if (status === "In progress") return 3;
      return 4;
    };
    return [...matches].sort((first, second) =>
      attentionRank(first.status) - attentionRank(second.status) || second.updatedAt - first.updatedAt
    ).slice(0, 6);
  }, [recentWorkItems, showAllWork, workSearch]);
  const teamPulse = useMemo(() => summarizeTeamPulse(recentWorkItems.map(item => item.status)), [recentWorkItems]);
  const firstAttentionWorkItem = recentWorkItems.find(item => isTeamPulseAttentionStatus(item.status));
  const firstAttentionManager = delegationManagerForMeeting(
    firstAttentionWorkItem?.meetingId, sdkRoom?.meetings ?? [], activeAgents,
  );
  const firstAttentionSessionId = firstAttentionManager?.sessionId ?? firstAttentionWorkItem?.sessionId;
  const waitingWorkSummary = useMemo(() => recentWorkItems
    .filter(item => item.status === "Waiting" || item.status === "Queued")
    .slice(0, 2)
    .map(item => `${item.name}: ${item.detail || "Waiting for a safe work slot."}`), [recentWorkItems]);
  const queuedPulseSummary = waitingWorkSummary.length
    ? `${waitingWorkSummary.join(" · ")}${teamPulse.waiting > waitingWorkSummary.length
      ? ` · +${teamPulse.waiting - waitingWorkSummary.length} more` : ""}`
    : "A delegated task is waiting for a safe work slot.";
  const formerPersonas = useMemo(() => (sdkRoom?.personas ?? []).filter(persona =>
    !sdkRoom?.agents.some(agent => agent.personaId === persona.id)), [sdkRoom?.personas, sdkRoom?.agents]);
  const career = useMemo(() => progression(sdkRoom?.progression ?? [], (sdkRoom?.personas ?? []).map(item => item.id),
    sdkRoom?.assignments ?? [], sdkRoom?.meetings ?? []),
  [sdkRoom?.progression, sdkRoom?.personas, sdkRoom?.assignments, sdkRoom?.meetings]);
  const rewardEvents = useMemo(() => (sdkRoom?.progression ?? [])
    .filter((event): event is Extract<ProgressEvent, { kind: "reward" }> => event.kind === "reward"),
  [sdkRoom?.progression]);
  const deskCount = activeEnvironment.desks.length;
  const sceneDeskPlacement = sceneDeskPopover
    ? activeEnvironment.desks.find(desk => desk.id === sceneDeskPopover.deskId && desk.workstationId === sceneDeskPopover.workstationId)
    : undefined;
  const sceneDeskIndex = sceneDeskPlacement?.slot;
  const availableDeskSlots = useMemo(() => [...activeEnvironment.desks]
    .sort((left, right) => left.slot - right.slot).map(desk => desk.slot), [activeEnvironment]);
  const firstEmptyDesk = useMemo(() => availableDeskSlots
    .find(slot => !activeAgents.some(agent => agent.deskIndex === slot)), [activeAgents, availableDeskSlots]);
  const officeFull = activeAgents.length >= deskCount;
  const blocked = actors.filter((actor) => actor.status === "blocked").length;
  const connected = sdkRoom?.connected === true && connection === connectedStatus;
  const modelProfileRuntimeRows = useMemo(() => {
    const profiles = sdkRoom?.modelProfiles ?? [{ id: "copilot", kind: "copilot", model: "auto" } as ModelProfile];
    const activeProfileIds = new Set((sdkRoom?.assignments ?? [])
      .filter(assignment => assignment.status === "active").map(assignment => assignment.modelProfileId).filter((id): id is string => !!id));
    const visibleProfileIds = new Set([sdkRoom?.defaultModelProfileId ?? "copilot", ...activeProfileIds]);
    return profiles.filter(profile => visibleProfileIds.has(profile.id)).map(profile => ({
      id: profile.id,
      status: providerProfileRuntime(sdkRoom ?? null, profile.id),
    }));
  }, [sdkRoom?.modelProfiles, sdkRoom?.assignments, sdkRoom?.defaultModelProfileId, sdkRoom?.agents]);
  const signKind = connected ? "online" : sdkRoom?.error ? "error" :
    connection.startsWith("Connecting") ? "connecting" : "offline";
  const signLabel = connected ? "SDK online" : sdkRoom?.error ? "SDK needs attention" :
    signKind === "connecting" ? "Connecting…" : "SDK offline";
  const selectedAgent = sdkRoom?.agents.find(agent => agent.sessionId === selected);
  const selectedCopilotAuthFailure = selectedAgent?.phase === "error" &&
    isCopilotAuthenticationError(selectedAgent.activity);
  const draft = selectedAgent ? chatDrafts.get(selectedAgent.id) ?? "" : "";
  const goalMode = /^\s*\/goal(?:\s|$)/.test(draft);
  const [objectiveEvidence, setObjectiveEvidence] = useState<Record<string, string>>({});
  const hackathons = useMemo(() => {
    const latest = new Map<string, AgentTask>();
    for (const task of sdkRoom?.tasks ?? []) {
      if (task.assignmentId === selectedAgent?.assignmentId && isGoal(task.goal) && !task.sourceMeetingId) {
        latest.set(task.runGroupId ?? task.id, task);
      }
    }
    return [...latest.values()].reverse();
  }, [selectedAgent?.assignmentId, sdkRoom?.tasks]);
  const latestObjective = sdkRoom?.workItems?.find(item =>
    item.id === (hackathons[0]?.workItemId ?? hackathons[0]?.runGroupId))?.objective;
  const returnManager = teamDrilldown && selectedAgent?.id === teamDrilldown.teammateId
    ? sdkRoom?.agents.find(agent => agent.id === teamDrilldown.managerId && !agent.archived) : undefined;
  const selectedAgentBusy = !!selectedAgent && ["thinking", "working", "permission"].includes(selectedAgent.phase);
  const teamCoordinationByAgent = useMemo(
    () => teamUpdatesByManager({ agents: sdkRoom?.agents, agentReconnects: sdkRoom?.agents,
      personas: sdkRoom?.personas, projects: sdkRoom?.projects,
      meetings: sdkRoom?.meetings, tasks: sdkRoom?.tasks, workItems: sdkRoom?.workItems }, teamResultsSeen),
    [sdkRoom?.agents, sdkRoom?.meetings, sdkRoom?.personas, sdkRoom?.projects, sdkRoom?.tasks, sdkRoom?.workItems, teamResultsSeen],
  );
  const selectedTeamStatus = selectedAgent ? teamCoordinationByAgent.get(selectedAgent.id) : undefined;
  const selectedTeamUpdatedAt = selectedTeamStatus?.updates.reduce((latest, update) => Math.max(latest, update.updatedAt), 0);
  const prioritizedTeamManagers = prioritizeTeamManagerUpdates(activeAgents, teamCoordinationByAgent, activeAgents.length);
  const overviewTeamManagers = prioritizedTeamManagers.slice(0, 3);
  const overflowTeamManagers = prioritizedTeamManagers.slice(3);
  const markTeamResultsSeen = (managerId: string, newestResult: number | undefined) => {
    const seen = teamResultsSeenRef.current;
    const ids = managerId === selectedAgent?.id ? selectedTeamStatus?.newestUnseenResultIds : undefined;
    const next = advanceTeamResultReceipt(seen, managerId, newestResult, ids);
    if (!next) return;
    teamResultsSeenRef.current = next;
    setTeamResultsSeen(next);
    try { localStorage.setItem(teamResultsSeenKey, JSON.stringify([...next])); }
    catch { /* The in-memory receipt still clears the scene cue. */ }
    if (roomRef.current) refreshWorld.current?.(roomRef.current, false);
  };
  const hoveredAgent = hover ? sdkRoom?.agents.find(agent => agent.sessionId === hover.sessionId) : undefined;
  const hoveredTeamStatus = hoveredAgent ? teamCoordinationByAgent.get(hoveredAgent.id) : undefined;
  const hoveredTeamLabel = hoveredTeamStatus?.tone === "attention" ? "Team needs attention" :
    hoveredTeamStatus?.tone === "review" ? "Team ready for review" :
      hoveredTeamStatus?.tone === "working" ? "Team at work" :
        hoveredTeamStatus?.tone === "queued" ? "Team waiting" :
          hoveredTeamStatus?.tone === "result" ? hoveredTeamStatus.shortLabel : undefined;
  const pendingQueuedPrompts = useMemo<QueuedPrompt[]>(() => {
    if (!selectedAgent) return [];
    const durable = sdkRoom?.queuedPrompts?.filter(item => item.agentId === selectedAgent.id) ?? [];
    if (durable.length) return durable;
    return queuedPrompt?.agentId === selectedAgent.id
      ? [{ ...queuedPrompt, requestId: "pending-request" }]
      : [];
  }, [sdkRoom?.queuedPrompts, selectedAgent?.id, queuedPrompt]);
  const teamRecapQueued = pendingQueuedPrompts.some(item => item.prompt === TEAM_RECAP_PROMPT);
  const teamRecapRunning = sdkRoom?.tasks?.some(task =>
    task.agentId === selectedAgent?.id && task.status === "running" && task.goal === TEAM_RECAP_PROMPT);
  const requestTeamRecap = async (agentId: string, newestResult: number | undefined) => {
    const requestKey = `${agentId}:${TEAM_RECAP_PROMPT}`;
    const requestId = sendRequestIds.current.get(requestKey) ?? crypto.randomUUID();
    sendRequestIds.current.set(requestKey, requestId);
    setRequestingTeamRecap(true);
    try {
      if (!await act("queue-prompt", { agentId, prompt: TEAM_RECAP_PROMPT, requestId })) return;
      sendRequestIds.current.delete(requestKey);
      markTeamResultsSeen(agentId, newestResult);
      setTeamUpdateOpenFor(current => current === agentId ? null : current);
    } finally {
      setRequestingTeamRecap(false);
    }
  };
  useEffect(() => {
    const room = roomRef.current;
    const selectedAgentId = room?.agents.find(item => item.sessionId === selectedRef.current)?.id;
    let pending = queuedPromptRef.current;
    const durablePending = room?.queuedPrompts?.find(item => item.agentId === selectedAgentId);
    setQueuedPrompt(durablePending ? { agentId: durablePending.agentId, prompt: durablePending.prompt } :
      pending.find(item => item.agentId === selectedAgentId) ?? null);
    if (!room?.connected || !pending.length) return;
    // Old releases stored startup prompts in this tab and sent them directly
    // once an agent looked idle. Move those requests into the room's durable
    // queue instead, so startup, busy turns, retries, and refreshes share one
    // ordered delivery path.
    const acceptedIds = new Set(room.tasks?.map(task => task.requestId) ?? []);
    pending = pending.filter(item => !acceptedIds.has(item.requestId));
    if (pending.length !== queuedPromptRef.current.length) {
      queuedPromptRef.current = pending;
      saveQueuedPrompts(pending);
    }
    setQueuedPrompt(pending.find(item => item.agentId === selectedAgentId) ?? null);
    if (legacyQueueMigration.current) return;
    legacyQueueMigration.current = true;
    void (async () => {
      try {
        for (const queued of pending) {
          const agent = room.agents.find(item => item.id === queued.agentId);
          if (!agent || agent.archived || legacyQueueSyncs.current.has(queued.requestId)) continue;
          legacyQueueSyncs.current.add(queued.requestId);
          try {
            const nextRoom = await post("queue-prompt", queued);
            queuedPromptRef.current = queuedPromptRef.current.filter(item => item.requestId !== queued.requestId);
            saveQueuedPrompts(queuedPromptRef.current);
            sendRequestIds.current.delete(`${queued.agentId}:${queued.prompt}`);
            updateRoom(nextRoom);
          } catch (error) {
            setActionError(error instanceof Error ? error.message : String(error));
            break;
          } finally {
            legacyQueueSyncs.current.delete(queued.requestId);
          }
        }
      } finally {
        legacyQueueMigration.current = false;
      }
      const selectedPending = queuedPromptRef.current.find(item => item.agentId === selectedAgentId);
      setQueuedPrompt(selectedPending ? { agentId: selectedPending.agentId, prompt: selectedPending.prompt } : null);
    })();
  }, [sdkRoom?.revision, connected, selected]);
  const selectedPersona = personaFor(sdkRoom, selectedAgent);
  const openNewHire = () => {
    if (firstEmptyDesk === undefined) return;
    setActionError("");
    setNewHireDraft({ name: "", workingStyle: "", instructions: "", project: "", projectAccess: "read" });
    setSettingsOpen(false);
    setProfileEditingId(null);
    setSelected("");
    selectedRef.current = "";
    unfocusActor();
    closeCanvasImmediately();
    setTab("agents");
    setNewHireOpen(true);
    setPanelOpen(true);
  };
  const writableRepositories = writableProjectsForAgent(sdkRoom, selectedAgent);
  const latestCodeTask = [...(sdkRoom?.tasks ?? [])].reverse().find(task =>
    (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
    !!task.repository && writableRepositories.has(task.repository.toLowerCase()) && !!task.branch);
  const selectedDiffTask = selectedDiffTaskId ? (sdkRoom?.tasks ?? []).find(task => task.id === selectedDiffTaskId &&
    (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
    !!task.repository && writableRepositories.has(task.repository.toLowerCase()) && !!task.branch) : undefined;
  useEffect(() => {
    if (!selectedAgent?.id || selectedDiffTask) return;
    if (selectedDiffTaskId) setSelectedDiffTaskId("");
    try {
      const rememberedTaskId = window.localStorage.getItem(diffTaskPreferenceKey(selectedAgent.id));
      if (!rememberedTaskId) return;
      const rememberedTask = (sdkRoom?.tasks ?? []).find(task => task.id === rememberedTaskId &&
        (task.agentId === selectedAgent.id || task.agentId === selectedAgent.personaId) && !!task.repository && !!task.branch &&
        writableRepositories.has(task.repository.toLowerCase()));
      if (rememberedTask) setSelectedDiffTaskId(rememberedTask.id);
      else window.localStorage.removeItem(diffTaskPreferenceKey(selectedAgent.id));
    } catch { /* Keep the last-viewed task preference session-only when storage is unavailable. */ }
  }, [selectedAgent?.id, selectedAgent?.personaId, sdkRoom?.tasks, sdkRoom?.projects, selectedDiffTask,
    selectedDiffTaskId, selectedPersona?.repositoryPolicies]);
  const codeSourceTask = selectedDiffTask ?? latestCodeTask;
  const selectedCodeRepository = codeSourceTask?.repository?.toLowerCase() ??
    selectedAgent?.repository?.remote?.fullName?.toLowerCase() ?? "";
  const diffBranchStorageKey = selectedAgent?.id
    ? diffBranchPreferenceKey(selectedAgent.id, selectedCodeRepository)
    : "";
  useEffect(() => {
    let rememberedBranch = selectedDiffTask?.branch ?? "";
    if (selectedAgent?.id) {
      try {
        rememberedBranch ||= window.localStorage.getItem(diffBranchStorageKey) ?? "";
        // Migrate the old agent-only preference once we know which repository
        // the code canvas is showing. Branch names are only unique per repo.
        if (!rememberedBranch && selectedCodeRepository) {
          rememberedBranch = window.localStorage.getItem(`hm:agent-diff-branch:${selectedAgent.id}`) ?? "";
          if (rememberedBranch) window.localStorage.setItem(diffBranchStorageKey, rememberedBranch);
        }
      } catch { /* Keep the branch preference session-only when storage is unavailable. */ }
    }
    selectedDiffBranchRef.current = rememberedBranch;
    setSelectedDiffBranch(rememberedBranch);
    setSelectedDiffPath("");
    setComputerApp("code");
  }, [selectedAgent?.id, selectedCodeRepository, diffBranchStorageKey, selectedDiffTask?.id]);
  const displayedCodeBranch = selectedDiffBranch || agentDiff.snapshot?.branch || codeSourceTask?.branch;
  const activeCodeTask = combinedReviewMeetingId ? undefined : selectedDiffTask?.branch === displayedCodeBranch ? selectedDiffTask :
    [...(sdkRoom?.tasks ?? [])].reverse().find(task =>
    (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
    !!task.repository && task.repository.toLowerCase() === selectedCodeRepository && !!task.branch &&
    task.branch === displayedCodeBranch);
  const codeCanvasAvailable = !!selectedAgent && (selectedAgent.repository?.scope === "edit" ||
    effectiveProjectAccess(sdkRoom?.projects ?? [], selectedPersona?.repositoryPolicies).some(project => project.write));
  const eligibleCodeReview = activeCodeTask?.status === "completed" && !selectedAgent?.archived &&
    activeCodeTask.repository && writableRepositories.has(activeCodeTask.repository.toLowerCase()) &&
    activeCodeTask.branch && activeCodeTask.repositoryAccess !== "read" ? activeCodeTask : undefined;
  const reviewableCodeTask = eligibleCodeReview && (eligibleCodeReview.id === taskReviewId ||
    !eligibleCodeReview.diffSnapshot || taskHasReviewableChanges(eligibleCodeReview) || eligibleCodeReview.humanReview)
    ? eligibleCodeReview : undefined;
  useEffect(() => {
    if (!taskPreview) return;
    if (taskPreview.taskId !== activeCodeTask?.id || taskPreview.branch !==
      (selectedDiffBranch || agentDiff.snapshot?.branch || activeCodeTask?.branch)) {
      const stale = taskPreview;
      setTaskPreview(null);
      void apiFetch("/api/task-preview", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop", taskId: stale.taskId, branch: stale.branch }) }).catch(() => undefined);
    }
  }, [activeCodeTask?.id, agentDiff.snapshot?.branch, selectedDiffBranch, taskPreview]);
  useEffect(() => {
    if (computerApp !== "preview" || !activeCodeTask) return;
    setTaskPreviewPolicy({ available: false, description: "Checking preview restrictions…" });
    const branch = selectedDiffBranch || agentDiff.snapshot?.branch || activeCodeTask.branch;
    if (!branch) return;
    let current = true;
    let inFlight = false;
    let seenRunning = taskPreview?.taskId === activeCodeTask.id && taskPreview.branch === branch;
    const refreshStatus = async () => {
      if (!current || inFlight) return;
      inFlight = true;
      try {
        const response = await apiFetch("/api/task-preview", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "status", taskId: activeCodeTask.id, branch }) });
        if (!current) return;
        const result = response.status === 403 || response.status === 404 ? { running: false,
          executionPolicy: { available: false, description: "This branch no longer has Edit access for its agent." } } :
          await response.json() as { running?: boolean; url?: string; branch?: string; error?: string;
            executionPolicy?: { available: boolean; description: string } };
        if (!current) return;
        if (!response.ok && response.status !== 403 && response.status !== 404) {
          throw new Error(result.error || `Preview status unavailable (${response.status}).`);
        }
        if (result.executionPolicy) setTaskPreviewPolicy(current =>
          current.available === result.executionPolicy!.available && current.description === result.executionPolicy!.description
            ? current : result.executionPolicy!);
        if (result.running && result.url && result.branch === branch) {
          seenRunning = true;
          setTaskPreviewError("");
          setTaskPreview({ taskId: activeCodeTask.id, branch, url: result.url });
        } else {
          setTaskPreview(existing => existing?.taskId === activeCodeTask.id && existing.branch === branch ? null : existing);
          if (seenRunning) setTaskPreviewError("The branch preview stopped. Start it again to retry.");
          seenRunning = false;
        }
      } catch (error) {
        if (current) {
          setTaskPreviewPolicy({ available: false, description: "Preview restrictions could not be confirmed." });
          setTaskPreviewError(error instanceof Error ? error.message : String(error));
        }
      } finally { inFlight = false; }
    };
    void refreshStatus();
    const timer = window.setInterval(() => { void refreshStatus(); }, 4_000);
    return () => { current = false; window.clearInterval(timer); };
  }, [activeCodeTask?.id, activeCodeTask?.branch, agentDiff.snapshot?.branch, computerApp, selectedDiffBranch,
    taskPreview?.taskId, taskPreview?.branch]);
  useEffect(() => {
    if (combinedReviewMeetingId) return;
    const canReviewCode = codeCanvasAvailable && (!!codeSourceTask ||
      selectedAgent?.repository?.scope === "edit" && !!selectedAgent.repository.worktree);
    if (!panelOpen || !selectedAgent || !canReviewCode) {
      setAgentDiff({ snapshot: null, loading: false, error: null, updatedAt: null });
      setSelectedDiffPath("");
      return;
    }
    let live = true;
    let inFlight = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const requestedBranch = selectedDiffBranchRef.current || codeSourceTask?.branch || "";
        const useTaskEvidence = !!codeSourceTask;
        const response = useTaskEvidence
          ? await apiFetch("/api/task-diff", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ taskId: codeSourceTask!.id, ...(requestedBranch ? { branch: requestedBranch } : {}) }),
              signal: controller.signal })
          : await apiFetch(`/api/agent-diff?${new URLSearchParams({ agentId: selectedAgent.id,
              ...(requestedBranch ? { branch: requestedBranch } : {}) })}`, { cache: "no-store", signal: controller.signal });
        const result = await response.json() as AgentDiffSnapshot & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load code changes.");
        if (live) {
          setAgentDiff({ snapshot: result, loading: false, error: null, updatedAt: Date.now() });
          setSelectedDiffPath(current => result.files?.some(file => file.path === current) ? current : result.files?.[0]?.path ?? "");
          const requestedBranch = selectedDiffBranchRef.current;
          if (requestedBranch && !result.branches?.some(item => item.branch === requestedBranch)) {
            selectedDiffBranchRef.current = "";
            setSelectedDiffBranch("");
            try { window.localStorage.removeItem(diffBranchStorageKey); } catch { /* Storage is optional. */ }
          }
        }
      } catch (error) {
        if (live) {
          const staleBranch = selectedDiffBranchRef.current;
          setAgentDiff(current => staleBranch ? ({ ...current, snapshot: null, loading: true, error: null }) :
            ({ ...current, loading: false, error: error instanceof Error ? error.message : "Could not load code changes." }));
          if (staleBranch) {
            selectedDiffBranchRef.current = "";
            setSelectedDiffBranch("");
            try { window.localStorage.removeItem(diffBranchStorageKey); } catch { /* Storage is optional. */ }
            window.setTimeout(() => { if (live) void refresh(); }, 0);
          }
        }
      } finally { inFlight = false; }
    };
    // Show the last saved file summary immediately while the server reads the
    // current branch diff. Task snapshots intentionally omit patch bodies, so
    // this keeps the file list and branch context useful without presenting
    // stale code as if it were the current diff.
    const cached = activeCodeTask?.diffSnapshot;
    const cachedSnapshot: AgentDiffSnapshot | null = cached ? {
      available: true,
      repository: cached.repository,
      branch: cached.branch,
      files: cached.files.map(file => ({ ...file, patch: "" })),
      truncated: cached.truncated,
      fileListTruncated: cached.fileListTruncated,
      ...(cached.headCommit ? { headCommit: cached.headCommit } : {}),
      ...(cached.workingTreeDirty !== undefined ? { workingTreeDirty: cached.workingTreeDirty } : {}),
      ...(cached.pullRequestUrl ? { pullRequestUrl: cached.pullRequestUrl } : {}),
      ...(cached.pullRequest ? { pullRequest: cached.pullRequest } : {}),
      ...(cached.publication ? { publication: cached.publication } : {}),
      branches: [{ branch: cached.branch, label: cached.branch, current: true }],
    } : null;
    setAgentDiff({ snapshot: cachedSnapshot, loading: true, error: null, updatedAt: cached ? cached.updatedAt : null });
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => { live = false; controller.abort(); window.clearInterval(timer); };
  }, [panelOpen, selectedAgent?.id, selectedAgent?.repository?.scope, selectedAgent?.repository?.worktree?.path,
    codeSourceTask?.id, codeSourceTask?.repository, codeSourceTask?.branch, activeCodeTask?.id, activeCodeTask?.diffSnapshot?.updatedAt,
    codeCanvasAvailable, selectedDiffBranch, combinedReviewMeetingId]);
  const combinedHandoff = sdkRoom?.meetings?.find(meeting => meeting.id === combinedReviewMeetingId);
  const combinedReturnManager = returnManager ?? sdkRoom?.agents.find(agent =>
    agent.id === (handoffRoute?.managerId ?? combinedHandoff?.sourceAgentId) && !agent.archived);
  const combinedResult = combinedHandoff?.integrationWorktree;
  const combinedReviewBranch = combinedResult?.branch;
  const combinedPullRequestUrl = combinedResult?.pullRequestUrl;
  const combinedProject = sdkRoom?.projects?.find(project =>
    project.repository.fullName.toLowerCase() === combinedResult?.repository.toLowerCase());
  const combinedCanRead = !!combinedProject && (sdkRoom?.agents ?? []).some(agent =>
    !agent.archived && combinedHandoff?.owners.some(owner => owner.agentId === agent.id) &&
    effectiveProjectAccess([combinedProject], personaFor(sdkRoom, agent)?.repositoryPolicies).some(project => project.write));
  useEffect(() => {
    if (!combinedReviewMeetingId || !canvasOpen || !panelOpen) return;
    if (!combinedReviewBranch || !combinedCanRead) {
      setCombinedDiff({ snapshot: null, loading: false, updatedAt: null,
        error: combinedReviewBranch ? "A teammate needs current Edit access to open the combined changes." :
          "This handoff has no saved combined review branch." });
      return;
    }
    const controller = new AbortController();
    const refresh = async () => {
      setCombinedDiff(current => ({ ...current, loading: true, error: null }));
      try {
        const response = await apiFetch(`/api/meeting-integration-diff?${new URLSearchParams({ meetingId: combinedReviewMeetingId })}`,
          { cache: "no-store", signal: controller.signal });
        const result = await response.json() as AgentDiffSnapshot & { error?: string };
        if (!response.ok) throw new Error(result.error || "Could not open the combined changes.");
        if (result.integrationId !== combinedReviewMeetingId || result.branch !== combinedReviewBranch) {
          throw new Error("The combined branch changed. Open the latest saved result.");
        }
        if (controller.signal.aborted) return;
        setCombinedDiff({ snapshot: result, loading: false, error: null, updatedAt: Date.now() });
        setSelectedDiffPath(current => result.files?.some(file => file.path === current) ? current : result.files?.[0]?.path ?? "");
      } catch (error) {
        if (!controller.signal.aborted) setCombinedDiff({ snapshot: null, loading: false,
          error: error instanceof Error ? error.message : "Could not open the combined changes.", updatedAt: null });
      }
    };
    void refresh();
    return () => controller.abort();
  }, [combinedReviewMeetingId, combinedReviewBranch, combinedPullRequestUrl, combinedCanRead, combinedDiffRetry, canvasOpen, panelOpen]);
  const diffSnapshot = combinedReviewMeetingId && (!combinedCanRead || agentDiff.snapshot?.branch !== combinedReviewBranch)
    ? null : agentDiff.snapshot;
  const diffFiles = diffSnapshot?.available ? diffSnapshot.files ?? [] : [];
  const prEvidenceScope = pullRequestEvidenceScope(diffSnapshot?.headCommit, diffSnapshot?.pullRequest?.headCommit,
    diffSnapshot?.workingTreeDirty);
  const activeDiffFile = diffFiles.find(file => file.path === selectedDiffPath) ?? diffFiles[0];
  // Keep options to the branch name alone so long refs use the Select's normal
  // truncation and never compete with badges or secondary labels for space.
  const branchOptions = diffSnapshot?.branches?.map(branch => branch.branch) ?? [];
  const taskCheckProfile = taskCheckProfiles.find(profile => profile.id === taskCheckProfileId);
  const currentTaskCheck = activeCodeTask ? taskCheckStates[activeCodeTask.id] : undefined;
  const taskCheckBusy = !!currentTaskCheck && (currentTaskCheck.running || currentTaskCheck.stopping);
  const taskCheckResult = currentTaskCheck?.result;
  const checkDiffFingerprint = activeCodeTask && diffSnapshot?.available && !agentDiff.loading && !agentDiff.error &&
    diffSnapshot.taskId === activeCodeTask.id && diffSnapshot.branch === activeCodeTask.branch &&
    diffSnapshot.repository?.toLowerCase() === activeCodeTask.repository?.toLowerCase()
    ? diffSnapshot.contentFingerprint : undefined;
  const checkFreshness = taskCheckFreshness(taskCheckResult?.codeFingerprint, checkDiffFingerprint);
  useEffect(() => {
    let current = true;
    setTaskCheckOptions([]);
    setTaskCheckProfiles([]);
    setTaskCheckProfileId("");
    setTaskCheckProfileWarning("");
    setTaskCheckPolicy({ available: false, description: "Checking project-check restrictions…" });
    setTaskCheckName("");
    setTaskCheckError("");
    if (!panelOpen || !canvasOpen || computerApp !== "code" || !activeCodeTask) return;
    void apiFetch("/api/task-checks", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list", taskId: activeCodeTask.id }) }).then(async response => {
      const result = await response.json() as { checks?: { name: string; label: string }[];
        profiles?: { id: string; version: number; fingerprint: string; label: string; checks: string[] }[];
        profileWarning?: string;
        executionPolicy?: { available: boolean; description: string }; error?: string };
      if (!response.ok) throw new Error(result.error || "Project checks are unavailable.");
      if (!current) return;
      const checks = result.checks ?? [];
      const profiles = result.profiles ?? [];
      setTaskCheckOptions(checks);
      setTaskCheckProfiles(profiles);
      setTaskCheckProfileId(profiles[0]?.id ?? "");
      setTaskCheckProfileWarning(result.profileWarning ?? "");
      setTaskCheckPolicy(result.executionPolicy ?? { available: false,
        description: "Project-check restrictions could not be confirmed; checks are disabled." });
      setTaskCheckName(checks.find(check => /type.?check/i.test(check.name))?.name ?? checks[0]?.name ?? "");
    }).catch(error => { if (current) setTaskCheckError(error instanceof Error ? error.message : "Project checks are unavailable."); });
    return () => { current = false; };
  }, [panelOpen, canvasOpen, computerApp, activeCodeTask?.id, selectedDiffBranch]);
  const runTaskCheck = (action: "run" | "run-recommended" | "stop") => {
    if (!activeCodeTask) return;
    if (action === "stop") void taskCheckSession.stop(activeCodeTask.id);
    else if (action === "run") void taskCheckSession.run(activeCodeTask.id, { action, name: taskCheckName });
    else if (taskCheckProfile) void taskCheckSession.run(activeCodeTask.id, { action,
      profileId: taskCheckProfile.id, profileFingerprint: taskCheckProfile.fingerprint });
  };
  useEffect(() => {
    if (selectedAgent?.accessRequest || selectedAgent?.review) {
      setSettingsOpen(false);
      if (selectedPersona?.setupCompleted !== false) setProfileEditingId(null);
    }
  }, [selectedAgent?.accessRequest?.id, selectedAgent?.review?.id]);
  const setupOpen = !!selectedPersona && (selectedPersona.setupCompleted === false ||
    profileEditingId === selectedPersona.id);
  const activeTaskReview = canvasOpen && computerApp === "code" && !setupOpen && !settingsOpen &&
    reviewableCodeTask?.id === taskReviewId ? reviewableCodeTask : undefined;
  const taskReviewDiffReady = !!activeTaskReview && diffSnapshot?.available && !agentDiff.loading && !agentDiff.error &&
    isTaskReviewVersion(diffSnapshot) &&
    diffSnapshot.taskId === activeTaskReview.id && diffSnapshot.branch === activeTaskReview.branch &&
    diffSnapshot.repository?.toLowerCase() === activeTaskReview.repository?.toLowerCase();
  const reviewContentFingerprint = taskReviewDiffReady ? diffSnapshot.contentFingerprint : undefined;
  const reviewHeadCommit = taskReviewDiffReady ? diffSnapshot.headCommit : undefined;
  const currentReviewVersion = useMemo(() => reviewContentFingerprint && reviewHeadCommit
    ? { contentFingerprint: reviewContentFingerprint, headCommit: reviewHeadCommit } : null,
  [reviewContentFingerprint, reviewHeadCommit]);
  const taskReviewHeading = useRef<HTMLHeadingElement>(null);
  const taskReviewTrigger = useRef<HTMLButtonElement>(null);
  const closeTaskReview = () => {
    setTaskReviewId(null);
    taskReviewTrigger.current?.focus();
  };
  useEffect(() => {
    if (activeTaskReview) taskReviewHeading.current?.focus();
  }, [activeTaskReview?.id]);
  useLayoutEffect(() => {
    if (!selected || setupOpen || settingsOpen) chatScroll.current?.scrollTo(0, 0);
    else if (restoreChatScroll.current !== null && chatScroll.current) {
      chatScroll.current.scrollTop = restoreChatScroll.current;
      restoreChatScroll.current = null;
    }
  }, [selected, setupOpen, settingsOpen, tab]);
  const previousAssignments = useMemo(() => (sdkRoom?.assignments ?? [])
    .filter(assignment => assignment.personaId === selectedPersona?.id && assignment.id !== selectedAgent?.assignmentId)
    .sort((a, b) => b.startedAt - a.startedAt), [sdkRoom?.assignments, selectedPersona?.id, selectedAgent?.assignmentId]);
  const recoveredWorktrees = useMemo(() => {
    if (!selectedAgent?.personaId || !selectedAgent.repository?.remote?.fullName) return [];
    const repository = selectedAgent.repository.remote.fullName.toLowerCase();
    const linkedBranches = new Set((sdkRoom?.tasks ?? []).filter(task => task.agentId === selectedAgent.personaId &&
      task.repository?.toLowerCase() === repository && task.branch).map(task => task.branch));
    return (sdkRoom?.worktrees ?? []).filter(tree => tree.agentId === selectedAgent.personaId &&
      tree.repository.toLowerCase() === repository && tree.recoveryCandidate && !linkedBranches.has(tree.branch));
  }, [sdkRoom?.worktrees, sdkRoom?.tasks, selectedAgent?.personaId, selectedAgent?.repository?.remote?.fullName]);
  const currentAssignment = sdkRoom?.assignments?.find(assignment => assignment.id === selectedAgent?.assignmentId);
  const displayedMessages = useMemo(() => selectedAgent?.messages.length ? selectedAgent.messages :
    selectedAgent && !selectedAgent.archived ?
      [{ id: `greeting-${selectedAgent.id}`, role: "assistant" as const,
        content: greetingForPersona(agentArt(sdkRoom, selectedAgent)) }] : [],
  [selectedAgent?.messages, selectedAgent?.id, selectedAgent?.archived, sdkRoom]);
  useEffect(() => {
    setProfileEditingId(null);
    if (selectedPersona) setProfileDraft({
      name: selectedPersona.name,
      appearanceId: selectedPersona.appearanceId ?? characterAppearanceFor(selectedPersona.artId).id,
      characterDefinitionId: selectedPersona.characterDefinitionId ?? DEFAULT_CHARACTER_DEFINITION_ID,
      workingStyle: selectedPersona.profile.workingStyle,
      instructions: selectedPersona.profile.instructions ?? "",
      specialties: selectedPersona.profile.specialties.join(", "),
      title: selectedPersona.profile.title,
    });
    setGuidancePreview(null);
  }, [selectedPersona?.id, selected]);
  useEffect(() => {
    setGuidancePreview(null);
  }, [selectedPersona?.updatedAt, selectedAgent?.assignmentId]);
  useEffect(() => {
    setRepoHint(selectedAgent?.accessRequest?.repoHint ?? "");
    setSelectedRepository("");
    setFreshSnapshot(false);
    setEditingRepoHint(!selectedAgent?.accessRequest?.repoHint);
  }, [selectedAgent?.accessRequest?.id]);
  const candidates = selectedAgent?.accessRequest?.candidates ?? [];
  const chosenRepository = candidates.find(item => item.fullName === selectedRepository) ??
    (candidates.length === 1 ? candidates[0] : undefined);
  const cachedSnapshot = sdkRoom?.snapshots?.find(item => item.fullName === chosenRepository?.fullName &&
    item.ref === chosenRepository.defaultBranch);
  const selectedActor = actors.find(actor => actor.key === selected);
  const confirmAgent = sdkRoom?.agents.find(agent => agent.id === confirmAgentId);
  const confirmName = agentName(sdkRoom, confirmAgent);
  const assignmentAgent = sdkRoom?.agents.find(agent => agent.id === assignmentAgentId);
  const lifecycleBusy = (agent: SdkAgent) =>
    !!agent.review || !!agent.accessRequest || ["thinking", "working", "permission"].includes(agent.phase);
  const canStartAssignment = (agent: SdkAgent) => !agent.archived && agent.phase === "idle" && !lifecycleBusy(agent);
  const meetings = [...(sdkRoom?.meetings ?? [])].sort((a, b) => b.createdAt - a.createdAt);
  const focusedHandoff = meetings.find(item => item.id === handoffRoute?.meetingId);
  const currentMeeting = focusedHandoff ?? meetings.find(item => item.id === meetingId) ?? meetings[0];
  const handoffManager = sdkRoom?.agents.find(agent => agent.id === handoffRoute?.managerId && !agent.archived);
  const viewingHandoff = !selected && tab === "meetings" && !!focusedHandoff;
  useLayoutEffect(() => {
    if (viewingHandoff) {
      chatScroll.current?.scrollTo(0, 0);
      handoffHeading.current?.focus({ preventScroll: true });
    }
  }, [viewingHandoff, focusedHandoff?.id]);
  const meetingPreview = currentMeetingPreview(meetingPreviewResult, currentMeeting, sdkRoom?.tasks ?? []);
  const meetingIntegrationReviews = meetingIntegrationReviewProgress(currentMeeting, sdkRoom?.tasks ?? []);
  const meetingPublishError = meetingPublishFailure && currentMeeting?.integrationWorktree &&
    meetingPublishFailure.meetingId === currentMeeting.id &&
    meetingPublishFailure.branch === currentMeeting.integrationWorktree.branch &&
    !currentMeeting.integrationWorktree.pullRequestUrl ? meetingPublishFailure.message : null;
  const hasTeamCode = !!currentMeeting?.integrationWorktree || currentMeeting?.owners.some(owner =>
    owner.task.trim() && owner.repositoryAccess !== "read" && (
      !!currentMeeting.repository || !!owner.outcome?.diff?.branch ||
      sdkRoom?.tasks?.some(task => task.id === owner.taskId && !!task.branch)
    ));
  const singleBranchReview = (meetingPreview?.branches.length ?? currentMeeting?.integrationWorktree?.branchCommits.length) === 1;
  useEffect(() => {
    meetingDraftValues.current = { meetingId: currentMeeting?.id ?? "", summary: meetingSummary,
      owners: meetingOwners, dependencies: meetingDependencies };
  }, [currentMeeting?.id, meetingSummary, meetingOwners, meetingDependencies]);
  const queueMeetingDraftSave = (meeting: ServerMeeting, summary: string,
    ownerDrafts: Record<string, string>, dependencyDrafts: Record<string, string[]>) => {
    const previousTimer = meetingDraftSaveTimers.current.get(meeting.id);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    const serverRevision = meeting.draftPlan?.revision ?? 0;
    const revision = Math.max(meetingDraftRevisions.current.get(meeting.id) ?? 0, serverRevision) + 1;
    meetingDraftRevisions.current.set(meeting.id, revision);
    const owners = meeting.participantIds.flatMap(agentId => {
      const task = ownerDrafts[agentId]?.trim();
      if (!task) return [];
      const dependsOn = (dependencyDrafts[agentId] ?? []).filter(id => id !== agentId &&
        !!ownerDrafts[id]?.trim());
      return [{ agentId, task, ...(dependsOn.length ? { dependsOn } : {}) }];
    });
    setMeetingDraftSave({ meetingId: meeting.id, status: "saving" });
    const timer = window.setTimeout(() => {
      meetingDraftSaveTimers.current.delete(meeting.id);
      void post("meeting-draft-save", { meetingId: meeting.id, revision, summary, owners })
        .then(() => {
          if (meetingDraftRevisions.current.get(meeting.id) === revision) {
            setMeetingDraftSave({ meetingId: meeting.id, status: "saved" });
          }
        })
        .catch(error => {
          if (meetingDraftRevisions.current.get(meeting.id) === revision) {
            setMeetingDraftSave({ meetingId: meeting.id, status: "error" });
            setActionError(error instanceof Error ? error.message : String(error));
          }
        });
    }, 350);
    meetingDraftSaveTimers.current.set(meeting.id, timer);
  };
  useEffect(() => () => {
    for (const timer of meetingDraftSaveTimers.current.values()) window.clearTimeout(timer);
    meetingDraftSaveTimers.current.clear();
  }, []);
  useEffect(() => {
    const draft = currentMeeting?.draftPlan;
    if (!currentMeeting || !draft || hydratedMeetingDraft.current === currentMeeting.id) return;
    hydratedMeetingDraft.current = currentMeeting.id;
    meetingDraftRevisions.current.set(currentMeeting.id, draft.revision);
    setMeetingDraftSave({ meetingId: currentMeeting.id, status: "saved" });
    setMeetingSummary(draft.summary);
    setMeetingOwners(Object.fromEntries(draft.owners.map(owner => [owner.agentId, owner.task])));
    setMeetingDependencies(Object.fromEntries(draft.owners.map(owner => [owner.agentId, owner.dependsOn ?? []])));
  }, [currentMeeting?.id, currentMeeting?.draftPlan]);
  const meetingName = (id: string) => sdkRoom?.personas?.find(persona => persona.id === id)?.name ??
    agentName(sdkRoom, sdkRoom?.agents.find(agent => agent.id === id));
  const meetingReady = (agent: SdkAgent) => isActive(agent) && canStartAssignment(agent);
  const selectedMeetingAgents = meetingParticipants.map(id => sdkRoom?.agents.find(agent => agent.id === id));
  const canCreateMeeting = connected && !meetingBusy && !meetingPlanBusy &&
    !meetings.some(meeting => meeting.status === "open" || meeting.status === "running") &&
    (meetingKind !== "review" || !!meetingSharedText.trim()) &&
    meetingAgenda.trim().length <= 1000 && meetingSharedText.length <= 6000 &&
    meetingParticipants.length >= 2 &&
    meetingParticipants.length <= 4 && selectedMeetingAgents.every(agent => agent && meetingReady(agent)) &&
    !!meetingAgenda.trim() && Number.isInteger(meetingMaxTurns) && meetingMaxTurns >= 1 && meetingMaxTurns <= 8;
  const meetingTurnPending = currentMeeting?.status === "running";
  const handoffKey = currentMeeting ? `${currentMeeting.id}:${currentMeeting.nextIndex}` : "";
  const handoffText = meetingHandoffs[handoffKey]?.trim() ?? "";
  const nextMeetingAgent = currentMeeting?.participantIds[currentMeeting.nextIndex % currentMeeting.participantIds.length];
  const nextMeetingParticipant = sdkRoom?.agents.find(agent => agent.id === nextMeetingAgent);
  const canAdvanceMeeting = connected && !meetingBusy && currentMeeting?.status === "open" &&
    currentMeeting.nextIndex < currentMeeting.maxTurns &&
    (currentMeeting.turns.length === 0 || !!handoffText) &&
    !!nextMeetingParticipant && meetingReady(nextMeetingParticipant);
  const sceneMeeting = meetings.find(item => item.status === "open" || item.status === "running");
  const canPlanCurrentRequestWithTeam = !meetingPlanBusy && !!selectedAgent && !selectedAgent.archived &&
    meetingReady(selectedAgent) && !sceneMeeting && activeAgents.filter(meetingReady).length >= 2;
  const selectedTeam = sdkRoom?.personas?.find(persona => persona.id === selectedAgent?.personaId)?.teamMemberIds;
  const hasAutomaticDelegates = !!selectedAgent && hasAvailableTeamDelegate(selectedAgent.id, selectedTeam,
    activeAgents.filter(meetingReady).map(agent => agent.id));
  const recommendTeamMates = (request: string) => {
    if (!sdkRoom || !selectedAgent) return [];
    const workstreams = requestedWorkstreams(request);
    const personaFor = (agent: SdkAgent) => sdkRoom.personas?.find(item => item.id === agent.personaId);
    const selectedPersona = personaFor(selectedAgent);
    const selectedRole = [selectedPersona?.profile.title, ...(selectedPersona?.profile.specialties ?? [])]
      .filter(Boolean).join(" ");
    const uncoveredWorkstreams = workstreams.filter(stream => !stream.fit.test(selectedRole));
    const available = meetingRecommendationCandidates(activeAgents.filter(meetingReady), selectedAgent.id, selectedTeam)
      .map(agent => {
        const persona = personaFor(agent);
        const role = [persona?.profile.title, ...(persona?.profile.specialties ?? [])].filter(Boolean).join(" ");
        const matches = workstreams.filter(stream => stream.fit.test(role));
        return { agent, role, matches };
      });
    const recommended: { agent: SdkAgent; match?: typeof teamWorkstreams[number] }[] = [];
    const targetCount = Math.min(3, Math.max(1, uncoveredWorkstreams.length));
    for (const workstream of uncoveredWorkstreams) {
      const candidateIndex = available
        .map((candidate, index) => ({ candidate, index }))
        .filter(({ candidate }) => candidate.matches.some(match => match.label === workstream.label))
        // Prefer a focused specialist for this area so broad generalists remain
        // available to cover another uncovered workstream.
        .sort((left, right) => left.candidate.matches.length - right.candidate.matches.length ||
          (left.candidate.agent.deskIndex ?? 0) - (right.candidate.agent.deskIndex ?? 0))[0]?.index;
      if (candidateIndex === undefined || recommended.length >= targetCount) continue;
      const [candidate] = available.splice(candidateIndex, 1);
      recommended.push({ agent: candidate.agent, match: workstream });
    }
    while (recommended.length < targetCount && available.length) {
      const candidate = available
        .map((item, index) => ({ item, index }))
        .sort((left, right) => right.item.matches.length - left.item.matches.length ||
          (left.item.agent.deskIndex ?? 0) - (right.item.agent.deskIndex ?? 0))[0];
      if (!candidate) break;
      const [item] = available.splice(candidate.index, 1);
      recommended.push({ agent: item.agent, match: item.matches[0] });
    }
    return recommended;
  };
  const planCurrentRequestWithTeam = (request: string, sourceTask?: AgentTask) => {
    if (!canPlanCurrentRequestWithTeam || !selectedAgent) return;
    const recommended = recommendTeamMates(request);
    const participantIds = [selectedAgent.id, ...recommended.map(item => item.agent.id)];
    preparedMeetingDraftRef.current = true;
    preparedMeetingSourceTaskIdRef.current = sourceTask?.id;
    const continuation = "Continue from the saved branch and checkpoint. Do not repeat completed work; identify and handle only remaining work.";
    const evidence = sourceTask ? [
      `Original request: ${sourceTask.goal.slice(0, 3000)}`,
      sourceTask.checkpoint?.summary && `Completed work checkpoint: ${sourceTask.checkpoint.summary.slice(0, 700)}`,
      sourceTask.branch && `Working branch: ${sourceTask.branch}`,
      sourceTask.diffSnapshot?.files.length && `Changes already made: ${sourceTask.diffSnapshot.files.slice(0, 16).map(file =>
        `${file.status} ${file.path} (+${file.additions}/−${file.deletions})`).join(", ")}`,
      sourceTask.verifications?.length && `Checks already run: ${sourceTask.verifications.slice(0, 3).map(check =>
        `${check.result}: ${check.summary.slice(0, 250)}`).join("; ")}`,
    ].filter(Boolean).join("\n") : request;
    const continuationContext = sourceTask ? `${evidence.slice(0, 6000 - continuation.length - 2).trimEnd()}\n\n${continuation}` : evidence.slice(0, 6000);
    const contextWasShortened = sourceTask
      ? sourceTask.goal.length > 3000 || (sourceTask.diffSnapshot?.files.length ?? 0) > 16 ||
        (sourceTask.verifications?.length ?? 0) > 3 || evidence.length + continuation.length + 2 > 6000
      : request.length > 6000;
    const sharedExcerpt = continuationContext;
    setMeetingKind("meeting");
    setMeetingParticipants(participantIds);
    setMeetingAgenda(sourceTask ? "Continue the completed task with a team" : "Work together on this request");
    setMeetingSharedText(sharedExcerpt);
    setMeetingSummary(sourceTask ? "Continue from the completed agent's saved work and plan the remaining work." : "Plan based on the user's request.");
    setMeetingRepository("");
    setMeetingId("");
    setMeetingDraftNotice(contextWasShortened
      ? "The task context was shortened to fit the sharing limit. Its continuation instructions and key evidence are included. Review it before creating the handoff; nothing has been sent to the team yet."
      : recommended.length
        ? `${recommended.map(item => meetingName(item.agent.id)).join(", ")} ${recommended.length === 1 ? "is" : "are"} suggested${recommended.some(item => item.match) ? ` for ${recommended.filter(item => item.match).map(item => `${meetingName(item.agent.id)} · ${item.match!.label}`).join(", ")}` : " as available teammates"}. Review the team and shared request, then create a plan. Nothing starts until you finish the handoff.`
        : "Only this request is prefilled for sharing. Review or edit it, choose teammates, then create a plan. You can edit the suggested tasks before any work starts.");
    unfocusActor();
    setTab("meetings");
    setPanelOpen(true);
  };
  const createMeeting = async () => {
    if (!canCreateMeeting) return;
    const keepPreparedRequestSummary = preparedMeetingDraftRef.current;
    const existing = new Set((sdkRoom?.meetings ?? []).map(item => item.id));
    const next = await meetingAction("meeting-create", {
      kind: meetingKind, participantIds: meetingParticipants, agenda: meetingAgenda.trim(),
      sharedText: meetingSharedText.trim(), ...(meetingRepository.trim() ? { repository: meetingRepository.trim() } : {}),
      maxTurns: meetingMaxTurns, ...(preparedMeetingSourceTaskIdRef.current ? { sourceTaskId: preparedMeetingSourceTaskIdRef.current } : {}),
    });
    if (next) {
      const created = next.meetings?.find(item => !existing.has(item.id));
      if (created) {
        setMeetingId(created.id);
        // The form state below is authoritative until the first saved-draft
        // event returns; don't hydrate it from that echo and clobber typing.
        hydratedMeetingDraft.current = created.id;
        queueMeetingDraftSave(created, keepPreparedRequestSummary ? meetingSummary : "", {}, {});
        if (keepPreparedRequestSummary) void suggestMeetingPlan(created, true);
      }
      setMeetingParticipants([]);
      setMeetingAgenda("");
      setMeetingSharedText("");
      setMeetingRepository("");
      if (!keepPreparedRequestSummary) setMeetingSummary("");
      preparedMeetingDraftRef.current = false;
      preparedMeetingSourceTaskIdRef.current = undefined;
      setMeetingOwners({});
      setMeetingDependencies({});
      setMeetingDraftNotice(keepPreparedRequestSummary && created
        ? "Team selected. Preparing an editable plan from the request; no work starts until you finish the handoff."
        : "");
    }
  };
  const selectMeeting = (meeting: Meeting) => {
    // Plan suggestions update the currently displayed owner/dependency draft.
    // Keep that draft attached to its handoff until the request settles; otherwise
    // a late response could be merged into a different handoff's form.
    if (meetingPlanBusy) return;
    setMeetingId(meeting.id);
    setMeetingPreview(current => current?.meetingId === meeting.id ? current : null);
    const owners = meeting.draftPlan?.owners ?? meeting.owners;
    setMeetingSummary(meeting.draftPlan?.summary ?? meeting.summary);
    setMeetingOwners(Object.fromEntries(owners.map(owner => [owner.agentId, owner.task])));
    setMeetingDependencies(Object.fromEntries(owners.map(owner => [owner.agentId, owner.dependsOn ?? []])));
    hydratedMeetingDraft.current = meeting.id;
    if (meeting.draftPlan) meetingDraftRevisions.current.set(meeting.id, meeting.draftPlan.revision);
    setMeetingDraftSave(meeting.draftPlan ? { meetingId: meeting.id, status: "saved" } : null);
    setMeetingDraftNotice("");
  };
  const openTeamHandoff = (meeting: Meeting, managerId?: string) => {
    if (meetingPlanBusy) return;
    closeCanvasImmediately();
    unfocusActor();
    if (meetingId !== meeting.id) selectMeeting(meeting);
    setHandoffRoute({ meetingId: meeting.id, managerId });
    setTab("meetings");
    setPanelOpen(true);
  };
  const openTeamOwner = (managerId: string, update: TeamOwnerUpdate, meeting: Meeting) => {
    const room = roomRef.current;
    const owner = room?.agents.find(agent => agent.id === update.agentId);
    const review = update.reviewTask;
    const work = review ?? update.revisionTask;
    if (!owner || !isActive(owner) || (work &&
      !writableProjectsForAgent(room, owner).has(work.repository.toLowerCase()))) {
      openTeamHandoff(meeting, managerId);
      return;
    }
    if (work) {
      reviewWorkItem({ sessionId: owner.sessionId, ...work });
      if (review) setTaskReviewId(review.taskId);
    } else {
      selectActor(owner.sessionId);
      if (update.recoveryTaskId) window.setTimeout(() => openRecoveredTask(update.recoveryTaskId), 0);
      else if (update.taskId) focusTaskInConversation(update.taskId);
    }
    if (owner.id !== managerId) setTeamDrilldown({ managerId, teammateId: owner.id });
  };
  const draftMeetingTasks = () => {
    if (!currentMeeting) return;
    const participants = currentMeeting.participantIds.map(id => ({
      id, name: meetingName(id),
    }));
    const items = explicitMeetingActionItems([
      meetingSummary,
      ...currentMeeting.turns.map(turn => turn.response),
    ], participants);
    const availableOwners = participants.map(participant => participant.id)
      .filter(agentId => !meetingOwners[agentId]?.trim());
    if (!items.length) {
      setMeetingDraftNotice("Add a Next steps or Action items section, or label an item with an agent’s name, then draft again.");
      return;
    }
    const drafts = new Map<string, string[]>();
    const draftedDependencies = new Map<string, Set<string>>();
    for (const item of items) {
      const agentId = item.agentId
        ? item.agentId
        : availableOwners.find(candidate => !meetingOwners[candidate]?.trim() && !drafts.has(candidate));
      if (!agentId) continue;
      const assigned = drafts.get(agentId) ?? [];
      if (!assigned.some(task => task.toLocaleLowerCase() === item.task.toLocaleLowerCase())) assigned.push(item.task);
      drafts.set(agentId, assigned);
      if (item.dependsOnAgentId && item.dependsOnAgentId !== agentId) {
        const dependencies = draftedDependencies.get(agentId) ?? new Set<string>();
        dependencies.add(item.dependsOnAgentId);
        draftedDependencies.set(agentId, dependencies);
      }
    }
    const nextOwners = { ...meetingOwners };
    for (const [agentId, tasks] of drafts) {
      const existing = nextOwners[agentId]?.trim() ?? "";
      const additions = tasks.filter(task => !existing.toLocaleLowerCase().includes(task.toLocaleLowerCase()));
      if (additions.length) nextOwners[agentId] = [existing, ...additions.map(task => `- ${task}`)].filter(Boolean).join("\n");
    }
    setMeetingOwners(nextOwners);
    let ignoredDependencyCount = 0;
    if (draftedDependencies.size) {
      const next = Object.fromEntries(Object.entries(meetingDependencies).map(([agentId, values]) =>
        [agentId, [...values]]));
      for (const [agentId, dependencies] of draftedDependencies) {
        const current = [...(next[agentId] ?? [])];
        for (const dependencyId of dependencies) {
          if (current.includes(dependencyId)) continue;
          if (createsMeetingDependencyCycle(next, agentId, dependencyId)) {
            ignoredDependencyCount++;
            continue;
          }
          current.push(dependencyId);
        }
        next[agentId] = current;
      }
      setMeetingDependencies(next);
      queueMeetingDraftSave(currentMeeting, meetingSummary, nextOwners, next);
    } else {
      queueMeetingDraftSave(currentMeeting, meetingSummary, nextOwners, meetingDependencies);
    }
    const draftedCount = [...drafts.values()].reduce((count, tasks) => count + tasks.length, 0);
    setMeetingDraftNotice(`Drafted ${draftedCount} action item${draftedCount === 1 ? "" : "s"} across ${drafts.size} agent${drafts.size === 1 ? "" : "s"}. Review the briefs and set any dependencies before starting.` +
      (draftedCount < items.length ? ` ${items.length - draftedCount} item${items.length - draftedCount === 1 ? "" : "s"} could not be assigned; add another participant or assign it manually.` : "") +
      (ignoredDependencyCount ? ` ${ignoredDependencyCount} dependency link${ignoredDependencyCount === 1 ? " was" : "s were"} skipped because it would create a cycle.` : ""));
  };
  const suggestMeetingPlan = async (targetMeeting = currentMeeting, creatingPlan = false) => {
    if (!targetMeeting || meetingPlanBusy) return;
    setMeetingPlanBusy(true);
    setMeetingDraftNotice(creatingPlan
      ? "Preparing an editable plan from the shared request. No work starts until you finish the handoff."
      : "");
    setActionError("");
    try {
      const response = await apiFetch("/api/meeting-draft-plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: targetMeeting.id }),
      });
      const data = await response.json() as { tasks?: { agentId: string; task: string; criteria: string[]; dependsOn: string[] }[]; error?: string };
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
      const participantIds = new Set(targetMeeting.participantIds);
      const tasks = (data.tasks ?? []).filter(item => participantIds.has(item.agentId) && item.task.trim());
      if (!tasks.length) throw new Error("The model returned no usable tasks. Try drafting from action items instead.");
      const byOwner = new Map<string, string[]>();
      const dependencies = new Map<string, Set<string>>();
      for (const item of tasks) {
        const brief = [item.task.trim(), ...item.criteria.map(check => check.trim()).filter(Boolean).map(check => `- [ ] ${check}`)].join("\n");
        const current = byOwner.get(item.agentId) ?? [];
        current.push(brief);
        byOwner.set(item.agentId, current);
        for (const dependencyId of item.dependsOn) {
          if (participantIds.has(dependencyId) && dependencyId !== item.agentId) {
            const currentDependencies = dependencies.get(item.agentId) ?? new Set<string>();
            currentDependencies.add(dependencyId);
            dependencies.set(item.agentId, currentDependencies);
          }
        }
      }
      const latestDraft = meetingDraftValues.current;
      if (latestDraft.meetingId !== targetMeeting.id) {
        throw new Error("The selected handoff changed while the plan was being prepared. Draft again from the current handoff.");
      }
      const nextOwners = { ...latestDraft.owners };
      for (const [agentId, briefs] of byOwner) {
        const existing = nextOwners[agentId]?.trim() ?? "";
        const additions = briefs.filter(brief => !existing.toLocaleLowerCase().includes(brief.toLocaleLowerCase()));
        if (additions.length) nextOwners[agentId] = [existing, ...additions].filter(Boolean).join("\n\n");
      }
      setMeetingOwners(nextOwners);
      let skippedDependencies = 0;
      const nextDependencies = Object.fromEntries(Object.entries(latestDraft.dependencies).map(([agentId, values]) =>
        [agentId, [...values]]));
      for (const [agentId, proposed] of dependencies) {
        const values = nextDependencies[agentId] ?? [];
        for (const dependencyId of proposed) {
          if (values.includes(dependencyId)) continue;
          if (createsMeetingDependencyCycle(nextDependencies, agentId, dependencyId)) { skippedDependencies++; continue; }
          values.push(dependencyId);
        }
        nextDependencies[agentId] = values;
      }
      setMeetingDependencies(nextDependencies);
      queueMeetingDraftSave(targetMeeting, latestDraft.summary, nextOwners, nextDependencies);
      const ownersCount = byOwner.size;
      setMeetingDraftNotice(`Suggested ${tasks.length} task${tasks.length === 1 ? "" : "s"} for ${ownersCount} agent${ownersCount === 1 ? "" : "s"}. Review and edit every brief before finishing the handoff; nothing has started.` +
        (skippedDependencies ? ` ${skippedDependencies} dependency link${skippedDependencies === 1 ? " was" : "s were"} skipped because it would create a cycle.` : ""));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      // A late request should never write an error into a different handoff's form.
      if (meetingDraftValues.current.meetingId === targetMeeting.id) {
        setMeetingDraftNotice(`Couldn’t suggest a plan: ${reason} You can retry, or draft tasks from written action items instead.`);
      }
    } finally {
      setMeetingPlanBusy(false);
    }
  };
  const finishMeeting = async () => {
    if (!currentMeeting || !meetingSummary.trim()) return;
    const pendingSave = meetingDraftSaveTimers.current.get(currentMeeting.id);
    if (pendingSave !== undefined) window.clearTimeout(pendingSave);
    meetingDraftSaveTimers.current.delete(currentMeeting.id);
    await meetingAction("meeting-finish", {
      meetingId: currentMeeting.id, summary: meetingSummary.trim(),
      owners: currentMeeting.participantIds.flatMap(agentId => {
        const task = meetingOwners[agentId]?.trim();
        if (!task) return [];
        const dependsOn = (meetingDependencies[agentId] ?? []).filter(dependencyId =>
          !!meetingOwners[dependencyId]?.trim());
        return [{ agentId, task, ...(dependsOn.length ? { dependsOn } : {}) }];
      }),
    });
  };
  const startMeetingFollowUps = async () => {
    if (!currentMeeting || meetingBusy) return;
    await meetingAction("meeting-start-followups", { meetingId: currentMeeting.id, onlyUnapproved: true });
  };
  const retryTeamOwner = async (meetingId: string, agentId: string, taskId: string | null) => {
    if (meetingBusy || !connected) return;
    setRetryingTeamOwner(`${meetingId}:${agentId}`);
    try { await meetingAction("meeting-followup-retry", { meetingId, agentId, taskId }); }
    finally { setRetryingTeamOwner(null); }
  };
  const reconnectTeamOwner = async (agentId: string) => {
    if (!connected || recoveryRetryingId) return;
    setRecoveryRetryingId(agentId);
    try { await act("retry", { agentId }); }
    finally { setRecoveryRetryingId(null); }
  };
  const advanceMeeting = async () => {
    if (!currentMeeting || !canAdvanceMeeting) return;
    const id = currentMeeting.id;
    const key = handoffKey;
    const storageKey = `happymachines:meeting-turn:${key}`;
    let requestId = meetingTurnRequestIds.current.get(key);
    if (!requestId) {
      try { requestId = sessionStorage.getItem(storageKey) ?? undefined; } catch { /* private browsing may block storage */ }
    }
    requestId ??= crypto.randomUUID();
    meetingTurnRequestIds.current.set(key, requestId);
    try { sessionStorage.setItem(storageKey, requestId); } catch { /* in-memory retry remains available */ }
    const next = await meetingAction("meeting-advance", {
      meetingId: id, requestId, ...(handoffText ? { handoffText } : {}),
    });
    if (next) {
      meetingTurnRequestIds.current.delete(key);
      try { sessionStorage.removeItem(storageKey); } catch { /* storage is optional */ }
      setMeetingHandoffs(handoffs => ({ ...handoffs, [key]: "" }));
    }
  };
  const startProfileEdit = (persona: AgentPersona) => {
    if (selectedAgent?.personaId === persona.id && !settingsOpen) {
      restoreChatScroll.current = chatScroll.current?.scrollTop ?? 0;
      followTail.current = false;
    }
    setProfileDraft({
      name: persona.name, appearanceId: persona.appearanceId ?? characterAppearanceFor(persona.artId).id,
      characterDefinitionId: persona.characterDefinitionId ?? DEFAULT_CHARACTER_DEFINITION_ID,
      workingStyle: persona.profile.workingStyle,
      instructions: persona.profile.instructions ?? "",
      specialties: persona.profile.specialties.join(", "), title: persona.profile.title,
    });
    setProfileEditingId(persona.id);
  };
  const saveProfile = async (persona: AgentPersona): Promise<boolean> => {
    followTail.current = false;
    setProfileBusy(true);
    try {
      const saved = await act("persona-profile", {
        personaId: persona.id, name: profileDraft.name.trim(),
        artId: characterAppearanceIndexById(profileDraft.appearanceId), appearanceId: profileDraft.appearanceId,
        characterDefinitionId: profileDraft.characterDefinitionId,
        workingStyle: profileDraft.workingStyle.trim(), specialties: profileDraft.specialties
          .split(/[,\n]/).map(item => item.trim()).filter(Boolean),
        instructions: profileDraft.instructions.trim(), title: profileDraft.title.trim(), rank: persona.profile.rank,
      });
      if (saved) {
        if (selectedAgent?.personaId === persona.id && persona.setupCompleted !== false) returnAgentFocus.current = "edit";
        setProfileEditingId(null);
      }
      return saved;
    } finally {
      setProfileBusy(false);
    }
  };
  const finishSetup = async (persona: AgentPersona) => {
    if (!profileDraft.workingStyle.trim() && !profileDraft.instructions.trim()) return;
    if (await saveProfile(persona)) await act("persona-setup-complete", { personaId: persona.id });
  };
  const loadGuidance = async (persona: AgentPersona) => {
    setGuidanceLoading(true);
    setGuidancePreview(null);
    try {
      const response = await apiFetch(`/api/persona-guidance?personaId=${encodeURIComponent(persona.id)}`);
      const result: { next?: string; current?: string | null; error?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || `Guidance preview failed (${response.status})`);
      if (typeof result.next !== "string") throw new Error("Invalid guidance preview response.");
      setGuidancePreview({ next: result.next, current: result.current ?? null });
    } catch (error) {
      setActionError(`Guidance preview unavailable: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setGuidanceLoading(false);
    }
  };
  const profileEditor = (persona: AgentPersona) => {
    const currentCharacterDefinitionId = effectiveAgentCharacterDefinitionId(persona);
    const reservedCharacterDefinitions = reservedAgentCharacterDefinitionIds(
      (sdkRoom?.personas ?? []).filter(other => other.id !== persona.id));
    const identityInUse = (characterDefinitionId: string, appearanceId: string) => {
      const effectiveId = effectiveAgentCharacterDefinitionId({ characterDefinitionId, appearanceId });
      return effectiveId !== currentCharacterDefinitionId && reservedCharacterDefinitions.has(effectiveId);
    };
    return <form className="persona-form" onSubmit={event => {
      event.preventDefault();
      void saveProfile(persona);
    }}>
    <label>Name <Input required maxLength={80} value={profileDraft.name}
      onChange={event => setProfileDraft({ ...profileDraft, name: event.target.value })} /></label>
    <label>Working style <Textarea rows={3} value={profileDraft.workingStyle}
      onChange={event => setProfileDraft({ ...profileDraft, workingStyle: event.target.value })} /></label>
    <label>Instructions for future assignments <Textarea rows={3} maxLength={600} value={profileDraft.instructions}
      placeholder="How should this agent approach work?"
      onChange={event => setProfileDraft({ ...profileDraft, instructions: event.target.value })} /></label>
    <Disclosure.Root className="profile-extras">
      <Disclosure.Trigger className="overview-disclosure">More profile details</Disclosure.Trigger>
      <Disclosure.Panel className="ui-disclosure-panel profile-extras-panel">
        <label>Appearance <Select value={profileDraft.appearanceId} onValueChange={appearanceId => {
          if (appearanceId) setProfileDraft({ ...profileDraft, appearanceId });
        }}>
          <SelectTrigger size="sm" aria-label="Agent appearance"><SelectValue /></SelectTrigger>
          <SelectContent>{COWORKER_APPEARANCES.map(appearance => <SelectItem key={appearance.id} value={appearance.id}
            disabled={identityInUse(profileDraft.characterDefinitionId, appearance.id)}>
            {appearanceName(appearance.id)}
          </SelectItem>)}</SelectContent>
        </Select></label>
        {CHARACTER_DEFINITIONS.length > 1 && <label>Character style <Select value={profileDraft.characterDefinitionId}
          onValueChange={characterDefinitionId => {
            if (characterDefinitionId) setProfileDraft({ ...profileDraft, characterDefinitionId });
          }}>
            <SelectTrigger size="sm" aria-label="Character style"><SelectValue /></SelectTrigger>
            <SelectContent>{CHARACTER_DEFINITIONS.map(definition => {
              const reserved = isSelectableAgentCharacterDefinition(definition.id) &&
                reservedCharacterDefinitions.has(definition.id);
              const unavailable = identityInUse(definition.id, profileDraft.appearanceId);
              return <SelectItem key={definition.id} value={definition.id}
                disabled={unavailable}>
                {appearanceName(definition.id)}{definition.staticFallback ? " · standing only" : ""}
                {reserved || unavailable ? " · in use" : ""}
              </SelectItem>;
            })}</SelectContent>
          </Select>
          <small>Authored identities are unique and stay reserved while an agent is archived.</small>
        </label>}
        <label>Title <Input maxLength={1000} value={profileDraft.title}
          onChange={event => setProfileDraft({ ...profileDraft, title: event.target.value })} /></label>
        <label>Specialties (comma-separated) <Input value={profileDraft.specialties}
          onChange={event => setProfileDraft({ ...profileDraft, specialties: event.target.value })} /></label>
      </Disclosure.Panel>
    </Disclosure.Root>
    <div className="persona-actions">
      <AppButton type="button" disabled={profileBusy} onClick={() => {
        if (persona.setupCompleted === false) backToActivity();
        else setProfileEditingId(null);
      }}>{persona.setupCompleted === false ? "Set up later" : "Cancel"}</AppButton>
      <AppButton type="submit" disabled={profileBusy || !profileDraft.name.trim()}>Save profile</AppButton>
      {persona.setupCompleted === false && <AppButton type="button" className="setup-finish"
        disabled={profileBusy || selectedAgent?.archived || !profileDraft.name.trim() ||
          (!profileDraft.workingStyle.trim() && !profileDraft.instructions.trim())}
        onClick={() => void finishSetup(persona)}>Save & start chat</AppButton>}
    </div>
    </form>;
  };
  const addNote = async (persona: AgentPersona) => {
    const note = noteDrafts[persona.id];
    if (!note?.text.trim() || !note.provenance.trim()) return;
    followTail.current = false;
    setProfileBusy(true);
    try {
      if (await act("persona-memory", {
        personaId: persona.id, text: note.text.trim(), provenance: note.provenance.trim(),
      })) setNoteDrafts(drafts => {
        const next = { ...drafts };
        delete next[persona.id];
        return next;
      });
    } finally {
      setProfileBusy(false);
    }
  };
  const personaNotes = (persona: AgentPersona) => {
    const note = noteDrafts[persona.id] ?? { text: "", provenance: "" };
    return <div className="persona-notes panel-section">
    <h4>Curated notes</h4>
    {!persona.memories.length && <p>No approved notes yet.</p>}
    <ul>{persona.memories.map(memory => <li key={memory.id}>
      <span>{memory.text}</span>
      <small>Source: {memory.provenance} · {new Date(memory.approvedAt).toLocaleDateString()}</small>
      <AppButton type="button" disabled={profileBusy} aria-label={`Remove note: ${memory.text}`}
        onClick={() => {
          if (window.confirm("Remove this curated note?")) {
            followTail.current = false;
            setProfileBusy(true);
            void act("persona-memory-remove", { personaId: persona.id, memoryId: memory.id })
              .finally(() => setProfileBusy(false));
          }
        }}>Remove note</AppButton>
    </li>)}</ul>
    <form className="persona-form" onSubmit={event => {
      event.preventDefault();
      void addNote(persona);
    }}>
      <label>New curated note <Textarea required rows={2} maxLength={500} value={note.text}
        onChange={event => setNoteDrafts(drafts => ({
          ...drafts, [persona.id]: { ...note, text: event.target.value },
        }))} /></label>
      <label>Provenance (where this came from) <Input required maxLength={160} value={note.provenance}
        onChange={event => setNoteDrafts(drafts => ({
          ...drafts, [persona.id]: { ...note, provenance: event.target.value },
        }))} /></label>
      <AppButton type="submit" disabled={profileBusy || !note.text.trim() || !note.provenance.trim()}>Add note</AppButton>
    </form>
  </div>;
  };
  const personaCareer = (persona: AgentPersona) => {
    const earned = career.xp.get(persona.id) ?? 0;
    const level = career.ranks.get(persona.id) ?? 0;
    const candidates = [
      ...(sdkRoom?.assignments ?? []).filter(item => item.personaId === persona.id && assignmentEvidence(item))
        .map(item => ({ source: "assignment" as const, sourceId: item.id, label: item.outcome || "Completed assignment" })),
      ...(sdkRoom?.meetings ?? []).filter(item => reviewEvidence(item, persona.id))
        .map(item => ({ source: "review" as const, sourceId: item.id, label: `Review: ${item.agenda}` })),
    ].filter(item => !career.rewards.has(`${item.source}:${item.sourceId}:${item.source === "review" ? persona.id : ""}`) &&
      (item.source !== "assignment" || !career.rewards.has(`pr-assignment:${item.sourceId}`)));
    const evidence = rewardEvents.filter(event => event.personaId === persona.id);
    const verifiedObjectives = (sdkRoom?.assignments ?? []).filter(item => item.personaId === persona.id)
      .flatMap(assignment => assignment.verifiedObjectives ?? [])
      .sort((a, b) => b.verifiedAt - a.verifiedAt);
    const handoffHistory = acceptedHandoffHistory(sdkRoom?.meetings ?? [], persona.id);
    return <section className="career-panel panel-section" aria-label={`${persona.name} career`}>
      <h4>Career · {RANKS[level].name}</h4>
      <p>{earned} XP · {level + 1 < RANKS.length ?
        `${RANKS[level + 1].xp - earned} XP to ${RANKS[level + 1].name}` : "Highest level eligible"}</p>
      <div className="career-meter" role="progressbar" aria-label="Career XP" aria-valuenow={earned}
        aria-valuemin={0} aria-valuemax={RANKS.at(-1)!.xp}><span style={{ width: `${Math.min(100, earned / RANKS.at(-1)!.xp * 100)}%` }} /></div>
      <p>Earned specialties: {[...career.specialties.get(persona.id) ?? []]
        .map(([name, points]) => `${name} ${points} XP`).join(" · ") || "None yet"}</p>
      {verifiedObjectives.length > 0 && <>
        <h4>Human-verified objectives</h4>
        <p>Verification records do not award XP. Objective excerpts are limited to 500 characters.</p>
        <ul>{verifiedObjectives.map(record => <li key={record.workItemId}>
          <strong>{record.goal}</strong>
          <span>{record.evidence} · {new Date(record.verifiedAt).toLocaleString()}</span>
          <small>Assignment: {record.assignmentId} · Objective: {record.workItemId} · Task: {record.taskId}</small>
        </li>)}</ul>
      </>}
      <Disclosure.Root>
        <Disclosure.Trigger className="overview-disclosure">Human-accepted handoffs</Disclosure.Trigger>
        <Disclosure.Panel className="ui-disclosure-panel">
          <p>Accepted reviews from retained handoffs, current at the last saved branch snapshot, not a live check.
            This history awards no XP or credits and does not change access.</p>
          {!handoffHistory.total ? <p>No eligible retained handoffs.</p> : <>
            {handoffHistory.total > handoffHistory.records.length &&
              <p>Showing the {handoffHistory.records.length} most recently reviewed of {handoffHistory.total} retained handoffs.</p>}
            <ul>{handoffHistory.records.map(record => <li key={record.taskId}>
              <strong>{record.task}</strong>
              <span>Accepted {new Date(record.reviewedAt).toLocaleString()}{record.note && ` · ${record.note}`}</span>
              <small>Meeting: {record.meetingId} · Task: {record.taskId}
                {record.assignmentId && ` · Assignment: ${record.assignmentId}`}</small>
            </li>)}</ul>
          </>}
        </Disclosure.Panel>
      </Disclosure.Root>
      {level + 1 < RANKS.length && earned >= RANKS[level + 1].xp &&
        <AppButton type="button" onClick={() => {
          if (window.confirm(`Promote ${persona.name} to ${RANKS[level + 1].name}? Cosmetic title only; no permissions change.`)) {
            void act("promotion", { personaId: persona.id, rank: level + 1, confirmed: true });
          }
        }}>Confirm promotion to {RANKS[level + 1].name}</AppButton>}
      <h4>Outcome evidence</h4>
      {!evidence.length && <p>No confirmed outcomes yet. Existing completion labels do not award XP.</p>}
      <ul>{evidence.map(event => <li key={event.id}>
        <strong>{event.source === "review" ? "Review" : event.source === "merged-pr" ? "Merged PR" : "Assignment"} · {event.specialty} · +{event.xp} XP</strong>
        <span>{event.evidence} · {new Date(event.at).toLocaleString()}</span>
        <small>Source ID: {event.sourceId}{event.verifiedPr && ` · merge ${event.verifiedPr.mergeSha.slice(0, 12)}`}</small>
      </li>)}</ul>
      {candidates.length > 0 && <div className="career-candidates">
        <h4>Confirm completed work</h4>
        <p>Only you can confirm an outcome. A prompt/response or completed review is required;
          a completion label alone is not evidence. Maximum three rewards per persona per UTC day.</p>
        {candidates.map(item => <AppButton type="button" key={`${item.source}:${item.sourceId}`}
          onClick={() => {
            setOutcomeTarget({ source: item.source, sourceId: item.sourceId, personaId: persona.id });
            setOutcomeEvidence(""); setOutcomeConfirmed(false);
            setOutcomeSpecialty(item.source === "review" ? "Review" : "Engineering");
          }}>Review {item.label}…</AppButton>)}
      </div>}
    </section>;
  };
  const projectChooser = (persona?: AgentPersona) => <div className="project-chooser">
    <AppButton type="button" className="project-chooser-toggle" aria-expanded={projectChooserOpen}
      onClick={() => setProjectChooserOpen(open => !open)}>
      {persona ? "Select GitHub Repos" : "Assign projects globally"}</AppButton>
    {projectChooserOpen && <div className="project-chooser-content">
      <p>Find a repository on GitHub, then choose it to add it {persona ? "to this agent" : "to the office"}.</p>
      <form className="project-lookup" onSubmit={event => { event.preventDefault(); void lookupProject(); }}>
        <label>Repository name or owner/repo <Input value={projectHint} placeholder="owner/repo"
          maxLength={150} onChange={event => {
            setProjectHint(event.target.value); setProjectCandidates([]); setProjectCandidate("");
          }} /></label>
        <AppButton type="submit" disabled={!connected || !projectHint.trim() || projectLookingUp}>
          {projectLookingUp ? "Looking up…" : "Find on GitHub"}</AppButton>
      </form>
      {projectCandidates.length > 0 && <div className="project-confirm">
        <SelectField label="Verified repository" value={projectCandidate} onValueChange={setProjectCandidate}
          options={[
            ...(projectCandidates.length > 1 ? [{ value: "", label: "Select owner/repo…" }] : []),
            ...projectCandidates.map(candidate => ({
              value: candidate.fullName,
              label: candidate.fullName,
            })),
          ]} />
      <SelectField label={persona ? "Access for this agent" : "Access for all agents"} value={projectAccessChoice}
          onValueChange={setProjectAccessChoice} options={[
            { value: "read", label: "Read access" },
            { value: "write", label: "Edit access" },
          ]} />
        <AppButton type="button" disabled={!connected || !projectCandidate || projectSaving}
          onClick={() => void (async () => {
            const repository = projectCandidates.find(item => item.fullName === projectCandidate);
            if (!repository) { setActionError("Select a verified repository."); return; }
            setProjectSaving(true);
            try {
              const exists = sdkRoom?.projects?.find(item =>
                item.repository.fullName.toLowerCase() === repository.fullName.toLowerCase());
              if (!exists && !await act("project-policy", { repository,
                sharedRead: !persona && projectAccessChoice === "read",
                sharedWrite: !persona && projectAccessChoice === "write" })) return;
              if (exists && !persona && !await act("project-access", {
                fullName: repository.fullName, access: projectAccessChoice === "write" ? "edit" : "read",
              })) return;
              if (persona && !await act("persona-project", {
                personaId: persona.id, fullName: repository.fullName, choice: projectAccessChoice,
              })) return;
              if (projectAccessChoice === "write" && selectedAgent && !selectedAgent.archived &&
                selectedAgent.phase === "idle" && (!persona || selectedAgent.personaId === persona.id)) {
                if (!await act("project-worktree", { agentId: selectedAgent.id, fullName: repository.fullName })) return;
              }
              setProjectCandidates([]); setProjectCandidate(""); setProjectHint(""); setProjectChooserOpen(false);
            } finally { setProjectSaving(false); }
          })()}>{projectSaving ? "Saving…" : persona ? "Assign to agent" :
            sdkRoom?.projects?.some(item => item.repository.fullName.toLowerCase() === projectCandidate.toLowerCase()) ?
              "Save access" : "Add project"}</AppButton>
      </div>}
      <p className="project-edit-notice">Edit access lets the agent make and share code changes for this repository.</p>
    </div>}
  </div>;
  const personaProjects = (persona: AgentPersona) => <div className="persona-projects panel-section">
    <h4>Assign projects</h4>
    <p>Choose Read or Edit access for each repository. Removing a repository turns off access for this agent.</p>
    {projectChooser(persona)}
    {!sdkRoom?.projects?.length && <p>No verified repositories yet.</p>}
    <ul className="persona-project-list">{effectiveProjectAccess(sdkRoom?.projects ?? [], persona.repositoryPolicies,
        sdkRoom?.agents.find(agent => agent.personaId === persona.id)?.repository).filter(item => item.read).map(({ project, write }) => {
      const fullName = project.repository.fullName;
      const change = (choice: "read" | "write" | "remove" | "exclude" | "inherit") =>
        void (async () => {
          if (!await act("persona-project", { personaId: persona.id, fullName, choice })) return;
          if (choice === "write" && selectedAgent?.personaId === persona.id && selectedAgent.phase === "idle") {
            await act("project-worktree", { agentId: selectedAgent.id, fullName });
          }
        })();
      return <li key={fullName}>
        <div className="persona-project-heading"><strong>{fullName}</strong>
        </div>
        <div className="persona-project-controls">
          <RepositoryAccessSwitch value={write ? "edit" : "read"} disabled={!connected} repository={fullName}
            onChange={access => change(access === "edit" ? "write" : "read")} />
          <IconButton type="button" className="remove-project-button" disabled={!connected}
            aria-label={`Remove ${fullName} from ${persona.name}`} title="Remove repository"
            onClick={() => change("remove")}>
          <Trash2Icon aria-hidden="true" />
          </IconButton>
        </div>
        <div className="persona-project-secondary">
        </div>
      </li>;
    })}</ul>
  </div>;
  const newAssignment = async () => {
    if (!assignmentAgent || !canStartAssignment(assignmentAgent) || assignmentSubmitting) return;
    setAssignmentSubmitting(true);
    try {
      if (await act("new-assignment", { agentId: assignmentAgent.id, modelProfileId: assignmentModelProfileId ||
        sdkRoom?.assignments?.find(item => item.id === assignmentAgent.assignmentId)?.modelProfileId || "copilot",
        ...(assignmentOutcome.trim() ? { outcome: assignmentOutcome.trim() } : {}) })) {
        setAssignmentAgentId(null);
        setAssignmentOutcome("");
        setAssignmentModelProfileId("");
        backToActivity();
      }
    } finally {
      setAssignmentSubmitting(false);
    }
  };
  const archiveAgent = async (agent: SdkAgent) => {
    if (await act("archive", { agentId: agent.id })) {
      closeActivity();
      setTab("agents");
    }
  };
  const confirmSendHome = async () => {
    if (!confirmAgent || confirmIdentity.trim() !== confirmName && confirmIdentity.trim() !== confirmAgent.id ||
      confirmSubmitting) return;
    setConfirmSubmitting(true);
    try {
      setConfirmError("");
      setActionError("");
      updateRoom(await post("fire", {
        agentId: confirmAgent.id, confirmedAgentId: confirmAgent.id, retention,
      }));
      setConfirmAgentId(null);
      setConfirmIdentity("");
      closeActivity();
      setTab("agents");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setConfirmError(`Could not fire this agent; its record remains unchanged. ${message}`);
      setActionError(message);
    } finally {
      setConfirmSubmitting(false);
    }
  };
  useEffect(() => {
    const index = actorsRef.current.findIndex((actor) => actor?.key === selected);
    const agent = roomRef.current?.agents.find(item => item.sessionId === selected);
    if (selected && !agent) {
      unfocusActor();
      return;
    }
    const key = `${selected}:${agent?.archived ? "archived" : index}`;
    if (focusedKey.current !== key) {
      try {
        worldRef.current?.focusAgent(!agent?.archived && activeEnvironment.desks.some(desk => desk.slot === index) ? index : null);
      } catch (error) { reportSceneFailure.current?.(error); }
      focusedKey.current = key;
    }
  }, [sdkRoom?.revision, selected, activeEnvironment]);
  const daylight = sampleDaylight(sceneRef.current?.time ?? ((localClockTime() - activeEnvironment.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS, activeEnvironment.daylight, activeEnvironment.daylightMotion);

  const showTeamUpdate = !!selectedTeamStatus && !!selectedAgent && !selectedAgent.archived && !setupOpen && !settingsOpen;
  const showTeamStatusLabel = !!selectedTeamStatus && (selectedAgent?.phase === "idle" ||
    selectedTeamStatus.tone === "attention" || selectedTeamStatus.tone === "review" || selectedTeamStatus.tone === "result");

  const overviewContent = (
            <section className="activity-view overview-list" aria-label="Office overview">
              <div className="activity-row activity-row-first overview-office">
                <div className="overview-metrics">
                  <div><strong>{activeAgents.length}</strong><span>At desks</span></div>
                  <div><strong>{deskCount - activeAgents.length}</strong><span>Open</span></div>
                  <div><strong>{(sdkRoom?.agents.length ?? 0) - activeAgents.length}</strong><span>Archived</span></div>
                  <div className={blocked ? "attention" : ""}><strong>{blocked}</strong><span>Attention</span></div>
                </div>
                {!sdkRoom && <p role="status">Connecting to the local office…</p>}
                {sdkRoom && !activeAgents.length && <p>No agents yet. Add one at an empty desk or from the top bar.</p>}
              </div>
              {sdkRoom && <section className="activity-row overview-team-pulse" aria-label="Team pulse">
                <div className="activity-row-heading"><strong>Team pulse</strong>
                  <span className="text-muted-foreground">Live work status</span>
                </div>
                <div className="overview-team-pulse-stats">
                  <div><strong className={teamPulse.attention > 0 ? "text-destructive" : undefined}>{teamPulse.attention}</strong><span>Attention</span></div>
                  <div><strong>{teamPulse.working}</strong><span>In motion</span></div>
                  <div><strong>{teamPulse.waiting}</strong><span>In the queue</span></div>
                  <div><strong>{teamPulse.review}</strong><span>Ready for you</span></div>
                </div>
                <p>{teamPulse.attention > 0
                  ? `${teamPulse.attention} ${teamPulse.attention === 1 ? "item needs" : "items need"} attention.${teamPulse.waiting > 0
                    ? ` Queued: ${queuedPulseSummary}` : ""}`
                  : teamPulse.review > 0
                  ? `Your team has finished work ready for your review.${teamPulse.waiting > 0
                    ? ` Queued: ${queuedPulseSummary}` : ""}`
                  : teamPulse.working > 0
                    ? `Your team is working through its current assignments.${teamPulse.waiting > 0
                      ? ` Queued: ${queuedPulseSummary}`
                      : " You can follow along here or open a conversation for details."}`
                    : teamPulse.waiting > 0
                      ? `Queued work: ${queuedPulseSummary}`
                      : "Your team is ready for its next assignment."}</p>
                {firstAttentionWorkItem && firstAttentionSessionId && <Button type="button" size="sm" variant="destructive"
                  onClick={() => firstAttentionManager
                    ? selectActor(firstAttentionManager.sessionId, { openTeamUpdate: true })
                    : selectActor(firstAttentionSessionId)}>
                  {firstAttentionManager
                    ? `Open ${agentName(sdkRoom, firstAttentionManager)}'s team update`
                    : `Open ${firstAttentionWorkItem.name}'s chat`}
                </Button>}
                {overviewTeamManagers.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Manager team updates">
                  {overviewTeamManagers.map(({ agent, status }) => {
                    const deliveryMeeting = status.updates.flatMap(update => {
                      const meeting = update.meetingId ? meetings.find(item => item.id === update.meetingId) : undefined;
                      return meeting?.integrationWorktree ? [meeting] : [];
                    }).sort((left, right) => right.createdAt - left.createdAt)[0];
                    return <div key={agent.id} className="flex flex-wrap items-center gap-1.5">
                      <Button type="button" size="sm"
                        variant={status.tone === "attention" ? "destructive" : "outline"}
                        title={status.updates.find(update => update.detail)?.detail ?? status.detail}
                        aria-label={`Open ${agentName(sdkRoom, agent)} team update: ${status.detail}`}
                        onClick={() => selectActor(agent.sessionId, { openTeamUpdate: true })}>
                        <span className="max-w-36 truncate">{agentName(sdkRoom, agent)}</span>
                        <span className="max-w-32 truncate text-muted-foreground">{status.shortLabel}</span>
                      </Button>
                      {deliveryMeeting && <Button type="button" size="sm" variant="ghost"
                        aria-label={`Open combined changes for ${agentName(sdkRoom, agent)}'s team`}
                        onClick={() => openCombinedChanges(deliveryMeeting, { managerId: agent.id })}>
                        Review changes <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                      </Button>}
                    </div>;
                  })}
                  {overflowTeamManagers.length > 0 && <details className="min-w-0">
                    <summary className="cursor-pointer rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground">
                      More teams · {overflowTeamManagers.length}
                    </summary>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {overflowTeamManagers.map(({ agent, status }) => <Button key={agent.id} type="button" size="sm"
                        variant={status.tone === "attention" ? "destructive" : "outline"}
                        title={status.detail}
                        aria-label={`Open ${agentName(sdkRoom, agent)} team update: ${status.detail}`}
                        onClick={() => selectActor(agent.sessionId, { openTeamUpdate: true })}>
                        <span className="max-w-36 truncate">{agentName(sdkRoom, agent)}</span>
                        <span className="max-w-32 truncate text-muted-foreground">{status.shortLabel}</span>
                      </Button>)}
                    </div>
                  </details>}
                </div>}
              </section>}
              {recoveryItems.length > 0 && <div className="activity-row overview-recovery-section">
                <Alert variant={recoveryItems.some(item => !item.stale) ? "destructive" : "default"} className="overview-recovery">
                  <CircleAlertIcon aria-hidden="true" />
                  <AlertTitle>{recoveryItems.some(item => !item.stale) ? "Work needs attention" : "Work is still running"}</AlertTitle>
                  <AlertDescription className="overview-recovery-description">
                    <ul>
                      {recoveryItems.map(item => <li key={item.id}>
                        <div className="overview-recovery-copy">
                          <strong>{item.name} · {item.recovery}</strong>
                          <span>{item.detail}</span>
                        </div>
                        <Button type="button" variant="ghost" size="sm" onClick={() => selectActor(item.sessionId)}>
                          Open chat
                        </Button>
                        {item.canReconnect && <Button type="button" variant="outline" size="sm"
                          disabled={recoveryRetryingId !== null}
                          onClick={async () => {
                            setRecoveryRetryingId(item.id);
                            try {
                              await act("retry", { agentId: item.id });
                            } finally {
                              setRecoveryRetryingId(null);
                            }
                          }}>
                          {recoveryRetryingId === item.id ? "Reconnecting…" : "Reconnect"}
                        </Button>}
                      </li>)}
                    </ul>
                  </AlertDescription>
                </Alert>
              </div>}
              {recentWorkItems.length > 0 && <section className="activity-row overview-recent-work" aria-label="Recent work">
                <div className="activity-row-heading"><strong>Recent work</strong>
                  <div className="overview-work-heading-actions">
                    <span className="text-muted-foreground">{recentWorkItems.length} items</span>
                    {recentWorkItems.length > 6 && <Button type="button" variant="ghost" size="sm"
                      aria-expanded={showAllWork} onClick={() => setShowAllWork(value => !value)}>
                      {showAllWork ? "Show recent" : "Show all"}
                    </Button>}
                  </div>
                </div>
                {showAllWork && recentWorkItems.length > 6 && <Input type="search" value={workSearch}
                  onChange={event => setWorkSearch(event.currentTarget.value)}
                  aria-label="Search saved work" placeholder="Find work by agent, goal, status or branch" />}
                <ul>
                  {visibleWorkItems.map(item => <li key={item.id}>
                    <div className="overview-work-copy">
                      <div className="overview-work-title"><strong>{item.name}</strong>
                        <Badge variant={item.status === "Failed" || item.status === "Interrupted" || item.status === "Changes requested" ? "destructive" :
                          ["In progress", "Waiting", "Queued", "Review again"].includes(item.status) ? "secondary" : "outline"}>{item.status}</Badge></div>
                      <span className="overview-work-goal">{item.goal}</span>
                      <span className="overview-work-detail">{item.detail}</span>
                      <small className="overview-work-updated">
                        <time dateTime={new Date(item.updatedAt).toISOString()}>{workUpdateLabel(item.updatedAt, recoveryNow)}</time>
                      </small>
                      <small>{[item.branch, item.files ? `${item.files} files · +${item.additions} / −${item.deletions}` : "",
                        item.checks ? `${item.checks} checks reported` : ""].filter(Boolean).join(" · ") || "No code changes recorded"}</small>
                      {item.latestVerification && <small className="overview-work-verification" role="status">
                        Latest reported check: {item.latestVerification.result}
                        {item.latestVerification.codeChangedAfter ? " · code changed afterward; rerun before relying on it" : ""}
                        {item.latestVerification.summary ? ` · ${item.latestVerification.summary}` : ""}
                      </small>}
                    </div>
                    {(item.sessionId || item.meetingId) && <Button type="button" variant="ghost" size="sm"
                      onClick={() => {
                        if (item.meetingId) {
                          const meeting = meetings.find(candidate => candidate.id === item.meetingId);
                          if (meeting) openTeamHandoff(meeting);
                        } else if (item.branch) reviewWorkItem(item);
                        else selectActor(item.sessionId!);
                      }}>
                      {item.meetingId ? "View handoff" : item.branch ? "Review" : "Open"}
                    </Button>}
                    {item.retryTaskId && item.retryAgentId && <Button type="button" variant="outline" size="sm"
                      disabled={workRetryingTaskId !== null}
                      onClick={async () => {
                        setWorkRetryingTaskId(item.retryTaskId!);
                        try {
                          const requestId = workRetryRequestIds.current.get(item.retryTaskId!) ?? crypto.randomUUID();
                          workRetryRequestIds.current.set(item.retryTaskId!, requestId);
                          if (workRetryRequestIds.current.size > 20) {
                            const oldest = workRetryRequestIds.current.keys().next().value;
                            if (oldest && oldest !== item.retryTaskId) workRetryRequestIds.current.delete(oldest);
                          }
                          setSelectedDiffTaskId("");
                          try { window.localStorage.removeItem(diffTaskPreferenceKey(item.retryAgentId!)); }
                          catch { /* The current session still follows the new attempt. */ }
                          const started = await act("send", { agentId: item.retryAgentId!, prompt: item.goal,
                            requestId, retryOfTaskId: item.retryTaskId });
                          if (started) workRetryRequestIds.current.delete(item.retryTaskId!);
                        } finally {
                          setWorkRetryingTaskId(null);
                        }
                      }}>
                      {workRetryingTaskId === item.retryTaskId ? "Starting…" : "Try again"}
                    </Button>}
                  </li>)}
                </ul>
                {showAllWork && workSearch.trim() && !visibleWorkItems.length &&
                  <p className="text-muted-foreground" role="status">No saved work matches that search.</p>}
              </section>}
              <div className="activity-row overview-team-concurrency">
                <div className="activity-row-heading"><strong>Team work at once</strong></div>
                <p>Maximum teammate tasks HappyMachines runs at once. Lowering this lets current work finish before starting more.</p>
                <Select value={String(sdkRoom?.teamConcurrency ?? 3)} disabled={!sdkRoom}
                  onValueChange={value => { void act("team-concurrency", { value: Number(value) }); }}>
                  <SelectTrigger size="sm" aria-label="Team tasks running at once" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {Array.from({ length: 8 }, (_, index) => index + 1).map(value =>
                      <SelectItem key={value} value={String(value)}>{value} {value === 1 ? "task" : "tasks"}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="activity-row overview-team-concurrency">
                <div className="activity-row-heading"><strong>Provider reconnect pace</strong></div>
                <p>Controls how quickly the app retries a dropped provider connection. It never restarts an unfinished task.</p>
                <Select value={sdkRoom?.providerReconnectPreset ?? "steady"} disabled={!sdkRoom}
                  onValueChange={value => { void act("provider-reconnect-preset", { value }); }}>
                  <SelectTrigger size="sm" aria-label="Provider reconnect pace" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="quick">Quick · 1s, 3s, 8s</SelectItem>
                    <SelectItem value="steady">Steady · 1.5s, 5s, 15s</SelectItem>
                    <SelectItem value="patient">Patient · 5s, 15s, 45s</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="activity-row overview-store-entry">
                <div className="activity-row-heading"><strong>Store</strong>
                  <Badge variant="secondary" className="activity-tag">{career.balance} credits</Badge></div>
                <p>Decorative office upgrades · {career.purchases.size} installed</p>
                <AppButton ref={storeEntry} type="button" onClick={() => {
                  storeReturnClosing.current = false;
                  setTab("store"); setPanelOpen(true); setLeftMenuOpen(false);
                }}>Open Store →</AppButton>
              </div>
              <div className="overview-group-label">Configuration</div>
              <div className="activity-row overview-world-choice">
                <label htmlFor="world-environment-select"><strong>Office world</strong></label>
                <Select value={activeEnvironment.id} onValueChange={id => {
                  const next = worldEnvironments.find(environment => environment.id === id);
                  const assignedSlots = activeAgents.map(agent => agent.deskIndex);
                  if (!next || assignedSlots.some(slot => !next.desks.some(desk => desk.slot === slot))) return;
                  setActiveEnvironment(next);
                  try { window.localStorage.setItem(worldEnvironmentKey, next.id); } catch { /* The current choice still applies for this session. */ }
                }}>
                  <SelectTrigger id="world-environment-select" size="sm" aria-label="Office world">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {worldEnvironments.map(environment => {
                      const canFitCurrentAgents = activeAgents.every(agent =>
                        environment.desks.some(desk => desk.slot === agent.deskIndex));
                      return <SelectItem key={environment.id} value={environment.id} disabled={!canFitCurrentAgents}>
                        {environment.name} · {environment.desks.length} desks
                      </SelectItem>;
                    })}
                  </SelectContent>
                </Select>
                {worldCatalogError && <Alert variant="destructive" className="overview-world-error" role="status">
                  <AlertDescription>Room options couldn’t load. Your current room is still available.</AlertDescription>
                  <AlertAction><Button type="button" variant="outline" size="sm" onClick={() => {
                      setWorldCatalogError(false);
                      setWorldCatalogRetry(attempt => attempt + 1);
                    }}>Retry</Button></AlertAction>
                </Alert>}
                {!worldCatalogError && worldCatalogIssues.length > 0 && <Alert className="overview-world-error" role="status">
                  <AlertDescription>
                    {worldCatalogIssues.length === 1 ? "One room option is unavailable" : `${worldCatalogIssues.length} room options are unavailable`}
                    {worldCatalogIssues[0] && <> ({worldCatalogIssues[0].fileName}: {worldCatalogIssues[0].message})</>}.
                    {worldCatalogIssues.length > 1 ? " Other valid rooms are still available." : " Your current room is still available."}
                  </AlertDescription>
                  <AlertAction><Button type="button" variant="outline" size="sm" onClick={() => {
                    setWorldCatalogRetry(attempt => attempt + 1);
                  }}>Retry</Button></AlertAction>
                </Alert>}
                <p>Room layout and available desk capacity.</p>
                <AppButton type="button" variant="outline" size="sm"
                  onClick={() => window.location.assign("/workbench")}>Open room workbench</AppButton>
              </div>
              {!connected && <div className="activity-row overview-connection" role="status">
                <strong>SDK needs attention</strong><p>{sdkRoom?.error || connection}</p>
                <AppButton type="button" disabled={!sdkRoom} onClick={() => void act("retry", {})}>Retry SDK connection</AppButton>
              </div>}
              <div className="activity-row overview-model">
                <div className="activity-row-heading"><strong>Connected accounts</strong>
                  <Badge variant="secondary" className="activity-tag">{providerConnections.filter(item => !item.disconnected).length} connected</Badge></div>
                {providerPolicy === "unavailable" && <div role="alert">Provider sign-in is unavailable. Update the server and try again.
                  <AppButton type="button" variant="outline" onClick={() => setProviderPolicyAttempt(attempt => attempt + 1)}>Retry</AppButton></div>}
                <CopilotSignIn fetcher={apiFetch} onConnected={onCopilotSettingsConnected} disabled={providerBusy || providerPolicy !== "ready"} />
                <AppButton type="button" className="overview-primary" disabled={!chatgptSignInReady || providerBusy || chatgptSignInView?.busy || providerPolicy !== "ready"} onClick={() => void connectChatGPT()}>
                  <ProviderMark provider="chatgpt-plan" />Continue with ChatGPT
                </AppButton>
                {chatgptSignInView && <div className="overview-sign-in-status">
                  <p role="status">{chatgptSignInView.message}</p>
                  {chatgptSignInView.canCancel && <AppButton type="button" variant="outline" size="sm"
                    onClick={() => void chatgptSignIn.current?.cancel()}>
                    {chatgptSignInView.busy && !chatgptSignInView.message.startsWith("Waiting for") ? "Check cancellation" : "Cancel sign-in"}
                  </AppButton>}
                  {chatgptSignInView.canAcknowledgeUnknown && <AppButton type="button" variant="outline" size="sm"
                    onClick={() => chatgptSignIn.current?.acknowledgeUnknown()}>Acknowledge unknown outcome</AppButton>}
                </div>}
                <form className="overview-model-form" onSubmit={event => { event.preventDefault(); void connectClaude(); }}>
                  <label>Anthropic API key
                    <Input type="password" required value={claudeTokenDraft} autoComplete="off"
                      placeholder="Paste your Anthropic API key"
                      onChange={event => setClaudeTokenDraft(event.target.value)} />
                  </label>
                  <label>Account label (optional)
                    <Input maxLength={80} value={claudeLabelDraft} placeholder="Anthropic API key"
                      onChange={event => setClaudeLabelDraft(event.target.value)} />
                  </label>
                  <AppButton type="submit" className="overview-primary" disabled={providerBusy || !claudeTokenDraft.trim() || providerPolicy !== "ready"}>
                    <ProviderMark provider="claude-code" />Connect Claude Agent
                  </AppButton>
                  <small>Requires an Anthropic Console API key and API billing. This does not use a Claude subscription.</small>
                </form>
                {providerConnections.map(item => <div className="activity-row overview-connected-account" key={`${item.provider}:${item.id}`}>
                  <div className="activity-row-heading"><strong>{item.disconnected ? item.label : item.name || item.label}</strong>
                    <Badge variant="secondary" className="activity-tag">{item.provider === "chatgpt" ?
                      item.disconnected ? "Disconnected" : item.planUsage ? "ChatGPT plan connected" : "Sign-in only" :
                      item.provider === "copilot" ? item.disconnected ? "Disconnected" : "GitHub account connected" : item.planUsage ? "Legacy Claude account" : "Anthropic API key connected"}</Badge></div>
                  <div className="overview-actions">
                    {item.provider === "chatgpt" && <AppButton type="button" disabled={!chatgptSignInReady || providerBusy || chatgptSignInView?.busy || providerPolicy !== "ready"} onClick={() => void connectChatGPT(item.id)}>Reconnect</AppButton>}
                    {!item.disconnected && <AppButton type="button" disabled={providerBusy} onClick={() => void disconnectChatGPT(item.id)}>Disconnect</AppButton>}
                  </div>
                </div>)}
              </div>
              <Disclosure.Root className="activity-row overview-model">
                <div className="activity-row-heading"><strong>Model provider</strong>
                  <Badge variant="secondary" className="activity-tag">{sdkRoom?.defaultModelProfileId ?? "copilot"}</Badge></div>
                <ModelPicker label="Default for new agents" disabled={!sdkRoom}
                  value={sdkRoom?.defaultModelProfileId ?? "copilot"}
                  onChange={id => void act("model-default", { id })} retired={retiredChatGPTPlanModels}
                  profiles={sdkRoom?.modelProfiles ?? [{ id: "copilot", kind: "copilot", model: "auto" }]} />
                <p>Changing the default affects new agents only. Existing agents keep their assignment; choose a different profile in a new assignment.</p>
                <div className="overview-profile-runtime" aria-label="Active provider sessions">
                  {modelProfileRuntimeRows.map(({ id, status }) => <div className="overview-profile-runtime-row" key={id}>
                    <span className="overview-profile-runtime-name">{id}{id === (sdkRoom?.defaultModelProfileId ?? "copilot") ? " · default" : ""}</span>
                    <Badge variant="outline" className={`overview-profile-runtime-badge is-${status.tone}`}>{status.label}</Badge>
                    <small>{status.detail}</small>
                  </div>)}
                </div>
                <Disclosure.Trigger className="overview-disclosure">Add a model profile</Disclosure.Trigger>
                <Disclosure.Panel className="ui-disclosure-panel overview-disclosure-panel">
                  <p>Saved profiles are fixed. To change an existing agent’s model, start a new assignment.</p>
                  <form className="overview-model-form" onSubmit={event => {
                  event.preventDefault();
                  if (missingAccount || chatgptCatalogLoading ||
                    !chatgptModelAvailable || !copilotModelAvailable || !claudeModelAvailable) return;
                  const profile: ModelProfile = {
                    id: modelDraft.id.trim(),
                    kind: modelDraft.engine === "chatgpt-plan" ? "openai" : modelDraft.engine === "claude-code" ? "anthropic" : modelDraft.kind,
                    model: modelDraft.model.trim(),
                    ...(modelDraft.engine ? { engine: modelDraft.engine, connectionId: modelDraft.connectionId } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" ? { endpoint: modelDraft.endpoint.trim() } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.credentialEnv.trim() ?
                      { credentialEnv: modelDraft.credentialEnv.trim() } : {}),
                    ...(!modelDraft.engine && ["openai", "azure"].includes(modelDraft.kind) ? { wireApi: modelDraft.wireApi } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.wireModel.trim() ? { wireModel: modelDraft.wireModel.trim() } : {}),
                    ...(!modelDraft.engine && modelDraft.azureApiVersion.trim() && modelDraft.kind === "azure" ?
                      { azureApiVersion: modelDraft.azureApiVersion.trim() } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.maxPromptTokens ? { maxPromptTokens: Number(modelDraft.maxPromptTokens) } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.maxOutputTokens ? { maxOutputTokens: Number(modelDraft.maxOutputTokens) } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.maxContextWindowTokens ?
                      { maxContextWindowTokens: Number(modelDraft.maxContextWindowTokens) } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.supportsVision ? { supportsVision: true } : {}),
                    ...(!modelDraft.engine && modelDraft.kind !== "copilot" && modelDraft.supportsReasoningEffort ? { supportsReasoningEffort: true } : {})
                  };
                  void act("model-profile", profile);
                }}>
                  <ProviderPicker value={modelDraft.engine || modelDraft.kind} onChange={provider =>
                    setModelDraft(draft => newProviderDraft(provider, draft.id))} />
                  {modelDraft.engine && (matchingAccounts.length ?
                    <SelectField label="Signed-in account" value={modelDraft.connectionId}
                      onValueChange={connectionId => setModelDraft(draft => ({ ...draft, connectionId, model: "" }))}
                      options={[{ value: "", label: "Choose an account", disabled: true },
                        ...matchingAccounts.map(item => ({ value: item.id, label: item.name || item.label }))]} /> :
                    <p role="status">Connect {modelDraft.engine === "chatgpt-plan" ? "ChatGPT" :
                      modelDraft.engine === "github-copilot" ? "GitHub Copilot" : "Claude Code"} above to use this provider.</p>)}
                  {!modelDraft.engine && modelDraft.kind === "copilot" && <><AppButton type="button" className="overview-model-list" onClick={() => void apiFetch("/api/copilot-models").then(async response => {
                  const result: unknown = await response.json();
                  if (!response.ok) throw new Error((result as { error?: string }).error ?? `Model list returned ${response.status}`);
                  if (!Array.isArray(result)) throw new Error("Invalid model list.");
                  setCopilotModels(result as { id: string; name: string }[]);
                }).catch(error => setActionError(`Copilot model list unavailable: ${error instanceof Error ? error.message : String(error)}`))}>
                  List Copilot account models</AppButton>
                    {copilotModels?.length === 0 && <small role="status">No models returned. Enter a model ID below.</small>}
                    {!!copilotModels?.length && <SelectField label="Copilot models" value={modelDraft.model}
                      options={[{ value: "", label: "Choose a Copilot model", disabled: true },
                        ...copilotModels.map(item => ({ value: item.id, label: item.name }))]}
                      onValueChange={model => setModelDraft(draft => ({ ...draft, model }))} />}
                  </>}
                  {modelDraft.engine && !missingAccount && <>
                    {(!currentChatgptCatalog || currentChatgptCatalog.status === "loading") && <p role="status">Loading models for the selected account…</p>}
                    {currentChatgptCatalog?.status === "error" && <>
                      <p role="alert">{currentChatgptCatalog.error ?? "Could not load models for this account. Check its connection above, then retry."} No profile was saved.</p>
                      <AppButton type="button" onClick={() => setChatgptCatalogAttempt(attempt => attempt + 1)}>Retry model list</AppButton>
                    </>}
                    {currentChatgptCatalog?.status === "ready" && currentChatgptCatalog.models.length === 0 &&
                      <p role="status">No available models were returned for this account. Check the account connection above, then retry.</p>}
                    {currentChatgptCatalog?.status === "ready" && currentChatgptCatalog.models.length === 0 &&
                      <AppButton type="button" onClick={() => setChatgptCatalogAttempt(attempt => attempt + 1)}>Retry model list</AppButton>}
                  </>}
                  {!missingAccount && (modelDraft.engine ?
                    currentChatgptCatalog?.status === "ready" && currentChatgptCatalog.models.length > 0 &&
                    <SelectField label="Model" value={modelDraft.model}
                      onValueChange={model => setModelDraft(draft => ({ ...draft, model }))}
                      options={[{ value: "", label: "Choose a model", disabled: true },
                        ...currentChatgptCatalog.models.map(item => ({ value: item.id, label: item.name }))]} /> :
                    <label>Model ID <Input required value={modelDraft.model}
                      onChange={event => setModelDraft(draft => ({ ...draft, model: event.target.value }))} /></label>)}
                  {!modelDraft.engine && modelDraft.kind !== "copilot" && <label>Endpoint <Input required type="url" value={modelDraft.endpoint}
                    onChange={event => setModelDraft(draft => ({ ...draft, endpoint: event.target.value }))} /></label>}
                  {!modelDraft.engine && modelDraft.kind !== "copilot" && <label>Variable name only, never the API key {modelDraft.kind === "ollama" && "(optional)"}
                    <Input required={modelDraft.kind !== "ollama"} pattern="[A-Z_][A-Z0-9_]*" placeholder="MY_PROVIDER_API_KEY" value={modelDraft.credentialEnv}
                      onChange={event => setModelDraft(draft => ({ ...draft, credentialEnv: event.target.value }))} /></label>}
                  {!modelDraft.engine && ["openai", "azure"].includes(modelDraft.kind) && <SelectField label="Wire API"
                    value={modelDraft.wireApi} onValueChange={wireApi => setModelDraft(draft => ({ ...draft, wireApi }))}
                    options={[{ value: "completions", label: "Chat completions" },
                      { value: "responses", label: "Responses" }]} />}
                  {!modelDraft.engine && modelDraft.kind !== "copilot" && <Disclosure.Root className="overview-advanced">
                    <Disclosure.Trigger className="overview-disclosure">Advanced model settings</Disclosure.Trigger>
                    <Disclosure.Panel className="ui-disclosure-panel overview-advanced-panel">
                    <label>Wire model / Azure deployment <Input value={modelDraft.wireModel}
                      onChange={event => setModelDraft(draft => ({ ...draft, wireModel: event.target.value }))} /></label>
                    {modelDraft.kind === "azure" && <label>Azure API version <Input placeholder="2024-10-21" value={modelDraft.azureApiVersion}
                      onChange={event => setModelDraft(draft => ({ ...draft, azureApiVersion: event.target.value }))} /></label>}
                    <label>Max prompt tokens <Input type="number" min="1024" value={modelDraft.maxPromptTokens}
                      onChange={event => setModelDraft(draft => ({ ...draft, maxPromptTokens: event.target.value }))} /></label>
                    <label>Max output tokens <Input type="number" min="1" value={modelDraft.maxOutputTokens}
                      onChange={event => setModelDraft(draft => ({ ...draft, maxOutputTokens: event.target.value }))} /></label>
                    <label>Context window tokens <Input type="number" min="1024" value={modelDraft.maxContextWindowTokens}
                      onChange={event => setModelDraft(draft => ({ ...draft, maxContextWindowTokens: event.target.value }))} /></label>
                    <div className="ui-toggle-row"><Toggle label="Model supports vision" checked={modelDraft.supportsVision}
                      onCheckedChange={supportsVision => setModelDraft(draft => ({ ...draft, supportsVision }))} />
                      <span>Model supports vision</span></div>
                    <div className="ui-toggle-row"><Toggle label="Model supports reasoning effort" checked={modelDraft.supportsReasoningEffort}
                      onCheckedChange={supportsReasoningEffort => setModelDraft(draft => ({ ...draft, supportsReasoningEffort }))} />
                      <span>Model supports reasoning effort</span></div>
                    </Disclosure.Panel>
                  </Disclosure.Root>}
                  <label>Profile ID <Input required pattern="[a-zA-Z][a-zA-Z0-9_-]*" maxLength={64} value={modelDraft.id}
                    onChange={event => setModelDraft(draft => ({ ...draft, id: event.target.value }))} /></label>
                  <small>GitHub access and tool permissions stay separate.</small>
                  <AppButton type="submit" disabled={missingAccount || chatgptCatalogLoading ||
                    !chatgptModelAvailable || !copilotModelAvailable || !claudeModelAvailable || !modelDraft.model.trim()} className="overview-primary">Save profile</AppButton>
                </form>
                </Disclosure.Panel>
              </Disclosure.Root>
              <div className="activity-row project-configurations">
                <div className="activity-row-heading"><strong>Global project access</strong>
                  <Badge variant="secondary" className="activity-tag">{sdkRoom?.projects?.length ?? 0} verified</Badge></div>
                <p>Choose Read access or Edit access for each project. Agents can have a different access level in their profile.</p>
                {projectChooser()}
                {!sdkRoom?.projects?.length && <p>No verified repositories yet.</p>}
                <ul className="project-list">{sdkRoom?.projects?.map(project => <li key={project.repository.fullName}>
                  <div><strong>{project.repository.fullName}</strong>
                    <small>GitHub · {project.repository.privacy} · {project.repository.defaultBranch}</small></div>
                  <SelectField label="Access for all agents"
                    value={project.sharedWrite ? "edit" : project.sharedRead ? "read" : "none"}
                    disabled={!connected} onValueChange={access => void (async () => {
                      if (!await act("project-access", { fullName: project.repository.fullName, access })) return;
                      if (access === "edit" && selectedAgent && !selectedAgent.archived && selectedAgent.phase === "idle") {
                        await act("project-worktree", { agentId: selectedAgent.id, fullName: project.repository.fullName });
                      }
                    })()} options={[
                      { value: "none", label: "No access" },
                      { value: "read", label: "Read access" },
                      { value: "edit", label: "Edit access" },
                    ]} />
                  <Disclosure.Root className="project-memory-disclosure">
                    <Disclosure.Trigger className="overview-disclosure">
                      Shared project notes ({project.memories?.length ?? 0}/12)
                    </Disclosure.Trigger>
                    <Disclosure.Panel className="ui-disclosure-panel project-memory-panel">
                      <p>Short, reviewed facts that help every agent with access to this repository. Each note is included with its source in relevant code tasks.</p>
                      {!!project.memories?.length && <ul className="project-memory-list">{project.memories.map(memory => <li key={memory.id}>
                        <div><p>{memory.text}</p><small>{memory.provenance}</small></div>
                        <details className="project-memory-edit">
                          <summary>Edit</summary>
                          <form onSubmit={event => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const values = new FormData(form);
                            void act("project-memory-update", { fullName: project.repository.fullName,
                              memoryId: memory.id, text: String(values.get("text") ?? ""),
                              provenance: String(values.get("provenance") ?? "") }).then(saved => {
                                if (saved) form.closest("details")?.removeAttribute("open");
                              });
                          }}>
                            <FieldGroup className="project-memory-form">
                              <Field><FieldLabel htmlFor={`project-memory-text-${memory.id}`}>Shared note</FieldLabel><Textarea id={`project-memory-text-${memory.id}`} name="text" required maxLength={500} rows={3} defaultValue={memory.text} /></Field>
                              <Field><FieldLabel htmlFor={`project-memory-source-${memory.id}`}>Source</FieldLabel><Input id={`project-memory-source-${memory.id}`} name="provenance" required maxLength={160} defaultValue={memory.provenance} /></Field>
                            </FieldGroup>
                            <AppButton type="submit" disabled={!connected}>Save changes</AppButton>
                          </form>
                        </details>
                        <IconButton type="button" disabled={!connected} aria-label={`Remove project note from ${project.repository.fullName}`}
                          title="Remove note" onClick={() => void act("project-memory-remove", {
                            fullName: project.repository.fullName, memoryId: memory.id,
                          })}><Trash2Icon aria-hidden="true" /></IconButton>
                      </li>)}</ul>}
                      <form onSubmit={event => {
                        event.preventDefault();
                        const form = event.currentTarget;
                        const values = new FormData(form);
                        void act("project-memory", { fullName: project.repository.fullName,
                          text: String(values.get("text") ?? ""), provenance: String(values.get("provenance") ?? "")
                        }).then(saved => { if (saved) form.reset(); });
                      }}>
                        <FieldGroup className="project-memory-form">
                          <Field><FieldLabel htmlFor={`project-memory-new-text-${project.repository.fullName.replace(/[^a-z0-9-]/gi, "-")}`}>Shared note</FieldLabel><Textarea id={`project-memory-new-text-${project.repository.fullName.replace(/[^a-z0-9-]/gi, "-")}`} name="text" required maxLength={500} rows={3}
                            placeholder="Example: Run npm run typecheck before sharing code changes." /></Field>
                          <Field><FieldLabel htmlFor={`project-memory-new-source-${project.repository.fullName.replace(/[^a-z0-9-]/gi, "-")}`}>Source</FieldLabel><Input id={`project-memory-new-source-${project.repository.fullName.replace(/[^a-z0-9-]/gi, "-")}`} name="provenance" required maxLength={160}
                            placeholder="Example: Team convention, confirmed Nov 2026" /></Field>
                        </FieldGroup>
                        <AppButton type="submit" disabled={!connected || (project.memories?.length ?? 0) >= 12}>Add project note</AppButton>
                      </form>
                    </Disclosure.Panel>
                  </Disclosure.Root>
                </li>)}</ul>
              </div>
              <div className="activity-row">
                <div className="activity-row-heading"><strong>SDK usage · all recorded agents</strong></div>
                {sdkRoom?.usage ? <p>{sdkRoom.usage.status === "unavailable" ? "Usage unavailable from the SDK." :
                  `${sdkRoom.usage.tokens.toLocaleString()} tokens · ${sdkRoom.usage.calls.toLocaleString()} model calls · ${sdkRoom.usage.filesChanged.toLocaleString()} session-file counts.`}
                  {" "}Last refreshed {new Date(sdkRoom.usage.updatedAt).toLocaleString()}
                  {sdkRoom.usage.status === "partial" ? ` · Partial: ${sdkRoom.usage.measured}/${sdkRoom.usage.total} sessions measured.` : ""}
                  {sdkRoom.usage.stale ? " · Outdated; refresh for recent work." : ""}</p> :
                  <p>Usage not loaded yet.</p>}
                <AppButton type="button" className="focus-button" disabled={!connected} onClick={() => void act("usage", {})}>Refresh SDK usage</AppButton>
              </div>
            </section>
  );

  if (!sdkRoom) return <main className="provider-entry"><h1>HappyMachines</h1>
    <p role="status">{officeFeedStatus.state === "interrupted" ? officeFeedStatus.message : "Loading your office…"}</p></main>;
  if (sdkRoom.providerEntry === "required") return <main className="provider-entry">
    <ProviderEntryDither />
    <section className="provider-entry-content" aria-labelledby="provider-entry-title">
      <div className="provider-entry-workspace">
      <header className="provider-entry-intro">
        <HappyMachinesFace />
        <h1 id="provider-entry-title">Choose your machines.</h1>
        <p>Connect a provider to bring your team to work.</p>
      </header>
      {!entryProvider && <div className="provider-entry-providers" aria-label="Choose a provider">
        {([
          ["chatgpt", "ChatGPT", "chatgpt-plan"],
          ["copilot", "GitHub Copilot", "copilot"],
          ["claude", "Claude Agent", "claude-code"]
        ] as const).map(([id, label, mark]) => <div className="provider-entry-row" key={id}>
          <ProviderMark provider={mark} /><div className="provider-entry-row-label"><strong>{label}</strong></div>
          <button type="button" className="provider-entry-signin" aria-label={`Sign in with ${label}`}
            disabled={id === "chatgpt" && (providerPolicy === "checking" || chatgptSignInView?.cancelling)}
            onClick={() => {
              setEntryProvider(id);
              setEntryAutoCopilot(id === "copilot");
              setModelDraft(newProviderDraft(id === "copilot" ? "github-copilot" : "chatgpt-plan"));
              if (id === "chatgpt") void connectChatGPT();
            }}>
            {id === "claude" ? "Connect" : "Sign in"}<span className="provider-entry-arrow" aria-hidden="true">→</span></button>
        </div>)}
      </div>}
      {providerPolicy === "unavailable" && <div role="alert">Provider sign-in is unavailable. Update the server and try again.
        <AppButton type="button" variant="outline" onClick={() => setProviderPolicyAttempt(attempt => attempt + 1)}>Retry</AppButton></div>}
      {entryProvider === "claude" && <div className="provider-entry-form">
        <button type="button" className="provider-entry-back" autoFocus disabled={entrySubmitting || providerBusy} onClick={() => {
          entryEpoch.current++; setClaudeTokenDraft(""); setEntryWorking(false); setEntryAccountId(""); setEntryModels([]); setEntryIssue("");
          setEntryProvider("");
        }}>← Back to providers</button>
        <div className="provider-entry-heading"><h2>Connect Claude Agent</h2>
          <p>Use an Anthropic Console API key with API billing. Claude subscriptions cannot be used for third-party sign-in without Anthropic approval.</p>
        </div>
        <details><summary>Use a connected API key</summary>
          <AppButton type="button" variant="outline" disabled={providerBusy || entryWorking || entrySubmitting}
            onClick={() => void refreshProviderConnections().catch(error =>
              setActionError(error instanceof Error ? error.message : String(error)))}>Refresh accounts</AppButton>
          <label>Account<select aria-label="Account" value={entryAccountId} disabled={entryWorking || entrySubmitting || providerBusy}
            onChange={event => { entryEpoch.current++; setEntryAccountId(event.target.value); setEntryModels([]); setEntryIssue(""); }}>
            <option value="">Choose an account</option>
            {providerConnections.filter(item => item.provider === "claude" && !item.planUsage && !item.disconnected).map(item =>
              <option value={item.id} key={item.id}>{item.label}</option>)}
          </select></label>
          <AppButton type="button" variant="outline" disabled={!entryAccountId || entryWorking || entrySubmitting || providerBusy || providerPolicy !== "ready"}
            onClick={() => void prepareEntry(entryAccountId, ++entryEpoch.current, "claude")}>Use account</AppButton>
        </details>
        <form className="overview-model-form" onSubmit={event => { event.preventDefault(); void connectClaude(); }}>
          <label>Anthropic API key<Input type="password" required autoComplete="off" value={claudeTokenDraft}
            onChange={event => setClaudeTokenDraft(event.target.value)} /></label>
          <AppButton type="submit" disabled={!claudeTokenDraft.trim() || providerBusy || entryWorking || entrySubmitting || providerPolicy !== "ready"}>Connect API key</AppButton>
        </form>
        {providerBusy && <p role="status">Checking your API key with Anthropic…</p>}
        {entryWorking && <p role="status">Preparing your office…</p>}
        {entryIssue && <div><p role="alert">{entryIssue}</p><AppButton type="button" disabled={entryWorking || entrySubmitting}
          onClick={() => void prepareEntry(entryAccountId, ++entryEpoch.current, "claude")}>Retry</AppButton></div>}
        {entryModels.length > 1 && <><label>Choose a model<select aria-label="Model" value={entryModel} disabled={entrySubmitting || entryWorking}
          onChange={event => { entryEpoch.current++; setEntryModel(event.target.value); }}><option value="">Choose a model</option>
          {entryModels.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <AppButton type="button" disabled={!entryModel || entrySubmitting || entryWorking}
            onClick={() => void submitEntry(entryAccountId, entryModel, ++entryEpoch.current, "claude")}>Enter office</AppButton></>}
      </div>}
      {entryProvider === "copilot" && <div className="provider-entry-form">
        <button type="button" className="provider-entry-back" autoFocus disabled={entrySubmitting} onClick={() => {
          if (entryCommit.current) return;
          entryEpoch.current++; copilotEntryIntent.current = null;
          setEntryWorking(false); setEntryAccountId(""); setEntryModels([]); setEntryIssue("");
          setEntryProvider("");
        }}>← Back to providers</button>
        <div className="provider-entry-heading"><h2>Connect GitHub</h2><p>Sign in to enter your office.</p></div>
        <details>
          <summary>Use a connected account</summary>
          {!providerConnections.some(item => item.provider === "copilot" && !item.disconnected) && <p>No connected GitHub accounts found.</p>}
          <label>Account
            <select aria-label="Account" value={entryAccountId} disabled={entryWorking || entrySubmitting || providerBusy}
              onChange={event => { setEntryAutoCopilot(false); entryEpoch.current++; copilotEntryIntent.current = null; setEntryAccountId(event.target.value); setEntryModels([]); setEntryIssue(""); }}>
              <option value="">Choose an account</option>
              {providerConnections.filter(item => item.provider === "copilot" && !item.disconnected).map(item =>
                <option value={item.id} key={item.id}>{item.name || item.label}</option>)}
            </select>
          </label>
          <AppButton type="button" variant="outline" disabled={!entryAccountId || entryWorking || entrySubmitting || providerBusy || providerPolicy !== "ready"}
            onClick={() => void prepareEntry(entryAccountId, ++entryEpoch.current, "copilot")}>Use account</AppButton>
        </details>
        <CopilotSignIn entry autoStart={entryAutoCopilot} fetcher={apiFetch} onConnected={onCopilotConnected}
          onStart={attemptId => { copilotEntryIntent.current = { attemptId, epoch: ++entryEpoch.current }; }}
          onCancel={() => { entryEpoch.current++; copilotEntryIntent.current = null; }}
          disabled={providerBusy || entryWorking || entrySubmitting || providerPolicy !== "ready"} />
        {entryWorking && <p role="status">Preparing your office…</p>}
        {entryIssue && <div><p role="alert">{entryIssue}</p>
          <AppButton type="button" disabled={entryWorking || entrySubmitting}
            onClick={() => void prepareEntry(entryAccountId, ++entryEpoch.current, "copilot")}>Retry</AppButton></div>}
        {entryModels.length > 1 && <><label>Choose a model
          <select aria-label="Model" value={entryModel} disabled={entrySubmitting || entryWorking}
            onChange={event => { entryEpoch.current++; copilotEntryIntent.current = null; setEntryModel(event.target.value); }}>
            <option value="">Choose a model</option>
            {entryModels.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label><AppButton type="button" disabled={!entryModel || entrySubmitting || entryWorking}
          onClick={() => {
            copilotEntryIntent.current = null;
            void submitEntry(entryAccountId, entryModel, ++entryEpoch.current, "copilot");
          }}>Enter office</AppButton></>}
      </div>}
      {entryProvider === "chatgpt" && <div className="provider-entry-form">
        <button type="button" className="provider-entry-back" autoFocus disabled={entrySubmitting} onClick={() => {
          if (entryCommit.current) return;
          entryEpoch.current++; entrySignInEpoch.current = null;
          void chatgptSignIn.current?.cancel();
          setEntryWorking(false); setEntryAccountId(""); setEntryModels([]); setEntryIssue("");
          setEntryProvider("");
        }}>← Back to providers</button>
        <div className="provider-entry-heading"><h2>Connect ChatGPT</h2><p>Sign in to enter your office.</p></div>
        <details>
          <summary>Use a connected account</summary>
          <AppButton type="button" variant="outline" disabled={providerBusy || entryWorking || entrySubmitting}
            onClick={() => void refreshProviderConnections().catch(error =>
              setActionError(error instanceof Error ? error.message : String(error)))}>Refresh accounts</AppButton>
          {!providerConnections.some(item => item.provider === "chatgpt") && <p>No connected ChatGPT accounts found.</p>}
          <label>Account
            <select aria-label="Account" value={entryAccountId} disabled={entryWorking || entrySubmitting || providerBusy}
              onChange={event => { entryEpoch.current++; setEntryAccountId(event.target.value); setEntryModels([]); setEntryIssue(""); }}>
              <option value="">Choose an account</option>
              {providerConnections.filter(item => item.provider === "chatgpt").map(item =>
                <option value={item.id} key={item.id}>{item.name || item.label}{item.disconnected ? " (disconnected)" : !item.planUsage ? " (sign-in only)" : ""}</option>)}
            </select>
          </label>
          <AppButton type="button" variant="outline" disabled={!entryAccountId || entryWorking || entrySubmitting || providerBusy || providerPolicy !== "ready"}
            onClick={() => void prepareEntry(entryAccountId)}>Use account</AppButton>
          <AppButton type="button" variant="outline" disabled={!entryAccountId || providerPolicy !== "ready" || providerBusy || chatgptSignInView?.busy || entryWorking || entrySubmitting}
            onClick={() => void connectChatGPT(entryAccountId)}>Reconnect account</AppButton>
        </details>
        <AppButton type="button" size="lg" className="min-h-11 px-5" disabled={!chatgptSignInReady || providerBusy || chatgptSignInView?.busy || entryWorking || entrySubmitting || providerPolicy !== "ready"}
          onClick={() => void connectChatGPT()}>Continue with ChatGPT</AppButton>
        {chatgptSignInView && <div>
          <p role="status">{chatgptSignInView.message}</p>
          {chatgptSignInView.canCancel && <AppButton type="button" variant="outline"
            onClick={() => { entryEpoch.current++; entrySignInEpoch.current = null; void chatgptSignIn.current?.cancel(); }}>Check or cancel sign-in</AppButton>}
          {chatgptSignInView.canAcknowledgeUnknown && <AppButton type="button" variant="outline"
            onClick={() => chatgptSignIn.current?.acknowledgeUnknown()}>Acknowledge unknown outcome</AppButton>}
        </div>}
        {entryWorking && <p role="status">Preparing your office…</p>}
        {entryIssue && <div><p role="alert">{entryIssue}</p>
          <AppButton type="button" disabled={entryWorking || entrySubmitting} onClick={() => void prepareEntry(entryAccountId)}>Retry</AppButton></div>}
        {entryModels.length > 1 && <><label>Choose a model
          <select aria-label="Model" value={entryModel} onChange={event => setEntryModel(event.target.value)}>
            <option value="">Choose a model</option>
            {entryModels.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label><AppButton type="button" disabled={!entryModel || entrySubmitting || entryWorking}
          onClick={() => void submitEntry(entryAccountId, entryModel, entryEpoch.current)}>Enter office</AppButton></>}
      </div>}
      {actionError && <p role="alert">{actionError}</p>}
      </div>
    </section>
  </main>;

  return (
    <Drawer open={panelOpen} disablePointerDismissal onOpenChange={(open, details) => {
      if (open) setPanelOpen(true);
      else if (details.reason === "escape-key" && tab === "store" && !selectedRef.current) backToOverview();
      else if (Date.now() >= preserveFocusUntil.current) closeActivity();
    }} modal={false} swipeDirection="right">
    <main className={`shell live-shell ${panelOpen ? "activity-visible" : ""} ${canvasLayoutOpen ? "canvas-layout" : ""} ${canvasOpen ? "canvas-open" : ""}`}>
      <div className="drawer-portal-container" ref={attachDrawerPortal} />
      <Drawer open={leftMenuOpen} onOpenChange={setLeftMenuOpen} modal={false} swipeDirection="left">
      <style>{`
        .live-shell .activity-tabs { grid-template-columns: repeat(2, 1fr); }
        .career-panel, .upgrade-shop { display: grid; gap: 8px; padding: 12px; margin: 12px 0; }
        .career-panel h4, .upgrade-shop h4 { margin: 4px 0; }
        .career-panel p, .upgrade-shop p { margin: 0; }
        .career-panel ul { display: grid; gap: 8px; padding-left: 17px; }
        .career-panel li span, .career-panel li small { display: block; overflow-wrap: anywhere; }
        .career-meter { height: 8px; overflow: hidden; }
        .career-meter span { display: block; height: 100%; }
        .career-candidates, .upgrade-shop ul { display: grid; gap: 7px; }
        .career-panel button, .upgrade-shop button, .outcome-dialog button { cursor: pointer; }
        .career-panel button:disabled, .upgrade-shop button:disabled { opacity: .5; cursor: not-allowed; }
        .upgrade-shop ul { padding: 0; margin: 0; list-style: none; }
        .upgrade-shop li { display: grid; gap: 4px; padding: 8px; }
        .outcome-dialog { display: grid; gap: 12px; }
        .outcome-dialog label { display: grid; gap: 5px; }
        .outcome-dialog textarea, .outcome-dialog select { width: 100%; }
        .meeting-panel { display: grid; gap: 0; padding: 0 0 32px; }
        .meeting-panel h3 { margin: 0; }
        .meeting-intro h3 { margin: 6px 0 8px; }
        .meeting-panel p { margin: 0; }
        .meeting-panel form, .meeting-detail { display: grid; gap: 13px; }
        .meeting-panel label { display: grid; gap: 5px; }
        .meeting-panel input:not([type="checkbox"]), .meeting-panel textarea {
          width: 100%; min-width: 0; }
        .meeting-panel textarea { resize: vertical; }
        .meeting-panel fieldset { display: grid; gap: 8px; margin: 0; padding: 12px 0; }
        .meeting-panel fieldset label { display: flex; align-items: center; gap: 7px; }
        .meeting-panel fieldset input { flex: none; }
        .meeting-panel .meeting-owners label { display: grid; }
        .meeting-panel .meeting-owner-plan { display: grid; gap: 7px; padding: 9px 0; border-bottom: 1px solid var(--border); }
        .meeting-panel .meeting-task-draft { display: grid; justify-items: start; gap: 6px; }
        .meeting-panel .meeting-task-draft small { color: var(--muted-foreground); }
        .meeting-panel .meeting-dependency-options { display: flex; flex-wrap: wrap; gap: 7px 14px; }
        .meeting-panel .meeting-owners .meeting-dependency-choice { display: inline-flex; align-items: center; gap: 6px; color: var(--muted-foreground); font-size: .9em; }
        .meeting-panel button { cursor: pointer; }
        .meeting-panel button:disabled { opacity: .55; cursor: not-allowed; }
        .meeting-panel .meeting-list { display: grid; gap: 5px; }
        .meeting-panel .meeting-owner-work { display: grid; gap: 7px; padding: 10px 0; border-bottom: 1px solid var(--border); }
        .meeting-panel .meeting-integration-preview { display: grid; gap: 8px; margin: 12px 0 18px; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius); }
        .meeting-panel .meeting-integration-results { display: grid; gap: 8px; margin-top: 4px; }
        .meeting-panel .meeting-integration-result { display: grid; gap: 4px; padding: 8px 0; border-top: 1px solid var(--border); }
        .meeting-panel .meeting-integration-evidence { display: grid; gap: 6px; margin: 4px 0; padding: 0; list-style: none; }
        .meeting-panel .meeting-integration-evidence li { display: flex; align-items: flex-start; gap: 8px; }
        .meeting-panel .meeting-integration-evidence li span { min-width: 0; }
        .meeting-panel .meeting-integration-worktree { display: grid; gap: 4px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--muted); }
        .meeting-panel .meeting-integration-worktree code { overflow-wrap: anywhere; }
        .meeting-panel .meeting-integration-history { margin-top: 4px; }
        .meeting-panel .meeting-integration-history ul { display: grid; gap: 6px; margin: 8px 0 0; padding-left: 18px; }
        .meeting-panel .meeting-integration-history li { display: grid; gap: 2px; min-width: 0; }
        .meeting-panel .meeting-integration-history code { overflow-wrap: anywhere; }
        .meeting-panel .meeting-integration-files { display: grid; gap: 4px; margin: 6px 0; padding-left: 18px; }
        .meeting-panel .meeting-integration-patch { max-height: 360px; overflow: auto; margin: 0; padding: 10px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--muted); font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre; }
        .meeting-panel .meeting-owner-heading { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .meeting-panel .meeting-owner-heading strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .meeting-panel .meeting-owner-work > p { overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-final-summary { margin: 0; padding: 8px 10px; border-radius: var(--radius); background: var(--muted); line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-checkpoint { color: var(--muted-foreground); font-size: .9em; overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-checkpoint-list { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
        .meeting-panel .meeting-owner-checkpoint-list li { display: flex; align-items: baseline; gap: 7px; min-width: 0; color: var(--muted-foreground); font-size: .9em; }
        .meeting-panel .meeting-owner-checkpoint-list li > span { min-width: 0; overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-plan-progress { color: var(--muted-foreground); font-size: .9em; }
        .meeting-panel .meeting-owner-plan-progress summary { width: fit-content; cursor: pointer; }
        .meeting-panel .meeting-owner-plan-progress ol { display: grid; gap: 4px; margin: 7px 0 0; padding-left: 22px; }
        .meeting-panel .meeting-owner-plan-progress li { padding-left: 2px; overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-plan-progress li[data-status="completed"] { color: var(--muted-foreground); }
        .meeting-panel .meeting-owner-plan-progress li[data-status="running"] { color: var(--foreground); }
        .meeting-panel .meeting-owner-review { display: grid; justify-items: start; gap: 5px; }
        .meeting-panel .meeting-owner-review small { color: var(--muted-foreground); overflow-wrap: anywhere; }
        .meeting-panel .meeting-owner-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .meeting-panel .meeting-actions { display: flex; flex-wrap: wrap; gap: 6px; }
        .meeting-panel .meeting-turn { padding: 11px 0 11px 13px; overflow-wrap: anywhere; }
        .meeting-panel .meeting-status { width: fit-content; padding: 6px 9px; }
        .meeting-options-panel { display: grid; gap: 11px; padding: 10px 0; }
        .meeting-options-panel[hidden] { display: none; }
        .live-shell .keyboard-agent-target[data-meeting-participant="true"]::after { position: absolute; right: -3px; top: -3px; }
      `}</style>
      <header className="topbar">
        <div className="identity">
          <DrawerTrigger render={<Button ref={navigationToggle} variant="ghost" size="sm" type="button" className="navigation-toggle" aria-expanded={leftMenuOpen}
            aria-controls="workspace-navigation" aria-label={leftMenuOpen ? "Close Overview" : "Open Overview"}
            title={leftMenuOpen ? "Close Overview" : "Open Overview"} /> }>
            <MenuIcon aria-hidden="true" />
            <span className="navigation-toggle-label">Overview</span>
          </DrawerTrigger>
          <img className="brand-logo" src={`/brand/happymachines-horizontal-${darkTheme ? "dark" : "light"}.svg`}
            width="460" height="50" alt="HappyMachines" />
          <div className="identity-controls">
            <div className="time-control">
              <Popover open={timeSettingsOpen} onOpenChange={open => {
                setTimeSettingsOpen(open);
            if (open) {
              const currentDaylight = sampleDaylight(sceneRef.current?.time ?? 0, activeEnvironment.daylight, activeEnvironment.daylightMotion);
              setTimeSliderValue([Math.round(currentDaylight.time * 48) * 30 % 1440]);
            }
              }}>
                <PopoverTrigger render={<Button type="button" variant="outline" size="sm" className="time-preview flex-row flex-nowrap items-center" title="Open office time settings"
                  aria-label={`Office time ${daylight.label}; open time settings`} />}>
                  <span className="time-preview-content inline-flex flex-row flex-nowrap items-center gap-2 whitespace-nowrap">
                    <span className="time-icon inline-flex shrink-0 items-center" aria-hidden="true"><Clock3Icon /></span>
                    <span ref={timeValueRef} className="time-value">{daylight.label}</span>
                    <span className="time-arrow inline-flex shrink-0 items-center" aria-hidden="true"><ChevronDownIcon /></span>
                  </span>
                </PopoverTrigger>
                <PopoverContent side="bottom" className="time-popover" align="start" sideOffset={8} aria-label="Office time settings">
                <div className="time-popover-heading"><strong>Office time</strong><span ref={timePopoverValueRef}>{daylight.label}</span></div>
                <label className="time-slider-label" htmlFor="office-time-slider">Preview lighting</label>
                <Slider ref={timeSliderRef} id="office-time-slider" className="time-slider"
                  min={0} max={1410} step={30} value={timeSliderValue}
                  aria-label="Time of day" aria-valuetext={daylight.label}
                  onFocus={() => { timeSliderActive.current = true; }}
                  onBlur={() => { timeSliderActive.current = false; }}
                  onValueChange={values => {
                    const normalizedValues = Array.isArray(values) ? [...values] : [values];
                    setTimeSliderValue(normalizedValues);
                    const selectedTime = Math.round(Number(normalizedValues[0]) / 30) * 30 / 1440;
                    const simulationTime = ((selectedTime - activeEnvironment.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS;
                    if (sceneRef.current) sceneRef.current.time = simulationTime;
                    const selectedDaylight = sampleDaylight(simulationTime, activeEnvironment.daylight, activeEnvironment.daylightMotion);
                    if (timeValueRef.current) timeValueRef.current.textContent = selectedDaylight.label;
                    if (timePopoverValueRef.current) timePopoverValueRef.current.textContent = selectedDaylight.label;
                    forceClockRender(revision => revision + 1);
                    timeLockedRef.current = true;
                    setTimeLocked(true);
                  }} />
                <div className="time-slider-endpoints" aria-hidden="true"><span>00:00</span><span>12:00</span><span>23:30</span></div>
                <AppButton variant="outline" className="time-lock-toggle" type="button" aria-pressed={timeLocked}
                  onClick={() => setTimeLocked(locked => !locked)}>
                  {timeLocked ? <PlayIcon aria-hidden="true" /> : <PauseIcon aria-hidden="true" />}{timeLocked ? "Return to local time" : "Lock lighting"}
                </AppButton>
                <div className="ui-toggle-row"><span>Commute effects</span><Toggle label="Commute effects" checked={commuteEffects}
                  onCheckedChange={setCommuteEffects} /></div>
                </PopoverContent>
              </Popover>
            </div>
            <IconButton type="button" className="theme-toggle" onClick={toggleTheme}
              aria-label={`Switch to ${darkTheme ? "light" : "dark"} theme`}
              title={`HUD appearance: ${themePreference === "system" ? "system" : themePreference}`}>
              {darkTheme ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
        <div className="top-stats" aria-hidden={panelOpen} inert={panelOpen}>
          <Button type="button" size="sm" className="add-agent-button" disabled={firstEmptyDesk === undefined}
            aria-label={officeFull ? `${activeEnvironment.name} full (${deskCount} desks)` : "Add agent"}
            title={officeFull ? `All ${deskCount} desks in ${activeEnvironment.name} are occupied` : "Create an agent and open its setup"}
            onClick={openNewHire}>
            {officeFull ? <>Room full <span className="desk-capacity">({deskCount} desks)</span></> : "+ Add agent"}
          </Button>
          <Button size="sm" ref={activityToggle} type="button" className="system-toggle" aria-expanded={panelOpen} aria-controls="system-panel"
            aria-label={`Manage agents${blocked ? `: ${blocked} agent${blocked === 1 ? "" : "s"} need permission review` : ""}${!connected ? `; ${signLabel}` : ""}`}
            onClick={() => setPanelOpen(true)}>Manage agents
            {(blocked > 0 || !connected) && <span className={`activity-attention ${!connected ? "connection-attention" : ""}`}
              aria-hidden="true">{blocked || "!"}</span>}
            <ChevronDownIcon aria-hidden="true" /></Button>
        </div>
      </header>
      <DrawerContent id="workspace-navigation" container={drawerPortalContainer}
        initialFocus={false}
        className="live-left-drawer h-[var(--drawer-height)] max-h-none"
        contentClassName="workspace-navigation relative inset-auto h-full w-full max-h-full transform-none visible opacity-100 pointer-events-auto bg-transparent border-0 shadow-none rounded-[inherit]"
        style={{ "--drawer-inset": "12px",
          "--drawer-content-width": "var(--hm-management-panel-width)",
          "--drawer-height": "calc(100dvh - 24px)" } as React.CSSProperties}
        role="complementary" aria-label="Overview" aria-hidden={!leftMenuOpen} inert={!leftMenuOpen}>
        <div className="workspace-navigation-header">
          <span>Overview</span>
          <IconButton ref={navigationClose} type="button" className="navigation-close" aria-label="Close Overview"
            onClick={() => { setLeftMenuOpen(false); navigationToggle.current?.focus(); }}>
            <XIcon aria-hidden="true" />
          </IconButton>
        </div>
        <div className="workspace-navigation-content activity-scroll activity-list-scroll">
          {overviewContent}
        </div>
      </DrawerContent>
      </Drawer>
      <div className="layout">
        <section className="world-panel" aria-label="Live Copilot office">
          {!sceneAvailability && <Homes residents={(sdkRoom?.agents ?? []).filter(isActive)
            .filter(agent => isVisibleHome(homeProjection, sdkRoom!.revision, Date.now(),
              { id: agent.id, slot: agent.deskIndex, session: agent.sessionId, archived: agent.archived }))
            .map(agent => ({ slot: agent.deskIndex, name: agentName(sdkRoom, agent), session: agent.sessionId,
              appearance: agentArt(sdkRoom, agent),
              characterId: effectiveAgentCharacterDefinitionId(personaFor(sdkRoom, agent) ?? {}) }))} project={projectCommute}
            select={selectActor} commuteEffects={commuteEffects} />}
          <div ref={host} className="world-host">
            {sceneAvailability && <Alert className="absolute top-1/2 left-1/2 z-10 w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 shadow-sm" role="status">
              <AlertTitle>{sceneAvailability === "context-lost" ? "Reconnecting the 3D office" : "3D office unavailable"}</AlertTitle>
              <AlertDescription>Agent chat and team activity are still available.</AlertDescription>
              <div className="col-start-1 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setSceneAttempt(attempt => attempt + 1)}>
                  Reload 3D office
                </Button>
                <Button type="button" size="sm" onClick={() => { backToActivity(); setPanelOpen(true); }}>Manage agents</Button>
              </div>
            </Alert>}
            {hover && <Badge ref={hoverLabelRef} variant="secondary" className="agent-hover" style={{ left: hover.x, top: hover.y }}>
              {hover.name}{hoveredTeamLabel && ` · ${hoveredTeamLabel}`}
            </Badge>}
            {inspectHover && <Badge variant="secondary" className="agent-hover world-inspect-hover"
              style={{ left: inspectHover.x, top: inspectHover.y }}>{inspectHover.action === "open-team-update"
                ? inspectHover.title : `Inspect ${inspectHover.title}`}</Badge>}
            <Popover open={!!sceneInspectPopover} onOpenChange={open => { if (!open) setSceneInspectPopover(null); }}>
              {sceneInspectPopover && <PopoverTrigger tabIndex={-1}
                aria-label={`Inspect ${sceneInspectPopover.interaction.title}`}
                className="scene-desk-popover-anchor"
                style={{ left: sceneInspectPopover.x, top: sceneInspectPopover.y }} />}
              <PopoverContent className="scene-inspect-popover" side="bottom" align="start" sideOffset={8}
                aria-label={sceneInspectPopover?.interaction.title ?? "Room detail"}>
                <PopoverTitle>{sceneInspectPopover?.interaction.title}</PopoverTitle>
                <p>{sceneInspectPopover?.interaction.description}</p>
                {sceneInspectPopover?.interaction.action === "open-team-update" && <div className="flex flex-col gap-1.5">
                  {(sdkRoom?.agents ?? []).filter(agent => !agent.archived && teamCoordinationByAgent.has(agent.id))
                    .map(agent => <Button key={agent.id} type="button" size="sm" variant="outline" className="justify-start"
                      onClick={() => {
                        setSceneInspectPopover(null);
                        selectActor(agent.sessionId, { openTeamUpdate: true });
                      }}>{agentName(sdkRoom, agent)} · Team update</Button>)}
                  {!(sdkRoom?.agents ?? []).some(agent => !agent.archived && teamCoordinationByAgent.has(agent.id)) &&
                    <p className="text-sm text-muted-foreground">No active manager team updates yet.</p>}
                </div>}
              </PopoverContent>
            </Popover>
            <Popover open={!!sceneDeskPopover && !!sceneDeskPlacement} onOpenChange={open => { if (!open) setSceneDeskPopover(null); }}>
              {sceneDeskPopover && sceneDeskPlacement && <PopoverTrigger tabIndex={-1}
                aria-label={`Desk ${sceneDeskPlacement.slot + 1} assignment options`}
                className="scene-desk-popover-anchor"
                style={{ left: sceneDeskPopover.x, top: sceneDeskPopover.y }} />}
              <PopoverContent className="scene-desk-popover" side="bottom" align="start" sideOffset={8}
                aria-label={`Assign an agent to desk ${sceneDeskIndex === undefined ? "" : sceneDeskIndex + 1}`}>
                <PopoverTitle>Desk {sceneDeskIndex === undefined ? "" : sceneDeskIndex + 1}</PopoverTitle>
                <p className="scene-desk-popover-copy">Currently here: {activeAgents.find(agent => agent.deskIndex === sceneDeskIndex)
                  ? agentName(sdkRoom, activeAgents.find(agent => agent.deskIndex === sceneDeskIndex)!) : "Empty"}</p>
                <div className="scene-desk-assignee-list">
                  {(sdkRoom?.agents ?? []).map(agent => {
                    const currentDesk = sceneDeskIndex !== undefined && agent.deskIndex === sceneDeskIndex;
                    const occupant = activeAgents.find(candidate => candidate.deskIndex === sceneDeskIndex);
                    return <AppButton key={agent.id} type="button" variant={currentDesk ? "secondary" : "outline"}
                      className="scene-desk-assignee" disabled={deskBusy || currentDesk || (agent.archived && (officeFull || !!occupant))}
                      onClick={async () => {
                        if (!sceneDeskPopover || sceneDeskIndex === undefined || currentDesk) return;
                        setDeskBusy(true);
                        const moved = await act(agent.archived ? "restore" : "move-desk", { agentId: agent.id, deskIndex: sceneDeskIndex,
                          expectedDeskIndex: agent.deskIndex ?? agent.lastDeskIndex ?? null, expectedOccupantId: occupant?.id ?? null });
                        setDeskBusy(false);
                        if (moved) setSceneDeskPopover(null);
                      }}>
                      <span>{agentName(sdkRoom, agent)}</span>
                      <span className="scene-desk-assignee-status">{currentDesk ? "Here" : agent.archived ? "Restore here" : `Desk ${(agent.deskIndex ?? 0) + 1}`}</span>
                    </AppButton>;
                  })}
                </div>
                <div className="scene-desk-popover-footer">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSceneDeskPopover(null)}>Cancel</Button>
                </div>
              </PopoverContent>
            </Popover>
            <div ref={furnitureActionsRef} className="scene-furniture-actions" hidden={!furnitureHover}
              style={{ left: furnitureHover?.x, top: furnitureHover?.y }}
              onPointerEnter={() => {
                if (furnitureHoverTimer.current !== null) window.clearTimeout(furnitureHoverTimer.current);
                furnitureHoverTimer.current = null;
              }}
              onPointerLeave={() => {
                furnitureHoverTimer.current = window.setTimeout(() => {
                  sceneFurnitureHoverRef.current = null;
                  setFurnitureHover(null);
                }, 160);
              }}>
              {furnitureHover && (() => {
                const occupant = activeAgents.find(agent => agent.deskIndex === furnitureHover.deskIndex);
                const firstName = occupant ? agentName(sdkRoom, occupant).trim().split(/\s+/)[0] : null;
                const teamStatus = occupant ? teamCoordinationByAgent.get(occupant.id) : undefined;
                const recoveryDetail = occupant && ["error", "interrupted"].includes(occupant.phase) ? occupant.activity : undefined;
                return <div className="scene-furniture-control" role="group"
                  data-affordance={furnitureHover.affordance} data-workstation-placement={furnitureHover.placementId}
                  aria-label={`Desk ${furnitureHover.deskIndex + 1}`}>
                  <Button type="button" size="sm" variant="outline" className="scene-desk-trigger"
                    onClick={() => openSceneDeskPopover(furnitureHover.deskIndex)}>Desk {furnitureHover.deskIndex + 1}</Button>
                  <Button type="button" size="sm" variant="outline" className="scene-computer-trigger" disabled={!occupant}
                    title={recoveryDetail ? `${agentName(sdkRoom, occupant)}: ${recoveryDetail}` : undefined}
                    onClick={() => {
                      if (!occupant) return;
                      selectActor(occupant.sessionId);
                      setCanvasOpen(true);
                      setCanvasLayoutOpen(true);
                    }}>{firstName ? `${firstName}'s computer` : "Available computer"}</Button>
                  {occupant && teamStatus && hasTeamDeskNotice(teamStatus.tone) &&
                    <Button type="button" size="icon-sm" variant="secondary"
                      title={`Team update: ${teamStatus.shortLabel}`}
                      aria-label={`Open ${agentName(sdkRoom, occupant)}'s team update: ${teamStatus.detail}`}
                      data-team-state={teamStatus.tone}
                      onClick={() => selectActor(occupant.sessionId, { openTeamUpdate: true })}>
                      <UsersIcon aria-hidden="true" />
                    </Button>}
                </div>;
              })()}
            </div>
            {activeAgents.map(agent => {
              const actor = actors.find(item => item.key === agent.sessionId);
              const inMeeting = sceneMeeting?.participantIds.includes(agent.id) ?? false;
              const teamStatus = teamCoordinationByAgent.get(agent.id);
              return <div key={agent.id} hidden className="keyboard-agent-actions" ref={target => {
                if (target) agentFocusTargets.current.set(agent.deskIndex, target);
                else agentFocusTargets.current.delete(agent.deskIndex);
              }}>
                <button type="button" className="keyboard-agent-target"
                  data-agent-desk={agent.deskIndex}
                  data-meeting-participant={inMeeting || undefined}
                  aria-label={`Chat with ${actor?.name ?? "agent"} at desk ${agent.deskIndex + 1}${inMeeting ? `; in ${sceneMeeting?.kind}` : ""}`}
                  onFocus={() => {
                    try {
                      const point = worldRef.current?.projectAgent(agent.deskIndex);
                      hoverDeskRef.current = agent.deskIndex;
                      if (point && actor) setHover({ sessionId: actor.key,
                        name: `${actor.name}${inMeeting ? ` · ${sceneMeeting?.kind}` : ""}`, ...point });
                    } catch (error) { reportSceneFailure.current?.(error); }
                  }}
                  onBlur={() => {
                    if (selectedRef.current !== agent.sessionId) {
                      hoverDeskRef.current = null;
                      setHover(null);
                    }
                  }}
                  onClick={() => selectActor(agent.sessionId)} />
                {teamStatus && hasTeamDeskNotice(teamStatus.tone) &&
                  <Button type="button" size="sm" variant="secondary" className="keyboard-team-target"
                    aria-label={`Open ${actor?.name ?? agentName(sdkRoom, agent)}'s team update: ${teamStatus.detail}`}
                    onClick={() => selectActor(agent.sessionId, { openTeamUpdate: true })}>
                    <UsersIcon aria-hidden="true" /> Team update
                  </Button>}
              </div>;
            })}
            {sceneMeeting && <div className="world-callout live-callout" role="status" aria-live="polite">
              <AppButton variant="ghost" type="button" className="office-status-link"
                onClick={() => openTeamHandoff(sceneMeeting)}>
                {sceneMeeting.kind === "review" ? "Review" : "Meeting"} · {sceneMeeting.participantIds.length} agents
              </AppButton>
            </div>}
          </div>
        </section>
        <DrawerContent id="system-panel" container={drawerPortalContainer}
          finalFocus={() => {
            if (!storeReturnClosing.current) return true;
            storeReturnClosing.current = false;
            const target = storeEntry.current;
            target?.scrollIntoView({ block: "nearest" });
            return target;
          }}
        className="live-sidebar-popup h-[var(--drawer-height)] max-h-none"
          contentClassName={`sidebar activity-panel sidebar-open ${selectedAgent ? "chat-open" : ""} relative inset-auto h-full w-full max-h-full transform-none border-0 rounded-[inherit] bg-transparent p-0 shadow-none`}
        style={{ "--drawer-inset": "12px",
            "--drawer-content-width": selectedAgent
              ? canvasLayoutOpen
              ? "var(--hm-canvas-panel-width)"
              : "var(--hm-chat-panel-width)"
              : "var(--hm-management-panel-width)",
            "--drawer-height": "calc(100dvh - 24px)",
            "--hm-canvas-panel-width": "calc(100vw - 24px)",
            "--hm-chat-column-width": `min(${preferredChatWidth}px, calc(100vw - 24px))` } as React.CSSProperties}
          role="complementary"
          aria-label={selectedAgent ? `${selectedActor?.name ?? "Agent"} ${setupOpen ? "profile setup" : settingsOpen ? "settings" : "conversation"}` :
            tab === "store" ? "Store" : tab === "meetings" ? focusedHandoff ? "Handoff" : "Meetings" : "Agents"}
          aria-hidden={!panelOpen} inert={!panelOpen}>
          <ResizablePanelGroup groupRef={canvasGroupRef} id="agent-panel-split" orientation="horizontal"
            defaultLayout={{ codeCanvas: 0, conversation: 100 }} className="agent-panel-split">
          <ResizablePanel id="codeCanvas" defaultSize={0} minSize={canvasLayoutOpen ? "35" : 0} maxSize="82" collapsible className="code-canvas-panel">
          <div className="canvas-panel-inner">
          {selectedAgent && !setupOpen && !settingsOpen && <section id="agent-canvas" className="agent-canvas"
            aria-label={combinedReviewMeetingId ? "Combined team changes" : "Code changes canvas"} aria-hidden={!canvasOpen} inert={!canvasOpen}>
            <div className="agent-canvas-heading">
              <IconButton type="button" className="canvas-header-toggle"
                aria-expanded={canvasOpen} aria-controls="agent-canvas"
                aria-label={`${canvasOpen ? "Close" : "Open"} code canvas`} title={`${canvasOpen ? "Close" : "Open"} code canvas`} onClick={toggleCanvas}>
                <PanelLeftCloseIcon aria-hidden="true" />
              </IconButton>
              <MonitorIcon className="canvas-heading-code-icon" aria-hidden="true" />
              <span title={combinedHandoff?.agenda}>{combinedReviewMeetingId ? "Team changes" : "Computer"}</span>
              {combinedReviewMeetingId ? <Badge variant="secondary" className="computer-app-indicator">Saved result</Badge> :
                <Tabs className="computer-app-switcher" value={computerApp} onValueChange={value => {
                  if (value === "code" || value === "history" || value === "preview") setComputerApp(value);
                }}>
                  <TabsList className="computer-app-switcher-list" aria-label="Computer apps">
                    <TabsTrigger className="computer-app-switcher-tab" value="code" title="Code changes">
                      <CodeXmlIcon aria-hidden="true" /><span>Code</span>
                    </TabsTrigger>
                    <TabsTrigger className="computer-app-switcher-tab" value="history" title="Run history">
                      <TerminalIcon aria-hidden="true" /><span>History</span>
                    </TabsTrigger>
                    <TabsTrigger className="computer-app-switcher-tab" value="preview" title="Branch preview">
                      <MonitorIcon aria-hidden="true" /><span>Preview</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>}
              <div className="agent-canvas-heading-actions">
                {computerApp === "code" && reviewableCodeTask && <Button ref={taskReviewTrigger} type="button" size="sm" variant="outline"
                  aria-expanded={!!activeTaskReview} aria-controls={activeTaskReview ? "computer-task-review" : undefined}
                  onClick={() => activeTaskReview ? closeTaskReview() : setTaskReviewId(reviewableCodeTask.id)}>
                  {activeTaskReview ? "Close review" : "Review result"}
                </Button>}
                {diffSnapshot?.workingTreeDirty && <Badge variant="secondary" className="canvas-publication-status"
                  title="This branch has staged or unstaged edits in its local workspace that are not committed yet.">
                  Uncommitted edits
                </Badge>}
                {diffSnapshot?.publication?.status === "pushed" && <Badge variant="outline" className="canvas-publication-status"
                  title={diffSnapshot.publication.commit?.toLowerCase() === diffSnapshot.headCommit?.toLowerCase()
                    ? `Local and GitHub branch tips match at ${diffSnapshot.headCommit?.slice(0, 7)}. Uncommitted edits are shown separately.`
                    : `GitHub reports ${diffSnapshot.publication.commit?.slice(0, 7) ?? "a branch tip"}; local tip is ${diffSnapshot.headCommit?.slice(0, 7) ?? "unknown"}.`}>
                  {diffSnapshot.publication.commit?.toLowerCase() === diffSnapshot.headCommit?.toLowerCase()
                    ? "Branch synced" : diffSnapshot.headCommit ? "Branch differs" : "Branch on GitHub"}
                </Badge>}
                {diffSnapshot?.publication?.status === "local" && <Badge variant="outline" className="canvas-publication-status"
                  title="GitHub confirmed this branch has not been pushed yet">
                  Local branch
                </Badge>}
                {diffSnapshot?.pullRequest && <>
                  <Badge variant={diffSnapshot.pullRequest.state === "merged" && prEvidenceScope === "current" ? "default" : "secondary"}
                    className="canvas-publication-status" title={`GitHub checked ${new Date(diffSnapshot.pullRequest.checkedAt).toLocaleString()}`}>
                    {diffSnapshot.pullRequest.state === "merged" ? "PR merged" :
                      diffSnapshot.pullRequest.state === "closed" ? "PR closed" :
                        diffSnapshot.pullRequest.draft ? "Draft PR" : "PR open"}
                  </Badge>
                  {prEvidenceScope !== "current" && (diffSnapshot.pullRequest.review !== "none" ||
                    diffSnapshot.pullRequest.checks !== "unknown" || diffSnapshot.pullRequest.state === "merged") &&
                    <Badge variant="outline" className="canvas-publication-status">
                      {prEvidenceScope === "different" ? "PR status is for a different commit" :
                        prEvidenceScope === "committed-only" ? "PR status covers committed code only" : "PR code match unverified"}
                    </Badge>}
                  {prEvidenceScope === "current" && diffSnapshot.pullRequest.review !== "none" && <Badge
                    variant={diffSnapshot.pullRequest.review === "changes-requested" ? "destructive" : "outline"}
                    className="canvas-publication-status">
                    {diffSnapshot.pullRequest.review === "approved" ? "Review approved" :
                      diffSnapshot.pullRequest.review === "changes-requested" ? "Changes requested" : "Review needed"}
                  </Badge>}
                  {prEvidenceScope === "current" && diffSnapshot.pullRequest.checks !== "unknown" && <Badge
                    variant={diffSnapshot.pullRequest.checks === "failing" ? "destructive" :
                      diffSnapshot.pullRequest.checks === "passing" ? "default" : "outline"}
                    className="canvas-publication-status">
                    {diffSnapshot.pullRequest.checks === "passing" ? "Checks passing" :
                      diffSnapshot.pullRequest.checks === "failing" ? "Checks failing" : "Checks pending"}
                  </Badge>}
                </>}
                {diffSnapshot?.pullRequestUrl && <Button size="sm" className="canvas-pull-request-link"
                  render={<a href={diffSnapshot.pullRequestUrl} target="_blank" rel="noreferrer" />}>
                  {combinedReviewMeetingId ? "Team pull request" : "Pull request"} <ArrowUpRightIcon aria-hidden="true" />
                </Button>}
                {combinedReviewMeetingId && combinedReturnManager && <Button type="button" size="sm" variant="outline"
                  className="canvas-team-update-link"
                  aria-label={`Back to ${agentName(sdkRoom, combinedReturnManager)}'s Team update`}
                  onClick={() => selectActor(combinedReturnManager.sessionId, { openTeamUpdate: true })}>
                  <ArrowLeftIcon aria-hidden="true" /> Team update
                </Button>}
                {!combinedReviewMeetingId && <div className="canvas-branch-picker">
                  <Select value={selectedDiffBranch || diffSnapshot?.branch || "__no_agent_branches__"}
                    onValueChange={branch => {
                      if (!branch || branch === "__no_agent_branches__") return;
                      setTaskReviewId(null);
                      const nextBranch = branch;
                      const matchingTask = [...(sdkRoom?.tasks ?? [])].reverse().find(task =>
                        (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
                        task.repository?.toLowerCase() === selectedCodeRepository && task.branch === nextBranch);
                      if (matchingTask) {
                        setSelectedDiffTaskId(matchingTask.id);
                        try { window.localStorage.setItem(diffTaskPreferenceKey(selectedAgent!.id), matchingTask.id); }
                        catch { /* Keep task selection session-only when storage is unavailable. */ }
                      }
                      selectedDiffBranchRef.current = nextBranch;
                      setSelectedDiffBranch(nextBranch);
                      setSelectedDiffPath("");
                      setAgentDiff(current => ({
                        snapshot: current.snapshot ? {
                          ...current.snapshot,
                          available: false,
                          files: [],
                          reason: `Loading changes for ${nextBranch}…`,
                        } : null,
                        loading: true,
                        error: null,
                        updatedAt: null,
                      }));
                      if (nextBranch) {
                        try { window.localStorage.setItem(diffBranchPreferenceKey(selectedAgent!.id, selectedCodeRepository), nextBranch); } catch { /* Storage is optional. */ }
                      }
                    }}>
                    <SelectTrigger aria-label="Branch" size="sm" className="canvas-branch-select">
                      <SelectValue placeholder={agentDiff.loading ? "Loading branches…" : "No agent branches yet"} />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {branchOptions.length ? branchOptions.map(branch => <SelectItem key={branch} value={branch} className="canvas-branch-option">
                        <span className="canvas-branch-option-label" title={branch}>{branch}</span>
                      </SelectItem>) :
                        <SelectItem value="__no_agent_branches__" disabled>No agent branches yet</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>}
              </div>
            </div>
            {computerApp === "history" ? <Suspense fallback={<div className="canvas-diff-loading" role="status">Loading run history…</div>}>
              <RunHistory task={activeCodeTask ?? null} />
            </Suspense> : computerApp === "preview" ? <section className="computer-preview" aria-label="Branch preview">
              {taskPreview && activeCodeTask?.id === taskPreview.taskId &&
                (selectedDiffBranch || diffSnapshot?.branch) === taskPreview.branch ? <>
                  <div className="computer-preview-toolbar">
                    <Badge variant="secondary"><span className="computer-preview-live-dot" /> Preview · {taskPreview.branch}</Badge>
                    <div>
                      <Button type="button" variant="outline" size="sm" render={<a href={taskPreview.url} target="_blank" rel="noreferrer" />}>Open in new tab <ArrowUpRightIcon aria-hidden="true" /></Button>
                      <Button type="button" variant="outline" size="sm" disabled={taskPreviewLoading} onClick={async () => {
                        setTaskPreviewLoading(true);
                        try {
                          await apiFetch("/api/task-preview", { method: "POST", headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "stop", taskId: taskPreview.taskId, branch: taskPreview.branch }) });
                          setTaskPreview(null);
                        } catch (error) { setTaskPreviewError(error instanceof Error ? error.message : String(error)); }
                        finally { setTaskPreviewLoading(false); }
                      }}><SquareIcon aria-hidden="true" /> Stop preview</Button>
                    </div>
                  </div>
                  <iframe className="computer-preview-frame" src={taskPreview.url} title={`Preview of ${taskPreview.branch}`}
                    sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />
                </> : <Empty className="canvas-diff-empty" role="status">
                  <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true">{taskPreviewLoading ? <LoaderCircleIcon className="animate-spin" /> : <MonitorIcon />}</EmptyMedia>
                    <EmptyTitle>{taskPreviewLoading ? "Starting this branch…" : "Preview the agent’s work"}</EmptyTitle>
                    <EmptyDescription>{activeCodeTask ? "Run the project’s development server in this approved branch and inspect it here." : "An agent branch with Edit access is needed before a preview can start."}</EmptyDescription>
                  </EmptyHeader>
                  <p className="computer-preview-policy" role="status">{taskPreviewPolicy.description}</p>
                  {taskPreviewError && <Alert variant="destructive" className="computer-preview-error"><AlertDescription>{taskPreviewError}</AlertDescription></Alert>}
                  <Button type="button" size="sm" disabled={!activeCodeTask || taskPreviewLoading || !taskPreviewPolicy.available} onClick={async () => {
                    if (!activeCodeTask) return;
                    setTaskPreviewLoading(true); setTaskPreviewError("");
                    try {
                      const response = await apiFetch("/api/task-preview", { method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "start", taskId: activeCodeTask.id, branch: selectedDiffBranch || diffSnapshot?.branch || activeCodeTask.branch }) });
                      const result = await response.json() as { url?: string; branch?: string; error?: string };
                      if (!response.ok || !result.url || !result.branch) throw new Error(result.error || `Preview could not start (${response.status}).`);
                      setTaskPreview({ taskId: activeCodeTask.id, branch: result.branch, url: result.url });
                    } catch (error) { setTaskPreviewError(error instanceof Error ? error.message : String(error)); }
                    finally { setTaskPreviewLoading(false); }
                  }}><PlayIcon aria-hidden="true" /> Start preview</Button>
                </Empty>}
            </section> : <div className="canvas-change-view" aria-label="Code changes">
              {activeCodeTask && <div className="canvas-check-toolbar" aria-label="Run a project check">
                <span className="canvas-check-note">{taskCheckPolicy.description}</span>
                <Select value={taskCheckName} onValueChange={value => setTaskCheckName(value ?? "")} disabled={taskCheckBusy || !taskCheckOptions.length}>
                  <SelectTrigger size="sm" aria-label="Project check" className="canvas-check-select">
                    <SelectValue placeholder={taskCheckOptions.length ? "Choose a check" : "No supported checks"} />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {taskCheckOptions.map(check => <SelectItem key={check.name} value={check.name}>{check.label}</SelectItem>)}
                    {!taskCheckOptions.length && <SelectItem value="__none__" disabled>No supported checks</SelectItem>}
                  </SelectContent>
                </Select>
                {taskCheckProfiles.length > 1 && <Select value={taskCheckProfileId}
                  onValueChange={value => setTaskCheckProfileId(value ?? "")} disabled={taskCheckBusy}>
                  <SelectTrigger size="sm" aria-label="Project check profile" className="canvas-check-select">
                    <SelectValue placeholder="Choose a check profile" />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {taskCheckProfiles.map(profile => <SelectItem key={profile.id} value={profile.id}>
                      {profile.label} · {profile.checks.length} checks
                    </SelectItem>)}
                  </SelectContent>
                </Select>}
                {taskCheckBusy ? <Button type="button" size="sm" variant="outline"
                  disabled={!currentTaskCheck?.running || currentTaskCheck.stopping} onClick={() => runTaskCheck("stop")}>
                  <SquareIcon aria-hidden="true" /> {currentTaskCheck?.stopping ? "Stopping check…" : "Stop check"}
                </Button> : <Button type="button" size="sm" disabled={!taskCheckPolicy.available || !taskCheckName || !taskCheckOptions.some(check => check.name === taskCheckName)}
                  onClick={() => void runTaskCheck("run")}><PlayIcon aria-hidden="true" /> Run check</Button>}
                {!taskCheckBusy && taskCheckProfile && <Button type="button" size="sm" variant="secondary"
                  disabled={!taskCheckPolicy.available} onClick={() => void runTaskCheck("run-recommended")}>
                  <PlayIcon aria-hidden="true" /> Run {taskCheckProfiles.length > 1 ? "profile" : "recommended"} ({taskCheckProfile.checks.length})
                </Button>}
                {taskCheckResult && <Badge className="canvas-check-result" variant={checkFreshness !== "current" ? "secondary" : taskCheckResult.result === "passed" ? "default" : taskCheckResult.result === "failed" ? "destructive" : "secondary"}
                  role="status">Harness check · {taskCheckResult.result} · {checkFreshness === "current" ? "matches last diff" :
                    checkFreshness === "stale" ? "earlier code; rerun" : "code match unverified"}</Badge>}
              </div>}
              {taskCheckProfileWarning && <Alert variant="destructive" className="canvas-diff-notice"><AlertDescription>{taskCheckProfileWarning}</AlertDescription></Alert>}
              {taskCheckError && <Alert variant="destructive" className="canvas-diff-notice"><AlertDescription>{taskCheckError}</AlertDescription></Alert>}
              {currentTaskCheck?.error && <Alert variant="destructive" className="canvas-diff-notice"><AlertDescription>{currentTaskCheck.error}</AlertDescription></Alert>}
              {taskCheckResult?.output && <details className="canvas-check-output">
                <summary>{taskCheckResult.summary}</summary>
                <pre>{taskCheckResult.output}</pre>
              </details>}
              {agentDiff.error && <Alert variant="destructive" className="canvas-diff-notice canvas-diff-error">
                <AlertDescription>
                  {agentDiff.error}
                  {combinedReviewMeetingId && combinedCanRead && <Button type="button" size="xs" variant="outline"
                    onClick={() => setCombinedDiffRetry(current => current + 1)}>Retry</Button>}
                </AlertDescription>
              </Alert>}
              {!diffSnapshot && !agentDiff.error && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true">{agentDiff.loading ? <LoaderCircleIcon className="animate-spin" /> : <GitBranchIcon />}</EmptyMedia>
                  <EmptyTitle>{combinedReviewMeetingId ? "Loading combined changes" :
                    agentDiff.loading ? "Loading code changes" : "Waiting for code changes"}</EmptyTitle>
                  {!combinedReviewMeetingId && <EmptyDescription>Code changes will appear here as the agent works on its branch.</EmptyDescription>}
                </EmptyHeader>
              </Empty>}
              {diffSnapshot && !diffSnapshot.available && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true"><CodeXmlIcon /></EmptyMedia>
                  <EmptyTitle>{diffSnapshot.branches?.length === 0 ? "No agent branches yet" : "Review changes as they happen"}</EmptyTitle>
                  <EmptyDescription>{diffSnapshot.reason}</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {diffSnapshot?.available && diffFiles.length === 0 && (agentDiff.loading || agentDiff.error) && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true">{agentDiff.loading ? <LoaderCircleIcon className="animate-spin" /> : <CircleAlertIcon />}</EmptyMedia>
                  <EmptyTitle>{agentDiff.loading ? "Checking for code changes" : "Could not check for new changes"}</EmptyTitle>
                  <EmptyDescription>{agentDiff.loading ? "HappyMachines is refreshing the saved branch summary." : "The last saved branch summary was clean; the latest diff could not be checked."}</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {diffSnapshot?.available && diffFiles.length === 0 && !agentDiff.loading && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true"><CheckIcon /></EmptyMedia>
                  <EmptyTitle>{combinedReviewMeetingId ? "No displayable changes" : "No code changes yet"}</EmptyTitle>
                  {!combinedReviewMeetingId && <EmptyDescription>This branch is clean. New and edited files will show up here automatically.</EmptyDescription>}
                </EmptyHeader>
              </Empty>}
              {canvasOpen && diffSnapshot?.available && activeDiffFile && agentDiff.loading && !activeDiffFile.patch && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true"><LoaderCircleIcon className="animate-spin" /></EmptyMedia>
                  <EmptyTitle>{agentDiff.loading ? "Loading the latest diff" : "Latest diff unavailable"}</EmptyTitle>
                  <EmptyDescription>{agentDiff.loading ? "The saved file list is here while HappyMachines checks the current branch." : "The saved file list is still available, but the current code could not be loaded."}</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {canvasOpen && diffSnapshot?.available && activeDiffFile && !(agentDiff.loading && !activeDiffFile.patch) && !(!activeDiffFile.patch && agentDiff.error) &&
                <Suspense fallback={<div className="canvas-diff-loading" role="status">Loading code changes…</div>}>
                  <CodeDiffWorkspace files={diffFiles} activeFile={activeDiffFile} onSelectFile={setSelectedDiffPath} />
                </Suspense>}
              {diffSnapshot?.truncated && <div className="canvas-diff-truncated" role="status">Showing a bounded preview of this change set.</div>}
            </div>}
          </section>}
          </div>
          </ResizablePanel>
          <ResizableHandle className={`canvas-resize-handle ${canvasLayoutOpen ? "is-visible" : ""}`} disabled={!canvasLayoutOpen} withHandle
            onPointerUp={rememberChatWidth} onKeyUp={rememberChatWidth} />
          <ResizablePanel id="conversation" defaultSize={100} minSize={18} className="conversation-panel">
          <div className="activity-panel-main">
          <div className="activity-header">
            <div className="activity-title-row">
              {selectedAgent ? <IconButton ref={setupOpen || settingsOpen ? agentDetailBack : undefined}
                type="button" className="chat-back"
                title={returnManager && !setupOpen && !settingsOpen ? `Back to ${agentName(sdkRoom, returnManager)}` : undefined}
                onClick={setupOpen && selectedPersona?.setupCompleted === false ? backToActivity :
                  setupOpen || settingsOpen ? backToConversation :
                    focusedHandoff ? () => openTeamHandoff(focusedHandoff, handoffRoute?.managerId) :
                      returnManager ? () => selectActor(returnManager.sessionId, { openTeamUpdate: true }) : backToActivity}
                aria-label={setupOpen && selectedPersona?.setupCompleted === false ? "Back to agents" :
                  setupOpen || settingsOpen ? "Back to conversation" :
                    focusedHandoff ? "Back to handoff" :
                      returnManager ? `Back to ${agentName(sdkRoom, returnManager)}` : "Back to agents"}><ArrowLeftIcon aria-hidden="true" /></IconButton> :
                tab === "meetings" && focusedHandoff ? <IconButton type="button" className="chat-back"
                  aria-label={handoffManager ? `Back to ${agentName(sdkRoom, handoffManager)}’s team update` : "Back to meetings"}
                  onClick={() => {
                    if (handoffManager) selectActor(handoffManager.sessionId, { openTeamUpdate: true });
                    else setHandoffRoute(null);
                  }}><ArrowLeftIcon aria-hidden="true" /></IconButton> : (tab === "store" || newHireOpen) &&
                <IconButton ref={storeBack} type="button" className="chat-back"
                  onClick={() => { if (newHireOpen) { setNewHireOpen(false); setActionError(""); } else backToOverview(); }}
                  aria-label={newHireOpen ? "Back to agents" : "Back to Overview"}><ArrowLeftIcon aria-hidden="true" /></IconButton>}
              <h2>{newHireOpen ? "Add agent" : selectedAgent ? settingsOpen ? "Agent settings" : setupOpen && selectedPersona?.setupCompleted !== false ?
                "Edit agent" : selectedActor?.name : tab === "store" ? "Store" : tab === "meetings" ? focusedHandoff ? "Handoff" : "Meetings" : "Agents"}</h2>
              {selectedAgent && !(showTeamUpdate && selectedAgent.phase === "idle") &&
                <Badge variant="secondary" className={`activity-tag chat-status status-${selectedActor?.status}`}>
                  {selectedAgent.archived ? "Archived" :
                    selectedAgent.sessionConnection === "paused" ? "Connection paused" :
                    selectedAgent.sessionStartup === "starting" || selectedAgent.sessionConnection === "starting" ? "Starting" :
                      selectedAgent.sessionStartup === "failed" ? "Setup failed" :
                        selectedAgent.phase === "error" && /^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity) ?
                          "Reconnecting" : selectedAgent.sessionConnection === "failed" && selectedAgent.phase !== "error" ?
                            "Needs attention" : selectedAgent.phase}
                </Badge>}
              {showTeamUpdate && selectedTeamStatus && selectedAgent && <Popover key={selectedAgent.id}
                open={teamUpdateOpenFor === selectedAgent.id}
                triggerId={`team-update-${selectedAgent.id}`}
                onOpenChange={open => {
                  setTeamUpdateOpenFor(open ? selectedAgent.id : null);
                }}>
                <PopoverTrigger id={`team-update-${selectedAgent.id}`} render={<Button type="button" variant="secondary"
                  size={showTeamStatusLabel ? "xs" : "icon-xs"}
                  className="chat-status" data-team-state={selectedTeamStatus.tone}
                  title="Team update" aria-label={`Team update: ${selectedTeamStatus.detail}`}>
                  <UsersIcon aria-hidden="true" data-icon="inline-start" />
                  {showTeamStatusLabel && <span className="max-w-28 truncate">{selectedTeamStatus.shortLabel}</span>}
                </Button>} />
                <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
                  <PopoverHeader>
                    <PopoverTitle>Team update</PopoverTitle>
                    <ContractorList contractors={contractorsFor(sdkRoom?.tasks ?? [], selectedAgent.id)} />
                    <PopoverDescription>
                      {selectedTeamStatus.detail}
                      {selectedTeamUpdatedAt ? <time className="mt-1 block text-xs text-muted-foreground"
                        dateTime={new Date(selectedTeamUpdatedAt).toISOString()}>
                        {workUpdateLabel(selectedTeamUpdatedAt, recoveryNow)}
                      </time> : null}
                    </PopoverDescription>
                  </PopoverHeader>
                  {selectedTeamStatus.updates.some(update => update.meetingId) &&
                    <Button type="button" size="xs" variant="outline" className="self-start"
                      disabled={!connected || requestingTeamRecap || teamRecapQueued || teamRecapRunning ||
                        selectedAgent.sessionStartup === "failed" || selectedAgent.phase === "error"}
                      onClick={() => void requestTeamRecap(selectedAgent.id, selectedTeamStatus.newestUnseenResult)}>
                      {requestingTeamRecap ? "Requesting recap…" : teamRecapQueued ? "Recap queued" :
                        teamRecapRunning ? "Writing recap…" : "Ask for a recap"}
                    </Button>}
                  {selectedTeamStatus.newestUnseenResult !== undefined && <Button type="button" size="xs" variant="ghost"
                    className="self-start" onClick={() => {
                      markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                      setTeamUpdateOpenFor(null);
                    }}>Mark new results read</Button>}
                  <ul className="flex max-h-[min(28rem,60dvh)] flex-col gap-3 overflow-y-auto">
                    {selectedTeamStatus.updates.map((update, index) => {
                      const meeting = update.meetingId ? meetings.find(item => item.id === update.meetingId) : undefined;
                      const delivery = meeting?.integrationWorktree;
                      return <li key={update.id} className="flex min-w-0 flex-col gap-1.5">
                        {!!index && <Separator />}
                        <TeamUpdateGoal goal={update.goal} />
                        {update.orchestrationRootWorkItemId && (update.canStopOrchestration || update.orchestrationStopped) &&
                          <Button type="button" size="xs" variant="outline" className="self-start"
                            disabled={!connected || update.orchestrationStopped}
                            onClick={() => void act("/api/team-stop", { workItemId: update.orchestrationRootWorkItemId })}>
                            {update.orchestrationStopped ? "Team request stopped" :
                              update.orchestrationStopPending ? "Retry team stop" : "Stop team request"}
                          </Button>}
                        {update.teammates?.length ? <ul className="divide-y rounded-lg border">
                          {update.teammates.map(teammate => {
                            const owner = sdkRoom?.agents.find(agent => agent.id === teammate.agentId);
                            const name = owner ? agentName(sdkRoom, owner) : meetingName(teammate.agentId);
                            const canOpenChat = owner && isActive(owner);
                            const canReview = canOpenChat && teammate.reviewTask &&
                              writableProjectsForAgent(sdkRoom, owner).has(teammate.reviewTask.repository.toLowerCase());
                            const canViewRevision = canOpenChat && teammate.revisionTask &&
                              writableProjectsForAgent(sdkRoom, owner).has(teammate.revisionTask.repository.toLowerCase());
                            const currentCheckIssue = teammate.verification?.current &&
                              (teammate.verification.result === "failed" || teammate.verification.result === "blocked")
                              ? teammate.verification.result : undefined;
                            const retry = canOpenChat && teammate.retry?.assignmentId === owner.assignmentId ? teammate.retry : undefined;
                            const assigned = meeting?.owners.find(item => item.agentId === teammate.agentId);
                            const staleReviewId = teammate.usedEarlierCode && assigned?.assignmentId === owner?.assignmentId
                              ? assigned?.taskId : undefined;
                            const downstreamWork = teammate.nestedWork ?? [];
                            const downstreamCount = downstreamWork.length;
                            const downstreamCounts: Partial<Record<TeamOwnerUpdate["state"], number>> = {};
                            for (const work of downstreamWork) {
                              downstreamCounts[work.state] = (downstreamCounts[work.state] ?? 0) + 1;
                            }
                            const downstreamStatus = teamUpdateCounts(downstreamCounts);
                            const downstreamNewResults = downstreamWork.filter(work => work.newResult).length;
                            return <li key={teammate.agentId} className="grid gap-1.5 p-2">
                              <div className="flex min-w-0 items-center justify-between gap-2">
                                <strong className="truncate text-xs font-medium" title={name}>{name}</strong>
                                <Badge variant={teammate.state === "attention" ? "destructive" :
                                  teammate.newResultAt ? "default" : "secondary"}>
                                  {teamOwnerBadgeLabel(teammate.state, !!teammate.newResultAt)}
                                </Badge>
                              </div>
                              <p className="line-clamp-2 text-xs break-words" title={teammate.brief}>{teammate.brief}</p>
                              {teammate.result && <p className="line-clamp-2 text-xs break-words text-muted-foreground" title={teammate.result}>Result: {teammate.result}</p>}
                              {teammate.reviewAdvisory && <p className="line-clamp-2 text-xs break-words text-muted-foreground" title={teammate.reviewAdvisory}>Review note: {teammate.reviewAdvisory}</p>}
                              {teammate.detail && teammate.detail !== teammate.result && teammate.detail !== teammate.reviewAdvisory &&
                                <p className="line-clamp-2 text-xs break-words text-muted-foreground" title={teammate.detail}>
                                {teammate.state === "working" ? "Progress: " : teammate.state === "queued" ? "Waiting: " : "Status: "}{teammate.detail}
                              </p>}
                              {teammate.verification && <Badge className="self-start" variant={currentCheckIssue ? "destructive" :
                                !teammate.verification.current ? "secondary" : teammate.verification.result === "passed" ? "default" : "secondary"}>
                                {!teammate.verification.current ? "Needs a fresh check" :
                                  teammate.verification.result === "passed" ? "Checks passed" :
                                    teammate.verification.result === "running" ? "Checks running" :
                                      teammate.verification.result === "failed" ? "Check needs attention" : "Check is blocked"}
                              </Badge>}
                              {(teammate.brief || teammate.detail || teammate.verification || teammate.successCriteria?.length ||
                                teammate.usedEarlierCode || teammate.reassignedFrom) &&
                                <details className="text-xs">
                                  <summary className="cursor-pointer text-muted-foreground">
                                    {teammate.detail || teammate.brief ? "Full task and result" : "Work details"}{teammate.successCriteria?.length
                                      ? ` · ${teamSuccessCheckSummary(teammate.successChecks, teammate.successCriteria.length)}` : ""}
                                  </summary>
                                  <div className="mt-1 grid gap-1.5 text-muted-foreground">
                                    {teammate.brief && <p className="break-words text-foreground">Task: {teammate.brief}</p>}
                                    {teammate.result && <p className="break-words text-foreground">Result: {teammate.result}</p>}
                                    {teammate.reviewAdvisory && <p className="break-words">Review note: {teammate.reviewAdvisory}</p>}
                                    {teammate.detail && teammate.detail !== teammate.result && teammate.detail !== teammate.reviewAdvisory &&
                                      <p className="break-words">{teammate.state === "working" ? "Progress" : teammate.state === "queued" ? "Waiting" : "Status"}: {teammate.detail}</p>}
                                    {teammate.verification && <p className={currentCheckIssue ? "text-destructive" : undefined}>
                                      {teammate.verification.source} check · {teammate.verification.result} · {teammate.verification.current ? "current code" : "stale"}
                                      {teammate.verification.summary ? ` · ${teammate.verification.summary}` : ""}
                                    </p>}
                                    {!!teammate.successCriteria?.length && <ul className="grid gap-1 pl-4">
                                      {teammate.successCriteria.map((criterion, criterionIndex) => <li key={`${criterionIndex}-${criterion}`}
                                        className="list-disc break-words">
                                        {criterion}<span className="ml-1.5 font-medium">· {teammate.successChecks
                                          ? teamSuccessCheckLabel(teammate.successChecks[criterionIndex]?.status ?? "not-reviewed") : "not reviewed"}</span>
                                      </li>)}
                                    </ul>}
                                    {teammate.usedEarlierCode && <p>Received code excerpts from an earlier commit.</p>}
                                    {teammate.reassignedFrom && <p>Automatically reassigned from {meetingName(teammate.reassignedFrom)} after the team changed.</p>}
                                  </div>
                                </details>}
                              {!!downstreamCount && <details className="rounded-md border bg-muted/30 p-2">
                                <summary className="cursor-pointer text-[11px] font-medium text-muted-foreground">
                                  Downstream work · {downstreamCount} {downstreamCount === 1 ? "task" : "tasks"}
                                  {downstreamStatus && ` · ${downstreamStatus}`}
                                  {downstreamNewResults > 0 && ` · ${downstreamNewResults} new ${downstreamNewResults === 1 ? "result" : "results"}`}
                                </summary>
                                <div className="mt-2">
                                <ul className="grid gap-2">
                                  {downstreamWork.map(work => {
                                    const nestedAgent = sdkRoom?.agents.find(agent => agent.id === work.agentId);
                                    const nestedName = nestedAgent ? agentName(sdkRoom, nestedAgent) : meetingName(work.agentId);
                                    const canOpenNested = nestedAgent && isActive(nestedAgent);
                                    const canReviewNested = canOpenNested && work.reviewTask &&
                                      writableProjectsForAgent(sdkRoom, nestedAgent).has(work.reviewTask.repository.toLowerCase());
                                    const nestedCheckIssue = work.verification?.current &&
                                      (work.verification.result === "failed" || work.verification.result === "blocked")
                                      ? work.verification.result : undefined;
                                    const nestedMeeting = meetings.find(item => item.id === work.meetingId) ?? meeting;
                                    const nestedRetry = nestedAgent && canOpenNested && work.retry?.assignmentId === nestedAgent.assignmentId
                                      ? work.retry : undefined;
                                    return <li key={work.taskId ?? `${work.meetingId}:${work.agentId}:${work.brief}`}
                                      style={{ marginInlineStart: `${Math.min(Math.max(work.depth - 1, 0), 4) * 0.5}rem` }}
                                      className="flex min-w-0 items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="flex min-w-0 items-center gap-1.5">
                                          <strong className="truncate text-xs font-medium" title={nestedName}>{nestedName}</strong>
                                          <Badge variant={work.state === "attention" ? "destructive" : work.newResult ? "default" : "secondary"}>
                                            {teamOwnerBadgeLabel(work.state, !!work.newResult)}
                                          </Badge>
                                        </div>
                                        <p className="text-xs break-words">{work.brief}</p>
                                        {work.result && <p className="text-xs break-words text-muted-foreground">Result: {work.result}</p>}
                                        {work.reviewAdvisory && <p className="text-xs break-words text-muted-foreground">Review note: {work.reviewAdvisory}</p>}
                                        {work.detail && work.detail !== work.result && work.detail !== work.reviewAdvisory &&
                                          <p className="text-xs break-words text-muted-foreground">
                                          {work.state === "working" ? "Progress: " : work.state === "queued" ? "Waiting: " : "Status: "}{work.detail}
                                        </p>}
                                        {work.verification && <p className={`text-xs break-words ${nestedCheckIssue
                                          ? "text-destructive" : "text-muted-foreground"}`}>
                                          {work.verification.source} check · {work.verification.result} · {work.verification.current ? "current code" : "stale"}
                                          {work.verification.summary ? ` · ${work.verification.summary}` : ""}
                                        </p>}
                                        {!!work.successCriteria?.length && <details className="text-xs">
                                          <summary className="cursor-pointer text-muted-foreground">
                                            {teamSuccessCheckSummary(work.successChecks, work.successCriteria.length)}
                                          </summary>
                                          <ul className="mt-1 grid gap-1 pl-4 text-muted-foreground">
                                            {work.successCriteria.map((criterion, criterionIndex) => <li key={`${criterionIndex}-${criterion}`}
                                              className="list-disc break-words">
                                              {criterion}<span className="ml-1.5 font-medium">· {work.successChecks
                                                ? teamSuccessCheckLabel(work.successChecks[criterionIndex]?.status ?? "not-reviewed") : "not reviewed"}</span>
                                            </li>)}
                                          </ul>
                                        </details>}
                                      </div>
                                      {nestedAgent && nestedRetry && nestedMeeting && <Button type="button" size="xs" variant="outline"
                                        disabled={meetingBusy || !connected || retryingTeamOwner === `${nestedMeeting.id}:${nestedAgent.id}`}
                                        aria-label={`Retry ${nestedName}'s task`}
                                        onClick={() => void retryTeamOwner(nestedMeeting.id, nestedAgent.id, nestedRetry.taskId)}>
                                        {retryingTeamOwner === `${nestedMeeting.id}:${nestedAgent.id}` ? "Retrying…" : "Retry task"}
                                      </Button>}
                                      {canOpenNested && nestedMeeting && <Button type="button" size="xs" variant="outline"
                                        disabled={!connected} aria-label={canReviewNested ? nestedCheckIssue
                                          ? `Inspect ${nestedName}'s ${nestedCheckIssue} check and changes` : `Review ${nestedName}'s changes`
                                          : `Open ${nestedName}'s chat`}
                                        onClick={() => {
                                          markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                                          openTeamOwner(selectedAgent.id, { agentId: work.agentId, brief: work.brief,
                                            state: work.state, taskId: work.taskId,
                                            ...(canReviewNested ? { reviewTask: work.reviewTask } : {}) }, nestedMeeting);
                                        }}>{canReviewNested ? nestedCheckIssue ? "Inspect check" : "Review" : "Open"}</Button>}
                                    </li>;
                                  })}
                                </ul>
                                </div>
                              </details>}
                              {canOpenChat && meeting && <div className="flex flex-wrap gap-1.5">
                                {staleReviewId && <Button type="button" variant="outline" size="xs" disabled={meetingBusy || !connected}
                                  aria-label={`Ask ${name} to review the latest code`}
                                  onClick={async () => {
                                    markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                                    if (await meetingAction("meeting-review-refresh", {
                                      meetingId: meeting.id, agentId: owner.id, taskId: staleReviewId,
                                    })) setMeetingPreview(current => current?.meetingId === meeting.id ? null : current);
                                  }}>Review latest code</Button>}
                                {retry && <Button type="button" variant="outline" size="xs"
                                  disabled={meetingBusy || !connected} aria-label={`${teammate.reconnecting ? "Queue retry for" : "Retry"} ${name}'s task`}
                                  onClick={() => void retryTeamOwner(meeting.id, owner.id, retry.taskId)}>
                                  {retryingTeamOwner === `${meeting.id}:${owner.id}` ? "Retrying…" : teammate.reconnecting ? "Queue retry" : "Retry task"}
                                </Button>}
                                {teammate.reconnectAvailable && <Button type="button" variant="outline" size="xs"
                                  disabled={!connected || recoveryRetryingId !== null}
                                  onClick={() => void reconnectTeamOwner(owner.id)}>
                                  {recoveryRetryingId === owner.id ? "Reconnecting…" : "Reconnect agent"}
                                </Button>}
                                {teammate.recoveryTaskId && <Button type="button" variant="outline" size="xs"
                                  aria-label={`Open workspace recovery for ${name}`}
                                  onClick={() => {
                                    markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                                    openTeamOwner(selectedAgent.id, { ...teammate, reviewTask: undefined }, meeting);
                                  }}>Open recovery</Button>}
                                <Button type="button" variant={canReview ? "outline" : "ghost"} size="xs"
                                  aria-label={canReview ? currentCheckIssue ? `Inspect ${name}'s ${currentCheckIssue} check and changes` : `Review ${name}'s changes` : canViewRevision
                                    ? `View ${name}'s revision` : `Open ${name}'s chat`}
                                  onClick={() => {
                                    markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                                    openTeamOwner(selectedAgent.id,
                                      canReview ? teammate : canViewRevision
                                        ? { ...teammate, reviewTask: undefined }
                                        : { ...teammate, reviewTask: undefined, revisionTask: undefined }, meeting);
                                  }}>
                                  {canReview ? currentCheckIssue ? "Inspect check" : "Review changes" : canViewRevision ? "View revision" : "Open chat"}
                                  <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                                </Button>
                              </div>}
                            </li>;
                          })}
                        </ul> : <>
                          {update.detail && <>
                            <p className="line-clamp-3 break-words text-muted-foreground">{update.detail}</p>
                            {update.detail.length > 120 && <details className="text-xs">
                              <summary className="cursor-pointer text-muted-foreground">Read full update</summary>
                              <p className="mt-1 break-words text-muted-foreground">{update.detail}</p>
                            </details>}
                          </>}
                          {!!update.plannedTasks?.length && <ul aria-label="Planned team work" className="grid gap-2 rounded-md border bg-muted/20 p-2">
                            {update.plannedTasks.map((planned, plannedIndex) => {
                              const suggested = planned.suggestedAgentId
                                ? sdkRoom?.agents.find(agent => agent.id === planned.suggestedAgentId) : undefined;
                              const ownerLabel = !planned.suggestedAgentId ? "Awaiting assignment" : suggested
                                ? `Suggested: ${agentName(sdkRoom, suggested)}` : "Suggested coworker unavailable";
                              return <li key={`${update.id}:planned:${plannedIndex}`} className="min-w-0">
                                {planned.brief.length > 140 ? <details className="text-xs">
                                  <summary className="cursor-pointer">
                                    <span className="line-clamp-2 font-medium break-words">{planned.brief}</span>
                                    <span className="text-muted-foreground">Read full brief</span>
                                  </summary>
                                  <p className="mt-1 break-words">{planned.brief}</p>
                                </details> : <p className="text-xs font-medium break-words">{planned.brief}</p>}
                                <p className="text-[11px] text-muted-foreground">{ownerLabel}</p>
                                {!!planned.successCriteria?.length && <details className="mt-1 text-[11px]">
                                  <summary className="cursor-pointer text-muted-foreground">
                                    {planned.successCriteria.length} success {planned.successCriteria.length === 1 ? "check" : "checks"}
                                  </summary>
                                  <ul className="mt-1 list-disc pl-4">
                                    {planned.successCriteria.map((criterion, criterionIndex) =>
                                      <li key={`${update.id}:planned:${plannedIndex}:check:${criterionIndex}`} className="break-words">{criterion}</li>)}
                                  </ul>
                                </details>}
                              </li>;
                            })}
                          </ul>}
                        </>}
                        {meeting && delivery && <div className="flex flex-wrap items-center gap-1.5">
                          {!delivery.pullRequestUrl && <Badge variant="secondary">Review branch saved</Badge>}
                          <Button type="button" variant="outline" size="xs" onClick={() => {
                            markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                            openCombinedChanges(meeting, { managerId: selectedAgent.id });
                          }}>{delivery.branchCommits.length === 1 ? "Open team changes" : "Open combined changes"}
                          <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" /></Button>
                          {delivery.pullRequestUrl && <Button variant="outline" size="xs"
                            render={<a href={delivery.pullRequestUrl} target="_blank" rel="noreferrer"
                              onClick={() => markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult)} />}>
                            Team pull request <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                          </Button>}
                        </div>}
                        {meeting && <Button type="button" variant="ghost" size="xs" className="self-start"
                          aria-label={`Open handoff for ${update.goal}`}
                          disabled={meetingPlanBusy} onClick={() => {
                            markTeamResultsSeen(selectedAgent.id, selectedTeamStatus.newestUnseenResult);
                            openTeamHandoff(meeting, selectedAgent.id);
                          }}>
                          Open handoff <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                        </Button>}
                      </li>;
                    })}
                  </ul>
                </PopoverContent>
              </Popover>}
              {selectedAgent && recoveryItems.find(item => item.id === selectedAgent.id && item.stale) &&
                <Badge variant="secondary" className="activity-tag chat-stale-status" role="status"
                  aria-label="No recent update. The task is still running; long operations can be quiet."
                  title="The task is still running. Long operations can be quiet.">No recent update</Badge>}
              {selectedAgent && !setupOpen && !settingsOpen && <div className="chat-options" data-chat-options>
                <DropdownMenu onOpenChange={open => { chatOptionsOpen.current = open; }}>
                  <DropdownMenuTrigger ref={chatOptionsButton} type="button" className="chat-options-toggle"
                    aria-label={`Options for ${selectedActor?.name ?? "agent"}`}><MoreHorizontalIcon aria-hidden="true" /></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-24px)] max-h-[min(360px,65dvh)] overflow-y-auto">
                    {selectedPersona && selectedPersona.setupCompleted !== false &&
                      <DropdownMenuItem className="whitespace-nowrap" onClick={() => startProfileEdit(selectedPersona)}>Edit agent profile</DropdownMenuItem>}
                    <DropdownMenuItem disabled={!!selectedAgent.review || !!selectedAgent.accessRequest}
                      className="whitespace-nowrap" onClick={openSettings}>Agent settings &amp; more options</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>}
              <DrawerClose render={<IconButton ref={activityClose} type="button" className="sidebar-close" onClick={closeActivity}
                aria-label={selectedAgent ? "Close conversation" : "Close Manage"} />}>
                <XIcon aria-hidden="true" />
              </DrawerClose>
            </div>
          </div>
          {!selectedAgent && !focusedHandoff && !newHireOpen && tab !== "store" && <Tabs className="activity-tabs-shell" value={tab}
            onValueChange={value => { if (value === "agents" || value === "meetings") setTab(value); }}>
            <TabsList aria-label="Manage views" className="activity-tabs-list">
              <TabsTrigger value="agents" className="activity-tab">Agents</TabsTrigger>
              <TabsTrigger value="meetings" className="activity-tab">Meetings</TabsTrigger>
            </TabsList>
          </Tabs>}
          {activeTaskReview ? <section id="computer-task-review" aria-labelledby="computer-task-review-heading"
            className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 ref={taskReviewHeading} id="computer-task-review-heading" tabIndex={-1} className="text-base font-semibold">Review result</h3>
              <Button type="button" size="sm" variant="ghost" onClick={closeTaskReview}>Back to chat</Button>
            </div>
            <p className="mb-1 text-sm font-medium wrap-break-word">{activeTaskReview.goal}</p>
            <p className="mb-4 text-xs text-muted-foreground wrap-break-word">{activeTaskReview.branch}</p>
            {!taskReviewDiffReady && <p role="status" className="mb-4 text-sm text-muted-foreground">
              {agentDiff.error || diffSnapshot?.reason || "Waiting for the current branch diff before saving a review."}
            </p>}
            <div className="grid gap-3 text-sm"><Suspense fallback={<p role="status">Loading review…</p>}>
              <TaskHumanReview key={activeTaskReview.id} task={activeTaskReview}
                diffVersion={currentReviewVersion}
                revisionAttempt={sdkRoom?.tasks?.find(task => task.retryOfTaskId === activeTaskReview.id)}
                onSaveReview={(taskId, decision, criteria, note, requestId, version) =>
                  act("task-review", { taskId, decision, criteria, note, requestId, version })}
                onStartRevision={(taskId, requestId) => act("task-revision", { taskId, requestId })} />
            </Suspense></div>
          </section> : <MessageScrollerProvider key={selectedAgent ? selectedAgent.id : "activity-list"}
            autoScroll defaultScrollPosition={selectedAgent ? "end" : "start"} scrollPreviousItemPeek={64}>
          <MessageScroller className="activity-scroll-shell">
          <MessageScrollerViewport ref={chatScroll} className={`activity-scroll ${selectedAgent && !setupOpen && !settingsOpen ? "conversation-scroll" : "activity-list-scroll"}`}
            onScroll={event => {
              if (!selectedAgent || setupOpen || settingsOpen) return;
              const scroll = event.currentTarget;
              followTail.current = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 70;
            }}>
          <MessageScrollerContent className="!gap-0">
            {newHireOpen && <section className="activity-view agent-setup new-agent-setup" aria-label="Add an agent">
              <div className="agent-setup-intro panel-section">
                <span className="overview-group-label">New coworker</span>
                <h3>Who should join the office?</h3>
                <p>Give your agent a name and a little direction. They’ll have their own desk and a persistent conversation.</p>
              </div>
              <form className="persona-form panel-section" onSubmit={event => {
                event.preventDefault();
                if (firstEmptyDesk === undefined || agentCreationPending) return;
                const { project: fullName, projectAccess, ...profile } = newHireDraft;
                void createAgent(firstEmptyDesk, { ...profile, ...(fullName ? { project: { fullName, access: projectAccess } } : {}) });
              }}>
                <label>Name <Input maxLength={80} autoFocus value={newHireDraft.name} placeholder="Leave blank for a suggested name"
                  onChange={event => setNewHireDraft({ ...newHireDraft, name: event.target.value })} /></label>
                <label>Working style <Textarea rows={3} maxLength={2000} value={newHireDraft.workingStyle}
                  placeholder="Thoughtful, direct, detail-oriented…"
                  onChange={event => setNewHireDraft({ ...newHireDraft, workingStyle: event.target.value })} /></label>
                <label>Instructions <Textarea rows={4} maxLength={600} value={newHireDraft.instructions}
                  placeholder="What should this agent focus on?"
                  onChange={event => setNewHireDraft({ ...newHireDraft, instructions: event.target.value })} /></label>
                <section className="new-agent-project" aria-label="Repository access">
                  <div className="new-agent-project-heading"><strong>Project access</strong><span>Optional</span></div>
                  <p>Give this agent access to a verified office repository now. Edit access lets them create branches and change code when you ask.</p>
                  <Select value={newHireDraft.project || "__no_project__"} onValueChange={value => {
                    if (value === null) return;
                    setNewHireDraft({ ...newHireDraft, project: value === "__no_project__" ? "" : value });
                  }}>
                    <SelectTrigger size="sm" aria-label="Choose an office repository"><SelectValue placeholder="Choose a repository" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__no_project__">No project yet</SelectItem>
                      {(sdkRoom?.projects ?? []).map(project => <SelectItem key={project.repository.fullName}
                        value={project.repository.fullName}>{project.repository.fullName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {newHireDraft.project && <RepositoryAccessSwitch value={newHireDraft.projectAccess} disabled={agentCreationPending}
                    repository={newHireDraft.project} onChange={projectAccess => setNewHireDraft({ ...newHireDraft, projectAccess })} />}
                  {!sdkRoom?.projects?.length && <small>Add and verify a repository in agent settings to make it available here.</small>}
                </section>
                {actionError && <p className="agent-setup-error" role="alert">{actionError}</p>}
                {agentCreationPending && <p className="agent-setup-progress" role="status"><LoaderCircleIcon aria-hidden="true" /> Starting their first conversation…</p>}
                <div className="persona-actions">
                  <AppButton type="button" disabled={agentCreationPending} onClick={backToActivity}>Cancel</AppButton>
                  <Button type="submit" size="sm" disabled={agentCreationPending || firstEmptyDesk === undefined}>
                    {agentCreationPending ? "Starting…" : "Create agent"}
                  </Button>
                </div>
              </form>
            </section>}
            {!selectedAgent && tab === "store" && (
              <section className="activity-view overview-list store-view" aria-label="Office Store">
                <div className="activity-row upgrade-shop">
                  <div className="activity-row-heading"><strong>Office upgrades</strong>
                    <Badge variant="secondary" className="activity-tag">{career.balance} credits</Badge></div>
                  <p>Decorative upgrades only. Earn credits from confirmed outcomes.</p>
                  <ul>{UPGRADES.map(upgrade => <li key={upgrade.id}>
                    <strong>{upgrade.name}</strong>
                    <span>{upgrade.description}</span>
                    {career.purchases.has(upgrade.id) ? <span className="overview-installed">Installed</span> :
                      <AppButton type="button" disabled={career.balance < upgrade.price}
                        onMouseEnter={() => worldRef.current?.setUpgrades([...career.purchases, upgrade.id])}
                        onMouseLeave={() => worldRef.current?.setUpgrades([...career.purchases])}
                        onFocus={() => worldRef.current?.setUpgrades([...career.purchases, upgrade.id])}
                        onBlur={() => worldRef.current?.setUpgrades([...career.purchases])}
                        onClick={() => {
                          if (window.confirm(`Preview: ${upgrade.description}. Purchase ${upgrade.name} for ${upgrade.price} credits? Balance after: ${career.balance - upgrade.price}. Decorative only.`)) {
                            void act("upgrade-purchase", { upgradeId: upgrade.id, confirmed: true });
                          }
                        }}>Preview & buy · {upgrade.price}</AppButton>}
                  </li>)}</ul>
                  <small>{rewardEvents.length} confirmed outcomes · {career.purchases.size} installed</small>
                </div>
              </section>
            )}
            {!selectedAgent && tab === "meetings" && (
              <section className="activity-view meeting-panel" aria-label={focusedHandoff ? "Team handoff" : "Manual meetings and reviews"}>
                {!focusedHandoff && <div className="meeting-intro panel-section">
                  <span className="overview-group-label">Collaborate</span>
                  <h3>Meetings & reviews</h3>
                  <p>Choose 2–4 available agents. You decide what to share and approve each turn.
                    Chats and repository permissions are never shared automatically.</p>
                </div>}
                {!focusedHandoff && <form className="panel-section" onSubmit={event => { event.preventDefault(); void createMeeting(); }}>
                  <h3>New handoff</h3>
                  <SelectField label="Format" value={meetingKind} disabled={meetingBusy}
                    onValueChange={setMeetingKind} options={[
                      { value: "meeting", label: "Meeting" }, { value: "review", label: "Review" },
                    ]} />
                  <fieldset>
                    <legend>Participants · select 2–4 active, idle agents</legend>
                    {activeAgents.length === 0 && <small>No agents at desks yet. Add an agent in the Agents tab to begin.</small>}
                    {activeAgents.map(agent => {
                      const checked = meetingParticipants.includes(agent.id);
                      return <label key={agent.id}>
                        <Checkbox checked={checked}
                          disabled={meetingBusy || !connected || (!checked && (!meetingReady(agent) || meetingParticipants.length >= 4))}
                          onCheckedChange={() => setMeetingParticipants(ids => checked ?
                            ids.filter(id => id !== agent.id) : [...ids, agent.id])} />
                        {agentName(sdkRoom, agent)} · {agent.phase}{!meetingReady(agent) ? " (unavailable)" : ""}
                      </label>;
                    })}
                    <small>{meetingParticipants.length}/4 selected. Participants must be idle when created.</small>
                  </fieldset>
                  <label>Agenda
                    <Textarea required rows={2} maxLength={1000} value={meetingAgenda}
                      onChange={event => setMeetingAgenda(event.target.value)} placeholder="What should the agents discuss or review?" />
                  </label>
                  <label>Excerpts to share explicitly {meetingKind === "review" ? "(required for review)" : "(optional)"}
                    <Textarea rows={3} maxLength={6000} required={meetingKind === "review"} value={meetingSharedText}
                      onChange={event => setMeetingSharedText(event.target.value)}
                      placeholder="Paste only the facts or snippets these agents should see." />
                  </label>
                  {meetingDraftNotice && <small className="meeting-draft-notice" role="status">{meetingDraftNotice}</small>}
                  <Disclosure.Root className="meeting-options">
                    <Disclosure.Trigger className="overview-disclosure">More options</Disclosure.Trigger>
                    <Disclosure.Panel className="ui-disclosure-panel meeting-options-panel">
                      <label>Repository context (optional; does not grant access)
                        <Input type="text" maxLength={240} value={meetingRepository}
                          onChange={event => setMeetingRepository(event.target.value)} placeholder="owner/repo" />
                      </label>
                      <SelectField label="Maximum approved turns" value={meetingMaxTurns}
                        onValueChange={setMeetingMaxTurns}
                        options={Array.from({ length: 8 }, (_, index) => ({
                          value: index + 1, label: String(index + 1),
                        }))} />
                    </Disclosure.Panel>
                  </Disclosure.Root>
                  <AppButton type="submit" className="meeting-primary" disabled={!canCreateMeeting}>
                    {meetingBusy ? "Saving…" : preparedMeetingDraftRef.current ? "Create team plan" : "Create handoff"}</AppButton>
                </form>}
                {!focusedHandoff && meetings.length > 0 && <div className="panel-section meeting-records">
                  <h3>Handoffs</h3>
                  <div className="meeting-list" aria-label="Recorded handoffs">
                    {meetings.map(meeting => <AppButton type="button" key={meeting.id}
                      disabled={meetingPlanBusy}
                      aria-current={currentMeeting?.id === meeting.id}
                      onClick={() => selectMeeting(meeting)}>
                      {meeting.kind === "review" ? "Review" : "Meeting"} · {meeting.agenda}
                      {" · "}{meeting.status} · {meeting.turns.length}/{meeting.maxTurns} turns
                    </AppButton>)}
                  </div>
                </div>}
                {currentMeeting && <div className="meeting-detail panel-section" key={currentMeeting.id}>
                  <h3 ref={handoffHeading} tabIndex={focusedHandoff ? -1 : undefined}>
                    {focusedHandoff ? currentMeeting.agenda : `${currentMeeting.kind === "review" ? "Review" : "Meeting"} · ${currentMeeting.agenda}`}
                  </h3>
                  <p className={`meeting-status meeting-status-${currentMeeting.status}`} role="status">{currentMeeting.status}
                    {meetingTurnPending && " · turn in progress"}
                    {" · "}{currentMeeting.turns.length}/{currentMeeting.maxTurns} turns completed
                  </p>
                  <p>Participants: {currentMeeting.participantIds.map(meetingName).join(" · ")}</p>
                  {currentMeeting.repository && <p>Repository context: <code>{currentMeeting.repository}</code> (no access granted)</p>}
                  {currentMeeting.sharedText && <Disclosure.Root>
                    <Disclosure.Trigger>Explicitly shared excerpts</Disclosure.Trigger>
                    <Disclosure.Panel className="ui-disclosure-panel">
                      <div className="message-markdown"><SafeMarkdown content={currentMeeting.sharedText} /></div>
                    </Disclosure.Panel>
                  </Disclosure.Root>}
                  {currentMeeting.error && <p role="alert">Partial result · {currentMeeting.error}</p>}
                  {currentMeeting.turns.map((turn, index) => <div className="meeting-turn" key={`${index}-${turn.at}`}>
                    <strong>Turn {index + 1} · {meetingName(turn.agentId)} · {new Date(turn.at).toLocaleString()}</strong>
                    <div className="message-markdown"><SafeMarkdown content={turn.response} /></div>
                  </div>)}
                  {!currentMeeting.turns.length && <p>No turns yet. Creating a handoff does not send a turn.</p>}
                  {(currentMeeting.status === "open" || currentMeeting.status === "running") && <>
                    <p>{meetingTurnPending ? "Waiting for this turn to finish before another approval." :
                      currentMeeting.nextIndex >= currentMeeting.maxTurns ? "Turn limit reached. Record the outcome or cancel." :
                        `Next: ${meetingName(nextMeetingAgent ?? "")}. Approve only when ready.`}</p>
                    {currentMeeting.status === "open" && currentMeeting.turns.length > 0 && <>
                      <label>Curated handoff excerpt for the next agent (required)
                        <Textarea rows={3} maxLength={4000} value={meetingHandoffs[handoffKey] ?? ""}
                          onChange={event => setMeetingHandoffs(handoffs =>
                            ({ ...handoffs, [handoffKey]: event.target.value }))}
                          placeholder="Write or paste only what the next agent should receive." />
                      </label>
                      <small>The previous response is displayed above for review, but is not automatically shared.
                        Select only the relevant excerpt yourself before approving the next turn.</small>
                    </>}
                    <div className="meeting-actions">
                      <AppButton type="button" className="meeting-primary" disabled={!canAdvanceMeeting}
                        onClick={() => void advanceMeeting()}>
                        Approve one next turn
                      </AppButton>
                      <AppButton type="button" disabled={meetingBusy}
                        onClick={() => void meetingAction("meeting-cancel", { meetingId: currentMeeting.id })}>
                        {meetingActionPending === "meeting-cancel" ? "Cancelling…" : "Cancel handoff"}
                      </AppButton>
                    </div>
                  </>}
                  {(currentMeeting.status === "open" || currentMeeting.status === "interrupted") && <>
                      <label>Outcome summary
                        <Textarea rows={3} maxLength={4000} value={meetingSummary}
                          onChange={event => {
                            const summary = event.target.value;
                            setMeetingSummary(summary);
                            setMeetingDraftNotice("");
                            queueMeetingDraftSave(currentMeeting, summary, meetingOwners, meetingDependencies);
                          }}
                          placeholder="Record the decision, findings, or next steps." />
                      </label>
                      {meetingDraftSave?.meetingId === currentMeeting.id &&
                        <small className={`meeting-draft-save meeting-draft-save-${meetingDraftSave.status}`} role="status" aria-live="polite">
                          {meetingDraftSave.status === "saving" ? "Saving draft…" :
                            meetingDraftSave.status === "saved" ? "Draft saved" : "Draft could not be saved"}
                        </small>}
                      <div className="meeting-task-draft">
                        <Button type="button" variant="outline" size="sm" disabled={meetingBusy ||
                          (!meetingSummary.trim() && !currentMeeting.turns.some(turn => turn.response.trim()))}
                          onClick={draftMeetingTasks}>Draft tasks from action items</Button>
                        <Button type="button" variant="outline" size="sm" disabled={meetingBusy || meetingPlanBusy ||
                          !currentMeeting.agenda.trim()}
                          onClick={() => void suggestMeetingPlan()}>{meetingPlanBusy ? "Suggesting…" : "Suggest a plan"}</Button>
                        <small>Draft from written action items, or ask a selected model to suggest owner tasks from the request and visible team notes. Suggestions are editable and never start work; review the briefs and dependencies before finishing.</small>
                        {meetingDraftNotice && <small className="meeting-draft-notice" role="status" aria-live="polite">{meetingDraftNotice}</small>}
                      </div>
                      <fieldset className="meeting-owners"><legend>Assign follow-up work</legend>
                        <small>When you finish this handoff, ready tasks start automatically. Busy agents start when free, and selected prerequisites run first.</small>
                        {currentMeeting.participantIds.map(agentId => {
                          const prerequisites = currentMeeting.participantIds
                            .filter(dependencyId => dependencyId !== agentId && !!meetingOwners[dependencyId]?.trim());
                          const selectedDependencies = meetingDependencies[agentId] ?? [];
                          return <div className="meeting-owner-plan" key={agentId}>
                            <label>Work brief for {meetingName(agentId)}
                              <Textarea rows={3} maxLength={4000} value={meetingOwners[agentId] ?? ""}
                                onChange={event => {
                                  const owners = { ...meetingOwners, [agentId]: event.target.value };
                                  setMeetingOwners(owners);
                                  queueMeetingDraftSave(currentMeeting, meetingSummary, owners, meetingDependencies);
                                }}
                                placeholder="What should they do?\n\nDone when:\n- ..." />
                            </label>
                            <small>Bulleted lines become this task’s saved review checklist.</small>
                            {!!prerequisites.length && !!meetingOwners[agentId]?.trim() &&
                              <div className="meeting-dependency-options" aria-label={`Tasks ${meetingName(agentId)} must wait for`}>
                                {prerequisites.map(dependencyId => <label className="meeting-dependency-choice" key={dependencyId}>
                                  <Checkbox checked={selectedDependencies.includes(dependencyId)}
                                    onCheckedChange={() => {
                                      const dependencies = meetingDependencies;
                                      const current = dependencies[agentId] ?? [];
                                      if (!current.includes(dependencyId) && createsMeetingDependencyCycle(
                                        dependencies, agentId, dependencyId)) return;
                                      const next = { ...dependencies, [agentId]: current.includes(dependencyId)
                                        ? current.filter(id => id !== dependencyId) : [...current, dependencyId] };
                                      setMeetingDependencies(next);
                                      queueMeetingDraftSave(currentMeeting, meetingSummary, meetingOwners, next);
                                    }} />
                                  Wait for {meetingName(dependencyId)}
                                </label>)}
                              </div>}
                          </div>;
                        })}
                      </fieldset>
                      <AppButton type="button" disabled={meetingBusy || meetingPlanBusy || !meetingSummary.trim()}
                        onClick={() => void finishMeeting()}>Finish handoff and start work</AppButton>
                  </>}
                  {currentMeeting.status === "interrupted" && <div className="meeting-actions">
                    <AppButton type="button" disabled={meetingBusy}
                      onClick={() => void meetingAction("meeting-cancel", { meetingId: currentMeeting.id })}>
                      {meetingActionPending === "meeting-cancel" ? "Cancelling…" : "Cancel handoff"}
                    </AppButton>
                    <small>Review the partial result above, then finish with a summary or cancel.</small>
                  </div>}
                  {(currentMeeting.status === "completed" || currentMeeting.status === "cancelled") && <>
                    {currentMeeting.summary && <div><strong>Summary</strong>
                      <div className="message-markdown"><SafeMarkdown content={currentMeeting.summary} /></div></div>}
                    {currentMeeting.status === "completed" && hasTeamCode && <div className="meeting-integration-preview">
                      {currentMeeting.integrationPreparation && <Alert variant="destructive">
                        <AlertTitle>Couldn’t prepare the team review branch</AlertTitle>
                        <AlertDescription>{currentMeeting.integrationPreparation.error} Check the branch status below to retry.</AlertDescription>
                      </Alert>}
                      <div className="meeting-owner-heading"><strong>Branch check</strong>
                        <Button type="button" size="sm" variant="outline"
                          disabled={meetingPreviewBusy || meetingIntegrationBusy || meetingIntegrationPublishBusy}
                          onClick={() => void previewMeetingBranches()}>
                          {meetingPreviewBusy ? "Checking…" : meetingPreview ? "Check again" : "Check team changes"}
                        </Button>
                      </div>
                      <small>Checks the completed changes together without changing any agent's work.</small>
                      {currentMeeting.integrationWorktree && <div className="meeting-integration-worktree" role="status">
                        <strong>{currentMeeting.integrationWorktree.pullRequestUrl ? "Team work published" :
                          currentMeeting.integrationHistory?.some(item => item.pullRequestUrl) ? "Revised team review branch" :
                            meetingPreview?.savedBranchStatus === "outdated" ? "Team review branch is outdated" : "Team review branch"}</strong>
                        <code>{currentMeeting.integrationWorktree.branch}</code>
                        {meetingPreview?.savedBranchStatus === "outdated" &&
                          <small>Review the latest team changes, then build a fresh review branch. The earlier branch remains in the repository.</small>}
                        {currentMeeting.integrationWorktree.pullRequestUrl
                          ? <a href={currentMeeting.integrationWorktree.pullRequestUrl} target="_blank" rel="noreferrer">Open team pull request</a>
                          : <Button type="button" size="sm" variant="outline"
                            disabled={meetingIntegrationPublishBusy || meetingIntegrationBusy || meetingPreviewBusy ||
                              !meetingIntegrationReviews.ready ||
                              !!meetingPreview && (!meetingPreview.integrationReady || meetingPreview.savedBranchStatus !== "current")}
                            onClick={() => void publishMeetingPullRequest()}>
                            {meetingIntegrationPublishBusy ? "Publishing reviewed team result…" :
                              meetingPublishError ? "Retry publishing" :
                                currentMeeting.integrationHistory?.some(item => item.pullRequestUrl)
                                  ? "Publish revised team pull request" : "Publish team pull request"}
                          </Button>}
                        {!currentMeeting.integrationWorktree.pullRequestUrl && !meetingIntegrationReviews.ready &&
                          <small>{meetingIntegrationReviews.accepted} of {meetingIntegrationReviews.total} teammate code changes approved. Review the current versions before publishing.</small>}
                        <Button type="button" size="sm" variant="outline"
                          onClick={() => openCombinedChanges(currentMeeting, handoffRoute ?? { meetingId: currentMeeting.id })}>
                          {singleBranchReview ? "Open team changes" : "Open combined changes"}
                        </Button>
                        {!!currentMeeting.integrationHistory?.length && <details className="meeting-integration-history">
                          <summary>Earlier team deliveries ({currentMeeting.integrationHistory.length})</summary>
                          <ul>{[...currentMeeting.integrationHistory].reverse().map(item => <li key={item.branch}>
                            <code>{item.branch}</code>
                            {item.pullRequestUrl
                              ? <a href={item.pullRequestUrl} target="_blank" rel="noreferrer">Open earlier pull request</a>
                              : <small>Local review branch · not published</small>}
                          </li>)}</ul>
                        </details>}
                      </div>}
                      {meetingPublishError && <Alert variant="destructive">
                        <AlertTitle>Couldn’t publish team changes</AlertTitle>
                        <AlertDescription>{meetingPublishError}</AlertDescription>
                      </Alert>}
                      {meetingPreview && <div className="meeting-integration-results" role="status">
                        <small>{meetingPreview.repository}</small>
                        <div className="meeting-integration-result">
                          <div className="meeting-owner-heading">
                            <strong>{meetingPreview.branches.length} {meetingPreview.branches.length === 1 ? "branch" : "branches"}</strong>
                            <Badge variant={meetingPreview.integrationReady ? "default" : meetingPreview.status === "conflicts" ? "destructive" : "secondary"}>
                              {meetingPreview.integrationReady && meetingPreview.savedBranchStatus === "current" ? "Ready to publish" :
                                currentMeeting.automaticDelegation && meetingPreview.preparable && meetingPreview.savedBranchStatus === "current"
                                  ? "Ready to inspect" :
                                  currentMeeting.automaticDelegation && meetingPreview.preparable ? "Preparing review branch" :
                                    meetingPreview.integrationReady ? "Review branch needed" :
                                      meetingPreview.status === "clean" ? "Preview clean" : meetingPreview.status === "conflicts" ? "Conflicts" :
                                meetingPreview.status === "uncommitted" ? "Needs commit" : "Unavailable"}
                            </Badge>
                          </div>
                          {!!meetingPreview.blockers.length && <ul className="meeting-integration-blockers">
                            {meetingPreview.blockers.map((blocker, index) => <li key={`${index}-${blocker}`}>{blocker}</li>)}
                          </ul>}
                          {!!meetingPreview.earlierPrerequisiteReviews?.length &&
                            <Alert>
                              <AlertDescription>
                                {meetingPreview.earlierPrerequisiteReviews.join(", ")} received code excerpts from earlier commits.
                              </AlertDescription>
                            </Alert>}
                          <div className="meeting-integration-check-evidence">
                            <strong>Check evidence</strong>
                            <ul className="meeting-integration-evidence">
                              {meetingPreview.verificationEvidence.map((evidence, index) => <li key={`${evidence.agentName}:${index}`}>
                                <Badge variant={evidence.status === "current" ? "default" : evidence.status === "failed" ? "destructive" : "secondary"}>
                                  {evidence.status === "current" ? "Passed" : evidence.status === "missing" ? "No harness check" :
                                    evidence.status === "stale" ? "Stale" : evidence.status === "running" ? "Inconclusive" :
                                      evidence.status[0].toUpperCase() + evidence.status.slice(1)}
                                </Badge>
                                <span><strong>{evidence.agentName}</strong> · {evidence.summary}</span>
                              </li>)}
                            </ul>
                            <small>These results describe checks HappyMachines ran. They’re informational and don’t replace your review.</small>
                          </div>
                          <small>{meetingPreview.branches.map(branch => <code key={branch}>{branch}</code>)}</small>
                          {!!meetingPreview.previewedAt && <small>Checked {new Date(meetingPreview.previewedAt).toLocaleTimeString()} · {meetingPreview.branchCommits?.map(({ branch, commit }) =>
                            `${branch}@${commit.slice(0, 8)}`).join(" · ")}</small>}
                          {meetingPreview.detail && <small>{meetingPreview.detail}</small>}
                          {!!meetingPreview.conflicts.length && <small>Conflicting files · {meetingPreview.conflicts.join(", ")}</small>}
                          {meetingPreview.status === "clean" && <>
                            {(meetingPreview.integrationReady || currentMeeting.automaticDelegation && meetingPreview.preparable) &&
                              (!currentMeeting.integrationWorktree || meetingPreview.savedBranchStatus === "outdated") && <Button type="button" size="sm"
                              disabled={meetingIntegrationBusy || meetingIntegrationPublishBusy} onClick={() => void createMeetingReviewBranch()}>
                              {meetingIntegrationBusy ? "Preparing review branch…" : currentMeeting.integrationWorktree
                                ? currentMeeting.integrationWorktree.pullRequestUrl ? "Prepare revised review branch" : "Rebuild review branch"
                                : "Create review branch"}
                            </Button>}
                            {!!meetingPreview.files?.length && <ul className="meeting-integration-files">
                              {meetingPreview.files.map(file => <li key={file.path}><code>{file.path}</code>
                                <small> +{file.additions} −{file.deletions}</small></li>)}
                            </ul>}
                            {meetingPreview.patch && <details>
                              <summary>Inspect combined changes</summary>
                              <pre className="meeting-integration-patch">{meetingPreview.patch}</pre>
                              {meetingPreview.truncated && <small>Preview shortened to keep this panel responsive.</small>}
                            </details>}
                          </>}
                        </div>
                      </div>}
                    </div>}
                    {!!currentMeeting.owners.length && <div><strong>Recorded owner tasks</strong>
                      {!!currentMeeting.reassignments?.length && <ul className="meeting-owner-checkpoint-list" aria-label="Task owner changes">
                        {currentMeeting.reassignments.map((change, index) => <li key={`${change.at}:${index}`}>
                          <span>{change.automatic ? "Automatically reassigned" : "Reassigned"} “{change.task}” from {meetingName(change.fromAgentId)} to {meetingName(change.toAgentId)} · {new Date(change.at).toLocaleString()}</span>
                        </li>)}
                      </ul>}
                      {currentMeeting.owners.map(owner => {
                        const managerTaskId = currentMeeting.automaticDelegation ? currentMeeting.sourceTaskId : undefined;
                        const earlierWorkerAttempts = [owner.handoffFromTaskId, ...(owner.priorTaskIds ?? []).slice().reverse()]
                          .filter(taskId => taskId && taskId !== managerTaskId);
                        const ownerTaskId = owner.taskId ?? earlierWorkerAttempts[0];
                        const ownerTask = ownerTaskId ? sdkRoom?.tasks?.find(task => task.id === ownerTaskId) :
                          [...(sdkRoom?.tasks ?? [])].reverse().find(task => task.sourceMeetingId === currentMeeting.id &&
                            task.agentId === owner.agentId && task.goal === owner.task);
                        const previousAttemptId = [ownerTask?.handoffFromTaskId, ...earlierWorkerAttempts]
                          .find(taskId => taskId && taskId !== managerTaskId && taskId !== owner.taskId);
                        const previousAttempt = previousAttemptId ? sdkRoom?.tasks?.find(task => task.id === previousAttemptId) : undefined;
                        const savedOutcome = owner.outcome;
                        const currentTask = ownerTask?.id === owner.taskId ? ownerTask : undefined;
                        const ownerReview = currentTask?.humanReview ?? savedOutcome?.review;
                        const ownerReviewIsStale = currentTask
                          ? taskReviewHasLaterCodeChanges(currentTask) : savedOutcome?.review?.stale;
                        const ownerAgent = sdkRoom?.agents.find(agent => agent.id === owner.agentId);
                        const retry = ownerAgent && isActive(ownerAgent) && ownerAgent.assignmentId === owner.assignmentId
                          ? teamOwnerRetry(owner, currentTask) : undefined;
                        const availableReassignmentTargets = currentMeeting.participantIds
                          .filter(agentId => agentId !== owner.agentId &&
                            !currentMeeting.owners.some(candidate => candidate.agentId === agentId))
                          .map(agentId => sdkRoom?.agents.find(agent => agent.id === agentId))
                          .filter((agent): agent is ServerAgent => !!agent && !agent.archived && !!agent.assignmentId);
                        const ownerStatus = owner.status ?? ownerTask?.status ?? "queued";
                        const canReassignBeforeStart = ["queued", "cancelled"].includes(ownerStatus) && owner.startApproved && !owner.taskId;
                        const canRestartWithTeammate = ["failed", "interrupted", "cancelled"].includes(ownerStatus) &&
                          !!ownerTask && ["failed", "interrupted", "cancelled"].includes(ownerTask.status);
                        const ownerOverlaps = ownerTask
                          ? findOverlappingTasks(ownerTask, sdkRoom?.tasks ?? [], relatedTaskNames)
                          : [];
                        const waitingFor = (owner.dependsOn ?? []).filter(dependencyId =>
                          currentMeeting.owners.find(candidate => candidate.agentId === dependencyId)?.status !== "completed");
                        const failedPrerequisiteOwner = failedMeetingDependency(currentMeeting.owners, owner.agentId);
                        const failedPrerequisite = !!failedPrerequisiteOwner;
                        const statusLabel = ownerStatus === "queued"
                          ? owner.startApproved ? failedPrerequisite ? "Blocked" : waitingFor.length || owner.waitingReason ? "Waiting" : "Queued" : "Needs approval"
                          : ownerStatus[0].toUpperCase() + ownerStatus.slice(1);
                        return <div className="meeting-owner-work" key={owner.agentId}>
                          <div className="meeting-owner-heading"><strong>{meetingName(owner.agentId)}</strong>
                            <Badge variant={ownerStatus === "completed" ? "default" : ownerStatus === "failed" || ownerStatus === "interrupted" || failedPrerequisite ? "destructive" : "secondary"}>
                              {statusLabel}</Badge>
                          </div>
                          {previousAttempt && <small className="meeting-owner-checkpoint">
                            Previous attempt by {meetingName(previousAttempt.agentId)}{previousAttempt.branch
                              ? <> on <code>{previousAttempt.branch}</code></> : ""} · its branch remains available with that agent.
                          </small>}
                          <p>{owner.task}</p>
                          {owner.repositoryAccess && <small className="meeting-owner-checkpoint">
                            {owner.repositoryAccess === "read" ? "Read access" : "Edit access"}
                          </small>}
                          {ownerOverlaps.map(overlap => <small key={`${overlap.taskId}:${overlap.files.join("|")}`}
                            role="status" className="meeting-owner-checkpoint">
                            {overlap.scopeUnknown
                              ? `Potential repository overlap with ${overlap.agentName ?? "another task"}; the full file scope is unavailable or incomplete.`
                              : <>{overlap.status === "running" ? "Shared files with" : overlap.status === "partial" ? "Partial changes from" : "Same files changed by"} {overlap.agentName ?? (overlap.status === "running" ? "another active task" : overlap.status === "partial" ? "another interrupted task" : "another task")} · {overlap.files.slice(0, 3).join(", ")}
                                {overlap.files.length > 3 ? ` +${overlap.files.length - 3} more` : ""}
                                {overlap.branch ? ` · ${overlap.branch}` : ""}</>}
                          </small>)}
                          {(ownerTask?.events ?? []).filter(event => event.type === "task.scope.expanded").map(event =>
                            <small key={event.id} className="meeting-owner-checkpoint" role="status"
                              title={event.paths?.join(", ")}>
                              Scope heads-up · {event.paths?.slice(0, 3).join(", ") || "additional files changed"}
                              {(event.paths?.length ?? 0) > 3 ? ` +${event.paths!.length - 3} more` : ""}
                            </small>)}
                          {!!waitingFor.length && !failedPrerequisite && <small className="meeting-owner-checkpoint">
                            Starts after {waitingFor.map(meetingName).join(", ")} finish.
                          </small>}
                          {failedPrerequisite && !owner.waitingReason && <small className="meeting-owner-checkpoint" role="status">
                            {failedPrerequisiteOwner?.status === "cancelled"
                              ? "A prerequisite task was cancelled. Reassign it to a teammate to continue this handoff."
                              : "A prerequisite task failed or stopped. Retry it to unblock this task."}
                          </small>}
                          {owner.waitingReason && <small className="meeting-owner-checkpoint" role="status">
                            {owner.waitingReason}
                          </small>}
                          {(ownerTask?.checkpoint?.summary ?? savedOutcome?.checkpoint) && <small className="meeting-owner-checkpoint">
                            {ownerTask?.checkpoint?.source === "agent-reported" || ownerTask?.checkpoint?.kind === "progress"
                              ? "Agent-reported progress" : "Saved checkpoint"} · {ownerTask?.checkpoint?.summary ?? savedOutcome?.checkpoint}
                          </small>}
                          {!!ownerTask?.publishedPlan?.steps.length && <details className="meeting-owner-plan-progress">
                            <summary>Agent plan · {ownerTask.publishedPlan.steps.filter(step => step.status === "completed").length} of {ownerTask.publishedPlan.steps.length} steps complete</summary>
                            <ol>
                              {ownerTask.publishedPlan.steps.map(step => <li key={step.id} data-status={step.status}>
                                {step.title} <small>({step.status.replaceAll("-", " ")})</small>
                              </li>)}
                            </ol>
                          </details>}
                          {(ownerTask?.finalSummary ?? savedOutcome?.finalSummary) && <p className="meeting-owner-final-summary">
                            {ownerTask?.finalSummary ?? savedOutcome?.finalSummary}
                          </p>}
                          {!!savedOutcome?.verifications?.length && <ul className="meeting-owner-checkpoint-list" aria-label="Saved verification results">
                            {savedOutcome.verifications.map((verification, index) => <li key={`${verification.result}:${index}`}>
                              <Badge variant={verification.result === "passed" ? "default" : verification.result === "failed" ? "destructive" : "secondary"}>
                                {verification.result}
                              </Badge>
                              <span>{verification.summary}</span>
                            </li>)}
                          </ul>}
                          {ownerReview && <div className="meeting-owner-review">
                            <Badge variant={ownerReviewIsStale ? "secondary" : ownerReview.decision === "accepted" ? "default" : "destructive"}>
                              {ownerReviewIsStale ? "New code needs review" : ownerReview.decision === "changes-requested" ? "Changes requested" :
                                currentTask ? "Review accepted" : "Previously accepted"}
                            </Badge>
                            {!!ownerReview.note && <small>{ownerReview.note}</small>}
                          </div>}
                          {savedOutcome?.diff && <small className="meeting-owner-checkpoint">
                            Changes · {savedOutcome.diff.files.length} file{savedOutcome.diff.files.length === 1 ? "" : "s"}
                            {(savedOutcome.diff.fileListTruncated ?? savedOutcome.diff.truncated) ? " (sample)" : ""}
                            {savedOutcome.diff.branch && <> · <code>{savedOutcome.diff.branch}</code></>}
                            {!!savedOutcome.diff.files.length && <> · {savedOutcome.diff.files.slice(0, 3).map(file => file.path).join(", ")}
                              {savedOutcome.diff.files.length > 3 ? ` +${savedOutcome.diff.files.length - 3} more` : ""}</>}
                          </small>}
                          {(owner.error || ownerTask?.error) && <small role="alert" className="meeting-owner-checkpoint">
                            {owner.error ?? ownerTask?.error}
                          </small>}
                          <div className="meeting-owner-actions">
                            {retry && <Button type="button" size="sm" variant="outline" disabled={meetingBusy || !connected}
                              aria-label={`${ownerAgent?.providerReconnect ? "Queue retry for" : "Retry"} ${meetingName(owner.agentId)}'s task`}
                              onClick={() => void retryTeamOwner(currentMeeting.id, owner.agentId, retry.taskId)}>
                              {retryingTeamOwner === `${currentMeeting.id}:${owner.agentId}` ? "Retrying…" : ownerAgent?.providerReconnect ? "Queue retry" : "Retry task"}
                            </Button>}
                            {(ownerAgent?.sessionConnection === "paused" || ownerAgent?.phase === "error" && !ownerAgent.providerReconnect) && <Button type="button" size="sm" variant="outline"
                              disabled={!connected || recoveryRetryingId !== null}
                              onClick={() => void reconnectTeamOwner(owner.agentId)}>
                              {recoveryRetryingId === owner.agentId ? "Reconnecting…" : "Reconnect agent"}
                            </Button>}
                            {ownerReviewIsStale && currentTask?.branch && ownerAgent && !ownerAgent.archived && <Button type="button" size="sm"
                              onClick={() => {
                                reviewWorkItem({ sessionId: ownerAgent.sessionId, taskId: currentTask.id,
                                  branch: currentTask.branch, repository: currentTask.repository },
                                  handoffRoute ?? { meetingId: currentMeeting.id });
                                setTaskReviewId(currentTask.id);
                              }}>Review latest changes</Button>}
                            {(canReassignBeforeStart || canRestartWithTeammate) && !!availableReassignmentTargets.length &&
                              <Select value={null} onValueChange={agentId => {
                                if (agentId) void meetingAction("meeting-followup-reassign", {
                                  meetingId: currentMeeting.id, fromAgentId: owner.agentId, toAgentId: agentId,
                                });
                              }} disabled={meetingBusy || !connected}>
                                <SelectTrigger size="sm" aria-label={`${canRestartWithTeammate ? "Restart" : "Reassign"} ${meetingName(owner.agentId)}'s task`}>
                                  <SelectValue placeholder={canRestartWithTeammate ? "Restart with teammate…" : "Reassign to…"} />
                                </SelectTrigger>
                                <SelectContent align="start">
                                  {availableReassignmentTargets.map(agent => <SelectItem key={agent.id} value={agent.id}>
                                    {meetingName(agent.id)}
                                  </SelectItem>)}
                                </SelectContent>
                              </Select>}
                            {canRestartWithTeammate && !!availableReassignmentTargets.length && <small className="meeting-owner-checkpoint">
                              Starts a fresh branch; the previous attempt stays available with its agent.
                            </small>}
                            {(ownerTask?.diffSnapshot?.pullRequestUrl ?? savedOutcome?.diff?.pullRequestUrl) && <Button type="button" size="sm"
                              render={<a href={ownerTask?.diffSnapshot?.pullRequestUrl ?? savedOutcome?.diff?.pullRequestUrl}
                                target="_blank" rel="noreferrer" />}>Review pull request <ArrowUpRightIcon aria-hidden="true" /></Button>}
                            {ownerStatus === "queued" && owner.startApproved && <Button type="button" size="sm" variant="outline"
                              disabled={meetingBusy || !connected} onClick={() => void meetingAction("meeting-followup-cancel", {
                                meetingId: currentMeeting.id, agentId: owner.agentId,
                              })}>Cancel queued work</Button>}
                            {ownerAgent && <Button type="button" size="sm" variant="outline"
                              onClick={() => selectActor(ownerAgent.sessionId, {
                                returnToHandoff: handoffRoute ?? { meetingId: currentMeeting.id },
                              })}>{currentTask?.recoveryAction === "fresh-worktree"
                                ? "Open workspace recovery" : "Open conversation"}</Button>}
                            {(ownerTask?.branch ?? savedOutcome?.diff?.branch) && <small className="meeting-owner-checkpoint">Branch · <code>{ownerTask?.branch ?? savedOutcome?.diff?.branch}</code></small>}
                          </div>
                        </div>;
                      })}
                      {currentMeeting.owners.some(owner => owner.status === "queued" && !owner.startApproved) &&
                        <AppButton type="button" disabled={meetingBusy || !connected}
                          onClick={() => void startMeetingFollowUps()}>
                          {meetingBusy ? "Starting…" : "Start assigned work"}
                        </AppButton>}
                    </div>}
                    {!currentMeeting.summary && <p>Handoff ended without a final summary. Completed turns above remain available.</p>}
                  </>}
                </div>}
              </section>
            )}
            {!selectedAgent && !agentCreationPending && tab === "agents" && (
              <section className="activity-view conversations-list" aria-label="Agents and conversations">
                {!sdkRoom ? <div className="org-feed-status" role={officeFeedStatus.state === "interrupted" ? "alert" : "status"}>
                  {officeFeedStatus.state === "interrupted"
                    ? <><strong>Office roster unavailable</strong><p>{officeFeedStatus.message} Waiting for the office connection to recover.</p></>
                    : <p>Loading office roster…</p>}
                </div> : officeFeedStatus.state !== "live" && <div className="org-feed-status" role="status">
                  <strong>Showing the last received office data</strong>
                  <p>{officeFeedStatus.state === "interrupted" ? officeFeedStatus.message : "Connecting to live office updates…"}
                    {" "}Agent status and team membership may have changed.</p>
                </div>}
                {!!sdkRoom?.agents.length && <div className="org-roster-toggle" aria-label="Roster view">
                  <Button size="sm" variant={rosterView === "organization" ? "secondary" : "ghost"}
                    aria-pressed={rosterView === "organization"} onClick={() => setRosterView("organization")}>Organization</Button>
                  <Button size="sm" variant={rosterView === "people" ? "secondary" : "ghost"}
                    aria-pressed={rosterView === "people"} onClick={() => setRosterView("people")}>People</Button>
                </div>}
                {rosterView === "organization" && !!sdkRoom?.agents.some(agent => !agent.archived) &&
                  <Organization members={sdkRoom.agents.filter(agent => !agent.archived).map(agent => ({
                    id: agent.id, sessionId: agent.sessionId, name: agentName(sdkRoom, agent),
                    title: personaFor(sdkRoom, agent)?.profile.title ?? "", portrait: agentPortrait(agentArt(sdkRoom, agent)),
                    phase: agent.phase, memberIds: personaFor(sdkRoom, agent)?.teamMemberIds,
                    contractors: contractorsFor(sdkRoom.tasks ?? [], agent.id)
                  }))} meetings={sdkRoom.meetings ?? []} open={selectActor}
                    manage={sessionId => { selectActor(sessionId); setSettingsOpen(true); }} />}
                {rosterView === "people" && !!sdkRoom?.agents.length && <div className="agent-roster-search">
                  <SearchIcon aria-hidden="true" />
                  <Input type="search" value={agentSearch} onChange={event => setAgentSearch(event.target.value)}
                    placeholder="Find an agent…" aria-label="Find an agent" />
                  {agentSearch && <IconButton type="button" className="agent-roster-search-clear"
                    onClick={() => setAgentSearch("")} aria-label="Clear agent search"><XIcon aria-hidden="true" /></IconButton>}
                </div>}
                {rosterView === "organization" && !!sdkRoom?.agents.length && !sdkRoom.agents.some(agent => !agent.archived) &&
                  <p className="org-notice px-4">All agents are archived. Open People to restore them.</p>}
                {sdkRoom && !sdkRoom.agents.length && <Empty className="agents-empty">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><MenuIcon aria-hidden="true" /></EmptyMedia>
                    <EmptyTitle>Your office is ready for its first agent.</EmptyTitle>
                    <EmptyDescription>Create an agent to start a conversation or assign work.</EmptyDescription>
                  </EmptyHeader>
                </Empty>}
                {rosterView === "people" && [...(sdkRoom?.agents ?? [])].sort((a, b) =>
                  Number(a.archived) - Number(b.archived) ||
                  (b.lastUserMessageAt ?? b.createdAt) - (a.lastUserMessageAt ?? a.createdAt) ||
                  (a.deskIndex ?? a.lastDeskIndex ?? 0) - (b.deskIndex ?? b.lastDeskIndex ?? 0) ||
                  a.id.localeCompare(b.id)).filter(agent =>
                    agentMatchesRosterSearch(agent, agentSearch, agentName(sdkRoom, agent))).map(agent => {
                  const actor = actors.find(item => item.key === agent.sessionId);
                  const last = agent.messages.at(-1);
                  const name = agentName(sdkRoom, agent);
                  const teamStatus = teamCoordinationByAgent.get(agent.id);
                  const persona = sdkRoom?.personas?.find(item => item.id === agent.personaId);
                  const directReports = (persona?.teamMemberIds ?? []).flatMap(id => {
                    const report = sdkRoom?.agents.find(candidate => candidate.id === id);
                    return report ? [agentName(sdkRoom, report)] : [];
                  });
                  const teamLeads = (sdkRoom?.personas ?? []).filter(item =>
                    item.id !== agent.personaId && item.teamMemberIds?.includes(agent.id));
                  const teamRole = directReports.length ? "Team lead" : teamLeads.length ? "Team member" : null;
                  const teamRoleLabel = teamRole === "Team lead" ? `${teamRole} · ${directReports.length}` : teamRole;
                  const teamRoleDescription = teamRole === "Team lead"
                    ? `team lead with ${directReports.length} direct report${directReports.length === 1 ? "" : "s"}`
                    : teamRole === "Team member"
                      ? `team member reporting to ${teamLeads.map(item => item.name).join(", ")}` : "";
                  const activityLabel = agent.activity.replace(/\s*·\s*[^\s·]+\/[^\s·]+(?:\s+\([^)]*\))?\s*$/, "");
                  return <div className={`conversation-row ${agent.archived ? "agent-archived" : ""}`} key={agent.id}>
                    <button type="button"
                      className="agent-row-main h-auto min-h-0 w-full justify-start rounded-none px-0 py-3 text-left font-normal whitespace-normal"
                      onClick={() => selectActor(agent.sessionId)}
                      aria-label={`Open ${name}${agent.archived ? " archived" : ""} conversation${teamRoleDescription ? `, ${teamRoleDescription}` : ""}`}>
                      <span className="worker-avatar" aria-hidden="true">
                        <img src={agentPortrait(agentArt(sdkRoom, agent))} alt="" width="42" height="42" /></span>
                      <span className="conversation-row-text">
                        <strong>{name}</strong>
                        <span className="conversation-preview">{last ? <>
                          {last.role === "user" && "You: "}
                          <SafeMarkdown content={last.content} preview />
                        </> : agent.archived ? "No messages in this assignment" : greetingForPersona(agentArt(sdkRoom, agent))}</span>
                        <small>{agent.archived ? `Archived · former desk ${(agent.lastDeskIndex ?? 0) + 1}` :
                          `Home desk ${agent.deskIndex! + 1} · ${activityLabel}`}</small>
                        {agent.accessRequest && <small>Repository access request awaiting you</small>}
                      </span>
                      {teamStatus?.tone && <Badge variant="secondary" className="activity-tag activity-tag-team"
                        data-team-state={teamStatus.tone} title={teamStatus.detail}>{teamStatus.shortLabel}</Badge>}
                      {teamRole && <Badge variant="outline" className="activity-tag agent-team-role"
                        title={teamRole === "Team lead" ? `Direct reports: ${directReports.join(", ")}` :
                          `Team lead${teamLeads.length === 1 ? "" : "s"}: ${teamLeads.map(item => item.name).join(", ")}`}>
                        {teamRoleLabel}
                      </Badge>}
                      {agent.review && <Badge variant="destructive" className="activity-tag activity-tag-warning">Review</Badge>}
                    </button>
                    <div className="agent-actions" data-agent-menu>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<IconButton type="button" className="agent-menu-toggle"
                          ref={button => { if (button) agentMenuTriggerRefs.current.set(agent.id, button); else agentMenuTriggerRefs.current.delete(agent.id); }}
                          aria-label={`Actions for ${name}`}><MoreVerticalIcon aria-hidden="true" /></IconButton>} />
                        <DropdownMenuContent align="end" className="agent-action-menu w-[min(285px,calc(100vw-68px))]">
                          <DropdownMenuItem disabled={!canStartAssignment(agent)}
                            onClick={() => { setAssignmentAgentId(agent.id); setAssignmentOutcome("");
                              setAssignmentModelProfileId(sdkRoom?.assignments?.find(item => item.id === agent.assignmentId)?.modelProfileId ?? "copilot");
                            }}>New assignment…</DropdownMenuItem>
                          {agent.archived ?
                            <DropdownMenuItem disabled={officeFull}
                              onClick={() => openDeskChoice(agent.id)}>Restore to office…</DropdownMenuItem> :
                            <>
                              <DropdownMenuItem disabled={lifecycleBusy(agent)} onClick={() => void archiveAgent(agent)}>Archive · keep conversation</DropdownMenuItem>
                            </>}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" disabled={lifecycleBusy(agent)}
                            onClick={() => { confirmTriggerRef.current = agentMenuTriggerRefs.current.get(agent.id) ?? null;
                              setConfirmAgentId(agent.id); setConfirmIdentity(""); setRetention("keep"); setConfirmError("");
                          }}>Let agent go…</DropdownMenuItem>
                          {lifecycleBusy(agent) && <div className="px-2 py-1 text-xs text-muted-foreground">Wait for the turn or decide the permission first.</div>}
                          {agent.archived && officeFull && <div className="px-2 py-1 text-xs text-muted-foreground">Room full: archive another agent before restoring.</div>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>;
                })}
                {!!agentSearch.trim() && !(sdkRoom?.agents ?? []).some(agent =>
                  agentMatchesRosterSearch(agent, agentSearch, agentName(sdkRoom, agent))) && <Empty className="agents-empty" role="status">
                  <EmptyHeader><EmptyMedia variant="icon"><SearchIcon aria-hidden="true" /></EmptyMedia>
                    <EmptyTitle>No agents found</EmptyTitle>
                    <EmptyDescription>Try a name, desk number, or recent message.</EmptyDescription>
                  </EmptyHeader>
                </Empty>}
                {formerPersonas.length > 0 && <>
                  <h3 className="former-personas-title">Retired agents</h3>
                  {formerPersonas.map(persona =>
                    <Disclosure.Root className="former-persona" key={persona.id}>
                      <Disclosure.Trigger><img src={agentPortrait(persona.appearanceId ?? persona.artId)} alt="" width="36" height="36" />
                        <span>{persona.name} · {((sdkRoom?.assignments ?? [])
                          .filter(assignment => assignment.personaId === persona.id)).length} preserved assignments</span></Disclosure.Trigger>
                      <Disclosure.Panel className="ui-disclosure-panel persona-details">
                        <div className="panel-section"><p>{[persona.profile.title, persona.profile.rank,
                          appearanceName(persona.appearanceId ?? characterAppearanceFor(persona.artId).id)]
                          .filter(Boolean).join(" · ")}</p>
                        {persona.profile.workingStyle && <p><strong>Working style:</strong> {persona.profile.workingStyle}</p>}
                        {!!persona.profile.specialties.length &&
                          <p><strong>Specialties:</strong> {persona.profile.specialties.join(", ")}</p>}
                        {profileEditingId === persona.id ? profileEditor(persona) :
                          <AppButton type="button" onClick={() => startProfileEdit(persona)}>Edit profile</AppButton>}
                        </div>
                        {personaNotes(persona)}
                        {personaCareer(persona)}
                        {personaProjects(persona)}
                        <div className="assignment-history panel-section"><h4>Preserved assignments</h4>
                          <ul>{(sdkRoom?.assignments ?? []).filter(assignment => assignment.personaId === persona.id)
                            .sort((a, b) => b.startedAt - a.startedAt).map(assignment =>
                              <li key={assignment.id}><strong>{assignment.outcome || "Assignment"}</strong>
                                <span>{assignment.status} · {new Date(assignment.startedAt).toLocaleString()}</span>
                                <span>Model: {assignment.modelProfile?.model ?? "auto"} · profile {assignment.modelProfileId ?? "copilot"}</span>
                                {assignment.retention && <span>SDK session: {assignment.retention === "keep" ? "retained" : "deleted by request"}</span>}
                                <span>Workspace: <code>{assignment.workspace}</code></span>
                                <span>{assignment.messages.length} messages preserved</span>
                                {assignment.messages.length > 0 && <Disclosure.Root className="assignment-transcript">
                                  <Disclosure.Trigger>Read preserved transcript</Disclosure.Trigger>
                                  <Disclosure.Panel className="ui-disclosure-panel">
                                  {assignment.messages.map(message => <div key={message.id}>
                                    <strong>{message.role}</strong>
                                    <SafeMarkdown content={message.content} />
                                  </div>)}
                                  </Disclosure.Panel>
                                </Disclosure.Root>}
                              </li>)}</ul>
                        </div>
                      </Disclosure.Panel>
                    </Disclosure.Root>)}
                </>}
              </section>
            )}
            {selectedAgent && setupOpen && selectedPersona && (
              <section className="activity-view agent-setup" aria-label={`${selectedPersona.name} profile setup`}>
                <div className="agent-setup-intro panel-section">
                  <span className="overview-group-label">{selectedPersona.setupCompleted === false ? "New hire" : "Profile"}</span>
                  <h3>{selectedPersona.setupCompleted === false ? "Configure this agent" : `Edit ${selectedPersona.name}`}</h3>
                  <p>{selectedPersona.setupCompleted === false ?
                    "Set a working style or instructions before chatting. You can leave and resume setup later; the agent and its files stay here." :
                    "Profile changes are saved for future assignments. Current session context remains as it was."}</p>
                  {selectedAgent.archived && selectedPersona.setupCompleted === false && <p role="status">
                    This agent is archived. Restore it to an open desk before completing setup.
                    <AppButton type="button" disabled={officeFull}
                      onClick={event => openDeskChoice(selectedAgent.id)}>
                      Restore to office
                    </AppButton>
                  </p>}
                </div>
                <div className="agent-setup-card panel-section">
                  <h4>Identity & working style</h4>
                  {profileEditor(selectedPersona)}
                </div>
                <div className="agent-setup-card panel-section">
                  <h4>Assign projects</h4>
                  {personaProjects(selectedPersona)}
                </div>
                <Disclosure.Root className="agent-setup-card panel-section">
                  <Disclosure.Trigger className="overview-disclosure">Preview profile instructions</Disclosure.Trigger>
                  <Disclosure.Panel className="ui-disclosure-panel setup-preview-panel">
                    <p>Saved profile instructions apply to this agent's next job or chat. The current chat keeps its existing context.
                      Save your edits before previewing.</p>
                    <AppButton type="button" disabled={guidanceLoading} onClick={() => void loadGuidance(selectedPersona)}>
                      {guidanceLoading ? "Loading preview…" : "Compare instructions"}</AppButton>
                    {guidancePreview && <div className="agent-guidance-preview" role="status">
                      <strong>Next job or chat</strong><p>{guidancePreview.next}</p>
                      <strong>Current chat</strong><p>{guidancePreview.current ?? "No snapshot available."}</p>
                    </div>}
                  </Disclosure.Panel>
                </Disclosure.Root>
              </section>
            )}
            {selectedAgent && settingsOpen && !setupOpen && (
              <section className="activity-view agent-settings" aria-label={`${agentName(sdkRoom, selectedAgent)} settings`}>
                  {recoveredWorktrees.length > 0 && codeCanvasAvailable && <section className="recovered-work panel-section"
                    aria-label="Recovered work that needs review">
                    <div className="recovered-work-heading">
                      <div><h3>Recovered work</h3>
                        <p>These branches were found after a restart and are not linked to a task yet.</p></div>
                      <Badge variant="secondary">{recoveredWorktrees.length}</Badge>
                    </div>
                    <ul className="recovered-work-list">
                      {recoveredWorktrees.map(tree => {
                        const tasksToReconnect = (sdkRoom?.tasks ?? []).filter(task => task.agentId === selectedAgent.personaId &&
                          task.assignmentId === selectedAgent.assignmentId && task.status === "interrupted" && !task.branch &&
                          task.repository?.toLowerCase() === tree.repository.toLowerCase());
                        return <li key={tree.path} className="recovered-work-item">
                          <div className="recovered-work-copy">
                            <strong title={tree.branch}>{tree.branch}</strong>
                            <span>{tree.repository}</span>
                          </div>
                          <div className="recovered-work-actions">
                            <Button type="button" size="sm" variant="outline" onClick={() => {
                              selectedDiffBranchRef.current = tree.branch;
                              setSelectedDiffBranch(tree.branch);
                              setSelectedDiffPath("");
                              try { window.localStorage.setItem(diffBranchPreferenceKey(selectedAgent.id, tree.repository), tree.branch); }
                              catch { /* Keep the selected recovery branch for this session. */ }
                              setSettingsOpen(false);
                              setCanvasOpen(true);
                              setCanvasLayoutOpen(true);
                            }}>Review branch</Button>
                            {tasksToReconnect.map(task => <Button key={task.id} type="button" size="sm" variant="secondary"
                              title={task.goal} onClick={() => void act("recovered-worktree-link", {
                                agentId: selectedAgent.personaId, taskId: task.id, repository: tree.repository, branch: tree.branch,
                              })}>Reconnect to task</Button>)}
                          </div>
                        </li>;
                      })}
                    </ul>
                  </section>}
                  <div className="persona-details">
                    <div className="profile-summary panel-section"><div className="persona-heading">
                      <img src={agentPortrait(agentArt(sdkRoom, selectedAgent))} alt="" width="42" height="42" />
                      <div><h3>{agentName(sdkRoom, selectedAgent)}</h3>
                        {selectedPersona && <span>{[selectedPersona.profile.title, selectedPersona.profile.rank,
                          appearanceName(selectedPersona.appearanceId ?? characterAppearanceFor(selectedPersona.artId).id)]
                          .filter(Boolean).join(" · ")}</span>}
                      </div>
                    </div>
                    {selectedPersona ? <>
                      {selectedPersona.profile.workingStyle && <p><strong>Working style:</strong> {selectedPersona.profile.workingStyle}</p>}
                      {!!selectedPersona.profile.specialties.length &&
                        <p><strong>Specialties:</strong> {selectedPersona.profile.specialties.join(", ")}</p>}
                    </> : <p>Profile is not available for this agent yet.</p>}
                    <p>{selectedAgent.archived ? `Former home desk ${(selectedAgent.lastDeskIndex ?? 0) + 1}` :
                      `Home desk ${selectedAgent.deskIndex! + 1}`}</p>
                    {selectedAgent.archived ?
                      <AppButton type="button" disabled={officeFull}
                        onClick={event => openDeskChoice(selectedAgent.id)}>
                        Restore to an empty desk…
                      </AppButton> :
                      <AppButton type="button"
                        onClick={() => openSceneDeskPopover(selectedAgent.deskIndex!)}>
                        Assign desk…
                      </AppButton>}
                    </div>
                    <ContractorList contractors={contractorsFor(sdkRoom?.tasks ?? [], selectedAgent.id)} />
                    {selectedPersona && !selectedAgent.archived && <DelegationTeamSettings
                      key={selectedPersona.id} manager={selectedPersona}
                      coworkers={delegationTeamOptions(selectedPersona.teamMemberIds,
                        (sdkRoom?.agents ?? []).filter(coworker => coworker.id !== selectedAgent.id &&
                        (!coworker.archived || selectedPersona.teamMemberIds?.includes(coworker.id)))
                        .map(coworker => {
                          const persona = personaFor(sdkRoom, coworker);
                          const projects = effectiveProjectAccess(sdkRoom?.projects ?? [], persona?.repositoryPolicies,
                            coworker.repository);
                          const editProjects = projects.filter(project => project.write)
                            .map(project => project.project.repository.fullName);
                          const readProjects = projects.filter(project => project.read && !project.write)
                            .map(project => project.project.repository.fullName);
                          const projectAccess = [editProjects.length && `Edit ${editProjects.length}`,
                            readProjects.length && `Read ${readProjects.length}`].filter(Boolean).join(" · ") || "No repo access";
                          return { id: coworker.id, name: agentName(sdkRoom, coworker),
                            role: persona?.profile.title ?? "", specialties: persona?.profile.specialties ?? [],
                            availability: coworker.archived ? "Former teammate" :
                              delegationAvailability(coworker, persona), projectAccess,
                            projectAccessDetail: [...editProjects.map(name => `Edit · ${name}`),
                              ...readProjects.map(name => `Read · ${name}`)].join("\n") || "No verified project access" };
                        }),
                        sdkRoom?.personas ?? [])}
                      updatesAvailable={officeFeedStatus.state === "live"}
                      onSave={memberIds => act("persona-delegation-team", { personaId: selectedPersona.id, memberIds })} />}
                    <Disclosure.Root className="agent-settings-more panel-section">
                      <Disclosure.Trigger>More options · notes, career, projects & assignments</Disclosure.Trigger>
                      <Disclosure.Panel className="ui-disclosure-panel">
                    {selectedPersona && <>
                      {personaNotes(selectedPersona)}
                      {personaCareer(selectedPersona)}
                      {personaProjects(selectedPersona)}
                    </>}
                    <div className="assignment-history panel-section">
                      <h4>Assignment history</h4>
                      {currentAssignment && <p>Current: started {new Date(currentAssignment.startedAt).toLocaleString()}
                        {" · model "}{currentAssignment.modelProfile?.model ?? "auto"}
                        {" ("}{currentAssignment.modelProfileId ?? "copilot"}{")"}
                        {currentAssignment.outcome && <> · {currentAssignment.outcome}</>}</p>}
                      {!previousAssignments.length && <p>No previous assignments.</p>}
                      <ul>{previousAssignments.map(assignment => <li key={assignment.id}>
                        <strong>{assignment.outcome || "Previous assignment"}</strong>
                        <span>{assignment.status} · {new Date(assignment.startedAt).toLocaleString()}
                          {assignment.endedAt && <> – {new Date(assignment.endedAt).toLocaleString()}</>}</span>
                        <span>Model: {assignment.modelProfile?.model ?? "auto"} · profile {assignment.modelProfileId ?? "copilot"}</span>
                        <span>Workspace: <code>{assignment.workspace}</code></span>
                        {assignment.repository && <span>Repository: {assignment.repository.name}</span>}
                        <span>{assignment.messages.length} messages preserved</span>
                        {assignment.messages.length > 0 && <Disclosure.Root className="assignment-transcript">
                          <Disclosure.Trigger>Read preserved transcript</Disclosure.Trigger>
                          <Disclosure.Panel className="ui-disclosure-panel">
                          {assignment.messages.map(message => <div key={message.id}>
                            <strong>{message.role}</strong>
                            <SafeMarkdown content={message.content} />
                          </div>)}
                          </Disclosure.Panel>
                        </Disclosure.Root>}
                      </li>)}</ul>
                      {!selectedAgent.archived && <AppButton type="button" disabled={!canStartAssignment(selectedAgent)}
                        title={!canStartAssignment(selectedAgent) ? "Available only when this agent is idle and no turn or permission is pending" : undefined}
                        onClick={() => {
                          setAssignmentAgentId(selectedAgent.id);
                          setAssignmentOutcome("");
                          setAssignmentModelProfileId(currentAssignment?.modelProfileId ?? "copilot");
                        }}>New assignment…</AppButton>}
                    </div>
                    <p className="settings-search-status panel-section" role="status">{searchCapability}</p>
                      </Disclosure.Panel>
                    </Disclosure.Root>
                  </div>
              </section>
            )}
            {selectedAgent && !setupOpen && !settingsOpen && (
              <section className="activity-view conversation-view" aria-label="SDK conversation">
                  <div className="conversation-messages">
                    {selectedAgent.archived && selectedAgent.messages.length === 0 &&
                      <p className="activity-empty conversation-empty">No messages yet.</p>}
                    <Suspense fallback={<p className="activity-empty conversation-empty" role="status">Loading conversation…</p>}>
                    <ConversationTranscript sessionId={selectedAgent.sessionId} messages={displayedMessages}
                      name={agentName(sdkRoom, selectedAgent)} artId={agentArt(sdkRoom, selectedAgent)}
                      trace={selectedAgent.trace}
                      canPlanTeam={canPlanCurrentRequestWithTeam}
                      shouldSuggestTeam={shouldRouteToTeamPlanner}
                      plannedTeamTaskIds={new Set((sdkRoom?.meetings ?? []).flatMap(meeting => meeting.sourceTaskId ? [meeting.sourceTaskId] : []))}
                      onPlanTeam={planCurrentRequestWithTeam}
                      onDismissDelegationProposal={async (taskId, proposalId) =>
                        act("delegation-proposal-dismiss", { taskId, proposalId })}
                      tasks={sdkRoom?.tasks?.filter(task => task.assignmentId === selectedAgent.assignmentId)}
                      relatedTasks={sdkRoom?.tasks}
                      relatedMeetings={sdkRoom?.meetings}
                      relatedTaskNames={relatedTaskNames}
                      onOpenTeammate={(agentId, task) => {
                        const teammate = roomRef.current?.agents.find(candidate => candidate.id === agentId);
                        if (!teammate) return;
                        if (task?.branch && !teammate.archived) reviewWorkItem({ sessionId: teammate.sessionId,
                          taskId: task.id, branch: task.branch, repository: task.repository });
                        else selectActor(teammate.sessionId);
                      }}
                      reviewProfiles={sdkRoom?.modelProfiles ?? []}
                      reviewAssignments={sdkRoom?.assignments ?? []}
                      showThinking={!selectedAgent.accessRequest && !selectedAgent.review &&
                        ["thinking", "working"].includes(selectedAgent.phase)} setActionError={setActionError}
                      onRetryTask={async (task, requestId, freshWorktree) => {
                        if (["thinking", "working", "permission"].includes(selectedAgent.phase)) return false;
                        setSelectedDiffTaskId("");
                        try { window.localStorage.removeItem(diffTaskPreferenceKey(selectedAgent.id)); }
                        catch { /* The current session still follows the new attempt. */ }
                        if (codeCanvasAvailable && /\b(code|implement|build|fix|refactor|edit|change|branch|pull request|pr)\b/i.test(task.goal)) {
                          setCanvasOpen(true);
                          setCanvasLayoutOpen(true);
                        }
                        return act("send", { agentId: selectedAgent.id, prompt: task.goal, requestId, retryOfTaskId: task.id,
                          ...(freshWorktree ? { freshWorktree: true } : {}) });
                      }}
                      onReviewTask={(task, showChecklist) => {
                        if (!task.branch) return;
                        setTaskReviewId(showChecklist ? task.id : null);
                        setSelectedDiffTaskId(task.id);
            try { window.localStorage.setItem(diffTaskPreferenceKey(selectedAgent.id), task.id); }
            catch { /* Keep task selection session-only when storage is unavailable. */ }
                        selectedDiffBranchRef.current = task.branch;
                        setSelectedDiffBranch(task.branch);
                        try { window.localStorage.setItem(diffBranchPreferenceKey(selectedAgent.id, task.repository), task.branch); }
                        catch { /* Keep the selected review branch for this session. */ }
                        setCanvasOpen(true);
                        setCanvasLayoutOpen(true);
                      }}
                      onRunAutomatedReview={(taskId, reviewerProfileId) =>
                        act("task-automated-review", { taskId, reviewerProfileId })}
                      onSaveTaskReview={(taskId, decision, criteria, note, requestId) =>
                        act("task-review", { taskId, decision, criteria, note, requestId })}
                      onStartTaskRevision={(taskId, requestId) =>
                        act("task-revision", { taskId, requestId })} />
                    </Suspense>
                    {selectedAgent.accessRequest && <div className="conversation-message assistant access-message">
                      <img className="message-avatar" src={agentPortrait(agentArt(sdkRoom, selectedAgent))}
                        alt="" width="28" height="28" />
                      <span>{selectedActor?.name}</span>
                      <div className="message-bubble">
                        <section className="access-card" role="group"
                          aria-label={`Repository access request from ${selectedActor?.name ?? "agent"}`}>
                          <p className="access-question">Can I {selectedAgent.accessRequest.scope === "edit" ? "edit" : "read"}{" "}
                            <strong>{chosenRepository?.fullName || selectedAgent.accessRequest.repoHint || "a GitHub repository"}</strong>?</p>
                          <p className="access-purpose">{selectedAgent.accessRequest.purpose}</p>
                          {chosenRepository && <p className="access-source">
                            GitHub · {chosenRepository.privacy} · {chosenRepository.defaultBranch}
                          </p>}
                          {candidates.length > 1 && <div className="access-picker">
                            <SelectField id="access-candidate" label="Which repository?"
                              value={selectedRepository} onValueChange={setSelectedRepository}
                              options={[{ value: "", label: "Select owner/repo…" },
                                ...candidates.map(item => ({
                                  value: item.fullName, label: `${item.fullName} · ${item.privacy}`,
                                }))]} />
                          </div>}
                          {(editingRepoHint || selectedAgent.accessRequest.status === "error") && <form
                            className="access-lookup" onSubmit={event => {
                              event.preventDefault();
                              void act("access-lookup", { agentId: selectedAgent.id,
                                id: selectedAgent.accessRequest!.id, hint: repoHint.trim() }).then(ok => {
                                  if (ok) setEditingRepoHint(false);
                                });
                            }}>
                            <label className="sr-only" htmlFor="repo-hint">GitHub repository name or owner/repo</label>
                            <Input id="repo-hint" type="text" value={repoHint} onChange={event => setRepoHint(event.target.value)}
                              placeholder="owner/repo" maxLength={150} disabled={selectedAgent.accessRequest.status === "cloning"} />
                            <AppButton type="submit" disabled={!repoHint.trim() ||
                              ["resolving", "cloning"].includes(selectedAgent.accessRequest.status ?? "")}>Look up</AppButton>
                          </form>}
                          {chosenRepository && !selectedAgent.accessRequest.configuredProject && !editingRepoHint && selectedAgent.accessRequest.status !== "cloning" &&
                            <AppButton type="button" className="access-change"
                              onClick={() => setEditingRepoHint(true)}>Wrong repo?</AppButton>}
                          {["resolving", "cloning"].includes(selectedAgent.accessRequest.status ?? "") &&
                            <small role="status">{selectedAgent.accessRequest.progress}</small>}
                          {selectedAgent.accessRequest.error && <small className="access-error" role="alert">
                            {selectedAgent.accessRequest.error}</small>}
                          <div className="access-actions">
                            <AppButton type="button" disabled={selectedAgent.accessRequest.status === "cloning"}
                              onClick={() => void act("access-decision", {
                                agentId: selectedAgent.id, id: selectedAgent.accessRequest!.id, choice: "deny" })}>Deny</AppButton>
                            {([...(selectedAgent.accessRequest.scope === "read" ?
                              [["persona", "Read for persona (default)", "Grant read access to this persona"]] : []),
                              ...(!selectedAgent.accessRequest.configuredProject ?
                                [["task", "Read this task", "Read for this task"],
                                  ["session", "Read this session", "Read for this agent session"]] : []),
                              ...(selectedAgent.accessRequest.scope === "read" ?
                                [["office", "Read for office", "Add verified repository to office catalog and share read access"]] : []),
                              ...(selectedAgent.accessRequest.scope === "edit" ?
                                [["edit", "Edit access", "Allow the agent to read and change project files for this task"]] : [])] as const)
                              .map(([choice, label, accessible]) => <AppButton key={choice} type="button"
                                aria-label={accessible}
                                disabled={!chosenRepository || editingRepoHint || selectedAgent.accessRequest?.status !== "review" ||
                                  chosenRepository.sizeKiB > 100_000}
                                onClick={() => void act("access-decision", { agentId: selectedAgent.id,
                                  id: selectedAgent.accessRequest!.id, choice, repository: chosenRepository!.fullName,
                                  fresh: freshSnapshot })}>{label}</AppButton>)}
                          </div>
                          {chosenRepository && chosenRepository.sizeKiB > 100_000 &&
                            <small className="access-error">Repository too large to clone (100 MB limit).</small>}
                          {chosenRepository && <Disclosure.Root className="access-details">
                            <Disclosure.Trigger>Access details</Disclosure.Trigger>
                            <Disclosure.Panel className="ui-disclosure-panel">
                            <span>{chosenRepository.url} · {chosenRepository.sizeKiB.toLocaleString()} KiB</span>
                            <span>{cachedSnapshot ? `Cached ${new Date(cachedSnapshot.fetchedAt).toLocaleString()}; reused for up to 6 hours.` :
                              "A shallow clone starts only after approval."} Remote snapshots exclude local unpushed changes.</span>
                            {cachedSnapshot && <div className="ui-toggle-row">
                              <Toggle label="Fetch fresh snapshot" checked={freshSnapshot}
                                disabled={selectedAgent.accessRequest.status === "cloning"}
                                onCheckedChange={setFreshSnapshot} /><span>Fetch fresh snapshot</span>
                            </div>}
                            <span>Task and session grants apply only to this agent. Persona read survives assignments;
                              office read is shared with all personas except those excluded in their inspector.
                              A request expires after 90 seconds; grants do not.
                              Edit access automatically approves routine work inside the assigned branch. Actions outside that scope may still need a decision. Worktrees are not sandboxes.</span>
                            </Disclosure.Panel>
                          </Disclosure.Root>}
                        </section>
                      </div>
                    </div>}
                  </div>
              </section>
            )}
          </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton direction="end" aria-label="Scroll to latest activity" />
          </MessageScroller>
          </MessageScrollerProvider>}
          {selectedAgent?.sessionConnection === "paused" && !selectedAgent.archived && <Alert className="conversation-setup-failure" role="status">
            <AlertTitle>Agent connection paused</AlertTitle>
            <AlertDescription>Provider sessions were not restored at startup. Reconnecting this agent may send its queued messages and resume eligible team work.</AlertDescription>
            <AppButton type="button" onClick={() => void act("retry", { agentId: selectedAgent.id })}>Reconnect agent</AppButton>
          </Alert>}
          {selectedAgent && selectedAgent.sessionConnection !== "paused" && (selectedAgent.sessionStartup === "failed" || selectedCopilotAuthFailure) && !selectedAgent.archived && <Alert variant="destructive"
            className="conversation-setup-failure" role="alert">
            <AlertTitle>{selectedCopilotAuthFailure ? "Copilot needs authentication" : `Could not start ${selectedActor?.name ?? "agent"}`}</AlertTitle>
            <AlertDescription>{setupFailureSummary(selectedAgent.activity)}</AlertDescription>
            {selectedCopilotAuthFailure && <CopilotSetupHelp />}
            {selectedAgent.activity && <Disclosure.Root className="setup-failure-details">
              <Disclosure.Trigger>Technical details</Disclosure.Trigger>
              <Disclosure.Panel><pre>{selectedAgent.activity}</pre></Disclosure.Panel>
            </Disclosure.Root>}
            <AppButton type="button" disabled={selectedAgent.sessionConnection === "starting"}
              onClick={() => void act("retry", { agentId: selectedAgent.id })}>
              {selectedAgent.sessionConnection === "starting" ? "Starting…" :
                selectedAgent.sessionStartup === "failed" ? "Retry setup" : "Retry agent connection"}
            </AppButton>
          </Alert>}
          {selectedAgent?.review && !selectedAgent.archived && <Alert variant="destructive" className="permission-card"
            aria-label={`Tool permission request for ${selectedActor?.name ?? "agent"}`}>
            <AlertTitle>{selectedActor?.name} · permission needed · {selectedAgent.review.kind}</AlertTitle>
            <AlertDescription>Review the complete request before allowing this tool once.</AlertDescription>
            <pre>{selectedAgent.review.detail}</pre>
            <div className="permission-buttons">
              <AppButton type="button" onClick={() => void act("decision", { agentId: selectedAgent.id, id: selectedAgent.review!.id, allow: false })}>Deny</AppButton>
              <AppButton type="button" onClick={() => void act("decision", { agentId: selectedAgent.id, id: selectedAgent.review!.id, allow: true })}>Allow once</AppButton>
            </div>
            <small>Expires in 90 seconds. Worktrees are not OS sandboxes; inspect paths and commands before allowing once.</small>
          </Alert>}
          {selectedAgent?.archived && <p className="archived-chat-notice">Archived · open Agents to restore this agent before sending a message.</p>}
          {selectedAgent?.phase === "error" && selectedAgent.sessionConnection !== "paused" && !selectedCopilotAuthFailure && selectedAgent.sessionStartup !== "failed" &&
            selectedAgent.sessionStartup !== "starting" && selectedAgent.sessionConnection !== "starting" &&
            !selectedAgent.archived && <AppButton type="button" className="focus-button"
            disabled={/^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity)}
            onClick={() => void act("retry", { agentId: selectedAgent.id })}>
            {/^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity) ? "Reconnecting…" :
              selectedAgent.sessionStartup === "failed" ? "Retry agent setup" : "Retry agent connection"}</AppButton>}
          {selectedAgent && !setupOpen && !settingsOpen && !selectedAgent.archived && !activeTaskReview && <form className="conversation-composer" onSubmit={event => {
            event.preventDefault();
            if (!draft.trim() || goalMode && !isGoal(draft.trim())) return;
            const prompt = draft;
            const requestKey = `${selectedAgent.id}:${prompt}`;
            const requestId = sendRequestIds.current.get(requestKey) ?? crypto.randomUUID();
            sendRequestIds.current.set(requestKey, requestId);
            if (sendRequestIds.current.size > 12) sendRequestIds.current.delete(sendRequestIds.current.keys().next().value!);
            updateChatDraft(selectedAgent.id, "");
            if (codeCanvasAvailable && /\b(code|implement|build|fix|refactor|edit|change|branch|pull request|pr)\b/i.test(prompt)) {
              setCanvasOpen(true);
              setCanvasLayoutOpen(true);
            }
            setSelectedDiffTaskId("");
            try { window.localStorage.removeItem(diffTaskPreferenceKey(selectedAgent.id)); }
            catch { /* The current session still follows the new attempt. */ }
            if (selectedAgent.sessionStartup || selectedAgent.sessionConnection === "starting" || selectedAgentBusy) {
              const queued = { agentId: selectedAgent.id, prompt, requestId };
              // The server persists this queue with the room and delivers it
              // after startup or the current turn, including after reloads.
              setQueuedPrompt({ agentId: queued.agentId, prompt });
              void post("queue-prompt", queued).then(nextRoom => {
                sendRequestIds.current.delete(requestKey);
                updateRoom(nextRoom);
              }).catch(error => {
                setQueuedPrompt(current => current?.agentId === selectedAgent.id ? null : current);
                updateChatDraft(selectedAgent.id, prompt, true);
                setActionError(error instanceof Error ? error.message : String(error));
              });
              return;
            }
            void act("send", { agentId: selectedAgent.id, prompt, requestId }).then(ok => {
              if (ok) sendRequestIds.current.delete(requestKey);
              else updateChatDraft(selectedAgent.id, prompt, true);
            });
          }}>
            <section className="hackathon-tools" aria-label="Hackathons">
              <Button type="button" variant={goalMode ? "secondary" : "ghost"} size="sm"
                aria-pressed={goalMode} disabled={!goalMode && draft.length + goalCommand.length > 12000}
                title="Pursue a persistent objective with visible stop conditions and durable limits"
                onClick={() => {
                  updateChatDraft(selectedAgent.id, goalMode ? draft.replace(/^\s*\/goal\s*/, "") : goalCommand + draft);
                  document.getElementById("chat-prompt")?.focus();
                }}>⚑ Hackathon</Button>
              {goalMode && <span>{defaultObjectiveLimits.maxTurns} turns · 30-minute lifetime · pause or cancel anytime.
                {" "}Configure: /goal [turns=100 minutes=30] objective</span>}
              {!!hackathons.length && <details key={selectedAgent.id}>
                <summary>Objective progress and stop controls · {latestObjective?.status ?? "history"}
                  {latestObjective && ` · ${latestObjective.turnsUsed}/${latestObjective.maxTurns} turns`}</summary>
                <section>
                  {hackathons.map(task => {
                    const item = sdkRoom?.workItems?.find(candidate => candidate.id === (task.workItemId ?? task.runGroupId));
                    const objective = item?.objective;
                    return <article key={task.id}>
                    <strong>{task.goal.slice(goalCommand.length)}</strong>
                    <small>Attempt {task.attempt} · {objective?.status ?? "Legacy goal: review before continuing"}</small>
                    {objective && <>
                      <p role="status">{objective.reason}</p>
                      <small>{objective.turnsUsed} / {objective.maxTurns} provider turns reserved ·{" "}
                        {Math.ceil(objective.elapsedMs / 1000)} / {objective.maxDurationMs / 1000} lifetime seconds accounted</small>
                      <p>Stops: human-verified completion, pause, cancellation, blocker, repeated no-progress, or resource limit.
                        Publishing and other consequential external actions need explicit human authorization.</p>
                      <div className="flex flex-wrap gap-2">
                        {objective.status === "running" && <Button type="button" size="sm" variant="outline"
                          onClick={() => void act("objective-control", { workItemId: item.id, action: "pause" })}>Pause objective</Button>}
                        {["paused", "blocked", "awaiting-verification"].includes(objective.status) &&
                          <Button type="button" size="sm" variant="outline" disabled={selectedAgentBusy}
                            onClick={() => void act("objective-control", { workItemId: item.id, taskId: task.id, action: "resume" })}>Resume objective</Button>}
                        {!objectiveTerminal(objective) && <Button type="button" size="sm" variant="ghost"
                          onClick={() => void act("objective-control", { workItemId: item.id, action: "cancel" })}>Cancel objective</Button>}
                      </div>
                      {objective.status === "awaiting-verification" && <FieldGroup>
                        <Field>
                          <FieldLabel htmlFor={`objective-evidence-${item.id}`}>I inspected every criterion: human verification evidence</FieldLabel>
                          <Textarea id={`objective-evidence-${item.id}`} rows={3} maxLength={2000}
                            placeholder="After inspecting deliverables and every acceptance criterion, record what you verified."
                            value={objectiveEvidence[item.id] ?? ""}
                            onChange={event => setObjectiveEvidence(current => ({ ...current, [item.id]: event.target.value }))} />
                        </Field>
                        <Button type="button" size="sm" disabled={!objectiveEvidence[item.id]?.trim() || selectedAgentBusy}
                          onClick={() => void act("objective-control", { workItemId: item.id, taskId: task.id, action: "verify",
                            evidence: objectiveEvidence[item.id] })}>Verify completion</Button>
                      </FieldGroup>}
                      {objective.completion && <p>Human verification: {objective.completion.evidence}</p>}
                    </>}
                    <p>{task.finalSummary ?? task.error}</p>
                    {task.branch && <code>{task.branch}</code>}
                  </article>; })}
                </section>
              </details>}
            </section>
            {!goalMode && shouldRouteToTeamPlanner(draft) && <aside className="team-plan-suggestion" role="note">
              <div className="team-plan-suggestion-copy">
                <strong>{hasAutomaticDelegates
                  ? `Let ${meetingName(selectedAgent.id)} decide whether to bring in the team.`
                  : "This may benefit from a team."}</strong>
                <span>{hasAutomaticDelegates
                  ? `Send this as usual; ${meetingName(selectedAgent.id)} can delegate automatically. You can also choose coworkers yourself.`
                  : `Send this to ${meetingName(selectedAgent.id)} to start, or choose coworkers yourself when more agents are available.`}</span>
              </div>
              {canPlanCurrentRequestWithTeam && <Button type="button" size="sm" variant="outline" onClick={() => {
                const prompt = draft.trim();
                if (!prompt) return;
                updateChatDraft(selectedAgent.id, "");
                planCurrentRequestWithTeam(prompt);
              }}>Choose coworkers</Button>}
            </aside>}
            <div><Textarea id="chat-prompt" value={draft} onChange={event => updateChatDraft(selectedAgent.id, event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} rows={2} maxLength={12000} placeholder={selectedAgent.sessionStartup === "starting" || selectedAgent.sessionConnection === "starting"
                ? "Write a message to send when they’re ready…"
                : selectedAgentBusy ? "Queue a message for after this turn…" : "Ask something, or start a task…"}
              disabled={!connected || selectedAgent.sessionConnection === "paused" || selectedAgent.sessionStartup === "failed" || selectedAgent.phase === "error"} />
              {selectedAgentBusy ? <IconButton type="button" aria-label="Stop agent response" title="Stop agent response"
                onClick={() => {
                  const requestId = stopRequestIds.current.get(selectedAgent.id) ?? crypto.randomUUID();
                  stopRequestIds.current.set(selectedAgent.id, requestId);
                  void act("stop", { agentId: selectedAgent.id, requestId }).then(ok => {
                    if (ok) stopRequestIds.current.delete(selectedAgent.id);
                  });
                }}><SquareIcon aria-hidden="true" /></IconButton> :
                <IconButton type="submit" disabled={!connected || selectedAgent.sessionConnection === "paused" || selectedAgent.sessionStartup === "failed" || !draft.trim() || goalMode && !isGoal(draft.trim()) || selectedAgent.phase === "error"}
                  aria-label={selectedAgent.sessionStartup || selectedAgent.sessionConnection === "starting" ? "Queue message" : "Send message"}
                  title={selectedAgent.sessionStartup || selectedAgent.sessionConnection === "starting" ? "Queue for when the agent is ready" : "Send message"}>
                  <ArrowUpRightIcon aria-hidden="true" /></IconButton>}
            </div>
            {pendingQueuedPrompts.length > 0 && <div className="queued-prompts" role="status">
              <div className="queued-prompts-copy">
                <span>{pendingQueuedPrompts.some(item => item.deliveryState === "needs-review")
                  ? "A queued message may already have started. Open its saved attempt if available, or dismiss the held copy. It will not be sent again automatically."
                  : `${pendingQueuedPrompts.length === 1 ? "1 message queued" : `${pendingQueuedPrompts.length} messages queued`} · ` + (
                    selectedAgent.sessionStartup === "failed" ? `retry ${selectedAgent.name}’s setup to send them.` :
                      selectedAgent.archived ? `restore ${selectedAgent.name} to send them.` :
                        selectedAgentBusy ? `they’ll send in order when ${selectedAgent.name} finishes this turn.` :
                          `they’ll send in order when ${selectedAgent.name} is ready.`)}</span>
                <ul>{pendingQueuedPrompts.map((item, index) => <li key={item.requestId ?? index}>
                  <div className="queued-prompt-text">
                    <span title={item.prompt}>{item.prompt.length > 240 ? `${item.prompt.slice(0, 237)}…` : item.prompt}</span>
                    {item.deliveryError && <div className="queued-prompt-error">
                      <small role="alert">Last attempt could not start: {item.deliveryError}</small>
                      <Button type="button" size="sm" variant="outline" className="queued-prompt-retry"
                        disabled={!connected || selectedAgentBusy || selectedAgent.archived || !!selectedAgent.sessionStartup}
                        onClick={() => {
                          void post("retry-queued-prompt", { agentId: selectedAgent.id, requestId: item.requestId })
                            .then(updateRoom)
                            .catch(error => setActionError(error instanceof Error ? error.message : String(error)));
                        }}>Retry now</Button>
                    </div>}
                  </div>
                  {item.deliveryState === "needs-review" && item.recoveryTaskId && <Button type="button" size="sm" variant="outline"
                    className="queued-prompt-review" onClick={() => openRecoveredTask(item.recoveryTaskId)}>
                    Open attempt
                  </Button>}
                  {item.requestId !== "pending-request" && <Button type="button" size="sm" variant="ghost" className="queued-prompt-remove"
                    aria-label={item.deliveryState === "needs-review" ? "Dismiss held message without resending" : "Remove queued message"}
                    title={item.deliveryState === "needs-review" ? "Dismiss held copy; it will not be resent" : "Remove queued message"}
                    onClick={() => {
                      void post("cancel-queued-prompt", { agentId: selectedAgent.id, requestId: item.requestId })
                        .then(updateRoom)
                        .catch(error => setActionError(error instanceof Error ? error.message : String(error)));
                    }}>{item.deliveryState === "needs-review" ? "Dismiss" : "Remove"}</Button>}
                </li>)}</ul>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={async () => {
                if (!await act("cancel-queued-prompts", { agentId: selectedAgent.id })) return;
                queuedPromptRef.current = queuedPromptRef.current
                  .filter(item => item.agentId !== selectedAgent.id);
                saveQueuedPrompts(queuedPromptRef.current);
                setQueuedPrompt(null);
              }}>Clear pending</Button>
            </div>}
          </form>}
          </div>
          </ResizablePanel>
          </ResizablePanelGroup>
          {panelOpen && selectedAgent && !setupOpen && !settingsOpen && codeCanvasAvailable && !combinedReviewMeetingId && <nav className="canvas-tabber" aria-label="Computer controls">
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-expanded={canvasOpen} aria-controls="agent-canvas"
              aria-label={`${canvasOpen ? "Close" : "Open"} ${agentName(sdkRoom, selectedAgent)}’s computer`}
              title={`${canvasOpen ? "Close" : "Open"} computer`}
              onPointerDown={() => { preserveFocusUntil.current = Date.now() + 500; }}
              onClick={toggleCanvas}>
              <MonitorIcon aria-hidden="true" /><span className="sr-only">Computer</span>
            </Button>
          </nav>}
        </DrawerContent>
      </div>
      <Dialog open={!!outcomeTarget} onOpenChange={open => { if (!open) setOutcomeTarget(null); }}>
        <DialogContent className="send-home-dialog" showCloseButton={false}>
        <form className="outcome-dialog" onSubmit={event => {
            event.preventDefault();
            if (!outcomeTarget) return;
            void act("outcome-confirm", { ...outcomeTarget, evidence: outcomeEvidence,
              specialty: outcomeSpecialty, confirmed: outcomeConfirmed }).then(ok => {
              if (ok) setOutcomeTarget(null);
            });
          }}>
          <DialogHeader>
            <DialogTitle>Confirm completed {outcomeTarget?.source ?? "work"} outcome</DialogTitle>
            <DialogDescription>Source: <code>{outcomeTarget?.sourceId}</code>. Check the preserved transcript/review first.
              This awards {outcomeTarget?.source === "review" ? "10 XP and 4" : "20 XP and 8"} office credits once.</DialogDescription>
          </DialogHeader>
          <label>Outcome evidence in your words (10–500 characters)
            <Textarea required minLength={10} maxLength={500} value={outcomeEvidence}
              onChange={event => setOutcomeEvidence(event.target.value)} rows={3} /></label>
          <SelectField label="Specialty" value={outcomeSpecialty} onValueChange={setOutcomeSpecialty}
            options={SPECIALTIES.map(item => ({ value: item, label: item }))} />
          <label><Checkbox checked={outcomeConfirmed}
            onCheckedChange={checked => setOutcomeConfirmed(checked === true)} />
            I reviewed the recorded work and confirm this outcome belongs to this persona and assignment.</label>
          <DialogFooter className="persona-actions">
            <Button size="sm" type="button" onClick={() => setOutcomeTarget(null)}>Cancel</Button>
            <Button size="sm" type="submit" disabled={!outcomeConfirmed || outcomeEvidence.trim().length < 10}>Record once</Button>
          </DialogFooter>
        </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!assignmentAgent} onOpenChange={open => { if (!open && !assignmentSubmitting) setAssignmentAgentId(null); }}>
        <DialogContent className="send-home-dialog" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>New assignment for {assignmentAgent ? agentName(sdkRoom, assignmentAgent) : "agent"}</DialogTitle>
            <DialogDescription>This starts a fresh SDK session. The previous assignment, its messages,
              and working files remain preserved. Repository permissions do not carry over; grant access again if needed.</DialogDescription>
          </DialogHeader>
          <label className="assignment-outcome">Outcome of previous assignment (optional)
            <Input autoFocus maxLength={240} value={assignmentOutcome}
              onChange={event => setAssignmentOutcome(event.target.value)} placeholder="What did the previous assignment accomplish?" />
          </label>
          <ModelPicker label="Model for this assignment" profiles={sdkRoom?.modelProfiles ?? []}
            value={assignmentModelProfileId || sdkRoom?.assignments?.find(item => item.id === assignmentAgent?.assignmentId)?.modelProfileId || "copilot"}
            onChange={setAssignmentModelProfileId} retired={retiredChatGPTPlanModels} />
          <DialogFooter className="send-home-buttons">
            <Button size="sm" type="button" disabled={assignmentSubmitting} onClick={() => setAssignmentAgentId(null)}>Cancel</Button>
            <Button size="sm" type="button" disabled={!assignmentAgent || !canStartAssignment(assignmentAgent) || assignmentSubmitting}
              onClick={() => void newAssignment()}>{assignmentSubmitting ? "Starting…" : "Start new assignment"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!confirmAgent} onOpenChange={open => { if (!open && !confirmSubmitting) closeConfirmation(); }}>
        <DialogContent className="send-home-dialog" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Let {confirmName} go?</DialogTitle>
            <DialogDescription>Remove this agent from the office and its active assignment.
              Choose whether to keep its chat history. Its project files and changes will stay available.</DialogDescription>
          </DialogHeader>
          <fieldset className="retention-choices"><legend>SDK history retention</legend>
            <RadioGroup value={retention} onValueChange={value => setRetention(value as "keep" | "delete-sdk")}
              disabled={confirmSubmitting}>
              <label><RadioGroupItem value="keep" /> Keep SDK session and all history (default)</label>
              <label><RadioGroupItem value="delete-sdk" /> Delete SDK session only; working files remain untouched</label>
            </RadioGroup>
          </fieldset>
          <label className="assignment-outcome">Type <strong>{confirmName}</strong> or agent ID <code>{confirmAgent?.id}</code> to confirm
            <Input ref={confirmCheckboxRef} type="text" autoComplete="off" value={confirmIdentity}
              disabled={confirmSubmitting} onChange={event => setConfirmIdentity(event.target.value)} />
          </label>
          {confirmError && <p className="send-home-error" role="alert">{confirmError}</p>}
          <DialogFooter className="send-home-buttons">
            <Button size="sm" type="button" disabled={confirmSubmitting} onClick={closeConfirmation}>Cancel</Button>
            <Button size="sm" type="button" className="send-home-confirm"
              disabled={!confirmAgent || confirmSubmitting || (confirmIdentity.trim() !== confirmName && confirmIdentity.trim() !== confirmAgent.id)}
              onClick={() => void confirmSendHome()}>{confirmSubmitting ? "Letting go…" : "Let agent go"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {actionError && <Alert variant="destructive" className="storage-error">
        <AlertDescription>{isCopilotAuthenticationError(actionError) ? COPILOT_AUTH_SUMMARY : actionError}</AlertDescription>
        {isCopilotAuthenticationError(actionError) && <CopilotSetupHelp />}
        <AlertAction><IconButton type="button" aria-label="Dismiss error" onClick={() => setActionError("")}><XIcon aria-hidden="true" /></IconButton></AlertAction>
      </Alert>}
    </main>
    </Drawer>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("HappyMachines office root is missing");
if (window.location.hash === "#design") {
  window.history.replaceState(null, "", "/design");
}
if (window.location.pathname.replace(/\/$/, "") === "/design") {
  void import("./sprite-showcase").then(({ mountSpriteShowcase }) => mountSpriteShowcase(root));
} else if (window.location.pathname.replace(/\/$/, "") === "/workbench") {
  void import("./design-workbench").then(({ mountDesignWorkbench }) => mountDesignWorkbench(root));
} else {
  createRoot(root).render(<LiveOffice />);
}
