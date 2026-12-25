import * as THREE from "three";
import type { Appearance } from "../../../src/types";
import { BUST_FEMALE, BUST_INDEX, BUST_MALE, BUST_VERTS } from "./bust-data";

/**
 * The body: a real human bust. The mesh comes from the MakeHuman base mesh (CC0),
 * shaped as a young adult with ideal proportions, arms lowered to hang naturally and
 * the eyes, nose and mouth smoothed away into a mannequin face (see tools/bust).
 * Two builds share one topology, so any character can sit anywhere between them.
 *
 * Units are figure space: y up, the crown near 0.92, the chin at 0.12, the
 * collarbone notch near -0.2, z towards the viewer.
 */

export interface SculptParams {
  shoulders: number; // x scale of shoulders, arms and torso
  head: number; // head scale
  bust: number; // 1 feminine .. 0 masculine (used by the line drawing)
  neck: number; // kept for compatibility
  masc: number; // 0 feminine .. 1 masculine: blend between the two builds
  /** 1 when the hair leaves the ears bare: then they are real ears, not tucked away */
  ears: number;
  key: string;
}

export function sculptParams(a: Appearance): SculptParams {
  const masc = a.build === "masculine" ? 1 : a.build === "neutral" ? 0.45 : 0;
  const shoulders = 0.9 + a.shoulderWidth * 0.2 - 0.05 * masc;
  const head = 1.0 + a.headSize * 0.2;
  const ears = a.hair === "short" || a.hair === "bun" || a.hair === "none" ? 1 : 0;
  return { shoulders, head, bust: 1 - masc, neck: 1, masc, ears, key: `${masc}|${shoulders.toFixed(3)}|${head.toFixed(3)}|${ears}` };
}

/** The head is carried this much further back than the scan it came from: upright, not craning. */
const UPRIGHT = 0.05;
const carried = (y: number) => UPRIGHT * smooth(-0.12, 0.3, y);

export const HEAD_C: [number, number, number] = [0, 0.525, 0.12];
export const HEART: [number, number, number] = [0, -0.36, 0.3];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function bytes(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
let base: { f: Float32Array; m: Float32Array; idx: Uint16Array } | null = null;
const raw = () => (base ??= { f: new Float32Array(bytes(BUST_FEMALE)), m: new Float32Array(bytes(BUST_MALE)), idx: new Uint16Array(bytes(BUST_INDEX)) });

/** A depth map of the front surface, so lines and particles can sit on the skin. */
export interface DepthMap {
  x0: number;
  y0: number;
  cell: number;
  w: number;
  h: number;
  z: Float32Array;
  /** back-most depth per cell, so hair can lie on the back and shoulders too */
  zb: Float32Array;
}

interface Built {
  positions: Float32Array;
  index: Uint16Array;
  depth: DepthMap;
}
const cache = new Map<string, Built>();

function build(s: SculptParams): Built {
  const hit = cache.get(s.key);
  if (hit) return hit;
  const { f, m, idx } = raw();
  const pos = new Float32Array(BUST_VERTS * 3);
  for (let i = 0; i < BUST_VERTS; i++) {
    let x = f[i * 3] + (m[i * 3] - f[i * 3]) * s.masc;
    let y = f[i * 3 + 1] + (m[i * 3 + 1] - f[i * 3 + 1]) * s.masc;
    let z = f[i * 3 + 2] + (m[i * 3 + 2] - f[i * 3 + 2]) * s.masc;
    // under long hair the ears are tucked in close to the skull, so nothing pokes through
    const earBand = smooth(0.3, 0.38, y) * (1 - smooth(0.6, 0.68, y));
    const ax = Math.abs(x);
    if (earBand > 0 && ax > 0.235) x = Math.sign(x) * (ax - (ax - 0.235) * (s.ears ? 0.12 : 0.65) * earBand);
    // shoulders and torso widen below the neck
    x *= 1 + (s.shoulders - 1) * (1 - smooth(-0.12, 0.08, y));
    // the head scales about its centre
    const k = 1 + (s.head - 1) * smooth(0.04, 0.2, y);
    x = HEAD_C[0] + (x - HEAD_C[0]) * k;
    y = HEAD_C[1] + (y - HEAD_C[1]) * k;
    z = HEAD_C[2] + (z - HEAD_C[2]) * k;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z - carried(y);
  }
  const built = { positions: pos, index: idx, depth: depthMap(pos, idx) };
  cache.set(s.key, built);
  return built;
}

/** Rasterise the triangles into a grid of front-most depths (orthographic, looking down -z). */
function depthMap(pos: Float32Array, idx: Uint16Array): DepthMap {
  const cell = 0.006,
    x0 = -1.3,
    y0 = -2.05;
  const w = Math.ceil(2.6 / cell),
    h = Math.ceil(3.15 / cell);
  const z = new Float32Array(w * h).fill(-Infinity);
  const zb = new Float32Array(w * h).fill(Infinity);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ax = (pos[a] - x0) / cell,
      ay = (pos[a + 1] - y0) / cell,
      az = pos[a + 2];
    const bx = (pos[b] - x0) / cell,
      by = (pos[b + 1] - y0) / cell,
      bz = pos[b + 2];
    const cx = (pos[c] - x0) / cell,
      cy = (pos[c + 1] - y0) / cell,
      cz = pos[c + 2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let j = minY; j <= maxY; j++) {
      for (let i = minX; i <= maxX; i++) {
        const px = i + 0.5,
          py = j + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const d = w0 * az + w1 * bz + w2 * cz;
        const k = j * w + i;
        if (d > z[k]) z[k] = d;
        if (d < zb[k]) zb[k] = d;
      }
    }
  }
  return { x0, y0, cell, w, h, z, zb };
}

