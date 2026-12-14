/* GLSL for the light figures. Shared deform() keeps lines, dust and the
   dark body fill moving together when the head turns or the hair sways. */

const deform = /* glsl */ `
uniform float uTime;
uniform float uYaw;
uniform float uPitch;
uniform float uRoll;
uniform float uBreath;
uniform float uSwayAmt;
uniform vec2 uHeadC;
uniform float uHeadR;

vec2 deform(vec2 p, float head, float sway, float seed, float t) {
  // hair and loose lines drift in the air
  float s = sway * uSwayAmt;
  p.x += s * (0.013 * sin(uTime * 0.9 + p.y * 3.1 + seed * 6.0) + 0.006 * sin(uTime * 1.9 + p.y * 7.3 + seed)) * (0.25 + t);
  p.y += s * 0.004 * sin(uTime * 1.3 + seed * 4.0);
  // breathing lifts the shoulders a touch
  p.y += (1.0 - head) * uBreath * 0.007 * (p.y + 1.35);
  if (head > 0.001) {
    vec2 q = p - uHeadC;
    float r = uHeadR;
    float bx = sqrt(max(0.0, 1.0 - (q.x * q.x) / (r * r * 0.85)));
    float by = sqrt(max(0.0, 1.0 - (q.y * q.y) / (r * r * 1.5)));
    vec2 o;
    o.x = q.x * cos(uYaw) + sin(uYaw) * r * 0.55 * bx;
    o.y = q.y * cos(uPitch) - sin(uPitch) * r * 0.42 * by;
    float cr = cos(uRoll), sr = sin(uRoll);
    o = vec2(o.x * cr - o.y * sr, o.x * sr + o.y * cr);
    p = mix(p, uHeadC + o + vec2(uYaw * 0.025, -uPitch * 0.02), head);
  }
  return p;
}
`;

export const strokeVert = /* glsl */ `
${deform}
attribute vec4 aGeom;   // centre.xy, tangent.xy
attribute vec4 aLine;   // side, t, width, tint
attribute vec4 aMotion; // sway, head, delay, brightness
attribute vec4 aMeta;   // dist, group, feature, unused
attribute vec2 aAnchor;
uniform float uThick;
uniform float uBorn;
uniform float uBlink;
uniform float uMouth;

float aFeature;
vec2 feature(vec2 p) {
  if (aFeature > 0.5 && aFeature < 1.5) p.y = aAnchor.y + (p.y - aAnchor.y) * (1.0 - 0.92 * uBlink);
  else if (aFeature > 1.5 && aFeature < 2.5) p.y += uMouth * uHeadR * 0.025;
  else if (aFeature > 2.5) p.y -= uMouth * uHeadR * 0.11 * (1.0 - pow(abs(p.x - aAnchor.x) / (uHeadR * 0.26), 2.0));
  return p;
}
varying float vSide;
varying float vT;
varying float vTint;
varying float vReveal;
varying float vBright;
varying float vDist;
varying float vGroup;
varying float vSeed;

void main() {
  vec2 aCenter = aGeom.xy, aTangent = aGeom.zw;
  float aSide = aLine.x, aT = aLine.y, aWidth = aLine.z, aTint = aLine.w;
  float aSway = aMotion.x, aHead = aMotion.y, aDelay = aMotion.z, aBright = aMotion.w;
  float aDist = aMeta.x, aGroup = aMeta.y;
  aFeature = aMeta.z;
  vec2 c = deform(feature(aCenter), aHead, aSway, aDelay, aT);
  vec2 c2 = deform(feature(aCenter + aTangent * 0.006), aHead, aSway, aDelay, aT);
  vec2 dir = normalize(c2 - c + vec2(1e-6, 0.0));
  vec2 n = vec2(-dir.y, dir.x);
  vec2 pos = c + n * aSide * aWidth * uThick;
  vSide = aSide;
  vT = aT;
  vTint = aTint;
  vBright = aBright;
  vDist = aDist;
  vGroup = aGroup;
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

void main() {
  if (vReveal < 0.0) discard;
  float d = abs(vSide);
  float core = exp(-d * d * 55.0);
  float halo = exp(-d * d * 5.5) * (0.35 + 0.35 * uGlow);
  vec3 line = vTint < 0.5 ? mix(uPrimary, uCore, 0.55) : (vTint < 1.5 ? uPrimary : uAccent);
  vec3 col = mix(line, uCore, core * 0.85) * (core * 1.5 + halo);
  // the freshly drawn tip burns brighter while the figure weaves itself
  float tip = smoothstep(0.35, 0.0, vReveal);
  col += uCore * core * tip * 2.5;
  // thinking: sparks run along the inner lines
  float run = smoothstep(0.93, 1.0, fract(vT * 1.6 - uTime * 0.85 + vSeed)) * step(2.5, vGroup) * step(vGroup, 3.5);
  // speaking: light pulses out from the heart
  float heart = exp(-vDist * 2.8);
  float wave = exp(-pow((vDist - uPulse) * 9.0, 2.0)) * step(0.001, uPulse);
  float shimmer = 0.88 + 0.12 * sin(uTime * 2.2 + vT * 23.0 + vSeed * 40.0);
  // beads: break each line into flickering grains of light so it reads as particles
  float cell = floor(vT * (90.0 + vSeed * 60.0));
  float h = fract(sin(cell * 12.9898 + vSeed * 78.233) * 43758.5453);
  float bead = 0.45 + 1.1 * pow(h, 2.5) * (0.6 + 0.4 * sin(uTime * (2.0 + h * 4.0) + h * 30.0));
  shimmer *= mix(1.0, bead, step(vGroup, 4.5));
  float energy = (1.0 + uTalk * 1.1 * heart + uListen * 0.3 + uThink * run * 3.0 + wave * 2.2) * uMoodBright * shimmer;
  gl_FragColor = vec4(col * vBright * energy * uDim * 0.62, 1.0);
}
`;

