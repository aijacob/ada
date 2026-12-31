import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { newId } from "../util/misc.js";

/**
 * Looking after yourself at the computer: a glass of water, a real break, eyes off the screen, a straight
 * back, something to eat, and bed. ADA counts the time you are really there, not the clock on the wall:
 * a quarter of an hour away from the desk is a break, and starts the count again. She waits while you are
 * in a call or have something full screen, never gives two of these close together, and one can stand in
 * for another ("take a break, and have some water while you're up").
 */
export const BREAK_KINDS = ["water", "rest", "eyes", "posture", "meal", "sleep"] as const;
export type BreakKind = (typeof BREAK_KINDS)[number];
/** those that come round every so many minutes, and those that have a time of day */
const ROUND = ["water", "rest", "eyes", "posture"] as const;
type Round = (typeof ROUND)[number];
const LIMITS: Record<Round, [number, number]> = { water: [15, 240], rest: [20, 180], eyes: [10, 120], posture: [15, 180] };

export interface BreakSettings {
  on: boolean;
  /** say it out loud as well, between these hours; outside them she only shows it */
  voice: boolean;
  from: string;
  to: string;
  water: { on: boolean; every: number };
  rest: { on: boolean; every: number };
  eyes: { on: boolean; every: number };
  posture: { on: boolean; every: number };
  meal: { on: boolean; at: string[] };
  sleep: { on: boolean; at: string[] };
}
export const DEFAULT_BREAKS: BreakSettings = {
  on: true, voice: true, from: "08:00", to: "22:00",
  water: { on: true, every: 60 }, rest: { on: true, every: 50 }, eyes: { on: true, every: 30 }, posture: { on: false, every: 45 },
  meal: { on: false, at: ["13:00", "19:30"] }, sleep: { on: true, at: ["23:30"] },
};
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const two = (n: number) => String(n).padStart(2, "0");
const time = (x: unknown, d: string) => { const m = typeof x === "string" ? TIME.exec(x.trim()) : null; return m ? `${two(Number(m[1]))}:${m[2]}` : d; };
export function normBreaks(x: any): BreakSettings {
  const D = DEFAULT_BREAKS;
  const round = (k: Round) => ({ on: typeof x?.[k]?.on === "boolean" ? x[k].on : D[k].on, every: Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], Math.round(Number(x?.[k]?.every)) || D[k].every)) });
  const clock = (k: "meal" | "sleep") => {
    const at = Array.isArray(x?.[k]?.at) ? [...new Set<string>(x[k].at.map((t: unknown) => time(t, "")).filter(Boolean))].sort().slice(0, 4) : [];
    return { on: typeof x?.[k]?.on === "boolean" ? x[k].on : D[k].on, at: at.length ? at : [...D[k].at] };
  };
  return { on: x?.on !== false, voice: x?.voice !== false, from: time(x?.from, D.from), to: time(x?.to, D.to), water: round("water"), rest: round("rest"), eyes: round("eyes"), posture: round("posture"), meal: clock("meal"), sleep: clock("sleep") };
}

export interface Nudge {
  id: string;
  kind: BreakKind;
  /** all it stands for: a break that is also a glass of water */
  kinds: BreakKind[];
  title: string;
  text: string;
  /** out loud too (a word about your eyes or your back is only shown) */
  speak: boolean;
  buttons: [string, string][];
}
interface Kept { day: string; done: Partial<Record<BreakKind, number>>; given: string[]; pausedUntil: number; pausedKinds: BreakKind[]; /** she has said once what this is and where to change it */ met?: boolean }
export interface BreakHooks {
  settings: () => BreakSettings;
  save: (p: Partial<BreakSettings>) => void;
  /** seconds since the mouse or the keyboard was last touched */
  idle: () => number;
  /** a window of hers is open somewhere */
  there: () => boolean;
  /** a call, a presentation, something full screen, a hard moment: not now */
  busy: () => boolean | Promise<boolean>;
  tell: (n: Nudge) => void;
  /** answered or gone: whoever still shows it can put it away */
  over: (id: string) => void;
  changed?: () => void;
}

