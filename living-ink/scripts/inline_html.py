#!/usr/bin/env python3
"""Make a template page fully standalone (works offline, opens by double-click).

  python inline_html.py TEMPLATE.html OUT.html --three path/to/three.min.js \
        --png HULL=layers/hull.png --png WATER=layers/water.png --json META=layers/layers.json

Replaces /*__THREE__*/ with the three.js source, __NAME__ with the base64 of each --png, and /*__KEY__*/ with the
JSON text of each --json. For the classic global build use three@0.128.0:
  npm i three@0.128.0   ->  node_modules/three/build/three.min.js   (r160+ no longer ships that file)
"""
import argparse, base64, re
ap = argparse.ArgumentParser(); ap.add_argument("template"); ap.add_argument("out")
ap.add_argument("--three"); ap.add_argument("--png", action="append", default=[]); ap.add_argument("--json", action="append", default=[])
a = ap.parse_args(); t = open(a.template).read()
for kv in a.png:
    k, f = kv.split("=", 1); t = t.replace(f"__{k}__", base64.b64encode(open(f, "rb").read()).decode())
for kv in a.json:
    k, f = kv.split("=", 1); t = t.replace(f"/*__{k}__*/", open(f).read().strip())
left = [m for m in re.findall(r"/\*__[A-Z0-9_]+__\*/|__[A-Z0-9]{3,}__", t) if m != "/*__THREE__*/"]   # checked before three.js is inserted (it contains its own __THREE__ marker)
if a.three:
    src = open(a.three).read(); assert "</script" not in src.lower(), "three.js source contains </script"
    t = t.replace("/*__THREE__*/", src)
open(a.out, "w").write(t)
print("wrote", a.out, f"({len(t)//1024} KB)", ("UNFILLED PLACEHOLDERS: " + ", ".join(left)) if left else "- all placeholders filled")
