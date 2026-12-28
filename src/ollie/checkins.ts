/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * Check-ins: two standard questionnaires, one question at a time, by voice or by tapping.
 *
 * PHQ-9 (depression) and GAD-7 (anxiety) are by Drs. Robert L. Spitzer, Janet B.W. Williams, Kurt Kroenke and
 * colleagues; free to use, no permission required. They are screening tools, not diagnoses: she says so, explains
 * the score in plain words, and points to a doctor when the score suggests it. Any answer above "not at all" on
 * the last PHQ-9 question gets an immediate safety reply. Answers stay on this computer.
 */
import type { Helplines } from "./helplines.js";
import { pick, say, type Say } from "./types.js";

export type CheckKind = "phq" | "gad";
export interface CheckResult { at: number; kind: CheckKind; score: number; band: string; last: number }

const OPTIONS: [string, string][] = [["Not at all", "not at all"], ["Several days", "several days"], ["More than half the days", "more than half the days"], ["Nearly every day", "nearly every day"]];
const STEM = "Over the last two weeks, how often have you been bothered by";

interface Form {
  name: string;
  max: number;
  ask: RegExp;
  intro: string;
  items: string[];
  band: (n: number) => string;
  advice: (n: number) => string;
  next: [string, string][];
}

const FORMS: Record<CheckKind, Form> = {
  phq: {
    name: "PHQ-9",
    max: 27,
    ask: /\b(depression (test|check|check-?in|screen\w*|quiz|questionnaire)|am i depressed|do i have depression|could i (be|have) depress\w*|test (me )?for depression|phq-?9?|mental health (check|test)|mood (questionnaire|screening))\b/i,
    intro: "This is the PHQ-9: nine short questions about the last two weeks that doctors use to check for signs of depression. It takes about two minutes. It isn't a diagnosis, and your answers stay on this computer. Ready to start?",
    items: [
      "little interest or pleasure in doing things?",
      "feeling down, depressed, or hopeless?",
      "trouble falling or staying asleep, or sleeping too much?",
      "feeling tired or having little energy?",
      "poor appetite or overeating?",
      "feeling bad about yourself, or that you are a failure, or have let yourself or your family down?",
      "trouble concentrating on things, such as reading the newspaper or watching TV?",
      "moving or speaking so slowly that other people could have noticed? Or the opposite: being so fidgety or restless that you have been moving around a lot more than usual?",
      "thoughts that you would be better off dead, or of hurting yourself in some way?",
    ],
    band: (n) => (n <= 4 ? "minimal" : n <= 9 ? "mild" : n <= 14 ? "moderate" : n <= 19 ? "moderately severe" : "severe"),
    advice: (n) =>
      n <= 4 ? "Your answers don't suggest depression right now. If something is still on your mind, I'm happy to talk about it."
      : n <= 9 ? "That suggests some low mood. Things that often help: small doses of something you used to enjoy, time with people, daylight and movement, and regular sleep. If it carries on or gets worse over the next couple of weeks, it's worth talking to a doctor."
      : n <= 14 ? "That's a level where talking to a doctor or a counsellor is a good idea. Depression is common and treatable, with talking therapies and sometimes medicine. You deserve that support."
      : "That's a high score. Please make an appointment with a doctor soon, ideally this week, and tell them what you told me. Depression at this level is very treatable, and you don't have to push through it alone.",
    next: [["Talk about it", "I want to talk about how I've been feeling"], ["Plan one small thing", "plan something nice"]],
  },
  gad: {
    name: "GAD-7",
    max: 21,
    ask: /\b(anxiety (test|check|check-?in|screen\w*|quiz|questionnaire)|do i have (an )?anxiety( disorder)?|could i have anxiety|have i got anxiety|test (me )?for anxiety|gad-?7)\b/i,
    intro: "This is the GAD-7: seven short questions about the last two weeks that doctors use to check for signs of an anxiety problem. It takes about a minute. It isn't a diagnosis, and your answers stay on this computer. Ready to start?",
    items: [
      "feeling nervous, anxious, or on edge?",
      "not being able to stop or control worrying?",
      "worrying too much about different things?",
      "trouble relaxing?",
      "being so restless that it's hard to sit still?",
      "becoming easily annoyed or irritable?",
      "feeling afraid, as if something awful might happen?",
    ],
    band: (n) => (n <= 4 ? "minimal" : n <= 9 ? "mild" : n <= 14 ? "moderate" : "severe"),
    advice: (n) =>
      n <= 4 ? "Your answers don't suggest an anxiety problem right now. If something is still on your mind, we can talk it through."
      : n <= 9 ? "That suggests some anxiety. Slow breathing, regular movement, less caffeine, and a short daily worry time often help. If it keeps up or gets worse, it's worth talking to a doctor."
      : n <= 14 ? "At this level, doctors usually suggest a proper chat about it. Anxiety is very treatable, especially with talking therapies like CBT. Please think about booking an appointment."
      : "That's a high score. Please see a doctor soon and tell them how you've been feeling. Anxiety at this level is very treatable, and you don't have to cope with it alone.",
    next: [["Talk about it", "I want to talk about my anxiety"], ["Breathe with me", "breathe with me"]],
  },
};

