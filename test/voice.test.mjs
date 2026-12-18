// Hands-free pieces: approvals and codes, headset gestures, short speech, file names,
// ducking, the round-up, help and coding agents. Pure logic; no microphone needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const d = "../dist/server";
const confirm = await import(`${d}/cortex/confirm.js`);
const remote = await import(`${d}/hands/remote.js`);
const speak = await import(`${d}/voice/speakable.js`);
const hints = await import(`${d}/voice/hints.js`);
const duck = await import(`${d}/hands/duck.js`);
const missed = await import(`${d}/cortex/missed.js`);
const help = await import(`${d}/cortex/help.js`);
const agents = await import(`${d}/hands/agents.js`);
const i18n = await import(`${d}/voice/i18n.js`);

test("approval levels", () => {
  assert.equal(confirm.approvalLevel("run_command", null), "critical");
  assert.equal(confirm.approvalLevel("click_on", "money"), "critical");
  assert.equal(confirm.approvalLevel("click_on", "permanent"), "critical");
  assert.equal(confirm.approvalLevel("send_email", null), "risky");
  assert.equal(confirm.approvalLevel("click_on", "send"), "risky");
  assert.equal(confirm.approvalLevel("open_app", null), "normal");
});

test("confirm codes are four digits, easy to hear, and read back in any language", () => {
  for (let i = 0; i < 200; i++) {
    const c = confirm.makeCode();
    assert.match(c, /^\d{4}$/);
    assert.ok(!/(\d)\1/.test(c), "no digit twice in a row");
    assert.ok(!["0123", "1234", "2345", "3456", "4567", "5678", "6789", "9876", "8765", "7654", "6543", "5432", "4321", "3210"].includes(c));
  }
  assert.equal(confirm.digitsIn("four seven two one"), "4721");
  assert.equal(confirm.digitsIn("47 21"), "4721");
  assert.equal(confirm.digitsIn("vier sieben zwei eins"), "4721");
  assert.equal(confirm.digitsIn("٤٧٢١"), "4721");
  assert.equal(confirm.spellCode("4721"), "4 7 2 1");
});

test("spoken answers in English, German and Arabic", () => {
  assert.deepEqual(confirm.parseAnswer("yes please"), { kind: "yes" });
  assert.deepEqual(confirm.parseAnswer("Ada, no, cancel"), { kind: "no" });
  assert.deepEqual(confirm.parseAnswer("yes, always"), { kind: "always" });
  assert.deepEqual(confirm.parseAnswer("confirm four seven two one"), { kind: "confirm", code: "4721" });
  assert.deepEqual(confirm.parseAnswer("yes 4721"), { kind: "confirm", code: "4721" });
  assert.deepEqual(confirm.parseAnswer("ja, mach es", "de"), { kind: "yes" });
  assert.deepEqual(confirm.parseAnswer("bestätige vier sieben zwei eins", "de"), { kind: "confirm", code: "4721" });
  assert.deepEqual(confirm.parseAnswer("yes", "de"), { kind: "yes" }, "English still works");
  assert.deepEqual(confirm.parseAnswer("نعم", "ar"), { kind: "yes" });
  assert.deepEqual(confirm.parseAnswer("لا", "ar"), { kind: "no" });
  assert.deepEqual(confirm.parseAnswer("what's the weather"), { kind: "none" });
});

