import type { Appearance } from "../../../src/types";
import { sculptParams, silhouetteHalfWidth, surfaceZ } from "./sculpt";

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
}

export interface FigureGeometry {
  lines: Line[];
  silhouette: Vec2[];
  heart: Vec2;
  headCenter: Vec2;
  headRadius: number;
  neckY: number;
  chinY: number;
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
          const z = (p: Vec2) => (surfaceZ(p[0], p[1], sp) ?? 0) + 0.006;
          const line = run.slice();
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
  // face: crescents of light from the hairline over the cheekbones toward the chin
  hatch([[0.19, 0.66], [0.215, 0.55], [0.2, 0.42], [0.14, 0.3], [0.06, 0.19]], [[0.14, 0.64], [0.17, 0.55], [0.16, 0.45], [0.12, 0.37]], 2, { tint: Tint.Primary, width: 0.34, brightness: 0.85, head: true, accent: 0 });
  // the jawline, from under the ear to the chin: it keeps the face readable when the head turns
  flow([[0.205, 0.42], [0.18, 0.31], [0.14, 0.22], [0.085, 0.16], [0.02, 0.13]], { tint: Tint.Core, width: 0.36, brightness: 0.8, head: true });
  // neck: the long muscles from behind the ear converge into a V at the collarbone notch
  hatch([[0.14, 0.28], [0.11, 0.15], [0.07, 0.02], [0.03, -0.1], [0.005, -0.16]], W([[0.125, 0.3], [0.13, 0.16], [0.16, 0.04], [0.22, -0.04], [0.3, -0.08]]), 4, { tint: Tint.Primary, width: 0.4, brightness: 0.75 });
  // collarbones, running out and up, then over the top of the shoulder and down the arm
  flow(W([[0.02, -0.16], [0.15, -0.15], [0.3, -0.125], [0.45, -0.1], [0.58, -0.1], [0.67, -0.15], [0.72, -0.28], [0.745, -0.48]]), { tint: Tint.Accent, width: 0.4, brightness: 0.65, echo: 1 });
  // shoulders: concentric arcs wrapping the deltoid
  hatch(W([[0.42, -0.09], [0.56, -0.085], [0.66, -0.135], [0.72, -0.27], [0.74, -0.45], [0.745, -0.66]]), W([[0.5, -0.2], [0.56, -0.22], [0.6, -0.3], [0.62, -0.42], [0.625, -0.58]]), 4, { tint: Tint.Primary, width: 0.42, brightness: 0.8 });
  // arms: lines running down the length of the arm
  hatch(W([[0.745, -0.66], [0.77, -0.9], [0.8, -1.15]]), W([[0.57, -0.5], [0.59, -0.76], [0.63, -1.05]]), 3, { tint: Tint.Primary, width: 0.38, brightness: 0.62 });
  if (curvy) {
    // chest: nested chevrons, each sweeping from the collarbone down to a point on the sternum
    hatch([[0.5, -0.13], [0.43, -0.25], [0.32, -0.36], [0.18, -0.44], [0.06, -0.51], [0.004, -0.57]], [[0.08, -0.18], [0.07, -0.24], [0.05, -0.31], [0.025, -0.38], [0.004, -0.45]], 6, { tint: Tint.Primary, width: 0.5, brightness: 1.0, accent: 0.2 });
    // the bust: contour arcs that wrap each breast over the top, round the outside and underneath
    for (const [rad, br] of [[0.19, 1.0], [0.15, 0.8], [0.11, 0.65]] as const) {
      const pts: Vec2[] = [];
      for (let d = 125; d >= -140; d -= 16) {
        const t = (d * Math.PI) / 180;
        pts.push([0.37 + Math.cos(t) * rad, -0.655 + Math.sin(t) * rad * 0.9]);
      }
      flow(pts, { tint: rad > 0.18 ? Tint.Core : Tint.Primary, width: rad > 0.18 ? 0.62 : 0.4, brightness: br });
    }
    // below: lines converge down the torso towards the waist
    hatch([[0.5, -0.55], [0.48, -0.78], [0.43, -0.98], [0.42, -1.2]], [[0.06, -0.85], [0.1, -0.96], [0.13, -1.08], [0.15, -1.25]], 4, { tint: Tint.Primary, width: 0.42, brightness: 0.7 });
  } else {
    // pectorals: nested curves under each pec, and the chest above them
    hatch(W([[0.015, -0.24], [0.07, -0.5], [0.2, -0.6], [0.34, -0.58], [0.46, -0.48], [0.52, -0.36]]), W([[0.04, -0.26], [0.09, -0.42], [0.2, -0.5], [0.32, -0.48], [0.42, -0.4], [0.46, -0.32]]), 5, { tint: Tint.Primary, width: 0.5, brightness: 0.95 });
    hatch(W([[0.015, -0.2], [0.15, -0.21], [0.3, -0.22], [0.45, -0.25]]), W([[0.03, -0.18], [0.15, -0.17], [0.28, -0.16], [0.4, -0.17]]), 2, { tint: Tint.Primary, width: 0.4, brightness: 0.65 });
    hatch(W([[0.5, -0.55], [0.47, -0.78], [0.43, -1.0], [0.42, -1.2]]), W([[0.06, -0.66], [0.1, -0.82], [0.12, -1.0], [0.13, -1.2]]), 6, { tint: Tint.Primary, width: 0.42, brightness: 0.7 });
  }
  // the sternum seam
  flow([[0.0, -0.17], [0.003, -0.35], [0.004, -0.58]], { tint: Tint.Core, width: 0.55, brightness: 1.1 });

