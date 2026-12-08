#!/usr/bin/env python3
"""Prove a React + three.js component really works before handing it over:
strict TypeScript compile -> esbuild bundle -> run in headless Chromium -> screenshot + console errors.

  python tsx_smoke_test.py COMPONENT.tsx --public DIR [--wait 9] [--out shot.png] [--three 0.170.0] [--props "basePath='/cranes'"]

DIR is served as the web root, so a component that loads /cranes/A_body.png needs DIR/cranes/A_body.png
(i.e. DIR is the project's `public/` folder). Needs node/npm, network access to the npm registry, and playwright.
The component must be a default export. It is mounted in a 2-column hero layout so edge problems show up.
"""
import argparse, os, shutil, subprocess, sys, tempfile, time, socket
ap = argparse.ArgumentParser()
ap.add_argument("component"); ap.add_argument("--public", required=True)
ap.add_argument("--wait", type=float, default=9); ap.add_argument("--out", default="tsx_smoke.png")
ap.add_argument("--three", default="0.170.0"); ap.add_argument("--props", default="")
a = ap.parse_args()
tmp = tempfile.mkdtemp(prefix="tsxtest_"); src = os.path.join(tmp, "src"); os.makedirs(src)
def run(cmd, **kw): return subprocess.run(cmd, cwd=tmp, shell=True, capture_output=True, text=True, **kw)
open(os.path.join(tmp, "package.json"), "w").write('{"name":"t","private":true}')
r = run(f"npm i three@{a.three} @types/three@{a.three} react@18 react-dom@18 @types/react@18 @types/react-dom@18 typescript esbuild")
if r.returncode: sys.exit("npm install failed:\n" + r.stderr[-800:])
shutil.copy(a.component, os.path.join(src, "Component.tsx"))
open(os.path.join(src, "main.tsx"), "w").write(f"""import {{ createRoot }} from 'react-dom/client';
import Component from './Component';
createRoot(document.getElementById('root')!).render(
  <div style={{{{display:'grid',gridTemplateColumns:'1fr 1fr',minHeight:'100vh',background:'#f6f6f6',fontFamily:'sans-serif'}}}}>
    <div style={{{{padding:40}}}}><h1>Hero headline</h1><p>Left side content.</p></div>
    <div style={{{{alignSelf:'center'}}}}><Component {a.props} /></div>
  </div>);""")
open(os.path.join(tmp, "tsconfig.json"), "w").write('{"compilerOptions":{"target":"ES2020","module":"ESNext","moduleResolution":"bundler","jsx":"react-jsx","strict":true,"noEmit":true,"skipLibCheck":true,"lib":["ES2020","DOM","DOM.Iterable"]},"include":["src"]}')
r = run("npx tsc -p tsconfig.json"); print("tsc strict:", "OK" if r.returncode == 0 else "ERRORS\n" + (r.stdout + r.stderr)[-1500:])
r = run("npx esbuild src/main.tsx --bundle --outfile=web/bundle.js --jsx=automatic --define:process.env.NODE_ENV=\\\"production\\\"")
if r.returncode: sys.exit("bundle failed:\n" + r.stderr[-800:])
web = os.path.join(tmp, "web"); open(os.path.join(web, "index.html"), "w").write('<!doctype html><html><body style="margin:0"><div id="root"></div><script src="bundle.js"></script></body></html>')
for item in os.listdir(a.public):
    s = os.path.join(a.public, item); d = os.path.join(web, item)
    shutil.copytree(s, d) if os.path.isdir(s) else shutil.copy(s, d)
sock = socket.socket(); sock.bind(("", 0)); port = sock.getsockname()[1]; sock.close()
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port)], cwd=web, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1.2)
try:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        pg = b.new_page(viewport={"width": 1300, "height": 700}); logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: logs.append("PAGE ERROR " + str(e)))
        pg.goto(f"http://localhost:{port}/index.html"); pg.wait_for_timeout(int(a.wait * 1000))
        pg.mouse.click(900, 350); pg.wait_for_timeout(800)                 # exercise the click/tap path too
        pg.screenshot(path=a.out); b.close()
    print("browser console problems:", logs if logs else "none"); print("screenshot:", a.out, "- LOOK at it")
finally:
    srv.terminate(); shutil.rmtree(tmp, ignore_errors=True)
