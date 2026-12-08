# Motion recipes

Table of contents: 1 Principles | 2 Hinged wing/limb | 3 Body life | 4 Water | 5 Boat + rower + oars | 6 Organic variation | 7 Depth | 8 Atmosphere | 9 Interaction | 10 Detail menu | 11 Tuned numbers

## 1 Principles
- Pose 0 is the drawing. Every animated value is an offset that is zero (or small) in the rest pose, so a still frame matches the source.
- Small, slow motion looks expensive; big fast motion looks like a cartoon. Start at the low end of the ranges below and increase only if asked.
- Put motion in the **vertex shader** (rotate vertices of a subdivided plane about a pivot) so bending is possible and there are no seams.

## 2 Hinged wing / limb (vertex shader)
Wing layer = plane subdivided ~22x22. Uniforms: `uPivot` (joint in source px, y negated), `uAngle`, `uBend`, `uR` (wing length).
```glsl
vec2 r = p - uPivot; float t = clamp(length(r)/uR, 0.0, 1.3);
float a = uAngle + uBend*t*t;               // tip lags the root = flexible feather
p = uPivot + mat2(cos(a),-sin(a),sin(a),cos(a))*r;   // (written component-wise in the templates)
```
- Angle curve: `f = 0.5-0.5*cos(ph + skew*sin(ph))`; `skew` makes the downstroke faster than the recovery (or the reverse).
- Far wing: same curve delayed by `lag` (0.25-0.9 rad) and its own amplitude.
- Bend: `-0.05*sin(ph)*env` for subtle; `-0.28..-0.55` only for big flaps.
- Positive angle = counter-clockwise on screen (y-up world). A wing drawn pointing up that should sweep down/back rotates counter-clockwise.
- Body counter-motion: lift `-sin(ph-0.2)*lift` (body rises on the downstroke), slight tilt `rot`, legs trail with `legs*amp*sin(ph-1.0)` weighted by distance behind the shoulder, neck/head weighted ahead of it.
- Head dip: add `pow(clamp((x-shoulderX)/(len*1.5),0,1),2.2)*uHead` to y; `uHead = 0.9*sin(a)*sin(b) - 2.4*pow(max(0,sin(c)),8)` (slow wander + occasional dip).

## 3 Body life
Bob (`sin` 1.3 Hz-ish), roll (<=0.02 rad), sway (<=10 px), surge synchronised with the stroke (+/-1.6 px). Group them in one transform about the waterline/centre-of-mass pivot.

## 4 Water (fragment shader, no geometry)
Displace each pixel row sideways; amplitude grows with depth below the seam:
```glsl
float r=(1.0-uv.y)*H, d=clamp((r-SEAM)/(H-SEAM),0.,1.);
float sx=(sin(r*0.5-t*2.4)*1.5+sin(r*0.21+t*1.3)*1.1)*(0.4+d*1.5);
float sy=sin(x*0.07+t*1.7)*0.9*d + bob*(1.0-d*0.6);   // bob term matches the boat at the seam
uv.x-=sx/W; uv.y+=sy/H;
```
- Split the picture at the waterline into `hull` and `water` layers and **overlap them by 2 rows**, or a hairline shows when they bob differently.
- Add drifting lens-shaped dashes (black, low alpha, fading near edges) for extra surface ripples.

## 5 Boat + rower + oars
- Layers: `hull` (+ gunwale), `rower` (torso/arms/head cut as a polygon), `water`. Erase the original oars (extract spec `erase`) and redraw them as thin quads.
- Rower leans about the hips: `lean = k*(k>0?0.24:0.32)`, `k = sin(ph) + 0.25 sin(2ph-0.6)`, plus small slide.
- **Oar by inverse kinematics:** the oar passes through the oarlock and the hand. `d = (angle(lock->hand_now) - angle(lock->hand_rest))*3.0`. Rotate the outboard segment about the lock by `d`; draw lock->hand as the inboard segment. Other oar rotates by `-d` (both blades dip together). Add a leaf-shaped blade at each tip and an expanding elliptical ring (opacity from blade-down amount) at the water.
- Stroke ~3 s.

