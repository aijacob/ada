import { statfsSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { closest } from "../voice/names.js";
import { dry, exec, guard, has, orb, osa, ps, pressKeys, stepAside } from "./desktop.js";

/**
 * The computer itself: its volume and brightness, windows (put them left, right, on the other screen, close them),
 * dark mode, Wi-Fi and Bluetooth, locking, sleeping, restarting, and what it can say about itself.
 * As everywhere in ADA's hands, values reach a script through the environment, never pasted into it.
 */
export type MachineAction =
  | "volume" | "mute" | "unmute"
  | "brightness"
  | "window" | "close_app"
  | "dark_mode" | "light_mode"
  | "wifi_on" | "wifi_off" | "bluetooth_on" | "bluetooth_off"
  | "lock" | "sleep" | "screen_off" | "shut_down" | "restart" | "sign_out" | "cancel_shutdown"
  | "empty_bin"
  | "battery" | "storage" | "network" | "volume_level" | "brightness_level";

export interface MachineArgs {
  action: MachineAction;
  /** volume and brightness: a level (0 to 100), or a change (+10, -10) */
  level?: number;
  change?: number;
  /** window: what to do with it */
  how?: "left" | "right" | "top" | "bottom" | "maximize" | "minimize" | "restore" | "close" | "other_screen" | "center";
  /** the app or window meant; empty means the one in front */
  name?: string;
}

/** These stop work or can't be taken back: they always ask first. */
export const MACHINE_ASKS: Partial<Record<MachineAction, [string, string]>> = {
  shut_down: ["Shut down the computer", "Anything unsaved in open apps is lost. You'll have a minute to say “cancel the shutdown”."],
  restart: ["Restart the computer", "Anything unsaved in open apps is lost. You'll have a minute to say “cancel the restart”."],
  sign_out: ["Sign out of the computer", "Open apps close. Anything unsaved in them is lost."],
  empty_bin: ["Empty the Recycle Bin", "Everything in it is gone for good."],
};

const OS = process.platform;
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** The Windows side: the master volume, windows by handle, and monitors that dim over their cable. */
const WIN_CS = `
if (-not ([System.Management.Automation.PSTypeName]'AdaM').Type) {
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class AdaMEnumCom {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface AdaMEnum { [PreserveSig] int EnumAudioEndpoints(int a, int b, out IntPtr c); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out AdaMDev dev); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface AdaMDev { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface AdaMVol {
  [PreserveSig] int RegisterControlChangeNotify(IntPtr n); [PreserveSig] int UnregisterControlChangeNotify(IntPtr n);
  [PreserveSig] int GetChannelCount(out uint c);
  [PreserveSig] int SetMasterVolumeLevel(float db, ref Guid g); [PreserveSig] int SetMasterVolumeLevelScalar(float v, ref Guid g);
  [PreserveSig] int GetMasterVolumeLevel(out float db); [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
  [PreserveSig] int SetChannelVolumeLevel(uint c, float db, ref Guid g); [PreserveSig] int SetChannelVolumeLevelScalar(uint c, float v, ref Guid g);
  [PreserveSig] int GetChannelVolumeLevel(uint c, out float db); [PreserveSig] int GetChannelVolumeLevelScalar(uint c, out float v);
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
public static class AdaM {
  static AdaMVol Vol() {
    var e = (AdaMEnum)(object)new AdaMEnumCom(); AdaMDev d;
    if (e.GetDefaultAudioEndpoint(0, 1, out d) != 0 || d == null) throw new Exception("no speakers or headphones are connected");
    var iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A"); object o;
    if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) throw new Exception("the sound device didn't answer");
    return (AdaMVol)o;
  }
  public static int Volume() { float v; Vol().GetMasterVolumeLevelScalar(out v); return (int)Math.Round(v * 100); }
  public static bool Muted() { bool m; Vol().GetMute(out m); return m; }
  public static void SetVolume(int p) { var g = Guid.Empty; var v = Vol(); v.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, p)) / 100f, ref g); if (p > 0) v.SetMute(false, ref g); }
  public static void Mute(bool m) { var g = Guid.Empty; Vol().SetMute(m, ref g); }

  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT m; public RECT w; public uint f; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  delegate bool MonProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int InternalGetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int n);
  static string Title(IntPtr h) { var sb = new StringBuilder(400); InternalGetWindowText(h, sb, 400); return sb.ToString(); }

  // every open window: handle, program, title
  public static string List() {
    var lines = new List<string>(); var front = GetForegroundWindow();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || (GetWindowLong(h, -20) & 0x80) != 0) return true;
      string t = Title(h); if (t.Length == 0 || t == "Program Manager") return true;
      uint pid; GetWindowThreadProcessId(h, out pid); string n = "?";
      try { n = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
      lines.Add(h.ToInt64() + "\\t" + n + "\\t" + t.Replace("\\t", " ").Replace("\\n", " ") + "\\t" + (h == front ? "1" : "0"));
      return true;
    }, IntPtr.Zero);
    return string.Join("\\n", lines);
  }
  public static void Close(long h) { PostMessage(new IntPtr(h), 0x0010, IntPtr.Zero, IntPtr.Zero); }
  public static void Front(long n) {
    var h = new IntPtr(n); if (IsIconic(h)) ShowWindow(h, 9);
    // Windows lets a program change the window in front only while a key is down
    keybd_event(0x12, 0, 0, UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12, 0, 2, UIntPtr.Zero);
  }
  public static string Place(long n, string how) {
    var h = new IntPtr(n);
    if (how == "minimize") { ShowWindow(h, 6); return "ok"; }
    if (how == "maximize") { ShowWindow(h, 3); return "ok"; }
    if (how == "restore") { ShowWindow(h, 9); return "ok"; }
    var mon = MonitorFromWindow(h, 2); var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO)); GetMonitorInfo(mon, ref mi);
    var w = mi.w; bool big = IsZoomed(h);
    if (how == "other_screen") {
      var all = new List<IntPtr>(); EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr l) => { all.Add(m); return true; }, IntPtr.Zero);
      if (all.Count < 2) return "one";
      var to = all[(all.IndexOf(mon) + 1) % all.Count]; var ti = new MONITORINFO(); ti.cbSize = mi.cbSize; GetMonitorInfo(to, ref ti);
      if (big || IsIconic(h)) ShowWindow(h, 9);
      RECT now; GetWindowRect(h, out now); int ww = Math.Min(now.R - now.L, ti.w.R - ti.w.L), hh = Math.Min(now.B - now.T, ti.w.B - ti.w.T);
      SetWindowPos(h, IntPtr.Zero, ti.w.L + (ti.w.R - ti.w.L - ww) / 2, ti.w.T + (ti.w.B - ti.w.T - hh) / 2, ww, hh, 0x0014);
      if (big) ShowWindow(h, 3);
      return "ok";
    }
    if (big || IsIconic(h)) ShowWindow(h, 9);
    int x = w.L, y = w.T, cw = w.R - w.L, ch = w.B - w.T;
    if (how == "left" || how == "right") { cw /= 2; if (how == "right") x += cw; }
    else if (how == "top" || how == "bottom") { ch /= 2; if (how == "bottom") y += ch; }
    else { x += cw / 6; y += ch / 8; cw = cw * 2 / 3; ch = ch * 3 / 4; }
    // windows have an invisible border: measure it, so two halves meet without a gap
    RECT o, v; GetWindowRect(h, out o); int l1 = 0, r1 = 0, b1 = 0;
    if (DwmGetWindowAttribute(h, 9, out v, 16) == 0) { l1 = v.L - o.L; r1 = o.R - v.R; b1 = o.B - v.B; }
    SetWindowPos(h, IntPtr.Zero, x - l1, y, cw + l1 + r1, ch + b1, 0x0014);
    return "ok";
  }
  public static void ScreenOff() { PostMessage(new IntPtr(0xFFFF), 0x0112, new IntPtr(0xF170), new IntPtr(2)); }
  public static void ThemeChanged() { IntPtr r; SendMessageTimeout(new IntPtr(0xFFFF), 0x001A, IntPtr.Zero, "ImmersiveColorSet", 2, 500, out r); }

  // monitors on a cable take brightness over it (DDC/CI)
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PHYS { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PHYS[] a);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint cur, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitor(IntPtr h);
  /** -1 reads; answers the level now, or -1 when no monitor listens. */
  public static int Ddc(int level) {
    int got = -1; var all = new List<IntPtr>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr l) => { all.Add(m); return true; }, IntPtr.Zero);
    foreach (var m in all) { uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) continue; var a = new PHYS[n]; if (!GetPhysicalMonitorsFromHMONITOR(m, n, a)) continue;
      foreach (var p in a) { uint lo, cur, hi; if (GetMonitorBrightness(p.h, out lo, out cur, out hi) && hi > lo) { if (level >= 0) { SetMonitorBrightness(p.h, lo + (uint)Math.Round((hi - lo) * level / 100.0)); got = level; } else got = (int)Math.Round((cur - lo) * 100.0 / (hi - lo)); } DestroyPhysicalMonitor(p.h); } }
    return got;
  }
}
"@
}
`;
/** For checks: compiles the Windows helper and says what it can reach. */
export const WINDOWS_HELPER = WIN_CS;
const win = (script: string, env: Record<string, string> = {}) => ps(WIN_CS + script, env);

// ---------------------------------------------------------------- volume

async function readVolume(): Promise<number> {
  if (OS === "win32") return Number(await win("[AdaM]::Volume()"));
  if (OS === "darwin") return Number(await osa(["output volume of (get volume settings)"]));
  if (await has("wpctl")) return clamp(Number(/([\d.]+)/.exec(await exec("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"]))?.[1] ?? 0) * 100);
  if (await has("pactl")) return clamp(Number(/(\d+)%/.exec(await exec("pactl", ["get-sink-volume", "@DEFAULT_SINK@"]))?.[1] ?? 0));
  return clamp(Number(/\[(\d+)%\]/.exec(await exec("amixer", ["get", "Master"]))?.[1] ?? 0));
}
async function setVolume(p: number) {
  if (OS === "win32") await win("[AdaM]::SetVolume([int]$env:ADA_LEVEL)", { ADA_LEVEL: String(p) });
  else if (OS === "darwin") await osa(["on run argv", "set volume output volume ((item 1 of argv) as integer)", "if ((item 1 of argv) as integer) > 0 then set volume without output muted", "end run"], [String(p)]);
  else if (await has("wpctl")) await exec("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", `${p}%`]);
  else if (await has("pactl")) await exec("pactl", ["set-sink-volume", "@DEFAULT_SINK@", `${p}%`]);
  else await exec("amixer", ["set", "Master", `${p}%`]);
}
async function setMute(m: boolean) {
  if (OS === "win32") await win("[AdaM]::Mute($env:ADA_ON -eq '1')", { ADA_ON: m ? "1" : "0" });
  else if (OS === "darwin") await osa([`set volume ${m ? "with" : "without"} output muted`]);
  else if (await has("wpctl")) await exec("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", m ? "1" : "0"]);
  else if (await has("pactl")) await exec("pactl", ["set-sink-mute", "@DEFAULT_SINK@", m ? "1" : "0"]);
  else await exec("amixer", ["set", "Master", m ? "mute" : "unmute"]);
}

