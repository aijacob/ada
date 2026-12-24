import { app } from "../main";
import { ACTIONS, GESTURES, type GestureAction } from "../../../src/sight";
import type { CameraSettings } from "./camera";
import { h } from "./dom";

/** Camera: on or off, what she does with it, and what each hand gesture means. */
export function cameraBody(body: HTMLElement, again: () => void) {
  const cam = app.camera;
  const s = cam.settings;
  const live = cam.state === "on" || cam.state === "starting" || cam.state === "paused";
  const set = (patch: Partial<CameraSettings>) => (cam.save(patch), again());
  const tog = (label: string, key: "follow" | "walk" | "gestures" | "expressions" | "tellBrain" | "preview", hint: string, off = false) =>
    h("div", { class: "cam-opt" }, h("label", { class: "tog" }, h("input", { type: "checkbox", checked: s[key], disabled: off, onchange: (e: Event) => set({ [key]: (e.target as HTMLInputElement).checked }) }), label), h("p", { class: "muted" }, hint));

  body.append(
    h(
      "section",
      { class: "sec" },
      h("p", { class: "hint" }, "With the camera on, ADA turns to you, follows your hand, understands a few hand signs and notices your expression."),
      h("div", { class: "rowx" }, h("button", { class: `b ${live ? "" : "primary"}`, type: "button", onclick: () => (live ? cam.off() : void cam.on().then(again)) }, live ? "Turn the camera off" : "Turn the camera on")),
      cam.error ? h("p", { class: "cam-error", role: "alert" }, cam.error) : "",
      h("p", { class: "muted" }, "The pictures never leave this computer and are never saved: each one is looked at once, here, and dropped. A small mirror stays on screen the whole time the camera is on. It turns off when ADA's window is hidden."),
    ),
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Follow"),
      tog("Turn to me and follow my hand", "follow", "Raise a hand and she follows it. Lower it, or hold it still, and she looks back at you."),
      tog("Step to the side with me", "walk", "She moves across the screen as you walk around the room.", !s.follow),
    ),
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Hand signs"),
      tog("Understand my hand signs", "gestures", "Hold a sign still for about a second. A thumbs up can only answer ordinary questions: sending in your name takes a second yes, and paying or deleting for good always needs the spoken code or a click."),
      s.gestures
        ? h(
            "div",
            { class: "cam-map" },
            GESTURES.map((g) =>
              h(
                "label",
                null,
                h("span", null, g.name),
                h("select", { class: "in", onchange: (e: Event) => cam.save({ map: { ...s.map, [g.id]: (e.target as HTMLSelectElement).value as GestureAction } }) }, ACTIONS.map(([v, l]) => h("option", { value: v, selected: s.map[g.id] === v }, l))),
              ),
            ),
          )
        : "",
    ),
    h(
      "section",
      { class: "sec" },
      h("h3", null, "Expressions"),
      tog("Notice my expression", "expressions", "Smile and she brightens; frown and she softens. It sees what a face does, not what you feel."),
      tog("Tell her brain, in one word", "tellBrain", "Adds a word like \"smiling\" to what you say, so her answer can fit. If you use an online brain, that word goes to it. The picture never does.", !s.expressions),
    ),
    h("section", { class: "sec" }, h("h3", null, "Camera"), tog("Show the mirror picture", "preview", "Off leaves only the small sign that the camera is on."), devices()),
  );

  function devices() {
    const box = h("div", { class: "cam-map" });
    void navigator.mediaDevices?.enumerateDevices?.().then((all) => {
      const cams = all.filter((d) => d.kind === "videoinput" && d.label);
      if (cams.length < 2) return;
      box.append(h("label", null, h("span", null, "Which camera"), h("select", { class: "in", onchange: (e: Event) => cam.save({ device: (e.target as HTMLSelectElement).value }) }, h("option", { value: "" }, "The usual one"), cams.map((d) => h("option", { value: d.deviceId, selected: d.deviceId === s.device }, d.label)))));
    });
    return box;
  }
}
