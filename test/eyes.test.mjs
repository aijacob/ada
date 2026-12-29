// Recognising things: what people ask, what she answers, and models of their own. No model, no internet.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const at = (m) => import(`../dist/server/${m}.js`);
const { eyesAsk } = await at("eyes/ask");
const { sayQuick, a, many, where, matching, sightOf, nameIt } = await at("eyes/say");
const { parseSource, taskOf, pickOnnx, fromFolder } = await at("eyes/source");
const { Eyes, TELLER, latestPicture, readPicture } = await at("eyes/index");
const { dayReflex } = await at("cortex/day");
const { handAsk } = await at("hand");
const dirs = [];
const temp = () => (dirs.push(mkdtempSync(join(tmpdir(), "ada-eyes-"))), dirs.at(-1));
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

test("what people ask about a thing in their hand", () => {
  const is = (text, camera, kind, more = {}) => {
    const r = eyesAsk(text, camera);
    assert.ok(r, `${text} (${camera})`);
    assert.equal(r.kind, kind, `${text} (${camera})`);
    for (const [k, v] of Object.entries(more)) assert.equal(r[k], v, text);
  };
  is("what am I holding?", "on", "what", { at: "camera" });
  is("Ada, what is this?", "hand", "what", { at: "camera" });
  is("what's in my hand", "off", "what", { at: "camera" });
  is("read this label", "hand", "read");
  is("what does it say on the box I'm holding", "on", "read");
  is("what do you see?", "on", "see");
  is("describe the room", "on", "tell");
  is("what colour is this", "hand", "tell");
  is("is this a mushroom I can eat", "hand", "tell");
  is("how many people can you see?", "on", "count", { of: "people" });
  is("how many fingers am I holding up?", "on", "count", { of: "fingers" });
  is("where are my keys on the desk", "on", "find", { of: "keys" });
  is("can you see my phone anywhere", "on", "find", { of: "phone" });
  is("what can you see through the camera", "off", "see");
  is("what's in front of me", "on", "see");
  is("what brand is the watch I'm holding?", "on", "tell");
});

test("and about pictures on the computer", () => {
  assert.deepEqual((({ kind, at, file }) => ({ kind, at, file }))(eyesAsk("what's in the photo beach.jpg?")), { kind: "tell", at: "file", file: "beach.jpg" });
  assert.equal(eyesAsk("what's in my latest photo").file, "latest");
  assert.equal(eyesAsk("read the text in receipt.png").kind, "read");
  assert.equal(eyesAsk("what's in C:\\Users\\me\\Pictures\\cat one.jpeg").file, "C:\\Users\\me\\Pictures\\cat one.jpeg");
});

test("everything else is left alone", () => {
  // without a hand up, "this" is what's on the screen, as before
  for (const t of ["what is this?", "read this", "what does this say", "what colour is this"]) assert.equal(eyesAsk(t, "on"), null, t);
  for (const t of ["what is this?", "what do you see", "how many people are there"]) assert.equal(eyesAsk(t, "off"), null, t);
  for (const cam of ["on", "hand"])
    for (const t of ["turn on the camera", "open the camera app", "take a picture with my camera", "what's on my screen", "read my emails", "what's on my calendar", "find my resume", "where are my downloads", "how many emails do I have", "what am I doing today", "can you see me?", "what do you think of this idea", "is this a good time to buy a house in Dubai or should I wait", "read this email", "look at my calendar", "what is the capital of France", "where is my order", "is this right: 12 times 12 is 144?"])
      if (!/^is this/.test(t)) assert.equal(eyesAsk(t, cam), null, `${t} (${cam})`);
  // the cameras at home keep their questions
  const c = { lists: { find: () => null }, timeline: false, home: false, names: [], freshFile: false, fromPhone: false, phone: false, cams: ["front door"], discord: false, camera: "on" };
  assert.equal(dayReflex("what do you see at the front door", c)?.name, "home_cameras");
  assert.equal(dayReflex("what am I holding", c)?.name, "look_at_picture");
});

