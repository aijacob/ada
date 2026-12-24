/* GLSL for the light figures.
   The pose (head turn, bow, lean, body turn) is real 3D and shared: the same
   rotations move the body mesh, the hair strands and the particles. */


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

/** Hair wind and inertia (strongest at the tips), breathing, then the pose. Returns the posed 3D point. */
vec3 deform(vec3 p, float head, float sway, float seed, float t) {
  vec3 rest = p;
  if (sway > 0.001) {
    float s = sway * uSwayAmt;
    float tip = t * t;
    float gust = uWind.x * (0.55 + 0.45 * wave(uTime * 0.55 + seed * 0.2 + rest.x * 1.5 + rest.z - rest.y * 1.4)) + uWind.y;
    // neighbours move together, a little out of step: hair in a breeze, not loose threads
    float flutter = wave(uTime * 2.2 + rest.y * 6.0 + rest.x * 7.0 + rest.z * 5.0 + seed * 0.7) * 0.006 + wave(uTime * 4.6 + seed * 7.0 + t * 12.0) * 0.0014;
    p.x += s * tip * (gust * 0.13 + flutter * (1.2 + 1.5 * uWind.x));
    p.y += s * tip * abs(gust) * 0.03 + s * t * 0.005 * wave(uTime * 1.1 + seed * 5.0);
    p.xy += s * tip * uSwing;
  }
  p.y += (1.0 - head) * uBreath * 0.006 * (p.y + 1.35);
  return posed(p, head);
}
`;

/** Rotate a direction by the same pose as posed() (no translation). */
const poseDir = /* glsl */ `
vec3 posedDir(vec3 n, float head) {
  if (head > 0.001) {
    n = rPitch(n, uPitch * head);
    n = rYaw(n, uYaw * head);
    n = rRoll(n, uRoll * head);
  }
  n = rPitch(n, uBow * 0.3);
  n = rRoll(n, uLean);
  return rYaw(n, uBodyYaw);
}
float headWeight(float y) { return smoothstep(0.06, 0.3, y); }
`;

export const strokeVert = /* glsl */ `
${pose}
${poseDir}
attribute vec4 aGeom;   // centre.xy, tangent.xy
attribute vec4 aLine;   // side, t, width, tint
attribute vec4 aMotion; // sway, head, delay, brightness
attribute vec4 aMeta;   // dist, group, tangent.z, z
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
varying float vSheen;
uniform vec2 uHeadC;

