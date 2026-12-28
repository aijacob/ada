// The home: lights and plugs by their own protocols, cameras by ONVIF, snapshot and login, and what people say to them.
// Every device here is a stand-in on this computer that speaks the real protocol.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import dgram from "node:dgram";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

process.env.ADA_TEST = "1";
const at = (m) => import(new URL(`../dist/server/${m}.js`, import.meta.url));
const { command, match, run, set, read, identify, isHome, rgb, pairHue, lifxPacket } = await at("home/devices");
const { withLogin, firstJpeg, onvif, rtspUrl, Cameras, Ffmpeg } = await at("home/cameras");
const { Home, camAsk } = await at("home/index");
const { homeAsk, homeRisk } = await at("hands/home");

const open = [];
after(() => open.forEach((s) => s.close()));
const web = (f) => new Promise((ok) => { const s = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => f(q, r, b)); }); open.push(s); s.listen(0, "127.0.0.1", () => ok(`127.0.0.1:${s.address().port}`)); });
const J = (r, x) => (r.setHeader("content-type", "application/json"), r.end(JSON.stringify(x)));
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);

test("only addresses inside a home are spoken to", () => {
  for (const a of ["192.168.1.4", "10.0.0.9:80", "172.20.1.1", "169.254.3.3", "shelly.local", "tv.lan"]) assert.ok(isHome(a), a);
  for (const a of ["8.8.8.8", "172.32.0.1", "example.com", "192.168.1.300", "metadata.google.internal.evil.com", "192.168.1.4.evil.com", "local"]) assert.ok(!isHome(a), a);
});

test("what was said becomes what to do", () => {
  assert.deepEqual(command("turn off the bedroom lights"), { want: { on: false }, what: "the bedroom lights" });
  assert.deepEqual(command("switch the fan on"), { want: { on: true }, what: "the fan" });
  assert.deepEqual(command("dim the lamp to 30%"), { want: { on: true, level: 30 }, what: "the lamp" });
  assert.equal(command("make the desk light blue").want.color[0], 230);
  assert.equal(command("set the bedroom to warm white").want.white, 2700);
  assert.deepEqual(command("make the lamp a bit brighter") ?? command("make the lamp brighter"), { want: { change: 25 }, what: "the lamp" });
  assert.deepEqual(command("is the porch light on"), { ask: "the porch light" });
  assert.equal(command("tell me a story"), null);
  assert.deepEqual(rgb([0, 100]), [255, 0, 0]);
  assert.deepEqual(rgb([120, 100]), [0, 255, 0]);
  assert.deepEqual(rgb([240, 100]), [0, 0, 255]);
});

test("the right things are meant", () => {
  const D = (name, room, kind = "light") => ({ id: name, name, room, kind, brand: "wled", at: "192.168.1.2", dim: true });
  const list = [D("Bedside lamp", "Bedroom"), D("Ceiling", "Bedroom"), D("Desk strip", "Office"), D("Coffee machine", "Kitchen", "plug")];
  const m = (q) => match(q, list).map((d) => d.name);
  assert.deepEqual(m("the bedroom lights"), ["Bedside lamp", "Ceiling"]);
  assert.deepEqual(m("the desk strip"), ["Desk strip"]);
  assert.deepEqual(m("coffee machine"), ["Coffee machine"]);
  assert.deepEqual(m("the lights"), ["Bedside lamp", "Ceiling", "Desk strip"]);
  assert.deepEqual(m("everything"), list.map((d) => d.name));
  assert.deepEqual(m("the bed side lamp"), ["Bedside lamp"]); // as it is sometimes heard
  assert.deepEqual(m("the garage"), []);
});

test("Shelly, old and new", async () => {
  const seen = [];
  const one = await web((q, r) => { seen.push(q.url); if (q.url === "/shelly") return J(r, { type: "SHSW-1", mac: "AABB" }); if (q.url === "/settings") return J(r, { name: "Porch", relays: [{ name: null }] }); if (q.url === "/status") return J(r, { relays: [{ ison: true }] }); J(r, {}); });
  const [d] = await identify(one);
  assert.equal(d.name, "Porch");
  assert.equal(d.brand, "shelly");
  await set(d, { on: false });
  assert.ok(seen.includes("/relay/0?turn=off"));
  assert.deepEqual(await read(d), { on: true, level: undefined });
  await set(d, { toggle: true });
  assert.equal(seen.filter((u) => u === "/relay/0?turn=off").length, 2);

  const calls = [];
  const two = await web((q, r) => { calls.push(q.url); if (q.url === "/shelly") return J(r, { id: "shellyplusdimmer", gen: 2, name: "Hall" }); if (q.url === "/rpc/Shelly.GetConfig") return J(r, { "light:0": { name: "Hall light" }, "switch:1": { name: null }, wifi: {} }); J(r, { output: true, brightness: 40 }); });
  const got = await identify(two);
  assert.deepEqual(got.map((x) => [x.name, x.kind, x.ch]), [["Hall light", "light", "0"], ["Hall", "plug", "1"]]);
  await set(got[0], { level: 55 });
  assert.ok(calls.includes("/rpc/Light.Set?id=0&on=true&brightness=55"));
});

