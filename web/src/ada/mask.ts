/**
 * Her face: fifteen painted expressions laid over one net of 468 points, the same point of her face
 * on every painting. Blending two of them moves the net from one to the other and melts the paint
 * across, so a smile grows out of the face she had instead of replacing it. Brows, lids and mouth
 * each have their own blend. Behind the openings of the net are her eyeballs and the inside of her mouth.
 */
import { clamp, mix, step, type M, type MaskMeta, type Painter, type Shaded } from "./gl";
import { PAINTED, type Look } from "./face";

const V = 468, ALL = 478, WARM: [number, number, number] = [0.2, 0.09, 0.07];
/** a grid of points from one edge to another, with room for its colours */
const strip = (cols: number, rows: number): Shaded => {
  const n = cols * rows, index: number[] = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) index.push(j * cols + i, j * cols + i + 1, (j + 1) * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i);
  return { n, now: new Float32Array(n * 2), uv: new Float32Array(n * 2), col: new Float32Array(n * 4), index: new Uint16Array(index), count: index.length };
};

export class Mask {
  /** where each point is on each painting, brought to the same head; and how deep */
  private at: Float32Array;
  private uv: Float32Array;
  private tint: Float32Array;
  private alpha: Float32Array;
  private eyeL: Float32Array;
  private eyeR: Float32Array;
  private lower: Float32Array;
  private cheek: Float32Array;
  private brow: [Float32Array, Float32Array];
  private deep: Float32Array;
  private index: Uint16Array;
  /** the net now (x, y, depth), and as you see it */
  readonly net = new Float32Array(V * 3);
  private seen = new Float32Array(V * 2);
  private share: Float32Array[] = PAINTED.map(() => new Float32Array(V));
  private layer: Shaded;
  private eyes: { ids: [number[], number[]]; iris: [number, number]; ball: Shaded; shade: Shaded; sight: Shaded; rim: Shaded; wet: Shaded }[];
  private mouth: Shaded;
  /** the paintings with an open mouth: something to see behind the lips */
  private agape: number[];
  private skirt: Shaded;
  private jaw: number[];
  private drop = strip(2, 2);

  constructor(private m: MaskMeta, bin: ArrayBuffer) {
    const N = m.names.length, pos = new Int16Array(bin, 0, N * ALL * 3), at = (o: number, n: number) => new Uint8Array(bin, o, n);
    let o = pos.byteLength;
    this.at = Float32Array.from(pos, (x) => x / 64);
    const uv = new Uint16Array(bin, o, N * V * 2);
    this.uv = Float32Array.from(uv, (x, i) => x / 16 / m.size[i & 1]);
    o += uv.byteLength;
    this.tint = Float32Array.from(at(o, N * V * 3), (x) => x / 128);
    o += N * V * 3;
    [this.alpha, this.eyeL, this.eyeR, this.lower, this.cheek] = [0, 1, 2, 3, 4].map((i) => Float32Array.from(at(o + i * V, V), (x) => x / 255));
    o += 5 * V;
    this.index = new Uint16Array(bin.slice(o + (o % 2), o + (o % 2) + m.tris * 6));
    this.layer = { n: V, now: this.seen, uv: new Float32Array(V * 2), col: new Float32Array(V * 4), index: new Uint16Array(m.tris * 3), count: 0 };
    // how far each point stands out from the edge of her face
    const z = (v: number) => this.at[v * 3 + 2], edge = m.oval.reduce((n, v) => n + z(v), 0) / m.oval.length, tip = z(4);
    this.deep = Float32Array.from({ length: V }, (_, v) => clamp((edge - z(v)) / (edge - tip), -0.4, 1));
    // the brows, and the skin that goes with them
    const near = (ids: number[]) => Float32Array.from({ length: V }, (_, v) => {
      const d = Math.min(...ids.map((i) => Math.hypot(this.at[i * 3] - this.at[v * 3], (this.at[i * 3 + 1] - this.at[v * 3 + 1]) * 1.15)));
      return step(17, 3, d) * (1 - Math.max(this.eyeL[v], this.eyeR[v]));
    });
    this.brow = [near([70, 63, 105, 66, 107, 55, 65, 52, 53, 46]), near([300, 293, 334, 296, 336, 285, 295, 282, 283, 276])];
    this.eyes = (["L", "R"] as const).map((s) => {
      const ids = m.eyes[s], mid = (this.at[ids[0][0] * 3] + this.at[ids[0][8] * 3]) / 2, i = Math.abs(this.at[468 * 3] - mid) < 25 ? 468 : 473;
      return { ids, iris: [this.at[i * 3], this.at[i * 3 + 1]], ball: strip(9, 5), shade: strip(9, 3), sight: strip(2, 2), rim: strip(9, 3), wet: strip(9, 3) };
    });
    this.mouth = strip(11, 3);
    this.agape = PAINTED.map((_, q) => q).filter((q) => m.up.some((a, i) => this.at[(q * ALL + m.low[i]) * 3 + 1] - this.at[(q * ALL + a) * 3 + 1] > 2.5));
    this.jaw = m.oval.filter((v) => this.at[v * 3 + 1] > 300);
    // the outline runs round; start it at one ear
    const cut = this.jaw.findIndex((v, i) => m.oval.indexOf(v) !== (m.oval.indexOf(this.jaw[(i + this.jaw.length - 1) % this.jaw.length]) + 1) % m.oval.length);
    this.jaw = [...this.jaw.slice(cut), ...this.jaw.slice(0, cut)];
    this.skirt = strip(this.jaw.length, 2);
  }

