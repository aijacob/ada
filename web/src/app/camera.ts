import { Attention, EXPRESSIONS, ExpressionReader, GESTURES, GestureReader, type Expression, type Gesture, type GestureAction, type SeenFrame, type Watch } from "../../../src/sight";
import { h, icon, store } from "./dom";
import { HAND_START, HandMouse, type HandHooks, type HandSettings } from "./handmouse";

export interface CameraSettings {
  /** turned on by the person at least once, with the explanation in front of them */
  agreed: boolean;
  on: boolean;
  follow: boolean;
  /** step to the side with you, not only turn */
  walk: boolean;
  gestures: boolean;
  expressions: boolean;
  /** add one word (smiling, frowning…) to what ADA's brain is told. Off unless chosen. */
  tellBrain: boolean;
  preview: boolean;
  device: string;
  /** which way a phone or tablet looks: at you, or away from you */
  facing: "user" | "environment";
  /** the picture closes in on you and keeps you in the middle */
  frame: boolean;
  /** the camera has a motor (pan and tilt): let it turn after you */
  turns: boolean;
  /** desktop app: stay on while ADA's window is closed, for the ADA on the desktop and for your hand */
  always: boolean;
  /** your hand as the mouse */
  hand: HandSettings;
  map: Record<Gesture, GestureAction>;
}
const DEFAULTS: CameraSettings = {
  agreed: false,
  on: false,
  follow: true,
  walk: true,
  gestures: true,
  expressions: true,
  tellBrain: false,
  preview: true,
  device: "",
  facing: "user",
  frame: true,
  turns: false,
  always: false,
  hand: HAND_START,
  map: Object.fromEntries(GESTURES.map((g) => [g.id, g.does])) as Record<Gesture, GestureAction>,
};

export interface CameraHooks {
  watch(w: Watch | null): void;
  gesture(g: Gesture): void;
  expression(e: Expression): void;
  /** on, off or failed: buttons and panels redraw */
  changed(): void;
  openPanel(): void;
  /** swipes in a browser */
  swipe: HandHooks["swipe"];
}

/**
 * ADA's camera. Off until you turn it on, with a sign on screen the whole time it is on.
 * Every picture stays in this window: it is looked at once by models running on this computer
 * and dropped. Nothing is recorded, saved or sent.
 */
export class Camera {
  settings: CameraSettings;
  /** off, starting, on, or paused while the window can't be seen */
  state: "off" | "starting" | "on" | "paused" = "off";
  error = "";
  seen: Watch["what"] | null = null;
  expression: Expression = "neutral";
  private stream: MediaStream | null = null;
  private video = h("video", { muted: true, playsinline: true, "aria-hidden": "true" }) as HTMLVideoElement;
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private attention = new Attention();
  private gestures = new GestureReader();
  private faces = new ExpressionReader();
  private timer = 0;
  private waiting = false;
  private pace = 90;
  private faceGoneAt = 0;
  private run = 0;
  private sharp = 480;
  private box = { x: 0.5, y: 0.5, zoom: 1 };
  private turn: PanTilt | null = null;
  /** your hand as the mouse */
  readonly mouse = new HandMouse({
    swipe: (to) => this.hooks.swipe(to),
    changed: () => this.hooks.changed(),
    cameraOff: () => this.off(),
  });

  private word = h("span", { class: "cam-word" });
  private done = h("div", { class: "cam-done", "aria-live": "polite" });
  private dot = h("i", { class: "cam-hand" });
  private ring = h("div", { class: "cam-ring", hidden: true });
  private view = h("div", { class: "cam-view" }, h("div", { class: "cam-zoom" }, this.video, this.mouse.bones, this.dot, this.ring), this.done);
  /** the sign that the camera is on, with a small mirror picture and the way to turn it off */
  readonly el = h(
    "aside",
    { class: "cam", hidden: true, "aria-label": "ADA's camera is on" },
    this.view,
    h("footer", null, h("b", { class: "cam-live" }), this.word, h("button", { class: "ib", type: "button", "aria-label": "Camera settings", onclick: () => this.hooks.openPanel() }, icon("settings")), h("button", { class: "ib", type: "button", "aria-label": "Turn the camera off", onclick: () => void this.off() }, icon("close"))),
  );

  constructor(private hooks: CameraHooks) {
    const s = store.get<Partial<CameraSettings>>("camera", {});
    this.settings = { ...DEFAULTS, ...s, map: { ...DEFAULTS.map, ...(s.map ?? {}) }, hand: { ...HAND_START, ...(s.hand ?? {}), swipes: { ...HAND_START.swipes, ...(s.hand?.swipes ?? {}) } } };
    this.video.muted = true;
    // nobody can see the window: the camera (and its light) goes off until it's back
    document.addEventListener("visibilitychange", () => this.visible(!document.hidden));
  }

