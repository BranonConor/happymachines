#!/usr/bin/env python3
"""Pack PixelLab typing frames beside approved standing views without resampling."""

import argparse
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public/assets/hd2d/happymachines-assets"
APPEARANCE_PACK = ROOT / "agent-inc/game/characters/happymachines.coworker-appearances.json"
STANDING_ASSETS = {
    "happymachines.coworker.mint": "teammate-mint-cardigan-8dir-review-01",
    "happymachines.coworker.lilac": "teammate-lilac-cardigan-8dir-review-01",
}
WORK_ROWS = {"east": 2, "north": 3, "west": 4}
FRAME_SIZE = (48, 48)
SHEET_SIZE = (192, 240)
# PixelLab's Lilac hair ramp differs from the approved appearance palette.
LILAC_HEAD_REMAP = {
    (101, 54, 71): (101, 81, 106),
    (105, 55, 73): (101, 81, 106),
    (110, 58, 76): (101, 81, 106),
    (154, 92, 104): (158, 120, 135),
    (144, 84, 97): (158, 120, 135),
}
LILAC_HEAD_HEIGHT = 24


def colors_from_image(path):
    image = Image.open(path).convert("RGBA")
    return {pixel[:3] for pixel in image.getdata() if pixel[3]}


def approved_palette(appearance_id):
    manifest = json.loads((ASSETS / "manifest.json").read_text())
    asset_files = {asset["id"]: asset["file"] for asset in manifest["assets"]}
    palette = set()
    for asset_id in ("teammate-copper-cardigan-8dir-review-01", "studio-file-cabinet-review-01",
                     STANDING_ASSETS[appearance_id]):
        palette |= colors_from_image(ASSETS / asset_files[asset_id])
    pack = json.loads(APPEARANCE_PACK.read_text())
    appearance = next((item for item in pack["appearances"] if item["id"] == appearance_id), None)
    if appearance is None:
        raise ValueError(f"Unknown coworker appearance: {appearance_id}")
    palette |= {tuple(bytes.fromhex(value[1:])) for value in appearance["palette"].values()}
    return sorted(palette)


def remove_alpha_islands(image):
    pixels = image.load()
    visited = set()
    removed = 0
    for y in range(image.height):
        for x in range(image.width):
            if not pixels[x, y][3] or (x, y) in visited:
                continue
            component = {(x, y)}
            visited.add((x, y))
            stack = [(x, y)]
            while stack:
                px, py = stack.pop()
                for nx in range(max(0, px - 1), min(image.width, px + 2)):
                    for ny in range(max(0, py - 1), min(image.height, py + 2)):
                        if (nx, ny) not in visited and pixels[nx, ny][3]:
                            visited.add((nx, ny))
                            component.add((nx, ny))
                            stack.append((nx, ny))
            if len(component) <= 2:
                for point in component:
                    pixels[point] = (0, 0, 0, 0)
                removed += len(component)
    return removed


def snap_frame(path, palette, appearance_id, correction_path=None, correction_height=0):
    image = Image.open(path).convert("RGBA")
    if image.size != FRAME_SIZE:
        raise ValueError(f"{path}: expected 48x48, got {image.width}x{image.height}")
    if any(alpha not in (0, 255) for _, _, _, alpha in image.getdata()):
        raise ValueError(f"{path}: alpha must be binary")
    if correction_path is not None:
        correction = Image.open(correction_path).convert("RGBA")
        if correction.size != FRAME_SIZE:
            raise ValueError(f"{correction_path}: expected 48x48, got {correction.width}x{correction.height}")
        if not 1 <= correction_height < FRAME_SIZE[1]:
            raise ValueError("--appearance-correction-height must be between 1 and 47.")
        if any(alpha not in (0, 255) for _, _, _, alpha in correction.getdata()):
            raise ValueError(f"{correction_path}: alpha must be binary")
        image.paste(correction.crop((0, 0, FRAME_SIZE[0], correction_height)), (0, 0))
    removed = remove_alpha_islands(image)
    pixels = image.load()
    changed = 0
    for y in range(image.height):
        for x in range(image.width):
            red, green, blue, alpha = pixels[x, y]
            if not alpha:
                pixels[x, y] = (0, 0, 0, 0)
                continue
            lilac_hair = LILAC_HEAD_REMAP.get((red, green, blue)) \
                if appearance_id == "happymachines.coworker.lilac" and y < LILAC_HEAD_HEIGHT else None
            nearest = lilac_hair or min(palette, key=lambda color: (
                (color[0] - red) ** 2 + (color[1] - green) ** 2 + (color[2] - blue) ** 2,
                color,
            ))
            changed += nearest != (red, green, blue)
            pixels[x, y] = (*nearest, 255)
    return image, changed, removed


