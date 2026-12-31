import { app, renderScenes, setUsage, switchScene, tokens, type Character } from "../main";
import { api } from "./api";
import { $, debounce, h, icon, store, toast } from "./dom";
import { IN_WINDOW_MODELS } from "./webllm";
import { KOKORO_VOICES, kokoro } from "./kokoro";
import { teachNameControl } from "./wakename";
import { lookBody } from "./lookpanel";
import { mindPanel } from "./mindpanel";
import { CAMERA_TABS } from "./camerapanel";
import { dayPanel, daySettings, follow, homePhoneSettings } from "./daypanels";
import { voiceIdControl } from "./voiceid";
import { voiceTrainControl } from "./voicetrain";
import { normWords } from "../../../src/voice/words";
import { discordSettings } from "./discordpanel";
import { carePanel } from "../ollie/carepanel";

/* ---------------- drawer shell ---------------- */

const drawer = h("aside", { class: "drawer", "aria-label": "Panel" });
document.body.append(drawer);
let current: string | null = null;
let onClose: (() => void) | null = null;

export const panelOpen = () => drawer.classList.contains("open");

export function closePanel() {
  drawer.classList.remove("open");
  document.body.classList.remove("panel-open");
  app.stage.setInset(0);
  window.dispatchEvent(new Event("ada-layout"));
  window.dispatchEvent(new Event("ada-panel-closed"));
  current = null;
  onClose?.();
  onClose = null;
  document.querySelectorAll(".ib.on").forEach((b) => b.getAttribute("title")?.startsWith("Cortex") || b.classList.contains("keeps") || b.classList.remove("on"));
}

export function shell(title: string, tabs: [string, string][], active: string, render: (tab: string, body: HTMLElement) => void | Promise<void>) {
  const body = h("div", { class: "body" });
  const tabEls = tabs.map(([id, label]) =>
    h("button", { class: `tab ${id === active ? "on" : ""}`, onclick: () => select(id) }, label),
  );
  const select = (id: string) => {
    tabEls.forEach((t, i) => t.classList.toggle("on", tabs[i][0] === id));
    body.replaceChildren();
    void render(id, body);
    body.scrollTop = 0;
  };
  drawer.replaceChildren(
    h("header", null, h("h2", null, title), h("button", { class: "ib", "aria-label": "Close", onclick: closePanel }, icon("close"))),
    ...(tabs.length > 1 ? [h("nav", { class: `tabs ${tabs.length > 6 ? "many" : ""}` }, tabEls)] : []),
    body,
  );
  select(active);
  drawer.classList.add("open");
  if (window.innerWidth > 900) document.body.classList.add("panel-open");
  app.stage.setInset(window.innerWidth > 900 ? drawer.getBoundingClientRect().width || 480 : 0);
  window.dispatchEvent(new Event("ada-layout"));
}

/** `stay`: asked for by voice, so a panel that is open already stays open. */
export function openPanel(name: string, tab?: string, stay = false) {
  if (current === name && panelOpen() && !tab) return stay ? undefined : closePanel();
  onClose?.();
  onClose = null;
  current = name;
  // skills had a tab in the console once
  if (name === "console" && tab === "skills") return mindPanel("skills");
  if (name === "studio") studio(tab);
  else if (name === "memory") memory();
  else if (name === "commands") commands();
  else if (name === "console") consolePanel(tab);
  else if (name === "day") dayPanel(tab);
  else if (name === "care") carePanel(tab);
  else if (name === "mind") mindPanel(tab);
  else if (name === "look") drawnPanel("Look", "look", lookBody);
  else if (name === "camera") cameraPanel(tab);
  else settings(tab);
}

/** The camera started or stopped while its panel is open: draw it again. */
export function refreshPanel(name: string) {
  if (current === name) redraw?.();
}
let redraw: (() => void) | null = null;

/** A panel that draws itself again after each choice. */
/** Camera: following and hand signs, your hand as the mouse, and recognising things. */
function cameraPanel(tab?: string) {
  shell("Camera", CAMERA_TABS.map(([id, title]): [string, string] => [id, title]), CAMERA_TABS.some(([id]) => id === tab) ? tab! : "camera", (at, body) => {
    const fill = CAMERA_TABS.find(([id]) => id === at)![2];
    const draw = () => {
      const top = body.scrollTop;
      body.replaceChildren();
      fill(body, draw);
      body.scrollTop = top;
    };
    redraw = draw;
    draw();
  });
}
function drawnPanel(title: string, id: string, fill: (body: HTMLElement, again: () => void) => void) {
  shell(title, [[id, title]], id, (_t, body) => {
    const draw = () => {
      // drawn again after a choice, without losing your place in the list
      const at = body.scrollTop;
      body.replaceChildren();
      fill(body, draw);
      body.scrollTop = at;
    };
    redraw = draw;
    draw();
  });
}

/* ---------------- form helpers ---------------- */

export const field = (label: string, control: HTMLElement, hint?: string) => h("label", { class: "f" }, h("span", null, label), control, hint ? h("small", { class: "muted" }, hint) : null);
export const text = (value: string, oninput: (v: string) => void, attrs: Record<string, any> = {}) => h("input", { type: "text", value: value ?? "", oninput: (e: Event) => oninput((e.target as HTMLInputElement).value), ...attrs });
const area = (value: string, oninput: (v: string) => void, rows = 3) => h("textarea", { rows, value: value ?? "", oninput: (e: Event) => oninput((e.target as HTMLTextAreaElement).value) });
export const select = (value: string, options: [string, string][], onchange: (v: string) => void) =>
  h("select", { onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) }, options.map(([v, l]) => h("option", { value: v, selected: v === value }, l)));
export const toggle = (label: string, checked: boolean, onchange: (v: boolean) => void) =>
  h("label", { class: "tog" }, h("input", { type: "checkbox", checked, onchange: (e: Event) => onchange((e.target as HTMLInputElement).checked) }), label);
function range(label: string, value: number, onchange: (v: number) => void, min = 0, max = 1, step = 0.01) {
  const out = h("output", null, value.toFixed(2));
  return h(
    "div",
    { class: "range" },
    h("span", null, label),
    h("input", { type: "range", min, max, step, value, oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = v.toFixed(2); onchange(v); } }),
    out,
  );
}
export const sec = (title: string, hint: string | null, ...kids: any[]) => h("section", { class: "sec" }, h("h3", null, title), hint ? h("p", { class: "hint" }, hint) : null, ...kids);
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export async function saveConfig(patch: any, msg = "Saved.") {
  try {
    const r = await api.put("config", patch);
    app.config = r.config;
    toast(msg);
    await app.refresh();
  } catch (e) {
    toast(`Couldn't save: ${(e as Error).message}`);
  }
}

/* ---------------- Studio ---------------- */

const TOOL_LABELS: Record<string, string> = {
  remember: "Remember", recall: "Recall", forget: "Forget", handoff: "Hand off", consult: "Consult others", get_time: "Time",
  find_files: "Find files", list_folder: "List folders", read_file: "Read files", open_file: "Open files", open_app: "Open apps",
  open_url: "Open websites", web_search: "Web search", read_webpage: "Read web pages", calendar: "Calendar", check_email: "Check email",
  read_email: "Read email", send_email: "Send email", send_whatsapp: "WhatsApp", find_contact: "Contacts", add_contact: "Save a contact", system_info: "System info", get_weather: "Weather",
};

