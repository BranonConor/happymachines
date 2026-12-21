# HappyMachines HD-2D art brief

Use this brief for original office characters, furniture, props and event cues.
The pixel office should feel human, calm and quietly luxurious; work activity
must read at room zoom without becoming a decorative dashboard. This is an
authoring contract, not a claim that every historical asset already conforms.
See the [dated inventory](hd2d-asset-inventory.md) before choosing a batch.

## Reusable contract

| Concern | Requirement |
| --- | --- |
| Pixel density | Author on one native grid with chunky, deliberate clusters. New character **frames are 48 x 48**, not necessarily 48px-tall figures. Use nearest-neighbor integer enlargement for review; no antialiasing, blur or subpixel rotation in source art. Match apparent density to approved neighbors, not just PNG dimensions. |
| Palette | Sample the closest approved material/character; use about 3-5 tones per material, cooler shadows and warmer highlights. Prefer tinted charcoal outlines over pure black/white in new work. No universal machine-enforced palette exists yet: record the chosen colors and report off-palette pixels against that explicit palette. |
| Light | Neutral form shading, restrained upper-left highlights. No baked sun spill, floor cast shadows, bloom, glow halo or background. Scene lighting and alpha-tested shadows provide mood and depth; emissive screens/lamps need separate content layers. |
| Viewpoint | Upright, low-oblique office sprites with readable fronts and a modest glimpse of top surfaces; do not pre-bake an isometric room projection. Character facing must match the actual frame map. Preserve straight, stable furniture edges and ground contact. |
| Silhouette | Large readable heads, simple limbs and selective tinted outlines for people; clear material masses and a few purposeful details for furniture. Distinguish identity by silhouette/outfit, not palette swaps alone. Avoid texture noise and illegible tiny text. |
| Transparency | Standalone sprites and sheets: 8-bit RGBA PNG with alpha 0 or 255; no fringe, matte or stray background islands. Flat floor/wall/rug samples may be opaque, but repeatability must be checked rather than assumed. |
| Scale | Record canvas size, visible bounds, padding and intended world fit separately. Compare each new character with the desk and chair. The 48px contract is not a license to resize or replace approved assets. |
| Anchors | Top-left pixel origin; use feet/pot base/desk-leg contact for world placement. Preserve the same frame canvas and ground anchor through a clip. Record overlay hand/head attachment separately; a status pop may use a center pivot rather than ground contact. |
| Motion | Prefer 2-4 strong frames for simple loops, not a mandatory cap. Reuse approved clips unchanged (Copper currently walks with 8 frames at 10 fps and types with 8 at 8 fps). Record order, facing, fps, loop and reduced-motion behavior. Carry small items as anchored overlays where possible. |
| Intended use | State whether the asset is a character pose/clip, workstation part, standalone furniture, surface, decoration or provider-event cue. Art must not invent execution states, change permissions or drive agent scheduling. |

Useful sampled material colors: `team-handoff-board` includes paper `#cbd6cf`,
outline `#1c1f29`, wood `#6f483a` and accent `#a77649`; studio desk v2 includes
`#917051`, `#5b462f` and `#1e1b1c`. These are measured swatches, **not a complete
approved global palette**. Existing Copper/monstera pixels include pure black;
preserve them rather than retroactively enforcing the new-work preference.

## Renderer compatibility, not a new renderer specification

The live Office camera is perspective, configured at `[0,18,26]` looking toward
`[0,0.4,0]`, with base field of view 28 degrees. Responsive framing, zoom and
optional depth focus affect the final image. The renderer uses fixed upright
cutouts (`cutoutYaw = 0`); floor plants have a small `-0.08` radian pitch.
Do not assume orthographic projection or automatic full camera-facing rotation.

`HD2DProp` preserves PNG aspect ratio using world height and offsets from
`anchorPixels`; texture loading uses nearest filtering without mipmaps. However,
Studio furniture is fitted to legacy visible bounds by width or height, and
Copper's square frame is displayed in a `0.95 x 1.32` world rectangle. There is
**no single enforced scene-wide pixels-per-world-unit ratio**. Source grid
discipline does not imply integer screen pixels under the perspective camera.
Check real placement before approval; do not change these conventions as part
of an asset intake.

The runtime exposes `left`, `right`, `away`, not a generic eight-direction
animation controller. Copper maps west/east/north respectively; its south row
is stored but unmapped. The skill's down/up/side authoring convention is a
planning preference, not this runtime enum. Mirror only when identity and held
objects remain correct. Idle/working/blocked/meeting labels do not prove a
distinct authored pose exists; consult the inventory's actual mappings.

## Intake and acceptance

Use [the pixel-art skill](../.agents/skills/happymachines-pixel-art/SKILL.md)
for the full pipeline. Pixel Lab supplies new posed characters and clips;
pxl supplies new props, furniture, decor, VFX and procedural overlays.
Historical approved Pixel Lab furniture is preserved, not precedent to bypass
current routing. Never regenerate or overwrite approved work.

1. Specify one asset's ID, purpose, frame/canvas dimensions, view, anchor,
   approved reference IDs, explicit palette and placement constraints. Use
   original assets only; verify rights/license and attribution before importing
   any external source asset. Broad HD-2D techniques are not permission to copy
   game sprites, characters or screenshots.
2. Preserve raw output in `.local/art-staging/`; commit deterministic
   crop/pad/packing scripts and pxl sources under `art-src/`. Confirm actual
   Pixel Lab exports: standard-mode character size 48 can yield a roughly
   68px canvas. Do not silently rescale it into the 48px frame contract.
3. Record tool/version or pinned commit, exact prompt, parameters, source and
   output dimensions, job/character IDs, date and SHA-256. Use the existing
   `world:asset-candidate` intake and append provenance to
   [prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).
   New records remain review candidates, not scene-eligible.
4. Check PNG dimensions, binary alpha, hash, frame grid, clipping, palette
   membership and stable anchors; run pxl lint where applicable. Compare a
   compact contact sheet with approved neighbors at native and room scale,
   including motion, mirrored details, chair overlap and two lighting times.
   Use an authorized renderer preview for placement checks; metadata alone
   cannot certify them. Catalog validation checks declared `alphaMode`,
   `opaquePixels` (nonzero-alpha count) and `boundsInclusive` against decoded
   pixels; intake does not automatically declare binary alpha, so check new
   candidates and record that declaration deliberately before approval.
5. Require explicit user art approval before promotion. `world:asset-approve`
   supports generic room art and the explicit live-completion cue; character
   sheets need their dedicated content review. The
   `world:character-asset-approve` command records renderer evidence and
   validates the character-sheet contract without using the generic approval
   path. Scene eligibility, selection and actual runtime mapping are separate
   gates. Run `npm run world:validate` for changed asset/content batches, then
   add focused coverage for any mapping or behavior changes. A documentation
   merge is not art approval.

Sources: [asset registry](../agent-inc/game/asset-registry.ts),
[HD2DProp](../agent-inc/game/hd2d-prop.ts),
[world renderer](../agent-inc/game/world.ts),
[Office content](../agent-inc/game/environments/happymachines.office.json),
[Copper contract](../agent-inc/game/characters/happymachines.studio-copper.json)
and [authored frame resolver](../agent-inc/game/authored-character-art.ts).
