/**
 * Working the computer by hand, in the air: pure rules with no camera, no model and no mouse in
 * them, shared by ADA's window and the tests. The window hands in the 21 points of a hand that the
 * vision model found in one picture; these turn them into a pointer, a click, a drag, a scroll or
 * a swipe.
 *
 *   point at the screen for a moment      she takes your hand for the mouse
 *   move your hand                        the pointer moves
 *   thumb and first finger together       click; keep them together and move to drag
 *   thumb and middle finger together      right click
 *   two fingers up, moving up or down     scroll
 *   open hand, a quick sweep              swipe left, right, up or down
 *   a fist, or your hand down             rest: the mouse is a mouse again
 *
 * Positions are as in a mirror: x from 0 (your left) to 1 (your right), y from 0 (top) to 1.
 */

export interface HandPoints {
  /** x, y, z of the 21 points, one after another; z in the same unit as x */
  pts: number[];
  /** the same points in metres round the middle of the hand, when the model gives them: truer for distances */
  world?: number[];
  size: number;
  /** the model's own name for the shape, and how sure it is */
  gesture?: string;
  score?: number;
}
export type Posture = "point" | "two" | "palm" | "fist" | "loose";
export type SwipeTo = "left" | "right" | "up" | "down";
export type HandEvent =
  | { do: "start"; x: number; y: number }
  | { do: "move"; x: number; y: number }
  | { do: "down" }
  | { do: "up" }
  | { do: "right" }
  /** how far, in screen heights; positive is down the page */
  | { do: "scroll"; by: number }
  | { do: "swipe"; to: SwipeTo }
  | { do: "rest"; why: "fist" | "gone" | "mouse" | "off" };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const at = (p: number[], i: number): [number, number, number] => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
const gap = (p: number[], a: number, b: number) => {
  const [x, y, z] = at(p, a), [u, v, w] = at(p, b);
  return Math.hypot(x - u, y - v, z - w);
};

/**
 * What the hand is doing: how close thumb and fingertip are (in palm lengths: 0 touching, 1 well
 * apart), and its shape. The numbers come from what the model really reports, on photographs and
 * on a jointed hand turned every way: a straight finger's tip is at least a fifth further from the
 * wrist than its middle joint, a curled one's is nearer.
 */
export function readHand(h: HandPoints): { posture: Posture; pinch: number; second: number; fingers: boolean[] } {
  const p = h.world?.length === 63 ? h.world : h.pts;
  const palm = gap(p, 0, 9) || 1e-6;
  const reach = [8, 12, 16, 20].map((k) => gap(p, 0, k) / palm);
  const bend = [8, 12, 16, 20].map((k) => gap(p, 0, k) / (gap(p, 0, k - 2) || 1e-6));
  const fingers = bend.map((b) => b > 1.2);
  const [index, middle] = fingers;
  const pinch = clamp(gap(p, 4, 8) / palm, 0, 1), second = clamp(gap(p, 4, 12) / palm, 0, 1);
  const name = (h.score ?? 0) > 0.55 ? h.gesture : "";
  let posture: Posture = "loose";
  if (fingers.every(Boolean)) posture = "palm";
  // held out clearly further than the ones that are folded away
  else if (index && middle && Math.min(reach[0], reach[1]) - Math.max(reach[2], reach[3]) > 0.4) posture = "two";
  else if (index && bend[1] < 1.15 && reach[0] - Math.max(...reach.slice(1)) > 0.45) posture = "point";
  else if (bend.every((b) => b < 1.08) && !/^Thumb/.test(name ?? "") && (reach[0] < 1.1 || pinch > 0.32)) posture = "fist";
  if (posture === "loose") posture = ({ Pointing_Up: "point", Victory: "two", Closed_Fist: "fist" } as Record<string, Posture>)[name ?? ""] ?? posture;
  // thumb and middle finger together can look like pointing: that is the other button
  if (posture === "point" && second < 0.3 && pinch > 0.6 && bend[2] > 1.2) posture = "loose";
  return { posture, pinch, second, fingers };
}

