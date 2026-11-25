# HappyMachines data-driven world architecture audit

## Executive summary

HappyMachines already has the right ingredients for an architectural evolution: a provider-neutral agent event contract, a persisted orchestration layer, a live room projection, a Three.js renderer, layout helpers, sprite and asset registries, and a substantial authored asset library. The main gap is that the boundaries between those ingredients are informal. The renderer still owns much of the scene composition and interaction wiring, layout and prop choices are code constants, and the sprite registry only partially describes animation and semantic use.

The best next step is a small, data-driven vertical slice built on top of the existing engine: describe the current office’s agents, desks, workstation objects, and a few animations as validated content definitions; project existing live agent state into visual intents; and have the current renderer consume those definitions. Keep `RoomController` authoritative for work and persistence. The world should observe its state and never gate or delay agent execution. This establishes a foundation for additional environments without turning the current renderer into a new engine project.

This is an audit and implementation proposal, not a recommendation to replace the current scene, harness, or renderer.

## First implementation slice

This audit has moved from proposal into implementation on `feat/personified-agent-workspace`:

- `agent-inc/game/environment-content.ts` now defines a typed, versioned live-office content record for room bounds, all workstation positions, coffee, divider/aisle, and lounge seats. It validates bounds and unique finite workstation positions.
- The office content record now also owns live wall window centers, structural seams, sconces, and bookcase placements. The renderer consumes those positions directly, and validation rejects wall fixtures outside the room bounds. Their authored coordinates remain unchanged.
- The same content record describes the standard workstation's desk, chair, and computer using existing pixel asset IDs and names the chair/computer interaction targets. `agent-inc/game/world.ts` consumes the shared target kind and resolves interaction semantics from that definition.
- Workstation targets now declare explicit semantic affordances (`assign-desk` and `open-agent-computer`). Raycast results carry that affordance through the live UI boundary, including when the monitor's fallback art is replaced asynchronously. Existing hit surfaces and user actions remain the same; the environment content owns what each surface means.
- Workstation object offsets, rendered dimensions, and shadow behavior now live in the definition and are consumed by the Three.js workstation builder. The coordinates remain the same as before this extraction.
- Workstation grounding-shadow offsets, footprints, and opacity now live beside the corresponding authored objects and are validated as content. `world.ts` consumes these values to create the same existing shadows.
- Environment workstation asset references are checked against the registered pixel-asset catalog when the renderer is constructed, so a future content pack fails with an actionable object/asset error before rendering an incomplete workstation.
- `agent-inc/game/character-content.ts` defines and validates the existing coworker sprite frame, render anchor/size, facings, pose list, and idle motion values. The renderer consumes its character dimensions and a shared deterministic state-to-pose resolver; it does not change harness state.
- `agent-inc/game/live-layout.ts` projects its existing compatibility exports from that content record, and the small simulation mode reads its starting desks from the same source. Existing authored coordinates remain unchanged.
- `agent-inc-live/src/world-activity.ts` maps the current provider-neutral actor snapshot into presentation-only presence and workstation notice. The room-to-scene adapter consumes both to update the local simulation and monitor cues; it remains rebuildable from current state and has no path back into the execution harness.

Next architecture increment: continue extracting the remaining live environment placement and semantic object anchors/footprints into content, then extend workbench validation so contributors can inspect definitions alongside existing asset previews. A second environment should wait until the first environment content contract is complete and exercised.

## Existing architecture at a glance

```text
Provider adapters ── AgentRuntimeEvent ── RoomController ── persisted room/task state
                                                       │
                                                       ▼
                                               live room projection
                                                       │
                                                       ▼
                                Three.js world + current layout and asset helpers
```

The first two layers are already reasonably separated. The seam between the live projection and world renderer is where normalized presentation intents and data-driven content definitions should be introduced.

## Support matrix

