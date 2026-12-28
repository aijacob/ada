import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { log, newId, truncate } from "../util/misc.js";

export type Schedule =
  | { kind: "every"; minutes: number }
  | { kind: "daily"; time: string; days: number[] }
  | { kind: "once"; at: number }
  | { kind: "startup" };

export interface WorkflowStep {
  action: string;
  args: Record<string, string>;
}

/** A task: something ADA does on a schedule, by itself. */
export interface Task {
  id: string;
  name: string;
  enabled: boolean;
  characterId: string;
  schedule: Schedule;
  /** prompt: ask a character, who can use tools. workflow: run fixed steps, no model. say: just say these words (a reminder). */
  action: { kind: "prompt"; text: string } | { kind: "workflow"; steps: WorkflowStep[] } | { kind: "say"; text: string };
  /** where the result goes */
  deliver: "inbox" | "speak" | "both";
  /** a timer or an alarm rings as well as speaking */
  ring?: "timer" | "alarm";
  createdAt: number;
  lastRun: number;
  nextRun: number;
  lastResult: string;
  runs: number;
}

/** A loop: a goal a character keeps working on across many turns until it is done. */
export interface Loop {
  id: string;
  goal: string;
  characterId: string;
  everyMinutes: number;
  maxRuns: number;
  runs: number;
  status: "running" | "paused" | "done" | "failed";
  notes: string;
  createdAt: number;
  lastRun: number;
  nextRun: number;
  history: { ts: number; text: string }[];
}

export interface Runner {
  prompt(characterId: string, text: string, label: string): Promise<string>;
  workflow(characterId: string, steps: WorkflowStep[], label: string): Promise<string>;
  deliver(x: { title: string; body: string; characterId: string; source: string; speak: boolean; inbox: boolean; ring?: "timer" | "alarm" }): void;
  audit(name: string, args: unknown, result: string, ok: boolean): void;
}

const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export function normSchedule(s: any): Schedule | null {
  if (!s || typeof s !== "object") return null;
  if (s.kind === "every") return { kind: "every", minutes: clampInt(s.minutes, 5, 60 * 24 * 7, 60) };
  if (s.kind === "daily" && /^\d{1,2}:\d{2}$/.test(String(s.time))) {
    const [h, m] = String(s.time).split(":").map(Number);
    if (h > 23 || m > 59) return null;
    const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter((d: number) => d >= 0 && d <= 6))] as number[] : [];
    return { kind: "daily", time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, days };
  }
  if (s.kind === "once" && Number.isFinite(Number(s.at))) return { kind: "once", at: Number(s.at) };
  if (s.kind === "startup") return { kind: "startup" };
  return null;
}

/** When a schedule should next fire, after `from`. 0 = never again. */
export function nextRun(s: Schedule, from: number, lastRun = 0): number {
  if (s.kind === "every") return (lastRun || from) + s.minutes * 60_000;
  if (s.kind === "once") return lastRun ? 0 : s.at;
  if (s.kind === "startup") return 0;
  const [h, m] = s.time.split(":").map(Number);
  const d = new Date(from);
  for (let i = 0; i < 8; i++) {
    const c = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, h, m, 0, 0);
    if (c.getTime() > from && (!s.days.length || s.days.includes(c.getDay()))) return c.getTime();
  }
  return 0;
}

export function describeSchedule(s: Schedule): string {
  if (s.kind === "every") return s.minutes % 60 === 0 ? `every ${s.minutes / 60 === 1 ? "hour" : `${s.minutes / 60} hours`}` : `every ${s.minutes} minutes`;
  if (s.kind === "once") return `once at ${new Date(s.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`;
  if (s.kind === "startup") return "when ADA starts";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `${s.days.length && s.days.length < 7 ? s.days.map((d) => names[d]).join(", ") : "daily"} at ${s.time}`;
}

const LOOP_PROMPT = (l: Loop) => `You are working on a goal across many sessions, on your own, while the user is away.

Goal: ${l.goal}

Notes you left yourself after earlier runs (${l.runs} so far):
${l.notes || "(none yet: this is the first run)"}

Do the next useful step now. Use your tools where they help. Do not ask the user questions; make sensible choices and note them.
Finish with exactly one of these lines:
DONE: <what you achieved, for the user>
CONTINUE: <short notes for your next run: what you did, what is next>`;

