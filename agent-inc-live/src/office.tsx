import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { CodeBlock, CodeBlockActions, CodeBlockCopyButton, CodeBlockHeader, CodeBlockTitle } from "./components/ui/code-block";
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
import { MenuIcon, PlusIcon, XIcon, ArrowLeftIcon, ArrowUpRightIcon, CodeXmlIcon, PanelLeftCloseIcon, SunIcon, MoonIcon, MoreHorizontalIcon, MoreVerticalIcon, Trash2Icon, ChevronDownIcon, PlayIcon, PauseIcon, Clock3Icon, GitBranchIcon, LoaderCircleIcon, CheckIcon, TerminalIcon, MonitorIcon, SquareIcon } from "lucide-react";
import { MAX_AGENTS, type Agent as ServerAgent, type Room as ServerRoom } from "../../server/types";
import {
  COFFEE_SPOTS, DESKS, initialProgress, Simulation,
} from "../../agent-inc/game/simulation";
import type { Agent, Request } from "../../agent-inc/game/simulation";
import { DAY_LENGTH_SECONDS, sampleDaylight } from "../../agent-inc/game/lighting";
import { deskPresence, nextDeskBreak } from "../../agent-inc/game/desk-behavior";
import {
  EXTRA_DESKS, LIVE_COFFEE_Z, MAX_LIVE_DESKS, MIN_LIVE_DESKS,
  assignLoungeSpots, routeAroundDividers,
} from "../../agent-inc/game/live-layout";
import { agentPortrait } from "../../agent-inc/game/sprite-art";
import { createWorld } from "../../agent-inc/game/world";
import { effectiveProjectAccess, noticeActivityForActor, roomActors } from "./room";
import type { Actor, PersonaRepositoryPolicy, ProjectPolicy, Room as OfficeRoom, Status } from "./room";
import { SafeMarkdown } from "./markdown";
import { ConversationTranscript } from "./conversation-transcript";
import { publishStreamedMessage, type StreamedAssistantMessage } from "./streamed-message-store";
import { greetingForPersona } from "./greeting";
import type { ModelProfile } from "../../server/providers";
import type { RemoteRepository } from "../../server/github-repositories";
import { progression, RANKS, SPECIALTIES, UPGRADES, assignmentEvidence, reviewEvidence,
  type ProgressEvent, type Specialty } from "../../server/progression";

