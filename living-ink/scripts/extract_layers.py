#!/usr/bin/env python3
"""Cut a flat illustration into separately animatable, hi-res RGBA layers.

  python extract_layers.py SPEC.json OUT_DIR

SPEC.json (all coordinates are source-image pixels, y down):
{
  "image": "path/to/picture.jpg",
  "mode": "color",            // "color": keep original colours, alpha = anything that differs from the background
                              // "ink":   black line art, alpha = darkness (colour forced to black)
  "bg": "auto",               // [r,g,b] or "auto" (median colour)  -- colour mode only
  "threshold": 12,            // colour mode: sum of |rgb - bg| above which a pixel is foreground
  "scale": 4,                 // output resolution multiplier (smooth hi-res edges; pair with a smoothstep in the shader)
  "blur": 0.5,                // alpha blur, in source pixels
  "min_island": 150,          // colour mode: drop specks smaller than this (area in source px)
  "canvas": [x0,y0,x1,y1],    // optional: export EVERY layer at this identical rectangle instead of a tight crop
                              // (simplest to place in three.js: one full-size plane per layer, pivots in canvas coordinates)
  "regions": {"A": [x0,y0,x1,y1]},      // optional: one rectangle per subject, so subjects never mix
  "erase": [                            // optional: thin lines to remove (e.g. oars that will be redrawn procedurally)
    {"p0": [148,390], "p1": [286,360], "halfwidth": 3.4, "xmax": 285}
  ],
  "parts": [                            // cut order matters: earlier parts win overlapping pixels
    {"name": "A_near", "region": "A", "polygon": [[168,372],[166,300],...], "grow": 2},
    {"name": "A_far",  "region": "A", "polygon": [...]},
    {"name": "A_seam", "region": "A", "polygon": [...], "exclusive": false}   // exclusive:false = may overlap others (hides seams)
  ],
  "remainder": {"A": "A_body"},         // what is left in each region after the parts are cut out
  "orphans": {"max_area": 140}          // small stray fragments cut off from the main remainder join the nearest part
}

Outputs OUT_DIR/<name>.png (RGBA, `scale`x), OUT_DIR/layers.json ({name: {box:[x,y,w,h], scale}} in source px,
so a three.js plane can be placed exactly where the layer came from) and OUT_DIR/preview.png (every layer on pink).
"""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

spec = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
im = Image.open(spec["image"]).convert("RGB"); W, H = im.size
S = int(spec.get("scale", 4)); mode = spec.get("mode", "color")
arr = np.array(im).astype(int)

# ---- foreground mask --------------------------------------------------------------------------
if mode == "ink":
    alpha_src = np.clip(255 - np.array(im.convert("L")).astype(float), 0, 255)
    mask = alpha_src > 40
else:
    bg = spec.get("bg", "auto")
    bg = np.median(arr.reshape(-1, 3), axis=0) if bg == "auto" else np.array(bg)
    mask = np.abs(arr - bg).sum(2) >= spec.get("threshold", 12)
    mask = ndi.binary_closing(mask, iterations=2)      # also catches near-white bodies that sit close to the background
    lab, n = ndi.label(ndi.binary_dilation(mask, iterations=3))
    if n:
        sizes = ndi.sum(mask, lab, range(1, n + 1))
        mask &= np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > spec.get("min_island", 150)])
    alpha_src = mask.astype(float) * 255

# ---- erase thin lines -------------------------------------------------------------------------
yy, xx = np.mgrid[0:H, 0:W]
for e in spec.get("erase", []):
    (x0, y0), (x1, y1) = e["p0"], e["p1"]
    dx, dy = x1 - x0, y1 - y0; L2 = dx * dx + dy * dy or 1
    t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / L2, 0, 1)
    kill = np.hypot(xx - (x0 + t * dx), yy - (y0 + t * dy)) <= e.get("halfwidth", 3.0)
    if "xmax" in e: kill &= xx <= e["xmax"]
    if "xmin" in e: kill &= xx >= e["xmin"]
    mask &= ~kill; alpha_src = np.where(kill, 0, alpha_src)

def polymask(poly, grow=0):
    m = Image.new("L", (W, H), 0); ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    m = np.array(m) > 0
    return ndi.binary_dilation(m, iterations=grow) if grow else m

def region_mask(name):
    r = spec.get("regions", {}).get(name); m = np.zeros((H, W), bool)
    if r is None: m[:] = True
    else: m[r[1]:r[3], r[0]:r[2]] = True
    return m

