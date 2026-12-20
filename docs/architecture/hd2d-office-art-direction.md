# HappyMachines office HD-2D art direction

This note turns the visual references shared by the product owner into rules for our own office. The goal is a warm, dimensional pixel-art workspace whose scene makes agent activity enjoyable to follow. We can borrow rendering ideas, but the office layout, assets, colors, and characters remain HappyMachines originals.

## Visual rules

- Keep the office layout readable first. Desks, aisles, room boundaries, and interaction targets must remain easy to understand at the normal camera distance.
- Preserve the crisp pixel grid of sprites and authored textures. Use nearest-neighbor sampling and avoid arbitrary scaling that makes pixel sizes vary within a sprite.
- Let depth come from the room and lighting: a lightly angled camera, flat ground surfaces, upright camera-facing character and prop cards, and soft depth separation.
- Ground billboards with a silhouette-shaped shadow and a clear contact point. Light should add warmth to the floor and fixtures without repainting the carefully authored sprite colors.
- Keep glow and atmospheric effects faint. They should support the cozy office mood without blurring pixel edges or hiding interaction cues.
- Keep motion small and authored: idle movement can make the office feel alive, while reduced-motion settings and stable character silhouettes remain respected.
- Treat gameplay state and visuals as separate. The world reflects harness activity; navigation, animation, lighting, or a missing workstation must never block agent work.

## How we apply the HD-2D technique here

1. Keep the existing office map and 3D room renderer. Do not replace it with a new engine or copy another game's map.
2. Use billboard characters and selected freestanding props where their existing artwork supports it. Keep floors, rugs, paths, and other overhead surfaces flat.
3. Maintain a consistent art-pixel scale and nearest filtering across depth. If a perspective change makes pixels uneven, correct the projection or billboard scale rather than blurring the art.
4. Add lighting in layers: contact shadow first, then soft scene lighting, then only a restrained glow or atmosphere pass. Inspect each layer against the sharp baseline.
5. Extend the data-driven room and character recipes for new art, poses, lighting, and placements. Keep scene content independent from provider and orchestration code.
6. Validate at normal app size and at close inspection: sprites should stay crisp, shadows should sit under their owners, and agents and desks should stay legible.

The SpriteCook HD-2D guide is useful as a rendering reference for tilted-camera scenes, camera-facing billboards, fixed pixel scale, alpha-cutout shadows, and restrained lighting. Its exact camera values and Godot implementation are examples, not HappyMachines settings. Our renderer is Three.js and must keep its established coordinate system and pixel scale. The shared Stardew Valley mod and clip are mood and technique references only; recreate the dimensionality with our own office assets and composition.

## Current direction

The live office already uses Three.js and typed, versioned room content. Recent work added pixel-aware normal maps to coworkers and room billboards so lighting follows sprite surfaces without losing their pixel character. Build on that foundation in small steps: tune light and shadow consistency, then author a small set of original office props or character poses through the content pipeline. Keep the existing office scene as the fallback while any new visual layer is evaluated.

## References

- [HD-2D and 2.5D pixel art with billboard sprites, shadows and tilt-shift](https://www.spritecook.ai/blog/hd-2d-2-5d-pixel-art-billboard-sprites)
- [Shared Stardew Valley HD-2D mod reference](https://www.nexusmods.com/stardewvalley/mods/40775)
- [Shared Harris Caine clip](https://x.com/harriscainee/status/2130562396842492299?s=42)
