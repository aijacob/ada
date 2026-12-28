/// <reference lib="webworker" />
/**
 * ADA's hearing, in a worker so her window stays smooth while she listens.
 *
 * English: Moonshine base. It reads only as much audio as was spoken (Whisper always reads a
 * 30-second window), so a short command is understood in a fraction of the time, and it is the
 * more accurate of the two on short commands.
 * Other languages: Whisper base, which knows many.
 *
 * If Moonshine hears nothing in a clip that clearly had speech in it, Whisper gets a try.
 *
 * Whose voice: WeSpeaker ResNet34 (7 MB) turns a clip into the numbers src/voice/whose.ts compares.
 */
import { preferLocalModels, setupRuntime, trimSilence as trim } from "./localmodels";

const MOONSHINE = "onnx-community/moonshine-base-ONNX";
const WHISPER = "onnx-community/whisper-base";
const VOICES = "onnx-community/wespeaker-voxceleb-resnet34-LM";

preferLocalModels(self);

let tf: any = null;
const loaded = new Map<string, Promise<any>>();

function load(id: string): Promise<any> {
  let p = loaded.get(id);
  if (!p) {
    p = (async () => {
      tf ??= await import("@huggingface/transformers");
      await setupRuntime(tf.env);
      return tf.pipeline("automatic-speech-recognition", id, { device: "wasm", dtype: "q8" });
    })();
    p.catch(() => loaded.delete(id));
    loaded.set(id, p);
  }
  return p;
}

let voices: Promise<{ fe: any; model: any }> | null = null;
function loadVoices() {
  voices ??= (async () => {
    tf ??= await import("@huggingface/transformers");
    await setupRuntime(tf.env);
    const [fe, model] = await Promise.all([tf.AutoFeatureExtractor.from_pretrained(VOICES), tf.AutoModel.from_pretrained(VOICES, { device: "wasm", dtype: "q8" })]);
    return { fe, model };
  })();
  voices.catch(() => (voices = null));
  return voices;
}

/** A clip as the numbers that describe who is speaking. */
async function voiceOf(pcm: Float32Array): Promise<number[]> {
  const { fe, model } = await loadVoices();
  // ten seconds say as much about a voice as a minute does
  const out = await model(await fe(trim(pcm).slice(0, 160000)));
  const first = out.last_hidden_state ?? out.embeddings ?? Object.values(out)[0];
  return Array.from(first.data as Float32Array);
}

async function hear(pcm: Float32Array, language: string): Promise<{ text: string; model: string }> {
  const english = !language || /^en/i.test(language);
  if (english) {
    const asr = await load(MOONSHINE);
    const clip = trim(pcm);
    const out = await asr(clip, { max_new_tokens: Math.ceil((clip.length / 16000) * 7) + 8 });
    const text = String(out?.text ?? "").trim();
    // Moonshine came back empty from a clip with real speech: Whisper gets a try
    if (text || clip.length < 16000 * 0.5) return { text, model: "moonshine" };
  }
  const asr = await load(WHISPER);
  // a cap on words, so noise can't make it repeat itself for ten seconds
  const out = await asr(pcm, { language: english ? "english" : language, task: "transcribe", max_new_tokens: Math.min(220, Math.ceil((pcm.length / 16000) * 6) + 12) });
  return { text: String(out?.text ?? "").trim(), model: "whisper" };
}

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data;
  if (m.type === "warm") {
    const english = !m.language || /^en/i.test(m.language);
    try {
      await load(english ? MOONSHINE : WHISPER);
      postMessage({ type: "warm", ok: true });
    } catch (e) {
      postMessage({ type: "warm", ok: false, error: String((e as Error)?.message ?? e) });
    }
    return;
  }
  if (m.type === "voice") {
    try {
      postMessage({ type: "heard", id: m.id, voice: await voiceOf(m.pcm) });
    } catch (e) {
      postMessage({ type: "heard", id: m.id, error: String((e as Error)?.message ?? e) });
    }
    return;
  }
  if (m.type === "hear") {
    const t0 = performance.now();
    try {
      const r = await hear(m.pcm, m.language);
      postMessage({ type: "heard", id: m.id, text: r.text, model: r.model, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      postMessage({ type: "heard", id: m.id, error: String((e as Error)?.message ?? e) });
    }
  }
};