function studio(tab = "characters") {
  let editing: Character | null = null;
  const restoreCast = () => app.showCast(undefined, true);
  onClose = restoreCast;
  shell("Studio", [["characters", "Characters"], ["scenes", "Scenes"]], tab, (t, body) => (t === "scenes" ? scenesTab(body) : charactersTab(body)));

  function charactersTab(body: HTMLElement) {
    const list = h("div", { class: "charlist" });
    const form = h("div");
    const pick = (c: Character) => {
      editing = clone(c);
      [...list.children].forEach((b) => b.classList.toggle("on", (b as HTMLElement).dataset.id === c.id));
      // preview the character alone on stage while editing
      app.showCast([editing], true);
      renderForm();
    };
    const renderList = () => {
      list.replaceChildren(
        ...app.characters.map((c) =>
          h("button", { class: `cb ${editing?.id === c.id ? "on" : ""}`, "data-id": c.id, onclick: () => pick(c) }, h("i", { style: { background: `radial-gradient(circle, ${c.appearance.palette.core}, ${c.appearance.palette.primary} 55%, ${c.appearance.palette.accent})` } }), c.name),
        ),
        h("button", { class: "cb", onclick: () => newCharacter() }, icon("plus"), "New"),
      );
    };
    const newCharacter = () => {
      const base = clone(app.char("ada") ?? app.characters[0]);
      const n = app.characters.length + 1;
      base.id = `character-${Date.now().toString(36).slice(-4)}`;
      base.name = `Ally ${n}`;
      base.tagline = "";
      base.bundled = false;
      base.persona.greeting = `Hello, I'm ${base.name}.`;
      base.appearance.palette.primary = ["#ff6b3d", "#3dd6ff", "#c8ff3d", "#ff3df0"][n % 4];
      app.characters.push(base);
      renderList();
      pick(base);
    };
    const preview = debounce(() => editing && app.stage.rebuild(editing.id, clone(editing.appearance)), 90);

    function renderForm() {
      const c = editing!;
      const a = c.appearance;
      const brains: [string, string][] = [["", "Use the chain (recommended)"], ...((app.config?.brains ?? []) as any[]).map((b) => [b.id, b.label] as [string, string])];
      form.replaceChildren(
        sec(
          "Identity",
          null,
          h("div", { class: "two" }, field("Name", text(c.name, (v) => (c.name = v))), field("Id", text(c.id, (v) => (c.id = v.toLowerCase().replace(/[^a-z0-9-]/g, "")), { disabled: !!app.char(c.id) && app.characters.some((x) => x.id === c.id && x !== editing) || c.bundled }))),
          field("Tagline", text(c.tagline, (v) => (c.tagline = v))),
        ),
        sec(
          "Persona",
          "Who they are and how they talk. This is their whole personality.",
          field("Role", text(c.persona.role, (v) => (c.persona.role = v))),
          field("Description", area(c.persona.description, (v) => (c.persona.description = v), 4)),
          field("Traits", text(c.persona.traits.join(", "), (v) => (c.persona.traits = v.split(",").map((s) => s.trim()).filter(Boolean))), "comma separated"),
          field("Speaking style", area(c.persona.speakingStyle, (v) => (c.persona.speakingStyle = v), 2)),
          field("Knows most about", text(c.persona.expertise.join(", "), (v) => (c.persona.expertise = v.split(",").map((s) => s.trim()).filter(Boolean))), "used to pick who answers in multi-character scenes"),
          field("Boundaries", area(c.persona.boundaries, (v) => (c.persona.boundaries = v), 2)),
          field("Greeting", text(c.persona.greeting, (v) => (c.persona.greeting = v))),
        ),
        sec(
          "Look",
          "Changes show live on the stage.",
          h(
            "div",
            { class: "two" },
            field("Build", select(a.build, [["feminine", "Feminine"], ["masculine", "Masculine"], ["neutral", "Neutral"]], (v) => ((a.build = v), preview()))),
            field("Hair", select(a.hair, [["long", "Long"], ["flow", "Flowing"], ["bob", "Bob"], ["short", "Short"], ["bun", "Bun"], ["none", "None"]], (v) => ((a.hair = v), preview()))),
          ),
          range("Hair length", a.hairLength, (v) => ((a.hairLength = v), preview())),
          range("Hair volume", a.hairVolume, (v) => ((a.hairVolume = v), preview())),
          range("Shoulders", a.shoulderWidth, (v) => ((a.shoulderWidth = v), preview())),
          range("Head size", a.headSize, (v) => ((a.headSize = v), preview())),
          range("Glow", a.glow, (v) => ((a.glow = v), preview())),
          range("Wind in the hair", a.wind ?? 0.5, (v) => { a.wind = v; const f = app.stage.get(c.id); if (f) f.wind = v; }),
          range("Particles", a.dust, (v) => ((a.dust = v), preview())),
          h("div", { class: "rowx" }, toggle("Halo", a.halo, (v) => ((a.halo = v), preview()))),
          h(
            "div",
            { class: "swatches" },
            (["core", "primary", "accent", "background"] as const).map((k) =>
              h("label", { class: "sw" }, h("input", { type: "color", value: a.palette[k], oninput: (e: Event) => ((a.palette[k] = (e.target as HTMLInputElement).value), preview(), app.stage.setPaletteFrom(a)) }), k),
            ),
          ),
          h("details", null, h("summary", { class: "muted" }, "Custom silhouette (SVG paths)"), field("Paste SVG path data, one path per line. Replaces the generated body.", area((a.svgPaths ?? []).join("\n"), (v) => ((a.svgPaths = v.split("\n").map((s) => s.trim()).filter(Boolean)), preview()), 4))),
          h("div", { class: "rowx" }, h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.dismiss() || setTimeout(() => app.stage.get(c.id)?.summon(), 300) }, "Replay the weave"), h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.doGesture("nod") }, "Nod"), h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.look("left") }, "Look left"), h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.setMood("joy") }, "Joy"), h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.doGesture("hair") }, "Toss hair"), h("button", { class: "b small", onclick: () => app.stage.get(c.id)?.doGesture("lean-right") }, "Lean")),
        ),
        sec(
          "Voice",
          null,
          h("div", { class: "two" }, field("Engine", select(c.voice.engine, [["kokoro", "Natural voice (free, runs here)"], ["lively", "Living voice: laughs and sighs (free, runs here)"], ["browser", "Browser voice (free)"], ["openai", "OpenAI voice"], ["elevenlabs", "ElevenLabs"]], (v) => ((c.voice.engine = v as any), v === "kokoro" && !/^[ab][fm]_/.test(c.voice.voice) && (c.voice.voice = "af_heart"), v === "lively" && !LIVING.some(([x]) => x === c.voice.voice) && (c.voice.voice = c.id === "mint" ? "emma" : "grace"), (voiceBox.replaceChildren(voiceInput(c)))))), field("Voice", (voiceBox.replaceChildren(voiceInput(c)), voiceBox))),
          range("Rate", c.voice.rate, (v) => (c.voice.rate = v), 0.5, 2),
          range("Pitch", c.voice.pitch, (v) => (c.voice.pitch = v), 0, 2),
          h("button", { class: "b small", onclick: () => (app.speaker.unlock(), app.speaker.say(c.id, c.persona.greeting, c.voice)) }, icon("play"), " Test voice"),
        ),
        sec(
          "Brain",
          "Pin this character to one brain, or let the chain decide.",
          h("div", { class: "two" }, field("Brain", select(c.model?.provider ?? "", brains, (v) => (c.model = { ...(c.model ?? {}), provider: v || undefined }))), field("Model override", text(c.model?.model ?? "", (v) => (c.model = { ...(c.model ?? {}), model: v || undefined }), { placeholder: "optional" }))),
          range("Temperature", c.model?.temperature ?? 0.8, (v) => (c.model = { ...(c.model ?? {}), temperature: v }), 0, 1.5),
        ),
        sec("Memory", null, toggle("Long-term memory", c.memory.enabled, (v) => (c.memory.enabled = v)), toggle("Share what I learn with others on stage", c.memory.shareWithScene, (v) => (c.memory.shareWithScene = v))),
        sec(
          "Abilities",
          "What this character is allowed to do.",
          h(
            "div",
            { class: "chips" },
            Object.entries(TOOL_LABELS).map(([id, label]) =>
              h("button", { class: `chip ${c.tools.includes(id) ? "on" : ""}`, onclick: (e: Event) => { c.tools = c.tools.includes(id) ? c.tools.filter((t) => t !== id) : [...c.tools, id]; (e.target as HTMLElement).classList.toggle("on"); } }, label),
            ),
          ),
        ),
        h(
          "div",
          { class: "rowx" },
          h("button", { class: "b primary", onclick: save }, "Save character"),
          h("button", { class: "b", onclick: () => { const d = clone(c); d.id = `${c.id}-copy`.slice(0, 40); d.name = `${c.name} copy`; d.bundled = false; app.characters.push(d); renderList(); pick(d); } }, "Duplicate"),
          h("button", { class: "b danger", onclick: remove }, c.bundled ? "Reset to original" : "Delete"),
        ),
      );
    }

    async function save() {
      const c = editing!;
      try {
        const saved = await api.put(`characters/${c.id}`, c);
        toast(`${saved.name} saved.`);
        await app.refresh();
        editing = clone(app.char(saved.id)!);
        renderList();
      } catch (e) {
        toast(`Couldn't save: ${(e as Error).message}`);
      }
    }
    async function remove() {
      const c = editing!;
      if (!confirm(c.bundled ? `Reset ${c.name} to the original?` : `Delete ${c.name}?`)) return;
      try {
        await api.del(`characters/${c.id}`);
      } catch {
        /* never saved */
      }
      await app.refresh();
      editing = null;
      renderList();
      const first = app.characters[0];
      if (first) pick(first);
    }

    body.append(list, form);
    renderList();
    const start = app.char(app.cast()[0]?.id ?? "") ?? app.characters[0];
    if (start) pick(start);
  }

  /** the field for the voice changes with the engine */
  const voiceBox = h("div");
  function voiceInput(c: Character) {
    if (c.voice.engine === "lively") return h("div", null, select(c.voice.voice, LIVING, (v) => (c.voice.voice = v)), app.living.installed ? null : h("p", { class: "hint" }, `Saving gets it once, ${Math.round((app.living.size ?? 425e6) / 1e6)} MB. English. It has a pace of its own, so rate and pitch don't change it.`));
    const id = `voices-${c.id}`;
    const natural = KOKORO_VOICES.map(([v, label]) => h("option", { value: v }, label));
    const list = h("datalist", { id }, ...natural, ...("speechSynthesis" in window ? speechSynthesis.getVoices() : []).map((v) => h("option", { value: v.name })));
    const inp = text(c.voice.voice, (v) => (c.voice.voice = v), { placeholder: "name, or fragments like Aria|Samantha" });
    inp.setAttribute("list", id);
    return h("div", null, inp, list);
  }

  function scenesTab(body: HTMLElement) {
    app.showCast(undefined, true);
    const render = () => {
      body.replaceChildren(
        sec("Scenes", "Who is on stage together, and how they decide who answers.", ...app.scenes.map((s) => sceneCard(s))),
        h("button", { class: "b", onclick: () => { app.scenes.push({ id: `scene-${Date.now().toString(36).slice(-4)}`, name: "New scene", characters: [app.characters[0].id], mode: "auto", maxSpeakers: 2 }); render(); } }, icon("plus"), " New scene"),
      );
    };
    const sceneCard = (s0: any) => {
      const s = clone(s0);
      return h(
        "div",
        { class: "card" },
        field("Name", text(s.name, (v) => (s.name = v))),
        h("span", { class: "muted" }, "On stage (click in the order they should stand)"),
        h(
          "div",
          { class: "chips", style: { margin: "6px 0 10px" } },
          app.characters.map((c) =>
            h("button", { class: `chip ${s.characters.includes(c.id) ? "on" : ""}`, onclick: (e: Event) => { s.characters = s.characters.includes(c.id) ? s.characters.filter((x: string) => x !== c.id) : [...s.characters, c.id].slice(0, 4); (e.target as HTMLElement).classList.toggle("on", s.characters.includes(c.id)); } }, c.name),
          ),
        ),
        h(
          "div",
          { class: "two" },
          field("Who answers", select(s.mode, [["direct", "Whoever I'm talking to"], ["auto", "Best fit for the question"], ["roundtable", "Everyone, in turn"]], (v) => (s.mode = v))),
          field("Speakers per turn", select(String(s.maxSpeakers), [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]], (v) => (s.maxSpeakers = Number(v)))),
        ),
        h(
          "div",
          { class: "rowx" },
          h("button", { class: "b primary small", onclick: async () => { try { await api.post("scenes", s); await app.refresh(); renderScenes(); toast("Scene saved."); switchScene(s.id); } catch (e) { toast((e as Error).message); } } }, "Save & open"),
          h("button", { class: "b small danger", onclick: async () => { await api.del(`scenes/${s.id}`).catch(() => 0); await app.refresh(); render(); } }, "Delete"),
        ),
      );
    };
    render();
  }
}

/* ---------------- Memory ---------------- */

function memory() {
  shell("Memory", [], "all", async (_t, body) => {
    let scope = "";
    let q = "";
    const listEl = h("div");
    const scopes: [string, string][] = [["", "Everything"], ["shared", "Shared"], ...app.characters.map((c) => [`character:${c.id}`, `${c.name} only`] as [string, string])];
    const load = async () => {
      const items: any[] = await api.get(`memory?${new URLSearchParams({ ...(scope ? { scope } : {}), ...(q ? { q } : {}) })}`);
      listEl.replaceChildren(
        items.length ? h("p", { class: "muted" }, `${items.length} memories`) : h("p", { class: "muted" }, "Nothing here yet. Talk to ADA and she'll remember what matters."),
        ...items.map((m) => {
          const t = h("div", { class: "txt", contenteditable: "true", spellcheck: "false" }, m.text);
          t.addEventListener("blur", () => t.textContent !== m.text && api.patch(`memory/${m.id}`, { text: t.textContent }).then(() => toast("Updated.")));
          const who = m.scope === "shared" ? "shared" : app.char(m.scope.slice(10))?.name ?? m.scope;
          return h(
            "div",
            { class: "mem" },
            h(
              "div",
              { style: { flex: "1" } },
              t,
              h(
                "div",
                { class: "meta" },
                h("span", { class: `pill ${m.kind === "pinned" ? "ok" : m.kind === "insight" ? "warn" : ""}` }, m.kind),
                h("span", { class: "pill" }, who),
                h("span", { class: "pill" }, `importance ${m.importance}`),
                h("span", { class: "pill" }, new Date(m.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })),
              ),
            ),
            h(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "4px" } },
              h("button", { class: "ib", title: m.kind === "pinned" ? "Unpin" : "Pin: always remember", onclick: async () => { await api.patch(`memory/${m.id}`, { kind: m.kind === "pinned" ? "fact" : "pinned" }); void load(); } }, icon("pin")),
              h("button", { class: "ib", title: "Forget", onclick: async () => { await api.del(`memory/${m.id}`); void load(); } }, icon("trash")),
            ),
          );
        }),
      );
    };
    const addText = h("input", { class: "in", placeholder: "Teach ADA something, e.g. My sister Neha is doing her LLM" });
    const mcfg = clone(app.config.memory);
    body.append(
      h(
        "div",
        { class: "rowx", style: { marginBottom: "10px" } },
        h("input", { class: "in", placeholder: "Search memories", style: { flex: "1" }, oninput: debounce((e: Event) => ((q = (e.target as HTMLInputElement).value), void load()), 250) }),
        select("", scopes, (v) => ((scope = v), void load())),
      ),
      h(
        "form",
        { class: "rowx", style: { marginBottom: "14px" }, onsubmit: async (e: Event) => { e.preventDefault(); if (!addText.value.trim()) return; await api.post("memory", { text: addText.value, scope: scope || "shared", kind: "pinned" }); addText.value = ""; toast("Pinned to memory."); void load(); } },
        addText,
        h("button", { class: "b" }, "Add"),
      ),
      listEl,
      h(
        "details",
        { style: { marginTop: "18px" } },
        h("summary", { class: "muted" }, "Memory settings, export and import"),
        h(
          "div",
          { style: { marginTop: "10px" } },
          toggle("Memory on", mcfg.enabled, (v) => (mcfg.enabled = v)),
          field("How memories are matched", select(mcfg.embedder, [["auto", "Best available (model embeddings when connected)"], ["local", "Local only (never leaves this PC)"], ["provider", "Model embeddings"]], (v) => (mcfg.embedder = v))),
          h("div", { class: "two" }, field("Recall per reply", h("input", { type: "number", min: 1, max: 20, value: mcfg.recallK, oninput: (e: Event) => (mcfg.recallK = Number((e.target as HTMLInputElement).value)) })), field("Reflect after N new memories", h("input", { type: "number", min: 3, max: 100, value: mcfg.reflectEvery, oninput: (e: Event) => (mcfg.reflectEvery = Number((e.target as HTMLInputElement).value)) }))),
          h(
            "div",
            { class: "rowx" },
            h("button", { class: "b small primary", onclick: () => saveConfig({ memory: mcfg }) }, "Save settings"),
            h("a", { class: "b small", href: "/api/memory/export", download: "ada-memory.json" }, "Export"),
            h("label", { class: "b small" }, "Import", h("input", { type: "file", accept: "application/json", hidden: true, onchange: async (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return; const r = await api.post("memory/import", JSON.parse(await f.text())); toast(`Imported ${r.imported}.`); void load(); } })),
            h("button", { class: "b small danger", onclick: async () => { if (confirm("Forget everything? This cannot be undone.") && confirm("Really erase all memories?")) { await api.del("memory"); void load(); } } }, "Forget everything"),
          ),
        ),
      ),
    );
    await load();
  });
}

/* ---------------- Commands ---------------- */

const ACTIONS: Record<string, { label: string; args: string[] }> = {
  open_app: { label: "Open an app", args: ["name"] },
  open_url: { label: "Open a website", args: ["url"] },
  open_file: { label: "Open a file", args: ["path"] },
  send_whatsapp: { label: "Send a WhatsApp", args: ["to", "text"] },
  send_email: { label: "Send an email", args: ["to", "subject", "body"] },
  calendar: { label: "Read calendar", args: ["range"] },
  check_email: { label: "Check email", args: ["unread", "query"] },
  web_search: { label: "Search the web", args: ["query"] },
  read_webpage: { label: "Read a web page", args: ["url"] },
  find_files: { label: "Find files", args: ["query"] },
  say: { label: "Say something", args: ["text"] },
  wait: { label: "Wait", args: ["ms"] },
  mood: { label: "Change mood", args: ["value"] },
  look: { label: "Look", args: ["value"] },
  system_info: { label: "System info", args: [] },
  get_time: { label: "Tell the time", args: [] },
  briefing: { label: "Give the briefing", args: [] },
  get_news: { label: "Read the headlines", args: ["topic"] },
  lists: { label: "Use a list", args: ["action", "list", "items", "query"] },
  smart_home: { label: "Smart home", args: ["command"] },
  my_day: { label: "Ask about my day", args: ["ask"] },
  birthdays: { label: "Birthdays", args: ["action", "who", "date"] },
  tell_joke: { label: "Tell a joke", args: ["kind"] },
  my_server: { label: "My Discord server", args: [] },
  set_reminder: { label: "Set a reminder", args: ["text", "in_minutes", "time"] },
};

