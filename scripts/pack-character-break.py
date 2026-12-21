#!/usr/bin/env python3
"""Pack reviewed Copper break frames and an anchored pxl mug without resizing."""
import hashlib
import json
import runpy
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
STAGING = ROOT / ".local/art-staging"
ASSETS = ROOT / "public/assets/hd2d/happymachines-assets"
OUTPUT = STAGING / "copper-break-review.png"
MUG = STAGING / "copper-break-mug/sprites/copper-break-mug.png"
JOBS = {
    "right": ("d0fd63ed-f6be-479b-944e-6d10d0aa95f5", [
        "0a3a8b6c33ede8e1c055350132287745c03fa8740b545c4ac2edb04d6355200b",
        "8a4f36a1bb83b91a87a06fee5c6a5094f9f9a6e3545751f2e7b1c1a47992b392",
        "0448b13d3a571bab7a860a835ae25cd0fd76f3b21c8364eb26757f62d203fc75",
        "75004b952c01dc99e60ed5b42c845b927c4cdc2e4e1adf61e4c04a2fbfa2c957",
        "49b1f499562135dc2fc0a95517507ff1125eaab907d73942c9a24d6113472c49",
    ], [(23, 33), (23, 33), (26, 32), (30, 30), (31, 29)]),
    "left": ("834f0ad5-22a7-495b-a789-e09d022432e9", [
        "93a8a4eb364a31de944f14dc3ad6afab530c0fb16f9af40f05738acce8f25f01",
        "9e70a521b842ecc9e01a5a1c47fc988e28e3480414eae9216ed7639c4b64f964",
        "cf23d3e88402da9d90370dab833fbca75494654d83f2604c692d8636d6739cbc",
        "dc7ced9f0f750594450823f0f9fd5ad703177b9bbe6d3c97a753eb597b5f9b88",
        "74bcc79e885d7449fc40c9c69a80c32cf03c46c9ce6b5f594d17feab2fed7909",
    ], [(20, 33), (18, 33), (15, 32), (13, 30), (12, 29)]),
}

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    if digest(MUG) != "02fcecd076ba76df042de0e4aefdbd1450aacc14c87ccd92fb5339051a6ebc28":
        raise ValueError("The pxl mug differs from the reviewed build.")
    helper = runpy.run_path(str(ROOT / "scripts/pack-character-celebration.py"))
    manifest = json.loads((ASSETS / "manifest.json").read_text())
    palette = helper["copper_palette"](manifest)
    mug = Image.open(MUG).convert("RGBA")
    if mug.size != (6, 6) or any(alpha not in (0, 255) for alpha in mug.getchannel("A").getdata()):
        raise ValueError("Mug must be 6x6 with binary alpha.")
    sheet = Image.new("RGBA", (240, 96))
    report = {}
    for row, (facing, (job, hashes, positions)) in enumerate(JOBS.items()):
        anchors = []
        report[facing] = []
        for index, (expected, position) in enumerate(zip(hashes, positions)):
            path = STAGING / job / f"frame_{index:03}.png"
            if digest(path) != expected:
                raise ValueError(f"{path} differs from its reviewed PixelLab output.")
            if index:
                frame, snapped, removed = helper["snap_frame"](path, palette, "happymachines.studio-copper")
            else:
                frame = Image.open(path).convert("RGBA")
                snapped = removed = 0
            anchors.append(helper["frame_anchor"](frame))
            frame.alpha_composite(mug if facing == "right" else ImageOps.mirror(mug), position)
            sheet.alpha_composite(frame, (index * 48, row * 48))
            report[facing].append({"source_sha256": expected, "mug_position": position,
                                   "snapped_pixels": snapped, "removed_island_pixels": removed})
        if max(x for x, _ in anchors) - min(x for x, _ in anchors) > 1 or \
           max(y for _, y in anchors) - min(y for _, y in anchors) > 1:
            raise ValueError(f"{facing} ground anchor drifted: {anchors}")
        report[facing + "_ground_anchors"] = anchors
    with OUTPUT.open("xb") as file:
        sheet.save(file, format="PNG")
    print(json.dumps({"sha256": digest(OUTPUT), "frames": report}, indent=2))

if __name__ == "__main__":
    main()
