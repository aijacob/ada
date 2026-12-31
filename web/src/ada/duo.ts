/**
 * ADA and her cat (or Mint and her corgi), living somewhere in a window or along the bottom of the desktop. They rest, stroll,
 * nap and play on their own; they notice the mouse, enjoy being clicked and stroked, can be picked up
 * and dropped, and she turns to you, listens, thinks and talks when there's something to do.
 */
import { clamp, mix, Painter, Spring, step, type Sheet, type Soft } from "./gl";
import { CAT_BOX, SIDE, type Look } from "./face";
import { ACTS, FACES, feel, LIVELY, MOODS, parts, type Face, type Puff } from "./acts";
import { blend, drift, Moves, near, type Moment, type Way } from "./moves";
import { Acting, length, SCORES } from "./acting";
import { Her, STAND, TALL, type Pose } from "./her";
import type { HandLike } from "./fingers";
import { Cat } from "./cat";
import { Corgi } from "./corgi";
import { ADA, MINT, type Build } from "./build";
import { drink, NUDGES, PASTIMES, pastime, type Pastime, type Where } from "./things";
import { Bag, BAG_COLOURS } from "./bag";
import { Dance, type DanceFile } from "./dance";
import { Living, Takes, fingers, type Take, type TakesFile } from "./takes";
import { PLAYED, Performing, shown, type Seen } from "./realface";
import type { Track } from "./speech";
import type { Camera } from "three";
import type { Solid } from "./solid";
import { outfit } from "../../../src/looks";

export type State = "idle" | "listening" | "thinking" | "speaking";
export interface Room {
  /** the floor she walks on, and how far each way, in the host's own pixels */
  floor: number;
  left: number;
  right: number;
  /** a ledge to sit on with her legs hanging, when there is one */
  ledge?: { y: number; left: number; right: number } | null;
}
/** Somebody in front of her camera: -1 (your left) to 1 (your right), -1 (up) to 1 (down), 0 far to 1 near. */
export interface Person { x: number; y: number; near: number; what: string; walk: boolean }
export interface DuoOptions {
  host: HTMLElement;
  base: string;
  /** ADA with her cat, or Mint with her corgi */
  who?: Who;
  room: () => Room;
  /** how tall she stands, in pixels */
  tall: () => number;
  /** where she likes to be, 0 (left) to 1 (right) */
  home?: number;
  /** how much she strolls about: 0 stays put, 1 now and then, 2 often */
  roam?: () => number;
  pet?: boolean;
  /** false: drawn from her paintings even where her body in space could be loaded; true: from her body even where that is slow */
  solid?: boolean;
  drag?: boolean;
  /** resting quietly: the system asks for less movement */
  still?: () => boolean;
  /** how dark the shadows are: 1 is normal */
  shade?: () => number;
  /** her beanbag: where along the floor (0 left to 1 right) and its colour; null when she has none */
  bag?: () => { at: number; colour: string } | null;
  onBag?: (at: number) => void;
  onDouble?: () => void;
  onDrag?: (on: boolean) => void;
  onPress?: () => void;
  /** the graphics chip was reset (sleep, a new driver): everything has to be drawn afresh */
  onLost?: () => void;
  /** face to face: she is drawn by this camera, onto its own picture, once her body is here */
  eye?: (so: Solid, yaw: number) => { cam: Camera; w: number; h: number; canvas: HTMLCanvasElement };
  onBody?: (so: Solid) => void;
  /** she stays with you: no strolls, no sitting down, nothing in her hands */
  stays?: boolean;
  /** which clothes (src/looks.ts) */
  outfit?: () => string;
  /** you touched one of them */
  onTouch?: (what: "pat" | "poke" | "pet") => void;
  /** where somebody else stands: nobody stops right in front of them */
  others?: () => number[];
}
/** who can live here: her sheet, her build, her pet and what each of them says */
export type Who = "ada" | "mint";
/** which kind of recording an action is played from, where the two have different names */
const LEGS = ["x1", "y1", "i1", "j1", "g1", "x2", "y2", "i2", "j2", "g2", "low", "pel", "hip"];
const TAKEN: Record<string, string> = { giggle: "laugh", dance: "groove" };
/** How somebody is when nobody needs her: what she says when touched, what she picks up, and what she does on her own. */
interface Manner { hi: string[]; pat: string[]; poke: string[]; many: string[]; back: string[]; /** what she likes to have in her hands (ids of pastimes); empty: anything */ likes: string[]; /** what she does out of the blue */ whims: string[]; /** the face she wears when nothing is going on */ face: string }
interface Somebody extends Manner { name: string; dir: string; build: Build; pet: string; /** has a dance of her own */ dances?: boolean; meow: string[] }
export const PEOPLE: Record<Who, Somebody> = {
  // ADA is straight business: few words, her work things, no fooling about unless she is asked
  ada: {
    name: "ADA", dir: "ada", build: ADA, pet: "cat", meow: ["Meow.", "Mrrp?", "Mew!"],
    hi: ["ADA here.", "Ready.", "What do you need?", "Go ahead.", "I'm on it."], pat: ["Thank you.", "Noted."], poke: ["Yes?", "Go ahead.", "I'm listening."], many: ["That's enough.", "Back to work?"], back: ["Welcome back.", "Ready when you are."],
    likes: ["laptop", "phone", "tablet", "book", "mug", "easy", "lap"], whims: ["stretch", "nod", "nod", "peek"], face: "calm",
  },
  // Mint is the fun one: she jokes, plays and dances
  mint: {
    name: "Mint", dir: "mint", build: MINT, pet: "corgi", dances: true, meow: ["Woof!", "Arf!", "Wuff?"],
    hi: ["Hey hey!", "Hi hi.", "Yo!", "What are we playing?", "Up for a dance?"], pat: ["Hehe.", "That's nice.", "Aww.", "My hair!"], poke: ["Boop!", "Hey!", "That tickles.", "Tag, you're it!", "What's up?"], many: ["Okay, okay!", "I'm getting dizzy...", "Stop, haha!"], back: ["Oh, hello!", "There you are!", "Miss me?"],
    likes: ["console", "uke", "music", "cube", "popcorn", "phone", "drink", "bowl", "tablet", "easy", "lap"], whims: ["dance", "dance", "hips", "hairflip", "wave", "stretch", "peek", "hop", "twirl"], face: "easy",
  },
};
type Rest = "stand" | "floor" | "side" | "edge" | "bag";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

/** The same way of standing with both hands down, for when one of them has something to say. */
const calm = (m: Moment): Moment => {
  const out: Record<string, number> = { ...(m as Record<string, number>) };
  for (const i of ["1", "2"]) {
    const k = 1 - step(24, 64, Math.abs(near(out["e" + i] ?? 0, 0)));
    for (const j of ["s", "e", "u", "l", "z", "h", "b"]) out[j + i] = (j === "e" ? near(out[j + i] ?? 0, 0) : (out[j + i] ?? 0)) * k;
  }
  return out as Moment;
};

const SVG: Partial<Record<Puff, string>> = {
  heart: '<path d="M12 21C4 14.5 2 11 2 7.8 2 5 4.200 3 6.800 3 9 3 11 4.200 12 6.200 13 4.200 15 3 17.200 3 19.800 3 22 5 22 7.800 22 11 20 14.500 12 21z" fill="#ff5a7a"/>',
  star: '<path d="M12 2l3 6.600 7.200.800-5.400 4.900 1.500 7.100L12 17.800 5.700 21.400l1.500-7.100L1.800 9.400 9 8.600z" fill="#ffc94a"/>',
  note: '<path d="M9 18.500a3 3 0 1 1-2-2.830V5l12-2.500v13a3 3 0 1 1-2-2.830V7L9 8.700z" fill="#b79bff"/>',
  drop: '<path d="M12 3c4 5.500 6 8.700 6 11.500a6 6 0 0 1-12 0C6 11.700 8 8.500 12 3z" fill="#8fd0ff"/>',
  spark: '<path d="M12 1l2.300 8.700L23 12l-8.700 2.300L12 23l-2.300-8.700L1 12l8.700-2.300z" fill="#ffe08a"/>',
};

export class Duo {
  readonly her: Her;
  readonly cat: Cat | Corgi;
  readonly me: Somebody;
  readonly canvas = document.createElement("canvas");
  private p: Painter;
  /** her pet has a small picture of its own, so it can be anywhere she isn't */
  readonly petCanvas = document.createElement("canvas");
  private pp: Painter;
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
  private act: { name: string; take?: string | null; at: number; long: number; puffs: number; yaw0: number; real?: string; mirrored?: boolean; way: Way; then?: () => void } | null = null;
  private rest: Rest = "stand";
  private restUntil = 0;
  private nap = false;
  private mood = { face: "calm", until: 0 };
  /** standing about, hands that talk, waving: from one pose to the next */
  private acting!: Acting;
  private living: Living | null = null;
  private performing: Performing | null = null;
  /** what the head of the face being performed does, added to hers */
  private headReal = { nod: 0, look: 0, tilt: 0 };
  /** how far what she is doing has carried her to the side */
  private drift = 0;
  /** the face of the person in the take she is playing, if it was filmed; cleared every frame */
  private seen: { c: Seen; mirrored: boolean; w: number } | null = null;
  private voice = 0;
  /** what her body is doing, and since when: a new thing starts softly */
  private doing = { what: "", at: 0 };
  /** lids lowered over eyes that look down */
  private droop = 0;
  private blink = { at: -9, next: 1.5, twice: false };
  private glance = { x: 0, y: 0, until: 0 };
  private gx = new Spring(0, 900, 56);
  private gy = new Spring(0, 900, 56);
  /** the spot her eyes rest on */
  private eyes = { x: 0, y: 0, dx: 0, dy: 0, next: 0 };
  private headTurn = new Spring(0, 46, 12);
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
  /** each is drawn on a small canvas that follows her, or it, about */
  private size = { w: 0, h: 0, pw: 0, ph: 0 };
  private dead = false;
  /** her beanbag, when she has one */
  readonly bag: Bag | null = null;
  /** what she is busy with while nobody needs her, and which one of it (she has three books) */
  private using: Pastime | null = null;
  private usingArt = "";
  private useUntil = 0;
  /** you gave it to her: she keeps it until then */
  private given = 0;
  private momentAt = 0;
  private you: (Person & { at: number; side: number; since: number; gone: number }) | null = null;
  private welcomed = -1e9;

