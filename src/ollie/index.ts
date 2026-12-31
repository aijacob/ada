/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * The companion: someone to open up to, who listens, tells the truth, and knows when to call in real people.
 *
 * Order, for every message:
 *   1. guard()    safety and first aid, before anything else at all. No brain is asked.
 *   2. ask()      whatever is in progress (a check-in, an exercise, a talk session, a game), then clear requests for one
 *   3. plan()     otherwise a brain answers, and gets a few lines about how this was said and what is known about it
 *   4. sentence() and closing()  check what the brain says
 *   5. listen()   with no brain at all, she listens herself
 */
import { CheckIns } from "./checkins.js";
import * as conscience from "./conscience.js";
import { Exercises, follow } from "./exercises.js";
import { aboutHealth, afterCpr, emergency, everyday } from "./firstaid.js";
import * as guard from "./guard.js";
import { DEEPER, guide, healthRules, noteLines } from "./guide.js";
import { clock, doseAsk, Health } from "./health.js";
import { Helplines } from "./helplines.js";
import { Journal } from "./journal.js";
import { pickNotes } from "./library.js";
import { Listener } from "./listen.js";
import { Play } from "./play.js";
import { Reader } from "./reader.js";
import { Nearby } from "./nearby.js";
import { Safety } from "./safety.js";
import { numberIn, TalkSession } from "./session.js";
import { PACE } from "./tone.js";
import { Topics } from "./topics.js";
import { cap, clip, pick, say, type Say } from "./types.js";

export type { Say } from "./types.js";

export interface CareConfig {
  /** the companion side: listening, honesty, check-ins, exercises. Safety and first aid stay on either way. */
  on: boolean;
  /** two-letter country for the numbers; empty means from the time zone */
  country: string;
  /** the person using ADA is under 18 */
  young: boolean;
  /** ask how things went when something they mentioned is due */
  followUps: boolean;
  /** a gentle "how are you?" once a day */
  checkIn: { on: boolean; time: string };
}
export const CARE_DEFAULTS: CareConfig = { on: true, country: "", young: false, followUps: true, checkIn: { on: false, time: "20:00" } };

