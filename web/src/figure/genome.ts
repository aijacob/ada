import type { Appearance } from "../../../src/types";
import { hair3D, type HairSheet } from "./hair";
import { sculptParams, surfaceZ } from "./sculpt";

/**
 * The figure genome: turns a handful of appearance sliders into the lines of
 * light that make up a character. Everything is procedural and seeded, so the
 * same character always weaves the same body, and every slider change is live.
 *
 * Figure space: x in about [-1, 1], y from -1.3 (cut off by the screen) to ~1.1.
 */

export type Vec2 = [number, number];

export const enum Tint {
  Core = 0,
  Primary = 1,
  Accent = 2,
}

export type Group = "outline" | "face" | "hair" | "inner" | "halo";

export interface Line {
  pts: Vec2[];
  width: number;
  tint: Tint;
  group: Group;
  /** 0..1 how much the line drifts in the air (hair). */
  sway: number;
  /** Per-point weight for how much each point follows head turns. */
  head: number[];
  /** Seconds after summoning when this line starts to appear. */
  delay: number;
  brightness: number;
  /** Depth per point, so hair wraps round the 3D head when it turns. */
  z?: number[];
  /** Visibility per point (0..1): hair that passes behind the body is hidden there. */
  vis?: number[];
  /** Which way the hair faces at each point. */
  face?: [number, number, number][];
}

export interface FigureGeometry {
  lines: Line[];
  silhouette: Vec2[];
  heart: Vec2;
  headCenter: Vec2;
  headRadius: number;
  neckY: number;
  chinY: number;
  /** The solid volume under the hair. */
  sheets?: HairSheet[];
}

/* ---------- small math helpers ---------- */

export function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function cubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, n = 28): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function quad(p0: Vec2, c: Vec2, p1: Vec2, n = 20): Vec2[] {
  return cubic(p0, [lerp(p0[0], c[0], 2 / 3), lerp(p0[1], c[1], 2 / 3)], [lerp(p1[0], c[0], 2 / 3), lerp(p1[1], c[1], 2 / 3)], p1, n);
}

