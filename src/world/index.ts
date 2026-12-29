import { join } from "node:path";
import { findPlace } from "../hands/weather.js";
import { JsonFile } from "../util/json-store.js";
import { log, newId } from "../util/misc.js";
import type { WorldAsk } from "./ask.js";
import { CAMERA_PLACES, camerasNear, type Cam } from "./cameras.js";
import { agree, FEEDS, km, read, text, wayTo, type Kind, type WorldEvent } from "./events.js";
import { orbit, passes, spotAt, type Spot } from "./station.js";

/**
 * The world, as ADA sees it: the checked reports of what is happening on Earth, the places you asked her to watch, the
 * space station, planes overhead and public cameras. From Marsad, Old Port's live globe.
 * Nothing is fetched until you ask, open the globe or have her watch a place.
 */
export interface Watched { id: string; name: string; lat: number; lon: number; /** a whole country or state */ wide: boolean; kinds: Kind[]; since: number }
export interface WorldView {
  /** they asked to see it: the window comes up if it was put away */
  open?: boolean;
  /** open the globe, and where to turn it */
  look?: { lat: number; lon: number; name: string; wide?: boolean };
  /** what to point out */
  show?: string[];
  cams?: Pick<Cam, "id" | "name" | "region" | "by">[];
  next?: boolean;
  station?: boolean;
  /** the news of the world, by place */
  news?: boolean;
  close?: boolean;
}
export interface Answer { text: string; view?: WorldView }

const HOUR = 3_600_000;
const LABEL: Record<Kind, [string, string]> = { earthquake: ["earthquake", "earthquakes"], tsunami: ["tsunami bulletin", "tsunami bulletins"], storm: ["storm", "storms"], wildfire: ["wildfire", "wildfires"], volcano: ["erupting volcano", "erupting volcanoes"], flood: ["flood", "floods"], drought: ["drought", "droughts"], landslide: ["landslide", "landslides"], ice: ["iceberg", "icebergs"], other: ["event", "events"] };
const TRUST = { reviewed: "checked by a seismologist", official: "official", corroborated: "confirmed by two sources", curated: "compiled by NASA", preliminary: "automatic, not yet checked" } as const;
const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  return m < 2 ? "just now" : m < 55 ? `${m} minutes ago` : m < 90 ? "an hour ago" : m < 36 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
};
/** "ESE" as people say it */
const WIND = (d: string) => (/^[NSEW]$/.test(d) ? ({ N: "north", S: "south", E: "east", W: "west" } as Record<string, string>)[d] : `${d.includes("N") ? "north" : "south"} ${d.includes("E") ? "east" : "west"}`);
const many = (n: number, k: Kind[]) => (k.length === 1 ? LABEL[k[0]][n === 1 ? 0 : 1] : n === 1 ? "report" : "serious reports");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** How far away something this size matters. An earthquake is felt further the bigger it is. */
export const reach = (e: WorldEvent) => (e.kind === "earthquake" ? (e.magnitude ?? 0) >= 7 ? 1500 : (e.magnitude ?? 0) >= 6 ? 700 : (e.magnitude ?? 0) >= 5 ? 350 : 150 : e.kind === "tsunami" ? 2500 : e.kind === "storm" ? 800 : e.kind === "volcano" ? 300 : 200);
const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/^0/, "").toLowerCase();
const day = (t: number, now: number) => {
  const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  const h = new Date(t).getHours();
  return d === 0 ? (h >= 17 ? "tonight" : "today") : d === 1 ? (h < 9 ? "tomorrow morning" : h >= 17 ? "tomorrow evening" : "tomorrow") : `on ${new Date(t).toLocaleDateString("en-GB", { weekday: "long" })}`;
};

export class World {
  private file: JsonFile<{ watched: Watched[]; told: string[] }>;
  private got = new Map<string, { at: number; items: WorldEvent[]; error?: string }>();
  constructor(dataDir: string, private o: { home: () => string; tell: (text: string, title: string, e: WorldEvent) => void; feeds?: typeof FEEDS; place?: typeof findPlace }) {
    this.file = new JsonFile(join(dataDir, "world.json"), { watched: [], told: [] });
    for (const k of ["watched", "told"] as const) if (!Array.isArray(this.file.value[k])) this.file.value[k] = [];
  }
  get watched(): Watched[] {
    return this.file.value.watched;
  }
  unwatch(id: string) {
    this.file.value.watched = this.watched.filter((w) => w.id !== id);
    this.file.touch();
  }
  flush() {
    this.file.flush();
  }

