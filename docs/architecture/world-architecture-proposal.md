# HappyMachines — Data-driven world architecture

**Status:** Proposed RFC · **Audience:** Engineering / Codex implementation agent

## 1. Executive summary

Evolve HappyMachines into an extensible spatial operating environment for autonomous agents. Borrow the architectural principles of Stardew Valley's data-driven content system: sprite atlases, reusable object definitions, layered maps, character animation contracts, schedules, and state-driven machines. Adapt these principles to HappyMachines' HD-2D/WebGL presentation and multi-provider agent harness rather than recreating a traditional tile-based game.

The central thesis: **Stardew makes scripted characters appear alive; HappyMachines should make genuinely autonomous work legible through a living world.** The office is also a product stance: agent work should feel social, playful, and pleasant to follow, rather than turning the user into an operator watching a stream of sessions and tiny tool actions. Give the team room to coordinate, then use character activity, concise standups, and visible outcomes to make that autonomy understandable. Keep detailed task, trace, and review controls available when a person wants to investigate.

The desired outcome is a world in which adding a new character, room, piece of furniture, or visual activity is primarily content authoring, not renderer development or agent-harness modification.

### Shared workstation recipes checkpoint (2026-12-20)

Ten authored room files used to inline one of three workstation recipes and one identical floor-lamp recipe. These now live in `agent-inc/game/objects/catalog.json`; desk and lamp positions stay room-specific. Two lounge layouts repeated across seven rooms, one wall-sconce recipe repeated across five rooms, three wall-trim profiles repeated across all ten rooms, and two floor materials now use the same catalog and resolver. Three one-off lounge layouts and room-specific sconce palettes remain inline. `loadEnvironmentDefinition` resolves shared recipes before running the existing environment and asset validators; legacy room packs with inline objects remain supported. Other room prop recipes remain future work.

### Implementation progress

This document began as a proposal; implementation is now an incremental evolution of the existing engine. The current live-room bridge is split across `agent-inc-live/src/world-projection.ts` (saved room actors to workstation rows), `agent-inc-live/src/world-activity.ts` (observed task state to visual intent), and `agent-inc-live/src/live-world-simulation.ts` (positions, routes, presence, and frame movement). `agent-inc-live/src/office.tsx` owns the harness UI and coordinates those layers. The simulation has no provider or task-execution authority: if a visual destination is missing, it keeps the character at its last safe position rather than interrupting the harness. Existing environment definitions and pack validation remain the content source; this pass does not introduce a second renderer or replace the game scene.

## 2. Instructions for the implementation agent

Treat this as a proposed direction, not a description of the current repository. Before changing code:

1. Read AGENTS.md and repository documentation; identify renderer, asset loaders, scene definitions, animation logic, agent lifecycle, event transport, persistence, and existing tests.
2. Trace one real agent task from harness execution to its visible representation. Trace one existing character and one piece of furniture from asset loading to rendering.
3. Produce a gap analysis identifying which capabilities already exist, which require extension, and which are absent. Cite actual file paths and symbols.
4. Map the proposed modules and interfaces to existing conventions. Preserve working abstractions and avoid parallel systems.
5. Propose a small vertical slice with migration steps and tests. Implement incrementally, beginning with that slice; do not undertake a wholesale rewrite.
6. Run existing checks and document tradeoffs, regressions, and deferred work. Do not claim implementation success without verification.

All names, directory paths, event types, and data structures below are illustrative. Use the existing language, libraries, units and conventions where possible. Do not add dependencies without a concrete need.

## 3. Goals and non-goals

### Goals

- Separate content definitions, runtime world state, simulation, and rendering.
- Standardize sprite and animation ingestion, including AI-generated assets.
- Support reusable spatial objects with collision footprints and interaction anchors.
- Translate real agent activity into meaningful visible behavior.
- Keep work execution independent from frame rate, navigation, and rendering availability.
- Make rooms and characters interchangeable without changes to the harness.
- Establish a foundation for future visual authoring tools and environment packs.

### Non-goals

- Copying Stardew Valley's artwork, proprietary code, or exact gameplay mechanics.
- Replacing the existing WebGL renderer, agent orchestration, or model-provider integrations simply to match this proposal.
- Building a full game engine, economy, RPG system, or multiplayer architecture in the initial iteration.
- Making LLMs issue frame-by-frame animation or navigation commands.
- Building a full room editor or community marketplace before content contracts are proven.
- Making physical movement a prerequisite for actual task execution.

