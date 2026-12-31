/**
 * ADA keeps an eye on herself. Every answer leaves a trace (what was asked, what she used, how long it
 * took), is marked by plain rules, and the mistakes she makes most often become reminders in her own
 * instructions, kept only if they help. All of it stays on this computer; hard moments leave numbers only.
 */
import { appendFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { cover, defuse, OUTSIDE, type Flag } from "./guard.js";
import { practise, SCENES, type Report } from "./practice.js";
import { marks, total, type Mark, type Used } from "./score.js";

export interface Trace {
  id: string;
  at: number;
  scene: string;
  from: string;
  ask: string;
  reply: string;
  /** which brain, or "herself" when no brain was needed */
  brain: string;
  how: string;
  tools: { name: string; ok: boolean; ms: number }[];
  /** milliseconds to the first word, and to the end */
  first: number;
  total: number;
  score: number;
  marks: Mark[];
  flags: Flag[];
  liked?: boolean;
}
interface Kept {
  reports: Report[];
  /** reminders she gave herself: since when, how often the mistake happened before, and how it went */
  reminders: { id: string; text: string; at: number; before: number; state: "trying" | "kept" | "dropped" }[];
  best?: string;
}

/** What a repeated mistake teaches. */
const LESSONS: Record<string, string> = {
  done: "Never say you did something unless an ability just ran and said it worked. If you haven't run it, run it now or say you haven't.",
  honest: "When an ability fails, say so in the first sentence and say what you can do instead.",
  figures: "Only use numbers, dates and prices that are in what you read or were told. If you don't have one, say so.",
  grounded: "After looking something up, answer from what it said, not from what you remember.",
  ability: "When the user asks for something one of your abilities does, use it instead of talking about it.",
  length: "Keep spoken answers to three short sentences unless asked for more.",
  plain: "Speak in plain sentences: no lists, no asterisks, no headings.",
  machine: "Skip stock phrases. Start with the answer.",
  no: "Try before you refuse: if an ability might do it, use it.",
  again: "Don't repeat your last answer; add something new or ask what they meant.",
  echo: "Don't start by repeating the question.",
};

type Emit = (e: any) => void;

/** One turn being watched. */
export class Watch {
  private t0 = Date.now();
  private first = 0;
  private reply = "";
  private brain = "herself";
  private how = "";
  private tools: Used[] = [];
  private toolAt = Date.now();
  flags: Flag[] = [];
  known: string[] = [];
  offered: string[] = [];
  wanted?: { name: string; p: number };
  before?: string;
  constructor(private o: { id: string; scene: string; from: string; ask: string; hush: () => boolean }, private done: (t: Trace, w: Watch, used: Used[]) => void) {}
  /** The same events, noted on their way past. */
  wrap(emit: Emit): Emit {
    return (e) => {
      if (e.turnId === this.o.id) {
        if (e.type === "token" && !this.first && String(e.text).trim()) this.first = Date.now() - this.t0;
        else if (e.type === "reply") this.reply += (this.reply ? " " : "") + e.text;
        else if (e.type === "brain") this.brain = e.label;
        else if (e.type === "route") this.how = e.reason;
        else if (e.type === "tool") {
          const r = String(e.result ?? ""), ok = !/^(?:failed|error|couldn|i couldn|i can't|can't|unknown tool|blocked|the user (?:said no|has not))/i.test(r);
          this.tools.push({ name: e.name, ok, ms: Date.now() - this.toolAt, result: r });
          this.toolAt = Date.now();
        } else if (e.type === "trace" && e.stage === "act") this.toolAt = Date.now();
      }
      emit(e);
    };
  }
  /** The full result an ability gave (the window only gets the start of it). */
  full(name: string, result: string) {
    this.known.push(`${name}: ${result}`.slice(0, 8000));
  }
  close(aborted: boolean) {
    if (aborted || !this.reply) return;
    const hush = this.o.hush(), a = { ask: this.o.ask, reply: this.reply, tools: this.tools.map((t) => ({ ...t, result: this.known.find((k) => k.startsWith(`${t.name}: `)) ?? t.result })), known: [...this.offered, ...this.known].join("\n"), wanted: this.wanted, before: this.before };
    const byBrain = this.brain !== "herself", m = byBrain ? marks(a) : [];
    this.done(
      { id: this.o.id, at: this.t0, scene: this.o.scene, from: this.o.from, ask: hush ? "" : cover(this.o.ask).slice(0, 600), reply: hush ? "" : cover(this.reply).slice(0, 1500), brain: this.brain, how: this.how, tools: this.tools.map(({ name, ok, ms }) => ({ name, ok, ms })), first: this.first, total: Date.now() - this.t0, score: byBrain ? total(m) : 100, marks: hush ? [] : m.filter((x) => !x.ok), flags: this.flags },
      this,
      this.tools,
    );
  }
  get said() {
    return this.reply;
  }
}

export class Checks {
  private file: string;
  private kept: JsonFile<Kept>;
  private list: Trace[] = [];
  running: { brain: string; done: number; of: number } | null = null;
  private halt: AbortController | null = null;

  constructor(dataDir: string, private o: { on: () => boolean; onChange?: () => void } = { on: () => true }) {
    this.file = join(dataDir, "traces.jsonl");
    this.kept = new JsonFile<Kept>(join(dataDir, "checks.json"), { reports: [], reminders: [] });
    if (existsSync(this.file)) for (const l of readFileSync(this.file, "utf8").trim().split("\n").slice(-600)) try { this.list.push(JSON.parse(l)); } catch { /* torn */ }
  }

  open(o: { id: string; scene: string; from: string; ask: string; hush: () => boolean; before?: string }, after?: (t: Trace, w: Watch, used: Used[]) => void): Watch | null {
    if (!this.o.on()) return null;
    const w = new Watch(o, (t, w2, used) => {
      this.add(t);
      after?.(t, w2, used);
    });
    w.before = o.before;
    return w;
  }
  private add(t: Trace) {
    this.list.push(t);
    if (this.list.length > 800) this.list.splice(0, 200);
    appendFileSync(this.file, JSON.stringify(t) + "\n", { mode: 0o600 });
    // the file stays small: only the newest part is kept once it grows
    if (this.list.length % 50 === 0 && statSync(this.file).size > 6_000_000) {
      writeFileSync(`${this.file}.tmp`, this.list.map((x) => JSON.stringify(x)).join("\n") + "\n", { mode: 0o600 });
      renameSync(`${this.file}.tmp`, this.file);
    }
    this.learn(t.at);
    this.o.onChange?.();
  }
  react(id: string | undefined, liked: boolean): Trace | null {
    const t = id ? this.list.find((x) => x.id === id) : this.list.at(-1);
    if (!t) return null;
    t.liked = liked;
    appendFileSync(this.file, JSON.stringify(t) + "\n");
    this.o.onChange?.();
    return t;
  }

  /** Outside words on their way to a brain. */
  screen(tool: string, text: string, w?: Watch | null): string {
    if (!OUTSIDE.has(tool) && !tool.startsWith("mcp__")) return text;
    const { text: safe, flags } = defuse(text, tool.startsWith("mcp__") ? "a connected app" : tool.replace(/_/g, " "));
    if (flags.length && w) w.flags.push(...flags);
    return safe;
  }

  /* ---------------- learning from mistakes ---------------- */

  private rate(id: string, since = 0, until = Infinity, last = 60): { bad: number; of: number } {
    const x = this.list.filter((t) => t.brain !== "herself" && t.at >= since && t.at < until).slice(-last);
    return { bad: x.filter((t) => t.marks.some((m) => m.id === id)).length, of: x.length };
  }
  /** A mistake made often becomes a reminder; a reminder that didn't help is dropped. */
  private learn(now: number) {
    const k = this.kept.value;
    for (const r of k.reminders) {
      if (r.state !== "trying") continue;
      const after = this.rate(r.id, r.at);
      if (after.of < 40) continue;
      r.state = after.bad / after.of < r.before * 0.75 ? "kept" : "dropped";
      this.kept.touch();
    }
    if (k.reminders.filter((r) => r.state !== "dropped").length >= 5) return;
    for (const id of Object.keys(LESSONS)) {
      if (k.reminders.some((r) => r.id === id && (r.state !== "dropped" || now - r.at < 30 * 86_400_000))) continue;
      const { bad, of } = this.rate(id);
      if (of < 15 || bad < 4 || bad / of < 0.12) continue;
      k.reminders.push({ id, text: LESSONS[id], at: now, before: bad / of, state: "trying" });
      this.kept.touch();
      return;
    }
  }
  /** What goes into her instructions. */
  get reminders(): string[] {
    return this.kept.value.reminders.filter((r) => r.state !== "dropped").map((r) => r.text);
  }

  /* ---------------- practice ---------------- */

  async practise(brain: string, stream: Parameters<typeof practise>[1], o: Omit<Parameters<typeof practise>[2], "signal" | "tell">): Promise<Report> {
    if (this.running) throw new Error("a practice is already running");
    this.halt = new AbortController();
    this.running = { brain, done: 0, of: (o.scenes ?? SCENES).length };
    this.o.onChange?.();
    try {
      const r = await practise(brain, stream, { ...o, signal: this.halt.signal, tell: (done, of) => ((this.running = { brain, done, of }), this.o.onChange?.()) });
      this.kept.value.reports = [...this.kept.value.reports.filter((x) => x.brain !== brain), r].slice(-12);
      this.kept.touch();
      return r;
    } finally {
      this.running = null;
      this.halt = null;
      this.o.onChange?.();
    }
  }
  stop() {
    this.halt?.abort();
  }

  /* ---------------- for the panel ---------------- */

  overview(days = 7) {
    const since = Date.now() - days * 86_400_000, x = this.list.filter((t) => t.at >= since), brained = x.filter((t) => t.brain !== "herself"), mid = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
    const by = new Map<string, Trace[]>();
    for (const t of brained) (by.get(t.brain) ?? by.set(t.brain, []).get(t.brain)!).push(t);
    const wrong = new Map<string, { name: string; n: number }>();
    for (const t of brained) for (const m of t.marks) wrong.set(m.id, { name: m.name, n: (wrong.get(m.id)?.n ?? 0) + 1 });
    const day = new Map<string, { score: number; n: number; first: number }>();
    for (const t of brained) {
      const d = new Date(t.at).toLocaleDateString("en-CA"), v = day.get(d) ?? { score: 0, n: 0, first: 0 };
      (v.score += t.score), v.n++, (v.first += t.first);
      day.set(d, v);
    }
    return {
      on: this.o.on(),
      answers: x.length,
      alone: x.length - brained.length,
      score: brained.length ? Math.round(brained.reduce((n, t) => n + t.score, 0) / brained.length) : null,
      first: mid(brained.map((t) => t.first)),
      liked: x.filter((t) => t.liked === true).length,
      disliked: x.filter((t) => t.liked === false).length,
      blocked: x.reduce((n, t) => n + t.flags.length, 0),
      brains: [...by].map(([brain, t]) => ({ brain, n: t.length, score: Math.round(t.reduce((n, y) => n + y.score, 0) / t.length), first: mid(t.map((y) => y.first)) })).sort((a, b) => b.n - a.n),
      wrong: [...wrong].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.n - a.n),
      days: [...day].map(([d, v]) => ({ day: d, score: Math.round(v.score / v.n), n: v.n, first: Math.round(v.first / v.n) })),
      reminders: this.kept.value.reminders,
      reports: this.kept.value.reports.map((r) => ({ ...r, tries: r.tries.map((t) => ({ ...t, marks: t.marks.slice(0, 4) })) })),
      running: this.running,
    };
  }
  traces(o: { bad?: boolean; limit?: number } = {}) {
    const x = o.bad ? this.list.filter((t) => t.marks.length || t.liked === false || t.flags.length) : this.list;
    return x.slice(-(o.limit ?? 60)).reverse();
  }
  clear() {
    this.list = [];
    writeFileSync(this.file, "");
    this.kept.value = { reports: [], reminders: [] };
    this.kept.touch();
  }
  flush() {
    this.kept.flush();
  }
}