# ---- cut parts ----------------------------------------------------------------------------------
layers, claimed = {}, {}
for p in spec["parts"]:
    reg = p.get("region", "_all"); base = mask & region_mask(reg) if reg != "_all" else mask
    pm = polymask(p["polygon"], p.get("grow", spec.get("grow", 2))) & base
    if p.get("exclusive", True):
        pm &= ~claimed.get(reg, np.zeros_like(pm)); claimed[reg] = claimed.get(reg, np.zeros_like(pm)) | pm
    layers[p["name"]] = (pm, reg, p)
for reg, name in spec.get("remainder", {}).items():
    base = mask & region_mask(reg)
    layers[name] = (base & ~claimed.get(reg, np.zeros_like(base)), reg, {})

# ---- orphan fragments: small stray bits left behind by a cut go to the nearest part --------------
if "orphans" in spec:
    maxa = spec["orphans"].get("max_area", 140)
    for reg, name in spec.get("remainder", {}).items():
        body = layers[name][0]
        lab, cnt = ndi.label(ndi.binary_dilation(body, iterations=2))
        if cnt <= 1: continue
        sz = ndi.sum(body, lab, range(1, cnt + 1)); main = 1 + int(np.argmax(sz))
        parts = [(k, v) for k, v in layers.items() if v[1] == reg and k != name and v[2].get("exclusive", True)]
        dists = {k: ndi.distance_transform_edt(~polymask(v[2]["polygon"], 2)) for k, v in parts}
        for i in range(1, cnt + 1):
            if i == main: continue
            frag = body & (lab == i)
            if frag.sum() == 0 or frag.sum() > maxa: continue      # big pieces (legs, neck) are real body parts: keep them
            best = min(dists, key=lambda k: dists[k][frag].min())
            layers[best] = (layers[best][0] | frag, reg, layers[best][2]); body = body & ~frag
        layers[name] = (body, reg, {})

# ---- export hi-res RGBA -----------------------------------------------------------------------------
meta, prev = {}, []
for name, (m, reg, _) in layers.items():
    ys, xs = np.where(m)
    if len(xs) == 0: print("WARNING: layer", name, "is empty"); continue
    x0, x1, y0, y1 = max(xs.min() - 3, 0), min(xs.max() + 4, W), max(ys.min() - 3, 0), min(ys.max() + 4, H)
    if "canvas" in spec: x0, y0, x1, y1 = spec["canvas"]      # every layer exported at the same size/position
    sub = m[y0:y1, x0:x1]
    a = np.clip(alpha_src[y0:y1, x0:x1] * sub, 0, 255) if mode == "ink" else ndi.binary_dilation(sub, iterations=1) * 255.0
    A = Image.fromarray(a.astype("uint8")).resize(((x1 - x0) * S, (y1 - y0) * S), Image.BICUBIC)
    A = A.filter(ImageFilter.GaussianBlur(S * spec.get("blur", 0.5)))
    rgb = Image.new("RGB", A.size, (0, 0, 0)) if mode == "ink" else im.crop((x0, y0, x1, y1)).resize(A.size, Image.LANCZOS)
    o = rgb.convert("RGBA"); o.putalpha(A); o.save(os.path.join(out, name + ".png"), optimize=True)
    meta[name] = {"box": [int(x0), int(y0), int(x1 - x0), int(y1 - y0)], "scale": S}; prev.append((name, o))
json.dump(meta, open(os.path.join(out, "layers.json"), "w"), indent=1)

# preview sheet: each layer on pink so stray fragments and wrong cuts are obvious
if prev:
    colw = 1000; x = y = rowh = 0; sheet = Image.new("RGB", (colw, 3000), "white"); d = ImageDraw.Draw(sheet)
    for n, o in prev:
        t = o.resize((max(1, o.size[0] // S), max(1, o.size[1] // S)))
        if x + t.size[0] > colw: x = 0; y += rowh + 14; rowh = 0
        bgp = Image.new("RGB", t.size, (255, 205, 205)); bgp.paste(t, mask=t.split()[3]); sheet.paste(bgp, (x, y + 12)); d.text((x, y), n, fill=(0, 0, 0))
        x += t.size[0] + 10; rowh = max(rowh, t.size[1] + 12)
    sheet.crop((0, 0, colw, y + rowh + 14)).save(os.path.join(out, "preview.png"))
print("layers:", {k: v["box"] for k, v in meta.items()})
print("wrote", len(meta), "PNGs + layers.json + preview.png to", out, "- LOOK at preview.png before animating")
