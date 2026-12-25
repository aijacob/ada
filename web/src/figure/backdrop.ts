import * as THREE from "three";
import { rng } from "./genome";
import type { Look } from "./look";

/**
 * What stands behind ADA: a digital Himalaya at the very back, a ring of light in front of it,
 * and ADA in front of both. The mountains are one static mesh (made once), the ring is a few
 * thousand vertices moved by the graphics card, so neither costs much more than the sky did.
 */

const WORLD_H = 2.5;

/* ------------------------------------------------------------------ the mountains */

/** Smooth value noise with a fixed seed: the same mountains every time. */
function makeNoise(seed: string) {
  const r = rng(seed);
  const N = 256;
  const table = Float32Array.from({ length: N * N }, () => r());
  const at = (x: number, y: number) => table[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  return (x: number, y: number) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const fx = x - xi,
      fy = y - yi;
    const u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
}

interface Peak {
  /** where the summit appears, left to right (0 is the middle of the picture) */
  x: number;
  /** how far away */
  z: number;
  /** summit height, foot radius, how steep it gets toward the top */
  h: number;
  r: number;
  steep: number;
  /** direction of its main ridges */
  turn: number;
}

/**
 * The great peaks, set to either side so the middle stays open for ADA. Their characters come
 * from the Himalaya: a broad three-sided pyramid, a fishtail with two summits, a steep tooth on
 * wide shoulders, and the long wall between them.
 */
const PEAKS: Peak[] = [
  // the fishtail
  { x: -1.78, z: 4.7, h: 1.3, r: 1.15, steep: 1.5, turn: 0.4 },
  { x: -1.5, z: 4.85, h: 1.14, r: 0.95, steep: 1.6, turn: 1.5 },
  // the ridge falling from it toward the valley, and the outer left
  { x: -1.08, z: 5.5, h: 0.92, r: 1.0, steep: 1.35, turn: 2.0 },
  { x: -2.5, z: 5.0, h: 0.95, r: 1.2, steep: 1.4, turn: 0.9 },
  // the great pyramid
  { x: 1.42, z: 5.5, h: 1.62, r: 1.75, steep: 1.28, turn: 0.15 },
  // the wall beside it, and the tooth
  { x: 0.92, z: 5.9, h: 1.08, r: 1.05, steep: 1.3, turn: 1.7 },
  { x: 2.2, z: 4.5, h: 1.05, r: 0.9, steep: 1.7, turn: 2.6 },
  { x: 2.85, z: 5.2, h: 1.0, r: 1.2, steep: 1.4, turn: 0.7 },
  // far behind ADA: the low saddle that closes the valley
  { x: 0.05, z: 6.7, h: 0.66, r: 1.8, steep: 1.2, turn: 0.6 },
];

/** How the view is projected: straight ahead over a valley. */
const VIEW = { focal: 4, eye: 0.46, horizon: -0.2, near: 1.0, far: 7.2 };

/** The land's height at a point; pure, so the shape can be checked. */
export function himalayaHeight(noise: (x: number, y: number) => number, X: number, Z: number): number {
  // warp the plan a little, so ridges wander instead of running straight
  const wx = X + (noise(X * 1.1 + 7, Z * 1.1) - 0.5) * 0.42;
  const wz = Z + (noise(X * 1.1, Z * 1.1 + 19) - 0.5) * 0.42;
  // ridged noise: knife-edge crests, open bowls between them
  let ridge = 0,
    amp = 0.5,
    f = 1.7,
    gate = 1;
  for (let i = 0; i < 4; i++) {
    let n = 1 - Math.abs(noise(wx * f + i * 13.7, wz * f + i * 5.1) * 2 - 1);
    n = Math.pow(n, 2.2);
    ridge += n * amp * gate;
    gate = Math.min(1, 0.25 + n * 1.3);
    f *= 2.13;
    amp *= 0.52;
  }
  let peaks = 0;
  for (const p of PEAKS) {
    const dx = wx - (p.x * p.z) / VIEW.focal,
      dz = wz - p.z;
    const d = Math.hypot(dx, dz);
    if (d > p.r * 1.3) continue;
    // three great ridges run down from each summit, with hollow faces between them
    const arms = Math.pow(0.5 + 0.5 * Math.cos((Math.atan2(dz, dx) + p.turn) * 3), 2.5);
    const e = Math.min(1, (d / p.r) * (1.22 - 0.5 * arms));
    peaks = Math.max(peaks, p.h * Math.pow(1 - e, p.steep));
  }
  // foothills: low in front, open in the middle where ADA stands
  const away = Math.min(1, Math.max(0, (Z - VIEW.near) / 2.6));
  const valley = 1 - 0.7 * Math.exp(-((X / (0.3 * Z)) ** 2));
  const roll = noise(X * 0.8 + 31, Z * 0.8 + 3) * 0.2 * (1 - away);
  const hills = (roll + Math.pow(ridge, 1.3) * (0.1 + 0.44 * away * away)) * valley;
  // gullies and spurs cut the flanks; the summits themselves stay clean and sharp
  const cut = (ridge - 0.36) * 0.5 * Math.min(1, peaks * 1.9) * (1 - 0.6 * Math.min(1, peaks / 1.3));
  return Math.max(0, hills * (1 - Math.min(0.85, peaks * 0.75)) + peaks + cut);
}

/** The land is modelled this wide (width over height); narrower screens see the middle of it. */
const WIDE = 2.6;

const mountainVert = /* glsl */ `
attribute float aDepth;   // distance
attribute float aHeight;
attribute vec4 aFace;     // the facet's direction, and its own number
attribute float aCorner;  // which corner of the facet
uniform float uAspect;
uniform float uTime;
uniform float uDrift;
uniform vec2 uGaze;
uniform float uRise;
uniform float uTall;
varying float vH;
varying float vZ;
varying vec4 vFace;
varying vec3 vCorner;
varying vec2 vS;
const float HALF = ${(WORLD_H / 2).toFixed(3)};
void main() {
  float z = aDepth;
  // the mountains come up one after another, nearest first
  float up = smoothstep(0.0, 1.0, uRise * 1.7 - (z - ${VIEW.near.toFixed(2)}) * 0.12);
  float h = aHeight * up;
  // tall screens draw the peaks closer together, so they stay in the picture
  float x = position.x * ${WIDE.toFixed(2)} * HALF * clamp(uAspect / 1.55, 0.42, 1.0);
  x += (sin(uTime * 0.05) * 0.10 * uDrift - uGaze.x * 0.06) * (4.0 / z - 0.55);
  float y = ${VIEW.horizon.toFixed(2)} + (h * uTall - ${VIEW.eye.toFixed(2)}) * ${VIEW.focal.toFixed(1)} / z - uGaze.y * 0.02 * (4.0 / z);
  vH = aHeight;
  vZ = z;
  vFace = aFace;
  vCorner = vec3(aCorner < 0.5 ? 1.0 : 0.0, aCorner > 0.5 && aCorner < 1.5 ? 1.0 : 0.0, aCorner > 1.5 ? 1.0 : 0.0);
  vS = vec2(x, y);
  // always behind everything else, but sorted among themselves
  float far = mix(0.90, 0.998, (z - ${VIEW.near.toFixed(2)}) / ${(VIEW.far - VIEW.near).toFixed(2)});
  gl_Position = vec4(x / (uAspect * HALF), y / HALF, far, 1.0);
}
`;

const mountainFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uBg;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uCore;
uniform float uLines;     // contour lines per unit of height
uniform float uLineGlow;
uniform float uSnow;
uniform float uSunset;
uniform float uMist;
uniform float uVoice;
uniform float uPulse;
uniform float uBright;
uniform vec2 uClear;      // where ADA stands (x), and how much to quieten behind her
varying float vH;
varying float vZ;
varying vec4 vFace;
varying vec3 vCorner;
varying vec2 vS;

void main() {
  vec3 n = vFace.xyz;
  float own = vFace.w;
  // low sun from the right, a cool sky from above
  float sun = max(dot(n, normalize(vec3(0.74, 0.36, -0.57))), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  float left = max(-n.x, 0.0);
  float dist = clamp((vZ - 1.0) / 6.2, 0.0, 1.0);
  float snowline = smoothstep(0.24, 0.62, vH + (own - 0.5) * 0.16 + (n.y - 0.6) * 0.25);
  float summit = smoothstep(0.78, 1.45, vH);

  // rock in shadow, then snow: cold where the sun can't reach, bright where it can
  vec3 rock = uBg * 0.35 + uPrimary * (0.012 + 0.030 * sky + 0.035 * sun);
  vec3 cold = mix(uPrimary, uCore, 0.08) * (0.022 + 0.060 * sky);
  vec3 lit = mix(uPrimary, uCore, 0.55) * pow(sun, 2.1) * 0.40;
  vec3 col = mix(rock, cold + lit, snowline * min(uSnow, 1.0)) * mix(1.0, max(uSnow, 1.0), snowline);
  // the last light, only on the very top
  col += uAccent * pow(sun, 2.2) * summit * 0.36 * uSunset;
  col *= 0.86 + 0.28 * own;

  // the edges of the facets, and a grain of light where they meet
  vec3 fw = fwidth(vCorner);
  vec3 e3 = smoothstep(vec3(0.0), fw * 1.35, vCorner);
  float edge = 1.0 - min(min(e3.x, e3.y), e3.z);
  edge *= 1.0 - smoothstep(0.22, 0.5, max(max(fw.x, fw.y), fw.z)); // too small to tell apart: fade out
  float top = max(max(vCorner.x, vCorner.y), vCorner.z);
  float node = smoothstep(1.0 - 2.6 * max(max(fw.x, fw.y), fw.z), 1.0, top) * step(0.62, own);
  float twinkle = 0.5 + 0.5 * sin(uTime * (0.7 + own * 2.0) + own * 50.0);
  // contour lines on the heights
  float c = vH * uLines;
  float w = fwidth(c) + 1e-5;
  float line = (1.0 - smoothstep(0.4, 1.3, abs(fract(c - 0.5) - 0.5) / w)) * (1.0 - smoothstep(0.25, 0.7, w)) * smoothstep(0.12, 0.4, vH);
  // light climbs the slopes; her voice sends it up faster and brighter
  float band = smoothstep(0.84, 1.0, fract(vH * 0.75 - uTime * 0.045)) + uVoice * 1.4 * exp(-pow((vH - uPulse) * 5.0, 2.0));
  vec3 lineCol = mix(uPrimary, uAccent, summit * 0.7 * min(1.0, uSunset));
  col += lineCol * (edge * (mix(0.034, 0.10, smoothstep(0.1, 0.5, dist)) + 0.10 * left + 0.26 * band) + line * (0.04 + 0.13 * band)) * uLineGlow * mix(1.15, 0.75, dist);
  col += mix(uPrimary, uCore, 0.7) * node * twinkle * (0.32 + 0.9 * band) * mix(0.45, 1.0, smoothstep(0.08, 0.35, dist)) * uLineGlow;

  // valley mist: thickest low down and far away
  float mist = clamp((exp(-vH * 3.1) * 0.95 * smoothstep(0.16, 0.6, dist) + dist * 0.10) * uMist, 0.0, 0.94);
  col = mix(col, uBg * 0.7 + uPrimary * 0.085, mist);

  // quiet behind ADA and toward the talk bar, so she and her words stay clear
  col *= 1.0 - uClear.y * exp(-pow((vS.x - uClear.x) / 0.62, 2.0));
  col *= smoothstep(-1.35, -0.3, vS.y) * 0.8 + 0.2;
  gl_FragColor = vec4(col * uBright, 1.0);
}
`;

function mountainGeometry(cols: number, rows: number): THREE.BufferGeometry {
  const noise = makeNoise("himalaya");
  const r = rng("facets");
  // the corners of the facets, nudged off the grid so no two are alike
  const at: { s: number; X: number; Y: number; Z: number }[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const jog = i > 0 && i < cols - 1 && j > 0 && j < rows - 1 ? 0.62 : 0;
      const s = -1.08 + (2.16 * (i + (j % 2 ? 0.5 : 0) + (r() - 0.5) * jog)) / (cols - 1);
      const t = Math.min(1, Math.max(0, (j + (r() - 0.5) * jog) / (rows - 1)));
      const Z = VIEW.near + (VIEW.far - VIEW.near) * Math.pow(t, 0.72);
      const X = (s * WIDE * (WORLD_H / 2) * Z) / VIEW.focal;
      at.push({ s, X, Y: himalayaHeight(noise, X, Z), Z });
    }
  const tris = (cols - 1) * (rows - 1) * 2;
  const pos = new Float32Array(tris * 9),
    depth = new Float32Array(tris * 3),
    height = new Float32Array(tris * 3),
    face = new Float32Array(tris * 12),
    corner = new Float32Array(tris * 3);
  let k = 0;
  const add = (a: (typeof at)[0], b: (typeof at)[0], c: (typeof at)[0]) => {
    const ux = b.X - a.X,
      uy = b.Y - a.Y,
      uz = b.Z - a.Z,
      vx = c.X - a.X,
      vy = c.Y - a.Y,
      vz = c.Z - a.Z;
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1;
    (nx /= l), (ny /= l), (nz /= l);
    const own = r();
    [a, b, c].forEach((p, i) => {
      pos[k * 3] = p.s;
      depth[k] = p.Z;
      height[k] = p.Y;
      face.set([nx, ny, nz, own], k * 4);
      corner[k++] = i;
    });
  };
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const a = at[j * cols + i],
        b = at[j * cols + i + 1],
        c = at[(j + 1) * cols + i],
        d = at[(j + 1) * cols + i + 1];
      if (j % 2) (add(a, b, d), add(a, d, c));
      else (add(a, b, c), add(b, d, c));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aDepth", new THREE.BufferAttribute(depth, 1));
  g.setAttribute("aHeight", new THREE.BufferAttribute(height, 1));
  g.setAttribute("aFace", new THREE.BufferAttribute(face, 4));
  g.setAttribute("aCorner", new THREE.BufferAttribute(corner, 1));
  return g;
}

/* ------------------------------------------------------------------ the ring of light */

/** Loops around the ring: the bright rim first, then dashed orbits, then the wandering threads. */
interface Loop {
  r: number; // radius, times the ring's
  wobble: number;
  waves: [number, number, number];
  speed: number;
  width: number;
  tint: number; // 0 white, 1 her colour, 2 the accent
  bright: number;
  dash: number; // dashes around the loop (0: solid)
}

const seg = 240;
export const LOOPS: Loop[] = [
  { r: 1, wobble: 0, waves: [0, 0, 0], speed: 0.1, width: 0.011, tint: 2, bright: 1.25, dash: 0 },
  { r: 1.075, wobble: 0, waves: [0, 0, 0], speed: 0.16, width: 0.0045, tint: 2, bright: 0.5, dash: 72 },
  { r: 0.92, wobble: 0, waves: [0, 0, 0], speed: -0.12, width: 0.004, tint: 1, bright: 0.45, dash: 9 },
  { r: 1.18, wobble: 0.1, waves: [2, 3, 5], speed: 0.21, width: 0.0085, tint: 1, bright: 0.95, dash: 0 },
  { r: 1.26, wobble: 0.13, waves: [3, 2, 4], speed: -0.17, width: 0.007, tint: 1, bright: 0.8, dash: 0 },
  { r: 1.22, wobble: 0.15, waves: [2, 4, 3], speed: 0.13, width: 0.0055, tint: 2, bright: 0.75, dash: 0 },
  { r: 1.36, wobble: 0.14, waves: [3, 5, 2], speed: -0.11, width: 0.006, tint: 0, bright: 0.55, dash: 0 },
  { r: 1.42, wobble: 0.18, waves: [2, 3, 7], speed: 0.09, width: 0.0045, tint: 2, bright: 0.5, dash: 0 },
  { r: 1.5, wobble: 0.17, waves: [4, 3, 2], speed: -0.075, width: 0.004, tint: 1, bright: 0.5, dash: 0 },
];

const loopVert = /* glsl */ `
attribute vec4 aLoop;   // angle, side, radius, wobble
attribute vec4 aWave;   // three wave counts, speed
attribute vec4 aLook;   // width, tint, brightness, dashes
attribute float aSeed;
uniform float uTime;
uniform float uRadius;
uniform vec2 uCentre;
uniform float uVoice;
uniform float uHear;
uniform float uThink;
uniform float uWander;
uniform float uPace;
uniform float uBorn;
uniform float uPx;
varying float vSide;
varying float vA;
varying float vTint;
varying float vBright;
varying float vDash;
varying float vSeed;
varying vec2 vP;
const float TAU = 6.2831853;

float radiusAt(float a) {
  float t = uTime * aWave.w * uPace * (1.0 + 1.6 * uThink);
  float s = aSeed * 17.0;
  float w = sin(a * aWave.x + t * 2.1 + s) * 0.5 + sin(a * aWave.y - t * 1.6 + s * 1.7) * 0.32 + sin(a * aWave.z + t * 2.9 + s * 2.3) * 0.18;
  float voice = uVoice * (0.05 + 0.05 * sin(a * 9.0 + uTime * 7.0 + s)) * step(0.001, aLoop.w);
  return uRadius * (aLoop.z + aLoop.w * uWander * w * (1.0 + uVoice * 0.5) + voice + uHear * 0.05);
}
vec2 at(float a) {
  float turn = a + uTime * aWave.w * uPace * 0.35 * (1.0 + 2.0 * uThink);
  return vec2(cos(turn), sin(turn)) * radiusAt(a);
}
void main() {
  float a = aLoop.x * TAU;
  vec2 p = at(a), q = at(a + 0.01);
  vec2 d = normalize(q - p);
  float w = max(aLook.x, uPx * 1.2) * 4.0;
  vec2 pos = uCentre + p + vec2(-d.y, d.x) * aLoop.y * w;
  vSide = aLoop.y;
  vA = aLoop.x;
  vTint = aLook.y;
  vBright = aLook.z * min(1.0, aLook.x / (uPx * 1.2) + 0.25);
  vDash = aLook.w;
  vSeed = aSeed;
  vP = p / uRadius;
  // it draws itself around, thread after thread
  vBright *= smoothstep(0.0, 0.25, uBorn * 0.6 - aLoop.x - aSeed * 0.8);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 0.0, 1.0);
}
`;

const loopFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uCore;
uniform float uGlow;
uniform float uVoice;
uniform float uHear;
uniform float uThink;
uniform float uPace;
uniform float uBehind;
uniform vec2 uHead;     // ADA's head and hair, seen from the ring's centre
varying float vSide;
varying float vA;
varying float vTint;
varying float vBright;
varying float vDash;
varying float vSeed;
varying vec2 vP;
void main() {
  float d = abs(vSide);
  float core = exp(-d * d * 90.0);
  float halo = exp(-d * d * 7.0) * 0.16;
  vec3 tint = vTint < 0.5 ? uCore : (vTint < 1.5 ? uPrimary : uAccent);
  // light runs along each thread, so none is ever one flat brightness
  float dir = vSeed > 0.5 ? 1.0 : -1.0;
  float run = 0.35 + 0.65 * pow(0.5 + 0.5 * sin((vA * dir + uTime * 0.035 * uPace + vSeed) * 6.2831853 * 2.0), 2.0);
  float spark = smoothstep(0.965, 1.0, fract(vA * dir * 2.0 - uTime * (0.10 + 0.35 * uThink) + vSeed)) * (0.6 + 2.0 * uThink);
  float dash = vDash > 0.5 ? smoothstep(0.42, 0.5, abs(fract(vA * vDash) - 0.5) + 0.12) : 1.0;
  vec3 col = mix(tint, uCore, core * 0.5) * (core * 1.35 + halo) * (run + spark) * dash;
  col *= vBright * uGlow * (0.62 + 1.1 * uVoice + 0.45 * uHear + 0.3 * uThink);
  // behind ADA: her hair is made of light too, so the ring dims there and she stays in front
  vec2 k = (vP - uHead) / vec2(0.62, 1.05);
  col *= 1.0 - uBehind * (1.0 - smoothstep(0.75, 1.12, length(k)));
  gl_FragColor = vec4(col, 1.0);
}
`;

const moteVert = /* glsl */ `
attribute vec4 aMote;   // angle, radius, size, seed
uniform float uTime;
uniform float uRadius;
uniform vec2 uCentre;
uniform float uVoice;
uniform float uThink;
uniform float uPace;
uniform float uPxSize;
uniform float uDust;
uniform float uBorn;
uniform float uBehind;
uniform vec2 uHead;
varying float vA;
varying float vSeed;
void main() {
  float a = aMote.x * 6.2831853 + uTime * uPace * (0.05 + 0.09 / (aMote.y + 0.2)) * (aMote.w > 0.5 ? 1.0 : -1.0) * (1.0 + uThink * 1.5);
  float r = aMote.y * (1.0 + 0.03 * sin(uTime * 0.8 + aMote.w * 40.0) + uVoice * 0.07);
  vec2 p = vec2(cos(a), sin(a) * 0.97) * r;
  vec2 k = (p - uHead) / vec2(0.62, 1.05);
  vA = (0.4 + 0.6 * sin(uTime * (0.7 + aMote.w * 2.0) + aMote.w * 60.0)) * uDust * smoothstep(1.5, 3.5, uBorn);
  vA *= 1.0 - uBehind * (1.0 - smoothstep(0.75, 1.12, length(k)));
  vSeed = aMote.w;
  gl_PointSize = max(1.5, aMote.z * uPxSize);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(uCentre + p * uRadius, 0.0, 1.0);
}
`;

const moteFrag = /* glsl */ `
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uCore;
varying float vA;
varying float vSeed;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float g = exp(-dot(c, c) * 22.0);
  if (g < 0.03 || vA <= 0.0) discard;
  gl_FragColor = vec4((vSeed < 0.45 ? uPrimary : vSeed < 0.8 ? uCore : uAccent) * g * vA * 0.8, 1.0);
}
`;

/** The orb: a ball of light grains that breathes, stirs while she thinks and flares with her voice. */
const orbVert = /* glsl */ `
attribute vec4 aGrain;  // direction, seed
uniform float uTime;
uniform float uRadius;
uniform vec2 uCentre;
uniform float uVoice;
uniform float uHear;
uniform float uThink;
uniform float uPxSize;
uniform float uBorn;
varying float vA;
varying float vSeed;
void main() {
  float seed = aGrain.w;
  float ry = uTime * (0.22 + 0.7 * uThink) + seed * 0.4;
  vec3 d = aGrain.xyz;
  d = vec3(d.x * cos(ry) + d.z * sin(ry), d.y, -d.x * sin(ry) + d.z * cos(ry));
  float tilt = 0.35;
  d = vec3(d.x, d.y * cos(tilt) - d.z * sin(tilt), d.y * sin(tilt) + d.z * cos(tilt));
  // most grains sit deep; a shell of them makes the edge
  float r = seed < 0.4 ? 0.46 + 0.05 * sin(uTime * 1.3 + seed * 80.0) : 0.44 * pow(fract(seed * 7.7), 0.8);
  float ripple = sin(d.x * 7.0 + uTime * 6.0) * sin(d.y * 6.0 - uTime * 5.0) * sin(d.z * 5.0 + uTime * 4.0);
  r *= 1.0 + uVoice * (0.32 + 0.5 * ripple) + uHear * 0.12 + 0.025 * sin(uTime * 1.4);
  r *= smoothstep(0.0, 2.2, uBorn);
  vA = (0.35 + 0.65 * (0.5 + 0.5 * d.z)) * (0.6 + 0.4 * sin(uTime * (1.0 + seed * 3.0) + seed * 60.0)) * (0.7 + 0.8 * uVoice);
  vSeed = fract(seed * 13.3);
  gl_PointSize = max(1.5, (0.010 + 0.012 * fract(seed * 5.1)) * uPxSize * (0.8 + 0.3 * d.z));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(uCentre + d.xy * r * uRadius, 0.0, 1.0);
}
`;

function loopGeometry(): THREE.BufferGeometry {
  const n = LOOPS.length * (seg + 1) * 2;
  const loop = new Float32Array(n * 4),
    wave = new Float32Array(n * 4),
    look = new Float32Array(n * 4),
    seedA = new Float32Array(n);
  const index: number[] = [];
  const r = rng("ring");
  let k = 0;
  for (const l of LOOPS) {
    const seed = l.wobble ? 0.15 + r() * 0.85 : r() * 0.1;
    const start = k;
    for (let i = 0; i <= seg; i++)
      for (const side of [-1, 1]) {
        loop.set([i / seg, side, l.r, l.wobble], k * 4);
        wave.set([...l.waves, l.speed], k * 4);
        look.set([l.width, l.tint, l.bright, l.dash], k * 4);
        seedA[k++] = seed;
      }
    for (let i = 0; i < seg; i++) {
      const a = start + i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("aLoop", new THREE.BufferAttribute(loop, 4));
  g.setAttribute("aWave", new THREE.BufferAttribute(wave, 4));
  g.setAttribute("aLook", new THREE.BufferAttribute(look, 4));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seedA, 1));
  g.setIndex(index);
  return g;
}

function points(count: number, name: string, fill: (r: () => number) => [number, number, number, number]): THREE.BufferGeometry {
  const r = rng(name + "-points");
  const a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) a.set(fill(r), i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute(name, new THREE.BufferAttribute(a, 4));
  return g;
}

export interface BackdropFrame {
  dt: number;
  time: number;
  /** ADA's voice, the microphone, thinking: each 0..1 */
  voice: number;
  hear: number;
  think: number;
  gaze: { x: number; y: number };
  /** where the speaker stands and how large, in world units */
  at: { x: number; y: number; scale: number };
  /** how many stand on the stage */
  crowd: number;
  /** drawing-buffer pixels from top to bottom */
  pixels: number;
  aspect: number;
  /** has ADA been called on stage yet */
  summoned: boolean;
}

export class Backdrop {
  readonly group = new THREE.Group();
  private mountains: THREE.Mesh;
  private ring: THREE.Mesh;
  private motes: THREE.Points;
  private orb: THREE.Points;
  private mu: Record<string, THREE.IUniform>;
  private ru: Record<string, THREE.IUniform>;
  private born = 0;
  private pulse = 9;
  private voice = 0;
  private hear = 0;
  private think = 0;
  private gaze = new THREE.Vector2();
  /** the ring's place, for the glow in the sky behind it */
  readonly halo = new THREE.Vector4(0, 0.3, 0.6, 0);

  constructor(colours: { bg: THREE.IUniform; primary: THREE.IUniform; accent: THREE.IUniform; time: THREE.IUniform }, detail: "low" | "high") {
    const core = { value: new THREE.Color("#fff6ff") };
    this.mu = {
      uTime: colours.time,
      uBg: colours.bg,
      uPrimary: colours.primary,
      uAccent: colours.accent,
      uCore: core,
      uAspect: { value: 1.78 },
      uDrift: { value: 1 },
      uGaze: { value: this.gaze },
      uRise: { value: 0 },
      uTall: { value: 1 },
      uLines: { value: 22 },
      uLineGlow: { value: 1 },
      uSnow: { value: 1 },
      uSunset: { value: 1 },
      uMist: { value: 1 },
      uVoice: { value: 0 },
      uPulse: { value: 9 },
      uBright: { value: 1 },
      uClear: { value: new THREE.Vector2(0, 0.5) },
    };
    const [cols, rows] = detail === "low" ? [110, 46] : [210, 104];
    this.mountains = new THREE.Mesh(mountainGeometry(cols, rows), new THREE.ShaderMaterial({ uniforms: this.mu, vertexShader: mountainVert, fragmentShader: mountainFrag, side: THREE.DoubleSide }));
    this.mountains.renderOrder = -8;

    this.ru = {
      uTime: colours.time,
      uPrimary: colours.primary,
      uAccent: colours.accent,
      uCore: core,
      uRadius: { value: 0.6 },
      uCentre: { value: new THREE.Vector2(0, 0.3) },
      uHead: { value: new THREE.Vector2(0, 0) },
      uBehind: { value: 0.9 },
      uVoice: { value: 0 },
      uHear: { value: 0 },
      uThink: { value: 0 },
      uWander: { value: 1 },
      uPace: { value: 1 },
      uGlow: { value: 1 },
      uDust: { value: 1 },
      uBorn: { value: 0 },
      uPx: { value: 0.002 },
      uPxSize: { value: 400 },
    };
    const light = (vertexShader: string, fragmentShader: string) =>
      new THREE.ShaderMaterial({ uniforms: this.ru, vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(loopGeometry(), light(loopVert, loopFrag));
    const few = detail === "low";
    this.motes = new THREE.Points(
      points(few ? 120 : 520, "aMote", (r) => [r(), 1.0 + Math.pow(r(), 1.6) * 0.75, 0.006 + r() * r() * 0.014, r()]),
      light(moteVert, moteFrag),
    );
    this.orb = new THREE.Points(
      points(few ? 700 : 2600, "aGrain", (r) => {
        const z = r() * 2 - 1,
          a = r() * Math.PI * 2,
          s = Math.sqrt(1 - z * z);
        return [Math.cos(a) * s, z, Math.sin(a) * s, r()];
      }),
      light(orbVert, moteFrag),
    );
    this.ring.renderOrder = -5;
    this.motes.renderOrder = -4;
    this.orb.renderOrder = -3;
    for (const o of [this.mountains, this.ring, this.motes, this.orb]) {
      o.frustumCulled = false;
      this.group.add(o);
    }
  }

  /** Every slider of the look that belongs to the background. */
  apply(look: Look) {
    const orb = look.body === "orb";
    this.mountains.visible = look.scenery === "himalaya";
    this.ring.visible = look.ring || orb;
    this.motes.visible = (look.ring || orb) && look.dust > 0;
    this.orb.visible = orb;
    this.mu.uTall.value = look.peaks;
    this.mu.uLines.value = look.contours;
    this.mu.uLineGlow.value = look.contourLight;
    this.mu.uSnow.value = look.snow;
    this.mu.uSunset.value = look.sunset;
    this.mu.uMist.value = look.mist;
    this.mu.uDrift.value = look.drift;
    this.ru.uWander.value = look.threads;
    this.ru.uPace.value = look.pace;
    this.ru.uGlow.value = look.ringLight;
    this.ru.uDust.value = look.dust;
  }

  /** Begin again from dark: the mountains rise and the ring draws itself. */
  restart(instant = false) {
    this.born = instant ? 9 : 0;
  }

  update(f: BackdropFrame, look: Look) {
    const ease = (cur: number, to: number, up: number, down: number) => cur + (to - cur) * (1 - Math.exp(-f.dt * (to > cur ? up : down)));
    this.voice = ease(this.voice, f.voice, 22, 6);
    this.hear = ease(this.hear, f.hear, 16, 5);
    this.think = ease(this.think, f.think, 4, 3);
    this.gaze.x = ease(this.gaze.x, f.gaze.x, 2, 2);
    this.gaze.y = ease(this.gaze.y, f.gaze.y, 2, 2);
    this.born += f.dt;
    // each loud syllable sends a wave of light up the slopes
    this.pulse += f.dt * 1.3;
    if (this.voice > 0.3 && this.pulse > 1.7) this.pulse = 0;

    const m = this.mu;
    m.uAspect.value = f.aspect;
    m.uRise.value = Math.min(1.6, this.born * 0.42);
    m.uVoice.value = this.voice * look.reaction;
    m.uPulse.value = this.pulse;
    const orb = look.body === "orb";
    m.uClear.value.set(f.at.x, orb ? 0.25 : f.crowd > 1 ? 0.3 : 0.5);
    m.uBright.value = f.crowd > 1 && !orb ? 0.72 : 1;

    const r = this.ru;
    const s = orb ? 1 : f.at.scale;
    const c = r.uCentre.value as THREE.Vector2;
    // behind the speaker's head and shoulders, gliding over when someone else speaks
    const k = this.born < 0.1 ? 1 : 1 - Math.exp(-f.dt * 3.5);
    c.x += (f.at.x - c.x) * k;
    c.y += (f.at.y + (orb ? 0.14 : 0.36 * s) + look.ringHeight - c.y) * k;
    const target = (orb ? 0.5 : 0.62 * s) * look.ringSize;
    r.uRadius.value += (target - r.uRadius.value) * k;
    r.uHead.value.set(0, (f.at.y + 0.24 * s - c.y) / r.uRadius.value);
    r.uBehind.value = orb ? 0 : 0.86;
    r.uVoice.value = this.voice * look.reaction;
    r.uHear.value = this.hear * look.reaction;
    r.uThink.value = this.think;
    r.uBorn.value = f.summoned || orb ? this.born : 0;
    r.uPx.value = WORLD_H / Math.max(1, f.pixels) / 2;
    r.uPxSize.value = f.pixels / WORLD_H;
    this.halo.set(c.x, c.y, r.uRadius.value, this.ring.visible ? look.smoke * (0.8 + this.voice * look.reaction * 1.2 + this.hear * 0.4) * Math.min(1, r.uBorn.value * 0.4) : 0);
  }
}
