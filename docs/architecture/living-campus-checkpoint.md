# Living Campus checkpoint

Status: **baseline only, 2026-12-29**. CAMP-1 and CAMP-2 are not implemented
or visually approved. This is not a golden-room review request.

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

1. Add a reusable, content-driven composition of independently bounded
   cutaway shells, outdoor ground and connectors, with explicit collision and
   walkability semantics. Preserve existing single-room packs and avoid a
   campus-ID-specific renderer branch. Validate routes at openings, workstation
   approaches and both ends of each connector, not just semantic connectivity.
2. Author a draft three-pavilion layout with a meaningful courtyard and
   production-renderer fixtures for empty and 16-agent views. Review desktop,
   narrow and panel-open compositions, including target picking and cutaways.
   Record fixed overview, department and actor camera positions.
3. Only after a readable CAMP-1 composition, develop the courtyard-facing
   engineering slice with existing approved art. Capture overview, room and
   actor shots in afternoon plus morning, evening and neutral detail. The owner
   must explicitly approve the actual golden-room renderer evidence before
   rollout. Do not treat this checkpoint or the baseline as that approval.

The isolated headless fixture's 16-agent RAF p95 was 16.8ms desktop and
16.7ms narrow, with desktop startup long tasks up to 355ms. These are one
synthetic run, not a supported-device performance claim. Prior synthetic
hardware observations included a 755ms long task and 85ms RAF p95; the
reported drawer freeze remains unconfirmed fixed. No performance regression,
long-running memory, real-provider, live-state, or golden-room assessment was
performed here.