// ---------------------------------------------------------------- brightness

const NO_DIM = "this screen doesn't let the computer set its brightness. Its own buttons do";
async function readBrightness(): Promise<number> {
  if (OS === "win32") {
    const out = await win(`$b = $null; try { $b = (Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness } catch {}
if ($null -eq $b) { $b = [AdaM]::Ddc(-1) }
"$b"`);
    const n = Number(out);
    if (!Number.isFinite(n) || n < 0) throw new Error(NO_DIM);
    return n;
  }
  if (OS === "linux" && (await has("brightnessctl"))) return clamp(Number(/(\d+)%/.exec(await exec("brightnessctl", ["-m"]))?.[1] ?? 50));
  throw new Error(OS === "darwin" ? "macOS doesn't say how bright the screen is" : NO_DIM);
}
async function setBrightness(p: number) {
  if (OS === "win32") {
    const out = await win(
      `$done = $false
try { $m = Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods -ErrorAction Stop; if ($m) { $m | ForEach-Object { $_.WmiSetBrightness(1, [byte][int]$env:ADA_LEVEL) | Out-Null }; $done = $true } } catch {}
if ([AdaM]::Ddc([int]$env:ADA_LEVEL) -ge 0) { $done = $true }
"$done"`,
      { ADA_LEVEL: String(p) },
    );
    if (!/true/i.test(out)) throw new Error(NO_DIM);
  } else if (OS === "darwin") {
    // no level can be set without extra tools: 16 steps, counted from the bottom
    await osa(["on run argv", 'tell application "System Events"', "repeat 16 times", "key code 145", "end repeat", "repeat ((item 1 of argv) as integer) times", "key code 144", "end repeat", "end tell", "end run"], [String(Math.max(1, Math.round((p / 100) * 16)))]);
  } else if (await has("brightnessctl")) await exec("brightnessctl", ["set", `${Math.max(1, p)}%`]);
  else throw new Error(NO_DIM);
}

