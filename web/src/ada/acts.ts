/** Everything she can do and every face she can make, as numbers over time. */
import { clamp, mix, step } from "./gl";
import type { Look, Mouth } from "./face";
import type { Pose } from "./her";

export type Face = Partial<Omit<Look, "mouth" | "lips">> & { mouth?: Partial<Mouth> };
const PI = Math.PI;

/** Her faces. What isn't named stays relaxed. */
export const FACES: Record<string, Face> = {
  calm: { mouth: { s: 0.5 } },
  smile: { cheek: 0.35, blush: 0.12, browL: 0.15, browR: 0.15, mouth: { s: 0.95 } },
  grin: { cheek: 0.55, blush: 0.25, browL: 0.25, browR: 0.25, mouth: { s: 1, o: 0.34, up: 1, w: 0.45 } },
  laugh: { openL: 0, openR: 0, happy: 1, blush: 0.5, browL: 0.45, browR: 0.45, mouth: { s: 1, o: 0.72, up: 1, w: 0.55 } },
  happy: { openL: 0, openR: 0, happy: 1, blush: 0.45, browL: 0.3, browR: 0.3, mouth: { s: 1 } },
  surprised: { openL: 1.35, openR: 1.35, pupil: 0.82, browL: 1, browR: 1, mouth: { s: 0, o: 0.55, r: 0.9, w: -0.4 } },
  amazed: { openL: 1.3, openR: 1.3, pupil: 1.12, eyes: "star", browL: 0.8, browR: 0.8, blush: 0.3, mouth: { s: 0.9, o: 0.55, up: 0.9, w: 0.2 } },
  love: { openL: 1.1, openR: 1.1, eyes: "heart", blush: 0.8, browL: 0.35, browR: 0.35, mouth: { s: 1, o: 0.22, up: 1, w: 0.3 } },
  shy: { openL: 0.72, openR: 0.72, gx: -0.5, gy: 0.5, blush: 1, worry: 0.35, mouth: { s: 0.7, p: 0.5 } },
  sad: { openL: 0.93, openR: 0.93, gy: 0.2, worry: 1, browL: 0.1, browR: 0.1, mouth: { s: -0.75 } },
  tearful: { openL: 0.8, openR: 0.8, worry: 1.1, tear: 0.6, blush: 0.3, mouth: { s: -0.9, p: 0.3 } },
  worried: { openL: 1.05, openR: 1.05, pupil: 0.92, worry: 0.9, browL: 0.35, browR: 0.35, mouth: { s: -0.35, sk: 0.2 } },
  tender: { openL: 0.88, openR: 0.88, worry: 0.6, browL: 0.15, browR: 0.15, blush: 0.15, mouth: { s: 0.55 } },
  cross: { openL: 0.8, openR: 0.8, worry: -1, mouth: { s: -0.5, p: 0.4 } },
  firm: { openL: 0.9, openR: 0.9, worry: -0.55, mouth: { s: 0.05, p: 0.3 } },
  thinking: { openL: 0.95, openR: 0.95, gx: 0.6, gy: -0.8, browL: 0.6, browR: 0.05, worry: -0.15, mouth: { s: 0.15, sk: 0.6, p: 0.3 } },
  curious: { openL: 1.12, openR: 1.12, browL: 0.75, browR: 0.3, mouth: { s: 0.55, sk: 0.25 } },
  doubtful: { openL: 0.8, openR: 0.92, gx: 0.75, gy: 0, browL: -0.35, browR: 1, worry: -0.2, mouth: { s: -0.1, sk: 0.7 } },
  confused: { openL: 1.05, openR: 0.85, browL: 0.8, browR: 0, worry: 0.3, mouth: { s: -0.2, sk: -0.6 } },
  proud: { openL: 0.55, openR: 0.55, happy: 0.3, browL: 0.55, browR: 0.55, cheek: 0.4, mouth: { s: 0.95, sk: 0.35 } },
  playful: { openL: 0, openR: 1.05, happy: 1, browR: 0.5, blush: 0.25, mouth: { s: 1, sk: 0.5, o: 0.12, up: 0.9 } },
  focused: { openL: 0.8, openR: 0.8, gy: 0.4, worry: -0.4, mouth: { s: 0.2, p: 0.4 } },
  sleepy: { openL: 0.36, openR: 0.32, browL: 0.3, browR: 0.25, mouth: { s: 0.2, o: 0.05 } },
  asleep: { openL: 0, openR: 0, mouth: { s: 0.3 } },
  yawn: { openL: 0, openR: 0, browL: 0.8, browR: 0.8, worry: 0.3, mouth: { s: 0, o: 0.95, r: 0.55, t: 0.05 } },
  kiss: { openL: 0, openR: 0, happy: 1, blush: 0.7, mouth: { s: 0.2, r: 1, w: -0.7, o: 0.03 } },
  dizzy: { openL: 1.2, openR: 1.2, eyes: "dizzy", worry: 0.4, mouth: { s: -0.2, o: 0.25, sk: 0.5 } },
  silly: { openL: 1.2, openR: 0, happy: 1, browL: 0.6, blush: 0.2, mouth: { s: 1, o: 0.35, t: 0.9, up: 0.5 } },
};
/** what the rest of ADA calls a mood, as one of the faces */
export const MOODS: Record<string, string> = {
  joy: "grin", happy: "grin", excited: "amazed", delight: "laugh", amused: "laugh", warm: "smile", friendly: "smile", calm: "calm", neutral: "calm", curious: "curious", interested: "curious", surprised: "surprised", concerned: "worried", worried: "worried", sad: "sad", sorry: "tender", empathy: "tender", gentle: "tender", caring: "tender", serious: "firm", focused: "focused", stern: "firm", angry: "cross", proud: "proud", playful: "playful", shy: "shy", love: "love", confused: "confused", skeptical: "doubtful", thoughtful: "thinking", tired: "sleepy", sleepy: "sleepy",
};

