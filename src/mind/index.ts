/**
 * ADA's mind: a language model that understands what words mean, a network of her own that learns from
 * every conversation, and a library of everything ever said. All three live on this computer.
 *
 * What it does for you: finds the right memory by meaning, brings back what was said in an earlier chat
 * (with her, or one you imported), knows which ability you are asking for even in your own words, and
 * notices what you usually want next. It learns while you're away, and a new version of the network is
 * only taken when it does better on conversations it was never shown.
 */
import { fork, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cpus, homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JsonFile } from "../util/json-store.js";
import { log } from "../util/misc.js";
import type { Turn } from "../types.js";
import { agentLog, readChats, type Chat, type ChatTurn } from "./imports.js";
import { Library, type Found, type Stretch } from "./library.js";
import { MEANING, MEANING_REPO, unpack, pack } from "./meaning.js";
import type { Lesson } from "./net.js";

export interface MindSettings {
  on: boolean;
  /** train on what you say */
  learn: boolean;
  /** bring earlier chats into her answers */
  recall: boolean;
  /** read the coding agents' own session records on this computer */
  agents: boolean;
  /** a folder whose chat files are read again whenever they change */
  folder: string;
}
export interface MindState {
  state: "off" | "missing" | "getting" | "starting" | "ready" | "failed";
  text: string;
  pct?: number;
  learning?: { p: number };
}
/** One thing that happened, kept as a lesson. Nothing from a hard moment ever becomes one. */
interface Note {
  at: number;
  said: { t: string; b: 0 | 1 }[];
  tool?: string;
  mem?: { t: string[]; used: number[] };
  answer?: { t: string; liked: 0 | 1 };
}
interface Score { loss: number; tools: number | null; memories: number | null; next: number | null; liked: number | null; of: number }
interface Study { at: number; better: boolean; lessons: number; seconds: number; before: Score; after: Score }
interface Kept { tools: string[]; studies: Study[]; fresh: number; version: number; read: Record<string, number>; facts: string[] }

const FILES = [
  { name: "tokenizer.json", size: 711_396 },
  { name: "onnx/model_quantized.onnx", size: 34_014_426, sha256: "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4" },
];
export const MIND_SIZE = FILES.reduce((n, f) => n + f.size, 0);
const here = dirname(fileURLToPath(import.meta.url));
const first = (l: string[]) => l.find((p) => existsSync(p)) ?? "";

export class Mind {
  readonly library: Library;
  status: MindState = { state: "off", text: "" };
  private dir: string;
  private kept: JsonFile<Kept>;
  private child: ChildProcess | null = null;
  private seq = 0;
  private asks = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private cache = new Map<string, Float32Array>();
  private hasNet = false;
  private busy = false;
  private crashes = 0;
  /** what she offered the last time, to see what came of it */
  private last: Note | null = null;
  size = 0;

  constructor(
    private o: {
      dataDir: string;
      /** where the desktop app keeps its models, if it does */
      modelsDir?: string;
      settings: () => MindSettings;
      onStatus?: (s: MindState) => void;
      fetch?: typeof fetch;
      /** examples of what each ability is asked for, to start from */
      seeds?: () => { say: string; tool: string }[];
    },
  ) {
    this.dir = join(o.dataDir, "mind");
    mkdirSync(this.dir, { recursive: true });
    this.library = new Library(o.dataDir);
    this.kept = new JsonFile<Kept>(join(this.dir, "mind.json"), { tools: [], studies: [], fresh: 0, version: 0, read: {}, facts: [] });
  }
  private get modelDir() {
    const shipped = this.o.modelsDir ? join(this.o.modelsDir, MEANING_REPO) : "";
    return shipped && existsSync(join(shipped, "onnx", "model_quantized.onnx")) ? shipped : join(this.o.dataDir, "models", MEANING);
  }
  private get runtime() {
    return first([join(here, "ort"), join(here, "mind", "ort"), join(here, "..", "mind", "ort")]);
  }
  get installed() {
    return FILES.every((f) => existsSync(join(this.modelDir, f.name)) && statSync(join(this.modelDir, f.name)).size === f.size);
  }
  get ready() {
    return this.status.state === "ready";
  }
  get on() {
    return this.o.settings().on;
  }
  private set(state: MindState["state"], text: string, pct?: number) {
    this.status = { state, text, ...(pct !== undefined ? { pct } : {}) };
    this.o.onStatus?.(this.status);
  }

  /* ---------------- waking up ---------------- */

