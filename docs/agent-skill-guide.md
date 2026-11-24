# Agent skill guide

Skills are a task-time reference library, not a prompt bundle to load wholesale. Start with the project engineering skill, then add only the references that match the change. The project rules and the user's current request take priority when an external skill's generic advice conflicts with them.

## Keep these installed

| Skill | Load when | Project-specific boundary |
| --- | --- | --- |
| `happymachines-engineering` | Any HappyMachines code, UI, runtime, repository, or harness work. | Source of truth for architecture and product invariants. |
| `shadcn` | Composing or changing shadcn components and design tokens. | Use actual local primitives and default variants first. |
| `vercel-react-best-practices` | Editing React components, especially several components or stateful UI. | Run the review checklist after the implementation; do not let generic optimization rewrite stable project structure. |
| `vercel-composition-patterns` | Designing reusable component APIs or compound interactions. | Apply when composition complexity calls for it; not a reason to wrap every component. |
| `frontend-design` | The user asks for a visual design pass or a new UI composition. | Keep the app's explicit shadcn-first visual direction and leave the scene alone unless asked. |
| `web-design-guidelines` | Reviewing accessibility, responsive behavior, or interaction polish. | Review the requested surface, not the entire application unless asked. |
| `systematic-debugging` | A bug, regression, or inconsistent UI behavior needs diagnosis. | Identify the active and legacy rule/source before changing it. |
| `verification-before-completion` | Before reporting a code task complete. | Verify the actual requested outcome and state any unrelated existing failures. |
| `webapp-testing` | The user asks for tests, or a task explicitly requires browser-level test coverage. | Follow repository instructions; do not add or run tests unless asked. |
| `happymachines-pixel-art` | Any sprite, animation, prop, VFX, atlas, or scene-art direction work. | Use Pixel Lab for posed characters/clips and pxl for props/effects. Do not overwrite approved assets; stage review candidates with provenance. |
| `subagent-driven-development` | A task is explicitly delegated or parallel work is authorized and allowed. | Follow the active collaboration instructions; do not spawn agents by default. |

## Minimal loading sets

- **UI change:** project skill + shadcn; add React best practices for multi-component changes, and web guidelines when reviewing interaction/accessibility.
- **Bug fix:** project skill + systematic debugging; add React best practices for React-specific changes; verify the fix before reporting.
- **Harness/runtime:** project skill + the provider/event architecture references; add systematic debugging and verification as needed.
- **New visual direction:** frontend-design + shadcn, with explicit app and user constraints carried forward.
- **Pixel art or scene assets:** happymachines-pixel-art + happymachines-engineering; read the manifest, approved style anchors, and scale contract before producing anything. Pixel Lab generation requires a balance check, and generated assets remain review candidates until the user approves them.

The current install retains the prior React, design, debugging, composition, and verification skills because they address different stages of work. They should be loaded selectively using the sets above rather than all at once.

## UI component system

Use the local shadcn components and their default variants for buttons, icon buttons, selects, menus, popovers, dialogs, drawers, and form controls. Keep product layout and the light/dark color tokens, but avoid a second component library or global overrides that restyle shadcn primitives.
