/* GLSL for the light figures.
   The pose (head turn, bow, lean, body turn) is real 3D and shared: the same
   rotations move the raymarched body, the hair strands and the particles. */

import { sdfGlsl } from "./sculpt";

const pose = /* glsl */ `
uniform float uTime;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uBreath;
uniform float uSwayAmt;
uniform float uBodyYaw;
uniform float uLean;
uniform float uBow;
uniform vec2 uWind;
uniform vec2 uSwing;

const vec3 HEAD_PIVOT = vec3(0.0, 0.24, 0.0);
const vec3 BOW_PIVOT = vec3(0.0, -1.0, 0.0);
const vec3 LEAN_PIVOT = vec3(0.0, -1.7, 0.0);

vec3 rPitch(vec3 q, float a) { float c = cos(a), s = sin(a); return vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c); }
vec3 rYaw(vec3 q, float a) { float c = cos(a), s = sin(a); return vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c); }
vec3 rRoll(vec3 q, float a) { float c = cos(a), s = sin(a); return vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z); }

/** Rest pose -> posed: head (weighted), then bow, lean and body turn. */
vec3 posed(vec3 p, float head) {
  if (head > 0.001) {
    vec3 q = p - HEAD_PIVOT;
    q = rPitch(q, uPitch * head);
    q = rYaw(q, uYaw * head);
    q = rRoll(q, uRoll * head);
    p = HEAD_PIVOT + q;
  }
  p = BOW_PIVOT + rPitch(p - BOW_PIVOT, uBow * 0.3);
  p = LEAN_PIVOT + rRoll(p - LEAN_PIVOT, uLean);
  return rYaw(p, uBodyYaw);
}

/** Posed -> rest pose for the body only (the head is undone separately). */
vec3 unposeBody(vec3 p) {
  p = rYaw(p, -uBodyYaw);
  p = LEAN_PIVOT + rRoll(p - LEAN_PIVOT, -uLean);
  return BOW_PIVOT + rPitch(p - BOW_PIVOT, -uBow * 0.3);
}
vec3 unposeHead(vec3 b, float head) {
  vec3 q = b - HEAD_PIVOT;
  q = rRoll(q, -uRoll * head);
  q = rYaw(q, -uYaw * head);
  q = rPitch(q, -uPitch * head);
  return HEAD_PIVOT + q;
}

// layered sines: cheap, smooth, never visibly repeating
float wave(float x) { return sin(x) * 0.6 + sin(x * 2.17 + 1.3) * 0.3 + sin(x * 4.41 + 2.1) * 0.1; }

/** Hair wind and inertia (strongest at the tips), breathing, then the pose. Returns screen xy. */
vec2 deform(vec3 p, float head, float sway, float seed, float t) {
  vec3 rest = p;
  if (sway > 0.001) {
    float s = sway * uSwayAmt;
    float tip = t * t;
    float gust = uWind.x * (0.55 + 0.45 * wave(uTime * 0.55 + seed * 3.0 - rest.y * 1.4)) + uWind.y;
    float flutter = wave(uTime * 2.6 + rest.y * 9.0 + seed * 11.0) * 0.006 + wave(uTime * 5.3 + seed * 7.0 + t * 12.0) * 0.0025;
    p.x += s * tip * (gust * 0.13 + flutter * (1.2 + 1.5 * uWind.x));
    p.y += s * tip * abs(gust) * 0.03 + s * t * 0.005 * wave(uTime * 1.1 + seed * 5.0);
    p.xy += s * tip * uSwing;
  }
  p.y += (1.0 - head) * uBreath * 0.006 * (p.y + 1.35);
  return posed(p, head).xy;
}
`;

export const strokeVert = /* glsl */ `
${pose}
attribute vec4 aGeom;   // centre.xy, tangent.xy
attribute vec4 aLine;   // side, t, width, tint
attribute vec4 aMotion; // sway, head, delay, brightness
attribute vec4 aMeta;   // dist, group, visibility, z
uniform float uThick;
uniform float uBorn;

varying float vSide;
varying float vT;
varying float vTint;
varying float vReveal;
varying float vBright;
varying float vDist;
varying float vGroup;
varying float vSeed;
varying float vY;
varying float vVis;

void main() {
  vec3 aCenter = vec3(aGeom.xy, aMeta.w);
  vec2 aTangent = aGeom.zw;
  float aSide = aLine.x, aT = aLine.y, aWidth = aLine.z, aTint = aLine.w;
  float aSway = aMotion.x, aHead = aMotion.y, aDelay = aMotion.z, aBright = aMotion.w;
  float aDist = aMeta.x, aGroup = aMeta.y;
  vec2 c = deform(aCenter, aHead, aSway, aDelay, aT);
  vec2 c2 = deform(aCenter + vec3(aTangent * 0.006, 0.0), aHead, aSway, aDelay, aT);
  vec2 dir = normalize(c2 - c + vec2(1e-6, 0.0));
  vec2 n = vec2(-dir.y, dir.x);
  vec2 pos = c + n * aSide * aWidth * uThick;
  vY = c.y;
  vSide = aSide;
  vT = aT;
  vTint = aTint;
  vBright = aBright;
  vDist = aDist;
  vGroup = aGroup;
  vVis = aMeta.z;
  vSeed = fract(aDelay * 17.13);
  vReveal = uBorn - aDelay - aT * 0.9;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 0.0, 1.0);
}
`;

