// Working the computer by hand: what the points of a hand mean. No camera, no model, no mouse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const { HandPilot, readHand, swipeKeys, handAsk, SWIPES, Steady } = await import("../dist/server/hand.js");

/**
 * A hand made of straight bones. `curl` folds the four fingers (0 straight .. 1 folded away),
 * `pinch` and `second` bring the thumb to the first or the middle fingertip. x and y are where the
 * two middle knuckles are in the picture.
 */
function hand({ x = 0.5, y = 0.5, curl = [0, 0, 0, 0], pinch = 0, second = 0, size = 0.3 } = {}) {
  // the middle finger bends to meet the thumb, while the first stays up
  if (second) curl = curl.map((c, i) => (i === 1 ? Math.max(c, 0.5 * second) : c));
  const P = Array(21).fill(null), L = 0.095; // a palm of 9.5 cm
  P[0] = [0, 0, 0];
  [-0.028, -0.008, 0.012, 0.03].forEach((bx, f) => {
    const k = 5 + f * 4, len = [0.042, 0.026, 0.02].map((l) => l * (f === 3 ? 0.8 : 1));
    let a = 0, at = [bx, -L, 0];
    P[k] = at;
    len.forEach((l, i) => {
      a += curl[f] * [1.5, 1.75, 1.1][i];
      at = [at[0], at[1] - Math.cos(a) * l, at[2] - Math.sin(a) * l];
      P[k + 1 + i] = at;
    });
  });
  const open = [-0.075, -0.06, -0.01], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  P[1] = [-0.025, -0.02, 0], P[2] = [-0.045, -0.04, 0], P[3] = [-0.06, -0.05, -0.005];
  const near = (tip) => [tip[0] - 0.008, tip[1] + 0.004, tip[2]];
  P[4] = pinch ? mix(open, near(P[8]), pinch) : second ? mix(open, near(P[12]), second) : curl.every((c) => c > 0.8) ? [0.005, -0.075, -0.045] : open;
  const s = size / 0.19, mid = [(P[5][0] + P[9][0]) / 2, P[5][1]];
  return { size, pts: P.flatMap((p) => [x + (p[0] - mid[0]) * s * 0.75, y + (p[1] - mid[1]) * s, p[2] * s]), world: P.flat() };
}
const POINT = [0, 1, 1, 1], TWO = [0, 0, 1, 1], FIST = [1, 1, 1, 1];

/** Pictures 40 ms apart. Answers with everything that happened. */
class Play {
  constructor(o) {
    this.p = new HandPilot(o);
    this.t = 0;
    this.all = [];
  }
  run(ms, f, o) {
    const from = this.all.length;
    for (const end = this.t + ms, t0 = this.t; this.t < end; this.t += 40) {
      const h = f((this.t - t0) / ms);
      this.all.push(...this.p.update(this.t, h ? [].concat(h) : [], o));
    }
    return this.all.slice(from);
  }
  begin(at = {}, now) {
    this.run(700, () => hand({ curl: POINT, ...at }), { now });
    assert.ok(this.p.driving, "pointing for a moment takes over");
    return this;
  }
}
const kinds = (ev) => ev.map((e) => e.do + (e.to ? `:${e.to}` : ""));
const but = (ev, ...not) => kinds(ev).filter((k) => !not.includes(k));

test("the shapes of a hand", () => {
  assert.equal(readHand(hand()).posture, "palm");
  assert.equal(readHand(hand({ curl: POINT })).posture, "point");
  assert.equal(readHand(hand({ curl: TWO })).posture, "two");
  assert.equal(readHand(hand({ curl: FIST })).posture, "fist");
  assert.ok(readHand(hand({ pinch: 1 })).pinch < 0.2);
  assert.ok(readHand(hand({ second: 1 })).second < 0.2 && readHand(hand({ second: 1 })).pinch > 0.3);
});

