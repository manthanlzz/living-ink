#!/usr/bin/env python3
"""Make a zoomed crop of an image with a labelled coordinate grid, so you can read exact
pixel coordinates (pivots, polygon corners, oar tips...) straight off the picture.

  python grid_zoom.py IMAGE x0 y0 x1 y1 [--zoom 4] [--step 10] [--out grid.png]

Coordinates are source-image pixels (y down). Red lines every 50px, faint lines every --step px.
View the result with the `view` tool and read positions from the labels.
"""
import argparse
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument("image"); ap.add_argument("x0", type=int); ap.add_argument("y0", type=int)
ap.add_argument("x1", type=int); ap.add_argument("y1", type=int)
ap.add_argument("--zoom", type=int, default=4); ap.add_argument("--step", type=int, default=10)
ap.add_argument("--out", default="grid.png")
a = ap.parse_args()

im = Image.open(a.image).convert("RGB")
z = a.zoom
c = im.crop((a.x0, a.y0, a.x1, a.y1)).resize(((a.x1 - a.x0) * z, (a.y1 - a.y0) * z), Image.LANCZOS)
d = ImageDraw.Draw(c)
for x in range((a.x0 // a.step + 1) * a.step, a.x1, a.step):
    X = (x - a.x0) * z
    d.line([(X, 0), (X, c.size[1])], fill=(255, 0, 0) if x % 50 == 0 else (255, 200, 200), width=1)
    if x % (a.step * 2) == 0: d.text((X + 2, 2), str(x), fill=(200, 0, 0))
for y in range((a.y0 // a.step + 1) * a.step, a.y1, a.step):
    Y = (y - a.y0) * z
    d.line([(0, Y), (c.size[0], Y)], fill=(0, 0, 255) if y % 50 == 0 else (200, 200, 255), width=1)
    if y % (a.step * 2) == 0: d.text((2, Y + 2), str(y), fill=(0, 0, 200))
c.save(a.out)
print(f"wrote {a.out} ({c.size[0]}x{c.size[1]}); grid labels are source-image pixels")