/** Resample a polyline to evenly spaced points. */
export function resample(pts: Vec2[], step = 0.012): Vec2[] {
  if (pts.length < 2) return pts;
  const out: Vec2[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      out.push([lerp(ax, bx, t), lerp(ay, by, t)]);
      d += step;
    }
    carry = len - (d - step);
  }
  const last = pts[pts.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > step * 0.3) out.push(last);
  return out;
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i],
      [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* ---------- the generator ---------- */

/**
 * Centripetal Catmull-Rom through the given points: smooth, no overshoot,
 * so hand-placed anatomy points become clean flowing curves.
 */
export function spline(pts: Vec2[], perSeg = 14): Vec2[] {
  if (pts.length < 3) return pts;
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  const out: Vec2[] = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const d = (a: Vec2, b: Vec2) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, 0.5);
    const t0 = 0,
      t1 = t0 + d(p0, p1),
      t2 = t1 + d(p1, p2),
      t3 = t2 + d(p2, p3);
    for (let j = 0; j < perSeg; j++) {
      const t = t1 + ((t2 - t1) * j) / perSeg;
      const L = (a: Vec2, b: Vec2, ta: number, tb: number): Vec2 => {
        const k = tb === ta ? 0 : (t - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      };
      const A1 = L(p0, p1, t0, t1),
        A2 = L(p1, p2, t1, t2),
        A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2),
        B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/*
 * The body is authored by hand as an anatomical bust on a 1440-wide canvas
 * (centre x = 720, crown ~ y 90, collarbone notch ~ y 590), left side only,
 * then mirrored. Sliders reshape it: head size, shoulder width, build, hair.
 * Canvas pixels map to figure space with X = (x - 720) / 400, Y = (500 - y) / 400.
 */
const CX = 720;
const toFig = (p: Vec2): Vec2 => [(p[0] - CX) / 400, (500 - p[1]) / 400];

export function generateFigure(a: Appearance, seed: string): FigureGeometry {
  const r = rng(seed + JSON.stringify([a.build, a.hair]));
  const lines: Line[] = [];
  const fem = a.build === "feminine",
    masc = a.build === "masculine";

  const headScale = 1.0 + a.headSize * 0.2; // keep in step with sculptParams()
  const shoulderScale = 0.8 + a.shoulderWidth * 0.22 + (masc ? 0.08 : 0);
  const neckScale = masc ? 1.3 : fem ? 1 : 1.12;
  const HEAD_C: Vec2 = [CX, 290];

  /** Reshape a canvas point by the sliders, then map it into figure space. */
  const shape = (p: Vec2, part: "head" | "body" | "neck" = "body"): Vec2 => {
    let [x, y] = p;
    if (part === "head") {
      x = HEAD_C[0] + (x - HEAD_C[0]) * headScale;
      y = HEAD_C[1] + (y - HEAD_C[1]) * headScale;
      if (masc && y > 330) x = CX + (x - CX) * (1 + 0.1 * smooth(330, 420, y));
    } else if (part === "neck") {
      x = CX + (x - CX) * neckScale;
    } else {
      const k = smooth(500, 640, y);
      x = CX + (x - CX) * lerp(neckScale, shoulderScale, k);
    }
    return toFig([x, y]);
  };
  /** Flip a left-side curve onto the right side. */
  const mirror = (pts: Vec2[], _s?: number): Vec2[] => pts.map(([x, y]) => [CX - (x - CX), y]);

  // Where things are, in canvas pixels
  const chinPx = 437,
    neckBasePx = 525;
  const headW = (yPx: number) => smooth(neckBasePx, chinPx - 10, yPx);
  const heart = toFig([CX, 644]);
  const dist = (p: Vec2) => Math.hypot(p[0] - heart[0], (p[1] - heart[1]) * 0.9);

  type Opts = Partial<Line> & { group: Group; tint: Tint; width: number };
  const push = (figPts: Vec2[], headWeights: number[], o: Opts, depth?: (p: Vec2) => number, visible?: (p: Vec2) => number) => {
    const rs = resample(figPts, 0.009);
    if (rs.length < 2) return;
    // head weights follow resampled positions by nearest source point
    const hw = rs.map((p) => {
      let best = 0,
        bd = Infinity;
      for (let i = 0; i < figPts.length; i++) {
        const d = Math.abs(figPts[i][1] - p[1]) + Math.abs(figPts[i][0] - p[0]);
        if (d < bd) (bd = d), (best = i);
      }
      return headWeights[best] ?? 0;
    });
    const d0 = Math.min(...rs.map(dist));
    let vis: number[] | undefined;
    if (visible) {
      const raw = rs.map(visible);
      // soften the cut so strands slip behind the body instead of snapping off
      vis = raw.map((_, i) => {
        let acc = 0,
          n = 0;
        for (let j = Math.max(0, i - 4); j <= Math.min(raw.length - 1, i + 4); j++) (acc += raw[j]), n++;
        return acc / n;
      });
    }
    lines.push({ pts: rs, sway: 0, brightness: 1, delay: 0.45 + d0 * 1.5 + r() * 0.2, head: hw, z: depth ? rs.map(depth) : undefined, vis, ...o });
  };

  /**
   * Draw a curve on both sides. `echo` adds faint parallel strokes beside the
   * main one, like an artist going over a line twice: it gives the glow depth.
   */
  const both = (canvasPts: Vec2[], part: "head" | "body" | "neck", o: Opts, echo = 0, sides = [-1, 1]) => {
    for (const s of sides) {
      const src = s < 0 ? canvasPts : mirror(canvasPts, -1);
      const curve = spline(src);
      const fig = curve.map((p) => shape(p, part));
      const hw = curve.map((p) => (part === "head" ? 1 : headW(p[1])));
      push(fig, hw, o);
      for (let e = 0; e < echo; e++) {
        const off = (e % 2 ? -1 : 1) * (0.004 + 0.003 * e) * (1 + r() * 0.5);
        const shifted = fig.map((p, i) => {
          const q = fig[Math.min(fig.length - 1, i + 1)],
            pr = fig[Math.max(0, i - 1)];
          const tx = q[0] - pr[0],
            ty = q[1] - pr[1];
          const len = Math.hypot(tx, ty) || 1;
          const wob = Math.sin(i * 0.15 + e * 2) * 0.002;
          return [p[0] - (ty / len) * (off + wob), p[1] + (tx / len) * (off + wob)] as Vec2;
        });
        push(shifted, hw, { ...o, width: o.width * 0.45, brightness: (o.brightness ?? 1) * 0.42, tint: e % 2 ? Tint.Primary : o.tint });
      }
    }
  };

  /**
   * Contour families: copies of a curve offset towards the inside of the body,
   * each trimmed a little differently. Stacked together they read as the light
   * wrapping round a shoulder or a jaw, which is what gives the body volume.
   */
  const family = (canvasPts: Vec2[], part: "head" | "body" | "neck", offsets: number[], o: Opts, trim: [number, number] = [0, 1]) => {
    const base = spline(canvasPts);
    const n = base.length;
    offsets.forEach((off, idx) => {
      const a0 = Math.floor(n * (trim[0] + r() * 0.12 * (idx + 1)));
      const a1 = Math.ceil(n * (trim[1] - r() * 0.12 * (idx + 1)));
      const seg = base.slice(Math.max(0, a0), Math.min(n, a1));
      if (seg.length < 4) return;
      const normals = seg.map((_, i) => {
        const q = seg[Math.min(seg.length - 1, i + 1)],
          pr = seg[Math.max(0, i - 1)];
        const nx = -(q[1] - pr[1]),
          ny = q[0] - pr[0];
        const l = Math.hypot(nx, ny) || 1;
        return [nx / l, ny / l] as Vec2;
      });
      // one side for the whole curve: whichever faces the body's centre line on average
      const sign = normals.reduce((acc, nrm, i) => acc + nrm[0] * (CX - seg[i][0]), 0) >= 0 ? 1 : -1;
      const shifted = seg.map((p, i) => {
        const wob = Math.sin(i * 0.11 + idx * 1.7) * off * 0.08;
        return [p[0] + sign * normals[i][0] * (off + wob), p[1] + sign * normals[i][1] * (off + wob)] as Vec2;
      });
      const fade = 1 - idx / (offsets.length + 0.5);
      both(shifted, part, { ...o, brightness: (o.brightness ?? 1) * fade, tint: idx % 2 ? Tint.Accent : o.tint, width: o.width * (0.9 - idx * 0.1) });
    });
  };

  // The body itself is sculpted in 3D (see sculpt.ts). On top of it go the flow lines an
  // illustrator would draw: neck muscles meeting at the collarbone notch, the collarbones
  // running out over the shoulders, the curves of the chest. They are authored in figure
  // space and laid onto the real surface, so they turn with the body.
  const sp = sculptParams(a);
  const sx = (x: number) => x * lerp(1, sp.shoulders, smooth(0.06, 0.3, Math.abs(x)));
  const hwFig = (y: number) => smooth(0.06, 0.3, y);
  const flow = (pts: Vec2[], o: { tint: Tint; width: number; brightness: number; echo?: number; head?: boolean }) => {
    for (const side of [-1, 1]) {
      const src = pts.map(([x, y]) => (o.head ? ([side * x * sp.head, (y - 0.525) * sp.head + 0.525] as Vec2) : ([side * sx(x), y] as Vec2)));
      const curve = spline(src, 16);
      // keep only the parts that actually sit on the body
      let run: Vec2[] = [];
      const flush = () => {
        if (run.length > 3) {
          const line = run.slice();
          const z = settle(line);
          push(line, line.map((p) => (o.head ? 1 : hwFig(p[1]))), { group: "inner", tint: o.tint, width: o.width * 1.2, brightness: o.brightness * 1.4 }, z);
          for (let e = 0; e < (o.echo ?? 0); e++) {
            const off = (e % 2 ? -1 : 1) * (0.006 + 0.004 * e);
            const shifted = line.map((p, i) => {
              const q = line[Math.min(line.length - 1, i + 1)],
                pr = line[Math.max(0, i - 1)];
              const tx = q[0] - pr[0],
                ty = q[1] - pr[1];
              const l = Math.hypot(tx, ty) || 1;
              return [p[0] - (ty / l) * off, p[1] + (tx / l) * off] as Vec2;
            });
            push(shifted, shifted.map((p) => (o.head ? 1 : hwFig(p[1]))), { group: "inner", tint: e % 2 ? Tint.Primary : o.tint, width: o.width * 0.55, brightness: o.brightness * 0.6 }, z);
          }
        }
        run = [];
      };
      for (const p of curve) {
        if (surfaceZ(p[0], p[1], sp) === null) flush();
        else run.push(p);
      }
      flush();
    }
  };
  /**
   * Depth along a line drawn on the skin, smoothed: near the edge of an arm the surface falls away
   * so steeply that a hair's breadth sideways is a finger's breadth in depth, and a line that
   * followed every step of it would zigzag as soon as the body turned.
   */
  const settle = (line: Vec2[]): ((p: Vec2) => number) => {
    let zs = line.map((p) => surfaceZ(p[0], p[1], sp) ?? 0);
    const R = Math.max(3, Math.round(line.length * 0.09));
    // a median first, so one stray step can't pull the line, then a soft average
    zs = zs.map((_, i) => zs.slice(Math.max(0, i - R), i + R + 1).sort((a, b) => a - b)[Math.floor((Math.min(zs.length, i + R + 1) - Math.max(0, i - R)) / 2)]);
    for (let r = 0; r < 3; r++) zs = zs.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - R); j <= Math.min(zs.length - 1, i + R); j++) { const w = 1 - Math.abs(j - i) / (R + 1); s += zs[j] * w; n += w; } return s / n; });
    return (p) => {
      let best = 0, bd = Infinity;
      for (let i = 0; i < line.length; i++) { const d = Math.hypot(line[i][0] - p[0], line[i][1] - p[1]); if (d < bd) (bd = d), (best = i); }
      // between two points of the line: neither one nor the other, but the place between them
      const j = best > 0 && (best === line.length - 1 || Math.hypot(line[best - 1][0] - p[0], line[best - 1][1] - p[1]) < Math.hypot(line[best + 1][0] - p[0], line[best + 1][1] - p[1])) ? best - 1 : Math.min(line.length - 1, best + 1);
      const dj = Math.hypot(line[j][0] - p[0], line[j][1] - p[1]);
      return (zs[best] * dj + zs[j] * bd) / (dj + bd || 1) + 0.014;
    };
  };
  const curvy = sp.bust > 0.3;
  /** Resample a guide curve to n points spaced evenly along its length. */
  const evenly = (pts: Vec2[], n: number): Vec2[] => {
    const c = spline(pts, 12);
    const acc = [0];
    for (let i = 1; i < c.length; i++) acc.push(acc[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
    const total = acc[acc.length - 1] || 1;
    const out: Vec2[] = [];
    for (let k = 0, j = 0; k < n; k++) {
      const want = (total * k) / (n - 1);
      while (j < acc.length - 2 && acc[j + 1] < want) j++;
      const f = (want - acc[j]) / (acc[j + 1] - acc[j] || 1);
      out.push([lerp(c[j][0], c[j + 1][0], f), lerp(c[j][1], c[j + 1][1], f)]);
    }
    return out;
  };
  /**
   * A family of lines lofted between two guide curves, the way an illustrator hatches a
   * form with nested strokes: the first (outer) line is the boldest, the rest step inward.
   */
  const hatch = (outer: Vec2[], inner: Vec2[], n: number, o: { tint: Tint; width: number; brightness: number; accent?: number; head?: boolean }) => {
    const A = evenly(outer, 24),
      B = evenly(inner, 24);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      const pts = A.map((p, k) => [lerp(p[0], B[k][0], t), lerp(p[1], B[k][1], t)] as Vec2);
      const lead = i === 0;
      const tint = lead ? Tint.Core : r() < (o.accent ?? 0.15) ? Tint.Accent : i % 3 === 1 ? Tint.Core : o.tint;
      flow(pts, {
        tint,
        width: o.width * (lead ? 1.35 : 0.6 + r() * 0.4),
        brightness: o.brightness * (lead ? 1.4 : 0.65 + r() * 0.4),
        head: o.head,
      });
    }
  };

  // Lines are authored on the feminine build; the masculine build is broader, so x widens with it.
  const wide = 1 + 0.3 * sp.masc;
  const W = (pts: Vec2[]): Vec2[] => pts.map(([x, y]) => [x * wide, y]);
  // neck: the long muscles from behind the ear converge into a V at the collarbone notch
  hatch([[0.1, 0.07], [0.085, 0.03], [0.06, -0.03], [0.03, -0.1], [0.005, -0.16]], W([[0.135, 0.08], [0.15, 0.05], [0.18, 0.01], [0.23, -0.04], [0.3, -0.08]]), 4, { tint: Tint.Primary, width: 0.4, brightness: 0.75 });
  // collarbones, running out and up, then over the top of the shoulder and down the arm
  flow(W([[0.02, -0.16], [0.15, -0.15], [0.3, -0.125], [0.45, -0.1], [0.58, -0.1], [0.67, -0.15], [0.72, -0.28], [0.745, -0.48]]), { tint: Tint.Accent, width: 0.4, brightness: 0.65, echo: 1 });
  // shoulders: concentric arcs wrapping the deltoid
  hatch(W([[0.42, -0.09], [0.56, -0.085], [0.66, -0.135], [0.72, -0.27], [0.74, -0.45], [0.745, -0.66]]), W([[0.5, -0.2], [0.56, -0.22], [0.6, -0.3], [0.62, -0.42], [0.625, -0.58]]), 4, { tint: Tint.Primary, width: 0.42, brightness: 0.8 });
  // arms: lines running down the length of the arm
  hatch(W([[0.745, -0.66], [0.77, -0.9], [0.8, -1.15]]), W([[0.57, -0.5], [0.59, -0.76], [0.63, -1.05]]), 3, { tint: Tint.Primary, width: 0.38, brightness: 0.62 });
  if (curvy) {
    // chest: nested chevrons, each sweeping from the collarbone down to a point on the sternum
    hatch([[0.5, -0.13], [0.43, -0.25], [0.32, -0.36], [0.18, -0.44], [0.06, -0.51], [0.004, -0.57]], [[0.08, -0.18], [0.07, -0.24], [0.05, -0.31], [0.025, -0.38], [0.004, -0.45]], 4, { tint: Tint.Primary, width: 0.48, brightness: 0.95, accent: 0.2 });
    // one soft curve in the fold under each breast, found on the body itself
    const fold: Vec2[] = [];
    for (let x = 0.09; x <= 0.36; x += 0.03) {
      let at = 0, drop = 0;
      for (let y = -0.52; y > -0.95; y -= 0.012) {
        const d = (surfaceZ(x * sp.shoulders, y, sp) ?? 0) - (surfaceZ(x * sp.shoulders, y - 0.05, sp) ?? 0);
        if (d > drop) (drop = d), (at = y - 0.025);
      }
      if (drop > 0.02) fold.push([x, at]);
    }
    if (fold.length > 4) {
      for (let i = 0; i < 3; i++) for (let k = 1; k < fold.length - 1; k++) fold[k][1] = (fold[k - 1][1] + 2 * fold[k][1] + fold[k + 1][1]) / 4;
      flow(fold, { tint: Tint.Primary, width: 0.42, brightness: 0.55 });
    }
    // below: lines converge down the torso towards the waist
    hatch([[0.5, -0.55], [0.48, -0.78], [0.43, -0.98], [0.42, -1.2]], [[0.06, -0.85], [0.1, -0.96], [0.13, -1.08], [0.15, -1.25]], 3, { tint: Tint.Primary, width: 0.4, brightness: 0.6 });
  } else {
    // the chest: strokes sweep from the front of the shoulder down to the end of the breastbone
    hatch(W([[0.54, -0.19], [0.46, -0.31], [0.32, -0.43], [0.17, -0.52], [0.06, -0.57], [0.004, -0.6]]), W([[0.09, -0.18], [0.08, -0.24], [0.06, -0.31], [0.03, -0.38], [0.004, -0.45]]), 4, { tint: Tint.Primary, width: 0.46, brightness: 0.85, accent: 0.2 });
    // a faint lower edge, and the line down the middle of the body
    flow(W([[0.1, -0.64], [0.2, -0.665], [0.32, -0.63], [0.43, -0.54], [0.5, -0.43]]), { tint: Tint.Primary, width: 0.36, brightness: 0.4 });
    flow([[0.004, -0.72], [0.005, -0.88], [0.004, -1.1]], { tint: Tint.Primary, width: 0.34, brightness: 0.35 });
    hatch(W([[0.5, -0.55], [0.47, -0.78], [0.43, -1.0], [0.42, -1.2]]), W([[0.06, -0.66], [0.1, -0.82], [0.12, -1.0], [0.13, -1.2]]), 3, { tint: Tint.Primary, width: 0.4, brightness: 0.6 });
  }
  // the sternum seam
  flow([[0.0, -0.17], [0.003, -0.35], [0.004, -0.58]], { tint: Tint.Core, width: 0.55, brightness: 1.1 });

  // the genome also draws the hair and halo.

  /* ---- hair: hundreds of strands grown in 3D (see hair.ts) ---- */
  const hs = headScale;
  /** Add a 3D polyline: resampled evenly along its length, depth kept per point. */
  const push3 = (pts: [number, number, number][], headWeights: number[], o: Opts, facing?: [number, number, number][]) => {
    if (pts.length < 2) return;
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    const total = acc[acc.length - 1];
    const n = Math.max(6, Math.ceil(total / 0.017) + 1);
    const xy: Vec2[] = [],
      zs: number[] = [],
      hw: number[] = [];
    const face: [number, number, number][] | undefined = facing && [];
    for (let k = 0, j = 0; k < n; k++) {
      const want = (total * k) / (n - 1);
      while (j < acc.length - 2 && acc[j + 1] < want) j++;
      const f = (want - acc[j]) / (acc[j + 1] - acc[j] || 1);
      xy.push([lerp(pts[j][0], pts[j + 1][0], f), lerp(pts[j][1], pts[j + 1][1], f)]);
      zs.push(lerp(pts[j][2], pts[j + 1][2], f));
      hw.push(lerp(headWeights[j] ?? 0, headWeights[j + 1] ?? 0, f));
      face?.push(facing![f < 0.5 ? j : j + 1]);
    }
    // hair grows from its root, once the light spreading from the heart has made the head it grows on
    const d0 = (dist(xy[0]) / 0.55 - 0.45 + r() * 0.35) / 1.5;
    lines.push({ pts: xy, z: zs, head: hw, face, sway: 0, brightness: 1, delay: 0.45 + d0 * 1.5 + r() * 0.2, ...o });
  };
  const hair = hair3D(a, sp, r);
  // green and yellow look brighter than violet at the same strength: bring them level
  const rgb = [1, 3, 5].map((i) => Math.pow(parseInt(a.palette.primary.slice(i, i + 2), 16) / 255 || 0, 2.2));
  const even = Math.min(1.1, Math.max(0.6, Math.pow(0.2 / Math.max(0.05, 0.21 * rgb[0] + 0.72 * rgb[1] + 0.07 * rgb[2]), 0.42)));
  for (const st of hair.strands) push3(st.pts, st.head, { group: "hair", sway: st.sway, tint: st.tint as Tint, width: st.width, brightness: st.brightness * even }, st.face);

  /* ---- halo ---- */
  if (a.halo) {
    const ring: Vec2[] = [];
    for (let i = 0; i <= 96; i++) {
      const ang = (i / 96) * Math.PI * 2;
      ring.push([HEAD_C[0] + Math.cos(ang) * 200, HEAD_C[1] - 20 + Math.sin(ang) * 200]);
    }
    const fig = ring.map((p) => shape(p, "head"));
    push(fig, fig.map(() => 0.85), { group: "halo", tint: Tint.Accent, width: 0.45, brightness: 0.6, delay: 3.2 }, () => -0.3);
  }

  const crown = shape([CX, 148], "head");
  const chin = shape([CX, chinPx], "head");
  return {
    lines,
    silhouette: [],
    sheets: hair.sheets,
    heart,
    headCenter: shape(HEAD_C, "head"),
    headRadius: ((chinPx - 148) / 2 / 400) * headScale,
    neckY: toFig([CX, neckBasePx])[1],
    chinY: chin[1] + 0 * crown[1],
  };
}
