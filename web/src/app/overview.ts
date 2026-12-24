import { api } from "./api";
import { h } from "./dom";

/** The quiet corner: the time, your weather and what's next. Nothing here is guessed or tracked. */
export class Overview {
  private time = h("time", { class: "ov-time" });
  private date = h("div", { class: "ov-date" });
  private weather = h("button", { class: "ov-line", type: "button", hidden: true });
  private next = h("button", { class: "ov-line", type: "button", hidden: true });
  readonly el = h("section", { class: "overview", "aria-label": "Overview" }, this.time, this.date, this.weather, this.next);
  private on = false;
  private timers: number[] = [];

  constructor(private hooks: { openLook: () => void; openTasks: () => void }) {
    this.next.addEventListener("click", () => hooks.openTasks());
    this.weather.addEventListener("click", () => hooks.openLook());
  }

  show(on: boolean) {
    this.el.classList.toggle("on", on);
    if (on === this.on) return;
    this.on = on;
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (!on) return;
    this.tick();
    void this.refresh();
    this.timers = [window.setInterval(() => this.tick(), 5000), window.setInterval(() => document.hidden || void this.refresh(), 5 * 60_000)];
  }

  private tick() {
    const d = new Date();
    this.time.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    this.date.textContent = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  }

  /** The weather and the next reminder, read again (also after either changes). */
  async refresh() {
    if (!this.on) return;
    try {
      const { city, weather: w, error } = await api.get("weather");
      this.weather.hidden = !!error;
      this.weather.textContent = w ? `${w.now.temp}° ${w.now.text} · ${w.place}` : "Set your city for the weather";
      this.weather.classList.toggle("ask", !city);
      this.weather.title = w ? `Feels like ${w.now.feels}°. Today ${w.today.low}° to ${w.today.high}°, tomorrow ${w.tomorrow.text}, ${w.tomorrow.low}° to ${w.tomorrow.high}°.` : "Look › Overview";
    } catch {
      this.weather.hidden = true;
    }
    try {
      const { tasks } = await api.get("automation");
      const now = Date.now();
      const t = (tasks as any[]).filter((x) => x.enabled && x.nextRun > now && x.nextRun < now + 24 * 3600_000).sort((a, b) => a.nextRun - b.nextRun)[0];
      this.next.hidden = !t;
      if (t) this.next.textContent = `${new Date(t.nextRun).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${t.name}`;
    } catch {
      this.next.hidden = true;
    }
  }
}

/**
 * The voice line above the talk bar: bars that follow your microphone while ADA listens and her
 * own voice while she speaks, with a word for what she's doing. It rests when nothing is heard.
 */
export class VoiceLine {
  private canvas = h("canvas", { width: 340, height: 44 });
  private word = h("span");
  readonly el = h("div", { class: "voiceline", "aria-hidden": "true" }, this.canvas, this.word);
  private bars = new Float32Array(29);
  private goal = new Float32Array(29);
  private env = 0;
  private timer = 0;
  private state = "";

  constructor(private read: () => { state: "idle" | "listening" | "thinking" | "talking"; level: number }) {}

  start() {
    if (this.timer) return;
    let still = 0,
      turn = 0;
    this.timer = window.setInterval(() => {
      // without a graphics card each redraw of the bars repaints the window: a few a second are enough
      if (document.body.classList.contains("no-gpu") && turn++ % 5) return;
      if (document.hidden || document.body.classList.contains("compact")) return;
      const { state, level } = this.read();
      if (state !== this.state) {
        this.state = state;
        this.el.dataset.state = state;
        this.word.textContent = { idle: "", listening: "listening", thinking: "thinking", talking: "speaking" }[state];
        still = 0;
      }
      this.env += (Math.min(1, level) - this.env) * (level > this.env ? 0.6 : 0.25);
      const quiet = this.env < 0.02 && state !== "thinking";
      // flat and drawn: nothing to do until someone speaks
      if (quiet && ++still > 14) return;
      if (!quiet) still = 0;
      this.draw(state);
    }, 45);
  }

  private draw(state: string) {
    const g = this.canvas.getContext("2d");
    if (!g) return;
    const n = this.bars.length,
      W = this.canvas.width,
      H = this.canvas.height,
      t = performance.now() / 1000;
    g.clearRect(0, 0, W, H);
    g.fillStyle = getComputedStyle(this.el).color;
    for (let i = 0; i < n; i++) {
      const mid = 1 - Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
      if (state === "thinking") this.goal[i] = 0.12 + 0.2 * Math.pow(Math.max(0, Math.sin(t * 5 - i * 0.45)), 3);
      else if (Math.random() < 0.5) this.goal[i] = this.env * (0.25 + Math.random() * 0.85) * (0.35 + 0.65 * mid);
      this.bars[i] += (this.goal[i] - this.bars[i]) * 0.45;
      const v = Math.max(3, this.bars[i] * H);
      const x = 4 + (i * (W - 12)) / (n - 1);
      g.globalAlpha = 0.35 + 0.65 * Math.min(1, this.bars[i] * 2.5);
      g.beginPath();
      g.roundRect(x, (H - v) / 2, 4, v, 2);
      g.fill();
    }
  }
}
