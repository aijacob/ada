/**
 * A face as it was seen on a real person: how much they smile, how far the jaw is down, what the brows
 * and the lids do, each from 0 to 1, measured frame by frame in footage of people smiling, laughing, being
 * startled, thinking. Here those measures choose among her painted expressions, part by part, so that her
 * face comes and goes the way a face does: the mouth first, the eyes after it, never all at once.
 */
import { clamp } from "./gl";
import { mixOf, type Mix, type Painted } from "./face";

/** what was measured; left and right are the person's own */
export interface Seen { fs: number; fj: number; fu: number; fi: number; fd: number; fq: number; fw: number; bl: number; br: number; fp: number; ff: number; fn: number; ft: number; ex: number; ey: number }
export const SEEN: (keyof Seen)[] = ["fs", "fj", "fu", "fi", "fd", "fq", "fw", "bl", "br", "fp", "ff", "fn", "ft", "ex", "ey"];
export interface Shown { top: Mix; lidL: Mix; lidR: Mix; lips: Mix; shutL: number; shutR: number; gx: number; gy: number; blush: number; open: number }

const mixed = (w: Partial<Record<Painted, number>>, rest: Painted): Mix => {
  let sum = 0;
  for (const v of Object.values(w)) sum += Math.max(0, v ?? 0);
  const out: Partial<Record<Painted, number>> = {};
  for (const [k, v] of Object.entries(w)) if ((v ?? 0) > 0.002) out[k as Painted] = v;
  // what nothing claims stays her resting face
  if (sum < 1) out[rest] = (out[rest] ?? 0) + 1 - sum;
  return mixOf(out);
};

/** mirrored: the take is played the other way round, so her left eye does what the right one did */
export function shown(c: Seen, mirrored = false): Shown {
  const s = clamp(c.fs), j = clamp(c.fj), glad = clamp(s * 1.25), open = clamp((j - 0.22) / 0.4), teeth = clamp((Math.max(c.ft, s) - 0.5) / 0.3);
  const down = clamp(c.fd) * (1 - glad * 0.8), up = clamp(c.fu), inner = clamp(c.fi), sneer = clamp(c.fn) * (1 - glad), frown = clamp(c.ff) * (1 - glad);
  const lips = mixed({
    laugh: glad * open,
    grin: glad * (1 - open) * teeth,
    smile: glad * (1 - open) * (1 - teeth) * clamp((s - 0.25) / 0.3),
    surprised: (1 - glad) * clamp(j / 0.45) * (1 - frown) + clamp(c.fp) * j * 0.5,
    scared: (1 - glad) * clamp(j / 0.5) * frown,
    sad: frown * (1 - clamp(j / 0.5)),
    angry: down * 0.55 * (1 - j),
    disgusted: sneer * 0.8,
    confused: clamp(c.fp) * (1 - j) * 0.8,
  }, "content");
  const top = mixed({ surprised: up * (1 - inner * 0.6), sad: inner * (1 - down), scared: up * inner * 0.5, angry: down, laugh: glad * open * 0.5, disgusted: sneer * 0.4 }, "smile");
  // eyes narrow with a real smile and close in a laugh; they widen when startled
  const narrow = clamp(c.fq * 1.3) * glad, wide = clamp(c.fw + up * 0.35) * (1 - narrow);
  const lid = mixed({ laugh: narrow * (0.35 + 0.65 * open), surprised: wide * (1 - inner * 0.5), scared: wide * inner * 0.5, angry: down * 0.7, sad: inner * 0.45 * (1 - wide), disgusted: sneer * 0.5 }, "smile");
  const l = clamp(mirrored ? c.bl : c.br), r = clamp(mirrored ? c.br : c.bl);
  return { top, lidL: lid, lidR: lid, lips, shutL: l, shutR: r, gx: clamp(c.ex * (mirrored ? -1 : 1), -1, 1), gy: clamp(c.ey, -1, 1), blush: glad * (0.12 + 0.25 * open), open: j };
}

/** which real performance goes with each of her faces; what isn't here stays as it was painted */
export const PLAYED: Record<string, string> = { smile: "smile", happy: "grin", grin: "grin", laugh: "laugh", excited: "excited", amazed: "excited", surprised: "surprised", cross: "cross", thinking: "thinking", doubtful: "thinking", firm: "cross", calm: "calm", curious: "calm" };

interface Source { has(kind: string): boolean; pick(kind: string, not?: string): string | null; long(name: string): number; at(name: string, t: number): Record<string, number>; f: { loops?: Record<string, number> } }
/** what a face take gives at one moment: the measures, and what the head does (nod, look, tilt) */
export type Performed = Seen & { hp: number; hy: number; hr: number };

/**
 * A face that goes on living. A new expression starts where the person's own began, builds, wavers and
 * holds as theirs did; when the take runs out another of the same kind carries on from its held part.
 */
export class Performing {
  private cur: { name: string; t: number } | null = null;
  private prev: { name: string; t: number } | null = null;
  private fade = 1;
  private kind = "";
  private last: Record<string, number> | null = null;
  private held: Record<string, number> | null = null;
  constructor(private takes: Source) {}
  can(kind: string) {
    return this.takes.has(kind);
  }
  step(kind: string, dt: number): Performed {
    const T = this.takes, FADE = 0.3;
    if (!this.cur || kind !== this.kind || this.cur.t > T.long(this.cur.name) - FADE) {
      const again = kind === this.kind && !!this.cur, name = T.pick(kind, this.cur?.name)!;
      this.held = this.fade < 1 ? this.last : null;
      this.prev = this.held ? null : this.cur;
      this.cur = { name, t: again ? Math.min(T.f.loops?.[name] ?? 1, T.long(name) * 0.5) : 0 };
      this.fade = this.prev || this.held ? 0 : 1;
      this.kind = kind;
    }
    const cur = this.cur!;
    cur.t += dt;
    this.fade = Math.min(1, this.fade + dt / FADE);
    const now = T.at(cur.name, cur.t);
    if ((!this.prev && !this.held) || this.fade >= 1) return (this.prev = this.held = null), (this.last = now) as unknown as Performed;
    if (this.prev) this.prev.t = Math.min(this.prev.t + dt, T.long(this.prev.name));
    const was = this.held ?? T.at(this.prev!.name, this.prev!.t), w = this.fade * this.fade * (3 - 2 * this.fade), out: Record<string, number> = {};
    for (const k of Object.keys(now)) out[k] = (was[k] ?? 0) + (now[k] - (was[k] ?? 0)) * w;
    return (this.last = out) as unknown as Performed;
  }
  /** nothing is being performed: the next one starts from the beginning */
  rest() {
    this.cur = this.prev = null;
    this.last = this.held = null;
    this.fade = 1;
    this.kind = "";
  }
}
