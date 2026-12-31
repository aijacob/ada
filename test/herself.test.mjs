// What she knows and does about herself: her own settings, browser profiles, saying a thing once,
// not answering her own voice, and the questions people ask about her.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { psHost } from "../dist/server/hands/desktop.js";
import { ownPanel } from "../dist/server/cortex/ownpanels.js";
import { saying, plain } from "../dist/server/cortex/sayings.js";
import { reflexes } from "../dist/server/cortex/reflexes.js";
import { DoneOnce, Once, sameThing } from "../dist/server/cortex/once.js";
import { inBrowser, parseProfiles, profileAsk, profileCommand, usualProfile, whichProfile } from "../dist/server/hands/profiles.js";
import { ABOUT, askedOutright } from "../dist/server/cortex/aboutada.js";
import { aboutHerself, findHelp, HELP, isHelpRequest } from "../dist/server/cortex/help.js";
import { isEcho } from "../dist/server/voice/echo.js";
import { modelsFor, taskModelsFor } from "../dist/server/hands/localbrain.js";
import { sayScreen, screenAsk } from "../dist/server/cortex/sight.js";
import { ConfigStore } from "../dist/server/config.js";
import { isTask } from "../dist/server/cortex/tasks.js";

test("her settings are hers, however it is said", () => {
  for (const t of ["can i open your settings", "Can I open your settings?", "open your settings", "Ada, open your settings please", "show me your settings", "open Ada's settings", "open ada settings", "I want to see your settings", "take me to your settings", "could you open up your settings for me", "where are your settings?", "let me change your settings", "open the settings of Ada", "open the app's settings", "your settings", "go to your preferences", "open you're settings", "hey ada can i please open your settings", "show your options", "open settings for this app"])
    assert.equal(ownPanel(t)?.panel, "settings", t);
  const tab = (t) => { const p = ownPanel(t); return p && `${p.panel}${p.tab ? "/" + p.tab : ""}`; };
  const want = { "open your voice settings": "settings/voice", "open voice settings": "settings/voice", "can I see your microphone settings": "settings/voice", "open your brains": "settings/brains", "open the brain settings": "settings/brains", "show me your camera settings": "camera", "open your memory": "memory", "open the widget settings": "look", "open your personality settings": "studio", "open your privacy settings": "settings/hands", "show me your token usage": "console/usage", "open your contact settings": "settings/contacts", "open the settings for your voice": "settings/voice", "open your discord settings": "settings/discord" };
  for (const [t, w] of Object.entries(want)) assert.equal(tab(t), w, t);
  assert.equal(ownPanel("close your settings").close, true);
});
test("the computer's settings stay the computer's", () => {
  for (const t of ["open settings", "open windows settings", "open bluetooth settings", "open wifi settings", "open my display settings", "open sound settings", "open the pc settings", "open my computer settings", "open system settings", "open your bluetooth settings", "open chrome settings", "open my downloads", "open your eyes", "what is your name", "open your mind", "change your voice to a man's voice for a moment", "tell me about your day", "show me your cat", "open the news"])
    assert.ok(!ownPanel(t) || /mind/.test(t), t);
  assert.match(saying("open settings", { apps: {}, contacts: [] })?.name, /open_place|open_app/);
});

const STATE = JSON.stringify({ profile: { last_used: "Profile 2", profiles_order: ["Default", "Profile 1", "Profile 2", "Profile 3"], info_cache: {
  "Profile 2": { name: "Old Port", user_name: "hello@oldport.ae", gaia_given_name: "Sam", gaia_name: "Sam Reed" }, Default: { name: "Personal", user_name: "sam.reed@gmail.com", gaia_given_name: "Sam" }, "Profile 1": { name: "Work", user_name: "sam@example.com", gaia_given_name: "Samuel" }, "Profile 3": { name: "Person 4", user_name: "" }, "..\\evil": { name: "Evil" } } } });
