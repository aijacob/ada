/**
 * What is happening on Earth: earthquakes, tsunami bulletins, disasters, storms, fires and volcanoes, straight from
 * the agencies that publish them, with no key and no account. Brought over from Marsad, Old Port's live globe
 * (github.com/aijacob/marsad), with its rules: a report that fails a check is dropped, never patched up and shown,
 * and every one says who it is from and how sure it is.
 *
 * Nothing about you is sent: the feeds cover the whole planet, and what is near you is worked out here.
 */

/** 0 minor, 1 notable, 2 serious, 3 severe */
export type Severity = 0 | 1 | 2 | 3;
/** reviewed by a person, an official warning, two sources that agree, compiled by an agency, or automatic and unchecked */
export type Trust = "reviewed" | "official" | "corroborated" | "curated" | "preliminary";
export type Kind = "earthquake" | "tsunami" | "storm" | "wildfire" | "volcano" | "flood" | "drought" | "landslide" | "ice" | "other";
export interface WorldEvent {
  id: string;
  kind: Kind;
  title: string;
  place?: string;
  detail?: string;
  lat: number;
  lon: number;
  time: number;
  severity: Severity;
  magnitude?: number;
  depthKm?: number;
  link?: string;
  source: "USGS" | "NOAA" | "GDACS" | "NASA";
  trust: Trust;
}

// ---------------------------------------------------------------- fetching, from a fixed list of places only

const HOSTS = new Set(["earthquake.usgs.gov", "www.tsunami.gov", "www.gdacs.org", "eonet.gsfc.nasa.gov", "tle.ivanstanojevic.me", "celestrak.org"]);
const LINKS = new Set([...HOSTS, "gdacs.org", "www.nhc.noaa.gov", "www.metoc.navy.mil", "inciweb.wildfire.gov", "volcano.si.edu", "www.jma.go.jp", "reliefweb.int"]);
export const UA = "ADA (+https://github.com/aijacob/ada)";

/** Read one of the feeds: only from the list above, never through a redirect, never more than `max` bytes. */
export async function read(target: string, max = 8_000_000, hosts: ReadonlySet<string> = HOSTS, ms = 20_000): Promise<string> {
  return new TextDecoder().decode((await readBytes(target, max, hosts, ms)).bytes);
}
export async function readBytes(target: string, max: number, hosts: ReadonlySet<string>, ms = 20_000): Promise<{ bytes: Uint8Array; modified: number }> {
  const url = new URL(target);
  if (url.protocol !== "https:" || !hosts.has(url.hostname) || url.username || url.port) throw new Error(`won't read ${url.hostname}`);
  const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(ms), headers: { "user-agent": UA, accept: "*/*", ...(url.hostname.endsWith("digitraffic.fi") ? { "Digitraffic-User": "ADA" } : {}) } });
  if (!r.ok || !r.body) throw new Error(`${url.hostname} answered ${r.status}`);
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    n += c.length;
    if (n > max) throw new Error(`${url.hostname} sent too much`);
    parts.push(c);
  }
  const bytes = new Uint8Array(n);
  let o = 0;
  for (const p of parts) bytes.set(p, o), (o += p.length);
  return { bytes, modified: Date.parse(r.headers.get("last-modified") ?? "") || 0 };
}

// ---------------------------------------------------------------- checks

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const text = (v: unknown, max = 160): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&nbsp;/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s) : undefined;
};
export const number = (v: unknown, lo = -Infinity, hi = Infinity): number | undefined => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};
/** On Earth, and not at 0,0, where broken geocoders put things. */
export const located = (lat: unknown, lon: unknown): boolean => number(lat, -90, 90) !== undefined && number(lon, -180, 180) !== undefined && !(Math.abs(Number(lat)) < 0.01 && Math.abs(Number(lon)) < 0.01);
const timely = (t: number, now: number, age: number) => Number.isFinite(t) && t <= now + 15 * 60_000 && t >= now - age;
const link = (v: unknown): string | undefined => {
  try {
    const u = new URL(String(v));
    if (u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" && LINKS.has(u.hostname) && !u.username && !u.port ? u.toString() : undefined;
  } catch {
    return undefined;
  }
};
const once = (list: WorldEvent[]) => {
  const seen = new Set<string>();
  return list.filter((e) => !seen.has(e.id) && seen.add(e.id));
};

export function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const s = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}
const COMPASS = ["north", "north east", "east", "south east", "south", "south west", "west", "north west"];
/** Which way b lies from a, in words. */
export function wayTo(aLat: number, aLon: number, bLat: number, bLon: number): string {
  const r = Math.PI / 180;
  const y = Math.sin((bLon - aLon) * r) * Math.cos(bLat * r);
  const x = Math.cos(aLat * r) * Math.sin(bLat * r) - Math.sin(aLat * r) * Math.cos(bLat * r) * Math.cos((bLon - aLon) * r);
  return COMPASS[Math.round((((Math.atan2(y, x) / r + 360) % 360) / 45)) % 8];
}

