import { app } from "../main";
import { SWIPES, type HandSpeed, type SwipeDoes, type SwipeTo } from "../../../src/hand";
import { ACTIONS, GESTURES, type GestureAction } from "../../../src/sight";
import type { Saw, Thing } from "../../../src/eyes/say";
import { a as one, counted, and } from "../../../src/eyes/say";
import { api } from "./api";
import type { CameraSettings } from "./camera";
import { h, icon, toast } from "./dom";

type Fill = (body: HTMLElement, again: () => void) => void;
export const CAMERA_TABS: [string, string, Fill][] = [
  ["camera", "Follow me", cameraBody],
  ["hand", "Hand control", handBody],
  ["eyes", "Recognise", eyesBody],
];
const sec = (title: string | null, ...kids: any[]) => h("section", { class: "sec" }, title ? h("h3", null, title) : null, ...kids);
const live = () => ["on", "starting", "paused"].includes(app.camera.state);
const desktop = () => !!(window as any).adaDesktop?.eye;

/** The one button that matters, and what the camera does with the pictures. */
function power(again: () => void, why: string) {
  const cam = app.camera, on = live();
  return sec(
    null,
    h("p", { class: "hint" }, why),
    h("div", { class: "rowx" }, h("button", { class: `b ${on ? "" : "primary"}`, type: "button", onclick: () => (on ? cam.off() : void cam.on().then(again)) }, on ? "Turn the camera off" : "Turn the camera on")),
    cam.error ? h("p", { class: "cam-error", role: "alert" }, cam.error) : "",
    h("p", { class: "muted" }, "The pictures never leave this computer and are never saved: each one is looked at once, here, and dropped. There is always a sign on the screen while the camera is on."),
  );
}

/** Following you, hand signs and expressions. */
function cameraBody(body: HTMLElement, again: () => void) {
  const cam = app.camera, s = cam.settings;
  const set = (patch: Partial<CameraSettings>) => (cam.save(patch), again());
  const tog = (label: string, key: "follow" | "walk" | "gestures" | "expressions" | "tellBrain" | "preview" | "frame" | "turns" | "always", hint: string, off = false) =>
    h("div", { class: "cam-opt" }, h("label", { class: "tog" }, h("input", { type: "checkbox", checked: s[key], disabled: off, onchange: (e: Event) => set({ [key]: (e.target as HTMLInputElement).checked }) }), label), h("p", { class: "muted" }, hint));

  body.append(
    power(again, "With the front camera or webcam on, ADA turns to you and follows you as you move, understands a few hand signs and notices your expression."),
    sec(
      "Gesture control",
      h("div", { class: "cam-opt" }, h("label", { class: "tog" }, h("input", { type: "checkbox", checked: s.gestures || s.hand.on, onchange: (e: Event) => {
        // one switch for all of it: hand signs and your hand as the mouse
        const on = (e.target as HTMLInputElement).checked;
        if (!on && s.hand.on) void cam.hand(false);
        set({ gestures: on, ...(on ? {} : { hand: { ...s.hand, on: false } }) });
      } }), "Control ADA with my hands"), h("p", { class: "muted" }, "Off: no hand sign does anything and your hand never moves the mouse. The camera can still follow you if you leave that on, and it is off altogether unless you turned it on above.")),
    ),
    sec(
      "Follow",
      tog("Follow me", "follow", "Her eyes and head stay with you. Raise a hand and she follows that; lower it, or hold it still, and she looks back at you."),
      tog("Come along when I move", "walk", "She steps to the side you are on, in her window and on the desktop.", !s.follow),
      tog("Keep me in the middle of the picture", "frame", "The mirror picture closes in on you and moves with you."),
      desktop() ? tog("Stay on when ADA's window is closed", "always", "So the ADA on your desktop can follow you too. A small sign at the top of the screen says the camera is on, and the tray menu turns it off.") : "",
    ),
    sec(
      "Hand signs",
      tog("Understand my hand signs", "gestures", "Hold a sign still for about a second. A thumbs up can only answer ordinary questions: sending in your name takes a second yes, and paying or deleting for good always needs the spoken code or a click."),
      s.gestures
        ? h("div", { class: "cam-map" }, GESTURES.map((g) => h("label", null, h("span", null, g.name), h("select", { class: "in", onchange: (e: Event) => cam.save({ map: { ...s.map, [g.id]: (e.target as HTMLSelectElement).value as GestureAction } }) }, ACTIONS.map(([v, l]) => h("option", { value: v, selected: s.map[g.id] === v }, l))))))
        : "",
    ),
    sec(
      "Expressions",
      tog("Notice my expression", "expressions", "Smile and she brightens; frown and she softens. It sees what a face does, not what you feel."),
      tog("Tell her brain, in one word", "tellBrain", "Adds a word like \"smiling\" to what you say, so her answer can fit. If you use an online brain, that word goes to it. The picture never does.", !s.expressions),
    ),
    sec("Camera", tog("Show the mirror picture", "preview", "Off leaves only the small sign that the camera is on."), which(again), tog("My camera has a motor", "turns", "For webcams that can pan and tilt by themselves: let it turn after you.")),
  );
}

