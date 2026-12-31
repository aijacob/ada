// Copies ADA's built server, web app and presets into desktop/bundle and installs
// only the runtime dependencies, so the installer stays small.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync, fork } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { packVoice } from "./voicepack.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const out = resolve(here, "..", "bundle");

if (!existsSync(join(root, "dist", "web", "index.html"))) {
  console.log("Building ADA first…");
  execSync("npm run build", { cwd: root, stdio: "inherit" });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// (the models have their own way in, below; while working on ADA they may be linked into dist)
for (const d of ["dist", "characters", "scenes", "skills"]) cpSync(join(root, d), join(out, d), { recursive: true, filter: (f) => f !== join(root, "dist", "web", "models") });
// the web build keeps its own copy of the model runtime (20 MB); the server answers for it with the one in ort/
for (const f of readdirSync(join(out, "dist", "web", "assets")).filter((f) => /^ort-wasm.*\.wasm$/.test(f))) {
  const one = join(out, "dist", "web", "ort", f.replace(/-[\w-]{8}\.wasm$/, ".wasm")), two = join(out, "dist", "web", "assets", f);
  if (existsSync(one) && readFileSync(one).equals(readFileSync(two))) rmSync(two);
}
// how she tells speech from other sounds
cpSync(join(root, "assets", "voice"), join(out, "assets", "voice"), { recursive: true });
// the speech models ship inside the app, so listening and the natural voice work offline at once
const models = join(root, ".cache", "models");
if (!existsSync(join(models, "manifest.json")) || !existsSync(join(models, "vision", "gesture_recognizer.task")) || !existsSync(join(models, "onnx-community", "wespeaker-voxceleb-resnet34-LM", "onnx", "model_quantized.onnx")) || !existsSync(join(models, "Xenova", "bge-small-en-v1.5", "onnx", "model_quantized.onnx")) || !existsSync(join(models, "vision", "efficientdet_lite0.tflite")) || !existsSync(join(models, "onnx-community", "rfdetr_small-ONNX", "config.json")) || !existsSync(join(models, "onnx-community", "siglip2-base-patch16-224-ONNX", "config.json"))) {
  console.log("Fetching the speech and vision models…");
  execSync(`node "${join(root, "scripts", "fetch-models.mjs")}"`, { cwd: root, stdio: "inherit" });
}
cpSync(models, join(out, "dist", "web", "models"), { recursive: true });
const voices = join(out, "dist", "web", "models", "onnx-community", "Kokoro-82M-v1.0-ONNX", "voices");
for (const f of readdirSync(voices).filter((f) => f.endsWith(".bin"))) {
  const b = readFileSync(join(voices, f));
  writeFileSync(join(voices, f.replace(/\.bin$/, ".v16")), packVoice(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  rmSync(join(voices, f));
}
if (!existsSync(join(out, "dist", "web", "ort", "ort-wasm-simd-threaded.jsep.wasm"))) throw new Error("the speech runtime (dist/web/ort) is missing; rebuild the web app");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(join(out, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, type: "module" }, null, 2));

// The installer leaves out node_modules folders, so the server and every library it uses are
// bundled into one file. Nothing has to be found on disk at run time.
const esbuild = createRequire(join(root, "package.json"))("esbuild");
const pack = (from, to) => esbuild.build({
  entryPoints: [join(root, "dist", "server", from)],
  outfile: join(out, "dist", "server", to),
  allowOverwrite: true,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  // ws runs without these optional speed-ups
  external: ["bufferutil", "utf-8-validate"],
  // the CommonJS libraries inside expect require()
  banner: { js: 'import { createRequire as __adaRequire } from "node:module"; const require = __adaRequire(import.meta.url);' },
  logLevel: "warning",
});
await pack("server.js", "server.js");
// her ears and her mind run beside her, each in a process of its own, so she never stutters while they work
await pack(join("voice", "ears-worker.js"), "ears-worker.js");
await pack(join("mind", "worker.js"), "mind-worker.js");
await pack(join("voice", "lively-worker.js"), "lively-worker.js");
// the living voice's graphs came along with assets/voice; its model is fetched when somebody asks for it

/* The native library behind her hearing (sherpa-onnx, Apache-2.0). On a Mac both kinds are needed: one
   installer is built for Apple silicon and one for Intel, on the same machine. */
const native = join(out, "native"), sherpa = join(root, "node_modules", "sherpa-onnx-node");
if (existsSync(sherpa)) {
  cpSync(sherpa, join(native, "sherpa-onnx-node"), { recursive: true });
  const { version, optionalDependencies: kinds } = JSON.parse(readFileSync(join(sherpa, "package.json"), "utf8"));
  const os = process.platform === "win32" ? "win" : process.platform;
  for (const kind of os === "darwin" ? ["darwin-arm64", "darwin-x64"] : [`${os}-${process.arch}`]) {
    const name = `sherpa-onnx-${kind}`, here = join(root, "node_modules", name);
    if (existsSync(here)) cpSync(here, join(native, name), { recursive: true });
    else {
      const tmp = mkdtempSync(join(tmpdir(), "ada-"));
      execSync(`npm pack ${name}@${kinds?.[name] ?? version}`, { cwd: tmp, stdio: ["ignore", "ignore", "inherit"] });
      execSync(`tar -xzf ${readdirSync(tmp).find((f) => f.endsWith(".tgz"))}`, { cwd: tmp });
      cpSync(join(tmp, "package"), join(native, name), { recursive: true });
      rmSync(tmp, { recursive: true, force: true });
    }
  }
} else console.warn("sherpa-onnx-node isn't installed: this build hears with the smaller models only");

/* What runs the living voice (ONNX Runtime, MIT): only the part for this system, and only what works on the processor.
   There is none for Intel Macs; there the natural voice stays. */
const ortFrom = join(root, "node_modules", "onnxruntime-node"), ortBin = join(ortFrom, "bin", "napi-v6", process.platform);
if (existsSync(ortBin)) {
  const ortTo = join(native, "ort");
  await esbuild.build({
    entryPoints: [join(ortFrom, "dist", "index.js")],
    outfile: join(ortTo, "ort.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    logLevel: "warning",
    banner: { js: "const __adaNative = require;" },
    // the library itself is found beside this file when it runs, not packed into it
    plugins: [{ name: "native", setup: (b) => b.onLoad({ filter: /onnxruntime-node[\\/]dist[\\/]binding\.js$/ }, ({ path }) => ({ loader: "js", contents: readFileSync(path, "utf8").replace(/require\(`\.\.\/bin/, "__adaNative(`./bin") })) }],
  });
  for (const arch of readdirSync(ortBin)) {
    if (process.platform !== "darwin" && arch !== process.arch) continue;
    // (the graphics and shader libraries beside it are for other ways of running)
    cpSync(join(ortBin, arch), join(ortTo, "bin", "napi-v6", process.platform, arch), { recursive: true, filter: (f) => !/DirectML|dxcompiler|dxil|cuda|tensorrt|libonnxruntime\.\d+\.\d+\.\d+\.dylib$/i.test(f) });
  }
  if (/\.\.\/bin/.test(readFileSync(join(ortTo, "ort.cjs"), "utf8"))) throw new Error("the voice library still looks for its old place");
} else console.warn("onnxruntime-node isn't installed: this build has no living voice");

// prove it: load the bundled server from a folder with no node_modules anywhere above it
const probe = execSync(`node --input-type=module -e "import(process.argv[1]).then(m => console.log(typeof m.startServer))" "${pathToFileURL(join(out, "dist", "server", "server.js")).href}"`, { cwd: out }).toString().trim();
if (probe !== "function") throw new Error(`the bundled server didn't load (${probe})`);
// and the two beside it: her mind must wake with what is in the bundle, and the ears find their library
await new Promise((ok, no) => {
  const c = fork(join(out, "dist", "server", "mind-worker.js"), [], { cwd: out, serialization: "advanced" }), late = setTimeout(() => (c.kill(), no(new Error("her mind didn't wake"))), 60_000);
  c.on("message", (m) => (m.is === "open" || m.is === "failed") && (clearTimeout(late), c.kill(), m.is === "open" ? ok() : no(new Error(`her mind didn't wake: ${m.error}`))));
  c.send({ do: "open", model: join(out, "dist", "web", "models", "Xenova", "bge-small-en-v1.5"), runtime: join(out, "dist", "server", "mind", "ort"), threads: 1 });
});
if (existsSync(native)) {
  const heard = execSync(`node -e "console.log(typeof require(process.argv[1]).OfflineRecognizer)" "${join(native, "sherpa-onnx-node", "sherpa-onnx.js")}"`, { cwd: out }).toString().trim();
  if (heard !== "function") throw new Error("the hearing library didn't load");
}
if (existsSync(join(native, "ort"))) {
  const runs = execSync(`node -e "console.log(typeof require(process.argv[1]).InferenceSession.create)" "${join(native, "ort", "ort.cjs")}"`, { cwd: out }).toString().trim();
  if (runs !== "function") throw new Error("the living voice's library didn't load");
}
console.log(`Bundle ready in ${out}`);
