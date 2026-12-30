import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The desktop: screenshots, the mouse, the keyboard, windows, the clipboard and media keys.
 *
 * Windows uses PowerShell with user32 and UI Automation, macOS uses screencapture and
 * System Events (ADA needs Accessibility and Screen Recording permission), Linux uses
 * xdotool and whichever screenshot tool is installed. Inside the desktop app the screen
 * is captured by the app itself, which works everywhere with no extra tools.
 *
 * Every value is passed to the scripts through environment variables or argv, never
 * pasted into script text, so nothing the model says can change what a script does.
 */

export interface Capture {
  /** Full-resolution PNG. */
  png: Buffer;
  /** Smaller JPEG for the brain to look at. */
  jpeg?: Buffer;
  /** Size of the JPEG (or PNG when there is no JPEG). */
  width: number;
  height: number;
  /** The screen in the units the mouse uses (pixels on Windows and Linux, points on a Mac). */
  pointW: number;
  pointH: number;
  /** A tiny grey thumbnail of the screen, used to tell whether anything changed. */
  sig?: Buffer;
  /** Only one app's window was captured (private mode): positions don't map to the screen. */
  windowOnly?: boolean;
}

/** A drawing on the screen, in the mouse's units. */
export interface Mark {
  shape: "circle" | "box" | "arrow" | "text" | "tag";
  x: number;
  y: number;
  w?: number;
  h?: number;
  x2?: number;
  y2?: number;
  text?: string;
}

export type OrbState = "idle" | "listening" | "thinking" | "working" | "guide" | "paused" | "error" | "done";

export interface DesktopHooks {
  /** Capture the primary screen without ADA's own window in it; with app, only that app's window. */
  capture?: (o?: { app?: string; sigOnly?: boolean }) => Promise<Capture>;
  /** Step out of the way (go compact, give focus back) before acting on another app. */
  stepAside?: () => Promise<void>;
  /** Where the pointer is now, in the mouse's units. */
  pointer?: () => { x: number; y: number };
  /** Seconds since the mouse or keyboard was last touched. */
  idle?: () => number;
  /** Move the on-screen companion (x, y in the mouse's units) and set what it is doing. */
  orb?: (o: { state: OrbState; x?: number; y?: number; label?: string; speed?: number }) => void;
  /** Draw marks over the screen (mouse units): circles, boxes, arrows and notes. An empty list clears them. */
  draw?: (marks: Mark[], seconds: number) => void;
  /** Cut a region out of a PNG and return a JPEG at most maxW wide. */
  crop?: (png: Buffer, r: { x: number; y: number; w: number; h: number }, maxW: number) => Promise<{ jpeg: Buffer; width: number; height: number }>;
}

/** How ADA drives the computer. Mirrors hands.pilot in the config. */
export interface Pilot {
  /** background: the pointer is put back after every click; drive: ADA moves the real mouse. */
  mode: "background" | "drive";
  /** Plan and point, but never click or type. */
  dryRun: boolean;
  /** Only point at things and explain; never act. */
  guide: boolean;
  /** When set, ADA only ever sees this app's window. */
  privateApp: string;
  /** Seconds to wait (with Cancel and Now) before risky actions that are always allowed. 0 = ask every time. */
  countdown: number;
  /** In drive mode, moving the mouse yourself pauses ADA. assistive tolerates head pointers and tremor. */
  stopOnInput: "normal" | "assistive" | "off";
  /** Send a new picture to the brain only when the screen changed. */
  skipUnchanged: boolean;
  /** Live: always listening (no wake word), and ADA looks at the screen when you say "this" or "here". */
  live: boolean;
  /** How fast the pointer travels in drive style: slow enough to follow, or straight there. */
  pointerSpeed: "slow" | "normal" | "fastest";
  /** Keep the pictures ADA takes to look at the screen on disk. Off: they live only in memory and vanish. */
  keepScreens: boolean;
  /** Show ADA's answers and steps as captions on the screen when her window is out of the way. */
  captions: boolean;
  /** Caption and drawing colours. */
  overlayText: string;
  overlayBg: string;
}

export const DEFAULT_PILOT: Pilot = { mode: "background", dryRun: false, guide: false, privateApp: "", countdown: 4, stopOnInput: "normal", skipUnchanged: true, live: true, pointerSpeed: "normal", keepScreens: false, captions: true, overlayText: "#f4ecff", overlayBg: "#120822" };

const state: {
  shotDir: string;
  hooks: DesktopHooks;
  last: { width: number; height: number; pointW: number; pointH: number; windowOnly?: boolean } | null;
  lastPng: Buffer | null;
  lastSig: Buffer | null;
  pilot: Pilot;
  stopped: string;
  expect: { x: number; y: number } | null;
} = {
  shotDir: join(tmpdir(), "ada-shots"),
  hooks: {},
  last: null,
  lastPng: null,
  lastSig: null,
  pilot: { ...DEFAULT_PILOT },
  stopped: "",
  expect: null,
};

export function configureDesktop(o: { shotDir?: string; hooks?: DesktopHooks }) {
  if (o.shotDir) state.shotDir = o.shotDir;
  if (o.hooks) state.hooks = { ...state.hooks, ...o.hooks };
}

export function setPilot(p: Partial<Pilot> | undefined) {
  state.pilot = { ...DEFAULT_PILOT, ...(p ?? {}) };
}
export const pilot = () => state.pilot;

/** Show the companion. Quietly does nothing outside the desktop app. */
export function orb(s: OrbState, at?: [number, number], label?: string) {
  try {
    const speed = state.pilot.pointerSpeed === "slow" ? 700 : state.pilot.pointerSpeed === "fastest" ? 90 : 380;
    state.hooks.orb?.({ state: s, x: at?.[0], y: at?.[1], label, speed });
  } catch {
    /* the overlay is a nicety */
  }
}

/**
 * Draw on the screen: circle where to click, box an area, an arrow, a note. Positions come from
 * the last look (image pixels). Nothing is clicked. An empty list clears the drawings.
 */
export function annotate(raw: unknown, seconds = 12): string {
  const list = Array.isArray(raw) ? raw.slice(0, 12) : [];
  if (!state.hooks.draw) return "Drawing on the screen needs the ADA desktop app.";
  if (!list.length) {
    state.hooks.draw([], 0);
    return "Cleared the drawings.";
  }
  const marks: Mark[] = list.map((m: any) => {
    const shape = ["circle", "box", "arrow", "text"].includes(m?.shape) ? m.shape : "circle";
    const [x, y] = toScreen(num(m.x, "x"), num(m.y, "y"));
    const mark: Mark = { shape, x, y, text: m.text ? String(m.text).slice(0, 140) : undefined };
    if (shape === "box" || shape === "circle") {
      const [x2, y2] = toScreen(num(m.x, "x") + Math.max(8, Number(m.w) || 40), num(m.y, "y") + Math.max(8, Number(m.h) || 40));
      mark.w = x2 - x;
      mark.h = y2 - y;
      if (shape === "circle" && !m.w) {
        // a circle given by its centre: draw it round the point
        mark.x = x - mark.w / 2;
        mark.y = y - mark.h / 2;
      }
    }
    if (shape === "arrow") [mark.x2, mark.y2] = toScreen(num(m.x2, "x2"), num(m.y2, "y2"));
    return mark;
  });
  state.hooks.draw(marks, Math.max(2, Math.min(60, seconds || 12)));
  return `Drew ${marks.length} mark${marks.length === 1 ? "" : "s"} on the screen.`;
}

/** Stop everything ADA is doing on the screen (Esc twice, the Stop button, or your own mouse). */
export function stop(reason = "Stopped.") {
  state.stopped = reason;
  if (numbered.length) hideNumbers();
  orb("paused", undefined, reason);
}

/** A new request from the user: clear any stop, and remember where the pointer is. */
export function beginRun() {
  state.stopped = "";
  state.expect = state.hooks.pointer?.() ?? null;
}

export const isStopped = () => !!state.stopped;

/** Before every action: honour a stop, and in drive mode notice if the user moved the mouse. */
export function guard() {
  if (state.stopped) throw new Error(`${state.stopped} Say "carry on" when you want me to continue.`);
  const p = state.pilot;
  if (p.mode === "drive" && p.stopOnInput !== "off" && state.expect && state.hooks.pointer) {
    const now = state.hooks.pointer();
    const tol = p.stopOnInput === "assistive" ? 80 : 8;
    if (Math.abs(now.x - state.expect.x) > tol || Math.abs(now.y - state.expect.y) > tol) {
      stop("You moved the mouse, so I paused.");
      throw new Error(state.stopped + ' Say "carry on" when you want me to continue.');
    }
  }
}

/** After an action: remember where the pointer is now, so a later move can be told apart. */
function settle() {
  state.expect = state.hooks.pointer?.() ?? state.expect;
}

export const shotDir = () => state.shotDir;

const OS = process.platform;

// ---------------------------------------------------------------- process helpers

export function exec(cmd: string, args: string[], o: { env?: Record<string, string>; input?: string; timeout?: number } = {}): Promise<string> {
  return new Promise((ok, fail) => {
    let out = "";
    let err = "";
    let child;
    try {
      child = spawn(cmd, args, { env: { ...process.env, ...(o.env ?? {}) }, windowsHide: true, shell: false });
    } catch (e) {
      return fail(e as Error);
    }
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error(`${cmd} took too long`));
    }, o.timeout ?? 20000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.once("error", (e) => {
      clearTimeout(timer);
      fail(/ENOENT/.test(String(e)) ? new Error(`${cmd} is not installed`) : e);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (code === 0) ok(out.trim());
      else fail(new Error((err || out).trim().split("\n").slice(-3).join(" ").slice(0, 300) || `${cmd} exited with ${code}`));
    });
    if (o.input !== undefined) child.stdin.end(o.input);
    else child.stdin.end();
  });
}

/** Run a PowerShell script read from stdin. Parameters arrive as ADA_* environment variables. */
const psOnce = (script: string, env: Record<string, string> = {}, timeout?: number) =>
  exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"], { env, input: PS_PRELUDE + script, timeout });

/**
 * One PowerShell that stays running. Starting PowerShell and compiling ADA's helpers takes most
 * of a second every time; with one warm process each action takes a few milliseconds instead.
 * Requests go in one per line (the script base64-encoded, parameters as environment variables)
 * and answers come back one JSON line each. If it ever fails, ADA falls back to a fresh process.
 */
