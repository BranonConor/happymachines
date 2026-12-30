# Living Campus checkpoint

Status: **unapproved spatial draft, 2026-12-29**. CAMP-1 is not visually
accepted and CAMP-2 is not an exceptional golden room. This is not a
golden-room approval request.

## Independent replacement-world study: landscaped massing

### Architectural section and synthetic route

The experiment replaces the shared pavilion shell with separate workshop,
library and studio sections: stone end bays, differently pitched partial
roofs, a glazed side wall and link, and distinct furnishings. The tree sits
in a longer planted terrace, with added tiered edges and a small stone
junction. Existing review-only plant and tree pixels and the pxl stone study
were reused; no generation was performed or billed.

The moving synthetic worker now follows a fixed polyline along the drawn
promenade and reverses at the ends. `synthetic-route.ts` tests interpolation,
reversal and invalid segments; the browser check observes movement. This is
an authored demonstration, not collision detection, pathfinding, steps or
integration with the application simulation. Alpha-aware selection and the
stable synthetic identity adapter remain isolated. One real pointer selection
and selected alpha/obstacle cases are tested, not all camera angles or routes.

Desktop and narrow day/evening/focus images from the initial batch and one
correction are in session `files/campus-world-experiment-23/` and `-24/`.
The glazed workshop side and layered tree terrace are more apparent, but this
is **not** the requested mature hillside campus: broad flat patches and
repetitive low foliage remain; buildings still read as open cutaway rooms with
thin roof fragments rather than substantial enclosed architecture; two
workshop occupants disappear behind the tree in the overview and the
narrow overview remains tiny. This pass does not justify asking for visual or
individual asset approval. The image pack's original plates were not extracted
or uploaded for this pass; the direction relied on the prior in-session
review and the user's concrete comparison. A further substantial architectural
and environmental kit is needed, rather than describing these changes as
completion.

The isolated browser test, 26 selected tests, typecheck, world validation and
build passed. These checks do not establish sandbox walkability or visual
quality. The narrow keyboard selector remains a native control; headless
native arrow-key selection was not demonstrated. Earlier intermittent browser
cleanup failures remain unexplained.

### Hillside foundations and connected roof study

The experimental scene replaces its rectangular base with an irregular
extruded edge, connected retaining shelves around the building foundations,
additional stepped planting shelves and branching stone circulation. A glazed
rear gallery, deeper roof fragments and raised stone end bays link and vary
the pavilion profiles. Review-only vegetation and the landmark tree are
unchanged. No generation was necessary for this geometry experiment, so the
additional cost was zero. Existing pxl stone and previously documented
PixelLab vegetation are reused without promotion.

The initial batch and single correction are recorded in session
`files/campus-world-experiment-21/` and `files/campus-world-experiment-22/`,
with actual desktop/narrow, day/evening and focus views. The edge is no longer
a rectangle and the buildings share a stronger plinth, but the result still
reads as a shallow, angular diorama with largely open rooms, repeated textures,
and isolated planting rather than the concept's mature hillside buildings and
continuous landscape. The overview tree obscures some workshop occupants;
the workshop camera shows most occupants, but a column obscures one. Narrow
overview remains very small and focus intentionally crops its surroundings.
This is not a visual milestone or approval request.

The sandbox retains the stable-ID adapter, alpha-aware picking, selector and
synthetic oscillating walker; it does not provide collision or terrain-aware
navigation. Existing production navigation tests do not validate this new
sandbox terrain. The real-harness integration plan below remains applicable:
an opt-in read-only adapter needs stable key/slot reconciliation, coordinate
and elevation mapping, removal and visibility handling, selection routing,
motion preferences, lifecycle and synthetic integration tests before any
live use. No real state, provider, production room or eligibility change is
involved.

The selected 25 tests, typecheck, world validation and build passed; one
actual pointer hit and the synthetic alpha/opaque obstacle cases were sampled,
not every angle. Headless native keyboard selection and the earlier
intermittent browser shutdown issue remain limitations described below.

### Alpha-aware selection and compact controls

The independent study now samples the texture alpha at raycast UVs for
alpha-tested sprites and foliage, continuing past transparent texels but
stopping at opaque texels or scene geometry. Images are read on demand
into a texture-keyed weak cache; unreadable images surface an error rather
than silently permitting selection. Binary-alpha test textures cover both
halves and an intervening solid wall, and the actual browser check samples
one worker click and the keyboard-accessible selector. This does not prove
every orbit, pixel, texture transform, or production renderer behavior;
low-opacity glass remains intentionally click-through. Disposal preserves
caller ownership of shared textures.

Controls collapse initially on narrow screens, with focus choices retained
in the expandable panel. A slightly closer overview and less aggressive
focus zoom improve navigation, although the overview remains small and
clips the terrain edges. Curved ground ribbons connect parts of the
courtyard; roof glazing, a studio porch and interior details add depth.
The rendered study is still not the requested concept: paths look
untextured, planting is sparse and repetitive, structures still read as
open boxes, and the desktop panel covers a worker. Day, evening and focus
views at 1280 and 390 are in session `files/campus-world-experiment-16/`.
No new assets or paid generations were used. All review candidates remain
unapproved and outside the production manifest and loader.

**Real-harness seam, documented only:** `WorldSceneState` in
`agent-inc/game/scene-state.ts` supplies render-only `SceneAgent` x/z and
state, with active live slots; `createWorld` in `agent-inc/game/world.ts`
interpolates positions by slot and reports `onAgentSelect(index)`. The live
`office.tsx` maps that index through `actorsRef` to a stable actor key.
Before a future opt-in read-only bridge, it must explicitly map stable
keys to current slots, reconcile removals and active/commuting visibility,
convert scene coordinates and elevation, respect interpolation and motion
preferences, and return selections through that existing key mapping.
Those semantics, lifecycle, authorization and accessibility require
integration tests with synthetic snapshots; none is wired here. The
standalone adapter's IDs and simple sinusoidal walker are not the harness.

The compact controls use intentionally close type sizes so the world remains
primary; the design hook's flat-type-hierarchy finding was reviewed in that
context. Renderer selection and controls, 25 focused tests, typecheck,
world validation and build passed. Previous intermittent browser shutdown
failures remain unexplained.

### Enclosure and synthetic actor seam

The next standalone snapshot adds side-wall depth, distinct roof extensions,
an awning and workshop details, and replaces raised planting islands with
overlapping low patches. Foliage uses upright camera-facing, alpha-tested
standard-material planes with cutout shadow maps and changes under scene
lighting; an additional time-dependent ambient fill affects the whole scene,
not only plants. Tree and plants are the same unapproved candidates, with no
new generation or spending. On the sampled front view the actors remain
visible, though the controls obscure part of the workshop; the narrow overview
is still small and focus views crop surroundings. Despite these changes, roofs,
path patches and interiors remain simplified and the result is not yet the
concept's rich, enclosed landscape. The billboard plants still repeat, have
limited angle fidelity and their shadows require further visual assessment.

The isolated `SyntheticActorAdapter` maps stable caller-supplied IDs to
sprites, updates poses without replacing identity, supports selecting with a
raycast or keyboard-accessible selector, and disposes its sprites and
materials. Its caller owns the texture and synthetic motion. Picking uses the
nearest scene intersection, not alpha-aware sprite pixels; transparent
foliage rectangles can therefore interfere, and visibility and picking are
not guaranteed from every orbit angle. The moving figure follows a simple
sinusoid, not a route. Tests cover identity, validation, pose, selection,
opaque occlusion, disposal, one actual-renderer click and the selector. This
is an experiment-local adapter, **not** connected to real identities,
simulation, persistence, providers or the application harness.

Desktop/narrow day, golden, evening and focus renders are in session
`files/campus-world-experiment-14/`. The isolated browser test blocked
non-fixture network access, and typecheck, world validation, build and the
24 selected tests passed. Earlier intermittent browser shutdown failures are
not diagnosed by the current successful run. No asset or golden-room approval
is implied. The compact experiment controls deliberately use close type
sizes so the model, not the control panel, remains primary; the automated
flat-type-hierarchy warning is not a request for display typography here.

The standalone experiment now staggers a larger workshop, a raised taller
library and a smaller studio around irregular planted islands and a winding
path. It relocates the existing review tree away from the workshop's default
sightline and adds a garden shelter. The six new plant images live only in
`tests/fixtures/campus-world-experiment/review-assets/`; the standalone test
copies them to its dedicated snapshot. They are **unapproved review-only
candidates**, not production manifest entries or room assets. The existing
tree remains ineligible. Neither the old office nor application harness was
changed by this experiment.

The actual Three.js renders are in session `files/campus-world-experiment-11/`:
`day-1280.png`, `evening-1280.png`, `day-390.png`, `evening-390.png`, and
the workshop/garden/studio focus views. The default 390 overview is necessarily
small; focus controls expose the subjects but crop the surroundings. The
scene has better planting and varied massing than iteration 08, and its
default desktop view exposes the workshop figures. It still falls short of
the concept's inhabited, lush architecture: buildings remain open boxes,
landscape edges and paths are geometric, vegetation billboards are repeated
and do not respond naturally to dusk, and interiors are schematic. The
controls overlay obscures some views. Views from arbitrary orbit angles and
all worker sightlines are not verified. Synthetic figures include a simple
oscillating walker, not real navigation, picking, identities or scheduling.
There is no production integration or golden-room approval.

Plant provenance: PixelLab `create_1_direction_object`, object
`1ad61ee9-bc67-446e-8470-041c24c60ada`, 64px, sidescroller view,
16 candidates, **10 subscription generations** charged. Text-only; no image
or private reference was uploaded. Shared prompt: "Original modular
landscaped courtyard plants, isolated single ground-rooted foliage cluster,
low-oblique HD-2D pixel art, clear readable shape, warm highlights, cool
green shadows, chunky coherent pixel clusters, transparent background, no
pot, no paving, no scene, no characters, no text, no cast shadow, no glow."
The four item descriptions requested an airy fern, pale-blossomed shrub,
low olive-green shrub and lavender flower cluster; their exact text is not
retained here. Other slots were generic variations. No vendor selection or
asset promotion was performed. The source PNGs were preserved unchanged:

| Frame | SHA-256 | Nontransparent bounds, exclusive max |
|---|---|---|
| 0 | `01eb73fc522a881661e54b9420ce6a1f8db70cedb26434846a8a82c352aaa434` | (2,3)-(62,62) |
| 1 | `9c3391688c5b7d0f80b1a30115a9864474d093f06e90cf5bc80a78abc525b6b8` | (2,6)-(62,62) |
| 2 | `34ec431780259762a54b740fcdea578167b63c2363f988161022daf9cb7606f3` | (2,20)-(63,62) |
| 3 | `c37f2fc3fde296b917943c3636630a3c72393e23cea82e31f109121cf4c8f530` | (1,5)-(63,62) |
| 9 | `e31da9db40feb501b38312104c82c827fef7447466e0d9ba62bcaa75ea6e0342` | (1,6)-(63,63) |
| 13 | `73717c38a6c2a323ba708d0e47e267b8371bdca915b44c4d407a491346e6e8c1` | (1,6)-(62,62) |

All six 64×64 images have binary alpha. The sandbox uses a provisional
bottom-center billboard anchor at y=0.22 and 1.2 world-unit width and height;
it has not established final ground contact, palette adherence, density,
lint, or production-renderer compatibility. They are not presented as
ready for individual approval. Production catalog and eligibility remain
unchanged; the build contained no references to these candidate filenames.

The isolated renderer test passed on a fresh run, including browser cleanup,
and checked all light/focus controls and blocked non-fixture requests. Earlier
blank-browser shutdown and launch timeouts were reproducible in that earlier
environment; their root cause remains unknown, and a passing run does not
establish a fix. Typecheck, world validation, production build and focused
campus tests passed. No provider, real user state or existing preview was
accessed. No performance or integration claim follows from these checks.

## Latest bounded pass

### Open-sky courtyard trial (not transferred)

An isolated actual-campus renderer trial widened the engineering opening
to x=3.8..8.8 and placed two separate grounded exterior piers and an
interior lantern with a local light. To clear that opening it removed the
engineering wall sconce, seam and right bookcase in the trial, so its
lighting and wall dressing were not identical. Routes from all 16 desk
approaches to the courtyard passed, and one walking actor was picked at
three samples at desktop/narrow in morning, golden hour and evening.

The trial was not transferred to the opt-in room: the supported front
view reveals a bare slab and two posts, with cropped post tops and the
same rows of desks. It does not read as the requested purposeful courtyard
or distinctive engineering pavilion. At narrow width the exterior remains
small; evening is dark, and the light source is partly obscured by the
plant. Compare `files/campus-open-36/occupied-0-8-1280.png` and
`files/campus-open-36/occupied-1-8-1280.png`; see
`occupied-1-18-390.png`, `occupied-1-20-1280.png` and
`walking-0-8-1280.png` in that directory. Picking is sampled and does not
prove continuous visibility, crowd behavior or all angles. No golden-room
review or approval is implied.

The useful enabling facility is retained: geometry may specify
`groundOwnerId` referring to a rear transition, and its entire rotated
footprint must fit that transition's authored exterior ground. Unowned
geometry remains subject to the original room bounds. Exterior click
targets are rejected until they have an explicitly supported hit-area
model. Navigation retains the same conservative composed footprint for
all pieces, including elevated ones. Legacy and neighboring room content
are unchanged. The trial remains fixture-only, not production room content.

The unresolved blocker is creative and spatial, not asset eligibility:
the existing front framing and shallow exterior expose little ground,
while the current cutaway lacks a convincing architectural silhouette,
landmark and workstation arrangement. A reviewable design requires an
integrated spatial and camera solution, not accepting this wider opening
as a pavilion; it must still respect owner boundaries and actor visibility.

### Grounded-marker alternative to headroom

The renderer and router do not share an actor-height contract. Character
definition and authored-art validators accept any positive finite height
and finite vertical offset, and the renderer can replace art directly
with `setAgentCharacterArt`. Definition changes load asynchronously.
The live simulation computes routes from the environment and destination,
not the active renderer art; it does not invalidate an in-flight route
when art changes. Existing motion can add bob and tilt. A fixed headroom
threshold would therefore either permit clipping or reject previously
valid art. No clamp, height exemption, route change or new clearance
contract was introduced.

An isolated `createWorld` fixture instead places two separate solid
multi-piece markers beside the opening. The clear passage between them
requires no overhead at any height. Validation and navigation treat each
marker as its own conservative footprint; combining the pieces in a single
fixture closes the route with its enclosing footprint. Unit tests cover
solid markers, rotated multi-piece bounding, heights at and above an
example character height, permitted oversized definitions and art,
unchanged legacy routes, and existing room/connector checks. These are
tests of current conservative behavior, not red/green evidence of a
height-aware implementation.

In the isolated actual-campus renderer, a synthetic worker was sampled at
three positions between the markers and picked at desktop and narrow
widths. Direct replacement with a three-unit-tall synthetic art instance
was also picked, with a freshly calculated route unchanged. This does not
test live route invalidation or prove every actor, angle or occlusion.
See `files/campus-markers-35/markers-1280-0.5.png` and
`files/campus-markers-35/markers-390-tall-replacement.png`. These markers
are **test-only**, not a production composition or approval request.

The concrete safe route to a real-room draft is an open-sky composition
using separate grounded objects outside navigable paths, with actual-room
layout, visibility, navigation and visual review; these placeholder markers
are not themselves a pavilion design. Supporting walkable overheads later
requires synchronizing character/art extents and motion with routing,
including asynchronous replacement and rerouting occupied paths, without
silently rejecting or resizing existing characters. Exterior geometry
placement remains bounded by the original room.

### Wider ground and collision investigation

The actual opt-in engineering transition now extends from x=3.8..8.8,
z=-9..-6.4 (previously x=5.4..7.7). Validation confines each transition
to its owner's rearward x corridor and rejects projections into another
zone's corridor; this conservative rule does not support stacked owners.
The opening and solid rear wall are unchanged. Existing ground unions and
route logic serve the extension; tests cover both new outer destinations,
solid wall blocking, existing connector paths and legacy behavior.

The route from x=4.2, z=-8 is sampled with picking in isolated actual
`createWorld` at desktop/narrow, morning/evening. The supported front
camera hides most added ground behind the rear wall; passing a picking test
does not establish that the actor is visually legible. Diagnostic
rear-facing fixture screenshots compare the narrow and wider ground at
`files/campus-ground-34/actual-ground-before-exterior-8-1280.png` and
`files/campus-ground-34/actual-campus-exterior-8-1280.png`; that camera is
test-only and is not a supported room view. No courtyard design or preview
is implied by this technical extension.

**Height-aware composed collision remains blocked.** Navigation accepts
only 2D footprints, and runtime `setAgentCharacterArt` may replace an
actor with art whose render height has no maximum in character validation.
It cannot establish a safe headroom for every actor. The existing
`spatialLayout.overheads` has no such clearance contract either. Composed
ground-level and elevated pieces therefore remain conservatively colliding;
tests record this behavior rather than claiming passable beams. Ordinary
geometry placement is still restricted to the original room bounds.
A safe follow-up requires a shared, enforced actor clearance contract
covering runtime art changes and a height-aware navigation/placement model,
then route and visual regression tests. No candidate asset was promoted.

### Engineering composition trial (not retained)

