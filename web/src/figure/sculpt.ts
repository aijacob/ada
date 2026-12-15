import type { Appearance } from "../../../src/types";

/**
 * The sculpted body: a smooth mannequin bust defined as a signed distance
 * field (blended ellipsoids and capsules, mirrored, so it is always exactly
 * symmetric). The GPU raymarches it; rim light draws the silhouette and light
 * contours wrap the forms. The same field is mirrored in TypeScript below so
 * particles can be scattered on the real surface.
 *
 * Units are figure space: y up, the crown near 0.9, the chin near 0.16, the
 * collarbone notch near -0.2, z towards the viewer.
 */

export interface SculptParams {
  shoulders: number; // x scale of shoulders, arms and torso
  head: number; // head scale
  bust: number; // 0 none .. 1 full
  neck: number; // neck thickness scale
  masc: number; // 0..1 broader chest and pecs
}

export function sculptParams(a: Appearance): SculptParams {
  const masc = a.build === "masculine" ? 1 : 0;
  return {
    shoulders: 0.8 + a.shoulderWidth * 0.22 + masc * 0.08,
    head: 1.0 + a.headSize * 0.2,
    bust: a.build === "feminine" ? 1 : a.build === "neutral" ? 0.45 : 0,
    neck: a.build === "masculine" ? 1.25 : a.build === "neutral" ? 1.1 : 1,
    masc,
  };
}

export const HEAD_C: [number, number, number] = [0, 0.525, 0];
export const HEART: [number, number, number] = [0, -0.3, 0.2];

export const sdfGlsl = /* glsl */ `
uniform vec4 uShape;   // shoulders, head, bust, neck
uniform float uMasc;

float sdE(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}
float sdC(vec3 p, vec3 a, vec3 b, float ra, float rb) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float headSDF(vec3 p) {
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float cranium = sdE(p - vec3(0.0, 0.6, -0.01), vec3(0.258, 0.3, 0.275));
  // the face narrows from the cheekbones to a small, pointed chin
  // a tapered cone from the cheekbones to the chin gives the face its almond shape
  float jaw = sdC(p, vec3(0.0, 0.44, 0.02), vec3(0.0, 0.205, 0.085), 0.17, 0.045);
  jaw = smin(jaw, sdE(p - vec3(0.0, 0.4, 0.03), vec3(0.15, 0.13, 0.16)), 0.05);
  float d = smin(cranium, jaw, 0.2);
  float cheek = sdE(q - vec3(0.12, 0.43, 0.12), vec3(0.09, 0.08, 0.08));
  d = smin(d, cheek, 0.08);
  float ear = sdE(q - vec3(0.252, 0.512, -0.035), vec3(0.03, 0.064, 0.042));
  return smin(d, ear, 0.025);
}

float bodySDF(vec3 p) {
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float ss = uShape.x, nw = uShape.w;
  // a long, slender neck
  float neck = sdC(p, vec3(0.0, 0.34, -0.035), vec3(0.0, -0.12, -0.015), 0.104 * nw, 0.12 * nw);
  // the two long neck muscles that meet at the collarbone notch
  float scm = sdC(q, vec3(0.085, 0.27, -0.02), vec3(0.018, -0.12, 0.085), 0.028 * nw, 0.02 * nw);
  neck = smin(neck, scm, 0.05);
  // trapezius: a long concave slope from the neck out to high, rounded shoulders
  float trap = sdC(q, vec3(0.05, 0.07, -0.07), vec3(0.44 * ss, -0.075, -0.04), 0.074 * nw, 0.066);
  float delt = sdE(q - vec3(0.49 * ss, -0.17, 0.0), vec3(0.135, 0.16, 0.14));
  float chest = sdE(p - vec3(0.0, -0.42, -0.01), vec3(0.4 * ss, 0.43, 0.23 + 0.03 * uMasc));
  float waist = sdE(p - vec3(0.0, -1.1, -0.02), vec3(0.33 * ss * (1.0 - 0.08 * (1.0 - uMasc)), 0.75, 0.21));
  float clav = sdC(q, vec3(0.03, -0.15, 0.15), vec3(0.36 * ss, -0.1, 0.06), 0.012, 0.01);
  float torso = smin(chest, waist, 0.3);
  torso = smin(torso, trap, 0.2);
  torso = smin(torso, clav, 0.06);
  torso = smin(torso, delt, 0.16);
  if (uShape.z > 0.02) {
    float bust = sdE(q - vec3(0.19, -0.45, 0.12), vec3(0.16, 0.145, 0.145) * (0.65 + 0.35 * uShape.z));
    torso = smin(torso, bust, 0.16);
  }
  if (uMasc > 0.02) {
    float pec = sdE(q - vec3(0.19, -0.33, 0.12), vec3(0.2, 0.12, 0.1));
    torso = smin(torso, pec, 0.1);
  }
  // upper arm with a soft bicep, a narrower elbow, then the forearm swelling slightly again
  float arm = sdC(q, vec3(0.51 * ss, -0.24, 0.0), vec3(0.55 * ss, -1.1, -0.02), 0.106, 0.08);
  arm = smin(arm, sdE(q - vec3(0.53 * ss, -0.6, 0.02), vec3(0.11, 0.27, 0.105)), 0.08);
  arm = smin(arm, sdC(q, vec3(0.55 * ss, -1.1, -0.02), vec3(0.59 * ss, -1.75, 0.03), 0.084, 0.066), 0.05);
  arm = smin(arm, delt, 0.12);
  float d = smin(torso, arm, 0.035); // keep a crease where the arm meets the body
  return smin(d, neck, 0.13);
}
`;

