import { app, setLook } from "../main";
import { DIALS, LOOK, lookText, normLook, type Look } from "../figure/look";
import { api } from "./api";
import { h, store, toast } from "./dom";
import type { HomeDuo } from "../ada/home";

/** Ready-made looks to start from. */
const PRESETS: [string, Partial<Look>][] = [
  ["Himalaya", {}],
  ["Quiet peaks", { ring: false, smoke: 0, contourLight: 0.6, sunset: 0.6, mist: 1.5, reaction: 0.6 }],
  ["Golden hour", { sunset: 1.8, snow: 1.25, mist: 0.6, ringLight: 1.2, contourLight: 0.8 }],
  ["Orb", { body: "orb", ringLight: 1.15, threads: 1.2, dust: 1.4 }],
  ["Night sky", { scenery: "nebula", ring: false }],
];

/** Who is there (ADA, Mint or both), their size, their pets, how much she walks about, and things to ask her to do. */
function herself(again: () => void) {
  const d = (window as any).__duo as HomeDuo, s = d.settings;
  const out = h("output", null, `${Math.round(s.size * 100)}%`);
  const size = h("input", { type: "range", min: 0.6, max: 1.6, step: 0.05, "aria-label": "Their size" });
  size.value = String(s.size);
  size.addEventListener("input", () => (d.save({ size: Number(size.value) }), (out.textContent = `${Math.round(Number(size.value) * 100)}%`)));
  const choice = (name: string, value: string, options: [string, string][], on: (v: string) => void) =>
    h("div", { class: "pick", role: "radiogroup", "aria-label": name }, h("span", null, name), h("div", null, options.map(([v, label]) => h("button", { class: v === value ? "on" : "", type: "button", role: "radio", "aria-checked": String(v === value), onclick: () => (on(v), again()) }, label))));
  // the one on the desktop, in the desktop app
  const voice: any = app.config?.voice, desk: any = (window as any).adaDesktop ? (voice?.buddy ?? null) : null;
  const put = (p: object) => void api.put("config", { voice: { ...voice, buddy: { ...voice.buddy, ...p } } }).then((r: any) => ((app.config = r.config), again()), (e: Error) => toast(e.message));
  const faces: [string, string][] = [["smile", "Smile"], ["grin", "Grin"], ["happy", "Content"], ["playful", "Wink"], ["surprised", "Surprised"], ["laugh", "Laughing"], ["sad", "Sad"], ["cross", "Angry"], ["doubtful", "Skeptical"], ["sleepy", "Sleepy"], ["confused", "Confused"], ["excited", "Excited"], ["disgusted", "Disgusted"], ["scared", "Scared"], ["smug", "Smug"]];
  const acts: [string, string][] = [["wave", "Wave"], ["dance", "Dance"], ["twirl", "Twirl"], ["cheer", "Cheer"], ["joy", "Celebrate"], ["hop", "Jump"], ["laugh", "Laugh"], ["kiss", "Kiss"], ["hug", "Hug"], ["hairflip", "Hair flip"], ["stretch", "Stretch"], ["idea", "Idea"], ["shrug", "Shrug"], ["salute", "Salute"], ["thumbs", "Thumbs up"], ["peace", "Peace"], ["okay", "Okay"], ["wiggle", "Wiggle her fingers"], ["count", "Count"], ["bow", "Bow"], ["hips", "Pose"], ["dizzy", "Dizzy"]];
  return h(
    "section",
    { class: "sec" },
    h("h3", null, "ADA and Mint"),
    h("p", { class: "hint" }, d.failed ? `She can't be drawn here (${d.failed}), so the figure of light stands in.` : "Click them, stroke the cat or the corgi, pick any of them up, or right-click for more. Or just say “dance”, “wave” or “sit down”."),
    choice("Who is here", s.who, [["both", "ADA and Mint"], ["ada", "Only ADA"], ["mint", "Only Mint"]], (v) => d.save({ who: v as any })),
    desk ? choice("On the desktop", desk.who ?? "both", [["both", "ADA and Mint"], ["ada", "Only ADA"], ["mint", "Only Mint"]], (v) => put({ who: v })) : null,
    h("div", { class: "range" }, h("span", null, "Their size"), size, out),
    choice("Cat and corgi", s.cat ? "on" : "off", [["on", "Here"], ["off", "Away"]], (v) => d.save({ cat: v === "on" })),
    choice("Walking about", String(s.roam), [["0", "Stays put"], ["1", "Now and then"], ["2", "Often"]], (v) => d.save({ roam: Number(v) })),
    desk ? choice("ADA's beanbag (on the desktop)", desk.bag ?? "violet", [["violet", "Violet"], ["clay", "Clay"], ["teal", "Teal"], ["mustard", "Mustard"], ["slate", "Slate"], ["none", "None"]], (v) => put({ bag: v })) : null,
    desk && desk.bag !== "none" ? choice("It stands", desk.bagAt < 0.25 ? "0" : desk.bagAt > 0.75 ? "1" : "", [["0", "In the left corner"], ["1", "In the right corner"]], (v) => put({ bagAt: Number(v) })) : null,
    desk && desk.who !== "ada" ? choice("Mint's beanbag", desk.bag2 ?? "teal", [["violet", "Violet"], ["clay", "Clay"], ["teal", "Teal"], ["mustard", "Mustard"], ["slate", "Slate"], ["none", "None"]], (v) => put({ bag2: v })) : null,
    desk && desk.who !== "ada" && desk.bag2 !== "none" ? choice("It stands", (desk.bag2At ?? 0) < 0.25 ? "0" : desk.bag2At > 0.75 ? "1" : "", [["0", "In the left corner"], ["1", "In the right corner"]], (v) => put({ bag2At: Number(v) })) : null,
    h("div", { class: "rowx" }, acts.map(([a, label]) => h("button", { class: "b small", type: "button", onclick: () => d.gesture(a) }, label))),
    h("p", { class: "hint", style: "margin-top: 12px" }, "Faces. You can also say “make a scared face”, “look smug” or “wink at me”."),
    h("div", { class: "rowx" }, faces.map(([f, label]) => h("button", { class: "b small", type: "button", onclick: () => d.gesture(`face ${f}`) }, label))),
  );
}

