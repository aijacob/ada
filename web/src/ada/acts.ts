/** Everything she can do and every face she can make, as numbers over time. */
import { clamp, mix, step } from "./gl";
import { lidsAt, lipsOf, mixOf, type Blend, type Look, type Mix, type Mouth } from "./face";
import { moved, type HandLike } from "./fingers";
import type { Pose } from "./her";

/** A face: one of her painted expressions, or a blend, and what is different about its parts. */
export interface Face extends Partial<Pick<Look, "gx" | "gy" | "pupil" | "browL" | "browR" | "blush" | "tear" | "eyes">> {
  as?: Blend;
  top?: Blend;
  lids?: Blend;
  /** one eye on its own (the left one is on your left) */
  lidL?: Blend;
  lidR?: Blend;
  /** lids this far down: 1 as they are, 0 shut */
  open?: number;
  lips?: Blend;
  /** a mouth nobody painted: lips pushed out, a sip */
  mouth?: Partial<Mouth>;
}
const PI = Math.PI;

/** What a face asks of her brows, her lids and her mouth. What isn't named stays relaxed. */
export function parts(f: Face): { top: Mix; lidL: Mix; lidR: Mix; lips: Mix } {
  const lid = (one?: Blend) => {
    const m = mixOf(one ?? f.lids ?? f.as ?? "smile");
    return f.open === undefined ? m : lidsAt(f.open, m);
  };
  return { top: mixOf(f.top ?? f.as ?? "smile"), lidL: lid(f.lidL), lidR: lid(f.lidR), lips: f.mouth ? lipsOf(f.mouth) : mixOf(f.lips ?? f.as ?? "content") };
}

