/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * What the companion shows: answers to tap under what she said, the card with the numbers, a breath to follow, an
 * exercise said in time, and the beat for chest compressions. Everything here can also be done by voice.
 */
import { h, icon } from "../app/dom";
import { breathSense, type BreathSense } from "./breathsense";

interface Choice { label: string; say: string }
export interface CareEvent {
  characterId: string;
  open: boolean;
  safety?: boolean;
  choices?: Choice[];
  card?: { place: string; emergency: string; lines: [string, string][]; directory: string };
  beats?: { text: string; wait: number }[];
  then?: { text: string; choices?: Choice[] };
  breathe?: { name: string; in: number; hold: number; out: number; rest: number; seconds: number };
  beat?: number;
}
interface Host {
  /** say a line in her voice, with a caption */
  speak: (text: string) => void;
  busy: () => boolean;
  /** send what was tapped, as if it had been said */
  say: (text: string) => void;
  /** tell the server: an exercise was put down, or (all) whatever she was asking */
  stopped: (all: boolean) => void;
  /** her microphone rests while the breath is listened for */
  pauseListening: (p: boolean) => void;
}

const STOP = /^(?:stop|cancel|never ?mind|enough|that's enough|stop it|stop that|end|quit)$/;

export class Care {
  /** taps under the caption */
  readonly row = h("div", { class: "care-row", role: "group", "aria-label": "Answers" });
  /** the numbers, a breath or an exercise */
  readonly stage = h("div", { class: "care-stage" });
  /** the next words are for her, without her name */
  openUntil = 0;
  private run = 0;
  private ctx: AudioContext | null = null;
  private sense: BreathSense | null = null;

  constructor(private host: Host) {}

  get open(): boolean {
    return Date.now() < this.openUntil || this.running;
  }
  get running(): boolean {
    return !!this.stage.querySelector(".breath, .steps, .beat");
  }

  /** A new message from them: the old answers are no longer the answers. */
  clearRow() {
    this.row.replaceChildren();
  }

  show(e: CareEvent) {
    this.openUntil = e.open ? Date.now() + 5 * 60_000 : 0;
    this.choices(e.choices);
    if (e.card) this.card(e.card);
    if (e.breathe) void this.breathe(e.breathe, e.then);
    else if (e.beats?.length || e.beat) void this.steps(e.beats ?? [], e.then, e.beat);
  }

  /** Put down whatever is running. Returns whether there was anything. */
  stop(): boolean {
    const was = this.running;
    this.run++;
    this.sense?.stop();
    this.sense = null;
    this.host.pauseListening(false);
    this.stage.querySelectorAll(".breath, .steps, .beat").forEach((x) => x.remove());
    this.room(false);
    if (was || this.openUntil > Date.now()) this.host.stopped(!was);
    this.openUntil = 0;
    this.clearRow();
    return was;
  }
  static isStop(t: string): boolean {
    return STOP.test(t.trim().toLowerCase().replace(/[.!?]+$/, ""));
  }

  private choices(list?: Choice[]) {
    this.row.replaceChildren(
      ...(list ?? []).map((c) =>
        h("button", { class: "b care-choice", type: "button", onclick: () => {
          if (Care.isStop(c.say)) return void this.stop();
          this.clearRow();
          this.host.say(c.say);
        } }, c.label),
      ),
    );
  }

  /** The numbers, large, for as long as they're wanted. */
  private card(c: NonNullable<CareEvent["card"]>) {
    this.stage.querySelector(".numbers")?.remove();
    const digits = (s: string) => s.replace(/[^\d+]/g, "");
    const line = (label: string, number: string, strong = false) => h("a", { class: `num ${strong ? "now" : ""}`, href: `tel:${digits(number)}` }, h("b", null, number), h("span", null, label));
    const emergency = [...c.emergency.matchAll(/(\d{2,5})(?: \(([^)]+)\))?/g)].map((m) => line(m[2] ? `Emergency, ${m[2].replace(/^or \d+ for an? /, "")}` : "Emergency", m[1], true));
    const card = h(
      "section",
      { class: "numbers", "aria-label": "Help numbers" },
      h("header", null, h("h4", null, c.place ? `Help in ${c.place}` : "Help now"), h("button", { class: "ib", type: "button", title: "Close", "aria-label": "Close the numbers", onclick: () => card.remove() }, icon("close"))),
      emergency.length ? emergency : h("p", null, "Call your local emergency number."),
      c.lines.map(([l, n]) => line(l, n)),
      c.directory && h("a", { class: "dir", href: `https://${c.directory}/`, target: "_blank", rel: "noreferrer" }, `Free lines anywhere: ${c.directory}`),
    );
    this.stage.append(card);
  }

  private audio(): AudioContext {
    this.ctx ??= new AudioContext();
    void this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  /** A soft note that rises with the in-breath and falls with the out-breath, for closed eyes. */
  private tone(from: number, to: number, secs: number) {
    const c = this.audio();
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime;
    o.type = "sine";
    o.frequency.setValueAtTime(from, t);
    o.frequency.linearRampToValueAtTime(to, t + secs);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045, t + Math.min(1, secs / 3));
    g.gain.linearRampToValueAtTime(0, t + secs);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + secs + 0.05);
  }
  private click(strong: boolean) {
    const c = this.audio();
    const o = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime;
    o.type = "triangle";
    o.frequency.value = strong ? 920 : 660;
    g.gain.setValueAtTime(strong ? 0.35 : 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.08);
  }
  private wait(ms: number, id: number): Promise<boolean> {
    return new Promise((ok) => setTimeout(() => ok(id === this.run), ms));
  }
  /** until she has finished the line */
  private async quiet(id: number): Promise<boolean> {
    await this.wait(250, id);
    for (let i = 0; i < 400 && this.host.busy(); i++) if (!(await this.wait(150, id))) return false;
    return id === this.run;
  }
  /** her captions make room while something else is on */
  private room(on: boolean) {
    document.body.classList.toggle("care-on", on);
  }
  private finish(then?: CareEvent["then"]) {
    this.stage.querySelectorAll(".breath, .steps, .beat").forEach((x) => x.remove());
    this.room(false);
    this.host.pauseListening(false);
    if (!then) return;
    this.openUntil = Date.now() + 5 * 60_000;
    this.host.speak(then.text);
    this.choices(then.choices);
  }

  /** Lines said in time: an exercise, or first aid with a beat to push to. */
  private async steps(beats: { text: string; wait: number }[], then?: CareEvent["then"], bpm?: number) {
    this.stage.querySelectorAll(".breath, .steps, .beat").forEach((x) => x.remove());
    const id = ++this.run;
    const text = h("p", { "aria-live": "off" });
    const bar = h("i");
    const box = h("section", { class: `steps waiting ${bpm ? "beat" : ""}` }, bpm ? h("div", { class: "heart" }, h("b", null, "0")) : null, text, h("div", { class: "bar" }, bar), h("button", { class: "b", type: "button", onclick: () => this.stop() }, "Stop"));
    this.stage.append(box);
    if (!(await this.quiet(id))) return;
    box.classList.remove("waiting");
    this.room(true);
    this.clearRow();
    let ticking = 0;
    for (const [i, b] of beats.entries()) {
      text.textContent = b.text;
      this.host.speak(b.text);
      if (!(await this.quiet(id))) return clearInterval(ticking);
      // the beat starts once the hands are where they should be
      if (bpm && i === Math.min(1, beats.length - 1) && !ticking) {
        let n = 0;
        const count = box.querySelector(".heart b")!;
        const heart = box.querySelector<HTMLElement>(".heart")!;
        ticking = window.setInterval(() => {
          if (id !== this.run) return clearInterval(ticking);
          n = (n % 30) + 1;
          count.textContent = String(n);
          heart.classList.remove("hit");
          void heart.offsetWidth;
          heart.classList.add("hit");
          this.click(n === 1);
        }, 60_000 / bpm);
      }
      bar.style.transition = "none";
      bar.style.width = "0%";
      void bar.offsetWidth;
      bar.style.transition = `width ${b.wait}s linear`;
      bar.style.width = "100%";
      if (!(await this.wait(b.wait * 1000, id))) return clearInterval(ticking);
    }
    if (bpm) return; // the beat goes on until they stop it
    this.finish(then);
  }

  /** A circle that grows and shrinks, with a note that rises and falls. */
  private async breathe(b: NonNullable<CareEvent["breathe"]>, then?: CareEvent["then"]) {
    this.stage.querySelectorAll(".breath, .steps, .beat").forEach((x) => x.remove());
    const id = ++this.run;
    const word = h("b", null, "Ready");
    const left = h("small", null, "");
    const orb = h("div", { class: "orb" });
    const heard = h("small", { class: "heard" }, "");
    let out = 0;
    let caught = 0;
    const listen = h("button", { class: "b", type: "button", title: "She listens for your out-breath. Nothing is recorded." }, "Hear my breath") as HTMLButtonElement;
    listen.onclick = async () => {
      listen.disabled = true;
      this.host.pauseListening(true);
      try {
        const s = await breathSense();
        if (id !== this.run) return s.stop();
        this.sense = s;
        listen.remove();
        heard.textContent = "Listening for your out-breath";
      } catch {
        this.host.pauseListening(false);
        heard.textContent = "The microphone isn't available";
      }
    };
    const box = h("section", { class: "breath waiting", role: "dialog", "aria-label": b.name }, h("div", { class: "ring" }, orb, word), left, heard, h("div", { class: "row" }, listen, h("button", { class: "b", type: "button", onclick: () => this.stop() }, "Stop")));
    this.stage.append(box);
    if (!(await this.quiet(id))) return;
    box.classList.remove("waiting");
    this.room(true);
    this.clearRow();
    const end = Date.now() + b.seconds * 1000;
    const phase = async (label: string, secs: number, scale: number | null, tone?: [number, number]) => {
      if (secs <= 0) return true;
      word.textContent = label;
      if (scale !== null) {
        orb.style.transition = `transform ${secs}s cubic-bezier(.45,.05,.55,.95), opacity ${secs}s linear`;
        orb.style.transform = `scale(${scale})`;
        orb.style.opacity = scale > 0.7 ? "1" : "0.55";
      }
      if (tone) this.tone(tone[0], tone[1], secs);
      for (let s = secs; s > 0; s--) {
        const l = Math.max(0, Math.round((end - Date.now()) / 1000));
        left.textContent = l ? `${Math.floor(l / 60)}:${String(l % 60).padStart(2, "0")}` : "";
        if (label === "Out" && this.sense?.exhaling()) box.classList.add("caught");
        if (!(await this.wait(Math.min(1, s) * 1000, id))) return false;
      }
      return true;
    };
    while (Date.now() < end) {
      box.classList.remove("caught");
      if (!(await phase("In", b.in, 1, [174, 261]))) return;
      if (!(await phase("Hold", b.hold, null))) return;
      if (!(await phase("Out", b.out, 0.42, [261, 146]))) return;
      if (this.sense) {
        out++;
        if (box.classList.contains("caught") || this.sense.exhaling()) caught++;
        heard.textContent = `I heard ${caught} of ${out} long out-breaths`;
      }
      if (!(await phase("Rest", b.rest, null))) return;
    }
    this.sense?.stop();
    this.sense = null;
    this.finish(then ? { ...then, text: out >= 3 && caught >= out / 2 ? `I heard ${caught} long out-breaths. ${then.text}` : then.text } : undefined);
  }
}
