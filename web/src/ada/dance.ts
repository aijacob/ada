/**
 * A whole dance, moment by moment: every joint, which way she faces and where her feet stand. Nothing is
 * eased or sprung on top, or the beat would blur. Where the painting changes (front, side, back) the
 * moments on either side are never mixed.
 */
import { near } from "./moves";
import type { Pose } from "./her";

export interface DanceFile { fps: number; keys: string[]; cuts: number[]; rows: number[][] }
const TURNS = new Set(["s1", "s2", "e1", "e2", "yaw"]);

export class Dance {
  constructor(private f: DanceFile) {}
  get long() {
    return (this.f.rows.length - 1) / this.f.fps;
  }
  /** How near a change of painting is at this second: 1 right on it, 0 a moment before and after. There she is seen edge-on, as in any turn. */
  turning(t: number) {
    const u = t * this.f.fps, d = Math.min(...this.f.cuts.map((c) => Math.abs(c - 0.5 - u))) / this.f.fps, x = Math.max(0, 1 - d / 0.13);
    return x * x * (3 - 2 * x);
  }
  /** Everything at this second; `mx` is how far she has stepped to the side, in painting pixels. */
  at(t: number): Partial<Pose> & { yaw: number; mx: number } {
    const { fps, keys, cuts, rows } = this.f, n = rows.length, u = Math.max(0, Math.min(n - 1.001, t * fps)), i = Math.floor(u), k = u - i, out: Record<string, number> = {};
    // a change of painting falls between two moments: up to it she is the one before, from it the one after
    if (cuts.includes(i + 1)) {
      const r = rows[k < 0.5 ? i : i + 1];
      keys.forEach((name, j) => (out[name] = r[j]));
      out.free = 1;
      return out as ReturnType<Dance["at"]>;
    }
    // otherwise a smooth curve through the moments, which never reaches across such a change
    const lo = Math.max(0, ...cuts.filter((c) => c <= i)), hi = Math.min(n, ...cuts.filter((c) => c > i)) - 1, row = (q: number) => rows[Math.max(lo, Math.min(hi, q))], p0 = row(i - 1), p1 = row(i), p2 = row(i + 1), p3 = row(i + 2);
    keys.forEach((name, j) => {
      if (name[0] === "f" && name.length === 2) return void (out[name] = p1[j]);
      const turn = TURNS.has(name), b = turn ? near(p2[j], p1[j]) : p2[j], a = turn ? near(p0[j], p1[j]) : p0[j], c = turn ? near(p3[j], b) : p3[j], q = p1[j];
      out[name] = 0.5 * (2 * q + (b - a) * k + (2 * a - 5 * q + 4 * b - c) * k * k + (3 * q - a - 3 * b + c) * k * k * k);
    });
    out.free = 1;
    return out as ReturnType<Dance["at"]>;
  }
}
