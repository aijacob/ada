// ADA desktop: runs ADA's server inside the app and shows it full screen.
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, session, nativeImage, screen, desktopCapturer, dialog, systemPreferences, powerSaveBlocker, powerMonitor } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const buddy = require("./buddy.cjs");
const hand = require("./hand.cjs");
const startup = require("./startup.cjs");
const { openPrefs } = require("./prefs.cjs");

// CI can switch the smoke test on from the command line too: an installed Store package
// is started by Windows and doesn't inherit the environment
for (const arg of process.argv) {
  const m = /^--ada-smoke(-ms|-audio)?=(.+)$/.exec(arg);
  if (m) process.env[m[1] === "-ms" ? "ADA_SMOKE_MS" : m[1] === "-audio" ? "ADA_SMOKE_AUDIO" : "ADA_SMOKE"] = m[2];
}

const ROOT = app.isPackaged ? path.join(process.resourcesPath, "ada") : path.resolve(__dirname, "..");
const ICON = path.join(__dirname, "build", "icon.png");
const SHORTCUT = "CommandOrControl+Shift+Space";
// Push to talk: one request, without bringing ADA to the front.
const TALK = "Control+Alt+Space";
// Dictate into the app in front; the same keys finish.
const DICTATE = "Control+Alt+D";

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
// Without a graphics card the 3D view is drawn in software. Newer versions of Electron only do that when asked;
// the window never shows anything but ADA's own page.
app.commandLine.appendSwitch("enable-unsafe-swiftshader");


