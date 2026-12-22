# HD-2D asset inventory and intake gaps

Snapshot: **2026-12-21 UTC**, repository
`BranonConor/happymachines`, base commit
`859df3514e127f8dc36859502ee366bab52b6931` (verified `origin/main` before
the Cedar/Saffron appearance batch).
Scope: checked-in art and static runtime mappings, not a live room's saved
personas. Use the
[reusable art brief](hd2d-art-brief.md) for acceptance.

`teammate-mint-cardigan-8dir-review-01` is included in this base as an approved
standing sheet, but it has no authored character pack, walking clip or working
pose. See its review and reproduction record in
[prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).

## What the records establish

The [manifest](../public/assets/hd2d/happymachines-assets/manifest.json) at the
snapshot base has **163 records: 29 with approved status, 2 proposed-but-scene-eligible,
127 candidates, 2 rejected and 3 without a recorded status**. The generated
catalog includes 162 (it excludes the rejected alternate); **31 are
scene-eligible**.
The registry's `ApprovedSpriteAsset` name does not make all catalog entries
approved. Historical README/summary/atlas counts describe extraction batches,
not the current complete inventory.

| Family | Records | Approved-status records | Remaining coverage |
| --- | ---: | ---: | --- |
| Characters | 51 | 20 | 24 extracted, unvalidated poses/frames; 6 Mara/alternate candidates; 10 standing designs, 7 without complete packs |
| Furniture | 25 | 7 | 18 extracted candidates |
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

The default office assigns two lounge destinations per approved two-seat sofa.
Additional idle coworkers remain at their workstations when those four places
are occupied. This reuses the approved art and does not add seated animation:
authored coworkers without a seated pose still use their standing fallback.
Other environment packs retain their own lounge layouts.

## Earlier roster and actions audit (before PR #88)

There are **two selectable definitions**, not 16 imported characters:
`happymachines.coworker` (procedural 32 x 40, default) and
`happymachines.studio-copper` (authored 48 x 48). The 16 IDs in
`happymachines.coworker-appearances.json` are appearance choices with four
reused silhouette labels and palette data, not a required roster of distinct
identities.
The HUD bridges default-definition personas with the copper appearance to the
Studio Copper definition. Other persona selections depend on saved state,
which was not read.

PR #72 added `teammate-lilac-cardigan-8dir-review-01` as an approved standalone
48 x 48, eight-direction sheet for the Lilac appearance. It is not mapped to
an authored character definition and has no walk or work clips. The following
recorded the earlier PR #72 snapshot at commit
`a9909b3c9cef5a033fa08d29e9f75626a2a36f50`: 148 manifest records (15
approved, 2 proposed, 130 candidates, 1 rejected), 147 catalog records and 17
scene-eligible assets. Copper was the only selectable authored identity at
that time; Mint and Lilac were standing-art coverage only. Of the 16 canonical
appearance choices, the 13 without dedicated approved standing sheets then
were Rose, Gold, Blue, Blush, Seafoam, Violet, Terracotta, Sage, Plum, Aqua,
Dusty Rose, Olive and Indigo. These were appearance options, not 13 confirmed
missing identities. The latest roster state supersedes this historical audit
and is recorded at the end of this document.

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

Fresh Pillow/hashlib inspection decoded all 147 files and matched all dimensions.
All 146 recorded SHA-256 values matched; those 146 catalog PNGs have binary
or fully opaque alpha. The rejected plant alternate has no recorded hash and
has 256 alpha levels; it stays excluded, unchanged. Color counts are descriptive,
not palette compliance certificates. No off-palette-zero claim is possible
without a selected reference palette.

The historical samples above were not reviewed for full animation playback,
per-frame clipping/anchor stability, room-scale density, actual lighting/shadow
quality or every candidate silhouette. This batch additionally reviewed Lilac
at native scale and in an isolated Office-renderer fixture under morning and
evening lighting; that does not verify motion or runtime selectability. The
hub's supplied visual references/branding archive were not attached here; no
claim of matching them is made. No external source assets were downloaded or
copied, so no external asset license was asserted.

## Earlier compact gap list (before PR #88)

| Priority | Gap | Bounded next decision |
| --- | --- | --- |
| 1 | Only Copper is a selectable authored identity; Mint and Lilac have standing sheets only | If another art batch is warranted, select one canonical appearance from the 13 named options above and verify it is an intended identity; do not treat all palette variants as a required roster or reuse the underscaled, unapproved teal alternate |
| 2 | Copper seated idle and distinct read/blocked/meeting poses are absent from the authored map | Separate reusable approved-sheet mapping gaps from genuinely missing poses; inspect chair overlap before requesting another seated export |
| 3 | Status/desk assets already exist but are unapproved | Review `team-result-pop`, `team-progress-pop`, `team-attention-pop`, `team-review-tray-review-01` and `task-folio-review-01` in small purpose-specific batches, not replacements |
| 4 | Five furniture families mapped only in Office; legacy rooms remain procedural | Determine per-room fit/rotation needs before generating variants. Desk v1 is already an eligible alternative; no blanket furniture shortage |
| 5 | No approved new-library coverage for architecture, lighting, surfaces or carry overlays | Choose one concrete placement/use first. Candidate surfaces are not certified seamless; extracted composites hide constituent geometry; six shadow utilities are not a policy to bake shadows |
| 6 | Historical counts, status wording and provenance vary | Use current manifest + eligibility + runtime maps together. Preserve original records; resolve approval ambiguities explicitly at the next relevant intake |

## Earlier Milestone 5 next-batch decision

The following decision records the state after PR #72; later roster and
selectable-pack work supersedes its “no next appearance” outcome.

PR #71 (Mint, merge `3a1b805aebbd8c93e9a67f2a9897c771626f49f0`) and PR #72
(Lilac, merge `a9909b3c9cef5a033fa08d29e9f75626a2a36f50`) are both merged.
At that historical point, the data defined two selectable character definitions
(`happymachines.coworker` and `happymachines.studio-copper`) and 16 palette /
silhouette appearance choices; it does not define a target roster of distinct
authored coworkers. Mint and Lilac remain selectable through the existing
procedural appearance system, but their approved sheets are not used by those
selections. Copper is the only selection wired to an authored character pack.

