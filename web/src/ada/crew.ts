/**
 * ADA or Mint: one of them is here at a time, and she is kept here.
 * What is said belongs to the one who says it, and the other one listens. Now and then they call on each other.
 */
import { Duo, PEOPLE, type DuoOptions, type Person, type State, type Who } from "./duo";
import type { Track } from "./speech";
import { pastime } from "./things";

/** Who is here. Only one of them at a time: ADA for business, Mint for fun. */
export type Cast = Who;
export const castOf = (v: unknown): Cast => (v === "mint" ? "mint" : "ada");
/** what both of them join in with, when nobody is named */
const TOGETHER = new Set(["wave", "bigwave", "dance", "cheer", "joy", "clap", "bow", "stretch", "hop", "laugh"]);
/** things a camera can recognise, and what they have of their own */
const SAME: [RegExp, string, string][] = [
  [/\b(?:laptop|notebook computer|computer)\b/, "laptop", "Same here."], [/\b(?:phone|smartphone|mobile|iphone)\b/, "phone", "I've got mine too."], [/\b(?:book|novel|textbook|magazine)\b/, "book", "Reading? Me too."],
  [/\b(?:tablet|ipad|drawing)\b/, "tablet", "Let me draw something."], [/\b(?:mug|coffee|teacup|cup)\b/, "mug", "Cheers!"], [/\b(?:bottle|soda|juice|drink|glass)\b/, "drink", "Cheers!"], [/\b(?:guitar|ukulele|violin)\b/, "uke", "Shall we play?"],
  [/\b(?:headphones?|headset|earphones?|earbuds?)\b/, "music", "Good song?"], [/\b(?:game ?pad|joystick|controller|console|gamepad)\b/, "console", "One round?"], [/\b(?:popcorn|snacks?|chips|crisps)\b/, "popcorn", "Can I have some?"], [/\b(?:bowl|noodles|ramen|soup)\b/, "bowl", "That smells good."], [/\brubik|\bpuzzle\b/, "cube", "I bet I'm faster."],
];
/** What they have that is like one of these things. */
export const sameAs = (names: string[]): { id: string; says: string } | null => {
  for (const n of names) for (const [re, id, says] of SAME) if (re.test(n.toLowerCase())) return { id, says };
  return null;
};

export class Crew {
  readonly duos: Duo[];
  /** who was spoken to last, or spoke */
  lead: Duo;
  private timer = 0;
  private callAt = performance.now() + 70_000;

  private constructor(duos: Duo[], private who: Who[]) {
    this.duos = duos;
    this.lead = duos[0];
    if (duos.length > 1) this.timer = window.setInterval(() => this.company(), 4000);
  }
  /** Whoever `cast` names. The second has its own place, its own beanbag and its own pet. */
  static async make(cast: Cast, o: DuoOptions, second: Partial<DuoOptions> = {}): Promise<Crew> {
    const who: Who[] = [castOf(cast)], duos: Duo[] = [];
    for (const [i, w] of who.entries()) {
      // where the others are, so nobody stops in front of them
      const others = () => duos.filter((_, j) => j !== i).map((d) => d.where.x);
      duos.push(await Duo.make({ ...o, ...(i ? second : {}), who: w, others }));
    }
    return new Crew(duos, who);
  }
  get(who?: string | null): Duo {
    return this.duos[this.who.indexOf(who as Who)] ?? this.lead;
  }
  whose(d: Duo): Who {
    return this.who[this.duos.indexOf(d)];
  }
  /** The names they answer to. */
  get names() {
    return this.who.map((w) => PEOPLE[w].name);
  }
  private rest(d: Duo) {
    return this.duos.filter((x) => x !== d);
  }

  /* ---------------- told by ADA ---------------- */

