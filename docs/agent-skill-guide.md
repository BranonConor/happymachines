# Agent skill guide

Skills are a task-time reference library, not a prompt bundle to load wholesale. Start with the project engineering skill, then add only the references that match the change. The project rules and the user's current request take priority when an external skill's generic advice conflicts with them.

## Keep these installed

| Skill | Load when | Project-specific boundary |
| --- | --- | --- |
| `happymachines-engineering` | Any HappyMachines code, UI, runtime, repository, or harness work. | Source of truth for architecture and product invariants. |
| `vercel-react-best-practices` | Editing React components, especially several components or stateful UI. | Run the review checklist after the implementation; do not let generic optimization rewrite stable project structure. |
| `vercel-composition-patterns` | Designing reusable component APIs or compound interactions. | Apply when composition complexity calls for it; not a reason to wrap every component. |
| `frontend-design` | UI design, composition, or visual polish. | Apply within the approved product system and explicit user direction; leave the scene alone unless asked. |
| `web-design-guidelines` | Reviewing accessibility, responsive behavior, or interaction polish. | Review the requested surface, not the entire application unless asked. |
| `systematic-debugging` | A bug, regression, or inconsistent UI behavior needs diagnosis. | Identify the active and legacy rule/source before changing it. |
| `verification-before-completion` | Before reporting a code task complete. | Verify the actual requested outcome and state any unrelated existing failures. |
| `webapp-testing` | The user asks for tests, or a task explicitly requires browser-level test coverage. | Follow repository instructions; do not add or run tests unless asked. |
| `happymachines-pixel-art` | Any sprite, animation, prop, VFX, atlas, or scene-art direction work. | Use Pixel Lab for posed characters/clips and pxl for props/effects. Do not overwrite approved assets; stage review candidates with provenance. |
| `subagent-driven-development` | A task is explicitly delegated or parallel work is authorized and allowed. | Follow the active collaboration instructions; do not spawn agents by default. |

## Minimal loading sets

- **UI change:** project skill + frontend-design; add React best practices for React changes, and web guidelines when reviewing interaction/accessibility. Use `impeccable` for relevant polish work if it is available; it is not installed in this repository.
- **Bug fix:** project skill + systematic debugging; add React best practices for React-specific changes; verify the fix before reporting.
- **Harness/runtime:** project skill + the provider/event architecture references; add systematic debugging and verification as needed.
- **New visual direction:** frontend-design, with explicit app and user constraints carried forward.
- **Pixel art or scene assets:** happymachines-pixel-art + happymachines-engineering; read the manifest, approved style anchors, and scale contract before producing anything. Pixel Lab generation requires a balance check, and generated assets remain review candidates until the user approves them.

The current install retains the prior React, design, debugging, composition, and verification skills because they address different stages of work. They should be loaded selectively using the sets above rather than all at once.

## UI component system

Use local shadcn/Base UI components for dependable accessible behavior, and adapt their styles or variants to the approved system where needed. Keep system colors, typography, and coherent light/dark themes; use intentional spacing, containment, hierarchy, and interactive states rather than leaving controls visually unfinished. Preserve the user's explicit design direction and avoid unrelated global overrides.

The in-app task loader reads bounded excerpts of matching repository-local skills for edit worktrees, not every skill available to a provider. It prioritizes design guidance for UI tasks and considers `impeccable` when present at `.agents/skills/impeccable/SKILL.md` or, as a fallback, the Copilot installer path `.github/skills/impeccable/SKILL.md`; missing optional skills do not consume a slot. Other agent environments should use relevant skills available to them.
