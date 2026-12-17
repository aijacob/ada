/**
 * Music ducking: while ADA listens or speaks, other apps' sound drops to a set share of its
 * volume, and comes back to exactly where it was afterwards.
 *
 *   Windows  each app's own volume in the mixer (Core Audio sessions); ADA's own sound is left alone
 *   macOS    Spotify and Music, through their scripting volume
 *   Linux    every playing stream in PulseAudio or PipeWire (pactl)
 *
 * Nothing here ever turns anything up beyond where it was, and a restore only touches the
 * streams it lowered. If ADA quits mid-duck, the next start puts them back (see restoreSaved).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface DuckSettings {
  enabled: boolean;
  /** Other apps' volume while ADA listens or speaks, as a percent of what it was. */
  level: number;
}

export const DEFAULT_DUCK: DuckSettings = { enabled: true, level: 30 };

export function normDuck(x: any): DuckSettings {
  const n = Number(x?.level);
  return { enabled: x?.enabled !== false, level: Number.isFinite(n) ? Math.max(0, Math.min(90, Math.round(n))) : DEFAULT_DUCK.level };
}

/** A lowered stream: how to find it again, and the volume to give back (0..100). */
export interface Lowered {
  id: string;
  name: string;
  volume: number;
}

function run(cmd: string, args: string[], o: { env?: Record<string, string>; input?: string; timeout?: number } = {}): Promise<string> {
  return new Promise((ok, fail) => {
    let out = "";
    let err = "";
    let child;
    try {
      child = spawn(cmd, args, { env: { ...process.env, ...(o.env ?? {}) }, windowsHide: true, shell: false });
    } catch (e) {
      return fail(e as Error);
    }
    const timer = setTimeout(() => (child.kill(), fail(new Error(`${cmd} took too long`))), o.timeout ?? 8000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.once("error", (e) => (clearTimeout(timer), fail(e)));
    child.once("close", (code) => (clearTimeout(timer), code === 0 ? ok(out.trim()) : fail(new Error((err || out).trim().slice(0, 300) || `${cmd} exited ${code}`))));
    child.stdin.end(o.input ?? "");
  });
}

/* ------------------------------------------------------------------ Linux */

/** Parse `pactl list sink-inputs`: id, app name, process id, volume percent. */
export function parsePactl(text: string): { id: string; name: string; pid: number; volume: number }[] {
  const out: { id: string; name: string; pid: number; volume: number }[] = [];
  for (const block of text.split(/\n(?=Sink Input #)/)) {
    const id = /Sink Input #(\d+)/.exec(block)?.[1];
    if (!id) continue;
    const vol = /^\s*Volume:.*?(\d+)%/m.exec(block)?.[1];
    const name = /application\.name = "([^"]*)"/.exec(block)?.[1] ?? /media\.name = "([^"]*)"/.exec(block)?.[1] ?? "";
    const pid = Number(/application\.process\.id = "(\d+)"/.exec(block)?.[1] ?? 0);
    const corked = /^\s*Corked: yes/m.test(block);
    if (vol !== undefined && !corked) out.push({ id, name, pid, volume: Number(vol) });
  }
  return out;
}

/* ------------------------------------------------------------------ Windows */

const WIN_CS = `
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
namespace AdaDuck {
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { [PreserveSig] int EnumAudioEndpoints(int a, int b, out IntPtr c); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { [PreserveSig] int GetAudioSessionControl(IntPtr a, int b, out IntPtr c); [PreserveSig] int GetSimpleAudioVolume(IntPtr a, int b, out IntPtr c); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int s);
  [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n);
  [PreserveSig] int SetDisplayName(IntPtr a, IntPtr b);
  [PreserveSig] int GetIconPath(IntPtr a);
  [PreserveSig] int SetIconPath(IntPtr a, IntPtr b);
  [PreserveSig] int GetGroupingParam(IntPtr a);
  [PreserveSig] int SetGroupingParam(IntPtr a, IntPtr b);
  [PreserveSig] int RegisterAudioSessionNotification(IntPtr a);
  [PreserveSig] int UnregisterAudioSessionNotification(IntPtr a);
  [PreserveSig] int GetSessionIdentifier(IntPtr a);
  [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetProcessId(out uint pid);
  [PreserveSig] int IsSystemSoundsSession();
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { [PreserveSig] int SetMasterVolume(float v, ref Guid ctx); [PreserveSig] int GetMasterVolume(out float v); }
public static class Mixer {
  static List<IAudioSessionControl2> Sessions() {
    var list = new List<IAudioSessionControl2>();
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return list;
    var iid = typeof(IAudioSessionManager2).GUID; object o;
    if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return list;
    IAudioSessionEnumerator se; if (((IAudioSessionManager2)o).GetSessionEnumerator(out se) != 0) return list;
    int n; se.GetCount(out n);
    for (int i = 0; i < n; i++) { IAudioSessionControl2 c; if (se.GetSession(i, out c) == 0) list.Add(c); }
    return list;
  }
  // "id|pid|name|volume" per playing app session, skipping system sounds and the given pids
  public static string Duck(float share, string skip) {
    var sb = new StringBuilder(); var no = new HashSet<string>(skip.Split(','));
    foreach (var c in Sessions()) {
      try {
        uint pid; c.GetProcessId(out pid);
        if (c.IsSystemSoundsSession() == 0 || pid == 0 || no.Contains(pid.ToString())) continue;
        int st; c.GetState(out st); if (st != 1) continue; // only sessions that are playing
        string id; c.GetSessionInstanceIdentifier(out id);
        string name = ""; try { name = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
        if (name.Equals("ADA", StringComparison.OrdinalIgnoreCase)) continue;
        var v = (ISimpleAudioVolume)c; float now; v.GetMasterVolume(out now);
        var g = Guid.Empty; v.SetMasterVolume(now * share, ref g);
        sb.Append(id.Replace("|", "_")).Append('|').Append(pid).Append('|').Append(name).Append('|').Append((int)Math.Round(now * 100)).Append('\\n');
      } catch {}
    }
    return sb.ToString();
  }
  // "id=volume;id=volume": put each session back
  public static int Restore(string spec) {
    var want = new Dictionary<string, float>();
    foreach (var part in spec.Split(';')) { var kv = part.Split('='); if (kv.Length == 2) { float f; if (float.TryParse(kv[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out f)) want[kv[0]] = f / 100f; } }
    int done = 0;
    foreach (var c in Sessions()) {
      try { string id; c.GetSessionInstanceIdentifier(out id); id = id.Replace("|", "_"); float f;
        if (want.TryGetValue(id, out f)) { var g = Guid.Empty; ((ISimpleAudioVolume)c).SetMasterVolume(f, ref g); done++; } } catch {}
    }
    return done;
  }
}
}`;

const winPrelude = () => `$ErrorActionPreference = 'Stop'
$dll = $env:ADA_DUCK_DLL
if (-not ([System.Management.Automation.PSTypeName]'AdaDuck.Mixer').Type) {
  if (-not (Test-Path $dll)) { Add-Type -TypeDefinition $env:ADA_DUCK_CS -OutputAssembly $dll -OutputType Library }
  Add-Type -Path $dll
}
`;
const winEnv = () => ({ ADA_DUCK_DLL: join(tmpdir(), "ada-duck-3.dll"), ADA_DUCK_CS: WIN_CS });
const winPs = (script: string, env: Record<string, string>) =>
  run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", "-"], { env: { ...winEnv(), ...env }, input: winPrelude() + script, timeout: 15000 });

export function parseWinDuck(text: string): Lowered[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.split("|"))
    .filter((p) => p.length >= 4 && p[0])
    .map((p) => ({ id: p[0], name: p[2], volume: Number(p[3]) }))
    .filter((x) => Number.isFinite(x.volume));
}

/* ------------------------------------------------------------------ macOS */

const MAC_APPS = ["Spotify", "Music"];

/* ------------------------------------------------------------------ the ducker */

export class Ducker {
  private lowered: Lowered[] = [];
  private active = false;
  private busy: Promise<unknown> = Promise.resolve();
  private savePath: string;

  constructor(dataDir: string, private skipPids: () => number[] = () => [process.pid, process.ppid]) {
    this.savePath = join(dataDir, "ducked.json");
  }

  get isDucked() {
    return this.active;
  }

  /** Lower other apps to `level` percent of their volume. Safe to call twice. */
  duck(level: number): Promise<void> {
    if (this.active) return Promise.resolve();
    this.active = true;
    return this.queue(async () => {
      const share = Math.max(0, Math.min(0.9, level / 100));
      try {
        this.lowered = await this.lower(share);
      } catch {
        this.lowered = [];
      }
      this.persist();
    });
  }

  /** Put back exactly what was lowered. */
  restore(): Promise<void> {
    if (!this.active) return Promise.resolve();
    this.active = false;
    return this.queue(async () => {
      const back = this.lowered;
      this.lowered = [];
      if (back.length) await this.raise(back).catch(() => {});
      this.persist();
    });
  }

  /** After a crash: give back anything still lowered from last time. */
  async restoreSaved(): Promise<number> {
    if (!existsSync(this.savePath)) return 0;
    let back: Lowered[] = [];
    try {
      back = JSON.parse(readFileSync(this.savePath, "utf8"));
    } catch {
      /* ignore */
    }
    try {
      unlinkSync(this.savePath);
    } catch {
      /* ignore */
    }
    if (!Array.isArray(back) || !back.length) return 0;
    await this.raise(back).catch(() => {});
    return back.length;
  }

  private queue(fn: () => Promise<void>): Promise<void> {
    const next = this.busy.then(fn, fn);
    this.busy = next.catch(() => {});
    return next;
  }

  private persist() {
    try {
      if (this.lowered.length) writeFileSync(this.savePath, JSON.stringify(this.lowered));
      else if (existsSync(this.savePath)) unlinkSync(this.savePath);
    } catch {
      /* not fatal */
    }
  }

  private async lower(share: number): Promise<Lowered[]> {
    const skip = new Set(this.skipPids().map(String));
    if (process.platform === "win32") {
      const out = await winPs(`[AdaDuck.Mixer]::Duck([float]$env:ADA_SHARE, $env:ADA_SKIP)`, { ADA_SHARE: String(share), ADA_SKIP: [...skip].join(",") });
      return parseWinDuck(out);
    }
    if (process.platform === "darwin") {
      const js = `function run(argv){const share=parseFloat(argv[0]);const out=[];for(const n of ${JSON.stringify(MAC_APPS)}){try{const a=Application(n);if(!a.running())continue;if(a.playerState&&String(a.playerState())!=="playing")continue;const v=a.soundVolume();a.soundVolume=Math.round(v*share);out.push(n+"|"+v)}catch(e){}}return out.join("\\n")}`;
      const out = await run("osascript", ["-l", "JavaScript", "-e", js, String(share)]);
      return out
        .split("\n")
        .map((l) => l.split("|"))
        .filter((p) => p.length === 2 && MAC_APPS.includes(p[0]))
        .map((p) => ({ id: p[0], name: p[0], volume: Number(p[1]) }));
    }
    const streams = parsePactl(await run("pactl", ["list", "sink-inputs"]));
    const out: Lowered[] = [];
    for (const s of streams) {
      if (skip.has(String(s.pid)) || /^(ada|electron)$/i.test(s.name)) continue;
      await run("pactl", ["set-sink-input-volume", s.id, `${Math.round(s.volume * share)}%`]).catch(() => {});
      out.push({ id: s.id, name: s.name, volume: s.volume });
    }
    return out;
  }

  private async raise(back: Lowered[]): Promise<void> {
    if (process.platform === "win32") {
      await winPs(`[AdaDuck.Mixer]::Restore($env:ADA_SPEC) | Out-Null`, { ADA_SPEC: back.map((b) => `${b.id}=${b.volume}`).join(";") });
      return;
    }
    if (process.platform === "darwin") {
      const js = `function run(argv){const want=JSON.parse(argv[0]);for(const k of Object.keys(want)){try{const a=Application(k);if(a.running())a.soundVolume=want[k]}catch(e){}}}`;
      const want: Record<string, number> = {};
      for (const b of back) if (MAC_APPS.includes(b.id)) want[b.id] = Math.round(b.volume);
      await run("osascript", ["-l", "JavaScript", "-e", js, JSON.stringify(want)]);
      return;
    }
    for (const b of back) if (/^\d+$/.test(b.id)) await run("pactl", ["set-sink-input-volume", b.id, `${Math.round(b.volume)}%`]).catch(() => {});
  }
}