| Proposal area | Current support | Assessment |
| --- | --- | --- |
| Provider-neutral harness lifecycle | `server/types.ts` defines `AgentRuntimeEvent`; adapters expose `LiveSession`; `server/room.ts` owns sessions, tasks, phases, traces, stop handling, and persistence. | **Strong foundation.** Keep this authoritative and provider-agnostic. |
| Durable activity history | `AgentTask`, `AgentTaskEvent`, and `AgentTraceStep` are persisted through room state; tasks can be marked interrupted after restart. | **Partial.** Events are useful for UI/history, but not yet a normalized presentation stream with explicit lifecycle semantics for the world. |
| Live agent projection | `agent-inc-live/src/room.ts` defines `Worker`, `Actor`, `Session`, and `roomActors`; `noticeActivityForActor` derives recent activity. | **Partial.** It maps live room state to scene-facing actors, but bundles work identity and display summaries without a separate visual-intent boundary. |
| World rendering | `agent-inc/game/world.ts` composes the Three.js scene, office geometry, objects, lighting, raycasting, agent rendering, and frame updates. | **Strong renderer, weakly data-driven.** Preserve it; gradually move definitions and configuration out of this large module. |
| Layout and environment content | `agent-inc/game/live-layout.ts` centralizes room constants, desk coordinates, lounge points, deterministic props, and a simple route helper. | **Partial.** Good extraction point, but current office layout is hard-coded and has no environment definition/manifest. |
| Character and prop registry | `agent-inc/game/asset-registry.ts` has typed asset IDs, categories, dimensions/builders, approved asset manifest loading, and texture generation. | **Partial.** Registry covers rendering assets but not complete character/object definitions, semantic interaction points, animation contracts, or schema validation. |
| Authored asset organization | `public/assets/hd2d/happymachines-assets/` contains an asset index, prompts/provenance notes, sprite categories, composites, and an atlas. | **Meaningful support.** Build on this organization; avoid duplicating asset files into a parallel catalog. |
| Animation | `agent-inc/game/animation.ts` interpolates positions. `asset-registry.ts` contains a fixed agent pose list; `world.ts` has additional inline animation/update logic. | **Partial.** There is no common clip/frame contract or reusable animation state machine. |
| Semantic object interaction | `world.ts` has raycasting and interaction callbacks for scene targets such as desks, chairs, computers, and agents. | **Partial.** Interaction exists but targets and behavior are wired directly in renderer code rather than described in object definitions. |
| Navigation, collision, reservations | `live-layout.ts` provides fixed points and `routeAroundDividers`; lounge spot assignment exists. | **Minimal.** No general collision footprint, reachable-space graph, or reservation service. Not needed for the first slice. |
| Independent world simulation | `agent-inc/game/simulation.ts` models game economy, requests, progress, persistence, and movement states. | **Exists for the game mode, not the live harness.** Keep this domain separate; do not make its local economy/session state authoritative for real agent execution. |
| Content validation and extensibility | TypeScript types and asset loaders exist, but no broad environment/character/object schema validation or content-only environment assembly. | **Missing.** Add lightweight validation at load boundaries before expanding content packs. |

## Mapping the proposed layers to this repository

### 1. Agent harness — retain as the source of truth

Relevant files:

- `server/types.ts`: `AgentRuntimeEvent`, `LiveSession`, `AgentTask`, task events and traces.
- `server/room.ts`: `RoomController`, task lifecycle, session subscriptions, state persistence, stop and recovery handling.
- Provider adapters in `server/` translate individual runtimes into the shared event contract.

This already provides the correct ownership boundary. Do not add world movement, asset availability, animation completion, or navigation success to task state transitions. A world-side failure must only affect presentation and scene interaction.

### 2. Normalized lifecycle events — make the existing contract the input

`AgentRuntimeEvent` is the natural source for a provider-independent projection. Keep provider payloads and sensitive execution details in the harness. The world projection should consume a deliberately small allowlist of lifecycle facts such as task started, assistant response, tool started/completed, blocked/permission, error, and task ended. It should not expose hidden model reasoning. For each event, preserve a stable event/task identity and timestamp where already available; avoid creating a second durable event log solely for animation.

### 3. Activity projection — add a small client-side adapter

`agent-inc-live/src/room.ts` already turns persisted/live state into `Actor` and `Worker` values. Evolve this seam to produce visual intents such as `at-workstation`, `walking-to-break`, `waiting`, `tool-active`, and `unavailable`, with optional safe display labels. Keep this projection deterministic and derived from harness state plus scene occupancy. It must be resilient to missing, stale, duplicated, or out-of-order events by rebuilding from the current room snapshot and treating event data as transient cues rather than truth.

The projection belongs between `roomActors` and `createWorld`; it should not live in `RoomController` and should not make the renderer parse provider events.

### 4. Content registry — extend rather than replace the existing asset registry

`agent-inc/game/asset-registry.ts` and `public/assets/hd2d/happymachines-assets/` are the right starting points. Keep the current `PIXEL_ASSET_REGISTRY` as the low-level mapping from known asset IDs to loaders/builders. Add higher-level definitions that compose those assets into useful concepts:

