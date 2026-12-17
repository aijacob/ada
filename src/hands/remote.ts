/**
 * Headset remote: the Play/Pause, Next and Previous buttons on headphones (or the media keys
 * on a keyboard) drive ADA with no screen. Presses are counted into gestures (one, two or
 * three quick presses) and each gesture maps to an action. Opt in, because while it is on,
 * those keys belong to ADA; "media" passes a press through to the music player.
 */

export type RemoteKey = "playpause" | "next" | "previous";
export type Gesture = "single" | "double" | "triple";
export type RemoteAction = "talk" | "repeat" | "allow" | "deny" | "stop" | "media" | "none";

export const REMOTE_ACTIONS: RemoteAction[] = ["talk", "repeat", "allow", "deny", "stop", "media", "none"];
export const REMOTE_KEYS: RemoteKey[] = ["playpause", "next", "previous"];
export const GESTURES: Gesture[] = ["single", "double", "triple"];

export type RemoteMap = Record<RemoteKey, Record<Gesture, RemoteAction>>;

export interface RemoteSettings {
  enabled: boolean;
  /** Longest gap between presses of one gesture, in ms. */
  gapMs: number;
  map: RemoteMap;
}

export const DEFAULT_REMOTE: RemoteSettings = {
  enabled: false,
  gapMs: 380,
  map: {
    playpause: { single: "talk", double: "repeat", triple: "media" },
    next: { single: "allow", double: "media", triple: "none" },
    previous: { single: "deny", double: "media", triple: "stop" },
  },
};

export function normRemote(x: any): RemoteSettings {
  const map = {} as RemoteMap;
  for (const k of REMOTE_KEYS) {
    map[k] = {} as Record<Gesture, RemoteAction>;
    for (const g of GESTURES) {
      const v = x?.map?.[k]?.[g];
      map[k][g] = REMOTE_ACTIONS.includes(v) ? v : DEFAULT_REMOTE.map[k][g];
    }
  }
  return { enabled: x?.enabled === true, gapMs: Math.max(200, Math.min(900, Math.round(Number(x?.gapMs) || DEFAULT_REMOTE.gapMs))), map };
}

/**
 * Turns raw key presses into gestures. Feed press() with every key event and a clock;
 * onGesture fires once the presses stop. A different key ends the gesture in progress.
 */
export class PressCounter {
  private key: RemoteKey | null = null;
  private count = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private gapMs: number,
    private onGesture: (key: RemoteKey, gesture: Gesture) => void,
    private timers: { set: (fn: () => void, ms: number) => any; clear: (t: any) => void } = { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t) },
  ) {}

  press(key: RemoteKey) {
    if (this.key && this.key !== key) this.flush();
    this.key = key;
    this.count += 1;
    if (this.timer) this.timers.clear(this.timer);
    // three presses is the most there is, so fire straight away
    if (this.count >= 3) return this.flush();
    this.timer = this.timers.set(() => this.flush(), this.gapMs);
  }

  flush() {
    if (this.timer) this.timers.clear(this.timer);
    this.timer = null;
    const key = this.key;
    const n = this.count;
    this.key = null;
    this.count = 0;
    if (key && n) this.onGesture(key, n >= 3 ? "triple" : n === 2 ? "double" : "single");
  }
}

export function actionFor(s: RemoteSettings, key: RemoteKey, g: Gesture): RemoteAction {
  return s.map[key]?.[g] ?? "none";
}

/** The media key to send on to the music player when a gesture is set to pass through. */
export function passThroughKey(key: RemoteKey): string {
  return key === "playpause" ? "play_pause" : key === "next" ? "next" : "previous";
}