function commands() {
  shell("Commands", [], "all", (_t, body) => {
    const cmds: any[] = clone(app.config.commands ?? []);
    const apps = Object.keys(app.config.hands?.apps ?? {});
    const testIn = h("input", { class: "in", placeholder: "Try a phrase, e.g. message Gautham on whatsapp saying I'm late" });
    const testOut = h("div", { class: "muted", style: { marginTop: "6px" } });
    const listEl = h("div");
    const render = () =>
      listEl.replaceChildren(
        ...cmds.map((c, i) =>
          h(
            "div",
            { class: "card" },
            h("div", { class: "head" }, h("strong", null, c.phrases[0] ?? "(no phrase)"), toggle("on", c.enabled, (v) => (c.enabled = v)), h("button", { class: "ib", title: "Delete", onclick: () => (cmds.splice(i, 1), render()) }, icon("trash"))),
            field("Phrases (one per line, {slots} capture words)", area(c.phrases.join("\n"), (v) => (c.phrases = v.split("\n").map((s) => s.trim()).filter(Boolean)), Math.max(2, c.phrases.length))),
            h("span", { class: "muted" }, "Steps, in order"),
            ...c.steps.map((st: any, j: number) =>
              h(
                "div",
                { class: "card", style: { margin: "6px 0", padding: "10px" } },
                h(
                  "div",
                  { class: "head" },
                  select(st.action, Object.entries(ACTIONS).map(([k, v]) => [k, v.label]), (v) => ((st.action = v), (st.args = {}), render())),
                  h("button", { class: "ib", title: "Remove step", onclick: () => (c.steps.splice(j, 1), render()) }, icon("close")),
                ),
                ...(ACTIONS[st.action]?.args ?? []).map((k) =>
                  k === "name" && st.action === "open_app"
                    ? field("app", select(st.args[k] ?? "", [["", "choose…"], ...apps.map((a) => [a, a] as [string, string])], (v) => (st.args[k] = v)))
                    : field(k, text(st.args[k] ?? "", (v) => (st.args[k] = v), { placeholder: k === "range" ? "today, tomorrow, week, next" : k === "unread" ? "true or false" : k === "ms" ? "1000" : "{slot} or text" })),
                ),
              ),
            ),
            h("button", { class: "b small", onclick: () => (c.steps.push({ action: "say", args: { text: "" } }), render()) }, icon("plus"), " Add step"),
            field("Spoken reply (leave empty to describe the results)", text(c.reply, (v) => (c.reply = v))),
          ),
        ),
      );
    body.append(
      sec(
        "Your voice commands",
        "Commands run exactly as written, before any AI, so they never misfire. Use {name}, {text} or any {word} to capture part of what you say. Sending messages always asks you first.",
        h("form", { class: "rowx", onsubmit: async (e: Event) => { e.preventDefault(); await saveConfig({ commands: cmds }, "Commands saved."); const r = await api.post("commands/test", { text: testIn.value }); testOut.textContent = r.matched ? `Matches “${r.phrase}” ${Object.keys(r.slots).length ? `with ${Object.entries(r.slots).map(([k, v]) => `${k} = “${v}”`).join(", ")}` : ""}` : "No command matches; ADA's brain will handle it."; } }, testIn, h("button", { class: "b" }, "Test")),
        testOut,
      ),
      listEl,
      h(
        "div",
        { class: "rowx" },
        h("button", { class: "b", onclick: () => (cmds.unshift({ id: `cmd-${Date.now().toString(36)}`, enabled: true, phrases: ["open spotify"], steps: [{ action: "open_app", args: { name: "spotify" } }], reply: "Opening Spotify." }), render()) }, icon("plus"), " New command"),
        h("button", { class: "b primary", onclick: () => saveConfig({ commands: cmds }, "Commands saved.") }, "Save commands"),
      ),
    );
    render();
  });
}

/* ---------------- Settings ---------------- */

function settings(tab = "brains") {
  shell(
    "Settings",
    [["brains", "Brains"], ["voice", "Voice"], ["hands", "Hands"], ["apps", "Apps"], ["contacts", "Contacts"], ["day", "Day"], ["home", "Home & phone"], ["discord", "Discord"], ["platform", "Platform"], ["troubleshoot", "Troubleshoot"], ["about", "About"]],
    tab,
    (t, body) => ({ brains: brainsTab, voice: voiceTab, hands: handsTab, apps: appsTab, contacts: contactsTab, day: daySettings, home: homePhoneSettings, discord: (b: HTMLElement) => void discordSettings(b).then((f) => follow(f ?? null)), platform: platformTab, troubleshoot: troubleshootTab, about: aboutTab } as any)[t](body),
  );
}

function brainsTab(body: HTMLElement) {
  const brains: any[] = clone(app.config.brains);
  const listEl = h("div");
  const render = () =>
    listEl.replaceChildren(
      ...brains.map((b, i) => {
        const status = h("span", { class: "muted" });
        const models = h("datalist", { id: `models-${b.id}` });
        const modelIn = text(b.model, (v) => (b.model = v));
        modelIn.setAttribute("list", `models-${b.id}`);
        const fields =
          b.kind === "offline"
            ? [h("p", { class: "muted" }, "Always last. Understands introductions, memory, time and your commands, with no model at all.")]
            : b.kind === "browser"
              ? [h("p", { class: "muted" }, "Uses the model loaded below in this window.")]
              : [
                  b.kind === "openai" ? field("Server", text(b.baseUrl, (v) => (b.baseUrl = v))) : null,
                  h("div", { class: "two" }, field("Key", h("input", { type: "password", value: b.apiKey, placeholder: /127\.0\.0\.1|localhost/.test(b.baseUrl) ? "not needed" : "paste key", oninput: (e: Event) => (b.apiKey = (e.target as HTMLInputElement).value) })), field("Model", h("div", null, modelIn, models))),
                  h("div", { class: "rowx" }, toggle("Can use tools", b.tools, (v) => (b.tools = v)), h("span", { class: "muted" }, "Timeout"), h("input", { class: "in", type: "number", style: { width: "70px" }, value: b.timeout, oninput: (e: Event) => (b.timeout = Number((e.target as HTMLInputElement).value)) }), h("span", { class: "muted" }, "s")),
                ];
        return h(
          "div",
          { class: "card" },
          h(
            "div",
            { class: "head" },
            h("span", { class: "pill" }, `${i + 1}`),
            h("strong", null, b.label),
            toggle("", b.enabled, (v) => (b.enabled = v)),
            b.kind !== "offline" ? h("button", { class: "ib", title: "Higher in the chain", disabled: i === 0, onclick: () => (brains.splice(i - 1, 0, brains.splice(i, 1)[0]), render()) }, icon("up")) : null,
            b.kind !== "offline" ? h("button", { class: "ib", title: "Lower in the chain", disabled: i >= brains.length - 2, onclick: () => (brains.splice(i + 1, 0, brains.splice(i, 1)[0]), render()) }, icon("down")) : null,
          ),
          ...fields,
          b.kind !== "offline"
            ? h(
                "div",
                { class: "rowx" },
                h("button", { class: "b small", onclick: async () => { await saveConfig({ brains }, "Saved."); status.textContent = "testing…"; const r = await api.post("brains/test", { id: b.id }); status.textContent = `${r.ok ? "✓" : "✗"} ${r.detail}`; models.replaceChildren(...(r.models ?? []).map((m: string) => h("option", { value: m }))); } }, "Save & test"),
                status,
                !DEFAULT_IDS.has(b.id) ? h("button", { class: "b small danger", onclick: () => (brains.splice(i, 1), render()) }, "Remove") : null,
              )
            : null,
        );
      }),
    );
  const prefer = { value: app.config.brain?.prefer === "local" ? "local" : "fast" };
  body.append(
    sec("Brain chain", "ADA tries these top to bottom. If one is down, slow or out of quota, the next one answers. Keys stay on this computer."),
    field(
      "Which goes first",
      select(prefer.value, [["fast", "Fastest: brains with an API key first, this computer as the backup"], ["local", "As listed (a brain on this computer can go first)"]], (v) => {
        prefer.value = v;
        void saveConfig({ brain: { ...app.config.brain, prefer: v } }, v === "fast" ? "API brains answer first now." : "Brains answer in the order listed.");
      }),
      "A model running on a laptop's processor takes a few seconds to start each reply; one reached with an API key starts in about a second.",
    ),
    toggle("A stronger model on this computer for tasks", app.config.brain?.tasks !== false, (v) => void saveConfig({ brain: { ...app.config.brain, tasks: v } }, v ? "She'll fetch it if this computer has room for it." : "The quick model does everything.")),
    h("p", { class: "muted" }, "For jobs with several steps, on computers with 24 GB of memory or more (a 7 GB download, once). Slower than the quick one, and better at finishing."),
    toggle("Keep card numbers, codes, passwords and keys from online brains", app.config.hideSecrets !== false, (v) => void saveConfig({ hideSecrets: v }, v ? "Secrets stay on this computer." : "Online brains see everything you send now.")),
    h("p", { class: "muted" }, "They're swapped for a stand-in before anything is sent, and put back in the answer. A brain on this computer sees the real thing. Pictures of your screen can't be checked this way."),
    listEl,
    h(
      "div",
      { class: "rowx", style: { margin: "6px 0 24px" } },
      h("button", { class: "b", onclick: () => (brains.splice(brains.length - 1, 0, { id: `custom-${Date.now().toString(36).slice(-4)}`, kind: "openai", label: "Custom (OpenAI-compatible)", enabled: true, baseUrl: "http://127.0.0.1:8080/v1", apiKey: "", model: "", tools: true, timeout: 30 }), render()) }, icon("plus"), " Add a server"),
      h("button", { class: "b primary", onclick: () => saveConfig({ brains }, "Brain chain saved.") }, "Save chain"),
    ),
    inWindowSection(),
  );
  render();
}
const DEFAULT_IDS = new Set(["ollama", "lmstudio", "groq", "openrouter", "together", "mistral", "gemini", "deepseek", "vllm", "openai", "anthropic", "browser", "offline"]);

function inWindowSection() {
  const m = app.webllm;
  const wrap = h("div");
  let choice = store.get("webllm", null) ?? IN_WINDOW_MODELS[0].id;
  const render = () =>
    wrap.replaceChildren(
      sec(
        "Model in this window",
        m.supported ? "Runs an open model right here on your GPU with WebGPU. Downloads once, then works offline." : "This browser doesn't support WebGPU. Use Chrome or Edge, or the ADA desktop app.",
        field("Model", select(choice, IN_WINDOW_MODELS.map((x) => [x.id, `${x.label} · ${x.size} · ${x.note}`]), (v) => (choice = v))),
        h("div", { class: "progress" }, h("i", { style: { width: `${Math.round(m.progress * 100)}%` } })),
        h("p", { class: "muted" }, m.model ? `Loaded: ${m.model}` : m.status),
        h(
          "div",
          { class: "rowx" },
          h("button", { class: "b primary", disabled: m.loading || !m.supported, onclick: () => void m.load(choice) }, m.model ? "Switch model" : "Load"),
          m.model ? h("button", { class: "b", onclick: () => void m.unload() }, "Unload") : null,
        ),
      ),
    );
  m.onChange = render;
  render();
  return wrap;
}