void main() {
  vec3 aCenter = vec3(aGeom.xy, aMeta.w);
  vec3 aTangent = vec3(aGeom.zw, aMeta.z);
  float aSide = aLine.x, aT = aLine.y, aWidth = aLine.z, aTint = aLine.w;
  float aSway = aMotion.x, aHead = aMotion.y, aDelay = aMotion.z, aBright = aMotion.w;
  float aDist = aMeta.x, aGroup = aMeta.y;
  vec3 c3 = deform(aCenter, aHead, aSway, aDelay, aT);
  vec3 c4 = deform(aCenter + aTangent * 0.006, aHead, aSway, aDelay, aT);
  if (aGroup > 3.5 && aGroup < 4.5) {
    // a halo always faces you, whichever way she turns
    vec3 mid = posed(vec3(uHeadC, 0.1), 0.85);
    c3 = vec3(mid.xy + aCenter.xy - uHeadC, -0.7);
    c4 = c3 + vec3(aTangent.xy, 0.0) * 0.006;
  }
  vec2 c = c3.xy;
  // light on hair runs in a band across the strands, and moves over them as the head turns
  vec3 along = normalize(c4 - c3 + 1e-6);
  float across = dot(along, normalize(vec3(0.16, 0.44, 0.88)));
  vSheen = pow(max(0.0, 1.0 - across * across), 14.0);
  // the ribbon always faces the viewer; a strand pointing straight at us keeps a sane width
  vec2 dd = c4.xy - c;
  vec2 dir = length(dd) > 1e-5 ? normalize(dd) : vec2(0.0, 1.0);
  vec2 n = vec2(-dir.y, dir.x);
  vec3 pos = vec3(c + n * aSide * aWidth * uThick, c3.z);
  vY = c.y;
  vSide = aSide;
  vT = aT;
  vTint = aTint;
  // hair turned edge-on to us piles up on itself; without this the outline burns out
  float turned = dot(position, position) > 0.01 ? abs(normalize(posedDir(position, aHead)).z) : 1.0;
  vBright = aBright * mix(0.3, 1.0, smoothstep(0.0, 0.55, turned));
  vDist = aDist;
  vGroup = aGroup;
  vSeed = fract(aDelay * 17.13);
  vReveal = uBorn - aDelay - aT * 0.9;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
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
varying float vSheen;

void main() {
  if (vReveal < 0.0) discard;
  float d = abs(vSide);
  float core = exp(-d * d * 70.0);
  // hair is hundreds of overlapping strands: give it a tighter glow so it stays crisp, not foggy
  float isHair = step(1.5, vGroup) * step(vGroup, 2.5);
  float halo = exp(-d * d * 8.0) * (0.3 + 0.3 * uGlow) * (1.0 - 0.7 * isHair);
  vec3 line = vTint < 0.5 ? mix(uPrimary, uCore, 0.3) : (vTint < 1.5 ? uPrimary : uAccent);
  // keep the colour saturated: only the highlight strands burn to white at their centre
  // body lines burn white-hot at the centre with colour in the glow; hair stays more coloured
  float isInner = step(2.5, vGroup) * step(vGroup, 3.5);
  float whiten = max((vTint < 0.5 ? 0.65 : 0.22), 0.5 * isInner) * (1.0 - 0.4 * isHair);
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
  shimmer *= mix(1.0, bead, step(vGroup, 4.5) * (1.0 - 0.6 * isHair));
  // hair is lit, not evenly glowing: that is what gives it shape
  shimmer *= mix(1.0, 0.55 + 0.95 * vSheen, isHair);
  float energy = (1.0 + uTalk * 1.1 * heart + uListen * 0.3 + uThink * run * 3.0 + wave * 2.2) * uMoodBright * shimmer;
  // the body dissolves toward the bottom instead of ending in a hard edge
  float fade = vGroup > 4.5 ? 1.0 : smoothstep(-1.32, -0.7, vY);
  gl_FragColor = vec4(col * vBright * energy * uDim * 0.7 * fade, 1.0);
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
  vec3 target3 = deform(vec3(aTarget, aZ), aHead, aSway, aSeed, 0.5);
  vec2 target = target3.xy;
  vec2 dir = target - orb;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 pos = mix(orb, target, e) + perp * sin(e * 3.14159) * (fract(aSeed * 3.3) - 0.5) * 0.9;
  pos += e * vec2(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 31.0)) * 0.003;
  pos += e * normalize(pos - uHeart + 1e-5) * uTalk * 0.01 * exp(-aDist * 2.0);
  pos -= e * (pos - uHeart) * uListen * 0.012;
  vTint = aTint;
  float tw = 0.55 + 0.45 * sin(uTime * (1.5 + fract(aSeed * 9.1) * 3.0) + aSeed * 60.0);
  vAlpha = tw * mix(0.9, 0.7, e) * smoothstep(-1.3, -0.95, target.y);
  gl_PointSize = aSize * uPx * (1.0 + (1.0 - e) * 0.6);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, mix(0.6, target3.z, e), 1.0);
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
${pose}
${poseDir}
uniform float uInflate;
varying vec3 vN;
varying vec3 vLocal;
void main() {
  vec3 p = position + normal * uInflate;
  float hw = headWeight(p.y);
  vLocal = position;
  p.y += (1.0 - hw) * uBreath * 0.006 * (p.y + 1.35);
  vN = normalize(normalMatrix * posedDir(normal, hw));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(posed(p, hw), 1.0);
}
`;

/* ---------------- the volume under the hair ---------------- */

export const hairVert = /* glsl */ `
${pose}
${poseDir}
attribute float aT;
attribute float aHead;
uniform float uSwayOf;
varying vec3 vN;
varying vec3 vLocal;
varying float vT;
void main() {
  vLocal = position;
  vT = aT;
  vN = normalize(normalMatrix * posedDir(normal, aHead));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(deform(position, aHead, uSwayOf, 0.9, aT), 1.0);
}
`;

export const hairFrag = /* glsl */ `
uniform float uBorn;
uniform float uDim;
uniform float uTalk;
uniform float uMoodBright;
uniform float uSwayOf;
uniform vec3 uPrimary;
uniform vec3 uCore;
uniform vec3 uBg;
varying vec3 vN;
varying vec3 vLocal;
varying float vT;
const vec3 HEART = vec3(0.0, -0.36, 0.3);
void main() {
  // it closes over the head once the strands have found their places
  float front = uBorn * 0.5 - 0.35 - length(vLocal - HEART);
  if (front < 0.0) discard;
  // near the tips of hanging hair only the strands are left; hair on the head itself is solid
  float solid = uSwayOf > 0.5 ? 1.0 - smoothstep(0.62, 0.84, vT) : 1.0;
  if (solid < 0.05) discard;
  vec3 n = normalize(vN);
  float outside = gl_FrontFacing ? 1.0 : 0.35;
  float rim = 1.0 - abs(n.z);
  vec3 col = uBg * 0.12;
  // soft light from above, and a glow that gathers at the edge
  col += uPrimary * (0.035 + 0.05 * max(n.y, 0.0) + 0.16 * pow(rim, 3.0)) * outside;
  col += mix(uPrimary, uCore, 0.4) * pow(rim, 9.0) * 0.35 * outside;
  col *= uMoodBright * (0.55 + 0.45 * uDim) * smoothstep(0.0, 0.25, front);
  gl_FragColor = vec4(col, solid);
}
`;

export const bodyFrag = /* glsl */ `
uniform float uTime;
uniform float uBorn;
uniform float uDim;
uniform float uTalk;
uniform float uListen;
uniform float uThink;
uniform float uPulse;
uniform float uMoodBright;
uniform float uGlow;
uniform float uBreath;
uniform vec3 uCore;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uBg;
uniform float uShell;
varying vec3 vN;
varying vec3 vLocal;