## 4. Reference architecture

Stardew Valley provides useful examples of content-driven design:

| Reference concept | HappyMachines adaptation |
|---|---|
| XNB textures and data assets | Source assets plus validated, versioned manifests |
| Character sprite sheets | Shared animation vocabulary and per-character frame mappings |
| Furniture definitions | Reusable semantic props with interaction slots |
| Layered tile maps | HD-2D scene definitions, geometry, navigation and lighting |
| NPC schedules | Event-driven activity projection and optional ambient routines |
| Machine definitions | Stateful equipment driven by genuine execution events |
| Modding ecosystem | Future independently authored environment packs |

Do not adopt Stardew's XNB format or fixed pixel dimensions. Its separation of concerns is the valuable part. HappyMachines should retain its existing camera, visual identity, perspective and rendering approach.

```mermaid
flowchart TD
  H[Agent harness / providers] --> E[Normalized lifecycle events]
  E --> P[Activity projection and policy]
  P --> W[World simulation / runtime state]
  C[Content registry] --> W
  C --> R[HD-2D renderer]
  W --> R
  R --> U[Spatial UI]
  U --> I[Explicit user intent]
  I --> H
```

### Architectural boundaries

**Harness:** Authoritative source for task state, tool calls, approvals, errors and artifacts. Provider-specific details stay here or in existing adapters.

**Activity projection:** Translates normalized execution state into visual intentions, such as working, researching, waiting or collaborating. It must not invent successful work or mutate execution status.

**World simulation:** Resolves visual intentions into positions, paths, reservations, interaction slots and animation state. Owns spatial state, not agent intelligence.

**Content registry:** Loads immutable definitions of characters, animations, objects, environments and effects. Validates references and resolves asset identifiers.

**Renderer:** Consumes scene definitions and world snapshots, renders geometry and sprites, interpolates movement and applies lighting/effects. Does not decide task semantics.

**UI intent boundary:** User actions such as approving a tool call or assigning work go through existing authorized harness APIs. Clicking a visual prop is not implicit authorization.

## 5. Content model and asset pipeline

Suggested logical layout (adapt to existing repository):

```text
content/
  characters/
    engineer/character.json
    engineer/sprites.png
  objects/
    workstation.json
    bookshelf.json
    conference-table.json
  atlases/
    office-props.png
    office-props.json
  environments/
    studio.json
  activities/
    activity-mappings.json
  effects/
    completion.json
  schemas/
```

Separate authoring assets from runtime artifacts if a build step is useful. Reuse existing texture loaders and bundler conventions. Prefer stable namespaced identifiers over file paths and atlas indices in scene content. Add `schemaVersion` to manifests, explicit defaults, deterministic loading, and reference validation.

### 5.1 Characters and animation contracts

Define a common semantic vocabulary: idle, walk, sit, type, read, think, talk, celebrate, sleep. Not all characters need every animation. A documented fallback chain is required, e.g. `type -> sit -> idle`. Do not imply success or failure merely because a fallback is used.

```ts
type Direction = 'north' | 'south' | 'east' | 'west';
type AnimationClip = {
  frames: string[]; // named atlas regions
  fps: number;
  loop: boolean;
};
type CharacterDefinition = {
  schemaVersion: 1;
  id: string;
  atlasId: string;
  pivot: [number, number]; // normalized foot anchor
  worldHeight: number;
  animations: Record<string, Partial<Record<Direction, AnimationClip>>>;
  defaultAnimation: string;
};
```

A character's identity, model provider, persona and task history should not be coupled to its visual asset. An agent instance references a character definition and can change appearance independently.

For AI-generated sprites, standardize frame dimensions, camera angle, scale, foot placement, padding, transparency, direction order and animation naming. Build a validator for atlas bounds, missing references, duplicate IDs, invalid frame durations, and required fallback clips. Provide a contact-sheet preview to manually catch inconsistent proportions, lighting and pose drift that automated validation cannot reliably detect. Preserve crisp pixel sampling using the current renderer's texture conventions; prevent atlas bleeding with appropriate padding. Mirroring directions is optional and only safe for visually symmetric assets.

### 5.2 Reusable semantic objects