  setState(s: State, who?: string | null) {
    const d = who ? this.get(who) : s === "speaking" ? this.lead : this.duos[0];
    if (s !== "idle") this.lead = d;
    d.setState(s);
    for (const x of this.rest(d)) {
      if (s === "idle") who || x.setState("idle");
      // somebody is talking: the other one looks over
      else if (!x.sleeping) x.look(d.where.x, d.where.y - d.H * 0.8, s === "speaking" ? 6 : 2.5);
    }
  }
  speak(track: Track, text: string, now?: () => number, who?: string | null) {
    const d = this.get(who);
    this.lead = d;
    d.speak(track, text, now);
    for (const x of this.rest(d)) if (!x.sleeping) x.look(d.where.x, d.where.y - d.H * 0.8, Math.min(12, track.dur)), x.stay(track.dur + 3);
  }
  hush() {
    for (const d of this.duos) d.hush();
  }
  setMood(m: string, hold?: number, who?: string | null) {
    this.get(who).setMood(m, hold);
  }
  say(text: string, ms?: number, who?: string | null) {
    this.get(who).say(text, ms);
  }
  look(x: number, y: number, hold?: number) {
    for (const d of this.duos) d.look(x, y, hold);
  }
  person(p: Person | null) {
    // they don't both come to the same spot
    this.duos.forEach((d, i) => d.person(p && { ...p, x: Math.max(-1, Math.min(1, p.x + (i ? -0.3 : this.duos.length > 1 ? 0.3 : 0))) }));
  }
  /** Do something: whoever is named, both when it is something to join in with, else the one you were with. */
  do(name: string, who?: string | null): boolean {
    if (who || !TOGETHER.has(name) || this.duos.length < 2) return this.get(who).do(name);
    this.duos.forEach((d, i) => (i ? setTimeout(() => d.sleeping || d.do(name), 260) : d.do(name)));
    return true;
  }
  settle(how: Parameters<Duo["settle"]>[0], who?: string | null) {
    this.get(who).settle(how);
  }
  give(id: string, who?: string | null) {
    return this.get(who).give(id);
  }
  face(name: string, who?: string | null) {
    return this.get(who).face(name);
  }
  walkTo(x: number, then?: () => void, run?: boolean, who?: string | null) {
    this.get(who).walkTo(x, then, run);
  }
  nudge(n: Parameters<Duo["nudge"]>[0], answer: (what: string) => void, ms?: number) {
    this.duos[0].nudge(n, answer, ms);
  }
  unask(id?: string) {
    for (const d of this.duos) d.unask(id);
  }
  /** Something was recognised in front of the camera: one of them has that too, and takes it out. */
  sees(names: string[]): string {
    const s = sameAs(names);
    if (!s || !pastime(s.id)) return "";
    // whoever isn't talking shows it at once; one who tells you what it is does so first
    const up = this.duos.filter((d) => !d.sleeping), free = up.filter((d) => d.quiet), from = free.length ? free : up, d = from[Math.floor(Math.random() * from.length)] ?? this.lead;
    const show = (tries: number): void => {
      if (!d.quiet && tries) return void setTimeout(() => show(tries - 1), 400);
      d.setMood("happy", 4);
      if (d.give(s.id, true)) setTimeout(() => d.say(s.says, 2600), 900);
    };
    show(50);
    return s.id;
  }

  /* ---------------- the mouse ---------------- */

  /** Which of them, and what of theirs, is at this spot. */
  at(x: number, y: number): { duo: Duo; what: "her" | "cat" | "bag" | "say" } | null {
    for (const d of [this.lead, ...this.rest(this.lead)]) {
      const what = d.hit(x, y);
      if (what) return { duo: d, what };
    }
    return null;
  }
  hit(x: number, y: number) {
    return this.at(x, y)?.what ?? null;
  }
  pointer(x: number, y: number) {
    let over: ReturnType<Duo["pointer"]> = null;
    for (const d of this.duos) over = d.pointer(x, y) ?? over;
    return over;
  }
  press(x: number, y: number): boolean {
    const a = this.at(x, y);
    if (!a || !a.duo.press(x, y)) return false;
    this.lead = a.duo;
    return true;
  }
  wheel(x: number, y: number, by: number): boolean {
    return this.duos.some((d) => d.wheel(x, y, by));
  }
  release(): boolean {
    return this.duos.map((d) => d.release()).some(Boolean);
  }

  /* ---------------- all of them ---------------- */

  boxes() {
    return this.duos.flatMap((d) => d.boxes());
  }
  shift(dy: number) {
    for (const d of this.duos) d.shift(dy);
  }
  set petOn(on: boolean) {
    for (const d of this.duos) d.petOn = on;
  }
  set paused(on: boolean) {
    for (const d of this.duos) d.paused = on;
  }
  get paused() {
    return this.duos.every((d) => d.paused);
  }
  get where() {
    return this.lead.where;
  }
  get H() {
    return this.lead.H;
  }
  destroy() {
    clearInterval(this.timer);
    for (const d of this.duos) d.dispose();
  }

  /** Both awake with nothing to do: one walks over, they greet each other and laugh, or they dance. */
  private company() {
    const t = performance.now(), [a, b] = this.duos;
    if (t < this.callAt || !a.free || !b.free) return;
    this.callAt = t + 150_000 + Math.random() * 240_000;
    if (Math.random() < 0.34) return void (b.do("dance"), setTimeout(() => a.free && a.do("dance"), 700));
    this.call(Math.random() < 0.5 ? b : a);
  }
  /** One of them walks over to the other. */
  call(from: Duo) {
    const to = this.rest(from)[0];
    if (!to) return;
    const side = from.where.x < to.where.x ? -1 : 1, eye = (d: Duo): [number, number] => [d.where.x, d.where.y - d.H * 0.84];
    from.walkTo(to.where.x + side * from.H * 0.66, () => {
      from.look(...eye(to), 7), to.look(...eye(from), 7);
      from.do("wave");
      from.say("Hey!");
      // the one who is called on gets up for it only when there is nothing else to do
      setTimeout(() => (to.free && to.do("wave"), to.setMood("happy", 5)), 900);
      setTimeout(() => (from.free && from.do("laugh"), to.look(...eye(from), 4)), 3600);
      setTimeout(() => to.free && to.do("laugh"), 4000);
    });
  }
}