  /** The window was hidden or shown (the desktop app says so itself). */
  visible(on: boolean) {
    this.shown = on;
    this.sign();
    if (!on && (this.state === "on" || this.state === "starting") && !this.stays) {
      this.halt();
      this.set("paused");
    } else if (on && this.state === "paused") void this.begin();
  }

  private shown = true;
  /** Allowed to go on while ADA's window is closed: only in the desktop app, and only when you said so. */
  private get stays(): boolean {
    // the camera only stays on behind a closed window while something there needs it
    const s = this.settings;
    return !!(window as any).adaDesktop?.eye && ((s.always && (s.follow || s.gestures || s.expressions)) || s.hand.on);
  }
  /** The sign on the screen while ADA's window, with the mirror in it, is away (the desktop app draws it). */
  private sign() {
    const on = this.state === "on" || this.state === "starting";
    (window as any).adaDesktop?.eye?.(!on ? "" : this.mouse.driving ? "camera on, your hand is the mouse" : this.settings.hand.on ? "camera on, point to use your hand" : this.settings.follow ? "camera on, following you" : "camera on");
  }

  /** Your hand as the mouse, on or off. Says what's wrong when it can't. */
  async hand(on: boolean): Promise<string> {
    if (!on) {
      this.save({ hand: { ...this.settings.hand, on: false } });
      this.mouse.close();
      this.worker?.postMessage({ type: "points", on: false });
      this.sign();
      return "";
    }
    if (this.state !== "on" && !(await this.on())) return this.error || "The camera didn't start.";
    const bad = await this.mouse.open();
    if (bad) return bad;
    this.save({ hand: { ...this.settings.hand, on: true } });
    this.worker?.postMessage({ type: "points", on: true });
    this.sign();
    return "";
  }

  save(patch: Partial<CameraSettings>) {
    Object.assign(this.settings, patch);
    store.set("camera", this.settings);
    this.show();
    if (!this.settings.follow) this.hooks.watch(null);
    if (!this.settings.expressions) (this.expression = "neutral"), this.faces.reset();
    if (!this.settings.frame) this.closeIn(null);
    if (("device" in patch || "facing" in patch || "turns" in patch) && this.state === "on") (this.halt(), void this.begin());
    this.hooks.changed();
  }

  /** Back on by itself after a restart, if it was on. */
  resume() {
    if (this.settings.on && this.settings.agreed) void this.begin();
  }

  async on(): Promise<boolean> {
    this.settings.agreed = true;
    this.save({ on: true });
    return this.begin();
  }

  off() {
    this.save({ on: false });
    this.mouse.close();
    this.halt();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.set("off");
  }

  private set(s: Camera["state"]) {
    this.state = s;
    this.show();
    this.sign();
    this.hooks.changed();
  }

  private show() {
    this.el.hidden = this.state === "off" || this.state === "paused";
    this.el.classList.toggle("small", !this.settings.preview);
  }

  private halt() {
    this.run++;
    clearTimeout(this.timer);
    this.waiting = false;
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.video.srcObject = null;
    this.seen = null;
    this.expression = "neutral";
    this.faces.reset();
    this.attention = new Attention();
    this.gestures = new GestureReader();
    this.turn = null;
    this.hooks.watch(null);
  }

