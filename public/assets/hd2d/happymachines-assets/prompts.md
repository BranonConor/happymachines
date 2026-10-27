# Prompt set

Mode: built-in image_gen for both generative edits; no CLI/API fallback.

## Neutral master
Use case: lighting-weather. EDIT TARGET: the attached HAPPY>_*MACHINES ENVIRONMENT SPRITE SHEET. Create a neutral-lit production-oriented master candidate of THIS exact asset collection. Preserve original silhouettes, proportions, poses, palettes, branch arrangements, furniture geometry, decorative details, material shading and pixel clusters as closely as possible. No redesign, no added assets. Retain rich green/gold foliage and original colored pots, character designs, screens, desks and chairs. Remove external long floor cast shadows, golden sunlight spill, floor reflections, bloom, illumination halos and background edge contamination. Keep intentional intrinsic pixel shading/highlights. Flat solid dark charcoal background, distinct empty spacing around items. Maintain original category layout, all five floor plants and six desk plants, monitor fronts/backs, chairs, sofas, books, props, architecture and surfaces. Preserve separate shadow utilities category as explicitly labeled optional utilities, remove floor-lighting effects from every other category. Do not merge independent objects; separate desk/chair assets where feasible without inventing unseen parts. Crisp pixel-art style, no smoothing, no global repixelation or stylization. Match original 1536x1024 landscape proportions. This is a conservative lighting cleanup and spacing pass, not a new interpretation.

Input: original-north-star.png. transparent_background=false.

## Plant alternate
Use case: background-extraction. Edit target: this single floor plant crop from the HappyMachines master. Isolate ONLY this exact plant as one RGBA transparent PNG. Preserve its broad rounded foliage silhouette, asymmetrical branching, green and golden leaf clusters, brown exposed trunk and branches, cream square planter with dark soil and gray-blue base shading. Remove all dark background including gaps between branches and foliage, floor shadow, halo and stray pixels. Conservative crisp pixel-art edge cleanup. No redesign or new leaves. Same front-facing slightly elevated perspective and exact relative dimensions. Plant fully visible with small transparent margin, no text, no ground, no cast shadow, no outline added. Output a single asset, NOT a sprite sheet or comparison. Retain pixel clusters as closely as possible; no smooth painterly texture.

Input: 94 × 130 crop of neutral master, x=455 y=138. transparent_background=true.

This generated alternate was not selected because it changed the artwork. The main PNG instead uses the neutral crop at its original size and a deterministic background mask, preserving retained RGB values. Mask criteria in 8-bit RGB: r<49, g<54, b<57, 0<=g-r<12, 0<=b-r<17. Mask pixels become transparent. Eight-connected foreground components of <=2 pixels are removed. Remaining alpha is 255. No RGB repainting or resampling of the main asset.
