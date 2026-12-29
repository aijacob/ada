/** Waffle, Mint's corgi: sits, wags, trots on short legs, bows when it wants to play, and sleeps flat out. */
import { at, clamp, grow, Mesh, move, mul, ONE, Spring, step, turn, type M, type Painter, type Sheet, type Weigh } from "./gl";
import type { CatLook } from "./face";
import type { CatDoes } from "./cat";

const rad = (d: number) => (d * Math.PI) / 180, PI2 = Math.PI * 2;
/** where the ground is on the standing picture, and the middle of it */
const G = 428, MID = 176;
/** each leg: where it turns, and when in the trot it steps (one front leg goes with the opposite hind leg) */
const LEGS = { dogLegF: [196, 336, 0], dogLegF2: [284, 350, 0.5], dogLegH: [50, 308, 0.5], dogLegH2: [122, 338, 0] } as const;
/** the head that looks ahead sits a little differently on its neck than the one that looks at you */
const NECK: [number, number] = [256, 240], AHEAD: [number, number] = [276, 226];

export class Corgi {
  private m: Record<string, Mesh> = {};
  does: CatDoes = "sit";
  dir: 1 | -1 = -1;
  phase = 0;
  look: CatLook = { open: 1, happy: 0, gx: 0, gy: 0, pupil: 1, meow: 0 };
  tilt = new Spring(0, 80, 11);
  nod = new Spring(0, 90, 12);
  sq = new Spring(0, 160, 12);
  up = 0;
  /** being stroked: the tail goes faster and the eyes close */
  purr = 0;
  ear = 0;
  lean = 0;
  nodTo = 0;
  private t = Math.random() * 9;
  private pop = new Spring(1, 170, 15);
  private wag = 0;
  private was: CatDoes = "sit";
  spots = { head: [0, 0] as [number, number], body: [0, 0] as [number, number] };
  scale = 0.2;
  painter?: Painter;

  constructor(private sheet: Sheet) {
    const add = (n: string, w?: Weigh) => (this.m[n] = new Mesh(sheet, n, w));
    for (const n of Object.keys(sheet.parts)) if (n.startsWith("dog") && !(n in LEGS)) add(n);
    // a paw follows its leg a little later
    for (const [n, [, y]] of Object.entries(LEGS)) add(n, (_x, py) => { const t = step(y + 26, y + 62, py); return [[0, 1 - t], [1, t]]; });
    add("shadow");
  }

  live(dt: number) {
    this.t += dt;
    this.tilt.to(this.lean, dt);
    this.nod.to(this.nodTo, dt);
    this.sq.to(0, dt);
    this.pop.to(1, dt);
    this.ear = Math.max(0, this.ear - dt * 4);
    const glad = clamp(0.35 + this.purr + (this.does === "stretch" ? 0.8 : 0) + (this.does === "run" ? 0.4 : 0) + this.look.meow) * (this.does === "sleep" ? 0 : 1);
    this.wag += dt * (4 + glad * 15);
    if (this.does !== this.was) {
      const soft = (d: CatDoes) => (d === "run" || d === "pounce" ? "walk" : d === "jump" ? "sit" : d);
      if (soft(this.does) !== soft(this.was)) this.pop.set(0.88);
      this.was = this.does;
    }
  }

  spotUnder(p: Painter, x: number, floor: number, high: number) {
    const s = this.scale, sh = this.m.shadow, [, , sw, , sx, sy] = this.sheet.parts.shadow, wide = { sit: 1.05, back: 1, sleep: 1.75, loaf: 1.75, stretch: 1.5 }[this.does as string] ?? 1.5, h = clamp(high / (260 * s));
    for (const [w, d, t] of [[1.2, 0.45, 0.85], [0.86, 0.75, 0.55]]) p.add(sh.pose([mul(move(x, floor - 2 * s), mul(grow(s * wide * w * (1 + h * 0.5), s * t), move(-(sx + sw / 2), -(sy + 24))))]), ONE, 1, d * (1 - h * 0.75));
  }

