import { app, renderScenes, switchScene, type Character } from "../main";
import { api } from "./api";
import { $, debounce, h, icon, store, toast } from "./dom";
import { IN_WINDOW_MODELS } from "./webllm";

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
  current = null;
  onClose?.();
  onClose = null;
  document.querySelectorAll(".ib.on").forEach((b) => b.getAttribute("title")?.startsWith("Cortex") || b.classList.remove("on"));
}

function shell(title: string, tabs: [string, string][], active: string, render: (tab: string, body: HTMLElement) => void | Promise<void>) {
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
    ...(tabs.length > 1 ? [h("nav", { class: "tabs" }, tabEls)] : []),
    body,
  );
  select(active);
  drawer.classList.add("open");
  if (window.innerWidth > 900) document.body.classList.add("panel-open");
  app.stage.setInset(window.innerWidth > 900 ? drawer.getBoundingClientRect().width || 480 : 0);
}

export function openPanel(name: string, tab?: string) {
  if (current === name && panelOpen() && !tab) return closePanel();
  onClose?.();
  onClose = null;
  current = name;
  if (name === "studio") studio(tab);
  else if (name === "memory") memory();
  else if (name === "commands") commands();
  else settings(tab);
}

/* ---------------- form helpers ---------------- */

const field = (label: string, control: HTMLElement, hint?: string) => h("label", { class: "f" }, h("span", null, label), control, hint ? h("small", { class: "muted" }, hint) : null);
const text = (value: string, oninput: (v: string) => void, attrs: Record<string, any> = {}) => h("input", { type: "text", value: value ?? "", oninput: (e: Event) => oninput((e.target as HTMLInputElement).value), ...attrs });
const area = (value: string, oninput: (v: string) => void, rows = 3) => h("textarea", { rows, value: value ?? "", oninput: (e: Event) => oninput((e.target as HTMLTextAreaElement).value) });
const select = (value: string, options: [string, string][], onchange: (v: string) => void) =>
  h("select", { onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) }, options.map(([v, l]) => h("option", { value: v, selected: v === value }, l)));
const toggle = (label: string, checked: boolean, onchange: (v: boolean) => void) =>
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
const sec = (title: string, hint: string | null, ...kids: any[]) => h("section", { class: "sec" }, h("h3", null, title), hint ? h("p", { class: "hint" }, hint) : null, ...kids);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