No next appearance was selected or generated at that point: the 13 canonical choices without
dedicated approved standing sheets are not evidence of 13 planned identities.
The authored pack contract requires both idle and walking sheets, while the
Mint and Lilac sheets provide standing directions only. Mapping either sheet
alone would not satisfy `validateAuthoredCharacterArt`; replacing procedural
movement or work poses with static art would also change existing behavior.
Before another character batch, product direction must identify any intended
authored identities; making Mint or Lilac authored selections additionally
depends on the needed walking and action artwork and a complete pack mapping.
Generation usage for this decision: **0 PixelLab generations**.

This inventory documents coverage and does not wire new runtime mappings or
make Mint or Lilac selectable.

Evidence: [pixel-art skill](../.agents/skills/happymachines-pixel-art/SKILL.md),
[extraction notes](../public/assets/hd2d/happymachines-assets/extraction-notes.md),
[catalog generator](../scripts/generate-sprite-catalog.mjs),
[asset registry](../agent-inc/game/asset-registry.ts),
[character definitions](../agent-inc/game/characters/),
[authored frame resolver](../agent-inc/game/authored-character-art.ts),
[environment normalization](../agent-inc/game/environment-content.ts),
[world renderer](../agent-inc/game/world.ts) and
[HUD character selection](../agent-inc-live/src/office.tsx).

## Directional walking update

After the snapshot above, Mint and Lilac each gained an approved 48 x 48
directional walking sheet: eight frames each for east, north and west. Copper's
existing approved walking sheet remains unchanged. The new sheets are
catalog-eligible for authored packs, but **neither is mapped to a selectable
authored definition**. Mint and Lilac still use their existing procedural
appearance selections; Copper remains the only selectable authored identity
at that point in the timeline. Their approved standing and walking art did not
include seated/working action artwork, so mapping then would have fallen back
to standing art for work and changed the procedural work presentation. The
action-art and pack-mapping gap described here is closed in Milestone 7 below.

The sheets, processing, frame and scene reviews, generation jobs and approval
are recorded in [prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).
The 16 palette/silhouette appearance choices remain choices, not a defined
roster of 16 unique identities. This update does not add other action families
or assert coverage for the 13 choices without approved standing sheets.

## Milestone 7 seated-work update

The manifest includes approved, scene-eligible 192 x 240 work atlases
`teammate-mint-work-typing-review-01` and
`teammate-lilac-work-typing-review-01`. Each has four distinct frames for
east/north/west, shares its approved standing sheet unchanged, and passed
binary-alpha, palette, and per-facing anchor checks. Both were reviewed in
the actual Office renderer at close and room scale under morning and evening
lighting; chair overlap obscures some hand motion, and no baked floor shadow
was observed.

The exact PixelLab prompts, job/output IDs, and safe request parameters were
recovered from the captured request events and are recorded in the manifest
and [provenance and review record](../public/assets/hd2d/happymachines-assets/prompts.md).
The sheets now feed selectable authored packs `happymachines.studio-mint` and
`happymachines.studio-lilac`; each maps a four-frame, 8 fps working clip in
east/north/west plus its approved standing and three-direction walking art.
Reduced motion holds the first work frame. Copper's existing authored pack and
art are unchanged. Some hand pixels remain obscured by the chair at room scale.

The 16 palette/silhouette settings remain appearance choices, not a defined
roster of 16 unique identities. This milestone does not add other action
families or assert coverage for the 13 appearance choices without approved
standing sheets. Recorded PixelLab usage was 70.60 units: 50 for the five
final source jobs and 20.60 for exploratory jobs/estimates. The earlier batch
exceeded the skill's roughly 10-unit ask-first threshold without pausing for
approval; no more generations were made during provenance recovery.

## Milestone 8 celebration update

The approved Mint and Lilac packs now include authored celebration loops:
`teammate-mint-celebration-review-01` and
`teammate-lilac-celebration-review-01`. Each is a 240 x 144 atlas of three
48 x 48 facings and five frames per facing. The runtime plays columns
`[0, 1, 2, 3, 4]` at 8 fps and ping-pongs them as
`[0, 1, 2, 3, 4, 3, 2, 1]`, returning to the neutral source frame without
changing generated pixels. The celebration activity uses these sheets instead
of the procedural celebration bounce for these two packs; characters without
an authored celebration sheet retain their existing fallback. Standing,
walking and working sheets are unchanged.

Both atlases passed binary-alpha, visible-frame, grid and fixed-anchor checks.
They were constrained to the approved 83-color palette with zero off-palette
pixels. Mint needed no pixel cleanup; Lilac's deterministic cleanup snapped 3
pixels and removed 7 isolated pixels. The sheets were reviewed in the Office
renderer at native and room scale in all facings under morning and evening
lighting. They were staged
as candidates and promoted only through the dedicated character-sheet
approval gate. Exact prompts, source hashes, job and returned asset IDs, and
parameters are recorded in [prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).

This batch used **6 PixelLab generations** (six completed calls at 1 each).
One Lilac submission was rejected before job creation and reported no charge.
The balance check after the batch showed **1899.40 generations remaining**,
**100.60 of 2000 used account-wide**. The account-wide used value includes
usage outside this six-generation batch.

| Authored action family | Studio Copper | Studio Mint | Studio Lilac |
| --- | --- | --- | --- |
| Celebration | Missing | Complete | Complete |
| Coffee / break | Missing | Missing | Missing |
| Meeting / talking | Missing | Missing | Missing |

This is coverage for the three currently selectable authored packs, not a
claim that the 16 palette/silhouette settings are a 16-character roster. The
default coworker still has procedural motion; it is not an additional authored
identity. Next batches can address Copper celebration or one shared
coffee/break or meeting/talking family across Copper, Mint and Lilac. No other
family or character was started in this milestone.

## Milestone 9 celebration update

Studio Copper's approved pack now includes the authored celebration loop
`teammate-copper-celebration-review-01`. The 240 x 144 atlas contains three
48 x 48 facings and five frames per facing; runtime plays columns
`[0, 1, 2, 3, 4]` at 8 fps and ping-pongs them to return to the neutral source
frame. Copper's existing standing, walking and working sheets are unchanged.
Characters without an authored celebration sheet retain their existing
fallback.