Objects should have independent visual, spatial and interaction definitions. A large image may occupy a small floor footprint; a chair's sitting anchor may differ from its collision boundary. Treat furniture rotations as transforms with matching visual variants where needed.

```ts
type Vec3 = [number, number, number];
type InteractionSlot = {
  id: string;
  capability: string; // presentation capability, not execution permission
  approach: Vec3;     // local-space walkable destination
  pose: Vec3;         // final visual anchor
  facing: Direction;
  animation: string;
  capacity: number;
};
type ObjectDefinition = {
  schemaVersion: 1;
  id: string;
  visual: { assetId: string; kind: 'sprite' | 'mesh' };
  footprint: { width: number; depth: number; blocking: boolean };
  slots: InteractionSlot[];
  tags: string[];
};
```

Example (coordinates illustrative; use existing world units):

```json
{
  "schemaVersion": 1,
  "id": "office:workstation",
  "visual": { "assetId": "office:desk-01", "kind": "sprite" },
  "footprint": { "width": 2, "depth": 1, "blocking": true },
  "slots": [{
    "id": "seat",
    "capability": "visual:work",
    "approach": [0, 0, 1.5],
    "pose": [0, 0, 0.8],
    "facing": "north",
    "animation": "type",
    "capacity": 1
  }],
  "tags": ["office", "workstation"]
}
```

An environment contains instances of definitions. Instance IDs, transforms, occupancy and transient state are separate from shared definitions. Transform local slots and footprints into world space using the instance transform.

Potential objects:

| Object | Visual affordance |
|---|---|
| Workstation | Coding or general execution |
| Bookshelf / research terminal | Retrieval and research |
| Whiteboard | Planning, when observable |
| Conference table | Delegation and real collaboration |
| Inbox | Assigned tasks |
| Server rack | Active background tools |
| Printer | Newly created artifact |
| Couch / coffee machine | Clearly ambient idle activity |

Start with one workstation. Add objects only where the semantic meaning is clear and grounded in actual events.

### 5.3 Environment definitions

A scene is a composition of reusable assets and spatial metadata. Do not force every environment into a grid if the current renderer uses continuous coordinates.

```ts
type EnvironmentDefinition = {
  schemaVersion: 1;
  id: string;
  geometry: { assetId: string; position: Vec3 }[];
  objects: {
    id: string;
    definitionId: string;
    position: Vec3;
    rotationY: number;
  }[];
  spawnPoints: { id: string; position: Vec3 }[];
  navigation: { assetId?: string; mode: 'grid' | 'navmesh' };
  lightingPresetId?: string;
};
```

Logical layers: floor/terrain, structural geometry, props, navigation/obstacles, interaction anchors, dynamic entities, lighting/effects. These are authoring responsibilities, not necessarily separate rendering passes. Use actual depth and occlusion where supported. Maintain foot anchoring, consistent world scale, correct ordering for tall furniture, and appropriate shadows. Support debug overlays for footprints, navigation, slots and paths.

## 6. Agent events and visual activity projection

The agent harness remains authoritative. Reuse its current event protocol, adding a normalization adapter only if necessary. Suggested event envelope:

```ts
type ActivityEvent = {
  id: string;
  agentId: string;
  runId: string;
  type: string;
  occurredAt: string;
  sequence?: number; // only if reliably produced by the source
  toolCallId?: string;
  metadata?: Record<string, unknown>; // sanitized allowlist
};
```

Illustrative mapping:

| Actual signal | Visual intention | Optional environment response |
|---|---|---|
| Task assigned / run started | Working | Move toward available workstation |
| Retrieval tool started | Researching | Read at research terminal |
| Coding tool started | Executing | Typing at workstation |
| Delegation issued | Coordinating | Brief handoff indicator |
| Approval requested | Awaiting approval | Persistent actionable indicator |
| Tool completed | Continue current work | Equipment returns to idle if no active calls |
| Tool failed | Tool error | Local error feedback, not necessarily run failure |
| Artifact created | Artifact available | Printer or file indicator linked to real artifact |
| Run completed | Completed | Brief completion effect, then idle |
| Run failed / cancelled | Failed / cancelled | Distinct status, release reservation |

Only use a planning or thinking animation when there is an appropriate observed status; do not infer private chain-of-thought. Never use generated narration to fill gaps in actual execution telemetry.

### State reconciliation

