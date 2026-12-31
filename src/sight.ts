/**
 * What the camera means: pure rules with no camera and no model in them, shared by ADA's window
 * and the tests. The window hands in what the vision models found in one picture (points and
 * scores, never the picture); these turn it into where to look, a gesture that was meant, and
 * the expression on your face.
 *
 * Positions are as in a mirror: x from 0 (your left) to 1 (your right), y from 0 (top) to 1.
 */

export interface SeenFace {
  x: number;
  y: number;
  /** height of the face as a share of the picture */
  size: number;
  /** head tilt in radians, positive to your right */
  roll?: number;
  /** how strongly each part of the face moves, 0..1 */
  shapes?: Record<string, number>;
}
export interface SeenHand {
  x: number;
  y: number;
  size: number;
  /** the vision model's name for the shape of the hand, and how sure it is */
  gesture?: string;
  score?: number;
  /** its 21 points, x y z one after another, and the same in metres: only while your hand is the mouse */
  pts?: number[];
  world?: number[];
}
export interface SeenFrame {
  /** milliseconds, always rising */
  at: number;
  face?: SeenFace | null;
  hands?: SeenHand[];
  /** the head of someone too far away for the face model */
  body?: { x: number; y: number; size: number } | null;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/* ---------- where to look ---------- */

export interface Watch {
  /** -1 (your left) .. 1 (your right) and -1 (up) .. 1 (down) */
  x: number;
  y: number;
  what: "hand" | "face" | "body";
  /** your head tilt, for hers to follow a little */
  roll: number;
  /** how close you are, 0 far .. 1 very near */
  near: number;
}

/**
 * Follows a raised hand first, then your face, then (from across the room) your whole figure.
 * A hand that has stopped moving, or is resting by your face, gives the look back to your face.
 */
export class Attention {
  private hand: { x: number; y: number; since: number; seen: number; movedAt: number; ax: number; ay: number } | null = null;
  private out: (Watch & { at: number }) | null = null;
  private lostAt = 0;

  constructor(private o = { handAfter: 200, handRest: 4000, handGone: 600, lost: 2500 }) {}