The atlas passed binary-alpha, visible-frame, grid, palette and fixed-anchor
checks. It was reviewed in the Office renderer at native and room scales in
all facings under morning and evening lighting and promoted through the
dedicated character-sheet approval gate. The exact motion prompt, input hashes,
job and image IDs, known parameters, and output SHA-256 are in
[prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md). The
original subject-description captions were not recoverable and are explicitly
not represented as verbatim provenance there. The
PixelLab animation scores were east 86.1, north 87.2, and west 87.8.
Key-pose stills passed PixelLab lint with zero errors and warnings; its
information-only reports noted small clusters, possible pillow shading and
possible north-facing banding. The `pxl` CLI was not available, so this batch
records renderer and packer evidence instead of claiming a `pxl` lint pass.

This batch used **3 PixelLab generations** (three completed calls at 1 each).
The pre-generation balance was **1899.40 generations remaining**; the
post-generation balance was **1896.40 generations remaining**, with **103.60
used** of the 2000-generation allowance. The account-wide used value includes
usage outside this batch.

| Authored action family | Studio Copper | Studio Mint | Studio Lilac |
| --- | --- | --- | --- |
| Celebration | Complete | Complete | Complete |
| Coffee / break | Missing | Missing | Missing |
| Meeting / talking | Missing | Missing | Missing |

This covers the three currently selectable authored packs, not 16 distinct
identities implied by the appearance settings. Coffee/break and meeting/talking
are optional interaction-animation polish for Copper, Mint and Lilac; they are
not required to finish the MVP roster or block the remaining buildout.

## Copper coffee/break quality disposition

The previously approved `teammate-copper-break-review-01` has been rejected
and withdrawn from scene eligibility: successful pxl trace exposed unresolved
lint findings, so the prior approval did not satisfy the art QA gate. Its PNG,
hash, provenance and earlier renderer-review record are retained unchanged.
Copper's coffee mapping and related runtime changes have been removed, restoring
the pre-batch standing-idle sprite and steam fallback. No replacement is
approved. Findings and request details are in
[prompts.md](../public/assets/hd2d/happymachines-assets/prompts.md).

| Authored action family | Studio Copper | Studio Mint | Studio Lilac |
| --- | --- | --- | --- |
| Celebration | Complete | Complete | Complete |
| Coffee / break | Missing; prior fallback restored | Missing | Missing |
| Meeting / talking | Missing | Missing | Missing |

These are the three selectable authored identities, not the 16
palette/silhouette settings. The existing standing-idle and steam fallback is
acceptable for coffee/break. Meeting/talking remains optional; do not display
a speaking cue unless the runtime provides a truthful speaking state.

## Milestone 5 appearance batch follow-up

The earlier “Milestone 5 next-batch decision” records the state before the
bounded appearance follow-ups. Gold, Blue, Aqua, Plum, Blush, Indigo, Cedar and
Saffron have since passed their written pixel and actual Office-renderer
reviews as standing sheets. Together with Copper, Mint, Lilac and Rose, the
documented standing roster had **twelve distinct designs** at that checkpoint.
Four more were needed then to reach the requested 16, assuming all twelve
sheets counted. This is not a claim that the 16 procedural appearance choices
are 16 authored identities.

Gender evidence is limited to explicit prompt descriptions: Gold, Aqua,
Indigo and Cedar are described as adult men; Rose, Blue, Plum, Blush and
Saffron as adult women. Copper, Mint and Lilac's prompts do not specify
gender, so their names and visual appearance are not used to classify them.
At that checkpoint, the evidence-backed count was four men and five women,
with three existing designs unclassified. To reach an 8/8 roster with four
more designs, those three plus the four new designs had to resolve to exactly
four men and three women. The target remained unverified.

Copper, Mint and Lilac are the only designs with selectable authored packs.
Rose, Gold, Blue, Aqua, Plum, Blush, Indigo, Cedar and Saffron are approved
standing sheets for future pack assembly only; they do not have complete
walking/working packs or selectable runtime mappings. Random, duplicate-free
assignment at agent creation is a separate outstanding integration task; no
existing user assignment or persona behavior was changed. The exact prompts,
PixelLab receipts, source and packed hashes, palette/anchor/trace/lint
findings, balance, durable Office captures and limitations are in the
[provenance record](../public/assets/hd2d/happymachines-assets/prompts.md).

No interaction-animation scope is included in these appearance batches.

The Gold/Blue and Aqua/Plum batches used 24 PixelLab subscription generations
in total; the rejected Plum style-image-ID request cost zero and created no
job. The Blush/Indigo batch used another 12 generations, and the Cedar/Saffron
batch used 12 (six each). At the end of the Cedar/Saffron batch, the account
showed 1,812.2 of 2,000 generations remaining (187.8 used); no jobs failed, no
dollar credits were spent, and the subscription was not changed.

## Milestone 5 appearance batch: Seafoam and Violet

This batch adds two original eight-direction standing sheets: Seafoam's exact
prompt describes an adult man and Violet's an adult woman. The names and
appearance are not gender evidence. After native-scale and actual-renderer
review, both sheets were autonomously approved for authored character packs.
The repository now has 14 distinct approved standing design records. Two more
designs remain to reach 16. The evidence-backed count is five men, six women
and three unclassified designs; an 8/8 roster remains unverified. To reach it
with two more explicit briefs, the three unclassified designs must resolve to
two men and one woman, and the final two prompts must explicitly add one man
and one woman.

Copper, Mint and Lilac remain the only three designs with complete selectable
authored packs. Eleven other approved standing sheets, including Seafoam and
Violet, have no complete packs; there are 11 pack gaps across the 14 records.
`sceneEligible` approval permits use by authored packs but does not create a
pack, mapping, or runtime assignment. Random duplicate-free assignment at
agent creation remains a separate unimplemented integration task. Existing
assignments and persona behavior were not changed. The sheets contain no
animation clips and do not imply completed packs. Coffee/break and
meeting/talking polish remains outside this appearance batch; retain existing
fallbacks and do not imply speaking without a truthful runtime state.