export const strokeFrag = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform float uTime;
uniform float uDim;
uniform float uTalk;
uniform float uListen;
uniform float uThink;
uniform float uPulse;
uniform float uMoodBright;
uniform float uGlow;
varying float vSide;
varying float vT;
varying float vTint;
varying float vReveal;
varying float vBright;
varying float vDist;
varying float vGroup;
varying float vSeed;
varying float vY;
varying float vVis;

void main() {
  if (vReveal < 0.0 || vVis < 0.02) discard;
  float d = abs(vSide);
  float core = exp(-d * d * 70.0);
  // hair is hundreds of overlapping strands: give it a tighter glow so it stays crisp, not foggy
  float isHair = step(1.5, vGroup) * step(vGroup, 2.5);
  float halo = exp(-d * d * 8.0) * (0.3 + 0.3 * uGlow) * (1.0 - 0.7 * isHair);
  vec3 line = vTint < 0.5 ? mix(uPrimary, uCore, 0.3) : (vTint < 1.5 ? uPrimary : uAccent);
  // keep the colour saturated: only the highlight strands burn to white at their centre
  float whiten = (vTint < 0.5 ? 0.65 : 0.22) * (1.0 - 0.4 * isHair);
  vec3 col = mix(line * 1.25, uCore, core * whiten) * (core * 1.7 + halo);
  // the freshly drawn tip burns brighter while the figure weaves itself
  float tip = smoothstep(0.35, 0.0, vReveal);
  col += uCore * core * tip * 2.5;
  // thinking: sparks run along the inner lines
  float run = smoothstep(0.93, 1.0, fract(vT * 1.6 - uTime * 0.85 + vSeed)) * step(vGroup, 4.5);
  // speaking: light pulses out from the heart
  float heart = exp(-vDist * 2.8);
  float wq = (vDist - uPulse) * 9.0;
  float wave = exp(-wq * wq) * step(0.001, uPulse);
  float shimmer = 0.88 + 0.12 * sin(uTime * 2.2 + vT * 23.0 + vSeed * 40.0);
  // beads: break each line into flickering grains of light so it reads as particles
  float cell = floor(vT * (90.0 + vSeed * 60.0));
  float h = fract(sin(cell * 12.9898 + vSeed * 78.233) * 43758.5453);
  float bead = 0.45 + 1.1 * pow(h, 2.5) * (0.6 + 0.4 * sin(uTime * (2.0 + h * 4.0) + h * 30.0));
  shimmer *= mix(1.0, bead, step(vGroup, 4.5));
  float energy = (1.0 + uTalk * 1.1 * heart + uListen * 0.3 + uThink * run * 3.0 + wave * 2.2) * uMoodBright * shimmer;
  // the body dissolves toward the bottom instead of ending in a hard edge
  float fade = vGroup > 4.5 ? 1.0 : smoothstep(-1.32, -0.7, vY);
  gl_FragColor = vec4(col * vBright * energy * uDim * 0.62 * fade * vVis, 1.0);
}
`;

export const dustVert = /* glsl */ `
${pose}
attribute vec2 aTarget;
attribute float aZ;
attribute float aSeed;
attribute float aSize;
attribute float aTint;
attribute float aHead;
attribute float aSway;
attribute float aDist;
uniform float uBorn;
uniform float uPx;
uniform vec2 uHeart;
uniform float uTalk;
uniform float uListen;
varying float vTint;
varying float vAlpha;

