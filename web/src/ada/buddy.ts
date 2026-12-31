/**
 * ADA and Mint on the desktop, with the cat and the corgi: the same ones as in her window, walking along the top of the
 * taskbar in a window you can click through. Only they catch the mouse, nothing around them does.
 */
import type { State } from "./duo";
import { castOf, Crew } from "./crew";
import type { Track } from "./speech";

interface Bridge {
  on: (fn: (what: string, v: any) => void) => void;
  solid: (on: boolean) => void;
  room: (big: boolean) => void;
  open: () => void;
  menu: (whose?: string) => void;
  ready: () => void;
  bag?: (at: number, whose?: string) => void;
  size?: (v: number) => void;
  at?: (boxes: { x: number; y: number; w: number; h: number }[]) => void;
}
const b = (window as any).buddy as Bridge;
const conf = { who: new URLSearchParams(location.search).get("who") ?? "ada", size: 1, roam: 2, pet: "cat" as string, tall: 250, bag: "violet" as string, bagAt: 1, bag2: "teal" as string, bag2At: 0 };
let duo: Crew | null = null;
/** what each of them has on, remembered here too: they are dressed before ADA's window has said anything */
const worn: Record<string, string> = {};
try {
  Object.assign(worn, JSON.parse(localStorage.getItem("ada-worn") ?? "{}"));
} catch {
  /* as always, then */
}
let solid = false;
let high = innerHeight;

let letGo = 0;
/** Only over one of them is the mouse theirs. It is given back a moment later, so the edge of her hair doesn't flicker between the two. */
const setSolid = (on: boolean) => {
  if (on) (clearTimeout(letGo), (letGo = 0));
  else if (solid && !letGo) return void (letGo = window.setTimeout(() => ((letGo = 0), set(false)), 140));
  if (on) set(true);
};
const set = (on: boolean) => {
  if (on === solid) return;
  solid = on;
  document.body.classList.toggle("grab", on);
  b.solid(on);
};

/** Whoever is wanted here; another choice in Settings starts them afresh. */
let making = "";
/** each has a beanbag of her own: ADA's, and Mint's */
const bagOf = (mint: boolean) => ({
  bag: () => {
    const colour = mint ? conf.bag2 : conf.bag;
    return colour === "none" ? null : { at: mint ? conf.bag2At : conf.bagAt, colour };
  },
  onBag: (at: number) => {
    if (mint) conf.bag2At = at;
    else conf.bagAt = at;
    clearTimeout(kept);
    kept = window.setTimeout(() => b.bag?.(at, mint ? "mint" : "ada"), 400);
  },
});
async function start() {
  const cast = castOf(conf.who);
  if (making === cast) return;
  making = cast;
  const was = duo, alone = cast === "mint";
  const made = await Crew.make(cast, {
    host: document.getElementById("duo")!,
    base: "/ada/",
    pet: conf.pet !== "none",
    home: alone ? 0.2 : 0.86,
    roam: () => conf.roam,
    tall: () => Math.round(conf.tall * conf.size),
    room: () => ({ floor: innerHeight - 3, left: 4, right: innerWidth - 4 }),
    ...bagOf(alone),
    outfit: () => worn[cast] ?? "usual",
    onDouble: () => b.open(),
    // carried: over another screen the window comes along
    onDrag: (on) => b.room(on),
    // the graphics chip was reset (the computer slept, a new driver): draw them afresh
    onLost: () => setTimeout(() => ((making = ""), void start().catch(failed)), 1200),
  }, { home: 0.2, ...bagOf(true) });
  // somebody else was chosen while these were being drawn
  if (making !== cast) return made.destroy();
  duo = made;
  duo.paused = was?.paused ?? false;
  was?.destroy();
  (window as any).__crew = duo;
  (window as any).__duo = duo.duos[0];
  if (was) return;
  b.ready();
  // where they are, so ADA doesn't mistake her own walking about for something changing on your screen
  let told = "";
  setInterval(() => {
    const at = duo && !duo.paused ? duo.boxes() : [], now = JSON.stringify(at);
    if (now !== told) b.at?.(at);
    told = now;
  }, 400);
}