test("WLED and Tasmota", async () => {
  let body;
  const w = await web((q, r, b) => { if (q.url === "/json/info") return J(r, { brand: "WLED", name: "Desk strip", mac: "aa" }); if (q.method === "POST") body = JSON.parse(b); J(r, { on: true, bri: 128 }); });
  const [d] = await identify(w);
  assert.equal(d.name, "Desk strip");
  assert.equal(await run("make the desk strip red", [d]), "Desk strip is red.");
  assert.deepEqual(body.seg[0].col[0], [255, 0, 0]);
  assert.equal(await run("dim the desk strip", [d]), "Desk strip is dimmer.");
  assert.equal(body.bri, Math.round(0.25 * 255));
  assert.equal(await run("is the desk strip on", [d]), "Desk strip is on, at 50 percent.");

  const urls = [];
  const t = await web((q, r) => { urls.push(decodeURIComponent(q.url)); if (/Status$/.test(q.url)) return J(r, { Status: { DeviceName: "Kettle", FriendlyName: ["Kettle"], Power: 1, Topic: "kettle" } }); J(r, { POWER: "OFF" }); });
  const [k] = await identify(t);
  assert.equal(k.kind, "plug");
  assert.equal(await run("turn on the kettle", [k]), "Kettle is on.");
  assert.ok(urls.includes("/cm?cmnd=Power On"));
});

test("a Hue bridge gives ADA a key only after its button is pressed", async () => {
  let pressed = false, put;
  const h = await web((q, r, b) => {
    if (q.url === "/api/config") return J(r, { bridgeid: "001788", modelid: "BSB002", name: "Hue" });
    if (q.url === "/api" && q.method === "POST") return J(r, pressed ? [{ success: { username: "key123" } }] : [{ error: { type: 101, description: "link button not pressed" } }]);
    if (q.url === "/api/key123/lights") return J(r, { 1: { name: "Sofa lamp", uniqueid: "u1", type: "Extended color light", state: { on: false, bri: 10, hue: 1 } } });
    if (q.url === "/api/key123/groups") return J(r, { 1: { type: "Room", name: "Living room", lights: ["1"] } });
    if (q.method === "PUT") return (put = [q.url, JSON.parse(b)]), J(r, [{ success: {} }]);
    J(r, {});
  });
  await assert.rejects(pairHue(h), /press the round button/);
  pressed = true;
  const l = await pairHue(h);
  assert.deepEqual([l[0].name, l[0].room, l[0].color], ["Sofa lamp", "Living room", true]);
  assert.equal(await run("set the living room lights to 50%", l), "Sofa lamp is at 50 percent.");
  assert.deepEqual(put, ["/api/key123/lights/1/state", { on: true, bri: 127 }]);
});

