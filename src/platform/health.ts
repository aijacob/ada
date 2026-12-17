/**
 * Troubleshoot: ADA checks herself (her brain, speech, the screen helper, email, memory use),
 * explains what's wrong in plain words, and fixes what she can, on request or by herself
 * every few minutes. Nothing here changes your files or settings beyond ADA's own state.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { freemem, totalmem } from "node:os";
import { join } from "node:path";
import { recentProblems } from "../util/misc.js";

export type CheckState = "ok" | "warn" | "fail" | "skip";

export interface Check {
  id: string;
  title: string;
  state: CheckState;
  detail: string;
  /** A repair ADA can run for this one. */
  fix?: { id: string; label: string };
  ms?: number;
}

export interface HealthDeps {
  brains: () => { id: string; kind: string; label: string; enabled: boolean; baseUrl: string; model: string; usable: boolean }[];
  /** Which brain answered last, and whether the chain is down to the offline one. */
  brainNow: () => { label: string; offline: boolean };
  webDir: string;
  desktop: boolean;
  /** The warm PowerShell helper (Windows). */
  ps?: { alive: boolean; broken: number; started: number; served: number; ping: () => Promise<number> };
  screen?: () => Promise<number>;
  mailAccounts: () => number;
  setup: () => { state: string; text: string };
  logFile?: string;
}

const time = async <T>(fn: () => Promise<T>): Promise<[T | null, number, string]> => {
  const t = performance.now();
  try {
    const r = await fn();
    return [r, Math.round(performance.now() - t), ""];
  } catch (e) {
    return [null, Math.round(performance.now() - t), (e as Error).message];
  }
};

const isLocal = (u: string) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(u);

