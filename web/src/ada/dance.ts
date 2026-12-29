/**
 * A whole dance, moment by moment: every joint, which way she faces and where her feet stand. Nothing is
 * eased or sprung on top, or the beat would blur. Where the painting changes (front, side, back) the
 * moments on either side are never mixed.
 */
import { mix } from "./gl";
import { near } from "./moves";
import type { Pose } from "./her";

export interface DanceFile { fps: number; keys: string[]; cuts: number[]; rows: number[][] }
const TURNS = new Set(["s1", "s2", "e1", "e2", "yaw"]);

export class Dance {
  constructor(private f: DanceFile) {}
  get long() {
    return (this.f.rows.length - 1) / this.f.fps;
  }
  /** Everything at this second; `mx` is how far she has stepped to the side, in painting pixels. */
  at(t: number): Partial<Pose> & { yaw: number; mx: number } {
    const { fps, keys, cuts, rows } = this.f, u = Math.max(0, Math.min(rows.length - 1.001, t * fps)), i = Math.floor(u), k = cuts.includes(i + 1) ? Math.round(u - i) * (u - i > 0.5 ? 1 : 0) : u - i, a = rows[i], b = rows[Math.min(rows.length - 1, i + 1)], out: Record<string, number> = {};
    keys.forEach((n, j) => (out[n] = n[0] === "f" ? a[j] : mix(a[j], TURNS.has(n) ? near(b[j], a[j]) : b[j], k)));
    out.free = 1;
    return out as ReturnType<Dance["at"]>;
  }
}
