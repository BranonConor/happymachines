# Campus materials — review candidates only

Generated 2026-12-30 with PixelLab `create_texture`, 32×32, text-only; no
reference image was uploaded. Each completed job cost 10 subscription
generations, for **30 subscription generations and $0 additional USD**.
The images are unchanged exports, used only in the standalone fixture.
They are not approved or registered in the production asset catalog.

| File | Job | Gallery asset | SHA-256 |
|---|---|---|---|
| `earth-rock.png` | `c7b5c2d6-bed3-4b84-af6a-22c8344135e1` | `284ccd3f-2a4c-4664-85ec-669d24729c05` | `e618f387ebf03adee8c1332c30b9c80973173eb00aeed9b03993492ff5b67877` |
| `timber.png` | `0bfefec0-26ad-4fec-9753-5fe6b6a30f4b` | `0e2d092a-02d3-4846-af35-8c7fe4fb70b6` | `40e33e7001fcdaba2532451a29f198173e81efdb200046cc1760c1fa82fa25d8` |
| `limestone.png` | `f0bfc6a1-c131-4297-bb0a-a207336855f6` | `2cd3e30a-3d3e-4463-a42e-386788f6e5ea` | `40c86e673f5f07fc7aad2c3b918b7c9bbf4d78e34c7d7f66fd67b5d53adc6639` |

Exact prompts:

- Rock, max 16 colors: “Seamless original weathered earthy brown and warm grey rock for the side of a floating garden island, low-contrast broad rock clusters and subtle moss, simple chunky pixel art, neutral diffuse light, no cast shadows, no highlights, no objects, consistent density, repeat in both directions.”
- Timber, max 12 colors: “Seamless original warm oak timber plank material for a small cozy office, muted honey brown with gentle thin dark joins, clean broad restrained pixel clusters, 3D diffuse albedo, no directional lighting, no objects, no cast shadows, repeat in both directions.”
- Limestone, max 12 colors: “Seamless original pale warm limestone block and plaster surface for a cozy small garden office, subdued cream beige and muted grey, gentle irregular masonry with sparse joints, simple chunky pixel art, neutral albedo, no directional lighting, no objects, repeat in both directions.”

PixelLab's [terms](https://www.pixellab.ai/termsofservice), checked
2026-12-30, state that users retain output ownership and may use, modify and
distribute output except to train other models without permission; third-party
rights remain the user's responsibility. This is not a legal opinion.
The tile edges, palette match and world pixel density have not received
production approval or comprehensive quantitative QA.

Cloud pixels are authored separately in `art-src/campus-world-cloud.px.js`
with pxl commit `c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`.

## Organic edge study, 2026-12-30

Two further text-only PixelLab jobs consumed **11 subscription generations,
$0 additional USD**. Unchanged exports, review only:

| File | Method / job | Gallery asset | SHA-256 |
|---|---|---|---|
| `root-moss.png` | `create_image_pixflux`, `c1f44164-b10d-43c0-971f-94fee6b47b37`, 64×64, side, transparent, low detail, selective outline, basic shading; 1 generation | `244c894f-846f-5d8d-b68f-eb9446447519` | `92ff8d5fc7942e3f0a0045a282df0bdccd03733893c8c9962cfb09edab68cba6` |
| `cliff-earth.png` | `create_texture`, `fef2de0f-71db-40f5-a760-778f11372c97`, 32×32, max 12 colors; 10 generations | `3147871b-4fd7-4e0b-9e39-08fc5670b4f5` | `2383d8bd7e0fabc4f55ad9b5921dc49995b3f2be3a01c8ce2f26298c978820f9` |

Root prompt: “Original pixel art isolated small clump of green moss, trailing roots and tiny fern tendrils growing from a jagged rocky ledge, front side view, transparent background, organic asymmetrical shape, no ground plane, no landscape, subdued olive and forest greens with earthy brown roots, chunky crisp pixels, neutral soft lighting, no glow or cast shadow.”

Cliff prompt: “Seamless natural weathered rocky earth cliff surface, irregular angular mineral flecks and broken strata, warm grey brown muted olive earthy shades, not stones, not bricks, not masonry, no ordered pattern or regular joints, low contrast subtle chunky pixel art, diffuse albedo, no lighting, no objects, repeat in both directions.”

The existing PixelLab terms above apply; no private references were uploaded.
Edge clumps are planar decorations on two faces, not a bespoke 3D root mesh.

## Hanging vine replacements, 2026-12-30

Three original review-only static vine sprites are reproducibly authored in
`art-src/campus-world-vines.px.js` with pxl MIT-licensed commit
`c1bea5c20e8ed6c0dadaf59a9a1dee3797afce8e`; colors derive from the existing
campus plant palette. The source SHA-256 is
`319e5c54eb695dbfe5b6955fb681c8847f387a63f33cf0e1b65c38ab2c368424`.
No generation service or USD spend was used. The sprites are built locally
for this standalone fixture and are not production-approved.

| Generated 48×96 PNG | SHA-256 |
|---|---|
| `campus-vines-a.png` | `f3904a01c39a945fb826593113af81d7e19edfb8bf99559478ff58ce18bf9ce2` |
| `campus-vines-b.png` | `ff0a1710f406f3f4afc783bffe517d43c610d500deb6992ee90d3a26151071ff` |
| `campus-vines-c.png` | `7056d19e5ab55a8e51208d0c53528591c1a33a8c8e8428741042516edeb507ec` |

`pxl lint` reported zero findings for all three. Their planar placement is an
approximation; the foliage is not simulated or dynamically attached to rock.

## Vine refinement, 2026-12-30

The `a2`, `b2`, and `c2` 48×96 candidates supersede the earlier fixture
variants visually, without changing their historical commit or approving
either version. They use the same pxl revision and local palette, with darker
outlines and finer leaves. The revised source SHA-256 is
`b955759e08995ba9c950ef610fcb95fd2f577388e4404a17082d97ae940fc9aa`.
No generation service or USD spend was used. `pxl lint` reports zero findings.

| Generated PNG | SHA-256 |
|---|---|
| `campus-vines-a2.png` | `df17b73e919c22409b31a45a3d0aa81dc260f7ebd4d17d0bee8b9d5de79485e8` |
| `campus-vines-b2.png` | `d8595aff07757d46878e5a4fab85ad5e085fbc85f41998a7e372b5b50cb12a16` |
| `campus-vines-c2.png` | `2a64bdec8dd9a760210d5acf69617f5c7efa2bada179bc4824ea66e2a70ea60d` |

These are fixture-only review candidates, not production-approved assets.
