import { PLATFORM_TOOLS } from "../dist/server/platform/tools.js";
// The weather, the live map's groups, and the window settings the desktop app keeps. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const d = "../dist/server";
const { weatherAsk, pickPlace, sayWeather, weatherWords } = await import(`${d}/hands/weather.js`);
const { reflexes } = await import(`${d}/cortex/reflexes.js`);
const { TOOL_DEFS, toolsFor } = await import(`${d}/cortex/tools.js`);
const { ConfigStore } = await import(`${d}/config.js`);
const { openPrefs } = createRequire(import.meta.url)("../desktop/prefs.cjs");

test("weather questions are understood, and real questions are left to the brain", () => {
  assert.deepEqual(weatherAsk("What's the weather?"), { city: "", day: "today" });
  assert.deepEqual(weatherAsk("what's the weather like in kochi tomorrow"), { city: "Kochi", day: "tomorrow" });
  assert.deepEqual(weatherAsk("Ada, will it rain tomorrow?"), { city: "", day: "tomorrow" });
  assert.deepEqual(weatherAsk("weather in New York"), { city: "New York", day: "today" });
  assert.deepEqual(weatherAsk("is it raining in São Paulo right now"), { city: "São Paulo", day: "today" });
  for (const t of ["what's the weather for my trip next week", "write a poem about the weather", "open the weather app", "what time is it", "weather in Dubai on Friday"]) assert.equal(weatherAsk(t), null, t);
  assert.deepEqual(reflexes("weather in Dubai", {}), [{ name: "get_weather", args: { city: "Dubai", day: "today" } }]);
});

test("the bigger of two places with one name, and it says which", () => {
  const kochi = [
    { name: "Kochi", country: "Japan", country_code: "JP", population: 335570, latitude: 33.5, longitude: 133.5 },
    { name: "Kochi", country: "India", country_code: "IN", admin1: "Kerala", population: 677381, latitude: 9.9, longitude: 76.2 },
  ];
  assert.equal(pickPlace(kochi).place, "Kochi, India");
  assert.equal(pickPlace(kochi, "Japan").at.country_code, "JP");
  assert.equal(pickPlace(kochi, "Kerala").place, "Kochi");
  assert.equal(pickPlace([]), null);
});

test("weather said out loud", () => {
  const w = { place: "Dubai", now: { temp: 34, feels: 39, text: "clear", wind: 10 }, today: { high: 36, low: 27, rain: 0, text: "clear" }, tomorrow: { high: 31, low: 24, rain: 60, text: "showers" } };
  assert.equal(sayWeather(w), "34 degrees and clear in Dubai, feels like 39. Today 27 to 36.");
  assert.equal(sayWeather(w, "tomorrow"), "Tomorrow in Dubai: showers, 24 to 31 degrees, 60% chance of rain.");
  assert.equal(weatherWords(95), "thunderstorms");
});

test("characters saved before the weather existed can tell it too; your city is kept", () => {
  const me = { id: "ada", tools: ["get_time"], memory: {} };
  assert.deepEqual(toolsFor(me, [me], true).map((t) => t.name), ["get_time", "get_weather"]);
  const dir = mkdtempSync(join(tmpdir(), "ada-city-"));
  new ConfigStore(dir).update({ home: { city: "  Dubai " } });
  assert.equal(new ConfigStore(dir).get().home.city, "Dubai");
});

test("every ability on the live map is real, and every tool is on it once", () => {
  const src = readFileSync(new URL("../web/src/app/agentweb.ts", import.meta.url), "utf8");
  const listed = [...src.matchAll(/tools: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]));
  assert.equal(new Set(listed).size, listed.length, "a tool is listed twice");
  // these pass the talk between characters: they light the characters themselves
  const missing = Object.keys(TOOL_DEFS).filter((t) => !listed.includes(t) && !["handoff", "consult", "get_time"].includes(t));
  assert.deepEqual(missing, []);
  assert.deepEqual(Object.keys(PLATFORM_TOOLS).filter((t) => !listed.includes(t)), []);
});

test("the window's settings outlive a restart", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "ada-prefs-")), "window.json");
  const p = openPrefs(file, 5);
  assert.equal(p.set("wakeNames", '["adha"]'), true);
  assert.equal(p.set("handsFree", "true"), true);
  assert.equal(p.set("../x", "1"), false);
  assert.equal(p.set("big", "x".repeat(70_000)), false);
  p.flush();
  assert.deepEqual(openPrefs(file).all(), { wakeNames: '["adha"]', handsFree: "true" });
  writeFileSync(file, "{ half a fi");
  assert.deepEqual(openPrefs(file).all(), {});
  const pkg = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
  assert.ok(pkg.build.files.includes("prefs.cjs"), "prefs.cjs ships in the app");
});
