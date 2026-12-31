import { localModels, preferLocalModels, setupRuntime } from "./localmodels";
import { byClock, byEar, sounds, type Track } from "../ada/speech";
import { store } from "./dom";
import { kokoro } from "./kokoro";
import { alike, anyonesWord, needed, type Strictness } from "../../../src/voice/whose";
import { fixWords, type Word } from "../../../src/voice/words";
import { delivery, sayItRight, type Manner } from "../../../src/voice/delivery";
import { noSounds, performed } from "../../../src/voice/sounds";

/**
 * Voice in and out.
 * Speaking: sentences stream in and are spoken one by one with the character's
 * voice (browser, or OpenAI / ElevenLabs through the server). The loudness of
 * the voice drives the figure's glow and lips.
 * Listening: the browser's speech recognition, Whisper on a server (Groq or
 * OpenAI), or Whisper running in this window. With hands-free on, ADA listens
 * continuously and stops talking when you start.
 */

export interface VoiceSpec {
  engine: "kokoro" | "lively" | "browser" | "openai" | "elevenlabs";
  voice: string;
  /** Browser voice used while the natural voice loads, or if it can't run here. */
  fallback?: string;
  rate: number;
  pitch: number;
  /** how she paces what she says */
  manner?: Manner;
}

/** The natural voice nearest to each of the living ones, for while that one isn't there. */
const NEAREST: Record<string, string> = { grace: "af_heart", emma: "bf_emma", archer: "bm_george", miles: "am_michael" };

type Level = (characterId: string, level: number) => void;

interface Item {
  characterId: string;
  text: string;
  /** the text as she says it aloud ("AED 250" as "250 dirhams") */
  spoken: string;
  /** quiet after it, in milliseconds */
  pause: number;
  spec: VoiceSpec;
  audio?: Promise<AudioBuffer | null>;
  /** the mouth shapes for it, once worked out */
  mouth?: Promise<Track | null>;
}

export class Speaker {
  private q: Item[] = [];
  private playing: Item | null = null;
  private ctx?: AudioContext;
  private source?: AudioBufferSourceNode;
  private analyser?: AnalyserNode;
  private raf = 0;
  private boundaryAt = 0;
  muted = store.get("muted", false);
  /** How loud ADA speaks: 0.5 to 2 (1 is normal). Above 1, a limiter keeps it from crackling. */
  loudness = 1;
  /** ADA's language ("en", "de", "ar"). The natural voice speaks English only; other languages use a system voice. */
  lang = "en";
  /** a hard moment (someone is opening up): she speaks slower and leaves more room */
  gentle = false;
  private breath = 0;
  onLevel: Level = () => {};
  onStart: (id: string) => void = () => {};
  onEnd: (id: string) => void = () => {};
  /** The mouth shapes of what she is saying now, and the voice's own clock (seconds since it began). */
  onMouth: (id: string, track: Track, text: string, clock: () => number) => void = () => {};
  /** the natural voice says exactly when each sound falls */
  private exact = new WeakMap<AudioBuffer, Track>();
  /** the living voice, the one that laughs and sighs, is here and awake (src/voice/lively.ts) */
  living = false;
  private asked = new Set<AbortController>();
  /** anyone watching her lips? otherwise nothing is worked out */
  wantMouth: () => boolean = () => false;
  onIdle: () => void = () => {};

