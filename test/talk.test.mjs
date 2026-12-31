// Voice training, saying things right, her manner as company, and the small tools. Pure logic.
import { test } from "node:test";
import assert from "node:assert/strict";

const d = "../dist/server";
const train = await import(`${d}/voice/train.js`);
const say = await import(`${d}/voice/delivery.js`);
const words = await import(`${d}/voice/words.js`);

test("voice training: what was read is lined up with what she heard", () => {
  const c = train.compare("Send a message to Gautham about the invoice.", "send a message to got them about the invoice");
  assert.equal(c.words, 8);
  assert.equal(c.right, 7);
  assert.deepEqual(c.slips, [{ said: "Gautham", heard: "got them" }]);
  assert.deepEqual(train.compare("Open Chrome.", "Open Chrome").slips, []);
  // a word she dropped, and one she added
  assert.deepEqual(train.compare("Search the web for flights to Kochi", "search web for flights to Cochin now").slips.map((s) => s.said), ["the", "Kochi"]);
  assert.ok(train.closeness("Kochi", "Cochi") > 0.7 && train.closeness("Kochi", "banana") < 0.3);
});

test("voice training: she keeps slips on names and your own words, and leaves everyday words alone", () => {
  const set = train.trainingSet(["Gautham", "Old Port"]);
  assert.equal(set.length, train.TRAIN_SENTENCES.length + 4);
  assert.equal(set.filter((s) => s.includes("Gautham")).length, 2);
  const heard = { "Ada, tell me about Gautham.": "Ada, tell me about got them.", "Add a note that says Gautham.": "Add a note that says got them.", "Open Old Port for me, please.": "Open all port for me please", "What do you know about Old Port?": "What do you know about old port?", "Search the web for flights to Kochi in January.": "Search the web for flights to coaching in January", "Turn the volume down and play something quiet.": "Turn the volume down and play something quite" };
  const rounds = set.map((s) => train.compare(s, heard[s] ?? s));
  const got = train.lessons(rounds, ["Gautham", "Old Port"], []);
  const by = Object.fromEntries(got.words.map((w) => [w.write, w.hear]));
  assert.equal(by["Gautham"], "got them", "heard wrong twice, the same way");
  assert.equal(by["Old Port"], "all port", "a term of two words is learned whole");
  assert.equal(by["Old"], undefined);
  assert.equal(by["Kochi"], "coaching", "a name inside a sentence");
  assert.equal(by["quiet"], undefined, "an everyday word is not rewritten");
  // and with those, the same recordings come out right
  const again = set.map((s) => train.compare(s, words.fixWords(heard[s] ?? s, got.words)));
  assert.ok(train.accuracy(again) > train.accuracy(rounds));
  assert.equal(train.compare("Ada, tell me about Gautham.", words.fixWords("Ada, tell me about got them.", got.words)).slips.length, 0);
  // heard wrong once only, in everyday words: not kept
  const once = train.lessons([train.compare("Ada, tell me about Gautham.", "Ada, tell me about got them.")], ["Gautham"], []);
  assert.equal(once.learned.length, 0);
  // what was there stays, and nothing is doubled
  const more = train.lessons(rounds, ["Gautham", "Old Port"], [{ hear: "gotham", write: "Gautham" }]);
  assert.equal(more.words.find((w) => w.write === "Gautham").hear, "gotham, got them");
  assert.equal(train.lessons(rounds, ["Gautham", "Old Port"], more.words).learned.length, 0);
});

test("voice training: the microphone is read too", () => {
  const rate = 16000, clip = (voice, room, top = 1) => Float32Array.from({ length: rate * 3 }, (_, i) => Math.max(-top, Math.min(top, (i > rate && i < rate * 2.4 ? voice : room) * Math.sin(i / 7) * 1.414)));
  const good = train.micRead(clip(0.08, 0.002));
  assert.ok(good.voice > 0.06 && good.room < 0.004 && good.clipped === 0);
  assert.equal(train.micAdvice([good, good, good]).ok, true);
  assert.equal(train.micAdvice([train.micRead(clip(0.006, 0.0005))]).problem, "quiet");
  assert.equal(train.micAdvice([train.micRead(clip(0.0008, 0.0004))]).problem, "silent");
  assert.equal(train.micAdvice([train.micRead(clip(0.05, 0.02))]).problem, "noisy");
  assert.equal(train.micAdvice([train.micRead(clip(2.5, 0.002))]).problem, "loud");
  assert.equal(train.micAdvice([]).ok, false);
});