test("judging answers: clicks settle anything, buttons never approve risky or critical", () => {
  const crit = () => ({ level: "critical", code: "4721", yeses: 0 });
  assert.equal(confirm.judge(crit(), { kind: "yes" }, "click").act, "approve");
  assert.equal(confirm.judge(crit(), { kind: "yes" }, "button").key, "buttonCantApprove");
  assert.equal(confirm.judge(crit(), { kind: "yes" }, "voice").key, "sayCode");
  assert.equal(confirm.judge(crit(), { kind: "confirm", code: "1111" }, "voice").key, "wrongCode");
  assert.equal(confirm.judge(crit(), { kind: "confirm", code: "4721" }, "voice").act, "approve");
  assert.equal(confirm.judge(crit(), { kind: "no" }, "button").act, "decline");
  const risky = { level: "risky", yeses: 0 };
  assert.equal(confirm.judge(risky, { kind: "yes" }, "button").key, "buttonCantApproveRisky");
  assert.equal(confirm.judge(risky, { kind: "yes" }, "voice").key, "sayYesAgain");
  assert.equal(confirm.judge(risky, { kind: "yes" }, "voice").act, "approve");
  assert.equal(confirm.judge({ level: "normal", yeses: 0 }, { kind: "yes" }, "button").act, "approve");
  assert.equal(confirm.judge({ level: "risky", yeses: 0, countdown: true }, { kind: "yes" }, "button").act, "approve");
});

test("headset presses become gestures", () => {
  const fired = [];
  let pending = null;
  const timers = { set: (fn) => ((pending = fn), 1), clear: () => (pending = null) };
  const c = new remote.PressCounter(380, (k, g) => fired.push(`${k}:${g}`), timers);
  c.press("playpause");
  pending();
  c.press("playpause");
  c.press("playpause");
  pending();
  c.press("next");
  c.press("next");
  c.press("next");
  c.press("previous");
  c.press("next");
  pending();
  assert.deepEqual(fired, ["playpause:single", "playpause:double", "next:triple", "previous:single", "next:single"]);
  const s = remote.normRemote({ enabled: true, map: { next: { single: "bogus" } } });
  assert.equal(s.map.next.single, "allow", "unknown actions fall back to the default");
  assert.equal(remote.actionFor(s, "playpause", "single"), "talk");
  assert.equal(remote.normRemote({}).enabled, false, "off unless turned on");
});

test("short spoken replies", () => {
  const out = speak.speakable("Here it is.\n```js\nconst a = 1;\n```\nSee https://www.example.com/docs for more.");
  assert.match(out, /Here it is\./);
  assert.match(out, /put the code on screen/);
  assert.ok(!/const a/.test(out));
  assert.match(out, /See example\.com for more/);
  const list = speak.speakable("Options:\n- one\n- two\n- three\n- four\n- five");
  assert.ok(!/five/.test(list));
  assert.match(list, /rest is on screen/);
  const long = speak.speakable("One. Two. Three. Four. Five. Six. Seven.");
  assert.ok(!/Six/.test(long));
  assert.match(long, /rest is on screen/);
  assert.match(speak.speakable("Fünf. Sechs. Sieben. Acht. Neun. Zehn.", { lang: "de" }), /Rest siehst du/);
  assert.equal(speak.cleanForSpeech("**Bold** and _italic_ [[mood:joy]]"), "Bold and italic");
});

test("file names spoken as words come back spelled right", () => {
  const names = ["auth_middleware.py", "package.json", "README.md", "website"];
  assert.equal(hints.spokenForm("auth_middleware.py"), "auth middleware dot py");
  assert.equal(hints.fixFilenames("open auth middleware dot pie please", names), "open auth_middleware.py please");
  assert.equal(hints.fixFilenames("check package dot jason.", names), "check package.json.");
  assert.equal(hints.fixFilenames("the website looks good", names), "the website looks good");
  const dir = mkdtempSync(join(tmpdir(), "ada-hints-"));
  mkdirSync(join(dir, "proj", "node_modules"), { recursive: true });
  writeFileSync(join(dir, "proj", "server_main.ts"), "");
  writeFileSync(join(dir, "proj", "node_modules", "skip.js"), "");
  const found = hints.gatherNames([dir]);
  assert.ok(found.includes("server_main.ts") && found.includes("proj"));
  assert.ok(!found.includes("skip.js"));
  assert.ok(hints.promptFrom(Array(200).fill("abcdefghij"), 100).length <= 100);
});

