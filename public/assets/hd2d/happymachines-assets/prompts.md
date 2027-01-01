# Prompt set

## PixelLab courtyard grass — review candidate, not scene-eligible

Generated 2026-12-29 in a text-only request, with no reference image or
private data. The manifest contains the exact prompt, item prompt and
palette. Object `4beba699-369a-4b5f-86a8-864bba9da3e9`, job
`13ddf1f0-df15-4b36-97a5-5639a7bbab33`, returned four 128x128 candidates
for 10 subscription generations. Frame 0 is unchanged, SHA-256
`a70063b2994a77c190cd1ee20e9092b83a61d51a9646b9a783f0cfe73ade6145`.
Its requested 13-color palette is the same palette sampled from approved
Copper art, completion cue and Studio oak desk for the tree pilot below.
The user's explicit environmental-art exception permits this PixelLab trial;
it does not approve any candidate.

The alpha bounds are `[10,40,119,117]` (exclusive right/bottom), with binary
alpha and zero opaque off-palette pixels. The isolated review uses a
provisional `[64,117]` ground anchor and 1.2-unit canvas height; neither is
approved or room-validated. There are three 8-connected alpha components,
of 4,458, 6 and 2 pixels. pxl trace measured 100% fidelity but lint flagged
150 isolated low-contrast color pixels. No automated pixel changes were made;
the detached alpha and lint warnings remain unresolved. The isolated
shared-material comparison is not `createWorld`, and real placement,
continuous visibility and picking are not established. Do not promote.

## PixelLab campus landmark tree — review candidate, not scene-eligible

The manifest records the exact prompt, job and parameters. Generated on
2026-12-29 as frame 0 of four 128x128 options from object
`c93e751f-dbeb-414e-8494-7dc9d682fe8c`, job
`e099550b-73d8-4581-aa78-ea1b2b8ffc1a`; 10 subscription generations,
no image input. The user's later explicit direction permits PixelLab for
environment art in this iteration only; ordinary source-routing rules remain.
The raw, unchanged PNG SHA-256 is
`7a54caab18839cf77400b107905a2501fc1952c03243556455f9697c4a26dc23`.
Its 13-color requested palette, sampled from approved Copper character art,
completion cue and Studio oak desk, is `#153428`, `#1c412c`, `#234d31`,
`#526052`, `#4fa03b`, `#7ba965`, `#393537`, `#5b462f`, `#6f483a`,
`#917051`, `#af967d`, `#d4be9d`, `#f3e6c2`. Binary alpha, zero opaque
off-palette pixels, visible bounds inclusive [9,10,121,118]. The [64,115]
trunk anchor is provisional and not scene-tested.

**Review assessment:** pxl trace reported 100% fidelity; lint reported 91 isolated
low-contrast color pixels and six doubled corners. The lint's "orphan" rule
detects isolated *colors inside opaque shapes*, not disconnected alpha.
All 6,123 opaque pixels form one 8-connected component; there are no
disconnected alpha islands to remove. Of the 91 color warnings, 68 occur
above row 80 and 23 below. The marked review shows distributed canopy and
trunk texture; some may be noisy, but automated removal could erase meaningful
detail. Six thin-line corners also remain flagged. No pixels were changed:
the candidate already has binary alpha and zero off-palette opaque pixels,
and no deterministic correction was justified without repainting texture.
This is not a clean lint result or proof that every mark is intentional.
In an isolated `createWorld` review, test-only contact `[64,119]` at 2.8
world units places the roots on a raised bed; the source and manifest anchor
are unchanged. Beside an approved Copper actor the tree reads as a landmark,
though its 128-pixel canvas spans about 46 pixels per world unit versus
Copper's 48-pixel canvas over 1.32 units, about 36 per unit. It is visibly
darker and smaller at narrow evening scale. The full QA disposition and
matched candidate-on/off and sampled route evidence are recorded in
`docs/architecture/living-campus-checkpoint.md`. This is evidence for an
individual human decision, not approval or scene eligibility; final placement,
lighting and anchor must be verified if later integrated.

## Campus courtyard grove — review candidate, not scene-eligible

Exact brief: Original courtyard landmark tree with two overlapping cool teal
canopy masses and warm branching trunk, upright low-oblique view, neutral
upper-left form shading, binary transparency, no ground, baked shadow, glow
or text; match approved Studio palette and 48px character scale.

Authored 2026-12-29 using local pxl commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; source
`art-src/campus-courtyard-grove.px.js`. Build with
`node .local/tools/pxl/bin/pxl.js build art-src/campus-courtyard-grove.px.js --out .local/art-staging/campus-courtyard-grove --only campus-courtyard-grove`
and convert with `scripts/pxl-png-to-rgba.mjs`. The 126x158 source becomes
128x160 after outline. RGBA SHA-256:
`8f70dd387c6de6df8b56e7f42249f961e885965f982c0dd1b9b35590dbda82be`.
Palette sampled from approved `studio-oak-desk-review-02`,
`studio-file-cabinet-review-01` and
`teammate-mint-cardigan-8dir-review-01`: `#1e1b1c`, `#2d2e38`,
`#426a7e`, `#568b8d`, `#5b462f`, `#917051`, `#a77649`. Alpha is
binary, off-palette opaque pixels zero, visible bounds inclusive
[13,16,119,151], provisional trunk contact [63.5,151]. No paid service used.

**QA blocked:** pxl lint reports one jagged corner at [63,95]. The single
bounded showcase review also shows a flat, simplified canopy, without enough
foliage structure for the requested visual bar. The anchor, scene density and
scale are unverified. It remains showcase-only and must not enter a room or be
promoted. Resolving QA and explicit user approval are separate prerequisites.

## Campus courtyard tree — review candidate, not scene-eligible

Exact brief: One original courtyard tree with a broad cool teal canopy and warm
trunk, low-oblique upright sprite, neutral form shading, transparent binary
alpha, no baked shadow, glow, ground or text; match approved HappyMachines
studio furniture and 48-pixel character scale.

Authored 2026-12-29 using local pxl commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; source
`art-src/campus-courtyard-tree.px.js`. Build with
`node .local/tools/pxl/bin/pxl.js build art-src/campus-courtyard-tree.px.js --out .local/art-staging/campus-courtyard-tree --only campus-courtyard-tree`,
then expand the indexed PNG losslessly with `scripts/pxl-png-to-rgba.mjs`.
The 126x158 source becomes 128x160 after outline. RGBA SHA-256:
`b3303339fc30430db5006a9eca8ef065dd04d8133d1b039d27147f2bde72e8ce`
(revised 2026-12-29; prior candidate
`dc45d2b71fd4384d9f412c208b030da541f3433d4b31e5fbbdd02b3617c691ee`
is preserved in Git history).
Palette sampled from approved `studio-oak-desk-review-02`,
`studio-file-cabinet-review-01`, and
`teammate-mint-cardigan-8dir-review-01`: `#1e1b1c`, `#2d2e38`,
`#426a7e`, `#568b8d`, `#5b462f`, `#917051`, `#a77649`. Binary alpha;
zero off-palette opaque pixels; visible bounds [22,15,113,151]; provisional
trunk contact [63.5,151]. No paid service or Pixel Lab was used.

**QA blocked:** the single revision removes the original pillow finding, but
pxl lint reports two orphan pixels at [76,16] and [47,23] and two jagged
corners at [56,87] and [64,99]. Its scene scale and anchor remain unverified.
Only the isolated sprite showcase
has been used for review; no room placement is authorized. Do not approve or
promote this candidate until those findings and the remaining art QA are
resolved and the user explicitly approves it.

## Studio file cabinet — approved generic room art

Use case: a compact two-drawer floor cabinet beside the approved studio oak desk.
Approved for generic room placement after the review below; no room references
it automatically.

Tool: `pxl` code-as-art DSL at commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`.
Authored 2026-12-21 in `art-src/studio-file-cabinet.px.js`. Build with
`node .local/tools/pxl/bin/pxl.js build art-src/studio-file-cabinet.px.js --out .local/art-staging/studio-file-cabinet --only studio-file-cabinet`;
lint with `node .local/tools/pxl/bin/pxl.js lint art-src/studio-file-cabinet.px.js studio-file-cabinet`.
The 38 x 48 source canvas becomes a 40 x 50 indexed PNG after the selective
outline; `scripts/pxl-png-to-rgba.mjs` losslessly expands it to RGBA without
resizing. Indexed SHA-256: `2e3515b0238fb1d0007c96154d0f416ba6a8de72e5c072a73b8ed1e2a1935b32`.
RGBA SHA-256: `6c5504ce745fa64bc577e4cf866a6308c411fff45a4de5207ded95820eaf3b8a`.
No Pixel Lab generations were used.

Palette sampled from `studio-oak-desk-review-02` and `team-handoff-board`:
`#1e1b1c`, `#2d292a`, `#393537`, `#5b462f`, `#917051`, `#cbd6cf`,
`#6f483a`, `#a77649`. Measured off-palette pixels: 0; alpha is binary;
visible bounds are [5, 3, 36, 44] inclusive, with 1,249 opaque pixels.
Lint returned 0 findings. Native and enlarged pixels were inspected in the
sprite showcase. A separate local review fixture loaded the review-only image
directly into the actual office renderer, using its fixed-angle cutout, normal
map, alpha-tested cast shadow and optional contact shadow. The production
catalog eligibility checks were unchanged. At a 0.9 world-unit canvas height
beside an existing workstation, the cabinet silhouette, drawers, feet, and
relative scale were inspected in morning and evening light alongside the desk,
chair and coworker. The ground-contact anchor [20, 45] aligned with the test
floor and was recorded by `world:asset-approve`. The 0.62 x 0.32 contact shadow
and test location were fixture choices, not a saved room placement; future
placements still need fit and collision review.

Exact prompt: A compact two-drawer wooden floor cabinet for placement beside the studio oak desk. Upright low-oblique view with shallow visible top and right side, readable drawer pulls and two short feet. Use only colors sampled from approved studio oak desk and team handoff board. Crisp selective tinted outline, transparent background and neutral form shading; no floor, cast shadow, glow, text or baked lighting.

## Team result badge — review candidate

Use case: possible small world cue for a completed teammate result. Review only; not connected to the live scene and not eligible for room placement.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20 in `art-src/team-result-pop.px.js`. Built to `.local/art-staging/team-result-pop/`, linted clean (0 findings), then losslessly expanded from indexed PNG to 16×20 RGBA. Palette sampled from the approved `team-handoff-board`. The candidate is staged through `scripts/create-sprite-candidate.mjs`; its manifest entry records the SHA-256. No Pixel Lab generation credits were used.

Exact prompt: A small, crisp pixel-art document badge for an agent team result. Draw a pale paper slip with a warm wood clip, two short progress lines, and one green completion check. Use only colors sampled from the approved HappyMachines team handoff board. Transparent background, tinted charcoal outline, chunky readable pixels. No words, no cast shadow, no glow, no baked lighting, no texture filler. Keep the silhouette readable at 1x.

## Team work status badges — review candidates

Use case: possible small world cues for active and blocked teammate tasks. Review only; not connected to the live scene and not eligible for room placement.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20 in `art-src/team-status-pops.px.js`. Both sprites are 16×20 RGBA with binary alpha, built to `.local/art-staging/team-status-pops/`, then losslessly expanded from indexed PNG. PXL lint: 0 findings in 2 assets. Palette sampled from the approved `team-handoff-board`. Both candidates are staged through `scripts/create-sprite-candidate.mjs`; their manifest entries record SHA-256. No Pixel Lab generation credits were used.

Exact progress prompt: A small pixel-art status badge for an agent working on a team task. Draw a pale paper slip with a warm wood clip and a simple copper clock face with dark hands. Use only colors sampled from the approved HappyMachines team handoff board. Transparent background, tinted charcoal outline, chunky readable pixels. No words, cast shadow, glow, baked lighting, or texture filler.

Exact attention prompt: A small pixel-art status badge for a teammate blocked or needing attention. Draw a pale paper slip with a warm wood clip and a compact copper warning triangle containing a dark exclamation mark with one small rust-red accent pixel. Use only colors sampled from the approved HappyMachines team handoff board. Transparent background, tinted charcoal outline, chunky readable pixels. No words, cast shadow, glow, baked lighting, or texture filler.

Mode: built-in image_gen for both generative edits; no CLI/API fallback.

## Seated typing pose exploration — rejected

Use case: a clear work pose for the copper-cardigan teammate review character. No generated result from this exploration is approved or scene-eligible.

Tool: PixelLab. Source character `3bf84602-469c-4b76-8ac8-066f7ddf3df2`; attempted `sit-type` group `5e6525a5-5749-413b-af2f-47c756e44005` with `pixminimax`, 4 generated frames per direction. South job `08905d67-73d6-459e-8471-8ac8-066f7ddf3df2`, east `abd280a4-f210-4684-a5a0-1660cc0dfa05`, north `956b9336-2873-417a-acb8-139db9401027`; three generations. All frame strips kept the character standing, so the whole animation group was deleted from PixelLab after visual inspection.

A second attempt used `create_character_state`, `state_name=seated-typing`, `use_color_palette_from_reference=true`, source `3bf84602-469c-4b76-8ac8-066f7ddf3df2`, and state id `9da6c897-72ab-4b8b-a837-402ec987d728` (job `62dd0914-c064-4727-993f-df9251d1b8e4`, 10 generations). Exact edit: “Same coworker identity, hair, face, copper cardigan, shirt, pants, colors, outline and proportions. Create a clear seated typing pose: hips resting on a simple office chair seat, thighs horizontal, knees bent, feet down, torso upright, both forearms reaching forward toward an implied desk keyboard. Hands visible in front of body. No desk, keyboard, monitor, floor, or background; keep transparent background. Show the same unmistakable pose consistently from every direction. Keep exact pixel-art style and character scale.” The exported eight-direction sheet still reads as standing at normal scale and is rejected. Local raw export is in `.local/art-staging/9da6c897-72ab-4b8b-a837-402ec987d728/`; sheet PNG SHA-256 `1f539529032fb083d9fc51b961a418df179a45101d9571a1e8cf4cf50b3ac75f`, ZIP SHA-256 `65d72359d044da014d5534fb295a62d6b9a7d2e11461508435b3f74f90c8bde2`.

## Team review tray — review candidate

Use case: a physical summary of team work for the manager's desk. The tray shows completed cards and one waiting card. Review only; it is not referenced by a room and is not scene-eligible.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20. Source: `art-src/team-review-tray.px.js`. Build parameters: `node .local/tools/pxl/bin/pxl.js build art-src/team-review-tray.px.js --out .local/art-staging/team-review-tray --only team-review-tray`; lint: `node .local/tools/pxl/bin/pxl.js lint art-src/team-review-tray.px.js team-review-tray`; format conversion: `node scripts/pxl-png-to-rgba.mjs`. Canvas output: 36 × 29 RGBA, binary alpha, provisional bottom-center anchor [18, 25]. The indexed PNG is losslessly expanded to RGBA without changing any pixels. Colors are sampled from approved HappyMachines assets; no outside image reference or generative image model was used. SHA-256 is recorded beside `team-review-tray-review-01` in `manifest.json`.

Exact art brief: Draw a compact horizontal desk review tray with three distinct task cards: two checked off in green, one waiting in muted purple. Use only colors sampled from approved HappyMachines office assets, transparent background, chunky crisp pixels, tinted dark outline, no text, and no baked lighting or shadows. Make its wooden base broad and low so it reads as a physical desk prop at room scale. This remains a review candidate and must not be placed in a live room without user approval.

## Task complete pop — review candidate

Use case: a brief visual cue paired with the agent's completion bounce. It is a standalone review-only overlay, not referenced by a room and not eligible for scene use until reviewed and approved.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20. Source: `art-src/task-complete-pop.px.js`. Build parameters: `node .local/tools/pxl/bin/pxl.js build art-src/task-complete-pop.px.js --out .local/art-staging/task-complete-pop --only task-complete-pop`; lint: `node .local/tools/pxl/bin/pxl.js lint art-src/task-complete-pop.px.js task-complete-pop`; format conversion: `node scripts/pxl-png-to-rgba.mjs`. Canvas output is 23 × 23 RGBA with binary alpha. Colors are sampled from approved HappyMachines task and workstation assets. No external image reference or generative image model was used. SHA-256 is recorded beside `task-complete-pop-review-01` in `manifest.json`.

Exact art brief: Small, cheerful pixel-art completion pop for a cozy agent office: a compact green circular badge with a pale check mark, short warm wood-colored rays, transparent background. Crisp pixel clusters, tinted charcoal outline, palette sampled from approved workstation and task assets. Designed to sit above an agent when a task completes. No text, no cast shadow, no halo, no baked lighting.

## CEO star — approved CEO location marker

Use case: a location marker above the CEO. Approved by the user for scene use on 2027-01-01; center pivot (7, 7).

Tool: `pxl` commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; source `art-src/ceo-star.px.js`. Authored 2027-01-01. Built at 15 × 15 pixels using `pxl build --only ceo-star`, linted clean and losslessly expanded to RGBA with `scripts/pxl-png-to-rgba.mjs`. Binary alpha; SHA-256 is recorded in the manifest. No generation credits were used.

Exact art brief: A small golden pixel star to identify the CEO, neutral palette, transparent background, no baked glow or shadow.

## Task folio — review candidate

Use case: a compact desk prop that makes ongoing agent work feel present in the office. Review only; it is not referenced by a room and is not scene-eligible.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e` from `https://github.com/uilianks/pxl`. Authored 2026-12-03. Source: `art-src/task-folio.px.js`. Build parameters: `node <pxl>/bin/pxl.js build art-src/task-folio.px.js --out .local/art-staging/world-review --only task-folio`; lint: `node <pxl>/bin/pxl.js lint art-src/task-folio.px.js task-folio`; format conversion: `node scripts/pxl-png-to-rgba.mjs <indexed.png> <rgba.png>`. Canvas output: 29 × 36 RGBA, binary alpha, anchor [13, 31]. The indexed PNG is losslessly expanded to RGBA without changing any pixels. Colors are sampled from the approved office monstera and modern monitor assets; no external image reference or generative image model was used. SHA-256 is recorded beside `task-folio-review-01` in `manifest.json`.

Exact art brief: A tiny readable task folio for an agent's desk in the HappyMachines office. Make a compact bound paper card with a warm brown cover, a light sheet, a small clip, a few ruled task rows, and one completed green status mark. Use crisp pixel clusters at desk-accessory scale, a limited palette from approved HappyMachines assets, a tinted dark outline, and a top-left highlight. Keep the silhouette simple at room zoom. Transparent background; no cast shadow, glow, lettering, soft pixels, or baked lighting. This remains a review candidate and must not be placed in a live room without user approval.

## Neutral master
Use case: lighting-weather. EDIT TARGET: the attached HAPPY>_*MACHINES ENVIRONMENT SPRITE SHEET. Create a neutral-lit production-oriented master candidate of THIS exact asset collection. Preserve original silhouettes, proportions, poses, palettes, branch arrangements, furniture geometry, decorative details, material shading and pixel clusters as closely as possible. No redesign, no added assets. Retain rich green/gold foliage and original colored pots, character designs, screens, desks and chairs. Remove external long floor cast shadows, golden sunlight spill, floor reflections, bloom, illumination halos and background edge contamination. Keep intentional intrinsic pixel shading/highlights. Flat solid dark charcoal background, distinct empty spacing around items. Maintain original category layout, all five floor plants and six desk plants, monitor fronts/backs, chairs, sofas, books, props, architecture and surfaces. Preserve separate shadow utilities category as explicitly labeled optional utilities, remove floor-lighting effects from every other category. Do not merge independent objects; separate desk/chair assets where feasible without inventing unseen parts. Crisp pixel-art style, no smoothing, no global repixelation or stylization. Match original 1536x1024 landscape proportions. This is a conservative lighting cleanup and spacing pass, not a new interpretation.

Input: original-north-star.png. transparent_background=false.

## Plant alternate
Use case: background-extraction. Edit target: this single floor plant crop from the HappyMachines master. Isolate ONLY this exact plant as one RGBA transparent PNG. Preserve its broad rounded foliage silhouette, asymmetrical branching, green and golden leaf clusters, brown exposed trunk and branches, cream square planter with dark soil and gray-blue base shading. Remove all dark background including gaps between branches and foliage, floor shadow, halo and stray pixels. Conservative crisp pixel-art edge cleanup. No redesign or new leaves. Same front-facing slightly elevated perspective and exact relative dimensions. Plant fully visible with small transparent margin, no text, no ground, no cast shadow, no outline added. Output a single asset, NOT a sprite sheet or comparison. Retain pixel clusters as closely as possible; no smooth painterly texture.

Input: 94 × 130 crop of neutral master, x=455 y=138. transparent_background=true.

This generated alternate was not selected because it changed the artwork. The main PNG instead uses the neutral crop at its original size and a deterministic background mask, preserving retained RGB values. Mask criteria in 8-bit RGB: r<49, g<54, b<57, 0<=g-r<12, 0<=b-r<17. Mask pixels become transparent. Eight-connected foreground components of <=2 pixels are removed. Remaining alpha is 255. No RGB repainting or resampling of the main asset.

## Mara, office guide — character review candidate

Use case: personified office-guide character, for asset review only. Do not assign to live agents until the user approves the appearance and it is integrated through the character content contract.

Tool: PixelLab MCP `create_character`. Character ID: `0f8688ec-b8d6-436c-833e-a2cdc6b89289`; state group: `086bcefa-0083-4846-a503-ddadd8afab67`. Submitted 2026-11-27 America/Los_Angeles; PixelLab reports completion on 2026-11-28 UTC. Requested 48px size; PixelLab returned 68×68 padded frames. Parameters: standard mode, eight directions, low top-down view, humanoid, medium detail, selective outline, basic shading, transparent background, no reference image.