// Everything ADA's desktop app does at startup goes to a log file you can send if something is wrong:
// Windows %APPDATA%\ADA\logs\main.log, Mac ~/Library/Logs/ADA/main.log.
let LOG = "";
function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.map((p) => (p instanceof Error ? p.stack || p.message : typeof p === "string" ? p : JSON.stringify(p))).join(" ")}\n`;
  try {
    if (!LOG) {
      const dir = app.getPath("logs");
      fs.mkdirSync(dir, { recursive: true });
      LOG = path.join(dir, "main.log");
      // keep the log small: start fresh when it passes 2 MB
      if (fs.existsSync(LOG) && fs.statSync(LOG).size > 2_000_000) fs.writeFileSync(LOG, "");
    }
    fs.appendFileSync(LOG, line);
  } catch {
    /* logging must never stop ADA */
  }
  process.stdout.write?.(line);
}
for (const k of ["log", "info", "warn", "error"]) {
  const orig = console[k].bind(console);
  console[k] = (...a) => {
    orig(...a);
    try {
      fs.appendFileSync(LOG || path.join(app.getPath("logs"), "main.log"), `${new Date().toISOString()} [${k}] ${a.map((x) => (x instanceof Error ? x.stack : String(x))).join(" ")}\n`);
    } catch {
      /* ignore */
    }
  };
}
process.on("uncaughtException", (e) => log("uncaught:", e));
process.on("unhandledRejection", (e) => log("unhandled rejection:", e));
log(`ADA ${app.getVersion()} starting on ${process.platform} ${process.arch}, Electron ${process.versions.electron}, args ${JSON.stringify(process.argv.slice(1))}`);

if (!app.requestSingleInstanceLock()) {
  log("another ADA is already running: asking it to show itself");
  app.quit();
}

let win = null;
let tray = null;
let origin = "";
// Is this address ADA's own page? Compared as a whole: "http://127.0.0.1:7890@evil.example" also starts with our address.
const ours = (url) => {
  try {
    return !!origin && new URL(url).origin === origin;
  } catch {
    return false;
  }
};
let quitting = false;
// Quitting from anywhere (Cmd+Q, the installer, the computer shutting down) really quits. Without this
// the window only hid itself, while everything behind it had already stopped.
app.on("before-quit", () => (quitting = true));
let compact = false;
let saved = null;

// Started by the computer at sign-in: stay in the tray (listening) instead of filling the screen.
let startedHidden = process.argv.includes("--hidden");
try {
  startedHidden ||= process.platform === "darwin" && !!app.getLoginItemSettings().wasOpenedAsHidden;
} catch {
  /* not available here */
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** ADA's desktop settings (start with the computer, first run) live next to her data. */
const prefsFile = () => path.join(app.getPath("userData"), "desktop.json");
function prefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), "utf8"));
  } catch {
    return {};
  }
}
function savePrefs(p) {
  try {
    fs.writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), ...p }, null, 2));
  } catch {
    /* not fatal */
  }
}
async function setStartAtLogin(on) {
  savePrefs({ startAtLogin: on });
  const done = await startup.set(on).catch((e) => (log("start with the computer:", e), false));
  // the Store edition: Windows only lets you turn it back on from Settings › Apps › Startup
  if (!done && on && startup.STORE) void shell.openExternal(startup.SETTINGS_PAGE).catch(() => {});
  return startup.isOn();
}

/** Compact: a small ADA floating in the corner, on top of other apps, never taking focus. */
async function setCompact(on) {
  if (!win || on === compact) return;
  compact = on;
  if (on) {
    saved = { full: win.isFullScreen(), bounds: win.getBounds() };
    if (saved.full) {
      await new Promise((r) => {
        win.once("leave-full-screen", r);
        win.setFullScreen(false);
        setTimeout(r, 1200);
      });
    }
    const wa = screen.getPrimaryDisplay().workArea;
    const w = 300,
      h = 380;
    win.setAlwaysOnTop(true, "floating");
    win.setSkipTaskbar(true);
    win.setBounds({ x: wa.x + wa.width - w - 16, y: wa.y + wa.height - h - 16, width: w, height: h });
    win.setFocusable(false);
  } else {
    win.setFocusable(true);
    win.setAlwaysOnTop(false);
    win.setSkipTaskbar(false);
    if (saved) {
      win.setBounds(saved.bounds);
      if (saved.full) win.setFullScreen(true);
    }
    win.show();
    win.focus();
  }
  win.webContents.send("compact", on);
  syncOverlay();
}

/** Before ADA clicks or types in another app: shrink to the corner and hand focus back to that app. */
async function stepAside() {
  if (!win) return;
  // she is already out on the desktop: no need for a second, smaller one in the corner
  if (buddy.isOn() && !compact) {
    if (win.isVisible()) win.hide();
    if (process.platform === "darwin") app.hide();
    syncBuddy();
    return wait(250);
  }
  const wasFront = win.isVisible() && win.isFocused();
  if (!compact) await setCompact(true);
  if (wasFront || win.isFocused()) {
    // hiding lets the system activate the window that was behind ADA; then come back without focus
    win.hide();
    if (process.platform === "darwin") app.hide();
    await wait(250);
    win.showInactive();
  } else if (!win.isVisible()) win.showInactive();
  await wait(200);
}

// ---------------------------------------------------------------- the screen pilot

let overlay = null;
let ada = null;
let serverMod = null;
let orbState = "idle";
let escArmed = false;
let lastEsc = 0;
let disarmTimer = null;
const mac = process.platform === "darwin";

/** The companion layer: a transparent, click-through window over the whole screen. */
function createOverlay() {
  const d = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    ...d.bounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.setAlwaysOnTop(true, "screen-saver");
  if (mac) overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(__dirname, "overlay.html"));
  overlay.once("ready-to-show", () => syncOverlay());
  setTimeout(() => syncOverlay(), 5000);
}

/**
 * The screen layer is for when ADA works in other apps. While her own full window is in front it
 * stays hidden: a see-through layer on top of a full-screen window makes Windows switch the way it
 * draws that window on and off, which shows as flicker on some graphics drivers.
 */
let overlayTimer = null;
function overlayWanted() {
  return !(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && !compact && win.isFocused());
}
function syncOverlay(now = false) {
  clearTimeout(overlayTimer);
  const apply = () => {
    if (!overlay || overlay.isDestroyed()) return;
    const want = now || overlayWanted();
    if (want && !overlay.isVisible()) overlay.showInactive();
    else if (!want && overlay.isVisible()) overlay.hide();
  };
  // focus can bounce during a full-screen change: settle first, unless something is to be drawn now
  if (now) apply();
  else overlayTimer = setTimeout(apply, 350);
}

/** Mouse units (pixels on Windows and Linux, points on a Mac) to the overlay's own coordinates. */
function toOverlay(x, y) {
  const d = screen.getPrimaryDisplay();
  const f = mac ? 1 : d.scaleFactor;
  return [x / f - d.bounds.x, y / f - d.bounds.y];
}

/** Where the pointer is, in mouse units. */
function pointer() {
  const p = screen.getCursorScreenPoint();
  const f = mac ? 1 : screen.getPrimaryDisplay().scaleFactor;
  return { x: Math.round(p.x * f), y: Math.round(p.y * f) };
}

let lastOrb = null;
const overlayRun = (code) => {
  if (overlay && !overlay.isDestroyed()) overlay.webContents.executeJavaScript(code).catch(() => {});
};
/** Caption and drawing colours from ADA's settings. */
function overlayColours() {
  const p = (ada && ada.config.get().hands.pilot) || {};
  return { text: p.overlayText || "#f4ecff", bg: p.overlayBg || "#120822", captions: p.captions !== false };
}

/** Draw marks (mouse units) over the screen, for a while. */
function draw(marks, seconds) {
  const m = marks.map((k) => {
    const [x, y] = toOverlay(k.x, k.y);
    const o = { shape: k.shape, x, y, text: k.text };
    if (typeof k.w === "number") {
      const [x2, y2] = toOverlay(k.x + k.w, k.y + k.h);
      o.w = x2 - x;
      o.h = y2 - y;
    }
    if (typeof k.x2 === "number") [o.x2, o.y2] = toOverlay(k.x2, k.y2);
    return o;
  });
  if (m.length) syncOverlay(true);
  overlayRun(`window.drawMarks && window.drawMarks(${JSON.stringify({ marks: m, seconds, colours: overlayColours() })})`);
}

/** The sign that the camera is on: shown on the screen while ADA's window, with the mirror in it, is away. */
let eyeText = "";
function syncEye() {
  const away = !win || win.isDestroyed() || !win.isVisible() || win.isMinimized() || (!win.isFocused() && !compact);
  overlayRun(`window.setEye && window.setEye(${JSON.stringify(eyeText && away ? eyeText : "")})`);
  tray?.setToolTip(eyeText ? `ADA: ${eyeText}` : "ADA");
}

/** A caption on the screen (ADA's answer or current step) while her own window is out of the way. */
function caption(text, seconds) {
  const c = overlayColours();
  if (!c.captions || !text) return;
  const away = !win || !win.isVisible() || compact || !win.isFocused();
  if (!away) return;
  // she is right there on the desktop: she says it herself, in a bubble
  if (buddy.isOut() && String(text).length <= 170) return buddy.tell("say", String(text));
  overlayRun(`window.showCaption && window.showCaption(${JSON.stringify({ text: String(text).slice(0, 400), seconds: seconds || 8, colours: c })})`);
}

function setOrb(o) {
  // the on-screen dot is for when ADA works on the screen; listening and thinking show in
  // her window and on the buddy, so the dot doesn't sit on the screen all day
  if (o.state === "listening" || o.state === "thinking") o = { ...o, state: "idle" };
  orbState = o.state;
  try {
    buddy.setAda(o.state);
  } catch {
    /* the buddy is optional */
  }
  if (overlay && !overlay.isDestroyed()) {
    const msg = { state: o.state, label: o.label, speed: o.speed };
    if (typeof o.x === "number" && typeof o.y === "number") {
      [msg.x, msg.y] = toOverlay(o.x, o.y);
      lastOrb = [msg.x, msg.y];
    }
    if (o.label && o.state === "working") caption(o.label, 4);
    overlay.webContents.executeJavaScript(`window.setOrb && window.setOrb(${JSON.stringify(msg)})`).catch(() => {});
  }
  // Esc twice stops everything, but only while ADA is busy (so Esc stays yours the rest of the time)
  const busy = ["thinking", "working", "guide", "paused"].includes(o.state);
  clearTimeout(disarmTimer);
  if (busy) armEsc(true);
  else disarmTimer = setTimeout(() => armEsc(false), 2500);
}

function armEsc(on) {
  if (on === escArmed) return;
  escArmed = on;
  if (on)
    globalShortcut.register("Escape", () => {
      const now = Date.now();
      if (now - lastEsc < 1000) {
        lastEsc = 0;
        hand.stop();
        ada?.cortex.stopAll("You pressed Esc twice, so I stopped.");
      } else lastEsc = now;
    });
  else globalShortcut.unregister("Escape");
}

/** The primary screen (or, in private mode, one app's window), without ADA's own windows in the picture. */
/** A tiny thumbnail with ADA's own window and the companion blanked out, to tell if anything else changed. */
async function quickSig() {
  const d = screen.getPrimaryDisplay();
  const W = 160;
  const H = Math.round((W * d.size.height) / d.size.width);
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: W, height: H } });
  const src = sources.find((x) => x.display_id === String(d.id)) || sources[0];
  const img = src.thumbnail;
  const size = img.getSize();
  const bmp = Buffer.from(img.toBitmap());
  const blank = (b) => {
    const fx = size.width / d.bounds.width,
      fy = size.height / d.bounds.height;
    const x0 = Math.max(0, Math.floor((b.x - d.bounds.x) * fx)),
      y0 = Math.max(0, Math.floor((b.y - d.bounds.y) * fy));
    const x1 = Math.min(size.width, Math.ceil((b.x + b.width - d.bounds.x) * fx)),
      y1 = Math.min(size.height, Math.ceil((b.y + b.height - d.bounds.y) * fy));
    for (let y = y0; y < y1; y++) bmp.fill(0, (y * size.width + x0) * 4, (y * size.width + x1) * 4);
  };
  if (win && win.isVisible()) blank(win.getBounds());
  for (const b of buddy.boxes()) blank(b);
  if (lastOrb) blank({ x: d.bounds.x + lastOrb[0] - 60, y: d.bounds.y + lastOrb[1] - 60, width: 420, height: 120 });
  return { png: Buffer.alloc(0), width: size.width, height: size.height, pointW: 0, pointH: 0, sig: bmp };
}

async function captureScreen(o) {
  if (o && o.sigOnly) return quickSig();
  const d = screen.getPrimaryDisplay();
  const px = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
  const hide = [win, overlay, buddy.window()].filter((w) => w && !w.isDestroyed() && w.isVisible());
  for (const w of hide) w.setOpacity(0);
  if (hide.length) await wait(140);
  try {
    let img;
    let windowOnly = false;
    if (o && o.app) {
      // private mode: only the named app's window is ever captured
      const want = String(o.app).toLowerCase();
      const sources = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: px, fetchWindowIcons: false });
      const src = sources.find((x) => x.name.toLowerCase().includes(want) && !/^ADA$/.test(x.name));
      if (!src) throw new Error(`private mode: no open window matches "${o.app}"`);
      img = src.thumbnail;
      windowOnly = true;
    } else {
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: px });
      const src = sources.find((x) => x.display_id === String(d.id)) || sources[0];
      if (!src) throw new Error("no screen to capture (on a Mac, allow Screen Recording for ADA in System Settings › Privacy)");
      img = src.thumbnail;
    }
    const size = img.getSize();
    if (!size.width) throw new Error("the screen capture came back empty (on a Mac, allow Screen Recording for ADA)");
    const small = size.width > 1280 ? img.resize({ width: 1280, quality: "good" }) : img;
    const s = small.getSize();
    return {
      png: img.toPNG(),
      jpeg: small.toJPEG(80),
      width: s.width,
      height: s.height,
      // the mouse works in pixels on Windows and Linux, in points on a Mac
      pointW: mac ? d.size.width : size.width,
      pointH: mac ? d.size.height : size.height,
      sig: img.resize({ width: 48, quality: "good" }).toBitmap(),
      windowOnly,
    };
  } finally {
    for (const w of hide) if (!w.isDestroyed()) w.setOpacity(1);
  }
}

async function crop(png, r, maxW) {
  const img = nativeImage.createFromBuffer(png).crop({ x: r.x, y: r.y, width: r.w, height: r.h });
  const out = img.resize({ width: Math.min(maxW, r.w * 2), quality: "best" });
  const s = out.getSize();
  return { jpeg: out.toJPEG(88), width: s.width, height: s.height };
}

async function startAda() {
  // Troubleshoot reads the end of this log for its report
  process.env.ADA_LOG_FILE = LOG;
  // the Microsoft Store edition asks before downloading the local brain
  if (startup.STORE) process.env.ADA_STORE = "1";
  serverMod = await import(pathToFileURL(path.join(ROOT, "dist", "server", "server.js")).href);
  const { startServer } = serverMod;
  const token = crypto.randomBytes(24).toString("base64url");
  ada = startServer({
    host: "127.0.0.1",
    // the same address as last time when it's free, so what the window keeps there (a downloaded
    // model, for one) is still there; any other free one if not
    port: await freePort(Number(windowPrefs().all()["desktop.port"])),
    dataDir: path.join(app.getPath("userData"), "data"),
    rootDir: ROOT,
    token,
    desktop: { capture: captureScreen, stepAside, pointer, orb: setOrb, crop, draw, idle: () => powerMonitor.getSystemIdleTime() },
  });
  // never wait forever: a blocked port or a stuck start shows an error instead of an invisible ADA
  await new Promise((ok, fail) => {
    if (ada.server.listening) return ok();
    const t = setTimeout(() => fail(new Error("ADA's server took more than 30 seconds to start")), 30_000);
    ada.server.once("listening", () => (clearTimeout(t), ok()));
    ada.server.once("error", (e) => (clearTimeout(t), fail(e)));
  });
  buddyToken = token;
  const port = ada.server.address().port;
  origin = `http://127.0.0.1:${port}`;
  windowPrefs().set("desktop.port", String(port));
  app.on("before-quit", () => ada.shutdown());
  return `${origin}/?token=${token}`;
}