test("ducking reads the mixer and only gives back what it lowered", async () => {
  const sample = `Sink Input #12\n\tCorked: no\n\tVolume: front-left: 52428 /  80% / -5.81 dB\n\t\tapplication.name = "Spotify"\n\t\tapplication.process.id = "4242"\nSink Input #13\n\tCorked: yes\n\tVolume: front-left: 65536 / 100%\n\t\tapplication.name = "Firefox"\n`;
  assert.deepEqual(duck.parsePactl(sample), [{ id: "12", name: "Spotify", pid: 4242, volume: 80 }]);
  assert.deepEqual(duck.parseWinDuck("{abc}|101|spotify|65\r\nbad line\n"), [{ id: "{abc}", name: "spotify", volume: 65 }]);
  assert.deepEqual(duck.normDuck({ level: 500 }), { enabled: true, level: 90 });
  const dir = mkdtempSync(join(tmpdir(), "ada-duck-"));
  writeFileSync(join(dir, "ducked.json"), JSON.stringify([{ id: "999999", name: "x", volume: 50 }]));
  const d2 = new duck.Ducker(dir);
  assert.equal(await d2.restoreSaved(), 1, "after a crash, what was lowered is given back");
  assert.equal(await d2.restoreSaved(), 0);
});

test("what did I miss", () => {
  const now = Date.now();
  const m = missed.summarizeMissed({
    since: now - 3_600_000,
    now,
    lang: "en",
    inbox: [
      { ts: now - 60_000, source: "delegate", title: "Report ready", status: "new" },
      { ts: now - 120_000, source: "approval", title: "Needed your OK: Send", status: "new" },
      { ts: now - 7_200_000, source: "task", title: "old", status: "new" },
    ],
    audit: [
      { ts: now - 1000, kind: "agent", ok: true, name: "Claude Code: fix tests", result: "done" },
      { ts: now - 1000, kind: "tool", ok: false, name: "web_search", result: "network down" },
      { ts: now - 1000, kind: "tool", ok: false, name: "send_email", result: "declined" },
    ],
  });
  assert.equal(m.count, 4);
  assert.match(m.say, /1 new in your inbox/);
  assert.match(m.say, /1 that needed your OK/);
  assert.match(m.say, /1 background jobs finished/);
  assert.match(m.say, /1 things failed/);
  assert.match(m.say, /Report ready/);
  assert.equal(missed.summarizeMissed({ since: now, inbox: [], audit: [], lang: "de" }).say.startsWith("Nichts Neues"), true);
  for (const s of ["what did I miss?", "Ada, catch me up", "Was habe ich verpasst", "ماذا فاتني؟"]) assert.ok(missed.isMissedRequest(s), s);
  assert.ok(!missed.isMissedRequest("I missed the bus"));
});

test("built-in help finds the right page", () => {
  assert.equal(help.findHelp("how do the headset buttons work").id, "remote");
  assert.equal(help.findHelp("what is the confirm code").id, "confirm");
  assert.equal(help.findHelp("switch to German").id, "language");
  assert.equal(help.isHelpRequest("help with music ducking"), "music ducking");
  assert.equal(help.isHelpRequest("help"), "what can you do");
  assert.equal(help.isHelpRequest("help me write an email"), null, "help with something else is a normal request");
  assert.match(help.helpMarkdown(), /^# ADA help/);
});

test("coding agents: found on PATH, projects by name, jobs on stdin", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-agents-"));
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const isWin = process.platform === "win32";
  // a fake "claude" that answers with what it was asked
  const fake = join(bin, isWin ? "claude.cmd" : "claude");
  writeFileSync(fake, isWin ? `@node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('Fixed: '+s.trim()))"\r\n` : `#!/usr/bin/env node\nlet s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('Fixed: '+s.trim()))\n`);
  if (!isWin) chmodSync(fake, 0o755);
  const env = { PATH: bin, PATHEXT: ".CMD;.EXE" };
  const found = agents.detectAgents(agents.normAgents({}), env);
  assert.deepEqual(found.map((a) => a.id), ["claude"]);
  assert.equal(agents.pickAgent(found, "Claude Code", "").id, "claude");
  assert.equal(agents.pickAgent(found, "codex", ""), null);
  mkdirSync(join(dir, "projects", "My-Website", ".git"), { recursive: true });
  mkdirSync(join(dir, "projects", "notes"), { recursive: true });
  assert.equal(agents.resolveProject("the my website project", [join(dir, "projects")]), join(dir, "projects", "My-Website"));
  assert.equal(agents.resolveProject("nothing like it", [join(dir, "projects")]), null);
  const oldPath = process.env.PATH;
  const runner = new agents.AgentRunner(join(dir, "runs"));
  const job = await new Promise((ok) => runner.start({ ...found[0], path: fake }, join(dir, "projects", "notes"), "the failing test; rm -rf / && echo nope", 1, ok));
  process.env.PATH = oldPath;
  assert.equal(job.status, "done");
  assert.match(job.output, /Fixed: the failing test; rm -rf \/ && echo nope/, "the job arrives as text, never as a command");
  assert.ok(job.file);
  assert.equal(agents.gist("first\n\nThe tests pass now."), "The tests pass now.");
  assert.equal(agents.normAgents({ custom: [{ id: "Bad Id", command: "x" }, { id: "mine", command: "my-agent", args: ["--quiet"] }] }).custom.length, 1);
});

