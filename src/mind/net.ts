/**
 * ADA's own neural network, written out in full: a small transformer that reads the last few things
 * said (as meanings, 384 numbers each), the time and the day, and learns four things from how you
 * actually use her: which memories matter now, which of her abilities you are asking for, what you
 * tend to want next, and which answers you liked. It trains on this computer, on your own
 * conversations, and nowhere else.
 *
 * Everything is here: attention, normalisation, the gradients (a tape that runs backwards) and the
 * optimiser (AdamW). No library, about 1.6 million numbers to learn.
 */

export class Mat {
  readonly d: Float32Array;
  g: Float32Array | null = null;
  constructor(readonly r: number, readonly c: number, data?: Float32Array) {
    this.d = data ?? new Float32Array(r * c);
  }
  grad(): Float32Array {
    return (this.g ??= new Float32Array(this.d.length));
  }
}

/** Small repeatable random numbers, so a run can be repeated exactly. */
export function dice(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const bell = (rnd: () => number) => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

/** The steps taken forward, remembered so the gradients can walk back through them. */
export class Tape {
  private back: (() => void)[] = [];
  constructor(readonly learning = true, readonly rnd: () => number = Math.random, readonly drop = 0) {}
  /** something done by hand, and how its gradient goes back */
  then(f: () => void) {
    this.step(f);
  }
  private step(f: () => void) {
    if (this.learning) this.back.push(f);
  }
  backward() {
    for (let i = this.back.length - 1; i >= 0; i--) this.back[i]();
    this.back = [];
  }

  mul(a: Mat, b: Mat): Mat {
    const { r, c: k } = a, c = b.c, o = new Mat(r, c), A = a.d, B = b.d, O = o.d;
    for (let i = 0; i < r; i++) {
      const oi = i * c;
      for (let p = 0; p < k; p++) {
        const x = A[i * k + p];
        if (x === 0) continue;
        const bp = p * c;
        for (let j = 0; j < c; j++) O[oi + j] += x * B[bp + j];
      }
    }
    this.step(() => {
      const G = o.grad(), ga = a.grad(), gb = b.grad();
      for (let i = 0; i < r; i++) {
        const oi = i * c;
        for (let p = 0; p < k; p++) {
          const bp = p * c, x = A[i * k + p];
          let s = 0;
          for (let j = 0; j < c; j++) {
            const g = G[oi + j];
            s += g * B[bp + j];
            gb[bp + j] += x * g;
          }
          ga[i * k + p] += s;
        }
      }
    });
    return o;
  }
  add(a: Mat, b: Mat): Mat {
    // b may be one row, added to every row
    const o = new Mat(a.r, a.c), n = a.d.length, one = b.r === 1 && a.r > 1, c = a.c;
    for (let i = 0; i < n; i++) o.d[i] = a.d[i] + b.d[one ? i % c : i];
    this.step(() => {
      const G = o.grad(), ga = a.grad(), gb = b.grad();
      for (let i = 0; i < n; i++) (ga[i] += G[i]), (gb[one ? i % c : i] += G[i]);
    });
    return o;
  }
  gelu(a: Mat): Mat {
    const o = new Mat(a.r, a.c), n = a.d.length;
    for (let i = 0; i < n; i++) o.d[i] = a.d[i] / (1 + Math.exp(-1.702 * a.d[i]));
    this.step(() => {
      const G = o.grad(), ga = a.grad();
      for (let i = 0; i < n; i++) {
        const s = 1 / (1 + Math.exp(-1.702 * a.d[i]));
        ga[i] += G[i] * (s + 1.702 * a.d[i] * s * (1 - s));
      }
    });
    return o;
  }
  /** each row brought to the same size, then scaled by what was learned */
  norm(a: Mat, gain: Mat): Mat {
    const o = new Mat(a.r, a.c), { r, c } = a, size = new Float32Array(r);
    for (let i = 0; i < r; i++) {
      let s = 0;
      for (let j = 0; j < c; j++) s += a.d[i * c + j] ** 2;
      size[i] = Math.sqrt(s / c + 1e-6);
      for (let j = 0; j < c; j++) o.d[i * c + j] = (a.d[i * c + j] / size[i]) * gain.d[j];
    }
    this.step(() => {
      const G = o.grad(), ga = a.grad(), gg = gain.grad();
      for (let i = 0; i < r; i++) {
        let dot = 0;
        for (let j = 0; j < c; j++) {
          const x = a.d[i * c + j] / size[i];
          gg[j] += G[i * c + j] * x;
          dot += G[i * c + j] * gain.d[j] * x;
        }
        for (let j = 0; j < c; j++) ga[i * c + j] += (G[i * c + j] * gain.d[j] - (dot * a.d[i * c + j]) / (size[i] * c)) / size[i];
      }
    });
    return o;
  }
  dropout(a: Mat): Mat {
    if (!this.learning || !this.drop) return a;
    const o = new Mat(a.r, a.c), keep = 1 - this.drop, m = new Float32Array(a.d.length);
    for (let i = 0; i < m.length; i++) o.d[i] = a.d[i] * (m[i] = this.rnd() < keep ? 1 / keep : 0);
    this.step(() => {
      const G = o.grad(), ga = a.grad();
      for (let i = 0; i < m.length; i++) ga[i] += G[i] * m[i];
    });
    return o;
  }
  /** Several heads looking at every token at once: who is relevant to whom. */
  attend(q: Mat, k: Mat, v: Mat, heads: number, near: Mat): Mat {
    const T = q.r, c = q.c, h = c / heads, o = new Mat(T, c), W = new Float32Array(heads * T * T), scale = 1 / Math.sqrt(h);
    for (let e = 0; e < heads; e++)
      for (let i = 0; i < T; i++) {
        let max = -1e9;
        const at = (e * T + i) * T;
        for (let j = 0; j < T; j++) {
          let s = 0;
          for (let p = 0; p < h; p++) s += q.d[i * c + e * h + p] * k.d[j * c + e * h + p];
          W[at + j] = s * scale + near.d[e * near.c + Math.min(near.c - 1, Math.abs(i - j))];
          if (W[at + j] > max) max = W[at + j];
        }
        let sum = 0;
        for (let j = 0; j < T; j++) sum += W[at + j] = Math.exp(W[at + j] - max);
        for (let j = 0; j < T; j++) {
          const w = (W[at + j] /= sum);
          for (let p = 0; p < h; p++) o.d[i * c + e * h + p] += w * v.d[j * c + e * h + p];
        }
      }
    this.step(() => {
      const G = o.grad(), gq = q.grad(), gk = k.grad(), gv = v.grad(), gn = near.grad(), dw = new Float32Array(T);
      for (let e = 0; e < heads; e++)
        for (let i = 0; i < T; i++) {
          const at = (e * T + i) * T;
          let mean = 0;
          for (let j = 0; j < T; j++) {
            let s = 0;
            for (let p = 0; p < h; p++) {
              const g = G[i * c + e * h + p];
              s += g * v.d[j * c + e * h + p];
              gv[j * c + e * h + p] += W[at + j] * g;
            }
            dw[j] = s;
            mean += s * W[at + j];
          }
          for (let j = 0; j < T; j++) {
            const g = W[at + j] * (dw[j] - mean);
            if (g === 0) continue;
            gn[e * near.c + Math.min(near.c - 1, Math.abs(i - j))] += g;
            for (let p = 0; p < h; p++) {
              gq[i * c + e * h + p] += g * scale * k.d[j * c + e * h + p];
              gk[j * c + e * h + p] += g * scale * q.d[i * c + e * h + p];
            }
          }
        }
    });
    return o;
  }
  row(a: Mat, i: number): Mat {
    const o = new Mat(1, a.c, a.d.slice(i * a.c, (i + 1) * a.c));
    this.step(() => {
      const G = o.grad(), ga = a.grad();
      for (let j = 0; j < a.c; j++) ga[i * a.c + j] += G[j];
    });
    return o;
  }
  /** every row to length one: only the direction of a meaning counts */
  unit(a: Mat): Mat {
    const o = new Mat(a.r, a.c), { r, c } = a, len = new Float32Array(r);
    for (let i = 0; i < r; i++) {
      let s = 0;
      for (let j = 0; j < c; j++) s += a.d[i * c + j] ** 2;
      len[i] = Math.sqrt(s + 1e-8);
      for (let j = 0; j < c; j++) o.d[i * c + j] = a.d[i * c + j] / len[i];
    }
    this.step(() => {
      const G = o.grad(), ga = a.grad();
      for (let i = 0; i < r; i++) {
        let dot = 0;
        for (let j = 0; j < c; j++) dot += G[i * c + j] * o.d[i * c + j];
        for (let j = 0; j < c; j++) ga[i * c + j] += (G[i * c + j] - dot * o.d[i * c + j]) / len[i];
      }
    });
    return o;
  }
  /**
   * How wrong a row of scores was about which were the right answers (one or more), and the push that
   * makes it less wrong. `soft` spreads a little belief over the rest, so it never gets too sure.
   */
  choose(scores: Mat, right: number[], weight = 1, soft = 0.03): number {
    const n = scores.d.length;
    let max = -1e9;
    for (let i = 0; i < n; i++) if (scores.d[i] > max) max = scores.d[i];
    const p = new Float32Array(n);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += p[i] = Math.exp(scores.d[i] - max);
    let loss = 0;
    const want = new Float32Array(n).fill(soft / n);
    for (const i of right) want[i] += (1 - soft) / right.length;
    for (let i = 0; i < n; i++) loss -= want[i] * Math.log((p[i] /= sum) + 1e-9);
    if (this.learning) {
      const g = scores.grad();
      for (let i = 0; i < n; i++) g[i] += (p[i] - want[i]) * weight;
    }
    return loss * weight;
  }
  /** yes or no, 0 to 1 */
  yesNo(x: Mat, want: number, weight = 1): number {
    const p = 1 / (1 + Math.exp(-x.d[0]));
    if (this.learning) x.grad()[0] += (p - want) * weight;
    return -(want * Math.log(p + 1e-7) + (1 - want) * Math.log(1 - p + 1e-7)) * weight;
  }
}

export interface Shape { input: number; width: number; layers: number; heads: number; tools: number }
export const SHAPE: Shape = { input: 384, width: 160, layers: 4, heads: 5, tools: 128 };

/** One moment: what was said (oldest first, the newest last), by whom, and when. */
export interface Moment {
  /** meanings, 384 numbers each */
  said: Float32Array[];
  /** 0 you, 1 her */
  by: number[];
  /** milliseconds since 1970, local */
  at: number;
}
export interface Lesson {
  moment: Moment;
  /** which ability it turned out to be, by number */
  tool?: number;
  /** memories that were offered, and which of them the answer used */
  memories?: { vecs: Float32Array[]; used: number[] };
  /** what you said next, among things you often say */
  next?: { vecs: Float32Array[]; right: number };
  /** her answer and how it went down: 1 liked, 0 not */
  answer?: { vec: Float32Array; long: number; liked: number };
}

export class Net {
  readonly p = new Map<string, Mat>();
  /** how many lessons it has had */
  lessons = 0;
  /** things said before and what they turned out to be: the nearest of these is its first guess */
  bank: { vecs: Float32Array; tools: Uint8Array } = { vecs: new Float32Array(0), tools: new Uint8Array(0) };
  constructor(readonly s: Shape = SHAPE, seed = 7) {
    const rnd = dice(seed), d = s.width;
    const make = (n: string, r: number, c: number, size: number) => {
      const m = new Mat(r, c);
      if (size) for (let i = 0; i < m.d.length; i++) m.d[i] = bell(rnd) * size;
      this.p.set(n, m);
      return m;
    };
    make("in", s.input, d, 1 / Math.sqrt(s.input) * 4);
    make("who", 4, d, 0.05); // you, her, the time, the whole
    make("clock", 14, d, 0.05);
    for (let l = 0; l < s.layers; l++) {
      for (const n of ["q", "k", "v"]) make(`${l}.${n}`, d, d, 1 / Math.sqrt(d));
      make(`${l}.o`, d, d, 1 / Math.sqrt(d) / Math.sqrt(2 * s.layers));
      make(`${l}.near`, s.heads, 16, 0);
      make(`${l}.up`, d, d * 4, 1 / Math.sqrt(d));
      make(`${l}.bias`, 1, d * 4, 0);
      make(`${l}.down`, d * 4, d, 1 / Math.sqrt(d * 4) / Math.sqrt(2 * s.layers));
      make(`${l}.n1`, 1, d, 0).d.fill(1);
      make(`${l}.n2`, 1, d, 0).d.fill(1);
    }
    make("last", 1, d, 0).d.fill(1);
    // each question it answers starts from knowing nothing (zero), so before it has learned it changes nothing
    make("ask", d, s.input, 0);
    make("tool", d, s.tools, 0);
    make("toolBias", 1, s.tools, 0);
    // the words themselves have a short way to the answer as well: a few examples are enough to begin with,
    // and the long way round (who said what before, and when) refines it
    make("words", s.input, s.tools, 0);
    make("next", d, s.input, 0);
    make("like", d, s.input, 0);
    make("likeLong", d, 6, 0);
    make("likeBias", 1, 1, 0);
  }
  get size() {
    let n = 0;
    for (const m of this.p.values()) n += m.d.length;
    return n;
  }
  private get(n: string) {
    return this.p.get(n)!;
  }

  /** Read a moment: everything it knows about it, in one row of numbers. */
  read(t: Tape, m: Moment): Mat {
    const s = this.s, n = m.said.length, T = n + 2, x = new Mat(n, s.input);
    m.said.forEach((v, i) => x.d.set(v, i * s.input));
    const words = t.mul(x, this.get("in"));
    // who said each, then the hour and weekday, then a place to gather it all
    const who = new Mat(T, 4);
    m.by.forEach((b, i) => (who.d[i * 4 + (b ? 1 : 0)] = 1));
    who.d[n * 4 + 2] = 1;
    who.d[(n + 1) * 4 + 3] = 1;
    const when = new Mat(T, 14), at = new Date(m.at), h = (at.getHours() + at.getMinutes() / 60) * (Math.PI / 12);
    for (const row of [n, n + 1]) {
      when.d.set([Math.sin(h), Math.cos(h), Math.sin(2 * h), Math.cos(2 * h), Math.sin(3 * h), Math.cos(3 * h)], row * 14);
      when.d[row * 14 + 6 + ((at.getDay() + 6) % 7)] = 1;
      when.d[row * 14 + 13] = at.getDay() % 6 === 0 ? 1 : 0;
    }
    const wide = new Mat(T, s.width);
    wide.d.set(words.d);
    t.then(() => {
      const G = wide.grad(), g = words.grad();
      for (let i = 0; i < g.length; i++) g[i] += G[i];
    });
    let y = t.add(t.add(wide, t.mul(who, this.get("who"))), t.mul(when, this.get("clock")));
    for (let l = 0; l < s.layers; l++) {
      const a = t.norm(y, this.get(`${l}.n1`));
      y = t.add(y, t.dropout(t.mul(t.attend(t.mul(a, this.get(`${l}.q`)), t.mul(a, this.get(`${l}.k`)), t.mul(a, this.get(`${l}.v`)), s.heads, this.get(`${l}.near`)), this.get(`${l}.o`))));
      const b = t.norm(y, this.get(`${l}.n2`));
      y = t.add(y, t.dropout(t.mul(t.gelu(t.add(t.mul(b, this.get(`${l}.up`)), this.get(`${l}.bias`))), this.get(`${l}.down`))));
    }
    // what was gathered, and the newest thing said
    return t.norm(t.add(t.row(y, T - 1), t.row(y, n - 1)), this.get("last"));
  }
  /** plain likeness of meaning, plus what it has learned about what matters now */
  private weigh(t: Tape, about: Mat, head: string, q: Float32Array, vecs: Float32Array[], sharp: number): Mat {
    const n = vecs.length, d = this.s.input, V = new Mat(d, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < d; i++) V.d[i * n + j] = vecs[j][i];
    const base = new Mat(1, n);
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = 0; i < d; i++) s += q[i] * vecs[j][i];
      base.d[j] = s * sharp;
    }
    return t.add(t.mul(t.mul(about, this.get(head)), V), base);
  }

  learn(t: Tape, l: Lesson): number {
    const about = this.read(t, l.moment), q = l.moment.said.at(-1)!;
    let loss = 0;
    if (l.tool !== undefined) loss += t.choose(this.which(t, about, q), [l.tool]);
    if (l.memories?.used.length && l.memories.vecs.length > 1) loss += t.choose(this.weigh(t, about, "ask", q, l.memories.vecs, 14), l.memories.used);
    if (l.next && l.next.vecs.length > 1) loss += t.choose(this.weigh(t, about, "next", q, l.next.vecs, 0), [l.next.right], 0.6);
    if (l.answer) loss += t.yesNo(this.liking(t, about, l.answer.vec, l.answer.long), l.answer.liked, 0.7);
    return loss;
  }
  /** Each ability, by how close the closest things ever said for it are. */
  private nearest(q: Float32Array): Mat {
    const { vecs, tools } = this.bank, d = this.s.input, out = new Mat(1, this.s.tools), best = new Float32Array(this.s.tools * 3);
    for (let r = 0; r < tools.length; r++) {
      let s = 0;
      for (let i = 0; i < d; i++) s += vecs[r * d + i] * q[i];
      // while learning, a thing can't be its own example
      if (s > 0.9995) continue;
      const at = tools[r] * 3;
      if (s > best[at]) (best[at + 2] = best[at + 1]), (best[at + 1] = best[at]), (best[at] = s);
      else if (s > best[at + 1]) (best[at + 2] = best[at + 1]), (best[at + 1] = s);
      else if (s > best[at + 2]) best[at + 2] = s;
    }
    for (let k = 0; k < this.s.tools; k++) out.d[k] = (best[k * 3] * 0.7 + best[k * 3 + 1] * 0.2 + best[k * 3 + 2] * 0.1) * 26;
    return out;
  }
  private which(t: Tape, about: Mat, q: Float32Array): Mat {
    const x = new Mat(1, this.s.input);
    for (let i = 0; i < x.d.length; i++) x.d[i] = q[i] * 12;
    return t.add(t.add(t.add(t.mul(about, this.get("tool")), t.mul(x, this.get("words"))), this.get("toolBias")), this.nearest(q));
  }
  private liking(t: Tape, about: Mat, vec: Float32Array, long: number): Mat {
    const V = new Mat(this.s.input, 1, Float32Array.from(vec)), L = new Mat(6, 1), x = Math.log2(1 + long / 40);
    L.d.set([1, x, x * x * 0.2, long > 400 ? 1 : 0, long < 60 ? 1 : 0, long > 1200 ? 1 : 0]);
    return t.add(t.add(t.mul(t.mul(about, this.get("like")), V), t.mul(t.mul(about, this.get("likeLong")), L)), this.get("likeBias"));
  }

  /* ---------------- using it ---------------- */

  tools(m: Moment): Float32Array {
    const t = new Tape(false), s = this.which(t, this.read(t, m), m.said.at(-1)!).d;
    let max = -1e9, sum = 0;
    for (const x of s) if (x > max) max = x;
    for (let i = 0; i < s.length; i++) sum += s[i] = Math.exp(s[i] - max);
    return s.map((x) => x / sum);
  }
  memories(m: Moment, vecs: Float32Array[]): Float32Array {
    const t = new Tape(false);
    return this.weigh(t, this.read(t, m), "ask", m.said.at(-1)!, vecs, 14).d;
  }
  next(m: Moment, vecs: Float32Array[]): Float32Array {
    const t = new Tape(false);
    return this.weigh(t, this.read(t, m), "next", m.said.at(-1)!, vecs, 0).d;
  }
  likes(m: Moment, vec: Float32Array, long: number): number {
    const t = new Tape(false);
    return 1 / (1 + Math.exp(-this.liking(t, this.read(t, m), vec, long).d[0]));
  }

  /* ---------------- keeping it ---------------- */

  save(): Buffer {
    const head = Buffer.from(JSON.stringify({ v: 1, shape: this.s, lessons: this.lessons, bank: this.bank.tools.length, parts: [...this.p].map(([n, m]) => [n, m.r, m.c]) }));
    const len = Buffer.alloc(4);
    len.writeUInt32LE(head.length);
    return Buffer.concat([len, head, ...[...this.p.values()].map((m) => Buffer.from(m.d.buffer, m.d.byteOffset, m.d.byteLength)), Buffer.from(this.bank.vecs.buffer, this.bank.vecs.byteOffset, this.bank.vecs.byteLength), Buffer.from(this.bank.tools)]);
  }
  static load(b: Buffer): Net {
    const n = b.readUInt32LE(0), head = JSON.parse(b.toString("utf8", 4, 4 + n)), net = new Net(head.shape);
    let at = 4 + n;
    for (const [name, r, c] of head.parts as [string, number, number][]) {
      const m = net.p.get(name), bytes = r * c * 4;
      if (!m || m.r !== r || m.c !== c) throw new Error("this network has another shape");
      m.d.set(new Float32Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + bytes)));
      at += bytes;
    }
    net.lessons = head.lessons ?? 0;
    const k = head.bank ?? 0, wide = k * net.s.input * 4;
    if (k) net.bank = { vecs: new Float32Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + wide)), tools: new Uint8Array(b.subarray(at + wide, at + wide + k)) };
    return net;
  }
  copy(): Net {
    return Net.load(this.save());
  }
}

