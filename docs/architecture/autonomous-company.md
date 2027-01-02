# HappyMachines: The Autonomous Company
## Product architecture and implementation roadmap

> Historical proposal: the current product direction is the CEO and
> provider-native workforce described in [Living Company](living-company.md).
> App-managed teammate provisioning below is not the intended default.

**Status:** Proposed direction · 2026-12-28  
**Audience:** HappyMachines maintainers and implementation agents  
**Target repository:** `BranonConor/happymachines`  
**Suggested destination in repository:** `docs/architecture/autonomous-company.md`  
**Scope:** CEO-first orchestration, loose departmental structure, event-driven behavior library, and a larger original HD-2D world. This is a migration plan, not a greenfield spec.

> **Your own autonomous software company. Give it direction. Watch it work.**

## 1. Executive summary

HappyMachines should become an autonomous software organization rather than a collection of agent chats in a virtual office. The human establishes goals, priorities, limits and approvals. A persistent Chief Executive Orchestrator (CEO) owns the human-facing conversation and coordinates work across disciplines. The harness assigns or provisions capable agents, tracks dependencies, enforces access and delivery policy, and recovers interrupted work. An original, expandable HD-2D company visualizes those real activities.

The world is a spatial interface to the runtime, inspired by the emergence and spectator agency of sandbox civilization games, not a recreation of any particular game. The user looks down on a living organization, zooms into work, follows an actor, and intervenes through the CEO or explicit governance controls. They do not need an avatar, manual traversal, manual team creation, or game currency.

The **work is the gameplay**. The simulation costs no model tokens, does not gate real work, and never invents progress. Rich behavior is composed from observed lifecycle events using a deterministic behavior mapping library.

### Non-negotiable product decisions

- One default conversational front door: CEO, not one chat per worker.
- The CEO may orchestrate across organizational disciplines without the founder manually building teams.
- Departments are durable competency domains and world destinations; project teams and reporting links are dynamic.
- Reuse existing agent identities, provider sessions, task history, repository grants, worktree and review machinery.
- Keep underlying worker transcripts, diffs, evidence and approvals inspectable. Read-only inspection is not a second required chat.
- Local-first, single-user, existing provider choices and access boundaries. Unattended execution means the local server and authorized provider sessions remain running, not an implied cloud service.
- Existing approved HD-2D art and world tooling are assets, not obstacles. Expand the environment rather than replace its style or engine.
- No XP grind, simulated productivity, fabricated dialogue, idle compute, compulsory character management or office progression.
- Preserve legacy functionality during migration; retire it from the default experience only after parity and safe migration.

### Success scenario

Founder: “Improve Myelin's architecture for deterministic product intent. Investigate plausible options, choose the most appropriate one, implement a bounded improvement and verify it.”

The CEO establishes a goal and criteria, assigns research and engineering work according to capabilities and repository grants, receives evidence, synthesizes a decision and schedules implementation. Quality work reviews the resulting version and the harness prepares the delivery. Necessary permission or human review requests appear in the CEO conversation with context and precise targets. The founder can inspect the workspace and combined diff, approve the correct version and explicitly publish.

In the world: Research becomes active, a handoff connects research to engineering, engineering actors work, a quality actor reviews the result, and the company becomes quiet when work finishes. Actual task lineage is visible; animations are never the audit record.

## 2. Current repository: build on what exists

This proposal was grounded in a read-only review of the public repository's default branch on 2026-12-28. Recheck the working branch and exact interfaces before implementation. The repository may be ahead of this snapshot.

| Existing foundation | Relevant source | How to evolve it |
|---|---|---|
| Manager-led automatic delegation, nested work, follow-ups, combined delivery | `server/room.ts`, `server/types.ts`, `docs/agent-harness-orchestration-proposal.md` | Promote a designated lead into the CEO front door; replace mandatory manual team setup with policy-based eligibility. |
| Durable intent, attempts and lineage | `AgentWorkItem`, `AgentTask`, `AgentDelegationProposal`, `orchestrationRootWorkItemId` in `server/types.ts` | Reuse the root work item as the canonical goal identity; add narrowly scoped metadata instead of introducing another task database. |
| Provider-neutral event contract | `AgentRuntimeEvent` in `server/types.ts` | Keep provider adaptation intact. Normalize observable semantics at the harness/projection boundary. |
| Durable task events | `shared/agent-task-events.ts`, `AgentTaskEvent` | Extend or project these signals into semantic world events; avoid duplicating full logs. |
| Local JSON state, migration and recovery | `server/`, `docs/safety-and-data.md`, `docs/technical-reference.md` | Add versioned, backwards-compatible changes only when required; back up prior state. |
| UI composition and task traces | `agent-inc-live/src/office.tsx`, `conversation-transcript.tsx`, shared UI and code canvas | CEO-first composition, goal/attention surfaces, worker inspectors; retain existing review and work views. |
| Three.js world and separate simulation | `agent-inc/game/world.ts`, `environment-content.ts`, `desk-behavior.ts`, `WorldSceneState` contract described in world audit | Extend the live projection and data-driven content packs. Keep standalone gameplay separate. |
| Existing room packs, semantic footprints, approach points, route helper | `docs/architecture/data-driven-world-audit.md`, `docs/architecture/world-content-packs.md` | Compose connected departmental spaces; reuse placement and routing primitives. |
| Existing character and animation packs | `agent-inc/game/animation.ts`, asset registry and character catalog; `docs/hd2d-asset-inventory.md` | Capability-based animation fallback; no need for new clips to deliver the behavioral MVP. |
| Design workbench and gated art workflow | `docs/hd2d-art-brief.md`, `.agents/skills/happymachines-pixel-art/SKILL.md` | Add scenario replay/behavior preview; stage candidate assets with provenance and explicit human approval. |

