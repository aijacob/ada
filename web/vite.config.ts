import { defineConfig, type Plugin } from "vite";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

/** Ship the speech model runtime with the app instead of fetching it from a CDN at first use. */
function modelRuntime(): Plugin {
  const from = resolve(__dirname, "../node_modules/@huggingface/transformers/dist");
  const to = resolve(__dirname, "../dist/web/ort");
  return {
    name: "ada-model-runtime",
    apply: "build",
    closeBundle() {
      mkdirSync(to, { recursive: true });
      for (const f of ["ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]) {
        if (!existsSync(resolve(from, f))) throw new Error(`missing ${f}: run npm install`);
        copyFileSync(resolve(from, f), resolve(to, f));
      }
    },
  };
}

export default defineConfig({
  root: resolve(__dirname),
  publicDir: resolve(__dirname, "public"),
  plugins: [modelRuntime()],
  build: {
    outDir: resolve(__dirname, "../dist/web"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 4000,
  },
  // the voice worker loads its model library on demand, which needs module workers
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@huggingface/transformers", "kokoro-js"] },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:4317",
      "/ws": { target: "ws://127.0.0.1:4317", ws: true },
    },
  },
});
