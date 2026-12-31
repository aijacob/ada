import { fork, type ChildProcess } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { log } from "../util/misc.js";
import { getFiles, haveAll, sizeOf, type ModelFile } from "./getfiles.js";
import { performed } from "./sounds.js";

/**
 * The living voice: Foton TTS 1 (Foton Labs, made from Kyutai's Pocket TTS, both CC BY 4.0), a voice that laughs,
 * sighs and gasps where it is told to. Got once, about 425 MB, from the publishers' own page, and checked; it then
 * speaks on this computer. lively-worker.ts does the speaking.
 */
const REPO = "fotonlabs/foton-tts-1";
const REV = "cf26f0240a8e8cd2fa5278b4f58feaf393144b44";
export const LIVELY_FILES: ModelFile[] = [
  { name: "model/tokenizer.json", size: 245_020, sha256: "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687" },
  { name: "voices/grace.safetensors", size: 6_981_432, sha256: "3d68ee3d4c85c733cd95e0721c7364968c02f7fe2cc68225a062c212aca2bbce" },
  { name: "voices/emma.safetensors", size: 7_571_256, sha256: "2516126c95aff5feec05eca837c11e5cc435553281ab145d32a0e37e4b3e3324" },
  { name: "voices/archer.safetensors", size: 5_556_024, sha256: "fbebfcacaf293df0ed15b3a2614201586737de098da5edbeb86a216471b95287" },
  { name: "voices/miles.safetensors", size: 6_735_672, sha256: "b224b542b7af0ab16166eea2397575b4780f791a2a47d4be99557557893d7b88" },
  { name: "model/model.safetensors", size: 397_924_862, sha256: "85fee30f7bcc3f0c4f5f57797f0e6796b815f77787b30f95f5ab2431dbe6af28" },
];
export const LIVELY_SIZE = sizeOf(LIVELY_FILES);
export const LIVELY_VOICES = ["grace", "emma", "archer", "miles"] as const;
export type LivelyState = "off" | "missing" | "downloading" | "starting" | "ready" | "failed" | "unsupported";
export interface LivelyStatus { state: LivelyState; text: string; pct?: number }

const here = dirname(fileURLToPath(import.meta.url));
const first = (list: string[]) => list.find((p) => existsSync(p)) ?? "";
/** The library that runs the model: beside the app in the desktop build, in node_modules otherwise. */
function library(): string {
  const packed = first([join(here, "..", "..", "native", "ort", "ort.cjs"), join(here, "..", "..", "..", "native", "ort", "ort.cjs")]);
  if (packed) return packed;
  try {
    return createRequire(import.meta.url).resolve("onnxruntime-node");
  } catch {
    return "";
  }
}

export class Lively {
  status: LivelyStatus = { state: "off", text: "" };
  private child: ChildProcess | null = null;
  private getting: AbortController | null = null;
  private stopped = false;
  private crashes = 0;
  private seq = 0;
  private waits = new Map<number, { ok: (r: { pcm: Float32Array; ms: number }) => void; no: (e: Error) => void }>();

  constructor(private o: { dir: string; graphs: string; onStatus?: (s: LivelyStatus) => void; fetch?: typeof fetch; from?: string }) {}

  get ready() {
    return this.status.state === "ready";
  }
  private get dir() {
    return join(this.o.dir, "foton-tts-1");
  }
  get installed() {
    return haveAll(this.dir, LIVELY_FILES);
  }
  private set(state: LivelyState, text: string, pct?: number) {
    this.status = { state, text, ...(pct === undefined ? {} : { pct }) };
    this.o.onStatus?.(this.status);
  }

  /** Get ready to speak. Without `download`, a missing model only shows as missing. */
  async start(download: boolean): Promise<void> {
    if (this.child || this.getting) return;
    this.stopped = false;
    if (!library() || !existsSync(join(this.o.graphs, "speak.onnx"))) return this.set("unsupported", "This build can't run the living voice.");
    if (totalmem() < 5.5 * 1024 ** 3) return this.set("unsupported", "This computer has too little memory for the living voice.");
    if (!this.installed) {
      if (!download) return this.set("missing", "");
      const ctrl = (this.getting = new AbortController());
      let shown = -1;
      try {
        await getFiles({
          files: LIVELY_FILES, dir: this.dir, base: this.o.from ?? `https://huggingface.co/${REPO}/resolve/${REV}`, signal: ctrl.signal, fetch: this.o.fetch,
          tell: (n) => {
            const pct = Math.min(99, Math.floor((n / LIVELY_SIZE) * 100));
            if (pct !== shown) this.set("downloading", `Getting the living voice (${Math.round(n / 1e6)} of ${Math.round(LIVELY_SIZE / 1e6)} MB). She speaks with the one she has meanwhile.`, (shown = pct));
          },
        });
      } catch (e) {
        if ((e as Error).name === "AbortError") return this.set("missing", "");
        log.warn("living voice:", (e as Error).message);
        return this.set("failed", `The living voice couldn't be downloaded: ${(e as Error).message}. She keeps the voice she has.`);
      } finally {
        this.getting = null;
      }
    }
    if (this.stopped) return;
    this.crashes = 0;
    this.spawn();
  }
  cancel() {
    this.getting?.abort();
  }

