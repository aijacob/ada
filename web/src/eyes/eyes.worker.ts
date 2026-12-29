/// <reference lib="webworker" />
/**
 * Recognising things, in a worker so ADA's window stays smooth. A picture comes in, names and places
 * go out, and the picture is dropped.
 *
 *   things   RF-DETR Small (Apache-2.0): what is there and where; people, animals, furniture, cups…
 *   names    SigLIP 2 base (Apache-2.0): which of some 1,700 everyday things a picture is most like.
 *            The words were turned into numbers beforehand (web/public/eyes), so only the half that
 *            sees has to run
 *   own      a model of the person's own, in the same kind of file, served by ADA from her data folder
 *
 * They are loaded at the first question and let go of after a few quiet minutes. No model here is
 * asked, or able, to say who somebody is.
 */
import { preferLocalModels, setupRuntime } from "../app/localmodels";
import type { Saw, Thing } from "../../../src/eyes/say";
import type { OwnModel } from "../../../src/eyes/index";

const FINDER = "onnx-community/rfdetr_small-ONNX";
const NAMER = "onnx-community/siglip2-base-patch16-224-ONNX";
preferLocalModels(self);

let tf: any = null;
async function lib() {
  tf ??= await import("@huggingface/transformers");
  await setupRuntime(tf.env);
  // a look is short and somebody is waiting for it: half the processor, for a second
  if (self.crossOriginIsolated) tf.env.backends.onnx.wasm.numThreads = Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  return tf;
}
const kept = new Map<string, Promise<any>>();
function keep<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = kept.get(key);
  if (!p) {
    p = make();
    p.catch(() => kept.delete(key));
    kept.set(key, p);
  }
  return p;
}
let quiet = 0;
function rest() {
  clearTimeout(quiet);
  quiet = self.setTimeout(async () => {
    for (const p of kept.values()) await p.then((m) => m?.dispose?.(), () => {});
    kept.clear();
  }, 5 * 60_000);
}

/* ---------------- the names ---------------- */

const DIM = 768;
interface Words { names: string[]; vec: Float32Array }
const words = () =>
  keep<Words>("words", async () => {
    const [list, bin] = await Promise.all([fetch("/eyes/things.txt").then((r) => r.text()), fetch("/eyes/things.bin").then((r) => r.arrayBuffer())]);
    const names = list.trim().split("\n").map((l) => l.split("=")[0]);
    const n = names.length, scale = new Float32Array(bin, 0, n), q = new Int8Array(bin, n * 4), vec = new Float32Array(n * DIM);
    for (let i = 0; i < n; i++) for (let k = 0; k < DIM; k++) vec[i * DIM + k] = q[i * DIM + k] * scale[i];
    return { names, vec };
  });
const namer = () =>
  keep("namer", async () => {
    const { SiglipVisionModel } = await lib();
    return SiglipVisionModel.from_pretrained(NAMER, { device: "wasm", dtype: "q4" });
  });
const BODY = /^(?:person|hand|empty hand|face|group of people|crowd of people|beard|tattoo|baby|child)$/;

/** Which things the picture (or a part of it) is most like. Names for the same thing share their vote. */
async function nameOf(src: OffscreenCanvas | ImageBitmap, part: [number, number, number, number], skip?: RegExp): Promise<Thing[]> {
  const [{ Tensor }, model, w] = await Promise.all([lib(), namer(), words()]);
  const S = 224, c = new OffscreenCanvas(S, S), g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, ...part, 0, 0, S, S);
  const px = g.getImageData(0, 0, S, S).data, x = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) x[k * S * S + i] = px[i * 4 + k] / 127.5 - 1;
  const out = await model({ pixel_values: new Tensor("float32", x, [1, 3, S, S]) });
  const v = (out.pooler_output ?? out.image_embeds).data as Float32Array, len = Math.hypot(...v), n = w.names.length;
  const sim = new Float32Array(n);
  let best = -1;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < DIM; k++) s += w.vec[i * DIM + k] * v[k];
    sim[i] = skip?.test(w.names[i]) ? -1 : s / len;
    best = Math.max(best, sim[i]);
  }
  // as the model was trained: a difference of a few hundredths is a clear answer
  let sum = 0;
  const p = sim.map((s) => Math.exp((s - best) * 110));
  for (const y of p) sum += y;
  const order = [...p.keys()].sort((a, b) => p[b] - p[a]).slice(0, 14), out2: { i: number; score: number }[] = [];
  for (const i of order) {
    // a mug, a coffee mug and a cup of coffee are one answer
    const same = out2.find((o) => {
      let s = 0;
      for (let k = 0; k < DIM; k++) s += w.vec[i * DIM + k] * w.vec[o.i * DIM + k];
      return s > 0.86;
    });
    if (same) same.score += p[i] / sum;
    else out2.push({ i, score: p[i] / sum });
  }
  // how alike it is at all: a wall is not like anything on the list
  const like = Math.min(1, Math.max(0, (best - 0.045) / 0.05));
  return out2.sort((a, b) => b.score - a.score).slice(0, 4).map((o) => ({ name: w.names[o.i], score: Math.min(1, o.score) * like }));
}