function voiceTab(body: HTMLElement) {
  const l = app.listener;
  const el = clone(app.config.elevenlabs);
  body.append(
    sec(
      "Listening",
      "How ADA hears you.",
      field(
        "Speech recognition",
        select(l.engine, [["auto", "Automatic"], ["browser", "Browser (Chrome/Edge, online)"], ["server", "Whisper via Groq or OpenAI (needs a key)"], ["local", (window as any).adaDesktop ? "Whisper in this window (private, built in)" : "Whisper in this window (private, downloads ~80 MB once)"]], (v) => ((l.engine = v as any), store.set("stt", v), l.stop())),
        `Right now: ${l.resolved(app.serverStt())}`,
      ),
      toggle("Start in hands-free mode", store.get("handsFree", !!(window as any).adaDesktop), (v) => store.set("handsFree", v)),
      toggle("In hands-free, only answer when I say her name (“ADA, …”)", store.get("wakeWord", !!(window as any).adaDesktop), (v) => store.set("wakeWord", v)),
      h("p", { class: "muted" }, "Dictation: say “start dictation” and everything you say is typed into the app in front, “new line” and “new paragraph” included. Say “stop dictation” to finish."),
      h("p", { class: "muted" }, "Shortcuts: ", h("span", { class: "kbd" }, "Space"), " talk · ", h("span", { class: "kbd" }, "Esc"), " stop · ", h("span", { class: "kbd" }, "Ctrl K"), " type · ", h("span", { class: "kbd" }, "Z"), " zen"),
    ),
    sec(
      "Speaking",
      "Each character's voice is set in Studio. The natural voice runs in this window for free (it downloads about 90 MB once); premium voices need a key.",
      toggle("Mute all voices (captions only)", app.speaker.muted, (v) => ((app.speaker.muted = v), store.set("muted", v))),
      h("p", { class: "muted" }, `Natural voice: ${{ idle: "not loaded yet", loading: "loading…", ready: "ready", failed: `couldn't start here (${kokoro.error}); the browser voice is used instead` }[kokoro.state]}`),
      field("ElevenLabs key", h("input", { type: "password", value: el.apiKey, placeholder: "optional", oninput: (e: Event) => (el.apiKey = (e.target as HTMLInputElement).value) })),
      h("button", { class: "b primary", onclick: () => saveConfig({ elevenlabs: el }) }, "Save"),
    ),
    livingSection(),
    sec("Whose voice", "Hands-free, she can answer to you alone. This filters out the TV and other people; it's not a lock, because a very similar voice or a recording can pass. How you sound is kept on this computer only.", voiceIdControl(app.listener)),
    sec(
      "Voice training",
      "Read a few sentences aloud and she learns how you say your own names and terms, and tells you how well the microphone hears you. What she learns goes into Your words below, where you can read and change it. The recordings are thrown away at once and nothing leaves this computer. She also learns when you correct her: “No, I said Gautham.”",
      voiceTrainControl({
        listener: app.listener,
        words: () => normWords(app.config.voice?.words),
        save: async (words) => {
          const r = await api.put("config", { voice: { ...app.config.voice, words } });
          app.config = r.config;
          app.listener.words = normWords(app.config.voice?.words);
          window.dispatchEvent(new Event("ada-words"));
        },
        say: (line) => {
          const c = app.char("ada") ?? app.cast()[0];
          if (c) app.speaker.say(c.id, line, c.voice);
        },
        // the checks read recordings to her in place of a microphone
        record: (window as any).__adaTrainRecord,
      }),
    ),
    earsSection(),
    wordsSection(),
    handsFreeSection(),
  );
}

/** The four living voices, as the Studio names them. */
const LIVING: [string, string][] = [["grace", "Grace"], ["emma", "Emma"], ["archer", "Archer (male)"], ["miles", "Miles (male)"]];

/** The voice that laughs: what it is, who has it, get it or take it away. */
function livingSection() {
  const box = h("div"), give = (window as any).__giveVoice as (who: string, pick: string) => Promise<void>;
  const draw = () => {
    if (box.parentElement && !box.isConnected) return;
    const s = app.living, mb = Math.round((s.size ?? 425e6) / 1e6), who = app.characters.filter((c) => c.id === "ada" || c.id === "mint");
    const pick = (c: Character) => field(`${c.name}'s voice`, select(c.voice.engine === "lively" ? c.voice.voice : "natural", [["natural", "Her natural voice"], ...LIVING], (v) => void give(c.id, v).then(draw)));
    box.replaceChildren(
      ...([
        s.state === "downloading" ? h("div", null, h("p", null, s.text), h("div", { class: "setup-meter" }, h("i", { class: "setup-meter-fill", style: `width:${s.pct ?? 0}%` })), h("div", { class: "row" }, h("button", { class: "b", onclick: () => void api.post("lively/cancel") }, "Pause the download"))) : null,
        s.state === "failed" || s.state === "unsupported" ? h("p", null, s.text) : null,
        s.state === "unsupported" ? null : h("div", { class: "two" }, who.map(pick)),
        s.installed ? h("div", { class: "row" }, h("button", { class: "b", onclick: () => void Promise.all(who.filter((c) => c.voice.engine === "lively").map((c) => give(c.id, "natural"))).then(() => api.del("lively")).then(() => toast("Removed. They speak with their natural voices."), (e) => toast((e as Error).message)) }, "Remove it")) : s.state === "downloading" || s.state === "unsupported" ? null : h("p", { class: "muted" }, `One download, ${mb} MB, free. About 1 GB of memory while she speaks with it.`),
      ].filter(Boolean) as HTMLElement[]),
    );
  };
  draw();
  const off = app.link.on("lively", () => (box.isConnected ? setTimeout(draw) : off()));
  return sec("A living voice", "Voices that laugh, sigh and gasp where it fits, made by Foton Labs (Foton TTS 1). They speak English and run on this computer; nothing she says is sent anywhere.", box);
}

/** The better recogniser: what it is, where it stands, get it or take it away. */
function earsSection() {
  const box = h("div");
  const lang = app.config.voice?.language ?? "en";
  const draw = () => {
    if (box.parentElement && !box.isConnected) return;
    const s = app.ears;
    const mb = Math.round((s.size ?? 672e6) / 1e6);
    const parts = (): (HTMLElement | null)[] => {
    const get = (label: string) => h("button", { class: "b primary", onclick: () => void api.post("ears/get").catch((e) => toast((e as Error).message)) }, label);
    const remove = h("button", { class: "b", onclick: () => void api.del("ears").then(() => toast("Removed. She listens with the one that comes with ADA.")).catch((e) => toast((e as Error).message)) }, "Remove it");
    return s.state === "ready"
        ? [h("p", null, h("b", null, "In use. "), "Nothing you say leaves this computer."), h("div", { class: "row" }, remove)]
        : s.state === "downloading"
          ? [h("p", null, s.text), h("div", { class: "setup-meter" }, h("i", { class: "setup-meter-fill", style: `width:${s.pct ?? 0}%` })), h("div", { class: "row" }, h("button", { class: "b", onclick: () => void api.post("ears/cancel") }, "Pause the download"))]
          : s.state === "starting"
            ? [h("p", null, "Waking up…")]
            : s.state === "unsupported"
              ? [h("p", null, s.text)]
              : lang === "ar"
                ? [h("p", null, "It doesn't know Arabic yet, so Whisper does the listening.")]
                : [s.state === "failed" ? h("p", null, s.text) : null, h("p", { class: "muted" }, `One download, ${mb} MB, free. It uses about 1.2 GB of memory while she listens.`), h("div", { class: "row" }, get(s.state === "failed" ? "Try again" : "Get it"))];
    };
    box.replaceChildren(...parts().filter((x): x is HTMLElement => !!x));
  };
  draw();
  const off = app.link.on("ears", () => (box.isConnected ? draw() : off()));
  return sec("Better hearing", "A larger recogniser that runs on this computer (NVIDIA Parakeet). In our tests it got half as many words wrong as the one that comes with ADA, most of all with accents, and it knows a pause from the end of a sentence.", box);
}

/** Names and terms the recogniser gets wrong, and tidying for dictation. */
function wordsSection() {
  const v = clone(app.config.voice ?? {});
  const words: { hear: string; write: string }[] = v.words ?? [];
  const listEl = h("div");
  const draw = () =>
    listEl.replaceChildren(
      ...words.map((w, i) => h("div", { class: "word" }, h("input", { class: "in", value: w.hear, placeholder: "She hears (old port, all port)", "aria-label": "What she hears", oninput: (e: Event) => (w.hear = (e.target as HTMLInputElement).value) }), h("input", { class: "in", value: w.write, placeholder: "Write it as (Old Port)", "aria-label": "How to write it", oninput: (e: Event) => (w.write = (e.target as HTMLInputElement).value) }), h("button", { class: "ib", type: "button", title: "Remove", "aria-label": "Remove", onclick: () => (words.splice(i, 1), draw()) }, icon("trash")))),
      h("button", { class: "b small", type: "button", onclick: () => (words.push({ hear: "", write: "" }), draw()) }, icon("plus"), " Add a word"),
    );
  draw();
  // what she learned in voice training, or from a correction, shows here at once (and Save can't write over it)
  const fresh = () => {
    if (!listEl.isConnected) return window.removeEventListener("ada-words", fresh);
    words.splice(0, words.length, ...clone(app.config.voice?.words ?? []));
    draw();
  };
  window.addEventListener("ada-words", fresh);
  return sec(
    "Your words",
    "Names and terms she mishears. Settings › Troubleshoot shows what she heard. Several spellings can go in one box, separated by commas.",
    listEl,
    toggle("Tidy up dictation (no “um”, no word said twice)", v.tidy !== false, (x) => (v.tidy = x)),
    h("button", { class: "b primary", onclick: () => saveConfig({ voice: { ...app.config.voice, words, tidy: v.tidy !== false } }, "Your words are saved.") }, "Save"),
  );
}

/** Language, short replies, cues, ducking, file names, headset buttons, fresh starts, the buddy. */
function handsFreeSection() {
  const v = clone(app.config.voice ?? {});
  v.duck ??= { enabled: true, level: 30 };
  v.remote ??= { enabled: false, gapMs: 380, map: {} };
  v.buddy ??= { enabled: false, pack: "" };
  const ACTIONS: [string, string][] = [["talk", "Talk to ADA"], ["repeat", "Repeat the last reply"], ["allow", "Allow (ordinary requests only)"], ["deny", "Deny"], ["stop", "Stop everything"], ["media", "Pass to music player"], ["none", "Nothing"]];
  const KEYS: [string, string][] = [["playpause", "Play / Pause"], ["next", "Next"], ["previous", "Previous"]];
  const G: [string, string][] = [["single", "once"], ["double", "twice"], ["triple", "three times"]];
  const grid = h(
    "div",
    { class: "remote-grid" },
    ...KEYS.flatMap(([k, kl]) =>
      G.map(([g, gl]) => field(`${kl}, ${gl}`, select(v.remote.map?.[k]?.[g] ?? "none", ACTIONS, (x) => ((v.remote.map[k] ??= {}), (v.remote.map[k][g] = x))))),
    ),
  );
  const level = h("output", null, `${v.duck.level}%`);
  v.loudness ??= 100;
  const loud = h("output", null, `${v.loudness}%`);
  return sec(
    "Hands-free",
    "For when you're not looking at the screen. Spoken yes and no, confirm codes and ADA's own lines follow the language.",
    field("Language", select(v.language ?? "en", [["en", "English"], ["de", "Deutsch"], ["ar", "العربية"]], (x) => (v.language = x)), "ADA listens, replies and speaks her own lines in this language."),
    toggle("Short spoken replies (code, tables and long lists stay on screen)", v.short !== false, (x) => (v.short = x)),
    toggle("Sound cues (a click, a rising tone when listening starts, a falling one when it stops)", v.cues !== false, (x) => (v.cues = x)),
    toggle("Lower other sound while ADA listens or speaks", v.duck.enabled !== false, (x) => (v.duck.enabled = x)),
    h("div", { class: "range" }, h("span", null, "Other sound drops to"), h("input", { type: "range", min: 0, max: 90, step: 5, value: v.duck.level, oninput: (e: Event) => { v.duck.level = Number((e.target as HTMLInputElement).value); level.textContent = `${v.duck.level}%`; } }), level),
    toggle("File name hints (spell nearby file names right: auth_middleware.py)", v.filenameHints !== false, (x) => (v.filenameHints = x)),
    field("Fresh start after", select(String(v.freshAfterHours ?? 12), [["0", "never"], ["4", "4 hours of quiet"], ["12", "12 hours of quiet"], ["24", "a day of quiet"]], (x) => (v.freshAfterHours = Number(x))), "The conversation starts fresh; what ADA learned stays."),
    toggle("Headset buttons (Play/Pause, Next, Previous drive ADA)", !!v.remote.enabled, (x) => (v.remote.enabled = x)),
    h("p", { class: "muted" }, "While on, the media keys belong to ADA; set a gesture to “Pass to music player” to keep it for your music. A button never approves sending, spending or deleting."),
    grid,
    h("h4", null, "From across the room"),
    field("Hearing distance", select(v.range === "room" ? "room" : "near", [["near", "At the desk"], ["room", "Across the room (quieter speech counts)"]], (x) => (v.range = x)), "Or just say “Ada, I'm across the room” and “Ada, I'm back at my desk”."),
    h("div", { class: "range" }, h("span", null, "Her voice"), h("input", { type: "range", min: 50, max: 200, step: 25, value: v.loudness, oninput: (e: Event) => { v.loudness = Number((e.target as HTMLInputElement).value); loud.textContent = `${v.loudness}%`; } }), loud),
    toggle("Join the conversation in the room (hands-free: she keeps the last two minutes of nearby talk in memory only, so “Ada, what do you think?” makes sense)", !!v.room, (x) => (v.room = x)),
    h("p", { class: "muted" }, "Off unless you switch it on. Nothing overheard is saved or shown; it goes to her brain only together with a request you make to her, and with an online brain that means it is sent there too. Say “Ada, forget what you heard” to clear it, or “stop listening to the room”."),
    toggle("Keep the computer awake while she's listening hands-free (the screen stays on too when she's listening from across the room)", v.keepAwake !== false, (x) => (v.keepAwake = x)),
    toggle("ADA on the desktop (she and her cat live above the taskbar while this window is away)", !!v.buddy.enabled, (x) => (v.buddy.enabled = x)),
    h("h4", null, "Her name, the way you say it"),
    teachNameControl(app.listener),
    h("button", { class: "b primary", onclick: () => saveConfig({ voice: { ...v, words: app.config.voice?.words, tidy: app.config.voice?.tidy } }, "Hands-free settings saved.") }, "Save"),
  );
}

function handsTab(body: HTMLElement) {
  const hands = clone(app.config.hands);
  const folderList = h("div");
  const renderFolders = () =>
    folderList.replaceChildren(
      ...hands.folders.map((f: string, i: number) => h("div", { class: "li" }, h("div", { class: "grow" }, f), h("button", { class: "ib", onclick: () => (hands.folders.splice(i, 1), renderFolders()) }, icon("close")))),
    );
  const newFolder = h("input", { class: "in", placeholder: process_hint() });
  const calList = h("div");
  const renderCals = () =>
    calList.replaceChildren(
      ...hands.calendars.map((c: any, i: number) =>
        h("div", { class: "card" }, h("div", { class: "two" }, field("Label", text(c.label, (v) => (c.label = v))), field("iCal link", text(c.url, (v) => (c.url = v)))), h("button", { class: "b small danger", onclick: () => (hands.calendars.splice(i, 1), renderCals()) }, "Remove")),
      ),
      h("button", { class: "b small", onclick: () => (hands.calendars.push({ label: "Calendar", url: "" }), renderCals()) }, icon("plus"), " Add calendar"),
    );
  const mailList = h("div");
  const PRESETS: Record<string, any> = {
    Zoho: { imapHost: "imap.zoho.com", imapPort: 993, smtpHost: "smtp.zoho.com", smtpPort: 465 },
    Gmail: { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465 },
    Outlook: { imapHost: "outlook.office365.com", imapPort: 993, smtpHost: "smtp.office365.com", smtpPort: 587 },
    iCloud: { imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587 },
  };
  // from the address alone: the servers, the login, and where to make the app password
  const detect = async (m: any, status: HTMLElement) => {
    if (!/@/.test(m.address)) return;
    status.textContent = "looking up your mail servers…";
    try {
      const { found } = await api.post("mail/detect", { address: m.address });
      if (!found) {
        status.textContent = "Couldn't tell your provider; pick one above or type the servers.";
        return;
      }
      Object.assign(m, { imapHost: found.imapHost, imapPort: found.imapPort, smtpHost: found.smtpHost, smtpPort: found.smtpPort, user: m.user || m.address });
      if (!m.label || m.label === "Email") m.label = found.provider;
      renderMail();
      const card = mailList.children[hands.mail.indexOf(m)] as HTMLElement | undefined;
      const st = card?.querySelector(".muted.detect") as HTMLElement | null;
      if (st) st.replaceChildren(`${found.provider}. ${found.note ?? ""} `, found.appPasswordUrl ? h("a", { href: found.appPasswordUrl, target: "_blank", rel: "noopener" }, "Make an app password") : "");
    } catch (e) {
      status.textContent = `Couldn't look it up: ${(e as Error).message}`;
    }
  };
  const renderMail = () =>
    mailList.replaceChildren(
      ...hands.mail.map((m: any, i: number) => {
        const status = h("span", { class: "muted" });
        return h(
          "div",
          { class: "card" },
          h("div", { class: "rowx", style: { marginBottom: "8px" } }, ...Object.keys(PRESETS).map((p) => h("button", { class: "chip", onclick: () => (Object.assign(m, PRESETS[p]), renderMail()) }, p))),
          h("div", { class: "two" }, field("Label", text(m.label, (v) => (m.label = v))), field("Address", text(m.address, (v) => (m.address = v), { type: "email", onchange: () => void detect(m, status) }), "Type your address: ADA fills in the servers.")),
          h("div", { class: "two" }, field("IMAP server", text(m.imapHost, (v) => (m.imapHost = v))), field("SMTP server", text(m.smtpHost, (v) => (m.smtpHost = v)))),
          h("div", { class: "two" }, field("IMAP port", text(String(m.imapPort), (v) => (m.imapPort = Number(v)))), field("SMTP port", text(String(m.smtpPort), (v) => (m.smtpPort = Number(v))))),
          field("App password", h("input", { type: "password", value: m.password, oninput: (e: Event) => (m.password = (e.target as HTMLInputElement).value) }), "Create an app password in your mail account's security settings; never use your main password."),
          h("p", { class: "muted detect" }),
          h("div", { class: "rowx" }, h("button", { class: "b small", onclick: async () => { await saveConfig({ hands }); status.textContent = "connecting…"; const r = await api.post("hands/test", { kind: "mail", id: m.id }); status.textContent = `${r.ok ? "✓" : "✗"} ${r.detail}`; } }, "Save & test"), status, h("button", { class: "b small danger", onclick: () => (hands.mail.splice(i, 1), renderMail()) }, "Remove")),
        );
      }),
      h("button", { class: "b small", onclick: () => (hands.mail.push({ id: `mail-${hands.mail.length + 1}`, label: "Email", address: "", imapHost: "", imapPort: 993, smtpHost: "", smtpPort: 465, user: "", password: "" }), renderMail()) }, icon("plus"), " Add email account"),
    );
  const pilot = (hands.pilot ??= { mode: "background", dryRun: false, guide: false, privateApp: "", countdown: 4, stopOnInput: "normal", skipUnchanged: true, live: false, pointerSpeed: "normal", keepScreens: false, captions: true, overlayText: "#f4ecff", overlayBg: "#120822" });
  const calStatus = h("span", { class: "muted" });
  body.append(
    sec("Hands", "What ADA can reach on this computer. Anything that changes something asks you first.", toggle("Let ADA use this computer", hands.enabled, (v) => (hands.enabled = v))),
    sec(
      "Ask me before",
      "Sending email and WhatsApp messages always asks.",
      toggle("opening files, apps and websites", hands.ask.open, (v) => (hands.ask.open = v)),
      toggle("reading a file", hands.ask.readFiles, (v) => (hands.ask.readFiles = v)),
      toggle("searching or reading the web", hands.ask.web, (v) => (hands.ask.web = v)),
      toggle("reading my email", hands.ask.readMail, (v) => (hands.ask.readMail = v)),
    ),
    sec(
      "Working on your screen",
      "How ADA clicks and types in your apps. Press Esc twice (or Stop in the step log) to stop her at any time.",
      field(
        "Style",
        select(pilot.mode, [["background", "Background: use the app's own buttons, put my pointer back"], ["drive", "Drive: move the real mouse"]], (v) => (pilot.mode = v)),
      ),
      toggle("Dry run: show me the steps and where she'd click, but don't click or type", pilot.dryRun, (v) => (pilot.dryRun = v)),
      toggle("Guide mode: point at things and explain, never act (good for learning an app)", pilot.guide, (v) => (pilot.guide = v)),
      toggle("Live: always listening without her name, and she looks at the screen when I say “this” or “here”", pilot.live, (v) => {
        pilot.live = v;
        if (v) store.set("wakeWord", false);
        store.set("handsFree", v || store.get("handsFree", false));
      }),
      field("Private mode: only ever see this app (blank for the whole screen)", text(pilot.privateApp, (v) => (pilot.privateApp = v), { placeholder: "e.g. Word, Chrome, Excel" })),
      h(
        "div",
        { class: "two" },
        field(
          "Before sending or deleting (when always allowed)",
          select(String(pilot.countdown), [["0", "Ask me every time"], ["3", "3 second countdown"], ["4", "4 second countdown"], ["6", "6 second countdown"], ["10", "10 second countdown"]], (v) => (pilot.countdown = Number(v))),
        ),
        field(
          "When I move the mouse (drive style)",
          select(pilot.stopOnInput, [["normal", "Pause ADA"], ["assistive", "Pause, but ignore small movements (head pointers, tremor)"], ["off", "Keep going"]], (v) => (pilot.stopOnInput = v)),
        ),
      ),
      toggle("Only send a new picture of the screen when something changed (saves time and cost)", pilot.skipUnchanged, (v) => (pilot.skipUnchanged = v)),
      h(
        "div",
        { class: "two" },
        field(
          "Pointer speed (drive style)",
          select(pilot.pointerSpeed ?? "normal", [["slow", "Slow: easy to follow"], ["normal", "Normal"], ["fastest", "Fastest: straight there"]], (v) => (pilot.pointerSpeed = v)),
        ),
        field(
          "Caption colours",
          h(
            "span",
            { class: "row" },
            h("input", { type: "color", value: pilot.overlayText ?? "#f4ecff", title: "Text", oninput: (e: Event) => (pilot.overlayText = (e.target as HTMLInputElement).value) }),
            h("input", { type: "color", value: pilot.overlayBg ?? "#120822", title: "Background", oninput: (e: Event) => (pilot.overlayBg = (e.target as HTMLInputElement).value) }),
          ),
        ),
      ),
      toggle("Show ADA's answers as captions on the screen when her window is out of the way", pilot.captions ?? true, (v) => (pilot.captions = v)),
      toggle("Keep the pictures she takes to look at the screen (off: they stay in memory only and are gone when she closes)", pilot.keepScreens ?? false, (v) => (pilot.keepScreens = v)),
      h("p", { class: "muted" }, "Instant commands need no model: next tab, new tab, close tab, scroll down, page down, go back, refresh, copy, paste, undo, save it, zoom in, switch app, pause the music. Payments and password boxes are never done for you."),
    ),
    sec(
      "How far ADA can reach",
      "Secrets (keys, passwords, wallets, .env files) are always off limits, system folders are read-only, and replacing or binning a file always asks.",
      select(hands.access ?? "everything", [["everything", "The whole computer"], ["home", "My user folder"], ["folders", "Only the folders below"]], (v) => (hands.access = v)),
    ),
    sec(
      "Folders ADA searches first",
      "With “Only the folders below” these are the only places ADA can use.",
      folderList,
      h("form", { class: "rowx", style: { marginTop: "8px" }, onsubmit: (e: Event) => { e.preventDefault(); if (newFolder.value.trim()) { hands.folders.push(newFolder.value.trim()); newFolder.value = ""; renderFolders(); } } }, newFolder, h("button", { class: "b" }, "Add")),
    ),
    sec("Calendar", "Paste a private iCal link. Google Calendar: Settings → your calendar → “Secret address in iCal format”. Outlook: Settings → Calendar → Shared calendars → Publish → ICS.", calList, h("div", { class: "rowx" }, h("button", { class: "b small", onclick: async () => { await saveConfig({ hands }); calStatus.textContent = "reading…"; const r = await api.post("hands/test", { kind: "calendar" }); calStatus.textContent = `${r.ok ? "✓" : "✗"} ${r.detail}`; } }, "Save & test"), calStatus)),
    sec(
      "Email",
      "Connect an account to read, draft and send directly (type the address; ADA fills in the rest). With none connected, ADA still sends: she opens the message filled in, and presses Send once you've said yes.",
      field("With no account, send through", select(hands.composeWith ?? "gmail", [["gmail", "Gmail in the browser"], ["outlook", "Outlook on the web"], ["app", "My mail app"]], (v) => (hands.composeWith = v))),
      mailList,
    ),
    sec("WhatsApp", "Messages open in the WhatsApp app with your text typed in, after you approve.", toggle("Press send for me (Windows and Mac)", hands.whatsapp.autoSend, (v) => (hands.whatsapp.autoSend = v))),
    h("button", { class: "b primary", onclick: () => saveConfig({ hands }, "Hands saved.") }, "Save hands"),
  );
  renderFolders();
  renderCals();
  renderMail();
}
function process_hint() {
  return app.platform === "win32" ? "C:\\Users\\you\\Projects" : "~/Projects";
}

/** Which profile Chrome (or Edge, Brave...) opens with, for browsers that have several. */
function profilesSection() {
  const box = h("div");
  void api.get("hands/profiles").then((r: any) => {
    const by = new Map<string, any[]>();
    for (const p of r.profiles ?? []) by.set(p.browser, [...(by.get(p.browser) ?? []), p]);
    const many = [...by].filter(([, l]) => l.length > 1);
    if (!many.length) return;
    box.replaceChildren(
      sec(
        "Browser profiles",
        "“Open Chrome” goes straight into this profile. For another one say “open Chrome with my work profile”, or just its name right after.",
        ...many.map(([b, l]) =>
          field(b, select(app.config.hands.browserProfile?.[b] ?? "", [["", "The one I used last"], ...l.map((p: any) => [p.dir, p.email ? `${p.name} (${p.email})` : p.name] as [string, string])], (v) => void saveConfig({ hands: { browserProfile: { ...(app.config.hands.browserProfile ?? {}), [b]: v } } }, "Saved."))),
        ),
      ),
    );
  }, () => {});
  return box;
}

function appsTab(body: HTMLElement) {
  const apps: Record<string, string> = clone(app.config.hands.apps);
  const listEl = h("div", { class: "list-scroll" });
  const render = () =>
    listEl.replaceChildren(
      ...Object.entries(apps)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, cmd]) =>
          h(
            "div",
            { class: "li" },
            h("div", { class: "grow" }, `“${name}”`, h("small", null, cmd)),
            h("button", { class: "b small", title: "Test launch", onclick: () => api.post("hands/launch", { command: cmd }).then((r) => toast(r.ok ? `Launched ${name}.` : r.detail)).catch((e) => toast(e.message)) }, icon("play")),
            h("button", { class: "ib", title: "Remove", onclick: () => (delete apps[name], render()) }, icon("close")),
          ),
        ),
    );
  const found = h("div", { class: "list-scroll" }, h("p", { class: "muted", style: { padding: "10px" } }, "Click “Show installed apps” to see everything on this computer."));
  let all: any[] = [];
  const filterIn = h("input", { class: "in", placeholder: "Filter installed apps", oninput: () => renderFound() });
  const renderFound = () => {
    const q = filterIn.value.toLowerCase();
    const shown = all.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 300);
    found.replaceChildren(
      ...shown.map((a) => {
        const spoken = h("input", { class: "in", value: a.name.toLowerCase().replace(/\s*\(.*\)$/, ""), style: { width: "140px" }, title: "What you'll say" });
        return h(
          "div",
          { class: "li" },
          h("div", { class: "grow" }, a.name, h("small", null, a.source)),
          spoken,
          h("button", { class: "b small", title: "Test launch", onclick: () => api.post("hands/launch", { command: a.command }).then((r) => toast(r.ok ? `Launched ${a.name}.` : r.detail)) }, icon("play")),
          h("button", { class: "b small primary", onclick: () => { const k = spoken.value.trim().toLowerCase(); if (!k) return; apps[k] = a.command; render(); toast(`“${k}” → ${a.name}. Save to keep it.`); } }, "Use"),
        );
      }),
    );
  };
  body.append(
    sec(
      "Your apps",
      "When you say “open …”, ADA launches exactly what's listed here, nothing else. Pick from your installed apps below so “open WhatsApp” always opens WhatsApp.",
      listEl,
      h("div", { class: "rowx", style: { marginTop: "10px" } }, h("button", { class: "b primary", onclick: () => saveConfig({ hands: { apps } }, "Apps saved.") }, "Save apps")),
    ),
    profilesSection(),
    sec(
      "Installed on this computer",
      null,
      h(
        "div",
        { class: "rowx", style: { marginBottom: "8px" } },
        h("button", { class: "b", onclick: async (e: Event) => { const b = e.target as HTMLButtonElement; b.disabled = true; b.textContent = "Looking…"; try { const r = await api.get("hands/apps?refresh=1"); all = r.apps; renderFound(); b.textContent = `${all.length} apps found`; } catch (err) { toast((err as Error).message); b.textContent = "Show installed apps"; } b.disabled = false; } }, "Show installed apps"),
        filterIn,
      ),
      found,
    ),
  );
  render();
}

