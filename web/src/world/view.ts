import { h, icon, store } from "../app/dom";
import { Globe, KIND_COLOR } from "./globe";

/** The world beside ADA: the globe, what is happening on it, the places she watches, and public cameras. */
export interface WorldEvent { id: string; kind: string; title: string; place?: string; detail?: string; lat: number; lon: number; time: number; severity: number; link?: string; source: string; trust: string }
interface CamRef { id: string; name: string; region: string; by: string }
export interface WorldMessage { look?: { lat: number; lon: number; name: string; wide?: boolean }; show?: string[]; cams?: CamRef[]; next?: boolean; station?: boolean; news?: boolean; close?: boolean; open?: boolean }
interface Host {
  get: (path: string) => Promise<any>;
  del: (path: string) => Promise<any>;
  /** make room beside ADA (0: give it back) */
  inset: (px: number) => void;
  accent: () => string;
  say: (text: string) => void;
}
const TRUST: Record<string, string> = { reviewed: "Checked by a seismologist", official: "Official", corroborated: "Confirmed by two sources", curated: "Compiled by NASA", preliminary: "Automatic, not checked yet" };
const LEVEL = ["Minor", "Notable", "Serious", "Severe"];
const FILTERS: [string, string][] = [["all", "Everything serious"], ["news", "News"], ["earthquake", "Earthquakes"], ["storm", "Storms"], ["wildfire", "Fires"], ["volcano", "Volcanoes"], ["flood", "Floods"]];
const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 2 ? "just now" : m < 90 ? `${m} min ago` : m < 2160 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export class WorldView {
  readonly el = h("section", { class: "world", "aria-label": "The world now", hidden: true });
  private globe: Globe | null = null;
  private box = h("div", { class: "world-globe" });
  private label = h("div", { class: "world-label" });
  private ship = h("div", { class: "world-label ship" }, "Space station");
  private list = h("div", { class: "world-list", role: "list" });
  private card = h("div", { class: "world-card" });
  private note = h("small", { class: "world-note" });
  private tabs = h("div", { class: "world-tabs", role: "tablist" });
  private cams = h("div", { class: "world-cams" });
  private events: WorldEvent[] = [];
  /** headlines from all over, as events with a topic */
  private stories: (WorldEvent & { lang: string; url: string })[] = [];
  private search = "";
  private watched: { id: string; name: string }[] = [];
  private filter = store.get("worldFilter", "all");
  private spot: { lat: number; lon: number; name: string } | null = null;
  private pointed: Set<string> | null = null;
  private timer = 0;
  private camTimer = 0;
  private camList: CamRef[] = [];
  private camAt = 0;

  constructor(private host: Host) {
    this.box.append(this.label, this.ship);
    this.el.append(
      this.box,
      h("header", null, h("h2", null, "The world now"), h("button", { class: "ib", type: "button", title: "Close", "aria-label": "Close the world", onclick: () => this.close() }, icon("close"))),
      this.tabs,
      h("div", { class: "world-side" }, this.card, this.list, this.note),
      this.cams,
    );
    for (const ev of ["resize", "ada-panel-closed"]) window.addEventListener(ev, () => this.open && this.fit());
    document.addEventListener("visibilitychange", () => this.open && this.globe && (document.hidden ? this.globe.stop() : this.globe.start()));
    this.drawTabs();
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  handle(m: WorldMessage) {
    if (m.close) return this.close();
    if (m.next) return void (this.camList.length ? this.showCam(this.camAt + 1) : this.host.say("Open a camera first: say “show me traffic cameras in London”."));
    if (m.cams) {
      this.camList = m.cams;
      this.showCam(0);
      return;
    }
    this.closeCams();
    void this.show(m);
  }

  private fit() {
    // beside ADA when there is room, over her when there isn't
    const wide = innerWidth >= 1000;
    this.el.classList.toggle("over", !wide);
    this.host.inset(wide ? Math.round(innerWidth * 0.52) : 0);
    this.globe?.resize();
  }

  async show(m: WorldMessage = {}) {
    if (!this.globe) {
      try {
        this.globe = new Globe(this.host.accent());
      } catch {
        this.globe = null;
        this.note.textContent = "The globe needs a graphics card this window can use. The list still works.";
      }
      if (this.globe) {
        this.box.prepend(this.globe.el);
        this.globe.onPick = (id) => this.pick(id, false);
        this.globe.onFrame = () => this.labels();
      }
    }
    const first = this.el.hidden;
    this.el.hidden = false;
    document.body.classList.add("world-on");
    this.fit();
    if (first) this.globe?.start(), (this.timer = window.setInterval(() => void this.load(), 60_000));
    if (m.news) (this.filter = "news"), (this.search = "");
    else if (m.look || m.show) this.filter = "all";
    this.pointed = m.show?.length ? new Set(m.show) : null;
    this.spot = m.look ? { lat: m.look.lat, lon: m.look.lon, name: m.look.name === "you" ? "You" : m.look.name } : null;
    if (m.look) this.globe?.fly(m.look.lat, m.look.lon, m.look.wide || !!m.station);
    else if (first) this.globe?.home();
    if (m.station) this.spot = null;
    await this.load();
    if (m.show?.length === 1) this.pick(m.show[0], false);
  }

  close() {
    this.closeCams();
    if (this.el.hidden) return;
    this.el.hidden = true;
    document.body.classList.remove("world-on");
    clearInterval(this.timer);
    this.globe?.dispose();
    this.globe?.el.remove();
    this.globe = null;
    this.host.inset(0);
  }

  private async load() {
    try {
      const [w, s] = await Promise.all([this.host.get("world"), this.host.get("world/station").catch(() => ({ path: [] }))]);
      this.events = w.events;
      this.watched = w.watched;
      this.note.textContent = `${w.missing.length ? `Not answering just now: ${w.missing.join(", ")}. ` : ""}USGS, NOAA, GDACS, NASA EONET. Land: Natural Earth.`;
      this.globe?.station(s.path);
      if (this.filter === "news") await this.loadNews();
    } catch (e) {
      this.note.textContent = `I can't reach the feeds: ${(e as Error).message}`;
    }
    this.draw();
  }

  private async loadNews() {
    if (!this.stories.length) this.list.replaceChildren(h("p", { class: "muted" }, "Collecting the world's headlines. This takes a few seconds…"));
    const { stories } = await this.host.get("world/news");
    this.stories = stories.map((s: any) => ({ id: s.id, kind: s.topic, title: s.title, place: s.place, lat: s.lat, lon: s.lon, time: s.time, severity: s.topic === "disaster" || s.topic === "conflict" ? 1 : 0, link: s.url, url: s.url, lang: s.lang, source: s.from, trust: "news" }));
    this.note.textContent = "Headlines as their outlets published them, found by the GDELT Project. ADA hasn't checked them.";
  }

  private shown(): WorldEvent[] {
    if (this.filter === "news" && !this.pointed) {
      const q = this.search.toLowerCase();
      return q ? this.stories.filter((s) => `${s.title} ${s.place ?? ""} ${s.source} ${s.kind}`.toLowerCase().includes(q)) : this.stories;
    }
    if (this.pointed) return this.events.filter((e) => this.pointed!.has(e.id));
    const list = this.filter === "all" ? this.events.filter((e) => e.severity >= 2 && e.kind !== "drought") : this.events.filter((e) => e.kind === this.filter);
    return list.sort((a, b) => b.severity - a.severity || b.time - a.time);
  }

  private drawTabs() {
    this.tabs.replaceChildren(
      ...FILTERS.map(([id, name]) => h("button", { class: `chip${this.filter === id && !this.pointed ? " on" : ""}`, type: "button", role: "tab", "aria-selected": String(this.filter === id), onclick: () => { this.pointed = null; this.filter = id; store.set("worldFilter", id); this.card.replaceChildren(); this.draw(); if (id === "news" && !this.stories.length) void this.loadNews().then(() => this.draw(), (e) => (this.note.textContent = (e as Error).message)); } }, name)),
      ...(this.filter === "news" ? [h("input", { class: "world-find", type: "search", placeholder: "Find a place, word or paper", "aria-label": "Search the headlines", value: this.search, oninput: (e: Event) => { this.search = (e.target as HTMLInputElement).value; this.draw(false); } })] : []),
    );
  }

  private draw(tabs = true) {
    if (tabs) this.drawTabs();
    const list = this.shown();
    // everything stays on the globe; the list is what was asked about
    this.globe?.events(this.pointed || this.filter !== "all" ? list : this.events.filter((e) => e.severity >= 1 || e.kind === "earthquake"));
    this.list.replaceChildren(
      ...(list.length ? list.slice(0, 40).map((e) => h("button", { class: "world-item", type: "button", role: "listitem", onclick: () => this.pick(e.id, true) }, h("i", { style: `background:${KIND_COLOR[e.kind] ?? KIND_COLOR.other}`, class: `s${e.severity}` }), h("span", null, h("b", null, e.title), h("small", null, [e.place, e.trust === "news" ? e.source : "", ago(e.time)].filter(Boolean).join(" · "))))) : [h("p", { class: "muted" }, this.events.length ? "Nothing like that right now." : "Loading…")]),
      ...(this.watched.length ? [h("div", { class: "world-watch" }, h("small", null, "Watching"), ...this.watched.map((w) => h("button", { class: "chip", type: "button", title: `Stop watching ${w.name}`, onclick: () => void this.host.del(`world/watch/${w.id}`).then((r) => ((this.watched = r.watched), this.draw())) }, w.name, " ×")))] : []),
    );
  }

  private pick(id: string | null, fly: boolean) {
    const e = this.events.find((x) => x.id === id) ?? this.stories.find((x) => x.id === id);
    if (!e) return this.card.replaceChildren();
    this.spot = { lat: e.lat, lon: e.lon, name: e.title };
    if (fly) this.globe?.fly(e.lat, e.lon);
    this.card.replaceChildren(
      h("article", null,
        h("h3", null, e.title),
        h("p", null, [e.place, ago(e.time)].filter(Boolean).join(", ")),
        e.detail ? h("p", null, e.detail) : null,
        h("p", { class: "muted" }, e.trust === "news" ? `A report by ${e.source}, not checked by ADA.` : `${LEVEL[e.severity]}. ${TRUST[e.trust] ?? ""}, from ${e.source}.`),
        e.link ? h("a", { href: e.link, target: "_blank", rel: "noreferrer noopener" }, e.trust === "news" ? "Read it" : "Open the report") : null,
      ),
    );
  }

  private labels() {
    const g = this.globe!;
    const put = (el: HTMLElement, p: { lat: number; lon: number } | null) => {
      const s = p && g.screen(p.lat, p.lon);
      el.style.opacity = s ? "1" : "0";
      if (s) el.style.transform = `translate(${s.x + 14}px, ${s.y - 12}px)`;
    };
    if (this.spot && this.label.textContent !== this.spot.name) this.label.textContent = this.spot.name;
    put(this.label, this.spot);
    put(this.ship, g.shipAt());
  }

  // ---- cameras: a still, renewed while you look

  private showCam(i: number) {
    this.camAt = ((i % this.camList.length) + this.camList.length) % this.camList.length;
    const c = this.camList[this.camAt];
    const img = h("img", { alt: `${c.name}, live still`, decoding: "async" }) as HTMLImageElement;
    const when = h("small", null, "Loading…");
    let url = "";
    const load = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/world/camera/${encodeURIComponent(c.id)}`);
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "not answering");
        const next = URL.createObjectURL(await r.blob());
        if (!img.isConnected) return URL.revokeObjectURL(next);
        img.src = next;
        if (url) URL.revokeObjectURL(url);
        url = next;
        const taken = Number(r.headers.get("x-taken"));
        when.textContent = taken ? `Taken ${ago(taken)}` : "Now";
      } catch (e) {
        when.textContent = `This camera isn't sending a picture (${(e as Error).message}).`;
      }
    };
    clearInterval(this.camTimer);
    this.cams.replaceChildren(
      h("figure", null, img, h("figcaption", null, h("div", null, h("b", null, c.name), h("small", null, `${c.region}. Picture: ${c.by}`)), when)),
      h("div", { class: "world-cam-bar" },
        h("button", { class: "ib", type: "button", title: "Previous camera", "aria-label": "Previous camera", onclick: () => this.showCam(this.camAt - 1) }, "‹"),
        h("span", null, `${this.camAt + 1} of ${this.camList.length}`),
        h("button", { class: "ib", type: "button", title: "Next camera", "aria-label": "Next camera", onclick: () => this.showCam(this.camAt + 1) }, "›"),
        h("button", { class: "ib", type: "button", title: "Close", "aria-label": "Close the camera", onclick: () => this.closeCams() }, icon("close")),
      ),
    );
    this.el.hidden || this.cams.classList.add("in");
    if (this.cams.parentElement !== document.body) document.body.append(this.cams);
    this.cams.classList.add("in");
    void load();
    // the agencies renew their stills every half minute or slower
    this.camTimer = window.setInterval(() => void load(), 30_000);
  }
  private closeCams() {
    clearInterval(this.camTimer);
    this.cams.classList.remove("in");
    this.cams.replaceChildren();
  }
}
