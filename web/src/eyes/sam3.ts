/**
 * SAM 3 by words: "find the red mug" gives a box round every red mug. Three graphs in ONNX form: one
 * sees, one reads the words, one brings them together. The person fetches it themselves (it is large,
 * and under Meta's own licence); ADA only knows how to run it.
 */
import type { Thing } from "../../../src/eyes/say";

const S = 1008;
export async function sam(t: any, id: string, base: string) {
  const ort: any = await import("onnxruntime-web/webgpu");
  ort.env.wasm.wasmPaths = t.env.backends.onnx.wasm.wasmPaths;
  ort.env.wasm.numThreads = t.env.backends.onnx.wasm.numThreads;
  // the seeing part is heavy: on the graphics chip when there is one
  const gpu = !!(await (navigator as any).gpu?.requestAdapter?.().catch(() => null));
  if (!gpu) throw new Error("SAM 3 needs a graphics chip that this window can use (WebGPU), and I can't find one here");
  const open = (f: string, fast: boolean) => ort.InferenceSession.create(`${base}/onnx/${f}`, { executionProviders: fast ? ["webgpu", "wasm"] : ["wasm"], graphOptimizationLevel: "all" });
  const words = await t.AutoTokenizer.from_pretrained(id);
  const [see, read, join] = [await open("vision_encoder_q4.onnx", true), await open("text_encoder_q4.onnx", false), await open("prompt_decoder_q4.onnx", true)];
  let last: { of: OffscreenCanvas; maps: Record<string, any> } | null = null;
  const sig = (x: number) => 1 / (1 + Math.exp(-x));
  return {
    async find(img: OffscreenCanvas, what: string): Promise<Thing[]> {
      if (last?.of !== img) {
        const c = new OffscreenCanvas(S, S), g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, S, S);
        const px = g.getImageData(0, 0, S, S).data, x = new Float32Array(3 * S * S);
        for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) x[k * S * S + i] = px[i * 4 + k] / 127.5 - 1;
        last = { of: img, maps: await see.run({ [see.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, S, S]) }) };
      }
      const ids = words(what, { padding: "max_length", max_length: 32, truncation: true });
      const i64 = (d: any) => new ort.Tensor("int64", BigInt64Array.from(d.data, (v: any) => BigInt(v)), [1, 32]);
      const text = await read.run({ input_ids: i64(ids.input_ids), attention_mask: i64(ids.attention_mask) });
      const given: Record<string, any> = { ...last.maps, ...text, attention_mask: i64(ids.attention_mask), text_attention_mask: i64(ids.attention_mask) };
      const feeds: Record<string, any> = {};
      // the maker's names for the ins and outs vary a little: the ones that match by name first, then in order
      const spare = [...Object.values(last.maps), ...Object.values(text)];
      for (const n of join.inputNames) feeds[n] = given[n] ?? spare.shift();
      const out = await join.run(feeds), of = (r: RegExp) => out[join.outputNames.find((n: string) => r.test(n))!];
      const boxes = of(/box/), logits = of(/^pred_logits$|^(?!presence).*logits|scores/), there = of(/presence/);
      const yes = there ? sig(Number(there.data[0])) : 1, found: Thing[] = [];
      for (let i = 0; i < logits.data.length; i++) {
        const score = sig(Number(logits.data[i])) * yes;
        if (score < 0.5) continue;
        const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => Math.min(1, Math.max(0, Number(boxes.data[i * 4 + k]))));
        found.push({ name: what, score, box: [x0, y0, x1 - x0, y1 - y0] });
      }
      return found.sort((a, b) => b.score - a.score).slice(0, 20);
    },
    dispose: () => Promise.all([see.release(), read.release(), join.release()]),
  };
}
