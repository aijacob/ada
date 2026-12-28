/**
 * ADA's ears: speech to words on this computer, in a process of its own so nothing else waits for it.
 *
 * Voice detection: Silero VAD, a small network that knows speech from a fan, a keyboard or a door, where the old
 * loudness rule didn't. Words: NVIDIA Parakeet TDT 0.6B v3 (CC BY 4.0), which made half the mistakes of the previous
 * recogniser on accented English in ADA's own tests, and also writes 24 other European languages. Both run through
 * sherpa-onnx (Apache 2.0).
 *
 * Started by ears.ts with fork(); messages carry the sound as Float32Array.
 */
import { createRequire } from "node:module";
import { patience } from "./turns.js";

const RATE = 16000;
const WINDOW = 512;
/** windows kept from before the voice was certain (32 ms each) */
const PRE = 10;
const send = (m: unknown) => process.send?.(m as never);
const { ADA_SHERPA, ADA_EARS_MODEL, ADA_EARS_VAD, ADA_EARS_THREADS } = process.env;

let so: any;
let rec: any;
let beam = true;
/** seconds of work per second of sound, measured on this computer */
let rtf = 0;

function decode(pcm: Float32Array, hot: string): string {
  const t0 = performance.now();
  const st = beam && hot ? rec.createStream(hot) : rec.createStream();
  st.acceptWaveform({ sampleRate: RATE, samples: pcm });
  rec.decode(st);
  const text = String(rec.getResult(st).text ?? "").trim();
  const r = (performance.now() - t0) / 1000 / Math.max(0.5, pcm.length / RATE);
  rtf = rtf ? rtf * 0.8 + r * 0.2 : r;
  return text;
}

function config(method: string) {
  const d = ADA_EARS_MODEL!;
  return {
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: `${d}/encoder.int8.onnx`, decoder: `${d}/decoder.int8.onnx`, joiner: `${d}/joiner.int8.onnx` },
      modelType: "nemo_transducer",
      tokens: `${d}/tokens.txt`,
      modelingUnit: "bpe",
      bpeVocab: `${d}/bpe.vocab`,
      numThreads: Number(ADA_EARS_THREADS) || 2,
      provider: "cpu",
      debug: 0,
    },
    decodingMethod: method,
    maxActivePaths: 4,
  };
}

/** Hints cost a little accuracy on long speech and help short commands ("open", then a name): used where they pay. */
const HINT_SECONDS = 6;

/** Words from a clip, prepared the way this model hears best. */
function words(pcm: Float32Array, hot: string): string {
  let e = 0;
  for (const v of pcm) e += v * v;
  const rms = Math.sqrt(e / Math.max(1, pcm.length));
  // a quiet microphone is brought up to the loudness it was trained on
  const gain = rms > 0.0004 ? Math.min(12, 0.08 / rms) : 1;
  const x = gain > 0.7 && gain < 1.4 ? pcm : pcm.map((v) => Math.max(-1, Math.min(1, v * gain)));
  const h = x.length <= HINT_SECONDS * RATE ? hot : "";
  const text = decode(x, h);
  // now and then it answers a real clip with nothing: a slightly different cut usually fixes that
  if (text || x.length < 0.5 * RATE) return text;
  return decode(x.slice(Math.round(0.08 * RATE)), "") || decode(x.slice(0, x.length - Math.round(0.1 * RATE)), "");
}

/** One microphone being listened to. */
class Session {
  private vad: any;
  private rest = new Float32Array(0);
  private pre: Float32Array[] = [];
  private seg: { w: Float32Array; speech: boolean }[] = [];
  private len = 0;
  private active = false;
  private quiet = 0;
  private voiced = 0;
  private done: { text: string; at: number } | null = null;
  private partialAt = 0;
  private shown = "";
  /** samples heard since the session opened: the window keeps the same count, to find the clip again */
  private clock = 0;
  private from = 0;
  hot = "";
  slow = false;