A single actual-campus trial framed the new opening with two separate
eligible-geometry side returns and added a short lantern with two local
warm lights. All six existing engineering workstations stayed in place.
The trial was removed after renderer inspection: it still read as the
same enclosed office with two posts, and the 2.3-unit-wide exterior slab
did not establish a courtyard, architectural massing, or a convincing
landmark. The visible evening lantern did not compensate for those gaps.
No golden-room approval or separate preview is warranted.

The isolated production renderer captured occupied and one sampled walking
route at 1280x800 and 390x800, 08:00, 18:00 and 20:00. Compare the
retained transition at
`files/campus-transition-32/actual-campus-8-1280.png` with the removed
trial at `files/campus-composition-33/actual-campus-8-1280.png`; the
trial walking and evening captures are in the same directory. The trial
passed the selected worker-picking and all-desk route tests, but these
sampled checks do not prove continuous actor visibility or crowd behavior.
The renderer test now includes the 18:00 time in future transition captures.

At the time of this trial the authored extension had room for passage but
not a meaningful courtyard; ordinary
geometry placements are validated against the original room bounds and
cannot be placed on that exterior slab. Ground-level geometry is also
treated as an enclosing obstacle even for elevated crossbeams. A credible
larger outdoor composition requires a coordinated physical-ground,
placement/obstacle and camera design, rather than relabeling these posts
or bypassing validation. This is not a proof that such a design is
impossible. The retained room remains the previous functional opening,
including removal of the window and its beam. Existing previews were not
changed, and no new asset was generated or promoted.

### Rear-shell transition integration

The earlier integration authored one engineering-owned, full-height rear-wall
opening at x=5.7..7.45 and exterior ground at x=5.4..7.7,
z=-9..-6.4. The live renderer clips the legacy rear wall sections, cap and
trim to the solid ranges, and joins a separately colored ground slab to the
existing floor. Separate solid wall footprints are used by navigation; the
physical walkable region includes the authored exterior, without extending
the whole room boundary. Existing spatial layouts and game-scene rendering
do not use this feature.

Validation checks ownership, bounds, clearance and overlap, and rejects
openings that intersect mounted windows, seams, structural blocks, sconces,
posters, bookcases or signs instead of silently removing them. The campus
deliberately removes the engineering window at x=6.4 and moves its nearby
plant from (6.6, -5.36) to (8.5, -4.65). Losing that window also removes
its authored window beam; changed sunlight and shadows cannot be claimed
pixel-identical to the former room. All other authored shared content,
desks, zones and connectors are guarded by the baseline fingerprint.

The production `createWorld` fixture captures baseline and changed occupied
views at 1280x800 and 390x800, 08:00 and 20:00 in session
`files/campus-transition-32/actual-{baseline,campus}-{8,20}-{1280,390}.png`.
It also samples a synthetic worker at 0, 20 and 40 percent of one route
from the extension toward slot 5 and picks that worker in each view/time
combination; see `walking-0.2-8-1280.png` and
`walking-0-20-390.png`. Navigation tests sample a route through the opening,
check solid-wall blocking and find a route from all 16 workstation
approaches to the extension. These checks do not prove continuous actor
visibility, all camera angles or crowd behavior.

This is a **technical prerequisite**, not a pavilion or approval-ready
golden room: the new ground reads as a bare rectangular patch, the exterior
has no complete courtyard composition, and the worker is small in narrow
view. The current feature supports full-height rear openings, not arbitrary
partial-height windows or mixed spatial layouts. Existing preview snapshots
remain pinned to their earlier test-only commit. No candidate art was
promoted and no generation was performed.

### Earlier standalone segmentation prerequisite

`segmentShellWall` is a standalone, typed box-subtraction primitive with
bounded opening count and validation for owners, finite dimensions,
out-of-bounds openings, duplicate ids and intersecting openings. It returns
separate solid boxes, including headers; its unit test checks a door opening
and solid material on both sides. It is not connected to an environment
schema, renderer, collision or a room. In particular, it does not validate
against room bounds or identify wall-mounted details. It is not a completed
partial-shell facility or evidence of a walkable transition.

The current rear wall lies at `room.back`, and the navigation safe-point
check constrains destinations to the inside of that boundary. Cutting the
wall there alone would not produce a supported traversable exterior. A
complete integration must explicitly model the extension's physical ground
and walkable bounds, clip the legacy wall/cap/trim consistently, validate or
explicitly relocate intersecting windows and mounted details, and derive
collision only from appropriate ground-level solids. It must preserve
neighbor lighting and floor rendering and be checked through actual
`createWorld` and route tests. These are outstanding implementation tasks,
not evidence that they cannot be solved. The opt-in campus is unchanged.

### Engineering-courtyard transition mapping (design only)

The selectable room is still unchanged. A potential engineering-owned
physical treatment could cover approximately x=3.55..9.4 and z=-6.4..5.35:
the engineering desks and rug, plus the rear strip between the semantic
zone and the existing outside wall. This is a design envelope, not validated
ownership or a proposed new semantic zone. The research and executive
zones and their desks remain outside it; the shared boundary lamp needs
separate clearance and visual consideration. The engineering connector
ends at (3.55, -1.05), on its west edge, and the existing engineering
corridor wall follows x=3.45 from z=-6.3 to -2.6. A viable design must
retain a walkable connection through that edge and preserve the existing
transit and desk-approach routes.

The envelope is not empty: it contains the right studio's rug
(x=3.775..8.425, z=-1.95..5.35), the right rear plant, the review
cabinet/monitor at (7.5, -3.35), and the right rear bookcase. The rear
window centered at x=6.4, full-width wall layers, cap and trim share the
same edge. The sconce at x=4.2 is close enough that replacing it could
change light outside this envelope. A genuinely exterior treatment must
account for the wall, window, trim and edge beyond it together, not just
overlay a wall or change the rug. Existing desk and actor contact shadows
also sit above the current floor and rug, so an added floor must respect
their layering.

No integrated candidate or new renderer facility was produced in this
pass. In particular, the prior regression fingerprints the entire shared
wall/floor and constrains added geometry to the semantic zone; it would need
to be replaced by precise physical-ownership and neighbor-preservation
assertions rather than simply removed. Any reusable partial-shell design
must clip full-width wall/cap/trim consistently, handle affected window and
wall-mounted details, preserve the unaffected sconce's contribution, and
validate its surfaces and obstacle bounds alongside existing routing.
`geometryPlacementBounds` represents a composed prop by one enclosing
rectangle, so a multi-post frame cannot safely imply a walkable opening
without separate obstacle-aware parts or an appropriate wall abstraction.
Camera focus/resize, actor visibility and picking would still need actual
occupied renderer proof.

The previous overlay captures below demonstrate the failure of that
specific approach, not the outcome of this newly mapped alternative.
The floor/shell transition has not yet been implemented or visually
evaluated; the real room is not ready for a review snapshot or golden-room
approval. No new asset was generated or promoted.

### Scoped shell experiment (not retained)

An experimental regional surface/wall/overhead facility was tested against
the actual campus and then removed along with the trial room changes. It
retained the legacy shell and rendered a local windowed wall, but the result
was an interior partition rather than a pavilion opening to a courtyard.
The existing rug obscured most of the new ground surface. Compare
`files/campus-transfer-29/actual-campus-engineering-18-1280.png` with
`files/campus-regional-31/actual-campus-engineering-18-1280.png`; the
regional directory contains actual-campus captures at both widths and
08:00, 18:00 and 20:00. They are experimental, not current room content.

The engineering bounds are separated from the current room's outer
boundaries by 0.4 units east, 2.7 south, 5 north and 12.85 west; its
legacy rear wall is full-width at the northern boundary. An overlay confined
to the existing zone therefore cannot open that rear wall or reach an
exterior without treating space outside the zone. This does not prove that
every possible interior courtyard design is impossible; it identifies why
the trial could not establish the requested outdoor pavilion while keeping
the shared floor, shell and neighboring appearance unchanged. A future
solution needs an explicitly bounded transition beyond the current semantic
zone or a genuinely convincing contained composition, with routing and
neighbor visual proof. No such solution was established here.

The experiment's actual-campus screenshots and the selected occupied
slot-5 picking checks completed. The wider renderer test then timed out
because the old three-pavilion fixture inherited the new regional data
while replacing the campus zones and whole shell; its combination failed
validation before stage readiness. The experimental facility was not
retained, so that compatibility issue remains a design requirement rather
than a fixed regression. The selectable campus, renderer and pinned preview
remain unchanged; no golden-room approval is implied.

### Bounded engineering-only transfer trial

The selectable campus is **unchanged** after a trial within its existing
engineering bounds. The trial retained the whole legacy floor, shell,
lighting, other ten desks, zone definitions and connectors. It placed the
six engineering workstations in two columns of three and added a narrow
authored frame behind them. Schema validation, sampled connector/commute
routes and a slot-5 occupied picking check passed, but the result still
reads as a single enclosed office with a crossbar: it provides no courtyard
or distinct pavilion massing, and the mirrored desk columns resemble the
research studio. It was rejected, not integrated.

Compare the pre-trial actual campus at
`files/campus-transfer-29/actual-campus-engineering-18-1280.png` with the
trial at `files/campus-local-30/actual-campus-engineering-18-1280.png`.
Both folders also contain actual-renderer 08:00, 18:00 and 20:00 captures
for overview and engineering focus at 1280x800 and 390x800. The trial
used synthetic actors; selected picking and navigation do not establish all
actor visibility, continuous clearance or interaction behavior.

The concrete constraint remains the existing room's shared continuous
wall/floor and the 5.55 by 5.9 unit engineering zone: a frame and reordered
desks cannot expose an exterior courtyard without changing the enclosing
shell and adjacent space. A local shell transition and circulation design,
with proof that neighboring studios and their lighting remain unchanged,
is needed before a convincing actual-room draft. No mixed-shell mechanism
was implemented in this pass. A regression now fingerprints the shared
room, connector/zone definitions, existing geometry and ten
non-engineering desks, preserves slot identity, and confines new geometry
to engineering. The user-facing preview remains pinned to the earlier
test-only slice; it does not show this rejected trial.

### Actual campus transfer assessment

The selectable `happymachines.campus` remains unchanged; the pavilion is
still a non-selectable fixture, not an actual-room golden draft. A direct
transfer is not scoped to engineering: the study moves all ten
non-engineering workstations, changes all three zone bounds and connectors,
replaces the full-room shell and changes the shared daylight. Its engineering
zone reaches z=9 while the current room ends at z=7.2. Applying its spatial
layout to the current room fails environment validation. `world.ts` treats
`spatialLayout` as a whole-room choice: it suppresses the legacy wall
profile and replaces the floor, rather than composing a local pavilion
with the existing shell. Therefore copying the prototype into the
selectable campus would change the other studios before the CAMP-2 gate.
A safe real-room transfer needs a bounded mixed-shell/ground approach or
an engineering composition designed for the existing shell, plus its own
route, camera and occupied-scene validation. Neither has been established
in this pass; small decorative edits would not deliver the requested
pavilion. This is a technical and creative blocker, not an approval.

The actual campus and the pavilion study were both rendered by `createWorld`
with 16 stationary synthetic Copper actors at 1280x800 and 390x800,
overview and engineering focus, and 08:00, 18:00 and 20:00. Compare session
`files/campus-transfer-29/actual-campus-engineering-18-1280.png` with
`pavilion-slice-engineering-18-1280.png`, and the corresponding 390px
20:00 images. The study has an open courtyard and more distinct pavilion
framing, but narrow occupants are considerably smaller. Slot 5 is pickable
in both occupied 18:00 engineering views at each width. These are isolated
renderer comparisons, not evidence that the actual app is displaying the
study, nor proof of all actors' visibility and picking.

The selectable campus's existing queue and transit tests cover all 16
desks; this pass also verifies those routes for the pavilion fixture. Both
sets of connector and desk-approach checks pass, but not continuous crowd
flow. The existing camera interruption/resize tests exercise the spatial
fixture and legacy focus path, not a hybrid transfer. No candidate art was
promoted or loaded into a room, and no existing preview was changed.

### Eave occlusion correction

The test-only engineering slice now uses short side-return eaves instead of
the two front crosswise bars. In the actual `createWorld` fixture the old
bar hid most of the synthetic worker near the courtyard approach. Compare
session `files/campus-occlusion-28-baseline/present-1280-8-route1.png`
with `files/campus-occlusion-28-after/present-1280-8-route1.png`; the
corresponding 390px evening captures are in those same directories. The
new eaves still frame the sides but do not solve the broader architectural
and landmark design gaps. The narrow actor remains very small.

An opt-in renderer regression samples nine positions on one computed
courtyard-to-slot-5-workstation route at 1280x800 and 390x800, at 08:00
and 20:00. Before the correction its first desktop morning sample changed
537 pixels against 1,183 in a no-eave control and failed the 80% threshold;
afterward all nine samples cleared that threshold. At desktop the measured
counts matched the no-eave control; narrow framing differs slightly when
overheads are removed, so the ratios are not exact visible-sprite
percentages. These are actor-associated image differences, including
shadows and lighting, not a silhouette or continuous-visibility guarantee.
Six desk samples also appear in `metrics.json`, but toggling an active
worker changes desk effects; those numbers cannot establish working-actor
visibility. The test picks the courtyard worker at one sampled position in
each of the four view/time combinations.

Fresh occupied synthetic captures at 08:00, 18:00 and 20:00 are in
`files/campus-occlusion-28-occupied/pavilion-slice-{overview,engineering}-{8,18,20}-{1280,390}.png`;
the 18:00 desktop walking capture is alongside them. The 18:00 occupied
engineering view picks slot 5 at both widths, and the moving worker is
picked after reaching the workstation. These checks do not establish
visibility or picking for every actor, other routes, continuous movement,
alternate tilts or crowds. A separate comparison verifies identical floor
obstacle bounds, both connector routes, and all 16 desk-approach routes to
the selected engineering connector endpoint before and after the eave
change. Capacity, interaction and camera checks remain bounded to their
respective synthetic tests.

This is fit to show as **draft progress**, not golden-room approval. The
fixture is non-selectable; no candidate asset was placed or promoted and
no generation or spending occurred. A convincing eligible landmark and
cohesive pavilion remain creative blockers before the explicit visual gate.

### Split-wing engineering slice

The concept's biggest gaps versus the prior fixture are a cohesive
architectural roofline, connected garden with a landscape-scale focal
point, and an engineering space composed around more than identical desks.
`tests/fixtures/engineering-pavilion-slice.ts` advances the split-wing
study in an isolated `createWorld` environment: two desk groups flank a
central aisle, stepped eaves and individual posts frame the open cutaway,
and a planted courtyard frame and visible lanterns pair with local point
lights. It uses existing eligible assets and geometry only; no selectable
pack, existing office, art eligibility or user state changes.

One consolidated correction moved the existing eligible plant into the
empty central bed and reduced the initially harsh local lamps. The result
is a useful **unapproved draft**, not a finished golden room: the two work
groups and lantern sources read more clearly, but roof fragments still
look like flat bars, the central frame and small plant are not a convincing
landscape-scale landmark, and the same desk sprites remain repetitive.
At 390px zone fit shows the full room but workers are small. The selected
walking snapshot from that pass showed the worker partially hidden behind
an eave; the later correction and its limits are described above. A
production-ready cutaway and an eligible landscape landmark remain open.

Evidence from the actual isolated renderer is in session
`files/campus-pavilion-27-final/pavilion-slice-{overview,engineering}-{8,18,20}-{1280,390}.png`,
plus `pavilion-slice-walking-18-1280.png`. The earlier uncorrected views
are in `files/campus-pavilion-27/`. Occupied captures use 16 stationary
Copper clones, not real activity. The sampled worker traverses a fixture
route and is pickable after arriving; the occupied 18:00 engineering
fixture also picks that worker at desktop and narrow width. Projection is
not proof that every actor or route remains visible or pickable.
Validation checks 16 unchanged slot/id pairs, asset eligibility,
environment navigation, both connector routes via navigation validation,
and all 16 desk approaches to one engineering connector endpoint. It does
not establish simultaneous crowd flow or all possible interactions.
No asset or golden-room approval is implied.

### Two spatial proposal studies

Two **test-only**, non-selectable environment variants in
`tests/fixtures/campus-spatial-proposals.ts` use the draft's real
coordinates and eligible assets. They are original massing experiments,
not extracted concept images, asset approvals, or finished rooms.

| Study | Courtyard and engineering hypothesis | Renderer finding | Implementation cost if pursued |
| --- | --- | --- | --- |
| Garden court | A low central planted island at `[-1.5, 0]`, two perimeter approaches, and a continuous workshop veranda and canopy. The six engineering workstations remain grouped together. | Occupants are not hidden by a tall courtyard object, but the planter is largely lost behind the front canopy. The workshop still reads as identical desk rows. | Lower layout/routing cost because workstation coordinates are unchanged; substantial landscape, focal-point and architectural design still needed. |
| Lantern court | A narrow central beacon at `[-1.5, 0]`, existing plant offset west, and two differently elevated workshop canopy wings around a central aisle. Six engineering slots form two groups of three. | The opening and aisle differentiate the workshop somewhat and keep six synthetic workers visible in the selected front view. The beacon reads as a small post, not a landscape-scale landmark; the other two pavilions still look like detached office floors. | Higher: six slot-bound placements, surfaces and roof structure change, requiring interaction/picking, route, transition, occupancy and visual validation before any real integration. |