class PsHost {
  private child: ReturnType<typeof spawn> | null = null;
  private buf = "";
  private seq = 0;
  private waiting = new Map<number, { ok: (s: string) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private chain: Promise<unknown> = Promise.resolve();
  /** it has compiled its helpers and listens; on a slow computer, just after sign-in, that can take a minute */
  ready = false;
  private onReady: { ok: () => void; fail: (e: Error) => void }[] = [];
  broken = 0;
  started = 0;
  served = 0;

  private start() {
    const loop = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
${PS_PRELUDE}
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $req = $line | ConvertFrom-Json
  foreach ($p in $req.env.PSObject.Properties) { Set-Item -Path ("env:" + $p.Name) -Value ([string]$p.Value) }
  $code = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($req.s))
  try { $out = (& ([scriptblock]::Create($code)) 2>&1 | Out-String); $r = @{ id = $req.id; ok = $true; out = $out } }
  catch { $r = @{ id = $req.id; ok = $false; out = $_.Exception.Message } }
  foreach ($p in $req.env.PSObject.Properties) { Remove-Item -Path ("env:" + $p.Name) -ErrorAction SilentlyContinue }
  [Console]::Out.WriteLine(($r | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}`;
    const encoded = Buffer.from(loop, "utf16le").toString("base64");
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], { windowsHide: true, shell: false });
    this.started += 1;
    this.ready = false;
    this.buf = "";
    const began = Date.now();
    // never ready at all: that one is stuck
    const stuck = setTimeout(() => this.child === child && !this.ready && (psSlow("never got ready"), child.kill()), 150_000);
    stuck.unref?.();
    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (d: string) => {
      if (this.child !== child) return;
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (line === "READY" && !this.ready) {
          this.ready = true;
          clearTimeout(stuck);
          if (Date.now() - began > 8000) psSlow(`took ${Date.now() - began} ms to start`);
          for (const w of this.onReady.splice(0)) w.ok();
        }
        if (!line.startsWith("{")) continue;
        try {
          const r = JSON.parse(line);
          const w = this.waiting.get(r.id);
          if (!w) continue;
          this.waiting.delete(r.id);
          clearTimeout(w.timer);
          this.served += 1;
          if (r.ok) w.ok(String(r.out ?? "").trim());
          else {
            const msg = String(r.out ?? "PowerShell error").trim();
            w.fail(new Error((/COMPILE \[/.test(msg) ? msg.slice(msg.indexOf("COMPILE [")) : msg.split("\n").slice(-3).join(" ")).slice(0, 900)));
          }
        } catch {
          /* a stray line */
        }
      }
    });
    child.stderr!.on("data", () => {});
    const gone = () => {
      if (this.child !== child) return;
      this.child = null;
      this.ready = false;
      clearTimeout(stuck);
      for (const w of this.onReady.splice(0)) w.fail(new Error("PowerShell stopped"));
      for (const [, w] of this.waiting) (clearTimeout(w.timer), w.fail(new Error("PowerShell stopped")));
      this.waiting.clear();
    };
    child.once("exit", gone);
    child.once("error", gone);
    // the helper never keeps ADA (or a test run) alive by itself: a waiting request has its own timer
    child.unref();
    for (const st of [child.stdin, child.stdout, child.stderr] as any[]) st?.unref?.();
    this.child = child;
    if (!PsHost.exitHooked) {
      PsHost.exitHooked = true;
      process.once("exit", () => psHost.kill());
    }
  }
  static exitHooked = false;

  /** Start it now, so the first request doesn't have to wait. */
  warm() {
    if (!this.child) this.start();
  }
  /**
   * Until it listens, for `ms` at most. It is left to finish starting whatever happens: starting over is what
   * made a slow computer slower. Nothing has been handed to it yet, so nothing is done late by surprise.
   */
  private listening(ms: number): Promise<void> {
    if (this.ready) return Promise.resolve();
    return new Promise((ok, fail) => {
      const w = { ok: () => (clearTimeout(t), ok()), fail: (e: Error) => (clearTimeout(t), fail(e)) };
      const t = setTimeout(() => ((this.onReady = this.onReady.filter((x) => x !== w)), fail(new Error("my screen helper is still starting; try again in a moment"))), Math.max(0, ms));
      this.onReady.push(w);
    });
  }

  /** Run one script; one at a time, in order. */
  run(script: string, env: Record<string, string>, timeout = 20000): Promise<string> {
    const asked = Date.now();
    const next = this.chain.then(async () => {
      this.warm();
      await this.listening(timeout - (Date.now() - asked));
      return new Promise<string>((ok, fail) => {
          if (!this.child) return fail(new Error("PowerShell stopped"));
          const id = ++this.seq;
          // exit would end the whole PowerShell; inside one request it means "stop this script"
          const code = script.replace(/\bexit\b/g, "return");
          const began = Date.now();
          const what = `${scriptLabel(script)}${began - asked > 2000 ? ` (waited ${began - asked} ms in line)` : ""}`;
          const timer = setTimeout(() => {
            this.waiting.delete(id);
            this.kill();
            psSlow(`gave up after ${timeout} ms: ${what}`);
            fail(new Error("powershell.exe took too long"));
          }, timeout);
          const done = (f: (v: any) => void) => (v: any) => {
            const ms = Date.now() - began;
            if (ms > 4000) psSlow(`${ms} ms: ${what}`);
            f(v);
          };
          this.waiting.set(id, { ok: done(ok), fail: done(fail), timer });
          this.child!.stdin!.write(JSON.stringify({ id, env, s: Buffer.from(code, "utf8").toString("base64") }) + "\n");
      });
    });
    this.chain = next.catch(() => {});
    return next;
  }

  kill() {
    const c = this.child;
    this.child = null;
    this.ready = false;
    for (const w of this.onReady.splice(0)) w.fail(new Error("PowerShell stopped"));
    try {
      c?.kill();
    } catch {
      /* already gone */
    }
  }

  get alive() {
    return !!this.child;
  }
}

export const psHost = new PsHost();

/** The first line of a script that says what it does, for the log. */
function scriptLabel(script: string): string {
  const line = script.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#") && !/^(Add-Type|\$ErrorActionPreference|if \(-not)/.test(l)) ?? "";
  return line.slice(0, 90);
}
/** Slow helper requests go in the log (the last few are kept for Troubleshoot too). */
export const psSlowLog: string[] = [];
function psSlow(msg: string) {
  psSlowLog.push(`${new Date().toISOString().slice(11, 19)} ${msg}`);
  if (psSlowLog.length > 20) psSlowLog.shift();
  console.warn(`[ada] screen helper slow: ${msg}`);
}

/** PowerShell through the warm host, falling back to a fresh process if the host misbehaves. */
export const ps = async (script: string, env: Record<string, string> = {}, timeout?: number): Promise<string> => {
  if (psHost.broken < 3) {
    try {
      return await psHost.run(script, env, timeout ?? 20000);
    } catch (e) {
      const msg = (e as Error).message;
      // a real script error is the script's answer; only host trouble falls back
      if (!/PowerShell stopped|took too long|EPIPE|write after end/i.test(msg)) throw e;
      psHost.broken += 1;
    }
  }
  return psOnce(script, env, timeout);
};

/** How long a trivial PowerShell request takes (Troubleshoot). */
export async function psPing(): Promise<number> {
  const t = performance.now();
  await ps("'ok'", {}, 8000);
  return Math.round(performance.now() - t);
}

/** Start the PowerShell helper again from scratch (Troubleshoot). */
export function psRestart() {
  psHost.kill();
  psHost.broken = 0;
  warmUp();
}

/** Start the warm PowerShell early (Windows), so the first action is quick too. */
export function warmUp() {
  if (OS === "win32") psHost.warm();
}

const PS_PRELUDE = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (-not ([System.Management.Automation.PSTypeName]'AdaU').Type) {
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class AdaU {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  // reads a window's title without asking the window itself, so a busy or frozen app can't hold ADA up
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int InternalGetWindowText(IntPtr h, StringBuilder s, int n);
  public static string Title(IntPtr h) { var sb = new StringBuilder(400); InternalGetWindowText(h, sb, 400); return sb.ToString(); }
  /** The open windows, "process<TAB>title" per line: visible, top-level, with a title. */
  // the window in front: its program's name and its title
  public static string Front() {
    var h = GetForegroundWindow(); uint pid; GetWindowThreadProcessId(h, out pid); string n = "";
    try { n = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
    return n + "\\t" + Title(h);
  }
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
  /** Something fills the screen: a film, a game, a presentation. */
  public static bool Full() { int s; return SHQueryUserNotificationState(out s) == 0 && (s == 2 || s == 3 || s == 4); }
  public static string Windows() {
    var names = new Dictionary<uint, string>();
    var lines = new List<string>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || (GetWindowLong(h, -20) & 0x80) != 0) return true;
      string t = Title(h);
      if (t.Length == 0) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      string n;
      if (!names.TryGetValue(pid, out n)) { try { n = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { n = "?"; } names[pid] = n; }
      lines.Add(n + "\\t" + t.Replace("\\t", " ").Replace("\\n", " "));
      return true;
    }, IntPtr.Zero);
    return string.Join("\\n", lines);
  }
  [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
}
[AdaU]::SetProcessDPIAware() | Out-Null
`;

/** After an action: which window is in front now (Windows reads it in the same script). */
const FRONT_PS = `
Start-Sleep -Milliseconds 120
$fb = New-Object System.Text.StringBuilder 300
[AdaU]::GetWindowText([AdaU]::GetForegroundWindow(), $fb, 300) | Out-Null
"FRONT:" + $fb.ToString()`;
let lastFront = "";
const psAct = async (script: string, env: Record<string, string> = {}) => {
  const out = await ps(script + FRONT_PS, env);
  lastFront = /FRONT:(.*)$/m.exec(out)?.[1]?.trim() ?? "";
  return out.replace(/\r?\n?FRONT:.*$/m, "");
};

/** Glide the pointer to ADA_X, ADA_Y in ADA_GLIDE steps first, so you can follow it (drive style). */
const GLIDE_PS = `Add-Type -AssemblyName System.Windows.Forms
$g = [int]$env:ADA_GLIDE
if ($g -gt 0) { $s0 = [System.Windows.Forms.Cursor]::Position; for ($i = 1; $i -le $g; $i++) { [AdaU]::SetCursorPos([int]($s0.X + ([int]$env:ADA_X - $s0.X) * $i / $g), [int]($s0.Y + ([int]$env:ADA_Y - $s0.Y) * $i / $g)) | Out-Null; Start-Sleep -Milliseconds 14 } }
`;

/** Glide steps for the current style: drive mode moves visibly, background goes straight there. */
const glideSteps = () => (state.pilot.mode !== "drive" ? 0 : state.pilot.pointerSpeed === "slow" ? 28 : state.pilot.pointerSpeed === "normal" ? 8 : 0);

/** One sentence telling the brain which window ended up in front, so it often needn't look again. */
async function frontNote(): Promise<string> {
  let t = "";
  try {
    if (OS === "win32") t = lastFront;
    else if (OS === "darwin") t = await osa(['tell application "System Events" to get name of first application process whose frontmost is true']);
    else t = await exec("xdotool", ["getactivewindow", "getwindowname"], { timeout: 3000 });
  } catch {
    /* not essential */
  }
  lastFront = "";
  return t && !/^ADA$/.test(t) ? ` Now in front: ${t.slice(0, 120)}.` : "";
}

/** The title of the window in front (on a Mac, the front app and its window). */
/** A request still under way is shared by everyone who asks meanwhile, not queued again. */
const inFlight = new Map<string, Promise<unknown>>();
function shared<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const p = inFlight.get(key) as Promise<T> | undefined;
  if (p) return p;
  const q = fn();
  inFlight.set(key, q);
  void q.finally(() => inFlight.get(key) === q && inFlight.delete(key)).catch(() => {});
  return q;
}

export function frontWindow(): Promise<string> {
  return shared("frontWindow", readFrontWindow);
}
async function readFrontWindow(): Promise<string> {
  try {
    if (OS === "win32") {
      const out = await ps(`[AdaU]::Title([AdaU]::GetForegroundWindow())`, {}, 8000);
      return out.trim();
    }
    if (OS === "darwin")
      return await osa([
        'tell application "System Events"',
        "set p to first application process whose frontmost is true",
        "set n to name of p",
        "try",
        "return n & \" - \" & (name of front window of p)",
        "end try",
        "return n",
        "end tell",
      ]);
    return await exec("xdotool", ["getactivewindow", "getwindowname"], { timeout: 3000 });
  } catch {
    return "";
  }
}

/** The app in front and its window's title, for the day timeline ("" when there's nothing or it can't be read). */
export async function frontApp(): Promise<{ app: string; title: string }> {
  try {
    if (OS === "win32") {
      const [app, ...rest] = (await ps(`[AdaU]::Front()`, {}, 8000)).trim().split("\t");
      return { app: app ?? "", title: rest.join(" ").trim() };
    }
    if (OS === "darwin") {
      const s = await frontWindow();
      const i = s.indexOf(" - ");
      return i < 0 ? { app: s, title: "" } : { app: s.slice(0, i), title: s.slice(i + 3) };
    }
    const id = (await exec("xdotool", ["getactivewindow"], { timeout: 3000 })).trim();
    const title = (await exec("xdotool", ["getwindowname", id], { timeout: 3000 })).trim();
    const pid = (await exec("xdotool", ["getwindowpid", id], { timeout: 3000 }).catch(() => "")).trim();
    const app = /^\d+$/.test(pid) ? (await exec("ps", ["-p", pid, "-o", "comm="], { timeout: 3000 }).catch(() => "")).trim() : "";
    return { app, title };
  } catch {
    return { app: "", title: "" };
  }
}

/** Seconds since the mouse or keyboard was last touched (0 when that can't be told). */
/** Something fills the whole screen (a film, a game, slides). Only Windows can tell; elsewhere: no. */
export async function fullScreen(): Promise<boolean> {
  if (OS !== "win32") return false;
  try {
    return /true/i.test(await ps("[AdaU]::Full()", {}, 6000));
  } catch {
    return false;
  }
}
/** A call, a presentation, a film: not the moment for a word about water. Her own window doesn't count. */
export const noDisturb = (front: { app: string; title: string }, full: boolean): boolean => {
  const both = `${front.app} ${front.title}`;
  if (/\bzoom (?:meeting|webinar)\b|\bgoogle meet\b|\bmeet [-–] |\bwebex\b|\bfacetime\b|slide ?show|presenter view|\|? ?(?:meeting|call) (?:with|in)\b.*teams|\bmeeting\b.*microsoft teams/i.test(both)) return true;
  return full && !/^ada\b/i.test(front.app) && !/^ada\b/i.test(front.title);
};
export const idleSeconds = (): number => {
  try {
    return state.hooks.idle?.() ?? 0;
  } catch {
    return 0;
  }
};

/**
 * What's on the screen right now, as text: the window in front, the other open windows and
 * the buttons, links and fields visible in the front window. Cheap enough to read on every
 * turn, so ADA always knows what you're looking at, with any brain (no image needed).
 */
let screenCache: { at: number; text: string; items?: boolean } | null = null;
let screenReading: Promise<string> | null = null;
export async function screenContext(maxAgeMs = 2000, withItems = false): Promise<string> {
  if (screenCache && Date.now() - screenCache.at < maxAgeMs && (!withItems || screenCache.items)) return screenCache.text;
  // one look at a time: a reading still under way is shared, never queued again behind itself
  // (each request asked anew would wait in the helper's queue and hold up clicks and typing)
  if (screenReading && !withItems) return screenReading;
  const reading = readScreen(withItems);
  if (!withItems) {
    screenReading = reading;
    void reading.finally(() => screenReading === reading && (screenReading = null)).catch(() => {});
  }
  return reading;
}

async function readScreen(withItems: boolean): Promise<string> {
  const timeout = <T>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p.catch(() => fallback), new Promise<T>((ok) => setTimeout(() => ok(fallback), ms))]);
  const priv = state.pilot.privateApp;
  // every turn: the front window and the open windows (milliseconds); the buttons and fields
  // in view only when asked (reading those can take a second or two in a busy app)
  const [front, windows, items] = await Promise.all([timeout(frontWindow(), 1500, ""), timeout(listWindows(), 1500, [] as string[]), withItems ? timeout(screenItems(30), 4000, [] as string[]) : Promise.resolve([] as string[])]);
  const lines: string[] = [];
  const f = front.replace(/^ADA$/, "").trim();
  if (priv) lines.push(`Private mode: only ${priv} can be seen.`);
  if (f && (!priv || f.toLowerCase().includes(priv.toLowerCase()))) lines.push(`In front: ${f.slice(0, 160)}`);
  const others = windows.filter((w) => !/^ADA\b|: ADA$/.test(w) && (!priv || w.toLowerCase().includes(priv.toLowerCase()))).slice(0, 15);
  if (others.length) lines.push(`Open windows: ${others.map((w) => w.slice(0, 80)).join("; ")}`);
  const visible = items.filter((i) => !i.startsWith("WINDOW ")).slice(0, 30);
  if (visible.length && (!priv || f.toLowerCase().includes(priv.toLowerCase()))) lines.push(`In the front window: ${visible.map((i) => i.replace(/ at \d+,\d+$/, "")).join(", ")}`);
  const text = lines.join("\n");
  screenCache = { at: Date.now(), text, items: withItems };
  return text;
}