/** Steady when the hand is nearly still, quick when it moves (the "one euro" filter). */
export class Steady {
  private v: number | null = null;
  private speed = 0;
  private last = 0;
  constructor(private still = 1.1, private quick = 9) {}
  next(x: number, ms: number): number {
    if (this.v === null) return (this.last = ms), (this.v = x);
    const dt = clamp((ms - this.last) / 1000, 0.004, 0.25);
    this.last = ms;
    const a = (hz: number) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
    this.speed += ((x - this.v) / dt - this.speed) * a(1.4);
    return (this.v += (x - this.v) * a(this.still + this.quick * Math.abs(this.speed)));
  }
  reset(x: number | null = null) {
    this.v = x;
    this.speed = 0;
  }
}

/** How much of the camera's picture stands for the whole screen: less of it means smaller movements. */
export const REACH = { calm: 0.62, normal: 0.46, quick: 0.34 } as const;
export type HandSpeed = keyof typeof REACH;

const START = 380, // pointing this long takes over the mouse
  REST = 650, // a fist this long gives it back
  LOST = 260, // out of sight this long lets go of whatever was held
  GONE = 1000, // and this long ends it
  TOUCH = 0.3, // thumb and finger this close together are touching (in palm lengths)
  APART = 0.48, // and this far apart have let go
  SLACK = 0.008; // a hand in the air is never still: the pointer is drawn along on a string this long (in screen heights)

export class HandPilot {
  /** she has your hand for a mouse right now */
  driving = false;
  /** thumb and finger are together */
  holding = false;
  mode: "off" | "aim" | "hold" | "scroll" | "palm" | "rest" = "off";
  /** 0 apart .. 1 together, for the ring round the pointer */
  closing = 0;
  /** how far along "point to begin" is, 0..1 */
  begin = 0;
  x = 0.5;
  y = 0.5;

  private box = { x: 0.3, y: 0.2, w: 0.46, h: 0.42 };
  private sx = new Steady();
  private sy = new Steady();
  private seen = 0;
  private hand: { x: number; y: number } | null = null;
  private since: Record<string, number> = {};
  private pointing: { at: number; x: number; y: number } | null = null;
  private trail: { at: number; x: number; y: number; pinch: number }[] = [];
  private pin: { x: number; y: number; hx: number; hy: number; until: number } | null = null;
  private dragging = false;
  private pinches = 0;
  private rightDone = false;
  private rights = 0;
  private quiet = 0;
  private lastClick = { at: -1e9, x: 0, y: 0 };
  private swiped = -1e9;
  private heldBack = -1e9;


  constructor(public speed: HandSpeed = "normal") {}

  /** The person took the real mouse, or switched this off: let go at once. */
  stop(why: "mouse" | "off", ms = this.seen): HandEvent[] {
    const out: HandEvent[] = [];
    if (this.holding) out.push({ do: "up" });
    if (this.driving) out.push({ do: "rest", why });
    this.clear();
    this.mode = why === "off" ? "off" : "rest";
    this.heldBack = why === "mouse" ? ms + 1500 : -1e9;
    return out;
  }
  private clear() {
    this.driving = this.holding = this.dragging = this.rightDone = false;
    this.closing = this.begin = this.pinches = this.rights = 0;
    this.pin = this.pointing = null;
    this.trail = [];
    this.since = {};
  }

