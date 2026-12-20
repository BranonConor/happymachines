# HappyMachines product direction

## North star

HappyMachines is a small, legible office for doing real work with persistent AI coworkers. The office scene is the primary navigation surface: people have desks, their computers open their work, and conversations keep the relationship and context continuous. The scene should make work feel present and approachable without turning the product into a game that hides what the agent is doing.

The user speaks in outcomes. HappyMachines carries the operational burden: choosing a capable agent, routing work, managing sessions and branches, and presenting the result with enough evidence to trust it. Lists and settings exist where they are useful, but they are supporting views around the office rather than the product's organizing metaphor.

## Experience principles

- **People first, machinery second.** Persistent agents have names, a recognizable presence, a desk, and a continuing conversation. Branches, sessions, worktrees, and provider mechanics stay available in the computer/work view when useful, not as required concepts in the main flow.
- **The room is useful navigation.** A computer opens that agent's work; a desk changes who sits there. Hover and focus explain scene affordances, while the Agents panel provides an accessible, searchable alternative.
- **Chat starts the work.** The user describes the outcome in the conversation. The agent can clarify when blocked, then proceeds under the Read or Edit repository capability already granted.
- **Work has a visible home.** The computer view is a resizable workspace for code, preview, terminal, and run evidence. Code changes, branch identity, and pull requests belong together there.
- **Progress is grounded.** The conversation remains human-readable. A compact trace shows real tool activity, safe summaries, and status; it never fabricates hidden reasoning or generic tool claims.
- **Autonomy stays understandable.** The harness handles ordinary setup and recovery. A manager may freely delegate useful follow-up work to its team within the user's existing access and capacity settings; routine delegation does not wait for user approval. Users see clear status, blockers, and consequential choices instead of a parade of technical prompts.
- **The scene earns its pixels.** Character animation and small ambient reactions reflect meaningful states—arriving, focused work, interruption, completion—without making the user wait or obscuring controls.
- **Polish comes from consistency.** Use the installed shadcn components, predictable spacing, stable panel geometry, and restrained motion. Keep the pixel-art office visually distinct from the clean work surfaces inside the computer.

## Office visual direction