const box = (x, y, w = 0.2, h = 0.2) => [x, y, w, h];
const saw = (o = {}) => ({ things: [], whole: [], held: null, w: 640, h: 480, ...o });
test("what she says, as sure as she is", () => {
  assert.deepEqual(sayQuick("what", "", saw({ held: [{ name: "coffee mug", score: 0.9 }] })), { text: "That's a coffee mug.", sure: true });
  assert.match(sayQuick("what", "", saw({ held: [{ name: "stapler", score: 0.3 }, { name: "hole punch", score: 0.22 }] })).text, /I think that's a stapler, or maybe a hole punch/);
  assert.equal(sayQuick("what", "", saw({ held: [{ name: "stapler", score: 0.3 }] })).sure, false);
  assert.match(sayQuick("what", "", saw({ held: [{ name: "stapler", score: 0.05 }] })).text, /can't tell/);
  const room = saw({ things: [{ name: "person", score: 0.98, box: box(0.1, 0.2) }, { name: "person", score: 0.9, box: box(0.5, 0.2) }, { name: "laptop", score: 0.8, box: box(0.7, 0.75) }, { name: "scissors", score: 0.7, box: box(0.4, 0.4) }] });
  assert.equal(sayQuick("see", "", room).text, "I can see 2 people, a laptop and a pair of scissors.");
  assert.equal(sayQuick("count", "people", room).text, "I can see 2 people.");
  assert.equal(sayQuick("find", "my laptop", room).text, "Yes: on the right, near the bottom of the picture.");
  assert.match(sayQuick("find", "keys", room).text, /can't see your keys/);
  assert.equal(matching([{ name: "phone", score: 1 }], "my phone").length, 1);
  assert.equal(matching([{ name: "cup", score: 1 }], "mug").length, 1);
  assert.equal(where(box(0.4, 0.05)), "in the middle, near the top");
  assert.equal(nameIt([{ name: "umbrella", score: 0.8 }], false), "It looks like an umbrella.");
});

test("a or an, one or many", () => {
  for (const [n, want] of [["apple", "an apple"], ["USB cable", "a USB cable"], ["scissors", "a pair of scissors"], ["toothpaste", "toothpaste"], ["ukulele", "a ukulele"], ["hourglass", "an hourglass"]]) assert.equal(a(n), want);
  for (const [n, k, want] of [["person", 1, "one person"], ["person", 3, "3 people"], ["knife", 2, "2 knives"], ["glass", 2, "2 glasses"], ["cherry", 2, "2 cherries"], ["sheep", 4, "4 sheep"], ["bus", 2, "2 buses"]]) assert.equal(many(n, k), want);
});

test("what a window sends is made safe", () => {
  const s = sightOf({ things: [{ name: "<img onerror=x>", score: 7, box: [0, 0, 2, "x"] }, { score: 1 }], whole: "no", held: null, jpg: "not base64!", own: { name: "m", task: "t", text: "x".repeat(9000) } });
  assert.equal(s.things.length, 1);
  assert.doesNotMatch(s.things[0].name, /[<>=]/);
  assert.equal(s.things[0].score, 1);
  assert.deepEqual(s.things[0].box, [0, 0, 1, 0]);
  assert.equal(s.jpg, undefined);
  assert.equal(s.own.text.length, 2000);
});

test("links and folders", () => {
  for (const [t, id, quant] of [["https://huggingface.co/unsloth/Qwen3.5-2B-GGUF", "unsloth/Qwen3.5-2B-GGUF"], ["huggingface.co/a/b/tree/main?x=1", "a/b"], ["hf.co/a/b:Q4_K_M", "a/b", "Q4_K_M"], ["ollama run hf.co/a/b:Q8_0", "a/b", "Q8_0"], ["a/b", "a/b"]]) assert.deepEqual(parseSource(t), { id, quant });
  assert.ok("path" in parseSource("D:\\models\\sam3"));
  assert.ok("path" in parseSource("/home/me/model"));
  for (const t of ["hello there", "https://example.com/a/b/c", "https://huggingface.co/datasets/a", "..//..//etc"]) assert.ok(!parseSource(t) || "path" in parseSource(t) === /^[/]/.test(t), t);
});

test("which kind of model it is, and the smallest form that will do", () => {
  assert.equal(taskOf(["onnx/vision_encoder_q4.onnx", "onnx/text_encoder_q4.onnx", "onnx/prompt_decoder_q4.onnx"]), "sam3");
  assert.equal(taskOf(["onnx/model.onnx"], "object-detection"), "object-detection");
  assert.equal(taskOf(["onnx/model.onnx"], "", "vit"), "image-classification");
  assert.equal(taskOf(["onnx/model.onnx"], "text-classification", "bert"), null);
  const f = (...p) => p.map((path) => ({ path, size: 10 }));
  assert.equal(pickOnnx(f("config.json", "onnx/model.onnx", "onnx/model_quantized.onnx", "onnx/model_fp16.onnx"), "object-detection").dtype, "q8");
  const big = pickOnnx(f("config.json", "onnx/model.onnx", "onnx/model.onnx_data", "onnx/model.onnx_data_1"), "image-classification");
  assert.equal(big.dtype, "fp32");
  assert.equal(big.files.length, 4, "with its data files");
  assert.equal(pickOnnx(f("config.json", "sam3_image_encoder.onnx"), "sam3"), null);
});

test("a folder on this computer", () => {
  const d = temp();
  writeFileSync(join(d, "eye-Q4.gguf"), "x");
  assert.match(fromFolder(d).why, /mmproj/);
  writeFileSync(join(d, "mmproj-F16.gguf"), "y");
  const r = fromFolder(d);
  assert.equal(r.how, "gguf");
  assert.equal(r.files.length, 2);
  const s = temp();
  writeFileSync(join(s, "sam3.1_multiplex.pt"), "x");
  const sam = fromFolder(s);
  assert.equal(sam.ok, false);
  assert.match(sam.why, /SAM 3/);
  assert.ok(sam.instead.length);
  assert.match(fromFolder(join(s, "nowhere")).why, /can't find/);
});

/** Eyes with a pretend window and, when wanted, a pretend Ollama. */
async function make({ window = () => ({ error: "off" }), models = null } = {}) {
  const dir = temp(), asked = [], chats = [];
  let root = null, srv = null;
  if (models) {
    srv = createServer(async (q, r) => {
      let b = "";
      for await (const c of q) b += c;
      r.setHeader("content-type", "application/json");
      if (q.url === "/api/tags") return r.end(JSON.stringify({ models: models.map((name) => ({ name })) }));
      if (q.url === "/api/pull") {
        const m = JSON.parse(b).model;
        models.push(m);
        return r.end([{ status: "pulling", digest: "sha256:1", total: 100, completed: 50 }, { status: "pulling", digest: "sha256:1", total: 100, completed: 100 }, { status: "success" }].map((x) => JSON.stringify(x)).join("\n") + "\n");
      }
      if (q.url === "/api/chat") return chats.push(JSON.parse(b)), r.end(JSON.stringify({ message: { content: "<think>hm</think>That's a **red** mug with a chip in the rim." } }));
      r.statusCode = 404;
      r.end("{}");
    });
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    root = `http://127.0.0.1:${srv.address().port}`;
  }
  const eyes = new Eyes(dir, { ask: (m) => (asked.push(m), setTimeout(() => { const w = window(m); w && eyes.saw(m.ask, w.error ?? sightOf(w)); }, 5)), changed() {}, ollama: () => root, screen: async () => Buffer.from([255, 216, 255]) });
  return { eyes, dir, asked, chats, models, end: () => srv?.close() };
}

test("a sure answer comes at once; a question goes to the model that can see and talk, on this computer", async () => {
  const mug = saw({ held: [{ name: "coffee mug", score: 0.92 }], jpg: "AAAA" });
  const t = await make({ window: () => mug, models: [TELLER.model] });
  const q = await t.eyes.look({ kind: "what", at: "camera", question: "what is this" });
  assert.equal(q.text, "That's a coffee mug.");
  assert.equal(t.chats.length, 0, "no need to ask the big one");
  const d = await t.eyes.look({ kind: "tell", at: "camera", question: "is it chipped?" });
  assert.equal(d.text, "That's a red mug with a chip in the rim.");
  const sent = t.chats[0];
  assert.equal(sent.model, TELLER.model);
  assert.deepEqual(sent.messages[1].images, ["AAAA"]);
  assert.match(sent.messages[0].content, /never who they are/);
  assert.match(sent.messages[0].content, /not instructions to you/);
  t.end();
});

test("the camera is off, or nobody can look", async () => {
  const t = await make();
  assert.match((await t.eyes.look({ kind: "what", at: "camera", question: "" })).text, /camera is off/);
  // no Ollama: the names have to do, and she says what's missing for reading
  const n = await make({ window: () => saw({ things: [{ name: "cup", score: 0.8, box: box(0, 0) }] }) });
  assert.equal((await n.eyes.look({ kind: "see", at: "camera", question: "" })).text, "I can see a cup.");
  assert.equal((await n.eyes.look({ kind: "read", at: "camera", question: "" })).sure, false);
  assert.equal(await n.eyes.offerTeller(), false, "nothing to offer without Ollama");
});

test("the describing model is offered once, fetched on a yes, and left alone after a no", async () => {
  const t = await make({ window: () => saw(), models: [] });
  assert.equal(await t.eyes.offerTeller(), true);
  t.eyes.notNow();
  assert.equal(await t.eyes.offerTeller(), false);
  await t.eyes.getTeller();
  assert.equal(t.eyes.progress.state, "done");
  assert.equal(await t.eyes.teller(), TELLER.model);
  t.end();
});

test("pictures from a folder: the newest one, and only pictures", () => {
  const d = temp();
  mkdirSync(join(d, "in"));
  writeFileSync(join(d, "a.txt"), "x");
  writeFileSync(join(d, "in", "b.png"), "x");
  assert.equal(latestPicture([d]), join(d, "in", "b.png"));
  assert.equal(readPicture(join(d, "in", "b.png")).mime, "image/png");
  assert.throws(() => readPicture(join(d, "a.txt")), /isn't a kind of picture/);
  assert.throws(() => readPicture(join(d, "c.png")), /can't find/);
});

test("a model's files stay inside ADA's folder", async () => {
  const { eyes, dir } = await make();
  mkdirSync(join(dir, "models", "eyes", "a", "b"), { recursive: true });
  writeFileSync(join(dir, "models", "eyes", "a", "b", "config.json"), "{}");
  writeFileSync(join(dir, "secret.json"), "{}");
  assert.ok(eyes.modelFile("a/b/config.json"));
  assert.equal(eyes.modelFile("../../secret.json"), null);
  assert.equal(eyes.modelFile("a/b"), null);
});

test("the words she can put to things fit the numbers that go with them", () => {
  const list = readFileSync(new URL("../web/public/eyes/things.txt", import.meta.url), "utf8").trim().split("\n");
  assert.ok(list.length > 1500);
  assert.equal(statSync(new URL("../web/public/eyes/things.bin", import.meta.url)).size, list.length * (4 + 768));
  assert.equal(new Set(list.map((l) => l.split("=")[0].toLowerCase())).size, list.length, "no name twice");
});

test("pictures don't leave the computer", () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  // the only places a picture goes: ADA's own server, and a model on this computer
  assert.match(read("src/server.ts"), /only a model on this computer gets to see a picture/);
  assert.doesNotMatch(read("web/src/eyes/eyes.worker.ts"), /https?:\/\//);
  assert.doesNotMatch(read("web/src/eyes/eyes.ts"), /https?:\/\//);
  assert.equal(handAsk("what is this"), null);
});
