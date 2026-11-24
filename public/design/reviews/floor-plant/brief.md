# Floor plant candidate review

## Reference and status

- Selected reference: first plant from the left in the `PLANTS (FLOOR)` row.
- Original bundled sheet: `public/design/sprite-sheet-reference.png` (1536×1024).
- Crop: `public/design/reviews/floor-plant/reference-floor-plant-01.png`, source pixel bounds `[474, 130, 548, 265]` (left, top, right, bottom).
- North-star office screenshot: `public/design/reviews/floor-plant/north-star-office.png` (1823×863), supplied October 13, 2026. It is included in the workbench review and used to check the floor-plant silhouette and in-scene scale.
- The reference crop includes its original illustrated dark background and floor glow for visual comparison. The candidate sprite contains neither.

## Asset-specific art brief

- **Silhouette:** one narrow, stepped central trunk with asymmetrical branches and several overlapping crowns. Retain small negative spaces between leaf groups so the branching reads at normal office size.
- **View:** authored for the existing fixed office-facing cutout plane. Use the production `cutoutYaw`; do not add billboards or crossed cards.
- **Foliage:** clustered medium and small leaf masses, forest-green shadow edges, sage and olive midtones, sparse warm yellow highlights. Avoid a round monstera lobe and avoid an evenly dotted texture.
- **Planter:** complete cutout with dark stepped contour, broad cream rim, tapered warm-cream ceramic body, soil, and a small restrained front mark.
- **Pixel scale:** source is 96×112 pixels. Drawing helpers place deliberate 2×2 source-pixel clusters on an integer grid. At 1.52 world units tall, the nominal density is 0.01357 world units per source pixel. Review at native size and exact 4×/8× nearest enlargement.
- **Office size and pivot:** 1.52 world units tall at size 1.0; plane bottom is the floor-contact pivot (`y=0`). Existing production foliage is 1.22×1.22 units with a dimensional planter; the candidate is 1.303×1.52 units as one complete sprite.
- **Render:** sRGB CanvasTexture, nearest minification and magnification, mipmaps disabled, lit `MeshStandardMaterial`, alpha test 0.2, cutout casting and floor receiving shadows. Candidate only replaces the baseline when an explicit revision is requested.

## Revision records

`revisions.json` records stable IDs, source functions, dimensions, palette and render metadata. `baseline` remains the live production selection. `plant-floor-v01` remains opt-in and unapproved. The shared factory in `agent-inc/game/world.ts` mounts both revisions; the workbench review uses that same factory.

## North-star recheck and v02 correction

The supplied plant crop and previous v01 capture are kept at `reference-a-north-star-sprite.png` and `previous-b-v01.png`. The review workbench places A, B and C in matching 96×135 display frames on the same neutral backdrop, and shows the new candidate enlarged with nearest-neighbor sampling.

The comparison made clear that v01 had an overly narrow, irregular crown, a hidden trunk, noisy/olive foliage, and a rounded pot. v02 was built as two independent 96×135 layers: ten deliberately shaped, rounded foliage masses with a broad tapered crown; spreading, warm-brown branches; rich emerald values with sparse gold highlights concentrated at upper-left edges; and a squarish ivory planter with a dark lip and foot. `createFloorPlant` mounts the layers together only in the review fixture. v01 remains available for comparison, the production scene stays on `baseline`, and v02 remains unapproved.

## Known limitations before approval

The layered candidate uses front-facing planes, as the existing plant is designed for the fixed office camera. Its rear is not separately authored, and inspection orbit is intentionally not the acceptance view. The isolated stage matches the office camera angle/FOV, warm light source colors and intensities, ACES tone mapping/exposure, alpha handling, and VSM shadows; camera distance is shortened so the plant can be inspected. Its small floor receiver is a neutral comparison surface rather than a duplicate of the full office floor. The supplied scene image remains an in-context scale check; A/B/C sprite comparison uses the dedicated crop and previous-implementation capture.