  unlock() {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    if ("speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  }

  get busy() {
    return !!this.playing || this.q.length > 0;
  }
  /** how long she has been quiet, in milliseconds (0 while she speaks) */
  private quietAt = -1e9;
  get quietFor() {
    return this.busy ? 0 : performance.now() - this.quietAt;
  }
  /** what she is saying, and just said: to tell her own voice in the microphone from yours */
  private said: string[] = [];
  get saying(): string {
    return this.said.join(" ");
  }

  say(characterId: string, text: string, spec: VoiceSpec) {
    const alive = spec.engine === "lively" && this.living && this.lang === "en";
    // laughs and sighs are for the voice that can: the others leave them out
    const heard = alive ? performed(text) : "", clean = noSounds(text);
    if (alive ? !heard : !clean || /^[.…\s]+$/.test(clean)) return;
    if (spec.engine === "lively" && !alive) spec = { ...spec, engine: "kokoro", voice: NEAREST[spec.voice] ?? "af_heart" };
    // read the way a person would say it, at this character's own pace
    const spoken = alive ? sayItRight(heard) || heard : this.lang === "en" ? sayItRight(clean) || clean : clean;
    const d = delivery(spoken, spec.manner ?? "warm", { gentle: this.gentle });
    spec = { ...spec, rate: Math.max(0.6, Math.min(1.6, spec.rate * d.rate)) };
    const item: Item = { characterId, text: clean, spoken, pause: d.pause, spec };
    if (spec.engine === "kokoro" && this.lang !== "en") item.spec = { ...spec, engine: "browser" };
    if (alive && !this.muted) item.audio = this.livingAudio(spoken, spec);
    else if (item.spec.engine === "kokoro" && !this.muted) item.audio = this.naturalAudio(spoken, spec);
    else if (item.spec.engine !== "browser" && !this.muted) item.audio = this.fetchAudio(characterId, clean);
    // every sound of the sentence is found in the audio while the one before it is still playing
    if (this.wantMouth()) {
      const words = sounds(spoken, this.lang);
      item.mouth = item.audio ? item.audio.then(async (b) => this.exact.get(b!) ?? (b ? byEar(await words, b.getChannelData(0), b.sampleRate) : byClock(await words))).catch(() => null) : words.then((s) => byClock(s)).catch(() => null);
    }
    this.q.push(item);
    if (!this.playing && !this.breath) void this.next();
  }

  stop() {
    this.q = [];
    for (const a of this.asked) a.abort();
    this.asked.clear();
    clearTimeout(this.breath);
    this.breath = 0;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    try {
      this.source?.stop();
    } catch {
      /* already stopped */
    }
    if (this.playing) this.finish(this.playing);
  }

  /** The in-window natural voice. Until it has loaded, the browser voice speaks instead. */
  private async naturalAudio(text: string, spec: VoiceSpec): Promise<AudioBuffer | null> {
    const out = await kokoro.speak(text, spec.voice, spec.rate);
    if (!out) return null;
    this.ctx ??= new AudioContext();
    const buf = this.ctx.createBuffer(1, out.pcm.length, out.rate);
    buf.copyToChannel(out.pcm as Float32Array<ArrayBuffer>, 0);
    if (out.track) this.exact.set(buf, out.track);
    return buf;
  }

  /** The living voice, spoken by ADA's own process beside the window. If it fails, the natural one says it. */
  private async livingAudio(text: string, spec: VoiceSpec): Promise<AudioBuffer | null> {
    const ctrl = new AbortController();
    this.asked.add(ctrl);
    try {
      const res = await fetch("/api/lively/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, voice: spec.voice }), signal: ctrl.signal });
      if (!res.ok) throw new Error(String(res.status));
      const pcm = new Float32Array(await res.arrayBuffer());
      if (!pcm.length) throw new Error("nothing");
      this.ctx ??= new AudioContext();
      const buf = this.ctx.createBuffer(1, pcm.length, 24000);
      buf.copyToChannel(pcm, 0);
      return buf;
    } catch {
      if (ctrl.signal.aborted) return null;
      return this.naturalAudio(noSounds(text), { ...spec, voice: NEAREST[spec.voice] ?? "af_heart" });
    } finally {
      this.asked.delete(ctrl);
    }
  }

  private async fetchAudio(characterId: string, text: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ characterId, text }) });
      if (!res.ok) return null;
      this.ctx ??= new AudioContext();
      return await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  private finish(item: Item) {
    if (this.playing !== item) return;
    cancelAnimationFrame(this.raf);
    this.onLevel(item.characterId, 0);
    this.playing = null;
    this.onEnd(item.characterId);
    // a breath between sentences, as long as this one asks for
    if (this.q.length) {
      clearTimeout(this.breath);
      this.breath = window.setTimeout(() => {
        this.breath = 0;
        if (!this.playing) void this.next();
      }, this.muted ? 0 : item.pause);
    } else {
      this.quietAt = performance.now();
      this.onIdle();
    }
  }

  private async next() {
    const item = this.q.shift();
    if (!item) return;
    this.playing = item;
    this.said = [...this.said.slice(-2), item.text];
    this.onStart(item.characterId);
    if (this.muted) {
      // still animate the lips so a muted ADA reads naturally
      this.simulate(item, item.text.length * 55);
      return;
    }
    const buf = item.audio ? await item.audio : null;
    if (this.playing !== item) return;
    if (buf && this.ctx) return this.playBuffer(item, buf);
    this.speakBrowser(item);
  }