Each PixelLab character used six subscription generations. The batch used 12
total; the verified balance moved from 1,812.2 to 1,800.2 remaining (199.8 of
2,000 used), with $0 dollar credits spent and no failed jobs. The subscription
was unchanged. Exact prompts, provider IDs, source/output hashes, pixel and
renderer review evidence, and heuristic lint dispositions are in the
[provenance record](../public/assets/hd2d/happymachines-assets/prompts.md).

## Milestone 5 appearance batch: Terracotta, 2026-12-21

The next bounded batch adds one distinct approved standing design, Terracotta,
whose exact prompt explicitly describes an adult man. Review compared the
design with all 14 previously approved standing identities and in the actual
Office renderer; the long open clay-rose coat, silver-temple side-wave and
narrow moustache remain distinguishable from the existing jacket, cardigan,
vest, pinafore and tunic designs. A second paid PixelLab output repeated the
same Terracotta prompt and is recorded as a duplicate, not as another identity.
The intended Olive design was not generated in that batch; no Olive identity
or prompt is claimed as its output.

At that checkpoint the documented roster was **15 distinct approved standing designs**,
one short of 16. Prompt evidence at that checkpoint identified six adult men (Gold,
Aqua, Indigo, Cedar, Seafoam and Terracotta) and six adult women (Rose, Blue,
Plum, Blush, Saffron and Violet); Copper, Mint and Lilac remain unclassified.
No gender is inferred from a name or pixels. An 8/8 roster is not verified:
the three historical unknowns remain unresolved, and one additional standing
design alone cannot establish the requested gender counts.

Copper, Mint and Lilac remain the only three designs with complete selectable
authored packs. The other **12** standing sheets are art coverage only; they
have no completed packs or runtime mappings. Duplicate-free random assignment
at agent creation remains unimplemented. Terracotta adds no walking, working,
coffee or talking animation and does not change existing fallbacks or persona
behavior.

The two completed Terracotta jobs used 12 subscription generations total. The
account-wide balance moved from 1,800.20 remaining / 199.80 used to 1,788.20
remaining / 211.80 used of 2,000; no dollar credits were spent and the
subscription was unchanged. One earlier style-image fetch returned HTTP 404
before job creation and cost nothing; there were no failed generation jobs or
post-export rerolls. Full prompts, job/output IDs and hashes, QA dispositions,
renderer captures and the duplicate-output record are in the
[provenance record](../public/assets/hd2d/happymachines-assets/prompts.md).

## Milestone 5 appearance batch: Olive, 2026-12-21

Olive adds the **16th distinct approved standing design**. The exact prompt
explicitly describes an adult man; no gender is inferred from appearance or
name. Documented prompt evidence now identifies seven men and six women;
Copper, Mint and Lilac remain unclassified. This does not establish an 8/8
gender split.

At this batch's approval, only Copper, Mint and Lilac had complete selectable
authored packs; the other **13** standing sheets had no runtime mapping.
Subsequent standing-only integrations are recorded below. Duplicate-free random
assignment is still unimplemented.
Olive adds no walking, working, coffee or talking animation; existing fallbacks
remain unchanged.

One six-unit PixelLab generation completed. The account-wide balance changed
from 1,788.20 remaining / 211.80 used to 1,782.20 remaining / 217.80 used of
2,000; dollar credits stayed at $0. The output prompt and identity match the
immutable request; provider metadata does not expose the requested seed.
No retry or additional paid call was made. See the
[request](asset-reviews/olive-generation-request.json),
[result](asset-reviews/olive-generation-result.md), and
[provenance](../public/assets/hd2d/happymachines-assets/prompts.md) for the
review and limitations.

## Milestone 5 appearance integration: Rose and Gold, 2026-12-21

Rose and Gold are now selectable through the saved persona's **Character style**
field, backed by their existing approved standing sheets. Their catalog options
are labeled **standing only**. The pack contract declares a static-standing
fallback: idle, movement, work and unsupported action poses retain the
direction-matched standing frame. Agent movement still changes position, but
these styles add no authored walk, work, coffee, celebration or speaking clips.
The existing idle steam behavior is unchanged.

Coverage is **five selectable authored styles**: Copper, Mint and Lilac retain
their three complete animated packs; Rose and Gold are two standing-only styles.
The other **11** approved standing designs remain unintegrated. The roster is
still 16 distinct approved designs, with explicit prompt evidence for seven men,
six women and three unclassified; an 8/8 split remains unverified. Existing
persona appearance and character-style IDs are not reassigned, and newly chosen
styles continue to persist through the existing persona profile field.

Random duplicate-free assignment at agent creation remains a separate task.
Actual-browser `createWorld` captures at normal room zoom: [idle](asset-reviews/milestone5-rose-gold-idle.png),
[transit](asset-reviews/milestone5-rose-gold-walking.png), and
[work](asset-reviews/milestone5-rose-gold-working.png).

## Milestone 5 appearance integration: Blue and Aqua, 2026-12-21

Blue (`happymachines.studio-blue`) and Aqua (`happymachines.studio-aqua`) use
their own approved standing sheets as selectable **standing only** styles.
Their native left, right and away frames are used for idle, transit, work and
unsupported poses; no mirrored substitute, animation clip or new art was
created. Translation and the existing idle steam fallback remain in place.

There are now **seven selectable authored styles**: three complete animated
packs (Copper, Mint and Lilac) and four standing-only styles (Rose, Gold, Blue
and Aqua). Of 16 approved standing designs, **nine remain unintegrated**.
Prompt evidence remains seven men, six women and three unclassified; an 8/8
split is not established. Saved appearance IDs and creation/assignment
semantics are unchanged; duplicate-free assignment is a separate task.

Actual `createWorld` browser captures use normal room zoom, with Copper, Mint,
Lilac, Rose, Gold, Blue and Aqua in order from left to right. The work fixture
shows work state in the corridor, not workstation placement. The celebration
fixture exercises an unsupported action fallback, not an authored clip:
[idle](asset-reviews/milestone5-blue-aqua-idle.png),
transit [left](asset-reviews/milestone5-blue-aqua-walking-left.png),
[right](asset-reviews/milestone5-blue-aqua-walking-right.png) and
[away](asset-reviews/milestone5-blue-aqua-walking-away.png),
[work](asset-reviews/milestone5-blue-aqua-working.png), and
[celebration fallback](asset-reviews/milestone5-blue-aqua-celebrating.png).
Blue and Aqua translated in the transit fixture; the native side frames were
also inspected. No page errors or failed asset requests were observed.