Neither is a supported final direction: both preserve too much of the
existing platform layout to achieve the concept's distinctive architecture,
and neither supplies a convincing central focal point. The split-wing
organization is the more promising *hypothesis* for a subsequent design
study, not a selected or approved composition. Both use the same inherited
daylight and local lighting; at 20:00 the engineering work area is lit but
the courtyard features are weak. At 390px overview scale the entire campus
and workers are very small; the zone view improves detail but cannot fix
the weak landmark. No art was generated or promoted.

Each prototype retains the 16 slot/id pairs and the test checks environment
and asset validation, both connector routes, and a route from every desk
approach to the engineering connector endpoint. On each proposal the
executive-to-research route is 5.80 units and the executive-to-engineering
route 13.20 units; sampled route midpoints lie on authored surfaces
(58/58 and 132/132 at 0.1-unit intervals). This is not a continuous
clearance, crowd-flow or pavement-width guarantee. Only the two designated
connectors and one per-desk destination were checked.

The actual `createWorld` captures use 16 stationary copies of Copper, not
real staff or activity. Six engineering workers can be distinguished in
the desktop front captures; projected positions do not prove visibility or
pickability and no walking or alternate-angle occlusion was measured.
Evidence is in session `files/campus-proposals-26/` with names
`{garden-court,lantern-court}-{overview,engineering}-{8,20}-{1280,390}.png`.
Images are isolated prototype evidence, not an interactive preview or a
golden-room approval request. A convincing landmark and materially distinct
pavilion massing remain creative blockers before that gate.

### Bounded zone camera fit

Campus navigation now supplies authored zone bounds to `focusZone`. For a
spatial layout the camera computes a zone-only zoom from the projected
floor bounds and overlapping wall/overhead heights at the current aspect
ratio and tilt, capped by the existing focused zoom and minimum zoom. It
recalculates on resize and tilt; point-only callers and non-spatial worlds
retain their previous behavior. Worker focus and overview settings are
unchanged. Manual wheel and drag interruption preserve the current spatial
FOV instead of letting the cancelled zone transition continue easing.

At 390x800 the old point focus projected the engineering bounding-box
corners as far as x=-110 and x=500; the bounded focus fits the measured
corners inside a 2% screen margin at the default tilt. The test's projected
1.15-world-unit vertical span at a workstation changes from 36.72px to
21.53px at 390px, versus 64.69px in the 1280px bounded view. This is a
geometry proxy, not a measured visible sprite height or a guarantee of
legibility: the narrow occupied capture makes individual actors small,
although the sampled worker remains pickable. Floor bounds do not guarantee
visibility of objects outside them, and the configured minimum zoom can
limit fit for more extreme aspect ratios or tilted geometry behind the
camera. The camera fit does not resolve the room's composition or landmark.

Isolated production-renderer captures, including occupied day/evening
views, are in the session's `files/campus-zone-fit-25/`; compare
`engineering-occupied-18-390.png` with the previous
`files/campus-composition-24-final/engineering-occupied-18-390.png`.
No preview, user state or asset eligibility was changed; this is not a
golden-room approval request.

### Engineering composition trial

A bounded occupied-room trial tested staggered engineering workstations,
quarter-turn desk orientations, a lower courtyard planter, a relocated
lantern and a wider focused zoom. Actual `createWorld` captures showed
edge-on monitors on rotated desks, a visually empty planter and an
undistinguished pavilion. The wider zoom also changed individual-agent
focus because both use the same focused zoom setting. One consolidated
correction restored the original orientations, arbor, lantern and camera;
the remaining desk stagger still read as two rows and was also discarded.
No scene or production environment change from this trial was retained.

The synthetic stage now supports `occupied=1`: six stationary Copper
clones occupy the engineering desk approaches, without claiming to
represent real identities or activity. The browser test captures 08:00,
18:00 and 20:00 at 1280px and 390px and checks all six can be projected;
projection does not prove that every actor is visible or pickable. The
existing single-actor picking and camera-interruption coverage remains.
Final baseline evidence is in the session's
`files/campus-composition-24-final/engineering-occupied-{8,18,20}-{1280,390}.png`;
the rejected first trial and corrected stagger are respectively in
`files/campus-composition-24/` and `files/campus-composition-24-corrected/`.
These captures are isolated synthetic production-renderer evidence, not
an interactive room preview or visual approval.

The pavilion and work areas still lack a distinctive composition, and the
courtyard lacks a landscape-scale focal point. Narrow focused framing
clips side details; independently fitting a zone would require camera
engineering rather than changing the shared agent-focus zoom. Existing
desk sprites do not read well at the tested quarter-turn angles. These
observations do not establish that eligible geometry cannot solve the
creative problem, only that this bounded pass did not solve it. No
candidate was placed or promoted, no generation or spending occurred,
and neither individual asset nor golden-room approval was granted.

### Landmark placement and evening mitigation study

The non-room study in `tests/fixtures/campus-landmark-study.ts` compares
the unchanged tree at center `[-1.5, 0]`, west `[-8.7, 0]`, and east
`[8.7, 0]`, using the draft's surface, wall, geometry and desk coordinates,
actual overview camera and FOV calculation, connector routes and lighting
rig. It is intentionally schematic: wall windows are solid, desks are
boxes, and eligible sprite props and plants are not rendered. The reverse
view reflects the camera position for diagnostics; it is not a claim that
the app exposes a reverse orbit. The tree height 4.3 and anchor `[64,115]`
are still provisional.

The west position is the only promising option of these three for further
review, not an accepted room composition. The center intersects the existing
arbor footprint. The east stem is only 0.5 units from an existing plant
center and is within 0.6 units of a floor obstacle. The west stem clears
all existing floor-obstacle bounds at an **assumed**, not approved,
0.6-unit root radius. Its canopy is close to the west garden walk and room
edge, and being at the perimeter weakens the central courtyard focal point.
It has not been added as a navigation obstacle; routes do not account for
the hypothetical tree.

For each placement and desktop/narrow front and reverse views, the study
independently samples one actor at each of 16 desk positions and nine
positions along each of the two existing connector routes, with walk and
working sprite frames. It compares changed rendered pixels with and without
the tree, keeping the other schematic geometry in both images. At 20:00,
the center/front case drops below 85% of the tree-absent pixel count for six
of 34 samples; one engineering connector sample falls from 320 to zero
pixels at 1280px. West has no samples below 85% among the 34 measurable
front and desktop reverse samples, or 31 measurable narrow reverse samples.
The three excluded narrow reverse samples had fewer than 10 baseline pixels.
This threshold is a diagnostic, not a usability guarantee: proxy desks can
already obscure actors, frame/light differences affect pixel counts, only
two routes are sampled, and no real picking, collision, routing changes or
continuous animation are exercised. `walk-sampled.gif` stitches nine
separate route snapshots with different walking frames; `work-sampled.gif`
stitches four working frames at one desk. Neither is the runtime animation.

An isolated warm point light at `[treeX + 0.8, 1.8, treeZ + 0.9]`, range 4,
decay 2 and intensity `7 * night`, makes the west canopy and trunk more
readable from the front at 20:00 without changing global or legacy light.
The reverse face is still dark and the light lacks an authored visible
fixture, so this is not a production-ready lighting design. No room,
environment pack, production lighting or eligible-asset geometry was
changed.

Evidence: `files/campus-landmark-23/placement-light-comparison.png`,
`west-front-390-20-light1.png`, `west-back-390-20-light1.png`, the two GIFs,
and `metrics.json` in the same directory. The overview becomes very small
at 390px. A true production-room fit, light source, actor visibility across
other routes and focused camera views, density and final anchor remain
unverified. The PixelLab trace/lint's 91 isolated-color and six corner
warnings remain documented, not waived or represented as clean. These open
visual/scale checks prevent an asset approval request under the art QA
gate. The tree remains ineligible and the separate CAMP-2 golden-room
approval remains ungranted; no generation, spending or preview access
occurred.

### Four-tree comparison and isolated occlusion

The four original PixelLab frames were compared at native and nearest 3x
scale and at identical 4.3-unit height and provisional `[64,115]` anchor in
the non-room composition. `files/campus-tree-qa-22/variant-comparison.png`
shows both. Frame 0 is the strongest of this set: its tiered canopy and
twisting trunk read at overview scale; frame 1 loses fine branches, frame 2
is narrower and noisier, and frame 3 reads as a darker single mass. The
choice is an assessment, not an approval. Frames 1-3 are served only from
the session evidence directory by an explicitly enabled test route with
fixed SHA-256 checks; they are not catalogued or placed in a room.

The selected original `campus-pixellab-landmark-tree-review-01` remains
unchanged: 128x128, SHA-256
`7a54caab18839cf77400b107905a2501fc1952c03243556455f9697c4a26dc23`,
PixelLab job `e099550b-73d8-4581-aa78-ea1b2b8ffc1a`, object
`c93e751f-dbeb-414e-8494-7dc9d682fe8c`. No derivative was warranted:
the 91 isolated-color warnings lie amid textured canopy and bark, and the
six corner warnings do not establish an obvious defect worth repainting.
They remain open visual warnings, not clean QA. No pixel changed and there is
no before/after correction to claim; the comparison sheet shows the original
in both pixel and renderer contexts. Palette and full provenance remain in
`prompts.md`.

`files/campus-tree-qa-22/occlusion-comparison.png` compares overview and
tilt at 08:00 and 20:00. The fixture samples an approved walking frame at
three positions and an approved working frame, not continuous animation or
a real desk interaction. Actor shadows are disabled for pixel-difference
measurement. At 1280x800 the front walking sample changes 1009 pixels and
the behind sample 156 in overview; at tilt they change 1110 and 186.
These are different positions, not an occlusion percentage, but the
behind-tree actor is visually difficult to see. The tree is also dark in
the evening. The 390px sample is `tree-motion-narrow-16.png`; complete
captures and measured counts are in the same directory. The stage uses
production sprite materials, light rig and camera math, but is not
`createWorld`: it cannot establish real-room picking, navigation, depth,
continuous movement, or final anchor and scale.

This is not yet a responsible asset-promotion request: actual courtyard
placement and mitigation of actor occlusion and evening readability remain
unproven. Individual asset and golden-room approvals are separate and
ungranted. No candidates entered rooms, no originals were overwritten and
no generation or spending occurred.

### Pavilion composition review and room-draft side returns

The review-only fixture assembles the existing four architecture candidates
and tree with a static approved actor, desk, simple pavilion shell and
courtyard. It loads candidates directly in a standalone Three.js stage, not
in a room pack or through the production asset loader. The stage uses the
shared sprite materials, normal maps, daylight, world light rig and spatial
camera-fit function; its geometry, framing, shadows and local lighting are
only a study, not the actual room. Nothing is flattened or promoted.

The decision sheet is `files/campus-composition-21/decision-sheet.png`, with
full-sized captures `composition-{8,16,20}-{1280,390}.png` in the same
directory. At both widths the tests verify at least 10 changed rendered
pixels per static character when each character alone is hidden (actor
shadows disabled for this measurement). They also check that the five
window/pier pairs' horizontal world-space source-bounds spans overlap and their
planes are 0.05 world units apart. These are coarse checks, not proof of
watertight pixel seams, depth ordering from other angles, actor movement,
picking or collision. The facade reads as repeated flat panels rather than
a complete building system, and the window loses contrast at night. The
tree is readable in this composition but its real courtyard fit and the
documented lint findings remain unresolved. Candidate scale and anchors
remain provisional.

Separately, the synthetic campus draft's engineering side returns are longer
and taller using existing shared wall geometry. Actual `createWorld` captures
are in `files/campus-return-21/`, including `overview-16.png`,
`engineering-16.png`, `engineering-20.png` and
`engineering-16-390.png`. These enclose the room more clearly without the
large obstructing fascia from the prior trial; the courtyard still lacks a
landscape-scale landmark and the narrow view still crops the room. Navigation
validation passes and both connector routes equal those with the old returns.
This is a draft refinement, not a finished CAMP-2 golden room. Individual
asset promotion and golden-room visual approval remain separate and
ungranted; no new generation, preview access or live-state access occurred.

### PixelLab architecture component pilot

One text-only, 10-generation PixelLab call produced four separate 128×128
review frames: timber screen, stone pier, open window frame and low stone
wall. They were staged unchanged with `sceneEligible: false`; no provider
review frames were selected, and no asset was added to a room. Binary alpha,
palette counts, exact prompts, raw hashes and lint results are recorded in
`prompts.md`. The scene-eligible count remains 37. The building-kit API was
not used because its documentation did not establish transparent window
openings or compatibility with this renderer.

The native and 3× sheet is `files/campus-architecture-pilot/architecture-native-3x.png`.
Sanctioned showcase images are `architecture-screen-showcase.png`,
`architecture-pier-showcase.png`, `architecture-window-showcase.png` and
`architecture-planter-showcase.png`. The isolated production-material
comparison captures `architecture-overview-16.png`,
`architecture-close-8.png`, `architecture-close-16.png` and
`architecture-close-20.png` in the same directory.

These are individual flat sprites, not a joined building kit; the pier's
strong painted light gradient conflicts with neutral lighting, and the window
is quite dark in the evening comparison. The stage lacks actual architecture,
perspective joins, local occlusion, collision and actor interaction; scale and
anchors are provisional. Three components have lint warnings, and the
window's clean lint alone does not establish integration quality. This is
comparative evidence, not a request to promote any of them or an approval
of the golden room. A separately designed, production-renderer pavilion
composition remains necessary. The asset and CAMP-2 visual gates remain
separate. No existing preview or user state was accessed.

### Engineering threshold and roof-massing trial

The isolated draft now has a paved engineering courtyard apron and two
garden walks using existing shared ground surfaces. They clarify the
threshold without changing connector routes. This is a modest ground-plane
change, not the requested architectural transformation. The production
renderer images at `files/campus-apron-20/overview-16.png`,
`engineering-8.png`, `engineering-20.png` and
`engineering-16-390.png` show the result: the landmark remains small,
engineering remains desk-heavy, and narrow framing still crops the room.

A single deeper fascia, soffit and side-eave massing trial was removed after
review: `files/campus-massing-20/engineering-16.png` and
`engineering-16-390.png` show the broad band obscuring the courtyard
landmark. The trial does not solve the concept's transparent, distinctive
pavilion architecture. A stronger architectural approach and a suitable
landmark remain necessary before the CAMP-2 review gate; this is not a
claim that asset approval is the only blocker. The unapproved tree was not
placed or promoted, no art was generated, and no existing preview or user
state was accessed.

### Isolated tree comparison, not room integration

`tests/fixtures/campus-asset-fit.html` is a synthetic, non-room review stage.
It loads the unchanged PixelLab candidate only inside this fixture, alongside
the approved mint character and oak desk and the scene-eligible *proposed
legacy* monstera. It uses the production normalized sprite and normal-map
materials, shared campus camera/FOV calculations, sampled daylight and the
same ambient, hemisphere, directional and authored local light calculations.
The common lighting calculation is extracted into `world-lighting.ts`;
tests compare it with the prior calculations for campus and legacy at four
times. The shared helper caches its color constants instead of allocating
them at each lighting update.

The candidate's provisional height of 3.2 and anchor `[64,115]`, the 1.52
legacy plant height, and 1.2 desk height are comparison assumptions, not
approved placements. The desk uses its manifest anchor `[40,54]`. The
character frame uses the authored 0.95 by 1.32 render dimensions, but is a
static scale reference, not an occupancy or animation test. The stage lacks
the actual courtyard geometry, material treatments and depth ordering;
its camera is an approximation of focused framing. It cannot establish
real-room occlusion, actor interaction, navigation or final fit. Its long
sprite shadows and nighttime light pools should not be mistaken for a
finished courtyard. The tree is dark at 20:00 even with the draft's
authored local lights.

Overview and close captures at 08:00, 16:00 and 20:00 are in
`files/campus-fit-19/` (for example `overview-16.png`, `close-16.png` and
`close-20.png`). They are suitable for human *comparative review*, not a
claim that the asset is ready for promotion. The 91 isolated-color warnings
and six jagged-corner warnings remain unresolved visual judgments, not clean
lint; original pixels and provenance remain unchanged. No new generation
or spending occurred; the prior reported balance remains historical.

Tests check every catalog asset lacking explicit scene eligibility against
the registry, production texture and prop loaders, and serialized room
reference validation. The workbench disables download when room validation
fails; the test does not exercise its download UI itself. The fixture never
calls `createWorld`, adds the tree to a pack or exports it. Individual asset
approval and the separate CAMP-2 golden-room approval remain ungranted.
No new golden-room composition change was retained in this pass: the
existing actual-renderer evidence below still shows the landmark,
composition, evening and narrow-view gaps. No preview or user data was used.
The refreshed production-renderer captures after the lighting extraction are
in `files/campus-production-19/`, including `overview-16.png`,
`engineering-16.png`, `engineering-20.png` and
`engineering-16-390.png`; they show the same unresolved gaps rather than a
new golden-room composition. Focused eligibility, campus and camera tests,
the isolated capture, typecheck, world validation and build passed.

### Camera field-of-view interruption and candidate fit boundary

