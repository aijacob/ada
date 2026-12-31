import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homeReady, things, type HomeSettings } from "../hands/home.js";
import { closest } from "../voice/names.js";
import { JsonFile } from "../util/json-store.js";
import { newId } from "../util/misc.js";
import { Cameras, Ffmpeg, findCameras, onvif, type HomeCam } from "./cameras.js";
import { discover, hueLights, isHome, pairHue, run, type Device } from "./devices.js";

/** Your home: its cameras and the things you can switch, kept in one file on this computer (home.json). */
export interface Sighting { id: string; cam: string; name: string; what: string[]; at: number; pic: boolean }
interface Shape { devices: Device[]; cams: HomeCam[]; seen: Sighting[] }
export interface CamView { id: string; name: string; how: string; watch: string[] }

export const SEES = ["person", "car", "motorcycle", "bicycle", "truck", "bus", "dog", "cat", "bird"] as const;
const KEEP = 14 * 86_400_000;
const plain = (s: string) => s.toLowerCase().replace(/^(?:the|my|our)\s+/, "").replace(/\b(?:camera|cam|cctv)\b/g, " ").replace(/\s+/g, " ").trim();

export class Home {
  private file: JsonFile<Shape>;
  readonly cameras: Cameras;
  readonly ffmpeg: Ffmpeg;
  private pics: string;
  /** when each camera last had each kind of thing in view */
  private last = new Map<string, number>();
  finding: { pct: number; at: number } | null = null;

  constructor(dataDir: string, private o: { ha: () => HomeSettings; changed: () => void; tell: (s: Sighting, text: string) => void; ask: (ask: string, cam: string) => void }) {
    this.file = new JsonFile<Shape>(join(dataDir, "home.json"), { devices: [], cams: [], seen: [] });
    for (const k of ["devices", "cams", "seen"] as const) if (!Array.isArray(this.file.value[k])) (this.file.value as any)[k] = [];
    this.pics = join(dataDir, "sightings");
    this.ffmpeg = new Ffmpeg(join(dataDir, "models", "ffmpeg"));
    this.cameras = new Cameras(this.ffmpeg, o.ha);
    this.camNames = this.file.value.cams.map((c) => c.name).filter(Boolean);
  }
  private save() {
    this.file.touch();
    this.o.changed();
  }
  flush() {
    this.file.flush();
    this.cameras.stop();
  }
  get devices(): Device[] {
    return this.file.value.devices;
  }
  get seen(): Sighting[] {
    return this.file.value.seen;
  }

  /** what the cameras are called, as last read */
  camNames: string[] = [];
  private asks = new Map<string, (w: string[] | null) => void>();
  /** Ask a window's detector what is in a camera's picture now. Null when no window can tell. */
  look(id: string): Promise<string[] | null> {
    const ask = newId("l_");
    return new Promise((ok) => {
      const t = setTimeout(() => (this.asks.delete(ask), ok(null)), 9000);
      this.asks.set(ask, (w) => (clearTimeout(t), this.asks.delete(ask), ok(w)));
      this.o.ask(ask, id);
    });
  }
  saw(ask: string, what: string[] | null) {
    this.asks.get(ask)?.(what);
  }

