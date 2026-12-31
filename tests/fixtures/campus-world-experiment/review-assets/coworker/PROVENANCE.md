# Courtyard coworker — review candidate only

These are unchanged PixelLab outputs for **one** synthetic character. They are
not approved or registered in the production asset catalog and are used only by
the standalone world experiment. Do not assign them to real people.

Generated 2026-12-30; text-only, no reference images uploaded. Initial character:
`create_character`, v3, 48×48, low top-down, 8 directions, low detail, selective
outline, basic shading; character `6a0a3166-b568-4058-a0d4-98f10dd77cc5`,
group `b8a8998a-8d34-4733-b572-3a65b4be006b`, job
`0f265eeb-0750-49e5-b8e3-8ccc8150f9ff`, **2 generations**.

Prompt: “Original friendly tiny chibi office coworker, oversized round head and small simple body, short dark brown tousled hair, warm medium skin, expressive dot eyes, coral red jacket over cream shirt, dark trousers and brown shoes. Cute readable game sprite, chunky pixel clusters, selective dark brown outlines, restrained warm earthy colors, subtle simple shading. Neutral upright relaxed stance, full body isolated on transparent background.”

Walking: `animate_character`, PixMiniMax template `walking`, 8 frames in each
of 8 directions, group `5d4bf603-8438-45e4-8056-fb5f4b4a51d7`, **8 generations**.
Jobs by direction: south `1eb8b4a1-7585-4f56-afda-8b6614958f33`, south-east
`25c12e6a-b339-43e8-a4a5-9f1500b682fc`, east
`28ea4a43-dd8b-4f1b-8330-dec469f5f825`, north-east
`b062b84c-c2be-429d-901d-fe217f6cd01d`, north
`e61916bb-432c-4e0e-a503-4e9ba88568f7`, north-west
`571ac363-7089-454b-9fa5-1debf0848b63`, west
`f8b4557b-4cbf-41d7-8020-326a35d4d49f`, south-west
`bd1c35a6-49ca-481b-a6a0-80b4720cdda1`.

Seated state: `create_character_state`, source character above, state
`71acf4be-a639-4740-8b6f-5e0a3ecb5632`, job
`ce98cb62-f726-4b34-a37e-7b2332c22131`, source palette retained,
8 rotations, **10 generations**. Prompt: “Same coworker seated upright on an invisible chair, knees bent, both forearms extended forward at desk height as if typing, full body isolated with transparent background. Keep the same clothes, hair and colors; no furniture or objects.”

Typing: `animate_character`, PixMiniMax, north-east direction, four generated
frames plus reference, group `e317c404-1292-4077-843b-5897fc8d7d16`, job
`0ebbdb05-8091-470a-9294-8deb1d307438`, **1 generation**. Prompt: “Seated upright, gently moving both hands in a small alternating typing motion while keeping the head and body steady.”

Total **21 subscription generations**, no additional USD credits. PixelLab's
[terms](https://www.pixellab.ai/termsofservice), checked 2026-12-30, say the
user retains output ownership and may use, modify and distribute it, except
to train other models without permission; third-party rights remain the user's
responsibility. This is not a legal opinion or a production approval.

The original unmodified export is retained in session storage; its SHA-256 is
`47387645ade65dae067d403d64c003dbe7fd655a334fcc3d6d0a1c97d0736d23`.
`metadata.json` SHA-256:
`bc97285cac33ea1b78493bb4f7d0cd43d9476bb3eb93e19d3f74f91a93098e30`.
`SHA256SUMS` records every original PNG. There are 16 48×48 rotations and
69 64×64 animation frames; all 85 have binary alpha and nonempty bounds.
For this review the renderer anchors the 64×64 frames at (32,54), without
resizing their pixels. The same 1.32×1.68 world-unit billboard and anchor are
used across frames. No palette snapping, lint, production density or comprehensive
frame-by-frame visual approval has been performed; regenerated animation frames
can shift or change features. Typing is only generated for north-east relative
to the fixed camera and may be obscured by desks/chairs at some angles.