Prompt: A warm, quietly confident office guide coworker for a cozy pixel-art agent workspace. Full body, upright adult human proportions with a large readable head and short sturdy limbs. Distinctive muted plum-brown hair, a soft moss-green jacket, cream shirt, warm medium skin, and a small copper-colored notebook held close to the body. Friendly focused expression. Crisp chunky 48 by 48 pixel art, limited palette, clear silhouette at tiny scale, selective dark plum outlines, simple GBA-era pixel clusters. Neutral lighting. Transparent background. Character only, no floor, shadow, glow, text, props beyond the tiny notebook. Keep body proportions, outfit, hair, and face consistent across all 8 directions; mirror side details cleanly.

Walk clip: PixelLab MCP `animate_character`, template `walking`, mode `template`, six frames per direction, keep first frame. Generated south (job `0d4e0b3d-7e54-4939-9cd2-6018627af3cd`, group `810a0bcf-a828-40ba-a593-33e8440b54b9`), east (job `5fd29f4d-f50f-4625-8d85-0ef4816207c5`), and north (job `6e721d3e-f547-433b-bd1b-007ea18fb8eb`) in group `20c11408-6271-4d63-b61f-7772a14c4ec2`. West was mirrored from east in the PixelLab tool (no generation). Workbench joined the 8 idle views into `mara-idle-directions-review-01` (544×68) and the 24 walk frames into `mara-walk-4-directions-review-01` (408×272). Both sheets have binary alpha; no pixels were resampled or repainted. SHA-256 values are recorded beside the review candidate entries in `manifest.json`.

## Teal cardigan coworker — alternate 48px review candidate

Use case: an alternate office coworker appearance, for visual review only. This is separate from the Mara guide candidate above. Do not assign it to a live character until the user approves the appearance and it is integrated through the character content contract.

Tool: PixelLab MCP `create_character`. Character ID: `eb2a672e-19f6-42c4-aec5-f0ba86c0f0ad`; state group: `315c1e87-5f52-47ca-94a1-302e86c0f0ad`. Submitted 2026-11-29 America/Los_Angeles; export completed 2026-11-30 UTC. Requested a 34px figure in standard mode so PixelLab's transparent animation padding produced 48×48 PNGs. Four directions, low top-down view, mannequin template, transparent background. All four returned PNGs were verified at 48×48 with binary alpha and copied without modification. SHA-256 values are recorded per direction in `manifest.json`.

Exact prompt: A friendly, capable office teammate in chunky readable handheld-era pixel art. Front-facing low top-down RPG view, short dark chestnut hair with a small side part, warm medium skin, deep teal cardigan over a cream shirt, charcoal trousers, simple dark shoes, tiny muted coral lanyard accent. Compact chibi proportions with a large expressive head and simple limbs, clean pixel clusters, crisp pixel edges, limited cozy palette, no props, no shadow, transparent background. Keep the outfit silhouette simple and consistent in all four directions.

The export contains idle poses only; it has no movement or work animation. This candidate is review-only and is not registered as scene-eligible.

## Team handoff board — review candidate

Use case: a small, readable desk prop for personified manager-led work. The board suggests that a lead is coordinating several teammates through a few distinct task rows. It is approved for generic room placement at anchor `[14, 31]` and is used by the HappyMachines Office pack; other rooms remain unchanged.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20. Build parameters: `node .local/tools/pxl/bin/pxl.js build art-src/team-handoff-board.px.js --out .local/art-staging/world-review --only team-handoff-board`; lint: `node .local/tools/pxl/bin/pxl.js lint art-src/team-handoff-board.px.js team-handoff-board`; lossless indexed-to-RGBA conversion: `node scripts/pxl-png-to-rgba.mjs`. Canvas output is 29 × 36 RGBA with binary transparency. PXL palette colors are sampled from the existing task folio palette, which is sourced from approved workstation and plant assets. No outside art was used. Source: `art-src/team-handoff-board.px.js`; the reviewed candidate `team-handoff-board-review-01` is now the approved `team-handoff-board` asset in `manifest.json`, with its SHA-256 and provenance retained there.

Exact art brief: A compact standing task board for a cozy pixel-art agent office. Show a warm wood frame around a pale sheet, a small top clip, three clear teammate task rows, and a broad stable foot. Use only the existing warm wood, paper, green, and charcoal color ramps; crisp pixel clusters and a tinted outline; transparent background. Keep it legible at desk-accessory scale. No words, cast shadow, glow, baked lighting, noisy texture, or decorative filler.

## Copper-cardigan teammate — discarded first pass

Use case: possible new coworker persona, review only. This attempt was rejected before staging because each directional frame contained two adjacent copies of the figure. No file from this attempt entered the repository.

Tool: Pixel Lab MCP `create_character`. Character ID: `b190864c-1e4e-4c24-8008-1df67848227a`; group `4bcabefb-70fa-4401-80d3-ef4088ea5f9f`. Parameters: standard mode, 4 directions, 34px figure on a 48×48 canvas, oblique view, mannequin template, medium detail, selective outline, basic shading, transparent background. Pixel Lab reported one generation.

Exact prompt: A friendly, thoughtful office teammate for the HappyMachines cozy pixel-art office. Four clean directional views of one consistent compact chibi person, front, back and both sides, low oblique RPG view. Warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, muted gold collar pin, dark charcoal trousers, simple shoes. Large readable head and simple body, a distinct tidy silhouette, crisp chunky handheld-era pixel clusters, restrained warm office colors and a cool deep outline tinted from the fills. Transparent background, no cast shadow, no light halo, no floor, no text, no props. Keep the character centered with feet at a consistent ground anchor in every direction.

## Copper-cardigan teammate — eight-direction review candidate

Use case: possible new coworker persona, review only. The eight individual rotations are joined in a 4×2 contact sheet; this candidate is not assigned to any agent and is not eligible for room placement.

Tool: Pixel Lab MCP `create_character`. Character ID: `3bf84602-469c-4b76-8ac8-066f7ddf3df2`; group `db009f17-32ab-4fda-ad24-af3b5070a1e9`. The project review sheet `candidates/characters/teammate-copper-cardigan-8dir-review-01.png` is an exact, nearest-neighbor join of the eight 48×48 views: south, east, north, west, south-east, north-east, north-west, south-west. Parameters: v3 mode, 48px character, low top-down view, medium detail, selective outline, basic shading, transparent background; Pixel Lab reported two generations. The source PNGs were joined without resizing. Per-direction PixelLab lint returned no errors or warnings; it flagged small-cluster texture and possible pillow shading as informational items. pxl is not installed locally, so its additional lint and palette review remain outstanding. This candidate must remain review-only until inspected against the office palette and approved by the user.

Exact prompt: Exactly one complete standing humanoid person in this single 48×48 pixel-art image. One figure only, centered, full body, upright, feet at bottom-center, head above torso. No second figure, no duplicate, no lineup, no turnaround chart, no collage. The character is a friendly thoughtful office teammate with warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, small muted gold collar pin, charcoal trousers, and dark shoes. Compact GBA-era chibi proportions, large readable head, simple limbs, crisp chunky pixel clusters, selective dark outline tinted from the fills, cozy restrained colors. Transparent background, no cast shadow, no lighting halo, no floor, no text, no props. PixelLab will create each view separately; each view must show only that one person facing its named direction.

## Copper-cardigan teammate — seated typing review candidate

Use case: assess a seated work pose for a coworker. Review only; not assigned to an agent and not eligible for room placement.

Tool: Pixel Lab MCP `get_character` export, character/state ID `9da6c897-72ab-4b8b-a837-402ec987d728`, group `a79986dd-5a49-46ed-a122-79b0c16fc092`, state `seated-typing`. Eight 48×48 rotations were joined losslessly into a 4×2 sheet in order: south, east, north, west, south-east, north-east, north-west, south-west. No resampling or recoloring. The project candidate is staged as `teammate-copper-seated-typing-8dir-review-01`; SHA-256 is recorded in `manifest.json`. No new generations were run for this candidate.

Parameters: 48×48px cells; 8 directions; 4 columns × 2 rows; transparent RGBA.

Exact state edit prompt: Same coworker identity, hair, face, copper cardigan, shirt, pants, colors, outline and proportions. Create a clear seated typing pose: hips resting on a simple office chair seat, thighs horizontal, knees bent, feet down, torso upright, both forearms reaching forward toward an implied desk keyboard. Hands visible in front of body. No desk, keyboard, monitor, floor, or background; keep transparent background. Show the same unmistakable pose consistently from every direction. Keep exact pixel-art style and character scale.

## Studio desk and copper walk, 2026-12-21 · review candidates

Pixel Lab map object bff29f39-2571-4bbf-bdf8-652eb4061773 returned a white mask and was discarded. PixFlux job 1eb4b29c-25e7-4f33-a8b5-9718f84976f8 produced the oak desk at 96×64, south, low top-down, selective outline, medium shading and detail, seed 1773, transparent background.

Exact prompt: Single modern studio writing desk facing directly south, front elevation with visible top, perfectly horizontal long edges, no perspective skew. Wide empty warm honey oak slab desktop with softly bevelled edges, two slim charcoal steel inverted U legs, open leg space. Clean clustered pixels, cool brown shadows, warm upper left highlights. Isolated, no chair, no equipment, no floor, no cast shadow.

Pixel Lab animate_character on 3bf84602-469c-4b76-8ac8-066f7ddf3df2, template_action=walking, animation_name=office-walk, group 8aeb3879-963b-484c-956d-2f6867423097. Jobs south e8d88671-f323-434e-a4dc-26d3c160c3e1, east 7cf5089e-6c02-40cd-a7b3-f599e4875de6, north 011e8ec7-8265-4f37-be15-1e8211a2fa15. No free-text prompt.

To reproduce, save the character ZIP as .local/art-staging/walk.zip and PixFlux PNG as .local/art-staging/1eb4b29c-25e7-4f33-a8b5-9718f84976f8/desk.png. Run python3 scripts/pack-studio-art.py with Pillow. The desk loses only its single gray floor swatch. The full walk cycle needs 52px vertically, so each 68px frame uses the same centered 54px crop and nearest sampling to 48px. West mirrors east. Manifest holds both SHA-256 digests. Verify motion at room zoom and palette before approval.

## Studio prop and seated typing batch, 2026-12-21 · review candidates

### studio-oak-desk-review-02

Pixel Lab ID: `078cfa90-9215-47f6-b6c6-379df257f81e`. Parameters: PixFlux, 80x70, south, low top-down, selective outline, medium shading and detail, no background, seed 3151. SHA-256: `a1e26f70500e1fd397b64ad6830e3ff2b69a4fb7d610f7883f8707ff372e3a8a`.

Exact prompt: One isolated modern studio office desk, straight-on front elevation, low top-down view showing the top surface. IMPORTANT proportion: compact desk approximately 60 pixels wide and 48 pixels high within an 80 by 70 canvas. Tall slim dark charcoal steel legs, length about 32 pixels below the slab, deep honey oak desktop with a bevel and precisely horizontal edges, open leg space, refined clean forms, subtly tinted selective outlines, three-to-five color ramps, warm top-left highlights. No chair, drawers, computer, accessories, floor, shadow on ground or background. Clear silhouette, native sharp pixel art, suited to an HD-2D virtual office.

### studio-task-chair-review-01

Pixel Lab ID: `e3feb517-c284-420f-93b8-993ad4021ed3`. Parameters: {"width":80,"height":80,"no_background":true,"style_image":{"source_image_id":"f4b2f9f8-3d42-5a14-bfb5-253bb720140d","usage_description":"Use the matching restrained charcoal steel and warm oak desk palette, selective outlines and clean geometric pixel clusters."},"style_options":{"color_palette":true,"detail":true,"outline":true,"shading":true},"seed":221}. SHA-256: `101c0b2f0b7f2a9bd1fde40a2495dc64ef7c6f38352cbc73038fb34ce336fef2`.

Exact prompt: A single beautiful modern ergonomic swivel desk chair from behind (facing north, rear of the chair toward the camera), viewed low top-down in an HD-2D office. Compact gently tapered warm charcoal mesh back, slim black graphite frame with one understated muted amber seam, cushioned seat visible at lower edge, sturdy short five-star rolling base, clear silhouette. Center the chair within the lower two-thirds of the 80×80 canvas, about 36 pixels wide by 52 pixels high, equal native pixel grid, small distinct clusters, clean selective outlines, no floor, no drop shadow, no desk, no human, no text. Transparent background.

### studio-bookcase-review-01

Pixel Lab ID: `4ab689fe-b8da-457d-9b58-e440afc9dc80`. Parameters: {"width":80,"height":96,"no_background":true,"view":"low top-down","direction":"south","outline":"selective outline","detail":"medium detail","shading":"medium shading","seed":225}. SHA-256: `65910d3b4c3c43d491de2dd21a70de9868bef22c55d8e66a8f9a2450d3992b42`.

Exact prompt: Single sleek modern office bookcase facing straight south, upright front with only a narrow glimpse of the top shelf. Warm honey oak frame, dark charcoal shelves and a few thoughtfully arranged books in muted navy, rust, cream paper and charcoal. Narrow vertical silhouette, simple orderly shelf clusters that read at small zoom. No backdrop, no floor, no cast shadow, no text, clean crisp pixel art, selective cool outline, neutral upper-left light.

### studio-lounge-sofa-review-01

Pixel Lab ID: `446ceda1-37fd-496f-9001-60d8fe7bba4c`. Parameters: {"width":96,"height":64,"no_background":true,"view":"low top-down","direction":"south","outline":"selective outline","detail":"medium detail","shading":"medium shading","seed":227}. SHA-256: `f98216adc2ee775147a349212979a6b29d3dbb981aa6cf8c9d5de36629b27df6`.

Exact prompt: Single modern low-profile two-seat sofa front view facing south; a refined understated lounge in a contemporary creative studio. Warm charcoal blue fabric, two cinnamon and muted neutral cushions, slim warm oak base, tiny dark metal feet, rounded clean silhouette. Low top-down angle reveals the seat, perfectly horizontal legs and edges. Pixel art at native resolution, clear clustered texture, selective tinted outlines; no floor, shadows cast on ground or background. No person or text.

### studio-coffee-counter-review-01

Pixel Lab ID: `683152cb-d88e-4bf4-acb4-3b43f330abcf`. Parameters: {"width":112,"height":80,"no_background":true,"view":"low top-down","direction":"south","outline":"selective outline","detail":"medium detail","shading":"medium shading","seed":229}. SHA-256: `9ee22a928f8672267ed4ca5d1574a1059dfb5dda524b4a2791fc7480ecadf0b4`.

Exact prompt: Single isolated modern coffee station for a cozy creative office. Front-facing warm oak counter with a dark charcoal frame, slim charcoal espresso machine on top, two cream ceramic cups and a tiny jar, no text. Clean modular cabinetry and restrained pixel art details, low top-down angle shows worktop; horizontal edges. Neutral upper-left highlight, selective tinted outlines, no floor or cast shadow, no background, no people.

### copper-idle-typing-review-01

Pixel Lab ID: `9da6c897-72ab-4b8b-a837-402ec987d728`. Parameters: PixMiniMax custom, 9 frames including reference, east/north 68x68 native; crop (10,10)-(58,58), mirror east. Existing 48x48 standing idle row; group f3224ddb-1928-42ae-9ae8-9c0b40c76be0; east job a936bfa8-e02b-4665-9e43-164ba1a80237; north job 3a9aa16b-a8fe-48de-90a9-d5bc037cbb03. SHA-256: `b23decb56607626626b92f5eb5213df67cee5cc7fdff525265aa4c8539e60bd0`.

Exact prompt: A seated office coworker typing naturally with tiny alternating finger and wrist movements, elbows near torso, upright posture, subtle focus and calm breathing. The seated pose, cardigan, shoes, face, chair contact point and camera direction stay identical. Preserve centered ground anchor, same pixel grid, no moving chair, no desk, no keyboard, no floor or background. Loop smoothly.

Typing sheet reproduction: download the character export to .local/art-staging/typing.zip and run python3 scripts/pack-studio-art.py --typing. The new typing frames embed a chair; review overlap with the office chair before production approval.

User approved the Studio sprite batch for production on 2026-12-21. The catalog now exposes the studio furniture and copper character sheets as approved assets. The default office uses desk v2, task chair, bookcase, sofa and coffee counter. Desk v1 remains an approved alternative. The copper character pack is live/selectable; additional distinct character packs are a follow-up.

## Mint coworker standing appearance, 2026-12-21

The user delegated routine art review and approval for this batch. The agent approved `teammate-mint-cardigan-8dir-review-01` for authored character packs after staging it as a review candidate and inspecting it. This is **standing art only**, not a selectable character pack or a walking/working animation; no existing appearance or renderer mapping changes. The older `mara-alternate-*-48-review-01` remains review-only: its figure is visibly underscaled alongside Copper.

PixelLab MCP `create_character`, v3, 48x48, eight directions, low top-down, medium detail, selective outline, basic shading, transparent background. Character `8d27aac1-76ce-476f-889b-f0fe3eba2fcf`, group `32c51b6e-5443-40e8-9391-610b64b01d8c`, job `3e5ae1e3-85e8-467a-864b-c4794ae53a55`. One request cost two generations: balance 1990 before, 1988 afterward.

Exact prompt: Exactly one complete standing human office teammate in each single 48 by 48 pixel-art image. One person only, centered, full body and upright, head above torso, feet down. No duplicate, no lineup, no turnaround chart, no collage. Friendly, capable coworker with warm medium skin, a compact dark chestnut short side-part hairstyle, a muted mint-teal cardigan over a cream shirt, dark charcoal trousers, simple dark shoes and a tiny warm coral collar accent. Compact chibi proportions, large readable head, sturdy simple limbs, crisp chunky pixel clusters, selective tinted charcoal outlines, restrained warm office palette. Low oblique RPG camera. Neutral form shading, transparent background; no floor, cast shadow, glow, text, held objects or furniture. PixelLab creates directions separately: each view shows only that one consistent person facing its named direction.

Save the eight original 48x48 rotations from the character export as `.local/art-staging/8d27aac1-76ce-476f-889b-f0fe3eba2fcf/{direction}.png`; run `python3 scripts/pack-character-appearance.py .local/art-staging/8d27aac1-76ce-476f-889b-f0fe3eba2fcf .local/art-staging/8d27aac1-76ce-476f-889b-f0fe3eba2fcf/mint-packed.png` with Pillow. The deterministic pass preserves the frame grid, snaps visible RGB to the union of colors in approved `teammate-copper-cardigan-8dir-review-01` (SHA-256 `69a7f061f007146a822d5c3093161e7d2b0d777328c0b13f3331743c2c5b78d4`), approved `studio-file-cabinet-review-01` (`6c5504ce745fa64bc577e4cf866a6308c411fff45a4de5207ded95820eaf3b8a`), and the Mint appearance palette in `happymachines.coworker-appearances.json` (`3ff7c24ed70ecbb085541956982e98185a409472a461de0114e2bbcea1d8cd26`); it removes any alpha islands of at most two pixels. Palette has 83 colors, 5203 visible pixels snapped, zero off-palette pixels and zero alpha islands removed. The output is 192x96, four columns by two rows, in south/east/north/west/south-east/north-east/north-west/south-west order, with frame anchor [24,48]. Output SHA-256: `a584fdbae783c462ba4884d862feca5da8b3cae32163cf451d0dc2e251dfbd11`.

Original SHA-256 by direction: south `8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`; east `b124d593ac20fa382df392f7303f590aa7738fae2fd8ec42686d32fd43215773`; north `fd751bfb5fbd2ce599fdcc8ca5e30b0c6471a427841be46c8234a3affe556214`; west `c24afa9eb2d56a92838af97c9adf33c7cd721a689639691ef8caca03c4d8d47a`; south-east `63f371050b89a82c387aeadfd007ae9d6f1104072fa597fcedf11395904378ab`; north-east `5b8152dcf413e4cbe0030fba8cae91e5a1f9529fd1767b8128d1e02a2fa32e63`; north-west `8a3db84163d423916be64f624b53417795eebf22f9675d30fdc3a74046a6f811`; south-west `87d35152be4feb726999f2e4ab8bee64faae981ae3b8e3564114b16223369617`.

Review: binary alpha in all views, no floor or halo, consistent centered feet, and comparable frame height to Copper. Eight views were inspected at native size and 4x alongside Copper. An isolated review-only fixture used the actual Office renderer and Copper's render dimensions, without modifying eligibility, for morning and evening close-ups, full-room view, and workstation placement. The standing figure overlaps the chair when placed at a workstation; this is **not** approval of a seated or typing pose. PixelLab lint on the original south view reported zero errors and warnings, with informational small-cluster, banding, and possible pillow-shading notices. Local pxl trace/lint was unavailable; visual and pixel checks were used instead.

## Lilac coworker standing appearance, 2026-12-21

The current `happymachines.coworker-appearances.json` defines 16 named appearance choices with palettes and four reusable silhouette labels; these are not 16 separate coworker identities. Copper and Mint already have dedicated approved standing art. Lilac is the next missing configured appearance (`long` silhouette). This approval is for a standalone standing sheet for future authored packs only: Lilac's default procedural appearance remains selectable, but no character definition maps this new art, and there is no Lilac walk or work clip.

PixelLab MCP `create_character_pro_flash`; 48x48, eight directions, low top-down, mannequin, seed `20261220`. Style anchor: approved Mint south rotation (`8d27aac1-76ce-476f-889b-f0fe3eba2fcf`), used for scale, pixel density, outline and shading only; `color_palette=false`. Character `45ec22db-209a-45ec-9f3e-272f145d0905`, group `72205c90-ab86-44d9-bdb7-cc95bdf99a02`, job `2e475fd1-799c-4721-baee-92b57c334fe6`. One request cost six generations; balance 1988 before, 1982 after.

Exact prompt: Lilac, a distinct HappyMachines office coworker appearance. One single full-body humanoid figure per direction, standing upright with feet at the bottom-center ground contact. Warm medium skin, shoulder-length softly layered deep plum hair framing the face (clear long-hair silhouette, not the short side-part from the reference), muted lilac cardigan over a warm cream shirt, dark charcoal trousers, simple dark shoes, and one small apricot accent centered at the collar. Friendly, capable, compact chibi proportions, large readable head and sturdy simple limbs. Keep the same identity, outfit, palette and proportions across all eight directions. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading, transparent binary-alpha background. No additional people, lineup, collage, text, held items, furniture, floor, cast shadow, glow, or baked lighting. Match the reference's apparent sprite scale and pixel discipline while making Lilac clearly different in silhouette, hair, outfit color and details.

