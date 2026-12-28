// Copies ADA's built server, web app and presets into desktop/bundle and installs
// only the runtime dependencies, so the installer stays small.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const out = resolve(here, "..", "bundle");

if (!existsSync(join(root, "dist", "web", "index.html"))) {
  console.log("Building ADA first…");
  execSync("npm run build", { cwd: root, stdio: "inherit" });
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const d of ["dist", "characters", "scenes", "skills"]) cpSync(join(root, d), join(out, d), { recursive: true });
// the speech models ship inside the app, so listening and the natural voice work offline at once
const models = join(root, ".cache", "models");
if (!existsSync(join(models, "manifest.json")) || !existsSync(join(models, "vision", "gesture_recognizer.task")) || !existsSync(join(models, "onnx-community", "wespeaker-voxceleb-resnet34-LM", "onnx", "model_quantized.onnx"))) {
  console.log("Fetching the speech and vision models…");
  execSync(`node "${join(root, "scripts", "fetch-models.mjs")}"`, { cwd: root, stdio: "inherit" });
}
cpSync(models, join(out, "dist", "web", "models"), { recursive: true });
if (!existsSync(join(out, "dist", "web", "ort", "ort-wasm-simd-threaded.jsep.wasm"))) throw new Error("the speech runtime (dist/web/ort) is missing; rebuild the web app");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
writeFileSync(join(out, "package.json"), JSON.stringify({ name: pkg.name, version: pkg.version, type: "module" }, null, 2));

// The installer leaves out node_modules folders, so the server and every library it uses are
// bundled into one file. Nothing has to be found on disk at run time.
const esbuild = createRequire(join(root, "package.json"))("esbuild");
await esbuild.build({
  entryPoints: [join(root, "dist", "server", "server.js")],
  outfile: join(out, "dist", "server", "server.js"),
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

// prove it: load the bundled server from a folder with no node_modules anywhere above it
const probe = execSync(`node --input-type=module -e "import(process.argv[1]).then(m => console.log(typeof m.startServer))" "${pathToFileURL(join(out, "dist", "server", "server.js")).href}"`, { cwd: out }).toString().trim();
if (probe !== "function") throw new Error(`the bundled server didn't load (${probe})`);
console.log(`Bundle ready in ${out}`);
