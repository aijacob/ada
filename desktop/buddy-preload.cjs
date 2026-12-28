// The only bridge between the desktop ADA's window and the app: what she is told in, where the mouse may go out.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("buddy", {
  on: (fn) => ipcRenderer.on("buddy", (_e, what, v) => fn(String(what), v)),
  ready: () => ipcRenderer.send("buddy-ready"),
  solid: (on) => ipcRenderer.send("buddy-solid", !!on),
  room: (big) => ipcRenderer.send("buddy-room", !!big),
  drag: (phase) => ipcRenderer.send("buddy-drag", phase === "start" ? "start" : "end"),
  open: () => ipcRenderer.send("buddy-open"),
  menu: () => ipcRenderer.send("buddy-menu"),
});
