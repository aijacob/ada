/**
 * The local brain sets itself up: on first launch the desktop app makes sure Ollama is
 * installed and running and has a model that suits this computer, so ADA can really talk
 * with no API key and no account. Progress is shown in ADA's window; it can be turned off
 * in Settings, and it never runs twice at once.
 *
 *   Windows  downloads the official installer from ollama.com, checks its signature, installs
 *            it for this user only (no admin prompt), then starts it
 *   macOS    downloads the official app, checks its signature, puts it in ~/Applications
 *   Linux    starts Ollama if it is installed; installing it needs your password, so ADA shows
 *            the one command to run instead
 */
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type SetupState = "idle" | "checking" | "downloading" | "installing" | "starting" | "pulling" | "ready" | "failed" | "manual" | "off";

export interface SetupStatus {
  state: SetupState;
  /** 0..100 while downloading or pulling */
  pct?: number;
  /** One line for the window */
  text: string;
  model?: string;
  error?: string;
}

/** The model to pull for this much memory: big enough to be useful, small enough to stay quick. */
export function modelForMemory(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 15) return "qwen2.5:7b";
  if (gb >= 7) return "qwen2.5:3b";
  return "qwen2.5:1.5b";
}

const DOWNLOADS = {
  win32: "https://ollama.com/download/OllamaSetup.exe",
  darwin: "https://ollama.com/download/Ollama-darwin.zip",
} as Record<string, string>;

