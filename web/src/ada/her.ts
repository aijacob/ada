/**
 * ADA herself: the painted character cut into pieces on a skeleton. Four paintings (front, three
 * quarters, side, back) become one figure that can turn all the way round, walk with her feet
 * planted, sit, dance and wave, with hair that has weight and wind in it.
 */
import { at, bone, clamp, grow, Mesh, mix, move, mul, ONE, patch, Spring, step, turn, type M, type Painter, type Sheet, type Weigh } from "./gl";
import { lipsOf, MOUTH, newLook, openness, OPEN_MOUTH, PAINTED, paintSideLid, SIDE, type Look, type Mix, type Mouth } from "./face";
import { Mask } from "./mask";
import { near, ROUND, type Moves } from "./moves";
import { cuff, farLie, Hand, HandForm, lieOf, type HandLike, type V3 } from "./fingers";
import { mouthAt, type Track } from "./speech";
import { LAP_GRIP, SIDE_GRIP, THINGS, THINGS_SIZE, type Grip } from "./things";

const PI = Math.PI, rad = (d: number) => (d * PI) / 180;
/** where the ground is on the painting, and how tall she stands above it */
const FLOOR = 1368;
export const TALL = FLOOR - 112;

/** What the body does. Angles in degrees; arms count outward from hanging straight down. */
export interface Pose {
  /** hips up (jump) and down (crouch), sideways */
  up: number; low: number; hip: number;
  lean: number; tilt: number; nod: number; look: number; shrug: number;
  /** right arm (on your left) and left arm: shoulder, elbow, wrist; in front of the body or behind */
  s1: number; e1: number; h1: number; f1: number;
  s2: number; e2: number; h2: number; f2: number;
  /** arms coming toward you look shorter, or longer: what upper and lower arm lose or gain (0: as painted) */
  u1: number; l1: number; u2: number; l2: number;
  /** legs apart, and each foot lifted */
  wide: number; k1: number; k2: number;
  /** sitting on an edge with legs hanging, or on the floor with knees up */
  edge: number; floor: number;
  /** legs swinging while she sits */
  sw1: number; sw2: number;
  /** squash and stretch */
  sq: number;
  /** walking: how much, and where in the step */
  walk: number;
  /** leaning over to one side while seen from the side (reaching down) */
  bend: number;
  reach: number;
  /** her shoulders and her hips tipping against each other, and each knee swinging in or out */
  sho: number; pel: number; n1: number; n2: number;
  /** each forearm rolled (0: thumbs a little forward; more turns the palm up), the wrist folded toward the palm, and how much the forearm comes toward you (-1 to 1) */
  r1: number; b1: number; z1: number; r2: number; b2: number; z2: number;
  /** lying back in the beanbag; there the arms (s, e, h) count forward and up from hanging down */
  bag: number;
  /** a foot tapping along */
  tap: number;
}
export const STAND: Pose = { up: 0, low: 0, hip: 0, lean: 0, tilt: 0, nod: 0, look: 0, shrug: 0, s1: 0, e1: 0, h1: 0, f1: 0, s2: 0, e2: 0, h2: 0, f2: 0, u1: 0, l1: 0, u2: 0, l2: 0, wide: 0, k1: 0, k2: 0, edge: 0, floor: 0, sw1: 0, sw2: 0, sq: 0, walk: 0, bend: 0, reach: 0, bag: 0, tap: 0, sho: 0, pel: 0, n1: 0, n2: 0, r1: 0, b1: 0, z1: 0, r2: 0, b2: 0, z2: 0 };
const KEYS = Object.keys(STAND) as (keyof Pose)[];
/** how quickly each joint follows, and how much it is held back (below 1 it swings past a little) */
const PACE: Partial<Record<keyof Pose, [number, number]>> = { s1: [1, 0.84], s2: [1, 0.84], u1: [1, 0.95], u2: [1, 0.95], e1: [0.66, 0.74], e2: [0.66, 0.74], l1: [0.66, 0.9], l2: [0.66, 0.9], h1: [0.42, 0.6], h2: [0.42, 0.6], lean: [0.72, 0.86], hip: [0.62, 0.9], low: [0.8, 0.9], tilt: [0.7, 0.78], nod: [1.15, 0.8], look: [1.25, 0.9], shrug: [0.9, 0.86], r1: [0.55, 0.8], r2: [0.55, 0.8], b1: [0.45, 0.66], b2: [0.45, 0.66], z1: [0.66, 0.95], z2: [0.66, 0.95] };
/** from her wrist to the tip of her middle finger, and how far her forearms are rolled when nothing turns them */
const PALM = 128, ROLL = 30;

// the joints, on the painting
const F = { root: [362, 846], waist: [362, 768], neck: [363, 446], s1: [241, 512], e1: [221, 671], w1: [214, 829], s2: [485, 512], e2: [507, 671], w2: [512, 829], h1: [302, 846], k1: [309, 1080], a1: [313, 1286], h2: [423, 846], k2: [415, 1080], a2: [413, 1286] } as Record<string, [number, number]>;
const D = { hip: [1597, 836], waist: [1602, 766], neck: [1604, 446], sh: [1562, 506], el: [1560, 672], wr: [1592, 832], knee: [1592, 1076], ankle: [1571, 1294], toe: [1668, 1350] } as Record<string, [number, number]>;
const MID = { F: 362, T: 1004, S: 1606, B: 2222 };

/** along a limb: which bone each height belongs to */
const limb = (cuts: [number, number][], first = 0): Weigh => (_x, y) => {
  const out: [number, number][] = [];
  let left = 1;
  cuts.forEach(([c, soft], i) => {
    const t = step(c - soft, c + soft, y);
    out.push([first + i, left * (1 - t)]);
    left *= t;
  });
  out.push([first + cuts.length, left]);
  return out;
};

