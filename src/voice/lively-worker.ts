/**
 * ADA's living voice, in a process of its own: a voice that laughs, sighs and gasps where it is told to.
 *
 * The model is Foton TTS 1 by Foton Labs, made from Kyutai's Pocket TTS (weights and voices CC BY 4.0). Both
 * publish it for Python. ADA runs it without: the two graphs in assets/voice/lively hold the same mathematics and no
 * weights; they read the weights out of the publishers' own file, which is downloaded once and never changed.
 *
 * speak.onnx  one step of the language model that writes speech: 80 thousandths of a second at a time
 * sound.onnx  the decoder (Mimi) that turns those steps into sound
 *
 * Started by lively.ts with fork(); sound goes back as Float32Array, 24,000 samples a second.
 */
import { copyFileSync, existsSync, openSync, readFileSync, readSync, closeSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { split, Tokenizer } from "./lively-text.js";

const { ADA_ORT, ADA_LIVELY, ADA_LIVELY_GRAPHS, ADA_LIVELY_THREADS } = process.env;
const send = (m: unknown) => process.send?.(m as never);
export const RATE = 24000;
const LAYERS = 6, D = 1024, LAT = 32, PER = 16;
/** how much it varies: the publishers found 0.3 sounds best */
const TEMP = 0.3;
/** what the decoder carries from one piece to the next (channels and length of each) */
const MEM = [[512, 6], [256, 6], [256, 2], [128, 5], [128, 2], [64, 4], [64, 2], [64, 2], [512, 16]];

interface Header { [k: string]: { dtype: string; shape: number[]; data_offsets: [number, number] } }
function header(file: string): { h: Header; base: number } {
  const fd = openSync(file, "r");
  try {
    const n = Buffer.alloc(8);
    readSync(fd, n, 0, 8, 0);
    const len = Number(n.readBigUInt64LE());
    if (len > 5_000_000) throw new Error("that isn't a model file");
    const b = Buffer.alloc(len);
    readSync(fd, b, 0, len, 8);
    const h = JSON.parse(b.toString("utf8"));
    delete h.__metadata__;
    return { h, base: 8 + len };
  } finally {
    closeSync(fd);
  }
}
function bytes(file: string, at: number, len: number): Uint8Array {
  const fd = openSync(file, "r"), out = new Uint8Array(len);
  try {
    for (let got = 0; got < len; ) {
      const n = readSync(fd, out, got, len - got, at + got);
      if (!n) throw new Error("a model file is cut short");
      got += n;
    }
  } finally {
    closeSync(fd);
  }
  return out;
}

/** The decoder's weights are published in half precision: written out in full, once, where its graph looks for them. */
export function unpack(dir: string, file = join(dir, "model", "model.safetensors"), out = join(dir, "model", "sound.bin")) {
  const { h, base } = header(file);
  const list = Object.entries(h).filter(([k]) => /^mimi\.(?:decoder|decoder_transformer|quantizer|upsample)\./.test(k)).sort((a, b) => a[1].data_offsets[0] - b[1].data_offsets[0]);
  const size = list.reduce((n, [, v]) => n + (v.data_offsets[1] - v.data_offsets[0]) * 2, 0);
  if (existsSync(out) && statSync(out).size === size) return;
  const all = new Uint32Array(size / 4);
  let at = 0;
  for (const [k, v] of list) {
    if (v.dtype !== "BF16") throw new Error(`${k} is stored in a way this version doesn't know`);
    const b = bytes(file, base + v.data_offsets[0], v.data_offsets[1] - v.data_offsets[0]);
    const u = new Uint16Array(b.buffer, 0, b.length / 2);
    for (let i = 0; i < u.length; i++) all[at++] = u[i] * 65536;
  }
  writeFileSync(`${out}.part`, all);
  renameSync(`${out}.part`, out);
}

let ort: any, speak: any, sound: any, tok: Tokenizer, words: Float32Array, begin: Float32Array;
const voices = new Map<string, { at: number; kv: Float32Array[] }>();
const cancelled = new Set<number>();

async function open() {
  const t0 = performance.now(), dir = ADA_LIVELY!, model = join(dir, "model", "model.safetensors");
  ort = createRequire(import.meta.url)(ADA_ORT!);
  unpack(dir);
  for (const g of ["speak.onnx", "sound.onnx"]) copyFileSync(join(ADA_LIVELY_GRAPHS!, g), join(dir, "model", g));
  const o = { executionProviders: ["cpu"], intraOpNumThreads: Number(ADA_LIVELY_THREADS) || 2, interOpNumThreads: 1, graphOptimizationLevel: "all", logSeverityLevel: 3 };
  speak = await ort.InferenceSession.create(join(dir, "model", "speak.onnx"), o);
  sound = await ort.InferenceSession.create(join(dir, "model", "sound.onnx"), o);
  tok = new Tokenizer(JSON.parse(readFileSync(join(dir, "model", "tokenizer.json"), "utf8")));
  const { h, base } = header(model);
  const get = (k: string) => {
    const [a, b] = h[k].data_offsets;
    return new Float32Array(bytes(model, base + a, b - a).buffer);
  };
  words = get("flow_lm.conditioner.embed.weight");
  // where every sentence begins: a mark of its own, seen the way the model sees what it said last
  const mark = get("flow_lm.bos_emb"), w = get("flow_lm.input_linear.weight");
  begin = new Float32Array(D);
  for (let i = 0; i < D; i++) for (let j = 0; j < LAT; j++) begin[i] += w[i * LAT + j] * mark[j];
  await say("Hello.", "grace", 1, -1);
  send({ type: "ready", ms: Math.round(performance.now() - t0) });
}

function voice(name: string) {
  let v = voices.get(name);
  if (!v) {
    const file = join(ADA_LIVELY!, "voices", `${name}.safetensors`), { h, base } = header(file);
    const kv: Float32Array[] = [];
    let at = 0;
    for (let i = 0; i < LAYERS; i++) {
      const c = h[`transformer.layers.${i}.self_attn/cache`], all = new Float32Array(bytes(file, base + c.data_offsets[0], c.data_offsets[1] - c.data_offsets[0]).buffer);
      at = c.shape[2];
      kv.push(all.subarray(0, all.length / 2), all.subarray(all.length / 2));
    }
    voices.set(name, (v = { at, kv }));
  }
  return v;
}

/** Numbers that come out the same for the same seed. */
function dice(seed: number) {
  let a = seed >>> 0 || 1;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}

/** It thinks for half a second before it speaks, and lingers after: she answers sooner without that. */
export function trim(x: Float32Array, before = 0.06, after = 0.12): Float32Array {
  const hop = RATE / 100, loud = (i: number) => {
    let e = 0;
    for (let j = i; j < Math.min(x.length, i + hop); j++) e += x[j] * x[j];
    return Math.sqrt(e / hop) > 0.004;
  };
  let a = 0, b = Math.floor(x.length / hop) * hop;
  while (a < b && !loud(a)) a += hop;
  while (b > a && !loud(b - hop)) b -= hop;
  return a >= b ? x : x.slice(Math.max(0, a - before * RATE), Math.min(x.length, b + after * RATE));
}

const names = Array.from({ length: LAYERS }, (_, i) => [`k${i}`, `v${i}`]).flat();
async function say(text: string, who: string, seed: number, id: number): Promise<Float32Array> {
  const v = voice(who), rnd = dice(seed), out: Float32Array[] = [];
  const T = (d: Float32Array, dims: number[]) => new ort.Tensor("float32", d, dims);
  const at64 = (n: number) => new ort.Tensor("int64", BigInt64Array.of(BigInt(n)), []);
  for (const piece of split(text, (t) => tok.encode(t).length)) {
    const ids = tok.encode(piece), few = piece.split(/\s+/).length <= 4;
    const most = Math.ceil((ids.length / 3 + 2) * 12.5), room = v.at + ids.length + most + 1;
    const kv = v.kv.map((x) => {
      const b = new Float32Array(room * D);
      b.set(x);
      return b;
    });
    let pos = v.at;
    const step = async (x: Float32Array) => {
      const n = x.length / D, noise = new Float32Array(LAT);
      for (let i = 0; i < LAT; i++) noise[i] = rnd() * Math.sqrt(TEMP);
      const feed: Record<string, unknown> = { x: T(x, [1, n, D]), noise: T(noise, [1, LAT]), pos: at64(pos) };
      names.forEach((k, i) => (feed[k] = T(kv[i].subarray(0, pos * D), [1, pos, 16, 64])));
      const r = await speak.run(feed);
      names.forEach((k, i) => kv[i].set(r[`${k}_new`].data, pos * D));
      pos += n;
      return r;
    };
    const read = new Float32Array(ids.length * D);
    ids.forEach((t, i) => read.set(words.subarray(t * D, (t + 1) * D), i * D));
    await step(read);
    const lat: Float32Array[] = [];
    let x = begin, end = -1;
    for (let i = 0; i < most; i++) {
      if (cancelled.has(id)) return new Float32Array(0);
      const r = await step(x);
      if (end < 0 && i >= 6 && r.eos.data[0] > -4) end = i;
      if (end >= 0 && i >= end + (few ? 5 : 3)) break;
      lat.push(Float32Array.from(r.latent.data));
      x = Float32Array.from(r.next.data);
    }
    // two seconds of sound at a time
    let mem = MEM.map(([c, n]) => new Float32Array(c * n)), tk = [0, 0, 0, 0].map(() => new Float32Array(0)), at = 0;
    for (let i = 0; i < lat.length; i += 25) {
      const part = lat.slice(i, i + 25), l = new Float32Array(part.length * LAT);
      part.forEach((p, j) => l.set(p, j * LAT));
      const past = tk[0].length / 512;
      const feed: Record<string, unknown> = { latent: T(l, [1, part.length, LAT]), pos: at64(at) };
      ["k0", "v0", "k1", "v1"].forEach((k, j) => (feed[k] = T(tk[j], [1, past, 8, 64])));
      mem.forEach((m, j) => (feed[`m${j}`] = T(m, [1, MEM[j][0], MEM[j][1]])));
      const r = await sound.run(feed);
      const s = Float32Array.from(r.audio.data as Float32Array);
      if (!i) for (let j = 0; j < 120; j++) s[j] *= j / 120;
      out.push(s);
      tk = ["k0", "v0", "k1", "v1"].map((k, j) => {
        const all = new Float32Array(tk[j].length + r[`${k}_new`].data.length);
        all.set(tk[j]);
        all.set(r[`${k}_new`].data, tk[j].length);
        return all.subarray(Math.max(0, all.length - 250 * 512));
      });
      mem = MEM.map((_, j) => Float32Array.from(r[`m${j}_new`].data));
      at += part.length * PER;
    }
  }
  const whole = new Float32Array(out.reduce((n, s) => n + s.length, 0));
  let at = 0;
  for (const s of out) whole.set(s, at), (at += s.length);
  const all = trim(whole);
  // no click at the end either
  for (let j = 0; j < Math.min(240, all.length); j++) all[all.length - 1 - j] *= j / 240;
  return all;
}

if (process.send && ADA_LIVELY) {
  let line = Promise.resolve();
  process.on("message", (m: any) => {
    if (m.type === "cancel") return void cancelled.add(m.id);
    if (m.type !== "say") return;
    line = line.then(async () => {
      const t0 = performance.now();
      try {
        const pcm = cancelled.has(m.id) ? new Float32Array(0) : await say(String(m.text), String(m.voice), m.seed ?? 1, m.id);
        send({ type: "said", id: m.id, pcm, ms: Math.round(performance.now() - t0) });
      } catch (e) {
        send({ type: "error", id: m.id, error: (e as Error).message });
      }
      cancelled.delete(m.id);
    });
  });
  process.on("disconnect", () => process.exit(0));
  open().catch((e) => {
    send({ type: "failed", error: (e as Error).message });
    setTimeout(() => process.exit(1), 50);
  });
}
