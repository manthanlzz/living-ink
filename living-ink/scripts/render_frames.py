#!/usr/bin/env python3
"""Render an animated page headlessly and save screenshots at chosen times, so you can LOOK at the
animation instead of guessing. Also prints console errors.

  python render_frames.py PAGE.html|URL --times 0 1 2.5 [--size 1000x560] [--out frames/f] [--step 0.05]
                          [--selector canvas] [--eval "PAR.tx=1"]  [--sheet]

The page must expose a global `frame(t)` (seconds) and a `renderer` (three.js) -- both exist in the templates.
--step N  advances time in N-second sub-steps up to each target (needed when state is integrated over time,
          e.g. wingbeat phase, drifting clouds, gusts). Without it frame(t) is called once per target.
--eval JS runs once after load (set a mouse position, push a gust, ...).
--sheet   also writes a contact sheet of all frames.
WebGL runs on software GL (SwiftShader): slow but faithful.
"""
import argparse, os
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("page"); ap.add_argument("--times", type=float, nargs="+", default=[0, 1, 2])
ap.add_argument("--size", default="1000x600"); ap.add_argument("--out", default="frames/f")
ap.add_argument("--step", type=float, default=0); ap.add_argument("--selector", default="canvas")
ap.add_argument("--eval", default=""); ap.add_argument("--sheet", action="store_true")
a = ap.parse_args()
w, h = map(int, a.size.split("x")); os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
url = a.page if "://" in a.page else "file://" + os.path.abspath(a.page)
paths = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": w, "height": h}); logs = []
    pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    pg.on("pageerror", lambda e: logs.append("PAGE ERROR " + str(e)))
    pg.goto(url); pg.wait_for_timeout(1800)
    pg.evaluate("typeof renderer!=='undefined' && renderer.setAnimationLoop(null); typeof last!=='undefined' && (last=0)")
    if a.eval: pg.evaluate(a.eval)
    cur = 0.0
    for i, t in enumerate(a.times):
        if a.step > 0:
            pg.evaluate(f"()=>{{for(let t={cur + a.step};t<={t}+1e-9;t+={a.step})frame(t)}}"); cur = t
        else:
            pg.evaluate(f"frame({t})")
        path = f"{a.out}{i}.png"; pg.locator(a.selector).first.screenshot(path=path); paths.append(path)
    b.close()
print("console problems:", logs if logs else "none"); print("frames:", paths)
if a.sheet:
    from PIL import Image
    ims = [Image.open(x) for x in paths]; cols = min(2, len(ims)); rows = (len(ims) + cols - 1) // cols
    W, H = ims[0].size; sh = Image.new("RGB", (W * cols, H * rows), "white")
    for i, im in enumerate(ims): sh.paste(im, ((i % cols) * W, (i // cols) * H))
    sp = a.out + "_sheet.png"; sh.save(sp); print("sheet:", sp)
