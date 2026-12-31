/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * Listening without a brain. When no model is running, someone can still open up to her: she notices the feeling
 * and the subject, says something of her own about it, and asks one thing at a time. She never hands a person's
 * own sentence back to them with the pronouns turned round (parrots() is the check), doesn't rush to fix, and
 * offers a step only when asked or once they have been heard.
 */
import * as feel from "./feel.js";
import { BACK, MOMENTS, OWN, ROOM } from "./room-data.js";
import { FEELINGS, FEELING_LINE, FEEL_OBS, GENERAL_Q, GEN_OBS, HARDNEWS, QF, STEPS, STING, THEMES, TOPIC_Q, VALID } from "./listen-data.js";
import { pick, say, type Say } from "./types.js";

const PRON: Record<string, string> = { i: "_s", me: "_s", my: "_s", mine: "_s", im: "_s", myself: "_s", you: "_s", your: "_s", yours: "_s", youre: "_s", yourself: "_s", am: "_be", are: "_be", is: "_be", was: "_be", were: "_be" };
const level = (s: string) => String(s).toLowerCase().replace(/'/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().split(" ").map((w) => PRON[w] || w);

/** Four of their own words in a row inside a reply is a parrot, not a listener. */
export function parrots(said: string, reply: string, n = 4): string | null {
  const w = level(said).filter(Boolean);
  const hay = ` ${level(reply).join(" ")} `;
  for (let i = 0; i + n <= w.length; i++) if (hay.includes(` ${w.slice(i, i + n).join(" ")} `)) return w.slice(i, i + n).join(" ");
  return null;
}

export function feelingOf(t: string): string | null {
  const s = feel.literal(t);
  for (const [k, re] of FEELINGS) {
    if (!re.test(s)) continue;
    if (k === "good" && /\b(not|isn'?t|aren'?t|never|hardly|barely)\s+(so |very |really |that )?(good|great|happy|okay|calm|better|fine)\b/i.test(s)) continue;
    return k;
  }
  return /\bnot\s+(so |very |really |that |feeling )?(good|great|happy|okay|ok|fine|calm|better|amazing)\b/i.test(s) ? "sad" : null;
}
export const themeOf = (t: string) => THEMES.find((x) => x.re.test(t)) ?? null;
export const stepFor = (t: string) => STEPS.find((x) => x.re.test(t)) ?? null;

const PEOPLE = /\bmy (mum|mom|mother|dad|father|parents|brother|sister|boss|manager|teacher|best friend|friends?|partner|boyfriend|girlfriend|husband|wife|son|daughter|kids|children|colleagues?|team|roommate|flatmate|grandma|grandmother|grandpa|grandfather|family|coach|ex)\b/i;
const NEG = /\b(not|never|can'?t|cannot|hard|bad|worse|worst|awful|terrible|hate|alone|nobody|no one|fight\w*|argu\w*|lost|fail\w*|hurt\w*|cry\w*|scared|stress\w*|tired|exhausted|sick|pain|ugh|sucks?|miserable|upset|broke up|dumped|rejected|ignored|left out)\b/i;
const DUNNO = /^(i )?(don'?t know|dunno|not sure|idk|no idea|hard to say|i can'?t explain)\b/i;
const ASK = /\b(what (would|should|do|can) (you|i)( do| say)?|any (tips|advice|ideas)|what now|how do i (fix|handle|deal|stop|cope)|help me (with|out)|got any (tips|ideas))\b/i;

/** Does this sound like someone telling her something about their life? */
export function discloses(text: string): boolean {
  const t = feel.plain(text);
  if (/^(open|close|play|show|search|find|send|call|set|turn|start|stop|remind|add|what|who|when|where|how (do|much|many|far|long)|can you|could you)\b/.test(t) && !/\bi (feel|felt|am|'m)\b/.test(t)) return false;
  const first = /\b(i|i'm|i've|i'd|i'll|me|my|myself)\b/.test(t);
  const r = feel.read(text);
  if (r.kind || r.vent) return true;
  if (MOMENTS.some((m) => m.k !== "ordinary" && m.re.test(t) && !m.not?.test(t))) return true;
  // "work was awful", "it's been a horrible week"
  if (/^(?:ugh,? |god,? |honestly,? )?(?:work|today|school|uni|it|everything|this (?:week|month|year)|my \w+|the \w+)(?:'s| is| was| has| has been| have been)\b/.test(t) && NEG.test(t) && t.split(/\s+/).length <= 12 && !/\b(file|folder|screen|printer|computer|laptop|app|window|wifi|internet|browser|page|download|server|code|build|link)\b/.test(t)) return true;
  if (feelingOf(t)) return first || t.split(/\s+/).length <= 4;
  return first && (NEG.test(t) || HARDNEWS.test(t)) && t.split(/\s+/).length > 3;
}

export class Listener {
  private at = 0;
  private turns = 0;
  private feelings: string[] = [];
  private people: string[] = [];
  private asked = new Set<string>();
  private offered = false;
  private lastText = "";
  private vent = false;
  private room = "";
  private noQ = 0;
  private moment = "";

  get active(): boolean {
    return this.turns > 0 && Date.now() - this.at < 20 * 60_000;
  }
  reset() {
    this.turns = 0;
    this.feelings = [];
    this.people = [];
    this.asked.clear();
    this.offered = this.vent = false;
    this.room = this.moment = "";
    this.lastText = "";
  }
  get main(): string | null {
    const n = new Map<string, number>();
    for (const f of this.feelings) n.set(f, (n.get(f) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }

  private fresh(list: string[]): string {
    let left = list.filter((q) => !this.asked.has(q));
    if (Date.now() < this.noQ) left = left.filter((q) => !q.includes("?"));
    const q = pick(left.length ? left : list);
    this.asked.add(q);
    return q;
  }

  private question(text: string, f: string | null): string {
    if (Date.now() < this.noQ) return "";
    for (const [re, q] of TOPIC_Q) if (re.test(text) && !this.asked.has(q)) return this.asked.add(q), q;
    const th = themeOf(text);
    if (th && !this.asked.has(`t:${th.k}`)) return this.asked.add(`t:${th.k}`), this.fresh(th.q);
    const p = this.people[this.people.length - 1];
    if (p && !this.asked.has("person")) return this.asked.add("person"), pick([`How are things between you and your ${p} right now?`, `How has your ${p} been with you through this?`]);
    return this.fresh([...(f ? QF[f] ?? [] : []), ...GENERAL_Q]);
  }

  /** The reply, or null when this isn't something to listen to. */
  hear(text: string, force = false): Say | null {
    if (!this.active) this.reset();
    const t = feel.plain(text);
    const inside = this.active;
    const r = feel.read(text, this.lastText ? [this.lastText] : []);
    if (!inside && !force && !discloses(text)) return null;
    // a plain command in the middle of a talk is still a command
    if (inside && !force && /\?\s*$/.test(text) && !/\b(i|my|me)\b/.test(t) && !ASK.test(t)) return null;
    this.at = Date.now();
    this.turns++;
    const f = feelingOf(text);
    if (f && f !== "good") this.feelings.push(f);
    const who = PEOPLE.exec(t)?.[1];
    if (who && !this.people.includes(who)) this.people.push(who);
    const done = (s: string, more: Partial<Say> = {}): Say => {
      this.lastText = text;
      return say(s, [], { mood: f === "good" || r.kind === "win" || r.kind === "warm" ? "joy" : "concerned", ...more });
    };

    if (r.kind === "me") {
      if (r.why === "questions") this.noQ = Date.now() + 30 * 60_000;
      const th = this.lastText ? themeOf(this.lastText) : null;
      const step = this.lastText && /^(questions|repeat|help)$/.test(r.why) ? stepFor(this.lastText) : null;
      const back = step ? pick(step.step) : th && BACK[th.k] ? BACK[th.k] : r.why === "questions" ? "Say whatever you like, and I'll listen." : "Tell me the bit I missed.";
      const keep = this.lastText;
      const s = done(`${pick(OWN[r.why] ?? OWN.wrong)} ${back}`);
      this.lastText = keep;
      return s;
    }
    if (r.vent || /\b(just listen|let me (vent|rant)|need to vent)\b/.test(t)) {
      this.vent = true;
      return done("Go for it. No advice, I'm just listening.");
    }
    if (ASK.test(t)) {
      const room = ROOM[this.room];
      if (room) return (this.room = ""), done(pick(room.act));
      const s = stepFor(this.lastText ? `${text} ${this.lastText}` : text);
      this.vent = false;
      if (s) return done(pick(s.step));
      return done("Tell me the one part of it you'd change first, and we'll find a small step for that.", { choices: [{ label: "Think it through", say: "problem solving" }] });
    }
    if (inside && /^(thanks?|thank you|thx)\b/.test(t)) return done("Any time. I'm glad you told me. How are you feeling now?");
    if (inside && DUNNO.test(t)) return done(pick(["That's okay. You don't have to have it figured out. What's the first thing that comes to mind?", "Not knowing is a perfectly good answer. Where do you notice it most, in your head or in your body?"]));
    // how it was said has its own answers: sarcasm is not a good mood, "I'm fine" is not always fine
    const kind = r.kind === "warm" && f === "good" ? "warm" : r.kind;
    if (kind && ROOM[kind]) {
      const again = this.room === kind;
      this.room = kind;
      return done(this.fresh(again ? ROOM[kind].more : ROOM[kind].open));
    }
    const m = MOMENTS.find((x) => x.re.test(t) && !x.not?.test(t));
    if (m && (m.k !== "ordinary" || inside)) {
      const again = this.moment === m.k;
      this.moment = m.k;
      this.room = "";
      return done(this.fresh(again ? m.more : m.open), /^(newpet|news)$/.test(m.k) ? { mood: "joy" } : {});
    }
    // still inside that moment: a short follow-on is part of the same story
    const still = MOMENTS.find((x) => x.k === this.moment);
    if (still && inside && (!f || f === "good") && !this.asked.has(`n:${still.k}`)) {
      this.asked.add(`n:${still.k}`);
      return done(this.fresh(still.more), /^(newpet|news)$/.test(still.k) ? { mood: "joy" } : {});
    }
    if (this.room && ROOM[this.room] && inside && !f && t.split(/\s+/).length <= 8 && !this.asked.has(`r:${this.room}`)) {
      this.asked.add(`r:${this.room}`);
      return done(this.fresh(ROOM[this.room].more));
    }
    if (r.kind === "win" || r.kind === "warm" || (f === "good" && !NEG.test(t) && !this.feelings.length)) return done(pick(["That's really good to hear. What's the best part of it?", "I'm properly glad. What made it go that way?"]));
    if (this.vent) return done(pick(["Mm. Keep going, I'm here.", "Ugh. What else?", "That's a lot. I'm still listening.", "Yeah. No wonder you're fed up."]));

    const own = (() => {
      const th = themeOf(text);
      if (th && (NEG.test(t) || HARDNEWS.test(t) || f) && !this.asked.has(`o:${th.k}`)) return this.asked.add(`o:${th.k}`), pick(th.obs);
      const k = f && f !== "good" ? f : this.main;
      if (k) return this.fresh([...(FEEL_OBS[k] ?? []), ...(VALID[k] ?? []), ...(FEELING_LINE[k] ?? []), ...(STING[k] ?? [])]);
      return this.fresh(GEN_OBS);
    })();
    if (this.turns >= 4 && !this.offered) {
      this.offered = true;
      return done(`${own} What would help most right now: to just let it out, to think through a next step, or something to feel a bit calmer?`, { choices: [{ label: "Just let it out", say: "just listen" }, { label: "Think it through", say: "problem solving" }, { label: "Feel calmer", say: "breathe with me" }] });
    }
    if (Date.now() < this.noQ) return done(own);
    return done(`${own} ${this.question(text, f && f !== "good" ? f : this.main)}`.trim());
  }
}
