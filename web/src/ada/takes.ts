/**
 * How real people move. Every take is somebody who was recorded doing it: standing about and shifting their
 * weight, talking with their hands, waving, laughing, shrugging. The recordings are the motion capture
 * library of Carnegie Mellon University (mocap.cs.cmu.edu, free to use) and free stock footage, measured
 * joint by joint and put on each figure's own build: every bone keeps its length and lies the way it was
 * filmed, feet that stand stay where they are, and the body moves over them.
 */
import { clamp } from "./gl";
import type { HandLike } from "./fingers";
import { blend, near, type Moment } from "./moves";

export interface TakesFile {
  keys: string[];
  scale: number[];
  /** where each take starts, how many moments it has, how many of them make a second, and where the painting changes */
  takes: Record<string, [number, number, number, number[]]>;
  /** the takes of each kind: "idle", "talk", "wave"... */
  kinds: Record<string, string[]>;
  /** faces: where the held part of each take begins, in seconds */
  loops?: Record<string, number>;
}
/** A moment of a take: the pose, how far she has stepped aside (mx), and how far each hand is closed (c; below 0: not seen) */
export type Take = Moment & { mx: number; c1: number; c2: number; lg: number; fa: number };

const OTHER: Record<string, string> = {};
for (const k of ["s", "e", "h", "f", "u", "l", "z", "x", "y", "i", "j", "g", "c"]) (OTHER[k + 1] = k + 2), (OTHER[k + 2] = k + 1);
const TURNS = new Set(["lean", "tilt", "look", "hip", "yaw", "sho", "pel", "mx", "x1", "x2", "i1", "i2"]);
const ROUNDS = new Set(["s1", "e1", "s2", "e2", "yaw"]);

export class Takes {
  private data: Int16Array;
  constructor(readonly f: TakesFile, bin: ArrayBuffer) {
    this.data = new Int16Array(bin);
  }
  has(kind: string) {
    return !!this.f.kinds[kind]?.length;
  }
  /** One of the takes of a kind, if possible not the one just seen. */
  pick(kind: string, not?: string): string | null {
    const all = this.f.kinds[kind];
    if (!all?.length) return null;
    const rest = all.length > 1 ? all.filter((n) => n !== not) : all;
    return rest[Math.floor(Math.random() * rest.length)];
  }
  long(name: string) {
    const [, n, fps] = this.f.takes[name];
    return (n - 1) / fps;
  }
  /** Where the body is this many seconds into a take: a smooth curve through the recorded moments. */
  at(name: string, t: number, mirrored = false): Take {
    const { keys, scale, takes } = this.f, [from, n, fps, cuts] = takes[name], K = keys.length, D = this.data;
    const u = clamp(t * fps, 0, n - 1.001), i = Math.floor(u), k = u - i, out: Record<string, number> = {};
    const lo = Math.max(0, ...cuts.filter((c) => c <= i)), hi = Math.min(n, ...cuts.filter((c) => c > i)) - 1, cut = cuts.includes(i + 1);
    const row = (q: number) => (from + clamp(q, lo, hi)) * K, a = row(i - 1), b = row(i), c = row(i + 1), d = row(i + 2);
    for (let j = 0; j < K; j++) {
      const key = keys[j], s = scale[j], q = D[b + j] / s;
      let v = q;
      if (cut) v = (k < 0.5 ? D[b + j] : D[(from + i + 1) * K + j]) / s;
      else if (!(key[0] === "f" && key.length === 2)) {
        const round = ROUNDS.has(key), r = round ? near(D[c + j] / s, q) : D[c + j] / s, p = round ? near(D[a + j] / s, q) : D[a + j] / s, e = round ? near(D[d + j] / s, r) : D[d + j] / s;
        v = 0.5 * (2 * q + (r - p) * k + (2 * p - 5 * q + 4 * r - e) * k * k + (3 * q - p - 3 * r + e) * k * k * k);
      }
      out[mirrored ? (OTHER[key] ?? key) : key] = mirrored && TURNS.has(key) ? -v : v;
    }
    return out as Take;
  }
}

