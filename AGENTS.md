# HappyMachines agent guide

## Project shape

- Read `docs/repository-map.md` for a concise orientation to the codebase and its ownership boundaries. Regenerate it with `npm run repo:map` after significant structural changes.

- `agent-inc-live/src/office.tsx` is the main HUD and panel composition.
- `agent-inc-live/src/components/ui/` contains the installed shadcn/Base UI source components. Reuse these before adding custom primitives.
- `agent-inc-live/src/shadcn.css` owns shadcn tokens and component defaults; `design-system.css` and the other `agent-inc-live/*.css` files own app layout. Prefer semantic tokens and small, scoped layout rules over global overrides.
- `agent-inc/game/` owns the office scene and simulation. Do not change the scene, assets, or simulation while working on HUD and drawer UI unless the request calls for it.
- For pixel-art assets and scene-art direction, follow `.agents/skills/happymachines-pixel-art/SKILL.md`. Production pixels must come from Pixel Lab or `pxl`; preserve approved assets, stage additions as review candidates, and record provenance. Do not hand-draw production sprites.
- `server/` owns provider adapters, repository/worktree policy, persistent room state, and HTTP/SSE. `AgentRuntimeEvent` in `server/types.ts` is the provider-neutral stream contract; `RoomController` in `server/room.ts` owns session and room orchestration.

## Orchestration standards

- Manager-led team delegation is autonomous: managers can queue suitable follow-up work without a routine user approval step, within existing repository grants, team membership, concurrency limits, and safe scheduling. Keep user-authored meeting plans distinct; those may still require the user's confirmation.
- Make delegated work legible through ownership, queued reasons, progress, and outcomes in the conversation and team surfaces. Preserve each teammate's independent access checks and task history.

## Buildout continuity

- Continue from the [execution checkpoint](docs/agent-harness-orchestration-proposal.md#execution-checkpoint). Keep it compact: progress, open decisions, next actions, and acceptance criteria. Update only when evidence or the critical path changes; record external checks in the release scenarios.
- Optimize completed objectives per token without lowering quality: preserve momentum and settled decisions, retrieve only needed context, and reuse evidence. Keep the execution checkpoint compact and update it only when progress, blockers, or next steps change. Make straightforward changes directly; use subagents only when independent work justifies the overhead, while keeping integration owned here. Validate acceptance criteria proportionally, record unavailable checks instead of repeating diagnostics, and move on when met. Keep updates short and plain.
- Prefer GPT-6.2 Sol at medium effort for routine changes and UI. Use Sol at high effort or an available Astra for coordination, persistence, and provider integration. Prefer the strongest available Astra at high or extra-high effort for architecture and security review. Use Luna or an efficient equivalent at low or medium effort for mechanical work, subject to the host's supported settings.

## UI standards

- Treat HappyMachines as a calm, modern, technical, and quietly luxurious AI work environment. The pixel office makes the product human; work surfaces should feel precise, composed, and trustworthy, like a polished native coding app.
- Use shadcn and Base UI for accessible behavior and dependable primitives, not as a visual template. Build a distinct system through semantic colors, typography, spacing, surface depth, and clear action priority. Keep light and dark themes equally intentional; use the office's botanical greens as a restrained accent instead of default stark black/white or decorative glass everywhere.
- Keep visual hierarchy consistent across the HUD, drawers, chat, work canvas, `/design`, and `/workbench`: align panel headers, use clear surface boundaries, keep secondary controls quiet, and give primary actions obvious weight. Avoid turning the office into a generic dashboard.
- Keep the office scene as the primary way to find and follow coworkers; make the chat, work canvas, and drawers feel as finished and dependable as current coding-agent apps.
- For drawers, use the shared Base UI drawer primitive. Keep app panels non-modal and do not override its inset, positioning, or rounding with edge-to-edge styles unless explicitly requested.
- Keep chat messages and tool traces grounded in events the provider actually emits. Do not invent hidden reasoning; show user-visible progress, tool names, and safe input/output summaries.
- Preserve keyboard access, accessible names, focus behavior, and responsive sizing when changing controls or panel layout.
- Keep repository read/edit access explicit. Worktree isolation is not a shell sandbox; do not weaken permission checks or describe it as one.

## Relevant local skills

- `shadcn`: component lookup, composition, and styling for this repo's `components.json` setup.
- `vercel-react-best-practices` and `vercel-composition-patterns`: React implementation and component API reviews.
- `web-design-guidelines` and `frontend-design`: accessibility and layout review; preserve HappyMachines' product-level visual direction while reusing shadcn/Base UI behavior.
- `webapp-testing`: Playwright helpers for user-authorized browser checks; do not launch browser verification unless the user asks for it.
- `systematic-debugging` and `verification-before-completion`: trace UI/state issues to their source and verify claims with fresh evidence.
- `subagent-driven-development`: use only when the task and the active coding environment permit delegation.
- `happymachines-pixel-art`: load for sprite, animation, prop, effect, or scene-art work; it defines the approved pixel sources, style/scale rules, provenance, and review gate.

## Project commands

- This repo pins Node.js 22.23.1 and npm 10.9.8. Use the project `npm run` commands below; their launcher finds and selects the pinned runtime even when an IDE or parent shell has another Node active. Check it with `npm run node:check` before investigating a runtime mismatch. Do not start the server or Vite directly with a bare `node` command.
- Install the pinned Node release if it is missing (`nvm install` reads `.nvmrc`; asdf/mise, Volta, fnm, and nodenv installations are also recognized). Dependency installs reject a mismatched Node rather than producing confusing SDK errors later.
- `npm run typecheck` checks TypeScript.
- `npm run build` builds the Vite UI into `dist/`.
- `npm test` runs the Node test suite when testing is requested.
- Run the server with a dedicated workspace directory: `npm run start -- --workspace ./sandbox --port 4173`.
