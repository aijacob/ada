import type { Appearance } from "../../../src/types";
import { bodyColumn, skull, type SculptParams } from "./sculpt";

/**
 * Hair in real 3D. Strands grow from the scalp, follow the curve of the skull away
 * from the parting, then fall under gravity and rest on the shoulders and back,
 * pushed outside the body wherever they would pass through it. Seen from any angle
 * (head turned, figure turned, in profile) it stays a head of hair, not a flat sheet.
 */

export type V3 = [number, number, number];
export interface StrandOut {
  pts: V3[];
  /** how much each point follows the head (1 on the scalp, less as it hangs free) */
  head: number[];
  tint: 0 | 1 | 2; // core, primary, accent
  width: number;
  brightness: number;
}

const D2R = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Where the hairline sits (elevation, degrees) at an azimuth: high over the forehead, low at the nape. */
const hairline = (thetaDeg: number) => 35 - 85 * Math.pow(Math.abs(thetaDeg) / 180, 1.2);

export function hair3D(a: Appearance, sp: SculptParams, rand: () => number): StrandOut[] {
  if (a.hair === "none") return [];
  const sk = skull(sp);
  const vol = a.hairVolume;
  const len = a.hairLength;
  const out: StrandOut[] = [];

  /** A point on (or just off) the skull at azimuth θ (0 = facing us) and elevation φ. */
  const onSkull = (thDeg: number, phDeg: number, lift: number): V3 => {
    const th = thDeg * D2R,
      ph = phDeg * D2R;
    const d: V3 = [Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph)];
    return [sk.c[0] + d[0] * sk.r[0] * (1 + lift), sk.c[1] + d[1] * sk.r[1] * (1 + lift), sk.c[2] + d[2] * sk.r[2] * (1 + lift)];
  };

  /** Keep a point outside the body: if it is inside a body column, move it to the nearer face. */
  const outside = (p: V3, margin: number): V3 => {
    const col = bodyColumn(p[0], p[1], sp);
    if (!col || p[2] > col.front + margin || p[2] < col.back - margin) return p;
    const toFront = col.front + margin - p[2],
      toBack = p[2] - (col.back - margin);
    return [p[0], p[1], toFront < toBack ? col.front + margin : col.back - margin];
  };

  /** Light smoothing so collisions never leave kinks. */
  const relax = (pts: V3[], keep: number, rounds = 2) => {
    for (let r = 0; r < rounds; r++)
      for (let i = Math.max(1, keep); i < pts.length - 1; i++)
        pts[i] = [(pts[i - 1][0] + 2 * pts[i][0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * pts[i][1] + pts[i + 1][1]) / 4, (pts[i - 1][2] + 2 * pts[i][2] + pts[i + 1][2]) / 4];
  };

  const partTheta = a.hair === "flow" ? -14 : 0;

  /**
   * One strand. Phase 1 runs over the scalp from (θ0, φ0) down to where it leaves the
   * head, drifting in azimuth so that front strands clear the face. Phase 2 falls.
   */
  const strand = (o: {
    th0: number;
    ph0: number;
    thEnd: number;
    phEnd: number;
    lift: number;
    fall: number;
    spread: number;
    wave: { amp: number; phase: number };
    curl?: number;
    tint: 0 | 1 | 2;
    width: number;
    brightness: number;
  }) => {
    const pts: V3[] = [];
    const head: number[] = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const th = lerp(o.th0, o.thEnd, smooth(0, 0.85, t));
      const ph = lerp(o.ph0, o.phEnd, t);
      pts.push(onSkull(th, ph, o.lift * (0.4 + 0.6 * t)));
      head.push(1);
    }
    if (o.fall > 0) {
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      let dir = norm([last[0] - prev[0], last[1] - prev[1], last[2] - prev[2]]);
      const outward = norm([last[0] - sk.c[0], 0, last[2] - sk.c[2]]);
      let p = last;
      let fallen = 0;
      const step = 0.022;
      while (fallen < o.fall) {
        dir = norm(add(add(scale(dir, 0.82), [0, -0.18, 0]), scale(outward, 0.012 * o.spread)));
        p = add(p, scale(dir, step));
        // a gentle S-wave across the fall
        const w = Math.sin(o.wave.phase + fallen * 9) * o.wave.amp * smooth(0, 0.25, fallen);
        let q: V3 = [p[0] + outward[0] * w, p[1], p[2] + outward[2] * w];
        q = outside(q, 0.03);
        // never back into the skull either
        const rel: V3 = [(q[0] - sk.c[0]) / sk.r[0], (q[1] - sk.c[1]) / sk.r[1], (q[2] - sk.c[2]) / sk.r[2]];
        const rr = Math.hypot(...rel);
        if (rr < 1 + o.lift * 0.6) {
          const k = (1 + o.lift * 0.6) / rr;
          q = [sk.c[0] + rel[0] * k * sk.r[0], sk.c[1] + rel[1] * k * sk.r[1], sk.c[2] + rel[2] * k * sk.r[2]];
        }
        p = q;
        fallen += step;
        if (o.curl && fallen > o.fall * 0.7) {
          // the ends turn under, towards the neck
          const toNeck = norm([-p[0], 0, -p[2] + 0.05]);
          dir = norm(add(dir, scale(toNeck, o.curl)));
        }
        pts.push(p);
        head.push(Math.max(0.12, 1 - fallen * 1.6));
      }
    }
    relax(pts, 10, 3);
    out.push({ pts, head, tint: o.tint, width: o.width, brightness: o.brightness });
  };

  /** A lock: several strands from nearby roots that travel together and fan out at the ends. */
  const lock = (o: { th0: number; ph0: number; thEnd: number; phEnd: number; lift: number; fall: number; n: number; bright: number; curl?: number; accent?: boolean }) => {
    const wave = { amp: 0.008 + rand() * 0.016, phase: rand() * 6.28 };
    for (let m = 0; m < o.n; m++) {
      const hi = m === 0 && rand() < 0.6;
      const jt = (rand() - 0.5) * 4,
        jp = (rand() - 0.5) * 3;
      strand({
        th0: o.th0 + jt,
        ph0: o.ph0 + jp,
        thEnd: o.thEnd + jt * (1.4 + rand()),
        phEnd: o.phEnd + jp,
        lift: o.lift + rand() * 0.02,
        fall: o.fall * (0.9 + rand() * 0.18),
        spread: 0.6 + rand() * 1.2,
        wave: { amp: wave.amp * (0.7 + rand() * 0.6), phase: wave.phase + (rand() - 0.5) * 0.6 },
        curl: o.curl,
        tint: hi ? 0 : o.accent && m === 1 ? 2 : 1,
        width: hi ? 0.26 + rand() * 0.1 : 0.11 + rand() * 0.1,
        brightness: o.bright * (hi ? 2.1 : 0.7 + rand() * 0.5),
      });
    }
  };

  const perLock = Math.max(4, Math.round(4 + vol * 4));
  const long = a.hair === "long" || a.hair === "flow";
  const bob = a.hair === "bob";

  if (long || bob) {
    const fall = bob ? 0.12 + len * 0.18 : 0.55 + len * 0.95;
    // roots spread over the whole scalp: rings from the crown down to the hairline, all the way round
    const rings = Math.round(6 + vol * 3);
    for (let ring = 0; ring < rings; ring++) {
      const u = (ring + 0.5) / rings; // 0 near the parting, 1 near the hairline
      const around = Math.round(12 + vol * 10 + ring * 2.5);
      for (let k = 0; k < around; k++) {
        const th0 = -180 + (360 * (k + rand() * 0.8)) / around;
        const side = th0 >= partTheta ? 1 : -1;
        const hl = hairline(th0);
        const ph0 = lerp(86, hl + 3, Math.pow(u, 0.8));
        const front = Math.abs(th0) < 70;
        // front strands sweep to the sides of the face; the rest fall straight down the back and sides
        const thEnd = front ? side * lerp(64, 78, rand()) : th0 + side * (rand() * 10);
        const phEnd = front ? lerp(10, -8, rand()) : Math.min(hl - 4, -12 - rand() * 18);
        lock({ th0, ph0, thEnd, phEnd, lift: 0.045 + u * 0.04 + vol * 0.06, fall: fall * (front ? 0.85 : 1), n: Math.max(3, Math.round(perLock * 0.7)), bright: 0.27 + (front ? 0.1 : 0), curl: bob ? 0.35 : undefined, accent: rand() < 0.45 });
      }
    }
    // face-framing locks: from the hairline, down past the cheeks, in front of the ears
    for (const side of [-1, 1]) {
      for (let l = 0; l < Math.round(3 + vol * 3); l++) {
        const t = l / Math.max(1, Math.round(3 + vol * 3) - 1);
        lock({ th0: side * lerp(8, 34, t), ph0: hairline(lerp(8, 34, t)) + 2, thEnd: side * lerp(52, 62, t), phEnd: -4 - t * 8, lift: 0.03, fall: fall * 0.9, n: perLock + 1, bright: 0.42, curl: bob ? 0.3 : undefined, accent: true });
      }
    }
    // the parting catches the most light
    for (let i = 0; i < 3; i++) strand({ th0: partTheta + (i - 1) * 2, ph0: 88, thEnd: partTheta + (i - 1) * 6, phEnd: 40, lift: 0.025, fall: 0, spread: 0, wave: { amp: 0, phase: 0 }, tint: 0, width: 0.35, brightness: 0.6 });
  } else {
    // close-cropped, or pulled back into a bun
    const bun = a.hair === "bun";
    const rings = 5;
    for (let ring = 0; ring < rings; ring++) {
      const u = (ring + 0.5) / rings;
      const around = 12 + ring * 3;
      for (let k = 0; k < around; k++) {
        const th0 = -180 + (360 * (k + rand() * 0.8)) / around;
        const hl = hairline(th0);
        const ph0 = lerp(86, hl + 8, u);
        if (bun) {
          // everything sweeps up and back to the bun
          lock({ th0, ph0: lerp(hl + 1, 70, 1 - u), thEnd: th0 > 0 ? 170 : -170, phEnd: 42, lift: 0.02, fall: 0, n: 3, bright: 0.24, accent: rand() < 0.3 });
        } else {
          const side = th0 >= 0 ? 1 : -1;
          const front = Math.abs(th0) < 60;
          // short hair: forward over the crown to the hairline, down at the sides and back
          const thEnd = front ? th0 + side * 6 : th0;
          const phEnd = Math.max(hl + 1, ph0 - (18 + len * 40));
          lock({ th0, ph0, thEnd, phEnd, lift: 0.025 + vol * 0.03, fall: 0, n: 3, bright: 0.24, accent: rand() < 0.3 });
        }
      }
    }
    // a crisp hairline round the face, temple to temple
    for (const side of [-1, 1]) {
      const pts: V3[] = [];
      const headW: number[] = [];
      for (let i = 0; i <= 16; i++) {
        const th = side * lerp(2, 95, i / 16);
        pts.push(onSkull(th, hairline(th) + 1, 0.025));
        headW.push(1);
      }
      out.push({ pts, head: headW, tint: 0, width: 0.4, brightness: 0.8 });
    }
    if (bun) {
      // the bun: a coil sitting high on the back of the head
      const c = onSkull(180, 40, 0.24);
      const R = 0.055 + vol * 0.035;
      for (let j = 0; j < 5; j++) {
        const pts: V3[] = [];
        const headW: number[] = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const ang = t * Math.PI * 2 * 1.3 + j * 1.2;
          const rr = R * (0.45 + 0.55 * Math.sin(t * Math.PI * 0.5 + 0.3)) * (0.85 + j * 0.05);
          pts.push([c[0] + Math.cos(ang) * rr, c[1] + Math.sin(ang) * rr * 0.85, c[2] - 0.02 + Math.sin(ang * 0.5) * rr * 0.5]);
          headW.push(1);
        }
        out.push({ pts, head: headW, tint: j % 2 ? 2 : 0, width: 0.32, brightness: 0.6 });
      }
      // a few loose tendrils by the ears
      for (const side of [-1, 1]) lock({ th0: side * 62, ph0: hairline(62) + 1, thEnd: side * 66, phEnd: -14, lift: 0.02, fall: 0.18, n: 3, bright: 0.3, accent: true });
    }
  }
  return out;
}