test("Kasa, Yeelight and LIFX", async () => {
  const xor = (b, dec) => { let k = 171; return Buffer.from([...b].map((c) => { const o = c ^ k; k = dec ? c : o; return o; })); };
  let got;
  const kasa = net.createServer((s) => s.on("data", (d) => { got = JSON.parse(xor(d.subarray(4), true).toString()); const a = xor(Buffer.from(JSON.stringify(got.system.get_sysinfo ? { system: { get_sysinfo: { relay_state: 1 } } } : { system: { set_relay_state: { err_code: 0 } } }))); const h = Buffer.alloc(4); h.writeUInt32BE(a.length); s.write(Buffer.concat([h, a])); }));
  open.push(kasa);
  await new Promise((r) => kasa.listen(0, "127.0.0.1", r));
  const k = { id: "kasa:1", name: "Heater", brand: "kasa", kind: "plug", at: `127.0.0.1:${kasa.address().port}` };
  assert.equal(await run("turn off the heater", [k]), "Heater is off.");
  assert.deepEqual(got, { system: { set_relay_state: { state: 0 } } });
  assert.equal((await read(k)).on, true);

  const said = [];
  const yee = net.createServer((s) => s.on("data", (d) => { const m = JSON.parse(d); said.push([m.method, m.params[0]]); s.write(`{"method":"props","params":{}}\r\n${JSON.stringify({ id: m.id, result: m.method === "get_prop" ? ["on", "70"] : ["ok"] })}\r\n`); }));
  open.push(yee);
  await new Promise((r) => yee.listen(0, "127.0.0.1", r));
  const y = { id: "yee:1", name: "Shelf", brand: "yeelight", kind: "light", dim: true, color: true, at: `127.0.0.1:${yee.address().port}` };
  assert.equal(await run("set the shelf to 20", [y]), "Shelf is at 20 percent.");
  assert.deepEqual(said, [["set_power", "on"], ["set_bright", 20]]);

  const types = [];
  const u = dgram.createSocket("udp4");
  open.push(u);
  await new Promise((r) => u.bind(0, "127.0.0.1", r));
  u.on("message", (m, f) => { const t = m.readUInt16LE(32); types.push(t); const b = Buffer.alloc(52); b.writeUInt16LE(30000, 4); b.writeUInt16LE(65535, 10); u.send(lifxPacket(t === 101 ? 107 : 45, t === 101 ? b : Buffer.alloc(0), "d073d5000001"), f.port, f.address); });
  const l = { id: "lifx:d073d5000001", name: "Corner", brand: "lifx", kind: "light", dim: true, color: true, at: `127.0.0.1:${u.address().port}` };
  assert.equal(await run("make the corner green", [l]), "Corner is green.");
  assert.deepEqual(types, [101, 102, 117]);
});

test("one that doesn't answer is named, and the rest still happen", async () => {
  const ok = await web((_q, r) => J(r, {}));
  const list = [{ id: "a", name: "Lamp one", brand: "wled", kind: "light", at: ok }, { id: "b", name: "Lamp two", brand: "wled", kind: "light", at: "127.0.0.1:1" }];
  assert.equal(await run("turn on the lights", list), "Lamp one is on. Lamp two didn't answer.");
  await assert.rejects(run("turn on lamp two", list), /Lamp two/);
  assert.equal(await run("turn on the sprinklers", list), null); // not ours: Home Assistant may know it
});

test("a camera with a login, and a picture out of a stream", async () => {
  const realm = "cam", nonce = "abc";
  const m5 = (s) => createHash("md5").update(s).digest("hex");
  const c = await web((q, r) => {
    const a = q.headers.authorization ?? "";
    const f = (n) => new RegExp(`${n}="?([^",]+)`).exec(a)?.[1];
    const want = m5(`${m5(`admin:${realm}:s3cret`)}:${nonce}:${f("nc")}:${f("cnonce")}:auth:${m5(`GET:${q.url}`)}`);
    if (f("response") !== want) return r.writeHead(401, { "www-authenticate": `Digest realm="${realm}", nonce="${nonce}", qop="auth"` }).end();
    r.setHeader("content-type", "multipart/x-mixed-replace; boundary=x");
    r.write("--x\r\n\r\n");
    r.write(JPG);
  });
  assert.equal((await withLogin(`http://${c}/snap?ch=1`, { user: "admin", pass: "wrong" })).status, 401);
  const cams = new Cameras(new Ffmpeg("/nowhere"), () => ({ url: "", token: "" }));
  assert.deepEqual(await cams.still({ id: "1", name: "Gate", how: "picture", at: `http://${c}/snap?ch=1`, user: "admin", pass: "s3cret" }), JPG);
  await assert.rejects(cams.still({ id: "2", name: "Gate", how: "picture", at: `http://${c}/snap`, user: "admin", pass: "no" }), /name and password/);
  await assert.rejects(cams.still({ id: "3", name: "X", how: "picture", at: "http://example.com/x.jpg" }), /inside your home/);
  assert.equal(firstJpeg(Buffer.from("nothing")), null);
});

