// The only bridge between ADA's page and the desktop: full screen, hide, and the summon shortcut.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("adaDesktop", {
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke("fullscreen"),
  hide: () => ipcRenderer.invoke("hide"),
  onSummon: (fn) => {
    ipcRenderer.removeAllListeners("summon");
    ipcRenderer.on("summon", () => fn());
  },
});
