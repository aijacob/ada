// Her mind: reading chats from elsewhere, keeping and finding them, and a network that really learns.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deflateRawSync } from "node:zlib";

const at = (m) => import(new URL(`../dist/server/${m}.js`, import.meta.url));
const { readChats } = await at("mind/imports");
const { Library, cut } = await at("mind/library");
const { Net, Tape, Teacher, dice } = await at("mind/net");
const { SEEDS } = await at("mind/seeds");
const { PLATFORM_TOOLS } = await at("platform/tools");
const { TOOL_DEFS } = await at("cortex/tools");
const buf = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x));

/** A zip with one or more files, the way an export arrives. */
function zip(files) {
  const parts = [], dir = [];
  let pos = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), d = deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0), h.writeUInt16LE(8, 8), h.writeUInt32LE(d.length, 18), h.writeUInt32LE(raw.length, 22), h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0), c.writeUInt16LE(8, 10), c.writeUInt32LE(d.length, 20), c.writeUInt32LE(raw.length, 24), c.writeUInt16LE(n.length, 28), c.writeUInt32LE(pos, 42);
    parts.push(h, n, d), dir.push(c, n), (pos += 30 + n.length + d.length);
  }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0), end.writeUInt16LE(Object.keys(files).length, 8), end.writeUInt16LE(Object.keys(files).length, 10), end.writeUInt32LE(cd.length, 12), end.writeUInt32LE(pos, 16);
  return Buffer.concat([...parts, cd, end]);
}

test("chats from ChatGPT, Claude, WhatsApp, Telegram and a note", () => {
  const gpt = [{ id: "g1", title: "Heat pumps", create_time: 1773300000, current_node: "c", mapping: { a: { id: "a", parent: null, message: null }, b: { id: "b", parent: "a", message: { author: { role: "user" }, create_time: 1773300000, content: { content_type: "text", parts: ["What does a heat pump cost?"] } } }, c: { id: "c", parent: "b", message: { author: { role: "assistant" }, create_time: 1773300010, content: { content_type: "text", parts: ["Around nine thousand."] } } } } }];
  const [g] = readChats("export.zip", zip({ "conversations.json": JSON.stringify(gpt), "user.json": "{}" }));
  assert.deepEqual([g.from, g.title, g.turns.map((t) => t.who).join()], ["ChatGPT", "Heat pumps", "you,them"]);
  const [c] = readChats("conversations.json", buf([{ uuid: "x", name: "Trip", chat_messages: [{ sender: "human", text: "Plan three days in Kochi", created_at: "2026-03-01T10:00:00Z" }, { sender: "assistant", text: "Day one: the fort.", created_at: "2026-03-01T10:00:05Z" }] }]));
  assert.deepEqual([c.from, c.turns.length], ["Claude", 2]);
  const [w] = readChats("WhatsApp Chat with Meera.txt", buf("12/03/2026, 14:02 - Meera: did you book it?\n12/03/2026, 14:03 - Athul: Yes\nfor Thursday\n12/03/2026, 14:04 - Meera: <Media omitted>"));
  assert.deepEqual([w.from, w.title, w.turns.length, w.turns[1].text], ["WhatsApp", "Meera", 2, "Yes\nfor Thursday"]);
  assert.equal(new Date(w.turns[0].at).getMonth(), 2, "the twelfth of March, not the third of December");
  const [t] = readChats("result.json", buf({ name: "Ravi", type: "personal_chat", messages: [{ type: "message", date: "2026-02-01T09:00:00", from: "Ravi", text: ["see ", { type: "link", text: "this" }] }, { type: "message", date: "2026-02-01T09:01:00", from: "Athul", text: "nice" }] }));
  assert.deepEqual([t.from, t.turns[0].text], ["Telegram", "see this"]);
  assert.equal(readChats("ideas.md", buf("The houseboat needs a new pump before May.\n\nAsk Dad."))[0].from, "Notes");
  assert.throws(() => readChats("broken.json", buf('[{"mapping": {')), /damaged/);
});