  private spawn() {
    this.set("starting", "Waking up the living voice…");
    const child = fork(first([join(here, "lively-worker.js"), join(here, "voice", "lively-worker.js")]), [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", ADA_ORT: library(), ADA_LIVELY: this.dir, ADA_LIVELY_GRAPHS: this.o.graphs, ADA_LIVELY_THREADS: String(Math.max(2, Math.min(6, Math.floor(cpus().length / 2)))) },
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      execArgv: [],
    });
    this.child = child;
    let err = "", why = "";
    child.stderr?.on("data", (d) => (err = (err + d).slice(-2000)));
    child.on("message", (m: any) => {
      if (m.type === "ready") {
        this.crashes = 0;
        this.set("ready", "");
        log.info?.(`living voice ready in ${m.ms} ms`);
      } else if (m.type === "failed") {
        why = String(m.error);
        this.crashes = 99;
        log.warn("living voice:", why);
      } else if (m.type === "said") this.waits.get(m.id)?.ok({ pcm: m.pcm, ms: m.ms });
      else if (m.type === "error") this.waits.get(m.id)?.no(new Error(m.error));
    });
    child.once("exit", (code) => {
      if (this.child !== child) return;
      this.child = null;
      for (const w of [...this.waits.values()]) w.no(new Error("the living voice stopped"));
      if (this.status.state === "off") return;
      log.warn(`living voice stopped (${code}) ${err.trim().split("\n").pop() ?? ""}`);
      if (++this.crashes > 2)
        return this.set("failed", `The living voice won't run on this computer, so she keeps the one she has.${/specified module|onnxruntime_binding/i.test(why) ? " Windows says a Microsoft library is missing: installing the Visual C++ Redistributable (aka.ms/vs/17/release/vc_redist.x64.exe) puts that right." : ""}`);
      this.set("starting", "");
      setTimeout(() => this.status.state === "starting" && !this.child && !this.stopped && this.spawn(), 800 * this.crashes).unref?.();
    });
    child.unref();
    (child.channel as any)?.unref?.();
    (child.stderr as any)?.unref?.();
  }

  /** One or a few sentences, as sound: 24,000 samples a second. */
  say(text: string, voice: string, signal?: AbortSignal): Promise<{ pcm: Float32Array; ms: number }> {
    if (!this.ready || !this.child) return Promise.reject(new Error("the living voice isn't ready"));
    const id = ++this.seq, child = this.child, who = (LIVELY_VOICES as readonly string[]).includes(voice) ? voice : "grace";
    return new Promise((ok, no) => {
      const drop = () => (child.connected && child.send({ type: "cancel", id }), done(() => no(new Error("cancelled"))));
      const late = setTimeout(drop, 90_000);
      const done = (f: () => void) => {
        clearTimeout(late);
        signal?.removeEventListener("abort", drop);
        this.waits.delete(id);
        f();
      };
      if (signal?.aborted) return drop();
      signal?.addEventListener("abort", drop);
      this.waits.set(id, { ok: (r) => done(() => ok(r)), no: (e) => done(() => no(e)) });
      // the same words sound the same twice, different words don't share a tune
      let seed = 7;
      for (const c of text) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
      child.send({ type: "say", id, text: performed(text).slice(0, 1500), voice: who, seed });
    });
  }

  stop() {
    this.stopped = true;
    this.getting?.abort();
    this.status = { state: "off", text: "" };
    this.child?.kill();
    this.child = null;
    for (const w of [...this.waits.values()]) w.no(new Error("the living voice stopped"));
  }
  remove() {
    this.stop();
    rmSync(this.dir, { recursive: true, force: true });
    this.set("missing", "");
  }
}