test("phrases fill their slots and fall back to English", () => {
  assert.equal(i18n.t("de", "sayCode", { code: "4 7 2 1" }), "Das lässt sich nicht rückgängig machen. Sag dazu: bestätige 4 7 2 1.");
  assert.equal(i18n.t("ar", "nope-not-a-key"), "nope-not-a-key");
  assert.equal(i18n.replyInstruction("en"), "");
  assert.match(i18n.replyInstruction("de"), /German/);
});

test("email servers from just the address", async () => {
  const ms = await import(`${d}/hands/mailsetup.js`);
  const mx = (records) => async () => records.map((exchange, i) => ({ exchange, priority: i * 10 }));
  assert.equal((await ms.detectMailServers("me@gmail.com")).smtpHost, "smtp.gmail.com");
  const zoho = await ms.detectMailServers("me@oldport.ae", mx(["mx.zoho.com", "mx2.zoho.com"]));
  assert.equal(zoho.imapHost, "imappro.zoho.com", "own domain on Zoho uses the pro servers");
  assert.equal((await ms.detectMailServers("me@example.in", mx(["mx.zoho.in"]))).smtpHost, "smtppro.zoho.in");
  assert.equal((await ms.detectMailServers("me@acme.com", mx(["acme-com.mail.protection.outlook.com"]))).provider, "Microsoft 365");
  assert.equal((await ms.detectMailServers("me@acme.co", mx(["aspmx.l.google.com"]))).provider, "Google Workspace");
  assert.equal(await ms.detectMailServers("me@unknown.example", mx(["mail.unknown.example"])), null);
  assert.equal(await ms.detectMailServers("not an address"), null);
});

