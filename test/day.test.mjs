// The everyday half: lists, the briefing, the news, your day, watched pages, the home, undo, habits,
// birthdays, meeting notes, and keeping secrets from online brains. First the parts, then a running ADA.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import WebSocket from "ws";

process.env.ADA_LOG = "error";
const tmp = (p) => mkdtempSync(join(tmpdir(), `ada-${p}-`));
const home = tmp("home");
process.env.HOME = process.env.USERPROFILE = home;
const root = resolve(import.meta.dirname, "..");
const at = (p) => import(`../dist/server/${p}.js`);
const { Lists, listAsk, doneAsk, runList } = await at("platform/lists");
const { parseFeed, headlines, sayNews } = await at("hands/news");
const { newsAsk } = await at("world/news");
const { composeBrief, briefAsk } = await at("cortex/briefing");
const { Timeline, dayAsk, partOfDay, answerDay, hidden } = await at("platform/timeline");
const { Watcher, watchAsk, judgePage, pagePrice, priceNumber } = await at("platform/watch");
const { homeAsk, homeRisk } = await at("hands/home");
const { undoAsk } = await at("hands/undo");
const { Habits, routineLike } = await at("cortex/habits");
const { hideSecrets, showSecrets, veilMessages, unveiler, unveilResult } = await at("providers/veil");
const { Birthdays, birthdayAsk, runBirthday, ordinal } = await at("platform/birthdays");
const { cheerAsk, takeTurns } = await at("cortex/cheer");
const { Meetings, paragraphs, plainNotes, writeUp, meetingAsk } = await at("platform/meetings");
const { fixWords, tidySpeech } = await at("voice/words");
const { alike, voiceFrom, needed, anyonesWord } = await at("voice/whose");
const { dayReflex } = await at("cortex/day");
const { ConfigStore } = await at("config");

const noon = new Date(2026, 5, 10, 12, 0).getTime(); // a Wednesday

