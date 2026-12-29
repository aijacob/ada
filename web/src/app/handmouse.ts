import { HandPilot, SWIPE_START, readHand, type HandEvent, type HandSpeed, type SwipeDoes, type SwipeTo } from "../../../src/hand";
import type { SeenFrame } from "../../../src/sight";
import { h } from "./dom";

/**
 * Your hand as the mouse. The camera's worker finds the 21 points of the hand, src/hand.ts decides
 * what they mean, and this carries it out: in the desktop app with the real pointer, anywhere on
 * the computer; in a browser with a pointer of its own, inside ADA's page.
 */
export interface HandSettings {
  on: boolean;
  speed: HandSpeed;
  swipes: Record<SwipeTo, SwipeDoes>;
}
export const HAND_START: HandSettings = { on: false, speed: "normal", swipes: { ...SWIPE_START } };

interface Out {
  /** get ready; says what's wrong when it can't */
  open(): Promise<string>;
  /** the hand takes over: where the pointer is now (0..1) and the screen's shape */
  begin(): Promise<{ x: number; y: number; ratio: number } | null>;
  send(e: HandEvent | { do: "move"; x: number; y: number; mode: string; closing: number }, swipes: Record<SwipeTo, SwipeDoes>): void;
  close(): void;
}

const desktop = () => (window as any).adaDesktop?.hand as { open(): Promise<{ ok: boolean; problem?: string }>; begin(): Promise<{ x: number; y: number; ratio: number } | null>; send(m: unknown): void; close(): void; on(fn: (why: string) => void): void } | undefined;

export interface HandHooks {
  /** a swipe in a browser: move round ADA's own page */
  swipe(to: SwipeTo): void;
  /** the mouse was taken, or something else ended it */
  changed(): void;
  cameraOff(): void;
}

export class HandMouse {
  readonly pilot = new HandPilot();
  problem = "";
  /** the points of the hand over the mirror picture */
  readonly bones = h("canvas", { class: "cam-bones", width: 352, height: 264, "aria-hidden": "true" }) as HTMLCanvasElement;
  private out: Out | null = null;
  private screen = { x: 0.5, y: 0.5, ratio: innerWidth / innerHeight };
  private asked = 0;
  private aim = { x: 0.5, y: 0.5 };
  private at = { x: 0.5, y: 0.5 };
  private glide = 0;
  private lastGlide = 0;
  /** the last moment the hand pressed something, for things a hand may not press */
  pressedAt = -1e9;

  constructor(private hooks: HandHooks) {
    desktop()?.on((why) => {
      if (why === "camera-off") return hooks.cameraOff();
      // the real mouse was taken, or Esc pressed twice
      this.carry(this.pilot.stop(why === "mouse" ? "mouse" : "off", performance.now()));
      this.hooks.changed();
    });
  }

  get driving() {
    return this.pilot.driving;
  }

  async open(): Promise<string> {
    this.out ??= desktop() ? new DesktopOut() : new PageOut(this.hooks);
    return (this.problem = await this.out.open());
  }
  close() {
    this.carry(this.pilot.stop("off", performance.now()));
    clearInterval(this.glide);
    this.glide = 0;
    this.out?.close();
    this.out = null;
    this.draw(null);
  }

  /** What the camera saw in one picture. */
  see(f: SeenFrame, s: HandSettings) {
    const hands = (f.hands ?? []).filter((x) => x.pts).map((x) => ({ pts: x.pts!, world: x.world, size: x.size, gesture: x.gesture, score: x.score }));
    this.pilot.speed = s.speed;
    // about to take over: ask where the pointer is, so it doesn't jump
    if (!this.pilot.driving && this.pilot.begin > 0.2 && Date.now() - this.asked > 300) {
      this.asked = Date.now();
      void this.out?.begin().then((b) => b && (this.screen = b));
    }
    const ev = this.pilot.update(f.at, hands, { ratio: 4 / 3, screen: this.screen.ratio, now: this.screen });
    this.carry(ev, s.swipes);
    this.draw(hands.sort((a, b) => b.size - a.size)[0]?.pts ?? null);
  }