  private playBuffer(item: Item, buf: AudioBuffer) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    const gain = ctx.createGain();
    gain.gain.value = this.loudness;
    if (this.loudness > 1) {
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -6;
      limit.ratio.value = 12;
      src.connect(an).connect(gain).connect(limit).connect(ctx.destination);
    } else src.connect(an).connect(gain).connect(ctx.destination);
    this.source = src;
    this.analyser = an;
    const data = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += ((v - 128) / 128) ** 2;
      this.onLevel(item.characterId, Math.min(1, Math.sqrt(sum / data.length) * 5));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
    src.onended = () => this.finish(item);
    src.start();
    const t0 = ctx.currentTime, late = Math.min(0.25, (ctx as any).outputLatency || ctx.baseLatency || 0);
    this.mouthFor(item, () => ctx.currentTime - t0 - late);
  }

  private pickVoice(spec: VoiceSpec): SpeechSynthesisVoice | undefined {
    const voices = speechSynthesis.getVoices();
    // another language: the best system voice for it
    if (this.lang !== "en") {
      const inLang = voices.filter((v) => v.lang.toLowerCase().startsWith(this.lang));
      if (inLang.length) return inLang.find((v) => /natural|neural|online/i.test(v.name)) ?? inLang.find((v) => v.default) ?? inLang[0];
    }
    const names = spec.engine === "kokoro" || spec.engine === "lively" ? spec.fallback || (/^.m_|^(?:archer|miles)$/.test(spec.voice) ? "Guy|Daniel|Male" : "Aria|Jenny|Samantha|Female") : spec.voice;
    const wants = names.split("|").map((s) => s.trim().toLowerCase()).filter(Boolean);
    for (const w of wants) {
      const v = voices.find((v) => v.name.toLowerCase().includes(w) && v.lang.startsWith("en")) ?? voices.find((v) => v.name.toLowerCase().includes(w));
      if (v) return v;
    }
    return voices.find((v) => v.lang.startsWith("en") && v.default) ?? voices.find((v) => v.lang.startsWith("en"));
  }

  private speakBrowser(item: Item) {
    if (!("speechSynthesis" in window)) return this.simulate(item, item.text.length * 60);
    const u = new SpeechSynthesisUtterance(noSounds(item.spoken));
    const v = this.pickVoice(item.spec);
    if (v) u.voice = v;
    u.rate = item.spec.rate;
    u.pitch = item.spec.pitch;
    u.volume = Math.min(1, this.loudness);
    // a system voice can't be listened to, but it says when each word begins: the mouth keeps step with that
    let began = performance.now(), ahead = 0, track: Track | null = null;
    const clock = () => (performance.now() - began) / 1000 + ahead;
    this.mouthFor(item, clock, (t) => (track = t));
    u.onstart = () => (began = performance.now());
    u.onboundary = (e) => {
      this.boundaryAt = performance.now();
      if (!track || (e.name && e.name !== "word")) return;
      const word = (item.spoken.slice(0, e.charIndex).match(/\S+/g) ?? []).length, i = track.word.findIndex((w) => w >= word);
      if (i >= 0) ahead += track.at[i] - clock();
    };
    u.onend = () => this.finish(item);
    u.onerror = () => this.finish(item);
    const start = performance.now();
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      const sinceWord = (performance.now() - this.boundaryAt) / 1000;
      const syl = 0.5 + 0.5 * Math.abs(Math.sin(t * 15.5)) * (0.6 + 0.4 * Math.sin(t * 3.1));
      this.onLevel(item.characterId, Math.min(1, 0.25 + syl * 0.55 + Math.max(0, 0.35 - sinceWord) * 0.8));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
    speechSynthesis.speak(u);
    // Chrome sometimes drops onend for long utterances; guard with a timeout.
    setTimeout(() => this.finish(item), Math.max(4000, (item.text.length * 90) / item.spec.rate));
  }

  private mouthFor(item: Item, clock: () => number, got?: (t: Track) => void) {
    void item.mouth?.then((t) => {
      if (!t || this.playing !== item) return;
      got?.(t);
      this.onMouth(item.characterId, t, item.text, clock);
    });
  }

  private simulate(item: Item, ms: number) {
    const start = performance.now();
    this.mouthFor(item, () => (performance.now() - start) / 1000);
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      this.onLevel(item.characterId, 0.3 + 0.5 * Math.abs(Math.sin(t * 15)));
      if (performance.now() - start < ms) this.raf = requestAnimationFrame(tick);
      else this.finish(item);
    };
    tick();
  }
}