def frame_anchor(image):
    alpha = image.getchannel("A")
    bounds = alpha.getbbox()
    if bounds is None:
        raise ValueError("A work frame is fully transparent.")
    right, bottom = bounds[2] - 1, bounds[3] - 1
    bottom_pixels = [x for x in range(image.width) if alpha.getpixel((x, bottom))]
    return (sum(bottom_pixels) / len(bottom_pixels), bottom) if bottom_pixels else (right / 2, bottom)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--appearance-id", required=True, choices=sorted(STANDING_ASSETS))
    parser.add_argument("--frames", type=Path, required=True,
                        help="Directory with east/north/west/frame_000.png through frame_003.png")
    parser.add_argument("--output", type=Path, required=True, help="New packed PNG; existing files are never overwritten")
    parser.add_argument("--preview-direction", choices=sorted(WORK_ROWS),
                        help="Pack only this facing into its production row for an isolated scene review")
    parser.add_argument("--appearance-correction-frames", type=Path,
                        help="Optional directory with corrected head bands for selected directions")
    parser.add_argument("--appearance-correction-height", type=int, default=0,
                        help="Rows to copy from each matching correction frame before palette snapping")
    args = parser.parse_args()
    if args.appearance_correction_frames and not 1 <= args.appearance_correction_height < FRAME_SIZE[1]:
        raise ValueError("--appearance-correction-height must be between 1 and 47 when corrections are used.")
    if not args.appearance_correction_frames and args.appearance_correction_height:
        raise ValueError("--appearance-correction-height requires --appearance-correction-frames.")

    manifest = json.loads((ASSETS / "manifest.json").read_text())
    asset = next((item for item in manifest["assets"] if item["id"] == STANDING_ASSETS[args.appearance_id]), None)
    if asset is None:
        raise ValueError(f"Approved standing art is missing for {args.appearance_id}")
    standing_path = ASSETS / asset["file"]
    standing = Image.open(standing_path).convert("RGBA")
    if standing.size != (192, 96):
        raise ValueError(f"Approved standing sheet must be 192x96, got {standing.width}x{standing.height}")
    if asset.get("sceneEligible") is not True:
        raise ValueError(f"Standing asset {asset['id']} is not approved for scene use")

    palette = approved_palette(args.appearance_id)
    directions = [args.preview_direction] if args.preview_direction else ["east", "north", "west"]
    packed = Image.new("RGBA", SHEET_SIZE, (0, 0, 0, 0))
    packed.paste(standing, (0, 0))
    snapped = removed = 0
    frame_hashes = set()
    for direction in directions:
        paths = sorted((args.frames / direction).glob("frame_*.png"))
        if len(paths) != 4:
            raise ValueError(f"{direction}: expected exactly 4 frames, found {len(paths)}")
        correction_paths = sorted((args.appearance_correction_frames / direction).glob("frame_*.png")) \
            if args.appearance_correction_frames else []
        if correction_paths and len(correction_paths) != len(paths):
            raise ValueError(f"{direction}: expected {len(paths)} correction frames, found {len(correction_paths)}")
        anchors = []
        frames = []
        direction_hashes = set()
        for index, path in enumerate(paths):
            correction_path = correction_paths[index] if correction_paths else None
            frame, frame_snapped, frame_removed = snap_frame(path, palette, args.appearance_id, correction_path,
                                                               args.appearance_correction_height)
            snapped += frame_snapped
            removed += frame_removed
            anchors.append(frame_anchor(frame))
            frames.append(frame)
            frame_hash = frame.tobytes()
            direction_hashes.add(frame_hash)
            frame_hashes.add(frame_hash)
        if max(x for x, _ in anchors) - min(x for x, _ in anchors) > 1 or \
                max(y for _, y in anchors) - min(y for _, y in anchors) > 1:
            raise ValueError(f"{direction}: ground-contact anchor drifts across frames: {anchors}")
        if len(direction_hashes) < 2:
            raise ValueError(f"{direction}: work frames contain no visible motion.")
        row = WORK_ROWS[direction]
        for column, frame in enumerate(frames):
            packed.paste(frame, (column * FRAME_SIZE[0], row * FRAME_SIZE[1]))

    if len(frame_hashes) < 2:
        raise ValueError("The submitted work frames contain no visible motion.")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as output:
        packed.save(output, format="PNG")
    print(f"Packed {len(directions)} direction(s) for {args.appearance_id}: "
          f"{packed.width}x{packed.height}, 48x48 frames, {len(palette)} palette colors, "
          f"snapped={snapped}, removed alpha islands={removed}, off-palette=0.")


if __name__ == "__main__":
    main()
