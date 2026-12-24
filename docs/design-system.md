# HappyMachines design system

HappyMachines pairs an expressive pixel-art office with trustworthy work surfaces for coding and agent collaboration. The supplied `>_*` symbol and wordmark, warm cream, and charcoal establish the brand; they do not prescribe a single UI template.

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

`agent-inc-live/src/shadcn.css` defines the current semantic UI tokens; application layout lives in `agent-inc-live/design-system.css` and feature stylesheets. These are implementation starting points, not a frozen palette. Choose and evolve reusable roles when they help maintain coherent themes and meaningful states.

The Overview drawer currently has its own `--hm-anchor-*` tokens. Treat its existing appearance as implementation context rather than a mandatory visual anchor for other surfaces.

The canonical light/dark wordmarks and faces remain authoritative. Supporting colors, accents, typography, spacing, and surface treatments are design choices; use color accessibly and do not rely on it alone to convey state.

The rendered office artwork and its lighting remain unchanged. The app surround follows the active light/dark theme. Do not route scene materials or lighting through application theme tokens.

## Typography

The wordmark is artwork. Choose readable type and a hierarchy suited to the surface; the existing system sans and monospace treatments are not mandatory.

## Layout and components

Use layout, components, and treatments that support the work and make related interactions coherent. Existing components may be adapted or replaced; preserve their functional and accessibility contracts rather than treating their default variants as the design.

Keep keyboard focus visible, accessible names and disabled states intact, contrast sufficient, and reduced motion respected. Support narrow and wide layouts and both themes. UI changes should not change provider behavior, authorization, workflows, or the rendered game scene unless explicitly requested.