  // the genome also draws the hair and halo.

  /* ---- hair: hundreds of fine strands that catch the wind ---- */
  const vol = a.hairVolume;
  const len = a.hairLength;
  // hair lies on a shell just outside the skull, and in front of the shoulders below it
  const hs = headScale;
  // hair lies just over the skin where it crosses the head or shoulders, else level with the skull
  const hairDepth = ([x, y]: Vec2) => {
    const z = surfaceZ(x, y, sp);
    if (z !== null) return z + 0.025;
    return y > 0.12 ? 0.12 * hs : 0.1;
  };
  // hair behind the body only shows where it clears the silhouette (above the shoulders, beside the arms)
  const behindBody = (p: Vec2) => (p[1] < 0.12 && surfaceZ(p[0], p[1], sp) !== null ? 0 : 1);
  const hairStrand = (pts: Vec2[], o: { tint: Tint; width: number; brightness: number; root?: number; behind?: boolean; zk?: number; z?: number }) => {
    const curve = spline(pts, 10);
    const fig = curve.map((p) => shape(p, p[1] < 470 ? "head" : "body"));
    // the root follows the head fully; the further down the strand, the more it hangs free
    const hw = curve.map((p, i) => Math.max(headW(p[1]), 0.85 * (1 - i / curve.length) + 0.15));
    const { behind, zk, z: fixedZ, ...rest } = o;
    // outer locks wrap the side of the skull, so they sit deeper than the face: this keeps the
    // hair on the head (not plastered on the face) when the head turns
    const skullZ = 0.12 * hs;
    const depth = (p: Vec2) => {
      if (fixedZ !== undefined) return fixedZ;
      const front = hairDepth(p);
      const z = p[1] > 0.12 ? lerp(front, Math.min(front, skullZ), Math.min(1, (zk ?? 0) * 1.3)) : front;
      return behind && p[1] < 0.2 ? Math.min(z, -0.12) : z;
    };
    push(fig, hw, { group: "hair", sway: 1, ...rest }, depth, behind ? behindBody : undefined);
  };

