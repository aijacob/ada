/**
 * Face to face: ADA or Mint as if she sat across from you. Her whole body, a portrait, or close up; a camera that
 * breathes a little; a place behind her that follows the time of day; a clock; controls that fade away; a picture
 * to keep. She is the same model as everywhere else, seen through a camera of her own.
 */
import { CanvasTexture, DirectionalLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, WebGLRenderer } from "three";
import { FRAMES, OUTFITS, PLACES, type Frame } from "../../../src/looks";
import { h, icon, store, toast } from "../app/dom";
import { Duo, PEOPLE, type Person, type State, type Who } from "./duo";
import type { Solid } from "./solid";
import type { Track } from "./speech";

export interface MeetSettings { frame: Frame; sway: boolean; clock: boolean; fade: boolean; place: string; outfit: Record<Who, string> }
export const meetSettings = (): MeetSettings => {
  const s = store.get<Partial<MeetSettings>>("meet", {});
  return { frame: "portrait", sway: true, clock: true, fade: true, place: "day", ...s, outfit: { ada: "usual", mint: "usual", ...s.outfit } };
};

export interface MeetOptions {
  who: () => Who;
  bring: (who: Who) => void;
  /** you touched her: she can speak of it later */
  touched: (who: Who, what: string) => void;
  dressed: (who: Who, outfit: string) => void;
  voices: () => { engine: string; voice: string; state: string; text: string; pct?: number; mb: number; installed: boolean };
  voice: (pick: string) => void;
  full: () => void;
  shown: (on: boolean) => void;
}

/** What the light is like in a place: the sun's colour and strength, the sky's, what comes from behind, and its colour on skin. */
interface Light { sun: [number, number]; sky: [number, number, number]; rim: [number, number]; air: [number, number, number] }
const LIGHTS: Record<string, Light> = {
  studio: { sun: [0xfff1e2, 1.75], sky: [0xfbf6ff, 0xa89a98, 1.7], rim: [0xffffff, 1.6], air: [1, 1, 1] },
  plain: { sun: [0xffffff, 1.7], sky: [0xffffff, 0xb8b8c0, 1.8], rim: [0xffffff, 0.8], air: [1, 1, 1] },
  sunrise: { sun: [0xffe2c0, 2], sky: [0xfff0e6, 0xb08a80, 1.65], rim: [0xffc9a0, 2.4], air: [1.03, 0.985, 0.95] },
  morning: { sun: [0xfff6e6, 1.95], sky: [0xf2f7ff, 0xa9a598, 1.8], rim: [0xfff0d0, 1.6], air: [1.01, 1.005, 0.99] },
  dusk: { sun: [0xffcfb0, 1.6], sky: [0xe6d4ff, 0x7c5f86, 1.45], rim: [0xff9d7a, 2.8], air: [0.99, 0.93, 0.95] },
  mountains: { sun: [0xfff2dc, 1.85], sky: [0xe8f1ff, 0x8d95a8, 1.75], rim: [0xffe3b8, 2], air: [1, 0.995, 0.99] },
  night: { sun: [0xffd9b0, 1.35], sky: [0xb9c4ff, 0x4a3f66, 1.15], rim: [0x8fa8ff, 2.6], air: [0.86, 0.84, 0.92] },
};
/** Which place a time of day looks like. */
export function placeAt(place: string, hour: number): string {
  if (place !== "day") return LIGHTS[place] ? place : "studio";
  return hour < 5 || hour >= 20 ? "night" : hour < 8 ? "sunrise" : hour < 17 ? "morning" : "dusk";
}