- character definition: visual identity, sprite asset references, supported clips/poses, scale and anchor;
- workstation definition: desk/chair/computer asset references, interaction anchors, footprint, and semantic role;
- object definition: visual asset, footprint, interaction point, and optional visual states;
- environment definition: background/room palette, layout ID or data, placed object IDs, and lighting preset.

Initially these definitions can be TypeScript constants validated by runtime helpers. Do not introduce a general plugin loader or user-authored JSON pack system in the first phase. Later, stable definitions can move to JSON without changing the renderer’s contract.

### 5. World simulation — keep it small and non-authoritative

There are two existing concepts with “simulation” in their names. `agent-inc/game/simulation.ts` is a standalone game-mode economy and agent progression system. `agent-inc-live/src/room.ts` is the live agent projection. Avoid merging them. For the live office, introduce only the minimum presentation state needed to assign actors to semantic slots, smooth movement, and select poses. Real work remains independent. `desk-behavior.ts` is a useful source of status-to-presence logic, but its time threshold should remain presentation policy, not harness lifecycle policy.

### 6. HD-2D presentation engine — preserve current renderer and extract gradually

`agent-inc/game/world.ts` owns the current Three.js implementation and is already the functioning presentation engine. `lighting.ts`, `hd2d-prop.ts`, `sprite-normalization.ts`, and `animation.ts` are reusable pieces. Keep the same camera, rendering approach, art direction, interaction feel, and scene identity. Refactor in small seams: environment construction, object placement, character presentation, and interaction registration. Do not rewrite the renderer or introduce a second graphics stack.

## Recommended first vertical slice

Make the existing office data-driven for one representative path:

1. Define one `office` environment using existing dimensions, lighting, furniture and asset IDs.
2. Define a workstation type with a desk, chair, computer, semantic interaction anchors and the existing desk coordinate data.
3. Define a character using existing avatar/sprite assets and one already-supported idle or working visual state.
4. Convert a real agent status transition into a visual intent, such as `thinking → tool-active`, and map that intent to the corresponding existing pose/indicator.
5. Recreate the office through the existing `createWorld` renderer from these definitions and compare its layout and interactions with the current fixed implementation.

This validates content shape, renderer integration, and harness isolation without requiring new environments, pathfinding, or an authoring tool.

## Phased migration

### Phase 0 — establish contracts and baseline

- Inventory current layout, assets, interaction targets, and live actor states in `world.ts`, `live-layout.ts`, `asset-registry.ts`, and `room.ts`.
- Record the existing office’s key positions, dimensions, lighting, and interaction behavior as a compatibility baseline.
- Choose a minimal definition format and validate required IDs, asset references, frame dimensions, and anchors at load time.

**Exit:** current office behavior is documented and new definition types have a clear owner and boundary.

### Phase 1 — data-driven characters and workstation slice

- Add higher-level character, object, workstation, and environment definitions alongside the existing asset registry.
- Move only current office placements and prop selection into a data definition, preserving the same positions and deterministic variations.
- Add an explicit animation-frame contract for assets used by the first character slice; support variable frame dimensions only if the current art requires them, with a clear anchor policy.
- Build these definitions using the existing scene primitives and renderer.

**Exit:** office renders with the same scene composition and working interactions from validated definitions; missing/invalid assets fail clearly without breaking agent work.

### Phase 2 — presentation projection and spatial semantics

- Add a small live activity projection from `Actor`/`Worker` state and normalized task events to visual intents.
- Describe object footprints and interaction anchors for current desks, chairs, and computers.
- Keep movement on existing fixed targets and route helpers; add collision or occupancy reservations only where current interactions require them.

**Exit:** reconnecting or refreshing reconstructs the correct visible state from the live room snapshot; duplicated/stale cues do not create duplicate actors or tasks; world failures never block work.

### Phase 3 — richer work feedback

- Add a few deterministic activity-to-animation mappings and environment feedback (for example, a tool-active computer state or a break destination).
- Use only safe, user-visible summaries already intended for activity displays; do not surface private chain-of-thought.
- Add interruption, error, and missing-session visuals while retaining the underlying harness status.

**Exit:** representative task lifecycle events are visible in the scene, and all visual states reconcile back to the harness snapshot after interruption/restart.

### Phase 4 — authoring and validation improvements

- Extend existing asset preview/workbench capabilities (`sprite-preview.ts`, `design-workbench.tsx`, `sprite-art-design.ts`) with validation reports and previews for new definitions.
- Validate frame size, anchor consistency, transparent bounds, references, and atlas metadata.
- Keep a review/approval workflow for generated or newly authored production art, consistent with repository asset policy.

