import { join } from "node:path";
import { ageOn, daysUntil, parseDate, sayDate, type Birthday } from "../discord/rules.js";
import { JsonFile } from "../util/json-store.js";
import { newId, truncate } from "../util/misc.js";

/** The birthdays of people you know: told to ADA once, in the briefing on the day, and a word the day before. */
export interface Known extends Birthday {
  id: string;
}

const cap = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
const plain = (s: string) => s.toLowerCase().replace(/^my /, "").trim();
const whose = (who: string) => (/s$/i.test(who) ? `${who}'` : `${who}'s`);
const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

export class Birthdays {
  private file: JsonFile<{ people: Known[]; told: string }>;
  constructor(dataDir: string, private onChange: () => void = () => {}) {
    this.file = new JsonFile(join(dataDir, "birthdays.json"), { people: [], told: "" });
    if (!Array.isArray(this.file.value.people)) this.file.value.people = [];
  }

  /** The next one first. */
  get list(): Known[] {
    return [...this.file.value.people].sort((a, b) => daysUntil(a) - daysUntil(b));
  }

  set(who: string, date: Omit<Birthday, "who">): Known {
    const name = truncate(cap(who.trim()), 60);
    const had = this.file.value.people.find((p) => plain(p.who) === plain(name));
    const p: Known = { id: had?.id ?? newId("b_"), who: name, ...date };
    this.file.value.people = [...this.file.value.people.filter((x) => x !== had), p].slice(-500);
    this.changed();
    return p;
  }

  find(who: string): Known | undefined {
    const w = plain(who);
    return this.file.value.people.find((p) => plain(p.who) === w) ?? this.file.value.people.find((p) => plain(p.who).split(" ").includes(w));
  }

  remove(id: string): boolean {
    const n = this.file.value.people.length;
    this.file.value.people = this.file.value.people.filter((p) => p.id !== id);
    if (n !== this.file.value.people.length) this.changed();
    return n !== this.file.value.people.length;
  }

  private changed() {
    this.file.touch();
    this.onChange();
  }

  /** One line for the briefing: today's, and tomorrow's so there's time for a present. */
  line(now = new Date()): string {
    const say = (p: Known, when: number) => `${whose(p.who)}${p.year && ageOn(p, now) > 0 ? ` ${ordinal(ageOn(p, when ? new Date(now.getTime() + 86_400_000) : now))}` : ""}`;
    const today = this.list.filter((p) => daysUntil(p, now) === 0);
    const tomorrow = this.list.filter((p) => daysUntil(p, now) === 1);
    const both = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
    return [today.length ? `It's ${both(today.map((p) => say(p, 0)))} birthday today.` : "", tomorrow.length ? `${cap(both(tomorrow.map((p) => say(p, 1))))} birthday is tomorrow.` : ""].filter(Boolean).join(" ");
  }

  /** Something to say once today, or "". */
  due(now = new Date()): string {
    const key = now.toDateString();
    if (this.file.value.told === key) return "";
    const l = this.line(now);
    if (l) {
      this.file.value.told = key;
      this.file.touch();
    }
    return l;
  }

  flush() {
    this.file.flush();
  }
}

export function ordinal(n: number): string {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

export interface BirthdayAsk {
  action: "set" | "when" | "next" | "forget";
  who?: string;
  date?: string;
}

/** "Mum's birthday is on 3 May", "when is Gautham's birthday?", "whose birthday is next?" */
export function birthdayAsk(text: string): BirthdayAsk | null {
  const t = text.trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/i, "").replace(/^(?:remember|note|save)(?: that)? /i, "").replace(/[.!?]+$/, "").replace(/’/g, "'").replace(/\s+/g, " ");
  if (/^(?:whose|which) birthday(?:s)? (?:is|are|comes?) (?:next|coming(?: up)?|soon)$|^(?:what|which|any|list|show(?: me)?|tell me)?(?: the| my)? ?(?:upcoming |coming |next )?birthdays(?: (?:are )?(?:coming up|soon|this month|this week))?$|^who has a birthday (?:soon|next|coming up|this week|this month|today)$/i.test(t)) return { action: "next" };
  let m = /^when(?:'s| is) (.{1,60}?)(?:'s?|s') birthday$/i.exec(t);
  if (m) return { action: "when", who: m[1] };
  m = /^(?:forget|remove|delete) (.{1,60}?)(?:'s?|s') birthday$/i.exec(t);
  if (m) return { action: "forget", who: m[1] };
  m = /^(.{1,60}?)(?:'s?|s') birthday is (?:on )?(?:the )?(.{3,40})$/i.exec(t);
  if (m && parseDate(m[2]) && !/^(?:what|when|who|if)\b/i.test(m[1])) return { action: "set", who: m[1], date: m[2] };
  m = /^(.{1,60}?) (?:was born|has (?:his|her|their|a) birthday) on (?:the )?(.{3,40})$/i.exec(t);
  if (m && parseDate(m[2])) return { action: "set", who: m[1], date: m[2] };
  return null;
}

export function runBirthday(b: Birthdays, a: { action?: string; who?: string; date?: string }): string {
  const who = String(a.who ?? "").trim();
  if (a.action === "set") {
    const d = parseDate(String(a.date ?? ""));
    if (!who) return "Whose birthday?";
    if (!d) return "Which day? Say it like “14 March”.";
    const p = b.set(who, d);
    const n = daysUntil(p);
    return `Noted: ${whose(p.who)} birthday is ${sayDate(p)}${n < 32 ? `, ${inDays(n)}` : ""}. I'll tell you the day before, and on the day.`;
  }
  if (a.action === "when" || a.action === "forget") {
    const p = b.find(who);
    if (!p) return `I don't know ${whose(cap(who || "that person"))} birthday. Tell me: “${cap(who || "Name")}'s birthday is 14 March”.`;
    if (a.action === "forget") return b.remove(p.id), `Forgotten: ${whose(p.who)} birthday.`;
    const n = daysUntil(p);
    return `${whose(p.who)} birthday is ${sayDate(p)}, ${inDays(n)}.`;
  }
  const next = b.list.slice(0, 12);
  if (!next.length) return "I don't know any birthdays yet. Tell me one: “Mum's birthday is 3 May”.";
  return `Next is ${next[0].who}, ${inDays(daysUntil(next[0]))}${next[1] ? `, then ${next[1].who} on ${sayDate(next[1])}` : ""}.\n\n${next.map((p) => `- ${p.who}: ${sayDate(p)} (${inDays(daysUntil(p))})`).join("\n")}`;
}