/** how freely the hair hangs at each point: held at the parting and the face, loose at the ends */
interface Mane { mid: number; top: number; end: number; face: [number, number, number, number] | null }
const free = (h: Mane, x: number, y: number) => {
  let f = step(h.top, h.end, y);
  if (h.face) {
    const [cx, cy, rx, ry] = h.face, d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    f *= y > cy + ry * 0.75 ? 1 : step(1.02, 1.55, d);
  }
  return Math.pow(f, 1.15);
};

export interface Wind { gust: number; dir: number }

export class Her {
  private m: Record<string, Mesh> = {};
  private mask: Mask;
  private faceS;
  private loose: Record<string, Float32Array> = {};
  /** 0 faces you, 90 walks to the right, 180 turns her back */
  yaw = new Spring(0, 120, 19);
  pose: Pose = { ...STAND };
  private vel: Record<string, number> = {};
  look: Look = newLook();
  /** what is painted at the moment, so an unchanged face isn't painted again */
  private painted = "";
  // the hair: each side of it hangs on its own, in three lengths
  private lock = [new Spring(0, 60, 6), new Spring(0, 34, 4.4), new Spring(0, 60, 6), new Spring(0, 34, 4.4)];
  private bounce = new Spring(0, 90, 7);
  private headX = 0;
  private headA = 0;
  private headY = 0;
  private t = 0;
  phase = 0;
  /** her right hand (on your left) and her left one */
  private palms: [Hand, Hand];
  private cuff: ReturnType<typeof cuff>;
  /** what each hand does; null: what comes of the way it moves */
  hands: [HandLike | null, HandLike | null] = [null, null];
  /** what moving hands tend to: open when she explains, a pinch for something exact */
  way: HandLike = "easy";
  private wrists: { at: [number, number]; arm: V3; was: [number, number]; speed: number; sweep: number }[] = [0, 1].map(() => ({ at: [0, 0], arm: [0, 1, 0], was: [0, 0], speed: 0, sweep: 0 }));
  wind: Wind = { gust: 0, dir: 1 };
  /** a hand (or the mouse) going through her hair */
  ruffle = 0;
  talk: { track: Track; from: number; now: () => number } | null = null;
  view: "F" | "T" | "S" | "B" = "F";
  flip = 1;
  scale = 0.2;
  /** the top of her head and the middle of her face, in the window, for whoever wants to touch them */
  spots = { head: [0, 0] as [number, number], chest: [0, 0] as [number, number], hand: [0, 0] as [number, number], hip: [0, 0] as [number, number] };

  constructor(private sheet: Sheet, private art: CanvasImageSource, net: ArrayBuffer, hand: ArrayBuffer, private moves: Moves, private g: CanvasRenderingContext2D, private k: number) {
    this.mask = new Mask(sheet.face, net);
    const [wx, wy, ww, wh] = sheet.face.extra.white, form = new HandForm(sheet.hand, hand, [(wx + ww / 2) / sheet.face.size[0], (wy + wh / 2) / sheet.face.size[1]]);
    this.palms = [new Hand(form, true), new Hand(form, false)];
    this.cuff = cuff(form);
    const arm = (n: number) => limb([[672, 30], [829, 9]], n), leg = (n: number): Weigh => (x, y) => {
      const w = limb([[1080, 34], [1289, 8]], n)(x, y), t = step(800, 905, y);
      return [[0, 1 - t], ...w.map(([b, v]): [number, number] => [b, v * t])];
    };
    const add = (name: string, w?: Weigh) => (this.m[name] = new Mesh(sheet, name, w));
    // bones, front: 0 hips 1 chest 2 head 3-5 one arm 6-8 the other 9-11 one leg 12-14 the other
    add("hips");
    add("torso", (x, y) => [[2, step(446, 404, y) * step(60, 40, Math.abs(x - 363)) * 0.5], [1, 1]]);
    add("armL", arm(3)); add("armR", arm(6)); add("legL", leg(9)); add("legR", leg(12));
    for (const n of ["face", "hair"]) add(n, () => [[2, 1]]);
    // the side: 0 hips 1 chest 2 head 3-5 near arm 6-8 far arm 9-11 near leg 12-14 far leg
    add("torsoS", () => [[1, 1]]);
    add("armS", limb([[672, 28], [833, 9]], 3)); this.m.armS2 = new Mesh(sheet, "armS", limb([[672, 28], [833, 9]], 6));
    const legS = (n: number): Weigh => (x, y) => {
      const w = limb([[1078, 40], [1292, 10]], n)(x, y), t = step(770, 905, y + (x - 1597) * 0.35);
      return [[0, 1 - t], ...w.map(([b, v]): [number, number] => [b, v * t])];
    };
    add("legS", legS(9)); this.m.legS2 = new Mesh(sheet, "legS", legS(12));
    for (const n of ["faceS", "hairS"]) add(n, () => [[2, 1]]);
    // the hair underneath: it hardly moves, so no daylight shows between her back and the hair that swings
    this.m.hairS2 = new Mesh(sheet, "hairS", () => [[2, 1]]);
    // three quarters and behind: hips, chest and head
    const whole = (mid: number): Weigh => (x, y) => [[2, step(452, 420, y) * step(56, 40, Math.abs(x - mid))], [1, step(800, 740, y)], [0, step(740, 800, y)]];
    add("bodyT", whole(1012)); add("bodyB", whole(-999));
    for (const n of ["faceT", "hairT", "hairB"]) add(n, () => [[2, 1]]);
    this.m.mane = new Mesh(sheet, "hairB", () => [[2, 1]]);
    add("shadow");
    const mane: Record<string, Mane> = {
      hair: { mid: 362, top: 235, end: 545, face: [363, 300, 92, 112] }, hairT: { mid: 1004, top: 235, end: 560, face: [1048, 300, 74, 112] },
      hairS: { mid: 1560, top: 235, end: 610, face: [1690, 300, 62, 118] }, hairS2: { mid: 1560, top: 235, end: 610, face: [1690, 300, 62, 118] }, hairB: { mid: 2222, top: 250, end: 610, face: null }, mane: { mid: 2222, top: 250, end: 610, face: null },
    };
    for (const [n, h] of Object.entries(mane)) {
      const r = this.m[n].rest, f = (this.loose[n] = new Float32Array(this.m[n].n));
      for (let i = 0; i < f.length; i++) f[i] = free(h, r[i * 2], r[i * 2 + 1]);
    }
    const uv = (b: readonly number[]): [number, number, number, number] => [0, 0, (b[2] * k) / g.canvas.width, (b[3] * k) / g.canvas.height];
    this.faceS = patch(...SIDE.box, uv(SIDE.box), 2, 2);
  }

