import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inflateRawSync } from "node:zlib";
import WebSocket from "ws";

const { startServer } = await import("../dist/server/server.js");
const { parseKeys } = await import("../dist/server/hands/desktop.js");
const { placePath, writable, accessRoots } = await import("../dist/server/hands/files.js");
const { docx } = await import("../dist/server/hands/docx.js");
const { takeImages } = await import("../dist/server/hands/images.js");
const { reflexes } = await import("../dist/server/cortex/reflexes.js");
const root = resolve(import.meta.dirname, "..");
let app, base, ws, data, work, mock;

/** Read one entry out of a zip (enough to check the .docx files ADA writes). */
function unzipEntry(buf, want) {
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString();
    const start = i + 30 + nameLen + extra;
    if (name === want) return inflateRawSync(buf.subarray(start, start + size)).toString();
    i = start + size;
  }
  return null;
}

const script = [];
const requests = [];
function startMock() {
  return new Promise((ok) => {
    mock = createServer((req, res) => {
      if (req.method === "GET") return res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify({ data: [{ id: "mock-vl" }] }));
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        if (!req.url.endsWith("/chat/completions")) return res.writeHead(404), res.end("{}");
        requests.push(JSON.parse(body));
        const step = script.shift() ?? { text: "Done." };
        res.writeHead(200, { "content-type": "text/event-stream" });
        const chunk = (delta) => res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
        if (step.tool) chunk({ tool_calls: [{ index: 0, id: `call_${requests.length}`, function: { name: step.tool, arguments: JSON.stringify(step.args ?? {}) } }] });
        else chunk({ content: step.text });
        res.end("data: [DONE]\n\n");
      });
    }).listen(0, "127.0.0.1", () => ok(mock.address().port));
  });
}

function say(text, answer = { ok: true }) {
  return new Promise((ok) => {
    const seen = [];
    const h = (raw) => {
      const e = JSON.parse(raw);
      seen.push(e);
      if (e.type === "approval") ws.send(JSON.stringify({ type: "approve", id: e.id, ...answer }));
      if (e.type === "done" && seen.some((x) => x.type === "reply")) {
        ws.off("message", h);
        ok(seen);
      }
    };
    ws.on("message", h);
    ws.send(JSON.stringify({ type: "say", sceneId: "solo", text }));
  });
}
const api = async (path, method = "GET", body) => (await fetch(`${base}/api/${path}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })).json();

// a 2x2 JPEG stands in for the screen
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==", "base64");
let captures = 0;

before(async () => {
  process.env.ADA_LOG = "error";
  data = mkdtempSync(join(tmpdir(), "ada-desktop-"));
  work = join(data, "work");
  mkdirSync(work);
  writeFileSync(join(work, "keep.txt"), "original");
  const port = await startMock();
  app = startServer({
    host: "127.0.0.1",
    port: 0,
    dataDir: data,
    rootDir: root,
    desktop: { capture: async () => (captures++, { png: JPEG, jpeg: JPEG, width: 2, height: 2, pointW: 4, pointH: 4 }), stepAside: async () => {} },
  });
  await new Promise((r) => app.server.once("listening", r));
  base = app.url;
  const brains = app.config.get().brains.map((b) => (b.id === "ollama" ? { ...b, enabled: true, baseUrl: `http://127.0.0.1:${port}/v1`, model: "mock-vl", tools: true, timeout: 10 } : { ...b, enabled: b.kind === "offline" }));
  brains.unshift(...brains.splice(brains.findIndex((b) => b.id === "ollama"), 1));
  await api("config", "PUT", {
    brains,
    memory: { enabled: false, embedder: "local" },
    hands: { ...app.config.get().hands, access: "folders", folders: [work] },
    platform: { ...app.config.get().platform, automation: false, mcp: [], permissions: {} },
  });
  ws = new WebSocket(base.replace("http", "ws") + "/ws?scene=solo");
  await new Promise((r) => ws.once("open", r));
});

