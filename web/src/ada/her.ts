/**
 * ADA herself: the painted character cut into pieces on a skeleton. Four paintings (front, three
 * quarters, side, back) become one figure that can turn all the way round, walk with her feet
 * planted, sit, dance and wave, with hair that has weight and wind in it.
 */
import { at, bone, clamp, grow, Mesh, mix, move, mul, ONE, Painter, patch, Spring, step, turn, type M, type Sheet, type Weigh } from "./gl";
import { lipsOf, MOUTH, newLook, openness, OPEN_MOUTH, PAINTED, paintSideLid, SIDE, type Look, type Mix, type Mouth } from "./face";
import { Mask } from "./mask";
import { near, ROUND, type Moves, type Walk } from "./moves";
import { cuff, farLie, Hand, HandForm, lieOf, type HandLike, type V3 } from "./fingers";
import { mouthAt, type Track } from "./speech";
import { ADA, heightOn, type Build, type P } from "./build";
import { LAP_GRIP, SIDE_GRIP, THINGS, THINGS_SIZE, type Grip } from "./things";
import { blend3, type Arm3, type Joints3, type Leg3, type Solid } from "./solid";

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
  /** each foot put somewhere else (sideways, up), its knee moved from where it would be, and the foot turned */
  x1: number; y1: number; i1: number; j1: number; g1: number; x2: number; y2: number; i2: number; j2: number; g2: number;
  /** seen from the side: arms go where s and e say (forward and up from hanging) instead of swinging along */
  free: number;
}
export const STAND: Pose = { up: 0, low: 0, hip: 0, lean: 0, tilt: 0, nod: 0, look: 0, shrug: 0, s1: 0, e1: 0, h1: 0, f1: 0, s2: 0, e2: 0, h2: 0, f2: 0, u1: 0, l1: 0, u2: 0, l2: 0, wide: 0, k1: 0, k2: 0, edge: 0, floor: 0, sw1: 0, sw2: 0, sq: 0, walk: 0, bend: 0, reach: 0, bag: 0, tap: 0, sho: 0, pel: 0, n1: 0, n2: 0, r1: 0, b1: 0, z1: 0, r2: 0, b2: 0, z2: 0, x1: 0, y1: 0, i1: 0, j1: 0, g1: 0, x2: 0, y2: 0, i2: 0, j2: 0, g2: 0, free: 0 };
const KEYS = Object.keys(STAND) as (keyof Pose)[];
/** how quickly each joint follows, and how much it is held back (below 1 it swings past a little) */
const PACE: Partial<Record<keyof Pose, [number, number]>> = { s1: [1, 0.84], s2: [1, 0.84], u1: [1, 0.95], u2: [1, 0.95], e1: [0.66, 0.74], e2: [0.66, 0.74], l1: [0.66, 0.9], l2: [0.66, 0.9], h1: [0.42, 0.6], h2: [0.42, 0.6], lean: [0.72, 0.86], hip: [0.62, 0.9], low: [0.8, 0.9], tilt: [0.7, 0.78], nod: [1.15, 0.8], look: [1.25, 0.9], shrug: [0.9, 0.86], r1: [0.55, 0.8], r2: [0.55, 0.8], b1: [0.45, 0.66], b2: [0.45, 0.66], z1: [0.66, 0.95], z2: [0.66, 0.95] };
/** how far a forearm is rolled when nothing turns it; hanging, a little more: the thumb forward, the palm to the leg */
const rolled = (arm: V3) => 30 + 18 * step(0.5, 0.95, arm[1]);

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
/**
 * Across a joint: from the bone above it to the one below by way of a third that turns half as far. Cloth
 * and skin stretch over a bend like that; with two bones only, the joint folds like paper.
 */
const over = (t: number, above: number, half: number, below: number, share = 1): [number, number][] => [[above, share * Math.max(0, 1 - 2 * t)], [half, share * (1 - Math.abs(2 * t - 1))], [below, share * Math.max(0, 2 * t - 1)]];

/** how freely the hair hangs at each point: held at the parting and the face, loose at the ends */
type Mane = Build["mane"][string];
const free = (h: Mane, x: number, y: number) => {
  let f = step(h.top, h.end, y);
  if (h.face) {
    const [cx, cy, rx, ry] = h.face, d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    f *= y > cy + ry * 0.75 ? 1 : step(1.02, 1.55, d);
  }
  return Math.pow(f, 1.15);
};

/** the same pose, as somebody behind her sees it */
const FLIPS = ["lean", "tilt", "look", "hip", "sho", "pel", "n1", "n2", "x1", "x2", "i1", "i2", "g1", "g2"] as const;
const behind = (q: Pose): Pose => {
  const out = { ...q } as Record<string, number>, was = q as unknown as Record<string, number>;
  for (const k of ["s", "e", "h", "f", "u", "l", "k", "r", "b", "z", "sw", "n", "x", "y", "i", "j", "g"]) (out[k + 1] = was[k + 2]), (out[k + 2] = was[k + 1]);
  for (const k of FLIPS) out[k] = -out[k];
  return out as unknown as Pose;
};

export interface Wind { gust: number; dir: number }

export class Her {
  private m: Record<string, Mesh> = {};
  private mask: Mask;
  private faceS;
  private loose: Record<string, Float32Array> = {};
  /** 0 faces you, 90 walks to the right, 180 turns her back */
  yaw = new Spring(0, 78, 16);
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
  /** seen edge-on for a moment, as she turns from one painting of her to the next (0 to 1) */
  narrow = 0;
  talk: { track: Track; from: number; now: () => number } | null = null;
  view: "F" | "T" | "S" | "B" = "F";
  flip = 1;
  scale = 0.2;
  /** the top of her head and the middle of her face, in the window, for whoever wants to touch them */
  spots = { head: [0, 0] as [number, number], chest: [0, 0] as [number, number], hand: [0, 0] as [number, number], hip: [0, 0] as [number, number] };

  /** a height on ADA's painting, on this one */
  readonly y: (ada: number) => number;
  /** how far one full cycle (two steps) carries her, in painting pixels */
  private cycle0: number;
  /** her legs in space are their own length: with longer legs a step carries her further */
  get cycle(): number {
    return this.cycle0 * (this.solid ? this.solid.kl / this.solid.k : 1);
  }
  private walk: Walk;

