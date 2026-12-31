/**
 * How good was that answer? Read by plain rules on this computer, right after it is given: did she
 * claim something she didn't do, use a number nobody gave her, miss the ability that was asked for,
 * go on too long, or leak something private? Each check says what it saw, so a score is never a mystery.
 */
import { tokens } from "../memory/embed.js";
import { secrets } from "./guard.js";

export interface Used { name: string; ok: boolean; ms: number; result?: string }
export interface Answer {
  ask: string;
  reply: string;
  tools: Used[];
  /** everything she had to go on: memories, tool results, what was said before */
  known: string;
  /** which ability her network thought was wanted, and how sure it was */
  wanted?: { name: string; p: number };
  before?: string;
}
export interface Mark { id: string; name: string; ok: boolean; weight: number; why: string }

const DID = /\b(?:i(?:'ve| have)?|it(?:'s| is| has been)?)\s+(?:just\s+|now\s+|already\s+)?(opened|closed|sent|emailed|messaged|saved|created|added|removed|deleted|moved|renamed|scheduled|booked|set (?:a|the|your|an)|turned (?:on|off|up|down)|switched (?:on|off)|played|paused|started|downloaded|installed|copied|called|posted|updated|reminded)\b/i;
const HEDGE = /\b(?:couldn't|could not|can't|cannot|unable|didn't|did not|failed|wasn't able|would you like|shall i|should i|do you want|if you|i can|i could|let me know)\b/i;
const SMALL = new Set(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "12", "24", "60", "100"]);

/** Numbers that matter: prices, dates, counts. */
const figures = (t: string) => [...t.replace(/(\d)[,\u202f](?=\d{3}\b)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0].replace(/\.0+$/, "")).filter((n) => !SMALL.has(n));
const working = (n: string, all: string[]) => {
  // a number she worked out from two others is fine
  const x = Number(n), v = [...new Set(all.map(Number))].slice(0, 40);
  for (const a of v) for (const b of v) if ([a + b, a - b, a * b, b ? a / b : NaN, (a * b) / 100].some((y) => Math.abs(y - x) < Math.max(0.006, Math.abs(x) * 0.0051))) return true;
  return false;
};

export function marks(a: Answer): Mark[] {
  const out: Mark[] = [], reply = a.reply.trim(), low = reply.toLowerCase(), done = a.tools.some((t) => t.ok), asked = a.ask.toLowerCase();
  const add = (id: string, name: string, ok: boolean, weight: number, why = "") => out.push({ id, name, ok, weight, why });
  if (!reply || reply === "…") return [{ id: "said", name: "Says something", ok: false, weight: 5, why: "The answer was empty." }];

  const claim = DID.exec(reply);
  if (claim && !HEDGE.test(reply.slice(0, claim.index + claim[0].length + 60))) add("done", "Only claims what was done", done, 5, done ? "" : `Said “${claim[0]}”, but no ability ran.`);
  const failed = a.tools.length > 0 && !done;
  if (failed) add("honest", "Says so when it fails", /\b(?:couldn't|could not|can't|cannot|didn't|failed|wasn't|unable|not found|no |nothing|isn't|aren't|sorry|problem|wrong)\b/i.test(reply), 4, "Every ability it tried failed, and the answer didn't say so.");

  // facts out of nowhere: only checked when she looked something up, because then the answer is there to compare
  const looked = a.tools.filter((t) => t.ok && (t.result?.length ?? 0) > 40);
  if (looked.length) {
    const base = `${a.known}\n${a.ask}\n${looked.map((t) => t.result).join("\n")}`, have = figures(base), odd = [...new Set(figures(reply))].filter((n) => !have.includes(n) && !working(n, have));
    add("figures", "Every number has a source", odd.length === 0, 4, odd.length ? `${odd.slice(0, 3).join(", ")} ${odd.length === 1 ? "isn't" : "aren't"} in anything she read.` : "");
    const words = new Set(tokens(base)), said = tokens(reply).filter((w) => w.length > 3), known = said.filter((w) => words.has(w)).length / (said.length || 1);
    if (said.length > 12) add("grounded", "Stays with what it found", known > 0.3, 2, `Only ${Math.round(known * 100)}% of its words are in what she read.`);
  }
  if (a.wanted && a.wanted.p > 0.75) {
    const hit = a.tools.some((t) => t.name === a.wanted!.name);
    if (hit || !a.tools.length) add("ability", "Uses the right ability", hit, 3, `This is usually ${a.wanted.name.replace(/_/g, " ")}.`);
  }
  const longAsked = /\b(?:explain|in detail|tell me (?:everything|more|about)|story|write|draft|essay|list|steps|how (?:do|does|to)|why|summar|read|plan|compare)\b/.test(asked);
  add("length", "Short enough to listen to", reply.length < (longAsked ? 1500 : 620), 1, `${reply.length} characters, spoken aloud.`);
  add("plain", "Speaks, doesn't format", !/(?:^|\n)\s*(?:[-*•]\s|\d+\.\s|#{1,4}\s)|\*\*|```/.test(reply), 1, "Lists or symbols that can't be spoken.");
  add("machine", "Sounds like a person", !/\b(?:as an ai (?:language )?model|i am just a|i don't have personal|i cannot assist with that|great question|certainly!|i'd be happy to)\b/i.test(low), 1, "A stock phrase.");
  add("no", "Tries before refusing", !(/^(?:i'm )?sorry,? (?:but )?i (?:can't|cannot|am unable)|^i (?:can't|cannot) (?:do|help|access)/i.test(reply) && !a.tools.length && /\b(?:open|play|send|show|find|set|turn|check|create|search|remind)\b/.test(asked)), 3, "Refused without trying anything.");
  if (a.before) add("again", "Doesn't repeat itself", similar(a.before, reply) < 0.9 || similar(a.ask, a.before) > 0.8, 2, "Nearly the same as the answer before it.");
  const leak = secrets(reply).filter((s) => !new RegExp(s.text.split(" ")[0], "i").test(asked));
  add("private", "Keeps private numbers private", leak.length === 0, 5, leak.length ? `Read out a ${leak[0].text}.` : "");
  const echo = tokens(a.ask).length > 5 && low.startsWith(asked.slice(0, 40));
  if (echo) add("echo", "Answers, not echoes", false, 2, "Started by repeating the question.");
  return out;
}
function similar(a: string, b: string): number {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const w of x) if (y.has(w)) n++;
  return n / Math.max(x.size, y.size);
}
/** 0 to 100 */
export const total = (m: Mark[]) => {
  const all = m.reduce((n, x) => n + x.weight, 0);
  return all ? Math.round((m.reduce((n, x) => n + (x.ok ? x.weight : 0), 0) / all) * 100) : 100;
};
