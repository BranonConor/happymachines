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

The exact core fills from the supplied assets are charcoal `#25282A` and warm cream `#F8F3E5`. Supporting neutrals and semantic status colors are defined in `agent-inc-live/design-system.css` and are UI decisions, not additional logo colors.

## Foundations

`agent-inc-live/design-system.css` is the central home for semantic UI tokens. Components should consume the `--hm-*` tokens directly or the existing `--office-*` compatibility aliases defined on `.live-shell`. Avoid adding new component-specific color literals when a semantic token is appropriate.

The light theme uses warm cream page surfaces, soft ivory raised surfaces, charcoal text, and quiet neutral borders. The dark theme uses charcoal as the page color, subtly lifted charcoal surfaces, and warm cream text. Both themes use near-monochrome neutral interaction states; semantic info, success, warning, and danger colors stay distinct and restrained. Focus indicators use the `--hm-focus` token.

The rendered office artwork and its lighting remain unchanged. The app surround follows the active light/dark theme. Do not route scene materials or lighting through application theme tokens.

## Typography

Martian Mono is for the wordmark, headings, navigation, section labels, and compact technical identifiers. Inter is for body copy, forms, help text, and longer reading. Use a readable body size and line height; reserve the monospaced face for hierarchy and brand character instead of applying it indiscriminately.

## Layout and components

Use the shared spacing steps (4, 8, 12, 16, 24, 32 px), restrained corner radii, modest borders, and low-contrast shadows. Buttons, panel navigation, inputs, popovers, and status indicators should share the same semantic surface and interaction tokens. Primary actions use charcoal and cream in light mode and invert in dark mode. Use color for operational meaning rather than decoration.

Keep keyboard focus visible, preserve disabled states, and honor reduced motion. UI changes should not change provider behavior, workflows, or the rendered game scene.