## Milestone 5 appearance integration: Plum and Blush, 2026-12-21

Plum (`happymachines.studio-plum`) and Blush (`happymachines.studio-blush`)
are selectable through the existing persona **Character style** field, backed
by their own approved standing sheets. Both options are labeled **standing
only**. Their native left, right and away frames remain visible during idle,
transit, work and unsupported poses; there are no authored animation clips or
substitute identities. Movement translation and the existing idle steam
fallback are unchanged.

Coverage is now **nine selectable authored styles**: three complete animated
packs (Copper, Mint and Lilac) and six standing-only styles (Rose, Gold, Blue,
Aqua, Plum and Blush). Of 16 approved standing designs, **seven remain
unintegrated**. Prompt evidence remains seven men, six women and three
unclassified; an 8/8 split is not established. Saved appearance IDs and
creation/assignment semantics are unchanged; duplicate-free assignment remains
a separate task. No other approved styles are included in this integration.

Actual Chromium captures from a temporary Vite-only `createWorld` fixture show
both identities together at normal room zoom, focused character scale, during
left/right/away transit, in work, and during an unsupported action. All three
transit directions changed position; the idle view retains the existing steam.
Work and unsupported-action views keep the direction-matched standing frame;
no animation clip was added. The isolated browser run made no provider calls
and reported no page errors or failed sprite requests.

| Renderer evidence | Capture | SHA-256 |
| --- | --- | --- |
| Idle · normal room scale | [idle-room](asset-reviews/milestone5-plum-blush-idle-room.png) | `ab50d4f0a71a50aad9f31b61a637fbdafe1e764356848a959ad2973715ef6716` |
| Idle · focused character scale | [idle-character-scale](asset-reviews/milestone5-plum-blush-idle-character-scale.png) | `ecc68f9dfe113bf81acc843ec4ee09dfd4b6d66ac28d3c1a3c07b99916baf1fd` |
| Transit · left | [transit-left](asset-reviews/milestone5-plum-blush-transit-left.png) | `dfa18551dd84697c095c8920b8b02292319a58471d8a2c6a9f4b9214ce0c8143` |
| Transit · right | [transit-right](asset-reviews/milestone5-plum-blush-transit-right.png) | `af3ce552d4af44323efe5a6286959ea75c502d838ab8736f347bfb78f40fa8f4` |
| Transit · away | [transit-away](asset-reviews/milestone5-plum-blush-transit-away.png) | `150d7f824281922b54c774ea3f4f9633c31d14713569cba699655d9419afc79c` |
| Work | [working](asset-reviews/milestone5-plum-blush-working.png) | `9f8fa7e2d5846e7ed7732d056970164a5f611e0d3fad57bc3da7650141a19206` |
| Unsupported action | [unsupported-action](asset-reviews/milestone5-plum-blush-unsupported-action.png) | `3fc3e8a4f0b42a805594988dc360602c213c32cf220a5ff80bb08eb486690fc7` |

## Milestone 5 appearance integration: Indigo and Cedar, 2026-12-21

Indigo (`happymachines.studio-indigo`) and Cedar (`happymachines.studio-cedar`)
are selectable **standing only** styles using their own approved
`indigo-standing-8dir-review-01` and `cedar-standing-8dir-review-01` sheets.
Their native left, right and away frames remain in use during idle, transit,
work and unsupported actions; neither pack supplies animation clips or borrows
another identity. World translation and idle steam remain unchanged.

Coverage is **11 selectable authored styles**: three animated packs (Copper,
Mint and Lilac) and eight standing-only styles (Rose, Gold, Blue, Aqua, Plum,
Blush, Indigo and Cedar). Five of 16 approved standing designs remain
unintegrated: Saffron, Seafoam, Violet, Terracotta and Olive. This is not full
animation coverage. Explicit prompt evidence remains seven men, six women and
three unclassified; an 8/8 split is unverified. Saved appearance IDs and
creation defaults are unchanged; random duplicate-free assignment is separate.

Actual Chromium `createWorld` captures below show both identities at room and
focused character scales. In each transit direction both positions changed;
the intended facing and ground contact were visually checked. Working and
unsupported celebration use the standing frame, and the idle steam is the
existing fallback. Both approved sheets returned HTTP 200; no page/console
errors or failed PNG requests were observed. The isolated fixture made no
provider or generation calls.

| Renderer evidence | Room capture · SHA-256 | Focused capture · SHA-256 |
| --- | --- | --- |
| Idle | [room](asset-reviews/milestone5-indigo-cedar-idle-room.png) · `3c22f918fb2c2023e01b97cbc6b505e529eae803b462a8939c7d50c51cfe6221` | [focused](asset-reviews/milestone5-indigo-cedar-idle-character-scale.png) · `535a475f36769206223fbc0e76d2b5d5b52065ba4e4ec3f1fadb4f3f7a0be27b` |
| Transit left | [room](asset-reviews/milestone5-indigo-cedar-transit-left.png) · `e5486ee790c966d1f72744e4f6009c6c6b659cd82dd2c7c073f1e83731df420f` | [focused](asset-reviews/milestone5-indigo-cedar-transit-left-character-scale.png) · `df75ddf20d1bb502044fd116daf7f9f98f99a90bd432434c3014c98a0d3ff25d` |
| Transit right | [room](asset-reviews/milestone5-indigo-cedar-transit-right.png) · `1d6d929a63de0c850ebf52e799f956a3288770ceff58ff30bcc23134897f39a0` | [focused](asset-reviews/milestone5-indigo-cedar-transit-right-character-scale.png) · `e11b88af4c58b59d792473185d3faa70379301980f45d41a91190ccbf17ad36a` |
| Transit away | [room](asset-reviews/milestone5-indigo-cedar-transit-away.png) · `17e33c15cc9eba1f7a2f6bd665c2d07568be13830995b9e83a770e3875e08655` | [focused](asset-reviews/milestone5-indigo-cedar-transit-away-character-scale.png) · `eac911cd65d4d59e334fec2f748946bab4a6788be94790e0ac0dc38f010a6226` |
| Work | [room](asset-reviews/milestone5-indigo-cedar-working.png) · `a7f2746b15636c39a5991a833dc1fbc1abd1eb7e06f9423e47a326e623513692` | [focused](asset-reviews/milestone5-indigo-cedar-working-character-scale.png) · `d6e643a7964a6ac40c42b4482b55eb7f490721a9ed059d070e1ae81a1b82923e` |
| Unsupported action | [room](asset-reviews/milestone5-indigo-cedar-unsupported-action.png) · `514093435d43aa2c759ef8b9ff8b1203b67d6f734034f7f73b2b8d12d3a8d71d` | [focused](asset-reviews/milestone5-indigo-cedar-unsupported-action-character-scale.png) · `28f8c4f5309cba8e47fa8591f0a5ba67045b96f640f5e12a1cf74d79ab4423b7` |