  /** Everything the agencies report now, cross-checked. One feed failing leaves the rest. */
  async events(now = Date.now()): Promise<{ items: WorldEvent[]; missing: string[] }> {
    const feeds = this.o.feeds ?? FEEDS;
    await Promise.all(
      feeds.map(async (f) => {
        const had = this.got.get(f.id);
        if (had && now - had.at < f.every) return;
        try {
          this.got.set(f.id, { at: now, items: await f.load() });
        } catch (e) {
          // what was known stays for a while; then it is better to say nothing than something stale
          log.warn(`world: ${f.name}: ${(e as Error).message}`);
          this.got.set(f.id, { at: now, items: had && now - had.at < 2 * HOUR ? had.items : [], error: (e as Error).message });
        }
      }),
    );
    return { items: agree(feeds.flatMap((f) => this.got.get(f.id)?.items ?? [])), missing: feeds.filter((f) => this.got.get(f.id)?.error && !this.got.get(f.id)!.items.length).map((f) => f.name) };
  }

  /** "" is where you live, from Look › Overview. */
  private async where(name: string): Promise<{ name: string; lat: number; lon: number; wide: boolean }> {
    const q = name || this.o.home();
    if (!q) throw new Error("I don't know where you live. Set your city in Look › Overview, or say the place");
    const { at, place } = await (this.o.place ?? findPlace)(q);
    return { name: name ? place : "you", lat: at.latitude, lon: at.longitude, wide: /^(?:PCL|ADM1|CONT|RGN)/.test(at.feature_code ?? "") };
  }
  private inPlace(e: WorldEvent, at: { name: string; lat: number; lon: number; wide: boolean }): boolean {
    if (at.wide && `${e.place ?? ""} ${e.title}`.toLowerCase().includes(at.name.split(",")[0].toLowerCase())) return true;
    return km(at.lat, at.lon, e.lat, e.lon) <= Math.max(reach(e), at.wide ? 600 : 300);
  }