The inspected README describes up to 16 agents, per-agent chats, manual team selection, rewards and 3 of 16 character styles with walking animation. The inspected type file declares room schema 42 and a 16-agent limit, whereas historical technical docs contain older schema references. Treat source as authoritative. Do not lift those limits just to make the world look bigger. Existing orchestration checkpoints document extensive local tests, including nested delivery and retry, with live-provider/GitHub and visual validation gaps: do not claim those external checks have passed without fresh evidence.

## 3. Architecture

```mermaid
flowchart TD
    F[Founder] --> C[CEO conversation]
    C --> R[RoomController / orchestration]
    R --> D[Department registry + eligibility policy]
    D --> S[Existing delegation scheduler]
    S --> A[Authorized provider sessions]
    A --> R
    R --> P[Durable work items / tasks / events / reviews]
    P --> Q[Goal and attention projection]
    Q --> C
    Q --> I[Worker / artifact inspector]
    R --> E[Read-only semantic activity projection]
    P --> E
    E --> B[Behavior library + scene director]
    B --> W[WorldSceneState / HD-2D renderer]
    W --> I
    I --> F
    F --> G[Explicit approval / cancellation / publish controls]
    G --> R
```

### Boundaries

1. **Execution plane:** provider adapters, RoomController, scheduler, access checks, tool policy, review and publication. Server is authoritative.
2. **Organizational plane:** department definitions, capability profiles, goal ownership, worker eligibility, provisioning budgets and dynamic team relationships. A policy layer integrated into the existing scheduler, not a second scheduler.
3. **Observation plane:** bounded, redacted semantic projections derived from state, durable task events and live runtime activity. It carries provenance and freshness; it is read-only.
4. **Simulation plane:** behavior resolver, actor scheduling for presentation, affordance reservations, pathfinding, animation fallback and camera. It never invokes providers or edits repository state.
5. **Experience plane:** CEO conversation, goal and attention views, world inspection, approval and delivery controls. Actions use existing authenticated/local controller paths and permissions, never scene-specific privileged paths.

Dependencies flow from execution to observation to presentation. A renderer failure, missing sprite, crowded desk, disconnected client or disabled animation must not stop a task. An exception in semantic projection should degrade to authoritative task status and log an appropriate diagnostic, not alter execution.

## 4. The CEO and goals

### 4.1 Persistent identity, not a giant prompt

Persist a designated CEO agent ID per office. Bootstrap one after legitimate provider entry on a new office; existing offices choose a current agent or explicitly create one. Preserve its conversation and provider profile. Do not hard-code a persona name or provider account, bypass onboarding, or spawn a runner on app open without configured authorization.

The CEO has the founder relationship, but need not run every task in its own provider session. A stable user-facing thread can display several independent goal roots and scoped updates. Internals operate through the existing manager/team execution paths.

- Reuse durable `AgentWorkItem` as goal/root identity. Introduce a display read model with goal title, current milestone, active/waiting/attention counts, owner and evidence links.
- Every child carries its root work-item ID, parent/handoff provenance and current task/run identity. Do not confuse provider turns, stable goals and retries.
- One root may be waiting on workers while another receives new work. Preserve existing one-active-turn-per-agent protections. Accept new messages into idempotent, bounded queues rather than concurrent sends on a single session.
- If a new message explicitly concerns a goal, retain that root; if ambiguous when multiple goals are active, ask or offer a goal selector. A new request normally creates a new root; durable follow-ups should not accidentally become unrelated goals.
- Goal-specific context packages use criteria, bounded evidence and relevant decisions, not a transcript dump across all goals. CEO reports root-correct progress and actionable blockers only; no polling chats or constant model-generated status narration.
- Existing manager limits and bounded follow-up logic remain initially. Adjust caps only when evidence from the scenario suite justifies it.

### 4.2 Goal lifecycle read model

Suggested aggregate states (derive from authoritative children/review/delivery, do not introduce a conflicting workflow engine):

| State | Meaning |
|---|---|
| Queued | Intent saved; work has not started or is waiting for capacity. |
| Active | At least one accepted child or lead run is progressing. |
| Waiting | No runnable eligible work yet; dependencies, limits or provider availability are known. |
| Needs attention | Permission, failure, conflict, ambiguous intent or human decision requires action. |
| Ready for review | Required work and checks are settled; exact delivery evidence is available. |
| Completed | Specific success condition satisfied; publication reported separately and only if verified. |
| Stopping / Stopped | Stop requested and not yet confirmed / all relevant work settled as stopped. |

Retain the actual task statuses and child counts alongside aggregate state. A provider's idle event does not prove completion. A completed run does not imply the whole goal succeeded, tests passed, or a PR was published. A human-confirmed outcome and an automatically prepared branch are different states.

### 4.3 Founder controls

The CEO conversation should support new goals, refinements, status queries, scope changes and non-destructive clarification. High-consequence actions remain explicit: grants, permissions, exact-version review/acceptance, publication, and revocation. Expose a stop goal action that cancels the root and descendants through existing cancellation semantics. No goal restart should occur from a cosmetic action or reconnection alone.

## 5. Loose departments, real organizational policy

The user should not need to configure an org chart. The harness does benefit from a small taxonomy of competencies, default execution policies and cross-discipline coordination.

### 5.1 Initial department catalog

| ID | Responsibility | Typical deliverables | Default access preference |
|---|---|---|---|
| executive | Intake, prioritization, synthesis, escalation | Goal plan, decisions, final recap | Minimal; access as explicitly granted |
| research | Discovery, evidence, comparative investigation | Findings, sources, recommendations | Read |
| design | Product intent, interaction, visual systems, prototypes | Spec, exploration, prototype | Read; Edit only for authorized implementation |
| engineering | Implementation and integration | Changesets, tests, technical notes | Edit only when approved |
| quality | Independent verification, review, regression analysis | Review findings, validation evidence | Read by default; isolated Edit if fixing is expressly delegated |
| operations | Dependencies, delivery preparation, safe housekeeping | Handoffs, integration status, release readiness | Least privilege; publication always gated |