## 5b Swimming fish (see assets/koi-swimming.template.html)
Each fish is one subdivided plane (28x28) with its own axis (`uHead`, `uDir` head->tail, `uL`). Vertex shader: `u = dot(p-head,dir)/L`; lateral offset `amp*(0.14+pow(smoothstep(0,1,u),1.35))*sin(phase - k*u)` with `k = 2pi*(0.8..1.05)` (travelling wave, strongest at the tail); `amp = 0.04-0.058*L` (about +-2 degrees at the tail: subtle). Fins: displace pixels with large lateral distance near u 0.05-0.7 by a small sin with opposite sign per side. Plus yaw about the centroid (+-0.016-0.036 rad), slow drift along/across the axis (1-3.4 px), a faint shared current, surge `0.7*sin(2*phase)`. Darker (nearer) fish a little livelier. Ripples: each cluster drawn twice, scale `1 +- grow` about its centre, half a cycle apart, alpha `sin(pi p)^1.1` so rings keep spreading and fading (8.5-12.5 s).

## 5c Making a school of fish feel alive (assets/koi-alive.template.html - full working example)
- **Cursor/tap flee:** per-fish spring-damper `off` (px) and `vel`. Hover: accel `away*230*(1-d/150)^2`; spring `-0.25*off`; damping `exp(-1.6 dt)` -> slow regroup (several seconds). Prefer forward/sideways escape: remove 70% of the backward component (`awayDir`). Swim harder while fleeing (phase rate x up to 1.9). Turn toward the glide direction (`yaw = -clamp(angle,+-0.45)*smoothstep(speed/30)*0.8`).
- **Click/tap ring:** pooled shader quads, ring radius `R*(1-(1-p)^2)`, three nested rings with a broken, slightly wobbling edge, alpha `(1-p)^1.25`; nearby fish get a yaw kick away from it (spring `yawK`, clamp 0.35 rad) and a small impulse.
- **Tail/snout ripples:** every 10-26 s per fish, small ring (R 34-56) at head or tail point (+ current offset).
- **Petals:** leaf shape with a vein, drift velocity relaxes toward a slow current; a passing ring front pushes and spins it (`exp(-((dist-R)/18)^2)*ringAlpha`); fish nudge it; respawn at the far edge.
- **Endless swim:** every fish scrolls up at 4.6-7.5 px/s; position `mod(baseY - scroll + MARG, H+2*MARG) - MARG`. MARG must exceed half the sprite length so the wrap happens fully off-screen (verify by logging position jumps > 300 px that happen while on-screen: must be none). New x chosen at each wrap. **A school that only re-enters after leaving the top leaves a long empty gap**, so add late arrivals: copies of existing fish (every other one mirrored by flipping the plane about its centre and mirroring head/dir/centre) that start just below the frame (`baseY < H+MARG-6`, otherwise `mod` throws them to the top) and enter at staggered times.
- **Soft shadows:** second mesh sharing the fish uniforms (same deformation), 5x5 weighted blur in the fragment shader, pale blue-grey, alpha 0.12-0.21, offset (+8..15, +13..22) px, nearer fish further from their shadow.
- **Ink bloom:** per-fish `uRev`; `smoothstep(0,0.62, uRev*1.95 - dist/(0.55 L)*0.85 + (noise-0.5)*0.5)` with low-frequency noise (0.045/0.11) - high-frequency noise or a narrow smoothstep looks blocky/pixelated.
- **Shimmer on white:** only darker-than-white is possible, so use a cool grey (0.55,0.62,0.72) network of thin warped sine ridges, alpha <= 0.035, masked to the area under the school.
- Reduced motion: no listeners, no scroll, late arrivals stay below the frame, everything revealed.