  constructor(private sheet: Sheet, private art: CanvasImageSource, net: ArrayBuffer, hand: ArrayBuffer, private moves: Moves, private g: CanvasRenderingContext2D, private k: number, readonly b: Build = ADA) {
    this.mask = new Mask(sheet.face, net);
    const { F, D, mid } = b, Y = (this.y = heightOn(b));
    this.walk = b.walk ?? moves.m.walk;
    this.cycle0 = this.walk.stride * (Math.hypot(D.knee[0] - D.hip[0], D.knee[1] - D.hip[1]) + Math.hypot(D.ankle[0] - D.knee[0], D.ankle[1] - D.knee[1]));
    const [wx, wy, ww, wh] = sheet.face.extra.white, form = new HandForm(sheet.hand, hand, [(wx + ww / 2) / sheet.face.size[0], (wy + wh / 2) / sheet.face.size[1]], b.skin);
    this.palms = [new Hand(form, true), new Hand(form, false)];
    this.cuff = cuff(form);
    const add = (name: string, w?: Weigh, as = name) => name in sheet.parts && (this.m[as] = new Mesh(sheet, name, w));
    // bones, front: 0 hips 1 chest 2 head 3-5 one arm 6-8 the other 9-11 one leg 12-14 the other,
    // 15-17 what lies between: a shoulder that rides with its arm, half way round the shoulder, half way round the elbow; 18-20 the other
    /** how much a spot near the shoulder rides with it when it is lifted */
    const rides = (x: number, y: number, [sx, sy]: P) => step(96, 22, Math.hypot((x - sx) * 0.9, y - sy + 6));
    const torso: Weigh = (x, y) => {
      const l = rides(x, y, F.s1), r = rides(x, y, F.s2), n = step(F.neck[1], F.neck[1] - 42, y) * step(b.neck + 10, b.neck - 10, Math.abs(x - F.neck[0])) * 0.5;
      return [[2, n], [15, l], [18, r], [1, Math.max(0, 1 - l - r)]];
    };
    /** `open`: how far this spot is on the way from her jacket to her sleeve, seen from the side of it (1: sleeve) */
    const arm = (n: number, x3: number, sh: P, el: P, wr: P, open: (x: number, y: number) => number): Weigh => (x, y) => {
      const t = step(sh[1] - 34, sh[1] + 52, y) * open(x, y), u = step(el[1] - 46, el[1] + 46, y), v = step(wr[1] - 9, wr[1] + 9, y);
      if (u <= 0) return over(t, x3, x3 + 1, n);
      return [...over(u, n, x3 + 2, n + 1, 1 - v), [n + 2, v]];
    };
    const sleeve = () => 1;
    add("hips");
    add("torso", torso);
    add("armL", arm(3, 15, F.s1, F.e1, F.w1, sleeve)); add("armR", arm(6, 18, F.s2, F.e2, F.w2, sleeve));
    // over the seam lies one piece of the same cloth, from her chest well into the sleeve: it stretches, and nothing comes apart
    const seam = (sd: 1 | -1, sh: P) => (x: number, y: number) => mix(step(46, 4, (x - sh[0]) * sd), 1, step(b.sleeve + 8, b.sleeve - 2, (x - sh[0]) * sd) * step(sh[1] + b.pit - 24, sh[1] + b.pit, y));
    add("capL", arm(3, 15, F.s1, F.e1, F.w1, seam(1, F.s1))); add("capR", arm(6, 18, F.s2, F.e2, F.w2, seam(-1, F.s2)));
    const leg = (n: number, k: P, an: P): Weigh => (x, y) => {
      const w = limb([[k[1], 34], [an[1] + 3, 10]], n)(x, y), t = step(Y(800), Y(905), y);
      return [[0, 1 - t], ...w.map(([b_, v]): [number, number] => [b_, v * t])];
    };
    add("legL", leg(9, F.k1, F.a1)); add("legR", leg(12, F.k2, F.a2));
    for (const n of ["face", "hair", "glasses"]) add(n, () => [[2, 1]]);
    // the side: 0 hips 1 chest 2 head 3-5 near arm 6-8 far arm 9-11 near leg 12-14 far leg, 15 chest again, 16 and 17 between
    // the near arm's bones, 18-20 the far one's, 21 between thigh and shin and 22 her toes, 23 and 24 on the far leg
    add("torsoS", () => [[1, 1]]);
    add("armS", arm(3, 15, D.sh, D.el, D.wr, sleeve)); add("armS", arm(6, 18, D.sh, D.el, D.wr, sleeve), "armS2");
    const legS = (n: number, x2: number): Weigh => (x, y) => {
      const t = step(D.hip[1] - 66, D.hip[1] + 69, y + (x - D.hip[0]) * 0.35), u = step(D.knee[1] - 58, D.knee[1] + 58, y), v = step(D.ankle[1] - 16, D.ankle[1] + 10, y), toe = step(D.ball[0] - 16, D.ball[0] + 14, x) * step(D.ankle[1] - 2, D.ankle[1] + 14, y);
      return [[0, 1 - t], ...over(u, n, x2, n + 1, t * (1 - v)), [n + 2, t * v * (1 - toe)], [x2 + 1, t * v * toe]];
    };
    add("legS", legS(9, 21)); add("legS", legS(12, 23), "legS2");
    for (const n of ["faceS", "hairS", "glassesS"]) add(n, () => [[2, 1]]);
    // the hair underneath: it hardly moves, so no daylight shows between her back and the hair that swings
    add("hairS", () => [[2, 1]], "hairS2");
    // three quarters and behind: hips, chest and head
    const whole = (m: number): Weigh => (x, y) => [[2, step(F.neck[1] + 6, F.neck[1] - 26, y) * step(b.neck + 6, b.neck - 10, Math.abs(x - m))], [1, step(Y(800), Y(740), y)], [0, step(Y(740), Y(800), y)]];
    add("bodyT", whole(b.neckT[0] + 2)); add("bodyB", whole(-999));
    // somebody who dances is seen from behind in limbs as well: laid over the front, joint on joint
    if (add("torsoB", (x, y) => torso(x - mid.B + mid.F, y).map(([n, w]): [number, number] => [n === 2 ? 1 : n, w]))) {
      const back = (w: Weigh): Weigh => (x, y) => w(x - mid.B + mid.F, y);
      add("hipsB");
      add("armLB", back(arm(3, 15, F.s1, F.e1, F.w1, sleeve))); add("armRB", back(arm(6, 18, F.s2, F.e2, F.w2, sleeve)));
      add("capLB", back(arm(3, 15, F.s1, F.e1, F.w1, seam(1, F.s1)))); add("capRB", back(arm(6, 18, F.s2, F.e2, F.w2, seam(-1, F.s2))));
      add("legLB", back(leg(9, F.k1, F.a1))); add("legRB", back(leg(12, F.k2, F.a2)));
      for (const n of ["torsoB", "hipsB", "armLB", "armRB", "capLB", "capRB", "legLB", "legRB"]) if (this.m[n]) for (let i = 0; i < this.m[n].n; i++) this.m[n].rest[i * 2] -= mid.B - mid.F;
    }
    for (const n of ["faceT", "hairT", "hairB", "glassesT"]) add(n, () => [[2, 1]]);
    add("hairB", () => [[2, 1]], "mane");
    add("shadow");
    for (const [n, h] of Object.entries({ ...b.mane, hairS2: b.mane.hairS, mane: b.mane.hairB })) {
      if (!this.m[n]) continue;
      const r = this.m[n].rest, f = (this.loose[n] = new Float32Array(this.m[n].n));
      for (let i = 0; i < f.length; i++) f[i] = free(h, r[i * 2], r[i * 2 + 1]) * b.loose;
    }
    const uv = (q: readonly number[]): [number, number, number, number] => [0, 0, (q[2] * k) / g.canvas.width, (q[3] * k) / g.canvas.height];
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

  /** Put her exactly like this (or part of the way there), without anything trailing behind. */
  put(to: Partial<Pose>, w = 1, dt = 0) {
    for (const k of KEYS) {
      const goal = to[k] ?? 0, from = ROUND.has(k) ? near(this.pose[k], goal) : this.pose[k];
      this.pose[k] = w >= 1 ? goal : from + (goal - from) * (1 - Math.pow(1 - w, dt * 24));
      this.vel[k] = 0;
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
    this.narrow *= Math.exp(-dt * 16);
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
  private feet: [number, number] = [0, 0];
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
      const [a, b] = this.feet, f = q.floor;
      spot(mix(18 + b, 250, f), 1.05, 0.75 * near);
      spot(mix(18 + a, 40, f), 1.05 + f * 0.6, 0.75 * near);
    } else {
      spot(-68 - q.wide * 16 + q.hip * 0.3, 0.72 * big, 0.85 * near * (1 - q.k1 * 0.6));
      spot(64 + q.wide * 16 + q.hip * 0.3, 0.72 * big, 0.85 * near * (1 - q.k2 * 0.6));
    }
  }

  /** her body in space, when it has been loaded: then she is drawn from it, and not from her paintings */
  solid: Solid | null = null;
  /** which of the painter's pictures is the one of her body */
  static readonly SOLID = 4;
  private slab = patch(0, 0, 1, 1, [0, 0, 1, 1], 1, 1);
  private spin = new Spring(0, 70, 15);
  /** the sheet of her painted faces, and the small picture her face is painted on for her body in space */
  facesArt: CanvasImageSource | null = null;
  private facePaint: { c: HTMLCanvasElement; q: Painter } | null = null;
  /** how much each arm is held before her body: it comes there, and leaves, in a moment */
  private before = [0, 0];
  private beforeBy = 1;
  private cost = 0;
  private kept = false;
  private spun = false;
  /** Draw her standing at (x, floor) in the window's own pixels. Returns true when her face was repainted. */
  draw(p: Painter, x: number, floor: number, dt: number): boolean {
    if (this.solid) return this.drawSolid(p, x, floor, dt);
    const { view, flip, thin } = this.side(), s = this.scale, { F, mid: MID, neckT, face: C } = this.b, Y = this.y;
    // seen from behind, what is left and right changes places
    const back = view === "B" && !!this.m.torsoB, q = back ? behind(this.pose) : this.pose;
    this.view = view;
    this.away = back;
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
    const root = mul(move(x, floor), mul(grow(s * flip * thin * (1 - this.narrow * 0.5) * (1 - q.sq * 0.6), s * (1 + q.sq)), move(-(back ? MID.F : MID[view]), -FLOOR)));
    let head: M, chest: M, hand: [number, number], repaint = false;
    const nod = q.nod, chestY = -breath * 2.6;
    if (view === "F" || view === "T" || view === "B") {
      const B: M[] = [], front = view === "F" || back, sfx = back ? "B" : "";
      const drop = q.low + q.edge * 0 + q.floor * 470;
      const hips = mul(move(q.hip, drop - q.up), ONE);
      const wx: P = front ? F.waist : [MID[view], F.waist[1]], nx: P = front ? F.neck : view === "T" ? neckT : [MID.B, F.neck[1]];
      chest = mul(hips, turn(rad(q.lean), wx[0], wx[1]));
      chest = mul(chest, move(0, chestY));
      // the hips tip under her, the shoulders the other way
      const basin = front ? mul(hips, turn(rad(q.pel * 0.8), F.root[0], F.root[1])) : hips;
      head = mul(chest, mul(turn(rad(q.tilt), nx[0], nx[1]), move(q.look * 3, nod * 9)));
      B[0] = basin; B[1] = chest; B[2] = head;
      if (front) {
        const yoke = mul(chest, turn(rad(q.sho * 0.85), MID.F, F.s1[1] + 8));
        const limbs = (sd: 1 | -1, S: number, E: number, H: number, U: number, V: number, n: number, m: number, sh: P, el: P, wr: P) => {
          // a shoulder goes up with its arm, a little at first and most of the way once the arm is level
          const up = step(15, 135, S), base = mul(yoke, move(sd * 7 * up, -q.shrug * 16 - 19 * up)), way = (a: number, p: P, r: P, k: number): P => { const c = Math.cos(a), s = Math.sin(a), x = (r[0] - p[0]) * k, y = (r[1] - p[1]) * k; return [c * x - s * y, s * x + c * y]; };
          const a = rad(S) * sd, b = a + rad(E) * sd, d = way(a, sh, el, 1 + U), e: P = [sh[0] + d[0], sh[1] + d[1]], f = way(b, el, wr, 1 + V), w: P = [e[0] + f[0], e[1] + f[1]];
          B[n] = mul(base, bone(sh, el, sh, e));
          B[n + 1] = mul(base, bone(el, wr, e, w));
          B[n + 2] = mul(base, mul(move(w[0] - wr[0], w[1] - wr[1]), turn(b + rad(H) * sd, wr[0], wr[1])));
          B[m] = base;
          B[m + 1] = mul(base, turn(a / 2, sh[0], sh[1]));
          B[m + 2] = mul(base, mul(move(e[0] - el[0], e[1] - el[1]), turn(a + (rad(near(E, 0)) * sd) / 2, el[0], el[1])));
          this.wrist(sd > 0 === !back ? 0 : 1, at(base, ...e), at(base, ...w), (sd > 0 ? q.z1 : q.z2) * (back ? -1 : 1), dt);
        };
        limbs(1, q.s1, q.e1, q.h1, q.u1, q.l1, 3, 15, F.s1, F.e1, F.w1);
        limbs(-1, q.s2, q.e2, q.h2, q.u2, q.l2, 6, 18, F.s2, F.e2, F.w2);
        const legs = (sd: 1 | -1, n: number, h: [number, number], k: [number, number], a: [number, number], lift: number, sw: number, [fx, fy, jx, jy, g]: number[]) => {
          const hp = at(basin, h[0], h[1]);
          const foot: [number, number] = [a[0] - sd * q.wide * 16 + fx, a[1] - q.up - lift * 60 - fy];
          // standing: the knee gives when the hips come down
          let kn: [number, number] = [mix(hp[0], foot[0], 0.53) - sd * Math.min(26, (q.low + lift * 60) * 0.22) + (n === 9 ? q.n1 : q.n2) * 0.8 + jx, mix(hp[1], foot[1], 0.532) - jy];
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
            const kx = h[0] + q.hip - sd * (8 + q.wide * 10), ky = a[1] - 176;
            kn = [mix(kn[0], kx, q.floor), mix(kn[1], ky, q.floor)];
            an = [mix(an[0], a[0] + q.hip - sd * 4 + sw * 5, q.floor), mix(an[1], a[1] + 4, q.floor)];
            wide = 1 + 0.12 * q.floor; wideS = 1 + 0.06 * q.floor;
          }
          B[n] = bone(h, k, hp, kn, wide);
          B[n + 1] = bone(k, a, kn, an, wideS);
          B[n + 2] = mul(move(an[0] - a[0], an[1] - a[1]), turn(rad(sw * 7 * q.edge + g), a[0], a[1]));
        };
        legs(1, 9, F.h1, F.k1, F.a1, q.k1, q.sw1, [q.x1, q.y1, q.i1, q.j1, q.g1]);
        legs(-1, 12, F.h2, F.k2, F.a2, q.k2, q.sw2, [q.x2, q.y2, q.i2, q.j2, q.g2]);
      }
      const turned = view === "F" ? Math.sin(rad(clamp(this.yaw.x, -22, 22))) : 0, bx = nx[0], [y0, y1, y2, y3] = [Y(440), Y(520), Y(600), Y(780)], breathe = (px: number, py: number, o: [number, number]) => {
        o[0] = px + (px - bx) * 0.012 * breath * step(y3, y2, py) * step(y0, y1, py);
        // turning a little: her middle is nearer to you than her sides
        if (front) o[0] += turned * 30 * clamp(1 - ((px - bx) / 118) ** 2) * step(Y(430), y1, py);
      };
      /** the round of a shoulder keeps its size while the arm goes up */
      const round = (S: number, sh: P, sd: 1 | -1) => {
        const k = 13 * Math.sin(rad(clamp(S, 0, 90)));
        return (px: number, py: number, o: [number, number]) => {
          const t = step(sh[1] - 34, sh[1] + 52, py), out = clamp(((sh[0] - px) * sd + 14) / 34);
          o[0] = px - sd * k * 4 * t * (1 - t) * out;
        };
      };
      const turnBy = q.look;
      const faceSoft = (cx: number) => (px: number, py: number, o: [number, number]) => {
        // turning her head a little: what is nearer moves further
        const d = clamp(1 - ((px - cx) / 104) ** 2) * clamp(1 - ((py - C.F[1]) / 130) ** 2);
        o[0] = px + turnBy * 9 * d;
        o[1] = py + nod * 7 * d;
      };
      const hairBack = mul(head, mul(move(MID.F - MID.B, 0), grow(0.97, 0.86, MID.B, 120)));
      if (front) {
        // the loose hair behind her shoulders
        if (!back) p.add(this.m.mane.pose([ONE, ONE, hairBack], this.hairAt("mane", MID.B, 0.55)), root, 0.5);
        const legsOver = q.edge > 0.45 || q.floor > 0.45;
        const legsDraw = () => {
          p.add(this.m["legL" + sfx].pose(B), root);
          p.add(this.m["legR" + sfx].pose(B), root);
        };
        const armsDraw = (over: boolean) => {
          for (const i of [0, 1] as const) {
            if ((i ? q.f2 : q.f1) >= 0.5 !== over) continue;
            const [S, sh, sd] = i ? ([q.s2, F.s2, -1] as const) : ([q.s1, F.s1, 1] as const), soft = round(S, sh, sd), cap = this.m[(i ? "capR" : "capL") + sfx];
            this.arm(p, root, back ? ((1 - i) as 0 | 1) : i, () => (p.add(this.m[(i ? "armR" : "armL") + sfx].pose(B, soft), root), cap && p.add(cap.pose(B, soft), root)));
          }
        };
        // from behind, an arm held in front of her is hidden by all of her
        if (back) armsDraw(true);
        if (!legsOver) legsDraw();
        p.add(this.m["hips" + sfx].pose(B), root);
        p.add(this.m["torso" + sfx].pose(B, breathe), root);
        if (q.edge > 0.45) legsDraw();
        armsDraw(false);
        if (q.floor > 0.45 && q.edge <= 0.45) legsDraw();
        if (back) p.add(this.m.hairB.pose([ONE, ONE, mul(head, move(MID.F - MID.B, 0))], this.hairAt("hairB", MID.B, 1.05)), root);
        else {
        p.add(this.m.face.pose(B, faceSoft(C.F[0])), root);
        this.mask.draw(p, this.look, this.on(root, head, 0), 0, turnBy, nod, s, 3);
        if (this.m.glasses) p.add(this.m.glasses.pose(B, (x, y, o) => ((o[0] = x + turnBy * 9), (o[1] = y + nod * 7))), root);
        p.add(this.m.hair.pose(B, this.hairAt("hair", MID.F, 1)), root);
        this.holdingFront(p, root, chest, head, false);
        armsDraw(true);
        this.holdingFront(p, root, chest, head, true);
        }
        hand = at(mul(root, B[8]), F.w2[0] + 8, F.w2[1] + 61);
      } else if (view === "T") {
        const far = mul(head, mul(move(MID.T - MID.B, 0), grow(0.95, 0.86, MID.B, 120)));
        p.add(this.m.mane.pose([ONE, ONE, far], this.hairAt("mane", MID.B, 0.55)), root, 0.5);
        p.add(this.m.bodyT.pose(B, breathe), root);
        p.add(this.m.faceT.pose(B, faceSoft(C.T[0] + 2)), root);
        this.mask.draw(p, this.look, this.on(root, head, 1), 1, turnBy, nod, s, 3);
        if (this.m.glassesT) p.add(this.m.glassesT.pose(B, (x, y, o) => ((o[0] = x + turnBy * 9), (o[1] = y + nod * 7))), root);
        p.add(this.m.hairT.pose(B, this.hairAt("hairT", MID.T, 1)), root);
        hand = at(mul(root, chest), MID.T - 124, F.w1[1] + 51);
      } else {
        p.add(this.m.bodyB.pose(B, breathe), root);
        p.add(this.m.hairB.pose(B, this.hairAt("hairB", MID.B, 1.05)), root);
        hand = at(mul(root, chest), MID.B + 158, F.w1[1] + 51);
      }
    } else {
      this.sidePainted = false;
      ({ head, chest, hand } = this.fromTheSide(p, root, breath, dt));
      repaint = this.sidePainted;
    }
    const wh = mul(root, head), wc = mul(root, chest), cx = view === "B" ? (back ? MID.F : MID.B) : C[view][0], cy = C[view === "B" ? "F" : view][1];
    this.spots = { head: at(wh, cx, cy), chest: at(wc, view === "S" ? MID.S + 14 : back ? MID.F : MID[view], Y(620)), hand, hip: at(wc, back ? MID.F : MID[view], Y(800)) };
    // the head's own movement throws the hair
    const [hx, hy] = at(head, cx, cy), ang = q.tilt + q.lean;
    if (dt > 0) {
      const vx = clamp((hx - this.headX) / dt / 900, -1.5, 1.5), va = clamp((ang - this.headA) / dt / 200, -1.5, 1.5), vy = clamp((hy - this.headY) / dt / 900, -2, 2);
      for (const l of this.lock) l.v -= (vx * 420 + va * 260) * dt * 6;
      this.bounce.v += vy * 900 * dt;
    }
    [this.headX, this.headY, this.headA] = [hx, hy, ang];
    return repaint;
  }