  async ask(a: WorldAsk, now = Date.now()): Promise<Answer> {
    switch (a.action) {
      case "close":
        return { text: "Okay.", view: { close: true } };
      case "globe": {
        if (!a.place) return { text: "Here's the world, as it is right now.", view: { open: true } };
        const at = await this.where(a.place);
        const near = (await this.events(now)).items.filter((e) => e.severity > 0 && this.inPlace(e, at));
        return { text: `${cap(at.name)}.${near.length ? ` ${near.length === 1 ? "One thing is" : `${near.length} things are`} going on around there: ${near.slice(0, 2).map((e) => this.line(e, now)).join("; ")}.` : ""}`, view: { open: true, look: at, show: near.slice(0, 8).map((e) => e.id) } };
      }
      case "events":
        return this.tell(a, now);
      case "station": {
        const p = spotAt(await orbit(now), now);
        if (!p) throw new Error("the station's position didn't come out");
        const near = await this.over(p);
        return { text: `The space station is ${near}, ${Math.round(p.km)} kilometres up, moving at 28,000 kilometres an hour.`, view: { look: { lat: p.lat, lon: p.lon, name: "Space station" }, station: true } };
      }
      case "passes": {
        const at = await this.where(a.place ?? "");
        const next = passes(await orbit(now), at.lat, at.lon, now);
        const from = at.name === "you" ? "" : ` from ${at.name}`;
        if (!next.length) return { text: `No good view of the space station${from} in the next five days. It passes over, but not in a dark sky while it's in the sun.` };
        const [p] = next;
        return { text: `${cap(day(p.from, now))} at ${clock(p.from)}${from}: look ${p.rises}. It ${p.sets === p.rises ? "climbs and fades there" : `crosses to the ${p.sets}`} in about ${Math.max(1, Math.round((p.to - p.from) / 60_000))} minutes, ${p.height > 60 ? "almost straight overhead" : p.height > 40 ? "high in the sky" : "fairly low"}, like a bright steady star. The sky has to be clear.${next.length > 1 ? `\n\n${next.map((x) => `- ${new Date(x.from).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}, ${clock(x.from)} to ${clock(x.to)}: ${x.rises} to ${x.sets}, up to ${x.height} degrees`).join("\n")}` : ""}` };
      }
      case "planes":
        return this.planes(a.place ?? "", now);
      case "next_camera":
        return { text: "Next one.", view: { next: true } };
      case "cameras":
        return this.cameras(a.place ?? "");
      case "watch": {
        const at = await this.where(a.place ?? "");
        const name = at.name === "you" ? this.o.home() : at.name;
        this.file.value.watched = [...this.watched.filter((w) => w.name.toLowerCase() !== name.toLowerCase()), { id: newId("w_"), name, lat: at.lat, lon: at.lon, wide: at.wide, kinds: a.kinds ?? [], since: now }].slice(-20);
        this.file.touch();
        const here = (await this.events(now)).items.filter((e) => e.trust !== "preliminary" && e.severity > 0 && now - e.time < 72 * HOUR && (!a.kinds?.length || a.kinds.includes(e.kind)) && this.inPlace(e, at));
        // what is already going on is told now, not as a surprise later
        this.file.value.told = [...this.file.value.told, ...here.map((e) => e.id)].slice(-500);
        return { text: `I'm watching ${name}. I'll tell you as soon as an agency confirms ${a.kinds?.length ? `${/^[aeiou]/.test(LABEL[a.kinds[0]][0]) ? "an" : "a"} ${LABEL[a.kinds[0]][0]}` : "anything serious"} there. I'm not an official warning service, so keep your phone's emergency alerts on too.${here.length ? ` Right now: ${here.slice(0, 2).map((e) => this.line(e, now)).join("; ")}.` : ""}` };
      }
      case "unwatch": {
        const q = (a.place || this.o.home()).toLowerCase();
        const w = this.watched.find((x) => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase().split(",")[0]));
        if (!w) return { text: this.watched.length ? `I'm not watching ${a.place}. I'm watching ${this.watched.map((x) => x.name).join(", ")}.` : "I'm not watching any places." };
        this.unwatch(w.id);
        return { text: `Okay, I've stopped watching ${w.name}.` };
      }
      case "watching":
        return { text: this.watched.length ? `I'm watching ${this.watched.map((w) => `${w.name}${w.kinds.length ? ` for ${LABEL[w.kinds[0]][1]}` : ""}`).join(", ")}.` : "No places yet. Say “watch over Kochi”, or “tell me if there's an earthquake near Kochi”." };
    }
  }

  private line(e: WorldEvent, now: number, from?: { lat: number; lon: number; name: string }): string {
    const far = from ? km(from.lat, from.lon, e.lat, e.lon) : 0;
    const where = from && far > 5 ? `${Math.round(far / (far > 100 ? 10 : 1)) * (far > 100 ? 10 : 1)} kilometres ${wayTo(from.lat, from.lon, e.lat, e.lon)} of ${from.name}` : e.place ? (/^\d/.test(e.place) ? e.place.replace(/^(\d+) km ([NSEW]{1,3}) of /, (_m, n: string, d: string) => `${n} kilometres ${WIND(d)} of `) : e.kind === "tsunami" || e.kind === "earthquake" ? `near ${e.place}` : `in ${e.place}`) : "";
    const lead = e.kind === "earthquake" ? `a magnitude ${e.magnitude?.toFixed(1)} earthquake` : e.title;
    return `${lead}${where ? ` ${where}` : ""}, ${ago(e.time, now)}`;
  }

  private async tell(a: WorldAsk, now: number): Promise<Answer> {
    const kinds = a.kinds ?? [];
    const at = a.place === undefined ? null : await this.where(a.place);
    const { items, missing } = await this.events(now);
    // fires, storms and eruptions go on for days: "today" means the ones still going
    const hours = a.hours ?? (kinds.length === 1 && kinds[0] === "earthquake" ? 24 : 0);
    let hit = items.filter((e) => (!kinds.length || kinds.includes(e.kind)) && (!at || this.inPlace(e, at)) && (e.kind !== "earthquake" ? true : now - e.time <= (hours || 72) * HOUR) && (e.kind !== "tsunami" || e.severity > 0 || kinds.length === 1));
    if (!kinds.length) hit = hit.filter((e) => e.severity >= (at ? 1 : 2) && (e.kind !== "drought" || !!at) && now - e.time < 30 * 24 * HOUR);
    const held = missing.length ? ` I couldn't reach ${missing.join(" or ")} just now.` : "";
    const there = at ? (at.name === "you" ? " near you" : ` ${at.wide ? "in" : "near"} ${at.name}`) : "";
    const when = !hours || !kinds.includes("earthquake") ? "" : hours <= 3 ? " in the last few hours" : hours <= 24 ? " in the last day" : hours <= 48 ? " in the last two days" : " in the last week";
    if (!hit.length) {
      if (missing.length && missing.length >= (this.o.feeds ?? FEEDS).length) throw new Error("none of the agencies answered. Check the internet connection");
      const quake = kinds.includes("earthquake");
      return { text: `${kinds.length === 1 && kinds[0] === "tsunami" ? `No tsunami warnings${there} right now.` : `No ${kinds.length ? LABEL[kinds[0]][1] : "serious events"} reported${there}${when}.`}${quake && hours <= 3 ? " A small or very new one can take 10 or 20 minutes to show up. If you felt strong shaking and you're near the coast, move to high ground and don't wait for a warning." : ""}${held}`, view: at ? { look: at } : undefined };
    }
    hit.sort((x, y) => (a.biggest || !kinds.length || !kinds.includes("earthquake") ? y.severity - x.severity || (y.magnitude ?? 0) - (x.magnitude ?? 0) : 0) || y.time - x.time);
    const from = at && !at.wide ? at : undefined;
    const top = hit[0];
    const mind = hit.find((e) => e.trust === "preliminary" && hit.indexOf(e) < 2);
    const said = a.biggest || hit.length === 1
      ? `${cap(this.line(top, now, from))}.${top.detail ? ` ${top.detail.replace(/[.]?$/, ".")}` : ""}`
      : `${hit.length} ${many(hit.length, kinds)}${there}${when}. ${kinds.includes("earthquake") && hit.length > 2 ? `The strongest was ${this.line([...hit].sort((x, y) => (y.magnitude ?? 0) - (x.magnitude ?? 0))[0], now, from)}.` : `${cap(hit.slice(0, kinds.length ? 2 : 3).map((e) => this.line(e, now, from)).join("; "))}.`}`;
    const tsunami = kinds.includes("earthquake") && items.find((e) => e.kind === "tsunami" && km(e.lat, e.lon, top.lat, top.lon) < 400 && Math.abs(e.time - top.time) < 6 * HOUR);
    return {
      text: `${said}${mind ? " That one is automatic and not checked yet, so the numbers may change." : ""}${tsunami ? ` ${tsunami.title}${tsunami.severity ? `. ${tsunami.detail ?? ""} Follow the official advice where you are.` : " from it, according to NOAA."}` : ""}${held}\n\n${hit.slice(0, 12).map((e) => `- ${cap(this.line(e, now))} (${e.source}, ${TRUST[e.trust]})${e.link ? ` ${e.link}` : ""}`).join("\n")}`,
      view: { look: at && !a.biggest ? at : { lat: top.lat, lon: top.lon, name: top.title }, show: hit.slice(0, 30).map((e) => e.id) },
    };
  }

  /** What the station is over, in words: the sea or land it is above, by the nearest big place. */
  private async over(p: Spot): Promise<string> {
    const [name, d] = BIG.map(([n, la, lo]) => [n, km(p.lat, p.lon, la, lo)] as const).sort((a, b) => a[1] - b[1])[0];
    const c = BIG.find((b) => b[0] === name)!;
    return d < 250 ? `right over ${name}` : `about ${Math.round(d / 100) * 100} kilometres ${wayTo(c[1], c[2], p.lat, p.lon)} of ${name}`;
  }

  private async planes(place: string, now: number): Promise<Answer> {
    const at = await this.where(place);
    const j = JSON.parse(await read(`https://api.adsb.lol/v2/lat/${at.lat.toFixed(2)}/lon/${at.lon.toFixed(2)}/dist/40`, 4_000_000, new Set(["api.adsb.lol"]), 12_000));
    const list = (Array.isArray(j.ac) ? j.ac : [])
      .filter((p: any) => typeof p.lat === "number" && typeof p.lon === "number" && p.alt_baro !== "ground" && !(p.seen_pos > 60))
      .map((p: any) => ({ call: text(p.flight, 10), type: text(p.desc, 40) ?? text(p.t, 8), alt: Number(p.alt_baro) || 0, lat: p.lat, lon: p.lon, d: km(at.lat, at.lon, p.lat, p.lon) }))
      .sort((a: any, b: any) => a.d - b.d);
    const there = at.name === "you" ? "you" : at.name;
    if (!list.length) return { text: `I can't see any planes near ${there} right now. The map is built by volunteers, so there are gaps.` };
    const say = (p: any) => `${p.call ? flight(p.call) : "one that isn't sending its name"}${p.type ? `, ${/^[aeiou]/i.test(plane(p.type)) ? "an" : "a"} ${plane(p.type)}` : ""}, ${Math.round(p.d)} kilometres ${wayTo(at.lat, at.lon, p.lat, p.lon)}${p.alt > 0 ? ` at ${(Math.round(p.alt / 100) * 100).toLocaleString("en-GB")} feet` : ""}`;
    void now;
    return { text: `The nearest to ${there} is ${say(list[0])}.${list.length > 1 ? ` ${list.length - 1} more within 75 kilometres.` : ""}\n\n${list.slice(0, 10).map((p: any) => `- ${cap(say(p))}`).join("\n")}\n\nPositions from adsb.lol (ODbL).` };
  }

  private async cameras(place: string): Promise<Answer> {
    // "Piccadilly" is a road the camera list knows and the place finder may not
    const words = place.replace(/\b(?:in|near|at|the|live|traffic|cameras?)\b/g, " ").replace(/\s+/g, " ").trim();
    let at: { name: string; lat: number; lon: number } | null = LANDMARKS[words] ? { name: cap(words), ...LANDMARKS[words] } : null;
    at ??= await this.where(place).catch(() => null);
    if (!at) return { text: `I couldn't find ${place}. I have public cameras in ${CAMERA_PLACES.join(", ")}.` };
    const cams = await camerasNear(at.lat, at.lon, LANDMARKS[words] ? words : "", 12);
    if (!cams.length) return { text: `There are no open public cameras around ${at.name} that I can use. I have ${CAMERA_PLACES.join(", ")}.` };
    return { text: `${cap(at.name)}: ${cams.length} public cameras, from ${cams[0].by}. This is ${cams[0].name}. Say “next camera” for another.`, view: { cams: cams.map(({ id, name, region, by }) => ({ id, name, region, by })) } };
  }

  /** The places you asked her to watch: speaks up when something confirmed happens there. */
  async tick(now = Date.now()): Promise<void> {
    if (!this.watched.length) return;
    const told = new Set(this.file.value.told);
    const { items } = await this.events(now);
    for (const e of items) {
      // an automatic solution can be withdrawn a minute later: she waits for a person or a second source
      if (told.has(e.id) || e.trust === "preliminary" || e.severity < 1 || now - e.time > 12 * HOUR) continue;
      const w = this.watched.find((x) => (!x.kinds.length ? e.severity >= 2 || (e.kind === "earthquake" && km(x.lat, x.lon, e.lat, e.lon) < 150) : x.kinds.includes(e.kind)) && e.time > x.since - HOUR && this.inPlace(e, x));
      if (!w) continue;
      told.add(e.id);
      this.file.value.told = [...told].slice(-500);
      this.file.touch();
      const coast = e.kind === "tsunami" && e.severity > 0 ? " If you're near the coast, move to high ground now and follow the local authorities." : e.kind === "earthquake" && (e.magnitude ?? 0) >= 6 ? " Aftershocks are likely. Check on the people there." : "";
      this.o.tell(`${cap(this.line(e, now, w.wide ? undefined : w))}. ${e.detail ? `${e.detail.replace(/[.]?$/, ".")} ` : ""}That's from ${e.source}, ${TRUST[e.trust]}.${coast}`, `${e.title} near ${w.name}`, e);
    }
  }

  /** For the briefing: only what is serious and close to home, or very big anywhere in the last day. */
  async brief(now = Date.now()): Promise<string | undefined> {
    const at = this.o.home() ? await this.where("").catch(() => null) : null;
    const { items } = await this.events(now);
    const e = items.filter((x) => x.trust !== "preliminary" && now - x.time < 24 * HOUR && ((at && x.severity >= 2 && this.inPlace(x, at)) || (x.kind === "earthquake" ? (x.magnitude ?? 0) >= 7 : x.severity === 3 && x.kind !== "drought"))).sort((a, b) => b.severity - a.severity || b.time - a.time)[0];
    return e ? `In the world: ${this.line(e, now, at && this.inPlace(e, at) ? at : undefined)}.` : undefined;
  }

  /** The station's path for the globe: a spot every half minute, half an hour back and ninety minutes on. */
  async path(now = Date.now()): Promise<Spot[]> {
    const sat = await orbit(now);
    const out: Spot[] = [];
    for (let t = now - 30 * 60_000; t <= now + 90 * 60_000; t += 30_000) {
      const p = spotAt(sat, t);
      if (p) out.push(p);
    }
    return out;
  }
}

