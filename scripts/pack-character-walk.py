#!/usr/bin/env python3
"""Pack PixelLab walking frames onto the approved 48px office character grid."""

import argparse
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public/assets/hd2d/happymachines-assets"
DIRECTIONS = ("east", "north", "west")
FRAME_SIZE = 48
FRAME_COUNT = 8


def colors_from_image(path):
    return {pixel[:3] for pixel in Image.open(path).convert("RGBA").getdata() if pixel[3]}


def palette_for(appearance_id):
    palette = colors_from_image(ASSETS / "candidates/characters/teammate-copper-cardigan-8dir-review-01.png")
    palette |= colors_from_image(ASSETS / "candidates/furniture/studio-file-cabinet-review-01.png")
    appearances = json.loads((ROOT / "agent-inc/game/characters/happymachines.coworker-appearances.json").read_text())
    appearance = next((item for item in appearances["appearances"] if item["id"] == appearance_id), None)
    if appearance is None:
        raise ValueError(f"Unknown coworker appearance: {appearance_id}")
    palette |= {tuple(bytes.fromhex(value[1:])) for value in appearance["palette"].values()}
    return sorted(palette)


def normalize_frame(path, palette):
    source = Image.open(path).convert("RGBA")
    width, height = source.size
    if width < FRAME_SIZE or height < FRAME_SIZE or (width - FRAME_SIZE) % 2 or (height - FRAME_SIZE) % 2:
        raise ValueError(f"{path}: canvas cannot be centered on a {FRAME_SIZE}x{FRAME_SIZE} frame")
    alpha = source.getchannel("A")
    if any(value not in (0, 255) for value in alpha.getdata()):
        raise ValueError(f"{path}: non-binary alpha")
    x, y = (width - FRAME_SIZE) // 2, (height - FRAME_SIZE) // 2
    bounds = alpha.getbbox()
    if bounds is None or bounds[0] < x or bounds[1] < y or bounds[2] > x + FRAME_SIZE or bounds[3] > y + FRAME_SIZE:
        raise ValueError(f"{path}: empty frame or crop would clip visible pixels")
    image = source.crop((x, y, x + FRAME_SIZE, y + FRAME_SIZE))
    pixels = image.load()
    visited = set()
    removed = 0
    for py in range(FRAME_SIZE):
        for px in range(FRAME_SIZE):
            if not pixels[px, py][3] or (px, py) in visited:
                continue
            component = {(px, py)}
            visited.add((px, py))
            stack = [(px, py)]
            while stack:
                cx, cy = stack.pop()
                for nx in range(max(0, cx - 1), min(FRAME_SIZE, cx + 2)):
                    for ny in range(max(0, cy - 1), min(FRAME_SIZE, cy + 2)):
                        if (nx, ny) not in visited and pixels[nx, ny][3]:
                            visited.add((nx, ny))
                            component.add((nx, ny))
                            stack.append((nx, ny))
            if len(component) <= 2:
                for point in component:
                    pixels[point] = (0, 0, 0, 0)
                removed += len(component)
    if image.getchannel("A").getbbox() is None:
        raise ValueError(f"{path}: frame is empty after removing isolated pixels")
    changed = 0
    for py in range(FRAME_SIZE):
        for px in range(FRAME_SIZE):
            r, g, b, alpha = pixels[px, py]
            if not alpha:
                pixels[px, py] = (0, 0, 0, 0)
                continue
            color = min(palette, key=lambda c: ((c[0]-r)**2 + (c[1]-g)**2 + (c[2]-b)**2, c))
            changed += color != (r, g, b)
            pixels[px, py] = (*color, 255)
    return image, source.size, changed, removed


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="directory with east, north, and west frame directories")
    parser.add_argument("output", type=Path)
    parser.add_argument("--appearance-id", required=True)
    args = parser.parse_args()
    palette = palette_for(args.appearance_id)
    sheet = Image.new("RGBA", (FRAME_SIZE * FRAME_COUNT, FRAME_SIZE * len(DIRECTIONS)))
    sizes = set()
    changed = removed = 0
    for row, direction in enumerate(DIRECTIONS):
        paths = sorted((args.source / direction).glob("frame_*.png"))
        if [path.name for path in paths] != [f"frame_{i:03}.png" for i in range(FRAME_COUNT)]:
            raise ValueError(f"{direction}: expected exactly {FRAME_COUNT} sequential frames")
        for column, path in enumerate(paths):
            image, source_size, snapped, isolated = normalize_frame(path, palette)
            sizes.add(source_size)
            changed += snapped
            removed += isolated
            sheet.paste(image, (column * FRAME_SIZE, row * FRAME_SIZE))
    if len(sizes) != 1:
        raise ValueError(f"Walking frame canvases differ: {sorted(sizes)}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as output:
        sheet.save(output, format="PNG")
    print(f"Packed {len(DIRECTIONS)} directions x {FRAME_COUNT} frames; source={sizes.pop()}; "
          f"palette={len(palette)} colors, snapped={changed}, removed={removed}, off-palette=0.")


if __name__ == "__main__":
    main()
