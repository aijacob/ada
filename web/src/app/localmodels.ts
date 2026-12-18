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
    // hearing and her voice each get a quarter of the computer (one to three threads): quick, and with
    // both busy at once half the computer is still free. (Half each used every core on a 4-core PC.)
    env.backends.onnx.wasm.numThreads = (globalThis as any).crossOriginIsolated ? Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 4))) : 1;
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