test("lists: understood in plain words, and only when it's a list", () => {
  assert.deepEqual(listAsk("Ada, please add milk, eggs and bread to my shopping list"), { action: "add", list: "shopping", items: ["milk", "eggs", "bread"] });
  assert.deepEqual(listAsk("add call mum and dad to my to-do list").items, ["call mum and dad"], "a to-do is one thing");
  assert.deepEqual(listAsk("ad coffee to my shopping list").items, ["coffee"], "as it's often heard");
  assert.equal(listAsk("what's on my packing list?").list, "packing");
  assert.equal(listAsk("tick off the milk").action, "done");
  for (const s of ["add Gautham to the mailing list", "put the file in my documents folder", "check the price list", "and then add it", "open my list of clients file"]) assert.equal(listAsk(s), null, s);
  const l = new Lists(tmp("lists"));
  assert.match(runList(l, { action: "add", list: "shopping", items: ["Milk", "milk", "eggs"] }), /^Added milk and eggs/);
  assert.match(runList(l, { action: "add", list: "groceries", items: ["milk"] }), /already on your shopping list/);
  assert.ok(l.find(doneAsk("I've bought the milk"), undefined, 0.8));
  assert.match(runList(l, { action: "done", query: "the milk" }), /^Ticked off milk\. 1 left/);
  assert.match(runList(l, { action: "remove", query: "caviar" }), /couldn't find/);
});

test("news: RSS and Atom, tidy titles, one story once", async () => {
  const rss = `<rss><channel><title>The Paper</title><item><title><![CDATA[Rain &amp; wind on Friday]]></title><link>https://e.com/1</link><pubDate>Wed, 10 Jun 2026 08:00:00 GMT</pubDate></item><item><title>Newer: port opens</title><link>https://e.com/2</link><pubDate>Wed, 10 Jun 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
  const items = parseFeed(rss);
  assert.deepEqual(items.map((i) => i.title), ["Newer: port opens", "Rain & wind on Friday"]);
  assert.equal(parseFeed(`<feed><title>A</title><entry><title>Hi &#8217;there&#x21;</title><link href="https://e.com/a"/><updated>2026-06-10T08:00:00Z</updated></entry></feed>`)[0].title, "Hi ’there!");
  assert.equal(parseFeed(`<rss><channel><item><title>x</title><link>javascript:alert(1)</link></item></channel></rss>`)[0].link, "");
  assert.match(sayNews(items), /^The headlines: Newer: port opens\. Rain & wind on Friday\.\n\n- /);
  assert.match(sayNews([], { failed: 2 }), /couldn't reach/);
  assert.deepEqual(newsAsk("any news about Dubai?"), { country: "dubai" });
  assert.deepEqual(newsAsk("what's the news today"), {});
  assert.equal(newsAsk("write a news article about dogs"), null);
  const r = await headlines(["http://127.0.0.1:1/none"], {});
  assert.deepEqual([r.items.length, r.failed], [0, 1]);
});

test("the briefing leaves out what isn't there", () => {
  const now = new Date(2026, 5, 10, 8, 0);
  const b = composeBrief({ now, name: "Athul", weather: "28 degrees and sunny.", events: [{ title: "Stand-up", start: now.getTime() + 3_600_000, allDay: false }, { title: "Earlier", start: now.getTime() - 3_600_000, allDay: false }], todos: ["Call the bank"], unread: 3, birthdays: "It's Mum's birthday today." });
  assert.match(b, /^Good morning, Athul\. It's Mum's birthday today\. 28 degrees and sunny\. One thing on your calendar: Stand-up at 09:00\. On your to-do list: call the bank\. 3 unread emails\./);
  assert.ok(!/news|Earlier|reminder/i.test(b));
  assert.match(composeBrief({ now }), /don't know much about your day yet/);
  for (const s of ["good morning", "Ada, brief me", "what's my day like?"]) assert.ok(briefAsk(s), s);
  for (const s of ["good morning everyone in the meeting notes", "write me a brief about cement"]) assert.ok(!briefAsk(s), s);
});

test("your day: what it says about a time, an app, a page; and what's never kept", () => {
  const p = partOfDay("at 3", new Date(2026, 5, 10, 18, 0).getTime());
  assert.equal(new Date(p.from).getHours(), 14);
  assert.equal(p.when, "around 3 pm");
  assert.equal(dayAsk("how long was I in Excel today?", noon).app, "excel");
  assert.equal(dayAsk("what should I do today"), null);
  assert.ok(hidden("Chrome", "Bank login - Google Chrome (Incognito)", []) && hidden("1Password", "Vault", []) && hidden("Word", "Payroll.docx", ["payroll"]));
  let app = { app: "EXCEL", title: "Budget.xlsx - Excel" };
  const t = new Timeline(tmp("tl"), { settings: () => ({ on: true, days: 14, hide: ["secret"] }), look: async () => app, idle: () => 0 });
  for (let i = 0; i < 90; i++) t.record("EXCEL", "Budget.xlsx - Excel", noon - 3_600_000 + i * 20_000);
  for (let i = 0; i < 30; i++) t.record("chrome", "Visa rules for Portugal - Google Chrome", noon - 1_700_000 + i * 20_000);
  t.record("notepad", "secret plan", noon - 5000);
  t.record("chrome", "New Incognito tab - Google Chrome (Incognito)", noon - 4000);
  const q = (s) => answerDay(t, dayAsk(s, noon));
  assert.match(q("how long was I in excel today"), /^You spent (?:29|30) minutes in Excel today\. Mostly Budget/);
  assert.match(q("what was that page about visa rules"), /Visa rules for Portugal/);
  assert.match(q("what did I do this morning"), /mostly in/);
  assert.ok(!JSON.stringify(t.between(0, noon + 1)).match(/secret|incognito/i));
  const n = t.between(0, noon + 1).length;
  t.forget(noon - 1_800_000, noon + 60_000);
  assert.ok(t.between(0, noon + 1).length < n && t.between(0, noon + 1).length > 0, "only the last half hour is forgotten");
});

test("watched pages: speaks up for what was asked, and nothing else", async () => {
  assert.equal(priceNumber("1.299,00"), 1299);
  assert.equal(priceNumber("AED 1,299.50"), 1299.5);
  assert.equal(pagePrice('<script type="application/ld+json">{"offers":{"price":"449.00"}}</script>', "Was 999"), 449);
  assert.deepEqual(watchAsk("watch https://shop.example/x and tell me when the price drops below 500").when, { kind: "below", price: 500 });
  assert.deepEqual(watchAsk("tell me when shop.example/x says in stock").when, { kind: "has", text: "in stock" });
  assert.equal(watchAsk("watch this page every 2 hours").everyMinutes, 120);
  assert.equal(watchAsk("watch out for the dog"), null);
  assert.equal(watchAsk("watch a film with me tonight"), null);
  const page = { title: "Lamp", text: "Lamp\nSold out", lines: ["Lamp", "Sold out"], price: 600 };
  assert.equal(judgePage({ when: { kind: "below", price: 500 }, lines: [], price: 600, title: "Lamp" }, page), null);
  const told = [];
  let now = { ...page };
  const w = new Watcher(tmp("w"), { tell: (x, what) => told.push(what), read: async () => now });
  const { watch } = await w.add({ url: "https://shop.example/x", when: { kind: "below", price: 500 } });
  assert.equal(await w.check(watch), null);
  now = { ...page, price: 449 };
  assert.ok(await w.check(watch));
  assert.equal(watch.on, false, "that was the thing you waited for");
  assert.equal(told.length, 1);
  assert.ok((await w.add({ url: "https://shop.example/x", when: { kind: "below", price: 500 } })).already, "already so: nothing to watch");
  w.stop();
});

test("the home: devices yes, the computer no, and doors ask first", () => {
  for (const s of ["turn off the kitchen lights", "Ada, set the thermostat to 22", "dim the bedroom lamp to 30%", "is the front door locked?"]) assert.ok(homeAsk(s), s);
  for (const s of ["turn off the computer", "open the garage band app please and write", "what is a light year", "lock the screen", "turn up the music"]) assert.equal(homeAsk(s), null, s);
  assert.ok(homeAsk("turn on the disco", ["disco"]));
  assert.ok(homeRisk("unlock the front door") && homeRisk("open the garage door") && homeRisk("turn off the alarm"));
  assert.ok(!homeRisk("turn off the lights") && !homeRisk("open the blinds"));
});

test("undo: hers when it's clearly hers", () => {
  assert.equal(undoAsk("undo that"), "maybe");
  assert.equal(undoAsk("put it back"), "file");
  assert.equal(undoAsk("undo the last three paragraphs"), null);
});

test("habits: four days at the same hour, asked once", () => {
  const h = new Habits(tmp("habits"));
  const day = (d, hh, mm) => new Date(2026, 5, d, hh, mm).getTime();
  assert.equal(h.note("What's the news?", day(1, 8, 30)), null);
  assert.equal(h.note("what's the news", day(1, 8, 50)), null, "twice in a day is one day");
  assert.equal(h.note("what's the news", day(2, 8, 20)), null);
  assert.equal(h.note("what's the news", day(3, 15, 0)), null);
  assert.equal(h.note("what's the news", day(4, 8, 40)), null, "one of them was in the afternoon");
  const o = h.note("what's the news", day(5, 8, 35));
  assert.equal(o.time, "08:30");
  assert.equal(h.note("what's the news", day(6, 8, 35)), null, "asked once, never again");
  assert.ok(!routineLike("delete the old reports") && !routineLike("send Gautham an email"));
});

test("secrets: a stand-in goes out, the real thing comes back", () => {
  const card = "4111 1111 1111 1111";
  const mail = `Your verification code is 493 022. Card ${card} was charged. Order 4111 1111 1111 1112. password: hunter22!`;
  const safe = hideSecrets(mail);
  assert.ok(!safe.includes("493 022") && !safe.includes(card) && !safe.includes("hunter22"), safe);
  assert.ok(safe.includes("4111 1111 1111 1112"), "not a real card number: left alone");
  assert.equal(showSecrets(safe), mail);
  assert.equal(hideSecrets("The meeting is in room 4821 on 12 June 2026"), "The meeting is in room 4821 on 12 June 2026");
  const { messages, hid } = veilMessages([{ role: "system", content: "You are ADA." }, { role: "user", content: `my card is ${card}` }, { role: "tool", content: mail, toolCallId: "x", name: "read_email" }]);
  assert.ok(hid && messages[1].content.includes(card), "what you typed yourself is yours to send");
  assert.ok(!messages[2].content.includes(card));
  const code = /‹code-\d+›/.exec(safe)[0];
  let out = "";
  const u = unveiler((d) => (out += d));
  for (const c of `It's ${code}, good luck <3`) u.push(c);
  u.end();
  assert.equal(out, "It's 493 022, good luck <3");
  assert.equal(unveilResult({ text: "", toolCalls: [{ id: "1", name: "type_text", args: { text: code, list: [code] } }] }).toolCalls[0].args.list[0], "493 022");
});

test("birthdays of people you know", () => {
  const b = new Birthdays(tmp("b"));
  assert.match(runBirthday(b, birthdayAsk("remember that my mum's birthday is on the 3rd of May")), /^Noted: My mum's birthday is 3 May/);
  assert.deepEqual(birthdayAsk("When is Gautham's birthday?"), { action: "when", who: "Gautham" });
  assert.deepEqual(birthdayAsk("whose birthday is next"), { action: "next" });
  for (const s of ["what should I get for Mum's birthday", "Gautham's birthday is going to be great", "plan a birthday party"]) assert.equal(birthdayAsk(s), null, s);
  b.set("James", { month: 6, day: 11, year: 1996 });
  assert.equal(b.line(new Date(2026, 5, 10)), "James' 30th birthday is tomorrow.");
  assert.match(b.due(new Date(2026, 5, 11)), /^It's James' 30th birthday today\.$/);
  assert.equal(b.due(new Date(2026, 5, 11, 18)), "", "said once a day");
  assert.match(runBirthday(b, { action: "forget", who: "mum" }), /^Forgotten/);
  assert.deepEqual([1, 2, 3, 11, 12, 13, 21, 111].map(ordinal), ["1st", "2nd", "3rd", "11th", "12th", "13th", "21st", "111th"]);
});

test("jokes: asked for, and none comes back before the others had their turn", () => {
  assert.equal(cheerAsk("Ada, tell me a joke"), "joke");
  assert.equal(cheerAsk("motivate me"), "lift");
  assert.equal(cheerAsk("write a joke about our CEO for the speech"), null);
  const next = takeTurns([1, 2, 3, 4]);
  assert.deepEqual([next(), next(), next(), next()].sort(), [1, 2, 3, 4]);
});

test("meeting notes: both sides, no echo, follow-ups, a Word document", async () => {
  const lines = [
    { at: 1000, who: "them", text: "Welcome everyone, let's look at the warehouse lease in Jebel Ali." },
    { at: 1400, who: "me", text: "Welcome everyone let's look at the warehouse lease in Jebel Ali" },
    { at: 9000, who: "me", text: "I'll send the signed contract by Thursday." },
    { at: 12000, who: "them", text: "We agreed to start in March." },
  ];
  const p = paragraphs(lines);
  assert.deepEqual(p.map((l) => l.who), ["them", "me", "them"], "the others, heard through your microphone, are not you");
  const plain = plainNotes(lines);
  assert.deepEqual(plain.actions, [{ who: "Me", what: "Send the signed contract by Thursday", due: "Thursday" }]);
  assert.deepEqual(plain.decisions, ["We agreed to start in March"]);
  const asked = [];
  const good = JSON.stringify({ title: "Warehouse lease", summary: "The lease starts in March.", decisions: ["Start in March"], actions: [{ who: "Me", what: "Send the contract", due: "Thursday" }, "Book the van"] });
  const n = await writeUp(lines, async (s, u) => (asked.push(u), `Here you go:\n${good}`));
  assert.equal(n.title, "Warehouse lease");
  assert.equal(n.actions[1].what, "Book the van");
  assert.match(asked[0], /\[0:09\] Me: I'll send/);
  assert.equal((await writeUp(lines, async () => "no idea")).title, "Meeting", "a brain that doesn't answer properly: the plain notes");
  const long = Array.from({ length: 60 }, (_, i) => ({ at: i * 61_000, who: i % 2 ? "me" : "them", text: `Point ${i} about the budget and the schedule for the year.` }));
  asked.length = 0;
  await writeUp(long, async (s, u) => (asked.push(u), asked.length < 4 ? "notes" : good), 1500);
  assert.ok(asked.length > 3 && asked.every((a) => a.length < 2500), "a long one is read in parts");
  const dir = tmp("docs");
  const m = new Meetings(tmp("m"), () => dir);
  const live = m.start();
  assert.equal(m.add(live.id, lines), 4);
  assert.equal(m.add("m_other", lines), -1);
  const done = await m.end(live.id, async () => good);
  assert.match(done.file, /Warehouse lease\.docx$/);
  assert.equal(readFileSync(done.file).subarray(0, 2).toString(), "PK");
  assert.equal(await m.end(m.start().id, async () => good), null, "nobody spoke: no document");
  assert.equal(m.list().length, 1);
  for (const s of ["take meeting notes", "Ada, start taking notes for this meeting"]) assert.equal(meetingAsk(s), "start", s);
  for (const s of ["the meeting is over", "stop taking notes", "end the meeting"]) assert.equal(meetingAsk(s), "stop", s);
  for (const s of ["start the meeting report", "take a note", "read my meeting notes"]) assert.equal(meetingAsk(s), null, s);
});

test("your words, and dictation without the ums", () => {
  const w = [{ hear: "got them, gotham", write: "Gautham" }, { hear: "", write: "Old Port" }];
  assert.equal(fixWords("Email got them about old port today", w), "Email Gautham about Old Port today");
  assert.equal(fixWords("we have forgotten them", w), "we have forgotten them");
  assert.equal(fixWords("cost is $5", [{ hear: "cost", write: "$& price" }]), "$& price is $5");
  assert.equal(tidySpeech("Um, I I think the the plan is, uh, good."), "I think the plan is, good.");
  assert.equal(tidySpeech("It was very very good, and that that said"), "It was very very good, and that said");
});

test("whose voice: like yours or not, and stop is everybody's word", () => {
  const you = [1, 0.1, 0, 0.2], also = [0.9, 0.2, 0.1, 0.1], other = [0, 1, 0.3, -0.5];
  assert.ok(alike(you, also) > 0.95 && alike(you, other) < 0.2);
  assert.equal(voiceFrom([you, also, other]), null, "three samples that aren't one person");
  assert.equal(voiceFrom([you]), null);
  assert.ok(alike(voiceFrom([you, also, you]), you) > 0.98);
  assert.ok(needed(0.5) < needed(1) && needed(1) < needed(3) && needed(3, "strict") > needed(3));
  assert.ok(anyonesWord("Stop.") && anyonesWord("Ada, stop it") && !anyonesWord("stop the car and buy milk") && !anyonesWord("yes"));
});

test("what isn't an everyday request goes on to the brain", () => {
  const c = { lists: { find: () => null }, timeline: false, home: true, names: [], freshFile: false, fromPhone: false, phone: true, discord: true };
  for (const s of ["write an email to Gautham about the lease", "undo that", "what did I do today", "open Chrome", "I've finished the report", "send me an email", "send that to my phone", "how is the weather", "post the letter tomorrow"]) assert.equal(dayReflex(s, c), null, s);
  assert.deepEqual(dayReflex("post on discord in announcements: we're closed on Friday", c), { name: "post_to_server", args: { channel: "announcements", text: "We're closed on Friday" } });
  assert.deepEqual(dayReflex("how's my server doing?", c), { name: "my_server", args: {} });
  assert.deepEqual(dayReflex("send the price list to my phone", c), { name: "send_to_phone", args: { file: "price list" } });
  assert.deepEqual(dayReflex("forget what I did in the last 30 minutes", { ...c, timeline: true }), { name: "my_day", args: { forget: 30 } });
});

test("settings from before: “good morning” becomes the briefing, unless you had changed it", () => {
  const old = (steps) => {
    const d = tmp("cfg");
    writeFileSync(join(d, "config.json"), JSON.stringify({ migrated: 2, commands: [{ id: "good-morning", phrases: ["good morning"], steps, reply: "", enabled: true }] }));
    return new ConfigStore(d).get().commands.find((c) => c.id === "good-morning").steps.map((s) => s.action);
  };
  assert.deepEqual(old([{ action: "calendar", args: { range: "today" } }, { action: "check_email", args: { unread: "true" } }]), ["briefing"]);
  assert.deepEqual(old([{ action: "open_app", args: { name: "chrome" } }]), ["open_app"]);
});

/* ---------------- a running ADA, with a stand-in for Home Assistant and an online brain ---------------- */

let ha, app, base, ws;
const commands = [];
const asked = [];
const say = (text, ok) =>
  new Promise((done) => {
    const seen = [];
    const h = (raw) => {
      const e = JSON.parse(raw);
      seen.push(e);
      if (e.type === "approval") ws.send(JSON.stringify({ type: "approve", id: e.id, ok }));
      if (e.type === "done" || (e.type === "say" && !seen.some((x) => x.type === "route"))) {
        ws.off("message", h);
        done(Object.assign(seen, { text: seen.filter((x) => x.type === "reply" || x.type === "say").map((x) => x.text).join(" ") }));
      }
    };
    ws.on("message", h);
    ws.send(JSON.stringify({ type: "say", sceneId: "solo", text }));
  });
const api = async (path, method = "GET", body) => (await fetch(`${base}/api/${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) })).json();

before(async () => {
  ha = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const reply = (j, s = 200) => (res.writeHead(s, { "content-type": "application/json" }), res.end(JSON.stringify(j)));
    if (req.url.startsWith("/v1/")) {
      asked.push(raw);
      const code = /‹code-\d+›/.exec(raw)?.[0] ?? "nothing";
      if (JSON.parse(raw).stream) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        for (const p of ["The code is ", code.slice(0, 3), code.slice(3), "."]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`);
        return res.end("data: [DONE]\n\n");
      }
      return reply({ choices: [{ message: { content: `The code is ${code}.` } }] });
    }
    if (req.url === "/feed") return res.end(`<rss><channel><title>Port News</title><item><title>Harbour opens new pier</title><link>https://e.com/1</link></item></channel></rss>`);
    if (req.url === "/page") return res.setHeader("content-type", "text/html"), res.end(`<title>Lamp shop</title><p>Brass lamp</p><p>Sold out</p>`);
    if (req.headers.authorization !== "Bearer ha") return reply({}, 401);
    if (req.url === "/api/states") return reply([{ entity_id: "light.kitchen", state: "on", attributes: { friendly_name: "Kitchen" } }, { entity_id: "scene.film", state: "", attributes: { friendly_name: "Film night" } }]);
    commands.push(JSON.parse(raw).text);
    return reply({ response: { response_type: "action_done", speech: { plain: { speech: "Turned off the lights" } } } });
  });
  await new Promise((r) => ha.listen(0, "127.0.0.1", r));
  const here = `http://127.0.0.1:${ha.address().port}`;
  const { startServer } = await at("server");
  app = startServer({ host: "127.0.0.1", port: 0, dataDir: tmp("day"), rootDir: root });
  await new Promise((r) => app.server.once("listening", r));
  base = app.url;
  mkdirSync(join(home, "Documents"));
  await api("config", "PUT", {
    setupDone: true,
    brains: app.config.get().brains.map((b) => ({ ...b, enabled: b.kind === "offline" })),
    hands: { folders: [join(home, "Documents")], access: "folders" },
    day: { feeds: [`${here}/feed`] },
    smartHome: { url: here, token: "ha" },
  });
  ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  await new Promise((r) => ws.on("open", r));
});
after(() => {
  ws?.close();
  app?.shutdown();
  ha?.closeAllConnections();
  ha?.close();
});

