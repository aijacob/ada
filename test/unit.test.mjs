import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";

const D = "../dist/server";
const { localEmbed, cosine } = await import(`${D}/memory/embed.js`);
const { MemoryStore } = await import(`${D}/memory/store.js`);
const { ExpressionParser, stripExpressions } = await import(`${D}/cortex/expression.js`);
const { parseBodyCommand } = await import(`${D}/cortex/commands.js`);
const { route, addressed } = await import(`${D}/cortex/conductor.js`);
const { reflexes } = await import(`${D}/cortex/reflexes.js`);
const { matchCommand, compile } = await import(`${D}/cortex/user-commands.js`);
const { resolveContact, findContacts } = await import(`${D}/hands/people.js`);
const { parseIcs, expand } = await import(`${D}/hands/calendar.js`);
const { allowed, findFiles } = await import(`${D}/hands/files.js`);
const { ConfigStore } = await import(`${D}/config.js`);
const { normalizeCharacter } = await import(`${D}/characters.js`);
const { BrainChain } = await import(`${D}/providers/chain.js`);
const { BrowserBridge } = await import(`${D}/providers/browser.js`);
const { OfflineProvider, toYou } = await import(`${D}/providers/offline.js`);
const { extractJson } = await import(`${D}/util/misc.js`);

const tmp = () => mkdtempSync(join(tmpdir(), "ada-test-"));

test("local embeddings put related sentences closer than unrelated ones", () => {
  const a = localEmbed("my sister lives in Kochi");
  const b = localEmbed("where does my sister live?");
  const c = localEmbed("the quarterly marketing budget");
  assert.ok(cosine(a, b) > cosine(a, c));
});

test("memory merges near-duplicates and ranks by relevance", async () => {
  const m = new MemoryStore(tmp());
  await m.add({ text: "The user's name is Athul.", scope: "shared", importance: 8 });
  const again = await m.add({ text: "The user's name is Athul.", scope: "shared", importance: 9 });
  assert.equal(again.merged, true);
  assert.equal(m.items.length, 1);
  assert.equal(m.items[0].importance, 9);
  await m.add({ text: "The user loves biryani.", scope: "shared" });
  await m.add({ text: "Secret plan only ADA knows.", scope: "character:ada" });
  const r = await m.recall("what food does the user love", { scopes: ["shared"], k: 3 });
  assert.match(r[0].text, /biryani/);
  assert.ok(!r.some((x) => x.scope === "character:ada"), "private memories stay private");
  const gone = await m.forgetMatching("loves biryani", ["shared"]);
  assert.match(gone.text, /biryani/);
  const exp = m.export();
  assert.ok(!("embedding" in exp.items[0]), "exports carry no vectors");
  const m2 = new MemoryStore(tmp());
  assert.equal(await m2.import(exp), exp.items.length);
});

test("expression tags are stripped from speech even when split across chunks", () => {
  const out = [];
  const ex = [];
  const p = new ExpressionParser((t) => out.push(t), (k, v) => ex.push(`${k}:${v}`));
  for (const chunk of ["Hello [[mo", "od:joy]] there. [", "[look:left]] ok [[bogus]] done"]) p.push(chunk);
  p.end();
  assert.equal(out.join(""), "Hello  there.  ok  done");
  assert.deepEqual(ex, ["mood:joy", "look:left"]);
  assert.equal(stripExpressions("Hi [[gesture:nod]] you ."), "Hi you.");
});

test("body commands are instant; questions are not commands", () => {
  assert.equal(parseBodyCommand("Turn your head to the right")?.value, "right");
  assert.equal(parseBodyCommand("look at me")?.value, "user");
  assert.equal(parseBodyCommand("turn around")?.value, "spin");
  assert.equal(parseBodyCommand("show me your profile")?.value, "profile");
  assert.equal(parseBodyCommand("Juno, show me your back")?.value, "back");
  assert.equal(parseBodyCommand("turn to the side")?.value, "profile");
  assert.equal(parseBodyCommand("Orion, look left")?.value, "left");
  assert.equal(parseBodyCommand("what's on the left?"), null);
  assert.equal(parseBodyCommand("lean to the right")?.value, "lean-right");
  assert.equal(parseBodyCommand("toss your hair")?.value, "hair");
});

const cast = [
  normalizeCharacter({ id: "ada", name: "ADA", persona: { expertise: ["planning", "wellbeing"] } }),
  normalizeCharacter({ id: "orion", name: "Orion", persona: { role: "strategist", expertise: ["strategy", "pricing", "business"] } }),
  normalizeCharacter({ id: "juno", name: "Juno", persona: { role: "creative", expertise: ["ideas", "names", "brainstorming", "design"] } }),
];