const MIN = 60_000;
/** this long without touching anything counts as having been away */
const AWAY = 5 * 60;
/** never two of them closer together than this */
const APART = 9 * MIN;
/** how long one stays up, waiting for an answer */
export const SHOWN = 90_000;

const LINES: Record<BreakKind, string[]> = {
  water: ["Time for some water.", "Water? A few sips will do.", "Your glass is waiting for you.", "Have some water, I'm having some too."],
  rest: ["You've been at it for {n}. Stand up and stretch a little?", "{N} in one go. Time to get up for a moment.", "Let's take a break. Five minutes, away from the screen."],
  eyes: ["Give your eyes a rest: look at something far away for twenty seconds.", "Eyes off the screen for a moment. Look out of the window?"],
  posture: ["Shoulders down, back straight. There you go.", "How are you sitting? Feet on the floor, shoulders loose."],
  meal: ["It's {t}. Have you eaten?", "Time to eat something. The screen can wait."],
  sleep: ["It's {t}. Shall we call it a day?", "It's getting late. Tomorrow is another day."],
};
const ASLEEP_AGAIN = "Still up? It's {t}. Bed is a good idea.";
const TITLES: Record<BreakKind, string> = { water: "Water", rest: "Take a break", eyes: "Rest your eyes", posture: "Sit up", meal: "Something to eat", sleep: "Time for bed" };
const BUTTONS: Record<BreakKind, [string, string][]> = {
  water: [["done", "Had some"], ["later", "Later"]],
  rest: [["stretch", "Stretch with me"], ["done", "Taking one"], ["later", "Later"]],
  eyes: [["look", "Count for me"], ["done", "Done"]],
  posture: [["done", "Done"]],
  meal: [["done", "Eating"], ["later", "Later"]],
  sleep: [["done", "Good night"], ["later", "Later"]],
};
const NAMES: Record<BreakKind, string> = { water: "water", rest: "break", eyes: "eye", posture: "posture", meal: "meal", sleep: "bedtime" };