// ---------------------------------------------------------------- windows

export interface OpenWindow { id: string; app: string; title: string; front: boolean }

/** What programs are called, by what people say. */
const PROGRAMS: Record<string, string[]> = {
  word: ["winword"], excel: ["excel"], powerpoint: ["powerpnt"], outlook: ["outlook", "olk"], onenote: ["onenote"], edge: ["msedge"], "microsoft edge": ["msedge"], chrome: ["chrome"], "google chrome": ["chrome"], firefox: ["firefox"],
  "file explorer": ["explorer"], explorer: ["explorer"], files: ["explorer"], teams: ["ms-teams", "teams"], "vs code": ["code"], vscode: ["code"], "visual studio code": ["code"], code: ["code"], terminal: ["windowsterminal", "wt"], notepad: ["notepad"], calculator: ["calculatorapp", "calculator"], paint: ["mspaint"],
  whatsapp: ["whatsapp", "whatsapp.root"], spotify: ["spotify"], discord: ["discord"], slack: ["slack"], zoom: ["zoom"], photos: ["photos"], "task manager": ["taskmgr"], acrobat: ["acrobat", "acrord32"], "adobe reader": ["acrord32", "acrobat"],
};

/** The open windows that a spoken name means, best first. Pure, for tests. */
export function matchWindows(name: string, list: OpenWindow[]): OpenWindow[] {
  const want = name.toLowerCase().replace(/^(?:the|my|this|that)\s+/, "").replace(/\s+(?:window|windows|app|application|program|browser)$/, "").trim();
  if (!want) return [];
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const exe = PROGRAMS[want] ?? [];
  const byApp = list.filter((w) => exe.includes(w.app.toLowerCase()) || flat(w.app) === flat(want));
  if (byApp.length) return byApp;
  const inTitle = list.filter((w) => w.title.toLowerCase().includes(want) || w.app.toLowerCase().includes(want));
  if (inTitle.length) return inTitle;
  const near = closest(want, list, (w) => [w.app, ...w.title.split(/\s+[-–—|]\s+/)], 0.78);
  return near ? [near] : [];
}