  /** Home Assistant's cameras are there by themselves, beside the ones you added. */
  async cams(): Promise<HomeCam[]> {
    const all = await this.allCams();
    this.camNames = all.map((c) => c.name);
    return all;
  }
  private async allCams(): Promise<HomeCam[]> {
    const mine = this.file.value.cams;
    const h = this.o.ha();
    if (!homeReady(h)) return mine;
    const ha = (await things(h).catch(() => [])).filter((t) => t.id.startsWith("camera.")).map((t): HomeCam => ({ id: `ha-${t.id.slice(7)}`, name: t.name, how: "ha", at: t.id, watch: this.haWatch[`ha-${t.id.slice(7)}`] }));
    return [...mine.filter((c) => c.how !== "ha"), ...ha];
  }
  private get haWatch(): Record<string, string[]> {
    return Object.fromEntries(this.file.value.cams.filter((c) => c.how === "ha").map((c) => [c.id, c.watch ?? []]));
  }
  async view(): Promise<{ cams: CamView[]; devices: Omit<Device, "key">[]; seen: Sighting[]; ffmpeg: boolean }> {
    // passwords, keys and addresses with logins in them stay here
    return { cams: (await this.cams()).map((c) => ({ id: c.id, name: c.name, how: c.how, watch: c.watch ?? [] })), devices: this.devices.map(({ key: _k, on: _a, off: _b, ...d }) => d), seen: this.seen.slice(-60).reverse(), ffmpeg: !!this.ffmpeg.path };
  }
  async cam(id: string): Promise<HomeCam | undefined> {
    return (await this.cams()).find((c) => c.id === id);
  }

  /** Add one, after trying it: a camera that gives no picture isn't added. */
  async addCam(x: { name?: string; how?: string; at?: string; user?: string; pass?: string }): Promise<HomeCam> {
    const at = String(x.at ?? "").trim().slice(0, 400);
    const how = /^rtsps?:/i.test(at) ? "rtsp" : x.how === "picture" ? "picture" : "onvif";
    if (!at) throw new Error("what is the camera's address?");
    const c: HomeCam = { id: newId("cam_"), name: String(x.name ?? "").trim().slice(0, 60), how, at, user: String(x.user ?? "").slice(0, 80) || undefined, pass: String(x.pass ?? "").slice(0, 200) || undefined };
    if (how === "onvif") {
      if (!isHome((/^https?:/.test(at) ? new URL(at).hostname : at.split(/[/:]/)[0]))) throw new Error("that isn't an address inside your home");
      const got = await onvif(at, c);
      Object.assign(c, { still: got.still, stream: got.stream });
      c.name ||= got.name ?? "";
    }
    c.name ||= "Camera";
    await this.cameras.still(c);
    this.file.value.cams.push(c);
    this.save();
    return c;
  }
  setCam(id: string, p: { name?: string; watch?: string[] }) {
    let c = this.file.value.cams.find((x) => x.id === id);
    if (!c && id.startsWith("ha-")) this.file.value.cams.push((c = { id, name: "", how: "ha", at: `camera.${id.slice(3)}` }));
    if (!c) throw new Error("I don't know that camera");
    if (typeof p.name === "string" && p.name.trim()) c.name = p.name.trim().slice(0, 60);
    if (Array.isArray(p.watch)) c.watch = p.watch.filter((w) => (SEES as readonly string[]).includes(w));
    this.save();
  }
  removeCam(id: string) {
    this.file.value.cams = this.file.value.cams.filter((c) => c.id !== id);
    this.save();
  }

