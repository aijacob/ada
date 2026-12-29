// Water, breaks and rest: what you can say, and when she speaks up.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Breaks, breaksAsk, DEFAULT_BREAKS, normBreaks, sayMinutes } from "../dist/server/platform/breaks.js";
import { noDisturb } from "../dist/server/hands/desktop.js";

const MIN = 60_000, NINE = new Date(2026, 11, 29, 9, 0, 0).getTime();
function desk(over = {}) {
  let settings = normBreaks(over), idle = 0, busy = false;
  const told = [], gone = [];
  const b = new Breaks(mkdtempSync(join(tmpdir(), "breaks-")), { settings: () => settings, save: (p) => (settings = normBreaks({ ...settings, ...p })), idle: () => idle, there: () => true, busy: () => busy, tell: (n) => told.push(n), over: (id) => gone.push(id) });
  let now = NINE;
  return { b, told, gone, get settings() { return settings; }, get now() { return now; }, set now(v) { now = v; }, idle: (s) => (idle = s), busy: (v) => (busy = v),
    async pass(minutes, step = 0.25) { for (let i = 0; i < minutes / step; i++) { now += step * MIN; await b.tick(now); } } };
}

test("water and breaks come round by the time spent at the computer", async () => {
  const d = desk({ eyes: { on: false } });
  await d.b.tick(d.now);
  await d.pass(49);
  assert.equal(d.told.length, 0);
  await d.pass(3);
  assert.equal(d.told.length, 1);
  // the glass of water was nearly due, so it comes along
  assert.deepEqual(d.told[0].kinds, ["rest", "water"]);
  assert.match(d.told[0].text, /water/);
  assert.equal(d.told[0].buttons[0][0], "stretch");
  assert.equal(d.told[0].speak, true);
  assert.match(d.told[0].text, /Settings, Day/, "the first one says where to change it");
});

test("away for five minutes is a break, and the computer asleep is one too", async () => {
  const d = desk({ eyes: { on: false }, water: { on: false } });
  await d.b.tick(d.now);
  await d.pass(45);
  d.idle(320);
  await d.pass(1);
  d.idle(0);
  await d.pass(45);
  assert.equal(d.told.length, 0, "the count started again");
  d.now += 40 * MIN; // slept
  await d.b.tick(d.now);
  await d.pass(45);
  assert.equal(d.told.length, 0);
  await d.pass(6);
  assert.equal(d.told.length, 1);
});

test("she waits: nobody there, in a call, just reminded", async () => {
  const d = desk({ rest: { on: false }, eyes: { every: 10 }, water: { every: 15 } });
  await d.b.tick(d.now);
  d.busy(true);
  await d.pass(30);
  assert.equal(d.told.length, 0);
  d.busy(false);
  await d.pass(0.25);
  assert.equal(d.told.length, 1);
  await d.pass(8);
  assert.equal(d.told.length, 1, "never two of them close together");
  await d.pass(3);
  assert.equal(d.told.length, 2);
  d.idle(100);
  await d.pass(4);
  assert.equal(d.told.length, 2);
});

test("the eyes are only shown, and what it is gets said once", async () => {
  const d = desk({ rest: { on: false }, water: { on: false }, eyes: { every: 20 } });
  await d.b.tick(d.now);
  await d.pass(42);
  assert.deepEqual(d.told.map((n) => [n.kind, n.speak, /Settings/.test(n.text)]), [["eyes", false, true], ["eyes", false, false]]);
});

