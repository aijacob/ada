import { fork, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { log } from "../util/misc.js";

/**
 * ADA's own ears, on this computer: gets the speech model (once, about 670 MB, checked against its published
 * checksums), keeps the listening process running, and passes sound and words between it and her window.
 * Until the model is there, the window's smaller recogniser does the work.
 */
const REPO = "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8";
const REV = "1b9656b62082e659d631466eedad15e7fa75b2e0";
export const EARS_FILES: { name: string; size: number; sha256?: string }[] = [
  { name: "tokens.txt", size: 93_939 },
  { name: "bpe.vocab", size: 117_408 },
  { name: "joiner.int8.onnx", size: 6_355_277, sha256: "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98" },
  { name: "decoder.int8.onnx", size: 11_845_274, sha256: "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5" },
  { name: "encoder.int8.onnx", size: 653_312_901, sha256: "75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f" },
];
export const EARS_SIZE = EARS_FILES.reduce((n, f) => n + f.size, 0);
/** The languages it writes. For anything else the window's Whisper does the listening. */
export const EARS_LANGS = new Set(["en", "de", "fr", "es", "it", "pt", "nl", "pl", "ru", "uk", "cs", "sk", "sl", "hr", "bg", "ro", "hu", "el", "da", "sv", "fi", "et", "lv", "lt", "mt"]);

export type EarsState = "off" | "missing" | "downloading" | "starting" | "ready" | "failed" | "unsupported";
export interface EarsStatus { state: EarsState; pct?: number; text: string }
export interface Heard { type: "start" | "interim" | "final"; text?: string; from?: number; to?: number; seconds?: number; voiced?: number; rtf?: number }

const here = dirname(fileURLToPath(import.meta.url));
const first = (list: string[]) => list.find((p) => existsSync(p)) ?? "";

/** The native library: beside the app in the desktop build, in node_modules otherwise. */
function library(): string {
  const packed = first([join(here, "..", "..", "native", "sherpa-onnx-node", "sherpa-onnx.js"), join(here, "..", "..", "..", "native", "sherpa-onnx-node", "sherpa-onnx.js")]);
  if (packed) return packed;
  try {
    return createRequire(import.meta.url).resolve("sherpa-onnx-node");
  } catch {
    return "";
  }
}

export class Ears {
  status: EarsStatus = { state: "off", text: "" };
  private child: ChildProcess | null = null;
  /** stop() was called: whatever is still on its way (a download being checked) must not start her ears afterwards */
  private stopped = false;
  private crashes = 0;
  private getting: AbortController | null = null;
  private seq = 0;
  private clips = new Map<number, { ok: (r: { text: string; ms: number }) => void; no: (e: Error) => void }>();
  private listeners = new Map<number, { on: (h: Heard) => void; hot: string; slow: boolean }>();

  constructor(private o: { dir: string; vad: string; onStatus?: (s: EarsStatus) => void; fetch?: typeof fetch; from?: string }) {}

  get ready(): boolean {
    return this.status.state === "ready";
  }
  private get dir(): string {
    return join(this.o.dir, "parakeet-tdt-0.6b-v3-int8");
  }
  private set(state: EarsState, text: string, pct?: number) {
    this.status = { state, text, ...(pct === undefined ? {} : { pct }) };
    this.o.onStatus?.(this.status);
  }
  /** Is every file here at its right size? (Contents are checked when they arrive.) */
  get installed(): boolean {
    return EARS_FILES.every((f) => {
      try {
        return statSync(join(this.dir, f.name)).size === f.size;
      } catch {
        return false;
      }
    });
  }

  /** Get ready to listen. `fetch` allows the download; without it a missing model only shows as missing. */
  async start(download: boolean): Promise<void> {
    if (this.child || this.getting) return;
    this.stopped = false;
    if (!library() || !existsSync(this.o.vad)) return this.set("unsupported", "This build can't run the better recogniser.");
    // it needs about 1.2 GB while it listens: leave small computers to the light one
    if (totalmem() < 5.5 * 1024 ** 3) return this.set("unsupported", "This computer has too little memory for the better recogniser.");
    if (!this.installed) {
      if (!download) return this.set("missing", "");
      try {
        await this.get();
      } catch (e) {
        if ((e as Error).name === "AbortError") return this.set("missing", "");
        log.warn("ears:", (e as Error).message);
        return this.set("failed", `Better hearing couldn't be downloaded: ${(e as Error).message}. The one that's built in keeps working.`);
      }
    }
    // stopped while the last file was being checked: stay off (a process started now would outlive the app)
    if (this.stopped) return;
    this.spawn();
  }

  /** Forget the download that's running. */
  cancel() {
    this.getting?.abort();
  }

  private async get() {
    const ctrl = new AbortController();
    this.getting = ctrl;
    const get = this.o.fetch ?? fetch;
    const base = this.o.from ?? `https://huggingface.co/${REPO}/resolve/${REV}`;
    mkdirSync(this.dir, { recursive: true });
    let had = 0;
    let shown = -1;
    const tell = (n: number) => {
      const pct = Math.min(99, Math.floor(((had + n) / EARS_SIZE) * 100));
      if (pct !== shown) this.set("downloading", `Getting better hearing (${Math.round((had + n) / 1e6)} of ${Math.round(EARS_SIZE / 1e6)} MB). She hears with the built-in one meanwhile.`, (shown = pct));
    };
    try {
      for (const f of EARS_FILES) {
        const file = join(this.dir, f.name);
        if (existsSync(file) && statSync(file).size === f.size) {
          had += f.size;
          continue;
        }
        const part = `${file}.part`;
        for (let tries = 1; ; tries++) {
          try {
            let at = existsSync(part) ? statSync(part).size : 0;
            if (at > f.size) rmSync(part), (at = 0);
            if (at < f.size) {
              const r = await get(`${base}/${f.name}`, { headers: at ? { range: `bytes=${at}-` } : {}, signal: ctrl.signal });
              if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
              if (at && r.status !== 206) at = 0;
              let n = at;
              tell(n);
              const body = Readable.fromWeb(r.body as never);
              body.on("data", (b: Buffer) => tell((n += b.length)));
              await pipeline(body, createWriteStream(part, { flags: at ? "a" : "w" }), { signal: ctrl.signal });
            }
            if (statSync(part).size !== f.size) throw new Error("the download was cut short");
            if (f.sha256 && (await sha(part)) !== f.sha256) {
              rmSync(part, { force: true });
              throw new Error("a file didn't match its checksum");
            }
            renameSync(part, file);
            break;
          } catch (e) {
            if (ctrl.signal.aborted) throw Object.assign(new Error("cancelled"), { name: "AbortError" });
            if (tries >= 5) throw e;
            await new Promise((r) => setTimeout(r, 2000 * tries));
          }
        }
        had += f.size;
      }
    } finally {
      this.getting = null;
    }
  }

  private spawn() {
    this.set("starting", "Waking up her ears…");
    const worker = first([join(here, "ears-worker.js"), join(here, "voice", "ears-worker.js")]);
    const lib = library();
    const child = fork(worker, [], {
      // in the desktop app this is Electron, running as plain Node
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", ADA_SHERPA: lib, ADA_EARS_MODEL: this.dir, ADA_EARS_VAD: this.o.vad, ADA_EARS_THREADS: String(Math.max(2, Math.min(6, Math.floor(cpus().length / 2)))), ...(process.platform === "darwin" ? { DYLD_LIBRARY_PATH: join(dirname(lib), "..", `sherpa-onnx-darwin-${process.arch}`) } : {}) },
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      execArgv: [],
    });
    this.child = child;
    let err = "";
    child.stderr?.on("data", (d) => (err = (err + d).slice(-2000)));
    child.on("message", (m: any) => {
      if (m.type === "ready") {
        this.crashes = 0;
        this.set("ready", "");
        log.info?.(`ears ready in ${m.ms} ms${m.beam ? "" : " (without hints)"}`);
        for (const [id, l] of this.listeners) child.send({ type: "open", id, hot: l.hot, slow: l.slow });
      } else if (m.type === "failed") {
        log.warn("ears:", m.error);
        this.crashes = 99;
      } else if (m.type === "clip") {
        this.clips.get(m.id)?.ok({ text: m.text, ms: m.ms });
        this.clips.delete(m.id);
      } else if (m.type === "error") {
        this.clips.get(m.id)?.no(new Error(m.error));
        this.clips.delete(m.id);
      } else this.listeners.get(m.id)?.on(m);
    });
    child.once("exit", (code) => {
      if (this.child !== child) return;
      this.child = null;
      for (const [, c] of this.clips) c.no(new Error("the ears stopped"));
      this.clips.clear();
      if (this.status.state === "off") return;
      log.warn(`ears stopped (${code}) ${err.trim().split("\n").pop() ?? ""}`);
      if (++this.crashes > 3) return this.set("failed", "The better recogniser won't run on this computer. The built-in one does the listening.");
      this.set("starting", "");
      setTimeout(() => this.status.state === "starting" && !this.child && !this.stopped && this.spawn(), 800 * this.crashes).unref?.();
    });
    child.unref();
    (child.channel as any)?.unref?.();
    // nor may the pipe that carries its complaints keep the app from closing
    (child.stderr as any)?.unref?.();
  }

  /** One clip, as words. */
  hear(pcm: Float32Array, hot: string[] = []): Promise<{ text: string; ms: number }> {
    if (!this.ready || !this.child) return Promise.reject(new Error("her ears aren't ready"));
    const id = ++this.seq;
    return new Promise((ok, no) => {
      const t = setTimeout(() => (this.clips.delete(id), no(new Error("that took too long"))), 60_000);
      this.clips.set(id, { ok: (r) => (clearTimeout(t), ok(r)), no: (e) => (clearTimeout(t), no(e)) });
      this.child!.send({ type: "clip", id, pcm, hot: hints(hot) });
    });
  }

  /** Listen to a microphone as it goes. Returns what feeds it. */
  listen(on: (h: Heard) => void, hot: string[] = [], slow = false) {
    const id = ++this.seq;
    this.listeners.set(id, { on, hot: hints(hot), slow });
    const tell = (m: Record<string, unknown>) => this.ready && this.child?.connected && this.child.send({ id, ...m } as never);
    tell({ type: "open", hot: hints(hot), slow });
    return {
      push: (pcm: Float32Array) => void tell({ type: "pcm", pcm }),
      /** she is talking, or listening was paused: whatever was half heard is dropped */
      reset: (clock?: number) => void tell({ type: "reset", clock }),
      tune: (h: string[], s: boolean) => {
        const l = this.listeners.get(id);
        if (l) (l.hot = hints(h)), (l.slow = s);
        tell({ type: "tune", hot: hints(h), slow: s });
      },
      close: () => {
        tell({ type: "close" });
        this.listeners.delete(id);
      },
    };
  }

  stop() {
    this.stopped = true;
    this.getting?.abort();
    this.status = { state: "off", text: "" };
    this.child?.kill();
    this.child = null;
  }
  /** Take the model off the disk again. */
  remove() {
    this.stop();
    rmSync(this.dir, { recursive: true, force: true });
    this.set("missing", "");
  }
}

/** Names and words she should expect, in the form the recogniser takes: "Ada :2.0/Gautham :2.0". */
export function hints(list: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const w = raw.replace(/[^\p{L}\p{N}' .-]/gu, " ").replace(/\s+/g, " ").trim();
    if (w.length < 2 || w.length > 40 || !/^[\p{Script=Latin}\p{N}' .-]+$/u.test(w) || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    out.push(`${w} :2.0`);
    if (out.length >= 80) break;
  }
  return out.join("/");
}

function sha(path: string): Promise<string> {
  return new Promise((ok, no) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", no);
  });
}
