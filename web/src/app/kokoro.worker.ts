/// <reference lib="webworker" />
/**
 * Kokoro, a small open text-to-speech model (Apache-2.0), running in a worker so the
 * figures keep animating while it speaks. Weights download once from Hugging Face and
 * are cached by the browser.
 */
import { localModels, preferLocalModels, setupRuntime } from "./localmodels";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

let tts: any = null;
let loading: Promise<void> | null = null;

// the desktop app ships the voice model; answer its downloads from there
preferLocalModels(self);

async function load(device: "webgpu" | "wasm") {
  const [{ KokoroTTS }, tf] = await Promise.all([import("kokoro-js"), import("@huggingface/transformers")]);
  await setupRuntime(tf.env);
  tts = await KokoroTTS.from_pretrained(MODEL, { dtype: device === "webgpu" ? "fp32" : "q8", device });
}

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data;
  if (m.type === "load") {
    loading ??= (async () => {
      // the shipped model is the small one, which runs on the CPU; WebGPU only for a downloaded full model
      const gpu = !(await localModels()) && m.device !== "wasm" && "gpu" in navigator && !!(await (navigator as any).gpu.requestAdapter().catch(() => null));
      try {
        await load(gpu ? "webgpu" : "wasm");
      } catch (e) {
        if (!gpu) throw e;
        await load("wasm");
      }
    })();
    try {
      await loading;
      postMessage({ type: "ready" });
    } catch (e) {
      loading = null;
      postMessage({ type: "failed", error: String((e as Error)?.message ?? e) });
    }
    return;
  }
  if (m.type === "speak") {
    try {
      if (!tts) throw new Error("not loaded");
      const audio = await tts.generate(m.text, { voice: m.voice, speed: m.speed });
      const pcm: Float32Array = audio.audio;
      postMessage({ type: "audio", id: m.id, pcm, rate: audio.sampling_rate }, [pcm.buffer]);
    } catch (e) {
      postMessage({ type: "audio", id: m.id, error: String((e as Error)?.message ?? e) });
    }
  }
};
