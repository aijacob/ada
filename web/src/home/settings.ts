import { api } from "../app/api";
import { h, icon, toast } from "../app/dom";
import type { HomeCams } from "./view";

/** Settings › Home: find, name, switch and remove things; add cameras. */
interface Dev { id: string; name: string; brand: string; kind: string; room?: string; at: string }
interface Cam { id: string; name: string; how: string; watch: string[] }
const BRAND: Record<string, string> = { hue: "Philips Hue", shelly: "Shelly", shelly2: "Shelly", tasmota: "Tasmota", wled: "WLED", lifx: "LIFX", kasa: "TP-Link Kasa", yeelight: "Yeelight", web: "Web address" };
const WATCH: [string, string][] = [["person", "People"], ["car", "Cars"], ["dog", "Dogs"], ["cat", "Cats"]];

export function homeSettings(cams: HomeCams): HTMLElement[] {
  const camBox = h("div", { class: "home-list" });
  const devBox = h("div", { class: "home-list" });
  const says = h("p", { class: "muted", "aria-live": "polite" });
  const found = h("div");
  const input = (ph: string, type = "text", label = ph) => h("input", { class: "in", type, placeholder: ph, "aria-label": label, autocomplete: "off" }) as HTMLInputElement;
  const act = async (f: () => Promise<any>, ok?: string) => {
    try {
      const v = await f();
      if (v?.cams) draw(v);
      if (ok) toast(ok);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const [name, at, user, pass] = [input("Name, like Front door", "text"), input("192.168.1.20, http://…/snapshot.jpg or rtsp://…", "text", "Address"), input("User name (if it has one)"), input("Password", "password")];
  const add = h("button", { class: "b primary", type: "button", onclick: async () => {
    add.setAttribute("disabled", "");
    add.textContent = "Trying it…";
    await act(async () => {
      const v = await api.post("home/cams", { name: name.value, at: at.value, user: user.value, pass: pass.value, how: /^https?:.*\.(?:jpe?g|cgi|php)|snap|image|picture/i.test(at.value) ? "picture" : "onvif" });
      for (const i of [name, at, user, pass]) i.value = "";
      return v;
    }, "Camera added.");
    add.removeAttribute("disabled");
    add.textContent = "Add camera";
  } }, "Add camera");

  const look = h("button", { class: "b", type: "button", onclick: async () => {
    look.setAttribute("disabled", "");
    says.textContent = "Looking around your network…";
    const t = window.setInterval(() => void api.get("home/finding").then((f) => f.pct && (says.textContent = `Looking around your network… ${f.pct}%`)).catch(() => {}), 1000);
    await act(async () => {
      const r = await api.post("home/find", {});
      says.textContent = r.devices || r.cams.length || r.hue.length ? `Found ${r.devices} new ${r.devices === 1 ? "thing" : "things"} and ${r.cams.length} ${r.cams.length === 1 ? "camera" : "cameras"}.` : "Nothing new answered. Things that only talk to their maker's cloud need Home Assistant.";
      found.replaceChildren(
        ...r.hue.map((b: string) => h("div", { class: "li" }, h("div", { class: "grow" }, h("b", null, "Hue bridge"), h("small", null, "Press the round button on it, then Connect.")), h("button", { class: "b small", type: "button", onclick: () => void act(async () => (await api.post("home/hue", { at: b }), api.get("home")), "Hue is connected.") }, "Connect"))),
        ...r.cams.map((c: { at: string; name: string }) => h("div", { class: "li" }, h("div", { class: "grow" }, h("b", null, c.name), h("small", null, c.at)), h("button", { class: "b small", type: "button", onclick: () => { name.value ||= c.name; at.value = c.at; user.focus(); } }, "Use"))),
      );
      return api.get("home");
    });
    clearInterval(t);
    look.removeAttribute("disabled");
  } }, "Find things at home");

  const [wn, won, woff] = [input("Name, like Coffee machine"), input("Address for on"), input("Address for off")];

  function draw(v: { cams: Cam[]; devices: Dev[] }) {
    camBox.replaceChildren(
      ...(v.cams.length ? v.cams.map((c) => h("div", { class: "home-item" },
        h("div", { class: "rowx" }, h("input", { class: "in grow", value: c.name, "aria-label": "Camera name", onchange: (e: Event) => void act(() => api.patch(`home/cams/${c.id}`, { name: (e.target as HTMLInputElement).value })) }), h("button", { class: "b small", type: "button", onclick: () => cams.show([c]) }, "View"), c.how === "ha" ? h("small", { class: "muted" }, "Home Assistant") : h("button", { class: "ib", type: "button", title: `Remove ${c.name}`, "aria-label": `Remove ${c.name}`, onclick: () => void act(() => api.del(`home/cams/${c.id}`)) }, icon("trash"))),
        h("div", { class: "rowx home-watch" }, h("small", { class: "muted" }, "Tell me when I see"), ...WATCH.map(([id, l]) => h("label", { class: "tog" }, h("input", { type: "checkbox", checked: c.watch.includes(id), onchange: (e: Event) => { c.watch = (e.target as HTMLInputElement).checked ? [...c.watch, id] : c.watch.filter((x) => x !== id); void act(() => api.patch(`home/cams/${c.id}`, { watch: c.watch })); } }), l))),
      )) : [h("p", { class: "muted" }, "No cameras yet.")]),
    );
    devBox.replaceChildren(
      ...(v.devices.length ? v.devices.map((d) => h("div", { class: "home-item rowx" },
        h("input", { class: "in grow", value: d.name, "aria-label": "Name", onchange: (e: Event) => void act(() => api.patch(`home/devices/${encodeURIComponent(d.id)}`, { name: (e.target as HTMLInputElement).value })) }),
        h("input", { class: "in room", value: d.room ?? "", placeholder: "Room", "aria-label": "Room", onchange: (e: Event) => void act(() => api.patch(`home/devices/${encodeURIComponent(d.id)}`, { room: (e.target as HTMLInputElement).value })) }),
        h("small", { class: "muted" }, BRAND[d.brand] ?? d.brand),
        h("button", { class: "b small", type: "button", onclick: () => void act(() => api.post(`home/devices/${encodeURIComponent(d.id)}/set`, {})) }, "Switch"),
        h("button", { class: "ib", type: "button", title: `Remove ${d.name}`, "aria-label": `Remove ${d.name}`, onclick: () => void act(() => api.del(`home/devices/${encodeURIComponent(d.id)}`)) }, icon("trash")),
      )) : [h("p", { class: "muted" }, "Nothing yet.")]),
    );
    void cams.refresh();
  }
  void act(() => api.get("home"));

  return [
    h("section", { class: "sec" }, h("h3", null, "Cameras at home"),
      h("p", { class: "muted" }, "CCTV and door cameras that support ONVIF, give a picture at a web address, or stream RTSP. Say “show me the front door”, “is anyone at the gate?” or “tell me when someone's at the front door”. Pictures stay on this computer. ADA can tell that somebody is there, never who."),
      camBox,
      h("div", { class: "home-add" }, name, at, user, pass, add),
      h("p", { class: "muted" }, "The user name and password are the camera's own (often set in its app). They are kept on this computer only. The first RTSP camera downloads a video reader (ffmpeg, about 30 MB)."),
    ),
    h("section", { class: "sec" }, h("h3", null, "Lights, plugs and switches"),
      h("p", { class: "muted" }, "Philips Hue, Shelly, Tasmota, WLED, LIFX, TP-Link Kasa and Yeelight are spoken to directly, on your network, with no cloud. Then: “turn off the bedroom lights”, “dim the lamp to 30 percent”, “make the desk light blue”. Everything else works through Home Assistant, below."),
      h("div", { class: "rowx" }, look), says, found, devBox,
      h("details", null, h("summary", null, "Add something by its web address"), h("div", { class: "home-add" }, wn, won, woff, h("button", { class: "b", type: "button", onclick: () => void act(async () => { const v = await api.post("home/devices", { name: wn.value, on: won.value, off: woff.value }); wn.value = won.value = woff.value = ""; return v; }, "Added.") }, "Add"))),
    ),
  ];
}