const AIRLINES: Record<string, string> = { UAE: "Emirates", FDB: "flydubai", ETD: "Etihad", ABY: "Air Arabia", AXB: "Air India Express", AIC: "Air India", IGO: "IndiGo", AKJ: "Akasa Air", SEJ: "SpiceJet", QTR: "Qatar Airways", SVA: "Saudia", OMA: "Oman Air", GFA: "Gulf Air", KAC: "Kuwait Airways", BAW: "British Airways", VIR: "Virgin Atlantic", EZY: "easyJet", RYR: "Ryanair", DLH: "Lufthansa", AFR: "Air France", KLM: "KLM", THY: "Turkish Airlines", SIA: "Singapore Airlines", CPA: "Cathay Pacific", QFA: "Qantas", AAL: "American", DAL: "Delta", UAL: "United", SWA: "Southwest", JBU: "JetBlue", ACA: "Air Canada", FDX: "FedEx", UPS: "UPS", ANA: "ANA", JAL: "Japan Airlines", ETH: "Ethiopian", MSR: "EgyptAir", PIA: "Pakistan International", ALK: "SriLankan" };
const flight = (call: string) => {
  const m = /^([A-Z]{3})(\d\w*)$/.exec(call);
  return m && AIRLINES[m[1]] ? `${AIRLINES[m[1]]} ${m[2]}` : `flight ${call}`;
};
/** "B77W" is a Boeing 777, "A388" an Airbus A380. */
const plane = (t: string) => {
  const m = /^(?:B7([0-8])[0-9A-Z]|B3([789X])[MX]|A3([0-9])[0-9A-Z]|A(2[01])N|A(1[89]|2[01])\w?)$/.exec(t);
  if (m) return m[1] ? `Boeing 7${m[1]}7` : m[2] ? "Boeing 737 MAX" : m[4] ? `Airbus A3${m[4]}neo` : m[3] ? `Airbus A3${m[3]}0` : t;
  return t.replace(/\b([A-Z]{3,})\b/g, (w) => w.charAt(0) + w.slice(1).toLowerCase());
};

