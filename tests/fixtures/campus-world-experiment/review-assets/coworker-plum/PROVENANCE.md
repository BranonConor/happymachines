# coworker-plum — review candidate only

One synthetic character for the standalone campus. Not approved, not registered
in the production catalog, and not to be assigned to a real person.

Generated with PixelLab on 2026-12-30, text only, no reference images.

- Base: `create_character`, v3, 48×48, low top-down, 8 directions, low detail,
  selective outline, basic shading. Character `8b46307b-1682-469e-aeb6-5921d0e6d38f`, group
  `41097d3b-4eeb-4c69-89fd-5c75c8c3f64e`, job `3b31d2bf-fb69-4005-8ee7-9015595656c1`.
- Prompt: “Original friendly tiny chibi office coworker woman, oversized round head and small simple body, black hair tied in a high round bun on top of the head, warm tan skin, expressive dot eyes, plum purple knit sweater, light sand beige trousers and dark gray shoes. Cute readable game sprite, chunky pixel clusters, selective dark brown outlines, restrained warm earthy colors, subtle simple shading. Neutral upright relaxed stance, full body isolated on transparent background.”
- Walk: `animate_character`, pixminimax `walking` template, 8 frames × 8
  directions, group `732db22b-8875-462d-9e0e-b9f2392761f3`. Jobs: south `fa7693b9-4962-4b7f-a020-6aac25b78268`, south-east `83fe8f9e-0bbf-4aac-a9a0-95907e1aab4e`, east `08035166-6725-4ffc-bad5-5c6a62d4ef14`, north-east `e1811101-0cb6-4208-a2f4-b4babf45d1cd`, north `e988f11d-d553-482c-9951-193cd0301633`, north-west `7daa6f29-f54b-40d0-8d67-5b5d126e9561`, west `c982a838-966c-42eb-aa56-bcfa9278be9a`, south-west `7e585c23-aab2-4c94-9c5b-667edd775537`.
- Seated state: `create_character_state`, source palette, state `a733c53c-89bd-4d56-a8c1-41b9573a84b3`.
  Prompt: “Same coworker seated upright on an invisible chair, knees bent, both forearms extended forward at desk height as if typing, full body isolated with transparent background. Keep the same clothes, hair and colors; no furniture or objects.”
- Typing: pixminimax, north-east, 4 frames plus reference, group
  `18005ecc-9a62-4140-bdf2-da9d1a1a291b`, job `ccd50e1d-8c19-45d2-8e38-a34cda4339c9`. Prompt: “Seated upright, gently moving both hands in a small alternating typing motion while keeping the head and body steady.”



Spend: 2 base + 8 walk + 10 seated state + 2 typing = 22 subscription generations; no USD credits.

Seated-state job IDs across all three characters (the job-to-character mapping
was not captured): `2facd114-2744-4b35-ba8e-8b74918083dd`,
`0e03e4d4-d160-4b74-bc09-45617f54fadd`, `50f2b3da-80cf-4783-bb8e-ace8009fd5ba`.

Post-processing (`node art-src/campus-characters.normalize.mjs`): Walk 68x68 cropped to 64x64 at source (2,3); idle rotations shifted up 1px.
The unmodified export is `art-src/campus-characters-raw/coworker-plum.zip`, SHA-256
`12576c7026813dfc2427560f8942afc4da9a2f731919dca869af1c4a104f3960`. `metadata.json` is PixelLab's original and describes pre-normalization
files. `SHA256SUMS` records the normalized PNGs.

PixelLab's [terms](https://www.pixellab.ai/termsofservice) §3.3, checked
2026-12-30: the user retains ownership of outputs and may use, modify and
distribute them, except to train other models without permission; third-party
rights remain the user's responsibility. Not a legal opinion or approval.
