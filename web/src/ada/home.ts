/** The painted ADA and Mint, with the cat and the corgi, in ADA's own window: resting by the talk bar, sitting on it, strolling about. */
import { h, store } from "../app/dom";
import { ACTS } from "./acts";
import { PEOPLE, type Duo, type Person, type State } from "./duo";
import { castOf, Crew, type Cast } from "./crew";
import type { Track } from "./speech";

const UI = "button,input,textarea,select,a,label,summary,[role=button],[contenteditable],.drawer,.dock,.approval,.setup-wrap,.setup-card,.world,.world-cams,.homecams,.cam,.meeting,.runlog,.duo-menu,.intro,.care-row";

export interface DuoSettings {
  /** 0.6 to 1.6 */
  size: number;
  cat: boolean;
  /** 0 stays put, 1 now and then, 2 often */
  roam: number;
  /** where she likes to be, 0 left to 1 right */
  home: number;
  /** ADA, Mint or both of them */
  who: Cast;
  /** where you left the beanbag, 0 left to 1 right; it starts in the corner she lives in */
  bagAt?: number;
}
export const duoSettings = (): DuoSettings => ({ size: 1, cat: true, roam: 1, home: 0.88, who: "ada", ...store.get<Partial<DuoSettings>>("duo", {}) });

export class HomeDuo {
  duo: Crew | null = null;
  private host = h("div", { class: "duo", "aria-hidden": "true" });
  private s = duoSettings();
  /** who is here now */
  get who(): Cast {
    return castOf(this.s.who);
  }
  private on = false;
  private starting = false;
  private menu: HTMLElement | null = null;
  private calm = matchMedia("(prefers-reduced-motion: reduce)");
  failed = "";

  constructor(private o: { inset: () => number; settings: () => void; desktop?: () => void; ready: () => void; /** the other one is asked for: she comes, here and wherever else they are */ bring?: (who: Cast) => void; outfit?: (who: Cast) => string; touched?: (what: string) => void }) {
    document.addEventListener("pointermove", (e) => this.move(e), { passive: true });
    document.addEventListener("pointerdown", (e) => this.down(e), true);
    const drop = () => (document.body.classList.remove("duo-held"), this.duo?.release());
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", drop);
    window.addEventListener("blur", drop);
    document.addEventListener("wheel", (e) => void (this.free(e) && this.duo!.wheel(e.clientX, e.clientY, e.deltaY)), { passive: true });
    document.addEventListener("contextmenu", (e) => this.context(e), true);
  }
  get settings() {
    return this.s;
  }
  save(p: Partial<DuoSettings>) {
    this.s = { ...this.s, ...p };
    store.set("duo", this.s);
    if (this.duo) this.duo.petOn = this.s.cat;
    if (p.who && this.duo) {
      this.duo.destroy();
      this.duo = null;
      void this.show(this.on);
    }
  }

  async show(on: boolean) {
    this.on = on;
    this.host.style.display = on ? "" : "none";
    if (!on || this.duo || this.starting || this.failed) return;
    this.starting = true;
    // beside the talk bar in the page, so she can pass behind it or sit on it
    if (!this.host.isConnected) (document.querySelector(".dock")?.parentElement ?? document.body).append(this.host);
    try {
      this.duo = await Crew.make(castOf(this.s.who), {
        host: this.host,
        base: "/ada/",
        pet: this.s.cat,
        home: this.s.home,
        roam: () => this.s.roam,
        still: () => this.calm.matches,
        tall: () => Math.round(Math.max(170, Math.min(430, innerHeight * 0.4)) * this.s.size),
        room: () => {
          const right = innerWidth - this.o.inset() - 14, dock = document.querySelector(".dock")?.getBoundingClientRect();
          return { floor: innerHeight - 14, left: 14, right, ledge: dock && dock.width > 200 && dock.right < right ? { y: dock.top + 3, left: dock.left + 20, right: dock.right - 20 } : null };
        },
        outfit: () => this.o.outfit?.(castOf(this.s.who)) ?? "usual",
        onTouch: (what) => this.o.touched?.(what),
        // each has a beanbag of her own here too: in the corner she lives in
        bag: () => ({ at: this.s.bagAt ?? (this.s.home > 0.5 ? 0.97 : 0.03), colour: castOf(this.s.who) === "mint" ? "teal" : "violet" }),
        onBag: (at) => ((this.s = { ...this.s, bagAt: at }), store.set("duo", this.s)),
        onLost: () => setTimeout(() => (this.duo?.destroy(), (this.duo = null), void this.show(this.on)), 1200),
      }, { home: 0.14 });
      for (const d of this.duo.duos) (d as any).onEdge = (e: boolean) => this.host.classList.toggle("over", e);
    } catch (e) {
      // no graphics at all: the figure of light stays
      this.failed = (e as Error).message;
    }
    this.starting = false;
    this.o.ready();
  }
  get showing() {
    return this.on && !!this.duo;
  }

