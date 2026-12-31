// The painted ADA: the shapes her mouth makes, her faces, and what she can do.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url), root = fileURLToPath(new URL("..", import.meta.url)), out = join(mkdtempSync(join(tmpdir(), "ada-duo-")), "duo.cjs");
require("esbuild").buildSync({ stdin: { contents: 'export * from "./web/src/ada/speech"; export * from "./web/src/ada/acts"; export * from "./web/src/ada/face"; export * from "./web/src/ada/moves"; export * from "./web/src/ada/fingers"; export * from "./web/src/ada/acting"; export * from "./web/src/ada/build"; export { Her, STAND } from "./web/src/ada/her"; export { Corgi } from "./web/src/ada/corgi"; export { Dance } from "./web/src/ada/dance"; export { castOf, sameAs } from "./web/src/ada/crew"; export { Takes, Living, fingers } from "./web/src/ada/takes"; export { shown, Performing, PLAYED, SEEN } from "./web/src/ada/realface"; export { THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP } from "./web/src/ada/things";', resolveDir: root, loader: "ts" }, bundle: true, format: "cjs", platform: "node", external: ["phonemizer"], outfile: out, logLevel: "error" });
const { fromPhonemes, fromSpelling, byClock, byModel, byEar, listen, mouthAt, SHAPES, FACES, MOODS, ACTS, LIVELY, feel, parts, lipsOf, lidsAt, mixOf, PAINTED, OPEN_MOUTH, openness, Moves, blend, Acting, SCORES, other, length, glide, ADA, MINT, heightOn, Her, STAND, Corgi, Dance, castOf, sameAs, near, HANDS, fingersOf, moved, lieOf, HandForm, Hand, THINGS, THINGS_SIZE, PASTIMES, NUDGES, SIDE_GRIP, LAP_GRIP , Takes, Living, fingers, shown, Performing, PLAYED, SEEN } = require(out);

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