  constructor(private id: number) {
    this.vad = new so.Vad({ sileroVad: { model: ADA_EARS_VAD, threshold: 0.5, minSilenceDuration: 0.2, minSpeechDuration: 0.12, maxSpeechDuration: 28, windowSize: WINDOW }, sampleRate: RATE, numThreads: 1, debug: false }, 30);
  }
  reset(clock?: number) {
    this.vad.reset?.();
    this.rest = new Float32Array(0);
    this.pre = [];
    this.clear();
    if (clock !== undefined) this.clock = clock;
  }
  private clear() {
    this.seg = [];
    this.len = this.quiet = this.voiced = this.partialAt = 0;
    this.active = false;
    this.done = null;
    this.shown = "";
  }
  /**
   * The speech, without the quiet around it: half a second of silence at either end costs this model a third more
   * mistakes (measured: 15.9% wrong words without, 23.4% with). Long pauses inside are shortened too.
   */
  private clip(): Float32Array {
    const last = this.seg.map((x) => x.speech).lastIndexOf(true);
    // (the detector says "speech" for 0.2 s after it ends)
    const end = Math.max(1, Math.min(this.seg.length, last + 1 - 3));
    const keep: Float32Array[] = [];
    let still = 0;
    for (const x of this.seg.slice(0, end)) {
      still = x.speech ? 0 : still + 1;
      if (keep.length > PRE && still > 9) continue;
      keep.push(x.w);
    }
    const out = new Float32Array(keep.length * WINDOW);
    keep.forEach((w, i) => out.set(w, i * WINDOW));
    return out;
  }

  push(pcm: Float32Array, last: boolean) {
    const all = new Float32Array(this.rest.length + pcm.length);
    all.set(this.rest);
    all.set(pcm, this.rest.length);
    let i = 0;
    for (; i + WINDOW <= all.length; i += WINDOW) this.step(all.slice(i, i + WINDOW));
    this.rest = all.slice(i);
    // partial words only when this is the newest sound: never fall behind to draw a caption
    if (last) this.partial();
  }

  private step(w: Float32Array) {
    this.clock += WINDOW;
    this.vad.acceptWaveform(w);
    while (!this.vad.isEmpty()) this.vad.pop();
    const speech: boolean = this.vad.isDetected();
    if (!this.active) {
      this.pre.push(w);
      // the third of a second before the detector is sure: usually the start of her name
      if (this.pre.length > PRE) this.pre.shift();
      if (!speech) return;
      this.active = true;
      this.seg = this.pre.map((x) => ({ w: x, speech: true }));
      this.pre = [];
      this.len = this.seg.length * WINDOW;
      this.from = this.clock - this.len;
      send({ type: "start", id: this.id });
      return;
    }
    this.seg.push({ w, speech });
    this.len += WINDOW;
    if (speech) {
      this.quiet = 0;
      this.voiced += WINDOW;
      this.done = null;
    } else this.quiet += WINDOW;
    // (the detector itself waits 0.2 s before it calls it quiet)
    const quiet = this.quiet ? this.quiet / RATE + 0.2 : 0;
    if (!quiet && this.len < 28 * RATE) return;
    if (quiet >= 0.32 && !this.done) this.done = { text: words(this.clip(), this.hot), at: quiet };
    if (this.len >= 28 * RATE || (this.done && quiet >= patience(this.done.text, { slow: this.slow }))) {
      const text = this.done?.text ?? words(this.clip(), this.hot);
      const seconds = this.len / RATE;
      const voiced = this.voiced / RATE;
      send({ type: "final", id: this.id, text, from: this.from, to: this.clock, seconds, voiced, rtf });
      this.clear();
      this.vad.reset?.();
    }
  }

