import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { JsonFile, readJson } from "../util/json-store.js";
import { truncate } from "../util/misc.js";

/**
 * The day timeline: which app and window was in front, and when. It answers "what was I doing at
 * three?", "how long was I in Excel today?" and "what was that page about visas?".
 *
 * Off until you turn it on. Only window titles are kept, never a picture or what you type; private
 * browser windows, password managers and anything you hide are skipped; it stays on this computer
 * and older days are deleted by themselves.
 */
export interface Span {
  /** start and end, ms */
  s: number;
  e: number;
  app: string;
  title: string;
}

export interface TimelineSettings {
  on: boolean;
  /** days kept */
  days: number;
  /** words: a window with one of these in its title or app is never recorded */
  hide: string[];
}

export const DEFAULT_TIMELINE: TimelineSettings = { on: false, days: 14, hide: [] };

const PRIVATE = /\b(inprivate|incognito|private browsing|private window)\b|privater modus|تصفح متخف/i;
const SECRET_APPS = /1password|bitwarden|keepass|lastpass|dashlane|proton ?pass|nordpass|keychain|authenticator|credential/i;
const BANK = /\b(net ?bank|online banking|internet banking|bank login)\b/i;

/** Program names as people say them. */
const APPS: Record<string, string> = {
  chrome: "Chrome", "google chrome": "Chrome", "google-chrome": "Chrome", msedge: "Edge", "microsoft edge": "Edge", firefox: "Firefox", brave: "Brave", opera: "Opera", safari: "Safari", arc: "Arc",
  winword: "Word", "microsoft word": "Word", excel: "Excel", "microsoft excel": "Excel", powerpnt: "PowerPoint", "microsoft powerpoint": "PowerPoint", onenote: "OneNote", outlook: "Outlook", olk: "Outlook", "microsoft outlook": "Outlook",
  code: "VS Code", "visual studio code": "VS Code", cursor: "Cursor", devenv: "Visual Studio", explorer: "File Explorer", notepad: "Notepad", "ms-teams": "Teams", teams: "Teams", slack: "Slack", zoom: "Zoom", discord: "Discord", spotify: "Spotify",
  "whatsapp.root": "WhatsApp", whatsapp: "WhatsApp", telegram: "Telegram", photoshop: "Photoshop", illustrator: "Illustrator", figma: "Figma", acrobat: "Acrobat", windowsterminal: "Terminal", powershell: "PowerShell", cmd: "Command Prompt",
};
const BROWSERS = new Set(["Chrome", "Edge", "Firefox", "Brave", "Opera", "Safari", "Arc"]);

export function appName(raw: string): string {
  const k = raw.trim().replace(/\.exe$/i, "").toLowerCase();
  return APPS[k] ?? raw.trim().replace(/\.exe$/i, "").replace(/^\w/, (c) => c.toUpperCase()).slice(0, 40);
}