test("the real model's points, from a jointed hand turned three ways", () => {
  const seen = JSON.parse(readFileSync(new URL("./fixtures/hands.json", import.meta.url)));
  for (const [name, want] of [["open|0", "palm"], ["open|0.45", "palm"], ["open|-0.45", "palm"], ["point7|0", "point"], ["point7|0.45", "point"], ["point7|-0.45", "point"], ["two|0", "two"], ["two|-0.45", "two"], ["fist8|0.45", "fist"], ["fist8|-0.45", "fist"]]) assert.equal(readHand(seen[name]).posture, want, name);
  for (const n of ["pinch|0", "pinch|0.45", "pinch curled|0", "pinch curled|0.45", "pinch curled|-0.45"]) {
    assert.ok(readHand(seen[n]).pinch < 0.3, `${n}: thumb and finger touch`);
    assert.notEqual(readHand(seen[n]).posture, "fist", n);
  }
  for (const n of ["second|0", "second|0.45"]) assert.ok(readHand(seen[n]).second < 0.3 && readHand(seen[n]).pinch > 0.6, n);
});

test("nothing moves until you point, and then it starts from where the pointer is", () => {
  const g = new Play();
  // waving, resting, scratching your head, holding a cup: none of it touches the mouse
  assert.deepEqual(g.run(3000, (k) => hand({ x: 0.4 + 0.3 * Math.sin(k * 20) })), []);
  assert.deepEqual(g.run(1500, () => hand({ pinch: 1 })), []);
  assert.deepEqual(g.run(1500, () => hand({ curl: FIST })), []);
  assert.deepEqual(g.run(200, () => hand({ curl: POINT })), [], "a passing point isn't enough");
  assert.deepEqual(g.run(600, () => hand()), []);
  g.begin({ x: 0.7, y: 0.4 }, { x: 0.12, y: 0.9 });
  const start = g.all.find((e) => e.do === "start");
  assert.deepEqual([start.x, start.y], [0.12, 0.9]);
  assert.ok(Math.hypot(g.p.x - 0.12, g.p.y - 0.9) < 0.02, "no jump");
});

test("the pointer follows, reaches every corner, and holds still with the hand", () => {
  const g = new Play().begin();
  g.run(700, (k) => hand({ curl: POINT, x: 0.5 + 0.12 * k }));
  assert.ok(g.p.x > 0.68, `to the right: ${g.p.x}`);
  g.run(900, (k) => hand({ curl: POINT, x: 0.62 + 0.25 * k, y: 0.5 - 0.35 * k }));
  assert.ok(g.p.x > 0.97 && g.p.y < 0.03, "the top right corner");
  g.run(1200, (k) => hand({ curl: POINT, x: 0.87 - 0.75 * k, y: 0.15 + 0.7 * k }));
  assert.ok(g.p.x < 0.03 && g.p.y > 0.97, "the bottom left corner");
  g.run(900, (k) => hand({ curl: POINT, x: 0.12 + 0.2 * k, y: 0.85 - 0.2 * k }));
  g.run(500, () => hand({ curl: POINT, x: 0.32, y: 0.65 }));
  // the model's points tremble by about a pixel: the pointer mustn't
  const x0 = g.p.x;
  let far = 0;
  g.run(2000, (k) => ((far = Math.max(far, Math.abs(g.p.x - x0))), hand({ curl: POINT, x: 0.32 + 0.0015 * Math.sin(k * 97), y: 0.65 + 0.0015 * Math.cos(k * 61) })));
  assert.ok(far < 0.006, `steady: ${far}`);
});

test("a pinch clicks where you aimed, though the hand sags as the fingers close", () => {
  const g = new Play().begin();
  g.run(500, (k) => hand({ curl: POINT, x: 0.5 + 0.1 * k }));
  g.run(300, () => hand({ curl: POINT, x: 0.6 }));
  const aimed = [g.p.x, g.p.y];
  const ev = g.run(280, (k) => hand({ pinch: Math.min(1, k * 1.4), x: 0.6, y: 0.5 + 0.012 * k }));
  assert.deepEqual(but(ev, "move"), ["down"]);
  assert.ok(Math.hypot(g.p.x - aimed[0], g.p.y - aimed[1]) < 0.02, `aimed ${aimed}, clicked ${[g.p.x, g.p.y]}`);
  const up = g.run(300, (k) => hand({ pinch: 1 - k, x: 0.6, y: 0.51 }));
  assert.deepEqual(kinds(up).filter((k) => k !== "move"), ["up"]);
  // twice quickly, a little apart: both on the same spot, so it counts as a double click
  g.run(200, () => hand({ x: 0.6, y: 0.51 }));
  const spots = [];
  for (let i = 0; i < 2; i++) {
    for (const e of g.run(160, (k) => hand({ pinch: Math.min(1, k * 2), x: 0.6 + 0.004 * i, y: 0.51 }))) if (e.do === "down") spots.push([g.p.x, g.p.y]);
    g.run(160, (k) => hand({ pinch: 1 - k, x: 0.6 + 0.004 * i, y: 0.51 }));
  }
  assert.equal(spots.length, 2);
  assert.deepEqual(spots[0], spots[1]);
});