test("later comes back after ten minutes, done is counted, and an answer puts it away everywhere", async () => {
  const d = desk({ rest: { on: false }, eyes: { on: false } });
  await d.b.tick(d.now);
  await d.pass(61);
  assert.equal(d.told[0].kind, "water");
  assert.match(d.b.answer("later", undefined, d.now), /10 minutes/);
  assert.deepEqual(d.gone, [d.told[0].id]);
  await d.pass(9);
  assert.equal(d.told.length, 1);
  await d.pass(2);
  assert.equal(d.told.length, 2);
  assert.equal(d.told[1].kind, "water");
  assert.match(d.b.answer("done", ["water"], d.now), /first glass/);
  assert.match(d.b.run({ action: "done", kinds: ["water"] }, d.now), /2 glasses/);
  assert.match(d.b.run({ action: "count" }, d.now), /2 glasses/);
  // the next day starts at nothing
  assert.match(d.b.run({ action: "count" }, d.now + 24 * 60 * MIN), /haven't told me/);
});

test("bedtime once, and again an hour later; a meal once", async () => {
  const d = desk({ water: { on: false }, rest: { on: false }, eyes: { on: false }, meal: { on: true, at: ["13:00"] } });
  d.now = new Date(2026, 11, 29, 12, 59).getTime();
  await d.b.tick(d.now);
  await d.pass(40);
  assert.deepEqual(d.told.map((n) => n.kind), ["meal"]);
  assert.match(d.told[0].text, /1 pm|eat/);
  d.now = new Date(2026, 11, 29, 23, 29).getTime();
  await d.b.tick(d.now);
  await d.pass(45);
  assert.equal(d.told.length, 2);
  assert.equal(d.told[1].speak, false, "after ten in the evening she only shows it");
  await d.pass(30);
  assert.equal(d.told.length, 3);
  assert.match(d.told[2].text, /Still up/);
});

test("paused, fasting, off and on", async () => {
  const d = desk({ eyes: { on: false } });
  await d.b.tick(d.now);
  assert.match(d.b.run({ action: "pause", kinds: ["water", "meal"], today: true, fasting: true }, d.now), /No water or food/);
  await d.pass(130);
  assert.ok(d.told.length >= 2);
  assert.ok(d.told.every((n) => !n.kinds.includes("water") && !/water/.test(n.text)), "not a word about water on a fast");
  d.b.run({ action: "off" }, d.now);
  assert.equal(d.settings.on, false);
  assert.match(d.b.run({ action: "on" }, d.now), /water every hour, a break every 50 minutes and bed at 11:30 pm/);
  assert.equal(d.settings.on, true);
  assert.match(d.b.run({ action: "set", kinds: ["water"], minutes: 5 }, d.now), /every 15 minutes.*nerves/);
  assert.match(d.b.run({ action: "set", kinds: ["sleep"], at: "22:45" }, d.now), /10:45 pm/);
  assert.deepEqual(d.settings.sleep.at, ["22:45"]);
});

test("what you can say", () => {
  const yes = [
    ["remind me to drink water every 45 minutes", { action: "set", kinds: ["water"], minutes: 45 }],
    ["Ada, remind me to drink some water every hour", { action: "set", kinds: ["water"], minutes: 60 }],
    ["remind me to take a break every half an hour", { action: "set", kinds: ["rest"], minutes: 30 }],
    ["remind me to stretch every two hours", { action: "set", kinds: ["rest"], minutes: 120 }],
    ["remind me to rest my eyes every twenty minutes", { action: "set", kinds: ["eyes"], minutes: 20 }],
    ["remind me to sit up straight every 40 minutes", { action: "set", kinds: ["posture"], minutes: 40 }],
    ["remind me to go to bed every night at 11", { action: "set", kinds: ["sleep"], at: "23:00" }],
    ["remind me to eat lunch every day at 1 pm", { action: "set", kinds: ["meal"], at: "13:00" }],
    ["stop the water reminders", { action: "off", kinds: ["water"] }],
    ["turn off break reminders", { action: "off" }],
    ["stop reminding me to drink water", { action: "off", kinds: ["water"] }],
    ["turn on the water reminders", { action: "on", kinds: ["water"] }],
    ["turn break reminders on", { action: "on" }],
    ["pause the break reminders for two hours", { action: "pause", minutes: 120 }],
    ["no water reminders today", { action: "pause", today: true, kinds: ["water"] }],
    ["I'm fasting today", { action: "pause", kinds: ["water", "meal"], today: true, fasting: true }],
    ["I just had a glass of water", { action: "done", kinds: ["water"] }],
    ["I drank some water", { action: "done", kinds: ["water"] }],
    ["how much water have I had today?", { action: "count" }],
    ["when is my next break?", { action: "status" }],
    ["stretch with me", { action: "now", kinds: ["rest"] }],
  ];
  for (const [said, want] of yes) assert.deepEqual(breaksAsk(said), want, said);
  for (const said of ["remind me to drink water at 5 pm", "remind me to take my medicine every 8 hours", "remind me to call mum every day at 6", "remind me to water the plants every two days", "what is the boiling point of water", "take a break", "I need a break", "later", "done", "no", "stop", "remind me in ten minutes", "how much water should I drink", "I had a fight with my boss", "remind me to feed the cat every evening at 7", "set a reminder for the meeting"]) assert.equal(breaksAsk(said), null, said);
  // just after she asked, short answers count
  assert.deepEqual(breaksAsk("done", true), { action: "done" });
  assert.deepEqual(breaksAsk("had some", true), { action: "done" });
  assert.deepEqual(breaksAsk("later", true), { action: "later" });
  assert.deepEqual(breaksAsk("in twenty minutes", true), { action: "later", minutes: 20 });
  assert.deepEqual(breaksAsk("not now", true), { action: "later" });
  assert.deepEqual(breaksAsk("no thanks", true), { action: "skip" });
});

test("settings are kept within reason", () => {
  assert.deepEqual(normBreaks(undefined), DEFAULT_BREAKS);
  const n = normBreaks({ on: false, water: { on: true, every: 1 }, rest: { every: 9999 }, meal: { on: true, at: ["7:5", "25:00", "8:15", "08:15"] }, from: "x" });
  assert.equal(n.on, false);
  assert.equal(n.water.every, 15);
  assert.equal(n.rest.every, 180);
  assert.deepEqual(n.meal.at, ["08:15"]);
  assert.equal(n.from, "08:00");
  assert.equal(sayMinutes(90), "an hour and a half");
  assert.equal(sayMinutes(50), "50 minutes");
});

test("a call, slides or a film: not now; her own window: fine", () => {
  assert.equal(noDisturb({ app: "Zoom", title: "Zoom Meeting" }, false), true);
  assert.equal(noDisturb({ app: "chrome", title: "Meet - abc-defg-hij" }, false), true);
  assert.equal(noDisturb({ app: "POWERPNT", title: "PowerPoint Slide Show - Plan" }, false), true);
  assert.equal(noDisturb({ app: "vlc", title: "Film" }, true), true);
  assert.equal(noDisturb({ app: "ADA", title: "ADA" }, true), false);
  assert.equal(noDisturb({ app: "chrome", title: "How to run a good meeting" }, false), false);
  assert.equal(noDisturb({ app: "Code", title: "breaks.ts" }, false), false);
});