export interface Act {
  /** seconds, 0 for as long as it's wanted */
  long: number;
  face?: string;
  /** where she turns: 0 to you, 90 right, 180 away. Left out: to you */
  yaw?: number;
  /** quickness of the body: higher snaps, lower floats */
  stiff?: number;
  /** t: seconds in; u: 0 to 1 through it */
  pose: (t: number, u: number) => Partial<Pose>;
  /** little things that rise off her, and when (0 to 1) */
  puffs?: [number, Puff][];
  /** a turn on the spot: degrees added over the act */
  spin?: number;
}
export type Puff = "heart" | "star" | "note" | "z" | "!" | "?" | "drop" | "dots" | "spark";

const env = (u: number, a = 0.18, b = 0.82) => step(0, a, u) * (1 - step(b, 1, u));

export const ACTS: Record<string, Act> = {
  wave: { long: 2.6, face: "grin", stiff: 130, pose: (t, u) => { const e = env(u); return { s1: 122 * e, e1: (50 + Math.sin(t * 9) * 20) * e, h1: Math.sin(t * 9 + 0.6) * 14 * e, tilt: -5 * e, lean: -2 * e, look: -0.2 * e }; } },
  bigwave: { long: 2.8, face: "laugh", stiff: 150, pose: (t, u) => { const e = env(u), w = Math.sin(t * 8.5); return { s1: (138 + w * 14) * e, e1: 24 * e, s2: (138 - w * 14) * e, e2: 24 * e, up: Math.abs(Math.sin(t * 4.2)) * 26 * e, tilt: w * 4 * e }; } },
  hop: { long: 0.95, face: "happy", stiff: 260, pose: (_t, u) => { const c = step(0, 0.2, u) * (1 - step(0.2, 0.32, u)), a = Math.sin(PI * clamp((u - 0.24) / 0.52)), l = step(0.74, 0.8, u) * (1 - step(0.8, 1, u)); return { low: 62 * c + 40 * l, up: 150 * a, s1: 20 * c + 95 * a, e1: 30 * a, s2: 20 * c + 95 * a, e2: 30 * a, sq: -0.03 * c + 0.03 * a - 0.04 * l, k1: a * 0.4, k2: a * 0.4 }; } },
  cheer: { long: 2.4, face: "amazed", stiff: 200, puffs: [[0.15, "star"], [0.35, "spark"], [0.5, "star"], [0.7, "spark"]], pose: (t, u) => { const e = env(u, 0.12), b = Math.abs(Math.sin(t * 6.4)); return { up: 90 * b * e, low: 30 * (1 - b) * e, s1: 152 * e, e1: 14 * e, s2: 152 * e, e2: 14 * e, sq: 0.02 * (b - 0.5) * e, tilt: Math.sin(t * 3.2) * 5 * e }; } },
  dance: { long: 7, face: "grin", stiff: 120, puffs: [[0.1, "note"], [0.3, "note"], [0.5, "note"], [0.72, "note"], [0.9, "note"]], pose: (t, u) => { const e = env(u, 0.06, 0.94), b = t * 2 * PI * 0.95, s = Math.sin(b), c = Math.sin(b * 2), part = Math.floor(t / 2.1) % 3; const arms = part === 0 ? { s1: 40 + s * 34, e1: 62 + s * 20, s2: 40 - s * 34, e2: 62 - s * 20 } : part === 1 ? { s1: 26, e1: -118 + c * 14, f1: 1, s2: 26, e2: -118 - c * 14, f2: 1 } : { s1: 150 + s * 12, e1: 10 + c * 14, s2: 70 - s * 20, e2: 60 }; return { hip: 24 * s * e, lean: 5 * s * e, tilt: -8 * s * e, low: (14 + 14 * c) * e, k1: Math.max(0, -s) * 0.5 * e, k2: Math.max(0, s) * 0.5 * e, wide: 0.7 * e, shrug: 0.25 * c * e, ...Object.fromEntries(Object.entries(arms).map(([k, v]) => [k, k[0] === "f" ? v : (v as number) * e])) }; } },
  twirl: { long: 1.7, face: "happy", spin: 360, stiff: 120, pose: (_t, u) => { const e = env(u, 0.2, 0.75); return { s1: 58 * e, e1: 20 * e, s2: 58 * e, e2: 20 * e, up: 14 * Math.sin(PI * u), low: 8 * (1 - e) }; } },
  nod: { long: 1.1, face: "smile", stiff: 200, pose: (t, u) => ({ nod: Math.sin(t * 11) * 1.5 * env(u, 0.1, 0.9) + 0.5 * env(u) }) },
  shake: { long: 1.3, face: "firm", stiff: 200, pose: (t, u) => ({ look: Math.sin(t * 11) * 0.95 * env(u, 0.1, 0.9), tilt: Math.sin(t * 11) * -2 * env(u) }) },
  shrug: { long: 1.7, face: "doubtful", stiff: 150, puffs: [[0.2, "?"]], pose: (_t, u) => { const e = env(u, 0.2, 0.75); return { shrug: 1.1 * e, s1: 26 * e, e1: 74 * e, h1: 20 * e, s2: 26 * e, e2: 74 * e, h2: 20 * e, tilt: 8 * e }; } },
  think: { long: 0, face: "thinking", stiff: 80, pose: (t) => ({ s2: -6, e2: -152 + Math.sin(t * 2.1) * 2, h2: -16 + Math.sin(t * 5) * 5, f2: 1, s1: 14, e1: -100, f1: 1, tilt: -4 + Math.sin(t * 0.8) * 1.5, lean: 1 }) },
  hips: { long: 4.5, face: "proud", pose: (t, u) => { const e = env(u, 0.12, 0.9); return { s1: 46 * e, e1: -92 * e, h1: -14 * e, s2: 46 * e, e2: -92 * e, h2: -14 * e, lean: Math.sin(t * 1.1) * 2 * e, tilt: 4 * e }; } },
  stretch: { long: 3.4, face: "yawn", stiff: 60, pose: (t, u) => { const e = env(u, 0.3, 0.75); return { s1: 166 * e, e1: 10 * e, s2: 158 * e, e2: -40 * e, lean: Math.sin(t * 1.5) * 5 * e, tilt: -6 * e, up: 10 * e, sq: 0.025 * e }; } },
  kiss: { long: 2, face: "kiss", stiff: 130, puffs: [[0.42, "heart"], [0.5, "heart"], [0.6, "heart"]], pose: (_t, u) => { const a = step(0, 0.25, u) * (1 - step(0.4, 0.55, u)), b = step(0.4, 0.58, u) * (1 - step(0.8, 1, u)); return { s1: 16 * a + 62 * b, e1: -158 * a + 48 * b, h1: -16 * a, f1: u < 0.45 ? 1 : 0, tilt: -6 * (a + b), lean: -3 * b }; } },
  gasp: { long: 1.6, face: "surprised", stiff: 240, puffs: [[0.05, "!"]], pose: (_t, u) => { const e = env(u, 0.1, 0.7); return { s1: 12 * e, e1: -166 * e, h1: -10 * e, f1: 1, s2: 12 * e, e2: -166 * e, h2: -10 * e, f2: 1, up: 26 * Math.sin(PI * clamp(u / 0.22)), shrug: 0.5 * e }; } },
  giggle: { long: 2, face: "laugh", stiff: 170, pose: (t, u) => { const e = env(u, 0.12, 0.85); return { s2: 16 * e, e2: -150 * e, h2: -20 * e, f2: 1, shrug: (0.4 + 0.35 * Math.sin(t * 17)) * e, nod: (0.6 + 0.35 * Math.sin(t * 17)) * e, tilt: 7 * e, lean: 2 * e }; } },
  laugh: { long: 2.6, face: "laugh", stiff: 150, pose: (t, u) => { const e = env(u, 0.1, 0.88); return { s1: 22 * e, e1: -92 * e, f1: 1, s2: 26 * e, e2: -84 * e, f2: 1, lean: (4 + Math.sin(t * 13) * 1.6) * e, low: 12 * e, shrug: (0.3 + 0.4 * Math.sin(t * 15)) * e, tilt: Math.sin(t * 3.4) * 6 * e, nod: -0.7 * e }; } },
  hairflip: { long: 1.8, face: "proud", stiff: 170, pose: (_t, u) => { const a = step(0, 0.3, u) * (1 - step(0.42, 0.7, u)); return { s1: 40 * a, e1: 140 * a, h1: 20 * a, tilt: mix(-14, 12, step(0.3, 0.5, u)) * env(u, 0.15, 0.7), look: mix(-0.6, 0.7, step(0.3, 0.5, u)) * env(u, 0.15, 0.7) }; } },
  bow: { long: 2, face: "happy", stiff: 90, pose: (_t, u) => { const e = env(u, 0.35, 0.65); return { nod: 3.4 * e, low: 34 * e, s1: 20 * e, e1: -96 * e, f1: 1, s2: 34 * e, e2: 14 * e, wide: 0.4 * e }; } },
  salute: { long: 1.8, face: "smile", stiff: 180, pose: (_t, u) => { const e = env(u, 0.15, 0.75); return { s1: 74 * e, e1: 104 * e + 20 * e, h1: 6 * e, f1: 1, tilt: -3 * e }; } },
  left: { long: 2.6, face: "curious", stiff: 120, pose: (_t, u) => { const e = env(u, 0.14, 0.85); return { s1: 78 * e, e1: 18 * e, look: -0.9 * e, tilt: -4 * e, lean: -3 * e }; } },
  right: { long: 2.6, face: "curious", stiff: 120, pose: (_t, u) => { const e = env(u, 0.14, 0.85); return { s2: 78 * e, e2: 18 * e, look: 0.9 * e, tilt: 4 * e, lean: 3 * e }; } },
  idea: { long: 1.9, face: "amazed", stiff: 200, puffs: [[0.12, "spark"], [0.2, "!"]], pose: (_t, u) => { const e = env(u, 0.12, 0.8); return { s2: 34 * e, e2: 142 * e, h2: 6 * e, up: 30 * Math.sin(PI * clamp(u / 0.3)), tilt: -4 * e }; } },
  hug: { long: 2.6, face: "tender", stiff: 80, puffs: [[0.4, "heart"], [0.62, "heart"]], pose: (t, u) => { const e = env(u, 0.25, 0.8); return { s1: 24 * e, e1: -128 * e, f1: 1, s2: 24 * e, e2: -118 * e, f2: 1, tilt: Math.sin(t * 1.8) * 5 * e, lean: Math.sin(t * 1.8) * 2.4 * e, shrug: 0.35 * e }; } },
  sorry: { long: 2.4, face: "tender", stiff: 90, pose: (_t, u) => { const e = env(u, 0.25, 0.8); return { s1: 26 * e, e1: -80 * e, f1: 1, s2: 26 * e, e2: -80 * e, f2: 1, tilt: 8 * e, nod: 1.2 * e }; } },
  dizzy: { long: 2.4, face: "dizzy", stiff: 60, puffs: [[0.1, "star"], [0.4, "star"], [0.7, "star"]], pose: (t, u) => { const e = env(u, 0.1, 0.8); return { lean: Math.sin(t * 5) * 6 * e, tilt: Math.sin(t * 5 + 1) * 11 * e, hip: Math.cos(t * 5) * 14 * e, s1: 34 * e, s2: 34 * e, low: 16 * e }; } },
  peek: { long: 2.2, face: "playful", stiff: 130, pose: (_t, u) => { const e = env(u, 0.2, 0.8); return { lean: 13 * e, tilt: 9 * e, hip: -16 * e, look: 0.4 * e, s1: 20 * e, s2: 14 * e }; } },
};