const LIVE_DESKS = [...DESKS, ...EXTRA_DESKS];
const LIVE_COFFEE_SPOTS = COFFEE_SPOTS.map(({ x }) => ({ x, z: LIVE_COFFEE_Z + 0.75 }));
const STEP = 1 / 30;
const connectedStatus = "Live local agent runtime";
const themeKey = "agentcorp-harness-theme";
const retiredChatGPTPlanModels = new Set(["gpt-5.4"]);
type AgentPersona = {
  id: string; name: string; artId: number; createdAt: number; updatedAt: number;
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
type Meeting = {
  id: string; kind: "meeting" | "review"; status: "open" | "running" | "completed" | "cancelled" | "interrupted";
  agenda: string; participantIds: string[]; sharedText: string; repository?: string; maxTurns: number;
  turns: { agentId: string; handoffText: string; response: string; at: number }[]; nextIndex: number;
  summary: string; owners: { agentId: string; task: string; assignmentId?: string }[];
  createdAt: number; updatedAt: number; error?: string;
};
type SdkRoom = ServerRoom & { agents: SdkAgent[]; personas?: AgentPersona[]; assignments?: Assignment[];
  projects?: ProjectPolicy[]; meetings?: Meeting[] };
type DeskChoice = { kind: "create" } | { kind: "move"; agentId: string; deskIndex: number } |
  { kind: "restore"; agentId: string };
type DeskDrag = { source: DeskChoice; startX: number; startY: number; x: number; y: number; targetIndex: number | null };
type ProviderConnection = { id: string; provider: "chatgpt" | "claude"; label: string; connectedAt: number;
  planUsage: boolean; email?: string; name?: string };
type AgentDiffFile = { path: string; status: "added" | "modified" | "deleted" | "renamed";
  additions: number; deletions: number; patch: string; binary?: boolean };
type AgentDiffSnapshot = { available: boolean; reason?: string; repository?: string; branch?: string;
  files?: AgentDiffFile[]; truncated?: boolean; pullRequestUrl?: string;
  branches?: { branch: string; label?: string; current: boolean }[] };
type DiffRow = { kind: "add" | "delete" | "context" | "hunk"; oldNumber: string; newNumber: string; content: string };
type DeskActor = Actor & { idleSince?: number };
function highlightCode(content: string): ReactNode[] {
  const tokenPattern = /(\/\/.*|\/\*[\s\S]*?\*\/|<!--.*?-->|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|for|from|function|if|implements|import|in|instanceof|interface|let|new|null|of|return|static|super|switch|this|throw|true|try|type|typeof|undefined|var|void|while|with|yield)\b|\b\d+(?:\.\d+)?\b)/g;
  const output: ReactNode[] = [];
  let cursor = 0;
  for (const match of content.matchAll(tokenPattern)) {
    const start = match.index ?? 0;
    if (start > cursor) output.push(content.slice(cursor, start));
    const token = match[0];
    const kind = /^(?:\/\/|\/\*|<!--)/.test(token) ? "comment" :
      /^(?:['"`])/.test(token) ? "string" : /^\d/.test(token) ? "number" : "keyword";
    output.push(<span className={`diff-token-${kind}`} key={`${start}-${kind}`}>{token}</span>);
    cursor = start + token.length;
  }
  if (cursor < content.length) output.push(content.slice(cursor));
  return output.length ? output : [content || " "];
}
function diffRows(patch: string): DiffRow[] {
  let oldNumber = 0;
  let newNumber = 0;
  const rows: DiffRow[] = [];
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git") || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) continue;
    if (line.startsWith("@@")) {
      const match = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (match) { oldNumber = Number(match[1]); newNumber = Number(match[2]); }
      rows.push({ kind: "hunk", oldNumber: "", newNumber: "", content: line });
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      rows.push({ kind: "add", oldNumber: "", newNumber: String(newNumber++), content: line.slice(1) });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      rows.push({ kind: "delete", oldNumber: String(oldNumber++), newNumber: "", content: line.slice(1) });
    } else {
      rows.push({ kind: "context", oldNumber: String(oldNumber++), newNumber: String(newNumber++), content: line.startsWith(" ") ? line.slice(1) : line });
    }
  }
  return rows;
}
function personaFor(room: SdkRoom | null, agent: SdkAgent | undefined): AgentPersona | undefined {
  return room?.personas?.find(persona => persona.id === agent?.personaId);
}
function agentName(room: SdkRoom | null, agent: SdkAgent | undefined): string {
  return personaFor(room, agent)?.name || agent?.name || agent?.id || "Agent";
}
function agentArt(room: SdkRoom | null, agent: SdkAgent): number {
  return personaFor(room, agent)?.artId ?? agent.persona ?? 0;
}
function isActive(agent: SdkAgent): agent is SdkAgent & { deskIndex: number } {
  return !agent.archived && agent.deskIndex !== null;
}
function officeRoom(room: SdkRoom | null): OfficeRoom {
  if (!room) return { currentSessionId: "", sessions: [] };
  return {
    currentSessionId: "",
    sessions: room.agents.map(agent => {
      const status: Status = agent.archived ? "offline" :
        agent.phase === "working" ? "tool" :
        agent.phase === "permission" ? "blocked" :
        agent.phase === "thinking" ? "thinking" :
        agent.phase === "idle" ? "idle" : "offline";
      return {
      sessionId: agent.sessionId,
      status, activity: agent.activity, tools: [],
      subagents: [], messages: agent.messages.length,
      ...(status === "tool" ? { recentTool: { kind: "Working" as const, at: Date.now() } } : {}),
      events: agent.messages.slice(-6).map((message, index) => ({
        kind: "message" as const,
        label: message.role === "user" ? "Message sent" : message.pending ? "Response streaming" : "Assistant replied",
        at: agent.updatedAt + index
      })),
      updatedAt: agent.updatedAt, seenAt: agent.createdAt
    }; })
  };
}

function deskActors(room: SdkRoom): (DeskActor | null)[] {
  const names = new Map(room.agents.map(agent => [agent.sessionId, agentName(room, agent)]));
  const bySession = new Map(roomActors(officeRoom(room)).map(actor => [actor.key, {
    ...actor, name: names.get(actor.key) ?? actor.name
  }]));
  const active = room.agents.filter(isActive);
  const slots: (DeskActor | null)[] = Array.from({ length: Math.max(0, ...active.map(agent => agent.deskIndex + 1)) }, () => null);
  for (const agent of active) {
    const actor = bySession.get(agent.sessionId);
    slots[agent.deskIndex] = actor ? {
      ...actor, idleSince: agent.phase === "idle" ? agent.idleSince ?? agent.updatedAt : undefined,
    } : null;
  }
  return slots;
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

function makeAgent(id: number): Agent {
  return {
    id, state: "idle", x: 100, z: 100, target: { x: 100, z: 100 },
    route: [], workLeft: 0, workTotal: 0, visitedContext: false,
  };
}

function makeScene() {
  const scene = new Simulation(initialProgress());
  // Keep the live office in a calm morning state on first load.
  scene.time = ((8 / 24 - 0.35 + 1) % 1) * DAY_LENGTH_SECONDS;
  scene.agents = Array.from({ length: MIN_LIVE_DESKS }, (_, id) => makeAgent(id));
  scene.requests = [];
  scene.progress.capacity = 0;
  scene.progress.context = false;
  scene.progress.workflow = 1;
  return scene;
}

function applyRoom(scene: Simulation, actors: (DeskActor | null)[], occupied: boolean[], now = Date.now()) {
  const shown = actors.slice(0, MAX_LIVE_DESKS);
  while (scene.agents.length < shown.length) scene.agents.push(makeAgent(scene.agents.length));
  scene.agents.length = Math.max(MIN_LIVE_DESKS, shown.length);
  scene.progress.capacity = shown.length;
  scene.requests = [];
  const presence = shown.map(actor => actor ? deskPresence(actor.status, actor.idleSince, now) : null);
  const loungeSpots = assignLoungeSpots(presence.slice(MIN_LIVE_DESKS).map(value => value === "break"));
  shown.forEach((actor, id) => {
    const agent = scene.agents[id];
    if (!actor) {
      occupied[id] = false;
      agent.x = agent.z = 100;
      agent.target = { x: 100, z: 100 };
      agent.route = [];
      agent.taskId = undefined;
      agent.state = "idle";
      agent.deskIdle = false;
      return;
    }
    const busy = presence[id] === "working";
    const destination = presence[id] !== "break" ? LIVE_DESKS[id] :
      id < MIN_LIVE_DESKS ? LIVE_COFFEE_SPOTS[id] : loungeSpots[id - MIN_LIVE_DESKS];
    if (!destination) throw new Error(`Missing idle destination for worker ${id}`);
    if (!occupied[id]) {
      agent.x = destination.x;
      agent.z = destination.z;
    }
    occupied[id] = true;
    agent.deskIdle = presence[id] === "waiting";
    if (agent.target.x !== destination.x || agent.target.z !== destination.z) {
      agent.route = routeAroundDividers(agent, destination);
    }
    agent.target = { ...destination };
    if (busy) {
      agent.taskId = id + 1;
      const status: Request["status"] = actor.status === "blocked" ? "failed" :
        actor.status === "thinking" ? "assigned" : "working";
      scene.requests.push({
        id: id + 1, stationId: id, title: actor.activity, kind: "chat",
        status, progress: 0, reward: 0,
        ...(status === "failed" ? { resolvedAt: scene.time } : {}),
      });
    } else {
      agent.taskId = undefined;
    }
  });
  for (let id = shown.length; id < scene.agents.length; id++) {
    occupied[id] = false;
    const agent = scene.agents[id];
    agent.x = agent.z = 100;
    agent.target = { x: 100, z: 100 };
    agent.route = [];
    agent.taskId = undefined;
    agent.state = "idle";
    agent.deskIdle = false;
  }
  occupied.length = scene.agents.length;
}

function updatePersonas(world: ReturnType<typeof createWorld> | undefined, room: SdkRoom): void {
  if (!world) return;
  for (const agent of room.agents) {
    if (isActive(agent)) world.setAgentPersona(agent.deskIndex, agentArt(room, agent));
  }
}

function moveAgents(scene: Simulation, delta: number) {
  for (let id = 0; id < scene.progress.capacity; id++) {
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

function LiveOffice() {
  const [sdkRoom, setSdkRoom] = useState<SdkRoom | null>(null);
  const [connection, setConnection] = useState("Connecting to local Copilot SDK…");
  const [panelOpen, setPanelOpen] = useState(false);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasLayoutOpen, setCanvasLayoutOpen] = useState(false);
  const [preferredChatWidth, setPreferredChatWidth] = useState(() => {
    try {
      // Keep chat compact beside the code diff by default. Preserve an explicit
      // user resize from earlier sessions.
      const saved = Number(window.localStorage.getItem("hm:code-chat-width-v2"));
      return Number.isFinite(saved) && saved >= 320 && saved <= 760 ? saved : 420;
    } catch { return 420; }
  });
  const canvasGroupRef = useRef<GroupImperativeHandle | null>(null);
  const [agentDiff, setAgentDiff] = useState<{ snapshot: AgentDiffSnapshot | null; loading: boolean; error: string | null; updatedAt: number | null }>({
    snapshot: null, loading: false, error: null, updatedAt: null,
  });
  const [selectedDiffPath, setSelectedDiffPath] = useState("");
  const [selectedDiffBranch, setSelectedDiffBranch] = useState("");
  const selectedDiffBranchRef = useRef("");
  const [leftMenuOpen, setLeftMenuOpen] = useState(false);
  const [tab, setTab] = useState<"store" | "agents" | "meetings" | "desks">("agents");
  const [meetingKind, setMeetingKind] = useState<Meeting["kind"]>("meeting");
  const [meetingParticipants, setMeetingParticipants] = useState<string[]>([]);
  const [meetingAgenda, setMeetingAgenda] = useState("");
  const [meetingSharedText, setMeetingSharedText] = useState("");
  const [meetingRepository, setMeetingRepository] = useState("");
  const [meetingMaxTurns, setMeetingMaxTurns] = useState(4);
  const [meetingId, setMeetingId] = useState("");
  const [meetingHandoffs, setMeetingHandoffs] = useState<Record<string, string>>({});
  const [meetingSummary, setMeetingSummary] = useState("");
  const [meetingOwners, setMeetingOwners] = useState<Record<string, string>>({});
  const [meetingBusy, setMeetingBusy] = useState(false);
  const [timeSettingsOpen, setTimeSettingsOpen] = useState(false);
  const [timeSliderValue, setTimeSliderValue] = useState<number[]>([480]);
  const [timeLocked, setTimeLocked] = useState(false);
  const [, forceClockRender] = useState(0);
  const [selected, setSelected] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const [sceneDeskPopover, setSceneDeskPopover] = useState<{ deskIndex: number; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState("");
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
  const [menuAgentId, setMenuAgentId] = useState<string | null>(null);
  const [drawerPortalContainer, setDrawerPortalContainer] = useState<HTMLElement | null>(null);
  const attachDrawerPortal = useCallback((node: HTMLDivElement | null) => {
    setDrawerPortalContainer(current => current === node ? current : node);
  }, []);
  const [deskChoice, setDeskChoice] = useState<DeskChoice | null>(null);
  const [deskDrag, setDeskDrag] = useState<DeskDrag | null>(null);
  const [deskLinkPaths, setDeskLinkPaths] = useState<{ id: string; path: string; startX: number; startY: number; endX: number; endY: number }[]>([]);
  const [deskBusy, setDeskBusy] = useState(false);
  const [agentCreationPending, setAgentCreationPending] = useState(false);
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
    name: "", artId: 0, workingStyle: "", instructions: "", specialties: "", title: "",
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
  const sceneRef = useRef<Simulation | null>(null);
  const worldRef = useRef<ReturnType<typeof createWorld> | null>(null);
  const preserveFocusUntil = useRef(0);
  const actorsRef = useRef<(DeskActor | null)[]>([]);
  const nextBreakRef = useRef(Infinity);
  const occupiedRef = useRef<boolean[]>(Array(MIN_LIVE_DESKS).fill(false));
  const hoverDeskRef = useRef<number | null>(null);
  const sceneFurnitureHoverRef = useRef<{ index: number; kind: "computer" | "chair" } | null>(null);
  const hoverLabelRef = useRef<HTMLDivElement>(null);
  const confirmCheckboxRef = useRef<HTMLInputElement>(null);
  const confirmTriggerRef = useRef<HTMLButtonElement>(null);
  const agentMenuTriggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const deskPanelRef = useRef<HTMLElement>(null);
  const deskScrollRef = useRef<HTMLDivElement>(null);
  const deskDragRef = useRef<DeskDrag | null>(null);
  const deskPointerRef = useRef<{ x: number; y: number } | null>(null);
  const deskAutoScrollFrame = useRef(0);
  const suppressDeskClick = useRef(false);
  useLayoutEffect(() => {
    if (tab !== "desks") { setDeskLinkPaths([]); return; }
    let disposed = false;
    let animationFrame = 0;
    let board: HTMLElement | null = null;
    const resizeObserver = new ResizeObserver(() => update());
    const mutationObserver = new MutationObserver(() => {
      if (!board) attach();
      else update();
    });
    const update = () => {
      if (disposed || !board) return;
      const currentBoard = board;
      const paths = (sdkRoom?.agents ?? []).filter(agent => !agent.archived && agent.deskIndex != null)
        .flatMap(agent => {
          const source = currentBoard.querySelector<HTMLElement>(`[data-agent-source="${CSS.escape(agent.id)}"]`);
          const target = currentBoard.querySelector<HTMLElement>(`[data-desk-target="${agent.deskIndex}"]`);
          if (!source || !target) return [];
          const a = source.getBoundingClientRect();
          const b = target.getBoundingClientRect();
          const bounds = currentBoard.getBoundingClientRect();
          const x1 = a.right - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
          const x2 = b.left - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
          return [{ id: agent.id, path: `M ${x1} ${y1} C ${x1 + 52} ${y1}, ${x2 - 52} ${y2}, ${x2} ${y2}`,
            startX: x1, startY: y1, endX: x2, endY: y2 }];
        });
      setDeskLinkPaths(current => JSON.stringify(current) === JSON.stringify(paths) ? current : paths);
    };
    const attach = () => {
      if (disposed) return;
      board = deskPanelRef.current?.querySelector<HTMLElement>(".desk-assignment-board") ?? null;
      if (!board) { animationFrame = requestAnimationFrame(attach); return; }
      resizeObserver.observe(board);
      if (deskScrollRef.current) resizeObserver.observe(deskScrollRef.current);
      board.querySelectorAll<HTMLElement>("[data-agent-source], [data-desk-target]").forEach(element => resizeObserver.observe(element));
      mutationObserver.observe(board, { childList: true, subtree: true });
      deskScrollRef.current?.addEventListener("scroll", update, true);
      update();
    };
    attach();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      deskScrollRef.current?.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [tab, sdkRoom]);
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
    // The drawer animates from its chat width to the canvas width. Measuring the
    // split during that transition can see the old narrow width and clamp chat
    // to 65% for the whole session. Size against the drawer's final viewport width.
    const targetWidth = Math.max(1, window.innerWidth - 24);
    const chatPercent = Math.max(18, Math.min(65, preferredChatWidth / targetWidth * 100));
    canvasGroupRef.current?.setLayout({ codeCanvas: 100 - chatPercent, conversation: chatPercent });
  }, [canvasLayoutOpen, preferredChatWidth]);
  const roomRef = useRef<SdkRoom | null>(null);
  const room = useMemo(() => officeRoom(sdkRoom), [sdkRoom]);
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
    roomRef.current = next;
    const actors = deskActors(next);
    actorsRef.current = actors;
    const scene = sceneRef.current;
    if (scene) {
      worldRef.current?.capturePositions();
      applyRoom(scene, actors, occupiedRef.current);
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
  const createAgent = async (deskIndex: number): Promise<boolean> => {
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
      const next = await post("create", { deskIndex });
      updateRoom(next);
      const created = next.agents.find(agent => !previousIds.has(agent.id));
      if (!created) throw new Error("Agent created, but the new agent was not found in the office response.");
      selectActor(created.sessionId);
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      return false;
    } finally { setAgentCreationPending(false); }
  };
  const openDeskChoice = (choice: NonNullable<typeof deskChoice>, trigger: HTMLElement) => {
    void trigger;
    setDeskDrag(null);
    deskDragRef.current = null;
    setActionError("");
    setMenuAgentId(null);
    setDeskChoice(choice);
    setSelected("");
    selectedRef.current = "";
    unfocusActor();
    closeCanvasImmediately();
    setSettingsOpen(false);
    setProfileEditingId(null);
    setTab("desks");
    setPanelOpen(true);
  };
  const closeDeskChoice = () => {
    setDeskChoice(null);
    setDeskDrag(null);
    deskDragRef.current = null;
    deskPointerRef.current = null;
    cancelAnimationFrame(deskAutoScrollFrame.current);
  };
  const chooseDesk = async (index: number, occupantId: string | null, sourceChoice: DeskChoice | null = deskChoice) => {
    if (!sourceChoice || deskBusy) return;
    const agent = sourceChoice.kind === "create" ? undefined :
      roomRef.current?.agents.find(item => item.id === sourceChoice.agentId);
    if (sourceChoice.kind !== "create" && !agent) {
      setActionError("Agent no longer exists. Reopen the seating plan.");
      return;
    }
    setDeskBusy(true);
    try {
      setActionError("");
      if (sourceChoice.kind === "create") {
        if (await createAgent(index)) closeDeskChoice();
      } else if (sourceChoice.kind === "restore") {
        if (await act("restore", { agentId: agent!.id, deskIndex: index })) closeDeskChoice();
      } else if (await act("move-desk", { agentId: agent!.id, deskIndex: index,
        expectedDeskIndex: sourceChoice.deskIndex, expectedOccupantId: occupantId })) {
        closeDeskChoice();
      }
    } finally {
      setDeskBusy(false);
    }
  };
  const startDeskDrag = (event: React.PointerEvent<HTMLButtonElement>, source: DeskChoice) => {
    if (event.button !== 0 || deskBusy) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const board = deskPanelRef.current?.querySelector<HTMLElement>(".desk-assignment-board")?.getBoundingClientRect();
    const drag = { source, startX: rect.right - (board?.left ?? 0), startY: rect.top + rect.height / 2 - (board?.top ?? 0),
      x: event.clientX - (board?.left ?? 0), y: event.clientY - (board?.top ?? 0), targetIndex: null } satisfies DeskDrag;
    deskDragRef.current = drag;
    deskPointerRef.current = { x: event.clientX, y: event.clientY };
    setDeskChoice(source);
    setDeskDrag(drag);
    event.currentTarget.setPointerCapture(event.pointerId);
    cancelAnimationFrame(deskAutoScrollFrame.current);
    const autoScroll = () => {
      const point = deskPointerRef.current;
      const scroller = deskScrollRef.current;
      if (!deskDragRef.current || !point || !scroller) return;
      const bounds = scroller.getBoundingClientRect();
      const edge = 64;
      const velocity = point.y > bounds.bottom - edge ? Math.ceil((point.y - (bounds.bottom - edge)) / 4) :
        point.y < bounds.top + edge ? -Math.ceil(((bounds.top + edge) - point.y) / 4) : 0;
      if (velocity) {
        scroller.scrollTop += Math.max(-18, Math.min(18, velocity));
        updateDeskDragPosition(point.x, point.y);
      }
      deskAutoScrollFrame.current = requestAnimationFrame(autoScroll);
    };
    deskAutoScrollFrame.current = requestAnimationFrame(autoScroll);
    event.preventDefault();
  };
  const updateDeskDragPosition = (clientX: number, clientY: number) => {
    const current = deskDragRef.current;
    if (!current) return;
    deskPointerRef.current = { x: clientX, y: clientY };
    const hovered = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-desk-target]");
    const candidate = hovered && !hovered.hasAttribute("disabled") ? Number(hovered.dataset.deskTarget) : NaN;
    const board = deskPanelRef.current?.querySelector<HTMLElement>(".desk-assignment-board")?.getBoundingClientRect();
    const next = { ...current, x: clientX - (board?.left ?? 0), y: clientY - (board?.top ?? 0),
      targetIndex: Number.isInteger(candidate) ? candidate : null };
    deskDragRef.current = next;
    setDeskDrag(next);
  };
  const moveDeskDrag = (event: React.PointerEvent<HTMLElement>) => {
    updateDeskDragPosition(event.clientX, event.clientY);
  };
  const endDeskDrag = (_event: React.PointerEvent<HTMLElement>) => {
    const current = deskDragRef.current;
    if (!current) return;
    deskDragRef.current = null;
    deskPointerRef.current = null;
    cancelAnimationFrame(deskAutoScrollFrame.current);
    setDeskDrag(null);
    if (current.targetIndex !== null) {
      suppressDeskClick.current = true;
      window.setTimeout(() => { suppressDeskClick.current = false; }, 0);
      const occupant = roomRef.current?.agents.find(item => !item.archived && item.deskIndex === current.targetIndex);
      void chooseDesk(current.targetIndex, occupant?.id ?? null, current.source);
    }
  };
  const meetingAction = async (path: string, body: Record<string, unknown>): Promise<SdkRoom | null> => {
    setMeetingBusy(true);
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
      const nextWidth = Math.round(Math.max(320, Math.min(760, width)));
      setPreferredChatWidth(nextWidth);
      try { window.localStorage.setItem("hm:code-chat-width-v2", String(nextWidth)); } catch { /* Storage is optional. */ }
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
    if (tab === "store") setTab("agents");
    returnFocus.current = true;
    setPanelOpen(false);
    closeCanvasImmediately();
    setMenuAgentId(null);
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
    const index = actorsRef.current.findIndex((actor) => actor?.key === key);
    const agent = roomRef.current?.agents.find(item => item.sessionId === key);
    if (!agent || (!agent.archived && (index < 0 || index >= MAX_LIVE_DESKS))) {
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
    setMenuAgentId(null);
    chatOptionsOpen.current = false;
  };

  useEffect(() => {
    if (deskChoice) return;
    const focusTimer = window.setTimeout(() => {
      if (panelOpen) {
        if (selected || !document.activeElement?.closest("#system-panel")) activityClose.current?.focus();
      } else if (returnFocus.current) {
        returnFocus.current = false;
        activityToggle.current?.focus();
      }
    }, 50);
    return () => window.clearTimeout(focusTimer);
  }, [panelOpen, selected, deskChoice]);

  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (deskChoice) {
          if (!deskBusy) closeDeskChoice();
        } else if (confirmAgentId) {
          if (!confirmSubmitting) closeConfirmation();
        } else if (assignmentAgentId && !assignmentSubmitting) {
          setAssignmentAgentId(null);
        } else if (chatOptionsOpen.current) {
          chatOptionsOpen.current = false;
          chatOptionsButton.current?.focus();
        }
        else if (menuAgentId) setMenuAgentId(null);
        else if (selectedRef.current && (settingsOpen || profileEditingId)) backToConversation();
        else if (selectedRef.current) backToActivity();
        else if (tab === "store") backToOverview();
        else closeActivity();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panelOpen, tab, selected, settingsOpen, profileEditingId, menuAgentId, confirmAgentId, confirmSubmitting, assignmentAgentId, assignmentSubmitting, deskChoice, deskBusy]);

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

  useEffect(() => {
    if (deskChoice) deskPanelRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [deskChoice]);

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

  useLayoutEffect(() => {
    const scroll = chatScroll.current;
    if (scroll?.querySelector(".conversation-view") && selected && followTail.current) scroll.scrollTop = scroll.scrollHeight;
  }, [sdkRoom?.revision, selected]);

  useEffect(() => {
    if (!host.current) return;
    const scene = makeScene();
    sceneRef.current = scene;
    occupiedRef.current = Array(MIN_LIVE_DESKS).fill(false);
    let world: ReturnType<typeof createWorld> | undefined;
    try {
      world = createWorld(host.current, scene, "live", {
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
        onDeskHover(index, kind) {
          const previous = sceneFurnitureHoverRef.current;
          if ((index === null && previous === null) || (previous?.index === index && previous.kind === kind)) return;
          sceneFurnitureHoverRef.current = index === null ? null : { index, kind };
          hoverDeskRef.current = null;
          if (index === null) {
            if (!selectedRef.current) setHover(null);
            return;
          }
          const position = world?.projectDesk(index);
          if (!position) return;
          const occupant = roomRef.current?.agents.find(agent => isActive(agent) && agent.deskIndex === index);
          const occupantName = occupant ? agentName(roomRef.current, occupant).split(/\s+/)[0] : "Desk";
          setHover({ name: kind === "computer" && occupant ? `${occupantName}'s computer` : `Desk ${index + 1}`, ...position });
        },
        onDeskSelect(index, kind, clientX, clientY) {
          if (kind === "computer") {
            const occupant = roomRef.current?.agents.find(agent => isActive(agent) && agent.deskIndex === index);
            if (!occupant) return;
            selectActor(occupant.sessionId);
            setCanvasOpen(true);
            setCanvasLayoutOpen(true);
            return;
          }
          setSceneDeskPopover({ deskIndex: index, x: clientX, y: clientY });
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
          return actor ? noticeActivityForActor(actor) : null;
        },
      });
      worldRef.current = world;
    } catch (error) {
      host.current.classList.add("static-fallback");
      setConnection(`3D office unavailable; live status remains visible. ${error instanceof Error ? error.message : String(error)}`);
    }
    let feed: EventSource | null = null;
    let disposed = false;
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
        const actors = deskActors(roomRef.current);
        world?.capturePositions();
        applyRoom(scene, actors, occupiedRef.current);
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
          const label = sampleDaylight(scene.time).label;
          timeValueRef.current.textContent = label;
          if (timePopoverValueRef.current) timePopoverValueRef.current.textContent = label;
          if (timeSettingsOpenRef.current && !timeSliderActive.current) {
            setTimeSliderValue([Math.round(sampleDaylight(scene.time).time * 48) * 30 % 1440]);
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
          agentFocusButtonsRef.current.forEach((button, deskIndex) => {
            const position = world.projectAgent(deskIndex);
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
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      disposed = true;
      feed?.close();
      world?.dispose();
      worldRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  const names = useMemo(() => new Map(sdkRoom?.agents.map(agent => [agent.sessionId, agentName(sdkRoom, agent)]) ?? []), [sdkRoom]);
  const actors = useMemo(() => roomActors(room).map(actor => ({ ...actor, name: names.get(actor.key) ?? actor.name })), [room, names]);
  const activeAgents = useMemo(() => sdkRoom?.agents.filter(isActive) ?? [], [sdkRoom?.agents]);
  const formerPersonas = useMemo(() => (sdkRoom?.personas ?? []).filter(persona =>
    !sdkRoom?.agents.some(agent => agent.personaId === persona.id)), [sdkRoom?.personas, sdkRoom?.agents]);
  const career = useMemo(() => progression(sdkRoom?.progression ?? [], (sdkRoom?.personas ?? []).map(item => item.id),
    sdkRoom?.assignments ?? [], sdkRoom?.meetings ?? []),
  [sdkRoom?.progression, sdkRoom?.personas, sdkRoom?.assignments, sdkRoom?.meetings]);
  const rewardEvents = useMemo(() => (sdkRoom?.progression ?? [])
    .filter((event): event is Extract<ProgressEvent, { kind: "reward" }> => event.kind === "reward"),
  [sdkRoom?.progression]);
  const deskCount = MAX_LIVE_DESKS;
  const firstEmptyDesk = useMemo(() => Array.from({ length: MAX_AGENTS }, (_, index) => index)
    .find(index => !activeAgents.some(agent => agent.deskIndex === index)), [activeAgents]);
  const officeFull = activeAgents.length >= MAX_AGENTS;
  const blocked = actors.filter((actor) => actor.status === "blocked").length;
  const connected = sdkRoom?.connected === true && connection === connectedStatus;
  const signKind = connected ? "online" : sdkRoom?.error ? "error" :
    connection.startsWith("Connecting") ? "connecting" : "offline";
  const signLabel = connected ? "SDK online" : sdkRoom?.error ? "SDK needs attention" :
    signKind === "connecting" ? "Connecting…" : "SDK offline";
  const selectedAgent = sdkRoom?.agents.find(agent => agent.sessionId === selected);
  const selectedPersona = personaFor(sdkRoom, selectedAgent);
  useEffect(() => {
    let rememberedBranch = "";
    if (selectedAgent?.id) {
      try { rememberedBranch = window.localStorage.getItem(`hm:agent-diff-branch:${selectedAgent.id}`) ?? ""; }
      catch { /* Keep the branch preference session-only when storage is unavailable. */ }
    }
    selectedDiffBranchRef.current = rememberedBranch;
    setSelectedDiffBranch(rememberedBranch);
    setSelectedDiffPath("");
  }, [selectedAgent?.id]);
  useEffect(() => {
    const canReviewCode = selectedAgent?.repository?.scope === "edit" && !!selectedAgent.repository.worktree;
    if (!panelOpen || !selectedAgent || !canReviewCode) {
      setAgentDiff({ snapshot: null, loading: false, error: null, updatedAt: null });
      setSelectedDiffPath("");
      return;
    }
    let live = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const query = new URLSearchParams({ agentId: selectedAgent.id });
        if (selectedDiffBranchRef.current) query.set("branch", selectedDiffBranchRef.current);
        const response = await apiFetch(`/api/agent-diff?${query}`, { cache: "no-store" });
        const result = await response.json() as AgentDiffSnapshot & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load code changes.");
        if (live) {
          setAgentDiff({ snapshot: result, loading: false, error: null, updatedAt: Date.now() });
          setSelectedDiffPath(current => result.files?.some(file => file.path === current) ? current : result.files?.[0]?.path ?? "");
          const requestedBranch = selectedDiffBranchRef.current;
          if (requestedBranch && !result.branches?.some(item => item.branch === requestedBranch)) {
            selectedDiffBranchRef.current = "";
            setSelectedDiffBranch("");
            try { window.localStorage.removeItem(`hm:agent-diff-branch:${selectedAgent.id}`); } catch { /* Storage is optional. */ }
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
            try { window.localStorage.removeItem(`hm:agent-diff-branch:${selectedAgent.id}`); } catch { /* Storage is optional. */ }
            window.setTimeout(() => { if (live) void refresh(); }, 0);
          }
        }
      } finally { inFlight = false; }
    };
    setAgentDiff(current => ({ ...current, loading: true, error: null }));
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => { live = false; window.clearInterval(timer); };
  }, [panelOpen, selectedAgent?.id, selectedAgent?.repository?.scope, selectedAgent?.repository?.worktree?.path]);
  const diffSnapshot = agentDiff.snapshot;
  const diffFiles = diffSnapshot?.available ? diffSnapshot.files ?? [] : [];
  const codeCanvasAvailable = selectedAgent?.repository?.scope === "edit" && !!selectedAgent.repository.worktree;
  const activeDiffFile = diffFiles.find(file => file.path === selectedDiffPath) ?? diffFiles[0];
  const branchOptions = diffSnapshot?.branches?.map(branch => ({ value: branch.branch,
    label: <span className="canvas-branch-option-label" title={branch.branch}>{branch.branch}</span> })) ?? [];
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
  const currentAssignment = sdkRoom?.assignments?.find(assignment => assignment.id === selectedAgent?.assignmentId);
  const displayedMessages = useMemo(() => selectedAgent?.messages.length ? selectedAgent.messages :
    selectedAgent && !selectedAgent.archived ?
      [{ id: `greeting-${selectedAgent.id}`, role: "assistant" as const,
        content: greetingForPersona(agentArt(sdkRoom, selectedAgent)) }] : [],
  [selectedAgent?.messages, selectedAgent?.id, selectedAgent?.archived, sdkRoom]);
  useEffect(() => {
    setProfileEditingId(null);
    if (selectedPersona) setProfileDraft({
      name: selectedPersona.name, artId: selectedPersona.artId,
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
  const meetingName = (id: string) => sdkRoom?.personas?.find(persona => persona.id === id)?.name ??
    agentName(sdkRoom, sdkRoom?.agents.find(agent => agent.id === id));
  const meetingReady = (agent: SdkAgent) => isActive(agent) && canStartAssignment(agent);
  const selectedMeetingAgents = meetingParticipants.map(id => sdkRoom?.agents.find(agent => agent.id === id));
  const canCreateMeeting = connected && !meetingBusy &&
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
  const createMeeting = async () => {
    if (!canCreateMeeting) return;
    const existing = new Set((sdkRoom?.meetings ?? []).map(item => item.id));
    const next = await meetingAction("meeting-create", {
      kind: meetingKind, participantIds: meetingParticipants, agenda: meetingAgenda.trim(),
      sharedText: meetingSharedText.trim(), ...(meetingRepository.trim() ? { repository: meetingRepository.trim() } : {}),
      maxTurns: meetingMaxTurns,
    });
    if (next) {
      const created = next.meetings?.find(item => !existing.has(item.id));
      if (created) setMeetingId(created.id);
      setMeetingParticipants([]);
      setMeetingAgenda("");
      setMeetingSharedText("");
      setMeetingRepository("");
      setMeetingSummary("");
      setMeetingOwners({});
    }
  };
  const selectMeeting = (meeting: Meeting) => {
    setMeetingId(meeting.id);
    setMeetingSummary(meeting.summary);
    setMeetingOwners(Object.fromEntries(meeting.owners.map(owner => [owner.agentId, owner.task])));
  };
  const finishMeeting = async () => {
    if (!currentMeeting || !meetingSummary.trim()) return;
    await meetingAction("meeting-finish", {
      meetingId: currentMeeting.id, summary: meetingSummary.trim(),
      owners: currentMeeting.participantIds.flatMap(agentId => {
        const task = meetingOwners[agentId]?.trim();
        return task ? [{ agentId, task }] : [];
      }),
    });
  };
  const advanceMeeting = async () => {
    if (!currentMeeting || !canAdvanceMeeting) return;
    const id = currentMeeting.id;
    const key = handoffKey;
    const next = await meetingAction("meeting-advance", {
      meetingId: id, ...(handoffText ? { handoffText } : {}),
    });
    if (next) setMeetingHandoffs(handoffs => ({ ...handoffs, [key]: "" }));
  };
  const startProfileEdit = (persona: AgentPersona) => {
    if (selectedAgent?.personaId === persona.id && !settingsOpen) {
      restoreChatScroll.current = chatScroll.current?.scrollTop ?? 0;
      followTail.current = false;
    }
    setProfileDraft({
      name: persona.name, artId: persona.artId, workingStyle: persona.profile.workingStyle,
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
        personaId: persona.id, name: profileDraft.name.trim(), artId: Number(profileDraft.artId),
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
        <label>Portrait number <Input required type="number" min="0" max={MAX_AGENTS - 1} step="1" value={profileDraft.artId}
          onChange={event => setProfileDraft({ ...profileDraft, artId: Number(event.target.value) })} /></label>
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
    setMenuAgentId(null);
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
      worldRef.current?.focusAgent(!agent?.archived && index >= 0 && index < MAX_LIVE_DESKS ? index : null);
      focusedKey.current = key;
    }
  }, [sdkRoom?.revision, selected]);
  const daylight = sampleDaylight(sceneRef.current?.time ?? 0);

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
              <div className="activity-row overview-store-entry">
                <div className="activity-row-heading"><strong>Store</strong>
                  <Badge variant="secondary" className="activity-tag">{career.balance} credits</Badge></div>
                <p>Decorative office upgrades · {career.purchases.size} installed</p>
                <AppButton ref={storeEntry} type="button" onClick={() => { setTab("store"); setPanelOpen(true); setLeftMenuOpen(false); }}>Open Store →</AppButton>
              </div>
              <div className="overview-group-label">Configuration</div>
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
                <SelectField label="Default for new agents" disabled={!sdkRoom || !connected}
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
        .meeting-panel button { cursor: pointer; }
        .meeting-panel button:disabled { opacity: .55; cursor: not-allowed; }
        .meeting-panel .meeting-list { display: grid; gap: 5px; }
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
            if (open) setTimeSliderValue([Math.round(sampleDaylight(sceneRef.current?.time ?? 0).time * 48) * 30 % 1440]);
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
                    const simulationTime = ((selectedTime - 0.35 + 1) % 1) * DAY_LENGTH_SECONDS;
                    if (sceneRef.current) sceneRef.current.time = simulationTime;
                    const selectedDaylight = sampleDaylight(simulationTime);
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
          <Button type="button" size="sm" className="add-agent-button" disabled={!connected || firstEmptyDesk === undefined}
            aria-label={officeFull ? `Office full (${MAX_AGENTS} desks)` : "Add agent"}
            title={officeFull ? `All ${MAX_AGENTS} office desks are occupied` : "Create an agent and open its setup"}
            onClick={() => { if (firstEmptyDesk !== undefined) void createAgent(firstEmptyDesk); }}>
            {officeFull ? <>Office full <span className="desk-capacity">({MAX_AGENTS} desks)</span></> : "+ Add agent"}
          </Button>
          <Button size="sm" ref={activityToggle} type="button" className="system-toggle" aria-expanded={panelOpen} aria-controls="system-panel"
            aria-label={`Manage agents${blocked ? `: ${blocked} agent${blocked === 1 ? "" : "s"} need permission review` : ""}${!connected ? `; ${signLabel}` : ""}`}
            onClick={() => setPanelOpen(true)}>Manage agents
            {(blocked > 0 || !connected) && <span className={`activity-attention ${!connected ? "connection-attention" : ""}`}
              aria-hidden="true">{blocked || "!"}</span>}
            <span className="toggle-chevron" aria-hidden="true" /></Button>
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
            <Popover open={!!sceneDeskPopover} onOpenChange={open => { if (!open) setSceneDeskPopover(null); }}>
              {sceneDeskPopover && <PopoverTrigger tabIndex={-1}
                aria-label={`Desk ${sceneDeskPopover.deskIndex + 1} assignment options`}
                className="scene-desk-popover-anchor"
                style={{ left: sceneDeskPopover.x, top: sceneDeskPopover.y }} />}
              <PopoverContent className="scene-desk-popover" side="bottom" align="start" sideOffset={8}
                aria-label={`Assign an agent to desk ${sceneDeskPopover ? sceneDeskPopover.deskIndex + 1 : ""}`}>
                <PopoverTitle>Desk {sceneDeskPopover ? sceneDeskPopover.deskIndex + 1 : ""}</PopoverTitle>
                <p className="scene-desk-popover-copy">Choose an agent for this desk. Occupied desks swap assignments.</p>
                <div className="scene-desk-assignee-list">
                  {activeAgents.map(agent => {
                    const currentDesk = agent.deskIndex === sceneDeskPopover?.deskIndex;
                    const occupant = activeAgents.find(candidate => candidate.deskIndex === sceneDeskPopover?.deskIndex);
                    return <AppButton key={agent.id} type="button" variant={currentDesk ? "secondary" : "outline"}
                      className="scene-desk-assignee" disabled={deskBusy || currentDesk}
                      onClick={async () => {
                        if (!sceneDeskPopover || currentDesk) return;
                        setDeskBusy(true);
                        const moved = await act("move-desk", { agentId: agent.id, deskIndex: sceneDeskPopover.deskIndex,
                          expectedDeskIndex: agent.deskIndex, expectedOccupantId: occupant?.id ?? null });
                        setDeskBusy(false);
                        if (moved) setSceneDeskPopover(null);
                      }}>
                      <span>{agentName(sdkRoom, agent)}</span>
                      <span className="scene-desk-assignee-status">{currentDesk ? "Here" : `Desk ${agent.deskIndex + 1}`}</span>
                    </AppButton>;
                  })}
                </div>
              </PopoverContent>
            </Popover>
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
          contentClassName={`sidebar activity-panel sidebar-open ${selectedAgent ? "chat-open" : tab === "desks" ? "desk-tab-open" : ""} relative inset-auto h-full w-full max-h-full transform-none border-0 rounded-[inherit] bg-transparent p-0 shadow-none`}
        style={{ "--drawer-inset": "12px",
            "--drawer-content-width": selectedAgent
              ? canvasLayoutOpen
              ? "var(--hm-canvas-panel-width)"
              : "var(--hm-chat-panel-width)"
              : tab === "desks" ? "min(860px, calc(100vw - 24px))" : "var(--hm-management-panel-width)",
            "--drawer-height": "calc(100dvh - 24px)",
            "--hm-canvas-panel-width": "calc(100vw - 24px)",
            "--hm-chat-column-width": `min(${preferredChatWidth}px, calc(100vw - 24px))` } as React.CSSProperties}
          role="complementary"
          aria-label={selectedAgent ? `${selectedActor?.name ?? "Agent"} ${setupOpen ? "profile setup" : settingsOpen ? "settings" : "conversation"}` : tab === "store" ? "Store" : tab === "meetings" ? "Meetings" : tab === "desks" ? "Desks" : "Agents"}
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
              <CodeXmlIcon className="canvas-heading-code-icon" aria-hidden="true" />
              <span>Code</span>
              <div className="agent-canvas-heading-actions">
                {diffSnapshot?.pullRequestUrl && <Button size="sm" className="canvas-pull-request-link"
                  render={<a href={diffSnapshot.pullRequestUrl} target="_blank" rel="noreferrer" />}>Pull request <ArrowUpRightIcon aria-hidden="true" /></Button>}
                <div className="canvas-branch-picker">
                  <Select value={selectedDiffBranch || diffSnapshot?.branch || "__no_agent_branches__"}
                    onValueChange={branch => {
                      if (!branch || branch === "__no_agent_branches__") return;
                      const nextBranch = branch;
                      selectedDiffBranchRef.current = nextBranch;
                      setSelectedDiffBranch(nextBranch);
                      setSelectedDiffPath("");
                      if (nextBranch) {
                        try { window.localStorage.setItem(`hm:agent-diff-branch:${selectedAgent!.id}`, nextBranch); } catch { /* Storage is optional. */ }
                      }
                    }}>
                    <SelectTrigger aria-label="Branch" size="sm" className="canvas-branch-select">
                      <SelectValue placeholder={agentDiff.loading ? "Loading branches…" : "No agent branches yet"} />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {branchOptions.length ? branchOptions.map(branch => <SelectItem key={branch.value} value={branch.value}>{branch.label}</SelectItem>) :
                        <SelectItem value="__no_agent_branches__" disabled>No agent branches yet</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="canvas-change-view" aria-label="Code changes">
              {agentDiff.error && <Alert variant="destructive" className="canvas-diff-notice canvas-diff-error">
                <AlertDescription>{agentDiff.error}</AlertDescription>
              </Alert>}
              {!diffSnapshot && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true">{agentDiff.loading ? <LoaderCircleIcon className="animate-spin" /> : <GitBranchIcon />}</EmptyMedia>
                  <EmptyTitle>{agentDiff.loading ? "Connecting to the worktree" : "Waiting for the worktree"}</EmptyTitle>
                  <EmptyDescription>Code changes will appear here as the agent works on its branch.</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {diffSnapshot && !diffSnapshot.available && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true"><CodeXmlIcon /></EmptyMedia>
                  <EmptyTitle>{diffSnapshot.branches?.length === 0 ? "No agent branches yet" : "Review changes as they happen"}</EmptyTitle>
                  <EmptyDescription>{diffSnapshot.reason}</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {diffSnapshot?.available && diffFiles.length === 0 && <Empty className="canvas-diff-empty" role="status">
                <EmptyHeader><EmptyMedia variant="icon" aria-hidden="true"><CheckIcon /></EmptyMedia>
                  <EmptyTitle>No code changes yet</EmptyTitle>
                  <EmptyDescription>This branch is clean. New and edited files will show up here automatically.</EmptyDescription>
                </EmptyHeader>
              </Empty>}
              {diffSnapshot?.available && activeDiffFile && <div className="canvas-diff-workspace">
                <nav className="canvas-diff-files" aria-label="Files">
                  {diffFiles.map(file => <button type="button" key={file.path}
                    className={`canvas-diff-file ${activeDiffFile.path === file.path ? "is-selected" : ""}`}
                    aria-pressed={activeDiffFile.path === file.path} onClick={() => setSelectedDiffPath(file.path)}>
                    <span className="diff-file-name" title={file.path}><strong>{file.path}</strong></span>
                    <span className="diff-file-counts"><i>+{file.additions}</i><i>−{file.deletions}</i></span>
                  </button>)}
                </nav>
                <article className="canvas-diff-detail" aria-label={`Diff for ${activeDiffFile.path}`}>
                  {activeDiffFile.binary ? <>
                    <div className="canvas-diff-file-header"><strong>{activeDiffFile.path}</strong></div>
                    <div className="canvas-diff-binary">Binary file changed</div>
                  </> :
                    <CodeBlock className="canvas-diff-code" size="sm">
                      <CodeBlockHeader className="canvas-diff-code-header">
                        <CodeBlockTitle className="canvas-diff-code-title">
                          <CodeXmlIcon aria-hidden="true" />
                          <span className="canvas-diff-path" title={activeDiffFile.path}>{activeDiffFile.path}</span>
                          <Badge variant={activeDiffFile.status === "deleted" ? "destructive" : "secondary"}>
                            {activeDiffFile.status}
                          </Badge>
                        </CodeBlockTitle>
                        <CodeBlockActions className="canvas-diff-code-actions">
                          <div className="diff-file-counts"><i>+{activeDiffFile.additions}</i><i>−{activeDiffFile.deletions}</i></div>
                          <CodeBlockCopyButton value={activeDiffFile.patch} title="Copy diff" />
                        </CodeBlockActions>
                      </CodeBlockHeader>
                      <div className="canvas-diff-content" tabIndex={0} aria-label={`Code diff for ${activeDiffFile.path}`}>
                        <div className="canvas-diff-lines">
                          {diffRows(activeDiffFile.patch).map((row, index) => row.kind === "hunk" ?
                            <div className="diff-line diff-line-hunk" key={`${activeDiffFile.path}-${index}`}>
                              <code>{row.content}</code>
                            </div> :
                            <div className={`diff-line diff-line-${row.kind}`} key={`${activeDiffFile.path}-${index}`}>
                              <span className="diff-line-number">{row.oldNumber}</span>
                              <span className="diff-line-number">{row.newNumber}</span>
                              <span className="diff-line-marker" aria-hidden="true">{row.kind === "add" ? "+" : row.kind === "delete" ? "−" : ""}</span>
                              <code>{highlightCode(row.content)}</code>
                            </div>)}
                        </div>
                      </div>
                    </CodeBlock>}
                </article>
              </div>}
              {diffSnapshot?.truncated && <div className="canvas-diff-truncated" role="status">Showing a bounded preview of this change set.</div>}
            </div>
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
                  setupOpen || settingsOpen ? "Back to conversation" : "Back to agents"}><ArrowLeftIcon aria-hidden="true" /></IconButton> : tab === "store" &&
                <IconButton ref={storeBack} type="button" className="chat-back" onClick={backToOverview}
                  aria-label="Back to Overview"><ArrowLeftIcon aria-hidden="true" /></IconButton>}
              <h2>{selectedAgent ? settingsOpen ? "Agent settings" : setupOpen && selectedPersona?.setupCompleted !== false ?
                "Edit agent" : selectedActor?.name : tab === "store" ? "Store" : tab === "meetings" ? "Meetings" : tab === "desks" ? "Desks" : "Agents"}</h2>
              {selectedAgent && <Badge variant="secondary" className={`activity-tag chat-status status-${selectedActor?.status}`}>
                {selectedAgent.archived ? "Archived" : selectedAgent.phase}</Badge>}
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
          {!selectedAgent && tab !== "store" && <Tabs className="activity-tabs-shell" value={tab}
            onValueChange={value => { if (value === "agents" || value === "meetings" || value === "desks") setTab(value); }}>
            <TabsList aria-label="Manage views" className="activity-tabs-list">
              <TabsTab value="agents" className="activity-tab">Agents</TabsTab>
              <TabsTab value="meetings" className="activity-tab">Meetings</TabsTab>
              <TabsTab value="desks" className="activity-tab">Desks</TabsTab>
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
            {agentCreationPending && !selectedAgent && <section className="activity-view agent-creation-pending" aria-live="polite" role="status">
              <div className="agent-creation-pending-heading"><span className="creation-spinner"><LoaderCircleIcon aria-hidden="true" /></span>
                <div><strong>Preparing your new agent</strong><p>Opening the setup panel while its conversation session starts.</p></div></div>
              <div className="creation-skeleton creation-skeleton-title" />
              <div className="creation-skeleton" />
              <div className="creation-skeleton creation-skeleton-short" />
              <div className="creation-skeleton creation-skeleton-large" />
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
                    {meetingBusy ? "Saving…" : "Create handoff"}</AppButton>
                </form>
                {meetings.length > 0 && <div className="panel-section meeting-records">
                  <h3>Handoffs</h3>
                  <div className="meeting-list" aria-label="Recorded handoffs">
                    {meetings.map(meeting => <AppButton type="button" key={meeting.id}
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
                        onClick={() => void meetingAction("meeting-cancel", { meetingId: currentMeeting.id })}>Cancel handoff</AppButton>
                    </div>
                  </>}
                  {(currentMeeting.status === "open" || currentMeeting.status === "interrupted") && <>
                      <label>Outcome summary
                        <Textarea rows={3} maxLength={4000} value={meetingSummary}
                          onChange={event => setMeetingSummary(event.target.value)}
                          placeholder="Record the decision, findings, or next steps." />
                      </label>
                      <fieldset className="meeting-owners"><legend>Optional owner tasks (recorded, not automatically assigned)</legend>
                        {currentMeeting.participantIds.map(agentId => <label key={agentId}>{meetingName(agentId)}
                          <Input type="text" maxLength={500} value={meetingOwners[agentId] ?? ""}
                            onChange={event => setMeetingOwners(owners => ({ ...owners, [agentId]: event.target.value }))}
                            placeholder="Follow-up task, if any" />
                        </label>)}
                      </fieldset>
                      <AppButton type="button" disabled={meetingBusy || !meetingSummary.trim()}
                        onClick={() => void finishMeeting()}>Finish with summary</AppButton>
                  </>}
                  {currentMeeting.status === "interrupted" && <div className="meeting-actions">
                    <AppButton type="button" disabled={meetingBusy}
                      onClick={() => void meetingAction("meeting-cancel", { meetingId: currentMeeting.id })}>Cancel handoff</AppButton>
                    <small>Review the partial result above, then finish with a summary or cancel.</small>
                  </div>}
                  {(currentMeeting.status === "completed" || currentMeeting.status === "cancelled") && <>
                    {currentMeeting.summary && <div><strong>Summary</strong>
                      <div className="message-markdown"><SafeMarkdown content={currentMeeting.summary} /></div></div>}
                    {!!currentMeeting.owners.length && <div><strong>Recorded owner tasks</strong>
                      {currentMeeting.owners.map(owner => <p key={owner.agentId}>
                        {meetingName(owner.agentId)}: {owner.task}
                        {owner.assignmentId && <> · assignment {owner.assignmentId.slice(0, 8)}</>}</p>)}</div>}
                    {!currentMeeting.summary && <p>Handoff ended without a final summary. Completed turns above remain available.</p>}
                  </>}
                </div>}
              </section>
            )}
            {!selectedAgent && !agentCreationPending && tab === "agents" && (
              <section className="activity-view conversations-list" aria-label="Agents and conversations">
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
                  a.id.localeCompare(b.id)).map(agent => {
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
                      <DropdownMenu open={menuAgentId === agent.id} onOpenChange={open => setMenuAgentId(open ? agent.id : null)}>
                        <DropdownMenuTrigger render={<IconButton type="button" className="agent-menu-toggle"
                          ref={button => { if (button) agentMenuTriggerRefs.current.set(agent.id, button); else agentMenuTriggerRefs.current.delete(agent.id); }}
                          aria-label={`Actions for ${name}`} onClick={event => event.currentTarget.scrollIntoView({ block: "center" })}><MoreVerticalIcon aria-hidden="true" /></IconButton>} />
                        <DropdownMenuContent align="end" className="agent-action-menu w-[min(285px,calc(100vw-68px))]">
                          <DropdownMenuItem disabled={!canStartAssignment(agent)}
                            onClick={() => { setAssignmentAgentId(agent.id); setAssignmentOutcome("");
                              setAssignmentModelProfileId(sdkRoom?.assignments?.find(item => item.id === agent.assignmentId)?.modelProfileId ?? "copilot");
                            }}>New assignment…</DropdownMenuItem>
                          {agent.archived ?
                            <DropdownMenuItem disabled={officeFull}
                              onClick={() => openDeskChoice({ kind: "restore", agentId: agent.id }, agentMenuTriggerRefs.current.get(agent.id)!)}>Restore to office…</DropdownMenuItem> :
                            <>
                              <DropdownMenuItem onClick={() => openDeskChoice({ kind: "move", agentId: agent.id,
                                deskIndex: agent.deskIndex! }, agentMenuTriggerRefs.current.get(agent.id)!)}>Move desk…</DropdownMenuItem>
                              <DropdownMenuItem disabled={lifecycleBusy(agent)} onClick={() => void archiveAgent(agent)}>Archive · keep conversation</DropdownMenuItem>
                            </>}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" disabled={lifecycleBusy(agent)}
                            onClick={() => { confirmTriggerRef.current = agentMenuTriggerRefs.current.get(agent.id) ?? null;
                              setConfirmAgentId(agent.id); setConfirmIdentity(""); setRetention("keep"); setConfirmError("");
                            }}>Fire agent…</DropdownMenuItem>
                          {lifecycleBusy(agent) && <div className="px-2 py-1 text-xs text-muted-foreground">Wait for the turn or decide the permission first.</div>}
                          {agent.archived && officeFull && <div className="px-2 py-1 text-xs text-muted-foreground">Office full: archive another agent before restoring.</div>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>;
                })}
                {formerPersonas.length > 0 && <>
                  <h3 className="former-personas-title">Retired agents</h3>
                  {formerPersonas.map(persona =>
                    <Disclosure.Root className="former-persona" key={persona.id}>
                      <Disclosure.Trigger><img src={agentPortrait(persona.artId)} alt="" width="36" height="36" />
                        <span>{persona.name} · {((sdkRoom?.assignments ?? [])
                          .filter(assignment => assignment.personaId === persona.id)).length} preserved assignments</span></Disclosure.Trigger>
                      <Disclosure.Panel className="ui-disclosure-panel persona-details">
                        <div className="panel-section"><p>{[persona.profile.title, persona.profile.rank, `Portrait #${persona.artId}`]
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
            {!selectedAgent && tab === "desks" && (
              <section ref={deskPanelRef} className="activity-view desk-management-panel" aria-label="Desk assignments">
                <div className="desk-choice-scroll" ref={deskScrollRef}>
                  <div className="desk-assignment-board">
                    <section className="desk-agent-sources" aria-label="Agents">
                      <h3>Agents</h3>
                      <button type="button" className={`desk-agent-source desk-new-agent${deskChoice?.kind === "create" ? " is-selected" : ""}`}
                        disabled={officeFull || deskBusy}
                        onPointerDown={event => startDeskDrag(event, { kind: "create" })}
                        onPointerMove={moveDeskDrag} onPointerUp={endDeskDrag}
                        onClick={() => { if (!suppressDeskClick.current) setDeskChoice({ kind: "create" }); }}>
                        <span className="desk-agent-source-avatar"><PlusIcon aria-hidden="true" /></span>
                        <span className="desk-agent-source-copy"><strong>New agent</strong><small>Start a fresh conversation</small></span>
                        <span className="desk-agent-source-status is-on" aria-hidden="true" />
                      </button>
                      {[...(sdkRoom?.agents ?? [])].sort((a, b) => {
                        if (a.archived !== b.archived) return a.archived ? 1 : -1;
                        const aDesk = a.archived ? (a.lastDeskIndex ?? Number.MAX_SAFE_INTEGER) : (a.deskIndex ?? Number.MAX_SAFE_INTEGER);
                        const bDesk = b.archived ? (b.lastDeskIndex ?? Number.MAX_SAFE_INTEGER) : (b.deskIndex ?? Number.MAX_SAFE_INTEGER);
                        return aDesk - bDesk;
                      }).map(agent => {
                        const sourceChoice: DeskChoice = agent.archived
                          ? { kind: "restore", agentId: agent.id }
                          : { kind: "move", agentId: agent.id, deskIndex: agent.deskIndex ?? 0 };
                        const selectedSource = deskChoice?.kind !== "create" && deskChoice?.agentId === agent.id;
                        return <button key={agent.id} type="button" data-agent-source={agent.id}
                          className={`desk-agent-source${selectedSource ? " is-selected" : ""}${agent.archived ? " is-archived" : ""}`}
                          disabled={deskBusy} onPointerDown={event => startDeskDrag(event, sourceChoice)}
                          onPointerMove={moveDeskDrag} onPointerUp={endDeskDrag}
                          onClick={() => { if (!suppressDeskClick.current) setDeskChoice(sourceChoice); }}>
                          <img className="desk-agent-source-avatar" src={agentPortrait(agentArt(sdkRoom, agent))} alt="" />
                          <span className="desk-agent-source-copy"><strong>{agentName(sdkRoom, agent)}</strong>
                            <small>{agent.archived ? "Archived · drag to restore" : `Desk ${(agent.deskIndex ?? 0) + 1}`}</small></span>
                          <span className={`desk-agent-source-status${agent.archived ? "" : " is-on"}`} aria-hidden="true" />
                        </button>;
                      })}
                    </section>
                    <section className="desk-choice-grid" aria-label="Office desks">
                      <h3>Desks</h3>
                      {Array.from({ length: MAX_AGENTS }, (_, index) => {
                        const occupant = activeAgents.find(item => item.deskIndex === index);
                        const self = deskChoice?.kind !== "create" && !!deskChoice && occupant?.id === deskChoice.agentId;
                        const former = deskChoice?.kind === "restore" &&
                          sdkRoom?.agents.find(item => item.id === deskChoice.agentId)?.lastDeskIndex === index;
                        const disabled = deskBusy || !!self || (!!occupant && !!deskChoice && deskChoice.kind !== "move");
                        const selectDesk = () => {
                          if (deskChoice) void chooseDesk(index, occupant?.id ?? null);
                          else if (occupant) setDeskChoice({ kind: "move", agentId: occupant.id, deskIndex: index });
                        };
                        return <button type="button" key={index} data-desk-target={index}
                          className={`desk-choice-option${deskDrag?.targetIndex === index ? " is-drop-target" : ""}${occupant ? " is-occupied" : ""}`}
                          disabled={disabled} aria-label={`Desk ${index + 1}: ${occupant ? `occupied by ${agentName(sdkRoom, occupant)}` : "empty"}${former ? ", former desk" : ""}`}
                          onClick={selectDesk}>
                          <span className="desk-choice-number">Desk {index + 1}</span>
                          <span className={`desk-choice-label${occupant ? " is-occupied" : ""}`}>{occupant ? agentName(sdkRoom, occupant) : former ? "Former desk" : "Available"}</span>
                          <span className={`desk-choice-indicator${occupant ? " is-on" : ""}`} aria-hidden="true" />
                        </button>;
                      })}
                    </section>
                    <svg className="desk-assignment-connector" aria-hidden="true">
                      {deskLinkPaths.map(link => <g key={link.id}>
                        <path className="desk-assignment-link" d={link.path} />
                        <circle cx={link.startX} cy={link.startY} r="3" />
                        <circle cx={link.endX} cy={link.endY} r="3" />
                      </g>)}
                      {deskDrag && <path className="desk-assignment-link is-dragging"
                        d={`M ${deskDrag.startX} ${deskDrag.startY} C ${deskDrag.startX + 52} ${deskDrag.startY}, ${deskDrag.x - 52} ${deskDrag.y}, ${deskDrag.x} ${deskDrag.y}`} />}
                      {deskDrag && <circle cx={deskDrag.x} cy={deskDrag.y} r="5" />}
                    </svg>
                  </div>
                </div>
                {deskChoice && <p className="desk-selection-hint" role="status">{deskChoice.kind === "create" ? "Choose an open desk for the new agent." :
                  `Choose a desk for ${agentName(sdkRoom, sdkRoom?.agents.find(item => item.id === deskChoice.agentId))}.`}</p>}
                {actionError && <p className="send-home-error" role="alert">{actionError}</p>}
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
                      onClick={event => openDeskChoice({ kind: "restore", agentId: selectedAgent.id }, event.currentTarget)}>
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
                  <div className="persona-details">
                    <div className="profile-summary panel-section"><div className="persona-heading">
                      <img src={agentPortrait(agentArt(sdkRoom, selectedAgent))} alt="" width="42" height="42" />
                      <div><h3>{agentName(sdkRoom, selectedAgent)}</h3>
                        {selectedPersona && <span>{[selectedPersona.profile.title, selectedPersona.profile.rank,
                          `Portrait #${selectedPersona.artId}`].filter(Boolean).join(" · ")}</span>}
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
                        onClick={event => openDeskChoice({ kind: "restore", agentId: selectedAgent.id }, event.currentTarget)}>
                        Restore to an empty desk…
                      </AppButton> :
                      <AppButton type="button"
                        onClick={event => openDeskChoice({ kind: "move", agentId: selectedAgent.id,
                          deskIndex: selectedAgent.deskIndex! }, event.currentTarget)}>
                        Move desk…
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
                    <ConversationTranscript sessionId={selectedAgent.sessionId} messages={displayedMessages}
                      name={agentName(sdkRoom, selectedAgent)} artId={agentArt(sdkRoom, selectedAgent)}
                      trace={selectedAgent.trace}
                      showThinking={!selectedAgent.accessRequest && !selectedAgent.review &&
                        ["thinking", "working"].includes(selectedAgent.phase)} setActionError={setActionError} />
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
                              Reads are guarded; shell/writes need separate approval by default. Worktrees are not sandboxes.</span>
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
          {selectedAgent?.phase === "error" && !selectedAgent.archived && <AppButton type="button" className="focus-button" onClick={() => void act("retry", { agentId: selectedAgent.id })}>Retry agent connection</AppButton>}
          {selectedAgent && !setupOpen && !settingsOpen && !selectedAgent.archived && <form className="conversation-composer" onSubmit={event => {
            event.preventDefault();
            if (!draft.trim()) return;
            const prompt = draft;
            setDraft("");
            void act("send", { agentId: selectedAgent.id, prompt }).then(ok => { if (!ok) setDraft(prompt); });
          }}>
            <div><Textarea id="chat-prompt" value={draft} onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} rows={2} maxLength={12000} placeholder="Ask something, or start a task…"
              disabled={!connected || ["thinking", "working", "permission", "error"].includes(selectedAgent.phase)} />
              {["thinking", "working", "permission"].includes(selectedAgent.phase) ?
                <IconButton type="button" className="stop-turn" aria-label="Stop agent response"
                  onClick={() => void act("stop", { agentId: selectedAgent.id })}><SquareIcon aria-hidden="true" /></IconButton> :
                <IconButton type="submit" disabled={!connected || !draft.trim() || selectedAgent.phase === "error"}
                  aria-label="Send message"><ArrowUpRightIcon aria-hidden="true" /></IconButton>}
            </div>
          </form>}
          </div>
          </ResizablePanel>
          </ResizablePanelGroup>
          {panelOpen && selectedAgent && !setupOpen && !settingsOpen && codeCanvasAvailable && <nav className="canvas-tabber" aria-label="Agent work panels">
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-expanded={canvasOpen} aria-controls="agent-canvas"
              aria-label={`${canvasOpen ? "Close" : "Open"} code changes`}
              title={canvasOpen ? "Close code changes" : "Open code changes"}
              onPointerDown={() => { preserveFocusUntil.current = Date.now() + 500; }}
              onClick={toggleCanvas}>
              <CodeXmlIcon aria-hidden="true" /><span className="sr-only">Code changes</span>
            </Button>
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-label="Terminal panel" title="Terminal">
              <TerminalIcon aria-hidden="true" /><span className="sr-only">Terminal</span>
            </Button>
            <Button type="button" className="canvas-tabber-button" size="icon-sm" variant="outline"
              aria-label="Preview panel" title="Preview">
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
            <DialogTitle>Fire {confirmName}?</DialogTitle>
            <DialogDescription>Remove this agent from the office and its active assignment.
              Choose what happens to the SDK session. Your working files and Git worktrees are never deleted.</DialogDescription>
          </DialogHeader>
          <p>Working files remain at <code>{confirmAgent?.workspace}</code>.</p>
          {(sdkRoom?.worktrees ?? []).filter(tree => tree.agentId === confirmAgent?.id).map(tree =>
            <p key={tree.path}>The Git worktree and branch <code>{tree.branch}</code> stay at <code>{tree.path}</code>.</p>)}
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
              onClick={() => void confirmSendHome()}>{confirmSubmitting ? "Firing…" : "Fire agent"}</Button>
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
} else {
  createRoot(root).render(<LiveOffice />);
}
