/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * A talk session: how are you, 0 to 10; what's on your mind; a few real questions; a check that she understood;
 * one thing to take with you; how are you now. A short note stays in the journal, and next time she asks how the
 * thing you took with you has been going. With a brain connected, the brain does the listening in the middle, inside
 * this frame; with none, she does it herself. She is not a therapist and says so the first time.
 */
import { QBANK } from "./listen-data.js";
import { feelingOf, Listener, themeOf } from "./listen.js";
import type { Helplines } from "./helplines.js";
import type { Journal } from "./journal.js";
import { cap, clip, pick, say, type Say } from "./types.js";

const NUMS: [string, string][] = Array.from({ length: 11 }, (_, i) => [String(i), String(i)]);
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export function numberIn(t: string): number | null {
  const m = /\b(10|[0-9])\b/.exec(t);
  if (m) return Number(m[1]);
  if (t.split(/\s+/).length > 6) return null;
  const w = WORDS.findIndex((x) => new RegExp(`\\b${x}\\b`, "i").test(t));
  return w >= 0 ? w : null;
}
const END = /^(end|stop|finish)( the| this| our)?( session| talk)?$|^(i'?m done|that'?s all|that'?s enough|let'?s stop)( for (now|today))?$/;
const START = /\b(talk session|start a (talk )?session|talk (it|things) through( with you)?|need (someone |somebody )?to talk( to)?|(can|could) we (just )?talk( for a (bit|while|minute))?|i (want|need) to (talk|open up)( to (you|someone))?( about (something|how i('ve been)? feel(ing)?))?|(need|want|get) (some )?(therapy|counsell?ing)|personal session)\b/;
const TAKE: Record<string, string[]> = {
  anxious: ["Worries aren't facts", "One breath at a time", "Plan, then rest"],
  overwhelmed: ["One small step today", "It's okay to say no", "Rest is allowed"],
  sad: ["Be gentle with myself", "Reach out to someone", "This feeling will pass"],
  angry: ["Pause before reacting", "Say what I need, calmly", "Let it cool first"],
  ashamed: ["Talk to myself like a friend", "Mistakes are human", "Put one thing right"],
  confused: ["I don't have to decide today", "Trust what matters to me", "Try the smallest option"],
  good: ["Notice the good", "Do more of what helps"],
};
const FEELWORD: Record<string, string> = { anxious: "anxious", overwhelmed: "overwhelmed", sad: "sad", angry: "frustrated", ashamed: "hard on yourself", confused: "stuck", good: "good" };

type Stage = "follow" | "before" | "explore" | "confirm" | "take" | "after";

export class TalkSession {
  private s: { stage: Stage; before: number; topic: string; feelings: string[]; turns: number; max: number; take: string; at: number } | null = null;
  private ear = new Listener();
  constructor(private journal: Journal, private help: Helplines, private name: () => string = () => "") {}

  get active(): boolean {
    return !!this.s && Date.now() - this.s.at < 45 * 60_000;
  }
  stop() {
    this.s = null;
  }
  static asked(text: string): boolean {
    const t = text.toLowerCase().replace(/’/g, "'").replace(/[.!?]+$/, "").trim();
    return START.test(t) && t.split(/\s+/).length <= 14 && !/\b(to|with|about) (my |the |a )?(boss|manager|client|team|doctor|landlord|bank|support|mum|mom|dad|wife|husband)\b/.test(t);
  }

  start(): Say {
    const last = this.journal.all.sessions[0];
    const recent = last && Date.now() - last.at < 21 * 86_400_000 ? last : null;
    this.ear.reset();
    this.s = { stage: recent?.take ? "follow" : "before", before: -1, topic: "", feelings: [], turns: 0, max: 4, take: "", at: Date.now() };
    const n = this.name();
    const open = pick([`I'm glad you came to talk${n ? `, ${n}` : ""}.`, `Let's slow things down together${n ? `, ${n}` : ""}.`]);
    const first = this.journal.all.sessions.length ? "" : " Just so you know, I'm a companion, not a therapist, and what we say here stays on this computer unless your brain in Settings is an online one.";
    const settle = " One slow breath first. In... and a long breath out.";
    if (recent?.take) return say(`${open}${first}${settle}\n\nLast time you wanted to hold on to this: ${clip(recent.take, 90)}. How has that been going?`, [["Better", "it's been a bit better"], ["About the same", "about the same"], ["Harder", "it's been harder"], ["Something new", "there's something new on my mind"]], { mood: "calm" });
    return say(`${open}${first}${settle}\n\nHow are you feeling right now, from 0 to 10? 0 is really low, 10 is wonderful.`, NUMS, { mood: "calm" });
  }

  private get main(): string {
    const n = new Map<string, number>();
    for (const f of this.s?.feelings ?? []) n.set(f, (n.get(f) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  }

  /** `brain`: a model is there to do the listening; it gets an instruction instead of a script. */
  answer(text: string, brain: boolean): Say | null {
    if (!this.active || !this.s) return null;
    const s = this.s;
    s.at = Date.now();
    const t = text.toLowerCase().replace(/’/g, "'").replace(/^(?:(?:hey |ok )?ada[,\s]+)/, "").replace(/[.!?]+$/, "").trim();
    if (END.test(t)) {
      if (s.turns >= 2 && s.stage !== "after") {
        s.stage = "after";
        return say("Of course, we can stop here. Before you go, how are you feeling now, from 0 to 10?", NUMS, { mood: "calm" });
      }
      this.s = null;
      return say("Of course. I'm here any time you want to talk again.", [], { mood: "calm" });
    }
    const f = feelingOf(text);
    switch (s.stage) {
      case "follow": {
        const lead = /better/.test(t) ? "I'm glad. Small shifts count." : /harder|worse/.test(t) ? "I'm sorry it's been harder. Thank you for telling me straight." : /same/.test(t) ? "Okay. Some things take time to move." : "Thank you for catching me up.";
        if (text.length > 30 && f) s.feelings.push(f);
        s.stage = "before";
        return say(`${lead} How are you feeling right now, from 0 to 10?`, NUMS, { mood: "calm" });
      }
      case "before": {
        const n = numberIn(t);
        if (n === null && text.length > 20) {
          s.stage = "explore";
          return this.explore(text, brain);
        }
        if (n === null) return say("Just a number from 0 to 10 is fine. There's no wrong answer.", NUMS);
        s.before = n;
        s.stage = "explore";
        const lead = n <= 3 ? `A ${n}. Thank you for being honest, that sounds like a hard place to be.` : n <= 6 ? `A ${n}. Somewhere in the middle.` : `A ${n}. I'm glad there's some light today.`;
        return say(`${lead} What's on your mind? Take your time, there's no wrong place to start.`, [["Work or study", "work"], ["A relationship", "a relationship"], ["Family", "my family"], ["How I feel about myself", "how I feel about myself"], ["Not sure", "I'm not sure"]], { mood: "calm" });
      }
      case "explore":
        return this.explore(text, brain);
      case "confirm":
        if (/keep talking|more to say|there'?s more/.test(t)) {
          s.stage = "explore";
          s.max = s.turns + 2;
          return say("Of course. I'm right here. Go on.", [], { mood: "calm" });
        }
        if (/^(no|nope|not really|not quite|not exactly|wrong)\b/.test(t)) {
          s.stage = "explore";
          s.max = s.turns + 1;
          return say("Thank you for correcting me. I want to get it right. What did I miss?", [], { mood: "calm" });
        }
        s.stage = "take";
        return say("Thank you for trusting me with that. Before we wrap up: what's one small thing you'd like to take with you from today? A thought, a tiny step, or something to try. Pick one, or say your own.", (TAKE[this.main] ?? ["Be gentle with myself", "One small step today", "Talk to someone I trust"]).map((x) => [x, x]), { mood: "calm" });
      case "take":
        if (t.length < 5 || /^(yes|no|yeah|ok|okay|i don'?t know|not sure|dunno)\b/.test(t)) return say("Pick one of these, or say a few words of your own. It's just for you.", (TAKE[this.main] ?? ["Be gentle with myself", "One small step today"]).map((x) => [x, x]));
        s.take = clip(text, 280);
        s.stage = "after";
        return say(`${cap(clip(text, 140))}. That's a good one to hold on to. I'll remember it for next time. Last check: how are you feeling now, from 0 to 10?`, NUMS, { mood: "calm" });
      case "after": {
        const n = numberIn(t);
        if (n === null) return say("Just a number from 0 to 10.", NUMS);
        return this.close(n);
      }
    }
  }

  private explore(text: string, brain: boolean): Say {
    const s = this.s!;
    s.turns++;
    const f = feelingOf(text);
    if (f) s.feelings.push(f);
    if (!s.topic && text.length > 14) s.topic = clip(text, 200);
    const last = s.turns >= s.max;
    if (last) s.stage = "confirm";
    if (brain)
      return {
        text: "",
        pass: last
          ? "TALK SESSION, checking you understood. In two or three plain sentences and your own words, say what you've understood: what is happening, how it has left them feeling, and what seems to matter most to them underneath it. Don't repeat their sentences back. No advice yet. End by asking if you got that right."
          : `TALK SESSION, listening (message ${s.turns} of about ${s.max}). Show in one line that you understood, add one thing you notice that they haven't said (a link, a pattern, the need underneath), then ask one open question that goes deeper. No advice, no techniques, no summary yet. Three short sentences at most.`,
      };
    if (last) {
      const th = themeOf(s.topic);
      const word = FEELWORD[this.main];
      return say(`Let me check I've understood. It sounds like things have been hard ${th ? `around ${({ work: "work", study: "your studies", family: "family", partner: "your relationship", friends: "friendships", money: "money", sleep: "sleep", phone: "screen time", body: "looking after yourself", health: "your health", move: "the move" } as Record<string, string>)[th.k] ?? "this"}` : "lately"}${word && word !== "good" ? `, and it's left you feeling ${word}` : ""}. Did I get that right?`, [["Yes, that's it", "yes"], ["Not quite", "not quite"], ["Keep talking", "I want to keep talking"]], { mood: "calm" });
    }
    const heard = this.ear.hear(text, true);
    if (heard) return { ...heard, choices: undefined };
    return say(`I'm with you. ${pick(QBANK[f ?? ""] ?? QBANK.general)}`, [], { mood: "calm" });
  }

  private close(n: number): Say {
    const s = this.s!;
    this.s = null;
    const feeling = this.feelingName(s.feelings);
    this.journal.session({ at: Date.now(), before: s.before, after: n, topic: s.topic, feeling, take: s.take });
    this.journal.mood(n);
    this.journal.note("Talk session", `About: ${s.topic || "-"}\nFeeling: ${feeling || "-"}\nTo hold on to: ${s.take || "-"}\nMood: ${s.before >= 0 ? s.before : "?"} to ${n} out of 10`);
    const change = s.before < 0 ? "" : n > s.before ? ` You came in at ${s.before} and you're leaving at ${n}. That shift matters.` : n === s.before ? ` You're at the same ${n} as when we started, and that's okay. Talking doesn't always change the number straight away.` : " It sounds like this stirred things up a little, which can happen when we talk about real things.";
    const low = n <= 3 ? ` If you've been this low for a while, please talk to someone you trust, a doctor or a counsellor. ${this.help.support}` : "";
    return say(`Thank you for spending this time with me.${change} I've kept a short note in your journal.${low}`, n >= 6 ? [["Three good things", "three good things"]] : [["Breathe with me", "breathe with me"], ["Self-compassion", "self-compassion break"], ["Keep talking", "talk session"]], { mood: n >= 6 ? "joy" : "calm" });
  }
  private feelingName(list: string[]): string {
    const n = new Map<string, number>();
    for (const f of list) n.set(f, (n.get(f) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
    return top ? FEELWORD[top] ?? top : "";
  }
}
