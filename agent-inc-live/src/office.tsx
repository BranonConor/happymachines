import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AppButton, IconButton, Disclosure, SelectField, Toggle } from "./controls";
import "./shadcn.css";
import "../../agent-inc/app/styles.css";
import "../live.css";
import "../sdk-chat.css";
import "../overview.css";
import "../controls.css";
import "../design-system.css";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "./components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./components/ui/dropdown-menu";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from "./components/ui/empty";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./components/ui/alert";
import { Badge } from "./components/ui/badge";
import { Tabs, TabsList, TabsTab } from "@ui-sdk/react/tabs";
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
import { MenuIcon, PlusIcon, XIcon, ArrowLeftIcon, ArrowUpRightIcon, CodeXmlIcon, PanelLeftCloseIcon, SunIcon, MoonIcon, MoreHorizontalIcon, MoreVerticalIcon, Trash2Icon, ChevronDownIcon, PlayIcon, PauseIcon, Clock3Icon, GitBranchIcon, LoaderCircleIcon, CheckIcon, TerminalIcon, MonitorIcon, SquareIcon, CircleAlertIcon, SearchIcon } from "lucide-react";
import { MAX_AGENTS, type Agent as ServerAgent, type AgentTask, type Meeting as ServerMeeting, type Room as ServerRoom } from "../../server/types";
import type { LiveWorldSceneState, SceneAgent } from "../../agent-inc/game/scene-state";
import { DAY_LENGTH_SECONDS, sampleDaylight } from "../../agent-inc/game/lighting";
import { deskPresence, nextDeskBreak } from "../../agent-inc/game/desk-behavior";
import {
  assignLoungeSpots, routeThroughEnvironment,
} from "../../agent-inc/game/live-layout";
import { agentPortrait, type CharacterAppearanceRef } from "../../agent-inc/game/sprite-art";
import { characterAppearanceFor, characterAppearanceIndexById, COWORKER_APPEARANCES,
  CHARACTER_DEFINITIONS, DEFAULT_CHARACTER_DEFINITION_ID } from "../../agent-inc/game/character-content";
import type { World } from "../../agent-inc/game/world";
import { effectiveProjectAccess, roomActors } from "./room";
import { projectWorldActivity, type WorldActivityIntent } from "./world-activity";
import { projectOfficeRoom, projectRoomToWorkstations, type WorldDeskActor as DeskActor,
  type WorkstationActorProjection } from "./world-projection";
import type { Actor, PersonaRepositoryPolicy, ProjectPolicy, Room as OfficeRoom, Status } from "./room";
import { findOverlappingTasks } from "./task-conflicts";
import { failedMeetingDependency } from "../../server/meeting-dependencies";
import { publishStreamedMessage, type StreamedAssistantMessage } from "./streamed-message-store";
import type { CodeDiffFile } from "./code-diff-workspace";
import { greetingForPersona } from "./greeting";
import type { ModelProfile } from "../../server/providers";
import type { RemoteRepository } from "../../server/github-repositories";
import { progression, RANKS, SPECIALTIES, UPGRADES, assignmentEvidence, reviewEvidence,
  type ProgressEvent, type Specialty } from "../../server/progression";
import { LIVE_OFFICE_ENVIRONMENT, WORKSTATION_ACTIONS, loadEnvironmentDefinition, validateEnvironmentAssetReferences, validateEnvironmentDefinition, workstationApproachPoint, workstationDefinitionFor, type WorldEnvironmentDefinition, type WorkstationAffordance,
  type SpriteInteractionDefinition } from "../../agent-inc/game/environment-content";
import { ENVIRONMENT_ASSET_REGISTRY } from "../../agent-inc/game/asset-registry";
import { environmentNavigationIssues } from "../../agent-inc/game/live-layout";
import { ACTIVE_ENVIRONMENT_KEY, ACTIVATE_ENVIRONMENT_KEY, ENVIRONMENT_ACTIVATION_EVENT, ENVIRONMENT_ACTIVATION_RESULT_EVENT, ENVIRONMENT_ACTIVATION_RESULT_KEY } from "../../agent-inc/game/environment-catalog-keys";
import type { EnvironmentPackIssue } from "../../agent-inc/game/environment-packs";

// Keep task history, trace rendering, and its supporting controls out of the
// initial office bundle. The conversation view is fetched the first time a
// person opens an agent chat, then stays cached by the browser.
const ConversationTranscript = lazy(() => import("./conversation-transcript")
  .then(module => ({ default: module.ConversationTranscript })));
const CodeDiffWorkspace = lazy(() => import("./code-diff-workspace")
  .then(module => ({ default: module.CodeDiffWorkspace })));