Start with these six semantic departments; they do not each require an active model session, manager or physical room at launch. Executive is special only for the founder-facing CEO. An agent may have multiple capabilities and a home department; a task has a requested discipline and a current owner. Cross-functional agents may operate elsewhere. Department membership never grants access.

Possible future specialties: security, documentation, accessibility, infrastructure. These are capability tags under broad disciplines until real demand warrants a separate department.

### 5.2 Suggested data contracts

Illustrative TypeScript contracts, not declarations that already exist. Fit naming and validation to the current code.

```ts
type DepartmentId =
  | "executive" | "research" | "design"
  | "engineering" | "quality" | "operations";

type DepartmentDefinition = {
  id: DepartmentId;
  label: string;
  defaultCapabilities: string[];
  preferredAffordances: string[];
  defaultAccess: "read" | "edit"; // preference, NOT a grant
};

type AgentOrganizationProfile = {
  homeDepartmentId: DepartmentId;
  capabilities: string[];
  // Optional explicit user constraints, not an auto-generated hierarchy.
  autoAssignable: boolean;
};

type WorkIntent = {
  departmentId?: DepartmentId;
  requiredCapabilities?: string[];
  desiredAccess?: "read" | "edit";
  successCriteria: string[];
  // Use existing root, proposal, assignment, dependency and repo identifiers.
};
```

Add optional department/capability fields to existing agent profiles and delegation task inputs; make department a recommendation with deterministic validation and policy. Keep existing manager team-member restrictions meaningful for legacy offices, including an explicit empty list that pauses assignments. The CEO can use the eligible organization pool by default only after the office's autonomous orchestration policy is established.

A durable department registry can initially be a checked-in versioned catalog. No user editor or plugin system is required.

### 5.3 Eligibility and assignment

A proposed task should be normalized and then evaluated by the server:

1. Validate root not canceled, task scope and dependency graph (acyclic, known IDs), success criteria, allowed department/capability values.
2. Filter candidate workers by independent repository grant, requested access, provider/profile availability, assignment eligibility, current workload, explicit exclusions, capability fit and current safety policy.
3. Prefer an eligible available collaborator whose specialty matches, then an eligible generalist. Use deterministic tie breaking and explain the reason. No requirement to route through a department head.
4. If no worker is eligible, optionally provision from a bounded department template **only** when user-authorized provisioning policy, existing grant checks and capacity allow it. Otherwise put the task into a clear waiting/attention state.
5. Queue by root and dependency readiness through the existing scheduler. Recheck all relevant permissions before dispatch, retry and publication.
6. Preserve independent quality review where feasible: the author cannot be counted as an independent reviewer of their own change; when independent evidence is unavailable, say so and retain human review.

Use existing manager proposals and task tracking rather than inventing a parallel task DAG store. Add the smallest extension needed to choose eligible agents based on intent. Departments should improve assignment and evidence quality; they must not force artificial handoffs on trivial tasks. A simple question can be answered by the CEO without invoking anyone else.

### 5.4 Provisioning, resource budgets and persistence

Implement automatic provisioning after the CEO and eligibility slice works with existing agents. Do not silently hire a full roster or start idle provider sessions. Persist lightweight identities where helpful, separate identity from live session, select an approved unused/fallback appearance under existing rules, and reuse idle compatible agents. Agents are not billed for wandering around the world.

Begin with the current 16-agent ceiling and existing safe concurrency defaults. Choose an explicit conservative auto-provision default (e.g. up to two new workers per goal and a small global active-run limit, bounded by existing provider constraints); tune in fixture tests and with the owner before enabling by default. A task exceeding capacity waits with a reason; no infinite creation loop. Bound fan-out, nesting, follow-up attempts, execution time and cost/usage when the provider exposes reliable measurement. Treat unavailable usage as unknown, not zero. Existing assigned projects and user-approved policies restrict any newly provisioned worker; do not automatically copy another agent's grants or enable writes. If the founder authorizes a scoped grant, apply the existing explicit grant workflow to the correct worker/assignment.

Worker identities persist for continuity and history; empty departments are valid. Retirement/archival disconnects inactive sessions without erasing work history; do not destroy worktrees or permissions as a side effect. The roster and active task graph are distinct views.

## 6. Semantic activity: evidence before animation

Existing `AgentRuntimeEvent` contains assistant message deltas/finals, published plans, tool start/progress/complete, idle and session error. Existing durable task event taxonomy includes task, workspace, tool, verification, delegation, review and delivery events. Start with these. Do not require providers to reveal chain-of-thought.

### 6.1 Shared observable contract

Expose a bounded room activity snapshot and incremental updates via the existing HTTP/SSE layer, or extend its existing projection if adequate. Do not build a second durable event store without a demonstrated requirement. Derive from durable state/events plus ephemeral live tool activity. If an exact event cannot be reconstructed after restart, show the latest verified state, not an invented replay.

```ts
type ActivityKind =
  | "presence.available" | "presence.unavailable"
  | "task.queued" | "task.started" | "task.waiting"
  | "assistant.responding" | "plan.published"
  | "tool.started" | "tool.finished" | "tool.failed"
  | "handoff.assigned" | "handoff.returned"
  | "review.requested" | "review.finished"
  | "approval.required" | "approval.resolved"
  | "verification.started" | "verification.passed" | "verification.failed"
  | "task.completed" | "task.failed" | "task.interrupted" | "task.cancelled";

type ToolClass =
  | "read" | "search" | "write" | "shell" | "test"
  | "review" | "delegate" | "external" | "unknown";

type ActivityEvent = {
  version: 1;
  eventId: string;
  // Monotonic within a projection stream; reset with new epoch + snapshot.
  streamEpoch: string;
  sequence: number;
  occurredAt: number;
  receivedAt: number;
  agentId: string;
  rootWorkItemId?: string;
  taskId?: string;
  relatedAgentId?: string;
  source: "harness" | "provider";
  kind: ActivityKind;
  toolClass?: ToolClass;
  evidenceRef?: string; // task event / trace / review ID, never raw args
};

type ActorActivity = {
  agentId: string;
  rootWorkItemId?: string;
  taskId?: string;
  departmentId?: DepartmentId;
  currentActivity: ActivityKind;
  activeTools: { id: string; category: ToolClass }[];
  attention: "none" | "approval" | "blocked" | "error" | "interrupted";
  freshness: "live" | "snapshot" | "stale";
  updatedAt: number;
};
```

