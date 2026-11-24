from pathlib import Path

from PIL import Image, ImageDraw


# Artwork is composed directly at its delivery resolution: each coordinate is
# a real sprite pixel, with no smoothing or post-generation scaling.
SIZE = 88
OUT = Path(__file__).with_name("happymachines-monitor-v01.png")
image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)

ink = "#111316"
case = "#292B33"
case_light = "#484751"
case_mid = "#353640"
case_shadow = "#1E2027"
warm_edge = "#D69A6C"
warm_light = "#F0C18C"
warm_shadow = "#855643"
screen = "#090F13"
screen_edge = "#1A2528"
cream = "#F8F3E5"
cream_shade = "#C9BDA3"
teal = "#4D9D96"
teal_dark = "#286A68"
amber = "#F0AA62"


def pixel(x, y, color):
    draw.point((x, y), fill=color)


# Small, warm cast shadow beneath the stand, broken into pixel clusters.
draw.polygon([(18, 75), (23, 72), (29, 71), (58, 71), (68, 74), (72, 77),
              (67, 78), (25, 78), (20, 77)], fill=(45, 27, 21, 145))
draw.polygon([(25, 75), (31, 73), (58, 73), (65, 75), (61, 76), (28, 76)], fill=(112, 65, 42, 90))
draw.rectangle((32, 77, 57, 78), fill=(23, 20, 20, 110))

# Squat CRT silhouette with stepped shoulders and a deep dark pixel outline.
draw.polygon([(16, 12), (68, 12), (68, 14), (72, 14), (72, 17), (75, 17),
              (75, 50), (72, 50), (72, 54), (67, 54), (67, 57), (20, 57),
              (20, 55), (15, 55), (15, 52), (12, 52), (12, 18), (15, 18),
              (15, 14), (16, 14)], fill=ink)

# Warm top lip and bevel, matching the monitor family in the reference sheet.
draw.polygon([(17, 13), (66, 13), (66, 15), (70, 15), (70, 17), (19, 17),
              (19, 19), (15, 19), (15, 16), (17, 16)], fill=warm_shadow)
draw.rectangle((18, 13, 66, 14), fill=warm_light)
draw.rectangle((67, 14, 70, 15), fill=warm_edge)
draw.rectangle((16, 16, 17, 18), fill=warm_edge)

# Charcoal CRT housing; subtle side planes give it the sprite sheet's depth.
draw.polygon([(18, 17), (68, 17), (71, 19), (71, 48), (68, 52), (20, 52),
              (17, 50), (17, 20)], fill=case)
draw.rectangle((19, 18, 66, 19), fill=case_light)
draw.rectangle((18, 20, 19, 45), fill=case_light)
draw.polygon([(68, 20), (70, 21), (70, 47), (67, 50), (66, 49), (68, 46)], fill=case_shadow)
draw.rectangle((21, 50, 65, 51), fill=ink)
draw.rectangle((20, 48, 24, 49), fill=warm_shadow)
draw.rectangle((25, 49, 61, 50), fill=case_mid)

# Inset glass: deep nearly-black screen inside a thick beveled bezel.
draw.polygon([(22, 21), (64, 21), (66, 23), (66, 43), (64, 45), (22, 45),
              (20, 43), (20, 23)], fill=ink)
draw.rectangle((23, 22, 63, 23), fill=case_light)
draw.rectangle((21, 24, 22, 41), fill=case_mid)
draw.rectangle((23, 24, 63, 42), fill=screen)
draw.polygon([(24, 24), (36, 24), (33, 25), (24, 25)], fill=screen_edge)
draw.rectangle((24, 41, 62, 42), fill="#080C10")
draw.rectangle((64, 25, 64, 40), fill=case_shadow)
draw.rectangle((23, 43, 63, 44), fill=warm_shadow)

# The >_* terminal face, centered and rendered as stepped cream pixel glyphs.
for x, y, color in [
    (31, 29, cream), (32, 30, cream), (33, 31, cream), (34, 32, cream),
    (33, 33, cream), (32, 34, cream), (31, 35, cream),
    (32, 30, cream_shade), (33, 31, cream_shade), (33, 33, cream_shade),
    (32, 34, cream_shade),
]:
    pixel(x, y, color)

# Cursor underscore.
draw.rectangle((36, 36, 42, 37), fill=cream)
draw.rectangle((37, 37, 41, 37), fill=cream_shade)

# Pixel asterisk, built from a small crisp cross and diagonal arms.
for x, y in [(52, 28), (54, 28), (53, 29), (49, 31), (50, 31), (51, 31),
             (53, 31), (54, 31), (55, 31), (53, 32), (52, 33), (54, 33),
             (53, 34)]:
    pixel(x, y, cream)
for x, y in [(53, 29), (50, 31), (54, 31), (53, 33)]:
    pixel(x, y, cream_shade)

# Minimal teal scanline glint and power indicator, echoing the other screens.
draw.rectangle((58, 38, 61, 39), fill=teal_dark)
pixel(62, 38, teal)
draw.rectangle((65, 47, 67, 48), fill=amber)
pixel(64, 47, warm_light)
pixel(21, 47, warm_light)

# Compact central neck, with a stepped cast shadow on the right side.
draw.polygon([(37, 54), (51, 54), (51, 64), (54, 68), (35, 68), (38, 64)], fill=ink)
draw.rectangle((39, 55, 49, 63), fill=case_mid)
draw.rectangle((39, 55, 40, 63), fill=warm_edge)
draw.rectangle((41, 55, 49, 56), fill=case_light)
draw.polygon([(38, 64), (50, 64), (54, 68), (35, 68)], fill=case)
draw.rectangle((39, 65, 49, 66), fill=case_light)
draw.rectangle((51, 65, 52, 67), fill=case_shadow)

# Low rectangular foot with a warm top plane and dark underside.
draw.polygon([(31, 68), (57, 68), (61, 71), (61, 74), (27, 74), (27, 71)], fill=ink)
draw.polygon([(32, 68), (56, 68), (59, 71), (29, 71)], fill=warm_shadow)
draw.rectangle((32, 69, 55, 69), fill=warm_light)
draw.polygon([(29, 72), (59, 72), (59, 73), (29, 73)], fill=case_light)
draw.rectangle((33, 71, 55, 71), fill=case_mid)
pixel(28, 72, warm_edge)
pixel(60, 72, ink)

image.save(OUT, optimize=True)
print(f"Wrote {OUT} ({SIZE}x{SIZE}, RGBA)")