Downloaded the eight original 48x48 rotations to `.local/art-staging/45ec22db-209a-45ec-9f3e-272f145d0905/raw/Idle/rotations/`. Packed with `python3 scripts/pack-character-appearance.py --appearance-id happymachines.coworker.lilac`, preserving pixels and the 4x2 grid while snapping to the approved Copper, file-cabinet and canonical Lilac palettes. The 83-color palette changed 5321 visible pixels; zero off-palette pixels and zero alpha islands were found or removed. The 192x96 output has binary alpha, 5322 opaque pixels, inclusive bounds `[11,3,179,92]`, and per-frame ground anchor `[24,48]`. Output SHA-256: `95acaa392e739f969ebf027a1ae523b22b1a94e374be07529bea20b1d3cb8acd`.

Original SHA-256 by direction: south `616a3b38aa1d15f296a599fc32e17c5348c3e714353b5de555c506432097df01`; east `46441c3fbe77151c637de24f44716885222b1ad6aa1e4a3d606e93b4fa7e7e5b`; north `d26fa5cf44de259253b8ff8106a45b9d9cb7275c51742c0d51c54e12225469d3`; west `a8339fd782396e1875d3e102e16aa0c5712f1d53c08a375f9d16c52bce6e0e14`; south-east `483cb32c69e68678156664f3c9afc36932e49bd93d61eaea91a4d8b83387c836`; north-east `a7f2239edb7aa6ab38274212fdbf6521be90fa99d13489388a4bca82692ed931`; north-west `83369590d90c642a7c2b4988c126dbfc7589d3195a9fff430810fbdbf998bdfe`; south-west `d6f199040665dc0cccac2603308b2b65bb5e1c02271a56fb80ead805689d66a0`.

Review: the packed sheet was inspected at native size and 4x nearest-neighbor beside Copper and Mint. PixelLab lint on the south view reported zero errors and warnings; its three informational notices were 126 one-to-two-pixel clusters, possible pillow shading, and a single connected silhouette. The actual Office renderer showed Copper, Mint and static Lilac together at morning and evening lighting, focused scale and full-room scale. Silhouette and feet remained readable, with no background fringe, floor shadow or halo. The character-only approval leaves selection and motion mappings unchanged. The local pxl CLI was unavailable; provider lint plus decoded-alpha and renderer checks were used.

## Mint and Lilac directional walking, 2026-12-21

The user authorized the agent to make quality-reviewed production art decisions.
The agent reviewed and approved `teammate-mint-walk-3dir-review-01` and
`teammate-lilac-walk-3dir-review-01` for future authored character packs.
These are walking sheets only, not selectable packs or working poses; existing
procedural selections and Copper's approved art are unchanged.

PixelLab MCP `animate_character`, `mode=pixminimax`, `template_action=walking`,
eight frames per direction; no custom action prompt, seed or motion adjustments
were supplied. The provider's walking template uses the original stored
character rotations; those rotations were not overwritten. Mint character
`8d27aac1-76ce-476f-889b-f0fe3eba2fcf`, animation group
`c8b7db3d-2b2a-4bf2-a751-fc544de72645`: east job
`4ff9ed09-53a4-482f-92d1-bbcb44e7d149`, north
`c0171304-bed3-4e0b-89eb-e586a3f8f0ad`, west
`eeccdbfd-d44b-41c3-9b22-e85879d8a4e0`. Lilac character
`45ec22db-209a-45ec-9f3e-272f145d0905`, animation group
`65b12126-22c2-4dbb-ae37-28b746a06477`: east job
`e71b78dc-b3e5-4e3d-8c91-9b5f8a439df0`, north
`87492ea7-354e-4988-a9b3-f03e0051088f`, west
`e2273fb1-88fb-493f-ae49-c5f317551eaa`. Six directions cost six
generations in total; balance was 1982 before and 1976 after. The first Mint
east direction was reviewed before the other five were requested.

Export each character ZIP and run `python3 scripts/pack-character-walk.py
--appearance-id happymachines.coworker.<mint-or-lilac>
<export>/Idle/animations/HappyMachines_walking_review <output>.png`.
The original frames are 64x64 for Mint and 60x60 for Lilac; the script rejects
any visible pixels outside the centered 48x48 crop, non-binary alpha, unequal
canvases or missing frames. It does not resize, and packs east/north/west as
three rows of eight 48x48 frames with the shared per-frame ground anchor
`[24,48]`. Its palette is the same explicit 83-color union of approved Copper,
file-cabinet and the selected canonical appearance used for the standing
sheets. Mint snapped 14755 visible pixels; Lilac snapped 15500. Both have zero
off-palette pixels and zero removed alpha islands. Their respective output
SHA-256 hashes are
`b2e21800c148c8225806e63e36d2f97c6d123b4e1af2ae99d181513a0fe506ff`
and `54efcfd9d281e2a64d50a9a7cc06f560ae9b60d69d3dcfa940b9259daf4f0702`.

For source verification, the SHA-256 of the eight PNG files concatenated in
frame order is: Mint east
`d8a09255c40e13ff0d2d5d1f2f3adf00b578523357f488f46cee4911c6a14751`,
north `05918bbf5ee2b5b62f61e1dee1a59405b3b419ab43165107d21a0388e51e6888`,
west `cc49bb3c435d47bc94a45c22749be8f063d892600d42f32165c73eab994635fb`;
Lilac east `a03ba2a7e33cf9ecdc293435c1f4b22f17d4b4dcd120b337825973162584b7a5`,
north `7b43041cb108d65324ea8aaf547ab57845c9e868e2900f61fcdd3b009afa70cf`,
west `f5e5cc39ac4b36beb64565f4838e556d5aaf245d8c3ebee35c128da4f0628da3`.

Review: all 24 frames per sheet were compared at native and 3x scale with the
matching approved standing directions. All frames have distinct poses; the
cycle seam was compared with adjacent frame changes. An isolated fixture
injected review textures into the actual Office renderer without changing
catalog eligibility; all three facings for each character were inspected in
morning and evening light, including sequential room-scale frames at the
existing Copper render size and 10 fps. Feet stay near the ground anchor and
the walking silhouettes are visible, though the rear-facing stride is subtler
at room scale. No baked floor or halo was observed. PixelLab's animation score
for the original east clips was 93.7 for Mint and 85.1 for Lilac; the tool
reported singleton and near-duplicate-color notices. The local pxl trace/lint
route was unavailable. At this milestone the approval covered walking sheets
only; seated work poses and runtime selection were still pending. The separate
seated-work review and mapping are recorded below.

## Mint and Lilac seated work, 2026-12-21 · approved packs

The user authorized agent quality-review decisions and no per-candidate
human gate. Five final source jobs each cost 10 generations (50 total); the
last recorded PixelLab balance is 1905.40 remaining, with 94.60 used.
No PixelLab generation occurred during this provenance-recovery follow-up.

