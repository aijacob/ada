// ADA on the phone, against a stand-in for Telegram: only the paired phone gets an answer, risky
// things ask with buttons, and the really final ones are refused away from the computer.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import WebSocket from "ws";

process.env.ADA_LOG = "error";
const home = mkdtempSync(join(tmpdir(), "ada-phone-home-"));
mkdirSync(join(home, "Downloads"));
process.env.HOME = process.env.USERPROFILE = home;
const root = resolve(import.meta.dirname, "..");
const ME = 4242;
const updates = [];
const sent = [];
let waiting = null, uid = 0, tg, app, base;
const push = (u) => (updates.push({ update_id: ++uid, ...u }), waiting?.());
const from = { id: ME, first_name: "Athul", is_bot: false };
const text = (t, who = from, chat = { id: who.id, type: "private" }) => push({ message: { message_id: ++uid, from: who, chat, text: t } });
const wait = async (f, why, ms = 8000) => {
  for (const end = Date.now() + ms; ; ) {
    const r = await f();
    if (r) return r;
    if (Date.now() > end) throw new Error(`timed out waiting for ${why}\n${JSON.stringify(sent.slice(-4))}`);
    await new Promise((ok) => setTimeout(ok, 20));
  }
};
const reply = (re, since = 0) => wait(() => sent.slice(since).find((s) => s.method === "sendMessage" && re.test(s.body.text)), String(re));
const api = async (path, method = "GET", body) => (await fetch(`${base}/api/${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) })).json();

before(async () => {
  tg = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const done = (result, status = 200) => (res.writeHead(status, { "content-type": "application/json" }), res.end(JSON.stringify(status === 200 ? { ok: true, result } : { ok: false, description: "Unauthorized" })));
    if (req.url.startsWith("/file/bottok/")) return res.end(req.url.endsWith("note.txt") ? "hello from the phone" : "OggS");
    const m = /^\/bot([^/]+)\/(\w+)$/.exec(req.url);
    if (m?.[1] !== "tok") return done(null, 401);
    const method = m[2];
    const body = /json/.test(req.headers["content-type"] ?? "") ? JSON.parse(raw.toString() || "{}") : raw;
    if (method === "getUpdates") {
      const got = () => updates.filter((u) => u.update_id >= (body.offset ?? 0));
      if (!got().length) await new Promise((ok) => ((waiting = ok), setTimeout(ok, 400)));
      return done(got());
    }
    sent.push({ method, body });
    if (method === "getMe") return done({ username: "my_ada_bot" });
    if (method === "getFile") return done({ file_path: body.file_id === "doc" ? "documents/note.txt" : body.file_id === "bad" ? "../../etc/passwd" : "voice/a.oga" });
    return done({ message_id: ++uid });
  });
  await new Promise((r) => tg.listen(0, "127.0.0.1", r));
  process.env.ADA_TELEGRAM_API = `http://127.0.0.1:${tg.address().port}`;
  const { startServer } = await import("../dist/server/server.js");
  const data = mkdtempSync(join(tmpdir(), "ada-phone-"));
  app = startServer({ host: "127.0.0.1", port: 0, dataDir: data, rootDir: root });
  await new Promise((r) => app.server.once("listening", r));
  base = app.url;
  await api("config", "PUT", { setupDone: true, brains: app.config.get().brains.map((b) => ({ ...b, enabled: b.kind === "offline" })), hands: { folders: [home], access: "folders" }, phone: { on: true, token: "tok" } });
});
after(() => {
  app?.shutdown();
  tg?.closeAllConnections();
  tg?.close();
});

test("the token is kept to itself, and the code is shown at the computer", async () => {
  await wait(async () => (await api("phone")).bot, "the bot's name");
  const s = await api("phone");
  assert.equal(s.state, "waiting");
  assert.match(s.code, /^\d{6}$/);
  assert.ok(!JSON.stringify(await api("config")).includes('"tok"'), "never sent back to the window");
  // saving the settings again with the masked token keeps the real one
  await api("config", "PUT", { phone: (await api("config")).phone });
  assert.equal(app.config.get().phone.token, "tok");
});

