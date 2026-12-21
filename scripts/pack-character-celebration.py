#!/usr/bin/env python3
"""Pack 48px PixelLab celebration clips alongside their unchanged source frames."""

import argparse
import hashlib
import json
import runpy
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public/assets/hd2d/happymachines-assets"
STAGING = ROOT / ".local/art-staging"
FRAME_SIZE = (48, 48)
FRAMES_PER_DIRECTION = 5
LAYOUT = {
    "right": {"direction": "east", "row": 0, "source_column": 1},
    "away": {"direction": "north", "row": 1, "source_column": 2},
    "left": {"direction": "west", "row": 2, "source_column": 3},
}
SOURCE_ASSETS = {
    "happymachines.coworker.mint": "teammate-mint-work-typing-review-01",
    "happymachines.coworker.lilac": "teammate-lilac-work-typing-review-01",
}

work = runpy.run_path(str(ROOT / "scripts/pack-character-work.py"))
approved_palette = work["approved_palette"]
frame_anchor = work["frame_anchor"]
snap_frame = work["snap_frame"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--appearance-id", required=True, choices=sorted(SOURCE_ASSETS))
    for facing in LAYOUT:
        parser.add_argument(f"--{facing}-job", required=True, help=f"PixelLab job ID for {LAYOUT[facing]['direction']}")
    parser.add_argument("--output", type=Path, required=True, help="New packed PNG; existing files are never overwritten")
    args = parser.parse_args()

    manifest = json.loads((ASSETS / "manifest.json").read_text())
    asset_id = SOURCE_ASSETS[args.appearance_id]
    source_asset = next((asset for asset in manifest["assets"] if asset.get("id") == asset_id), None)
    if not source_asset or source_asset.get("sceneEligible") is not True:
        raise ValueError(f"Approved source sheet {asset_id} is missing or not scene-eligible.")
    if (source_asset.get("width"), source_asset.get("height")) != (192, 240) or \
            source_asset.get("frameGrid") != {"frameWidth": 48, "frameHeight": 48, "columns": 4, "rows": 5}:
        raise ValueError(f"Approved source sheet {asset_id} has an unexpected frame grid.")

    source_path = ASSETS / source_asset["file"]
    source = Image.open(source_path).convert("RGBA")
    if source.size != (192, 240):
        raise ValueError(f"Approved source sheet must be 192x240, got {source.width}x{source.height}.")
    palette = set(approved_palette(args.appearance_id))
    packed = Image.new("RGBA", (48 * FRAMES_PER_DIRECTION, 48 * len(LAYOUT)), (0, 0, 0, 0))
    totals = {"snapped": 0, "removed_alpha_islands": 0}
    report = {"appearance_id": args.appearance_id, "source_asset": asset_id,
              "source_sha256": source_asset["sha256"], "canvas": [packed.width, packed.height],
              "grid": {"frameWidth": 48, "frameHeight": 48, "columns": FRAMES_PER_DIRECTION, "rows": len(LAYOUT)},
              "palette_size": len(palette), "directions": {}}

    anchors = {}
    for facing, layout in LAYOUT.items():
        job_id = getattr(args, f"{facing}_job")
        input_path = STAGING / "character-celebration-inputs" / f"{args.appearance_id.rsplit('.', 1)[-1]}-{facing}.png"
        original = Image.open(input_path).convert("RGBA")
        source_cell = source.crop((layout["source_column"] * 48, 0,
                                   (layout["source_column"] + 1) * 48, 48))
        if original.size != FRAME_SIZE or original.tobytes() != source_cell.tobytes():
            raise ValueError(f"{facing}: prepared input does not match the unchanged approved source frame.")

        frames = []
        direction_anchors = []
        direction_report = {"direction": layout["direction"], "job_id": job_id, "frames": []}
        for index in range(FRAMES_PER_DIRECTION):
            path = STAGING / job_id / f"frame_{index:03d}.png"
            frame = Image.open(path).convert("RGBA")
            if frame.size != FRAME_SIZE:
                raise ValueError(f"{path}: expected 48x48, got {frame.width}x{frame.height}.")
            if any(alpha not in (0, 255) for alpha in frame.getchannel("A").getdata()):
                raise ValueError(f"{path}: alpha must be binary.")
            if index == 0 and frame.tobytes() != original.tobytes():
                raise ValueError(f"{facing}: PixelLab frame 0 changed its source pose.")
            frame, changed, removed = snap_frame(path, palette, args.appearance_id)
            colors = {pixel[:3] for pixel in frame.getdata() if pixel[3]}
            if colors - palette:
                raise ValueError(f"{path}: palette snapping left off-palette pixels.")
            anchor = frame_anchor(frame)
            if anchor is None:
                raise ValueError(f"{path}: frame is fully transparent.")
            frames.append(frame)
            direction_anchors.append(anchor)
            totals["snapped"] += changed
            totals["removed_alpha_islands"] += removed
            direction_report["frames"].append({
                "index": index,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                "bounds": list(frame.getchannel("A").getbbox() or ()),
                "opaque_pixels": sum(alpha > 0 for alpha in frame.getchannel("A").getdata()),
                "off_palette_pixels": len(colors - palette),
                "snapped_pixels": changed,
                "removed_alpha_island_pixels": removed,
                "anchor": [round(anchor[0], 2), anchor[1]],
            })
        if max(x for x, _ in direction_anchors) - min(x for x, _ in direction_anchors) > 1 or \
                max(y for _, y in direction_anchors) - min(y for _, y in direction_anchors) > 1:
            raise ValueError(f"{facing}: ground-contact anchor drifts across frames: {direction_anchors}")
        if len({frame.tobytes() for frame in frames}) < 2:
            raise ValueError(f"{facing}: animation contains no visible movement.")
        anchors[facing] = direction_anchors
        direction_report["anchor_range"] = [
            [min(x for x, _ in direction_anchors), max(x for x, _ in direction_anchors)],
            [min(y for _, y in direction_anchors), max(y for _, y in direction_anchors)],
        ]
        report["directions"][facing] = direction_report
        for column, frame in enumerate(frames):
            packed.paste(frame, (column * 48, layout["row"] * 48))

    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("xb") as output:
        packed.save(output, format="PNG")
    report["postprocess"] = {**totals, "off_palette_pixels": 0, "alpha_mode": "binary",
                             "method": "Nearest-color palette snap; remove connected alpha islands of <=2 pixels; no resize"}
    report["output_sha256"] = hashlib.sha256(args.output.read_bytes()).hexdigest()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