test("held together and moved, it drags; dropped out of sight, it lets go", () => {
  const g = new Play().begin();
  g.run(400, (k) => hand({ pinch: Math.min(1, k * 2) }));
  const x0 = g.p.x;
  const ev = g.run(800, (k) => hand({ pinch: 1, x: 0.5 + 0.15 * k }));
  assert.deepEqual(but(ev, "move"), [], "still holding");
  assert.ok(g.p.x > x0 + 0.2, "dragged along");
  const gone = g.run(1600, () => null);
  assert.deepEqual(kinds(gone), ["up", "rest"]);
  assert.equal(gone[1].why, "gone");
  assert.ok(!g.p.driving);
});

test("thumb and middle finger: the other button, once", () => {
  const g = new Play().begin();
  g.run(300, () => hand());
  assert.deepEqual(but(g.run(900, (k) => hand({ second: Math.min(1, k * 2) })), "move"), ["right"]);
  assert.deepEqual(but(g.run(300, () => hand()), "move"), []);
  assert.deepEqual(but(g.run(500, (k) => hand({ second: Math.min(1, k * 2) })), "move"), ["right"]);
});

test("two fingers scroll the page like paper, and the pointer stays put", () => {
  const g = new Play().begin();
  g.run(300, () => hand({ curl: TWO }));
  const at = [g.p.x, g.p.y];
  const up = g.run(600, (k) => hand({ curl: TWO, y: 0.5 - 0.15 * k }));
  assert.ok(up.filter((e) => e.do === "scroll").reduce((n, e) => n + e.by, 0) > 0.3, "hand up, further down the page");
  const down = g.run(600, (k) => hand({ curl: TWO, y: 0.35 + 0.15 * k }));
  assert.ok(down.filter((e) => e.do === "scroll").reduce((n, e) => n + e.by, 0) < -0.3);
  assert.deepEqual([g.p.x, g.p.y], at);
  assert.deepEqual(but(up, "scroll"), []);
});

test("an open hand sweeping past swipes once; coming back doesn't undo it", () => {
  for (const [to, dx, dy] of [["left", -0.45, 0], ["right", 0.45, 0], ["up", 0, -0.5], ["down", 0, 0.5]]) {
    const g = new Play().begin();
    g.run(1400, (k) => hand({ x: 0.5 - (dx / 2) * k, y: 0.5 - (dy / 2) * k }));
    const ev = g.run(280, (k) => hand({ x: 0.5 + dx * (k - 0.5), y: 0.5 + dy * (k - 0.5) }));
    assert.deepEqual(kinds(ev).filter((k) => /swipe/.test(k)), [`swipe:${to}`]);
    const back = g.run(500, (k) => hand({ x: 0.5 + dx * (0.5 - k), y: 0.5 + dy * (0.5 - k) }));
    assert.deepEqual(kinds(back).filter((k) => /swipe/.test(k)), []);
  }
  // moving an open hand about at an ordinary pace is only pointing
  const g = new Play().begin();
  assert.deepEqual(but(g.run(1500, (k) => hand({ x: 0.5 + 0.25 * k })), "move"), []);
});

test("a fist gives the mouse back; so does taking the real one", () => {
  const g = new Play().begin();
  assert.deepEqual(but(g.run(1000, () => hand({ curl: FIST })), "move"), ["rest"]);
  g.begin();
  g.run(300, () => hand({ pinch: 1 }));
  assert.deepEqual(kinds(g.p.stop("mouse", g.t)), ["up", "rest"], "a button held down is let go first");
  assert.deepEqual(g.run(1200, () => hand({ curl: POINT })), [], "your own mouse keeps it for a moment");
  assert.ok(g.run(1200, () => hand({ curl: POINT })).some((e) => e.do === "start"));
  assert.deepEqual(kinds(g.p.stop("off", g.t)), ["rest"]);
});