const RunTerminal = lazy(() => import("./run-terminal")
  .then(module => ({ default: module.RunTerminal })));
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
  return [displayName, agent.activity, latestMessage, deskLabel, agent.phase, agent.sessionStartup ?? "",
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
  // useful signal. Keep the handoff review-first: a suggestion never starts work.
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
type MeetingIntegrationPreview = { repository: string; branches: string[];
  status: "clean" | "conflicts" | "uncommitted" | "unavailable"; conflicts: string[]; detail?: string;
  integrationReady: boolean; blockers: string[];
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
type ProviderConnection = { id: string; provider: "chatgpt" | "claude"; label: string; connectedAt: number;
  planUsage: boolean; email?: string; name?: string };
type AgentDiffSnapshot = { available: boolean; reason?: string; repository?: string; branch?: string;
  files?: CodeDiffFile[]; truncated?: boolean; fileListTruncated?: boolean; pullRequestUrl?: string;
  branches?: { branch: string; label?: string; current: boolean; recoveryCandidate?: boolean }[] };
function personaFor(room: SdkRoom | null, agent: SdkAgent | undefined): AgentPersona | undefined {
  return room?.personas?.find(persona => persona.id === agent?.personaId);
}
function agentName(room: SdkRoom | null, agent: SdkAgent | undefined): string {
  return personaFor(room, agent)?.name || agent?.name || agent?.id || "Agent";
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

function makeAgent(id: number): SceneAgent {
  return {
    id, state: "idle", x: 100, z: 100, target: { x: 100, z: 100 },
    route: [], workLeft: 0, workTotal: 0, visitedContext: false,
  };
}

function makeScene(environment = LIVE_ENVIRONMENT): LiveWorldSceneState {
  const lastDeskSlot = Math.max(-1, ...environment.desks.map(desk => desk.slot));
  // Start every room at 08:00 in its own authored clock, not the office's old
  // hard-coded daylight offset.
  return {
    mode: "live",
    time: ((8 / 24 - environment.daylightMotion.clockOffset + 1) % 1) * DAY_LENGTH_SECONDS,
    agents: Array.from({ length: lastDeskSlot + 1 }, (_, id) => makeAgent(id)),
    activeAgentSlots: [],
    workflowIndicators: true,
  };
}

function applyRoom(scene: LiveWorldSceneState, workstations: WorkstationActorProjection[], occupied: boolean[], now = Date.now(), environment = LIVE_ENVIRONMENT): Map<number, WorldActivityIntent | null> {
  const minimumDesks = environment.defaultDeskCount;
  const shown = workstations.slice(0, environment.desks.length);
  const lastDeskSlot = Math.max(-1, ...shown.map(workstation => workstation.slot));
  while (scene.agents.length <= lastDeskSlot) scene.agents.push(makeAgent(scene.agents.length));
  scene.agents.length = Math.max(minimumDesks, lastDeskSlot + 1);
  occupied.length = scene.agents.length;
  // Saved desk indices are logical slots, so activity is read by the sorted
  // workstation row while simulation actors remain indexed by their seat ID.
  scene.activeAgentSlots = shown.filter(({ actor }) => !!actor).map(({ slot }) => slot);
  const activity = shown.map(({ actor, workstationId }) => actor ? projectWorldActivity(actor, now, actor.activeTask,
    workstationDefinitionFor(environment, workstationId).activityKeywords) : null);
  const presence = shown.map(({ actor }) => actor ? deskPresence(actor.status, actor.idleSince, now) : null);
  const loungeSpots = assignLoungeSpots(presence.slice(minimumDesks).map(value => value === "break"), environment);
  const representedSlots = new Set<number>();
  shown.forEach(({ slot, actor, destination: deskDestination }, workstationIndex) => {
    representedSlots.add(slot);
    const agent = scene.agents[slot];
    if (!actor) {
      occupied[slot] = false;
      agent.x = agent.z = 100;
      agent.target = { x: 100, z: 100 };
      agent.route = [];
      agent.taskId = undefined;
      agent.activity = undefined;
      agent.state = "idle";
      agent.deskIdle = false;
      return;
    }
    const projectedPresence = activity[workstationIndex]?.presence;
    agent.activity = projectedPresence === "thinking" || projectedPresence === "working" || projectedPresence === "blocked"
      ? projectedPresence : undefined;
    const busy = projectedPresence === "thinking" || projectedPresence === "working" || projectedPresence === "blocked";
    const destination = presence[workstationIndex] !== "break" ? deskDestination :
      workstationIndex < minimumDesks
        ? environment.coffee?.breakSpots[workstationIndex] ?? deskDestination
        : loungeSpots[workstationIndex - minimumDesks] ?? deskDestination;
    if (!destination) throw new Error(`Missing idle destination for workstation ${shown[workstationIndex]?.workstationId ?? slot}`);
    if (!occupied[slot]) {
      agent.x = destination.x;
      agent.z = destination.z;
    }
    occupied[slot] = true;
    agent.deskIdle = presence[workstationIndex] === "waiting";
    if (agent.target.x !== destination.x || agent.target.z !== destination.z) {
      // Characters already in motion briefly reserve their current position
      // and destination. This gives a newly planned route room around both
      // ends of another character's trip during desk swaps and break visits.
      // Reservations expire naturally as characters move; they never affect
      // the provider task or wait for the actual agent to finish.
      const movingActors = scene.agents.flatMap((other, otherSlot) => {
        if (otherSlot === slot || other.state !== "walking" && other.state !== "returning" ||
          Math.abs(other.x) >= environment.room.halfWidth ||
          other.z <= environment.room.back || other.z >= environment.room.front) return [];
        const reservations = [{ point: { x: other.x, z: other.z }, radius: 0.18 }];
        if (Math.abs(other.target.x) < environment.room.halfWidth &&
            other.target.z > environment.room.back && other.target.z < environment.room.front &&
            Math.hypot(other.target.x - other.x, other.target.z - other.z) > 0.2) {
          reservations.push({ point: other.target, radius: 0.18 });
        }
        return reservations;
      });
      const route = routeThroughEnvironment(agent, destination, environment, movingActors);
      if (route === null) {
        // World movement is only a visual projection. If authored room
        // geometry leaves no safe route, keep the actor where they are while
        // the real agent task continues normally.
        agent.route = [];
        agent.target = { x: agent.x, z: agent.z };
      } else {
        agent.route = route;
        agent.target = { ...destination };
      }
    } else {
      agent.target = { ...destination };
    }
    if (busy) {
      agent.taskId = slot + 1;
    } else {
      agent.taskId = undefined;
    }
  });
  for (let slot = 0; slot < scene.agents.length; slot++) {
    if (representedSlots.has(slot)) continue;
    occupied[slot] = false;
    const agent = scene.agents[slot];
    agent.x = agent.z = 100;
    agent.target = { x: 100, z: 100 };
    agent.route = [];
    agent.taskId = undefined;
    agent.activity = undefined;
    agent.state = "idle";
    agent.deskIdle = false;
  }
  occupied.length = scene.agents.length;
  return new Map(shown.map(({ slot }, index) => [slot, activity[index] ?? null]));
}

function updatePersonas(world: World | undefined, room: SdkRoom): void {
  if (!world) return;
  for (const agent of room.agents) {
    if (isActive(agent)) {
      world.setAgentPersona(agent.deskIndex, agentArt(room, agent));
      const characterId = personaFor(room, agent)?.characterDefinitionId ?? DEFAULT_CHARACTER_DEFINITION_ID;
      void world.setAgentCharacterDefinition(agent.deskIndex, characterId).catch((error: unknown) => {
        // Authored character art is presentation-only. A bad/missing sheet must
        // leave the existing procedural appearance in place, not leak an
        // unhandled rejection into the live office UI.
        console.warn(`Could not load character art for ${agent.name}; keeping the current appearance.`, error);
      });
    }
  }
}

function moveAgents(scene: LiveWorldSceneState, delta: number) {
  for (const id of scene.activeAgentSlots ?? []) {
    const agent = scene.agents[id];
    const waypoint = agent.route[0] ?? agent.target;
    const dx = waypoint.x - agent.x;
    const dz = waypoint.z - agent.z;
    const distance = Math.hypot(dx, dz);
    const busy = agent.taskId !== undefined;
    if (distance > 0.02) {
      const step = Math.min(distance, 2.05 * delta);
      agent.x += dx / distance * step;
      agent.z += dz / distance * step;
      agent.state = busy ? "walking" : "returning";
    } else {
      agent.x = waypoint.x;
      agent.z = waypoint.z;
      if (agent.route.length) agent.route.shift();
      agent.state = agent.route.length || Math.hypot(agent.target.x - agent.x, agent.target.z - agent.z) > 0.02 ?
        busy ? "walking" : "returning" : busy ? "working" : "idle";
    }
  }
}

const QUEUED_PROMPTS_STORAGE_KEY = "happymachines.queued-prompts.v2";
const LEGACY_QUEUED_PROMPTS_STORAGE_KEY = "happymachines.queued-startup-prompt.v1";
type QueuedPrompt = { agentId: string; prompt: string; requestId: string };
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
  const sceneTimeRef = useRef<number | null>(null);
  const [connection, setConnection] = useState("Connecting to local Copilot SDK…");
  const [panelOpen, setPanelOpen] = useState(false);
  const [showAllWork, setShowAllWork] = useState(false);
  const [workSearch, setWorkSearch] = useState("");
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasLayoutOpen, setCanvasLayoutOpen] = useState(false);
  const [computerApp, setComputerApp] = useState<"code" | "terminal" | "preview">("code");
  const [taskPreview, setTaskPreview] = useState<{ taskId: string; branch: string; url: string } | null>(null);
  const [taskPreviewLoading, setTaskPreviewLoading] = useState(false);
  const [taskPreviewError, setTaskPreviewError] = useState("");
  const [taskCheckOptions, setTaskCheckOptions] = useState<{ name: string; label: string }[]>([]);
  const [taskCheckPolicy, setTaskCheckPolicy] = useState<{ available: boolean; description: string }>({
    available: false, description: "Checking project-check restrictions…",
  });
  const [taskCheckName, setTaskCheckName] = useState("");
  const [taskCheckBusy, setTaskCheckBusy] = useState(false);
  const [taskCheckResult, setTaskCheckResult] = useState<{ name: string; result: "passed" | "failed" | "blocked"; summary: string; output: string } | null>(null);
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
  const [agentDiff, setAgentDiff] = useState<{ snapshot: AgentDiffSnapshot | null; loading: boolean; error: string | null; updatedAt: number | null }>({
    snapshot: null, loading: false, error: null, updatedAt: null,
  });
  const [selectedDiffPath, setSelectedDiffPath] = useState("");
  const [selectedDiffBranch, setSelectedDiffBranch] = useState("");
  const [selectedDiffTaskId, setSelectedDiffTaskId] = useState("");
  const selectedDiffBranchRef = useRef("");
  const [leftMenuOpen, setLeftMenuOpen] = useState(false);
  const [tab, setTab] = useState<"store" | "agents" | "meetings">("agents");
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
  const [meetingActionPending, setMeetingActionPending] = useState<string | null>(null);
  const [meetingPlanBusy, setMeetingPlanBusy] = useState(false);
  const [meetingPreviewBusy, setMeetingPreviewBusy] = useState(false);
  const [meetingIntegrationBusy, setMeetingIntegrationBusy] = useState(false);
  const [meetingIntegrationPublishBusy, setMeetingIntegrationPublishBusy] = useState(false);
  const [meetingPreview, setMeetingPreview] = useState<MeetingIntegrationPreview | null>(null);
  const [timeSettingsOpen, setTimeSettingsOpen] = useState(false);
  const [timeSliderValue, setTimeSliderValue] = useState<number[]>([480]);
  const [timeLocked, setTimeLocked] = useState(false);
  const [, forceClockRender] = useState(0);
  const [selected, setSelected] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const [furnitureHover, setFurnitureHover] = useState<{
    deskIndex: number; placementId: string; deskId: string; workstationId: string;
    kind: "computer" | "chair"; affordance: WorkstationAffordance; x: number; y: number;
  } | null>(null);
  const [sceneDeskPopover, setSceneDeskPopover] = useState<{
    deskId: string; workstationId: string; x: number; y: number;
  } | null>(null);
  const [inspectHover, setInspectHover] = useState<{ title: string; placementId: string; x: number; y: number } | null>(null);
  const [sceneInspectPopover, setSceneInspectPopover] = useState<{
    interaction: Extract<SpriteInteractionDefinition, { affordance: "inspect" }>;
    placementId: string; x: number; y: number;
  } | null>(null);
  const [draft, setDraft] = useState("");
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
  const [providerBusy, setProviderBusy] = useState(false);
  const [outcomeTarget, setOutcomeTarget] = useState<{ source: "assignment" | "review"; sourceId: string; personaId: string } | null>(null);
  const [outcomeEvidence, setOutcomeEvidence] = useState("");
  const [outcomeSpecialty, setOutcomeSpecialty] = useState<Specialty>("Engineering");
  const [outcomeConfirmed, setOutcomeConfirmed] = useState(false);
  const [claudeTokenDraft, setClaudeTokenDraft] = useState("");
  const [claudeLabelDraft, setClaudeLabelDraft] = useState("");
  const [chatgptModels, setChatgptModels] = useState<{ id: string; name: string }[]>([]);
  const [modelDraft, setModelDraft] = useState({
    id: "", kind: "ollama" as ModelProfile["kind"], model: "", endpoint: "http://127.0.0.1:11434/v1",
    engine: "" as "" | NonNullable<ModelProfile["engine"]>, connectionId: "",
    credentialEnv: "", wireApi: "completions" as "completions" | "responses", wireModel: "",
    maxPromptTokens: "", maxOutputTokens: "", maxContextWindowTokens: "", azureApiVersion: "",
    supportsVision: false, supportsReasoningEffort: false
  });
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
  const activityToggle = useRef<HTMLButtonElement>(null);
  const activityClose = useRef<HTMLButtonElement>(null);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const navigationClose = useRef<HTMLButtonElement>(null);
  const timeValueRef = useRef<HTMLSpanElement>(null);
  const timePopoverValueRef = useRef<HTMLSpanElement>(null);
  const timeSliderRef = useRef<HTMLDivElement>(null);
  const timeSliderActive = useRef(false);
  const timeSettingsOpenRef = useRef(false);
  const projectedButtonPositions = useRef(new WeakMap<HTMLButtonElement, { x: number; y: number }>());
  const agentFocusButtonsRef = useRef(new Map<number, HTMLButtonElement>());
  const agentDetailBack = useRef<HTMLButtonElement>(null);
  const chatOptionsButton = useRef<HTMLButtonElement>(null);
  const restoreChatScroll = useRef<number | null>(null);
  const returnAgentFocus = useRef<"edit" | "settings" | null>(null);
  const storeEntry = useRef<HTMLButtonElement>(null);
  const storeBack = useRef<HTMLButtonElement>(null);
  const returnStoreFocus = useRef(false);
  const sceneRef = useRef<LiveWorldSceneState | null>(null);
  const worldRef = useRef<World | null>(null);
  const preserveFocusUntil = useRef(0);
  const actorsRef = useRef<(DeskActor | null)[]>([]);
  const worldActivityRef = useRef<Map<number, WorldActivityIntent | null>>(new Map());
  const nextBreakRef = useRef(Infinity);
  // The chosen environment owns desk count; start empty and size this when its
  // scene is created instead of inheriting the original office's layout.
  const occupiedRef = useRef<boolean[]>([]);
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
    favicon.href = darkTheme ? "/brand/happymachines-icon-dark.svg" : "/brand/happymachines-icon-light.svg";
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
    if (roomRef.current && next.revision <= roomRef.current.revision) return;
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
    const workstations = projectRoomToWorkstations(next, activeEnvironment);
    const actors: (DeskActor | null)[] = [];
    for (const workstation of workstations) actors[workstation.slot] = workstation.actor;
    actorsRef.current = actors;
    const scene = sceneRef.current;
    if (scene) {
      worldRef.current?.capturePositions();
      worldActivityRef.current = applyRoom(scene, workstations, occupiedRef.current, Date.now(), activeEnvironment);
      nextBreakRef.current = nextDeskBreak(actors.filter((actor): actor is DeskActor => !!actor), Date.now());
      updatePersonas(worldRef.current ?? undefined, next);
      worldRef.current?.setUpgrades((next.progression ?? [])
        .filter(event => event.kind === "purchase").map(event => event.upgradeId));
    }
    setSdkRoom(next);
    setConnection(next.connected ? connectedStatus : next.error || "SDK connection unavailable");
    for (const agent of next.agents) {
      const requestId = agent.review?.id ?? agent.accessRequest?.id;
      if (!agent.archived && requestId && !seenReviews.current.has(requestId)) {
        seenReviews.current.add(requestId);
        selectActor(agent.sessionId);
      }
    }
  };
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
  useEffect(() => {
    if (!selected && leftMenuOpen) void refreshProviderConnections().catch(error =>
      setActionError(error instanceof Error ? error.message : String(error)));
  }, [selected, leftMenuOpen]);
  useEffect(() => {
    if (modelDraft.engine !== "chatgpt-plan" || !modelDraft.connectionId) {
      setChatgptModels([]);
      return;
    }
    let live = true;
    void apiFetch(`/api/connections/chatgpt/models?id=${encodeURIComponent(modelDraft.connectionId)}`, { cache: "no-store" })
      .then(async response => {
        const result = await response.json() as { id: string; name: string }[] | { error?: string };
        if (!response.ok || !Array.isArray(result)) throw new Error((result as { error?: string }).error ?? "Could not load ChatGPT models.");
        if (live) {
          setChatgptModels(result);
          if (result.length && !result.some(item => item.id === modelDraft.model))
            setModelDraft(draft => ({ ...draft, model: result[0].id }));
        }
      }).catch(error => { if (live) setActionError(error instanceof Error ? error.message : String(error)); });
    return () => { live = false; };
  }, [modelDraft.engine, modelDraft.connectionId]);
  const connectChatGPT = async (connectionId?: string) => {
    const popup = window.open("about:blank", "happymachines-chatgpt-auth", "popup,width=520,height=720");
    if (!popup) { setActionError("Allow pop-ups to connect a ChatGPT account."); return; }
    setProviderBusy(true);
    try {
      const response = await apiFetch("/api/connections/chatgpt/start", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(connectionId ? { connectionId } : {}) }) });
      const result = await response.json() as { authorizeUrl?: string; error?: string };
      if (!response.ok || !result.authorizeUrl) throw new Error(result.error ?? "Could not start ChatGPT sign-in.");
      popup.location.href = result.authorizeUrl;
      const start = Date.now();
      const poll = window.setInterval(() => {
        if (popup.closed || Date.now() - start > 120_000) {
          window.clearInterval(poll);
          void refreshProviderConnections().catch(error => setActionError(String(error)));
          setProviderBusy(false);
        }
      }, 1000);
    } catch (error) {
      popup.close();
      setActionError(error instanceof Error ? error.message : String(error));
      setProviderBusy(false);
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
      const provider = providerConnections.find(item => item.id === id)?.provider;
      if (provider === "claude") setActionError("Disconnected locally. Revoke the Claude Code setup token from Claude account Settings → Claude Code.");
      else if (result.remoteRevoked === false) setActionError("Disconnected locally. OpenAI could not confirm remote token revocation; you can also remove HappyMachines in ChatGPT Settings.");
    } catch (error) { setActionError(error instanceof Error ? error.message : String(error)); }
    finally { setProviderBusy(false); }
  };
  const connectClaude = async () => {
    setProviderBusy(true);
    try {
      const response = await apiFetch("/api/connections/claude/connect", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: claudeTokenDraft,
          ...(claudeLabelDraft.trim() ? { label: claudeLabelDraft.trim() } : {}) }) });
      const result = await response.json() as ProviderConnection | { error?: string };
      if (!response.ok || !("provider" in result)) throw new Error((result as { error?: string }).error ?? "Could not connect Claude Code.");
      setClaudeTokenDraft(""); setClaudeLabelDraft("");
      await refreshProviderConnections();
    } catch (error) { setActionError(error instanceof Error ? error.message : String(error)); }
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
    setMeetingPreviewBusy(true);
    setMeetingPreview(null);
    setActionError("");
    try {
      const response = await apiFetch("/api/meeting-integration-preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: currentMeeting.id }),
      });
      const data = await response.json() as MeetingIntegrationPreview & { error?: string };
      if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
      setMeetingPreview(data);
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
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setMeetingIntegrationBusy(false);
    }
  };
  const publishMeetingPullRequest = async () => {
    if (!currentMeeting || meetingIntegrationPublishBusy) return;
    setMeetingIntegrationPublishBusy(true);
    setActionError("");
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
      setActionError(error instanceof Error ? error.message : String(error));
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
    setCanvasOpen(false);
    setCanvasLayoutOpen(false);
  };
  const toggleCanvas = () => {
    const nextOpen = !canvasOpen;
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
    worldRef.current?.focusAgent(null);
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
    returnStoreFocus.current = true;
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

  const selectActor = (key: string) => {
    const agent = roomRef.current?.agents.find(item => item.sessionId === key);
    const index = agent?.deskIndex ?? -1;
    if (!agent || (!agent.archived && !activeEnvironment.desks.some(desk => desk.slot === index))) {
      throw new Error(`Worker has no desk: ${key}`);
    }
    selectedRef.current = key;
    worldRef.current?.focusAgent(agent.archived ? null : index);
    if (!agent.archived && index >= 0) {
      const point = worldRef.current?.projectAgent(index);
      const actor = actorsRef.current[index];
      if (point && actor) setHover({ name: actor.name, ...point });
      hoverDeskRef.current = index;
    } else {
      setHover(null);
      hoverDeskRef.current = null;
    }
    focusedKey.current = `${key}:${agent.archived ? "archived" : index}`;
    setSelected(key);
    closeCanvasImmediately();
    setSettingsOpen(false);
    setPanelOpen(true);
    setTab("agents");
    chatOptionsOpen.current = false;
  };
  const reviewWorkItem = (item: { sessionId?: string; taskId?: string; branch?: string; repository?: string }) => {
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
    selectActor(item.sessionId);
    if (item.taskId) setSelectedDiffTaskId(item.taskId);
    if (item.branch) {
      selectedDiffBranchRef.current = item.branch;
      setSelectedDiffBranch(item.branch);
    }
    setCanvasOpen(true);
    setCanvasLayoutOpen(true);
  };

  useEffect(() => {
    const focusTimer = window.setTimeout(() => {
      if (panelOpen) {
        if (selected || !document.activeElement?.closest("#system-panel")) activityClose.current?.focus();
      } else if (returnFocus.current) {
        returnFocus.current = false;
        activityToggle.current?.focus();
      }
    }, 50);
    return () => window.clearTimeout(focusTimer);
  }, [panelOpen, selected]);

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
    navigationClose.current?.focus();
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
    else if (leftMenuOpen && returnStoreFocus.current) {
      returnStoreFocus.current = false;
      storeEntry.current?.focus();
    }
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
    const refreshCustomRooms = async (event: Event) => {
      const storageEvent = event.type === "storage" ? event as StorageEvent : null;
      if (storageEvent && storageEvent.key !== null && storageEvent.key !== ACTIVE_ENVIRONMENT_KEY && storageEvent.key !== ACTIVATE_ENVIRONMENT_KEY && storageEvent.key !== "happymachines.custom-environments.v1" &&
          !storageEvent.key.startsWith("happymachines.environment-draft.v1.")) return;
      const activationRequested = event.type === ENVIRONMENT_ACTIVATION_EVENT || storageEvent?.key === ACTIVATE_ENVIRONMENT_KEY;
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
              validateEnvironmentAssetReferences(candidate, ENVIRONMENT_ASSET_REGISTRY);
              if (candidate.id === requestedId && environmentNavigationIssues(candidate).length === 0) requested = candidate;
            } catch {
              // Invalid direct payloads follow the normal unavailable-room path.
            }
          }
          if (!active) return;
          const assignedSlots = sdkRoom?.agents.filter(isActive).map(agent => agent.deskIndex) ?? [];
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
        if (activationRequested) {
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
  }, [sdkRoom]);

  useEffect(() => {
    if (!host.current) return;
    const scene = makeScene(activeEnvironment);
    if (sceneTimeRef.current !== null) scene.time = sceneTimeRef.current;
    sceneRef.current = scene;
    occupiedRef.current = Array(activeEnvironment.defaultDeskCount).fill(false);
    let world: World | undefined;
    let feed: EventSource | null = null;
    let disposed = false;
    void import("../../agent-inc/game/world").then(({ createWorld }) => {
      if (disposed || !host.current) return;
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
          setHover(actor && position ? { name: actor.name, ...position } : null);
        },
        onAgentSelect(index) {
          const actor = actorsRef.current[index];
          if (actor) selectActor(actor.key);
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
            title: spriteInteraction.title, placementId, x: clientX - hostBounds.left, y: clientY - hostBounds.top,
          });
          hoverDeskRef.current = null;
          setHover(null);
          setFurnitureHover(null);
        },
        onSpriteSelect(spriteInteraction, clientX, clientY, placementId) {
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
          const current = worldActivityRef.current.get(index)?.workstationNotice ?? null;
          const recentTool = actor?.recentTool;
          if (actor?.status === "thinking" && !actor.activeTask && recentTool &&
              current !== "thinking" && current !== "blocked" &&
              Date.now() >= recentTool.at + 5_000) return "thinking";
          return current;
        },
        recoveryCueForStation(index) {
          return worldActivityRef.current.get(index)?.recoveryCue ?? null;
        },
      });
      worldRef.current = world;
      if (roomRef.current) updatePersonas(world, roomRef.current);
    }).catch(error => {
      if (disposed || !host.current) return;
      host.current.classList.add("static-fallback");
      setConnection(`3D office unavailable; live status remains visible. ${error instanceof Error ? error.message : String(error)}`);
    });
    void fetch("/", { cache: "no-store" }).then(() => {
      if (disposed) return;
      feed = new EventSource("/api/events");
      feed.onmessage = (event) => {
      try {
        const update = JSON.parse(event.data) as SdkRoom;
        if (typeof update.revision !== "number" || typeof update.workspace !== "string") {
          throw new Error("Invalid SDK office status");
        }
        updateRoom(update);
      } catch (error) {
        setConnection(`Office update failed: ${error instanceof Error ? error.message : String(error)}`);
      }
      };
      feed.addEventListener("stream-message", event => {
      try {
        const update = JSON.parse((event as MessageEvent<string>).data) as StreamedAssistantMessage;
        if (typeof update.sessionId !== "string" || !update.message ||
          typeof update.message.id !== "string" || update.message.role !== "assistant" ||
          typeof update.message.content !== "string" || update.message.pending !== true) return;
        publishStreamedMessage(update);
      } catch (error) {
        console.error("Invalid streamed message update:", error);
      }
      });
      feed.addEventListener("error", () => {
        setConnection("Connection interrupted; reconnecting to the local SDK office…");
      });
      return apiFetch("/api/state");
    }).then(async response => {
      if (!response) return;
      if (!response.ok) throw new Error(`Local server returned ${response.status}`);
      const initial = await response.json() as SdkRoom;
      if (!roomRef.current || initial.revision >= roomRef.current.revision) {
        updateRoom(initial);
      }
    }).catch(error => setConnection(`Cannot reach local SDK office: ${error instanceof Error ? error.message : String(error)}`));
    void apiFetch("/api/search-capability").then(async response => {
      if (!response.ok) throw new Error(`Local server returned ${response.status}`);
      const capability: unknown = await response.json();
      if (!capability || typeof capability !== "object" || !("reason" in capability) ||
        typeof capability.reason !== "string" || !("available" in capability) ||
        typeof capability.available !== "boolean") throw new Error("Invalid search capability");
      setSearchCapability(capability.reason);
    }).catch(error => setSearchCapability(`Web search status unavailable: ${error instanceof Error ? error.message : String(error)}`));
    let raf = 0;
    let last = performance.now();
    let accumulator = 0;
    let animationTime = last / 1000;
    let shownClockSecond = -1;
    const onVisibility = () => {
      last = performance.now();
      accumulator = 0;
      world?.capturePositions();
    };
    const frame = (now: number) => {
      if (Date.now() >= nextBreakRef.current && roomRef.current) {
        const workstations = projectRoomToWorkstations(roomRef.current, activeEnvironment);
        const actors = workstations.map(workstation => workstation.actor);
        world?.capturePositions();
        worldActivityRef.current = applyRoom(scene, workstations, occupiedRef.current, Date.now(), activeEnvironment);
        nextBreakRef.current = nextDeskBreak(actors.filter((actor): actor is DeskActor => !!actor), Date.now());
      }
      const elapsed = Math.min((now - last) / 1000, 0.2);
      last = now;
      if (!document.hidden) {
        if (timeLockedRef.current) accumulator = 0;
        // Keep the clock moving at the selected rate during normal frames, but
        // cap catch-up work after a stall so one slow frame cannot trigger a
        // long burst of simulation updates and make the next frame stutter too.
        else accumulator += Math.min(elapsed, 0.05);
        let advanced = false;
        while (accumulator >= STEP) {
          world?.capturePositions();
          moveAgents(scene, STEP);
          scene.time += STEP;
          accumulator -= STEP;
          advanced = true;
        }
        animationTime += elapsed;
        world?.render(animationTime, 0, accumulator / STEP, advanced,
          document.documentElement.dataset.officeTheme === "dark");
        const currentClockSecond = Math.floor(scene.time);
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
        if (world && host.current) {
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
          agentFocusButtonsRef.current.forEach((button, deskIndex) => {
            const position = world?.projectAgent(deskIndex);
            if (button.hidden === !!position) button.hidden = !position;
            if (position) {
              const previous = projectedButtonPositions.current.get(button);
              if (!previous || Math.abs(position.x - previous.x) > 0.35 || Math.abs(position.y - previous.y) > 0.35) {
                button.style.left = `${position.x}px`;
                button.style.top = `${position.y}px`;
                projectedButtonPositions.current.set(button, position);
              }
            }
          });
        }
      }
      raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(frame);
    return () => {
      sceneTimeRef.current = scene.time;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      disposed = true;
      feed?.close();
      world?.dispose();
      worldRef.current = null;
      sceneRef.current = null;
    };
  }, [activeEnvironment]);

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
      const reconnecting = agent.phase === "error" && /^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(agent.activity);
      const hasFailure = agent.phase === "permission" || agent.phase === "interrupted" ||
        (agent.phase === "error" && !reconnecting) || task?.status === "interrupted" || task?.status === "failed";
      const staleMinutes = task?.status === "running" && (agent.phase === "thinking" || agent.phase === "working")
        ? Math.floor(Math.max(0, recoveryNow - task.updatedAt) / 60_000) : 0;
      const stale = !hasFailure && staleMinutes >= 3;
      const recovery = agent.phase === "permission" ? "Permission needed" :
        agent.phase === "interrupted" ? "Work interrupted" : reconnecting ? "Reconnecting" :
          agent.phase === "error" ? "Agent needs attention" :
        task?.status === "interrupted" ? "Work interrupted" : task?.status === "failed" ? "Work failed" :
        stale ? "No recent update" : null;
      if (!recovery) return [];
      const detail = stale ? `No new activity for ${staleMinutes} minutes. Long operations can take time; this task is still running.` :
        agent.phase === "permission" || agent.phase === "error" || agent.phase === "interrupted" ? agent.activity :
        task?.error || task?.checkpoint?.summary || task?.goal || "Open the conversation to review this work.";
      return [{ id: agent.id, sessionId: agent.sessionId, name: agentName(sdkRoom, agent), recovery,
        canReconnect: agent.phase === "error" && !reconnecting,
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
      const codeChangedAfterVerification = !!latestVerification && (task?.events ?? []).some(event =>
        event.type === "task.diff.updated" && event.sequence > latestVerification.sequence);
      const status = workItem.status === "running" ? "In progress" : workItem.status === "completed"
        ? task?.humanReview?.decision === "accepted" ? "Accepted"
          : task?.humanReview?.decision === "changes-requested" ? "Changes requested" : "Ready to review"
        :
        workItem.status === "failed" ? "Failed" : workItem.status === "interrupted" ? "Interrupted" : "Stopped";
      const activeAgent = sdkRoom?.agents.find(candidate => (candidate.personaId ?? candidate.id) === workItem.agentId &&
        candidate.assignmentId === (task?.assignmentId ?? workItem.assignmentId) && !candidate.archived);
      const canRetry = !!task && !!activeAgent && !workItem.sourceMeetingId &&
        ["failed", "interrupted", "cancelled"].includes(task.status) &&
        !["thinking", "working", "permission"].includes(activeAgent.phase);
      const detail = task?.error || (task?.status === "completed" && task.finalSummary) ||
        task?.checkpoint?.summary || task?.goal || workItem.goal;
        return { id: workItem.id, taskId: task?.id, meetingId: undefined, name: agent ? agentName(sdkRoom!, agent) : "Agent", sessionId: agent?.sessionId,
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
          goal: owner.task, detail: owner.waitingReason ?? "Approved and waiting to start.",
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
    return showAllWork ? matches : matches.slice(0, 6);
  }, [recentWorkItems, showAllWork, workSearch]);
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
  const signKind = connected ? "online" : sdkRoom?.error ? "error" :
    connection.startsWith("Connecting") ? "connecting" : "offline";
  const signLabel = connected ? "SDK online" : sdkRoom?.error ? "SDK needs attention" :
    signKind === "connecting" ? "Connecting…" : "SDK offline";
  const selectedAgent = sdkRoom?.agents.find(agent => agent.sessionId === selected);
  const selectedAgentBusy = !!selectedAgent && ["thinking", "working", "permission"].includes(selectedAgent.phase);
  const pendingQueuedPrompts = useMemo(() => {
    if (!selectedAgent) return [];
    const durable = sdkRoom?.queuedPrompts?.filter(item => item.agentId === selectedAgent.id) ?? [];
    if (durable.length) return durable;
    return queuedPrompt?.agentId === selectedAgent.id
      ? [{ ...queuedPrompt, requestId: "pending-request" }]
      : [];
  }, [sdkRoom?.queuedPrompts, selectedAgent?.id, queuedPrompt]);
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
  const writableRepositories = new Set(effectiveProjectAccess(sdkRoom?.projects ?? [],
    selectedPersona?.repositoryPolicies).filter(project => project.write)
    .map(project => project.project.repository.fullName.toLowerCase()));
  if (selectedAgent?.repository?.scope === "edit" && selectedAgent.repository.remote?.fullName) {
    writableRepositories.add(selectedAgent.repository.remote.fullName.toLowerCase());
  }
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
  const cachedCodeTask = [...(sdkRoom?.tasks ?? [])].reverse().find(task =>
    (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
    !!task.repository && task.repository.toLowerCase() === selectedCodeRepository && !!task.branch &&
    task.branch === (selectedDiffBranch || codeSourceTask?.branch) && !!task.diffSnapshot);
  const activeCodeTask = [...(sdkRoom?.tasks ?? [])].reverse().find(task =>
    (task.agentId === selectedAgent?.id || task.agentId === selectedAgent?.personaId) &&
    !!task.repository && task.repository.toLowerCase() === selectedCodeRepository && !!task.branch &&
    task.branch === (selectedDiffBranch || agentDiff.snapshot?.branch || codeSourceTask?.branch));
  const codeCanvasAvailable = !!selectedAgent && (selectedAgent.repository?.scope === "edit" ||
    effectiveProjectAccess(sdkRoom?.projects ?? [], selectedPersona?.repositoryPolicies).some(project => project.write));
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
        const result = response.status === 403 || response.status === 404 ? { running: false } :
          await response.json() as { running?: boolean; url?: string; branch?: string; error?: string };
        if (!current) return;
        if (!response.ok && response.status !== 403 && response.status !== 404) {
          throw new Error(result.error || `Preview status unavailable (${response.status}).`);
        }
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
        if (current) setTaskPreviewError(error instanceof Error ? error.message : String(error));
      } finally { inFlight = false; }
    };
    void refreshStatus();
    const timer = window.setInterval(() => { void refreshStatus(); }, 4_000);
    return () => { current = false; window.clearInterval(timer); };
  }, [activeCodeTask?.id, activeCodeTask?.branch, agentDiff.snapshot?.branch, computerApp, selectedDiffBranch,
    taskPreview?.taskId, taskPreview?.branch]);
  useEffect(() => {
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
    const cached = cachedCodeTask?.diffSnapshot;
    const cachedSnapshot: AgentDiffSnapshot | null = cached ? {
      available: true,
      repository: cached.repository,
      branch: cached.branch,
      files: cached.files.map(file => ({ ...file, patch: "" })),
      truncated: cached.truncated,
      fileListTruncated: cached.fileListTruncated,
      ...(cached.pullRequestUrl ? { pullRequestUrl: cached.pullRequestUrl } : {}),
      branches: [{ branch: cached.branch, label: cached.branch, current: true }],
    } : null;
    setAgentDiff({ snapshot: cachedSnapshot, loading: true, error: null, updatedAt: cached ? cached.updatedAt : null });
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => { live = false; controller.abort(); window.clearInterval(timer); };
  }, [panelOpen, selectedAgent?.id, selectedAgent?.repository?.scope, selectedAgent?.repository?.worktree?.path,
    codeSourceTask?.id, codeSourceTask?.repository, codeSourceTask?.branch, cachedCodeTask?.id, cachedCodeTask?.diffSnapshot?.updatedAt,
    codeCanvasAvailable, selectedDiffBranch]);
  const diffSnapshot = agentDiff.snapshot;
  const diffFiles = diffSnapshot?.available ? diffSnapshot.files ?? [] : [];
  const activeDiffFile = diffFiles.find(file => file.path === selectedDiffPath) ?? diffFiles[0];
  // Keep options to the branch name alone so long refs use the Select's normal
  // truncation and never compete with badges or secondary labels for space.
  const branchOptions = diffSnapshot?.branches?.map(branch => branch.branch) ?? [];
  useEffect(() => {
    let current = true;
    setTaskCheckOptions([]);
    setTaskCheckPolicy({ available: false, description: "Checking project-check restrictions…" });
    setTaskCheckName("");
    setTaskCheckResult(null);
    setTaskCheckError("");
    if (!panelOpen || !canvasOpen || computerApp !== "code" || !activeCodeTask) return;
    void apiFetch("/api/task-checks", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list", taskId: activeCodeTask.id }) }).then(async response => {
      const result = await response.json() as { checks?: { name: string; label: string }[];
        executionPolicy?: { available: boolean; description: string }; error?: string };
      if (!response.ok) throw new Error(result.error || "Project checks are unavailable.");
      if (!current) return;
      const checks = result.checks ?? [];
      setTaskCheckOptions(checks);
      setTaskCheckPolicy(result.executionPolicy ?? { available: false,
        description: "Project-check restrictions could not be confirmed; checks are disabled." });
      setTaskCheckName(checks.find(check => /type.?check/i.test(check.name))?.name ?? checks[0]?.name ?? "");
    }).catch(error => { if (current) setTaskCheckError(error instanceof Error ? error.message : "Project checks are unavailable."); });
    return () => { current = false; };
  }, [panelOpen, canvasOpen, computerApp, activeCodeTask?.id, selectedDiffBranch]);
  const runTaskCheck = async (action: "run" | "stop") => {
    if (!activeCodeTask) return;
    setTaskCheckBusy(true);
    setTaskCheckError("");
    try {
      const response = await apiFetch("/api/task-checks", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, taskId: activeCodeTask.id, ...(action === "run" ? { name: taskCheckName } : {}) }) });
      const result = await response.json() as { name?: string; result?: "passed" | "failed" | "blocked"; summary?: string; output?: string; error?: string };
      if (!response.ok) throw new Error(result.error || `Project check could not ${action === "run" ? "run" : "stop"}.`);
      if (action === "run" && result.result && result.summary) setTaskCheckResult({
        name: result.name ?? taskCheckName, result: result.result, summary: result.summary, output: result.output ?? "",
      });
    } catch (error) { setTaskCheckError(error instanceof Error ? error.message : "Project check failed."); }
    finally { setTaskCheckBusy(false); }
  };
  useEffect(() => {
    if (selectedAgent?.accessRequest || selectedAgent?.review) {
      setSettingsOpen(false);
      if (selectedPersona?.setupCompleted !== false) setProfileEditingId(null);
    }
  }, [selectedAgent?.accessRequest?.id, selectedAgent?.review?.id]);
  const setupOpen = !!selectedPersona && (selectedPersona.setupCompleted === false ||
    profileEditingId === selectedPersona.id);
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
  const currentMeeting = meetings.find(item => item.id === meetingId) ?? meetings[0];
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
  const recommendTeamMates = (request: string) => {
    if (!sdkRoom || !selectedAgent) return [];
    const workstreams = requestedWorkstreams(request);
    const personaFor = (agent: SdkAgent) => sdkRoom.personas?.find(item => item.id === agent.personaId);
    const selectedPersona = personaFor(selectedAgent);
    const selectedRole = [selectedPersona?.profile.title, ...(selectedPersona?.profile.specialties ?? [])]
      .filter(Boolean).join(" ");
    const uncoveredWorkstreams = workstreams.filter(stream => !stream.fit.test(selectedRole));
    const available = activeAgents.filter(agent => agent.id !== selectedAgent.id && meetingReady(agent))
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
    setMeetingPreview(null);
    const owners = meeting.draftPlan?.owners ?? meeting.owners;
    setMeetingSummary(meeting.draftPlan?.summary ?? meeting.summary);
    setMeetingOwners(Object.fromEntries(owners.map(owner => [owner.agentId, owner.task])));
    setMeetingDependencies(Object.fromEntries(owners.map(owner => [owner.agentId, owner.dependsOn ?? []])));
    hydratedMeetingDraft.current = meeting.id;
    if (meeting.draftPlan) meetingDraftRevisions.current.set(meeting.id, meeting.draftPlan.revision);
    setMeetingDraftSave(meeting.draftPlan ? { meetingId: meeting.id, status: "saved" } : null);
    setMeetingDraftNotice("");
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
    await meetingAction("meeting-start-followups", { meetingId: currentMeeting.id });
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
  const profileEditor = (persona: AgentPersona) => <form className="persona-form" onSubmit={event => {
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
          <SelectContent>{COWORKER_APPEARANCES.map(appearance => <SelectItem key={appearance.id} value={appearance.id}>
            {appearanceName(appearance.id)}
          </SelectItem>)}</SelectContent>
        </Select></label>
        {CHARACTER_DEFINITIONS.length > 1 && <label>Character style <Select value={profileDraft.characterDefinitionId}
          onValueChange={characterDefinitionId => {
            if (characterDefinitionId) setProfileDraft({ ...profileDraft, characterDefinitionId });
          }}>
          <SelectTrigger size="sm" aria-label="Character style"><SelectValue /></SelectTrigger>
          <SelectContent>{CHARACTER_DEFINITIONS.map(definition => <SelectItem key={definition.id} value={definition.id}>
            {appearanceName(definition.id)}
          </SelectItem>)}</SelectContent>
        </Select></label>}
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
    return <section className="career-panel panel-section" aria-label={`${persona.name} career`}>
      <h4>Career · {RANKS[level].name}</h4>
      <p>{earned} XP · {level + 1 < RANKS.length ?
        `${RANKS[level + 1].xp - earned} XP to ${RANKS[level + 1].name}` : "Highest level eligible"}</p>
      <div className="career-meter" role="progressbar" aria-label="Career XP" aria-valuenow={earned}
        aria-valuemin={0} aria-valuemax={RANKS.at(-1)!.xp}><span style={{ width: `${Math.min(100, earned / RANKS.at(-1)!.xp * 100)}%` }} /></div>
      <p>Earned specialties: {[...career.specialties.get(persona.id) ?? []]
        .map(([name, points]) => `${name} ${points} XP`).join(" · ") || "None yet"}</p>
      {level + 1 < RANKS.length && earned >= RANKS[level + 1].xp &&
        <AppButton type="button" onClick={() => {
          if (window.confirm(`Promote ${persona.name} to ${RANKS[level + 1].name}? Cosmetic title only; no permissions change.`)) {
            void act("promotion", { personaId: persona.id, rank: level + 1, confirmed: true });
          }
        }}>Confirm promotion to {RANKS[level + 1].name}</AppButton>}
      <h4>Outcome evidence</h4>
      {!evidence.length && <p>No confirmed outcomes yet. Existing completion labels do not award XP.</p>}
      <ul>{evidence.map(event => <li key={event.id}>
        <strong>{event.source === "review" ? "Review" : "Assignment"} · {event.specialty} · +{event.xp} XP</strong>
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
      worldRef.current?.focusAgent(!agent?.archived && activeEnvironment.desks.some(desk => desk.slot === index) ? index : null);
      focusedKey.current = key;
    }
  }, [sdkRoom?.revision, selected, activeEnvironment]);
  const daylight = sampleDaylight(sceneRef.current?.time ?? 0, activeEnvironment.daylight, activeEnvironment.daylightMotion);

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
                          ["In progress", "Waiting", "Queued"].includes(item.status) ? "secondary" : "outline"}>{item.status}</Badge></div>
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
                          if (meeting) {
                            setSelected("");
                            setSettingsOpen(false);
                            selectMeeting(meeting);
                            setTab("meetings");
                            setPanelOpen(true);
                          }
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
                <div className="activity-row-heading"><strong>Team task limit</strong></div>
                <p>Maximum approved team tasks running at once. Lowering the limit lets current work finish before starting more.</p>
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
                <AppButton ref={storeEntry} type="button" onClick={() => { setTab("store"); setPanelOpen(true); setLeftMenuOpen(false); }}>Open Store →</AppButton>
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
                <div className="activity-row-heading"><strong>Subscription-backed accounts</strong>
                  <Badge variant="secondary" className="activity-tag">{providerConnections.length} connected</Badge></div>
                <p>Connect a ChatGPT plan or Claude Code account. Credentials stay local to this HappyMachines installation.</p>
                <AppButton type="button" className="overview-primary" disabled={providerBusy} onClick={() => void connectChatGPT()}>
                  {providerBusy ? "Connecting…" : "Continue with ChatGPT"}
                </AppButton>
                <form className="overview-model-form" onSubmit={event => { event.preventDefault(); void connectClaude(); }}>
                  <label>Claude Code setup token
                    <Input type="password" required value={claudeTokenDraft} autoComplete="off"
                      placeholder="Paste token from claude setup-token"
                      onChange={event => setClaudeTokenDraft(event.target.value)} />
                  </label>
                  <label>Account label (optional)
                    <Input maxLength={80} value={claudeLabelDraft} placeholder="Claude Code"
                      onChange={event => setClaudeLabelDraft(event.target.value)} />
                  </label>
                  <AppButton type="submit" className="overview-primary" disabled={providerBusy || !claudeTokenDraft.trim()}>
                    Connect Claude Code
                  </AppButton>
                  <small>Create a token with <code>claude setup-token</code>. Disconnecting removes it from this installation; revoke it in Claude account settings too.</small>
                </form>
                {providerConnections.map(item => <div className="activity-row" key={item.id}>
                  <div className="activity-row-heading"><strong>{item.name || item.label}</strong>
                    <Badge variant="secondary" className="activity-tag">{item.provider === "chatgpt" ?
                      item.planUsage ? "ChatGPT plan connected" : "Sign-in only" : "Claude Code connected"}</Badge></div>
                  <div className="overview-actions">
                    {item.provider === "chatgpt" && <AppButton type="button" disabled={providerBusy} onClick={() => void connectChatGPT(item.id)}>Reconnect</AppButton>}
                    <AppButton type="button" disabled={providerBusy} onClick={() => void disconnectChatGPT(item.id)}>Disconnect</AppButton>
                  </div>
                </div>)}
              </div>
              <Disclosure.Root className="activity-row overview-model">
                <div className="activity-row-heading"><strong>Model provider</strong>
                  <Badge variant="secondary" className="activity-tag">{sdkRoom?.defaultModelProfileId ?? "copilot"}</Badge></div>
                <SelectField label="Default for new agents" disabled={!sdkRoom}
                  value={sdkRoom?.defaultModelProfileId ?? "copilot"}
                  onValueChange={id => void act("model-default", { id })}
                  options={(sdkRoom?.modelProfiles ?? [{ id: "copilot", kind: "copilot", model: "auto" }]).map(profile =>
                    ({ value: profile.id, label: `${profile.id} · ${profile.engine === "chatgpt-plan" ? "Codex / ChatGPT plan" : profile.engine === "claude-code" ? "Claude Code" : profile.kind} / ${profile.model}${profile.engine === "chatgpt-plan" && retiredChatGPTPlanModels.has(profile.model) ? " (retired)" : ""}`,
                      disabled: profile.engine === "chatgpt-plan" && retiredChatGPTPlanModels.has(profile.model) }))} />
                <Disclosure.Trigger className="overview-disclosure">Add a model profile or see provider details</Disclosure.Trigger>
                <Disclosure.Panel className="ui-disclosure-panel overview-disclosure-panel">
                  <p>Profiles are immutable. Changing the default affects new agents only; use a new assignment to change an existing agent's model.</p>
                  <p>Choose a subscription-backed runtime or an API/local model profile. Use an environment variable name, never a key. GitHub authentication and tool permissions remain separate.</p>
                  <form className="overview-model-form" onSubmit={event => {
                  event.preventDefault();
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
                  <h3>Add immutable model profile</h3>
                  <label>Profile ID <Input required pattern="[a-zA-Z][a-zA-Z0-9_-]*" maxLength={64} value={modelDraft.id}
                    onChange={event => setModelDraft(draft => ({ ...draft, id: event.target.value }))} /></label>
                  <SelectField label="Agent engine" value={modelDraft.engine} onValueChange={engine => setModelDraft(draft => ({
                    ...draft, engine, connectionId: "", model: engine === "claude-code" ? "claude-sonnet-4-5" : "",
                    kind: engine === "chatgpt-plan" ? "openai" : engine === "claude-code" ? "anthropic" : draft.kind,
                  }))} options={[
                    { value: "", label: "API, local, or Copilot profile" },
                    { value: "chatgpt-plan", label: "ChatGPT plan (Codex app-server)" },
                    { value: "claude-code", label: "Claude Code subscription" },
                  ]} />
                  {modelDraft.engine && <SelectField label="Signed-in account" value={modelDraft.connectionId}
                    onValueChange={connectionId => setModelDraft(draft => ({ ...draft, connectionId, model: "" }))}
                    options={providerConnections.filter(item => item.provider === (modelDraft.engine === "chatgpt-plan" ? "chatgpt" : "claude"))
                      .map(item => ({ value: item.id, label: item.name || item.label }))} />}
                  {!modelDraft.engine && <SelectField label="Provider" value={modelDraft.kind} onValueChange={kind => setModelDraft(draft => ({
                    ...draft, kind,
                    endpoint: kind === "ollama" ? "http://127.0.0.1:11434/v1" : ""
                  }))} options={[
                    { value: "copilot", label: "Copilot account model" },
                    { value: "ollama", label: "Local Ollama" },
                    { value: "openai", label: "OpenAI-compatible HTTPS" },
                    { value: "anthropic", label: "Anthropic HTTPS" },
                    { value: "azure", label: "Azure HTTPS" },
                  ]} />}
                  {modelDraft.engine === "chatgpt-plan" && chatgptModels.length > 0 ?
                    <SelectField label="Model" value={modelDraft.model}
                      onValueChange={model => setModelDraft(draft => ({ ...draft, model }))}
                      options={chatgptModels.map(item => ({ value: item.id, label: item.name }))} /> :
                  <label>Model ID <Input required value={modelDraft.model}
                    onChange={event => setModelDraft(draft => ({ ...draft, model: event.target.value }))} /></label>
                  }
                  {!modelDraft.engine && modelDraft.kind !== "copilot" && <label>Endpoint <Input required type="url" value={modelDraft.endpoint}
                    onChange={event => setModelDraft(draft => ({ ...draft, endpoint: event.target.value }))} /></label>}
                  {!modelDraft.engine && modelDraft.kind !== "copilot" && <label>API key environment variable name {modelDraft.kind === "ollama" && "(optional)"}
                    <Input required={modelDraft.kind !== "ollama"} placeholder="MY_PROVIDER_API_KEY" value={modelDraft.credentialEnv}
                      onChange={event => setModelDraft(draft => ({ ...draft, credentialEnv: event.target.value }))} /></label>}
                  {["openai", "azure"].includes(modelDraft.kind) && <SelectField label="Wire API"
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
                  <AppButton type="submit" className="overview-primary">Save profile (no secrets)</AppButton>
                </form>
                <AppButton type="button" className="overview-model-list" onClick={() => void apiFetch("/api/copilot-models").then(async response => {
                  const result: unknown = await response.json();
                  if (!response.ok) throw new Error((result as { error?: string }).error ?? `Model list returned ${response.status}`);
                  if (!Array.isArray(result)) throw new Error("Invalid model list.");
                  setCopilotModels(result as { id: string; name: string }[]);
                }).catch(error => setActionError(`Copilot model list unavailable: ${error instanceof Error ? error.message : String(error)}`))}>
                  List Copilot account models</AppButton>
                {copilotModels && <p role="status">{copilotModels.length ? copilotModels.map(model => `${model.name} (${model.id})`).join(", ") :
                  "No Copilot account models returned."}</p>}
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

  return (
    <Drawer open={panelOpen} disablePointerDismissal onOpenChange={open => {
      if (open) setPanelOpen(true);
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
        .meeting-panel .meeting-integration-worktree { display: grid; gap: 4px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius); background: var(--muted); }
        .meeting-panel .meeting-integration-worktree code { overflow-wrap: anywhere; }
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
          <DrawerTrigger render={<IconButton ref={navigationToggle} type="button" className="navigation-toggle" aria-expanded={leftMenuOpen}
            aria-controls="workspace-navigation" aria-label={leftMenuOpen ? "Close workspace navigation" : "Open workspace navigation"} /> }>
            <MenuIcon aria-hidden="true" />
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
                <PopoverTrigger className="time-preview" title="Open office time settings"
                  aria-label={`Office time ${daylight.label}; open time settings`}>
                  <span className="time-icon" aria-hidden="true"><Clock3Icon /></span>
                  <span ref={timeValueRef} className="time-value">{daylight.label}</span>
                  <span className="time-arrow" aria-hidden="true"><ChevronDownIcon /></span>
                </PopoverTrigger>
                <PopoverContent side="bottom" className="time-popover" align="start" sideOffset={8} aria-label="Office time settings">
                <div className="time-popover-heading"><strong>Office time</strong><span ref={timePopoverValueRef}>{daylight.label}</span></div>
                <label className="time-slider-label" htmlFor="office-time-slider">Set time of day</label>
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
                    setTimeLocked(false);
                  }} />
                <div className="time-slider-endpoints" aria-hidden="true"><span>00:00</span><span>12:00</span><span>23:30</span></div>
                <AppButton variant="outline" className="time-lock-toggle" type="button" aria-pressed={timeLocked}
                  onClick={() => setTimeLocked(locked => !locked)}>
                  {timeLocked ? <PlayIcon aria-hidden="true" /> : <PauseIcon aria-hidden="true" />}{timeLocked ? "Resume time" : "Lock at this time"}
                </AppButton>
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
          <div ref={host} className="world-host">
            {hover && <Badge ref={hoverLabelRef} variant="secondary" className="agent-hover" style={{ left: hover.x, top: hover.y }}>{hover.name}</Badge>}
            {inspectHover && <Badge variant="secondary" className="agent-hover world-inspect-hover"
              style={{ left: inspectHover.x, top: inspectHover.y }}>Inspect {inspectHover.title}</Badge>}
            <Popover open={!!sceneInspectPopover} onOpenChange={open => { if (!open) setSceneInspectPopover(null); }}>
              {sceneInspectPopover && <PopoverTrigger tabIndex={-1}
                aria-label={`Inspect ${sceneInspectPopover.interaction.title}`}
                className="scene-desk-popover-anchor"
                style={{ left: sceneInspectPopover.x, top: sceneInspectPopover.y }} />}
              <PopoverContent className="scene-inspect-popover" side="bottom" align="start" sideOffset={8}
                aria-label={sceneInspectPopover?.interaction.title ?? "Room detail"}>
                <PopoverTitle>{sceneInspectPopover?.interaction.title}</PopoverTitle>
                <p>{sceneInspectPopover?.interaction.description}</p>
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
                </div>;
              })()}
            </div>
            {activeAgents.map(agent => {
              const actor = actors.find(item => item.key === agent.sessionId);
              const inMeeting = sceneMeeting?.participantIds.includes(agent.id) ?? false;
              return <button key={agent.id} ref={button => {
                if (button) agentFocusButtonsRef.current.set(agent.deskIndex, button);
                else agentFocusButtonsRef.current.delete(agent.deskIndex);
              }} type="button" className="keyboard-agent-target"
                data-agent-desk={agent.deskIndex}
                data-meeting-participant={inMeeting || undefined}
                aria-label={`Chat with ${actor?.name ?? "agent"} at desk ${agent.deskIndex + 1}${inMeeting ? `; in ${sceneMeeting?.kind}` : ""}`}
                onFocus={() => {
                  const point = worldRef.current?.projectAgent(agent.deskIndex);
                  hoverDeskRef.current = agent.deskIndex;
                  if (point && actor) setHover({ name: `${actor.name}${inMeeting ? ` · ${sceneMeeting?.kind}` : ""}`, ...point });
                }}
                onBlur={() => {
                  if (selectedRef.current !== agent.sessionId) {
                    hoverDeskRef.current = null;
                    setHover(null);
                  }
                }}
                onClick={() => selectActor(agent.sessionId)} />;
            })}
            {sceneMeeting && <div className="world-callout live-callout" role="status" aria-live="polite">
              <AppButton variant="ghost" type="button" className="office-status-link"
                onClick={() => { unfocusActor(); setTab("meetings"); selectMeeting(sceneMeeting); setPanelOpen(true); }}>
                {sceneMeeting.kind === "review" ? "Review" : "Meeting"} · {sceneMeeting.participantIds.length} agents
              </AppButton>
            </div>}
          </div>
        </section>
        <DrawerContent id="system-panel" container={drawerPortalContainer}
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
          aria-label={selectedAgent ? `${selectedActor?.name ?? "Agent"} ${setupOpen ? "profile setup" : settingsOpen ? "settings" : "conversation"}` : tab === "store" ? "Store" : tab === "meetings" ? "Meetings" : "Agents"}
          aria-hidden={!panelOpen} inert={!panelOpen}>
          <ResizablePanelGroup groupRef={canvasGroupRef} id="agent-panel-split" orientation="horizontal"
            defaultLayout={{ codeCanvas: 0, conversation: 100 }} className="agent-panel-split">
          <ResizablePanel id="codeCanvas" defaultSize={0} minSize={canvasLayoutOpen ? "35" : 0} maxSize="82" collapsible className="code-canvas-panel">
          <div className="canvas-panel-inner">
          {selectedAgent && !setupOpen && !settingsOpen && <section id="agent-canvas" className="agent-canvas"
            aria-label="Code changes canvas" aria-hidden={!canvasOpen} inert={!canvasOpen}>
            <div className="agent-canvas-heading">
              <IconButton type="button" className="canvas-header-toggle"
                aria-expanded={canvasOpen} aria-controls="agent-canvas"
                aria-label={`${canvasOpen ? "Close" : "Open"} code canvas`} title={`${canvasOpen ? "Close" : "Open"} code canvas`} onClick={toggleCanvas}>
                <PanelLeftCloseIcon aria-hidden="true" />
              </IconButton>
              <MonitorIcon className="canvas-heading-code-icon" aria-hidden="true" />
              <span>Computer</span>
              <Badge variant="secondary" className="computer-app-indicator" aria-label={`Open app: ${computerApp === "code" ? "Code" : computerApp === "terminal" ? "Terminal" : "Preview"}`}>
                {computerApp === "code" ? <CodeXmlIcon aria-hidden="true" /> : computerApp === "terminal" ?
                  <TerminalIcon aria-hidden="true" /> : <MonitorIcon aria-hidden="true" />}
                {computerApp === "code" ? "Code" : computerApp === "terminal" ? "Terminal" : "Preview"}
              </Badge>
              <div className="agent-canvas-heading-actions">
                {diffSnapshot?.pullRequestUrl && <Button size="sm" className="canvas-pull-request-link"
                  render={<a href={diffSnapshot.pullRequestUrl} target="_blank" rel="noreferrer" />}>Pull request <ArrowUpRightIcon aria-hidden="true" /></Button>}
                <div className="canvas-branch-picker">
                  <Select value={selectedDiffBranch || diffSnapshot?.branch || "__no_agent_branches__"}
                    onValueChange={branch => {
                      if (!branch || branch === "__no_agent_branches__") return;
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
                </div>
              </div>
            </div>
            {computerApp === "terminal" ? <Suspense fallback={<div className="canvas-diff-loading" role="status">Loading run activity…</div>}>
              <RunTerminal task={activeCodeTask ?? null} />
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
                  {taskPreviewError && <Alert variant="destructive" className="computer-preview-error"><AlertDescription>{taskPreviewError}</AlertDescription></Alert>}
                  <Button type="button" size="sm" disabled={!activeCodeTask || taskPreviewLoading} onClick={async () => {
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
                {taskCheckBusy ? <Button type="button" size="sm" variant="outline" onClick={() => void runTaskCheck("stop")}>
                  <SquareIcon aria-hidden="true" /> Stop check
                </Button> : <Button type="button" size="sm" disabled={!taskCheckPolicy.available || !taskCheckName || !taskCheckOptions.some(check => check.name === taskCheckName)}
                  onClick={() => void runTaskCheck("run")}><PlayIcon aria-hidden="true" /> Run check</Button>}
                {taskCheckResult && <Badge variant={taskCheckResult.result === "passed" ? "default" : taskCheckResult.result === "failed" ? "destructive" : "secondary"}
                  role="status">Harness check · {taskCheckResult.result}</Badge>}
              </div>}
              {taskCheckError && <Alert variant="destructive" className="canvas-diff-notice"><AlertDescription>{taskCheckError}</AlertDescription></Alert>}
              {taskCheckResult?.output && <details className="canvas-check-output">
                <summary>{taskCheckResult.summary}</summary>
                <pre>{taskCheckResult.output}</pre>
              </details>}
              {agentDiff.error && <Alert variant="destructive" className="canvas-diff-notice canvas-diff-error">
                <AlertDescription>{agentDiff.error}</AlertDescription>
              </Alert>}
              {!diffSnapshot && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true">{agentDiff.loading ? <LoaderCircleIcon className="animate-spin" /> : <GitBranchIcon />}</EmptyMedia>
                  <EmptyTitle>{agentDiff.loading ? "Loading code changes" : "Waiting for code changes"}</EmptyTitle>
                  <EmptyDescription>Code changes will appear here as the agent works on its branch.</EmptyDescription>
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
                  <EmptyTitle>No code changes yet</EmptyTitle>
                  <EmptyDescription>This branch is clean. New and edited files will show up here automatically.</EmptyDescription>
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
                onClick={setupOpen && selectedPersona?.setupCompleted === false ? backToActivity :
                  setupOpen || settingsOpen ? backToConversation : backToActivity}
                aria-label={setupOpen && selectedPersona?.setupCompleted === false ? "Back to agents" :
                  setupOpen || settingsOpen ? "Back to conversation" : "Back to agents"}><ArrowLeftIcon aria-hidden="true" /></IconButton> : (tab === "store" || newHireOpen) &&
                <IconButton ref={storeBack} type="button" className="chat-back"
                  onClick={() => { if (newHireOpen) { setNewHireOpen(false); setActionError(""); } else backToOverview(); }}
                  aria-label={newHireOpen ? "Back to agents" : "Back to Overview"}><ArrowLeftIcon aria-hidden="true" /></IconButton>}
              <h2>{newHireOpen ? "Add agent" : selectedAgent ? settingsOpen ? "Agent settings" : setupOpen && selectedPersona?.setupCompleted !== false ?
                "Edit agent" : selectedActor?.name : tab === "store" ? "Store" : tab === "meetings" ? "Meetings" : "Agents"}</h2>
              {selectedAgent && <Badge variant="secondary" className={`activity-tag chat-status status-${selectedActor?.status}`}>
                {selectedAgent.archived ? "Archived" : selectedAgent.sessionStartup === "starting" ? "Starting" :
                  selectedAgent.sessionStartup === "failed" ? "Setup failed" :
                    selectedAgent.phase === "error" && /^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity) ?
                      "Reconnecting" : selectedAgent.phase}</Badge>}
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
          {!selectedAgent && !newHireOpen && tab !== "store" && <Tabs className="activity-tabs-shell" value={tab}
            onValueChange={value => { if (value === "agents" || value === "meetings") setTab(value); }}>
            <TabsList aria-label="Manage views" className="activity-tabs-list">
              <TabsTab value="agents" className="activity-tab">Agents</TabsTab>
              <TabsTab value="meetings" className="activity-tab">Meetings</TabsTab>
            </TabsList>
          </Tabs>}
          <MessageScrollerProvider key={selectedAgent ? selectedAgent.id : "activity-list"}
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
              <section className="activity-view meeting-panel" aria-label="Manual meetings and reviews">
                <div className="meeting-intro panel-section">
                  <span className="overview-group-label">Collaborate</span>
                  <h3>Meetings & reviews</h3>
                  <p>Choose 2–4 available agents. You decide what to share and approve each turn.
                    Chats and repository permissions are never shared automatically.</p>
                </div>
                <form className="panel-section" onSubmit={event => { event.preventDefault(); void createMeeting(); }}>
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
                </form>
                {meetings.length > 0 && <div className="panel-section meeting-records">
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
                  <h3>{currentMeeting.kind === "review" ? "Review" : "Meeting"} · {currentMeeting.agenda}</h3>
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
                    {currentMeeting.status === "completed" && <div className="meeting-integration-preview">
                      <div className="meeting-owner-heading"><strong>Branch check</strong>
                        <Button type="button" size="sm" variant="outline" disabled={meetingPreviewBusy}
                          onClick={() => void previewMeetingBranches()}>
                          {meetingPreviewBusy ? "Checking…" : meetingPreview ? "Check again" : "Check branch conflicts"}
                        </Button>
                      </div>
                      <small>Checks the completed changes together without changing any agent's work.</small>
                      {currentMeeting.integrationWorktree && <div className="meeting-integration-worktree" role="status">
                        <strong>Combined review branch is ready</strong>
                        <code>{currentMeeting.integrationWorktree.branch}</code>
                        <small>Open this combined copy to review the team's changes together.</small>
                        {currentMeeting.integrationWorktree.pullRequestUrl
                          ? <a href={currentMeeting.integrationWorktree.pullRequestUrl} target="_blank" rel="noreferrer">Open team pull request</a>
                          : <Button type="button" size="sm" variant="outline" disabled={meetingIntegrationPublishBusy}
                            onClick={() => void publishMeetingPullRequest()}>
                            {meetingIntegrationPublishBusy ? "Publishing reviewed team result…" : "Publish combined team pull request"}
                          </Button>}
                        {(() => {
                          const reviewOwner = currentMeeting.owners.find(owner =>
                            sdkRoom?.agents.some(agent => agent.id === owner.agentId &&
                              agent.repository?.remote?.fullName?.toLowerCase() ===
                                currentMeeting.integrationWorktree!.repository.toLowerCase()));
                          const reviewAgent = reviewOwner && sdkRoom?.agents.find(agent => agent.id === reviewOwner.agentId);
                          return reviewAgent ? <Button type="button" size="sm" variant="outline" onClick={() => {
                            const branch = currentMeeting.integrationWorktree!.branch;
                            selectedDiffBranchRef.current = branch;
                            try { window.localStorage.setItem(diffBranchPreferenceKey(reviewAgent.id, currentMeeting.integrationWorktree!.repository), branch); }
                            catch { /* The selected branch still works for this session. */ }
                            selectActor(reviewAgent.sessionId);
                            setSelectedDiffBranch(branch);
                            setCanvasOpen(true);
                            setCanvasLayoutOpen(true);
                            setPanelOpen(true);
                            setTab("agents");
                          }}>Open combined changes</Button> : null;
                        })()}
                      </div>}
                      {meetingPreview && <div className="meeting-integration-results" role="status">
                        <small>{meetingPreview.repository}</small>
                        <div className="meeting-integration-result">
                          <div className="meeting-owner-heading">
                            <strong>{meetingPreview.branches.length} branches</strong>
                            <Badge variant={meetingPreview.integrationReady ? "default" : meetingPreview.status === "conflicts" ? "destructive" : "secondary"}>
                              {meetingPreview.integrationReady ? "Ready to combine" : meetingPreview.status === "clean" ? "Preview clean" : meetingPreview.status === "conflicts" ? "Conflicts" :
                                meetingPreview.status === "uncommitted" ? "Needs commit" : "Unavailable"}
                            </Badge>
                          </div>
                          {!!meetingPreview.blockers.length && <ul className="meeting-integration-blockers">
                            {meetingPreview.blockers.map((blocker, index) => <li key={`${index}-${blocker}`}>{blocker}</li>)}
                          </ul>}
                          <small>{meetingPreview.branches.map(branch => <code key={branch}>{branch}</code>)}</small>
                          {!!meetingPreview.previewedAt && <small>Checked {new Date(meetingPreview.previewedAt).toLocaleTimeString()} · {meetingPreview.branchCommits?.map(({ branch, commit }) =>
                            `${branch}@${commit.slice(0, 8)}`).join(" · ")}</small>}
                          {meetingPreview.detail && <small>{meetingPreview.detail}</small>}
                          {!!meetingPreview.conflicts.length && <small>Conflicting files · {meetingPreview.conflicts.join(", ")}</small>}
                          {meetingPreview.status === "clean" && <>
                            {!currentMeeting.integrationWorktree && meetingPreview.integrationReady && <Button type="button" size="sm"
                              disabled={meetingIntegrationBusy} onClick={() => void createMeetingReviewBranch()}>
                              {meetingIntegrationBusy ? "Preparing review branch…" : "Create combined review branch"}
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
                          <span>Reassigned “{change.task}” from {meetingName(change.fromAgentId)} to {meetingName(change.toAgentId)} · {new Date(change.at).toLocaleString()}</span>
                        </li>)}
                      </ul>}
                      {currentMeeting.owners.map(owner => {
                        const ownerTask = owner.taskId ? sdkRoom?.tasks?.find(task => task.id === owner.taskId) :
                          [...(sdkRoom?.tasks ?? [])].reverse().find(task => task.sourceMeetingId === currentMeeting.id &&
                            task.agentId === owner.agentId && task.goal === owner.task);
                        const savedOutcome = owner.outcome;
                        const ownerAgent = sdkRoom?.agents.find(agent => agent.id === owner.agentId);
                        const availableReassignmentTargets = currentMeeting.participantIds
                          .filter(agentId => agentId !== owner.agentId &&
                            !currentMeeting.owners.some(candidate => candidate.agentId === agentId))
                          .map(agentId => sdkRoom?.agents.find(agent => agent.id === agentId))
                          .filter((agent): agent is ServerAgent => !!agent && !agent.archived && !!agent.assignmentId);
                        const ownerStatus = owner.status ?? ownerTask?.status ?? "queued";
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
                          <p>{owner.task}</p>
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
                          {savedOutcome?.review && <div className="meeting-owner-review">
                            <Badge variant={savedOutcome.review.decision === "accepted" ? "default" : "destructive"}>
                              {savedOutcome.review.decision === "accepted" ? "Review accepted" : "Changes requested"}
                            </Badge>
                            {!!savedOutcome.review.note && <small>{savedOutcome.review.note}</small>}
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
                            {(["queued", "cancelled"].includes(ownerStatus) && owner.startApproved && !owner.taskId) && !!availableReassignmentTargets.length &&
                              <Select value={null} onValueChange={agentId => {
                                if (agentId) void meetingAction("meeting-followup-reassign", {
                                  meetingId: currentMeeting.id, fromAgentId: owner.agentId, toAgentId: agentId,
                                });
                              }} disabled={meetingBusy || !connected}>
                                <SelectTrigger size="sm" aria-label={`Reassign ${meetingName(owner.agentId)}'s task`}>
                                  <SelectValue placeholder="Reassign to…" />
                                </SelectTrigger>
                                <SelectContent align="start">
                                  {availableReassignmentTargets.map(agent => <SelectItem key={agent.id} value={agent.id}>
                                    {meetingName(agent.id)}
                                  </SelectItem>)}
                                </SelectContent>
                              </Select>}
                            {(ownerTask?.diffSnapshot?.pullRequestUrl ?? savedOutcome?.diff?.pullRequestUrl) && <Button type="button" size="sm"
                              render={<a href={ownerTask?.diffSnapshot?.pullRequestUrl ?? savedOutcome?.diff?.pullRequestUrl}
                                target="_blank" rel="noreferrer" />}>Review pull request <ArrowUpRightIcon aria-hidden="true" /></Button>}
                            {ownerStatus === "queued" && owner.startApproved && <Button type="button" size="sm" variant="outline"
                              disabled={meetingBusy || !connected} onClick={() => void meetingAction("meeting-followup-cancel", {
                                meetingId: currentMeeting.id, agentId: owner.agentId,
                              })}>Cancel queued work</Button>}
                            {ownerAgent && <Button type="button" size="sm" variant="outline" onClick={() => {
                              setSelected(ownerAgent.sessionId);
                              setSettingsOpen(false);
                              setTab("agents");
                              setPanelOpen(true);
                            }}>Open conversation</Button>}
                            {(ownerTask?.branch ?? savedOutcome?.diff?.branch) && <small className="meeting-owner-checkpoint">Branch · <code>{ownerTask?.branch ?? savedOutcome?.diff?.branch}</code></small>}
                          </div>
                        </div>;
                      })}
                      {currentMeeting.owners.some(owner => owner.status === "queued" && !owner.startApproved ||
                        !!owner.assignmentId && ["failed", "interrupted"].includes(owner.status ?? "") &&
                          sdkRoom?.agents.find(agent => agent.id === owner.agentId)?.assignmentId === owner.assignmentId) &&
                        <AppButton type="button" disabled={meetingBusy || !connected}
                          onClick={() => void startMeetingFollowUps()}>
                          {meetingBusy ? "Starting…" : currentMeeting.owners.some(owner => owner.status === "queued" && !owner.startApproved)
                            ? "Start assigned work" : "Retry unfinished work"}
                        </AppButton>}
                    </div>}
                    {!currentMeeting.summary && <p>Handoff ended without a final summary. Completed turns above remain available.</p>}
                  </>}
                </div>}
              </section>
            )}
            {!selectedAgent && !agentCreationPending && tab === "agents" && (
              <section className="activity-view conversations-list" aria-label="Agents and conversations">
                {!!sdkRoom?.agents.length && <div className="agent-roster-search">
                  <SearchIcon aria-hidden="true" />
                  <Input type="search" value={agentSearch} onChange={event => setAgentSearch(event.target.value)}
                    placeholder="Find an agent…" aria-label="Find an agent" />
                  {agentSearch && <IconButton type="button" className="agent-roster-search-clear"
                    onClick={() => setAgentSearch("")} aria-label="Clear agent search"><XIcon aria-hidden="true" /></IconButton>}
                </div>}
                {!(sdkRoom?.agents.length) && <Empty className="agents-empty">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><MenuIcon aria-hidden="true" /></EmptyMedia>
                    <EmptyTitle>Your office is ready for its first agent.</EmptyTitle>
                    <EmptyDescription>Create an agent to start a conversation or assign work.</EmptyDescription>
                  </EmptyHeader>
                </Empty>}
                {[...(sdkRoom?.agents ?? [])].sort((a, b) =>
                  Number(a.archived) - Number(b.archived) ||
                  (b.lastUserMessageAt ?? b.createdAt) - (a.lastUserMessageAt ?? a.createdAt) ||
                  (a.deskIndex ?? a.lastDeskIndex ?? 0) - (b.deskIndex ?? b.lastDeskIndex ?? 0) ||
                  a.id.localeCompare(b.id)).filter(agent =>
                    agentMatchesRosterSearch(agent, agentSearch, agentName(sdkRoom, agent))).map(agent => {
                  const actor = actors.find(item => item.key === agent.sessionId);
                  const last = agent.messages.at(-1);
                  const name = agentName(sdkRoom, agent);
                  const activityLabel = agent.activity.replace(/\s*·\s*[^\s·]+\/[^\s·]+(?:\s+\([^)]*\))?\s*$/, "");
                  return <div className={`conversation-row ${agent.archived ? "agent-archived" : ""}`} key={agent.id}>
                    <button type="button"
                      className="agent-row-main h-auto min-h-0 w-full justify-start rounded-none px-0 py-3 text-left font-normal whitespace-normal"
                      onClick={() => selectActor(agent.sessionId)}
                      aria-label={`Open ${name}${agent.archived ? " archived" : ""} conversation`}>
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
                      relatedTaskNames={relatedTaskNames}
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
                      onReviewTask={task => {
                        if (!task.branch) return;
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
          </MessageScrollerProvider>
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
          {selectedAgent?.phase === "error" && !selectedAgent.archived && <AppButton type="button" className="focus-button"
            disabled={/^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity)}
            onClick={() => void act("retry", { agentId: selectedAgent.id })}>
            {/^(?:Connection interrupted · reconnecting|Reconnecting to provider)/.test(selectedAgent.activity) ? "Reconnecting…" :
              selectedAgent.sessionStartup === "failed" ? "Retry agent setup" : "Retry agent connection"}</AppButton>}
          {selectedAgent && !setupOpen && !settingsOpen && !selectedAgent.archived && <form className="conversation-composer" onSubmit={event => {
            event.preventDefault();
            if (!draft.trim()) return;
            const prompt = draft;
            const requestKey = `${selectedAgent.id}:${prompt}`;
            const requestId = sendRequestIds.current.get(requestKey) ?? crypto.randomUUID();
            sendRequestIds.current.set(requestKey, requestId);
            if (sendRequestIds.current.size > 12) sendRequestIds.current.delete(sendRequestIds.current.keys().next().value!);
            setDraft("");
            if (codeCanvasAvailable && /\b(code|implement|build|fix|refactor|edit|change|branch|pull request|pr)\b/i.test(prompt)) {
              setCanvasOpen(true);
              setCanvasLayoutOpen(true);
            }
            setSelectedDiffTaskId("");
            try { window.localStorage.removeItem(diffTaskPreferenceKey(selectedAgent.id)); }
            catch { /* The current session still follows the new attempt. */ }
            if (selectedAgent.sessionStartup || selectedAgentBusy) {
              const queued = { agentId: selectedAgent.id, prompt, requestId };
              // The server persists this queue with the room and delivers it
              // after startup or the current turn, including after reloads.
              setQueuedPrompt({ agentId: queued.agentId, prompt });
              void post("queue-prompt", queued).then(nextRoom => {
                sendRequestIds.current.delete(requestKey);
                updateRoom(nextRoom);
              }).catch(error => {
                setQueuedPrompt(current => current?.agentId === selectedAgent.id ? null : current);
                setDraft(current => current || prompt);
                setActionError(error instanceof Error ? error.message : String(error));
              });
              return;
            }
            void act("send", { agentId: selectedAgent.id, prompt, requestId }).then(ok => {
              if (ok) sendRequestIds.current.delete(requestKey);
              else setDraft(prompt);
            });
          }}>
            {shouldRouteToTeamPlanner(draft) && <aside className="team-plan-suggestion" role="note">
              <div className="team-plan-suggestion-copy">
                <strong>{requestedWorkstreams(draft).length > 1
                  ? `This request spans ${requestedWorkstreams(draft).map(item => item.label).join(" and ")}.`
                  : "A team plan may help with this request."}</strong>
                <span>{canPlanCurrentRequestWithTeam
                  ? `${recommendTeamMates(draft).length
                    ? `Suggested: ${recommendTeamMates(draft).map(item => `${meetingName(item.agent.id)}${item.match ? ` · ${item.match.label}` : ""}`).join(", ")}. `
                    : "You can choose teammates after opening the plan. "}You can plan it with a team, or send it to ${meetingName(selectedAgent.id)} as usual. Nothing starts unless you finish the handoff.`
                  : "Team planning needs at least two available agents. You can still send this directly to the selected agent."}</span>
              </div>
              {canPlanCurrentRequestWithTeam && <Button type="button" size="sm" variant="outline" onClick={() => {
                const prompt = draft.trim();
                if (!prompt) return;
                setDraft("");
                planCurrentRequestWithTeam(prompt);
              }}>Plan with team</Button>}
            </aside>}
            <div><Textarea id="chat-prompt" value={draft} onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} rows={2} maxLength={12000} placeholder={selectedAgent.sessionStartup === "starting"
                ? "Write a message to send when they’re ready…"
                : selectedAgentBusy ? "Queue a message for after this turn…" : "Ask something, or start a task…"}
              disabled={!connected || selectedAgent.sessionStartup === "failed" || selectedAgent.phase === "error"} />
              {selectedAgentBusy ? <IconButton type="button" aria-label="Stop agent response" title="Stop agent response"
                onClick={() => {
                  const requestId = stopRequestIds.current.get(selectedAgent.id) ?? crypto.randomUUID();
                  stopRequestIds.current.set(selectedAgent.id, requestId);
                  void act("stop", { agentId: selectedAgent.id, requestId }).then(ok => {
                    if (ok) stopRequestIds.current.delete(selectedAgent.id);
                  });
                }}><SquareIcon aria-hidden="true" /></IconButton> :
                <IconButton type="submit" disabled={!connected || selectedAgent.sessionStartup === "failed" || !draft.trim() || selectedAgent.phase === "error"}
                  aria-label={selectedAgent.sessionStartup ? "Queue message" : "Send message"}
                  title={selectedAgent.sessionStartup ? "Queue for when the agent is ready" : "Send message"}>
                  <ArrowUpRightIcon aria-hidden="true" /></IconButton>}
            </div>
            {pendingQueuedPrompts.length > 0 && <div className="queued-prompts" role="status">
              <div className="queued-prompts-copy">
                <span>{pendingQueuedPrompts.length === 1 ? "1 message queued" : `${pendingQueuedPrompts.length} messages queued`} · {
                  selectedAgent.sessionStartup === "failed" ? `retry ${selectedAgent.name}’s setup to send them.` :
                    selectedAgent.archived ? `restore ${selectedAgent.name} to send them.` :
                      selectedAgentBusy ? `they’ll send in order when ${selectedAgent.name} finishes this turn.` :
                        `they’ll send in order when ${selectedAgent.name} is ready.`}</span>
                <ul>{pendingQueuedPrompts.map((item, index) => <li key={item.requestId ?? index}>
                  <span title={item.prompt}>{item.prompt.length > 240 ? `${item.prompt.slice(0, 237)}…` : item.prompt}</span>
                  {item.requestId !== "pending-request" && <Button type="button" size="sm" variant="ghost" className="queued-prompt-remove"
                    aria-label="Remove queued message" title="Remove queued message"
                    onClick={() => {
                      void post("cancel-queued-prompt", { agentId: selectedAgent.id, requestId: item.requestId })
                        .then(updateRoom)
                        .catch(error => setActionError(error instanceof Error ? error.message : String(error)));
                    }}>Remove</Button>}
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
          {panelOpen && selectedAgent && !setupOpen && !settingsOpen && codeCanvasAvailable && <nav className="canvas-tabber" aria-label="Agent work panels">
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-expanded={canvasOpen} aria-controls="agent-canvas"
              aria-pressed={computerApp === "code"}
              aria-label={`${canvasOpen ? "Close" : "Open"} code changes`}
              title={canvasOpen ? "Close code changes" : "Open code changes"}
              onPointerDown={() => { preserveFocusUntil.current = Date.now() + 500; }}
              onClick={() => {
                if (canvasOpen && computerApp === "code") { toggleCanvas(); return; }
                setComputerApp("code");
                if (!canvasOpen) toggleCanvas();
              }}>
              <CodeXmlIcon aria-hidden="true" /><span className="sr-only">Code changes</span>
            </Button>
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-label="Terminal panel" aria-pressed={computerApp === "terminal"} title="Terminal"
              onPointerDown={() => { preserveFocusUntil.current = Date.now() + 500; }}
              onClick={() => {
                if (canvasOpen && computerApp === "terminal") { toggleCanvas(); return; }
                setComputerApp("terminal");
                if (!canvasOpen) toggleCanvas();
              }}>
              <TerminalIcon aria-hidden="true" /><span className="sr-only">Terminal</span>
            </Button>
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-label="Preview panel" aria-pressed={computerApp === "preview"} title="Preview"
              onPointerDown={() => { preserveFocusUntil.current = Date.now() + 500; }}
              onClick={() => {
                if (canvasOpen && computerApp === "preview") { toggleCanvas(); return; }
                setComputerApp("preview");
                if (!canvasOpen) toggleCanvas();
              }}>
              <MonitorIcon aria-hidden="true" /><span className="sr-only">Preview</span>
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
          <SelectField label="Model profile for new SDK session"
            value={assignmentModelProfileId || sdkRoom?.assignments?.find(item => item.id === assignmentAgent?.assignmentId)?.modelProfileId || "copilot"}
            onValueChange={setAssignmentModelProfileId}
            options={(sdkRoom?.modelProfiles ?? []).map(profile => ({
              value: profile.id, label: `${profile.id} · ${profile.kind} / ${profile.model}${profile.engine === "chatgpt-plan" && retiredChatGPTPlanModels.has(profile.model) ? " (retired)" : ""}`,
              disabled: profile.engine === "chatgpt-plan" && retiredChatGPTPlanModels.has(profile.model),
            }))} />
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
        <AlertDescription>{actionError}</AlertDescription>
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
