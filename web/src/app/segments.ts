/**
 * Cuts a running sound into stretches of speech, each with the moment it started. Used for meeting
 * notes, on the microphone and on the computer's sound at the same time.
 */
export class Segments {
  private chunks: Float32Array[] = [];
  private before: Float32Array[] = [];
  private floor = 0.002;
  private peak = 0;
  private quiet = 0;
  private speaking = false;
  private startedAt = 0;
  private voiced = 0;
  /** seconds of sound handed in so far */
  private t = 0;

  constructor(
    private out: (pcm: Float32Array, atMs: number) => void,
    private o: { rate?: number; pause?: number; longest?: number } = {},
  ) {}

  get rate() {
    return this.o.rate ?? 16000;
  }

  push(data: Float32Array) {
    const sec = data.length / this.rate;
    let sum = 0;
    for (const v of data) sum += v * v;
    const rms = Math.sqrt(sum / data.length);
    if (!this.speaking) this.floor = rms < this.floor ? this.floor * 0.7 + rms * 0.3 : this.floor * 0.98 + rms * 0.02;
    const line = Math.min(0.02, Math.max(0.004, this.floor * 3));
    if (this.speaking) this.peak = Math.max(rms, this.peak * 0.92);
    const loud = this.speaking ? rms > Math.max(line * 0.6, this.peak * 0.08) : rms > line;
    if (loud) {
      if (!this.speaking) {
        this.speaking = true;
        this.peak = rms;
        this.voiced = 0;
        this.chunks = this.before.splice(0);
        this.startedAt = this.t - this.chunks.reduce((n, c) => n + c.length, 0) / this.rate;
      }
      this.quiet = 0;
      this.voiced += sec;
    } else if (this.speaking) this.quiet += sec;
    if (this.speaking) this.chunks.push(data);
    else {
      this.before.push(data);
      if (this.before.length > 2) this.before.shift();
    }
    this.t += sec;
    const long = this.chunks.reduce((n, c) => n + c.length, 0) / this.rate;
    // a pause ends a stretch; a long one is cut at the first small gap, or at the limit
    const longest = this.o.longest ?? 14;
    if (this.speaking && (this.quiet >= (this.o.pause ?? 0.8) || (long > longest * 0.7 && this.quiet > 0) || long >= longest)) this.end();
  }

  /** Time passes with nothing heard (her own voice, say): the clock keeps going. */
  skip(samples: number) {
    if (this.speaking) this.end();
    this.t += samples / this.rate;
  }

  end() {
    const chunks = this.chunks.splice(0);
    const at = this.startedAt;
    const voiced = this.voiced;
    this.speaking = false;
    this.quiet = this.voiced = this.peak = 0;
    const len = chunks.reduce((n, c) => n + c.length, 0);
    if (voiced < 0.35 || !len) return;
    const pcm = new Float32Array(len);
    let o = 0;
    for (const c of chunks) (pcm.set(c, o), (o += c.length));
    this.out(pcm, Math.max(0, Math.round(at * 1000)));
  }
}