b.on((what, v) => {
  if (what === "conf") {
    Object.assign(conf, v);
    if (duo) duo.petOn = conf.pet !== "none";
    void start().catch(failed);
  }
  if (what === "outfit") {
    Object.assign(worn, v);
    try {
      localStorage.setItem("ada-worn", JSON.stringify(worn));
    } catch {
      /* she wears it until the computer restarts */
    }
    for (const x of duo?.duos ?? []) x.dress();
    return;
  }
  const d = duo;
  if (!d) return;
  if (what === "seen") {
    // they fade out and in; nothing pops
    document.getElementById("duo")!.classList.toggle("away", !v);
    clearTimeout(fading);
    if (v) d.paused = false;
    else (drop(), set(false)), (fading = window.setTimeout(() => duo && (duo.paused = true), 260));
  }
  else if (what === "mouse") {
    // while she is held the page hears the mouse itself
    if (!held) setSolid(!!d.pointer(v.x, v.y));
  } else if (what === "ada") {
    const state = String(v?.state ?? v);
    d.setState((state === "talking" ? "speaking" : state) as State, v?.who);
  } else if (what === "talk") {
    const t0 = performance.now() / 1000 - (v.from ?? 0);
    d.setState("speaking", v.who);
    d.speak(v as Track, v.text ?? "", () => performance.now() / 1000 - t0, v.who);
  } else if (what === "do" || what === "do-mint" || what === "do-ada") {
    // from her own menu it is for her; said out loud it is for whoever it suits
    const who = what === "do" ? null : what.slice(3);
    if (v === "sit") d.settle("floor", who);
    else if (v === "bag") d.settle("bag", who);
    else if (v === "nap") d.settle("nap", who);
    else if (String(v).startsWith("give ")) d.give(String(v).slice(5), who);
    else if (String(v).startsWith("face ")) d.face(String(v).slice(5), who);
    else if (v === "stand") d.settle("stand", who);
    else if (v === "cat") d.settle("side", who);
    else if (v === "come") d.walkTo(innerWidth / 2, () => d.do("wave", who), false, who);
    else if (v === "stroll") d.walkTo(Math.random() * innerWidth, () => d.walkTo(Math.random() * innerWidth, undefined, false, who), false, who);
    else if (v === "visit" || String(v).startsWith("bring:")) void 0;
    else d.do(String(v), who);
  } else if (what === "nudge")
    // water, a break...: her bubble has the buttons, the answer goes straight to ADA
    d.nudge(v, (a) => void fetch("/api/breaks", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ action: a }) }).catch(() => {}));
  else if (what === "nudge-over") d.unask(String(v));
  else if (what === "give") d.give(String(v));
  else if (what === "look") d.person(v);
  else if (what === "sees") d.sees((Array.isArray(v) ? v : []).map(String));
  else if (what === "mood") d.setMood(String(v));
  else if (what === "say") d.say(String(v).slice(0, 160), 5200);
});

let fading = 0;
let held = false;
let kept = 0;
window.addEventListener("pointermove", (e) => {
  const over = duo?.pointer(e.clientX, e.clientY);
  if (!held) setSolid(!!over);
});
window.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !duo) return;
  duo.pointer(e.clientX, e.clientY);
  if (duo.press(e.clientX, e.clientY)) {
    held = true;
    document.body.classList.add("held");
    document.body.setPointerCapture?.(e.pointerId);
  }
});
const drop = () => {
  document.body.classList.remove("held");
  if (!held) return;
  held = false;
  duo?.release();
};
for (const e of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) window.addEventListener(e, drop);
window.addEventListener("wheel", (e) => {
  if (!duo?.wheel(e.clientX, e.clientY, e.deltaY) || !e.ctrlKey) return;
  // with Ctrl held it is her size
  b.size?.(Math.round(Math.max(0.6, Math.min(1.8, conf.size * (e.deltaY < 0 ? 1.08 : 1 / 1.08))) * 100) / 100);
});
window.addEventListener("contextmenu", (e) => (e.preventDefault(), duo?.at(e.clientX, e.clientY) && b.menu(duo.whose(duo.at(e.clientX, e.clientY)!.duo))));
// another screen, or a taskbar that moved: they stay on the floor
window.addEventListener("resize", () => {
  duo?.shift(innerHeight - high);
  high = innerHeight;
});
const failed = (e: unknown) => console.error("she can't be drawn on the desktop:", e);
void start().catch(failed);