/** Tasks, triggers and loops, run by a clock that ticks every 15 seconds. */
export class Automation {
  private file: JsonFile<{ tasks: Task[]; loops: Loop[] }>;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private started = false;

  constructor(dataDir: string, private runner: Runner, private enabled: () => boolean) {
    this.file = new JsonFile(join(dataDir, "automation.json"), { tasks: [], loops: [] });
  }

  get tasks() {
    return this.file.value.tasks;
  }
  get loops() {
    return this.file.value.loops;
  }

  start() {
    if (this.timer) return;
    const now = Date.now();
    for (const t of this.tasks) if (t.enabled && t.schedule.kind !== "startup" && (!t.nextRun || t.nextRun < now - 6 * 3600_000)) t.nextRun = nextRun(t.schedule, now, 0);
    this.file.touch();
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.timer.unref?.();
    if (!this.started) {
      this.started = true;
      setTimeout(() => void this.runStartup(), 8000).unref?.();
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.next) clearTimeout(this.next);
    this.timer = null;
  }

  status() {
    return { running: !!this.timer && this.enabled(), busy: this.busy, tasks: this.tasks.length, loops: this.loops.filter((l) => l.status === "running").length };
  }

  saveTask(x: any): Task | null {
    const schedule = normSchedule(x?.schedule);
    if (!schedule) return null;
    const action: Task["action"] =
      x?.action?.kind === "say"
        ? { kind: "say" as const, text: String(x.action.text ?? "").slice(0, 500) }
        : x?.action?.kind === "workflow" && Array.isArray(x.action.steps)
        ? { kind: "workflow" as const, steps: x.action.steps.slice(0, 12).map((s: any) => ({ action: String(s?.action ?? "").slice(0, 40), args: Object.fromEntries(Object.entries(s?.args ?? {}).map(([k, v]) => [k.slice(0, 30), String(v).slice(0, 2000)])) })).filter((s: WorkflowStep) => s.action) }
        : { kind: "prompt" as const, text: String(x?.action?.text ?? x?.prompt ?? "").slice(0, 4000) };
    if (action.kind === "workflow" ? !action.steps.length : !action.text.trim()) return null;
    const existing = this.tasks.find((t) => t.id === x.id);
    const now = Date.now();
    const t: Task = {
      id: existing?.id ?? newId("task_"),
      name: String(x.name ?? (action.kind === "workflow" ? "Workflow" : action.text)).slice(0, 80) || "Task",
      enabled: x.enabled !== false,
      characterId: String(x.characterId ?? "ada").slice(0, 40),
      schedule,
      action,
      deliver: ["inbox", "speak", "both"].includes(x.deliver) ? x.deliver : "inbox",
      ...(x.ring === "timer" || x.ring === "alarm" ? { ring: x.ring } : {}),
      createdAt: existing?.createdAt ?? now,
      lastRun: existing?.lastRun ?? 0,
      nextRun: nextRun(schedule, now, 0),
      lastResult: existing?.lastResult ?? "",
      runs: existing?.runs ?? 0,
    };
    if (existing) Object.assign(existing, t);
    else this.tasks.push(t);
    this.file.touch();
    this.soon();
    return existing ?? t;
  }

  removeTask(id: string) {
    const n = this.tasks.length;
    this.file.value.tasks = this.tasks.filter((t) => t.id !== id);
    this.file.touch();
    return this.tasks.length < n;
  }

  startLoop(x: { goal: string; characterId: string; everyMinutes?: number; maxRuns?: number }): Loop {
    const now = Date.now();
    const l: Loop = {
      id: newId("loop_"),
      goal: x.goal.slice(0, 2000),
      characterId: x.characterId.slice(0, 40),
      everyMinutes: clampInt(x.everyMinutes, 5, 60 * 24, 30),
      maxRuns: clampInt(x.maxRuns, 1, 200, 12),
      runs: 0,
      status: "running",
      notes: "",
      createdAt: now,
      lastRun: 0,
      nextRun: now + 5000,
      history: [],
    };
    this.loops.unshift(l);
    this.file.touch();
    return l;
  }

  setLoop(id: string, status: Loop["status"]): Loop | null {
    const l = this.loops.find((x) => x.id === id);
    if (!l || !["running", "paused", "done"].includes(status)) return null;
    l.status = status;
    if (status === "running") l.nextRun = Date.now() + 2000;
    this.file.touch();
    return l;
  }

