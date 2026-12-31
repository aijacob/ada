// Face to face, and the voice that laughs: what is asked for, how text is read, what the mouth does, how it is fetched.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url)), at = (f) => import(new URL(`../dist/server/${f}.js`, import.meta.url).href);
const { meetAsk, touchedLately } = await at("cortex/facetoface");
const { OUTFITS, wearing, outfit } = await at("looks");
const { performed, noSounds, forVoice, pieces, inline } = await at("voice/sounds");
const { ExpressionParser, stripExpressions } = await at("cortex/expression");
const { SpeechGate, SPEAK_DEFAULTS, speakable } = await at("voice/speakable");
const { Tokenizer, split, tidy } = await at("voice/lively-text");
const { getFiles, haveAll } = await at("voice/getfiles");
const { Lively, LIVELY_FILES, LIVELY_VOICES } = await at("voice/lively");
const { trim, unpack } = await at("voice/lively-worker");
const { systemPrompt } = await at("cortex/prompt");

const require = createRequire(import.meta.url), out = join(mkdtempSync(join(tmpdir(), "ada-meet-")), "s.cjs");
require("esbuild").buildSync({ entryPoints: [join(root, "web/src/ada/speech.ts")], bundle: true, format: "cjs", platform: "node", external: ["phonemizer"], outfile: out, logLevel: "error" });
const { byEar, byClock, sounds, SHAPES } = require(out);

test("asked to see her: open, closer, further, a picture, and back", () => {
  for (const t of ["let's talk face to face", "Ada, face to face please", "can we talk face to face?", "open the face to face view", "show me your face", "I want to see you up close", "switch to face to face mode"]) assert.equal(meetAsk(t)?.do, "open", t);
  for (const t of ["leave face to face", "close the face to face view", "exit face to face"]) assert.equal(meetAsk(t)?.do, "leave", t);
  assert.equal(meetAsk("come closer", "ada", true)?.do, "close");
  assert.equal(meetAsk("come closer", "ada", false), null, "on the desktop that is a walk");
  assert.equal(meetAsk("step back a bit", "ada", true)?.do, "body");
  for (const t of ["take a selfie", "take a picture of yourself", "save a photo of Mint", "take another selfie please"]) assert.equal(meetAsk(t)?.do, "picture", t);
});

test("asked to change: clothes, the place, the voice", () => {
  for (const [t, w] of [["wear the green one", "forest"], ["put on something red", "wine"], ["change into your navy jacket", "navy"], ["wear your usual clothes", "usual"], ["can you wear the plum outfit?", "plum"], ["put on the grey jacket", "slate"]]) assert.equal(meetAsk(t)?.do, `outfit:${w}`, t);
  assert.equal(meetAsk("change your clothes")?.do, "outfit:next");
  assert.match(meetAsk("wear the green one")?.say, /deep green jacket and sand-coloured trousers/);
  assert.match(meetAsk("wear the green one", "mint")?.say, /deep green hoodie, sand-coloured joggers/);
  assert.equal(meetAsk("change the background to the mountains")?.do, "place:mountains");
  assert.equal(meetAsk("use the living voice")?.do, "voice:");
  assert.equal(meetAsk("use Emma's voice")?.do, "voice:emma");
  assert.equal(meetAsk("change your voice to Archer")?.do, "voice:archer");
  assert.equal(meetAsk("use your natural voice")?.do, "voice:natural");
});

test("talk that only sounds like it goes on to the brain", () => {
  for (const t of ["take a screenshot", "take a picture of the document", "open Chrome", "change to the next tab", "what should I wear today", "put on some music", "put on the kettle at six", "switch to Emma's document", "meet Emma face to face on Friday", "go back", "leave", "email Grace about the voice", "wear and tear on the car", "how do I change the background of a slide"]) assert.equal(meetAsk(t), null, t);
});

test("what she has on, and what your hand did, in words", () => {
  assert.equal(outfit("nonsense").id, "usual");
  for (const o of OUTFITS) assert.ok(wearing("ada", o.id).includes("jacket") && wearing("mint", o.id).includes("hoodie"));
  const now = 1e9, t = touchedLately([{ what: "head", at: now - 1000 }, { what: "head", at: now - 900 }, { what: "hand", at: now - 100 }, { what: "cheek", at: now - 400_000 }], now);
  assert.match(t, /patted your head 2 times, and touched your hand/);
  assert.ok(!/cheek/.test(t), "what is minutes old is forgotten");
  assert.equal(touchedLately([], now), "");
});