  /** @param download get the language model (35 MB) if it isn't here */
  private wanted = false;
  async start(download: boolean) {
    if (!this.on) return this.stop();
    this.wanted = true;
    if (this.child || this.status.state === "getting") return;
    if (!this.runtime) return this.set("failed", "the part that runs her language model is missing from this build");
    if (!this.installed) {
      if (!download) return this.set("missing", "Her language model (35 MB) isn't here yet. Until then she remembers by words, not by meaning.");
      try {
        await this.get();
      } catch (e) {
        return this.set("failed", `Her language model didn't arrive: ${(e as Error).message}`);
      }
    }
    if (this.on && this.wanted) this.spawn();
  }
  private async get() {
    let had = 0;
    for (const f of FILES) {
      const to = join(this.modelDir, f.name);
      mkdirSync(dirname(to), { recursive: true });
      if (existsSync(to) && statSync(to).size === f.size) { had += f.size; continue; }
      const r = await (this.o.fetch ?? fetch)(`https://huggingface.co/${MEANING_REPO}/resolve/main/${f.name}`);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const parts: Buffer[] = [], h = createHash("sha256");
      let n = 0, shown = -1;
      for await (const c of r.body as any) {
        parts.push(Buffer.from(c));
        h.update(c);
        n += c.length;
        const pct = Math.floor(((had + n) / MIND_SIZE) * 100);
        if (pct !== shown) this.set("getting", "Getting her language model...", (shown = pct));
      }
      if (f.sha256 && h.digest("hex") !== f.sha256) throw new Error("the file isn't the one it should be");
      writeFileSync(`${to}.part`, Buffer.concat(parts));
      renameSync(`${to}.part`, to);
      had += f.size;
    }
  }
  private spawn() {
    this.set("starting", "");
    const child = fork(first([join(here, "worker.js"), join(here, "mind-worker.js"), join(here, "mind", "worker.js")]), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, serialization: "advanced", stdio: ["ignore", "ignore", "pipe", "ipc"], execArgv: [] });
    this.child = child;
    let err = "";
    child.stderr?.on("data", (d) => (err = (err + d).slice(-1500)));
    child.on("message", (m: any) => {
      if (m.is === "open") {
        this.crashes = 0;
        const f = join(this.dir, "network.bin");
        if (existsSync(f)) (child.send({ do: "net", bytes: readFileSync(f) }), (this.hasNet = true));
        this.set("ready", "");
        log.info?.(`mind ready in ${m.ms} ms, ${this.library.count} stretches remembered`);
        void this.catchUp();
      } else if (m.is === "studying") {
        this.status = { ...this.status, learning: { p: m.p } };
        this.o.onStatus?.(this.status);
      } else if (m.is === "failed") {
        log.warn("mind:", m.error);
        this.crashes = 9;
        this.set("failed", m.error);
      } else {
        const a = this.asks.get(m.id);
        this.asks.delete(m.id);
        if (m.no !== undefined) a?.no(new Error(m.no));
        else a?.ok(m.ok);
      }
    });
    child.on("exit", () => {
      if (this.child !== child) return;
      this.child = null;
      this.busy = false;
      for (const a of this.asks.values()) a.no(new Error("her mind stopped"));
      this.asks.clear();
      if (!this.on || this.status.state === "off") return;
      if (++this.crashes > 3) return this.set("failed", err.split("\n").find((l) => /Error/.test(l)) ?? "it stopped more than once");
      setTimeout(() => this.on && this.wanted && !this.child && this.spawn(), 2000 * this.crashes).unref?.();
    });
    child.send({ do: "open", model: this.modelDir, runtime: this.runtime, threads: 1 });
  }
  stop() {
    this.wanted = false;
    this.set("off", "");
    const c = this.child;
    this.child = null;
    for (const a of this.asks.values()) a.no(new Error("switched off"));
    this.asks.clear();
    if (c?.connected) c.send({ do: "bye" });
    setTimeout(() => c?.kill(), 800).unref?.();
  }
  private ask<T>(m: Record<string, unknown>, ms = 20_000): Promise<T> {
    if (!this.child?.connected) return Promise.reject(new Error("her mind isn't awake"));
    const id = ++this.seq;
    return new Promise<T>((ok, no) => {
      const t = setTimeout(() => (this.asks.delete(id), no(new Error("that took too long"))), ms);
      t.unref?.();
      this.asks.set(id, { ok: (v) => (clearTimeout(t), ok(v)), no: (e) => (clearTimeout(t), no(e)) });
      this.child!.send({ ...m, id });
    });
  }

  /* ---------------- meanings ---------------- */

  /** What these texts mean, each as 384 numbers. What was asked lately is remembered. */
  async of(texts: string[], ms?: number): Promise<Float32Array[]> {
    const want = [...new Set(texts.filter((t) => !this.cache.has(t)))];
    for (let i = 0; i < want.length; i += 48) {
      const part = want.slice(i, i + 48), v = await this.ask<Float32Array[]>({ do: "of", texts: part.map((t) => t.slice(0, 1600)) }, ms ?? 60_000);
      part.forEach((t, j) => this.cache.set(t, v[j]));
    }
    const out = texts.map((t) => this.cache.get(t)!);
    if (this.cache.size > 6000) for (const k of [...this.cache.keys()].slice(0, 2500)) this.cache.delete(k);
    return out;
  }
  /** For ADA's memories: the same meanings, through the door they already use. Unrelated things score near 0. */
  readonly embedder = {
    id: MEANING,
    /** this model calls unrelated sentences about half alike */
    floor: 0.5,
    same: 0.95,
    embed: async (texts: string[]) => (await this.of(texts)).map((v) => Array.from(v, (x) => Math.round(x * 1e5) / 1e5)),
  };
  /** Give everything new its meaning, a little at a time. */
  private catching = false;
  async catchUp() {
    if (this.catching) return;
    this.catching = true;
    try {
      while (this.ready && this.library.waiting.length) {
        const part = this.library.next(24), v = await this.ask<Float32Array[]>({ do: "of", texts: part.map((p) => p.text) }, 60_000);
        this.library.give(part, v);
        await new Promise((r) => setTimeout(r, this.library.waiting.length > 500 ? 20 : 120));
      }
    } catch (e) {
      log.warn("mind:", (e as Error).message);
    }
    this.catching = false;
  }

  /* ---------------- remembering ---------------- */

  /** What was just said with ADA goes into the library too. Hard moments never do. */
  keep(scene: string, turns: Turn[], names: Map<string, string>) {
    if (!this.on || !turns.length) return;
    const day = new Date(turns[0].ts).toISOString().slice(0, 10);
    const t = turns.filter((x) => !x.hush && x.text.trim()).map((x): ChatTurn => ({ who: x.speaker === "user" ? "you" : "them", name: x.speaker === "user" ? "You" : names.get(x.speaker) ?? x.speaker, text: x.text, at: x.ts }));
    if (t.length) this.library.add({ id: `ada:${scene}:${day}`, title: `With ADA, ${new Date(t.at(-1)!.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, from: "ADA", turns: t });
    if (this.ready) void this.catchUp();
  }
  /** Chats from a file. Returns what was found. */
  bring(name: string, b: Buffer): { chats: number; stretches: number; from: string[] } {
    const chats = readChats(name, b);
    if (!chats.length) throw new Error("I couldn't find any chats in that file.");
    let stretches = 0;
    for (const c of chats) (stretches += this.library.add(c)), this.facts(c);
    this.kept.value.fresh += Math.min(400, stretches);
    this.kept.touch();
    void this.catchUp();
    return { chats: chats.length, stretches, from: [...new Set(chats.map((c) => c.from))] };
  }
  /** Things you plainly said about yourself, waiting to become memories. */
  private facts(c: Chat) {
    if (c.from === "Notes" || c.from === "WhatsApp" || c.from === "Discord") return;
    const about = /\b(?:my name is|i(?:'m| am) (?:from|a|an|allergic|vegetarian|vegan|married|based)|i live (?:in|with)|i work (?:as|at|for|in)|i run|i own|my (?:wife|husband|partner|sister|brother|mother|father|mom|mum|dad|son|daughter|boss|company|dog|cat|birthday|favou?rite)\b[^.?!]{0,40}\b(?:is|are|was|lives|works)|i (?:really )?(?:love|hate|prefer|always|never)|i(?:'m| am) (?:learning|building|writing|studying|training))\b/i;
    for (const t of c.turns) {
      if (t.who !== "you" || t.text.length > 1500) continue;
      for (const s of t.text.match(/[^.!?\n]{12,180}[.!?\n]?/g) ?? []) if (about.test(s) && s.trim().length > 26 && !/\?/.test(s) && !/\b(?:act as|pretend|imagine|write|suppose|you are|if i)\b/i.test(s) && this.kept.value.facts.length < 400) this.kept.value.facts.push(`${s.trim()}\u0001${c.from}`);
    }
  }
  /** A few of those at a time (they are quiet suggestions to her memory, not commands). */
  takeFacts(n: number): { text: string; from: string }[] {
    const f = this.kept.value.facts.splice(0, n);
    if (f.length) this.kept.touch();
    return f.map((x) => ({ text: x.split("\u0001")[0], from: x.split("\u0001")[1] }));
  }
  async search(q: string, k = 6, only?: Parameters<Library["search"]>[3]): Promise<Found[]> {
    const v = this.ready ? await this.of([q], 4000).then((x) => x[0], () => null) : null;
    return this.library.search(q, v, k, only);
  }
  /** What an earlier chat says about this, when it really is about this. */
  async before(q: string, small: boolean, scene: string): Promise<Found[]> {
    if (!this.on || !this.o.settings().recall || q.split(/\s+/).length < 3) return [];
    const today = `ada:${scene}:${new Date().toISOString().slice(0, 10)}`;
    const f = await this.search(q, small ? 2 : 4, { not: today });
    return f.filter((x) => x.score > 0.72).slice(0, small ? 1 : 3);
  }

  /* ---------------- thinking and learning ---------------- */

  /** In this moment: which abilities it sounds like, and which of these memories matter most. */
  async think(said: { text: string; by: 0 | 1 }[], memories: string[] = [], next: string[] = []): Promise<{ tools: { name: string; p: number }[]; memories: number[] | null; next: number[] | null } | null> {
    if (!this.ready || !this.hasNet || !said.length) return null;
    try {
      const s = said.slice(-8), v = await this.of([...s.map((x) => x.text), ...memories, ...next], 2500);
      const r = await this.ask<{ tools: Float32Array | null; memories: Float32Array | null; next: Float32Array | null } | null>({ do: "think", moment: { said: v.slice(0, s.length), by: s.map((x) => x.by), at: Date.now() }, tools: true, memories: v.slice(s.length, s.length + memories.length), next: v.slice(s.length + memories.length) }, 2500);
      if (!r) return null;
      const names = this.kept.value.tools;
      return { tools: Array.from(r.tools ?? []).map((p, i) => ({ name: names[i], p })).filter((x) => x.name && x.p > 0.05).sort((a, b) => b.p - a.p).slice(0, 5), memories: r.memories && Array.from(r.memories), next: r.next && Array.from(r.next) };
    } catch {
      return null;
    }
  }
  private notesFile = () => join(this.dir, "lessons.jsonl");
  /** Something to learn from. */
  note(n: Omit<Note, "at">) {
    if (!this.on || !this.o.settings().learn) return;
    this.flushLast();
    this.last = { at: Date.now(), ...n, said: n.said.slice(-6).map((x) => ({ t: x.t.slice(0, 500), b: x.b })) };
  }
  private flushLast() {
    const l = this.last;
    this.last = null;
    if (!l || (!l.tool && !l.mem?.used.length && !l.answer)) return;
    appendFileSync(this.notesFile(), JSON.stringify(l) + "\n", { mode: 0o600 });
    this.kept.value.fresh++;
    this.kept.touch();
  }
  /** How the last answer went down: said, tapped, or shown by asking again. */
  react(liked: boolean, answer: string) {
    if (!this.last && !answer) return;
    this.last ??= { at: Date.now(), said: [] };
    if (!this.last.said.length) return void (this.last = null);
    this.last.answer = { t: answer.slice(0, 900), liked: liked ? 1 : 0 };
    // what it did was not what was wanted
    if (!liked) delete this.last.tool;
    this.flushLast();
  }
  get lessons() {
    return existsSync(this.notesFile()) ? readFileSync(this.notesFile(), "utf8").split("\n").length - 1 : 0;
  }

  /** Lessons out of everything: what happened with her, and how conversations tend to go in every chat you brought. */
  private async gather(): Promise<Lesson[]> {
    const names = this.kept.value.tools, id = (t: string) => { let i = names.indexOf(t); if (i < 0 && names.length < 128) i = names.push(t) - 1; return i; };
    const out: Lesson[] = [], notes: Note[] = [];
    if (existsSync(this.notesFile())) for (const l of readFileSync(this.notesFile(), "utf8").trim().split("\n").slice(-6000)) try { notes.push(JSON.parse(l)); } catch { /* torn */ }
    const seeds = this.o.seeds?.() ?? [];
    for (const s of seeds) notes.push({ at: Date.now() - Math.floor(Math.random() * 7 * 86_400_000), said: [{ t: s.say, b: 0 }], tool: s.tool });
    for (const n of notes) {
      const v = await this.of([...n.said.map((x) => x.t), ...(n.mem?.t ?? []), ...(n.answer ? [n.answer.t] : [])]), k = n.said.length;
      const tool = n.tool ? id(n.tool) : -1;
      out.push({ moment: { said: v.slice(0, k), by: n.said.map((x) => x.b), at: n.at }, ...(tool >= 0 ? { tool } : {}), ...(n.mem?.used.length ? { memories: { vecs: v.slice(k, k + n.mem.t.length), used: n.mem.used } } : {}), ...(n.answer ? { answer: { vec: v.at(-1)!, long: n.answer.t.length, liked: n.answer.liked } } : {}) });
    }
    // from the chats themselves: which earlier stretch belongs to this one, and what you said next
    const all: Stretch[] = [];
    for (const s of this.library.all()) if (s.from !== "Notes") all.push(s);
    const pick = all.length > 2600 ? all.filter(() => Math.random() < 2600 / all.length) : all, yours = (s: Stretch) => /^(?:You): ([\s\S]*?)(?:\n[^\n:]{1,40}: |$)/.exec(s.text)?.[1]?.slice(0, 400);
    const byChat = new Map<string, Stretch[]>();
    for (const s of all) (byChat.get(s.chat) ?? byChat.set(s.chat, []).get(s.chat)!).push(s);
    for (const s of pick) {
      const mine = byChat.get(s.chat)!, at = mine.indexOf(s);
      if (at < 1) continue;
      const others = Array.from({ length: 7 }, () => all[Math.floor(Math.random() * all.length)]).filter((x) => x.chat !== s.chat), right = mine[Math.max(0, at - 1 - Math.floor(Math.random() * Math.min(at, 6)))], ask = yours(s) ?? s.text.slice(0, 300);
      const next = mine[at + 1] && yours(mine[at + 1]), wrong = others.map((o) => yours(o)).filter((x): x is string => !!x && x.length > 8).slice(0, 5);
      const texts = [mine[at - 1].text.slice(0, 500), ask, right.text, ...others.map((o) => o.text), ...(next && wrong.length > 1 ? [next, ...wrong] : [])], v = await this.of(texts), n = 3 + others.length;
      if (others.length > 2) out.push({ moment: { said: [v[0], v[1]], by: [1, 0], at: s.at || Date.now() }, memories: { vecs: v.slice(2, n), used: [0] }, ...(next && wrong.length > 1 ? { next: { vecs: v.slice(n), right: 0 } } : {}) });
    }
    return out;
  }
  /** Is there enough new to be worth a lesson? */
  get due() {
    return this.ready && !this.busy && this.o.settings().learn && (this.kept.value.fresh >= 40 || (!this.kept.value.studies.length && (this.o.seeds?.().length ?? 0) > 40));
  }
  async study(seconds = 420): Promise<Study | null> {
    if (!this.ready || this.busy) return null;
    this.busy = true;
    try {
      const all = await this.gather();
      if (all.length < 40) return null;
      // every eighth is kept back: the test is always on things it was not shown
      const held = all.filter((_, i) => i % 8 === 3).slice(0, 400), use = all.filter((_, i) => i % 8 !== 3);
      const r = await this.ask<{ net: Uint8Array | null; better: boolean; before: Score; after: Score; seen: number; seconds: number; size: number }>({ do: "study", lessons: use, held, seconds }, (seconds + 240) * 1000);
      this.size = r.size;
      if (r.better && r.net) {
        const f = join(this.dir, "network.bin");
        if (existsSync(f)) copyFileSync(f, join(this.dir, "network.before.bin"));
        writeFileSync(`${f}.part`, r.net, { mode: 0o600 });
        renameSync(`${f}.part`, f);
        this.hasNet = true;
        this.kept.value.version++;
      }
      const s: Study = { at: Date.now(), better: r.better, lessons: r.seen, seconds: Math.round(r.seconds), before: r.before, after: r.after };
      this.kept.value.studies = [...this.kept.value.studies, s].slice(-60);
      this.kept.value.fresh = 0;
      this.kept.touch();
      return s;
    } finally {
      this.busy = false;
      delete this.status.learning;
      this.o.onStatus?.(this.status);
    }
  }
  halt() {
    this.child?.connected && this.child.send({ do: "stop" });
  }

  /* ---------------- chats that keep coming ---------------- */

  /** Read again: the folder you connected, and the coding agents' own records if you allowed it. */
  sweep(): number {
    const s = this.o.settings(), read = this.kept.value.read;
    let n = 0;
    const once = (path: string, f: (b: Buffer) => Chat[]) => {
      const st = statSync(path);
      if (read[path] === st.mtimeMs || st.size > 250_000_000 || !st.isFile()) return;
      read[path] = st.mtimeMs;
      try {
        for (const c of f(readFileSync(path))) (n += this.library.add(c)), this.facts(c);
      } catch {
        /* not a chat */
      }
    };
    const walk = (dir: string, deep: number, f: (p: string) => void) => {
      if (deep < 0 || !existsSync(dir)) return;
      for (const e of readdirSync(dir, { withFileTypes: true }).slice(0, 4000)) {
        if (e.isDirectory() && !e.name.startsWith(".")) walk(join(dir, e.name), deep - 1, f);
        else if (e.isFile()) f(join(dir, e.name));
      }
    };
    if (s.on && s.folder) walk(s.folder, 4, (p) => /\.(?:zip|json|jsonl|txt|md)$/i.test(p) && once(p, (b) => readChats(p, b)));
    if (s.on && s.agents)
      for (const [dir, from] of [[join(homedir(), ".claude", "projects"), "Claude Code"], [join(homedir(), ".codex", "sessions"), "Codex"], [join(homedir(), ".gemini", "tmp"), "Gemini CLI"]])
        walk(dir, 5, (p) => /\.jsonl$/i.test(p) && once(p, (b) => { const c = agentLog(b.toString("utf8"), `${from}:${p.split(/[\\/]/).pop()}`, from); return c ? [c] : []; }));
    if (n) (this.kept.value.fresh += Math.min(300, n)), void this.catchUp();
    this.kept.touch();
    return n;
  }

  /* ---------------- for the panel ---------------- */

  overview() {
    const k = this.kept.value;
    return { ...this.status, on: this.on, settings: this.o.settings(), installed: this.installed, size: MIND_SIZE, model: MEANING, stretches: this.library.count, known: this.library.ready, sources: this.library.sources(), network: { version: k.version, numbers: 1_552_481, lessons: this.lessons, fresh: k.fresh, busy: this.busy, studies: k.studies.slice(-20) } };
  }
  /** Your conversations as a training file, one exchange a line, in the form most tools for teaching a model read. */
  *trainingFile(): Generator<string> {
    let chat = "", messages: { role: string; content: string }[] = [];
    const out = () => (messages.some((m) => m.role === "assistant") && messages[0]?.role === "user" ? JSON.stringify({ messages: messages.slice(0, 40) }) + "\n" : "");
    for (const s of this.library.all()) {
      if (!["ADA", "ChatGPT", "Claude", "Gemini"].includes(s.from) && !/Code|Codex|CLI/.test(s.from)) continue;
      if (s.chat !== chat) {
        const line = out();
        if (line) yield line;
        (chat = s.chat), (messages = []);
      }
      for (const m of s.text.matchAll(/(?:^|\n)([^\n:]{1,30}): ([\s\S]*?)(?=\n[^\n:]{1,30}: |$)/g)) {
        const role = m[1] === "You" ? "user" : "assistant", last = messages.at(-1);
        if (last?.role === role) last.content += `\n${m[2]}`;
        else messages.push({ role, content: m[2].trim() });
      }
    }
    const line = out();
    if (line) yield line;
  }
  forget(from: string) {
    const n = this.library.forget({ from });
    this.kept.value.facts = this.kept.value.facts.filter((f) => !f.endsWith(`\u0001${from}`));
    this.kept.touch();
    return n;
  }
  /** Everything learned and everything kept, gone. */
  wipe() {
    this.halt();
    this.library.clear();
    for (const f of ["network.bin", "network.before.bin", "lessons.jsonl"]) rmSync(join(this.dir, f), { force: true });
    this.kept.value = { tools: [], studies: [], fresh: 0, version: 0, read: {}, facts: [] };
    this.kept.touch();
    this.hasNet = false;
    this.cache.clear();
    if (this.child?.connected) (this.child.send({ do: "bye" }), (this.child = null), this.spawn());
  }
  flush() {
    this.flushLast();
    this.kept.flush();
  }
}
export { pack, unpack };
void cpus;
