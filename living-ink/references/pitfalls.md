# Pitfalls (symptom -> cause -> fix)

## Layer cutting
- **Faint ghost wing edges stay behind after the wing is cut out** -> thin feather tips lie outside the hand-drawn polygon. Grow polygons 2 px (`grow`) and let `orphans.max_area` (~140 source px) move small stray fragments to the nearest part.
- **A leg/neck wobbles with the wing** -> the orphan step was too greedy and gave a *large* disconnected piece (a leg cut off by the polygon) to the wing. Only fragments under `max_area` move; big pieces stay on the body. Confirm in `preview.png`.
- **White bodies vanish on a light-grey background** -> use colour mode with a low threshold (12) + closing so near-white shapes count as foreground; white-on-grey is a subtle but real shape.
- **Speckled alpha from JPEG noise** -> islands filter (`min_island`), alpha threshold, and `smoothstep` in the shader.
- **Hairline at a split line (hull/water)** -> make the two layers overlap by 2 rows (`"exclusive": false`) and match the bob at the seam.
- **Jagged edges when scaled up** -> export 4x, blur alpha ~0.5 source px, `smoothstep(0.32,0.62,a)` in the shader.
- **Wing polygons guessed by eye are wrong** -> use `grid_zoom.py` on each subject; repeated subjects can reuse one polygon with an offset.

## Cutting subjects out of a photographed painting (koi example: assets/koi_build_layers.py)
- **Grey outline halo around every cut-out subject** -> alpha was measured against an *estimated* paper level while the clean paper plate already contains the soft wash near the subject, so the edge ring was darkened twice. Build the clean plate first, then compute `alpha = (plateLuma - luma)/(plateLuma - inkLuma)` against **that plate**. Check by compositing plate + layers and diffing against the original (mean diff should be ~1).
- **Smudged ring where a subject was removed from the paper** -> Telea/inpaint pulls the dark soft-edge pixels outward. Fill from clean neighbours only (normalised Gaussian convolution of `image*mask / mask`), dilate the kill zone ~7 px, feather the boundary, add faint grain.
- **Faint ripple lines swallowed by the paper's grey wash / noise** -> a plain threshold fails. Use a thin-feature filter (`gaussian(0.9) - gaussian(5)` of darkness), hysteresis, and an area filter; keep *every* ripple cluster as a layer, because anything erased from the plate but not re-drawn vanishes.
- **Head/tail swapped on some fish** -> width-based head detection is unreliable on brush-painted fish. Use a rule that fits the picture (here: heads are the ends nearer the top) and **draw the axes on an overlay and look**.
- **Rest pose must equal the painting** -> start every amplitude at 0 and ease in (`smoothstep(t/3)`); the page then opens as the exact still and gently wakes. Verify with a pixel diff at exactly the source size (a screenshot of a different size inflates the diff).

## Rendering
- **Clouds end in a hard vertical edge on the page** -> they extend past the canvas; fade alpha to 0 within ~70-80 px of the edges.
- **Specks / feather invisible** -> too small and pale at 1x; specks 3-7 px, alpha 0.38-0.5; feather min tumble scale 0.3.
- **Image looks flipped** -> camera y: use `OrthographicCamera(0,W,0,-H)` and negate y consistently; don't mix y-down pixel and y-up world values.
- **Far birds look like grey blobs on a white page** -> haze mixes toward the artwork's background colour; match the page background (#f6f6f6 for the cranes) or pass an opaque `background`.
- **Colours look washed/dark in modern three** -> ShaderMaterial outputs raw values (fine); only `MeshBasicMaterial` is colour-managed.

## three.js versions / packaging
- HTML standalone: use `three@0.128.0` `build/three.min.js` (global `THREE`). r160+ no longer ships a UMD min file.
- TSX: use npm `three` (tested 0.170) and `@types/three`; use `loader.loadAsync`, `performance.now()` clock (no `THREE.Clock`).
- `three.min.js` contains the text `__THREE__`; don't treat it as an unfilled template placeholder. It must not contain `</script`.
- Images are too large to paste in TSX: ship PNGs for `public/` and load by URL (`basePath` prop).
- Next.js: `'use client'`; create the WebGL scene only inside `useEffect`.
- Cleanup: cancel rAF, observers, listeners; dispose renderer, geometries, materials, textures. Pause with `IntersectionObserver`.

## Testing headlessly
- Use `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`; stop the page's own loop (`renderer.setAnimationLoop(null)`) and call `frame(t)` yourself.
- State integrated over time (phase, clouds, gusts) needs stepping: `render_frames.py --step 0.05`.
- Playwright's default mouse sits at (0,0) -> parallax is pushed to the left/top edge in screenshots. Move the mouse to the centre first (`--eval`) when judging composition.
- WebGL textures from `file://` can be blocked as cross-origin: serve over http (the smoke test does).
- Screenshots at 1x hide small details: crop + zoom 4-5x for specks, feathers, seams.

## Communication
- Report what was checked headlessly (frames, console, scripted click) separately from what was not (live playback, touch, device tilt).
- If the user rejects the motion as too big, reduce amplitude by ~10x and slow the period; keep the rest. If they say "same as before", reuse the previous treatment on the new image.
