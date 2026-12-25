import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { connect } from "node:net";
import WebSocket from "ws";

const { startServer } = await import("../dist/server/server.js");
const root = resolve(import.meta.dirname, "..");
let app, base, ws;

const events = [];
function say(text, approve) {
  return new Promise((ok) => {
    const seen = [];
    const h = (raw) => {
      const e = JSON.parse(raw);
      seen.push(e);
      if (e.type === "approval") ws.send(JSON.stringify({ type: "approve", id: e.id, ok: approve }));
      if (e.type === "done") {
        ws.off("message", h);
        ok(seen);
      }
    };
    ws.on("message", h);
    ws.send(JSON.stringify({ type: "say", sceneId: "solo", text }));
  });
}
const replies = (evs) => evs.filter((e) => e.type === "reply").map((e) => e.text).join(" ");

before(async () => {
  process.env.ADA_LOG = "error";
  const data = mkdtempSync(join(tmpdir(), "ada-e2e-"));
  app = startServer({ host: "127.0.0.1", port: 0, dataDir: data, rootDir: root });
  await new Promise((r) => app.server.once("listening", r));
  base = app.url;
  // Keep the test hermetic: only the offline brain.
  await fetch(`${base}/api/config`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      brains: app.config.get().brains.map((b) => ({ ...b, enabled: b.kind === "offline" })),
      hands: { folders: [data], contacts: [{ name: "Gautham Krishna", aliases: ["GK"], phone: "+971500000000", email: "g@example.com" }] },
    }),
  });
  ws = new WebSocket(`${base.replace("http", "ws")}/ws`);
  await new Promise((r) => ws.on("open", r));
  ws.on("message", (raw) => events.push(JSON.parse(raw)));
  ws.send(JSON.stringify({ type: "join", sceneId: "solo" }));
});

after(() => {
  ws?.close();
  app?.shutdown();
});

test("health and state", async () => {
  const s = await (await fetch(`${base}/api/state`)).json();
  assert.ok(s.characters.length >= 4);
  assert.ok(s.scenes.some((x) => x.id === "council"));
  assert.match(s.brain, /Offline/);
});

test("remembers across turns and recalls", async () => {
  const a = await say("My name is Athul and I love food vlogging");
  assert.ok(a.some((e) => e.type === "memory"));
  const b = await say("what's my name?");
  assert.match(replies(b), /Athul/);
  const mem = await (await fetch(`${base}/api/memory`)).json();
  assert.ok(mem.some((m) => /food vlogging/.test(m.text)));
  assert.ok(!("embedding" in mem[0]), "vectors never leave the server");
});

test("body commands move the figure instantly", async () => {
  const evs = await say("turn your head to the left");
  assert.ok(evs.some((e) => e.type === "expression" && e.kind === "look" && e.value === "left"));
  assert.equal(replies(evs), "Left.");
});

test("custom commands run before the brain and sending always asks", async () => {
  const evs = await say("message GK on whatsapp saying running late", false);
  const ap = evs.find((e) => e.type === "approval");
  assert.ok(ap, "an approval was requested");
  assert.match(ap.title, /Gautham Krishna/);
  assert.match(ap.detail, /running late/);
  assert.ok(evs.some((e) => e.type === "approval-closed" && e.ok === false));
  assert.match(replies(evs), /left it/);
});

test("approvals can be answered by voice", async () => {
  const p = new Promise((ok) => {
    const h = (raw) => {
      const e = JSON.parse(raw);
      if (e.type === "approval") ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: "no, cancel" }));
      if (e.type === "approval-closed") (ws.off("message", h), ok(e));
    };
    ws.on("message", h);
  });
  ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: "whatsapp GK saying hello" }));
  const closed = await p;
  assert.equal(closed.ok, false);
});

test("cross-site writes are refused", async () => {
  const r = await fetch(`${base}/api/config`, { method: "PUT", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" });
  assert.equal(r.status, 403);
  const r2 = await fetch(`${base}/api/memory`, { method: "POST", headers: { "content-type": "text/plain" }, body: "x" });
  assert.equal(r2.status, 415, "simple form posts can't reach the API");
});

test("secrets never reach the browser", async () => {
  await fetch(`${base}/api/config`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ elevenlabs: { apiKey: "sk_eleven_abcd9876" } }) });
  const c = await (await fetch(`${base}/api/config`)).text();
  assert.ok(!c.includes("sk_eleven_abcd"));
  assert.ok(c.includes("••••9876"));
});