function contactsTab(body: HTMLElement) {
  const contacts: any[] = clone(app.config.hands.contacts ?? []);
  const listEl = h("div");
  const render = () =>
    listEl.replaceChildren(
      ...contacts.map((c, i) =>
        h(
          "div",
          { class: "card" },
          h("div", { class: "two" }, field("Name", text(c.name, (v) => (c.name = v))), field("Also called", text((c.aliases ?? []).join(", "), (v) => (c.aliases = v.split(",").map((s) => s.trim()).filter(Boolean)), { placeholder: "mum, GK" }))),
          h("div", { class: "two" }, field("WhatsApp number", text(c.phone, (v) => (c.phone = v), { placeholder: "+971 5x xxx xxxx" })), field("Email", text(c.email, (v) => (c.email = v), { type: "email" }))),
          h("button", { class: "b small danger", onclick: () => (contacts.splice(i, 1), render()) }, "Remove"),
        ),
      ),
    );
  body.append(
    sec("Contacts", "Who ADA can message for you. Say “message Gautham on WhatsApp saying …” or “email Neha saying …”.", listEl),
    h(
      "div",
      { class: "rowx" },
      h("button", { class: "b", onclick: () => (contacts.unshift({ name: "", aliases: [], phone: "", email: "" }), render()) }, icon("plus"), " Add contact"),
      h("button", { class: "b primary", onclick: () => saveConfig({ hands: { contacts: contacts.filter((c) => c.name.trim()) } }, "Contacts saved.") }, "Save contacts"),
    ),
  );
  render();
}