/** Splits a token stream into speakable sentences. */
export class SentenceBuffer {
  private buf = "";
  private first = true;
  constructor(private out: (sentence: string) => void) {}
  push(t: string) {
    this.buf += t;
    for (;;) {
      // the first piece can end at a comma: her voice starts while the rest is still being written
      const m = this.buf.match(this.first ? /^([\s\S]*?[.!?…](?:["')\]]*)\s+|[\s\S]*?\n+|[\s\S]{24,}?[,;:]\s+)/ : /^([\s\S]*?[.!?…](?:["')\]]*)\s+|[\s\S]*?\n+|[\s\S]{140,}?[,;:]\s+)/);
      if (!m) break;
      this.out(m[1].trim());
      this.first = false;
      this.buf = this.buf.slice(m[0].length);
    }
  }
  flush() {
    if (this.buf.trim()) this.out(this.buf.trim());
    this.buf = "";
    this.first = true;
  }
}

/* ---------------- listening ---------------- */

export type SttEngine = "auto" | "browser" | "server" | "local";

/** Her better ears: a recogniser running beside ADA on this computer (src/voice/ears.ts), reached over the live link. */
export interface EarsLink {
  ready: () => boolean;
  /** installed and waking up: no need to load the smaller ones meanwhile */
  coming: () => boolean;
  open: (slow: boolean) => void;
  close: () => void;
  sound: (pcm: Float32Array) => boolean;
  reset: (clock: number) => void;
  tune: (slow: boolean) => void;
  hear: (pcm: Float32Array) => Promise<{ text: string; ms: number }>;
}
export interface HeardEvent { what: "start" | "interim" | "final"; text?: string; from?: number; to?: number; seconds?: number; voiced?: number; rtf?: number }

export interface ListenerEvents {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onSpeechStart: () => void;
  onState: (live: boolean, busy?: boolean) => void;
  onError: (msg: string) => void;
  /** Someone else spoke while she only answers to you. */
  onOther?: (text: string) => void;
  /** You spoke over her. Return true when it was for her: the rest is dropped, and she may be hearing herself. */
  onOver?: (text: string) => boolean;
}

const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
const inElectron = /Electron\//.test(navigator.userAgent);

export class Listener {
  engine: SttEngine = store.get("stt", "auto");
  handsFree = false;
  private rec: any;
  private live = false;
  private paused = false;
  /** ends the microphone session that is running (one at a time, always) */
  private release?: () => void;
  /** which session is current: one that was stopped while still opening must not come back to life */
  private session = 0;
  private chunks: Float32Array[] = [];
  private speaking = false;
  private silentFor = 0;
  private speechFor = 0;
  /** how loud this stretch of speech has been: it has ended once the sound drops well below that */
  private segPeak = 0;
  /** the room's quiet level, learned as she listens (a headset mic is much quieter than a laptop's) */
  private floor = 0.002;
  /** "room": quieter speech counts, for talking to ADA from across the room. */
  range: "near" | "room" = "near";
  /** the last moments before speech starts, so the first word ("Ada…") isn't cut off */
  private preroll: Float32Array[] = [];
  private pausedAt = 0;
  /** what the microphone heard most recently, for Troubleshoot */
  lastLevel = 0;
  heardAt = 0;
  /** loudness within the last block of sound, a value every 16 ms, for the bars that move with your voice */
  private fine: number[] = [];
  private fineAt = 0;
  private whisper: any = null;
  private whisperLoading: Promise<any> | null = null;
  /** hearing runs in a worker (Moonshine for English, Whisper for other languages) */
  private hearing: Worker | null = null;
  private hearingFailed = false;
  private hearSeq = 0;
  private hearWaits = new Map<number, { ok: (r: { text: string; model?: string; ms?: number; voice?: number[] }) => void; no: (e: Error) => void }>();
  /** your voice (see voiceid.ts): with it set, hands-free listening answers to you and nobody else */
  me: { v: number[]; how: Strictness } | null = null;
  /** how like yours the last voice was, and what it needed to be */
  lastVoice: { score: number; need: number } | null = null;
  /** names and words to put right in what was heard */
  words: Word[] = [];
  /** how the last request was heard: which model, and how long it took */
  lastHear: { model: string; ms: number; seconds: number } | null = null;

  constructor(private ev: ListenerEvents) {}

  /** her better ears, when this computer has them */
  ears: EarsLink | null = null;
  /** people take longer pauses while they talk about themselves, or dictate */
  private slow = false;
  /** the last half minute of sound, to look back at who was speaking */
  private ring: { data: Float32Array; at: number }[] = [];
  /** samples sent to her ears since the microphone opened */
  private clock = 0;

  /** The engine actually used once "auto" is resolved. */
  resolved(serverStt: boolean): Exclude<SttEngine, "auto"> | "ears" {
    // on this computer and better than the rest: used whenever it's there, unless another one was picked by hand
    if ((this.engine === "auto" || this.engine === "local") && this.ears?.ready()) return "ears";
    if (this.engine !== "auto") return this.engine;
    if (SR && !inElectron) return "browser";
    return serverStt ? "server" : "local";
  }

  get isLive() {
    return this.live;
  }

  /** How loud the microphone is right now, 0..1 (0 while ADA herself is talking). */
  get level(): number {
    if (!this.live || this.paused || !this.fine.length) return 0;
    const i = Math.floor((performance.now() - this.fineAt) / 16);
    const rms = this.fine[i] ?? 0;
    return Math.min(1, Math.max(0, Math.pow(Math.max(0, rms - this.floor * 1.5) * 9, 0.7)));
  }

  /** Pause while ADA talks so she doesn't hear herself. */
  setPaused(p: boolean) {
    const was = this.paused;
    this.paused = p;
    this.pausedAt = p ? performance.now() : 0;
    // what was half heard while she started or stopped talking is a mix of both of you
    if (was !== p && this.captureEngine === "ears" && this.live) this.ears?.reset(this.clock);
  }

  /** Longer pauses allowed (a talk, dictation), or not. */
  setSlow(s: boolean) {
    if (s === this.slow) return;
    this.slow = s;
    if (this.live && this.captureEngine === "ears") this.ears?.tune(s);
  }

  /** Her better ears arrived or went away while she was listening: carry on with the right ones. */
  async earsChanged(serverStt: boolean) {
    if (this.ears?.ready() && this.hearing && !this.hearWaits.size && !this.me) {
      // the smaller recogniser isn't needed any more: give its memory back
      this.hearing.terminate();
      this.hearing = null;
    }
    if (!this.live || !this.handsFree) return;
    if ((this.captureEngine === "ears") === (this.resolved(serverStt) === "ears")) {
      // the helper restarted: open the microphone's stream again
      if (this.captureEngine === "ears" && this.ears?.ready()) this.ears.open(this.slow), this.ears.reset(this.clock);
      return;
    }
    this.quietly = true;
    this.stop();
    await this.start(serverStt);
    this.quietly = false;
  }
  /** no start and stop tones while the ears are swapped */
  quietly = false;

  /** What her ears made of the microphone. */
  heard(m: HeardEvent) {
    if (!this.live || this.captureEngine !== "ears" || !this.handsFree) return;
    if (m.what === "start") {
      this.heardAt = Date.now();
      if (this.paused) return;
      this.speaking = true;
      this.ev.onSpeechStart();
      this.ev.onInterim("…");
    } else if (m.what === "interim") {
      if (!this.paused && m.text) this.ev.onInterim(fixWords(m.text, this.words));
    } else void this.final(m);
  }

  private async final(m: HeardEvent) {
    this.speaking = false;
    const text = fixWords((m.text ?? "").trim(), this.words);
    this.lastHear = { model: "parakeet", ms: Math.round((m.rtf ?? 0) * (m.seconds ?? 0) * 1000), seconds: m.seconds ?? 0 };
    if (!text || (m.voiced ?? 1) < 0.12 || (nonsense(text) && !(this.slow && /^(?:m+-?h+m+|uh[- ]?huh)\b/i.test(text)))) return void (this.paused || this.ev.onInterim(""));
    if (this.paused) {
      // over her voice, only what is clearly for her counts
      this.ev.onOver?.(text);
      return;
    }
    if (this.me && !anyonesWord(text)) {
      const pcm = this.lookBack(m.from ?? 0, m.to ?? this.clock);
      if (pcm.length > 8000 && !(await this.isMe(pcm, m.voiced ?? 1))) {
        this.ev.onInterim("");
        this.ev.onOther?.(text);
        return;
      }
    }
    this.ev.onFinal(text);
  }

  /** The sound between two moments of the stream. */
  private lookBack(from: number, to: number): Float32Array {
    const parts = this.ring.filter((r) => r.at + r.data.length > from && r.at < to);
    const out = new Float32Array(parts.reduce((n, r) => n + r.data.length, 0));
    let o = 0;
    for (const r of parts) out.set(r.data, o), (o += r.data.length);
    return out;
  }

  /** Speech starts above this level: well over the room's quiet, never so high that a quiet headset can't reach it. */
  private get threshold() {
    return this.range === "room" ? Math.min(0.014, Math.max(0.0035, this.floor * 2.4)) : Math.min(0.02, Math.max(0.006, this.floor * 3));
  }

  async start(serverStt: boolean) {
    if (this.live) return;
    const eng = this.resolved(serverStt);
    const session = ++this.session;
    this.live = true;
    this.ev.onState(true);
    try {
      if (eng === "browser") this.startBrowser();
      else await this.startCapture(eng, session);
    } catch (e) {
      if (session !== this.session) return; // stopped meanwhile: not this session's news any more
      this.release?.();
      this.release = undefined;
      this.live = false;
      this.ev.onState(false);
      this.ev.onError(micProblem(e));
    }
  }

  stop() {
    this.session++;
    this.live = false;
    this.ev.onState(false);
    try {
      this.rec?.stop();
    } catch {
      /* not running */
    }
    this.rec = null;
    if (this.captureEngine === "ears" && this.handsFreeSession) this.ears?.close();
    this.handsFreeSession = false;
    this.ring = [];
    if (this.speaking && this.chunks.length) void this.endSegment();
    this.release?.();
    this.release = undefined;
    // the next session starts clean, with nothing left over from this one
    this.chunks = [];
    this.preroll = [];
    this.speaking = false;
    this.silentFor = this.speechFor = this.segPeak = 0;
  }

  private startBrowser() {
    const rec = new SR();
    rec.lang = this.speechLang || navigator.language || "en-US";
    rec.continuous = this.handsFree;
    rec.interimResults = true;
    rec.onspeechstart = () => !this.paused && this.ev.onSpeechStart();
    rec.onresult = (e: any) => {
      if (this.paused) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.ev.onFinal(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      if (interim) this.ev.onInterim(interim.trim());
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      this.ev.onError(e.error === "network" ? "browser speech needs the internet; switch to Whisper in Settings → Voice" : `speech: ${e.error}`);
    };
    rec.onend = () => {
      // an earlier recogniser finishing must not restart itself next to the current one
      if (this.rec !== rec) return;
      if (this.live && this.handsFree) {
        try {
          rec.start();
        } catch {
          /* restarting too fast */
        }
      } else {
        this.live = false;
        this.ev.onState(false);
      }
    };
    rec.start();
    this.rec = rec;
  }

  /** the running session streams to her ears */
  private handsFreeSession = false;

  private async startCapture(eng: "server" | "local" | "ears", session: number) {
    if (eng === "local") this.warm();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (session !== this.session) return stream.getTracks().forEach((t) => t.stop());
    const ctx = new AudioContext({ sampleRate: 16000 });
    // Closing the audio context is what ends a session. Disconnecting alone doesn't: the capture
    // keeps running, and its silence gets mixed into everything heard after the next start.
    this.release = () => {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close().catch(() => {});
    };
    // a page that wasn't clicked yet starts its audio suspended: nothing would ever be heard
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const pushToTalk = !this.handsFree;
    // her ears take small pieces, so a request is known to be over sooner
    const size = eng === "ears" ? 1024 : 4096;
    const frameSec = size / 16000;
    if (pushToTalk) this.speaking = true;
    else if (eng === "ears") {
      this.clock = 0;
      this.handsFreeSession = true;
      this.ears!.open(this.slow);
    }
    const onFrame = (data: Float32Array) => {
      if (!this.live || session !== this.session) return;
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      this.lastLevel = rms;
      this.fine = Array.from({ length: size / 256 }, (_, k) => {
        let e = 0;
        for (let q = k * 256; q < (k + 1) * 256; q++) e += (data[q] ?? 0) ** 2;
        return Math.sqrt(e / 256);
      });
      this.fineAt = performance.now();
      // never stay deaf: if ADA's speech didn't report that it finished, listen again after 30 s
      if (this.paused && this.pausedAt && performance.now() - this.pausedAt > 30_000) this.setPaused(false);
      if (eng === "ears" && !pushToTalk) {
        // the room's quiet level is still learned here, for the bars that move with your voice
        this.floor = rms < this.floor ? this.floor * 0.9 + rms * 0.1 : this.floor * 0.995 + Math.min(rms, this.floor * 3) * 0.005;
        // what couldn't be sent isn't counted: both ends keep the same clock
        if (!this.ears!.sound(data)) return;
        this.ring.push({ data, at: this.clock });
        this.clock += data.length;
        if (this.ring.length > 32 * 16) this.ring.shift();
        return;
      }
      if (this.paused) return;
      if (pushToTalk) {
        this.chunks.push(data);
        return;
      }
      // learn the room: drop quickly to quiet moments, rise slowly with a steady hum or fan
      if (!this.speaking) this.floor = rms < this.floor ? this.floor * 0.7 + rms * 0.3 : this.floor * 0.98 + rms * 0.02;
      else this.floor = this.floor * 0.995 + Math.min(rms, this.floor * 2) * 0.005;
      // still talking: above the room's level, and not far below how loud you were a moment ago
      // (a microphone's automatic gain can lift the room after you stop; the drop still shows)
      if (this.speaking) this.segPeak = Math.max(rms, this.segPeak * 0.9);
      const loud = this.speaking ? rms > Math.max(this.threshold * 0.6, this.segPeak * 0.1) : rms > this.threshold;
      if (loud) {
        if (!this.speaking) {
          this.speaking = true;
          this.speechFor = 0;
          this.segPeak = rms;
          // keep the half second before the voice crossed the line: that's usually her name
          this.chunks.push(...this.preroll);
          this.preroll = [];
          this.ev.onSpeechStart();
          this.ev.onInterim("…");
        }
        this.silentFor = 0;
        this.heardAt = Date.now();
      } else if (this.speaking) this.silentFor += frameSec;
      if (this.speaking) {
        this.chunks.push(data);
        this.speechFor += frameSec;
      } else {
        this.preroll.push(data);
        if (this.preroll.length > 2) this.preroll.shift();
      }
      // a pause ends the request; so does a very long stretch (a noisy room never goes quiet)
      if (this.speaking && (this.silentFor > 0.65 || this.speechFor > 15)) void this.endSegment();
    };
    this.captureEngine = eng;
    await micCapture(ctx, stream, onFrame, size);
  }
  private captureEngine: "server" | "local" | "ears" = "server";

  private async endSegment() {
    // how long the voice itself lasted (without the pause that ended it): a cough or a click is not a request
    const voiced = this.speechFor - this.silentFor;
    const handsFree = this.handsFree;
    const chunks = this.chunks.splice(0);
    this.speaking = !this.handsFree && this.live;
    this.silentFor = 0;
    this.speechFor = 0;
    const len = chunks.reduce((n, c) => n + c.length, 0);
    if (len < 16000 * 0.6 || (handsFree && voiced < 0.3)) return this.ev.onInterim("");
    const pcm = new Float32Array(len);
    let o = 0;
    for (const c of chunks) (pcm.set(c, o), (o += c.length));
    // the last request as heard, kept for checks (one clip, replaced each time)
    (globalThis as any).__adaLastClip = pcm;
    this.ev.onState(this.live, true);
    try {
      const whose = handsFree && this.me ? this.isMe(pcm, voiced) : Promise.resolve(true);
      const text = fixWords(this.captureEngine === "server" ? await this.transcribeServer(pcm) : await this.transcribeLocal(pcm), this.words);
      // someone else, or the TV: not for them to give orders (anyone may say "stop")
      if (text && !(await whose) && !anyonesWord(text)) {
        this.ev.onInterim("");
        this.ev.onOther?.(text);
        return;
      }
      // the recogniser sometimes invents things from noise: "[music]", or one word over and over
      if (text && !nonsense(text)) this.ev.onFinal(text);
      else this.ev.onInterim("");
    } catch (e) {
      this.ev.onError((e as Error).message);
    } finally {
      this.ev.onState(this.live, false);
    }
  }

  private async transcribeServer(pcm: Float32Array): Promise<string> {
    const res = await fetch("/api/stt", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav(pcm, 16000) });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || "transcription failed");
    return j.text;
  }

  /** Is this you speaking? Yes when that can't be told: a broken check must not leave her deaf. */
  private async isMe(pcm: Float32Array, seconds: number): Promise<boolean> {
    const me = this.me;
    if (!me) return true;
    try {
      const score = alike(await this.voiceOf(pcm), me.v);
      const need = needed(seconds, me.how);
      this.lastVoice = { score, need };
      return score >= need;
    } catch {
      this.lastVoice = null;
      return true;
    }
  }

  /** The numbers that describe who is speaking in a clip. They never leave this window. */
  async voiceOf(pcm: Float32Array): Promise<number[]> {
    const w = this.hearingWorker();
    if (!w) throw new Error("voices can't be told apart here");
    const id = ++this.hearSeq;
    const r = await new Promise<{ voice?: number[] }>((ok, no) => {
      this.hearWaits.set(id, { ok, no });
      const copy = pcm.slice();
      w.postMessage({ type: "voice", id, pcm: copy }, [copy.buffer]);
    });
    if (!r.voice?.length) throw new Error("no voice in that");
    return r.voice;
  }

  /** Start loading the recogniser now, so the first request isn't slow. */
  warm() {
    if (this.resolved(false) !== "local" || this.ears?.coming()) return;
    const w = this.hearingWorker();
    if (w) w.postMessage({ type: "warm", language: this.language });
    else void this.loadWhisper().catch(() => {});
  }

  /** The hearing worker, started on first use (null where workers can't run: then the page hears). */
  private hearingWorker(): Worker | null {
    if (this.hearing || this.hearingFailed) return this.hearing;
    try {
      const w = new Worker(new URL("./hearing.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type !== "heard") return;
        const wait = this.hearWaits.get(m.id);
        this.hearWaits.delete(m.id);
        if (!wait) return;
        if (m.error) wait.no(new Error(m.error));
        else wait.ok({ text: m.text, model: m.model, ms: m.ms, voice: m.voice });
      };
      w.onerror = () => {
        // the worker itself broke: hear in the page from now on, and answer whoever was waiting
        this.hearingFailed = true;
        this.hearing = null;
        for (const [, wait] of this.hearWaits) wait.no(new Error("hearing worker stopped"));
        this.hearWaits.clear();
      };
      this.hearing = w;
    } catch {
      this.hearingFailed = true;
    }
    return this.hearing;
  }

  private loadWhisper() {
    this.whisperLoading ??= (async () => {
      preferLocalModels();
      const tf: any = await import("@huggingface/transformers");
      await setupRuntime(tf.env);
      // the desktop app ships the quantised model, which runs on the CPU; otherwise use the GPU when there is one
      const local = await localModels();
      if (!local && (navigator as any).gpu) {
        try {
          this.whisper = await tf.pipeline("automatic-speech-recognition", "onnx-community/whisper-base", { device: "webgpu", dtype: "fp32" });
          return this.whisper;
        } catch {
          /* no usable graphics card: the CPU works everywhere */
        }
      }
      this.whisper = await tf.pipeline("automatic-speech-recognition", "onnx-community/whisper-base", { device: "wasm", dtype: "q8" });
      return this.whisper;
    })();
    this.whisperLoading.catch(() => (this.whisperLoading = null));
    return this.whisperLoading;
  }

  /** Spoken language for the recogniser ("english", "german", "arabic"). */
  language = "english";
  /** The same, as a BCP-47 tag for the browser's recogniser. */
  speechLang = "";

  async transcribePcm(pcm: Float32Array): Promise<string> {
    return this.transcribeLocal(pcm);
  }

  private async transcribeLocal(pcm: Float32Array): Promise<string> {
    if (this.ears?.ready() && (this.engine === "auto" || this.engine === "local")) {
      try {
        const r = await this.ears.hear(pcm);
        this.lastHear = { model: "parakeet", ms: r.ms, seconds: pcm.length / 16000 };
        return r.text;
      } catch {
        /* they stopped: the ones that come with ADA take over */
      }
    }
    const w = this.hearingWorker();
    if (w) {
      try {
        const id = ++this.hearSeq;
        const r = await new Promise<{ text: string; model?: string; ms?: number }>((ok, no) => {
          this.hearWaits.set(id, { ok, no });
          // a copy goes to the worker: the caller may still use its own
          const copy = pcm.slice();
          w.postMessage({ type: "hear", id, pcm: copy, language: this.language }, [copy.buffer]);
        });
        this.lastHear = { model: r.model ?? "", ms: r.ms ?? 0, seconds: pcm.length / 16000 };
        return r.text;
      } catch {
        if (!this.hearingFailed) throw new Error("couldn't make that out");
      }
    }
    const t0 = performance.now();
    const asr = this.whisper ?? (await this.loadWhisper());
    const out = await asr(pcm, { language: this.language, task: "transcribe", max_new_tokens: Math.min(220, Math.ceil((pcm.length / 16000) * 6) + 12) });
    this.lastHear = { model: "whisper (page)", ms: Math.round(performance.now() - t0), seconds: pcm.length / 16000 };
    return String(out?.text ?? "").trim();
  }
}

/**
 * Read the microphone in chunks of 4096 samples. On the audio thread (an AudioWorklet) when it can:
 * the older way runs on the page's own thread, and when that's busy drawing ADA or transcribing,
 * the browser drops pieces of audio and the recogniser hears nonsense.
 */
export async function micCapture(ctx: AudioContext, stream: MediaStream, onFrame: (data: Float32Array) => void, size = 4096): Promise<AudioNode> {
  const src = ctx.createMediaStreamSource(stream);
  // a silent output keeps the graph running without playing the microphone back
  const mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);
  try {
    await ctx.audioWorklet.addModule("/capture-worklet.js");
    const node = new AudioWorkletNode(ctx, "ada-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit", processorOptions: { size } });
    node.port.onmessage = (e) => onFrame(e.data as Float32Array);
    src.connect(node);
    node.connect(mute);
    return node;
  } catch {
    const proc = ctx.createScriptProcessor(size, 1, 1);
    proc.onaudioprocess = (e) => onFrame(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc);
    proc.connect(mute);
    return proc;
  }
}

/** Recognisers sometimes invent things from noise: "[music]", or one word over and over. */
function nonsense(text: string): boolean {
  return /^\[.*\]$|^\(.*\)$/.test(text) || /\b((?:[\p{L}']+[\s,]+){0,2}[\p{L}']+)\b(?:[\s,.!?-]+\1\b){3,}/iu.test(text) || /^(?:m+-?h*m*|uh[- ]?huh|h+m+|u+h+m*|u+m+|e+r+m*|a+h+|o+h+)[.,!?\s]*$/i.test(text);
}

/** Sound as 16-bit numbers, the form it travels in. */
export function int16(pcm: Float32Array): ArrayBuffer {
  const out = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = Math.max(-1, Math.min(1, pcm[i])) * 0x7fff;
  return out.buffer;
}

/** A microphone failure in words the user can act on. */
export function micProblem(e: unknown): string {
  const name = (e as any)?.name ?? "";
  const win = /Windows/.test(navigator.userAgent);
  const mac = /Mac OS X|Macintosh/.test(navigator.userAgent);
  if (name === "NotAllowedError" || name === "SecurityError") {
    (window as any).adaDesktop?.micSettings?.();
    if (win) return "Windows is blocking the microphone. In Settings › Privacy & security › Microphone, turn on “Microphone access” and “Let desktop apps access your microphone”, then try again.";
    if (mac) return "macOS is blocking the microphone. In System Settings › Privacy & Security › Microphone, turn on ADA, then try again.";
    return "The microphone is blocked. Allow it for ADA and try again.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone found. Plug one in, or pick one as the input device in your sound settings.";
  if (name === "NotReadableError" || name === "AbortError") return "Another app is holding the microphone (a call or a recorder). Close it and try again.";
  return (e as Error)?.message || "The microphone isn't available.";
}

function wav(pcm: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}
