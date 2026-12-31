/** Biscuit, her ginger cat: sits, watches, walks, pounces, curls up and purrs. */
import { at, clamp, grow, Mesh, mix, move, mul, ONE, patch, Spring, step, turn, type M, type Painter, type Sheet, type Weigh } from "./gl";
import { CAT_BOX, paintCat, type CatLook } from "./face";

const rad = (d: number) => (d * Math.PI) / 180;
export type CatDoes = "sit" | "walk" | "run" | "jump" | "sleep" | "back" | "loaf" | "stretch" | "pounce";

export class Cat {
  private m: Record<string, Mesh> = {};
  private eyes;
  does: CatDoes = "sit";
  dir: 1 | -1 = -1;
  phase = 0;
  look: CatLook = { open: 1, happy: 0, gx: 0, gy: 0, pupil: 1, meow: 0 };
  tilt = new Spring(0, 80, 11);
  nod = new Spring(0, 90, 12);
  sq = new Spring(0, 160, 12);
  up = 0;
  /** purring: a small quick tremble */
  purr = 0;
  ear = 0;
  private t = Math.random() * 9;
  private painted = "";
  private pop = new Spring(1, 170, 15);
  private was: CatDoes = "sit";
  spots = { head: [0, 0] as [number, number], body: [0, 0] as [number, number] };
  scale = 0.2;

  constructor(private sheet: Sheet, private g: CanvasRenderingContext2D, private k: number, private ox: number) {
    const add = (n: string, w?: Weigh, as = n) => (this.m[as] = new Mesh(sheet, n, w));
    for (const n of ["catHead", "catBody", "catBack", "catCurl", "catHeadS", "catLidS", "catWBody", "shadow"]) add(n);
    add("catTail");
    add("catTail", undefined, "tail2");
    for (const n of ["a", "b"]) add("catLeg", undefined, "leg" + n);
    for (const n of ["a", "b"]) add("catHind", undefined, "hind" + n);
    const [, , w, h] = CAT_BOX;
    this.eyes = patch(...CAT_BOX, [ox / g.canvas.width, 0, (ox + w * k) / g.canvas.width, (h * k) / g.canvas.height], 4, 4);
  }

  live(dt: number) {
    this.t += dt;
    this.tilt.to(this.tilt.x * 0 + this.lean, dt);
    this.nod.to(this.nodTo, dt);
    this.sq.to(0, dt);
    this.pop.to(1, dt);
    this.ear = Math.max(0, this.ear - dt * 4);
    if (this.does !== this.was) {
      // from one painting to another in a soft hop
      const soft = (d: CatDoes) => (d === "run" || d === "stretch" || d === "pounce" || d === "jump" ? "walk" : d);
      if (soft(this.does) !== soft(this.was)) this.pop.set(0.86);
      this.was = this.does;
    }
  }
  lean = 0;
  nodTo = 0;

  /** the dark spot under it, fainter and wider the higher it leaps */
  spotUnder(p: Painter, x: number, floor: number, high: number) {
    const s = this.scale, sh = this.m.shadow, [, , sw, , sx, sy] = this.sheet.parts.shadow, wide = { sit: 0.95, back: 0.95, loaf: 1, sleep: 1.42 }[this.does as string] ?? 1.1, h = clamp(high / (260 * s));
    for (const [w, d, t] of [[1.25, 0.45, 0.8], [0.86, 0.75, 0.52]]) p.add(sh.pose([mul(move(x, floor - 2 * s), mul(grow(s * wide * w * (1 + h * 0.5), s * t), move(-(sx + sw / 2), -(sy + 24))))]), ONE, 1, d * (1 - h * 0.75));
  }