/** Which camera: the front or back one of a tablet, or one of several webcams. */
function which(again: () => void) {
  const cam = app.camera, s = cam.settings, box = h("div", { class: "cam-map" });
  if (matchMedia("(pointer: coarse)").matches) box.append(h("label", null, h("span", null, "On a phone or tablet"), h("select", { class: "in", onchange: (e: Event) => (cam.save({ facing: (e.target as HTMLSelectElement).value as CameraSettings["facing"], device: "" }), again()) }, h("option", { value: "user", selected: s.facing === "user" }, "The front camera"), h("option", { value: "environment", selected: s.facing === "environment" }, "The back camera"))));
  void navigator.mediaDevices?.enumerateDevices?.().then((all) => {
    const cams = all.filter((d) => d.kind === "videoinput" && d.label);
    if (cams.length < 2) return;
    box.append(h("label", null, h("span", null, "Which camera"), h("select", { class: "in", onchange: (e: Event) => cam.save({ device: (e.target as HTMLSelectElement).value }) }, h("option", { value: "" }, "The usual one"), cams.map((d) => h("option", { value: d.deviceId, selected: d.deviceId === s.device }, d.label)))));
  });
  return box;
}

/** The moves, drawn: a hand of light in each pose. */
const MOVES: [string, string, string][] = [
  ["point", "Point at the screen", "for a moment, and your hand is the mouse. Move it and the pointer moves."],
  ["pinch", "Thumb and first finger", "together: click. Twice quickly: double click. Keep them together and move: drag."],
  ["second", "Thumb and middle finger", "together: right click."],
  ["two", "Two fingers up", "and move your hand up or down: scroll."],
  ["palm", "Open hand, a quick sweep", "to the side, up or down: swipe."],
  ["fist", "Make a fist", "or put your hand down, and the mouse is a mouse again."],
];
const FINGER: Record<string, [number, number][][]> = {
  // points on a 60 by 64 card: palm outline first, then thumb and four fingers
  point: [[[22, 58], [18, 40], [24, 32], [40, 32], [43, 44], [38, 58]], [[20, 44], [27, 42], [34, 40]], [[25, 33], [24, 20], [23, 7]], [[31, 32], [33, 26], [34, 34]], [[36, 33], [39, 28], [39, 36]], [[41, 36], [44, 32], [43, 40]]],
  two: [[[22, 58], [18, 40], [24, 32], [40, 32], [43, 44], [38, 58]], [[20, 44], [27, 42], [34, 40]], [[25, 33], [22, 20], [20, 7]], [[31, 32], [32, 18], [33, 5]], [[36, 33], [39, 28], [39, 36]], [[41, 36], [44, 32], [43, 40]]],
  palm: [[[22, 58], [16, 42], [20, 33], [40, 32], [43, 44], [38, 58]], [[18, 46], [10, 38], [4, 30]], [[22, 33], [18, 20], [15, 8]], [[29, 31], [28, 17], [27, 3]], [[35, 32], [37, 18], [39, 6]], [[41, 35], [46, 24], [51, 14]]],
  fist: [[[22, 58], [18, 44], [21, 32], [42, 32], [45, 44], [39, 58]], [[20, 46], [27, 45], [35, 43]], [[23, 33], [22, 27], [26, 37]], [[30, 32], [30, 25], [32, 36]], [[36, 32], [37, 26], [37, 36]], [[42, 34], [43, 29], [42, 38]]],
  pinch: [[[22, 58], [17, 42], [22, 33], [40, 32], [43, 44], [38, 58]], [[18, 46], [11, 36], [13, 24]], [[23, 33], [20, 20], [14, 22]], [[30, 31], [31, 17], [31, 4]], [[36, 32], [39, 19], [41, 7]], [[41, 35], [46, 25], [50, 16]]],
  second: [[[22, 58], [17, 42], [22, 33], [40, 32], [43, 44], [38, 58]], [[18, 46], [12, 36], [19, 25]], [[23, 33], [17, 20], [12, 8]], [[30, 31], [28, 18], [20, 22]], [[36, 32], [39, 19], [41, 7]], [[41, 35], [46, 25], [50, 16]]],
};
function drawing(pose: string) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 60 64");
  s.setAttribute("class", "hand-pose");
  s.setAttribute("aria-hidden", "true");
  const [palm, ...bones] = FINGER[pose], el = (tag: string, o: Record<string, string>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(o)) e.setAttribute(k, v);
    s.append(e);
  };
  el("path", { d: `M${palm.map((p) => p.join()).join("L")}Z`, class: "p" });
  for (const b of bones) el("polyline", { points: b.map((p) => p.join()).join(" "), class: "f" });
  for (const b of bones) el("circle", { cx: String(b[2][0]), cy: String(b[2][1]), r: "2.6", class: (pose === "pinch" && (b === bones[0] || b === bones[1])) || (pose === "second" && (b === bones[0] || b === bones[2])) ? "t hot" : "t" });
  return s;
}