  static async make(o: DuoOptions): Promise<Duo> {
    // what the two of them share (hands, movement, things, the bag) comes from ADA's folder
    const { dir } = PEOPLE[o.who ?? "ada"], own = o.base.replace(/ada\/$/, `${dir}/`), sheet: Sheet = await (await fetch(`${own}${dir}.json`)).json();
    const art = new Image();
    art.src = `${own}${dir}.webp`;
    await art.decode();
    const faces = new Image(), net = await (await fetch(own + "face.bin")).arrayBuffer();
    faces.src = own + "faces.webp";
    await faces.decode();
    const hand = await (await fetch(o.base + "hand.bin")).arrayBuffer(), moves = new Moves(await (await fetch(o.base + "moves.json")).json(), await (await fetch(o.base + "moves.bin")).arrayBuffer());
    let bag: HTMLImageElement | null = null;
    if (o.bag) {
      bag = new Image();
      bag.src = o.base + "bag.webp";
      // without it she sits on the floor, as before
      await bag.decode().catch(() => (bag = null));
    }
    // what she holds; without the picture her hands stay empty
    const things = new Image();
    things.src = o.base + "things.webp";
    const held = await things.decode().then(() => things, () => null);
    const dance = PEOPLE[o.who ?? "ada"].dances ? await fetch(own + "dance.json").then((r) => r.json(), () => null).then((f: DanceFile | null) => f && new Dance(f)) : null;
    // recordings of real people, on her own build
    const takes = await Promise.all([fetch(own + "takes.json").then((r) => r.json() as Promise<TakesFile>), fetch(own + "takes.bin").then((r) => r.arrayBuffer())]).then(([f, b]) => new Takes(f, b), () => null);
    // and their faces: one pack for everybody
    const looks = await Promise.all([fetch(o.base + "looks.json").then((r) => r.json() as Promise<TakesFile>), fetch(o.base + "looks.bin").then((r) => r.arrayBuffer())]).then(([f, b]) => new Takes(f, b), () => null);
    return new Duo(o, sheet, art, faces, net, hand, moves, bag, held, dance, takes, looks);
  }

