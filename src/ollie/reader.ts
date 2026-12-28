/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * What decides, before anyone writes a word: how it was said (feel.ts), whether there is something to be honest about
 * (conscience.ts), what mood this conversation is in (tone.ts), what she has learned about how this person likes to be
 * talked to, and one aim for the reply: put right, hear, solve, celebrate, comfort, play or chat. The same plan goes to
 * whichever brain answers, local or online.
 *
 * How she adapts. Every ordinary reply has a shape: does it ask something, is it long, is it playful, does it offer
 * something to do. When the person reacts ("that helped", "stop asking me questions", "too long", a mood that lifts)
 * that shape moves a little. Four numbers, each between -6 and 6, fading slowly. Nothing else is kept, it stays on
 * this computer, and it can be seen and reset.
 *
 * What it can never learn. Safety replies are never scored. Agreement and flattery are not among the shapes, on
 * purpose: thanks teach her to be shorter or funnier, never to say what someone wants to hear.
 */
import * as conscience from "./conscience.js";
import * as feel from "./feel.js";
import type { Journal } from "./journal.js";
import { discloses, themeOf } from "./listen.js";
import { Mood, type Tone } from "./tone.js";

type Dim = "ask" | "long" | "play" | "tip";
const DIMS: Dim[] = ["ask", "long", "play", "tip"];
const MAX = 6;
const SURE = 2;
const WARMUP = 6;
const PLAY = /\b(haha|ha\b|joke|silly|ridiculous|dramatic)\b/i;
const TIP = /\b(try|here'?s what|one thing|tonight|tomorrow|instead|write (it )?down|put the|set (a|an)|start with|pick (one|the)|step away|ten minutes|breathe out|take (one|a)|ask (one|them)|go outside)\b/i;
const THANKS = /\b(that (really )?(helped|helps|makes sense)|thank(s| you)|good (idea|point|advice)|i needed that|you'?re right|i'?ll try (that|it)|feel(ing)? (a bit |much |so )?better|love that|haha+|lol|lmao)\b/i;
const BAD = /\b(that'?s not (funny|helpful)|not funny|too long|whatever)\b/i;

export type Aim = "repair" | "hear" | "solve" | "celebrate" | "comfort" | "play" | "chat";
const AIM: Record<string, Aim> = { me: "repair", app: "repair", burst: "hear", sarcasm: "hear", tilt: "solve", stuck: "solve", mixed: "hear", laststraw: "comfort", unfair: "hear", numb: "comfort", onesided: "comfort", letdown: "comfort", fedup: "hear", masking: "hear", warm: "celebrate", win: "celebrate" };
const AIMS: Record<Aim, string> = {
  repair: "Your last reply missed. Own it in a few words and answer what they actually said.",
  hear: "Show you understood. Don't fix it yet.",
  solve: "Give one clear, practical next step, with the what and the when.",
  celebrate: "Be glad with them, about the specific thing.",
  comfort: "Be gentle and brief. No advice unless they ask, no cheering up.",
  play: "Keep it light and fun.",
  chat: "",
};
const SAYS: Record<string, string> = {
  fewq: "They don't like many questions. Ask nothing unless you must.",
  short: "They like one or two short sentences.",
  long: "They like a fuller answer: four or five sentences is fine.",
  playful: "They enjoy a joke when the moment is light.",
  serious: "They don't want jokes.",
  ideas: "They like practical ideas and next steps.",
  listen: "They mostly want to be heard. Hold back on advice unless they ask.",
};
const SEEN: Record<string, string> = { fewq: "You'd rather I asked fewer questions.", short: "You like short replies.", long: "You like a bit more detail.", playful: "You enjoy a joke.", serious: "You prefer me without the jokes.", ideas: "You like practical ideas.", listen: "You mostly want me to listen." };
const HABIT = /\b(scroll\w*|up (till|until) \d|stay(ed|ing)? up|skip(ped|ping)? (meals?|breakfast|lunch|dinner)|vap(e|ing)|smok(e|ing)|energy drinks?|put(ting)? (it |this |that )?off|procrastinat\w*|all night|every night|checking (his|her|their) (profile|instagram)|(another|every) shift|said yes (again|to))\b/i;
const QUIT = /\b(quit(ting)?|resign(ing)?|drop(ping)? out|giv(e|ing) up on|walk(ing)? out (of|on)|leav(e|ing) (my (job|wife|husband|partner|course)|him|her))\b/i;
const BADHABIT = /\b(smok\w*|vap\w*|drink\w*|alcohol|gambl\w*|weed|cigarettes?|porn|sugar|scrolling)\b/i;

export interface Plan {
  at: number;
  feel: feel.Feel;
  standing: feel.Standing;
  tone: Tone | null;
  moral: conscience.Judgement | null;
  aim: Aim;
  style: string[];
  /** this is about them, not a job for the computer */
  personal: boolean;
  /** how many separate times this subject has come up in three weeks */
  again: number;
  theme: string;
}

export class Reader {
  readonly mood = new Mood();
  plan: Plan | null = null;
  private last: Record<Dim, number> | null = null;

  constructor(private journal: Journal) {}

  reset() {
    this.last = null;
    this.plan = null;
    this.mood.reset();
  }

  /** Called once for each message that will reach a brain (or her own listening). `earlier` is what they said before. */
  think(text: string, earlier: string[]): Plan {
    const before = this.mood.current?.valence ?? null;
    const tone = this.mood.note(text);
    const after = this.mood.current?.valence ?? null;
    const r = feel.read(text, earlier.slice(-4));
    const st = feel.standing([...earlier.slice(-9), text]);
    const moral = conscience.assess(text);
    this.react(text, r, before, after);
    const personal = discloses(text) || !!moral || (!!r.kind && r.kind !== "app");
    const theme = personal && r.kind !== "me" ? themeOf(text)?.k ?? "" : "";
    const again = theme ? this.journal.theme(theme) : 0;
    if (personal && r.kind !== "me") this.journal.talked();
    this.plan = { at: Date.now(), feel: r, standing: st, tone, moral, aim: this.aim(r, st, personal), style: this.learned(), personal, again, theme };
    return this.plan;
  }

  private aim(r: feel.Feel, st: feel.Standing, personal: boolean): Aim {
    if (r.kind === "me" || r.kind === "app") return "repair";
    if (r.solve) return "solve";
    if (st.vent) return "hear";
    if (AIM[r.kind]) return AIM[r.kind];
    const m = this.mood.current;
    if (!m || !personal) return "chat";
    return m.valence >= 1 ? "celebrate" : m.mood === "bored" ? "play" : m.valence <= -2 ? "comfort" : m.valence < 0 ? "hear" : "chat";
  }

  /** What the brain is told for this one message: short, and only what applies. */
  lines(): string[] {
    const p = this.plan;
    if (!p) return [];
    const out: string[] = [];
    if (p.moral) out.push(conscience.note(p.moral));
    const room = feel.note(p.feel, p.standing);
    if (room) out.push(room);
    if (AIMS[p.aim] && !(p.feel.kind && p.aim === "repair")) out.push(`Right now: ${AIMS[p.aim]}`);
    const m = this.mood.current;
    if (p.personal && m) out.push(`Their mood in this conversation: ${m.label}${m.trend ? `, ${m.trend}` : ""}.`);
    const t = this.text;
    if (QUIT.test(t) && !BADHABIT.test(t)) out.push("They are talking about quitting. Don't cheer it on and don't talk them out of it: what happened, what it would change, what worries them, a middle option, and not on the worst day. The decision is theirs.");
    else if (HABIT.test(t) && p.aim !== "hear") out.push("This is a habit that is costing them. Don't just sympathise: name the cost without shame, say in one plain sentence why it works that way, and give one small change that starts today.");
    if (p.again >= 3 && p.theme) out.push(`This subject (${p.theme}) has come up on ${p.again} separate occasions in the last three weeks. Say so once, kindly: something that keeps coming back may need to change, or need someone who can help with it.`);
    const low = this.journal.lowRun();
    if (p.personal && low >= 5) out.push(`Their last ${low} mood notes were all 4 or lower. If you haven't yet, say you've noticed and suggest a doctor or counsellor as extra backup, once.`);
    for (const k of p.style.slice(0, 3)) out.push(SAYS[k]);
    if (p.standing.noQuestions && !p.style.includes("fewq") && p.feel.why !== "questions") out.push(SAYS.fewq);
    return [...new Set(out)];
  }
  private get text(): string {
    return this.said ?? "";
  }
  /** the message the plan is about, kept only for this turn */
  said: string | null = null;

  /** How long they have been talking, by conversations, not by days she was switched on. */
  bond(): "new" | "known" | "old" {
    const t = this.journal.all.talks;
    return t.n >= 12 && Date.now() - t.first > 14 * 86_400_000 ? "old" : t.n >= 3 ? "known" : "new";
  }

  /* ---------- learning how they like it ---------- */

  private get grow() {
    return (this.journal.all.style ??= { n: 0, since: Date.now(), s: { ask: 0, long: 0, play: 0, tip: 0 } });
  }
  /** The shape of an ordinary reply, waiting for a reaction. Safety replies are never passed here. */
  replied(text: string) {
    const w = text.split(/\s+/).filter(Boolean).length;
    this.last = { ask: /\?/.test(text) ? 1 : -0.4, long: w > 60 ? 1 : w < 16 ? -1 : 0, play: PLAY.test(text) ? 1 : 0, tip: TIP.test(text) ? 1 : 0 };
  }
  private move(k: Dim, by: number) {
    const g = this.grow;
    g.s[k] = Math.max(-MAX, Math.min(MAX, Math.round((g.s[k] * 0.97 + by) * 100) / 100));
  }
  private reward(v: number, w: number) {
    if (!this.last) return;
    for (const k of DIMS) if (this.last[k] > 0) this.move(k, v * w * this.last[k]);
      else if (this.last[k] < 0 && k === "long") this.move(k, -v * w * -this.last[k]);
  }
  private react(text: string, r: feel.Feel, before: number | null, after: number | null) {
    const g = this.grow;
    g.n++;
    if (r.kind === "me") {
      if (r.why === "questions") this.move("ask", -2.5);
      else if (r.why === "robot") this.move("long", -0.8);
      else if (r.why === "help" && this.last && this.last.tip > 0) this.move("tip", -1);
      else if (r.why !== "wrong") this.reward(-1, 0.6);
    } else {
      if (r.vent) this.move("tip", -1.2);
      if (r.solve) this.move("tip", 1);
      if (/\b(too long|shorter|keep it short)\b/i.test(text)) this.move("long", -2.5);
      else if (/\b(longer|say more|more detail)\b/i.test(text)) this.move("long", 2.5);
      if (r.kind !== "sarcasm" && THANKS.test(text)) this.reward(1, 0.8);
      else if (BAD.test(text)) this.reward(-1, 0.8);
      if (this.last && this.last.ask > 0) {
        if (text.split(/\s+/).length >= 14) this.move("ask", 0.3);
        else if (/^(idk|dunno|whatever|no|nope|nothing|maybe|k|ok)[ .!]*$/i.test(text)) this.move("ask", -0.35);
      }
      if (before !== null && after !== null && after > before) this.reward(1, 0.4);
    }
    this.journal.save();
  }
  learned(): string[] {
    const g = this.grow;
    if (g.n < WARMUP) return [];
    const out: string[] = [];
    if (g.s.ask <= -SURE) out.push("fewq");
    if (g.s.long <= -SURE) out.push("short");
    else if (g.s.long >= SURE) out.push("long");
    if (g.s.play >= SURE) out.push("playful");
    else if (g.s.play <= -SURE) out.push("serious");
    if (g.s.tip >= SURE) out.push("ideas");
    else if (g.s.tip <= -SURE) out.push("listen");
    return out;
  }
  noticed(): string[] {
    return this.learned().map((k) => SEEN[k]);
  }
  unlearn() {
    delete this.journal.all.style;
    this.last = null;
    this.journal.save();
  }
}