  removeLoop(id: string) {
    const n = this.loops.length;
    this.file.value.loops = this.loops.filter((l) => l.id !== id);
    this.file.touch();
    return this.loops.length < n;
  }

  async runTaskNow(id: string): Promise<string> {
    const t = this.tasks.find((x) => x.id === id);
    if (!t) throw Object.assign(new Error("unknown task"), { status: 404 });
    return this.runTask(t);
  }

  private async runStartup() {
    if (!this.enabled()) return;
    for (const t of this.tasks.filter((t) => t.enabled && t.schedule.kind === "startup")) await this.runTask(t).catch(() => "");
  }

  private async runTask(t: Task): Promise<string> {
    const label = `task: ${t.name}`;
    let result: string;
    let ok = true;
    try {
      result =
        t.action.kind === "say" ? t.action.text : t.action.kind === "prompt" ? await this.runner.prompt(t.characterId, t.action.text, label) : await this.runner.workflow(t.characterId, t.action.steps, label);
    } catch (e) {
      ok = false;
      result = `Failed: ${(e as Error).message}`;
    }
    t.lastRun = Date.now();
    t.runs++;
    t.lastResult = truncate(result, 2000);
    t.nextRun = nextRun(t.schedule, t.lastRun, t.lastRun);
    if (!t.nextRun && t.schedule.kind === "once") t.enabled = false;
    this.file.touch();
    this.runner.audit(label, { schedule: t.schedule }, result, ok);
    this.runner.deliver({ title: t.name, body: result, characterId: t.characterId, source: "task", speak: t.deliver !== "inbox", inbox: t.deliver !== "speak", ...(t.ring ? { ring: t.ring } : {}) });
    return result;
  }

  private async runLoop(l: Loop) {
    const label = `loop: ${truncate(l.goal, 60)}`;
    l.lastRun = Date.now();
    l.runs++;
    let text: string;
    try {
      text = await this.runner.prompt(l.characterId, LOOP_PROMPT(l), label);
    } catch (e) {
      text = `CONTINUE: the last run failed (${(e as Error).message}).`;
    }
    const done = /(^|\n)\s*DONE:\s*([\s\S]*)$/i.exec(text);
    const cont = /(^|\n)\s*CONTINUE:\s*([\s\S]*)$/i.exec(text);
    l.history.unshift({ ts: l.lastRun, text: truncate(text, 1500) });
    l.history.length = Math.min(l.history.length, 20);
    if (done) {
      l.status = "done";
      this.runner.deliver({ title: `Loop finished: ${truncate(l.goal, 80)}`, body: done[2].trim(), characterId: l.characterId, source: "loop", speak: false, inbox: true });
    } else {
      l.notes = truncate(`${l.notes ? l.notes + "\n" : ""}Run ${l.runs}: ${(cont?.[2] ?? text).trim()}`, 3000);
      if (l.runs >= l.maxRuns) {
        l.status = "done";
        this.runner.deliver({ title: `Loop stopped after ${l.runs} runs: ${truncate(l.goal, 70)}`, body: l.notes, characterId: l.characterId, source: "loop", speak: false, inbox: true });
      }
    }
    l.nextRun = l.lastRun + l.everyMinutes * 60_000;
    this.file.touch();
    this.runner.audit(label, { run: l.runs }, text, true);
  }

  async tick() {
    if (this.busy || !this.enabled()) return;
    this.busy = true;
    try {
      const now = Date.now();
      for (const t of this.tasks) if (t.enabled && t.nextRun && t.nextRun <= now) await this.runTask(t);
      for (const l of this.loops) if (l.status === "running" && l.nextRun <= now) await this.runLoop(l);
    } catch (e) {
      log.warn("automation:", (e as Error).message);
    } finally {
      this.busy = false;
      this.soon();
    }
  }

  private next: NodeJS.Timeout | null = null;
  /** The clock looks every 15 seconds; whatever is due before the next look gets a timer of its own, to the second. */
  private soon() {
    if (!this.timer) return;
    const now = Date.now();
    const due = Math.min(...this.tasks.filter((t) => t.enabled && t.nextRun > now && t.nextRun < now + 16_000).map((t) => t.nextRun));
    if (!Number.isFinite(due)) return;
    if (this.next) clearTimeout(this.next);
    this.next = setTimeout(() => void this.tick(), due - now + 20);
    this.next.unref?.();
  }

  flush() {
    this.file.flush();
  }
}