test("corrections said in passing are learned from", () => {
  assert.deepEqual(train.correction("No, I said message Gautham."), { meant: "message Gautham", sure: true });
  assert.deepEqual(train.correction("I meant Kochi, not coaching"), { meant: "Kochi", sure: false });
  assert.deepEqual(train.correction("Ada, no no, I said open Figma"), { meant: "open Figma", sure: true });
  assert.equal(train.correction("I said that yesterday"), null);
  assert.equal(train.correction("What did I say?"), null);
  assert.equal(train.correction("Open Chrome"), null);
  const l = train.learnFromCorrection("message got them about lunch", "message Gautham about lunch", []);
  assert.deepEqual(l.learned, [{ hear: "got them", write: "Gautham" }]);
  // a different request altogether teaches nothing
  assert.equal(train.learnFromCorrection("what's the weather", "open my documents folder", []).learned.length, 0);
  // everyday words are not rewritten
  assert.equal(train.learnFromCorrection("turn it of", "turn it off", []).learned.length, 0);
  assert.match(train.trainingSummary(0.9, 0.97, l.learned, { ok: true, say: "Your microphone is fine.", clear: 20 }), /90 in 100.*97 in 100.*Gautham.*microphone is fine/);
});

test("she says written things the way a person would", () => {
  const t = say.sayItRight;
  assert.equal(t("ADA here. That is AED 250."), "Ada here. That is 250 dirhams.");
  assert.equal(t("It costs 12.50 AED and 1 EUR."), "It costs 12 dirhams 50 and 1 euro.");
  assert.equal(t("Your budget is AED 5k and ₹500."), "Your budget is 5 thousand dirhams and 500 rupees.");
  assert.equal(t("Call +971 52 961 4900."), "Call plus 9 7 1, 5 2, 9 6 1, 4 9 0 0.");
  assert.equal(t("Mail aijacob@oldport.ae or see oldport.ae."), "Mail aijacob at oldport dot ae or see oldport dot ae.");
  assert.equal(t("Version v1.12.0 is 340 MB, 50% smaller."), "version 1 point 12 point 0 is 340 megabytes, 50 percent smaller.");
  assert.equal(t("It is 32°C at 3:30pm, wind 20 km/h."), "It is 32 degrees Celsius at 3 30 P M, wind 20 kilometres per hour.");
  assert.equal(t("Meet at 9am (room 4), e.g. before lunch."), "Meet at 9 A M, room 4, for example, before lunch.");
  assert.equal(t("1920x1080 at 30 fps, 24/7."), "1920 by 1080 at 30 frames a second, twenty-four seven.");
  assert.equal(t("On 2026-12-30 we ship."), "On 30 December 2026 we ship.");
  assert.equal(t("The total is 1,250,000 units and 1 kg."), "The total is 1,250,000 units and 1 kilo.");
  // ordinary sentences are left as they are
  for (const s of ["I think that went well.", "Open the file and read it to me, please.", "There were 3 of them in 2024.", "It's a quarter past three."]) assert.equal(t(s), s);
});

test("each character has her own pace, and hard moments get room", () => {
  const steady = say.delivery("Your meeting is at three.", "steady"), lively = say.delivery("Your meeting is at three.", "lively"), warm = say.delivery("Your meeting is at three.", "warm");
  assert.ok(lively.rate > steady.rate && steady.rate > warm.rate);
  assert.ok(lively.pause < steady.pause && steady.pause < warm.pause);
  assert.ok(say.delivery("Done.", "steady").rate > steady.rate, "a quick word is quick");
  assert.ok(say.delivery("Your code is 4 7 1 9 and the total is 250.", "steady").rate < steady.rate, "figures are said slower");
  const hard = say.delivery("I'm sorry, that sounds really hard.", "warm");
  assert.ok(hard.rate < warm.rate && hard.pause > warm.pause + 100);
  assert.ok(say.delivery("Tell me more.", "lively", { gentle: true }).rate < say.delivery("Tell me more.", "lively").rate);
  for (const m of say.MANNERS) for (const s of ["Hm…", "What?", "A".repeat(400), ""]) {
    const x = say.delivery(s, m);
    assert.ok(x.rate >= 0.84 && x.rate <= 1.12 && x.pause >= 40 && x.pause <= 900);
  }
});

