// The painted ADA: the shapes her mouth makes, her faces, and what she can do.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), root = fileURLToPath(new URL("..", import.meta.url)), out = join(mkdtempSync(join(tmpdir(), "ada-duo-")), "duo.cjs");
require("esbuild").buildSync({ stdin: { contents: 'export * from "./web/src/ada/speech"; export * from "./web/src/ada/acts"; export * from "./web/src/ada/face"; export * from "./web/src/ada/moves"; export { THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP } from "./web/src/ada/things";', resolveDir: root, loader: "ts" }, bundle: true, format: "cjs", platform: "node", external: ["phonemizer"], outfile: out, logLevel: "error" });
const { fromPhonemes, fromSpelling, byClock, byModel, byEar, listen, mouthAt, SHAPES, FACES, MOODS, ACTS, LIVELY, feel, parts, lipsOf, lidsAt, mixOf, PAINTED, OPEN_MOUTH, openness, Moves, Standing, Talking, blend, near, THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP } = require(out);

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
  assert.ok(Object.keys(FACES).length >= 25 && Object.keys(ACTS).length >= 25);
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

const sum = (m) => m.reduce((a, x) => a + x, 0), part = (m, n) => m[PAINTED.indexOf(n)];

test("every face is a blend of her paintings, and all fifteen of them are used", () => {
  const seen = new Set();
  for (const [n, f] of Object.entries(FACES)) {
    const p = parts(f);
    for (const [k, m] of Object.entries(p)) {
      assert.ok(Math.abs(sum(m) - 1) < 1e-4 && m.every((x) => x >= 0), `${n}: ${k}`);
      m.forEach((x, i) => x > 0.99 && seen.add(PAINTED[i]));
    }
  }
  assert.equal(seen.size, 15);
  for (const n of Object.keys(LIVELY)) assert.ok(FACES[n], n);
});

test("lids: open, half way through the sleepy ones, shut; a wink shuts one eye only", () => {
  assert.ok(openness(lidsAt(1), 0) > 0.99 && openness(lidsAt(0), 0) < 0.01 && openness(mixOf("smile"), 1) === 0);
  assert.ok(part(lidsAt(0.34), "sleepy") > 0.95);
  for (let o = 0, was = -1; o <= 1; o += 0.05) { const now = openness(lidsAt(o), 0); assert.ok(now >= was - 1e-6 && Math.abs(sum(lidsAt(o)) - 1) < 1e-5); was = now; }
  assert.ok(openness(parts(FACES.asleep).lidL, 0) < 0.01 && openness(parts(FACES.surprised).lidL, 0) > 1.2);
});

test("speech is made of her own mouths, in the mood she speaks in", () => {
  const smile = mixOf("content"), sad = mixOf("sad");
  for (const [n, s] of Object.entries(SHAPES)) for (const mood of [smile, sad]) { const l = lipsOf(s, mood); assert.ok(Math.abs(sum(l) - 1) < 1e-4 && l.every((x) => x > -1e-6), n); }
  const open = (m) => OPEN_MOUTH.reduce((a, n) => a + part(m, n), 0);
  assert.ok(open(lipsOf(SHAPES.MBP, smile)) < 0.05, "shut for m, b and p");
  assert.ok(open(lipsOf(SHAPES.AA, smile)) > 0.5 && part(lipsOf(SHAPES.AA, smile), "excited") > part(lipsOf(SHAPES.AA, smile), "scared"));
  assert.ok(part(lipsOf(SHAPES.AA, sad), "scared") > 0.3 && part(lipsOf(SHAPES.AA, sad), "excited") < 0.05, "sad words don't come out of a grin");
});

