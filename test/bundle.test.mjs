// What the desktop app leaves out must still be answered for.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startServer } from "../dist/server/server.js";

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
