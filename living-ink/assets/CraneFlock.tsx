'use client';

/**
 * CraneFlock: five red-crowned cranes drifting through ink-wash clouds, rendered with three.js.
 *
 * Setup
 *   1. npm i three && npm i -D @types/three
 *   2. Copy the `cranes/` folder of PNGs into your `public/` directory (served at /cranes/*.png)
 *   3. <CraneFlock className="hidden md:block" />
 *
 * The canvas is transparent, so it sits on whatever background your hero already has.
 * The artwork was drawn on #f6f6f6, so that background looks closest to the original.
 */

import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface CraneFlockProps {
  /** URL folder that holds the PNG layers. Default: /cranes */
  basePath?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Parallax with the mouse / device tilt, and a gust on click or tap. Default: true */
  interactive?: boolean;
  /** Set a colour to paint an opaque background instead of leaving the canvas transparent. */
  background?: string | null;
}

/* ------------------------------------------------------------------ data */

type Box = [number, number, number, number]; // x, y, w, h in source-image pixels
type Pt = [number, number];
type SrcId = 'A' | 'B' | 'C';
interface Part { body: Box; near: Box; far: Box; pn: Pt; pf: Pt; rn: number; rf: number }

// Where each cut-out layer sits in the original 650x562 picture, plus the wing joints.
const META: Record<SrcId, Part> = {"A": {"body": [101, 309, 230, 142], "near": [162, 247, 145, 132], "far": [117, 308, 71, 88], "pn": [192, 366], "pf": [170, 380], "rn": 115, "rf": 85}, "B": {"body": [301, 189, 158, 62], "near": [349, 141, 70, 83], "far": [325, 157, 38, 71], "pn": [366, 212], "pf": [350, 216], "rn": 77, "rf": 56}, "C": {"body": [437, 428, 166, 55], "near": [491, 373, 72, 83], "far": [469, 389, 36, 71], "pn": [508, 444], "pf": [492, 448], "rn": 77, "rf": 56}};

const VX = 0, VY = 0, VW = 650, VH = 562;

interface Cfg {
  id: string; src: SrcId; s: number; haze: number; to: Pt | null;
  T: number; ph: number; amp: number; amp2: number; lag: number; skew: number;
  wob: number; wobF: number; env: number; envF: number; lift: number;
  rot: number; rotF: number; dx: [number, number, number, number]; dy: [number, number, number, number]; leg: number;
}

// Five birds at five distances, listed far to near so nearer birds draw on top.
// amp/amp2: near/far wing sweep (rad) | lag: far-wing delay | skew: downstroke vs upstroke shape
// wob: wingbeat tempo wobble | env: how deep the pauses go (1 = never pauses) | lift: body rise
// rot: body tilt | dx, dy: slow wandering drift [amp, freq, amp2, freq2]
const FLOCK: Cfg[] = [
  { id: 'D', src: 'A', s: 0.40, haze: 0.45, to: [168, 118], T: 8.2, ph: 2.6, amp: 0.10, amp2: 0.14, lag: 0.9, skew: 0.55, wob: 0.22, wobF: 0.31, env: 0.25, envF: 0.11, lift: 0.5, rot: 0.010, rotF: 0.17, dx: [1.4, 0.13, 0.6, 0.29], dy: [1.0, 0.17, 0.5, 0.41], leg: 70 },
  { id: 'E', src: 'B', s: 0.50, haze: 0.30, to: [562, 262], T: 6.6, ph: 4.4, amp: 0.08, amp2: 0.07, lag: 0.35, skew: -0.3, wob: 0.12, wobF: 0.47, env: 0.55, envF: 0.07, lift: 0.6, rot: 0.014, rotF: 0.23, dx: [1.1, 0.19, 0.5, 0.37], dy: [1.3, 0.14, 0.4, 0.33], leg: 48 },
  { id: 'C', src: 'C', s: 0.84, haze: 0.20, to: null, T: 5.3, ph: 3.7, amp: 0.15, amp2: 0.11, lag: 0.6, skew: 0.2, wob: 0.18, wobF: 0.27, env: 0.40, envF: 0.09, lift: 0.9, rot: 0.016, rotF: 0.21, dx: [0.9, 0.23, 0.7, 0.51], dy: [1.1, 0.19, 0.5, 0.37], leg: 48 },
  { id: 'B', src: 'B', s: 0.92, haze: 0.10, to: null, T: 4.7, ph: 1.9, amp: 0.11, amp2: 0.14, lag: 0.25, skew: -0.5, wob: 0.25, wobF: 0.37, env: 0.60, envF: 0.13, lift: 1.0, rot: 0.012, rotF: 0.29, dx: [1.0, 0.27, 0.5, 0.43], dy: [0.8, 0.31, 0.6, 0.23], leg: 48 },
  { id: 'A', src: 'A', s: 1.0, haze: 0, to: null, T: 6.4, ph: 0, amp: 0.13, amp2: 0.09, lag: 0.5, skew: 0.4, wob: 0.15, wobF: 0.21, env: 0.50, envF: 0.08, lift: 1.0, rot: 0.011, rotF: 0.15, dx: [1.2, 0.21, 0.5, 0.47], dy: [1.0, 0.27, 0.4, 0.39], leg: 70 },
];

