/**
 * ADA and her cat, living somewhere in a window or along the bottom of the desktop. They rest, stroll,
 * nap and play on their own; they notice the mouse, enjoy being clicked and stroked, can be picked up
 * and dropped, and she turns to you, listens, thinks and talks when there's something to do.
 */
import { clamp, mix, Painter, Spring, step, type Sheet, type Soft } from "./gl";
import { CAT_BOX, FRONT, LOOK, MOUTH, type Look } from "./face";
import { ACTS, FACES, feel, MOODS, TALK, type Face, type Puff } from "./acts";
import { CYCLE, Her, STAND, TALL, type Pose } from "./her";
import { Cat } from "./cat";
import type { Track } from "./speech";

export type State = "idle" | "listening" | "thinking" | "speaking";
export interface Room {
  /** the floor she walks on, and how far each way, in the host's own pixels */
  floor: number;
  left: number;
  right: number;
  /** a ledge to sit on with her legs hanging, when there is one */
  ledge?: { y: number; left: number; right: number } | null;
}
export interface DuoOptions {
  host: HTMLElement;
  base: string;
  room: () => Room;
  /** how tall she stands, in pixels */
  tall: () => number;
  /** where she likes to be, 0 (left) to 1 (right) */
  home?: number;
  /** how much she strolls about: 0 stays put, 1 now and then, 2 often */
  roam?: () => number;
  pet?: boolean;
  drag?: boolean;
  /** resting quietly: the system asks for less movement */
  still?: () => boolean;
  /** how dark the shadows are: 1 is normal */
  shade?: () => number;
  onDouble?: () => void;
  onDrag?: (on: boolean) => void;
  onPress?: () => void;
}
type Rest = "stand" | "floor" | "side" | "edge";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

const HI = ["Hi!", "Hey you.", "Hello!", "Need me?", "I'm right here."];
const PAT = ["Hehe.", "That's nice.", "Aww.", "My hair!"];
const POKE = ["Boop!", "Hey!", "That tickles.", "Yes?", "What's up?"];
const MANY = ["Okay, okay!", "I'm getting dizzy...", "Stop, haha!"];
const MEOW = ["Meow.", "Mrrp?", "Mew!"];

const SVG: Partial<Record<Puff, string>> = {
  heart: '<path d="M12 21C4 14.5 2 11 2 7.8 2 5 4.200 3 6.800 3 9 3 11 4.200 12 6.200 13 4.200 15 3 17.200 3 19.800 3 22 5 22 7.800 22 11 20 14.500 12 21z" fill="#ff5a7a"/>',
  star: '<path d="M12 2l3 6.600 7.200.800-5.400 4.900 1.500 7.100L12 17.800 5.700 21.400l1.500-7.100L1.800 9.400 9 8.600z" fill="#ffc94a"/>',
  note: '<path d="M9 18.500a3 3 0 1 1-2-2.830V5l12-2.500v13a3 3 0 1 1-2-2.830V7L9 8.700z" fill="#b79bff"/>',
  drop: '<path d="M12 3c4 5.500 6 8.700 6 11.500a6 6 0 0 1-12 0C6 11.700 8 8.500 12 3z" fill="#8fd0ff"/>',
  spark: '<path d="M12 1l2.300 8.700L23 12l-8.700 2.300L12 23l-2.300-8.700L1 12l8.700-2.300z" fill="#ffe08a"/>',
};

export class Duo {
  readonly her: Her;
  readonly cat: Cat;
  readonly canvas = document.createElement("canvas");
  private p: Painter;
  private faceCanvas: HTMLCanvasElement;
  private bubble = document.createElement("div");
  private raf = 0;
  private last = 0;
  private late = 0;
  private asleepAt = 0;
  private touched = performance.now();
  private state: State = "idle";
  private x = 0;
  private y = 0;
  private vy = 0;
  private falling = false;
  private speed = 0;
  private goal: { x: number; then?: () => void; run?: boolean } | null = null;
  private act: { name: string; at: number; long: number; puffs: number; yaw0: number; then?: () => void } | null = null;
  private rest: Rest = "stand";
  private restUntil = 0;
  private nap = false;
  private mood = { face: "calm", until: 0 };
  private talkSeed = 0;
  private talkAt = 0;
  private blink = { at: 0, next: 1.5, twice: false };
  private glance = { x: 0, y: 0, until: 0 };
  private gx = new Spring(0, 140, 20);
  private gy = new Spring(0, 140, 20);
  private headTurn = new Spring(0, 60, 13);
  private mouse = { x: 0, y: 0, vx: 0, vy: 0, at: 0, over: null as "her" | "cat" | null, since: 0, greeted: 0 };
  private held: { who: "her" | "cat"; dx: number; dy: number; x0: number; y0: number; moved: boolean; at: number; id: number } | null = null;
  private taps = { n: 0, at: 0, timer: 0 };
  private watch: { x: number; y: number; until: number } | null = null;
  // the cat
  private cx = 0;
  private cy = 0;
  private cvy = 0;
  private cplan: { do: "sit" | "go" | "sleep" | "back" | "loaf" | "jump" | "stretch" | "hunt" | "zoom"; x: number; until: number; run?: boolean } = { do: "sit", x: 0, until: 0 };
  private stroke = 0;
  private dpr = 1;
  petOn = true;
  /** the whole pair is drawn on one small canvas that follows them about */
  private size = { w: 0, h: 0 };
  private dead = false;

  static async make(o: DuoOptions): Promise<Duo> {
    const sheet: Sheet = await (await fetch(o.base + "ada.json")).json();
    const art = new Image();
    art.src = o.base + "ada.webp";
    await art.decode();
    return new Duo(o, sheet, art);
  }