/** Your hand as the mouse. */
function handBody(body: HTMLElement, again: () => void) {
  const cam = app.camera, s = cam.settings, on = s.hand.on, deskHand = !!(window as any).adaDesktop?.hand;
  const says = h("p", { class: "cam-error", role: "alert", hidden: true });
  const flip = async (want: boolean) => {
    const bad = await cam.hand(want);
    again();
    if (bad) toast(`I couldn't start hand control: ${bad}`);
  };
  const side: [SwipeTo, string][] = [["left", "Sweep left"], ["right", "Sweep right"], ["up", "Sweep up"], ["down", "Sweep down"]];
  body.append(
    !s.agreed ? power(again, "Hand control needs the camera. Turn it on first; then switch hand control on below.") : "",
    sec(
      null,
      h("label", { class: "tog big" }, h("input", { type: "checkbox", checked: on, disabled: !s.agreed, onchange: (e: Event) => void flip((e.target as HTMLInputElement).checked) }), "Use my hand as the mouse"),
      h("p", { class: "muted" }, deskHand ? "Anywhere on the computer: move, click, drag, scroll and switch windows with your hand in the air. The camera stays on while this is on, also when ADA's window is closed, and a sign on the screen says so. Touch your real mouse and it takes over at once." : "In this browser your hand works ADA's own page. In the desktop app it works the whole computer."),
      says,
    ),
    sec("The moves", h("div", { class: "hand-moves" }, MOVES.map(([p, t, d]) => h("div", null, drawing(p), h("div", null, h("b", null, t), h("p", null, d)))))),
    sec(
      "To your taste",
      h("div", { class: "cam-map" }, h("label", null, h("span", null, "Pointer"), h("select", { class: "in", onchange: (e: Event) => cam.save({ hand: { ...s.hand, speed: (e.target as HTMLSelectElement).value as HandSpeed } }) }, ([["calm", "Calm: large movements, most exact"], ["normal", "Normal"], ["quick", "Quick: small movements"]] as [HandSpeed, string][]).map(([v, l]) => h("option", { value: v, selected: s.hand.speed === v }, l))))),
      deskHand
        ? h("div", { class: "cam-map" }, side.map(([to, l]) => h("label", null, h("span", null, l), h("select", { class: "in", onchange: (e: Event) => cam.save({ hand: { ...s.hand, swipes: { ...s.hand.swipes, [to]: (e.target as HTMLSelectElement).value as SwipeDoes } } }) }, SWIPES.map(([v, t]) => h("option", { value: v, selected: s.hand.swipes[to] === v }, t))))))
        : h("p", { class: "muted" }, "Here, sweeping left or right changes the scene, down closes a panel and up opens this one."),
      h("p", { class: "muted" }, "Sit with your hand clearly in the picture, about an arm's length from the camera, with light on it from the front. Sending, paying and deleting for good can't be confirmed by hand: say it, or use the mouse."),
    ),
  );
}

/* ---------------- recognising ---------------- */

