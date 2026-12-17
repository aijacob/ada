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

export const cues = {
  enabled: true,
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