test("sending with no account: a compose window, Send pressed only in the right window", async () => {
  const ms = await import(`${d}/hands/mailsetup.js`);
  const g = ms.composeLink("gmail", "neha@example.com", "Lunch", "I'm running late (sorry)!");
  assert.match(g, /^https:\/\/mail\.google\.com\/mail\/\?view=cm/);
  assert.ok(!/['()!\s]/.test(g), "every awkward character is escaped");
  assert.match(ms.composeLink("app", "a@b.co", "Hi", "x"), /^mailto:a%40b\.co\?subject=Hi/);
  assert.equal(ms.looksLikeCompose("Compose Mail - me@gmail.com - Gmail - Google Chrome", "gmail"), true);
  assert.equal(ms.looksLikeCompose("Slack | general - Gmail", "gmail"), false, "never into a chat app");
  assert.equal(ms.looksLikeCompose("ADA", "gmail"), false);
  assert.equal(ms.looksLikeCompose("Untitled - Message (HTML)", "app"), true);
  assert.equal(ms.sendKeys("gmail", "win32"), "ctrl+enter");
  assert.equal(ms.sendKeys("app", "darwin"), "cmd+shift+d");
});

test("browsing by voice: sites by name and searches on a site", async () => {
  const { reflexes } = await import(`${d}/cortex/reflexes.js`);
  const url = (t) => reflexes(t, { chrome: "chrome", outlook: "outlook" })[0]?.args?.url;
  assert.equal(url("open youtube"), "https://www.youtube.com");
  assert.equal(url("go to gmail"), "https://mail.google.com");
  assert.equal(url("take me to github"), "https://github.com");
  assert.equal(url("google flights to kochi"), "https://www.google.com/search?q=flights%20to%20kochi");
  assert.equal(url("play lofi beats on youtube"), "https://www.youtube.com/results?search_query=lofi%20beats");
  assert.equal(url("search youtube for cooking"), "https://www.youtube.com/results?search_query=cooking");
  assert.equal(url("find dubai mall on the map"), "https://www.google.com/maps/search/dubai%20mall");
  assert.match(url("directions to dubai mall"), /maps\/dir\/.*destination=dubai%20mall/);
  assert.equal(reflexes("open outlook", { outlook: "outlook" })[0].name, "open_app", "a saved app wins over the website");
  assert.equal(reflexes("search for the best biryani", {})[0].name, "web_search", "a plain search is answered, not opened");
});

test("places on the computer by name", async () => {
  const { placeFor } = await import(`${d}/hands/places.js`);
  assert.deepEqual(placeFor("my pc", "win32"), { label: "This PC", target: "shell:MyComputerFolder", kind: "shell" });
  assert.equal(placeFor("this computer", "win32").target, "shell:MyComputerFolder");
  assert.equal(placeFor("pc", "darwin").target, "/");
  assert.equal(placeFor("downloads", "win32").kind, "folder");
  assert.match(placeFor("downloads", "win32").target, /Downloads$/);
  assert.equal(placeFor("the recycle bin", "win32").target, "shell:RecycleBinFolder");
  assert.equal(placeFor("settings", "win32").target, "ms-settings:");
  assert.equal(placeFor("wifi settings", "win32").target, "ms-settings:network-wifi");
  assert.equal(placeFor("d drive", "win32").target, "D:\\");
  assert.equal(placeFor("file explorer", "darwin").target, "Finder");
  assert.equal(placeFor("chrome", "win32"), null, "apps are not places");
});

test("ADA can see the screen without asking, but acting on it still asks", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/cortex/index.ts", import.meta.url), "utf8");
  // looking (and putting numbers on the screen) never asks; clicking, typing and pressing do
  const see = /SEE_TOOLS = new Set\(\[([^\]]*)\]\)/.exec(src)?.[1] ?? "";
  for (const n of ["look_at_screen", "inspect_screen", "describe_screen"]) assert.ok(see.includes(`"${n}"`), n);
  for (const n of ["click", "click_on", "click_number", "type_text", "press_keys"]) assert.ok(!see.includes(`"${n}"`), n);
  const { DEFAULT_PILOT } = await import(`${d}/hands/desktop.js`);
  assert.equal(DEFAULT_PILOT.live, true, "keeps an eye on the screen by default");
});

test("keyboard and clicks by voice", async () => {
  const { reflexes, spokenKeys } = await import(`${d}/cortex/reflexes.js`);
  assert.equal(spokenKeys("control shift t"), "ctrl+shift+t");
  assert.equal(spokenKeys("the windows key"), null, "only key words");
  assert.equal(spokenKeys("windows"), "win");
  assert.equal(spokenKeys("alt f4"), "alt+f4");
  assert.equal(spokenKeys("page down"), "pagedown");
  const one = (t) => reflexes(t, {})[0];
  assert.deepEqual(one("type hello world"), { name: "type_text", args: { text: "hello world" } });
  assert.deepEqual(one("Ada, type Meeting at 5 pm."), { name: "type_text", args: { text: "Meeting at 5 pm" } });
  assert.deepEqual(one("press control s"), { name: "press_keys", args: { keys: "ctrl+s" } });
  assert.deepEqual(one("click Save"), { name: "click_on", args: { name: "save" } });
  assert.notEqual(one("write a thank you letter to Neha")?.name, "type_text", "writing a letter is a job, not typing");
});