  update(f: SeenFrame): Watch | null {
    const { at, face } = f;
    const hands = (f.hands ?? []).filter((h) => h.size > 0.05);
    const by = face ?? f.body;
    // the hand nearest the one already followed, or else the highest one
    const pick = this.hand && at - this.hand.seen < this.o.handGone ? hands.sort((a, b) => dist(a, this.hand!) - dist(b, this.hand!))[0] : hands.sort((a, b) => a.y - b.y)[0];
    // raised means about chest height or above: arms folded or hanging don't call her attention
    const raised = pick && (!by || pick.y < by.y + by.size * 1.5);
    // a hand by the face is resting there, unless it's one she's following across it
    const passing = this.hand && at - this.hand.seen < this.o.handGone && at - this.hand.movedAt < 900;
    if (pick && raised && (passing || !(face && dist(pick, face) < face.size * 0.62))) {
      if (!this.hand || at - this.hand.seen > this.o.handGone) this.hand = { x: pick.x, y: pick.y, since: at, seen: at, movedAt: at, ax: pick.x, ay: pick.y };
      const h = this.hand;
      if (dist(pick, { x: h.ax, y: h.ay }) > 0.05) (h.movedAt = at), (h.ax = pick.x), (h.ay = pick.y);
      (h.x = pick.x), (h.y = pick.y), (h.seen = at);
    }
    const h = this.hand;
    const following = h && at - h.seen < this.o.handGone && h.seen - h.since >= this.o.handAfter && at - h.movedAt < this.o.handRest;
    const target = following ? { x: h!.x, y: h!.y, what: "hand" as const } : face ? { x: face.x, y: face.y, what: "face" as const } : f.body ? { x: f.body.x, y: f.body.y, what: "body" as const } : null;
    if (!target) {
      // hold the last look for a moment: people turn away and back
      if (!this.out || at - this.lostAt > this.o.lost) return (this.out = null);
      return this.out;
    }
    this.lostAt = at;
    const want = { x: clamp(target.x * 2 - 1, -1, 1), y: clamp(target.y * 2 - 1, -1, 1) };
    const near = by ? clamp((by.size - 0.12) / 0.45, 0, 1) : (this.out?.near ?? 0);
    const roll = face?.roll ?? 0;
    if (!this.out) {
      this.out = { ...want, what: target.what, near, roll, at };
      return this.out;
    }
    const o = this.out;
    // steady when you're still, quick when you move: small jitters are smoothed away
    const dt = clamp((at - o.at) / 1000, 0.01, 0.5);
    const step = Math.hypot(want.x - o.x, want.y - o.y);
    const rate = (o.what === target.what ? 3 : 7) + Math.min(14, (step / dt) * 5);
    const k = 1 - Math.exp(-rate * dt);
    o.x += (want.x - o.x) * k;
    o.y += (want.y - o.y) * k;
    o.near += (near - o.near) * (1 - Math.exp(-2 * dt));
    o.roll += (roll - o.roll) * (1 - Math.exp(-4 * dt));
    o.what = target.what;
    o.at = at;
    return o;
  }
}
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- gestures ---------- */

export type Gesture = "palm" | "point" | "up" | "down" | "peace" | "love" | "fist" | "wave";
/** What a gesture can do: the same few things a headset button can, and nothing more. */
export type GestureAction = "none" | "talk" | "stop" | "allow" | "deny" | "repeat" | "missed" | "hello" | "scene";

export const GESTURES: { id: Gesture; name: string; does: GestureAction }[] = [
  { id: "palm", name: "Open palm, held still", does: "stop" },
  { id: "point", name: "Pointing up", does: "talk" },
  { id: "up", name: "Thumbs up", does: "allow" },
  { id: "down", name: "Thumbs down", does: "deny" },
  { id: "peace", name: "Peace sign", does: "repeat" },
  { id: "wave", name: "Waving", does: "hello" },
  { id: "love", name: "I love you sign", does: "none" },
  { id: "fist", name: "Fist", does: "none" },
];
export const ACTIONS: [GestureAction, string][] = [
  ["none", "Nothing"],
  ["talk", "Start listening"],
  ["stop", "Stop talking and acting"],
  ["allow", "Yes to what ADA is asking"],
  ["deny", "No to what ADA is asking"],
  ["repeat", "Repeat the last reply"],
  ["missed", "What did I miss?"],
  ["hello", "Say hello back"],
  ["scene", "Next scene"],
];
const MODEL_NAMES: Record<string, Gesture> = { Open_Palm: "palm", Pointing_Up: "point", Thumb_Up: "up", Thumb_Down: "down", Victory: "peace", ILoveYou: "love", Closed_Fist: "fist" };

/**
 * A gesture counts only when it was meant: the hand clearly in view, the same shape held still
 * for a moment, and let go before it can count again. A yes has to be held longest.
 */
export class GestureReader {
  private held: { id: Gesture; since: number; last: number; x: number; y: number; done: boolean } | null = null;
  private quietUntil = 0;
  private trail: { at: number; x: number }[] = [];
  /** the gesture being held now and how far along it is, for the ring on screen */
  progress: { id: Gesture; done: number } | null = null;

  static holdFor(id: Gesture) {
    return id === "up" ? 1100 : id === "palm" ? 700 : 800;
  }

