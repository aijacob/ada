/**
 * How she says it. Two things a voice model doesn't do by itself: reading what is written the way a person would
 * say it ("AED 250" as "250 dirhams", "v1.12" as "version 1 point 12", her own name as a word and not three
 * letters), and pacing: a little slower for numbers and for hard moments, a breath after a full stop, quicker for
 * a "Done." Each character has her own manner. English; other languages pass through. Pure, shared with the window.
 */
export type Manner = "steady" | "lively" | "warm";
export const MANNERS: Manner[] = ["steady", "lively", "warm"];

const plural = (n: string, one: string, many: string) => (Number(n.replace(/,/g, "")) === 1 ? one : many);
/** before the amount, after the amount (codes only), one, many, the small coin */
const MONEY: [string, string, string, string, string][] = [
  ["AED|Dhs?\\.?|DH", "AED|Dhs?|dhs?", "dirham", "dirhams", "fils"],
  ["EUR|€", "EUR|€", "euro", "euros", "cents"],
  ["INR|Rs\\.?|₹", "INR", "rupee", "rupees", "paise"],
  ["USD|US\\$", "USD", "dollar", "dollars", "cents"],
  ["GBP", "GBP", "pound", "pounds", "pence"],
  ["SAR", "SAR", "riyal", "riyals", "halalas"],
  ["JPY|¥", "JPY", "yen", "yen", ""],
];
const UNITS: [string, string, string][] = [
  ["km/h", "kilometre per hour", "kilometres per hour"],
  ["kph", "kilometre per hour", "kilometres per hour"],
  ["mph", "mile per hour", "miles per hour"],
  ["km", "kilometre", "kilometres"],
  ["cm", "centimetre", "centimetres"],
  ["mm", "millimetre", "millimetres"],
  ["kg", "kilo", "kilos"],
  ["mg", "milligram", "milligrams"],
  ["ml", "millilitre", "millilitres"],
  ["lbs", "pound", "pounds"],
  ["lb", "pound", "pounds"],
  ["GB", "gigabyte", "gigabytes"],
  ["MB", "megabyte", "megabytes"],
  ["KB", "kilobyte", "kilobytes"],
  ["TB", "terabyte", "terabytes"],
  ["ms", "millisecond", "milliseconds"],
  ["mins", "minute", "minutes"],
  ["min", "minute", "minutes"],
  ["hrs", "hour", "hours"],
  ["hr", "hour", "hours"],
  ["secs", "second", "seconds"],
  ["sec", "second", "seconds"],
  ["fps", "frame a second", "frames a second"],
  ["px", "pixel", "pixels"],
];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const TLD = "com|org|net|io|ai|ae|in|co|uk|dev|app|me|edu|gov|info|tv|store|online";
const NUM = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";