// ---------------------------------------------------------------- the feeds

export function parseQuakes(raw: string, now = Date.now()): WorldEvent[] {
  const list = JSON.parse(raw)?.features;
  if (!Array.isArray(list)) throw new Error("the earthquake feed changed shape");
  const out: WorldEvent[] = [];
  for (const f of list.slice(0, 20_000)) {
    const p = f?.properties ?? {};
    const [lon, lat, depth] = f?.geometry?.coordinates ?? [];
    const mag = number(p.mag, -2, 10);
    if (mag === undefined || (p.type && p.type !== "earthquake") || p.status === "deleted" || !/^[\w.-]{2,64}$/.test(String(f.id)) || !located(lat, lon) || !timely(p.time, now, 10 * DAY)) continue;
    const severity = Math.max(mag >= 6 ? 3 : mag >= 5 ? 2 : mag >= 4 ? 1 : 0, p.alert === "red" || p.alert === "orange" ? 3 : p.alert === "yellow" ? 2 : 0) as Severity;
    out.push({ id: `usgs:${f.id}`, kind: "earthquake", title: `Magnitude ${mag.toFixed(1)} earthquake`, place: text(p.place, 140), lat, lon, time: p.time, severity, magnitude: Math.round(mag * 10) / 10, depthKm: number(depth, -10, 800), link: link(p.url), source: "USGS", trust: p.status === "reviewed" ? "reviewed" : "preliminary" });
  }
  return once(out).sort((a, b) => b.time - a.time);
}

const block = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]);
const one = (xml: string, tag: string) => new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1];
const refuse = (xml: string) => {
  if (/<!ENTITY/i.test(xml)) throw new Error("refused a suspicious feed");
};
const calm = (s: string | undefined) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s,.(-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase()) : s);

/** NOAA's bulletins. "No tsunami threat" is kept too: after a big quake that is the news people look for. */
export function parseTsunami(xml: string, now = Date.now()): WorldEvent[] {
  refuse(xml);
  if (!/<feed[\s>]/.test(xml)) throw new Error("the tsunami feed changed shape");
  const KEEP: Record<string, [number, Severity]> = { warning: [DAY, 3], threat: [DAY, 3], advisory: [DAY, 2], watch: [DAY, 2], information: [3 * DAY, 0] };
  const out: WorldEvent[] = [];
  for (const e of block(xml, "entry").slice(0, 200)) {
    const summary = (one(e, "summary") ?? "").replace(/<br\s*\/?>|<\/(?:div|p)>/gi, "\n").replace(/<[^>]*>/g, " ").split("\n").map((l) => l.replace(/\s+/g, " ").trim());
    const field = (n: string) => summary.find((l) => l.toLowerCase().startsWith(`${n.toLowerCase()}:`))?.slice(n.length + 1).trim();
    const what = (field("Category") ?? "").toLowerCase().split(/\s+/)[0];
    const keep = KEEP[what];
    const lat = number(one(e, "geo:lat")), lon = number(one(e, "geo:long"));
    const time = Date.parse(one(e, "updated") ?? "");
    const path = /\/events\/([A-Z]{4})\/(\d{4})\/(\d\d)\/(\d\d)\/([A-Za-z0-9]+)\//.exec(e);
    if (!keep || !path || !located(lat, lon) || !timely(time, now, keep[0])) continue;
    const note = text(field("Note")?.replace(/^\*\s*/, ""), 200);
    const none = /\bno (?:tsunami )?(?:danger|threat)\b|\bno tsunami\b/i.test(note ?? "");
    const mag = number(/^([\d.]+)/.exec(field("Preliminary Magnitude") ?? "")?.[1], 0, 10);
    const href = [...e.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h.includes("/events/"));
    out.push({ id: `tsunami:${path.slice(1).join("-")}`, kind: "tsunami", title: what === "information" ? (none ? "No tsunami threat" : "Tsunami information") : `Tsunami ${what}`, place: calm(text(one(e, "title"), 100)), detail: note, lat: lat!, lon: lon!, time, severity: keep[1], ...(mag === undefined ? {} : { magnitude: mag }), link: link(href.find((h) => h.endsWith(".txt")) ?? href[0]), source: "NOAA", trust: "official" });
  }
  return out;
}