  private carry(ev: HandEvent[], swipes: Record<SwipeTo, SwipeDoes> = SWIPE_START) {
    for (const e of ev) {
      if (e.do === "start") {
        this.aim = { x: e.x, y: e.y };
        this.at = { ...this.aim };
        clearInterval(this.glide);
        this.lastGlide = performance.now();
        // the camera gives twenty-odd pictures a second: in between, the pointer glides
        this.glide = window.setInterval(() => this.step(), 12);
      } else if (e.do === "move") {
        this.aim = { x: e.x, y: e.y };
        continue;
      }
      // press and let go exactly where the hand is, not where the glide had got to
      if (e.do === "down" || e.do === "up" || e.do === "right") (this.pressedAt = performance.now()), this.jump();
      if (e.do === "rest") (clearInterval(this.glide), (this.glide = 0));
      this.out?.send(e, swipes);
    }
  }
  private jump() {
    this.at = { ...this.aim };
    this.out?.send({ do: "move", ...this.at, mode: this.pilot.mode, closing: this.pilot.closing }, SWIPE_START);
  }
  private shown = "";
  private step() {
    const t = performance.now(), dt = Math.min(0.1, (t - this.lastGlide) / 1000);
    this.lastGlide = t;
    const k = 1 - Math.exp(-dt / 0.028);
    this.at.x += (this.aim.x - this.at.x) * k;
    this.at.y += (this.aim.y - this.at.y) * k;
    const now = `${this.at.x.toFixed(4)} ${this.at.y.toFixed(4)} ${this.pilot.mode} ${this.pilot.closing.toFixed(1)}`;
    if (now === this.shown) return;
    this.shown = now;
    this.out?.send({ do: "move", ...this.at, mode: this.pilot.mode, closing: Math.round(this.pilot.closing * 10) / 10 }, SWIPE_START);
  }

  /** The hand as she sees it: joints and bones of light over the mirror. */
  private draw(p: number[] | null) {
    const c = this.bones, g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    if (!p) return;
    const X = (i: number) => p[i * 3] * c.width, Y = (i: number) => p[i * 3 + 1] * c.height;
    const hot = this.pilot.driving;
    g.lineCap = g.lineJoin = "round";
    for (const [w, style] of [[9, hot ? "rgba(111,227,255,.25)" : "rgba(185,140,255,.2)"], [3, hot ? "#6fe3ff" : "#b98cff"]] as const) {
      g.lineWidth = w;
      g.strokeStyle = style;
      g.beginPath();
      for (const line of [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]]) line.forEach((i, n) => (n ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i))));
      g.stroke();
    }
    g.fillStyle = "#fff";
    for (let i = 0; i < 21; i++) (g.beginPath(), g.arc(X(i), Y(i), [4, 8, 12, 16, 20].includes(i) ? 4.5 : 2.6, 0, 7), g.fill());
    const r = readHand({ pts: p, size: 1 });
    if (hot && r.pinch < 0.8) (g.beginPath(), (g.lineWidth = 2), (g.strokeStyle = "#ffd27a"), g.moveTo(X(4), Y(4)), g.lineTo(X(8), Y(8)), g.stroke());
  }
}

/** The real pointer, moved by the desktop app. */
class DesktopOut implements Out {
  async open() {
    const r = await desktop()!.open();
    return r.ok ? "" : r.problem || "the mouse helper didn't start";
  }
  begin() {
    return desktop()!.begin();
  }
  send(e: any, swipes: Record<SwipeTo, SwipeDoes>) {
    if (e.do === "start") return;
    desktop()!.send(e.do === "swipe" ? { do: "swipe", does: swipes[e.to as SwipeTo] } : e);
  }
  close() {
    desktop()?.close();
  }
}