function aboutTab(body: HTMLElement) {
  body.append(
    sec(
      "Performance",
      "How hard ADA's window works your computer. Light keeps everything else quick; Full is for a strong graphics card. The mountains and the ring are in Look (the mountain button in the top bar).",
      h(
        "select",
        { onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; store.set("perf", v); app.stage.setPerformance(v as any); toast("Performance updated."); } },
        ...[["light", "Light (recommended)"], ["balanced", "Balanced"], ["full", "Full (smoothest, uses the graphics card most)"]].map(([v, l]) => h("option", { value: v, selected: v === store.get("perf", "light") }, l)),
      ),
    ),
  );
  body.append(sec("Setup", "Walk through the first-run setup again: name, microphone, voice, brain, access, email, hands-free.", h("button", { class: "b", onclick: () => (closePanel(), (window as any).__adaRunSetup?.()) }, "Run setup again")));
  body.append(
    h("img", { src: "/brand/ada-wordmark-dark.svg", alt: "ADA", style: { height: "36px", marginBottom: "10px" } }),
    h("p", null, "ADA · Adaptive Digital Ally. Open source under the MIT license, by Athul Iyju Jacob at Old Port Solutions. The companion (src/ollie), the painted ADA and her cat are his own and not under that license."),
    h("p", { class: "muted" }, "Everything (memory, settings, keys) stays on this computer, in ADA's data folder."),
    h("p", { class: "muted" }, "On this computer: listening by NVIDIA Parakeet (CC BY 4.0), Moonshine and Whisper (MIT), what words mean by BGE small (MIT), her voice by Kokoro (Apache-2.0), telling voices apart by WeSpeaker ResNet34-LM (CC BY 4.0), sight by MediaPipe (Apache-2.0)."),
    h("p", null, h("a", { href: "https://github.com/aijacob/ada", target: "_blank", rel: "noopener", style: { color: "var(--accent)" } }, "github.com/aijacob/ada")),
  );
}

void $;

/* ---------------- Console ---------------- */

const when = (ts: number) => (ts ? new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
const who = (id?: string) => (id ? app.char(id)?.name ?? id : "");
const castOptions = (): [string, string][] => app.characters.map((c) => [c.id, c.name] as [string, string]);

function consolePanel(tab = "overview") {
  shell(
    "Console",
    [["overview", "Overview"], ["usage", "Usage"], ["inbox", "Inbox"], ["automations", "Automations"], ["knowledge", "Knowledge"], ["sessions", "Sessions"], ["activity", "Activity"], ["terminal", "Terminal"]],
    tab,
    (t, body) => ({ overview: overviewTab, usage: usageTab, inbox: inboxTab, automations: automationsTab, knowledge: knowledgeTab, sessions: sessionsTab, activity: activityTab, terminal: terminalTab } as any)[t](body),
  );
}

/** Token usage: today, this week and 30 days, per brain, with a two-week chart and a daily budget. */
async function usageTab(body: HTMLElement) {
  const u: any = await api.get("usage");
  setUsage(u);
  const n = (x: number) => x.toLocaleString();
  const all = (r: any) => r.input + r.output + r.cacheRead + r.cacheWrite;
  const max = Math.max(1, ...u.daily.map((d: any) => d.api + d.local));
  const limit = { value: Number(app.config.brain?.dailyTokenLimit) || 0 };
  const share = u.limit > 0 ? Math.min(100, Math.round((u.today.api / u.limit) * 100)) : 0;
  body.append(
    sec(
      "API tokens",
      "What the brains reached with an API key read and wrote. Brains on this computer are listed too; they cost nothing.",
      h(
        "div",
        { class: "kv" },
        h("div", null, h("b", null, tokens(u.today.api)), h("small", null, u.limit > 0 ? `today · ${share}% of ${tokens(u.limit)}` : "today")),
        h("div", null, h("b", null, tokens(u.week.api)), h("small", null, "last 7 days")),
        h("div", null, h("b", null, tokens(u.month.api)), h("small", null, "last 30 days")),
        h("div", null, h("b", null, n(u.today.calls)), h("small", null, "replies today")),
      ),
      u.limit > 0 ? h("div", { class: "progress" + (share >= 100 ? " over" : share >= 80 ? " warn" : "") }, h("i", { style: { width: `${share}%` } })) : null,
    ),
    sec(
      "Last two weeks",
      null,
      h(
        "div",
        { class: "usage-chart", role: "img", "aria-label": "Tokens per day for the last two weeks" },
        ...u.daily.map((d: any) =>
          h(
            "div",
            { class: "col", title: `${d.day}: ${n(d.api)} API tokens${d.local ? `, ${n(d.local)} on this computer` : ""}` },
            h("i", { class: "local", style: { height: `${(d.local / max) * 100}%` } }),
            h("i", { class: "api", style: { height: `${(d.api / max) * 100}%` } }),
            h("small", null, d.day.slice(8)),
          ),
        ),
      ),
      h("p", { class: "muted" }, h("i", { class: "key api" }), " API  ", h("i", { class: "key local" }), " on this computer"),
    ),
    sec(
      "By brain",
      null,
      u.brains.length
        ? h(
            "table",
            { class: "usage" },
            h("tr", null, h("th", null, "Brain"), h("th", null, "Today"), h("th", null, "30 days"), h("th", null, "Read"), h("th", null, "Written"), h("th", null, "From cache")),
            ...u.brains.map((b: any) =>
              h(
                "tr",
                null,
                h("td", null, b.label, b.local ? h("small", { class: "muted" }, " · this computer") : null),
                h("td", null, tokens(all(b.today))),
                h("td", null, tokens(all(b.month))),
                h("td", null, tokens(b.month.input + b.month.cacheWrite)),
                h("td", null, tokens(b.month.output)),
                h("td", null, tokens(b.month.cacheRead)),
              ),
            ),
          )
        : h("p", { class: "muted" }, "Nothing yet. The meter fills as ADA answers."),
    ),
    sec(
      "Daily budget",
      "The meter in the top bar shows how much of it is used, turns amber at 80% and red when it's reached. It doesn't stop ADA; switch a brain off in Settings › Brains for that.",
      h(
        "div",
        { class: "rowx" },
        h("input", { class: "in", type: "number", min: 0, step: 10000, style: { width: "140px" }, value: limit.value || "", placeholder: "no budget", oninput: (e: Event) => (limit.value = Math.max(0, Number((e.target as HTMLInputElement).value) || 0)) }),
        h("span", { class: "muted" }, "API tokens a day"),
        h("button", { class: "b small", onclick: async () => { await saveConfig({ brain: { ...app.config.brain, dailyTokenLimit: limit.value } }, limit.value ? `Daily budget: ${n(limit.value)} tokens.` : "No daily budget."); openPanel("console", "usage"); } }, "Save"),
      ),
    ),
  );
}

async function overviewTab(body: HTMLElement) {
  const c: any = await api.get("console");
  const up = c.uptime > 3600 ? `${Math.floor(c.uptime / 3600)}h ${Math.floor((c.uptime % 3600) / 60)}m` : `${Math.floor(c.uptime / 60)}m`;
  body.append(
    sec(
      "Health",
      null,
      h(
        "div",
        { class: "kv" },
        h("div", null, h("b", null, c.brain.split(" ")[0]), h("small", null, "brain answering")),
        h("div", null, h("b", null, String(c.brains.filter((b: any) => b.usable).length)), h("small", null, `of ${c.brains.length} brains ready`)),
        h("div", null, h("b", null, String(c.memory)), h("small", null, "memories")),
        h("div", null, h("b", null, String(c.knowledge)), h("small", null, "documents")),
        h("div", null, h("b", null, String(c.inbox.unread)), h("small", null, `unread in inbox`)),
        h("div", null, h("b", null, String(c.automation.tasks)), h("small", null, "scheduled tasks")),
        h("div", null, h("b", null, String(c.automation.loops)), h("small", null, "loops running")),
        h("div", null, h("b", null, up), h("small", null, `up · v${c.version}`)),
      ),
      h("p", { class: "muted" }, c.automation.enabled ? (c.automation.busy ? "Automation is working on something right now." : "Automation is on and waiting for the next job.") : "Automation is switched off (Settings, Platform)."),
    ),
    sec(
      "Tool servers (MCP)",
      c.mcp.length ? null : "None connected. Add Model Context Protocol servers in Settings, Platform: their tools join every character's toolbox.",
      h("div", { class: "feed" }, ...c.mcp.map((m: any) => h("div", { class: `it ${m.status === "error" ? "bad" : ""}` }, h("div", { class: "grow" }, h("h5", null, `${m.label} · ${m.status}`), h("p", null, m.detail), h("div", { class: "meta" }, m.tools.join(", ")))))),
    ),
    sec("Backup", "A snapshot copies your whole data folder: memory, knowledge, sessions, settings. Take one before upgrading.", h("button", { class: "b small", onclick: async () => toast(`Snapshot saved: ${(await api.post("snapshot", {})).path}`) }, "Take a snapshot")),
  );
}

async function inboxTab(body: HTMLElement) {
  const listEl = h("div", { class: "feed" });
  const load = async () => {
    const r: any = await api.get("inbox");
    listEl.replaceChildren(
      ...(r.items.length
        ? r.items.map((i: any) =>
            h(
              "div",
              { class: `it ${i.status === "new" ? "new" : ""}` },
              h("div", { class: "grow" }, h("h5", null, i.title), i.body ? h("p", null, i.body) : null, h("div", { class: "meta" }, `${i.source}${i.characterId ? ` · ${who(i.characterId)}` : ""} · ${when(i.ts)}`)),
              h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "4px" } },
                h("button", { class: "b small", onclick: async () => (await api.patch(`inbox/${i.id}`, { status: i.status === "new" ? "done" : "new" }), load()) }, i.status === "new" ? "Done" : "Reopen"),
                h("button", { class: "ib", title: "Delete", onclick: async () => (await api.del(`inbox/${i.id}`), load()) }, icon("trash")),
              ),
            ),
          )
        : [h("p", { class: "muted" }, "Nothing needs you. Finished tasks, loop results, delegated jobs and approvals you missed land here.")]),
    );
  };
  body.append(
    sec(
      "Inbox",
      null,
      h(
        "div",
        { class: "rowx" },
        h("button", { class: "b small", onclick: async () => { const r = await api.post("inbox/refresh", {}); toast(r.added ? `${r.added} new from mail and calendar` : "Nothing new in mail or calendar"); void load(); } }, "Check mail and calendar"),
        h("button", { class: "b small", onclick: async () => (await api.del("inbox/done"), load()) }, "Clear done"),
      ),
      listEl,
    ),
  );
  await load();
}

