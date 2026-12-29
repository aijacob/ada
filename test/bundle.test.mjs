// What the desktop app leaves out must still be answered for.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { startServer } from "../dist/server/server.js";
import { packVoice } from "../desktop/scripts/voicepack.mjs";

test("the model runtime is carried once: the web build's own name for it still finds it", async () => {
  const root = mkdtempSync(join(tmpdir(), "ada-bundle-"));
  mkdirSync(join(root, "dist", "web", "assets"), { recursive: true });
  mkdirSync(join(root, "dist", "web", "ort"), { recursive: true });
  writeFileSync(join(root, "dist", "web", "index.html"), "<p>page</p>");
  writeFileSync(join(root, "dist", "web", "ort", "ort-wasm-simd-threaded.jsep.wasm"), "runtime");
  writeFileSync(join(root, "dist", "web", "assets", "ort-wasm-other-AbCd_123.wasm"), "its own");
  const app = startServer({ host: "127.0.0.1", port: 0, dataDir: join(root, "data"), rootDir: root });
  await new Promise((ok) => (app.server.listening ? ok() : app.server.once("listening", ok)));
  const at = `http://127.0.0.1:${app.server.address().port}`, get = async (p) => { const r = await fetch(at + p); return [r.status, r.headers.get("content-type"), await r.text()]; };
  assert.deepEqual(await get("/assets/ort-wasm-simd-threaded.jsep-B0T3yYHD.wasm"), [200, "application/wasm", "runtime"]);
  assert.equal((await get("/assets/ort-wasm-other-AbCd_123.wasm"))[2], "its own", "a file that is there comes first");
  assert.equal((await get("/assets/ort-wasm-missing-AbCd_123.wasm"))[0], 404);
  app.shutdown();
});

test("the installer keeps the languages people here use, and packs as tightly as it can", () => {
  const b = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).build;
  assert.equal(b.compression, "maximum");
  for (const l of ["en", "en-US", "ar", "hi", "ml"]) assert.ok(b.electronLanguages.includes(l), l);
});

test("her voices come out of the installer as they went in", () => {
  const { code } = createRequire(import.meta.url)("esbuild").transformSync(readFileSync(new URL("../web/src/app/voicepack.ts", import.meta.url), "utf8"), { loader: "ts", format: "cjs" }), m = { exports: {} };
  new Function("module", "exports", code)(m, m.exports);
  // like a real one: 510 rows that hardly differ, columns of every size, one of them empty, and two wild jumps
  const a = new Float32Array(510 * 256);
  for (let r = 0; r < 510; r++) for (let c = 0; c < 256; c++) a[r * 256 + c] = c === 7 ? 0 : Math.sin(c * 1.7) * 0.4 + Math.sin(r / 90 + c) * 0.01 * (c % 9);
  a[100 * 256 + 3] = 1.5;
  a[101 * 256 + 3] = -1.5;
  const p = packVoice(a.buffer), b = m.exports.unpackVoice(p.buffer.slice(p.byteOffset, p.byteOffset + p.length));
  assert.equal(b.length, a.length);
  assert.equal(p.length, 1024 + a.length * 2);
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  assert.ok(worst < 1.5 / 32767, String(worst));
});
