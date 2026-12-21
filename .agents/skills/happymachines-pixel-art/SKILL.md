---
name: happymachines-pixel-art
description: Create, extend, and integrate pixel-art sprites (characters, walk/work animation clips, props, decor) for the HappyMachines office scene, in the project's HD-2D style. Characters and their animation clips come from the Pixel Lab MCP; props, decor, VFX, and overlays are authored as code with pxl. Use this skill whenever the task involves a new or changed sprite, an animation clip for an agent character, a prop or furniture asset, an effect or overlay (pops, steam, paper), a sprite sheet or atlas, the approved-asset manifest, or "making the office look/feel more like" a reference art style, even if the user doesn't say "pixel art". Do NOT write ad hoc canvas or pixel-array code for production art, and do NOT regenerate or overwrite approved assets.
---

# HappyMachines pixel art

This skill covers how agents make sprites for the 3D-lit, 2D-sprite office (HD-2D). Pixels come from exactly two sources: Pixel Lab (characters and clips) and pxl (props, decor, VFX, overlays). Agents run the pipeline around them: briefing, post-processing, manifest, review, and integration. For engine, React, or server work, defer to `happymachines-engineering`.

## Hard rules

1. Production pixels come only from Pixel Lab or pxl. No ad hoc canvas drawing, no hand-authored pixel arrays in app code, no general image-generation tools for sprites. Everything else (cropping, palette snapping, packing) is deterministic scripts.
2. Never overwrite or regenerate an `approved` asset. Add new files with new ids. Changes to approved art need explicit user approval.
3. Nothing is `approved` until the user says so. Everything you make enters the manifest as `review candidate`.
4. Style references are the project's own approved assets (see Style anchors). Do not use screenshots, sprites, characters, or tiles from Pokémon games or fan projects (including Gamma Emerald) as inputs, references, or prompt text. Borrow principles, not artwork or franchise characters.
5. Pixel Lab costs credits. Call `get_balance` before any batch, state the planned number of generations, and ask the user before running more than ~10 in one go.
6. Record provenance for every asset: tool, parameters, character/job ids, prompt text, date, and sha256.

## Tool routing

Pixel Lab (MCP) for:
- the agent character, its directions, and its animation clips (walk, sit-type, stand-write, cheer, and so on)
- local fixes to those via inpainting

pxl (code-as-art CLI) for:
- props, furniture variants, decor, surfaces, and recolors (palette swaps are one line)
- VFX and overlays: "!", "?", "✓" pops, steam, sparks, coin, paper, clipboard, box, mug
- procedural loops (lamp flicker, monitor idle animation)
- anything small that benefits from exact, editable, reproducible source

If an asset could go either way, use pxl for static or procedural things and Pixel Lab for anything that is a posed character.

pxl setup
- Source: `https://github.com/uilianks/pxl` (a fork of `crsolver/claude-pxl`, MIT). It is small and young: pin a specific commit, skim `SKILL.md` and `src/` before first use, and record the commit hash in `prompts.md`.
- It needs Node 22.18 or newer, which is stricter than the app's Node requirement. Run it as a separate art tool from a directory outside the app dependencies (for example `.local/tools/pxl`), never as an app dependency. Invoke it as `node <path>/bin/pxl.js`.
- Keep art sources in `art-src/*.px.js` in the repo, so every pxl asset is reproducible. Build output goes to `.local/art-staging/`, not `public/`.
- Read pxl's own `SKILL.md` and `reference.md` for the DSL. Use its viewer (`serve`) so the user can watch, and its annotate feedback files (`out/_feedback/<asset>.json`) when the user says "check the feedback".
- Palette: define pxl palettes and `shades()` ramps from colors sampled from approved assets, not from a generic built-in palette.
- Author at the scale contract's pixel density. A pxl sprite at the wrong density is rejected at review.

## Style bible

Target look: chunky, readable, GBA-era-inspired pixel sprites standing upright in a lit, tilted 3D room, in the spirit of HD-2D games. Sprites are authored neutral; the engine supplies light, shadow, depth, and mood.

Pixel discipline
- One pixel grid, nearest-neighbor only, integer scales only. No anti-aliasing, blur, sub-pixel rotation, or smooth scaling. Alpha is binary (`alphaMode: "binary"`).
- One pixel density across the whole scene (see Scale contract). Mixed densities read as a rendering bug.

Color and shading
- Small ramps per material (about 3 to 5 tones). Shadows shift cooler and slightly more saturated; highlights shift warmer. No pure black or pure white.
- Keep the project palette: sample ramps from approved assets and snap new output to them.
- Author in neutral light. No baked cast shadows on the floor, no baked sun spill, no glow halos or bloom in the sprite. The engine does these (see `lighting.ts`, `sprite-normalization.ts`, alpha-tested shadows in `hd2d-prop.ts`).
- Light form-shading only, with a consistent upper-left highlight. Directional light belongs to the engine.