  private partial() {
    if (!this.active || this.done || rtf > 0.35) return;
    const every = Math.max(0.45, rtf * 4 * (this.len / RATE));
    if (this.len / RATE < 0.9 || this.len - this.partialAt < every * RATE) return;
    this.partialAt = this.len;
    const text = words(this.clip(), "");
    if (text && text !== this.shown && this.active) send({ type: "interim", id: this.id, text: (this.shown = text) });
  }
}

/** A clip that arrives whole (the microphone button, a voice note): the same trimming, with a detector of its own. */
function tight(pcm: Float32Array): Float32Array {
  const vad = new so.Vad({ sileroVad: { model: ADA_EARS_VAD, threshold: 0.45, minSilenceDuration: 0.3, minSpeechDuration: 0.1, maxSpeechDuration: 28, windowSize: WINDOW }, sampleRate: RATE, numThreads: 1, debug: false }, Math.ceil(pcm.length / RATE) + 2);
  for (let i = 0; i + WINDOW <= pcm.length; i += WINDOW) vad.acceptWaveform(pcm.slice(i, i + WINDOW));
  vad.flush();
  const keep: Float32Array[] = [];
  let at = 0;
  let n = 0;
  while (!vad.isEmpty()) {
    const s = vad.front(false);
    vad.pop();
    const from = Math.max(at, s.start - 0.15 * RATE);
    const to = Math.min(pcm.length, s.start + s.samples.length + 0.05 * RATE);
    if (to <= from) continue;
    const piece = pcm.slice(from, to);
    keep.push(piece);
    n += piece.length;
    at = to;
  }
  if (!n) return pcm;
  const out = new Float32Array(n);
  let o = 0;
  for (const k of keep) out.set(k, o), (o += k.length);
  return out;
}

const sessions = new Map<number, Session>();
/** messages wait in a queue so that what's newest is known */
const queue: any[] = [];
let busy = false;

function run() {
  if (busy) return;
  busy = true;
  setImmediate(() => {
    const m = queue.shift();
    try {
      if (m) handle(m);
    } catch (e) {
      send({ type: "error", id: m.id, error: String((e as Error)?.message ?? e) });
    }
    busy = false;
    if (queue.length) run();
  });
}

function handle(m: any) {
  switch (m.type) {
    case "open": {
      const s = new Session(m.id);
      s.hot = m.hot ?? "";
      s.slow = !!m.slow;
      sessions.set(m.id, s);
      break;
    }
    case "tune": {
      const s = sessions.get(m.id);
      if (s) (s.hot = m.hot ?? s.hot), (s.slow = m.slow ?? s.slow);
      break;
    }
    case "pcm": {
      const more = queue.some((q) => q.type === "pcm" && q.id === m.id);
      sessions.get(m.id)?.push(m.pcm, !more);
      break;
    }
    case "reset":
      sessions.get(m.id)?.reset(m.clock);
      break;
    case "close":
      sessions.delete(m.id);
      break;
    case "clip": {
      const t0 = performance.now();
      send({ type: "clip", id: m.id, text: words(tight(m.pcm), m.hot ?? ""), ms: Math.round(performance.now() - t0) });
      break;
    }
  }
}

process.on("message", (m: any) => {
  queue.push(m);
  run();
});
process.on("disconnect", () => process.exit(0));

try {
  so = createRequire(import.meta.url)(ADA_SHERPA!);
  const t0 = performance.now();
  try {
    rec = new so.OfflineRecognizer(config("modified_beam_search"));
  } catch {
    beam = false;
    rec = new so.OfflineRecognizer(config("greedy_search"));
  }
  // the first run is slow while the runtime settles in: do it on silence, not on someone's first words
  decode(new Float32Array(RATE), "");
  rtf = 0;
  send({ type: "ready", ms: Math.round(performance.now() - t0), beam });
} catch (e) {
  send({ type: "failed", error: String((e as Error)?.message ?? e).split("\n")[0] });
  setTimeout(() => process.exit(1), 50);
}