  // ---- things to switch
  async find(): Promise<{ devices: number; cams: { at: string; name: string }[]; hue: string[] }> {
    if (this.finding && Date.now() - this.finding.at < 60_000) throw new Error("I'm already looking");
    this.finding = { pct: 0, at: Date.now() };
    try {
      const [all, cams] = await Promise.all([discover((pct) => { if (this.finding && pct !== this.finding.pct) (this.finding.pct = pct), pct % 10 === 0 && this.o.changed(); }), findCameras().catch(() => [])]);
      const hue = all.filter((d) => d.id.startsWith("hue:") && !d.key);
      let n = 0;
      for (const d of all) {
        if (hue.includes(d)) continue;
        const had = this.devices.find((x) => x.id === d.id);
        // a new address for something known; your own name for it stays
        if (had) Object.assign(had, { ...d, name: had.name, room: had.room });
        else this.devices.push(d), n++;
      }
      // a bridge that knows ADA already: read its lights again
      const waiting: string[] = [];
      for (const b of hue) {
        const key = this.devices.find((d) => d.brand === "hue" && d.at === b.at)?.key;
        if (!key) waiting.push(b.at);
        else for (const l of await hueLights(b.at, key).catch(() => [])) if (!this.devices.some((x) => x.id === l.id)) this.devices.push(l), n++;
      }
      this.save();
      const known = new Set(this.file.value.cams.map((c) => c.at));
      return { devices: n, cams: cams.filter((c) => !known.has(c.at)), hue: waiting };
    } finally {
      this.finding = null;
    }
  }
  async addHue(at: string): Promise<number> {
    const l = await pairHue(at);
    this.file.value.devices = [...this.devices.filter((d) => d.brand !== "hue" || d.at !== at), ...l];
    this.save();
    return l.length;
  }
  addWeb(x: { name?: string; on?: string; off?: string }) {
    const name = String(x.name ?? "").trim().slice(0, 60);
    for (const u of [x.on, x.off]) if (!/^https?:\/\/\S{4,400}$/.test(String(u ?? ""))) throw new Error("give me an address for on and one for off");
    if (!name) throw new Error("what should I call it?");
    this.devices.push({ id: newId("web:"), name, brand: "web", at: new URL(String(x.on)).host, kind: "plug", on: x.on, off: x.off });
    this.save();
  }
  setDevice(id: string, p: { name?: string; room?: string }) {
    const d = this.devices.find((x) => x.id === id);
    if (!d) throw new Error("I don't know that one");
    if (typeof p.name === "string" && p.name.trim()) d.name = p.name.trim().slice(0, 60);
    if (typeof p.room === "string") d.room = p.room.trim().slice(0, 40) || undefined;
    this.save();
  }
  removeDevice(id: string) {
    this.file.value.devices = this.devices.filter((d) => d.id !== id);
    this.save();
  }
  /** "turn off the desk lamp": done here if it's one of these; null if not. */
  switch(text: string): Promise<string | null> {
    return run(text, this.devices);
  }
  get names(): string[] {
    return this.devices.flatMap((d) => [d.name.toLowerCase(), ...(d.room ? [d.room.toLowerCase()] : [])]);
  }