/** AdamW: each number moves by its own steady trend, big jumps are held back, and unused ones fade. */
export class Teacher {
  private m = new Map<string, Float32Array>();
  private v = new Map<string, Float32Array>();
  private n = 0;
  constructor(readonly net: Net, readonly rate = 6e-4, readonly fade = 0.02, readonly total = 1000, readonly warm = 40) {}
  step(batch: number): number {
    let size = 0;
    for (const p of this.net.p.values()) if (p.g) for (const g of p.g) size += (g / batch) ** 2;
    size = Math.sqrt(size);
    const hold = (size > 1 ? 1 / size : 1) / batch;
    this.n++;
    const along = Math.min(1, this.n / this.total), rate = this.rate * Math.min(1, this.n / this.warm) * (0.08 + 0.92 * 0.5 * (1 + Math.cos(Math.PI * along)));
    const c1 = 1 - 0.9 ** this.n, c2 = 1 - 0.99 ** this.n;
    for (const [name, p] of this.net.p) {
      if (!p.g) continue;
      let m = this.m.get(name), v = this.v.get(name);
      if (!m || !v) (this.m.set(name, (m = new Float32Array(p.d.length))), this.v.set(name, (v = new Float32Array(p.d.length))));
      const fade = p.r > 1 && !name.endsWith("near") ? this.fade * rate : 0;
      for (let i = 0; i < p.d.length; i++) {
        const g = p.g[i] * hold;
        m[i] = 0.9 * m[i] + 0.1 * g;
        v[i] = 0.99 * v[i] + 0.01 * g * g;
        p.d[i] -= rate * (m[i] / c1 / (Math.sqrt(v[i] / c2) + 1e-8)) + fade * p.d[i];
      }
      p.g.fill(0);
    }
    return size;
  }
}