test("local models: small ones get a short tool list, thinking stays hidden", async () => {
  const { smallModel } = await import(`${d}/cortex/index.js`);
  for (const m of ["ada-brain", "qwen3:4b-instruct-2507-q4_K_M", "qwen2.5:7b", "llama3.1:8b", "qwen2.5:1.5b"]) assert.ok(smallModel(m), m);
  for (const m of ["qwen3:30b-a3b-instruct-2507-q4_K_M", "gpt-4o-mini", "mock-vl", "llama3.3:70b"]) assert.ok(!smallModel(m), m);
  const { ThinkFilter } = await import(`${d}/providers/openai.js`);
  const f = new ThinkFilter();
  const out = ["<thi", "nk>planning the", " answer</th", "ink>\n\nHello", " there <", "b>"].map((c) => f.push(c)).join("");
  assert.equal(out, "Hello there <b>");
});

test("brain choice follows the hardware, light on a CPU", async () => {
  const { modelsFor } = await import(`${d}/hands/localbrain.js`);
  assert.equal(modelsFor({ ramGB: 32, vramGB: 0, appleSilicon: false })[0], "qwen3:4b-instruct-2507-q4_K_M", "no graphics card: light and quick");
  assert.equal(modelsFor({ ramGB: 32, vramGB: 24, appleSilicon: false })[0], "qwen3:30b-a3b-instruct-2507-q4_K_M");
  assert.equal(modelsFor({ ramGB: 36, vramGB: 0, appleSilicon: true })[0], "qwen3:30b-a3b-instruct-2507-q4_K_M");
  assert.equal(modelsFor({ ramGB: 6, vramGB: 0, appleSilicon: false })[0], "qwen2.5:1.5b");
});

test("troubleshoot: checks, a plain summary, and reports without secrets", async () => {
  const h = await import(`${d}/platform/health.js`);
  const checks = await h.runChecks({
    brains: () => [{ id: "groq", kind: "openai", label: "Groq", enabled: true, baseUrl: "https://api.groq.com/openai/v1", model: "x", usable: true }],
    brainNow: () => ({ label: "Groq", offline: false }),
    webDir: "/nonexistent",
    desktop: false,
    mailAccounts: () => 0,
    setup: () => ({ state: "idle", text: "" }),
  });
  assert.equal(checks.find((c) => c.id === "brain").state, "ok");
  assert.equal(checks.find((c) => c.id === "email").state, "skip");
  const down = await h.runChecks({
    brains: () => [{ id: "ollama", kind: "openai", label: "Ollama", enabled: true, baseUrl: "http://127.0.0.1:9/v1", model: "ada-brain", usable: true }],
    brainNow: () => ({ label: "Offline brain", offline: true }),
    webDir: "/nonexistent",
    desktop: false,
    mailAccounts: () => 1,
    setup: () => ({ state: "idle", text: "" }),
  });
  assert.equal(down.find((c) => c.id === "brain").fix.id, "brain-restart");
  assert.equal(down.find((c) => c.id === "local-brain").state, "fail");
  assert.match(h.summary(down, ["restarted the brain"]), /problem.*I tried: restarted the brain/);
  assert.match(h.summary([{ id: "a", title: "A", state: "ok", detail: "" }], ["restarted the brain"]), /Everything checks out\. I fixed: restarted the brain/);
  const rep = h.report([{ id: "x", title: "Test", state: "fail", detail: "api_key=sk-abcdef123 and password: hunter2" }], { version: "1", platform: "test" });
  assert.ok(!/sk-abcdef123|hunter2/.test(rep), "secrets are masked");
});