after(async () => {
  ws?.close();
  await app?.shutdown();
  mock?.close();
});

test("keys: shortcuts parse into modifiers and one key", () => {
  assert.deepEqual(parseKeys("ctrl+shift+s"), { mods: ["ctrl", "shift"], key: "s" });
  assert.deepEqual(parseKeys("Alt F4"), { mods: ["alt"], key: "f4" });
  assert.deepEqual(parseKeys("page down"), { mods: [], key: "pagedown" });
  assert.throws(() => parseKeys("ctrl+a+b"), /one key/);
  assert.throws(() => parseKeys("hyperdrive"), /don't know/);
});

test("files: bare names land in Documents, system folders and secrets are refused", () => {
  assert.equal(placePath("notes.txt"), join(homedir(), existsSync(join(homedir(), "Documents")) ? "Documents" : "", "notes.txt"));
  assert.equal(placePath("Desktop/plan.md"), join(homedir(), "Desktop", "plan.md"));
  const everything = accessRoots("everything", []);
  if (process.platform !== "win32") {
    assert.throws(() => writable("/etc/hosts", everything), /system folder/);
    assert.throws(() => writable("/usr/local/bin/x", everything), /system folder/);
  }
  assert.throws(() => writable(join(work, ".env"), [work]), /secrets/);
  assert.throws(() => writable(join(tmpdir(), "elsewhere.txt"), [work]), /outside/);
  assert.equal(writable(join(work, "new", "deep.txt"), [work]), join(work, "new", "deep.txt"));
});

test("docx: a real Word document with headings and bullets", () => {
  const buf = docx("# Plan\n\nIntro with **bold**.\n- one\n- two");
  assert.equal(buf.readUInt32LE(0), 0x04034b50);
  const doc = unzipEntry(buf, "word/document.xml");
  assert.match(doc, /Heading1/);
  assert.match(doc, /<w:b\/><\/w:rPr><w:t xml:space="preserve">bold/);
  assert.match(doc, /ListBullet/);
  assert.ok(unzipEntry(buf, "[Content_Types].xml"));
});

test("images: screenshot markers come out of the text", () => {
  const r = takeImages("Saved it. [[image:shot-nope.jpg]]");
  assert.equal(r.text, "Saved it.");
  assert.equal(r.images.length, 0); // no such file, nothing attached
});

test("reflexes: screenshot, music and windows without a model", () => {
  assert.deepEqual(reflexes("take a screenshot", {}), [{ name: "take_screenshot", args: {} }]);
  assert.deepEqual(reflexes("pause the music", {}), [{ name: "media_control", args: { action: "play_pause" } }]);
  assert.deepEqual(reflexes("next song", {}), [{ name: "media_control", args: { action: "next" } }]);
  assert.deepEqual(reflexes("switch to chrome window", {}), [{ name: "switch_to_window", args: { title: "chrome" } }]);
  assert.deepEqual(reflexes("switch to orion", {}), []);
});

test("look at the screen: asks, 'Always allow' sticks, the brain sees the picture", async () => {
  requests.length = 0;
  script.push({ tool: "look_at_screen" }, { text: "I can see your screen." });
  const seen = await say("what's on my screen?", { ok: true, always: true });
  const ap = seen.find((e) => e.type === "approval");
  assert.ok(ap, "asked first");
  assert.equal(ap.title, "Look at your screen");
  assert.equal(ap.always, true);
  const tool = seen.find((e) => e.type === "tool" && e.name === "look_at_screen");
  assert.match(tool.result, /2×2 image/);
  assert.ok(tool.images?.[0]?.startsWith("/api/shot/shot-"));
  const img = await fetch(base + tool.images[0]);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/jpeg");
  // the follow-up request carries the picture for a vision model
  const follow = requests[1].messages;
  const pic = follow.find((m) => m.role === "user" && Array.isArray(m.content));
  assert.ok(pic, "image message sent");
  assert.match(pic.content[1].image_url.url, /^data:image\/jpeg;base64,/);
  assert.equal(app.config.get().platform.permissions.look_at_screen, "allow");

  // second time: no question
  script.push({ tool: "look_at_screen" }, { text: "Same as before." });
  const again = await say("look again");
  assert.ok(!again.some((e) => e.type === "approval"));
  assert.equal(captures, 2);
});

test("screenshot files: only ADA's own shots are served", async () => {
  assert.equal((await fetch(`${base}/api/shot/..%2Fconfig.json`)).status, 404);
  assert.equal((await fetch(`${base}/api/shot/shot-missing.jpg`)).status, 404);
});

test("create files: text and Word documents, never silently replaced", async () => {
  script.push({ tool: "create_file", args: { path: join(work, "list.md"), content: "# Shopping\n- milk" } }, { text: "Made it." });
  await say("make a shopping list");
  assert.equal(readFileSync(join(work, "list.md"), "utf8"), "# Shopping\n- milk");

  script.push({ tool: "create_file", args: { path: join(work, "Letters", "thanks.docx"), content: "# Thank you\nIt was lovely." } }, { text: "Saved." });
  await say("write a thank-you letter");
  assert.match(unzipEntry(readFileSync(join(work, "Letters", "thanks.docx")), "word/document.xml"), /It was lovely/);

  script.push({ tool: "create_file", args: { path: join(work, "keep.txt"), content: "new" } }, { text: "Hm." });
  const seen = await say("write keep.txt");
  assert.match(seen.find((e) => e.type === "tool").result, /already exists/);
  assert.equal(readFileSync(join(work, "keep.txt"), "utf8"), "original");

  script.push({ tool: "create_file", args: { path: join(work, "keep.txt"), content: "replaced", overwrite: true } }, { text: "Replaced." });
  const no = await say("replace keep.txt", { ok: false });
  assert.ok(no.some((e) => e.type === "approval" && e.title === "Replace a file"));
  assert.equal(readFileSync(join(work, "keep.txt"), "utf8"), "original");

  script.push({ tool: "create_file", args: { path: join(tmpdir(), "outside-ada.txt"), content: "x" } }, { text: "No." });
  const out = await say("write outside");
  assert.match(out.find((e) => e.type === "tool").result, /outside the folders/);
});

test("folders and moves", async () => {
  script.push({ tool: "create_folder", args: { path: join(work, "Projects", "2027") } }, { text: "Made." });
  await say("make a projects folder");
  assert.ok(existsSync(join(work, "Projects", "2027")));
  script.push({ tool: "move_file", args: { from: join(work, "list.md"), to: join(work, "Projects") } }, { text: "Moved." });
  await say("move the list into projects");
  assert.ok(existsSync(join(work, "Projects", "list.md")));
  assert.ok(!existsSync(join(work, "list.md")));
  script.push({ tool: "move_file", args: { from: join(work, "keep.txt"), to: join(work, "Projects", "copy.txt"), copy: true } }, { text: "Copied." });
  await say("copy keep");
  assert.equal(readFileSync(join(work, "Projects", "copy.txt"), "utf8"), "original");
});

test("desktop tools are offered to ADA and ask by default", async () => {
  requests.length = 0;
  script.push({ text: "Sure." });
  await say("could you tell me what you can do on my computer");
  const withTools = requests.find((r) => r.tools?.length);
  assert.ok(withTools, "a request with tools");
  const names = withTools.tools.map((t) => t.function.name);
  for (const t of ["look_at_screen", "click", "click_on", "type_text", "press_keys", "take_screenshot", "create_file", "draft_email", "media_control"]) assert.ok(names.includes(t), t);
  assert.match(withTools.messages[0].content, /look_at_screen to see it/);
});

test("dictation reports a clear error when it can't type", async () => {
  const r = await fetch(`${base}/api/dictate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "" }) });
  assert.equal(r.status, 400);
});
