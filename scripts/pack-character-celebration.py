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
    "happymachines.studio-copper": "copper-idle-typing-review-01",
}
SOURCE_GRIDS = {
    "happymachines.coworker.mint": {"width": 192, "height": 240,
                                    "frameGrid": {"frameWidth": 48, "frameHeight": 48, "columns": 4, "rows": 5}},
    "happymachines.coworker.lilac": {"width": 192, "height": 240,
                                     "frameGrid": {"frameWidth": 48, "frameHeight": 48, "columns": 4, "rows": 5}},
    "happymachines.studio-copper": {"width": 432, "height": 192,
                                    "frameGrid": {"frameWidth": 48, "frameHeight": 48, "columns": 9, "rows": 4}},
}
COPPER_PALETTE_ASSETS = (
    "teammate-copper-cardigan-8dir-review-01",
    "copper-idle-typing-review-01",
    "copper-walk-directions-review-01",
)

work = runpy.run_path(str(ROOT / "scripts/pack-character-work.py"))
approved_palette = work["approved_palette"]
frame_anchor = work["frame_anchor"]
snap_frame = work["snap_frame"]


def source_sheet(manifest, appearance_id):
    asset_id = SOURCE_ASSETS[appearance_id]
    source_asset = next((asset for asset in manifest["assets"] if asset.get("id") == asset_id), None)
    if not source_asset or source_asset.get("sceneEligible") is not True:
        raise ValueError(f"Approved source sheet {asset_id} is missing or not scene-eligible.")
    expected = SOURCE_GRIDS[appearance_id]
    if (source_asset.get("width"), source_asset.get("height")) != (expected["width"], expected["height"]) or \
            source_asset.get("frameGrid") != expected["frameGrid"]:
        raise ValueError(f"Approved source sheet {asset_id} has an unexpected frame grid.")
    source = Image.open(ASSETS / source_asset["file"]).convert("RGBA")
    if source.size != (expected["width"], expected["height"]):
        raise ValueError(f"Approved source sheet must be {expected['width']}x{expected['height']}, "
                         f"got {source.width}x{source.height}.")
    return source_asset, source


def source_frame(source, source_column):
    return source.crop((source_column * 48, 0, (source_column + 1) * 48, 48))


def copper_palette(manifest):
    asset_files = {asset["id"]: asset["file"] for asset in manifest["assets"]}
    palette = set()
    for asset_id in COPPER_PALETTE_ASSETS:
        asset = next((item for item in manifest["assets"] if item.get("id") == asset_id), None)
        if not asset or asset.get("sceneEligible") is not True:
            raise ValueError(f"Approved Copper palette source {asset_id} is missing or not scene-eligible.")
        image = Image.open(ASSETS / asset_files[asset_id]).convert("RGBA")
        palette.update(pixel[:3] for pixel in image.getdata() if pixel[3])
    return palette


def prepare_inputs(appearance_id, source):
    directory = STAGING / "character-celebration-inputs"
    directory.mkdir(parents=True, exist_ok=True)
    records = {}
    label = appearance_id.rsplit(".", 1)[-1]
    for facing, layout in LAYOUT.items():
        frame = source_frame(source, layout["source_column"])
        if frame.size != FRAME_SIZE or any(alpha not in (0, 255) for alpha in frame.getchannel("A").getdata()):
            raise ValueError(f"{facing}: approved source frame must be 48x48 with binary alpha.")
        path = directory / f"{label}-{facing}.png"
        if path.exists():
            existing = Image.open(path).convert("RGBA")
            if existing.tobytes() != frame.tobytes():
                raise FileExistsError(f"Refusing to overwrite different staged source input: {path}")
        else:
            with path.open("xb") as output:
                frame.save(output, format="PNG")
        records[facing] = {"path": str(path.relative_to(ROOT)),
                           "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--appearance-id", required=True, choices=sorted(SOURCE_ASSETS))
    parser.add_argument("--prepare-inputs", action="store_true",
                        help="Extract exact approved idle frames for free PixelLab uploads")
    for facing in LAYOUT:
        parser.add_argument(f"--{facing}-job", help=f"PixelLab job ID for {LAYOUT[facing]['direction']}")
    parser.add_argument("--output", type=Path, help="New packed PNG; existing files are never overwritten")
    args = parser.parse_args()

    manifest = json.loads((ASSETS / "manifest.json").read_text())
    source_asset, source = source_sheet(manifest, args.appearance_id)
    if args.prepare_inputs:
        print(json.dumps({"source_asset": source_asset["id"], "source_sha256": source_asset["sha256"],
                          "inputs": prepare_inputs(args.appearance_id, source)}, indent=2))
        return
    if not args.output or any(not getattr(args, f"{facing}_job") for facing in LAYOUT):
        raise ValueError("Packing requires an output path and a job ID for every runtime facing.")

    palette = set(approved_palette(args.appearance_id)) if args.appearance_id != "happymachines.studio-copper" \
        else copper_palette(manifest)
    packed = Image.new("RGBA", (48 * FRAMES_PER_DIRECTION, 48 * len(LAYOUT)), (0, 0, 0, 0))
    totals = {"snapped": 0, "removed_alpha_islands": 0}
    report = {"appearance_id": args.appearance_id, "source_asset": source_asset["id"],
              "source_sha256": source_asset["sha256"], "canvas": [packed.width, packed.height],
              "grid": {"frameWidth": 48, "frameHeight": 48, "columns": FRAMES_PER_DIRECTION, "rows": len(LAYOUT)},
              "palette_size": len(palette), "directions": {}}

    anchors = {}
    for facing, layout in LAYOUT.items():
        job_id = getattr(args, f"{facing}_job")
        input_path = STAGING / "character-celebration-inputs" / f"{args.appearance_id.rsplit('.', 1)[-1]}-{facing}.png"
        original = Image.open(input_path).convert("RGBA")
        source_cell = source_frame(source, layout["source_column"])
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
            if index == 0:
                frame, changed, removed = original.copy(), 0, 0
            else:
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