void main() {
  // the orb: a slow galaxy at the heart
  float r = 0.015 + pow(fract(aSeed * 7.31), 0.7) * 0.2;
  float a = aSeed * 6.2831 * 3.0 + uTime * (0.35 + 0.9 / (r * 12.0 + 1.0)) + r * 14.0;
  vec2 orb = uHeart + vec2(cos(a), sin(a) * 0.92) * r * (1.0 + 0.06 * sin(uTime * 2.0 + aSeed * 30.0));
  // weaving: each grain flies out to its place, delayed by distance from the heart
  float delay = 0.25 + aDist * 1.5 + fract(aSeed * 5.7) * 0.45;
  float p = clamp((uBorn - delay) / 1.5, 0.0, 1.0);
  float e = p * p * (3.0 - 2.0 * p);
  vec2 target = deform(vec3(aTarget, aZ), aHead, aSway, aSeed, 0.5);
  vec2 dir = target - orb;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 pos = mix(orb, target, e) + perp * sin(e * 3.14159) * (fract(aSeed * 3.3) - 0.5) * 0.9;
  pos += e * vec2(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 31.0)) * 0.003;
  pos += e * normalize(pos - uHeart + 1e-5) * uTalk * 0.01 * exp(-aDist * 2.0);
  pos -= e * (pos - uHeart) * uListen * 0.012;
  vTint = aTint;
  float tw = 0.55 + 0.45 * sin(uTime * (1.5 + fract(aSeed * 9.1) * 3.0) + aSeed * 60.0);
  vAlpha = tw * mix(0.9, 0.7, e) * smoothstep(-1.55, -1.0, target.y);
  gl_PointSize = aSize * uPx * (1.0 + (1.0 - e) * 0.6);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 0.0, 1.0);
}
`;

export const dustFrag = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform float uDim;
uniform float uMoodBright;
varying float vTint;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c);
  float g = exp(-d * 28.0);
  if (g < 0.02) discard;
  vec3 col = vTint < 0.5 ? uCore : (vTint < 1.5 ? uPrimary : uAccent);
  gl_FragColor = vec4(col * g * vAlpha * uDim * uMoodBright, 1.0);
}
`;

/* ---------------- the sculpted body (raymarched) ---------------- */

export const bodyVert = /* glsl */ `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const bodyFrag = /* glsl */ `
${pose}
${sdfGlsl}
uniform float uBorn;
uniform float uDim;
uniform float uTalk;
uniform float uListen;
uniform float uThink;
uniform float uPulse;
uniform float uMoodBright;
uniform float uGlow;
uniform vec3 uCore;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uBg;
varying vec2 vPos;

const vec3 HEAD_C = vec3(0.0, 0.525, 0.0);
const vec3 HEART = vec3(0.0, -0.3, 0.2);

float headWeight(float y) { return smoothstep(0.06, 0.3, y); }

float map(vec3 p) {
  vec3 b = unposeBody(p);
  float hw = headWeight(b.y);
  vec3 h = unposeHead(b, hw);
  vec3 hs = (h - HEAD_C) / uShape.y + HEAD_C;
  float dh = headSDF(hs) * uShape.y;
  return smin(bodySDF(b), dh, 0.06);
}

vec3 normalAt(vec3 p) {
  const vec2 k = vec2(1.0, -1.0);
  const float e = 0.0015;
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}

float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

/** Thin anti-aliased contour line where f crosses an integer, plus a soft glow. */
vec2 contour(float f) {
  float w = fwidth(f) + 1e-4;
  float d = abs(fract(f + 0.5) - 0.5);
  return vec2(1.0 - smoothstep(w * 0.55, w * 1.6, d), exp(-d / (w * 5.0)));
}