/** Her faces. */
export const FACES: Record<string, Face> = {
  calm: { lips: { content: 0.85, smug: 0.15 } },
  // the face Mint wears when nothing is going on: the soft, closed smile of her sheet
  easy: { top: "smile", lids: "smile", lips: { content: 0.85, smile: 0.15 }, blush: 0.1 },
  smile: { as: "smile", blush: 0.1 },
  grin: { as: "grin", blush: 0.2 },
  laugh: { as: "laugh", blush: 0.35 },
  happy: { lids: { laugh: 0.85, content: 0.15 }, top: { laugh: 0.6, smile: 0.4 }, lips: { content: 0.75, smile: 0.25 }, blush: 0.35 },
  surprised: { as: "surprised" },
  excited: { as: "excited", blush: 0.25 },
  amazed: { as: "excited", eyes: "star", pupil: 1.12, blush: 0.3 },
  love: { as: { excited: 0.35, grin: 0.65 }, lids: { excited: 0.7, smile: 0.3 }, eyes: "heart", blush: 0.8 },
  shy: { as: "content", top: { sad: 0.4, smile: 0.6 }, lids: "smile", open: 0.62, gx: -0.5, gy: 0.5, blush: 1 },
  sad: { as: "sad", gy: 0.15 },
  tearful: { as: "sad", tear: 0.6, blush: 0.3, open: 0.85, gy: 0.2 },
  worried: { as: { sad: 0.45, scared: 0.35, confused: 0.2 }, lips: { sad: 0.6, confused: 0.4 } },
  scared: { as: "scared", pupil: 0.86 },
  disgusted: { as: "disgusted" },
  tender: { top: { sad: 0.55, smile: 0.45 }, lids: "smile", open: 0.9, lips: { content: 0.9, sad: 0.1 }, blush: 0.12 },
  cross: { as: "angry" },
  firm: { as: { angry: 0.45, confused: 0.25, smile: 0.3 }, lips: { confused: 0.6, content: 0.4 } },
  thinking: { top: { skeptical: 0.7, smile: 0.3 }, lids: { smile: 0.6, confused: 0.4 }, lips: { confused: 0.55, skeptical: 0.45 }, gx: 0.55, gy: -0.7 },
  curious: { top: { surprised: 0.45, smile: 0.55 }, lids: { smile: 0.55, confused: 0.45 }, lips: { content: 0.75, smile: 0.25 }, browL: 0.35 },
  doubtful: { as: "skeptical", gx: 0.75 },
  confused: { as: "confused" },
  proud: { as: "smug", lids: { smug: 0.7, smile: 0.3 }, lips: { smug: 0.6, content: 0.4 }, blush: 0.12 },
  smug: { as: "smug" },
  playful: { as: "wink", blush: 0.2 },
  focused: { top: { angry: 0.35, smile: 0.65 }, lids: "smile", open: 0.85, gy: 0.4, lips: { content: 0.5, confused: 0.5 } },
  sleepy: { as: "sleepy" },
  asleep: { as: "content", lips: { content: 0.6, sleepy: 0.4 } },
  yawn: { as: "surprised", lids: "content", top: { surprised: 0.6, sad: 0.4 } },
  kiss: { lids: "content", lips: { confused: 0.7, surprised: 0.3 }, top: { smile: 0.6, surprised: 0.4 }, blush: 0.6 },
  dizzy: { as: { confused: 0.6, scared: 0.4 }, lids: "surprised", eyes: "dizzy", lips: { scared: 0.6, sad: 0.4 } },
  silly: { as: "excited", lidR: "wink", blush: 0.2 },
};
/** what the rest of ADA calls a mood, as one of the faces */
export const MOODS: Record<string, string> = {
  joy: "grin", happy: "grin", excited: "excited", thrilled: "amazed", delight: "laugh", amused: "laugh", warm: "smile", friendly: "smile", calm: "calm", neutral: "calm", curious: "curious", interested: "curious", surprised: "surprised", concerned: "worried", worried: "worried", sad: "sad", sorry: "tender", empathy: "tender", gentle: "tender", caring: "tender", serious: "firm", focused: "focused", stern: "firm", angry: "cross", annoyed: "cross", scared: "scared", afraid: "scared", disgusted: "disgusted", yuck: "disgusted", smug: "smug", proud: "proud", playful: "playful", shy: "shy", love: "love", confused: "confused", skeptical: "doubtful", thoughtful: "thinking", tired: "sleepy", sleepy: "sleepy",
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
  pose?: (t: number, u: number) => Partial<Pose>;
  /** little things that rise off her, and when (0 to 1) */
  puffs?: [number, Puff][];
  /** a turn on the spot: degrees added over the act */
  spin?: number;
  /** recordings of people doing it; one of them is played, and how long it lasts comes from it */
  real?: string[];
  /** her fingers: right hand (on your left), left hand; null leaves them to the way they move */
  hands?: [HandLike | null, HandLike | null] | ((t: number, u: number) => [HandLike | null, HandLike | null]);
}
export type Puff = "heart" | "star" | "note" | "z" | "!" | "?" | "drop" | "dots" | "spark";

const env = (u: number, a = 0.18, b = 0.82) => step(0, a, u) * (1 - step(b, 1, u));