/** The windows that are open, with a handle for each. */
export async function windows(): Promise<OpenWindow[]> {
  if (OS === "win32") {
    return (await win("[AdaM]::List()")).split(/\r?\n/).map((l) => l.split("\t")).filter((p) => p.length === 4 && !/^(?:ada|electron)$/i.test(p[1])).map(([id, app, title, f]) => ({ id, app, title, front: f === "1" }));
  }
  if (OS === "darwin") {
    const out = await osa(['tell application "System Events"', "set out to \"\"", "set f to name of first application process whose frontmost is true", "repeat with p in (application processes whose background only is false)", 'set out to out & (name of p) & tab & (name of p) & tab & (f is (name of p)) & linefeed', "end repeat", "return out", "end tell"]);
    return out.split("\n").map((l) => l.split("\t")).filter((p) => p.length === 3 && !/^(?:ada|electron)$/i.test(p[0])).map(([app, title, f]) => ({ id: app, app, title, front: /true/.test(f) }));
  }
  const out = await exec("wmctrl", ["-lx"]).catch(() => "");
  const front = await exec("xdotool", ["getactivewindow"]).catch(() => "");
  return out.split("\n").map((l) => /^(0x[0-9a-f]+)\s+\S+\s+(\S+)\s+\S+\s+(.*)$/i.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ id: m[1], app: m[2].split(".").pop() ?? m[2], title: m[3], front: Number(m[1]) === Number(front) }));
}