  private async begin(): Promise<boolean> {
    if (this.state === "on" || this.state === "starting") return true;
    this.error = "";
    const run = ++this.run;
    this.set("starting");
    this.word.textContent = "starting…";
    try {
      const d = this.settings.device;
      const ask = (device?: string) => navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 30 }, ...(device ? { deviceId: { exact: device } } : { facingMode: this.settings.facing }), ...(this.settings.turns ? ({ pan: true, tilt: true } as object) : {}) } });
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("this browser can't use a camera here");
      const stream = await ask(d || undefined).catch((e) => (d && e.name === "OverconstrainedError" ? ask() : Promise.reject(e))); // that camera was unplugged
      if (run !== this.run) return stream.getTracks().forEach((t) => t.stop()), false;
      this.stream = stream;
      this.video.srcObject = stream;
      stream.getVideoTracks()[0].addEventListener("ended", () => this.stream === stream && this.fail("The camera was unplugged or taken by another app."));
      await this.video.play();
      await (this.ready ??= this.openWorker());
      if (run !== this.run) return false;
      this.turn = PanTilt.of(stream.getVideoTracks()[0]);
      if (this.settings.hand.on) {
        this.worker?.postMessage({ type: "points", on: true });
        await this.mouse.open();
      }
      this.set("on");
      this.word.textContent = "looking for you";
      this.next(run);
      return true;
    } catch (e) {
      if (run !== this.run) return false;
      this.fail(why(e as Error));
      return false;
    }
  }

  private fail(message: string) {
    this.halt();
    this.settings.on = false;
    store.set("camera", this.settings);
    this.error = message;
    this.set("off");
  }

  private openWorker(): Promise<void> {
    const w = (this.worker = new Worker(new URL("./camera.worker.ts", import.meta.url), { type: "module" }));
    return new Promise((ok, no) => {
      const failed = (m: string) => {
        this.ready = null;
        w.terminate();
        if (this.worker === w) this.worker = null;
        no(new Error(m));
      };
      w.onerror = (e) => failed(e.message || "the vision models didn't start");
      w.onmessage = (e) => {
        if (e.data.type === "ready") ok();
        else if (e.data.type === "failed") failed(e.data.error);
        else if (e.data.type === "seen") this.result(e.data.frame, e.data.ms);
      };
      w.postMessage({ type: "open" });
    });
  }

  /** One picture at a time, never faster than the computer has room for. */
  private next(run: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(async () => {
      if (run !== this.run || this.state !== "on") return;
      if (this.waiting || this.video.readyState < 2) return this.next(run);
      try {
        // a hand that is the mouse is looked at more closely
        this.sharp = this.settings.hand.on ? 640 : 480;
        const scale = Math.min(1, this.sharp / (this.video.videoWidth || 480));
        const img = await createImageBitmap(this.video, { resizeWidth: Math.round(this.video.videoWidth * scale), resizeHeight: Math.round(this.video.videoHeight * scale), resizeQuality: "low" });
        if (run !== this.run || !this.worker) return img.close();
        this.waiting = true;
        this.worker.postMessage({ type: "picture", img, at: performance.now() }, [img]);
      } catch {
        this.waiting = false;
      }
      this.next(run);
    }, this.pace);
  }

  private result(f: SeenFrame, ms: number) {
    this.waiting = false;
    if (this.state !== "on") return;
    // about a third of one processor core at most; slower still when nobody is there
    const idle = !f.face && !f.body && !f.hands?.length;
    this.pace = idle ? Math.max(220, ms * 4) : Math.min(260, Math.max(66, ms * 2));
    // while your hand is the mouse, every picture counts
    const hand0 = this.settings.hand.on;
    if (hand0) {
      const was = this.mouse.driving;
      this.mouse.see(f, this.settings.hand);
      if (f.hands?.length) this.pace = this.mouse.driving || this.mouse.pilot.begin ? 8 : 50;
      else this.pace = Math.min(this.pace, 150);
      if (was !== this.mouse.driving) (this.sign(), this.hooks.changed());
    }

    const w = this.attention.update(f);
    this.seen = w?.what ?? null;
    if (this.settings.follow) this.hooks.watch(w && { ...w });

    if (this.settings.gestures) {
      const g = this.gestures.update(f);
      const p = this.gestures.progress;
      this.ring.hidden = !p || this.settings.map[p.id] === "none" || (hand0 && p.id !== "up" && p.id !== "down");
      if (p) this.ring.style.setProperty("--done", String(p.done));
      // signs that a working hand makes by itself don't count as signs meanwhile
      if (g && (!hand0 || g === "up" || g === "down" || (!this.mouse.driving && g !== "point"))) this.hooks.gesture(g);
    } else this.ring.hidden = true;

    if (f.face) this.faceGoneAt = 0;
    else if (!this.faceGoneAt) this.faceGoneAt = f.at;
    else if (f.at - this.faceGoneAt > 4000 && this.expression !== "neutral") (this.faces.reset(), (this.expression = "neutral"));
    if (this.settings.expressions) {
      const e = this.faces.update(f);
      if (e) this.hooks.expression((this.expression = e));
    }

    const hand = f.hands?.slice().sort((a, b) => b.size - a.size)[0];
    this.dot.classList.toggle("on", !!hand && w?.what === "hand" && !hand0);
    if (this.settings.frame) this.closeIn(f);
    const you = f.face ?? f.body;
    if (you) this.turn?.toward(you.x, you.y);
    if (hand) this.lastHand = { at: performance.now(), x: hand.x, y: hand.y, size: hand.size };
    if (hand) for (const el of [this.dot, this.ring]) (el.style.left = `${hand.x * 100}%`), (el.style.top = `${hand.y * 100}%`);
    const following = this.settings.follow ? { hand: "following your hand", face: "watching you", body: "watching you" } : { hand: "sees your hand", face: "sees you", body: "sees you" };
    const text = hand0 && this.mouse.driving ? { hold: "holding", scroll: "scrolling", palm: "sweep to swipe" }[this.mouse.pilot.mode as string] ?? "your hand is the mouse" : hand0 && this.mouse.pilot.begin ? "keep pointing…" : !w ? "nobody in view" : this.expression !== "neutral" && w.what === "face" ? this.expression : following[w.what];
    if (this.word.textContent !== text) this.word.textContent = text;
  }

  /** Keep you in the middle: the mirror picture closes in on you, and a camera with a motor turns. */
  private closeIn(f: SeenFrame | null) {
    const b = this.box, t = f?.face ?? f?.body;
    const want = t && !this.settings.hand.on ? { x: t.x, y: t.y + t.size * 0.45, zoom: Math.min(2.4, Math.max(1, 0.42 / Math.max(0.08, t.size))) } : { x: 0.5, y: 0.5, zoom: 1 };
    // small shifts are left alone, so the picture doesn't swim
    const far = Math.hypot(want.x - b.x, want.y - b.y) * b.zoom > 0.07 || Math.abs(want.zoom - b.zoom) > 0.22 || !t;
    const k = f ? (far ? 0.14 : 0.02) : 1;
    b.x += (want.x - b.x) * k, b.y += (want.y - b.y) * k, b.zoom += (want.zoom - b.zoom) * k;
    const half = 0.5 / b.zoom, cx = Math.min(1 - half, Math.max(half, b.x)), cy = Math.min(1 - half, Math.max(half, b.y));
    (this.view.firstElementChild as HTMLElement).style.transform = `scale(${b.zoom.toFixed(3)}) translate(${((0.5 - cx) * 100).toFixed(2)}%, ${((0.5 - cy) * 100).toFixed(2)}%)`;
  }

  /** One picture as it is now, for "what am I holding?". It goes no further than the caller. */
  async still(): Promise<{ img: ImageBitmap; hand: { x: number; y: number; size: number } | null } | null> {
    if (this.state !== "on" || this.video.readyState < 2) return null;
    const img = await createImageBitmap(this.video);
    return { img, hand: this.lastHand && performance.now() - this.lastHand.at < 1500 ? { x: 1 - this.lastHand.x, y: this.lastHand.y, size: this.lastHand.size } : null };
  }
  private lastHand: { at: number; x: number; y: number; size: number } | null = null;

  /** For "what is this?": on, and whether something is being held up to it. */
  get showing(): "off" | "on" | "hand" {
    if (this.state !== "on") return "off";
    const l = this.lastHand;
    return l && performance.now() - l.at < 4000 && l.y < 0.88 && !this.mouse.driving ? "hand" : "on";
  }

  /** What a hand sign just did, shown on the sign for a moment. */
  flash(text: string) {
    this.el.classList.remove("did");
    void this.el.offsetWidth;
    this.el.classList.add("did");
    this.done.textContent = text;
  }

  /** One word for ADA's brain, when you allowed it and a face is in view. */
  get forBrain(): Expression | undefined {
    return this.state === "on" && this.settings.tellBrain && this.settings.expressions && this.seen && this.expression !== "neutral" && EXPRESSIONS.includes(this.expression) ? this.expression : undefined;
  }
}

