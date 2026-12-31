#!/usr/bin/env node
/**
 * Download the speech models the desktop app ships with, into .cache/models, so listening
 * (Moonshine base for English, Whisper base for other languages), telling voices apart (WeSpeaker) and ADA's natural voice (Kokoro) work offline from the first
 * launch. The desktop bundler copies them in; the npm package never includes them.
 * The small language model behind her mind (BGE) comes along too.
 * Files already there at the right size are skipped.
 *
 *   node scripts/fetch-models.mjs [destination]
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? join(root, ".cache", "models"));

const MODELS = [
  {
    repo: "onnx-community/whisper-base",
    // the quantised encoder and decoder, which run well on any CPU
    want: (p) => /^[^/]+\.json$/.test(p) || p === "onnx/encoder_model_quantized.onnx" || p === "onnx/decoder_model_merged_quantized.onnx",
  },
  {
    // English listening: sized to what was said (no 30-second window), so it answers several times sooner
    repo: "onnx-community/moonshine-base-ONNX",
    want: (p) => /^[^/]+\.json$/.test(p) || p === "onnx/encoder_model_quantized.onnx" || p === "onnx/decoder_model_merged_quantized.onnx",
  },
  {
    // whose voice it is, for "only answer my voice": WeSpeaker ResNet34-LM, CC BY 4.0
    repo: "onnx-community/wespeaker-voxceleb-resnet34-LM",
    want: (p) => /^[^/]+\.json$/.test(p) || p === "onnx/model_quantized.onnx",
  },
  {
    repo: "onnx-community/Kokoro-82M-v1.0-ONNX",
    want: (p) => /^[^/]+\.json$/.test(p) || p === "onnx/model_quantized.onnx" || /^voices\/[ab][fm]_[a-z]+\.bin$/.test(p),
  },
  {
    // what is in a picture and where: RF-DETR Small, Apache-2.0
    repo: "onnx-community/rfdetr_small-ONNX",
    want: (p) => /^[^/]+\.json$/.test(p) || p === "onnx/model_quantized.onnx",
  },
  {
    // what a thing is called: the half of SigLIP 2 that sees, Apache-2.0 (the words are in web/public/eyes)
    repo: "onnx-community/siglip2-base-patch16-224-ONNX",
    want: (p) => p === "config.json" || p === "preprocessor_config.json" || p === "onnx/vision_model_q4.onnx",
  },
  {
    // what words mean, for her mind: BGE small, MIT
    repo: "Xenova/bge-small-en-v1.5",
    want: (p) => p === "config.json" || p === "tokenizer.json" || p === "onnx/model_quantized.onnx",
  },
];

const HF = "https://huggingface.co";

async function list(repo) {
  const r = await fetch(`${HF}/api/models/${repo}/tree/main?recursive=1`);
  if (!r.ok) throw new Error(`listing ${repo}: HTTP ${r.status}`);
  return (await r.json()).filter((x) => x.type === "file");
}

async function get(repo, path, size, tries = 4) {
  const dest = join(out, repo, path);
  if (existsSync(dest) && statSync(dest).size === size) return false;
  mkdirSync(dirname(dest), { recursive: true });
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${HF}/${repo}/resolve/main/${path}`);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(dest));
      if (statSync(dest).size !== size) throw new Error(`size ${statSync(dest).size}, expected ${size}`);
      return true;
    } catch (e) {
      if (i >= tries) throw new Error(`${repo}/${path}: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 1500 * i));
    }
  }
}

const manifest = { models: [], bytes: 0 };
for (const m of MODELS) {
  const files = (await list(m.repo)).filter((f) => m.want(f.path));
  if (!files.some((f) => f.path.endsWith(".onnx"))) throw new Error(`${m.repo}: no model file matched`);
  let fresh = 0;
  for (const f of files) if (await get(m.repo, f.path, f.size)) fresh++;
  const bytes = files.reduce((n, f) => n + f.size, 0);
  manifest.models.push({ repo: m.repo, files: files.map((f) => f.path), bytes });
  manifest.bytes += bytes;
  console.log(`${m.repo}: ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB (${fresh} downloaded)`);
}
// ADA's sight (hands, face, someone across the room): Google's MediaPipe models, Apache-2.0
const SIGHT = [
  ["gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task", "97952348cf6a6a4915c2ea1496b4b37ebabc50cbbf80571435643c455f2b0482"],
  ["face_landmarker/face_landmarker/float16/1/face_landmarker.task", "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"],
  ["pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"],
  // people, cars and animals in the cameras at home
  ["object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite", "0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb"],
];
const sum = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
for (const [path, want] of SIGHT) {
  const dest = join(out, "vision", path.split("/").pop());
  if (existsSync(dest) && sum(dest) === want) continue;
  mkdirSync(dirname(dest), { recursive: true });
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`https://storage.googleapis.com/mediapipe-models/${path}`);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(dest));
      if (sum(dest) !== want) throw new Error("the file isn't the one expected");
      break;
    } catch (e) {
      rmSync(dest, { force: true });
      if (i >= 4) throw new Error(`${path}: ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 1500 * i));
    }
  }
}
console.log("vision models ready");
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`speech models ready: ${(manifest.bytes / 1e6).toFixed(1)} MB in ${out}`);
