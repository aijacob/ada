import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const { instantCommand, pilotToggle } = await import("../dist/server/cortex/instant.js");
const { riskOf } = await import("../dist/server/cortex/index.js");
const { callTool, findAda } = await import("../dist/server/mcp-server.js");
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
      if (e.type === "approval" && answer) ws.send(JSON.stringify({ type: "approve", id: e.id, ...answer }));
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
let sigChecks = 0;
let screenSig = Buffer.alloc(64, 10);
const orbs = [];
const drawn = [];

before(async () => {
  process.env.ADA_LOG = "error";
  // the app would fetch its large recogniser by itself here: 670 MB on every run, left behind in the temp folder,
  // and a run that ended while the download was being checked never finished
  process.env.ADA_NO_DOWNLOADS = "1";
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
    desktop: {
      capture: async (o) => (o?.sigOnly ? (sigChecks++, { png: Buffer.alloc(0), width: 0, height: 0, pointW: 0, pointH: 0, sig: sigChecks > 2 ? Buffer.alloc(64, 90) : Buffer.alloc(64, 1) }) : (captures++, { png: JPEG, jpeg: JPEG, width: 2, height: 2, pointW: 4, pointH: 4, sig: screenSig })),
      stepAside: async () => {},
      orb: (o) => orbs.push(o.state),
      draw: (marks, seconds) => drawn.push({ marks, seconds }),
    },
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
  // something still writes its last lines as the app closes: the folder goes when this process does
  process.once("exit", () => rmSync(data, { recursive: true, force: true }));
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

test("look at the screen: no question (seeing isn't acting), the brain sees the picture", async () => {
  // these screen tests count captures exactly, so the always-on look-ahead is switched off for them
  await api("pilot", "PUT", { live: false });
  requests.length = 0;
  // she looks before the brain is asked, so its first words can be about what is there
  script.push({ text: "Your lease is open in Word, on page two." });
  const seen = await say("can you see whats on the screen", { ok: true, always: true });
  assert.ok(!seen.some((e) => e.type === "approval"), "looking doesn't ask");
  const tool = seen.find((e) => e.type === "tool" && e.name === "look_at_screen");
  assert.match(tool.result, /2×2 image/);
  assert.ok(tool.images?.[0]?.startsWith("/api/shot/shot-"));
  const img = await fetch(base + tool.images[0]);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/jpeg");
  // the follow-up request carries the picture for a vision model
  const follow = requests[0].messages;
  assert.match(JSON.stringify(follow), /Never answer only that you can see it/);
  const pic = follow.find((m) => m.role === "user" && Array.isArray(m.content));
  assert.ok(pic, "image message sent");
  assert.match(pic.content[1].image_url.url, /^data:image\/jpeg;base64,/);

  // second time: still no question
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


test("instant commands: whole phrases only, no model", () => {
  assert.deepEqual(instantCommand("next tab"), { tool: "press_keys", args: { keys: "ctrl+tab" }, ack: "Next tab." });
  assert.equal(instantCommand("ADA, scroll down please").tool, "scroll");
  assert.equal(instantCommand("undo").args.keys.endsWith("+z"), true);
  assert.equal(instantCommand("pause the music").tool, "media_control");
  assert.equal(instantCommand("can you tell me about the next tab feature in chrome"), null);
  assert.equal(instantCommand("copy the report to my desktop"), null);
});

test("spoken mode switches", () => {
  assert.deepEqual(pilotToggle("turn on guide mode").patch, { guide: true });
  assert.deepEqual(pilotToggle("dry run off").patch, { dryRun: false });
  assert.deepEqual(pilotToggle("switch to drive mode").patch, { mode: "drive" });
  assert.equal(pilotToggle("guide me through excel"), null);
});

test("risk: sending, deleting and paying are told apart", () => {
  assert.equal(riskOf("click_on", { name: "Send" }), "send");
  assert.equal(riskOf("click_on", { name: "Delete forever" }), "permanent");
  assert.equal(riskOf("click_on", { name: "Empty Trash" }), "permanent");
  assert.equal(riskOf("press_keys", { keys: "shift+delete" }), "permanent");
  assert.equal(riskOf("click_on", { name: "Delete" }), "send");
  assert.equal(riskOf("click_on", { name: "Place order" }), "money");
  assert.equal(riskOf("click_on", { name: "Pay now" }), "money");
  assert.equal(riskOf("click_on", { name: "Bold" }), null);
  assert.equal(riskOf("type_text", { text: "hello", enter: true }), "send");
  assert.equal(riskOf("type_text", { text: "hello" }), null);
});

test("an unchanged screen is not sent again", async () => {
  script.push({ tool: "look_at_screen" }, { tool: "look_at_screen" }, { text: "Nothing new." });
  const before = captures;
  const seen = await say("watch my screen");
  const looks = seen.filter((e) => e.type === "tool" && e.name === "look_at_screen");
  // one more when the machine is so slow that the look taken ahead of time had gone stale
  assert.ok(captures - before >= 2 && captures - before <= 3, `looked ${captures - before} times`);
  assert.match(looks[1].result, /hasn't changed/);
  assert.equal(looks[1].images.length, 0);
  screenSig = Buffer.alloc(64, 200); // something changed
  script.push({ tool: "look_at_screen" }, { text: "I see it." });
  const again = await say("and now?");
  assert.equal(again.find((e) => e.name === "look_at_screen").images.length, 1);
});

test("dry run: steps are shown, nothing is done, nothing to approve", async () => {
  await api("pilot", "PUT", { dryRun: true });
  script.push({ tool: "click", args: { x: 1, y: 1 } }, { tool: "type_text", args: { text: "hi", enter: true } }, { text: "That's the plan." });
  const seen = await say("fill in the form");
  assert.ok(!seen.some((e) => e.type === "approval"));
  const tools = seen.filter((e) => e.type === "tool");
  assert.match(tools[0].result, /^\(Dry run\) I would click at 2, 2/);
  assert.match(tools[1].result, /^\(Dry run\) I would type 2 characters and press Enter/);
  assert.ok(orbs.includes("guide"));
  await api("pilot", "PUT", { dryRun: false });
});

test("guide mode: clicking tools are not offered, pointing is", async () => {
  await api("pilot", "PUT", { guide: true });
  requests.length = 0;
  script.push({ tool: "point_at", args: { x: 1, y: 1, note: "Click here" } }, { text: "Click the button I'm pointing at." });
  const seen = await say("how do I change the font?");
  const names = requests.find((r) => r.tools?.length).tools.map((t) => t.function.name);
  assert.ok(names.includes("point_at"));
  assert.ok(!names.includes("click") && !names.includes("type_text"));
  assert.match(requests[0].messages[0].content, /Guide mode is on/);
  assert.match(seen.find((e) => e.name === "point_at").result, /Pointing at 2, 2/);
  await api("pilot", "PUT", { guide: false });
});

test("countdown: risky clicks go ahead unless cancelled; payments always ask", async () => {
  const perms = { ...app.config.get().platform.permissions, click_on: "allow" };
  await api("config", "PUT", { platform: { ...app.config.get().platform, permissions: perms } });
  await api("pilot", "PUT", { countdown: 1 });

  // nobody answers: it goes ahead after the countdown
  script.push({ tool: "click_on", args: { name: "Send" } }, { text: "Sent." });
  const t0 = Date.now();
  const seen = await say("send it", null);
  const pill = seen.find((e) => e.type === "approval");
  assert.equal(pill.countdown, 1);
  assert.ok(Date.now() - t0 >= 1000);
  assert.ok(!/cancelled/.test(seen.find((e) => e.name === "click_on").result));

  // cancelled
  script.push({ tool: "click_on", args: { name: "Delete" } }, { text: "Left it." });
  const no = await say("delete it", { ok: false });
  assert.match(no.find((e) => e.name === "click_on").result, /cancelled/);

  // money: a plain question, no countdown and no "always"
  script.push({ tool: "click_on", args: { name: "Place order" } }, { text: "Okay." });
  const pay = await say("buy it", { ok: false });
  const ask = pay.find((e) => e.type === "approval");
  assert.ok(!ask.countdown);
  assert.ok(!ask.always);
});

test("stop: everything stops until the next request", async () => {
  await api("pilot/stop", "POST", {});
  assert.equal((await api("pilot")).stopped, true);
  script.push({ tool: "look_at_screen" }, { text: "Looking." });
  const seen = await say("carry on");
  assert.equal((await api("pilot")).stopped, false); // a new request clears the stop
  assert.ok(seen.some((e) => e.name === "look_at_screen"));
});

test("instant command runs without the brain", async () => {
  requests.length = 0;
  const seen = await say("next tab");
  assert.equal(requests.length, 0);
  assert.ok(seen.some((e) => e.type === "route" && e.reason === "instant command"));
  assert.ok(seen.some((e) => e.type === "tool" && e.name === "press_keys"));
});

test("ada mcp: other agents see and act through ADA, with ADA's permissions", async () => {
  const ep = JSON.parse(readFileSync(join(data, "endpoint.json"), "utf8"));
  assert.equal(ep.url, base.replace("localhost", "127.0.0.1"));
  assert.equal(findAda({ ADA_URL: "http://x:1/", ADA_TOKEN: "t" }).url, "http://x:1");
  screenSig = Buffer.alloc(64, 33);
  const look = await callTool(ep, "ada_observe", {});
  assert.equal(look.isError, false);
  assert.equal(look.content[1].type, "image");
  const status = await callTool(ep, "ada_status", {});
  assert.match(status.content[0].text, /"mode": "background"/);
  const mode = await callTool(ep, "ada_set_mode", { dryRun: true });
  assert.match(mode.content[0].text, /"dryRun": true/);
  const dry = await callTool(ep, "ada_act", { tool: "click", args: { x: 1, y: 1 } });
  assert.match(dry.content[0].text, /Dry run/);
  const bad = await callTool(ep, "ada_act", { tool: "delete_file", args: { path: "/" } });
  assert.equal(bad.isError, true);
  await callTool(ep, "ada_set_mode", { dryRun: false });
});


test("screen looks stay in memory unless kept", async () => {
  screenSig = Buffer.alloc(64, 77);
  script.push({ tool: "look_at_screen" }, { text: "Seen." });
  const seen = await say("look at this");
  const img = seen.find((e) => e.name === "look_at_screen").images[0];
  assert.ok(img);
  assert.equal((await fetch(base + img)).status, 200);
  const disk = existsSync(join(data, "shots")) ? readdirSync(join(data, "shots")).filter((f) => img.endsWith(f)) : [];
  assert.equal(disk.length, 0, "not written to disk");
});

test("annotate: circles and arrows drawn where the brain points, scaled to the screen", async () => {
  script.push({ tool: "annotate", args: { marks: [{ shape: "circle", x: 1, y: 1, text: "Here" }, { shape: "arrow", x: 0, y: 0, x2: 1, y2: 1 }], seconds: 5 } }, { text: "Drawn." });
  const seen = await say("show me where");
  assert.match(seen.find((e) => e.name === "annotate").result, /Drew 2 marks/);
  const last = drawn[drawn.length - 1];
  assert.equal(last.seconds, 5);
  assert.equal(last.marks[0].text, "Here");
  assert.deepEqual([last.marks[1].x2, last.marks[1].y2], [2, 2]);
});

test("wait_for_change returns as soon as the screen changes", async () => {
  sigChecks = 0;
  script.push({ tool: "wait_for_change", args: { seconds: 20 } }, { text: "Loaded." });
  const t0 = Date.now();
  const seen = await say("wait for the page");
  assert.match(seen.find((e) => e.name === "wait_for_change").result, /changed after/);
  // about a second here; a busy build machine takes longer, but never the whole wait
  assert.ok(Date.now() - t0 < 12_000);
});

test("warm look: after recent screen work, the first look starts as soon as you talk", async () => {
  const before = captures;
  const r = await api("pilot/prefetch", "POST", {});
  assert.equal(r.warming, true);
  script.push({ tool: "look_at_screen" }, { text: "Ready." });
  await say("what now");
  assert.equal(captures - before, 1, "the warm look was used, not a second capture");
});

test("bench reports timings", async () => {
  const b = await api("pilot/bench", "POST", { n: 3 });
  assert.equal(b.desktopApp, true);
  assert.ok(b.look_ms.p50 >= 0);
  assert.ok(b.change_check_ms.p50 >= 0);
  assert.equal((await api("pilot")).stopped, false);
});

test("ada ask and ada doctor from the terminal", async () => {
  const { execFile } = await import("node:child_process");
  const run = (args) =>
    new Promise((ok) => execFile(process.execPath, [join(root, "dist/server/cli.js"), ...args], { env: { ...process.env, ADA_URL: base, ADA_DATA: data }, timeout: 60000 }, (err, stdout, stderr) => ok({ code: err?.code ?? 0, stdout, stderr })));
  script.push({ text: "It is all quiet." });
  const a = await run(["ask", "how", "are", "things?"]);
  assert.equal(a.code, 0);
  assert.match(a.stdout, /It is all quiet\./);
  const d = await run(["doctor", "--json", "--data", data]);
  const j = JSON.parse(d.stdout);
  assert.ok(j.checks.some((c) => c.name === "running ADA" && c.ok));
  const cfg = await run(["mcp", "--print-config"]);
  assert.match(cfg.stdout, /claude mcp add ada/);
  assert.match(cfg.stdout, /\[mcp_servers\.ada\]/);
});

/* ---------------- 1.4.3: works out of the box ---------------- */

test("open commands find saved apps however they are said", async () => {
  const { reflexes } = await import("../dist/server/cortex/reflexes.js");
  const apps = { chrome: "chrome", "vs code": "code", notepad: "notepad.exe" };
  const one = (t) => reflexes(t, apps)[0];
  assert.deepEqual(one("open chrome"), { name: "open_app", args: { name: "chrome" } });
  assert.deepEqual(one("Hey ADA, open Chrome."), { name: "open_app", args: { name: "chrome" } });
  assert.deepEqual(one("could you please open google chrome for me"), { name: "open_app", args: { name: "chrome" } });
  assert.deepEqual(one("launch vs code"), { name: "open_app", args: { name: "vs code" } });
  assert.deepEqual(one("open spotify"), { name: "open_app", args: { name: "spotify" } }); // looked up among installed apps
  assert.equal(one("open youtube.com").name, "open_url");
  assert.equal(reflexes("open it", apps).length, 0);
});

test("the offline brain never answers with a bare filler", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/providers/offline.ts", import.meta.url), "utf8");
  assert.ok(!/"\[\[mood:calm\]\] Mm\./.test(src));
});

test("local brain: model size follows memory, remote brains are left alone", async () => {
  const { modelForMemory, ensureLocalBrain } = await import("../dist/server/hands/localbrain.js");
  const GB = 1024 ** 3;
  // a CPU-only computer gets a light, quick model however much memory it has
  assert.equal(modelForMemory(32 * GB), "qwen3:4b-instruct-2507-q4_K_M");
  assert.equal(modelForMemory(8 * GB), "qwen3:4b-instruct-2507-q4_K_M");
  assert.equal(modelForMemory(4 * GB), "qwen2.5:1.5b");
  const seen = [];
  const st = await ensureLocalBrain({ baseUrl: "https://example.com/v1", model: "x", install: false, onStatus: (s) => seen.push(s.state) });
  assert.equal(st.state, "off");
});

test("models and the model runtime are never answered with the app page", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
  assert.match(src, /\(models\|ort\|vision\)/);
  assert.match(src, /cross-origin-embedder-policy/);
});

/* ---------------- 1.5: hands-free ---------------- */

test("critical clicks need the spoken code; a plain yes or a headset button is not enough", async () => {
  script.push({ tool: "click_on", args: { name: "Place order" } }, { text: "Ordered." });
  const events = [];
  const done = new Promise((ok) => {
    const h = (raw) => {
      const e = JSON.parse(raw);
      events.push(e);
      if (e.type === "approval") {
        assert.equal(e.level, "critical");
        assert.match(e.code, /^\d{4}$/);
        // a headset button, then a plain yes: both refused, ADA says what she needs
        ws.send(JSON.stringify({ type: "approve", id: e.id, ok: true, source: "button" }));
        ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: "yes" }));
        // a wrong code, then the right one, spelled out in words
        ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: "confirm 0 0 0 0".replace(/0 0 0 0/, e.code === "0000" ? "1 1 1 1" : "0 0 0 0") }));
        const words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
        setTimeout(() => ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: `confirm ${e.code.split("").map((d) => words[d]).join(" ")}` })), 150);
      }
      if (e.type === "done" && events.some((x) => x.type === "reply" && /Ordered/.test(x.text))) (ws.off("message", h), ok());
    };
    ws.on("message", h);
  });
  ws.send(JSON.stringify({ type: "say", sceneId: "solo", text: "buy it" }));
  await done;
  const lines = events.filter((e) => e.type === "say").map((e) => e.text);
  assert.ok(lines.some((l) => /not a button/.test(l)), "the button was refused");
  assert.ok(lines.some((l) => /confirm \d \d \d \d/.test(l)), "a plain yes asks for the code");
  assert.ok(lines.some((l) => /doesn't match/.test(l)), "a wrong code is refused");
  assert.ok(events.some((e) => e.type === "approval-closed" && e.ok === true));
  assert.ok(!/cancelled/.test(events.find((e) => e.name === "click_on").result));
});

test("repeat, what did I miss and help answer without the brain", async () => {
  const lineFor = (text) =>
    new Promise((ok) => {
      const h = (raw) => {
        const e = JSON.parse(raw);
        if (e.type === "say") (ws.off("message", h), ok(e.text));
      };
      ws.on("message", h);
      ws.send(JSON.stringify({ type: "say", sceneId: "solo", text }));
    });
  assert.ok((await lineFor("repeat that")).length > 0);
  assert.match(await lineFor("what did I miss?"), /Since|Nothing new/);
  assert.match(await lineFor("help with headset buttons"), /play-pause/i);
});