  /** Draws the cat with its feet at (x, floor). True when its eyes were repainted. */
  draw(p: Painter, x: number, floor: number): boolean {
    const s = this.scale, t = this.t, pop = this.pop.x, shake = this.purr * Math.sin(t * 150) * 0.7, breath = Math.sin(t * (this.does === "sleep" ? 1.5 : 2.4)) * 0.5 + 0.5;
    const flip = this.dir;
    const root = (mx: number, my: number, f = 1) => mul(move(x + shake * s, floor - this.up * s), mul(grow(s * f * (2 - pop) * (1 - this.sq.x * 0.6), s * pop * (1 + this.sq.x)), move(-mx, -my)));
    let repaint = false;
    const l = this.look;
    if (this.does === "sit" || this.does === "loaf") {
      // it sits facing you, tail on the side it came from
      const r = root(572, 1364, flip > 0 ? 1 : -1), loaf = this.does === "loaf" ? 1 : 0;
      this.tail(this.m.catTail, r, 652, 1318, 0.6 + this.purr * 0.5);
      this.m.catBody.pose([ONE], (px, py, o) => {
        const up = step(1360, 1210, py);
        o[0] = px + (px - 572) * (0.02 * breath + 0.06 * loaf) * up;
        o[1] = py - breath * 2.2 * up + loaf * up * 34;
      });
      p.add(this.m.catBody, r);
      const hd = mul(move(l.gx * 2.4, -breath * 2 + loaf * 34 + this.nod.x), turn(rad(this.tilt.x), 572, 1204));
      this.m.catHead.pose([hd], (px, py, o) => {
        // an ear flicks
        if (py < 1112) o[0] = px + (px > 572 ? 1 : -1) * Math.sin(this.ear * 14) * this.ear * 7 * step(1112, 1066, py) * (px > 572 ? 1 : 0.2);
        const d = clamp(1 - ((px - 573) / 80) ** 2) * clamp(1 - ((py - 1145) / 70) ** 2);
        o[0] += l.gx * 5 * d;
        o[1] = py + l.gy * 4 * d;
      });
      p.add(this.m.catHead, r);
      repaint = this.paint();
      this.face(p, hd, r);
      this.spots = { head: at(mul(r, hd), 572, 1140), body: at(r, 572, 1280) };
    } else if (this.does === "back") {
      const r = root(1995, 1392, flip > 0 ? 1 : -1);
      this.m.catBack.pose([ONE], (px, py, o) => {
        const tip = step(2010, 2112, px) * step(1284, 1340, py), hd = step(1200, 1150, py);
        o[1] = py - tip * (Math.sin(t * 1.9) * 9 + 6) - breath * 1.8 * step(1390, 1200, py);
        o[0] = px + tip * Math.sin(t * 1.9 + 1) * 5 + hd * (Math.sin(t * 0.7) * 4 + this.tilt.x * 0.8 * step(1190, 1070, py)) + (py < 1100 && px > 1995 ? Math.sin(this.ear * 14) * this.ear * 6 : 0);
      });
      p.add(this.m.catBack, r);
      this.spots = { head: at(r, 1995, 1130), body: at(r, 1995, 1300) };
    } else if (this.does === "sleep") {
      const r = root(134, 152, flip > 0 ? 1 : -1);
      this.m.catCurl.pose([ONE], (_px, py, o) => void (o[1] = py - breath * 5 * step(150, 30, py)));
      p.add(this.m.catCurl, r);
      // its head rests on its paws
      const hd = mul(move(196 - 573, 96 - 1140 + breath * 1.4), mul(turn(rad(13), 573, 1140), grow(0.78, 0.78, 573, 1140)));
      this.m.catHead.pose([hd], (px, _py, o) => void (px > 600 && (o[0] = px + Math.sin(this.ear * 14) * this.ear * 5)));
      p.add(this.m.catHead, r);
      repaint = this.paint();
      this.face(p, hd, r);
      this.spots = { head: at(mul(r, hd), 573, 1140), body: at(r, 120, 90) };
    } else this.onTheMove(p, root);
    return repaint;
  }

  private tail(m: Mesh, r: M, bx: number, by: number, lively: number) {
    const t = this.t;
    m.pose([ONE], (px, py, o) => {
      // it curls from the root: each part a little later than the one before
      const u = clamp((by + 14 - py) / 140), a = (Math.sin(t * 1.7 - u * 2.1) * 0.2 + Math.sin(t * 0.61) * 0.1) * lively * u * u * 1.7;
      const c = Math.cos(a), s = Math.sin(a), dx = px - bx, dy = py - by;
      o[0] = bx + dx * c - dy * s;
      o[1] = by + dx * s + dy * c;
    });
    this.painter!.add(m, r);
  }
  painter?: Painter;

