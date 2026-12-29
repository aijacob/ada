// Your hand as the mouse: ADA's window sees the hand and says where it points; this moves the real
// pointer there, presses and lets go. The mouse on your desk always wins: touch it and the hand lets go.
const { screen, ipcMain } = require("electron");

let hooks = {};
let pointer = null;
let on = false;
let display = null;
let held = false;
let path = [];
let off = 0;
let heard = 0;
let timer = null;
let ringAt = 0;

const mac = process.platform === "darwin";
/** A place on her screen (0..1) as the system counts it: pixels on Windows and Linux, points on a Mac. */
function place(x, y) {
  const b = display.bounds;
  const dip = { x: b.x + Math.min(0.9995, Math.max(0, x)) * b.width, y: b.y + Math.min(0.9995, Math.max(0, y)) * b.height };
  const px = process.platform === "win32" ? screen.dipToScreenPoint({ x: Math.round(dip.x), y: Math.round(dip.y) }) : mac ? dip : { x: dip.x * display.scaleFactor, y: dip.y * display.scaleFactor };
  return { dip, px };
}
/** Distance from a point to the last stretch the hand moved the pointer along. */
function strayed(p) {
  let best = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[i + 1] ?? a;
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}
function letGo() {
  if (held) pointer?.release();
  held = false;
}
function ring(o) {
  hooks.ring?.(o && display && display.id === screen.getPrimaryDisplay().id ? o : null);
}
/** The hand has the mouse: from here on, watch for the real one. */
function begin() {
  const p = screen.getCursorScreenPoint();
  display = screen.getDisplayNearestPoint(p);
  path = [{ x: p.x, y: p.y, at: Date.now() }];
  off = 0;
  on = true;
  heard = Date.now();
  clearInterval(timer);
  timer = setInterval(() => {
    if (!on) return;
    // the window went quiet with a button down: never leave it pressed
    if (held && Date.now() - heard > 1500) letGo();
    const now = Date.now();
    while (path.length > 2 && now - path[0].at > 700) path.shift();
    off = strayed(screen.getCursorScreenPoint()) > 14 ? off + 1 : 0;
    if (off >= 2) end("mouse");
  }, 90);
  const b = display.bounds;
  return { x: (p.x - b.x) / b.width, y: (p.y - b.y) / b.height, ratio: b.width / b.height };
}
function end(why) {
  letGo();
  on = false;
  clearInterval(timer);
  ring(null);
  if (why) hooks.tell?.(why);
}

const does = {
  move(m) {
    const { dip, px } = place(Number(m.x), Number(m.y));
    path.push({ x: dip.x, y: dip.y, at: Date.now() });
    if (path.length > 80) path.shift();
    pointer.move(px.x, px.y);
    if (Date.now() - ringAt > 30) (ringAt = Date.now()), ring({ x: dip.x - display.bounds.x, y: dip.y - display.bounds.y, mode: String(m.mode || "aim"), closing: Number(m.closing) || 0 });
  },
  down: () => ((held = true), pointer.press()),
  up: letGo,
  right: () => pointer.right(),
  scroll: (m) => pointer.scroll(Math.max(-2, Math.min(2, Number(m.by) || 0))),
  // only what is on the list of swipes, never keys of the page's choosing
  swipe: (m) => pointer.key(hooks.keys(String(m.does))),
  rest: () => end(),
};

function wire(o) {
  hooks = o;
  ipcMain.handle("hand-open", async (e) => {
    if (!hooks.mine(e)) return { ok: false };
    try {
      pointer ??= hooks.make();
      await pointer.open();
      return { ok: true };
    } catch (err) {
      return { ok: false, problem: err && err.message ? err.message : String(err) };
    }
  });
  ipcMain.handle("hand-begin", (e) => (hooks.mine(e) && pointer?.ready ? begin() : null));
  ipcMain.on("hand", (e, m) => {
    if (!hooks.mine(e) || !on || !pointer?.ready || !m || !Object.prototype.hasOwnProperty.call(does, m.do)) return;
    heard = Date.now();
    does[m.do](m);
  });
  ipcMain.on("hand-close", (e) => {
    if (!hooks.mine(e)) return;
    end();
    pointer?.close();
    pointer = null;
  });
}
/** Start-up check: the helper answers, and the pointer goes where it is told. */
async function check() {
  const p = hooks.make();
  await p.open();
  // the helper's first breath (it answers by itself on Windows and the Mac)
  await new Promise((ok) => setTimeout(ok, 500));
  const before = screen.getCursorScreenPoint();
  display = screen.getPrimaryDisplay();
  const spots = [];
  for (const [x, y] of [[0.3, 0.4], [0.62, 0.55]]) {
    const { dip, px } = place(x, y);
    p.move(px.x, px.y);
    // a busy machine takes its time: the pointer is given a few seconds to arrive, and looked at until it has
    let far = Infinity;
    for (let t = 0; t < 80 && far > 2; t++) {
      await new Promise((ok) => setTimeout(ok, 50));
      const q = screen.getCursorScreenPoint();
      far = Math.hypot(q.x - dip.x, q.y - dip.y);
    }
    spots.push(Math.round(far));
  }
  const ms = process.platform === "linux" ? 0 : await p.ping();
  const back = process.platform === "win32" ? screen.dipToScreenPoint(before) : before;
  p.move(back.x, back.y);
  p.close();
  return { off: spots, ms: Math.round(ms * 10) / 10 };
}
module.exports = { wire, check, stop: () => on && end("stop"), quit: () => (end(), pointer?.close()), driving: () => on };
