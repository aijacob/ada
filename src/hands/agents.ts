/**
 * Coding agents on this computer (Claude Code, Codex, Gemini CLI, Antigravity, or your own):
 * ADA finds the ones installed, hands one a job in a project folder, lets it work in the
 * background, and tells you when it's done. The job text always goes in on stdin, never on a
 * command line, so nothing in it can be read as a shell command.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { newId } from "../util/misc.js";

export interface AgentSpec {
  id: string;
  label: string;
  /** Program name looked up on PATH, or a full path. */
  command: string;
  /** Fixed arguments. The job goes in on stdin. */
  args: string[];
}

export const KNOWN_AGENTS: AgentSpec[] = [
  { id: "claude", label: "Claude Code", command: "claude", args: ["-p"] },
  { id: "codex", label: "Codex", command: "codex", args: ["exec", "-"] },
  { id: "gemini", label: "Gemini CLI", command: "gemini", args: [] },
  { id: "agy", label: "Antigravity", command: "agy", args: ["-p"] },
];

export interface AgentsSettings {
  /** Your own agents: any program that takes a job on stdin and prints its answer. */
  custom: AgentSpec[];
  /** Which agent to use when you don't name one. Empty = the first one installed. */
  primary: string;
  /** Folders whose sub-folders are projects ("in the website project"). */
  projectRoots: string[];
  /** Stop a job after this many minutes. */
  timeoutMinutes: number;
}

export const DEFAULT_AGENTS: AgentsSettings = { custom: [], primary: "", projectRoots: [], timeoutMinutes: 20 };

const SLUG = /^[a-z0-9][a-z0-9_-]{0,30}$/;

export function normAgents(x: any): AgentsSettings {
  const custom: AgentSpec[] = (Array.isArray(x?.custom) ? x.custom : [])
    .filter((c: any) => c && typeof c.command === "string" && c.command.trim() && SLUG.test(String(c.id ?? "")))
    .map((c: any) => ({
      id: String(c.id),
      label: String(c.label || c.id).slice(0, 40),
      command: String(c.command).trim().slice(0, 300),
      args: (Array.isArray(c.args) ? c.args : []).map((a: unknown) => String(a).slice(0, 200)).slice(0, 12),
    }))
    .slice(0, 10);
  return {
    custom,
    primary: typeof x?.primary === "string" ? x.primary.slice(0, 30) : "",
    projectRoots: (Array.isArray(x?.projectRoots) ? x.projectRoots : []).filter((p: unknown) => typeof p === "string" && p.length < 400).slice(0, 10),
    timeoutMinutes: Math.max(1, Math.min(120, Math.round(Number(x?.timeoutMinutes) || DEFAULT_AGENTS.timeoutMinutes))),
  };
}

/** Where a program lives on PATH, without running anything. */
export function whichSync(cmd: string, env: NodeJS.ProcessEnv = process.env): string | null {
  if (isAbsolute(cmd)) return existsSync(cmd) ? cmd : null;
  const exts = process.platform === "win32" ? (env.PATHEXT || ".COM;.EXE;.BAT;.CMD").split(";").map((e) => e.toLowerCase()) : [""];
  for (const dir of (env.PATH || env.Path || "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const p = join(dir, cmd + ext);
      try {
        if (statSync(p).isFile()) return p;
      } catch {
        /* keep looking */
      }
    }
  }
  return null;
}

export interface FoundAgent extends AgentSpec {
  path: string;
}

/** The agents that are actually installed, known ones first, then yours. */
export function detectAgents(s: AgentsSettings, env: NodeJS.ProcessEnv = process.env): FoundAgent[] {
  const out: FoundAgent[] = [];
  for (const a of [...KNOWN_AGENTS, ...s.custom]) {
    const path = whichSync(a.command, env);
    if (path && !out.some((o) => o.id === a.id)) out.push({ ...a, path });
  }
  return out;
}

/** Pick by name ("claude", "codex", "Gemini"), else the primary, else the first installed. */
export function pickAgent(found: FoundAgent[], want: string | undefined, primary: string): FoundAgent | null {
  const w = (want ?? "").toLowerCase().trim();
  if (w) {
    const hit = found.find((a) => a.id === w || a.label.toLowerCase() === w || a.label.toLowerCase().includes(w) || w.includes(a.id));
    if (hit) return hit;
    return null;
  }
  return found.find((a) => a.id === primary) ?? found[0] ?? null;
}

const isProject = (p: string) => ["/.git", "/package.json", "/pyproject.toml", "/Cargo.toml", "/go.mod", "/.claude"].some((f) => existsSync(p + f));