test("“remind me” really sets a reminder", async () => {
  const r = await say("Ada, remind me to call the bank in 20 minutes");
  assert.ok(!/unknown tool/i.test(r.text), r.text);
  const t = app.automation.tasks.find((x) => /call the bank/i.test(x.name));
  assert.ok(t && Math.abs(t.nextRun - Date.now() - 20 * 60_000) < 65_000);
  assert.ok(!/unknown tool/i.test((await say("set a timer for 5 minutes")).text));
  assert.equal(app.automation.tasks.length, 2);
});

test("a round-up: to-dos, reminders and the news in one go", async () => {
  await say("add post the parcel to my to-do list");
  const r = await say("good morning");
  // (just before midnight they belong to tomorrow)
  if (new Date(Date.now() + 6 * 60_000).getDate() === new Date().getDate()) assert.match(r.text, /reminder/);
  assert.match(r.text, /On your to-do list: post the parcel/);
  assert.match(r.text, /Harbour opens new pier/);
  assert.match(r.find((e) => e.type === "tool").result, /\n\n/, "the details are for the screen");
});

test("a file, moved and put back; a folder made and unmade", async () => {
  const doc = join(home, "Documents", "note.txt");
  await app.cortex.runWorkflow("ada", [{ action: "create_file", args: { path: doc, content: "one" } }], "t");
  assert.ok(existsSync(doc));
  await app.cortex.runWorkflow("ada", [{ action: "create_folder", args: { path: join(home, "Documents", "Old") } }, { action: "move_file", args: { from: doc, to: join(home, "Documents", "Old", "note.txt") } }], "t");
  const moved = join(home, "Documents", "Old", "note.txt");
  assert.ok(existsSync(moved) && !existsSync(doc));
  assert.match((await say("put it back")).text, /^Undone\. note\.txt is back/);
  assert.ok(existsSync(doc) && !existsSync(moved));
  assert.match((await say("undo what you did")).text, /The folder Old is gone/);
  assert.ok(!existsSync(join(home, "Documents", "Old")));
});

