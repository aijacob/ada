import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { listAsk } from "../platform/lists.js";
import { newsAsk } from "../world/news.js";
import { weatherAsk } from "../hands/weather.js";
import { briefAsk } from "./briefing.js";

/**
 * Noticing habits: when you ask for the same thing around the same time on several days, ADA offers,
 * once, to do it by herself. Only the request, the day and the time are kept, and only for requests
 * that make sense on a schedule (the weather, your calendar, the news, opening an app).
 */
export interface Habit {
  said: string;
  /** days it was asked, with the minute of the day */
  days: { day: string; at: number }[];
  /** "no" and "yes" are both final: ADA doesn't ask twice */
  answered?: "yes" | "no" | "asked";
}

const key = (s: string) => s.toLowerCase().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/, "").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Could this run on its own every day? */
export function routineLike(text: string): boolean {
  const k = key(text);
  if (!k || k.split(" ").length > 9) return false;
  if (weatherAsk(text) || newsAsk(text) || briefAsk(text)) return true;
  const l = listAsk(text);
  if (l) return l.action === "show";
  return /^(?:what(?:s| is) on my calendar|whats my (?:day|schedule|agenda)|do i have any meetings|check my (?:e ?mail|inbox)|any (?:new |unread )?e ?mails?)(?: today| tomorrow)?$/.test(k) || /^(?:open|launch|start) [\p{L}\p{N} ]{2,30}$/u.test(k);
}

const DAY = 86_400_000;

export class Habits {
  private file: JsonFile<Record<string, Habit>>;

  constructor(dataDir: string) {
    this.file = new JsonFile(join(dataDir, "habits.json"), {});
  }

  /** Note a request. Returns an offer when it has become a habit: four days out of the last ten, at about the same time. */
  note(text: string, now = Date.now()): { said: string; time: string; days: number } | null {
    if (!routineLike(text)) return null;
    const k = key(text);
    const all = this.file.value;
    const h = (all[k] ??= { said: text.trim().slice(0, 160), days: [] });
    const d = new Date(now);
    const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (!h.days.some((x) => x.day === day)) h.days.push({ day, at: d.getHours() * 60 + d.getMinutes() });
    h.days = h.days.filter((x) => now - new Date(x.day.replace(/-/g, "/")).getTime() < 11 * DAY).slice(-14);
    const names = Object.keys(all);
    if (names.length > 300) for (const n of names.slice(0, 100)) if (!all[n].answered) delete all[n];
    this.file.touch();
    if (h.answered || h.days.length < 4) return null;
    const mins = h.days.map((x) => x.at).sort((a, b) => a - b);
    // the four closest together: a habit has its hour
    let best = Infinity,
      from = 0;
    for (let i = 0; i + 3 < mins.length; i++) if (mins[i + 3] - mins[i] < best) (best = mins[i + 3] - mins[i]), (from = i);
    if (best > 100) return null;
    h.answered = "asked";
    const at = Math.round(mins[from + 1] / 5) * 5;
    return { said: h.said, time: `${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`, days: h.days.length };
  }

  answer(text: string, a: "yes" | "no") {
    const h = this.file.value[key(text)];
    if (h) h.answered = a;
    this.file.touch();
  }

  clear() {
    this.file.value = {};
    this.file.touch();
  }

  flush() {
    this.file.flush();
  }
}