/* ---------------- the things ---------------- */

const SAID: Record<string, string> = { "cell phone": "phone", tv: "screen", couch: "sofa", "potted plant": "plant", "dining table": "table", "sports ball": "ball", "hair drier": "hair dryer" };
const finder = (id: string, opts: object) => keep(`finder:${id}`, async () => (await lib()).pipeline("object-detection", id, opts));
const raw = async (img: OffscreenCanvas) => {
  const { RawImage } = await lib(), g = img.getContext("2d")!;
  return new RawImage(new Uint8ClampedArray(g.getImageData(0, 0, img.width, img.height).data), img.width, img.height, 4).rgb();
};
const boxed = (r: any[], w: number, h: number): Thing[] =>
  r.map((d) => ({ name: SAID[d.label] ?? String(d.label).replace(/_/g, " ").toLowerCase(), score: d.score, box: [d.box.xmin / w, d.box.ymin / h, (d.box.xmax - d.box.xmin) / w, (d.box.ymax - d.box.ymin) / h] as [number, number, number, number] }));
/** The same thing found twice counts once. */
function once(l: Thing[]): Thing[] {
  const out: Thing[] = [];
  for (const t of l.sort((a, b) => b.score - a.score)) {
    const [x, y, w, h] = t.box!;
    if (!out.some((o) => {
      const [a, b, c, d] = o.box!, ix = Math.max(0, Math.min(x + w, a + c) - Math.max(x, a)), iy = Math.max(0, Math.min(y + h, b + d) - Math.max(y, b)), i = ix * iy;
      return i / (w * h + c * d - i) > (o.name === t.name ? 0.5 : 0.85);
    })) out.push(t);
  }
  return out;
}
async function find(img: OffscreenCanvas): Promise<Thing[]> {
  const run = await finder(FINDER, { device: "wasm", dtype: "q8" });
  return once(boxed(await run(await raw(img), { threshold: 0.45 }), img.width, img.height)).slice(0, 40);
}

/* ---------------- a model of their own ---------------- */

