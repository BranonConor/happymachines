---
name: happymachines-engineering
description: Use when changing HappyMachines HUD, chat, code review canvas, provider streaming, repository access, or agent orchestration. Gives the project-specific architecture and invariants.
---

# HappyMachines Engineering

For UI work, use the approved system colors and typography and finish surfaces with clear hierarchy, spacing, containment, responsive layouts, and accessible hover, focus, active, and disabled states. Adapt local components rather than leaving bare browser-default controls. Follow explicit user design direction; use `frontend-design` and, when available, `impeccable` for relevant visual work.

## Start with the right layer

- Main client composition: `agent-inc-live/src/office.tsx`.
- Client chat and streamed message rendering: `agent-inc-live/src/conversation-transcript.tsx`, with transcript state in `streamed-message-store.ts` and shadcn Message, Bubble, Trace, and Message Scroller primitives under `src/components/ui/`.
- shadcn/Base UI primitives are copied source code, not a hosted widget library. Check `components.json` and the corresponding source under `src/components/ui/` before changing control behavior.
- UI tokens live in `src/shadcn.css`; application layout is in `design-system.css`, `live.css`, and the focused feature stylesheets. Avoid broad selectors and late `!important` patches; find the older conflicting rule and remove or narrow it.
- The world renderer and game simulation live in `agent-inc/game/` and `agent-inc-live/src/room.ts`. Leave these alone for HUD-only work.

## Agent runtime and orchestration

- Provider implementations in `server/claude.ts`, `server/codex.ts`, and `server/sdk.ts` normalize SDK events into `AgentRuntimeEvent` (`server/types.ts`). `server/room.ts` owns sessions, persisted room state, chat history, meetings, permission requests, and worktree assignments. `server/main.ts` exposes the local HTTP and SSE interface.
- Keep provider-specific shapes inside adapters. Add or update the neutral event contract before wiring new stream data into the client.
- Treat provider text, tool calls, completion, and failures as observable events. Never claim access to private chain-of-thought. Trace UI should present actual tool activity and concise, safe summaries rather than generic fabricated commands.
- Persistent agents should keep their identity and conversation while each task/run records its own repository, branch/worktree, state, and output. Do not conflate persona, chat session, assignment, and execution run.
- Repository grants remain the source of truth for read/edit access. Isolate edits in a worktree, validate repository and branch identity on resume, and keep the existing permission checks intact.
- Long-running work must have explicit state transitions, cancellation, surfaced errors, and recoverable progress. Avoid relying on transient component state as the only record of agent activity.

## UI implementation

- Reuse local shadcn/Base UI primitives for dependable behavior. Adapt their styles or variants for the approved product design rather than treating defaults as a visual mandate; preserve accessibility and avoid unrelated redesign.
- Shared drawers use `@base-ui/react/drawer` through `src/components/ui/drawer.tsx`. The app HUD drawers are intentionally non-modal: preserve `modal={false}`, the drawer's inset, and its rounded shell. Put app content inside `DrawerContent`; scope necessary sizing to the popup.
- Keep agent messages as separate message rows while grouping consecutive same-speaker turns for a single author/avatar label. Keep the composer anchored to the bottom of the panel and the transcript as the flexible scroll region.
- Keep code review diffs in the code canvas, with branch selection and file navigation attached to that canvas rather than agent settings.
- Use theme tokens for colors and the established branded monospace only for panel titles. Avoid changing fonts or colors globally.

## Verification

- Use `npm run typecheck` and `npm run build` for requested code verification. Run the test suite when the task or repository workflow calls for it.
- For UI changes, inspect the actual running local app at a normal and narrow viewport when possible; a successful compile alone will not catch clipping, alignment, focus, or drawer geometry regressions.