  update(f: SeenFrame): Gesture | null {
    const { at } = f;
    this.progress = null;
    const hand = (f.hands ?? []).filter((h) => h.size >= 0.09 && h.y < 0.92).sort((a, b) => b.size - a.size)[0];
    const id = hand && (hand.score ?? 0) >= 0.55 ? MODEL_NAMES[hand.gesture ?? ""] : undefined;

    // a wave: an open hand going side to side
    if (hand && id === "palm") this.trail.push({ at, x: hand.x });
    this.trail = this.trail.filter((p) => at - p.at < 1700);
    if (at >= this.quietUntil && swings(this.trail.map((p) => p.x), Math.max(0.035, (hand?.size ?? 0.15) * 0.22)) >= 3) {
      this.trail = [];
      this.held = null;
      this.quietUntil = at + 2500;
      return "wave";
    }

    if (!hand || !id) {
      if (this.held && at - this.held.last > 350) this.held = null;
      return null;
    }
    const h = this.held;
    // another shape, or the hand moved on: begin again
    if (!h || (h.id !== id && at - h.last > 150)) {
      if (!h || h.id !== id) this.held = { id, since: at, last: at, x: hand.x, y: hand.y, done: false };
      return null;
    }
    if (h.id !== id) return null;
    h.last = at;
    // a palm that drifts sideways may be the start of a wave
    const xs = this.trail.filter((p) => at - p.at < 600).map((p) => p.x);
    const swaying = id === "palm" && Math.max(...xs) - Math.min(...xs) > 0.05;
    if (swaying || Math.hypot(hand.x - h.x, hand.y - h.y) > 0.09) {
      (h.x = hand.x), (h.y = hand.y);
      if (!h.done) h.since = at;
      return null;
    }
    if (h.done || at < this.quietUntil) return null;
    const share = (at - h.since) / GestureReader.holdFor(id);
    if (share < 1) {
      if (share > 0.2) this.progress = { id, done: share };
      return null;
    }
    h.done = true;
    this.quietUntil = at + 1200;
    return id;
  }
}

/** How many times a value turns round by at least `by`. */
export function swings(v: number[], by: number): number {
  let turns = 0,
    dir = 0,
    from = v[0];
  for (const x of v) {
    if (dir >= 0 && x < from - by) (turns += dir > 0 ? 1 : 0), (dir = -1), (from = x);
    else if (dir <= 0 && x > from + by) (turns += dir < 0 ? 1 : 0), (dir = 1), (from = x);
    else if ((dir > 0 && x > from) || (dir < 0 && x < from)) from = x;
  }
  return turns;
}

/* ---------- expressions ---------- */

export type Expression = "neutral" | "smiling" | "surprised" | "frowning" | "yawning" | "eyes closed";
export const EXPRESSIONS: Expression[] = ["neutral", "smiling", "surprised", "frowning", "yawning", "eyes closed"];

/**
 * What a face is doing, not what someone feels: a smile is a smile. Every face rests differently,
 * so the resting face is learned as it goes and only what differs from it counts.
 */
export class ExpressionReader {
  private level: Record<string, number> = {};
  private rest: Record<string, number> = {};
  private last = 0;
  private first = 0;
  private want: { e: Expression; since: number } = { e: "neutral", since: 0 };
  current: Expression = "neutral";

