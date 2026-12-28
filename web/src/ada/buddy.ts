/**
 * ADA and her cat on the desktop: the same two as in her window, walking along the top of the
 * taskbar in a window you can click through. Only they catch the mouse, nothing around them does.
 */
import { Duo, type State } from "./duo";
import type { Track } from "./speech";

interface Bridge {
  on: (fn: (what: string, v: any) => void) => void;
  solid: (on: boolean) => void;
  room: (big: boolean) => void;
  open: () => void;
  menu: () => void;
  ready: () => void;
  at?: (boxes: { x: number; y: number; w: number; h: number }[]) => void;
}
const b = (window as any).buddy as Bridge;
const conf = { size: 1, roam: 2, pet: "cat" as string, tall: 250 };
let duo: Duo | null = null;
let solid = false;
let high = innerHeight;

const setSolid = (on: boolean) => {
  if (on === solid) return;
  solid = on;
  document.body.classList.toggle("grab", on);
  b.solid(on);
};

async function start() {
  duo = await Duo.make({
    host: document.getElementById("duo")!,
    base: "/ada/",
    pet: conf.pet !== "none",
    home: 0.86,
    roam: () => conf.roam,
    tall: () => Math.round(conf.tall * conf.size),
    room: () => ({ floor: innerHeight - 3, left: 4, right: innerWidth - 4 }),
    onDouble: () => b.open(),
    // picked up: the window grows to the whole screen so she can be carried anywhere
    onPress: () => b.room(true),
    onDrag: (on) => on || setTimeout(() => b.room(false), 900),
  });
  (window as any).__duo = duo;
  b.ready();
  // where they are, so ADA doesn't mistake her own walking about for something changing on your screen
  let was = "";
  setInterval(() => {
    const at = duo && !duo.paused ? duo.boxes() : [], now = JSON.stringify(at);
    if (now !== was) b.at?.(at);
    was = now;
  }, 400);
}

b.on((what, v) => {
  if (what === "conf") {
    Object.assign(conf, v);
    if (duo) duo.petOn = conf.pet !== "none";
  }
  const d = duo;
  if (!d) return;
  if (what === "seen") d.paused = !v;
  else if (what === "mouse") {
    // while she is held the page hears the mouse itself
    if (!held) setSolid(!!d.pointer(v.x, v.y));
  } else if (what === "ada") d.setState((v === "talking" ? "speaking" : v) as State);
  else if (what === "talk") {
    const t0 = performance.now() / 1000 - (v.from ?? 0);
    d.setState("speaking");
    d.speak(v as Track, v.text ?? "", () => performance.now() / 1000 - t0);
  } else if (what === "do") {
    if (v === "sit") d.settle("floor");
    else if (v === "nap") d.settle("nap");
    else if (v === "stand") d.settle("stand");
    else if (v === "cat") d.settle("side");
    else if (v === "come") d.walkTo(innerWidth / 2, () => d.do("wave"));
    else if (v === "stroll") d.walkTo(Math.random() * innerWidth, () => d.walkTo(Math.random() * innerWidth));
    else d.do(String(v));
  } else if (what === "mood") d.setMood(String(v));
  else if (what === "say") d.say(String(v).slice(0, 160), 5200);
});

let held = false;
window.addEventListener("pointermove", (e) => {
  const over = duo?.pointer(e.clientX, e.clientY);
  if (!held) setSolid(!!over);
});
window.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !duo) return;
  duo.pointer(e.clientX, e.clientY);
  if (duo.press(e.clientX, e.clientY)) {
    held = true;
    document.body.setPointerCapture?.(e.pointerId);
  }
});
window.addEventListener("pointerup", () => {
  if (!held) return;
  held = false;
  duo?.release();
  setTimeout(() => !held && b.room(false), 1500);
});
window.addEventListener("contextmenu", (e) => (e.preventDefault(), duo?.hit(e.clientX, e.clientY) && b.menu()));
// the window grows upward: they keep their place on the screen
window.addEventListener("resize", () => {
  duo?.shift(innerHeight - high);
  high = innerHeight;
});
void start().catch((e) => console.error("she can't be drawn on the desktop:", e));
