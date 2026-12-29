import { spawn, type ChildProcess } from "node:child_process";
import { keyCodes } from "./desktop.js";

/**
 * The mouse, held open: one small helper that stays running and takes a line per action, so the
 * pointer can follow a hand in the air many times a second (starting a program for every step
 * would take longer than the step). It moves, presses, lets go, turns the wheel and presses the
 * few key combinations a swipe stands for; it reads nothing and answers nothing.
 *
 *   m x y   move          d / u   left button down / up      r   right click
 *   w n     wheel, in 120ths of a notch, positive up the page
 *   k …     a key combination, in the system's own numbers
 *
 * If ADA goes away the helper's input closes: it lets go of the button and ends.
 */

const OS = process.platform;

const WIN = `$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Threading; using System.Runtime.InteropServices;
public static class AdaHand {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int dx, int dy, int d, UIntPtr e);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  static void Mouse(uint f, int d) { mouse_event(f, 0, 0, d, UIntPtr.Zero); }
  public static void Run() {
    SetProcessDPIAware();
    Console.Out.WriteLine("ready"); Console.Out.Flush();
    bool down = false; string l;
    try {
      while ((l = Console.In.ReadLine()) != null) {
        string[] a = l.Split(' ');
        switch (a[0]) {
          case "m": SetCursorPos(int.Parse(a[1]), int.Parse(a[2])); break;
          case "d": if (!down) { down = true; Mouse(0x02, 0); } break;
          case "u": if (down) { down = false; Mouse(0x04, 0); } break;
          case "r": Mouse(0x08, 0); Mouse(0x10, 0); break;
          case "w": Mouse(0x0800, int.Parse(a[1])); break;
          case "k":
            for (int i = 1; i < a.Length; i++) { keybd_event(byte.Parse(a[i]), 0, 0, UIntPtr.Zero); Thread.Sleep(12); }
            for (int i = a.Length - 1; i > 0; i--) { keybd_event(byte.Parse(a[i]), 0, 2, UIntPtr.Zero); Thread.Sleep(12); }
            break;
          case "p": Console.Out.WriteLine("pong"); Console.Out.Flush(); break;
        }
      }
    } finally { if (down) Mouse(0x04, 0); }
  }
}
"@
[AdaHand]::Run()`;

const MAC = `
ObjC.import('Foundation'); ObjC.import('CoreGraphics');
function run() {
  const input = $.NSFileHandle.fileHandleWithStandardInput, out = $.NSFileHandle.fileHandleWithStandardOutput;
  const say = (t) => out.writeData($(t + '\\n').dataUsingEncoding($.NSUTF8StringEncoding));
  const post = (e) => $.CGEventPost($.kCGHIDEventTap, e);
  let x = 0, y = 0, down = false, clicks = 0, last = 0, lx = 0, ly = 0, rest = '';
  const mouse = (kind, n) => { const e = $.CGEventCreateMouseEvent(null, kind, $.CGPointMake(x, y), 0); if (n) $.CGEventSetIntegerValueField(e, $.kCGMouseEventClickState, n); post(e); };
  const flags = { command: $.kCGEventFlagMaskCommand, shift: $.kCGEventFlagMaskShift, option: $.kCGEventFlagMaskAlternate, control: $.kCGEventFlagMaskControl };
  const where = $.CGEventGetLocation($.CGEventCreate(null)); x = where.x; y = where.y;
  say('ready');
  for (;;) {
    const data = input.availableData;
    if (data.length == 0) break;
    rest += ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding));
    const lines = rest.split('\\n'); rest = lines.pop();
    for (const l of lines) {
      const a = l.split(' ');
      if (a[0] === 'm') { x = +a[1]; y = +a[2]; mouse(down ? $.kCGEventLeftMouseDragged : $.kCGEventMouseMoved); }
      else if (a[0] === 'd') { const t = Date.now(); clicks = t - last < 650 && Math.abs(x - lx) + Math.abs(y - ly) < 6 ? clicks + 1 : 1; last = t; lx = x; ly = y; down = true; mouse($.kCGEventLeftMouseDown, clicks); }
      else if (a[0] === 'u') { if (down) { down = false; mouse($.kCGEventLeftMouseUp, clicks); } }
      else if (a[0] === 'r') { for (const k of [$.kCGEventRightMouseDown, $.kCGEventRightMouseUp]) post($.CGEventCreateMouseEvent(null, k, $.CGPointMake(x, y), 1)); }
      else if (a[0] === 'w') post($.CGEventCreateScrollWheelEvent(null, 0, 1, Math.round(+a[1] / 3)));
      else if (a[0] === 'k') { let f = 0; for (const m of a.slice(2)) f |= flags[m]; for (const on of [true, false]) { const e = $.CGEventCreateKeyboardEvent(null, +a[1], on); $.CGEventSetFlags(e, f); post(e); } }
      else if (a[0] === 'p') say('pong');
    }
  }
  if (down) mouse($.kCGEventLeftMouseUp, 1);
}`;

