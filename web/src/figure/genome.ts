import type { Appearance } from "../../../src/types";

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

  const headScale = 0.9 + a.headSize * 0.2;
  const shoulderScale = 0.88 + a.shoulderWidth * 0.26 + (masc ? 0.08 : 0);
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
  const heart = toFig([CX, 690]);
  const dist = (p: Vec2) => Math.hypot(p[0] - heart[0], (p[1] - heart[1]) * 0.9);

  type Opts = Partial<Line> & { group: Group; tint: Tint; width: number };
  const push = (figPts: Vec2[], headWeights: number[], o: Opts) => {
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
    lines.push({ pts: rs, sway: 0, brightness: 1, delay: 0.45 + d0 * 1.5 + r() * 0.2, head: hw, ...o });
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

  /* ---- head: a smooth faceless mannequin head ---- */
  const headLeft: Vec2[] = [
    [CX, 148], [693, 151], [664, 162], [638, 184], [620, 215], [612, 252], [614, 292], [622, 330], [636, 365], [655, 395], [679, 420], [703, 434], [CX, 438],
  ];
  both(headLeft.slice(0, 5), "head", { group: "outline", tint: Tint.Primary, width: 0.5, brightness: 0.35 });
  both(headLeft.slice(3), "head", { group: "outline", tint: Tint.Core, width: 0.8 }, 2);
  family(headLeft.slice(6), "head", [12], { group: "face", tint: Tint.Primary, width: 0.4, brightness: 0.45 }, [0.1, 0.95]);
  // ears tucked behind the hair
  both([[613, 248], [602, 256], [597, 274], [599, 296], [607, 316], [617, 326]], "head", { group: "face", tint: Tint.Primary, width: 0.45, brightness: 0.55 });
  // face planes: brow to cheek to jaw, the light catching a smooth face (no features)
  both([[700, 182], [676, 204], [660, 240], [654, 282], [660, 326]], "head", { group: "face", tint: Tint.Primary, width: 0.35, brightness: 0.3 });

  /* ---- neck ---- */
  both([[676, 414], [675, 452], [673, 486], [668, 510], [656, 528], [640, 538]], "neck", { group: "outline", tint: Tint.Core, width: 0.85 }, 1);
  // the long neck muscles that meet in a V at the collarbone notch
  both([[664, 402], [672, 440], [684, 486], [698, 530], [710, 568], [CX - 2, 592]], "neck", { group: "inner", tint: Tint.Primary, width: 0.5, brightness: 0.8 }, 1);
  family([[676, 414], [675, 452], [673, 486], [668, 510], [656, 528], [640, 538]], "neck", [9, 18], { group: "inner", tint: Tint.Primary, width: 0.4, brightness: 0.55 });

  /* ---- shoulders and arms ---- */
  const shoulder: Vec2[] = [
    [640, 538], [612, 548], [586, 556], [545, 566], [508, 584], [478, 610], [457, 642], [444, 680], [437, 724], [432, 780], [425, 850], [414, 930], [402, 1020], [392, 1090],
  ];
  both(shoulder, "body", { group: "outline", tint: Tint.Core, width: 1.05 }, 2);
  family(shoulder.slice(2), "body", [13, 28, 46, 68], { group: "inner", tint: Tint.Primary, width: 0.5, brightness: 0.75 }, [0.04, 0.8]);
  // front of the shoulder (deltoid) curling into the arm
  both([[566, 574], [530, 596], [503, 628], [490, 670], [488, 716], [494, 760]], "body", { group: "inner", tint: Tint.Accent, width: 0.5, brightness: 0.75 }, 1);
  // inner arm, from the armpit down
  both([[512, 660], [518, 720], [522, 790], [523, 870], [521, 960], [516, 1060]], "body", { group: "inner", tint: Tint.Primary, width: 0.6, brightness: 0.8 }, 1);
  // arm muscle flow
  both([[466, 700], [462, 770], [464, 850], [466, 940]], "body", { group: "inner", tint: Tint.Accent, width: 0.38, brightness: 0.55 });
  // side of the torso
  const side: Vec2[] = [[540, 690], [546, 760], [552, 840], [560, 930], [574, 1020], [590, 1100]];
  both(side, "body", { group: "outline", tint: Tint.Core, width: 0.6, brightness: 0.8 }, 1);
  family(side, "body", [14, 32], { group: "inner", tint: Tint.Primary, width: 0.4, brightness: 0.5 });

  /* ---- collarbones and chest ---- */
  const collar: Vec2[] = [[CX - 4, 596], [694, 585], [656, 574], [612, 568], [574, 570], [544, 580]];
  both(collar, "body", { group: "inner", tint: Tint.Core, width: 0.55, brightness: 0.85 }, 1);
  family(collar.map(([x, y]) => [x, y + 2] as Vec2), "body", [12, 26], { group: "inner", tint: Tint.Primary, width: 0.4, brightness: 0.5 }, [0.1, 0.95]);
  // the heart lines: from the collarbones down to a point at the sternum
  both([[612, 600], [646, 620], [680, 648], [705, 676], [CX - 1, 704]], "body", { group: "inner", tint: Tint.Primary, width: 0.55, brightness: 0.85 });
  both([[574, 628], [618, 648], [662, 680], [696, 716], [CX - 2, 746]], "body", { group: "inner", tint: Tint.Accent, width: 0.45, brightness: 0.7 });
  if (fem || !masc) {
    const k = fem ? 1 : 0.55; // neutral builds get a softer chest
    const lift = (1 - k) * 24;
    const bust: Vec2[] = [[566, 676], [556, 718 - lift * 0.3], [566, 758 - lift * 0.6], [592, 788 - lift], [628, 801 - lift], [668, 795 - lift], [700, 772 - lift * 0.8], [CX - 6, 744 - lift * 0.5]];
    both(bust, "body", { group: "inner", tint: Tint.Core, width: 0.5, brightness: 0.75 }, 1);
    family(bust, "body", [12, 26], { group: "inner", tint: Tint.Primary, width: 0.4, brightness: 0.5 }, [0.18, 0.78]);
  } else {
    both([[CX - 4, 650], [690, 682], [646, 700], [600, 694], [566, 670]], "body", { group: "inner", tint: Tint.Core, width: 0.6, brightness: 0.8 }, 1);
    both([[CX - 6, 700], [690, 728], [650, 740]], "body", { group: "inner", tint: Tint.Primary, width: 0.4, brightness: 0.5 });
  }
  // ribs and waist flowing down
  both([[600, 840], [632, 872], [664, 910], [690, 960], [704, 1040]], "body", { group: "inner", tint: Tint.Primary, width: 0.45, brightness: 0.6 });
  both([[572, 880], [596, 940], [618, 1010], [636, 1090]], "body", { group: "inner", tint: Tint.Accent, width: 0.35, brightness: 0.45 });
  both([[CX, 600], [CX, 650], [CX, 704]], "body", { group: "inner", tint: Tint.Primary, width: 0.45, brightness: 0.6 }, 0, [-1]);
  both([[CX, 760], [CX, 860], [CX, 960], [CX, 1060]], "body", { group: "inner", tint: Tint.Primary, width: 0.35, brightness: 0.4 }, 0, [-1]);

  /* ---- hair: hundreds of fine strands that catch the wind ---- */
  const vol = a.hairVolume;
  const len = a.hairLength;
  const hairStrand = (pts: Vec2[], o: { tint: Tint; width: number; brightness: number; root?: number }) => {
    const curve = spline(pts, 10);
    const fig = curve.map((p) => shape(p, p[1] < 470 ? "head" : "body"));
    // the root follows the head fully; the further down the strand, the more it hangs free
    const hw = curve.map((p, i) => Math.max(headW(p[1]), 0.85 * (1 - i / curve.length) + 0.15));
    push(fig, hw, { group: "hair", sway: 1, ...o });
  };

  const strands = Math.round(50 + vol * 70);
  if (a.hair === "long" || a.hair === "flow" || a.hair === "bob") {
    const endY = a.hair === "bob" ? 455 + len * 70 : 470 + len * 560;
    for (let i = 0; i < strands; i++) {
      const s = i % 2 ? 1 : -1;
      const k = Math.pow(r(), 0.8); // 0 = close to the face, 1 = outer layer
      const u = r(); // how far round the crown this strand starts
      const sweep = a.hair === "flow" ? (s > 0 ? 26 : -10) : 0;
      const w = (v: number) => CX + s * v;
      const jitter = () => (r() - 0.5) * 10;
      const pts: Vec2[] = [
        [w(2 + r() * 8), 108 + r() * 10],
        [w(26 + 46 * u), 112 + 22 * u * u + jitter() * 0.4],
        [w(78 + 26 * u + 10 * k + vol * 10), 140 + 34 * u],
        [w(106 + 34 * k + vol * 16 + jitter()), 210 + 20 * u],
        [w(116 + 44 * k + vol * 22 + jitter()), 300],
        [w(122 + 54 * k + vol * 26 + sweep * 0.4), 395 + jitter()],
      ];
      if (endY > 470) pts.push([w(128 + 66 * k + vol * 30 + sweep * 0.7 + jitter()), 500]);
      if (endY > 580) pts.push([w(138 + 76 * k + vol * 32 + sweep + jitter()), 600]);
      if (endY > 700) pts.push([w(140 + 82 * k + vol * 30 + sweep * 1.2 + jitter()), 720]);
      if (endY > 820) pts.push([w(136 + 86 * k + vol * 28 + sweep * 1.3 + jitter()), 840]);
      const tipY = endY - k * 40 + (r() - 0.5) * 110;
      const last = pts[pts.length - 1];
      if (a.hair === "bob") pts.push([w(112 + 20 * k), tipY], [w(96 + 14 * k), tipY - 14]);
      else if (tipY > last[1] + 20) pts.push([w(144 + 66 * k + vol * 26 + sweep * 1.3 + (r() - 0.5) * 34), tipY]);
      const tint = r() < 0.16 ? Tint.Accent : k < 0.3 ? Tint.Core : Tint.Primary;
      hairStrand(pts, { tint, width: 0.12 + r() * 0.2, brightness: 0.16 + (1 - k) * 0.26 + r() * 0.12 });
    }
    // the parting and the hairline catch the most light
    hairStrand([[CX, 108], [CX - 2, 124], [CX - 4, 146]], { tint: Tint.Core, width: 0.5, brightness: 0.9 });
    // a few loose strands fall in front of the shoulders
    if (a.hair !== "bob")
      for (let i = 0; i < 6; i++) {
        const s = i % 2 ? 1 : -1;
        const w = (v: number) => CX + s * v;
        hairStrand(
          [[w(110 + r() * 10), 240], [w(124 + r() * 10), 360], [w(146 + r() * 14), 470], [w(168 + r() * 16), 560], [w(182 + r() * 18), 620 + r() * 60]],
          { tint: r() < 0.5 ? Tint.Accent : Tint.Core, width: 0.25, brightness: 0.55 },
        );
      }
  } else if (a.hair === "short" || a.hair === "bun") {
    for (let i = 0; i < strands; i++) {
      const s = i % 2 ? 1 : -1;
      const k = r();
      const w = (v: number) => CX + s * v;
      const tip = 250 + len * 120 + (r() - 0.5) * 30;
      hairStrand(
        [[w(2 + r() * 8), 116 + r() * 6], [w(50 + 14 * k), 118 + 4 * k], [w(94 + 12 * k + vol * 8), 150], [w(112 + 12 * k + vol * 12), 205], [w(110 + 8 * k + vol * 10), tip]],
        { tint: r() < 0.2 ? Tint.Accent : k < 0.5 ? Tint.Core : Tint.Primary, width: 0.16 + r() * 0.2, brightness: 0.2 + r() * 0.25 },
      );
    }
    if (a.hair === "bun") {
      const c: Vec2 = [CX, 98 - vol * 10];
      const R = 26 + vol * 18;
      for (let j = 0; j < 4; j++) {
        const loop: Vec2[] = [];
        for (let i = 0; i <= 28; i++) {
          const t = i / 28;
          const ang = t * Math.PI * 2 + j * 0.8;
          const rr = R * (0.55 + 0.45 * t) * (0.85 + j * 0.05);
          loop.push([c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr * 0.8]);
        }
        hairStrand(loop, { tint: j % 2 ? Tint.Accent : Tint.Core, width: 0.35, brightness: 0.6 });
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
    push(fig, fig.map(() => 0.85), { group: "halo", tint: Tint.Accent, width: 0.45, brightness: 0.6, delay: 3.2 });
  }

  /* ---- silhouette for the dark fill ---- */
  const headCurve = spline(headLeft).map((p) => shape(p, "head"));
  const headRight = spline(mirror(headLeft, -1)).map((p) => shape(p, "head"));
  const jawCut = shape([676, 414], "head")[1];
  const neckL = spline([[676, 414], [675, 452], [673, 486], [668, 510], [656, 528], [640, 538]]).map((p) => shape(p, "neck"));
  const neckR = spline(mirror([[676, 414], [675, 452], [673, 486], [668, 510], [656, 528], [640, 538]], -1)).map((p) => shape(p, "neck"));
  const shL = spline(shoulder).map((p) => shape(p, "body"));
  const shR = spline(mirror(shoulder, -1)).map((p) => shape(p, "body"));
  const silhouette: Vec2[] = [
    ...shL.slice().reverse(),
    ...neckL.slice().reverse(),
    ...headCurve.filter((p) => p[1] >= jawCut).reverse(),
    ...headRight.filter((p) => p[1] >= jawCut),
    ...neckR,
    ...shR,
    [shR[shR.length - 1][0], -1.6],
    [shL[shL.length - 1][0], -1.6],
  ];

  const crown = shape([CX, 148], "head");
  const chin = shape([CX, chinPx], "head");
  return {
    lines,
    silhouette,
    heart,
    headCenter: shape(HEAD_C, "head"),
    headRadius: ((chinPx - 148) / 2 / 400) * headScale,
    neckY: toFig([CX, neckBasePx])[1],
    chinY: chin[1] + 0 * crown[1],
  };
}