The campus wheel failure was not continued pan: two stationary desk
projections moved toward screen center after input while the legacy views
stayed fixed. Before the fix, the campus wheel moved the near desk 15.26px
and a second desk 73.96px; campus drag moved them 7.82px and 60.62px.
Canceling the pan/zoom return had left the separate spatial field-of-view
blend easing back to overview. Manual drag or wheel during a return now
holds that blend too. A subsequent agent focus and return restores the
manually chosen view; Fit Campus restores the original overview. The focused
isolated test covers wheel and drag in campus and legacy, two projected
desks, refocus/return and overview reset.

The permitted review-only showcase renders the tree as native and enlarged
images. The environment workbench's imported-image marker is a 2D room-plan
overlay excluded from exports, not a scene-lit sprite. The existing
`HD2DPlantStage` is an isolated WebGL demonstration for a different fixed
candidate with its own lighting and camera; it does not establish this tree's
actual campus scale, lighting, anchor, occlusion or fit. The production room
loader rejects review-only sprites. No eligibility bypass or misleading
room-fit image was introduced at that point. The later isolated comparison
above supplies a shared-renderer-material review, but not actual room fit.
The candidate's pixel warnings and provenance remain as documented below;
no new generation, promotion or spending occurred.

### PixelLab tree warning review and massing trial

The tree's pxl "orphan" finding is an isolated-color heuristic, not a count
of detached opaque pixels: all 6,123 opaque pixels belong to one 8-connected
component, so there are no alpha islands to remove. Sixty-eight of the 91
flagged low-contrast color pixels lie above row 80, 23 below. The annotated
image shows scattered canopy and trunk detail; some may be noise, but deleting
them all would impose an unreviewed texture change. Six doubled thin-line
corners also remain flagged. The candidate already has binary alpha and zero
off-palette opaque pixels; this bounded correction assessment changed no
pixels and does not claim clean lint or intentionality for every mark.

The native, 3x nearest-neighbor and lint sheet is
`files/campus-pixellab-tree-pilot/candidate-native-lint-review.png`; the
sanctioned review-only showcase remains
`files/campus-pixellab-showcase/pixellab-tree-showcase.png`. The native sheet
includes approved actor and desk images as a pixel-size comparison, not a
production-renderer fit test. The candidate remains room-ineligible; anchor,
world-scale integration, lighting and occlusion are unverified. Source,
prompt, palette, provisional anchor and hash are recorded in `prompts.md`
and the manifest. No generation or spending occurred in this follow-up.
Before asset approval, the unresolved lint marks and permitted in-renderer
fit review need an explicit path through the existing approval policy; this
is not a request to promote an asset that has not passed QA.

A trial of two shared overhead rooflines is captured at
`files/campus-massing-18/overview-16.png`. They read as thin trim rather
than meaningful pavilion massing, so the trial was discarded instead of
claiming a structural improvement. No other scene change was retained. The
actual-renderer capture and campus route tests passed, but the separate
camera-interruption assertion failed: campus-wheel drift was 16.68px against
a 15px threshold. After removing the trial, it failed again at 16.50px;
legacy wheel and drag were 0px, and campus drag 7.68px. The test notes a
separate overview field-of-view transition, but this run does not establish
whether the excess wheel drift is a regression or test-threshold sensitivity.
No camera fix or supported-device performance claim is made.

### Concept-informed engineering and PixelLab pilot

The new concept pack was inspected as visual direction only. Its third-party
mood-board material is not a licensed asset source and was not sent to
PixelLab or committed. The user's later explicit instruction permits
selective PixelLab environmental art for this iteration; it does not approve
any asset, supersede the individual approval gate, or change ordinary source
routing for future work.

The synthetic engineering pavilion now has glazed wall sections, a shared
bounded overhead lintel and a separate lounge rug; the shelf was moved away
from the glass. Overheads are validated, included in overview camera fit and
excluded from floor navigation. The production renderer captures in
`files/campus-concept-17-confirm/` show the frame connected and the shelf clear
of the glass. Compare `overview-16.png`, `engineering-8.png`,
`engineering-16.png`, `engineering-20.png`, `individual-16.png` and
`engineering-16-390.png`. The narrow engineering view still crops the room
sides; the courtyard still centers a small proposed-legacy plant, workstation
silhouettes remain repetitive, and evening is dominated by the lounge lamp.
The images are not an exceptional golden room or a CAMP-2 approval request.
The draft is synthetic, not a selectable or persisted live pack.

A single 10-generation PixelLab request returned four tree variants. Frame 0
is registered as `campus-pixellab-landmark-tree-review-01`, explicitly
ineligible for rooms. `prompts.md` and the manifest record the unchanged PNG,
prompt, request, palette, provisional anchor and SHA-256. Binary alpha and
palette checks pass; pxl trace reported 100% fidelity, but lint found 91 stray
same-color pixels and six jagged corners. It is not approval-ready; scale,
anchor and actual-room lighting remain unverified. The four-variant 3x sheet
is `files/campus-pixellab-tree-pilot/contact-3x.png`, and the sanctioned
showcase with native and enlarged previews is
`files/campus-pixellab-showcase/pixellab-tree-showcase.png`. The older two
rejected candidates remain ineligible. Nothing was placed in a room or
promoted. PixelLab reported $0 purchased credits and 1,772.20 subscription
generations remaining after the request; concurrent account activity could
change that balance.

Focused architecture, routing, eligibility and camera tests passed (85
passed, one capture test skipped because its evidence directory was not set
in that run); the isolated showcase test passed. Typecheck, world validation
and build passed. The earlier capture run supplied the renderer images above.
No existing preview or real state was accessed. These checks do not prove
GPU-memory disposal, occluded picking, supported-device performance or a fix
for the unconfirmed drawer freeze. Neither the tree nor the golden room has
been approved, and no deployment or CAMP-3 rollout has occurred.

### Camera interruption and scene-switch audit

Closing agent focus starts a camera return to the previous view. In an
isolated production-renderer regression, dragging or scrolling during that
return was overwritten by the continuing animation. Before the fix a
projected desk drifted 94–136px in the legacy office and 50–94px in the
campus after manual input. Dragging past the threshold or scrolling now
cancels the return; without input the original return still happens. The
test covers both scenes and both input types. Campus projection still shifts
slightly during its separate overview field-of-view transition.

An isolated 16-agent app test switched draft campus to legacy office and back
twice, observing each old canvas detach, one new canvas and the expected
campus controls, without page errors or state mutations. This is not a GPU
memory or exhaustive resource-leak measurement. The production renderer
test also picked the visible synthetic worker in normal and tilted/narrow
views. Occluded-target picking and all camera interruption combinations
remain unproven; there is no claim that hidden objects cannot be selected.
Evidence is in `files/campus-audit-16/` and `files/campus-stage-audit-16/`.
The focused renderer and switch tests, 67 camera/campus/world tests,
typecheck and build passed. No existing preview or real state was accessed.

In this headless run startup long tasks reached 4,401ms desktop and 4,708ms
narrow; RAF p95 was 133.3ms and 16.8ms. These variable synthetic measurements
are not supported-device performance evidence and do not resolve the reported
drawer freeze. No art was generated or promoted. The campus remains below the
golden-room visual gate: it needs a landscape-scale landmark and distinctive
actor-compatible engineering vignette. Neither rejected tree is eligible.

### Engineering audit: rotated geometry footprints

The renderer rotates each composed fixture as a group, but navigation and
validation previously rotated the piece corners without rotating their
offsets. A synthetic offset piece at 90 degrees therefore had a footprint at
x=2.5..3.5, z=-1..1 instead of the rendered x=0.5..1.5, z=-3..-1; a direct
route crossed the rendered piece. Shared bounds now rotate the offset too.
Regression coverage checks all quarter turns, the unchanged zero-degree
case, and a route around the rendered position. The current spatial draft
uses unrotated geometry, so this is not evidence that a draft route was
previously blocked or that its appearance changed.

Existing draft route tests cover all workstation approaches, connectors and
transit; the focused clearance audit found each approach inside only its own
expanded workstation footprint. A fresh isolated 16-agent UI test exercised
desktop/narrow zone controls, keyboard focus, reduced-motion control styling
and metadata contrast; its captures are in `files/campus-audit-15/`. The
pass did not re-prove every camera interruption, picking or resource-lifecycle
scenario. In that run startup long tasks reached 478ms desktop and 436ms
narrow; RAF p95 was 33.4ms and 16.8ms. These synthetic measurements do not
establish supported-device performance or resolve the reported drawer freeze.
Focused routing/world tests, typecheck, world validation and build passed.
No preview or real state was accessed. The creative gap remains a landscape-scale
landmark and distinctive actor-compatible engineering vignette. Both tree
candidates remain ineligible and were rejected for approval; do not iterate
or request promotion without further owner direction. CAMP-2 golden-room
approval remains separate and has not been granted.

### Landmark candidate and desk fit review

The manifest has no approved plant-category sprite. `office-monstera-01`
remains scene-eligible proposed legacy art, while the extracted floor plants
and prior tree are review candidates, not approved for placement.

One new local pxl candidate, `campus-courtyard-grove-review-01`, was staged
with `sceneEligible: false`. Its source, reproducible build, provenance,
provisional anchor and hash are recorded in `prompts.md`. Binary alpha and
palette checks pass; pxl lint reports one jagged corner at [63,95]. The
bounded showcase review also shows a flat, simplified canopy, so this is not
an approval-ready asset. See
`files/campus-asset-review-14/candidate-contact-sheet.png` and
`grove-showcase.png`. Neither tree has been put into a room. Both require
quality fixes and explicit individual asset approval before any promotion;
golden-room approval is separate.

The existing actual-renderer `DeskSceneReview` now offers an isolated view
without the selected station's occupant or equipment, alongside the normal
occupied view. In `files/campus-asset-review-14/`, compare
`desk-01-isolated-width.png`, `desk-01-isolated-height.png`,
`desk-02-isolated.png`, and the occupied views. Width-fit desk-01 is notably
shorter than the current desk; height-fit is much wider. The occupied views
show that monitor and person still obscure much of the silhouette. Neither
fit establishes a compatible replacement without further workstation fit and
footprint work, so the existing runtime mapping stays unchanged.

No paid service, live preview, provider or real user state was accessed.
The best next decision is whether to authorize a further bounded candidate
revision/new approach to the landscape landmark, or accept a different
approved-asset direction. Neither candidate is ready for promotion; this is
not the CAMP-2 visual-approval gate.

### Wider courtyard structure and occupied-room review

The synthetic draft widens and raises the existing timber arbor and stone
planter surround, retaining the same proposed legacy plant and moving the
existing lantern to the widened frame. It adds no asset or live-room
eligibility. A trial of reversed engineering desks was discarded: the
16-agent render showed three coworkers hidden behind monitors. The staggered
layout was restored before confirmation. The renderer test now also captures
narrow overview and engineering views.

The final production-renderer captures are in `files/campus-stage-13-confirm/`
and the 16-agent UI captures in `files/campus-review-13-confirm/`. Compare
`overview-16.png`, `engineering-16.png`, `engineering-20.png`, the two
`*-16-390.png` images, and `happymachines-campus-zone-2-1280.png`. The larger
arbor reads more clearly at overview, but surrounds a small potted plant in
an oversized empty bed; it is not the landscape-scale vegetation in the
brief. The room still has six similar desks and evening remains dominated by
the lounge lamp. Narrow overview remains very small and narrow room focus
crops the sides. This is **not a CAMP-2 golden-room approval request**.

The remaining art gap is a reviewable landscape-scale plant silhouette and
more distinctive, actor-compatible workstation/task-light art. Existing
desk-01 did not establish a worthwhile replacement; the one staged tree
failed QA and stays ineligible. A further candidate batch or a different
approved asset direction requires owner direction and separate asset
approval; no candidate is approved by encouragement to continue. Golden-room
visual approval is a separate later decision.

Focused routing and renderer tests, 16-agent navigation/contrast/keyboard
checks, typecheck, world validation and build passed. The final synthetic UI
run was concurrent with other heavy checks, so its timing is not a controlled
performance comparison: startup long tasks reached 11,781ms desktop and
3,250ms narrow, with RAF p95 150.0ms and 16.7ms respectively. An earlier
same-pass run reached 791ms/742ms and 33.4ms/16.7ms. These widely variable
observations neither establish supported-device performance nor resolve the
unconfirmed drawer freeze. Existing previews were not changed.

### Courtyard arbor and lighting pass

The synthetic draft now places an open timber arbor around the existing
courtyard planter, moves the bench into view, adds a neutral pair of books to
the engineering shared table and adjusts local work and courtyard lighting.
The arbor is geometry, not a board or new sprite; the proposed legacy
monstera is unchanged. No staged tree was placed or promoted. The renderer
test now captures 18:00 in addition to morning and evening.

The bounded review and one confirmation are in `files/campus-stage-12/` and
`files/campus-stage-12-confirm/`; the latter includes `overview-16.png` and
`engineering-8.png`, `engineering-18.png`, and `engineering-20.png`.
Sixteen-agent desktop and narrow captures are in
`files/campus-review-12-confirm/`. The open arbor and bench are legible in
desktop overview and produce a clearer shared courtyard focal point. It still
frames a small potted plant rather than a landscape-scale landmark; six
similar desks dominate the engineering room, the table detail is small, and
evening's strongest pool remains the lounge lamp. The narrow overview fits but
is too small to judge fine detail. **This remains an unapproved draft, not an
exceptional golden room or a request to promote the failed-QA tree.**

Focused routing and renderer tests and the synthetic 16-agent navigation,
contrast and keyboard checks passed. Metadata contrast measured 5.00:1 light
and 6.11:1 dark. In that headless 16-agent confirmation, startup long tasks
reached 494ms desktop and 450ms narrow; RAF p95 was 33.3ms and 16.8ms.
These observations do not establish supported-device performance or resolve
the unconfirmed drawer freeze. Existing previews were not changed.

### Startup investigation

#### Normal-map follow-up

A temporary instrumented run of the 16-agent draft measured the interval
covering `drawImage` plus `getImageData` separately from the height/normal
loops and `putImageData`. The desktop observation included 337 calls,
1069.5ms combined draw/readback and 27.2ms combined processing; narrow
included 333 calls, 962.1ms and 49.8ms respectively. These are aggregate
instrumented wall times across startup work, not a single blocking task or
an uninstrumented benchmark; hashing, byte comparisons, world mounts and
browser scheduling affect results.

The probe grouped by dimensions, `flipY` and input hash, then compared full
RGBA input and generated normal-map output bytes within each group. It saw
zero source or output mismatches: desktop had 83 groups across 337 calls and
narrow 75 across 333. These observations apply to this fixture, not arbitrary
mutable textures. In each observation the 20x26 status-light sprite appeared
32 times as 32 distinct texture objects with matching input and output bytes;
the measured draw/readback total for those calls was 64.0ms desktop and
62.0ms narrow. Desktop had 315 distinct texture objects for 337 calls, narrow
311 for 333, so a texture-identity cache alone cannot eliminate most of the
observed duplication.

`normalMapForSprite` is already a per-world weak identity cache; the default
`cutout` path bypasses it. `statusLightArt()` creates a new fixed-image texture
per station. Normal maps are disposed via the owning world's collected set;
authored character textures also have reference-counted lifetimes and other
materials can replace maps. Cross-world or image-content caching would need
explicit mutation, orientation and ownership rules. A per-world status-light
reuse is a narrow candidate, but this pass did not establish a tested
implementation with exact rendering, repeated mount/unmount disposal and a
comparable uninstrumented before/after benefit. No cache or performance fix
was shipped; the evidence is insufficient to trade lifecycle correctness for
a speculative improvement. Raw samples are in
`files/campus-normal-investigation/byte-probe.log`; instrumentation was
removed. The existing preview and approval boundaries were untouched.

The same isolated 16-agent UI fixture was run sequentially at commit
`eeeda91b8e4e9de49b1855f2702e8fdb924a8059`, once with the existing campus
pack and once with the synthetic spatial draft. Without the CPU profiler, the
largest startup long tasks were 413ms/335ms (legacy desktop/narrow) and
369ms/368ms (draft desktop/narrow); both complete UI runs passed and reported
RAF p95 16.7–16.8ms. These single runs do not establish a performance bound.

An additional paired run with Chrome's 1ms sampling profiler captured startup
only. Longest measured tasks were 5401ms/5359ms for legacy and 5083ms/4644ms
for draft. The profiler substantially changes the measured timings, so these
numbers are diagnostic, not comparable to unprofiled startup. Source-mapped
samples in both profiles concentrate in the shared
`createSpriteNormalMap` (`sprite-normalization.ts`), including calls from
`cutout` during desk construction and `normalMapForSprite` during rendering.
This identifies a shared hotspot, not which pixel operation or resource
condition caused the earlier unprofiled multi-second stalls. A separate
profiled legacy run observed a 2909ms startup task and later timed out waiting
for a canvas; it was not a passing full UI run.

Logs and profiles are in the session's `files/campus-perf-compare/`; profiling
instrumentation was temporary and removed. There is no sound attribution of
the severe stalls to spatial-campus geometry and no performance fix in this
iteration. Investigate normal-map creation/readback and cache ownership under
representative hardware before changing rendering; maintain pixel/lighting
equivalence and resource disposal. The drawer freeze remains unconfirmed.

