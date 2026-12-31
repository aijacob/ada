/**
 * Her hands: a real one, with sixteen joints, bent and lit fresh for every picture. The form is the
 * right hand of the MakeHuman body (CC0), the left is its mirror image. A hand is a set of angles,
 * three for each finger, so it opens, points and closes round things the way fingers do: not all at
 * once, never quite still, and trailing behind when the arm moves.
 */
import { clamp, mix, step, type M, type Painter, type Shaded } from "./gl";

export interface HandMeta { points: number; tris: number; /** the first points and the last triangles are a simpler hand, for when she is small */ light: [points: number, tris: number]; joints: V3[]; axes: V3[]; spread: V3[] }
export type V3 = [number, number, number];

/**
 * For each finger from the thumb: how far its first joint bends, how far the others do, and how far it
 * leans toward the thumb. Leaning 0, the fingers lie side by side: hands are rarely spread. The thumb
 * leans the other way: 0 stands off from the hand, 25 lies along it.
 */
export type Fingers = readonly (readonly [number, number, number])[];
export const HANDS = {
  /** hanging, doing nothing: each finger a little more curled than the one before */
  loose: [[2, 14, 23], [13, 20, 0], [17, 25, 0], [21, 29, 0], [25, 32, 0]],
  /** open to somebody: talking, showing, offering */
  easy: [[-6, 14, 13], [9, 17, 2], [14, 21, 0], [19, 25, -1], [23, 29, -2]],
  open: [[-14, 2, -4], [1, 8, 6], [2, 9, 1], [4, 10, -4], [7, 12, -10]],
  flat: [[-2, 8, 24], [2, 6, 0], [3, 7, 0], [4, 7, 0], [6, 8, 0]],
  fist: [[40, 52, -20], [78, 96, 0], [82, 98, 0], [84, 96, 0], [82, 92, 0]],
  point: [[36, 48, -18], [3, 8, 0], [66, 90, 0], [76, 92, 0], [78, 90, 0]],
  thumb: [[-18, -4, -30], [76, 94, 0], [80, 96, 0], [82, 95, 0], [80, 92, 0]],
  /** thumb and forefinger meeting: something exact, or "okay" */
  pinch: [[36, 48, 4], [54, 60, 2], [38, 40, 0], [32, 36, -1], [26, 32, -3]],
  okay: [[36, 50, 4], [56, 62, 2], [14, 18, 2], [6, 14, -2], [2, 12, -7]],
  two: [[42, 52, -18], [1, 6, 13], [1, 6, -8], [78, 92, 0], [80, 90, 0]],
  three: [[42, 52, -18], [1, 6, 11], [1, 6, 0], [3, 8, -10], [80, 90, 0]],
  /** round a cup, a phone, the neck of a ukulele */
  hold: [[38, 18, 8], [34, 46, 2], [38, 50, 0], [42, 52, 0], [46, 54, 0]],
  /** round something thin: a pen, a strap, the edge of a book */
  grip: [[30, 20, 0], [54, 64, 0], [58, 68, 0], [62, 70, 0], [64, 70, 0]],
} satisfies Record<string, Fingers>;
/** what brings the fingers of the model side by side */
const CLOSE = [0, -6.5, 0, 5.5, 11];
export type HandShape = keyof typeof HANDS;
/** One of the shapes, or some of several. */
export type HandLike = HandShape | Partial<Record<HandShape, number>> | Fingers;
/** A shape with one finger moved: 0 the thumb, 4 the little one. For keys, buttons and strings. */
export const moved = (n: HandShape, ...by: [finger: number, first: number, others: number, lean?: number][]): Fingers =>
  HANDS[n].map((f, i) => {
    const m = by.find((b) => b[0] === i), out: [number, number, number] = m ? [f[0] + m[1], f[1] + m[2], f[2] + (m[3] ?? 0)] : [f[0], f[1], f[2]];
    // no finger moves quite alone: the ones beside it come along a little, the ring finger most of all
    if (i) for (const b of by) if (b[0] && Math.abs(b[0] - i) === 1) (out[0] += b[1] * PULL[i]), (out[1] += b[2] * PULL[i]);
    return out;
  });
const PULL = [0, 0.08, 0.16, 0.26, 0.2];
export function fingersOf(h: HandLike, out: Float32Array = new Float32Array(15)): Float32Array {
  out.fill(0);
  const add = (n: HandShape, w: number) => HANDS[n].forEach((f, i) => f.forEach((a, k) => (out[i * 3 + k] += a * w)));
  if (typeof h === "string") return add(h, 1), out;
  if (Array.isArray(h)) return (h as Fingers).forEach((f, i) => f.forEach((a, k) => (out[i * 3 + k] = a))), out;
  const all = Object.entries(h as Partial<Record<HandShape, number>>) as [HandShape, number][], sum = all.reduce((n, [, w]) => n + w, 0) || 1;
  for (const [n, w] of all) add(n, w / sum);
  return out;
}