/** Written text, the way a person would say it aloud. */
export function sayItRight(text: string): string {
  let x = ` ${text} `;
  // her own name is a word
  x = x.replace(/\bA\.D\.A\.?(?=[\s,.!?'’])/g, "Ada").replace(/\bADA\b/g, "Ada");
  // emoji and decoration say nothing
  x = x.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "");
  x = x.replace(/\s[—–]\s|—/g, ", ").replace(/\s*…\s*|\s*\.{3,}\s*/g, "… ");
  // mail addresses and sites
  x = x.replace(/\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b/g, (_m, a: string, b: string) => `${a.replace(/\./g, " dot ")} at ${b.replace(/\./g, " dot ")}`);
  x = x.replace(new RegExp(`\\b([a-z0-9-]{2,})\\.(${TLD})\\b(?!\\.\\w)`, "gi"), "$1 dot $2");
  // dates written for machines
  x = x.replace(/\b(20\d\d|19\d\d)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, (_m, y: string, mo: string, d: string) => `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}`);
  // versions: v1.12.0
  x = x.replace(/(?:\bversion\s+)?\bv(\d+(?:\.\d+)+)\b/gi, (_m, v: string) => `version ${v.split(".").join(" point ")}`);
  x = x.replace(/\b(\d+)\.(\d+)\.(\d+)\b/g, "$1 point $2 point $3");
  // telephone numbers, digit by digit in their groups
  x = x.replace(/(?<![\w.])\+?\d[\d ()-]{7,}\d(?!\w|\.\d)/g, (m) => {
    const digits = m.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15 || /^\d{1,3}(?:,\d{3})+$/.test(m.trim())) return m;
    if (!/[ ()-]/.test(m.trim()) && !m.startsWith("+") && digits.length < 10) return m;
    const groups = m.replace(/^\+/, "").split(/[ ()-]+/).filter(Boolean);
    return `${m.startsWith("+") ? "plus " : ""}${(groups.length > 1 ? groups : digits.match(/\d{1,3}/g)!).map((g) => g.split("").join(" ")).join(", ")}`;
  });
  // money
  for (const [before, after, one, many, small] of MONEY) {
    const say = (n: string) => {
      const [whole, frac] = n.replace(/,/g, "").split(".");
      const cents = frac ? Number(frac.padEnd(2, "0").slice(0, 2)) : 0;
      return `${whole} ${plural(whole, one, many)}${cents && small ? ` ${cents}` : ""}`;
    };
    const big = (b: string) => (/^(?:k|thousand)$/i.test(b) ? "thousand" : /^(?:m|million)$/i.test(b) ? "million" : "billion");
    x = x.replace(new RegExp(`(?<![\\w])(?:${before})\\s?(${NUM})(?:\\s?(k|thousand|m|million|bn|billion)\\b)?`, "g"), (_m, n: string, b?: string) => (b ? `${n} ${big(b)} ${many}` : say(n)));
    x = x.replace(new RegExp(`(${NUM})\\s?(?:${after})(?![\\w])`, "g"), (_m, n: string) => say(n));
  }
  // 5k, 2.5M, 3bn
  x = x.replace(/\b(\d+(?:\.\d+)?)\s?(k|bn)\b/g, (_m, n: string, u: string) => `${n} ${u === "k" ? "thousand" : "billion"}`).replace(/\b(\d+(?:\.\d+)?)M\b/g, "$1 million");
  // per cent, degrees, units
  x = x.replace(new RegExp(`(${NUM})\\s?%`, "g"), "$1 percent");
  x = x.replace(new RegExp(`(-?${NUM})\\s?°\\s?C\\b`, "g"), "$1 degrees Celsius").replace(new RegExp(`(-?${NUM})\\s?°\\s?F\\b`, "g"), "$1 degrees Fahrenheit").replace(new RegExp(`(-?${NUM})\\s?°`, "g"), "$1 degrees");
  for (const [u, one, many] of UNITS) x = x.replace(new RegExp(`(${NUM})\\s?${u.replace("/", "\\/")}(?![\\w/])`, "g"), (_m, n: string) => `${n} ${plural(n, one, many)}`);
  // sizes and sums
  x = x.replace(/\b(\d+)\s?[x×]\s?(\d+)\b/g, "$1 by $2");
  x = x.replace(/\b24\/7\b/g, "twenty-four seven").replace(/(?<![\d/])1\/2(?![\d/])/g, "a half").replace(/(?<![\d/])1\/4(?![\d/])/g, "a quarter").replace(/(?<![\d/])3\/4(?![\d/])/g, "three quarters");
  x = x.replace(/(\d)\s?\+\s?(\d)/g, "$1 plus $2").replace(/(\d)\s?=\s?(\d)/g, "$1 equals $2");
  x = x.replace(/(?<=\s)~\s?(?=\d)/g, "about ").replace(/(?<=\s)#(?=\d)/g, "number ").replace(/\bNo\.\s?(?=\d)/g, "number ");
  x = x.replace(/(?<=\s)>\s?(?=\d)/g, "more than ").replace(/(?<=\s)<\s?(?=\d)/g, "less than ").replace(/\s?(?:→|->|=>)\s?/g, " to ");
  // clock times
  x = x.replace(/\b(\d{1,2})(?::([0-5]\d))?\s?([ap])\.?m\.?(?=[\s,.!?])/gi, (_m, h: string, mi: string | undefined, ap: string) => `${h}${mi && mi !== "00" ? ` ${mi[0] === "0" ? `oh ${mi[1]}` : mi}` : ""} ${ap.toUpperCase()} M`);
  // short forms
  x = x.replace(/\be\.g\.,?/gi, "for example,").replace(/\bi\.e\.,?/gi, "that is,").replace(/\bvs\.?(?=\s)/gi, "versus").replace(/\bapprox\.?(?=\s)/gi, "about").replace(/\bw\/o\b/gi, "without").replace(/\bw\/(?=\s?\w)/gi, "with ").replace(/\betc\.?(?=[\s,.!?])/gi, "and so on");
  x = x.replace(/\s&\s/g, " and ").replace(/\band\/or\b/gi, "and or").replace(/(?<![\w/.])([a-z]{3,})\/([a-z]{3,})(?![\w/.])/g, "$1 or $2");
  // brackets become a short aside
  x = x.replace(/\s*\(([^()]{1,80})\)/g, ", $1,").replace(/,\s*([.!?])/g, "$1").replace(/,\s*,/g, ",");
  return x.replace(/\s+/g, " ").replace(/\s+([,.!?…])/g, "$1").trim();
}

export interface Delivery {
  /** multiply the voice's own speed by this */
  rate: number;
  /** quiet after the sentence, in milliseconds */
  pause: number;
}

const HARD = /\b(?:sorry|i'm so sorry|that sounds|that's (?:a lot|hard|heavy|rough)|take your time|i'm here|no rush|breathe|it's okay|it is okay|you're not alone|that hurts|loss|grief|scared|afraid|alone)\b/i;

/** The pace of one sentence, and the breath after it. */
export function delivery(sentence: string, manner: Manner = "warm", o: { gentle?: boolean } = {}): Delivery {
  const s = sentence.trim();
  const words = s.split(/\s+/).filter(Boolean).length;
  let rate = manner === "lively" ? 1.04 : manner === "steady" ? 0.98 : 0.96;
  // the voice leaves a little quiet at the end of a sentence itself: this is what comes on top
  let pause = manner === "lively" ? 80 : manner === "steady" ? 120 : 150;
  const end = (s.match(/([.!?…:])["')\]]*$/) || [])[1] ?? "";
  if (end === "?") (rate *= 0.985), (pause += 50);
  else if (end === "!") (rate *= manner === "lively" ? 1.03 : 1.01), (pause -= 30);
  else if (end === "…") (rate *= 0.96), (pause += 220);
  else if (end === ":") pause += 60;
  // a quick word is quick; a long sentence must not drag
  if (words <= 3) (rate *= 1.03), (pause -= 40);
  else if (words > 24) rate *= 1.02;
  // figures and spelled-out things want to be caught
  const figures = (s.match(/\d+/g) ?? []).length;
  if (figures >= 2) rate *= 0.95;
  else if (figures === 1 && words <= 8) rate *= 0.97;
  if (/ dot | at .* dot |, \d(?: \d)+/.test(s)) rate *= 0.92;
  // hard moments: slower, with room
  if (o.gentle || HARD.test(s)) (rate *= manner === "lively" ? 0.93 : 0.95), (pause += 160);
  return { rate: Math.round(Math.max(0.84, Math.min(1.12, rate)) * 1000) / 1000, pause: Math.round(Math.max(40, Math.min(900, pause))) };
}