/** Bring one forward. */
export async function bringFront(w: OpenWindow) {
  if (OS === "win32") await win("[AdaM]::Front([long]$env:ADA_H)", { ADA_H: w.id });
  else if (OS === "darwin") await osa(["on run argv", "tell application (item 1 of argv) to activate", "end run"], [w.app]);
  else await exec("wmctrl", ["-i", "-a", w.id]);
}

const readable = (w: OpenWindow) => {
  const parts = w.title.split(/\s+[-–—|]\s+/);
  return (parts.length > 1 ? parts[parts.length - 1] : w.title).slice(0, 60) || w.app;
};

async function pick(name: string | undefined): Promise<OpenWindow[]> {
  await stepAside();
  const list = await windows();
  if (name) {
    const hit = matchWindows(name, list);
    if (!hit.length) throw new Error(`${name} doesn't seem to be open`);
    return hit;
  }
  const front = list.find((w) => w.front) ?? list[0];
  if (!front) throw new Error("no window is open");
  return [front];
}

const MAC_PLACE: Record<string, string> = {
  left: "{0, 0, 0.5, 1}", right: "{0.5, 0, 0.5, 1}", top: "{0, 0, 1, 0.5}", bottom: "{0, 0.5, 1, 0.5}", maximize: "{0, 0, 1, 1}", center: "{0.1667, 0.125, 0.6667, 0.75}",
};

async function place(a: MachineArgs): Promise<string> {
  const how = a.how ?? "maximize";
  const [w] = await pick(a.name);
  const what = a.name ? readable(w) : "it";
  if (how === "close") return closeThem([w], a.name ? readable(w) : "that window");
  if (OS === "win32") {
    if ((await win("[AdaM]::Place([long]$env:ADA_H, $env:ADA_HOW)", { ADA_H: w.id, ADA_HOW: how })) === "one") return "There's only one screen connected.";
    if (a.name && how !== "minimize") await bringFront(w);
  } else if (OS === "darwin") {
    if (how === "minimize") await osa(["on run argv", 'tell application "System Events" to tell process (item 1 of argv) to set value of attribute "AXMinimized" of window 1 to true', "end run"], [w.app]);
    else if (how === "other_screen") return "I can't move windows between screens on a Mac yet.";
    else
      await osa(["on run argv", 'tell application "Finder" to set b to bounds of window of desktop', `set f to ${MAC_PLACE[how] ?? MAC_PLACE.center}`, "set sw to item 3 of b", "set sh to (item 4 of b) - 25", 'tell application "System Events" to tell process (item 1 of argv)', "set position of window 1 to {(item 1 of f) * sw, 25 + (item 2 of f) * sh}", "set size of window 1 to {(item 3 of f) * sw, (item 4 of f) * sh}", "end tell", "end run"], [w.app]);
  } else {
    if (how === "minimize") await exec("xdotool", ["windowminimize", w.id]);
    else if (how === "maximize") await exec("wmctrl", ["-i", "-r", w.id, "-b", "add,maximized_vert,maximized_horz"]);
    else {
      const [sw, sh] = (await exec("xdotool", ["getdisplaygeometry"])).split(/\s+/).map(Number);
      const [x, y, ww, hh] = { left: [0, 0, 0.5, 1], right: [0.5, 0, 0.5, 1], top: [0, 0, 1, 0.5], bottom: [0, 0.5, 1, 0.5] }[how as string] ?? [1 / 6, 1 / 8, 2 / 3, 3 / 4];
      await exec("wmctrl", ["-i", "-r", w.id, "-b", "remove,maximized_vert,maximized_horz"]);
      await exec("wmctrl", ["-i", "-r", w.id, "-e", `0,${[x * sw, y * sh, ww * sw, hh * sh].map(Math.round).join(",")}`]);
    }
  }
  const done: Record<string, string> = { left: `Put ${what} on the left.`, right: `Put ${what} on the right.`, top: `Put ${what} at the top.`, bottom: `Put ${what} at the bottom.`, maximize: "Made it big.", minimize: `Minimised ${what}.`, restore: `Brought ${what} back.`, other_screen: `Moved ${what} to the other screen.`, center: `Put ${what} in the middle.` };
  return done[how] ?? "Done.";
}