test("the profiles are read by name, in the browser's order, and nothing else", () => {
  const p = parseProfiles("Google Chrome", STATE);
  assert.deepEqual(p.map((x) => x.name), ["Personal", "Work", "Old Port", "Person 4"]);
  assert.equal(p[2].last, true);
  assert.deepEqual(parseProfiles("Google Chrome", "{broken"), []);
});
test("which profile is meant: its name, the account, a person, a number, or nearly so", () => {
  const p = parseProfiles("Google Chrome", STATE), w = (s) => whichProfile(s, p)?.name;
  for (const [s, n] of Object.entries({ work: "Work", "my work": "Work", "the old port": "Old Port", "old port profile": "Old Port", "old bort": "Old Port", oldport: "Old Port", personal: "Personal", 2: "Work", second: "Work", three: "Old Port", "sam@example.com": "Work", samuel: "Work", default: "Personal" })) assert.equal(w(s), n, s);
  assert.equal(w("holiday"), undefined);
});
test("asking for a profile, in many words", () => {
  const a = (t) => profileAsk(plain(t));
  for (const [t, name, browser] of [["open chrome with my work profile", "work", "chrome"], ["open my work profile in chrome", "work", "chrome"], ["open my personal chrome profile", "personal", "chrome"], ["open chrome profile 2", "2", "chrome"], ["switch to the old port profile", "old port"], ["open chrome as athul", "athul", "chrome"], ["can you open google chrome using the old port account", "old port", "google chrome"], ["launch edge with the school profile", "school", "edge"], ["open the work profile", "work"], ["open chrome in guest mode", "guest", "chrome"], ["open the work account in chrome", "work", "chrome"]]) {
    const r = a(t);
    assert.equal(r?.action, "open", t);
    assert.equal(r.profile, name, t);
    assert.equal(r.browser, browser, t);
  }
  for (const t of ["open chrome profiles", "what chrome profiles do I have", "which profiles do i have in chrome", "list my chrome profiles", "open my chrome profiles", "open a chrome profile"]) assert.equal(a(t)?.action, "list", t);
  for (const t of ["open chrome", "open chrome and go to gmail", "open my linkedin profile", "open instagram", "open chrome with the volume up", "open his profile"]) assert.equal(a(t), null, t);
  // and it is not taken for "open Chrome"
  assert.equal(saying("open Chrome with my work profile", { apps: { chrome: "chrome" }, contacts: [] }).name, "open_browser_profile");
  assert.equal(saying("Can I open my work profile in Chrome?", { apps: { chrome: "chrome" }, contacts: [] }).name, "open_browser_profile");
  assert.equal((saying("open chrome", { apps: { chrome: "chrome" }, contacts: [] }) ?? reflexes("open chrome", { chrome: "chrome" })[0]).name, "open_app");
});
test("a profile is opened with its folder, with no shell in between", () => {
  const [p] = parseProfiles("Google Chrome", STATE);
  const [exe, args] = profileCommand(p, "https://oldport.ae/", "win32", () => true);
  assert.match(exe, /chrome\.exe$/);
  assert.deepEqual(args, ["--profile-directory=Default", "https://oldport.ae/"]);
  assert.deepEqual(profileCommand(p, "", "darwin"), ["open", ["-na", "Google Chrome", "--args", "--profile-directory=Default"]]);
  assert.equal(profileCommand(p, 'https://x.com/" --load-extension=evil', "win32", () => true), null);
  // installed somewhere unusual: Windows finds it by its short name, but never with an address on that line
  assert.deepEqual(profileCommand(p, "", "win32", () => false), ["cmd.exe", ["/d", "/c", "start", "", "chrome", "--profile-directory=Default"]]);
  assert.equal(profileCommand(p, "https://oldport.ae/?a=1&b=2", "win32", () => false), null);
  assert.equal(inBrowser(parseProfiles("Microsoft Edge", STATE), "chrome").length, 0);
});