export const sayMinutes = (n: number) => {
  if (n < 60) return `${n} minute${n === 1 ? "" : "s"}`;
  const h = Math.floor(n / 60), m = n % 60;
  return m === 0 ? `${h === 1 ? "an hour" : `${h} hours`}` : m === 30 ? (h === 1 ? "an hour and a half" : `${h} and a half hours`) : `${h === 1 ? "an hour" : `${h} hours`} and ${m} minutes`;
};
const everySay = (n: number) => (n === 60 ? "every hour" : n === 90 ? "every hour and a half" : `every ${sayMinutes(n)}`);
const sayTime = (t: string) => { const [h, m] = t.split(":").map(Number), h12 = h % 12 || 12; return `${h12}${m ? `:${two(m)}` : ""} ${h < 12 ? "am" : "pm"}`; };
const minutesOf = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export class Breaks {
  private file: JsonFile<Kept>;
  /** minutes at the computer since the last one of each */
  private spent: Record<Round, number> = { water: 0, rest: 0, eyes: 0, posture: 0 };
  private last = 0;
  private lastGiven = 0;
  private open: (Nudge & { until: number }) | null = null;
  private recent: { kinds: BreakKind[]; at: number } | null = null;
  private later: { kinds: BreakKind[]; at: number } | null = null;
  private line: Partial<Record<BreakKind, number>> = {};
  private timer: NodeJS.Timeout | null = null;
  private checking = false;

  constructor(dataDir: string, private o: BreakHooks) {
    this.file = new JsonFile<Kept>(join(dataDir, "breaks.json"), { day: "", done: {}, given: [], pausedUntil: 0, pausedKinds: [] });
    const v = this.file.value;
    if (!v.done || typeof v.done !== "object") v.done = {};
    if (!Array.isArray(v.given)) v.given = [];
    if (!Array.isArray(v.pausedKinds)) v.pausedKinds = [];
  }
  start() {
    this.timer ??= setInterval(() => void this.tick(), 15_000);
    this.timer.unref?.();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  flush() {
    this.file.flush();
  }

  /** a new day begins at four in the morning: a late evening is still the same day */
  private today(now: number) {
    const v = this.file.value, day = new Date(now - 4 * 3600_000).toDateString();
    if (v.day !== day) (v.day = day), (v.done = {}), (v.given = []), this.file.touch();
    return v;
  }
  private paused(k: BreakKind, now: number) {
    const v = this.file.value;
    return now < v.pausedUntil && (!v.pausedKinds.length || v.pausedKinds.includes(k));
  }
  private live(k: BreakKind, now: number) {
    const s = this.o.settings();
    return s.on && s[k].on && !this.paused(k, now);
  }

  /** Every quarter of a minute: count, and see whether something is due. */
  async tick(now = Date.now()): Promise<void> {
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    this.today(now);
    const idle = this.o.idle();
    // the computer slept, or nobody has been here for a while: that was the break
    if (gap > 4 * MIN || idle >= AWAY) (this.spent.rest = this.spent.eyes = this.spent.posture = 0);
    else if (idle < 60 && gap > 0) for (const k of ROUND) this.spent[k] += gap / MIN;
    if (this.open && now > this.open.until) this.close();
    if (this.open || this.checking || idle > 45 || !this.o.there()) return;
    const due = this.due(now);
    if (!due) return;
    this.checking = true;
    try {
      if (await this.o.busy()) return;
    } catch {
      /* when it can't be told, she speaks up */
    } finally {
      this.checking = false;
    }
    this.give(due.kinds, now, due.again);
  }

  /** What is due now, the most important first. */
  due(now: number): { kinds: BreakKind[]; again?: boolean } | null {
    const s = this.o.settings();
    if (this.later && now >= this.later.at) {
      const kinds = this.later.kinds.filter((k) => this.live(k, now));
      if (!kinds.length) this.later = null;
      else return { kinds };
    }
    if (now - this.lastGiven < APART) return null;
    const waiting = (k: BreakKind) => !!this.later?.kinds.includes(k);
    const ready = (k: Round, share = 1) => this.live(k, now) && !waiting(k) && this.spent[k] >= s[k].every * share;
    // the ones with a time of day: from then on for a while, once (bed: again after an hour)
    const d = new Date(now), mins = d.getHours() * 60 + d.getMinutes(), given = this.file.value.given;
    const since = (t: string) => (mins - minutesOf(t) + 1440) % 1440;
    for (const t of s.sleep.at) {
      const n = Math.floor(since(t) / 60);
      if (this.live("sleep", now) && !waiting("sleep") && since(t) < 240 && !given.includes(`sleep ${t} ${n}`)) return { kinds: ["sleep"], again: given.some((g) => g.startsWith(`sleep ${t}`)) };
    }
    for (const t of s.meal.at) if (this.live("meal", now) && !waiting("meal") && since(t) < 45 && !given.includes(`meal ${t}`)) return { kinds: ["meal"] };
    if (ready("rest")) return { kinds: ["rest", ...(ready("water", 0.6) ? (["water"] as const) : [])] };
    if (ready("water")) return { kinds: ready("rest", 0.85) ? ["rest", "water"] : ["water"] };
    if (ready("eyes") && !ready("rest", 0.8)) return { kinds: ["eyes"] };
    if (ready("posture")) return { kinds: ["posture"] };
    return null;
  }

  /** Say it. */
  give(kinds: BreakKind[], now = Date.now(), again = false): Nudge {
    const s = this.o.settings(), kind = kinds[0], d = new Date(now), at = sayTime(`${d.getHours()}:${two(d.getMinutes())}`);
    if (this.open) this.close();
    const spent = Math.max(5, Math.round(this.spent.rest / 5) * 5), i = (this.line[kind] = (this.line[kind] ?? Math.floor(now / 86_400_000)) + 1);
    // "for fifty minutes" only when it really was that long
    const from = LINES[kind].filter((l) => !/\{[nN]\}/.test(l) || (this.spent.rest >= 20 && kind === "rest"));
    let text = (again && kind === "sleep" ? ASLEEP_AGAIN : from[i % from.length]).replace("{n}", sayMinutes(spent)).replace("{N}", cap(sayMinutes(spent))).replace("{t}", at);
    if (kind === "rest" && kinds.includes("water")) text = `${text} And have some water while you're up.`;
    const v = this.today(now);
    if (!v.met) (v.met = true), (text += " I'll look after this from now on. The switches are in Settings, Day."), this.file.touch();
    const hour = d.getHours() * 60 + d.getMinutes(), a = minutesOf(s.from), b = minutesOf(s.to), loud = a <= b ? hour >= a && hour < b : hour >= a || hour < b;
    const n: Nudge = { id: newId("n_"), kind, kinds, title: TITLES[kind], text, speak: s.voice && loud && kind !== "eyes" && kind !== "posture", buttons: BUTTONS[kind] };
    for (const k of kinds) if (k in this.spent) this.spent[k as Round] = 0;
    // a real break rests the eyes and the back as well
    if (kind === "rest") this.spent.eyes = this.spent.posture = 0;
    if (kind === "sleep" || kind === "meal") {
      for (const t of s[kind].at) {
        const past = (hour - minutesOf(t) + 1440) % 1440;
        if (kind === "meal" ? past < 45 : past < 240) v.given.push(kind === "meal" ? `meal ${t}` : `sleep ${t} ${Math.floor(past / 60)}`);
      }
      this.file.touch();
    }
    this.lastGiven = now;
    this.later = this.later && this.later.kinds.some((k) => !kinds.includes(k)) ? { ...this.later, kinds: this.later.kinds.filter((k) => !kinds.includes(k)) } : null;
    this.open = { ...n, until: now + SHOWN };
    this.recent = { kinds, at: now };
    this.o.tell(n);
    this.o.changed?.();
    return n;
  }
  private close() {
    if (!this.open) return;
    this.o.over(this.open.id);
    this.open = null;
  }

  /** the last one she gave, while an answer to it still makes sense */
  asking(now = Date.now()): BreakKind[] | null {
    return this.recent && now - this.recent.at < 4 * MIN ? this.recent.kinds : null;
  }
  /** "Had some", "later", "no". Returns what she says to it. */
  answer(what: "done" | "later" | "skip", which?: BreakKind[], now = Date.now(), minutes = 10): string {
    const kinds = which ?? this.asking(now) ?? [];
    this.close();
    this.recent = null;
    if (what === "later") {
      if (!kinds.length) return "There's nothing to put off just now.";
      this.later = { kinds, at: now + minutes * MIN };
      this.o.changed?.();
      return `Okay, again in ${sayMinutes(minutes)}.`;
    }
    this.later = null;
    if (what === "skip") return "Okay, I'll leave it this time.";
    const v = this.today(now);
    for (const k of kinds.length ? kinds : (["water"] as BreakKind[])) {
      v.done[k] = (v.done[k] ?? 0) + 1;
      if (k in this.spent) this.spent[k as Round] = 0;
    }
    if (kinds.includes("rest")) this.spent.eyes = this.spent.posture = 0;
    this.file.touch();
    this.o.changed?.();
    const w = v.done.water ?? 0;
    if (kinds[0] === "sleep") return "Good night. Sleep well.";
    if (kinds[0] === "meal") return "Enjoy your meal.";
    if (kinds[0] === "rest") return "Good. I'll be here when you're back.";
    if (kinds[0] === "eyes" || kinds[0] === "posture") return "Much better.";
    return w > 1 ? `Nice. That's ${w} glasses today.` : "Nice, the first glass today.";
  }

  pause(minutes: number, kinds: BreakKind[] = [], now = Date.now()) {
    const v = this.file.value;
    v.pausedUntil = minutes > 0 ? now + minutes * MIN : 0;
    v.pausedKinds = kinds;
    this.later = null;
    this.close();
    this.file.touch();
    this.o.changed?.();
  }
  /** Until tomorrow morning. */
  pauseDay(kinds: BreakKind[] = [], now = Date.now()) {
    const d = new Date(now);
    d.setHours(d.getHours() < 4 ? 4 : 28, 0, 0, 0);
    this.pause((d.getTime() - now) / MIN, kinds, now);
  }

  status(now = Date.now()) {
    const s = this.o.settings(), v = this.today(now);
    return {
      settings: s,
      done: v.done,
      paused: now < v.pausedUntil ? { until: v.pausedUntil, kinds: v.pausedKinds } : null,
      next: ROUND.filter((k) => this.live(k, now)).map((k) => ({ kind: k, minutes: Math.max(0, Math.round(this.later?.kinds.includes(k) ? (this.later.at - now) / MIN : s[k].every - this.spent[k])) })).sort((a, b) => a.minutes - b.minutes),
      open: this.open ? { id: this.open.id, kind: this.open.kind, kinds: this.open.kinds, title: this.open.title, text: this.open.text, buttons: this.open.buttons } : null,
    };
  }
  describe(now = Date.now()): string {
    const s = this.o.settings(), st = this.status(now);
    if (!s.on) return "The break reminders are off. Say “turn on break reminders” and I'll look after that.";
    const all = [...ROUND.filter((k) => s[k].on).map((k) => `${NAMES[k] === "break" ? "a break" : k === "eyes" ? "your eyes" : NAMES[k]} ${everySay(s[k].every)}`), ...(["meal", "sleep"] as const).filter((k) => s[k].on).map((k) => `${k === "meal" ? "meals" : "bed"} at ${and(s[k].at.map(sayTime))}`)];
    if (!all.length) return "I'm not reminding you of anything just now.";
    if (st.paused) return `The ${st.paused.kinds.length ? `${and(st.paused.kinds.map((k) => NAMES[k]))} ` : "break "}reminders are paused until ${new Date(st.paused.until).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`;
    const next = st.next[0];
    return `I remind you of ${and(all)}, counting the time you're at the computer.${next ? ` Next: ${next.kind === "rest" ? "a break" : next.kind === "eyes" ? "your eyes" : next.kind} in about ${sayMinutes(Math.max(1, next.minutes))}.` : ""}`;
  }

  /** One request, by voice or from the brain. */
  run(a: Record<string, unknown>, now = Date.now()): string {
    const kinds = (Array.isArray(a.kinds) ? a.kinds : a.kind ? [a.kind] : []).map(String).filter((k): k is BreakKind => (BREAK_KINDS as readonly string[]).includes(k));
    const s = this.o.settings(), minutes = Math.round(Number(a.minutes)) || 0;
    const called = (ks: BreakKind[]) => (ks.length && ks.length < BREAK_KINDS.length ? `${and(ks.map((k) => NAMES[k]))} ` : "break ");
    switch (String(a.action)) {
      case "done": return this.answer("done", kinds.length ? kinds : this.asking(now) ?? ["water"], now);
      case "later": return this.answer("later", kinds.length ? kinds : this.asking(now) ?? [], now, Math.min(180, Math.max(1, minutes || 10)));
      case "skip": return this.answer("skip", kinds, now);
      case "count": {
        const n = this.today(now).done.water ?? 0;
        return n ? `${n === 1 ? "One glass" : `${n} glasses`} that you told me about today.` : "You haven't told me about any yet today. Say “I had some water” and I'll count it.";
      }
      case "off":
      case "on": {
        const on = a.action === "on", ks = kinds.length ? kinds : [];
        if (!ks.length) this.o.save({ on });
        else this.o.save({ ...(on ? { on: true } : {}), ...Object.fromEntries(ks.map((k) => [k, { ...s[k], on }])) } as Partial<BreakSettings>);
        if (on && this.file.value.pausedUntil > now) this.pause(0);
        if (!on && this.open && (!ks.length || ks.includes(this.open.kind))) this.close();
        this.o.changed?.();
        return on ? `Okay. ${this.describe(now)}` : `Okay, no more ${called(ks)}reminders. Say “turn them on again” whenever you like.`;
      }
      case "set": {
        const k = kinds[0];
        if (!k) return "Which one: water, breaks, your eyes, how you sit, meals or bedtime?";
        if (k === "meal" || k === "sleep") {
          const at = time(a.at, "");
          if (!at) return "At what time?";
          this.o.save({ on: true, [k]: { on: true, at: k === "sleep" || a.only ? [at] : [...new Set([...(s.meal.on ? s.meal.at : []), at])].sort() } } as Partial<BreakSettings>);
          return `Done. I'll remind you ${k === "meal" ? "to eat" : "about bed"} at ${sayTime(at)} every day.`;
        }
        const [lo, hi] = LIMITS[k], every = Math.min(hi, Math.max(lo, minutes || s[k].every));
        this.o.save({ on: true, [k]: { on: true, every } } as Partial<BreakSettings>);
        const what = k === "water" ? "to drink some water" : k === "rest" ? "to take a break" : k === "eyes" ? "to rest your eyes" : "to sit up straight";
        return `Done. I'll remind you ${what} ${everySay(every)} at the computer.${minutes && every !== minutes ? ` (${minutes < lo ? "More often than that would only get on your nerves." : "That's the longest I'd leave it."})` : ""}`;
      }
      case "pause":
        if (a.today) {
          this.pauseDay(kinds, now);
          return a.fasting ? "Okay. No water or food reminders for the rest of the day. I'll still tell you when to take a break." : `Okay, no ${called(kinds)}reminders until tomorrow.`;
        }
        this.pause(minutes || 60, kinds, now);
        return `Okay, no ${called(kinds)}reminders for ${sayMinutes(minutes || 60)}.`;
      case "resume":
        this.pause(0, [], now);
        return `I'm on it again. ${this.describe(now)}`;
      case "now": {
        this.give([kinds[0] ?? "rest"], now);
        return "";
      }
      default:
        return this.describe(now);
    }
  }
}

/* ---------------- what you say ---------------- */

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, "twenty five": 25, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90 };
const SPAN = "(?:(\\d{1,3}|half an|an hour and a half|an?|one|two|three|four|five|six|ten|fifteen|twenty(?:[ -]five)?|thirty|forty(?:[ -]five)?|fifty|sixty|ninety)\\s*)?(minutes?|mins?|hours?|hrs?)?";
const span = (n: string | undefined, unit: string | undefined): number => {
  if (n === "an hour and a half") return 90;
  if (n === "half an") return 30;
  const v = n === undefined ? 1 : /^\d/.test(n) ? Number(n) : NUM[n.replace("-", " ")] ?? 1;
  return Math.round(v * (/^h/.test(unit ?? "") ? 60 : 1));
};
const KIND: [RegExp, BreakKind][] = [
  [/\b(?:water|hydrat\w*|drink(?:ing)?)\b/, "water"], [/\b(?:eyes?|screen rest)\b/, "eyes"], [/\b(?:posture|sit(?:ting)? (?:up|straight)|back straight|slouch\w*)\b/, "posture"],
  [/\b(?:meals?|eat(?:ing)?|lunch|dinner|breakfast|food)\b/, "meal"], [/\b(?:bed(?:time)?|sleep(?:ing)?|wind down)\b/, "sleep"], [/\b(?:breaks?|rest|stretch(?:es|ing)?|stand(?:ing)? up|get(?:ting)? up|mov(?:e|ing)|walk(?:ing)?)\b/, "rest"],
];
const kindsIn = (t: string) => KIND.filter(([r]) => r.test(t)).map(([, k]) => k);
const clockIn = (t: string): string => {
  const m = /\b(?:at|by) (?:half past )?(\d{1,2})(?:[:. ](\d{2}))?\s*(am|pm|a\.m\.?|p\.m\.?)?\b/.exec(t);
  if (!m) return "";
  let h = Number(m[1]);
  const half = /half past/.test(t), pm = /^p/.test(m[3] ?? ""), am = /^a/.test(m[3] ?? "");
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  return h > 23 ? "" : `${two(h)}:${m[2] ?? (half ? "30" : "00")}`;
};