The exact original prompts, output asset IDs, safe request parameters, and job
dates were recovered from this session's local event log. PixelLab `get_image`
returned completed images and job IDs; `list_images` exposed truncated
descriptions. The official [PixelLab API index](https://api.pixellab.ai/v2/llms.txt)
documents `/balance` and asynchronous job-ID polling, but the reviewed public
reference does not document a general historical prompt export. The exact
source prompts below come from the captured request events, not reconstruction.
Temporary upload handles and signed URL data are intentionally not copied here.

Mint's atlas reuses the approved `teammate-mint-cardigan-8dir-review-01`
standing sheet for rows 0-1. North transfer
`6397a8ab-32c8-429b-bbee-41aad5fe4430` (output
`3533a14d-6669-5cde-a8e6-f8dfde89a4b6`) produced eight frames from approved
Copper north seated-work frames and the Mint reference. Hair-correction job
`ac0ae834-69c6-4e52-8629-673c97a5c199` (output
`658a2c9d-7c04-5d28-9393-e5f03045e6fb`) supplied north frames `[0,2,5,7]`.
Side transfer `9406cf61-c08c-416b-b895-7e29b27ca0b6` (output
`0f3e7b6a-cd24-50dc-b5ff-b78f95444047`) produced four east and four west
frames from approved Copper side seated-work frames and a Mint north
reference. Side hair-correction job
`72421770-be9e-453c-a8e8-5b062454b0d1` (output
`1bafc3c1-cea1-52e5-9191-d55c0de9c3c0`) feeds the side rows. The side frames
use a reviewed 24-row head-band correction to keep the appearance consistent
without shifting the lower-body anchor.

Lilac transfer job `dac0670e-c5a1-4510-ac3c-16c335ced4c3` produced gallery
asset `6068833c-e677-5bc5-a8d1-95589decc004` from twelve approved Copper
seated-work frames and the approved `teammate-lilac-cardigan-8dir-review-01`
reference. The 4x3 sheet maps to east frames 0-3, north 4-7, and west 8-11.
The packer maps the observed Lilac hair colors to the canonical appearance's
approved hair ramp before general palette snapping.

`scripts/pack-character-work.py` packs 48x48 frames into a 192x240 4x5 sheet:
approved standing frames in rows 0-1, then east/north/west work frames in rows
2/3/4. Both atlases use an
83-color approved palette, binary alpha, four distinct frames per direction,
zero off-palette pixels and zero removed alpha islands. Mint snapped 9881
visible pixels; Lilac snapped 10383. Output SHA-256: Mint
`cfd7509910f1864628c8d8d85b27b4391351bdb1c8ea4bbdc7edddb3d619f71b`; Lilac
`e2cc101da6277dbf5cb2ebadcb8288fa3c36e7a1cb1a43c6bc1a95e5371ff487`.
Measured bottom-contact anchors: Mint east `(26.5,47)`, north
`(22.71,47)` then `(23.5,47)` for the remaining frames, west `(20.5,47)`;
Lilac east `(26.5,47)`, north `(23.5,47)`, west `(20.5,47)`. All facings
have four unique frames and <=1px within-facing anchor drift.

Both final sheets were inspected at native scale and in the actual Office
renderer at close and room scale under morning and evening light. The seated
pose and calm upper-body motion remain perceptible at room scale; chair overlap
obscures some hand pixels, and no baked floor shadow was found. Both work
entries are approved and scene-eligible through the character-specific review
path (the generic `approveSpriteCandidate` command rejects character sheets):
explicit manifest promotion, generated catalogs, provenance tests, and runtime
pack validation. User authorization covered agent quality-review decisions.
`pxl` was unavailable in the environment, so Pixel Lab output was not routed
through `pxl trace` or lint; the pixel-level and renderer checks above were
used instead.

Mint and Lilac now have selectable authored definitions
`happymachines.studio-mint` and `happymachines.studio-lilac`. Each reuses its
approved standing and three-direction walking art and maps a four-frame, 8 fps
working clip for all three facings; reduced motion holds the first work frame.
Copper's existing authored pack and art remain unchanged. The sixteen palette
and silhouette options remain appearance choices, not a defined sixteen-person
roster. No successor identity or action family was added.

### PixelLab account usage

| Balance snapshot (UTC) | Remaining | Used |
| --- | ---: | ---: |
| 2026-12-21 08:00:22.689, before this task's first paid call | 1976.00 | 24.00 |
| Before the five final work jobs | 1955.40 | 44.60 |
| After the five final work jobs | 1905.40 | 94.60 |
| 2026-12-21 09:12:45.860, last recorded check | 1905.40 | 94.60 |

This session consumed **70.60 account units** from the first balance snapshot:
70 whole generations and 0.60 for six skeleton estimates. The five final source
jobs account for 50.00; earlier exploration accounts for 20.60. The previous
57-unit accounting omitted 13.60 of those exploratory calls and was
incomplete. The earlier workflow also exceeded the skill's roughly 10-unit
ask-first batch threshold without pausing for approval; that should have been
raised before generation. No PixelLab generation was made after the last
recorded 09:12 balance check or during this follow-up.

Final source jobs, all on 2026-12-21 UTC:

| Job | Tool | Date | Output asset | Charge |
| --- | --- | --- | --- | ---: |
| `6397a8ab-32c8-429b-bbee-41aad5fe4430` | `transfer_outfit` | 2026-12-21 UTC | `3533a14d-6669-5cde-a8e6-f8dfde89a4b6` | 10 |
| `ac0ae834-69c6-4e52-8629-673c97a5c199` | `edit_animation` | 2026-12-21 UTC | `658a2c9d-7c04-5d28-9393-e5f03045e6fb` | 10 |
| `9406cf61-c08c-416b-b895-7e29b27ca0b6` | `transfer_outfit` | 2026-12-21 UTC | `0f3e7b6a-cd24-50dc-b5ff-b78f95444047` | 10 |
| `72421770-be9e-453c-a8e8-5b062454b0d1` | `edit_animation` | 2026-12-21 UTC | `1bafc3c1-cea1-52e5-9191-d55c0de9c3c0` | 10 |
| `dac0670e-c5a1-4510-ac3c-16c335ced4c3` | `transfer_outfit` | 2026-12-21 UTC | `6068833c-e677-5bc5-a8d1-95589decc004` | 10 |

Exploration-only jobs not used in either final atlas: `animate_character`
`3ff16928-0d5a-4d9e-afad-878c4146b298` (1 unit);
`animate_with_skeleton_v3` `6df52726-e500-47a8-9415-8bb3fc0644d1`,
`246fe028-5f06-452a-8fd8-9c4b5205eec9`,
`f5326a65-27b4-4619-acce-99c5e1b7fcd1`,
`06a82e24-28eb-4d25-8a19-9d545416c46d`,
`5bac8334-e975-4e3b-b131-d597c6fdde32`, and
`9aa6afed-d7ea-4e96-b315-4685a5a8f2a0` (3 units each);
`edit_image_pixen` `b32270ce-04e6-438f-aebc-b29a613010e4` (1 unit); and six
`estimate_skeleton` jobs `1b49d26f-f549-4f19-8b80-6a7884fd57c4`,
`5a253c26-1b7a-49d1-97d9-8657a3785d62`,
`88d40127-58dd-414b-96fc-6c6099373caf`,
`41e0007f-4f60-4f3f-a035-c4a2bf5cacba`,
`b9cda727-e82e-4cac-a1b4-56005b581a9b`, and
`798b49ab-f711-44b1-89eb-29e0378e91bc` (0.1 unit each). These charges total
20.60. Requests that returned no job ID were not charged and are excluded.
Temporary upload handles and signed URL data are not included in this record.

### Exact production prompts

All five prompts are recorded in the corresponding manifest provenance too.
Each request used 48x48 output, a transparent background (`no_background=true`)
and the frame counts described above.

**Mint north transfer, `6397a8ab-32c8-429b-bbee-41aad5fe4430`:**

> Replace Copper's appearance with Mint's: short chestnut hair, muted teal cardigan, warm cream shirt, dark charcoal trousers, tiny coral collar. Keep the approved seated-typing poses, pixel scale, framing, per-frame motion, transparent background and ground/chair contact unchanged. Do not copy Copper's colors or face; do not add desk, keyboard, floor shadow, glow or extra furniture.

**Mint north hair edit, `ac0ae834-69c6-4e52-8629-673c97a5c199`:**

> Change only the character's hair to match the approved Mint coworker: dark chestnut brown, short side-part with a subtle side-swept part, not copper or red. Keep the muted teal cardigan, skin tone, proportions, outlines, seated posture, chair contact, hand movement and frame-to-frame motion unchanged. Apply the same hairstyle consistently across all eight frames. Preserve transparent background; add no furniture, floor, shadow, glow or extra details.

**Mint side transfer, `9406cf61-c08c-416b-b895-7e29b27ca0b6`:**

> These are two separate four-frame directional working clips, not one continuous turn: frames 1-4 are east-facing and frames 5-8 are west-facing. Transfer the approved Mint coworker's muted teal outfit and dark chestnut short side-part from the north-facing Mint reference; preserve each source frame's seated pose, chair, arm/hand motion, proportions and direction. Keep all frames aligned to the same bottom-center anchor. Do not add desk, keyboard, floor, shadow, glow or background.

**Mint side hair edit, `72421770-be9e-453c-a8e8-5b062454b0d1`:**

> Change only the hair on every frame to match the approved Mint coworker: short dark chestnut brown with a neat side part, muted brown rather than bright copper or red. Keep the face, skin, teal cardigan, seated typing pose, chair, arm and hand positions, directions, outline and frame-to-frame motion unchanged. Preserve one consistent hairstyle across all frames. Transparent background; add no objects, floor, shadow or glow.

**Lilac transfer, `dac0670e-c5a1-4510-ac3c-16c335ced4c3`:**

> These are three separate four-frame directional seated-working clips, not one continuous turn: frames 1-4 are east-facing, 5-8 are north-facing, and 9-12 are west-facing. Transfer the approved Lilac coworker's muted lilac cardigan and deep plum shoulder-length softly layered hair from the north-facing Lilac reference. Preserve each source frame's seated posture, chair contact, bent legs, visible forward hands, direction and frame-to-frame motion. Keep the same bottom-center anchor. Add no desk, keyboard, floor, shadow, glow or background.

The six exploratory skeleton estimates had no text prompt; their IDs and
charges are listed above. None of the exploratory outputs is referenced by
the approved production packs.

## Milestone 8: Mint and Lilac celebration loops (2026-12-21/22 UTC)

Tool: PixelLab `animate_image_pixminimax`; six completed requests at 1
generation each. The same exact motion prompt was used for every request:

> From this exact standing office-coworker pose, make a restrained, readable celebration loop: lift both hands above shoulder height, hold a small upbeat cheer, then lower the arms back to the same neutral standing pose. Feet remain fixed at the bottom-center ground anchor; preserve the character identity, outfit, face, pixel density, silhouette, outline, and existing limited palette. Keep hands empty, body within the 48x48 canvas, with no scene props, effects, or background. Use a simple four-step motion with no camera or scale change.

Common request parameters: `frame_count=4`, `no_background=true`,
`enhance_prompt=false`, `view="low top-down"`,
`initial_pose="Standing upright at rest, arms lowered close to the sides, feet planted at the bottom-center ground anchor."`.
Each request also specified the listed direction, subject description and
seed; no prompt enhancement was used.

The six staged facing images were extracted from the already-approved work
atlases, without editing those source assets:

| Character | Source asset | Source file | Source SHA-256 |
| --- | --- | --- | --- |
| Mint | `teammate-mint-work-typing-review-01` | `public/assets/hd2d/happymachines-assets/candidates/characters/teammate-mint-work-typing-review-01.png` | `cfd7509910f1864628c8d8d85b27b4391351bdb1c8ea4bbdc7edddb3d619f71b` |
| Lilac | `teammate-lilac-work-typing-review-01` | `public/assets/hd2d/happymachines-assets/candidates/characters/teammate-lilac-work-typing-review-01.png` | `e2cc101da6277dbf5cb2ebadcb8288fa3c36e7a1cb1a43c6bc1a95e5371ff487` |

| Character / facing | Source input and SHA-256 | Upload reference | Subject description | Seed | Job ID | Returned asset ID | Cost |
| --- | --- | --- | --- | ---: | --- | --- | ---: |
| Mint / east | `.local/art-staging/character-celebration-inputs/mint-right.png` — `246cf7573755e8d15cd97bffb85640820e4c925dce39dff458b99f889ce06c10` | No upload ID retained; staged PNG and digest recorded | Mint office coworker with warm medium skin, short dark chestnut side-parted hair, a muted teal cardigan, cream shirt, charcoal trousers, and a small coral collar accent | 2026122101 | `682d2e3b-6435-47a3-88e1-b01f4cde2873` | `7df693c4-9c15-5987-a72e-267ade391ca2` | 1 |
| Mint / north | `.local/art-staging/character-celebration-inputs/mint-away.png` — `3c4c9a8354e0d477fa857f3b1e3dde0477cbb413be3abecfd8f4c2effa22c79f` | No upload ID retained; staged PNG and digest recorded | Mint office coworker with warm medium skin, short dark chestnut side-parted hair, a muted teal cardigan, cream shirt, charcoal trousers, and a small coral collar accent | 2026122102 | `80210bf3-4769-4eff-ab26-cb007e8e92fb` | `38b5a550-4ea6-5187-b985-10e53f5e8782` | 1 |
| Mint / west | `.local/art-staging/character-celebration-inputs/mint-left.png` — `88064c5ef3e74a63819af102058a057b18db7a2b126c5a5b81414e2e63c7c793` | No upload ID retained; staged PNG and digest recorded | Mint office coworker with warm medium skin, short dark chestnut side-parted hair, a muted teal cardigan, cream shirt, charcoal trousers, and a small coral collar accent | 2026122103 | `9d951f7f-619a-4458-acb6-340249308906` | `56801390-b29d-51b7-b622-46abd30c4ac8` | 1 |
| Lilac / east | `.local/art-staging/character-celebration-inputs/lilac-right.png` — `fd3f9df879ce7dd1ed677cb28c55288f137db00d01557b767afa2417258a91f3` | `upload:949453d5-9b48-4a97-9ca7-01c895f3b6f1` | Lilac office coworker with warm medium skin, shoulder-length deep plum hair, a muted lilac cardigan, cream shirt, charcoal trousers, and a small apricot collar accent | 2026122201 | `01f3f361-1237-4dc2-a3cd-a8665a21b719` | `1109c457-7bbe-5415-97e9-01266165169c` | 1 |
| Lilac / north | `.local/art-staging/character-celebration-inputs/lilac-away.png` — `7c205ea144e1b051f8aeb56356b7b04780576d7e68ccf897ea0ae2d4862a1a0e` | `upload:d01660d0-df40-4508-b643-683415275b38` | Lilac office coworker with warm medium skin, shoulder-length deep plum hair, a muted lilac cardigan, cream shirt, charcoal trousers, and a small apricot collar accent | 2026122202 | `b3c63595-dfdc-4592-ae24-685dda3c1059` | `9700d411-e656-55a7-8ee1-220b78807992` | 1 |
| Lilac / west | `.local/art-staging/character-celebration-inputs/lilac-left.png` — `9a0e91d0bab59ed927cfff0b8bdfd6145e6e32f3ab84992a1b8b76dc86956d09` | `upload:8e8c5a97-fc6f-4a6b-a55a-1699efb534c7` | Lilac office coworker with warm medium skin, shoulder-length deep plum hair, a muted lilac cardigan, cream shirt, charcoal trousers, and a small apricot collar accent | 2026122203 | `9f9d42ed-77ea-45b6-ad50-7359b173e2f6` | `7f50fede-c4a5-5ca0-b72d-b0ff252a839f` | 1 |

One initial Lilac/east submission was rejected before job creation because its
inline image was truncated. It returned no job or asset ID and reported zero
charge. The retry above used the retained upload reference and cost 1
generation. The six successful requests total **6 generations**, within the
10-generation batch cap. No other PixelLab operation was charged to this
batch.

The generated five-frame facing strips were packed without changing their
sequence into 240 x 144, 5-column by 3-row atlases. Mint atlas SHA-256:
`13f77f22b610ebf0bc7a9e8b0fb596fe86c62034ac55a5212ee78c6ad5f468ab`.
Lilac atlas SHA-256:
`0a48c04493208ef6eedaae6a2a15b0693e178ff4687289d183b5635565e6448e`.
The fixed per-frame anchor is `[24,48]`; the manifest records the pixel
inspection and final digests. Both assets passed the renderer review and were
promoted through `world:character-asset-approve`. Runtime plays columns
`[0,1,2,3,4]` at 8 fps with ping-pong enabled, producing
`[0,1,2,3,4,3,2,1]`.

The post-batch balance check reported 1899.40 generations remaining and 100.60
used of the 2000-generation allowance account-wide. The balance is not a
measure of this batch alone; the six receipts above are the batch usage record.

## Milestone 9: Copper celebration loop (2026-12-21 UTC)

Tool: PixelLab `animate_image_pixminimax` (PixMiniMax H3). Three completed
requests at 1 generation each; no retries or failed jobs. The exact motion
prompt for all three facings was:

> From this exact standing office-coworker pose, make a restrained, readable celebration loop: lift both hands above shoulder height, hold a small upbeat cheer, then lower the arms back to the same neutral standing pose. Feet remain fixed at the bottom-center ground anchor; preserve the character identity, outfit, face, pixel density, silhouette, outline, and existing limited palette. Keep hands empty, body within the 48x48 canvas, with no scene props, effects, or background. Use a simple four-step motion with no camera or scale change.

Common parameters: 48 x 48 RGBA input, `frame_count=4`,
`no_background=true`, `enhance_prompt=false`, `view="low top-down"`,
`initial_pose="Standing upright at rest, arms lowered close to the sides, feet planted at the bottom-center ground anchor."`.
The source input was supplied as `first_frame_base64` (not a URL or upload);
`last_frame_base64`, `last_frame_url`, `first_frame_url`, and `project_id` were
omitted. PixelLab returned the source frame unchanged plus four generated
frames; deterministic packing retained that five-frame order.

The three unmodified 48 x 48 inputs were extracted from approved
`copper-idle-typing-review-01` (source file
`public/assets/hd2d/happymachines-assets/candidates/characters/copper-idle-typing-review-01.png`,
SHA-256 `b23decb56607626626b92f5eb5213df67cee5cc7fdff525265aa4c8539e60bd0`):

| Facing | Input file and SHA-256 | Upload reference | Exact `subject_description` | Seed | Job ID | Returned image ID | Cost |
| --- | --- | --- | --- | ---: | --- | --- | ---: |
| Right / east | `.local/art-staging/character-celebration-inputs/copper-right.png` — `0a3a8b6c33ede8e1c055350132287745c03fa8740b545c4ac2edb04d6355200b` | Inline PNG; no upload ID | Copper office coworker with warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, a small muted gold collar pin, charcoal trousers, and dark shoes. | 2026122104 | `598ff9d4-a4d3-43d1-8e42-433e1291b533` | `7a798b95-244e-56a1-853e-b643b5c844fd` | 1 |
| Away / north | `.local/art-staging/character-celebration-inputs/copper-away.png` — `07315edc834b65030b7c6ae042e06795de0658710a73c78ef1c17c637acaedf6` | Inline PNG; no upload ID | Copper office coworker with warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, a small muted gold collar pin, charcoal trousers, and dark shoes. | 2026122105 | `3eeca873-c839-4750-975a-4a5b3c7c5e40` | `ff8a98c8-1b56-583e-956c-961f67505a28` | 1 |
| Left / west | `.local/art-staging/character-celebration-inputs/copper-left.png` — `93a8a4eb364a31de944f14dc3ad6afab530c0fb16f9af40f05738acce8f25f01` | Inline PNG; no upload ID | Copper office coworker with warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, a small muted gold collar pin, charcoal trousers, and dark shoes. | 2026122106 | `f9b634bb-f5d5-4f88-bd6b-8087cd886d18` | `0346c48e-8c5a-5621-be10-5c583e114aca` | 1 |

The exact per-call `subject_description` values above were recovered from this
session's retained `events.jsonl` tool-request events by filtering for
`animate_image_pixminimax` and the three job-request entries. Only the
requested prompt parameters were read; authorization headers, image payloads
and signed download URLs were not output or copied.

The packed 240 x 144 atlas is 5 columns by 3 rows, SHA-256
`dea6e7fd1925006115968743769edc1ed9683854d8c95bb9f57d9d558d795bb9`.
Each facing uses columns `[0, 1, 2, 3, 4]` at 8 fps, looped and ping-ponged
as `[0, 1, 2, 3, 4, 3, 2, 1]`; runtime rows are right 0, away 1, left 2.
All frames are 48 x 48 with binary alpha, zero off-palette pixels, and stable
bottom-center anchors `[24, 48]`. The deterministic palette snap changed 132
pixels and removed no alpha islands. Source frame 0 is preserved exactly.

The approved atlas was reviewed in the actual Office renderer at close and
full-room scales, all three facings, and morning and evening light (12 views),
beside the approved Copper, Mint, and Lilac celebration loops. The review
confirmed readable raised-arm silhouettes, stable anchors, no fringe or baked
effects, and no browser errors. It was promoted only through
`world:character-asset-approve`; its manifest SHA-256 and approval record are
the production gate. The pack now maps the sheet to Copper's `celebrating`
activity without replacing its idle, work, or walk art.

The pre-generation balance was **1899.40 generations remaining**. This batch
used **3 generations** across three successful receipts. The post-generation
balance check reported **1896.40 generations remaining** and **103.60 used**
of the 2000-generation allowance. The account-wide used value includes usage
outside this batch. The `pxl` CLI is unavailable in this worktree. PixelLab's
animation scores were east 86.1, north 87.2, and west 87.8. A celebration
key-pose still from each facing passed PixelLab lint with zero errors and zero
warnings; its informational reports noted small pixel clusters, possible
pillow shading and, for north, possible banding. The animation lint command
accepts stills rather than full clips, so the full-loop checks use the
packer's pixel checks, per-frame visual review and actual renderer evidence
instead of claiming a `pxl` lint pass.

Remaining authored action coverage for the three selectable authored packs:

| Action family | Studio Copper | Studio Mint | Studio Lilac |
| --- | --- | --- | --- |
| Celebration | Complete | Complete | Complete |
| Coffee / break | Missing | Missing | Missing |
| Meeting / talking | Missing | Missing | Missing |

The 16 palette/silhouette settings remain appearance choices, not 16 distinct
authored identities. No coffee/break or meeting/talking generation or
implementation was started in this milestone.

## Copper coffee/break candidate (2026-12-21 UTC; rejected after re-review)

The two side-facing 48 x 48 sequences use approved
`copper-idle-typing-review-01` (atlas SHA-256
`b23decb56607626626b92f5eb5213df67cee5cc7fdff525265aa4c8539e60bd0`).
Right input SHA-256 is `0a3a8b6c33ede8e1c055350132287745c03fa8740b545c4ac2edb04d6355200b`
(upload `d43c0566-64f5-43e9-b0d9-6ffe0567ddac`); left is
`93a8a4eb364a31de944f14dc3ad6afab530c0fb16f9af40f05738acce8f25f01`
(upload `5b0b91ca-91b2-4941-9799-b21c3679af08`). Left is separately
generated, not a mirrored replacement for the different approved left pose.

PixelLab `inpaint_image_pro_flash` produced an empty-hand key pose for each
input with this exact `description`:

> Replace only the near arm with a calm bent arm connected to the shoulder and elbow, forearm gently extended forward with an empty hand at lower chest height as if holding a small mug. Preserve the existing forest-green sleeve, outline, pixel style, scale and torso. No mug, no extra hand, no background or effects.

Both requests used the upload above as `image_url`, 48 x 48 canvas,
`mask_y=26`, `mask_width=22`, `mask_height=14`, `no_background=true`,
`output_method="Modify current layer"`, `crop_to_mask=true`, and default
`background_removal_task="remove_simple_background"`; image base64, mask
image, context image, bounding box, source image ID, and project ID were
omitted. Right used `mask_x=17`, seed `2026122115`, job
`ce1c24b5-dc72-423c-9f7f-85f27f4f3568`, asset
`7bebfb71-e4ea-5c94-b5aa-50823948261c`, and output SHA-256
`c1dbdd50130eb5c5a9c9407c4da6a702532c03e09947f021e328ce29fe1e1b3b`.
Left used `mask_x=9`, seed `2026122117`, job
`d17b74c1-aebc-44e4-aa38-08f281f8eb01`, asset
`4cf75bd0-26e7-55dd-ab07-56392e81fdb3`, and output SHA-256
`8edc45aeee025de416fa8151dc463f8d57c2546dfd09ce4ceeb2432e125d12ac`.
Each cost 5 generations. In both key poses, RGBA pixels outside the mask
were unchanged; that guarantee does not apply to the generated transitions.

PixelLab `animate_image_pixminimax` then used each corresponding uploaded
source as `first_frame_url` and its inpaint result as `last_frame_url`. Both
used `frame_count=4`, `view="low top-down"`, `no_background=true`,
`enhance_prompt=false`; base64 fields and project ID were omitted. Exact
parameters:

```text
description: Gently bend the near elbow and move the empty hand forward to the final pose. Keep head, face, body and feet still; the arm remains connected.
subject_description: Copper office coworker with warm medium-brown skin, short wavy copper-brown hair, deep forest-green cardigan over a cream shirt, charcoal trousers, and dark shoes.
initial_pose: Standing upright at rest, arms lowered close to the sides, feet planted.
```

Right used `direction="east"`, seed `2026122116`, job
`d0fd63ed-f6be-479b-944e-6d10d0aa95f5`, asset
`120ff108-840f-5b90-bdd3-6555211ce8df`; left used `direction="west"`,
seed `2026122118`, job `834f0ad5-22a7-495b-a789-e09d022432e9`, asset
`c16ebc43-22cd-52fa-a179-43611ccacc43`. Each cost 1 generation and returned
five frames including its input. The ordered raw frame SHA-256 values are
recorded and checked in `scripts/pack-character-break.py`.

The separate 6 x 6 mug overlay was authored in
`art-src/copper-break-mug.px.js` using pxl commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; source SHA-256
`184ddb57555be1757fb6d07c4f1a4548120b136dc54e7687764a5b2d9932cb71`,
built PNG SHA-256
`02fcecd076ba76df042de0e4aefdbd1450aacc14c87ccd92fb5339051a6ebc28`.
Colors were sampled from approved office art. pxl lint reported no findings.
The packer checks input and mug hashes, snaps character colors to the
approved Copper palette (2 right and 13 left pixels; no alpha islands
removed), and composites the mug at these frame-local top-left coordinates:
right `(23,33), (23,33), (26,32), (30,30), (31,29)`; left, with mirrored
mug, `(20,33), (18,33), (15,32), (13,30), (12,29)`. All ten character
frames have ground anchor `(23.5,46)` before the overlay.

Tracing the raw final key poses into pxl preserved their pixels exactly.
Lint reported three categories on the right (orphan pixels, one jaggy,
47 colors) and four on the left (orphan pixels, one jaggy, 50 colors,
one near-duplicate pair). The approved right idle source itself reported
orphan pixels and 47 colors. These are not a clean character lint result;
the candidate was assessed by native-pixel and renderer review instead.

The packed 240 x 96 candidate SHA-256 is
`41d9761f89f3e45f5b0b1e52064e6e5e0441903c238d7147fb7f2b86b1df80aa`.
An isolated actual Office renderer showed both side facings at close and
room scales in morning and evening light, with frame 0 and frame 4 compared.
The animated mug replaces the fixed-position procedural steam only while a
matching authored coffee clip is selected; other facings and characters keep
their existing fallback. The return is playback of generated frames in
reverse, not newly generated frames. The approved sheet is mapped for
standing-idle Copper on the two side facings at 2 fps with ping-pong
playback; away retains the previous fallback.

This session spent 22.1 generations by receipts, including earlier rejected
representatives, estimates and retries; these four successful jobs account
for 12. The account-wide balance after those calls was 1874.30 remaining,
125.70 used of 2000, and $0.00 credits. Account use may include other work.

### Quality disposition

The preceding integration and approval statements describe the initial
review and are no longer current. The pxl trace succeeded, so its lint
findings cannot be waived using the visual-only fallback for a failed trace.
The sheet is rejected and ineligible for scene use; its original PNG,
digest, job receipts and review history are preserved. The runtime mapping
and coffee-specific visual changes were removed, restoring the pre-batch
fallback. No additional generation was used for this disposition.

All ten packed frames trigger orphan and color-count findings. Right frame 4
also has a new jaggy at `(25,36)`; left frames have a jaggy at `(30,6)` also
present in the approved left idle input. All packed left frames flag a
near-duplicate pair between mug color `#3e2e29` and source color `#42322a`.
At packed frame 4, 42 of 50 right and 57 of 64 left orphan coordinates were
also flagged in the corresponding approved input; 8 right and 7 left
coordinates are newly flagged. Pixel identity and neighborhood affect
classification: only 34 right and 49 left flagged pixels also have an
unchanged 3 x 3 neighborhood. The source inputs themselves contain 47 colors
and orphan findings, with the left source's inherited jaggy. The raw left
transition's `#0f2229` / `#142a27` pair did not survive palette snapping;
it is not the pair in the packed output. The pxl mug alone linted clean.

## Rose standing appearance, 2026-12-21

Approved `teammate-rose-cardigan-8dir-review-01` for future authored character
packs after the autonomous review below. This is **standing art only**: no
Rose definition, walking or working clip, automatic selection, or change to
existing personas is included.

PixelLab `create_character_pro_flash`, 48 x 48, eight directions, low top-down,
mannequin, seed `2026122107`. The style reference was the approved Mint south
rotation (character `8d27aac1-76ce-476f-889b-f0fe3eba2fcf`, SHA-256
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`);
`color_palette=false`, `detail=true`, `outline=true`, `shading=true`.
Reference usage: "Match sprite scale, pixel density, outline and shading only;
use the described distinct person." Character
`74ef9f72-5a9f-4e6d-80b9-eab4aaec1675`, group
`78becedf-7f25-4528-8abe-7baeab11f841`, outer job
`d1787818-76b9-423c-8394-33f517cec6ed`, first-image job
`5aa7b3bc-a48e-4ead-ab6a-361b344bb657` and rotation stage job
`7273968b-e5ac-4607-9e0b-151b9831e256`. The exact prompt and parameters
are recorded in the manifest. The first image cost 5 subscription units;
the account-wide balance decreased by 6 for the completed character, from
1866.2 to 1860.2 remaining (133.8 to 139.8 used of 2000). No additional
generation, failed paid call, dollar-credit spend or subscription change
was made during this intake and reconsideration.

Reproduce with Pillow: download the eight 48 x 48 original rotations, then run
`python3 scripts/pack-character-appearance.py <raw-dir> <output.png>
--appearance-id happymachines.coworker.rose`. The eight raw SHA-256 values
in south/east/north/west/south-east/north-east/north-west/south-west order:
`6fc716e23a4809d53b591c248e25d4f6faec13769d458ba478a91c87cd8163c8`,
`2c99f6b22ca706dc4df7e852e47ffd4113eab852fbf8dd2dfe9e1a3d2c85e694`,
`dd873048340898e191488b3fc072345b358f43d3fec16b3119897c0ebf4192ce`,
`44ac1135d7771843b9d7eab102ef02feb66571c50dd6207f7051ab331320725e`,
`f9da3c67336909884e3808a87de1602a806b0fcb6fe4deaf5b17f49228e2756c`,
`c7b08b87a97d4142c5715a4fcc5004f0fffb2395012317fb5db986610d5e6d9b`,
`378acfec9a034735b47216e04a8e5ad5e154ef030bcb3ac51e755ec045c4b065`,
`095af72d7909830b3b1ae8c146ff4be167b06bef0fd2358739191dcc557ed689`.
The 83-color palette is the union of approved Copper standing sheet
(`69a7f061f007146a822d5c3093161e7d2b0d777328c0b13f3331743c2c5b78d4`),
approved file cabinet (`6c5504ce745fa64bc577e4cf866a6308c411fff45a4de5207ded95820eaf3b8a`)
and Rose's configured palette from the appearance JSON
(`3ff7c24ed70ecbb085541956982e98185a409472a461de0114e2bbcea1d8cd26`).
The deterministic pass changed 5514 visible pixels and removed no alpha
islands; zero pixels are off that palette. The output has binary alpha,
5514 opaque pixels, 192 x 96 dimensions, 4 x 2 grid in the order above,
inclusive bounds `[12,2,180,93]`, and per-frame anchor `[24,48]`.
SHA-256: `6a35c83d7e7db1c48a629849ce99192fbf951a702d696123e62df10024d98b17`.

**Pixel review and correction of the initial disposition:** the original
rejection relied too heavily on heuristic lint counts and did not compare
approved references. `pxl` commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`
traced the raw and packed south frames with zero reported error. Rebuilding
both traces and comparing RGBA pixels found zero differing pixels. All eight
packed rotations were traced and linted at native dimensions with 64 colors;
each trace reported zero mean error. In direction order the lint flagged
43, 21, 16, 25, 45, 27, 29 and 48 low-contrast singleton-color pixels.
The same native trace of approved Mint, Lilac and Copper south frames flagged
39, 46 and 69 respectively, so counts alone do not establish a defect.
Raw south had 78 singleton-color pixels, 4 corners, 34 colors and 10
near-duplicate pairs; after palette snapping it has 43 singleton-color
pixels and 3 corners, with no color-count or near-duplicate finding.
The remaining packed views have no color-count or near-duplicate findings.

The packed south corner findings `(29,8)`, `(30,30)` and `(28,32)` occur
within hair shading and the jacket-fold/hem, not the exterior silhouette.
The south-east `(32,8)` and south-west `(16,7)` marks are in the hair;
south-east `(28,34)` is in the trousers; north-east `(17,30)` is on the
jacket/arm boundary. Inspection of the marked neighborhoods, all eight
native and 4x views, and approved Mint/Lilac/Copper comparisons found these
to be minor interior shading/line steps rather than a meaningful silhouette
or readability defect. The singleton marks include hair, face, collar,
jacket and trousers; they remain actual lint findings, not a clean lint
result. Their local contrasts and density are comparable to the references.
The palette snap also retains some very dark tinted outlines from the
approved palette; it did not introduce partial alpha or a background fringe.

The review-only fixture injected the packed standing sheet into the actual
Office renderer with the existing Copper render dimensions, without adding a
runtime mapping. Right/left/away were inspected close in morning light,
right/away at noon and evening, plus the full room in morning and a
workstation approach at morning/evening; Mint was compared at the same scale
and lighting. The outline, posture and feet remain readable in these views;
the hair and face are darker in evening light, as expected, but the
silhouette remains legible. The desk view is standing, not evidence of a
seated pose. No evening full-room or animated Rose review was performed.
Candidate approval covers only the static standing sheet.

### Acceptance evidence follow-up, 2026-12-21

The original review did not establish neutral-light or mirrored-side checks,
and only the south trace had an independently checked RGBA rebuild. The
following checks used the merged PNG with the SHA-256 above; no art was
regenerated, repainted or changed, and no paid calls were made.

- Rebuilt all eight existing packed-frame pxl traces at 48 x 48 and compared
  every RGBA pixel to the corresponding merged sheet cell. In south, east,
  north, west, south-east, north-east, north-west and south-west order,
  differing pixels were `0, 0, 0, 0, 0, 0, 0, 0`. The raw south trace and
  Mint, Lilac and Copper south comparison traces also each had zero
  differing RGBA pixels. Trace fidelity does not make the lint findings clean.
- Rechecked the merged PNG against the 83-color palette specified above:
  zero off-palette visible pixels; alpha values are exactly 0 and 255.
  Each frame is 48 x 48 with the declared shared anchor `[24,48]`.
  The lowest opaque row is y=44 or y=45 (zero-based), leaving 3 or 2
  transparent rows below the feet respectively. This is a fixed canvas
  anchor, not exact pixel-level foot contact; Mint has 2-3 rows and Lilac
  3 rows. Verify ground contact again when defining Rose's actual runtime
  mapping and animations rather than silently moving the approved art.
- In the actual Office renderer, a review-only neutral environment set the
  ambient tint and daylight colors to white and disabled the directional,
  hemisphere, local, workstation, coffee and game-core lights. This is a
  controlled ambient-only comparison, not a production lighting preset.
  Rose was shown between approved Mint and Copper with identical world
  dimensions and perspective. Her rounded hair is wider, intentionally, but
  apparent pixel density and figure height are consistent with her neighbors;
  no mixed-grid or clipping defect was visible. The 09:00 and 18:00
  renderer reviews used the normal Office lighting, not the neutral override.
  The 09:00 full-room view preserves a legible head, body and feet silhouette;
  fine facial features are not expected to remain readable at that zoom.
- A review-only sheet replaced the west cell with a horizontal mirror of the
  merged east cell; it was loaded in the actual renderer at neutral, 09:00
  and 18:00. No held item, lettering, asymmetric accessory or visible
  mirroring artifact was found. The east mirror differs from the authored
  west frame at 124 RGBA pixels; the two are not claimed to be identical.
  The approved sheet retains its original west frame and no runtime mirror
  or Rose mapping was introduced.

Durable review captures (screen crops in the lighting comparison are enlarged
3x with nearest-neighbor sampling):

- [Neutral renderer with Mint, Rose and Copper](../../../../docs/asset-reviews/rose-neutral-neighbors.png):
  SHA-256 `8c55a46ac382c3cfc026b1e1cc91d439370528529b783d03dd1a014e10622f9c`.
- [Neutral authored and mirrored sides; 09:00/18:00 mirrored side](../../../../docs/asset-reviews/rose-mirror-lighting.png):
  SHA-256 `c39ba7037568c80236a02d9634350bbbf5db2c1009a4b6001f57acbb3025430e`.
- [East, mirrored east and authored west at 6x](../../../../docs/asset-reviews/rose-side-frames.png):
  SHA-256 `6c36ad48b57d9057f0d30e1479132029d54fa15b63103904f5a59d2395e85850`.
- [09:00 Office room zoom](../../../../docs/asset-reviews/rose-morning-room.png):
  SHA-256 `bb99985e69fbe88769f8de4c8d33cd3b216ec6d1e6e246461da1d4a5ceb2fcc7`.

The finding remains approval of the standing sheet only, not a completed,
selectable or animated Rose character. The earlier generation receipt and
balance above are unchanged; the follow-up used zero subscription units.

## Milestone 5 bounded appearance batch: Gold, 2026-12-21

Gold is an original adult man as explicitly stated in the prompt; the Gold
slot label is not evidence of gender. After the documented QA, the sheet was
approved through the dedicated character-sheet gate. It is standing art only,
not a selectable pack: no Gold definition, walking or working clips, random
assignment, or persona changes are included.

One successful PixelLab `create_character_pro_flash` request used Pro Flash,
48 x 48, eight directions, low top-down, mannequin, seed `2026122110`, and
`color_palette=false`, `detail=true`, `outline=true`, `shading=true`. The
approved Mint south style reference was character
`8d27aac1-76ce-476f-889b-f0fe3eba2fcf`, SHA-256
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`; it
guided pixel density and rendering discipline, not the person or outfit.
The explicit adult-man description and exact generation prompt are in the
Gold manifest record. PixelLab character ID
`d3297e60-6e69-44cd-be14-1e7b1ad46a31`, outer job
`291ddf68-d260-4907-a8f9-5cd842cebeb4`, first-image stage
`e700188e-c456-424c-9afa-b4f60448493e`, and reported additional child stage
`17191bc0-9add-49aa-b230-c1ae4ff9d042`. The eight raw rotation hashes,
south/east/north/west/south-east/north-east/north-west/south-west:

`b9e8069a1654cd243928031965a8cb54485c76951cf4ef9d2189ee986dda0e38`,
`2c5d601e4baf1243e3c6b90d8b0386fe5454dd1efae3de91cde4141e6adfd28c`,
`46eb7e10af7b5bfd64de9a1d1c00ded354a638a232e403329c99ca0b4632e18b`,
`4b542e16aae16d7eea0f27f8b706fb0ca83a6d51d2872667d69a9c6396230096`,
`5eb461a4df9e9daf0938cf47086cd67f527836ee847fcd8b153d9ee137673504`,
`d9e52fea497d3da2da9439580573b1721fcdc0f2c54b381021497f0a7c593c36`,
`0e212d8ec0732c83673b8d3d086a6e5c1d788dd149e8c4984ed09284daee5974`,
`251ae1a795698e1e09ee5a9c9c93da81cc3fb68a75c96c57a644e4f3158663e5`.

The deterministic packer kept native 48 x 48 pixels and snapped to the
83-color union of approved Copper, the approved file cabinet and Gold's
configured palette: 4,776 pixels changed, zero isolated alpha pixels removed,
and zero visible pixels remain off-palette. Alpha is binary. Per-frame
ground-contact shifts in the same direction order were `3, 2, 4, 2, 2, 3, 3,
2`; every frame's lowest opaque row is y=47 and its fixed bottom-center anchor
is `[24,48]`. The packed 192 x 96 sheet hash is
`d1c8050a1e90f799abcb489ec214f8071f72fdbd0b7306a9ab84f742422f8b5a`.
This alignment is deterministic post-processing; the original rotations are
preserved in local staging.

`pxl trace --colors 256` rebuilt all 192 x 96 RGBA pixels exactly (zero
differing pixels). Trace fidelity was mean error 0/255 and 100.0% of pixels
within 16; the traced result used 35 colors. Lint reported **170 orphan
findings and 2 jaggies**; no pillow-shading, near-duplicate-color, or
excessive-color finding. The findings were inspected on the annotated
eight-view sheet against approved coworkers. They are real heuristic lint
findings, not a clean result or a zero-lint claim; no exterior silhouette
break or room-scale readability defect was observed.

The actual Office renderer displayed native candidate and approved Copper,
Mint, Lilac and Rose standing-sheet references together. The room contained
the selectable Copper, Mint and Lilac references plus review-only Gold; Rose
was a sheet reference only because its approved standing art has no runtime
mapping. Candidate side views were checked right-facing in the normal Office
renderer at 09:00 and 18:00, and both right- and left-facing in a controlled
ambient-only neutral fixture. The latter sets ambient and daylight colors to
white and disables direct sun, hemisphere, local and workstation lights; it
is a review fixture, not a production lighting preset. The native sheet,
consistent silhouette and feet, apparent density, no visible baked shadow or
fringe, and lighting legibility passed this review. No animation, animation
mapping or full roster coverage was reviewed or implied.

Durable renderer captures (SHA-256):

- [Ambient-only neutral, Gold right-facing](../../../../docs/asset-reviews/milestone5-gold-render-neutral.png):
  `2ecd46d5e94c8f825c6e275bc078e4b7d0962bd71d6d805793603257b7642c65`.
- [Ambient-only neutral, Gold left-facing](../../../../docs/asset-reviews/milestone5-gold-render-neutral-left.png):
  `96ed5b02a58501cf2c881880e7ba9719886038d5a2723f336ca4546ecf9a2ea6`.
- [Office at 09:00](../../../../docs/asset-reviews/milestone5-gold-render-09.png):
  `95b6a70c996e4db19cc8d0e19ac54bcd610c3a43c755486860b53a2e0e43bffa`.
- [Office at 18:00](../../../../docs/asset-reviews/milestone5-gold-render-18.png):
  `39e22ad121605f3f7a1136f78b3a38107fe4c55edc16fdd5243887ce602bad75`.
- [Additional Office capture at noon](../../../../docs/asset-reviews/milestone5-gold-render-noon.png):
  `a14f6a6d89426926fff46175738b9a38b575e6132e3522d31cd128f1eb508d3b`.

Gold cost 6 subscription generations (5 for the first image and 1 for eight
rotations), with no failed paid request. The account moved from 1,860.2
remaining / 139.8 used to 1,854.2 remaining / 145.8 used of 2,000. No dollar
credits were spent and the subscription was not changed. See the next
Milestone 5 entry for Blue, the combined batch balance, and the promotion
decision.

## Milestone 5 bounded appearance batch: Blue, 2026-12-21

Blue is an original adult woman as explicitly stated in the prompt; the Blue
slot label is not gender evidence. The distinct high braided bun, indigo
jacket, olive skin and terracotta collar detail read separately from Copper,
Mint, Lilac, Rose and Gold in the native sheet and the actual room renderer.
This is a standing sheet only, not a selectable pack: no Blue definition,
walking or working clips, random assignment, or persona changes are included.

One initial request attempt supplied a character ID where the endpoint
required an image input. It was rejected before job creation and charged zero
generations. The single successful `create_character_pro_flash` request used
Pro Flash, 48 x 48, eight directions, low top-down, mannequin, seed
`2026122111`, `color_palette=false`, `detail=true`, `outline=true`, and
`shading=true`. Its style input was the approved Mint south cell, cropped to
native 48 x 48 from `teammate-mint-cardigan-8dir-review-01.png`; crop SHA-256
`3fb460057a62d830a75c13e6b45171f63b08ba846a67af8919f0bee491fce6ef`. It
guided pixel density, outlines and shading only. PixelLab character ID
`8b48ee8f-04d4-467c-8a8b-7b2ef9d9bfa1`, outer job
`89272eb7-16ac-491e-ad81-8c08c13634f0`, first-image stage
`a09d8bb8-0f39-4bb6-abbe-5c0f6c9c10c3`, rotation stage
`9c464891-5ba7-451f-bb9d-8f56801b9aa8`. The export was created at
`2026-12-21T19:08:27.307057Z`, exported at
`2026-12-21T19:14:35.572577Z`, as version 3.1. The ZIP hash is
`30537b3bd48e789bf52632f520375a969e9b00e075e708f311d248009556b810`.

The exact generation prompt:

> Blue is the canonical appearance-slot label only; do not infer this character's gender from that name. Create an original adult woman as a HappyMachines office coworker: one complete human figure, upright and full-body, centered, with feet at a consistent ground-contact line near the canvas bottom; keep the same identity and outfit across all eight directions. Medium olive skin; deep midnight-blue hair with a distinct high rounded braided bun, short neat fringe, and two compact curls framing the temples, creating a silhouette unlike the approved short-wavy Copper, short side-part Mint, shoulder-length Lilac, short-curly Rose, and close-cropped Gold. Wear a tailored muted indigo-blue jacket over a warm cream blouse, dark charcoal trousers, simple dark shoes, and one small pale terracotta collar pin. Friendly, confident expression; compact chibi proportions, large readable head, sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No other people, duplicates, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Match the approved Mint reference only for 48x48 density, outline, shading, and pixel discipline, not its person or outfit.

The preserved raw rotation SHA-256 values, in the packer's south/east/north/
west/south-east/north-east/north-west/south-west order:

`cdfc7caa109f04a3f7bb30168706e8b28dd14a772cf1ebea5fe5580c943fa3ce`,
`8396d5aae5db29893ed98fefc0b8201de6da398f2b4a7ae00c6f15109f54eb82`,
`1ca7b48f44a505fa2d54ee0b4b1b33eb1967e464dd410d8f487e3b19585a265a`,
`4aed9410ac27e4621255f071dfe6f244bd35af9d9c9b09c40afe0d86af898c15`,
`757e367ed9834cc1f2f3971d0bcfbd65eca76cb2a02c340356db75e8fe956b54`,
`fb953bc53ce4cbdc032431c3cff3b459a42e1645de7f44ec863d07618b10632d`,
`04d52b1dfb9c978200df0fad482803f14b59bbe86d9215d4dfbb5587aeb61476`,
`95f6b51d2cbd01e117beafe2f70088a841e7130f78035b4671d578e2b142f4a9`.

The deterministic packer kept all frames at native 48 x 48, used the
83-color union of approved Copper, the approved file cabinet and Blue's
configured palette, snapped 5,065 pixels, removed zero isolated pixels, and
left zero visible pixels off-palette. The final alpha values are `{0,255}`;
the sheet has 37 visible RGB colors. Per-frame ground-contact shifts in the
same direction order were `1, 1, 2, 1, 1, 1, 1, 1`. Each frame's lowest
visible row is y=47 and the fixed bottom-center anchor is `[24,48]`. The packed
192 x 96 candidate SHA-256 is
`fc75bb436043cc547bc42f8a10e389947eab9f63f85a99c1d7058a0683503520`.
Deterministic palette snapping and ground alignment used
`scripts/pack-character-appearance.py --appearance-id happymachines.coworker.blue
--align-ground-contact`; original rotations remain in local staging.

`pxl trace --colors 256` rebuilt all 192 x 96 RGBA pixels exactly: zero
differing pixels, mean error 0/255, 100% within 16, and 37 traced colors.
`pxl lint` reported **292 orphan findings and 6 jaggies**, with no pillow
shading, near-duplicate-color or excessive-color finding. The annotation
marks cluster mainly on the high hair outline and sparse clothing/foot
clusters; inspection of the marked sheet and actual renderer did not show a
separate object, broken outer contour or room-scale readability defect. These
remain heuristic findings, not a clean result or a zero-lint claim. Under the
same trace-and-lint procedure, approved Lilac measured 287 orphan findings /
3 jaggies and approved Rose 254 / 7. Blue is close to those measured
references, but its higher orphan count remains explicitly recorded rather
than dismissed or treated as a pass threshold.

The actual Office renderer showed the native Blue sheet beside approved
Copper, Mint, Lilac and Rose references. The room showed the review-only Blue
side-by-side with selectable Copper, Mint and Lilac; Rose remains sheet-only
because it has no runtime mapping. Both Blue side facings were checked in an
ambient-only neutral fixture. The regular Office renderer was checked at
09:00 and 18:00; Blue remained legible at native room scale, visually
distinct, and without visible baked shadow or fringe. The neutral fixture
disables direct sun, hemisphere, local and workstation lights; it is review
evidence, not a production lighting preset. These captures do not evidence a
Blue animation or mapped/selectable pack.

Durable renderer captures (SHA-256):

- [Ambient-only neutral, Blue right-facing](../../../../docs/asset-reviews/milestone5-blue-render-neutral.png):
  `cfe577a8014339b052db717bbb0328896f4dc560835d4e767b92d8a459adf162`.
- [Ambient-only neutral, Blue left-facing](../../../../docs/asset-reviews/milestone5-blue-render-neutral-left.png):
  `0737154b775ff2f44f7ccbbb3b8c527e9cb8a50dd4686e6870cadb22243cf479`.
- [Office at 09:00](../../../../docs/asset-reviews/milestone5-blue-render-09.png):
  `f18daf9bf7beedb674380e3dc2525eb805d2b3104a7b8b8e45b97970ea3a2515`.
- [Office at 18:00](../../../../docs/asset-reviews/milestone5-blue-render-18.png):
  `2f75b60eafe7caaea879544c6291f00c2e703484f96c472ff1e3c048931690a4`.

Blue cost 6 subscription generations (5 for the first image and 1 for the
eight rotations); the rejected attempt cost zero. Across Gold and Blue the
batch used 12 generations total. The account moved from 1,860.2 remaining /
139.8 used to 1,848.2 remaining / 151.8 used of 2,000. No dollar credits
were spent and the subscription was not changed.

### Gold independent per-direction trace follow-up, 2026-12-21

The unchanged merged Gold sheet
`public/assets/hd2d/happymachines-assets/candidates/characters/teammate-gold-jacket-8dir-review-01.png`
has SHA-256 `d1c8050a1e90f799abcb489ec214f8071f72fdbd0b7306a9ab84f742422f8b5a`,
identical to the file at `origin/main` when checked. Independently crop the
192 x 96 sheet into eight 48 x 48 RGBA cells, row-major from the 4 x 2 grid,
in the order below. For each cell and separately for the full sheet, the
local QA used the following commands (substitute scratch paths):

```sh
node .local/tools/pxl/bin/pxl.js trace <input.png> --colors 256
node .local/tools/pxl/bin/pxl.js build <input.px.js> --out <scratch-build-dir>
node .local/tools/pxl/bin/pxl.js lint <input.px.js>
```

Compare the built PNG's decoded RGBA bytes with the input, including dimensions
and transparent pixels. All eight 48 x 48 cells rebuilt byte-for-byte exactly;
each trace reported mean error 0/255 and 100.0% of pixels within 16.
Per-facing results:

| Facing | Trace colors | Orphan | Jaggy | Excessive colors |
| --- | ---: | ---: | ---: | ---: |
| south | 16 | 19 | 0 | 0 |
| east | 21 | 22 | 1 | 0 |
| north | 14 | 8 | 0 | 0 |
| west | 22 | 14 | 1 | 0 |
| south-east | 27 | 26 | 0 | 1 |
| north-east | 25 | 29 | 0 | 1 |
| north-west | 22 | 17 | 0 | 0 |
| south-west | 27 | 35 | 0 | 1 |
| Total | — | 170 | 2 | 3 |

The full-sheet trace used 35 colors, reported mean error 0/255 and 100.0%
within 16, and rebuilt all 192 x 96 RGBA bytes exactly. Its lint reported
170 orphan and 2 jaggy findings, with no pillow-shading, near-duplicate-color,
or excessive-color finding. These are **nonzero lint findings, not a clean
result**. Lint consumes traced DSL rather than the PNG; the independently
verified exact RGBA roundtrips make those traces faithful lint inputs.

The three per-frame excessive-color flags are local frame lint heuristics, not
full-sheet flags. Comparable approved standing sheets also exceed 16 colors
per 48 x 48 frame in the same order: Mint `[25,27,19,26,31,24,24,30]`,
Lilac `[26,27,22,28,30,28,25,30]`, and Rose
`[23,23,16,21,24,19,19,22]`; Copper is higher still. They are recorded as
heuristic findings rather than a new defect. Visual inspection of the exact
trace lint annotations found mostly isolated internal clothing, hair, and
shoe clusters, with no broken outer silhouette or distinct noise object
observed. Approved art bytes did not change; QA scratch files remain local and
are not committed. No PixelLab requests were made for this follow-up.

## Aqua standing appearance, 2026-12-21

Aqua is an original adult man, as stated explicitly in the generation prompt.
This is one standing sheet for future authored-pack assembly, not a selectable
pack: no Aqua runtime definition, walking or working clips, random assignment,
or persona changes are included. The appearance is distinct from the six
previous standing designs in its compact flat-twist crown, aqua-teal pullover,
slate collar panel and ochre collar bar.

PixelLab MCP `create_character_pro_flash`; Pro Flash 48 x 48, eight directions,
low top-down, mannequin, seed `2026122112`, `color_palette=false`,
`detail=true`, `outline=true`, `shading=true`. The style image was the approved
Mint south frame at native 48 x 48, SHA-256
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`,
from PixelLab character `8d27aac1-76ce-476f-889b-f0fe3eba2fcf`. It guided
density, outline, shading and pixel discipline only. PixelLab character ID
`bb8f3ae6-1b0d-4b03-9fbb-ef8b3790a95a`, outer job
`87e95d86-3bde-4798-8b70-82be41c4d154`, creator-image stage
`ee125441-a502-47a2-a94b-6e118b5652ab`, rotation stage
`e30681bc-cf58-4bba-85e6-a9e6e8ce97eb`. The export ZIP SHA-256 is
`34b8694b1884d022abd7c0002d374e6da86600eddfe3f192726e95b4bde32ccc`.

The exact generation prompt:

> Aqua is the canonical appearance-slot label only; do not infer this character's gender from that name. Create an original adult man as a HappyMachines office coworker: one complete human figure, upright and full-body, centered, with feet at a consistent ground-contact line near the canvas bottom; keep the same identity and outfit across all eight directions. Warm medium-brown skin; short, tightly set dark espresso flat twists with a crisp stepped crown and clean temples, a compact silhouette unlike Copper's short waves, Mint's side part, Lilac's shoulder-length hair, Rose's short curls, Gold's close-cropped crest, and Blue's high braided bun. No glasses, headband, bun, or loose shoulder-length hair. Wear a deep muted aqua-teal knit pullover with a broad slate-blue collar panel over a warm cream shirt, dark charcoal trousers, simple dark shoes, and one small centered pale ochre collar bar. Friendly, grounded expression; compact chibi proportions, large readable head, sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No other people, duplicates, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Match the approved Mint reference only for 48x48 density, crisp pixel clusters, outline and shading discipline; create a clearly distinct person and outfit.

The original rotations remain in local staging at
`.local/art-staging/87e95d86-3bde-4798-8b70-82be41c4d154/`. In packer order
(south, east, north, west, south-east, north-east, north-west, south-west),
their SHA-256 values are:

`03671f41e8251a465108a7081e7e807b6ea2bde337a5fbddc01a07cb6515af41`,
`196d0a878c5a089c5f9e7694f76e085b11c7029e34d865ce95edca9a8e564be3`,
`99d2b10648717a0fe8ad5be437936a42bd740cf7c148acee0f2cf05f48bae178`,
`0f10704ccacac4a83686820743b4f040670c9164df1fd45143eadd5a70ef8272`,
`aba3d35aaa7e549afe23b9cecacbb2c98de9b80fd9ac15a90bf2341dbd7bb10f`,
`cbc5d4a153f4d31869c8218913525b44b28f068c7800011f8a8b373114aa97dd`,
`f4954420dbb13f5d47811959049cf3c451f0b4f7556082a8964eae1c7170ad28`,
`e4d66068d7868a94d5986e8956a75a92baf643491915d0f0effbd95e61dceeff`.

Deterministic palette snapping and ground-contact alignment used
`scripts/pack-character-appearance.py --appearance-id happymachines.coworker.aqua
--align-ground-contact`. The packed output is 192 x 96, exactly eight 48 x 48
frames, with binary alpha (`{0,255}`), an 83-color palette union, 5,030
pixels snapped, zero isolated pixels removed, and zero visible output pixels
off-palette. Every frame's lowest visible row is y=47 and its fixed
bottom-center anchor is `[24,48]`; ground-contact shifts were 2 pixels in all
eight directions. The review-candidate PNG SHA-256 is
`31ab3ce826067364b98a83f2727eee5e5f6c134543d842f1c5611486c322840a`.

`pxl trace --colors 256` followed by `pxl build` rebuilt each 48 x 48 facing
and the full 192 x 96 sheet byte-for-byte, including RGBA and transparency.
Each trace had mean error 0/255 and 100% of pixels within 16. `pxl lint` is
recorded below as heuristic evidence, not as a zero-findings approval rule:

| Facing | Orphans | Jaggies | Excessive-color heuristic |
| --- | ---: | ---: | --- |
| South | 54 | 4 | None |
| East | 27 | 0 | None |
| North | 17 | 0 | None |
| West | 26 | 0 | None |
| South-east | 34 | 0 | Flagged at 27 colors |
| North-east | 29 | 1 | None |
| North-west | 27 | 0 | None |
| South-west | 41 | 0 | Flagged at 27 colors |
| Full sheet | 255 | 5 | None |

No pillow-shading, near-duplicate-color, or full-sheet excessive-color finding
was reported. The nonzero orphan/jaggy and two per-frame color findings were
inspected on the annotated outputs; they cluster on hair, face, outline,
clothing and shoe pixels rather than a detached object. They remain real
heuristic findings, not a clean result or a claim that every marked cluster is
required. No broken exterior contour, borrowed/overwritten approved art,
visible fringe, baked shadow or room-scale readability defect was observed.
The source sheet has eight static directions only; this does not establish
animation quality or a complete character pack.

The actual Office `createWorld` renderer was reviewed beside approved Mint
and Gold references. The neutral fixture uses white ambient/daylight colors
and disables direct sun, hemisphere, local point and workstation lights; it
is a review-only fixture, not a production lighting preset. The reduced-motion
media preference froze scene motion during capture. Aqua's left and right
facings were checked in that fixture. The unmodified Office lighting was
checked right-facing at 09:00 and 18:00; a separate 09:00 room-scale capture
checks its relative readability in the whole room. Aqua remained legible
beside both references at native sprite scale and in the rendered room. No
walking clip or fake animation was supplied to the renderer.

Durable Office captures (SHA-256):

- [Neutral ambient-only, right-facing](../../../../docs/asset-reviews/milestone5-aqua-render-neutral.png):
  `8553a95ca84ae794b91b65760547eb0e2192795509448cbf2e229be5e219f121`.
- [Neutral ambient-only, left-facing](../../../../docs/asset-reviews/milestone5-aqua-render-neutral-left.png):
  `6b14db8ac3a020351edcf7f4482e8f93b98246b3b1854360c6ec449c9cbe9487`.
- [Office at 09:00](../../../../docs/asset-reviews/milestone5-aqua-render-09.png):
  `416d5ba266f757e0bd9545c05a6d3afba645e154294b7344f1a0a79de3ce683c`.
- [Office at 18:00](../../../../docs/asset-reviews/milestone5-aqua-render-18.png):
  `7579489b0673ac16812a570a40d08b026604c7fb7bad2b3cfd4081acc2d30d6d`.
- [Office at 09:00, room scale](../../../../docs/asset-reviews/milestone5-aqua-render-room-09.png):
  `55a9ca294fd9cd78eeca6292972939feb1c3a8142b5b2baab46708745b371c78`.

Aqua cost 6 subscription generations (5 for the first image and 1 for the
eight rotations). At that check the account showed 1,842.2 generations
remaining / 157.8 used of 2,000; no dollar credits were spent and the
subscription was not changed. The approved status applies to this standing
sheet for future pack assembly only; no runtime mapping or duplicate-free
agent-creation assignment is included.

## Plum standing appearance, 2026-12-21

Plum is an original adult woman, as stated explicitly in the generation
prompt. Its low side braid, deep-plum jacket, cream blouse and small brass
lapel pin give it a distinct silhouette and outfit beside the seven previous
designs. This is one standing sheet for future authored-pack assembly, not a
selectable pack: no Plum runtime definition, walking or working clips, random
assignment, or persona changes are included.

PixelLab MCP `create_character_pro_flash`; Pro Flash 48 x 48, eight directions,
low top-down, mannequin, seed `2026122113`, `color_palette=false`,
`detail=true`, `outline=true`, `shading=true`. The style image was the approved
Mint south frame at native 48 x 48, SHA-256
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`,
from PixelLab character `8d27aac1-76ce-476f-889b-f0fe3eba2fcf`. The initial
attempt passed that character UUID where this endpoint required an image ID;
PixelLab rejected it before creating a job and the balance was unchanged. The
successful request used the exact local Mint crop as base64 style input,
without resizing or changing its pixels. The completed provider IDs are
character `886cc643-f3dc-483c-85fa-3befa6df51e9` and outer job
`19fcf4a3-eb07-4435-bcaa-41906241ee72`. The export ZIP SHA-256 is
`19a4b78b529bfc8b1bc8bed9d547e6af00780b1eabb62df0744caec70e7de77c`.

The exact generation prompt:

> Plum is the canonical appearance-slot label only; do not infer this character's gender from that name. Create an original adult woman as a HappyMachines office coworker: one complete human figure, upright and full-body, centered, with feet at a consistent ground-contact line near the canvas bottom; keep the same identity and outfit across all eight directions. Warm light-brown skin; deep chestnut hair in a thick low side braid that drapes over one shoulder, with a clean curved hairline and a small muted-rose tie, creating a silhouette distinct from Copper's short waves, Mint's side part, Lilac's shoulder-length hair, Rose's short curls, Gold's close-cropped crest, Blue's high braided bun, and Aqua's compact flat twists. Wear a tailored deep-plum jacket over a warm cream blouse, dark charcoal trousers, simple dark shoes, and one small pale brass lapel pin. Friendly, self-assured expression; compact chibi proportions, large readable head, sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No other people, duplicates, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Match the approved Mint reference only for 48x48 density, crisp pixel clusters, outline and shading discipline; create a clearly distinct person and outfit.

The original rotations remain in local staging at
`.local/art-staging/19fcf4a3-eb07-4435-bcaa-41906241ee72/`. In packer order
(south, east, north, west, south-east, north-east, north-west, south-west),
their SHA-256 values are:

`69b1da4649c0fcc048406af1556722f1f900d6d631adc799fb1c6641d5da3aa1`,
`df48597844e94d612ac301f4aff95eba3e6475ba45c65534c1d33b716ae8e045`,
`99bf2cdabbb92b48f646c87d0950fe5fa31a37d72ebe15f0b8189e3d6dae7e98`,
`f4c295992cb7b31f7bb0baf24d71177f74605550966ca21ef623dddd8897f4bc`,
`bd26d0a3a63521d95462553e1db5454d0e98f22bd0b6c7d62094e861c98bdd88`,
`c8f9d5f19c852c4eaac7672a0f6d520ba308312eb6055043c5240e89d1d56549`,
`9371fe50b3cccf36eea58b9c78a2c9b5947930725be2c0a761018c6f2278e9eb`,
`d2c92945da73300c7fbaacdbfe8753aff7246831ba925de7e03cf5542fff38b4`.

Deterministic palette snapping and ground-contact alignment used
`scripts/pack-character-appearance.py --appearance-id happymachines.coworker.plum
--align-ground-contact`. The packed output is 192 x 96, exactly eight 48 x 48
frames, with binary alpha (`{0,255}`), an 83-color palette union, 5,222
pixels snapped, zero isolated pixels removed, and zero visible output pixels
off-palette. The sheet has 41 visible RGB colors. Every frame's lowest
visible row is y=47 and its fixed bottom-center anchor is `[24,48]`;
ground-contact shifts in the same direction order were
`2, 2, 3, 2, 2, 2, 2, 2`. The review-candidate PNG SHA-256 is
`8776ec0792ae35b91ce58df43d1fbd3d7da93af8539265ad64765a27e94d9601`.

`pxl trace --colors 256` followed by `pxl build` rebuilt each 48 x 48 facing
and the full 192 x 96 sheet byte-for-byte, including RGBA and transparency.
Each trace had mean error 0/255 and 100% of pixels within 16. The per-facing
`pxl lint` findings are recorded as heuristics, not as a zero-findings
approval rule:

| Facing | Orphans | Jaggies | Excessive-color heuristic |
| --- | ---: | ---: | --- |
| South | 58 | 0 | Flagged at 29 colors |
| East | 19 | 1 | Flagged at 28 colors |
| North | 21 | 0 | None |
| West | 30 | 1 | Flagged at 27 colors |
| South-east | 46 | 2 | Flagged at 31 colors |
| North-east | 29 | 0 | None |
| North-west | 37 | 3 | None |
| South-west | 39 | 0 | Flagged at 28 colors |
| Full sheet | 279 | 7 | None |

No pillow-shading, near-duplicate-color or full-sheet excessive-color finding
was reported. The nonzero orphan/jaggy and five per-frame color findings were
visually inspected on the individual annotated views and full-sheet
annotation. Markers cluster on hair, face, outline, collar, clothing and shoe
pixels; they remain real heuristic findings rather than a clean result. No
detached object, broken exterior contour, visible fringe, baked shadow or
room-scale readability defect was observed. For context only, approved Blue
measured 292 orphan findings / 6 jaggies, Rose 254 / 7, and Aqua 255 / 5 on
their full sheets under the same trace/lint procedure; these are not pass
thresholds.

The actual Office `createWorld` renderer showed Plum beside approved Rose and
Blue references, both standing-sheet references. The neutral fixture uses
white ambient/daylight colors and disables direct sun, hemisphere, local point
and workstation lights; it is a review-only fixture, not a production preset.
The reduced-motion media preference froze scene motion during capture. Plum's
left and right facings were checked in the fixture; the unmodified Office
lighting was checked right-facing at 09:00 and 18:00, with an additional
09:00 room-scale capture. Plum was visually distinct and legible at native
sprite scale and in the rendered room. No walking clip or fake animation was
supplied to the renderer.

Durable Office captures (SHA-256):

- [Neutral ambient-only, right-facing](../../../../docs/asset-reviews/milestone5-plum-render-neutral.png):
  `077738af5936d16203d47700bd7ea84e86c827613263f6a51f6909f556ed5ad7`.
- [Neutral ambient-only, left-facing](../../../../docs/asset-reviews/milestone5-plum-render-neutral-left.png):
  `2c1f6686039e4e4a6479d37fd8fe68a8bc5575b14291df07b8a9f986e996de1d`.
- [Office at 09:00](../../../../docs/asset-reviews/milestone5-plum-render-09.png):
  `66b2f07abf49cc32829a13043e79ec9704b25147207a0fd7b6295e4f3da534cd`.
- [Office at 18:00](../../../../docs/asset-reviews/milestone5-plum-render-18.png):
  `dad98b1c555b365ede2a521d9388d4950fdd17882e1cdb07bf4731917de9ac69`.
- [Office at 09:00, room scale](../../../../docs/asset-reviews/milestone5-plum-render-room-09.png):
  `17db3cf6d81827cd4042da63b78b0bf7060b447655b3f85b5223f946716f24c3`.

Plum cost 6 subscription generations: 5 for the first image and 1 for the
eight rotations. Before the successful call, the account showed 1,842.2
remaining / 157.8 used; after completion it showed 1,836.2 remaining /
163.8 used of 2,000. The rejected style-image-ID attempt cost zero and did not
create a job. No dollar credits were spent and the subscription was not
changed. The approved status applies to this standing sheet only; no complete
selectable pack or assignment behavior is implied.

## Milestone 5 appearance batch: Blush and Indigo, 2026-12-21

This batch adds two distinct original standing appearances to the roster:
Blush, explicitly described in the prompt as an adult woman, and Indigo,
explicitly described as an adult man. Their names are canonical appearance
slots, not gender evidence. These are eight-direction standing sheets only;
they do not add walking/working clips, complete selectable packs, runtime
mapping, or random duplicate-free assignment.

PixelLab MCP `create_character_pro_flash`; both used 48 x 48 frames,
eight directions, low top-down view, `mannequin`, seed
`2026122114` (Blush) / `2026122115` (Indigo), `color_palette=false`,
`detail=true`, `outline=true`, `shading=true`. Both used the same approved
Mint south-frame crop for density, outline, shading and pixel discipline only
(Blush run-local crop SHA-256
`3fb460057a62d830a75c13e6b45171f63b08ba846a67af8919f0bee491fce6ef`).
Blush character/job IDs:
`d2cd5d77-725e-42d5-9653-8d385830d37d` /
`06a11a27-1ad7-4e4b-a591-9ba7eb131984`. Indigo character/job IDs:
`01b64c3f-37f2-4bb6-b7ab-83c1511a8f22` /
`b18b32a4-6804-4aa8-9b72-8a988273db68`. Both provider exports report
2026-12-21 UTC. PXL trace/build/lint used local PXL commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`.

The exact Blush prompt:

> Blush is the canonical appearance-slot label only; do not infer gender from that name. Create an original adult woman as a HappyMachines office coworker: one complete human figure, upright and full-body, centered, with feet at a consistent ground-contact line near the canvas bottom. Keep the same identity and outfit across all eight directions. Warm light skin; deep chestnut hair pulled into a high, long ponytail sweeping behind the head, with one broad side-swept fringe and a clean, clearly readable ponytail silhouette. Do not use a braid, bun, or shoulder-length loose hair. Wear a tailored muted blush-rose jacket with darker mauve lapels over a warm cream blouse, dark charcoal trousers, simple dark shoes, and one small seafoam collar pin. Friendly, self-assured expression; compact chibi proportions, large readable head and sturdy simple limbs. Create a silhouette and outfit clearly distinct from Copper's short waves, Mint's side part, Lilac's shoulder-length layers, Rose's short curls, Gold's close-cropped crest, Blue's high braided bun, Aqua's compact flat twists, Plum's low side braid, and the unclassified designs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No additional people, duplicates, lineup, collage, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Match the approved Mint reference only for native 48x48 pixel density, outline, shading and pixel discipline, not its person or outfit.

The exact Indigo prompt:

> Indigo is the canonical appearance-slot label only; do not infer gender from that name. Create an original adult man as a HappyMachines office coworker: one complete human figure, upright and full-body, centered, with feet at a consistent ground-contact line near the canvas bottom. Keep the same identity and outfit across all eight directions. Medium warm-brown skin; short espresso-brown tight coils tapered at the temples and lifted into a compact angled quiff, held by a narrow matte indigo headband. Keep a clean, compact hair silhouette; no braid, bun, or shoulder-length hair. Create a silhouette and outfit clearly distinct from Copper's short waves, Mint's side part, Lilac's shoulder-length layers, Rose's short curls, Gold's close-cropped crest, Blue's high braided bun, Aqua's compact flat twists, Plum's low side braid, and Blush's long ponytail. Wear a tailored deep-indigo jacket with muted slate lapels over a warm cream shirt, dark charcoal trousers, simple dark shoes, and one small dusty-rose lapel pin. Friendly, self-assured expression; compact chibi proportions, large readable head and sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No additional people, duplicates, lineup, collage, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Match the approved Mint reference only for native 48x48 pixel density, outline, shading and pixel discipline, not its person or outfit.

The downloaded provider ZIP SHA-256 values are Blush
`866dc094ecfcce7dc1a55104001e9993006bb686ca4f0c06f67fe35c426cacae` and
Indigo `b1222832b5ff290803e5dd6d604c1df00780d4dd87ee29db1761749ec5e5a8c5`.
Deterministic packing used
`scripts/pack-character-appearance.py --align-ground-contact`. Both review
candidate sheets are 192 x 96 (4 columns x 2 rows of 48 x 48), binary alpha
`{0,255}`, all frames ground at y=47 with bottom-center anchor `[24,48]`, and
zero visible pixels outside the packer's sampled project palette. The packer
used an 83-color palette union for snapping; the final measured visible RGB
counts are 39 for Blush and 27 for Indigo. No unapproved pixel generation
source or approved-file overwrite was used.

The packed review-sheet SHA-256 values are Blush
`ddd598b273486a7ac19b01515f6ee5fde4b9b453c3c13074412d767da0671b03` and
Indigo `06eb9373eed11a9f349aceb01f5df025b653ff9aa001d90570cde691d166300e`.
Source and packed per-direction SHA-256 values (order: south, east, north,
west, south-east, north-east, north-west, south-west):

| Design | Direction | PixelLab source PNG SHA-256 | Packed 48 x 48 PNG SHA-256 |
| --- | --- | --- | --- |
| Blush | South | `ad4b72b3c8168f91094560dde1cffd2df6458be5528d9e5e7640195a91161f05` | `a0d47f86a051dd53937d09d4bfa2fba6535da4d0b8ae0881955b1b7bed2612ba` |
| Blush | East | `8255d29f536e631e4abfa1447205fb87cb7d7be657e6c9dae0f60ea71ffe2ed3` | `cf82eb16cdcda003d6d0dd54833f017ce3d8263fd208574d090a5ee87121e0bb` |
| Blush | North | `648ffa08c2663abb97cdb08e5c0d2e7abd0f458fa7ce5ca8bc8a13a8e7e8b20a` | `8fec89b8ee2854b0e2a3eefa52505482bf92ca0be6655f6484695edbff15b376` |
| Blush | West | `5d756322aff31ee5beaab6a60aaa1aeadb906862bb34f1b6fc0f756e10f6b0e4` | `afbb6ce1fd63c6d25d19c1db157c1ead99c2454aa144fbde95b6bd34363a63bc` |
| Blush | South-east | `0ab72c95a70fada500c3168d5c07cc0a1d727ff699bf3faa21dee10151929659` | `4a1d357e37aeedff58931078d6f9a2544c497748644f8cbfdead6a9748aa1e0b` |
| Blush | North-east | `89747fe1cafeb8249c0db97654e2833dcb2358bdeaee47d3307076fde7abc9a0` | `f4f30ff0c263d25849c9d590c01954b69d20a43930634b2eb361416c2a67b762` |
| Blush | North-west | `1011a6d2b0cc8598a2b1971ba82920a29f3731de1686fa375dffd6eeb73ee8da` | `025c3ce569b550494a89dafdd7047164fc0450c8c4c3d5207fc7d7f047fb12d9` |
| Blush | South-west | `775e3fc0be948ee5cd3a29605cd8026ba6fd87f657d13b64cfbec8a937c765d8` | `a2e15a89f2163a381113be5f03001135afb74b985618abc16842408e658e5e07` |
| Indigo | South | `7b0aa282585f2be0baf1af115d45c766b4ec4b963baa3205a2c8c82344a1f7f2` | `aab56e5901edfce9547e1ec2dde14a08aceacc350468defaecb76931e10ded84` |
| Indigo | East | `2b992292c98bdede8a907b88443122c39322c67bc60e1a38bb5c3900c3ae8770` | `7c61f138123dd0f5075a016599daa9d9d13da719799f1718519ff29ad15daf4c` |
| Indigo | North | `6fb924a392a574682059d95d5c14802fcec645c28c0406ed684bbb6edc40f191` | `78b8ba90ca77d2a0c6f7b57bd0a221f8e8f5c0cf9af6e89abe6f1bf589da25c9` |
| Indigo | West | `23783a600d18276125f0c4e428a832bdad3af9c253e1712f3f73316157f4baab` | `da26ac72c1354d868349659054a09553e6731c44f64163002fff14f5abb1c2e4` |
| Indigo | South-east | `95644f98d20563665094ef75aebc4e8f3260ba80e096eb02a032455bff16fe9c` | `6958cf72d04b30ca427f4eec6643e91f360e40748222a74b72fefadeea731e32` |
| Indigo | North-east | `9e1cfc6caa2e1eedc8f1b1161e7bb4541a96daa5389d71314138ae6ae5544275` | `dce0e30e3e5c765d02c28b8a276d181e2ef1c7f2e9bede5b11f0f10f5e574603` |
| Indigo | North-west | `21a217dd541c7ff2778ad7ad1b743cbe50ec77315e94629551087758e7984bf5` | `23c9a70bae079952f091f1e17f26ffeb8a502e8b9bfbd0d80dbfc9e572b7657a` |
| Indigo | South-west | `ccb283d52f51a0b32764eed54d444167aa8ad6d04029aa07cf5202e005c86f75` | `42d0ffef6c35d68b274c1ff1f6d223c5eb54df0f14c4982faa62708b8929d6d3` |

`pxl trace --colors 256` and `pxl build` were run for each source direction
and each complete packed sheet. Every one of the 16 rebuilt frames and both
sheets matched original RGBA byte-for-byte; every trace reported mean error
0/255 and 100% of pixels within 16. Per-frame/full-sheet lint was run and its
annotated overlays were visually inspected; findings are heuristics, not a
zero-lint requirement or a claim that either sheet is “clean”:

| Design | Facing | Orphans | Jaggies | Color heuristic |
| --- | --- | ---: | ---: | --- |
| Blush | South | 62 | 0 | 28 colors |
| Blush | East | 45 | 1 | 32 colors |
| Blush | North | 19 | 0 | None |
| Blush | West | 47 | 0 | 30 colors |
| Blush | South-east | 62 | 1 | 33 colors |
| Blush | North-east | 27 | 0 | 30 colors |
| Blush | North-west | 32 | 0 | 33 colors |
| Blush | South-west | 56 | 0 | 29 colors |
| Blush | Full sheet | 350 | 2 | None |
| Indigo | South | 62 | 1 | 26 colors |
| Indigo | East | 30 | 1 | None |
| Indigo | North | 9 | 0 | None |
| Indigo | West | 35 | 0 | 26 colors |
| Indigo | South-east | 51 | 0 | 27 colors |
| Indigo | North-east | 15 | 0 | None |
| Indigo | North-west | 19 | 0 | None |
| Indigo | South-west | 41 | 2 | 27 colors |
| Indigo | Full sheet | 262 | 6 | None |

No pillow-shading, near-duplicate-color, clipping, broken exterior contour,
detached object or background-fringe issue was visually identified. Marked
orphan and jaggy pixels cluster on hair, face, outline, clothing and shoes;
per-frame color findings remain recorded rather than treated as zero or
dismissed. Both candidate designs have readable, distinguishable silhouettes
beside the approved Mint and Copper references. The alternate side is shown
from its actual west directional frame, not a generated mirror.

The actual `createWorld` Office renderer was reviewed in room and focused
close views, at neutral ambient-only, 09:00 and 18:00 lighting. The neutral
fixture disabled direct sun, hemisphere, local-point and workstation-fill
lights; it is review-only and not a production lighting preset. Each capture
contains the candidate's east/west facings plus approved Mint and Copper.
Browser console/page errors and failed HTTP requests: none. Captures and
SHA-256 values:

| Design | View | Capture |
| --- | --- | --- |
| Blush | Neutral room | [PNG](../../../../docs/asset-reviews/blush-office-neutral-room.png), `5c2f367ee7224fd2acde50b1cffcea85655579f9da2175cb936dbdb9d0d84b78` |
| Blush | Neutral close | [PNG](../../../../docs/asset-reviews/blush-office-neutral-close.png), `98205245af480b84544af875a1041e7d474e95698cb2af38a7b4e0179a16d119` |
| Blush | 09:00 room | [PNG](../../../../docs/asset-reviews/blush-office-morning-room.png), `c97bbc6f3956ed781716a56b921ad9bd2be6d9e9a76d001b4733b0b4081b4d4a` |
| Blush | 09:00 close | [PNG](../../../../docs/asset-reviews/blush-office-morning-close.png), `45174850e20929ed9da7d13ad4a9b64186f7b1b5e2c8c07a28b7b427f6df68e8` |
| Blush | 18:00 room | [PNG](../../../../docs/asset-reviews/blush-office-evening-room.png), `33c2ac726180cd9e4adbd021f897824fffa701f897c23727abb3dc76eb74b2da` |
| Blush | 18:00 close | [PNG](../../../../docs/asset-reviews/blush-office-evening-close.png), `d1a4158264f999a2fd6972c7fdb0c48bcb341a0471687c834bad0eeaf4e17dde` |
| Indigo | Neutral room | [PNG](../../../../docs/asset-reviews/indigo-office-neutral-room.png), `eab8d681d4172471524d3762cf3943dd6829e3237432d280e57f19af8c2288a2` |
| Indigo | Neutral close | [PNG](../../../../docs/asset-reviews/indigo-office-neutral-close.png), `09990aed61837147f4f4c2e1267430c651dd8c6a174bd557b5b92395a17f8806` |
| Indigo | 09:00 room | [PNG](../../../../docs/asset-reviews/indigo-office-morning-room.png), `be650015f088f6fb62979283b7a239544aee47fed173ca44b8e3eaa56f7cae63` |
| Indigo | 09:00 close | [PNG](../../../../docs/asset-reviews/indigo-office-morning-close.png), `244275c629c42ef40913ba6df40e6b2ef9df457b6656151d34b0c4b29410d458` |
| Indigo | 18:00 room | [PNG](../../../../docs/asset-reviews/indigo-office-evening-room.png), `d00001d8b22d477276c262b449002ecebee4133b53716c2799e842e71e287802` |
| Indigo | 18:00 close | [PNG](../../../../docs/asset-reviews/indigo-office-evening-close.png), `7a160f1d1c525e55987bc1fa3e438a3fb371fa08298b9819cbb3a6666ea414b7` |

Both sheets passed the dedicated character-sheet review and are marked
approved for authored character packs; their approval does not grant runtime
selection or imply completed packs. The batch used 12 PixelLab subscription
generations (6 per 48px character). The post-generation balance was 1,824.2
remaining / 175.8 used of 2,000; $0 credits were spent, no generation job
failed, and the subscription was unchanged.

## Milestone 5 appearance batch: Cedar and Saffron, 2026-12-21

This batch adds two original standing appearances to the roster: Cedar,
explicitly described in the prompt as an adult man, and Saffron, explicitly
described as an adult woman. The names are labels, not gender evidence. These
are eight-direction standing sheets only; they add no walking/working clips,
complete selectable packs, runtime mapping, or random duplicate-free
assignment.

PixelLab MCP `create_character_pro_flash`; each used 48 x 48 frames, eight
directions, low top-down view, `mannequin`, `color_palette=false`, seed
`2026122116` (Cedar) / `2026122117` (Saffron). Both used the same approved Mint
south-frame crop for pixel density, clusters, outlines and shading only; crop
SHA-256:
`3fb460057a62d830a75c13e6b45171f63b08ba846a67af8919f0bee491fce6ef`.
Cedar character/job IDs:
`e236f516-4412-49fd-abd7-2ebae8827a45` /
`befc5e8a-20b3-4652-a77f-b6edd0c71b2a`. Saffron character/job IDs:
`d8040514-a0cd-4a68-ae71-d2c68753f3b4` /
`0444f7ee-b45a-4b35-9930-979916517043`. Each successful 48px Pro Flash
character used six subscription generations. Both provider exports were
downloaded on 2026-12-21 UTC.

The exact Cedar prompt:

> Cedar is a label, not a basis for gender inference. Create an original adult man as a HappyMachines office coworker, shown as one complete upright full-body figure centered in each single 48 x 48 image, feet consistently near the bottom ground-contact line, same identity and outfit across all eight directions. Medium-deep warm brown skin; dense short coiled hair with a compact rounded crown and clean tapered sides, clearly not a bun, braid, flat-twist crown, or shoulder-length style. Dress him in a muted clay-rust sleeveless tailored vest with a short upright collar over a pale sage button shirt with visible short sleeves, dark charcoal trousers, and simple dark shoes; add one small cream stitch/tab at the vest chest, no tie. Friendly, grounded expression, compact chibi proportions, large readable head and simple sturdy limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No other people, duplicate figures, lineup, text, held items, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Keep all eight turns recognizable as the same person, with stable scale and ground line. The uploaded approved Mint south frame guides only native pixel density, cluster discipline, selective outline and shading; do not copy its face, hair, outfit or colors. This is a new standing appearance only, not an animation or a completed selectable pack.

The exact Saffron prompt:

> Saffron is a label, not a basis for gender inference. Create an original adult woman as a HappyMachines office coworker, shown as one complete upright full-body figure centered in each single 48 x 48 image, feet consistently near the bottom ground-contact line, same identity and outfit across all eight directions. Warm medium-deep olive-brown skin; short chin-length naturally wavy near-black bob with a rounded silhouette and a small side-swept fringe, not a bun, braid, ponytail, or shoulder-length style. Dress her in a muted saffron-ochre sleeveless pinafore with a simple straight A-line knee-length hem over a pale sage short-sleeve blouse, dark charcoal leggings and simple dark shoes; add one tiny muted copper collar tab. No jacket, cardigan, tie, jewelry clutter, or held object. Friendly, grounded expression, compact chibi proportions, large readable head and simple sturdy limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No other people, duplicate figures, lineup, text, furniture, floor, cast shadow, halo, glow, or baked directional lighting. Keep all eight turns recognizable as the same person, with stable scale and ground line. The uploaded approved Mint south frame guides only native pixel density, cluster discipline, selective outline and shading; do not copy its face, hair, outfit or colors. This is a new standing appearance only, not an animation or a completed selectable pack.

The provider source ZIP SHA-256 values are Cedar
`7177c81743ee86afc96e64b3dc481fa902d5c4134993a6ef27459b0735c0e90e` and
Saffron
`9fbed0c419c83a6944fe97870037007a229bf1cf881b165eaf3c5b0ea12e0874`.
Deterministic packing used `scripts/pack-character-appearance.py`. Each final
sheet is 192 x 96 (4 columns x 2 rows of 48 x 48), binary alpha `{0,255}`,
with every frame's feet on row 47 and bottom-center ground anchor `[24,48]`.
The 83-color palette union was used for snapping; Cedar snapped 4,893 pixels
and Saffron 4,733; neither removed isolated pixels, and both have zero visible
off-palette pixels. Ground shifts were 2px for all Cedar frames and
`[2,2,3,2,2,2,2,2]` for Saffron in south/east/north/west/south-east/
north-east/north-west/south-west order.

Final packed-sheet SHA-256 values: Cedar
`7c57f5d8d4bf8abbe341382e03655aeabf460b52bec3bccba791d95e7bb76b09`;
Saffron
`137c018ca1958aab1602ff673b58a4dc7489fb11bf04be1ac604e54d755b00cf`.
Both sheets are approved for future authored character-pack assembly through
the dedicated character-sheet gate. This approval does not create a pack or
runtime mapping. Both use the local PXL checkout at commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Each of the eight extracted
directions and each full sheet was traced and rebuilt to exact RGBA equality;
all trace mean errors were 0/255. An initial 256-color trace request exceeded
PXL's 62-character palette limit and was rerun at 62; this was a local QA
correction, not a paid generation failure.

Per-frame and full-sheet PXL lint was run, and the annotated overlays were
visually inspected. These are heuristic pixel counts, not a zero-finding gate
or a claim that either sheet is “clean”:

| Design | Facing | Orphan pixels | Jaggies | Color heuristic |
| --- | --- | ---: | ---: | --- |
| Cedar | South | 62 | 3 | 26 colors |
| Cedar | East | 24 | 0 | 25 colors |
| Cedar | North | 37 | 0 | None |
| Cedar | West | 33 | 1 | 26 colors |
| Cedar | South-east | 55 | 0 | 26 colors |
| Cedar | North-east | 43 | 1 | 27 colors |
| Cedar | North-west | 34 | 2 | 26 colors |
| Cedar | South-west | 50 | 0 | 25 colors |
| Cedar | Full sheet | 338 | 7 | None |
| Saffron | South | 59 | 1 | None |
| Saffron | East | 26 | 1 | None |
| Saffron | North | 27 | 0 | None |
| Saffron | West | 30 | 1 | None |
| Saffron | South-east | 50 | 1 | None |
| Saffron | North-east | 21 | 0 | None |
| Saffron | North-west | 20 | 0 | None |
| Saffron | South-west | 34 | 0 | None |
| Saffron | Full sheet | 267 | 4 | None |

No pillow-shading or near-duplicate-color lint finding was reported. Per-frame
color findings for Cedar are retained above. Marked orphan/jaggy pixels were
inspected on the native frames and overlays; they cluster in internal hair,
face, clothing, outlines and shoes. No broken exterior contour, detached
object, clipping or background fringe was visually identified. Both designs
remain distinguishable beside approved Mint and Copper at native scale; the
west view is its actual authored west-facing frame, not a generated mirror.

The actual `createWorld` Office renderer was reviewed with each candidate's
east/west facings alongside approved Mint and Copper, at neutral ambient-only,
09:00 and 18:00 in close and room views. Neutral disabled direct sun,
hemisphere, local-point and workstation-fill lighting; it is a review fixture,
not a production lighting preset. Captures are 1600 x 900 PNGs. Browser
console/page errors and failed HTTP requests: none.

| Design | View | Durable Office capture (SHA-256) |
| --- | --- | --- |
| Cedar | Neutral close | [PNG](../../../../docs/asset-reviews/cedar-office-neutral-close.png), `cf565af6464c77a67be47f43e33cd0e82619dbd62e45ae66ce083bf557ed887f` |
| Cedar | Neutral room | [PNG](../../../../docs/asset-reviews/cedar-office-neutral-room.png), `ae5222d3caa0dd1cd683d0d889b62ee1621ed1924dc2529c9bbeb0cfb15652bb` |
| Cedar | 09:00 close | [PNG](../../../../docs/asset-reviews/cedar-office-09-close.png), `18c4d3c2a7d043d84e5da91df8770eaeea731198e47b13de79c470b259bdeece` |
| Cedar | 09:00 room | [PNG](../../../../docs/asset-reviews/cedar-office-09-room.png), `8e24b3b5062c90675683529076e11a2c714b1168e8df19df3460b483fa1b41d8` |
| Cedar | 18:00 close | [PNG](../../../../docs/asset-reviews/cedar-office-18-close.png), `4d0c7496c03260ccfb72e96537250f8041cbbb3cf10e815af6766a752f5b0bc7` |
| Cedar | 18:00 room | [PNG](../../../../docs/asset-reviews/cedar-office-18-room.png), `d7e1708ac90da86baf36524ec3ff338ca5c61df9c6dac2991171809ccf99a377` |
| Saffron | Neutral close | [PNG](../../../../docs/asset-reviews/saffron-office-neutral-close.png), `eb3268cdcb6754a28732bad2250884a01960030061b5935cd1202fdd101a5cbb` |
| Saffron | Neutral room | [PNG](../../../../docs/asset-reviews/saffron-office-neutral-room.png), `b0abc7006a6aaf6bd5b56d9a06eee0fe63fd54b577d8b55c50b54fb54a19d8aa` |
| Saffron | 09:00 close | [PNG](../../../../docs/asset-reviews/saffron-office-09-close.png), `eb08014f631f7be92a819cd7a5ece7659c7bfde282d94a512302dc330952f158` |
| Saffron | 09:00 room | [PNG](../../../../docs/asset-reviews/saffron-office-09-room.png), `137d31a91561fa5267024daf1d0e99bb06254ed4e64125d3a2b82642b9db79c3` |
| Saffron | 18:00 close | [PNG](../../../../docs/asset-reviews/saffron-office-18-close.png), `6b73a88dcda4003c3278ad8cc0c03740e2b0576e893971115c6b69c0cae243cc` |
| Saffron | 18:00 room | [PNG](../../../../docs/asset-reviews/saffron-office-18-room.png), `ed0d1c91113dbbcda0589bbcbe110ea27b85bf52c2c1f889d83fc71df1dbf72c` |

This batch used 12 PixelLab subscription generations (six each). The account
started at 1,824.2 remaining / 175.8 used and ended at 1,812.2 remaining /
187.8 used of 2,000. No generation job failed, no dollar credits were spent,
and the subscription was not changed.

## Milestone 5 appearance batch: Seafoam and Violet, 2026-12-21

This batch adds two original standing appearances: Seafoam is explicitly
described in its prompt as an adult man; Violet as an adult woman. The labels
and visual appearance are not gender evidence. Both sheets were later
autonomously approved for authored character packs through the dedicated
character-sheet workflow. Neither is a complete animation pack or runtime
mapping.

PixelLab `create_character_pro_flash` exports record 48 x 48 frames, eight
directions, low top-down view, mannequin template and provider creation time.
The source archive does not record a seed, `style_options`, or style-image
upload ID; none is inferred here. Both prompts refer to the approved Mint
48 x 48 reference (reference PNG SHA-256
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`).

| Design | PixelLab job ID | Character ID | Provider created at (UTC) | Source ZIP SHA-256 |
| --- | --- | --- | --- | --- |
| Seafoam | `ff8d7943-a43f-4b0b-ac4d-359e108af9cb` | `2b06a676-0070-47a6-bf0c-16805beeecd1` | 2026-12-21 21:58:35.497604 | `1115832213b6b2ef04a548acf39699fad9a9b07b17750841970ceb77d2329e35` |
| Violet | `804413a2-a863-42ca-93a2-7ad48bbbd6f1` | `c8a6b6e7-9d85-4069-ac4d-8cc1141a2b42` | 2026-12-21 22:12:23.736538 | `14430270b489154c2c1541c0f0b69d0eed76ced226da6433a9e47b11d2feba50` |

The exact Seafoam prompt:

> Seafoam is a palette-slot label only; do not infer gender from the name or appearance. Create one original adult man as a HappyMachines office coworker: one complete standing human figure centered in each single 48 x 48 view, same identity and outfit across all eight directions, feet consistently at the bottom ground-contact line. Medium-deep warm brown skin; shoulder-length dark blue-black locs swept back and gathered into one broad low side tie resting over the shoulder, distinctly not a braid, bun, headband, flat twists, short coils or ponytail; a compact, neatly shaped beard and moustache clearly visible in front and side views, no glasses. Wear a muted seafoam-green short-sleeved split-hem tunic over a warm cream undershirt, a narrow dark-charcoal belt, straight charcoal trousers and simple dark shoes; add one small warm-apricot collar stitch. Make the tunic's vertical silhouette distinct from the existing cardigans, jackets, pullovers, vest and pinafore. Friendly, grounded expression, compact chibi proportions, large readable head and sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No additional people, duplicates, lineup, collage, text, held items, furniture, floor, cast shadow, halo, glow or baked directional lighting. The approved Mint reference guides only native 48 x 48 density, outline and shading discipline, not this person's face, hair, outfit or palette. Standing appearance only; no animation or completed selectable pack.

The exact Violet prompt:

> Violet is a palette-slot label only; do not infer gender from the name or appearance. Create one original adult woman as a HappyMachines office coworker: one complete standing human figure centered in each single 48 x 48 view, same identity and outfit across all eight directions, feet consistently at the bottom ground-contact line. Warm light peach skin; short rich chestnut-brown cropped bob with a strong side part and one broad outward-flipped temple lock, distinctly not a bun, ponytail, headband, locs, braids or long waves; no glasses. Wear a muted lavender-violet asymmetrical wrap tunic with a short side-slit hem over a charcoal-violet underlayer, a narrow golden sash at the waist, dark tapered trousers and simple dark shoes; add one tiny pale-gold shoulder clasp. Make the wrap-tunic silhouette distinct from the existing cardigans, jackets, pullovers, vests, overalls/pinafore and Seafoam tunic; no skirt or long coat. Friendly, grounded expression, compact chibi proportions, large readable head and sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No additional people, duplicates, lineup, collage, text, held items, furniture, floor, cast shadow, halo, glow or baked directional lighting. The approved Mint reference guides only native 48 x 48 density, outline and shading discipline, not this person's face, hair, outfit or palette. Standing appearance only; no animation or completed selectable pack.

Source direction PNG hashes from the provider exports:

| Direction | Seafoam SHA-256 | Violet SHA-256 |
| --- | --- | --- |
| South | `c903c795c7382f96cb847132fe84373768dbe8a02d96c083b211ea0c4d3a8d47` | `3efba27a5faa13f525036bef2baad14fa6c8fd5fd63710b81b0b42e8de2e0843` |
| East | `46577b39d77cb648b890485bdc0df7d2b08d98ef0c8a1fc6aaa24b16d3b4f20a` | `7af86ac739c9c11b16551337af03112102fb1815ad1acf95ca7fb9a9a9ebea8a` |
| North | `38700735703579c3942d3d63cbbc715521495d22f87036cc45f344e1da0ef11f` | `3c66c4edb06dc9ed2d4e516d962383955b7377dfa53f90c85b8db016ce149391` |
| West | `99cd48f0c023726c2d611749b969c9dd164384defd6e344fedc3276954036021` | `d04138c1e20284e3194cf58229097021f9db38e7417903b9aaea219208f33c5c` |
| South-east | `44ea2a5626db4e9ee112c05dde63afd35be6c2a979676cd5583f05302d70227c` | `98b19c873e6513443e815b2a155180c989a0762497f5c0c9177164bf87680611` |
| North-east | `f1c5aea81918ba15d5cfa6a91e5254216cbe8c170dd64ac73fd86716cd82fec6` | `e30d0e5a6482084acbd3e5412da3e9675c4d57abf1a47c939885b400998b4f09` |
| North-west | `2a4c24d5d4fa1a46806166b72d2df0a3d4e944c078a52b77e71795778b03232c` | `811274343657d83280abfcd5721ff77ce4d8dcf9f964a398002ebaf9790e9e5b` |
| South-west | `54b73c740a0be7a4657c3c41391ffa35b721468ce52297647021bc44d8ee41f1` | `0c33e88b274976649060083371b5ddaefd6e079f7e329cd41e46ca8d778cd6ac` |

Deterministic packing used `scripts/pack-character-appearance.py` with the
83-color project/appearance palette and per-frame ground-contact alignment.
Seafoam snapped 5,245 pixels and removed 0 isolated pixels; Violet snapped
5,434 and removed 0. Both have zero visible off-palette pixels. The final
Seafoam sheet uses 37 colors and has 5,246 opaque pixels; Violet uses 33 colors
and has 5,434 opaque pixels. Both sheets are 192 x 96 (4 columns x 2 rows of
48 x 48), use binary alpha `{0,255}`, and put every frame's lowest visible
pixels on row 47 with the fixed bottom-center anchor `[24,48]`.

| Design | Inclusive bounds | Ground shifts in south/east/north/west/south-east/north-east/north-west/south-west order | Packed-sheet SHA-256 |
| --- | --- | --- | --- |
| Seafoam | `[12,4,176,95]` | `2,2,3,2,2,3,3,2` | `ea89f0dfd3abce5ebc3dbe3ec831d9c67b8b37a2a864c843f2a24135be74407a` |
| Violet | `[12,5,180,95]` | `2,2,2,2,2,2,2,2` | `e1e23288fb43fc7e781633bb74c1f699064e8f96f82af3d1ff8d54a269bea033` |

PXL at commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e` traced and rebuilt
each final packed direction and the complete sheet. Decoded RGBA pixels match
exactly for all eight directions and each 192 x 96 output. Violet's raw east
source had nonzero RGB beneath fully transparent pixels; there were zero
visible-pixel differences, and deterministic packing canonicalized those
transparent pixels to `(0,0,0,0)` before the exact final rebuild. The west
views are the provider's authored directions, not mirrored east frames.

Per-frame and full-sheet PXL lint ran. The findings below are counts emitted by
the heuristic linter, not a zero-finding acceptance threshold. Annotated
overlays for all eight directions and each sheet were visually inspected;
markers are concentrated in internal hair, face, clothing and shoe detail.
No broken exterior contour, detached object, clipping or background fringe
was visually identified. No pillow-shading finding was reported.

| Seafoam | Orphan flags | Jaggy flags | Color-count heuristic |
| --- | ---: | ---: | ---: |
| South | 72 | 3 | 29 |
| East | 39 | 1 | 29 |
| North | 37 | 0 | — |
| West | 35 | 0 | 26 |
| South-east | 63 | 0 | 28 |
| North-east | 36 | 0 | — |
| North-west | 42 | 0 | — |
| South-west | 65 | 1 | 28 |
| Full sheet | 389 | 5 | — |

| Violet | Orphan flags | Jaggy flags | Color-count heuristic | Near-duplicate pairs |
| --- | ---: | ---: | ---: | ---: |
| South | 66 | 0 | 27 | 1 |
| East | 63 | 0 | 26 | 1 |
| North | 56 | 0 | 25 | 1 |
| West | 53 | 1 | 30 | 1 |
| South-east | 59 | 0 | 30 | 1 |
| North-east | 47 | 1 | 26 | 1 |
| North-west | 50 | 0 | 27 | 1 |
| South-west | 66 | 0 | 29 | 1 |
| Full sheet | 460 | 2 | — | 1 |

The Violet near-duplicate report is the same color pair repeated across
facings (`#6c4738` and `#6f483a`), not eight distinct pairs. Color-count
warnings are PXL heuristics; the palette check independently found zero
off-palette pixels. Neither design is described as “lint clean.”

Both candidates were compared at native 48 x 48 scale with approved references
and in the actual `createWorld` Office renderer beside approved Copper, Mint
and Lilac. The renderer shows idle only, with no speaking, workflow or
recovery cue. Its existing standing-idle steam fallback remains visible; it is
not a new character animation or evidence of a coffee action. The gold ring
marks the review fixture's selected character. One 508 x 402 capture per
design records neutral ambient-only lighting, 09:00 and 18:00. Neutral is a
review fixture, not a production lighting preset. Browser console/page errors
and failed requests: none.
Seafoam reads as a muted sage/gray-green after the documented palette snap,
but remains distinct from the approved designs; Violet's short chestnut bob
and wrap-tunic silhouette remain distinguishable from the existing styles.

| Design | View | Durable Office capture (SHA-256) |
| --- | --- | --- |
| Seafoam | Neutral | [PNG](../../../../docs/asset-reviews/seafoam-office-neutral.png), `d4f2d69f9d36360f81c371ac6801eccb534063af6bca41d4a72614d3a332fb82` |
| Seafoam | 09:00 | [PNG](../../../../docs/asset-reviews/seafoam-office-morning.png), `190b5d95aa391948e1a5a188c30edc270bf2a06771aa181f6a8fd3b59a2f6542` |
| Seafoam | 18:00 | [PNG](../../../../docs/asset-reviews/seafoam-office-evening.png), `d5a2697a306df3cae4ca10d5a6fc966fb3ed49b4bb6c6cd01081f6f48741b350` |
| Violet | Neutral | [PNG](../../../../docs/asset-reviews/violet-office-neutral.png), `20db83c982e00552a088b275274d7c4f6797bf446efaaac54a312fc3b55347ca` |
| Violet | 09:00 | [PNG](../../../../docs/asset-reviews/violet-office-morning.png), `4532e39555edf5af8b8a9106d73f0d419798add3d1ddc997afed335ca747db7e` |
| Violet | 18:00 | [PNG](../../../../docs/asset-reviews/violet-office-evening.png), `afd4dec04458b86073d7ba52ec4410dd0e2ee66cb87f1226e86beb9bf0d887b6` |

Each 48 x 48 Pro Flash character used six subscription generations, 12 total.
The verified balance moved from 1,812.2 to 1,800.2 remaining (199.8 used of
2,000); $0 dollar credits were spent, no generation job failed, and the
subscription was unchanged. The sheets are approved appearances only, not
completed packs or selectable runtime identities.

### Autonomous approval disposition

On 2026-12-21, both sheets passed the native-scale and actual Office-renderer
review and were promoted with `scripts/approve-character-sheet-candidate.mjs`.
The approval method recorded in each manifest entry contains the full review
rationale. Review covered all eight authored directions against the prior
roster, binary alpha, fixed 48 x 48 grid and `[24,48]` anchor, zero visible
off-palette pixels, exact PXL trace/rebuild for every direction and packed
sheet, and visually inspected per-frame/full-sheet heuristic lint. Seafoam's
389 orphan/5 jaggy findings and Violet's 460 orphan/2 jaggy findings (plus
color-count warnings and one repeated near-duplicate pair) were treated as
heuristics; no exterior contour break, detached object, clipping, or fringe
was found. West views are provider-authored, not mirrored.

The six durable `createWorld` captures above show each design beside approved
Copper, Mint, and Lilac in neutral, 09:00, and 18:00 light. Native frames and
room-scale renders were compared for readability. Only standing idle is shown;
the existing steam fallback remains and is not evidence of speech or a coffee
action. The source export does not contain a seed, `style_options`, or style
image upload ID; these remain explicitly unavailable and were not inferred.
Known provider parameters, exact prompts, job/character IDs, source and output
hashes remain recorded above.

Approval permits future authored packs only: the two sheets have no animation
clips, complete packs, character-definition mapping, or runtime assignment.

## Milestone 5 appearance batch: Olive, 2026-12-21

Olive is one distinct standing appearance for future authored packs only.
The [immutable request](../../../../docs/asset-reviews/olive-generation-request.json)
contains the exact 1,700-character prompt and all supplied arguments.
It explicitly describes an adult man. Its UTF-8 prompt SHA-256 is
`ba2b90bbb65898c8ad1ef1c2b0f962d95bc879f913959fae6dcd9bbc561d9404`.
The provider export's complete prompt and character ID match that request;
the exported metadata does not report a seed. Requested seed `2026122126`
therefore remains unverified on the provider side. The
[generation receipt](../../../../docs/asset-reviews/olive-generation-result.md)
records the response, job stages, identity, balance and limitations.

PixelLab Pro Flash returned job `7d062ad7-7e71-4d25-bfb3-4f50d6f9306b`,
character `c477347b-3233-46c5-8019-d73e6a95f32b`, group
`9cef71d4-88dd-4119-bd3c-ac7017a77a53`, and image
`7b6b79ad-24be-577d-b33d-c438673fee4a`. The raw ZIP digest is
`eb45a24d1fe7e90885203a92fab282946c48042af632151f58f9e42caf5a7057`.
The approved Mint south style reference digest is
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c8274`.
The eight raw 48 x 48 PNG hashes are:

| Facing | Source PNG SHA-256 |
| --- | --- |
| South | `a94dfcbf6a97192a689764f0d50b1ec25a8313ba4ad1be50176ee08039fd8f9d` |
| East | `002065e0a40f279ac08c41d603b6e38016a80a86dfa4c0bc96c75ec8ccca5711` |
| North | `53b40fa82772379094e0b6762fbdf77b567e6d13e996ded99fba7d6526fe7f97` |
| West | `a4426331c9ef6f05cae6c1f5a11271a1f1e160bf67dd7c36d54ba2ec06de0352` |
| South-east | `93a2dfe1c9f8e0a81ff5c99fbe40577ebb37c665a4c03dda9e435fda4c4384f1` |
| North-east | `61cb321d1648d90aa2823da86ad3d330dbdf54e253b85de5eb6fc272910455df` |
| North-west | `815cff31f2629eef3bc21146f90e1b79c5549d59d7494b68b0f5e8156aa9a360` |
| South-west | `82301f5654aca9a9e9b4333b0dfbaaea4cf5dffff2b9200c4b93cc1395aa52e8` |

`scripts/pack-character-appearance.py` used the 83-color
`happymachines.coworker.olive` palette with ground-contact alignment. The
192 x 96 packed PNG has digest
`e9a8e4eac1ccc7d82f3385d3106842828ecb9af59eeeff6dccbff70c90f66bfb`.
The script snapped 5,089 pixels, removed zero isolated pixels and shifted
south/east/north/west/south-east/north-east/north-west/south-west by
`2,2,3,2,2,3,3,2` pixels. Independent inspection found binary alpha,
5,089 opaque pixels, 41 visible colors, zero pixels outside the allowed
palette and bottom row 47 occupied in each frame. The anchor is `[24,48]`.
Both side views are provider-authored, not mirrors.

PXL commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e` traced and rebuilt
each final frame and the entire sheet with up to 64 colors. All nine rebuilt
images match their sources byte-for-byte in decoded RGBA pixels. Heuristic
lint is not clean; counts below are flagged pixels/corners, not errors or a
zero-lint requirement. The colors flag denotes PXL's small-sprite palette
heuristic. No pillow-shading finding was reported.

| Facing | Orphan flags | Jaggy flags | Colors flag |
| --- | ---: | ---: | --- |
| South | 58 | 2 | yes |
| East | 40 | 0 | yes |
| North | 27 | 0 | no |
| West | 36 | 0 | yes |
| South-east | 53 | 0 | yes |
| North-east | 21 | 1 | yes |
| North-west | 19 | 1 | yes |
| South-west | 66 | 1 | yes |
| Full sheet | 320 | 5 | no |

The lint overlay marks face, glasses, beard, clothing and shoe clusters. The
native sheet and overlay were reviewed: no detached exterior pixels, fringe,
floor shadow or missing limbs were observed. The
[16-design contact sheet](../../../../docs/asset-reviews/olive-roster-contact.png)
(SHA-256 `f68d1b14db612501ffd19476d39963b212c65f0cc3c60cdaf4a49bad93a7d266`)
shows Olive's distinct bald silhouette beside all previously approved designs.

An isolated fixture used the actual `createWorld` renderer with Olive's
authored east and west, a mirrored east comparison, and approved Mint and
Copper, at room and focused scales. The neutral fixture disabled direct sun,
hemisphere, workstation fill, local point lights, sun shafts and pools and
used white ambient light; existing floor-lamp, screen and coffee glow remain,
so it is **ambient-focused**, not a pure ambient-only render. Morning and
evening use the unmodified room lighting at 09:00 and 18:00. The existing
idle steam fallback remains visible. Captures had no page errors, browser
console errors or failed requests.

| View | Capture | SHA-256 |
| --- | --- | --- |
| Neutral focused | [PNG](../../../../docs/asset-reviews/olive-office-neutral-close.png) | `e76f4fe0fb9bcfe72ab367e2bc65d1c3b52cbf4a296fc78aa83fbe7c75d27ac8` |
| Neutral room | [PNG](../../../../docs/asset-reviews/olive-office-neutral-room.png) | `49cb895a19b96a1be7a242e2d0d38ed3c4616a0392a33f8281dbd09c9c721acf` |
| 09:00 focused | [PNG](../../../../docs/asset-reviews/olive-office-morning-close.png) | `51278d2eb3424d902941da3ff107b489e08c625a185c4062d8d3d52e3448f4a1` |
| 09:00 room | [PNG](../../../../docs/asset-reviews/olive-office-morning-room.png) | `a2d887390dcd8e2acb435b7d2f92b041ff5b1ddd866a46385a00dc0a5a06285f` |
| 18:00 focused | [PNG](../../../../docs/asset-reviews/olive-office-evening-close.png) | `947c391f4791f85934557b9edb87d76fe08e583086b0cb07961e2c30849752d4` |
| 18:00 room | [PNG](../../../../docs/asset-reviews/olive-office-evening-room.png) | `268cd4c06e799bd3d732c9a1a6fc3ac187000e8825e701d5e00bc3d7a318d18b` |

The sheet was promoted through the dedicated character-sheet approval gate.
It supplies no completed selectable pack, animation, assignment or runtime
mapping. One six-generation job was used, with no paid retry.

## Milestone 5 appearance batch: Terracotta, 2026-12-21

This bounded batch yielded one distinct standing design, Terracotta. Its
prompt explicitly describes an adult man; the palette-slot label and pixels
are not gender evidence. The approved sheet is for future authored-pack use
only. It adds no animation, complete pack, runtime selection, or
duplicate-free assignment.

Both completed PixelLab exports contain the same Terracotta prompt, seed, and
adult-man description. The second intended design, Olive, was not produced.
Only the later export was selected and approved as the unique Terracotta
identity; the first export is retained locally as a paid duplicate and is not
staged as another character.

| Result | Job ID | Character ID | Provider-created UTC | Exported UTC | Raw ZIP SHA-256 | Packed PNG SHA-256 |
| --- | --- | --- | --- | --- | --- | --- |
| Duplicate; not staged | `4a8f7f88-dd33-4490-982a-4c3cf369cabc` | `10ac6e02-afa5-4f84-8896-f43e58d8c207` | 2026-12-21 23:09:55.526029 | 2026-12-21 23:12:43.241140 | `9242b7299c81f91fc7e8c746b2ded2e1d261c38079936808169f6b155e1ed166` | `b1fa26dd12b15af5309ef89a3b187c2fcae8bd7a04188ef155c08ccfd42367b6` |
| Selected and approved | `e6b8c436-43ce-44e7-9363-ef1501e71eb0` | `d0277f7a-028d-462f-bdd4-b81e820bd3d1` | 2026-12-21 23:10:26.504934 | 2026-12-21 23:12:44.337770 | `05019ea47487ce678bf185cdc066b217acfbf2b50816ad197cb02851e34439d0` | `af4e68af3ec4a3e9765644b5d5dedfc77a7c9e53bdd900eec77ec7607478c676` |

The duplicate provider output group is
`a3db336a-f4a9-427d-a92c-6804c3e97484`; the selected output group is
`8af651a5-e8bd-4b9e-919a-0e452ab01589`. The selected provider output's raw
PNG direction hashes are:

| Direction | Source PNG SHA-256 |
| --- | --- |
| South | `bc94635f0aeafe9ab86960c623245554633af3095ebd6668130eef5e47b62de6` |
| East | `c7b391b26a2b65649137707a01b1849abb309f4e5b17cbf7cf5d6c1b44fdd3b1` |
| North | `a2672644fc2d490f9734a2622a64ddae6e56a18e048c2bb6ba194463bd01dae0` |
| West | `fe9daac421b96de75b5635ceb24b122f0d3405ec152c67ce14b33658f8e24f01` |
| South-east | `948246e9201c20306546135590104ec2c3ec02a857359b7ad5a6457c102a27ae` |
| North-east | `f9c5110ff7c34e72ce7c5b9b522460adbeeb9ca5732e37cb781ed47db86c957f` |
| North-west | `58d202b9372637e99ba344d38205a09b98e7b2c86e76334d4021a1e4110a1d61` |
| South-west | `503acfff8c97fdd0ea365c067273e62bb3e172011d9f7719b39c7342f55daca6` |

The exact shared prompt recorded in both completed provider exports:

> Terracotta is a palette-slot label only; do not infer gender from the name or appearance. Create one original adult man as a HappyMachines office coworker: one complete standing human figure centered in each single 48 x 48 view, same identity and outfit across all eight directions, feet consistently at the bottom ground-contact line. Warm medium-brown skin; short dark charcoal hair swept into a soft high side wave with a few silver-gray temple pixels, distinctly not a bun, braid, locs, high crest, ponytail or shoulder-length style; neatly trimmed narrow moustache, no beard and no glasses. Wear a muted clay-rose longline open coat that ends clearly above the knees, with broad simple lapels and two clean square lower pockets over a pale warm-cream shirt, dark charcoal straight trousers and simple dark shoes; add one small pale-sky-blue collar tab. The long outer layer should create a distinctive vertical silhouette, visibly different from short jackets, cardigans, sleeveless vests, pinafore, split-hem tunic and wrap tunic; keep the hem clear of the feet. Friendly, grounded expression, compact chibi proportions, large readable head and sturdy simple limbs. Low top-down office view, crisp chunky pixel clusters, selective tinted outlines, neutral form shading with warm upper-left highlights, transparent background. No additional people, duplicate figures, lineup, collage, text, held items, furniture, floor, cast shadow, halo, glow or baked directional lighting. Keep every view recognizably the same individual with stable scale and ground-contact line. The approved Mint reference guides only native 48 x 48 pixel density, outline and shading discipline, not this person's face, hair, outfit or palette. Standing appearance only; no animation or completed selectable pack.

Parameters: PixelLab `create_character_pro_flash`; 48 x 48 frames, eight
directions, low top-down view, mannequin template, seed `2026122118`,
`color_palette=false`, detail/outline/shading enabled. The approved Mint south
frame was supplied only as a pixel-density, outline and shading reference;
its SHA-256 is
`8762e7428ad97eba0d0877936e5f926c1e19fab6084592c71af80156f75c827`.
Each completed character used six subscription generations. A prior style-image
fetch returned HTTP 404 before any generation job existed; fetching the same
reference later succeeded. The first export's raw archive and packed sheet
remain in `.local/art-staging/character-roster-final/`; neither is a second
candidate. No further generation or reroll was made.

Packing used `scripts/pack-character-appearance.py`, the 83-color
`happymachines.coworker.terracotta` palette, and ground-contact alignment.
The selected sheet snapped 4,993 pixels, removed zero isolated pixels, and
shifted the south/east/north/west/south-east/north-east/north-west/south-west
frames by `2,2,3,2,2,3,3,2` pixels. It is 192 x 96 (4 x 2 frames), contains
28 visible colors and zero visible off-palette pixels, uses binary alpha, and
places every facing's lowest visible pixel on row 47. The recorded
bottom-center anchor is `[24,48]`.

PXL at commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e` traced and rebuilt
each final packed 48 x 48 direction and the complete 192 x 96 sheet. Decoded
RGBA pixels match the packed source exactly for all eight directions and the
whole sheet. The full-sheet digest is the selected packed PNG digest above.
The west frame is PixelLab-authored, not a mirrored east frame.

All per-facing and whole-sheet PXL heuristic lint overlays were inspected.
Counts are findings, not a zero-lint gate; no pillow-shading finding was
reported:

| Direction | Orphan flags | Jaggy flags |
| --- | ---: | ---: |
| South | 47 | 1 |
| East | 23 | 0 |
| North | 33 | 2 |
| West | 35 | 1 |
| South-east | 50 | 0 |
| North-east | 33 | 2 |
| North-west | 33 | 1 |
| South-west | 50 | 0 |
| Full sheet | 304 | 7 |

The flagged pixels are within hair, face, clothing, outline and shoe detail.
Visual inspection found no broken exterior contour, detached object, clipping
or fringe. The exact rebuild, binary alpha, 83-color allowed palette and
zero-off-palette check are independent of these nonzero heuristic findings;
the asset is not described as lint-clean.

The complete 15-design south-facing contact sheet was reviewed at enlarged
nearest-neighbor scale; no prior standing design is a duplicate. The actual
`createWorld` Office renderer was reviewed beside approved Mint and Copper in
both authored east and west directions, at focused and room scales, under
neutral ambient-only, 09:00 and 18:00 lighting. The neutral-only settings
(sun, moon, hemisphere, workstation fill, local points and room glow disabled)
are fixture-only, not a production lighting preset. The renderer retained the
existing idle steam fallback; no new coffee/talking action or cue was added.
The review produced six 1440 x 900 captures with no browser console/page
errors or failed HTTP requests:

| View | Durable capture | SHA-256 |
| --- | --- | --- |
| Neutral close | [PNG](../../../../docs/asset-reviews/terracotta-office-neutral-close.png) | `7d47dc8f01cf7bc2b6643ccfca151a1be7d149c74a0612581581adf6838966c5` |
| Neutral room | [PNG](../../../../docs/asset-reviews/terracotta-office-neutral-room.png) | `c6dd09f8b21c3c7f2a7c2c2aae2d3fd590263599fd12a487b929d4e0d1e63577` |
| 09:00 close | [PNG](../../../../docs/asset-reviews/terracotta-office-morning-close.png) | `fcec17d8c55a869ea7a505c72c38cf90a78e4022563c462e699f2859d11d6989` |
| 09:00 room | [PNG](../../../../docs/asset-reviews/terracotta-office-morning-room.png) | `b0354eca637c16e4a09f102220468e0ab617e0ab2119725c589909f32e1593dd` |
| 18:00 close | [PNG](../../../../docs/asset-reviews/terracotta-office-evening-close.png) | `689fda0c18d3b82721bd1408b79cda24bf3a2f48999b43ed5fc1fb6b14dc91cd` |
| 18:00 room | [PNG](../../../../docs/asset-reviews/terracotta-office-evening-room.png) | `844bada430e0e102ec0e64b22b1f99fb512a8e67a6de348fc22c11d14069458e` |

The first fetch failure was an HTTP 404 before job creation and had no charge.
The pre-generation Pro Flash estimate was six subscription generations per
48px eight-direction character (12 for two); both completed jobs used six
each, for 12 total. Account-wide balance: 1,800.20 remaining / 199.80 used
before, 1,788.20 remaining / 211.80 used after, out of 2,000. Dollar credits
remained $0, no generation job failed, and the subscription was unchanged.

The passing design was promoted with
`scripts/approve-character-sheet-candidate.mjs`. Promotion enables authored
character-pack use only; no completed pack, runtime mapping, or agent
assignment was added.

# Campus architecture component pilot — 2026-12-29

- One PixelLab `create_1_direction_object` call, object
  `bfef49d6-88d4-4c77-a5b1-51e3c86f75a6`, job
  `848351a8-19a0-498c-a4f4-e2e3f4fad71b`, 128×128, sidescroller,
  four indexed review frames, no image input, no provided seed, 10
  subscription generations total. Nothing was selected on the provider or
  approved for a room. The pre-call balance was 1,772.20; the post-call
  balance was 1,762.20 subscription generations and $0 purchased credits.
- Common exact prompt: “An individual modular architectural element for an
  original warm modern studio campus, neutral unlit crisp pixel art, front
  facing low-oblique HD-2D sprite. Isolated transparent background, no
  ground or cast shadow, no people, no furniture, no text. Warm stone,
  honey oak and charcoal metal, selective outline, simple readable
  clustered shading. Each numbered object is a separate component, not a
  room or complete building.” The four exact item prompts are in their
  respective manifest entries.
- Palette, sampled from approved Copper character art, completion cue and
  Studio oak desk: `#153428`, `#1c412c`, `#234d31`, `#526052`, `#4fa03b`,
  `#7ba965`, `#393537`, `#5b462f`, `#6f483a`, `#917051`, `#af967d`,
  `#d4be9d`, `#f3e6c2` (`max_colors=13`). No concept image or external
  reference was sent.
- Unchanged PNG SHA-256, frame index and visible inclusive bounds:
  - screen, 0, `[16,12,111,117]`:
    `8e8d476cfb55b115801b41c52834cb67d039afeb9e4882138e0558964bc7f689`
  - pier, 1, `[44,12,83,117]`:
    `4e94e3bf6af08268e52e5435aa4332723f6370a9d3421fadb2eafae6610fe481`
  - window, 2, `[29,13,98,114]`:
    `4d4acfc98ac1bc46eb192fa97097eb014e478c56139a5b0dfc0c1b3ef99e03e0`
  - planter, 3, `[11,76,116,114]`:
    `5088e82bd0c893e9387e7ba4baf7af21f35f101318580b1ce6e516dd8883f9d4`
- All four use binary alpha and have zero opaque off-palette pixels. The
  screen and window contain transparent openings; verify their actual
  geometry, scale, texture density, joins and occlusion before any use.
  Anchors remain unset in the manifest. The comparison fixture uses
  provisional anchors `[64,117]`, `[64,117]`, `[64,114]`, `[64,114]`
  respectively and a 2.2-unit canvas height; none is approved.
  `pxl trace` reported 100% fidelity for each image. Lint reported isolated
  low-contrast color marks: screen 30, pier 40, planter 23; the window was
  clean under these rules. These are warnings, not evidence that every
  flagged mark is erroneous. The pier has a strong baked vertical light
  gradient, and the planter is a flat wall, not a complete planted bed.
  No automatic repainting was performed.