export function answerScore(t: string): number {
  const x = t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  if (/^(0|none|never|not at all|no|nope|not really|zero|not once)\b/.test(x)) return 0;
  if (/^(3|three|nearly every ?day|every ?(single )?day|always|all the time|almost always|daily|constantly|almost every day)\b/.test(x) || /nearly every day/.test(x)) return 3;
  if (/^(2|two|more than half|most days|most of the time|often|a lot|lots|over half)\b/.test(x) || /more than half/.test(x)) return 2;
  if (/^(1|one|several|some days|sometimes|a few|few days|a little|occasionally|once or twice|rarely|now and then|a couple)\b/.test(x) || /several days/.test(x)) return 1;
  return -1;
}

export class CheckIns {
  private run: { kind: CheckKind; answers: number[] } | null = null;
  private offered: { kind: CheckKind; at: number } | null = null;

  constructor(private help: Helplines, private o: { past: (k: CheckKind) => CheckResult | undefined; save: (r: CheckResult) => void; crisis: () => void }) {}

  get active(): boolean {
    return !!this.run;
  }
  stop() {
    this.run = this.offered = null;
  }

  handle(text: string): Say | null {
    const t = text.trim().toLowerCase().replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)/, "").replace(/[.!?]+$/, "");
    if (this.run) {
      if (/^(stop|cancel|quit|exit|never ?mind|not now|i don'?t want to|skip (it|this|the (check|test)))\b/.test(t)) {
        this.run = null;
        return say("No problem, we can stop there. Nothing's been saved. We can come back to it any time.");
      }
      if (/^(repeat|say (that|it) again|what( was that)?|pardon|sorry)\b/.test(t)) return this.question(true);
      const v = answerScore(t);
      if (v < 0) return say(`Just pick whichever is closest, there's no right or wrong answer: not at all, several days, more than half the days, or nearly every day. ${STEM} ${this.item}`, OPTIONS);
      this.run.answers.push(v);
      return this.run.answers.length >= FORMS[this.run.kind].items.length ? this.finish() : this.question();
    }
    const fresh = this.offered && Date.now() - this.offered.at < 5 * 60_000 ? this.offered.kind : null;
    if (fresh && /^(yes|yeah|yep|ok|okay|sure|ready|start|go|let'?s (go|do it)|start the check-?in)\b/.test(t)) {
      this.offered = null;
      this.run = { kind: fresh, answers: [] };
      return this.question();
    }
    if (fresh && /^(no|nah|not now|not yet|later)\b/.test(t)) {
      this.offered = null;
      return say("That's fine. It's there whenever you want it.");
    }
    const kind = FORMS.gad.ask.test(t) ? "gad" : FORMS.phq.ask.test(t) ? "phq" : null;
    return kind ? this.offer(kind) : null;
  }

  offer(kind: CheckKind): Say {
    this.offered = { kind, at: Date.now() };
    return say(FORMS[kind].intro, [["Start", "start the check-in"], ["Not now", "not now"]]);
  }

  private get item(): string {
    const r = this.run!;
    return FORMS[r.kind].items[r.answers.length];
  }
  private question(again = false): Say {
    const r = this.run!;
    const left = FORMS[r.kind].items.length - r.answers.length;
    const lead = again || !r.answers.length ? "" : left === 1 ? "Last one. " : left === 2 ? "Two more. " : `${pick(["Next one.", "Okay.", "Thanks.", "Got it.", "Thank you."])} `;
    return say(`${lead}${STEM} ${this.item}`, OPTIONS);
  }

  private finish(): Say {
    const { kind, answers } = this.run!;
    const f = FORMS[kind];
    this.run = null;
    const score = answers.reduce((a, b) => a + b, 0);
    const last = kind === "phq" ? answers[8] : 0;
    const before = this.o.past(kind);
    const result: CheckResult = { at: Date.now(), kind, score, band: f.band(score), last };
    this.o.save(result);
    const cmp = before ? ` Last time, on ${new Date(before.at).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, it was ${before.score}.` : "";
    const lead = `Thank you for answering all of those honestly. Your score is ${score} out of ${f.max}, which is in the ${result.band} range on this questionnaire.${cmp} It's a screening tool, not a diagnosis; only a doctor or a mental health professional can tell you what's really going on.`;
    const next = `${f.advice(score)}${this.help.young && score >= 5 ? " Please also tell a parent, a teacher or a school counsellor you trust; they can help you get support." : ""}`;
    if (last > 0) {
      this.o.crisis();
      return say(
        `Before anything else: you said you've had thoughts that you'd be better off dead or of hurting yourself. I'm really glad you were honest about that, and I'm here with you. ${this.help.support} If you feel you might act on these thoughts, call ${this.help.emergency} now or go to the nearest emergency department. Are you safe right now?\n\n${lead}\n\n${next}`,
        [["I'm safe for now", "I'm safe for now"], ["I'm not safe", "I'm not safe, I might hurt myself"], ["Show the numbers", "show me the help numbers"]],
        { safety: true, card: true, mood: "concerned" },
      );
    }
    return say(`${lead}\n\n${next}`, score >= 5 ? [...f.next, ["How do I find a therapist?", "how do I find a therapist"]] : [["Thanks", "thanks"]], { mood: score >= 10 ? "concerned" : "calm" });
  }
}
