/**
 * The briefing: "good morning", "brief me", "what's my day like?". One short spoken round-up of what
 * is actually set up: weather, calendar, reminders, to-dos, mail and headlines. What isn't connected
 * is left out instead of complained about, and no model is needed.
 */
export interface BriefParts {
  now?: Date;
  name?: string;
  weather?: string;
  /** something serious on Earth: near you, or very big */
  world?: string;
  /** null: no calendar connected */
  events?: { title: string; start: number; allDay: boolean; location?: string }[] | null;
  reminders?: { at: number; text: string }[];
  todos?: string[];
  /** "It's mum's birthday today." */
  birthdays?: string;
  /** null: no mail account */
  unread?: number | null;
  inbox?: number;
  news?: string[];
}

export type BriefPart = "weather" | "world" | "calendar" | "birthdays" | "reminders" | "todos" | "mail" | "news";
export const BRIEF_PARTS: BriefPart[] = ["weather", "world", "calendar", "birthdays", "reminders", "todos", "mail", "news"];

/** "Good morning", "brief me", "what's my day like?" */
export function briefAsk(text: string): boolean {
  const t = text.toLowerCase().trim().replace(/[.!?]+$/, "").replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/, "").replace(/[,\s]+(?:ada|aida)$/, "").replace(/\s+/g, " ").replace(/’/g, "'");
  return /^(?:good morning|(?:give me )?(?:my |the |a )?(?:morning |daily |evening )?(?:briefing|brief)|brief me(?: on (?:my|the) day)?|(?:how|what)(?:'s| is|s| does) my day(?: look(?:ing)?)?(?: like)?(?: today)?|what do i have (?:on )?today|run me through my day|start my day)$/.test(t);
}

const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const lc = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The first paragraph is what ADA says; the rest is for the screen. */
export function composeBrief(p: BriefParts): string {
  const now = p.now ?? new Date();
  const h = now.getHours();
  const said: string[] = [`Good ${h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}${p.name ? `, ${p.name}` : ""}.`];
  const shown: string[] = [];
  let knew = 0;
  if (p.birthdays) {
    said.push(p.birthdays);
    shown.push(p.birthdays);
    knew++;
  }
  if (p.weather) {
    said.push(p.weather);
    shown.push(p.weather);
    knew++;
  }
  if (p.events) {
    knew++;
    // what has already finished isn't part of the day ahead
    const left = p.events.filter((e) => e.allDay || e.start > now.getTime() - 10 * 60_000).sort((a, b) => a.start - b.start);
    if (!left.length) said.push(p.events.length ? "Nothing more on your calendar today." : "Your calendar is clear.");
    else {
      const [a, b] = left;
      const at = (e: (typeof left)[number]) => (e.allDay ? `${e.title}, all day` : `${e.title} at ${clock(e.start)}`);
      said.push(`${left.length === 1 ? "One thing on your calendar" : `${left.length} things on your calendar`}: ${at(a)}${b ? `, then ${at(b)}` : ""}${left.length > 2 ? `, and ${left.length - 2} more` : ""}.`);
      shown.push(...left.map((e) => `- ${e.allDay ? "All day" : clock(e.start)}  ${e.title}${e.location ? ` (${e.location})` : ""}`));
    }
  }
  const rem = (p.reminders ?? []).filter((r) => r.at > now.getTime()).sort((a, b) => a.at - b.at);
  if (rem.length) {
    knew++;
    said.push(`${rem.length === 1 ? "A reminder" : `${rem.length} reminders`}: ${list(rem.slice(0, 2).map((r) => `${lc(r.text)} at ${clock(r.at)}`))}.`);
    shown.push(...rem.map((r) => `- ${clock(r.at)}  ${r.text}`));
  }
  if (p.todos?.length) {
    knew++;
    said.push(`On your to-do list: ${list(p.todos.slice(0, 3).map(lc))}${p.todos.length > 3 ? `, plus ${p.todos.length - 3} more` : ""}.`);
    shown.push(...p.todos.slice(0, 12).map((x) => `- ${x}`));
  }
  if (typeof p.unread === "number") {
    knew++;
    said.push(p.unread ? `${p.unread >= 20 ? "Over 20" : p.unread} unread email${p.unread === 1 ? "" : "s"}.` : "No unread email.");
  }
  if (p.inbox) said.push(`${p.inbox} new thing${p.inbox === 1 ? "" : "s"} in my inbox for you.`);
  if (p.world) {
    said.push(p.world);
    shown.push(p.world);
  }
  if (p.news?.length) {
    knew++;
    said.push(`In the news: ${p.news.slice(0, 3).map((x) => x.replace(/[.\s]+$/, "")).join(". ")}.`);
    shown.push(...p.news.map((x) => `- ${x}`));
  }
  if (!knew) said.push("I don't know much about your day yet. Set your city, a calendar or your email in Settings, or just tell me what to put on your to-do list.");
  return `${said.join(" ")}${shown.length ? `\n\n${shown.join("\n")}` : ""}`;
}
