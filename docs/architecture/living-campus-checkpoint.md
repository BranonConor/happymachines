# Living Campus checkpoint

Status: **unapproved spatial draft, 2026-12-29**. CAMP-1 is not visually
accepted and CAMP-2 is not an exceptional golden room. This is not a
golden-room approval request.

## Current iteration

The shared renderer now supports bounded ground surfaces, cutaway wall segments,
centered windows and a fit-to-bounds overview. Wall footprints participate in
presentation routing; spatial-campus connector endpoints must also be clear and
connected to a workstation in their own zone. Existing packs do not opt in.
The experimental three-pavilion layout is **only a synthetic test fixture**,
not the selectable or persisted campus. It keeps all 16 desk slots, uses the
neutral handoff anchor and reuses existing scene-eligible artwork. No new art
has been generated, approved or promoted.

Renderer captures are under the session's `files/campus-review-9/` (16
synthetic agents at 1280x800 and 390x740, zone views, chat, and lighting) and
`files/campus-stage-9/` (empty and single-worker views, neutral and tilted
views, morning/afternoon/evening, and
`individual-walk-work.webm`). The roughly 18-second video scripts a synthetic actor
along a computed presentation route into a working pose; it is not evidence of
provider or scheduler activity. At 390px the overview fits without cutting off
the campus, but is small; focus enlarges a pavilion and intentionally crops
its surroundings. The engineering room now has staggered furnished desks, a
rug, seating and storage; the courtyard has benches and a geometric trellis.
Picking was exercised at desktop and narrow widths, and the overview was
captured with camera tilt. The screenshots still show a relatively symmetric,
sparse composition and a potted plant under a simple trellis instead of a
convincing courtyard landmark. Evening light remains uneven and the engineering
slice does not yet demonstrate the requested exceptional golden-room quality.
These captures are design evidence, not a visual approval request.

In the latest headless 16-agent fixture startup included long tasks up to 370ms
desktop and 1207ms narrow; RAF p95 was 16.8ms at both sizes. Earlier runs
reached 2221ms during startup and 33.3ms desktop RAF p95. These variable
synthetic measurements do not establish
supported-device performance or a fix; prior synthetic hardware showed 755ms
and 85ms RAF p95, and the reported drawer freeze remains unconfirmed fixed.

## CAMP-0: observed baseline

The branch starts at main merge `82d3da3283ca4efdfad2d4b01fd2b83580a22b7f`.
The 16-agent synthetic fixture uses the actual production renderer and isolated
in-memory API responses. Its desktop overview shows one continuous rectangular
office with partitions, not three buildings around a courtyard. The 390px
overview clips the room sides. Zone focus is an existing office close-up, not
an engineering pavilion. None of these images establishes the desired look.

The fixture can save screenshots outside its historical `/tmp` paths by setting
`HM_CAMPUS_SCREENSHOT_DIRECTORY` to an existing directory. The captures from
this session are in the session's `files/campus-baseline/`: overview at
1280x800 and 390x740, three zone views at each size, and synthetic lifecycle
and chat views. They are baseline evidence, not checked-in or durable product
assets. No live server, saved room or provider was used.

The current campus has 16 desks assigned 4/6/6 to the three semantic zones.
The neutral handoff is an approach anchor, not a physical board. `world.ts`
constructs one full-room floor and back wall; the campus zones and connectors
describe semantic destinations, not independently built pavilions or a
walkable outdoor network. `live-layout.ts` routes around expanded rectangular
obstacles inside the overall room. Geometry placements are included in those
obstacles, including their whole bounding boxes. A visual-only courtyard
painted on this floor would therefore neither create actual building massing
nor prove doorway connectivity.

The current perspective camera is `[0,18,26]` toward `[0,0.4,0]`, FOV 28,
shadow extent 14. Runtime facing is left/right/away; sprites use nearest
filtering and fixed upright cutouts, not a scene-wide integer pixel grid.
The production workbench uses the same `createWorld` renderer and offers a
clock preview. Shared room recipes include workstation variants, local lights,
wall details and bounded cuboid geometry; they do not yet replace the continuous
floor and wall with multiple independent building shells.

## Reuse and art direction

Aim for a compact asymmetric coastal-modern cutaway: executive and
research/design pavilions behind a planted shared spine; engineering/quality
in the foreground with open courtyard-facing edges. Use warm wood, pale
plaster, charcoal, sandstone and muted greens; retain crisp existing sprite
pixels and renderer-provided lighting. Avoid franchise imagery, new boards,
fake workers, and a larger uninterrupted desk rectangle.

| Family | Current evidence and next step |
| --- | --- |
| Desk, chair, bookcase, sofa | Approved Studio assets exist; reuse and verify placement/grounding in the new shell. |
| Monstera and monitor | `office-monstera-01` and `modern-sleek-monitor-01` are scene-eligible legacy assets with proposed status, not new approvals. Reuse existing mappings; no changes to source pixels. |
| Characters | 17 definition packs are discovered. Copper maps authored 48px left/right/away idle, walking and working clips; Olive maps standing frames with a static fallback. Other selectable definitions must be assessed individually rather than inferred from approval. |
| Tree, outdoor furniture and paths | No new assets commissioned. Try shared geometry and existing eligible furnishings first; establish any actual art gap in the renderer. |
| Handoff | Preserve neutral `executive-handoff-anchor`; do not restore `team-handoff-board` or manager-update scene features. |

The manifest currently has 169 entries, of which 37 are scene-eligible; one
rejected entry is excluded from the generated 168-entry catalog. Eligibility
does not imply approval, runtime mapping, or suitability for outdoor use.
No new assets were generated, approved, or promoted; Pixel Lab usage is zero.

## Next implementation and gates

1. Iterate the bounded pavilion and courtyard draft into a genuinely distinctive
   composition, retaining connector and workstation walkability. Review
   desktop, narrow and panel-open compositions, picking and cutaways.
2. After a readable CAMP-1 composition, develop the courtyard-facing
   engineering slice with existing approved art. Capture overview, room and
   actor shots in afternoon plus morning, evening and neutral detail. The owner
   must explicitly approve the actual golden-room renderer evidence before
   rollout. Do not treat this checkpoint or the baseline as that approval.

No supported-device performance regression, long-running memory, real-provider
or live-state assessment was performed here.