test("the home does as told, and a door asks first", async () => {
  assert.match((await say("turn off the kitchen lights")).text, /Turned off the lights/);
  assert.deepEqual(commands, ["turn off the kitchen lights"]);
  const no = await say("unlock the front door", false);
  assert.ok(no.some((e) => e.type === "approval" && e.level === "risky"));
  assert.match(no.text, /You said no/);
  assert.equal(commands.length, 1, "nothing was sent");
  assert.equal((await api("home/check", "POST", {})).detail, "Connected: 1 light, 1 scene.");
  assert.ok(!JSON.stringify(await api("config")).includes('"ha"'));
});

test("a page to watch, by voice and in the panel", async () => {
  const url = `http://127.0.0.1:${ha.address().port}/page`;
  await say(`watch ${url} and tell me when it says in stock`);
  const { watches } = await api("watches");
  assert.equal(watches[0].title, "Lamp shop");
  assert.match(watches[0].say, /when it says "in stock", checked every hour/);
  assert.match((await say("stop watching the lamp page")).text, /stopped watching Lamp shop/);
  assert.equal((await api("watches", "POST", { url: "file:///etc/passwd" })).error?.includes("https://"), true);
});

test("an online brain never sees the code in a message, and you still get it; one at home sees it all", async () => {
  const { BrainChain, atHome } = await at("providers/chain");
  const brain = (baseUrl) => ({ id: "x", kind: "openai", label: "X", enabled: true, baseUrl, apiKey: "k", model: "m", tools: false, timeout: 10 });
  const port = ha.address().port;
  // the same address written as one number: the rules only know it isn't this computer's name
  const far = brain(`http://2130706433:${port}/v1`);
  const near = brain(`http://127.0.0.1:${port}/v1`);
  assert.ok(!atHome(far) && atHome(near) && atHome(brain("http://192.168.1.20:11434/v1")) && !atHome(brain("https://api.example.com/v1")));
  const chat = [{ role: "system", content: "You are ADA." }, { role: "user", content: "what's the code?\n\n<context>\nYour login code is 881 204\n</context>" }];
  asked.length = 0;
  let heard = "";
  await new BrainChain(() => [far], { available: () => false }).stream(chat, {}, (d) => (heard += d));
  assert.ok(!asked[0].includes("881 204") && /stands for a private number/.test(asked[0]));
  assert.equal(heard, "The code is 881 204.");
  assert.equal(await new BrainChain(() => [far], { available: () => false }).complete(chat, {}), "The code is 881 204.");
  await new BrainChain(() => [near], { available: () => false }).stream(chat, {}, () => {});
  assert.ok(asked.at(-1).includes("881 204"));
});

test("birthdays and jokes by voice, and what the panel shows", async () => {
  assert.match((await say("Gautham's birthday is 14 March")).text, /^Noted: Gautham's birthday is 14 March/);
  assert.equal((await api("birthdays")).people[0].date, "14 March");
  assert.ok((await say("tell me a joke")).text.length > 15);
  assert.match((await api("birthdays", "POST", { who: "X", date: "never" })).error, /14 March/);
});

test("meeting notes over the wire: kept as they come, offered to your to-do list", async () => {
  const m = await api("meetings/start", "POST", {});
  await api(`meetings/${m.id}/lines`, "POST", { lines: [{ at: 500, who: "me", text: "I'll book the meeting room for Monday." }, { at: 9000, who: "them", text: "Great, see you there on Monday then." }] });
  await api("config", "PUT", { brains: app.config.get().brains.map((b) => ({ ...b, enabled: b.kind === "offline" })) });
  const { meeting } = await api(`meetings/${m.id}/end`, "POST", {});
  assert.ok(existsSync(meeting.file));
  assert.match((await say("yes")).text, /on your list/);
  assert.ok(app.lists.open("to-do").some((i) => /Book the meeting room/.test(i.text) && i.from === "meeting"));
});