test("pairing: a wrong code doesn't, a stranger's group doesn't, the right code does", async () => {
  text("000000");
  await reply(/not the code/);
  const { code } = await api("phone");
  text(code, from, { id: -5, type: "group" });
  text(code);
  await reply(/^Paired\. Hello Athul!/);
  assert.equal(app.config.get().phone.owner, ME);
  assert.equal((await api("phone")).code, "", "no code once it's paired");
});

test("everyone else hears nothing", async () => {
  const n = sent.length;
  text("what's on my to-do list", { id: 99, first_name: "Mallory", is_bot: false });
  text("what's on my to-do list", from, { id: 99, type: "private" });
  text("/start");
  await reply(/^I'm here/, n);
  assert.equal(sent.slice(n).filter((s) => s.method === "sendMessage").length, 1);
});

test("asked from the phone: an answer on the phone, with the details that are for the screen", async () => {
  let n = sent.length;
  text("add milk and eggs to my shopping list");
  await reply(/^Added milk and eggs/, n);
  n = sent.length;
  text("what's on my shopping list");
  const r = await reply(/milk and eggs/, n);
  assert.match(r.body.text, /\n\n- Milk\n- Eggs/i);
  assert.equal(app.lists.open("shopping").length, 2);
});

test("a file from the phone is saved, never over another one, and a name can't leave the folder", async () => {
  const file = { file_id: "doc", file_name: "../../note.txt", file_size: 20 };
  push({ message: { from, chat: { id: ME, type: "private" }, document: file } });
  push({ message: { from, chat: { id: ME, type: "private" }, document: file } });
  await wait(() => sent.filter((s) => /Saved on the computer/.test(s.body.text ?? "")).length === 2, "both saved");
  const names = sent.filter((s) => /Saved on the computer/.test(s.body.text ?? "")).map((s) => s.body.text.split(": ")[1]);
  assert.notEqual(names[0], names[1]);
  for (const f of names) {
    assert.ok(f.startsWith(join(home, "Downloads")), f);
    assert.equal(readFileSync(f, "utf8"), "hello from the phone");
  }
  const n = sent.length;
  push({ message: { from, chat: { id: ME, type: "private" }, voice: { file_id: "bad", file_size: 5, mime_type: "audio/ogg" } } });
  await reply(/couldn't make out that voice note/, n);
});

test("a file to the phone: only from the folders she may use", async () => {
  writeFileSync(join(home, "Downloads", "Old Port price list.pdf"), "%PDF-1.4");
  text("send the price list to my phone");
  const d = await wait(() => sent.find((s) => s.method === "sendDocument"), "the file");
  assert.match(d.body.toString("latin1"), /filename="Old Port price list\.pdf"/);
  const n = sent.length;
  text("send me /etc/passwd");
  await wait(() => sent.slice(n).find((s) => s.method === "sendMessage"), "an answer");
  assert.equal(sent.filter((s) => s.method === "sendDocument").length, 1);
});

test("a voice note is turned into words by ADA's window", async () => {
  const ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  await new Promise((r) => ws.on("open", r));
  ws.on("message", async (raw) => {
    const e = JSON.parse(raw);
    if (e.type !== "transcribe") return;
    const clip = await fetch(`${base}/api/clip/${e.id}`);
    assert.equal(clip.headers.get("content-type"), "audio/ogg");
    assert.equal(await clip.text(), "OggS");
    await api(`clip/${e.id}`, "POST", { text: "add bread to my shopping list" });
  });
  const n = sent.length;
  push({ message: { from, chat: { id: ME, type: "private" }, voice: { file_id: "v", file_size: 5, mime_type: "audio/ogg" } } });
  await reply(/^“add bread to my shopping list”/, n);
  await reply(/^Added bread/, n);
  ws.close();
});

test("something that needs a yes asks with buttons, and only that phone's tap counts", async () => {
  await api("config", "PUT", { platform: { permissions: { lists: "ask" } } });
  let n = sent.length;
  text("clear my shopping list");
  const ask = await wait(() => sent.slice(n).find((s) => s.body.reply_markup?.inline_keyboard), "the question");
  const [yes, no] = ask.body.reply_markup.inline_keyboard[0].map((b) => b.callback_data);
  const tap = (data, who) => push({ callback_query: { id: "q", from: who, data, message: { message_id: 1, chat: { id: who.id, type: "private" } } } });
  tap(yes, { id: 99 });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(app.lists.open("shopping").length, 3, "a stranger's tap does nothing");
  tap(no, from);
  await reply(/I left it/, n);
  assert.equal(app.lists.open("shopping").length, 3);
  n = sent.length;
  text("clear my shopping list");
  await wait(() => sent.slice(n).find((s) => s.body.reply_markup), "asked again");
  text("yes");
  await reply(/Going ahead/, n);
  await reply(/^Cleared your shopping list/, n);
  await api("config", "PUT", { platform: { permissions: {} } });
});

test("a yes typed on the phone doesn't answer a question that was asked at the computer", async () => {
  const ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  await new Promise((r) => ws.on("open", r));
  const seen = [];
  ws.on("message", (raw) => seen.push(JSON.parse(raw)));
  await api("config", "PUT", { platform: { permissions: { lists: "ask" } } });
  ws.send(JSON.stringify({ type: "say", sceneId: "council", text: "add salt to my shopping list" }));
  await wait(() => seen.find((e) => e.type === "approval"), "the card");
  text("yes");
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(!seen.some((e) => e.type === "approval-closed"));
  ws.send(JSON.stringify({ type: "approve", id: seen.find((e) => e.type === "approval").id, ok: false }));
  await wait(() => seen.find((e) => e.type === "approval-closed"), "closed");
  await api("config", "PUT", { platform: { permissions: {} } });
  ws.close();
});

test("closed and opened again with everything switched on: she starts, and the phone is still paired", async () => {
  await api("config", "PUT", { discord: { on: true, token: "x" }, day: { timeline: { on: true } }, smartHome: { url: "http://127.0.0.1:1", token: "h" } });
  const { startServer } = await import("../dist/server/server.js");
  const dataDir = mkdtempSync(join(tmpdir(), "ada-phone-again-"));
  writeFileSync(join(dataDir, "config.json"), JSON.stringify(app.config.get()));
  app.phone.stop();
  process.env.ADA_DISCORD_API = "http://127.0.0.1:1";
  const again = startServer({ host: "127.0.0.1", port: 0, dataDir, rootDir: root });
  await new Promise((r) => again.server.once("listening", r));
  assert.equal(again.phone.ready, true);
  assert.equal(again.discord.link.state, "connecting");
  again.shutdown();
  await api("config", "PUT", { discord: { on: false } });
  await wait(async () => (await api("phone")).state === "on", "the first one back");
});

test("a reminder reaches the phone while you're away, and unpairing ends it", async () => {
  const n = sent.length;
  app.config.update({ phone: { notify: "always" } });
  const t = app.automation.saveTask({ name: "Reminder: call the bank", characterId: "ada", schedule: { kind: "once", at: Date.now() + 3_600_000 }, action: { kind: "say", text: "Reminder: call the bank" }, deliver: "both" });
  assert.ok(t);
  await app.automation.runTaskNow(t.id);
  await reply(/call the bank/, n);
  await api("phone/unpair", "POST", {});
  assert.equal(app.config.get().phone.owner, 0);
  const m = sent.length;
  text("what's on my shopping list");
  await reply(/type the six digits/, m);
});

test("a wrong token is explained instead of tried forever", async () => {
  await api("config", "PUT", { phone: { token: "nope" } });
  const s = await wait(async () => ((await api("phone")).state === "error" ? api("phone") : null), "the error");
  assert.match(s.problem, /didn't accept that token/);
  assert.ok(existsSync(join(home, "Downloads")));
});