/** Which way a hand lies: along the fingers, out of the palm, toward the thumb. x to the right, y down, z toward you. */
export interface Lie { along: V3; palm: V3; thumb: V3 }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/**
 * From the forearm. `roll` turns it about itself: at 0 the palm is where it falls when the arm swings up
 * from the side (behind her while it hangs, down when it points at you, toward you when it is raised),
 * 90 has the thumb on top, 180 the palm. `bend` folds the wrist toward the palm, `turn` turns it on the
 * screen, `droop` lets it hang toward the little finger.
 */
export function lieOf(arm: V3, roll: number, bend: number, turn: number, right: boolean, droop = 0): Lie {
  const f = unit(arm), c = Math.max(-0.96, f[2]), v: V3 = [-f[1], f[0], 0], y: V3 = [0, 1, 0], vy = cross(v, y), vvy = cross(v, vy);
  const p0: V3 = [y[0] + vy[0] + vvy[0] / (1 + c), y[1] + vy[1] + vvy[1] / (1 + c), y[2] + vy[2] + vvy[2] / (1 + c)], q = cross(f, p0), s = right ? -1 : 1, r = (roll * Math.PI) / 180, b = (bend * Math.PI) / 180, t = (turn * Math.PI) / 180;
  const p: V3 = [0, 1, 2].map((i) => p0[i] * Math.cos(r) + q[i] * s * Math.sin(r)) as V3;
  const spin = (a: V3): V3 => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t), a[2]];
  const along = spin(unit([0, 1, 2].map((i) => f[i] * Math.cos(b) + p[i] * Math.sin(b)) as V3)), palm = spin(unit([0, 1, 2].map((i) => p[i] * Math.cos(b) - f[i] * Math.sin(b)) as V3)), th = cross(palm, along);
  if (droop) {
    const d = ((droop * Math.PI) / 180) * (right ? -1 : 1), c1 = Math.cos(d), s1 = Math.sin(d), a1 = along.map((x, i) => x * c1 + th[i] * s1) as V3, t1 = th.map((x, i) => x * c1 - along[i] * s1) as V3;
    return { along: a1, palm, thumb: right ? t1 : [-t1[0], -t1[1], -t1[2]] };
  }
  return { along, palm, thumb: right ? th : [-th[0], -th[1], -th[2]] };
}

/** The hand on the far side of her, seen from the side: its palm to her leg while the arm hangs, downward when it comes forward. */
export function farLie(arm: V3, bend: number, turn: number): Lie {
  const t = (turn * Math.PI) / 180, b = (bend * Math.PI) / 180, f = unit([arm[0] * Math.cos(t) - arm[1] * Math.sin(t), arm[0] * Math.sin(t) + arm[1] * Math.cos(t), 0]), k = step(0.2, 0.95, 1 - f[1]), p = unit([-f[1] * k, f[0] * k, 1 - k + 0.15]);
  const along = unit([0, 1, 2].map((i) => f[i] * Math.cos(b) + p[i] * Math.sin(b)) as V3), palm = unit([0, 1, 2].map((i) => p[i] * Math.cos(b) - f[i] * Math.sin(b)) as V3), th = cross(palm, along);
  return { along, palm, thumb: [-th[0], -th[1], -th[2]] };
}

/** her skin on the painting: in the shade, in the light, and where the light falls straight on it */
const SHADE: V3 = [132, 76, 54], SKIN: V3 = [211, 146, 112], LIGHT: V3 = [236, 178, 140], NAIL: V3 = [236, 176, 158];
const SUN = unit([-0.42, -0.62, 0.66]);