// Ink fade-in order (seconds): the nearest crane appears first.
const REVEAL: Record<string, number> = { A: 0.4, B: 1.5, C: 2.3, E: 3.3, D: 4.3 };

// Points on each source crane where the air trails start (feet, back, far wing tip).
const SRC_PTS: Record<SrcId, Pt[]> = {
  A: [[112, 431], [148, 392], [122, 320]],
  B: [[312, 237], [344, 213], [339, 169]],
  C: [[454, 469], [486, 445], [481, 401]],
};
const TRAIL_ANGLE: Record<SrcId, number> = { A: 0.32, B: 0.10, C: 0.10 };

const CLOUDS = [
  { x: 150, y: 335, w: 360, h: 120, sp: 0.010, seed: 1.0, a: 0.34, z: -20 },
  { x: 545, y: 105, w: 280, h: 90, sp: 0.007, seed: 3.1, a: 0.25, z: -21 },
  { x: 370, y: 300, w: 320, h: 100, sp: 0.013, seed: 5.7, a: 0.28, z: -19 },
  { x: 560, y: 505, w: 320, h: 110, sp: 0.016, seed: 8.3, a: 0.34, z: -18 },
  { x: 110, y: 80, w: 260, h: 80, sp: 0.006, seed: 11.2, a: 0.2, z: -22 },
];

// A loose group of three plus a few singles crossing far away.
const SPECKS = [
  { x: 40, y: 44, v: 7.0, s: 6.5, a: 0.50 }, { x: 78, y: 60, v: 6.6, s: 5.5, a: 0.44 }, { x: 58, y: 78, v: 7.3, s: 5.0, a: 0.40 },
  { x: 430, y: 64, v: 5.4, s: 6.0, a: 0.46 }, { x: 250, y: 520, v: 8.0, s: 7.0, a: 0.40 }, { x: 610, y: 318, v: 6.0, s: 4.6, a: 0.38 },
];

/* --------------------------------------------------------------- shaders */

const SPRITE_VERT = /* glsl */ `
uniform vec2 uPivot,uAnchor,uOff;
uniform float uS,uRot,uHead,uAngle,uBend,uR,uLiftX,uLiftY,uLegAmp,uLegPh,uBX,uLen,uWing;
varying vec2 vUv;varying vec2 vW;
void main(){
  vUv=uv; vec2 p=position.xy; vW=p;
  if(uWing>0.5){
    vec2 r=p-uPivot; float t=clamp(length(r)/uR,0.0,1.3);
    float a=uAngle+uBend*t*t; float c=cos(a),s=sin(a);
    p=uPivot+vec2(c*r.x-s*r.y,s*r.x+c*r.y);
  }else{
    float legs=pow(clamp((uBX-p.x)/uLen,0.0,1.0),1.5);
    float neck=pow(clamp((p.x-uBX)/(uLen*1.2),0.0,1.0),1.5);
    p.y+=legs*uLegAmp*sin(uLegPh-1.0)-neck*uLegAmp*0.5*sin(uLegPh-0.4);
    p.y+=pow(clamp((p.x-uBX)/(uLen*1.5),0.0,1.0),2.2)*uHead; // head and neck dip
  }
  p+=vec2(uLiftX,uLiftY);
  vec2 q=p-uAnchor; float cr=cos(uRot),sr=sin(uRot);
  p=uAnchor+vec2(cr*q.x-sr*q.y,sr*q.x+cr*q.y)*uS+uOff;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.0,1.0);
}`;