## Milestone 5 appearance integration: Saffron and Seafoam, 2026-12-21

Saffron (`happymachines.studio-saffron`) and Seafoam
(`happymachines.studio-seafoam`) are selectable **standing only** styles using
their own approved `saffron-standing-8dir-review-01` and
`seafoam-standing-8dir-review-01` sheets. Their native left, right and away
frames remain in use during idle, transit, work and unsupported actions; neither
pack supplies animation clips or borrows another identity. World translation and
idle steam remain unchanged.

Coverage is **13 selectable authored styles**: three animated packs (Copper,
Mint and Lilac) and ten standing-only styles (Rose, Gold, Blue, Aqua, Plum,
Blush, Indigo, Cedar, Saffron and Seafoam). Three of 16 approved standing
designs remain unintegrated: Violet, Terracotta and Olive. This is not full
animation coverage. Explicit prompt evidence remains seven men, six women and
three unclassified; an 8/8 split is unverified. Saved appearance IDs and
creation defaults are unchanged; random duplicate-free assignment is separate.

Actual Chromium `createWorld` captures below show both identities at room and
focused character scales. In each transit direction both positions changed;
the intended facing and ground contact were visually checked. Working and
unsupported celebration use the standing frame, and the idle steam is the
existing fallback. Both approved sheets returned HTTP 200 (subsequent cached
requests returned 304); no page/console errors or failed requests were observed.
The isolated fixture made no provider or generation calls.

| Renderer evidence | Room capture · SHA-256 | Focused capture · SHA-256 |
| --- | --- | --- |
| Idle | [room](asset-reviews/milestone5-saffron-seafoam-idle-room.png) · `272d1a833bbffd7584c9b1c8fc85f5580f662dbdfafd32c462fc406669a1fdd0` | [focused](asset-reviews/milestone5-saffron-seafoam-idle-character-scale.png) · `6f87276e67868103686bd0bbaec220e186132c56c9710c33c5daf436bc75e4e5` |
| Transit left | [room](asset-reviews/milestone5-saffron-seafoam-left-room.png) · `98fd0468e660cc6ef87d3e15a7d670a2ccca01e95b0322b1eb0f4cf5a10a4591` | [focused](asset-reviews/milestone5-saffron-seafoam-left-character-scale.png) · `0cf4c79e9be9792ed26cd8590834e57f3a68fe0a0ef17e36a8027e0e230bd55e` |
| Transit right | [room](asset-reviews/milestone5-saffron-seafoam-right-room.png) · `eb03b178dca050a8e03e6bdd173ac6351b83709bebfee10d6b0250282b856c74` | [focused](asset-reviews/milestone5-saffron-seafoam-right-character-scale.png) · `8b094dd51421a8820bdac17478da37e9a493c0b718e80f9c5303b40d11fc057f` |
| Transit away | [room](asset-reviews/milestone5-saffron-seafoam-away-room.png) · `51f39cf825a55fbb2fdea9c1f9bb05e5c0c36a7a2831ff97b8c867e8fe074792` | [focused](asset-reviews/milestone5-saffron-seafoam-away-character-scale.png) · `97ba5671feefe0e0229eda14d447a601b870db4b6364df2f4038895deb33d30f` |
| Work | [room](asset-reviews/milestone5-saffron-seafoam-working-room.png) · `7a6aa4a0e9d028864d2ca4a368b5751159be9e7e9064ef076cdcd44fe8adc173` | [focused](asset-reviews/milestone5-saffron-seafoam-working-character-scale.png) · `1fd76175b66104722023d1bf2eb17b2f151a88a5eb1ffde9b59dc996404f038a` |
| Unsupported action | [room](asset-reviews/milestone5-saffron-seafoam-unsupported-action-room.png) · `a6aeb1e9e1f6990f0e613cd36927c9bcb03512cbfb202296238be58416e20e1c` | [focused](asset-reviews/milestone5-saffron-seafoam-unsupported-action-character-scale.png) · `293c10621f295b78fbe140ed84394fda5fac4d89c845d1f36673fad9f621da3f` |

## Milestone 5 appearance integration: Violet and Terracotta, 2026-12-21

Violet (`happymachines.studio-violet`) and Terracotta
(`happymachines.studio-terracotta`) are selectable **standing only** styles,
using their own approved `violet-standing-8dir-review-01` and
`terracotta-standing-8dir-review-01` sheets. Idle, transit, work and unsupported
actions use the corresponding standing facing; neither pack supplies animation
clips or borrows another identity. World translation and idle steam remain.

Coverage is **15 selectable authored styles**: three animated packs (Copper,
Mint and Lilac) and 12 standing-only styles (Rose, Gold, Blue, Aqua, Plum,
Blush, Indigo, Cedar, Saffron, Seafoam, Violet and Terracotta). Olive is the
one remaining unintegrated approved standing design. This is not full animation
coverage. Prompt evidence remains seven men, six women and three unclassified;
an 8/8 split is unverified. Saved appearance IDs and creation defaults are
unchanged; random duplicate-free assignment is separate.

Actual Chromium `createWorld` captures below show both identities at room and
focused character scales. In each transit direction both positions changed;
the intended facing and ground contact were visually checked. Work and
unsupported celebration use the standing frame, and idle steam remains the
existing fallback. Both approved sheets returned HTTP 200 (cached responses
also returned 304); no page/console errors or failed requests were observed.
The isolated fixture made no provider or generation calls.

