# coworker-teal — review candidate only

One synthetic character for the standalone campus. Not approved, not registered
in the production catalog, and not to be assigned to a real person.

Generated with PixelLab on 2026-12-30, text only, no reference images.

- Base: `create_character`, v3, 48×48, low top-down, 8 directions, low detail,
  selective outline, basic shading. Character `9bf842b6-6442-4901-bca3-bc0eab5d28b4`, group
  `2d5d2c13-6f5c-4805-bd95-e2277cbc1fa4`, job `cb984843-7b84-4fce-8925-33f27ee33763`.
- Prompt: “Original friendly tiny chibi office coworker man, oversized round head and small simple body, short black curly hair, deep brown skin, expressive dot eyes, muted teal hooded sweatshirt over cream shirt, charcoal trousers and white sneakers. Cute readable game sprite, chunky pixel clusters, selective dark brown outlines, restrained warm earthy colors, subtle simple shading. Neutral upright relaxed stance, full body isolated on transparent background.”
- Walk: `animate_character`, pixminimax `walking` template, 8 frames × 8
  directions, group `62b0339d-1779-4289-868d-c4147ef0bcf7`. Jobs: south `fb4fc27d-0a2b-4b50-abcb-fcb73e95743b`, south-east `472b9c85-74fb-48e2-b88a-427b255845ab`, east `93af7b55-dd84-4045-87fb-47d1fa30cdf6`, north-east `c6d72307-e191-4e79-9dea-cc0789fc4750`, north `73835525-e315-4f45-98b7-d3abd7a8a674`, north-west `a1458871-8eb7-4d9a-9795-0dd3af4a5b2e`, west `16b8046e-5c39-4f5e-959a-711089dc4c63`, south-west `f61bff25-e87e-4011-be49-cf5f4033dc7b`.
- Seated state: `create_character_state`, source palette, state `8ddc8a3b-7c45-47da-ab0d-cde5b55e143b`.
  Prompt: “Same coworker seated upright on an invisible chair, knees bent, both forearms extended forward at desk height as if typing, full body isolated with transparent background. Keep the same clothes, hair and colors; no furniture or objects.”
- Typing: pixminimax, north-east, 4 frames plus reference, group
  `feffddc1-f6da-48aa-b283-6e8554b77df0`, job `565aefed-2352-4289-81b2-06253a872a11`. Prompt: “Seated upright, gently moving both hands in a small alternating typing motion while keeping the head and body steady.”

South-east, south-west and north-east walk clips were regenerated once (`replace_existing`, subject description "a man wearing a teal hoodie, full-length long charcoal trousers covering his legs down to his ankles, and white sneakers") because the first pass turned trousers into shorts. Superseded jobs: 3019f8f9-9721-4a6c-a98f-47f66fd1c33b, 26ae88e1-97d3-4707-a3bf-a2258132f75b, 17a78a91-8fca-4444-b276-8f53bde5b2f0.

Spend: 2 base + 8 walk + 3 walk redo + 10 seated state + 1 typing = 24 subscription generations; no USD credits.

Seated-state job IDs across all three characters (the job-to-character mapping
was not captured): `2facd114-2744-4b35-ba8e-8b74918083dd`,
`0e03e4d4-d160-4b74-bc09-45617f54fadd`, `50f2b3da-80cf-4783-bb8e-ace8009fd5ba`.

Post-processing (`node art-src/campus-characters.normalize.mjs`): Walk and typing 68x68 cropped to 64x64 at source (2,3); idle rotations shifted up 1px; seated rotations 52x52 cropped to 48x48 at (2,3).
The unmodified export is `art-src/campus-characters-raw/coworker-teal.zip`, SHA-256
`e7239542af8c823a5b0c2c882280e5be96c36f56f23fd7b807fbe2003448b065`. `metadata.json` is PixelLab's original and describes pre-normalization
files. `SHA256SUMS` records the normalized PNGs.

PixelLab's [terms](https://www.pixellab.ai/termsofservice) §3.3, checked
2026-12-30: the user retains ownership of outputs and may use, modify and
distribute them, except to train other models without permission; third-party
rights remain the user's responsibility. Not a legal opinion or approval.