Shape and outline
- Strong silhouettes that stay readable at the zoomed-out room view. Chunky, slightly chibi proportions, with a large head and simple limbs.
- Dark outline tinted from the fill color, not pure black. Interior lines are thinner and lighter than the outer edge.
- Prefer a few clear pixel clusters over noisy texture.

Animation
- Few frames, strong poses. Loops of 2 to 4 frames are normal. Timing and easing live in the engine, not in extra frames.
- Author 3 directions (down, up, side) and mirror the side view. Avoid asymmetric details that look wrong when mirrored, such as a held item in one hand. Attach carried items as prop overlays on an anchor.
- Every state change must be legible by silhouette or a small overlay (a "!" or "✓" pop) at room zoom.

Scene design principles (for props, decor, composites)
- Sprites are billboards. Anchor at the ground-contact point (feet, base of pot or desk legs) so alpha-tested shadows land correctly.
- Dense but purposeful clutter: small props that tell who works here (mugs, sticky notes, a figurine).
- Surfaces (floor, wall, rug) are flat tiles that take engine light. Do not paint lighting into them.
- Emissive things (monitor screens, lamps) are separate layers so the engine can drive glow and live content.

Reference-only note: this direction is informed by public descriptions of HD-2D remakes (2D sprites in a 3D world with real-time lighting and shadows). Confirm specifics against the user's chosen reference images before treating any detail above as law.

## Style anchors

Before generating, retrieve only the relevant manifest entries from
`public/assets/hd2d/happymachines-assets/manifest.json`, then inspect one or two
approved assets in the same category. Use the original north-star image only
when needed for art direction. Read relevant entries in `prompts.md` and the
specific loader/anchor code only if necessary for the asset being changed.
Prefer deterministic post-processing over regeneration. Use a compact contact
sheet or metadata summary instead of loading entire image directories or atlases.

### Reusable in-office art brief

For the reusable contract, renderer caveats and acceptance criteria, see
[`docs/hd2d-art-brief.md`](../../../docs/hd2d-art-brief.md). Check the
[dated asset inventory](../../../docs/hd2d-asset-inventory.md) for current
approval, eligibility and runtime mapping before planning a batch.

Reuse this brief for related assets; add the asset name, purpose, dimensions,
facing/pose, approved reference ID and any placement constraints to each prompt.

- **Style:** original HD-2D office, crisp chunky pixel clusters, readable
  silhouettes and selective tinted outlines; reference the modern approved
  monstera, workstation monitor or closest approved studio furniture/character.
- **Scale and angle:** use the 48×48 character frame contract below. Match prop
  scale to the approved neighboring assets and actual workstation fit. Use
  appropriate upright, low-oblique directional views with consistent ground anchors.
- **Color and light:** derive a small material ramp from the approved references;
  neutral form shading, warm upper-left highlights and cooler shadows. Let the
  scene renderer supply cast shadows, illumination and mood.
- **Output:** transparent binary alpha, native pixel grid, no baked floor,
  cast shadow, glow, halos or unintended objects. Preserve identical frame
  sizes and anchors through motion.
- **Acceptance:** compare with approved neighbors at native and room scale;
  check silhouette, palette, alpha, anchor and animation consistency in the
  actual renderer before promoting. Record the source, exact prompt or brief,
  parameters, dimensions, generation IDs, date and SHA-256.

## Scale contract

Current sprites are not at one density. Measured from the manifest: walk frames 31×42, idle-front 43×47, large agent 91×126, desk workstation about 120×148, keyboard 84×35, floor plants about 75–95 × 123–143.

Decision: use a 48px Pixel Lab canvas for new characters. This is close to the existing idle-front (43×47); check props against it visually in the design workbench before approval. Do not mix a new character size into the scene without checking it next to desk and chair sprites.

**Pixel Lab sizing caveat:** in `mode: "standard"`, `size` describes the character, not its PNG canvas. Pixel Lab pads the result by about 40% for animation room: requesting `size: 48` produces an approximately 68×68 sheet. For a 48×48 canvas, request a character size around 34 and confirm the returned PNG dimensions before staging it. Keep the original export unchanged; any crop, padding, or frame packing must be a deterministic script with the source and output dimensions recorded. Never assume the requested size is the exported canvas size.

Recorded decision: 48px character canvas, confirmed by the user on 2026-11-23. This sets the new-character canvas, not permission to generate assets or change existing approved sprites.

## Workflow