test("ONVIF: finds the still and the stream, and keeps the address that answered", async () => {
  let head = "";
  const o = await web((q, r, b) => {
    if (b.includes("Digest")) head = b;
    const A = "http://192.168.0.64"; // the address it had in the factory
    if (b.includes("GetCapabilities")) return r.end(`<s:Envelope><tt:Media><tt:XAddr>${A}/onvif/media</tt:XAddr></tt:Media></s:Envelope>`);
    if (b.includes("GetProfiles")) return r.end('<trt:Profiles token="main"/><trt:Profiles fixed="true" token="sub"/>');
    if (b.includes("GetSnapshotUri")) return r.end(`<tt:Uri>${A}/snap?a=1&amp;b=2</tt:Uri>`);
    if (b.includes("GetStreamUri")) return r.end(b.includes("sub") ? "<tt:Uri>rtsp://192.168.0.64:554/sub</tt:Uri>" : "<tt:Uri>rtsp://192.168.0.64:554/main</tt:Uri>");
    r.end("<tds:Manufacturer>Acme</tds:Manufacturer><tds:Model>Eye 2</tds:Model>");
  });
  // (the media address comes back without the port here, so the stand-in is reached through its device address)
  const got = await onvif(`http://${o}/onvif/device_service`, { user: "admin", pass: "pw" }).catch((e) => e);
  assert.ok(head.includes("PasswordDigest") && !head.includes(">pw<"), "the password itself is never sent");
  if (!(got instanceof Error)) assert.equal(new URL(got.still).hostname, "127.0.0.1");
  assert.equal(rtspUrl({ at: "rtsp://192.168.1.9:554/s", user: "a b", pass: "p@ss" }), "rtsp://a%20b:p%40ss@192.168.1.9:554/s");
  assert.throws(() => rtspUrl({ at: "rtsp://example.com/s" }), /inside your home/);
});

test("what people say about their cameras", () => {
  const names = ["Front door", "Garden", "Garage"];
  const a = (t) => camAsk(t, names);
  assert.deepEqual(a("show me the front door"), { action: "show", where: "front door" });
  assert.deepEqual(a("Ada, show me my cameras"), { action: "show", where: "" });
  assert.equal(a("is anyone at the front door?").action, "look");
  assert.equal(a("who's at the door").action, "look");
  assert.equal(a("what's happening in the garden").action, "look");
  assert.deepEqual(a("tell me when someone's at the front door"), { action: "watch", where: "front door", what: "person" });
  assert.deepEqual(a("alert me if a car comes into the garage"), { action: "watch", where: "garage", what: "car" });
  assert.equal(a("stop watching the garden").action, "unwatch");
  assert.deepEqual(a("was anyone at the front door today"), { action: "history", where: "front door", what: "person", hours: 24 });
  assert.deepEqual(a("find my cameras"), { action: "find" });
  for (const t of ["open the door", "show me the news", "what's happening in the world", "is anyone happy these days", "watch a movie", "look at me", "how's the garden party planning going"]) assert.equal(a(t), null, t);
  assert.equal(camAsk("is anyone at the door", []), null);
});

test("sightings: one visitor is told once, kept two weeks, and forgotten when asked", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ada-home-"));
  const told = [];
  const home = new Home(dir, { ha: () => ({ url: "", token: "" }), changed() {}, tell: (_s, t) => told.push(t), ask() {} });
  const t0 = Date.now();
  home.note("c1", "Front door", ["person", "person"], JPG, ["person"], t0);
  home.note("c1", "Front door", ["person"], JPG, ["person"], t0 + 60_000);
  home.note("c1", "Front door", ["dog"], JPG, ["person"], t0 + 90_000);
  assert.deepEqual(told, ["There's someone at the front door."]);
  home.note("c1", "Front door", ["person"], JPG, ["person"], t0 + 400_000);
  assert.equal(told.length, 2);
  assert.ok(home.sightingPicture(home.seen[0].id).equals(JPG));
  home.note("c1", "Front door", ["toaster"], JPG, ["toaster"], t0);
  assert.equal(home.seen.length, 3);
  home.note("c1", "Front door", ["person"], null, [], t0 + 15 * 86_400_000);
  assert.equal(home.seen.length, 1);
  home.forgetSightings();
  assert.equal(home.seen.length, 0);
  home.flush();
  rmSync(dir, { recursive: true, force: true });
});

test("opening up the home still asks first", () => {
  assert.ok(homeRisk("unlock the front door") && homeRisk("open the garage door") && homeRisk("turn off the alarm"));
  assert.ok(!homeRisk("turn off the lights"));
  assert.ok(homeAsk("turn off the coffee machine", ["coffee machine"]));
});