  /** the blend of the lids, with the ones that are coming down */
  private lids(l: Look, right: boolean) {
    const from = right ? l.lidR : l.lidL, s = clamp(right ? l.shutR : l.shutL), out = from.map((x) => x * (1 - s)), merry = clamp(from[PAINTED.indexOf("laugh")] * 2);
    out[PAINTED.indexOf("content")] += s * (1 - merry);
    out[PAINTED.indexOf("laugh")] += s * merry;
    return out;
  }

  /** Lay her face down. `turned` is how far she is painted turned: 0 facing you, 1 three quarters. */
  draw(p: Painter, l: Look, to: M, turned: 0 | 1, look: number, nod: number, scale: number, tex: number, placed?: (net: Float32Array) => (x: number, y: number, z: number) => [number, number]) {
    const { net, seen, share, m } = this, L = this.lids(l, false), R = this.lids(l, true), N = PAINTED.length;
    const on: number[] = [];
    for (let n = 0; n < N; n++) if (l.top[n] + L[n] + R[n] + l.lips[n] > 0.006) on.push(n);
    net.fill(0);
    for (const n of on) {
      const w = share[n], a = this.at, b = n * ALL * 3, T = l.top[n], P = l.lips[n], A = L[n], B = R[n];
      for (let v = 0; v < V; v++) {
        const el = this.eyeL[v], er = this.eyeR[v], q = this.lower[v] * (1 - el - er), k = (w[v] = el * A + er * B + q * P + (1 - el - er - q) * T);
        net[v * 3] += a[b + v * 3] * k; net[v * 3 + 1] += a[b + v * 3 + 1] * k; net[v * 3 + 2] += a[b + v * 3 + 2] * k;
      }
    }
    const [tx, ty] = m.turn, cx = turned ? 1050 : 363, tuck = Math.min(1, 23 / Math.max(1, net[152 * 3 + 1] - 390));
    /** where a point of the net shows, with her head turned a little further */
    let show = (x: number, y: number, z: number, deep: number): [number, number] => {
      if (turned) z *= 1 - 0.2 * Math.max(0, deep);
      const X = turned ? tx[0] * x + tx[1] * y + tx[2] * z + tx[3] : x;
      let Y = turned ? ty[0] * x + ty[1] * y + ty[2] * z + ty[3] : y;
      // turned, her hair lies close to her chin: a dropping jaw stays in front of it
      if (turned && Y > 390) Y = 390 + (Y - 390) * tuck;
      const d = clamp(1 - ((X - cx) / 104) ** 2) * clamp(1 - ((Y - 300) / 130) ** 2);
      return [X + look * (9 * d + 5 * Math.max(0, deep) * d), Y + nod * (7 * d + 3 * Math.max(0, deep) * d)];
    };
    // on a head that stands in space each point of her face is put where that head has it
    const put = placed?.(net);
    if (put) show = (x, y, z) => put(x, y, z);
    for (let v = 0; v < V; v++) {
      const y = net[v * 3 + 1] - (l.browL * this.brow[0][v] + l.browR * this.brow[1][v]) * 6.5;
      [seen[v * 2], seen[v * 2 + 1]] = show(net[v * 3], y, net[v * 3 + 2], this.deep[v]);
    }

    this.eyes.forEach((e, i) => this.eye(p, e, l, to, turned, tex, show, i ? R : L, i === 1));
    this.inside(p, l, to, tex);

    // the skin, one painting over the other: each covers its share of what is there so far
    const col = this.layer.col, sum = new Float32Array(V);
    const lead = on.reduce((a, b) => (l.lips[b] > l.lips[a] ? b : a), on[0]);
    this.hem(p, to, tex, lead, scale);
    on.forEach((n, first) => {
      const w = share[n], uv = this.uv.subarray(n * V * 2, (n + 1) * V * 2), tint = n * V * 3, pink = l.blush;
      for (let v = 0; v < V; v++) {
        sum[v] += w[v];
        const c = this.cheek[v] * pink;
        col[v * 4] = this.tint[tint + v * 3] * (1 + 0.03 * c); col[v * 4 + 1] = this.tint[tint + v * 3 + 1] * (1 - 0.24 * c); col[v * 4 + 2] = this.tint[tint + v * 3 + 2] * (1 - 0.2 * c);
        col[v * 4 + 3] = this.alpha[v] * (first ? (sum[v] > 0.001 ? w[v] / sum[v] : 0) : 1);
      }
      this.layer.uv = uv as Float32Array;
      let k = 0;
      const I = this.index, J = this.layer.index;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        if (col[a * 4 + 3] + col[b * 4 + 3] + col[c * 4 + 3] < 0.012) continue;
        // the far side of her face, when she is turned, hides behind the near one
        if ((turned || put) && (seen[b * 2] - seen[a * 2]) * (seen[c * 2 + 1] - seen[a * 2 + 1]) - (seen[b * 2 + 1] - seen[a * 2 + 1]) * (seen[c * 2] - seen[a * 2]) > 0 !== this.wise) continue;
        (J[k] = a), (J[k + 1] = b), (J[k + 2] = c), (k += 3);
      }
      this.layer.count = k;
      p.shaded(this.layer, to, tex);
    });

