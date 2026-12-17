// The buddy window's only bridge: its state in, drag / open / menu out.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("buddy", {
  onState: (fn) => ipcRenderer.on("buddy", (_e, s) => fn(s)),
  onPack: (fn) => ipcRenderer.on("buddy-pack", (_e, p) => fn(p)),
  onPet: (fn) => ipcRenderer.on("buddy-pet", (_e, p) => fn(String(p || ""))),
  drag: (phase) => ipcRenderer.send("buddy-drag", phase === "start" ? "start" : "end"),
  open: () => ipcRenderer.send("buddy-open"),
  menu: () => ipcRenderer.send("buddy-menu"),
});