export async function runChecks(d: HealthDeps): Promise<Check[]> {
  const out: Check[] = [];

  // the brain: is a real model answering, and how quickly?
  const brains = d.brains().filter((b) => b.enabled && b.kind !== "offline");
  const usable = brains.filter((b) => b.usable);
  const now = d.brainNow();
  if (!usable.length) out.push({ id: "brain", title: "Brain", state: "fail", detail: "No brain is set up, so ADA can only follow simple commands. The local brain sets itself up on the desktop app; or add a cloud key in Settings › Brains.", fix: { id: "brain-setup", label: "Set up the local brain" } });
  else if (now.offline) out.push({ id: "brain", title: "Brain", state: "fail", detail: `Every brain failed just now, so ADA fell back to simple commands. Last tried: ${usable.map((b) => b.label).join(", ")}.`, fix: { id: "brain-restart", label: "Restart the brain" } });
  else out.push({ id: "brain", title: "Brain", state: "ok", detail: `Answering with ${now.label}.` });

  const local = usable.find((b) => b.kind === "openai" && isLocal(b.baseUrl));
  if (local) {
    const root = local.baseUrl.replace(/\/v1\/?$/, "").replace(/\/+$/, "");
    const [tags, ms, err] = await time(async () => {
      const r = await fetch(`${root}/api/tags`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return ((await r.json()) as any).models?.map((m: any) => String(m.name)) as string[];
    });
    if (!tags) {
      out.push({ id: "local-brain", title: "Local brain (Ollama)", state: "fail", detail: `Not running (${err}).`, fix: { id: "brain-restart", label: "Start it" }, ms });
      // the brain that would answer next is this one: it can't
      const b = out.find((c) => c.id === "brain");
      if (b && b.state === "ok" && now.label === local.label) Object.assign(b, { state: "fail", detail: `${local.label} isn't running, so ADA falls back to simple commands.`, fix: { id: "brain-restart", label: "Start it" } });
    }
    else {
      const has = tags.some((t) => t === local.model || t.replace(/:latest$/, "") === local.model);
      out.push(has ? { id: "local-brain", title: "Local brain (Ollama)", state: "ok", detail: `Running, with ${local.model}.`, ms } : { id: "local-brain", title: "Local brain (Ollama)", state: "fail", detail: `Running, but the model ${local.model} isn't downloaded.`, fix: { id: "brain-setup", label: "Get the model" }, ms });
      // a first-word timing, with the model kept loaded
      if (has) {
        const [, t2, e2] = await time(async () => {
          const r = await fetch(`${root}/api/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: local.model, prompt: "Say OK.", stream: false, keep_alive: "3h", options: { num_predict: 3 } }), signal: AbortSignal.timeout(90_000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          await r.json();
        });
        out.push(e2 ? { id: "brain-speed", title: "Brain speed", state: "fail", detail: `The model didn't answer (${e2}).`, fix: { id: "brain-restart", label: "Restart the brain" }, ms: t2 } : { id: "brain-speed", title: "Brain speed", state: t2 > 8000 ? "warn" : "ok", detail: t2 > 8000 ? `A short answer took ${(t2 / 1000).toFixed(1)} s. Loading the model the first time is slow; after that it stays loaded. If it's always slow, choose a smaller model in Settings › Brains.` : `A short answer took ${(t2 / 1000).toFixed(1)} s.`, ms: t2 });
      }
    }
  }
  const setup = d.setup();
  if (setup.state === "failed") out.push({ id: "setup", title: "Local brain setup", state: "fail", detail: setup.text, fix: { id: "brain-setup", label: "Try again" } });
  else if (["downloading", "installing", "pulling", "starting", "checking"].includes(setup.state)) out.push({ id: "setup", title: "Local brain setup", state: "warn", detail: setup.text });

  // speech built into the app
  const models = join(d.webDir, "models", "manifest.json");
  const ort = join(d.webDir, "ort", "ort-wasm-simd-threaded.jsep.wasm");
  if (d.desktop) out.push(existsSync(models) && existsSync(ort) ? { id: "speech", title: "Speech (built in)", state: "ok", detail: "Listening and the natural voice run on this computer." } : { id: "speech", title: "Speech (built in)", state: "fail", detail: "The speech files are missing from this install. Reinstall ADA from the latest release." });

  // the screen helper on Windows
  if (d.ps) {
    const [ms, , err] = await time(() => d.ps!.ping());
    if (err) out.push({ id: "screen-helper", title: "Screen and keyboard helper", state: "fail", detail: `Not responding (${err}).`, fix: { id: "ps-restart", label: "Restart it" } });
    else out.push({ id: "screen-helper", title: "Screen and keyboard helper", state: (ms ?? 0) > 1500 ? "warn" : d.ps.broken ? "warn" : "ok", detail: `${d.ps.broken ? "It had trouble earlier and was restarted. " : ""}Answers in ${ms} ms.`, fix: d.ps.broken ? { id: "ps-restart", label: "Restart it" } : undefined, ms: ms ?? undefined });
  }
  if (d.screen) {
    const [ms, , err] = await time(d.screen);
    out.push(err ? { id: "screen", title: "Seeing the screen", state: "fail", detail: err } : { id: "screen", title: "Seeing the screen", state: (ms ?? 0) > 2500 ? "warn" : "ok", detail: `Reads what's open in ${ms} ms.` });
  }

  // email
  const mail = d.mailAccounts();
  out.push(mail ? { id: "email", title: "Email", state: "ok", detail: `${mail} account${mail > 1 ? "s" : ""} connected (test them in Settings › Hands).` } : { id: "email", title: "Email", state: "skip", detail: "No account connected: ADA sends through Gmail in your browser instead." });

  // the computer itself
  const freeGB = freemem() / 1024 ** 3;
  const totalGB = totalmem() / 1024 ** 3;
  const rss = process.memoryUsage().rss / 1024 ** 2;
  out.push({ id: "memory", title: "Computer memory", state: freeGB < 1.5 ? "warn" : "ok", detail: `${freeGB.toFixed(1)} of ${totalGB.toFixed(0)} GB free. ADA's own process uses ${Math.round(rss)} MB.${freeGB < 1.5 ? " Memory is tight: close some apps, or choose Light performance and a smaller brain." : ""}` });

  // anything that went wrong lately
  const recent = recentProblems.filter((p) => Date.now() - p.ts < 30 * 60_000);
  out.push(recent.length ? { id: "errors", title: "Recent problems", state: recent.some((p) => p.level === "error") ? "fail" : "warn", detail: recent.slice(-5).map((p) => p.text).join(" · ") } : { id: "errors", title: "Recent problems", state: "ok", detail: "Nothing in the last 30 minutes." });
  return out;
}

/** A plain-text report to copy or attach to a bug report (no keys, no passwords). */
export function report(checks: Check[], d: { version: string; platform: string; logFile?: string }): string {
  const lines = [`ADA ${d.version} on ${d.platform}`, `Checked ${new Date().toISOString()}`, ""];
  for (const c of checks) lines.push(`[${c.state.toUpperCase()}] ${c.title}: ${c.detail}${c.ms !== undefined ? ` (${c.ms} ms)` : ""}`);
  const recent = recentProblems.slice(-25);
  if (recent.length) lines.push("", "Recent problems:", ...recent.map((p) => `${new Date(p.ts).toISOString()} ${p.level}: ${p.text}`));
  if (d.logFile && existsSync(d.logFile)) {
    try {
      const size = statSync(d.logFile).size;
      const tail = readFileSync(d.logFile, "utf8").slice(Math.max(0, size - 6000)).split("\n").slice(-40);
      lines.push("", "Log (last lines):", ...tail);
    } catch {
      /* no log */
    }
  }
  // never let a secret slip into a report
  return lines.join("\n").replace(/(api[_-]?key|token|password|secret)(["'\s:=]+)[^\s"',]+/gi, "$1$2••••");
}

/** One sentence ADA can say about the result. */
export function summary(checks: Check[], fixed: string[]): string {
  const bad = checks.filter((c) => c.state === "fail");
  const warn = checks.filter((c) => c.state === "warn");
  const bad0 = checks.filter((c) => c.state === "fail");
  const did = fixed.length ? (bad0.length ? ` I tried: ${fixed.join(", ")}.` : ` I fixed: ${fixed.join(", ")}.`) : "";
  if (!bad.length && !warn.length) return `Everything checks out.${did}`;
  if (!bad.length) return `Mostly fine. Worth a look: ${warn.map((c) => c.title.toLowerCase()).join(", ")}.${did}`;
  return `${bad.length} problem${bad.length > 1 ? "s" : ""}: ${bad.map((c) => `${c.title.toLowerCase()} (${c.detail.split(". ")[0].replace(/\.$/, "")})`).join("; ")}.${did}`;
}