    this.eyes.forEach((e) => this.rims(p, e, to, tex, scale));
    if (l.tear > 0.02) {
      const v = 230, [x, y] = [seen[v * 2], seen[v * 2 + 1] + 6 + l.tear * 30], [ux, uy, w, h] = m.extra.tear, d = this.drop, r = 7;
      this.quad(d, x, y, r, r, [ux, uy, w, h], [1, 1, 1, clamp(l.tear * 3)]);
      p.shaded(d, to, tex);
    }
  }
  /** which way round the triangles go when you see their front */
  private get wise() {
    return (this.turnedWise ??= (() => {
      const a = this.at, I = this.index;
      let s = 0;
      for (let t = 0; t < I.length; t += 3) s += Math.sign((a[I[t + 1] * 3] - a[I[t] * 3]) * (a[I[t + 2] * 3 + 1] - a[I[t] * 3 + 1]) - (a[I[t + 1] * 3 + 1] - a[I[t] * 3 + 1]) * (a[I[t + 2] * 3] - a[I[t] * 3]));
      return s > 0;
    })());
  }
  private turnedWise?: boolean;

  private quad(s: Shaded, x: number, y: number, rx: number, ry: number, [ux, uy, w, h]: number[], c: number[]) {
    const [W, H] = this.m.size;
    for (let i = 0; i < 4; i++) {
      const a = i & 1, b = i >> 1;
      s.now[i * 2] = x + (a ? rx : -rx); s.now[i * 2 + 1] = y + (b ? ry : -ry);
      s.uv[i * 2] = (ux + a * w) / W; s.uv[i * 2 + 1] = (uy + b * h) / H;
      s.col.set(c, i * 4);
    }
  }

  private eye(p: Painter, e: Mask["eyes"][0], l: Look, to: M, turned: number, tex: number, show: (x: number, y: number, z: number, d: number) => [number, number], lids: Float32Array, right: boolean) {
    const { seen, m } = this, [W, H] = m.size, [wx, wy, ww, wh] = m.extra.white, u = (wx + ww / 2) / W, v = (wy + wh / 2) / H;
    const [up, low] = e.ids, tall = Math.max(...up.map((a, i) => seen[low[i] * 2 + 1] - seen[a * 2 + 1]));
    if (tall < 0.8) return;
    // squeezed shut by a laugh or a wink: only the dark between the lashes
    const squeezed = 1 - 0.94 * step(0.35, 0.9, lids[PAINTED.indexOf("laugh")] + (right ? lids[PAINTED.indexOf("wink")] : 0));
    const fill = (s: Shaded, rows: number[], paint: (t: number, i: number) => [number, number, number, number]) => {
      rows.forEach((t, j) => {
        for (let i = 0; i < 9; i++) {
          const k = j * 9 + i, a = up[i], b = low[i];
          s.now[k * 2] = mix(seen[a * 2], seen[b * 2], t); s.now[k * 2 + 1] = mix(seen[a * 2 + 1], seen[b * 2 + 1], t);
          s.uv[k * 2] = u; s.uv[k * 2 + 1] = v;
          s.col.set(paint(t, i), k * 4);
        }
      });
    };
    // the eyeball: round, so it darkens into its corners and up under the lid
    fill(e.ball, [-0.06, 0.18, 0.45, 0.8, 1.06], (t, i) => {
      // eyes that are nearly shut show no white, only the dark between the lashes
      const c = (1 - 0.3 * Math.abs(i / 4 - 1) ** 2.2) * step(0.6, 6, tall) * squeezed, k = 0.12 + 0.88 * c * mix(0.7, 0.97, step(-0.1, 0.42, t)) * mix(1, 0.93, step(0.6, 1, t));
      return [k, k * 0.965 - 0.02, k * 0.94 - 0.03, 1];
    });
    p.shaded(e.ball, to, tex);
    // the iris rides on the ball; the skin around the opening hides what is under the lids
    const drift = (seen[up[0] * 2] + seen[up[8] * 2]) / 2, z = this.net[up[4] * 3 + 2], rest = (this.at[up[0] * 3] + this.at[up[8] * 3]) / 2;
    const [x0] = show(rest, e.iris[1], z, 0.5), [x, y] = show(e.iris[0] + l.gx * 7.4, e.iris[1] + l.gy * 5, z, 0.5), r = m.iris, thin = (turned ? 0.93 : 1) * (1 - 0.1 * Math.abs(l.gx)), size = l.eyes === "dizzy" ? 1.25 : l.eyes ? 1.3 : mix(1, l.pupil, 0.7);
    const art = l.eyes ? m.extra[l.eyes] : m.extra.iris;
    // wide open downwards: the eye doesn't stay up under the lid, it sits in the middle of what is open
    const hi = up[4] * 3 + 1, lo = low[4] * 3 + 1, tall0 = this.at[lo] - this.at[hi], [, y0] = show(rest, (this.at[lo] + this.at[hi]) / 2, z, 0.5);
    const sink = Math.max(0, (seen[up[4] * 2 + 1] + seen[low[4] * 2 + 1]) / 2 - y0) * clamp((tall / tall0 - 1.1) / 0.4) * 0.85;
    this.quad(e.sight, x + (drift - x0), y + sink, r * size * thin, r * size, art, [squeezed, squeezed, squeezed, 1]);
    p.shaded(e.sight, to, tex);
    // the lid throws its shadow on both
    const dark = 0.5 + 0.2 * clamp(lids[PAINTED.indexOf("sleepy")] + lids[PAINTED.indexOf("smug")]);
    fill(e.shade, [0, Math.min(0.5, 3.2 / tall), Math.min(1, 9 / tall)], (t) => [...WARM, t === 0 ? dark : t < Math.min(1, 9 / tall) ? dark * 0.5 : 0]);
    p.shaded(e.shade, to, tex);
  }

  /** The edges of the lids, soft: the dark line her upper lashes grow from, and the wet rim of the lower lid. */
  private rims(p: Painter, e: Mask["eyes"][0], to: M, tex: number, scale: number) {
    const { seen, m } = this, [W, H] = m.size, [wx, wy, ww, wh] = m.extra.white, u = (wx + ww / 2) / W, v = (wy + wh / 2) / H, [up, low] = e.ids;
    const tall = Math.max(...up.map((a, i) => seen[low[i] * 2 + 1] - seen[a * 2 + 1])), px = 0.7 / Math.max(0.05, scale);
    const line = (s: Shaded, ids: number[], over: number, under: number, c: [number, number, number], a: (i: number) => number) => {
      for (let i = 0; i < 9; i++) {
        const x = seen[ids[i] * 2], y = seen[ids[i] * 2 + 1], n = ids[Math.min(8, i + 1)], o = ids[Math.max(0, i - 1)], dx = seen[n * 2] - seen[o * 2], dy = seen[n * 2 + 1] - seen[o * 2 + 1], d = Math.hypot(dx, dy) || 1, k = dx < 0 ? -1 : 1;
        [-over, 0, under].forEach((w, j) => {
          const q = j * 9 + i;
          s.now[q * 2] = x - ((dy * k) / d) * w; s.now[q * 2 + 1] = y + ((dx * k) / d) * w;
          s.uv[q * 2] = u; s.uv[q * 2 + 1] = v;
          s.col.set([...c, j === 1 ? a(i) : 0], q * 4);
        });
      }
      p.shaded(s, to, tex);
    };
    const open = step(1.5, 9, tall);
    line(e.wet, low, px + 0.5, px + 0.7, [0.72, 0.47, 0.4], (i) => 0.75 * open * step(0, 2, i) * step(8, 6.5, i));
    line(e.rim, up, px + 0.9, px + 0.9, [0.11, 0.06, 0.05], (i) => 0.92 * step(-0.6, 1.5, i) * step(8.6, 6.5, i));
  }

  /** Inside her mouth: dark, and the teeth and tongue of the open mouths. They keep their size: more of them shows as it opens. */
  private inside(p: Painter, l: Look, to: M, tex: number) {
    const { seen, m, mouth: s } = this, { up, low } = m, [W, H] = m.size, [wx, wy, ww, wh] = m.extra.white, n = up.length;
    const lay = (uvs: ((i: number, t: number) => [number, number]) | null, c: number[]) => {
      [-0.04, 0.5, 1.04].forEach((t, j) => {
        for (let i = 0; i < n; i++) {
          const k = j * n + i, a = up[i], b = low[i];
          s.now[k * 2] = mix(seen[a * 2], seen[b * 2], t); s.now[k * 2 + 1] = mix(seen[a * 2 + 1], seen[b * 2 + 1], t);
          const [u, v] = uvs ? uvs(i, clamp(t)) : [(wx + ww / 2) / W, (wy + wh / 2) / H];
          s.uv[k * 2] = u; s.uv[k * 2 + 1] = v;
          s.col.set(c, k * 4);
        }
      });
      p.shaded(s, to, tex);
    };
    lay(null, [0.16, 0.06, 0.055, 1]);
    let sum = 0;
    for (const q of this.agape) {
      // one row of teeth, not two half seen: the painting that has most to say wins quickly
      const w = l.lips[q] ** 3;
      if (l.lips[q] < 0.03) continue;
      sum += w;
      const base = q * ALL * 3, uv = q * V * 2, own = up.map((a, i) => Math.abs(this.at[base + low[i] * 3 + 1] - this.at[base + a * 3 + 1])), f = this.tint[(q * V + 4) * 3];
      lay((i, t) => {
        const a = up[i], b = low[i], now = seen[b * 2 + 1] - seen[a * 2 + 1], far = t * Math.min(1, now / Math.max(1.5, own[i]));
        return [mix(this.uv[uv + a * 2], this.uv[uv + b * 2], far), mix(this.uv[uv + a * 2 + 1], this.uv[uv + b * 2 + 1], far)];
      }, [f, f, f, w / sum]);
    }
  }

  /** A soft edge along her jaw, where the net ends over her neck. */
  private hem(p: Painter, to: M, tex: number, n: number, scale: number) {
    const s = this.skirt, J = this.jaw, { seen } = this, out = 1.3 / Math.max(0.05, scale), t = n * V * 3, uv = n * V * 2;
    let x0 = 0, y0 = 0;
    for (const v of J) (x0 += seen[v * 2] / J.length), (y0 += seen[v * 2 + 1] / J.length);
    J.forEach((v, i) => {
      const x = seen[v * 2], y = seen[v * 2 + 1], dx = x - x0, dy = y - (y0 - 60), d = Math.hypot(dx, dy) || 1;
      for (const j of [0, 1]) {
        const k = j * J.length + i;
        s.now[k * 2] = x + (j ? (dx / d) * out : 0); s.now[k * 2 + 1] = y + (j ? (dy / d) * out : 0);
        s.uv[k * 2] = this.uv[uv + v * 2]; s.uv[k * 2 + 1] = this.uv[uv + v * 2 + 1];
        s.col.set([this.tint[t + v * 3], this.tint[t + v * 3 + 1], this.tint[t + v * 3 + 2], j ? 0 : this.alpha[v]], k * 4);
      }
    });
    p.shaded(s, to, tex);
  }
}