const through = (parts, before = []) => {
  let out = "";
  const o = new Once((t) => (out += t), before);
  for (const p of parts) p === null ? o.end() : [...p].forEach((c) => o.push(c));
  o.finish();
  return { out: out.replace(/\s+/g, " ").trim(), o };
};
test("a thing is said once in an answer", () => {
  assert.equal(through(["Opening Chrome now. ", null, "I've opened Chrome for you. What should I look up?"]).out, "Opening Chrome now. What should I look up?");
  assert.equal(through(["Your meeting is at three. Your meeting is at three. Your meeting is at three."]).out, "Your meeting is at three.");
  // what is new stays: another number, a no, a question, more to say
  assert.equal(through(["You have 2 emails. ", null, "You have 3 emails."]).out, "You have 2 emails. You have 3 emails.");
  assert.equal(through(["Opening Chrome. ", null, "I couldn't open Chrome."]).out, "Opening Chrome. I couldn't open Chrome.");
  assert.equal(through(["I sent the email. Shall I send the email to Neha too?"]).out, "I sent the email. Shall I send the email to Neha too?");
  assert.equal(through(["The rent is due on Friday. The deposit is due on Monday."]).out, "The rent is due on Friday. The deposit is due on Monday.");
  // the last answer isn't given again, unless there is nothing else
  const last = ["The lease runs until the end of January 2029."];
  assert.equal(through(["The lease runs until the end of January 2029. The rent is paid in four cheques."], last).out, "The rent is paid in four cheques.");
  assert.equal(through(["The lease runs until the end of January 2029."], last).out, last[0]);
  assert.equal(through(["Okay."], ["Okay."]).out, "Okay.");
});
test("a brain that goes round in circles is noticed", () => {
  const { o } = through([Array(6).fill("I will check the calendar for you.").join(" ")]);
  assert.ok(o.stuck);
  assert.ok(sameThing("Opening your Downloads folder.", "I've opened your Downloads folder."));
  assert.ok(!sameThing("The first is ready.", "The second is ready."));
});
test("the same action isn't done twice in one answer, looking again is fine", () => {
  const d = new DoneOnce();
  assert.equal(d.before("send_email", { to: "a@b.c", body: "Hi" }), null);
  d.note("send_email", { to: "a@b.c", body: "Hi" }, "Sent.");
  assert.match(d.before("send_email", { body: "hi ", to: "A@b.c" }), /already done/);
  assert.equal(d.before("send_email", { to: "d@b.c", body: "Hi" }), null);
  d.note("look_at_screen", {}, "a picture");
  assert.equal(d.before("look_at_screen", {}), null);
  d.note("open_app", { name: "chrome" }, "Couldn't open it.");
  assert.equal(d.before("open_app", { name: "chrome" }), null);
});
test("she doesn't answer her own voice", () => {
  const said = "Your next meeting is at three with Neha. Shall I open the notes?";
  assert.ok(isEcho("shall I open the notes", said, 300));
  assert.ok(isEcho("open the notes", said, 500));
  assert.ok(isEcho("your next meeting is at tree with Neha", said, 2000));
  for (const [t, ms] of [["yes", 200], ["yes open the notes please and call Neha", 900], ["open the notes", 2500], ["what time is it", 400], ["shall I open the notes", 9000], ["stop", 0]]) assert.ok(!isEcho(t, said, ms), t);
});