/** Turn "the website project" or a path into a project folder. */
export function resolveProject(name: string, roots: string[]): string | null {
  const raw = name.trim().replace(/^(the|my)\s+/i, "").replace(/\s+(project|repo|repository|folder)$/i, "");
  if (!raw) return null;
  if (isAbsolute(raw) || /^~[\\/]/.test(raw)) {
    const p = resolve(raw.replace(/^~/, process.env.HOME || process.env.USERPROFILE || "~"));
    return existsSync(p) && statSync(p).isDirectory() ? p : null;
  }
  const want = raw.toLowerCase().replace(/[\s_-]+/g, "");
  let best: { p: string; score: number } | null = null;
  const consider = (dir: string, depth: number) => {
    let entries: string[] = [];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.startsWith(".") || e === "node_modules") continue;
      const p = join(dir, e);
      try {
        if (!statSync(p).isDirectory()) continue;
      } catch {
        continue;
      }
      const n = e.toLowerCase().replace(/[\s_-]+/g, "");
      const score = n === want ? 3 : n.startsWith(want) || want.startsWith(n) ? 2 : n.includes(want) ? 1 : 0;
      if (score && (!best || score > best.score || (score === best.score && isProject(p) && !isProject(best.p)))) best = { p, score };
      if (depth < 1) consider(p, depth + 1);
    }
  };
  for (const r of roots) if (existsSync(r)) consider(r, 0);
  return (best as { p: string; score: number } | null)?.p ?? null;
}

export interface AgentJob {
  id: string;
  agent: string;
  label: string;
  project: string;
  task: string;
  started: number;
  ended?: number;
  status: "running" | "done" | "failed" | "stopped";
  output: string;
  /** Where the full output is kept, for "show me that". */
  file?: string;
}

const MAX_OUT = 400_000;

/** Runs jobs and remembers the last few. */
export class AgentRunner {
  readonly jobs: AgentJob[] = [];
  private procs = new Map<string, ReturnType<typeof spawn>>();

  constructor(private outDir: string) {}

  start(a: FoundAgent, project: string, task: string, timeoutMinutes: number, onEnd: (j: AgentJob) => void): AgentJob {
    const job: AgentJob = { id: newId("job_"), agent: a.id, label: a.label, project, task, started: Date.now(), status: "running", output: "" };
    this.jobs.unshift(job);
    if (this.jobs.length > 20) this.jobs.length = 20;
    // Windows .cmd/.bat shims need a shell; the arguments are fixed and the job goes in on stdin
    const shim = process.platform === "win32" && /\.(cmd|bat)$/i.test(a.path);
    let child: ReturnType<typeof spawn>;
    try {
      child = shim
        ? spawn(`"${a.path}"`, a.args, { cwd: project, shell: true, windowsHide: true, env: process.env })
        : spawn(a.path, a.args, { cwd: project, shell: false, windowsHide: true, env: process.env });
    } catch (e) {
      job.status = "failed";
      job.output = (e as Error).message;
      job.ended = Date.now();
      queueMicrotask(() => onEnd(job));
      return job;
    }
    this.procs.set(job.id, child);
    const add = (d: Buffer) => {
      if (job.output.length < MAX_OUT) job.output += d.toString();
    };
    child.stdout?.on("data", add);
    child.stderr?.on("data", add);
    const timer = setTimeout(() => this.stop(job.id, "timed out"), timeoutMinutes * 60_000);
    timer.unref?.();
    const finish = (status: AgentJob["status"]) => {
      if (job.ended) return;
      clearTimeout(timer);
      this.procs.delete(job.id);
      job.ended = Date.now();
      if (job.status === "running") job.status = status;
      job.file = this.save(job);
      onEnd(job);
    };
    child.once("error", (e) => {
      job.output += `\n${e.message}`;
      finish("failed");
    });
    child.once("close", (code) => finish(code === 0 ? "done" : "failed"));
    child.stdin?.end(task);
    return job;
  }

  stop(id: string, why = "stopped"): boolean {
    const p = this.procs.get(id);
    const j = this.jobs.find((x) => x.id === id);
    if (!p || !j) return false;
    j.status = "stopped";
    j.output += `\n(${why})`;
    p.kill();
    return true;
  }

  stopAll() {
    for (const id of [...this.procs.keys()]) this.stop(id);
  }

  private save(j: AgentJob): string | undefined {
    try {
      mkdirSync(this.outDir, { recursive: true });
      const f = join(this.outDir, `${new Date(j.started).toISOString().replace(/[:.]/g, "-")}-${j.agent}.txt`);
      writeFileSync(f, `${j.label} in ${j.project}\nJob: ${j.task}\nStatus: ${j.status}\n\n${j.output}`);
      return f;
    } catch {
      return undefined;
    }
  }
}

/** The last paragraph or so of an agent's answer: what to read out. */
export function gist(output: string, max = 500): string {
  const clean = output.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trim();
  const paras = clean.split(/\n\s*\n/).filter((p) => p.trim());
  const last = paras[paras.length - 1] ?? "";
  return last.length > max ? last.slice(0, max).replace(/\s+\S*$/, "") + "…" : last;
}
