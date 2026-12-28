import type { Track } from "../ada/speech";
/** The natural in-window voice: talks to the Kokoro worker. */

export const KOKORO_VOICES: [string, string][] = [
  ["af_heart", "Heart (US, warm)"],
  ["af_bella", "Bella (US, bright)"],
  ["af_nicole", "Nicole (US, soft)"],
  ["af_sarah", "Sarah (US)"],
  ["af_sky", "Sky (US)"],
  ["af_nova", "Nova (US)"],
  ["af_aoede", "Aoede (US)"],
  ["af_kore", "Kore (US)"],
  ["af_jessica", "Jessica (US)"],
  ["af_river", "River (US)"],
  ["af_alloy", "Alloy (US)"],
  ["am_michael", "Michael (US)"],
  ["am_adam", "Adam (US)"],
  ["am_fenrir", "Fenrir (US)"],
  ["am_puck", "Puck (US)"],
  ["am_echo", "Echo (US)"],
  ["am_eric", "Eric (US)"],
  ["am_liam", "Liam (US)"],
  ["am_onyx", "Onyx (US, deep)"],
  ["bf_emma", "Emma (UK)"],
  ["bf_isabella", "Isabella (UK)"],
  ["bf_alice", "Alice (UK)"],
  ["bf_lily", "Lily (UK)"],
  ["bm_george", "George (UK)"],
  ["bm_lewis", "Lewis (UK)"],
  ["bm_daniel", "Daniel (UK)"],
  ["bm_fable", "Fable (UK)"],
];

type Pending = { ok: (v: { pcm: Float32Array; rate: number; track?: Track | null } | null) => void };

class Kokoro {
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private seq = 0;
  state: "idle" | "loading" | "ready" | "failed" = "idle";
  error = "";
  onState: (s: Kokoro["state"]) => void = () => {};

  load() {
    if (this.state === "loading" || this.state === "ready") return;
    try {
      this.worker ??= new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
    } catch (e) {
      this.set("failed", (e as Error).message);
      return;
    }
    this.worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.type === "ready") this.set("ready");
      else if (m.type === "failed") this.set("failed", m.error);
      else if (m.type === "audio") {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        p?.ok(m.error ? null : { pcm: m.pcm, rate: m.rate, track: m.track });
      }
    };
    this.worker.onerror = () => this.set("failed", "the voice worker stopped");
    this.set("loading");
    this.worker.postMessage({ type: "load" });
  }

  private set(s: Kokoro["state"], error = "") {
    this.state = s;
    this.error = error;
    if (s === "failed") for (const p of this.pending.values()) p.ok(null);
    if (s === "failed") this.pending.clear();
    this.onState(s);
  }

  /** Load the voice and wait until it's ready (or has failed). */
  ready(timeoutMs = 120_000): Promise<boolean> {
    if (this.state === "ready") return Promise.resolve(true);
    this.load();
    return new Promise((ok) => {
      const t0 = Date.now();
      const tick = () => {
        if (this.state === "ready") return ok(true);
        if (this.state === "failed" || Date.now() - t0 > timeoutMs) return ok(false);
        setTimeout(tick, 200);
      };
      tick();
    });
  }

  /** Synthesize one sentence; null if the voice isn't ready (the caller falls back). */
  speak(text: string, voice: string, speed: number): Promise<{ pcm: Float32Array; rate: number; track?: Track | null } | null> {
    if (this.state !== "ready" || !this.worker) {
      this.load();
      return Promise.resolve(null);
    }
    const id = ++this.seq;
    return new Promise((ok) => {
      this.pending.set(id, { ok });
      this.worker!.postMessage({ type: "speak", id, text, voice: voice || "af_heart", speed: Math.max(0.6, Math.min(1.6, speed || 1)) });
    });
  }
}

export const kokoro = new Kokoro();
