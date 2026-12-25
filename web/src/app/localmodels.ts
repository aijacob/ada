/**
 * The desktop app ships its speech models inside the installer (under /models), so listening
 * and ADA's natural voice work offline from the first launch. The model libraries ask Hugging
 * Face for their files; this answers those requests from the local copy when there is one,
 * and only goes online for a file that wasn't shipped.
 */

const HF = /^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/[^/]+\/([^?#]+)/;

let local: Promise<boolean> | null = null;

/** True when this ADA has the speech models built in. */
export function localModels(): Promise<boolean> {
  local ??= fetch("/models/manifest.json", { cache: "no-store" })
    .then((r) => r.ok && (r.headers.get("content-type") ?? "").includes("json"))
    .catch(() => false);
  return local;
}

/** Answer model downloads from the built-in copy (in the page or in a worker). */
export function preferLocalModels(scope: any = globalThis) {
  if (scope.__adaLocalModels) return;
  scope.__adaLocalModels = true;
  const original = scope.fetch.bind(scope);
  scope.fetch = async (input: any, init?: any) => {
    const url: string | undefined = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
    const m = url ? HF.exec(url) : null;
    if (m && (await localModels())) {
      try {
        const r = await original(`/models/${m[1]}/${m[2]}`, init);
        if (r.ok) return r;
      } catch {
        /* fall back to the internet */
      }
    }
    return original(input, init);
  };
}

/** Point the model runtime at the files ADA ships (no code from a CDN). */
export async function setupRuntime(env: any) {
  try {
    env.backends.onnx.wasm.wasmPaths = "/ort/";
    // threads only work when the page is cross-origin isolated; ADA's own server sets that up
    // hearing and her voice each get two threads, three on a big computer (12+ threads). They seldom
    // run at once. (Half the computer each used every core of a 4-core PC; one thread made her
    // voice take minutes.)
    env.backends.onnx.wasm.numThreads = (globalThis as any).crossOriginIsolated ? Math.max(1, Math.min((navigator.hardwareConcurrency || 2) >= 12 ? 3 : 2, (navigator.hardwareConcurrency || 2) - 1)) : 1;
  } catch {
    /* older runtime */
  }
  env.allowLocalModels = false;
  // the built-in copy is already on disk: no need to keep a second one in the browser cache
  if (await localModels()) env.useBrowserCache = false;
}

/** 24 kHz voice audio to the 16 kHz the recogniser wants. */
export function resample(pcm: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return pcm;
  const out = new Float32Array(Math.floor((pcm.length * to) / from));
  const step = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * step;
    const j = Math.floor(x);
    const f = x - j;
    out[i] = (pcm[j] ?? 0) * (1 - f) + (pcm[j + 1] ?? pcm[j] ?? 0) * f;
  }
  return out;
}

/**
 * Cut the quiet before and after the voice, keeping a little either side. Moonshine reads every
 * sample it's given, so silence costs time, and a long silent stretch can make it stop early.
 */
export function trimSilence(pcm: Float32Array, rate = 16000): Float32Array {
  const win = Math.round(rate * 0.02);
  const n = Math.floor(pcm.length / win);
  if (n < 3) return pcm;
  const level = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * win; j < (i + 1) * win; j++) s += pcm[j] * pcm[j];
    level[i] = Math.sqrt(s / win);
    if (level[i] > peak) peak = level[i];
  }
  // the quietest tenth of the clip is the room; speech is well above it and within reach of the peak
  const sorted = Array.from(level).sort((a, b) => a - b);
  const room = sorted[Math.floor(n * 0.1)];
  const line = Math.max(room * 3, peak * 0.06);
  let a = 0;
  while (a < n && level[a] < line) a++;
  let b = n - 1;
  while (b > a && level[b] < line) b--;
  if (a >= b) return pcm;
  const from = Math.max(0, (a - 10) * win); // 0.2 s before
  const to = Math.min(pcm.length, (b + 18) * win); // 0.36 s after
  return pcm.subarray(from, to);
}