test("the conductor routes by name, by fit, and to everyone", () => {
  const scene = { id: "s", name: "s", characters: ["ada", "orion", "juno"], mode: "auto", maxSpeakers: 2 };
  assert.deepEqual(route("Orion, what should I charge?", scene, cast, "ada").speakers, ["orion"]);
  assert.deepEqual(route("help me brainstorm names for a brand", scene, cast, "ada").speakers, ["juno"]);
  assert.equal(route("everyone, say hi", scene, cast, "ada").speakers.length, 2);
  assert.deepEqual(route("hello", { ...scene, mode: "direct" }, cast, "orion").speakers, ["orion"]);
  assert.deepEqual(addressed("ask juno and ADA", cast).map((c) => c.id), ["juno", "ada"]);
});

test("reflexes recognise clear requests without a model", () => {
  const apps = { whatsapp: "whatsapp:", notepad: "notepad.exe" };
  assert.deepEqual(reflexes("what do I have tomorrow?", apps), [{ name: "calendar", args: { range: "tomorrow" } }]);
  assert.equal(reflexes("open whatsapp", apps)[0].name, "open_app");
  assert.equal(reflexes("open youtube.com", apps)[0].args.url, "https://youtube.com");
  assert.equal(reflexes("send a whatsapp to Gautham saying I'm late", apps)[0].name, "send_whatsapp");
  assert.equal(reflexes("email Neha about Friday saying see you then", apps)[0].args.subject, "Friday");
  assert.deepEqual(reflexes("what is love?", apps), []);
});

test("custom commands match phrases with slots, most specific first", () => {
  const commands = [
    { id: "a", enabled: true, phrases: ["email {name} saying {text}"], steps: [{ action: "say", args: {} }], reply: "" },
    { id: "b", enabled: true, phrases: ["email {name} about {subject} saying {text}"], steps: [{ action: "say", args: {} }], reply: "" },
    { id: "c", enabled: false, phrases: ["open whatsapp"], steps: [{ action: "say", args: {} }], reply: "" },
  ];
  const m = matchCommand("Hey ADA, please email GK about the invoice saying Send It Today.", commands);
  assert.equal(m.command.id, "b");
  assert.deepEqual(m.slots, { name: "GK", subject: "the invoice", text: "Send It Today" });
  assert.equal(matchCommand("open whatsapp", commands), null, "disabled commands never run");
  assert.ok(compile("open {app}").re.test("open spotify"));
});

test("contacts resolve by nickname and refuse to guess", () => {
  const contacts = [
    { id: "g", name: "Gautham Krishna", aliases: ["GK"], phone: "971500000000", email: "g@x.com" },
    { id: "n", name: "Neha Mariya", aliases: [], phone: "", email: "n@x.com" },
    { id: "n2", name: "Neha Shah", aliases: [], phone: "9710000", email: "" },
  ];
  assert.equal(resolveContact("gk", contacts, "phone").value, "971500000000");
  assert.equal(resolveContact("+971 50 123 4567", contacts, "phone").value, "971501234567");
  assert.throws(() => resolveContact("Neha", contacts, "email"), /2 contacts/);
  assert.throws(() => resolveContact("Bob", contacts, "phone"), /isn't in your contacts/);
  assert.equal(findContacts("Gautham", contacts)[0].id, "g");
});

test("calendar: time zones and weekly recurrences", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:1",
    "SUMMARY:Standup",
    "DTSTART;TZID=Asia/Dubai:20261201T093000",
    "DTEND;TZID=Asia/Dubai:20261201T094500",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:2",
    "SUMMARY:Lunch",
    "DTSTART:20261215T090000Z",
    "DTEND:20261215T100000Z",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const events = parseIcs(ics);
  const day = expand(events, new Date("2026-12-14T20:00:00Z"), new Date("2026-12-15T20:00:00Z"), "Work");
  const standup = day.find((e) => e.title === "Standup");
  assert.equal(standup.start.toISOString(), "2026-12-15T05:30:00.000Z", "09:30 Dubai is 05:30 UTC");
  assert.ok(day.some((e) => e.title === "Lunch"));
  const weekend = expand(events, new Date("2026-12-19T00:00:00Z"), new Date("2026-12-20T23:00:00Z"), "Work");
  assert.ok(!weekend.some((e) => e.title === "Standup"), "no standups at the weekend");
});

test("files: only allowed folders, never secrets", () => {
  const root = tmp();
  mkdirSync(join(root, "Documents"));
  writeFileSync(join(root, "Documents", "Athul CV 2026.txt"), "cv");
  writeFileSync(join(root, "Documents", ".env"), "KEY=1");
  writeFileSync(join(root, "Documents", "id_rsa"), "key");
  const roots = [join(root, "Documents")];
  assert.equal(findFiles("cv", roots)[0].name, "Athul CV 2026.txt");
  assert.throws(() => allowed(join(root, "Documents", ".env"), roots), /secrets/);
  assert.throws(() => allowed(join(root, "Documents", "id_rsa"), roots), /secrets/);
  const outside = tmp();
  writeFileSync(join(outside, "x.txt"), "x");
  assert.throws(() => allowed(join(outside, "x.txt"), roots), /outside the folders/);
  assert.throws(() => allowed(join(root, "Documents", "..", "..", "x.txt"), roots));
});