The synthetic draft now opens the engineering courtyard-facing wall between
two retained wall sections, reveals the existing planter on a stone terrace,
moves the bench toward the garden and staggers the six engineering desks.
No sprite or live-pack mapping changed. The actual renderer captures in
`files/campus-stage-11/` and `files/campus-review-11/` show the planter is
visible from the overview and engineering room. It still reads as a small
potted plant, the bench is mostly concealed, and the engineering room remains
dominated by similar desks. Evening retains a warm lamp pool but not a
convincing collection of intimate work-light pools. The narrow overview fits
but is very small. This is progress, **not an exceptional golden room or a
request to approve one**.

The existing desk-01 comparison did not establish its fit or a meaningful
silhouette improvement, so the shared desk-02 runtime mapping was preserved.
The failed-QA tree remains review-only and absent from rooms. No new assets
were generated or promoted. The still-running preview on port 61595 serves the
previous commit, not this iteration; it was not restarted or modified.

The isolated 16-agent synthetic run observed startup long tasks up to 3119ms
desktop and 3571ms narrow, with RAF p95 66.6ms desktop and 16.8ms narrow.
These are variable headless observations, not supported-device measurements
or evidence that the reported drawer freeze is fixed.

## Previous iteration

The shared renderer now supports bounded ground surfaces, cutaway wall segments,
centered windows and a fit-to-bounds overview. Wall footprints participate in
presentation routing; spatial-campus connector endpoints must also be clear and
connected to a workstation in their own zone. Existing packs do not opt in.
The experimental three-pavilion layout is **only a synthetic test fixture**,
not the selectable or persisted campus. It keeps all 16 desk slots, uses the
neutral handoff anchor and reuses existing scene-eligible artwork. No new art
has been generated, approved or promoted.

Renderer captures are under the session's `files/campus-review-10/` (16
synthetic agents at 1280x800 and 390x740, zone views, chat, and lighting) and
`files/campus-stage-10/` (empty and single-worker views, neutral and tilted
views, morning/afternoon/evening, and
`individual-walk-work.webm`). The roughly 18-second video scripts a synthetic actor
along a computed presentation route into a working pose; it is not evidence of
provider or scheduler activity. At 390px the overview fits without cutting off
the campus, but is small; focus enlarges a pavilion and intentionally crops
its surroundings. The engineering room groups furnished desks on a rug beside
seating and storage, and the entrance and path are offset to one side.
Picking was exercised at desktop and narrow widths, and the overview was
captured with camera tilt. The low courtyard planter is largely obscured by the
engineering wall and does not read as a landmark. The six repeated workstation
silhouettes still dominate the slice; warm local pools are visible at evening
but the surrounding space remains dim. This bounded final pass does not
demonstrate the requested exceptional golden-room quality.
These captures are design evidence, not a visual approval request.

In the latest headless 16-agent fixture startup included long tasks up to 436ms
desktop and 670ms narrow; RAF p95 was 16.8ms at both sizes. Earlier runs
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

### Candidate-art plan: inventory and decision gates

The actual manifest records approved `studio-oak-desk-review-01` (96x64, anchor
[48,51]) and `studio-oak-desk-review-02` (80x70, [40,54]), plus the Studio
chair, bookcase, sofa, coffee counter and file cabinet. Test the first desk as
an alternative before commissioning another desk: the live renderer currently
replaces desk art with desk-02 in `world.ts`, so using desk-01 per workstation
would require an explicit, tested mapping change rather than assuming a recipe
alone selects it. Neither desk variant establishes a courtyard landmark.
Native-image inspection shows desk-01 has a lighter, wider top and slender
legs, while desk-02 is darker and more compact. The existing isolated
`DeskSceneReview` renderer was captured with desk-01 and the current desk in
`files/campus-tree-review/approved-desks-showcase.png` and
`current-desk-showcase.png`. The selected desk is partly obscured by the actor
and equipment; the captures do not establish an improved engineering silhouette
or validate its footprint. No runtime mapping was changed.

Standard review-only intake on this isolated branch was subsequently
authorized, without modifying a running preview or granting room eligibility.
The intake creates `sceneEligible: false`, and environment validation rejects
ineligible catalog assets in room packs. One local pxl candidate,
`campus-courtyard-tree-review-01`, was staged through that path.
Its exact provenance is in `prompts.md`. It has binary alpha, zero off-palette
pixels and a provisional [63.5,151] trunk contact, but **fails pxl lint**
(two orphan pixels and two jagged corners after one bounded revision). The
previous pillow-shading finding is absent, but scene scale and ground contact
are unverified. The native/nearest-neighbor sheet also shows large dark canopy
patches that read as spots rather than convincing foliage; this revision is
not ready for art approval. Revised review captures are in the session's
`files/campus-tree-review-revision/`. They are not room-render evidence or an
approval request. No candidate promotion, room placement, paid service or
deployment occurred. Resolve lint and remaining visual QA before seeking
explicit user art approval; the separate golden-room approval gate remains
unchanged.

The manifest has no approved plant in its plants category or approved lighting
sprite; the active `office-monstera-01` and `modern-sleek-monitor-01` are
scene-eligible **proposed** legacy assets, not approved art.
`task-folio-review-01` and `team-review-tray-review-01` are existing unapproved
review candidates, not available for live placement. The extracted floor lamps
are also review candidates. The current fixture's procedural lamp and real
local lights are reusable; they do not supply a distinctive task-light sprite.

Recommended individual candidates, ordered by evidence from
`files/campus-stage-10/{overview-16,engineering-16,engineering-20}.png`:

1. **Courtyard tree**: one original canopy-and-trunk sprite with a legible
   silhouette above the engineering wall, planted in the existing geometry.
   Start with a provisional 128x160 canvas and bottom-center ground anchor;
   determine final dimensions and anchor after outline and in-render scale
   review. Match density against approved Studio furniture and the 48px
   character contract, not the proposed monstera as an approved palette source.
   After approval, map as a catalog plant or grounded catalog placement with a
   suitably sized physical footprint; verify the canopy is not hidden, the
   trunk contacts ground, and connectors and sightlines remain clear.
2. **Workstation accessory**: first compare the existing folio candidate and
   approved desk-01 against desk-02 in a review-only scene. Only if neither
   solves the repeated silhouette, propose one compact, neutral tool caddy
   (provisional 32x24 canvas, bottom-center surface-contact anchor), with no
   invented work status or text. After approval, adapt the workstation's
   local `decorationSlots`/rendering to place it at an authored desk-relative
   offset; do not treat a floor anchor as a tabletop position. Check chair,
   screen and actor occlusion at room zoom and maintain interaction targets.
3. **Task light**: one small adjustable tabletop lamp (provisional 32x40,
   bottom-center base anchor), with a separate emitter rather than baked glow.
   After approval, map its sprite to a desk-local placement and pair it with
   an appropriately positioned existing `localLights` point light or a tested
   local-light recipe. Compare morning and evening pools, legibility, and
   contrast; avoid brightening the whole scene or implying task activity.

Use the local pxl DSL for these props, one representative candidate at a time,
not Pixel Lab. The local tool is pinned at
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; its `SKILL.md` and `reference.md`
and the existing `art-src/studio-file-cabinet.px.js` / `prompts.md` workflow
were inspected. Record source file, exact brief, approved palette references,
tool commit, build and lint parameters, date, dimensions, final anchor and
output SHA-256. Build only the selected source into `.local/art-staging/`,
perform deterministic RGBA/alpha and palette checks, and retain review
candidate status; never overwrite approved pixels. pxl runs locally without
per-generation service charges; Pixel Lab balance and prices were not queried
and are unknown. Any paid generation needs separate explicit user authorization.

For each candidate, review native pixels and room-scale comparisons against
approved neighbors, binary alpha, zero off-palette pixels, clean pxl lint,
contact anchor and no baked shadows/glow, then capture actual renderer neutral,
morning and evening views at desktop and narrow widths. Review-only rendering
is not permission to set scene eligibility or publish. Obtain explicit user
approval **for each candidate before promotion**, then separately revisit
wall occlusion and routing; the owner must explicitly approve the actual
golden-room renderer evidence before rollout. Neither this plan nor the
current captures constitute either approval.

No supported-device performance regression, long-running memory, real-provider
or live-state assessment was performed here.
# Engineering courtyard study (unapproved, synthetic)

### Grounded PixelLab tree: individual-asset review

The test-only actual-campus-derived study now positions the unmodified
PixelLab tree on a separately colliding raised bed. The review uses pixel
anchor `[64,119]`, plane height 2.8 and bed-top y=.36, with the tree at
(7.7, -9.08). The east rear upright was removed **only in the fixture**;
the roots are visible on the bed without that pillar crossing them. The bed
and adjacent screen footprint reach the rear ground boundary, retaining a
conservative obstruction while the sampled route runs in front. The study
changes the surrounding courtyard and desk arrangement and is not the
selectable room. No tree or screen was added to the production pack.

Comparison images in `files/campus-tree-47/` are actual `createWorld`
captures, with no screen sprite: `comparison-{8,20}-{1280,390}.png` pairs
candidate absent and present, while `court-detail-1-8-1280.png` shows the
root contact next to a synthetic worker. The original, native and 3x pixels
and marked lint are in
`files/campus-pixellab-tree-pilot/candidate-native-lint-review.png`.
At five samples along one front-of-bed route, with the candidate on and off,
the worker was pickable at both widths and both times. Selected screenshots
show the worker visible, including in front of the trunk at the endpoint.
This does not prove continuous visibility, other actor sizes, tilts, routes,
crowds or production integration; picking alone is not visibility proof.

Checklist for the unchanged candidate:

| Item | Disposition |
| --- | --- |
| Alpha / antialiasing | 6,123 opaque pixels, 10,261 transparent; binary alpha and one 8-connected opaque component. |
| Frames and anchor | Single static frame; clip consistency is not applicable. Visible rows end at 118; test-only `[64,119]` is a bottom-center contact baseline, not a change to the provisional manifest anchor. The screenshot supports contact in this fixture, not every future placement. |
| Palette | Zero opaque pixels outside the recorded 13-color palette sampled from approved assets. |
| Trace and lint | PixelLab trace reproduced pixels at 100%; lint reported 91 isolated-color and six corner flags, not clean lint. The 91 are distributed across canopy and trunk (68 above row 80, 23 below), not detached alpha islands. Most appear as form texture; some high-contrast flecks may look noisy. The corner marks are small local thin-line edge steps rather than an evident broken silhouette; their individual aesthetic quality remains a human judgment. No unsupported pixel deletion or derivative was made. The skill requires trace/lint attempts for PixelLab, not a zero-warning threshold. |
| Silhouette and lighting | The original reads at native and desktop room scale, with no apparent baked floor shadow or light spill; cast shadows and illumination come from the renderer. At 390px evening the silhouette remains recognizable but detail is dark and small. |
| Mirror | Static single-facing tree; the reviewed placement is not mirrored, so directional mirroring and animation are not applicable. |
| Density and scale | At 2.8 units the 128-pixel canvas is about 45.7 px/unit, versus the Copper 48-pixel canvas over 1.32 units, about 36.4 px/unit (roughly 26% finer). It reads coherently beside the worker in the comparison, but exact density matching and narrow-evening legibility are tradeoffs for human review, not a claim of identical pixel scale. |
| Provenance | Manifest, prompt and source IDs exist; unchanged 128x128 PNG SHA-256 `7a54caab18839cf77400b107905a2501fc1952c03243556455f9697c4a26dc23`. No new generation or spending. |

These are sufficient evidence to ask for a human **individual sprite**
decision with the stated density, dusk and sampled-occlusion tradeoffs; they
do not grant approval or establish a production fit. The asset remains
`sceneEligible: false`. Any integration requires the approved sprite,
appropriate owned placement and collision, independent route/sightline
checks and separate golden-room visual approval. Existing pinned previews
were not touched.

### Workshop light and tree review, 2026-12-29

The actual opt-in pack moves the center rear workstation toward the common
workbench and adds a grounded workshop lantern and matching local light. IDs
and slots are unchanged. The light gives the rear workstations more illumination
in the 20:00 comparison, but the desk grid remains dominant and the front
workstations remain dark. A proposed tiered geometric planting replacement
read as stacked boxes in the actual renderer and was removed. The original
low blocky planting and sparse terrace remain; this is not the requested
finished visual pass or a golden-room approval request. Small workstation
rotations are not supported: placement, collision and animation use
quarter-turns. Changing that contract or forcing a footprint overlap was not
justified for this pass.

Actual `createWorld` captures in `files/campus-actual-45/` cover occupied
synthetic actors at 1280 and 390 widths, 08:00, 18:00 and 20:00, plus four
samples of one courtyard-to-desk walking route with picking. Compare
`occupied-overlay-0-20-1280.png` with the prior
`files/campus-actual-43/occupied-overlay-0-20-1280.png`. The matching
`occupied-overlay-1-*` adds the tree **and screen** via the isolated test
transform, not the room pack. This is a visual comparison, not a production
placement or a standalone tree approval.

The marked 3x tree review at
`files/campus-pixellab-tree-pilot/candidate-native-lint-review.png` shows
the flagged color singletons distributed through the canopy highlights,
branch edges and bark; they are not detached alpha islands. Some add texture
but individual high-contrast flecks may look noisy. The six thin-line corner
flags concern local pixel edges, not a demonstrated broken silhouette.
The lint is not clean, and this visual assessment does not certify every
mark. PixelLab policy requires a trace and lint attempt, not a mechanical
zero-warning threshold; automated deletion is not justified by the evidence.

At the test-only 2.8-unit height, the tree reads as a landmark in the actual
room, but its trunk contact is hidden by the bed and its canopy reads dark at
390px evening. The `[64,115]` anchor is three pixels above the lowest visible
row (118), so the current capture cannot confirm contact or final scale. In
the separately instrumented `files/campus-candidate-41/` study, a sampled
worker in front of the blocked rear bed remained visible and pickable; that
does not establish visibility for all routes, tilts or actor sizes, and the
study's footprint is not production placement. Resolve ground-contact and
density/lighting at a visible base, then review those limitations with the
candidate before requesting its individual approval. No sprite was edited or
promoted. The independent 63518 preview remains pinned to the preceding
commit and does not show this pass.

### Actual opt-in engineering draft

The selectable HappyMachines Campus pack now authors the wider
engineering-owned opening and ground, low grounded edge beds, a rear garden
bed, two visible courtyard lanterns and an adjacent workbench with its own
task light. The six engineering desk IDs and slots remain stable, with
staggered positions; neighbors, connectors and the legacy office are not
rearranged. Widening the opening deliberately removes the right bookcase,
right sconce and seam at x=5.2 in addition to the previously removed window
and beam. It is not identical lighting or wall detail. The beds use conservative
floor obstacles, not passable overheads. The low geometric planting is a
placeholder, not a new sprite or individual art approval.

Actual-pack synthetic `createWorld` evidence is in `files/campus-actual-43/`:
`occupied-overlay-0-{8,18,20}-{1280,390}.png` is the real eligible pack;
`occupied-overlay-1-*` adds the unapproved tree and screen only through the
isolated test transform. Their candidate pixels are not in the pack or
production loader. `walking-{0,0.35,0.7,1}-*-*.png` shows samples on the
courtyard-to-desk route, with successful picking at those sampled positions.
Six occupied actors are synthetic Copper clones. All six approaches and both
connectors have routes, and room validation and legacy checks pass; those
results are not proof for every actor, crowd, camera, or route. Supported
camera resize and manual interruption tests also run.

This is retained progress, not the approved golden room. In the actual pack
the low planting reads as blocky and the terrace remains sparse; despite
staggering, the desk grid remains dominant. Rotating a desk in the correction
attempt caused a validated footprint overlap with slot 5, so the rotation
was not retained. The evening courtyard and workbench have visible sources,
but the rear workstations remain dark. The test overlay gives a useful
landmark comparison, not permission to load the candidates. Individual
asset and golden-room approvals are still outstanding. No new generation,
spend, provider access or user state changes occurred; no new performance
claim is made, and the reported drawer freeze remains unconfirmed.

### Rear landmark bed and court focus

The test-only composition now places tree and screen in separately grounded
planting beds that together reach the rear ground boundary and close its
walkable width. This removes the previously sampled route behind the tree
rather than allowing workers into a known occluded pocket. The court route
is in front of the bed and still connects to all six desk approaches; solid
collision and the owned-ground validator remain in force. The tiny grass
candidate was removed from this study, not promoted or deleted. A court-detail
focus uses the existing camera API for a closer look without changing the
production camera or the full-court view.

Matched candidate-on/off `createWorld` evidence is in
`files/campus-candidate-41/`. In `tree-{0,1}-0.5-8-1280.png` and
`tree-{0,1}-1-20-390.png`, the sampled worker is visible with the tree and
pickable; `court-detail-{8,20}-{1280,390}.png` shows the closer focus.
These are samples, not proof of visibility over every possible route, tilt,
actor size or camera. Neighbor zones and six desk approaches remain tested;
the test scene still changes engineering desk positions and displaced wall
details, not the selectable pack. The full view still reads as desk rows and
a bare court, the rear side structure overlaps the tree silhouette, and
the evening work area remains dark. Therefore this is a useful sightline
experiment, not a cohesive actual-room design ready to transfer or a
golden-room approval request. No separate interactive preview was started for
this incomplete study. Existing preview listeners were observed without
accessing, restarting or modifying them; responsiveness was not tested.

