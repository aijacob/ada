/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * Exercises, one step at a time, by voice: breathing, grounding, a thought check from CBT, the STOP skill from DBT,
 * leaves on a stream from ACT, muscle relaxation, a body scan, a self-compassion break, problem solving, planning
 * something nice, values, a worry jar, three good things. Self-help in the spirit of WHO's "Doing What Matters in
 * Times of Stress" and NHS Every Mind Matters. It isn't therapy and she doesn't call it that.
 */
import type { Journal } from "./journal.js";
import { cap, clip, pick, say, type Beat, type Say } from "./types.js";

interface Flow {
  /** what starts it */
  ask: RegExp;
  title: string;
  steps: (string | ((a: string[]) => string))[];
  options?: ([string, string][] | null)[];
  end: (a: string[], j: Journal) => Say;
}

const chips = (xs: string[]): [string, string][] => xs.map((x) => [x, x]);
const num = (s: string | undefined) => /\b(10|\d)\b/.exec(String(s ?? ""))?.[1] ?? "";
const NUMBERS = chips(["0", "2", "4", "6", "8", "10"]);

const FLOWS: Record<string, Flow> = {
  grounding: {
    ask: /\b(grounding|5[- ]?4[- ]?3[- ]?2[- ]?1|five four three two one|ground me|help me feel (real|present))\b/,
    title: "Grounding",
    steps: [
      "Let's come back to right here. Look around and name five things you can see. Say them out loud, or just notice them and say done.",
      "Lovely. Now four things you can feel: your feet on the floor, your clothes, the air on your skin.",
      "Now three things you can hear, near or far.",
      "Two things you can smell. If nothing comes, name two smells you like.",
      "And one thing you can taste, or one thing you're glad about right now.",
    ],
    end: () => say("You did it. You brought your attention back to the present. How do you feel now?", [["Calmer", "I feel calmer"], ["About the same", "about the same"], ["Breathe too", "breathe with me"]]),
  },
  gratitude: {
    ask: /\b(three good things|gratitude( journal| exercise)?|good things (today|exercise))\b/,
    title: "Three good things",
    steps: ["Let's find three good things from today. They can be tiny. What's the first one?", "Nice. What's a second?", "And one more. Anything at all."],
    end: (a, j) => {
      const list = a.filter(Boolean);
      if (list.length) j.note("Three good things", list.map((x, i) => `${i + 1}. ${x}`).join("\n"));
      return say(`${list.length ? "I've kept those in your journal, for a harder day." : "That's all right. Some days it's hard to see them."} Noticing the good parts is a habit, and it gets easier.`, [], { mood: "joy" });
    },
  },
  compassion: {
    ask: /\b(self[- ]?compassion( break)?|be kind(er)? to myself|kind to myself|self kindness)\b/,
    title: "Self-compassion break",
    steps: [
      "Let's take a self-compassion break. Put a hand on your chest if you like. First, say to yourself: this is a hard moment. Say done when you have.",
      "Now remind yourself: hard moments are part of being human. Other people feel this too.",
      "Last part. If a good friend were in your place, what would you say to them? Say it out loud, or in your head.",
    ],
    end: (a) => say(`${a[2] && a[2].length > 8 ? "Those are good words. Now they're yours too." : "Now give yourself the same words."} You deserve the care you'd give a friend.`, [["Breathe with me", "breathe with me"]]),
  },
  thought: {
    ask: /\b(thought check|check (a|my|this) thought|thought record|challenge (a|my|this) thought|reframe (a|my|this) thought)\b/,
    title: "Thought check",
    steps: [
      "Let's check a thought. It's a skill from CBT that helps untangle a worrying one. First: what happened? Just the facts, in a sentence.",
      "What went through your mind? Say the thought exactly as it sounded in your head.",
      "What feeling came with it, and how strong is it from 0 to 10?",
      "Now a fair detective's question. What evidence supports that thought?",
      "And what doesn't fit it? Anything that shows it might not be the whole story.",
      "If a good friend had this thought, what fairer one would you offer them?",
      "Last one. With that fairer thought in mind, how strong is the feeling now, from 0 to 10?",
    ],
    options: [null, null, null, null, null, null, NUMBERS],
    end: (a, j) => {
      const [b, n] = [num(a[2]), num(a[6])];
      j.note("Thought check", `What happened: ${a[0]}\nThe thought: ${a[1]}\nThe feeling: ${a[2]}\nFor it: ${a[3]}\nAgainst it: ${a[4]}\nA fairer thought: ${a[5]}\nThe feeling after: ${a[6]}`);
      const change = b && n ? (Number(n) < Number(b) ? ` The feeling went from ${b} to ${n}.` : " Even if the feeling hasn't shifted yet, this gets easier each time.") : "";
      return say(`Good work. Your fairer thought: ${clip(a[5] || "the one you just found", 160)}.${change} It's in your journal if you want it again.`, [["Breathe with me", "breathe with me"]]);
    },
  },
  problem: {
    ask: /\b(problem solving|solve a problem|help me (think|work) (it|this) (through|out)|think it through|help me decide|pros and cons)\b/,
    title: "Problem solving",
    steps: [
      "Let's take it step by step. In one sentence, what's the problem?",
      "What could you do about it? Say as many options as you can, even silly ones, one after another.",
      (a) => {
        const o = options(a[1]);
        return o.length > 1 ? `Good. ${o.map((x, i) => `${["One", "Two", "Three", "Four", "Five"][i]}, ${x}`).join(". ")}. Which feels most doable right now?` : "Good. What's good about that one, and what's the catch?";
      },
      "What's the very first small step? Something you could do in ten minutes.",
      "And when will you do it?",
    ],
    end: (a, j) => {
      j.note("A plan", `Problem: ${a[0]}\nOptions: ${a[1]}\nChosen: ${a[2]}\nFirst step: ${a[3]}\nWhen: ${a[4]}`);
      follow(j, a[3], a[4]);
      return say(`That's a plan. First step: ${clip(a[3] || "the small one", 140)}${a[4] ? `, ${clip(a[4], 40).toLowerCase()}` : ""}. I'll ask you how it went.`);
    },
  },
  plan: {
    ask: /\b(plan (something nice|an activity|a nice thing|something fun)|behavioural activation|give me something to look forward to)\b/,
    title: "Plan something nice",
    steps: ["Small things you enjoy lift your mood, and the doing often has to come before the feeling. What's something that usually makes you feel good?", (a) => `${cap(clip(a[0], 50))}. When could you do it?`],
    options: [chips(["A short walk", "Call a friend", "Listen to music", "Cook something", "Read a chapter", "Sit in the sun"]), chips(["Today", "Tomorrow", "This weekend"])],
    end: (a, j) => {
      follow(j, a[0], a[1]);
      return say(`It's a date: ${clip(a[0], 80).toLowerCase()}, ${clip(a[1] || "soon", 30).toLowerCase()}. I'll ask you how it was.`, [], { mood: "joy" });
    },
  },
  values: {
    ask: /\b(my values|values exercise|what matters (most )?to me)\b/,
    title: "What matters",
    steps: ["Values are a compass: they point to what matters most. Which one feels most important to you now?", (a) => `${cap(clip(a[0], 40))}. What's one small thing you could do this week that fits it?`],
    options: [chips(["Family", "Friendship", "Health", "Kindness", "Learning", "Creativity", "Calm", "Faith", "Growth"]), null],
    end: (a, j) => {
      follow(j, a[1], "this week");
      return say(`${cap(clip(a[0], 30))}, through ${clip(a[1] || "one small thing", 120).toLowerCase()}. That's a good way to spend a week. I'll ask you about it.`);
    },
  },
  worry: {
    ask: /\b(worry (jar|box|time)|park (a|my|this) worry|put (a|my|this) worry down)\b/,
    title: "Worry jar",
    steps: ["This is the worry jar. Say the worry, as short or as long as you like. I won't keep it.", "Thank you for putting that into words. Is it something you can do something about today?", (a) => (/^(y|yes|yeah|maybe|sure|i can|probably)/i.test(a[1]) ? "Good. What's one tiny first step?" : "")],
    options: [null, [["Yes, maybe", "yes"], ["Not really", "no"]], null],
    end: (a, j) => {
      if (!a[2]) return say("Then let's set it down for now. It'll still be there if you want it later, and it can wait. Right now you're allowed to rest.", [["Breathe with me", "breathe with me"], ["Leaves on a stream", "leaves on a stream"]]);
      follow(j, a[2], "today");
      return say(`That's a solid step: ${clip(a[2], 140)}. Do that, and let the rest wait.`);
    },
  },
};