/** Depth of the front surface at (x, y), or null where (x, y) is off the body. */
export function surfaceZ(x: number, y: number, s: SculptParams): number | null {
  const d = build(s).depth;
  const i = Math.floor((x - d.x0) / d.cell),
    j = Math.floor((y - d.y0) / d.cell);
  if (i < 0 || j < 0 || i >= d.w || j >= d.h) return null;
  const v = d.z[j * d.w + i];
  if (!Number.isFinite(v)) return null;
  // between the middles of the four nearest cells, so lines on the skin run smooth, not in steps
  const fx = (x - d.x0) / d.cell - 0.5,
    fy = (y - d.y0) / d.cell - 0.5;
  const i0 = Math.floor(fx),
    j0 = Math.floor(fy);
  if (i0 < 0 || j0 < 0 || i0 + 1 >= d.w || j0 + 1 >= d.h) return v;
  const at = (a: number, b: number) => { const q = d.z[b * d.w + a]; return Number.isFinite(q) ? q : v; };
  const u = fx - i0,
    w = fy - j0;
  return (at(i0, j0) * (1 - u) + at(i0 + 1, j0) * u) * (1 - w) + (at(i0, j0 + 1) * (1 - u) + at(i0 + 1, j0 + 1) * u) * w;
}

/** Front and back depth of the body at (x, y), or null off the body. */
export function bodyColumn(x: number, y: number, s: SculptParams): { front: number; back: number } | null {
  const d = build(s).depth;
  const i = Math.floor((x - d.x0) / d.cell),
    j = Math.floor((y - d.y0) / d.cell);
  if (i < 0 || j < 0 || i >= d.w || j >= d.h) return null;
  const f = d.z[j * d.w + i];
  return Number.isFinite(f) ? { front: f, back: d.zb[j * d.w + i] } : null;
}

/** The skull as an ellipsoid (figure space, head size applied): where hair grows. */
export function skull(s: SculptParams): { c: [number, number, number]; r: [number, number, number] } {
  const c: [number, number, number] = [0, 0.59, 0.16 - 0.015 * s.masc];
  const r: [number, number, number] = [0.245 + 0.01 * s.masc, 0.335, 0.325 + 0.035 * s.masc];
  return {
    c: [HEAD_C[0] + (c[0] - HEAD_C[0]) * s.head, HEAD_C[1] + (c[1] - HEAD_C[1]) * s.head, HEAD_C[2] + (c[2] - HEAD_C[2]) * s.head - UPRIGHT],
    r: [r[0] * s.head, r[1] * s.head, r[2] * s.head],
  };
}

/** Half-width of the silhouette at height y. */
export function silhouetteHalfWidth(y: number, s: SculptParams): number {
  const d = build(s).depth;
  const j = Math.floor((y - d.y0) / d.cell);
  if (j < 0 || j >= d.h) return 0;
  let best = 0;
  for (let i = 0; i < d.w; i++) if (Number.isFinite(d.z[j * d.w + i])) best = Math.max(best, Math.abs(d.x0 + (i + 0.5) * d.cell));
  return best;
}

/** The bust as renderable geometry, with smooth normals facing outward. */
export function bustGeometry(s: SculptParams): THREE.BufferGeometry {
  const b = build(s);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(b.positions.slice(), 3));
  g.setIndex(new THREE.BufferAttribute(b.index, 1));
  g.computeVertexNormals();
  return g;
}