async function own(m: OwnModel, img: OffscreenCanvas, kind: string, of: string): Promise<Saw["own"]> {
  const t = await lib(), name = m.name, base = `/own-models/${m.id}`;
  const back = { host: t.env.remoteHost, path: t.env.remotePathTemplate, cache: t.env.useBrowserCache };
  const load = async <T>(make: () => Promise<T>): Promise<T> => {
    // its files come from ADA, not from the internet
    t.env.remoteHost = self.location.origin;
    t.env.remotePathTemplate = "own-models/{model}/";
    t.env.useBrowserCache = false;
    try {
      return await make();
    } finally {
      t.env.remoteHost = back.host;
      t.env.remotePathTemplate = back.path;
      t.env.useBrowserCache = back.cache;
    }
  };
  const opts = { device: "wasm", dtype: m.dtype ?? "q8" } as any;
  if (m.task === "image-classification") {
    const run: any = await keep(`own:${m.id}`, () => load(() => t.pipeline("image-classification", m.id, opts)));
    const r: any[] = await run(await raw(img), { top_k: 5 });
    return { task: m.task, name, items: r.map((x) => ({ name: String(x.label).split(",")[0].replace(/_/g, " "), score: x.score })) };
  }
  if (m.task === "object-detection" || m.task === "image-segmentation") {
    const run: any = await keep(`own:${m.id}`, () => load(() => t.pipeline(m.task, m.id, opts)));
    const r: any[] = await run(await raw(img), { threshold: 0.4 });
    return { task: m.task, name, items: r[0]?.box ? once(boxed(r, img.width, img.height)) : r.slice(0, 12).map((x) => ({ name: String(x.label).replace(/_/g, " "), score: x.score ?? 0.6 })) };
  }
  if (m.task === "image-to-text") {
    const run: any = await keep(`own:${m.id}`, () => load(() => t.pipeline("image-to-text", m.id, opts)));
    const r: any = await run(await raw(img), { max_new_tokens: 80 });
    return { task: m.task, name, text: tidy(r[0]?.generated_text ?? "") };
  }
  if (m.task === "florence") {
    const { model, processor, tokenizer } = await keep(`own:${m.id}`, () =>
      load(async () => {
        const [model, processor] = [await t.Florence2ForConditionalGeneration.from_pretrained(m.id, opts), await t.AutoProcessor.from_pretrained(m.id)];
        return { model, processor, tokenizer: processor.tokenizer, dispose: () => model.dispose() };
      }),
    );
    const task = kind === "read" ? "<OCR>" : kind === "tell" ? "<MORE_DETAILED_CAPTION>" : "<CAPTION>", pic = await raw(img);
    const inputs = await processor(pic, processor.construct_prompts(task));
    const ids = await model.generate({ ...inputs, max_new_tokens: kind === "read" ? 300 : 110 });
    const said = processor.post_process_generation(tokenizer.batch_decode(ids, { skip_special_tokens: false })[0], task, pic.size);
    return { task: m.task, name, text: tidy(String(said[task] ?? "")) };
  }
  if (m.task === "sam3") {
    const { sam } = await import("./sam3");
    const seg: any = await keep(`own:${m.id}`, () => load(() => sam(t, m.id, base)));
    // it finds what it is told to look for: what was asked, or what the quick model thinks is there
    const ask = of ? [of.replace(/^(?:my|the|a|an) /, "")] : [...new Set([...(await nameOf(img, middle(img.width, img.height))).slice(0, 1).map((x) => x.name), "person"])];
    const items: Thing[] = [];
    for (const what of ask) items.push(...(await seg.find(img, what)));
    return { task: m.task, name, items };
  }
  return null;
}
const tidy = (s: string) => {
  const x = s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return x && x.charAt(0).toUpperCase() + x.slice(1);
};
const middle = (w: number, h: number): [number, number, number, number] => {
  const s = Math.min(w, h);
  return [(w - s) / 2, (h - s) / 2, s, s];
};

/* ---------------- one look ---------------- */

interface Ask {
  id: number;
  img: ImageBitmap;
  hand: { x: number; y: number; size: number } | null;
  kind: string;
  of: string;
  own: OwnModel | null;
}
async function look(a: Ask): Promise<Saw> {
  // large pictures are brought down to a size that keeps small print readable
  const k = Math.min(1, 1280 / Math.max(a.img.width, a.img.height)), w = Math.max(1, Math.round(a.img.width * k)), h = Math.max(1, Math.round(a.img.height * k));
  const img = new OffscreenCanvas(w, h), g = img.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(a.img, 0, 0, w, h);
  a.img.close();
  let held: Thing[] | null = null;
  if (a.hand) {
    // the hand and what sticks out of it, wherever that is
    const s = Math.min(Math.max(a.hand.size * h * 2.1, h * 0.32), Math.min(w, h)), cx = a.hand.x * w, cy = a.hand.y * h - s * 0.12;
    held = await nameOf(img, [Math.min(w - s, Math.max(0, cx - s / 2)), Math.min(h - s, Math.max(0, cy - s / 2)), s, s], BODY);
  }
  const things = a.kind === "read" ? [] : await find(img);
  const whole = await nameOf(img, middle(w, h));
  // a model of their own that won't run doesn't stop her own from answering
  let problem = "";
  const mine = a.own?.how === "onnx" ? await own(a.own, img, a.kind, a.of).catch((e: Error) => ((problem = String(e?.message ?? e).slice(0, 200)), null)) : null;
  const small = Math.min(1, 1024 / Math.max(w, h)), out = new OffscreenCanvas(Math.round(w * small), Math.round(h * small));
  const o = out.getContext("2d")!;
  o.imageSmoothingQuality = "high";
  o.drawImage(img, 0, 0, out.width, out.height);
  const jpg = base64(new Uint8Array(await (await out.convertToBlob({ type: "image/jpeg", quality: 0.86 })).arrayBuffer()));
  return { things, whole, held, own: mine, w, h, jpg, ...(problem ? { problem } : {}) };
}
function base64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

let chain: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<Ask>) => {
  // one picture at a time
  chain = chain.then(async () => {
    const t0 = performance.now();
    try {
      const saw = await look(e.data);
      self.postMessage({ id: e.data.id, saw, ms: Math.round(performance.now() - t0) });
    } catch (err) {
      self.postMessage({ id: e.data.id, error: String((err as Error)?.message ?? err).slice(0, 200) });
    }
    rest();
  });
};