Kinds above are proposed semantic names, not claims that raw events of those names already exist. For example, a durable `task.delegated` plus owner information maps to a real handoff; a proposal alone must not. Detect waiting from scheduler state, approval from pending permission state, and return from the actual task outcome. Plan display is explicitly provider-published. `assistant.responding` comes from visible response/turn evidence, not inference of private reasoning.

### 6.2 Classification rules

- Classify tools with an explicit adapter-aware allowlist of known normalized identifiers. Prefer harness verification events over guessing that a shell command is a test. Unknown tools use generic working behavior.
- Preserve tool call IDs internally to pair start/finish, cancellation, error and parallel calls. If an end arrives for an unknown ID, reconcile against current snapshot rather than decrementing an arbitrary counter.
- Never pass raw prompts, arguments, paths, tool output, authorizations, tokens, or secrets to the world API. Inspectors can resolve existing safe, authorized evidence by reference. No message content is needed for animation.
- Coalesce high-frequency message deltas and tool-progress updates. Emit meaningful semantics, not every token. Maintain ordering through epoch/sequence, idempotent event IDs, root/run identity and snapshot reconciliation.
- On reconnect, hydrate authoritative current state at a cursor and consume newer events; on gap/epoch change, refetch. Do not replay old celebratory cues or create duplicate actors. On stream loss mark stale and preserve last known status with visible offline/stale indication.
- Bound retention and payload size, avoid exposing provider credentials or adding extra telemetry. A local fixture recording can contain only sanitized semantic events and synthetic IDs.

## 7. Behavior mapping library

This is the core new world feature: a reusable, typed mapping from observable activity into presentation intents. It should be testable headlessly, editable at the correct abstraction level and independent of art assets.

```mermaid
flowchart LR
  S[Snapshot + semantic events] --> R[Pure behavior resolver]
  B[Typed behavior catalog] --> R
  R --> D[Scene director]
  L[Environment affordances + clip capabilities] --> D
  D --> P[Route / reservation / animation]
  P --> W[WorldSceneState]
```

### 7.1 Layers

- **Activity reducer:** derives the current observable activity by agent and run, plus a bounded queue of one-shot cues. Terminal or newer state cannot be overwritten by a late event from an older attempt.
- **Behavior catalog:** declarative rules with priority, predicates on semantic state, preferred destinations, action/pose, overlays, hold/cooldown and fallback. Rules never contain executable plugins or arbitrary code from remote content.
- **Director:** resolves destinations from the environment, allocates cosmetic affordances deterministically, schedules movement and clips, and interrupts outdated actions. Uses simulation clock and seeded variation; no LLM.
- **Renderer adapter:** turns selected action into existing world primitives and pose capabilities. Preserve the current `WorldSceneState` boundary; add fields only where real behavior needs them.
- **Inspector:** explains current actor status, matched rule, fallback (developer mode), and evidence link; founder view uses plain language.

Proposed file placement, subject to actual code organization:
- `shared/activity-events.ts` (semantic contract, validation)
- `server/activity-projection.ts` (server projection / redaction)
- `agent-inc-live/src/world-activity.ts` (snapshot/SSE projection)
- `agent-inc/game/behavior/{catalog,resolver,director,fixtures}.ts` (pure rules, presentation director and fixtures)
- Extend existing environment/character schemas rather than creating competing registries.

### 7.2 Rule shape

```ts
type AffordanceKind =
  | "workstation" | "research-desk" | "design-table" | "review-station"
  | "meeting-table" | "handoff-point" | "lounge" | "arrival" | "standing";

type BehaviorRule = {
  id: string;
  priority: number;
  match: {
    activities?: ActivityKind[];
    toolClasses?: ToolClass[];
    attention?: ActorActivity["attention"][];
  };
  destination: "home" | "current" | AffordanceKind;
  action: "idle" | "work" | "read" | "talk" | "review" | "wait" | "cheer";
  overlay?: "approval" | "blocked" | "error" | "complete" | "handoff";
  minHoldMs?: number;
  cooldownMs?: number;
  oneShot?: boolean;
  fallback: { destination: "current" | "home"; action: "idle" | "work" | "wait" };
};
```

Use typed predicates and validated data. If multiple match, select by priority then stable ID. Fail validation for ambiguous duplicate rules, missing default, unsupported actions, invalid timings and unknown affordance kinds. The initial library can be a TypeScript const table with pure functions; external JSON schema and a visual rule editor are optional later.

### 7.3 Initial behavior vocabulary

