import { Attention, EXPRESSIONS, ExpressionReader, GESTURES, GestureReader, type Expression, type Gesture, type GestureAction, type SeenFrame, type Watch } from "../../../src/sight";
import { h, icon, store } from "./dom";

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
  map: Object.fromEntries(GESTURES.map((g) => [g.id, g.does])) as Record<Gesture, GestureAction>,
};

export interface CameraHooks {
  watch(w: Watch | null): void;
  gesture(g: Gesture): void;
  expression(e: Expression): void;
  /** on, off or failed: buttons and panels redraw */
  changed(): void;
  openPanel(): void;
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

  private word = h("span", { class: "cam-word" });
  private done = h("div", { class: "cam-done", "aria-live": "polite" });
  private dot = h("i", { class: "cam-hand" });
  private ring = h("div", { class: "cam-ring", hidden: true });
  private view = h("div", { class: "cam-view" }, this.video, this.dot, this.ring, this.done);
  /** the sign that the camera is on, with a small mirror picture and the way to turn it off */
  readonly el = h(
    "aside",
    { class: "cam", hidden: true, "aria-label": "ADA's camera is on" },
    this.view,
    h("footer", null, h("b", { class: "cam-live" }), this.word, h("button", { class: "ib", type: "button", "aria-label": "Camera settings", onclick: () => this.hooks.openPanel() }, icon("settings")), h("button", { class: "ib", type: "button", "aria-label": "Turn the camera off", onclick: () => void this.off() }, icon("close"))),
  );

  constructor(private hooks: CameraHooks) {
    const s = store.get<Partial<CameraSettings>>("camera", {});
    this.settings = { ...DEFAULTS, ...s, map: { ...DEFAULTS.map, ...(s.map ?? {}) } };
    this.video.muted = true;
    // nobody can see the window: the camera (and its light) goes off until it's back
    document.addEventListener("visibilitychange", () => this.visible(!document.hidden));
  }

  /** The window was hidden or shown (the desktop app says so itself). */
  visible(on: boolean) {
    if (!on && (this.state === "on" || this.state === "starting")) {
      this.halt();
      this.set("paused");
    } else if (on && this.state === "paused") void this.begin();
  }

  save(patch: Partial<CameraSettings>) {
    Object.assign(this.settings, patch);
    store.set("camera", this.settings);
    this.show();
    if (!this.settings.follow) this.hooks.watch(null);
    if (!this.settings.expressions) (this.expression = "neutral"), this.faces.reset();
    if ("device" in patch && this.state === "on") (this.halt(), void this.begin());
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
    this.halt();
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.set("off");
  }

  private set(s: Camera["state"]) {
    this.state = s;
    this.show();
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
      const ask = (device?: string) => navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 30 }, ...(device ? { deviceId: { exact: device } } : { facingMode: "user" }) } });
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("this browser can't use a camera here");
      const stream = await ask(d || undefined).catch((e) => (d && e.name === "OverconstrainedError" ? ask() : Promise.reject(e))); // that camera was unplugged
      if (run !== this.run) return stream.getTracks().forEach((t) => t.stop()), false;
      this.stream = stream;
      this.video.srcObject = stream;
      stream.getVideoTracks()[0].addEventListener("ended", () => this.stream === stream && this.fail("The camera was unplugged or taken by another app."));
      await this.video.play();
      await (this.ready ??= this.openWorker());
      if (run !== this.run) return false;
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
        const scale = Math.min(1, 480 / (this.video.videoWidth || 480));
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

    const w = this.attention.update(f);
    this.seen = w?.what ?? null;
    if (this.settings.follow) this.hooks.watch(w && { ...w });

    if (this.settings.gestures) {
      const g = this.gestures.update(f);
      const p = this.gestures.progress;
      this.ring.hidden = !p || this.settings.map[p.id] === "none";
      if (p) this.ring.style.setProperty("--done", String(p.done));
      if (g) this.hooks.gesture(g);
    } else this.ring.hidden = true;

    if (f.face) this.faceGoneAt = 0;
    else if (!this.faceGoneAt) this.faceGoneAt = f.at;
    else if (f.at - this.faceGoneAt > 4000 && this.expression !== "neutral") (this.faces.reset(), (this.expression = "neutral"));
    if (this.settings.expressions) {
      const e = this.faces.update(f);
      if (e) this.hooks.expression((this.expression = e));
    }

    const hand = f.hands?.slice().sort((a, b) => b.size - a.size)[0];
    this.dot.classList.toggle("on", !!hand && w?.what === "hand");
    if (hand) for (const el of [this.dot, this.ring]) (el.style.left = `${hand.x * 100}%`), (el.style.top = `${hand.y * 100}%`);
    const following = this.settings.follow ? { hand: "following your hand", face: "watching you", body: "watching you" } : { hand: "sees your hand", face: "sees you", body: "sees you" };
    const text = !w ? "nobody in view" : this.expression !== "neutral" && w.what === "face" ? this.expression : following[w.what];
    if (this.word.textContent !== text) this.word.textContent = text;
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

function why(e: Error): string {
  if (e.name === "NotAllowedError" || e.name === "SecurityError") return "The camera is blocked. Allow it for ADA in your computer's privacy settings (Windows: Settings › Privacy & security › Camera), then try again.";
  if (e.name === "NotFoundError" || e.name === "DevicesNotFoundError") return "I couldn't find a camera on this computer.";
  if (e.name === "NotReadableError" || e.name === "AbortError") return "Another app is using the camera. Close it there and try again.";
  return `The camera didn't start: ${e.message}`;
}