async function closeThem(list: OpenWindow[], label: string): Promise<string> {
  if (OS === "win32") for (const w of list) await win("[AdaM]::Close([long]$env:ADA_H)", { ADA_H: w.id });
  else if (OS === "darwin") await osa(["on run argv", "tell application (item 1 of argv) to quit", "end run"], [list[0].app]);
  else for (const w of list) await exec("wmctrl", ["-i", "-c", w.id]);
  // an app with unsaved work asks, and stays: say so rather than claim it closed
  await new Promise((r) => setTimeout(r, 900));
  const left = await windows().catch(() => [] as OpenWindow[]);
  const still = left.filter((w) => list.some((x) => x.id === w.id && x.app === w.app));
  return still.length ? `I asked ${label} to close, but it's still open. It may be asking you to save something.` : `Closed ${label}.`;
}

// ---------------------------------------------------------------- the rest

async function dark(on: boolean): Promise<string> {
  if (OS === "win32")
    await win(
      `$k = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
Set-ItemProperty -Path $k -Name AppsUseLightTheme -Value ([int]$env:ADA_LIGHT) -Type DWord
Set-ItemProperty -Path $k -Name SystemUsesLightTheme -Value ([int]$env:ADA_LIGHT) -Type DWord
[AdaM]::ThemeChanged()`,
      { ADA_LIGHT: on ? "0" : "1" },
    );
  else if (OS === "darwin") await osa([`tell application "System Events" to tell appearance preferences to set dark mode to ${on}`]);
  else await exec("gsettings", ["set", "org.gnome.desktop.interface", "color-scheme", on ? "prefer-dark" : "prefer-light"]);
  return `${on ? "Dark" : "Light"} mode is on.`;
}

async function radio(kind: "WiFi" | "Bluetooth", on: boolean): Promise<string> {
  const label = kind === "WiFi" ? "Wi-Fi" : "Bluetooth";
  if (OS === "win32") {
    const out = await ps(
      `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Wait-Op($op, $t) { $task = $as.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(8000) | Out-Null; $task.Result }
[Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime] | Out-Null
Wait-Op ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]) | Out-Null
$r = Wait-Op ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) | Where-Object { "$($_.Kind)" -eq $env:ADA_KIND } | Select-Object -First 1
if (-not $r) { 'NONE' } else { "$(Wait-Op ($r.SetStateAsync($env:ADA_ON)) ([Windows.Devices.Radios.RadioAccessStatus]))" }`,
      { ADA_KIND: kind, ADA_ON: on ? "On" : "Off" },
    );
    if (/NONE/.test(out)) return `This computer has no ${label} I can switch.`;
    if (!/Allowed/.test(out)) throw new Error(`Windows didn't let me switch ${label}`);
  } else if (OS === "darwin") {
    if (kind === "Bluetooth") return "macOS doesn't let apps switch Bluetooth. I can open its settings: say “open Bluetooth settings”.";
    const port = /Hardware Port: Wi-Fi\s+Device: (\w+)/.exec(await exec("networksetup", ["-listallhardwareports"]))?.[1] ?? "en0";
    await exec("networksetup", ["-setairportpower", port, on ? "on" : "off"]);
  } else if (kind === "WiFi") await exec("nmcli", ["radio", "wifi", on ? "on" : "off"]);
  else await exec("rfkill", [on ? "unblock" : "block", "bluetooth"]);
  return `${label} is ${on ? "on" : "off"}.`;
}