test("the hand that has the mouse keeps it when another comes into the picture", () => {
  const g = new Play().begin({ x: 0.6 });
  g.run(600, () => [hand({ x: 0.15, size: 0.5 }), hand({ curl: POINT, x: 0.6 })]);
  assert.ok(Math.abs(g.p.x - 0.5) < 0.03, "a nearer hand doesn't take it");
  assert.deepEqual(but(g.run(300, () => [hand({ x: 0.15, size: 0.5, pinch: 1 }), hand({ curl: POINT, x: 0.6 })]), "move"), [], "and can't click");
});

test("the filter is steady at rest and quick in motion", () => {
  const s = new Steady();
  let v = 0;
  for (let i = 0; i < 40; i++) v = s.next(0.5 + (i % 2 ? 0.004 : -0.004), i * 40);
  assert.ok(Math.abs(v - 0.5) < 0.0025);
  for (let i = 40; i < 46; i++) v = s.next(0.9, i * 40);
  assert.ok(v > 0.86, `caught up in a quarter of a second: ${v}`);
});

test("swipes press keys the system knows, and nothing that isn't on the list", () => {
  for (const [id] of SWIPES) for (const os of ["win32", "darwin", "linux"]) assert.ok(id === "none" ? swipeKeys(id, os) === "" : swipeKeys(id, os), `${id} on ${os}`);
  assert.equal(swipeKeys("nextwindow", "win32"), "alt+tab");
  assert.equal(swipeKeys("format c:", "win32"), "");
});

test("hand control, said or typed", () => {
  for (const t of ["turn on hand control", "Ada, start hand tracking please", "control the mouse with my hand", "let me control my computer with my hands", "hand mouse on", "use the pointer with my finger"]) assert.equal(handAsk(t), "on", t);
  for (const t of ["turn off hand control", "stop hand tracking", "stop using my hand", "give me my mouse back"]) assert.equal(handAsk(t), "off", t);
  for (const t of ["what gestures can I use", "how does hand control work", "show me the gestures"]) assert.equal(handAsk(t), "help", t);
  for (const t of ["give me a hand", "remote control", "hand me the controls of the budget", "my hand hurts", "control the lights", "wash my hands with soap"]) assert.equal(handAsk(t), null, t);
});

test("a trembling hand leaves the pointer alone, and a real move still gets through", () => {
  // every point the camera gives wobbles a little from picture to picture, and no hand in the air is still
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const shake = (h) => ({ ...h, pts: h.pts.map((v) => v + gauss() * 0.004), world: h.world.map((v) => v + gauss() * 0.003) });
  const p = new Play("normal");
  p.begin({}, { x: 0.5, y: 0.5 });
  const still = p.run(10_000, (u) => shake(hand({ curl: POINT, x: 0.5 + 0.003 * Math.sin(u * 11), y: 0.5 + 0.003 * Math.cos(u * 8) })), { now: { x: 0.5, y: 0.5 } });
  const moves = still.filter((e) => e.do === "move");
  let path = 0;
  for (let i = 1; i < moves.length; i++) path += Math.hypot((moves[i].x - moves[i - 1].x) * 1920, (moves[i].y - moves[i - 1].y) * 1080);
  assert.ok(path < 300, `the pointer travelled ${Math.round(path)} px in ten seconds of holding still (it was about 1000 before)`);
  assert.deepEqual(but(still, "move"), [], "and nothing was clicked");
  // a deliberate move across the screen arrives, and the far edge can still be reached
  const x0 = p.p.x;
  p.run(1200, (u) => shake(hand({ curl: POINT, x: 0.5 + 0.12 * u })));
  assert.ok(p.p.x - x0 > 0.2, "the pointer went with the hand");
  p.run(1800, (u) => shake(hand({ curl: POINT, x: 0.62 + 0.3 * Math.min(1, u * 1.3) })));
  assert.ok(p.p.x > 0.99, `all the way to the edge: ${p.p.x}`);
  // and a click still lands
  const click = p.run(900, (u) => shake(hand({ curl: POINT, x: 0.92, pinch: u < 0.5 ? Math.min(1, u * 3) : Math.max(0, 1 - (u - 0.5) * 4) })));
  assert.deepEqual(but(click, "move"), ["down", "up"]);
});
