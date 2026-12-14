/**
 * Local embedder: a hashed bag of stemmed words, word pairs and character
 * trigrams, projected into a fixed-size signed vector. No model, no network,
 * deterministic, and good enough to match "my sister lives in Kochi" with
 * "where does my sister live". Provider embeddings replace it when configured.
 */
export const LOCAL_DIM = 384;
export const LOCAL_EMBEDDER = `local-hash-${LOCAL_DIM}-v2`;

const STOP = new Set(
  "a an the and or but if then so of to in on at for with from by as is are was were be been being am do does did have has had i me my mine you your yours we our us they them their he him his she her it its this that these those there here what which who whom whose when where why how can could should would will shall may might must not no yes just very really too also about into over under again more most some any each all both few other such only own same than up down out off now ok okay please user users s t".split(
    " ",
  ),
);

export function stem(w: string): string {
  if (w.length <= 3) return w;
  if (/ies$|ied$/.test(w)) return w.slice(0, -3) + "y";
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w)) return w.slice(0, -1);
  if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3).replace(/(.)\1$/, "$1");
  if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2).replace(/(.)\1$/, "$1");
  if (w.length > 5 && /ly$/.test(w)) return w.slice(0, -2);
  return w;
}

export function tokens(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem);
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function add(vec: Float64Array, feature: string, weight: number) {
  const h = fnv1a(feature);
  vec[h % LOCAL_DIM] += (h & 0x80000000 ? -1 : 1) * weight;
}

export function localEmbed(text: string): number[] {
  const vec = new Float64Array(LOCAL_DIM);
  const ws = tokens(text);
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    add(vec, "w:" + w, 1);
    if (i + 1 < ws.length) add(vec, "b:" + w + "_" + ws[i + 1], 0.6);
    const padded = `^${w}$`;
    for (let j = 0; j + 3 <= padded.length; j++) add(vec, "c:" + padded.slice(j, j + 3), 0.25);
  }
  return normalize(Array.from(vec));
}

export function normalize(v: number[]): number[] {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => Math.round((x / n) * 1e5) / 1e5);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}