  /** The new expression when it changes, or null. */
  update(f: SeenFrame): Expression | null {
    const s = f.face?.shapes;
    if (!s) return null;
    const v = (k: string) => s[k] ?? 0;
    const both = (k: string) => (v(`${k}Left`) + v(`${k}Right`)) / 2;
    const now: Record<string, number> = {
      smile: both("mouthSmile"),
      frown: Math.max(both("browDown"), both("mouthFrown") * 1.2),
      brows: Math.max(v("browInnerUp"), both("browOuterUp")),
      jaw: v("jawOpen"),
      closed: both("eyeBlink"),
      wide: both("eyeWide"),
    };
    const dt = this.last ? clamp((f.at - this.last) / 1000, 0.01, 1) : 1;
    if (!this.last) this.first = f.at;
    this.last = f.at;
    const quick = 1 - Math.exp(-dt / 0.22);
    // the resting face settles in the first seconds, then drifts slowly and only while neutral
    const slow = f.at - this.first < 3000 ? 1 - Math.exp(-dt / 1.2) : this.current === "neutral" ? 1 - Math.exp(-dt / 45) : 0;
    for (const k of Object.keys(now)) {
      this.level[k] = (this.level[k] ?? now[k]) + (now[k] - (this.level[k] ?? now[k])) * quick;
      const cap = Math.min(now[k], 0.45); // someone smiling as she wakes doesn't make a smile normal
      this.rest[k] = (this.rest[k] ?? Math.min(cap, 0.2)) + (cap - (this.rest[k] ?? Math.min(cap, 0.2))) * slow;
    }
    const d = (k: string) => this.level[k] - this.rest[k];
    const on = (e: Expression) => (this.current === e ? 0.6 : 1); // easier to stay than to start
    let e: Expression = "neutral";
    if (this.level.jaw > 0.55 * on("yawning") && this.level.closed > 0.35 * on("yawning")) e = "yawning";
    else if (d("smile") > 0.3 * on("smiling")) e = "smiling";
    else if (d("jaw") > 0.18 * on("surprised") && (d("brows") > 0.22 * on("surprised") || d("wide") > 0.2 * on("surprised"))) e = "surprised";
    else if (this.level.closed > 0.62 * on("eyes closed")) e = "eyes closed";
    else if (d("frown") > 0.28 * on("frowning")) e = "frowning";
    if (e !== this.want.e) this.want = { e, since: f.at };
    const hold = e === "eyes closed" ? 2500 : e === "yawning" ? 1100 : e === "neutral" ? 700 : 450;
    if (e === this.current || f.at - this.want.since < hold) return null;
    return (this.current = e);
  }

  /** A new face, or nobody there: start again. */
  reset() {
    this.level = {};
    this.rest = {};
    this.last = 0;
    this.current = "neutral";
    this.want = { e: "neutral", since: 0 };
  }
}

/** The answer to "can you see me?" and "how do I look?", made here: no model, no picture. */
export function sayWhatISee(o: { on: boolean; seen: "hand" | "face" | "body" | null; expression: Expression }): string {
  if (!o.on) return "My camera is off, so I can't see you. Say turn on the camera if you'd like me to.";
  if (!o.seen) return "The camera is on, but I can't see anyone in front of it.";
  if (o.seen === "body") return "I can see you, but you're too far away for me to make out your face.";
  const line: Record<Expression, string> = {
    neutral: "I can see you.",
    smiling: "I can see you, and you're smiling.",
    surprised: "I can see you. You look surprised.",
    frowning: "I can see you, and you're frowning a little.",
    yawning: "I can see you, and that was a yawn.",
    "eyes closed": "I can see you. Your eyes are closed.",
  };
  return line[o.expression];
}

/** Camera commands, said or typed. */
export function cameraAsk(text: string): "on" | "off" | "see" | "follow" | "unfollow" | null {
  const s = text.toLowerCase().replace(/[.!?,]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:(?:hey|ok|okay) )?(?:ada |aida )?(?:please )?/, "").replace(/ please$/, "");
  if (/^(?:turn on|switch on|start|open|use)(?: the| your| my)? (?:camera|webcam)$|^(?:turn|switch)(?: the| your| my)? (?:camera|webcam) on$|^(?:watch me|open your eyes)$/.test(s)) return "on";
  if (/^(?:turn off|switch off|stop|close)(?: the| your| my| using the| using my)? (?:camera|webcam)$|^(?:turn|switch)(?: the| your| my)? (?:camera|webcam) off$|^(?:stop watching(?: me)?|don't watch me|close your eyes)$/.test(s)) return "off";
  if (/^(?:can|do) you see me(?: now)?$|^how do i look(?: now| today)?$|^am i (?:smiling|frowning)$/.test(s)) return "see";
  if (/^(?:follow|look at|watch) (?:me|my hand|my finger)(?: around| when i walk| as i walk| while i walk)*$/.test(s) && !/^look at me$|^watch me$/.test(s)) return "follow";
  if (/^(?:stop following(?: me| my hand)?|don't follow me|stay still|stand still)$/.test(s)) return "unfollow";
  return null;
}
