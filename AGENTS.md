# HappyMachines agent guide

## Project shape

- Consult `docs/repository-map.md` when a task needs cross-module orientation. Regenerate it after significant structural changes.

- `agent-inc-live/src/office.tsx` is the main HUD and panel composition.
- `agent-inc-live/src/components/ui/` contains the installed shadcn/Base UI source components. Reuse these before adding custom primitives.
- `agent-inc-live/src/shadcn.css` owns shadcn tokens and component defaults; `design-system.css` and the other `agent-inc-live/*.css` files own app layout. Prefer semantic tokens and small, scoped layout rules over global overrides.
- `agent-inc/game/` owns the office scene and simulation. Do not change the scene, assets, or simulation while working on HUD and drawer UI unless the request calls for it.
- For pixel-art assets and scene-art direction, follow `.agents/skills/happymachines-pixel-art/SKILL.md`. Production pixels must come from Pixel Lab or `pxl`; preserve approved assets, stage additions as review candidates, and record provenance. Do not hand-draw production sprites.
- `server/` owns provider adapters, repository/worktree policy, persistent room state, and HTTP/SSE. `AgentRuntimeEvent` in `server/types.ts` is the provider-neutral stream contract; `RoomController` in `server/room.ts` owns session and room orchestration.

## HappyMachines product orchestration

- These rules describe the in-app agent harness. They do not instruct the coding agent to spawn subagents. Manager-led team delegation is autonomous: managers can queue suitable follow-up work without a routine user approval step, within existing repository grants, team membership, concurrency limits, and safe scheduling. Keep user-authored meeting plans distinct; those may still require the user's confirmation.
- Make delegated work legible through ownership, queued reasons, progress, and outcomes in the conversation and team surfaces. Preserve each teammate's independent access checks and task history.

## Context and working style

- Load only the relevant files, sections, skill instructions and tests. The [orchestration proposal and checkpoint](docs/agent-harness-orchestration-proposal.md#execution-checkpoint) are optional references for roadmap, orchestration or release work. Consult or update the checkpoint only when that work affects it.
- Make routine changes directly. Delegate only genuinely independent work when the task/environment permits it and the benefit justifies overhead. Use focused searches, concise tool output and blocking waits for long-running processes; avoid repeated diagnostics or polling. Keep progress updates short.
- Follow the configured model and reasoning preferences. Reserve deeper reasoning for architecture, security and complex integration work.

## UI standards

- Treat HappyMachines as a calm, modern, technical, and quietly luxurious AI work environment. The pixel office makes the product human; work surfaces should feel precise, composed, and trustworthy, like a polished native coding app.
- Use shadcn and Base UI for accessible behavior and dependable primitives, not as a visual template. Build a distinct system through semantic colors, typography, spacing, surface depth, and clear action priority. Keep light and dark themes equally intentional; use the office's botanical greens as a restrained accent instead of default stark black/white or decorative glass everywhere.
- Follow the approved system colors, typography, and existing product direction unless the user explicitly requests a different design. Adapt component styling and variants as needed within that system; do not mistake default primitives for finished design.
- Finish controls and surfaces with intentional spacing, containment, hierarchy, and hover, focus, active, disabled, and responsive states. Avoid bare browser-default or unfinished-looking controls, including accordions. Preserve contrast, reduced motion, and keyboard behavior.
- Keep visual hierarchy consistent across the HUD, drawers, chat, work canvas, `/design`, and `/workbench`: align panel headers, use clear surface boundaries, keep secondary controls quiet, and give primary actions obvious weight. Avoid turning the office into a generic dashboard.
- Keep the office scene as the primary way to find and follow coworkers; make the chat, work canvas, and drawers feel as finished and dependable as current coding-agent apps.
- For drawers, use the shared Base UI drawer primitive. Keep app panels non-modal and do not override its inset, positioning, or rounding with edge-to-edge styles unless explicitly requested.
- Keep chat messages and tool traces grounded in events the provider actually emits. Do not invent hidden reasoning; show user-visible progress, tool names, and safe input/output summaries.
- Preserve keyboard access, accessible names, focus behavior, and responsive sizing when changing controls or panel layout.
- Keep repository read/edit access explicit. Worktree isolation is not a shell sandbox; do not weaken permission checks or describe it as one.

## Relevant local skills

- `vercel-react-best-practices` and `vercel-composition-patterns`: React implementation and component API reviews.
- `frontend-design`: use for UI design and visual polish, within the approved system and the user's explicit direction. Use `impeccable` for relevant polish work if it is actually available; do not assume it is installed.
- `web-design-guidelines`: accessibility, responsive behavior, and interaction review.
- `webapp-testing`: Playwright helpers for user-authorized browser checks; do not launch browser verification unless the user asks for it.
- `systematic-debugging` and `verification-before-completion`: trace UI/state issues to their source and verify claims with fresh evidence.
- `subagent-driven-development`: use only when the task and the active coding environment permit delegation.
- `happymachines-pixel-art`: load for sprite, animation, prop, effect, or scene-art work; it defines the approved pixel sources, style/scale rules, provenance, and review gate.

## Project commands

- This repo pins Node.js 22.23.1 and npm 10.9.8. Use the project `npm run` commands below; their launcher finds and selects the pinned runtime even when an IDE or parent shell has another Node active. Check it with `npm run node:check` before investigating a runtime mismatch. Do not start the server or Vite directly with a bare `node` command.
- Install the pinned Node release if it is missing (`nvm install` reads `.nvmrc`; asdf/mise, Volta, fnm, and nodenv installations are also recognized). Dependency installs reject a mismatched Node rather than producing confusing SDK errors later.
- Use verification proportional to risk. Prefer focused tests via `npm test -- tests/<file>.test.ts`; `npm run test:unit` is a small default smoke check. For docs/config-only edits, validate their format and inspect the diff.
- The [check profiles](docs/project-check-profiles.md) distinguish the quick smoke check from full review/release. Use typecheck, build and the full test suite for broad or risky changes as warranted, retaining relevant permission, persistence/recovery and orchestration coverage. Browser tests need an authorized environment and a specific visual or interaction reason.
- For an art-only batch, follow the pixel-art skill and `npm run world:validate`; use wider checks when renderer/application code changes.
- Run the server with a dedicated workspace directory: `npm run start -- --workspace ./sandbox --port 4173`.