async function power(action: MachineAction): Promise<string> {
  const bye = { shut_down: "Shutting down in a minute. Say “cancel the shutdown” to stop it.", restart: "Restarting in a minute. Say “cancel the restart” to stop it.", sign_out: "Signing you out.", sleep: "Going to sleep.", lock: "Locked.", cancel_shutdown: "Okay, it's staying on." } as Record<string, string>;
  if (OS === "win32") {
    if (action === "lock") await exec("rundll32.exe", ["user32.dll,LockWorkStation"]);
    else if (action === "sleep") void ps("Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false) | Out-Null").catch(() => {});
    else if (action === "cancel_shutdown") await exec("shutdown.exe", ["/a"]).catch(() => Promise.reject(new Error("nothing was about to shut down")));
    else await exec("shutdown.exe", action === "shut_down" ? ["/s", "/t", "60"] : action === "restart" ? ["/r", "/t", "60"] : ["/l"]);
  } else if (OS === "darwin") {
    if (action === "lock") await osa(['tell application "System Events" to keystroke "q" using {command down, control down}']);
    else if (action === "sleep") await exec("pmset", ["sleepnow"]);
    else if (action === "cancel_shutdown") clearTimeout(pendingPower), (pendingPower = undefined);
    else if (action === "sign_out") await osa(['tell application "System Events" to log out']);
    else later(() => void osa([`tell application "System Events" to ${action === "restart" ? "restart" : "shut down"}`]).catch(() => {}));
  } else {
    if (action === "lock") await exec("loginctl", ["lock-session"]);
    else if (action === "sleep") await exec("systemctl", ["suspend"]);
    else if (action === "cancel_shutdown") clearTimeout(pendingPower), (pendingPower = undefined), await exec("shutdown", ["-c"]).catch(() => {});
    else if (action === "sign_out") await exec("loginctl", ["terminate-session", process.env.XDG_SESSION_ID ?? ""]);
    else later(() => void exec("systemctl", [action === "restart" ? "reboot" : "poweroff"]).catch(() => {}));
  }
  return bye[action];
}
let pendingPower: ReturnType<typeof setTimeout> | undefined;
const later = (f: () => void) => (clearTimeout(pendingPower), (pendingPower = setTimeout(f, 60_000)));

async function battery(): Promise<string> {
  let pct = -1;
  let plugged = false;
  let left = 0;
  if (OS === "win32") {
    const [p, line, secs] = (await ps(`Add-Type -AssemblyName System.Windows.Forms; $s = [System.Windows.Forms.SystemInformation]::PowerStatus; "$([int]($s.BatteryLifePercent * 100))|$($s.PowerLineStatus)|$($s.BatteryLifeRemaining)|$($s.BatteryChargeStatus)"`)).split("|").concat("");
    pct = Number(p) > 100 || /NoSystemBattery/.test(line + secs) ? -1 : Number(p);
    plugged = line === "Online";
    left = Number(secs);
  } else if (OS === "darwin") {
    const out = await exec("pmset", ["-g", "batt"]);
    pct = Number(/(\d+)%/.exec(out)?.[1] ?? -1);
    plugged = /AC Power/.test(out);
    const t = /(\d+):(\d+) remaining/.exec(out);
    if (t) left = Number(t[1]) * 3600 + Number(t[2]) * 60;
  } else {
    const out = await exec("sh", ["-c", "cat /sys/class/power_supply/BAT*/capacity /sys/class/power_supply/BAT*/status 2>/dev/null"]).catch(() => "");
    pct = Number(/\d+/.exec(out)?.[0] ?? -1);
    plugged = !/Discharging/.test(out);
  }
  if (pct < 0) return "This computer has no battery: it runs from the wall.";
  const h = left > 0 && left < 100 * 3600 ? `, about ${left >= 5400 ? `${Math.round(left / 3600)} hours` : `${Math.max(1, Math.round(left / 60))} minutes`} left` : "";
  return `${pct} percent${plugged ? (pct >= 100 ? ", and plugged in" : ", and charging") : h}.`;
}

function storage(): string {
  const roots = OS === "win32" ? ["C", "D", "E", "F"].map((d) => `${d}:\\`) : [homedir()];
  const out: string[] = [];
  for (const r of roots)
    try {
      const s = statfsSync(r);
      const [free, all] = [Number(s.bavail) * Number(s.bsize), Number(s.blocks) * Number(s.bsize)];
      if (all > 2e9) out.push(`${Math.round(free / 1e9)} GB free of ${Math.round(all / 1e9)}${OS === "win32" ? ` on ${r[0]}` : ""}`);
    } catch {
      /* no such drive */
    }
  return out.length ? `${out.join(", ")}.` : "I couldn't read the drives.";
}