/** Run AppleScript or JavaScript for Automation with arguments passed as argv. */
export const osa = (lines: string[], argv: string[] = [], js = false) => exec("osascript", [...(js ? ["-l", "JavaScript"] : []), ...lines.flatMap((l) => ["-e", l]), ...argv]);

export const has = async (bin: string) => {
  try {
    await exec(OS === "win32" ? "where" : "which", [bin], { timeout: 4000 });
    return true;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------- screenshots

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
};

/** Where screenshots the user asked for are kept. */
export function picturesFolder(): string {
  const pics = join(homedir(), "Pictures");
  const dir = join(existsSync(pics) ? pics : homedir(), "ADA Screenshots");
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function captureWithOs(): Promise<Capture> {
  const dir = join(tmpdir(), "ada-capture");
  mkdirSync(dir, { recursive: true });
  const png = join(dir, `cap-${process.pid}.png`);
  const jpg = join(dir, `cap-${process.pid}.jpg`);
  for (const f of [png, jpg]) if (existsSync(f)) unlinkSync(f);
  if (OS === "win32") {
    const out = await ps(
      `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save($env:ADA_PNG, [System.Drawing.Imaging.ImageFormat]::Png)
$w = [Math]::Min(1280, $b.Width); $h = [int]($b.Height * $w / $b.Width)
$small = New-Object System.Drawing.Bitmap $bmp, $w, $h
$small.Save($env:ADA_JPG, [System.Drawing.Imaging.ImageFormat]::Jpeg)
"$($b.Width) $($b.Height) $w $h"`,
      { ADA_PNG: png, ADA_JPG: jpg },
    );
    const [W, H, w, h] = out.split(/\s+/).map(Number);
    return { png: readFileSync(png), jpeg: readFileSync(jpg), width: w, height: h, pointW: W, pointH: H };
  }
  if (OS === "darwin") {
    await exec("screencapture", ["-x", "-t", "png", png]);
    await exec("sips", ["-Z", "1280", "-s", "format", "jpeg", png, "--out", jpg]).catch(() => "");
    const dims = await osa(["ObjC.import('AppKit'); const f = $.NSScreen.mainScreen.frame; `${f.size.width} ${f.size.height}`"], [], true).catch(() => "");
    const [pw, ph] = dims.split(/\s+/).map(Number);
    const size = existsSync(jpg) ? await exec("sips", ["-g", "pixelWidth", "-g", "pixelHeight", jpg]).catch(() => "") : "";
    const w = Number(/pixelWidth: (\d+)/.exec(size)?.[1]) || pw || 1280;
    const h = Number(/pixelHeight: (\d+)/.exec(size)?.[1]) || ph || 800;
    return { png: readFileSync(png), jpeg: existsSync(jpg) ? readFileSync(jpg) : undefined, width: w, height: h, pointW: pw || w, pointH: ph || h };
  }
  // Linux: whichever tool is installed
  const tries: [string, string[]][] = [
    ["gnome-screenshot", ["-f", png]],
    ["grim", [png]],
    ["spectacle", ["-b", "-n", "-o", png]],
    ["scrot", ["-o", png]],
    ["import", ["-window", "root", png]],
  ];
  let done = false;
  for (const [bin, args] of tries) {
    try {
      await exec(bin, args);
      if (existsSync(png)) {
        done = true;
        break;
      }
    } catch {
      /* try the next one */
    }
  }
  if (!done) throw new Error("no screenshot tool found (install gnome-screenshot, grim or scrot)");
  const buf = readFileSync(png);
  const W = buf.readUInt32BE(16),
    H = buf.readUInt32BE(20);
  let jpeg: Buffer | undefined;
  let w = W,
    h = H;
  if (await has("convert")) {
    await exec("convert", [png, "-resize", "1280x>", "-quality", "80", jpg]).catch(() => "");
    if (existsSync(jpg)) {
      jpeg = readFileSync(jpg);
      w = Math.min(1280, W);
      h = Math.round((H * w) / W);
    }
  }
  return { png: buf, jpeg, width: w, height: h, pointW: W, pointH: H };
}

async function rawCapture(): Promise<Capture> {
  const app = state.pilot.privateApp.trim();
  if (app && !state.hooks.capture) throw new Error("private mode needs the ADA desktop app, which can capture a single window");
  return state.hooks.capture ? await state.hooks.capture(app ? { app } : undefined) : await captureWithOs();
}

/** A look taken ahead of time (while you are still talking), used once if it is fresh. */
let warm: { at: number; p: Promise<Capture> } | null = null;
let lastLookAt = 0;

/** Start looking at the screen now, so the first look of the next request is instant. */
export function prefetch(): boolean {
  if (!state.hooks.capture) return false;
  if (warm && Date.now() - warm.at < 1500) return true;
  const p = rawCapture();
  p.catch(() => {});
  warm = { at: Date.now(), p };
  return true;
}

/** A request finished: a warm look it didn't use is thrown away, never reused later. */
export function dropWarm() {
  warm = null;
}

/** ADA looked at the screen in the last couple of minutes (so a warm look is worth taking). */
export const recentlyLooked = () => Date.now() - lastLookAt < 120_000;

async function capture(): Promise<Capture> {
  let c: Capture | null = null;
  if (warm && Date.now() - warm.at < 2500) c = await warm.p.catch(() => null);
  warm = null;
  c ??= await rawCapture();
  state.last = { width: c.width, height: c.height, pointW: c.pointW, pointH: c.pointH, windowOnly: c.windowOnly };
  state.lastPng = c.png;
  lastLookAt = Date.now();
  return c;
}

/** Wait until the screen changes (a page loads, a dialog opens), up to a limit. */
export async function waitForChange(seconds: number): Promise<string> {
  const limit = Math.max(0.5, Math.min(15, seconds || 5)) * 1000;
  const started = Date.now();
  if (!state.hooks.capture) {
    await new Promise((r) => setTimeout(r, Math.min(limit, 2000)));
    return "Waited 2 seconds (watching for changes needs the ADA desktop app). Look again to see the screen.";
  }
  const base = (await state.hooks.capture({ sigOnly: true })).sig;
  while (Date.now() - started < limit) {
    guard();
    await new Promise((r) => setTimeout(r, 250));
    const now = (await state.hooks.capture({ sigOnly: true })).sig;
    if (base && now && sigDiff(base, now) >= 1.2) return `The screen changed after ${((Date.now() - started) / 1000).toFixed(1)} s. Look again to see it.`;
  }
  return `Nothing changed in ${(limit / 1000).toFixed(0)} s.`;
}

/** Pictures ADA took to look at the screen: kept in memory only, unless the user chose to keep them. */
const memShots = new Map<string, { mime: string; buf: Buffer }>();

function putShot(name: string, buf: Buffer) {
  if (state.pilot.keepScreens) {
    mkdirSync(state.shotDir, { recursive: true });
    prune(state.shotDir);
    writeFileSync(join(state.shotDir, name), buf);
    return;
  }
  memShots.set(name, { mime: name.endsWith(".png") ? "image/png" : "image/jpeg", buf });
  while (memShots.size > 12) memShots.delete(memShots.keys().next().value as string);
}

/** A picture ADA took, by name: from memory first, then from disk. */
export function shotBytes(name: string): { mime: string; buf: Buffer } | null {
  if (!/^shot-[\w]+\.(jpg|png)$/.test(name)) return null;
  const m = memShots.get(name);
  if (m) return m;
  const file = join(state.shotDir, name);
  return existsSync(file) ? { mime: name.endsWith(".png") ? "image/png" : "image/jpeg", buf: readFileSync(file) } : null;
}

/** Mean difference between two grey thumbnails, 0-255. */
/** The screen as a picture, for ADA's own eyes. Not kept. */
export async function screenPicture(): Promise<Buffer> {
  const c = await capture();
  return c.jpeg ?? c.png;
}

export function sigDiff(a: Buffer, b: Buffer): number {
  if (a.length !== b.length || !a.length) return 255;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** Keep the private look-at-screen folder small. */
function prune(dir: string, keep = 12) {
  try {
    const files = readdirSync(dir)
      .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const { f } of files.slice(keep)) unlinkSync(join(dir, f));
  } catch {
    /* ignore */
  }
}

export interface Shot {
  /** Saved file the user keeps (only for take_screenshot). */
  saved?: string;
  /** A small copy in ADA's own folder, served to the window and shown to the brain. */
  preview: string;
  previewName: string;
  width: number;
  height: number;
  /** Nothing changed since the brain last looked (no new picture was made). */
  unchanged?: boolean;
}

/** Take a screenshot. keep=true saves a full PNG to Pictures\ADA Screenshots. */
export async function screenshot(keep: boolean): Promise<Shot> {
  const c = await capture();
  if (!keep && c.sig) {
    const same = state.pilot.skipUnchanged && state.lastSig && sigDiff(c.sig, state.lastSig) < 1.2;
    state.lastSig = c.sig;
    if (same) return { preview: "", previewName: "", width: c.width, height: c.height, unchanged: true };
  }
  const name = `shot-${Date.now().toString(36)}.${c.jpeg ? "jpg" : "png"}`;
  const preview = join(state.shotDir, name);
  putShot(name, c.jpeg ?? c.png);
  let saved: string | undefined;
  if (keep) {
    saved = join(picturesFolder(), `Screenshot ${stamp()}.png`);
    writeFileSync(saved, c.png);
  }
  return { saved, preview, previewName: name, width: c.width, height: c.height };
}

// ---------------------------------------------------------------- the mouse

/** Convert a screen position into a position on the last screenshot the brain saw. */
export function toImage(x: number, y: number): [number, number] {
  const l = state.last;
  if (!l) return [Math.round(x), Math.round(y)];
  return [Math.round((x * l.width) / l.pointW), Math.round((y * l.height) / l.pointH)];
}

/** Convert a point on the last screenshot the brain saw into screen coordinates. */
function toScreen(x: number, y: number): [number, number] {
  const l = state.last;
  if (l?.windowOnly) throw new Error("in private mode I only see one window, so click things by their label (click_on) instead of by position");
  if (!l) return [Math.round(x), Math.round(y)];
  return [Math.round((x * l.pointW) / l.width), Math.round((y * l.pointH) / l.height)];
}

const num = (v: unknown, name: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 20000) throw new Error(`${name} must be a position on the screen`);
  return n;
};

async function aside() {
  if (state.hooks.stepAside) await state.hooks.stepAside();
}

/** Get ADA's window out of the way, so an app or page she opens comes to the front. */
export const stepAside = aside;

/** Run a mouse action; in background mode the pointer goes back where it was. */
async function withPointer<T>(fn: () => Promise<T>): Promise<T> {
  const before = state.pilot.mode === "background" ? state.hooks.pointer?.() : undefined;
  try {
    return await fn();
  } finally {
    if (before) await movePointer(before.x, before.y).catch(() => {});
    settle();
  }
}

async function movePointer(x: number, y: number) {
  if (OS === "win32") await ps(`[AdaU]::SetCursorPos([int]$env:ADA_X, [int]$env:ADA_Y) | Out-Null`, { ADA_X: String(Math.round(x)), ADA_Y: String(Math.round(y)) });
  else if (OS === "darwin")
    await osa(["ObjC.import('CoreGraphics');", "function run(a) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, $.CGPointMake(+a[0], +a[1]), 0)); }"], [String(Math.round(x)), String(Math.round(y))], true);
  else await exec("xdotool", ["mousemove", String(Math.round(x)), String(Math.round(y))]);
}

/** Dry run: fly the companion to the target and say what would happen. */
export function dry(what: string, at?: [number, number]): string {
  orb("guide", at, what);
  return `(Dry run) I would ${what}. Nothing was clicked or typed.`;
}

export async function click(xIn: unknown, yIn: unknown, button: "left" | "right" = "left", double = false): Promise<string> {
  const [x, y] = toScreen(num(xIn, "x"), num(yIn, "y"));
  return clickScreen(x, y, button, double);
}

/** Click at a position in screen (mouse) units. */
async function clickScreen(x: number, y: number, button: "left" | "right" = "left", double = false): Promise<string> {
  x = Math.round(x);
  y = Math.round(y);
  const what = `${double ? "double-click" : button === "right" ? "right-click" : "click"} at ${x}, ${y}`;
  if (state.pilot.dryRun) return dry(what, [x, y]);
  guard();
  orb("working", [x, y], undefined);
  await aside();
  const n = double ? 2 : 1;
  await withPointer(async () => {
    if (OS === "win32") {
      await psAct(
        GLIDE_PS +
          `[AdaU]::SetCursorPos([int]$env:ADA_X, [int]$env:ADA_Y) | Out-Null
Start-Sleep -Milliseconds 60
$down = if ($env:ADA_BTN -eq 'right') { 0x08 } else { 0x02 }
$up = if ($env:ADA_BTN -eq 'right') { 0x10 } else { 0x04 }
for ($i = 0; $i -lt [int]$env:ADA_N; $i++) { [AdaU]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero); [AdaU]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70 }`,
        { ADA_X: String(x), ADA_Y: String(y), ADA_BTN: button, ADA_N: String(n), ADA_GLIDE: String(glideSteps()) },
      );
    } else if (OS === "darwin") {
      await osa(
        [
          "ObjC.import('CoreGraphics');",
          "function run(a) {",
          "  const p = $.CGPointMake(+a[0], +a[1]); const right = a[2] === 'right'; const n = +a[3]; const g = +a[4];",
          "  if (g > 0) { const c = $.CGEventGetLocation($.CGEventCreate(null)); for (let i = 1; i <= g; i++) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, $.CGPointMake(c.x + ((+a[0] - c.x) * i) / g, c.y + ((+a[1] - c.y) * i) / g), 0)); delay(0.014); } }",
          "  $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, p, 0)); delay(0.05);",
          "  for (let i = 1; i <= n; i++) {",
          "    const d = $.CGEventCreateMouseEvent(null, right ? $.kCGEventRightMouseDown : $.kCGEventLeftMouseDown, p, right ? 1 : 0);",
          "    const u = $.CGEventCreateMouseEvent(null, right ? $.kCGEventRightMouseUp : $.kCGEventLeftMouseUp, p, right ? 1 : 0);",
          "    $.CGEventSetIntegerValueField(d, $.kCGMouseEventClickState, i); $.CGEventSetIntegerValueField(u, $.kCGMouseEventClickState, i);",
          "    $.CGEventPost($.kCGHIDEventTap, d); $.CGEventPost($.kCGHIDEventTap, u); delay(0.05);",
          "  }",
          "}",
        ],
        [String(x), String(y), button, String(n), String(glideSteps())],
        true,
      );
    } else {
      await exec("xdotool", ["mousemove", String(x), String(y), "click", ...(double ? ["--repeat", "2"] : []), button === "right" ? "3" : "1"]);
    }
  });
  return `${double ? "Double-clicked" : button === "right" ? "Right-clicked" : "Clicked"} at ${x}, ${y}.${await frontNote()}`;
}

/** Press, move and release: drag a slider, a file, a selection. */
export async function drag(x1In: unknown, y1In: unknown, x2In: unknown, y2In: unknown): Promise<string> {
  const [x1, y1] = toScreen(num(x1In, "x1"), num(y1In, "y1"));
  const [x2, y2] = toScreen(num(x2In, "x2"), num(y2In, "y2"));
  const what = `drag from ${x1}, ${y1} to ${x2}, ${y2}`;
  if (state.pilot.dryRun) return dry(what, [x2, y2]);
  guard();
  orb("working", [x1, y1]);
  await aside();
  await withPointer(async () => {
    if (OS === "win32")
      await psAct(
        `$x1 = [int]$env:ADA_X1; $y1 = [int]$env:ADA_Y1; $x2 = [int]$env:ADA_X2; $y2 = [int]$env:ADA_Y2
[AdaU]::SetCursorPos($x1, $y1) | Out-Null; Start-Sleep -Milliseconds 60
[AdaU]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero)
for ($i = 1; $i -le 20; $i++) { [AdaU]::SetCursorPos([int]($x1 + ($x2 - $x1) * $i / 20), [int]($y1 + ($y2 - $y1) * $i / 20)) | Out-Null; Start-Sleep -Milliseconds 15 }
[AdaU]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero)`,
        { ADA_X1: String(x1), ADA_Y1: String(y1), ADA_X2: String(x2), ADA_Y2: String(y2) },
      );
    else if (OS === "darwin")
      await osa(
        [
          "ObjC.import('CoreGraphics');",
          "function run(a) {",
          "  const [x1, y1, x2, y2] = a.map(Number); const post = (t, x, y) => $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, t, $.CGPointMake(x, y), 0));",
          "  post($.kCGEventMouseMoved, x1, y1); delay(0.05); post($.kCGEventLeftMouseDown, x1, y1);",
          "  for (let i = 1; i <= 20; i++) { post($.kCGEventLeftMouseDragged, x1 + ((x2 - x1) * i) / 20, y1 + ((y2 - y1) * i) / 20); delay(0.015); }",
          "  post($.kCGEventLeftMouseUp, x2, y2);",
          "}",
        ],
        [x1, y1, x2, y2].map(String),
        true,
      );
    else await exec("xdotool", ["mousemove", String(x1), String(y1), "mousedown", "1", "mousemove", "--sync", String(x2), String(y2), "mouseup", "1"]);
  });
  orb("working", [x2, y2]);
  return `Dragged from ${x1}, ${y1} to ${x2}, ${y2}.${await frontNote()}`;
}

/** Look closer at part of the last screenshot (coordinates in that image), for small text. */
export async function inspect(xIn: unknown, yIn: unknown, wIn: unknown, hIn: unknown): Promise<Shot> {
  const l = state.last;
  if (!l || !state.lastPng) throw new Error("look at the screen first");
  if (!state.hooks.crop) throw new Error("zooming in needs the ADA desktop app");
  const W = state.lastPng.readUInt32BE(16),
    H = state.lastPng.readUInt32BE(20);
  const f = W / l.width;
  const x = Math.max(0, Math.round(num(xIn, "x") * f)),
    y = Math.max(0, Math.round(num(yIn, "y") * f));
  const w = Math.min(W - x, Math.max(16, Math.round(num(wIn, "width") * f))),
    h = Math.min(H - y, Math.max(16, Math.round(num(hIn, "height") * f)));
  const out = await state.hooks.crop(state.lastPng, { x, y, w, h }, 1024);
  const name = `shot-${Date.now().toString(36)}z.jpg`;
  putShot(name, out.jpeg);
  return { preview: join(state.shotDir, name), previewName: name, width: out.width, height: out.height };
}

/** Guide mode: point at a place on the screen (image coordinates) or a labelled control, without touching it. */
export async function pointAt(o: { x?: unknown; y?: unknown; label?: string; note?: string }): Promise<string> {
  let at: [number, number] | undefined;
  if (o.x !== undefined && o.y !== undefined) at = toScreen(num(o.x, "x"), num(o.y, "y"));
  else if (o.label && OS === "win32") {
    const out = await ps(
      `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::FromHandle([AdaU]::GetForegroundWindow())
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$w = $env:ADA_NAME.ToLower()
foreach ($e in $all) { $n = $e.Current.Name; if ($n -and $n.ToLower().Contains($w) -and -not $e.Current.IsOffscreen) { $r = $e.Current.BoundingRectangle; "$([int]($r.X + $r.Width / 2)) $([int]($r.Y + $r.Height / 2))"; exit } }
'NOTFOUND'`,
      { ADA_NAME: o.label },
      30000,
    );
    if (out !== "NOTFOUND") at = out.split(" ").map(Number) as [number, number];
  }
  const label = String(o.note || o.label || "here").slice(0, 120);
  orb("guide", at, label);
  return at ? `Pointing at ${o.label ? `"${o.label}"` : `${at[0]}, ${at[1]}`} on the screen.` : `I couldn't find "${o.label}" to point at; describe where it is instead.`;
}

export async function moveMouse(xIn: unknown, yIn: unknown): Promise<string> {
  const [x, y] = toScreen(num(xIn, "x"), num(yIn, "y"));
  if (OS === "win32") await ps(`[AdaU]::SetCursorPos([int]$env:ADA_X, [int]$env:ADA_Y) | Out-Null`, { ADA_X: String(x), ADA_Y: String(y) });
  else if (OS === "darwin")
    await osa(["ObjC.import('CoreGraphics');", "function run(a) { $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, $.CGPointMake(+a[0], +a[1]), 0)); }"], [String(x), String(y)], true);
  else await exec("xdotool", ["mousemove", String(x), String(y)]);
  return `Moved the pointer to ${x}, ${y}.`;
}

export async function scroll(direction: string, amountIn: unknown): Promise<string> {
  const amount = Math.max(1, Math.min(30, Math.round(Number(amountIn) || 5)));
  const down = !/up/i.test(direction);
  if (state.pilot.dryRun) return dry(`scroll ${down ? "down" : "up"}`);
  guard();
  orb("working");
  await aside();
  if (OS === "win32") await psAct(`[AdaU]::mouse_event(0x0800, 0, 0, [int]$env:ADA_D, [UIntPtr]::Zero)`, { ADA_D: String((down ? -1 : 1) * amount * 120) });
  else if (OS === "darwin") {
    const code = down ? 125 : 126; // arrow keys: the most dependable scroll on a Mac
    await osa(["on run argv", "repeat (item 2 of argv as integer) times", 'tell application "System Events" to key code (item 1 of argv as integer)', "end repeat", "end run"], [String(code), String(amount * 3)]);
  } else await exec("xdotool", ["click", "--repeat", String(amount), down ? "5" : "4"]);
  return `Scrolled ${down ? "down" : "up"}.${await frontNote()}`;
}

// ---------------------------------------------------------------- the keyboard

/** Virtual key codes (Windows), key codes (macOS) and xdotool names for keys by spoken name. */
const KEYS: Record<string, { vk: number; mac?: number; x: string }> = {
  enter: { vk: 0x0d, mac: 36, x: "Return" },
  return: { vk: 0x0d, mac: 36, x: "Return" },
  tab: { vk: 0x09, mac: 48, x: "Tab" },
  escape: { vk: 0x1b, mac: 53, x: "Escape" },
  esc: { vk: 0x1b, mac: 53, x: "Escape" },
  space: { vk: 0x20, mac: 49, x: "space" },
  backspace: { vk: 0x08, mac: 51, x: "BackSpace" },
  delete: { vk: 0x2e, mac: 117, x: "Delete" },
  up: { vk: 0x26, mac: 126, x: "Up" },
  down: { vk: 0x28, mac: 125, x: "Down" },
  left: { vk: 0x25, mac: 123, x: "Left" },
  right: { vk: 0x27, mac: 124, x: "Right" },
  home: { vk: 0x24, mac: 115, x: "Home" },
  end: { vk: 0x23, mac: 119, x: "End" },
  pageup: { vk: 0x21, mac: 116, x: "Prior" },
  pagedown: { vk: 0x22, mac: 121, x: "Next" },
  printscreen: { vk: 0x2c, x: "Print" },
  volumeup: { vk: 0xaf, x: "XF86AudioRaiseVolume" },
  volumedown: { vk: 0xae, x: "XF86AudioLowerVolume" },
  mute: { vk: 0xad, x: "XF86AudioMute" },
  playpause: { vk: 0xb3, x: "XF86AudioPlay" },
  next: { vk: 0xb0, x: "XF86AudioNext" },
  previous: { vk: 0xb1, x: "XF86AudioPrev" },
};
for (let i = 1; i <= 12; i++) KEYS[`f${i}`] = { vk: 0x6f + i, mac: [122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111][i - 1], x: `F${i}` };

const MODS: Record<string, { vk: number; mac: string; x: string }> = {
  ctrl: { vk: 0x11, mac: "control down", x: "ctrl" },
  control: { vk: 0x11, mac: "control down", x: "ctrl" },
  shift: { vk: 0x10, mac: "shift down", x: "shift" },
  alt: { vk: 0x12, mac: "option down", x: "alt" },
  option: { vk: 0x12, mac: "option down", x: "alt" },
  win: { vk: 0x5b, mac: "command down", x: "super" },
  windows: { vk: 0x5b, mac: "command down", x: "super" },
  cmd: { vk: 0x5b, mac: "command down", x: "super" },
  command: { vk: 0x5b, mac: "command down", x: "super" },
  meta: { vk: 0x5b, mac: "command down", x: "super" },
};

/** A key combination the way each system's own calls want it, for the pointer that is worked by hand. */
export function keyCodes(combo: string): { vk: number[]; mac: { key: number; mods: string[] } | null; x: string } {
  const { mods, key } = parseKeys(combo);
  const k = KEYS[key];
  return {
    vk: [...mods.map((m) => MODS[m].vk), ...(key ? [k?.vk ?? key.toUpperCase().charCodeAt(0)] : [])],
    mac: k?.mac !== undefined ? { key: k.mac, mods: [...new Set(mods.map((m) => MODS[m].mac.replace(" down", "")))] } : key === "w" ? { key: 13, mods: ["command"] } : null,
    x: [...mods.map((m) => MODS[m].x), key ? (k?.x ?? key) : ""].filter(Boolean).join("+"),
  };
}

/** Parse "ctrl+shift+s", "alt f4", "Enter" into modifiers and one key. */
export function parseKeys(combo: string): { mods: string[]; key: string } {
  const parts = combo
    .toLowerCase()
    .replace(/page ?up/g, "pageup")
    .replace(/page ?down/g, "pagedown")
    .replace(/volume ?up/g, "volumeup")
    .replace(/volume ?down/g, "volumedown")
    .replace(/play ?\/? ?pause/g, "playpause")
    .split(/\s*[+\s]\s*/)
    .filter(Boolean);
  const mods = parts.filter((p) => p in MODS);
  const rest = parts.filter((p) => !(p in MODS));
  if (rest.length > 1) throw new Error(`press one key at a time with modifiers, like ctrl+s (got "${combo}")`);
  const key = rest[0] ?? "";
  if (!key && !mods.length) throw new Error("which keys?");
  if (key && !(key in KEYS) && !/^[a-z0-9]$/.test(key) && !/^[`\-=[\];',./\\]$/.test(key)) throw new Error(`I don't know the key "${key}"`);
  return { mods, key };
}

export async function pressKeys(combo: string): Promise<string> {
  const { mods, key } = parseKeys(combo);
  if (state.pilot.dryRun) return dry(`press ${[...mods, key].filter(Boolean).join("+")}`);
  guard();
  orb("working");
  await aside();
  if (OS === "win32") {
    const vks = [...mods.map((m) => MODS[m].vk), ...(key ? [KEYS[key]?.vk ?? key.toUpperCase().charCodeAt(0)] : [])];
    if (key && !KEYS[key] && !/^[a-z0-9]$/.test(key)) {
      // punctuation: let Windows map the character to its key
      await psAct(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait($env:ADA_SK)`, { ADA_SK: mods.map((m) => ({ ctrl: "^", control: "^", shift: "+", alt: "%", option: "%" })[m] ?? "").join("") + escapeSendKeys(key) });
    } else
      await psAct(
        `$k = @($env:ADA_VK.Split(',') | ForEach-Object { [byte][int]$_ })
foreach ($v in $k) { [AdaU]::keybd_event($v, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 }
[array]::Reverse($k)
foreach ($v in $k) { [AdaU]::keybd_event($v, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 }`,
        { ADA_VK: vks.join(",") },
      );
  } else if (OS === "darwin") {
    const using = mods.length ? ` using {${[...new Set(mods.map((m) => MODS[m].mac))].join(", ")}}` : "";
    const k = KEYS[key];
    if (k?.mac !== undefined) await osa(["on run argv", `tell application "System Events" to key code (item 1 of argv as integer)${using}`, "end run"], [String(k.mac)]);
    else if (key && !k) await osa(["on run argv", `tell application "System Events" to keystroke (item 1 of argv)${using}`, "end run"], [key]);
    else if (/volume|mute/.test(key)) {
      const v = key === "mute" ? "set volume with output muted" : `set volume output volume ((output volume of (get volume settings)) ${key === "volumeup" ? "+" : "-"} 10)`;
      await osa([v]);
    } else throw new Error(`the ${key} key isn't available on a Mac from here`);
  } else {
    await exec("xdotool", ["key", "--clearmodifiers", [...mods.map((m) => MODS[m].x), key ? (KEYS[key]?.x ?? key) : ""].filter(Boolean).join("+")]);
  }
  return `Pressed ${[...mods, key].filter(Boolean).join("+")}.${await frontNote()}`;
}

const escapeSendKeys = (s: string) =>
  s.replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`).replace(/\r?\n/g, "{ENTER}").replace(/\t/g, "{TAB}");

export async function typeText(text: string, enter = false): Promise<string> {
  const t = String(text ?? "");
  if (!t && !enter) throw new Error("nothing to type");
  if (t.length > 8000) throw new Error("that is too much to type in one go");
  if (state.pilot.dryRun) return dry(`type ${t.length} characters${enter ? " and press Enter" : ""}`);
  guard();
  orb("working");
  await aside();
  if (await focusedIsPassword()) throw new Error("the box in front is a password field. I never type passwords; please type it yourself");
  if (OS === "win32") {
    // Long or non-ASCII text goes through the clipboard (restored afterwards); short text is typed.
    const viaClipboard = t.length > 120 || /[^\x20-\x7e\r\n\t]/.test(t);
    if (viaClipboard)
      await psAct(
        `Add-Type -AssemblyName System.Windows.Forms
$old = $null; try { $old = Get-Clipboard -Raw } catch {}
Set-Clipboard -Value $env:ADA_TEXT
Start-Sleep -Milliseconds 80
[System.Windows.Forms.SendKeys]::SendWait('^v')
Start-Sleep -Milliseconds 250
if ($env:ADA_ENTER -eq '1') { [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }
if ($old) { Set-Clipboard -Value $old }`,
        { ADA_TEXT: t, ADA_ENTER: enter ? "1" : "0" },
      );
    else
      await psAct(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait($env:ADA_SK)`, { ADA_SK: escapeSendKeys(t) + (enter ? "{ENTER}" : "") });
  } else if (OS === "darwin") {
    if (t) await osa(["on run argv", 'tell application "System Events" to keystroke (item 1 of argv)', "end run"], [t]);
    if (enter) await osa(['tell application "System Events" to key code 36']);
  } else {
    if (t) await exec("xdotool", ["type", "--delay", "8", "--", t]);
    if (enter) await exec("xdotool", ["key", "Return"]);
  }
  return `Typed ${t.length} characters${enter ? " and pressed Enter" : ""}.${await frontNote()}`;
}

// ---------------------------------------------------------------- windows and controls

export function listWindows(): Promise<string[]> {
  return shared("listWindows", readWindows);
}
async function readWindows(): Promise<string[]> {
  if (OS === "win32") {
    // one pass over the windows (asking every process for its main window took seconds, and a
    // frozen app could hold the helper for good)
    const out = await ps(`[AdaU]::Windows()`, {}, 8000);
    return out.split(/\r?\n/).filter(Boolean).map((l) => l.replace("\t", ": "));
  }
  if (OS === "darwin") {
    const out = await osa(['tell application "System Events" to get name of every application process whose visible is true']);
    return out.split(/,\s*/).filter(Boolean);
  }
  const out = (await has("wmctrl")) ? await exec("wmctrl", ["-l"]) : await exec("xdotool", ["search", "--onlyvisible", "--name", ".", "getwindowname", "%@"]);
  return out.split("\n").map((l) => l.replace(/^0x\w+\s+\S+\s+\S+\s+/, "")).filter(Boolean);
}

export async function focusWindow(title: string): Promise<string> {
  const want = String(title ?? "").trim();
  if (!want) throw new Error("which window?");
  if (OS === "win32") {
    const out = await ps(
      `$w = $env:ADA_TITLE.ToLower()
$p = Get-Process | Where-Object { $_.MainWindowTitle -and ($_.MainWindowTitle.ToLower().Contains($w) -or $_.ProcessName.ToLower().Contains($w)) } | Select-Object -First 1
if (-not $p) { 'NOTFOUND'; exit }
$h = $p.MainWindowHandle
if ([AdaU]::IsIconic($h)) { [AdaU]::ShowWindow($h, 9) | Out-Null }
(New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null
[AdaU]::SetForegroundWindow($h) | Out-Null
$p.MainWindowTitle`,
      { ADA_TITLE: want },
    );
    if (out === "NOTFOUND") throw new Error(`no open window matches "${want}"`);
    return `Switched to ${out}.`;
  }
  if (OS === "darwin") {
    await osa(["on run argv", "tell application (item 1 of argv) to activate", "end run"], [want]);
    return `Switched to ${want}.`;
  }
  await exec("xdotool", ["search", "--onlyvisible", "--name", want, "windowactivate"]);
  return `Switched to ${want}.`;
}

/** Click a button, link, tab or menu item by its label, in the window in front. */
export async function clickOn(name: string): Promise<string> {
  const want = String(name ?? "").trim();
  if (!want) throw new Error("click on what?");
  if (state.pilot.dryRun) {
    await pointAt({ label: want }).catch(() => "");
    return `(Dry run) I would click "${want}". Nothing was clicked.`;
  }
  guard();
  orb("working", undefined, want);
  await aside();
  if (OS === "win32") {
    const out = await ps(
      `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$root = $A::FromHandle([AdaU]::GetForegroundWindow())
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$w = $env:ADA_NAME.ToLower()
$hit = $null
foreach ($e in $all) { $n = $e.Current.Name; if ($n -and $n.Trim().ToLower() -eq $w -and -not $e.Current.IsOffscreen) { $hit = $e; break } }
if (-not $hit) { foreach ($e in $all) { $n = $e.Current.Name; if ($n -and $n.ToLower().Contains($w) -and -not $e.Current.IsOffscreen -and $n.Length -lt 120) { $hit = $e; break } } }
if (-not $hit) { 'NOTFOUND'; exit }
$label = $hit.Current.Name
$r = $hit.Current.BoundingRectangle
$c = "$([int]($r.X + $r.Width / 2)) $([int]($r.Y + $r.Height / 2))"
# the app's own control first: nothing moves on screen and the pointer stays put
try { $hit.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); "INVOKED $c $label"; exit } catch {}
try { $hit.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select(); "INVOKED $c $label"; exit } catch {}
try { $hit.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle(); "INVOKED $c $label"; exit } catch {}
Add-Type -AssemblyName System.Windows.Forms
$p = [System.Windows.Forms.Cursor]::Position
[AdaU]::SetCursorPos([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)) | Out-Null
Start-Sleep -Milliseconds 60
[AdaU]::mouse_event(0x02, 0, 0, 0, [UIntPtr]::Zero); [AdaU]::mouse_event(0x04, 0, 0, 0, [UIntPtr]::Zero)
if ($env:ADA_RESTORE -eq '1') { Start-Sleep -Milliseconds 60; [AdaU]::SetCursorPos($p.X, $p.Y) | Out-Null }
"CLICKED $c $label"`,
      { ADA_NAME: want, ADA_RESTORE: state.pilot.mode === "background" ? "1" : "0" },
      30000,
    );
    settle();
    if (out === "NOTFOUND") return clickByReading(want);
    const m = /^(INVOKED|CLICKED) (-?\d+) (-?\d+) (.*)$/s.exec(out);
    if (m) orb("working", [Number(m[2]), Number(m[3])], m[4]);
    return `Clicked "${m ? m[4] : want}".`;
  }
  if (OS === "darwin") {
    const out = await osa(
      [
        "on run argv",
        'tell application "System Events"',
        "set p to first application process whose frontmost is true",
        "tell p",
        "set hits to (every UI element of entire contents of window 1 whose name is (item 1 of argv))",
        'if hits is {} then return "NOTFOUND"',
        "click item 1 of hits",
        "end tell",
        "end tell",
        'return "OK"',
        "end run",
      ],
      [want],
    );
    settle();
    if (out === "NOTFOUND") return clickByReading(want);
    return `Clicked "${want}".`;
  }
  throw new Error("clicking by name isn't available on Linux; use look_at_screen and click by position");
}

/** The control didn't say its name to the system (web pages, games, drawn buttons): read the screen instead. */
async function clickByReading(want: string): Promise<string> {
  const hit = await findText(want).catch(() => null);
  if (!hit) throw new Error(`I can't see anything called "${want}" on the screen. Say "show numbers" and pick a number, or try look_at_screen`);
  const done = await clickScreen(hit.x, hit.y);
  return `Clicked "${hit.text}".${done.includes("\n") ? done.slice(done.indexOf("\n")) : ""}`;
}

/** The named controls in the window in front (Windows), so a brain without eyes can still find its way. */
export async function screenItems(limit = 40): Promise<string[]> {
  if (OS !== "win32") return [];
  try {
    const out = await ps(
      `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$h = [AdaU]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 300
[AdaU]::GetWindowText($h, $sb, 300) | Out-Null
"WINDOW $($sb.ToString())"
$root = $A::FromHandle($h)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$seen = @{}; $n = 0
foreach ($e in $all) {
  $c = $e.Current
  if (-not $c.Name -or $c.IsOffscreen -or $c.IsPassword -or $c.Name.Length -gt 60) { continue }
  $t = $c.ControlType.ProgrammaticName.Replace('ControlType.', '')
  if ('Button','MenuItem','Hyperlink','TabItem','ListItem','Edit','CheckBox','RadioButton','ComboBox','TreeItem' -notcontains $t) { continue }
  $k = "$t $($c.Name)"; if ($seen[$k]) { continue }; $seen[$k] = 1
  $r = $c.BoundingRectangle
  "$t '$($c.Name)' at $([int]($r.X + $r.Width / 2)),$([int]($r.Y + $r.Height / 2))"
  $n++; if ($n -ge [int]$env:ADA_LIMIT) { break }
}`,
      { ADA_LIMIT: String(limit) },
      30000,
    );
    // positions come back in screen pixels: give them in the screenshot's pixels, like click expects
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => l.replace(/ at (\d+),(\d+)$/, (_m, x, y) => ` at ${toImage(Number(x), Number(y)).join(",")}`));
  } catch {
    return [];
  }
}

/** Is the focused control a password box? ADA never types into one. */
async function focusedIsPassword(): Promise<boolean> {
  try {
    if (OS === "win32") {
      const out = await ps(
        `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$f = [System.Windows.Automation.AutomationElement]::FocusedElement
if ($f -and $f.Current.IsPassword) { 'YES' } else { 'NO' }`,
      );
      return out === "YES";
    }
    if (OS === "darwin") {
      const out = await osa([
        'tell application "System Events"',
        "set p to first application process whose frontmost is true",
        'try',
        'set f to value of attribute "AXFocusedUIElement" of p',
        'return value of attribute "AXSubrole" of f',
        "end try",
        'return ""',
        "end tell",
      ]);
      return /AXSecureTextField/.test(out);
    }
  } catch {
    /* can't tell: carry on */
  }
  return false;
}

// ---------------------------------------------------------------- numbers on the screen
//
// For using the computer from across the room: "show numbers" puts a big numbered badge on every
// button, link, tab, menu item and box in the window in front; "click 7" clicks number seven.

interface Target {
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}
let numbered: Target[] = [];
let numberedAt = 0;

/** Rows of "x<TAB>y<TAB>w<TAB>h<TAB>label" as targets: one per place, top to bottom, left to right. */
export function targetsFrom(rows: string[], limit = 99): Omit<Target, "n">[] {
  const items: Omit<Target, "n">[] = [];
  for (const row of rows) {
    const [x, y, w, h, ...rest] = row.split("\t");
    const t = { x: Number(x), y: Number(y), w: Number(w), h: Number(h), label: rest.join(" ").replace(/^AX/, "").trim().slice(0, 80) };
    if (![t.x, t.y, t.w, t.h].every(Number.isFinite) || t.w < 6 || t.h < 6) continue;
    // one badge per place: nested controls share a spot
    if (items.some((o) => Math.abs(o.x + o.w / 2 - (t.x + t.w / 2)) < 14 && Math.abs(o.y + o.h / 2 - (t.y + t.h / 2)) < 12)) continue;
    items.push(t);
  }
  items.sort((a, b) => (Math.abs(a.y - b.y) < 14 ? a.x - b.x : a.y - b.y));
  return items.slice(0, limit);
}

/** The clickable things in the window in front, in screen (mouse) units. */
/**
 * The native UI Automation (UIAutomationCore), for PowerShell. Its interop is built once from the
 * system's own type library and kept in ADA's folder; no download, nothing installed.
 */
const NATIVE_UIA = `$core = Join-Path $env:WINDIR 'System32\\UIAutomationCore.dll'
$ver = (Get-Item $core).VersionInfo.FileVersion -replace '[^0-9.]', ''
$dir = Join-Path $env:LOCALAPPDATA ('ADA\\uia\\' + $ver)
$dll = Join-Path $dir 'AdaUiaInterop.dll'
if (-not ('AdaNative' -as [type])) {
  if (-not (Test-Path $dll)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    if (-not ('AdaTlb' -as [type])) {
      Add-Type @"
using System; using System.Reflection; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
public static class AdaTlb {
  [DllImport("oleaut32.dll", CharSet = CharSet.Unicode)] static extern int LoadTypeLibEx(string file, int kind, out ITypeLib lib);
  class Sink : ITypeLibImporterNotifySink { public void ReportEvent(ImporterEventKind k, int c, string m) {} public Assembly ResolveRef(object t) { return null; } }
  public static void Make(string core, string dir) {
    ITypeLib lib; int hr = LoadTypeLibEx(core, 2, out lib); if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    string was = Environment.CurrentDirectory; Environment.CurrentDirectory = dir;
    try { var ab = new TypeLibConverter().ConvertTypeLibToAssembly(lib, "AdaUiaInterop.dll", TypeLibImporterFlags.None, new Sink(), null, null, "AdaUiaInterop", null); ab.Save("AdaUiaInterop.dll"); }
    finally { Environment.CurrentDirectory = was; }
  }
}
"@
    }
    [AdaTlb]::Make($core, $dir)
  }
  # compile against the file on disk (a copy just made in memory has no path to give the compiler)
  $ref = $dll
  $Error.Clear()
  try {
  Add-Type -ReferencedAssemblies $ref -TypeDefinition @"
using System; using System.Collections.Generic; using System.Reflection; using AdaUiaInterop;
public static class AdaNativeBoot {
  static string path;
  public static void Init(string p) {
    if (path != null) return;
    path = p;
    AppDomain.CurrentDomain.AssemblyResolve += (s, e) => new AssemblyName(e.Name).Name == "AdaUiaInterop" ? Assembly.LoadFrom(path) : null;
  }
}
public static class AdaNative {
  static readonly Dictionary<int, string> Kinds = new Dictionary<int, string> {
    {50000, "Button"}, {50002, "CheckBox"}, {50003, "ComboBox"}, {50004, "Edit"}, {50005, "Hyperlink"}, {50007, "ListItem"},
    {50011, "MenuItem"}, {50013, "RadioButton"}, {50019, "TabItem"}, {50024, "TreeItem"}, {50029, "DataItem"}, {50031, "SplitButton"} };
  public static string[] Targets(IntPtr hwnd, int max) {
    var u = new CUIAutomation8Class();
    var root = u.ElementFromHandle(hwnd);
    var conds = new List<IUIAutomationCondition>();
    foreach (var k in Kinds.Keys) conds.Add(u.CreatePropertyCondition(30003, k));
    var all = root.FindAll(TreeScope.TreeScope_Descendants, u.CreateOrConditionFromArray(conds.ToArray()));
    var outp = new List<string>();
    for (int i = 0; i < all.Length && outp.Count < max; i++) {
      try {
        var e = all.GetElement(i);
        if (e.CurrentIsOffscreen != 0 || e.CurrentIsEnabled == 0) continue;
        var r = e.CurrentBoundingRectangle;
        int w = r.right - r.left, h = r.bottom - r.top;
        if (w < 6 || h < 6 || w > 2400) continue;
        string kind; Kinds.TryGetValue(e.CurrentControlType, out kind);
        outp.Add(r.left + "\\t" + r.top + "\\t" + w + "\\t" + h + "\\t" + kind + " " + (e.CurrentName ?? "").Replace("\\t", " ").Replace("\\n", " ").Replace("\\r", " "));
      } catch { }
    }
    return outp.ToArray();
  }
  /** What the native UI Automation sees in a window: how many parts of each kind (for the self-check). */
  public static string Summary(IntPtr hwnd) {
    var u = new CUIAutomation8Class();
    var all = u.ElementFromHandle(hwnd).FindAll(TreeScope.TreeScope_Descendants, u.CreateTrueCondition());
    var counts = new SortedDictionary<int, int>();
    for (int i = 0; i < all.Length; i++) { try { int k = all.GetElement(i).CurrentControlType; int c; counts.TryGetValue(k, out c); counts[k] = c + 1; } catch { } }
    var parts = new List<string>();
    foreach (var kv in counts) parts.Add(kv.Key + "x" + kv.Value);
    return all.Length + " parts (" + string.Join(", ", parts) + ")";
  }
}
"@
  } catch {
    $why = @($Error | ForEach-Object { $_.ToString() -split '\\r?\\n' } | Where-Object { $_ -notmatch '>>>' } | ForEach-Object { ($_ -replace '^.*?\\.cs\\(', 'line ') } | Select-Object -First 4) -join ' | '
    throw ("COMPILE [ref " + $ref + "] " + $why)
  }
}
`;

let nativeUiaError = "";

/** Clickable things in the window in front, with the native UI Automation: "x\ty\tw\th\tKind Name" rows. */
const NATIVE_TARGETS = `[AdaNativeBoot]::Init($dll)
[AdaNative]::Targets([AdaU]::GetForegroundWindow(), 400)`;

async function clickableTargets(limit = 99): Promise<Omit<Target, "n">[]> {
  let rows: string[] = [];
  if (OS === "win32") {
    // the native UI Automation first: it sees inside modern apps (new Notepad, Explorer, Settings),
    // where the older .NET one sees only a couple of empty panes
    try {
      const native = await ps(NATIVE_UIA + NATIVE_TARGETS, {}, 45000);
      const r = native.split(/\r?\n/).filter((l) => l.includes("\t"));
      if (r.length) return targetsFrom(r, limit);
    } catch (e) {
      nativeUiaError = (e as Error).message;
    }
    const out = await ps(
      `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]
$root = $A::FromHandle([AdaU]::GetForegroundWindow())
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$n = 0
foreach ($e in $all) {
  $c = $e.Current
  if ($c.IsOffscreen -or -not $c.IsEnabled) { continue }
  $t = $c.ControlType.ProgrammaticName.Replace('ControlType.', '')
  if ('Button','MenuItem','Hyperlink','TabItem','ListItem','Edit','CheckBox','RadioButton','ComboBox','TreeItem','SplitButton','DataItem' -notcontains $t) { continue }
  $r = $c.BoundingRectangle
  if ($r.Width -lt 6 -or $r.Height -lt 6 -or $r.Width -gt 2400) { continue }
  "$([int]$r.X)\`t$([int]$r.Y)\`t$([int]$r.Width)\`t$([int]$r.Height)\`t$t $($c.Name)"
  $n++; if ($n -ge 400) { break }
}`,
      {},
      30000,
    );
    rows = out.split(/\r?\n/);
  } else if (OS === "darwin") {
    const out = await osa([
      'tell application "System Events"',
      "set p to first application process whose frontmost is true",
      'set out to ""',
      "set n to 0",
      "repeat with e in (entire contents of window 1 of p)",
      "try",
      "set r to role of e",
      'if r is in {"AXButton", "AXLink", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXCheckBox", "AXRadioButton", "AXTextField", "AXTextArea", "AXTab", "AXRow", "AXComboBox", "AXCell"} then',
      "set {px, py} to position of e",
      "set {sw, sh} to size of e",
      'set nm to ""',
      "try",
      "set nm to (name of e) as text",
      "end try",
      'set out to out & px & tab & py & tab & sw & tab & sh & tab & r & " " & nm & linefeed',
      "set n to n + 1",
      "if n > 300 then exit repeat",
      "end if",
      "end try",
      "end repeat",
      "return out",
      "end tell",
    ]);
    rows = out.split(/\r?\n/);
  } else throw new Error("numbers on the screen work on Windows and Mac");
  return targetsFrom(rows, limit);
}

/** Put a big number on everything clickable in the window in front. */
export async function showNumbers(): Promise<string> {
  if (!state.hooks.draw) throw new Error("numbers on the screen need the ADA desktop app");
  await aside();
  const { items } = await numberTargets();
  if (!items.length) throw new Error("I can't find anything to number in the window in front");
  numbered = items.map((t, i) => ({ ...t, n: i + 1 }));
  numberedAt = Date.now();
  state.hooks.draw(
    numbered.map((t) => ({ shape: "tag" as const, x: t.x, y: t.y, w: t.w, h: t.h, text: String(t.n) })),
    180,
  );
  return `Numbers are on, 1 to ${numbered.length}. Say click and a number.`;
}

/** What number n is, if the numbers are showing ("Button Send"). */
export function numberLabel(nIn: unknown): string {
  return numbered.find((o) => o.n === Math.round(Number(nIn)))?.label.replace(/^\w+ ?/, "").trim() ?? "";
}

export function hideNumbers(): string {
  numbered = [];
  state.hooks.draw?.([], 0);
  return "Numbers off.";
}

/** Click the thing with number n (from show numbers). */
export async function clickNumber(nIn: unknown, button: "left" | "right" = "left", double = false): Promise<string> {
  const n = Math.round(Number(nIn));
  if (!numbered.length || Date.now() - numberedAt > 10 * 60_000) throw new Error('the numbers aren\'t showing. Say "show numbers" first');
  const t = numbered.find((o) => o.n === n);
  if (!t) throw new Error(`there's no number ${nIn}: they go from 1 to ${numbered.length}`);
  hideNumbers();
  const done = await clickScreen(t.x + t.w / 2, t.y + t.h / 2, button, double);
  const what = t.label.replace(/^\w+ ?/, "").trim();
  return what ? done.replace(/ at -?\d+, -?\d+\./, ` ${what}.`) : done;
}

/** Words read off the screen, in lines: "x<TAB>y<TAB>w<TAB>h<TAB>text" rows, a "LINE" row after each line. */
export function matchText(rows: string[], want: string): { x: number; y: number; text: string } | null {
  type Word = { x: number; y: number; w: number; h: number; t: string };
  const lines: Word[][] = [];
  let cur: Word[] = [];
  for (const row of rows) {
    if (row.trim() === "LINE") {
      if (cur.length) lines.push(cur);
      cur = [];
      continue;
    }
    const [x, y, ww, hh, ...t] = row.split("\t");
    const word = { x: Number(x), y: Number(y), w: Number(ww), h: Number(hh), t: t.join(" ").trim() };
    if ([word.x, word.y, word.w, word.h].every(Number.isFinite) && word.t) cur.push(word);
  }
  if (cur.length) lines.push(cur);
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, "").replace(/\s+/g, " ").trim();
  const target = norm(want);
  if (!target) return null;
  const words = target.split(" ").length;
  let best: { x: number; y: number; text: string; score: number } | null = null;
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      // the wanted words, in order, starting at word i (a Mac "word" can be a whole line)
      const span: Word[] = [];
      let text = "";
      for (let j = i; j < line.length && span.length < words + 2; j++) {
        span.push(line[j]);
        text = norm(span.map((s) => s.t).join(" "));
        if (text.includes(target)) break;
      }
      if (!text.includes(target)) continue;
      // an exact label beats a longer one that contains it; fewer extra words beat more
      const score = (text === target ? 20 : 10) - span.length - text.length / 100;
      if (!best || score > best.score) {
        const x1 = Math.min(...span.map((s) => s.x)), x2 = Math.max(...span.map((s) => s.x + s.w));
        const y1 = Math.min(...span.map((s) => s.y)), y2 = Math.max(...span.map((s) => s.y + s.h));
        best = { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2), text: span.map((s) => s.t).join(" "), score };
      }
    }
  }
  return best && { x: best.x, y: best.y, text: best.text };
}