  // ---- what the cameras see
  /** Which camera was meant: "the front door", "garden", or all. */
  async which(q: string): Promise<HomeCam[]> {
    const all = await this.cams();
    const w = plain(q);
    if (!w || /^(?:all|every|cameras?|home|house|cctvs?|security)$/.test(w)) return all;
    const hit = all.filter((c) => plain(c.name) === w);
    if (hit.length) return hit;
    const part = all.filter((c) => plain(c.name).includes(w) || w.includes(plain(c.name)) || w.split(" ").some((x) => x.length > 3 && plain(c.name).split(" ").includes(x)));
    if (part.length) return part;
    const near = closest(w, all, (c) => plain(c.name), 0.76);
    return near ? [near] : [];
  }
  /** The window's detector saw something in a watched camera. */
  note(id: string, name: string, what: string[], jpg: Buffer | null, watch: string[], now = Date.now()): Sighting | null {
    const kinds = [...new Set(what)].filter((w) => (SEES as readonly string[]).includes(w));
    // the same visitor standing there is one sighting: it counts again after three quiet minutes
    const fresh = kinds.filter((k) => now - (this.last.get(`${id}|${k}`) ?? 0) > 180_000);
    for (const k of kinds) this.last.set(`${id}|${k}`, now);
    if (!fresh.length) return null;
    const s: Sighting = { id: newId("s_"), cam: id, name, what: fresh, at: now, pic: false };
    if (jpg && jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length < 3_000_000) {
      mkdirSync(this.pics, { recursive: true });
      writeFileSync(join(this.pics, `${s.id}.jpg`), jpg, { mode: 0o600 });
      s.pic = true;
    }
    this.seen.push(s);
    this.tidy(now);
    this.save();
    const told = fresh.filter((k) => watch.includes(k));
    if (told.length) this.o.tell(s, `There's ${told.map((k) => (k === "person" ? "someone" : `a ${k}`)).join(" and ")} at ${/^(?:the|my)\b/i.test(name) ? name : `the ${name.toLowerCase()}`}.`);
    return s;
  }
  /** Two weeks of sightings are kept, then they go, pictures too. */
  private tidy(now: number) {
    const old = this.seen.filter((s, i) => now - s.at > KEEP || i < this.seen.length - 1500);
    for (const s of old) rmSync(join(this.pics, `${s.id}.jpg`), { force: true });
    if (old.length) this.file.value.seen = this.seen.filter((s) => !old.includes(s));
  }
  sightingPicture(id: string): Buffer {
    const s = this.seen.find((x) => x.id === id && x.pic);
    if (!s) throw new Error("that picture is gone");
    return readFileSync(join(this.pics, `${s.id}.jpg`));
  }
  forgetSightings() {
    this.file.value.seen = [];
    try {
      for (const f of readdirSync(this.pics)) rmSync(join(this.pics, f), { force: true });
    } catch {
      /* none kept */
    }
    this.save();
  }
  /** "Was anyone at the door today?" */
  async history(q: string, what: string, since: number, now = Date.now()): Promise<string> {
    const cams = await this.which(q);
    if (!cams.length) return `I don't have a camera called ${q}.`;
    const ids = new Set(cams.map((c) => c.id));
    const hit = this.seen.filter((s) => ids.has(s.cam) && s.at >= since && (!what || s.what.includes(what)));
    const noun = !what || what === "person" ? "anyone" : `a ${what}`;
    if (!cams.some((c) => c.watch?.length) && !hit.length) return `I wasn't watching. Say “tell me when someone's at ${cams[0].name.toLowerCase()}” and I'll keep a note from now on.`;
    if (!hit.length) return `No, I didn't see ${noun}.`;
    const time = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/^0/, "").toLowerCase();
    const day = (t: number) => (new Date(t).toDateString() === new Date(now).toDateString() ? "" : new Date(t).toDateString() === new Date(now - 86_400_000).toDateString() ? " yesterday" : ` on ${new Date(t).toLocaleDateString("en-GB", { weekday: "long" })}`);
    const last = hit.at(-1)!;
    return `Yes, ${hit.length === 1 ? "once" : `${hit.length} times`}. ${hit.length === 1 ? "At" : "Last at"} ${time(last.at)}${day(last.at)}, at ${last.name}.\n\n${hit.slice(-12).reverse().map((s) => `- ${time(s.at)}${day(s.at)}: ${s.what.join(", ")} (${s.name})`).join("\n")}`;
  }
}