  /** Her face is one net for everybody, in ADA's measures: from there onto this head. */
  private on(root: M, head: M, turned: 0 | 1): M {
    const f = this.b.fit, m = mul(root, head);
    return f ? mul(m, turned ? f.T : f.F) : m;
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
  /** seen from behind */
  private away = false;
  /** seen from the side: how far each wrist is turned on the screen */
  private bent = [0, 0];
  /** what a wrist does by itself: it gives under the weight of the hand and stays behind when the arm moves */
  private limp = [0, 1].map(() => ({ b: 0, d: 0, vb: 0, vd: 0 }));
  private lie(i: 0 | 1, bare = false) {
    const q = this.pose, side = this.view === "S", l = this.limp[i], b = (i ? q.b2 : q.b1) + (bare ? 0 : l.b), d = bare ? 0 : l.d;
    // from the side her palms face her legs
    if (side) return i ? farLie(this.wrists[1].arm, b, this.bent[1]) : lieOf(this.wrists[0].arm, 12 + q.r1, b, this.bent[0], true, d);
    const arm: V3 = [...this.wrists[i].arm];
    // seen from behind: the hand as it would be from the front, turned round
    if (this.away) (arm[0] *= -1), (arm[2] *= -1);
    const l0 = i ? lieOf(arm, rolled(arm) + q.r2, b, -q.h2, false, d) : lieOf(arm, rolled(arm) + q.r1, b, q.h1, true, d);
    if (this.away) for (const v of [l0.along, l0.palm, l0.thumb]) (v[0] *= -1), (v[2] *= -1);
    return l0;
  }
  /**
   * Her fingers and wrists, a little further on. A relaxed hand follows its weight: palm down it sags at
   * the wrist and closes, palm up it falls open, hanging it straightens (Neff and Seidel measured by how
   * much, and that it takes about 0.4 s to settle).
   */
  private fingers(dt: number) {
    this.palms.forEach((h, i) => {
      const w = this.wrists[i], busy = this.hands[i], high = step(this.y(790), this.y(600), w.at[1]), moving = clamp(w.speed / 900), k = clamp(moving * 0.9 + high * 0.8), l = this.limp[i], lie = this.lie(i as 0 | 1, true);
      const level = 1 - Math.abs(lie.along[1]), down = lie.palm[1], free = busy ? 0.3 : 1;
      const sag = (22 * Math.max(0, down) - 9 * Math.max(0, -down)) * level * free - w.sweep * 24 * (busy ? 0.6 : 1), droop = 17 * clamp(-lie.thumb[1]) * level * free;
      for (let left = dt; left > 0; left -= 0.016) {
        const t = Math.min(0.016, left), st = 110, damp = 2 * Math.sqrt(st) * 0.72;
        l.vb += ((sag - l.b) * st - l.vb * damp) * t;
        l.b += l.vb * t;
        l.vd += ((droop - l.d) * st - l.vd * damp) * t;
        l.d += l.vd * t;
      }
      const curl = busy ? 1 : 1 - 0.34 * clamp(lie.along[1]) + 0.2 * Math.max(0, down) * level - 0.34 * Math.max(0, -down) * level;
      h.ease(busy ?? (typeof this.way === "string" ? { loose: 1 - k, [this.way]: k } : { loose: 1 - k, ...Object.fromEntries(Object.entries(this.way).map(([n, x]) => [n, x! * k])) }), dt, w.sweep, busy ? 130 : 60, curl);
    });
  }
  /** Her joints in space, read from the same pose she is painted from when she faces you (or shows her back). */
  private front3(q: Pose): Joints3 {
    const { F } = this.b, P = this.palms;
    const arm = (sd: 1 | -1, S: number, E: number, H: number, U: number, V: number, z: number, f: number, sh: P, el: P, wr: P): Arm3 => {
      const a = rad(S) * sd, b = a + rad(E) * sd, c = b + rad(H) * sd, front = (this.before[sd > 0 ? 0 : 1] += (clamp(f) - this.before[sd > 0 ? 0 : 1]) * this.beforeBy);
      const on = (ang: number, p: P, r: P, len: number, depth: number): [number, number, number] => {
        const l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1, x = (r[0] - p[0]) / l, y = (r[1] - p[1]) / l, co = Math.cos(ang), si = Math.sin(ang);
        return [(co * x - si * y) * len, -(si * x + co * y) * len, depth];
      };
      // a recording's limbs are a little shorter or longer from one picture to the next: only an arm that is clearly
      // shorter is one that comes toward you
      const real = (x: number) => 1 - Math.max(0, 1 - x - 0.14) / 0.86;
      const lu = real(clamp(1 + U, 0.2, 1)), lf = real(clamp(1 + V, 0.15, 1));
      // an arm seen shorter comes toward you: elbows are hardly ever behind her
      let zu = Math.sqrt(1 - lu * lu), zf = Math.abs(z) > 0.001 ? z : Math.sqrt(1 - lf * lf);
      // held before her, an arm is before her: it doesn't pass through her body
      zu += front * Math.max(0, 0.22 - zu); zf += front * Math.max(0, 0.5 - zf);
      // hanging, an arm hangs a little away from her, and a little before her
      const hang = step(0.8, 0.97, Math.cos(a)) * (1 - front);
      zu += hang * Math.max(0, 0.06 - zu); zf += hang * Math.max(0, 0.2 - zf);
      const u = on(a, sh, el, Math.sqrt(Math.max(0.02, 1 - zu * zu)), zu), fo = on(b, el, wr, Math.sqrt(Math.max(0.02, 1 - zf * zf)), zf);
      if (hang > 0.001) {
        // a painted arm hangs as her sheet shows it, away from her; a body's arm hangs from its shoulder: nearly straight
        // down, the forearm a little inward and forward of that
        const uo = -sd * u[0], fo_ = -sd * fo[0];
        u[0] = -sd * mix(uo, Math.min(uo, 0.07), hang); fo[0] = -sd * mix(fo_, Math.min(fo_, 0.0), hang);
        for (const v of [u, fo]) { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; }
      }
      return { u, f: fo, ...this.hand3(sd > 0 ? 0 : 1, fo, q) };
    };
    const drop = q.low + q.floor * 470 - q.up;
    const leg = (sd: 1 | -1, h: P, a: P, lift: number, sw: number, fx: number, fy: number, jx: number, g: number): Leg3 => {
      let x = -sd * q.wide * 16 + fx, y = q.up + lift * 60 + fy, z = 0, hint: [number, number, number] = [(-sd * Math.min(26, (q.low + lift * 60) * 0.22) + jx) / 70, 0, 1];
      if (q.edge > 0.001) {
        // on an edge: thighs come toward you, shins hang and swing
        const len = 200 - Math.abs(sw) * 12;
        x = mix(x, h[0] + q.hip - sd * 15 + sw * 22 + sd * 9 - a[0], q.edge); y = mix(y, a[1] - (h[1] + drop + 62 + len), q.edge); z = mix(z, 190, q.edge);
      }
      if (q.floor > 0.001) {
        // on the floor she sits cross-legged: knees out to her sides and low, each foot tucked in before the other leg
        x = mix(x, q.hip + sd * 96 + sw * 5, q.floor); y = mix(y, 14 + sd * 5, q.floor); z = mix(z, 142 + sd * 26, q.floor); hint = [mix(hint[0], -sd * 1.7, q.floor), q.floor * 0.3, mix(1, 0.45, q.floor)];
      }
      // her legs are not as far apart as a recording's: a stance narrows, and each knee goes the way its foot stands
      const wide = x * sd < 0 ? x * 0.62 : x;
      return { at: [wide, y, z], hint: [hint[0] + (wide / 150) * (1 - q.floor), hint[1], hint[2]], pitch: -24 * q.floor, turn: (-g * 0.6 + wide * 0.12) * (1 - q.floor) - sd * 38 * q.floor };
    };
    return {
      pelvis: [q.hip, -drop, 0], pelvisRot: [0, q.pel * 0.8, 0], chestRot: [0, q.lean + q.sho * 0.85, 0], headRot: [q.nod * 9, q.tilt, q.look * 36],
      arms: [arm(1, q.s1, q.e1, q.h1, q.u1, q.l1, q.z1, q.f1, F.s1, F.e1, F.w1), arm(-1, q.s2, q.e2, q.h2, q.u2, q.l2, q.z2, q.f2, F.s2, F.e2, F.w2)],
      legs: [leg(1, F.h1, F.a1, q.k1, q.sw1, q.x1, q.y1, q.i1, q.g1), leg(-1, F.h2, F.a2, q.k2, q.sw2, q.x2, q.y2, q.i2, q.g2)],
      shrug: q.shrug, fingers: [P[0].now, P[1].now], squash: q.sq,
    };
  }
  /** A hand at the end of this forearm: where its fingers point and which way its palm faces, as her painted hands decide it. */
  private hand3(i: 0 | 1, f: [number, number, number], q: Pose): { h: [number, number, number]; palm: [number, number, number] } {
    // on the painting: x to your right, y down, toward you
    const arm: V3 = [f[0], -f[1], f[2]], l = this.limp[i], b = (i ? q.b2 : q.b1) + l.b;
    const L = i ? lieOf(arm, rolled(arm) + q.r2, b, -q.h2, false, l.d) : lieOf(arm, rolled(arm) + q.r1, b, q.h1, true, l.d);
    return { h: [L.along[0], -L.along[1], L.along[2]], palm: [L.palm[0], -L.palm[1], L.palm[2]] };
  }
  /** The same from the pose she is painted from when seen from the side: walking, sitting, leaning back. */
  private side3(q: Pose): Joints3 {
    const w = q.walk, ph = this.phase, { D } = this.b, W = this.walk, P = this.palms;
    const TH = Math.hypot(D.knee[0] - D.hip[0], D.knee[1] - D.hip[1]), SH = Math.hypot(D.ankle[0] - D.knee[0], D.ankle[1] - D.knee[1]);
    const sit = q.floor, bag = clamp(q.bag, 0, 1.15), resting = Math.max(sit, bag);
    const real = (what: Exclude<keyof Walk, "stride">, f = ph) => at_(W[what], f);
    const down = ([x, y]: P, l: number, a: number): P => [x - Math.sin(a) * l, y + Math.cos(a) * l], lies = (a: P, b: P) => Math.atan2(a[0] - b[0], b[1] - a[1]);
    const leg = (f: number, back: number) => {
      const lean = back / (TH + SH), th = mix(lies(D.hip, D.knee) - lean, rad(-real("hip", f)), w), sh = mix(lies(D.knee, D.ankle) - lean, rad(real("knee", f) - real("hip", f)), w), ft = w * rad(real("knee", f) - real("hip", f) - real("ankle", f));
      const hp: P = [D.hip[0] + w * real("px", f), D.hip[1] + w * real("py", f)], kn = down(hp, TH, th), an = down(kn, SH, sh), c = Math.cos(ft), n = Math.sin(ft);
      const under = ([x, y]: P): P => [an[0] + (x - D.ankle[0]) * c - (y - D.ankle[1]) * n, an[1] + (x - D.ankle[0]) * n + (y - D.ankle[1]) * c];
      return { hp, an, ft, low: Math.max(under(D.heel)[1], under(D.ball)[1]) };
    };
    const one = leg(ph, 10), two = leg(ph + 0.5, -14);
    const drop = (1 - resting) * (D.ball[1] - Math.max(one.low, two.low));
    const px = q.hip - bag * 300, py = q.low + drop - q.up + sit * 452 + bag * 262, pitch = q.bend * 0.25 + w * 1.5 - bag * 30;
    const legs = (near: boolean, f: typeof one, back: number): Leg3 => {
      const [fx, fy, g] = near ? [q.x1, q.y1, q.g1] : [q.x2, q.y2, q.g2];
      let an: P = [f.an[0] + q.hip, f.an[1] + drop + q.low - q.up], ft = f.ft, hint: [number, number, number] = [0, 0, 1];
      if (resting > 0.01 || q.low > 1 || q.free > 0.01) {
        an = [D.ankle[0] + back + fx, D.ankle[1] - q.up - fy];
        if (sit > 0.01) (an = [mix(an[0], D.hip[0] + 392 - back * 2.2, sit), mix(an[1], D.ankle[1] + 32 - Math.abs(back) * 0.2, sit)]), (hint = [0, sit * 2, 1]);
        const t = near ? Math.max(0, q.tap) : 0;
        if (bag > 0.01) (an = [mix(an[0], D.ankle[0] + (near ? 66 : 4), bag), mix(an[1], D.ankle[1] - t * 6, bag)]), (hint = [0, Math.max(hint[1], bag * 1.5), 1]);
        ft = rad(g - 78 * sit - (near ? 13 * Math.max(0, q.tap) + 3 : 0) * bag);
      }
      // on the painting she looks to the right: that way is forward, and down the page is down
      return { at: [0, -(an[1] - D.ankle[1]), an[0] - D.ankle[0] - back * (1 - w) * (1 - resting)], hint, pitch: (ft / PI) * 180, turn: 0 };
    };
    const arms = (first: boolean, s: number, e: number, h: number): Arm3 => {
      const f = q.free;
      if (f > 0) (s = mix(s, -(first ? q.s1 : q.s2), f)), (e = mix(e, -(first ? q.e1 : q.e2), f)), (h *= 1 - f);
      const a0 = lies(D.sh, D.el), b0 = lies(D.el, D.wr), out = first ? -0.1 : 0.1;
      const dir = (a: number): [number, number, number] => [out, -Math.cos(a), -Math.sin(a)];
      const fo = dir(-b0 + rad(s + e));
      return { u: dir(-a0 + rad(s)), f: fo, ...this.hand3(first ? 0 : 1, fo, { ...q, h1: 0, h2: 0 }) };
    };
    const chest = pitch + w * (2.2 + real("lean")) + q.lean + q.bend - bag * 9, head = q.tilt - w * (2.6 - real("head") * 0.7) - q.bend * 0.55 + bag * 21 + q.nod * 8;
    return {
      pelvis: [0, -py - (w * (real("py", ph) + real("py", ph + 0.5))) / 2, px + (w * (real("px", ph) + real("px", ph + 0.5))) / 2], pelvisRot: [pitch, 0, 0], chestRot: [chest, 0, w * real("sn") * 0.22], headRot: [head, 0, q.look * 30 - w * real("sn") * 0.2],
      arms: [arms(true, mix(2, real("sn") * 1.15, w) - q.reach * 62 + sit * 30 * (1 - q.reach) - bag * q.s1, mix(-6, real("en"), w) - q.reach * 12 - sit * 12 * (1 - q.reach) - bag * q.e1, real("sn", ph - 0.09) * 0.3 * w + sit * 26 * (1 - q.reach) - bag * q.h1),
        arms(false, mix(-3, real("sx") * 1.15, w) + sit * 26 - bag * q.s2, mix(-9, real("ex"), w) - sit * 10 - bag * q.e2, real("sx", ph - 0.09) * 0.3 * w - bag * q.h2)],
      legs: [legs(true, one, 10), legs(false, two, -14)],
      shrug: q.shrug, fingers: [P[0].now, P[1].now], squash: q.sq,
    };
  }
  /** her left for her right: what the side view shows nearest is the other side of her when she looks the other way */
  private static mirror3(j: Joints3): Joints3 {
    const fx = (v: [number, number, number]): [number, number, number] => [-v[0], v[1], v[2]], ro = (v: [number, number, number]): [number, number, number] => [v[0], -v[1], -v[2]];
    const arm = (a: Arm3): Arm3 => ({ u: fx(a.u), f: fx(a.f), h: fx(a.h), palm: a.palm && fx(a.palm) }), leg = (l: Leg3): Leg3 => ({ at: fx(l.at), hint: fx(l.hint), pitch: l.pitch, turn: -l.turn });
    return { ...j, pelvis: fx(j.pelvis), pelvisRot: ro(j.pelvisRot), chestRot: ro(j.chestRot), headRot: ro(j.headRot), arms: [arm(j.arms[1]), arm(j.arms[0])], legs: [leg(j.legs[1]), leg(j.legs[0])], fingers: [j.fingers[1], j.fingers[0]] };
  }
  /** Where all of her is in space right now, whichever way she is turned. */
  joints(): Joints3 {
    let a = ((((this.yaw.x + 180) % 360) + 360) % 360) - 180;
    const left = a < 0;
    a = Math.abs(a);
    // facing you or showing her back her pose is read one way, from the side another; in between she is on her way from one to the other
    const sideways = step(24, 62, a) * (1 - step(118, 142, a));
    let j = this.front3(this.pose);
    if (sideways > 0.001) {
      const s = this.side3(this.pose);
      j = blend3(j, left ? Her.mirror3(s) : s, sideways);
    }
    return j;
  }
  /** Draw her from her body in space. */
  private drawSolid(p: Painter, x: number, floor: number, dt: number): boolean {
    const so = this.solid!, s = this.scale, { F, D, mid: MID } = this.b;
    const a0 = ((((this.yaw.x + 180) % 360) + 360) % 360) - 180, a = Math.abs(a0);
    this.view = a < 22 ? "F" : a < 66 ? "T" : a < 122 ? "S" : "B";
    this.away = this.view === "B";
    this.flip = this.view === "F" ? 1 : a0 < 0 ? -1 : 1;
    if (this.talk) {
      const at_ = this.talk.now() - this.talk.from, open = mouthAt(this.talk.track, at_ + 0.03), lm = this.look.mouth, quick = 1 - Math.exp(-dt / 0.028);
      for (const k of ["o", "w", "r", "up", "lo", "t", "f", "p"] as const) lm[k] += (open[k] - lm[k]) * quick;
      if (at_ > this.talk.track.dur + 0.25) this.talk = null;
    }
    this.fingers(dt);
    // her face: the painted one, with all it does, painted fresh and laid into the skin of her head
    if (so.face && this.facesArt) {
      const fp = (this.facePaint ??= (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 512;
        const q = new Painter(c);
        q.texture(0, this.art as TexImageSource, true);
        q.texture(3, this.facesArt as TexImageSource, true);
        return { c, q };
      })());
      const F = this.b.fit?.F ?? ONE, half = so.face.half ?? 175, a168 = so.face.p168 ?? [362.3, 274.8], z = fp.c.width / (2 * half);
      const onto = mul(move(fp.c.width / 2, fp.c.height / 2), mul(grow(z, z), move(-a168[0], -a168[1])));
      fp.q.begin();
      this.mask.draw(fp.q, this.look, mul(onto, F), 0, 0, 0, z * Math.sqrt(Math.abs(F[0] * F[3] - F[1] * F[2])), 3);
      // glasses are painted on her face only where her body has none of its own
      if (this.m.glasses && !so.ownGlasses) fp.q.add(this.m.glasses.pose([ONE, ONE, ONE]), onto);
      fp.q.end([]);
      so.setFace(fp.c);
    }
    // where drawing her costs much, every other picture of her is kept for two
    const t0 = performance.now(), keep = this.cost > 7 && (this.kept = !this.kept);
    this.beforeBy = dt > 0 ? 1 - Math.exp(-dt / 0.22) : 1;
    if (!keep) so.pose(this.joints(), dt * (this.cost > 7 ? 2 : 1));
    // she turns as a body turns: quickly, but through every angle on the way
    if (!this.spun) this.spin.set(this.yaw.x), (this.spun = true);
    this.spin.to(near(this.yaw.x, this.spin.x), dt);
    if (!keep) {
      p.texture(Her.SOLID, so.draw(this.spin.x, s), false);
      this.cost += (performance.now() - t0 - this.cost) * 0.05;
    }
    const fr = so.frame, d = this.slab;
    const x0 = x - fr.x, y0 = floor - fr.y;
    d.now.set([x0, y0, x0 + fr.w, y0, x0, y0 + fr.h, x0 + fr.w, y0 + fr.h]);
    p.add(d, ONE, 1, 1, Her.SOLID);
    const on = (n: Parameters<Solid["spot"]>[0], off?: [number, number, number]): [number, number] => { const [u, v] = so.spot(n, off); return [x0 + u, y0 + v]; };
    const head = on("Head", [0, 0.16, 0.02]), chest = on("Spine", [0, -0.02, 0]), hip = on("Hips"), right = on("RightHand", [0, 0.07, 0]), left = on("LeftHand", [0, 0.07, 0]);
    // the hand that is nearer to you is the one things are done with
    this.spots = { head, chest, hand: this.view === "S" && this.flip < 0 ? left : right, hip };
    // where her wrists are on her painting, for what she holds
    const root = mul(move(x, floor), mul(grow(s, s), move(-MID.F, -FLOOR))), back = (q: [number, number]): [number, number] => [(q[0] - x) / s + MID.F, (q[1] - floor) / s + FLOOR];
    const w1 = back(on("RightHand")), w2 = back(on("LeftHand")), e1 = back(on("RightForeArm")), e2 = back(on("LeftForeArm"));
    this.wrist(0, e1, w1, 0, dt); this.wrist(1, e2, w2, 0, dt);
    const c = back(chest), h = back(on("Head")), chestM = move(c[0] - MID.F, c[1] - this.y(560)), headM = move(h[0] - F.neck[0], h[1] - (F.neck[1] - 60));
    if (this.view === "S" || this.view === "T") {
      const bag = clamp(this.pose.bag, 0, 1.15);
      if (this.holds && bag > 0.3) {
        const B: M[] = [], near = this.flip < 0 ? "Left" : "Right", k = back(on(`${near}UpLeg`)), wr = back(on(`${near}Hand`));
        // on the side painting she looks to the right: a thing in her lap or her hand goes where those are now
        B[9] = move(k[0] - D.hip[0], k[1] - D.hip[1]); B[5] = move(wr[0] - D.wr[0], wr[1] - D.wr[1] - 30);
        this.holding(p, mul(root, grow(this.flip, 1, MID.F, 0)), B.map((m) => (m ? mul(grow(this.flip, 1, MID.F, 0), m) : m)), step(0.45, 0.95, bag));
      }
    } else if (this.view === "F") {
      this.holdingFront(p, root, chestM, headM, false);
      this.holdingFront(p, root, chestM, headM, true);
    }
    this.headX = head[0]; this.headY = head[1];
    return false;
  }