## 6 Organic variation (this is what makes it feel alive)
Per-individual config: `T` (period 4.7-8.2 s), `ph`, `amp`, `amp2`, `lag`, `skew`, `wob` (tempo wobble), `env` (glide depth), `lift`, `rot`, `dx/dy` drift as sums of two sines with incommensurate frequencies (0.13-0.5 rad/s).
- Integrate phase: `phase += dt*2pi/T*k`, `k = 1 + wob*sin(t*f1+p) + wob/2*sin(t*2.3*f1+1.7p)`.
- Glide envelope: `env = env0 + (1-env0)*(0.5+0.5*sin(t*envF*2pi+ph))`, multiplies wing sweep so each individual sometimes almost glides.
- Never share a phase between individuals; never use exactly repeating periods.

## 7 Depth
For N individuals use one drawing at several scales: `scale` (0.40-1.0), `haze` (0-0.45, mix colour toward background), slower beat and smaller drift for far ones, draw far->near (`renderOrder`). Implement scale and offset in the vertex shader about each individual's anchor (`p = anchor + rot*(p-anchor)*uS + uOff`).

## 8 Atmosphere
- **Ink-wash clouds:** large planes with fbm noise stretched horizontally (`uv.x*2.4`, `uv.y*6.5` plus a finer layer), `smoothstep(0.40,0.80,...)`, elliptical envelope, grey (0.60,0.61,0.64), alpha 0.2-0.34, drift via time offset. **Fade alpha to 0 near the canvas edges** or a hard line shows on the page.
- **Air trails:** 3 tapered ribbons per bird from feet/back/far wing tip, direction opposite to flight (`-(cos a, sin a)`), 36-segment plane, vertex-shader wave `amp*u*u*sin(u*5-t*0.9+ph)`, alpha `fade(u)*flow(u,t)*pulse(t)` x 0.3.
- **Feather:** every 8-17 s one drops from a (nearer-weighted) bird; pendulum sway, tumble by `scale.x=|cos|` (min 0.3), fall 4.5-7.5 px/s, fade in 1 s / out 2.8 s.
- **Distant specks:** 6 chevron shapes (3 as a loose group), alpha 0.38-0.5, size 3-7 px, flap `scale.y = s*(0.2+0.8*sin)`, cross slowly and wrap off-screen. Too small/pale = invisible (first attempt was).
- **Ink-spread reveal:** per-bird `uRev` 0->1 over 3.2 s with staggered delays (nearest first); fragment `rev = smoothstep(0,0.32, uRev*1.7 - dist/120*0.9 + (noise-0.5)*0.6)` multiplies alpha.

## 9 Interaction
- **Parallax:** mouse (not touch) or `deviceorientation`. Offset = `-PAR.x*(2+14*d)`, `PAR.y*(1+7*d)` where `d` = depth 0 (far) .. 1 (near); clouds `1.2..4` px. Smooth with `1-exp(-dt*3)`. iOS needs `DeviceOrientationEvent.requestPermission()` inside a user gesture (first tap).
- **Gust:** on pointerdown store `{t0,x,y}`; strength at a point `a = t - t0 - dist/240; v = (1-exp(-5a))*exp(-0.9a)*1.7` (a>0). Nearby birds: phase speed x(1+0.8 r), env +0.9 r, lift +1.4 r where `r = gust*(0.4+0.6 d)`; clouds drift x(1+9 g); trails amplitude x(1+1.6 g).

## 10 Detail menu (offer these when asked "what more can we add")
Mouse/tilt parallax, click gust, drifting feather, head/neck dip, distant specks, ink fade-in, faint sun/moon disc (pale red, echoes red accents), distant ink-wash mountains, paper grain + vignette, slow background colour shift, optional soft wind sound (off by default). Recommend: parallax, gust, feather, grain/sun. Build only what is chosen.

## 11 Tuned numbers (from approved results)
Wing sweep near 0.13 rad, far 0.09-0.14, period 4.7-8.2 s | body lift ~1 px | drift 1-1.7 px | gust response ~1 s | rowing stroke 3.2 s, lean 0.24-0.32 rad, oar sweep x3.0 | clouds alpha 0.2-0.34 | feather alpha 0.85 | canvas DPR cap 2.5-3.