const CLICKS = "a,button,input,select,textarea,label,summary,[role=button],[role=tab],[onclick],[tabindex]";
/** In a browser there is no moving the real mouse: ADA's page gets a pointer of its own. */
class PageOut implements Out {
  private dot = h("div", { class: "handdot", "aria-hidden": "true", hidden: true }, h("i"));
  private x = innerWidth / 2;
  private y = innerHeight / 2;
  private over: Element | null = null;
  private pressed: Element | null = null;
  private last = { at: 0, el: null as Element | null };
  private real = (e: PointerEvent) => {
    if (e.isTrusted) (this.x = e.clientX), (this.y = e.clientY);
  };
  constructor(private hooks: HandHooks) {}
  async open() {
    document.body.append(this.dot);
    addEventListener("pointermove", this.real, true);
    return "";
  }
  async begin() {
    return { x: this.x / innerWidth, y: this.y / innerHeight, ratio: innerWidth / innerHeight };
  }
  private fire(el: Element | null, name: string, o: MouseEventInit = {}) {
    const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: this.x, clientY: this.y, ...o };
    el?.dispatchEvent(/^pointer/.test(name) ? new PointerEvent(name, { ...init, pointerId: 77, pointerType: "mouse", isPrimary: true }) : new MouseEvent(name, init));
  }
  send(e: any) {
    if (e.do === "start") return void (this.dot.hidden = false);
    if (e.do === "rest") return this.rest();
    if (e.do === "swipe") return this.hooks.swipe(e.to);
    const el = () => document.elementFromPoint(this.x, this.y);
    if (e.do === "move") {
      this.x = Math.min(innerWidth - 1, e.x * innerWidth);
      this.y = Math.min(innerHeight - 1, e.y * innerHeight);
      this.dot.style.transform = `translate(${this.x}px, ${this.y}px)`;
      this.dot.dataset.m = e.mode;
      this.dot.style.setProperty("--k", String(e.closing));
      const on = el();
      if (on !== this.over) {
        this.over?.closest(CLICKS)?.classList.remove("hand-over");
        this.fire(this.over, "pointerout"), this.fire(this.over, "mouseout");
        this.over = on;
        this.fire(on, "pointerover"), this.fire(on, "mouseover");
        on?.closest(CLICKS)?.classList.add("hand-over");
      }
      this.fire(this.pressed ?? on, "pointermove", { buttons: this.pressed ? 1 : 0 });
      this.fire(this.pressed ?? on, "mousemove", { buttons: this.pressed ? 1 : 0 });
      if (this.pressed instanceof HTMLInputElement && this.pressed.type === "range") this.slide(this.pressed);
    } else if (e.do === "down") {
      const t = (this.pressed = el());
      this.fire(t, "pointerdown", { buttons: 1 }), this.fire(t, "mousedown", { buttons: 1 });
      (t?.closest("input,textarea,select,[contenteditable],button,a") as HTMLElement | null)?.focus({ preventScroll: true });
    } else if (e.do === "up") {
      const from = this.pressed, to = el();
      this.pressed = null;
      this.fire(from, "pointerup"), this.fire(from, "mouseup");
      if (from instanceof HTMLInputElement && from.type === "range") return void from.dispatchEvent(new Event("change", { bubbles: true }));
      const t = from && to && (from === to || from.contains(to) || to.contains(from)) ? (to.contains(from) ? from : to) : null;
      if (!t) return;
      // a real click, so links, tick boxes and labels do what they do
      if (typeof (t as HTMLElement).click === "function") (t as HTMLElement).click();
      else this.fire(t, "click");
      if (this.last.el === t && Date.now() - this.last.at < 700) this.fire(t, "dblclick");
      this.last = { at: Date.now(), el: t };
    } else if (e.do === "right") this.fire(el(), "contextmenu", { button: 2 });
    else if (e.do === "scroll") {
      let n: Element | null = el();
      while (n && !(n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n = n.parentElement;
      // over a heading or a button bar: the panel it belongs to
      (n ?? el()?.closest(".drawer")?.querySelector(".body") ?? document.querySelector(".drawer.open .body"))?.scrollBy(0, e.by * innerHeight);
    }
  }
  private slide(r: HTMLInputElement) {
    const b = r.getBoundingClientRect(), lo = Number(r.min || 0), hi = Number(r.max || 100), step = Number(r.step) || 1;
    const v = lo + Math.min(1, Math.max(0, (this.x - b.left) / b.width)) * (hi - lo);
    const to = String(Math.round((lo + Math.round((v - lo) / step) * step) * 1e4) / 1e4);
    if (r.value !== to) (r.value = to), r.dispatchEvent(new Event("input", { bubbles: true }));
  }
  private rest() {
    this.dot.hidden = true;
    this.over?.closest(CLICKS)?.classList.remove("hand-over");
    this.over = this.pressed = null;
  }
  close() {
    this.rest();
    this.dot.remove();
    removeEventListener("pointermove", this.real, true);
  }
}
