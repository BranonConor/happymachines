# Milestone 14: renderer preview clock

The room workbench passed its displayed clock time directly as simulation
time, but the renderer adds the room's `clockOffset`. In HappyMachines Office
that offset is 0.35 days: the displayed 09:00 and 18:00 previews actually
sampled 17:24 and 02:24. The preview now converts clock time to simulation time
using the same helper as the live scene initialization. This changes neither
the authored lighting nor the live office clock. No assets, effects, geometry,
render passes, or depth-focus settings were added.

## Renderer evidence

Captured the actual `createWorld` live-office workbench preview, with no agents
in the preview, on an isolated local server. Headless Chrome, device scale 1;
desktop viewport 1440 x 900, narrow viewport 700 x 900. Screenshots are canvas
crops: desktop 992 x 523 pixels, narrow 650 x 523 pixels. Desktop used normal
motion; narrow used `prefers-reduced-motion: reduce`. The narrow preview crops
the outer room edges at this existing framing. Times below are slider labels.
Animation and GPU differences can change screenshot hashes between runs.

| View | Before SHA-256 | After SHA-256 |
| --- | --- | --- |
| [Desktop 09:00](milestone14-after-desktop-morning.png) | `fc4a54e8f341f24eeaaa37f839dd23326f04166d21ffc0e0fcf4b0badcd3cf87` | `898491b125d1efc8648095c1852313555ab9fa70e2d6759f5e4ba1899bbafe6c` |
| [Desktop 18:00](milestone14-after-desktop-evening.png) | `30eddf513a6517f38d23759fdf873a229e68386f1c5fd76960c70f393817a033` | `122da95f3102c0e1f1547a3de2587553c4731377dd7ef74a49b02d8cc586a202` |
| [Narrow 09:00](milestone14-after-narrow-morning.png) | `9787e69f6e2a76a783b2a2cb7023e7b8860c2f0531b57a89267fb029eea6c826` | `f034db11321deb0596dd181b028000daa9cbb286ad4bf3fbe40392318c53db9e` |
| [Narrow 18:00](milestone14-after-narrow-evening.png) | `674eea9a83f674bead99391bf3f9f425baa2bbc3114c9865206303f78ed2c874` | `251e09c012a738e828b77c6869a88f52cc29f7ef781b23c55db4dcf4c913c69f` |

Before images use the corresponding `milestone14-before-...` filenames.
The corrected morning is brighter and the corrected evening warmer than their
mislabelled predecessors. Keyboard time selection and wheel zoom worked; the
canvas accepted a click without error. No page or asset HTTP errors were
observed in the final captures. This did not exercise an occupied agent or a
live provider. Existing reduced-motion character-frame tests also passed.

## Bounded performance observation

For each view, three successive samples of 30 `requestAnimationFrame` callbacks
were taken after the scene settled. Before: desktop 09:00 495.8/499.5/502.1 ms,
18:00 493.5/498.0/502.5 ms; narrow 09:00 492.8/500.3/500.9 ms,
18:00 491.3/499.9/499.7 ms. After: desktop 09:00 496.4/500.3/499.7 ms,
18:00 493.8/499.9/499.2 ms; narrow 09:00 498.5/499.8/502.8 ms,
18:00 498.0/501.9/500.0 ms. These are display-paced callback intervals, not GPU
timings or a benchmark; they support no speedup claim. The change adds no render
pass. No new depth-of-field or atmospheric effect was justified by this check.
