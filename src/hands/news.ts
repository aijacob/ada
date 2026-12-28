import { truncate } from "../util/misc.js";

/**
 * Headlines from news feeds (RSS and Atom). Nothing is fetched until you ask for the news or a
 * briefing, and only the feeds listed in Settings are read.
 */
export interface Headline {
  title: string;
  link: string;
  source: string;
  at: number;
}

export const DEFAULT_FEEDS = ["https://feeds.bbci.co.uk/news/world/rss.xml", "https://www.aljazeera.com/xml/rss/all.xml"];

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) => {
      const code = d ? Number(d) : x ? parseInt(x, 16) : 0;
      return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : "") : (entities[String(n).toLowerCase()] ?? m);
    })
    .replace(/\s+/g, " ")
    .trim();

const tag = (block: string, name: string) => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1] ?? "");

/** The stories in a feed, newest first. */
export function parseFeed(xml: string, fallback = ""): Headline[] {
  const head = xml.split(/<(?:item|entry)[\s>]/i)[0];
  const source = truncate(tag(head, "title") || fallback, 60);
  const out: Headline[] = [];
  for (const m of xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
    const b = m[2];
    const title = truncate(tag(b, "title"), 220);
    if (!title) continue;
    const link = tag(b, "link") || /<link[^>]+href="([^"]+)"/i.exec(b)?.[1] || "";
    const at = Date.parse(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date")) || 0;
    out.push({ title, link: /^https?:\/\//.test(link) ? plain(link) : "", source: truncate(tag(b, "source"), 60) || source, at });
    if (out.length >= 60) break;
  }
  return out.sort((a, b) => b.at - a.at);
}

const cache = new Map<string, { at: number; items: Headline[] }>();

async function readFeed(url: string): Promise<Headline[]> {
  const had = cache.get(url);
  if (had && Date.now() - had.at < 10 * 60_000) return had.items;
  const r = await fetch(url, { headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", "user-agent": "ADA (+https://github.com/aijacob/ada)" }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`answered ${r.status}`);
  const items = parseFeed((await r.text()).slice(0, 3_000_000), new URL(url).hostname.replace(/^www\./, ""));
  if (cache.size > 40) cache.clear();
  cache.set(url, { at: Date.now(), items });
  return items;
}

const same = (a: string, b: string) => {
  const w = (s: string) => new Set(s.toLowerCase().split(/\W+/).filter((x) => x.length > 3));
  const x = w(a),
    y = w(b);
  if (!x.size || !y.size) return a === b;
  let n = 0;
  for (const k of x) if (y.has(k)) n++;
  return n / Math.min(x.size, y.size) > 0.65;
};

/** The top stories across your feeds, or about one thing. Feeds take turns, and one story isn't told twice. */
export async function headlines(feeds: string[], o: { topic?: string; n?: number } = {}): Promise<{ items: Headline[]; failed: number }> {
  const topic = o.topic?.trim();
  const urls = topic ? [`https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en`] : feeds;
  const got = await Promise.allSettled(urls.map(readFeed));
  const lists = got.filter((g): g is PromiseFulfilledResult<Headline[]> => g.status === "fulfilled").map((g) => g.value);
  const items: Headline[] = [];
  const n = o.n ?? 5;
  for (let i = 0; items.length < n && i < 60; i++) for (const l of lists) if (l[i] && items.length < n && !items.some((x) => same(x.title, l[i].title))) items.push(l[i]);
  return { items, failed: got.length - lists.length };
}

/** What ADA says, then the list with links for the screen. */
export function sayNews(items: Headline[], o: { topic?: string; failed?: number } = {}): string {
  if (!items.length) return o.failed ? "I couldn't reach the news just now." : `I found no news${o.topic ? ` about ${o.topic}` : ""}.`;
  // a search result ends with " - The Paper": the name is said once, on the screen
  const clean = (h: Headline) => h.title.replace(new RegExp(`\\s+[-|]\\s+${h.source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "").replace(/[.\s]+$/, "");
  return `${o.topic ? `The latest on ${o.topic}` : "The headlines"}: ${items.slice(0, 4).map(clean).join(". ")}.\n\n${items.map((h) => `- ${clean(h)} (${h.source}) ${h.link}`.trim()).join("\n")}`;
}

/** "What's the news?", "headlines", "any news about Dubai?" */
export function newsAsk(text: string): { topic?: string } | null {
  const t = text.toLowerCase().trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you )*/, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (/^(?:what(?:'s| is)(?: in)? the (?:latest )?news|(?:read|give|tell|show)(?: me)? (?:the )?(?:latest )?(?:news|headlines)|(?:the |today's |latest )?(?:news|headlines)|any news|what are (?:the|today's) headlines|what(?:'s| is) happening in the world)(?: today| this morning| right now)?$/.test(t)) return {};
  const m = /^(?:what(?:'s| is) the (?:latest )?news|(?:read|give|tell|show)(?: me)? (?:the )?(?:latest )?(?:news|headlines)|(?:latest )?news|any news|headlines) (?:about|on|from|in) (.{2,60})$/.exec(t);
  return m ? { topic: m[1].replace(/ (?:today|this morning|right now)$/, "") } : null;
}