const SPRITE_FRAG = /* glsl */ `
varying vec2 vUv;varying vec2 vW;uniform sampler2D map;uniform float uHaze,uRev;uniform vec2 uAnchor;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec4 c=texture2D(map,vUv);
  // ink spreading outward from the bird's centre when the page loads
  float d=length(vW-uAnchor)/120.0;
  float nz=vn2(vW*0.09)*0.6+vn2(vW*0.23)*0.4;
  float rev=smoothstep(0.0,0.32,uRev*1.7-d*0.9+(nz-0.5)*0.6);
  gl_FragColor=vec4(mix(c.rgb,vec3(0.9647),uHaze),c.a*rev);
}`;

const NOISE = /* glsl */ `
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.0,a=0.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+vec2(7.1,3.7);a*=0.5;}return s;}`;

const CLOUD_VERT = `varying vec2 vUv;varying vec2 vP;void main(){vUv=uv;vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
const CLOUD_FRAG = /* glsl */ `
varying vec2 vUv;varying vec2 vP;uniform float uT,uSp,uSeed,uA;${NOISE}
void main(){
  vec2 uv=vUv;
  float n=fbm(vec2(uv.x*2.4+uT*uSp+uSeed,uv.y*6.5+uSeed*1.7));
  float n2=fbm(vec2(uv.x*5.5-uT*uSp*1.7+uSeed*2.0,uv.y*15.0));
  float m=smoothstep(0.40,0.80,n*0.72+n2*0.36);
  float ex=(uv.x-0.5)*2.0,ey=(uv.y-0.5)*2.0;
  float e=1.0-smoothstep(0.2,1.0,sqrt(ex*ex*0.75+ey*ey*1.7));
  // fade out toward the canvas edges so the clouds never end in a hard line on your page
  float edge=smoothstep(0.0,80.0,vP.x)*smoothstep(0.0,80.0,${VW}.0-vP.x)*smoothstep(0.0,70.0,-vP.y)*smoothstep(0.0,70.0,${VH}.0+vP.y);
  float a=m*e*edge*uA*(0.88+0.12*sin(uT*0.23+uSeed*3.0));
  gl_FragColor=vec4(0.60,0.61,0.64,a);
}`;

const STREAK_VERT = /* glsl */ `
uniform vec2 uStart,uDir;uniform float uLen,uWid,uAmp,uPh,uT;varying float vU;
void main(){
  float u=position.x+0.5;vU=u;
  vec2 perp=vec2(-uDir.y,uDir.x);
  float taper=sin(3.14159*pow(u,0.8));
  float wave=uAmp*u*u*sin(u*5.0-uT*0.9+uPh)+uAmp*0.4*u*sin(u*11.0-uT*1.4+uPh*2.0);
  vec2 p=uStart+uDir*uLen*u+perp*(uWid*taper*position.y+wave);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.0,1.0);
}`;
const STREAK_FRAG = /* glsl */ `
varying float vU;uniform float uA,uT,uPh;
void main(){
  float fade=smoothstep(0.0,0.25,vU)*(1.0-smoothstep(0.45,1.0,vU));
  float flow=0.65+0.35*sin(vU*9.0-uT*1.8+uPh);
  float pulse=0.75+0.25*sin(uT*0.5+uPh*1.7);
  gl_FragColor=vec4(0.52,0.53,0.56,fade*flow*pulse*uA);
}`;

/* ----------------------------------------------------------------- types */

type Uni = Record<string, THREE.IUniform>;
interface Bird {
  c: Cfg; far: Uni; body: Uni; near: Uni;
  anchor: Pt; off: Pt; cur: Pt; pos: Pt; d: number;
  rv: number; gu: number; tt: number; phase: number;
}
interface Feather { m: THREE.Mesh; q: THREE.Mesh; on: boolean; t0: number; life: number; x0: number; y0: number; fall: number; drift: number; sa: number; sf: number; tum: number; ph: number; r0: number; L: number; alpha: number; par: number }

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sstep = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* ----------------------------------------------------------------- scene */

async function createScene(canvas: HTMLCanvasElement, wrap: HTMLElement, basePath: string, interactive: boolean, background: string | null) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: background === null });
  if (background === null) renderer.setClearColor(0x000000, 0); else renderer.setClearColor(new THREE.Color(background), 1);
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(VX, VX + VW, -VY, -(VY + VH), -10, 10);

  // load every layer once; birds D and E reuse the artwork of A and B at a different size
  const loader = new THREE.TextureLoader();
  const names: string[] = [];
  (['A', 'B', 'C'] as SrcId[]).forEach(k => ['body', 'near', 'far'].forEach(p => names.push(`${k}_${p}`)));
  const textures: Record<string, THREE.Texture> = {};
  await Promise.all(names.map(async n => {
    const t = await loader.loadAsync(`${basePath.replace(/\/$/, '')}/${n}.png`);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; textures[n] = t;
  }));

  const disposables: { dispose(): void }[] = [renderer, ...Object.values(textures)];
  const track = <T extends { dispose(): void }>(o: T) => { disposables.push(o); return o; };

  function sprite(tex: THREE.Texture, box: Box, wing: boolean, pivot: Pt | null, R: number, z: number): Uni {
    const [x, y, w, h] = box;
    const g = track(new THREE.PlaneGeometry(w, h, wing ? 22 : 26, wing ? 22 : 26));
    g.translate(x + w / 2, -(y + h / 2), 0);
    const u: Uni = {
      map: { value: tex }, uPivot: { value: new THREE.Vector2(pivot ? pivot[0] : 0, pivot ? -pivot[1] : 0) },
      uAngle: { value: 0 }, uBend: { value: 0 }, uR: { value: R || 100 },
      uLiftX: { value: 0 }, uLiftY: { value: 0 }, uLegAmp: { value: 0 }, uLegPh: { value: 0 }, uBX: { value: 0 }, uLen: { value: R || 100 },
      uWing: { value: wing ? 1 : 0 }, uAnchor: { value: new THREE.Vector2() }, uOff: { value: new THREE.Vector2() },
      uS: { value: 1 }, uRot: { value: 0 }, uHaze: { value: 0 }, uHead: { value: 0 }, uRev: { value: 1 },
    };
    const m = new THREE.Mesh(g, track(new THREE.ShaderMaterial({ uniforms: u, vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG, transparent: true, depthTest: false, side: THREE.DoubleSide })));
    m.renderOrder = z; scene.add(m);
    return u;
  }

  /* birds */
  const birds: Bird[] = [];
  let z = 10;
  for (const c of FLOCK) {
    const m = META[c.src];
    const far = sprite(textures[`${c.src}_far`], m.far, true, m.pf, m.rf, z++);
    const body = sprite(textures[`${c.src}_body`], m.body, false, null, c.leg, z++);
    const near = sprite(textures[`${c.src}_near`], m.near, true, m.pn, m.rn, z++);
    body.uBX.value = m.pn[0] + 4;
    const cx = m.body[0] + m.body[2] / 2, cy = m.body[1] + m.body[3] / 2;
    for (const u of [far, body, near]) {
      u.uS.value = c.s; u.uHaze.value = c.haze; u.uAnchor.value.set(cx, -cy);
      if (c.to) u.uOff.value.set(c.to[0] - cx, cy - c.to[1]);
    }
    birds.push({ c, far, body, near, anchor: [cx, -cy], off: c.to ? [c.to[0] - cx, cy - c.to[1]] : [0, 0], cur: [0, 0], pos: c.to ? [c.to[0], c.to[1]] : [cx, cy], d: clamp((c.s - 0.4) / 0.6, 0, 1), rv: 1, gu: 0, tt: 0, phase: c.ph });
  }

  /* clouds */
  const clouds = CLOUDS.map(d => {
    const g = track(new THREE.PlaneGeometry(d.w, d.h)); g.translate(d.x, -d.y, 0);
    const u: Uni = { uT: { value: 0 }, uSp: { value: d.sp }, uSeed: { value: d.seed }, uA: { value: d.a } };
    const m = new THREE.Mesh(g, track(new THREE.ShaderMaterial({ uniforms: u, vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthTest: false })));
    m.renderOrder = d.z; scene.add(m);
    return { u, m, baseA: d.a, amp: 1.2 + Math.abs(d.z + 22) * 0.7, ct: 0, cx: d.x, cy: d.y };
  });

  /* air trails */
  const streaks: { u: Uni; b: Bird; pt: Pt; baseA: number; baseAmp: number }[] = [];
  for (const b of birds) {
    SRC_PTS[b.c.src].forEach((pt, i) => {
      const ang = TRAIL_ANGLE[b.c.src];
      const len = (70 + i * 22 + ((b.c.ph * 7) % 18)) * b.c.s * (b.c.src === 'A' ? 1.2 : 1);
      const g = track(new THREE.PlaneGeometry(1, 1, 36, 1));
      const u: Uni = {
        uStart: { value: new THREE.Vector2() }, uDir: { value: new THREE.Vector2(-Math.cos(ang), -Math.sin(ang)) },
        uLen: { value: len }, uWid: { value: (1.5 + i * 0.3) * b.c.s }, uAmp: { value: (2.5 + i) * b.c.s },
        uPh: { value: b.c.ph * 2 + i * 1.9 }, uT: { value: 0 }, uA: { value: 0.3 * (1 - b.c.haze * 0.6) },
      };
      const m = new THREE.Mesh(g, track(new THREE.ShaderMaterial({ uniforms: u, vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG, transparent: true, depthTest: false, side: THREE.DoubleSide })));
      m.renderOrder = 5; m.frustumCulled = false; scene.add(m);
      streaks.push({ u, b, pt, baseA: u.uA.value, baseAmp: u.uAmp.value });
    });
  }

  /* drifting feathers + very distant birds */
  const fs = new THREE.Shape();
  fs.moveTo(0, -1); fs.bezierCurveTo(0.6, -0.5, 0.5, 0.3, 0.06, 1); fs.bezierCurveTo(-0.3, 0.4, -0.45, -0.5, 0, -1);
  const fg = track(new THREE.ShapeGeometry(fs)), qg = track(new THREE.PlaneGeometry(0.1, 2));
  const feathers: Feather[] = [0, 1].map(() => {
    const m = new THREE.Mesh(fg, track(new THREE.MeshBasicMaterial({ color: 0x8a8a8a, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })));
    const q = new THREE.Mesh(qg, track(new THREE.MeshBasicMaterial({ color: 0x4a4a4a, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })));
    m.add(q); m.renderOrder = 4; m.visible = false; scene.add(m);
    return { m, q, on: false, t0: 0, life: 0, x0: 0, y0: 0, fall: 0, drift: 0, sa: 0, sf: 1, tum: 1, ph: 0, r0: 0, L: 1, alpha: 1, par: 0 };
  });
  const sh = new THREE.Shape();
  sh.moveTo(-1, 0.1); sh.quadraticCurveTo(-0.5, 0.62, 0, 0); sh.quadraticCurveTo(0.5, 0.62, 1, 0.1); sh.quadraticCurveTo(0.5, 0.28, 0, -0.2); sh.quadraticCurveTo(-0.5, 0.28, -1, 0.1);
  const sg = track(new THREE.ShapeGeometry(sh));
  const specks = SPECKS.map((d, i) => {
    const m = new THREE.Mesh(sg, track(new THREE.MeshBasicMaterial({ color: 0x6c6c6c, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })));
    m.renderOrder = 3; scene.add(m);
    return { m, ph: i * 1.7, ...d };
  });

  /* interaction: parallax (mouse / tilt) and gusts (click / tap) */
  const PAR = { x: 0, y: 0, tx: 0, ty: 0 };
  const gusts: { t0: number; x: number; y: number }[] = [];
  let tNow = 0, last = 0, nextFeather = 7;
  const toScene = (e: PointerEvent): Pt => { const r = canvas.getBoundingClientRect(); return [VX + (e.clientX - r.left) / r.width * VW, VY + (e.clientY - r.top) / r.height * VH]; };
  const onMove = (e: PointerEvent) => { if (e.pointerType === 'touch') return; PAR.tx = clamp((e.clientX / innerWidth - 0.5) * 2, -1, 1); PAR.ty = clamp((e.clientY / innerHeight - 0.5) * 2, -1, 1); };
  const onLeave = () => { PAR.tx = 0; PAR.ty = 0; };
  const onTilt = (e: DeviceOrientationEvent) => { if (e.gamma == null) return; PAR.tx = clamp(e.gamma / 22, -1, 1); PAR.ty = clamp(((e.beta ?? 45) - 45) / 22, -1, 1); };
  let tiltOn = false;
  type DOE = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
  const askTilt = () => {
    const D = (window as unknown as { DeviceOrientationEvent?: DOE }).DeviceOrientationEvent;
    if (tiltOn || !D || typeof D.requestPermission !== 'function') return;
    tiltOn = true;
    D.requestPermission().then(r => { if (r === 'granted') addEventListener('deviceorientation', onTilt); }).catch(() => undefined);
  };
  const onDown = (e: PointerEvent) => { const [x, y] = toScene(e); gusts.push({ t0: tNow, x, y }); if (gusts.length > 6) gusts.shift(); askTilt(); };
  if (interactive) {
    addEventListener('pointermove', onMove); addEventListener('pointerdown', onDown); document.addEventListener('mouseleave', onLeave);
    const D = (window as unknown as { DeviceOrientationEvent?: DOE }).DeviceOrientationEvent;
    if (D && typeof D.requestPermission !== 'function') { addEventListener('deviceorientation', onTilt); tiltOn = true; }
  }
  // a gust spreads outward from the touch point and fades away
  const gustAt = (x: number, y: number) => {
    let v = 0;
    for (const g of gusts) { const a = tNow - g.t0 - Math.hypot(x - g.x, y - g.y) / 240; if (a > 0) v += (1 - Math.exp(-a * 5)) * Math.exp(-a * 0.9) * 1.7; }
    return Math.min(v, 1.5);
  };

  function spawnFeather(f: Feather) {
    let tot = 0; const w = birds.map(b => { const v = 0.4 + b.d; tot += v; return v; });
    let r = Math.random() * tot, b = birds[0];
    for (let i = 0; i < birds.length; i++) { r -= w[i]; if (r <= 0) { b = birds[i]; break; } }
    const rnd = Math.random;
    Object.assign(f, { on: true, t0: tNow, life: 11 + rnd() * 4, x0: b.pos[0] + b.cur[0] - 8 * b.c.s, y0: b.pos[1] - b.cur[1] + 5 * b.c.s,
      fall: 4.5 + rnd() * 3, drift: -(3 + rnd() * 3), sa: 8 + rnd() * 6, sf: 0.7 + rnd() * 0.4, tum: 1.1 + rnd() * 0.8, ph: rnd() * 6.28, r0: (rnd() - 0.5) * 0.8,
      L: 6 + 9 * b.d, alpha: 0.85 * (1 - b.c.haze * 0.4), par: b.d });
    f.m.visible = true;
  }

  /* one frame of the whole scene at time t (seconds) */
  function frame(t: number) {
    tNow = t; const dt = still ? 0 : Math.min(t - last, 0.1); last = t;
    const k2 = 1 - Math.exp(-dt * 3); PAR.x += (PAR.tx - PAR.x) * k2; PAR.y += (PAR.ty - PAR.y) * k2;
    const fade = still ? 1 : sstep((t - 0.3) / 4.5), fade2 = still ? 1 : sstep((t - 5) / 3);

    for (const b of birds) {
      const c = b.c, d = b.d;
      const gu = still ? 0 : gustAt(b.pos[0], b.pos[1]); b.gu = gu;
      const resp = gu * (0.4 + 0.6 * d);                       // a gust matters most to the nearest birds
      b.tt += dt * (1 + resp * 3);
      const k = 1 + c.wob * Math.sin(t * c.wobF + c.ph) + c.wob * 0.5 * Math.sin(t * c.wobF * 2.3 + c.ph * 1.7);
      b.phase += dt * Math.PI * 2 / c.T * k * (1 + resp * 0.8);  // phase is integrated so the tempo can drift
      const ph = b.phase;
      const env = Math.min(1.7, c.env + (1 - c.env) * (0.5 + 0.5 * Math.sin(t * c.envF * 6.28 + c.ph)) + resp * 0.9);
      const f = 0.5 - 0.5 * Math.cos(ph + c.skew * Math.sin(ph));
      const g = 0.5 - 0.5 * Math.cos(ph - c.lag + c.skew * Math.sin(ph - c.lag));
      const lift = -Math.sin(ph - 0.2) * c.lift * env + resp * 1.4;
      const ax = -PAR.x * (2 + 14 * d), ay = PAR.y * (1 + 7 * d);   // depth parallax: near birds shift most
      const dx = c.dx[0] * Math.sin(t * c.dx[1] + c.ph) + c.dx[2] * Math.sin(t * c.dx[3] + c.ph * 2.1) + ax;
      const dy = c.dy[0] * Math.sin(t * c.dy[1] + c.ph * 1.3) + c.dy[2] * Math.sin(t * c.dy[3] + c.ph * 0.7) + ay;
      const rot = c.rot * Math.sin(t * c.rotF + c.ph) + c.rot * 0.5 * Math.sin(ph - 0.6) * Math.min(env, 1);
      const rv = still ? 1 : sstep((t - (REVEAL[c.id] ?? 0)) / 3.2); b.rv = rv;
      const set = (u: Uni, ang: number, bend: number) => { u.uAngle.value = ang; u.uBend.value = bend; u.uLiftX.value = dx; u.uLiftY.value = lift + dy; u.uRot.value = rot; u.uRev.value = rv; };
      b.cur = [dx, lift + dy];
      set(b.near, f * c.amp * env, -0.05 * Math.sin(ph) * env);
      set(b.far, g * c.amp2 * env, -0.04 * Math.sin(ph - c.lag) * env);
      set(b.body, 0, 0);
      b.body.uLegAmp.value = 0.7 * Math.min(env, 1.2) + 0.2; b.body.uLegPh.value = ph;
      // now and then the head dips a little, with a slow wander in between
      const dip = Math.pow(Math.max(0, Math.sin(t * 0.23 + c.ph * 2.7)), 8);
      b.body.uHead.value = (0.9 * Math.sin(t * 0.37 + c.ph) * Math.sin(t * 0.23 + c.ph * 1.9) - 2.4 * dip) * (c.leg / 70);
    }

    for (const cl of clouds) {
      const gu = still ? 0 : gustAt(cl.cx, cl.cy);
      cl.ct += dt * (1 + gu * 9); cl.u.uT.value = cl.ct;
      cl.u.uA.value = cl.baseA * fade * (1 + gu * 0.35);
      cl.m.position.set(-PAR.x * cl.amp, PAR.y * cl.amp * 0.5, 0);
    }
    for (const s of streaks) {
      const b = s.b, c = b.c;
      const qx = s.pt[0] - b.anchor[0], qy = -s.pt[1] - b.anchor[1];
      s.u.uStart.value.set(b.anchor[0] + qx * c.s + b.off[0] + b.cur[0], b.anchor[1] + qy * c.s + b.off[1] + b.cur[1]);
      s.u.uT.value = b.tt; s.u.uA.value = s.baseA * (1 + b.gu * 0.7) * b.rv; s.u.uAmp.value = s.baseAmp * (1 + b.gu * 1.6);
    }

    if (!still && t >= nextFeather) { const f = feathers.find(x => !x.on); if (f) spawnFeather(f); nextFeather = t + 8 + Math.random() * 9; }
    for (const f of feathers) {
      if (!f.on) continue;
      const tt = t - f.t0; if (tt >= f.life) { f.on = false; f.m.visible = false; continue; }
      const x = f.x0 + f.drift * tt + Math.sin(tt * f.sf + f.ph) * f.sa * (0.4 + 0.6 * Math.min(1, tt / 2));
      const y = f.y0 + f.fall * tt + Math.sin(tt * f.sf * 2 + f.ph) * 1.2;
      f.m.position.set(x - PAR.x * (2 + 14 * f.par), -y + PAR.y * (1 + 7 * f.par), 2);
      f.m.rotation.z = Math.cos(tt * f.sf + f.ph) * 0.75 + f.r0;
      f.m.scale.set(f.L * 0.55 * Math.max(0.3, Math.abs(Math.cos(tt * f.tum + f.ph))), f.L, 1); // tumbles edge-on and flat
      const o = f.alpha * sstep(tt / 1.0) * (1 - sstep((tt - (f.life - 2.8)) / 2.8));
      (f.m.material as THREE.MeshBasicMaterial).opacity = o; (f.q.material as THREE.MeshBasicMaterial).opacity = o * 1.1;
    }
    for (const s of specks) {
      const x = ((s.x + s.v * t + 40) % (VW + 80)) - 40;
      s.m.position.set(x - PAR.x * 0.6, -(s.y + Math.sin(t * 0.5 + s.ph) * 2.5) + PAR.y * 0.3, 1);
      s.m.scale.set(s.s, s.s * (0.2 + 0.8 * Math.sin(t * 3.6 + s.ph * 2)), 1);
      (s.m.material as THREE.MeshBasicMaterial).opacity = s.a * fade2;
    }
    renderer.render(scene, cam);
  }

  /* sizing, loop, visibility */
  const size = () => {
    const w = wrap.clientWidth || 1, h = w * VH / VW;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.setSize(w, h, false);
    if (still) frame(0);
  };
  const ro = new ResizeObserver(size); ro.observe(wrap); size();

  let raf = 0, running = false, clockT = 0, prev = 0;
  const loop = (now: number) => { raf = requestAnimationFrame(loop); const dt = Math.min((now - prev) / 1000, 0.1); prev = now; clockT += dt; frame(clockT); };
  const start = () => { if (still || running) return; running = true; prev = performance.now(); raf = requestAnimationFrame(loop); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  const io = new IntersectionObserver(es => { es[0]?.isIntersecting ? start() : stop(); }); io.observe(wrap);   // pause when scrolled away
  if (still) frame(0);

  return () => {
    stop(); io.disconnect(); ro.disconnect();
    removeEventListener('pointermove', onMove); removeEventListener('pointerdown', onDown);
    document.removeEventListener('mouseleave', onLeave); removeEventListener('deviceorientation', onTilt);
    scene.traverse(o => { const m = (o as THREE.Mesh).material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.dispose()); });
    disposables.forEach(d => d.dispose());
  };
}

/* ------------------------------------------------------------- component */

export default function CraneFlock({ basePath = '/cranes', className, style, interactive = true, background = null }: CraneFlockProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current, canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let dispose: (() => void) | undefined, cancelled = false;
    createScene(canvas, wrap, basePath, interactive, background)
      .then(d => { if (cancelled) d(); else dispose = d; })
      .catch(err => console.error('CraneFlock failed to start', err));
    return () => { cancelled = true; dispose?.(); };
  }, [basePath, interactive, background]);

  return (
    <div ref={wrapRef} className={className} style={{ position: 'relative', width: '100%', aspectRatio: `${VW} / ${VH}`, ...style }}>
      <canvas ref={canvasRef} role="img" aria-label="Five red-crowned cranes flying slowly through soft clouds"
        style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}