/** a number that is always the same for the same place, 0 to 1 */
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** Paint what is behind her: out of focus, as a portrait lens leaves it. */
export function paintPlace(c: HTMLCanvasElement, w: number, ht: number, place: string, floor = 0) {
  // soft things need few pixels
  const k = Math.min(1, 900 / Math.max(w, ht)), W = (c.width = Math.max(2, Math.round(w * k))), H = (c.height = Math.max(2, Math.round(ht * k))), g = c.getContext("2d")!;
  const fall = (stops: [number, string][], x0 = 0, y0 = 0, x1 = 0, y1 = H) => {
    const f = g.createLinearGradient(x0, y0, x1, y1);
    for (const [at, col] of stops) f.addColorStop(at, col);
    return f;
  };
  const glow = (x: number, y: number, r: number, col: string, a = 1) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, col);
    f.addColorStop(1, "rgba(0,0,0,0)");
    g.globalAlpha = a;
    g.fillStyle = f;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  };
  const M = Math.max(W, H);
  const ridge = (y: number, high: number, seed: number, fill: CanvasGradient | string, blur: number) => {
    g.filter = `blur(${(blur * M) / 900}px)`;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(-40, H + 40);
    for (let i = 0; i <= 60; i++) {
      const x = i / 60;
      let n = 0;
      for (const [f, a] of [[1.7, 0.55], [4.1, 0.28], [9.3, 0.12], [21, 0.05]]) n += (1 - Math.abs(Math.sin(x * f * Math.PI + seed * f))) * a;
      g.lineTo(-40 + x * (W + 80), y - n * high);
    }
    g.lineTo(W + 40, H + 40);
    g.fill();
    g.filter = "none";
  };
  if (place === "studio") {
    g.fillStyle = fall([[0, "#8f8794"], [0.62, "#a49a9f"], [0.74, "#8d8288"], [1, "#6f656d"]]);
    g.fillRect(0, 0, W, H);
    glow(W * 0.4, H * 0.36, M * 0.55, "rgba(255,240,228,0.75)");
  } else if (place === "plain") {
    g.fillStyle = "#e9e7ec";
    g.fillRect(0, 0, W, H);
  } else if (place === "sunrise") {
    g.fillStyle = fall([[0, "#8fa9d6"], [0.38, "#e8c4c0"], [0.6, "#ffd9a8"], [0.72, "#f3b98d"], [1, "#a6756b"]]);
    g.fillRect(0, 0, W, H);
    glow(W * 0.72, H * 0.6, M * 0.42, "rgba(255,240,200,0.95)");
    ridge(H * 0.8, H * 0.16, 2.2, "rgba(190,130,120,0.75)", 9);
    ridge(H * 0.93, H * 0.14, 5.1, "rgba(120,80,88,0.85)", 7);
  } else if (place === "morning") {
    // a bright room: a window's light on the wall, a plant and a shelf, all out of focus
    g.fillStyle = fall([[0, "#dfe4e8"], [0.7, "#d3cfc8"], [0.78, "#b9a58f"], [1, "#94795f"]]);
    g.fillRect(0, 0, W, H);
    g.filter = `blur(${M * 0.02}px)`;
    g.fillStyle = "rgba(255,255,250,0.85)";
    for (const x of [0.08, 0.235]) g.fillRect(W * x, H * 0.08, W * 0.14, H * 0.5);
    g.fillStyle = "rgba(146,120,96,0.6)";
    g.fillRect(W * 0.7, H * 0.4, W * 0.34, H * 0.018);
    for (let i = 0; i < 9; i++) (g.fillStyle = ["#a4b6ad", "#c98f74", "#7f8fa8", "#d9c39c"][i % 4]), g.fillRect(W * (0.72 + i * 0.03), H * (0.4 - 0.07 - rnd(i) * 0.05), W * 0.024, H * (0.07 + rnd(i) * 0.05));
    g.fillStyle = "rgba(92,126,88,0.75)";
    for (let i = 0; i < 12; i++) g.beginPath(), g.ellipse(W * (0.9 + (rnd(i) - 0.5) * 0.14), H * (0.66 + (rnd(i + 20) - 0.5) * 0.2), W * 0.018, H * 0.075, (rnd(i + 40) - 0.5) * 2.2, 0, 7), g.fill();
    g.filter = "none";
    glow(W * 0.2, H * 0.3, M * 0.5, "rgba(255,250,235,0.6)");
  } else if (place === "dusk") {
    g.fillStyle = fall([[0, "#2c2350"], [0.42, "#7a4a80"], [0.66, "#e28a78"], [0.76, "#f0ab7c"], [1, "#4b2f4d"]]);
    g.fillRect(0, 0, W, H);
    glow(W * 0.28, H * 0.7, M * 0.38, "rgba(255,196,140,0.8)");
    ridge(H * 0.86, H * 0.16, 1.1, "rgba(92,54,96,0.85)", 8);
    ridge(H * 0.98, H * 0.15, 3.7, "rgba(46,28,62,0.95)", 6);
  } else if (place === "mountains") {
    g.fillStyle = fall([[0, "#5f8fc6"], [0.5, "#bcd6ea"], [0.75, "#f2e7d6"], [1, "#d9cfc6"]]);
    g.fillRect(0, 0, W, H);
    ridge(H * 0.66, H * 0.42, 0.4, fall([[0.2, "#f7fbff"], [0.45, "#b9cbe0"], [0.7, "#8fa6c2"]]), 6);
    ridge(H * 0.78, H * 0.28, 2.9, fall([[0.45, "#8ea3b8"], [0.8, "#6f8494"]]), 7);
    ridge(H * 0.94, H * 0.2, 4.6, fall([[0.7, "#5a7060"], [1, "#3f5244"]]), 9);
  } else {
    g.fillStyle = fall([[0, "#0b0d24"], [0.6, "#1d1a3c"], [1, "#120f22"]]);
    g.fillRect(0, 0, W, H);
    // lamps of a city, out of focus
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 74; i++) {
      const near = rnd(i * 3 + 2), x = rnd(i * 3) * W, y = H * (0.42 + rnd(i * 3 + 1) * 0.5), r = M * (0.008 + near * near * 0.034), warm = ["255,190,110", "255,150,90", "150,180,255", "255,120,150", "255,225,170"][i % 5];
      const f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, `rgba(${warm},${0.1 + near * 0.16})`);
      f.addColorStop(0.86, `rgba(${warm},${0.15 + near * 0.2})`);
      f.addColorStop(1, `rgba(${warm},0)`);
      g.fillStyle = f;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
  }
  // seen whole she stands on something: the ground begins a little behind her feet
  if (floor && place !== "plain") {
    const y = H * floor, col = { studio: ["#93888e", "#6d636b"], sunrise: ["#c98f79", "#7d5450"], morning: ["#b59a7e", "#8b7056"], dusk: ["#5d3a5c", "#2c1c38"], mountains: ["#7d8f6d", "#4a5c43"], night: ["#28244a", "#121024"] }[place] ?? ["#888", "#666"];
    g.filter = `blur(${M * 0.007}px)`;
    g.fillStyle = fall([[0, col[0]], [1, col[1]]], 0, y, 0, H);
    g.fillRect(-60, y, W + 120, H);
    g.filter = "none";
  }
  // darker toward the corners, so that you look at her
  if (place !== "plain") {
    const v = g.createRadialGradient(W / 2, H * 0.45, M * 0.3, W / 2, H * 0.5, M * 0.82);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(8,4,16,0.42)");
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
  }
}