/* ------------- the same field on the CPU, for placing particles ------------- */

type V3 = [number, number, number];
const len = (x: number, y: number, z: number) => Math.hypot(x, y, z);
function sdE(p: V3, r: V3) {
  const k0 = len(p[0] / r[0], p[1] / r[1], p[2] / r[2]);
  const k1 = len(p[0] / (r[0] * r[0]), p[1] / (r[1] * r[1]), p[2] / (r[2] * r[2]));
  return (k0 * (k0 - 1)) / Math.max(k1, 1e-5);
}
function sdC(p: V3, a: V3, b: V3, ra: number, rb: number) {
  const pa: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const ba: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2])));
  return len(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - (ra + (rb - ra) * h);
}
function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const sub = (p: V3, c: V3): V3 => [p[0] - c[0], p[1] - c[1], p[2] - c[2]];

export function sculptSDF(p: V3, s: SculptParams): number {
  // head, scaled about its centre
  const hp: V3 = [(p[0] - HEAD_C[0]) / s.head + HEAD_C[0], (p[1] - HEAD_C[1]) / s.head + HEAD_C[1], p[2] / s.head];
  const hq: V3 = [Math.abs(hp[0]), hp[1], hp[2]];
  const jaw = smin(sdC(hp, [0, 0.44, 0.02], [0, 0.205, 0.085], 0.17, 0.045), sdE(sub(hp, [0, 0.4, 0.03]), [0.15, 0.13, 0.16]), 0.05);
  let dh = smin(sdE(sub(hp, [0, 0.6, -0.01]), [0.258, 0.3, 0.275]), jaw, 0.2);
  dh = smin(dh, sdE(sub(hq, [0.12, 0.43, 0.12]), [0.09, 0.08, 0.08]), 0.08);
  dh = smin(dh, sdE(sub(hq, [0.252, 0.512, -0.035]), [0.03, 0.064, 0.042]), 0.025) * s.head;

  const q: V3 = [Math.abs(p[0]), p[1], p[2]];
  const ss = s.shoulders,
    nw = s.neck;
  let neck = sdC(p, [0, 0.34, -0.035], [0, -0.12, -0.015], 0.104 * nw, 0.12 * nw);
  neck = smin(neck, sdC(q, [0.085, 0.27, -0.02], [0.018, -0.12, 0.085], 0.028 * nw, 0.02 * nw), 0.05);
  const trap = sdC(q, [0.05, 0.07, -0.07], [0.44 * ss, -0.075, -0.04], 0.074 * nw, 0.066);
  const delt = sdE(sub(q, [0.49 * ss, -0.17, 0]), [0.135, 0.16, 0.14]);
  const chest = sdE(sub(p, [0, -0.42, -0.01]), [0.4 * ss, 0.43, 0.23 + 0.03 * s.masc]);
  const waist = sdE(sub(p, [0, -1.1, -0.02]), [0.33 * ss * (1 - 0.08 * (1 - s.masc)), 0.75, 0.21]);
  const clav = sdC(q, [0.03, -0.15, 0.15], [0.36 * ss, -0.1, 0.06], 0.012, 0.01);
  let torso = smin(chest, waist, 0.3);
  torso = smin(torso, trap, 0.2);
  torso = smin(torso, clav, 0.06);
  torso = smin(torso, delt, 0.16);
  if (s.bust > 0.02) {
    const k = 0.65 + 0.35 * s.bust;
    torso = smin(torso, sdE(sub(q, [0.19, -0.45, 0.12]), [0.16 * k, 0.145 * k, 0.145 * k]), 0.16);
  }
  if (s.masc > 0.02) torso = smin(torso, sdE(sub(q, [0.19, -0.33, 0.12]), [0.2, 0.12, 0.1]), 0.1);
  let arm = sdC(q, [0.51 * ss, -0.24, 0], [0.55 * ss, -1.1, -0.02], 0.106, 0.08);
  arm = smin(arm, sdE(sub(q, [0.53 * ss, -0.6, 0.02]), [0.11, 0.27, 0.105]), 0.08);
  arm = smin(arm, sdC(q, [0.55 * ss, -1.1, -0.02], [0.59 * ss, -1.75, 0.03], 0.084, 0.066), 0.05);
  arm = smin(arm, delt, 0.12);
  const body = smin(smin(torso, arm, 0.035), neck, 0.13);
  return smin(body, dh, 0.06);
}

/** March a ray straight into the screen at (x, y); returns the front surface depth or null. */
export function surfaceZ(x: number, y: number, s: SculptParams): number | null {
  let z = 1.2;
  for (let i = 0; i < 64; i++) {
    const d = sculptSDF([x, y, z], s);
    if (d < 0.002) return z;
    z -= d * 0.85;
    if (z < -1.2) return null;
  }
  return null;
}