  /**
   * Ease the body toward a pose; quick for a jump, soft for a mood. A body doesn't move all at once:
   * the shoulder leads, the elbow follows and the hand comes last, swinging a little past its mark.
   * `recorded` poses move like that by themselves and are only followed closely.
   */
  ease(to: Partial<Pose>, dt: number, stiff = 95, recorded = false) {
    for (let left = dt; left > 0; left -= 0.016) {
      const h = Math.min(0.016, left);
      for (const k of KEYS) {
        const [pace, over] = recorded ? [1, 1] : (PACE[k] ?? [1, 0.84]), st = stiff * pace;
        // an arm comes round the shorter way
        const goal = to[k] ?? 0;
        if (ROUND.has(k)) this.pose[k] = near(this.pose[k], goal);
        const v = (this.vel[k] ?? 0) + ((goal - this.pose[k]) * st - (this.vel[k] ?? 0) * 2 * Math.sqrt(st) * over) * h;
        this.vel[k] = v;
        this.pose[k] += v * h;
      }
    }
  }

  /** One small step of time: hair, breath, and the shape of the mouth. */
  live(dt: number, moving: number) {
    this.t += dt;
    const t = this.t;
    // the wind comes and goes; a turn of the head or a step throws the hair the other way
    const gust = this.wind.gust, breeze = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1))) * 9 + gust * 46;
    const blow = breeze * this.wind.dir * (0.55 + 0.45 * Math.sin(t * 1.3)) + this.ruffle * 40;
    const pushed = blow - moving * 58;
    this.lock[0].to(pushed * 0.55, dt); this.lock[1].to(pushed, dt);
    this.lock[2].to(pushed * 0.5, dt); this.lock[3].to(pushed * 0.92, dt);
    this.bounce.to(0, dt);
    this.ruffle *= Math.exp(-dt * 3.2);
  }

  /** the soft movement of a head of hair: it swings, waves run down it, and the curls spring */
  private hairAt(name: string, mid: number, tame: number) {
    const f = this.loose[name], r = this.m[name].rest, t = this.t, amp = (5.5 + this.wind.gust * 13) * tame, [a, b, c, d] = this.lock, up = this.bounce.x;
    let i = 0;
    return (x: number, y: number, out: [number, number]) => {
      const k = f[i++];
      if (!k) return;
      const right = step(mid - 60, mid + 60, x), near = mix(a.x, c.x, right), far = mix(b.x, d.x, right);
      const wave = Math.sin(y * 0.021 - t * 2.5 + x * 0.012) * 0.62 + Math.sin(y * 0.043 - t * 3.7 + x * 0.031) * 0.38;
      const side = Math.abs(x - mid) / 200;
      const dx = (near * k * (1 - k * 0.4) + far * k * k) * tame + wave * amp * k * (0.6 + side);
      out[0] = x + dx;
      // hair that swings out also rises a little, and drops back with a spring
      out[1] = y - Math.abs(dx) * 0.16 * k - up * k + Math.cos(y * 0.025 - t * 2.1 + x * 0.02) * amp * 0.28 * k;
      void r;
    };
  }

  /** Which painting shows her at this angle, mirrored or not, and how narrow she looks in between. */
  private side() {
    let a = ((((this.yaw.x + 180) % 360) + 360) % 360) - 180;
    const flip = a < 0 ? -1 : 1;
    a = Math.abs(a);
    const [view, off, reach] = a < 22 ? ["F", a / 22, 0.12] : a < 66 ? ["T", Math.abs(a - 44) / 22, 0.1] : a < 122 ? ["S", Math.abs(a - 92) / 30, 0.2] : ["B", (180 - a) / 58, 0.34];
    // seen from the front she is never mirrored: there is writing on her shirt
    return { view: view as "F" | "T" | "S" | "B", flip: view === "F" ? 1 : flip, thin: 1 - (reach as number) * (off as number) ** 2 };
  }

  /** The dark spots where she touches the floor: one under each foot, one under the rest of her when she sits. */
  spotsUnder(p: Painter, x: number, floor: number) {
    const s = this.scale, q = this.pose, sh = this.m.shadow, [, , sw, , sx, sy] = this.sheet.parts.shadow, side = this.view === "S";
    if (q.edge > 0.5) return;
    const spot = (dx: number, wide: number, dark: number, tall = 0.62) => {
      sh.pose([mul(move(x + dx * s * this.flip, floor - 3 * s), mul(grow(s * wide, s * tall), move(-(sx + sw / 2), -(sy + 24))))]);
      p.add(sh, ONE, 1, dark);
    };
    const high = clamp(q.up / 260), near = 1 - high * 0.75, big = 1 + high * 0.7;
    spot(side ? 10 : 0, (1.5 + q.floor * 0.6) * big, 0.5 * near, 0.95);
    if (side) {
      const a = this.moves.step("x", this.phase) * CYCLE * q.walk, b = this.moves.step("x", this.phase + 0.5) * CYCLE * q.walk, f = q.floor;
      spot(mix(18 + b, 250, f), 1.05, 0.75 * near);
      spot(mix(18 + a, 40, f), 1.05 + f * 0.6, 0.75 * near);
    } else {
      spot(-68 - q.wide * 16 + q.hip * 0.3, 0.72 * big, 0.85 * near * (1 - q.k1 * 0.6));
      spot(64 + q.wide * 16 + q.hip * 0.3, 0.72 * big, 0.85 * near * (1 - q.k2 * 0.6));
    }
  }

  /** Draw her standing at (x, floor) in the window's own pixels. Returns true when her face was repainted. */
  draw(p: Painter, x: number, floor: number, dt: number): boolean {
    const s = this.scale, q = this.pose, { view, flip, thin } = this.side();
    this.view = view;
    this.flip = flip;
    if (this.talk) {
      const at_ = this.talk.now() - this.talk.from, open = mouthAt(this.talk.track, at_ + 0.03);
      const lm = this.look.mouth;
      const quick = 1 - Math.exp(-dt / 0.028);
      for (const k of ["o", "w", "r", "up", "lo", "t", "f", "p"] as const) lm[k] += (open[k] - lm[k]) * quick;
      if (at_ > this.talk.track.dur + 0.25) this.talk = null;
    }
    this.fingers(dt);
    const breath = Math.sin(this.t * 1.55) * 0.5 + 0.5;
    const root = mul(move(x, floor), mul(grow(s * flip * thin * (1 - q.sq * 0.6), s * (1 + q.sq)), move(-MID[view], -FLOOR)));
    let head: M, chest: M, hand: [number, number], repaint = false;
    const nod = q.nod, chestY = -breath * 2.6;
    if (view === "F" || view === "T" || view === "B") {
      const B: M[] = [], front = view === "F";
      const drop = q.low + q.edge * 0 + q.floor * 470;
      const hips = mul(move(q.hip, drop - q.up), ONE);
      const wx = front ? F.waist : ([MID[view], 768] as [number, number]), nx = front ? F.neck : ([view === "T" ? 1010 : 2222, 446] as [number, number]);
      chest = mul(hips, turn(rad(q.lean), wx[0], wx[1]));
      chest = mul(chest, move(0, chestY));
      // the hips tip under her, the shoulders the other way
      const basin = front ? mul(hips, turn(rad(q.pel * 0.8), F.root[0], F.root[1])) : hips;
      head = mul(chest, mul(turn(rad(q.tilt), nx[0], nx[1]), move(q.look * 3, nod * 9)));
      B[0] = basin; B[1] = chest; B[2] = head;
      if (front) {
        const yoke = mul(chest, turn(rad(q.sho * 0.85), 362, 520));
        const limbs = (sd: 1 | -1, S: number, E: number, H: number, U: number, V: number, n: number, sh: [number, number], el: [number, number], wr: [number, number]) => {
          const up = step(40, 135, S), base = mul(yoke, move(sd * 6 * up, -q.shrug * 16 - 15 * up)), way = (a: number, p: [number, number], r: [number, number], k: number): [number, number] => { const c = Math.cos(a), s = Math.sin(a), x = (r[0] - p[0]) * k, y = (r[1] - p[1]) * k; return [c * x - s * y, s * x + c * y]; };
          const a = rad(S) * sd, b = a + rad(E) * sd, d = way(a, sh, el, 1 + U), e: [number, number] = [sh[0] + d[0], sh[1] + d[1]], f = way(b, el, wr, 1 + V), w: [number, number] = [e[0] + f[0], e[1] + f[1]];
          B[n] = mul(base, bone(sh, el, sh, e));
          B[n + 1] = mul(base, bone(el, wr, e, w));
          B[n + 2] = mul(base, mul(move(w[0] - wr[0], w[1] - wr[1]), turn(b + rad(H) * sd, wr[0], wr[1])));
          this.wrist(sd > 0 ? 0 : 1, at(base, ...e), at(base, ...w), sd > 0 ? q.z1 : q.z2, dt);
        };
        limbs(1, q.s1, q.e1, q.h1, q.u1, q.l1, 3, F.s1, F.e1, F.w1);
        limbs(-1, q.s2, q.e2, q.h2, q.u2, q.l2, 6, F.s2, F.e2, F.w2);
        const legs = (sd: 1 | -1, n: number, h: [number, number], k: [number, number], a: [number, number], lift: number, sw: number) => {
          const hp = at(basin, h[0], h[1]);
          const foot: [number, number] = [a[0] - sd * q.wide * 16, a[1] - q.up - lift * 60];
          // standing: the knee gives when the hips come down
          let kn: [number, number] = [mix(hp[0], foot[0], 0.53) - sd * Math.min(26, (q.low + lift * 60) * 0.22) + (n === 9 ? q.n1 : q.n2) * 0.8, mix(hp[1], foot[1], 0.532)];
          let an = foot, wide = 1, wideS = 1;
          if (q.edge > 0.001) {
            // on an edge: thighs come toward you, shins hang and swing
            const kx = hp[0] - sd * 15, ky = hp[1] + 62, len = 200 - Math.abs(sw) * 12;
            kn = [mix(kn[0], kx, q.edge), mix(kn[1], ky, q.edge)];
            an = [mix(an[0], kx + sw * 22 + sd * 9, q.edge), mix(an[1], ky + len, q.edge)];
            wide = 1 + 0.2 * q.edge;
            wideS = 1 + 0.07 * q.edge;
          }
          if (q.floor > 0.001) {
            // on the floor: knees up in front of her
            const kx = h[0] + q.hip - sd * (8 + q.wide * 10), ky = 1286 - 176;
            kn = [mix(kn[0], kx, q.floor), mix(kn[1], ky, q.floor)];
            an = [mix(an[0], a[0] + q.hip - sd * 4 + sw * 5, q.floor), mix(an[1], 1286 + 4, q.floor)];
            wide = 1 + 0.12 * q.floor; wideS = 1 + 0.06 * q.floor;
          }
          B[n] = bone(h, k, hp, kn, wide);
          B[n + 1] = bone(k, a, kn, an, wideS);
          B[n + 2] = mul(move(an[0] - a[0], an[1] - a[1]), turn(rad(sw * 7 * q.edge) * 1, a[0], a[1]));
        };
        legs(1, 9, F.h1, F.k1, F.a1, q.k1, q.sw1);
        legs(-1, 12, F.h2, F.k2, F.a2, q.k2, q.sw2);
      }
      const turned = front ? Math.sin(rad(clamp(this.yaw.x, -22, 22))) : 0, bx = nx[0], breathe = (px: number, py: number, o: [number, number]) => {
        o[0] = px + (px - bx) * 0.012 * breath * step(780, 600, py) * step(440, 520, py);
        if (!front) return;
        // turning a little: her middle is nearer to you than her sides. And her shoulders tip
        o[0] += turned * 30 * clamp(1 - ((px - bx) / 118) ** 2) * step(430, 520, py);
        const t = rad(q.sho * 0.85) * step(700, 540, py) * step(436, 500, py);
        const dx = o[0] - 362, dy = py - 520;
        o[0] = 362 + dx - dy * t;
        o[1] = py + dx * t;
      };
      const turnBy = q.look;
      const faceSoft = (cx: number) => (px: number, py: number, o: [number, number]) => {
        // turning her head a little: what is nearer moves further
        const d = clamp(1 - ((px - cx) / 104) ** 2) * clamp(1 - ((py - 300) / 130) ** 2);
        o[0] = px + turnBy * 9 * d;
        o[1] = py + nod * 7 * d;
      };
      const hairBack = mul(head, mul(move(MID.F - 2222, 0), grow(0.97, 0.86, 2222, 120)));
      if (front) {
        // the loose hair behind her shoulders
        const back = this.m.mane;
        back.pose([ONE, ONE, hairBack], this.hairAt("mane", 2222, 0.55));
        p.add(back, root, 0.5);
        const legsOver = q.edge > 0.45 || q.floor > 0.45;
        const legsDraw = () => {
          p.add(this.m.legL.pose(B), root);
          p.add(this.m.legR.pose(B), root);
        };
        if (!legsOver) legsDraw();
        p.add(this.m.hips.pose(B), root);
        const armsDraw = (over: boolean) => {
          if (q.f1 >= 0.5 === over) this.arm(p, root, 0, () => p.add(this.m.armL.pose(B), root));
          if (q.f2 >= 0.5 === over) this.arm(p, root, 1, () => p.add(this.m.armR.pose(B), root));
        };
        p.add(this.m.torso.pose(B, breathe), root);
        if (q.edge > 0.45) legsDraw();
        armsDraw(false);
        if (q.floor > 0.45 && q.edge <= 0.45) legsDraw();
        p.add(this.m.face.pose(B, faceSoft(363)), root);
        this.mask.draw(p, this.look, mul(root, head), 0, turnBy, nod, s, 3);
        p.add(this.m.hair.pose(B, this.hairAt("hair", 362, 1)), root);
        this.holdingFront(p, root, chest, head, false);
        armsDraw(true);
        this.holdingFront(p, root, chest, head, true);
        hand = at(mul(root, B[8]), 520, 890);
      } else if (view === "T") {
        const far = mul(head, mul(move(1004 - 2222, 0), grow(0.95, 0.86, 2222, 120)));
        p.add(this.m.mane.pose([ONE, ONE, far], this.hairAt("mane", 2222, 0.55)), root, 0.5);
        p.add(this.m.bodyT.pose(B, breathe), root);
        p.add(this.m.faceT.pose(B, faceSoft(1050)), root);
        this.mask.draw(p, this.look, mul(root, head), 1, turnBy, nod, s, 3);
        p.add(this.m.hairT.pose(B, this.hairAt("hairT", 1004, 1)), root);
        hand = at(mul(root, chest), 880, 880);
      } else {
        p.add(this.m.bodyB.pose(B, breathe), root);
        p.add(this.m.hairB.pose(B, this.hairAt("hairB", 2222, 1.05)), root);
        hand = at(mul(root, chest), 2380, 880);
      }
    } else {
      this.sidePainted = false;
      ({ head, chest, hand } = this.fromTheSide(p, root, breath, dt));
      repaint = this.sidePainted;
    }
    const wh = mul(root, head), wc = mul(root, chest), cx = view === "S" ? 1640 : view === "T" ? 1048 : view === "B" ? 2222 : 363;
    this.spots = { head: at(wh, cx, 300), chest: at(wc, view === "S" ? 1620 : MID[view], 620), hand, hip: at(wc, MID[view], 800) };
    // the head's own movement throws the hair
    const [hx, hy] = at(head, cx, 300), ang = q.tilt + q.lean;
    if (dt > 0) {
      const vx = clamp((hx - this.headX) / dt / 900, -1.5, 1.5), va = clamp((ang - this.headA) / dt / 200, -1.5, 1.5), vy = clamp((hy - this.headY) / dt / 900, -2, 2);
      for (const l of this.lock) l.v -= (vx * 420 + va * 260) * dt * 6;
      this.bounce.v += vy * 900 * dt;
    }
    [this.headX, this.headY, this.headA] = [hx, hy, ang];
    return repaint;
  }

  /** Where a wrist is and which way its forearm points; and how fast it goes, for the fingers. */
  private wrist(i: 0 | 1, e: [number, number], w: [number, number], z: number, dt: number) {
    const a = this.wrists[i], d = Math.hypot(w[0] - e[0], w[1] - e[1]) || 1, k = Math.sqrt(Math.max(0, 1 - z * z));
    a.was = a.at;
    a.at = w;
    a.arm = [((w[0] - e[0]) / d) * k, ((w[1] - e[1]) / d) * k, z];
    if (dt > 0) {
      const vx = (w[0] - a.was[0]) / dt, vy = (w[1] - a.was[1]) / dt, l = this.lie(i), soft = 1 - Math.exp(-dt / 0.06);
      a.speed += (Math.min(2500, Math.hypot(vx, vy)) - a.speed) * soft;
      a.sweep += (clamp((vx * l.palm[0] + vy * l.palm[1]) / 1100, -1, 1) - a.sweep) * soft;
    }
  }
  /** seen from the side: how far each wrist is turned on the screen */
  private bent = [0, 0];
  private lie(i: 0 | 1) {
    const q = this.pose, side = this.view === "S";
    // from the side her palms face her legs
    if (side) return i ? farLie(this.wrists[1].arm, q.b2, this.bent[1]) : lieOf(this.wrists[0].arm, 12 + q.r1, q.b1, this.bent[0], true);
    return i ? lieOf(this.wrists[1].arm, ROLL + q.r2, q.b2, -q.h2, false) : lieOf(this.wrists[0].arm, ROLL + q.r1, q.b1, q.h1, true);
  }
  /** Her fingers, a little further on. */
  private fingers(dt: number) {
    this.palms.forEach((h, i) => {
      const w = this.wrists[i], high = step(790, 600, w.at[1]), moving = clamp(w.speed / 900), k = clamp(moving * 0.9 + high * 0.45);
      h.ease(this.hands[i] ?? (typeof this.way === "string" ? { loose: 1 - k, [this.way]: k } : { loose: 1 - k, ...Object.fromEntries(Object.entries(this.way).map(([n, x]) => [n, x! * k])) }), dt, w.sweep, this.hands[i] ? 150 : 90);
    });
  }
  /** An arm and its hand: the hand comes out of the sleeve, or stands before it when the arm points at you. */
  private arm(p: Painter, root: M, i: 0 | 1, sleeve: () => void, light = 1) {
    const w = this.wrists[i], z = w.arm[2], at: [number, number] = [w.at[0] - w.arm[0] * 7 * Math.abs(z), w.at[1] - w.arm[1] * 7 * Math.abs(z)], first = z < 0.6;
    const hand = () => this.palms[i].draw(p, root, at, this.lie(i), PALM, 3, light), hole = () => this.cuff(p, root, w.at, w.arm, 3, light);
    if (first) hole(), hand();
    sleeve();
    if (!first) hole(), hand();
  }

  /** Two bones reaching for a point, the joint between them bending the way a knee (or an elbow) does. */
  private reachFor(a: [number, number], l1: number, l2: number, to: [number, number], way: 1 | -1): [[number, number], [number, number]] {
    let dx = to[0] - a[0], dy = to[1] - a[1], d = Math.hypot(dx, dy);
    const max = l1 + l2 - 0.5;
    if (d > max) (dx *= max / d), (dy *= max / d), (d = max);
    d = Math.max(d, Math.abs(l1 - l2) + 1);
    const base = Math.atan2(dy, dx), k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    return [[a[0] + Math.cos(base - k * way) * l1, a[1] + Math.sin(base - k * way) * l1], [a[0] + dx, a[1] + dy]];
  }

  private fromTheSide(p: Painter, root: M, breath: number, dt: number) {
    const q = this.pose, B: M[] = [], w = q.walk, ph = this.phase;
    const TH = Math.hypot(D.knee[0] - D.hip[0], D.knee[1] - D.hip[1]), SH = Math.hypot(D.ankle[0] - D.knee[0], D.ankle[1] - D.knee[1]);
    const sit = q.floor, bag = clamp(q.bag, 0, 1.15);
    // where each foot is in its step, as a real one goes
    const real = (what: Parameters<Moves["step"]>[0], f = ph) => this.moves.step(what, f);
    const foot = (f: number) => ({ x: real("x", f) * CYCLE, y: real("y", f), pitch: real("pitch", f) });
    const f1 = foot(ph), f2 = foot(ph + 0.5);
    const bob = w * (real("bob") - 2);
    const hips = mul(move(q.hip - bag * 300, q.low + bob - q.up + sit * 452 + bag * 262), turn(rad(q.bend * 0.25 + w * 1.5 - bag * 30), D.hip[0], D.hip[1]));
    const chest = mul(mul(hips, turn(rad(w * (2.2 + real("lean")) + q.lean + q.bend - bag * 9), D.waist[0], D.waist[1])), move(0, -breath * 2.4));
    const head = mul(chest, mul(turn(rad(q.tilt - w * (2.6 - real("head") * 0.7) - q.bend * 0.55 + bag * 21), D.neck[0], D.neck[1]), move(0, q.nod * 6)));
    B[0] = hips; B[1] = chest; B[2] = head;
    const legs = (n: number, f: { x: number; y: number; pitch: number }, back: number) => {
      const hp = at(hips, D.hip[0], D.hip[1]);
      const pitch = rad(f.pitch * w), c = Math.cos(pitch), n_ = Math.sin(pitch);
      // the ankle is as high as it was recorded, and never so low that the toe or the heel goes through the floor
      const under = Math.max(...[D.toe, [1548, 1364]].map(([x, y]) => (x - D.ankle[0]) * n_ + (y - D.ankle[1]) * c)) - (D.toe[1] - D.ankle[1]) - 10 * (1 - w);
      const lift = Math.max(under, f.y * w * 0.9 - 4);
      let to: [number, number] = [D.ankle[0] + f.x * w + (1 - w) * back, D.ankle[1] - Math.max(0, lift) - q.up];
      let bend: 1 | -1 = 1;
      if (sit > 0.01) {
        // sitting on the floor, legs out in front, one knee a little higher
        to = [mix(to[0], D.hip[0] + 392 - back * 2.2, sit), mix(to[1], 1292 + 34 - Math.abs(back) * 0.2, sit)];
        bend = 1;
      }
      if (bag > 0.01) {
        // feet on the floor in front of the bag, one a little further out, knees up
        const near = n === 9, t = near ? Math.max(0, q.tap) : 0;
        to = [mix(to[0], D.ankle[0] + (near ? 66 : 4), bag), mix(to[1], D.ankle[1] - t * 6, bag)];
      }
      const [kn, an] = this.reachFor(hp, TH, SH, to, bend);
      B[n] = bone(D.hip, D.knee, hp, kn);
      B[n + 1] = bone(D.knee, D.ankle, kn, an);
      const toes = rad(-78 * sit - (n === 9 ? 13 * Math.max(0, q.tap) + 3 : 0) * bag);
      B[n + 2] = mul(move(an[0] - D.ankle[0], an[1] - D.ankle[1]), turn(pitch + toes, D.ankle[0], D.ankle[1]));
    };
    legs(9, f1, 10);
    legs(12, f2, -14);
    const arms = (n: number, s: number, e: number, h: number) => {
      B[n] = mul(chest, turn(rad(s), D.sh[0], D.sh[1]));
      B[n + 1] = mul(B[n], turn(rad(e), D.el[0], D.el[1]));
      B[n + 2] = mul(B[n + 1], turn(rad(h), D.wr[0], D.wr[1]));
      this.bent[n === 3 ? 0 : 1] = h;
    };
    // arms opposite the legs, the elbow and the hand a little later than the shoulder; forward is a negative turn when she faces right
    arms(3, mix(2, real("sn") * 1.15, w) - q.reach * 62 + sit * 30 * (1 - q.reach) - bag * q.s1, mix(-6, real("en"), w) - q.reach * 12 - sit * 12 * (1 - q.reach) - bag * q.e1, real("sn", ph - 0.09) * 0.5 * w + sit * 26 * (1 - q.reach) - bag * q.h1);
    arms(6, mix(-3, real("sx") * 1.15, w) + sit * 26 - bag * q.s2, mix(-9, real("ex"), w) - sit * 10 - bag * q.e2, real("sx", ph - 0.09) * 0.5 * w - bag * q.h2);
    for (const i of [0, 1] as const) this.wrist(i, at(B[i ? 6 : 3], D.el[0], D.el[1]), at(B[i ? 7 : 4], D.wr[0], D.wr[1]), 0, dt);
    const behind = mul(root, move(16, -4));
    this.arm(p, behind, 1, () => p.add(this.m.armS2.pose(B), behind, 0.8), 0.8);
    p.add(this.m.legS2.pose(B), mul(root, move(8, -7 * (1 - w))), 0.8);
    p.add(this.m.legS.pose(B), root);
    const mid = 1610;
    const under = this.hairAt("hairS2", 1560, 0.16);
    p.add(this.m.hairS2.pose(B, (x, y, o) => (under(x, y, o), void (o[0] += 24 * step(1640, 1570, x) * step(370, 440, y)))), root, 0.74);
    p.add(this.m.torsoS.pose(B, (x, y, o) => void (o[0] = x + (x > mid ? 3.2 : -1) * breath * step(760, 620, y) * step(450, 540, y))), root);
    p.add(this.m.faceS.pose(B), root);
    if (this.eye() < 0.98) {
      // the lid comes down over the painted eye
      this.repaintSide();
      const f = this.faceS;
      for (let i = 0; i < f.n; i++) [f.now[i * 2], f.now[i * 2 + 1]] = at(head, f.rest[i * 2], f.rest[i * 2 + 1]);
      p.add(f, root, 1, 1, 1);
    }
    if (this.holds && bag > 0.3) this.holding(p, root, B, step(0.45, 0.95, bag));
    this.arm(p, root, 0, () => p.add(this.m.armS.pose(B), root));
    p.add(this.m.hairS.pose(B, this.hairAt("hairS", 1560, 1 - bag * 0.5)), root);
    if (this.holds === "phones" && bag > 0.3) {
      // headphones go over the hair
      const f = this.thing("phonesS");
      p.add(this.lay(f, mul(head, mul(move(1574, 262), mul(turn(rad(-4)), grow(1, 1.1))))), root, 1, step(0.6, 0.98, bag), 2);
    }
    return { head, chest, hand: at(mul(root, B[5]), 1602, 900) };
  }
  private sidePainted = false;
  private repaintSide() {
    const open = this.eye(), happy = this.look.lidL[PAINTED.indexOf("laugh")], key = `side ${Math.round(open * 60)} ${Math.round(happy * 20)}`;
    if (key === this.painted) return;
    this.painted = key;
    this.sidePainted = true;
    paintSideLid(this.g, this.k, open, happy, this.sheet, this.art);
  }
  /** how open the eye is that you see from the side */
  private eye() {
    return openness(this.look.lidL, this.look.shutL);
  }

  /** what she has with her: a console, a phone, a book... or nothing */
  holds = "";
  /** how she holds it when you see her from the front */
  grip: Grip | null = null;
  /** how far it is there: it comes and goes softly */
  private there = 0;
  private last = "";
  private things: Record<string, ReturnType<typeof patch>> = {};
  private thing(n: string) {
    const [x, y, w, h] = THINGS[n], [W, H] = THINGS_SIZE;
    return (this.things[n] ??= patch(-w / 2, -h / 2, w, h, [x / W, y / H, (x + w) / W, (y + h) / H], 1, 1));
  }
  private art_(view: "S" | "F") {
    return this.holds in THINGS ? this.holds : this.holds + view in THINGS ? this.holds + view : "";
  }
  private lay(f: ReturnType<typeof patch>, m: M) {
    for (let i = 0; i < f.n; i++) {
      const [a, b] = at(m, f.rest[i * 2], f.rest[i * 2 + 1]);
      f.now[i * 2] = a; f.now[i * 2 + 1] = b;
    }
    return f;
  }
  /** In her near hand, held upright whatever the arm does. */
  private holding(p: Painter, root: M, B: M[], there: number) {
    const id = this.holds.replace(/\d$/, ""), n = this.art_("S"), lap = LAP_GRIP[id];
    if (lap && n) {
      const [x, y] = at(B[9], D.hip[0] + lap[1], mix(D.hip[1], D.knee[1], lap[0]));
      p.add(this.lay(this.thing(n), mul(move(x, y), mul(turn(rad(lap[2])), grow(lap[3], lap[3])))), root, 1, there, 2);
      return;
    }
    const spec = SIDE_GRIP[id];
    if (!spec || !n) return;
    const [dx, dy, tilt, size] = spec, [hx, hy] = at(B[5], 1600, 905);
    p.add(this.lay(this.thing(n), mul(move(hx + dx, hy + dy), mul(turn(rad(tilt)), grow(size, size)))), root, 1, there, 2);
  }
  /** Between her hands, or over her ears, when she faces you. */
  private holdingFront(p: Painter, root: M, chest: M, head: M, over: boolean) {
    const n = this.art_("F");
    if (!over) {
      if (this.holds !== this.last) (this.last = this.holds), (this.there = 0);
      this.there = n ? Math.min(1, this.there + 0.09) : 0;
    }
    if (!n) return;
    if (this.holds === "phones") {
      if (over) p.add(this.lay(this.thing(n), mul(head, move(363, 240))), root, 1, this.there, 2);
      return;
    }
    const g = this.grip;
    if (!g || (!!g.over || !!g.wrap) !== over) return;
    const k = g.size ?? 1;
    p.add(this.lay(this.thing(n), mul(chest, mul(move(g.at[0], g.at[1]), mul(turn(rad(g.tilt ?? 0)), grow(g.flip ? -k : k, k))))), root, 1, this.there, 2);
    if (g.wrap) for (const i of [0, 1] as const) this.palms[i].draw(p, root, this.wrists[i].at, this.lie(i), PALM, 3, 1, true);
  }
  /**
   * Both arms bent so that her wrists are where this wants them. Points on her chest. A hand close to
   * her body means an arm that comes toward you: it gets shorter instead of the elbow flying out.
   */
  hold(g: Grip): Partial<Pose> {
    const arm = (sd: 1 | -1, sh: [number, number], el: [number, number], wr: [number, number], to: [number, number]) => {
      const l1 = Math.hypot(el[0] - sh[0], el[1] - sh[1]), l2 = Math.hypot(wr[0] - el[0], wr[1] - el[1]);
      const dx = to[0] - sh[0], dy = to[1] - sh[1], d = Math.max(1, Math.min(l1 + l2 - 1, Math.hypot(dx, dy)));
      // the elbow: out to the side for a hand below it, hanging down for a hand at her face
      const high = step(585, 480, to[1]), full = Math.sqrt(Math.max(0, l1 * l1 - (d / 2) ** 2)) * mix(0.62, 1, step(190, 300, d)), px = (dy / d) * -sd * full, py = (dx / d) * sd * full;
      const k: [number, number] = [mix(sh[0] + dx / 2 + px, sh[0] - sd * 44, high), mix(sh[1] + dy / 2 + py, sh[1] + 128, high)];
      const near = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
      const up = near(((Math.atan2(k[1] - sh[1], k[0] - sh[0]) - Math.atan2(el[1] - sh[1], el[0] - sh[0])) / PI) * 180);
      const low = near(((Math.atan2(to[1] - k[1], to[0] - k[0]) - Math.atan2(wr[1] - el[1], wr[0] - el[0])) / PI) * 180);
      return [up * sd, near(low - up) * sd, clamp(Math.hypot(k[0] - sh[0], k[1] - sh[1]) / l1, 0.5, 1.2) - 1, clamp(Math.hypot(to[0] - k[0], to[1] - k[1]) / l2, 0.45, 1.4) - 1];
    };
    const [s1, e1, u1, v1] = arm(1, F.s1, F.e1, F.w1, g.w1), [s2, e2, u2, v2] = arm(-1, F.s2, F.e2, F.w2, g.w2);
    const deep = (v: number) => Math.sqrt(Math.max(0, 1 - Math.min(1, 1 + v) ** 2));
    return { s1, e1, u1, l1: v1, h1: g.h1 ?? 0, f1: 1, z1: deep(v1), r1: g.r1 ?? 30, b1: g.b1 ?? 0, s2, e2, u2, l2: v2, h2: g.h2 ?? 0, f2: 1, z2: deep(v2), r2: g.r2 ?? 30, b2: g.b2 ?? 0 };
  }

  /** Say something: the mouth follows the track from now on. */
  speak(track: Track, now: () => number = () => performance.now() / 1000) {
    this.talk = { track, from: now(), now };
  }
  hush() {
    this.talk = null;
  }
  /** Her mouth goes toward this blend; while she talks, the sounds shape it instead, in the mood it has. */
  setLips(to: Mix, dt: number, tau = 0.075) {
    const l = this.look, want = this.talk ? lipsOf(l.mouth, to) : to, k = 1 - Math.exp(-dt / (this.talk ? 0.018 : tau));
    for (let i = 0; i < want.length; i++) l.lips[i] += (want[i] - l.lips[i]) * k;
    if (!this.talk) for (const n of Object.keys(MOUTH) as (keyof Mouth)[]) l.mouth[n] += ((n === "o" ? OPEN_MOUTH.reduce((s, p) => s + to[PAINTED.indexOf(p)] * 0.4, 0) : MOUTH[n]) - l.mouth[n]) * k;
  }
}
/** half a step, on the painting: her feet stay where they land when she moves by this much */
export const STRIDE = 142;
/** how far one full cycle (two steps) carries her, in painting pixels */
export const CYCLE = (STRIDE * 2) / 0.6;