/** The form itself, shared by both hands. */
export class HandForm {
  readonly rest: Float32Array;
  readonly joints: V3[];
  readonly who: Uint8Array;
  readonly how: Float32Array;
  readonly air: Float32Array;
  readonly nail: Float32Array;
  readonly tris: Uint16Array;
  readonly fewer: Uint16Array;
  /** the points that belong to the thumb: it lies in front of what the fingers hold from behind */
  readonly thumb: Uint8Array;
  // scratch
  readonly m = new Float32Array(16 * 12);
  readonly at: Float32Array;
  readonly n: Float32Array;
  readonly out: Shaded;
  readonly front: Uint16Array;
  readonly deep: Uint16Array;
  readonly count = new Uint32Array(257);
  constructor(readonly meta: HandMeta, bin: ArrayBuffer, readonly uv: [number, number], readonly skin: V3[] = [SHADE, SKIN, LIGHT]) {
    const N = meta.points, u = (o: number, n: number) => new Uint8Array(bin, o, n);
    this.rest = Float32Array.from(new Int16Array(bin, 0, N * 3), (x) => x / 8192);
    // her wrists are a little stronger than the model's, and fill the cuff
    for (let i = 0; i < N; i++) {
      const x = this.rest[i * 3], w = (1 + 0.3 * step(0.2, -0.04, x)) * (1 - 0.42 * step(-0.04, -0.26, x));
      // the forearm behind them stays inside the sleeve
      if (x < -0.05) this.rest[i * 3] = -0.05 + (x + 0.05) * 0.3;
      this.rest[i * 3 + 1] *= w;
      this.rest[i * 3 + 2] *= w;
    }
    // and her hands are slimmer, the fingers a little longer, as they are painted
    const slim = (v: V3): V3 => [v[0] > 0.46 ? 0.46 + (v[0] - 0.46) * 1.14 : v[0], v[1], v[2] * (1 - 0.1 * step(0.1, 0.4, v[0]))];
    for (let i = 0; i < N; i++) this.rest.set(slim([this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2]]), i * 3);
    this.joints = meta.joints.map(slim);
    this.who = u(N * 6, N * 3).slice();
    this.how = Float32Array.from(u(N * 9, N * 3), (x) => x / 255);
    this.air = Float32Array.from(u(N * 12, N), (x) => x / 255);
    this.nail = Float32Array.from(u(N * 13, N), (x) => x / 255);
    const o = N * 14 + ((N * 14) % 2);
    const all = new Uint16Array(bin.slice(o, o + meta.tris * 6)), up = (v: number) => this.rest[v * 3] < -0.085;
    this.tris = Uint16Array.from(Array.from({ length: meta.tris }, (_, t) => t).filter((t) => !(up(all[t * 3]) && up(all[t * 3 + 1]) && up(all[t * 3 + 2]))).flatMap((t) => [all[t * 3], all[t * 3 + 1], all[t * 3 + 2]]));
    this.fewer = new Uint16Array(bin.slice(o + meta.tris * 6, o + (meta.tris + meta.light[1]) * 6));
    this.thumb = Uint8Array.from({ length: N }, (_, i) => ([0, 1, 2].reduce((n, k) => n + (this.who[i * 3 + k] === 2 || this.who[i * 3 + k] === 3 ? this.how[i * 3 + k] : 0), 0) > 0.55 ? 1 : 0));
    // softer, fuller fingers, as she is painted: every point a little further out from its bone
    for (let i = 0; i < N; i++) {
      let j = 0;
      for (let k = 0; k < 3; k++) if (this.how[i * 3 + k] > 0.5) j = this.who[i * 3 + k];
      if (!j) continue;
      const a = this.joints[j], last = j % 3 === 0, b = last ? this.joints[j - 1] : this.joints[j + 1], d = unit([0, 1, 2].map((c) => (last ? a[c] - b[c] : b[c] - a[c])) as V3), t = [0, 1, 2].reduce((n, c) => n + (this.rest[i * 3 + c] - a[c]) * d[c], 0);
      for (let c = 0; c < 3; c++) {
        const m = a[c] + d[c] * t;
        this.rest[i * 3 + c] = m + (this.rest[i * 3 + c] - m) * 1.16;
      }
    }
    this.at = new Float32Array(N * 3);
    this.n = new Float32Array(N * 3);
    this.out = { n: N, now: new Float32Array(N * 2), uv: new Float32Array(N * 2).map((_, i) => uv[i & 1]), col: new Float32Array(N * 4).fill(1), index: new Uint16Array(meta.tris * 3), count: 0 };
    this.front = new Uint16Array(meta.tris);
    this.deep = new Uint16Array(meta.tris);
  }
}

export class Hand {
  /** the angles of her fingers now, and how fast they change */
  readonly now: Float32Array = fingersOf("loose");
  private v: Float32Array = new Float32Array(15);
  private to: Float32Array = fingersOf("loose");
  private t = Math.random() * 50;
  private drag = 0;
  constructor(private form: HandForm, readonly right: boolean) {}