| Renderer evidence | Room capture · SHA-256 | Focused capture · SHA-256 |
| --- | --- | --- |
| Idle | [room](asset-reviews/milestone5-violet-terracotta-idle-room.png) · `4356017fd8b5ff0fe8a254fbf2c9f3d447580d83df28dd24dc8eb14e7faf7368` | [focused](asset-reviews/milestone5-violet-terracotta-idle-character-scale.png) · `76e2bd5bb904e096ab21a1172a5301873866dc8e95b49151e1330ef47c0b4524` |
| Transit left | [room](asset-reviews/milestone5-violet-terracotta-left-room.png) · `213603a34456b6e109df3b555be1e251a4a2a439f63954dfdadb728e2b7eb688` | [focused](asset-reviews/milestone5-violet-terracotta-left-character-scale.png) · `ab2d361cca16230d000cff3beca8abc59216f4f3809213491b2dc139ce916dc6` |
| Transit right | [room](asset-reviews/milestone5-violet-terracotta-right-room.png) · `8c30dc79f2c6c334c31adc644ad1f8d35eb5b8bad59e5ec350f83570d93ff801` | [focused](asset-reviews/milestone5-violet-terracotta-right-character-scale.png) · `79245b66bfde76953375a08267743a3edefceef25e2f6dfe8cb769a6e0905aeb` |
| Transit away | [room](asset-reviews/milestone5-violet-terracotta-away-room.png) · `d9684efc93549f57a528dd3a07a5717e5e4d47fb311336776d998d5ea0ef857a` | [focused](asset-reviews/milestone5-violet-terracotta-away-character-scale.png) · `5a4734417a2116ac28a7496316ccb61094b8d833dfa5133eb4cc4e321c7275f5` |
| Work | [room](asset-reviews/milestone5-violet-terracotta-working-room.png) · `3e63e60233c653d7770dda1e70769ee429c792cace5d8b970754c105c0bbd602` | [focused](asset-reviews/milestone5-violet-terracotta-working-character-scale.png) · `cc17d16ed960be714d2b59cf250703b955f7a72841aa6b7028cedf723e10444b` |
| Unsupported action | [room](asset-reviews/milestone5-violet-terracotta-unsupported-action-room.png) · `3fbb6beb59ecad4985435ed9c835fd98729b759aaa0b61e196d4b1a87eb50d51` | [focused](asset-reviews/milestone5-violet-terracotta-unsupported-action-character-scale.png) · `82741dada7567331cbb4b99151f3a88b4a491accf2414c3c37c7c7ad96becaf7` |

## Milestone 5 appearance integration: Olive, 2026-12-21

Olive (`happymachines.studio-olive`) is selectable **standing only**, using
the unchanged approved `olive-standing-8dir-review-01` sheet. Idle, transit,
work and unsupported actions use its own facing-matched standing frame;
world translation and idle steam remain. No animation clips were added.

All **16** approved standing identities are selectable: three animated packs
(Copper, Mint and Lilac) and 13 standing-only styles (Rose, Gold, Blue, Aqua,
Plum, Blush, Indigo, Cedar, Saffron, Seafoam, Violet, Terracotta and Olive).
There are no standing integration gaps; this is not full animation coverage.
Prompt evidence remains seven men, six women and three unclassified, so an 8/8
split is unverified. Saved appearance IDs and creation defaults are unchanged;
random duplicate-free assignment remains separate.

Actual Chromium `createWorld` captures show Olive alongside Copper at room and
focused scales. Translation was measured in each direction; facing, identity
and ground contact were visually checked. The sheet loaded successfully and no
page, console or asset-request errors occurred. The isolated fixture made no
provider or generation calls.

| Renderer evidence | Room capture · SHA-256 | Focused capture · SHA-256 |
| --- | --- | --- |
| Idle | [room](asset-reviews/milestone5-olive-idle-room.png) · `e7f64d69b7401f51efcfeec47a128989e33773e4fe5b642736f905260b266914` | [focused](asset-reviews/milestone5-olive-idle-character-scale.png) · `8be7fff18354e7c57ab3e5c4f2ff12b15a22873e44dde3f9758584f6f4bb8e5a` |
| Transit left | [room](asset-reviews/milestone5-olive-left-room.png) · `a44c0a79360609c803c2aa17e32feb346c9c8a2c898ae005ef27151ad5045e43` | [focused](asset-reviews/milestone5-olive-left-character-scale.png) · `8a8c75c2e305deb233c7a01510a992bc8ea17b84858353b538948495fb752f9d` |
| Transit right | [room](asset-reviews/milestone5-olive-right-room.png) · `68fd995cd178b644424a40245c4adda6cb84bf35e96dd1c9e4494dc1e3409dd7` | [focused](asset-reviews/milestone5-olive-right-character-scale.png) · `44a69c22c74d34867e0b2b30bf8174f4cde83d447b1d68fdfd75a04067d8d7a9` |
| Transit away | [room](asset-reviews/milestone5-olive-away-room.png) · `6f31b6f042b667f597520ee29c818e34251bdef22e051d75094d938c63afe849` | [focused](asset-reviews/milestone5-olive-away-character-scale.png) · `3632705cf5aec2bcef7eed5750fd2bdb962796351650545c9ab593539c230746` |
| Work | [room](asset-reviews/milestone5-olive-working-room.png) · `b3b0dcda5851ce089a7ca959d37b2115b20844acb7c0cd302833c6220e50c175` | [focused](asset-reviews/milestone5-olive-working-character-scale.png) · `a9a9522aa2d8bd2f87fd406d8dca6bebe29bdc294ace76cb0013438d041e1c60` |
| Unsupported action | [room](asset-reviews/milestone5-olive-unsupported-action-room.png) · `d77fa195de21389b00e75735af93926df88d29e2a9065cfc4d4f62eb8549c1f4` | [focused](asset-reviews/milestone5-olive-unsupported-action-character-scale.png) · `8bb24cbd23f3c3909cde4c1a677bc81b7fd792c6a4c913ce1958fedf59b2c141` |

## Milestone 10 workstation composition, 2026-12-22 UTC