/** Places to say where something is, spread over the planet. */
const BIG: [string, number, number][] = [
  ["Dubai", 25.2, 55.3], ["Mumbai", 19.1, 72.9], ["Kochi", 9.97, 76.3], ["Delhi", 28.6, 77.2], ["Kathmandu", 27.7, 85.3], ["Bangkok", 13.8, 100.5], ["Singapore", 1.35, 103.8], ["Jakarta", -6.2, 106.8], ["Manila", 14.6, 121], ["Hong Kong", 22.3, 114.2], ["Beijing", 39.9, 116.4], ["Tokyo", 35.7, 139.7], ["Ulaanbaatar", 47.9, 106.9], ["Novosibirsk", 55, 82.9], ["Yakutsk", 62, 129.7], ["Vladivostok", 43.1, 131.9], ["Almaty", 43.2, 76.9], ["Tehran", 35.7, 51.4], ["Riyadh", 24.7, 46.7], ["Istanbul", 41, 29], ["Moscow", 55.8, 37.6], ["Berlin", 52.5, 13.4], ["Paris", 48.9, 2.35], ["London", 51.5, -0.1], ["Madrid", 40.4, -3.7], ["Rome", 41.9, 12.5], ["Oslo", 59.9, 10.8], ["Reykjavik", 64.1, -21.9],
  ["Cairo", 30, 31.2], ["Khartoum", 15.5, 32.6], ["Nairobi", -1.3, 36.8], ["Lagos", 6.5, 3.4], ["Dakar", 14.7, -17.5], ["Kinshasa", -4.3, 15.3], ["Algiers", 36.8, 3.1], ["Johannesburg", -26.2, 28], ["Cape Town", -33.9, 18.4], ["Antananarivo", -18.9, 47.5], ["Mauritius", -20.2, 57.5], ["the Maldives", 4.2, 73.5], ["Colombo", 6.9, 79.9], ["Perth", -31.95, 115.9], ["Darwin", -12.5, 130.8], ["Sydney", -33.9, 151.2], ["Auckland", -36.8, 174.8], ["Fiji", -18, 178], ["Tahiti", -17.6, -149.5], ["Hawaii", 21.3, -157.9], ["Guam", 13.4, 144.8], ["Samoa", -13.8, -171.8], ["Easter Island", -27.1, -109.4], ["the Galápagos Islands", -0.8, -91],
  ["Anchorage", 61.2, -149.9], ["Vancouver", 49.3, -123.1], ["Los Angeles", 34, -118.2], ["Denver", 39.7, -105], ["Mexico City", 19.4, -99.1], ["Chicago", 41.9, -87.6], ["New York", 40.7, -74], ["Miami", 25.8, -80.2], ["Bermuda", 32.3, -64.8], ["St. John's in Newfoundland", 47.6, -52.7], ["the Azores", 37.7, -25.7], ["Bogotá", 4.7, -74.1], ["Lima", -12, -77], ["Santiago", -33.4, -70.7], ["Buenos Aires", -34.6, -58.4], ["São Paulo", -23.6, -46.6], ["Recife", -8, -34.9], ["the Falkland Islands", -51.7, -57.9], ["Saint Helena", -15.9, -5.7], ["Tristan da Cunha", -37.1, -12.3], ["the Kerguelen Islands", -49.4, 69.3], ["the Crozet Islands", -46.4, 51.8], ["Tasmania", -42.9, 147.3], ["Macquarie Island", -54.6, 158.9], ["Midway Atoll", 28.2, -177.4], ["the Marshall Islands", 7.1, 171.2],
];
/** Famous spots with a camera nearby. */
const LANDMARKS: Record<string, { lat: number; lon: number }> = {
  "times square": { lat: 40.758, lon: -73.9855 }, "piccadilly circus": { lat: 51.5101, lon: -0.1344 }, piccadilly: { lat: 51.5101, lon: -0.1344 }, "tower bridge": { lat: 51.5055, lon: -0.0754 }, "big ben": { lat: 51.5007, lon: -0.1246 }, "oxford street": { lat: 51.515, lon: -0.1415 }, "trafalgar square": { lat: 51.508, lon: -0.1281 }, "brooklyn bridge": { lat: 40.7061, lon: -73.9969 }, manhattan: { lat: 40.7831, lon: -73.9712 }, "central park": { lat: 40.7712, lon: -73.9742 }, "golden gate bridge": { lat: 37.8199, lon: -122.4783 }, hollywood: { lat: 34.0983, lon: -118.3267 }, "victoria harbour": { lat: 22.2934, lon: 114.1717 },
};