async function saveConfig(patch: any, msg = "Saved.") {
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
  read_email: "Read email", send_email: "Send email", send_whatsapp: "WhatsApp", find_contact: "Contacts", system_info: "System info",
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
          h("div", { class: "two" }, field("Engine", select(c.voice.engine, [["browser", "Browser voice (free)"], ["openai", "OpenAI voice"], ["elevenlabs", "ElevenLabs"]], (v) => (c.voice.engine = v as any))), field("Voice", voiceInput(c))),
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

  function voiceInput(c: Character) {
    const id = `voices-${c.id}`;
    const list = h("datalist", { id }, ("speechSynthesis" in window ? speechSynthesis.getVoices() : []).map((v) => h("option", { value: v.name })));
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
    [["brains", "Brains"], ["voice", "Voice"], ["hands", "Hands"], ["apps", "Apps"], ["contacts", "Contacts"], ["about", "About"]],
    tab,
    (t, body) => ({ brains: brainsTab, voice: voiceTab, hands: handsTab, apps: appsTab, contacts: contactsTab, about: aboutTab } as any)[t](body),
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
  body.append(
    sec("Brain chain", "ADA tries these top to bottom. If one is down, slow or out of quota, the next one answers. Keys stay on this computer."),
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
const DEFAULT_IDS = new Set(["ollama", "lmstudio", "groq", "openrouter", "together", "mistral", "openai", "anthropic", "browser", "offline"]);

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
        select(l.engine, [["auto", "Automatic"], ["browser", "Browser (Chrome/Edge, online)"], ["server", "Whisper via Groq or OpenAI (needs a key)"], ["local", "Whisper in this window (private, downloads ~150 MB once)"]], (v) => ((l.engine = v as any), store.set("stt", v), l.stop())),
        `Right now: ${l.resolved(app.serverStt())}`,
      ),
      toggle("Start in hands-free mode", store.get("handsFree", false), (v) => store.set("handsFree", v)),
      h("p", { class: "muted" }, "Shortcuts: ", h("span", { class: "kbd" }, "Space"), " talk · ", h("span", { class: "kbd" }, "Esc"), " stop · ", h("span", { class: "kbd" }, "Ctrl K"), " type · ", h("span", { class: "kbd" }, "Z"), " zen"),
    ),
    sec(
      "Speaking",
      "Each character's voice is set in Studio. Premium voices need a key.",
      toggle("Mute all voices (captions only)", app.speaker.muted, (v) => ((app.speaker.muted = v), store.set("muted", v))),
      field("ElevenLabs key", h("input", { type: "password", value: el.apiKey, placeholder: "optional", oninput: (e: Event) => (el.apiKey = (e.target as HTMLInputElement).value) })),
      h("button", { class: "b primary", onclick: () => saveConfig({ elevenlabs: el }) }, "Save"),
    ),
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
  const renderMail = () =>
    mailList.replaceChildren(
      ...hands.mail.map((m: any, i: number) => {
        const status = h("span", { class: "muted" });
        return h(
          "div",
          { class: "card" },
          h("div", { class: "rowx", style: { marginBottom: "8px" } }, ...Object.keys(PRESETS).map((p) => h("button", { class: "chip", onclick: () => (Object.assign(m, PRESETS[p]), renderMail()) }, p))),
          h("div", { class: "two" }, field("Label", text(m.label, (v) => (m.label = v))), field("Address", text(m.address, (v) => (m.address = v), { type: "email" }))),
          h("div", { class: "two" }, field("IMAP server", text(m.imapHost, (v) => (m.imapHost = v))), field("SMTP server", text(m.smtpHost, (v) => (m.smtpHost = v)))),
          h("div", { class: "two" }, field("IMAP port", text(String(m.imapPort), (v) => (m.imapPort = Number(v)))), field("SMTP port", text(String(m.smtpPort), (v) => (m.smtpPort = Number(v))))),
          field("App password", h("input", { type: "password", value: m.password, oninput: (e: Event) => (m.password = (e.target as HTMLInputElement).value) }), "Create an app password in your mail account's security settings; never use your main password."),
          h("div", { class: "rowx" }, h("button", { class: "b small", onclick: async () => { await saveConfig({ hands }); status.textContent = "connecting…"; const r = await api.post("hands/test", { kind: "mail", id: m.id }); status.textContent = `${r.ok ? "✓" : "✗"} ${r.detail}`; } }, "Save & test"), status, h("button", { class: "b small danger", onclick: () => (hands.mail.splice(i, 1), renderMail()) }, "Remove")),
        );
      }),
      h("button", { class: "b small", onclick: () => (hands.mail.push({ id: `mail-${hands.mail.length + 1}`, label: "Email", address: "", imapHost: "", imapPort: 993, smtpHost: "", smtpPort: 465, user: "", password: "" }), renderMail()) }, icon("plus"), " Add email account"),
    );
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
      "Folders ADA can use",
      "ADA can only search, read and open inside these. Secrets like .env files and keys are always off limits.",
      folderList,
      h("form", { class: "rowx", style: { marginTop: "8px" }, onsubmit: (e: Event) => { e.preventDefault(); if (newFolder.value.trim()) { hands.folders.push(newFolder.value.trim()); newFolder.value = ""; renderFolders(); } } }, newFolder, h("button", { class: "b" }, "Add")),
    ),
    sec("Calendar", "Paste a private iCal link. Google Calendar: Settings → your calendar → “Secret address in iCal format”. Outlook: Settings → Calendar → Shared calendars → Publish → ICS.", calList, h("div", { class: "rowx" }, h("button", { class: "b small", onclick: async () => { await saveConfig({ hands }); calStatus.textContent = "reading…"; const r = await api.post("hands/test", { kind: "calendar" }); calStatus.textContent = `${r.ok ? "✓" : "✗"} ${r.detail}`; } }, "Save & test"), calStatus)),
    sec("Email", "Read over IMAP, send over SMTP.", mailList),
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
    h("img", { src: "/brand/ada-wordmark-dark.svg", alt: "ADA", style: { height: "36px", marginBottom: "10px" } }),
    h("p", null, "ADA · Adaptive Digital Ally. Open source under the MIT license, by Athul Iyju Jacob at Old Port Solutions."),
    h("p", { class: "muted" }, "Everything (memory, settings, keys) stays on this computer, in ADA's data folder."),
    h("p", null, h("a", { href: "https://github.com/aijacob/ada", target: "_blank", rel: "noopener", style: { color: "var(--accent)" } }, "github.com/aijacob/ada")),
  );
}

void $;
