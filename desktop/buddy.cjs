// ADA and Mint on the desktop: they walk along the top of the taskbar with the cat and the corgi, sit, nap and play.
// They live in a see-through window over the desktop that lets every click through, except on them.
// It keeps its size: growing and shrinking a see-through window is what made them flash.
// Carry one of them over to another screen and the window comes along; they live there from then on.
const { BrowserWindow, screen, ipcMain, Menu, dialog, app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const TALL = 250;
let win = null;
let timer = null;
let hooks = {};
let adaState = "idle";
let ready = false;
let big = false;
let last = { x: -1, y: -1 };
let displayId = null;
let at = [];
let packed = false;

// the screen she is on: chosen once (the main screen), and again only when she's carried to another
function area() {
  const all = screen.getAllDisplays();
  const d = all.find((x) => x.id === displayId) ?? screen.getPrimaryDisplay();
  displayId = d.id;
  return d.workArea;
}
const size = () => Math.max(0.6, Math.min(1.8, Number(hooks.size?.()) || 1));
/** everything above the taskbar, two rows short of the top, so it never counts as a full screen */
function bounds() {
  const wa = area();
  return { x: wa.x, y: wa.y + 2, width: wa.width, height: wa.height - 2 };
}
function fit() {
  if (!win || win.isDestroyed() || packed) return;
  const b = bounds(), now = win.getBounds();
  // on a screen scaled to 125% or 150% a window comes back a pixel off what was asked for: that is no reason to move it
  if (["x", "y", "width", "height"].some((k) => Math.abs(b[k] - now[k]) > 2)) win.setBounds(b);
}
let fitting = null;
const fitSoon = () => (clearTimeout(fitting), (fitting = setTimeout(fit, 400)));
/** Out on the desktop, or out of sight while ADA's own window is in front. */
let out = true;
let leaving = null;
let wanted = null;
function show(on) {
  clearTimeout(wanted);
  if (on === out) return;
  // the focus hops from window to window while you switch: wait until it has settled
  wanted = setTimeout(() => showNow(on), on ? 260 : 90);
}
function showNow(on) {
  out = on;
  clearTimeout(leaving);
  if (!win || win.isDestroyed() || (!ready && !packed)) return;
  tell("seen", on);
  if (on) win.showInactive();
  else {
    if (!packed) win.setIgnoreMouseEvents(true);
    // they fade away first
    leaving = setTimeout(() => win && !win.isDestroyed() && !out && win.hide(), packed ? 0 : 320);
  }
}
const tell = (what, v) => win && !win.isDestroyed() && ready && win.webContents.send("buddy", what, v);

/* ---------------- sprite packs: your own drawings instead of hers ---------------- */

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
    const one = shime([1]), or = (x) => (x.length ? x : one);
    return { facesLeft: true, stand: one, walk: shime([1, 2, 1, 3]), sit: or(shime([11])), sleep: or(shime([21])), drag: or(shime([5, 6, 7, 8])) };
  }
  const named = (base) => {
    const one = has(`${base}.png`);
    const many = files.filter((f) => new RegExp(`^${base}\\d+\\.png$`, "i").test(f)).sort((a, b) => parseInt(a.replace(/\D/g, ""), 10) - parseInt(b.replace(/\D/g, ""), 10));
    return (many.length ? many : one ? [one] : []).map(url);
  };
  const stand = named("stand");
  if (!stand.length) return null;
  const or = (x) => (x.length ? x : stand);
  return { facesLeft: false, stand, walk: or(named("walk")), sit: or(named("sit")), sleep: or(named("sleep")), drag: or(named("drag")) };
}

/* ---------------- the window ---------------- */