export const dustVert = /* glsl */ `
${deform}
attribute vec2 aTarget;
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
  vec2 target = deform(aTarget, aHead, aSway, aSeed, 0.5);
  vec2 dir = target - orb;
  vec2 perp = vec2(-dir.y, dir.x);
  vec2 pos = mix(orb, target, e) + perp * sin(e * 3.14159) * (fract(aSeed * 3.3) - 0.5) * 0.9;
  // settled grains drift and breathe
  pos += e * vec2(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 31.0)) * 0.004;
  pos += e * normalize(pos - uHeart + 1e-5) * uTalk * 0.01 * exp(-aDist * 2.0);
  pos -= e * (pos - uHeart) * uListen * 0.015;
  vTint = aTint;
  float tw = 0.55 + 0.45 * sin(uTime * (1.5 + fract(aSeed * 9.1) * 3.0) + aSeed * 60.0);
  vAlpha = tw * mix(0.9, 0.75, e);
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

export const fillVert = /* glsl */ `
${deform}
uniform float uNeckY;
uniform float uChinY;
varying vec2 vPos;
void main() {
  float head = smoothstep(uNeckY + 0.02, uChinY + 0.02, position.y);
  vec2 p = deform(position.xy, head, 0.0, 0.0, 0.0);
  vPos = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
}
`;

export const fillFrag = /* glsl */ `
uniform vec3 uBg;
uniform vec3 uPrimary;
uniform float uBorn;
uniform float uDim;
uniform vec2 uHeart;
uniform float uTalk;
varying vec2 vPos;
void main() {
  float show = smoothstep(1.2, 3.6, uBorn);
  float glow = exp(-length(vPos - uHeart) * 3.2);
  vec3 col = uBg * 0.35 + uPrimary * glow * (0.12 + uTalk * 0.18);
  gl_FragColor = vec4(col, 0.93 * show * mix(0.6, 1.0, uDim));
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
  col += uPrimary * smoothstep(0.4, 1.0, n) * 0.22 * uEnergy;
  col += uAccent * smoothstep(0.7, 1.0, fbm(p * 1.7 - q - t)) * 0.06 * uEnergy;
  // faint stars
  float star = step(0.9975, hash(floor(vUv * vec2(uAspect, 1.0) * 380.0)));
  col += star * 0.18 * (0.5 + 0.5 * sin(uTime * 2.0 + hash(floor(vUv * 380.0)) * 30.0));
  // vignette
  float v = smoothstep(1.25, 0.25, length((vUv - 0.5) * vec2(uAspect * 0.9, 1.15)));
  gl_FragColor = vec4(col * (0.2 + 0.8 * v), 1.0);
}
`;