Clarification to the earlier lint wording: the skill explicitly requires
clean lint for pxl assets and, for Pixel Lab output, a trace-and-lint attempt;
its overall QA checklist must pass before an approval request. It does not
state a mechanical zero-warning threshold for Pixel Lab output. The tree's
successful trace and 91 isolated-color / six corner warnings remain
undispositioned; treating them as intentional without a defensible assessment
would not establish quality clearance. No visual correction was justified,
so no derivative, generation, spending or approval is claimed. The candidate
remains ineligible, with provisional anchor and scale.

### Candidate footprint and sightline diagnostic

The test-only study now gives the tree a 1 by 0.8 grounded base and the
screen a 1.25 by 0.32 base, each on the owned transition. These are conservative
diagnostic assumptions for the trunk/base and screen, not an approved physical
model of the canopy. Both are normal solid geometry in the study, not
passable-overhead exceptions. Direct crossings require detours and all six
engineering desk approaches remain reachable from the sampled court start.
The candidate-on and candidate-off captures use identical bases, lighting,
camera and routes; only the injected review meshes differ.

Evidence: `files/campus-candidate-40/`, including `review-{0,1}-8-1280.png`,
`review-{0,1}-20-390.png`, `tree-{0,1}-0.5-8-1280.png` and
`tree-{0,1}-1-20-1280.png`. The test samples central, tree-base and
screen-base detours in day/evening at desktop and narrow width. The worker
was pickable at the sampled positions in both versions, but picking does
**not** prove visibility: the tree canopy substantially obscures the worker
at the tree-route midpoint and hides it at the far endpoint in the pictured
view, while the matched candidate-off worker is visible. This is a genuine
placement/sightline blocker. The screen no longer overlaps the rear post as
before, but the grass remains mostly hidden by the left light and is too
small to read. The softened sources remove the earlier isolated tree hotspot,
but the evening working area is still dark and the desk rows still dominate.
This is diagnostic progress, not an asset or golden-room approval request.

The original tree variant remains unchanged. Its trace succeeded at 100%
fidelity, and 91 isolated-color and six corner warnings remain unresolved. They occur in
connected canopy and bark; automatically erasing them would alter intentional
texture without a demonstrated correction. No derivative is claimed clean.
The provisional anchor, scale and occlusion need resolution as well. The
earlier variant comparison is `files/campus-tree-qa-22/variant-comparison.png`.
No further generation, spending, promotion or production placement occurred.

The existing `/design` showcase intentionally displays review-only candidate
files and the ordinary Vite build copies `public/` to `dist/`; the documented
contract is scene eligibility, not confidentiality or exclusion from shipped
bytes. No separate confidentiality or release restriction was identified in
the inspected repository documentation. No packaging change was made; such a
restriction, if required, needs an explicit showcase/release design rather
than silently removing those files.

### Owned exterior light and isolated candidate-in-world experiment

Local point lights can now explicitly name a `groundOwnerId` referring to a
validated rear transition. Their source position must lie within that owned
ground, including the boundary; unowned light validation remains unchanged.
Their reach is not clipped to the ground. Owned lights only render in live
scenes and use the existing daylight update and world disposal lifecycle. The
selectable campus content itself is unchanged.

The test-only review build injects a helper into `createWorld` at build time;
no production module imports it and the world API and asset registry remain
unchanged. It adds the existing tree, screen and grass as review-only meshes
after scene construction. Candidate assets are not room placements and have
**no navigation footprints or picking targets**: the sampled synthetic worker
route and picks check existing geometry only, not physically valid placement
of these candidates. Screenshots are explicitly labeled. The tests exercise
production-loader and serialized-room asset-reference rejection separately.
This temporary build is not a production bundle, export, or selectable room.
Important existing distribution limitation: the ordinary Vite production
build copies the repository's `public/` tree, including candidate PNGs, into
`dist/`. The experiment adds no candidate files to that build and its
injection code is absent from production JavaScript, but this is not proof
that review PNG bytes are absent from a production distribution. Production
scene eligibility remains enforced by the asset registry and room validation.
Removing candidate files from the build would affect existing showcase flows
and requires a separately designed packaging boundary.

Evidence in `files/campus-owned-light-39/` includes candidates on/off at
1280/390 and 08:00/20:00, walking samples, and matched light on/off 20:00
captures; a sampled ground pixel brightens with the exterior lights enabled.
The experimental tree adds a recognizable silhouette and far-side lighting,
but the grass is nearly hidden behind the rear planter and the screen overlaps
its adjacent post. The six desks remain essentially two rows. The candidates
are visual overlays without physical footprints, and the still images and
three sampled route picks do not establish continuous actor visibility or
collision safety. Tree/grass lint and all individual-asset gates remain open;
this is not a coherent golden-room approval candidate. No candidate was
promoted, and no new generation or spending occurred in this pass.

### Low planting pilot and revised study

The previous wider study remains the baseline in `files/campus-court-study-37/`;
the revised eligible-geometry-only study is `files/campus-court-study-38/`.
The six desks are staggered, the rear planter is wider, and the two existing
visible entrance sources have greater reach. Sampled routes and picking were
checked at desktop/narrow and 08:00, 18:00 and 20:00. The view still reads as
desk rows with a mostly empty slab; the far court remains dark. The shared
validator currently requires local light positions inside the original room,
so exterior light placement was rejected rather than bypassing that boundary.
This synthetic layout is not transferred to the selectable room.

One text-only PixelLab request cost 10 subscription generations and returned
four 128x128 planting variants. Frame 0 is staged as
`campus-courtyard-grass-pilot-01`, **not scene-eligible**. Its exact prompts,
palette, IDs, SHA-256, provisional anchor and unresolved QA appear in
`public/assets/hd2d/happymachines-assets/prompts.md` and the manifest.
The raw four frames are in `files/courtyard-plant-pilot-38/`; comparisons
using shared sprite materials and lighting are in `files/campus-asset-fit-38/`.
That comparison is not `createWorld`, and the candidate is not in the real
room or the synthetic room. It is visibly very small at the tested scale and
dark at night; 150 lint color warnings and two detached alpha components
remain. It is not ready for an asset approval request. The existing room
loader rejects review-only sprites; no guard was weakened to force a preview.
The remaining work is a legitimate isolated actual-renderer review interface
with explicit candidate boundaries and a validated exterior-light model, then
an integrated landscape composition with tested sightlines and routes.

The actual campus can be loaded into a non-selectable `createWorld` study with
a deeper owned rear ground, a full-width engineering opening, separated side
structures, two light sources and six staggered workstations. This changes
neither the selectable campus pack nor neighboring zones. The side structures
are grounded obstacles, not clearance exemptions; the window, sconce, seam and
right bookcase displaced by the wider opening are removed in the study.

Renderer captures at `files/campus-court-study-37/` show occupied and sampled
walking views at 1280 and 390 pixels, at 08:00, 18:00 and 20:00. Sampled
walking worker picking succeeds at three route fractions; the six engineering
approaches have routes from the transition. These are synthetic Copper clones,
not the user's saved identities or activity. The wide view exposes more of the
exterior and the narrow view fits the transition and desk group, but the result
still reads as rows of desks next to an empty slab, not the intended garden
pavilion. The small green strips and rear seat do not substitute for a garden
landmark, and the lamps do not make the far end of the courtyard legible at
night. The narrower camera necessarily makes workers smaller. It is not a
golden-room approval candidate and has not been transferred to the real pack.

No asset generation or spending occurred in this study. The earlier tree and
architecture candidates remain individually unapproved and ineligible for
rooms; the earlier tree's lint warnings and occlusion concerns remain open.
There is no new performance evidence, and the reported drawer freeze remains
unconfirmed. The next design step is a credible exterior landscape and
architecture at actor scale, with an explicit eligible-art/placement solution,
followed by occupied renderer review before any real-room rollout.

### Independent world experiment

The replacement-world experiment in `tests/fixtures/campus-world-experiment/`
is a standalone Three.js scene, not a room pack or a harness integration. It
has three open-front buildings, a central path, a pergola, synthetic actors,
day/golden/evening light and the existing **unapproved** PixelLab tree. The
tree is copied only into a separately built test snapshot; this changes neither
its eligibility nor production loading. No new assets were generated and
this pass spent zero credits.

Compared with the concept's layered terrain, richly textured surfaces, lush
planting and varied intimate interiors, the experiment still reads as a sparse
geometric model. Its roof beams and individual buildings are clearer than the
old partitioned office, but vegetation is faceted, the path is flat, workers
are repeated stand-ins, and narrow overview makes the world small. There is no
ambient occlusion, collision, routing, worker picking, identity mapping or
provider behavior. The independent camera and real lights demonstrate an
alternative composition, not performance or integration readiness. The tree
can obscure workers from some angles. Its individual approval and the later
golden-room approval remain separate and outstanding.

Desktop and narrow captures for the three light modes are under session
`files/campus-world-experiment-05/`. The isolated preview uses the same scene
snapshot; it is not the application. Browser interactions and its loopback
requests were checked without real state or providers. The opt-in automated
renderer test captured all six views and checked its buttons, but did not pass:
Playwright's `browser.close()` hung. A minimal browser-only reproduction also
hung with both system Chrome and an existing cached headless Chromium; this is
not evidence of an experiment-specific shutdown defect. Do not treat the
renderer test as passing until the browser lifecycle issue is resolved.

#### Material and focus iteration

The next standalone snapshot adds pxl-authored stone courses, timber, roof,
ground and shrub studies; differentiated roof crowns and interior furnishings;
and workshop/garden/studio focus controls. These remain review-only in a
test-built snapshot, not an asset-manifest or production-loader change. Source:
`art-src/campus-world-materials.px.js`; pxl commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; palette sampled from existing
Studio art; build via the test's `pxl build --no-preview` invocation. No
PixelLab request was made and this iteration cost zero credits. `pxl lint`
reported zero findings on all five studies; this is not visual approval.

SHA-256: ground `0fc5e0c5c94ea5ce61fd051c2dd2418d8fb5b46c4b769f39d505ef14ae58e11f`,
plant `c7de11a11e473f126c36b2c47761015f6be4bae681da0534999c41bb9de2ffd6`,
roof `2f9b0b6c8c87b1c41278bf8b3b85e88251ce3647172e85c7343e08076218a1c7`,
stone `9100bd7bb9c83110b96b4a2180038c34f06460e439e3d9f49a937017cf4787d0`,
timber `315a874be9b2b06acd3fe49f86a615431b0100fb5efa77682606304191f78f41`.
The original review tree is unchanged, SHA-256
`7a54caab18839cf77400b107905a2501fc1952c03243556455f9697c4a26dc23`.

The single correction round is in `files/campus-world-experiment-08/` with
1280/390 day, golden, evening and focus views. The close narrow views are
larger than the overview, but the tree still obscures a workshop actor and the
control panel obscures some top-of-frame content. Materials repeat visibly,
vegetation remains sparse and billboard-like, and the pavilions share a
similar rectangular silhouette. Compared with the concept's rich organic
terrain and distinct inhabitable architecture this is still a study, not a
compelling finished direction. Picking, navigation, identity mapping and
harness integration remain absent. No approval is implied.

The new test produced the views and verified control state, then failed on
`browser.close()`. An independent blank-page Playwright probe reproduced
timeouts with no scene, and a later isolated browser launch also timed out.
Both system Chrome and cached Chromium showed the original close failure.
No unrelated processes were stopped. Production typecheck, world validation,
and build passed, but the screenshot test does not pass.

#### Terraced sandbox composition

The standalone experiment now has a raised garden shelf and retaining edge,
steps, stone-textured curved circulation, a larger central landmark, denser
layered review vegetation, and additional masonry and glazed side framing.
Controls occupy a separate rail; narrow screens start at a workshop-focused
camera and can switch to the full-campus view. The workshop view approaches
from the opposite side to reveal its occupants. The synthetic adapter and
alpha-aware picking remain independent of the production harness; the walking
figure oscillates and does not navigate the new terrain.

The first batch and its one sightline correction are recorded in session
`files/campus-world-experiment-17/` and `files/campus-world-experiment-20/`.
Actual desktop day/evening and narrow overview/focus captures show a stronger
tree and readable people in the selected workshop view, but the overall scene
still resembles a cutaway diorama: the broad terrain slab, similar open
buildings, spotlighted planting and repeated paving fall short of the concept's
layered landscape and substantial architecture. The tree still obscures some
workers in the overview and arbitrary orbit angles are not validated. The
narrow full-campus view is necessarily small; focus views intentionally crop
the surroundings. No artistic, asset or golden-room approval is implied.

The final isolated check passed 25 focused tests, including a sampled real
pointer selection, synthetic mapping and alpha/obstacle occlusion, and
production campus/legacy regression tests. It captures three lighting modes
and focus views at 1280 and 390 pixels, blocks non-fixture network traffic, and
completed browser cleanup. The native worker selector receives keyboard focus
and its change handler is tested, but macOS headless Chrome did not change a
native select with automated arrow keys even in a blank-page reproduction, so
that interaction is not claimed as browser-verified keyboard selection.
Typecheck, world validation and build passed. Previous intermittent browser
lifecycle failures are not diagnosed as fixed. No PixelLab request or new
spend occurred; the original unapproved tree and vegetation remain
test-snapshot-only. No production loader, manifest, provider, or room was
changed. Real harness integration and individual asset approvals remain open.

#### Modular architecture pilot (review only)

PixelLab's building-kit `materials` layout generates a matched set of
projected 2D building pieces, not a 3D kit or seamless material maps. A
text-only pilot generated kit `7e943ad7-cc38-4f30-a577-c9f8a9c17d17`, job
`236ce76f-cbc9-4b5a-b028-9c00d18c30c8`, seed `13742`: square-topdown,
48-pixel tile, two wall tiles, segmentation outline, gable roof, 24 colors.
The three prompts requested original pixel art: hand-cut warm pale sandstone
blocks with restrained irregular joints and subtle moss; warm weathered oak
planks with subtle broad boards; and dark desaturated forest slate shingles
with restrained variation, all in neutral even light. No images, code or
private data were submitted.