**Exit:** contributors can preview and validate an asset/character/workstation definition before it reaches the live office.

### Phase 5 — additional environments

- Add a second environment as content using the same renderer contract, with reusable room/prop primitives and explicit theme/layout data.
- Only introduce asset-pack loading/versioning or environment-specific extensions when a second real environment demonstrates the need.

**Exit:** a distinct environment can be assembled without changing harness lifecycle code or adding environment-specific branches to the core renderer.

## Simplifications and risks

- **Avoid a “game engine rewrite.”** The existing Three.js world already renders and interacts well; extract data boundaries without replacing it.
- **Do not build generic pathfinding first.** Fixed workstation destinations and the existing `routeAroundDividers` cover the current product. Add collision maps and reservations only when furniture/layout changes make them necessary.
- **Keep the server free of presentation concerns.** The harness owns work truth; client projection owns visual interpretation. This preserves provider independence and testability.
- **Avoid a parallel asset catalog.** Extend the typed registry and existing `manifest.json`/asset-index workflow. Keep provenance and authored assets in their established folders.
- **Treat schemas as contracts, not as a goal.** Start with a few typed definitions plus runtime validation. Avoid building a schema migration framework or content plugin marketplace before there are multiple environments.
- **Keep stable state separate from animation cues.** Persist assignment, task status, and user-facing activity; derive transient movement/pose from a current snapshot and event stream. Reconnect must not depend on replaying every historical animation event.
- **Do not let visual reachability affect work.** If a workstation cannot be reached or an asset fails to load, the task continues and the actor can show a fallback state.
- **Preserve the visual baseline.** A data migration should not silently alter camera, geometry, lighting, sprite scale, or movement timing. Treat those as explicit content values and compare before/after.

## Acceptance criteria and verification matrix

| Area | Acceptance criteria |
| --- | --- |
| Harness isolation | Agent tasks start, stream, stop, recover, and persist identically regardless of world loading, movement, or rendering failures. |
| Provider neutrality | Activity projection consumes normalized lifecycle events and current room state, never provider-specific SDK payloads. |
| Reconciliation | Initial load and reconnect produce the correct actor/presence state from the latest snapshot; stale or duplicate event cues cannot corrupt it. |
| Content integrity | Invalid asset IDs, missing files, malformed frame metadata, or invalid anchors produce actionable diagnostics and safe renderer fallbacks. |
| Environment compatibility | The first data-driven office preserves the current camera, key geometry, desk positions, lighting, interaction targets, and character placement. |
| Animation contract | Character frames have defined dimensions/anchors and deterministic state-to-clip selection; interpolation remains presentation-only. |
| Interaction semantics | Desk, chair, and computer targets resolve through semantic object anchors and retain their current user-visible behavior. |
| Failure isolation | Failed navigation, missing asset, or rendering exception does not pause or fail the actual task. |
| Extensibility | A second environment can be added by definitions/assets after Phase 5 without provider or orchestration changes and without environment-specific core renderer branches. |

Implementation should add focused checks for definition validation, event-to-intent mapping, reconciliation, and compatibility of the office layout. These checks should test boundaries and deterministic data rather than snapshotting renderer internals wholesale.

## Repository reference map

| Responsibility | Current location |
| --- | --- |
| Provider-neutral runtime contracts | `server/types.ts` |
| Agent sessions, tasks, traces, persistence | `server/room.ts` |
| Provider adapters | `server/` |
| Live room/actor projection | `agent-inc-live/src/room.ts` |
| UI-to-world integration | `agent-inc-live/src/office.tsx` |
| Three.js scene construction and interactions | `agent-inc/game/world.ts` |
| Office dimensions, coordinates, deterministic props | `agent-inc/game/live-layout.ts` |
| Presence and idle behavior | `agent-inc/game/desk-behavior.ts` |
| Typed asset registry and approved sprite loader | `agent-inc/game/asset-registry.ts` |
| Existing asset content and provenance | `public/assets/hd2d/happymachines-assets/` |
| Sprite normalization, lighting, prop primitives | `agent-inc/game/sprite-normalization.ts`, `agent-inc/game/lighting.ts`, `agent-inc/game/hd2d-prop.ts` |
| Current position interpolation | `agent-inc/game/animation.ts` |
| Separate game-mode progression simulation | `agent-inc/game/simulation.ts` |
| Sprite preview/design tooling | `agent-inc/game/sprite-preview.ts`, `agent-inc/game/sprite-art-design.ts`, `agent-inc-live/src/design-workbench.tsx` |

