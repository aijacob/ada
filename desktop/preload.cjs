// The only bridge between ADA's page and the desktop: full screen, hide, compact, and the summon shortcut.
const { contextBridge, ipcRenderer } = require("electron");

// settings of the window, read once before the page starts and saved as they change
const prefs = ipcRenderer.sendSync("prefs-load") || {};

contextBridge.exposeInMainWorld("adaDesktop", {
  prefs: {
    get: (k) => (Object.prototype.hasOwnProperty.call(prefs, k) ? prefs[k] : null),
    set: (k, v) => {
      prefs[String(k)] = String(v);
      ipcRenderer.send("prefs-set", String(k), String(v));
    },
  },
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke("fullscreen"),
  hide: () => ipcRenderer.invoke("hide"),
  buddyOut: () => ipcRenderer.invoke("buddy-out"),
  present: () => ipcRenderer.invoke("present"),
  compact: (on) => ipcRenderer.invoke("compact", !!on),
  stepAside: () => ipcRenderer.invoke("step-aside"),
  wake: () => ipcRenderer.invoke("wake"),
  attend: (what) => ipcRenderer.invoke("attend", String(what)),
  orb: (state) => ipcRenderer.invoke("orb", String(state)),
  stopAll: () => ipcRenderer.invoke("stop-all"),
  keepAwake: (on, screen) => ipcRenderer.invoke("keep-awake", !!on, !!screen),
  caption: (text) => ipcRenderer.invoke("caption", String(text || "").slice(0, 400)),
  meetingSound: () => ipcRenderer.invoke("meeting-sound"),
  micSettings: () => ipcRenderer.invoke("mic-settings"),
  loginItem: (on) => ipcRenderer.invoke("login-item", typeof on === "boolean" ? on : undefined),
  edition: () => ipcRenderer.invoke("edition"),
  privacy: (kind) => ipcRenderer.invoke("privacy", String(kind)),
  isTrusted: () => ipcRenderer.invoke("is-trusted"),
  // the ADA on the desktop says and does what the one in the window does
  mouth: (track) => ipcRenderer.send("buddy-tell", "talk", track),
  buddy: (what, v) => ipcRenderer.send("buddy-tell", String(what), v),
  // your hand as the mouse (desktop/hand.cjs), and the sign that the camera is on
  hand: {
    open: () => ipcRenderer.invoke("hand-open"),
    begin: () => ipcRenderer.invoke("hand-begin"),
    send: (m) => ipcRenderer.send("hand", m),
    close: () => ipcRenderer.send("hand-close"),
    on: (fn) => {
      ipcRenderer.removeAllListeners("hand");
      ipcRenderer.on("hand", (_e, why) => fn(String(why)));
    },
  },
  eye: (text) => ipcRenderer.send("eye", String(text || "")),
  onPanel: (fn) => {
    ipcRenderer.removeAllListeners("panel");
    ipcRenderer.on("panel", (_e, name) => fn(String(name)));
  },
  onTalk: (fn) => {
    ipcRenderer.removeAllListeners("talk");
    ipcRenderer.on("talk", () => fn());
  },
  onDictate: (fn) => {
    ipcRenderer.removeAllListeners("dictate");
    ipcRenderer.on("dictate", () => fn());
  },
  onRemote: (fn) => {
    ipcRenderer.removeAllListeners("remote");
    ipcRenderer.on("remote", (_e, action) => fn(String(action)));
  },
  onCompact: (fn) => {
    ipcRenderer.removeAllListeners("compact");
    ipcRenderer.on("compact", (_e, on) => fn(!!on));
  },
  onVisible: (fn) => {
    ipcRenderer.removeAllListeners("visible");
    ipcRenderer.on("visible", (_e, on) => fn(!!on));
  },
  onSummon: (fn) => {
    ipcRenderer.removeAllListeners("summon");
    ipcRenderer.on("summon", () => fn());
  },
});
