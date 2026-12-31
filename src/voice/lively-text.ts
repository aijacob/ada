/**
 * Getting text ready for the living voice: its own spelling of words into tokens (a unigram tokenizer, read from the
 * published tokenizer.json), and long text cut into pieces it says well. Follows Kyutai's Pocket TTS (MIT), which the
 * voice is built on. Pure.
 */
export class Tokenizer {
  private id = new Map<string, number>();
  private score: number[] = [];
  private longest = 1;
  private unk: number;
  private low = 0;

  constructor(json: { model: { vocab: [string, number][]; unk_id: number } }) {
    this.unk = json.model.unk_id;
    json.model.vocab.forEach(([p, s], i) => {
      this.id.set(p, i);
      this.score.push(s);
      this.longest = Math.max(this.longest, p.length);
      this.low = Math.min(this.low, s);
    });
  }

  encode(text: string): number[] {
    const t = ("▁" + text).replace(/ /g, "▁");
    // every word with the mark that begins it
    return t.split(/(?=▁)/).flatMap((w) => this.word(w));
  }

  /** The likeliest way to cut one word into known pieces. */
  private word(w: string): number[] {
    const chars = [...w], n = chars.length;
    const best = new Float64Array(n + 1).fill(-Infinity), from = new Int32Array(n + 1), piece = new Int32Array(n + 1);
    best[0] = 0;
    for (let i = 0; i < n; i++) {
      let s = "", one = false;
      for (let j = i; j < n && s.length <= this.longest; j++) {
        s += chars[j];
        const id = this.id.get(s);
        if (id === undefined || id === this.unk) continue;
        if (j === i) one = true;
        const v = best[i] + this.score[id];
        if (v > best[j + 1]) (best[j + 1] = v), (from[j + 1] = i), (piece[j + 1] = id);
      }
      const v = best[i] + this.low - 10;
      if (!one && v > best[i + 1]) (best[i + 1] = v), (from[i + 1] = i), (piece[i + 1] = -1);
    }
    const out: number[][] = [];
    for (let e = n; e > 0; e = from[e]) {
      if (piece[e] >= 0) out.unshift([piece[e]]);
      else {
        // a letter it doesn't know, byte by byte
        const bytes = [...new TextEncoder().encode(chars[e - 1])].map((b) => this.id.get(`<0x${b.toString(16).toUpperCase().padStart(2, "0")}>`));
        out.unshift(bytes.every((b) => b !== undefined) ? (bytes as number[]) : [this.unk]);
      }
    }
    return out.flat();
  }
}

/** The way it was taught to read: a capital at the start, and a mark at the end (without one the last word goes wrong). */
export function tidy(text: string): string {
  let t = text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  if (!t) return "";
  t = t[0].toUpperCase() + t.slice(1);
  const core = t.replace(/["')\]\s]+$/, ""), rest = t.slice(core.length).trim();
  if (!core || /[.!?…]$/.test(core)) return t;
  if (/[,;:\-–—]$/.test(core)) return core.replace(/[,;:\-–—\s]+$/, "") + "." + rest;
  return t + ".";
}

/** Pieces of at most so many tokens: whole sentences where possible, then at commas, then between words. */
export function split(text: string, count: (t: string) => number, most = 50): string[] {
  const t = tidy(text);
  if (!t) return [];
  const cut = (s: string): string[] => {
    if (count(s) <= most) return [s];
    for (const at of [/(?<=[.!?…]["')\]]*)\s+(?=\S)/, /(?<=[,;:])\s+/, /\s+/]) {
      const parts = s.split(at).filter(Boolean);
      if (parts.length < 2) continue;
      const out: string[] = [];
      for (const p of parts) {
        const last = out.at(-1);
        if (last !== undefined && count(`${last} ${p}`) <= most) out[out.length - 1] = `${last} ${p}`;
        else out.push(p);
      }
      return out.flatMap((p) => (p === s ? [p] : cut(p)));
    }
    return [s];
  };
  return cut(t).map(tidy);
}