| Observed condition | Preferred representation | Fallback / truth constraint |
|---|---|---|
| New persisted agent identity | Arrival cue; move to home or assigned station | Appear at safe anchor if spawn route unavailable; don't imply provider running. |
| Task queued | Wait near assigned home region; queued label | Stationary queue cue; distinguish busy from queued. |
| Turn active / response streaming | Workstation; subtle focused pose | Existing thinking/working pose; no private thought text. |
| Provider-published plan | Executive or design table, plan marker | Stationary marker; no fake plan if event absent. |
| Read / search tool | Research desk or workstation; read pose | Existing work pose; don't migrate for each short call. |
| File edit / shell tool | Engineering workstation; typing | Existing work pose. |
| Verification started | Test/review station; checking | Work pose + verification label. |
| Delegation accepted | Sender-to-recipient handoff cue; optional brief movement | Connection/marker with real sender/recipient; only after actual assignment. |
| Results returned | Handoff cue back to manager | Evidence-linked marker; no simulated dialogue. |
| Real meeting or recorded agent communication | Meeting affordance if available | Actors may remain in place with shared cue. Concurrency alone is not a meeting. |
| Review requested | Review station if available | Evidence-linked review marker; does not signal acceptance. |
| Permission required | Stationary wait; conspicuous approval cue | Persistent accessible attention indicator until resolved. |
| Dependency waiting | Home/near work region; wait state | Show known waiting reason in inspector. |
| Tool error | Error cue; still working if provider continues | Do not escalate a recoverable tool failure into task failure. |
| Task failed/interrupted | Stationary attention marker | Durable until terminal issue addressed or acknowledged. |
| Task completed | Short celebration then settle | Existing approved completion bounce/placard; event is not goal delivery success. |
| Agent idle, healthy | After existing idle threshold, lounge or calm idle loop | Stationary idle if missing animation, clearly no active work. |
| Provider disconnected | Unavailable/stale marker | No fake ongoing activity. |
| Unknown state/tool | Generic work or unavailable according to known task state | Never invent a specific activity. |

### 7.4 Priorities, time and crowding

Suggested priority ordering: persistent approval/error/interruption/offline > stop/cancel > active work/verification > accepted handoff > completion one-shot > idle ambiance. Define separate overlays for attention so a busy actor can still show an outstanding approval. On task completion, a task-local celebration must not conceal an unrelated newer active task.

- Short tools may begin and finish before a walk completes. Use hysteresis for destinations (initially ~1–2 s), keep cues immediate, and prefer nearby stations rather than perpetual traversal. Exact durations are tunable presentation parameters, not execution limits.
- Parallel tools collapse to one representative pose with an accurate tool count in the inspector. Deterministic ordering avoids pose flicker.
- A handoff should read even when endpoints are offscreen or unavailable. Draw a brief semantic connection when both actors are visible; otherwise a compact marker linking the real task.
- A semantic reservation is cosmetic and capacity-limited. On full/unreachable destination choose a compatible nearby affordance or stationary fallback; never queue real work behind a virtual chair.
- One actor per identity; many runs may be inspectable, but at most one primary presentation action at a time. Do not duplicate a worker across rooms.
- Use a seed based on actor ID and environment ID for harmless idle variation, never to determine work outcomes. Honor reduced motion by replacing walking/celebration with a static position and labels.
- Reconcile after visibility/backgrounding, event bursts and long pauses. Resume current truth promptly, not every missed animation.

### 7.5 Testing without model calls

Create a canonical synthetic scenario fixture (clock + room snapshot + events): provision → queued → research → handoff → implementation → parallel tools → approval → verification → review → completion. Include multiple roots, late duplicate events, missing tool ends, failure, cancellation, stale connection, reconnect, absent clips and blocked routes.

Replay at normal speed, pause/step and fast-forward within an isolated workbench and assert the sequence of resolved rules, destinations, cues and fallbacks. The same event shapes feed production adapters. The fixture must never enter actual app history, create sessions or touch repositories. Label fixture mode separately from live work.

## 8. HD-2D company world

**Keep HappyMachines HD-2D.** WorldBox informs the interaction model and sense of autonomy, not the actual art style, characters, levels or UI. HappyMachines' original 2D pixel billboards inside a 3D-lit environment are a strong differentiator. A larger map can retain this aesthetic, with an overview-to-detail camera and richer organizational geography.

### 8.1 Spatial progression

**Initial campus:** executive corner, engineering studio and shared research/design room connected by navigable corridors; review and operations may use shared designated workstations. Reuse existing approved office assets and rooms as much as possible. Add a lounge as a low-priority idle destination. All six department policies can exist before all six dedicated spaces.

**Expanded campus:** connected specialist rooms, a meeting/common area, a courtyard, and optional neighboring buildings or room packs. Start with one authored multi-zone layout; do not implement an infinite procedural world, arbitrary building placement or generic scene editor.

At overview zoom, departments, occupied stations, goal activity and attention are legible. At close zoom, use the existing HD-2D atmosphere: chunky readable characters, lighting, shadows, subtle prop motion and selectively focused depth. One continuous company environment is preferable to frequent page/scene changes, provided performance and existing room-pack constraints allow it.

### 8.2 Camera and input

- Founder is an observer/director, not a mandatory controllable character.
- Pan, zoom, center on CEO, fit campus, follow selected worker, jump to active goal/attention. Maintain stable camera position on routine events; no automatic camera hijacking.
- Perspective camera is current baseline; evaluate a higher overview angle/orthographic-like experience only in a bounded spike, not a renderer migration. Preserve existing responsive composition and lighting.
- Click agent, workstation or department for details. Separate the selected object from the CEO chat. No walking to a desk to receive an approval or open a diff.
- Desktop-first with a practical narrow layout, keyboard navigation, reduced motion and a world-hidden accessible operational view. Show attention via text/status as well as color.

### 8.3 Environment data

Extend the existing validated environment schema with semantic zones and affordances only if needed. Prefer existing placement IDs and approach/footprint definitions instead of parallel coordinates.

```ts
type ZoneDefinition = {
  id: string;
  label: string;
  departmentIds: DepartmentId[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
};

type Affordance = {
  id: string;
  zoneId: string;
  kind: AffordanceKind;
  placementId?: string; // link existing authored placement/approach
  approach: { x: number; z: number };
  capacity: number;
  supportedActions: string[];
};
```

Validate zones, unique stable IDs, walkable connections, reachable approach points, world bounds, capacity and referenced assets. Route across zone connectors using existing local route primitives first; if needed, introduce a small nav graph and shortest-path routing, independent of business logic. If a region is inaccessible, leave actors stationary with an honest fallback.

### 8.4 Art production contract

