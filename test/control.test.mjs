// Using the computer by voice from across the room: numbers on the screen, shortcuts by name,
// several steps in one breath, reading the screen to click, and the far-away settings. Pure logic.
import { test } from "node:test";
import assert from "node:assert/strict";

const d = "../dist/server";
const { reflexes, chainReflexes, shortcutReflex, spokenNumber } = await import(`${d}/cortex/reflexes.js`);
const desk = await import(`${d}/hands/desktop.js`);
const help = await import(`${d}/cortex/help.js`);
const { normVoice } = await import(`${d}/config.js`);

const one = (t) => {
  const r = reflexes(t, {});
  assert.equal(r.length, 1, `${t} -> ${JSON.stringify(r)}`);
  return r[0];
};

test("numbers on the screen by voice", () => {
  assert.equal(one("Ada, show numbers.").name, "show_numbers");
  assert.equal(one("show me the labels").name, "show_numbers");
  assert.equal(one("hide the numbers").name, "hide_numbers");
  assert.deepEqual(one("click 7").args, { number: 7 });
  assert.deepEqual(one("Click seven.").args, { number: 7 });
  assert.deepEqual(one("tap number twenty one").args, { number: 21 });
  assert.deepEqual(one("double click 12").args, { number: 12, double: true });
  assert.deepEqual(one("right-click three").args, { number: 3, button: "right" });
  assert.deepEqual(one("7").args, { number: 7 });
  // names still click by name
  assert.deepEqual(one("click save"), { name: "click_on", args: { name: "save" } });
});

test("spoken numbers", () => {
  assert.equal(spokenNumber("42"), 42);
  assert.equal(spokenNumber("forty two"), 42);
  assert.equal(spokenNumber("ninety-nine"), 99);
  assert.equal(spokenNumber("save"), null);
  assert.equal(spokenNumber("100"), null);
});

test("shortcuts by name, per platform", () => {
  assert.deepEqual(shortcutReflex("new tab", "win32"), { name: "press_keys", args: { keys: "ctrl+t" } });
  assert.deepEqual(shortcutReflex("new tab", "darwin"), { name: "press_keys", args: { keys: "cmd+t" } });
  assert.equal(shortcutReflex("redo", "win32").args.keys, "ctrl+y");
  assert.equal(shortcutReflex("redo", "darwin").args.keys, "cmd+shift+z");
  assert.equal(shortcutReflex("go back", "win32").args.keys, "alt+left");
  assert.equal(shortcutReflex("refresh the page", "win32").args.keys, "f5");
  assert.equal(shortcutReflex("go to the bottom", "win32").args.keys, "ctrl+end");
  assert.equal(shortcutReflex("show desktop", "win32").args.keys, "win+d");
  assert.equal(shortcutReflex("show desktop", "darwin"), null);
  assert.equal(shortcutReflex("what time is it", "win32"), null);
  assert.equal(one("Undo.").name, "press_keys");
  assert.equal(one("select all").args.keys.endsWith("+a"), true);
});

test("scrolling", () => {
  assert.deepEqual(one("scroll down").args, { direction: "down", amount: 5 });
  assert.deepEqual(one("scroll up a lot").args, { direction: "up", amount: 15 });
  assert.deepEqual(one("scroll down a little").args, { direction: "down", amount: 2 });
});

test("several steps in one breath", () => {
  const c = reflexes("Press tab, then press enter, then select all.", {});
  assert.equal(c.length, 3);
  assert.ok(c.every((r) => r.chain));
  assert.deepEqual(c.map((r) => r.args.keys), ["tab", "enter", c[2].args.keys]);
  const web = reflexes("open chrome, then new tab, then type cats and press enter", {});
  assert.deepEqual(web.map((r) => r.name), ["open_app", "press_keys", "type_text", "press_keys"]);
  assert.equal(web[2].args.text, "cats");
  // "then" inside quotes is typed, not split
  const q = reflexes('type "hello then bye" then press enter', {});
  assert.equal(q[0].args.text, "hello then bye");
  assert.equal(q.length, 2);
  // one step the computer can't do straight away: the whole thing goes to the brain
  assert.equal(chainReflexes("open chrome, then write me a poem about the sea", {}), null);
  assert.deepEqual(reflexes("click 4 then wait 2 seconds then press enter", {}).map((r) => r.name), ["click_number", "wait", "press_keys"]);
});

test("ordinary talk is left alone", () => {
  for (const t of ["what time is it", "tell me a joke", "how was your day", "show me the weather tomorrow"]) assert.deepEqual(reflexes(t, {}), [], t);
});

test("clickable targets: one badge per place, in reading order", () => {
  const t = desk.targetsFrom(["300\t10\t80\t30\tButton Send", "10\t12\t60\t30\tButton Back", "302\t12\t76\t26\tText Send", "5\t100\t3\t3\tTiny", "50\t60\t100\t24\tEdit Search"]);
  assert.deepEqual(t.map((x) => x.label), ["Button Back", "Button Send", "Edit Search"]);
});

test("reading the screen finds the words to click", () => {
  const rows = ["10\t10\t40\t12\tFile", "60\t10\t40\t12\tEdit", "LINE", "10\t50\t60\t14\tRecent", "80\t50\t70\t14\tdownloads", "LINE", "10\t90\t90\t14\tSave as PDF"];
  const hit = desk.matchText(rows, "Downloads");
  assert.ok(hit);
  assert.equal(hit.x, 115);
  assert.equal(hit.y, 57);
  assert.ok(desk.matchText(rows, "save as pdf"));
  assert.equal(desk.matchText(rows, "Settings"), null);
});

test("far-away settings", () => {
  const v = normVoice({ range: "room", loudness: 999 });
  assert.equal(v.range, "room");
  assert.equal(v.loudness, 200);
  assert.equal(v.keepAwake, true);
  assert.equal(normVoice({}).range, "near");
  assert.equal(normVoice({ keepAwake: false }).keepAwake, false);
});

test("help explains it", () => {
  assert.equal(help.findHelp("how do I use it from across the room")?.id, "faraway");
  assert.equal(help.findHelp("show numbers")?.id, "faraway");
});
