/**
 * How they act: from one clear pose to the next, and then a moment of holding still, the way people in
 * animated films move. The whole body goes along: weight goes onto a leg, a foot steps, the back leans,
 * the head tilts against it. What is heavy starts first and what hangs from it comes later; hands travel
 * in arcs with the elbows by the ribs, and arrive last.
 */
import { clamp, mix, step } from "./gl";
import type { HandLike } from "./fingers";
import type { P } from "./build";
import type { Her, Pose } from "./her";
import type { Moment } from "./moves";

/** Where a hand is: a point on ADA's painting, as if it were the right one (on your left); the other mirrors it. */
export interface Held {
  at: P;
  /** 0: elbow out to the side; 1: elbow by the ribs, the forearm coming toward you */
  close?: number;
  /** 0: as it hangs; 60: thumb on top; 150: palm up; -30: palm toward you when the arm is up */
  roll?: number;
  bend?: number;
  turn?: number;
  shape?: HandLike;
}
export interface Key extends Partial<Omit<Pose, "s1" | "e1" | "h1" | "s2" | "e2" | "h2">> {
  yaw?: number;
  /** the right hand (on your left), the left hand. Left out: hanging */
  r?: Held;
  l?: Held;
}
/** One after the other: how long it takes to get there, how long it stays, the pose, and what goes on meanwhile. */
export type Score = [go: number, hold: number, key: Key, live?: (t: number) => Key][];

const HANG: Held = { at: [215, 827], close: 0, roll: 0, bend: 0, turn: 0 }, PI = Math.PI, S = Math.sin;
/** the same pose, the other way round */
const MIRROR = new Set(["lean", "tilt", "look", "hip", "yaw", "sho", "pel", "n1", "n2", "x1", "x2", "i1", "i2", "g1", "g2"]);
export function other(k: Key): Key {
  const out: Record<string, unknown> = {};
  for (const [n, v] of Object.entries(k)) {
    if (n === "r") out.l = v;
    else if (n === "l") out.r = v;
    else {
      const m = n.replace(/[12]$/, (d) => (d === "1" ? "2" : "1"));
      out[m] = MIRROR.has(n) ? -(v as number) : v;
    }
  }
  return out as Key;
}

/** when each part sets off, as a share of the way: the head knows first, the hands arrive last */
const LATE: Record<string, number> = { look: 0, tilt: 0.02, nod: 0, yaw: 0, hip: 0, low: 0, x1: 0, x2: 0, pel: 0.03, lean: 0.05, sho: 0.09, shrug: 0.07, rx: 0.1, ry: 0.1, lx: 0.12, ly: 0.12, rc: 0.08, lc: 0.1, rr: 0.16, lr: 0.18, rb: 0.2, lb: 0.22, rt: 0.2, lt: 0.22 };
/** softly away, softly there, a hair too far and back */
export function glide(t: number, far = 0.045): number {
  const m = (x: number) => x * x * x * (10 - 15 * x + 6 * x * x);
  return t <= 0 ? 0 : t >= 1 ? 1 : t < 0.74 ? m(t / 0.74) * (1 + far) : 1 + far * (1 - m((t - 0.74) / 0.26));
}
type Flat = Record<string, number>;
const flat = (k: Key): Flat => {
  const out: Flat = {};
  for (const [n, v] of Object.entries(k)) if (typeof v === "number") out[n] = v;
  for (const [n, h] of [["r", k.r ?? HANG], ["l", k.l ?? HANG]] as const) Object.assign(out, { [n + "x"]: h.at[0], [n + "y"]: h.at[1], [n + "c"]: h.close ?? 0, [n + "r"]: h.roll ?? 0, [n + "b"]: h.bend ?? 0, [n + "t"]: h.turn ?? 0 });
  return out;
};

/* ---------------- how they stand about ---------------- */

