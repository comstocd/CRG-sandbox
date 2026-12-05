#!/usr/bin/env python3
"""Draw the app icons (teal square, white clipboard with a check). Needs Pillow. Run once; the PNGs are committed."""
import pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)


def icon(size, rounded):
    s = size / 512
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bg = (15, 61, 62, 255)
    if rounded:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(96 * s), fill=bg)
    else:
        d.rectangle([0, 0, size - 1, size - 1], fill=bg)
    white = (255, 255, 255, 255)
    d.rounded_rectangle([int(136 * s), int(110 * s), int(376 * s), int(420 * s)], radius=int(28 * s), outline=white, width=max(2, int(22 * s)))
    d.rounded_rectangle([int(196 * s), int(84 * s), int(316 * s), int(140 * s)], radius=int(16 * s), fill=white)
    d.line([(int(190 * s), int(270 * s)), (int(240 * s), int(320 * s)), (int(330 * s), int(220 * s))], fill=(94, 234, 212, 255), width=max(3, int(28 * s)), joint="curve")
    return img


icon(192, True).save(OUT / "icon-192.png")
icon(512, True).save(OUT / "icon-512.png")
icon(180, False).save(OUT / "apple-touch-icon.png")  # iOS rounds the corners itself
print("icons written to", OUT)