/**
 * Find text on the screen by reading it (OCR), for things that don't say their name to the system:
 * Windows' own OCR, or Apple's Vision on a Mac. Returns the centre of the best match in screen units.
 */
export async function findText(want: string): Promise<{ x: number; y: number; text: string } | null> {
  if (!want.trim()) return null;
  const rows = await screenWords();
  return rows ? matchText(rows, want) : null;
}

/** What "show numbers" numbers: the window's controls, or failing that the lines of words on the screen. */
async function numberTargets(): Promise<{ items: Omit<Target, "n">[]; from: "controls" | "words" }> {
  // an app with no window open (Finder on its own) or one that refuses to answer: fall through to the words
  const controls = () => clickableTargets(99).catch(() => [] as Omit<Target, "n">[]);
  let items = await controls();
  // browsers and Electron apps switch their accessibility on when first asked: ask again
  if (items.length < 3) {
    await new Promise((r) => setTimeout(r, 700));
    const again = await controls();
    if (again.length > items.length) items = again;
  }
  if (items.length) return { items, from: "controls" };
  // nothing exposed (a game, a remote desktop, a canvas app): number the words on the screen instead
  return { items: await wordTargets(99), from: "words" };
}

/** Each line of words on the screen as something to click, for windows that expose no controls. */
async function wordTargets(limit: number): Promise<Omit<Target, "n">[]> {
  const rows = await screenWords().catch(() => null);
  if (!rows) return [];
  const out: string[] = [];
  let line: string[] = [];
  const flush = () => {
    const ws = line.map((r) => r.split("\t")).filter((p) => p.length >= 5);
    line = [];
    if (!ws.length) return;
    const xs = ws.map((p) => Number(p[0])), ys = ws.map((p) => Number(p[1]));
    const x2 = Math.max(...ws.map((p) => Number(p[0]) + Number(p[2]))), y2 = Math.max(...ws.map((p) => Number(p[1]) + Number(p[3])));
    const text = ws.map((p) => p.slice(4).join(" ")).join(" ");
    if (text.replace(/[^\p{L}\p{N}]/gu, "").length >= 2) out.push([Math.min(...xs), Math.min(...ys), x2 - Math.min(...xs), y2 - Math.min(...ys), `Text ${text}`].join("\t"));
  };
  for (const r of rows) {
    if (r.trim() === "LINE") flush();
    else if (r.trim()) line.push(r);
  }
  flush();
  return targetsFrom(out, limit);
}

