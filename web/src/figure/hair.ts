import type { Appearance } from "../../../src/types";
import { bodyColumn, skull, type SculptParams } from "./sculpt";

/**
 * Hair in real 3D, built the way a groom is: first the shape, then the strands.
 *
 * 1. Every style starts as a surface: combed over the real scalp from the parting (or the
 *    crown), then hanging clear of the neck and coming to rest on the shoulders, chest and back.
 * 2. That surface is drawn as a dark, solid volume, so you never see through a head of hair
 *    to the far side, and the face and neck behind it stay hidden.
 * 3. Locks are combed along it: groups of strands that share a path, stand proud in the middle
 *    and gather to a point at the tip. Seen from any side it stays one head of hair.
 */

export type V3 = [number, number, number];
export interface StrandOut {
  pts: V3[];
  /** how much each point follows the head (1 on the scalp, less as it hangs free) */
  head: number[];
  tint: 0 | 1 | 2; // core, primary, accent
  width: number;
  brightness: number;
  /** which way the hair faces at each point: strands seen edge-on pile up, so they are dimmed */
  face?: V3[];
  /** how freely it moves in the wind: 1 hanging, near 0 for a crop */
  sway: number;
}
/** The solid volume under the strands. */
export interface HairSheet {
  pos: number[];
  normal: number[];
  t: number[];
  head: number[];
  index: number[];
  sway: number;
}
export interface Hair {
  strands: StrandOut[];
  sheets: HairSheet[];
}

const D2R = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A direction from azimuth (0 = facing us, 90 = her left) and elevation, in degrees. */
const dirOf = (th: number, el: number): V3 => [Math.sin(th * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), Math.cos(th * D2R) * Math.cos(el * D2R)];
const slerp = (a: V3, b: V3, t: number): V3 => {
  const w = Math.acos(clamp(dot(a, b), -1, 1));
  if (w < 1e-4) return a;
  const s = Math.sin(w);
  return norm(add([(a[0] * Math.sin((1 - t) * w)) / s, (a[1] * Math.sin((1 - t) * w)) / s, (a[2] * Math.sin((1 - t) * w)) / s], b, Math.sin(t * w) / s));
};
/** Piecewise-linear table lookup. */
const table = (rows: [number, number][], x: number) => {
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) return lerp(rows[i - 1][1], rows[i][1], smooth(rows[i - 1][0], rows[i][0], x) * 0.5 + ((x - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0])) * 0.5);
  return rows[rows.length - 1][1];
};

/** Where the hairline sits (elevation, degrees) going round from the forehead to the nape. */
const HAIRLINE_SOFT: [number, number][] = [[0, 41], [25, 38], [45, 27], [62, 15], [74, 2], [82, -4], [92, 8], [106, 6], [122, -14], [145, -30], [180, -34]];
const HAIRLINE_CROP: [number, number][] = [[0, 43], [22, 44], [38, 40], [52, 28], [66, 16], [76, -2], [84, -6], [93, 9], [108, 8], [124, -12], [146, -26], [180, -30]];

