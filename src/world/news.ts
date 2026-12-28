import { createHash } from "node:crypto";
import { inflateRaw } from "node:zlib";
import { headlines, parseFeed, type Headline } from "../hands/news.js";
import { located, number, readBytes, text, UA } from "./events.js";

/**
 * The world's news. Three ways in, none with a key or an account:
 *   - each country's own front page, by section and language (Google News editions), when you ask about one;
 *   - what outlets in over a hundred languages published in the last quarter of an hour, with the place each story is
 *     about, for the globe (the GDELT Project, as in Marsad);
 *   - the day's main events, what happened on this day, and the next rocket launches (Wikipedia, The Space Devs).
 * ADA doesn't pick outlets or rank opinions: a headline is passed on as it was published, with its source, and she says
 * it is a report, not something she has checked.
 */

// ---------------------------------------------------------------- countries and languages

/** country → [code, languages of its edition (English first where there is one)] */
const LANDS: Record<string, [string, string[]]> = {
  uae: ["AE", ["en", "ar"]], "united arab emirates": ["AE", ["en", "ar"]], dubai: ["AE", ["en", "ar"]], emirates: ["AE", ["en", "ar"]], india: ["IN", ["en-IN", "hi", "ml", "ta", "te", "mr", "bn"]], "saudi arabia": ["SA", ["ar"]], egypt: ["EG", ["ar"]], lebanon: ["LB", ["ar"]], israel: ["IL", ["en-IL", "he"]], turkey: ["TR", ["tr"]], pakistan: ["PK", ["en-PK"]], bangladesh: ["BD", ["bn"]], singapore: ["SG", ["en-SG"]], malaysia: ["MY", ["en-MY", "ms"]], indonesia: ["ID", ["id"]], philippines: ["PH", ["en-PH"]], thailand: ["TH", ["th"]], vietnam: ["VN", ["vi"]], china: ["CN", ["zh-CN"]], taiwan: ["TW", ["zh-TW"]], "hong kong": ["HK", ["zh-HK"]], japan: ["JP", ["ja"]], "south korea": ["KR", ["ko"]], korea: ["KR", ["ko"]], australia: ["AU", ["en-AU"]], "new zealand": ["NZ", ["en-NZ"]],
  uk: ["GB", ["en-GB"]], "united kingdom": ["GB", ["en-GB"]], britain: ["GB", ["en-GB"]], england: ["GB", ["en-GB"]], ireland: ["IE", ["en-IE"]], germany: ["DE", ["de"]], france: ["FR", ["fr"]], spain: ["ES", ["es"]], italy: ["IT", ["it"]], portugal: ["PT", ["pt-PT"]], netherlands: ["NL", ["nl"]], belgium: ["BE", ["fr", "nl"]], switzerland: ["CH", ["de", "fr"]], austria: ["AT", ["de"]], sweden: ["SE", ["sv"]], norway: ["NO", ["no"]], poland: ["PL", ["pl"]], czechia: ["CZ", ["cs"]], hungary: ["HU", ["hu"]], romania: ["RO", ["ro"]], bulgaria: ["BG", ["bg"]], serbia: ["RS", ["sr"]], greece: ["GR", ["el"]], ukraine: ["UA", ["uk", "ru"]], russia: ["RU", ["ru"]],
  usa: ["US", ["en-US"]], us: ["US", ["en-US"]], america: ["US", ["en-US"]], "united states": ["US", ["en-US"]], "the states": ["US", ["en-US"]], canada: ["CA", ["en-CA", "fr-CA"]], mexico: ["MX", ["es-419"]], brazil: ["BR", ["pt-BR"]], argentina: ["AR", ["es-419"]], chile: ["CL", ["es-419"]], colombia: ["CO", ["es-419"]], peru: ["PE", ["es-419"]], cuba: ["CU", ["es-419"]], venezuela: ["VE", ["es-419"]],
  "south africa": ["ZA", ["en-ZA"]], nigeria: ["NG", ["en-NG"]], kenya: ["KE", ["en-KE"]], ghana: ["GH", ["en-GH"]], ethiopia: ["ET", ["en-ET"]], uganda: ["UG", ["en-UG"]], tanzania: ["TZ", ["en-TZ"]], zimbabwe: ["ZW", ["en-ZW"]], botswana: ["BW", ["en-BW"]], namibia: ["NA", ["en-NA"]], morocco: ["MA", ["fr", "ar"]], senegal: ["SN", ["fr"]],
};
const TONGUES: Record<string, [string, string]> = { arabic: ["ar", "AE"], hindi: ["hi", "IN"], malayalam: ["ml", "IN"], tamil: ["ta", "IN"], telugu: ["te", "IN"], marathi: ["mr", "IN"], bengali: ["bn", "IN"], german: ["de", "DE"], french: ["fr", "FR"], spanish: ["es", "ES"], italian: ["it", "IT"], portuguese: ["pt-BR", "BR"], russian: ["ru", "RU"], chinese: ["zh-CN", "CN"], japanese: ["ja", "JP"], korean: ["ko", "KR"], turkish: ["tr", "TR"], dutch: ["nl", "NL"], greek: ["el", "GR"], hebrew: ["he", "IL"], indonesian: ["id", "ID"], polish: ["pl", "PL"], swedish: ["sv", "SE"], thai: ["th", "TH"], ukrainian: ["uk", "UA"], vietnamese: ["vi", "VN"] };
const SECTIONS: Record<string, string> = { world: "WORLD", international: "WORLD", global: "WORLD", business: "BUSINESS", economy: "BUSINESS", economic: "BUSINESS", financial: "BUSINESS", finance: "BUSINESS", market: "BUSINESS", technology: "TECHNOLOGY", tech: "TECHNOLOGY", sports: "SPORTS", sport: "SPORTS", sporting: "SPORTS", science: "SCIENCE", scientific: "SCIENCE", health: "HEALTH", medical: "HEALTH", entertainment: "ENTERTAINMENT", showbiz: "ENTERTAINMENT", celebrity: "ENTERTAINMENT", film: "ENTERTAINMENT" };

