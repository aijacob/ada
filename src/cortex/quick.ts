import { randomInt } from "node:crypto";

/**
 * Small things every assistant should just do, at once and with no model: flip a coin, roll dice, pick a number
 * or one of several things, make a password, and a stopwatch. Whole-sentence matches only, so talk that merely
 * mentions a coin goes on to the brain. The random ones use the system's own random source. Pure apart from that
 * and the clock.
 */
export interface Quick {
  say: string;
  /** shown on screen and never read aloud (a password) */
  show?: string;
}

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, hundred: 100, thousand: 1000 };
const num = (s: string | undefined, d: number): number => {
  if (!s) return d;
  const n = /^\d+$/.test(s) ? Number(s) : NUM[s.toLowerCase()];
  return Number.isFinite(n) ? n : d;
};
const lower = (t: string) =>
  t
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/^(?:(?:hey|ok|okay)[, ]+)?(?:ada|mint)[,.! ]+/, "")
    .replace(/^(?:please |can you |could you |would you )+/, "")
    .replace(/[.!?]+$/, "")
    .replace(/ (?:please|for me)$/, "")
    .trim();

/** letters and digits that can't be mistaken for each other when read or typed */
const CLEAR = "abcdefghjkmnpqrstuvwxyz23456789";

export interface Watch {
  /** when it was started, or null */
  at: number | null;
}

const span = (ms: number): string => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
  return [part(h, "hour"), part(m, "minute"), h ? "" : part(r, "second")].filter(Boolean).join(" ") || "under a second";
};

/** One of the instant tools, or null. `rnd(n)` gives 0 to n-1; `watch` holds the stopwatch between calls. */
export function quick(text: string, watch: Watch, o: { rnd?: (n: number) => number; now?: number } = {}): Quick | null {
  const t = lower(text);
  if (!t || t.length > 160) return null;
  const rnd = o.rnd ?? ((n: number) => randomInt(n));
  const now = o.now ?? Date.now();

  if (/^(?:flip|toss) (?:a |the )?coin$|^heads or tails$/.test(t)) return { say: rnd(2) ? "Heads." : "Tails." };

  let m = t.match(/^roll (?:(a|an|one|two|three|four|five|six|\d{1,2}) )?(?:(\d{1,3})[- ]sided )?(?:dice|die)$/) || t.match(/^roll (?:(a|an|\d{1,2}) ?)?d(\d{1,3})$/);
  if (m) {
    const count = Math.max(1, Math.min(10, num(m[1], 1)));
    const sides = Math.max(2, Math.min(1000, num(m[2], 6)));
    const rolls = Array.from({ length: count }, () => rnd(sides) + 1);
    return { say: count === 1 ? `${rolls[0]}.` : `${rolls.join(", ")}. That makes ${rolls.reduce((a, b) => a + b, 0)}.` };
  }

  m = t.match(/^(?:pick|choose|give me|think of|say) (?:a |any )?(?:random )?number (?:between|from) (-?\d{1,9}) (?:and|to) (-?\d{1,9})$/) || t.match(/^(?:a )?random number (?:between|from) (-?\d{1,9}) (?:and|to) (-?\d{1,9})$/);
  if (m) {
    const a = Math.min(Number(m[1]), Number(m[2])),
      b = Math.max(Number(m[1]), Number(m[2]));
    return { say: `${a + rnd(b - a + 1)}.` };
  }
  if (/^(?:pick|choose|give me|think of|say) (?:a |any )?(?:random )?number$|^(?:a )?random number$/.test(t)) return { say: `${1 + rnd(100)}.` };

  m = t.match(/^(?:pick|choose|decide)(?: one)?(?: for me)?(?: between| from|:)? (.+)$/);
  if (m && /\bor\b|,/.test(m[1])) {
    const options = m[1].split(/\s*,\s*(?:or\s+)?|\s+or\s+/).map((x) => x.trim()).filter(Boolean);
    // "pick up the phone or leave it" is not a choice put to her
    const asked = /^(?:pick|choose|decide)(?: one| for me| between| from|:)/.test(t) || options.every((x) => x.split(" ").length <= 3 && !/^(?:up|out|off|on|it|me|him|her|them|a fight|sides)\b/.test(x));
    if (asked && options.length >= 2 && options.length <= 12 && options.every((x) => x.length <= 40)) return { say: `${options[rnd(options.length)].replace(/^\w/, (c) => c.toUpperCase())}.` };
  }

  if (/^(?:make|generate|create|give me|suggest|i need) (?:me )?(?:a |an )?(?:new |strong |secure |good |random |safe )*(?:password|passphrase|pass phrase)$/.test(t)) {
    // twenty characters out of 31: about a hundred bits, far beyond guessing
    const pass = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => CLEAR[rnd(CLEAR.length)]).join("")).join("-");
    return { say: "It's on your screen: twenty random letters and numbers in four groups. I haven't saved it anywhere and I won't read it out, so put it in your password manager now.", show: pass };
  }

  if (/^(?:start|begin|run) (?:a |the |my )?(?:stopwatch|stop watch|timing|clock)$|^(?:stopwatch|time me|start timing|time this)$/.test(t)) {
    watch.at = now;
    return { say: "Stopwatch running." };
  }
  if (/^(?:stop|end|pause|finish) (?:the |my )?(?:stopwatch|stop watch|timing|clock)$|^(?:stop timing|how long was that)$/.test(t)) {
    if (watch.at === null) return { say: "The stopwatch isn't running." };
    const took = span(now - watch.at);
    watch.at = null;
    return { say: `${took.replace(/^\w/, (c) => c.toUpperCase())}.` };
  }
  if (/^(?:how long (?:has it been|so far)|(?:what'?s|what is) (?:the |my )?(?:stopwatch|stop watch)(?: at| on| say)?|check (?:the |my )?stopwatch|lap)$/.test(t)) {
    if (watch.at === null) return /stopwatch|lap/.test(t) ? { say: "The stopwatch isn't running." } : null;
    return { say: `${span(now - watch.at).replace(/^\w/, (c) => c.toUpperCase())} so far.` };
  }
  return null;
}

/** "Save that", "save your answer as trip notes": what to call the file, or null when it isn't that request. */
export function saveThat(text: string): { name: string } | null {
  const t = lower(text);
  const m = t.match(/^(?:save|keep|store|write) (?:that|this|it|your (?:last )?(?:answer|reply)|the (?:last )?(?:answer|reply)|what you (?:just )?said)(?: down)?(?: (?:to|in|as) (?:a |my )?(?:file|note|notes|document|text file))?(?: (?:as|called|named|under) (.{1,60}))?$/);
  if (!m) return null;
  const name = (m[1] ?? "").replace(/^(?:a |the |my )/, "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\.(?:txt|md)$/i, "").replace(/\s+/g, " ").trim();
  return { name };
}

/** A file name for a saved answer: the name asked for, or the first words of what was asked. */
export function savedName(asked: string, name: string, at = new Date()): string {
  const base = (name || asked.replace(/[^\p{L}\p{N} ]+/gu, " ").trim().split(/\s+/).slice(0, 6).join(" ") || "ADA answer").slice(0, 60).trim();
  const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  return `${base.replace(/^\p{Ll}/u, (c) => c.toUpperCase())} ${day}.txt`;
}
