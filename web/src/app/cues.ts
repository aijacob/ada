/**
 * Sound cues for when you're not looking at the screen: a soft click when you press, a rising
 * tone when ADA starts listening, a falling one when she stops. Made on the fly, no files.
 */
let ctx: AudioContext | null = null;

function tone(from: number, to: number, ms: number, gain = 0.06) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + ms / 1000 + 0.02);
  } catch {
    /* no audio: cues are a nicety */
  }
}

/** A small bell: a clean note with two soft overtones, so it carries without being shrill. */
function bell(at: number, note: number, loud: number) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  for (const [k, g0, len] of [[1, 1, 1.5], [2.01, 0.35, 0.8], [3.98, 0.14, 0.35]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = note * k;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud * g0, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}
let ringing = 0;

export const cues = {
  enabled: true,
  get ringing() {
    return !!ringing;
  },
  /** A timer rings once, for three seconds; an alarm goes on, a little louder each time, until it's stopped (two minutes at most). */
  ring(kind: "timer" | "alarm", ended?: () => void) {
    this.quiet();
    try {
      ctx ??= new AudioContext();
      void ctx.resume();
    } catch {
      return ended?.();
    }
    const once = (loud: number) => [0, 0.16, 0.32, 0.95, 1.11, 1.27].forEach((x, i) => bell(x, [784, 988, 1175][i % 3], loud));
    let n = 0;
    once(0.09);
    if (kind === "timer") return void window.setTimeout(() => ended?.(), 2300);
    ringing = window.setInterval(() => {
      if (++n > 40) return this.quiet(), ended?.();
      once(Math.min(0.24, 0.09 + n * 0.012));
    }, 3000);
  },
  quiet() {
    clearInterval(ringing);
    ringing = 0;
  },
  press() {
    if (this.enabled) tone(1800, 1400, 35, 0.04);
  },
  start() {
    if (this.enabled) tone(520, 880, 160);
  },
  stop() {
    if (this.enabled) tone(820, 480, 170);
  },
};
