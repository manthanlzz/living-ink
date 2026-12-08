---
name: living-ink
description: Turn a flat illustration (a JPG/PNG the user uploads - ink drawing, stencil, clip-art, watercolour, bird/boat/plant/animal artwork) into a living, subtly animated scene built with three.js, delivered as a standalone HTML page or a React/TypeScript (TSX) component for a hero section. Cuts the picture into layers (wings, body, oars, water), animates them (flapping, rowing, bobbing, rippling water, drifting clouds, air trails, parallax, gust-on-click, ink fade-in) while keeping the original look. Use this whenever the user wants an image "moving", "alive", "animated", "flapping", "with waves/clouds", wants "the same" treatment as a previous animated image, or wants an animated hero/banner/landing-page graphic from a still picture, even if they never say three.js, WebGL, layers or parallax.
---

# Animate an illustration

The user gives you a still picture and wants it to move. The goal is an animation that feels hand-made and organic, that is **recognisably their picture at rest**, and that actually runs when they open it. Everything below comes from doing this end-to-end twice (a rowing boat with moving water, and a flock of five cranes) and fixing real problems along the way.

## Workflow

1. **Understand the ask, then pick a restraint level.** Decide which parts should move and how much. Unless the user asks for big motion, default to *subtle and slow*: wings a few degrees, 5-6 s per beat. (When the user said "very slight and slow" the right wing sweep was ~6-8 degrees; the first, too-big version at 100+ degrees was rejected.) The picture at rest must equal the original; animation is an offset from pose 0. Ask at most one short question, only if the target format is truly unclear.
2. **Look at the image properly.** `view` it, then read exact coordinates: `scripts/grid_zoom.py IMAGE x0 y0 x1 y1 --zoom 4`. Write down joints/pivots (shoulder, oarlock, hips), tips, and the outlines of the parts that will move. Repeated subjects are often the same drawing at different scales - measure one and offset the others.
3. **Cut layers.** Write a spec and run `scripts/extract_layers.py SPEC.json OUT/`. Start from `assets/crane_spec.json` (colour artwork on a flat background) or `assets/rowing_spec.json` (black ink, erased oars, shared canvas, overlapping seam). **Always `view` OUT/preview.png** and fix polygons until each layer contains only what should move with it (see `references/pitfalls.md`, "layer cutting").
4. **Choose motions** from `references/motion-recipes.md` (hinged wings, water-row displacement, IK oars, bob/roll, head dip, ...). Use the closest template as the starting point instead of writing the scene from scratch:
   - `assets/CraneFlock.tsx` - complete React + TypeScript + three.js component: hinged wings, depth (5 birds at different distances), ink fade-in, clouds, air trails, feathers, distant specks, mouse/tilt parallax, click gust, cleanup, reduced-motion, pause off-screen. Adapt `META`, `FLOCK`, `SRC_PTS`.
   - `assets/koi-swimming.template.html` + `assets/koi_build_layers.py` - photographed ink painting: per-fish layers, clean paper plate, ripple clusters, travelling-wave swimming. Placeholders `/*__THREE__*/ /*__TEX__*/ /*__META__*/` (TEX = JSON map name -> data URI, built from the layer PNGs; META = layers/meta.json).
   - `assets/koi-alive.template.html` - the koi scene plus interaction and life: cursor flee, click rings, tail ripples, petals, endless swim with late arrivals, soft shadows, ink-bloom opening, shimmer (white background; no paper plate).
   - `assets/rowing-boat.template.html` - standalone page: layered hull/water/rower, row-displaced water, IK oars with blades, blade ripples. Placeholders `__HULL__ __WATER__ __ROWER__` and `/*__THREE__*/`.
5. **Make organic, not mechanical.** Give every moving thing its own personality (period, amplitude, phase, skew, drift frequencies - all incommensurate), integrate wingbeat phase so tempo wanders, add glide pauses. Identical loops read as fake. (recipes section "Organic variation")
6. **Verify by looking.** `scripts/render_frames.py PAGE --times 0 1.5 3 --step 0.05 --sheet` and `view` the frames at rest, at motion extremes, and in close-up (crop + zoom). Compare frame 0 against the original image. This step found real bugs every time (seam hairline, legs wobbling with a wing, hard cloud edges, near-invisible specks). Check the console output is clean.
7. **Offer extras, one batch.** If the user asks "what more can we add", offer from the menu in `references/motion-recipes.md` ("Detail menu") and build exactly the ones they pick.
8. **Deliver.**
   - *Standalone HTML:* `scripts/inline_html.py TEMPLATE OUT --three three.min.js --png NAME=file.png ...` (three@0.128.0 global build; works offline).
   - *Hero-page component (TSX):* ship `Component.tsx` + the PNG layers (they are too big to paste inline) under `public/<folder>/`, plus a zip. Run `scripts/tsx_smoke_test.py Component.tsx --public DIR` (strict tsc + bundle + headless run + click) and only then present. Give setup steps (`npm i three`, `@types/three`, copy folder, usage snippet with `className="hidden md:block"`), and note the canvas is transparent so match the hero background to the artwork's own (the cranes used #f6f6f6).
   - Present files with `present_files`.
9. **Be honest about what was verified.** Headless software-GL frames and scripted interaction are real evidence; they are not the same as watching it run on the user's machine or phone. Say which is which, and name anything untested (touch, tilt).

## Scripts (all tested)

| script | use |
|---|---|
| `grid_zoom.py` | gridded zoom crop to read pixel coordinates |
| `extract_layers.py` | spec -> hi-res RGBA layers + `layers.json` boxes + `preview.png`; modes `color` / `ink`; polygons, `erase` lines, overlapping parts, orphan-fragment handling, shared `canvas` |
| `render_frames.py` | headless Chromium screenshots at chosen times (with `--step` for time-integrated state, `--eval` for mouse/gust), contact sheet, console errors |
| `inline_html.py` | embed three.js + base64 layers into a template page |
| `tsx_smoke_test.py` | strict TypeScript compile, bundle, run and screenshot a React component |

## Key conventions (they prevent whole classes of bugs)

- Scene units are **source-image pixels**; orthographic camera `OrthographicCamera(0, W, 0, -H)`; world y = -(pixel y). Each layer is a plane placed at its `layers.json` box, deformed in the vertex shader around pivots given in source pixels. This keeps coordinates identical to what you measured.
- Hi-res layers (4x) + `smoothstep` on alpha in the fragment shader gives clean vector-like edges when scaled up. Do not use the raw upscaled alpha.
- Layers share colours with the page: draw far things hazier by mixing toward the background colour, not by lowering alpha.
- Always include `prefers-reduced-motion` (still frame), `devicePixelRatio` cap, and for components: dispose everything on unmount and pause when off-screen.
- Keep the original image's colours unless told otherwise (user explicitly asked: "keep the color from the original image").

## Reference files

- `references/motion-recipes.md` - how each motion is built, tuned numbers, organic-variation recipe, atmosphere/interaction recipes, detail menu.
- `references/pitfalls.md` - symptom -> cause -> fix list from real failures: layer cutting, rendering, three.js versions, headless testing.
