// ADA desktop: runs ADA's server inside the app and shows it full screen.
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, session, nativeImage, screen } = require("electron");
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

async function startAda() {
  const { startServer } = await import(pathToFileURL(path.join(ROOT, "dist", "server", "server.js")).href);
  const token = crypto.randomBytes(24).toString("base64url");
  const ada = startServer({ host: "127.0.0.1", port: 0, dataDir: path.join(app.getPath("userData"), "data"), rootDir: ROOT, token });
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
  win.once("ready-to-show", () => win.show());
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
      { label: "Full screen", type: "checkbox", checked: !!win?.isFullScreen(), click: () => win?.setFullScreen(!win.isFullScreen()) },
      { label: "Start with my computer", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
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