/** For the desktop app's self-check: can ADA number the window in front, and read the screen? */
export async function handsCheck(): Promise<{ targets: number; from: string; words: number | null; window?: string }> {
  let window = "";
  if (OS === "win32")
    window = await ps(
      `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$h = [AdaU]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 300
[AdaU]::GetWindowText($h, $sb, 300) | Out-Null
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$kinds = @{}; foreach ($e in $all) { $k = $e.Current.ControlType.ProgrammaticName.Replace('ControlType.', ''); $kinds[$k] = 1 + [int]$kinds[$k] }
"'$($sb.ToString())' class $($root.Current.ClassName), $($all.Count) parts: $(($kinds.GetEnumerator() | ForEach-Object { "$($_.Key) $($_.Value)" }) -join ', ')"`,
      {},
      30000,
    ).catch((e: Error) => `couldn't look: ${e.message}`);
  const numbered = await numberTargets();
  const targets = numbered.items.length;
  const rows = await screenWords();
  let native = "";
  if (OS === "win32") native = await ps(NATIVE_UIA + "[AdaNativeBoot]::Init($dll)\n[AdaNative]::Summary([AdaU]::GetForegroundWindow())", {}, 45000).catch((e: Error) => `failed: ${e.message}`);
  return { targets, from: numbered.from, words: rows ? rows.filter((r) => r.trim() && r.trim() !== "LINE").length : null, window: window + `; native sees ${native}` + (nativeUiaError ? `; native UI Automation: ${nativeUiaError}` : "") };
}