export interface BreakAsk { action: "done" | "later" | "skip" | "count" | "on" | "off" | "set" | "pause" | "resume" | "status" | "now"; kinds?: BreakKind[]; minutes?: number; at?: string; today?: boolean; fasting?: boolean; only?: boolean }

/** Is this about the reminders to drink, rest and look away? `asking`: she has just given one. */
export function breaksAsk(text: string, asking = false): BreakAsk | null {
  const t = text.trim().toLowerCase().replace(/’/g, "'").replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you |will you )*/, "").replace(/[.!?]+$/, "").replace(/,/g, "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 120) return null;
  if (asking) {
    if (/^(?:(?:okay|ok|yes|yeah|yep|alright) )?(?:done(?: it)?|did it|i did(?: it)?|(?:i )?(?:just )?(?:had|drank|took) (?:some|it|one)|all done|i will|taking one|on it|good night)$/.test(t)) return { action: "done" };
    const l = new RegExp(`^(?:(?:remind me |ask me |tell me )?(?:again )?(?:later|in ${SPAN})|not (?:now|yet)|snooze(?: (?:it|that))?(?: for ${SPAN})?|in a (?:bit|minute|moment)|give me ${SPAN}(?: more)?)$`).exec(t);
    if (l) { const n = l[1] ?? l[3] ?? l[5], u = l[2] ?? l[4] ?? l[6]; return { action: "later", ...(n || u ? { minutes: span(n, u ?? "minutes") } : {}) }; }
    if (/^(?:skip(?: (?:it|this one|that))?|no(?: thanks| thank you)?|not this time)$/.test(t)) return { action: "skip" };
  }
  if (/^i(?:'ve| have)? (?:just |already )?(?:drank|drunk|had|finished|drink) (?:a |some |another |my |one more |the )?(?:big |full )?(?:(?:glass|cup|bottle|sip)(?: of water)?|water)(?: now| already)?$/.test(t)) return { action: "done", kinds: ["water"] };
  if (/^(?:how much water (?:have i|did i)|how many (?:glasses|cups)(?: of water)? (?:have i|did i)) (?:had|drunk|drank|drink|have)(?: today| so far)*$/.test(t)) return { action: "count" };
  if (/^i(?:'m| am) fasting(?: today)?$|^(?:it's|it is) (?:a )?fast(?:ing)? day(?: today)?$/.test(t)) return { action: "pause", kinds: ["water", "meal"], today: true, fasting: true };
  if (/^(?:when(?:'s| is) (?:my|the) next (?:break|reminder to drink)|(?:what are|how are|show me|tell me about) (?:my|the) (?:break|water|wellbeing) reminders(?: doing)?|break reminders|are (?:my |the )?break reminders on)$/.test(t)) return { action: "status" };
  // "stretch with me", "let's take a break together"
  if (/^(?:(?:let's |lets )?stretch with me|let's (?:take|have) a break(?: together)?|(?:do|lead) (?:a |some )?stretch(?:es|ing)? with me)$/.test(t)) return { action: "now", kinds: ["rest"] };

  // every so often: these come round by themselves (once, at a time, is an ordinary reminder)
  const ev = new RegExp(`^(?:remind|tell|nudge|ask|get) me (?:to |about |for |when )?(.{2,50}?) (?:every ${SPAN}|(hourly|every hour))$`).exec(t);
  if (ev) {
    const k = kindsIn(ev[1]), other = /\b(?:call|email|message|medicine|medication|pills?|tablets?|vitamins?|insulin|plants?|dog|cat|check|send|buy|kids?|baby)\b/.test(ev[1]);
    const mins = ev[4] ? 60 : ev[2] === undefined && ev[3] === undefined ? 0 : span(ev[2], ev[3] ?? "minutes");
    if (k.length && !other && mins && k[0] !== "meal" && k[0] !== "sleep") return { action: "set", kinds: [k[0]], minutes: mins };
  }
  const daily = /^(?:remind|tell|nudge) me (?:to |about |for |when it's time (?:to |for ))?(.{2,40}?) (?:(?:every (?:day|night|evening))(?: at .+)|(?:at|by) .+ every (?:day|night|evening))$/.exec(t);
  if (daily) {
    const k = kindsIn(daily[1]).filter((x) => x === "meal" || x === "sleep"), at = clockIn(t);
    if (k.length && at && !/\b(?:call|cook|make|order|book|medicine|pills?|feed)\b/.test(daily[1])) return { action: "set", kinds: [k[0]], at: k[0] === "sleep" && Number(at.slice(0, 2)) >= 6 && Number(at.slice(0, 2)) < 12 && !/\bam\b/.test(t) ? `${two(Number(at.slice(0, 2)) + 12)}${at.slice(2)}` : k[0] === "meal" && Number(at.slice(0, 2)) < 6 && !/\bam\b/.test(t) ? `${two(Number(at.slice(0, 2)) + 12)}${at.slice(2)}` : at };
  }

  // on, off, not for a while
  const about = /\breminders?\b|\bremind(?:ing)?\b|\bnudg(?:e|es|ing)\b|\balerts?\b/.test(t);
  if (!about) return null;
  const which = kindsIn(t), wide = /\b(?:break|wellbeing|well-being|health|self care|self-care)(?: \w+)? (?:reminders?|nudges|alerts?)\b/.test(t) && which.every((k) => k === "rest");
  if (!which.length && !wide) return null;
  const kinds = wide ? [] : which;
  const rest = t.replace(/\b(?:the|my|your|all|those|these|any|more|about|for|to|me|of|on|off|up|water|hydration|drink(?:ing)?|eyes?|posture|sit(?:ting)?|straight|meals?|eat(?:ing)?|lunch|dinner|food|bed(?:time)?|sleep(?:ing)?|breaks?|rest(?:ing)?|stretch(?:ing)?|and|wellbeing|well-being|health|self|care|reminders?|remind(?:ing)?|nudg(?:es?|ing)|alerts?|some|take|taking|have|a|i|want|again|get|stand(?:ing)?|move|moving|walk(?:ing)?)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:stop|turn|switch|disable|no|don't|cancel|quit|end|do not)$/.test(rest) && !/^(?:turn|switch) on\b|\bon$/.test(t)) return { action: "off", ...(kinds.length ? { kinds } : {}) };
  if ((/^(?:turn|switch)$/.test(rest) && /\bon\b/.test(t)) || /^(?:enable|start|give|yes|resume|unpause)$/.test(rest)) return /^(?:resume|unpause)$/.test(rest) ? { action: "resume" } : { action: "on", ...(kinds.length ? { kinds } : {}) };
  const p = new RegExp(`^(?:pause|stop|mute|hold|snooze|no|turn off|don't) (.+?)(?: (?:for (?:the (?:rest of the day|day)|today|now|${SPAN})|until tomorrow|today))$`).exec(t);
  if (p) return /(?:rest of the day|for the day|today|until tomorrow)$/.test(t) ? { action: "pause", today: true, ...(kinds.length ? { kinds } : {}) } : { action: "pause", minutes: /for now$/.test(t) ? 60 : span(p[2], p[3] ?? "minutes"), ...(kinds.length ? { kinds } : {}) };
  if (/^pause$/.test(rest)) return { action: "pause", minutes: 60, ...(kinds.length ? { kinds } : {}) };
  return null;
}