  /**
   * Fingers going toward a shape. The forefinger starts, the little one comes last, and each is a
   * little loose in its joints. `sweep` is how fast the hand moves toward its palm: fingers trail.
   * `curl`: the weight of a resting hand's own fingers opens or closes it, as it lies.
   */
  ease(shape: HandLike, dt: number, sweep = 0, stiff = 120, curl = 1) {
    this.t += dt;
    fingersOf(shape, this.to);
    if (curl !== 1) for (let i = 1; i < 5; i++) (this.to[i * 3] *= curl), (this.to[i * 3 + 1] *= curl);
    this.drag += (clamp(sweep, -1, 1) - this.drag) * (1 - Math.exp(-dt / 0.07));
    for (let left = dt; left > 0; left -= 0.016) {
      const h = Math.min(0.016, left);
      for (let i = 0; i < 5; i++)
        for (let k = 0; k < 3; k++) {
          const j = i * 3 + k, st = stiff * LATE[i] * (k === 1 ? 0.8 : 1);
          // alive: every finger wanders a degree or two on its own
          const alive = k === 2 ? 0 : (Math.sin(this.t * (0.7 + i * 0.13) + i * 2.1 + k) + 0.6 * Math.sin(this.t * (1.9 - i * 0.17) + i * 4.7)) * (i ? 1.7 : 1.1);
          const goal = this.to[j] + alive - (k === 2 ? 0 : this.drag * (i ? 15 - 2 * k : 5));
          this.v[j] += ((goal - this.now[j]) * st - this.v[j] * 2 * Math.sqrt(st) * 0.8) * h;
          this.now[j] += this.v[j] * h;
        }
    }
  }

