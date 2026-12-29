/**
 * "Here is a model I got from Hugging Face": which of the many formats it is in, and whether ADA can
 * run it on this computer. Two kinds can: GGUF files with a vision part (run by Ollama, which ADA sets
 * up anyway) and ONNX files made for Transformers.js (run in ADA's own window). For anything else she
 * looks for the same model in one of those forms.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export type OnnxTask = "image-classification" | "object-detection" | "image-segmentation" | "image-to-text" | "florence" | "sam3";
export type Found =
  | { ok: true; how: "ollama"; id: string; tag: string; name: string; bytes: number; license: string }
  | { ok: true; how: "gguf"; name: string; files: string[]; bytes: number; license: string }
  | { ok: true; how: "onnx"; id: string; name: string; task: OnnxTask; files: { path: string; size: number }[]; dtype: string; bytes: number; license: string; from?: string }
  | { ok: false; name: string; why: string; instead?: { id: string; what: string; downloads: number }[] };

const HF = "https://huggingface.co";
const NAME = /^[\w.-]{1,96}\/[\w.-]{1,96}$/;

/** "https://huggingface.co/user/model/tree/main", "user/model", "hf.co/user/model:Q4_K_M" or a folder. */
export function parseSource(text: string): { id: string; quant?: string } | { path: string } | null {
  const s = text.trim().replace(/^["'“]|["'”]$/g, "");
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:huggingface\.co|hf\.co)\/(?:models\/)?([\w.-]+\/[\w.-]+?)(?::([\w.-]+))?(?:\/.*)?(?:[?#].*)?$/i.exec(s) ?? /^(?:ollama (?:run|pull) )?(?:hf\.co\/)?([\w.-]+\/[\w.-]+?)(?::([\w.-]+))?$/.exec(s);
  if (/^(?:[a-z]:[\\/]|\\\\|\/|~[\\/])/i.test(s)) return { path: s.replace(/^~(?=[\\/])/, homedir()) };
  return m && NAME.test(m[1]) && !/^(?:datasets|spaces|docs|papers|blog)\//.test(m[1]) ? { id: m[1], quant: m[2] } : null;
}

interface HubFile { rfilename: string; size?: number }
interface HubModel {
  id: string;
  pipeline_tag?: string;
  tags?: string[];
  gated?: boolean | string;
  downloads?: number;
  siblings?: HubFile[];
  config?: { model_type?: string; architectures?: string[] };
  gguf?: { architecture?: string };
  cardData?: { license?: string; license_name?: string; base_model?: string | string[] };
}
const licenseOf = (m: HubModel) => m.cardData?.license_name || (m.cardData?.license && m.cardData.license !== "other" ? m.cardData.license : "") || (m.tags ?? []).find((t) => t.startsWith("license:"))?.slice(8) || "not stated";

/** Which way to run an ONNX model, going by its files and what its maker says it does. */
export function taskOf(files: string[], pipeline = "", type = ""): OnnxTask | null {
  const has = (r: RegExp) => files.some((f) => r.test(f));
  if (has(/prompt_decoder[\w]*\.onnx$/) && has(/text_encoder[\w]*\.onnx$/) && has(/vision_encoder[\w]*\.onnx$/)) return "sam3";
  if (/florence/i.test(type) || (has(/embed_tokens/) && has(/encoder_model/) && has(/vision_encoder/) && has(/decoder_model_merged/) && /florence/i.test(files.join()))) return "florence";
  if (["image-classification", "object-detection", "image-segmentation"].includes(pipeline)) return pipeline as OnnxTask;
  if (pipeline === "image-to-text" || pipeline === "image-text-to-text") return has(/encoder_model/) && has(/decoder_model_merged/) && !has(/embed_tokens/) ? "image-to-text" : null;
  if (/detr|yolos|dfine|d_fine|rf_detr|rt_detr/i.test(type)) return "object-detection";
  if (/^(?:vit|resnet|convnext|swin|mobilenet|efficientnet|deit|beit|dinov)/i.test(type)) return "image-classification";
  return null;
}

/** The smallest form of the model that still answers well, and the files that go with it. */
export function pickOnnx(files: { path: string; size: number }[], task: OnnxTask): { files: { path: string; size: number }[]; dtype: string } | null {
  const onnx = files.filter((f) => /\.onnx(?:_data(?:_\d+)?)?$/.test(f.path));
  const small = files.filter((f) => /^[^/]+\.(?:json|txt|model)$/.test(f.path) && f.size < 60e6);
  const parts = task === "florence" ? ["vision_encoder", "embed_tokens", "encoder_model", "decoder_model_merged"] : task === "sam3" ? ["vision_encoder", "text_encoder", "prompt_decoder"] : task === "image-to-text" ? ["encoder_model", "decoder_model_merged"] : ["model"];
  // 8-bit is quickest on a processor, 4-bit next; whole numbers of 32 bits always work
  const forms: [string, string][] = task === "sam3" ? [["_q4", "q4"], ["", "fp32"]] : [["_quantized", "q8"], ["_int8", "int8"], ["_uint8", "uint8"], ["_q4", "q4"], ["", "fp32"]];
  for (const [end, dtype] of forms) {
    const want = parts.map((p) => onnx.filter((f) => new RegExp(`(?:^|/)${p}${end}\\.onnx(?:_data(?:_\\d+)?)?$`).test(f.path)));
    if (want.every((w) => w.some((f) => f.path.endsWith(".onnx")))) return { files: [...small, ...want.flat()], dtype };
  }
  return null;
}

const get = async (path: string): Promise<any> => {
  const r = await fetch(`${HF}/api/models${path}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "ADA (github.com/aijacob/ada)" } });
  if (r.status === 401 || r.status === 404) throw new Error("not there");
  if (!r.ok) throw new Error(`Hugging Face answered ${r.status}`);
  return r.json();
};

const isSight = (m: HubModel) => /image|vision|object|segment|mask|visual|depth|any-to-any/i.test(`${m.pipeline_tag ?? ""} ${(m.tags ?? []).join(" ")}`);
const QUANTS = ["Q4_K_M", "UD-Q4_K_XL", "Q4_K_S", "Q4_0", "Q5_K_M", "Q8_0", "Q6_K", "F16", "BF16"];

export async function findModel(text: string): Promise<Found> {
  const src = parseSource(text);
  if (!src) return { ok: false, name: text.slice(0, 80), why: "That isn't a Hugging Face link or a folder on this computer. A link looks like huggingface.co/someone/model." };
  if ("path" in src) return fromFolder(src.path);
  let m: HubModel, files: { path: string; size: number }[];
  try {
    [m, files] = await Promise.all([
      get(`/${src.id}`) as Promise<HubModel>,
      get(`/${src.id}/tree/main?recursive=1`).then((l: any[]) => l.filter((f) => f.type === "file").map((f) => ({ path: String(f.path), size: Number(f.size) || 0 }))),
    ]);
  } catch (e) {
    return { ok: false, name: src.id, why: /not there/.test((e as Error).message) ? "I can't find that model on Hugging Face, or it is private." : `I couldn't reach Hugging Face: ${(e as Error).message}.` };
  }
  const license = licenseOf(m), gguf = files.filter((f) => /\.gguf$/i.test(f.path)), eye = gguf.filter((f) => /mmproj/i.test(f.path)), name = m.id;
  if (gguf.length) {
    if (!eye.length) return { ok: false, name, why: "This one works with words only: it has no part that can see. You can still use it as a brain (Settings › Brains).", instead: await sameModel(m) };
    const whole = gguf.filter((f) => !/mmproj/i.test(f.path) && !/-\d{5}-of-\d{5}/.test(f.path));
    if (!whole.length) return { ok: false, name, why: "Its files come in several parts, which Ollama can't take from Hugging Face yet." };
    const tagOf = (p: string) => (/[-._]((?:UD-)?(?:IQ|Q)\d[\w]*|BF16|F16|F32)\.gguf$/i.exec(p)?.[1] ?? "").toUpperCase();
    const by = new Map(whole.map((f) => [tagOf(f.path), f]));
    const tag = src.quant?.toUpperCase() && by.has(src.quant.toUpperCase()) ? src.quant.toUpperCase() : (QUANTS.find((q) => by.has(q)) ?? [...by.keys()][0]);
    return { ok: true, how: "ollama", id: m.id, tag, name, bytes: by.get(tag)!.size + Math.min(...eye.map((f) => f.size)), license };
  }
  const task = taskOf(files.map((f) => f.path), m.pipeline_tag, m.config?.model_type), pick = task && pickOnnx(files, task);
  if (task && pick) {
    if (m.gated) return { ok: false, name, why: "Its maker wants you to accept their terms on Hugging Face first. Do that, download it there, and give me the folder." };
    return { ok: true, how: "onnx", id: m.id, name, task, ...pick, bytes: pick.files.reduce((n, f) => n + f.size, 0), license };
  }
  const instead = await sameModel(m);
  const python = files.some((f) => /\.(?:pt|pth|bin|safetensors|ckpt)$/i.test(f.path));
  return { ok: false, name, instead, why: !isSight(m) && !task ? "I don't think this one looks at pictures." : python ? "This copy is made for Python and a graphics card, so it can't run inside ADA." : "I don't know this format." };
}

/** The same model as somebody has packed it for Ollama or for the browser. */
async function sameModel(m: HubModel): Promise<{ id: string; what: string; downloads: number }[]> {
  const base = m.cardData?.base_model, roots = [...new Set([m.id, ...(Array.isArray(base) ? base : base ? [base] : [])])].slice(0, 2);
  const word = m.id.split("/")[1].toLowerCase().replace(/[-_.]?(?:gguf|onnx|mlx|bf16|fp16|instruct)$/g, "");
  const asks = [...roots.flatMap((r) => [`?filter=base_model:quantized:${encodeURIComponent(r)}&sort=downloads&limit=20&full=true`, `?filter=base_model:${encodeURIComponent(r)}&sort=downloads&limit=20&full=true`]), `?search=${encodeURIComponent(`${/sam-?3/.test(word) ? "sam3-text" : word} onnx`)}&sort=downloads&limit=10&full=true`];
  const all = (await Promise.all(asks.map((a) => get(a).catch(() => [])))).flat() as HubModel[];
  const out = new Map<string, { id: string; what: string; downloads: number }>();
  for (const x of all) {
    // the model as its maker meant it, not somebody's changed copy
    if (x.gated || x.id === m.id || out.has(x.id) || /uncensor|abliterat|heretic|aggressive|roleplay|\bnsfw\b/i.test(x.id)) continue;
    if (!x.id.toLowerCase().split("/")[1].replace(/[-_.]/g, "").includes(word.replace(/[-_.]/g, "").slice(0, 14)) && !/sam-?3/.test(word)) continue;
    const f = (x.siblings ?? []).map((s) => s.rfilename), task = f.some((p) => p.endsWith(".onnx")) ? taskOf(f, x.pipeline_tag, x.config?.model_type) : null;
    const what = f.some((p) => /mmproj.*\.gguf$/i.test(p)) ? "for Ollama" : task && pickOnnx(f.map((path) => ({ path, size: 1 })), task) ? "for ADA's window" : "";
    if (what) out.set(x.id, { id: x.id, what, downloads: x.downloads ?? 0 });
  }
  // the maker's own first, then the people who pack models for everyone
  const rank = (id: string) => (roots.some((r) => r.split("/")[0] === id.split("/")[0]) ? 0 : /^(?:unsloth|ggml-org|onnx-community|Xenova|bartowski|lmstudio-community)\//.test(id) ? 1 : 2);
  return [...out.values()].sort((a, b) => rank(a.id) - rank(b.id) || b.downloads - a.downloads).slice(0, 3);
}

/** A model that is already on this computer. */
export function fromFolder(path: string): Found {
  const name = basename(path) || path;
  if (!existsSync(path)) return { ok: false, name, why: "I can't find that folder." };
  const dir = statSync(path).isDirectory() ? path : join(path, "..");
  const list = (d: string, pre = "", deep = 0): { path: string; size: number }[] =>
    readdirSync(d, { withFileTypes: true }).slice(0, 400).flatMap((f) => (f.isDirectory() ? (deep < 2 ? list(join(d, f.name), `${pre}${f.name}/`, deep + 1) : []) : f.isFile() ? [{ path: pre + f.name, size: statSync(join(d, f.name)).size }] : []));
  let files: { path: string; size: number }[];
  try {
    files = list(dir);
  } catch (e) {
    return { ok: false, name, why: `I couldn't open that folder: ${(e as Error).message}.` };
  }
  const gguf = files.filter((f) => /\.gguf$/i.test(f.path)), eye = gguf.filter((f) => /mmproj/i.test(f.path)), body = gguf.filter((f) => !/mmproj/i.test(f.path));
  if (body.length) {
    const one = statSync(path).isDirectory() ? body.sort((a, b) => a.size - b.size)[0] : (body.find((f) => f.path === name) ?? body[0]);
    if (!eye.length) return { ok: false, name, why: "There is a GGUF file here, but not its second half that sees: a file with “mmproj” in its name, from the same Hugging Face page. Put it in the same folder." };
    return { ok: true, how: "gguf", name: one.path.replace(/\.gguf$/i, ""), files: [join(dir, one.path), join(dir, eye[0].path)], bytes: one.size + eye[0].size, license: "see where you got it" };
  }
  let type = "";
  try {
    type = JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).model_type ?? "";
  } catch {
    /* no config: the files' names have to do */
  }
  const task = taskOf(files.map((f) => f.path), "", type), pick = task && pickOnnx(files, task);
  if (task && pick) return { ok: true, how: "onnx", id: `mine/${name.replace(/[^\w.-]/g, "-").slice(0, 60)}`, name, task, ...pick, bytes: pick.files.reduce((n, f) => n + f.size, 0), license: "see where you got it", from: dir };
  if (files.some((f) => /\.(?:pt|pth|safetensors|bin|ckpt)$/i.test(f.path)))
    return { ok: false, name, why: /sam3/i.test(`${name} ${files.map((f) => f.path).join()}`) ? "This is SAM 3 in its Python form, which needs an NVIDIA card. The same family in a form that runs here is one click away." : "This copy is made for Python and a graphics card, so it can't run inside ADA. Look for the same model with GGUF or ONNX in its name.", instead: /sam3/i.test(`${name} ${files.map((f) => f.path).join()}`) ? [{ id: "ai-babai/sam3-text-onnx", what: "for ADA's window", downloads: 0 }] : undefined };
  return { ok: false, name, why: "There is no model in that folder that I know how to run (I look for .gguf or .onnx files)." };
}
export const HUB = HF;
