/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */

/** Something they can tap instead of saying it. */
export interface Choice {
  label: string;
  /** what tapping it says */
  say: string;
}

/** One line of a guided exercise, then a wait in seconds before the next. */
export interface Beat {
  text: string;
  wait: number;
}

/** What she says herself, with no brain involved. */
export interface Say {
  text: string;
  mood?: "calm" | "concerned" | "joy" | "playful";
  choices?: Choice[];
  /** a safety reply: never shortened, never learned from, never remembered */
  safety?: boolean;
  /** show the card with the numbers: everyone who can help, or just the ambulance */
  card?: boolean | "medical";
  /** timed lines that follow the text */
  beats?: Beat[];
  /** said after the beats */
  then?: Say;
  /** a guided breath: seconds in, hold, out, hold, and for how long */
  breathe?: { name: string; in: number; hold: number; out: number; rest: number; seconds: number };
  /** for the brain rather than for them: say nothing now, but tell the brain this */
  pass?: string;
}

export const say = (text: string, choices?: [string, string][], more: Partial<Say> = {}): Say => ({
  text,
  ...(choices?.length ? { choices: choices.map(([label, s]) => ({ label, say: s })) } : {}),
  ...more,
});

const lastPick = new WeakMap<object, unknown>();
/** One of these, never the same twice running. */
export function pick<T>(list: readonly T[]): T {
  if (list.length < 2) return list[0];
  let x: T;
  do x = list[Math.floor(Math.random() * list.length)];
  while (x === lastPick.get(list));
  lastPick.set(list, x);
  return x;
}

export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const clip = (s: string, n: number) => {
  const t = String(s ?? "").trim().replace(/[.!?,;:]+$/, "");
  return t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}...` : t;
};