/** Requests about the cameras at home. `names`: what your cameras are called. */
export interface CamAsk { action: "show" | "look" | "watch" | "unwatch" | "history" | "close" | "find"; where?: string; what?: string; hours?: number }
export function camAsk(raw: string, names: string[]): CamAsk | null {
  const t = raw.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "").replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:(?:please|can you|could you|would you|let me|i want to) )*/, "").replace(/(?: please| for me| right now| now)+$/, "").trim();
  if (/^(?:find|look for|search for|discover|connect|scan for|set up) (?:my |the |all my )?(?:smart |home )*(?:devices|lights|cameras?|cctvs?|home|plugs|things at home)(?: and (?:my )?(?:devices|cameras?|cctvs?|lights))?$/.test(t)) return { action: "find" };
  if (!names.length) return /^(?:show(?: me)?|open|check) (?:my |the |our )(?:home |house |security )?(?:cameras?|cctvs?)$/.test(t) ? { action: "show", where: "" } : null;
  const N = names.map(plain).filter((n) => n.length > 1);
  const PLACE = "(?:the |my |our )?(.{2,40}?)(?: (?:camera|cam|cctv))?";
  const mine = (s: string | undefined) => !!s && (N.some((n) => n === plain(s) || n.includes(plain(s)) || (plain(s).includes(n) && plain(s).split(" ").length <= n.split(" ").length + 1)) || !!closest(plain(s), N, (x) => x, 0.8) || /^(?:front door|back door|door|gate|front gate|driveway|garden|garage|yard|back ?yard|porch|balcony|entrance)$/.test(plain(s)));
  if (/^(?:show(?: me)?|open|check|bring up|pull up|see) (?:all )?(?:of )?(?:my |the |our )?(?:home |house |security )?(?:cameras|cctvs?|camera wall)$/.test(t)) return { action: "show", where: "" };
  if (/^(?:close|hide|put away) (?:the |my )?(?:home |security )?(?:cameras?|cctvs?)$/.test(t)) return { action: "close" };
  const WHO = "(someone|somebody|anyone|anybody|a person|people|a visitor|a car|a dog|a cat|a truck|a motorbike|a bike|anything)";
  const kind = (s: string | undefined) => (!s || /some|any(?:one|body)|person|people|visitor/.test(s) ? "person" : /anything/.test(s) ? "" : s.replace(/^a /, "").replace("motorbike", "motorcycle").replace(/^bike$/, "bicycle"));
  let m = new RegExp(`^(?:tell|warn|alert|notify) me (?:if|when|whenever) (?:there(?:'s| is) )?${WHO}(?:'s| is)?(?: (?:comes?|shows? up|arrives?|walks?|turns? up|appears?|goes|gets))?(?: (?:at|in|on|near|by|to|into|through|outside|up))+ ${PLACE}$`).exec(t);
  if (m && mine(m[2])) return { action: "watch", where: m[2], what: kind(m[1]) };
  m = new RegExp(`^(?:watch|keep an eye on|guard|monitor) ${PLACE}(?: for (?:me|people|visitors|anyone|movement))?$`).exec(t);
  if (m && mine(m[1])) return { action: "watch", where: m[1], what: "person" };
  m = new RegExp(`^(?:stop|quit) (?:watching|monitoring|guarding|telling me about) ${PLACE}$`).exec(t);
  if (m && mine(m[1])) return { action: "unwatch", where: m[1] };
  m = new RegExp(`^(?:was|has|did) (?:there )?(?:been )?${WHO}(?: been| come| came| there)?(?: (?:at|in|on|near|by|to|outside))+ ${PLACE}(?: (today|yesterday|last night|this morning|tonight|this week|while i was (?:out|away|gone)|in the last (?:hour|few hours)))?$`).exec(t);
  if (m && mine(m[2])) return { action: "history", where: m[2], what: kind(m[1]), hours: /hour$/.test(t) ? 1 : /few hours|this morning|while/.test(t) ? 12 : /week/.test(t) ? 168 : /yesterday|last night/.test(t) ? 36 : 24 };
  m = new RegExp(`^(?:who(?:'s| is)|is (?:there )?(?:someone|somebody|anyone|anybody)|what(?:'s| is)(?: happening| going on| there)?|can you see (?:anyone|anything)|describe|look(?:ing)?(?: at)?|what do you see|how(?:'s| is))(?: there)?(?: (?:at|in|on|near|by|outside|out))* ${PLACE}(?: look(?:ing)?)?$`).exec(t);
  if (m && mine(m[1])) return { action: "look", where: m[1] };
  if (/^who(?:'s| is) (?:there|outside|that)$|^(?:the )?(?:door ?bell|bell)(?: just)? rang$|^is (?:someone|anyone|somebody|anybody) (?:there|outside)$/.test(t)) return { action: "look", where: names.find((n) => /door|gate|entrance|porch/i.test(n)) ?? "" };
  m = new RegExp(`^(?:show(?: me)?|open|check|bring up|pull up|see|let me see) ${PLACE}$`).exec(t);
  if (m && (/(?:camera|cam|cctv)$/.test(t) || N.some((n) => n === plain(m![1]))) && mine(m[1])) return { action: "show", where: m[1] };
  return null;
}