test("a laugh stays where it belongs in the words, and never shows on screen", () => {
  let text = "";
  const ex = [], p = new ExpressionParser((t) => (text += t), (k, v) => ex.push(`${k}:${v}`));
  for (const c of "No way. [[sound:laugh]] Tell me [[mood:joy]]more. [[sound:burp]][[gesture:laugh]]") p.push(c);
  p.end();
  assert.equal(text, `No way. ${inline("laugh")} Tell me more. ${inline("laugh")}`);
  assert.deepEqual(ex, ["mood:joy", "gesture:laugh"]);
  assert.equal(stripExpressions(text), "No way. Tell me more.");
  const plain = new SpeechGate(SPEAK_DEFAULTS), alive = new SpeechGate({ ...SPEAK_DEFAULTS, sounds: true });
  assert.equal(plain.push(`No way. ${inline("laugh")} Tell me.`), "No way. Tell me.");
  assert.equal(alive.push(`No way. ${inline("laugh")} Tell me.`), "No way. [laugh] Tell me.");
  assert.equal(speakable(`${inline("sigh")} Long day.`), "Long day.");
});

test("written laughter is laughed, not spelled out", () => {
  assert.equal(performed("Haha! You did it."), "[laugh] You did it.");
  assert.equal(performed("*sighs* It's been a week."), "[sigh] It's been a week.");
  assert.equal(performed("Hahaha, hehehe. Stop it."), "[laugh] Stop it.");
  assert.equal(performed("Have a hat, Hannah."), "Have a hat, Hannah.");
  assert.equal(performed("The dog has a chat."), "The dog has a chat.");
  assert.equal(noSounds("[laugh] Oh, [sigh] well."), "Oh, well.");
  assert.equal(forVoice("[[sound:gasp]]").trim(), "[gasp]");
  assert.deepEqual(pieces("Hi. [laugh] So nice."), [{ text: "Hi." }, { sound: "laugh" }, { text: "So nice." }]);
});

test("text for the living voice: words cut the likeliest way, unknown letters by their bytes", () => {
  const v = [["<unk>", 0], ["<s>", 0], ["</s>", 0], ["<pad>", 0], ["▁", -3], ["▁he", -2], ["llo", -2], ["▁hello", -3.5], ["l", -5], ["o", -5], ["h", -6], ["e", -6], ["<0xC3>", -9], ["<0xA9>", -9]];
  const t = new Tokenizer({ model: { vocab: v, unk_id: 0 } });
  assert.deepEqual(t.encode("hello"), [7]);
  assert.deepEqual(t.encode("hello hello"), [7, 7]);
  assert.deepEqual(t.encode("é"), [4, 12, 13]);
  assert.deepEqual(t.encode("ß"), [4, 0]);
  assert.equal(tidy("hello there,"), "Hello there.");
  assert.equal(tidy("  is it?  "), "Is it?");
  assert.equal(tidy("it’s"), "It's.");
  const words = (s) => s.split(" ").length, long = split(`${"one two three four five. ".repeat(6)}${"a, ".repeat(3)}${"six ".repeat(40)}`, words, 12);
  assert.ok(long.length > 6 && long.every((x) => words(x) <= 12), "every piece short enough");
  assert.equal(long.join(" ").replace(/[.,]/g, "").toLowerCase().split(/\s+/).filter(Boolean).length, 30 + 3 + 40, "and no word lost");
});

test("her mouth: the laugh is where the laugh is, and the words after it", async () => {
  // half a second of a word, 0.8 s of something in beats, then a word
  const rate = 24000, n = rate * 2.2, pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate, word = t < 0.45 || t > 1.65, laugh = t > 0.6 && t < 1.5 && Math.sin(t * 2 * Math.PI * 5) > 0;
    pcm[i] = (word ? 0.5 : laugh ? 0.22 : 0) * Math.sin(2 * Math.PI * 180 * t);
  }
  const s = await sounds("Mama. [laugh] Mama."), tr = byEar(s, pcm, rate);
  assert.equal(tr.acts.length, 1);
  assert.equal(tr.acts[0].what, "laugh");
  assert.ok(tr.acts[0].at > 0.4 && tr.acts[0].at < 1 && tr.acts[0].to > 1.2 && tr.acts[0].to < 1.8, JSON.stringify(tr.acts));
  assert.ok(tr.at.every((x, i) => !i || x >= tr.at[i - 1]), "in order");
  assert.ok(tr.v.every((v) => SHAPES[v]));
  assert.equal(byClock(await sounds("[sigh] Well."), 2).acts[0].what, "sigh");
  assert.equal(byClock(await sounds("Well.")).acts, undefined);
});