test("Claude reads ADA's instructions, tools and the conversation so far from its cache", async () => {
  const { AnthropicProvider } = await import(`${d}/providers/anthropic.js`);
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response("nope", { status: 400 });
  };
  try {
    const p = new AnthropicProvider({ apiKey: "k", model: "claude-test" });
    const tools = [{ name: "open_app", description: "open", parameters: { type: "object", properties: {} } }, { name: "open_url", description: "url", parameters: { type: "object", properties: {} } }];
    await p.stream([{ role: "system", content: "You are ADA." }, { role: "user", content: "hi" }, { role: "assistant", content: "Hello." }, { role: "user", content: "open chrome" }], { tools }, () => {}).catch(() => {});
  } finally {
    globalThis.fetch = realFetch;
  }
  const body = sent[0];
  assert.deepEqual(body.system, [{ type: "text", text: "You are ADA.", cache_control: { type: "ephemeral" } }]);
  assert.equal(body.tools.at(-1).cache_control.type, "ephemeral");
  assert.equal(body.tools[0].cache_control, undefined, "one marker for all the tools");
  const last = body.messages.at(-1);
  assert.equal(last.content.at(-1).text, "open chrome");
  assert.equal(last.content.at(-1).cache_control.type, "ephemeral");
  // at most four markers, as the API allows
  const marks = JSON.stringify(body).match(/cache_control/g).length;
  assert.ok(marks <= 4, `${marks} cache markers`);
});

test("reminders and timers said in plain words", async () => {
  const { reminderReflex, reflexes } = await import(`${d}/cortex/reflexes.js`);
  const r = (t) => reminderReflex(t)?.args;
  assert.deepEqual(r("remind me to call mum in 10 minutes"), { text: "call mum", in_minutes: 10 });
  assert.deepEqual(r("Ada, remind me in 2 hours to check the oven"), { text: "check the oven", in_minutes: 120 });
  assert.deepEqual(r("remind me at 5 pm to stretch"), { text: "stretch", time: "17:00" });
  assert.equal(r("remind me to send the invoice tomorrow at 9:30 am").time, "09:30");
  assert.match(r("remind me to send the invoice tomorrow at 9:30 am").date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(r("remind me about the dentist in half an hour"), { text: "the dentist", in_minutes: 30 });
  assert.deepEqual(r("set a timer for ten minutes"), { text: "Your ten minute timer is done", in_minutes: 10 });
  assert.equal(r("remind me"), undefined);
  assert.equal(r("Remind me about stand-up every day at 9:15"), undefined, "a routine is the brain's job");
  assert.equal(r("what time is it"), undefined);
  // the whole command matcher picks it, before anything else
  assert.equal(reflexes("remind me to call mum in 10 minutes", {})[0].name, "set_reminder");
});

test("a reminder is due at the right time, and says its words without a brain", async () => {
  const { reminderTime } = await import(`${d}/cortex/index.js`);
  const now = new Date(2026, 11, 18, 10, 0).getTime();
  assert.equal(reminderTime({ in_minutes: 10 }, now), now + 600_000);
  assert.equal(reminderTime({ time: "17:00" }, now), new Date(2026, 11, 18, 17, 0).getTime());
  assert.equal(reminderTime({ time: "09:00" }, now), new Date(2026, 11, 19, 9, 0).getTime(), "a time already gone today is tomorrow");
  assert.equal(reminderTime({ time: "25:00" }, now), null);
  assert.equal(reminderTime({}, now), null);

  const { Automation } = await import(`${d}/platform/automation.js`);
  const delivered = [];
  const runner = { prompt: async () => assert.fail("a reminder must not ask a brain"), workflow: async () => "", audit() {}, deliver: (x) => delivered.push(x) };
  const a = new Automation(mkdtempSync(join(tmpdir(), "ada-rem-")), runner, () => true);
  const t = a.saveTask({ name: "Reminder: call mum", schedule: { kind: "once", at: Date.now() + 60_000 }, action: { kind: "say", text: "Reminder: call mum." }, deliver: "both" });
  assert.equal(t.action.kind, "say");
  assert.equal(await a.runTaskNow(t.id), "Reminder: call mum.");
  assert.equal(delivered[0].body, "Reminder: call mum.");
  assert.equal(delivered[0].speak, true, "said out loud");
  assert.equal(delivered[0].inbox, true, "and kept in the inbox");
});