const vec3 HEART = vec3(0.0, -0.36, 0.3);

float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 lp = vLocal;
  float fadeB = smoothstep(-1.3, -0.95, lp.y);

  // weaving: the surface grows outward from the heart with a burning front
  float hd = length(lp - HEART);
  float front = uBorn * 0.55 - hd;
  float reveal = smoothstep(0.0, 0.14, front);
  float burn = exp(-abs(front) * 34.0) * step(-0.25, front);

  float facing = clamp(abs(n.z), 0.0, 1.0);
  float rim = 1.0 - facing;

  if (uShell > 0.5) {
    // the halo: back faces of a slightly inflated copy, seen only just outside the silhouette
    float g = pow(rim, 2.0) * 0.5 * smoothstep(2.6, 4.2, uBorn) * fadeB * uDim * (1.0 + uListen * 0.6);
    gl_FragColor = vec4(uPrimary * g * uMoodBright, 0.0);
    return;
  }

  vec3 col = uBg * 0.1;
  col += uPrimary * max(dot(n, normalize(vec3(0.3, 0.5, 0.8))), 0.0) * 0.01;
  // rim: coloured glow turning into a near-white edge right at the silhouette.
  // brightest along the jaw and cheeks; the crown is under the hair, so it stays quieter
  float faceRim = (1.0 + 0.8 * smoothstep(0.1, 0.22, lp.y) * (1.0 - smoothstep(0.42, 0.55, lp.y))) * (1.0 - 0.85 * smoothstep(0.56, 0.72, lp.y) * smoothstep(0.05, 0.25, -lp.z + 0.35));
  col += uPrimary * pow(rim, 4.0) * (0.7 + 0.4 * uGlow) * (1.0 + uListen * 0.5) * faceRim;
  col += mix(uPrimary, uCore, 0.7) * pow(rim, 12.0) * 2.0 * faceRim;
  // glitter on the skin, like dust caught in light
  float sp = hash3(floor(lp * 170.0));
  col += mix(uCore, uAccent, step(0.5, fract(sp * 7.0))) * step(0.997, sp) * (0.5 + 0.5 * sin(uTime * 3.0 + sp * 60.0)) * 1.3;
  // heart: breathes, and pulses while talking
  col += uPrimary * exp(-hd * 6.0) * (0.025 + 0.015 * uBreath + uTalk * 0.4);
  float pq = (hd - uPulse) * 8.0;
  col += uCore * exp(-pq * pq) * step(0.001, uPulse) * 0.8;
  // thinking: sparks run up the edges
  col += uAccent * pow(rim, 3.0) * uThink * smoothstep(0.9, 1.0, fract(lp.y * 1.3 - uTime * 0.7)) * 2.5;

  col *= uMoodBright * (0.55 + 0.45 * uDim);
  vec3 ember = mix(uPrimary, uCore, 0.45);
  col += ember * burn * 0.85;
  float alpha = reveal * fadeB;
  vec3 outc = col * alpha + ember * burn * fadeB * (1.0 - reveal) * 0.55;
  if (alpha < 0.08 && burn * fadeB < 0.02) discard;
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
uniform float uStars;
uniform vec4 uHalo;     // the ring behind ADA: centre, radius, how much smoke
uniform float uDawn;    // the glow along the mountains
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
  col += uPrimary * smoothstep(0.45, 1.0, n) * 0.09 * uEnergy;
  col += uAccent * smoothstep(0.7, 1.0, fbm(p * 1.7 - q - t)) * 0.06 * uEnergy;
  // faint stars
  float star = step(0.9975, hash(floor(vUv * vec2(uAspect, 1.0) * 380.0)));
  // smoke curling around the ring
  vec2 w = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.5;
  float hr = length(w - uHalo.xy) / max(uHalo.z, 0.01);
  float wisps = smoothstep(0.38, 0.95, n) * (0.55 + 0.9 * q.x);
  float shell = exp(-pow((hr - 1.12) / 0.36, 2.0)) + 0.18 * exp(-hr * hr * 1.4);
  col += mix(uPrimary, uAccent, 0.22 * q.y) * wisps * shell * uHalo.w * 0.42;
  // first light behind the summits
  float dawn = exp(-pow((w.y - 0.18) / 0.42, 2.0)) * uDawn;
  col += mix(uPrimary, uAccent, smoothstep(-0.4, 1.8, w.x) * 0.75) * dawn * (0.075 + 0.075 * smoothstep(-0.3, 1.6, w.x));
  col += star * uStars * 0.18 * (0.5 + 0.5 * sin(uTime * 2.0 + hash(floor(vUv * 380.0)) * 30.0));
  // vignette
  float v = smoothstep(1.25, 0.25, length((vUv - 0.5) * vec2(uAspect * 0.9, 1.15)));
  gl_FragColor = vec4(col * (0.2 + 0.8 * v), 1.0);
}
`;