test("a token locks everything when ADA listens beyond this machine", async () => {
  const data = mkdtempSync(join(tmpdir(), "ada-tok-"));
  const locked = startServer({ host: "127.0.0.1", port: 0, dataDir: data, rootDir: root, token: "letmein-123" });
  await new Promise((r) => locked.server.once("listening", r));
  assert.equal((await fetch(`${locked.url}/api/state`)).status, 401);
  assert.equal((await fetch(`${locked.url}/api/state`, { headers: { authorization: "Bearer letmein-123" } })).status, 200);
  const login = await fetch(`${locked.url}/?token=letmein-123`, { redirect: "manual" });
  assert.equal(login.status, 302);
  assert.match(login.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  locked.shutdown();
});

test("characters can be created, edited and deleted", async () => {
  const put = await fetch(`${base}/api/characters/nova`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "nova", name: "Nova", appearance: { hair: "bob" } }) });
  assert.equal((await put.json()).appearance.hair, "bob");
  const del = await fetch(`${base}/api/characters/nova`, { method: "DELETE" });
  assert.equal((await del.json()).result, "deleted");
  const sneaky = await fetch(`${base}/api/characters/%2E%2E%2F%2E%2E%2Fetc`, { method: "DELETE" });
  assert.equal(sneaky.status, 404, "ids are slugs; paths can't escape");
});

test("malformed requests are refused and never stop the server", async () => {
  const locked = startServer({ host: "127.0.0.1", port: 0, dataDir: mkdtempSync(join(tmpdir(), "ada-lock-")), rootDir: root, token: "a-secret" });
  await new Promise((r) => locked.server.once("listening", r));
  const { port } = locked.server.address();
  const raw = (target, ...headers) => new Promise((done) => {
    let out = "";
    const s = connect(port, "127.0.0.1", () => s.write([`GET ${target} HTTP/1.1`, `Host: 127.0.0.1:${port}`, ...headers, "", ""].join("\r\n")));
    s.on("data", (d) => { out += d; s.end(); });
    s.on("error", () => {});
    s.on("close", () => done(out.split("\r\n")[0]));
  });
  const upgrade = ["Connection: Upgrade", "Upgrade: websocket", "Sec-WebSocket-Version: 13", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=="];
  try {
    assert.match(await raw("//", "Connection: close"), / 400 /);
    assert.match(await raw("//", ...upgrade), / 401 /);
    assert.match(await raw("/ws", ...upgrade, "Cookie: ada_token=%E0%A4%A"), / 401 /);
    assert.match(await raw("/api/config", "Connection: close", "Cookie: ada_token=%E0%A4%A"), / 401 /);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { authorization: "Bearer a-secret" } })).status, 200);
  } finally {
    locked.shutdown();
  }
});

test("a website that points its own name at this computer gets nothing", async () => {
  const { port } = new URL(base);
  const { request } = await import("node:http");
  const ask = (method, path, host, body) => new Promise((done, fail) => {
    const r = request({ host: "127.0.0.1", port, path, method, headers: { host, origin: `http://${host}`, "content-type": "application/json" } }, (res) => { res.resume(); done(res.statusCode); });
    r.on("error", fail);
    r.end(body);
  });
  const evil = `evil.example:${port}`;
  assert.equal(await ask("GET", "/api/config", evil), 421);
  assert.equal(await ask("PUT", "/api/config", evil, '{"platform":{"shell":{"enabled":true}}}'), 421);
  assert.equal(app.config.get().platform.shell.enabled, false);
  const refused = await new Promise((done) => {
    const s = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { host: evil, origin: `http://${evil}` } });
    s.on("open", () => done(false));
    s.on("error", () => done(true));
  });
  assert.equal(refused, true);
  for (const h of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]) assert.equal(await ask("GET", "/api/config", h), 200);
});