test("quiet before and after what she says is cut, not the breath itself", () => {
  const x = new Float32Array(48000);
  for (let i = 12000; i < 30000; i++) x[i] = Math.sin(i) * 0.02;
  const y = trim(x);
  assert.ok(y.length > 18000 && y.length < 24000, String(y.length));
  assert.equal(trim(new Float32Array(500)).length, 500);
});

test("half precision is written out in full, in the order of the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-bf-")), file = join(dir, "m.safetensors"), bin = join(dir, "sound.bin");
  const head = Buffer.from(JSON.stringify({ "mimi.decoder.b": { dtype: "BF16", shape: [2], data_offsets: [0, 4] }, "flow_lm.x": { dtype: "F32", shape: [1], data_offsets: [4, 8] }, "mimi.quantizer.a": { dtype: "BF16", shape: [1], data_offsets: [8, 10] }, "mimi.encoder.no": { dtype: "BF16", shape: [1], data_offsets: [10, 12] } }));
  const len = Buffer.alloc(8);
  len.writeBigUInt64LE(BigInt(head.length));
  const data = Buffer.alloc(12);
  [0x3f80, 0xc000].forEach((v, i) => data.writeUInt16LE(v, i * 2));
  data.writeUInt16LE(0x3f00, 8);
  writeFileSync(file, Buffer.concat([len, head, data]));
  unpack(dir, file, bin);
  const b = readFileSync(bin);
  assert.deepEqual([0, 4, 8].map((i) => b.readFloatLE(i)), [1, -2, 0.5]);
  assert.equal(b.length, 12);
});

test("a download goes on where it broke off, and a wrong file is never kept", async () => {
  const body = Buffer.alloc(300_000, 7), sum = createHash("sha256").update(body).digest("hex"), asked = [];
  const srv = createServer((q, r) => {
    asked.push(q.headers.range ?? "");
    const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? "")?.[1] ?? 0);
    r.writeHead(from ? 206 : 200);
    r.end(q.url.endsWith("bad") ? Buffer.alloc(300_000, 8) : body.subarray(from));
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => srv.once("listening", ok));
  const dir = mkdtempSync(join(tmpdir(), "ada-get-")), base = `http://127.0.0.1:${srv.address().port}`, files = [{ name: "a/good", size: 300_000, sha256: sum }], told = [];
  require("node:fs").mkdirSync(join(dir, "a"));
  writeFileSync(join(dir, "a", "good.part"), body.subarray(0, 100_000));
  await getFiles({ files, dir, base, signal: new AbortController().signal, tell: (n) => told.push(n) });
  assert.deepEqual(asked, ["bytes=100000-"]);
  assert.ok(haveAll(dir, files) && told.at(-1) === 300_000);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 300);
  await assert.rejects(getFiles({ files: [{ name: "bad", size: 300_000, sha256: sum }], dir, base, signal: stop.signal, tell: () => {} }));
  assert.ok(!haveAll(dir, [{ name: "bad", size: 300_000 }]));
  srv.close();
});

test("without the model she says so and nothing is fetched behind your back", async () => {
  const l = new Lively({ dir: mkdtempSync(join(tmpdir(), "ada-liv-")), graphs: join(root, "assets", "voice", "lively"), fetch: () => assert.fail("asked the internet") });
  await l.start(false);
  assert.ok(["missing", "unsupported"].includes(l.status.state), l.status.state);
  await assert.rejects(l.say("Hello", "grace"));
  assert.ok(LIVELY_FILES.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)), "every file has its checksum");
  assert.ok(LIVELY_VOICES.every((v) => LIVELY_FILES.some((f) => f.name === `voices/${v}.safetensors`)));
});

test("the graphs hold no weights of their own", () => {
  for (const g of ["speak", "sound"]) assert.ok(readFileSync(join(root, "assets", "voice", "lively", `${g}.onnx`)).length < 500_000, g);
});

test("only a voice that can laugh is told about laughing", () => {
  const c = (engine) => ({ id: "ada", name: "ADA", persona: { role: "assistant", description: "", traits: [], speakingStyle: "Brief.", expertise: [], boundaries: "" }, voice: { engine }, tools: [], memory: {} });
  const say = (e) => systemPrompt({ me: c(e), others: [], memories: [], summary: "", turns: [], now: new Date() });
  assert.match(say("lively"), /\[\[sound:laugh\]\]/);
  assert.doesNotMatch(say("kokoro"), /\[\[sound:/);
});