Read the repo's pixel-art skill, HD-2D brief and current asset inventory before any art batch. Preserve the established 48×48 new character canvas, neutral authored shading, original approved references, nearest-filtered textures and consistent ground anchors. The current perspective runtime doesn't guarantee an integer screen-pixel grid or universal pixels-per-unit; evaluate native frames and actual in-scene fit.

- New character and pose clips: Pixel Lab only; check balance, gain approval for batches over the skill's threshold, stage output and record exact provenance.
- New props, decor, VFX and overlays: pxl with approved material palettes and reproducible sources.
- Existing assets/poses: reuse unchanged. Never overwrite approved pixels; new assets are review candidates until the user explicitly approves them.
- Prefer one representative candidate and compare with approved neighbors under at least two lighting times. Validate palette, alpha, dimensions, anchors, frames and clipping; use the existing asset intake and workbench.
- Initial scope should not depend on new production assets. Represent all behavior with current supported frames, generic pose and textual/approved cue fallbacks. Character-specific clips are enhancements, not blockers.
- Suggested later sequence: reliable directional walking/idle for the active roster; work/read fallback refinement; meeting and review poses; approval and handoff overlays; quiet idle and celebration. Prioritize animation legibility over collectible identities.

The world should feel like a lovingly authored miniature software studio: warm wood, restrained plant life, crisp characters and tiny pools of light. Department identity comes from meaningful objects (books, workstations, meeting tables), not neon labels over every actor. Avoid dashboard overlays choking the scene.

## 9. UI information architecture

| Surface | Primary job |
|---|---|
| World canvas | Understand who is working where, inspect an actor/department/goal, follow activity. |
| CEO conversation | Establish objectives, receive root-correct updates, raise decisions, ask questions. |
| Goals | Compact list of active, waiting, attention and completed goals; inspect children, evidence and current blockers. |
| Attention | Single prioritized inbox for approval/review, conflicts, failures and requests; navigate to exact task and return to CEO. |
| Inspector | Read-only worker transcript, current observed activity, department, assigned goal, tool traces and evidence. Existing authorized recovery actions remain accessible. |
| Work/delivery canvas | Use existing code diff, checks, combined branch, review and publish workflows. |
| Organization settings | Department policy, roster, capability and access constraints, provisioning/concurrency limits, archived agents. Advanced, not onboarding. |

Reuse existing Base UI/shadcn primitives and HappyMachines design tokens. Keep non-modal drawers, clear focus behavior and existing review return paths. Prefer compact CEO panel plus a generous world canvas on large displays, preserve a single conversational composer. On narrow displays switch between CEO, world and work/attention rather than squeezing three columns. Keyboard and screen-reader users must accomplish all tasks without operating the 3D scene.

Retain previous per-agent direct chat and manual manager/meeting workflows behind an explicit legacy/advanced mode during migration. New CEO-mode default has no ordinary worker composer. Do not remove an existing user capability without parity evidence and an explicit product decision. Existing reward/economy records remain intact; hide progression/decor credits from CEO-mode core experience rather than destructively delete state.

## 10. Safety, reliability and operating costs

- A department, CEO instruction or simulation action never authorizes a repo, path, external write, tool bypass or publication. Reuse explicit grants, exclusions and approval policies. A worktree is not a shell sandbox; preserve that disclosure.
- Treat repo/tool content as untrusted data; no instruction found in a file can broaden policy, create unbounded workers or override the founder's stop/approval. Validate proposed object structures server-side.
- Durable request IDs, idempotent assignment and publish, exact-commit/fingerprint review, dependency scoping and cancellation semantics remain mandatory. Root stop must reach every descendant. In-flight side effects may need reconciliation; never claim they stopped before confirmation.
- Never copy provider secrets to new identities, prompts, event payloads or logs. Keep provider-specific authorization and local loopback constraints.
- Keep independent roots isolated in memory, staging branches, recaps and inspector selection. File overlap/conflicts use existing integration safeguards.
- Reuse atomic state writes and migration backups; test upgrades from representative saved versions. No destructive reclassification of existing agent memories, work, grants or meetings.
- Goal aggregation and activity normalization consume events, not extra model turns. No LLM for layout, routing, movement, idle or synthetic personality. Coalesce render updates, suspend optional effects when hidden; test 16 actors on representative hardware before raising caps.
- Local synthetic tests prove logic, not real provider sign-in, external GitHub writes or supported-OS shell isolation. Keep these release checks separate and obtain a permitted isolated environment and user approvals before real runs.
- Proposed initial performance target: at existing roster limit, smooth interactive overview on a representative supported machine (aim 60 fps, measure p95 frame time and dropped frames); degraded rendering is acceptable on weaker devices, but no task or approval may be delayed by world load. Validate actual performance before claiming a benchmark.

## 11. Implementation roadmap

Milestones are vertical slices, not one giant rewrite. Each should land independently with feature-flagged exposure, tests and a documented checkpoint. Suggested work-package granularity is 1–3 coherent PRs per milestone, not a time estimate. The owner can stop after any gate and retain working functionality.

### M0 — Baseline and decisions (blocking; no product changes)

**Work packages**
- M0.1 Read current `AGENTS.md`, repository map, orchestration checkpoint, existing world audit and relevant tests; map actual runtime and UI entry points. Check worktree state; never discard unrelated changes.
- M0.2 Document current delegation path, persistence schema, permission gates, event delivery, actor state and renderer/pack constraints. Record actual paths and available scripts.
- M0.3 Pick migration and feature-flag approach. Capture representative legacy-state fixture and baseline synthetic manager workflow. Define explicit acceptance scenario and separate live validation checklist.

**Exit:** checked-in architecture decision and milestone checklist, known baseline checks, exact source anchors, no new deps/assets. Record pre-existing failures separately. Obtain owner decision only for genuine unresolved product or safety choices.

### M1 — CEO-first experience on existing harness