  /**
   * One picture. `ratio` is the picture's width over its height, `screen` the screen's;
   * `now` is where the pointer is on the screen (0..1), so taking over never makes it jump.
   */
  update(ms: number, hands: HandPoints[], o: { ratio?: number; screen?: number; now?: { x: number; y: number } } = {}): HandEvent[] {
    const out: HandEvent[] = [];
    const ratio = o.ratio ?? 4 / 3, screen = o.screen ?? 16 / 9;
    // the hand she already has, or the nearest (largest) one
    const middle = (h: HandPoints) => ({ x: (h.pts[15] + h.pts[27]) / 2, y: (h.pts[16] + h.pts[28]) / 2 });
    const pick = hands
      .filter((h) => h.pts.length === 63 && h.size > 0.07)
      .sort((a, b) => (this.driving && this.hand ? Math.hypot(middle(a).x - this.hand.x, middle(a).y - this.hand.y) - Math.hypot(middle(b).x - this.hand.x, middle(b).y - this.hand.y) : b.size - a.size))[0];
    if (!pick) {
      this.begin = 0;
      this.pointing = null;
      if (this.holding && ms - this.seen > LOST) (this.holding = this.dragging = false), (this.closing = 0), out.push({ do: "up" });
      if (this.driving && ms - this.seen > GONE) (this.clear(), (this.mode = "rest"), out.push({ do: "rest", why: "gone" }));
      return out;
    }
    const c = middle(pick);
    // a jump across the picture is another hand, not a fast one
    if (this.driving && this.hand && ms - this.seen < 400 && Math.hypot(c.x - this.hand.x, c.y - this.hand.y) > 0.45) return out;
    this.hand = c;
    this.seen = ms;
    const r = readHand(pick);
    const hold = (k: string, on: boolean) => (on ? ms - (this.since[k] ??= ms) : (delete this.since[k], -1));

    if (!this.driving) {
      // begin only when it is meant: one finger pointing, held for a moment
      const p = this.pointing;
      if (r.posture !== "point" || ms < this.heldBack) this.pointing = null;
      else if (!p || Math.hypot(c.x - p.x, c.y - p.y) > 0.09) this.pointing = { at: ms, x: c.x, y: c.y };
      this.begin = this.pointing ? clamp((ms - this.pointing.at) / START, 0, 1) : 0;
      if (this.begin < 1) return out;
      this.clear();
      this.driving = true;
      this.mode = "aim";
      this.x = clamp(o.now?.x ?? 0.5, 0, 1);
      this.y = clamp(o.now?.y ?? 0.5, 0, 1);
      const w = REACH[this.speed];
      this.box = { x: 0, y: 0, w, h: Math.min(0.62, (w * ratio) / screen) };
      this.anchor(c);
      this.sx.reset(this.x), this.sy.reset(this.y);
      out.push({ do: "start", x: this.x, y: this.y });
      return out;
    }

    /* ---- a fist rests ---- */
    if (hold("fist", r.posture === "fist" && !this.holding) > REST) {
      this.clear();
      this.mode = "rest";
      out.push({ do: "rest", why: "fist" });
      return out;
    }

    this.trail.push({ at: ms, x: c.x, y: c.y, pinch: r.pinch });
    this.trail = this.trail.filter((t) => ms - t.at < 420);
    const before = (ago: number) => this.trail.find((t) => ms - t.at <= ago) ?? this.trail[0];

    /* ---- an open hand sweeping past ---- */
    const palm = hold("palm", r.posture === "palm" && !this.holding);
    if (palm >= 0 && ms - this.swiped > 1000) {
      const from = before(320), dx = c.x - from.x, dy = (c.y - from.y) / ratio;
      const far = Math.hypot(dx, dy), took = ms - from.at;
      if (took > 60 && far > 0.2 && Math.max(Math.abs(dx), Math.abs(dy)) > 2 * Math.min(Math.abs(dx), Math.abs(dy))) {
        this.swiped = ms;
        this.pinTo(this.x, this.y, c, ms + 500);
        out.push({ do: "swipe", to: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up" });
        return out;
      }
    }

    /* ---- two fingers scroll ---- */
    const two = hold("two", r.posture === "two" && !this.holding && r.pinch > 0.35);
    if (two > 110 || (this.mode === "scroll" && this.keeps("scroll", r.posture === "two" || r.posture === "palm", ms))) {
      const prev = this.trail.at(-2);
      if (this.mode === "scroll" && prev) {
        const dy = c.y - prev.y;
        // pushing the page like a sheet of paper: hand up, page up
        if (Math.abs(dy) > 0.0012) out.push({ do: "scroll", by: (-dy / this.box.h) * 1.5 });
      }
      this.mode = "scroll";
      this.closing = 0;
      this.pinTo(this.x, this.y, c, ms + 160);
      return out;
    }

    /* ---- thumb and middle finger: the other button ---- */
    if (!this.holding) {
      this.rights = r.second < TOUCH && r.pinch > 0.5 && !r.fingers[1] ? this.rights + 1 : 0;
      if (this.rights >= 2 && !this.rightDone) {
        this.rightDone = true;
        this.pinTo(this.x, this.y, c, ms + 250);
        out.push({ do: "right" });
      } else if (r.second > APART) this.rightDone = false;
    }

    /* ---- thumb and first finger: press, hold, let go ---- */
    this.closing = this.holding ? 1 : clamp((0.8 - r.pinch) / 0.5, 0, 1);
    const fistish = r.posture === "fist";
    if (!this.holding) {
      const was = before(150);
      // the fingers are on their way together: the pointer waits, so the click lands where you aimed
      if (!this.pin && r.pinch < 0.66 && was.pinch - r.pinch > 0.14) this.pinTo(this.x, this.y, c, ms + 380);
      this.pinches = r.pinch < TOUCH && !fistish && !this.rightDone && ms > this.quiet ? this.pinches + 1 : 0;
      if (this.pinches >= 2 || (this.pinches === 1 && r.pinch < TOUCH * 0.6)) {
        // a second pinch right after the first is a double click: on the very same spot
        const near = ms - this.lastClick.at < 650 && Math.hypot(this.lastClick.x - this.x, this.lastClick.y - this.y) < 0.04;
        if (near && (this.x !== this.lastClick.x || this.y !== this.lastClick.y)) (this.x = this.lastClick.x), (this.y = this.lastClick.y), out.push({ do: "move", x: this.x, y: this.y });
        this.holding = true;
        this.dragging = false;
        this.pinTo(this.x, this.y, c, Infinity);
        this.lastClick = { at: ms, x: this.x, y: this.y };
        out.push({ do: "down" });
      }
    } else if (r.pinch > APART) {
      this.holding = this.dragging = false;
      this.pinches = 0;
      this.quiet = ms + 60;
      this.pinTo(this.x, this.y, c, ms + 140);
      out.push({ do: "up" });
    }

    /* ---- and the pointer itself ---- */
    this.mode = this.holding ? "hold" : r.posture === "palm" ? "palm" : "aim";
    const pin = this.pin;
    if (pin) {
      const moved = Math.hypot(c.x - pin.hx, (c.y - pin.hy) / ratio);
      // held still until the hand clearly drags, or the wait is over
      if (this.holding ? moved > 0.02 : ms > pin.until || moved > 0.05) {
        this.dragging = this.holding;
        this.pin = null;
        this.anchor(c);
        this.sx.reset(this.x), this.sy.reset(this.y);
      } else return out;
    }
    if (ms - this.swiped < 500) return out;
    const b = this.box;
    // past the edge the reach comes along, so every corner can be got to from anywhere
    if (c.x < b.x) b.x = c.x;
    else if (c.x > b.x + b.w) b.x = c.x - b.w;
    if (c.y < b.y) b.y = c.y;
    else if (c.y > b.y + b.h) b.y = c.y - b.h;
    const x = clamp(this.sx.next((c.x - b.x) / b.w, ms), 0, 1), y = clamp(this.sy.next((c.y - b.y) / b.h, ms), 0, 1);
    // A hand held in the air trembles and drifts by a millimetre or two, and the camera's guess at it wobbles
    // as well. So the pointer is drawn along as if on a short string: it stays where it is until the hand has
    // really moved, then follows without a jump. At the edges of the screen there is no slack, so every corner
    // can still be reached.
    const dx = (x - this.x) * screen, dy = y - this.y, d = Math.hypot(dx, dy);
    let nx = this.x, ny = this.y;
    if (d > SLACK) {
      const k = (d - SLACK) / d;
      nx += (x - this.x) * k;
      ny += (y - this.y) * k;
    }
    const mx = SLACK / screen;
    if (x < mx || x > 1 - mx) nx = x;
    if (y < SLACK || y > 1 - SLACK) ny = y;
    if (Math.hypot(nx - this.x, ny - this.y) > 0.0004) {
      this.x = nx;
      this.y = ny;
      out.push({ do: "move", x: nx, y: ny });
    }
    return out;
  }

  /** Something that has just stopped being true still counts for a moment. */
  private keeps(k: string, on: boolean, ms: number): boolean {
    if (on) this.since[`last-${k}`] = ms;
    return ms - (this.since[`last-${k}`] ?? -1e9) < 160;
  }
  private pinTo(x: number, y: number, c: { x: number; y: number }, until: number) {
    if (this.pin && this.pin.until === until) return;
    this.pin = { x, y, hx: this.pin && until === Infinity ? this.pin.hx : c.x, hy: this.pin && until === Infinity ? this.pin.hy : c.y, until };
  }
  /** Lay the reach so that the hand, where it is, means the pointer, where it is. */
  private anchor(c: { x: number; y: number }) {
    this.box.x = c.x - this.x * this.box.w;
    this.box.y = c.y - this.y * this.box.h;
  }
}

/* ---------- what a swipe does ---------- */

export type SwipeDoes = "none" | "nextwindow" | "lastwindow" | "allwindows" | "desktop" | "back" | "forward" | "nextpage" | "lastpage" | "nexttrack" | "lasttrack" | "nextdesk" | "lastdesk" | "close";
export const SWIPES: [SwipeDoes, string][] = [
  ["none", "Nothing"],
  ["nextwindow", "Next window"],
  ["lastwindow", "Window before"],
  ["allwindows", "All windows"],
  ["desktop", "Show the desktop"],
  ["nextdesk", "Next desktop"],
  ["lastdesk", "Desktop before"],
  ["back", "Back a page"],
  ["forward", "Forward a page"],
  ["nextpage", "Next slide or page"],
  ["lastpage", "Slide or page before"],
  ["nexttrack", "Next song"],
  ["lasttrack", "Song before"],
  ["close", "Close the window"],
];
export const SWIPE_START: Record<SwipeTo, SwipeDoes> = { left: "nextwindow", right: "lastwindow", up: "allwindows", down: "desktop" };

/** The keys behind each one, as the system in use knows them. */
export function swipeKeys(does: SwipeDoes, os: string): string {
  const mac = os === "darwin", win = os === "win32";
  const table: Record<SwipeDoes, string> = {
    none: "",
    nextwindow: mac ? "cmd+tab" : "alt+tab",
    lastwindow: mac ? "cmd+shift+tab" : "alt+shift+tab",
    allwindows: mac ? "ctrl+up" : win ? "win+tab" : "win",
    desktop: mac ? "f11" : "win+d",
    nextdesk: mac ? "ctrl+right" : win ? "win+ctrl+right" : "ctrl+alt+right",
    lastdesk: mac ? "ctrl+left" : win ? "win+ctrl+left" : "ctrl+alt+left",
    back: mac ? "cmd+left" : "alt+left",
    forward: mac ? "cmd+right" : "alt+right",
    nextpage: "right",
    lastpage: "left",
    nexttrack: "next",
    lasttrack: "previous",
    close: mac ? "cmd+w" : "alt+f4",
  };
  return table[does] ?? "";
}

/** "Control the mouse with my hand", "stop hand control": said or typed. */
export function handAsk(text: string): "on" | "off" | "help" | null {
  const s = text.toLowerCase().replace(/[.!?,]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:hey|ok|okay) )?(?:ada |aida )?(?:please )?/, "").replace(/ please$/, "");
  const it = "(?:the )?(?:hand|hands|air|gesture|gestures)(?: |-)?(?:control|controls|mouse|navigation|pointer|tracking|mode)";
  if (new RegExp(`^(?:turn on|switch on|start|enable|use|open) ${it}$|^(?:turn|switch) ${it} on$|^${it}(?: on)?$`).test(s)) return "on";
  if (/^(?:let me |i want to |i'd like to )?(?:control|move|use|drive|work|navigate|operate)(?: (?:the|my))? ?(?:mouse|pointer|cursor|computer|pc|laptop|screen|windows)? (?:with|by|using) (?:my )?(?:hands?|fingers?|gestures?)$/.test(s)) return "on";
  if (new RegExp(`^(?:turn off|switch off|stop|disable|end|close) ${it}$|^(?:turn|switch) ${it} off$|^${it} off$`).test(s)) return "off";
  if (/^(?:stop|don't) (?:using|following|controlling with) my hands?(?: as (?:a|the) mouse)?$|^(?:give me (?:back )?(?:the|my) mouse(?: back)?|let go of (?:the|my) mouse)$/.test(s)) return "off";
  if (new RegExp(`^(?:how do(?:es)? (?:i use )?${it}(?: work)?|what (?:are the )?(?:hand )?gestures (?:are there|can i use|do you know)|show me the (?:hand )?gestures|what can i do with my hands?)$`).test(s)) return "help";
  return null;
}
