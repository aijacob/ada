// The part that runs ADA's language model (ONNX Runtime, MIT) goes beside the server, so she needs nothing
// else installed: one small file of code and the engine itself.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "onnxruntime-web", "dist"), to = join(root, "dist", "server", "mind", "ort");
if (!existsSync(join(from, "ort.wasm.bundle.min.mjs"))) throw new Error("onnxruntime-web is missing: run npm install");
mkdirSync(to, { recursive: true });
copyFileSync(join(from, "ort.wasm.bundle.min.mjs"), join(to, "ort.mjs"));
copyFileSync(join(from, "ort-wasm-simd-threaded.wasm"), join(to, "ort.wasm"));
// the engine looks for this one by its own name
copyFileSync(join(from, "ort-wasm-simd-threaded.mjs"), join(to, "ort-wasm-simd-threaded.mjs"));