/** Look: what's behind ADA, figure or orb, the overview, and the Design dial. */
export function lookBody(body: HTMLElement, again: () => void) {
  const l = app.look;
  const change = (patch: Partial<Look>) => setLook({ ...app.look, ...patch });
  const pick = (name: string, value: string, options: [string, string][], on: (v: string) => void) =>
    h(
      "div",
      { class: "pick", role: "radiogroup", "aria-label": name },
      h("span", null, name),
      h("div", null, options.map(([v, label]) => h("button", { class: v === value ? "on" : "", type: "button", role: "radio", "aria-checked": String(v === value), onclick: () => (on(v), again()) }, label))),
    );
  const same = (p: Partial<Look>) => JSON.stringify({ ...LOOK, ...p }) === JSON.stringify(app.look);
  const city = h("input", { class: "in", type: "text", value: app.config?.home?.city ?? "", placeholder: "Dubai", "aria-label": "Your city" });
  const saveCity = async () => {
    try {
      const r = await api.put("config", { home: { city: city.value.trim() } });
      app.config = r.config;
      const w = await api.get("weather");
      toast(w.error ? `${w.error[0].toUpperCase()}${w.error.slice(1)}.` : city.value.trim() ? `${w.weather.place}: ${w.weather.now.temp}° and ${w.weather.now.text}.` : "City cleared.");
      void app.overview?.refresh();
    } catch (e) {
      toast(`Couldn't save: ${(e as Error).message}`);
    }
  };

  body.append(
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Start from"),
      h("div", { class: "rowx presets" }, PRESETS.map(([name, p]) => h("button", { class: `b small ${same(p) ? "primary" : ""}`, type: "button", onclick: () => (setLook({ ...LOOK, ...p }), again()) }, name))),
    ),
    h(
      "section",
      { class: "sec" },
      pick("Behind her", l.scenery, [["himalaya", "Himalaya"], ["nebula", "Night sky"]], (v) => change({ scenery: v as Look["scenery"] })),
      pick("ADA is", l.body, [["figure", "A figure of light"], ["orb", "An orb"], ["ada", "Herself, as on the desktop"]], (v) => change({ body: v as Look["body"] })),
      pick("Ring of light", l.ring ? "on" : "off", [["on", "On"], ["off", "Off"]], (v) => change({ ring: v === "on" })),
      pick("Voice line", store.get("voiceLine", true) ? "on" : "off", [["on", "On"], ["off", "Off"]], (v) => (store.set("voiceLine", v === "on"), document.body.classList.toggle("no-voiceline", v === "off"))),
    ),
    ...(l.body === "ada" ? [herself(again)] : []),
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Overview"),
      h("p", { class: "hint" }, "The time, the weather in your city and your next reminder, in the top corner."),
      pick("Show it", store.get("overview", true) ? "on" : "off", [["on", "On"], ["off", "Off"]], (v) => (store.set("overview", v === "on"), app.overview?.show(v === "on"))),
      h("form", { class: "rowx", onsubmit: (e: Event) => (e.preventDefault(), void saveCity()) }, city, h("button", { class: "b", type: "submit" }, "Save city")),
      h("p", { class: "muted" }, "The weather comes from Open-Meteo. Only the city's name is sent."),
    ),
    h("section", { class: "sec" }, h("h3", null, "Design dial"), h("p", { class: "hint" }, "Every change shows straight away and is kept. Double-click a slider to put it back.")),
  );

  for (const g of DIALS) {
    // sliders for something that's switched off would do nothing
    if (g.group === "Mountains" && l.scenery !== "himalaya") continue;
    if (g.group === "Ring of light" && !l.ring && l.body !== "orb") continue;
    body.append(
      h(
        "section",
        { class: "sec" },
        h("h3", null, g.group),
        g.dials.map((d) => {
          const show = (v: number) => (d.step >= 1 ? String(v) : v.toFixed(2));
          const out = h("output", null, show(app.look[d.key]));
          const input = h("input", { type: "range", min: d.min, max: d.max, step: d.step, "aria-label": d.name });
          input.value = String(app.look[d.key]);
          const set = (v: number) => {
            out.textContent = show(v);
            row.classList.toggle("moved", v !== LOOK[d.key]);
            change({ [d.key]: v });
          };
          input.addEventListener("input", () => set(Number(input.value)));
          input.addEventListener("dblclick", () => ((input.value = String(LOOK[d.key])), set(LOOK[d.key])));
          const row = h("div", { class: `range dial${app.look[d.key] !== LOOK[d.key] ? " moved" : ""}` }, h("span", null, d.name), input, out);
          return row;
        }),
      ),
    );
  }

  const states: [string, "idle" | "listening" | "thinking" | "talking"][] = [["Resting", "idle"], ["Listening", "listening"], ["Thinking", "thinking"], ["Speaking", "talking"]];
  const box = h("textarea", { rows: 3, placeholder: "Paste a look here", "aria-label": "A look as text" });
  body.append(
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Try it"),
      h("p", { class: "hint" }, "See the look in each of her states for a few seconds."),
      h("div", { class: "rowx" }, states.map(([name, s]) => h("button", { class: "b small", type: "button", onclick: () => app.stage.preview(s) }, name))),
    ),
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Share this look"),
      h(
        "div",
        { class: "rowx" },
        h("button", { class: "b small", type: "button", onclick: async () => { box.value = lookText(app.look); try { await navigator.clipboard.writeText(box.value); toast("Copied."); } catch { box.select(); toast("Select and copy the text below."); } } }, "Copy it"),
        h("button", { class: "b small", type: "button", onclick: () => { try { setLook(normLook(JSON.parse(box.value))); toast("Look loaded."); again(); } catch { toast("That isn't a look ADA can read."); } } }, "Load from text"),
        h("button", { class: "b small", type: "button", onclick: () => (setLook({ ...LOOK }), toast("Back to the standard look."), again()) }, "Reset all"),
      ),
      box,
    ),
  );
}