let kept = null;
/** The window's settings, kept in a file between starts (not ADA's desktop settings: those are `prefs`). */
function windowPrefs() {
  return (kept ??= openPrefs(path.join(app.getPath("userData"), "window.json")));
}

/** `want` if nothing else is using it, or 0 (any free one). */
function freePort(want) {
  if (!Number.isInteger(want) || want < 1024 || want > 65535) return Promise.resolve(0);
  return new Promise((ok) => {
    const probe = require("node:net").createServer();
    probe.once("error", () => ok(0));
    probe.listen(want, "127.0.0.1", () => probe.close(() => ok(want)));
  });
}

function createWindow(url) {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.round(width * 0.8),
    height: Math.round(height * 0.85),
    // full screen is switched on once the window is showing: creating it hidden and full screen
    // can leave it invisible on some Windows setups
    fullscreen: false,
    backgroundColor: "#07030d",
    title: "ADA",
    icon: ICON,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  const reveal = (why) => {
    if (startedHidden || !win || win.isDestroyed() || win.isVisible()) return;
    log(`showing the window (${why})`);
    win.show();
    win.focus();
    win.setFullScreen(true);
  };
  win.once("ready-to-show", () => reveal("ready"));
  // the screen layer follows ADA's window, and window changes go in the log (to see any flicker)
  let changes = 0;
  let since = Date.now();
  for (const ev of ["focus", "blur", "show", "hide", "minimize", "restore", "enter-full-screen", "leave-full-screen"]) {
    win.on(ev, () => {
      syncOverlay();
      setTimeout(syncBuddy, ev === "blur" ? 250 : 30);
      setTimeout(syncEye, 260);
      // nobody can see the window: the page switches its camera off until it's back
      if (["show", "hide", "minimize", "restore"].includes(ev)) win?.webContents.send("visible", ev === "show" || ev === "restore");
      if (Date.now() - since > 10_000) (since = Date.now()), (changes = 0);
      if (++changes <= 12) log(`window: ${ev}`);
      else if (changes === 13) log("window: changing a lot (more than 12 times in 10 seconds)");
    });
  }
  // never stay invisible: some graphics drivers never report "ready", so show it anyway
  setTimeout(() => reveal("timeout"), 5000);
  win.webContents.on("did-fail-load", (_e, code, desc, failedUrl) => {
    log(`page failed to load: ${code} ${desc} ${failedUrl}`);
    setTimeout(() => win && !win.isDestroyed() && win.loadURL(url), 1500);
  });
  let reloads = 0;
  win.webContents.on("render-process-gone", (_e, d) => {
    log(`ADA's page stopped: ${d.reason} (exit ${d.exitCode})`);
    if (reloads++ < 3) setTimeout(() => win && !win.isDestroyed() && win.loadURL(url), 1000);
  });
  win.webContents.on("console-message", (e) => {
    if (e.level === "error") log(`[page] ${e.message}`);
  });
  win.loadURL(url);

  // Stay on ADA; anything else opens in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!ours(url)) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  // Closing hides to the tray; ADA keeps listening for the shortcut.
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

function summon(listen) {
  if (!win) return;
  if (compact) void setCompact(false);
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
  if (listen !== false) win.webContents.send("summon");
}

/* ---------------- headset buttons and the desktop buddy ---------------- */

const voice = () => {
  try {
    return ada?.config.get().voice;
  } catch {
    return null;
  }
};
function setVoice(patch) {
  const v = voice();
  if (!v) return;
  ada.config.update({ voice: { ...v, ...patch } });
  syncVoice();
}

const MEDIA_KEYS = { MediaPlayPause: "playpause", MediaNextTrack: "next", MediaPreviousTrack: "previous" };
let remoteOn = false;
let presses = null;
function registerMediaKeys() {
  for (const [accel, key] of Object.entries(MEDIA_KEYS)) {
    if (globalShortcut.isRegistered(accel)) continue;
    if (!globalShortcut.register(accel, () => presses?.press(key))) log(`media key ${accel} is taken by another app`);
  }
}
function unregisterMediaKeys() {
  for (const accel of Object.keys(MEDIA_KEYS)) if (globalShortcut.isRegistered(accel)) globalShortcut.unregister(accel);
}
function onGesture(key, gesture) {
  const settings = voice()?.remote;
  if (!settings || !serverMod) return;
  const action = serverMod.actionFor(settings, key, gesture);
  log(`headset ${key} ${gesture}: ${action}`);
  if (action === "none") return;
  if (action === "media") {
    // hand the press to the music player: let go of the keys for a moment and send it on
    unregisterMediaKeys();
    void serverMod
      .sendMediaKey(serverMod.passThroughKey(key))
      .catch((e) => log("media key pass-through failed:", e))
      .finally(() => setTimeout(() => remoteOn && registerMediaKeys(), 400));
    return;
  }
  if (action === "talk" && win && !win.isVisible() && !buddy.isOn()) void setCompact(true).then(() => win.showInactive());
  win?.webContents.send("remote", action);
}
/**
 * She walks on the desktop, not in front of her own window: while ADA's full window is the one you're
 * looking at, she steps out of sight, and she's back the moment you turn to something else.
 */
function syncBuddy() {
  if (!buddy.isOn()) return;
  let front = !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && !compact;
  if (front && !win.isFocused()) {
    // busy on another screen while ADA fills this one: her window is still in view
    const here = screen.getDisplayMatching(win.getBounds()).id;
    front = win.isFullScreen() && screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id !== here && buddy.display() === here;
  }
  buddy.show(!front);
}
let buddyWas = "";
let buddyToken = "";
function syncVoice() {
  const v = voice();
  if (!v) return;
  // headset buttons: while on, the media keys belong to ADA
  const wantRemote = !!v.remote?.enabled;
  if (wantRemote && serverMod) {
    presses ??= new serverMod.PressCounter(v.remote.gapMs || 380, onGesture);
    if (!remoteOn) registerMediaKeys();
  } else if (remoteOn) unregisterMediaKeys();
  remoteOn = wantRemote && !!serverMod;
  // the desktop buddy
  try {
    // she is new: the first time after this update she steps out onto the desktop by herself, once
    if (!v.buddy?.met) return setVoice({ buddy: { ...(v.buddy ?? {}), enabled: true, met: true } });
    const b = () => voice()?.buddy ?? {};
    // who is on the desktop is who answers: the window is told, so the conversation goes to her too
    const set = (p) => (setVoice({ buddy: { ...b(), ...p } }), buddy.reloadPack(), p.who && win && !win.isDestroyed() && win.webContents.executeJavaScript(`window.adaPresent && window.adaPresent(${JSON.stringify(p.who)}); true`).catch(() => {}));
    if (v.buddy?.enabled && !buddy.isOn() && origin) buddy.create({ url: () => `${origin}/buddy.html?token=${ada.token ?? buddyToken}&who=${b().who || "ada"}`, who: () => b().who || "ada", bag2: () => b().bag2 || "teal", bag2At: () => b().bag2At ?? 0, pack: () => b().pack || "", pet: () => b().pet || "cat", bag: () => b().bag || "violet", bagAt: () => b().bagAt ?? 1, setBag: (p) => set(p), size: () => b().size || 1, roam: () => b().roam ?? 2, setPet: (p) => set({ pet: p }), setPack: (n) => set({ pack: n }), setSize: (n) => set({ size: n }), setRoam: (n) => set({ roam: n }), open: summon, settings: () => (summon(), win?.webContents.send("panel", "look")), hide: () => set({ enabled: false }) });
    else if (v.buddy?.enabled) {
      const now = JSON.stringify(b());
      if (now !== buddyWas) buddy.reloadPack();
    }
    else if (buddy.isOn()) buddy.destroy();
    buddyWas = JSON.stringify(b());
    syncBuddy();
  } catch (e) {
    log("desktop buddy failed:", e);
  }
}

function buildTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.setToolTip("ADA");
  const menu = () =>
    Menu.buildFromTemplate([
      { label: "Show ADA", click: summon },
      { label: "Small, in the corner", type: "checkbox", checked: compact, click: (i) => (i.checked ? (win.isVisible() || win.showInactive(), setCompact(true)) : summon()) },
      { label: "Full screen", type: "checkbox", checked: !!win?.isFullScreen(), click: () => win?.setFullScreen(!win.isFullScreen()) },
      { label: "Start with my computer", type: "checkbox", checked: startup.isOn(), click: (i) => void setStartAtLogin(i.checked) },
      { label: "ADA and Mint on the desktop", type: "checkbox", checked: !!voice()?.buddy?.enabled, click: (i) => setVoice({ buddy: { ...(voice()?.buddy ?? {}), enabled: i.checked } }) },
      { label: "Headset buttons", type: "checkbox", checked: !!voice()?.remote?.enabled, click: (i) => setVoice({ remote: { ...(voice()?.remote ?? {}), enabled: i.checked } }) },
      ...(eyeText ? [{ label: "Turn the camera off", click: () => win?.webContents.send("hand", "camera-off") }] : []),
      { type: "separator" },
      { label: `Show ADA: ${SHORTCUT.replace("CommandOrControl", mac ? "Cmd" : "Ctrl")}`, enabled: false },
      { label: `Talk: ${TALK.replace("Control", "Ctrl").replace("Alt", mac ? "Option" : "Alt")}`, enabled: false },
      { label: `Dictate: ${DICTATE.replace("Control", "Ctrl").replace("Alt", mac ? "Option" : "Alt")}`, enabled: false },
      { label: "Stop: press Esc twice while ADA works", enabled: false },
      { label: "Quit ADA", click: () => ((quitting = true), app.quit()) },
    ]);
  tray.setContextMenu(menu());
  tray.on("click", summon);
  tray.on("right-click", () => tray.setContextMenu(menu()));
}