/** What her fingers do when nobody has said: closed as far as was seen, or soft while the arm hangs and open when it flies out. */
export function fingers(m: Take): [HandLike | null, HandLike | null] {
  const one = (s = 0, e = 0, c = -1): HandLike => {
    if (c > 1) return { fist: 2 - c, thumb: c - 1 };
    if (c >= 0) return c < 0.5 ? { open: 1 - c * 2, easy: c * 2 } : { easy: 2 - c * 2, fist: c * 2 - 1 };
    const k = clamp((Math.abs(near(s, 0)) + Math.abs(near(e, 0)) * 0.3 - 55) / 45);
    return { easy: 1 - k, open: k };
  };
  return [one(m.s1, m.e1, m.c1), one(m.s2, m.e2, m.c2)];
}

/**
 * Going on living: one take after another of the same kind (standing about, talking), each fading into the
 * next over a good half second, so that she never starts over and never stands still.
 */
export class Living {
  private cur: { name: string; t: number; mirrored: boolean } | null = null;
  private prev: { name: string; t: number; mirrored: boolean } | null = null;
  private fade = 1;
  /** how long the change from the one recording to the next takes (seconds) */
  private span = 1;
  private kind = "";
  /** how she was a moment ago, and where a change that came in the middle of another started from */
  private last: Take | null = null;
  private held: Take | null = null;
  /** which way round each arm goes from the one recording to the next: chosen once, so it never changes its mind half way */
  private way: Record<string, number> = {};
  constructor(private takes: Takes) {}
  can(kind: string) {
    return this.takes.has(kind);
  }
  /** a second stream beside the first: legs that go on standing while the hands talk */
  private second: Living | null = null;
  step2(kind: string, dt: number): Take {
    return (this.second ??= new Living(this.takes)).step(kind, dt);
  }
  /** rate: how quickly time passes (hands hold still while the voice pauses) */
  step(kind: string, dt: number, rate = 1): Take {
    const T = this.takes, FADE = kind === "talk" ? 0.75 : 1;
    if (!this.cur || kind !== this.kind || this.cur.t > T.long(this.cur.name) - FADE) {
      const name = T.pick(kind, this.cur?.name)!, long = T.long(name);
      this.held = this.fade < 1 ? this.last : null;
      this.prev = this.held ? null : this.cur;
      // talking starts somewhere in a recording: people don't begin a sentence the same way twice
      this.cur = { name, t: kind === "talk" && long > 5 ? Math.random() * (long - 4) : 0, mirrored: Math.random() < 0.5 };
      this.fade = this.prev || this.held ? 0 : 1;
      // the further her feet and her weight have to go from the one to the other, the longer she takes over it: never a slide
      const from = this.held ?? (this.prev ? T.at(this.prev.name, this.prev.t, this.prev.mirrored) : null), to = T.at(name, this.cur.t, this.cur.mirrored) as unknown as Record<string, number>;
      let far = 0;
      if (from) for (const k of ["x1", "x2", "y1", "y2", "lean", "low", "tilt"]) far = Math.max(far, Math.abs((from as unknown as Record<string, number>)[k] - to[k]) || 0);
      this.span = Math.max(FADE, far / 150);
      this.way = {};
      this.kind = kind;
    }
    const cur = this.cur!, step = dt * rate;
    cur.t += step;
    this.fade = Math.min(1, this.fade + dt / this.span);
    const now = T.at(cur.name, cur.t, cur.mirrored);
    if ((!this.prev && !this.held) || this.fade >= 1) return (this.prev = this.held = null), (this.last = now);
    if (this.prev) this.prev.t = Math.min(this.prev.t + step, T.long(this.prev.name));
    const f = this.fade, w = f * f * f * (f * (f * 6 - 15) + 10);
    return (this.last = blend(this.held ?? T.at(this.prev!.name, this.prev!.t, this.prev!.mirrored), now, Math.min(w, 0.9999), this.way) as Take);
  }
}
