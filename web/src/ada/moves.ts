/**
 * How a person moves. Her standing about, her waving and stretching, what her hands do while she
 * talks and the way she walks come from recordings of real people (the motion capture library of
 * Carnegie Mellon University, mocap.cs.cmu.edu, free to use), turned into the angles of her joints.
 */
import { clamp, mix, step } from "./gl";
import type { HandLike } from "./fingers";
import type { Pose } from "./her";

export interface MovesMeta {
  keys: (keyof Pose | "yaw")[];
  scale: number[];
  /** where each recording starts, how many moments it has, and how many of them make a second */
  clips: Record<string, [number, number, number]>;
  idle: string[];
  /** what hands do in a conversation, cut where they come to rest: recording, from, to, how lively */
  talk: [string, number, number, number][];
  walk: Walk;
}
/** One step of a real walk, both feet, in 32 moments. Lengths as parts of a full stride, the rest in degrees. */
export interface Walk { x: number[]; y: number[]; pitch: number[]; bob: number[]; lean: number[]; head: number[]; sn: number[]; en: number[]; sx: number[]; ex: number[] }
export type Moment = Partial<Pose> & { yaw?: number };

const OTHER: Record<string, string> = {};
for (const k of ["s", "e", "h", "f", "u", "l", "k", "n", "r", "b", "z"]) (OTHER[k + 1] = k + 2), (OTHER[k + 2] = k + 1);
const TURNS = new Set(["lean", "tilt", "look", "hip", "yaw", "sho", "pel", "n1", "n2"]);

/** An elbow bends in front of her or out to the side, and the two meet where it is folded: always the shorter way round. */
export const ROUND = new Set(["e1", "e2"]);
export const near = (a: number, to: number) => to + ((((a - to + 180) % 360) + 360) % 360) - 180;

/** Which way round each elbow went a moment ago, so that it doesn't change its mind half way. */
export type Way = Record<string, number>;

/** From one pose toward another. What a pose doesn't name is 0. */
export function blend(a: Moment, b: Moment, w: number, way?: Way): Moment {
  if (way) for (const k of ROUND) way[k] = near(((b as any)[k] ?? 0) - ((a as any)[k] ?? 0), Math.abs(way[k] ?? 0) < 270 ? (way[k] ?? 0) : 0);
  if (w <= 0) return a;
  if (w >= 1) return b;
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = (a as any)[k] ?? 0, y = (b as any)[k] ?? 0;
    out[k] = mix(x, ROUND.has(k) ? (way ? x + way[k] : near(y, x)) : y, w);
  }
  return out as Moment;
}

