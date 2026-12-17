// The desktop buddy: a small ADA who lives in the bottom-right corner of the screen, just above
// the taskbar. She strolls a little way along it, sits, naps when nothing is happening, and stops
// to listen when you talk to her. Drag her to another screen and she settles in that one's corner.
const { BrowserWindow, screen, ipcMain, Menu, dialog, app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const W = 196;
const H = 160;
const SPEED = 40; // px per second walking
// how far from the right edge she strolls
const RANGE = 420;
const MARGIN = 24;

let win = null;
let timer = null;
let s = null;
let hooks = {};
let adaState = "idle";
let lastActivity = Date.now();
let dragging = null;

// the screen she is on: chosen once (the main screen), and again only when she's dragged to another.
// (Following the mouse pointer put her at another screen's floor height, in the middle of this one.)
let displayId = null;
function area() {
  const all = screen.getAllDisplays();
  const d = all.find((x) => x.id === displayId) ?? screen.getPrimaryDisplay();
  displayId = d.id;
  return d.workArea;
}
const home = (wa) => ({ left: Math.max(wa.x + MARGIN, wa.x + wa.width - W - RANGE), right: wa.x + wa.width - W - MARGIN });
const floorY = (wa) => wa.y + wa.height - H;
const rand = (a, b) => a + Math.random() * (b - a);

function packsDir() {
  return path.join(app.getPath("userData"), "buddy");
}

/** Frames for a sprite pack, by what she's doing. Shimeji-style packs (shime1.png…) and named frames both work. */
function packFrames(name) {
  if (!name) return null;
  const dir = path.join(packsDir(), name);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f));
  const url = (f) => require("node:url").pathToFileURL(path.join(dir, f)).href;
  const has = (f) => files.find((x) => x.toLowerCase() === f);
  const seq = (names) => names.map(has).filter(Boolean).map(url);
  const shime = (ns) => seq(ns.map((n) => `shime${n}.png`));
  if (has("shime1.png")) {
    return {
      facesLeft: true,
      stand: shime([1]),
      walk: shime([1, 2, 1, 3]),
      sit: shime([11]).length ? shime([11]) : shime([1]),
      climb: shime([12, 13, 14, 13]).length ? shime([12, 13, 14, 13]) : shime([1]),
      sleep: shime([21]).length ? shime([21]) : shime([11, 1]).slice(0, 1),
      fall: shime([4]).length ? shime([4]) : shime([1]),
      drag: shime([5, 6, 7, 8]).length ? shime([5, 6, 7, 8]) : shime([1]),
    };
  }
  const named = (base) => {
    const one = has(`${base}.png`);
    const many = files.filter((f) => new RegExp(`^${base}\\d+\\.png$`, "i").test(f)).sort((a, b) => parseInt(a.replace(/\D/g, ""), 10) - parseInt(b.replace(/\D/g, ""), 10));
    return (many.length ? many : one ? [one] : []).map(url);
  };
  const stand = named("stand");
  if (!stand.length) return null;
  const or = (x) => (x.length ? x : stand);
  return { facesLeft: false, stand, walk: or(named("walk")), sit: or(named("sit")), climb: or(named("climb")), sleep: or(named("sleep")), fall: or(named("fall")), drag: or(named("drag")) };
}

function send() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("buddy", { mode: s.mode, dir: s.dir, ada: adaState, t: Date.now() });
}

function decide(wa) {
  const idleFor = Date.now() - lastActivity;
  if (idleFor > 120000 && s.mode !== "sleep" && s.y >= floorY(wa) - 1) return set("sleep", 600000);
  const r = Math.random();
  if (r < 0.45) set("walk", rand(3000, 9000), Math.random() < 0.5 ? -1 : 1);
  else if (r < 0.7) set("stand", rand(2000, 5000));
  else set("sit", rand(5000, 15000));
}

function set(mode, ms, dir) {
  s.mode = mode;
  s.until = Date.now() + ms;
  if (dir) s.dir = dir;
  send();
}

function tick() {
  if (!win || win.isDestroyed() || dragging) return;
  const wa = area();
  const dt = 1 / 20;
  const fy = floorY(wa);
  // listening or speaking: she stops and looks up
  if (adaState === "listening" || adaState === "speaking" || adaState === "thinking") {
    lastActivity = Date.now();
    if (s.mode === "walk" || s.mode === "sleep" || s.mode === "sit") set("stand", 4000);
  }
  if (s.mode === "fall") {
    s.vy = (s.vy || 0) + 900 * dt;
    s.y += s.vy * dt;
    if (s.y >= fy) (s.y = fy), (s.vy = 0), set("stand", 1500);
  } else if (s.mode === "walk") {
    s.x += s.dir * SPEED * dt;
  }
  // stay in her corner of the screen, on the taskbar's edge
  const { left, right } = home(wa);
  if (s.x < left || s.x > right) {
    s.x = Math.max(left, Math.min(right, s.x));
    if (s.mode === "walk") s.dir = -s.dir;
  }
  if (s.mode !== "fall") s.y = fy;
  if (Date.now() > s.until) {
    if (s.mode === "sleep" && adaState === "idle") return set("sleep", 600000);
    decide(wa);
  }
  const x = Math.round(s.x);
  const y = Math.round(s.y);
  const b = win.getBounds();
  // setBounds, not setPosition: on scaled Windows screens moving a window can also creep its size
  if (b.x !== x || b.y !== y || b.width !== W || b.height !== H) win.setBounds({ x, y, width: W, height: H });
}

