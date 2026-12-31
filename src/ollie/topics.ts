/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/** Following one subject over a few messages, when there is no brain to do it: see topics-data.ts. */
import * as feel from "./feel.js";
import { TOPICS, type Topic } from "./topics-data.js";
import { pick, say, type Say } from "./types.js";

const YES = /^(yes|yeah|yep|yup|sure|ok|okay|please|go on|go ahead|tell me|share it|yes please|sounds good|why not|alright|i'?d like that|that would help|please do)\b[\s,.!]*(please|then|go on|thanks|thank you|do)?[\s,.!]*$/i;
const NO = /^(no|nah|nope|not really|just listen|i just want to (talk|vent)|maybe later|not now|not yet|no thanks)\b[\s,.!]*(thanks|thank you|please|right now|for now)?[\s,.!]*$/i;
const WANTS = /\b(any (tips|advice|ideas)|what (should|can|do|would) (i|you) do|how do i (deal|cope|fix|handle|stop)|help me)\b/;

export class Topics {
  private cur: { id: string; step: number; at: number } | null = null;
  constructor(private young: () => boolean = () => false) {}

  static find(text: string): Topic | null {
    const t = feel.plain(text);
    return TOPICS.find((x) => x.re.test(t)) ?? null;
  }
  reset() {
    this.cur = null;
  }
  private get live(): Topic | null {
    return this.cur && Date.now() - this.cur.at < 15 * 60_000 ? TOPICS.find((x) => x.id === this.cur!.id) ?? null : null;
  }

  hear(text: string): Say | null {
    const t = feel.plain(text);
    const live = this.live;
    if (live && this.cur!.step >= 1 && this.cur!.step < 4 && WANTS.test(t)) return this.tip(live);
    const found = Topics.find(text);
    if (found && found.id !== live?.id) {
      this.cur = { id: found.id, step: 1, at: Date.now() };
      // don't ask when it is if they just said
      const said = /\b(today|tonight|tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)day|next week|weekend)\b/.test(t);
      return this.out(pick(said ? found.open.filter((o) => !/When is it\?/.test(o.join(" "))) : found.open), found);
    }
    if (!live || !this.cur) return null;
    this.cur.at = Date.now();
    if (this.cur.step === 1) {
      this.cur.step = 2;
      return this.out(pick(live.more), live);
    }
    if (this.cur.step === 2) {
      this.cur.step = 3;
      return this.out([pick(["Thank you for telling me all this.", "That helps me understand."]), live.offer], live, [["Yes, share it", "yes please"], ["Just listen", "just listen"]]);
    }
    if (this.cur.step === 3) {
      if (YES.test(t)) return this.tip(live);
      this.cur = null;
      return NO.test(t) ? say("Of course. No advice, just me listening. Go on, whenever you're ready.", [], { mood: "calm" }) : null;
    }
    this.cur = null;
    return say(`${pick(["That sounds like a good place to start.", "I like that. Small steps count."])} How are you feeling now, compared to when we started?`, [], { mood: "calm" });
  }

  private tip(x: Topic): Say {
    this.cur = { id: x.id, step: 4, at: Date.now() };
    return this.out([...x.tip, x.step], x, x.next ? [[x.next[0], x.next[1]]] : undefined);
  }
  private out(parts: string[], x: Topic, choices?: [string, string][]): Say {
    const adult = this.young() ? "a parent, a teacher or another adult you trust" : "someone you trust";
    const text = parts.filter(Boolean).join(" ").replace(/a trusted adult/g, adult).replace(/a parent, teacher, manager or someone you trust/g, this.young() ? adult : "someone you trust, like a manager, HR or a friend").replace(/\bI'm proud of you\b/g, "Well done");
    return say(text, choices, { mood: x.feel === "sad" || x.feel === "angry" ? "concerned" : "calm" });
  }
}