/** Timed ones: she talks, waits, and goes on. */
const GUIDED: Record<string, { ask: RegExp; title: string; beats: Beat[]; then: string }> = {
  pmr: {
    ask: /\b(muscle relax\w*|progressive muscle|relax my (body|muscles)|tense and release)\b/,
    title: "Muscle relaxation",
    beats: [
      { text: "Get comfortable. We'll tense each part for five seconds, then let go for ten. Skip anything that hurts.", wait: 4 },
      { text: "Hands. Make tight fists... hold... and let go.", wait: 12 },
      { text: "Arms. Bend your elbows and tense... and let them go heavy.", wait: 12 },
      { text: "Shoulders. Lift them up to your ears... hold... and drop them.", wait: 12 },
      { text: "Face. Scrunch it up tight... and soften. Unclench your jaw.", wait: 12 },
      { text: "Stomach. Tighten... and release.", wait: 12 },
      { text: "Legs and feet. Point your toes, tense your legs... and let everything go.", wait: 12 },
    ],
    then: "Notice how heavy and loose your body feels. That's you, not me. How are you now?",
  },
  scan: {
    ask: /\bbody scan\b/,
    title: "Body scan",
    beats: [
      { text: "Close your eyes if you like. We'll move slowly through the body, just noticing, not changing anything.", wait: 5 },
      { text: "Your feet. Warm or cool? Heavy or light?", wait: 11 },
      { text: "Up to your legs and hips. Let them sink into whatever is holding you.", wait: 11 },
      { text: "Your belly, rising and falling with each breath.", wait: 11 },
      { text: "Your shoulders, arms and hands. If there's tension, breathe into it.", wait: 11 },
      { text: "Your neck, your face, the top of your head. Soften your forehead.", wait: 11 },
    ],
    then: "Welcome back. How do you feel?",
  },
  stop: {
    ask: /\b(the stop skill|stop skill|i'?m about to (lose it|explode|snap)|help me calm down)\b/,
    title: "The STOP skill",
    beats: [
      { text: "Stop. Freeze for a moment. Don't react yet.", wait: 5 },
      { text: "Take a breath. One slow breath in... and a long breath out.", wait: 8 },
      { text: "Observe. What are you feeling in your body? What's happening around you? Just notice.", wait: 10 },
      { text: "Proceed. What would the calm, wise version of you do next?", wait: 7 },
    ],
    then: "You just put a gap between the feeling and the reaction. Want to tell me what happened?",
  },
  safe: {
    ask: /\b(safe place|happy place|calm place)( exercise| visuali[sz]ation)?\b/,
    title: "A safe place",
    beats: [
      { text: "Close your eyes and picture somewhere you feel completely calm. Real or imagined.", wait: 8 },
      { text: "What can you see there? Notice the colours and the light.", wait: 10 },
      { text: "What can you hear? Waves, wind, birds, or quiet.", wait: 10 },
      { text: "What does the air feel like on your skin?", wait: 10 },
      { text: "Give the place a name, so you can go back whenever you need it.", wait: 7 },
    ],
    then: "It's always there, a few breaths away. How are you now?",
  },
  leaves: {
    ask: /\bleaves on a (stream|river)\b|\blet (my )?thoughts (go|float|pass)\b/,
    title: "Leaves on a stream",
    beats: [
      { text: "Imagine sitting by a gentle stream, with leaves floating past.", wait: 6 },
      { text: "Each time a thought pops up, put it on a leaf and watch it float away. Don't push it. Just let it drift.", wait: 15 },
      { text: "If you get caught up in one, that's okay. Notice it, and put it on the next leaf.", wait: 15 },
      { text: "Thoughts come and go. You're the one watching them.", wait: 14 },
    ],
    then: "You don't have to hold on to every one. How are you now?",
  },
  wind: {
    ask: /\b(sleep wind[- ]?down|wind(ing)? down (for|before) (bed|sleep)|help me (fall a?sleep|sleep|get to sleep)|bedtime routine)\b/,
    title: "Sleep wind-down",
    beats: [
      { text: "Let's get you ready for sleep. Dim the lights if you can, and put the phone out of reach.", wait: 7 },
      { text: "Lie down and let your body be heavy. The bed is doing the work now.", wait: 9 },
      { text: "Breathe in gently... and out for longer than you breathed in.", wait: 10 },
      { text: "Anything still on your mind can wait until morning. If it's important, tell me and I'll hold it until then.", wait: 9 },
      { text: "Let your jaw go loose, then your shoulders, then your hands.", wait: 11 },
      { text: "Nothing left to do today. You did enough.", wait: 6 },
    ],
    then: "Good night. If you're still awake in twenty minutes, get up and sit somewhere dim until you feel sleepy. It works better than trying.",
  },
};

/** Breathing patterns, in seconds. Longer out than in tells the body it's safe to slow down. */
const BREATHS = [
  { re: /\b(box|square|four four four four|4[- ]4[- ]4[- ]4)\b/, name: "Box breathing", in: 4, hold: 4, out: 4, rest: 4 },
  { re: /\b(4[- ]?7[- ]?8|four seven eight|for sleep)\b/, name: "4-7-8", in: 4, hold: 7, out: 8, rest: 0 },
  { re: /./, name: "Slow breathing", in: 4, hold: 0, out: 6, rest: 0 },
];
const BREATHE = /\b(breath(e|ing) with me|guided breath\w*|breathing (exercise|break|session)|help me breathe|let'?s breathe|box breathing|(slow|deep|calm) breath(s|ing)?( with me| exercise)?|4[- ]?7[- ]?8( breathing)?|do (a|some) breathing)\b/;

export function breathe(text: string, seconds = 60): Say {
  const p = BREATHS.find((b) => b.re.test(text))!;
  const m = /\b(\d{1,2}|one|two|three|four|five|ten) min/.exec(text);
  const mins = m ? ({ one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }[m[1]] ?? Number(m[1])) : 0;
  return say("Okay. Shoulders down, jaw loose. Follow the light: in as it grows, out as it shrinks. If you feel light-headed, just breathe normally.", [["Stop", "stop"]], {
    breathe: { name: p.name, in: p.in, hold: p.hold, out: p.out, rest: p.rest, seconds: Math.min(600, mins ? mins * 60 : seconds) },
    then: say(pick(["Nicely done. How does that feel?", "There. How are you now?", "Good. Notice your shoulders. How do you feel?"]), [["Calmer", "I feel calmer"], ["Again", "breathe with me"], ["About the same", "about the same"]]),
  });
}

/** Everything there is, for "what exercises do you know?" */
export const TOOLKIT: [string, string][] = [["Breathe with me", "breathe with me"], ...Object.values(FLOWS).map((f): [string, string] => [f.title, f.title.toLowerCase()]), ...Object.values(GUIDED).map((g): [string, string] => [g.title, g.title.toLowerCase()])];

function options(s: string): string[] {
  return String(s ?? "").split(/,|;|\bor\b|\band then\b|\n|\. /).map((x) => clip(x.trim().replace(/^(i could|maybe|perhaps|i can|to)\s+/i, ""), 60)).filter((x) => x.length > 2).slice(0, 5);
}

/** Something they said they would do: she asks about it once, when it's due. */
export function follow(j: Journal, what: string, when: string, now = new Date()) {
  const w = clip(what, 120);
  if (!w || w.length < 4) return;
  j.all.threads = [{ at: Date.now(), what: w, due: dueFrom(when, now) }, ...j.all.threads].slice(0, 100);
  j.save();
}

export function dueFrom(when: string, now = new Date()): number {
  const t = String(when ?? "").toLowerCase();
  const d = new Date(now);
  const at = (days: number, hour = 19) => {
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  if (/\btomorrow\b/.test(t)) return at(1);
  if (/\bweekend\b/.test(t)) return at((7 - d.getDay()) % 7 || 7, 18);
  const day = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].findIndex((x) => t.includes(x));
  if (day >= 0) return at((day - d.getDay() + 7) % 7 || 7);
  if (/\bnext week\b/.test(t)) return at(8);
  if (/\b(this|in a) week\b/.test(t)) return at(5);
  if (/\bnext month\b|\bin a month\b/.test(t)) return at(31);
  if (/\b(today|tonight|now|this (morning|afternoon|evening))\b/.test(t)) return at(d.getHours() >= 18 ? 1 : 0, d.getHours() >= 18 ? 10 : 21);
  return at(2);
}

const strip = (s: string) => s.trim().toLowerCase().replace(/’/g, "'").replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)/, "").replace(/^(?:please |can you |can we |could you |could we |let'?s (?:do|try) (?:a |the |some )?|i(?:'d| would) like (?:to do )?(?:a |the |some )?|i want (?:to do )?(?:a |the |some )?|start (?:a |the )?|do (?:a |the |some )?)+/, "").replace(/[.!?]+$/, "");

