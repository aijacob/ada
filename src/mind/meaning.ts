/**
 * Meanings as numbers. A real language model (BGE small, 33 million numbers, MIT) reads a sentence and
 * places it among others that mean the same, so "my sister lives in Kochi" answers "where is she staying?".
 * It runs on this computer, on the processor.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MEANING = "bge-small-en-v1.5";
export const MEANING_REPO = "Xenova/bge-small-en-v1.5";
export const DIM = 384;

/** Words into the pieces the model was taught (WordPiece). */
export class Pieces {
  constructor(private vocab: Record<string, number>) {}
  ids(text: string, max = 192): number[] {
    const out = [101];
    const clean = text.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[\u0000-\u001f\u007f]/g, " ").replace(/([\p{P}\p{S}]|[\u4e00-\u9fff])/gu, " $1 ");
    for (const w of clean.split(/\s+/)) {
      if (!w) continue;
      if (out.length >= max - 1) break;
      if (w.length > 60) { out.push(100); continue; }
      const got: number[] = [];
      let from = 0;
      while (from < w.length) {
        let to = w.length, id = -1;
        for (; to > from; to--) {
          const p = (from ? "##" : "") + w.slice(from, to);
          if (Object.prototype.hasOwnProperty.call(this.vocab, p)) { id = this.vocab[p]; break; }
        }
        if (id < 0) { got.length = 0; got.push(100); break; }
        got.push(id);
        from = to;
      }
      out.push(...got);
    }
    return [...out.slice(0, max - 1), 102];
  }
}

export class Meaning {
  private constructor(private ort: any, private session: any, private pieces: Pieces) {}

  /** @param dir the folder with the model  @param rt the folder with the runtime (ort.mjs and ort.wasm) */
  static async open(dir: string, rt: string, threads = 1): Promise<Meaning> {
    const model = join(dir, "onnx", "model_quantized.onnx"), tok = join(dir, "tokenizer.json");
    if (!existsSync(model) || !existsSync(tok)) throw new Error("the language model isn't here yet");
    const ort: any = await import(pathToFileURL(join(rt, "ort.mjs")).href);
    ort.env.wasm.numThreads = threads;
    ort.env.wasm.wasmBinary = readFileSync(join(rt, "ort.wasm"));
    ort.env.logLevel = "error";
    const session = await ort.InferenceSession.create(readFileSync(model), { executionProviders: ["wasm"] });
    return new Meaning(ort, session, new Pieces(JSON.parse(readFileSync(tok, "utf8")).model.vocab));
  }

  /** A few texts at a time, each as 384 numbers of length one. */
  async of(texts: string[]): Promise<Float32Array[]> {
    const out: Float32Array[] = new Array(texts.length);
    // texts of about the same length go together: no time lost on padding
    const all = texts.map((t, i) => ({ i, ids: this.pieces.ids(t || " ") })).sort((a, b) => a.ids.length - b.ids.length);
    for (let at = 0; at < all.length; ) {
      const len0 = all[at].ids.length, group = all.slice(at, at + (len0 > 90 ? 4 : 12)).filter((x) => x.ids.length <= Math.max(len0 * 1.6, len0 + 12));
      at += group.length;
      const n = group.length, L = group.at(-1)!.ids.length, ids = new BigInt64Array(n * L), mask = new BigInt64Array(n * L);
      group.forEach((g, r) => g.ids.forEach((v, c) => ((ids[r * L + c] = BigInt(v)), (mask[r * L + c] = 1n))));
      const T = (d: BigInt64Array) => new this.ort.Tensor("int64", d, [n, L]);
      const res = await this.session.run({ input_ids: T(ids), attention_mask: T(mask), token_type_ids: T(new BigInt64Array(n * L)) });
      const h = res[this.session.outputNames[0]].data as Float32Array;
      group.forEach((g, r) => {
        const v = h.slice(r * L * DIM, r * L * DIM + DIM);
        let s = 0;
        for (const x of v) s += x * x;
        s = Math.sqrt(s) || 1;
        for (let i = 0; i < DIM; i++) v[i] /= s;
        out[g.i] = v;
      });
    }
    return out;
  }
}

/** Meanings kept small: one byte a number loses almost nothing. */
export const pack = (v: ArrayLike<number>) => Int8Array.from(v as any, (x: number) => Math.max(-127, Math.min(127, Math.round(x * 400))));
export const unpack = (b: Int8Array): Float32Array => {
  const v = new Float32Array(b.length);
  let s = 0;
  for (let i = 0; i < b.length; i++) s += (v[i] = b[i]) ** 2;
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= s;
  return v;
};
