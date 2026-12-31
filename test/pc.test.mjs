// What people say to the computer, in their own words, and what it sets off. No brain involved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const at = (m) => import(new URL(`../dist/server/${m}.js`, import.meta.url));
const { dayReflex } = await at("cortex/day");
const { instantCommand, pilotToggle } = await at("cortex/instant");
const { reflexes } = await at("cortex/reflexes");
const { saying, selectionAsk } = await at("cortex/sayings");
const { factAsk } = await at("cortex/facts");
const { mindAsk, sayFound } = await at("agents/ask");
const { Agents } = await at("agents/index");
const { DEFAULT_CONFIG } = await at("config");
const { hints } = await at("voice/ears");

const apps = DEFAULT_CONFIG.hands.apps, contacts = ["Gautham", "Mum", "Neha"];
function route(t) {
  const d = dayReflex(t, { lists: { find: () => null }, timeline: false, home: true, names: [], freshFile: false, fromPhone: false, phone: false, discord: false });
  if (d) return d.name;
  if (selectionAsk(t)) return "select";
  if (factAsk(t)) return "fact";
  return saying(t, { apps, contacts })?.name ?? (pilotToggle(t) ? "toggle" : instantCommand(t)?.tool ?? reflexes(t, apps)[0]?.name ?? "brain");
}

test("everyday words reach the right ability", () => {
  const lines = readFileSync(new URL("./fixtures/phrases.txt", import.meta.url), "utf8").split("\n").filter((l) => l && l[0] !== "#"), wrong = [];
  for (const l of lines) {
    const [said, want] = l.split(" => "), got = route(said);
    if (!want.split("|").includes(got)) wrong.push(`${said}: ${got}, not ${want}`);
  }
  assert.ok(lines.length > 200);
  assert.ok(wrong.length <= lines.length * 0.02, wrong.join("\n"));
});

test("alarms and snooze", () => {
  const s = (t) => saying(t, { apps, contacts });
  assert.deepEqual(s("wake me in 9 minutes").args, { text: "Time to get up", in_minutes: 9, alarm: true });
  assert.equal(s("wake me at half past six").args.time, "06:30");
  assert.equal(s("set an alarm for seven").args.alarm, true);
});

test("the team, one helper, and old chats, by voice", async () => {
  const { mkdtempSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path");
  const agents = new Agents(mkdtempSync(join(tmpdir(), "ada-ag-"))), ask = (t, o = {}) => mindAsk(t, { agents, chats: true, brain: true, ...o });
  assert.deepEqual(ask("Ada, put the team on finding us a flat in Kochi"), { name: "team", args: { goal: "Finding us a flat in Kochi" } });
  assert.deepEqual(ask("ask the researcher what heat pumps cost"), { name: "team", args: { goal: "What heat pumps cost", who: "researcher" } });
  assert.equal(ask("ask the plumber to come at five"), null);
  assert.equal(ask("ask the team to do it"), null);
  assert.equal(ask("put the team on finding us a flat", { brain: false }), null);
  assert.deepEqual(ask("what did I say about the boiler?"), { name: "search_chats", args: { query: "the boiler" } });
  assert.deepEqual(ask("search my WhatsApp chats for the address"), { name: "search_chats", args: { query: "the address", from: "WhatsApp" } });
  for (const t of ["what did you say?", "what did I say", "what did I tell you", "search for chat apps"]) assert.equal(ask(t), null, t);
  assert.equal(ask("what did I say about the boiler?", { chats: false }), null);
  assert.equal(sayFound("Looked for “the boiler”:\n\n[WhatsApp · 12 March 2026 · Meera]\nMeera: did you book the boiler man?\nYou: Yes, Thursday at ten"), "On 12 March 2026 in WhatsApp with Meera, Meera said “did you book the boiler man?”, and you said “Yes, Thursday at ten”.");
});

test("names she should expect, in the form the recogniser takes", () => {
  assert.equal(hints(["Ada", "Gautham", "ada", "x", "a/b:c"]), "Ada :2.0/Gautham :2.0/a b c :2.0");
});
