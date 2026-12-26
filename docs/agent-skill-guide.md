# Agent skill guide

Skills are a task-time reference library, not a prompt bundle to load wholesale. Start with the project engineering skill, then add only the references that match the change. The project rules and the user's current request take priority when an external skill's generic advice conflicts with them.

## Keep these installed

| Skill | Load when | Project-specific boundary |
| --- | --- | --- |
| `happymachines-engineering` | Any HappyMachines code, UI, runtime, repository, or harness work. | Source of truth for architecture and product invariants. |
| `vercel-react-best-practices` | Editing React components, especially several components or stateful UI. | Run the review checklist after the implementation; do not let generic optimization rewrite stable project structure. |
| `vercel-composition-patterns` | Designing reusable component APIs or compound interactions. | Apply when composition complexity calls for it; not a reason to wrap every component. |
| `impeccable` | UI design, composition, or visual polish, when the Copilot app provides it. | The app-bundled skill is separate from the embedded adaptation; preserve product identity and explicit user direction. |
| `web-design-guidelines` | Reviewing accessibility, responsive behavior, or interaction polish. | Review the requested surface, not the entire application unless asked. |
| `systematic-debugging` | A bug, regression, or inconsistent UI behavior needs diagnosis. | Identify the active and legacy rule/source before changing it. |
| `verification-before-completion` | Before reporting a code task complete. | Verify the actual requested outcome and state any unrelated existing failures. |
| `webapp-testing` | An authorized browser check is useful. | Use isolated synthetic data and environments; never access existing previews, accounts, credentials or live data without explicit permission. |
| `happymachines-pixel-art` | Sprite, scene animation, prop, VFX, atlas, or scene-art work. | Use Pixel Lab for posed characters/clips and pxl for props/effects. Do not overwrite approved assets; stage review candidates with provenance. |
| `subagent-driven-development` | A task is explicitly delegated or parallel work is authorized and allowed. | Follow the active collaboration instructions; do not spawn agents by default. |

## Minimal loading sets

- **UI change:** project skill + app-bundled impeccable when available; embedded agents use the local adaptation. Add React best practices for React changes, and web guidelines when reviewing interaction/accessibility.
- **Bug fix:** project skill + systematic debugging; add React best practices for React-specific changes; verify the fix before reporting.
- **Harness/runtime:** project skill + the provider/event architecture references; add systematic debugging and verification as needed.
- **New visual direction:** impeccable, with explicit app and user constraints carried forward.
- **Pixel art or scene assets:** happymachines-pixel-art + happymachines-engineering; read the manifest, approved style anchors, and scale contract before producing anything. Pixel Lab generation requires a balance check, and generated assets remain review candidates until the user approves them.

The current install retains the prior React, design, debugging, composition, and verification skills because they address different stages of work. They should be loaded selectively using the sets above rather than all at once.

## UI component system

Use local shadcn/Base UI components for dependable accessible behavior, and adapt their styles or variants to the approved system where needed. Keep system colors, typography, and coherent light/dark themes; use intentional spacing, containment, hierarchy, and interactive states rather than leaving controls visually unfinished. Preserve the user's explicit design direction and avoid unrelated global overrides.

For substantive design work, establish intent and a task/state map, implement one representative vertical slice, then use an authorized isolated synthetic preview at normal and narrow sizes where feasible. Make one bounded critique/fix pass, perform proportionate accessibility and functional checks, and extract only genuine patterns. Tiny fixes need not follow the full workflow. A comparison of alternatives is optional future evaluation after the user selects a surface; do not initiate one by default.

The in-app loader selects task-matched guidance from the authorized repository and includes bounded, labeled content. The design adaptation is `docs/embedded-design-guidance/README.md`; it is not an executable skill. For edit worktrees, selected skills may be truncated and workers are told to read the complete files using authorized worktree tools. For read-only snapshots, the loader does not read hidden skills: it includes `docs/embedded-agent-guidance.md` and the public design adaptation when selected, and marks hidden skills unavailable. Public files can be inspected with the authorized repository research tool. It reports unavailable or truncated material rather than claiming it was loaded in full. Root and relevant nested guidance may also be excerpted. A bounded skill block is reserved even for a long user prompt, which can make the complete prompt exceed the normal context target; other context omissions remain visible. No scripts run and no additional access is granted.

Copilot app skill discovery is separate: an app-bundled or personal skill may be available to a Copilot session independently of this repository; availability and automatic invocation depend on that runtime. The embedded agent does not discover that installation. The attributed local adaptation is portable guidance, not the complete upstream skill, detector, playbooks or command suite.
