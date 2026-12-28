import { newId } from "../util/misc.js";

/**
 * The rules ADA keeps in your Discord server, as plain arithmetic: which words break the rules, what
 * counts as spam, points and levels, whose birthday it is. Nothing here talks to Discord.
 */
export interface DiscordSettings {
  on: boolean;
  token: string;
  /** the server she looks after ("" = the only one the bot is in) */
  guild: string;
  /** moderators' channel: strikes and timeouts are reported there */
  modChannel: string;
  /** what happens in the server is written here */
  logChannel: string;
  words: { on: boolean; common: boolean; list: string[]; strikes: number; expireDays: number; timeoutMinutes: number };
  spam: { on: boolean; score: number; seconds: number; timeoutMinutes: number };
  welcome: { on: boolean; channel: string; text: string };
  goodbye: { on: boolean; channel: string; text: string };
  /** given to everyone who joins */
  joinRoles: string[];
  levels: { on: boolean; channel: string; text: string; rewards: { level: number; role: string }[]; quiet: string[] };
  birthdays: { on: boolean; channel: string; at: string; text: string };
  /** joining one of these voice channels makes a room of your own */
  rooms: string[];
  /** banned the moment they join */
  blocked: { id: string; note: string }[];
}

export const DEFAULT_DISCORD: DiscordSettings = {
  on: false,
  token: "",
  guild: "",
  modChannel: "",
  logChannel: "",
  words: { on: false, common: true, list: [], strikes: 3, expireDays: 30, timeoutMinutes: 60 },
  spam: { on: false, score: 100, seconds: 30, timeoutMinutes: 10 },
  welcome: { on: false, channel: "", text: "Welcome to {server}, {mention}! You're member number {members}." },
  goodbye: { on: false, channel: "", text: "{name} has left. Take care!" },
  joinRoles: [],
  levels: { on: false, channel: "", text: "{mention} reached level {level}!", rewards: [], quiet: [] },
  birthdays: { on: false, channel: "", at: "09:00", text: "Happy birthday, {mention}! Have a wonderful day." },
  rooms: [],
  blocked: [],
};

const idOf = (x: unknown) => (typeof x === "string" && /^\d{5,25}$/.test(x.trim()) ? x.trim() : "");
const ids = (x: unknown, max = 25) => [...new Set((Array.isArray(x) ? x : []).map(idOf).filter(Boolean))].slice(0, max);
const num = (x: unknown, d: number, lo: number, hi: number) => (x !== null && x !== "" && Number.isFinite(Number(x)) ? Math.max(lo, Math.min(hi, Math.round(Number(x)))) : d);
const line = (x: unknown, d: string, max = 1500) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : d);

