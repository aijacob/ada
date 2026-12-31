/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/** The emotional tone of each message, and a rolling picture of how this conversation is going. */
import * as feel from "./feel.js";
import { EMOJI, INTENS, MOODS, NEG, ORDER, SEEN } from "./tone-data.js";

export interface Tone { mood: string; label: string; valence: number; energy: number; intensity: number; kind?: string }

function hit(low: string, re: RegExp): boolean {
  const m = re.exec(low);
  return !!m && !NEG.test(low.slice(0, m.index)); // "not happy" doesn't count as happy
}

export function detect(text: string): Tone | null {
  const t = String(text || "");
  // "do you ever get lonely?" is about her, not about them
  if (feel.asksYou(t)) return null;
  const low = feel.literal(t);
  const r = feel.read(t);
  const seen = SEEN[r.kind];
  // how it was said beats which words were used: "great, another Monday" is not a good mood
  if (seen) {
    const label = r.kind === "mixed" && r.mixed?.[0] && r.mixed[1] ? `two feelings at once (${r.mixed[0]} and ${r.mixed[1]})` : seen[1];
    return { mood: seen[0], label, valence: seen[2], energy: MOODS[seen[0]][2], intensity: 1 + Math.min(2, r.hot + (r.kind === "win" ? 1 : 0)), kind: r.kind };
  }
  let found = ORDER.find((k) => hit(low, MOODS[k][3])) ?? "";
  if (!found) found = EMOJI.find(([re]) => re.test(t))?.[1] ?? "";
  if (!found && /\bnot\s+(so |very |really |that |feeling )?(good|great|okay|ok|fine|happy|well)\b/.test(low)) found = "sad";
  if (!found && /\bnot\s+(so |very |really )?(bad|terrible|awful)\b/.test(low)) found = "calm";
  if (!found) return null;
  const [label, valence, energy] = MOODS[found];
  const loud = /!{2,}|[A-Z]{4,}/.test(t);
  return { mood: found, label, valence, energy: loud && valence >= 0 ? 2 : energy, intensity: 1 + Math.min(2, (low.match(INTENS) || []).length + (loud ? 1 : 0)) };
}

/** Recent messages count more, and after half an hour of quiet it starts again. */
export class Mood {
  private hist: (Tone & { at: number })[] = [];
  constructor(private now: () => number = Date.now) {}
  note(text: string): Tone | null {
    const d = detect(text);
    this.hist = this.hist.filter((h) => this.now() - h.at < 30 * 60_000);
    if (d) this.hist = [...this.hist, { ...d, at: this.now() }].slice(-8);
    return d;
  }
  get current(): (Tone & { trend: string; lowRun: number }) | null {
    const last = this.hist[this.hist.length - 1];
    if (!last) return null;
    const prev = this.hist[this.hist.length - 2];
    const trend = prev && prev.mood !== last.mood ? (last.valence > prev.valence ? `lifting a little (was ${prev.label})` : last.valence < prev.valence ? `dipping (was ${prev.label})` : `shifting (was ${prev.label})`) : "";
    let lowRun = 0;
    for (let i = this.hist.length - 1; i >= 0 && this.hist[i].valence < 0; i--) lowRun++;
    return { ...last, trend, lowRun };
  }
  reset() {
    this.hist = [];
  }
}

/** How fast she speaks for each mood: slower and softer when someone is low, a touch quicker when they're buzzing. */
export const PACE: Record<string, number> = { depressed: 0.9, sad: 0.92, ashamed: 0.92, anxious: 0.92, stressed: 0.95, angry: 0.96, tired: 0.93, confused: 0.97, calm: 0.98, proud: 1.04, energetic: 1.05, happy: 1.02 };