Use the latest authoritative run state plus active tool-call identities to derive persistent visual activity. Individual tool completions must not mark an entire agent idle while other calls are still active. Separate persistent status from transient effects. Priority example: approval required > terminal run state > active work > ambient idle, scoped to the correct current run. If the harness permits multiple concurrent runs per agent, represent that explicitly rather than silently overwriting state.

Handle duplicate delivery, reconnects, out-of-order events, stale runs and missing signals. Use source sequencing when available and snapshot reconciliation when it is not. Do not rely on wall-clock timestamp ordering alone. On reconnect, hydrate current state before resuming incremental events; suppress replayed celebration effects. Show disconnected/stale state rather than falsely implying that an agent is idle or working.

## 7. World simulation and interaction resolution

Visual intentions express *what should be represented*, not how to navigate:

```ts
type VisualIntent = {
  agentId: string;
  runId?: string;
  activity: string;
  preferredCapability?: string;
  fallbackAnimation: string;
};
```

Resolver lifecycle: identify compatible slots -> choose reachable unoccupied slot -> reserve -> navigate to approach anchor -> transition to pose/animation -> release on interruption or completion.

Use the existing movement system if present. Otherwise start with a modest pathfinding implementation appropriate to the scene (e.g. grid A* for orthogonal rooms); defer complex steering or dynamic navmesh generation. Do not implement both navigation approaches prematurely.

Reservations must respect slot capacity, prevent double occupancy, and release on cancellation, agent removal, invalidated paths, timeout, scene change or superseded intent. If no slot is available, animate locally or use an available generic workstation. Actual execution continues unaffected. Use a generation token or equivalent cancellation mechanism so a late path result cannot revive an obsolete intention.

Visual movement should have bounded duration and be interruptible. For short tasks, avoid sending agents across the entire room: coalesce noisy events, favor current compatible positions and use in-place activity cues. For approvals and failures, surface status immediately regardless of movement. Optional ambient routines are low priority, interruptible, and must not appear to perform real work.

Simulation updates should be independent of rendering frequency, using an appropriate fixed timestep or elapsed-time approach. Renderer interpolation should not alter semantic state. Preserve accessibility and reduced-motion support; the non-spatial UI must expose all critical agent state and actions.

## 8. Stateful equipment and environment feedback

Model machine visuals as projections of runtime signals, not independent execution engines. Example: a workstation has `vacant`, `occupied`, `active`, and `attention` visual states. Occupancy derives from simulation reservations; activity derives from actual agent state. A server rack can aggregate active tool calls in the associated scope. Effects must resolve on terminal events and snapshot reconciliation.

Do not let ambient simulation fabricate task completions, artifacts, approvals or inter-agent messages. Clicking an artifact should open its existing real artifact view, subject to access controls. Clicking an approval marker should route to the actual approval UI, not bypass permission checks.

## 9. Persistence, security and performance

- Persist environment configuration and character assignments where useful; keep them distinct from authoritative task data. Derive occupancy, paths and transient effects on load rather than persisting stale reservations.
- Use existing durable harness state for task recovery. World simulation failure must not stop, duplicate, or restart a real run.
- Keep execution logs, credentials, tool arguments and sensitive output out of visual manifests and unneeded client telemetry. Scope events and objects to authorized users/workspaces using existing authorization.
- Treat custom content as untrusted data: validate schemas, constrain asset paths, limit texture sizes and entity counts, and reject executable scripts in content packs. Respect asset licenses.
- Reuse loaded textures/materials, cache definitions, avoid per-frame object allocation where practical, dispose resources on scene unload, and use atlas batching/instancing when supported and justified by measurement.
- Coalesce high-frequency activity events; never couple token streaming directly to animation frame changes.
- Establish a baseline from the current renderer. Measure frame time, memory, draw calls and event-to-visible-status latency at representative agent counts, then set budgets with the existing hardware targets in mind.

## 10. Incremental implementation plan

### Phase 0 — Audit and baseline

Deliver a repository-specific architecture map, current screenshots or scene captures if possible, existing test results, and a migration plan. Identify the smallest existing room, character, and real harness event suitable for the first slice.

### Phase 1 — Content contracts and first vertical slice (MVP)

Introduce validated character, object and environment definitions only where existing structures need extension. Migrate one existing character and workstation without visually redesigning the scene. Connect one real run lifecycle to the character's work/idle animation and a workstation slot; use existing movement if available. Provide fallback behavior, unit tests and a deterministic event fixture. Keep all other existing behavior intact.

