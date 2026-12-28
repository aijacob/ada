/**
 * Whose voice is this? A small speaker model turns a stretch of speech into a list of numbers; the
 * same person's lists point the same way. This is the arithmetic around it, shared by the window
 * and the tests. It keeps the TV and other people from giving ADA orders. It is not a lock: a very
 * similar voice, or a recording of yours, can pass.
 */
export type Strictness = "normal" | "strict";

export function unit(v: ArrayLike<number>): number[] {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  return Array.from(v, (x) => x / n);
}

/** How alike two voices are: 1 the same, around 0 unrelated. */
export function alike(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (!a.length || a.length !== b.length) return 0;
  const x = unit(a),
    y = unit(b);
  return x.reduce((s, v, i) => s + v * y[i], 0);
}

/** One voice from several samples of it. Null when the samples don't sound like one person. */
export function voiceFrom(samples: ArrayLike<number>[], least = 0.4): number[] | null {
  if (samples.length < 2) return null;
  for (let i = 0; i < samples.length; i++) for (let j = i + 1; j < samples.length; j++) if (alike(samples[i], samples[j]) < least) return null;
  const units = samples.map(unit);
  return unit(units[0].map((_, i) => units.reduce((s, u) => s + u[i], 0)));
}

/** The likeness needed to count as you. The shorter the speech, the less it says about who spoke. */
export function needed(seconds: number, how: Strictness = "normal"): number {
  const base = seconds < 0.75 ? 0.18 : seconds < 1.4 ? 0.28 : 0.36;
  return how === "strict" ? base + 0.1 : base;
}

/** "Stop" works for everybody, always. */
export const anyonesWord = (text: string): boolean => /^(?:\w+[,.!]?\s+)?(?:please\s+)?(?:stop|stop it|stop that|cancel|cancel that|quiet|be quiet|shut up|abort|enough|hold on|wait)[.!\s]*$/i.test(text.trim());
