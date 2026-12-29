// The painted ADA: the shapes her mouth makes, her faces, and what she can do.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), root = fileURLToPath(new URL("..", import.meta.url)), out = join(mkdtempSync(join(tmpdir(), "ada-duo-")), "duo.cjs");
require("esbuild").buildSync({ stdin: { contents: 'export * from "./web/src/ada/speech"; export * from "./web/src/ada/acts"; export { lipsFor } from "./web/src/ada/face"; export { THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP } from "./web/src/ada/things";', resolveDir: root, loader: "ts" }, bundle: true, format: "cjs", platform: "node", external: ["phonemizer"], outfile: out, logLevel: "error" });
const { fromPhonemes, fromSpelling, byClock, byModel, byEar, listen, mouthAt, SHAPES, FACES, MOODS, ACTS, TALK, feel, lipsFor, THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP } = require(out);

test("lips close for m, b and p, and teeth meet the lip for f", () => {
  assert.deepEqual(fromPhonemes("mˈɑmə bˈɔt fˈaɪv").filter((s) => ["MBP", "FV"].includes(s.v)).map((s) => s.v), ["MBP", "MBP", "MBP", "FV", "FV"]);
  assert.ok(fromSpelling("Mama bought five fish").length > 8);
  assert.ok(SHAPES.MBP.o < 0.05 && SHAPES.AA.o > 0.5);
});

test("told by the voice itself: each sound when it comes, stress marks where they belong", () => {
  const sym = [..."mˈɑmə bˈɔt."], sec = sym.map(() => 0.1), t = byModel(sym, sec);
  assert.ok(t.at.every((x, i) => i === 0 || x >= t.at[i - 1]), "in order");
  assert.equal(t.v[0], "MBP");
  assert.ok(Math.abs(t.dur - 1.1) < 0.001);
  // the second m comes after "m", the stress mark and "ɑ": 0.3 s by the count, 0.06 earlier in the sound
  const second = t.at[t.v.indexOf("MBP", 1)];
  assert.ok(Math.abs(second - 0.24) < 0.011, String(second));
});

test("by the clock and by ear: always the whole length, always closing at the end", () => {
  const s = fromPhonemes("həlˈoʊ ðˈɛɹ, hˈaʊ ɑːɹ juː"), c = byClock(s, 1.6);
  assert.ok(Math.abs(c.dur - 1.6) < 1e-6 && c.at.at(-1) < 1.6);
  const rate = 16000, pcm = Float32Array.from({ length: rate * 1.6 }, (_, i) => Math.sin(i / 9) * 0.3 * Math.max(0, Math.sin((i / rate) * 14))), e = byEar(s, pcm, rate);
  assert.ok(e.at.every((x, i) => i === 0 || x >= e.at[i - 1]) && e.at.at(-1) <= 1.61);
  assert.ok(listen(pcm, rate).loud.length > 100);
  for (const tr of [c, e]) assert.ok(mouthAt(tr, 5).o < 0.05, "shut after the last word");
});

test("faces, moods and moves all have what they point to", () => {
  assert.ok(Object.keys(FACES).length >= 25 && Object.keys(ACTS).length >= 25 && TALK.length >= 5);
  for (const f of Object.values(MOODS)) assert.ok(FACES[f], f);
  for (const [n, a] of Object.entries(ACTS)) if (a.face) assert.ok(FACES[a.face], `${n}: ${a.face}`);
  assert.ok(FACES[feel("I'm so sorry to hear that.")] && FACES[feel("Great news, you did it!")]);
  assert.notEqual(feel("I'm so sorry to hear that."), feel("Great news, you did it!"));
});

test("her pictures are there, and stay light", () => {
  assert.ok(existsSync(join(root, "web/public/ada/ada.webp")) && statSync(join(root, "web/public/ada/ada.webp")).size < 900_000);
  const j = JSON.parse(readFileSync(join(root, "web/public/ada/ada.json"), "utf8"));
  assert.ok(JSON.stringify(j).length > 1000);
});

test("on the desktop: click-through except on them, hidden behind ADA's own window, and her page opens", () => {
  const b = readFileSync(join(root, "desktop/buddy.cjs"), "utf8"), m = readFileSync(join(root, "desktop/main.cjs"), "utf8"), s = readFileSync(join(root, "src/server.ts"), "utf8");
  assert.match(b, /win\.setIgnoreMouseEvents\(true\)/);
  assert.match(m, /buddy\.show\(!front\)/);
  assert.match(m, /const hide = \[win, overlay, buddy\.window\(\)\]/, "she isn't in the picture when ADA looks at the screen");
  // the sign-in that takes the token out of the address must not send her to the full page
  assert.match(s, /url\.pathname === "\/buddy\.html" \? "\/buddy\.html" : "\/"/);
});

test("her painted mouths: each face gets the one that fits, and speech gets the bending one", () => {
  const of = (n) => lipsFor(FACES[n].mouth);
  assert.deepEqual(["calm", "smile", "happy", "asleep", "grin", "laugh", "surprised", "sad", "cross", "doubtful", "playful"].map(of), ["smile", "smile", "smile", "smile", "teeth", "laugh", "oh", "frown", "cross", "smirk", "wink"]);
  assert.equal(of("kiss"), "");
  const sheet = JSON.parse(readFileSync(join(root, "web/public/ada/ada.json"), "utf8"));
  for (const n of ["smile", "teeth", "laugh", "oh", "frown", "cross", "smirk", "wink", "worry", "anger", "teethrow", ...["open", "shut", "grin", "hair", "iris", "brow"].flatMap((x) => [x + "L", x + "R"])]) assert.ok(sheet.faces[n]?.length === 6, n);
  assert.ok(sheet.lips.smile.up.length === 33 && sheet.lips.oh.low.length === 33);
  for (const n of ["lidS", "grinS"]) assert.ok(sheet.parts[n], n);
});

test("everything she can hold has its pictures, and she knows how to hold it", () => {
  for (const [n, [x, y, w, h]] of Object.entries(THINGS)) assert.ok(x >= 0 && y >= 0 && x + w <= THINGS_SIZE[0] && y + h <= THINGS_SIZE[1], n);
  for (const p of PASTIMES) {
    for (const a of p.art) {
      if (p.where.includes("bag")) assert.ok(a in THINGS || `${a}S` in THINGS, `${a} from the side`);
      if (p.where.some((w) => w !== "bag")) assert.ok(a in THINGS || `${a}F` in THINGS, `${a} from the front`);
      const id = a.replace(/\d$/, "");
      if (p.where.includes("bag") && a !== "phones") assert.ok(SIDE_GRIP[id] || LAP_GRIP[id], `${id}: how it lies in her hand`);
    }
    for (const t of [0, 1.7, 5.5, 9.1]) {
      for (const v of Object.values(p.bag(t))) assert.ok(Number.isFinite(v), p.id);
      const f = p.front?.(t, 1);
      if (f) for (const v of [...f.grip.at, ...f.grip.w1, ...f.grip.w2]) assert.ok(Number.isFinite(v) && v > 0 && v < 1000, p.id);
    }
    for (const m of p.moment ?? []) assert.ok(FACES[m.face], `${p.id}: ${m.face}`);
  }
  assert.ok(PASTIMES.filter((p) => p.where.includes("bag")).length >= 10);
  for (const [k, n] of Object.entries(NUDGES)) assert.ok((n.use ? n.use === "glass" || PASTIMES.some((p) => p.art.includes(n.use)) : n.pose) && (!n.face || FACES[n.face]), k);
});