export class Moves {
  private data: Int16Array;
  constructor(readonly m: MovesMeta, bin: ArrayBuffer) {
    this.data = new Int16Array(bin);
  }
  long(name: string) {
    const [, n, fps] = this.m.clips[name];
    return (n - 1) / fps;
  }
  /** Where the body is this many seconds into a recording. Mirrored: the other hand does it. */
  at(name: string, t: number, mirrored = false): Moment {
    const { keys, scale, clips } = this.m, [from, n, fps] = clips[name], K = keys.length, D = this.data, f = clamp(t * fps, 0, n - 1.001), i = Math.floor(f), u = f - i, out: Record<string, number> = {};
    const row = (j: number) => (from + clamp(j, 0, n - 1)) * K, a = row(i - 1), b = row(i), c = row(i + 1), d = row(i + 2);
    for (let k = 0; k < K; k++) {
      const key = keys[k], turn = ROUND.has(key) ? scale[k] : 0, q = D[b + k], by = (x: number, to: number) => (turn ? near(x / turn, to / turn) * turn : x), p = by(D[a + k], q), r = by(D[c + k], q), s = by(D[d + k], r);
      // a smooth curve through the recorded moments
      const v = (key[0] === "f" && key.length === 2 ? (u < 0.5 ? q : r) : 0.5 * (2 * q + (r - p) * u + (2 * p - 5 * q + 4 * r - s) * u * u + (3 * q - p - 3 * r + s) * u * u * u)) / scale[k];
      out[mirrored ? (OTHER[key] ?? key) : key] = mirrored && TURNS.has(key) ? -v : v;
    }
    return out as Moment;
  }
  /** A real step at this moment of it (0 to 1), for the foot and the arm on one side. */
  step(what: keyof Walk, ph: number) {
    const a = this.m.walk[what], f = (((ph % 1) + 1) % 1) * a.length, i = Math.floor(f);
    return mix(a[i], a[(i + 1) % a.length], f - i);
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Standing about: from one recording into the next, never twice the same way. */
export class Standing {
  private now = { name: "", t: 0, mirrored: false, end: 0 };
  private old: Moment | null = null;
  private melt = 1;
  private last: Moment = {};
  private turned: Way = {};
  constructor(private m: Moves) {
    this.next();
  }
  private next() {
    const list = this.m.m.idle, name = list[Math.floor(Math.random() * list.length)], long = this.m.long(name), from = Math.random() * Math.max(0, long - 7);
    this.old = this.last;
    this.turned = {};
    this.melt = 0;
    this.now = { name, t: from, mirrored: Math.random() < 0.5, end: Math.min(long, from + rnd(7, 18)) };
  }
  go(dt: number): Moment {
    this.now.t += dt * 0.92;
    if (this.now.t > this.now.end) this.next();
    this.melt = Math.min(1, this.melt + dt / 1.5);
    const p = this.m.at(this.now.name, this.now.t, this.now.mirrored);
    return (this.last = this.old && this.melt < 1 ? blend(this.old, p, step(0, 1, this.melt), this.turned) : p);
  }
}

/**
 * Hands that talk along. A phrase of real gestures, then sometimes a rest. They follow the voice:
 * while it pauses the hands hold where they are, the way people's do.
 */
export class Talking {
  private now: { i: number; t: number; mirrored: boolean } | null = null;
  private rest = 0;
  private weight = 0;
  private pace = 1;
  private old: Moment | null = null;
  private melt = 1;
  private last: Moment = {};
  private turned: Way = {};
  /** what her fingers lean to in this phrase: mostly an open hand, now and then something exact, or a point to make */
  way: HandLike = "easy";
  constructor(private m: Moves) {}
  start() {
    this.now = null;
    this.rest = rnd(0, 0.35);
    this.weight = 0;
  }
  /** `voice`: how much is being said right now, 0 to 1. `lively`: 0.4 for something sad, 1 for good news. */
  go(dt: number, voice: number, lively: number): { pose: Moment; w: number } {
    const list = this.m.m.talk;
    this.pace += (clamp(0.18 + voice * 1.3, 0.18, 1.05) - this.pace) * (1 - Math.exp(-dt / 0.16));
    if (this.now) {
      this.now.t += dt * this.pace * mix(0.72, 0.95, lively);
      if (this.now.t >= list[this.now.i][2]) {
        const n = Math.random(), i = this.now.i, onward = list[i + 1]?.[0] === list[i][0];
        if (n < 0.45 && onward) this.now.i++;
        else if (n < 0.72) this.pick(lively);
        else (this.now = null), (this.rest = rnd(0.6, 1.9));
      }
    } else if ((this.rest -= dt * (0.3 + voice)) <= 0) this.pick(lively);
    this.weight += ((this.now ? mix(0.5, 0.92, lively) : 0) - this.weight) * (1 - Math.exp(-dt / (this.now ? 0.2 : 0.34)));
    this.melt = Math.min(1, this.melt + dt / 0.55);
    if (this.now) {
      const p = this.m.at(list[this.now.i][0], this.now.t, this.now.mirrored);
      this.last = this.old && this.melt < 1 ? blend(this.old, p, step(0, 1, this.melt), this.turned) : p;
    }
    return { pose: this.last, w: this.weight };
  }
  private pick(lively: number) {
    const list = this.m.m.talk, fits = list.map((_, i) => i).filter((i) => (lively > 0.8 ? list[i][3] > 1.8 : lively < 0.6 ? list[i][3] < 3 : list[i][3] < 6) && i !== this.now?.i), i = fits[Math.floor(Math.random() * fits.length)];
    const n = Math.random();
    this.way = n < 0.5 ? "easy" : n < 0.74 ? { easy: 0.5, open: 0.5 } : n < 0.9 ? { pinch: 0.75, easy: 0.25 } : { point: 0.8, easy: 0.2 };
    // from wherever her hands still are
    const there = this.weight > 0.02;
    this.old = there ? this.last : null;
    this.turned = {};
    this.melt = there ? 0 : 1;
    this.now = { i, t: list[i][1], mirrored: Math.random() < 0.5 };
  }
}

/** Small slow wandering, never quite the same: for a body that is resting but alive. */
export const drift = (t: number, seed: number) => (Math.sin(t * 0.61 + seed * 1.7) + Math.sin(t * 0.37 + seed * 4.1) * 0.8 + Math.sin(t * 1.13 + seed * 2.3) * 0.35) / 2.15;
