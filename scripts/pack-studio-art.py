"""Run with Pillow and the original PixelLab exports in .local/art-staging."""
from pathlib import Path
from zipfile import ZipFile
from PIL import Image, ImageOps

stage = Path(__file__).resolve().parents[1] / ".local/art-staging"


def desk():
    source = stage / "1eb4b29c-25e7-4f33-a8b5-9718f84976f8/desk.png"
    sprite = Image.open(source).convert("RGBA")
    # The generated gray floor is a separate swatch, unused by the furniture.
    floor = (218, 218, 218, 255)
    assert sprite.getcolors().count((556, floor)) == 1
    sprite.putdata([(0, 0, 0, 0) if p == floor else p for p in sprite.getdata()])
    sprite.save(stage / "oak.png")


def walk():
    sheet = Image.new("RGBA", (384, 192))
    with ZipFile(stage / "walk.zip") as archive:
        for row, direction in enumerate(("south", "east", "north")):
            for i in range(8):
                name = f"Idle/animations/office-walk/{direction}/frame_{i:03}.png"
                with archive.open(name) as raw:
                    frame = Image.open(raw).convert("RGBA")
                assert frame.size == (68, 68)
                assert set(frame.getchannel("A").getdata()) == {0, 255}
                x, y, right, bottom = frame.getbbox()
                assert min(x, y) >= 7 and max(right, bottom) <= 61, name
                cell = frame.crop((7, 7, 61, 61)).resize((48, 48), Image.Resampling.NEAREST)
                sheet.paste(cell, (48 * i, 48 * row))
                if direction == "east":
                    sheet.paste(ImageOps.mirror(cell), (48 * i, 144))
    sheet.save(stage / "copper-walk.png")


def seated_typing():
    # Keep the original pixel grid, same centered crop and foot anchor for every frame.
    sheet = Image.new("RGBA", (48 * 9, 48 * 4))
    idle = Image.open(Path(__file__).resolve().parents[1] /
                      "public/assets/hd2d/happymachines-assets/candidates/characters/teammate-copper-cardigan-8dir-review-01.png").convert("RGBA")
    # Row zero carries the existing idle directions in the same atlas for the pose clip contracts.
    for column in range(9):
        source_column = column % 4
        sheet.paste(idle.crop((source_column * 48, 0, (source_column + 1) * 48, 48)), (column * 48, 0))
    with ZipFile(stage / "typing.zip") as archive:
        for row, direction in enumerate(("east", "north"), start=1):
            for column in range(9):
                path = f"seated-typing/animations/office-seated-typing/{direction}/frame_{column:03}.png"
                with archive.open(path) as raw:
                    frame = Image.open(raw).convert("RGBA")
                assert frame.size == (68, 68)
                assert set(frame.getchannel("A").getdata()) == {0, 255}
                x, y, right, bottom = frame.getbbox()
                assert min(x, y) >= 10 and max(right, bottom) <= 58, path
                cell = frame.crop((10, 10, 58, 58))
                sheet.paste(cell, (column * 48, row * 48))
                if direction == "east":
                    sheet.paste(ImageOps.mirror(cell), (column * 48, 3 * 48))
    sheet.save(stage / "copper-idle-typing.png")


if __name__ == "__main__":
    import sys
    if "--typing" in sys.argv:
        seated_typing()
    else:
        desk()
        walk()