/** A title without the app's own name at the end, or a count of unread things at the front. */
export function cleanTitle(title: string, app: string): string {
  let t = title.replace(/^\(\d+\+?\)\s*/, "").replace(/^[●*•]\s*/, "").trim();
  const tails = [app, "Google Chrome", "Microsoft\u200b Edge", "Microsoft Edge", "Mozilla Firefox", "Brave", "Visual Studio Code", "Microsoft Word", "Word", "Excel", "PowerPoint", "Outlook", "Notepad", "File Explorer", "Personal"];
  for (let i = 0; i < 3; i++) for (const x of tails) if (x && new RegExp(`\\s+[-–—|]\\s+${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i").test(t)) t = t.replace(/\s+[-–—|]\s+[^-–—|]*$/, "");
  return truncate(t.replace(/\s+and \d+ more pages?$/i, ""), 140);
}

export function hidden(app: string, title: string, hide: string[]): boolean {
  const both = `${app} ${title}`;
  if (PRIVATE.test(title) || SECRET_APPS.test(both) || BANK.test(title)) return true;
  const low = both.toLowerCase();
  return hide.some((h) => h.trim() && low.includes(h.trim().toLowerCase()));
}

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayStart = (t: number) => new Date(t).setHours(0, 0, 0, 0);
const DAY = 86_400_000;

export class Timeline {
  private dir: string;
  private today: { key: string; file: JsonFile<Span[]> } | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private pausedUntil = 0;

  constructor(dataDir: string, private o: { settings: () => TimelineSettings; look: () => Promise<{ app: string; title: string }>; idle: () => number }) {
    this.dir = join(dataDir, "timeline");
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), 20_000);
    this.timer.unref?.();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  pause(minutes: number) {
    this.pausedUntil = minutes > 0 ? Date.now() + minutes * 60_000 : 0;
  }
  get paused() {
    return this.pausedUntil > Date.now() ? this.pausedUntil : 0;
  }

  private fileFor(now: number): JsonFile<Span[]> {
    const key = dayKey(now);
    if (this.today?.key !== key) {
      this.today?.file.flush();
      mkdirSync(this.dir, { recursive: true });
      this.today = { key, file: new JsonFile<Span[]>(join(this.dir, `${key}.json`), [], 5000) };
      if (!Array.isArray(this.today.file.value)) this.today.file.value = [];
      this.prune(now);
    }
    return this.today.file;
  }

  /** One look at the window in front. */
  async tick(now = Date.now()) {
    if (this.busy || !this.o.settings().on || this.paused) return;
    // away from the computer: nothing is being done
    if (this.o.idle() > 180) return;
    this.busy = true;
    try {
      const { app, title } = await this.o.look();
      this.record(app, title, now);
    } finally {
      this.busy = false;
    }
  }

  record(rawApp: string, rawTitle: string, now = Date.now()) {
    const app = appName(rawApp);
    if ((!app && !rawTitle.trim()) || /^(ADA|LockApp|SearchHost|ShellExperienceHost)$/i.test(app) || rawTitle.trim() === "ADA") return;
    if (hidden(app, rawTitle, this.o.settings().hide)) return;
    const title = cleanTitle(rawTitle, app);
    const file = this.fileFor(now);
    const last = file.value[file.value.length - 1];
    // still the same thing: the last stretch gets longer
    if (last && last.app === app && last.title === title && now - last.e < 90_000) last.e = now;
    else {
      if (last && now - last.e < 90_000) last.e = now;
      file.value.push({ s: now, e: now + 1000, app, title });
      if (file.value.length > 6000) file.value.splice(0, 1000);
    }
    file.touch();
  }

  private prune(now: number) {
    const oldest = dayKey(now - this.o.settings().days * DAY);
    for (const f of this.files()) if (f < oldest) rmSync(join(this.dir, `${f}.json`), { force: true });
  }
  private files(): string[] {
    if (!existsSync(this.dir)) return [];
    return readdirSync(this.dir).map((f) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f)?.[1] ?? "").filter(Boolean).sort();
  }

  /** What was in front between two moments, cut to fit. */
  between(from: number, to: number): Span[] {
    const out: Span[] = [];
    for (let d = dayStart(from); d <= to; d = dayStart(d + DAY + 7_200_000)) {
      const key = dayKey(d);
      const spans = this.today?.key === key ? this.today.file.value : readJson<Span[]>(join(this.dir, `${key}.json`), []);
      if (Array.isArray(spans)) for (const x of spans) if (x && x.e > from && x.s < to) out.push({ ...x, s: Math.max(x.s, from), e: Math.min(x.e, to) });
    }
    return out;
  }

  days(): string[] {
    return this.files();
  }

  forget(from = 0, to = Date.now()) {
    let n = 0;
    this.flush(); // what's only in memory counts too
    for (const key of this.files()) {
      const start = new Date(`${key}T00:00:00`).getTime();
      if (start + DAY <= from || start >= to) continue;
      if (start >= from && start + DAY <= to) {
        if (this.today?.key === key) this.today = null;
        rmSync(join(this.dir, `${key}.json`), { force: true });
        n++;
        continue;
      }
      const file = this.today?.key === key ? this.today.file : new JsonFile<Span[]>(join(this.dir, `${key}.json`), []);
      // a stretch that reaches into the time to forget is cut there, not lost altogether
      file.value = file.value.flatMap((x) => {
        if (x.e <= from || x.s >= to) return [x];
        n++;
        return [...(x.s < from ? [{ ...x, e: from }] : []), ...(x.e > to ? [{ ...x, s: to }] : [])];
      });
      file.flush();
    }
    return n;
  }

  flush() {
    this.today?.file.flush();
  }
}

// ---------------------------------------------------------------- asking about it

export interface DayAsk {
  kind: "doing" | "spent" | "last" | "find";
  from: number;
  to: number;
  /** how ADA says the time: "this morning", "at 3 pm" */
  when: string;
  app?: string;
  about?: string;
}

/** "this morning", "yesterday afternoon", "at 3 pm", "an hour ago": from, to and how to say it. */
export function partOfDay(said: string, now = Date.now()): { from: number; to: number; when: string } | null {
  const s = said.toLowerCase().trim();
  const y = /\byesterday\b/.test(s);
  const base = dayStart(now) - (y ? DAY : 0);
  const at = (h: number) => new Date(base).setHours(h, 0, 0, 0);
  const clip = (from: number, to: number, when: string) => ({ from, to: Math.min(to, now), when });
  if (/\bmorning\b/.test(s)) return clip(at(5), at(12), y ? "yesterday morning" : "this morning");
  if (/\bafternoon\b/.test(s)) return clip(at(12), at(18), y ? "yesterday afternoon" : "this afternoon");
  if (/\b(evening|night)\b/.test(s)) return clip(at(18), at(24), /last night/.test(s) || y ? "last night" : "this evening");
  if (/\bbefore lunch\b/.test(s)) return clip(at(10), at(13), y ? "yesterday before lunch" : "before lunch");
  if (/\bafter lunch\b/.test(s)) return clip(at(13), at(16), y ? "yesterday after lunch" : "after lunch");
  let m = /\b(?:at|around|about) (\d{1,2})(?::(\d{2}))? ?(a\.?m|p\.?m)?/.exec(s);
  if (m) {
    let h = Number(m[1]);
    if (m[3]?.startsWith("p") && h < 12) h += 12;
    else if (m[3]?.startsWith("a") && h === 12) h = 0;
    // "at 3" in the afternoon means the last 3 o'clock there was, in waking hours
    else if (!m[3] && h >= 1 && h <= 7) h += 12;
    if (h > 23) return null;
    const mid = new Date(base).setHours(h, Number(m[2] ?? 0), 0, 0);
    return clip(mid - 15 * 60_000, mid + 30 * 60_000, `${y ? "yesterday " : ""}around ${((h + 11) % 12) + 1}${m[2] && m[2] !== "00" ? `:${m[2]}` : ""} ${h < 12 ? "am" : "pm"}`);
  }
  m = /\b(an?|one|two|three|four|five|\d{1,2}|half an) (minutes?|mins?|hours?|hour) ago\b/.exec(s);
  if (m) {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, "half an": 0.5 }[m[1]] ?? Number(m[1]);
    const mid = now - n * (/^h/.test(m[2]) ? 3_600_000 : 60_000);
    return clip(mid - 10 * 60_000, mid + 10 * 60_000, `${m[1]} ${m[2]} ago`);
  }
  m = /\b(?:in the )?(?:last|past) (?:(\d{1,2}|two|three|four) )?(hours?|minutes?|days?|week)\b/.exec(s);
  if (m) {
    const n = { two: 2, three: 3, four: 4 }[m[1] ?? ""] ?? (Number(m[1]) || 1);
    const unit = /^h/.test(m[2]) ? 3_600_000 : /^m/.test(m[2]) ? 60_000 : /^w/.test(m[2]) ? 7 * DAY : DAY;
    return clip(now - n * unit, now, `in the last ${m[1] ? `${m[1]} ` : ""}${m[2]}`);
  }
  if (/\bthis week\b/.test(s)) return clip(dayStart(now) - ((new Date(now).getDay() + 6) % 7) * DAY, now, "this week");
  if (y) return { from: base, to: base + DAY, when: "yesterday" };
  if (/\btoday\b/.test(s)) return clip(base, now, "today");
  return null;
}

/** A question about the day, or null when it isn't one. */
export function dayAsk(text: string, now = Date.now()): DayAsk | null {
  const t = text.toLowerCase().trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you tell me |tell me |so )*/, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const all = { from: now - 30 * DAY, to: now, when: "" };
  let m = /^what (?:was|were) (?:i|we) (?:doing|working on|looking at|up to|on)\b(.*)$/.exec(t) ?? /^what (?:did|have) i (?:do|work on|get done|done|been doing|been working on|worked on)\b(.*)$/.exec(t) ?? /^what(?:'s| is) my day(?: been)?(?: like)? so far\b(.*)$/.exec(t) ?? /^where did my (?:day|time|morning|afternoon) go\b(.*)$/.exec(t);
  if (m) {
    const word = /where did my (morning|afternoon)/.exec(t)?.[1] ?? "";
    const p = partOfDay(`${m[1]} ${word}`, now) ?? (m[1].trim() ? null : /doing|looking at|up to| on$/.test(t.split(" ").slice(0, 5).join(" ")) && /^what was/.test(t) ? { from: now - 45 * 60_000, to: now, when: "just before this" } : { from: dayStart(now), to: now, when: "today" });
    return p ? { kind: "doing", ...p } : null;
  }
  m = /^how (?:long|much time) (?:did i spend|have i spent|was i|have i been|did i use|have i used)(?: (?:on|in|using|with|working in|working on))? (.{2,60})$/.exec(t);
  if (m) {
    const p = partOfDay(m[1], now) ?? { from: dayStart(now), to: now, when: "today" };
    const app = m[1].replace(/\b(today|yesterday|this (?:morning|afternoon|evening|week)|last night|yesterday (?:morning|afternoon)|(?:in the )?(?:last|past) .*)$/, "").replace(/^(?:on|in|using|with) /, "").trim();
    return app ? { kind: "spent", ...p, app } : null;
  }
  m = /^when did i last (?:use|open|have|see|look at|work on|work in|visit)(?: open)? (.{2,60}?)(?: open)?$/.exec(t);
  if (m) return { kind: "last", ...all, about: m[1] };
  m = /^(?:what was|find|where is|where's|which was) (?:that|the) (?:web ?)?(?:page|site|website|document|doc|file|video|tab|window|article|email|spreadsheet)(?: i (?:had open|was on|was reading|was looking at|saw|opened))?(?: (?:about|on|with|called|for) (.{2,80}?))?((?: (?:yesterday|today|this (?:morning|afternoon|week)|last night))?)$/.exec(t);
  if (m && m[1]) return { kind: "find", ...(partOfDay(m[2] || m[1], now) ?? all), about: m[1].replace(/ (?:yesterday|today|this (?:morning|afternoon|week)|last night)$/, "") };
  return null;
}

export function forLong(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"}`;
  const h = Math.floor(min / 60),
    r = min % 60;
  return `${h} hour${h === 1 ? "" : "s"}${r ? ` ${r} minutes` : ""}`;
}

const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const sum = (xs: Span[]) => xs.reduce((n, x) => n + (x.e - x.s), 0);
function group<K extends "app" | "title">(xs: Span[], by: K): { name: string; app: string; ms: number }[] {
  const m = new Map<string, { name: string; app: string; ms: number }>();
  for (const x of xs) {
    const k = by === "app" ? x.app : `${x.app}\n${x.title}`;
    const g = m.get(k) ?? { name: x[by], app: x.app, ms: 0 };
    g.ms += x.e - x.s;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.ms - a.ms);
}
const about = (spans: Span[], q: string) => {
  const ws = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|about|page|site)$/.test(w));
  return ws.length ? spans.filter((x) => ws.every((w) => `${x.app} ${x.title}`.toLowerCase().includes(w))) : [];
};