Build on the renderer we already have: layered 3D room geometry with crisp, camera-facing pixel sprites. The Stardew Valley references point to a useful treatment—upright façades, contact shadows that ground people and furniture, warm directional light, restrained bloom and light shafts, and a shallow focus that keeps the active work area clear. Keep sprite pixels at a stable scale with nearest-neighbor sampling; any soft focus should come from depth and should leave the selected coworker and their desk readable. Coworkers use cached normal maps per animation frame, and room props use the same pixel-safe lighting treatment, so directional light can add shape without smoothing the art. Add future effects as optional renderer treatments that work with original HappyMachines rooms and assets, not as copied maps, sprites, or proprietary mod files. See the [SpriteCook billboard guide](https://www.spritecook.ai/blog/hd-2d-2-5d-pixel-art-billboard-sprites), the [Dynamic Shader mod](https://www.nexusmods.com/stardewvalley/mods/40775), and the [visual reference post](https://x.com/harriscainee/status/2130562396842492299?s=42).

## The core loop

1. The user adds or returns to a coworker from the office.
2. A new coworker gets a name, a working style, and an open desk immediately; session startup happens only when the user submits the setup.
3. The user describes work in chat. The agent responds conversationally while the trace records real activity.
4. The computer view becomes available as soon as useful work context exists and follows the agent's active task/branch by default.
5. The user inspects the diff, preview, verification, and pull request in the computer view, then continues the conversation or starts another task.

## Product shape

### Office

Keep the room visually calm and recognizable. Use the HUD for the few global actions people need, the Agents drawer as an accessible roster, and in-world computers/desks for direct navigation. Avoid duplicating scene affordances with floating buttons on every piece of furniture. New sprites and props should communicate a useful state or interaction, not decorate around unclear flows.

### Coworker conversation

Keep one durable conversation per agent, with messages grouped by speaker and compact spacing. The agent's name and avatar establish who is speaking; progress details live in a trace aligned with the messages. The trace should summarize the task, changed files, check result, and team status, while routine tool calls and step-by-step history stay behind an optional details disclosure. Show errors and interruptions directly when they need the user's attention. Composer, stop action, and message copy behavior should remain stable as the work area resizes.

### Agent computer

Treat this as a workspace window attached to the coworker, not a second app-wide drawer. It should open from the computer affordance, remember a sensible user-selected width, and default to giving the work artifact most of the space. Start with code review; add preview and command history only when the runtime can provide dependable, task-scoped content. Branch selection should be short and readable, with the active task branch selected by default.

### Work orchestration

The manager/harness owns the lifecycle described in [the orchestration proposal](agent-harness-orchestration-proposal.md): durable task identity, isolated run attempts, real event history, recovery, verification, and delivery. Manager-led delegation is automatic within existing repository grants, team capacity, and scheduling rules; user-created meeting handoffs may still ask the user to confirm their plan. Parallel work should be based on task dependencies and conflict awareness, not a fixed swarm of agents. The current team surface explains queued work, blockers, results, reviews, nested delegation, and manager recaps. Local checks cover restart/reconnect recovery, at-most-once linked revisions, and conflict-aware scheduling. Next, make one manager-led delivery feel complete from assignment through result review and recovery in a real signed-in provider/GitHub run; until that access is available, keep improving the local flow without repeating blocked external checks.

## Delivery sequence

1. **Remove friction in the coworker loop.** Make first-time setup immediate; assign open desks automatically; preserve identity and guidance into the initial session. Keep errors in the setup surface so a transient startup failure does not discard the user's draft.
2. **Make the computer trustworthy.** Give every visible diff a stable task/run/branch identity, keep it refreshing during work, and show meaningful empty, loading, stale, and failure states. Preserve a deliberate default split and remembered resize.
3. **Make activity durable.** Persist provider-neutral run events and cursors; reconnect without losing progress; make stop, retry, and resume safe and explicit.
4. **Add outcome evidence.** Attach verification results, checkpoints, changed files, and pull request links to the run and show them beside the diff.
5. **Make the manager and team dependable.** The manager can delegate independent follow-up work automatically. Keep ownership, dependencies, queued reasons, results, and handoff visible in the same task; improve safe parallel scheduling and recovery as the team scales.
6. **Grow scene expression carefully.** Add only a few purposeful animations and props after the state model is dependable. Stage new art as review candidates and retain provenance; never replace approved sprites without approval.

## What to optimize for

- Time from clicking **Add agent** to seeing a useful configuration surface.
- Time from describing a task to the first trustworthy progress signal.
- Percentage of runs that survive refresh, server restart, and provider reconnect without losing identity or artifacts.
- Whether a user can explain what the agent changed and why from the diff, trace, and verification record.
- Whether an unfamiliar user can operate the office without knowing what a worktree or provider session is.

## Current implementation step

The current step on `feat/personified-agent-workspace` keeps setup in one place: users can name a coworker, set working guidance, and optionally choose a verified repository with Read or Edit access before creating the session. The first open desk is assigned automatically, and the guidance and repository policy persist with the persona. Each chat work turn now gets a durable task identity tied to its user message, agent assignment, repository, branch, and trace events. Task traces are stored with the task instead of relying on the capped live-agent trace; in addition, each task has a bounded sequenced history for lifecycle, workspace, and real tool events. The conversation shows a short task result after the request that started it and before the agent's response, with checks, handoffs, and the full event history grouped under one details control. The live trace shows at most the current action and the latest issue that needs attention; successful routine tool calls and old event history do not crowd the conversation. Final assistant replies are deduplicated within the current user turn, including ordinary conversational turns without a durable task, while the transcript also hides repeated back-to-back replies if they arrive through separate delivery paths. A server restart marks unfinished work interrupted and closes any unfinished trace events with that reason. The transcript attaches each task's actual trace and outcome to the request it belongs to, so the agent's latest response remains the newest chat item. When a task has a recorded branch, its trace can open that branch directly in the computer view. Failed, interrupted, and cancelled work can be explicitly run again as a new attempt in the same durable run group; each attempt retains its own message, trace, outcome, and link to the attempt it followed. Chat send and stop request IDs make repeated actions idempotent, and EventSource reconnects restore the latest in-flight assistant response. Code-oriented requests from an Edit-enabled coworker open the computer view as work begins. Runtime adapters pass real command and file-tool inputs into the trace, so progress can say what the agent is doing instead of showing a generic tool label.

The first world-content boundary is `agent-inc/game/environment-content.ts`: the live office has a typed, versioned definition for room bounds, live wall fixtures, desk positions, a desk/chair/computer workstation, divider and aisle, coffee station, and lounge seats. The renderer's layout exports, workstation interaction kinds, wall fixtures, desk/chair/computer placements, and the small game-mode desk list consume that definition, preserving the existing coordinates and visible scene. The content validator rejects invalid room bounds, out-of-bounds wall fixtures, duplicate/non-finite desk positions, invalid object sizes/offsets, and incomplete workstation, lounge, or divider definitions. `agent-inc/game/character-content.ts` defines the existing coworker sprite frame and render contract, idle motion values, and deterministic pose selection; the renderer consumes it without changing task state. `agent-inc-live/src/world-activity.ts` converts provider-neutral actor snapshots and durable task/trace metadata into presentation-only workstation intent. It classifies structured tool names and verification outcomes into authored activity cues; it never displays reasoning, commands, or raw tool summaries in the scene. A task remains authoritative when local actor status briefly lags, while offline and explicit permission-blocked states retain priority. Neither definition nor projection can block agent execution. This is deliberately a content extraction, not a renderer replacement. The repository-specific audit and the supplied architecture proposal are in `docs/architecture/`.

Verification events now recognize actual completed/failed/blocked outcomes from supported verification commands reported by the provider tool result. They are attached to the task trace and durable task history; ordinary command completion is not treated as proof unless the command is recognizable as a check. `agent-inc-live/src/world-projection.ts` makes the room-to-world presentation adapter explicit: it maps a saved harness snapshot into one visual slot per authored workstation, keyed by stable workstation ID, with transient task cues and no write-back to agent state. Numeric desk slots remain the saved compatibility boundary because seating persists when people switch environments; this adapter maps those logical slots to each selected room's workstation IDs and includes empty slots so the renderer clears old characters after seating changes. The world never delays or changes agent work.