  private constructor(private o: DuoOptions, sheet: Sheet, art: HTMLImageElement, faces: HTMLImageElement, net: ArrayBuffer, hand: ArrayBuffer, private moves: Moves, bag: HTMLImageElement | null, private things: HTMLImageElement | null, private dance: Dance | null, private takes: Takes | null = null, looks: Takes | null = null) {
    this.performing = looks && new Performing(looks);
    this.p = new Painter(this.canvas);
    this.pp = new Painter(this.petCanvas);
    for (const c of [this.canvas, this.petCanvas]) c.addEventListener("webglcontextlost", () => this.dead || this.o.onLost?.());
    const k = 1.5, fw = Math.ceil(SIDE.box[2] * k) + 8;
    const f = (this.faceCanvas = document.createElement("canvas"));
    f.width = fw + 4 + Math.ceil(CAT_BOX[2] * k);
    f.height = Math.ceil(Math.max(SIDE.box[3], CAT_BOX[3]) * k) + 8;
    const g = f.getContext("2d")!;
    this.me = PEOPLE[o.who ?? "ada"];
    this.her = new Her(sheet, art, net, hand, moves, g, k, this.me.build);
    this.her.facesArt = faces;
    this.acting = new Acting(this.her);
    // her body in space: once it is here she is drawn from it; without it, from her paintings as before
    if (o.solid !== false && typeof document !== "undefined") {
      const tall = 1368 - this.her.y(112), hip = 1368 - this.me.build.F.h1[1];
      import("./solid").then((m) => (o.solid === true || (globalThis as { ADA_SOLID?: boolean }).ADA_SOLID || m.drawsInSpace() ? m.Solid.load(`${o.base.replace(/ada\/$/, `${this.me.dir}/`)}body.glb`, tall, hip) : null)).then((so) => {
        if (so && o.eye) (so.eye = (yaw) => o.eye!(so, yaw)), o.onBody?.(so);
        this.her.solid = so;
        this.dress();
      }, (e) => o.eye && this.o.onLost?.() === undefined && console.warn("her body didn't load", e));
    }
    this.living = this.takes && new Living(this.takes);
    this.cat = this.me.pet === "corgi" ? new Corgi(sheet) : new Cat(sheet, g, k, fw + 4);
    this.cat.painter = this.pp;
    this.pp.texture(0, art, true);
    this.pp.texture(1, f, true);
    this.p.texture(0, art, true);
    this.p.texture(1, f, true);
    this.p.texture(3, faces, true);
    for (const c of [this.canvas, this.petCanvas]) (c.className = "duo-canvas"), c.setAttribute("aria-hidden", "true");
    // who is in front of whom is settled in here and nowhere else
    o.host.style.isolation = "isolate";
    this.canvas.style.zIndex = "3";
    this.bubble.className = "duo-say";
    o.host.append(this.canvas, this.petCanvas, this.bubble);
    this.bubble.style.zIndex = "9";
    if (things) this.p.texture(2, things, true);
    if (bag) {
      this.bag = new Bag(o.host, bag, this.canvas);
    }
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

  /** In the clothes that were picked. */
  dress(id = this.o.outfit?.() ?? "usual") {
    // (how far below her hips Mint's hoodie ends)
    this.her.solid?.wear(outfit(id), this.me.dir === "mint" ? 0.125 : 0);
  }

  private get now() {
    return performance.now() / 1000;
  }
  get H() {
    return this.o.tall();
  }
  private resize() {
    if (this.o.eye) return void ((this.dpr = Math.min(2, window.devicePixelRatio || 1)), (this.canvas.style.display = this.petCanvas.style.display = "none"));
    const H = this.H, dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.ceil(H * 2), h = Math.ceil(H * 1.62), pw = Math.ceil(H * 1.3), ph = Math.ceil(H * 0.9);
    if (w === this.size.w && h === this.size.h && dpr === this.dpr) return;
    this.size = { w, h, pw, ph };
    this.dpr = dpr;
    for (const [c, x, y] of [[this.canvas, w, h], [this.petCanvas, pw, ph]] as [HTMLCanvasElement, number, number][]) {
      c.width = Math.round(x * dpr);
      c.height = Math.round(y * dpr);
      c.style.width = `${x}px`;
      c.style.height = `${y}px`;
    }
  }

  /* ---------------- what others tell her ---------------- */

  /** Something happened: nobody is asleep any more. */
  wake() {
    this.touched = performance.now();
    if (!this.nap) return;
    this.nap = false;
    this.cplan = { do: "sit", x: this.cx, until: this.now + rnd(4, 8) };
    // out of the beanbag she gets up without a stretch: somebody wants her
    if (this.rest === "bag") return void this.getUp();
    this.rest = "stand";
    this.restUntil = this.now + 6;
    this.do("stretch");
  }
  private getUp() {
    if (this.rest === "bag") this.bag?.thump(-1.6);
    this.rest = "stand";
    this.restUntil = this.now + rnd(5, 9);
  }
  setState(s: State) {
    if (s !== "idle") this.wake();
    if (s === this.state) return;
    this.state = s;
    if (s !== "idle") {
      this.goal = null;
      // what you just asked her to do goes on while she answers
      if (this.act && s !== "listening" && (this.act.name === "think" || this.now - this.act.at > 2.5)) this.act = null;
      // she gets up for you
      if (this.rest === "bag") this.getUp();
      this.rest = "stand";
    } else {
      this.restUntil = this.now + rnd(3, 7);
      // you sent her somewhere, and she answered first: now she goes
      const w = this.wish;
      this.wish = null;
      if (w && this.now < w.until) setTimeout(() => this.state === "idle" && !this.asking && w.go(), 500);
    }
    if (s === "listening") this.setMood("curious", 2.5);
    if (s === "thinking") this.do("think");
  }
  setMood(m: string, hold = 8) {
    const face = MOODS[m] ?? (FACES[m] ? m : "");
    // a face you asked for stays on while she answers
    if (face && this.now >= this.posed) this.mood = { face, until: this.now + hold };
  }
  private posed = 0;
  /** Make a face, on request: facing you, for a few seconds. */
  face(name: string): boolean {
    if (!FACES[name]) return false;
    this.wake();
    this.act = null;
    this.goal = null;
    if (this.rest === "bag" || this.rest === "side") this.rest = "stand";
    // hands empty, eyes on you
    this.using = null;
    this.useUntil = this.now + 14;
    this.given = 0;
    this.gazeYaw = 0;
    this.restUntil = this.now + 7;
    this.posed = this.now + 5;
    this.mood = { face: name, until: this.posed };
    return true;
  }
  /** Start an action by name. Anything unknown is ignored. */
  do(name: string, then?: () => void): boolean {
    const a = ACTS[name];
    if (!a) return false;
    this.touched = performance.now();
    if (name !== "stretch") this.nap = false;
    this.rest = "stand";
    this.goal = null;
    const take = name === "dance" && this.dance ? null : (this.takes?.pick(TAKEN[name] ?? name) ?? null);
    const real = take || SCORES[name] || (name === "dance" && this.dance) ? undefined : a.real && pick(a.real);
    this.act = { name, take, at: this.now, long: take ? this.takes!.long(take) : SCORES[name] ? length(SCORES[name]) : name === "dance" && this.dance ? this.dance.long : real ? this.moves.long(real) : a.long, puffs: 0, yaw0: this.her.yaw.x, real, mirrored: Math.random() < 0.4, way: {}, then };
    if (name === "hairflip") setTimeout(() => (this.her.ruffle = 2.4), 560);
    return true;
  }
  /** Her voice has started: these are the shapes her mouth makes, on the voice's own clock. */
  speak(track: Track, text: string, now?: () => number) {
    this.wake();
    this.her.speak(track, now);
    if (text && this.now > this.mood.until) this.setMood(feel(text), Math.max(3, track.dur + 0.6));
    // a laugh in her voice is a laugh in her face, at that moment
    const started = ++this.talks, clock = now ?? (() => performance.now() / 1000);
    for (const a of track.acts ?? []) setTimeout(() => this.talks === started && this.react(a.what, a.to - a.at), Math.max(0, (a.at - (now ? clock() : 0)) * 1000 - 120));
  }
  private talks = 0;
  private react(what: string, secs: number) {
    const face: Record<string, string> = { laugh: "laugh", gasp: "surprised", sigh: "calm", uhm: "curious", oh: "curious" };
    if (face[what]) this.setMood(face[what], secs + (what === "laugh" ? 1.1 : 0.5));
    if (what === "laugh" && this.held === null) this.her.ruffle = Math.max(this.her.ruffle, 0.7);
  }
  hush() {
    this.talks++;
    this.her.hush();
  }
  /** Where to look (a window, a hand the camera sees), for a while. */
  look(x: number, y: number, hold = 3) {
    this.watch = { x, y, until: this.now + hold };
  }
  /** Where you are, as her camera sees it: she looks at you, and comes along when you move over. Null when nobody is there. */
  person(p: Person | null) {
    const t = this.now, was = this.you;
    if (!p) {
      if (was && !was.gone) was.gone = t;
      return;
    }
    const side = p.x < -0.34 ? -1 : p.x > 0.34 ? 1 : 0;
    const away = was?.gone ? t - was.gone : was ? 0 : 1e9;
    this.you = { ...p, at: t, side, since: was && was.side === side ? was.since : t, gone: 0 };
    // you were away for a while, and here you are again
    if (away > 60 && away < 1e8 && t - this.welcomed > 600 && this.state === "idle" && !this.held) {
      this.welcomed = t;
      this.wakeQuiet();
      if (this.rest === "bag") this.getUp();
      this.do("wave");
      this.say(pick(this.me.back));
    }
  }

  /** The window grew or shrank by this much at the top: everyone stays where they were on the screen. */
  shift(dy: number) {
    this.y += dy;
    this.cy += dy;
    this.mouse.y += dy;
    if (this.held) this.held.y0 += dy;
  }
  /** Stay as you are for so many seconds: somebody is talking. */
  stay(secs: number) {
    this.restUntil = Math.max(this.restUntil, this.now + secs);
  }
  /** Sit down, stand up, lie down for a nap, or sit with the cat. */
  settle(how: "stand" | "floor" | "side" | "nap" | "bag") {
    this.wish = { until: this.now + 60, go: () => this.settle(how) };
    if (this.bag && this.o.bag?.() && (how === "bag" || how === "nap")) {
      this.touched = performance.now();
      const drop = () => {
        this.sink();
        if (how === "nap") (this.nap = true), (this.asleepAt = this.now), (this.touched = performance.now() - 400_000);
      };
      return this.rest === "bag" ? drop() : this.walkTo(this.spot, drop);
    }
    if (how === "bag") how = "floor";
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
  /**
   * Time for a glass of water, a break...: she comes out of the beanbag, shows you what she means, and
   * her bubble has buttons. `answer` gets the one you press; a click on her counts as the first.
   */
  nudge(n: { id: string; kind: string; text: string; buttons: [string, string][] }, answer: (what: string) => void, ms = 90_000) {
    if (!NUDGES[n.kind]) return this.say(n.text, 6000);
    this.wakeQuiet();
    this.act = null;
    if (this.rest === "bag") this.getUp();
    this.rest = "stand";
    this.asking = { id: n.id, kind: n.kind, at: this.now, until: this.now + ms / 1000, text: n.text, first: n.buttons[0]?.[0] ?? "done", answer };
    this.usingArt = NUDGES[n.kind].use;
    const b = this.bubble, row = document.createElement("span");
    b.textContent = n.text;
    row.className = "duo-ask";
    for (const [what, label] of n.buttons) {
      const e = document.createElement("button");
      e.type = "button";
      e.textContent = label;
      e.addEventListener("click", (v) => (v.stopPropagation(), this.answered(what)));
      row.append(e);
    }
    b.append(row);
    b.classList.add("on", "asks");
    clearTimeout((b as any).t);
    (b as any).t = setTimeout(() => this.asking?.id === n.id && this.unask(), ms);
  }
  private asking: { id: string; kind: string; at: number; until: number; text: string; first: string; answer: (what: string) => void } | null = null;
  /** It was answered somewhere else, or nobody was there. */
  unask(id?: string) {
    if (!this.asking || (id && this.asking.id !== id)) return;
    this.asking = null;
    this.bubble.classList.remove("on", "asks");
    this.restUntil = this.now + 5;
  }
  private answered(what: string) {
    const a = this.asking;
    if (!a) return;
    if (what === "stretch" || what === "look") return this.together(what, () => a.answer("done"));
    this.unask();
    a.answer(what);
    if (what === "done") this.do(a.kind === "sleep" ? "kiss" : "cheer");
    else this.do("nod");
  }
  /** She does it with you, and counts. */
  private together(what: string, done: () => void) {
    this.unask();
    const steps: [string, number][] = what === "look" ? [["Something far away...", 5], ["Keep looking...", 6], ["Nearly there...", 6], ["Blink a few times.", 4]] : [["Arms up, and stretch!", 7], ["Over to one side... and the other.", 7], ["Roll your shoulders.", 6], ["Deep breath in... and out.", 6]];
    const kinds = what === "look" ? ["eyes", "eyes", "eyes", "eyes"] : ["rest", "rest", "posture", "posture"];
    let i = 0;
    const next = () => {
      if (i >= steps.length) return this.unask(), this.do("cheer"), this.say(what === "look" ? "Much better." : "There. Now walk a little!", 3200), done();
      const [text, secs] = steps[i], kind = kinds[i++], id = `together ${i}`;
      this.nudge({ id, kind, text, buttons: [] }, () => {}, secs * 1000 + 400);
      setTimeout(() => this.asking?.id === id && next(), secs * 1000);
    };
    next();
  }
  say(text: string, ms = 1900) {
    const b = this.bubble;
    // what she is asking stays up
    if (this.asking) return;
    b.textContent = text;
    b.classList.add("on");
    clearTimeout((b as any).t);
    (b as any).t = setTimeout(() => b.classList.remove("on"), ms);
  }
  get where() {
    return { x: this.x, y: this.y, cat: { x: this.cx, y: this.cy } };
  }
  /** not talking, listening or thinking */
  get quiet() {
    return this.state === "idle" && !this.her.talk;
  }
  get sleeping() {
    return this.nap;
  }
  /** awake, on her feet, and with nothing to do for anybody */
  get free() {
    return !this.nap && !this.act && !this.goal && !this.held && !this.asking && !this.falling && this.state === "idle" && !this.her.talk && this.given < this.now && this.rest !== "bag" && !this.paused;
  }
  /** A place to stop, moved aside when somebody stands there. */
  private aside(x: number): number {
    const r = this.o.room(), near_ = this.H * 0.6, lo = r.left + this.H * 0.2, hi = r.right - this.H * 0.2;
    for (const o of this.o.others?.() ?? []) if (Math.abs(x - o) < near_) x = o + (x >= o ? near_ : -near_) > hi ? o - near_ : o + (x >= o ? near_ : -near_) < lo ? o + near_ : o + (x >= o ? near_ : -near_);
    return x;
  }

  /* ---------------- the mouse ---------------- */

  /** Is this spot on one of them? */
  /** Where the two of them are right now, with room for their arms and the tail. */
  boxes(): { x: number; y: number; w: number; h: number }[] {
    const H = this.o.tall?.() ?? 250, out = [{ x: this.x - H * 0.34, y: this.y - H * 1.08, w: H * 0.68, h: H * 1.16 }];
    if (this.bag && this.o.bag?.()) out.push({ x: this.bag.x - H * 0.27, y: this.o.room().floor - H * 0.45, w: H * 0.54, h: H * 0.47 });
    if (this.petOn) out.push({ x: this.cx - H * 0.3, y: this.cy - H * 0.42, w: H * 0.6, h: H * 0.48 });
    return out.map((b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }));
  }
  /** Where she stands before she lets herself fall into the beanbag. */
  private get spot() {
    const b = this.bag!, s = this.H / TALL;
    return b.x + b.dir * 357 * s + b.seat - b.dir * 48 * s;
  }
  private sink() {
    this.rest = "bag";
    this.act = null;
    this.goal = null;
    this.restUntil = this.now + rnd(60, 200);
    if (this.given < this.now) this.useUntil = 0;
    this.wakeQuiet();
    // she lands a moment after she lets go
    setTimeout(() => this.rest === "bag" && (this.bag?.thump(2.6), (this.her.ruffle = -1.2), this.her.wind.gust = 0.3), 300);
  }
  private bagHeld: { dx: number; dy: number; moved: boolean; x0: number; y0: number } | null = null;
  /** the beanbag through the air: how high it is, and how fast it goes; null when it stands where it belongs */
  private bagFly: { vx: number; vy: number } | null = null;
  /** the pet lies in the beanbag, or was put somewhere and stays there a while */
  private perch = false;
  private catStay = 0;
  private vx = 0;
  private cvx = 0;
  /** let go over the beanbag: she slides down into her seat */
  private sliding = 0;
  /** quick turns of the mouse, one after the other: a tickle, or a good shake */
  private wiggle = { dir: 0, n: 0, at: 0, next: 0 };
  private shaken = 0;
  private get bagLift() {
    return this.bag?.lift ?? 0;
  }
  /** the beanbag is off the floor, or being moved */
  private get bagAway() {
    return !!this.bagHeld?.moved || !!this.bagFly;
  }

  hit(x: number, y: number): "her" | "cat" | "bag" | "say" | null {
    // face to face, meet.ts knows which part of her is touched
    if (this.o.eye) return null;
    if (this.asking) {
      const r = this.bubble.getBoundingClientRect();
      if (x > r.left && x < r.right && y > r.top && y < r.bottom) return "say";
    }
    const H = this.H, near = ([a, b]: [number, number], r: number, l = this.left, u = this.top) => Math.hypot(x - l - a / this.dpr, y - u - b / this.dpr) < r;
    if (this.petOn && (near(this.cat.spots.head, H * 0.085, this.pleft, this.ptop) || near(this.cat.spots.body, H * 0.095, this.pleft, this.ptop))) return "cat";
    const s = this.her.spots;
    if (near(s.head, H * 0.15) || near(s.chest, H * 0.125) || near(s.hip, H * 0.1)) return "her";
    // legs, while she stands
    if (this.rest === "stand" && Math.abs(x - this.x) < H * 0.09 && y > this.y - H * 0.42 && y < this.y) return "her";
    if (this.bag && this.o.bag?.() && this.bag.hit(x, y, this.o.room().floor - this.bag.lift)) return "bag";
    return null;
  }
  private left = 0;
  private top = 0;
  private pleft = 0;
  private ptop = 0;

  /** The mouse moved (anywhere). Returns what it is over, if that is one of them. */
  pointer(x: number, y: number): "her" | "cat" | "bag" | "say" | null {
    const t = this.now, m = this.mouse, dt = Math.max(0.008, t - m.at);
    m.vx = mix(m.vx, (x - m.x) / dt, 0.4);
    m.vy = mix(m.vy, (y - m.y) / dt, 0.4);
    if (t - m.at > 0.5) m.vx = m.vy = 0;
    const moved = Math.hypot(x - m.x, y - m.y);
    m.x = x; m.y = y; m.at = t;
    if (this.bagHeld) {
      const h = this.bagHeld;
      if (!h.moved && Math.hypot(x - h.x0, y - h.y0) > 7) {
        h.moved = true;
        this.bagFly = null;
        this.o.onDrag?.(true);
        // whoever is in it goes along for the ride
        if (this.rest === "bag") this.wakeQuiet(), this.setMood("surprised", 1.2);
      }
      return "bag";
    }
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
        else (this.cat.look.meow = 1), (this.perch = false);
      }
      if (h.moved && h.who === "her" && this.turns(m.vx, 900, 6)) (this.shaken = t), this.setMood("dizzy", 2);
      return h.who;
    }
    const hit = this.hit(x, y), over = hit === "bag" || hit === "say" ? null : hit;
    if (over !== m.over) {
      m.over = over;
      m.since = t;
    }
    if (over) this.touched = performance.now();
    if (over === "her" && !this.asking && this.quiet && this.turns(m.vx, 240, 6)) {
      // back and forth over her, quickly: that tickles
      this.wakeQuiet();
      this.rest === "bag" ? this.setMood("laugh", 2.4) : this.do("laugh");
      this.say(pick(["That tickles!", "Hehe, stop!", "Okay, okay!"]));
    }
    if (over === "her" && Math.abs(m.vx) > 260) this.her.ruffle = clamp(this.her.ruffle + m.vx / 9000, -1.6, 1.6);
    if (over === "cat") {
      this.stroke += moved;
      if (this.nap === false && this.cplan.do === "sleep") this.cat.ear = 1;
    }
    return hit;
  }
  /** The mouse went back and forth `many` times in a row, faster than `fast`. */
  private turns(vx: number, fast: number, many: number): boolean {
    const w = this.wiggle, t = this.now, dir = Math.abs(vx) > fast ? Math.sign(vx) : 0;
    if (t - w.at > 0.45) w.n = 0;
    if (!dir) return false;
    if (dir !== w.dir) (w.dir = dir), w.n++;
    w.at = t;
    if (w.n < many || t < w.next) return false;
    w.n = 0;
    w.next = t + 5;
    return true;
  }
  /** The wheel turned over one of them: her hair blows, the pet is stroked, the beanbag is patted. */
  wheel(x: number, y: number, by: number): boolean {
    const who = this.hit(x, y);
    if (!who || who === "say") return false;
    if (who === "her") this.her.ruffle = clamp(this.her.ruffle + Math.sign(by) * 0.7, -1.8, 1.8);
    else if (who === "bag") this.bag!.thump(0.9);
    else (this.stroke += this.H * 0.2), (this.cat.ear = 1);
    return true;
  }
  private wakeQuiet() {
    this.nap = false;
    this.touched = performance.now();
  }
  /** Pressed: true when it was on one of them, and so not for what lies behind. */
  press(x: number, y: number): boolean {
    const who = this.hit(x, y);
    if (!who || who === "say") return false; // (her bubble has real buttons)
    if (who === "bag") {
      this.bagHeld = { dx: x - this.bag!.x, dy: y - (this.o.room().floor - this.bag!.lift), moved: false, x0: x, y0: y };
      return true;
    }
    this.o.onPress?.();
    this.held = { who, dx: x - (who === "her" ? this.x : this.cx), dy: y - (who === "her" ? this.y : this.cy), x0: x, y0: y, moved: false, at: this.now, id: 0 };
    return true;
  }
  release(): boolean {
    const bag = this.bagHeld;
    if (bag) {
      this.bagHeld = null;
      if (bag.moved) {
        const m = this.mouse, still = this.now - m.at > 0.12;
        this.bagFly = { vx: still ? 0 : clamp(m.vx * 0.5, -1600, 1600), vy: still ? 0 : clamp(m.vy * 0.4, -1100, 500) };
        return true;
      }
      this.bag!.thump(1.2);
      // a click on it: off she goes to rest, or up she gets
      this.rest === "bag" ? this.getUp() : this.settle("bag");
      return true;
    }
    const h = this.held;
    if (!h) return false;
    this.held = null;
    if (h.moved) {
      // let go while the mouse still moves: she flies on a little
      const m = this.mouse, still = this.now - m.at > 0.12, vx = still ? 0 : clamp(m.vx * 0.55, -1700, 1700), vy = still ? 0 : clamp(m.vy * 0.45, -1200, 500);
      if (h.who === "her") (this.falling = true), (this.vy = vy), (this.vx = vx);
      else (this.cvy = vy), (this.cvx = vx), (this.catStay = this.now + 25), (this.cplan = { do: "jump", x: this.cx, until: this.now + 6 }), this.o.onDrag?.(false);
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
      this.o.onTouch?.("pet");
      this.cat.look.meow = 1;
      this.cplan = { do: "jump", x: this.cx, until: t + 0.8 };
      this.cvy = -this.H * 1.5;
      this.puff("heart", this.cx, this.cy - this.H * 0.32);
      return this.catSay(pick(this.me.meow));
    }
    if (this.asking && !quick) return this.answered(this.asking.first);
    if (quick) return this.o.onDouble ? this.o.onDouble() : void this.do("twirl");
    const s = this.her.spots.head, onHead = Math.hypot(x - this.left - s[0] / this.dpr, y - this.top - s[1] / this.dpr) < this.H * 0.16;
    // a moment to see whether it's a double click
    k.timer = window.setTimeout(() => {
      if (wasAsleep) return void (this.do("stretch"), this.say("Mm... I'm up."));
      if (k.n >= 5) return void (this.do("dizzy"), this.say(pick(this.me.many)));
      this.o.onTouch?.(onHead ? "pat" : "poke");
      if (onHead) {
        this.do("giggle");
        this.setMood("happy", 2.4);
        this.puff("heart", this.x, this.y - this.H * 0.98);
        return this.say(pick(this.me.pat));
      }
      this.do(pick(["hop", "wave", "hop", "kiss", "twirl", "laugh", "peek", "salute", "cheer", "hairflip"]));
      this.say(pick(this.me.poke));
    }, 260);
  }
  /** Face to face: you touched her here. */
  touch(what: "head" | "stroke" | "cheek" | "hand" | "shoulder") {
    this.wake();
    const m = this.me;
    if (what === "stroke") return this.setMood("happy", 2.6), (this.her.ruffle = Math.max(this.her.ruffle, 1.2)), void this.say(pick(m.pat));
    if (what === "head") return this.setMood("happy", 2.4), this.act || this.do("nod"), void this.say(pick(m.pat));
    if (what === "cheek") return this.setMood(m.dances ? "playful" : "surprised", 1.8), void this.say(pick(m.poke));
    if (what === "hand") return this.setMood("smile", 3), void this.do(pick(["wave", "thumbs", "peace"]));
    this.setMood("smile", 2.5);
    this.say(pick(m.poke));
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
    if (this.asking || this.held || this.falling || this.bagAway || this.cair || this.act || this.goal || this.speed > 1 || this.her.talk || this.cplan.do === "zoom" || this.cplan.do === "hunt" || this.cplan.do === "go" || this.cplan.do === "jump") return 60;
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
    this.moveBag(dt, r, s);
    this.express(dt);
    this.cat.live(dt);
    this.draw(dt, s);
  }

  private moveHer(dt: number, r: Room, s: number) {
    const t = this.now, H = this.H, her = this.her, still = this.o.still?.() ?? false;
    her.holds = "";
    her.grip = null;
    her.hands = [null, null];
    her.way = "easy";
    if (!(this.act?.name === "dance" && this.dance)) this.step += (this.drift - this.step) * (1 - Math.exp(-dt * 10));
    this.drift = 0;
    this.seen = null;
    /** a take's pose; where only the upper body was filmed, the legs go on standing as they were */
    const whole = (m: Take, base: Moment, mirrored: boolean, w = 1): Moment => {
      if (m.fa > 0.5) this.seen = { c: m as unknown as Seen, mirrored, w };
      if (m.lg > 0.5) return m;
      const out: Record<string, number> = { ...(m as Record<string, number>) };
      for (const k of LEGS) out[k] = (base as Record<string, number>)[k] ?? 0;
      return out as Moment;
    };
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
    // the bag was moved from under her, or put away
    if (this.rest === "bag" && (!this.bag || !this.o.bag?.() || (Math.abs(this.x - this.spot) > H * 0.12 && !this.bagAway && t > this.sliding))) this.getUp();
    const rides = this.rest === "bag" && this.bagAway;
    if (rides) (this.x = this.spot), (this.y = r.floor - this.bagLift);
    else if (this.rest === "bag" && t < this.sliding) this.x += (this.spot - this.x) * (1 - Math.exp(-dt * 13));
    this.comeAlong(t, r, still);
    if (this.falling) {
      this.vy += 2600 * dt;
      this.y += this.vy * dt;
      this.x += this.vx * dt;
      const a = r.left + H * 0.2, z = Math.max(a, r.right - H * 0.2), b = this.bag;
      // off the side of the screen, a little slower
      if ((this.x < a && this.vx < 0) || (this.x > z && this.vx > 0)) (this.x = clamp(this.x, a, z)), (this.vx *= -0.45);
      const dizzy = t - this.shaken < 6;
      if (b && this.o.bag?.() && !this.bagAway && this.vy > 0 && Math.abs(this.x - b.x) < H * 0.26 && this.y > ground - H * 0.24) {
        // into the beanbag with her
        this.falling = false;
        this.vy = this.vx = 0;
        this.sliding = t + 0.6;
        this.sink();
        this.o.onDrag?.(false);
        this.setMood(dizzy ? "dizzy" : "happy", 2.6);
      } else if (this.y >= ground) {
        this.y = ground;
        this.falling = false;
        this.vy = this.vx = 0;
        this.puff("spark", this.x, this.y - H * 0.06);
        this.o.onDrag?.(false);
        her.pose.sq = -0.07;
        this.do(dizzy ? "dizzy" : pick(["hips", "giggle", "wave"]));
        this.shaken = 0;
      }
      her.ease({ s1: 140, e1: 20, s2: 140, e2: 20, k1: 0.3, k2: 0.1 }, dt, 140);
      her.live(dt, 0);
      return;
    }
    if (!rides) this.y += (ground - this.y) * (1 - Math.exp(-dt * 14));
    const lo = r.left + H * 0.2, hi = Math.max(lo, r.right - H * 0.2);
    if (!this.goal && !this.held && !rides) this.x = clamp(this.x, lo, hi);

    let pose: Moment = {}, yaw = 0, stiff = 95, walking = 0, recorded = false;
    // how she stands right now, as somebody really did; only moved on when it is needed
    const stand = (): Moment => {
      if (this.living?.can("idle")) {
        const m = this.living.step("idle", still ? dt * 0.4 : dt);
        her.hands = fingers(m);
        this.drift = m.mx * s;
        return m;
      }
      const now = this.acting.stand(still ? dt * 0.4 : dt);
      her.hands = now.hands;
      return now.pose;
    }, talks = this.state === "speaking" || !!her.talk;
    if (this.goal) {
      const to = clamp(this.goal.x, lo, hi), d = to - this.x, CYCLE = her.cycle, pace = CYCLE * s * (this.goal.run ? 1.45 : 0.92);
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
        const act = this.act, a = ACTS[act.name], el = t - act.at, long = act.long, u = long ? el / long : 0;
        if (act.name === "dance" && this.dance && u < 1) return this.dancing(this.dance, el, dt, s);
        if (long && u >= 1) {
          const then = act.then, full = a.spin;
          this.act = null;
          if (full) her.yaw.set(0);
          this.restUntil = t + rnd(2, 6);
          then?.();
          pose = stand();
          recorded = true;
        } else {
          // she comes to it from how she stands, and goes back to that
          const into = long ? Math.min(0.5, long * 0.22) : 0.45, out = long ? Math.min(0.85, long * 0.3) : 0, soften = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
          const w = soften(clamp(el / into)) * (long ? 1 - soften(clamp((el - (long - out)) / out)) : 1);
          const taken = act.take ? this.takes!.at(act.take, el, !!act.mirrored) : null;
          const played = !taken && SCORES[act.name] && this.acting.play(act.name, SCORES[act.name], el, !!act.mirrored, dt);
          if (taken) {
            const base = stand();
            pose = blend(base, whole(taken, base, !!act.mirrored, w), w, act.way);
            her.hands = fingers(taken);
            this.drift = (taken.lg > 0.5 ? taken.mx * s : this.drift) * w;
            recorded = true;
          } else if (played) (pose = played.pose), (her.hands = played.hands), (recorded = true);
          else if (act.real) (pose = blend(stand(), this.moves.at(act.real, el, act.mirrored), w, act.way)), (recorded = true);
          else {
            const base = stand();
            pose = blend(base, { ...calm(base), ...(a.pose?.(el, u) ?? {}) }, w, act.way);
          }
          if (a.hands && w > 0.2 && !played && !taken) {
            const [one, two] = typeof a.hands === "function" ? a.hands(el, u) : a.hands;
            her.hands = act.real && act.mirrored ? [two, one] : [one, two];
          }
          stiff = a.stiff ?? 95;
          yaw = a.yaw ?? pose.yaw ?? 0;
          if (a.spin) {
            her.yaw.set(a.spin * step(0.12, 0.88, u));
            yaw = NaN;
          }
          while (a.puffs && act.puffs < a.puffs.length && u >= a.puffs[act.puffs][0]) this.puff(a.puffs[act.puffs++][1], this.x, this.y - H * 0.98);
        }
        if (this.act?.name === "think" && this.state !== "thinking") this.act = null;
      } else if (this.asking) {
        // what she shows you comes first, also while she says it
        ({ pose, yaw, stiff } = this.showing(t));
        const { hip, wide, k1, k2, low } = stand();
        pose = { hip, wide, k1, k2, low, ...pose };
      } else if (talks) {
        // hands that talk along with her voice, and rest in between
        const heard = her.talk ? clamp(her.look.mouth.o * 1.9 + her.look.mouth.up * 0.3) : 0.6, lively = LIVELY[t < this.mood.until ? this.mood.face : "smile"] ?? 0.7;
        this.voice += (heard - this.voice) * (1 - Math.exp(-dt / 0.13));
        if (this.living?.can("talk")) {
          // real people talking: their hands go on while the voice does, and wait when it pauses
          const m = this.living.step("talk", dt, 0.2 + 0.8 * clamp(this.voice * 2.2) * (0.75 + 0.25 * lively));
          pose = m.lg > 0.5 ? m : whole({ ...m, fa: 0 }, this.living.step2("idle", dt), false);
          her.hands = fingers(m);
          this.drift = m.mx * s;
        } else {
          const now = this.acting.talk(dt, this.voice, lively);
          pose = now.pose;
          her.hands = now.hands;
        }
        // her head marks what matters
        pose.nod = (pose.nod ?? 0) + this.voice * 0.6 * lively;
        pose.shrug = (pose.shrug ?? 0) + this.voice * 0.1;
        yaw = pose.yaw ?? 0;
        recorded = true;
      } else if (this.state === "listening") {
        const base = stand(), yes = Math.max(0, Math.sin(t * 0.83) - 0.72) * 3.5 * Math.sin(t * 9);
        pose = { ...base, tilt: (base.tilt ?? 0) * 0.5 + 6, lean: (base.lean ?? 0) + 2, nod: 0.35 + Math.max(0, yes) };
        recorded = true;
      } else ({ pose, yaw, stiff, recorded } = { recorded: false, ...this.idle(t, r, still, stand) });
      her.yaw.to(Number.isNaN(yaw) ? her.yaw.x : yaw, Number.isNaN(yaw) ? 0 : dt);
    }
    if (this.goal) her.yaw.to(yaw, dt);
    pose.look = clamp((pose.look ?? 0) * (this.headTurn.x ? 0.5 : 1) + this.headTurn.x + this.headReal.look, -1.1, 1.1);
    pose.nod = (pose.nod ?? 0) + this.headReal.nod;
    pose.tilt = (pose.tilt ?? 0) + this.headReal.tilt;
    // a new thing to do starts softly, however quick it is once she is at it
    const what = this.goal ? "walk" : this.act ? `act ${this.act.at}` : this.asking ? "show" : talks ? "talk" : `${this.state} ${this.rest} ${this.nap}`;
    if (what !== this.doing.what) this.doing = { what, at: t };
    const soft = step(0, recorded ? 0.8 : 0.45, t - this.doing.at);
    her.ease({ ...STAND, ...pose }, dt, recorded ? mix(60, 330, soft) : stiff * mix(0.55, 1, soft), recorded);
    if (!this.goal && !this.act) her.pose.walk *= Math.exp(-dt * 8);
    her.wind.gust = Math.max(0, her.wind.gust - dt * 0.5);
    if (!still && Math.random() < dt / 14) (her.wind.gust = rnd(0.25, 0.75)), (her.wind.dir = Math.random() < 0.5 ? -1 : 1);
    her.live(still ? dt * 0.4 : dt, (this.speed / (H * 0.5)) * walking);
  }

  /** Her own dance: she is put exactly where it says, eased in and out at its two ends. */
  private dancing(d: Dance, el: number, dt: number, s: number) {
    const her = this.her, m = d.at(el), w = Math.min(step(0, 0.35, el), 1 - step(d.long - 0.4, d.long, el)), was = this.step;
    this.step = m.mx * s * w;
    if (w >= 1 || el < 0.4) her.yaw.set(mix(near(this.act!.yaw0, m.yaw), m.yaw, step(0, 0.24, el)));
    else her.yaw.to(0, dt);
    her.put(m, w, dt);
    her.hands = this.flourish(el);
    her.live(dt, clamp((this.step - was) / Math.max(dt, 0.001) / this.H, -1, 1) * 0.6);
    her.narrow = d.turning(el) * w;
    const act = this.act!, beats = Math.floor(el / 2.4);
    if (beats > act.puffs) (act.puffs = beats), this.puff("note", this.x + this.step, this.y - this.H * 0.98);
  }
  /** how far a dance has carried her from where she stands */
  private step = 0;
  /** soft hands while she turns, open ones when the arms fly out */
  private flourish(el: number): [HandLike | null, HandLike | null] {
    const p = this.her.pose, k = (s: number, e: number) => step(50, 95, Math.abs(near(s, 0)) + Math.abs(near(e, 0)) * 0.25);
    return [{ easy: 1 - k(p.s1, p.e1), open: k(p.s1, p.e1) }, { easy: 1 - k(p.s2, p.e2), open: k(p.s2, p.e2) }].map((h, i) => (el > 0.2 ? h : i ? null : null)) as [HandLike | null, HandLike | null];
  }

  /** Nothing to do: she rests, looks around, strolls, plays with the cat, or falls asleep. */
  private idle(t: number, r: Room, still: boolean, stand: () => Moment): { pose: Moment; yaw: number; stiff: number; recorded?: boolean } {
    const H = this.H, quiet = (performance.now() - this.touched) / 1000;
    if (!this.nap && quiet > (this.rest === "bag" ? 420 : 170) && this.rest !== "stand" && !this.mouse.over) (this.nap = true), (this.rest = this.rest === "edge" || this.rest === "bag" ? this.rest : "floor"), (this.asleepAt = t);
    if (this.nap) {
      if (Math.random() < 0.006) this.rest === "bag" ? this.puff("z", this.x - this.bag!.dir * H * 0.3, this.y - H * 0.72) : this.puff("z", this.x + H * 0.09, this.y - H * (this.rest === "edge" ? 0.55 : 0.6));
    } else if (t > this.restUntil && !this.mouse.over) this.plan(t, r, still);
    // the hover: she notices you
    const m = this.mouse;
    if (m.over === "her" && t - m.since > 0.45 && t - m.greeted > 25 && !this.nap && !this.held) {
      m.greeted = t;
      if (this.rest === "stand") this.do("wave");
      this.setMood("smile", 3);
      this.say(pick(this.me.hi));
    }
    const sway = drift(t, 1), roll = drift(t, 5);
    if (this.rest === "bag") return { pose: this.inTheBag(t), yaw: this.bag!.dir * 92, stiff: this.nap ? 24 : 52 };
    if (this.nap) {
      const e = step(0, 2.5, t - this.asleepAt), b = Math.sin(t * 1.5) * 0.25;
      return this.rest === "edge" ? { pose: { edge: 1, s1: 14, e1: -12, s2: 14, e2: -12, nod: (2.6 + b) * e, tilt: 11 * e, sw1: 0, sw2: 0 }, yaw: 0, stiff: 26 } : { pose: { floor: 1, wide: 0.1, s1: 27, e1: -74, f1: 1, s2: 27, e2: -74, f2: 1, nod: (3.3 + b) * e, tilt: 10 * e }, yaw: 0, stiff: 26 };
    }
    if (this.rest === "edge") return { pose: this.withFront(t, { edge: 1, s1: 15, e1: -13, s2: 15, e2: -13, sw1: Math.sin(t * 1.9), sw2: Math.sin(t * 1.9 + 2.2), tilt: sway * 4, lean: roll * 1.6, look: drift(t, 9) * 0.2 }, 0.35), yaw: 0, stiff: 60 };
    if (this.rest === "floor") return { pose: this.withFront(t, { floor: 1, wide: 0.1, s1: 26 + sway, e1: -70, f1: 1, s2: 26 - sway, e2: -70, f2: 1, tilt: sway * 4, lean: roll * 1.3, look: drift(t, 9) * 0.2, nod: 0.2 + roll * 0.25 }, 1), yaw: 0, stiff: 60 };
    if (this.rest === "side") {
      const petting = this.petOn && Math.abs(this.cx - this.x - this.sideDir * H * 0.27) < H * 0.09 && this.cplan.do !== "go";
      if (petting) this.cat.purr = 1;
      return { pose: { floor: 1, reach: petting ? 0.62 + Math.sin(t * 3.2) * 0.13 : 0, tilt: petting ? 7 : 2 + sway * 2, lean: sway * 0.8 }, yaw: this.sideDir * 92, stiff: 55 };
    }
    // standing, looking about, her weight now on one leg and now on the other
    const st = stand(), held = this.withFront(t, { hip: st.hip, lean: (st.lean ?? 0) * 0.6, tilt: st.tilt, look: st.look, wide: st.wide, k1: st.k1, k2: st.k2, low: st.low, s2: 6, e2: -10 }, 0);
    if (this.her.holds) return { pose: { ...held, hip: st.hip }, yaw: 0, stiff: 60 };
    return { pose: st, yaw: this.gazeYaw, stiff: 60, recorded: true };
  }

  /** What is in her hands, or on her ears. */
  get busyWith() {
    return this.her.holds ? (this.using?.id ?? "") : "";
  }
  private wish: { until: number; go: () => void } | null = null;
  /** Give her something to do (its name), let her choose ("any"), or take it away ("none"). `here`: only to show it for a moment, where she is. */
  give(id: string, here = false): boolean {
    const p = id === "any" ? pick(PASTIMES.filter((x) => x.art.length && x !== this.using)) : pastime(id);
    this.given = 0;
    if (id === "none") return (this.using = null), (this.useUntil = this.now + 40), true;
    if (!p || !this.things) return false;
    if (here) {
      if (!p.where.includes(this.rest as Where) || this.nap || this.act) this.settle(p.where.includes("stand") ? "stand" : "floor");
      this.wish = null;
      this.take(p, 16);
      this.given = this.now + 16;
      return true;
    }
    const how: Rest = this.bag && this.o.bag?.() && p.where.includes("bag") ? "bag" : "floor";
    if (this.rest !== how || this.nap || this.act) this.settle(how);
    this.take(p, 600);
    this.given = this.now + 600;
    this.wish = { until: this.now + 60, go: () => void this.give(id) };
    return true;
  }
  private take(p: Pastime | null, secs: number) {
    this.using = p;
    this.usingArt = p?.art.length ? pick(p.art) : "";
    this.useUntil = this.now + secs;
    this.momentAt = this.now + rnd(12, 40);
    if (p?.id === "lap" && this.bag) this.cplan = { do: "go", x: this.x + this.bag.dir * this.H * 0.12, until: this.now + 8 };
  }
  /** Something to do where she is, a new one now and then. Null: her hands are free. */
  private busy(t: number): Pastime | null {
    if (this.o.stays) return null;
    const at = this.rest as Where;
    if (this.given > t && this.using?.where.includes(at)) return this.using;
    if (t > this.useUntil || (this.using && !this.using.where.includes(at))) {
      // standing about she mostly has her hands free; sitting down she likes something to do
      const free = at === "bag" ? 0 : at === "stand" ? 0.68 : 0.2;
      const list = Math.random() < free ? [] : PASTIMES.filter((l) => l.where.includes(at) && l !== this.using && (!this.me.likes.length || this.me.likes.includes(l.id)) && (l.id !== "lap" || (this.petOn && this.me.pet === "cat")) && (this.things || !l.art.length));
      let n = Math.random() * list.reduce((a, l) => a + l.often, 0);
      this.take(list.find((l) => (n -= l.often) < 0) ?? list[0] ?? null, at === "stand" ? rnd(9, 20) : rnd(24, 60));
    }
    return this.using;
  }
  /** Little things happen while she is at it: a high score, a plot twist, a note in the air. */
  private moments(t: number, u: Pastime) {
    const H = this.H, high = this.rest === "bag" ? 0.72 : this.rest === "floor" ? 0.62 : this.rest === "edge" ? 0.6 : 1;
    if (u.puff && Math.random() < 0.012) this.puff(u.puff, this.x - (this.rest === "bag" ? this.bag!.dir * H * 0.28 : -H * 0.1), this.y - H * high);
    if (!u.moment || t < this.momentAt || this.mouse.over) return;
    this.momentAt = t + rnd(28, 70);
    const m = pick(u.moment);
    this.mood = { face: m.face, until: t + 2.6 };
    if (m.puff) this.puff(m.puff, this.x - (this.rest === "bag" ? this.bag!.dir * H * 0.3 : 0), this.y - H * high);
    if (Math.random() < 0.4) this.say(pick(m.say), 2400);
  }

  /** Holding out the glass, stretching, looking into the distance. */
  private showing(t: number): { pose: Partial<Pose>; yaw: number; stiff: number } {
    const a = this.asking!, n = NUDGES[a.kind], el = t - a.at, p = n.use ? pastime(n.use) : null;
    if (n.puff && Math.random() < 0.008) this.puff(n.puff, this.x + this.H * 0.1, this.y - this.H * 0.98);
    if (!p) {
      const pose = n.pose?.(el) ?? {};
      // the hand in front of a yawn
      if (a.kind === "sleep") {
        const y = pose.reach ?? 0, h = this.her.hold({ at: [0, 0], w1: [220, 828], w2: [mix(500, 428, y), mix(826, 462, y)], h2: -52 * y });
        return { pose: { ...pose, ...h, reach: 0, f1: 0 }, yaw: 0, stiff: 60 };
      }
      return { pose, yaw: 0, stiff: 70 };
    }
    this.her.holds = p.art[0];
    const f = p.front!(el, 0);
    this.her.grip = f.grip;
    this.her.hands = f.grip.hands ?? p.fingers?.(el) ?? ["hold", "hold"];
    if (a.kind !== "water") return { pose: { ...this.her.hold(f.grip), ...f.pose }, yaw: 0, stiff: 60 };
    // first held up to you, then she has some herself
    const out = 1 - step(4.2, 4.9, el % 12) + step(11.3, 12, el % 12), sip = drink(clamp((el % 12) - 5.4, 0, 6)), bob = Math.sin(el * 2.1) * 3, h = this.her.hold(sip.grip);
    this.her.grip = { at: [mix(sip.grip.at[0], 640, out), mix(sip.grip.at[1], 486 - bob, out)], w1: sip.grip.w1, w2: sip.grip.w2, size: mix(1.1, 1.3, out), tilt: mix(sip.grip.tilt ?? 0, 7, out), over: true };
    const up: Partial<Pose> = { s2: 12, e2: 128 + bob, h2: -4, f2: 1 };
    return { pose: { s1: 6, e1: -10, h1: 0, f1: 0, s2: mix(h.s2!, up.s2!, out), e2: mix(h.e2!, up.e2!, out), h2: mix(h.h2!, up.h2!, out), u2: mix(h.u2!, 0, out), l2: mix(h.l2!, 0, out), f2: 1, tilt: mix(sip.tilt, -5, out), lean: -2 * out, nod: -0.6 * (1 - out) }, yaw: 0, stiff: 70 };
  }

  /** Lying back in the beanbag with something nice to do. */
  private inTheBag(t: number): Partial<Pose> {
    const her = this.her;
    if (this.nap) {
      const e = step(0, 3, t - this.asleepAt), b = Math.sin(t * 1.3);
      return { bag: 1, s1: -8, e1: 44, h1: 8, s2: -20, e2: 46, tilt: 9 * e + b * 0.7, nod: 0.8 * e };
    }
    const u = this.busy(t) ?? pastime("easy")!;
    her.holds = this.usingArt;
    this.moments(t, u);
    if (u.art.length) her.hands = u.side?.(t) ?? ["hold", "hold"];
    const pose = u.bag(t);
    if (u.id === "lap" && this.petOn && this.up > 0.9) {
      // the cat has come up, and gets stroked
      this.cat.purr = 1;
      pose.s1 = 20 + Math.sin(t * 2.6) * 5;
      pose.e1 = 26 + Math.sin(t * 2.6) * 6;
    }
    return pose;
  }
  /** Sitting on the floor, on a ledge, or standing about: the same things, seen from the front. */
  private withFront(t: number, base: Partial<Pose>, lap: number): Partial<Pose> {
    const u = this.busy(t);
    if (!u) return base;
    this.her.holds = this.usingArt;
    this.moments(t, u);
    if (u.id === "music") {
      const beat = Math.sin(t * 2 * Math.PI * 1.02);
      return { ...base, nod: 0.3 + beat * 0.5, tilt: beat * 4.2, lean: beat * 1.4, sw1: base.sw1 ? beat : 0, sw2: base.sw2 ? -beat : 0, k1: lap ? 0 : Math.max(0, beat) * 0.14 };
    }
    const f = u.front?.(t, lap);
    if (!f) return base;
    this.her.hands = f.grip.hands ?? u.fingers?.(t) ?? ["hold", "hold"];
    this.her.grip = f.grip;
    return { ...base, ...this.her.hold(f.grip), ...f.pose, hip: base.hip ?? 0 };
  }

  /** The bag stays in its corner, gives when somebody drops into it, and fills out again. */
  private moveBag(dt: number, r: Room, s: number) {
    const b = this.bag;
    if (!b) return;
    const o = this.o.bag?.() ?? null, wide = 620 * s * 1.02, pad = this.H * 0.13; // her hair hangs over the back of it
    const lo = r.left + wide / 2 + pad, hi = Math.max(lo + 1, r.right - wide / 2 - pad), where = () => clamp((b.x - lo) / (hi - lo));
    const sat = this.rest === "bag" && this.her.pose.bag > 0.1;
    if (o && this.bagHeld?.moved) {
      const m = this.mouse;
      b.x = clamp(m.x - this.bagHeld.dx, lo - pad, hi + pad);
      b.lift = Math.max(0, r.floor - (m.y - this.bagHeld.dy));
      // it swings from where you hold it
      if (this.now - m.at > 0.08) m.vx *= 0.9;
      b.lean += (clamp(m.vx / 1400, -1, 1) * Math.min(1, b.lift / (this.H * 0.1)) * 13 - b.lean) * (1 - Math.exp(-dt * 9));
      if (!sat) b.dir = where() < 0.5 ? 1 : -1;
    } else if (o && this.bagFly) {
      const f = this.bagFly;
      f.vy += 2600 * dt;
      b.lift -= f.vy * dt;
      b.x += f.vx * dt;
      b.lean *= Math.exp(-dt * 9);
      if ((b.x < lo && f.vx < 0) || (b.x > hi && f.vx > 0)) (b.x = clamp(b.x, lo, hi)), (f.vx *= -0.4);
      if (b.lift <= 0) {
        b.lift = 0;
        const hard = f.vy;
        // full of beans: it lands with a flop, hardly bounces, and slides a little way
        if (hard > 160) b.thump(clamp(hard / 420, 1, 4)), this.rest === "bag" && ((this.her.pose.sq = -0.03), (this.her.ruffle = 1));
        f.vy = hard > 700 ? -hard * 0.22 : 0;
        f.vx *= Math.exp(-dt * 11);
      }
      if (!sat) b.dir = where() < 0.5 ? 1 : -1;
      if (b.lift <= 0 && !f.vy && Math.abs(f.vx) < 30) {
        this.bagFly = null;
        b.x = clamp(b.x, lo, hi);
        this.o.onBag?.(where());
        this.o.onDrag?.(false);
        if (this.rest === "bag") this.setMood("happy", 2.4);
      }
    } else if (o) {
      const to = mix(lo, hi, clamp(o.at));
      b.lean *= Math.exp(-dt * 9);
      b.x = b.x && Math.abs(b.x - to) < r.right - r.left ? b.x + (to - b.x) * (1 - Math.exp(-dt * 16)) : to;
      if (!sat || !b.dir) b.dir = o.at < 0.5 ? 1 : -1;
    }
    b.draw(dt, s, r.floor, o && BAG_COLOURS[o.colour] ? o.colour : "violet", this.rest === "bag" && !this.goal ? clamp(this.her.pose.bag) : this.perch ? 0.4 : 0, this.dpr, !!o);
  }

  /** You moved over: a moment later she comes along. */
  private comeAlong(t: number, r: Room, still: boolean) {
    const y = this.you;
    if (!y || y.gone || !y.walk || still || this.o.stays || this.held || this.act || this.goal || this.nap || this.state !== "idle" || t - y.at > 1.5) return;
    // out of the beanbag only when you really have moved over, and not from what you gave her to do
    if (t - y.since < (this.rest === "bag" ? 5 : 1.8) || (this.rest === "bag" && this.given > t) || this.asking) return;
    const to = clamp(mix(r.left, r.right, 0.5 + y.x * 0.42), r.left + this.H * 0.3, r.right - this.H * 0.3);
    if (Math.abs(to - this.x) > this.H * 0.9) this.rest === "bag" && this.getUp(), this.walkQuiet(to, () => (this.restUntil = this.now + rnd(6, 12)));
  }
  private sideDir: 1 | -1 = -1;
  private gazeYaw = 0;

  private plan(t: number, r: Room, still: boolean) {
    if (this.o.stays) {
      this.rest = "stand";
      this.restUntil = t + rnd(7, 18);
      this.gazeYaw = 0;
      if (!still && Math.random() < 0.16) this.quietAct(pick(["nod", "hairflip", "stretch"].filter((w) => ACTS[w])));
      return;
    }
    const roam = still ? 0 : this.o.roam?.() ?? 1, H = this.H, home = mix(r.left, r.right, this.o.home ?? 0.86);
    const sit = (how: Rest) => {
      this.rest = how;
      this.restUntil = t + rnd(24, 60);
      this.sideDir = this.x > (r.left + r.right) / 2 ? -1 : 1;
      if (how === "side" && this.petOn) this.cplan = { do: "go", x: this.x + this.sideDir * H * 0.27, until: t + 6 };
    };
    this.gazeYaw = 0;
    const wasSitting = this.rest !== "stand", bag = !!(this.bag && this.o.bag?.()), quiet = (performance.now() - this.touched) / 1000;
    let n = Math.random();
    // not needed: the beanbag is the place to be. A stroll now and then, and back
    if (bag && this.rest === "bag") {
      if (n < (roam > 1 ? 0.6 : roam ? 0.85 : 1)) return void (this.restUntil = t + rnd(60, 180));
      this.getUp();
      return void (this.restUntil = t + rnd(1.5, 4));
    }
    if (bag && quiet > 22 && n < (roam > 1 ? 0.5 : 0.8)) return this.walkQuiet(this.spot, () => this.sinkQuiet());
    n = Math.random();
    if (wasSitting && n < 0.45) return void (this.restUntil = t + rnd(15, 40));
    if (roam && n > 0.58 - roam * 0.1) {
      // a stroll, sometimes back home, sometimes just along
      const far = roam > 1 ? 1 : 0.5, to = Math.random() < 0.45 ? home + rnd(-0.6, 0.6) * H : this.x + rnd(-1, 1) * (r.right - r.left) * 0.4 * far;
      if (Math.abs(to - this.x) > H * 0.4) return this.walkQuiet(this.aside(to), () => (this.restUntil = this.now + rnd(2, 6)));
    }
    n = Math.random();
    if (!still && n < (this.me.dances ? 0.3 : 0.1)) return void this.quietAct(pick(this.me.whims.filter((w) => ACTS[w])));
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
  private sinkQuiet() {
    const was = this.touched;
    this.sink();
    this.touched = was;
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

  /** the real face that lies over her own, and how much of it */
  private realFace: { now: ReturnType<typeof shown> | null; w: number; mouth: number; lips: boolean; shutL: number; shutR: number; via?: { top: Float32Array; lidL: Float32Array; lidR: Float32Array } } = { now: null, w: 0, mouth: 0, lips: true, shutL: 0, shutR: 0 };
  private express(dt: number) {
    const t = this.now, her = this.her, l = her.look, m = this.mouse;
    // which face: an action's, then a mood, then what she is doing
    const name = this.nap ? "asleep" : this.act ? ACTS[this.act.name].face ?? "calm" : t < this.mood.until ? this.mood.face : this.state === "thinking" ? "thinking" : this.state === "listening" ? "curious" : this.state === "speaking" ? "smile" : m.over === "her" ? "smile" : this.me.face;
    const busy = this.state === "idle" && !this.act && !this.goal && !this.nap && !this.held && t >= this.mood.until && m.over !== "her" && (this.rest === "bag" || !!her.holds) ? this.using : null;
    // eyes on what she is doing, with a look up at you now and then
    const down = !!busy?.eyes && Math.sin(t * 0.31) < 0.93;
    const asks = this.asking && !this.goal && !this.act ? NUDGES[this.asking.kind] : null, sip = asks?.use && (this.asking!.kind !== "water" || (t - this.asking!.at) % 12 > 5.4) ? (this.asking!.kind === "water" ? { open: 0.15, mouth: { o: 0.08, r: 0.9 } } : pastime(asks.use)?.face?.(t - this.asking!.at)) : null;
    const f: Face = sip ?? (asks ? FACES[asks.face ?? "smile"] : undefined) ?? busy?.face?.(t) ?? FACES[name] ?? FACES.calm, k = 1 - Math.exp(-dt / 0.075), slow = 1 - Math.exp(-dt / 0.16);
    const go = (key: "pupil" | "browL" | "browR" | "blush" | "tear", to: number, q = k) => (l[key] += (to - l[key]) * q), melt = (now: Float32Array, to: Float32Array, q: number) => now.forEach((x, i) => (now[i] = x + (to[i] - x) * q));
    // blinking: now and then, sometimes twice. Down fast, up slower, the way lids do
    const b = this.blink;
    if (t > b.next) (b.at = t), (b.twice = !b.twice && Math.random() < 0.16), (b.next = t + (b.twice ? 0.34 : rnd(1.8, 5.5)));
    const since = t - b.at, bl = since < 0.075 ? step(0, 0.075, since) : since < 0.105 ? 1 : 1 - step(0.105, 0.26, since);
    // a real person's face: the one filmed with what her body does, or else a performance of the face she is making
    const kind = PLAYED[this.state === "speaking" || her.talk ? "talk" : name] ?? (this.state === "speaking" || her.talk ? "talk" : ""), plays = !this.seen && !this.nap && !sip && !asks && !busy && !!kind && !!this.performing?.can(kind) && f === (FACES[name] ?? FACES.calm);
    const perf = plays ? this.performing!.step(kind, dt) : (this.performing?.rest(), null), talking = kind === "talk";
    const real = this.seen && !this.nap ? shown(this.seen.c, this.seen.mirrored) : perf ? shown(perf) : null, rw = real ? (this.seen ? this.seen.w : 1) : 0;
    const hk = 1 - Math.exp(-dt / 0.12), hw = perf ? (talking ? 0.75 : 0.6) : 0;
    this.headReal.nod += ((perf?.hp ?? 0) * hw - this.headReal.nod) * hk; this.headReal.look += ((perf?.hy ?? 0) * hw - this.headReal.look) * hk; this.headReal.tilt += ((perf?.hr ?? 0) * hw - this.headReal.tilt) * hk;
    const want = parts(f), low = down ? (this.rest === "bag" ? 0.4 : 0.14) : 0, drop = Math.max(low, clamp(l.gy) * 0.2);
    this.droop += (drop - this.droop) * k;
    // somebody's real face goes with what her body does: brows, lids and mouth as they were seen, blinks and all.
    // It comes over her face and leaves it again as a face changes: in a moment, never from one picture to the next
    const rf = this.realFace;
    if (real) (rf.now = real), (rf.lips = !talking);
    rf.w += ((real ? rw : 0) - rf.w) * (1 - Math.exp(-dt / 0.14));
    rf.mouth += ((real && rf.lips ? 1 : 0) - rf.mouth) * (1 - Math.exp(-dt / 0.14));
    if (rf.now && rf.w > 0.004) {
      const R = rf.now, to = (a: Float32Array, b: Float32Array, w: number) => a.map((x, i) => x + (b[i] - x) * w);
      // a recorded face never moves one eye alone: both lids take the same from it (a wink is asked for by name, not found in a recording)
      const lid = R.lidL.map((x, i) => (x + R.lidR[i]) / 2);
      want.top = to(want.top, R.top, rf.w); want.lidL = to(want.lidL, lid, rf.w); want.lidR = to(want.lidR, lid, rf.w);
      // while she speaks, the mouth is her own words'
      want.lips = to(want.lips, R.lips, rf.w * rf.mouth);
      const shut = (R.shutL + R.shutR) / 2;
      rf.shutL += (shut - rf.shutL) * (1 - Math.exp(-dt / 0.03)); rf.shutR = rf.shutL;
      if (real && Math.max(R.shutL, R.shutR) > 0.5) b.next = Math.max(b.next, t + rnd(1.6, 4));
    } else (rf.w = 0), (rf.now = null), (rf.shutL = rf.shutR = 0);
    // a face doesn't start to change at full speed: what it is after is itself approached first
    const fk = 1 - Math.exp(-dt / 0.06), fv = 1 - Math.exp(-dt / 0.05), via = (rf.via ??= { top: Float32Array.from(l.top), lidL: Float32Array.from(l.lidL), lidR: Float32Array.from(l.lidR) });
    melt(via.top, want.top, fv), melt(via.lidL, want.lidL, fv), melt(via.lidR, want.lidR, fv);
    melt(l.top, via.top, fk), melt(l.lidL, via.lidL, fk), melt(l.lidR, via.lidR, fk);
    l.shutL = Math.max(bl, this.droop, rf.shutL * rf.w); l.shutR = Math.max(bl, this.droop, rf.shutR * rf.w);
    for (const [key, rest] of [["pupil", 1], ["browL", 0], ["browR", 0], ["blush", 0], ["tear", 0]] as const) go(key, f[key] ?? rest, key === "blush" ? slow : k);
    l.eyes = f.eyes ?? "";
    her.setLips(want.lips, dt);
    // her eyes: on the mouse, on what she was told to watch, or wandering
    const [hx, hy] = [this.left + her.spots.head[0] / this.dpr, this.top + her.spots.head[1] / this.dpr];
    let gx = f.gx ?? 0, gy = f.gy ?? 0, turnTo = 0;
    // you, in front of the screen: a little to the side you are on
    const you = this.you && !this.you.gone && t - this.you.at < 1.5 ? { x: hx + this.you.x * this.H * 1.15, y: hy + (this.you.y * 0.5 + 0.12) * this.H * 0.6 } : null;
    const to = this.watch && t < this.watch.until ? this.watch : t - m.at < (you ? 1.2 : 4) ? m : you;
    if (down && !this.nap) (gx = (f.gx ?? 0) * her.flip), (gy = f.gy ?? 0.82);
    else if (f.gx === undefined && !this.nap) {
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
    gx = clamp(gx * her.flip, -1, 1), gy = clamp(gy, -1, 1);
    // eyes jump from one spot to the next and rest there, with tiny jumps in between; a far jump often
    // comes with a blink, and the head follows after them
    const e = this.eyes, far = Math.hypot(gx - e.x, gy - e.y);
    if (far > 0.16 || t > e.next) {
      if (far > 0.75 && Math.random() < 0.55 && t - b.at > 0.6) (b.at = t), (b.next = t + rnd(1.8, 5));
      const little = down ? 0.03 : 0.055;
      Object.assign(e, { x: gx, y: gy, dx: rnd(-little, little), dy: rnd(-little, little) * 0.6, next: t + rnd(0.5, 1.9) });
    }
    l.gx = this.gx.to(clamp(e.x + e.dx, -1, 1), dt);
    l.gy = this.gy.to(clamp(e.y + e.dy, -1, 1), dt);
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
    // curled up in the empty beanbag, wherever that goes
    if (this.perch) {
      const b = this.bag;
      if (!b || !this.o.bag?.() || this.rest === "bag" || p.do !== "sleep") (this.perch = false), (this.cvy = -H * 0.7), (this.cair = true), (this.cplan = { do: "jump", x: this.cx, until: t + 1 });
      else {
        const to = b.x + b.seat * 0.4, at = r.floor - b.lift - H * 0.135;
        this.cx = this.bagAway ? to : this.cx + (to - this.cx) * (1 - Math.exp(-dt * 12));
        this.cy = this.bagAway ? at : this.cy + (at - this.cy) * (1 - Math.exp(-dt * 12));
        if (m.over === "cat" && this.stroke > H * 0.55) c.purr = 1;
        else this.stroke *= Math.exp(-dt * 1.5);
        say("sleep");
        c.look.happy = c.purr > 0.3 ? 1 : 0;
        c.look.open += (0 - c.look.open) * (1 - Math.exp(-dt / 0.07));
        c.lean = 0;
        if (Math.random() < dt / 3) this.puff("z", this.cx, this.cy - H * 0.2);
        return;
      }
    }
    // up on her lap, in the beanbag
    const s = H / TALL, b = this.bag, lap = b && this.rest === "bag" && this.using?.id === "lap" && this.her.pose.bag > 0.85 ? { x: this.x - b.dir * 196 * s, y: r.floor - 356 * s } : null;
    if (lap && (this.up > 0 || (Math.abs(this.cx - this.x - b!.dir * H * 0.12) < H * 0.09 && this.cy >= r.floor - 1))) {
      if (!this.up) this.hop = { x: this.cx, y: this.cy };
      this.up = Math.min(1, this.up + dt / 0.55);
      const e = step(0, 1, this.up);
      this.cx = mix(this.hop.x, lap.x, e);
      this.cy = mix(this.hop.y, lap.y, e) - Math.sin(Math.PI * this.up) * H * 0.12;
      c.dir = b!.dir > 0 ? -1 : 1;
      say(this.up < 1 ? "jump" : "sleep");
      this.cplan = { do: "sleep", x: this.cx, until: t + 30 };
      c.look.open += ((this.up < 1 ? 1 : 0) - c.look.open) * 0.2;
      c.lean = 0;
      return;
    }
    if (this.up) {
      // she got up: down it hops
      this.up = 0;
      this.cvy = -H * 0.5;
      this.cplan = { do: "jump", x: this.cx, until: t + 2 };
    }
    // falling, or in the middle of a jump
    if (this.cair || this.cvy < 0 || this.cy < r.floor - 1) {
      this.cvy += 2400 * dt;
      this.cy += this.cvy * dt;
      this.cx += this.cvx * dt;
      const a = r.left + H * 0.14, z = r.right - H * 0.14;
      if ((this.cx < a && this.cvx < 0) || (this.cx > z && this.cvx > 0)) (this.cx = clamp(this.cx, a, z)), (this.cvx *= -0.5);
      if (this.cvx) c.dir = this.cvx < 0 ? -1 : 1;
      say("jump");
      // dropped into the empty beanbag: that is a good place for a nap
      const soft = this.bag;
      if (soft && this.o.bag?.() && this.catStay > t && !this.bagAway && this.rest !== "bag" && this.cvy > 0 && Math.abs(this.cx - soft.x) < H * 0.24 && this.cy > r.floor - H * 0.16) {
        this.cvx = this.cvy = 0;
        this.cair = false;
        this.perch = true;
        soft.thump(1.6);
        this.cplan = { do: "sleep", x: this.cx, until: t + 120 };
        return;
      }
      if (this.cy >= r.floor) {
        this.cy = r.floor;
        // let fall from high up: one small bounce
        const hard = this.cvy;
        this.cvy = hard > 1100 ? -hard * 0.2 : 0;
        this.cvx *= this.cvy ? 0.6 : 0;
        this.cair = !!this.cvy;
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
    if (this.nap && this.rest === "bag" && b && p.do !== "sleep" && p.do !== "go") this.cplan = { do: "go", x: this.x + b.dir * H * 0.34, until: t + 8 };
    else if (this.nap && p.do !== "sleep" && p.do !== "go") this.cplan = Math.abs(dist) > H * 0.5 ? { do: "go", x: this.x + Math.sign(dist || 1) * H * 0.36, until: t + 8 } : { do: "sleep", x: this.cx, until: t + 900 };
    // it keeps up with her
    // (unless you put it somewhere: there it stays for a while)
    if (t > this.catStay && Math.abs(dist) > H * 0.92 && p.do !== "hunt" && p.do !== "zoom") this.cplan = { do: "go", x: this.x + Math.sign(dist) * H * 0.4, until: t + 9, run: Math.abs(dist) > H * 1.05 };
    if (t > p.until && p === this.cplan) this.catPlan(t, r);
    const q = this.cplan;
    if (q.do === "go" || q.do === "hunt" || q.do === "zoom") {
      if (q.do === "hunt" && t - m.at < 0.4) q.x = m.x;
      const to = clamp(q.x, lo, hi), d = to - this.cx, run = q.run, v = H * (run ? 1.7 : 0.48);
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
      // nor behind the beanbag while she is in it: it sits by her feet
      if (this.rest === "bag" && b && !this.goal && !this.held && Math.abs(this.cx - b.x) < b.width * 0.62 && this.using?.id !== "lap") this.cplan = { do: "go", x: this.x + b.dir * H * 0.3, until: t + 6 };
      if (Math.abs(dist) < H * 0.2 && !this.goal && this.rest !== "side" && this.rest !== "bag" && !this.held) this.cplan = { do: "go", x: this.x + (dist < 0 ? -1 : 1) * H * 0.38, until: t + 4 };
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
  private up = 0;
  private hop = { x: 0, y: 0 };
  private cair = false;
  private cspeed = 0;
  private huntAgain = 0;
  private cblink = 2;

  private catPlan(t: number, r: Room) {
    const H = this.H, n = Math.random(), beside = () => clamp((t < this.catStay ? this.cx : this.x) + pick([-1, 1]) * rnd(0.34, 0.75) * H, r.left + H * 0.14, r.right - H * 0.14);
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
    if (this.o.eye) {
      this.left = this.top = 0;
      this.p.begin();
      this.her.draw(this.p, this.x * this.dpr, this.y * this.dpr, dt);
      if (this.bubble.classList.contains("on")) {
        const [hx, hy] = this.her.spots.head, half = this.bubble.offsetWidth / 2 + 8, W = this.o.host.clientWidth || innerWidth;
        this.bubble.style.transform = `translate(${clamp(hx / this.dpr, half, Math.max(half, W - half))}px, ${Math.max(60, hy / this.dpr - this.H * 0.16)}px) translate(-50%, -100%)`;
      }
      return;
    }
    const { w, h } = this.size, H = this.H, q = this.her.pose;
    // when she sits on an edge, her feet hang below it
    if (q.edge > 0.3 !== this.edgeWas) this.onEdge?.((this.edgeWas = !this.edgeWas));
    const hang = q.edge * 512 * s, feet = this.y + hang, low = this.y + q.edge * 330 * s + H * 0.05;
    this.left = Math.round(this.x - w / 2);
    this.top = Math.round(low - h);
    const d = this.dpr, p = this.p;
    p.begin();
    let again = false;
    const ground = this.o.room().floor - this.top, lit = this.o.shade?.() ?? 1;
    if (q.edge < 0.5) {
      const lift = Math.max(0, ground - (this.y - this.top));
      const up = this.her.pose.up;
      this.her.pose.up = up + lift / s;
      this.her.spotsUnder(p, (this.x + this.step - this.left) * d, ground * d);
      this.her.pose.up = up;
    }
    p.under();
    again = this.her.draw(p, (this.x + this.step - this.left) * d, (feet - this.top) * d, dt) || again;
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
    this.canvas.style.zIndex = this.held?.moved && this.held.who === "her" ? "7" : "3";
    this.drawPet(lit);
    if (this.bubble.classList.contains("on")) {
      const pet = this.bubbleOn === "cat", spot = pet ? this.cat.spots.head : this.her.spots.head, x = (pet ? this.pleft : this.left) + spot[0] / d, y = (pet ? this.ptop : this.top) + spot[1] / d - H * (this.bubbleOn === "cat" ? 0.14 : 0.185);
      const half = this.bubble.offsetWidth / 2 + 8, W = this.o.host.clientWidth || innerWidth;
      this.bubble.style.transform = `translate(${clamp(x, half, Math.max(half, W - half))}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  private drawPet(lit: number) {
    const e = this.petCanvas, on = this.petOn, { pw, ph } = this.size, d = this.dpr, H = this.H, p = this.pp;
    if ((e.style.display !== "none") !== on) e.style.display = on ? "" : "none";
    if (!on) return;
    this.pleft = Math.round(this.cx - pw / 2);
    this.ptop = Math.round(this.cy + H * 0.06 - ph);
    const floor = this.o.room().floor - (this.perch ? this.bagLift + H * 0.135 : 0) - this.ptop, high = Math.max(0, floor - (this.cy - this.ptop)), G = floor * d, W = e.width, h = e.height;
    p.begin();
    this.cat.spotUnder(p, (this.cx - this.pleft) * d, floor * d, high * d);
    p.under();
    if (this.cat.draw(p, (this.cx - this.pleft) * d, (this.cy - this.ptop) * d)) p.texture(1, this.faceCanvas, true);
    const down = (x: number, y: number): [number, number] => [x + (G - y) * 0.42, G - (G - y) * 0.17], top01 = 1 - G / h, soft: Soft[] = [];
    if (high < H * 0.04 && !this.perch) soft.push({ corners: [down(0, 0), down(W, 0), down(0, h), down(W, h)], tint: [0.02, 0, 0.05, 0.42 * lit], fade: [top01 + (H * d * 0.4) / h, top01] });
    const dx = H * 0.022 * d, dy = H * 0.016 * d;
    soft.push({ corners: [[dx, dy], [W + dx, dy], [dx, h + dy], [W + dx, h + dy]], tint: [0.02, 0, 0.05, 0.3 * lit] });
    p.end(soft);
    e.style.transform = `translate(${this.pleft}px, ${this.ptop}px)`;
    // a passing one goes behind her, one on her lap sits inside the beanbag, a resting one lies in front of everything
    e.style.zIndex = this.held?.moved && this.held.who === "cat" ? "7" : this.up ? "4" : this.cplan.do === "go" && this.rest === "stand" ? "2" : "6";
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
    this.petCanvas.remove();
    this.bag?.dispose();
    this.bubble.remove();
    this.o.host.querySelectorAll(".duo-puff").forEach((e) => e.remove());
    this.p.dispose();
    this.pp.dispose();
  }
}