/** The answer. The first paragraph is what ADA says; the rest is for the screen. */
export function answerDay(tl: { between(a: number, b: number): Span[] }, q: DayAsk): string {
  const spans = tl.between(q.from, q.to);
  if (q.kind === "spent") {
    const want = q.app!.toLowerCase().replace(/\b(microsoft|google|the|app)\b/g, "").trim();
    const hit = spans.filter((x) => x.app.toLowerCase().includes(want) || (BROWSERS.has(x.app) && x.title.toLowerCase().includes(want)));
    const top = group(hit, "title").filter((g) => g.name).slice(0, 5);
    if (!hit.length) return `I didn't see ${q.app} in front ${q.when}.`;
    return `You spent ${forLong(sum(hit))} in ${q.app!.replace(/^\w/, (c) => c.toUpperCase())} ${q.when}.${top[0] ? ` Mostly ${top[0].name}.` : ""}\n\n${top.map((g) => `- ${g.name} (${forLong(g.ms)})`).join("\n")}`;
  }
  if (q.kind === "last" || q.kind === "find") {
    const hit = about(spans, q.about ?? "");
    if (!hit.length) return `I haven't seen anything about ${q.about}${q.when ? ` ${q.when}` : " in the days I keep"}.`;
    const last = hit[hit.length - 1];
    const d = new Date(last.e);
    const day = dayStart(last.e) === dayStart(Date.now()) ? "today" : dayStart(last.e) === dayStart(Date.now() - DAY) ? "yesterday" : `on ${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`;
    const list = group(hit, "title").slice(0, 8);
    return `${q.kind === "find" ? `That was ${last.title || last.app} in ${last.app}, ` : `You last had ${last.title || last.app} open `}${day} at ${clock(last.e)}.\n\n${list.map((g) => `- ${g.name || g.app} (${g.app}, ${forLong(g.ms)})`).join("\n")}`;
  }
  if (!spans.length || sum(spans) < 60_000) return `I have nothing for ${q.when.replace(/^in /, "")}.`;
  const apps = group(spans, "app").filter((g) => g.ms > 60_000 || spans.length < 4).slice(0, 3);
  const titles = group(spans, "title").filter((g) => g.name && g.name !== g.app).slice(0, 6);
  const head = `${q.when.replace(/^\w/, (c) => c.toUpperCase())} you were mostly in ${apps.map((a, i) => `${a.name}${i < 2 ? ` for ${forLong(a.ms)}` : ""}`).join(", then ")}.`;
  return `${head}${titles[0] ? ` On screen: ${titles.slice(0, 2).map((x) => x.name).join(", and ")}.` : ""}\n\n${titles.map((g) => `- ${g.name} (${g.app}, ${forLong(g.ms)})`).join("\n")}`;
}
