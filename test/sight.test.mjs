// What the camera means: following, hand signs and expressions. No camera, no models, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const d = "../dist/server";
const { Attention, GestureReader, ExpressionReader, GESTURES, swings, cameraAsk, sayWhatISee } = await import(`${d}/sight.js`);
const face = (x = 0.5, y = 0.4, shapes = {}) => ({ x, y, size: 0.3, roll: 0, shapes });
const hand = (gesture, x = 0.75, y = 0.35, o = {}) => ({ x, y, size: 0.2, gesture, score: 0.8, ...o });

/** Run frames 100 ms apart. */
const play = (reader, seconds, frame, from = 0) => {
  const out = [];
  for (let at = from; at < from + seconds * 1000; at += 100) {
    const r = reader.update({ at, ...frame((at - from) / 1000) });
    out.push(r && typeof r === "object" ? { ...r } : r);
  }
  return out;
};

test("she follows you as you walk, and comes back when you do", () => {
  const a = new Attention();
  const right = play(a, 3, (t) => ({ face: face(0.5 + Math.min(0.4, t * 0.2)) })).at(-1);
  assert.equal(right.what, "face");
  assert.ok(right.x > 0.6, `turned to the right side: ${right.x}`);
  const left = play(a, 3, () => ({ face: face(0.1) }), 3000).at(-1);
  assert.ok(left.x < -0.7);
  // too far for the face model: the body is followed instead
  assert.equal(play(a, 2, () => ({ face: null, body: { x: 0.8, y: 0.3, size: 0.1 } }), 6000).at(-1).what, "body");
  // out of the room: held for a moment, then nobody
  const gone = play(a, 5, () => ({ face: null }), 8000);
  assert.ok(gone[5]);
  assert.equal(gone.at(-1), null);
});

test("a raised hand leads; a resting, folded or still one doesn't", () => {
  const a = new Attention();
  play(a, 1, () => ({ face: face() }));
  const moving = play(a, 2, (t) => ({ face: face(), hands: [hand("None", 0.6 + 0.25 * Math.sin(t * 3), 0.3)] }), 1000);
  assert.equal(moving.at(-1).what, "hand");
  const still = play(a, 6, () => ({ face: face(), hands: [hand("None", 0.85, 0.3)] }), 3000);
  assert.equal(still.at(-1).what, "face", "gives up on a hand that just stays there");
  const b = new Attention();
  assert.equal(play(b, 2, (t) => ({ face: face(), hands: [hand("None", 0.5 + t * 0.05, 0.95)] })).at(-1).what, "face", "hanging or folded");
  assert.equal(play(new Attention(), 2, (t) => ({ face: face(), hands: [hand("None", 0.52 + t * 0.01, 0.5)] })).at(-1).what, "face", "chin in hand");
});

test("a sign counts once, only when held still, and again only after letting go", () => {
  const g = new GestureReader();
  assert.deepEqual(play(g, 3, () => ({ hands: [hand("Thumb_Up")] })).filter(Boolean), ["up"]);
  assert.deepEqual(play(g, 1, () => ({ hands: [] }), 3000).filter(Boolean), []);
  assert.deepEqual(play(g, 3, () => ({ hands: [hand("Thumb_Up")] }), 4000).filter(Boolean), ["up"]);
  // a moment isn't enough, least of all for a yes
  assert.deepEqual(play(new GestureReader(), 0.8, () => ({ hands: [hand("Thumb_Up")] })).filter(Boolean), []);
  // unsure, tiny (far away or in a poster) or moving hands don't count
  assert.deepEqual(play(new GestureReader(), 3, () => ({ hands: [hand("Thumb_Up", 0.7, 0.3, { score: 0.4 })] })).filter(Boolean), []);
  assert.deepEqual(play(new GestureReader(), 3, () => ({ hands: [hand("Thumb_Up", 0.7, 0.3, { size: 0.05 })] })).filter(Boolean), []);
  assert.deepEqual(play(new GestureReader(), 3, (t) => ({ hands: [hand("Pointing_Up", 0.1 + t * 0.28)] })).filter(Boolean), []);
  // one missed picture in the middle doesn't spoil it
  assert.deepEqual(play(new GestureReader(), 2, (t) => ({ hands: Math.abs(t - 0.5) < 0.05 ? [] : [hand("Victory")] })).filter(Boolean), ["peace"]);
});