/** What is written on the main screen, line by line from the top; "" when there is no reader or nothing to read. */
export async function screenText(limit = 3000): Promise<string> {
  if (state.pilot.privateApp.trim()) return "";
  const rows = await Promise.race([screenWords().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 9000))]);
  if (!rows) return "";
  const lines: { y: number; x: number; t: string }[] = [];
  let now: { y: number; x: number; t: string } | null = null;
  for (const r of rows) {
    if (r.trim() === "LINE") {
      now = null;
      continue;
    }
    const [x, y, , , word] = r.split("\t");
    if (!word?.trim()) continue;
    if (!now) lines.push((now = { x: Number(x) || 0, y: Number(y) || 0, t: word.trim() }));
    else now.t += ` ${word.trim()}`;
  }
  const out = lines.filter((l) => /[\p{L}\p{N}]{2}/u.test(l.t)).sort((a, b) => (Math.abs(a.y - b.y) < 8 ? a.x - b.x : a.y - b.y)).map((l) => l.t);
  let text = "";
  for (const l of [...new Set(out)]) {
    if (text.length + l.length > limit) break;
    text += `${l}\n`;
  }
  return text.trim();
}

/** The words on the main screen ("x\ty\tw\th\tword" rows, "LINE" between lines), or null with no reader. */
async function screenWords(): Promise<string[] | null> {
  let rows: string[] = [];
  if (OS === "win32") {
    const out = await ps(
      `Add-Type -AssemblyName System.Drawing, System.Windows.Forms, System.Runtime.WindowsRuntime
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size); $g.Dispose()
$f = Join-Path $env:TEMP ("ada-ocr-" + [guid]::NewGuid() + ".png"); $bmp.Save($f, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
try {
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
  function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(-1); $t.Result }
  $null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
  $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f)) ([Windows.Storage.StorageFile])
  $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if (-not $eng) { 'NOOCR'; return }
  $res = Await ($eng.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
  foreach ($line in $res.Lines) {
    foreach ($wd in $line.Words) { $r = $wd.BoundingRect; "$([int]($r.X + $b.X))\`t$([int]($r.Y + $b.Y))\`t$([int]$r.Width)\`t$([int]$r.Height)\`t$($wd.Text)" }
    'LINE'
  }
  $stream.Dispose()
} finally { Remove-Item $f -ErrorAction SilentlyContinue }`,
      {},
      45000,
    );
    if (out.trim() === "NOOCR") return null;
    rows = out.split(/\r?\n/);
  } else if (OS === "darwin") {
    const file = join(tmpdir(), `ada-ocr-${process.pid}-${Date.now()}.png`);
    try {
      await exec("screencapture", ["-x", "-m", file]);
      const out = await osa(
        [
          "ObjC.import('Vision'); ObjC.import('AppKit'); ObjC.import('Foundation');",
          "function run(a) {",
          "  const sw = +a[1], sh = +a[2];",
          "  const req = $.VNRecognizeTextRequest.alloc.init; req.recognitionLevel = 0; req.usesLanguageCorrection = true;",
          "  const h = $.VNImageRequestHandler.alloc.initWithURLOptions($.NSURL.fileURLWithPath(a[0]), $({}));",
          "  h.performRequestsError($([req]), null);",
          "  const res = req.results; const out = [];",
          "  for (let i = 0; i < res.count; i++) { const o = res.objectAtIndex(i); const t = o.topCandidates(1).objectAtIndex(0).string.js; const b = o.boundingBox;",
          "    out.push([Math.round(b.origin.x * sw), Math.round((1 - b.origin.y - b.size.height) * sh), Math.round(b.size.width * sw), Math.round(b.size.height * sh), t].join('\\t')); out.push('LINE'); }",
          "  return out.join('\\n');",
          "}",
        ],
        [file, String(await macScreenPoints("w")), String(await macScreenPoints("h"))],
        true,
      );
      rows = out.split(/\r?\n/);
    } finally {
      try {
        unlinkSync(file);
      } catch {
        /* never written */
      }
    }
  } else return null;
  return rows;
}