async function network(): Promise<string> {
  const ip = Object.values(networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal && !/^169\.254\./.test(a.address))?.address;
  let wifi = "";
  if (OS === "win32") wifi = /^\s*SSID\s*:\s*(.+)$/m.exec(await exec("netsh", ["wlan", "show", "interfaces"]).catch(() => ""))?.[1]?.trim() ?? "";
  else if (OS === "darwin") wifi = /Current Wi-Fi Network: (.+)/.exec(await exec("networksetup", ["-getairportnetwork", "en0"]).catch(() => ""))?.[1]?.trim() ?? "";
  else wifi = (await exec("sh", ["-c", "nmcli -t -f active,ssid dev wifi | grep '^yes' | cut -d: -f2"]).catch(() => "")).trim();
  if (!ip) return "It isn't connected to a network.";
  return `${wifi ? `You're on ${wifi}. ` : ""}This computer's address on the network is ${ip}.`;
}

const READS = new Set<MachineAction>(["battery", "storage", "network", "volume_level", "brightness_level"]);

/** Do one thing to the computer, and say it. The asking (MACHINE_ASKS) is the caller's. */
export async function machine(a: MachineArgs, dryRun = false): Promise<string> {
  if (!READS.has(a.action)) {
    if (dryRun) return dry(a.action.replace(/_/g, " ") + (a.name ? ` (${a.name})` : ""));
    guard();
    orb("working");
  }
  switch (a.action) {
    case "volume": {
      const p = clamp(a.level ?? (await readVolume()) + (a.change ?? 10));
      await setVolume(p);
      return p === 0 ? "The sound is all the way down." : `Volume ${p}.`;
    }
    case "volume_level":
      return `The volume is at ${await readVolume()}.`;
    case "mute":
    case "unmute":
      try {
        await setMute(a.action === "mute");
      } catch (e) {
        if (OS !== "win32") throw e;
        await pressKeys("mute");
      }
      return a.action === "mute" ? "Muted." : "Sound's back on.";
    case "brightness": {
      if (a.level === undefined && OS === "darwin") {
        await osa(["on run argv", 'tell application "System Events" to repeat 3 times', "key code ((item 1 of argv) as integer)", "end repeat", "end run"], [(a.change ?? 10) > 0 ? "144" : "145"]);
        return (a.change ?? 10) > 0 ? "Brighter." : "Dimmer.";
      }
      const p = Math.max(5, clamp(a.level ?? (await readBrightness()) + (a.change ?? 20)));
      await setBrightness(p);
      return `Brightness ${p}.`;
    }
    case "brightness_level":
      return `The screen is at ${await readBrightness()} percent.`;
    case "window":
      return place(a);
    case "close_app": {
      const hit = await pick(a.name);
      const app = hit[0].app;
      const same = hit.filter((w) => w.app === app);
      return closeThem(same, a.name ? a.name.replace(/^./, (c) => c.toUpperCase()) : readable(hit[0]));
    }
    case "dark_mode":
    case "light_mode":
      return dark(a.action === "dark_mode");
    case "wifi_on":
    case "wifi_off":
      return radio("WiFi", a.action === "wifi_on");
    case "bluetooth_on":
    case "bluetooth_off":
      return radio("Bluetooth", a.action === "bluetooth_on");
    case "screen_off":
      if (OS === "win32") await win("[AdaM]::ScreenOff()");
      else if (OS === "darwin") await exec("pmset", ["displaysleepnow"]);
      else await exec("xset", ["dpms", "force", "off"]);
      return "Screen off. Touch the mouse to wake it.";
    case "empty_bin":
      if (OS === "win32") await ps("Clear-RecycleBin -Force -ErrorAction SilentlyContinue");
      else if (OS === "darwin") await osa(['tell application "Finder" to empty trash']);
      else await exec("gio", ["trash", "--empty"]);
      return "Emptied the bin.";
    case "battery":
      return battery();
    case "storage":
      return storage();
    case "network":
      return network();
    case "lock":
    case "sleep":
    case "shut_down":
    case "restart":
    case "sign_out":
    case "cancel_shutdown":
      return power(a.action);
    default:
      throw new Error(`I don't know how to do "${String((a as MachineArgs).action)}"`);
  }
}