const easy: Key = { hip: 13, lean: -1.8, tilt: 2.4, sho: 2.6, pel: -3.6, low: 2, x1: -9, i1: -5, j1: 3, g1: -4, r: { at: [207, 826], roll: 4 }, l: { at: [219, 827] } };
const STAND: [Key, number][] = [
  [easy, 3], [other(easy), 3],
  // both feet, hands held together in front
  [{ hip: 4, lean: -0.6, tilt: -2.4, look: 0.12, low: 1, r: { at: [333, 748], close: 0.55, roll: 34, bend: 26, shape: "loose" }, l: { at: [349, 756], close: 0.55, roll: 34, bend: 26, shape: "loose" } }, 2],
  // a hand on her hip
  [{ hip: 17, lean: -2.6, tilt: 3.6, sho: 4.5, pel: -5.4, low: 3, x1: -15, i1: -8, j1: 4, g1: -6, r: { at: [262, 742], close: 0, roll: 0, turn: -8, shape: "grip" }, l: { at: [221, 826] } }, 1.4],
  [other({ hip: 17, lean: -2.6, tilt: 3.6, sho: 4.5, pel: -5.4, low: 3, x1: -15, i1: -8, j1: 4, g1: -6, r: { at: [262, 742], close: 0, roll: 0, turn: -8, shape: "grip" }, l: { at: [221, 826] } }), 1.4],
  // holding her own arm
  [{ hip: -9, lean: 1.4, tilt: -3.4, sho: -1.6, pel: 2.6, x2: 7, i2: 4, g2: 4, r: { at: [420, 706], close: 0.1, roll: 46, bend: 14, shape: "hold" }, l: { at: [222, 827], roll: 6 } }, 1],
];

/* ---------------- hands that talk ---------------- */

/** What hands say while somebody speaks: offering, framing, making a point. Most of it low, in front of the body. */
const TALK: [Key, weight: number, lively: number][] = [
  // here you are: an open palm, one hand or both
  [{ hip: 8, lean: -1.4, tilt: 3, sho: 1.6, r: { at: [258, 704], close: 0.92, roll: 112, bend: -4, shape: "easy" }, l: { at: [222, 827] } }, 3, 0.4],
  [{ low: 2, tilt: -2.2, nod: 0.3, r: { at: [262, 700], close: 0.9, roll: 104, bend: -4, shape: "easy" }, l: { at: [268, 708], close: 0.9, roll: 104, bend: -4, shape: "easy" } }, 2.4, 0.5],
  // about this big: the palms toward each other
  [{ low: 3, lean: 0.8, tilt: 2, nod: 0.5, r: { at: [288, 688], close: 0.85, roll: 62, bend: 6, shape: "easy" }, l: { at: [294, 692], close: 0.85, roll: 62, bend: 6, shape: "easy" } }, 2.2, 0.5],
  // me
  [{ hip: -6, lean: 1.6, tilt: -4, sho: -1.4, r: { at: [326, 612], close: 0.35, roll: 58, bend: 20, shape: "flat" }, l: { at: [220, 827] } }, 1.1, 0.4],
  // exactly
  [{ hip: 6, lean: -1.2, tilt: 3.4, nod: 0.4, r: { at: [252, 622], close: 1, roll: 22, bend: 6, shape: "pinch" }, l: { at: [220, 827] } }, 1.4, 0.5],
  // one thing
  [{ hip: 7, lean: -1.6, tilt: 3, r: { at: [224, 566], close: 1, roll: -14, bend: 0, shape: "point" }, l: { at: [272, 712], close: 0.8, roll: 60, bend: 10, shape: "loose" } }, 0.7, 0.7],
  // and all that: both hands go outward
  [{ low: 1, lean: 0.6, tilt: -3, shrug: 0.16, r: { at: [196, 688], close: 0.9, roll: 116, bend: -6, shape: "open" }, l: { at: [200, 692], close: 0.9, roll: 116, bend: -6, shape: "open" } }, 1.3, 0.75],
  // hands come together, thinking of the next word
  [{ hip: 3, tilt: 2, look: 0.1, r: { at: [330, 726], close: 0.6, roll: 38, bend: 24, shape: "loose" }, l: { at: [346, 734], close: 0.6, roll: 38, bend: 24, shape: "loose" } }, 2, 0.2],
  [easy, 1.6, 0], [other(easy), 1.6, 0],
];