test("her face: one net for all the paintings, and it is all there", () => {
  const j = JSON.parse(readFileSync(join(root, "web/public/ada/ada.json"), "utf8")), f = j.face, bin = readFileSync(join(root, "web/public/ada/face.bin"));
  assert.deepEqual(f.names, [...PAINTED]);
  const N = f.names.length, points = N * 478 * 6 + N * 468 * 4 + N * 468 * 3 + 5 * 468;
  assert.equal(bin.length, points + (points % 2) + f.tris * 6);
  const pos = new Int16Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + N * 478 * 6)), y = (n, v) => pos[(PAINTED.indexOf(n) * 478 + v) * 3 + 1] / 64, gap = (n) => Math.max(...f.low.map((v, i) => y(n, v) - y(n, f.up[i]))), eye = (n, s) => Math.max(...f.eyes[s][1].map((v, i) => y(n, v) - y(n, f.eyes[s][0][i])));
  for (const n of ["laugh", "excited", "surprised"]) assert.ok(gap(n) > 15, n);
  for (const n of ["content", "sad", "angry", "smug"]) assert.ok(gap(n) < 3, n);
  assert.ok(eye("surprised", "L") > 1.3 * eye("smile", "L") && eye("content", "L") < 4 && eye("wink", "L") > 2 * eye("wink", "R"));
  for (const n of ["iris", "heart", "star", "dizzy", "tear", "white"]) assert.ok(f.extra[n]?.length === 4, n);
  for (const n of ["lidS", "grinS"]) assert.ok(j.parts[n], n);
  assert.ok(statSync(join(root, "web/public/ada/faces.webp")).size < 300_000);
});

test("she moves like a person: recordings for standing, talking and walking", () => {
  const m = JSON.parse(readFileSync(join(root, "web/public/ada/moves.json"), "utf8")), b = readFileSync(join(root, "web/public/ada/moves.bin")), mv = new Moves(m, b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.equal(b.length, Object.values(m.clips).reduce((n, [, k]) => n + k, 0) * m.keys.length * 2);
  for (const a of Object.values(ACTS)) { assert.ok(a.pose || a.real?.length); for (const r of a.real ?? []) assert.ok(m.clips[r] && mv.long(r) > 1.5, r); }
  for (const [c, from, to] of m.talk) assert.ok(m.clips[c] && to > from && to <= mv.long(c) + 0.1, c);
  // the same thing with the other hand
  const one = mv.at("wave1", 1.2), two = mv.at("wave1", 1.2, true);
  assert.ok(one.s1 === two.s2 && one.e1 === two.e2 && one.lean === -two.lean);
  // arms come round the shorter way, also from one recording into the next
  assert.ok(near(-170, 175) === 190 && Math.abs(blend({ e1: 170 }, { e1: -170 }, 0.5).e1 - 180) < 1e-6);
  // a whole minute of standing and one of talking, picture by picture: no jumps
  for (const go of [(() => { const s = new Standing(mv); return () => s.go(1 / 60); })(), (() => { const s = new Talking(mv); s.start(); return (i) => { const r = s.go(1 / 60, i % 200 < 150 ? 0.9 : 0, 0.75); return blend({}, r.pose, r.w); }; })()]) {
    let was = null;
    for (let i = 0; i < 3600; i++) {
      const p = go(i);
      for (const k of ["s1", "s2", "lean", "tilt", "hip"]) { assert.ok(Number.isFinite(p[k] ?? 0)); if (was) assert.ok(Math.abs((p[k] ?? 0) - (was[k] ?? 0)) < 24, `${k} jumps by ${p[k] - was[k]}`); }
      was = p;
    }
  }
  // the foot on the ground goes back as fast as she goes forward: it doesn't slide
  const x = m.walk.x, back = [...Array(12)].map((_, i) => x[i + 5] - x[i + 4]), mean = back.reduce((a, v) => a + v, 0) / 12;
  assert.ok(mean < -0.02 && mean > -0.036 && x.length === 32);
});

test("ask her for a face and she makes it", async () => {
  const { parseBodyCommand } = await import("../dist/server/cortex/commands.js"), said = (t) => parseBodyCommand(t)?.value;
  assert.deepEqual(["Ada, make a scared face", "look smug", "wink at me", "smile!", "show me your angry face", "pull a really silly face", "act surprised"].map(said), ["face scared", "face smug", "face playful", "face smile", "face cross", "face silly", "face surprised"]);
  for (const t of ["look for the report", "look tired of waiting for the bus", "make a new folder", "laugh out loud is an acronym", "that made me smile", "give me a look at the numbers"]) assert.ok(!String(said(t) ?? "").startsWith("face "), t);
  for (const w of ["happy", "content", "sad", "angry", "skeptical", "sleepy", "confused", "excited", "disgusted", "afraid", "proud", "shy", "worried"]) { const v = said(`make a ${w} face`); assert.ok(v && FACES[v.slice(5)], w); }
  const menu = readFileSync(join(root, "desktop/buddy.cjs"), "utf8").match(/const FACES = (\[.*\]);/)[1];
  for (const [f] of JSON.parse(menu)) assert.ok(FACES[f], f);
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