void main() {
  vec3 ro = vec3(vPos, 1.3);
  float t = 0.0, minD = 1e3;
  bool hit = false;
  vec3 p = ro;
  float d = 1.0;
  for (int i = 0; i < 120; i++) {
    p = ro - vec3(0.0, 0.0, t);
    d = map(p);
    minD = min(minD, d);
    if (d < 0.0012) { hit = true; break; }
    t += d * 0.8;
    if (t > 2.7) break;
  }
  // grazing rays along the silhouette can run out of steps a whisker from the surface
  if (!hit && d < 0.006 && t <= 2.7) hit = true;
  float fadeB = smoothstep(-1.6, -1.0, vPos.y);
  if (!hit) {
    // a soft halo hugging the silhouette
    float g = exp(-minD * 95.0) * 0.22 * smoothstep(2.6, 4.2, uBorn) * fadeB;
    vec3 hc = uPrimary * g * uDim * (1.0 + uListen * 0.5);
    // continue the bright rim a hair's width past the surface so the edge reads anti-aliased
    float e = exp(-minD * 520.0) * smoothstep(2.6, 4.2, uBorn) * fadeB;
    hc += (uPrimary * (0.55 + 0.35 * uGlow) + mix(uPrimary, uCore, 0.7) * 1.8) * e * 0.6 * uMoodBright;
    if (any(isnan(hc))) { gl_FragColor = vec4(0.0); return; }
    gl_FragColor = vec4(hc, 0.0);
    return;
  }

  vec3 n = normalAt(p);
  // local (rest pose) frame, so the light contours stay glued to the body when it moves
  vec3 b = unposeBody(p);
  float hw = headWeight(b.y);
  vec3 lp = unposeHead(b, hw);
  vec3 nl = rYaw(n, -uBodyYaw);
  nl = rRoll(nl, -uLean);
  nl = rPitch(nl, -uBow * 0.3);
  nl = rRoll(nl, -uRoll * hw); nl = rYaw(nl, -uYaw * hw); nl = rPitch(nl, -uPitch * hw);
  vec3 ns = vec3(abs(nl.x), nl.y, nl.z); // mirrored: identical lines left and right

  // weaving: the surface grows outward from the heart with a burning front
  float hd = length(lp - HEART);
  float front = uBorn * 0.55 - hd;
  float reveal = smoothstep(0.0, 0.14, front);
  float burn = exp(-abs(front) * 22.0) * step(-0.25, front);

  float facing = clamp(n.z, 0.0, 1.0);
  float rim = 1.0 - facing;

  // light contours: two slowly drifting lights draw lines that wrap the forms
  vec3 L1 = normalize(vec3(0.62 + 0.08 * sin(uTime * 0.21), 0.55, 0.5 + 0.08 * cos(uTime * 0.17)));
  vec2 c1 = contour(dot(ns, L1) * 5.0 + lp.y * 0.6);
  // contours live where the form turns away from us (shoulders, arms, neck, jaw);
  // the front planes and the face stay dark and calm
  float face = smoothstep(0.0, 0.2, lp.y);
  float turning = smoothstep(0.18, 0.55, rim) * (1.0 - smoothstep(0.86, 0.98, rim));
  float lineMask = turning * (1.0 - 0.92 * face);

  vec3 col = uBg * 0.1;
  col += uPrimary * max(dot(n, normalize(vec3(0.3, 0.5, 0.8))), 0.0) * 0.008;
  // (the drawn flow lines live in the stroke layer; the surface itself stays dark and calm)
  col += mix(uPrimary, uCore, 0.3) * c1.y * lineMask * 0.06;
  // rim: a coloured glow turning into a near-white edge right at the silhouette
  // the face's outline is the brightest edge on the figure
  // brightest along the jaw and cheeks; the crown is under the hair, so it stays quieter
  float faceRim = (1.0 + 0.8 * smoothstep(0.1, 0.22, lp.y) * (1.0 - smoothstep(0.42, 0.55, lp.y))) * (1.0 - 0.45 * smoothstep(0.5, 0.7, lp.y));
  col += uPrimary * pow(rim, 6.0) * (0.6 + 0.4 * uGlow) * (1.0 + uListen * 0.5) * faceRim;
  col += mix(uPrimary, uCore, 0.7) * pow(rim, 16.0) * 1.8 * faceRim;
  // glitter on the skin, like dust caught in light
  float sp = hash3(floor(lp * 170.0));
  col += mix(uCore, uAccent, step(0.5, fract(sp * 7.0))) * step(0.997, sp) * (0.5 + 0.5 * sin(uTime * 3.0 + sp * 60.0)) * 1.3;
  // heart: breathes, and pulses while talking
  col += uPrimary * exp(-hd * 6.0) * (0.025 + 0.015 * uBreath + uTalk * 0.4);
  float pq = (hd - uPulse) * 8.0;
  col += uCore * exp(-pq * pq) * step(0.001, uPulse) * 0.8;
  // thinking: sparks run along the contours
  col += uAccent * pow(rim, 3.0) * uThink * smoothstep(0.9, 1.0, fract(lp.y * 1.3 - uTime * 0.7)) * 2.5;

  col *= uMoodBright * (0.55 + 0.45 * uDim);
  col += uCore * burn * 2.2;
  float alpha = reveal * fadeB;
  vec3 outc = col * alpha + uCore * burn * fadeB * (1.0 - reveal);
  if (any(isnan(outc)) || any(isinf(outc))) { gl_FragColor = vec4(0.0); return; } // rare degenerate normals
  gl_FragColor = vec4(clamp(outc, 0.0, 40.0), clamp(alpha, 0.0, 1.0));
}
`;

export const skyVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const skyFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uBg;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform float uAspect;
uniform float uEnergy;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.2;
  float t = uTime * 0.025;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
  float n = fbm(p + 2.2 * q + t * 0.5);
  vec3 col = uBg;
  col += uPrimary * smoothstep(0.45, 1.0, n) * 0.13 * uEnergy;
  col += uAccent * smoothstep(0.7, 1.0, fbm(p * 1.7 - q - t)) * 0.06 * uEnergy;
  // faint stars
  float star = step(0.9975, hash(floor(vUv * vec2(uAspect, 1.0) * 380.0)));
  col += star * 0.18 * (0.5 + 0.5 * sin(uTime * 2.0 + hash(floor(vUv * 380.0)) * 30.0));
  // vignette
  float v = smoothstep(1.25, 0.25, length((vUv - 0.5) * vec2(uAspect * 0.9, 1.15)));
  gl_FragColor = vec4(col * (0.2 + 0.8 * v), 1.0);
}
`;