export function hair3D(a: Appearance, sp: SculptParams, rand: () => number): Hair {
  const strands: StrandOut[] = [];
  const sheets: HairSheet[] = [];
  if (a.hair === "none") return { strands, sheets };
  const sk = skull(sp);
  const vol = a.hairVolume,
    len = a.hairLength;
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;

  /* ---------- the real scalp ---------- */
  // how far the head reaches in each direction, measured on the mesh (the ellipsoid is only a start)
  const TH = 72,
    EL = 37;
  const reach = new Float32Array((TH + 1) * EL);
  for (let i = 0; i <= TH; i++)
    for (let j = 0; j < EL; j++) {
      const d = dirOf(-180 + (360 * i) / TH, -90 + (180 * j) / (EL - 1));
      let k = 0.8;
      for (let q = 0.8; q <= 1.1; q += 0.01) {
        const x = sk.c[0] + d[0] * sk.r[0] * q,
          y = sk.c[1] + d[1] * sk.r[1] * q,
          z = sk.c[2] + d[2] * sk.r[2] * q;
        const col = bodyColumn(x, y, sp);
        if (col && z <= col.front && z >= col.back) k = q;
      }
      reach[i * EL + j] = k;
    }
  // ears and noise are smoothed away: hair lies on the skull, not on every bump
  for (let round = 0; round < 2; round++) {
    const src = reach.slice();
    for (let i = 0; i <= TH; i++)
      for (let j = 1; j < EL - 1; j++) {
        const l = src[((i + TH - 1) % TH) * EL + j],
          r = src[((i + 1) % TH) * EL + j];
        reach[i * EL + j] = (src[i * EL + j] * 2 + l + r + src[i * EL + j - 1] + src[i * EL + j + 1]) / 6;
      }
  }
  /** A point `lift` above the scalp in direction d (from the middle of the skull). */
  const scalp = (d: V3, lift: number): V3 => {
    const th = ((Math.atan2(d[0], d[2]) / D2R + 180) / 360) * TH,
      el = ((Math.asin(clamp(d[1], -1, 1)) / D2R + 90) / 180) * (EL - 1);
    const i = Math.min(TH - 1, Math.floor(th)),
      j = Math.min(EL - 2, Math.floor(el));
    const f = th - i,
      g = el - j;
    const k = lerp(lerp(reach[i * EL + j], reach[(i + 1) * EL + j], f), lerp(reach[i * EL + j + 1], reach[(i + 1) * EL + j + 1], f), g);
    const n = norm([d[0] / sk.r[0], d[1] / sk.r[1], d[2] / sk.r[2]]);
    return [sk.c[0] + d[0] * sk.r[0] * k + n[0] * lift, sk.c[1] + d[1] * sk.r[1] * k + n[1] * lift, sk.c[2] + d[2] * sk.r[2] * k + n[2] * lift];
  };

  /* ---------- a combed surface: columns side by side, each running from root to tip ---------- */
  interface Surface {
    p: V3[][];
    n: V3[][];
    /** how much each point follows the head */
    h: number[][];
    /** wraps all the way round (a cap), or has two front edges (hair parted over the face) */
    closed: boolean;
  }
  const finish = (p: V3[][], h: number[][], closed: boolean): Surface => {
    const G = p.length,
      K = p[0].length;
    const n: V3[][] = p.map((col, g) =>
      col.map((q, k) => {
        const gl = closed ? (g + G - 1) % G : Math.max(0, g - 1),
          gr = closed ? (g + 1) % G : Math.min(G - 1, g + 1);
        const across = sub(p[gr][k], p[gl][k]),
          along = sub(col[Math.min(K - 1, k + 1)], col[Math.max(0, k - 1)]);
        const out: V3 = q[1] > sk.c[1] - 0.12 ? sub(q, sk.c) : [q[0], 0, q[2] - 0.12];
        let m = cross(across, along);
        if (Math.hypot(...m) < 1e-7) m = out;
        m = norm(m);
        if (dot(m, out) < 0) m = [-m[0], -m[1], -m[2]];
        return m;
      }),
    );
    return { p, n, h, closed };
  };
  const sample = (s: Surface, u: number, t: number): { p: V3; n: V3; h: number } => {
    const G = s.p.length,
      K = s.p[0].length;
    const x = s.closed ? (((u % 1) + 1) % 1) * G : clamp(u, 0, 1) * (G - 1);
    const y = clamp(t, 0, 1) * (K - 1);
    const g0 = Math.min(s.closed ? G - 1 : G - 2, Math.floor(x)),
      k0 = Math.min(K - 2, Math.floor(y));
    const g1 = s.closed ? (g0 + 1) % G : g0 + 1;
    const f = x - g0,
      e = y - k0;
    const mixed = (q: V3[][]) => mix3(mix3(q[g0][k0], q[g1][k0], f), mix3(q[g0][k0 + 1], q[g1][k0 + 1], f), e);
    return { p: mixed(s.p), n: norm(mixed(s.n)), h: lerp(lerp(s.h[g0][k0], s.h[g1][k0], f), lerp(s.h[g0][k0 + 1], s.h[g1][k0 + 1], f), e) };
  };
  const solid = (s: Surface, inset: number, sway: number, upto = 1) => {
    const G = s.p.length,
      K = Math.max(2, Math.round((s.p[0].length - 1) * upto) + 1);
    const out: HairSheet = { pos: [], normal: [], t: [], head: [], index: [], sway };
    for (let g = 0; g < G; g++)
      for (let k = 0; k < K; k++) {
        const q = add(s.p[g][k], s.n[g][k], -inset);
        out.pos.push(...q);
        out.normal.push(...s.n[g][k]);
        out.t.push(k / (s.p[0].length - 1));
        out.head.push(s.h[g][k]);
      }
    for (let g = 0; g < (s.closed ? G : G - 1); g++)
      for (let k = 0; k < K - 1; k++) {
        const a0 = g * K + k,
          b0 = ((g + 1) % G) * K + k;
        out.index.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    sheets.push(out);
  };

  /** Comb locks along a surface. */
  const comb = (
    s: Surface,
    o: {
      locks: number;
      per: number;
      /** how far the locks stand off the surface */
      lift: number;
      bright: number;
      wave?: { amp: number; turns: number };
      /** how much a lock narrows by its tip (0 = pointed, 1 = straight) */
      gather?: number;
      sway: number;
      accent?: number;
      from?: number;
      width?: number;
      /** how unequal the lengths of the locks are */
      uneven?: number;
      /** strands start and stop at random places along the lock, not all together */
      ragged?: number;
    },
  ) => {
    const step = 1 / o.locks;
    for (let c = 0; c < o.locks; c++) {
      const u0 = (c + 0.5 + gauss() * 0.35) * step;
      const half = step * (0.55 + rand() * 0.5);
      const layer = rand();
      const drift = gauss() * step * 0.9;
      const tipAt = 1 - Math.pow(rand(), 1.6) * (o.uneven ?? 0.1);
      const phase = u0 * 9 + rand() * 0.9,
        turns = (o.wave?.turns ?? 0) * (0.92 + rand() * 0.16),
        amp = (o.wave?.amp ?? 0) * (0.8 + rand() * 0.4);
      const shade = 0.55 + rand() * 0.75;
      for (let m = 0; m < o.per; m++) {
        const off = clamp(gauss() * 0.75, -1, 1);
        const ridge = 1 - off * off;
        const hi = ridge > 0.8 && rand() < 0.4;
        const from = (o.from ?? 0) + (o.ragged ? rand() * o.ragged : 0),
          to = tipAt - rand() * 0.06 - (o.ragged ? rand() * o.ragged * 0.6 : 0);
        const n = 30;
        const pts: V3[] = [],
          head: number[] = [],
          face: V3[] = [];
        for (let i = 0; i <= n; i++) {
          const t = lerp(from, to, i / n);
          const narrow = lerp(1, o.gather ?? 0.5, smooth(0.4, 1, t));
          const q = sample(s, u0 + off * half * narrow + drift * t * t, t);
          // waves run across the hair and in and out of it, a quarter turn apart
          const w = Math.PI * 2 * turns * t + phase,
            on = smooth(0.22, 0.6, t) * amp;
          const next = sample(s, u0 + off * half * narrow + drift * t * t, Math.min(1, t + 0.02));
          const side = norm(cross(q.n, sub(next.p, q.p)));
          const up = (o.lift * (0.25 + 0.75 * layer) * (0.35 + 0.65 * ridge) + rand() * 0.0006) * smooth(-0.02, 0.18, t) + Math.cos(w) * on * 0.55 + (o.wave ? on * 0.3 : 0);
          pts.push(add(add(q.p, q.n, up), side, Number.isFinite(side[0]) ? Math.sin(w) * on : 0));
          head.push(q.h);
          face.push(q.n);
        }
        strands.push({
          pts,
          head,
          face,
          sway: o.sway,
          tint: hi ? 0 : rand() < (o.accent ?? 0.1) ? 2 : 1,
          width: (o.width ?? 1) * (hi ? 0.24 + rand() * 0.08 : 0.12 + rand() * 0.08),
          brightness: o.bright * shade * (hi ? 1.7 : 0.28 + 0.8 * ridge * ridge),
        });
      }
    }
  };

  /** Fine hairs that escape the style. */
  const flyaways = (s: Surface, count: number, lift: number, sway: number) => {
    for (let i = 0; i < count; i++) {
      const u = rand(),
        bow = gauss() * 0.02,
        t0 = rand() * 0.3,
        t1 = Math.min(1, t0 + 0.4 + rand() * 0.6),
        up = lift * (0.6 + rand() * 1.1);
      const pts: V3[] = [],
        head: number[] = [];
      for (let k = 0; k <= 22; k++) {
        const q = sample(s, u + bow * (k / 22), lerp(t0, t1, k / 22));
        pts.push(add(q.p, q.n, up * smooth(0, 0.6, k / 22) + 0.004));
        head.push(q.h);
      }
      strands.push({ pts, head, tint: 1, width: 0.1, brightness: 0.2 + rand() * 0.15, sway });
    }
  };

  /* ---------- hanging hair: long, wavy, bob ---------- */
  const hanging = (o: { edge: number; part: number; tip: number; vee: number; body: number; flare: number; under: number; split: number; curve: number }): Surface => {
    const G = 73,
      ON = 14,
      K = 46;
    const P: V3[][] = [],
      H: number[][] = [];
    for (let g = 0; g < G; g++) {
      // from her right front edge, round the back, to her left front edge
      const phi = lerp(-(360 - o.edge * 2) / 2, (360 - o.edge * 2) / 2, g / (G - 1)); // 0 = the back
      const side = phi < 0 ? -1 : 1;
      const az = 180 - Math.abs(phi); // edge .. 180
      const u = (az - o.edge) / (180 - o.edge);
      // the root, along the parting from the forehead back over the crown
      const alpha = lerp(42, 120, Math.pow(u, 0.62)) * D2R;
      const roll = o.part * (1 - smooth(60, 112, alpha / D2R)) * D2R;
      const mid: V3 = [0, Math.sin(alpha), Math.cos(alpha)];
      const root = norm([mid[1] * Math.sin(roll) + side * 0.012, mid[1] * Math.cos(roll), mid[2]]);
      const leave = dirOf(side * az, lerp(4, -16, u));
      const col: V3[] = [],
        head: number[] = [];
      for (let i = 0; i < ON; i++) {
        const q = i / (ON - 1);
        const d = slerp(root, leave, q);
        // sweep up and off the forehead before coming down beside the face
        const el = Math.asin(clamp(d[1], -1, 1)) / D2R + (1 - u) * 9 * Math.sin(q * Math.PI) * (1 - smooth(75, 88, alpha / D2R));
        const th = Math.atan2(d[0], d[2]) / D2R;
        col.push(scalp(dirOf(th, el), lerp(0.05, 0.016, smooth(0, 0.5, q)) - 0.022 * (1 - smooth(0, 0.07, q)) + o.body * smooth(0.3, 1, q)));
        head.push(1);
      }
      // hanging free: down to the tip, spreading over the chest in front and the back behind
      const last = col[ON - 1];
      // over the shoulder the hair divides, some to the front and some to the back; the columns
      // between the two run into the shoulder itself, so it closes over it without a gap
      const back = smooth(o.split - 13, o.split + 13, az);
      const inFront = back < 0.5;
      const wide = sp.shoulders * (1 + 0.16 * sp.masc);
      const restX = side * wide * lerp(lerp(0.14, 0.35, clamp((az - o.edge) / (o.split - o.edge), 0, 1)), 0.4 * Math.pow(clamp((180 - az) / (180 - o.split), 0, 1), 0.95), back);
      const tipY = o.tip + lerp(0.1 * o.vee, o.vee * 0.6 * Math.pow(clamp((180 - az) / (180 - o.split), 0, 1), 1.6), back) + (1 - smooth(o.edge, o.edge + 16, az)) * 0.05;
      const N = K - ON;
      const xs: number[] = [],
        ys: number[] = [],
        zs: number[] = [];
      for (let i = 1; i <= N; i++) {
        const y = lerp(last[1], tipY, i / N);
        const w = smooth(0.32, -0.42, y);
        // it closes in a little under the jaw, then follows the body
        const tuck = Math.exp(-Math.pow((y - 0.1) / 0.2, 2)) * (inFront ? 0.018 : 0.03);
        const flare = 1 + o.flare * smooth(last[1], tipY, y);
        let x = lerp(last[0], restX, w) * flare;
        // the whole fall swings in one long, slow S
        x += side * o.curve * Math.sin((last[1] - y) * 5.4 + az * 0.012 - 0.6) * smooth(0.5, 0.0, y) * Math.abs(Math.sin(az * D2R));
        x -= side * tuck * Math.abs(Math.sin(az * D2R));
        const z = last[2] + (inFront ? -1 : 1) * tuck * Math.abs(Math.cos(az * D2R)) + (last[2] - 0.12) * (flare - 1);
        xs.push(x);
        ys.push(y);
        zs.push(z);
      }
      // keep clear of the body, leaning out early like a rope over an edge rather than kinking at it
      const gap = 0.03;
      const cols = xs.map((x, i) => (ys[i] < 0.24 ? bodyColumn(x, ys[i], sp) : null));
      const dy = (last[1] - tipY) / N;
      const drape = (sgn: number) => {
        const need = cols.map((b) => (b ? (sgn > 0 ? b.front + gap : gap - b.back) : null));
        const z = zs.map((v, i) => (need[i] === null ? v * sgn : Math.max(v * sgn, need[i]!)));
        for (let i = N - 2; i >= 0; i--) z[i] = Math.max(z[i], z[i + 1] - 1.05 * dy);
        for (let i = 1; i < N; i++) z[i] = Math.max(z[i], z[i - 1] - 0.3 * dy);
        for (let r = 0; r < 5; r++) for (let i = 1; i < N - 1; i++) z[i] = Math.max((z[i - 1] + 2 * z[i] + z[i + 1]) / 4, need[i] === null ? -9 : need[i]! - 0.008);
        return z.map((v) => v * sgn);
      };
      const zf = back < 1 ? drape(1) : [],
        zb = back > 0 ? drape(-1) : [];
      const z = zs.map((_, i) => (back <= 0 ? zf[i] : back >= 1 ? zb[i] : lerp(zf[i], zb[i], back)));
      for (let i = 0; i < N; i++) {
        let x = xs[i],
          zz = z[i];
        if (o.under) {
          // the ends turn under, towards the jaw
          const c = smooth(0.62, 1, (i + 1) / N) * o.under;
          x -= x * c;
          zz -= (zz - 0.16) * c;
        }
        col.push([x, ys[i], zz]);
        head.push(Math.max(0.1, 1 - smooth(0.36, -0.42, ys[i])));
      }
      // no corner where it leaves the head
      for (let r = 0; r < 5; r++) for (let i = ON - 4; i < ON + 6 && i < K - 1; i++) col[i] = [(col[i - 1][0] + 2 * col[i][0] + col[i + 1][0]) / 4, (col[i - 1][1] + 2 * col[i][1] + col[i + 1][1]) / 4, (col[i - 1][2] + 2 * col[i][2] + col[i + 1][2]) / 4];
      P.push(col);
      H.push(head);
    }
    return finish(P, H, false);
  };

  /* ---------- hair on the head only: crops and hair pulled back ---------- */
  const cap = (line: [number, number][], thick: (th: number, el: number, v: number) => number, G = 72, K = 18): Surface => {
    const P: V3[][] = [],
      H: number[][] = [];
    for (let g = 0; g < G; g++) {
      const th = -180 + (360 * g) / G;
      const hl = table(line, Math.abs(th));
      const col: V3[] = [];
      for (let k = 0; k < K; k++) {
        const v = k / (K - 1);
        const el = lerp(89.5, hl, v);
        col.push(scalp(dirOf(th, el), thick(th, el, v)));
      }
      P.push(col);
      H.push(col.map(() => 1));
    }
    return finish(P, H, true);
  };

  if (a.hair === "long" || a.hair === "flow" || a.hair === "bob") {
    const bob = a.hair === "bob",
      wavy = a.hair === "flow";
    const tip = bob ? lerp(0.16, -0.06, len) : wavy ? lerp(-0.02, -0.78, len) : lerp(-0.2, -1.08, len);
    const s = hanging({
      edge: bob ? 50 : wavy ? 48 : 52,
      part: wavy ? 20 : 0,
      tip,
      vee: bob ? 0.12 : wavy ? 0.12 : 0.24,
      body: 0.02 + vol * (bob ? 0.06 : wavy ? 0.052 : 0.042),
      flare: bob ? 0.1 : wavy ? 0.1 : 0.05,
      under: bob ? 0.3 : 0,
      split: 92,
      curve: bob ? 0 : wavy ? 0.024 : 0.03,
    });
    solid(s, 0.014, 1, 0.86);
    const wave = wavy ? { amp: 0.017 + vol * 0.012, turns: 1.6 + len * 1.6 } : bob ? undefined : { amp: 0.018, turns: 1.2 + len };
    // an even under-layer so there are no gaps, then the locks, then the long loose ones on top
    const uneven = bob ? 0.05 : wavy ? 0.16 : 0.24;
    comb(s, { locks: 150, per: 4, lift: 0.004, bright: 0.24, gather: 0.95, wave, sway: 1, accent: 0.05, uneven });
    comb(s, { locks: Math.round(44 + vol * 22), per: Math.round(16 + vol * 9), lift: 0.018 + vol * 0.02, bright: 0.52, gather: bob ? 0.7 : wavy ? 0.36 : 0.32, wave, sway: 1, accent: 0.14, uneven });
    flyaways(s, 46, 0.03, 1);
    // light along the parting, and the two locks that frame the face
    for (const e of [0.004, 0.012, 0.022, 0.034]) {
      for (const end of [e, 1 - e]) {
        for (let m = 0; m < 4; m++) {
          const pts: V3[] = [],
            head: number[] = [];
          for (let i = 0; i <= 34; i++) {
            const t = (i / 34) * (0.97 - m * 0.02);
            const w = wave ? Math.PI * 2 * wave.turns * t + end * 9 : 0;
            const q = sample(s, end + (m - 1.5) * 0.003 + (wave ? Math.sin(w) * wave.amp * 0.12 * smooth(0.25, 0.6, t) : 0), t);
            pts.push(add(q.p, q.n, 0.006 + m * 0.005 + (wave ? (0.5 + 0.5 * Math.cos(w)) * wave.amp * 0.7 * smooth(0.25, 0.6, t) : 0)));
            head.push(q.h);
          }
          strands.push({ pts, head, tint: m === 0 ? 0 : m === 3 ? 2 : 1, width: m === 0 ? 0.3 : 0.18, brightness: m === 0 ? 0.85 : 0.5, sway: 1 });
        }
      }
    }
    if (bob) {
      // a full fringe, brushed down over the forehead
      for (let i = 0; i < 380; i++) {
        const th = (i / 380 - 0.5) * 112 + gauss() * 3;
        const end = 12 + Math.pow(Math.abs(th) / 46, 2) * -6 + rand() * 5;
        const pts: V3[] = [],
          head: number[] = [];
        const lift = 0.02 + vol * 0.03 + rand() * 0.012;
        for (let k = 0; k <= 16; k++) {
          const q = k / 16;
          pts.push(scalp(dirOf(lerp(th * 0.6, th, smooth(0, 0.7, q)), lerp(66 - Math.abs(th) * 0.2, end, q)), lift * (0.35 + 0.65 * Math.sin(Math.min(1, q * 1.15) * Math.PI * 0.62))));
          head.push(1);
        }
        const hi = rand() < 0.2;
        strands.push({ pts, head, tint: hi ? 0 : rand() < 0.12 ? 2 : 1, width: hi ? 0.24 : 0.15, brightness: hi ? 0.65 : 0.3, sway: 0.12 });
      }
    }
    return { strands, sheets };
  }

  if (a.hair === "bun") {
    /* ---------- swept back into a bun ---------- */
    const lift = 0.014 + vol * 0.018;
    const s = cap(HAIRLINE_SOFT, (_th, el, v) => 0.004 + lift * (1 - smooth(0.72, 1, v)) * (0.75 + 0.35 * smooth(20, 70, el)));
    solid(s, 0.007, 0);
    const toBun = dirOf(180, 57);
    const R = 0.1 + vol * 0.035;
    const seat = scalp(toBun, 0);
    const axis = norm([0, sk.r[1] * 0.84, -sk.r[2] * 0.62]);
    const c = add(seat, axis, R * 0.62);
    // every strand runs from the hairline over the head to the bun, in soft ridges
    for (let i = 0; i < 1250; i++) {
      const th = (i / 1250) * 360 - 180 + gauss() * 1.4;
      const hl = table(HAIRLINE_SOFT, Math.abs(th));
      const root = dirOf(th, hl + rand() * 1.5);
      const tight = norm(add(toBun, [gauss() * 0.12, gauss() * 0.06, gauss() * 0.08]));
      const wander = gauss() * 0.05;
      const t0 = rand() < 0.45 ? 0 : rand() * 0.55,
        t1 = rand() < 0.4 ? 0.98 : 0.55 + rand() * 0.4;
      const ridge = 0.5 + 0.5 * Math.sin(th * 0.55 + Math.sin(th * 0.13) * 3);
      const pts: V3[] = [],
        head: number[] = [];
      for (let k = 0; k <= 20; k++) {
        const t = lerp(t0, t1, k / 20);
        let d = slerp(root, tight, t);
        d = norm(add(d, [wander * Math.sin(t * Math.PI), 0, 0]));
        pts.push(scalp(d, 0.007 + lift * smooth(0, 0.3, t) * (0.72 + 0.5 * ridge)));
        head.push(1);
      }
      const hi = ridge > 0.75 && rand() < 0.22;
      strands.push({ pts, head, tint: hi ? 0 : rand() < 0.1 ? 2 : 1, width: hi ? 0.24 : 0.12 + rand() * 0.07, brightness: hi ? 0.7 : 0.22 + 0.3 * ridge, sway: 0 });
    }
    // the bun itself: a coil of hair wound round the axis it sits on
    const e1 = norm(cross(axis, [1, 0, 0])),
      e2 = cross(axis, e1);
    const ball: HairSheet = { pos: [], normal: [], t: [], head: [], index: [], sway: 0 };
    const RG = 28,
      RK = 14;
    const squash = 0.8;
    const onBall = (ang: number, lat: number, r: number): { p: V3; n: V3 } => {
      const cl = Math.cos(lat);
      const n = norm(add(add([e1[0] * Math.cos(ang) * cl, e1[1] * Math.cos(ang) * cl, e1[2] * Math.cos(ang) * cl], e2, Math.sin(ang) * cl), axis, Math.sin(lat)));
      const flat = add(add([e1[0] * Math.cos(ang) * cl, e1[1] * Math.cos(ang) * cl, e1[2] * Math.cos(ang) * cl], e2, Math.sin(ang) * cl), axis, Math.sin(lat) * squash);
      return { p: add(c, flat, r), n };
    };
    for (let g = 0; g < RG; g++)
      for (let k = 0; k < RK; k++) {
        const q = onBall((g / RG) * Math.PI * 2, lerp(-1.5, 1.5, k / (RK - 1)), R * 0.93);
        ball.pos.push(...q.p);
        ball.normal.push(...q.n);
        ball.t.push(0);
        ball.head.push(1);
        if (k < RK - 1) {
          const a0 = g * RK + k,
            b0 = ((g + 1) % RG) * RK + k;
          ball.index.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
        }
      }
    sheets.push(ball);
    for (let i = 0; i < 230; i++) {
      // three twisted ropes: the strands climb from the seat to the top as they go round
      const rope = i % 3;
      const a0 = (rope / 3) * Math.PI * 2 + gauss() * 0.5,
        off = gauss() * 0.3,
        turns = 1.15 + rand() * 0.5;
      const pts: V3[] = [],
        head: number[] = [];
      const bump = 1 - off * off * 5;
      for (let k = 0; k <= 34; k++) {
        const t = k / 34;
        const lat = lerp(-1.05, 1.28, t) + off * Math.cos(t * Math.PI * 0.4);
        pts.push(onBall(a0 + t * turns * Math.PI * 2, clamp(lat, -1.35, 1.45), R * (0.97 + 0.07 * bump + rand() * 0.004)).p);
        head.push(1);
      }
      const hi = bump > 0.85 && rand() < 0.3;
      strands.push({ pts, head, tint: hi ? 0 : rand() < 0.16 ? 2 : 1, width: hi ? 0.24 : 0.15, brightness: hi ? 0.75 : 0.25 + 0.25 * Math.max(0, bump), sway: 0 });
    }
    // a few wisps left out at the temples and the nape, curling as they fall
    const wisp = (th: number, el: number, fall: number, n: number, curl: number) => {
      const side = Math.sign(th) || 1;
      const ph = side > 0 ? 0.4 : 2.7;
      for (let m = 0; m < n; m++) {
        const pts: V3[] = [],
          head: number[] = [];
        const j = gauss();
        const start = scalp(dirOf(th + j * 3, el + 6), 0.012),
          over = scalp(dirOf(th + side * 7 + j * 3, el - 6), 0.03);
        const L = fall * (0.85 + rand() * 0.2);
        for (let k = 0; k <= 30; k++) {
          const t = k / 30;
          const base: V3 = t < 0.2 ? mix3(start, over, smooth(0, 0.2, t)) : [over[0] + side * 0.012 * (t - 0.2), over[1] - (t - 0.2) * 1.25 * L, over[2]];
          const w = ph + t * 7 + j * 0.16,
            amp = curl * smooth(0.2, 0.8, t);
          let q: V3 = [base[0] + Math.sin(w) * amp + j * 0.003, base[1], base[2] + Math.cos(w) * amp];
          const b = bodyColumn(q[0], q[1], sp);
          if (b && t > 0.2 && q[2] < b.front + 0.014 && q[2] > b.back - 0.014) q = Math.abs(th) > 120 ? [q[0], q[1], b.back - 0.014] : [q[0], q[1], b.front + 0.014];
          pts.push(q);
          head.push(Math.max(0.3, 1 - smooth(0.3, -0.3, q[1])));
        }
        strands.push({ pts, head, tint: m === 0 ? 0 : m % 4 === 1 ? 2 : 1, width: m === 0 ? 0.3 : 0.2, brightness: m === 0 ? 0.95 : 0.6, sway: 0.8 });
      }
    };
    const drop = 0.26 + len * 0.34;
    for (const side of [-1, 1]) {
      wisp(side * 63, 13, drop, 20, 0.022);
      wisp(side * 74, 0, drop * 0.6, 10, 0.014);
      wisp(side * 150, -28, 0.12, 5, 0.01);
    }
    return { strands, sheets };
  }

  /* ---------- a crop: tapered sides, textured top swept up and off the forehead ---------- */
  const top = 0.05 + vol * 0.045 + len * 0.05;
  const thick = (th: number, el: number, v: number) => {
    const front = 1 - smooth(35, 80, Math.abs(th));
    const high = smooth(18, 58, el + (Math.abs(th) > 100 ? -6 : 0));
    const taper = 1 - smooth(0.8, 1, v) * (0.94 - 0.4 * front * high);
    return 0.006 + (0.012 + (top - 0.012) * high) * taper * (1 + 0.22 * front * smooth(50, 64, el) * (1 - smooth(76, 88, el)));
  };
  const s = cap(HAIRLINE_CROP, (th, el, v) => thick(th, el, v) * 0.72);
  solid(s, 0.004, 0);
  // hair grows out of a whorl at the back of the crown, turning a little as it goes
  const whorl = dirOf(172, 66);
  const count = Math.round(3000 + vol * 1300);
  for (let i = 0; i < count; i++) {
    const d0 = norm([gauss() * 1.4, gauss() * 1.4, gauss() * 1.4]);
    const th = Math.atan2(d0[0], d0[2]) / D2R,
      el = Math.asin(clamp(d0[1], -1, 1)) / D2R;
    const hl = table(HAIRLINE_CROP, Math.abs(th));
    if (el < hl - 0.5 + rand() * 3) continue;
    const high = smooth(20, 60, el);
    // away from the whorl, with a twist; the top is brushed forward and to one side
    let away = sub(d0, whorl);
    away = sub(away, [d0[0] * dot(away, d0), d0[1] * dot(away, d0), d0[2] * dot(away, d0)]);
    let flow = norm(add(norm(away), cross(d0, norm(away)), 0.45));
    const brushed = norm([0.75, 0.1, 0.62]);
    flow = norm(mix3(mix3(flow, [0, -1, d0[2] > 0 ? 0.25 : -0.05], (1 - high) * 0.85), brushed, high * (0.55 + 0.2 * smooth(0, 0.5, d0[2]))));
    // locks: neighbours lean the same way
    const cell = Math.sin(Math.floor(th / 9) * 12.9 + Math.floor(el / 8) * 78.2) * 43758.5;
    const lean = (cell - Math.floor(cell) - 0.5) * 0.9 * high;
    flow = norm(add(flow, cross(d0, flow), lean + gauss() * 0.12));
    const front = (1 - smooth(20, 62, Math.abs(th))) * (1 - smooth(58, 74, el));
    const L = lerp(0.045 + rand() * 0.02, 0.12 + len * 0.11 + rand() * 0.05, high) * (1 + 0.25 * front);
    const T0 = thick(th, el, clamp((89.5 - el) / (89.5 - hl), 0, 1));
    const pts: V3[] = [],
      head: number[] = [];
    let d = d0;
    const n = 10;
    const stand = 0.75 + rand() * 0.45;
    let bright = 0.36 + 0.24 * rand();
    let ok = true;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const lift = lerp(0.2, stand, smooth(0, 0.7, t)) * T0 + front * high * 0.045 * t * t + 0.004;
      pts.push(scalp(d, lift));
      head.push(1);
      const f = sub(flow, [d[0] * dot(flow, d), d[1] * dot(flow, d), d[2] * dot(flow, d)]);
      d = norm(add(d, norm(f), (L / n) / 0.33));
      // stop short of hanging over the ears and the face
      const nth = Math.atan2(d[0], d[2]) / D2R,
        nel = Math.asin(clamp(d[1], -1, 1)) / D2R;
      if (nel < table(HAIRLINE_CROP, Math.abs(nth)) - (high > 0.5 ? 9 : 2)) {
        ok = k > 2;
        break;
      }
    }
    if (!ok || pts.length < 4) continue;
    const hi = high > 0.4 && rand() < 0.16;
    if (high < 0.3) bright *= 0.8;
    strands.push({ pts, head, tint: hi ? 0 : rand() < 0.1 ? 2 : 1, width: hi ? 0.26 : 0.14 + rand() * 0.08, brightness: hi ? 0.85 : bright, sway: 0.1 * high });
  }
  return { strands, sheets };
}