  const strands = Math.round(110 + vol * 110);
  // half-width of the real head at a canvas height (unscaled; shape() applies the head size),
  // measured from the mesh silhouette so the hair hugs it
  const sp1 = sculptParams({ ...a, headSize: 0 });
  const headHalf = (y: number) => silhouetteHalfWidth((500 - y) / 400, sp1) * 400 + 3;
  /**
   * Hair is drawn in locks, not single strands: each lock is a shared path that a
   * handful of strands follow with small, growing offsets. One strand in every lock
   * catches the light. That clumping is what makes it read as hair rather than rain.
   */
  const lock = (base: Vec2[], s: number, o: { k: number; n: number; spread: number; bright: number; accent?: boolean; tipJitter?: number; behind?: boolean }) => {
    const ph = r() * Math.PI * 2;
    const amp = 5 + r() * 9;
    const waved = base.map((p, i) => {
      const t = smooth(300, 640, p[1]);
      return [p[0] + s * Math.sin(ph + p[1] * 0.011) * amp * t, p[1]] as Vec2;
    });
    for (let m = 0; m < o.n; m++) {
      const o0 = (r() - 0.5) * 3,
        o1 = (r() - 0.5) * o.spread;
      const pts = waved.map((p, i) => [p[0] + s * (o0 + (o1 * i) / waved.length), p[1]] as Vec2);
      // tips end at slightly different lengths
      const lastI = pts.length - 1;
      pts[lastI] = [pts[lastI][0], pts[lastI][1] + (r() - 0.5) * (o.tipJitter ?? 60)];
      const hi = m === 0 && r() < 0.6;
      const tint = hi ? Tint.Core : o.accent && m === 1 ? Tint.Accent : Tint.Primary;
      hairStrand(pts, {
        tint,
        width: hi ? 0.28 + r() * 0.1 : 0.12 + r() * 0.1,
        brightness: o.bright * (hi ? 2.2 : 0.7 + r() * 0.5),
        behind: o.behind,
        zk: o.k,
      });
    }
  };