async function automationsTab(body: HTMLElement) {
  const tasksEl = h("div", { class: "feed" });
  const loopsEl = h("div", { class: "feed" });
  const load = async () => {
    const r: any = await api.get("automation");
    tasksEl.replaceChildren(
      ...(r.tasks.length
        ? r.tasks.map((t: any) =>
            h(
              "div",
              { class: "it" },
              h("div", { class: "grow" }, h("h5", null, `${t.name}${t.enabled ? "" : " (off)"}`), h("p", null, t.action.kind === "prompt" ? t.action.text : t.action.steps.map((x: any) => x.action).join(" → ")), h("div", { class: "meta" }, `${who(t.characterId)} · ${t.when} · next ${when(t.nextRun)} · ran ${t.runs}×`), t.lastResult ? h("p", { class: "muted" }, `Last: ${t.lastResult}`) : null),
              h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "4px" } },
                h("button", { class: "b small", onclick: async (e: Event) => { (e.target as HTMLButtonElement).disabled = true; toast("Running…"); await api.post(`automation/tasks/${t.id}/run`, {}); void load(); } }, "Run now"),
                h("button", { class: "ib", title: "Delete", onclick: async () => (await api.del(`automation/tasks/${t.id}`), load()) }, icon("trash")),
              ),
            ),
          )
        : [h("p", { class: "muted" }, "No tasks yet. Add one below, or just ask: “every weekday at 8:30, brief me on my day”.")]),
    );
    loopsEl.replaceChildren(
      ...(r.loops.length
        ? r.loops.map((l: any) =>
            h(
              "div",
              { class: `it ${l.status === "running" ? "new" : ""}` },
              h("div", { class: "grow" }, h("h5", null, l.goal), h("div", { class: "meta" }, `${who(l.characterId)} · ${l.status} · run ${l.runs}/${l.maxRuns} · every ${l.everyMinutes} min`), l.notes ? h("p", null, l.notes) : null),
              h(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "4px" } },
                l.status === "running" || l.status === "paused" ? h("button", { class: "b small", onclick: async () => (await api.patch(`automation/loops/${l.id}`, { status: l.status === "running" ? "paused" : "running" }), load()) }, l.status === "running" ? "Pause" : "Resume") : null,
                h("button", { class: "ib", title: "Delete", onclick: async () => (await api.del(`automation/loops/${l.id}`), load()) }, icon("trash")),
              ),
            ),
          )
        : [h("p", { class: "muted" }, "No loops. A loop keeps working on a goal across many runs, in the background, until it is done.")]),
    );
  };

  const t: any = { name: "", characterId: app.characters[0]?.id ?? "ada", prompt: "", kind: "daily", time: "08:30", minutes: 60, deliver: "inbox" };
  const loop: any = { goal: "", characterId: app.characters[0]?.id ?? "ada", everyMinutes: 30, maxRuns: 10 };
  body.append(
    sec("Tasks", "Things ADA does on her own on a schedule. A character runs the instruction with their tools; the result goes to your inbox.", tasksEl),
    sec(
      "New task",
      null,
      field("Name", text("", (v) => (t.name = v), { class: "in", placeholder: "Morning briefing" })),
      field("Instruction", area("", (v) => (t.prompt = v), 3)),
      h("div", { class: "two" }, field("Who", select(t.characterId, castOptions(), (v) => (t.characterId = v))), field("When", select(t.kind, [["daily", "Every day at"], ["every", "Every N minutes"], ["once", "Once, today at"], ["startup", "When ADA starts"]], (v) => (t.kind = v)))),
      h("div", { class: "two" }, field("Time (HH:MM)", text(t.time, (v) => (t.time = v), { class: "in" })), field("Minutes apart", h("input", { class: "in", type: "number", value: 60, min: 5, oninput: (e: Event) => (t.minutes = Number((e.target as HTMLInputElement).value)) }))),
      field("Deliver to", select(t.deliver, [["inbox", "Inbox"], ["speak", "Say it out loud"], ["both", "Both"]], (v) => (t.deliver = v))),
      h(
        "button",
        {
          class: "b primary",
          onclick: async () => {
            const [hh, mm] = t.time.split(":").map(Number);
            const today = new Date();
            const at = new Date(today.getFullYear(), today.getMonth(), today.getDate(), hh || 0, mm || 0).getTime();
            const schedule = t.kind === "daily" ? { kind: "daily", time: t.time, days: [] } : t.kind === "every" ? { kind: "every", minutes: t.minutes } : t.kind === "once" ? { kind: "once", at: at > Date.now() ? at : at + 86400000 } : { kind: "startup" };
            try {
              await api.post("automation/tasks", { name: t.name || t.prompt.slice(0, 40), characterId: t.characterId, schedule, action: { kind: "prompt", text: t.prompt }, deliver: t.deliver });
              toast("Task scheduled.");
              void load();
            } catch (e) {
              toast((e as Error).message);
            }
          },
        },
        "Schedule it",
      ),
    ),
    sec("Loops", null, loopsEl),
    sec(
      "New loop",
      "Give a character a goal. They work on it every few minutes, leave themselves notes, and report when done.",
      field("Goal", area("", (v) => (loop.goal = v), 2)),
      h("div", { class: "two" }, field("Who", select(loop.characterId, castOptions(), (v) => (loop.characterId = v))), field("Every (minutes)", h("input", { class: "in", type: "number", value: 30, min: 5, oninput: (e: Event) => (loop.everyMinutes = Number((e.target as HTMLInputElement).value)) }))),
      h("button", { class: "b primary", onclick: async () => { try { await api.post("automation/loops", loop); toast("Loop started."); void load(); } catch (e) { toast((e as Error).message); } } }, "Start the loop"),
    ),
  );
  await load();
}

async function knowledgeTab(body: HTMLElement) {
  const listEl = h("div", { class: "feed" });
  const results = h("div", { class: "feed" });
  const load = async () => {
    const docs: any[] = await api.get("knowledge");
    listEl.replaceChildren(
      ...(docs.length
        ? docs.map((d) => h("div", { class: "it" }, h("div", { class: "grow" }, h("h5", null, d.title), h("div", { class: "meta" }, `${d.chunks} passages · ${(d.chars / 1000).toFixed(1)}k characters · ${d.source} · ${when(d.addedAt)}`)), h("button", { class: "ib", title: "Remove", onclick: async () => (await api.del(`knowledge/${d.id}`), load()) }, icon("trash"))))
        : [h("p", { class: "muted" }, "No documents yet. Add notes, policies, product sheets, anything you want answers grounded in. Characters cite them as [Title].")]),
    );
  };
  const doc = { title: "", text: "" };
  const fileIn = h("input", { type: "file", accept: ".txt,.md,.markdown,.csv,.json,.html,.htm,.log,.xml,.yaml,.yml", multiple: true }) as HTMLInputElement;
  fileIn.onchange = async () => {
    for (const f of Array.from(fileIn.files ?? [])) {
      if (f.size > 2_000_000) {
        toast(`${f.name} is over 2 MB`);
        continue;
      }
      try {
        await api.post("knowledge", { title: f.name.replace(/\.[^.]+$/, ""), text: await f.text(), source: f.name, kind: f.name.split(".").pop() });
        toast(`Added ${f.name}`);
      } catch (e) {
        toast((e as Error).message);
      }
    }
    fileIn.value = "";
    void load();
  };
  const q = h("input", { class: "in", placeholder: "Search your documents" }) as HTMLInputElement;
  q.addEventListener(
    "input",
    debounce(async () => {
      if (!q.value.trim()) return results.replaceChildren();
      const hits: any[] = await api.post("knowledge/search", { query: q.value });
      results.replaceChildren(...hits.map((x) => h("div", { class: "it" }, h("div", { class: "grow" }, h("h5", null, `${x.title} §${x.n + 1}`), h("p", null, x.text), h("div", { class: "meta" }, `match ${(x.score * 100).toFixed(0)}%`)))));
    }, 300),
  );
  body.append(
    sec("Search", null, q, results),
    sec("Documents", null, listEl),
    sec(
      "Add",
      "Upload text files, or paste anything. A file inside one of your allowed folders can also be added by its path.",
      h("label", { class: "b small", style: { display: "inline-flex", gap: "6px", cursor: "pointer" } }, icon("plus"), "Upload files", h("span", { style: { display: "none" } }, fileIn)),
      field("Title", text("", (v) => (doc.title = v), { class: "in" })),
      field("Text", area("", (v) => (doc.text = v), 5)),
      h("button", { class: "b primary", onclick: async () => { try { await api.post("knowledge", doc); toast("Added to the knowledge base."); void load(); } catch (e) { toast((e as Error).message); } } }, "Add text"),
    ),
  );
  await load();
}

async function sessionsTab(body: HTMLElement) {
  const listEl = h("div", { class: "feed" });
  const view = h("div", { class: "feed" });
  const q = h("input", { class: "in", placeholder: "Search every conversation" }) as HTMLInputElement;
  const line = (t: any) => h("div", { class: "it" }, h("div", { class: "grow" }, h("h5", null, t.speaker === "user" ? "You" : who(t.speaker)), h("p", null, t.text), h("div", { class: "meta" }, `${t.scene} · ${when(t.ts)}`)));
  q.addEventListener(
    "input",
    debounce(async () => {
      if (!q.value.trim()) return view.replaceChildren();
      const hits: any[] = await api.get(`transcripts/search?${new URLSearchParams({ q: q.value })}`);
      view.replaceChildren(...(hits.length ? hits.map(line) : [h("p", { class: "muted" }, "No matches.")]));
    }, 300),
  );
  const sessions: any[] = await api.get("transcripts");
  listEl.replaceChildren(
    ...(sessions.length
      ? sessions.map((s) => h("div", { class: "it", style: { cursor: "pointer" }, onclick: async () => view.replaceChildren(...((await api.get(`transcripts/${s.scene}?limit=200`)) as any[]).reverse().map(line)) }, h("div", { class: "grow" }, h("h5", null, app.scenes.find((x) => x.id === s.scene)?.name ?? s.scene), h("p", null, s.preview), h("div", { class: "meta" }, `${s.turns} turns · last ${when(s.last)}`))))
      : [h("p", { class: "muted" }, "No conversations yet.")]),
  );
  body.append(sec("Search", "Every conversation is kept in full, even after ADA folds old turns into a summary.", q), sec("Sessions", null, listEl), view);
}

async function activityTab(body: HTMLElement) {
  const listEl = h("div", { class: "feed" });
  let kind = "";
  const load = async () => {
    const items: any[] = await api.get(`audit?${new URLSearchParams({ limit: "200", ...(kind ? { kind } : {}) })}`);
    listEl.replaceChildren(
      ...(items.length
        ? items.map((e) => h("div", { class: `it ${e.ok ? "" : "bad"}` }, h("div", { class: "grow" }, h("h5", null, `${e.name}`), e.result ? h("p", null, e.result) : null, h("div", { class: "meta" }, `${e.kind} · ${e.actor === "user" || e.actor === "scheduler" ? e.actor : who(e.actor)} · ${when(e.ts)}${e.args && Object.keys(e.args).length ? ` · ${JSON.stringify(e.args).slice(0, 140)}` : ""}`))))
        : [h("p", { class: "muted" }, "Nothing yet. Every tool, approval, automation and terminal command is recorded here.")]),
    );
  };
  body.append(
    sec(
      "Audit trail",
      "Everything ADA did on your behalf. Secrets in arguments are masked. Kept in audit.jsonl in your data folder.",
      select("", [["", "Everything"], ["tool", "Tools"], ["approval", "Approvals"], ["automation", "Automation"], ["mcp", "MCP"], ["terminal", "Terminal"], ["command", "Commands"]], (v) => ((kind = v), void load())),
      listEl,
    ),
  );
  await load();
}