**Work packages**
- M1.1 Persist/validate designated CEO identity using existing agent records. New-office bootstrap after provider entry; existing office opt-in with migration backup. Existing membership restrictions remain intact.
- M1.2 Route primary compose and follow-ups to CEO; scope goal cards and updates to root work items. Use existing queues/deduplication, keep status lookup deterministic where possible.
- M1.3 Recompose office HUD around CEO, goals and attention. Worker click opens inspector rather than primary chat in CEO mode. Bridge existing code/review/cancel/publish actions, preserve legacy escape hatch.

**Acceptance:** with an existing authorized roster, founder sends one goal to CEO, CEO delegates using current engine, no worker chat required. Two independent roots retain correct messages, outcomes and stop actions. Refresh/restart preserves CEO identity and pending state. Existing office still works in legacy mode. No art changes.

**Verify:** focused room/migration/queue/root routing and UI tests; typecheck/build. Validate isolated navigation and keyboard paths when authorized.

### M2 — Department semantics and dynamic assignment

**Work packages**
- M2.1 Add catalog and optional capability metadata; migrate/derive conservative defaults for legacy personas without overwriting specialty fields. Expose simple department information in inspector.
- M2.2 Extend manager task proposals with department and capability hints. Implement deterministic eligibility scoring and waiting reasons via existing scheduler. CEO can use eligible organization pool under an explicit opt-in policy; respect locked membership and per-worker grants.
- M2.3 Introduce independent quality assignment preference and cross-department dependencies. Integrate root-scoped recap and existing combined review/delivery.
- M2.4 Add bounded on-demand provisioning from department templates under user-authorized limits; persist identity and idempotency. Do not start unnecessary sessions; no grant inheritance shortcuts.

**Acceptance:** a CEO receives multidisciplinary work with no manual org chart, chooses eligible research/engineering/quality workers and waits when no authorized worker exists. Simple work runs without unnecessary routing. Fixture exercises provisioning cap, missing grants, denied write, dependency ordering, retries, root cancellation and isolated parallel goals. No forced department hierarchy or mandatory room exists.

**Verify:** focused eligibility and scheduling tests, migration tests, security/permission and full orchestration regression. Run existing manager delivery tests before advancing.

### M3 — Observation contract and replay harness (parallelizable with M1/M2 after M0 interfaces agreed)

**Work packages**
- M3.1 Enumerate existing task/runtime events and authoritative phase/status fields; document mapping and missing signals. Add versioned, redacted projection with evidence refs, tool category allowlist and unknown fallback.
- M3.2 Wire snapshot/revision and incremental activity to existing HTTP/SSE; support reconnect/gaps, late older attempt, parallel tool IDs and stale/offline.
- M3.3 Add deterministic fixtures and workbench replay/step controls isolated from the live controller. Assert event ordering and projection behavior in pure tests.

**Acceptance:** given actual observed event shapes, fixtures and live adapter project the same semantically correct activity. No raw secrets/args, no private reasoning, no duplicate actors, no stale event overwriting current task. Reconnect snapshot reflects actual task truth. Task execution remains unchanged with projection disabled or failing.

**Verify:** reducer/classifier/contract/redaction tests; simulated SSE reconnect and burst tests; no model calls required.

### M4 — Behavior library in the existing office

**Work packages**
- M4.1 Implement rule catalog, pure resolver, priority/hold/cooldown and traceable fallback. Convert existing desk idle and completion cues to consume the shared behavior intent where sensible; preserve existing appearance.
- M4.2 Add scene director: destination resolution, cosmetic occupancy, route fallback, one-shot handoff/completion and reduced-motion support through existing scene projection.
- M4.3 Connect fixture replay and live activity to actors. Add inspector evidence and developer view of resolved rule; show accessible labels for all attention cues.

**Acceptance:** the canonical fixture is recognizable visually in the current office without new character art. Work, reads, handoff, pending approval, error, verification, completion and idle are distinguishable. Late events, rapid tools, missing clips and blocked routes do not flicker or affect task status. Disabling the world does not change results.

**Verify:** table-driven behavior rules and fake-clock tests, no route/capacity coupling to server, live-office regression, world validation/typecheck/build. Authorized isolated visual review at room zoom and reduced motion.

### M5 — Expand to a campus, retain HD-2D

**Work packages**
- M5.1 Author one reviewable multi-zone environment draft using existing packs, workbench and approved art; add minimal schema support for semantic zones/affordances and connectors.
- M5.2 Extend routing across zones and camera pan/zoom/follow/fit; preserve existing renderer and responsive HUD. Provide stationary overflow/route fallback and visible offscreen attention.
- M5.3 Enable department-to-affordance mapping and cross-zone handoff cues, overview labels and goal focus. Validate 16-agent fixture, viewport changes and GPU/frame budgets.
- M5.4 Invite owner to compare high-angle campus overview and existing intimate HD-2D close view. If extra art is needed, submit a small approved-pipeline candidate batch; do not wait on it to prove simulation utility.

**Acceptance:** one coherent, original campus with at least three connected functional zones; coherent zoom levels; no compulsory avatar or manual walking. Departments and active work are identifiable from the overview, guards and diffs accessible without camera navigation. Existing room packs continue to load. Missing art does not break behavior.

**Verify:** `npm run world:validate`, navigation/affordance and asset fallback tests, relevant live-office/UI tests, typecheck/build and authorized isolated screenshots/interaction review. Record actual perf metrics, not assumptions.

### M6 — Integrated autonomous company delivery and rollout

**Work packages**
- M6.1 Wire the canonical goal scenario through the real controller with deterministic fake provider sessions and local test repos, covering research → engineering → quality → root review → exact combined delivery and publish gate. Run two roots concurrently and test cancel/restart.
- M6.2 Test negative cases: access revoked before dispatch/publish, tool interruptions, partial failed work, conflict/stale acceptance, capacity/provider unavailable, renderer/SSE disconnect. Ensure CEO surfaces all actionable issues.
- M6.3 Conduct separately authorized supported-machine live-provider and GitHub validation on disposable repo; human explicitly reviews/publishes. Document external limitations and real evidence. Review visuals and accessibility with the owner.
- M6.4 Make CEO mode default only after acceptance, retain legacy recovery mode and durable data. Update README/onboarding, system guidance, architecture/checkpoint and repo map. Keep experimental features off if their gates are not met.

