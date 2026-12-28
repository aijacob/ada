// One microphone at a time. ADA once left the old microphone session running each time she stopped
// listening: its silence was mixed into the next request, and "Ada, what time is it?" became
// "Eight of them, what time is it?".
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));

/* A browser's sound system, as far as it matters here: a capture runs until its context is closed. */
const contexts = [];
const streams = [];
let holdMic = null;
class FakeContext {
  state = "running";
  audioWorklet = { addModule: async () => {} };
  destination = {};
  constructor() {
    contexts.push(this);
  }
  createMediaStreamSource(stream) {
    this.stream = stream;
    return { connect() {}, disconnect() {} };
  }
  createGain() {
    return { gain: {}, connect() {}, disconnect() {} };
  }
  async resume() {}
  async close() {
    this.state = "closed";
  }
}
const sent = [];
Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { documentElement: { style: {} }, addEventListener() {}, createElement: () => ({ style: {}, append() {}, setAttribute() {} }), querySelector: () => null },
  AudioContext: FakeContext,
  AudioWorkletNode: class {
    port = {};
    constructor(ctx) {
      ctx.node = this;
    }
    connect() {}
    disconnect() {}
  },
  fetch: async (_url, o) => {
    sent.push(new Int16Array((await o.body.arrayBuffer()).slice(44)));
    return { ok: true, json: async () => ({ text: "Ada, what time is it?" }) };
  },
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    userAgent: "test",
    language: "en",
    mediaDevices: {
      getUserMedia: async () => {
        const track = { live: true, stop: () => (track.live = false) };
        const stream = { getTracks: () => [track], track };
        streams.push(stream);
        if (holdMic) await holdMic;
        return stream;
      },
    },
  },
});

const out = join(mkdtempSync(join(tmpdir(), "ada-listener-")), "voice.cjs");
require("esbuild").buildSync({ entryPoints: [join(root, "web/src/app/voice.ts")], bundle: true, format: "cjs", platform: "node", outfile: out, logLevel: "error", define: { "import.meta.url": '"file:///ada/"' }, external: ["@huggingface/transformers", "kokoro-js"] });
const { Listener } = require(out);

const running = () => contexts.filter((c) => c.state !== "closed" && c.node);
/** One moment of sound: every capture that is still running delivers a piece, silent if its microphone was let go. */
function moment(level) {
  for (const c of running()) c.node.port.onmessage?.({ data: new Float32Array(4096).fill(c.stream.track.live ? level : 0) });
}
const speak = () => [0.002, 0.002, 0.2, 0.2, 0.2, 0.2, 0.002, 0.002, 0.002, 0.002].forEach(moment);
const settle = () => new Promise((r) => setTimeout(r, 20));
function listener() {
  const heard = [];
  const l = new Listener({ onInterim() {}, onFinal: (t) => heard.push(t), onSpeechStart() {}, onState() {}, onError: (e) => heard.push(`error: ${e}`) });
  l.engine = "server";
  l.handsFree = true;
  return { l, heard };
}
/** Pieces of pure silence between the first and the last loud piece: there must be none. */
function holes(pcm) {
  const loud = [];
  for (let i = 0; i + 4096 <= pcm.length; i += 4096) loud.push(Math.abs(pcm[i + 10]) > 1000);
  return loud.slice(loud.indexOf(true), loud.lastIndexOf(true) + 1).filter((x) => !x).length;
}

test("turning the microphone off and on leaves one microphone, and requests stay whole", async () => {
  const { l, heard } = listener();
  await l.start(true);
  speak();
  await settle();
  for (let i = 0; i < 3; i++) {
    l.stop();
    assert.equal(running().length, 0, "stopping ends the session");
    await l.start(true);
    assert.equal(running().length, 1, "one session at a time");
    speak();
    await settle();
  }
  l.stop();
  assert.equal(heard.length, 4);
  for (const pcm of sent) assert.equal(holes(pcm), 0, "no silence mixed into a request");
  assert.ok(streams.every((s) => !s.track.live), "every microphone was let go");
});