  /** walking, trotting, leaping and stretching, seen from the side */
  private onTheMove(p: Painter, rootOf: (x: number, y: number, f?: number) => M) {
    const t = this.t, run = this.does === "run" || this.does === "pounce", w = this.does === "walk" || run ? 1 : 0, ph = this.phase * Math.PI * 2, air = this.does === "jump" || this.does === "pounce" ? clamp(this.up / 60) : 0;
    const G = 224, SHORT = 0.74; // the ground, in the cat's own measures
    const r = rootOf(112, G, this.dir);
    const pitch = (run ? Math.sin(ph) * 5 : Math.sin(ph * 2) * 1.2) * w - air * 12 + (this.does === "stretch" ? 15 : 0);
    const body = mul(move(0, 62 + (run ? -Math.abs(Math.sin(ph)) * 9 : -Math.abs(Math.sin(ph)) * 2.5) * w), turn(rad(pitch), 70, 76));
    const legs = (hind: boolean, far: boolean) => {
      const base = hind ? [52, 70] : [168, 66], off = run ? (hind ? 0 : 0.42) + (far ? 0.09 : 0) : (hind ? 0 : 0.25) + (far ? 0.5 : 0);
      const f = (((this.phase + off) % 1) + 1) % 1, a = w * Math.sin(f * Math.PI * 2) * (run ? 34 : 21) + air * (hind ? 42 : -52) + (this.does === "stretch" && !hind ? -46 : 0);
      const lift = w * Math.max(0, Math.cos(f * Math.PI * 2)) * (run ? 16 : 11);
      const at0 = at(body, base[0], base[1]);
      const m = this.m[(hind ? "hind" : "leg") + (far ? "b" : "a")], [px, py, foot] = hind ? [34, 40, 126] : [1710, 1204, 1312];
      const reach = (G - 6 - at0[1]) / (foot - py) , k = this.does === "stretch" ? (hind ? 1 : 0.72) : air ? 0.95 : clamp(reach, 0.8, 1.12);
      m.pose([mul(move(at0[0] + (far ? 9 : 0) - px, at0[1] - py - lift * 0.7), mul(turn(rad(-a), px, py), grow(1, k, px, py)))], (x, y, o) => {
        // the lower leg folds as it is lifted
        const low = step(py + 34, py + 78, y);
        o[0] = x - lift * 1.1 * low;
        void o;
      });
      p.add(m, r, far ? 0.74 : 1);
    };
    legs(true, true);
    legs(false, true);
    // the tail stands up as it trots along
    const tb = at(body, 40, 50), tl = this.m.tail2, sway = Math.sin(t * (run ? 9 : 3.2));
    tl.pose([mul(move(tb[0] - 655, tb[1] - 1322), mul(turn(rad(-16 + pitch * 0.6 + (run ? -34 : 0) + (this.does === "stretch" ? 24 : 0)), 655, 1322), grow(-1, 1.06, 655, 1322)))], (x, y, o) => {
      const u = clamp((1322 - y) / 130);
      o[0] = x + sway * 9 * u * u;
    });
    p.add(tl, r);
    p.add(this.m.catWBody.pose([mul(body, grow(SHORT, 1, 112, 76))], (x, y, o) => void (o[1] = y + Math.sin(x * 0.02 + ph) * 1.6 * w)), r);
    legs(true, false);
    legs(false, false);
    const nb = at(body, 176, 38), hd = mul(move(nb[0] - 1692, nb[1] - 1148 + (this.does === "stretch" ? 12 : 0)), mul(turn(rad(pitch * 0.35 + this.tilt.x + this.nod.x * 0.6 + Math.sin(ph * 2) * 1.4 * w), 1692, 1148), grow(0.98, 0.98, 1692, 1148)));
    this.m.catHeadS.pose([hd]);
    p.add(this.m.catHeadS, r);
    if (this.look.open < 0.5) p.add(this.m.catLidS.pose([hd]), r);
    this.spots = { head: at(mul(r, hd), 1720, 1110), body: at(mul(r, body), 110, 70) };
  }

  private paint() {
    const l = this.look, key = [l.open, l.happy, l.gx, l.gy, l.pupil, l.meow].map((x) => Math.round(x * 24)).join();
    if (key === this.painted) return false;
    this.painted = key;
    paintCat(this.g, this.ox, this.k, l);
    return true;
  }
  private face(p: Painter, hd: M, r: M) {
    const f = this.eyes, l = this.look;
    for (let i = 0; i < f.n; i++) {
      const [a, b] = at(hd, f.rest[i * 2] + l.gx * 5, f.rest[i * 2 + 1] + l.gy * 4);
      f.now[i * 2] = a; f.now[i * 2 + 1] = b;
    }
    p.add(f, r, 1, 1, 1);
  }
}
