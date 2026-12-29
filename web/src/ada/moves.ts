/**
 * How a person moves. Dancing, stretching, a curtsey and giggling come from recordings of real people (the
 * motion capture library of Carnegie Mellon University, mocap.cs.cmu.edu, free to use), turned into the
 * angles of her joints. Walking goes by the angles measured in people who walk. What she does on purpose
 * (standing about, talking hands, a wave) is acted: see acting.ts.
 */
import { clamp, mix } from "./gl";
import type { Pose } from "./her";

export interface MovesMeta {
  keys: (keyof Pose | "yaw")[];
  scale: number[];
  /** where each recording starts, how many moments it has, and how many of them make a second */
  clips: Record<string, [number, number, number]>;
  walk: Walk;
}
/**
 * One step, the right leg's: hip and knee bend (+), ankle and toes bend up (+), as measured in people
 * walking (the angles every gait laboratory publishes), fitted so that a foot on the floor stays where it
 * was put. `px`, `py`: the pelvis turning and tipping with it. `stride`: two steps, in leg lengths.
 * The trunk and the arms (near: n, far: x) are recorded.
 */
export interface Walk { hip: number[]; knee: number[]; ankle: number[]; toe: number[]; px: number[]; py: number[]; stride: number; lean: number[]; head: number[]; sn: number[]; en: number[]; sx: number[]; ex: number[] }
export type Moment = Partial<Pose> & { yaw?: number };

const OTHER: Record<string, string> = {};
for (const k of ["s", "e", "h", "f", "u", "l", "k", "n", "r", "b", "z", "x", "y", "i", "j", "g"]) (OTHER[k + 1] = k + 2), (OTHER[k + 2] = k + 1);
const TURNS = new Set(["lean", "tilt", "look", "hip", "yaw", "sho", "pel", "n1", "n2", "x1", "x2", "i1", "i2", "g1", "g2"]);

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
}

/** Small slow wandering, never quite the same: for a body that is resting but alive. */
export const drift = (t: number, seed: number) => (Math.sin(t * 0.61 + seed * 1.7) + Math.sin(t * 0.37 + seed * 4.1) * 0.8 + Math.sin(t * 1.13 + seed * 2.3) * 0.35) / 2.15;
