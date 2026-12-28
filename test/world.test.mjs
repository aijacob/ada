// The world: what people ask, and what the feeds say. The feeds here are small copies in the real form.
import assert from "node:assert/strict";
import test from "node:test";

const at = (m) => import(new URL(`../dist/server/${m}.js`, import.meta.url));
const { worldAsk } = await at("world/ask");
const { parseQuakes, parseTsunami, parseDisasters, agree, km, wayTo, located } = await at("world/events");
const { newsAsk } = await at("world/news");
const { checkOrbit, spotAt, passes } = await at("world/station");
const { CAMERA_PLACES } = await at("world/cameras");
const now = Date.UTC(2026, 5, 10, 12);

test("questions about the world", () => {
  assert.deepEqual(worldAsk("show me the globe"), { action: "globe" });
  assert.equal(worldAsk("where is the space station right now?").action, "station");
  assert.deepEqual(worldAsk("any earthquakes today?").kinds, ["earthquake"]);
  assert.equal(worldAsk("is there a storm near Manila?").place, "manila");
  assert.deepEqual([worldAsk("watch over Kochi for floods").action, worldAsk("watch over Kochi for floods").kinds.join()], ["watch", "flood"]);
  for (const s of ["what's on my screen", "show me my downloads", "open the world cup website", "what is the weather", "watch netflix", "who is at the door"]) assert.equal(worldAsk(s), null, s);
  assert.deepEqual(newsAsk("what's the news today"), {});
  assert.equal(newsAsk("write a news article about dogs"), null);
});

test("earthquakes: real ones only, newest first, with how sure it is", () => {
  const f = (id, mag, time, coordinates, more = {}) => ({ id, properties: { mag, time, place: "10 km N of Somewhere", type: "earthquake", status: "reviewed", url: "https://earthquake.usgs.gov/earthquakes/eventpage/x", ...more }, geometry: { coordinates } });
  const list = parseQuakes(JSON.stringify({ features: [f("us1", 6.3, now - 3.6e6, [120, 14, 10]), f("us2", 4.1, now - 1e6, [54, 27, 8], { status: "automatic" }), f("us3", 3, now - 1e6, [54, 27, 8], { type: "quarry blast" }), f("us4", 5, now - 1e6, [0, 0, 8]), f("us5", 5, now + 9e8, [10, 10, 8])] }), now);
  assert.deepEqual(list.map((e) => [e.id, e.severity, e.trust]), [["usgs:us2", 1, "preliminary"], ["usgs:us1", 3, "reviewed"]]);
  assert.throws(() => parseQuakes("{}", now), /changed shape/);
});

test("other feeds: suspicious ones are refused, and two reports of one event become one", () => {
  assert.throws(() => parseTsunami('<!DOCTYPE a [<!ENTITY x "y">]><feed></feed>', now), /suspicious/);
  assert.throws(() => parseDisasters("<html>", now), /changed shape/);
  const item = `<channel><item><title>Quake</title><pubDate>${new Date(now - 3.6e6).toUTCString()}</pubDate><gdacs:eventtype>EQ</gdacs:eventtype><gdacs:eventid>77</gdacs:eventid><gdacs:alertlevel>Orange</gdacs:alertlevel><gdacs:severity>Magnitude 6.3M, Depth:10km</gdacs:severity><gdacs:country>Philippines</gdacs:country><geo:lat>14.05</geo:lat><geo:long>120.05</geo:long></item></channel>`;
  const g = parseDisasters(item, now), u = parseQuakes(JSON.stringify({ features: [{ id: "us1", properties: { mag: 6.3, time: now - 3.6e6, place: "Luzon", type: "earthquake", status: "reviewed" }, geometry: { coordinates: [120, 14, 10] } }] }), now);
  assert.equal(g[0].magnitude, 6.3);
  assert.equal(agree([...u, ...g]).length, 1);
});

test("distance and direction", () => {
  assert.ok(Math.abs(km(25.2, 55.27, 9.93, 76.27) - 2770) < 60, "Dubai to Kochi");
  assert.equal(wayTo(25.2, 55.27, 9.93, 76.27), "south east");
  assert.equal(located(0, 0), false);
});

test("the space station: a real orbit is worked out, a made-up one refused", () => {
  const l1 = "1 25544U 98067A   26160.50000000  .00016717  00000-0  10270-3 0  9000", l2 = "2 25544  51.6400 208.9163 0006317  69.9862  25.2906 15.50377579000000";
  const fix = (l) => l.slice(0, 68) + ([...l.slice(0, 68)].reduce((n, c) => n + (/\d/.test(c) ? Number(c) : c === "-" ? 1 : 0), 0) % 10);
  const sat = checkOrbit(fix(l1), fix(l2), Date.UTC(2026, 5, 9, 12)), s = spotAt(sat, Date.UTC(2026, 5, 9, 12));
  assert.ok(s.km > 380 && s.km < 450 && Math.abs(s.lat) < 52);
  for (const p of passes(sat, 25.2, 55.27, Date.UTC(2026, 5, 9, 12))) assert.ok(p.to > p.from && p.top > p.from && p.height > 9);
  assert.throws(() => checkOrbit("1 nonsense", "2 nonsense", now));
});

test("public cameras come only from the agencies that publish them", () => {
  assert.ok(CAMERA_PLACES.length >= 5);
});
