# Extraction process

Inputs are the existing neutral master and previous plant extracts. No new image generation, RGB repainting or resampling was applied in this extraction batch. Previously approved plant PNGs remain unchanged.

Most new objects use a border-connected background flood mask: r<49, g<54, b<57, 0<=g-r<12, 0<=b-r<17 in 8-bit RGB. Interior opaque details are preserved rather than globally keying every dark pixel. Character background classification additionally requires r>=23 and b-g<7, protecting dark/blue hair.

Eight-connected alpha components of at most two pixels are removed. Character border fragments under 100 pixels are excluded. The green sofa, planted side table, and shadow utilities retain their largest connected component to reject neighboring fragments. The cabinet crop explicitly excludes neighboring window pixels above y=266 at x>=1340. Reception crop excludes the separately extracted framed artwork at x=1127..1175 above y=700.

Shadow silhouettes use r<22, g<27, b<31, b>=r. These binary silhouettes preserve source RGB and need renderer opacity. Texture samples use opaque rectangle crops. Native crop sizes and coordinates are in manifest.json. All masks are conservative review candidates; ambiguous edges may retain source background tones.

Contact sheets and coverage overlays are review derivatives; they do not alter the source sprites. The atlas uses 4px transparent gutters, no extrusion, and preserves visible RGBA at native scale.