function open() {
  const frames = packFrames(hooks.pack?.());
  packed = !!frames;
  ready = false;
  big = false;
  const b = packed ? { ...bounds(), width: 200, height: 170 } : bounds();
  if (packed) {
    const wa = area();
    b.x = wa.x + wa.width - 240;
    b.y = wa.y + wa.height - 170;
  }
  win = new BrowserWindow({
    ...b,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    // a tool window: other programs don't take it for something that covers them, and it isn't in Alt+Tab
    ...(process.platform === "win32" ? { type: "toolbar" } : {}),
    focusable: false,
    hasShadow: false,
    show: false,
    // a see-through window along the taskbar must never be snapped or counted as full screen
    fullscreenable: false,
    enableLargerThanScreen: false,
    webPreferences: { preload: path.join(__dirname, "buddy-preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: false, skipTransformProcessType: true });
  if (packed) {
    win.loadFile(path.join(__dirname, "buddy.html"));
    win.webContents.once("did-finish-load", () => ((ready = true), win.webContents.send("buddy", "pack", frames), out && win.showInactive()));
  } else {
    // kept layered for good: switching that on and off with every touch of the mouse makes Windows redraw it
    if (process.platform === "win32") win.setOpacity(1);
    win.setIgnoreMouseEvents(true);
    win.webContents.on("render-process-gone", () => setTimeout(() => win && !win.isDestroyed() && ((ready = false), win.loadURL(hooks.url())), 1500));
    win.loadURL(hooks.url());
    win.webContents.on("did-fail-load", () => setTimeout(() => win && !win.isDestroyed() && win.loadURL(hooks.url()), 3000));
  }
  win.once("closed", () => (win = null));
  clearInterval(timer);
  // where the mouse is, so she can look at it
  let over = 0;
  timer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    if (packed || !ready || !out) return;
    const p = screen.getCursorScreenPoint();
    // carried over to another screen: the window goes there too
    if (big) {
      const d = screen.getDisplayNearestPoint(p);
      over = d.id === displayId ? 0 : over + 1;
      if (over > 3) (over = 0), (displayId = d.id), fit();
    }
    if (p.x === last.x && p.y === last.y) return;
    last = p;
    const w = win.getBounds();
    tell("mouse", { x: p.x - w.x, y: p.y - w.y });
  }, 45);
}

function create(o) {
  hooks = o;
  if (win && !win.isDestroyed()) return;
  displayId = null;
  open();
}

function destroy() {
  clearInterval(timer);
  timer = null;
  ready = false;
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
}

function setAda(state) {
  const s = state === "working" ? "thinking" : ["listening", "thinking", "speaking"].includes(state) ? state : "idle";
  if (s === adaState) return;
  adaState = s;
  tell("ada", s);
}

const conf = () => ({ size: size(), roam: hooks.roam?.() ?? 2, pet: hooks.pet?.() ?? "cat", tall: TALL, bag: hooks.bag?.() ?? "violet", bagAt: hooks.bagAt?.() ?? 1, who: hooks.who?.() ?? "ada", bag2: hooks.bag2?.() ?? "teal", bag2At: hooks.bag2At?.() ?? 0 });
/** Her settings changed: a new size or no cat straight away, a sprite pack with a fresh window. */
function reloadPack() {
  if (!win || win.isDestroyed()) return;
  if (!!packFrames(hooks.pack?.()) !== packed || packed) {
    destroy();
    return open();
  }
  tell("conf", conf());
  fit();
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

const ACTS = [["wave", "Wave"], ["dance", "Dance"], ["twirl", "Twirl"], ["cheer", "Cheer"], ["joy", "Celebrate"], ["hop", "Jump"], ["kiss", "Blow a kiss"], ["hairflip", "Flip her hair"], ["laugh", "Laugh"], ["stretch", "Stretch"], ["hug", "Hug"], ["salute", "Salute"], ["thumbs", "Thumbs up"], ["peace", "Peace"], ["okay", "Okay"], ["wiggle", "Wiggle her fingers"], ["count", "Count"], ["bow", "Bow"]];

const FACES = [["smile", "Smile"], ["grin", "Grin"], ["happy", "Content"], ["playful", "Wink"], ["surprised", "Surprised"], ["laugh", "Laughing"], ["sad", "Sad"], ["cross", "Angry"], ["doubtful", "Skeptical"], ["sleepy", "Sleepy"], ["confused", "Confused"], ["excited", "Excited"], ["disgusted", "Disgusted"], ["scared", "Scared"], ["smug", "Smug"]];

const GIVE = [["any", "Surprise me"], [""], ["console", "Games console"], ["phone", "Phone"], ["book", "Book"], ["tablet", "Drawing tablet"], ["laptop", "Laptop"], ["cube", "Puzzle cube"], ["uke", "Ukulele"], ["music", "Headphones"], [""], ["mug", "Coffee"], ["drink", "Iced tea"], ["popcorn", "Popcorn"], ["bowl", "Noodles"], [""], ["none", "Nothing, thanks"]];

function wire() {
  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.on("buddy-ready", (e) => {
    if (!mine(e)) return;
    ready = true;
    tell("conf", conf());
    tell("ada", adaState);
    tell("seen", out);
    if (out) win.showInactive();
    setTimeout(() => tell("do", "wave"), 900);
  });
  ipcMain.on("buddy-at", (e, b) => mine(e) && Array.isArray(b) && (at = b));
  // over one of them the mouse is hers; everywhere else it goes to whatever is behind
  ipcMain.on("buddy-solid", (e, on) => mine(e) && !packed && win.setIgnoreMouseEvents(!on || !out));
  ipcMain.on("buddy-room", (e, on) => mine(e) && !packed && (big = !!on));
  ipcMain.on("buddy-size", (e, v) => mine(e) && Number.isFinite(v) && hooks.setSize?.(Math.min(1.8, Math.max(0.6, v))));
  // a sprite pack moves with its window
  let carry = null;
  ipcMain.on("buddy-drag", (e, phase) => {
    if (!mine(e)) return;
    clearInterval(carry);
    if (phase !== "start") return;
    const p = screen.getCursorScreenPoint(), b = win.getBounds();
    carry = setInterval(() => {
      if (!win || win.isDestroyed()) return clearInterval(carry);
      const q = screen.getCursorScreenPoint();
      win.setPosition(b.x + q.x - p.x, b.y + q.y - p.y);
    }, 16);
  });
  ipcMain.on("buddy-bag", (e, at, whose) => mine(e) && Number.isFinite(at) && hooks.setBag?.({ [whose === "mint" ? "bag2At" : "bagAt"]: Math.min(1, Math.max(0, at)) }));
  ipcMain.on("buddy-open", (e) => mine(e) && hooks.open?.());
  ipcMain.on("buddy-menu", (e, whose) => {
    if (!mine(e)) return;
    const s = size(), roam = hooks.roam?.() ?? 2, who = hooks.who?.() ?? "ada", mint = whose === "mint", to = mint ? "do-mint" : "do-ada", bagKey = mint ? "bag2" : "bag", bagNow = (mint ? hooks.bag2?.() : hooks.bag?.()) ?? (mint ? "teal" : "violet");
    Menu.buildFromTemplate([
      { label: "Open ADA", click: () => hooks.open?.() },
      ...(packed
        ? []
        : [
            { label: "Do something", submenu: ACTS.map(([id, label]) => ({ label, click: () => tell(to, id) })) },
            { label: "Make a face", submenu: FACES.map(([id, label]) => ({ label, click: () => tell(to, `face ${id}`) })) },
            { label: "Give her something", submenu: GIVE.map(([id, label]) => (id ? { label, click: () => tell(to, `give ${id}`) } : { type: "separator" })) },
            { label: "Rest in the beanbag", enabled: bagNow !== "none", click: () => tell(to, "bag") },
            { label: "Sit down", click: () => tell(to, "sit") },
            { label: "Take a nap", click: () => tell(to, "nap") },
            { label: mint ? "Play with the corgi" : "Play with the cat", enabled: hooks.pet?.() !== "none", click: () => tell(to, "cat") },
            
            { type: "separator" },
            { label: "Who is here", submenu: [["ada", "ADA: straight business"], ["mint", "Mint: the fun one"]].map(([v, label]) => ({ label, type: "radio", checked: who === v, click: () => hooks.setBag?.({ who: v }) })) },
            { label: "Size", submenu: [[0.7, "Small"], [1, "Medium"], [1.35, "Large"], [1.7, "Extra large"]].map(([v, label]) => ({ label, type: "radio", checked: Math.abs(s - v) < 0.1, click: () => hooks.setSize?.(v) })) },
            { label: "Walking about", submenu: [[0, "Stays put"], [1, "Now and then"], [2, "Often"]].map(([v, label]) => ({ label, type: "radio", checked: roam === v, click: () => hooks.setRoam?.(v) })) },
            { label: "Beanbag", submenu: [["violet", "Violet"], ["clay", "Clay"], ["teal", "Teal"], ["mustard", "Mustard"], ["slate", "Slate"], ["none", "No beanbag"]].map(([v, label]) => ({ label, type: "radio", checked: bagNow === v, click: () => hooks.setBag?.({ [bagKey]: v }) })).concat([{ type: "separator" }, { label: "Left corner", click: () => hooks.setBag?.({ [`${bagKey}At`]: 0 }) }, { label: "Right corner", click: () => hooks.setBag?.({ [`${bagKey}At`]: 1 }) }]) },
            { label: "Pets", type: "checkbox", checked: hooks.pet?.() !== "none", click: (i) => hooks.setPet?.(i.checked ? "cat" : "none") },
          ]),
      { type: "separator" },
      { label: "Use my own sprite pack…", click: async () => { const n = await importPack(); if (n) hooks.setPack?.(n); } },
      ...(packed ? [{ label: "Bring ADA back", click: () => hooks.setPack?.("") }] : []),
      { label: "Settings…", click: () => hooks.settings?.() },
      { type: "separator" },
      { label: "Hide from the desktop", click: () => hooks.hide?.() },
    ]).popup({ window: win });
  });
  for (const e of ["display-metrics-changed", "display-removed", "display-added"]) screen.on(e, fitSoon);
}

/** Where she and the cat are on the screen, for whoever compares two looks at it. */
function boxes() {
  if (!win || win.isDestroyed() || !out || !win.isVisible()) return [];
  const w = win.getBounds();
  return packed ? [w] : at.map((b) => ({ x: w.x + b.x - 24, y: w.y + b.y - 24, width: b.w + 48, height: b.h + 48 }));
}

module.exports = { boxes, show, display: () => displayId, isOut: () => !!(win && !win.isDestroyed()) && ready && out && !packed, create, destroy, setAda, reloadPack, importPack, wire, tell, isOn: () => !!(win && !win.isDestroyed()), window: () => win };