/** GDACS, the UN and European Commission's alerts, rated by what an event means for people. */
export function parseDisasters(xml: string, now = Date.now()): WorldEvent[] {
  refuse(xml);
  if (!/<channel[\s>]/.test(xml)) throw new Error("the disaster feed changed shape");
  const KIND: Record<string, [Kind, string]> = { EQ: ["earthquake", "Earthquake"], TC: ["storm", "Tropical cyclone"], FL: ["flood", "Flood"], VO: ["volcano", "Volcanic eruption"], DR: ["drought", "Drought"], WF: ["wildfire", "Wildfire"], TS: ["tsunami", "Tsunami"] };
  const out: WorldEvent[] = [];
  for (const it of block(xml, "item").slice(0, 1000)) {
    if (one(it, "gdacs:iscurrent")?.trim() === "false") continue;
    const type = (one(it, "gdacs:eventtype") ?? "").trim().toUpperCase();
    const id = (one(it, "gdacs:eventid") ?? "").trim();
    const lat = number(one(it, "geo:lat")), lon = number(one(it, "geo:long"));
    const time = Date.parse(one(it, "gdacs:fromdate") ?? one(it, "pubDate") ?? "");
    if (!KIND[type] || !/^\w{1,20}$/.test(id) || !located(lat, lon) || !timely(time, now, 400 * DAY)) continue;
    const how = text(one(it, "gdacs:severity")) ?? "";
    const name = text(one(it, "gdacs:eventname"), 60)?.replace(/-\d+$/, "");
    const mag = type === "EQ" ? number(/Magnitude\s+([\d.]+)/i.exec(how)?.[1], 0, 10) : undefined;
    const storm = /^(Tropical (?:Storm|Depression)|(?:Super )?Typhoon|Hurricane|Cyclone)/i.exec(how)?.[1];
    const people = text(one(it, "gdacs:population"), 160);
    out.push({
      id: `gdacs:${type}${id}`,
      kind: KIND[type][0],
      title: mag !== undefined ? `Magnitude ${mag.toFixed(1)} earthquake` : type === "TC" && name ? `${storm ? storm.charAt(0).toUpperCase() + storm.slice(1).toLowerCase() : "Cyclone"} ${calm(name.toUpperCase())}` : type === "VO" && name ? `${KIND[type][1]}, ${calm(name.toUpperCase())}` : KIND[type][1],
      place: text(one(it, "gdacs:country"), 80),
      ...(people && !/^0\s|\bis 0\b(?!\s*\()/.test(people) ? { detail: people } : {}),
      lat: lat!,
      lon: lon!,
      time,
      severity: ({ green: 0, orange: 2, red: 3 } as Record<string, Severity>)[(one(it, "gdacs:alertlevel") ?? "").trim().toLowerCase()] ?? 0,
      ...(mag === undefined ? {} : { magnitude: mag }),
      link: link(one(it, "link")?.trim()),
      source: "GDACS",
      trust: "official",
    });
  }
  return once(out).sort((a, b) => b.severity - a.severity || b.time - a.time);
}

/** NASA EONET: open fires, storms and volcanoes, compiled from agencies around the world. */
export function parseNature(raw: string, now = Date.now()): WorldEvent[] {
  const list = JSON.parse(raw)?.events;
  if (!Array.isArray(list)) throw new Error("the natural events feed changed shape");
  const KIND: Record<string, Kind> = { wildfires: "wildfire", severeStorms: "storm", volcanoes: "volcano", floods: "flood", drought: "drought", landslides: "landslide", seaLakeIce: "ice" };
  const out: WorldEvent[] = [];
  for (const e of list.slice(0, 5000)) {
    const kind = KIND[e?.categories?.[0]?.id] ?? "other";
    const pts = (Array.isArray(e?.geometry) ? e.geometry : [])
      .filter((g: any) => g?.type === "Point" && located(g.coordinates?.[1], g.coordinates?.[0]))
      .map((g: any) => ({ lon: g.coordinates[0], lat: g.coordinates[1], t: Date.parse(g.date), v: number(g.magnitudeValue, 0, 1e7), u: String(g.magnitudeUnit ?? "") }))
      .sort((a: { t: number }, b: { t: number }) => a.t - b.t);
    const at = pts.at(-1);
    const title = text(e?.title, 140);
    if (!at || !title || !/^[\w.-]{2,64}$/.test(String(e.id)) || !timely(at.t, now, 365 * DAY)) continue;
    const kts = at.u === "kts" ? at.v : undefined;
    const severity: Severity = kind === "storm" ? (kts === undefined ? 1 : kts >= 96 ? 3 : kts >= 64 ? 2 : kts >= 34 ? 1 : 0) : kind === "volcano" ? 2 : kind === "ice" ? 0 : 1;
    out.push({ id: `nasa:${e.id}`, kind, title, lat: at.lat, lon: at.lon, time: at.t, severity, ...(kts ? { detail: `Winds around ${Math.round(kts * 1.852)} km/h` } : {}), link: (e.sources ?? []).map((s: any) => link(s?.url)).find(Boolean), source: "NASA", trust: "curated" });
  }
  return once(out).sort((a, b) => b.time - a.time);
}

/** Reports of the same thing from two publishers confirm each other, and are told once. */
export function agree(all: WorldEvent[]): WorldEvent[] {
  const list = all.map((e) => ({ ...e }));
  const quakes = list.filter((e) => e.source === "USGS");
  const drop = new Set<string>();
  for (const e of list) {
    if (e.source === "USGS") continue;
    if (e.kind === "earthquake" || e.kind === "tsunami") {
      const m = quakes.find((q) => Math.abs(q.time - e.time) < (e.kind === "tsunami" ? 3 * HOUR : HOUR) && km(q.lat, q.lon, e.lat, e.lon) < (e.kind === "tsunami" ? 300 : 150) && (e.magnitude === undefined || Math.abs((q.magnitude ?? 0) - e.magnitude) <= 0.6));
      if (!m) continue;
      if (m.trust === "preliminary") m.trust = "corroborated";
      if (e.kind === "earthquake") {
        // GDACS knows what it means for people; USGS knows the quake
        m.severity = Math.max(m.severity, e.severity) as Severity;
        m.detail ??= e.detail;
        drop.add(e.id);
      } else e.trust = "corroborated";
    } else if (e.kind === "storm" && e.source === "GDACS") {
      const name = e.title.split(" ").pop()!.toLowerCase();
      const m = name.length > 2 && list.find((x) => x.source === "NASA" && x.kind === "storm" && x.title.toLowerCase().includes(name));
      if (m) {
        e.trust = "corroborated";
        e.severity = Math.max(e.severity, m.severity) as Severity;
        e.detail ??= m.detail;
        drop.add(m.id);
      }
    }
  }
  return list.filter((e) => !drop.has(e.id));
}

export const FEEDS: { id: string; name: string; every: number; load: () => Promise<WorldEvent[]> }[] = [
  { id: "quakes", name: "US Geological Survey", every: 60_000, load: async () => parseQuakes(await read("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson")) },
  {
    id: "tsunami",
    name: "NOAA Tsunami Warning Centers",
    every: 2 * 60_000,
    load: async () => {
      const got = await Promise.allSettled(["PAAQ", "PHEB"].map(async (c) => parseTsunami(await read(`https://www.tsunami.gov/events/xml/${c}Atom.xml`, 2_000_000))));
      const ok = got.filter((g): g is PromiseFulfilledResult<WorldEvent[]> => g.status === "fulfilled");
      if (!ok.length) throw (got[0] as PromiseRejectedResult).reason;
      return once(ok.flatMap((g) => g.value));
    },
  },
  { id: "disasters", name: "GDACS (UN and European Commission)", every: 10 * 60_000, load: async () => parseDisasters(await read("https://www.gdacs.org/xml/rss.xml", 6_000_000, HOSTS, 25_000)) },
  { id: "nature", name: "NASA EONET", every: 10 * 60_000, load: async () => parseNature(await read("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=500", 8_000_000, HOSTS, 25_000)) },
];