function terminalTab(body: HTMLElement) {
  const out = h("div", { class: "term" });
  const enabled = app.config.platform?.shell?.enabled;
  const inp = h("input", { class: "in", placeholder: enabled ? "Type a command and press Enter" : "The terminal is off: turn it on in Settings, Platform", disabled: !enabled, style: { fontFamily: "Share Tech Mono, monospace" } }) as HTMLInputElement;
  inp.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter" || !inp.value.trim()) return;
    const cmd = inp.value;
    inp.value = "";
    out.append(h("div", { class: "cmd" }, `› ${cmd}`));
    try {
      const r = await api.post("terminal", { command: cmd });
      out.append(h("div", { class: r.ok ? "" : "no" }, r.out || `(exit ${r.code})`));
    } catch (err) {
      out.append(h("div", { class: "no" }, (err as Error).message));
    }
    out.scrollTop = out.scrollHeight;
  });
  body.append(
    sec(
      "Terminal",
      `Runs in ${app.config.platform?.shell?.folder ?? "your folder"} on this computer. Dangerous commands (wiping disks, shutting down, piping scripts from the internet, touching credentials, admin rights) are refused. Everything is in the audit trail.`,
      out,
      inp,
    ),
  );
}

function platformTab(body: HTMLElement) {
  const p = clone(app.config.platform ?? { automation: true, knowledgeContext: true, shell: { enabled: false, folder: "", timeoutSeconds: 30 }, mcp: [], permissions: {} });
  const mcpList = h("div");
  const renderMcp = () =>
    mcpList.replaceChildren(
      ...p.mcp.map((m: any, i: number) =>
        h(
          "div",
          { class: "card" },
          h("div", { class: "two" }, field("Name", text(m.label, (v) => (m.label = v))), field("Id", text(m.id, (v) => (m.id = v.toLowerCase().replace(/[^a-z0-9-]/g, ""))))),
          field("Command", text(m.command, (v) => (m.command = v)), "e.g. npx"),
          field("Arguments", text((m.args ?? []).join(" "), (v) => (m.args = v.split(" ").filter(Boolean))), "e.g. -y @modelcontextprotocol/server-filesystem C:\\Users\\you\\Documents"),
          field("Environment", text(Object.entries(m.env ?? {}).map(([k, v]) => `${k}=${v}`).join(" "), (v) => (m.env = Object.fromEntries(v.split(" ").filter((x) => x.includes("=")).map((x) => [x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)])))), "KEY=value pairs, space separated. Stored like your other keys."),
          h("div", { class: "rowx" }, toggle("On", m.enabled !== false, (v) => (m.enabled = v)), field("Permission", select(p.permissions[`mcp:${m.id}`] ?? "ask", [["ask", "Ask every time"], ["allow", "Allow"], ["deny", "Block"]], (v) => (p.permissions[`mcp:${m.id}`] = v))), h("button", { class: "b small danger", onclick: () => (p.mcp.splice(i, 1), renderMcp()) }, "Remove")),
        ),
      ),
      h("button", { class: "b small", onclick: () => (p.mcp.push({ id: `server-${p.mcp.length + 1}`, label: "New server", enabled: true, command: "npx", args: [], env: {} }), renderMcp()) }, icon("plus"), " Add MCP server"),
    );
  renderMcp();
  const PERMS: [string, string][] = [["schedule_task", "Schedule tasks"], ["start_loop", "Start loops"], ["delegate", "Delegate jobs"], ["open_app", "Open apps"], ["open_url", "Open websites"], ["web_search", "Search the web"], ["read_file", "Read files"], ["send_email", "Send email"], ["send_whatsapp", "Send WhatsApp"]];
  body.append(
    sec("Working on her own", null, toggle("Run scheduled tasks and loops", p.automation, (v) => (p.automation = v)), toggle("Use the knowledge base in every answer", p.knowledgeContext, (v) => (p.knowledgeContext = v))),
    sec(
      "Permissions",
      "Per tool: ask first, allow, or block. Sending email and messages always shows you the message first, whatever you choose here.",
      ...PERMS.map(([k, label]) => h("div", { class: "rowx" }, h("span", { style: { flex: "1" } }, label), select(p.permissions[k] ?? (["schedule_task", "start_loop"].includes(k) ? "ask" : "allow"), [["ask", "Ask"], ["allow", "Allow"], ["deny", "Block"]], (v) => (p.permissions[k] = v)))),
    ),
    sec(
      "Terminal",
      "Lets characters (and you, from the Console) run commands in one folder. Off by default. Every command a character wants to run asks you first; dangerous ones are refused outright.",
      toggle("Allow the terminal", p.shell.enabled, (v) => (p.shell.enabled = v)),
      field("Folder", text(p.shell.folder, (v) => (p.shell.folder = v), { class: "in" })),
      field("Time limit (seconds)", h("input", { class: "in", type: "number", value: p.shell.timeoutSeconds, min: 5, max: 300, oninput: (e: Event) => (p.shell.timeoutSeconds = Number((e.target as HTMLInputElement).value)) })),
    ),
    sec("Tool servers (MCP)", "Connect Model Context Protocol servers. They start with ADA; their tools join every character's toolbox and ask before each use unless you allow them.", mcpList),
    h("button", { class: "b primary", onclick: () => saveConfig({ platform: p }) }, "Save"),
    agentsSection(p),
  );
}

/** Coding agents ADA can hand jobs to, and where the projects live. */
function agentsSection(p: any) {
  p.agents ??= { custom: [], primary: "", projectRoots: [], timeoutMinutes: 20 };
  const found = h("p", { class: "muted" }, "Looking for installed agents…");
  const primary = h("select", { onchange: (e: Event) => (p.agents.primary = (e.target as HTMLSelectElement).value) }, h("option", { value: "" }, "The first one installed"));
  void api.get("agents").then((r) => {
    found.textContent = r.agents.length ? `Installed: ${r.agents.map((a: any) => a.label).join(", ")}.` : "None found yet. Install Claude Code, Codex, Gemini CLI or Antigravity, or add your own below.";
    for (const a of r.agents) primary.append(h("option", { value: a.id, selected: a.id === p.agents.primary }, a.label));
  }).catch(() => (found.textContent = ""));
  const custom = area(p.agents.custom.map((c: any) => `${c.id} = ${[c.command, ...c.args].join(" ")}`).join("\n"), (x) => {
    p.agents.custom = x.split("\n").map((l) => /^\s*([a-z0-9][a-z0-9_-]{0,30})\s*=\s*(\S+)(.*)$/i.exec(l)).filter(Boolean).map((m: any) => ({ id: m[1].toLowerCase(), label: m[1], command: m[2], args: m[3].trim() ? m[3].trim().split(/\s+/) : [] }));
  }, 2);
  return sec(
    "Coding agents",
    "Say “ask Claude Code to fix the failing test in the website project”. Jobs run in the background with that agent's own permissions; ADA asks first and tells you when it's done.",
    found,
    field("Default agent", primary),
    field("Project folders", area(p.agents.projectRoots.join("\n"), (x) => (p.agents.projectRoots = x.split("\n").map((l) => l.trim()).filter(Boolean)), 2), "One per line: folders whose sub-folders are your projects."),
    field("Your own agents", custom, "One per line: name = command and arguments. The job is sent on stdin."),
    h("button", { class: "b primary", onclick: () => saveConfig({ platform: p }, "Coding agents saved.") }, "Save"),
  );
}


/** Troubleshoot: ADA checks herself, fixes what she can, and explains the rest. */
/** What the microphone picked up lately, and what ADA did with each: the quickest way to see why a voice command didn't work. */
function heardSection(): HTMLElement {
  const box = h("div", { class: "heard" });
  const l = app.listener;
  const fill = () => {
    const items = [...(((window as any).__adaHeard ?? []) as { at: number; text: string; sent: string | null; other?: boolean; model?: string; hearMs?: number; wordsMs?: number; voiceMs?: number }[])].reverse();
    const sec1 = (ms?: number) => (ms == null ? "" : `${(ms / 1000).toFixed(1)} s`);
    const timings = (x: { model?: string; hearMs?: number; wordsMs?: number; voiceMs?: number }) =>
      [x.hearMs != null ? `understood in ${sec1(x.hearMs)}${x.model ? ` (${x.model})` : ""}` : "", x.wordsMs != null ? `first words ${sec1(x.wordsMs)}` : "", x.voiceMs != null ? `voice ${sec1(x.voiceMs)}` : ""].filter(Boolean).join(" · ");
    const v = l?.me && l.lastVoice ? ` The last voice was ${Math.round(l.lastVoice.score * 100)}% like yours (${Math.round(l.lastVoice.need * 100)}% or more counts as you).` : "";
    const state = !l?.isLive
      ? "The microphone is off: turn on hands-free (the button beside the message box) or hold Space to talk."
      : `Listening${l.handsFree ? " hands-free" : ""}. Microphone level just now: ${Math.round((l.lastLevel ?? 0) * 1000)} (speech is usually 10 to 100).${v}`;
    box.replaceChildren(
      h("p", { class: "muted" }, state),
      items.length
        ? h(
            "ul",
            { class: "heard-list" },
            ...items.map((x) =>
              h(
                "li",
                null,
                h("span", { class: "muted" }, new Date(x.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), " "),
                `“${x.text}” `,
                h("b", null, x.sent === null ? (x.other ? "ignored (not your voice)" : "ignored (no “Ada” at the start)") : `sent: “${x.sent}”`),
                timings(x) ? h("small", { class: "muted", style: { display: "block" } }, timings(x)) : null,
              ),
            ),
          )
        : h("p", { class: "muted" }, "Nothing heard yet. Say “Ada, what time is it?” and it shows up here."),
    );
  };
  fill();
  const timer = setInterval(() => (box.isConnected ? fill() : clearInterval(timer)), 1500);
  return sec("What I heard", "Each thing the microphone picked up and what ADA did with it. If your words come out wrong here, try Settings › Hands-free › Teach ADA how you say her name, or move closer to the microphone.", box);
}

function troubleshootTab(body: HTMLElement) {
  const list = h("div", { class: "health" });
  const say = h("p", { class: "muted" }, "Checking…");
  const answer = h("div", { class: "health-answer" });
  const icon2 = (st: string) => ({ ok: "✓", warn: "!", fail: "✗", skip: "–" })[st] ?? "?";
  const render = (checks: any[]) =>
    list.replaceChildren(
      ...checks.map((c) =>
        h(
          "div",
          { class: `health-row ${c.state}` },
          h("span", { class: "health-icon" }, icon2(c.state)),
          h("div", { class: "grow" }, h("b", null, c.title), h("p", null, c.detail)),
          c.fix ? h("button", { class: "b small", onclick: async (e: Event) => { const btn = e.target as HTMLButtonElement; btn.disabled = true; btn.textContent = "Fixing…"; try { const r = await api.post("troubleshoot/fix", { id: c.fix.id }); toast(`Done: ${r.done}.`); render(r.checks); } catch (err) { toast(`Couldn't fix it: ${(err as Error).message}`); btn.disabled = false; } } }, c.fix.label) : null,
        ),
      ),
    );
  const run = async () => {
    say.textContent = "Checking…";
    try {
      const r = await api.get("troubleshoot");
      render(r.checks);
      const bad = r.checks.filter((c: any) => c.state === "fail").length;
      say.textContent = bad ? `${bad} thing${bad > 1 ? "s" : ""} need${bad > 1 ? "" : "s"} attention.` : "Everything checks out.";
    } catch (e) {
      say.textContent = `The checks couldn't run: ${(e as Error).message}`;
    }
  };
  body.append(
    sec(
      "Troubleshoot",
      "ADA checks her brain, speech, screen helper, email and your computer's memory, and fixes what she can. She also does this by herself every few minutes. You can say “Ada, run diagnostics” too.",
      h(
        "div",
        { class: "rowx" },
        h("button", { class: "b", onclick: () => void run() }, "Run the checks"),
        h("button", { class: "b primary", onclick: async () => { say.textContent = "Fixing what I can…"; const r = await api.post("troubleshoot/fixall", {}); render(r.checks); say.textContent = r.say; } }, "Fix everything I can"),
        h(
          "button",
          {
            class: "b",
            onclick: async () => {
              answer.textContent = "Thinking it through…";
              const r = await api.post("troubleshoot/diagnose", {});
              answer.replaceChildren(h("h4", null, "What ADA thinks is wrong"), h("pre", null, r.answer));
            },
          },
          "Ask ADA to diagnose",
        ),
      ),
      say,
      list,
      answer,
    ),
    heardSection(),
    sec(
      "Report a problem",
      "A report of these checks and the last log lines, with keys and passwords removed.",
      h(
        "div",
        { class: "rowx" },
        h("button", { class: "b", onclick: async () => { const t = await (await fetch("/api/troubleshoot/report")).text(); await navigator.clipboard.writeText(t).catch(() => {}); toast("Report copied."); } }, "Copy the report"),
        h(
          "button",
          {
            class: "b",
            onclick: async () => {
              const r = await api.get("troubleshoot");
              const lines = r.checks.filter((c: any) => c.state !== "ok").map((c: any) => `- [${c.state}] ${c.title}: ${c.detail}`);
              const url = `https://github.com/aijacob/ada/issues/new?title=${encodeURIComponent("Problem: ")}&body=${encodeURIComponent(`What happened:\n\n\nChecks:\n${lines.join("\n") || "- all ok"}\n\n(Paste the copied report here if you can.)`)}`;
              window.open(url, "_blank", "noopener");
            },
          },
          "Report it on GitHub",
        ),
      ),
    ),
  );
  void run();
}