/** The same few lines as xdotool's own script language, which it reads from its input one by one. */
const toXdo = (l: string): string => {
  const a = l.split(" ");
  switch (a[0]) {
    case "m": return `mousemove ${a[1]} ${a[2]}`;
    case "d": return "mousedown 1";
    case "u": return "mouseup 1";
    case "r": return "click 3";
    case "w": return `click --repeat ${Math.min(10, Math.max(1, Math.round(Math.abs(+a[1]) / 120)))} --delay 1 ${+a[1] > 0 ? 4 : 5}`;
    case "k": return `key --clearmodifiers ${a[1]}`;
    default: return "";
  }
};

export class Pointer {
  private child: ChildProcess | null = null;
  private opening: Promise<void> | null = null;
  private down = false;
  private wheel = 0;
  private pong: (() => void) | null = null;
  problem = "";

  get ready() {
    return !!this.child && !this.opening;
  }

  /** Start the helper; it is ready within a second and then answers in well under a millisecond. */
  open(): Promise<void> {
    if (this.child && !this.opening) return Promise.resolve();
    return (this.opening ??= new Promise<void>((ok, no) => {
      this.problem = "";
      const [cmd, args] =
        OS === "win32"
          ? ["powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(WIN, "utf16le").toString("base64")]]
          : OS === "darwin"
            ? ["osascript", ["-l", "JavaScript", "-e", MAC]]
            : ["xdotool", ["-"]];
      const child = (this.child = spawn(cmd as string, args as string[], { windowsHide: true, shell: false }));
      let err = "";
      const failed = (m: string) => {
        if (this.child !== child) return;
        this.child = null;
        this.opening = null;
        this.down = false;
        this.problem = m;
        no(new Error(m));
      };
      const late = setTimeout(() => (failed("the mouse helper didn't start"), child.kill()), 20_000);
      const up = () => {
        clearTimeout(late);
        this.opening = null;
        ok();
      };
      child.stdout!.setEncoding("utf8");
      child.stdout!.on("data", (d: string) => {
        if (/ready/.test(d)) up();
        if (/pong/.test(d)) this.pong?.();
      });
      child.stderr!.on("data", (d) => (err = (err + d).slice(-400)));
      child.stdin!.on("error", () => {});
      child.once("error", (e) => (clearTimeout(late), failed(/ENOENT/.test(String(e)) ? `${cmd} is not installed` : e.message)));
      child.once("exit", () => (clearTimeout(late), failed(err.trim().split("\n").pop()?.slice(0, 200) || "the mouse helper stopped")));
      // xdotool says nothing when it is ready
      if (OS !== "win32" && OS !== "darwin") child.once("spawn", up);
      child.unref();
      for (const s of [child.stdin, child.stdout, child.stderr] as any[]) s?.unref?.();
    }));
  }

  private line(l: string) {
    if (!this.child || this.opening) return;
    const text = OS === "win32" || OS === "darwin" ? l : toXdo(l);
    if (text) this.child.stdin!.write(`${text}\n`);
  }
  move(x: number, y: number) {
    if (Number.isFinite(x) && Number.isFinite(y)) this.line(`m ${Math.round(x)} ${Math.round(y)}`);
  }
  press() {
    if (!this.down) (this.down = true), this.line("d");
  }
  release() {
    if (this.down) (this.down = false), this.line("u");
  }
  right() {
    this.line("r");
  }
  /** Down the page is positive, in screen heights. Small steps add up instead of getting lost. */
  scroll(by: number) {
    this.wheel += -by * 1400;
    // Windows and the Mac take a fraction of a notch; elsewhere it has to be whole ones
    const step = OS === "win32" || OS === "darwin" ? 12 : 120;
    const n = Math.trunc(this.wheel / step) * step;
    if (!n) return;
    this.wheel -= n;
    this.line(`w ${Math.max(-1800, Math.min(1800, n))}`);
  }
  key(combo: string) {
    if (!combo) return;
    const k = keyCodes(combo);
    if (OS === "win32") this.line(`k ${k.vk.join(" ")}`);
    else if (OS !== "darwin") this.line(`k ${k.x}`);
    else if (k.mac) this.line(`k ${[k.mac.key, ...k.mac.mods].join(" ")}`);
  }
  /** How long a line takes to get there and back, in milliseconds. */
  async ping(): Promise<number> {
    const t = performance.now();
    await new Promise<void>((ok, no) => {
      const late = setTimeout(() => no(new Error("no answer")), 5000);
      this.pong = () => (clearTimeout(late), ok());
      this.line("p");
    });
    return performance.now() - t;
  }
  close() {
    this.release();
    const c = this.child;
    this.child = null;
    this.opening = null;
    c?.stdin?.end();
    setTimeout(() => c && c.exitCode === null && c.kill(), 1500).unref?.();
  }
}