export interface NewsAsk {
  topic?: string;
  section?: string;
  country?: string;
  language?: string;
  /** the day's main events, on this day in history, launches, the news globe, or more about one just read out */
  what?: "events" | "this_day" | "launches" | "map" | "more";
  /** which one: 1 is the first read out */
  n?: number;
}
const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, last: -1, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4 };

export function newsAsk(raw: string): NewsAsk | null {
  const t = raw.toLowerCase().replace(/[’]/g, "'").trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you )*/, "").replace(/[.!?]+$/, "").replace(/(?: please| for me| today| this morning| right now| now)+$/, "").replace(/\s+/g, " ");
  const LEAD = "(?:what(?:'s| is| are)(?: in)?(?: the)?|(?:read|give|tell|show|get)(?: me)?(?: the)?|any|the|today's|check(?: the)?|is there(?: any)?|catch me up on(?: the)?)?\\s?(?:latest |newest |top |main |big |breaking |today's |all |all the )*";
  const NEWS = "(?:news|headlines|stories|top stories)";
  if (/^(?:show(?: me)?|open|put) (?:the )?(?:news (?:map|globe)|(?:world )?news on (?:the )?(?:globe|map)|(?:the )?news around the world|world news map)$/.test(t)) return { what: "map" };
  if (/^(?:what(?:'s| is| has been)|what are) (?:the )?(?:(?:big|main|major|biggest|important) )?(?:(?:world |global )?events|things)(?: happening| going on)?(?: (?:in|around) the world)?$|^what(?:'s| is) (?:happening|going on) in the world$|^(?:catch me up|update me|fill me in)(?: on (?:the world|world events|everything|what(?:'s| is) happening(?: in the world)?))?$|^(?:world|global|current|major) events$/.test(t) && /world|event|global|catch|update|fill/.test(t)) return { what: "events" };
  if (/^(?:what happened (?:on this day|today in history)|(?:on )?this day in history|today in history|on this day)$/.test(t)) return { what: "this_day" };
  if (/^(?:when(?:'s| is) the next|what(?:'s| is) the next|next|any(?: upcoming)?|upcoming|show me the next) (?:rocket |space ?x |nasa |isro |space )?(?:launch(?:es)?|rocket launch(?:es)?)$/.test(t)) return { what: "launches" };
  let m = /^(?:tell me more|more|read(?: me)? more|what(?:'s| is) (?:that|the story)|go deeper|more details?)(?: (?:about|on|of))?(?: (?:the )?(first|second|third|fourth|last|1st|2nd|3rd|4th)(?: (?:one|story|headline|news))?| (?:that|this)(?: (?:one|story|headline))?)$/.exec(t) ?? /^(?:read|open|explain)(?: me)? the (first|second|third|fourth|last|1st|2nd|3rd|4th) (?:story|headline|news|article)$/.exec(t);
  if (m) return { what: "more", n: m[1] ? ORD[m[1]] : 1 };
  if (new RegExp(`^${LEAD}${NEWS}$`).test(t) || /^(?:news|headlines|what's new in the world|what's the news|any news)$/.test(t)) return {};
  m = new RegExp(`^${LEAD}([a-z -]{2,30}?) ${NEWS}(?: (?:from|in|about|of) (?:the )?(.{2,40}))?$`).exec(t);
  if (m) {
    const sec = SECTIONS[m[1]];
    const land = LANDS[m[2] ?? ""] ? m[2] : undefined;
    if (sec) return { section: sec, ...(land ? { country: land } : m[2] ? { topic: `${m[2]} ${m[1]}` } : {}) };
    if (TONGUES[m[1]]) return { language: m[1] };
    const adj: Record<string, string> = { indian: "india", american: "usa", british: "uk", emirati: "uae", australian: "australia", canadian: "canada", pakistani: "pakistan", irish: "ireland", nigerian: "nigeria", kenyan: "kenya", local: "" };
    if (m[1] in adj && adj[m[1]]) return { country: adj[m[1]] };
    if (LANDS[m[1]]) return { country: m[1] };
    if (!/^(?:good|bad|fake|great|some|my|your|big|old|no|sad)$/.test(m[1]) && !m[2] && /^(?:what|read|give|tell|show|get|any|the|check|is|latest|[a-z]+ news)/.test(t)) return { topic: m[1] };
  }
  m = new RegExp(`^${LEAD}${NEWS} (?:about|on|from|in|around|for|of) (?:the )?(.{2,60})$`).exec(t) ?? /^what(?:'s| is) (?:happening|going on|new|the latest) (?:in|with|on) (?!my\b|your\b|you\b|me\b|us\b|him\b|her\b|them\b|it\b|this\b|that\b|here\b|there\b)(?:the )?(.{2,50})$/.exec(t);
  if (m && !/\b(?:screen|calendar|computer|life|head|house|room)\b/.test(m[1])) {
    if (/^(?:world|whole world|globe)$/.test(m[1])) return { section: "WORLD" };
    if (TONGUES[m[1]]) return { language: m[1] };
    if (SECTIONS[m[1]]) return { section: SECTIONS[m[1]] };
    return LANDS[m[1]] ? { country: m[1] } : { topic: m[1] };
  }
  return null;
}

const G = "https://news.google.com/rss";
const edition = (code: string, lang: string) => `hl=${lang}&gl=${code}&ceid=${code}:${lang.replace(/^(en|fr)-..$/, "$1")}`;

/** Headlines for what was asked. Your own feeds for the plain news; the country's or section's front page otherwise. */
export async function worldNews(feeds: string[], a: NewsAsk, n = 6): Promise<{ items: Headline[]; failed: number; label: string }> {
  if (a.country) {
    const [code, langs] = LANDS[a.country.toLowerCase()] ?? ["US", ["en-US"]];
    const url = a.section ? `${G}/headlines/section/topic/${a.section}?${edition(code, langs[0])}` : `${G}?${edition(code, langs[0])}`;
    const english = langs[0].startsWith("en");
    // no English front page there: what the world's English outlets say about it, then its own
    const r = await headlines(english ? [url] : [`${G}/search?q=${encodeURIComponent(a.country)}&hl=en`, url], { n });
    return { ...r, label: `${a.section ? `${a.section.toLowerCase()} news ` : ""}from ${place(a.country)}` };
  }
  if (a.language) {
    const [lang, code] = TONGUES[a.language] ?? ["en-US", "US"];
    return { ...(await headlines([`${G}?${edition(code, lang)}`], { n })), label: `in ${place(a.language)}` };
  }
  if (a.section && !a.topic) return { ...(await headlines([`${G}/headlines/section/topic/${a.section}?hl=en-US&gl=US&ceid=US:en`], { n })), label: `${a.section === "WORLD" ? "world" : a.section.toLowerCase()} news` };
  if (a.topic) return { ...(await headlines(feeds, { topic: a.topic, n })), label: `on ${a.topic}` };
  return { ...(await headlines(feeds, { n })), label: "" };
}
const place = (s: string) => (/^(?:uae|uk|us|usa)$/.test(s) ? s.toUpperCase() : s.replace(/\b[a-z]/g, (c) => c.toUpperCase()));

// ---------------------------------------------------------------- the day's events, history, launches

const json = async (url: string, host: string, max = 4_000_000) => JSON.parse(new TextDecoder().decode((await readBytes(url, max, new Set([host]), 12_000)).bytes));
const trim = (s: string) => s.replace(/\s*\((?:pictured|damage pictured|logo pictured|depicted|example pictured|[a-z ]+ pictured)\)/gi, "").replace(/\s+([,.;])/g, "$1").trim();

/** The main events in the world, as Wikipedia's editors have them on the front page. */
export async function mainEvents(now = new Date()): Promise<{ text: string; link?: string }[]> {
  for (const back of [0, 1, 2]) {
    const d = new Date(now.getTime() - back * 86_400_000);
    const j = await json(`https://en.wikipedia.org/api/rest_v1/feed/featured/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`, "en.wikipedia.org").catch(() => null);
    const list = (Array.isArray(j?.news) ? j.news : []).map((n: any) => ({ text: trim(text(n.story, 400) ?? ""), link: n.links?.[0]?.content_urls?.desktop?.page })).filter((n: { text: string }) => n.text);
    if (list.length) return list;
  }
  throw new Error("I couldn't get today's events");
}

export async function onThisDay(now = new Date()): Promise<{ year: number; text: string }[]> {
  const j = await json(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")}`, "en.wikipedia.org");
  return (j.selected ?? []).map((e: any) => ({ year: Number(e.year), text: trim(text(e.text, 300) ?? "") })).filter((e: any) => e.text && e.year).slice(0, 12);
}

export async function launches(now = Date.now()): Promise<{ name: string; who: string; at: number; where: string; sure: boolean }[]> {
  const j = await json("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=10&mode=list", "ll.thespacedevs.com", 1_000_000);
  return (j.results ?? [])
    .map((l: any) => ({ name: text(l.name, 100) ?? "", who: text(l.lsp_name ?? l.launch_service_provider?.name, 60) ?? "", at: Date.parse(l.net), where: text(l.location ?? l.pad?.location?.name, 80) ?? "", sure: /go/i.test(l.status?.abbrev ?? "") }))
    .filter((l: any) => l.name && l.at > now)
    .slice(0, 6);
}

/** What she says, then the list for the screen. */
export async function newsText(feeds: string[], a: NewsAsk, keep: (items: { title: string; link: string }[]) => void, now = new Date()): Promise<string> {
  if (a.what === "events") {
    const list = await mainEvents(now);
    keep(list.map((e) => ({ title: e.text, link: e.link ?? "" })));
    return `The main events in the world: ${list.slice(0, 4).map((e) => e.text.replace(/[.]?$/, ".")).join(" ")}\n\n${list.map((e) => `- ${e.text} ${e.link ?? ""}`.trim()).join("\n")}\n\nFrom Wikipedia's front page (CC BY-SA).`;
  }
  if (a.what === "this_day") {
    const list = await onThisDay(now);
    if (!list.length) return "I couldn't find anything for today.";
    const pick = [...list].sort(() => Math.random() - 0.5).slice(0, 3).sort((x, y) => x.year - y.year);
    return `On this day: ${pick.map((e) => `in ${e.year}, ${e.text.replace(/^(?:The|A|An|After|During|In)\b/, (w) => w.toLowerCase()).replace(/[.]?$/, ".")}`).join(" ")}\n\n${list.map((e) => `- ${e.year}: ${e.text}`).join("\n")}\n\nFrom Wikipedia (CC BY-SA).`;
  }
  if (a.what === "launches") {
    const list = await launches(now.getTime());
    if (!list.length) return "I couldn't find any launches coming up.";
    const when = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).replace(/(\d) at /, "$1, ").replace(" at ", ", ");
    const [l] = list;
    return `Next up: ${l.name.replace(" | ", ", carrying ")}${l.who ? `, by ${l.who}` : ""}, ${when(l.at)} your time, from ${l.where}.${l.sure ? "" : " That time isn't final yet."}\n\n${list.map((x) => `- ${when(x.at)}: ${x.name} (${x.where})`).join("\n")}\n\nFrom The Space Devs.`;
  }
  const r = await worldNews(feeds, a);
  if (!r.items.length) return r.failed ? "I couldn't reach the news just now." : `I found no news${r.label ? ` ${r.label}` : ""}.`;
  const clean = (h: Headline) => h.title.replace(new RegExp(`\\s+[-|]\\s+${h.source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "").replace(/[.\s]+$/, "");
  keep(r.items.map((h) => ({ title: clean(h), link: h.link })));
  const lead = !r.label ? "The headlines" : a.topic ? `The latest ${r.label}` : a.country ? `The latest ${r.label}` : a.language ? `The headlines ${r.label}` : r.label.replace(/^./, (c) => c.toUpperCase());
  // her voice reads English; other scripts are for the screen
  if (a.language && !/^[\x00-\u024f\s\p{P}]*$/u.test(r.items.slice(0, 3).map(clean).join(" "))) return `${lead} are on your screen.\n\n${r.items.map((h) => `- ${clean(h)} (${h.source}) ${h.link}`.trim()).join("\n")}`;
  return `${lead}: ${r.items.slice(0, 4).map(clean).join(". ")}.\n\n${r.items.map((h) => `- ${clean(h)} (${h.source}) ${h.link}`.trim()).join("\n")}`;
}

// ---------------------------------------------------------------- the news globe (GDELT)

export interface Story { id: string; title: string; url: string; from: string; lang: string; time: number; topic: string; place?: string; lat: number; lon: number }
const BASE = "https://data.gdeltproject.org/gdeltv2/";
const GD = new Set(["data.gdeltproject.org"]);
const TOPIC: [string, RegExp][] = [
  ["disaster", /(^|;)(NATURAL_DISASTER|MANMADE_DISASTER_(?!IMPLIED))/], ["conflict", /(^|;)(ARMEDCONFLICT|MILITARY|KILL|TERROR|REBELLION|WB_2433_CONFLICT|BLOCKADE|SIEGE)/], ["protest", /(^|;)(PROTEST|STRIKE|DEMONSTRAT)/], ["crime", /(^|;)(CRIME|ARREST|KIDNAP|CORRUPTION|TRAFFICKING|DRUG_TRADE)/],
  ["health", /(^|;)(GENERAL_HEALTH|HEALTH_PANDEMIC|MEDICAL|DISEASE|EPIDEMIC)/], ["politics", /(^|;)(ELECTION|LEGISLATION|GENERAL_GOVERNMENT|LEADER|DEMOCRACY|CONSTITUTIONAL|DIPLOMACY)/], ["economy", /(^|;)(ECON_|WB_[0-9]+_(FINANCE|TRADE|MACRO))/],
];

/** The most exact place a story mentions, the first one it does. */
function whereIn(v: string): { name: string; lat: number; lon: number } | null {
  let best: { name: string; lat: number; lon: number; rank: number; at: number } | null = null;
  for (const p of v.split(";").slice(0, 120)) {
    const f = p.split("#");
    const rank = f[0] === "3" || f[0] === "4" ? 3 : f[0] === "2" || f[0] === "5" ? 2 : f[0] === "1" ? 1 : 0;
    const lat = number(f[5]), lon = number(f[6]);
    if (!rank || !located(lat, lon)) continue;
    const at = Number(f[8]) || 1e9;
    if (!best || rank > best.rank || (rank === best.rank && at < best.at)) best = { name: f[1] ?? "", lat: lat!, lon: lon!, rank, at };
  }
  return best;
}
const stamp = (s: string) => {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN;
};

/** One line of GDELT's list, or null when anything about it is off. */
export function story(line: string, now: number, translated: boolean): Story | null {
  const f = line.split("\t");
  if (f.length < 27 || f[2] !== "1") return null;
  const at = whereIn(f[10]);
  const title = text(/<PAGE_TITLE>([\s\S]*?)<\/PAGE_TITLE>/.exec(f[26])?.[1]?.replace(/&#(x?)([0-9a-f]{1,6});/gi, (_m, x, d) => { const c = parseInt(d, x ? 16 : 10); return c > 31 && c < 0x110000 && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : " "; }), 220);
  const time = stamp(f[1]);
  let u: URL;
  try {
    u = new URL(f[4]);
  } catch {
    return null;
  }
  if (!at || !title || title.length < 12 || !(time <= now + 900_000 && time > now - 24 * 3_600_000) || !/^https?:$/.test(u.protocol) || u.username || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || f[4].length > 600) return null;
  if (u.protocol === "http:") u.protocol = "https:";
  const themes = `${f[7]};${f[8]}`;
  return { id: createHash("sha256").update(u.href).digest("base64url").slice(0, 14), title, url: u.href, from: (text(f[3], 80) ?? u.hostname).toLowerCase(), lang: translated ? (/srclc:([a-z]{3})/.exec(f[25])?.[1] ?? "und") : "eng", time, topic: TOPIC.find(([, re]) => re.test(themes))?.[0] ?? "other", place: text(at.name, 100), lat: Math.round(at.lat * 1e3) / 1e3, lon: Math.round(at.lon * 1e3) / 1e3 };
}

/** The one file in a zip; its size is known and capped before anything is unpacked. */
export function unzipOne(b: Buffer, max: number): Promise<Buffer> {
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0 || b.readUInt16LE(e + 10) !== 1) return Promise.reject(new Error("that isn't a zip with one file"));
  const cd = b.readUInt32LE(e + 16);
  const [method, packed, size, at] = [b.readUInt16LE(cd + 10), b.readUInt32LE(cd + 20), b.readUInt32LE(cd + 24), b.readUInt32LE(cd + 42)];
  if (size > max || b.readUInt32LE(at) !== 0x04034b50) return Promise.reject(new Error("a zip I won't open"));
  const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
  const data = b.subarray(start, start + packed);
  return method === 0 ? Promise.resolve(data) : new Promise((ok, no) => inflateRaw(data, { maxOutputLength: max }, (err, out) => (err ? no(err) : ok(out))));
}

let shelf: { at: number; items: Story[] } | null = null;
let busy: Promise<Story[]> | null = null;
/** What was published in the last while, all over the world, by place. Fetched only while the news globe is open. */
export function storiesByPlace(now = Date.now()): Promise<Story[]> {
  if (shelf && now - shelf.at < 14 * 60_000) return Promise.resolve(shelf.items);
  busy ??= (async () => {
    const seen = new Map<string, Story>((shelf?.items ?? []).filter((s) => s.time > now - 4 * 3_600_000).map((s) => [s.id, s]));
    let ok = 0;
    for (const [list, kind, tr] of [["lastupdate.txt", "gkg", false], ["lastupdate-translation.txt", "translation.gkg", true]] as const) {
      try {
        const rows = new TextDecoder().decode((await readBytes(BASE + list, 4096, GD, 15_000)).bytes);
        const m = new RegExp(`(\\d{14})\\.${kind.replace(".", "\\.")}\\.csv\\.zip`, "i").exec(rows);
        if (!m) continue;
        // translated files arrive late: step back until one is there
        for (let back = 0; back < (tr ? 8 : 2); back++) {
          const s = new Date(stamp(m[1]) - back * 900_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
          const zip = await readBytes(`${BASE}${s}.${kind}.csv.zip`, 24_000_000, GD, 60_000).catch(() => null);
          if (!zip) continue;
          const raw = await unzipOne(Buffer.from(zip.bytes), 160_000_000);
          let from = 0, n = 0;
          while (from < raw.length) {
            let to = raw.indexOf(10, from);
            if (to < 0) to = raw.length;
            const st = story(raw.toString("utf8", from, to), now, tr);
            if (st) seen.set(st.id, st);
            from = to + 1;
            // a breath now and then, so nothing else in ADA waits for this
            if (++n % 150 === 0) await new Promise((r) => setImmediate(r));
          }
          ok++;
          break;
        }
      } catch {
        /* one of the two is enough */
      }
    }
    if (!ok && !seen.size) throw new Error("the world news list isn't answering");
    // a story syndicated to forty sites is one story, and no site floods the globe
    const titles = new Set<string>(), per = new Map<string, number>(), out: Story[] = [];
    for (const s of [...seen.values()].sort((a, b) => b.time - a.time)) {
      const key = s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const c = per.get(s.from) ?? 0;
      if (titles.has(key) || c >= 12) continue;
      titles.add(key);
      per.set(s.from, c + 1);
      out.push(s);
      if (out.length >= 1500) break;
    }
    shelf = { at: now, items: out };
    return out;
  })().finally(() => (busy = null));
  return busy;
}
export { parseFeed, UA };