app.on("second-instance", () => {
  log("opened again: showing ADA");
  summon();
});
app.on("child-process-gone", (_e, d) => log(`helper process stopped: ${d.type} ${d.reason} (exit ${d.exitCode})`));

app.whenReady().then(async () => {
  // Microphone and camera only for ADA's own page.
  // and the camera only once its explanation was shown and it was turned on there
  const cameraAgreed = () => {
    try {
      return JSON.parse(windowPrefs().all().camera || "{}").agreed === true;
    } catch {
      return false;
    }
  };
  // Meeting notes: the computer's sound, for the few seconds after ADA's page asked to start them and
  // never otherwise. A picture of the screen has to come with it; the page drops it at once.
  let soundUntil = 0;
  const soundAsked = () => Date.now() < soundUntil;
  ipcMain.handle("meeting-sound", async (e) => {
    if (!ours(e.sender.getURL())) return false;
    // Windows, and macOS 14.2 or later
    const [major, minor] = process.getSystemVersion().split(".").map(Number);
    if (process.platform !== "win32" && !(process.platform === "darwin" && (major > 14 || (major === 14 && minor >= 2)))) return false;
    soundUntil = Date.now() + 15_000;
    // asked for by voice there is no click for the browser part to go by, so it's started from here
    return e.sender.executeJavaScript("window.__adaSound?.()", true).then((ok) => ok === true, (err) => (log("meeting notes: no computer sound:", err), false));
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const page = request.frame?.url ?? "";
    const refuse = () => {
      try {
        callback({});
      } catch {
        /* that is how a refusal reaches the page */
      }
    };
    if (!ours(page) || !soundAsked()) return refuse();
    soundUntil = 0;
    const [first] = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }).catch(() => []);
    log(`meeting notes: the computer's sound ${first ? "on" : "not available"}`);
    if (first) callback({ video: first, audio: "loopback" });
    else refuse();
  });
  session.defaultSession.setPermissionRequestHandler(async (wc, permission, cb, details) => {
    if (permission === "display-capture") return cb(ours(wc.getURL()) && soundAsked());
    let ok = ours(wc.getURL()) && ["media", "fullscreen", "clipboard-sanitized-write"].includes(permission);
    if (ok && permission === "media" && details?.mediaTypes?.includes("video")) {
      ok = cameraAgreed();
      if (ok && process.platform === "darwin") ok = await systemPreferences.askForMediaAccess("camera").catch(() => false);
      log(`camera: ${ok ? "allowed" : "not allowed"}`);
    }
    cb(ok);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => ours(requestingOrigin) && ["media", "fullscreen"].includes(permission) && (details?.mediaType !== "video" || cameraAgreed()));

  ipcMain.handle("fullscreen", () => {
    if (win) win.setFullScreen(!win.isFullScreen());
    return win?.isFullScreen();
  });
  ipcMain.handle("hide", () => win?.hide());
  ipcMain.handle("compact", (_e, on) => setCompact(!!on));
  ipcMain.handle("step-aside", () => stepAside());
  // the page tells the companion when ADA is listening or thinking
  ipcMain.handle("orb", (_e, state) => {
    if (["idle", "listening", "thinking", "done", "error"].includes(state)) setOrb({ state });
  });
  ipcMain.on("prefs-load", (e) => {
    e.returnValue = windowPrefs().all();
  });
  ipcMain.on("prefs-set", (_e, k, v) => void windowPrefs().set(k, v));
  app.on("before-quit", () => windowPrefs().flush());
  ipcMain.handle("stop-all", () => ada?.cortex.stopAll("Stopped."));
  // while ADA listens hands-free the computer stays awake; from across the room the screen stays on too
  let awake = { id: -1, kind: "" };
  ipcMain.handle("keep-awake", (_e, on, screenOn) => {
    const kind = on ? (screenOn ? "prevent-display-sleep" : "prevent-app-suspension") : "";
    if (kind === awake.kind) return;
    if (awake.id >= 0 && powerSaveBlocker.isStarted(awake.id)) powerSaveBlocker.stop(awake.id);
    awake = { id: kind ? powerSaveBlocker.start(kind) : -1, kind };
  });
  // ADA's answer, shown on the screen when her window is out of the way
  ipcMain.handle("caption", (_e, text) => caption(String(text || ""), 9));
  // first-run setup: start with the computer, and the Mac privacy pages ADA needs
  ipcMain.handle("login-item", async (_e, on) => {
    if (typeof on === "boolean") return setStartAtLogin(on);
    await startup.refresh();
    return startup.isOn();
  });
  // which build this is: the Microsoft Store edition sets up the local brain only after the setup step explains it
  ipcMain.handle("edition", () => ({ store: startup.STORE }));
  ipcMain.handle("privacy", (_e, kind) => {
    const pages = {
      win32: { microphone: "ms-settings:privacy-microphone", screen: "ms-settings:privacy-graphicsCaptureProgrammatic" },
      darwin: {
        microphone: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
        screen: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
      },
    }[process.platform];
    const page = pages && pages[String(kind)];
    if (page) void shell.openExternal(page).catch(() => {});
    return !!page;
  });
  ipcMain.handle("is-trusted", () => {
    if (process.platform !== "darwin") return { accessibility: true, screen: true };
    return { accessibility: systemPreferences.isTrustedAccessibilityClient(false), screen: systemPreferences.getMediaAccessStatus("screen") === "granted" };
  });
  // the microphone is blocked by the system: open the right privacy page (once per run)
  let micShown = false;
  ipcMain.handle("mic-settings", () => {
    if (micShown) return;
    micShown = true;
    const page = process.platform === "win32" ? "ms-settings:privacy-microphone" : process.platform === "darwin" ? "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone" : "";
    if (page) void shell.openExternal(page).catch(() => {});
  });
  // her name was heard while she was tucked away: appear in the corner, without taking focus
  // something of hers was asked for ("open your settings"): the full window comes to the front
  ipcMain.handle("present", () => summon(false));
  ipcMain.handle("buddy-out", () => buddy.isOut());
  ipcMain.handle("wake", () => {
    if (win && !win.isVisible()) {
      // she is out on the desktop: she looks up, and no second ADA appears
      if (buddy.isOn()) return buddy.tell("ada", "listening");
      void setCompact(true).then(() => win.showInactive());
    }
  });

  // something to see while the window is put away: a card to answer comes up small in the corner and goes
  // again afterwards; the globe, a camera, an exercise or the help numbers open the whole window
  let forCard = false;
  ipcMain.handle("attend", (e, what) => {
    if (!win || e.sender !== win.webContents) return;
    if (what === "show") return win.isVisible() && !compact ? undefined : summon(false);
    if (what === "card") {
      if (win.isVisible()) return;
      forCard = true;
      return void setCompact(true).then(() => win.showInactive());
    }
    if (what === "done" && forCard) {
      forCard = false;
      if (compact) win.hide();
    }
  });

  // Always there: on first run ADA starts with the computer (switch it off in the tray menu).
  // (the Store edition's startup task is already on from its manifest)
  if (startup.STORE) {
    if (prefs().startAtLogin === undefined) savePrefs({ startAtLogin: true });
    void startup.refresh().then((s) => log(`Microsoft Store edition; start with the computer: ${s}`));
  } else if (prefs().startAtLogin === undefined && app.isPackaged) void setStartAtLogin(true);

  let url;
  try {
    log("starting ADA's server");
    url = await startAda();
    log(`server ready at ${origin}`);
  } catch (e) {
    log("ADA's server could not start:", e);
    dialog.showErrorBox("ADA couldn't start", `${e && e.message ? e.message : e}\n\nThe details are in ${LOG}. Please send that file so it can be fixed.`);
    quitting = true;
    app.quit();
    return;
  }
  createWindow(url);
  // the rest is extras: a failure here must not keep ADA's window away
  try {
    buildTray();
  } catch (e) {
    log("tray failed:", e);
  }
  if (!globalShortcut.register(SHORTCUT, summon)) log(`shortcut ${SHORTCUT} is taken by another app`);
  try {
    createOverlay();
  } catch (e) {
    log("companion overlay failed:", e);
  }
  // headset buttons and the desktop buddy follow Settings (checked every few seconds)
  buddy.wire();
  // your hand as the mouse, and the sign that the camera is on
  const mine = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents;
  hand.wire({
    mine,
    make: () => new serverMod.Pointer(),
    keys: (does) => serverMod.swipeKeys(does, process.platform),
    ring: (o) => overlayRun(`window.setHand && window.setHand(${JSON.stringify(o)})`),
    tell: (why) => win && !win.isDestroyed() && win.webContents.send("hand", why),
  });
  ipcMain.on("eye", (e, text) => mine(e) && ((eyeText = String(text || "").slice(0, 60)), syncEye()));
  app.on("before-quit", () => hand.quit());
  // what the ADA in the window says and does, the one on the desktop does too
  ipcMain.on("buddy-tell", (e, what, v) => win && e.sender === win.webContents && ["ada", "talk", "do", "do-ada", "do-mint", "mood", "say", "look", "nudge", "nudge-over", "give", "sees", "outfit"].includes(what) && buddy.tell(what, v));
  syncVoice();
  setInterval(syncVoice, 3000).unref?.();

  // Push to talk: ADA listens for one request without coming to the front
  const talkOk = globalShortcut.register(TALK, () => {
    // the one on the desktop shows she is listening; without her, the small window in the corner does
    if (win && !win.isVisible() && !buddy.isOn()) void setCompact(true).then(() => win.showInactive());
    win?.webContents.send("talk");
  });
  if (!talkOk) log(`shortcut ${TALK} is taken by another app`);
  if (!globalShortcut.register(DICTATE, () => win?.webContents.send("dictate"))) log(`shortcut ${DICTATE} is taken by another app`);

  // macOS asks once for the microphone; without this the page just gets "not allowed"
  if (process.platform === "darwin" && !process.env.ADA_SMOKE) {
    try {
      if (systemPreferences.getMediaAccessStatus("microphone") !== "granted") void systemPreferences.askForMediaAccess("microphone");
    } catch (e) {
      log("microphone access check failed:", e);
    }
  }

  // CI smoke test: ADA_SMOKE=<png path> captures the window after boot, checks the built-in
  // speech end to end (ADA speaks a sentence and hears it back), and quits.
  if (process.env.ADA_SMOKE) {
    setTimeout(async () => {
      const img = await win.webContents.capturePage();
      require("node:fs").writeFileSync(process.env.ADA_SMOKE, img.toPNG());
      try {
        const r = await Promise.race([
          win.webContents.executeJavaScript("window.__adaSelfTest ? window.__adaSelfTest() : { ok: false, stage: 'missing' }"),
          new Promise((ok) => setTimeout(() => ok({ ok: false, stage: "timeout" }), 300000)),
        ]);
        log(`speech self-test ${r && r.ok ? "ok" : "FAILED"}: ${JSON.stringify(r)}`);
      } catch (e) {
        log("speech self-test FAILED:", e);
      }
      // the voice check: a recording ("Ada, what time is it?") becomes the microphone, and goes through
      // ADA's own capture, speech detection, recogniser and wake word, hands-free. (Chromium's
      // play-a-file-as-the-microphone switch doesn't reach Electron's audio process: that gave silence.)
      if (process.env.ADA_SMOKE_AUDIO) {
        const wav = require("node:fs").readFileSync(process.env.ADA_SMOKE_AUDIO).toString("base64");
        await win.webContents
          .executeJavaScript(
            `(async () => {
              const bytes = Uint8Array.from(atob(${JSON.stringify(wav)}), (c) => c.charCodeAt(0)).buffer;
              const ctx = new AudioContext();
              const buf = await ctx.decodeAudioData(bytes);
              const dest = ctx.createMediaStreamDestination();
              const play = () => { if (window.__adaSmokeStop) return; const s = ctx.createBufferSource(); s.buffer = buf; s.connect(dest); s.onended = () => setTimeout(play, 400); s.start(); };
              window.__adaSmokePlay = play;
              play();
              // a fresh copy each time, like a real microphone: stopping one doesn't end the next
              navigator.mediaDevices.getUserMedia = async () => dest.stream.clone();
              const l = window.ada.listener;
              l.stop();
              l.handsFree = true;
              // off and on once more, like pressing the microphone button: the earlier session must really end
              await l.start(false);
              await new Promise((r) => setTimeout(r, 500));
              l.stop();
              await l.start(false);
              return true;
            })()`,
          )
          .catch((e) => log("voice check: couldn't set up the recording:", e));
        let heard = [];
        for (let i = 0; i < 120; i++) {
          heard = await win.webContents.executeJavaScript("JSON.stringify(window.__adaHeard || [])").then(JSON.parse).catch(() => []);
          if (heard.some((x) => x.sent && /time/i.test(x.sent))) break;
          await new Promise((ok) => setTimeout(ok, 1000));
        }
        const hit = heard.find((x) => x.sent && /time/i.test(x.sent));
        const state = await win.webContents.executeJavaScript("JSON.stringify({ live: window.ada?.listener?.isLive, handsFree: window.ada?.listener?.handsFree, level: window.ada?.listener?.lastLevel })").catch(() => "{}");
        log(hit ? `voice command ok: heard "${hit.text}", sent "${hit.sent}"` : `voice command FAILED: heard ${JSON.stringify(heard)} ${state}`);
        // the recording stops repeating: the next checks have the computer to themselves
        await win.webContents.executeJavaScript("window.__adaSmokeStop = true; window.ada?.listener?.stop(); true").catch(() => {});
      }
      // the hands check: numbering the window in front (UI Automation / Accessibility) and reading the screen (OCR)
      // on Windows, a real Notepad window in front, so there are menus and a text box to number
      let notepad = null;
      if (process.platform === "win32") {
        try {
          // a plain window with ordinary buttons, a text box and a check box: the same on every Windows
          const form = [
            "Add-Type -AssemblyName System.Windows.Forms",
            "$f = New-Object System.Windows.Forms.Form; $f.Text = 'ADA numbers check'; $f.Width = 520; $f.Height = 320; $f.StartPosition = 'CenterScreen'; $f.TopMost = $true",
            "foreach ($i in 0..2) { $b = New-Object System.Windows.Forms.Button; $b.Text = 'Button ' + ($i + 1); $b.Left = 20 + $i * 150; $b.Top = 20; $b.Width = 130; $f.Controls.Add($b) }",
            "$t = New-Object System.Windows.Forms.TextBox; $t.Left = 20; $t.Top = 80; $t.Width = 420; $f.Controls.Add($t)",
            "$c = New-Object System.Windows.Forms.CheckBox; $c.Text = 'Remember'; $c.Left = 20; $c.Top = 130; $f.Controls.Add($c)",
            "$f.Add_Shown({ $f.Activate() }); [void]$f.ShowDialog()",
          ].join("\n");
          notepad = require("node:child_process").spawn("powershell.exe", ["-NoProfile", "-STA", "-EncodedCommand", Buffer.from(form, "utf16le").toString("base64")], { stdio: "ignore" });
          await new Promise((ok) => setTimeout(ok, 6000));
          log("numbers setup:", await serverMod.focusWindowFor("ADA numbers check").catch((e) => `couldn't bring the test window forward: ${e.message}`));
          await new Promise((ok) => setTimeout(ok, 800));
        } catch (e) {
          log("numbers setup: couldn't open Notepad:", e && e.message ? e.message : e);
        }
      }
      try {
        const check = () => Promise.race([serverMod.handsCheck(), new Promise((_, no) => setTimeout(() => no(new Error("timed out")), 90000))]);
        let r = await check();
        // a CI screen can be blank for a moment (no window in front, nothing to read): bring the test window back and look again
        for (let i = 0; i < 2 && process.platform === "win32" && r.targets < 2; i++) {
          log(`numbers setup: nothing yet (${r.targets} things, ${r.words} words, window '${r.window || ""}'), looking again`);
          await new Promise((ok) => setTimeout(ok, 5000));
          await serverMod.focusWindowFor("ADA numbers check").catch(() => {});
          await new Promise((ok) => setTimeout(ok, 1500));
          r = await check();
        }
        const detail = `${r.targets} things to number (from the ${r.from}), ${r.words === null ? "no screen reader" : `${r.words} words read`}${r.window ? `; window in front: ${r.window}` : ""}`;
        // a CI machine has no interactive session, so UI Automation sees only plain panes there and the
        // numbers come from the words on the screen; a real desktop gives the controls themselves
        const bad = process.platform === "win32" && (r.targets < 2 || /native sees failed/.test(r.window || ""));
        log(bad ? `hands check FAILED: ${detail}` : `hands check ok: ${detail}`);
      } catch (e) {
        log("hands check FAILED:", e && e.message ? e.message : e);
      }
      try {
        if (notepad) notepad.kill();
      } catch {
        /* already gone */
      }
      if (process.env.ADA_SMOKE_MORE) await smokeMore(process.env.ADA_SMOKE_MORE).catch((e) => log("more checks FAILED:", e && e.message ? e.message : e));
      quitting = true;
      app.quit();
    }, Number(process.env.ADA_SMOKE_MS || 9000));
  }
});