const company = await import(`${d}/cortex/company.js`);
const prompt = await import(`${d}/cortex/prompt.js`);
const quick = await import(`${d}/cortex/quick.js`);
const people = await import(`${d}/hands/people.js`);
const { normalizeCharacter } = await import(`${d}/characters.js`);
const { readFileSync } = await import("node:fs");
const character = (id) => normalizeCharacter(JSON.parse(readFileSync(new URL(`../characters/${id}.json`, import.meta.url), "utf8")));

test("ADA and Mint speak for themselves, each in her own way, with no model", () => {
  const as = (id, t, memories = []) => company.company(t, { id, name: id === "ada" ? "ADA" : "Mint", traits: [], memories, now: new Date(2026, 11, 30, 9) });
  for (const t of ["How are you?", "Who are you?", "what is your favourite music?", "Are you real?", "I am so bored", "ask me something", "I had a rough day", "tell me something interesting", "good night", "can I talk to you?", "you are useless", "good job", "I love you", "do you have feelings?", "what do you like?"]) {
    const a = as("ada", t), m = as("mint", t);
    assert.ok(a && m, t);
    assert.ok(!/—/.test(a + m));
    if (!/tell me something/.test(t)) assert.notEqual(a.replace(/\[\[[^\]]*\]\]/g, ""), m.replace(/\[\[[^\]]*\]\]/g, ""), `each her own: ${t}`);
  }
  assert.match(as("mint", "who are you"), /Waffle/);
  assert.match(as("ada", "who are you"), /I'm an AI/);
  // honest about what she is, and no romance
  for (const id of ["ada", "mint", "sage"]) {
    assert.match(as(id, "are you a real person?"), /I'm an AI/);
    assert.match(as(id, "I love you"), /I'm an AI/);
    assert.match(as(id, "will you be my girlfriend"), /can't be that/);
    assert.doesNotMatch(as(id, "do you have feelings") ?? "", /\bI (?:do )?(?:love|feel sad|feel lonely)\b/);
  }
  // she never says she is a therapist, and a hard day is met with listening, not advice
  for (const id of ["ada", "mint"]) {
    const hard = as(id, "I had a terrible day");
    assert.match(hard, /\?/);
    assert.match(hard, /mood:concerned/);
    assert.doesNotMatch(hard, /you should|therap|try to/i);
  }
  // what she remembers is used lightly
  assert.match(as("ada", "good night", ["The user's name is Athul"]), /Athul/);
  assert.match(as("ada", "what do you know about me", ["The user's name is Athul", "The user likes food vlogging"]), /your name is Athul, and you like food vlogging/);
  assert.match(as("mint", "what do you know about me"), /tell me/i);
  // requests and ordinary talk are left to the rest of her
  for (const t of ["Open Chrome", "what's the weather in Dubai", "send a message to Gautham", "I love pizza", "are you able to open my files", "how are the markets doing", ""]) assert.equal(as("ada", t), null, t);
});

test("every brain is told how to be good company, and who she is", () => {
  const ada = character("ada"), mint = character("mint");
  assert.equal(ada.voice.manner, "steady");
  assert.equal(mint.voice.manner, "lively");
  assert.ok(ada.persona.about.length >= 6 && mint.persona.about.length >= 6);
  for (const me of [ada, mint]) {
    const p = prompt.systemPrompt({ me, others: [], memories: [], summary: "", turns: [], now: new Date() });
    assert.match(p, /With people:/);
    assert.match(p, /answer the person before the problem/);
    assert.match(p, /not a therapist or a doctor/);
    assert.match(p, /You are an AI and you say so when asked/);
    assert.match(p, /Things about you, to share now and then/);
    assert.ok(p.length < 9000, `the prompt stays small enough for a local model: ${p.length}`);
    assert.doesNotMatch(me.persona.description + me.persona.boundaries, /—/);
  }
  assert.match(prompt.systemPrompt({ me: mint, others: [], memories: [], summary: "", turns: [], now: new Date() }), /Waffle/);
  // a character without the new lines still works
  const plain = normalizeCharacter({ name: "Test" });
  assert.equal(plain.voice.manner, "warm");
  assert.doesNotMatch(prompt.systemPrompt({ me: plain, others: [], memories: [], summary: "", turns: [], now: new Date() }), /Things about you/);
});

test("small things done at once: a coin, dice, a number, a choice, a password, a stopwatch", () => {
  const w = { at: null };
  let i = 0;
  const rnd = (n) => (i++ * 7 + 3) % n;
  assert.match(quick.quick("Flip a coin", w, { rnd }).say, /^(Heads|Tails)\.$/);
  assert.match(quick.quick("Ada, roll a dice.", w, { rnd }).say, /^[1-6]\.$/);
  assert.match(quick.quick("roll two dice", w, { rnd }).say, /^[1-6], [1-6]\. That makes \d+\.$/);
  assert.match(quick.quick("roll 3d6", w, { rnd }).say, /^[1-6], [1-6], [1-6]\./);
  const d20 = Number(quick.quick("roll a 20-sided die", w, { rnd: () => 19 }).say.replace(".", ""));
  assert.equal(d20, 20);
  for (let k = 0; k < 50; k++) {
    const n = Number(quick.quick("pick a number between 5 and 9", w).say.replace(".", ""));
    assert.ok(n >= 5 && n <= 9);
  }
  assert.ok(["Pizza.", "Pasta.", "Sushi."].includes(quick.quick("choose between pizza, pasta or sushi", w).say));
  const pass = quick.quick("generate a strong password", w);
  assert.match(pass.show, /^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
  assert.ok(!pass.say.includes(pass.show), "a password is shown, never spoken");
  assert.notEqual(quick.quick("make me a password", w).show, quick.quick("make me a password", w).show);
  assert.equal(quick.quick("stop the stopwatch", w).say, "The stopwatch isn't running.");
  assert.equal(quick.quick("start the stopwatch", w, { now: 1000 }).say, "Stopwatch running.");
  assert.equal(quick.quick("how long so far", w, { now: 66_000 }).say, "1 minute 5 seconds so far.");
  assert.equal(quick.quick("stop the stopwatch", w, { now: 3_725_000 }).say, "1 hour 2 minutes.");
  assert.equal(w.at, null);
  for (const t of ["I flipped a coin yesterday", "pick a number of files to open", "how long so far", "choose a file", "what is a password", "roll the video back", "pick up the phone or leave it"]) assert.equal(quick.quick(t, w), null, t);
});

test("save that: her last answer becomes a file with a sensible name", () => {
  assert.deepEqual(quick.saveThat("Save that."), { name: "" });
  assert.deepEqual(quick.saveThat("Ada, save that as trip notes"), { name: "trip notes" });
  assert.deepEqual(quick.saveThat("save your answer to a file called Budget plan.txt"), { name: "budget plan" });
  for (const t of ["save the file", "save my work", "save that picture to the desktop", "that saved me"]) assert.equal(quick.saveThat(t), null, t);
  const at = new Date(2026, 11, 30);
  assert.equal(quick.savedName("What is the best way to plan a trip to Kochi in January?", "", at), "What is the best way to 2026-12-30.txt");
  assert.equal(quick.savedName("x", "trip notes", at), "Trip notes 2026-12-30.txt");
  assert.equal(quick.savedName("", "", at), "ADA answer 2026-12-30.txt");
  assert.doesNotMatch(quick.savedName("a/b\\c:d*e?", "", at), /[\\/:*?"<>|]/);
});

test("saving a contact by voice", () => {
  let r = people.addContact([], { name: "Jane Doe", phone: "+971 50 123 4567", email: "Jane@Example.com" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.list, [{ id: "jane-doe", name: "Jane Doe", aliases: [], phone: "971501234567", email: "jane@example.com" }]);
  assert.match(r.say, /Saved Jane Doe with the number \+971501234567 and the email jane@example\.com\./);
  const list = r.list;
  // more about someone already there is added; nothing is written over
  r = people.addContact(list, { name: "jane doe", nickname: "JD" });
  assert.deepEqual(r.list[0].aliases, ["JD"]);
  assert.equal(people.addContact(r.list, { name: "JD", phone: "0501112222" }).ok, false, "a different number is reported, not written");
  assert.match(people.addContact(list, { name: "Jane Doe", phone: "+971501234567" }).say, /already in your contacts/);
  assert.equal(list[0].aliases.length, 0, "the list handed in is left as it was");
  // spoken forms, and things that aren't numbers or addresses
  assert.equal(people.addContact([], { name: "Omar", email: "omar at example dot com" }).list[0].email, "omar@example.com");
  assert.equal(people.addContact([], { name: "Omar", phone: "050 123 4567" }, "971").list[0].phone, "971501234567");
  assert.equal(people.addContact([], { name: "Omar", phone: "12" }).ok, false);
  assert.equal(people.addContact([], { name: "Omar", email: "not an address" }).ok, false);
  assert.equal(people.addContact([], { name: "" }).ok, false);
  assert.match(people.addContact([], { name: "The plumber" }).say, /no number or email yet/);
  assert.equal(people.findContacts("jd", r.list)[0].name, "Jane Doe");
});
