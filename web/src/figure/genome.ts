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
  /** Face features animate: 1 = eye (blinks), 2 = upper lip, 3 = lower lip (opens when talking). */
  feature?: number;
  /** Pivot for the feature: an eye's centre line or the mouth's centre. */
  anchor?: Vec2;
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

export function generateFigure(a: Appearance, seed: string): FigureGeometry {
  const r = rng(seed + JSON.stringify([a.build, a.hair, a.innerLines]));
  const lines: Line[] = [];
  const fem = a.build === "feminine",
    masc = a.build === "masculine";

  // Proportions
  const rw = 0.165 + a.headSize * 0.06; // head half-width
  const rh = rw * (fem ? 1.36 : masc ? 1.3 : 1.33); // head half-height
  const hc: Vec2 = [0, 0.6];
  const crown = hc[1] + rh;
  const chinY = hc[1] - rh;
  const jawTaper = fem ? 0.42 : masc ? 0.2 : 0.32;
  const nw = rw * (fem ? 0.4 : masc ? 0.56 : 0.47); // neck half-width
  const neckBase = 0.2;
  const sw = 0.38 + a.shoulderWidth * 0.26; // shoulder half-width
  const shoulderY = masc ? 0.1 : 0.06;
  const armX = sw + (masc ? 0.04 : 0.015);
  const bottom = -1.35;
  const heart: Vec2 = [0, -0.16];

  const headWeight = (y: number) => smooth(neckBase + 0.02, chinY + 0.02, y);
  const dist = (p: Vec2) => Math.hypot(p[0] - heart[0], (p[1] - heart[1]) * 0.9);

  const add = (pts: Vec2[], o: Partial<Line> & { group: Group; tint: Tint; width: number }) => {
    const rs = resample(pts);
    if (rs.length < 2) return;
    const d0 = Math.min(...rs.map(dist));
    lines.push({
      pts: rs,
      sway: 0,
      brightness: 1,
      delay: 0.5 + d0 * 1.6 + r() * 0.25,
      head: rs.map((p) => headWeight(p[1])),
      ...o,
    });
  };

  // Face outline: an egg with a tapering jaw, drawn as two halves from chin to crown.
  const facePoint = (ang: number): Vec2 => {
    // ang 0 = chin, PI = crown
    const y = hc[1] - Math.cos(ang) * rh;
    const below = Math.max(0, (hc[1] - y) / rh); // 0 at centre, 1 at chin
    const w = rw * Math.sin(ang) * (1 - jawTaper * Math.pow(below, 1.6)) * (masc && below > 0.4 ? 1.06 : 1);
    return [w, y];
  };
  const halfFace = (side: number) => {
    const pts: Vec2[] = [];
    for (let i = 0; i <= 48; i++) {
      const p = facePoint((i / 48) * Math.PI);
      pts.push([p[0] * side, p[1]]);
    }
    return pts;
  };
  for (const s of [-1, 1]) add(halfFace(s), { group: "outline", tint: Tint.Core, width: 1.1 });

  // Face: eyes that blink, brows, a nose and lips that move with the voice.
  const eyeY = hc[1] - rh * 0.02;
  const eyeIn = rw * 0.17,
    eyeOut = rw * (fem ? 0.6 : 0.56);
  const lid = rh * (fem ? 0.085 : 0.065);
  for (const s of [-1, 1]) {
    const ec: Vec2 = [s * (eyeIn + eyeOut) / 2, eyeY];
    const inner: Vec2 = [s * eyeIn, eyeY - rh * 0.005];
    const outer: Vec2 = [s * eyeOut, eyeY + rh * (fem ? 0.02 : 0.01)];
    // upper and lower lids
    add(cubic(inner, [s * lerp(eyeIn, eyeOut, 0.25), eyeY + lid], [s * lerp(eyeIn, eyeOut, 0.75), eyeY + lid * 0.95], outer, 16), {
      group: "face", tint: Tint.Core, width: 0.55, brightness: 0.95, feature: 1, anchor: ec,
    });
    add(cubic(inner, [s * lerp(eyeIn, eyeOut, 0.3), eyeY - lid * 0.55], [s * lerp(eyeIn, eyeOut, 0.75), eyeY - lid * 0.5], outer, 14), {
      group: "face", tint: Tint.Primary, width: 0.35, brightness: 0.6, feature: 1, anchor: ec,
    });
    // iris: a small ring and a bright pupil
    const ir = rw * 0.075;
    const ring: Vec2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * Math.PI * 2;
      ring.push([ec[0] + Math.cos(t) * ir, ec[1] + rh * 0.012 + Math.sin(t) * ir]);
    }
    add(ring, { group: "face", tint: Tint.Accent, width: 0.4, brightness: 1.1, feature: 1, anchor: ec });
    add([[ec[0] - ir * 0.2, ec[1] + rh * 0.012], [ec[0] + ir * 0.2, ec[1] + rh * 0.012]], { group: "face", tint: Tint.Core, width: 1.3, brightness: 1.6, feature: 1, anchor: ec });
    // lashes flick at the outer corner
    if (fem) add(quad(outer, [s * (eyeOut + rw * 0.06), eyeY + lid * 0.9], [s * (eyeOut + rw * 0.1), eyeY + lid * 1.5], 6), { group: "face", tint: Tint.Core, width: 0.35, brightness: 0.7, feature: 1, anchor: ec });
    // brows
    const bY = eyeY + rh * (fem ? 0.17 : 0.15);
    add(cubic([s * rw * 0.14, bY - rh * 0.01], [s * rw * 0.3, bY + rh * 0.05], [s * rw * 0.52, bY + rh * 0.055], [s * rw * 0.7, bY + rh * 0.0], 14), {
      group: "face", tint: Tint.Core, width: masc ? 0.7 : 0.5, brightness: 0.8,
    });
  }
  // nose: a soft bridge and the base
  add(cubic([rw * 0.06, eyeY - rh * 0.02], [rw * 0.09, eyeY - rh * 0.18], [rw * 0.1, eyeY - rh * 0.3], [rw * 0.04, eyeY - rh * 0.37], 14), { group: "face", tint: Tint.Primary, width: 0.4, brightness: 0.6 });
  add(cubic([-rw * 0.12, eyeY - rh * 0.36], [-rw * 0.05, eyeY - rh * 0.42], [rw * 0.05, eyeY - rh * 0.42], [rw * 0.12, eyeY - rh * 0.36], 12), { group: "face", tint: Tint.Core, width: 0.45, brightness: 0.75 });
  // lips
  const my = hc[1] - rh * 0.6;
  const mw = rw * (fem ? 0.3 : 0.32);
  const mouth: Vec2 = [0, my];
  add(
    [
      ...cubic([-mw, my], [-mw * 0.6, my + rh * 0.03], [-mw * 0.3, my + rh * (fem ? 0.075 : 0.045)], [0, my + rh * 0.035], 12),
      ...cubic([0, my + rh * 0.035], [mw * 0.3, my + rh * (fem ? 0.075 : 0.045)], [mw * 0.6, my + rh * 0.03], [mw, my], 12).slice(1),
    ],
    { group: "face", tint: fem ? Tint.Accent : Tint.Primary, width: 0.5, brightness: 0.85, feature: 2, anchor: mouth },
  );
  add(cubic([-mw * 0.92, my - rh * 0.003], [-mw * 0.3, my - rh * 0.02], [mw * 0.3, my - rh * 0.02], [mw * 0.92, my - rh * 0.003], 16), { group: "face", tint: Tint.Core, width: 0.45, brightness: 0.9, feature: 2, anchor: mouth });
  add(cubic([-mw, my], [-mw * 0.55, my - rh * (fem ? 0.11 : 0.07)], [mw * 0.55, my - rh * (fem ? 0.11 : 0.07)], [mw, my], 18), {
    group: "face", tint: fem ? Tint.Accent : Tint.Primary, width: 0.5, brightness: 0.75, feature: 3, anchor: mouth,
  });
  if (a.visor) {
    add(quad([-rw * 0.95, eyeY + rh * 0.1], [0, eyeY + rh * 0.16], [rw * 0.95, eyeY + rh * 0.1], 24), { group: "face", tint: Tint.Primary, width: 0.8, brightness: 0.9 });
    add(quad([-rw * 0.95, eyeY - rh * 0.1], [0, eyeY - rh * 0.14], [rw * 0.95, eyeY - rh * 0.1], 24), { group: "face", tint: Tint.Primary, width: 0.5, brightness: 0.6 });
  }

  // Neck, shoulders and arms
  const jaw = (s: number): Vec2 => {
    const p = facePoint(0.42);
    return [p[0] * s, p[1]];
  };
  const neckTop = (s: number): Vec2 => [s * nw, jaw(s)[1] - 0.02];
  for (const s of [-1, 1]) {
    const nt = neckTop(s);
    const nb: Vec2 = [s * nw * 1.12, neckBase];
    add(cubic(nt, [s * nw * 0.9, lerp(nt[1], nb[1], 0.4)], [s * nw * 0.95, lerp(nt[1], nb[1], 0.75)], nb, 14), {
      group: "outline",
      tint: Tint.Core,
      width: 1,
    });
    // trapezius to shoulder, then down the arm
    const sh: Vec2 = [s * sw, shoulderY];
    const shoulder = cubic(nb, [s * (nw + 0.15), neckBase - 0.035], [s * (sw - 0.07), shoulderY + 0.055], sh, 22);
    const arm = cubic(sh, [s * (sw + 0.075), shoulderY - 0.1], [s * (armX + 0.035), -0.55], [s * (armX - 0.03), bottom], 30);
    add([...shoulder, ...arm.slice(1)], { group: "outline", tint: Tint.Core, width: 1.15 });
    // inner arm line (the edge of the torso against the arm)
    add(cubic([s * (sw - 0.07), shoulderY - 0.2], [s * (sw - 0.1), -0.45], [s * (sw - 0.13), -0.8], [s * (sw - 0.12), bottom], 24), {
      group: "inner",
      tint: Tint.Primary,
      width: 0.7,
      brightness: 0.8,
    });
    // collarbone
    add(cubic([s * nw * 0.7, neckBase - 0.05], [s * (nw + 0.08), neckBase - 0.1], [s * (sw * 0.6), shoulderY + 0.02], [s * sw * 0.86, shoulderY + 0.03], 16), {
      group: "inner",
      tint: Tint.Core,
      width: 0.6,
      brightness: 0.8,
    });
  }

  // Chest
  for (const s of [-1, 1]) {
    if (fem) {
      add(cubic([0, -0.06], [s * 0.04, -0.46], [s * 0.3, -0.52], [s * sw * 0.8, -0.22], 26), { group: "inner", tint: Tint.Primary, width: 0.7, brightness: 0.7 });
      add(cubic([s * 0.02, -0.2], [s * 0.12, -0.36], [s * 0.22, -0.4], [s * sw * 0.62, -0.32], 18), {
        group: "inner",
        tint: Tint.Accent,
        width: 0.55,
        brightness: 0.8,
      });
    } else if (masc) {
      add(cubic([0, 0.0], [s * 0.1, -0.24], [s * 0.3, -0.27], [s * sw * 0.86, -0.1], 24), { group: "inner", tint: Tint.Primary, width: 0.7, brightness: 0.75 });
    } else {
      add(cubic([0, -0.02], [s * 0.08, -0.32], [s * 0.28, -0.38], [s * sw * 0.82, -0.16], 24), { group: "inner", tint: Tint.Primary, width: 0.65, brightness: 0.65 });
    }
  }
  // The heart line: neckline V down to the heart, then the sternum.
  add(
    [
      [-nw * 0.9, neckBase - 0.06],
      [0, heart[1] + 0.12],
      [nw * 0.9, neckBase - 0.06],
    ],
    { group: "inner", tint: Tint.Primary, width: 0.7 },
  );
  add(
    [
      [0, heart[1] + 0.12],
      [0, -0.95],
    ],
    { group: "inner", tint: Tint.Primary, width: 0.6, brightness: 0.8 },
  );

  // Energy lines: veins that rise from the heart toward the collarbones and curl out along the ribs.
  const energyCount = Math.round(4 + a.innerLines * 16);
  for (let i = 0; i < energyCount; i++) {
    const s = i % 2 ? 1 : -1;
    const up = i % 3 !== 2;
    const start: Vec2 = [s * r() * 0.03, heart[1] + (r() - 0.3) * 0.06];
    let pts: Vec2[];
    if (up) {
      const ex = s * (0.08 + r() * (sw * 0.75));
      const ey = lerp(heart[1] + 0.1, shoulderY - 0.02, 0.35 + r() * 0.65);
      pts = cubic(start, [s * (0.02 + r() * 0.06), heart[1] + 0.12 + r() * 0.1], [ex - s * (0.05 + r() * 0.1), ey - 0.06], [ex, ey], 24);
    } else {
      const ex = s * (0.12 + r() * (sw * 0.55));
      const ey = heart[1] - 0.18 - r() * 0.32;
      pts = cubic(start, [s * (0.04 + r() * 0.05), heart[1] - 0.1], [ex * 0.7, ey + 0.12], [ex, ey + (r() - 0.5) * 0.05], 22);
    }
    add(pts, {
      group: "inner",
      tint: r() < 0.5 ? Tint.Accent : Tint.Primary,
      width: 0.3 + r() * 0.3,
      brightness: 0.45 + r() * 0.4,
    });
  }

  // Hair
  const strandCount = Math.round(8 + a.hairVolume * 14);
  const vol = 0.02 + a.hairVolume * 0.09;
  const crownPt = (t: number, lift = 0): Vec2 => {
    // t in [-1, 1] across the top of the head
    const ang = Math.PI - t * 1.35;
    const p = facePoint(ang);
    return [Math.sign(t || 1) * Math.abs(p[0]) * (1 + lift) + (t === 0 ? 0 : 0), p[1] + lift * 0.4 + 0.012];
  };
  const hairHead = (pts: Vec2[]) => pts.map((p) => Math.max(headWeight(p[1]), 0.55 * smooth(-0.6, chinY, p[1])));

  if (a.hair === "long" || a.hair === "flow" || a.hair === "bob") {
    const endY = a.hair === "bob" ? chinY - 0.02 - a.hairLength * 0.12 : chinY - 0.25 - a.hairLength * 1.05;
    for (let i = 0; i < strandCount; i++) {
      const s = i % 2 ? 1 : -1;
      const k = Math.floor(i / 2) / Math.max(1, strandCount / 2 - 1); // 0 = inner strands, 1 = outer
      const flowBias = a.hair === "flow" ? 0.1 * (s > 0 ? 1 : -0.35) : 0;
      const ey = a.hair === "bob" ? endY : endY - k * 0.12 * a.hairLength + (r() - 0.5) * 0.12;
      const p0: Vec2 = [s * (0.008 + k * 0.035), crown + 0.012 + vol * 0.25];
      const p1: Vec2 = [s * (rw * 0.98 + vol * 0.9 + k * 0.04), crown - 0.01];
      const p2: Vec2 = [s * (rw + 0.1 + vol * 0.7 + k * 0.1) + flowBias, Math.max(ey + 0.2, hc[1] - rh * 0.75)];
      const p3: Vec2 = a.hair === "bob" ? [s * (rw * 0.9 + k * 0.06), ey] : [s * (rw * 1.05 + 0.04 + k * (0.15 + vol * 0.9) + r() * 0.05) + flowBias * 1.5, ey];
      const phase = r() * Math.PI * 2;
      let pts = cubic(p0, p1, p2, p3, 48).map(([x, y], j, arr): Vec2 => {
        const t = j / (arr.length - 1);
        const wave = Math.sin(t * Math.PI * (2.2 + k) + phase) * 0.018 * smooth(0.3, 0.7, t) * (0.6 + a.hairVolume);
        return [x + s * wave, y];
      });
      if (a.hair === "bob") pts = [...pts, ...quad(p3, [s * (rw * 0.7), ey - 0.03], [s * rw * 0.55, ey + 0.02], 8).slice(1)];
      add(pts, {
        group: "hair",
        tint: k > 0.55 ? Tint.Primary : r() < 0.3 ? Tint.Accent : Tint.Core,
        width: 0.35 + (1 - k) * 0.35,
        sway: 0.3 + k * 0.7,
        brightness: 0.45 + (1 - k) * 0.35,
        head: hairHead(resample(pts)),
      });
    }
    // Outer contour: the silhouette of the hair, brighter than the strands.
    if (a.hair !== "bob")
      for (const s of [-1, 1]) {
        const ey = endY - 0.1 * a.hairLength;
        const pts = cubic([s * 0.02, crown + 0.03 + vol * 0.3], [s * (rw * 1.25 + vol), crown], [s * (rw + 0.2 + vol * 0.9), hc[1] - rh * 0.9], [s * (rw * 1.1 + 0.22 + vol * 0.8), ey], 50);
        add(pts, { group: "hair", tint: Tint.Core, width: 0.85, sway: 0.5, brightness: 0.9, head: hairHead(resample(pts)) });
      }
    // Strands framing the face
    for (const s of [-1, 1]) {
      const pts = cubic([s * rw * 0.25, crown - 0.02], [s * rw * 0.9, crown - 0.05], [s * rw * 1.02, hc[1] - rh * 0.2], [s * rw * 0.95, chinY - 0.02], 30);
      add(pts, { group: "hair", tint: Tint.Core, width: 0.75, sway: 0.25, head: hairHead(resample(pts)) });
    }
  } else if (a.hair === "short" || a.hair === "bun") {
    // A cap that hugs the skull, textured with short strokes.
    const capPts: Vec2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = -1 + (2 * i) / 40;
      capPts.push(crownPt(t * 0.78, vol * 0.5 + 0.02));
    }
    add(capPts, { group: "hair", tint: Tint.Core, width: 0.9, head: capPts.map(() => 1) });
    const n = Math.round(6 + a.hairVolume * 14);
    for (let i = 0; i < n; i++) {
      const t = -0.75 + (1.5 * i) / Math.max(1, n - 1);
      const base = crownPt(t, vol * 0.4);
      const tip = crownPt(t * 0.82 + (r() - 0.5) * 0.1, vol * 0.9 + 0.05 + a.hairLength * 0.08);
      add(quad(base, [lerp(base[0], tip[0], 0.5) + (r() - 0.5) * 0.04, lerp(base[1], tip[1], 0.5) + 0.02], tip, 8), {
        group: "hair",
        tint: r() < 0.5 ? Tint.Primary : Tint.Core,
        width: 0.45,
        sway: 0.08,
        brightness: 0.7,
        head: [1, 1],
      });
    }
    if (a.hair === "bun") {
      const c: Vec2 = [0, crown + 0.07 + vol * 0.4];
      const R = 0.07 + a.hairVolume * 0.05;
      const spiral: Vec2[] = [];
      for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        const ang = t * Math.PI * 4.2;
        const rr = R * (0.25 + 0.75 * t);
        spiral.push([c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr * 0.85]);
      }
      add(spiral, { group: "hair", tint: Tint.Accent, width: 0.6, head: spiral.map(() => 1), sway: 0.03 });
    }
  }

  // Halo
  if (a.halo) {
    const ring: Vec2[] = [];
    const R = rw * 1.9;
    for (let i = 0; i <= 90; i++) {
      const ang = (i / 90) * Math.PI * 2;
      ring.push([Math.cos(ang) * R, hc[1] + 0.06 + Math.sin(ang) * R]);
    }
    add(ring, { group: "halo", tint: Tint.Accent, width: 0.55, brightness: 0.7, head: ring.map(() => 0.85), delay: 3.2 });
  }

  // Silhouette polygon (filled dark so the figure occludes the nebula behind it).
  const silhouette: Vec2[] = [];
  const left: Vec2[] = [];
  const sh = (s: number) => [
    ...cubic([s * nw * 1.12, neckBase], [s * (nw + 0.15), neckBase - 0.035], [s * (sw - 0.07), shoulderY + 0.055], [s * sw, shoulderY], 14),
    ...cubic([s * sw, shoulderY], [s * (sw + 0.075), shoulderY - 0.1], [s * (armX + 0.035), -0.55], [s * (armX - 0.03), bottom], 14).slice(1),
  ];
  left.push(...sh(-1).reverse());
  left.push([-nw, jaw(-1)[1] - 0.02]);
  const face = halfFace(-1).filter((p) => p[1] > jaw(-1)[1] - 0.001);
  silhouette.push(...left, ...face, ...halfFace(1).filter((p) => p[1] > jaw(1)[1] - 0.001).reverse(), [nw, jaw(1)[1] - 0.02], ...sh(1));
  silhouette.push([armX, bottom - 0.1], [-armX, bottom - 0.1]);

  return { lines, silhouette, heart, headCenter: hc, headRadius: rh, neckY: neckBase, chinY };
}