/** Some of these are played from a score (acting.ts); here they have their face, their puffs and how long they are. */
export const ACTS: Record<string, Act> = {
  wave: { long: 2.6, face: "grin" },
  bigwave: { long: 5, face: "excited" },
  hop: { long: 0.95, face: "happy", stiff: 260, pose: (_t, u) => { const c = step(0, 0.2, u) * (1 - step(0.2, 0.32, u)), a = Math.sin(PI * clamp((u - 0.24) / 0.52)), l = step(0.74, 0.8, u) * (1 - step(0.8, 1, u)); return { low: 62 * c + 40 * l, up: 150 * a, s1: 20 * c + 95 * a, e1: 30 * a, s2: 20 * c + 95 * a, e2: 30 * a, sq: -0.03 * c + 0.03 * a - 0.04 * l, k1: a * 0.4, k2: a * 0.4 }; } },
  cheer: { hands: (t) => (Math.sin(t * 6.4) > 0 ? ["fist", "fist"] : [{ fist: 0.7, open: 0.3 }, { fist: 0.7, open: 0.3 }]), long: 2.4, face: "amazed", stiff: 200, puffs: [[0.15, "star"], [0.35, "spark"], [0.5, "star"], [0.7, "spark"]], pose: (t, u) => { const e = env(u, 0.12), b = Math.abs(Math.sin(t * 6.4)); return { up: 90 * b * e, low: 30 * (1 - b) * e, s1: 152 * e, e1: 14 * e, s2: 152 * e, e2: 14 * e, sq: 0.02 * (b - 0.5) * e, tilt: Math.sin(t * 3.2) * 5 * e }; } },
  dance: { long: 7, face: "smile", puffs: [[0.1, "note"], [0.3, "note"], [0.5, "note"], [0.72, "note"], [0.9, "note"]], real: ["twist", "twist", "groove"] },
  twirl: { long: 1.7, face: "happy", spin: 360, stiff: 120, pose: (_t, u) => { const e = env(u, 0.2, 0.75); return { s1: 58 * e, e1: 20 * e, s2: 58 * e, e2: 20 * e, up: 14 * Math.sin(PI * u), low: 8 * (1 - e) }; } },
  nod: { long: 1.1, face: "smile", stiff: 200, pose: (t, u) => ({ nod: Math.sin(t * 11) * 1.5 * env(u, 0.1, 0.9) + 0.5 * env(u) }) },
  shake: { long: 1.3, face: "firm", stiff: 200, pose: (t, u) => ({ look: Math.sin(t * 11) * 0.95 * env(u, 0.1, 0.9), tilt: Math.sin(t * 11) * -2 * env(u) }) },
  shrug: { long: 2.1, face: "doubtful", puffs: [[0.3, "?"]] },
  think: { hands: (t) => ["grip", moved("point", [1, 8 + 6 * Math.max(0, Math.sin(t * 2.6)), 14], [0, 6, 0])], long: 0, face: "thinking", stiff: 80, pose: (t) => ({ s2: -13, e2: -163 + Math.sin(t * 2.1) * 2, h2: -20 + Math.sin(t * 5) * 3, f2: 1, s1: 14, e1: -100, f1: 1, tilt: -7 + Math.sin(t * 0.8) * 1.5, lean: 1 }) },
  hips: { hands: ["grip", "grip"], long: 4.5, face: "proud", pose: (t, u) => { const e = env(u, 0.12, 0.9); return { s1: 46 * e, e1: -92 * e, h1: -14 * e, s2: 46 * e, e2: -92 * e, h2: -14 * e, lean: Math.sin(t * 1.1) * 2 * e, tilt: 4 * e }; } },
  stretch: { hands: (_t, u) => (u > 0.3 && u < 0.62 ? ["open", "open"] : ["fist", "fist"]), long: 3, face: "yawn", real: ["stretch1", "stretch2"] },
  kiss: { hands: (_t, u) => [u < 0.44 ? { flat: 0.7, pinch: 0.3 } : "open", null], long: 2, face: "kiss", stiff: 130, puffs: [[0.42, "heart"], [0.5, "heart"], [0.6, "heart"]], pose: (_t, u) => { const a = step(0, 0.25, u) * (1 - step(0.4, 0.55, u)), b = step(0.4, 0.58, u) * (1 - step(0.8, 1, u)); return { s1: 16 * a + 62 * b, e1: -158 * a + 48 * b, h1: -16 * a, f1: u < 0.45 ? 1 : 0, tilt: -6 * (a + b), lean: -3 * b }; } },
  gasp: { hands: ["flat", "flat"], long: 1.6, face: "surprised", stiff: 240, puffs: [[0.05, "!"]], pose: (_t, u) => { const e = env(u, 0.1, 0.7); return { s1: 12 * e, e1: -166 * e, h1: -10 * e, f1: 1, s2: 12 * e, e2: -166 * e, h2: -10 * e, f2: 1, up: 26 * Math.sin(PI * clamp(u / 0.22)), shrug: 0.5 * e }; } },
  giggle: { long: 5.6, face: "laugh", real: ["laugh2"] },
  laugh: { long: 7, face: "laugh" },
  clap: { long: 2.1, face: "grin", puffs: [[0.3, "spark"], [0.7, "spark"]] },
  hairflip: { hands: ["easy", null], long: 1.8, face: "proud", stiff: 170, pose: (_t, u) => { const a = step(0, 0.3, u) * (1 - step(0.42, 0.7, u)); return { s1: 40 * a, e1: 140 * a, h1: 20 * a, tilt: mix(-14, 12, step(0.3, 0.5, u)) * env(u, 0.15, 0.7), look: mix(-0.6, 0.7, step(0.3, 0.5, u)) * env(u, 0.15, 0.7) }; } },
  bow: { long: 2.5, face: "happy", real: ["curtsey"] },
  joy: { long: 6.4, face: "excited", puffs: [[0.12, "star"], [0.5, "spark"], [0.55, "star"]] },
  thumbs: { hands: ["thumb", null], long: 2.2, face: "grin", stiff: 170, pose: (t, u) => { const e = env(u, 0.14, 0.82), b = Math.sin(clamp(t / 0.5) * PI) * 6; return { s1: 9 * e, e1: (114 + b) * e, l1: -0.36 * e, z1: 0.62 * e, f1: 1, r1: 60 * e, b1: 12 * e, tilt: -4 * e, nod: 0.7 * e }; } },
  peace: { hands: ["two", null], long: 2.4, face: "playful", stiff: 150, pose: (t, u) => { const e = env(u, 0.14, 0.84); return { s1: 22 * e, e1: (146 + Math.sin(t * 5) * 3) * e, r1: -32 * e, h1: 6 * e, tilt: -8 * e, lean: -2.5 * e, hip: 8 * e }; } },
  okay: { hands: ["okay", null], long: 2.2, face: "smile", stiff: 160, pose: (t, u) => { const e = env(u, 0.14, 0.82); return { s1: 18 * e, e1: (142 + Math.sin(t * 6) * 2) * e, r1: 34 * e, f1: 1, tilt: 4 * e, nod: 0.6 * Math.max(0, Math.sin(t * 7)) * e }; } },
  beckon: { hands: (t) => { const c = 0.5 - 0.5 * Math.cos(t * 7.5); return [moved("easy", [1, 40 * c, 50 * c], [2, 44 * c, 52 * c], [3, 46 * c, 50 * c], [4, 46 * c, 46 * c]), null]; }, long: 2.6, face: "playful", stiff: 140, pose: (t, u) => { const e = env(u, 0.14, 0.86); return { s1: 18 * e, e1: 96 * e, l1: -0.3 * e, z1: 0.42 * e, f1: 1, r1: 120 * e, b1: (4 + 14 * Math.max(0, -Math.cos(t * 7.5))) * e, tilt: 5 * e, lean: 1.5 * e }; } },
  count: { hands: (t) => [t < 0.3 ? "fist" : t < 1.15 ? "point" : t < 1.95 ? "two" : "three", null], long: 3.1, face: "smile", stiff: 160, pose: (t, u) => { const e = env(u, 0.12, 0.88), beat = Math.max(0, Math.sin((t - 0.25) * 7.7)); return { s1: 20 * e, e1: (134 - beat * 8) * e, r1: -30 * e, nod: beat * 0.7 * e, tilt: -3 * e }; } },
  wiggle: { hands: (t) => { const w = (k: number): HandLike => moved("open", ...[1, 2, 3, 4].map((f): [number, number, number] => [f, 34 * Math.max(0, Math.sin(t * 9 - f * 0.9 + k)), 30 * Math.max(0, Math.sin(t * 9 - f * 0.9 + k))]), [0, 14 * Math.max(0, Math.sin(t * 9 + k)), 10]); return [w(0), w(1.4)]; }, long: 3, face: "grin", stiff: 150, pose: (t, u) => { const e = env(u, 0.12, 0.88); return { s1: 26 * e, e1: 122 * e, r1: -28 * e, s2: 26 * e, e2: 122 * e, r2: -28 * e, tilt: Math.sin(t * 2.6) * 5 * e, shrug: 0.3 * e }; } },
  salute: { hands: ["flat", null], long: 1.8, face: "smile", stiff: 180, pose: (_t, u) => { const e = env(u, 0.15, 0.75); return { s1: 90 * e, e1: 120 * e, r1: -100 * e, h1: 14 * e, f1: 1, tilt: -3 * e }; } },
  left: { hands: ["point", null], long: 2.6, face: "curious", stiff: 120, pose: (_t, u) => { const e = env(u, 0.14, 0.85); return { s1: 78 * e, e1: 18 * e, look: -0.9 * e, tilt: -4 * e, lean: -3 * e }; } },
  right: { hands: [null, "point"], long: 2.6, face: "curious", stiff: 120, pose: (_t, u) => { const e = env(u, 0.14, 0.85); return { s2: 78 * e, e2: 18 * e, look: 0.9 * e, tilt: 4 * e, lean: 3 * e }; } },
  idea: { hands: [null, "point"], long: 1.9, face: "amazed", stiff: 200, puffs: [[0.12, "spark"], [0.2, "!"]], pose: (_t, u) => { const e = env(u, 0.12, 0.8); return { s2: 34 * e, e2: 142 * e, h2: 6 * e, up: 30 * Math.sin(PI * clamp(u / 0.3)), tilt: -4 * e }; } },
  hug: { long: 2.6, face: "tender", stiff: 80, puffs: [[0.4, "heart"], [0.62, "heart"]], pose: (t, u) => { const e = env(u, 0.25, 0.8); return { s1: 24 * e, e1: -128 * e, f1: 1, s2: 24 * e, e2: -118 * e, f2: 1, tilt: Math.sin(t * 1.8) * 5 * e, lean: Math.sin(t * 1.8) * 2.4 * e, shrug: 0.35 * e }; } },
  sorry: { long: 2.4, face: "tender", stiff: 90, pose: (_t, u) => { const e = env(u, 0.25, 0.8); return { s1: 26 * e, e1: -80 * e, f1: 1, s2: 26 * e, e2: -80 * e, f2: 1, tilt: 8 * e, nod: 1.2 * e }; } },
  dizzy: { long: 2.4, face: "dizzy", stiff: 60, puffs: [[0.1, "star"], [0.4, "star"], [0.7, "star"]], pose: (t, u) => { const e = env(u, 0.1, 0.8); return { lean: Math.sin(t * 5) * 6 * e, tilt: Math.sin(t * 5 + 1) * 11 * e, hip: Math.cos(t * 5) * 14 * e, s1: 34 * e, s2: 34 * e, low: 16 * e }; } },
  peek: { long: 2.2, face: "playful", stiff: 130, pose: (_t, u) => { const e = env(u, 0.2, 0.8); return { lean: 13 * e, tilt: 9 * e, hip: -16 * e, look: 0.4 * e, s1: 20 * e, s2: 14 * e }; } },
};

/** How much her hands say in each mood: 1 for good news, little for something sad. */
export const LIVELY: Record<string, number> = { excited: 1, amazed: 1, laugh: 1, grin: 0.95, love: 0.85, surprised: 0.9, playful: 0.9, cross: 0.85, smile: 0.75, curious: 0.7, proud: 0.75, firm: 0.65, doubtful: 0.7, worried: 0.5, tender: 0.4, sad: 0.35, tearful: 0.25, shy: 0.35, sleepy: 0.25 };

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