  /** Bend it, light it, and lay it down with its wrist at `at`. `size` is its length on the painting. */
  draw(p: Painter, to: M, at: [number, number], lie: Lie, size: number, tex: number, light = 1, thumbOnly = false) {
    const f = this.form, { m, rest, who, how, at: X, n: Nn, out, front, deep } = f, { axes: A, spread: S } = f.meta, J = f.joints, small = Math.hypot(to[0], to[1]) * size < SMALL, tris = small ? f.fewer : f.tris, N = (out.n = small ? f.meta.light[0] : f.meta.points);
    // the joints, each turning everything beyond it
    m.set([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    for (let j = 1; j < 16; j++) {
      const i = Math.floor((j - 1) / 3), k = (j - 1) % 3, parent = k ? j - 1 : 0, bend = k ? this.now[i * 3 + 1] * (k === 1 ? 1 : i ? 0.66 : 0.8) : this.now[i * 3];
      let R = about(A[j], bend);
      if (!k) R = times(about(S[j], (this.now[i * 3 + 2] + CLOSE[i]) * (i ? -1 : 1)), R);
      const q = J[j], o = parent * 12, d = j * 12;
      const t0 = q[0] - (R[0] * q[0] + R[1] * q[1] + R[2] * q[2]), t1 = q[1] - (R[3] * q[0] + R[4] * q[1] + R[5] * q[2]), t2 = q[2] - (R[6] * q[0] + R[7] * q[1] + R[8] * q[2]);
      for (let r = 0; r < 3; r++) {
        const a = m[o + r * 3], b = m[o + r * 3 + 1], c = m[o + r * 3 + 2];
        for (let e = 0; e < 3; e++) m[d + r * 3 + e] = a * R[e] + b * R[3 + e] + c * R[6 + e];
        m[d + 9 + r] = a * t0 + b * t1 + c * t2 + m[o + 9 + r];
      }
    }
    // the skin, seen from where you are: x right, y down, z toward you
    const { along: D, palm: P, thumb: T } = lie;
    for (let i = 0; i < N; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      let a = 0, b = 0, c = 0;
      for (let k = 0; k < 3; k++) {
        const w = how[i * 3 + k];
        if (!w) continue;
        const o = who[i * 3 + k] * 12;
        a += w * (m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 9]);
        b += w * (m[o + 3] * x + m[o + 4] * y + m[o + 5] * z + m[o + 10]);
        c += w * (m[o + 6] * x + m[o + 7] * y + m[o + 8] * z + m[o + 11]);
      }
      X[i * 3] = (a * D[0] + b * P[0] + c * T[0]) * size; X[i * 3 + 1] = (a * D[1] + b * P[1] + c * T[1]) * size; X[i * 3 + 2] = (a * D[2] + b * P[2] + c * T[2]) * size;
      out.now[i * 2] = at[0] + X[i * 3]; out.now[i * 2 + 1] = at[1] + X[i * 3 + 1];
    }
    // which side of every bit of it shows, and how it lies to the light
    Nn.fill(0);
    const s = this.right ? 1 : -1;
    let shown = 0, lo = Infinity, hi = -Infinity;
    for (let t = 0; t < tris.length; t += 3) {
      if (thumbOnly && !f.thumb[tris[t]]) continue;
      const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
      const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
      const nx = (uy * vz - uz * vy) * s, ny = (uz * vx - ux * vz) * s, nz = (ux * vy - uy * vx) * s;
      for (const q of [a, b, c]) (Nn[q] += nx), (Nn[q + 1] += ny), (Nn[q + 2] += nz);
      if (nz <= 0) continue;
      const z = X[a + 2] + X[b + 2] + X[c + 2];
      front[shown++] = t / 3;
      if (z < lo) lo = z;
      if (z > hi) hi = z;
    }
    if (!shown) return;
    const col = out.col, { air, nail } = f;
    for (let i = 0; i < N; i++) {
      const l = Math.hypot(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]) || 1, nx = Nn[i * 3] / l, ny = Nn[i * 3 + 1] / l, nz = Nn[i * 3 + 2] / l;
      const k = clamp((nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) * 0.56 + 0.48, 0, 1.05), rim = 1 - 0.27 * Math.pow(1 - clamp(nz), 2.2), a = 1 - air[i];
      for (let c = 0; c < 3; c++) {
        let v = k < 0.58 ? mix(f.skin[0][c], f.skin[1][c], k / 0.58) : mix(f.skin[1][c], f.skin[2][c], (k - 0.58) / 0.47);
        if (nail[i] > 0.01) v = mix(v, NAIL[c] * (0.72 + 0.32 * k), nail[i] * 0.55);
        // between the fingers the light is warmer as it gets less
        col[i * 4 + c] = (v / 255) * rim * (1 - a * (c ? 0.36 + c * 0.04 : 0.24)) * light;
      }
    }
    // what is nearer goes over what is further away
    const bins = 256, count = f.count, scale = (bins - 1) / (hi - lo || 1);
    count.fill(0);
    const depth = (t: number) => Math.floor((X[tris[t * 3] * 3 + 2] + X[tris[t * 3 + 1] * 3 + 2] + X[tris[t * 3 + 2] * 3 + 2] - lo) * scale);
    for (let i = 0; i < shown; i++) count[(deep[i] = depth(front[i])) + 1]++;
    for (let i = 1; i <= bins; i++) count[i] += count[i - 1];
    for (let i = 0; i < shown; i++) {
      const o = count[deep[i]]++ * 3, t = front[i] * 3;
      (out.index[o] = tris[t]), (out.index[o + 1] = tris[t + 1]), (out.index[o + 2] = tris[t + 2]);
    }
    out.count = shown * 3;
    p.shaded(out, to, tex);
  }
}
/** The dark of an open sleeve, square to the arm: a line when it hangs, round when it points at you. */
export function cuff(form: HandForm): (p: Painter, to: M, at: [number, number], arm: V3, tex: number, light: number) => void {
  const n = 17, s: Shaded = { n, now: new Float32Array(n * 2), uv: new Float32Array(n * 2).map((_, i) => form.uv[i & 1]), col: new Float32Array(n * 4), index: new Uint16Array([...Array(16)].flatMap((_, i) => [0, 1 + i, 1 + ((i + 1) % 16)])), count: 48 };
  return (p, to, at, arm, tex, light) => {
    const d = Math.hypot(arm[0], arm[1]) || 1, ux = arm[0] / d, uy = arm[1] / d, deep = 5 + 7 * Math.abs(arm[2]), wide = 20.5 - 4.5 * step(0.4, 0.9, Math.abs(arm[2]));
    for (let i = 0; i < n; i++) {
      const a = (i / 16) * 2 * Math.PI, across = i ? Math.cos(a) * wide : 0, along = i ? Math.sin(a) * deep : 0;
      s.now[i * 2] = at[0] - uy * across + ux * (along - 4); s.now[i * 2 + 1] = at[1] + ux * across + uy * (along - 4);
      s.col.set([0.085 * light, 0.07 * light, 0.075 * light, 1], i * 4);
    }
    p.shaded(s, to, tex);
  };
}
/** under this many pixels from wrist to fingertip, the simpler hand looks the same */
const SMALL = 52;
/** how soon each finger follows, from the thumb to the little one */
const LATE = [0.9, 1.1, 0.95, 0.8, 0.68];
/** turning about a line through nothing, by degrees */
function about([x, y, z]: V3, deg: number): number[] {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
const times = (a: number[], b: number[]) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