1. Brief. Use the reusable brief above, including asset/clip purpose, current approved style anchor, dimensions and planned generation count. Check `get_balance`.
2. Generate one representative candidate and review it before a larger batch. Once the representative style is approved, submit small related batches sharing its palette, viewpoint, scale and brief. Keep approved sprites unchanged. Use the provider's job wait mechanism when available instead of rapid polling, and inspect the result once ready. Tool names below come from Pixel Lab's public MCP docs; confirm schemas only as needed.
   - Characters: `create_character` (4 directions, canvas size from the contract, a proportions preset), then poll `get_character` until ready.
   - Clips: `animate_character` with a template (for example walk) where one fits; `animate_with_text` for simple verbs; `animate_with_skeleton` plus `estimate_skeleton` when you need exact poses (sit, type, carry).
   - Fixes: inpainting for local edits and rotation for extra views. Make one change per call. Save ids and seeds.
   - Pass an approved asset as the style reference where the tool accepts one.
   - For pxl assets: write `art-src/<name>.px.js`, build with `--only`, read the upscaled preview, and fix with small patches. Use `ascii` for exact pixel fixes. Run `lint` before calling it done. Use `shades()` ramps and `selout` for the hue-shifted, selective-outline look in the style bible.
3. Stage. Save raw output to `.local/art-staging/<job-id>/`. Never write directly into `public/`.
4. Post-process with a script (write it, commit it, rerun it):
   - crop to bounds with a fixed padding rule; keep every frame in a clip at the same canvas size
   - snap colors to the project palette; remove alpha islands of 2 pixels or fewer; force binary alpha
   - compute the anchor: ground-contact point, bottom-center of the feet or base
   - export frames plus a packed strip or atlas with JSON frame data
   - compute sha256 for every output file
5. Manifest and provenance. Add entries to `manifest.json` with `status: "review candidate"`, `method`, `anchorPixels`, `sha256`, and the Pixel Lab job ids. Append the exact prompt and parameters to `prompts.md` in its existing format.
6. Review. Render a contact sheet in the sprite showcase or design workbench (`sprite-showcase.tsx`, `design-workbench.tsx`) next to approved assets, at engine scale, under neutral light and at least two times of day. Capture a compact review screenshot when visual verification is authorized and needed. Use the narrow catalog/world validation for the batch; full application checks are proportional to integration risk.
7. Approval gate. Show the user the sheet and wait. On approval, set `status: "approved"`. On rejection, keep the files for history and mark them `rejected` with a reason.
8. Integrate. Wire clips into the animation state machine with the engine owner skill. Keep event-to-clip mapping in one table, not scattered conditionals.

## QA checklist (all must pass before asking for approval)

- No anti-aliased or semi-transparent pixels; alpha binary
- Same canvas size for all frames in a clip; consistent anchor
- Palette adherence (report the count of off-palette pixels, expected zero)
- pxl assets: `pxl lint` is clean (no orphan pixels, jaggies, pillow shading, near-duplicate colors). For Pixel Lab output, try `pxl trace` and then lint; if that route doesn't work for an asset, say so in the review notes and rely on the visual checks instead
- Silhouette reads at 1× and at room zoom
- No baked floor shadows or light spill
- Mirrored side view has no visible artifacts
- Density matches neighbors in the sprite showcase
- Manifest entry, `prompts.md` entry, and sha256 are present

## Initial clip inventory (agent character)

This is the historical starting inventory, not current coverage. The
[dated asset inventory](../../../docs/hd2d-asset-inventory.md) records the
existing Copper directional walk/typing clips and remaining mapping gaps.

Existing: idle-front, walk-down. Needed first, in priority order:
1. walk-up, walk-side (mirror for the other side)
2. sit-type (2 to 4 frames, loop) and sit-idle
3. sit-read (lean in) and sit-slump (error)
4. stand-idle-clipboard (permission request; faces the camera)
5. stand-write (whiteboard), stand-talk (meetings)
6. sip-mug (break) and cheer (run completed, 3 frames)

Carrying (paper, box, mug) is a prop overlay on a hand anchor over walk or stand frames, not separate clips, unless review shows it looks wrong.

Prop overlays: paper, clipboard, box, mug, sticky note, "!", "?", "✓" pops.

## Failure modes seen in this repo

- Generative image edits changed silhouettes and pixel clusters; the fix was deterministic extraction. Do not "polish" approved art by regenerating it.
- Provisional anchors were left untuned. Tune anchors in the scene and record the final value.
- Dark background fringe from masking. Check edges in the review sheet.
- Two tools means two chances of density and palette drift. Review Pixel Lab characters and pxl props together in one sheet, at engine scale, before approving either.
- Using pxl for a posed, multi-direction character. It is the wrong tool; route it to Pixel Lab.