  if (a.hair === "long" || a.hair === "flow" || a.hair === "bob") {
    const bob = a.hair === "bob";
    const endY = bob ? 455 + len * 70 : 470 + len * 560;
    const partX = a.hair === "flow" ? CX - 26 : CX;
    const locksPerSide = Math.round(16 + vol * 16);
    const strandsPerLock = Math.max(6, Math.round((strands * 2.2) / (locksPerSide * 2 + 8)));
    // the main mass: from the parting over the skull, past the temples, over the shoulders
    for (let side = 0; side < 2; side++) {
      const s = side ? 1 : -1;
      const sideSweep = a.hair === "flow" ? (s > 0 ? 18 : -6) : 0;
      for (let l = 0; l < locksPerSide; l++) {
        const k = l / Math.max(1, locksPerSide - 1); // 0 = front layer by the face, 1 = outer layer
        const u = r();
        const gap = 3 + 20 * k + vol * 10;
        const yT = 205 + 40 * u;
        const xT = headHalf(yT) + gap;
        const rootX = partX + s * (1 + r() * 6) - CX;
        // front locks trace the hairline (a soft widow's peak, the forehead corners covered);
        // outer locks run over the curve of the skull
        const f = Math.pow(k, 0.6);
        const skull = (deg: number): Vec2 => {
          const t = (deg * Math.PI) / 180;
          return [CX + s * Math.sin(t) * (97 + gap), 245 - Math.cos(t) * (113 + gap)];
        };
        const s1 = skull(22),
          s2 = skull(50);
        const pts: Vec2[] = [
          [CX + rootX, 133 + r() * 5],
          [lerp(CX + s * (7 + u * 6), s1[0], f) + rootX * 0.3, lerp(184 + u * 6, s1[1], f)],
          [lerp(CX + s * (46 + u * 10), s2[0], f), lerp(214 + u * 10, s2[1], f)],
          [CX + s * xT, Math.max(yT, lerp(250, yT, f))],
        ];
        const fallTo = (y: number, extra: number) => {
          if (y < endY) pts.push([CX + s * extra, y]);
        };
        const drop = (y: number) => xT + ((y - yT) / (420 - yT)) * (5 + k * 12);
        fallTo(300, drop(300));
        fallTo(370, drop(370));
        fallTo(430, drop(430) + 4);
        const back = k > 0.28 && !bob;
        if (back) {
          // behind the body: the hair spreads over the back and shows beside the arms
          fallTo(500, xT + 26 + 60 * k + vol * 10 + sideSweep * 0.3);
          fallTo(580, 150 + 110 * k + vol * 14 + sideSweep * 0.6);
          fallTo(680, 170 + 128 * k + vol * 16 + sideSweep);
          fallTo(790, 178 + 134 * k + vol * 16 + sideSweep * 1.2);
        } else {
          // the front layer drapes over the shoulders
          fallTo(500, xT + 16 + 28 * k + vol * 10 + sideSweep * 0.3);
          fallTo(580, xT + 30 + 42 * k + vol * 14 + sideSweep * 0.6);
          fallTo(680, xT + 38 + 52 * k + vol * 16 + sideSweep);
          fallTo(790, xT + 40 + 58 * k + vol * 16 + sideSweep * 1.2);
        }
        const last = pts[pts.length - 1];
        const tipY = endY - k * 30;
        if (bob) {
          // a bob turns under at the ends
          pts.push([last[0] + s * 4, tipY], [last[0] - s * (10 + 8 * k), tipY + 10]);
        } else if (tipY > last[1] + 15) {
          pts.push([last[0] + s * (6 + r() * 10), tipY]);
        }
        lock(pts, s, { k, n: strandsPerLock, spread: 14 + 22 * k, bright: 0.27 + (1 - k) * 0.1, accent: r() < 0.5, behind: back });
      }
      // face-framing locks: from the parting, across the forehead and down over the cheek
      const framing = Math.round(3 + vol * 3);
      for (let l = 0; l < framing; l++) {
        const t = l / Math.max(1, framing - 1);
        const inset = 7 - t * 6; // how far onto the face the lock lies: just over its edge
        const pts: Vec2[] = [
          [partX + s * (2 + r() * 4), 135 + r() * 4],
          [CX + s * (26 + t * 12) + (partX - CX) * 0.4, 163 + t * 8],
          [CX + s * (56 + t * 14), 204 + t * 12],
          [CX + s * (headHalf(272) - inset), 272],
          [CX + s * (headHalf(320) - inset * 0.6 + 2), 320],
          // below the cheekbones the hair falls straight, leaving the jaw and neck clear
          [CX + s * (headHalf(320) + 4 + t * 6), 380],
        ];
        if (!bob || endY > 445) pts.push([CX + s * (headHalf(320) + 10 + t * 10), 445]);
        if (!bob) {
          if (endY > 520) pts.push([CX + s * (104 + t * 12 + sideSweep * 0.3), 520]);
          if (endY > 610) pts.push([CX + s * (110 + t * 12 + sideSweep * 0.6), 610]);
          if (endY > 720) pts.push([CX + s * (118 + t * 12 + sideSweep), Math.min(endY - 20, 740)]);
        } else pts.push([CX + s * (70 + t * 6), endY - 6]);
        lock(pts, s, { k: 0, n: strandsPerLock, spread: 9, bright: 0.34, accent: true, tipJitter: 40 });
      }
      // a couple of loose wisps that drift across the face itself
      for (let l = 0; l < (a.hair === "flow" ? 0 : 1); l++) {
        const d = 26;
        hairStrand(
          [
            [partX + s * (2 + l * 3), 137],
            [CX + s * (20 + d), 176],
            [CX + s * (38 + d), 232],
            [CX + s * (48 + d * 0.8), 292],
            [CX + s * (46 + d * 0.6), 340 + r() * 30],
          ],
          { tint: Tint.Accent, width: 0.1, brightness: 0.32 },
        );
      }
    }
    // the parting catches the most light
    hairStrand([[partX, 132], [partX - 1, 150], [partX - 2, 168]], { tint: Tint.Core, width: 0.4, brightness: 0.65 });
  } else if (a.hair === "short" || a.hair === "bun") {
    // close-cropped (or pulled back into a bun): locks from the parting follow the skull
    const bun = a.hair === "bun";
    const perSide = Math.round(14 + vol * 8);
    for (const s of [-1, 1]) {
      for (let l = 0; l < perSide; l++) {
        const k = l / (perSide - 1);
        const gap = (bun ? 2 : 4) + (bun ? 4 : 10) * k + vol * (bun ? 3 : 8);
        const sk = (deg: number): Vec2 => {
          const t = (deg * Math.PI) / 180;
          return [CX + s * Math.sin(t) * (97 + gap), 245 - Math.cos(t) * (113 + gap)];
        };
        const tipY = bun ? 236 + 20 * k : 250 + len * 90 + (r() - 0.5) * 16;
        // front locks run down over the scalp to a clean hairline across the forehead and
        // temples; the outer locks follow the curve of the skull
        const f = Math.pow(k, 0.7);
        const h1: Vec2 = [CX + s * (14 + 10 * (l % 3)), 168 + 6 * (l % 2)];
        const h2: Vec2 = [CX + s * (58 + 6 * (l % 3)), 188];
        const mix2 = (p: Vec2, q: Vec2): Vec2 => [lerp(p[0], q[0], f), lerp(p[1], q[1], f)];
        const pts: Vec2[] = [[CX + s * (1 + r() * 5), 129 - vol * 4], mix2(h1, sk(24 + 10 * k)), mix2(h2, sk(52 + 8 * k)), sk(78)];
        if (tipY > 255) pts.push([CX + s * (headHalf(Math.min(tipY, 300)) + gap * 0.6), tipY]);
        lock(pts, s, { k, n: bun ? 4 : 5, spread: 5 + 6 * k, bright: 0.24 + (1 - k) * 0.08, accent: r() < 0.3, tipJitter: 12 });
      }
    }
    // a crisp hairline frames the face, temple to temple, with the sideburns running to the ears
    for (const s of [-1, 1]) {
      const line: Vec2[] = [[CX + s * 2, 171], [CX + s * 24, 173], [CX + s * 50, 182], [CX + s * 72, 200], [CX + s * 86, 228], [CX + s * 90, 262], [CX + s * 92, 292]];
      hairStrand(line, { tint: Tint.Core, width: 0.42, brightness: 0.85 });
      hairStrand(line.map(([x, y]) => [x + s * 3, y - 3] as Vec2), { tint: Tint.Primary, width: 0.22, brightness: 0.5 });
    }
    if (a.hair === "short") {
      // a light fringe swept to one side across the forehead
      for (let l = 0; l < 4; l++) {
        const t = l / 3;
        lock(
          [[CX - 10 + l * 6, 132], [CX + 8 + t * 18, 154], [CX + 34 + t * 24, 180 + t * 6], [CX + 58 + t * 26, 200 + t * 10]],
          1,
          { k: 0, n: 3, spread: 6, bright: 0.26, tipJitter: 10 },
        );
      }
    }
    if (a.hair === "bun") {
      // loose tendrils escape the bun and fall past the cheeks
      for (const s of [-1, 1]) {
        for (let l = 0; l < 2; l++) {
          const inset = 12 - l * 8;
          lock(
            [
              [CX + s * (40 + l * 14), 160],
              [CX + s * (headHalf(220) - inset - 4), 220],
              [CX + s * (headHalf(285) - inset), 285],
              [CX + s * (headHalf(345) - inset * 0.6), 345],
              [CX + s * (headHalf(395) + 4), 400 + l * 20],
            ],
            s,
            { k: 0, n: 3, spread: 5, bright: 0.3, accent: true, tipJitter: 20 },
          );
        }
      }
      const c: Vec2 = [CX, 116 - vol * 8]; // high on the back of the head
      const R = 26 + vol * 18;
      for (let j = 0; j < 4; j++) {
        const loop: Vec2[] = [];
        for (let i = 0; i <= 28; i++) {
          const t = i / 28;
          const ang = t * Math.PI * 2 + j * 0.8;
          const rr = R * (0.55 + 0.45 * t) * (0.85 + j * 0.05);
          loop.push([c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr * 0.8]);
        }
        hairStrand(loop, { tint: j % 2 ? Tint.Accent : Tint.Core, width: 0.35, brightness: 0.6, z: -0.05 * hs });
      }
    }
  }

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
    heart,
    headCenter: shape(HEAD_C, "head"),
    headRadius: ((chinPx - 148) / 2 / 400) * headScale,
    neckY: toFig([CX, neckBasePx])[1],
    chinY: chin[1] + 0 * crown[1],
  };
}
