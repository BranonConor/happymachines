# HappyMachines design system

HappyMachines pairs a restrained, precise control surface with the expressive pixel-art office simulation. The interface takes its personality from the exact `>_*` symbol and wordmark, Martian Mono typography, warm cream, and charcoal. Status colors communicate operational state; teal is retained only as a legacy token, not as a default accent.

## Brand assets

The horizontal logos and face SVGs in `public/brand/` are the supplied artwork. Use the matching light or dark horizontal logo in the HUD and face for standalone UI marks and the favicon. The face files preserve the original artwork from commit `20b1fc7`. Keep their aspect ratio and original fills. Do not add effects to the logo artwork.

| Asset | Use |
| --- | --- |
| `happymachines-horizontal-light.svg` | Wordmark on light surfaces |
| `happymachines-horizontal-dark.svg` | Wordmark on dark surfaces |
| `happymachines-face-light.svg` | Face on light surfaces |
| `happymachines-face-dark.svg` | Face on dark surfaces |

`happymachines-icon-light.svg` and `happymachines-icon-dark.svg` are the separate
legacy pixel badges used by the office world, not the modern face. The root
`favicon.svg` mirrors the light face for direct requests; the app selects the
light or dark face for its browser tab according to its theme.

The exact core fills from the supplied assets are charcoal `#25282A` and warm cream `#F8F3E5`. Supporting neutrals and semantic status colors are UI decisions, not additional logo colors.

## Foundations

`agent-inc-live/src/shadcn.css` defines the active semantic UI tokens; application layout lives in `agent-inc-live/design-system.css` and feature stylesheets. Avoid adding new component-specific color literals when a semantic token is appropriate.

The Overview drawer is the first scoped visual anchor: a quiet white surface and soft botanical-neutral summary in light mode, with charcoal `#25282A` and a lifted botanical-neutral summary in dark mode. Its `--hm-anchor-*` tokens are intentionally separate from shared shadcn colors, so other panels retain their current theme semantics. Text and borders use paired roles; status, error, disabled, and focus states continue to use existing accessible controls. Keep the drawer floating and its content left-aligned, with restrained accents rather than a global recolor.

The canonical light/dark wordmarks and faces in the repository remain authoritative. No branding archive was supplied to this session or found in the worktree; the anchor uses the verified charcoal and existing assets, not an inferred archive identity. Other current surfaces use the neutral shadcn tokens in `shadcn.css`, and semantic status colors remain distinct.

The rendered office artwork and its lighting remain unchanged. The app surround follows the active light/dark theme. Do not route scene materials or lighting through application theme tokens.

## Typography

The wordmark is artwork. The Overview header follows the existing system-monospace panel heading; body copy and controls retain the existing system sans stack. Use a readable body size and line height; reserve the monospaced face for hierarchy and compact identifiers.

## Layout and components

Use the shared spacing steps (4, 8, 12, 16, 24, 32 px), restrained corner radii, modest borders, and low-contrast shadows. Buttons, panel navigation, inputs, popovers, and status indicators should share the same semantic surface and interaction tokens. Primary actions use charcoal and cream in light mode and invert in dark mode. Use color for operational meaning rather than decoration.

Adapt shared component styles and variants as needed to achieve a finished surface within this system. Give controls, including accordions, intentional spacing, containment, hierarchy, and hover, active, focus, and disabled states rather than leaving browser-default presentation.

Use `Banner` and `BannerStack` from `src/components/ui/banner` for actionable notices. Choose `error`, `warning`, `success`, or `info` by meaning; errors announce assertively and the other variants announce politely. Pass actions explicitly and manage each notice's lifetime in the owning feature; the stack never hides or automatically dismisses notices. `fixed` anchors a scrollable stack to the viewport for entry flows. The banner's paired status colors are deliberately independent of the surrounding theme so text, controls, and boundaries retain contrast on both light and dark surfaces.

Keep keyboard focus visible, preserve disabled states, and honor reduced motion. Support narrow and wide layouts and both themes. UI changes should not change provider behavior, workflows, or the rendered game scene.