  private constructor(private o: DuoOptions, sheet: Sheet, art: HTMLImageElement) {
    this.p = new Painter(this.canvas);
    const k = 1.5, fw = Math.ceil(FRONT.box[2] * k);
    const f = (this.faceCanvas = document.createElement("canvas"));
    f.width = fw + 4 + Math.ceil(CAT_BOX[2] * k);
    f.height = Math.ceil(FRONT.box[3] * k);
    const g = f.getContext("2d")!;
    this.her = new Her(sheet, art, g, k);
    this.cat = new Cat(sheet, g, k, fw + 4);
    this.cat.painter = this.p;
    this.p.texture(0, art, true);
    this.p.texture(1, f, true);
    this.canvas.className = "duo-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.bubble.className = "duo-say";
    o.host.append(this.canvas, this.bubble);
    this.petOn = o.pet !== false;
    const r = o.room();
    this.x = mix(r.left, r.right, o.home ?? 0.86);
    this.y = r.floor;
    this.cx = this.x + this.H * 0.42;
    this.cy = r.floor;
    this.restUntil = this.now + 3;
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  private get now() {
    return performance.now() / 1000;
  }
  get H() {
    return this.o.tall();
  }
  private resize() {
    const H = this.H, dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.ceil(H * 2.7), h = Math.ceil(H * 1.62);
    if (w === this.size.w && h === this.size.h && dpr === this.dpr) return;
    this.size = { w, h };
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  /* ---------------- what others tell her ---------------- */

  /** Something happened: nobody is asleep any more. */
  wake() {
    this.touched = performance.now();
    if (!this.nap) return;
    this.nap = false;
    this.rest = "stand";
    this.restUntil = this.now + 6;
    this.cplan = { do: "sit", x: this.cx, until: this.now + rnd(4, 8) };
    this.do("stretch");
  }
  setState(s: State) {
    if (s !== "idle") this.wake();
    if (s === this.state) return;
    this.state = s;
    if (s !== "idle") {
      this.goal = null;
      if (this.act && s !== "listening") this.act = null;
      // she gets up for you
      this.rest = "stand";
    } else this.restUntil = this.now + rnd(3, 7);
    if (s === "listening") this.setMood("curious", 2.5);
    if (s === "thinking") this.do("think");
  }
  setMood(m: string, hold = 8) {
    const face = MOODS[m] ?? (FACES[m] ? m : "");
    if (face) this.mood = { face, until: this.now + hold };
  }
  /** Start an action by name. Anything unknown is ignored. */
  do(name: string, then?: () => void): boolean {
    const a = ACTS[name];
    if (!a) return false;
    this.touched = performance.now();
    if (name !== "stretch") this.nap = false;
    this.rest = "stand";
    this.goal = null;
    this.act = { name, at: this.now, long: a.long, puffs: 0, yaw0: this.her.yaw.x, then };
    if (name === "hairflip") setTimeout(() => (this.her.ruffle = 2.4), 560);
    return true;
  }
  /** Her voice has started: these are the shapes her mouth makes, on the voice's own clock. */
  speak(track: Track, text: string, now?: () => number) {
    this.wake();
    this.her.speak(track, now);
    if (text && this.now > this.mood.until) this.setMood(feel(text), Math.max(3, track.dur + 0.6));
  }
  hush() {
    this.her.hush();
  }
  /** Where to look (a window, a hand the camera sees), for a while. */
  look(x: number, y: number, hold = 3) {
    this.watch = { x, y, until: this.now + hold };
  }
  /** The window grew or shrank by this much at the top: everyone stays where they were on the screen. */
  shift(dy: number) {
    this.y += dy;
    this.cy += dy;
    this.mouse.y += dy;
    if (this.held) this.held.y0 += dy;
  }
  /** Sit down, stand up, lie down for a nap, or sit with the cat. */
  settle(how: "stand" | "floor" | "side" | "nap") {
    this.act = null;
    this.goal = null;
    this.touched = performance.now();
    const t = this.now;
    this.nap = how === "nap";
    if (this.nap) (this.asleepAt = t), (this.touched = t * 1000 - 400_000);
    this.rest = how === "nap" ? "floor" : how;
    this.restUntil = t + (how === "stand" ? 20 : 60);
    const r = this.o.room();
    this.sideDir = this.x > (r.left + r.right) / 2 ? -1 : 1;
    if (how === "side") this.cplan = { do: "go", x: this.x + this.sideDir * this.H * 0.27, until: t + 6 };
  }
  walkTo(x: number, then?: () => void, run = false) {
    this.touched = performance.now();
    this.nap = false;
    this.act = null;
    this.rest = "stand";
    this.goal = { x, then, run };
  }
  say(text: string, ms = 1900) {
    const b = this.bubble;
    b.textContent = text;
    b.classList.add("on");
    clearTimeout((b as any).t);
    (b as any).t = setTimeout(() => b.classList.remove("on"), ms);
  }
  get where() {
    return { x: this.x, y: this.y, cat: { x: this.cx, y: this.cy } };
  }
  get sleeping() {
    return this.nap;
  }

  /* ---------------- the mouse ---------------- */

  /** Is this spot on one of them? */
  /** Where the two of them are right now, with room for their arms and the tail. */
  boxes(): { x: number; y: number; w: number; h: number }[] {
    const H = this.o.tall?.() ?? 250, out = [{ x: this.x - H * 0.34, y: this.y - H * 1.08, w: H * 0.68, h: H * 1.16 }];
    if (this.petOn) out.push({ x: this.cx - H * 0.3, y: this.cy - H * 0.42, w: H * 0.6, h: H * 0.48 });
    return out.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }));
  }
  hit(x: number, y: number): "her" | "cat" | null {
    const H = this.H, near = ([a, b]: [number, number], r: number) => Math.hypot(x - this.left - a / this.dpr, y - this.top - b / this.dpr) < r;
    if (this.petOn && (near(this.cat.spots.head, H * 0.085) || near(this.cat.spots.body, H * 0.095))) return "cat";
    const s = this.her.spots;
    if (near(s.head, H * 0.15) || near(s.chest, H * 0.125) || near(s.hip, H * 0.1)) return "her";
    // legs, while she stands
    if (this.rest === "stand" && Math.abs(x - this.x) < H * 0.09 && y > this.y - H * 0.42 && y < this.y) return "her";
    return null;
  }
  private left = 0;
  private top = 0;

  /** The mouse moved (anywhere). Returns what it is over, if that is one of them. */
  pointer(x: number, y: number): "her" | "cat" | null {
    const t = this.now, m = this.mouse, dt = Math.max(0.008, t - m.at);
    m.vx = mix(m.vx, (x - m.x) / dt, 0.4);
    m.vy = mix(m.vy, (y - m.y) / dt, 0.4);
    if (t - m.at > 0.5) m.vx = m.vy = 0;
    const moved = Math.hypot(x - m.x, y - m.y);
    m.x = x; m.y = y; m.at = t;
    if (this.held) {
      const h = this.held;
      if (!h.moved && Math.hypot(x - h.x0, y - h.y0) > 7 && this.o.drag !== false) {
        h.moved = true;
        this.wakeQuiet();
        this.act = null;
        this.goal = null;
        this.rest = "stand";
        this.o.onDrag?.(true);
        if (h.who === "her") this.setMood("surprised", 1.4);
        else this.cat.look.meow = 1;
      }
      return h.who;
    }
    const over = this.hit(x, y);
    if (over !== m.over) {
      m.over = over;
      m.since = t;
    }
    if (over) this.touched = performance.now();
    if (over === "her" && Math.abs(m.vx) > 260) this.her.ruffle = clamp(this.her.ruffle + m.vx / 9000, -1.6, 1.6);
    if (over === "cat") {
      this.stroke += moved;
      if (this.nap === false && this.cplan.do === "sleep") this.cat.ear = 1;
    }
    return over;
  }
  private wakeQuiet() {
    this.nap = false;
    this.touched = performance.now();
  }
  /** Pressed: true when it was on one of them, and so not for what lies behind. */
  press(x: number, y: number): boolean {
    const who = this.hit(x, y);
    if (!who) return false;
    this.o.onPress?.();
    this.held = { who, dx: x - (who === "her" ? this.x : this.cx), dy: y - (who === "her" ? this.y : this.cy), x0: x, y0: y, moved: false, at: this.now, id: 0 };
    return true;
  }
  release(): boolean {
    const h = this.held;
    if (!h) return false;
    this.held = null;
    if (h.moved) {
      if (h.who === "her") (this.falling = true), (this.vy = clamp(this.mouse.vy * 0.4, -900, 400));
      else (this.cvy = clamp(this.mouse.vy * 0.4, -900, 400)), setTimeout(() => this.o.onDrag?.(false), 1200);
      return true;
    }
    this.tap(h.who, h.x0, h.y0);
    return true;
  }
  private tap(who: "her" | "cat", x: number, y: number) {
    const t = this.now, k = this.taps;
    k.n = t - k.at < 1.4 ? k.n + 1 : 1;
    const quick = t - k.at < 0.36;
    k.at = t;
    clearTimeout(k.timer);
    const wasAsleep = this.nap;
    this.wakeQuiet();
    if (who === "cat") {
      this.cat.ear = 1;
      if (quick) return this.zoomies();
      if (this.cplan.do === "sleep") return void ((this.cplan = { do: "stretch", x: this.cx, until: t + 1.5 }), this.puff("dots", this.cx, this.cy - this.H * 0.3));
      this.cat.look.meow = 1;
      this.cplan = { do: "jump", x: this.cx, until: t + 0.8 };
      this.cvy = -this.H * 1.5;
      this.puff("heart", this.cx, this.cy - this.H * 0.32);
      return this.catSay(pick(MEOW));
    }
    if (quick) return this.o.onDouble ? this.o.onDouble() : void this.do("twirl");
    const s = this.her.spots.head, onHead = Math.hypot(x - this.left - s[0] / this.dpr, y - this.top - s[1] / this.dpr) < this.H * 0.16;
    // a moment to see whether it's a double click
    k.timer = window.setTimeout(() => {
      if (wasAsleep) return void (this.do("stretch"), this.say("Mm... I'm up."));
      if (k.n >= 5) return void (this.do("dizzy"), this.say(pick(MANY)));
      if (onHead) {
        this.do("giggle");
        this.setMood("happy", 2.4);
        this.puff("heart", this.x, this.y - this.H * 0.98);
        return this.say(pick(PAT));
      }
      this.do(pick(["hop", "wave", "hop", "kiss", "twirl", "laugh", "peek", "salute", "cheer", "hairflip"]));
      this.say(pick(POKE));
    }, 260);
  }
  private catSay(text: string) {
    this.bubbleOn = "cat";
    this.say(text, 1100);
    setTimeout(() => (this.bubbleOn = "her"), 1200);
  }
  private bubbleOn: "her" | "cat" = "her";
  zoomies() {
    this.cplan = { do: "zoom", x: this.cx + (this.cx > this.x ? -1 : 1) * this.H * 1.1, until: this.now + 4.5, run: true };
  }

  /* ---------------- little things that rise and fade ---------------- */

  puff(kind: Puff, x: number, y: number) {
    if (this.o.still?.()) return;
    const e = document.createElement("i");
    e.className = "duo-puff";
    const size = this.H * (kind === "z" ? 0.07 : 0.066);
    if (SVG[kind]) e.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}">${SVG[kind]}</svg>`;
    else ((e.textContent = kind === "dots" ? "..." : kind), (e.style.fontSize = `${size * 1.25}px`));
    e.style.left = `${x + rnd(-1, 1) * this.H * 0.07}px`;
    e.style.top = `${y}px`;
    e.style.setProperty("--dx", `${rnd(-1, 1) * this.H * 0.1}px`);
    e.style.setProperty("--dy", `${-this.H * rnd(0.16, 0.26)}px`);
    e.style.setProperty("--turn", `${rnd(-24, 24)}deg`);
    e.addEventListener("animationend", () => e.remove());
    this.o.host.append(e);
    setTimeout(() => e.remove(), 3000);
  }

  /* ---------------- life ---------------- */

  /** the right number of pictures a second for what is going on */
  private get fps() {
    if (this.held || this.falling || this.act || this.goal || this.speed > 1 || this.her.talk || this.cplan.do === "zoom" || this.cplan.do === "hunt" || this.cplan.do === "go" || this.cplan.do === "jump") return 60;
    if (this.state !== "idle" || this.now - this.mouse.at < 1.2) return 40;
    return this.nap ? 15 : 24;
  }
  /** out of sight: nothing is drawn */
  paused = false;

  private loop(ms: number) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.paused) return void (this.last = 0);
    const fps = this.fps;
    if (ms - this.late < 1000 / fps - 3) return;
    const dt = Math.min(0.12, (ms - (this.last || ms)) / 1000);
    this.late = this.last = ms;
    if (dt > 0) this.frame(dt);
  }

  frame(dt: number) {
    this.resize();
    const s = (this.H / TALL), r = this.o.room();
    this.her.scale = s * this.dpr;
    this.cat.scale = s * this.dpr * 1.04;
    this.moveHer(dt, r, s);
    if (this.petOn) this.moveCat(dt, r);
    this.express(dt);
    this.cat.live(dt);
    this.draw(dt, s);
  }

  private moveHer(dt: number, r: Room, s: number) {
    const t = this.now, H = this.H, her = this.her, still = this.o.still?.() ?? false;
    // the ledge moves with the window, and so does she
    const ledge = r.ledge, onLedge = this.rest === "edge" && ledge;
    if (this.held?.moved && this.held.who === "her") {
      this.x = this.mouse.x - this.held.dx;
      this.y = this.mouse.y - this.held.dy;
      const sw = clamp(this.mouse.vx / 900, -1, 1), k = Math.sin(t * 7);
      if (t - this.mouse.at > 0.08) this.mouse.vx *= 0.9;
      her.yaw.to(0, dt);
      her.ease({ lean: -sw * 12, tilt: sw * 9, s1: 128 + k * 5, e1: 24, s2: 128 - k * 5, e2: 24, k1: 0.35 + k * 0.3, k2: 0.35 - k * 0.3, low: -10 }, dt, 90);
      her.live(dt, clamp(this.mouse.vx / 900, -1.4, 1.4));
      this.speed = 0;
      return;
    }
    const ground = onLedge ? ledge!.y : r.floor;
    if (this.falling) {
      this.vy += 2600 * dt;
      this.y += this.vy * dt;
      if (this.y >= ground) {
        this.y = ground;
        this.falling = false;
        this.vy = 0;
        this.puff("spark", this.x, this.y - H * 0.06);
        this.o.onDrag?.(false);
        her.pose.sq = -0.07;
        this.do(pick(["hips", "giggle", "wave"]));
      }
      her.ease({ s1: 140, e1: 20, s2: 140, e2: 20, k1: 0.3, k2: 0.1 }, dt, 140);
      her.live(dt, 0);
      return;
    }
    this.y += (ground - this.y) * (1 - Math.exp(-dt * 14));
    const lo = r.left + H * 0.2, hi = Math.max(lo, r.right - H * 0.2);
    if (!this.goal && !this.held) this.x = clamp(this.x, lo, hi);

    let pose: Partial<Pose> = {}, yaw = 0, stiff = 95, walking = 0;
    if (this.goal) {
      const to = clamp(this.goal.x, lo, hi), d = to - this.x, pace = CYCLE * s * (this.goal.run ? 1.7 : 1.02);
      const dir = Math.sign(d) || 1;
      yaw = dir * 92;
      const turned = clamp(1 - (Math.abs(her.yaw.x - yaw) - 26) / 50);
      // she slows into the last step
      const want = turned * pace * clamp(Math.abs(d) / (H * 0.16), 0.25, 1);
      this.speed += (want - this.speed) * (1 - Math.exp(-dt * 7));
      const go = Math.min(Math.abs(d), this.speed * dt);
      this.x += dir * go;
      her.phase += go / (CYCLE * s);
      walking = clamp(this.speed / (CYCLE * s * 0.6));
      pose = { walk: walking, up: this.goal.run ? Math.abs(Math.sin(her.phase * 2 * Math.PI)) * 16 : 0 };
      stiff = 150;
      if (Math.abs(d) < 1.5) {
        const then = this.goal.then;
        this.goal = null;
        this.speed = 0;
        this.restUntil = t + rnd(2, 5);
        then?.();
      }
    } else {
      this.speed *= Math.exp(-dt * 9);
      if (this.act) {
        const a = ACTS[this.act.name], el = t - this.act.at, u = a.long ? el / a.long : 0;
        if (a.long && u >= 1) {
          const then = this.act.then, full = a.spin;
          this.act = null;
          if (full) her.yaw.set(0);
          this.restUntil = t + rnd(2, 6);
          then?.();
        } else {
          pose = a.pose(el, u);
          stiff = a.stiff ?? 95;
          yaw = a.yaw ?? 0;
          if (a.spin) {
            her.yaw.set(a.spin * step(0.12, 0.88, u));
            yaw = NaN;
          }
          while (a.puffs && this.act.puffs < a.puffs.length && u >= a.puffs[this.act.puffs][0]) this.puff(a.puffs[this.act.puffs++][1], this.x, this.y - H * 0.98);
        }
        if (this.act?.name === "think" && this.state !== "thinking") this.act = null;
      } else if (this.state === "speaking" || her.talk) {
        // hands that talk along, a new gesture every couple of seconds
        if (t > this.talkAt) (this.talkSeed = Math.floor(Math.random() * TALK.length)), (this.talkAt = t + rnd(1.5, 3.2)), (this.talkLong = this.talkAt - t);
        const left = this.talkAt - t, e = step(0, 0.35, this.talkLong - left) * step(0, 0.35, left);
        pose = { ...TALK[this.talkSeed](t, e) };
        pose.tilt = (pose.tilt ?? 0) + Math.sin(t * 1.7) * 2.2;
        pose.nod = (pose.nod ?? 0) + Math.sin(t * 3.1) * 0.35;
        pose.lean = Math.sin(t * 0.9) * 1.4;
        stiff = 80;
      } else if (this.state === "listening") {
        pose = { tilt: 6 + Math.sin(t * 0.9) * 1.6, lean: 2, nod: 0.3 + Math.max(0, Math.sin(t * 0.7)) * 0.5, s1: 8, s2: 10, e2: -14 };
        stiff = 70;
      } else ({ pose, yaw, stiff } = this.idle(t, r, still));
      her.yaw.to(Number.isNaN(yaw) ? her.yaw.x : yaw, Number.isNaN(yaw) ? 0 : dt);
    }
    if (this.goal) her.yaw.to(yaw, dt);
    // breathing weight from one foot to the other while she stands
    if (!this.goal && this.rest === "stand" && !this.act) (pose.hip = (pose.hip ?? 0) + Math.sin(t * 0.55) * 7), (pose.lean = (pose.lean ?? 0) - Math.sin(t * 0.55) * 1.1);
    pose.look = clamp((pose.look ?? 0) + this.headTurn.x, -1.1, 1.1);
    her.ease({ ...STAND, ...pose }, dt, stiff);
    if (!this.goal && !this.act) her.pose.walk *= Math.exp(-dt * 8);
    her.wind.gust = Math.max(0, her.wind.gust - dt * 0.5);
    if (!still && Math.random() < dt / 14) (her.wind.gust = rnd(0.25, 0.75)), (her.wind.dir = Math.random() < 0.5 ? -1 : 1);
    her.live(still ? dt * 0.4 : dt, (this.speed / (H * 0.5)) * walking);
  }
  private talkLong = 2;

  /** Nothing to do: she rests, looks around, strolls, plays with the cat, or falls asleep. */
  private idle(t: number, r: Room, still: boolean): { pose: Partial<Pose>; yaw: number; stiff: number } {
    const H = this.H, quiet = (performance.now() - this.touched) / 1000;
    if (!this.nap && quiet > 170 && this.rest !== "stand" && !this.mouse.over) (this.nap = true), (this.rest = this.rest === "edge" ? "edge" : "floor"), (this.asleepAt = t);
    if (this.nap) {
      if (Math.random() < 0.006) this.puff("z", this.x + H * 0.09, this.y - H * (this.rest === "edge" ? 0.55 : 0.6));
    } else if (t > this.restUntil && !this.mouse.over) this.plan(t, r, still);
    // the hover: she notices you
    const m = this.mouse;
    if (m.over === "her" && t - m.since > 0.45 && t - m.greeted > 25 && !this.nap && !this.held) {
      m.greeted = t;
      if (this.rest === "stand") this.do("wave");
      this.setMood("smile", 3);
      this.say(pick(HI));
    }
    const sway = Math.sin(t * 0.8);
    if (this.nap) {
      const e = step(0, 2.5, t - this.asleepAt), b = Math.sin(t * 1.5) * 0.25;
      return this.rest === "edge" ? { pose: { edge: 1, s1: 14, e1: -12, s2: 14, e2: -12, nod: (2.6 + b) * e, tilt: 11 * e, sw1: 0, sw2: 0 }, yaw: 0, stiff: 26 } : { pose: { floor: 1, wide: 0.1, s1: 27, e1: -74, f1: 1, s2: 27, e2: -74, f2: 1, nod: (3.3 + b) * e, tilt: 10 * e }, yaw: 0, stiff: 26 };
    }
    if (this.rest === "edge") return { pose: { edge: 1, s1: 15, e1: -13, s2: 15, e2: -13, sw1: Math.sin(t * 1.9), sw2: Math.sin(t * 1.9 + 2.2), tilt: sway * 3 }, yaw: 0, stiff: 60 };
    if (this.rest === "floor") return { pose: { floor: 1, wide: 0.1, s1: 26 + sway, e1: -70, f1: 1, s2: 26 - sway, e2: -70, f2: 1, tilt: sway * 3.4, nod: 0.2 }, yaw: 0, stiff: 60 };
    if (this.rest === "side") {
      const petting = this.petOn && Math.abs(this.cx - this.x - this.sideDir * H * 0.27) < H * 0.09 && this.cplan.do !== "go";
      if (petting) this.cat.purr = 1;
      return { pose: { floor: 1, reach: petting ? 0.62 + Math.sin(t * 3.2) * 0.13 : 0, tilt: petting ? 7 : 2 + sway * 2, lean: sway * 0.8 }, yaw: this.sideDir * 92, stiff: 55 };
    }
    // standing, looking about
    return { pose: { s1: 3 + sway, s2: 3 - sway, e1: -5, e2: -5, tilt: Math.sin(t * 0.43) * 3 }, yaw: this.gazeYaw, stiff: 60 };
  }
  private sideDir: 1 | -1 = -1;
  private gazeYaw = 0;

  private plan(t: number, r: Room, still: boolean) {
    const roam = still ? 0 : this.o.roam?.() ?? 1, H = this.H, home = mix(r.left, r.right, this.o.home ?? 0.86);
    const sit = (how: Rest) => {
      this.rest = how;
      this.restUntil = t + rnd(24, 60);
      this.sideDir = this.x > (r.left + r.right) / 2 ? -1 : 1;
      if (how === "side" && this.petOn) this.cplan = { do: "go", x: this.x + this.sideDir * H * 0.27, until: t + 6 };
    };
    this.gazeYaw = 0;
    const wasSitting = this.rest !== "stand";
    let n = Math.random();
    if (wasSitting && n < 0.45) return void (this.restUntil = t + rnd(15, 40));
    if (roam && n > 0.58 - roam * 0.1) {
      // a stroll, sometimes back home, sometimes just along
      const far = roam > 1 ? 1 : 0.5, to = Math.random() < 0.45 ? home + rnd(-0.6, 0.6) * H : this.x + rnd(-1, 1) * (r.right - r.left) * 0.4 * far;
      if (Math.abs(to - this.x) > H * 0.4) return this.walkQuiet(to, () => (this.restUntil = this.now + rnd(2, 6)));
    }
    n = Math.random();
    if (!still && n < 0.24) return void this.quietAct(pick(["stretch", "hairflip", "hips", "dance", "peek", "wave", "nod"]));
    if (n < 0.34) return void ((this.rest = "stand"), (this.restUntil = t + rnd(4, 9)), (this.gazeYaw = pick([-44, 44, 0])));
    if (r.ledge && Math.random() < 0.5 && !still) {
      const at = clamp(this.x, r.ledge.left + H * 0.16, r.ledge.right - H * 0.16);
      return this.walkQuiet(at, () => {
        this.y = Math.min(this.y, r.floor);
        sit("edge");
      });
    }
    sit(Math.random() < 0.5 ? "side" : "floor");
  }
  private walkQuiet(x: number, then: () => void) {
    const was = this.touched;
    this.walkTo(x, then);
    this.touched = was;
  }
  private quietAct(name: string) {
    const was = this.touched;
    this.do(name);
    this.touched = was;
  }

  private express(dt: number) {
    const t = this.now, her = this.her, l = her.look, m = this.mouse;
    // which face: an action's, then a mood, then what she is doing
    const name = this.nap ? "asleep" : this.act ? ACTS[this.act.name].face ?? "calm" : t < this.mood.until ? this.mood.face : this.state === "thinking" ? "thinking" : this.state === "listening" ? "curious" : this.state === "speaking" ? "smile" : m.over === "her" ? "smile" : "calm";
    const f: Face = FACES[name] ?? FACES.calm, k = 1 - Math.exp(-dt / 0.075), slow = 1 - Math.exp(-dt / 0.16);
    const go = (key: keyof Omit<Look, "mouth" | "eyes">, to: number, q = k) => ((l as any)[key] += (to - (l as any)[key]) * q);
    // blinking: now and then, sometimes twice
    const b = this.blink;
    if (t > b.next) (b.at = t), (b.twice = !b.twice && Math.random() < 0.16), (b.next = t + (b.twice ? 0.3 : rnd(1.8, 5.5)));
    const bl = t - b.at < 0.17 ? Math.sin(((t - b.at) / 0.17) * Math.PI) : 0;
    const L = (f.openL ?? 1) * (1 - bl), R = (f.openR ?? 1) * (1 - bl);
    go("openL", L, bl ? 1 : k);
    go("openR", R, bl ? 1 : k);
    for (const key of ["cheek", "happy", "pupil", "browL", "browR", "worry", "blush", "tear"] as const) go(key, f[key] ?? LOOK[key], key === "blush" ? slow : key === "happy" ? 1 : k);
    l.eyes = f.eyes ?? "";
    her.setMouth(f.mouth ?? MOUTH, dt);
    // her eyes: on the mouse, on what she was told to watch, or wandering
    const [hx, hy] = [this.left + her.spots.head[0] / this.dpr, this.top + her.spots.head[1] / this.dpr];
    let gx = f.gx ?? 0, gy = f.gy ?? 0, turnTo = 0;
    const to = this.watch && t < this.watch.until ? this.watch : t - m.at < 4 ? m : null;
    if (f.gx === undefined && !this.nap) {
      if (to) {
        const dx = to.x - hx, dy = to.y - hy, d = Math.hypot(dx, dy) || 1, q = clamp(d / (this.H * 0.9));
        gx = (dx / d) * q;
        gy = (dy / d) * q;
        turnTo = clamp(dx / (this.H * 1.6), -0.85, 0.85);
      } else {
        if (t > this.glance.until) this.glance = Math.random() < 0.45 ? { x: 0, y: 0, until: t + rnd(1.5, 4) } : { x: rnd(-0.8, 0.8), y: rnd(-0.4, 0.35), until: t + rnd(0.8, 2.6) };
        gx = this.glance.x;
        gy = this.glance.y;
        turnTo = gx * 0.35;
        if (this.state !== "idle") (gx *= 0.25), (gy *= 0.25), (turnTo *= 0.3);
      }
    }
    // mirrored when she faces the other way
    l.gx = this.gx.to(clamp(gx * her.flip, -1, 1), dt);
    l.gy = this.gy.to(clamp(gy, -1, 1), dt);
    this.headTurn.to(this.nap || this.goal ? 0 : turnTo * her.flip, dt);
  }

  private moveCat(dt: number, r: Room) {
    const t = this.now, H = this.H, c = this.cat, p = this.cplan, m = this.mouse;
    const say = (d: Cat["does"]) => (c.does = d);
    c.purr = Math.max(0, c.purr - dt * 0.8);
    c.look.meow = Math.max(0, c.look.meow - dt * 2.2);
    if (this.held?.moved && this.held.who === "cat") {
      this.cx = m.x - this.held.dx;
      this.cy = m.y - this.held.dy;
      say("jump");
      c.up = 0;
      c.look.open = 1;
      this.cvy = 0;
      this.cair = true;
      return;
    }
    // falling, or in the middle of a jump
    if (this.cair || this.cvy < 0 || this.cy < r.floor - 1) {
      this.cvy += 2400 * dt;
      this.cy += this.cvy * dt;
      say("jump");
      if (this.cy >= r.floor) {
        this.cy = r.floor;
        this.cvy = 0;
        this.cair = false;
        c.sq.v = -5;
        if (p.do === "jump" || p.do === "hunt") this.cplan = { do: "sit", x: this.cx, until: t + rnd(4, 9) };
      }
      return;
    }
    this.cy = r.floor;
    const lo = r.left + H * 0.14, hi = r.right - H * 0.14, dist = this.cx - this.x;
    // stroked: it purrs
    if (m.over === "cat") {
      if (this.stroke > H * 0.55) {
        c.purr = 1;
        if (Math.random() < dt * 1.6) this.puff("heart", this.cx, this.cy - H * 0.3);
        if (p.do === "sit" || p.do === "loaf") p.until = Math.max(p.until, t + 2);
      }
    } else this.stroke *= Math.exp(-dt * 1.5);
    // a quick mouse near the floor is a mouse
    const prey = t - m.at < 0.25 && Math.abs(m.vx) > 420 && m.y > r.floor - H * 0.5 && Math.abs(m.x - this.cx) < H * 1.1 && Math.abs(m.x - this.x) < H * 1.15 && m.over !== "cat";
    if (prey && p.do !== "hunt" && p.do !== "sleep" && p.do !== "zoom" && t > this.huntAgain && !this.held) (this.cplan = { do: "hunt", x: m.x, until: t + 5, run: true }), (this.huntAgain = t + 6);
    if (this.nap && p.do !== "sleep" && p.do !== "go") this.cplan = Math.abs(dist) > H * 0.5 ? { do: "go", x: this.x + Math.sign(dist || 1) * H * 0.36, until: t + 8 } : { do: "sleep", x: this.cx, until: t + 900 };
    // it keeps up with her
    if (Math.abs(dist) > H * 0.92 && p.do !== "hunt" && p.do !== "zoom") this.cplan = { do: "go", x: this.x + Math.sign(dist) * H * 0.4, until: t + 9, run: Math.abs(dist) > H * 1.05 };
    if (t > p.until && p === this.cplan) this.catPlan(t, r);
    const q = this.cplan;
    if (q.do === "go" || q.do === "hunt" || q.do === "zoom") {
      if (q.do === "hunt" && t - m.at < 0.4) q.x = m.x;
      const to = clamp(clamp(q.x, this.x - H * 1.12, this.x + H * 1.12), lo, hi), d = to - this.cx, run = q.run, v = H * (run ? 1.7 : 0.48);
      this.cspeed += (v - this.cspeed) * (1 - Math.exp(-dt * 6));
      if (Math.abs(d) < H * 0.03) {
        if (q.do === "zoom") (q.x = this.x + (this.cx > this.x ? -1 : 1) * rnd(0.6, 1.05) * H);
        else if (q.do === "hunt") {
          this.cvy = -H * 1.25;
          c.dir = d < 0 ? -1 : 1;
        } else this.cplan = this.nap ? { do: "sleep", x: this.cx, until: t + 900 } : { do: "sit", x: this.cx, until: t + rnd(6, 16) };
        this.cspeed = 0;
      } else {
        const go = Math.sign(d) * Math.min(Math.abs(d), this.cspeed * dt);
        this.cx += go;
        c.dir = d < 0 ? -1 : 1;
        c.phase += Math.abs(go) / (H * (run ? 0.42 : 0.17));
      }
      say(run ? "run" : "walk");
    } else {
      this.cspeed = 0;
      say(q.do === "jump" ? "sit" : (q.do as Cat["does"]));
      if (q.do === "sit" || q.do === "loaf") c.dir = this.cx > this.x ? -1 : 1;
      // it can't sit inside her
      if (Math.abs(dist) < H * 0.2 && !this.goal && this.rest !== "side" && !this.held) this.cplan = { do: "go", x: this.x + (dist < 0 ? -1 : 1) * H * 0.38, until: t + 4 };
    }
    // its face
    const l = c.look, k = 1 - Math.exp(-dt / 0.07), asleep = q.do === "sleep";
    if (t > this.cblink) this.cblink = t + rnd(2.5, 7);
    const left = this.cblink - t, shut = left < 0.2 ? Math.sin((left / 0.2) * Math.PI) : 0;
    const joy = c.purr > 0.3;
    l.happy = joy ? 1 : 0;
    l.open += ((asleep || joy ? 0 : 1) * (1 - shut) - l.open) * (shut ? 1 : k);
    const near = t - m.at < 4, dx = near ? m.x - this.cx : this.x - this.cx, dy = near ? m.y - (this.cy - H * 0.17) : -H * 0.6, d = Math.hypot(dx, dy) || 1;
    // the sitting cat is drawn mirrored when it looks right
    const face = c.dir > 0 ? 1 : -1;
    l.gx += (clamp((dx / d) * face * clamp(d / (H * 0.6)), -1, 1) - l.gx) * k;
    l.gy += (clamp((dy / d) * clamp(d / (H * 0.6)), -1, 1) - l.gy) * k;
    l.pupil += ((prey ? 1.22 : joy ? 1.05 : 0.98) - l.pupil) * k;
    c.lean = asleep ? 0 : clamp(l.gx * 5, -6, 6) + (joy ? Math.sin(t * 2.4) * 5 : 0);
    if (Math.random() < dt / 5) c.ear = 1;
  }
  private cair = false;
  private cspeed = 0;
  private huntAgain = 0;
  private cblink = 2;

  private catPlan(t: number, r: Room) {
    const H = this.H, n = Math.random(), beside = () => clamp(this.x + pick([-1, 1]) * rnd(0.34, 0.75) * H, r.left + H * 0.14, r.right - H * 0.14);
    if (this.o.still?.()) this.cplan = { do: pick(["sit", "loaf", "sleep"] as const), x: this.cx, until: t + rnd(30, 60) };
    else if (n < 0.26) this.cplan = { do: "go", x: beside(), until: t + 9 };
    else if (n < 0.52) this.cplan = { do: "sit", x: this.cx, until: t + rnd(8, 20) };
    else if (n < 0.68) this.cplan = { do: "loaf", x: this.cx, until: t + rnd(10, 24) };
    else if (n < 0.84) this.cplan = { do: "sleep", x: this.cx, until: t + rnd(25, 60) };
    else if (n < 0.93) this.cplan = { do: "back", x: this.cx, until: t + rnd(6, 12) };
    else this.cplan = { do: "stretch", x: this.cx, until: t + 2.2 };
  }

  private glow = 0;
  /** told when she sits on a ledge (so she is drawn in front of it) */
  onEdge?: (on: boolean) => void;
  private edgeWas = false;

  private draw(dt: number, s: number) {
    const { w, h } = this.size, H = this.H, q = this.her.pose;
    // when she sits on an edge, her feet hang below it
    if (q.edge > 0.3 !== this.edgeWas) this.onEdge?.((this.edgeWas = !this.edgeWas));
    const hang = q.edge * 512 * s, feet = this.y + hang;
    const low = Math.max(this.y + q.edge * 330 * s, this.petOn ? this.cy : 0) + H * 0.05;
    const mid = this.petOn ? (this.x + clamp(this.cx, this.x - H * 1.2, this.x + H * 1.2)) / 2 : this.x;
    this.left = Math.round(mid - w / 2);
    this.top = Math.round(Math.min(low, this.held?.moved && this.held.who === "cat" ? this.y + H * 0.05 : low) - h);
    const d = this.dpr, p = this.p;
    p.begin();
    // a resting cat lies in front of her feet; a passing one goes behind
    const behind = this.cplan.do === "go" && this.rest === "stand";
    let again = false;
    const ground = this.o.room().floor - this.top, lit = this.o.shade?.() ?? 1;
    if (this.petOn) this.cat.spotUnder(p, (this.cx - this.left) * d, ground * d, Math.max(0, ground - (this.cy - this.top)) * d);
    if (q.edge < 0.5) {
      const lift = Math.max(0, ground - (this.y - this.top));
      const up = this.her.pose.up;
      this.her.pose.up = up + lift / s;
      this.her.spotsUnder(p, (this.x - this.left) * d, ground * d);
      this.her.pose.up = up;
    }
    p.under();
    const cat = () => this.petOn && (again = this.cat.draw(p, (this.cx - this.left) * d, (this.cy - this.top) * d) || again);
    if (behind) cat();
    again = this.her.draw(p, (this.x - this.left) * d, (feet - this.top) * d, dt) || again;
    if (!behind) cat();
    if (again) p.texture(1, this.faceCanvas, true);
    // the light comes from the upper left: a shadow lying back along the floor, and a soft one on
    // whatever is behind them. While she listens or speaks, a glow round her instead
    const W = this.canvas.width, Hh = this.canvas.height, G = ground * d, flat = 0.17, lean = 0.42, on = this.state === "listening" || this.state === "speaking" ? 1 : 0;
    this.glow += (on - this.glow) * (1 - Math.exp(-dt * 5));
    const down = (x: number, y: number): [number, number] => [x + (G - y) * lean, G - (G - y) * flat], off = (dx: number, dy: number): [number, number][] => [[dx, dy], [W + dx, dy], [dx, Hh + dy], [W + dx, Hh + dy]];
    const top01 = 1 - G / Hh, soft: Soft[] = [];
    if (q.edge < 0.5) soft.push({ corners: [down(0, 0), down(W, 0), down(0, Hh), down(W, Hh)], tint: [0.02, 0.0, 0.05, 0.42 * lit], fade: [top01 + (this.H * d * 0.95) / Hh, top01] });
    soft.push({ corners: off(H * 0.022 * d, H * 0.016 * d), tint: [0.02, 0.0, 0.05, 0.3 * lit] });
    if (this.glow > 0.02) {
      const beat = this.state === "listening" ? 0.75 + 0.25 * Math.sin(this.now * 3.4) : 0.8 + 0.2 * this.her.look.mouth.o, c = this.state === "listening" ? [0.45, 0.78, 1] : [0.72, 0.52, 1];
      soft.push({ corners: off(0, 0), tint: [c[0], c[1], c[2], 0.75 * this.glow * beat] });
    }
    p.end(soft);
    this.canvas.style.transform = `translate(${this.left}px, ${this.top}px)`;
    if (this.bubble.classList.contains("on")) {
      const spot = this.bubbleOn === "cat" ? this.cat.spots.head : this.her.spots.head, x = this.left + spot[0] / d, y = this.top + spot[1] / d - H * (this.bubbleOn === "cat" ? 0.14 : 0.185);
      const half = this.bubble.offsetWidth / 2 + 8, W = this.o.host.clientWidth || innerWidth;
      this.bubble.style.transform = `translate(${clamp(x, half, Math.max(half, W - half))}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
    this.bubble.remove();
    this.o.host.querySelectorAll(".duo-puff").forEach((e) => e.remove());
    this.p.dispose();
  }
}