/** The main screen's size in points (macOS), for turning Vision's fractions into click positions. */
async function macScreenPoints(which: "w" | "h"): Promise<number> {
  const out = await osa(["ObjC.import('AppKit');", "function run(a) { const f = $.NSScreen.mainScreen.frame; return a[0] === 'w' ? f.size.width : f.size.height; }"], [which], true);
  return Number(out) || 0;
}

// ---------------------------------------------------------------- clipboard and media

export async function getClipboard(): Promise<string> {
  if (OS === "win32") return ps(`Get-Clipboard -Raw`).catch(() => "");
  if (OS === "darwin") return exec("pbpaste", []);
  return (await has("wl-paste")) ? exec("wl-paste", ["-n"]) : exec("xclip", ["-selection", "clipboard", "-o"]);
}

export async function setClipboard(text: string): Promise<void> {
  if (OS === "win32") await ps(`Set-Clipboard -Value $env:ADA_TEXT`, { ADA_TEXT: text });
  else if (OS === "darwin") await exec("pbcopy", [], { input: text });
  else if (await has("wl-copy")) await exec("wl-copy", [], { input: text });
  else await exec("xclip", ["-selection", "clipboard"], { input: text });
}

/** In a terminal, Ctrl+C stops what's running: never press it there. */
const TERMINAL = /^(?:windowsterminal|cmd|powershell|pwsh|conhost|wt|terminal|iterm2|alacritty|kitty|wezterm(?:-gui)?|gnome-terminal.*|konsole|xterm|mintty|putty)\t/i;