/** What her hands do while she talks. Each lasts a breath, then another. */
export const TALK: ((t: number, e: number) => Partial<Pose>)[] = [
  (t, e) => ({ s1: 24 * e, e1: (-86 + Math.sin(t * 5) * 10) * e, h1: 24 * e, f1: 1, tilt: -3 * e }),
  (t, e) => ({ s2: 24 * e, e2: (-86 + Math.sin(t * 5) * 10) * e, h2: 24 * e, f2: 1, tilt: 3 * e }),
  (t, e) => ({ s1: 13 * e, e1: (104 + Math.sin(t * 3.6) * 11) * e, h1: 16 * e, s2: 13 * e, e2: (104 + Math.sin(t * 3.6 + 0.6) * 11) * e, h2: 16 * e, shrug: 0.2 * e }),
  (t, e) => ({ s2: 16 * e, e2: (132 + Math.sin(t * 5) * 9) * e, h2: 6 * e, tilt: -3 * e, lean: -1.4 * e }),
  (_t, e) => ({ s1: 16 * e, e1: -118 * e, f1: 1, tilt: 4 * e, nod: 0.5 * e }),
  (t, e) => ({ s1: 28 * e, e1: (-70 + Math.sin(t * 5) * 8) * e, f1: 1, s2: 28 * e, e2: (-70 - Math.sin(t * 5) * 8) * e, f2: 1 }),
  (t, e) => ({ s1: 18 * e, e1: (122 + Math.sin(t * 4) * 10) * e, h1: 14 * e, look: -0.3 * e, tilt: -2 * e, lean: 1.2 * e }),
  // counting it off on one hand, the other on her hip
  (t, e) => ({ s1: 14 * e, e1: (138 + Math.sin(t * 7) * 6) * e, h1: 6 * e, s2: 45 * e, e2: -92 * e, h2: -12 * e, hip: 10 * e, tilt: 3 * e }),
  // both hands together in front of her, thinking aloud
  (t, e) => ({ s1: 20 * e, e1: (-96 + Math.sin(t * 2.4) * 6) * e, f1: 1, s2: 20 * e, e2: (-96 - Math.sin(t * 2.4) * 6) * e, f2: 1, nod: 0.4 * e, tilt: -3 * e }),
  (_t, _e) => ({}),
];

/** The face a sentence asks for, when nothing else has said. */
export function feel(text: string): string {
  const t = text.toLowerCase();
  if (/\b(?:haha|hehe|lol|funny|joke|hilarious)\b/.test(t)) return "laugh";
  if (/\b(?:sorry|sad to hear|that hurts|i'm here|must be hard|sounds hard|that's hard|loss|grief|lonely)\b/.test(t)) return "tender";
  if (/\b(?:careful|warning|risky|dangerous|don't|should not|shouldn't|stop|wrong|not true|isn't right|emergency)\b/.test(t)) return "firm";
  if (/\b(?:couldn't|failed|can't|error|problem|unfortunately|didn't work|broken)\b/.test(t)) return "worried";
  if (/\b(?:love|thank you|thanks|you're the best|proud of you|well done|sweet)\b/.test(t)) return "smile";
  if (/\b(?:great|awesome|perfect|done|ready|brilliant|congratulations|yay|amazing|wonderful|nice)\b/.test(t) || /!\s*$/.test(t)) return "grin";
  if (/\?\s*$/.test(t)) return "curious";
  return "smile";
}