const now = { version: "1.12.0", brain: "Google Gemini with gemini-3.5-flash-lite", spare: ["Ollama with qwen3.5"], here: false, ears: "", who: "ADA", data: "/home/x/.ada" };
test("the usual questions about her are answered at once, from what is true", () => {
  for (const [q, id] of [["who are you", "whatisada"], ["Ada, what does ADA stand for?", "whatisada"], ["who made you?", "maker"], ["are you free", "maker"], ["which model are you using right now", "brains"], ["what version are you", "version"], ["do you work offline?", "offline"], ["where is my data stored", "privacydata"], ["are you always listening to me", "privacydata"], ["what can't you do", "limits"], ["how do I add an API key", "addkey"], ["how do i change your voice", "changevoice"], ["who is Mint", "characters"], ["how do I move the beanbag", "widget"], ["how can i open a chrome profile", "profiles"], ["how do I create a custom command", "teach"], ["can you tell me what your limitations are", null], ["what are your system requirements", "needs"], ["what are your shortcuts", "shortcuts"], ["what can you access on my computer", "hands"], ["tell me about yourself", "whatisada"]])
    assert.equal(askedOutright(q, now)?.id ?? null, id, q);
  assert.match(askedOutright("what brain are you using", now).say, /Gemini/);
  assert.match(askedOutright("what version are you", now).say, /1\.12\.0/);
  for (const q of ["who is Marie Curie", "what model is my car", "how do I change my tyre", "how much does a flight cost", "are you hungry", "what can you see"]) assert.equal(askedOutright(q, now), null, q);
});
test("any other question about her comes with the right pages of her manual", () => {
  for (const [q, title] of [["how do I set up my email with you?", /email/i], ["where do I turn off the sound cues?", /cues/i], ["what happens to my card number when you use an online brain?", /secrets|privacy/i], ["how do you learn from our chats?", /mind|teach|train/i], ["can you control my lights?", /smart home|devices/i], ["is there a daily token budget setting in your console?", /./], ["why do you keep asking me for permission", /do on this computer|approv/i]]) assert.match(aboutHerself(q), title, q);
  for (const q of ["what is the capital of France", "write a poem about rain", "open chrome"]) assert.equal(aboutHerself(q), "", q);
  assert.ok(aboutHerself("how do I set up my email with you?", true).length < 1500);
});
test("every page is whole, and says nothing about things that aren't there", () => {
  assert.equal(new Set(HELP.map((p) => p.id)).size, HELP.length);
  for (const p of ABOUT) assert.ok(p.say.length > 20 && p.say.length < 420 && p.body.length > 60 && p.keys.length, p.id);
  assert.equal(findHelp("what can you do")?.id, "start");
  assert.ok(isHelpRequest("help with reminders"));
});
test("a stronger brain for tasks, where there is room for it", () => {
  assert.deepEqual(taskModelsFor({ ramGB: 8, vramGB: 0, appleSilicon: false }), []);
  assert.ok(taskModelsFor({ ramGB: 32, vramGB: 0, appleSilicon: false }).length);
  assert.ok(modelsFor({ ramGB: 16, vramGB: 0, appleSilicon: false })[0]);
  for (const t of ["find the lease in my documents and email it to Neha", "open notepad and write a shopping list for a barbecue", "go through my unread email and tell me what is urgent", "fill in this form with my details", "look at my screen and click the blue button, then save it"]) assert.ok(isTask(t), t);
  for (const t of ["hello", "how are you today", "what is the capital of France", "thanks", "tell me a joke", "I had a long day and I'm tired"]) assert.ok(!isTask(t), t);
});

test("a screen helper that is slow to start is waited for, not started over and over", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "slow-ps-")), fake = join(dir, "powershell.exe"), path = process.env.PATH;
  writeFileSync(fake, `#!${process.execPath}
setTimeout(() => { console.log("READY"); require("readline").createInterface({ input: process.stdin }).on("line", (l) => { const r = JSON.parse(l); console.log(JSON.stringify({ id: r.id, ok: true, out: Buffer.from(r.s, "base64").toString() })); }); }, 1500);
`);
  chmodSync(fake, 0o755);
  process.env.PATH = dir + delimiter + path;
  const before = psHost.started;
  try {
    psHost.warm();
    // these can't wait that long: they are told so, and the helper goes on starting
    await assert.rejects(psHost.run("'one'", {}, 200), /still starting/);
    await assert.rejects(psHost.run("'two'", {}, 200), /still starting/);
    assert.equal(await psHost.run("'three'", {}, 6000), "'three'");
    assert.equal(psHost.started - before, 1);
    assert.equal(psHost.served, 1, "what was given up on is not done late");
  } finally {
    psHost.kill();
    process.env.PATH = path;
  }
});