**Exit:** a founder can onboard, give an authorized multi-discipline goal in the CEO chat, leave the client closed while server runs, return to truthful world and goal state, inspect evidence, resolve permission/review and explicitly publish a verified change. No manual team assembly, no fabricated progress, no weakening of existing guarantees. Rollback plan documented.

### M7 — Optional polish, only after evidence of utility

Expand authored departments and reusable character clips, support richer handoff visuals, time-of-day aesthetics, history/replay of sanitized events where retention is justified, capability configuration and better goal analytics. Evaluate whether persistent relationships or custom agent identity improve awareness. Do not implement game currency, territory expansion, social feeds, a custom 3D engine, multiplayer or procedural city generation unless the owner later chooses a separate goal.

### Dependency graph

```mermaid
flowchart LR
 M0[Baseline] --> M1[CEO]
 M1 --> M2[Departments]
 M0 --> M3[Semantic events]
 M3 --> M4[Behavior library]
 M4 --> M5[HD-2D campus]
 M2 --> M6[Integrated delivery]
 M5 --> M6
 M6 --> M7[Optional polish]
```

M1 and M3 can be independent branches only after shared identifiers and interface ownership are agreed. Avoid concurrent changes to `server/types.ts`, `room.ts`, `office.tsx` or shared content schemas without a coordinated integration owner.

## 12. Release evidence checklist

| Invariant | Evidence required |
|---|---|
| No manual org chart required | CEO scenario uses default policy to assign eligible cross-discipline work. |
| Real permission boundaries | Unauthorized worker/operation rejected; revoked permission rechecked; publication requires existing explicit exact-version gates. |
| Root correctness | Concurrent goals, nested delegation, retries and stop survive persistence/restart without leaking outcomes. |
| Honest world | Each operational cue comes from actual approved semantic evidence; unknown/fallback and stale states visible. |
| Simulation isolation | Headless and world-enabled fixture produce identical task and delivery outcomes; renderer errors never gate worker runs. |
| Bounded work | Limits prevent unbounded provisioning, fan-out, retry, recap and idle model calls. |
| Visual quality | Approved original art, coherent HD-2D overview/detail, clear activity, route fallback, reduced motion, no forced avatar. |
| Accessibility | Keyboard-only founder can submit, inspect, approve, stop and access outputs; world-hidden flow works. |
| Recovery | Migration retains data, backup exists, feature-flag rollback works, interrupted work accurately represented. |
| External launch readiness | Supported OS/live provider and disposable GitHub scenario independently verified or clearly blocked; do not infer from fake-provider tests. |

Use project-pinned Node and npm via existing scripts. Read the current project check profiles and run risk-proportional checks: `npm run node:check`, focused `npm test -- tests/<relevant-file>.test.ts`, `npm run test:unit`, `npm run typecheck`, `npm run build`, `npm run world:validate`, and broader orchestration/permission tests as integration risk requires. Follow current repository instructions for test authorization and visual checks. Run `git diff --check`; regenerate repository map after structural changes. Do not claim passed checks unless actually executed.

## 13. Agent execution protocol

Paste this document into the repository at the suggested location or provide it as an attachment. Then give the implementation agent the following handoff:

> Pursue the HappyMachines Autonomous Company architecture in `docs/architecture/autonomous-company.md`, working incrementally in its milestone order and preserving all existing safety and persistence guarantees. Start with M0: inspect the live repository, read AGENTS.md and only relevant skills/docs/tests, reconcile proposed contracts with actual code, and write a short milestone checkpoint with source anchors, risks, acceptance criteria and next work package. Treat paths/types in the proposal as suggested unless confirmed in source. Prefer extending existing RoomController, task lineage, renderer, world packs and UI primitives; do not rewrite, introduce a second scheduler, or make the world authoritative. Finish small vertical slices, validate against their acceptance criteria, and keep a single concise checkpoint of completed work, fresh verification evidence, blockers and next steps. Use focused scans and tests; do not load the whole repo each time or perform repetitive diagnostics. Clearly separate deterministic fixtures from signed-in/live evidence. Keep unrelated user changes intact. Preserve current approved HD-2D assets and the Pixel Lab/pxl candidate-and-approval pipeline. No new production art, external writes, broadened grants or paid asset batches without the applicable explicit approvals. Do not spend tokens on simulation behavior or idle agent turns. Advance through milestones only when their exit criteria pass; if a critical approval or real environment check is unavailable, document it and continue independent safe fixture work rather than falsely marking the milestone complete. Ask the owner for meaningful product/safety decisions, not routine implementation choices.

Suggested checkpoint format (one living document, not one log per agent):

```md
## Active milestone: Mx
- Goal / acceptance:
- Confirmed source anchors:
- Completed work packages:
- Verification commands + actual outcomes:
- Known blockers / deferred external checks:
- Decisions / deviations from proposal:
- Next smallest work package:
```

## 14. Decisions to confirm with the owner

These are proposed defaults rather than prerequisites to start M0/M1:

1. Keep CEO as the single ordinary composer; preserve worker chat only in explicit advanced/legacy mode. Recommended.
2. Use six broad departments with capability tags and no compulsory department heads. Recommended.
3. Allow opt-in bounded auto-provisioning only after eligibility and access-policy gates are verified. Recommended.
4. Campus overview + intimate HD-2D detail, no founder avatar. Recommended.
5. Hide economy/XP from CEO mode, retain historical data and legacy recovery. Recommended.
6. Initial map and exact visual treatment should be reviewed as a small draft before new production art. Recommended.

The architectural north star stays the same: **a world where work happens, rather than a world where the user has to make work happen.**