  /** Draws the dog with its paws at (x, floor). Its eyes are part of the painting, so nothing is ever repainted. */
  draw(p: Painter, x: number, floor: number): boolean {
    const s = this.scale * 0.94, t = this.t, pop = this.pop.x, l = this.look, breath = Math.sin(t * (this.does === "sleep" ? 1.4 : 2.6)) * 0.5 + 0.5, pant = this.does === "sleep" ? 0 : Math.sin(t * 9.5) * 0.7;
    // `way`: 1 where the picture looks to the right; `k`: some of them were painted smaller
    const root = (mx: number, my: number, way = 1, k = 1) => mul(move(x, floor - this.up * s), mul(grow(s * k * this.dir * way * (2 - pop) * (1 - this.sq.x * 0.6), s * k * pop * (1 + this.sq.x)), move(-mx, -my)));
    const swing = Math.sin(this.wag), shut = l.open < 0.45, over = (n: string, hd: M, r: M) => p.add(this.m[n].pose([hd]), r);
    /** an ear flicks, and both lie back a little when it is stroked */
    const ears = (cx: number, top: number, low: number) => (px: number, py: number, o: [number, number]) => {
      const k = step(low, top, py);
      o[0] = px + (px > cx ? 1 : -1) * (Math.sin(this.ear * 14) * this.ear * 6 * (px > cx ? 1 : 0.25) + this.purr * 4) * k;
      o[1] = py + this.purr * 5 * k;
    };
    /** a tail: every part of it a little later than the one before */
    const tail = (n: string, r: M, m: M, bx: number, by: number, amp: number, long: number) => p.add(this.m[n].pose([m], (px, py, o) => {
      const u = clamp(Math.hypot(px - bx, py - by) / long), a = rad(Math.sin(this.wag - u * 0.9) * amp * u), c = Math.cos(a), q = Math.sin(a), dx = px - bx, dy = py - by;
      o[0] = bx + dx * c - dy * q;
      o[1] = by + dx * q + dy * c;
    }), r);
    if (this.does === "sit" || this.does === "jump") {
      const r = root(166, 330, 1, 1.18);
      tail("dogSitTail", r, ONE, 50, 292, 22, 60);
      p.add(this.m.dogSitBody.pose([ONE], (px, py, o) => {
        const up = step(320, 200, py);
        o[0] = px + (px - 170) * 0.018 * breath * up;
        o[1] = py - breath * 1.8 * up;
      }), r);
      const hd = mul(move(l.gx * 3 * this.dir, -breath * 1.8 + this.nod.x + pant), turn(rad(this.tilt.x + swing * 0.8), 184, 190));
      p.add(this.m.dogSitHead.pose([hd], ears(184, 24, 110)), r);
      if (shut || l.happy > 0.6) over(l.happy > 0.6 ? "dogSitGlad" : "dogSitShut", hd, r);
      this.spots = { head: at(mul(r, hd), 184, 116), body: at(r, 166, 250) };
    } else if (this.does === "back") {
      const r = root(130, 427);
      p.add(this.m.dogBack.pose([ONE], (px, py, o) => {
        const k = clamp(1 - Math.hypot(px - 166, py - 250) / 44), h = step(210, 150, py);
        o[0] = px + swing * 9 * k * (2 - k) + (px - 130) * 0.012 * breath + h * (Math.sin(t * 0.7) * 3 + this.tilt.x * 0.7 * step(190, 60, py)) + swing * 1.6 * step(200, 300, py) * step(420, 330, py);
        o[1] = py - breath * 1.6 * step(420, 260, py);
      }), r);
      this.spots = { head: at(r, 122, 110), body: at(r, 130, 300) };
    } else if (this.does === "stretch") {
      // front down, tail up: come and play
      const r = root(150, 272, -1, 1.2), hop = Math.max(0, Math.sin(t * 6)) * 3;
      p.add(this.m.dogBow.pose([ONE], (px, py, o) => {
        const u = step(100, 20, py) * step(190, 230, px), a = rad(swing * 15) * u, dx = px - 266, dy = py - 98, rear = step(140, 250, px) * step(270, 200, py), h = step(170, 130, px) * step(225, 180, py);
        o[0] = 266 + dx * Math.cos(a) - dy * Math.sin(a) + swing * 2.4 * rear;
        o[1] = 98 + dx * Math.sin(a) + dy * Math.cos(a) - hop * rear + h * (pant + this.nod.x * 0.5);
      }), r);
      this.spots = { head: at(r, 85, 125), body: at(r, 190, 170) };
    } else if (this.does === "sleep" || this.does === "loaf") {
      // flat on its belly, paws out in front, and asleep the chin on them
      const r = root(MID, G), low = 74, z = this.does === "sleep";
      const body = mul(move(0, low), grow(1.03, 0.9 + breath * 0.022, 170, 372));
      tail("dogTail", r, body, 58, 214, 16, 56);
      p.add(this.m.dogLegF2.pose([mul(move(26, 62), turn(rad(-74), 284, 350)), mul(move(26, 62), turn(rad(-80), 284, 350))]), r, 0.86);
      p.add(this.m.dogLegH.pose([mul(move(16, 84), turn(rad(-62), 50, 308)), mul(move(16, 84), turn(rad(-70), 50, 308))]), r);
      p.add(this.m.dogBody.pose([body]), r);
      p.add(this.m.dogLegF.pose([mul(move(44, 72), turn(rad(-72), 196, 336)), mul(move(44, 72), turn(rad(-80), 196, 336))]), r);
      const hd = z ? mul(move(20, low + 52 + breath * 1.6), turn(rad(8), ...NECK)) : mul(move(4, low - 4 - breath * 1.4 + this.nod.x + pant), turn(rad(this.tilt.x), ...NECK));
      p.add(this.m[z ? "dogHeadZ" : "dogHead"].pose([hd], ears(262, 24, 112)), r);
      if (!z && shut) over("dogShut", hd, r);
      this.spots = { head: at(mul(r, hd), 262, 140), body: at(mul(r, body), 120, 270) };
    } else {
      // on its short legs: at a walk they step one after the other, at a run in pairs
      const run = this.does === "run" || this.does === "pounce", ph = this.phase * PI2, w = this.does === "walk" || run ? 1 : 0, air = this.does === "pounce" ? clamp(this.up / 60) : 0;
      const r = root(MID, G), bob = w * (run ? -Math.abs(Math.sin(ph)) * 10 : -Math.abs(Math.sin(ph)) * 3.4), roll = w * Math.sin(ph + 0.5) * (run ? 3.4 : 1.4) - air * 10;
      const body = mul(move(0, bob), turn(rad(roll), 170, 300));
      const leg = (n: keyof typeof LEGS, dark: number) => {
        const [bx, by, off] = LEGS[n], f = (((this.phase + off) % 1) + 1) % 1, hind = n.startsWith("dogLegH"), a = w * Math.sin(f * PI2) * (run ? 34 : 23) + air * (hind ? 40 : -46), lift = w * Math.max(0, Math.cos(f * PI2)), [hx, hy] = at(body, bx, by);
        const top = mul(move(hx - bx, hy - by - bob * 0.8 - lift * (run ? 15 : 9)), turn(rad(-a), bx, by));
        p.add(this.m[n].pose([top, mul(top, turn(rad(lift * (run ? 46 : 32) * (hind ? 1 : 1.1)), bx, by + 44))]), r, dark);
      };
      leg("dogLegF2", 0.86);
      leg("dogLegH2", 0.86);
      tail("dogTail", r, body, 58, 214, 20, 56);
      leg("dogLegH", 1);
      p.add(this.m.dogBody.pose([body], (px, py, o) => void (o[0] = px + Math.sin(ph * 1 + px * 0.012) * 1.6 * w * step(400, 300, py))), r);
      leg("dogLegF", 1);
      const [nx, ny] = at(body, ...NECK), ahead = w > 0, pv = ahead ? AHEAD : NECK;
      const hd = mul(move(nx - pv[0], ny - pv[1] + this.nod.x * 0.7 + pant), turn(rad(roll * 0.3 + this.tilt.x + Math.sin(ph * 2) * 1.8 * w), ...pv));
      p.add(this.m[ahead ? "dogHeadS" : "dogHead"].pose([hd], ears(262, 24, 112)), r);
      if (shut) over(ahead ? "dogShutS" : "dogShut", hd, r);
      this.spots = { head: at(mul(r, hd), 270, 140), body: at(mul(r, body), 150, 280) };
    }
    return false;
  }
}