/** The rest of the start-up check: her mind wakes, the strong recogniser hears the recording, and she is on the desktop. */
async function smokeMore(picture) {
  const js = (code) => win.webContents.executeJavaScript(code);
  const ask = (p, method = "GET") => js(`fetch("/api/${p}", { method: "${method}", headers: { "content-type": "application/json" }, ${method === "GET" ? "" : 'body: "{}"'} }).then((r) => r.json())`);
  const until = async (f, seconds) => {
    for (let i = 0; i < seconds; i++) {
      const v = await f().catch(() => null);
      if (v) return v;
      await wait(1000);
    }
    return null;
  };
  const m = await until(async () => ((await ask("mind")).state === "ready" ? true : null), 60);
  log(m ? "mind check ok: she finds things by what they mean" : `mind check FAILED: ${JSON.stringify(await ask("mind").catch(() => null)).slice(0, 300)}`);

  // the desktop: her window goes away, and she and the cat come out
  win.hide();
  const out = await until(async () => (buddy.isOut() && buddy.boxes().length ? buddy.boxes() : null), 40);
  await wait(2500);
  // a word about water, given by her in person: that is also what the picture shows
  const tell = (body) => js(`fetch("/api/breaks", { method: "POST", headers: { "content-type": "application/json" }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  await tell({ action: "now", kinds: ["water"] }).catch(() => null);
  await wait(3200);
  const d = screen.getPrimaryDisplay(), [shot] = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: d.size.width, height: d.size.height } });
  if (shot) require("node:fs").writeFileSync(picture, shot.thumbnail.toPNG());
  log(out ? `desktop check ok: ${JSON.stringify(out)}` : "desktop check FAILED: she didn't come out");
  const asks = await buddy.window()?.webContents.executeJavaScript(`(() => { const b = document.querySelector(".duo-say.asks .duo-ask button"); if (!b) return ""; const t = b.textContent; b.click(); return t; })()`).catch(() => "");
  const had = await until(async () => ((await ask("breaks")).done.water ? true : null), 8);
  log(asks && had ? `reminder check ok: "${asks}" was pressed and counted` : `reminder check FAILED: ${JSON.stringify({ asks, had })}`);

  // the mouse worked by hand: the helper starts, and the pointer goes where it's told
  // a busy machine can take long to start the helper the first time: it gets a second go
  await hand.check().catch(() => hand.check()).catch(() => hand.check()).then((r) => (r.off.every((d) => d <= 2) ? r : hand.check())).then((r) => log(r.off.every((d) => d <= 2) ? `pointer check ok: ${JSON.stringify(r)}` : `pointer check FAILED: ${JSON.stringify(r)}`), (e) => log(`pointer check FAILED: ${e && e.message ? e.message : e}`));

  // what is in a picture: a mug, drawn on a plain table
  const saw = await js(`(async () => {
    const pic = new Image(); pic.src = "/ada/things.webp"; await pic.decode();
    const c = document.createElement("canvas"); c.width = c.height = 480; const g = c.getContext("2d");
    g.fillStyle = "#d9cbb8"; g.fillRect(0, 0, 480, 480); g.fillStyle = "#b99a78"; g.fillRect(0, 330, 480, 150);
    const [x, y, w, h] = window.__adaThings.mug; g.drawImage(pic, x, y, w, h, 240 - w * 1.4, 390 - h * 2.8, w * 2.8, h * 2.8);
    const s = await window.__adaEyes.see(await createImageBitmap(c));
    return JSON.stringify(s);
  })()`).catch((e) => `error: ${e && e.message ? e.message : e}`);
  log(/mug|cup/i.test(saw) ? `eyes check ok: ${String(saw).slice(0, 200)}` : `eyes check FAILED: ${String(saw).slice(0, 400)}`);

  // the strong recogniser is a large download: when it can't be had, that is no fault of the app
  const e = await until(async () => { const s = await ask("ears"); return ["ready", "failed", "unsupported"].includes(s.state) ? s : null; }, 240);
  if (!e || e.state !== "ready") return log(`strong hearing: not checked (${JSON.stringify(e)})`);
  await js("window.__adaHeard.length = 0; window.__adaSmokeStop = false; window.__adaSmokePlay && window.__adaSmokePlay(); window.ada.listener.handsFree = true; window.ada.listener.start(false).then(() => true)");
  let hit = await until(async () => (await js("JSON.stringify(window.__adaHeard || [])").then(JSON.parse)).find((x) => /time/i.test(x.text)), 60);
  if (!hit) {
    // once more: on a busy machine the first sentence can be over before she is listening
    await js("window.__adaHeard.length = 0; window.__adaSmokePlay && window.__adaSmokePlay(); true").catch(() => {});
    hit = await until(async () => (await js("JSON.stringify(window.__adaHeard || [])").then(JSON.parse)).find((x) => /time/i.test(x.text)), 60);
  }
  log(hit ? `strong hearing ok: heard "${hit.text}" (${hit.model || "?"}, ${hit.hearMs || "?"} ms)` : "strong hearing FAILED: it heard nothing it should");
  await js("window.__adaSmokeStop = true; window.ada.listener.stop(); true").catch(() => {});
}

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && quitting) app.quit();
});
app.on("activate", summon);