/** How much of her is in the picture (metres from top to bottom), the air above her head, and how wide it must be at least. */
const VIEWS: Record<Frame, { high: number; air: number; wide: number }> = { body: { high: 0, air: 0, wide: 0.95 }, portrait: { high: 1.04, air: 0.09, wide: 0.64 }, close: { high: 0.6, air: 0.045, wide: 0.46 } };

export class Meet {
  on = false;
  /** who is across from you, or would be */
  get who(): Who {
    return this.on ? this.here : this.o.who();
  }
  duo: Duo | null = null;
  readonly s = meetSettings();
  private host = h("section", { class: "meet", hidden: true, "aria-label": "Face to face" });
  private place = h("canvas", { class: "meet-place", "aria-hidden": "true" });
  private pic = h("canvas", { class: "meet-pic", "aria-hidden": "true" });
  private stage = h("div", { class: "meet-stage", "aria-hidden": "true" });
  private clock = h("div", { class: "meet-clock" }, h("b"), h("span"));
  private bar = h("div", { class: "meet-bar", role: "toolbar", "aria-label": "The picture" });
  private sheet = h("aside", { class: "meet-sheet", hidden: true, "aria-label": "Customise" });
  private wait = h("p", { class: "meet-wait", role: "status" });
  private r: WebGLRenderer | null = null;
  private cam = new PerspectiveCamera(22, 1, 0.05, 40);
  private rim = new DirectionalLight(0xffffff, 1.6);
  private spot: Mesh | null = null;
  private so: Solid | null = null;
  private here: Who = "ada";
  /** where the camera looks and how much it sees, easing from one framing to the next */
  private at = { y: 1.2, high: 1, yaw: 0, ready: false, t: 0, last: 0 };
  private view = { w: 2, h: 2 };
  private timer = 0;
  private quiet = 0;
  private shown = "";
  private calm = matchMedia("(prefers-reduced-motion: reduce)");
  private slow = 0;
  private sharp = 1;