function create(o) {
  hooks = o;
  if (win && !win.isDestroyed()) return;
  displayId = null;
  const wa = area();
  s = { x: home(wa).right, y: floorY(wa), mode: "stand", dir: -1, until: Date.now() + 3000 };
  win = new BrowserWindow({
    width: W,
    height: H,
    x: Math.round(s.x),
    y: Math.round(s.y),
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: { preload: path.join(__dirname, "buddy-preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, "buddy.html"));
  win.once("ready-to-show", () => {
    win.showInactive();
    win.webContents.send("buddy-pack", packFrames(o.pack()));
    win.webContents.send("buddy-pet", o.pet?.() ?? "cat");
    send();
  });
  timer = setInterval(tick, 1000 / 20);
}

function destroy() {
  clearInterval(timer);
  timer = null;
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
}

function setAda(state) {
  adaState = state === "listening" || state === "thinking" || state === "working" ? (state === "working" ? "thinking" : state) : state === "speaking" ? "speaking" : "idle";
  if (adaState !== "idle") lastActivity = Date.now();
  if (win && s) send();
}

function reloadPack() {
  if (win && !win.isDestroyed()) {
    win.webContents.send("buddy-pack", packFrames(hooks.pack?.()));
    win.webContents.send("buddy-pet", hooks.pet?.() ?? "cat");
  }
}

async function importPack(parent) {
  const r = await dialog.showOpenDialog(parent ?? undefined, { title: "Choose a folder of PNG frames", properties: ["openDirectory"] });
  if (r.canceled || !r.filePaths[0]) return null;
  const from = r.filePaths[0];
  const pngs = fs.readdirSync(from).filter((f) => /\.png$/i.test(f));
  // Shimeji packs keep their frames in an img/ folder
  const src = pngs.length ? from : fs.existsSync(path.join(from, "img")) ? path.join(from, "img") : from;
  const frames = fs.readdirSync(src).filter((f) => /\.png$/i.test(f));
  if (!frames.length) {
    dialog.showErrorBox("No frames found", "That folder has no PNG images. Pick the folder with shime1.png… or stand.png, walk1.png…");
    return null;
  }
  const name = path.basename(from).replace(/[^\w .-]/g, "").slice(0, 60) || "pack";
  const to = path.join(packsDir(), name);
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const f of frames.slice(0, 200)) fs.copyFileSync(path.join(src, f), path.join(to, f));
  return name;
}

function wire() {
  ipcMain.on("buddy-drag", (_e, phase) => {
    if (!win || win.isDestroyed()) return;
    if (phase === "start") {
      const p = screen.getCursorScreenPoint();
      dragging = { dx: p.x - s.x, dy: p.y - s.y, t: setInterval(() => {
        const q = screen.getCursorScreenPoint();
        s.x = q.x - dragging.dx;
        s.y = q.y - dragging.dy;
        win.setPosition(Math.round(s.x), Math.round(s.y));
      }, 16) };
      s.mode = "drag";
      send();
    } else if (dragging) {
      clearInterval(dragging.t);
      dragging = null;
      // dropped on another screen: she lives in that one's corner now
      displayId = screen.getDisplayMatching(win.getBounds()).id;
      lastActivity = Date.now();
      set("fall", 3000);
    }
  });
  ipcMain.on("buddy-open", () => hooks.open?.());
  ipcMain.on("buddy-menu", () => {
    Menu.buildFromTemplate([
      { label: "Open ADA", click: () => hooks.open?.() },
      { label: "Settings…", click: () => hooks.settings?.() },
      { label: "Import a sprite pack…", click: async () => { const n = await importPack(); if (n) hooks.setPack?.(n); } },
      { label: "Use the built-in figure", click: () => hooks.setPack?.("") },
      {
        label: "Pet",
        submenu: [["cat", "Cat"], ["fox", "Fox"], ["frog", "Frog"], ["slime", "Slime"], ["none", "No pet"]].map(([id, label]) => ({ label, type: "radio", checked: (hooks.pet?.() ?? "cat") === id, click: () => hooks.setPet?.(id) })),
      },
      { type: "separator" },
      { label: "Hide the buddy", click: () => hooks.hide?.() },
    ]).popup({ window: win });
  });
}

module.exports = { create, destroy, setAda, reloadPack, importPack, wire, isOn: () => !!(win && !win.isDestroyed()) };
