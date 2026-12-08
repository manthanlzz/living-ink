<div align="center">

# Living Ink

**Bring still illustrations to life with subtle, hand-crafted Three.js motion.**

Turn flat JPG/PNG artwork—ink drawings, stencils, clip-art, or watercolors—into living, organic scenes delivered as a **standalone offline HTML page** or a **React + TypeScript (`.tsx`) hero component**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-black?logo=three.js)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-React%20TSX-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Python](https://img.shields.io/badge/Python-3.8%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)

</div>

---

## Why This Skill?

Most image-to-animation tools distort artwork or produce robotic loops. This skill keeps the **original colors and resting pose intact**—treating every animation as a subtle, organic offset from pose `0`.

- **Faithful to the original art** — Preserves the artist's palette and silhouette; defaults to gentle, natural restraint.
- **Crisp 4x layer extraction** — Cuts subjects into high-resolution RGBA layers with `smoothstep` shader edges and automatic orphan-fragment cleanup.
- **Organic motion recipes** — Hinged wings, IK oars, travelling-wave swimming, water-row displacement, drifting clouds, ink fade-in, mouse/tilt parallax, and click gusts/ripples.
- **Production-ready delivery** — Ships either a self-contained single-file HTML (works offline) or a React/TSX component with `prefers-reduced-motion`, `devicePixelRatio` capping, off-screen pausing, and WebGL disposal.
- **Visual & type verification** — Includes headless Chromium frame rendering (`render_frames.py`) and strict `tsc` + `esbuild` smoke testing (`tsx_smoke_test.py`).

---

## Quick Start

### 1. Install the Skill

Clone the repository and copy `living-ink/` into your AI agent's skills directory:

```bash
git clone https://github.com/manthanlzz/living-ink.git
cp -r living-ink/living-ink ~/.agents/skills/
```

<details>
<summary>Windows (PowerShell) &amp; <code>.skill</code> archive instructions</summary>

**PowerShell:**
```powershell
git clone https://github.com/manthanlzz/living-ink.git
Copy-Item -Recurse -Path ".\living-ink\living-ink" -Destination "$HOME\.agents\skills\"
```

**From a `.skill` release archive:**
```powershell
Expand-Archive -Path ".\living-ink.skill" -DestinationPath "$HOME\.agents\skills\"
```

Confirm that `living-ink/SKILL.md` exists in your target skills folder.

</details>

### 2. Trigger It in Conversation

Attach or point to a still illustration (`.jpg` or `.png`) and ask your agent:

> *"Animate this illustration so the wings flap very slightly and slowly."*
>
> *"Turn this ink drawing into a standalone HTML page with gently rippling water."*
>
> *"Build an animated React/TypeScript hero component from this picture, keeping the original colors."*

---

## Templates & Recipes Included

| Asset | Format | What It Demonstrates |
| :--- | :--- | :--- |
| `CraneFlock.tsx` | React + TSX | Hinged wings, multi-depth flock, ink fade-in, clouds, air trails, parallax, click gust |
| `koi-swimming.template.html` | Standalone HTML | Travelling-wave swimming, clean paper plate, ripple clusters |
| `koi-alive.template.html` | Standalone HTML | Cursor flee, click rings, tail ripples, floating petals, ink-bloom opening |
| `rowing-boat.template.html` | Standalone HTML | Layered hull/water/rower, row-displaced water, IK oars with blades |

---

## How the Workflow Works

| Step | Action | Tool / Output |
| :--- | :--- | :--- |
| **1. Restraint** | Match resting pose to the original; default to subtle motion | `SKILL.md` |
| **2. Measure** | Read exact pixel pivots & outlines on a coordinate grid | `scripts/grid_zoom.py` |
| **3. Cut Layers** | Extract 4x hi-res RGBA layers + bounding boxes + preview | `scripts/extract_layers.py` |
| **4. Animate** | Adapt a template & add incommensurate organic variation | `references/motion-recipes.md` |
| **5. Verify** | Render headless Chromium frames & inspect contact sheet | `scripts/render_frames.py` |
| **6. Deliver** | Bundle offline HTML or smoke-tested React/TSX component | `inline_html.py` / `tsx_smoke_test.py` |

<details>
<summary>CLI Script Reference</summary>

```bash
# 1. Crop & grid an image region to read exact pixel coordinates
python living-ink/scripts/grid_zoom.py IMAGE x0 y0 x1 y1 --zoom 4

# 2. Extract 4x RGBA layers from a JSON spec (see assets/crane_spec.json or rowing_spec.json)
python living-ink/scripts/extract_layers.py SPEC.json OUT_DIR

# 3. Render headless Chromium screenshots & contact sheet at specific timestamps
python living-ink/scripts/render_frames.py PAGE.html --times 0 1.5 3 --step 0.05 --sheet

# 4a. Bundle into a single offline HTML file (uses three@0.128.0 global build)
python living-ink/scripts/inline_html.py TEMPLATE.html OUT.html --three path/to/three.min.js --png NAME=layer.png --json META=layers/layers.json

# 4b. Smoke-test a React/TSX component (strict tsc -> esbuild -> headless Chromium)
python living-ink/scripts/tsx_smoke_test.py Component.tsx --public DIR
```

</details>

---

## Repository Structure

```text
.
├── living-ink/
│   ├── SKILL.md                    # Core workflow, conventions, and delivery checklist
│   ├── references/
│   │   ├── motion-recipes.md       # Motion recipes, organic variation, and detail menu
│   │   └── pitfalls.md             # Symptom -> cause -> fix troubleshooting guide
│   ├── assets/                     # Starter TSX/HTML templates & example layer specs
│   └── scripts/                    # Python helpers for grid zoom, layer cutting, rendering & testing
├── .gitignore
├── LICENSE
└── README.md
```

---

## Prerequisites

- **Python 3.8+** with `Pillow` and `numpy` (for `grid_zoom.py` and `extract_layers.py`)
- **Playwright** with Chromium installed (for `render_frames.py` and `tsx_smoke_test.py`)
- **Node.js & npm** (for `tsx_smoke_test.py`, and `three@0.128.0` if bundling `three.min.js`)

---

## Contributing & License

Contributions, bug fixes, and new motion recipes or templates are welcome—feel free to open an issue or submit a pull request.

Licensed under the [MIT License](LICENSE).