test("stopping while the microphone is still opening doesn't leave it on", async () => {
  const { l, heard } = listener();
  let open;
  holdMic = new Promise((r) => (open = r));
  const first = l.start(true);
  l.stop();
  const second = l.start(true);
  open();
  await Promise.all([first, second]);
  holdMic = null;
  assert.equal(running().length, 1);
  assert.equal(streams.filter((s) => s.track.live).length, 1, "the first microphone was let go");
  sent.length = 0;
  speak();
  await settle();
  assert.deepEqual(heard, ["Ada, what time is it?"]);
  assert.equal(holes(sent[0]), 0);
  l.stop();
  assert.equal(streams.filter((s) => s.track.live).length, 0);
});

test("push to talk: each press sends only what was said during it", async () => {
  const { l, heard } = listener();
  l.handsFree = false;
  sent.length = 0;
  for (let i = 0; i < 3; i++) {
    await l.start(true);
    for (let k = 0; k < 4; k++) moment(0.2);
    l.stop();
    await settle();
  }
  assert.equal(heard.length, 3);
  assert.deepEqual(sent.map((p) => p.length), [4 * 4096, 4 * 4096, 4 * 4096]);
  assert.ok(sent.every((p) => holes(p) === 0));
});

test("with your voice taught, someone else's words go nowhere, except “stop”", async () => {
  const { l, heard } = listener();
  const others = [];
  l.ev.onOther = (t) => others.push(t);
  let who = [1, 0, 0];
  l.voiceOf = async () => who;
  l.me = { v: [1, 0, 0], how: "normal" };
  await l.start(true);
  speak();
  await settle();
  assert.deepEqual(heard, ["Ada, what time is it?"], "you");
  who = [0, 1, 0];
  speak();
  await settle();
  assert.equal(heard.length, 1);
  assert.deepEqual(others, ["Ada, what time is it?"], "the TV");
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ text: "Stop!" }) });
  speak();
  await settle();
  assert.equal(heard.at(-1), "Stop!");
  globalThis.fetch = real;
  l.voiceOf = async () => {
    throw new Error("no model");
  };
  speak();
  await settle();
  assert.equal(heard.length, 3, "a check that can't be done never leaves her deaf");
  l.stop();
});

test("a meeting is cut into stretches of speech, each with its time", () => {
  const file = join(mkdtempSync(join(tmpdir(), "ada-segments-")), "segments.cjs");
  require("esbuild").buildSync({ entryPoints: [join(root, "web/src/app/segments.ts")], bundle: true, format: "cjs", platform: "node", outfile: file, logLevel: "error" });
  const { Segments } = require(file);
  const got = [];
  const s = new Segments((pcm, at) => got.push({ at, seconds: pcm.length / 16000 }));
  const block = (level, n) => {
    for (let i = 0; i < n; i++) s.push(new Float32Array(4096).fill(level));
  };
  const sec = (x) => Math.round(x / 0.256);
  block(0.001, sec(2));
  block(0.1, sec(2));
  block(0.001, sec(2));
  s.skip(16000 * 10); // ADA speaks for ten seconds
  block(0.1, sec(1));
  s.end();
  assert.equal(got.length, 2);
  assert.ok(Math.abs(got[0].at - 1500) < 400, String(got[0].at));
  assert.ok(got[1].at > 15_000 && got[1].at < 17_000, String(got[1].at));
  got.length = 0;
  block(0.1, sec(60));
  s.end();
  assert.ok(got.length >= 4 && got.every((g) => g.seconds <= 14.6), "someone who never pauses is still written down");
  got.length = 0;
  block(0.001, sec(3));
  block(0.1, 1);
  block(0.001, sec(3));
  assert.equal(got.length, 0, "a click isn't speech");
});