test("everything said is kept, found again, and really gone when forgotten", () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-mind-")), lib = new Library(dir), day = 86_400_000, now = Date.now();
  const chat = (id, from, title, ...says) => ({ id, from, title, turns: says.map((text, i) => ({ who: i % 2 ? "them" : "you", text, at: now - 30 * day + i * 1000 })) });
  assert.ok(lib.add(chat("a", "WhatsApp", "Meera", "The boiler man wants 340 for the pump, my card is 4111 1111 1111 1111", "That is a lot of money for a pump")) > 0);
  lib.add(chat("b", "ChatGPT", "Houseboat", "How do I winterise a houseboat in Kochi properly?", "Drain the pipes first, then cover the engine."));
  assert.equal(lib.add(chat("b", "ChatGPT", "Houseboat", "How do I winterise a houseboat in Kochi properly?", "Drain the pipes first, then cover the engine.")), 0, "the same chat twice adds nothing");
  assert.match(lib.search("boiler pump", null, 3)[0].text, /340/);
  assert.doesNotMatch(readFileSync(join(dir, "mind", "said.jsonl"), "utf8"), /4111/, "card numbers are never written down");
  // it is all still there after a restart
  assert.equal(new Library(dir).count, lib.count);
  lib.forget({ from: "WhatsApp" });
  assert.doesNotMatch(readFileSync(join(dir, "mind", "said.jsonl"), "utf8"), /boiler/, "its words left the disk");
  assert.match(lib.search("houseboat", null, 3)[0].text, /houseboat/);
  lib.clear();
  assert.equal(lib.count, 0);
  assert.ok(cut(chat("z", "ADA", "long", ...Array.from({ length: 30 }, (_, i) => `sentence number ${i} about something`))).length > 3);
});

test("the network's arithmetic is right: every gradient against a measured one", () => {
  const rnd = dice(3), vec = () => { const v = Float32Array.from({ length: 24 }, () => rnd() - 0.5), s = Math.sqrt(v.reduce((n, x) => n + x * x, 0)); return v.map((x) => x / s); };
  const net = new Net({ input: 24, width: 10, layers: 2, heads: 2, tools: 6 }, 5);
  for (const n of ["ask", "tool", "next", "like", "likeLong"]) net.p.get(n).d.forEach((_, i, a) => (a[i] = (rnd() - 0.5) * 0.3));
  const l = { moment: { said: [vec(), vec(), vec()], by: [0, 1, 0], at: 1_770_000_000_000 }, tool: 2, memories: { vecs: [vec(), vec(), vec(), vec()], used: [1] }, next: { vecs: [vec(), vec(), vec()], right: 2 }, answer: { vec: vec(), long: 120, liked: 1 } };
  const t = new Tape(true);
  net.learn(t, l);
  t.backward();
  let worst = 0;
  for (const [, m] of net.p)
    for (let k = 0; k < 3; k++) {
      const i = Math.floor(rnd() * m.d.length), e = 2e-3, o = m.d[i];
      m.d[i] = o + e;
      const a = net.learn(new Tape(false), l);
      m.d[i] = o - e;
      const b = net.learn(new Tape(false), l);
      m.d[i] = o;
      const num = (a - b) / 2 / e, got = m.g?.[i] ?? 0;
      worst = Math.max(worst, Math.abs(num - got) / (Math.abs(num) + Math.abs(got) + 4e-3));
    }
  assert.ok(worst < 0.06, `off by ${worst}`);
});

test("it learns: after a few rounds it knows what it was shown, and survives being saved", () => {
  const rnd = dice(9), vec = () => { const v = Float32Array.from({ length: 24 }, () => rnd() - 0.5), s = Math.sqrt(v.reduce((n, x) => n + x * x, 0)); return v.map((x) => x / s); };
  const net = new Net({ input: 24, width: 12, layers: 1, heads: 2, tools: 4 }, 2), lessons = Array.from({ length: 12 }, (_, i) => ({ moment: { said: [vec()], by: [0], at: 1_770_000_000_000 }, tool: i % 4 }));
  const loss = () => lessons.reduce((n, l) => n + net.learn(new Tape(false), l), 0) / lessons.length, before = loss(), teacher = new Teacher(net);
  for (let r = 0; r < 140; r++) {
    for (const l of lessons) { const t = new Tape(true); net.learn(t, l); t.backward(); }
    teacher.step(lessons.length);
  }
  const after = loss();
  assert.ok(after < before * 0.5, `${before} to ${after}`);
  const again = Net.load(net.save());
  assert.ok(Math.abs(lessons.reduce((n, l) => n + again.learn(new Tape(false), l), 0) / lessons.length - after) < 1e-4);
});

test("every example it starts from names a real ability", () => {
  const real = new Set([...Object.keys(TOOL_DEFS), ...Object.keys(PLATFORM_TOOLS)]), odd = [...new Set(SEEDS.map((s) => s.tool))].filter((t) => !real.has(t));
  assert.deepEqual(odd, []);
  assert.ok(SEEDS.length > 400);
  assert.equal(new Set(SEEDS.map((s) => s.say.toLowerCase())).size, SEEDS.length, "nothing twice");
  assert.ok(existsSync(new URL("../dist/server/mind/ort/ort.mjs", import.meta.url)), "the part that runs her language model is built in");
});