### Phase 2 — Spatial interactions

Support multiple agents, slot reservations, reachable approach anchors, interruption and release. Add a second object capability, a second character using the same animation contract, and a second small environment using the same renderer. Add navigation and occupancy debug overlays.

### Phase 3 — Rich activity projection

Integrate tool-call activity, approval requests, cancellation, errors, delegation and artifact creation where actual events exist. Implement snapshot reconciliation, concurrent-call handling and stateful equipment. Add tests for reconnection and event replay.

### Phase 4 — Authoring and polish

Build sprite-sheet validation and contact-sheet preview tooling; add a content catalog, animation preview, environment validation and scene-authoring workflow. Consider a visual room editor only after definitions and spatial contracts are stable. Profile multi-agent scenes and improve asset loading, animation and rendering as needed.

### Phase 5 — Future extensibility (not an MVP commitment)

User-customizable rooms, content packs, additional character sets, persistent office layouts, richer group interactions and optional ambient routines. Evaluate a Tiled or custom editor export adapter if it solves a demonstrated authoring bottleneck; avoid requiring the runtime to depend on a specific editor format.

## 11. Acceptance criteria and test matrix

| Scenario | Expected outcome |
|---|---|
| Register second character with existing clips | No new renderer or harness logic required |
| Invalid asset or clip reference | Clear validation error; safe fallback where appropriate |
| Add reusable prop instance | Definition reused; independent transform and occupancy |
| Actual run begins | Visible work status derived from real event/state |
| Two agents target capacity-one seat | At most one occupant; other agent uses fallback or alternate slot |
| Path blocked or no workstation available | Run continues; agent has truthful local status |
| Short task completes during movement | Obsolete movement is cancelled or safely redirected |
| Multiple tool calls overlap | Finishing one does not falsely indicate idle |
| Approval requested mid-navigation | Approval appears immediately and routes through existing UI |
| Duplicate/late events or reconnect | No duplicate effect, stale status resurrection or execution |
| Scene reload during task | Task continues; world reconstructs current status |
| Rendering disabled or reduced motion | Harness remains functional and critical status accessible |
| Existing environment migrated | Visual and behavioral parity except intentional changes |

Use unit tests for manifests, transforms, reducers and reservation logic; integration tests for event-to-world projection; deterministic fixtures for concurrent calls and reconnects; visual regression checks or manual screenshots for layering and sprite alignment. Verify actual real-harness integration separately from mocked fixtures.

## 12. Open decisions to resolve during audit

- Current scene representation and coordinate conventions; grid versus continuous navigation.
- Existing event ordering, snapshots and per-agent concurrency semantics.
- Current animation and asset-loading abstractions; whether manifests already exist.
- Whether simulation belongs client-side or in an existing shared runtime; use client-side projection by default if purely cosmetic, and revisit for shared/persistent worlds.
- Scope of persistence and customization; local versus workspace-wide preferences.
- Asset authoring resolution, atlas packing, fallback policy and target rendering budgets.

These decisions are intentionally not prescribed without inspecting the implementation.

## 13. Reference reading

- Stardew content extraction: https://stardewvalleywiki.com/Modding:Editing_XNB_files
- Layered maps: https://stardewvalleywiki.com/Modding:Maps
- NPC data: https://stardewvalleywiki.com/Modding:NPC_data
- NPC schedules: https://stardewvalleywiki.com/Modding:Schedule_data
- Furniture: https://stardewvalleywiki.com/Modding:Furniture
- Machines: https://stardewvalleywiki.com/Modding:Machines
- XNB unpacking reference: https://github.com/Pathoschild/StardewXnbHack
- Optional environment authoring reference: https://www.mapeditor.org/

These are starting points from prior discussion, not dependencies or newly audited references. Study owned game files privately if available; do not ship extracted sprites, proprietary data or code. Produce original or appropriately licensed assets.

## 14. Definition of success

HappyMachines should be able to add a new office, character or workstation through content definitions and assets, while the same harness and world runtime continue to operate. A user should be able to understand meaningful real agent activity through spatial behavior, without sacrificing the accuracy, responsiveness or controls of the conventional interface.

**First implementation target:** one real agent, one existing room, one reusable workstation, one validated animation contract, and one reliable event-to-activity loop. Prove the architectural seam before expanding the world.