test("config: secrets are masked for the browser and kept on save", () => {
  const dir = tmp();
  const c = new ConfigStore(dir);
  c.update({ brains: c.get().brains.map((b) => (b.id === "groq" ? { ...b, apiKey: "gsk_secret_1234" } : b)) });
  const red = c.redacted();
  const groq = red.brains.find((b) => b.id === "groq");
  assert.equal(groq.apiKey, "••••1234");
  assert.ok(!JSON.stringify(red).includes("gsk_secret"));
  c.update({ brains: red.brains });
  assert.equal(new ConfigStore(dir).get().brains.find((b) => b.id === "groq").apiKey, "gsk_secret_1234", "masked value means unchanged");
  assert.equal(c.get().brains.at(-1).kind, "offline", "offline brain is always last");
  c.update({ hands: { apps: { evil: "calc & del C:\\" } } });
  assert.ok(!("evil" in c.get().hands.apps), "app commands with shell characters are rejected");
});

test("characters: hand-edited files can't break the app", () => {
  const c = normalizeCharacter({ name: "Nova Prime!!", appearance: { glow: 99, palette: { primary: "red" }, svgPaths: ["M0 0 L10 10", "<script>"] }, tools: ["remember", "rm_rf"] });
  assert.equal(c.id, "nova-prime");
  assert.equal(c.appearance.glow, 1);
  assert.equal(c.appearance.palette.primary, "#9b5cff");
  assert.deepEqual(c.appearance.svgPaths, ["M0 0 L10 10"]);
  assert.deepEqual(c.tools, ["remember"]);
});

test("brain chain falls through to the next brain and remembers who failed", async () => {
  const mk = (handler) =>
    new Promise((ok) => {
      const s = createServer(handler).listen(0, "127.0.0.1", () => ok(s));
    });
  const bad = await mk((_q, r) => (r.writeHead(500), r.end("boom")));
  const good = await mk((_q, r) => {
    r.writeHead(200, { "content-type": "text/event-stream" });
    r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hello" } }] })}\n\n`);
    r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: " there" } }] })}\n\n`);
    r.end("data: [DONE]\n\n");
  });
  const spec = (id, port) => ({ id, kind: "openai", label: id, enabled: true, baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: "", model: "m", tools: true, timeout: 5 });
  const specs = [spec("bad", bad.address().port), spec("good", good.address().port), { id: "offline", kind: "offline", label: "Offline", enabled: true, baseUrl: "", apiKey: "", model: "", tools: true, timeout: 5 }];
  const chain = new BrainChain(() => specs, new BrowserBridge());
  const fell = [];
  let used = "";
  let text = "";
  await chain.stream([{ role: "user", content: "hi" }], { onFallback: (f) => fell.push(f), onBrain: (s) => (used = s.id) }, (d) => (text += d));
  assert.equal(text, "Hello there");
  assert.equal(used, "good");
  assert.deepEqual(fell, ["bad"]);
  assert.equal(chain.candidates()[0].id, "good", "failed brain cools down");
  bad.close();
  good.close();
});

test("offline brain captures several facts and speaks them back in second person", async () => {
  const p = new OfflineProvider();
  const r = await p.stream([{ role: "user", content: "My name is Athul and I love food vlogging" }], { tools: [{ name: "remember" }] }, () => {});
  assert.deepEqual(r.toolCalls.map((c) => c.args.text), ["The user's name is Athul.", "The user likes food vlogging."]);
  assert.equal(toYou("The user's sister lives in Kochi."), "your sister lives in Kochi");
  assert.equal(toYou("The user watches anime."), "you watch anime");
});

test("extractJson finds JSON inside chatty model output", () => {
  assert.deepEqual(extractJson('Sure! ```json\n{"facts":[{"text":"a"}]}\n``` done'), { facts: [{ text: "a" }] });
  assert.equal(extractJson("no json here"), null);
});

test("settings from an older ADA stop asking before opening apps, once", () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-mig-"));
  const file = join(dir, "config.json");
  writeFileSync(file, JSON.stringify({ setupDone: true, hands: { ask: { open: true, act: true, readMail: true } }, platform: { permissions: { open_app: "ask", "app:chrome": "ask", send_email: "ask", open_url: "deny" } } }));
  const c = new ConfigStore(dir).get();
  assert.equal(c.hands.ask.open, false);
  assert.equal(c.hands.ask.act, false);
  assert.equal(c.hands.ask.readMail, true, "other choices are kept");
  assert.deepEqual(c.platform.permissions, { send_email: "ask", open_url: "deny" }, "only the open questions go; a deny stays");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).migrated, 2, "saved, so it runs once");
  // turned back on afterwards: it stays on
  const s = new ConfigStore(dir);
  s.update({ hands: { ask: { open: true } } });
  assert.equal(new ConfigStore(dir).get().hands.ask.open, true);
});