export class Exercises {
  private flow: { key: string; answers: string[] } | null = null;
  constructor(private journal: Journal) {}

  get active(): boolean {
    return !!this.flow;
  }
  stop() {
    this.flow = null;
  }

  /** A clear request for one of them. */
  start(text: string): Say | null {
    const t = strip(text);
    // a long message that happens to mention one is a conversation, not a request
    if (t.split(/\s+/).length > 12) return null;
    if (/^(what|which) (exercises|techniques|tools|calming exercises) (do you (know|have)|are there|can we do)|^(wellness |coping |calm(ing)? )?(toolkit|tool ?box|exercises)$/.test(t))
      return say("I can guide a slow breath, grounding, muscle relaxation, a body scan, a safe place, leaves on a stream or a sleep wind-down. We can also check a thought, solve a problem, plan something nice, or find three good things. Which sounds right?", TOOLKIT.slice(0, 8));
    if (BREATHE.test(t) && !/\b(can'?t|cannot|trouble|hard to|not) breath/.test(t)) return breathe(t);
    for (const g of Object.values(GUIDED)) if (g.ask.test(t) || t === g.title.toLowerCase()) return say(`${g.title}. Say stop whenever you want.`, [["Stop", "stop"]], { beats: g.beats, then: say(g.then, [["Better", "I feel calmer"], ["About the same", "about the same"]]) });
    for (const [key, f] of Object.entries(FLOWS)) if (f.ask.test(t) || t === f.title.toLowerCase()) return this.begin(key);
    return null;
  }

  begin(key: string): Say {
    const f = FLOWS[key];
    this.flow = { key, answers: [] };
    return say(f.steps[0] as string, f.options?.[0] ?? [["Stop", "stop"]]);
  }

  /** The answer to the step she's on. */
  answer(text: string): Say | null {
    if (!this.flow) return null;
    const f = FLOWS[this.flow.key];
    const t = strip(text);
    if (/^(stop|cancel|quit|exit|never ?mind|enough|end( it)?|stop (the )?exercise|leave it|not now)$/.test(t)) {
      this.flow = null;
      return say(pick(["Okay, we'll leave it there.", "That's fine. We can stop any time."]));
    }
    if (/^(repeat|say (that|it) again|what was that|pardon)$/.test(t)) {
      const s = f.steps[this.flow.answers.length];
      return say(typeof s === "string" ? s : s(this.flow.answers), f.options?.[this.flow.answers.length] ?? undefined);
    }
    this.flow.answers.push(/^(done|next|ok|okay|skip|yes done|got it|ready)$/.test(t) ? "" : text.trim());
    const i = this.flow.answers.length;
    const s = f.steps[i];
    const line = s === undefined ? "" : typeof s === "string" ? s : s(this.flow.answers);
    if (!line) {
      const a = this.flow.answers;
      this.flow = null;
      return f.end(a, this.journal);
    }
    return say(line, f.options?.[i] ?? undefined);
  }
}
