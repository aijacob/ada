/**
 * Read-only calendars from iCal links: Google Calendar ("Secret address in
 * iCal format"), Outlook ("Publish calendar" → ICS), iCloud, Proton, Zoho.
 * No sign-in or OAuth app needed. Handles time zones and the common RRULEs.
 */

export interface CalEvent {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string;
  calendar: string;
}

const cache = new Map<string, { at: number; events: RawEvent[] }>();

interface RawEvent {
  uid: string;
  title: string;
  location: string;
  start: Date;
  end: Date;
  allDay: boolean;
  rrule?: Record<string, string>;
  exdates: number[];
  recurrenceId?: number;
}

function unfold(ics: string): string[] {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

const unescape = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

/** Offset in ms of `tz` at the instant `utc` (positive east of UTC). */
function tzOffset(utc: number, tz: string): number {
  try {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const p = Object.fromEntries(f.formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utc;
  } catch {
    return 0;
  }
}

/** Parse an ICS date value with its params into a real instant. */
export function parseIcsDate(value: string, params: Record<string, string>): { date: Date; allDay: boolean } {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return { date: new Date(NaN), allDay: false };
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h || params.VALUE === "DATE") return { date: new Date(+y, +mo - 1, +d), allDay: true };
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
  if (z) return { date: new Date(wall), allDay: false };
  if (params.TZID) {
    let guess = wall - tzOffset(wall, params.TZID);
    guess = wall - tzOffset(guess, params.TZID);
    return { date: new Date(guess), allDay: false };
  }
  return { date: new Date(+y, +mo - 1, +d, +h, +mi, +(s ?? 0)), allDay: false }; // floating = local time
}

export function parseIcs(ics: string): RawEvent[] {
  const events: RawEvent[] = [];
  let cur: Partial<RawEvent> & { durationMs?: number } | null = null;
  for (const line of unfold(ics)) {
    if (line === "BEGIN:VEVENT") cur = { exdates: [], title: "", location: "" };
    else if (line === "END:VEVENT" && cur) {
      if (cur.start && !isNaN(cur.start.getTime())) {
        const end = cur.end ?? new Date(cur.start.getTime() + (cur.durationMs ?? (cur.allDay ? 86400000 : 3600000)));
        events.push({ uid: cur.uid ?? "", title: cur.title || "(untitled)", location: cur.location ?? "", start: cur.start, end, allDay: !!cur.allDay, rrule: cur.rrule, exdates: cur.exdates ?? [], recurrenceId: cur.recurrenceId });
      }
      cur = null;
    } else if (cur) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const [nameRaw, ...paramParts] = line.slice(0, idx).split(";");
      const value = line.slice(idx + 1);
      const params = Object.fromEntries(paramParts.map((p) => p.split("=") as [string, string]));
      switch (nameRaw.toUpperCase()) {
        case "SUMMARY":
          cur.title = unescape(value);
          break;
        case "LOCATION":
          cur.location = unescape(value);
          break;
        case "UID":
          cur.uid = value;
          break;
        case "DTSTART": {
          const d = parseIcsDate(value, params);
          cur.start = d.date;
          cur.allDay = d.allDay;
          break;
        }
        case "DTEND":
          cur.end = parseIcsDate(value, params).date;
          break;
        case "DURATION": {
          const m = value.match(/P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/);
          if (m) cur.durationMs = (((+(m[1] ?? 0) * 7 + +(m[2] ?? 0)) * 24 + +(m[3] ?? 0)) * 60 + +(m[4] ?? 0)) * 60000 + +(m[5] ?? 0) * 1000;
          break;
        }
        case "RRULE":
          cur.rrule = Object.fromEntries(value.split(";").map((p) => p.split("=") as [string, string]));
          break;
        case "EXDATE":
          for (const v of value.split(",")) cur.exdates!.push(parseIcsDate(v, params).date.getTime());
          break;
        case "RECURRENCE-ID":
          cur.recurrenceId = parseIcsDate(value, params).date.getTime();
          break;
      }
    }
  }
  return events;
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Expand recurring events into concrete occurrences inside [from, to). */
export function expand(events: RawEvent[], from: Date, to: Date, calendar: string): CalEvent[] {
  const out: CalEvent[] = [];
  const overrides = new Set(events.filter((e) => e.recurrenceId).map((e) => `${e.uid}|${e.recurrenceId}`));
  for (const e of events) {
    const dur = e.end.getTime() - e.start.getTime();
    const push = (s: Date) => {
      if (s.getTime() + dur > from.getTime() && s < to && !e.exdates.includes(s.getTime()))
        out.push({ title: e.title, start: s, end: new Date(s.getTime() + dur), allDay: e.allDay, location: e.location, calendar });
    };
    if (!e.rrule || e.recurrenceId) {
      push(e.start);
      continue;
    }
    const r = e.rrule;
    const freq = r.FREQ;
    const interval = Math.max(1, Number(r.INTERVAL) || 1);
    const until = r.UNTIL ? parseIcsDate(r.UNTIL, {}).date.getTime() : Infinity;
    const count = r.COUNT ? Number(r.COUNT) : Infinity;
    const byday = r.BYDAY ? r.BYDAY.split(",").map((d) => DAYS.indexOf(d.replace(/^[+-]?\d+/, ""))).filter((d) => d >= 0) : null;
    let n = 0;
    const cur = new Date(e.start);
    for (let guard = 0; guard < 5000 && cur.getTime() <= until && n < count && cur < to; guard++) {
      if (freq === "WEEKLY" && byday?.length) {
        // walk each day of this week
        const weekStart = new Date(cur);
        for (let d = 0; d < 7 && n < count; d++) {
          const day = new Date(weekStart);
          day.setDate(weekStart.getDate() + d);
          if (day < e.start || day.getTime() > until) continue;
          if (byday.includes(day.getDay())) {
            n++;
            if (!overrides.has(`${e.uid}|${day.getTime()}`)) push(day);
          }
        }
        cur.setDate(cur.getDate() + 7 * interval);
        continue;
      }
      n++;
      if (!overrides.has(`${e.uid}|${cur.getTime()}`)) push(new Date(cur));
      if (freq === "DAILY") cur.setDate(cur.getDate() + interval);
      else if (freq === "WEEKLY") cur.setDate(cur.getDate() + 7 * interval);
      else if (freq === "MONTHLY") cur.setMonth(cur.getMonth() + interval);
      else if (freq === "YEARLY") cur.setFullYear(cur.getFullYear() + interval);
      else break;
    }
  }
  return out;
}

async function load(url: string): Promise<RawEvent[]> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.events;
  const res = await fetch(url, { headers: { accept: "text/calendar" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`calendar answered ${res.status}`);
  const events = parseIcs(await res.text());
  cache.set(url, { at: Date.now(), events });
  return events;
}

export function windowFor(range: string, date?: string): { from: Date; to: Date; label: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = (offset: number) => new Date(today.getTime() + offset * 86400000);
  switch (range) {
    case "tomorrow":
      return { from: day(1), to: day(2), label: "tomorrow" };
    case "week":
      return { from: new Date(), to: day(7), label: "the next 7 days" };
    case "next":
      return { from: new Date(), to: day(60), label: "coming up" };
    case "date": {
      const d = date ? new Date(date) : today;
      d.setHours(0, 0, 0, 0);
      return { from: d, to: new Date(d.getTime() + 86400000), label: d.toDateString() };
    }
    default:
      return { from: today, to: day(1), label: "today" };
  }
}

export async function getEvents(calendars: { label: string; url: string }[], range: string, date?: string): Promise<{ events: CalEvent[]; label: string; errors: string[] }> {
  const w = windowFor(range, date);
  const errors: string[] = [];
  const all: CalEvent[] = [];
  await Promise.all(
    calendars.map(async (c) => {
      try {
        all.push(...expand(await load(c.url), w.from, w.to, c.label));
      } catch (e) {
        errors.push(`${c.label}: ${(e as Error).message}`);
      }
    }),
  );
  all.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { events: range === "next" ? all.slice(0, 5) : all, label: w.label, errors };
}

export function describe(e: CalEvent): string {
  const t = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = e.start.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return `${day} ${e.allDay ? "all day" : `${t(e.start)}-${t(e.end)}`}: ${e.title}${e.location ? ` (${e.location})` : ""}`;
}
