import { join } from "node:path";
import { htmlToText } from "../hands/web.js";
import { JsonFile } from "../util/json-store.js";
import { newId, truncate } from "../util/misc.js";

/**
 * Page watching: "watch this page and tell me when it changes", "tell me when the price drops below
 * 500", "tell me when it says in stock". ADA reads the page on a schedule and only speaks up when
 * the thing you asked about happens. No model, no account; only the page itself is fetched.
 */
export interface Watch {
  id: string;
  url: string;
  title: string;
  /** what to look for */
  when: { kind: "change" } | { kind: "has"; text: string } | { kind: "gone"; text: string } | { kind: "below" | "above"; price: number };
  everyMinutes: number;
  on: boolean;
  createdAt: number;
  checkedAt: number;
  /** what the page said last time: its lines (for changes), or the price */
  lines: string[];
  price: number | null;
  /** how often in a row it couldn't be read */
  fails: number;
  /** what happened, newest first */
  news: { ts: number; text: string }[];
}

const UA = "Mozilla/5.0 (compatible; ADA/1.0; +https://github.com/aijacob/ada)";

/** A number as written in a price: "1,299.00", "1.299,00", "AED 45". */
export function priceNumber(s: string): number | null {
  const m = /\d[\d.,\u00a0' ]*\d|\d/.exec(s);
  if (!m) return null;
  let t = m[0].replace(/[\u00a0' ]/g, "");
  const dot = t.lastIndexOf("."),
    comma = t.lastIndexOf(",");
  // the last mark followed by one or two digits is the decimal one; anything else groups thousands
  const dec = Math.max(dot, comma);
  if (dec > 0 && t.length - dec - 1 <= 2 && t.length - dec - 1 > 0) t = `${t.slice(0, dec).replace(/[.,]/g, "")}.${t.slice(dec + 1)}`;
  else t = t.replace(/[.,]/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const MONEY = "(?:AED|USD|EUR|GBP|INR|SAR|QAR|Dhs?\\.?|Rs\\.?|[$€£₹¥]|د\\.إ)";
/** The page's main price: what it tells shops and search engines first, then the first price in the text. */
export function pagePrice(html: string, text: string): number | null {
  const tries = [
    /<meta[^>]+(?:property|itemprop|name)=["'](?:og:price:amount|product:price:amount|price)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|itemprop|name)=["'](?:og:price:amount|product:price:amount|price)["']/i,
    /itemprop=["']price["'][^>]+content=["']([^"']+)["']/i,
    /"(?:price|lowPrice)"\s*:\s*"?([\d.,]+)"?/i,
  ];
  for (const re of tries) {
    const n = priceNumber(re.exec(html)?.[1] ?? "");
    if (n) return n;
  }
  const m = new RegExp(`${MONEY}\\s?(\\d[\\d.,]*)|(\\d[\\d.,]*)\\s?${MONEY}`, "i").exec(text);
  return m ? priceNumber(m[1] ?? m[2]) : null;
}

/** The lines worth comparing: no clocks, counters or tiny scraps, which change on every visit. */
export function steadyLines(text: string): string[] {
  const seen = new Set<string>();
  for (const l of text.split("\n")) {
    const t = l.replace(/\s+/g, " ").trim();
    const letters = t.replace(/[^\p{L}]/gu, "").length;
    if (letters < 8 && !new RegExp(MONEY, "i").test(t)) continue;
    if (/^(?:updated|last updated|posted|published)?\s*:?\s*(?:\d+|an?|a few) (?:seconds?|minutes?|hours?|days?) ago$/i.test(t) || /\b(cookies?|captcha)\b/i.test(t)) continue;
    // the same line with a different clock, counter or date is the same line
    seen.add(truncate(t.replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?\b/gi, "·").replace(/\b\d+(?=\s+(?:views?|likes?|comments?|people|watching|online|visitors?|minutes? ago|hours? ago|seconds? ago)\b)/gi, "·"), 300));
  }
  return [...seen].slice(0, 1500);
}

export interface Seen {
  title: string;
  text: string;
  lines: string[];
  price: number | null;
}

export async function readPage(url: string): Promise<Seen> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("only web pages can be watched");
  const r = await fetch(u, { headers: { "user-agent": UA, accept: "text/html,text/plain", "cache-control": "no-cache" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`the page answered ${r.status}`);
  if (!/text\/|json|xml/.test(r.headers.get("content-type") ?? "")) throw new Error("that link isn't a page I can read");
  const html = (await r.text()).slice(0, 3_000_000);
  const { title, text } = htmlToText(html);
  return { title: title.replace(/\s+/g, " ").trim() || u.hostname, text, lines: steadyLines(text), price: pagePrice(html, text) };
}

/** Did what was asked about happen, compared with last time? Says what, or null. */
export function judgePage(w: Pick<Watch, "when" | "lines" | "price" | "title">, now: Seen): string | null {
  const c = w.when;
  const has = (t: string) => now.text.toLowerCase().includes(t.toLowerCase());
  if (c.kind === "has") return has(c.text) ? `It now says "${c.text}".` : null;
  if (c.kind === "gone") return has(c.text) ? null : `It no longer says "${c.text}".`;
  if (c.kind === "below" || c.kind === "above") {
    if (now.price === null) return null;
    const hit = c.kind === "below" ? now.price < c.price : now.price > c.price;
    return hit ? `The price is ${now.price.toLocaleString("en-GB")}${w.price && w.price !== now.price ? `, it was ${w.price.toLocaleString("en-GB")}` : ""}.` : null;
  }
  if (!w.lines.length) return null;
  const before = new Set(w.lines);
  const after = new Set(now.lines);
  const added = now.lines.filter((l) => !before.has(l));
  const gone = w.lines.filter((l) => !after.has(l));
  if (w.price && now.price && w.price !== now.price) return `The price went from ${w.price.toLocaleString("en-GB")} to ${now.price.toLocaleString("en-GB")}.`;
  if (!added.length && !gone.length) return null;
  // almost nothing is left of the page: an error page or a consent wall, not news
  if (w.lines.length > 12 && gone.length > w.lines.length * 0.9 && now.lines.length < 6) return null;
  const show = (added.length ? added : gone).slice(0, 2).map((l) => `"${truncate(l, 110)}"`);
  return added.length ? `New: ${show.join(" and ")}${added.length > 2 ? `, and ${added.length - 2} more` : ""}.` : `Gone: ${show.join(" and ")}.`;
}

export class Watcher {
  private file: JsonFile<{ watches: Watch[] }>;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(dataDir: string, private o: { tell: (w: Watch, what: string) => void; read?: (url: string) => Promise<Seen> }) {
    this.file = new JsonFile(join(dataDir, "watches.json"), { watches: [] });
    if (!Array.isArray(this.file.value.watches)) this.file.value.watches = [];
  }

  get list(): Watch[] {
    return this.file.value.watches;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref?.();
  }
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Start watching: the page is read once now, so there's something to compare with. */
  async add(x: { url: string; when?: Watch["when"]; everyMinutes?: number }): Promise<{ watch: Watch; already: string | null }> {
    if (this.list.length >= 40) throw new Error("that's 40 pages already; stop watching one first");
    const seen = await (this.o.read ?? readPage)(x.url);
    const when = x.when ?? { kind: "change" as const };
    if ((when.kind === "below" || when.kind === "above") && seen.price === null) throw new Error("I can't find a price on that page");
    const w: Watch = { id: newId("w_"), url: x.url, title: truncate(seen.title, 120), when, everyMinutes: Math.min(7 * 1440, Math.max(10, Math.round(Number(x.everyMinutes) || 60))), on: true, createdAt: Date.now(), checkedAt: Date.now(), lines: seen.lines, price: seen.price, fails: 0, news: [] };
    const already = when.kind === "change" ? null : judgePage(w, seen);
    if (!already) {
      this.list.unshift(w);
      this.file.touch();
    }
    return { watch: w, already };
  }

  remove(id: string): boolean {
    const n = this.list.length;
    this.file.value.watches = this.list.filter((w) => w.id !== id);
    this.file.touch();
    return this.list.length < n;
  }

  /** The watch a spoken description means ("stop watching the visa page"). */
  find(said: string): Watch | null {
    const ws = said.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|page|site|website|that|this|price|for)$/.test(w));
    if (!ws.length) return this.list.length === 1 ? this.list[0] : null;
    return this.list.map((w) => ({ w, n: ws.filter((x) => `${w.title} ${w.url}`.toLowerCase().includes(x)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0]?.w ?? null;
  }

  async check(w: Watch): Promise<string | null> {
    w.checkedAt = Date.now();
    let seen: Seen;
    try {
      seen = await (this.o.read ?? readPage)(w.url);
    } catch (e) {
      w.fails++;
      this.file.touch();
      // a page that stays away for a day is worth a word, once
      if (w.fails === Math.max(3, Math.ceil(1440 / w.everyMinutes))) this.o.tell(w, `I haven't been able to read it for a while (${(e as Error).message}). I'll keep trying.`);
      return null;
    }
    w.fails = 0;
    const what = judgePage(w, seen);
    if (seen.lines.length) w.lines = seen.lines;
    if (seen.price !== null) w.price = seen.price;
    if (what) {
      w.news.unshift({ ts: Date.now(), text: what });
      w.news.length = Math.min(w.news.length, 20);
      // a price or a phrase was the thing you were waiting for: done. A page that changes may change again.
      if (w.when.kind !== "change") w.on = false;
      this.o.tell(w, what);
    }
    this.file.touch();
    return what;
  }

  async tick(now = Date.now()) {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const w of [...this.list]) if (w.on && now - w.checkedAt >= w.everyMinutes * 60_000) await this.check(w);
    } finally {
      this.busy = false;
    }
  }

  resume(id: string, on: boolean): Watch | null {
    const w = this.list.find((x) => x.id === id);
    if (!w) return null;
    w.on = on;
    this.file.touch();
    return w;
  }

  flush() {
    this.file.flush();
  }
}

export function describeWatch(w: Pick<Watch, "when" | "everyMinutes">): string {
  const c = w.when;
  const every = w.everyMinutes % 1440 === 0 ? (w.everyMinutes === 1440 ? "once a day" : `every ${w.everyMinutes / 1440} days`) : w.everyMinutes % 60 === 0 ? (w.everyMinutes === 60 ? "every hour" : `every ${w.everyMinutes / 60} hours`) : `every ${w.everyMinutes} minutes`;
  const what = c.kind === "change" ? "when it changes" : c.kind === "has" ? `when it says "${c.text}"` : c.kind === "gone" ? `when it stops saying "${c.text}"` : `when the price is ${c.kind} ${c.price.toLocaleString("en-GB")}`;
  return `${what}, checked ${every}`;
}

export interface WatchAsk {
  action: "add" | "list" | "stop";
  url?: string;
  /** "this page": the address on the clipboard */
  here?: boolean;
  when?: Watch["when"];
  everyMinutes?: number;
  query?: string;
}

const PAGE = "(?:(https?:\\/\\/\\S+|(?:www\\.)?[a-z0-9-]+(?:\\.[a-z0-9-]+)+(?:\\/\\S*)?)|(?:this|that) (?:page|site|website|link|product))";

/** "Watch this page", "tell me when example.com/x says in stock", "stop watching the visa page". */
export function watchAsk(text: string): WatchAsk | null {
  const t = text.trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (/^(?:what are you watching|which (?:pages|sites) are you watching|what (?:pages|sites) (?:are you|do you) watch(?:ing)?|(?:list|show)(?: me)? (?:my |the )?(?:watched pages|page watches))$/i.test(t)) return { action: "list" };
  let m = /^(?:stop|quit) (?:watching|checking|tracking)(?: (.{1,100}))?$/i.exec(t);
  if (m) return { action: "stop", query: m[1] ?? "" };

  let every: number | undefined;
  const e = /,?\s+(?:and )?(?:check (?:it )?)?(?:every (\d{1,3})? ?(minutes?|hours?|days?)|(once a day|daily|hourly))$/i.exec(t);
  let rest = t;
  if (e) {
    every = e[3] ? (/hour/i.test(e[3]) ? 60 : 1440) : (Number(e[1]) || 1) * (/^m/i.test(e[2]) ? 1 : /^h/i.test(e[2]) ? 60 : 1440);
    rest = t.slice(0, e.index);
  }
  const target = (url: string | undefined) => (url ? { url: /^https?:/i.test(url) ? url : `https://${url}` } : { here: true });
  const cond = (s: string): Watch["when"] | null => {
    const c = s.trim();
    let k = /\b(?:drops?|falls?|goes|gets|is|costs?) (?:to )?(below|under|less than|above|over|more than) (?:[a-z$€£₹]{1,4}\.? ?)?([\d.,]+)/i.exec(c);
    if (k) {
      const price = priceNumber(k[2]);
      return price ? { kind: /below|under|less/i.test(k[1]) ? "below" : "above", price } : null;
    }
    k = /\b(?:no longer|stops?|doesn't) (?:says?|saying|show|shows|showing|mention) ["“]?(.{2,80}?)["”]?$/i.exec(c);
    if (k) return { kind: "gone", text: k[1] };
    k = /\b(?:says?|shows?|mentions?) ["“]?(.{2,80}?)["”]?$/i.exec(c);
    if (k) return { kind: "has", text: k[1] };
    k = /\bis (?:back )?(in stock|available|open|out)$/i.exec(c);
    if (k) return { kind: "has", text: k[1] };
    return /\b(?:changes?|is (?:updated|different)|updates?|has (?:something )?new|anything (?:changes|new))\b/i.test(c) ? { kind: "change" } : null;
  };
  m = new RegExp(`^(?:watch|keep an eye on|monitor|track) (?:the price (?:on|of|at) )?${PAGE}(?:,? (?:and |to )?(?:tell|let|alert|notify|see|know)?(?: me)?(?: know)? ?(?:when|if|until|for|in case) (.{2,140}))?$`, "i").exec(rest);
  if (m) {
    const price = /\bthe price\b/i.test(rest.slice(0, 40));
    const c = m[2] ? (cond(m[2]) ?? (/\bfor\b/i.test(rest) ? { kind: "has" as const, text: m[2].replace(/^["“]|["”]$/g, "") } : null)) : { kind: "change" as const };
    if (c) return { action: "add", ...target(m[1]), when: c, everyMinutes: every ?? (price ? 180 : undefined) };
  }
  m = new RegExp(`^(?:tell|let|alert|notify) me(?: know)? (?:when|if) (?:the price (?:on|of|at) )?${PAGE} (.{2,140})$`, "i").exec(rest);
  if (m) {
    const c = cond(m[2].replace(/^(?:drops|falls|goes)/i, (x) => x));
    if (c) return { action: "add", ...target(m[1]), when: c, everyMinutes: every };
  }
  return null;
}
