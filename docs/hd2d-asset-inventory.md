# HD-2D asset inventory and intake gaps

Snapshot: **2026-12-21 UTC**, repository
`BranonConor/happymachines`, base commit
`72ee02bdc023a1e3e8f7ecf74ad77abdf5f2d51b`.
Scope: checked-in art and static runtime mappings, not a live room's saved
personas. Recount on a newer base before generation. Use the
[reusable art brief](hd2d-art-brief.md) for acceptance.

Later intake: `teammate-mint-cardigan-8dir-review-01` is an approved standing
sheet, but has no selectable character pack, walking clip or working pose.
It does not change the snapshot's count of selectable authored definitions.
See its review and reproduction record in [prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).

## What the records establish

The [manifest](../public/assets/hd2d/happymachines-assets/manifest.json) has
**145 records: 12 with approved status, 2 proposed-but-scene-eligible, 130
candidates and 1 rejected alternate**. The generated catalog includes 144
(it excludes the rejected alternate); only **14 are scene-eligible**.
The registry's `ApprovedSpriteAsset` name does not make all catalog entries
approved. Historical README/summary/atlas counts describe extraction batches,
not the current complete inventory.

| Family | Records | Approved-status records | Remaining coverage |
| --- | ---: | ---: | --- |
| Characters | 34 | 4 | 24 extracted, unvalidated poses/frames; 6 Mara/alternate candidates |
| Furniture | 24 | 6 | 18 extracted candidates |
| Plants | 13 | 0 | 12 candidates; eligible proposed monstera |
| Computers | 9 | 0 | 8 candidates; eligible proposed monitor |
| Props | 18 | 1 | 15 extracted candidates, task folio, review tray |
| VFX | 4 | 1 | Result, progress and attention badge candidates |
| Books / decor / architecture | 7 / 3 / 5 | 0 | All extracted candidates |
| Composites / lighting | 4 / 5 | 0 | All extracted candidates |
| Surfaces / shadows / branding | 10 / 6 / 2 | 0 | All extracted candidates, not new production approvals |
| Uncategorized rejected alternate | 1 | 0 | `floor-plant-01-generative-alternate`; retain as history |

Approval here means **recorded repository status**, not fresh visual approval.
The Studio batch approval is recorded at the end of
[prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).
Some earlier prompt headings still say candidate or rejected; filenames ending
in `review-01` also survive approval. Read the latest entry plus current
manifest and mapping, never infer readiness from a name.

## Eligible versus mapped

| Asset(s) | Eligibility / selectable content | Actual source mapping |
| --- | --- | --- |
| `office-monstera-01`, `modern-sleek-monitor-01` | Eligible despite status text saying proposed | Monstera referenced by all 10 room JSON files; monitor supplied by environment normalization's workstation replacement |
| `studio-oak-desk-review-02`, `studio-task-chair-review-01`, `studio-bookcase-review-01`, `studio-lounge-sofa-review-01`, `studio-coffee-counter-review-01` | Approved and eligible | `world.ts` replaces five furniture families only in live `happymachines.office`, retaining procedural loading fallbacks |
| `studio-oak-desk-review-01` | Approved eligible alternative | No current production mapping found; desk v2 is mapped |
| `team-handoff-board` | Approved generic placement | Office `spritePlacements`; not a manager-specific character action |
| `task-complete-pop` | Approved `live-completion-notice` | Loaded into the live completion notice path in `world.ts` |
| `copper-idle-typing-review-01`, `copper-walk-directions-review-01` | Approved character sheets | Both mapped by the selectable `happymachines.studio-copper` definition |
| `teammate-copper-cardigan-8dir-review-01`, `teammate-copper-seated-typing-8dir-review-01` | Approved eligible character sheets | Neither sheet ID is mapped by the current character definitions; approval is not clip integration |

These are static reachable mappings, not proof that a particular running room
loaded every texture successfully. Studio furniture replacements live in
renderer code, so searching room JSON alone undercounts mapped assets.

## Evidence-based character roster and actions

There are **two selectable definitions**, not 16 imported characters:
`happymachines.coworker` (procedural 32 x 40, default) and
`happymachines.studio-copper` (authored 48 x 48). The 16 IDs in
`happymachines.coworker-appearances.json` are appearance palettes.
The HUD bridges default-definition personas with the copper appearance to the
Studio Copper definition. Other persona selections depend on saved state,
which was not read.

| Character/content | Present | Missing, unmapped or uncertain |
| --- | --- | --- |
| Default coworker | Procedural idle, stepA/B, working, coffee, sitting across left/right/away; activity motion | Not a newly approved Pixel Lab roster or evidence of distinct authored identities |
| Studio Copper | Standing idle from row 0 of a 9 x 4 sheet; west/east/north working clips, columns 1-8 at 8 fps; walk sheet 8 x 4, 8 frames at 10 fps | South rows unmapped. No authored `sitting` or `coffee` override: those named idle poses fall back to standing idle. Thinking/blocked share the working pose plus motion; not distinct read/slump clips |
| Mara guide | 544 x 68 idle sheet (8 views); 408 x 272 walk sheet (6 frames x 4 directions), candidates | 68px frame contract differs from 48px target; no selectable pack or working/interaction clips |
| Teal-cardigan alternate | Four separate 48 x 48 Mara-alternate east/north/south/west candidate PNGs | Distinct appearance from Mara; no approved identity, registered pack or animation clips |
| Legacy extracted people | 4 large figures, 8 idle-front entries, 12 walk-down entries | Identity, timing and cycle continuity unverified; not 24 finished characters or clips |