/** The words selected in the app in front. The clipboard is put back the way it was. "" when nothing is selected. */
export async function selection(): Promise<string> {
  await aside();
  if (OS === "linux") return (await exec("xclip", ["-selection", "primary", "-o"]).catch(() => exec("wl-paste", ["-p", "-n"]).catch(() => ""))).trim();
  const front = OS === "win32" ? await ps("[AdaU]::Front()").catch(() => "") : await osa(['tell application "System Events" to name of first application process whose frontmost is true']).then((n) => `${n}\t`).catch(() => "");
  if (TERMINAL.test(front) || (await focusedIsPassword())) return "";
  if (OS === "win32")
    return (
      await ps(`Add-Type -AssemblyName System.Windows.Forms
$old = $null; try { $old = Get-Clipboard -Raw } catch {}
$n = [AdaU]::GetClipboardSequenceNumber(); $t = ''
[System.Windows.Forms.SendKeys]::SendWait('^c')
for ($i = 0; $i -lt 12; $i++) {
  Start-Sleep -Milliseconds 50
  if ([AdaU]::GetClipboardSequenceNumber() -ne $n) { Start-Sleep -Milliseconds 40; try { $t = Get-Clipboard -Raw } catch {}; if ($old) { Set-Clipboard -Value $old }; break }
}
$t`)
    ).trim();
  const old = await exec("pbpaste", []).catch(() => "");
  const mark = `ada-${Date.now()}`;
  await exec("pbcopy", [], { input: mark });
  await osa(['tell application "System Events" to keystroke "c" using command down']);
  await new Promise((r) => setTimeout(r, 250));
  const got = await exec("pbpaste", []).catch(() => "");
  await exec("pbcopy", [], { input: old });
  return got === mark ? "" : got.trim();
}

/** Put words where the cursor (or the selection) is, by pasting: line breaks stay line breaks. */
export async function pasteText(text: string): Promise<string> {
  if (state.pilot.dryRun) return dry(`paste ${text.length} characters`);
  guard();
  if (await focusedIsPassword()) throw new Error("the box in front is a password field");
  if (OS === "win32")
    await ps(
      `Add-Type -AssemblyName System.Windows.Forms
$old = $null; try { $old = Get-Clipboard -Raw } catch {}
Set-Clipboard -Value $env:ADA_TEXT
Start-Sleep -Milliseconds 80
[System.Windows.Forms.SendKeys]::SendWait('^v')
Start-Sleep -Milliseconds 300
if ($old) { Set-Clipboard -Value $old }`,
      { ADA_TEXT: text.replace(/\r?\n/g, "\r\n") },
    );
  else {
    const old = await getClipboard().catch(() => "");
    await setClipboard(text);
    if (OS === "darwin") await osa(['tell application "System Events" to keystroke "v" using command down']);
    else await exec("xdotool", ["key", "ctrl+v"]);
    await new Promise((r) => setTimeout(r, 300));
    if (old) await setClipboard(old).catch(() => {});
  }
  return "Pasted.";
}

export async function media(action: string): Promise<string> {
  const map: Record<string, string> = { play_pause: "playpause", pause: "playpause", play: "playpause", next: "next", previous: "previous", volume_up: "volumeup", volume_down: "volumedown", mute: "mute" };
  const key = map[action] ?? action;
  if (!["playpause", "next", "previous", "volumeup", "volumedown", "mute"].includes(key)) throw new Error(`unknown media action ${action}`);
  // media keys reach whatever is playing; ADA does not need to step aside for them
  if (OS === "win32") {
    const times = key.startsWith("volume") ? 5 : 1;
    await ps(`$v = [byte][int]$env:ADA_VK; for ($i = 0; $i -lt [int]$env:ADA_N; $i++) { [AdaU]::keybd_event($v, 0, 0, [UIntPtr]::Zero); [AdaU]::keybd_event($v, 0, 2, [UIntPtr]::Zero) }`, { ADA_VK: String(KEYS[key].vk), ADA_N: String(times) });
  } else if (OS === "darwin") {
    if (key.startsWith("volume") || key === "mute") await pressKeys(key);
    else await osa([`tell application "Music" to ${key === "playpause" ? "playpause" : key === "next" ? "next track" : "previous track"}`]).catch(() => osa([`tell application "Spotify" to ${key === "playpause" ? "playpause" : key === "next" ? "next track" : "previous track"}`]));
  } else await exec("xdotool", ["key", KEYS[key].x]);
  return { playpause: "Toggled play/pause.", next: "Skipped to the next track.", previous: "Went back a track.", volumeup: "Turned the volume up.", volumedown: "Turned the volume down.", mute: "Toggled mute." }[key]!;
}

/** Timings for `ada bench`: a full look, a change check, and how fast a stop is noticed. */
export async function bench(n: number): Promise<Record<string, unknown>> {
  const pct = (xs: number[], q: number) => {
    const a = [...xs].sort((x, y) => x - y);
    return Math.round(a[Math.min(a.length - 1, Math.floor(q * a.length))] * 10) / 10;
  };
  const time = async (fn: () => Promise<unknown>) => {
    const t = performance.now();
    await fn();
    return performance.now() - t;
  };
  const out: Record<string, unknown> = { platform: process.platform, desktopApp: !!state.hooks.capture, samples: n };
  try {
    const looks: number[] = [];
    for (let i = 0; i < n; i++) looks.push(await time(() => rawCapture()));
    out.look_ms = { p50: pct(looks, 0.5), p95: pct(looks, 0.95) };
  } catch (e) {
    out.look_error = (e as Error).message;
  }
  if (state.hooks.capture) {
    const sigs: number[] = [];
    for (let i = 0; i < n; i++) sigs.push(await time(() => state.hooks.capture!({ sigOnly: true })));
    out.change_check_ms = { p50: pct(sigs, 0.5), p95: pct(sigs, 0.95) };
  }
  const was = state.stopped;
  const t = performance.now();
  stop("bench");
  let noticed = 0;
  try {
    guard();
  } catch {
    noticed = performance.now() - t;
  }
  state.stopped = was;
  orb("idle");
  out.stop_ack_ms = Math.round(noticed * 1000) / 1000;
  return out;
}