let shown: { saw: Saw; url: string; ms: number } | null = null;
let looking = false;
const kindOf: Record<string, string> = { "image-classification": "names what a picture shows", "object-detection": "finds things and where they are", "image-segmentation": "outlines things", "image-to-text": "describes pictures", florence: "describes pictures and reads text", sam3: "finds whatever you name" };
const size = (n: number) => (n >= 0.95e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const pct = (t: Thing) => `${Math.round(t.score * 100)}%`;

function eyesBody(body: HTMLElement, again: () => void) {
  const eyes = (window as any).__adaEyes as import("../eyes/eyes").Eyes;
  const look = async (from: ImageBitmap | null) => {
    if (looking) return;
    let img = from, hand = null;
    if (!img) {
      const s = await app.camera.still();
      if (!s) return toast("Turn the camera on first.");
      (img = s.img), (hand = s.hand);
    }
    looking = true;
    again();
    try {
      const c = new OffscreenCanvas(img.width, img.height);
      c.getContext("2d")!.drawImage(img, 0, 0);
      const url = URL.createObjectURL(await c.convertToBlob({ type: "image/jpeg", quality: 0.9 }));
      const saw = await eyes.see(img, { hand, kind: hand ? "what" : "see" });
      if (shown) URL.revokeObjectURL(shown.url);
      shown = { saw, url, ms: eyes.lastMs };
    } catch (e) {
      toast(`I couldn't look: ${(e as Error).message}`);
    }
    looking = false;
    again();
  };
  const file = h("input", { type: "file", accept: "image/*", hidden: true, onchange: async () => file.files?.[0] && void look(await createImageBitmap(file.files[0], { imageOrientation: "from-image" }).catch(() => (toast("That isn't a picture I can open."), null))) }) as HTMLInputElement;
  const drop = h("div", { class: `eye-drop ${looking ? "busy" : ""}` }, shown ? result(shown) : h("p", { class: "muted" }, looking ? "Looking…" : "Drop a picture here, paste one, or press a button below."));
  drop.addEventListener("dragover", (e) => (e.preventDefault(), drop.classList.add("over")));
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    const f = [...((e as DragEvent).dataTransfer?.files ?? [])].find((x) => x.type.startsWith("image/"));
    if (f) void createImageBitmap(f, { imageOrientation: "from-image" }).then(look, () => toast("That isn't a picture I can open."));
  });
  document.onpaste = (e: ClipboardEvent) => {
    if (!drop.isConnected) return void (document.onpaste = null);
    const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
    if (f) (e.preventDefault(), void createImageBitmap(f).then(look));
  };
  const more = h("div", null);
  body.append(
    sec(
      null,
      h("p", { class: "hint" }, "Hold something up and ask “what is this?” or “read this label”. Or ask about a picture: “what's in the latest photo?”. The models that look run on this computer; the pictures stay on it."),
      drop,
      h("div", { class: "rowx" }, h("button", { class: "b primary", type: "button", disabled: looking, onclick: () => void look(null) }, icon("camera"), "What does the camera see?"), h("button", { class: "b", type: "button", disabled: looking, onclick: () => file.click() }, "Choose a picture"), file),
    ),
    more,
  );
  void api.get("eyes").then((v: any) => more.isConnected && more.replaceChildren(models(v, again)), () => {});
}

function result(r: { saw: Saw; url: string; ms: number }) {
  const { saw } = r, list = saw.held ?? saw.whole, top = list[0];
  const says = saw.own?.text ?? (top && top.score > 0.16 ? `${saw.held ? "In the hand: " : ""}${one(top.name)}` : saw.things.length ? and(counted(saw.things)) : "I can't tell what this is.");
  const boxes = (saw.own?.items?.some((t) => t.box) ? saw.own.items : saw.things).filter((t) => t.box).slice(0, 14);
  return h(
    "div",
    null,
    h("div", { class: "eye-pic", style: `aspect-ratio:${saw.w}/${saw.h}` }, h("img", { src: r.url, alt: says }), boxes.map((t) => h("i", { style: `left:${t.box![0] * 100}%;top:${t.box![1] * 100}%;width:${t.box![2] * 100}%;height:${t.box![3] * 100}%` }, h("span", null, t.name)))),
    h("p", { class: "eye-says" }, says.charAt(0).toUpperCase() + says.slice(1)),
    h("p", { class: "muted" }, `${list.slice(0, 4).map((t) => `${t.name} ${pct(t)}`).join(" · ")}${saw.own?.items?.length && !saw.own.items[0].box ? ` · ${saw.own.name.split("/").pop()}: ${saw.own.items.slice(0, 3).map((t) => `${t.name} ${pct(t)}`).join(", ")}` : ""} · ${(r.ms / 1000).toFixed(1)} s`),
    saw.problem ? h("p", { class: "cam-error" }, `Your own model didn't run: ${/^\d+$/.test(saw.problem) ? "it needs more memory than this window can have" : saw.problem}.`) : "",
  );
}

