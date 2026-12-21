# HappyMachines complete sheet extraction

This document records the original extraction batch, not today's complete
catalog. For current approval, scene eligibility, runtime mappings and gaps, see
the [dated inventory](../../../../docs/hd2d-asset-inventory.md) and
[reusable art brief](../../../../docs/hd2d-art-brief.md).

119 main PNG assets extracted from the neutral-lit master, including all previous plants. Category inventory:

- plants: 12
- characters: 24
- books: 7
- decor: 3
- architecture: 5
- furniture: 18
- lighting: 5
- computers: 8
- props: 15
- composites: 4
- surfaces: 10
- shadows: 6
- branding: 2

## Start here

- ASSET-INDEX.md: linked inventory with dimensions and per-category review sheets.
- manifest.json: source rectangles, alpha modes, visible bounds, proposed anchors, categories, provenance and limitations.
- atlas/happymachines-atlas.png + .json: all main assets packed at native dimensions with 4px gutters; no trimming, rotation or scaling.
- comparisons/extraction-coverage.png: extraction rectangles over the master. Overlapping rectangles are intentional for composites and detail samples.
- comparisons/catalog-*.png: all main assets on checkerboard, enlarged with nearest-neighbor where space permits. Original plant comparison sheets remain included.
- reference/original-north-star.png: intact byte-for-byte original reference, SHA-256 recorded in manifest.
- master/environment-sprites-neutral-candidate.png: separate approximate generative lighting edit.
- checksums.sha256: main asset integrity hashes.
- prompts.md and extraction-notes.md: generative prompts and extraction process.

## What is individually reusable

Standalone objects are exported with true binary alpha. Floor/carpet/plank texture panels are deliberately opaque. Overlapping arrangements such as equipped desks/chairs, bookcases, sofa cushions, planted side tables and reception furniture remain composites; hidden surfaces were not invented. The cubicle example is included whole and as its separate visible wall/workstation/drawer groups. Category headings and presentation instructions are excluded; the icon and wordmark are included under branding.

The sheet provides 24 character poses/frames. Their animation timing, identities and continuity are unverified; they are not presented as finished animation cycles.

## Fidelity and review

No new generation was used for this extraction batch. Each PNG is an unresampled crop plus an alpha mask. All retained visible RGB pixels were verified against the neutral master. The master itself is a generative approximation, so this does not claim pixel fidelity to the original reference.

All category contact sheets were visually inspected. Dimension, alpha, visible RGB and crop-boundary checks passed for every main asset. Atlas visible pixels and alpha were verified against the individual PNGs. Some dark fringes and soft/inconsistent source pixels remain. This is an extracted review library, not a hand-redrawn or fully game-tested art set.

Suggested anchors use a top-left canvas origin and bottom-center placement; the initial plant retains its earlier proposed pot anchor. Tune anchors, world scale and wall-object placement in scene. Surfaces are not guaranteed seamless. Shadow utilities are opaque dark silhouettes with binary alpha; apply desired opacity in the renderer. Use nearest texture filtering; disable mipmaps initially or add edge extrusion.

## Alternate and storage

plants/floor-plant-01-generative-alternate.png is a rejected generative exploration retained from the previous phase. It is explicitly excluded from the 119-asset atlas and main inventory.

The complete export is saved locally as happymachines-assets-complete.zip alongside this folder. No Library upload was performed because this session has no Library-save capability.
