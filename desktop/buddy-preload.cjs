// The only bridge between the desktop ADA's window and the app: what she is told in, where the mouse may go out.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("buddy", {
  on: (fn) => ipcRenderer.on("buddy", (_e, what, v) => fn(String(what), v)),
  ready: () => ipcRenderer.send("buddy-ready"),
  solid: (on) => ipcRenderer.send("buddy-solid", !!on),
  room: (big) => ipcRenderer.send("buddy-room", !!big),
  drag: (phase) => ipcRenderer.send("buddy-drag", phase === "start" ? "start" : "end"),
  at: (boxes) => ipcRenderer.send("buddy-at", (Array.isArray(boxes) ? boxes : []).slice(0, 8).map((b) => ({ x: Number(b.x) || 0, y: Number(b.y) || 0, w: Number(b.w) || 0, h: Number(b.h) || 0 }))),
  bag: (at, whose) => ipcRenderer.send("buddy-bag", Math.min(1, Math.max(0, Number(at) || 0)), whose === "mint" ? "mint" : "ada"),
  size: (v) => ipcRenderer.send("buddy-size", Math.min(1.8, Math.max(0.6, Number(v) || 1))),
  open: () => ipcRenderer.send("buddy-open"),
  menu: (whose) => ipcRenderer.send("buddy-menu", whose === "mint" ? "mint" : "ada"),
});