/** A webcam with a motor in it (pan and tilt) turns to keep you in the middle. */
class PanTilt {
  private at = 0;
  private constructor(private track: MediaStreamTrack, private caps: any) {}
  static of(track: MediaStreamTrack): PanTilt | null {
    const caps: any = track.getCapabilities?.() ?? {};
    return caps.pan && caps.pan.max > caps.pan.min ? new PanTilt(track, caps) : null;
  }
  toward(x: number, y: number) {
    const now = performance.now();
    if (now - this.at < 350 || (Math.abs(x - 0.5) < 0.12 && Math.abs(y - 0.42) < 0.16)) return;
    this.at = now;
    const s: any = this.track.getSettings();
    const step = (k: "pan" | "tilt", by: number) => {
      const c = this.caps[k];
      if (!c || typeof s[k] !== "number") return {};
      const v = s[k] + by * (c.max - c.min) * 0.05, q = c.step || 1;
      return { [k]: Math.min(c.max, Math.max(c.min, Math.round(v / q) * q)) };
    };
    // x is as in a mirror: you to the right of it are to the camera's left
    void this.track.applyConstraints({ advanced: [{ ...step("pan", x > 0.5 ? -1 : 1), ...(Math.abs(y - 0.42) > 0.16 ? step("tilt", y > 0.42 ? -1 : 1) : {}) } as any] }).catch(() => {});
  }
}

function why(e: Error): string {
  if (e.name === "NotAllowedError" || e.name === "SecurityError") return "The camera is blocked. Allow it for ADA in your computer's privacy settings (Windows: Settings › Privacy & security › Camera), then try again.";
  if (e.name === "NotFoundError" || e.name === "DevicesNotFoundError") return "I couldn't find a camera on this computer.";
  if (e.name === "NotReadableError" || e.name === "AbortError") return "Another app is using the camera. Close it there and try again.";
  return `The camera didn't start: ${e.message}`;
}