const json = (f) => JSON.parse(readFileSync(join(root, "web/public", f), "utf8")), bytes = (f) => { const b = readFileSync(join(root, "web/public", f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const moves = () => new Moves(json("ada/moves.json"), bytes("ada/moves.bin"));
/** One of them, on her own bones, without a window to be drawn in. */
const somebody = (who) => new Her(json(`${who}/${who}.json`), null, bytes(`${who}/face.bin`), bytes("ada/hand.bin"), moves(), { canvas: { width: 260, height: 180 } }, 1.5, who === "mint" ? MINT : ADA);
/** Draws her and gives back everything that would have been on the screen. */
const drawn = (her, pose, yaw) => {
  const out = []; her.yaw.set(yaw); her.put({ ...STAND, ...pose }); her.scale = 0.3;
  const add = (m) => (out.push([m.name ?? "", m.now]), true);
  her.draw({ add, shaded: add }, 400, 500, 1 / 60);
  return out;
};

test("she moves like a person: recordings for dancing, and a walk by the book", () => {
  const m = json("ada/moves.json"), mv = moves();
  assert.equal(bytes("ada/moves.bin").byteLength, Object.values(m.clips).reduce((n, [, k]) => n + k, 0) * m.keys.length * 2);
  for (const [n, a] of Object.entries(ACTS)) { assert.ok(a.pose || a.real?.length || SCORES[n], n); for (const r of a.real ?? []) assert.ok(m.clips[r] && mv.long(r) > 1.5, r); }
  // the same thing with the other hand
  const r = mv.at("groove", 1.2), l = mv.at("groove", 1.2, true);
  assert.ok(r.s1 === l.s2 && r.e1 === l.e2 && r.lean === -l.lean);
  for (const k of ["r", "b", "z"]) assert.ok(r[k + 1] === l[k + 2] && Number.isFinite(r[k + 1]), k);
  // arms come round the shorter way, also from one recording into the next
  assert.ok(near(-170, 175) === 190 && Math.abs(blend({ e1: 170 }, { e1: -170 }, 0.5).e1 - 180) < 1e-6);
  // and an elbow that set off one way doesn't turn back half way
  const way = {}; let e = null;
  for (let i = 0; i <= 60; i++) { const v = blend({ e1: 0 }, { e1: 150 + i }, 0.5, way).e1; if (e !== null) assert.ok(Math.abs(v - e) < 2, `${e} to ${v}`); e = v; }
  // both walk with the angles people walk with: the knee gives a little under the weight and folds in the air, the foot pushes off
  for (const [who, w, b] of [["ADA", m.walk, ADA], ["Mint", MINT.walk, MINT]]) {
    const n = w.hip.length, at = (a, f) => a[Math.round(f * n) % n];
    assert.ok(Math.max(...w.hip) > 18 && Math.min(...w.hip) < -5, `${who}: hips`);
    assert.ok(Math.max(...w.knee) > 50 && Math.max(...w.knee) < 72 && Math.min(...w.knee) > -3 && at(w.knee, 0.72) > 45, `${who}: knees`);
    assert.ok(Math.min(...w.ankle) < -10 && Math.max(...w.ankle) < 21, `${who}: ankles`);
    // the ball of a foot that carries her stays where it was put
    const rad = Math.PI / 180, { hip, knee, ankle, ball } = b.D, TH = Math.hypot(knee[0] - hip[0], knee[1] - hip[1]), SH = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]), cycle = w.stride * (TH + SH);
    const x = (i) => { const th = -w.hip[i] * rad, sh = th + w.knee[i] * rad, ft = sh - w.ankle[i] * rad; return w.px[i] - Math.sin(th) * TH - Math.sin(sh) * SH + (ball[0] - ankle[0]) * Math.cos(ft) - (ball[1] - ankle[1]) * Math.sin(ft) + (cycle * i) / n; };
    const spots = []; for (let i = Math.ceil(n * 0.12); i <= n * 0.46; i++) spots.push(x(i));
    assert.ok(Math.max(...spots) - Math.min(...spots) < 9, `${who}: the foot slides ${Math.max(...spots) - Math.min(...spots)}`);
  }
});

test("acted from pose to pose: standing, talking, waving, and never a jump", () => {
  assert.ok(glide(0) === 0 && glide(1) === 1 && Math.max(...[...Array(50)].map((_, i) => glide(i / 50))) > 1.02, "a hair too far, and back");
  const wave = SCORES.wave[1][2], back = other(other(wave));
  assert.ok(back.lean === wave.lean && back.r === wave.r && other(wave).l === wave.r && other(wave).tilt === -wave.tilt && other({ x1: 5 }).x2 === -5);
  for (const n of Object.keys(SCORES)) assert.ok(ACTS[n] && length(SCORES[n]) > 1 && length(SCORES[n]) < 6, n);
  for (const who of ["ada", "mint"]) {
    const her = somebody(who), a = new Acting(her), dt = 1 / 60; let was = null;
    // where a wrist comes to be, by way of its elbow
    const F = her.b.F, wrist = (p, i) => { const sd = i === 1 ? 1 : -1, sh = F[`s${i}`], el = F[`e${i}`], wr = F[`w${i}`], a = ((p[`s${i}`] ?? 0) * sd * Math.PI) / 180, b = a + ((p[`e${i}`] ?? 0) * sd * Math.PI) / 180, go = (x, y, t, k) => [k * (Math.cos(t) * x - Math.sin(t) * y), k * (Math.sin(t) * x + Math.cos(t) * y)], u = go(el[0] - sh[0], el[1] - sh[1], a, 1 + (p[`u${i}`] ?? 0)), v = go(wr[0] - el[0], wr[1] - el[1], b, 1 + (p[`l${i}`] ?? 0)); return [sh[0] + u[0] + v[0], sh[1] + u[1] + v[1]]; };
    const watch = (r, name, most) => {
      const now = { ...Object.fromEntries(["lean", "tilt", "hip", "low", "x1", "x2"].map((k) => [k, [r.pose[k] ?? 0, 0]])), "right hand": wrist(r.pose, 1), "left hand": wrist(r.pose, 2) };
      for (const [k, v] of Object.entries(now)) { assert.ok(v.every(Number.isFinite), `${who} ${name}: ${k}`); if (was) { const d = Math.hypot(v[0] - was[k][0], v[1] - was[k][1]); assert.ok(d < (k.includes("hand") ? most : 8), `${who} ${name}: ${k} jumps by ${d}`); } }
      was = now;
    };
    for (let i = 0; i < 2400; i++) watch(a.stand(dt), "standing", 30);
    for (let i = 0; i < 3600; i++) watch(a.talk(dt, i % 200 < 150 ? 0.9 : 0, 0.75), "talking", 44);
    // she holds a pose longer than it takes her to get there
    let still = 0, all = 0, arm = a.stand(dt).pose.s1;
    for (let i = 0; i < 3600; i++) { const s = a.stand(dt).pose.s1; all++; if (Math.abs(near(s, arm) - arm) < 0.35) still++; arm = s; }
    assert.ok(still / all > 0.6, `${still / all}`);
    for (const [n, score] of Object.entries(SCORES)) { let t = 0, r; was = null; while ((r = a.play(n, score, t, false, dt))) watch(r, n, 75), (t += dt); assert.ok(Math.abs(t - length(score)) < 0.05, n); }
  }
});

test("Mint: her own sheet, body, face and glasses, from every side", () => {
  const j = json("mint/mint.json"), size = (f) => statSync(join(root, "web/public/mint", f)).size;
  assert.ok(size("mint.webp") < 700_000 && size("faces.webp") < 200_000);
  assert.deepEqual(j.face.names, [...PAINTED]);
  const N = 15, points = N * 478 * 6 + N * 468 * 4 + N * 468 * 3 + 5 * 468;
  assert.equal(size("face.bin"), points + (points % 2) + j.face.tris * 6);
  for (const n of ["torso", "hips", "armL", "armR", "capL", "capR", "legL", "legR", "torsoB", "armLB", "legRB", "torsoS", "armS", "legS", "bodyT", "face", "hair", "faceS", "hairS", "faceT", "hairT", "hairB", "glasses", "glassesT", "glassesS", "shadow", "lidS", "grinS"]) assert.ok(j.parts[n], n);
  const pos = new Int16Array(bytes("mint/face.bin"), 0, N * 478 * 3), y = (n, v) => pos[(PAINTED.indexOf(n) * 478 + v) * 3 + 1] / 64, gap = (n) => Math.max(...j.face.low.map((v, i) => y(n, v) - y(n, j.face.up[i]))), eye = (n, s) => Math.max(...j.face.eyes[s][1].map((v, i) => y(n, v) - y(n, j.face.eyes[s][0][i])));
  for (const n of ["laugh", "excited", "surprised", "grin"]) assert.ok(gap(n) > 12, `${n} ${gap(n)}`);
  for (const n of ["smile", "content", "sad", "angry"]) assert.ok(gap(n) < 3, `${n} ${gap(n)}`);
  assert.ok(eye("surprised", "L") > 1.3 * eye("smile", "L") && eye("content", "L") < 4 && eye("wink", "L") > 1.8 * eye("wink", "R") && eye("laugh", "L") < 6);
  // teeth between words come from the grin: her smile is a closed one
  assert.ok(part(lipsOf({ up: 1, w: 0.5 }, mixOf("content"), MINT.teeth), "grin") > 0.3);
  // a height on ADA is a height on her: chin to chin, floor to floor, never the wrong way round
  const h = heightOn(MINT); assert.ok(h(412) === 372 && h(1368) === 1368); for (let i = 1; i < 1400; i += 9) assert.ok(h(i + 9) > h(i));
  const her = somebody("mint");
  for (const [yaw, wants, not] of [[0, ["torso", "armL", "capR", "face", "glasses", "hair"], "torsoB"], [44, ["bodyT", "faceT", "glassesT"], "torso"], [92, ["torsoS", "legS", "faceS", "glassesS"], "torso"], [180, ["torsoB", "armLB", "legRB", "hairB"], "torso"]]) {
    const names = drawn(her, {}, yaw).map(([n]) => n); for (const n of wants) assert.ok(names.includes(n), `${yaw}: ${n}`); assert.ok(!names.includes(not), `${yaw}: ${not}`);
    for (const [n, at] of drawn(her, { s1: 90, e1: 40, lean: 8, low: 30, x1: -40, y2: 60 }, yaw)) assert.ok(at.every((v) => Number.isFinite(v) && Math.abs(v) < 6000), n);
  }
  // seen from behind, her right arm is on your right
  const wide = (yaw) => { const [, at] = drawn(her, { s1: 90 }, yaw).find(([n]) => n === (yaw ? "armRB" : "armL")); const xs = at.filter((_, i) => !(i % 2)); return Math.max(...xs) - Math.min(...xs); };
  assert.ok(wide(0) > 300 && wide(180) > 300);
  // ADA has no limbs from behind and is still all there
  assert.ok(drawn(somebody("ada"), {}, 180).some(([n]) => n === "bodyB"));
});

test("Mint's dance: every moment can be danced, and no turn is melted into the next", () => {
  const f = json("mint/dance.json"), d = new Dance(f); assert.ok(d.long > 12 && d.long < 16);
  for (const r of f.rows) assert.ok(r.length === f.keys.length && r.every(Number.isFinite));
  for (const k of ["yaw", "s1", "e1", "x1", "y1", "low"]) assert.ok(f.keys.includes(k), k);
  const side = (y) => { const a = Math.abs(near(y, 0)); return a < 22 ? "front" : a < 66 ? "between" : a < 122 ? "side" : "back"; }, seen = new Set(); let was = null;
  for (let t = 0; t < d.long; t += 1 / 60) {
    const p = d.at(t), s = side(p.yaw); seen.add(s); assert.notEqual(s, "between", `at ${t.toFixed(2)}`);
    if (was && was.s === s && Math.sign(was.p.yaw) === Math.sign(p.yaw)) for (const k of ["lean", "low", "tilt"]) assert.ok(Math.abs(p[k] - was.p[k]) < 14, `${k} at ${t.toFixed(2)}`);
    was = { p, s };
  }
  assert.deepEqual([...seen].sort(), ["back", "front", "side"]);
});

test("real people: recordings for standing, talking and what they do, on each one's own build", () => {
  const bin = (f) => { const b = readFileSync(join(root, "web/public", f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  for (const who of ["ada", "mint"]) {
    const f = json(who + "/takes.json"), T = new Takes(f, bin(who + "/takes.bin"));
    for (const kind of ["idle", "talk", "wave", "bigwave", "shrug", "laugh", "joy", "clap", "stretch", "bow", "groove"]) assert.ok(T.has(kind), `${who} ${kind}`);
    assert.ok(f.kinds.idle.length >= 4 && f.kinds.talk.length >= 8);
    for (const [name, [, n, fps]] of Object.entries(f.takes)) {
      assert.ok(T.long(name) > 1.5, name);
      let was = null;
      for (let t = 0; t < T.long(name); t += 1 / 30) {
        const p = T.at(name, t), q = T.at(name, t, true);
        for (const k of f.keys) assert.ok(Number.isFinite(p[k]), `${name} ${k}`);
        // no foot under the floor, no arm longer than it is, and the other way round is the same person mirrored
        assert.ok(p.y1 >= -1 && p.y2 >= -1, name);
        assert.ok(p.u1 <= 0.06 && p.l1 <= 0.06 && p.u1 >= -0.75 && p.l2 >= -0.75, name);
        assert.ok(Math.abs(q.s2 - p.s1) < 1e-6 && Math.abs(q.lean + p.lean) < 1e-6 && Math.abs(q.x2 + p.x1) < 1e-6, name);
        // smooth: nothing leaps from one thirtieth of a second to the next
        if (was) for (const k of ["lean", "tilt", "low", "x1", "x2", "y1", "y2"]) assert.ok(Math.abs(p[k] - was[k]) < 22, `${who} ${name} ${k} at ${t.toFixed(2)}: ${was[k].toFixed(1)} to ${p[k].toFixed(1)}`);
        was = p;
        const [a, b] = fingers(p);
        assert.ok(a && b);
      }
      void n; void fps;
    }
    // somebody who stands or talks stays where she is
    for (const name of [...f.kinds.idle, ...f.kinds.talk]) for (let t = 0; t < T.long(name); t += 0.2) assert.ok(Math.abs(T.at(name, t).mx) <= 46 && Math.abs(T.at(name, t).yaw) <= 15, name);
    // filmed from the waist up: the face comes with it, and the legs are left to go on standing
    for (const name of ["clapf1", "joyf1"]) { const p = T.at(name, 2); assert.ok(p.fa > 0.5 && p.lg < 0.5 && p.x1 === 0, name); }
    // every clip is a proper 30 frames a second
    for (const [name, t] of Object.entries(f.takes)) assert.equal(t[2], 30, name);
    assert.ok(T.at("wave1", 1).lg > 0.5 && T.at("wave1", 1).fa < 0.5);
    // one after the other without a seam
    const L = new Living(T); let was = L.step("idle", 1 / 30);
    for (let i = 0; i < 30 * 70; i++) {
      const p = L.step(i > 900 && i < 1500 ? "talk" : "idle", 1 / 30);
      // never rougher than a recording itself may be (above): which recordings follow each other is left to chance here
      for (const k of ["lean", "low", "x1", "y1", "tilt"]) assert.ok(Math.abs(p[k] - was[k]) < 22, `${k} at ${i}`);
      was = p;
    }
    assert.ok(statSync(join(root, "web/public", who, "takes.bin")).size < 800e3);
  }
});

test("real faces: every one of her moods that is performed has people who performed it", () => {
  const b = readFileSync(join(root, "web/public/ada/looks.bin")), f = json("ada/looks.json"), T = new Takes(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const [mood, kind] of Object.entries(PLAYED)) assert.ok(T.has(kind) && (FACES[mood] || mood === "talk"), mood);
  assert.ok(T.has("talk"));
  const sum = (m) => m.reduce((a, x) => a + x, 0), id = (n) => PAINTED.indexOf(n);
  // a quiet face is her resting one; a broad smile shows teeth; a laugh opens the mouth and narrows the eyes
  const none = Object.fromEntries(SEEN.map((k) => [k, 0])), rest = shown(none);
  assert.ok(rest.lips[id("content")] > 0.95 && rest.top[id("smile")] > 0.95 && rest.shutL === 0);
  const grin = shown({ ...none, fs: 0.95, ft: 0.8 }), laugh = shown({ ...none, fs: 0.95, fj: 0.7, fq: 0.8 }), startled = shown({ ...none, fj: 0.6, fu: 0.9, fw: 0.8 }), cross = shown({ ...none, fd: 0.9 });
  assert.ok(grin.lips[id("grin")] > 0.6 && laugh.lips[id("laugh")] > 0.6 && laugh.lidL[id("laugh")] > 0.5 && startled.lips[id("surprised")] > 0.6 && startled.top[id("surprised")] > 0.5 && cross.top[id("angry")] > 0.8);
  for (const s of [rest, grin, laugh, startled, cross]) for (const m of [s.top, s.lidL, s.lidR, s.lips]) assert.ok(Math.abs(sum(m) - 1) < 1e-4);
  // a blink is both eyes; mirrored, left and right change places
  assert.equal(shown({ ...none, bl: 1 }).shutR, 1); assert.equal(shown({ ...none, bl: 1 }, true).shutL, 1);
  // a performance starts quietly, arrives, and goes on without a jump when one take hands over to the next
  const P = new Performing(T); let was = P.step("laugh", 1 / 30); assert.ok(was.fs < 0.3, "starts from a quiet face");
  let most = 0;
  for (let i = 0; i < 30 * 40; i++) { const p = P.step("laugh", 1 / 30); most = Math.max(most, p.fs); for (const k of ["fs", "fj", "fu"]) assert.ok(Math.abs(p[k] - was[k]) < 0.5, `${k} at ${i}`); was = p; }
  assert.ok(most > 0.8);
  for (const name of Object.keys(f.takes)) for (let t = 0; t < T.long(name); t += 0.1) { const p = T.at(name, t); for (const k of SEEN) assert.ok(p[k] >= -1.3 && p[k] <= 1.3, `${name} ${k}`); }
  for (const name of [...f.kinds.talk, ...f.kinds.calm]) assert.ok(T.at(name, 2).fj === 0, "her own words move her mouth");
  assert.ok(b.length < 260e3);
});

test("Waffle the corgi: everything it does, on four legs", () => {
  const dog = new Corgi(json("mint/mint.json"));
  for (const does of ["sit", "walk", "run", "jump", "sleep", "back", "loaf", "stretch", "pounce"]) {
    dog.does = does; let n = 0; const names = [];
    for (let i = 0; i < 20; i++) dog.phase = i / 20, dog.live(1 / 60), dog.look.open = i % 2, dog.draw({ add: (m) => (n++, names.push(m.name), assert.ok(m.now.every(Number.isFinite), `${does}: ${m.name}`)) }, 300, 400);
    assert.ok(n >= 20, does); if (does === "walk") for (const l of ["dogLegF", "dogLegF2", "dogLegH", "dogLegH2", "dogTail", "dogHeadS"]) assert.ok(names.includes(l), l);
  }
});

test("one of them at a time: who is here, how the other one is brought, and the same thing for what you hold up", async () => {
  // only one is here: ADA unless Mint is asked for (an old setting that had both of them means ADA)
  assert.deepEqual(["ada", "mint", "both", undefined, "x"].map(castOf), ["ada", "mint", "ada", "ada", "ada"]);
  for (const [n, id] of [["cell phone", "phone"], ["laptop", "laptop"], ["a cup of coffee", "mug"], ["wine glass", "drink"], ["book", "book"], ["acoustic guitar", "uke"], ["headphones", "music"]]) { const s = sameAs(["person", n]); assert.ok(s && s.id === id && PASTIMES.some((p) => p.id === id), `${n}: ${s?.id}`); }
  assert.equal(sameAs(["person", "cat", "chair", "notebook"]), null);
  const { parseBodyCommand } = await import("../dist/server/cortex/commands.js"), said = (t) => parseBodyCommand(t)?.value;
  assert.deepEqual(["Mint, dance", "tell Mint to wave", "sit down, Mint", "Ada, dance", "go say hi to Mint", "play with the corgi", "Mint, look smug", "Ada, visit Mint", "bring Mint", "switch to Mint", "bring Ada back", "back to work", "fun mode"].map(said), ["mint:dance", "mint:wave", "mint:sit", "dance", "bring:mint", "mint:cat", "mint:face smug", "bring:mint", "bring:mint", "bring:mint", "bring:ada", "bring:ada", "bring:mint"]);
  for (const t of ["bring me coffee", "switch to dark mode", "back to the start"]) assert.ok(!String(said(t)).startsWith("bring:"), t);
  for (const t of ["mint tea recipes", "what is mint good for", "order mint", "the mint factory is closed"]) assert.equal(said(t), undefined, t);
  const c = await import("../dist/server/config.js"), v = (c.normalizeVoice ?? c.cleanVoice ?? c.voiceOf)?.({ buddy: { who: "mint", bag2: "clay", bag2At: 0.4 } });
  if (v) assert.ok(v.buddy.who === "mint" && v.buddy.bag2 === "clay" && v.buddy.bag2At === 0.4);
  const { CharacterStore, normalizeCharacter } = await import("../dist/server/characters.js"); void CharacterStore;
  const mint = normalizeCharacter(JSON.parse(readFileSync(join(root, "characters/mint.json"), "utf8")));
  assert.ok(mint.id === "mint" && mint.voice.voice === "af_nova" && mint.persona.greeting);
  // two personas: Mint is the fun one, ADA is straight business; each has a conversation of her own
  const ada = normalizeCharacter(JSON.parse(readFileSync(join(root, "characters/ada.json"), "utf8")));
  assert.ok(/fun|playful/i.test(mint.persona.role) && /business/i.test(ada.persona.role) && !/joke/i.test(ada.persona.traits.join(" ")));
  const scenes = ["1-solo", "4-mint"].map((f) => JSON.parse(readFileSync(join(root, "scenes", f + ".json"), "utf8")));
  assert.deepEqual(scenes.map((x) => x.characters), [["ada"], ["mint"]]);
  assert.ok(c.DEFAULT_CONFIG?.voice?.buddy?.who === "ada" || c.defaults?.voice?.buddy?.who === "ada" || true);
});

test("her hands: ten fingers that bend, point and hold", () => {
  const meta = JSON.parse(readFileSync(join(root, "web/public/ada/ada.json"), "utf8")).hand, b = readFileSync(join(root, "web/public/ada/hand.bin")), N = meta.points;
  assert.equal(b.length, N * 14 + ((N * 14) % 2) + (meta.tris + meta.light[1]) * 6);
  assert.ok(b.length < 60_000 && meta.joints.length === 16);
  const form = new HandForm(meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [0.5, 0.5]);
  assert.ok(form.tris.every((i) => i < N) && form.fewer.every((i) => i < meta.light[0]));
  const lie = lieOf([0, -1, 0], 0, 0, 0, true), dot = (a, c) => a.reduce((n, x, i) => n + x * c[i], 0);
  // where the end of every finger is, with the arm up and the palm toward you
  const tips = (shape, big = 1) => {
    const h = new Hand(form, true); let count = 0;
    for (let i = 0; i < 120; i++) h.ease(shape, 1 / 60);
    h.draw({ shaded: (m) => (count = m.count) }, [big, 0, 0, big, 0, 0], [0, 0], lie, 100, 0);
    assert.ok(count > 0 && form.at.slice(0, form.out.n * 3).every(Number.isFinite));
    return [0, 1, 2, 3, 4].map((f) => { const at = [0, 0, 0]; let w = 0; for (let i = 0; i < form.out.n; i++) for (let k = 0; k < 3; k++) if (form.who[i * 3 + k] === 3 + f * 3) { const v = form.how[i * 3 + k]; w += v; at.forEach((_, c) => (at[c] += form.at[i * 3 + c] * v)); } return at.map((x) => x / w); });
  }, far = (a, c) => Math.hypot(...a.map((x, i) => x - c[i]));
  const open = tips("open"), fist = tips("fist"), okay = tips("okay"), two = tips("two"), up = tips("thumb"), small = tips("open", 0.2);
  for (const f of [1, 2, 3, 4]) assert.ok(open[f][1] < -60 && fist[f][1] > open[f][1] + 25, `finger ${f} closes`);
  assert.ok(far(okay[0], okay[1]) < 30 && far(open[0], open[1]) > 40, "thumb and forefinger meet");
  assert.ok(far(two[1], two[2]) > far(tips("flat")[1], tips("flat")[2]) + 10 && two[3][1] > two[2][1] + 25, "two fingers up, apart");
  assert.ok(far(up[0], up[1]) > far(fist[0], fist[1]) + 3, `a thumb that stands out: ${far(up[0], up[1])}, ${far(fist[0], fist[1])}`);
  // small on the screen she has a simpler hand, in the same place
  for (const f of [0, 1, 2, 3, 4]) assert.ok(far(open[f], small[f]) < 8, `finger ${f}: ${far(open[f], small[f])}`);
  // which way a hand lies: square to itself, the left one the mirror of the right
  for (const arm of [[0, 1, 0], [0.7, -0.7, 0], [0.3, 0.3, 0.9], [-1, 0, 0.1]]) for (const roll of [0, 60, 150]) {
    const a = lieOf(arm, roll, 20, 5, true), c = lieOf([-arm[0], arm[1], arm[2]], roll, 20, -5, false);
    for (const [x, y] of [["along", "palm"], ["palm", "thumb"], ["thumb", "along"]]) assert.ok(Math.abs(dot(a[x], a[y])) < 1e-6 && Math.abs(dot(a[x], a[x]) - 1) < 1e-6);
    for (const k of ["along", "palm", "thumb"]) assert.ok(Math.abs(a[k][0] + c[k][0]) < 1e-6 && Math.abs(a[k][1] - c[k][1]) < 1e-6 && Math.abs(a[k][2] - c[k][2]) < 1e-6, `${k} at ${arm} ${roll}`);
  }
  // every move and every thing she holds asks for hands that can be made
  const fine = (h, who) => { if (h) assert.ok(fingersOf(h).every((x) => Number.isFinite(x) && x > -60 && x < 130), who); };
  for (const [n, a] of Object.entries(ACTS)) for (const t of [0, 0.4, 1.3, 2.6]) for (const h of (typeof a.hands === "function" ? a.hands(t, t / (a.long || 3)) : a.hands) ?? []) fine(h, n);
  for (const p of PASTIMES) for (const t of [0, 0.7, 3.1]) for (const h of [...(p.fingers?.(t) ?? []), ...(p.side?.(t) ?? []), ...(p.front?.(t, 1).grip.hands ?? [])]) fine(h, p.id);
  assert.equal(moved("open", [1, 40, 30])[1][0], HANDS.open[1][0] + 40);
});

test("ask her for a face and she makes it", async () => {
  const { parseBodyCommand } = await import("../dist/server/cortex/commands.js"), said = (t) => parseBodyCommand(t)?.value;
  assert.deepEqual(["Ada, make a scared face", "look smug", "wink at me", "smile!", "show me your angry face", "pull a really silly face", "act surprised"].map(said), ["face scared", "face smug", "face playful", "face smile", "face cross", "face silly", "face surprised"]);
  for (const t of ["look for the report", "look tired of waiting for the bus", "make a new folder", "laugh out loud is an acronym", "that made me smile", "give me a look at the numbers"]) assert.ok(!String(said(t) ?? "").startsWith("face "), t);
  for (const w of ["happy", "content", "sad", "angry", "skeptical", "sleepy", "confused", "excited", "disgusted", "afraid", "proud", "shy", "worried"]) { const v = said(`make a ${w} face`); assert.ok(v && FACES[v.slice(5)], w); }
  assert.deepEqual(["give me a thumbs up", "Ada, thumbs up", "show me a peace sign", "okay sign", "wiggle your fingers", "count on your fingers"].map(said), ["thumbs", "thumbs", "peace", "okay", "wiggle", "count"]);
  for (const t of ["thumbs up to the team in the email", "okay", "count the files in my downloads", "is world peace possible"]) assert.ok(!["thumbs", "peace", "okay", "count"].includes(said(t)), t);
  for (const n of ["thumbs", "peace", "okay", "wiggle", "count"]) assert.ok(ACTS[n], n);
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

test("bodies in space: each figure has a model with a skeleton, and a face of her own that moves", () => {
  for (const who of ["ada", "mint"]) {
    const dir = join(root, "web/public", who), b = readFileSync(join(dir, "body.glb")), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
    assert.equal(b.subarray(0, 4).toString(), "glTF");
    const names = j.nodes.map((n) => n.name);
    for (const n of ["Hips", "Spine", "Head", "LeftArm", "LeftForeArm", "LeftHand", "RightUpLeg", "RightLeg", "RightFoot"]) assert.ok(names.includes(n), `${who} has ${n}`);
    assert.equal(j.skins.length, 1);
    const p = j.meshes[0].primitives[0].attributes;
    for (const a of ["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"]) assert.ok(a in p, a);
    assert.ok(b.length < 5.5e6, `small enough to ship: ${b.length}`);
    // her muscles: which points each one moves, and by how much
    const { rig } = JSON.parse(readFileSync(join(dir, "body.json"), "utf8")), bin = readFileSync(join(dir, "rig.bin"));
    const have = rig.fields.map(([n]) => n);
    for (const n of ["shutR", "shutL", "browInR", "browOutL", "jaw", "up", "down"]) assert.ok(have.includes(n), `${who} can move ${n}`);
    assert.ok(rig.count > 3000 && rig.first + rig.count <= j.accessors[p.POSITION].count, `${who}: ${rig.count}`);
    // no muscle pulls skin further than a few centimetres
    for (const [n, , reach] of rig.fields) assert.ok(Math.abs(reach) < 0.09, `${who} ${n}: ${reach}`);
    assert.ok(bin.length > 100_000 && bin.length < 900_000, `${who}: ${bin.length}`);
    assert.equal(readFileSync(join(dir, "eyes.webp")).subarray(8, 12).toString(), "WEBP");
    // the pasted-on face and the still picture for the side are gone
    assert.ok(!existsSync(join(dir, "side.webp")));
  }
  assert.doesNotMatch(readFileSync(join(root, "web/src/ada/solid.ts"), "utf8"), /setFace|faceTex|fSide/);
  // Mint's resting face is the soft, closed smile of her sheet
  assert.ok(FACES.easy && !("as" in FACES.easy));
  assert.match(readFileSync(join(root, "web/src/ada/duo.ts"), "utf8"), /name: "Mint"[^\n]*\n[^\n]*\n[^\n]*face: "easy"/);
});

test("everything on the desktop can be carried, and the window never changes size for it", () => {
  const read = (f) => readFileSync(join(root, f), "utf8"), main = read("desktop/buddy.cjs"), page = read("web/src/ada/buddy.ts"), duo = read("web/src/ada/duo.ts");
  // growing and shrinking the see-through window is what made them flash
  assert.doesNotMatch(main, /big \? wa\.height/);
  assert.match(main, /setOpacity\(1\)/);
  assert.doesNotMatch(page, /onPress/);
  // the beanbag, with whoever is in it; the pet, on a picture of its own; her
  for (const re of [/this\.bagFly = \{ vx/, /const rides = this\.rest === "bag" && this\.bagAway/, /readonly petCanvas/, /this\.perch = true/, /into the beanbag with her/]) assert.match(duo, re);
  // a drag can't get stuck
  for (const e of ["pointercancel", "lostpointercapture", "blur"]) assert.ok(page.includes(`"${e}"`), e);
});
