# HappyMachines agent guide

## Project shape

- `agent-inc-live/src/office.tsx` is the main HUD and panel composition.
- `agent-inc-live/src/components/ui/` contains the installed shadcn/Base UI source components. Reuse these before adding custom primitives.
- `agent-inc-live/src/shadcn.css` owns shadcn tokens and component defaults; `design-system.css` and the other `agent-inc-live/*.css` files own app layout. Prefer semantic tokens and small, scoped layout rules over global overrides.
- `agent-inc/game/` owns the office scene and simulation. Do not change the scene, assets, or simulation while working on HUD and drawer UI unless the request calls for it.
- For pixel-art assets and scene-art direction, follow `.agents/skills/happymachines-pixel-art/SKILL.md`. Production pixels must come from Pixel Lab or `pxl`; preserve approved assets, stage additions as review candidates, and record provenance. Do not hand-draw production sprites.
- `server/` owns provider adapters, repository/worktree policy, persistent room state, and HTTP/SSE. `AgentRuntimeEvent` in `server/types.ts` is the provider-neutral stream contract; `RoomController` in `server/room.ts` owns session and room orchestration.

## UI standards

- Keep shadcn component behavior and appearance as the starting point. Customize the light/dark semantic color tokens, then add only the layout needed to compose the office HUD.
- For drawers, use the shared Base UI drawer primitive. Keep app panels non-modal and do not override its inset, positioning, or rounding with edge-to-edge styles unless explicitly requested.
- Keep chat messages and tool traces grounded in events the provider actually emits. Do not invent hidden reasoning; show user-visible progress, tool names, and safe input/output summaries.
- Preserve keyboard access, accessible names, focus behavior, and responsive sizing when changing controls or panel layout.
- Keep repository read/edit access explicit. Worktree isolation is not a shell sandbox; do not weaken permission checks or describe it as one.

## Relevant local skills

- `shadcn`: component lookup, composition, and styling for this repo's `components.json` setup.
- `vercel-react-best-practices` and `vercel-composition-patterns`: React implementation and component API reviews.
- `web-design-guidelines` and `frontend-design`: accessibility and layout review; follow the product's shadcn-first direction when these conflict with visual experimentation.
- `systematic-debugging` and `verification-before-completion`: trace UI/state issues to their source and verify claims with fresh evidence.
- `subagent-driven-development`: use only when the task and the active coding environment permit delegation.
- `happymachines-pixel-art`: load for sprite, animation, prop, effect, or scene-art work; it defines the approved pixel sources, style/scale rules, provenance, and review gate.

## Project commands

- `npm run typecheck` checks TypeScript.
- `npm run build` builds the Vite UI into `dist/`.
- `npm test` runs the Node test suite when testing is requested.
- Run the server with a dedicated workspace directory: `npm run start -- --workspace ./sandbox --port 4173`.