  /** An arm and its hand: the hand comes out of the sleeve, or stands before it when the arm points at you. */
  private arm(p: Painter, root: M, i: 0 | 1, sleeve: () => void, light = 1) {
    const w = this.wrists[i], z = w.arm[2], at: [number, number] = [w.at[0] - w.arm[0] * 7 * Math.abs(z), w.at[1] - w.arm[1] * 7 * Math.abs(z)], first = z < 0.6;
    const hand = () => this.palms[i].draw(p, root, at, this.lie(i), this.b.palm, 3, light);
    if (first) this.cuff(p, root, w.at, w.arm, 3, light), hand();
    sleeve();
    if (!first) hand();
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
    const q = this.pose, B: M[] = [], w = q.walk, ph = this.phase, { D } = this.b, W = this.walk, Y = this.y;
    const TH = Math.hypot(D.knee[0] - D.hip[0], D.knee[1] - D.hip[1]), SH = Math.hypot(D.ankle[0] - D.knee[0], D.ankle[1] - D.knee[1]);
    const sit = q.floor, bag = clamp(q.bag, 0, 1.15), resting = Math.max(sit, bag);
    const real = (what: Exclude<keyof Walk, "stride">, f = ph) => at_(W[what], f);
    /** a bone from here, this long, turned this far from hanging straight down (clockwise) */
    const down = ([x, y]: P, l: number, a: number): P => [x - Math.sin(a) * l, y + Math.cos(a) * l], lies = (a: P, b: P) => Math.atan2(a[0] - b[0], b[1] - a[1]);
    // each leg in its step: the angles people walk with, from the hip down
    const leg = (f: number, back: number) => {
      const lean = back / (TH + SH), th = mix(lies(D.hip, D.knee) - lean, rad(-real("hip", f)), w), sh = mix(lies(D.knee, D.ankle) - lean, rad(real("knee", f) - real("hip", f)), w), ft = w * rad(real("knee", f) - real("hip", f) - real("ankle", f)), toes = w * rad(Math.max(0, real("toe", f)));
      const hp: P = [D.hip[0] + w * real("px", f), D.hip[1] + w * real("py", f)], kn = down(hp, TH, th), an = down(kn, SH, sh), c = Math.cos(ft), n = Math.sin(ft);
      const under = ([x, y]: P): P => [an[0] + (x - D.ankle[0]) * c - (y - D.ankle[1]) * n, an[1] + (x - D.ankle[0]) * n + (y - D.ankle[1]) * c];
      const ball = under(D.ball), tip: P = [ball[0] + (D.toe[0] - D.ball[0]) * Math.cos(ft - toes), ball[1] + (D.toe[0] - D.ball[0]) * Math.sin(ft - toes)];
      return { hp, kn, an, ft, toes, low: Math.max(under(D.heel)[1], ball[1], tip[1]) };
    };
    const one = leg(ph, 10), two = leg(ph + 0.5, -14);
    // she is as high as the foot that carries her
    const drop = (1 - resting) * (D.ball[1] - Math.max(one.low, two.low));
    const hips = mul(move(q.hip - bag * 300, q.low + drop - q.up + sit * 452 + bag * 262), turn(rad(q.bend * 0.25 + w * 1.5 - bag * 30), D.hip[0], D.hip[1]));
    const chest = mul(mul(hips, turn(rad(w * (2.2 + real("lean")) + q.lean + q.bend - bag * 9), D.waist[0], D.waist[1])), move(0, -breath * 2.4));
    const head = mul(chest, mul(turn(rad(q.tilt - w * (2.6 - real("head") * 0.7) - q.bend * 0.55 + bag * 21), D.neck[0], D.neck[1]), move(0, q.nod * 6)));
    B[0] = hips; B[1] = B[15] = B[18] = chest; B[2] = head;
    const legs = (n: number, m: number, f: typeof one, back: number) => {
      let { kn, an, ft, toes } = f, hp: P = [f.hp[0] + q.hip, f.hp[1] + drop + q.low - q.up];
      kn = [kn[0] + q.hip, kn[1] + drop + q.low - q.up];
      an = [an[0] + q.hip, an[1] + drop + q.low - q.up];
      const near = n === 9, [fx, fy, g] = near ? [q.x1, q.y1, q.g1] : [q.x2, q.y2, q.g2];
      if (resting > 0.01 || q.low > 1 || q.free > 0.01) {
        // feet stay on the floor, and the knees find their place
        hp = at(hips, D.hip[0], D.hip[1]);
        let to: P = [D.ankle[0] + back + fx, D.ankle[1] - q.up - fy];
        // sitting on the floor, legs out in front, one knee a little higher
        if (sit > 0.01) to = [mix(to[0], D.hip[0] + 392 - back * 2.2, sit), mix(to[1], D.ankle[1] + 32 - Math.abs(back) * 0.2, sit)];
        // feet on the floor in front of the bag, one a little further out, knees up
        const t = near ? Math.max(0, q.tap) : 0;
        if (bag > 0.01) to = [mix(to[0], D.ankle[0] + (near ? 66 : 4), bag), mix(to[1], D.ankle[1] - t * 6, bag)];
        [kn, an] = this.reachFor(hp, TH, SH, to, 1);
        ft = rad(g - 78 * sit - (near ? 13 * Math.max(0, q.tap) + 3 : 0) * bag);
        toes = 0;
      }
      const shin = lies(kn, an) - lies(D.knee, D.ankle), thigh = lies(hp, kn) - lies(D.hip, D.knee);
      B[n] = bone(D.hip, D.knee, hp, kn);
      B[n + 1] = bone(D.knee, D.ankle, kn, an);
      B[n + 2] = mul(move(an[0] - D.ankle[0], an[1] - D.ankle[1]), turn(ft, D.ankle[0], D.ankle[1]));
      B[m] = mul(move(kn[0] - D.knee[0], kn[1] - D.knee[1]), turn((shin + thigh) / 2, D.knee[0], D.knee[1]));
      B[m + 1] = mul(B[n + 2], turn(-toes, D.ball[0], D.ball[1]));
      return an[0] - D.ankle[0];
    };
    this.feet = [legs(9, 21, one, 10) - 10 * (1 - w), legs(12, 23, two, -14) + 14 * (1 - w)];
    const arms = (n: number, m: number, s: number, e: number, h: number) => {
      const f = q.free;
      if (f > 0) (s = mix(s, -(n === 3 ? q.s1 : q.s2), f)), (e = mix(e, -(n === 3 ? q.e1 : q.e2), f)), (h *= 1 - f);
      B[n] = mul(chest, turn(rad(s), D.sh[0], D.sh[1]));
      B[n + 1] = mul(B[n], turn(rad(e), D.el[0], D.el[1]));
      B[n + 2] = mul(B[n + 1], turn(rad(h), D.wr[0], D.wr[1]));
      B[m] = mul(chest, turn(rad(s) / 2, D.sh[0], D.sh[1]));
      B[m + 1] = mul(B[n], turn(rad(e) / 2, D.el[0], D.el[1]));
      this.bent[n === 3 ? 0 : 1] = h;
    };
    // arms opposite the legs, the elbow and the hand a little later than the shoulder; forward is a negative turn when she faces right
    arms(3, 16, mix(2, real("sn") * 1.15, w) - q.reach * 62 + sit * 30 * (1 - q.reach) - bag * q.s1, mix(-6, real("en"), w) - q.reach * 12 - sit * 12 * (1 - q.reach) - bag * q.e1, real("sn", ph - 0.09) * 0.3 * w + sit * 26 * (1 - q.reach) - bag * q.h1);
    arms(6, 19, mix(-3, real("sx") * 1.15, w) + sit * 26 - bag * q.s2, mix(-9, real("ex"), w) - sit * 10 - bag * q.e2, real("sx", ph - 0.09) * 0.3 * w - bag * q.h2);
    for (const i of [0, 1] as const) this.wrist(i, at(B[i ? 6 : 3], D.el[0], D.el[1]), at(B[i ? 7 : 4], D.wr[0], D.wr[1]), 0, dt);
    const behind = mul(root, move(16, -4));
    this.arm(p, behind, 1, () => p.add(this.m.armS2.pose(B), behind, 0.8), 0.8);
    p.add(this.m.legS2.pose(B), mul(root, move(8, -7 * (1 - w))), 0.8);
    p.add(this.m.legS.pose(B), root);
    const mid = this.b.mid.S + 4, hang = this.b.mane.hairS.mid;
    const under = this.hairAt("hairS2", hang, 0.16);
    p.add(this.m.hairS2.pose(B, (x, y, o) => (under(x, y, o), void (o[0] += 24 * this.b.loose * step(hang + 80, hang + 10, x) * step(Y(370), Y(440), y)))), root, 0.74);
    p.add(this.m.torsoS.pose(B, (x, y, o) => void (o[0] = x + (x > mid ? 3.2 : -1) * breath * step(Y(760), Y(620), y) * step(Y(450), Y(540), y))), root);
    p.add(this.m.faceS.pose(B), root);
    const lid = this.b.fit ? mul(head, this.b.fit.S) : head;
    if (this.eye() < 0.98) {
      // the lid comes down over the painted eye
      this.repaintSide();
      const f = this.faceS;
      for (let i = 0; i < f.n; i++) [f.now[i * 2], f.now[i * 2 + 1]] = at(lid, f.rest[i * 2], f.rest[i * 2 + 1]);
      p.add(f, root, 1, 1, 1);
    }
    if (this.m.glassesS) p.add(this.m.glassesS.pose(B), root);
    if (this.holds && bag > 0.3) this.holding(p, root, B, step(0.45, 0.95, bag));
    this.arm(p, root, 0, () => p.add(this.m.armS.pose(B), root));
    p.add(this.m.hairS.pose(B, this.hairAt("hairS", hang, 1 - bag * 0.5)), root);
    if (this.holds === "phones" && bag > 0.3) {
      // headphones go over the hair
      const f = this.thing("phonesS");
      p.add(this.lay(f, mul(head, mul(move(this.b.face.S[0] - 66, this.b.face.S[1] - 38), mul(turn(rad(-4)), grow(1, 1.1))))), root, 1, step(0.6, 0.98, bag), 2);
    }
    return { head, chest, hand: at(mul(root, B[5]), D.wr[0] + 10, D.wr[1] + 68) };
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
    const { D } = this.b;
    const id = this.holds.replace(/\d$/, ""), n = this.art_("S"), lap = LAP_GRIP[id];
    if (lap && n) {
      const [x, y] = at(B[9], D.hip[0] + lap[1], mix(D.hip[1], D.knee[1], lap[0]));
      p.add(this.lay(this.thing(n), mul(move(x, y), mul(turn(rad(lap[2])), grow(lap[3], lap[3])))), root, 1, there, 2);
      return;
    }
    const spec = SIDE_GRIP[id];
    if (!spec || !n) return;
    const [dx, dy, tilt, size] = spec, [hx, hy] = at(B[5], D.wr[0] + 8, D.wr[1] + 73);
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
      if (over) p.add(this.lay(this.thing(n), mul(head, move(this.b.face.F[0], this.b.face.F[1] - 60))), root, 1, this.there, 2);
      return;
    }
    const g = this.grip;
    if (!g || (!!g.over || !!g.wrap) !== over) return;
    const k = g.size ?? 1;
    p.add(this.lay(this.thing(n), mul(chest, mul(move(g.at[0], this.y(g.at[1])), mul(turn(rad(g.tilt ?? 0)), grow(g.flip ? -k : k, k))))), root, 1, this.there, 2);
    if (g.wrap) for (const i of [0, 1] as const) this.palms[i].draw(p, root, this.wrists[i].at, this.lie(i), this.b.palm, 3, 1, true);
  }
  /**
   * Both arms bent so that her wrists are where this wants them. Points on her chest. A hand close to
   * her body means an arm that comes toward you: it gets shorter instead of the elbow flying out.
   */
  hold(g: Grip): Partial<Pose> {
    const Y = this.y, one = this.reach(0, [g.w1[0], Y(g.w1[1])]), two = this.reach(1, [g.w2[0], Y(g.w2[1])]);
    return { ...one, h1: g.h1 ?? 0, f1: 1, r1: g.r1 ?? 30, b1: g.b1 ?? 0, ...two, h2: g.h2 ?? 0, f2: 1, r2: g.r2 ?? 30, b2: g.b2 ?? 0 };
  }
  /**
   * One arm bent so that its wrist is here (a point on the painting). `close`: 0 with the elbow out to
   * the side, 1 with it hanging by her ribs, the way it does in talk; the forearm then comes toward you.
   */
  reach(i: 0 | 1, to: P, close = 0): Partial<Pose> {
    const { F } = this.b, Y = this.y, sd = i ? -1 : 1, sh = i ? F.s2 : F.s1, el = i ? F.e2 : F.e1, wr = i ? F.w2 : F.w1;
    const l1 = Math.hypot(el[0] - sh[0], el[1] - sh[1]), l2 = Math.hypot(wr[0] - el[0], wr[1] - el[1]), k0 = l1 / 160;
    const dx = to[0] - sh[0], dy = to[1] - sh[1], d = Math.max(1, Math.min(l1 + l2 - 1, Math.hypot(dx, dy)));
    // the elbow: out to the side for a hand below it, hanging down for a hand at her face
    const high = step(Y(585), Y(480), to[1]), full = Math.sqrt(Math.max(0, l1 * l1 - (d / 2) ** 2)) * mix(0.62, 1, step(190 * k0, 300 * k0, d)), px = (dy / d) * -sd * full, py = (dx / d) * sd * full;
    let k: P = [mix(sh[0] + dx / 2 + px, sh[0] - sd * 44, high), mix(sh[1] + dy / 2 + py, sh[1] + 128 * k0, high)];
    if (close > 0) {
      // out by the ribs, further back when the hand is out to the side
      const out = clamp(((sh[0] - to[0]) * sd) / l2, -0.6, 1), a = rad(11 + 16 * Math.max(0, out) + 9 * step(Y(700), Y(560), to[1])), bent: P = [sh[0] - sd * Math.sin(a) * l1, sh[1] + Math.cos(a) * l1 * 0.97];
      k = [mix(k[0], bent[0], close), mix(k[1], bent[1], close)];
    }
    const deg = (x: number) => near((x / PI) * 180, 0), up = deg(Math.atan2(k[1] - sh[1], k[0] - sh[0]) - Math.atan2(el[1] - sh[1], el[0] - sh[0]));
    const low = deg(Math.atan2(to[1] - k[1], to[0] - k[0]) - Math.atan2(wr[1] - el[1], wr[0] - el[0])), u = clamp(Math.hypot(k[0] - sh[0], k[1] - sh[1]) / l1, 0.5, 1.2) - 1, v = clamp(Math.hypot(to[0] - k[0], to[1] - k[1]) / l2, 0.12, 1.4) - 1; // (a hand that passes before its elbow: the forearm points at you)
    const s = up * sd, e = near(low - up, 0) * sd, z = Math.sqrt(Math.max(0, 1 - Math.min(1, 1 + v) ** 2));
    return i ? { s2: s, e2: e, u2: u, l2: v, z2: z } : { s1: s, e1: e, u1: u, l1: v, z1: z };
  }

  /** Say something: the mouth follows the track from now on. */
  speak(track: Track, now: () => number = () => performance.now() / 1000) {
    this.talk = { track, from: now(), now };
  }
  hush() {
    this.talk = null;
  }
  /** Her mouth goes toward this blend; while she talks, the sounds shape it instead, in the mood it has. */
  /** how long she has been speaking, or silent: the first word doesn't snap her mouth open */
  private spoke = { on: false, t: 9 };
  private lipsVia: Float32Array | null = null;
  setLips(to: Mix, dt: number, tau = 0.075) {
    const sp = this.spoke;
    if (sp.on !== !!this.talk) (sp.on = !!this.talk), (sp.t = 0);
    sp.t += dt;
    const l = this.look, want = this.talk ? lipsOf(l.mouth, to, this.b.teeth, this.b.gapes) : to, k = 1 - Math.exp(-dt / (this.talk ? Math.max(0.022, 0.1 - sp.t * 0.35) : Math.max(tau, 0.14 - sp.t * 0.3)));
    // lips don't start at full speed: what they are after is itself approached, so a new shape begins gently
    const via = (this.lipsVia ??= Float32Array.from(l.lips)), k2 = this.talk ? 1 : 1 - Math.exp(-dt / 0.045);
    for (let i = 0; i < want.length; i++) (via[i] += (want[i] - via[i]) * k2), (l.lips[i] += (via[i] - l.lips[i]) * k);
    if (!this.talk) for (const n of Object.keys(MOUTH) as (keyof Mouth)[]) l.mouth[n] += ((n === "o" ? OPEN_MOUTH.reduce((s, p) => s + to[PAINTED.indexOf(p)] * 0.4, 0) : MOUTH[n]) - l.mouth[n]) * k;
  }
}
/** Where a row of moments of one step is at this part of it (0 to 1). */
const at_ = (a: number[], ph: number) => {
  const f = (((ph % 1) + 1) % 1) * a.length, i = Math.floor(f);
  return mix(a[i], a[(i + 1) % a.length], f - i);
};