/** Where an installed Ollama lives, without running anything. */
export function findOllama(): string | null {
  const onPath = whichSync("ollama");
  if (onPath) return onPath;
  const home = homedir();
  const candidates =
    process.platform === "win32"
      ? [join(process.env.LOCALAPPDATA || join(home, "AppData", "Local"), "Programs", "Ollama", "ollama.exe"), join(process.env.ProgramFiles || "C:\\Program Files", "Ollama", "ollama.exe")]
      : process.platform === "darwin"
        ? [join(home, "Applications", "Ollama.app", "Contents", "Resources", "ollama"), "/Applications/Ollama.app/Contents/Resources/ollama", "/usr/local/bin/ollama", "/opt/homebrew/bin/ollama"]
        : ["/usr/local/bin/ollama", "/usr/bin/ollama", join(home, ".local", "bin", "ollama")];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const apiRoot = (baseUrl: string) => baseUrl.replace(/\/v1\/?$/, "").replace(/\/+$/, "");

async function up(root: string): Promise<boolean> {
  try {
    const r = await fetch(`${root}/api/version`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function models(root: string): Promise<string[]> {
  try {
    const r = await fetch(`${root}/api/tags`, { signal: AbortSignal.timeout(4000) });
    const j: any = await r.json();
    return (j.models ?? []).map((m: any) => String(m.name ?? m.model ?? ""));
  } catch {
    return [];
  }
}

function run(cmd: string, args: string[], timeoutMs = 600_000): Promise<{ code: number; out: string }> {
  return new Promise((ok) => {
    let out = "";
    const child = spawn(cmd, args, { windowsHide: true, shell: false });
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.once("error", (e) => (clearTimeout(t), ok({ code: -1, out: String(e) })));
    child.once("close", (code) => (clearTimeout(t), ok({ code: code ?? -1, out })));
  });
}

/**
 * Is this download genuine? Windows: a valid Authenticode signature from Ollama.
 * macOS: a valid code signature that Gatekeeper accepts as a notarized Developer ID app.
 */
async function genuine(path: string): Promise<boolean> {
  if (process.platform === "win32") {
    const out = await new Promise<string>((ok) => {
      let o = "";
      const c = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", '$s = Get-AuthenticodeSignature -LiteralPath $env:ADA_FILE; "$($s.Status)|$($s.SignerCertificate.Subject)"'], { windowsHide: true, env: { ...process.env, ADA_FILE: path } });
      c.stdout.on("data", (d) => (o += d));
      c.once("error", () => ok(""));
      c.once("close", () => ok(o.trim()));
    });
    return /^Valid\|.*Ollama/i.test(out);
  }
  if (process.platform === "darwin") {
    const v = await run("codesign", ["--verify", "--deep", "--strict", path], 120_000);
    if (v.code !== 0) return false;
    const g = await run("spctl", ["--assess", "--type", "execute", "-vv", path], 120_000);
    return g.code === 0 && /accepted/i.test(g.out) && /Notarized Developer ID/i.test(g.out);
  }
  return false;
}

/** Where a program lives on PATH, without running anything. */
function whichSync(cmd: string): string | null {
  const exts = process.platform === "win32" ? (process.env.PATHEXT || ".EXE;.CMD").split(";") : [""];
  for (const dir of (process.env.PATH || process.env.Path || "").split(process.platform === "win32" ? ";" : ":")) {
    for (const ext of exts) {
      const p = join(dir, cmd + ext.toLowerCase());
      try {
        if (dir && statSync(p).isFile()) return p;
      } catch {
        /* keep looking */
      }
    }
  }
  return null;
}

async function download(url: string, dest: string, onPct: (p: number) => void) {
  const r = await fetch(url, { redirect: "follow" });
  if (!r.ok || !r.body) throw new Error(`download failed (HTTP ${r.status})`);
  const total = Number(r.headers.get("content-length") || 0);
  let got = 0;
  let last = -1;
  const body = Readable.fromWeb(r.body as any);
  body.on("data", (c: Buffer) => {
    got += c.length;
    const p = total ? Math.floor((got / total) * 100) : 0;
    if (p !== last) (last = p), onPct(p);
  });
  await pipeline(body, createWriteStream(dest));
  if (total && statSync(dest).size !== total) throw new Error("the download was cut short");
}

/** Start the Ollama server in the background (it keeps running after ADA closes, like the official app). */
function startServer(bin: string) {
  const child = spawn(bin, ["serve"], { detached: true, stdio: "ignore", windowsHide: true, shell: false });
  child.on("error", () => {});
  child.unref();
}

async function waitUp(root: string, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await up(root)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function pull(root: string, model: string, onPct: (p: number, text: string) => void) {
  const r = await fetch(`${root}/api/pull`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, stream: true }) });
  if (!r.ok || !r.body) throw new Error(`pull failed (HTTP ${r.status})`);
  const dec = new TextDecoder();
  let buf = "";
  for await (const chunk of r.body as any as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      if (j.total && j.completed !== undefined) onPct(Math.floor((j.completed / j.total) * 100), String(j.status ?? ""));
      else onPct(-1, String(j.status ?? ""));
    }
  }
}

export interface EnsureOptions {
  /** The Ollama brain's base URL (http://127.0.0.1:11434/v1) */
  baseUrl: string;
  /** The model the brain is set to use; replaced with one that suits this computer if it isn't there */
  model: string;
  onStatus: (s: SetupStatus) => void;
  /** Install Ollama if it's missing (otherwise only start it and pull) */
  install: boolean;
}

let running: Promise<SetupStatus> | null = null;

/** Make sure a local brain is installed, running and has a model. Returns the model to use. */
export function ensureLocalBrain(o: EnsureOptions): Promise<SetupStatus> {
  running ??= doEnsure(o).finally(() => (running = null));
  return running;
}

async function doEnsure(o: EnsureOptions): Promise<SetupStatus> {
  const root = apiRoot(o.baseUrl);
  const say = (s: SetupStatus) => (o.onStatus(s), s);
  // only set up a brain on this computer, never a remote one
  if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(root)) return say({ state: "off", text: "The local brain points at another computer; nothing to set up here." });
  say({ state: "checking", text: "Checking the local brain…" });
  try {
    if (!(await up(root))) {
      let bin = findOllama();
      if (!bin) {
        if (!o.install) return say({ state: "off", text: "Ollama isn't installed." });
        const url = DOWNLOADS[process.platform];
        if (!url) return say({ state: "manual", text: "To give ADA a local brain, install Ollama with: curl -fsSL https://ollama.com/install.sh | sh" });
        const dir = join(tmpdir(), "ada-setup");
        mkdirSync(dir, { recursive: true });
        const file = join(dir, process.platform === "win32" ? "OllamaSetup.exe" : "Ollama-darwin.zip");
        await download(url, file, (p) => say({ state: "downloading", pct: p, text: `Downloading the local brain (Ollama)… ${p}%` }));
        say({ state: "installing", text: "Installing the local brain…" });
        if (process.platform === "win32") {
          if (!(await genuine(file))) throw new Error("the downloaded installer isn't signed by Ollama, so ADA didn't run it");
          // per-user install, no admin prompt, no windows
          const r = await run(file, ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/SP-"], 15 * 60_000);
          if (r.code !== 0) throw new Error(`the installer stopped (code ${r.code})`);
        } else {
          const apps = join(homedir(), "Applications");
          mkdirSync(apps, { recursive: true });
          rmSync(join(dir, "Ollama.app"), { recursive: true, force: true });
          const r = await run("ditto", ["-x", "-k", file, dir], 10 * 60_000);
          if (r.code !== 0) throw new Error("couldn't unpack Ollama");
          if (!(await genuine(join(dir, "Ollama.app")))) throw new Error("the downloaded app isn't signed by Ollama, so ADA didn't install it");
          rmSync(join(apps, "Ollama.app"), { recursive: true, force: true });
          const mv = await run("ditto", [join(dir, "Ollama.app"), join(apps, "Ollama.app")], 10 * 60_000);
          if (mv.code !== 0) throw new Error("couldn't put Ollama in Applications");
        }
        rmSync(file, { force: true });
        bin = findOllama();
        if (!bin) throw new Error("Ollama installed, but ADA can't find it");
      }
      say({ state: "starting", text: "Starting the local brain…" });
      // the Windows installer starts it by itself; give that a moment before starting another
      if (!(await waitUp(root, 6000))) {
        startServer(bin);
        if (!(await waitUp(root, 30_000))) throw new Error("Ollama didn't start");
      }
    }
    const have = await models(root);
    const has = (m: string) => have.some((x) => x === m || x === `${m}:latest` || x.replace(/:latest$/, "") === m);
    let model = o.model;
    if (!has(model)) {
      // the configured model isn't there: pull one that suits this computer's memory
      const fit = modelForMemory(totalmem());
      model = has(fit) ? fit : model && model !== "qwen2.5:7b" ? model : fit;
      if (!has(model)) {
        say({ state: "pulling", pct: 0, model, text: `Getting the ${model} model…` });
        await pull(root, model, (p, status) => say({ state: "pulling", pct: p < 0 ? undefined : p, model, text: p < 0 ? `Getting the ${model} model: ${status}` : `Getting the ${model} model… ${p}%` }));
      }
    }
    return say({ state: "ready", model, text: `The local brain is ready (${model}).` });
  } catch (e) {
    return say({ state: "failed", text: `The local brain couldn't be set up: ${(e as Error).message}. You can install Ollama from ollama.com/download and ADA will use it.`, error: (e as Error).message });
  }
}