The original 80-piece archive is retained, unchanged and **not loaded**, at
`tests/fixtures/campus-world-experiment/review-assets/pixellab-building-kit-7e943ad7-review-only.zip`;
SHA-256 `f1b968523779a85cdd798684efacf379860c7705714fc0249c6c939cdc149440`.
The 76×129 images contain projected, composed pieces with transparency.
Inspection of floor, both wall orientations, pillar and flat roof showed
perspective and baked outlines unsuitable as direct tileable UV maps on
orbitable Three.js surfaces. They were not altered, promoted or integrated.
This pilot cost 10 subscription generations and $0 credits; the reported
balance changed from 1,742.20 to 1,732.20 generations. The prior vegetation
pilot cost another 10 generations. PixelLab's
[terms](https://www.pixellab.ai/termsofservice) state that users retain
ownership of generated content and may use, modify and distribute outputs,
except for model training without permission, while remaining responsible for
third-party rights. This is not a legal clearance or an asset approval.

As a concrete geometry experiment, the isolated scene now constructs
thick, lit gable roofs with eaves and gable walls, stone retaining runs and
low rocks; a revised original `pxl` roof material reduces the previous
high-contrast repetition. The prototype uses no generated kit pieces. Its
first and single corrected actual-renderer batches are in session
`files/campus-world-experiment-25/` and `files/campus-world-experiment-26/`
respectively, covering day, evening and focused views at 1280 and 390 pixels.
The correction removed overlapping, noisy roof fragments. The result remains
an open cutaway on a broad slab, with an empty central lawn, thin building
depth and a very small narrow overview. Some actors are obscured in the
overview; focused views are intentionally cropped. This is **not** the
requested substantial architectural/landscape transformation or a
golden-room candidate. The original plates were not directly re-viewed in
this pass because they are in the supplied archive and the instruction
prohibits extraction; the assessment uses the user's stated comparison, not
a claimed new side-by-side inspection.

The final isolated renderer check passed 26 focused tests and closed its
browser; it exercised one pointer pick, selector focus/change, synthetic
walking and lighting/focus controls while blocking external requests.
Typecheck, world validation and build passed. It does not establish
collision-aware navigation, all-view occlusion, native-select arrow-key
behavior, real-harness integration or a fix for prior intermittent browser
cleanup failures. No production manifest, provider, real user state or
legacy office was changed.

#### Coastal 3D study

The original hero and garden plates were viewed locally in full, without
reusing their pixels. Their architectural weight, layered cliff plantings,
irregular stone circulation, extensive glazing and mature central tree remain
the benchmark. This sandbox pass adds an original lower coastal shelf, sea,
faceted rocks, a paved court with outdoor furniture, and a parametric framed
glass entry to the workshop, using only existing review vegetation and
procedural Three.js geometry. No generation or spending occurred. The first
render batch is `files/campus-world-experiment-28/`; one correction removed
an obstructive full-width facade and visible sea-disc boundary. The
confirmation batch is `files/campus-world-experiment-29/`.

Compared directly with the plates, this is **still not the requested
composed golden slice**: the coast is a smooth solid-color plane bordered by
geometric rocks; the ground remains a layered slab, with an empty lawn; the
buildings are open-backed cutaways without convincing roof depth, rich
glazing or believable levels. The mature-tree silhouette is comparatively
small and some workers are hidden in the overview. Focused workshop view
shows its actors but crops context; the narrow overview remains tiny. This
work is a review-only intermediate, not a basis for approval or rollout.

The isolated renderer test and 25 related checks passed, as did typecheck,
world validation and build. The check covers a sampled pointer selection,
synthetic selector and movement, light/focus controls, and blocked external
requests; it does not demonstrate collision-aware paths, comprehensive
visibility or application harness integration. An initial run exposed a
scoping error in the new facade helper; it was corrected before the captured
review. Prior intermittent browser lifecycle issues remain unresolved.

#### Single-pavilion synthetic slice

`tests/fixtures/engineering-slice/` is a separate standalone experiment, not
a replacement for the previous campus or the production office. It assembles
one raised stone workshop, a partial gable roof, exposed rafters, framed
glazing, desks, shelving, a garden court, steps and raised planting from
parameterized Three.js helpers. The scene uses the existing synthetic actor
adapter and review-only landmark/landscape images; the pxl stone and roof
materials are built only into its isolated snapshot. No new assets were
generated and there was no new spend. The approved actor image is reused;
the landmark and vegetation remain unapproved and production-ineligible.

The local original hero and garden concept plates were viewed privately as
direction, never used as textures or sent to a service. First and corrected
actual-renderer batches are session `files/engineering-slice-01/` and
`files/engineering-slice-02/`, including day/evening at 1280 and 390 and
interior views. The correction moves an interior bench out of actor
sightlines, adds low planting and makes the narrow initial view larger.
Compared with the plates, the scene has a more focused, furnished building
and garden, but remains a simple open cutaway: its roof covers only the rear,
materials and ground are geometrically regular, planting repeats, one worker
is obscured behind framing or foliage, and the narrow view crops the edge of
the bed. It does not yet have the plates' architectural mass, organic
terrain, density or natural atmosphere. This is not a golden-room approval
request or production-ready art.

The isolated browser test checks day/evening, view controls, selector focus
and change, a sampled pointer pick, synthetic motion and zero external
requests; separate adapter tests cover selection, alpha-aware occlusion and
disposal. The walker is a fixed oscillating route; steps are visual geometry,
not collision-aware pathfinding. The native select's arrow-key behavior and
all-view visibility are not verified. No live harness, provider, persistence,
production manifest or prior preview is connected.

#### Enveloping courtyard experiment

`tests/fixtures/garden-courtyard/` is a separate, synthetic scene built from
the preceding slice's interaction seam, without changing that prototype. It
replaces the floating perimeter with continuous ground and a broad court,
uses individually shaped stone flags and a lower, closer camera, adds an
architectural return and a pergola, and furnishes a human-scale outdoor
workspace. The existing pixel-art tree and plants remain review-only. The
user's original hero and garden plates were viewed locally in full; their
pixels were neither extracted nor sent to a service. Geometry is original
Three.js; stone and roof maps are the existing reproducible pxl studies. No
generation or expenditure occurred.

The first actual-renderer batch is session `files/garden-courtyard-01/`.
One consolidated correction reframed the scene, moved synthetic actors clear
of furniture and added a paving substrate. A subsequent technical fix lowered
the substrate to eliminate depth fighting introduced by that correction.
Final captured views are `files/garden-courtyard-04/` (day and evening,
1280 and 390 pixels, plus interior). The garden fills more of the view and
the floating outline is gone, but the result is still visibly a cutaway:
the roof is partial, the planted areas are discrete and repetitive, the
ground beyond the court is flat, flagstones are regular and the concept's
immersive layered architecture and natural detail are not achieved. The
narrow view crops the surroundings; actor visibility outside the sampled
viewpoints is not guaranteed. This is not a golden-room or asset approval.

The isolated browser test covers desktop and mobile light/view controls, a
sampled pointer selection, selector focus/change, orbit and synthetic motion,
while blocking external traffic. Adapter tests cover alpha-aware picking and
disposal. The walking path is authored oscillation, not navigation or
collision detection; the steps are visual only. No live harness, provider,
user state, production loader or prior preview is connected. Typecheck,
world validation and build passed. Previous intermittent browser shutdown
issues remain unverified as fixed.

#### Stone material pilot — not a new visual slice

On 2026-12-30 a single text-only PixelLab `create_texture` experiment tested
whether a seamless wall map would improve the existing courtyard renderer.
The 48×48, maximum-16-color prompt was: "Original pixel-art neutral material:
weathered warm sandstone rubble masonry, irregular hand-cut blocks and subtle
pale mortar, varied small stones, restrained earth and moss accents, flat
orthographic surface, no cast shadows, no objects, designed as a seamless
architectural wall texture." No image or project data was supplied. Job
`1b1c235d-5e9a-44a8-8e6c-e97e7fc93644`, gallery asset
`0e722b3a-5376-4b1d-98df-2181c681d2c0`; raw PNG SHA-256
`178072d5c2ce5cbcb83b7d248ef3b9ed820bba4ed401e0cf4c6140e68818f8b2`.
The job cost 10 subscription generations and $0 credits; the reported
balance went from 1,732.20 to 1,722.20 generations. The raw candidate is
staged locally and in the isolated session preview, not in the production
manifest. It is not approved; licensing and production eligibility have not
been established by this experiment.

The candidate was substituted for the existing pxl stone map in the same
isolated rendered scene, with no geometry changes. Session
`files/material-pilot-01/` contains the pxl baseline and `pixellab-` candidate
at 1280 and 390 pixels, day and evening. The direct substitution is unsuitable:
the shared material is applied to walls, paving and steps with different
dimensions and default UVs, so the blocks stretch on walls and become noisy
on small surfaces. The generated tile has stronger internal outlines and a
warmer palette than the existing material. It does not resolve the missing
landscape depth, architectural enclosure or mobile composition. This comparison
does not establish that the texture would fail with properly scaled UVs, nor
does it establish a complete material pipeline. The existing pxl baseline is
the safer choice for the unchanged prototype, not an endorsement of its art
quality.

The focused adapter, route and baseline browser tests passed (four tests);
the candidate browser capture and a separate loopback preview check also
completed, blocking external requests. The browser closed in these runs; the
earlier intermittent shutdown issue is not diagnosed. The requested cohesive
new technical-art build was **not delivered**. The material trial exposes a
specific surface-mapping problem but is not a substitute for the needed
world-scale material/geometry design or for a sufficiently art-directed
landscape and pavilion. No approval or harness integration is implied.

#### Dimension-aware material experiment — partial, not the requested redesign

`tests/fixtures/material-courtyard/` is a separate synthetic copy of the
previous courtyard, with a limited box-geometry UV helper. Each unrotated
box face projects its local coordinates plus position at two world units per
texture repeat. Shared textures are configured once for nearest sampling,
repeat wrapping and no mipmaps; geometry creation does not mutate them.
Tests check two differently sized adjacent front faces, their shared UV
boundary, invalid dimensions and texture state. This is **not a general
world-space material pipeline**: rotated meshes do not retain world-aligned
projection, extruded terraces and irregular flags use their existing UVs, the
source tiles have not been proven seamless, and distinct tread, paving,
glazing and terrain are mostly flat materials rather than a developed asset
family. No new pixels or PixelLab calls were made; the existing review-only
pxl studies and vegetation remain isolated from production.

One four-view render batch and one correction are recorded in session
`files/material-courtyard-01/` and `files/material-courtyard-02/`. The
correction removed conspicuous repeating ground marks, widened the framing
and reduced front posts. A clerestory, canopy and additional shelves were
added, but the result is still recognizably the old pavilion and courtyard,
not the requested genuinely new, richly layered scene. Interior actors can
still be partly obscured by framing, mobile remains a small cutaway amid
empty ground, and planting and paths lack the reference's natural richness.
The source plates were viewed locally only. This is an art-quality failure,
not a provider or renderer limitation proven by the experiment, and is not
ready for visual approval.

The six focused geometry, adapter, route and browser tests passed, including
browser light/view controls, keyboard focus/select change, orbit and fixed
synthetic motion with external requests blocked. No pointer selection was
verified in this new browser view; the adapter's independent alpha/occlusion
tests still pass. Typecheck and build, including world validation, passed.
A separately served synthetic snapshot was checked on loopback; the old
previews and live state were not touched. Browser shutdown completed in
these runs, but the earlier intermittent failure remains undiagnosed.

#### Garden room — fresh synthetic composition

`tests/fixtures/garden-room/` starts a separate Three.js scene rather than
extending the pavilion fixture. A glazed workshop occupies one edge of a
paved garden, with a large review-only tree, raised planting, an outdoor
worktable, steps, lights and three synthetic workers. The box UV helper from
the preceding experiment is reused with existing pxl stone, timber and roof
studies. Other surfaces use colored geometry; no new pixel assets or paid
generation were made. The concept garden plate was viewed locally in full;
its pixels were not extracted or transmitted.

The actual-renderer batch is session `files/garden-room-01/`; a single
correction adjusted framing, extended paving, added a rear wing and reduced
floating plant placements. Confirmation views are `files/garden-room-02/`,
with day/evening at 1280 and 390 pixels and worktable views. Compared with
the concept, the scene is a different spatial arrangement with a visible
garden landmark and clear outdoor actors, but still reads as regular paving
and discrete raised planters around a simple glazed box. The roof remains
partly clipped at desktop; the narrow view leaves extensive empty background
and crops the garden edges. It lacks the concept's enclosing, richly varied
landscape, substantial architectural detail and lived-in interior. It is an
experiment, not a visual milestone or approval request.

Six focused tests passed, including actual pointer selection of worker 1 at
desktop and narrow sizes, selection via the native control, orbit, lighting,
fixed synthetic motion, the adapter's alpha-aware occlusion/disposal and
box-UV dimension/boundary checks. The browser test blocks external requests;
an independently served loopback snapshot was also checked for selection,
lighting and external requests. Typecheck, world validation and build passed.
The material checks cover adjacent unrotated box UVs, not visual texture
seamlessness, rotated meshes or terrain geometry; those remain unresolved.
The walker follows an authored oscillation, not navigation or collision.
No live harness, providers, user state or production asset approvals are
connected. Browser shutdown succeeded in these runs, but the earlier
intermittent shutdown failure remains undiagnosed.

#### Bounded terrain representation comparison — no scene rollout

The `tests/fixtures/terrain-material-lab/` synthetic fixture compares an
even grid of extruded paving against original, deterministic jittered
quadrilateral flags. Both use the same camera, lighting, palette, 0.6-world-
unit cells, actor and existing review-only vegetation; switching methods
does not touch the previous scenes. Adjacent jittered cells share their
underlying corners, then each cell is inset by 0.025 world units to create a
joint. The geometry test checks determinism, shared pre-inset corners, inset,
thickness and invalid inputs. This tests geometry topology, not seamless
texture maps, lighting quality or large-scene performance.

The target for this comparison is the approximately 60–80 screen-pixel-tall
worker in the prior mobile and desktop scene, with paving joints and stone
variation readable without dominating the worker. The lab deliberately
offers both a larger desktop view and a roughly 60-pixel mobile actor to
expose detail loss. Existing pxl maps provide reproducible palette and
material studies but have obvious repeated courses; the prior PixelLab
seamless-texture trial showed stretched walls and noisy small surfaces when
used with the old shared material/UV mapping. That is not evidence that
PixelLab or texture mapping cannot work with a purpose-built atlas and UVs.
This lab tests a different approach: physically extruded, irregular stones
with real light and shadow, without inventing image pixels.

Actual renders are in session `files/terrain-material-lab-02/`, named
`grid-<day|evening>-<1280|390>.png` and
`jitter-<day|evening>-<1280|390>.png`. A single correction fixed the
comparison controls' mobile overflow. The jittered method gives stones
individual silhouettes and thinner joints, but the row/column topology
remains conspicuous, the surfaces are flat, and the planting is still a row
of repeated camera-facing sprites on a hard rectangular bed. At mobile size
the irregularity is modest. This is **not a demonstrated material or
landscape-quality leap**, nor a coherent asset family, so it was not rolled
into another full scene. The lab is a comparison fixture, not a production
pipeline or approval candidate.

Realistic next approaches include an art-directed, multi-scale flagstone
atlas or mesh set with shared-edge constraints and surface wear; a small
authored family of interlocking bank, wall and ground-transition modules;
and varied foliage clusters with depth-aware cards and authored placement.
Each needs independent pixel-density, seam, camera-angle and runtime-budget
validation before production or scene integration. A human technical artist
or a tool capable of controlled multi-view asset authoring may be needed to
reach the illustrated finish; this experiment does not establish a hard
renderer or provider limitation.

The lab's two focused tests and project typecheck passed. A separate loopback
preview was checked for mobile controls and external request attempts.
Existing vegetation and character art are reused only inside the synthetic
fixture; no new generation, expenditure, production promotion, live state,
provider connection or approval occurred. Browser closure succeeded here;
the previous intermittent shutdown issue remains undiagnosed.

#### Asset-family comparison — not suitable for scene integration

The review-only `terrain-material-lab` now includes a first original family:
merged and split stone polygons with authored surface marks, a simple bank
cross-section and retaining strip, and three pxl foliage cards arranged at
different angles. `art-src/courtyard-family.px.js` is the reproducible source;
the six generated PNGs are isolated in the fixture's `review-assets`, not the
production manifest. Paving uses 64-pixel maps over 1.5 world units, nearest
sampling, and world-projected top UVs. The cards use 64 pixels over 0.8 by
1.0 world units, so they **do not yet satisfy a common density contract**.
The wall uses ordinary box UVs and the bank is a simple repeated extrusion,
not a validated interlocking landscape system.

At seed 11, 68 stones cover 25.2 square world units before inset and
23.1745 after inset (about 91.96% of the field). Across four seeds the test
samples 26,441 points per seed and finds exactly one pre-inset polygon at
each sampled point; it also checks equal bank end profiles. These are
sampled coverage and end-profile checks, not a proof of inset joint width,
bank-to-wall watertightness, texture seams or every possible seed.
In matched 1280-wide views, Three.js reports 105 draw calls and 1,204
triangles for the family versus 82 and 884 for jittered paving. At width
390 the family reports 104 and 1,202. These are renderer counters for this
small test, including its enabled shadows, not frame-time or production
performance measurements.

Compare `family-<day|evening>-<1280|390>.png` with `jitter-*` in session
`files/asset-family-lab-02/`; the camera, light, ground and actor are shared.
The family adds varied stone sizes and visible surface marks, but still reads
as rows of rectangular flags with repeating stripes. Its foliage is darker,
coarser and less convincing than the existing vegetation, the bank remains
a straight rectangular strip, and the wall texture is miniature and visibly
repetitive. Narrow rendering loses much of the detail. Relative to the
locally viewed garden reference, the experiment does not demonstrate the
requested rich, natural landscape or an improvement sufficient to justify
another courtyard rollout. The renderer is not established to be the
limiting technology: the concrete limit here is the quality and scale
consistency of the authored materials, silhouettes and transition geometry.
A realistic next step is a deliberately art-directed set of non-grid stones
with manually designed shared boundaries and edge wear, truly adjoining
bank/wall/ground modules, and independently authored multi-view plant
clusters, evaluated by a technical artist at actual display scale before
scene integration. These are alternatives, not validated results.

Provenance: original code-authored pxl assets on 2026-12-29, no prompt or external input;
pxl pinned commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`, 64×64,
palette based on existing project material studies. Local source plates were
viewed only; their pixels were neither extracted nor uploaded. SHA-256:
`family-stone-a` bd2b58bbd40d43654027abad994d4949402c7621e311e959b387de5bb498a7fa;
`family-stone-b` 83800861cc8c2d5f0c3dadfdd55d6f13907a5c1e48113181c24cdfffb614b75b;
`family-wall` b92ff5ad621b9eb4c7975dbee540c3389023146224502ba62eae02f755122241;
`family-fern` 3868d81d4dd155b6bd24182eb906e363c6e67ea0fa05d2bd1c38563633142222;
`family-flower` f583e092b83d9de248ceb573e0a42db5e313511fd0cd7ee5ea544f5a2fdc5481;
`family-shrub` dfd580bef4d403a964061f392bfeb9e66f6a599a28a1a159c62b5d35b44d89a2.
This batch spent zero generations and zero credits. All are experimental,
unapproved and ineligible for production; no live data or providers were
used. The comparison is not a golden-room approval request.

#### Alternative asset workflows — one CC0 material benchmark

The art-production investigation did not establish a workflow ready for
courtyard rollout. A separately built, review-only synthetic benchmark
compares the prior jittered mesh with an unmodified photographic PBR
material, [ambientCG PavingStones036](https://ambientcg.com/a/PavingStones036),
under the same camera, worker, lighting and vegetation. The PBR variant is
a single 6×4.2-world-unit horizontal plane with 2×1.4 repeats (3 world
units per map repetition, an experimental choice: the source metadata
does not specify physical dimensions). It uses the 1024×1024 color,
OpenGL normal and roughness JPG maps with standard filtered sampling. It
has no displacement or actual stone edges and is **not pixel art**.
The benchmark exists to evaluate a different source/material workflow, not
to introduce third-party photographic pixels into production, where the
project's pxl/PixelLab source policy still applies.

Compared with the local original garden and campus plates, the benchmark
has richer surface variation and responds to evening light, but its small
uniform rectangular blocks, green seams, smooth photographic texture and
repeated pattern do not match the concept's broad irregular warm stones or
the pixel-art actor. Mobile reduces it to a fine repetitive pattern. It does
not address the concept's multi-level geometry, architecture, landscape or
organic transitions. This is a material test, not a demonstration that all
CC0 textures or PBR methods fail. No standalone courtyard integration is
justified by this result.

Matched 1280×800 and 390×800 day/evening captures are in session
`files/cc0-paving-lab-02/{jitter,pbr}-{day,evening}-{1280,390}.png`.
The original mesh's desktop `renderer.info.render` reports 82 calls/884
triangles versus 13/46 for the plane, including common objects and shadow
passes. They do not measure texture-memory cost, GPU time or whole-scene
performance, and a flat material is not geometrically equivalent to
extruded stones. Orbit and lighting are available in the synthetic preview;
the actor is a fixed sprite, not a selectable worker or harness.

Workflow findings:

- The pinned [pxl](https://github.com/uilianks/pxl) provides reproducible
  authored sprites, palettes, lint and compositing. It does not itself
  solve art direction, non-repeating surfaces or matching 3D views; a
  skilled artist still has to design the assets and scale contract.
- PixelLab's documented texture tool gives one seamless 2D material, costing
  10 generations up to 48px or 15 at 64px. Its 18-piece path set offers
  connected 2D configurations: crisp is 10 generations, and pro costs
  10–25 depending on size/view. Fixed-angle/isometric outputs bake projection
  and cannot become orbitable geometry merely by UV mapping; top-down maps
  can texture 3D ground but need independent geometry for steps, edge
  silhouette, shadows and navigation. The previous building-kit pilot
  demonstrated that its illustrated pieces were not reusable 3D modules.
  No new PixelLab request was made; $0 and zero generations were spent.
  [Provider terms](https://www.pixellab.ai/termsofservice) describe commercial
  output use and prohibit training other models without permission; rights
  still require checking inputs and applicable law.
- [ambientCG](https://docs.ambientcg.com/license/) publishes CC0 1.0 PBR
  materials, while [Poly Haven](https://docs.polyhaven.com/en/faq) publishes
  CC0 models and materials; [Kenney Nature Kit](https://kenney.nl/assets/nature-kit)
  is a CC0 low-poly 3D option. These are credible sources for benchmark
  geometry, materials and workflows, not evidence that any particular kit
  matches the project's style. Verify each asset's license and attribution,
  record origin/hash and retain project review/eligibility gates. External
  raster art is not automatically eligible under the current source policy.

Recommended next step is a deliberately authored reference-matched 3D
sample from a technical artist: a real irregular stone patch and adjoining
bank with a controlled pixel-scale material and compatible plant clusters,
exported as meshes with UVs and tested from multiple camera angles and
lighting conditions. Alternatively, constrain the camera and commission a
coherent projected tile/prop set, explicitly accepting loss of free orbit
and view-consistent occlusion. Neither route is proven by this benchmark.
The concrete blocker is that neither the existing authored/generative tests
nor this photographic sample has shown a cohesive, style-matched,
orbit-compatible family at the target scale; this is not proof of a
fundamental renderer or vendor limitation.

Provenance: ambientCG Paving Stones 036, 1K JPG archive downloaded 2026-12-29,
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); no attribution
required, credited here. Original archive SHA-256
`91223aa46aa4275bb30df310fba788d8bfb740f2b1e9796ac0eb9a14f367e9ce`;
color `065dad4ad95ee74992a6d3cbeb0efb107d3b18a0a3425487bf41452dce12c533`;
normal GL `7e86034b299d5628bb072c74ed30364dbab5da21f55e17c675ccbef15b209543`;
roughness `d97ddc1b344edf9e799d5a63b497c5bafabf3afe189bca565bbd155c79f269a1`.
Files remain in session artifacts, not the asset manifest or production
tree. `tests/cc0-paving-lab.test.ts` builds the isolated snapshot when given
`HM_CC0_LAB_SOURCE` and an empty `HM_CC0_LAB_OUTPUT`. Browser request
interception permits only synthetic local content; local reference images
were viewed privately and never uploaded. No asset approval, provider
connection, live state, production integration or golden-room completion is
implied.

#### Licensed 3D nature sample — orbit works, art direction does not match

[Kenney Nature Kit](https://kenney.nl/assets/nature-kit) is a free,
account-free coherent 3D set. The official page identifies it as CC0, and
the downloaded archive's `License.txt` identifies Nature Kit 2.1, Kenney,
and CC0; credit is appreciated but not required. The exact archive obtained
2026-12-29 is `kenney_nature-kit.zip`, 10,537,521 bytes, SHA-256
`fa7974a0d342bfe63c38664ba9f8ec1a4aab8ea25f099bdc56870e33588c4d9d`.
It was acquired from Kenney's own download without an account, purchase,
private image upload or generated images. The 3D assets are third-party
reference-only, not an exception to the project's pxl/PixelLab production
pixel policy and not approved production assets.

Eight unmodified GLB files from that archive were extracted into session
`files/kenney-nature-source/`; every selected mesh primitive has a UV
attribute, but none contains an image: they use material colors rather than
a detailed painted texture atlas. The selected GLBs total 82,724 bytes.
They are placed with a synthetic actor in the isolated
`tests/fixtures/cc0-nature-lab/` scene. The pixel toggle renders the **whole
scene** at half the CSS dimensions with nearest-neighbor enlargement and
shadows, while Native renders at full resolution; this is a sampling
experiment, not a consistent authored sprite texel-density pipeline.

Actual orbit and desktop/mobile day/evening screenshots are in
`files/cc0-nature-lab-01/`; compare `pixel-*` with `native-*` and
`orbit-day-1280.png`. The imported tree, rocks, flowers and cliff modules
are genuinely 3D and react to lighting, unlike a fixed projected illustration.
Against the locally viewed garden plate, however, the foliage is angular and
sparse, the tree is a simple faceted ball, and the cliff pieces appear as
flat brown walls. The selected stairs are partly obscured by their angle
and placement, and both mobile and evening lose further detail. The pixel
treatment changes sampling but does not create the concept's authored
organic detail or make it a cohesive HD-2D style. This bounded sample is not
a comprehensive evaluation of the entire kit, but it does not support a
scene rollout. A technical artist's original, art-directed 3D/pxl family
with deliberate scale, UV/material detail and camera-angle testing remains
the recommended next route.

The renderer reports 28 calls, 1,503 triangles, 17 geometries and two
textures at the tested viewpoints in both modes. These include the scene,
synthetic actor and shadow rendering, are not GPU timing or memory-byte
measurements, and do not establish whole-app performance. The browser test
verifies drag changes the rendered view, mode/light controls, and zero
external page requests. The actor is static and not selectable; no live
provider or production harness is connected.

Selected asset SHA-256:
`cliff_steps_rock` f290e67a836ec459efcedb013f67258c2043fec128f07d6a16454e8505b7530f;
`cliff_top_rock` 8c3b4d37fad0bacf39d0315a51850dfe9c55eea03de74854e3d92ce4157bbebb;
`flower_purpleA` f6fc34c96a03420a74fe36d4c2d0ec88f15204fcad99cd1416c3c4ecb22e48c4;
`grass_leafsLarge` a68b9b3d9639afaeb4ace840d5a8e3f21ffc4e8afc1eab15566500fbb2bee3e3;
`plant_bushDetailed` 2e0487020d68ccf664435db9d829c78ae00e6d2785ee3ec10b9f89cc70a10406;
`rock_largeA` 6dd15390fd96501dcd1454765a17ba61dbbd8d47705dfe5149c8dd92b353ce25;
`rock_largeD` e4fefd8d8d7deab42be61bd222bcd088330012f0025789146b81f25a46095ffd;
`tree_oak` d7fd8773674928c50c11b66d12c636d49bdcc15a8b1c7fbb98e6f63a3439a3f3.
The source archive, license and GLBs are session artifacts, not checked into
production. Rebuild the test snapshot with `HM_NATURE_LAB_SOURCE` pointing
at the extracted files and `HM_NATURE_LAB_OUTPUT` to an empty directory.
No generation was used or paid for, no private reference was transmitted,
and no asset, golden-room or production approval is implied.

#### Text-only eight-view PixelLab cluster — bounded 2.5D test

One 128×128 original, transparent, eight-direction object was generated
with PixelLab Pro Flash on 2026-12-29, without a style image or private
reference upload. Prompt, verbatim: “An original compact garden planting
cluster: two irregular warm sandstone rocks nestled among layered broad
leaves, small ferns and restrained pale flowers. A single freestanding low
planter-scale object, natural silhouette with visible gaps in foliage, no
pot, no path, no building, no characters. Neutral daylight, subtle form
shading without cast ground shadow, crisp detailed pixel art, muted moss
greens and warm stone, readable at a small game-character scale. Transparent
background.” Parameters: high top-down, seed 7342, eight directions, no
palette or image input. Object ID `dba7da12-a805-44c0-8c46-bb8a357a0a2b`,
job `07d0269a-2510-4e43-87f6-19838c9f27bc`. The provider's
[terms](https://www.pixellab.ai/termsofservice) permit commercial use of
outputs subject to third-party rights and restrictions on model training;
that is not a production approval.

The prior balance was 1,722.20 generations and $0 credits. The receipt
reports six generations for the first image and two for rotations; the
subsequent balance is 1,714.20 and $0: **eight subscription generations,
zero dollar credits**. Original ZIP SHA-256
`7afd2d87f5019914278b74b8d4c0ee139a8219e5f71885a4bf293d7e9c65fc60`;
eight raw rotation PNGs and ZIP remain in session
`files/pixellab-rock-source/`. All have binary alpha (zero intermediate
alpha pixels); bounding boxes vary between approximately 70–77 pixels
wide and 65–77 pixels high on the 128×128 canvas. They are review-only,
unapproved and outside the production manifest.

The independent `tests/fixtures/pixellab-depth-lab/` places one billboard
over an actual raised bank and a separate 3D rock, uses nearest sampling,
alpha-tested shadows, eight discrete view sprites, day/evening light and
the existing alpha-aware synthetic actor adapter. This is a deliberately
bounded test, **not** a volumetric reconstruction: view selection is an
untuned azimuth heuristic, orientations switch discretely, the foliage has
no per-leaf geometry or normal map, and its lighting and shadow follow the
card rather than the depicted volume. Art already carries form shading.
The physical rock is visibly offset from the painted rocks; no matching
depth or collision mesh has been authored.

Compare `generated-*` and `baseline-*` screenshots in
`files/pixellab-depth-lab-01/` at 1280 and 390 widths in both lighting
states, plus `generated-orbit-1280.png`, against the privately viewed garden
plate. The generated object has more coherent leaf/rock detail than the
low-poly CC0 sample, but it looks like two oversized smooth orange boulders
on a single dark card, does not blend into its underlying rock/bank and
cannot form the concept's varied, spatially enveloping garden. The existing
foliage is not a size-normalized like-for-like comparison because the same
3-world-unit card shows different amounts of transparent padding in each
source. At mobile size the fine foliage disappears. The result is not
sufficient evidence for a cohesive courtyard rollout; this one sample is
not proof that PixelLab or 2.5D art cannot succeed with authored multi-layer
depth, stable anchors and coordinated assets.

Browser tests confirmed pointer selection of an unobstructed actor at both
sizes, a keyboard selection control, an orbit-induced view change, and
blocked external requests. Separate adapter tests cover transparent and
opaque texels and solid blockers using synthetic test textures, **not**
end-to-end occlusion through this exact generated sprite; the actor was
not placed behind it in the visual test. Renderer counters report five
calls and 64 triangles for both modes, not frame-time or whole-scene
performance. No synthetic adapter or scene is connected to real providers,
data, scheduling or production code. Recommended next step remains a
technical artist-authored, coherent multi-layer 2.5D/3D asset package with
measured anchors, scale, per-angle continuity and actual occlusion tests,
rather than repeated text-only guesses or production promotion.

## Layered planting comparison (review-only)

The separate `tests/fixtures/layered-plant-lab/` compares the same
PixelLab rock/plant card at 0.85 world units of visible height in both
modes, with the same bank, two 3D rocks, synthetic actor, camera and
lighting. Layered mode adds four existing independent foliage cards at
different positions and heights (0.44–0.68 units). Alpha bounds are read
without changing source pixels: their visible bottom-center is anchored
to the bank and the eight generated views are each normalized to the
same visible height. The generated view switches in 45-degree sectors,
with five degrees of boundary hysteresis; the other plants are
single-view billboards. Nearest sampling and alpha-tested shadows are
used. This is a placement and picking study, not a reconstruction of
the rocks painted on the generated sprite.

Actual WebGL screenshots are in session `files/layered-plant-study-03/`:
`baseline-*` and `layered-*` cover day/evening at 1280 and 390 widths,
and `layered-orbit-1280.png` shows a changed azimuth. One consolidated
correction tightened the narrow orthographic framing. The layered result
adds some species and spatial separation compared with the matched single
card, but **does not materially close the art-direction gap**: the plants
still read as separate flat cutouts on a polygonal island; the painted
orange rocks do not align with the faceted physical rocks, and the
single-view plants rotate as cards. The mobile sample remains small and
surrounded by empty space. The concept's interwoven foliage, nuanced
terrain transitions and architectural context are absent. Orbit changes
the generated frame and can still pop or change depicted anatomy;
hysteresis does not prove continuity or correct cardinal orientation.
No courtyard expansion was justified by this comparison.

The focused browser run checked all eight actual frame bounds and anchors,
tested real generated-image transparent/opaque texels and a solid
blocker against the synthetic adapter, pointer selection at both
viewport sizes, keyboard selection, orbit-induced view switching and
blocked external requests. The browser test requires explicit local
`HM_LAYERED_LAB_SOURCE` (the session-only rotations) and an empty
`HM_LAYERED_LAB_OUTPUT`; otherwise it skips. Renderer counters were
6 draw calls / 124 triangles for the baseline and 10 / 132 for layered,
at both sizes and lighting states. These are isolated renderer counters,
not frame-time, GPU-memory, production-budget or full-scene measurements.
The targeted tests and project typecheck passed. A separately built
loopback snapshot was served from session storage, with controls and no
external browser requests verified; it is not a production app.

No new generation, upload or spending occurred. Existing assets remain
unapproved and outside production eligibility. The actionable next input
is a technical artist-authored coherent multi-angle kit: separately
layered plant and rock elements with consistent perspective, palette,
ground anchors, depth/occlusion proxies and lighting designed together,
plus matching terrain and architecture. This experiment establishes
neither that all 2.5D workflows fail nor that the current generated kit
is sufficient. No live state, provider, pathfinding or harness
integration, asset approval, or golden-room approval is implied.

## 2026-12-30: Company courtyard integration draft

The opt-in Company courtyard expands the earlier frontal courtyard
direction into six department suites and a separate CEO office. It uses
existing eligible assets and authored geometry, not the earlier fixture's
review-only furniture. The office remains the default. This is a functional
draft, not a golden-room or art approval; its buildings and landscaping are
simple, and the complete overview is small on a narrow screen.

The live app projects the designated `ceoAgentId` to the CEO workspace
and other active agents to their inferred home department, without
changing saved desk indices or using capabilities as access rights. Stable
ID ordering resolves competition for a suite; overflow uses another
available non-CEO station. Seventeen physical stations leave capacity for
all sixteen supported agents even when the CEO seat is empty. The extra
station does not raise the harness agent limit. Saved desk changes and
department-driven visual placement are distinct and the workspace popover
explains that distinction. No scene operation schedules work or grants
access.

`tests/company-campus.test.ts` checks zone connectivity, capacity and
mapping, while `tests/company-campus-ui.test.ts` exercises the built app
with synthetic room updates, CEO reassignment, reconnect, pointer picking,
keyboard selection, saved-desk mutation payloads and zone focus at desktop
and narrow widths. Session
`files/company-campus-review/` contains actual-app day/evening screenshots.
The independently served preview is read-only and uses synthetic data;
no provider or live user state was accessed. Headless measurements are not
a supported-machine benchmark: startup long tasks reached 493 ms at
1280×800 and 441 ms at 390×740, while the subsequent sampled RAF p95 was
16.8 ms in each case with reduced motion. The prior drawer-freeze report
remains unconfirmed. A concurrent regression run observed longer startup
tasks and a 50 ms desktop RAF p95, underscoring that these measurements
are variable, not a performance guarantee. No generation, spending, asset promotion or user
visual approval is implied.

## 2026-12-30: Company courtyard sprite correction

The synthetic preview originally omitted `characterDefinitionId`, so its
workers followed the legacy Coworker identity rather than the 16 selectable
authored styles. The fixture now assigns each approved identity explicitly;
real saved identities and their existing legacy mapping are not reassigned.
The company room also was outside the renderer's office/campus guard for
approved studio desk and chair replacements. Its workstations now use those
same replacements and the same working-chair composition, without changing
other residential-office behavior.

The existing `modern-sleek-monitor-01` was already selected and fetched
successfully. It is scene-eligible but its manifest status remains **proposed**,
not approved; this correction does not change its status or pixels. The
focused browser regression verifies all 16 authored idle sheets and company
workstation loads. Actual-app synthetic screenshots and the resource audit
are in session `files/company-campus-sprite-review/` and
`files/company-campus-sprite-network.json`. When an asset is unavailable,
the existing procedural desk fallback remains; the existing authored
character failure behavior logs a warning and hides that sprite rather than
substituting another identity. No art was generated or promoted.