test("plain \"open Chrome\" with several profiles goes straight into one", () => {
  const p = parseProfiles("Google Chrome", STATE);
  assert.equal(usualProfile("chrome", {}, p).name, "Old Port", "the one used last");
  assert.equal(usualProfile("google chrome", { "Google Chrome": "Profile 1" }, p).name, "Work", "or the one chosen for good");
  assert.equal(usualProfile("chrome", { "Google Chrome": "Profile 77" }, p).name, "Old Port", "a chosen one that is gone");
  assert.equal(usualProfile("chrome", {}, p.slice(0, 1)), null, "one profile: Chrome opens as ever");
  assert.equal(usualProfile("notepad", {}, p), null);
  assert.equal(usualProfile("edge", {}, p), null);
  for (const [t, name, browser] of [["always open chrome with my work profile", "work", "chrome"], ["make old port my default chrome profile", "old port", "chrome"], ["make old port my default profile", "old port"], ["set my chrome profile to personal", "personal", "chrome"], ["from now on open chrome as work", "work", "chrome"]]) {
    const a = profileAsk(plain(t));
    assert.deepEqual([a?.always, a?.profile, a?.browser], [true, name, browser], t);
  }
  assert.equal(profileAsk(plain("open chrome with my work profile")).always, undefined);
  // right after, a name alone is enough; an ordinary sentence isn't taken for one
  assert.equal(whichProfile("personal", p, true).name, "Personal");
  assert.equal(whichProfile("old bort", p, true).name, "Old Port");
  for (const t of ["two", "thanks", "what time is it", "hello", "close it"]) assert.equal(whichProfile(t, p, true), null, t);
});

test("a question about the screen is known however it is put, and answered with what is there", () => {
  for (const t of ["can you see whats on the screen", "Can you see what's on the screen?", "can you see what is on my screen", "Ada, can you see my screen", "do you see my screen?", "what's on my screen", "whats on the screen right now", "what do you see", "what can you see on my screen", "look at my screen", "take a look at the screen", "can you look at my screen and tell me what it says", "tell me what's on my screen", "describe my screen", "read the screen", "what am I looking at", "what is happening on my screen", "can you tell me what is on the screen", "are you able to see what's on my screen", "do you know what's on my screen", "check my screen", "can you read what is written on the screen", "what's showing on my screen", "see what is on my screen", "what do you see on the screen right now"])
    assert.ok(screenAsk(t), t);
  for (const t of ["can you see me", "take a screenshot", "clean the screen", "what's on tv", "what's on my calendar", "share my screen", "make the screen brighter", "what is on the menu", "can you see the point", "click the button on the screen", "turn off the screen", "what do you think", "record my screen", "look up the weather"]) assert.ok(!screenAsk(t), t);
  const seen = "In front: Lease 2026.docx - Word\nOpen windows: Lease 2026.docx - Word; Inbox - Gmail - Google Chrome\nIn the front window: Button 'Save'\nWritten on the screen, from the top:\nFile Home\nLease agreement for the third floor\nThe rent is 90,000 a year\n12:40";
  assert.equal(sayScreen(seen), "You have Lease 2026.docx - Word in front. It says: Lease agreement for the third floor. The rent is 90,000 a year. Also open: Inbox - Gmail - Google Chrome.");
  assert.match(sayScreen(""), /couldn't read/);
});

test("a brain whose model was switched off by its maker gets one that works; your own choices stay", () => {
  const dir = mkdtempSync(join(tmpdir(), "cfg-"));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ brains: [{ id: "groq", kind: "openai", enabled: true, apiKey: "gsk_x", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" }, { id: "openrouter", kind: "openai", enabled: true, apiKey: "sk-or", baseUrl: "https://openrouter.ai/api/v1", model: "deepseek/deepseek-chat" }, { id: "gemini", kind: "openai", enabled: false, apiKey: "", baseUrl: "x", model: "gemini-2.5-flash" }] }));
  const b = Object.fromEntries(new ConfigStore(dir).get().brains.map((x) => [x.id, x]));
  assert.equal(b.groq.model, "openai/gpt-oss-120b");
  assert.equal(b.groq.apiKey, "gsk_x");
  assert.equal(b.openrouter.model, "deepseek/deepseek-chat", "a model that is paid for is left alone");
  assert.equal(b.gemini.model, "gemini-3.5-flash-lite");
  assert.equal(b.gemini.enabled, true);
});