const pick = <T,>(list: T[], weight: (x: T) => number): T => {
  let n = Math.random() * list.reduce((a, x) => a + Math.max(0, weight(x)), 0);
  for (const x of list) if ((n -= Math.max(0, weight(x))) <= 0) return x;
  return list[list.length - 1];
};
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Acting {
  private from: Flat = flat(easy);
  private to: Flat = flat(easy);
  private at = 0;
  private long = 0.01;
  private next = 0;
  private key: Key = easy;
  private was: Key = easy;
  private t = Math.random() * 40;
  private what = "";
  private beat = 0;
  private vbeat = 0;
  private live: ((t: number) => Key) | null = null;
  /** where in a score she is */
  private place = { name: "", i: 0, mirrored: false };

  constructor(private her: Her) {}

  /** How everything is at this moment, on its way from one pose to the next. */
  private now(): Flat {
    const u = (this.t - this.at) / this.long, out: Flat = {};
    for (const k of new Set([...Object.keys(this.from), ...Object.keys(this.to)])) {
      const a = this.from[k] ?? 0, b = this.to[k] ?? 0, d = LATE[k] ?? 0.05, q = clamp((u - d) / (1 - 0.22));
      out[k] = a + (b - a) * glide(q, k === "low" || k[0] === "x" ? 0 : 0.045);
    }
    if (u > 0 && u < 1.2) {
      // hands travel in arcs, away from the body
      for (const h of ["r", "l"]) {
        const dx = this.to[h + "x"] - this.from[h + "x"], dy = this.to[h + "y"] - this.from[h + "y"], far = Math.hypot(dx, dy), q = clamp((u - LATE[h + "x"]) / 0.78);
        if (far > 20) out[h + "x"] -= S(PI * q) * far * 0.13 * Math.min(1, Math.abs(dy) / far + 0.25);
      }
      // a foot that goes somewhere else is lifted; and she gathers herself before anything big
      for (const f of ["1", "2"]) {
        const d = Math.abs((this.to["x" + f] ?? 0) - (this.from["x" + f] ?? 0));
        if (d > 3) out["y" + f] = (out["y" + f] ?? 0) + S(PI * clamp(u / 0.78)) * Math.min(16, 5 + d * 0.5);
      }
      const size = clamp((Math.abs(this.to.rx - this.from.rx) + Math.abs(this.to.ry - this.from.ry) + Math.abs(this.to.lx - this.from.lx) + Math.abs(this.to.ly - this.from.ly)) / 700 + Math.abs((this.to.hip ?? 0) - (this.from.hip ?? 0)) / 60);
      out.low = (out.low ?? 0) + S(PI * clamp(u / 0.62)) * 7 * size;
    }
    // held, not frozen
    const t = this.t;
    out.lean = (out.lean ?? 0) + S(t * 0.83) * 0.28;
    out.tilt = (out.tilt ?? 0) + S(t * 0.61 + 1) * 0.5;
    out.ry += S(t * 1.5) * 1.3; out.ly += S(t * 1.5 + 0.7) * 1.3;
    return out;
  }
  private go(k: Key, secs: number, live: ((t: number) => Key) | null = null) {
    this.from = this.now();
    this.to = flat(k);
    this.was = this.key;
    this.key = k;
    this.at = this.t;
    // from far away it takes a little longer: hands have weight
    this.long = Math.max(secs, Math.max(Math.hypot(this.to.rx - this.from.rx, this.to.ry - this.from.ry), Math.hypot(this.to.lx - this.from.lx, this.to.ly - this.from.ly)) / 950);
    this.live = live;
  }
  private show(plus?: Key | null): { pose: Moment; hands: [HandLike | null, HandLike | null] } {
    const f = this.now(), out: Moment = {}, u = (this.t - this.at) / this.long;
    if (plus) for (const [n, v] of Object.entries(flat({ ...plus, r: undefined, l: undefined }))) if (!/^[rl][xycrbt]$/.test(n)) f[n] = (f[n] ?? 0) + v;
    for (const [i, h, q] of [[0, "r", plus?.r], [1, "l", plus?.l]] as const) {
      if (q) (f[h + "x"] += q.at[0]), (f[h + "y"] += q.at[1]), (f[h + "t"] += q.turn ?? 0), (f[h + "b"] += q.bend ?? 0), (f[h + "r"] += q.roll ?? 0);
      const x = f[h + "x"], y = this.her.y(f[h + "y"] + this.beat * (this.key[h] ? 1 : 0.15));
      Object.assign(out, this.her.reach(i, [i ? 724 - x : x, y], clamp(f[h + "c"])));
      const n = i + 1, o = out as Record<string, number>;
      o["r" + n] = f[h + "r"]; o["b" + n] = f[h + "b"]; o["h" + n] = f[h + "t"]; o["f" + n] = 1;
    }
    for (const [n, v] of Object.entries(f)) if (!/^[rl][xycrbt]$/.test(n)) (out as Record<string, number>)[n] = v;
    // fingers change on the way, a little after the hand has set off
    const shape = (h: "r" | "l") => ((u < 0.3 ? this.was[h] : this.key[h])?.shape ?? null);
    return { pose: out, hands: [shape("r"), shape("l")] };
  }

  /** Standing about: one way of standing, for a good while, and then another. */
  stand(dt: number) {
    this.t += dt;
    this.calm(dt, 0);
    if (this.what !== "stand" || this.t > this.next) {
      const quick = this.what !== "stand" && this.what !== "";
      this.what = "stand";
      const [k] = pick(STAND, ([x, w]) => (x === this.key ? 0 : w));
      this.go(k, quick ? 0.75 : rnd(0.9, 1.2));
      this.next = this.t + this.long + rnd(3.5, 8);
    }
    return this.show();
  }
  /** Talking: a gesture goes to its place, waits for its word and gives it a beat; then the next, or a rest. */
  talk(dt: number, voice: number, lively: number) {
    this.t += dt;
    this.calm(dt, voice * 13 * (0.6 + 0.6 * lively));
    if (this.what !== "talk") (this.what = "talk"), (this.next = this.t + rnd(0, 0.25));
    // hands hold where they are while the voice pauses
    if (this.t > this.next && (voice > 0.12 || this.t > this.next + 1.4)) {
      const [k] = pick(TALK, ([x, w, l]) => (x === this.key ? 0 : w * (l > lively + 0.15 ? 0.15 : 1)));
      const turned = !!(k.r && k.l) && Math.random() < 0.5 ? other(k) : Math.random() < 0.4 ? other(k) : k;
      this.go(turned, mix(0.72, 0.5, lively));
      this.next = this.t + this.long + rnd(0.35, 1.5);
    }
    return this.show();
  }
  private calm(dt: number, to: number) {
    this.vbeat += ((to - this.beat) * 210 - this.vbeat * 23) * Math.min(dt, 0.03);
    this.beat += this.vbeat * Math.min(dt, 0.03);
  }
  /** A score: a wave, a shrug. Null once it is over. */
  play(name: string, score: Score, el: number, mirrored: boolean, dt: number) {
    this.t += dt;
    this.calm(dt, 0);
    let i = 0, start = 0;
    while (i < score.length && el >= start + score[i][0] + score[i][1]) start += score[i][0] + score[i][1], i++;
    if (i >= score.length) return null;
    const [secs, , k, live] = score[i];
    if (this.what !== name || this.place.i !== i || el < 0.02) {
      if (this.what !== name || this.place.i !== i) this.go(mirrored ? other(k) : k, secs, live ?? null);
      this.what = name;
      this.place = { name, i, mirrored };
      this.next = 0;
    }
    const plus = live?.(el - start);
    return this.show(plus ? (mirrored ? other(plus) : plus) : null);
  }
}
/** how long a score takes */
export const length = (s: Score) => s.reduce((n, [a, b]) => n + a + b, 0);