  constructor(private o: MeetOptions) {
    this.host.append(this.place, this.pic, this.stage, this.clock, this.wait, this.bar, this.sheet);
    window.addEventListener("resize", () => this.on && this.size());
    for (const e of ["pointermove", "pointerdown", "keydown", "wheel"]) document.addEventListener(e, () => this.on && this.stir(), { passive: true });
    this.pic.addEventListener("pointerdown", (e) => this.down(e));
    this.pic.addEventListener("pointermove", (e) => this.move(e));
    for (const e of ["pointerup", "pointercancel", "pointerleave"]) this.pic.addEventListener(e, () => this.up());
    this.pic.addEventListener("wheel", (e) => this.step(e.deltaY < 0 ? 1 : -1), { passive: true });
    this.host.addEventListener("keydown", (e) => e.key === "Escape" && !this.sheet.hidden && (e.stopPropagation(), this.custom(false)));
  }
  mount(into: Element) {
    into.prepend(this.host);
  }
  private keep(p: Partial<MeetSettings>) {
    Object.assign(this.s, p);
    store.set("meet", this.s);
  }

  /* ---------------- coming and going ---------------- */

  async open(who: Who = this.o.who()) {
    const same = this.on && this.duo && this.here === who;
    if (same) return;
    this.on = true;
    this.here = who;
    this.host.hidden = false;
    document.body.classList.add("meet-on");
    this.o.shown(true);
    this.drop();
    this.draw();
    this.size();
    this.tick();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 1000);
    this.stir();
    this.wait.textContent = `${PEOPLE[who].name} is on her way…`;
    try {
      const r = (this.r ??= new WebGLRenderer({ canvas: this.pic, alpha: true, antialias: true, premultipliedAlpha: true }));
      r.outputColorSpace = SRGBColorSpace;
      r.setClearColor(0, 0);
      this.size();
      const duo = await Duo.make({
        host: this.stage, base: "/ada/", who, pet: false, solid: true, drag: false, home: 0.5, stays: true,
        roam: () => 0,
        still: () => this.calm.matches,
        tall: () => this.tall,
        room: () => ({ floor: this.feet, left: this.view.w / 2 - 4000, right: this.view.w / 2 + 4000 }),
        outfit: () => this.s.outfit[who],
        eye: (so) => this.look(so),
        onBody: (so) => this.met(so),
        onLost: () => this.fail("The picture of her was lost."),
      });
      if (!this.on || this.here !== who) return duo.dispose();
      this.duo = duo;
    } catch (e) {
      this.fail((e as Error).message);
    }
  }
  close() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    clearTimeout(this.quiet);
    this.drop();
    this.custom(false);
    this.host.hidden = true;
    document.body.classList.remove("meet-on", "meet-quiet");
    this.o.shown(false);
  }
  private drop() {
    this.duo?.dispose();
    this.duo = null;
    this.so = null;
    this.neck = 0;
    this.at.ready = false;
    this.stage.replaceChildren();
  }
  private fail(why: string) {
    this.drop();
    this.wait.textContent = `She can't be drawn here: ${why}`;
  }
  private met(so: Solid) {
    this.so = so;
    this.wait.textContent = "";
    // a light behind her, and a soft shadow where she stands
    this.rim.position.set(1.4, 2.1, -2.4);
    so.scene.add(this.rim);
    if (!this.spot) {
      const c = document.createElement("canvas"), g = c.getContext("2d")!;
      c.width = c.height = 128;
      const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      f.addColorStop(0, "rgba(8,5,12,0.6)"), f.addColorStop(0.45, "rgba(8,5,12,0.3)"), f.addColorStop(1, "rgba(8,5,12,0)");
      g.fillStyle = f, g.fillRect(0, 0, 128, 128);
      this.spot = new Mesh(new PlaneGeometry(0.86, 0.6), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
      this.spot.rotation.x = -Math.PI / 2;
      this.spot.position.y = 0.002;
      this.spot.renderOrder = -1;
    }
    so.scene.add(this.spot);
    this.light();
    setTimeout(() => this.on && this.duo?.do("wave"), 500);
  }

  /* ---------------- the camera ---------------- */

  /** how tall she is on the screen now, and where her feet are: her eyes follow the mouse by it */
  private get perMetre() {
    return this.view.h / this.at.high;
  }
  private get tall() {
    return Math.max(120, (this.so?.tall ?? 1.65) * this.perMetre);
  }
  private get feet() {
    return this.view.h / 2 + this.at.y * this.perMetre;
  }
  private neck = 0;
  private want() {
    const v = VIEWS[this.s.frame], tall = this.so?.tall ?? 1.65, room = this.view.w / this.view.h;
    // the top of her head, wherever she has moved it, so she stays in the picture when she bows or hops
    if (this.so && !this.neck) this.neck = this.so.standing("Head");
    const top = tall + (this.so ? this.so.joint("Head")[1] - this.neck : 0);
    // the talk bar covers the bottom of the picture: her feet stay above it
    if (this.s.frame === "body") {
      const high = Math.max(tall * 1.36, v.wide / room);
      return { y: tall / 2 - high * 0.055, high };
    }
    const high = Math.max(v.high, v.wide / room);
    return { y: top + v.air * (high / v.high) - high / 2, high };
  }
  private look(so: Solid) {
    const now = performance.now() / 1000, a = this.at, dt = Math.min(0.1, now - (a.last || now)), w = this.want();
    a.last = now;
    if (!a.ready) (a.y = w.y), (a.high = w.high * 1.12), (a.ready = true);
    // changes of framing glide; what she does herself is followed softly
    const k = 1 - Math.exp(-dt / 0.38);
    a.y += (w.y - a.y) * k;
    a.high += (w.high - a.high) * k;
    const still = !this.s.sway || this.calm.matches;
    if (!still) a.t += dt;
    const t = a.t, far = a.high / 2 / Math.tan((this.cam.fov / 2) * (Math.PI / 180));
    // a hand-held camera, held by somebody calm: slow, never the same twice
    const yaw = Math.sin(t * 0.23) * 0.085 + Math.sin(t * 0.61 + 1.3) * 0.022, up = Math.sin(t * 0.31 + 0.7) * 0.016 + Math.sin(t * 0.83) * 0.005, nearer = 1 + Math.sin(t * 0.17 + 2) * 0.018;
    const s = a.high * 0.012;
    const x = Math.sin(t * 0.47) * s, y = a.y + Math.sin(t * 0.39 + 1) * s * 0.7;
    this.cam.position.set(x + Math.sin(yaw) * far * nearer, y + (up + 0.012) * far, Math.cos(yaw) * far * nearer);
    this.cam.lookAt(x, y, 0);
    this.cam.updateMatrixWorld();
    const r = this.r!, t0 = performance.now();
    r.render(so.scene, this.cam);
    // a slow computer gets a softer picture instead of a jerky one
    this.slow += (performance.now() - t0 - this.slow) * 0.06;
    if (this.slow > 26 && this.sharp > 0.6) (this.sharp *= 0.8), (this.slow = 8), this.size();
    const d = Math.min(2, window.devicePixelRatio || 1);
    return { cam: this.cam, w: this.view.w * d, h: this.view.h * d, canvas: this.pic };
  }
  private size() {
    const w = Math.max(2, innerWidth), ht = Math.max(2, innerHeight);
    this.view = { w, h: ht };
    this.cam.aspect = w / ht;
    this.cam.updateProjectionMatrix();
    if (this.r) this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * this.sharp), this.r.setSize(w, ht, false);
    this.shown = "";
    this.paint();
  }
  private paint() {
    const p = placeAt(this.s.place, new Date().getHours()), body = this.s.frame === "body", key = `${p} ${body} ${this.view.w}x${this.view.h}`;
    if (key === this.shown) return;
    this.shown = key;
    paintPlace(this.place, this.view.w, this.view.h, p, body ? 0.775 : 0);
    this.light();
    this.host.classList.toggle("bright", p === "plain" || p === "morning");
  }
  private light() {
    const so = this.so, l = LIGHTS[placeAt(this.s.place, new Date().getHours())];
    if (!so || !l) return;
    so.lamps.sun.color.set(l.sun[0]), (so.lamps.sun.intensity = l.sun[1]);
    so.lamps.sky.color.set(l.sky[0]), so.lamps.sky.groundColor.set(l.sky[1]), (so.lamps.sky.intensity = l.sky[2]);
    this.rim.color.set(l.rim[0]), (this.rim.intensity = l.rim[1]);
    so.air(...l.air);
  }

  /* ---------------- the clock, and controls that fade ---------------- */

  private tick() {
    const d = new Date(), [b, s] = this.clock.children as unknown as HTMLElement[];
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), day = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    if (b.textContent !== time) (b.textContent = time), this.paint();
    if (s.textContent !== day) s.textContent = day;
    this.clock.hidden = !this.s.clock;
  }
  private stir() {
    document.body.classList.remove("meet-quiet");
    clearTimeout(this.quiet);
    if (this.s.fade) this.quiet = window.setTimeout(() => this.on && this.sheet.hidden && !this.host.contains(document.querySelector("button:focus-visible")) && !document.querySelector(".dock input:focus:not(:placeholder-shown)") && document.body.classList.add("meet-quiet"), 3800);
  }

  /* ---------------- told by ADA's window ---------------- */

  frame(f: Frame) {
    this.keep({ frame: f });
    this.paint();
    this.draw();
  }
  private step(by: number) {
    const now = performance.now();
    if (now - this.wheeled < 420) return;
    this.wheeled = now;
    const i = FRAMES.indexOf(this.s.frame) + by;
    if (FRAMES[i]) this.frame(FRAMES[i]);
  }
  private wheeled = 0;
  set(p: Partial<MeetSettings>) {
    this.keep(p);
    this.paint();
    this.tick();
    this.stir();
    this.draw();
  }
  wear(id: string, who: Who = this.here) {
    this.keep({ outfit: { ...this.s.outfit, [who]: id } });
    if (who === this.here) this.duo?.dress(id);
    this.o.dressed(who, id);
    this.draw();
  }
  refresh() {
    if (this.on) this.draw();
  }
  state(s: string) {
    this.duo?.setState((s === "talking" ? "speaking" : s) as State);
  }
  tell(what: string, v: string) {
    const d = this.duo, { w, h: ht } = this.view;
    if (!d) return;
    if (what === "mood") d.setMood(v);
    else if (what === "look") v === "left" || v === "right" ? d.look(v === "left" ? 0 : w, ht * 0.4, 3.5) : v === "up" || v === "down" ? d.look(w / 2, v === "up" ? 0 : ht, 3.5) : d.look(w / 2, ht * 0.4, 3);
    else if (what === "gesture") {
      const same: Record<string, string> = { spin: "twirl", hair: "hairflip", glow: "cheer", pulse: "hop", "lean-left": "left", "lean-right": "right", profile: "twirl", back: "twirl" };
      if (v.startsWith("face ")) d.face(v.slice(5));
      else if (!/^(?:bring:|give |bag$|sit$|nap$|stand$|cat$|come$|stroll$|visit$)/.test(v)) d.do(same[v] ?? v);
    }
  }
  speak(track: Track, text: string, clock: () => number) {
    this.duo?.speak(track, text, clock);
  }
  person(p: Person | null) {
    this.duo?.person(p);
  }

  /* ---------------- your hand ---------------- */

  private hold: { x: number; y: number; way: number; at: number; where: ReturnType<Meet["part"]> } | null = null;
  /** Which part of her is under the mouse, of those one touches: hair, cheek, shoulder, hand. */
  private part(x: number, y: number): "head" | "cheek" | "shoulder" | "hand" | null {
    const so = this.so, d = Math.min(2, window.devicePixelRatio || 1);
    if (!so) return null;
    const m = this.perMetre, near = (n: Parameters<Solid["spot"]>[0], r: number, off?: [number, number, number]) => {
      const [u, v] = so.spot(n, off);
      return Math.hypot(u / d - x, v / d - y) < r * m;
    };
    if (near("LeftHand", 0.1, [0, 0.07, 0]) || near("RightHand", 0.1, [0, 0.07, 0])) return "hand";
    const [, brow] = so.spot("Head", [0, 0.16, 0.02]);
    if (near("Head", 0.19, [0, 0.13, 0.02])) return y < brow / d ? "head" : "cheek";
    if (near("LeftArm", 0.1) || near("RightArm", 0.1)) return "shoulder";
    return null;
  }
  private down(e: PointerEvent) {
    if (e.button !== 0) return;
    if (!this.sheet.hidden) return this.custom(false);
    this.hold = { x: e.clientX, y: e.clientY, way: 0, at: performance.now(), where: this.part(e.clientX, e.clientY) };
  }
  private move(e: PointerEvent) {
    this.duo?.pointer(e.clientX, e.clientY);
    const p = this.part(e.clientX, e.clientY), l = this.hold;
    this.pic.style.cursor = p ? "pointer" : "";
    if (!l) return;
    if (p === "head" || p === "cheek") l.way += Math.hypot(e.clientX - l.x, e.clientY - l.y);
    (l.x = e.clientX), (l.y = e.clientY);
  }
  private up() {
    const l = this.hold;
    this.hold = null;
    if (!l || !this.duo) return;
    const what = l.way > this.perMetre * 0.16 ? "stroke" : l.way < 12 ? l.where : null;
    if (!what) return;
    this.duo.touch(what);
    this.o.touched(this.here, what);
  }

  /* ---------------- a picture to keep ---------------- */

  async picture() {
    if (!this.so || !this.r) return toast("She isn't here yet.");
    const w = Math.round(this.view.w * 2), ht = Math.round(this.view.h * 2), out = document.createElement("canvas"), g = out.getContext("2d")!, was = this.r.getPixelRatio();
    out.width = w;
    out.height = ht;
    g.imageSmoothingQuality = "high";
    g.drawImage(this.place, 0, 0, w, ht);
    // once more, larger, at this very moment
    this.r.setPixelRatio(2);
    this.r.setSize(this.view.w, this.view.h, false);
    this.r.render(this.so.scene, this.cam);
    g.drawImage(this.pic, 0, 0, w, ht);
    this.r.setPixelRatio(was);
    this.r.setSize(this.view.w, this.view.h, false);
    this.r.render(this.so.scene, this.cam);
    const blob = await new Promise<Blob | null>((ok) => out.toBlob(ok, "image/png"));
    if (!blob) return toast("The picture couldn't be made.");
    const d = new Date(), two = (n: number) => String(n).padStart(2, "0"), name = `${PEOPLE[this.here].name} ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.png`;
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    this.host.classList.remove("flash");
    void this.host.offsetWidth;
    this.host.classList.add("flash");
    toast(`Saved in Downloads: ${name}`);
    return name;
  }

  /* ---------------- the controls ---------------- */

  custom(on = this.sheet.hidden) {
    this.sheet.hidden = !on;
    this.draw();
    if (on) (this.sheet.querySelector("button") as HTMLElement | null)?.focus({ preventScroll: true });
    this.stir();
  }
  private draw() {
    const s = this.s, name: Record<Frame, string> = { body: "Body", portrait: "Portrait", close: "Close" };
    const b = (ic: string, label: string, act: () => void, on = false) => h("button", { type: "button", class: `meet-b${on ? " on" : ""}`, title: label, "aria-label": label, onclick: act }, icon(ic));
    const kept = document.activeElement?.closest(".meet-bar") ? document.activeElement.getAttribute("aria-label") : null;
    this.bar.replaceChildren(
      h("div", { class: "meet-frames", role: "radiogroup", "aria-label": "How much of her you see" }, FRAMES.map((f) => h("button", { type: "button", role: "radio", "aria-checked": String(f === s.frame), "aria-label": name[f], class: f === s.frame ? "on" : "", onclick: () => this.frame(f) }, name[f]))),
      b("picture", "Save a picture", () => void this.picture()),
      b("expand", "Full screen", () => this.o.full()),
      b("dress", "Customise", () => this.custom(), !this.sheet.hidden),
      b("close", "Leave face to face", () => this.close()),
    );
    if (kept) (this.bar.querySelector(`[aria-label="${kept}"]`) as HTMLElement | null)?.focus();
    if (this.sheet.hidden) return void this.sheet.replaceChildren();
    const at = this.sheet.scrollTop, focus = document.activeElement?.closest(".meet-sheet") ? document.activeElement.getAttribute("data-k") : null;
    const picks = (title: string, value: string, list: [string, string][], act: (v: string) => void, dot?: (id: string) => string | null) =>
      h("fieldset", null, h("legend", null, title), h("div", { class: "meet-picks" }, list.map(([id, label]) => h("button", { type: "button", "data-k": `${title}/${id}`, "aria-pressed": String(id === value), class: id === value ? "on" : "", onclick: () => act(id) }, dot?.(id) ? h("i", { style: `background:${dot(id)}` }) : null, label))));
    const flick = (label: string, on: boolean, act: (v: boolean) => void) => {
      const i = h("input", { type: "checkbox", role: "switch", "data-k": label, onchange: () => act(i.checked) }) as HTMLInputElement;
      i.checked = on;
      return h("label", { class: "meet-flick" }, h("span", null, label), i);
    };
    const rgb = (c: [number, number, number]) => `rgb(${c.map((x) => Math.round(Math.min(1, x * 1.15) * 255)).join(",")})`;
    const v = this.o.voices(), living = v.engine === "lively", there = v.installed;
    this.sheet.replaceChildren(
      h("header", null, h("h2", null, "Customise"), h("button", { type: "button", class: "meet-b", "aria-label": "Close", onclick: () => this.custom(false) }, icon("close"))),
      picks("Who", this.here, [["ada", "ADA"], ["mint", "Mint"]], (w) => w !== this.here && this.o.bring(w as Who)),
      picks("Clothes", s.outfit[this.here], OUTFITS.map((o) => [o.id, o.name]), (id) => this.wear(id), (id) => {
        const o = OUTFITS.find((x) => x.id === id)!;
        return o.top ? `linear-gradient(135deg, ${rgb(o.top)} 50%, ${rgb(o.legs!)} 50%)` : this.here === "mint" ? "#24262b" : "linear-gradient(135deg, #2a2b2c 50%, #2b3c63 50%)";
      }),
      picks("Behind her", s.place, PLACES, (place) => this.set({ place })),
      h(
        "fieldset", null, h("legend", null, "Her voice"),
        h("div", { class: "meet-picks" },
          h("button", { type: "button", "data-k": "voice/natural", class: living ? "" : "on", "aria-pressed": String(!living), onclick: () => this.o.voice("natural") }, "Natural"),
          (["grace", "emma", "archer", "miles"] as const).map((n) => h("button", { type: "button", "data-k": `voice/${n}`, class: living && v.voice === n ? "on" : "", "aria-pressed": String(living && v.voice === n), onclick: () => this.o.voice(n) }, `${n[0].toUpperCase()}${n.slice(1)}`)),
        ),
        h("p", null, v.state === "downloading" || v.state === "failed" || v.state === "unsupported" ? v.text : there ? "Grace, Emma, Archer and Miles are living voices: they laugh, sigh and gasp. They run on this computer." : `Grace, Emma, Archer and Miles are living voices: they laugh, sigh and gasp. Picking one gets them once, ${v.mb} MB, free; they then run on this computer. English.`),
        v.state === "downloading" ? h("div", { class: "setup-meter" }, h("i", { class: "setup-meter-fill", style: `width:${v.pct ?? 0}%` })) : null,
      ),
      flick("The camera sways a little", s.sway, (sway) => this.set({ sway })),
      flick("Clock", s.clock, (clock) => this.set({ clock })),
      flick("Controls fade when you're still", s.fade, (fade) => this.set({ fade })),
      h("p", null, "Touch her hair, cheek, shoulder or hand and she notices. The wheel moves closer and further away."),
    );
    this.sheet.scrollTop = at;
    if (focus) (this.sheet.querySelector(`[data-k="${CSS.escape(focus)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }
}