  /** What the figure of light is told, the painted ADA does too. */
  tell(what: string, v: string | number, who?: string) {
    const d = this.duo;
    if (!d || !this.on) return;
    if (what === "state") d.setState((v === "talking" ? "speaking" : v) as State, who);
    else if (what === "mood") d.setMood(String(v), undefined, who);
    else if (what === "gesture") this.gesture(String(v), who === "mint" ? who : undefined);
    else if (what === "look") {
      const x = innerWidth, y = innerHeight, w = d.where;
      if (v === "left" || v === "right") d.look(v === "left" ? -x : x * 2, w.y - d.H * 0.8, 3.5);
      else if (v === "up" || v === "down") d.look(w.x, v === "up" ? -y : y * 2, 3.5);
      else d.look(w.x, w.y - d.H * 0.8, 3);
    }
  }
  /** Where you are, as her camera sees it (null: nobody there). */
  person(p: Person | null) {
    if (this.on) this.duo?.person(p);
  }
  gesture(g: string, who?: string) {
    const d = this.duo;
    if (!d) return;
    const same: Record<string, string> = { spin: "twirl", hair: "hairflip", glow: "cheer", pulse: "hop", "lean-left": "left", "lean-right": "right", profile: "twirl", back: "twirl" };
    if (g === "come") return d.walkTo(innerWidth / 2 + d.H * 0.1, () => d.do("wave", who), false, who);
    if (g === "stroll") return d.walkTo(Math.random() * innerWidth, () => d.walkTo(innerWidth * this.s.home, undefined, false, who), false, who);
    if (g === "bag") return d.settle("bag", who);
    if (g === "sit") return d.settle("floor", who);
    if (g === "nap") return d.settle("nap", who);
    if (g === "stand") return d.settle("stand", who);
    if (g === "cat") return d.settle("side", who);
    if (g.startsWith("bring:")) return void (this.o.bring ? this.o.bring(castOf(g.slice(6))) : this.save({ who: castOf(g.slice(6)) }));
    if (g === "visit") return;
    if (g.startsWith("give ")) return void d.give(g.slice(5), who);
    if (g.startsWith("face ")) return void d.face(g.slice(5), who);
    d.do(same[g] ?? g, who);
  }
  dress() {
    for (const d of this.duo?.duos ?? []) d.dress();
  }
  /** What was recognised in front of the camera: one of them has that too. */
  sees(names: string[]) {
    if (this.showing) this.duo!.sees(names);
  }
  /** Water, a break...: she shows it, and asks. False when she isn't here. */
  nudge(n: Parameters<Duo["nudge"]>[0], answer: (what: string) => void): boolean {
    if (!this.showing || document.hidden) return false;
    this.duo!.nudge(n, answer);
    return true;
  }
  unask(id: string) {
    this.duo?.unask(id);
  }
  speak(track: Track, text: string, clock: () => number, who?: string) {
    if (this.on) this.duo?.speak(track, text, clock, who);
  }

  private free(e: Event) {
    const t = e.target as Element | null;
    return this.on && !!this.duo && !!t && !t.closest?.(UI) && !document.body.classList.contains("compact");
  }
  private move(e: PointerEvent) {
    if (!this.duo || !this.on) return;
    const over = this.duo.pointer(e.clientX, e.clientY);
    document.body.classList.toggle("duo-over", !!over && this.free(e));
  }
  private down(e: PointerEvent) {
    if (this.menu && !this.menu.contains(e.target as Node)) this.closeMenu();
    if (e.button !== 0 || !this.free(e)) return;
    this.duo!.pointer(e.clientX, e.clientY);
    if (this.duo!.press(e.clientX, e.clientY)) {
      document.body.classList.add("duo-held");
      e.preventDefault();
      e.stopPropagation();
    }
  }
  private context(e: MouseEvent) {
    if (!this.free(e)) return;
    const at = this.duo!.at(e.clientX, e.clientY);
    if (!at) return;
    const who = at.what, d: Duo = at.duo, me = PEOPLE[this.duo!.whose(d)], pet = me.pet;
    e.preventDefault();
    this.closeMenu();
    const item = (label: string, act: () => void) => h("button", { type: "button", role: "menuitem", onclick: () => (this.closeMenu(), act()) }, label);
    const acts: [string, string][] = [["wave", "Wave"], ["dance", "Dance"], ["twirl", "Twirl"], ["cheer", "Cheer"], ["joy", "Celebrate"], ["hop", "Jump"], ["kiss", "Blow a kiss"], ["hairflip", "Flip her hair"], ["laugh", "Laugh"], ["stretch", "Stretch"], ["hug", "Hug"]];
    this.menu = h(
      "div",
      { class: "duo-menu", role: "menu" },
      who === "her"
        ? [h("div", { class: "duo-grid" }, acts.filter(([a]) => ACTS[a]).map(([a, l]) => item(l, () => d.do(a)))), h("hr"), item("Give her something to do", () => d.give("any")), item("Sit down", () => d.settle("floor")), item("Take a nap", () => d.settle("nap")), item(`Play with the ${pet}`, () => d.settle("side")), this.duo!.duos.length > 1 ? item(`Visit ${me.name === "ADA" ? "Mint" : "ADA"}`, () => this.duo!.call(d)) : null, item("Rest here", () => this.save({ home: Math.max(0, Math.min(1, d.where.x / innerWidth)) }))]
        : [item("Zoomies", () => d.zoomies()), item("Hide the pets", () => this.save({ cat: false }))],
      h("hr"),
      this.s.cat ? null : item("Bring the pets back", () => this.save({ cat: true })),
      ...((["ada", "mint"] as Cast[]).filter((w) => w !== castOf(this.s.who)).map((w) => item({ ada: "Bring ADA (business)", mint: "Bring Mint (fun)" }[w], () => (this.o.bring ? this.o.bring(w) : this.save({ who: w }))))),
      this.o.desktop ? item("Walk on my desktop", this.o.desktop) : null,
      item("Size and more...", this.o.settings),
    );
    document.body.append(this.menu);
    const r = this.menu.getBoundingClientRect();
    this.menu.style.left = `${Math.min(e.clientX, innerWidth - r.width - 8)}px`;
    this.menu.style.top = `${Math.max(8, Math.min(e.clientY - r.height / 2, innerHeight - r.height - 8))}px`;
    (this.menu.querySelector("button") as HTMLElement)?.focus();
    this.menu.addEventListener("keydown", (k) => k.key === "Escape" && this.closeMenu());
  }
  private closeMenu() {
    this.menu?.remove();
    this.menu = null;
  }
}