The Office reuses approved `studio-oak-desk-review-02` (80 x 70, anchor
[40,54]) and `studio-task-chair-review-01` (80 x 80, anchor [39,75]).
The 48 x 48 `modern-sleek-monitor-01` (anchor [24,46]) is scene-eligible but
its manifest status remains **proposed**, not approved. Desk and chair are
fitted to legacy visible heights; the monitor uses its authored anchor and
the workstation's screen layer. No pixels, anchors, monitor dimensions or
asset statuses changed.

An isolated Chromium review used `/workbench`'s Room layout and a temporary
fixture invoking the actual `createWorld` live renderer with Copper, Mint,
Lilac and standing-only Rose at the first four real workstation destinations.
At normal zoom the three authored working clips each displayed their embedded
chair **and** a separate chair to the right. The renderer now suppresses only
the separate visual chair for these known loaded working clips at their own
desk; the separate interaction target is unchanged. The chair returns for
idle, transit, unsupported poses, unloaded art and standing-only appearances.
The idle capture also shows the remaining gap: the standing fallback does not
sit on the separate chair. This is intentional coverage, not new seated art.
The monitor reads above the desk in the sampled view, but this is not a
certification of every facing, room, lighting or screen-occlusion combination.

The 1600 x 1000 captures below use neutral noon and the normal room camera or
the built-in agent focus; the workbench capture is 1176 x 643. They show
rendered composition, not native-pixel asset approval. The clean review runs
reported no page, console-error or HTTP errors. Software WebGL emitted GPU
stall performance warnings. No provider, generation or paid art call was made.

| Renderer evidence | SHA-256 |
| --- | --- |
| [Workbench room](asset-reviews/milestone10-workbench.png) | `9b55526f7f4b53020d3014dbab56a36e6172901b30af2b986d0ea67b440faaf7` |
| [Room before](asset-reviews/milestone10-room-before.png) | `e249866f567a04a0744508e2467d7e2f0b765e353487df3ba7f1d9ab7cffe352` |
| [Focused before](asset-reviews/milestone10-focus-before.png) | `d29069d32965ec9bd532f4222b5c4254c5efa17627af3091abe74c1aa9d6a3b4` |
| [Room after](asset-reviews/milestone10-room-after.png) | `12605e9bd697253f7c541d83862fcbba245cd9bb2a7d4057b90894d51c8e6ee9` |
| [Focused after](asset-reviews/milestone10-focus-after.png) | `e4f0a844a42d811836b9ff058b34000fc315fce898f2308c4640c18a25fd4a61` |
| [Idle transition after](asset-reviews/milestone10-focus-idle-after.png) | `8de4ea0919f16e265d560d91bac6ada75ad16ade6e227f1680e8c4489ad2c307` |

## Milestone 12: room-scale handoff landmark

The approved 29 x 36 `team-handoff-board` was placed on the floor at
0.58 x 0.72 world units, where its Team update action was easily overlooked.
The Office placement now uses 1 x 1.24 units, preserves the asset's aspect
ratio, puts its [14,31] anchor at the floor contact plane, and scales its
footprint and inspect target. The placement and `open-team-update` action
remain room-authored; other rooms and the artwork are unchanged. The PNG hash
remains `089cc0df94082c0f4882526ff11ae9eda2b9f6821adf066b2c81ac9a9bbfa8b4`.

The following 1600 x 1000 Chromium captures show the actual `createWorld`
renderer at normal room zoom, neutral noon, with eight coworkers at real desk
destinations (Copper, Mint and Lilac working, Rose and four others idle).
In the final fixture, clicks near the top and bottom of the board both selected
its `open-team-update` inspect target. No page, console-error, sprite-loading
or HTTP errors were observed; this is not a review of every room or lighting
condition. No provider, art generation or paid call was made.

| Renderer evidence | SHA-256 |
| --- | --- |
| [Before](asset-reviews/milestone12-handoff-before.png) | `26096fd46f632bcb2b0945b96c97a6c7c4325020ce3fa80505be20505f318bc8` |
| [After](asset-reviews/milestone12-handoff-after.png) | `e9f869123ece2087caeb098a321683979b3ed9d08c9327304d0a27ed20fee3df` |

## Milestone 13: coworker shadow grounding, 2026-12-22 UTC

The Office coworker shadow plane used a fixed `y=0.095`, 0.03 world units
above the room's authored `floor.contactY` of `0.065`. It now shares that
room-specific contact plane. Sprite pixels, baked shadows, camera framing,
interaction targets and the single existing shadow plane are unchanged.

The isolated Chromium fixture rendered the actual `createWorld` live Office
with eight synthetic idle coworkers at workstation approaches and reduced
motion for repeatable comparison. Normal room captures are 1600 x 1000;
narrow responsive captures are 390 x 844. Clicking the projected first
coworker selected slot 0 before and after. No page, console or failed-request
errors were reported. A pixel diff of normal captures changed 3,286 pixels
within bounds (352,497)-(1247,590), with a maximum channel difference of 11.
Settled average draw time was 8.47 ms before / 7.45 ms after at normal size and
7.04 ms / 7.20 ms at narrow size (10 and 8 draws respectively; headless
Chromium, one run per state). No additional geometry or draw passes were added.
No provider calls, art generation or paid call; spend was $0.

| Renderer evidence | Dimensions | SHA-256 |
| --- | --- | --- |
| [Before, normal](asset-reviews/milestone13-before/room-normal.png) | 1600 x 1000 | `0989bdc5de7eaa4065228c16973bc48d5b9834288fd6ada4958f731e76424137` |
| [After, normal](asset-reviews/milestone13-after/room-normal.png) | 1600 x 1000 | `a6071493217326f76d9b5c24eef57fbeb95f5d767239d6ec42b04c8666288e83` |
| [Before, narrow](asset-reviews/milestone13-before/room-narrow.png) | 390 x 844 | `0dfd009a81073768b1637b23babee9ff63945a2341115ed288f1891ea98b529c` |
| [After, narrow](asset-reviews/milestone13-after/room-narrow.png) | 390 x 844 | `82f15d059d4a81c9c56a2c694f01d6536c5ea088b2b5048087dccffcace58833` |