test("waving is not the same as holding up a palm", () => {
  assert.deepEqual(play(new GestureReader(), 2.4, (t) => ({ hands: [hand("Open_Palm", 0.6 + 0.09 * Math.sin(t * 9))] })).filter(Boolean), ["wave"]);
  assert.deepEqual(play(new GestureReader(), 2.4, () => ({ hands: [hand("Open_Palm")] })).filter(Boolean), ["palm"]);
  assert.equal(swings([0, 1, 0, 1, 0], 0.5), 3);
  assert.equal(swings([0, 0.1, 0, 0.1], 0.5), 0);
});

test("expressions differ from your own resting face, and flickers are ignored", () => {
  const smile = (v) => ({ mouthSmileLeft: v, mouthSmileRight: v });
  const e = new ExpressionReader();
  play(e, 4, () => ({ face: face(0.5, 0.4, smile(0.12)) }));
  assert.equal(e.current, "neutral");
  play(e, 0.2, () => ({ face: face(0.5, 0.4, smile(0.9)) }), 4000);
  assert.equal(e.current, "neutral", "a flicker");
  assert.ok(play(e, 1.5, () => ({ face: face(0.5, 0.4, smile(0.8)) }), 4200).includes("smiling"));
  assert.ok(play(e, 2, () => ({ face: face(0.5, 0.4, smile(0.12)) }), 5700).includes("neutral"));
  // someone whose brow always sits low isn't frowning
  const low = new ExpressionReader();
  assert.deepEqual(play(low, 8, () => ({ face: face(0.5, 0.4, { browDownLeft: 0.42, browDownRight: 0.42 }) })).filter(Boolean), []);
  assert.ok(play(low, 2, () => ({ face: face(0.5, 0.4, { browDownLeft: 0.9, browDownRight: 0.9 }) }), 8000).includes("frowning"));
});

test("camera words, said or typed", () => {
  for (const t of ["turn on the camera", "Ada, turn on your camera please", "watch me", "turn the webcam on"]) assert.equal(cameraAsk(t), "on", t);
  for (const t of ["turn off the camera", "Hey Ada, stop watching me.", "turn camera off"]) assert.equal(cameraAsk(t), "off", t);
  for (const t of ["follow me", "follow my hand", "follow me around"]) assert.equal(cameraAsk(t), "follow", t);
  assert.equal(cameraAsk("stop following me"), "unfollow");
  assert.equal(cameraAsk("can you see me?"), "see");
  for (const t of ["look at me", "open the camera app", "take a picture with my camera", "follow up with me tomorrow", "find photos of my camera"]) assert.equal(cameraAsk(t), null, t);
  assert.match(sayWhatISee({ on: false, seen: null, expression: "neutral" }), /camera is off/);
  assert.match(sayWhatISee({ on: true, seen: "face", expression: "smiling" }), /smiling/);
  assert.match(sayWhatISee({ on: true, seen: "body", expression: "smiling" }), /too far/);
});

test("the camera is private: off by default, kept off the network, and no usage reporting", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.match(read("web/src/app/camera.ts"), /agreed: false,\n\s+on: false,/);
  assert.match(read("web/src/app/camera.ts"), /tellBrain: false/);
  for (const f of ["web/src/app/camera.ts", "src/sight.ts"]) assert.doesNotMatch(read(f), /fetch\(|api\.(put|post)|link\.send|toDataURL|toBlob|MediaRecorder/, f);
  // from version 1.0 the vision library reports usage to Google: stay on one that doesn't
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.devDependencies["@mediapipe/tasks-vision"], "0.10.35");
  const lib = new URL("../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs", import.meta.url);
  if (existsSync(lib)) assert.doesNotMatch(readFileSync(lib, "utf8"), /https:\/\/[a-z.]*googleapis\.com|sendBeacon/);
  // a hand sign can do no more than a headset button
  assert.deepEqual([...new Set(GESTURES.map((g) => g.does))].sort(), ["allow", "deny", "hello", "none", "repeat", "stop", "talk"]);
});