/* ---------------- things they do ---------------- */

const at = (x: number, y: number): P => [x, y];
/** in and out of what goes on during a pose */
const fade = (t: number, a: number, b: number, long: number) => step(0, a, t) * (1 - step(long - b, long, t));
export const SCORES: Record<string, Score> = {
  wave: [
    [0.24, 0, { hip: 4, low: 9, lean: 2, tilt: 3, nod: 0.5, r: { at: [226, 800], roll: 0, shape: "loose" }, l: { at: [220, 827] } }],
    [0.42, 1.75, { hip: 11, low: 3, lean: -4.2, tilt: 6, sho: 4.5, pel: -4, x1: -12, i1: -5, g1: -5, r: { at: [168, 492], close: 0.95, roll: -26, bend: -4, shape: "open" }, l: { at: [220, 826] } },
      (t) => { const w = fade(t, 0.5, 0.35, 2.17), a = S((t - 0.2) * 2 * PI * 1.75); return { tilt: a * 1.1 * w, lean: -a * 0.5 * w, r: { at: at(a * 27 * w, Math.abs(a) * 7 * w), turn: S((t - 0.32) * 2 * PI * 1.75) * 13 * w } }; }],
  ],
  bigwave: [
    [0.26, 0, { low: 14, nod: 0.8, r: { at: [230, 806] }, l: { at: [230, 806] } }],
    [0.44, 1.9, { low: -2, up: 0, lean: 0, tilt: 0, shrug: 0.2, r: { at: [128, 356], close: 0.2, roll: -26, shape: "open" }, l: { at: [128, 356], close: 0.2, roll: -26, shape: "open" } },
      (t) => { const w = fade(t, 0.5, 0.35, 2.34), a = S(t * 2 * PI * 1.6), u = Math.abs(S(t * PI * 1.6)); return { hip: a * 9 * w, lean: a * 2.4 * w, up: u * 9 * w, r: { at: at(a * 24 * w, u * 9 * w), turn: S((t - 0.1) * 2 * PI * 1.6) * 12 * w }, l: { at: at(-a * 24 * w, u * 9 * w), turn: -S((t - 0.1) * 2 * PI * 1.6) * 12 * w } }; }],
  ],
  shrug: [
    [0.22, 0, { low: 6, lean: 0, tilt: -2, r: { at: [236, 790] }, l: { at: [236, 790] } }],
    [0.4, 1.0, { low: 1, tilt: 8, lean: -1.6, hip: 5, shrug: 1, sho: 2, r: { at: [122, 640], close: 0.92, roll: 118, bend: -8, shape: "open" }, l: { at: [126, 645], close: 0.92, roll: 118, bend: -8, shape: "open" } }],
    [0.55, 0.2, easy],
  ],
  laugh: [
    [0.3, 0.1, { low: -2, lean: -2, tilt: -5, nod: -1.2, shrug: 0.3, r: { at: [250, 720], close: 0.5, roll: 40, shape: "loose" } }],
    [0.4, 1.9, { low: 10, lean: 5, tilt: 7, nod: 1.6, hip: -6, shrug: 0.4, x2: 8, r: { at: [330, 690], close: 0.4, roll: 58, bend: 16, shape: "flat" }, l: { at: [226, 812] } }, (t) => { const w = fade(t, 0.3, 0.6, 2.3), a = S(t * 2 * PI * 4.4); return { up: 0, low: a * 2.4 * w, shrug: 0.22 * a * w, nod: 0.4 * a * w, lean: 0.7 * S(t * 3.1) * w }; }],
    [0.6, 0.5, { hip: 5, tilt: 3, nod: 0.2, r: { at: [262, 716], close: 0.5, roll: 50, shape: "loose" } }],
  ],
  joy: [
    [0.24, 0, { low: 18, nod: 1, r: { at: [236, 740], close: 0.6, shape: "fist" }, l: { at: [236, 740], close: 0.6, shape: "fist" } }],
    [0.34, 1.7, { low: 0, tilt: -3, nod: -0.8, r: { at: [170, 400], close: 0.5, roll: 10, shape: "fist" }, l: { at: [170, 400], close: 0.5, roll: 10, shape: "fist" } }, (t) => { const w = fade(t, 0.2, 0.4, 2.04), a = Math.abs(S(t * PI * 2.1)); return { up: a * 30 * w, low: (1 - a) * 8 * w, tilt: S(t * PI * 2.1) * 4 * w, r: { at: at(0, a * -22 * w) }, l: { at: at(0, a * -22 * w) }, k1: a * 0.25 * w, k2: a * 0.12 * w } as Key; }],
    [0.6, 0.3, { tilt: 4, r: { at: [330, 640], close: 0.5, roll: 40, shape: "loose" }, l: { at: [338, 648], close: 0.5, roll: 40, shape: "loose" } }],
  ],
  clap: [
    [0.35, 1.7, { tilt: 3, nod: 0.3, r: { at: [322, 640], close: 0.6, roll: 60, bend: 0, shape: "flat" }, l: { at: [322, 640], close: 0.6, roll: 60, bend: 0, shape: "flat" } }, (t) => { const w = fade(t, 0.2, 0.3, 2.05), a = 0.5 + 0.5 * S(t * 2 * PI * 3.4); return { r: { at: at(-26 * a * w, 0) }, l: { at: at(-26 * a * w, 0) }, up: 0 }; }],
  ],
};