export function normDiscord(x: any): DiscordSettings {
  const d = DEFAULT_DISCORD;
  const post = (v: any, was: { text: string }) => ({ on: v?.on === true, channel: idOf(v?.channel), text: line(v?.text, was.text) });
  return {
    on: x?.on === true,
    token: typeof x?.token === "string" ? x.token.trim().replace(/^Bot\s+/i, "").slice(0, 200) : "",
    guild: idOf(x?.guild),
    modChannel: idOf(x?.modChannel),
    logChannel: idOf(x?.logChannel),
    words: {
      on: x?.words?.on === true,
      common: x?.words?.common !== false,
      list: [...new Set((Array.isArray(x?.words?.list) ? x.words.list : []).filter((w: unknown) => typeof w === "string").map((w: string) => w.trim().toLowerCase().slice(0, 60)).filter((w: string) => w.replace(/[*"\s]/g, "").length >= 2))].slice(0, 200) as string[],
      strikes: num(x?.words?.strikes, d.words.strikes, 1, 20),
      expireDays: num(x?.words?.expireDays, d.words.expireDays, 0, 365),
      timeoutMinutes: num(x?.words?.timeoutMinutes, d.words.timeoutMinutes, 1, 40_000),
    },
    spam: { on: x?.spam?.on === true, score: num(x?.spam?.score, d.spam.score, 30, 1000), seconds: num(x?.spam?.seconds, d.spam.seconds, 5, 600), timeoutMinutes: num(x?.spam?.timeoutMinutes, d.spam.timeoutMinutes, 1, 40_000) },
    welcome: post(x?.welcome, d.welcome),
    goodbye: post(x?.goodbye, d.goodbye),
    joinRoles: ids(x?.joinRoles, 10),
    levels: {
      ...post(x?.levels, d.levels),
      rewards: (Array.isArray(x?.levels?.rewards) ? x.levels.rewards : []).map((r: any) => ({ level: num(r?.level, 0, 0, 500), role: idOf(r?.role) })).filter((r: any) => r.level && r.role).slice(0, 25),
      quiet: ids(x?.levels?.quiet),
    },
    birthdays: { ...post(x?.birthdays, d.birthdays), at: /^([01]\d|2[0-3]):[0-5]\d$/.test(x?.birthdays?.at) ? x.birthdays.at : d.birthdays.at },
    rooms: ids(x?.rooms, 10),
    blocked: (Array.isArray(x?.blocked) ? x.blocked : []).map((b: any) => ({ id: idOf(b?.id), note: line(b?.note, "", 80) })).filter((b: any) => b.id).slice(0, 200),
  };
}

/* ---------------- words ---------------- */

/** Everyday swear words, for the switch in Settings. Anything worse is for your own list. */
const COMMON = ["fuck*", "*fucker*", "shit", "shitty", "bullshit", "bitch*", "asshole*", "bastard", "dickhead*", "wanker*", "twat"];

const LOOKS: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", $: "s", "5": "s", "7": "t", "+": "t" };
/** How a word sounds, whatever it's dressed up as: "F.U.C.K", "$h1t", "shiiiit". */
export function plainWord(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u200b-\u200f\ufeff]/g, "")
    .toLowerCase()
    .replace(/[@401!|3$57+]/g, (c) => LOOKS[c] ?? c)
    .replace(/(\p{L})\1+/gu, "$1");
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Does this message have one of the words? A plain word matches itself and its plural; `word*` also
 * longer words that start with it; `*word*` anywhere; `"exact words"` just so.
 */
export function badWord(text: string, list: string[], common = false): string | null {
  // links and custom emoji aren't words; characters nobody can see are no disguise
  const clean = text.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "").replace(/https?:\/\/\S+|<a?:\w+:\d+>|<[@#][!&]?\d+>/g, " ");
  // letters spelled out one by one: "f u c k", "f.u.c.k"
  const joined = clean.replace(/(?<![\p{L}\p{N}])(?:[\p{L}\d@$!][\s._*-]+){2,}[\p{L}\d@$!](?![\p{L}\p{N}])/gu, (m) => m.replace(/[\s._*-]+/g, ""));
  const words = ` ${joined.split(/[^\p{L}\p{N}@$!|+'’-]+/u).map((w) => plainWord(w.replace(/^[-'!+|]+|[-'!+|]+$/g, ""))).join(" ")} `;
  for (const entry of [...list, ...(common ? COMMON : [])]) {
    const exact = /^"(.+)"$/.exec(entry);
    if (exact) {
      if (new RegExp(`(?<![\\p{L}\\p{N}])${esc(exact[1])}(?![\\p{L}\\p{N}])`, "iu").test(clean)) return entry;
      continue;
    }
    const core = entry.replace(/^\*+|\*+$/g, "");
    const w = core.split(/\s+/).map((x) => esc(plainWord(x))).join("\\s+");
    if (!w) continue;
    const any = "[\\p{L}\\p{N}'’-]*";
    if (new RegExp(`\\s${/^\*/.test(entry) ? any : ""}${w}${/\*$/.test(entry) ? any : "(?:e?s|z)?"}\\s`, "u").test(words)) return entry;
  }
  return null;
}

export interface Strike {
  id: string;
  user: string;
  at: number;
  why: string;
  /** it led to a timeout: the time was served, so it no longer counts */
  spent?: boolean;
}
/** The strikes that still count. */
export const standing = (all: Strike[], user: string, expireDays: number, now = Date.now()) => all.filter((s) => s.user === user && !s.spent && (!expireDays || now - s.at < expireDays * 86_400_000));
export const strike = (user: string, why: string, now = Date.now()): Strike => ({ id: newId("s_"), user, at: now, why });

/* ---------------- spam ---------------- */

export interface Said {
  id: string;
  channel: string;
  at: number;
  text: string;
  files: string[];
  mentions: number;
}

const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function likeness(a: string, b: string): number {
  const x = letters(a),
    y = letters(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const pairs = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const p = pairs(x),
    q = pairs(y);
  if (p.size < 4 || q.size < 4) return 0;
  let n = 0;
  for (const k of p) if (q.has(k)) n++;
  return (2 * n) / (p.size + q.size);
}

/** How much like spam someone's recent messages look. 100 is five identical messages in a row. */
export function spamScore(recent: Said[]): number {
  let score = 0;
  recent.forEach((m, i) => {
    const before = recent.slice(0, i);
    // a quick run of short messages is how people chat: it counts, but little
    if (i >= 4) score += 8;
    const same = before.some((b) => likeness(b.text, m.text) === 1 && letters(m.text).length > 1);
    if (same) score += 25;
    else if (before.some((b) => likeness(b.text, m.text) > 0.82)) score += 16;
    if (m.files.length && before.some((b) => b.files.some((f) => m.files.includes(f)))) score += 25;
    // the same thing in several channels
    if (same && before.some((b) => b.channel !== m.channel)) score += 15;
    const caps = m.text.replace(/[^\p{L}]/gu, "");
    if (caps.length >= 12 && caps.replace(/[^\p{Lu}]/gu, "").length / caps.length > 0.8) score += 8;
    if (m.mentions > 4) score += Math.min(60, (m.mentions - 4) * 10);
  });
  return score;
}

/* ---------------- levels ---------------- */

/** Points for a message: a real sentence is worth more than "ok". */
export const pointsFor = (text: string) => Math.min(20, 5 + letters(text).split(" ").filter(Boolean).length);
/** Level 1 at 100 points, 2 at 300, 3 at 600: each one asks for a hundred more than the last. */
export const pointsAt = (level: number) => 50 * level * (level + 1);
export function levelOf(points: number): number {
  let l = 0;
  while (pointsAt(l + 1) <= points) l++;
  return l;
}

/* ---------------- birthdays ---------------- */

export interface Birthday {
  who: string;
  month: number;
  day: number;
  year?: number;
}
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export const validDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

/** "14 March", "March 14th 1996", "1996-03-14", "14/3": day first when it's all numbers. */
export function parseDate(s: string): Omit<Birthday, "who"> | null {
  const t = s.toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/g, "$1").replace(/\b(?:the|of|on)\b/g, " ").replace(/,/g, " ").replace(/\s+/g, " ").trim();
  let d = 0,
    m = 0,
    y = 0;
  let k = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (k) [y, m, d] = [Number(k[1]), Number(k[2]), Number(k[3])];
  else if ((k = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?$/.exec(t))) [d, m, y] = [Number(k[1]), Number(k[2]), Number(k[3] ?? 0)];
  else {
    const word = /[a-z]{3,}/.exec(t)?.[0] ?? "";
    m = word ? MONTHS.findIndex((x) => x.startsWith(word)) + 1 : 0;
    const nums = [...t.matchAll(/\d+/g)].map((x) => Number(x[0]));
    d = nums.find((n) => n <= 31) ?? 0;
    y = nums.find((n) => n > 1000) ?? 0;
    if (!m || t.replace(word, "").replace(/\d+/g, "").trim()) return null;
  }
  if (!validDay(m, d)) return null;
  return { month: m, day: d, ...(y > 1900 && y <= new Date().getFullYear() ? { year: y } : {}) };
}
export const sayDate = (b: { month: number; day: number }) => `${b.day} ${MONTHS[b.month - 1].replace(/^\w/, (c) => c.toUpperCase())}`;

/** Whose day is it? Someone born on 29 February has theirs on the 28th in the years between. */
export function isToday(b: { month: number; day: number }, now = new Date()): boolean {
  const leap = new Date(now.getFullYear(), 1, 29).getMonth() === 1;
  const day = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
  return now.getMonth() + 1 === b.month && now.getDate() === day;
}
export const ageOn = (b: { year?: number }, now = new Date()) => (b.year ? now.getFullYear() - b.year : 0);
/** Days until the next one (0: today). */
export function daysUntil(b: { month: number; day: number }, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let y = now.getFullYear(); ; y++) {
    const d = b.month === 2 && b.day === 29 && new Date(y, 1, 29).getMonth() !== 1 ? new Date(y, 1, 28) : new Date(y, b.month - 1, b.day);
    if (d >= today) return Math.round((d.getTime() - today.getTime()) / 86_400_000);
  }
}

/* ---------------- words in messages ---------------- */

/** {mention}, {name}, {server}, {members}, {level}, {age}… filled in; what isn't known stays out. */
export function fillIn(text: string, v: Record<string, string | number | undefined>): string {
  return text.replace(/\{(\w{2,12})\}/g, (m, k: string) => (k.toLowerCase() in v ? String(v[k.toLowerCase()] ?? "") : m)).replace(/[ \t]{2,}/g, " ").trim().slice(0, 1900);
}

export const lasting = (minutes: number) => (minutes < 60 ? `${minutes} minute${minutes === 1 ? "" : "s"}` : minutes < 1440 ? `${Math.round(minutes / 60)} hour${Math.round(minutes / 60) === 1 ? "" : "s"}` : `${Math.round(minutes / 1440)} day${Math.round(minutes / 1440) === 1 ? "" : "s"}`);