No mapped authored stand-write/whiteboard, stand-talk/meeting, permission
clipboard, sit-read, sit-slump or sip-mug clips were found for Copper.
Completion has a renderer bounce and an approved pop, not an authored cheer
clip. Paper/clipboard/box/mug carry overlays and hand-anchor mappings remain
an intake/integration gap; an extracted mug or folio candidate is not a carry
system.

## Representative inspection and limits

A small nearest-neighbor 2x checkerboard contact sheet was inspected: Copper
east standing/typing cells, Studio desk v2 and task chair, handoff board,
completion pop, monstera and monitor. This was **not a browser/room review**.
Clear desk/board/pop silhouettes were visible; the typing cell visibly embeds
a chair, and the monstera includes a base mat and small side object. Treat
chair overlap and floor-footprint consistency as placement checks, not as
permission to repaint approved pixels.

| Sample PNG | Canvas | Anchor | Measured visible RGB colors |
| --- | --- | --- | ---: |
| `copper-idle-typing-review-01` | 432 x 192; 48 x 48 cells | [24,48] per-frame ground convention | 60 across sheet |
| `studio-oak-desk-review-02` | 80 x 70 | [40,54] | 5 |
| `studio-task-chair-review-01` | 80 x 80 | [39,75] | 31 |
| `team-handoff-board` | 29 x 36 | [14,31] | 10 |
| `task-complete-pop` | 23 x 23 | [11,11] center pivot | 6 |
| `office-monstera-01` | 109 x 117 | [54.5,114] | 19 |
| `modern-sleek-monitor-01` | 48 x 48 | [24,46] | 19 |

Fresh Pillow/hashlib inspection decoded all 145 files and matched all dimensions.
All 144 recorded SHA-256 values matched; those 144 catalog PNGs have binary
or fully opaque alpha. The rejected plant alternate has no recorded hash and
has 256 alpha levels; it stays excluded, unchanged. Color counts are descriptive,
not palette compliance certificates. No off-palette-zero claim is possible
without a selected reference palette.

Not verified: full animation playback, per-frame clipping/anchor stability,
room-scale density, actual lighting/shadow quality or all candidate silhouettes.
The hub's supplied visual references/branding archive were not attached here;
no claim of matching them is made. No external source assets were downloaded
or copied, so no external asset license was asserted. Provider sign-in,
Pixel Lab availability/balance and local pxl installation remain unverified;
historical job IDs and pinned tool commits are provenance, not live access.

## Compact gap list and next intake

| Priority | Gap | Bounded next decision |
| --- | --- | --- |
| 1 | Only one distinct imported coworker is selectable | Investigate **one second 48px coworker identity intake**, starting with the existing four teal-cardigan alternate candidates. Check provenance, silhouette, palette and continuity against Copper before proposing any generation; do not bulk-generate a roster |
| 2 | Copper seated idle and distinct read/blocked/meeting poses are absent from the authored map | Separate reusable approved-sheet mapping gaps from genuinely missing poses; inspect chair overlap before requesting another seated export |
| 3 | Status/desk assets already exist but are unapproved | Review `team-result-pop`, `team-progress-pop`, `team-attention-pop`, `team-review-tray-review-01` and `task-folio-review-01` in small purpose-specific batches, not replacements |
| 4 | Five furniture families mapped only in Office; legacy rooms remain procedural | Determine per-room fit/rotation needs before generating variants. Desk v1 is already an eligible alternative; no blanket furniture shortage |
| 5 | No approved new-library coverage for architecture, lighting, surfaces or carry overlays | Choose one concrete placement/use first. Candidate surfaces are not certified seamless; extracted composites hide constituent geometry; six shadow utilities are not a policy to bake shadows |
| 6 | Historical counts, status wording and provenance vary | Use current manifest + eligibility + runtime maps together. Preserve original records; resolve approval ambiguities explicitly at the next relevant intake |

Milestone 1 changes documentation only. It neither approves candidates nor
generates art, changes renderer behavior, installs providers or starts the next
milestone.

Evidence: [pixel-art skill](../.agents/skills/happymachines-pixel-art/SKILL.md),
[extraction notes](../public/assets/hd2d/happymachines-assets/extraction-notes.md),
[catalog generator](../scripts/generate-sprite-catalog.mjs),
[asset registry](../agent-inc/game/asset-registry.ts),
[character definitions](../agent-inc/game/characters/),
[authored frame resolver](../agent-inc/game/authored-character-art.ts),
[environment normalization](../agent-inc/game/environment-content.ts),
[world renderer](../agent-inc/game/world.ts) and
[HUD character selection](../agent-inc-live/src/office.tsx).