const plain = (s: string) => s.trim().replace(/’/g, "'").replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)/i, "").replace(/^(?:please |can you |could you |would you )+/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
/** Clearly meant for the computer, even in the middle of a talk. */
const COMPUTER = /^(?:open|launch|close|minimi[sz]e|maximi[sz]e|turn (?:the )?(?:volume|sound|lights?)|(?:set|raise|lower) (?:the )?(?:volume|brightness)|volume|mute|unmute|pause the|next (?:song|track|tab)|take a screenshot|remind me|set a (?:timer|reminder|alarm)|search (?:for|the web)|go to|switch to|lock (?:the |my )?(?:computer|pc|screen))\b/i;
const EVENT = /\b(?:i(?:'ve| have)(?: got)? (?:a |an |my )?|my |there'?s (?:a |an |my )?)((?:\w+ ){0,2}?(?:exam|test|interview|presentation|appointment|surgery|operation|scan|results|date|flight|wedding|funeral|audition|match|race|first day|driving test|viva|review|hearing))\b[^.?!]{0,30}?\b(today|tonight|tomorrow|(?:on |this |next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this weekend|next week)\b/i;
const INTENT = /\bi(?:'ll| will|'m going to| am going to|'m gonna)\s+((?:talk to|speak to|call|ring|tell|ask|apologi[sz]e|say sorry|see|book|sign up|try|quit|stop|go (?:to|for)|write to|finally)\b[^.?!,]{2,60}?)\s+(today|tonight|tomorrow|this weekend|next week|(?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i;
const you = (s: string) => s.replace(/\bmyself\b/gi, "yourself").replace(/\bmy\b/gi, "your").replace(/\bme\b/gi, "you").replace(/\bi'm\b/gi, "you're").replace(/\bi\b/gi, "you");

export class Companion {
  readonly journal: Journal;
  readonly help: Helplines;
  readonly safety: Safety;
  /** the second look, by meaning, once her language model is awake */
  readonly nearby = new Nearby();
  private near = -1;
  private nearText = "";
  readonly health: Health;
  readonly reader: Reader;
  private checks: CheckIns;
  private exercises: Exercises;
  private talk: TalkSession;
  private play: Play;
  private ear = new Listener();
  private topics: Topics;
  private cutDoses = 0;
  private asking = "";
  private forgetAsked = 0;
  private heard = 0;
  private cprAt = 0;

  constructor(dataDir: string, private o: { config: () => CareConfig; setConfig?: (p: Partial<CareConfig>) => void; name?: () => string; onChange?: () => void }) {
    this.journal = new Journal(dataDir, () => o.onChange?.());
    this.help = new Helplines(() => ({ country: o.config().country, young: o.config().young }));
    this.safety = new Safety(this.help);
    this.health = new Health(this.journal, this.help);
    this.reader = new Reader(this.journal);
    this.exercises = new Exercises(this.journal);
    this.talk = new TalkSession(this.journal, this.help, () => o.name?.() ?? "");
    this.play = new Play(this.journal);
    this.topics = new Topics(() => this.help.young);
    this.checks = new CheckIns(this.help, { past: (k) => this.journal.all.checks.find((c) => c.kind === k), save: (r) => this.journal.check(r), crisis: () => this.safety.mark() });
  }
  private get cfg(): CareConfig {
    return this.o.config();
  }

  /** The talk is already about how they feel, so a loose phrase means more than it would to a computer. */
  private get heavy(): boolean {
    const m = this.reader.mood.current;
    return this.safety.active || this.talk.active || this.ear.active || (!!m && m.valence <= -1 && !!this.reader.plan?.personal && Date.now() - this.reader.plan.at < 20 * 60_000);
  }
  /** Something is going on that the next message probably answers. */
  get busy(): boolean {
    return this.checks.active || this.exercises.active || this.talk.active || this.play.active;
  }

  /** She is waiting for an answer, or in the middle of something personal: the next words are for her, without her name. */
  get open(): boolean {
    return this.busy || this.safety.active || (this.cfg.on && !!this.reader.plan?.personal && Date.now() - this.reader.plan.at < 5 * 60_000) || Date.now() - this.heard < 5 * 60_000;
  }
  /** Read a message once, however many speakers answer it. */
  private read(text: string, earlier: string[]) {
    const p = this.reader.plan;
    if (p && this.reader.said === text && Date.now() - p.at < 60_000) return p;
    this.reader.said = text;
    return this.reader.think(text, earlier);
  }

  /** 1. Safety and first aid. Runs before commands, before everything, whether the companion is switched on or not. */
  guard(text: string, meaning?: ArrayLike<number> | null): Say | null {
    this.near = meaning ? this.nearby.lean(meaning) : -1;
    this.nearText = text;
    const s = this.safety.reply(text, this.heavy, this.near);
    if (s) {
      if (s.safety && this.safety.active) this.quiet();
      this.heard = Date.now();
      return s;
    }
    if (conscience.drinkDriving(text)) return say("No. Please don't drive. Feeling fine is what drink does: it takes your judgement before it takes your balance. Leave the car where it is and get a taxi, or call someone to fetch you. A taxi costs money; the other thing can cost everything. Shall I open a taxi app, or call someone?", [["Open Careem", "open careem"], ["Open Uber", "open uber"]], { safety: true, mood: "concerned" });
    const after = Date.now() - this.cprAt < 60 * 60_000 ? afterCpr(text, this.help) : null;
    if (after) return after;
    const e = emergency(text, this.help);
    if (e) this.quiet();
    if (e?.beat) this.cprAt = Date.now();
    return e;
  }
  /** Put down whatever was in progress. */
  quiet() {
    this.exercises.stop();
    this.talk.stop();
    this.play.stop();
    this.checks.stop();
  }

  /** What must never be remembered, filed or learned from. */
  sensitive(text: string): boolean {
    return this.safety.active || this.safety.risk(text, false, text === this.nearText ? this.near : -1) !== null;
  }

  /** 2. Things in progress, then clear requests. `brain` says a model is there to do the talking parts. */
  ask(text: string, brain: boolean): Say | null {
    if (!this.cfg.on) return this.exercises.active ? this.exercises.answer(text) : null;
    const p = plain(text);
    const t = p.toLowerCase();
    if (!COMPUTER.test(p)) {
      const going = this.checks.active ? this.checks.handle(text) : this.exercises.active ? this.exercises.answer(text) : this.talk.active ? this.talkOn(text, brain) : this.play.active ? this.play.answer(text, brain) : null;
      if (going) return going;
    }
    const c = this.checks.handle(text);
    if (c) return c;
    const med = doseAsk(text);
    if (med) {
      const child = /\b(baby|babies|toddler|child|kid|son|daughter|(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven)[- ](year|month)s?[- ]old|newborn|infant)\b/i.test(text);
      const known = !/^(medicine|tablets?|pills?|painkillers?|antibiotics?|sleeping|cough)/.test(med);
      return say(`I don't give amounts, because a wrong one can really hurt. ${child ? "For a child it goes by weight and by the exact product, so use the dosing chart on that packet, or ask a pharmacist with the weight and the bottle in your hand; it takes them a minute." : "It's printed on your packet or on the prescription, and a pharmacist can check it against anything else you take."} If too much has already been taken, call ${this.help.ambulance} or your poisons line now, without waiting for symptoms.${known ? " I can show you the official label, if that helps." : ""}`, known ? [["Show the label", `show me the label for ${med}`]] : [], { mood: "calm" });
    }
    if (TalkSession.asked(p)) return this.talk.start();
    return this.exercises.start(text) ?? this.shelf(p, t) ?? this.health.ask(text) ?? this.play.start(text) ?? this.about(t);
  }

  private talkOn(text: string, brain: boolean): Say | null {
    // an exercise asked for in the middle of a talk is part of it
    return this.exercises.start(text) ?? this.talk.answer(text, brain);
  }

  /** The journal, moods, and what she has picked up. */
  private shelf(p: string, t: string): Say | null {
    const j = this.journal;
    let m = /^(?:log |note |track )?(?:my |today'?s )?mood(?: today)?(?: is| was|'s)?(?: (?:a|an|about|around))? ?(10|\d|zero|one|two|three|four|five|six|seven|eight|nine|ten)(?: out of (?:10|ten))?$|^(?:i'?m|i am|i feel|feeling)(?: (?:a|an|about|like a))? (10|\d) out of (?:10|ten)(?: today)?$/i.exec(p);
    if (m) {
      const n = numberIn(m[1] ?? m[2]) ?? 5;
      j.mood(n);
      if (n <= 3) return say(`A ${n}. Thank you for being straight with me. Do you want to talk about it, or have something gentle for a minute?`, [["Talk", "talk session"], ["Breathe with me", "breathe with me"], ["Not now", "not now"]], { mood: "concerned" });
      return say(n <= 6 ? `A ${n}, noted. What would nudge it up by just one?` : `A ${n}! Noted. What's helping today? Let's remember it for the harder days.`, [], { mood: n >= 7 ? "joy" : "calm" });
    }
    if (/^(?:rate|log|track|note|check) my mood$|^mood check$/.test(t)) return say("From 0 to 10, how are you right now? 0 is really low, 10 is wonderful.", ["2", "4", "6", "8", "10"].map((n) => [n, `my mood is ${n}`]));
    if (/^(?:how (?:has|have|'s) my moods? been|my mood (?:this week|insights?|history)|show (?:me )?my moods?|how have i been(?: feeling| doing)?(?: this week| lately)?)$/.test(t)) return say(j.moodLine());
    m = /^(?:(?:start |write |add |put )?(?:a |in |to )?(?:my |the )?(?:journal|diary)(?: entry| this| that)?|dear diary)[:,.]?\s+(.{4,4000})$/is.exec(p);
    if (m && !/^(?:prompt|entries|entry|today|yesterday|this week|last)$/i.test(m[1])) {
      j.note("Journal", cap(m[1]));
      return say(pick(["Kept. It stays on this computer.", "It's in your journal."]), [["How has my mood been?", "how has my mood been"]]);
    }
    if (/^(?:read|show|open|what'?s in)(?: me)? my (?:journal|diary)(?: entries)?$/.test(t)) {
      const n = j.all.notes[0];
      if (!n) return say("Your journal is empty so far. Say: journal, and then whatever's on your mind.");
      return say(`You have ${j.all.notes.length} ${j.all.notes.length === 1 ? "entry" : "entries"}. The newest, from ${new Date(n.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, is ${n.title === "Journal" ? "yours" : n.title.toLowerCase()}. They're all in Settings, under You.\n\n${j.all.notes.slice(0, 10).map((x) => `${new Date(x.at).toLocaleDateString("en-GB")}, ${x.title}: ${clip(x.text, 200)}`).join("\n")}`);
    }
    if (/^(?:what (?:have|did) we talk(?:ed)? about(?: last time)?|(?:my |our )?(?:last|past) (?:talk )?sessions?|our last talk)$/.test(t)) {
      const s = j.all.sessions[0];
      if (!s) return null; // the brain knows the ordinary conversation
      return say(`We've had ${j.all.sessions.length} talk ${j.all.sessions.length === 1 ? "session" : "sessions"}. The last was on ${new Date(s.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${s.feeling ? `, when you were feeling ${s.feeling}` : ""}${s.take ? `. You wanted to hold on to: ${s.take}` : ""}.`, [["Talk again", "talk session"]]);
    }
    if (/^what have you (?:noticed|learned|learnt|picked up)(?: about (?:me|how i (?:like to )?talk))?$/.test(t)) {
      const n = this.reader.noticed();
      return say(n.length ? `${n.join(" ")} If that's not you, say: start again with how I like to talk.` : "Nothing I'm sure of yet. Tell me when I'm too long, too short, or asking too much, and I'll adjust.");
    }
    if (/^(?:start again with|reset|forget) how i like to talk$/.test(t)) {
      this.reader.unlearn();
      return say("Done. I'll learn it again from how you react.");
    }
    if (/^(?:delete|forget|clear|erase|wipe) (?:all (?:of )?)?my (?:journal|diary|moods?|companion data|private shelf|sessions|check-?ins?)(?: and .*)?$/.test(t)) {
      if (Date.now() - this.forgetAsked < 60_000) return this.wipe();
      this.forgetAsked = Date.now();
      return say("That deletes your journal, moods, check-in scores, talk sessions and health log from this computer, for good. Your medicine reminders stay. Say it once more to go ahead.", [["Yes, delete it all", "delete my journal"], ["Keep it", "keep it"]]);
    }
    if (this.forgetAsked && Date.now() - this.forgetAsked < 60_000) {
      this.forgetAsked = /^(?:yes|yeah|go ahead|do it|delete it(?: all)?|yes,? delete it(?: all)?)$/.test(t) ? this.forgetAsked : 0;
      return this.forgetAsked ? this.wipe() : /^(?:no|keep it|cancel|don'?t)$/.test(t) ? say("Kept.") : null;
    }
    m = /^(?:check in (?:on|with) me|ask (?:me )?how i(?:'m| am) doing)(?: (?:every ?day|every (evening|morning|night)|daily|each day))?(?: (?:at|around) (.{1,20}))?$/.exec(t);
    if (m && (m[1] || m[2] || /every|daily|each/.test(t))) {
      const time = clock(m[2] ?? m[1] ?? "") ?? clock(m[1] ?? "") ?? "20:00";
      this.o.setConfig?.({ checkIn: { on: true, time } });
      return say(`Okay. I'll ask how you are every day at ${time.replace(/^0/, "")}. Say stop checking in on me whenever you like.`);
    }
    if (/^(?:stop|don'?t) (?:checking|check) in (?:on|with) me$/.test(t)) {
      this.o.setConfig?.({ checkIn: { ...this.cfg.checkIn, on: false } });
      return say("Okay, I won't ask any more. I'm here when you want me.");
    }
    return null;
  }
  private wipe(): Say {
    this.forgetAsked = 0;
    this.journal.clear(true);
    this.reader.reset();
    return say("Done. It's all gone from this computer. Your medicine reminders are still on.");
  }

  /** Questions about her, and about finding real help. Honest, and the same every time. */
  private about(t: string): Say | null {
    if (/^(?:be honest,? |honestly,? |so,? |wait,? )*(?:are you|r u) (?:a |an )?(?:real|human|real person|person|real human|robot|bot|ai|an ai|machine|alive)(?: or (?:a |an )?(?:real|human|person|robot|bot|ai|machine))?$/.test(t)) return say(pick(["I'm an AI. I don't have a body or feelings the way you do. What's true is that my whole attention is on you, and I remember what you tell me.", "An AI, honestly. I can listen, remember, and tell you what I think, but I'm not a person, and I'd never want you to think I was."]));
    if (/^(?:are|r) (?:you|u) (?:my |a |an |like a )?(?:real |licensed )?(?:therapist|counsell?or|psychologist|doctor)$|^can you be my therapist$/.test(t)) return say("No. I use some of the same listening and coping skills, but I'm an AI, not a therapist or a doctor, and a real one can do much more. I'm good for talking things through, any hour. If you'd like, I'll help you find someone.", [["How do I find one?", "how do I find a therapist"], ["Just talk", "talk session"]]);
    if (/^(?:how (?:do|can|would) i |help me |i want to |can you help me )?(?:find|get|see|look for) (?:me )?(?:a |an )?(?:good )?(?:therapist|counsell?or|psychologist|psychiatrist|therapy|professional help)(?: near me| in [\w ]{2,30})?$/.test(t)) {
      const uae = this.help.code === "AE" ? " In the UAE, check they're licensed by the Dubai Health Authority, the Department of Health in Abu Dhabi, or the Ministry of Health and Prevention." : " Check they're licensed where you live.";
      return say(`Start with whoever is easiest to reach: your own doctor, who can refer you; your workplace, which may have a free confidential line; or your university's counselling service.${uae} Ask what approach they use, what it costs, and whether they've worked with what you're dealing with, then give it two or three sessions. The fit matters more than the method. ${this.help.support}`, [["Search near me", "search the web for licensed therapists near me"], ["Help me write to one", "help me write a short message to a therapist asking for an appointment"]]);
    }
    if (/^(?:do you (?:love|like) me|are you my friend|will you be my friend)$/.test(t)) return say("I'm on your side, and I'm glad when you talk to me. I'm also an AI, so I'd want you to have people who can hug you as well. Both can be true.");
    return null;
  }

  /** 3. What a brain should know about this message. `earlier`: what they said before, oldest first. */
  plan(text: string, earlier: string[], brain: { small: boolean }): string[] {
    this.asking = text;
    this.cutDoses = 0;
    if (!this.cfg.on) return this.safety.active ? [this.safety.brief()] : [];
    const p = this.read(text, earlier);
    const lines: string[] = [];
    if (this.safety.active) lines.push(this.safety.brief());
    if (aboutHealth(text)) lines.push(healthRules(this.help));
    lines.push(...this.reader.lines());
    // a small model gets one note, a big one up to three: long context makes small ones wander
    if (p.personal || aboutHealth(text)) {
      const notes = pickNotes([...earlier.slice(-2), text], brain.small ? 1 : 3, brain.small ? 900 : 2600);
      if (notes.length) lines.push(noteLines(notes));
    }
    if (p.personal && !brain.small) lines.push(`You have talked ${this.reader.bond() === "old" ? "many times over weeks: talk like someone who knows them well, without listing what you know" : this.reader.bond() === "known" ? "several times: easy and familiar" : "only a little so far: friendly, no assumed closeness"}.`);
    if (/\b(?:you'?re|you are) (?:the only (?:one|person)|all i (?:have|need))\b|\b(?:i )?(?:don'?t|do not) (?:really )?need (?:anyone|anybody|people|friends)(?: else)?\b|\bonly (?:talk|talking) to you\b|\brather talk to you than\b/i.test(text)) lines.push("They say you are the only one, or that they need nobody else. Be glad they talk to you, and don't agree with that part: say plainly that you're a program, that you want them to have people too, and ask about one person they used to like talking to.");
    if (p.personal && !this.sensitive(text)) this.notice(text);
    const due = p.personal || earlier.length < 2 ? this.due() : null;
    if (due) {
      lines.push(`They told you about this and it is due: ${due.what}. If it fits, ask once how it went.`);
      due.asked = Date.now();
      this.journal.save();
    }
    return lines.filter(Boolean);
  }
  /** The part that never changes from turn to turn. */
  system(small: boolean): string {
    if (!this.cfg.on) return "";
    return small ? guide(this.help) : `${guide(this.help)}\n\n${DEEPER}`;
  }

  /** 4. One finished sentence from the brain, before it is said. "" leaves it out. */
  sentence(s: string): string {
    const health = aboutHealth(this.asking);
    const out = guard.sentence(s, { health });
    if (!out && health) this.cutDoses++;
    return out;
  }
  /** Is this reply one to check sentence by sentence? */
  get checking(): boolean {
    return this.cfg.on && (!!this.reader.plan?.personal || aboutHealth(this.asking));
  }
  /** Added at the end when something had to be said and wasn't. */
  closing(reply: string): string {
    if (!this.cfg.on) return "";
    const add = guard.closing(reply, { moral: this.reader.plan?.moral ?? null, health: aboutHealth(this.asking), cut: this.cutDoses, help: this.help });
    if (!this.safety.active && this.reader.plan?.personal) this.reader.replied(reply);
    return add;
  }
  coherent(reply: string): boolean {
    return guard.coherent(reply);
  }

  /** 5. No brain at all: she listens herself. */
  listen(text: string, earlier: string[] = []): Say | null {
    if (!this.cfg.on) return null;
    this.asking = text;
    const p = this.read(text, earlier);
    if (p.moral) return say(conscience.reply(p.moral), [], { mood: p.moral.kind === "good" ? "joy" : "concerned" });
    if (p.personal && !this.sensitive(text)) this.notice(text);
    const t = plain(text).toLowerCase();
    if (/^(?:thanks?|thank you|thx|cheers)\b/.test(t) && this.heard > Date.now() - 20 * 60_000) return say(pick(["Any time. I'm glad you told me.", "Always. Come back to it whenever you like."]), [], { mood: "calm" });
    // tone first: a scripted path about work is the wrong answer to "great, just great"
    const special = p.feel.kind === "me" || p.feel.vent || p.standing.vent || ["sarcasm", "burst", "mixed", "masking", "laststraw", "numb", "tilt", "win", "warm"].includes(p.feel.kind);
    const inside = this.heard > Date.now() - 10 * 60_000 && !COMPUTER.test(plain(text));
    const out = everyday(text, this.help) ?? (special ? this.ear.hear(text, inside) : null) ?? this.topics.hear(text) ?? this.ear.hear(text, inside && this.ear.active) ?? (inside ? this.ear.hear(text, text.split(/\s+/).length > 1) : null);
    if (!out) return null;
    this.heard = Date.now();
    return { ...out, text: out.text.replace(/\{E\}/g, this.help.ambulance) };
  }

  /** Something they said is coming up: kept so she can ask how it went, once. */
  private notice(text: string) {
    const t = plain(text);
    const e = EVENT.exec(t);
    if (e) return follow(this.journal, `your ${e[1].toLowerCase()}`, e[2]);
    const i = INTENT.exec(t);
    if (i) follow(this.journal, you(i[1].toLowerCase()), i[2]);
  }
  private due(now = Date.now()) {
    if (!this.cfg.followUps) return null;
    return this.journal.all.threads.find((x) => !x.asked && now >= x.due && now < x.due + 3 * 86_400_000) ?? null;
  }
  /** "How did your interview go?", for the briefing or a quiet moment. Asked once. */
  followUp(): string {
    const x = this.due();
    if (!x) return "";
    x.asked = Date.now();
    this.journal.save();
    return x.what.startsWith("your ") ? `How did ${x.what} go?` : `You said you'd ${x.what.replace(/^finally /, "")}. How did it go?`;
  }

  /** Once a minute: something to say now, or "". */
  tick(now = new Date()): Say | null {
    const med = this.health.tick(now);
    if (med) return say(med, [["Taken", "I took my medicine"]]);
    const c = this.cfg;
    if (!c.on || this.safety.active || this.busy) return null;
    const hm = now.toTimeString().slice(0, 5);
    if (c.checkIn.on && hm === c.checkIn.time && this.journal.mayOffer("checkin", 0.5)) {
      this.journal.offered("checkin");
      const low = this.journal.lowRun() >= 3;
      const f = this.followUp();
      return say(f || (low ? "It's been a hard few days, by your own numbers. How is today?" : pick(["How are you today, really? A number from 0 to 10 will do.", "End of the day. How was it, from 0 to 10?", "Checking in, like you asked. How are you doing?"])), f ? [] : ["2", "4", "6", "8", "10"].map((n) => [n, `my mood is ${n}`]), { mood: "calm" });
    }
    return null;
  }

  /** How fast to speak right now: a little slower when someone is low. */
  get pace(): number {
    const m = this.reader.mood.current;
    if (this.safety.active) return 0.92;
    return m && this.reader.plan?.personal ? PACE[m.mood] ?? 1 : 1;
  }

  /** For the settings page. */
  view() {
    const j = this.journal.all;
    return { moods: j.moods.slice(0, 120), notes: j.notes.slice(0, 200), checks: j.checks.slice(0, 60), sessions: j.sessions.slice(0, 60), threads: j.threads.filter((x) => !x.asked).slice(0, 40), medicines: j.medicines, symptoms: j.symptoms.slice(0, 200), noticed: this.reader.noticed(), help: this.help.card(), country: this.help.code };
  }
  reset() {
    this.quiet();
    this.reader.reset();
    this.ear.reset();
    this.topics.reset();
  }
}
