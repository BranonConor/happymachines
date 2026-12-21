#!/usr/bin/env python3
"""Pack eight PixelLab rotations without resampling on the approved office palette."""

import argparse
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public/assets/hd2d/happymachines-assets"
DIRECTIONS = ("south", "east", "north", "west", "south-east", "north-east", "north-west", "south-west")
DEFAULT_APPEARANCE_ID = "happymachines.coworker.mint"


def colors_from_image(path):
    image = Image.open(path).convert("RGBA")
    return {pixel[:3] for pixel in image.getdata() if pixel[3]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="directory containing the eight original 48x48 rotations")
    parser.add_argument("output", type=Path, help="output PNG")
    parser.add_argument("--appearance-id", default=DEFAULT_APPEARANCE_ID,
                        help="canonical coworker appearance whose palette should be included")
    parser.add_argument("--align-ground-contact", action="store_true",
                        help="shift each frame down so its lowest visible pixel meets the bottom row")
    args = parser.parse_args()

    palette = colors_from_image(ASSETS / "candidates/characters/teammate-copper-cardigan-8dir-review-01.png")
    palette |= colors_from_image(ASSETS / "candidates/furniture/studio-file-cabinet-review-01.png")
    appearances = json.loads((ROOT / "agent-inc/game/characters/happymachines.coworker-appearances.json").read_text())
    appearance = next((item for item in appearances["appearances"] if item["id"] == args.appearance_id), None)
    if appearance is None:
        raise ValueError(f"Unknown coworker appearance: {args.appearance_id}")
    palette |= {tuple(bytes.fromhex(value[1:])) for value in appearance["palette"].values()}
    palette = sorted(palette)

    sheet = Image.new("RGBA", (192, 96))
    changed = 0
    removed = 0
    ground_shifts = []
    for index, direction in enumerate(DIRECTIONS):
        image = Image.open(args.source / f"{direction}.png").convert("RGBA")
        if image.size != (48, 48):
            raise ValueError(f"{direction}: expected 48x48, got {image.size}")
        pixels = image.load()
        visited = set()
        for y in range(48):
            for x in range(48):
                if pixels[x, y][3] not in (0, 255):
                    raise ValueError(f"{direction}: non-binary alpha at {x},{y}")
                if not pixels[x, y][3] or (x, y) in visited:
                    continue
                component = {(x, y)}
                visited.add((x, y))
                stack = [(x, y)]
                while stack:
                    px, py = stack.pop()
                    for nx in range(max(0, px - 1), min(48, px + 2)):
                        for ny in range(max(0, py - 1), min(48, py + 2)):
                            if (nx, ny) not in visited and pixels[nx, ny][3]:
                                visited.add((nx, ny))
                                component.add((nx, ny))
                                stack.append((nx, ny))
                if len(component) <= 2:
                    for point in component:
                        pixels[point] = (0, 0, 0, 0)
                    removed += len(component)
        for y in range(48):
            for x in range(48):
                r, g, b, alpha = pixels[x, y]
                if not alpha:
                    pixels[x, y] = (0, 0, 0, 0)
                    continue
                nearest = min(palette, key=lambda color: ((color[0] - r) ** 2 + (color[1] - g) ** 2 + (color[2] - b) ** 2, color))
                changed += nearest != (r, g, b)
                pixels[x, y] = (*nearest, 255)
        shift = 0
        if args.align_ground_contact:
            opaque_rows = [y for y in range(48) for x in range(48) if pixels[x, y][3]]
            if not opaque_rows:
                raise ValueError(f"{direction}: cannot align an empty character frame")
            shift = 47 - max(opaque_rows)
            if shift:
                aligned = Image.new("RGBA", image.size)
                aligned.paste(image, (0, shift))
                image = aligned
        ground_shifts.append(shift)
        sheet.paste(image, ((index % 4) * 48, (index // 4) * 48))

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as output:
        sheet.save(output, format="PNG")
    print(f"Packed {len(DIRECTIONS)} frames for {args.appearance_id}; palette={len(palette)} colors, "
          f"snapped={changed} pixels, removed={removed} isolated pixels, "
          f"ground-shifts={','.join(map(str, ground_shifts))}, off-palette=0.")


if __name__ == "__main__":
    main()