/** The models: hers, the one that describes, and the person's own from Hugging Face. */
function models(v: any, again: () => void) {
  const p = v.progress, busy = p?.state === "working";
  const link = h("input", { class: "in", type: "text", placeholder: "huggingface.co/someone/model, or a folder", "aria-label": "Your model: a Hugging Face link or a folder" }) as HTMLInputElement;
  const says = h("div", { class: "eye-found", "aria-live": "polite" });
  const check = async (text = link.value) => {
    if (!text.trim()) return link.focus();
    link.value = text;
    says.replaceChildren(h("p", { class: "muted" }, "Having a look at it…"));
    const f: any = await api.post("eyes/check", { link: text }).catch((e: Error) => ({ ok: false, name: text, why: e.message }));
    if (!f.ok)
      return says.replaceChildren(
        h("p", null, f.why),
        f.instead?.length ? h("p", { class: "muted" }, "The same model, or its nearest relative, in a form that runs here:") : "",
        ...(f.instead ?? []).map((x: any) => h("button", { class: "b small", type: "button", onclick: () => void check(x.id) }, x.id)),
      );
    says.replaceChildren(
      h("p", null, h("b", null, f.name), ` ${f.how === "onnx" ? `${kindOf[f.task] ?? "looks at pictures"}. It runs in ADA's window` : "looks at pictures and talks about them. It runs with Ollama"}, on this computer. ${size(f.bytes)}, licence: ${f.license}.`),
      h("button", { class: "b primary", type: "button", onclick: () => void api.post("eyes/own", { link: text }).then((r: any) => (r.ok ? again() : says.replaceChildren(h("p", null, r.why))), (e: Error) => toast(e.message)) }, "Use this model"),
    );
  };
  link.addEventListener("keydown", (e) => e.key === "Enter" && void check());
  const bar = p && (busy || p.state === "failed") ? h("div", { class: "eye-bar" }, h("p", { class: p.state === "failed" ? "cam-error" : "muted" }, `${p.what}: ${p.text}`), busy ? h("progress", { max: 100, value: p.pct }) : "") : "";
  return h(
    "div",
    null,
    sec(
      "What looks",
      h("p", { class: "muted" }, "Built in: RF-DETR finds people, animals and things; SigLIP 2 puts a name to some 1,700 everyday ones. Both are free models from Hugging Face. They know kinds of things, never who somebody is."),
      h("div", { class: "eye-model" }, h("div", null, h("b", null, "Describing and reading"), h("p", { class: "muted" }, v.teller.here ? `${v.teller.name} is here: I can describe pictures, read labels and answer questions about them.` : `${v.teller.name} (${size(v.teller.bytes)}, Apache 2.0) lets me describe pictures, read labels and answer questions about them.`)), v.teller.here ? h("span", { class: "ok" }, "Ready") : v.teller.ollama ? h("button", { class: "b", type: "button", disabled: busy, onclick: () => void api.post("eyes/teller", {}).then(again) }, "Get it") : h("span", { class: "muted" }, "Needs the local brain (Settings › Brains)")),
    ),
    sec(
      "A model of your own",
      v.own
        ? h("div", { class: "eye-model" }, h("div", null, h("b", null, v.own.name), h("p", { class: "muted" }, `${v.own.how === "onnx" ? `${kindOf[v.own.task] ?? ""}, in ADA's window` : "with Ollama"} · ${size(v.own.bytes)} · licence: ${v.own.license}`)), h("label", { class: "tog" }, h("input", { type: "checkbox", checked: v.useOwn, onchange: (e: Event) => void api.patch("eyes/own", { on: (e.target as HTMLInputElement).checked }).then(again) }), "Use it"), h("button", { class: "ib", type: "button", title: "Remove this model", "aria-label": `Remove ${v.own.name}`, onclick: () => void api.del("eyes/own").then(again) }, icon("trash")))
        : "",
      h("p", { class: "muted" }, "Got a model from Hugging Face? Paste its link, or the folder you saved it in. GGUF models that can see and ONNX models run here; for others I look for the same one in a form that does."),
      h("div", { class: "rowx eye-link" }, link, h("button", { class: "b", type: "button", disabled: busy, onclick: () => void check() }, "Check")),
      says,
      bar,
    ),
  );
}
