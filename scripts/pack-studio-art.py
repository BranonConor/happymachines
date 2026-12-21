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


if __name__ == "__main__":
    desk()
    walk()
