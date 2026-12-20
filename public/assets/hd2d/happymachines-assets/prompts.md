# Prompt set

Mode: built-in image_gen for both generative edits; no CLI/API fallback.

## Team review tray — review candidate

Use case: a physical summary of team work for the manager's desk. The tray shows completed cards and one waiting card. Review only; it is not referenced by a room and is not scene-eligible.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20. Source: `art-src/team-review-tray.px.js`. Build parameters: `node .local/tools/pxl/bin/pxl.js build art-src/team-review-tray.px.js --out .local/art-staging/team-review-tray --only team-review-tray`; lint: `node .local/tools/pxl/bin/pxl.js lint art-src/team-review-tray.px.js team-review-tray`; format conversion: `node scripts/pxl-png-to-rgba.mjs`. Canvas output: 36 × 29 RGBA, binary alpha, provisional bottom-center anchor [18, 25]. The indexed PNG is losslessly expanded to RGBA without changing any pixels. Colors are sampled from approved HappyMachines assets; no outside image reference or generative image model was used. SHA-256 is recorded beside `team-review-tray-review-01` in `manifest.json`.

Exact art brief: Draw a compact horizontal desk review tray with three distinct task cards: two checked off in green, one waiting in muted purple. Use only colors sampled from approved HappyMachines office assets, transparent background, chunky crisp pixels, tinted dark outline, no text, and no baked lighting or shadows. Make its wooden base broad and low so it reads as a physical desk prop at room scale. This remains a review candidate and must not be placed in a live room without user approval.

## Task complete pop — review candidate

Use case: a brief visual cue paired with the agent's completion bounce. It is a standalone review-only overlay, not referenced by a room and not eligible for scene use until reviewed and approved.

Tool: `pxl` code-as-art DSL, source commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`. Authored 2026-12-20. Source: `art-src/task-complete-pop.px.js`. Build parameters: `node .local/tools/pxl/bin/pxl.js build art-src/task-complete-pop.px.js --out .local/art-staging/task-complete-pop --only task-complete-pop`; lint: `node .local/tools/pxl/bin/pxl.js lint art-src/task-complete-pop.px.js task-complete-pop`; format conversion: `node scripts/pxl-png-to-rgba.mjs`. Canvas output is 23 × 23 RGBA with binary alpha. Colors are sampled from approved HappyMachines task and workstation assets. No external image reference or generative image model was used. SHA-256 is recorded beside `task-complete-pop-review-01` in `manifest.json`.

Exact art brief: Small, cheerful pixel-art completion pop for a cozy agent office: a compact green circular badge with a pale check mark, short warm wood-colored rays, transparent background. Crisp pixel clusters, tinted charcoal outline, palette sampled from approved workstation and task assets. Designed to sit above an agent when a task completes. No text, no cast shadow, no halo, no baked lighting.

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
