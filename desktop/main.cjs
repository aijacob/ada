// ADA desktop: runs ADA's server inside the app and shows it full screen.
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, session, nativeImage, screen, desktopCapturer } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const ROOT = app.isPackaged ? path.join(process.resourcesPath, "ada") : path.resolve(__dirname, "..");
const ICON = path.join(__dirname, "build", "icon.png");
const SHORTCUT = "CommandOrControl+Shift+Space";

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("enable-features", "Vulkan,WebGPU");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let tray = null;
let origin = "";
let quitting = false;
let compact = false;
let saved = null;

// Started by the computer at sign-in: stay in the tray (listening) instead of filling the screen.
const startedHidden = process.argv.includes("--hidden") || app.getLoginItemSettings().wasOpenedAsHidden;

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
function setStartAtLogin(on) {
  app.setLoginItemSettings({ openAtLogin: on, openAsHidden: true, args: ["--hidden"] });
  savePrefs({ startAtLogin: on });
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
}

/** Before ADA clicks or types in another app: shrink to the corner and hand focus back to that app. */
async function stepAside() {
  if (!win) return;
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

/** The primary screen, without ADA's own window in the picture. */
async function captureScreen() {
  const d = screen.getPrimaryDisplay();
  const px = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
  const visible = win && win.isVisible();
  if (visible) {
    win.setOpacity(0);
    await wait(140);
  }
  try {
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: px });
    const src = sources.find((x) => x.display_id === String(d.id)) || sources[0];
    if (!src) throw new Error("no screen to capture (on a Mac, allow Screen Recording for ADA in System Settings › Privacy)");
    const img = src.thumbnail;
    const size = img.getSize();
    if (!size.width) throw new Error("the screen capture came back empty (on a Mac, allow Screen Recording for ADA)");
    const small = size.width > 1280 ? img.resize({ width: 1280, quality: "good" }) : img;
    const s = small.getSize();
    // the mouse works in pixels on Windows and Linux, in points on a Mac
    const mac = process.platform === "darwin";
    return {
      png: img.toPNG(),
      jpeg: small.toJPEG(80),
      width: s.width,
      height: s.height,
      pointW: mac ? d.size.width : size.width,
      pointH: mac ? d.size.height : size.height,
    };
  } finally {
    if (visible) win.setOpacity(1);
  }
}

async function startAda() {
  const { startServer } = await import(pathToFileURL(path.join(ROOT, "dist", "server", "server.js")).href);
  const token = crypto.randomBytes(24).toString("base64url");
  const ada = startServer({
    host: "127.0.0.1",
    port: 0,
    dataDir: path.join(app.getPath("userData"), "data"),
    rootDir: ROOT,
    token,
    desktop: { capture: captureScreen, stepAside },
  });
  await new Promise((r) => ada.server.once("listening", r));
  const port = ada.server.address().port;
  origin = `http://127.0.0.1:${port}`;
  app.on("before-quit", () => ada.shutdown());
  return `${origin}/?token=${token}`;
}

function createWindow(url) {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.round(width * 0.8),
    height: Math.round(height * 0.85),
    fullscreen: true,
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
  win.once("ready-to-show", () => {
    if (!startedHidden) win.show();
  });
  win.loadURL(url);

  // Stay on ADA; anything else opens in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(origin)) {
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

function summon() {
  if (!win) return;
  if (compact) void setCompact(false);
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
  win.webContents.send("summon");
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
      { label: "Start with my computer", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => setStartAtLogin(i.checked) },
      { type: "separator" },
      { label: `Shortcut: ${SHORTCUT.replace("CommandOrControl", process.platform === "darwin" ? "Cmd" : "Ctrl")}`, enabled: false },
      { label: "Quit ADA", click: () => ((quitting = true), app.quit()) },
    ]);
  tray.setContextMenu(menu());
  tray.on("click", summon);
  tray.on("right-click", () => tray.setContextMenu(menu()));
}

app.on("second-instance", summon);

app.whenReady().then(async () => {
  // Microphone and camera only for ADA's own page.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    const ok = wc.getURL().startsWith(origin) && ["media", "fullscreen", "clipboard-sanitized-write"].includes(permission);
    cb(ok);
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin) => requestingOrigin.startsWith(origin) && ["media", "fullscreen"].includes(permission));

  ipcMain.handle("fullscreen", () => {
    if (win) win.setFullScreen(!win.isFullScreen());
    return win?.isFullScreen();
  });
  ipcMain.handle("hide", () => win?.hide());
  ipcMain.handle("compact", (_e, on) => setCompact(!!on));
  ipcMain.handle("step-aside", () => stepAside());
  // her name was heard while she was tucked away: appear in the corner, without taking focus
  ipcMain.handle("wake", () => {
    if (win && !win.isVisible()) {
      void setCompact(true).then(() => win.showInactive());
    }
  });

  // Always there: on first run ADA starts with the computer (switch it off in the tray menu).
  if (prefs().startAtLogin === undefined && app.isPackaged) setStartAtLogin(true);

  const url = await startAda();
  createWindow(url);
  buildTray();
  globalShortcut.register(SHORTCUT, summon);

  // CI smoke test: ADA_SMOKE=<png path> captures the window after boot and quits.
  if (process.env.ADA_SMOKE) {
    setTimeout(async () => {
      const img = await win.webContents.capturePage();
      require("node:fs").writeFileSync(process.env.ADA_SMOKE, img.toPNG());
      quitting = true;
      app.quit();
    }, Number(process.env.ADA_SMOKE_MS || 9000));
  }
});

app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && quitting) app.quit();
});
app.on("activate", summon);
