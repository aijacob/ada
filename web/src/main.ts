import "./styles.css";
import { api, Link } from "./app/api";
import { $, h, icon, store, toast } from "./app/dom";
import { openPanel, closePanel, panelOpen } from "./app/panels";
import { Listener, SentenceBuffer, Speaker, type VoiceSpec } from "./app/voice";
import { InWindowModel } from "./app/webllm";
import { kokoro } from "./app/kokoro";
import { Stage } from "./figure/stage";

export interface Character {
  id: string;
  name: string;
  tagline: string;
  persona: any;
  voice: VoiceSpec;
  appearance: any;
  memory: any;
  tools: string[];
  model?: any;
  bundled?: boolean;
}
export interface Scene {
  id: string;
  name: string;
  characters: string[];
  mode: string;
  maxSpeakers: number;
}

/** Everything the panels need to read or change. */
export const app = {
  characters: [] as Character[],
  scenes: [] as Scene[],
  config: null as any,
  platform: "",
  sceneId: store.get("scene", "solo"),
  link: new Link(),
  stage: null as unknown as Stage,
  speaker: new Speaker(),
  listener: null as unknown as Listener,
  webllm: null as unknown as InWindowModel,
  entered: false,
  async refresh() {
    const s = await api.get("state");
    this.characters = s.characters;
    this.scenes = s.scenes;
    this.config = s.config;
    this.platform = s.platform;
    setBrain(s.brain, !/offline/i.test(s.brain));
    setInboxCount(s.unread ?? 0);
    renderScenes();
    return s;
  },
  scene(): Scene | undefined {
    return this.scenes.find((s) => s.id === this.sceneId) ?? this.scenes[0];
  },
  char(id: string) {
    return this.characters.find((c) => c.id === id);
  },
  cast(): Character[] {
    return (this.scene()?.characters ?? []).map((id) => this.char(id)).filter((c): c is Character => !!c);
  },
  showCast(chars?: Character[], instant = false) {
    const list = chars ?? this.cast();
    this.stage.setCast(list.map((c) => ({ id: c.id, appearance: c.appearance })));
    if (this.entered || instant) this.stage.summonAll(instant);
    if (list[0]) setAccent(list[0]);
  },
  serverStt(): boolean {
    const b = this.config?.brains ?? [];
    return b.some((x: any) => (x.id === "groq" || x.id === "openai") && x.apiKey);
  },
};

/* ---------------- layout ---------------- */

const root = $("#app")!;
const intro = h(
  "div",
  { class: "intro" },
  h(
    "div",
    { class: "intro-inner" },
    h("img", { src: "/brand/ada-letters.svg", alt: "ADA" }),
    h("p", null, "Your Adaptive Digital Ally"),
    h("button", { class: "btn-enter", onclick: () => enter() }, "Enter"),
    h("small", null, "the click turns on sound · her body weaves itself out of her heart"),
  ),
);

const brainPill = h("button", { class: "brain", title: "The brain answering right now. Click to manage the chain.", onclick: () => openPanel("settings", "brains") }, h("i", { class: "dot off" }), h("span", null, "…"));
const scenesEl = h("nav", { class: "scenes", "aria-label": "Scenes" });
const iconBtn = (name: string, title: string, onclick: () => void) => h("button", { class: "ib", title, "aria-label": title, onclick }, icon(name));
const cortexBtn = iconBtn("pulse", "Cortex: show what ADA is thinking", () => toggleCortex());
const muteBtn = iconBtn(app.speaker.muted ? "mute" : "volume", "Mute voices", () => toggleMute());
const inboxBadge = h("i", { class: "badge", hidden: true });
const inboxBtn = h("button", { class: "ib inbox-btn", title: "Inbox", "aria-label": "Inbox", onclick: () => openPanel("console", "inbox") }, icon("inbox"), inboxBadge);
export function setInboxCount(n: number) {
  inboxBadge.hidden = !n;
  inboxBadge.textContent = n > 9 ? "9+" : String(n);
}
const top = h(
  "header",
  { class: "top" },
  h("img", { class: "brand", src: "/brand/ada-wordmark-dark.svg", alt: "ADA" }),
  scenesEl,
  h("div", { class: "spacer" }),
  brainPill,
  h(
    "div",
    { class: "icons" },
    cortexBtn,
    muteBtn,
    inboxBtn,
    iconBtn("console", "Console: sessions, automations, knowledge, activity", () => openPanel("console")),
    iconBtn("studio", "Studio: characters and scenes", () => openPanel("studio")),
    iconBtn("memory", "Memory", () => openPanel("memory")),
    iconBtn("commands", "Commands", () => openPanel("commands")),
    iconBtn("settings", "Settings", () => openPanel("settings")),
    iconBtn("expand", "Full screen (F11)", () => toggleFullscreen()),
  ),
);

const capYou = h("div", { class: "cap-you" });
const capWho = h("div", { class: "cap-who" });
const capText = h("div", { class: "cap-text", "aria-live": "polite" });
const captions = h("div", { class: "captions" }, capYou, capWho, capText);
const cortex = h("div", { class: `cortex ${store.get("cortex", true) ? "" : "hidden"}`, "aria-label": "Cortex activity" });
cortexBtn.classList.toggle("on", store.get("cortex", true));
const approvals = h("div", { class: "approvals" });

const micBtn = h("button", { class: "mic", type: "button", title: "Talk (Space)", "aria-label": "Talk" }, icon("mic"));
const input = h("input", { placeholder: "Talk to ADA, or type a command…", "aria-label": "Message", autocomplete: "off" });
const hfBtn = h("button", { class: "hf", type: "button", title: "Hands-free: ADA keeps listening" }, "hands-free");
const dock = h(
  "form",
  {
    class: "dock",
    onsubmit: (e: Event) => {
      e.preventDefault();
      const t = input.value.trim();
      if (t) say(t);
      input.value = "";
    },
  },
  micBtn,
  input,
  hfBtn,
  h("button", { class: "send", type: "submit", "aria-label": "Send" }, icon("send")),
);

root.append(intro, top, cortex, captions, approvals, dock);

/* ---------------- helpers ---------------- */

function setBrain(label: string, online: boolean) {
  brainPill.querySelector("span")!.textContent = label;
  brainPill.querySelector(".dot")!.classList.toggle("off", !online);
}

function setAccent(c: Character) {
  const p = c.appearance.palette;
  document.documentElement.style.setProperty("--accent", p.primary);
  document.documentElement.style.setProperty("--accent-2", p.accent);
  document.documentElement.style.setProperty("--core", p.core);
}

export function renderScenes() {
  scenesEl.replaceChildren(
    ...app.scenes.map((s) =>
      h(
        "button",
        {
          class: `scene ${s.id === app.sceneId ? "on" : ""}`,
          title: `${s.characters.length} on stage · ${s.mode}`,
          onclick: () => switchScene(s.id),
        },
        s.name,
      ),
    ),
  );
}

export function switchScene(id: string) {
  if (!app.scenes.some((s) => s.id === id)) return;
  app.speaker.stop();
  app.sceneId = id;
  store.set("scene", id);
  app.link.sceneId = id;
  app.link.send({ type: "join" });
  renderScenes();
  app.showCast();
  if (app.entered) greetAll();
}

function trace(stage: string, detail: string, kind = "") {
  const row = h("div", { class: `tr ${kind}` }, h("b", null, stage), h("span", { title: detail }, detail));
  cortex.prepend(row);
  while (cortex.children.length > 40) cortex.lastChild?.remove();
}

function toggleCortex() {
  const on = cortex.classList.toggle("hidden") === false;
  cortexBtn.classList.toggle("on", on);
  store.set("cortex", on);
}

function toggleMute() {
  app.speaker.muted = !app.speaker.muted;
  store.set("muted", app.speaker.muted);
  muteBtn.replaceChildren(icon(app.speaker.muted ? "mute" : "volume"));
  if (app.speaker.muted) app.speaker.stop();
  toast(app.speaker.muted ? "Voices muted. Captions only." : "Voices on.");
}

function toggleFullscreen() {
  const w = window as any;
  if (w.adaDesktop?.toggleFullscreen) return w.adaDesktop.toggleFullscreen();
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

let capTimer = 0;
function caption(who: string, text: string) {
  captions.classList.remove("fade");
  capWho.textContent = who;
  capText.textContent = text;
  clearTimeout(capTimer);
}
function fadeCaptions(after = 4500) {
  clearTimeout(capTimer);
  capTimer = window.setTimeout(() => captions.classList.add("fade"), after);
}

/* ---------------- conversation ---------------- */

function say(text: string) {
  if (!app.entered) enter();
  app.speaker.stop();
  capYou.textContent = `“${text}”`;
  captions.classList.remove("fade");
  capWho.textContent = "";
  capText.textContent = "";
  for (const c of app.cast()) app.stage.get(c.id)?.setState("listening");
  app.link.send({ type: "say", text });
}

function greetAll() {
  for (const c of app.cast()) app.link.send({ type: "greet", characterId: c.id });
}

const buffers = new Map<string, { text: string; sentences: SentenceBuffer }>();

app.link.on("route", (e) => {
  trace("route", e.reason);
  for (const id of e.speakers) app.stage.get(id)?.setState("thinking");
});
app.link.on("speaking", (e) => {
  app.stage.setActive(e.characterId);
  const c = app.char(e.characterId);
  if (c) setAccent(c);
  app.stage.get(e.characterId)?.setState("thinking");
  const c2 = app.char(e.characterId);
  buffers.set(e.characterId, {
    text: "",
    sentences: new SentenceBuffer((s) => c2 && app.speaker.say(c2.id, s, c2.voice)),
  });
});
app.link.on("token", (e) => {
  const b = buffers.get(e.characterId);
  if (!b) return;
  b.text += e.text;
  b.sentences.push(e.text);
  caption(app.char(e.characterId)?.name ?? "", b.text.replace(/\[\[[^\]]*\]\]/g, ""));
});
app.link.on("reply", (e) => {
  const b = buffers.get(e.characterId);
  if (b) {
    b.sentences.flush();
    buffers.delete(e.characterId);
  }
  caption(app.char(e.characterId)?.name ?? "", e.text);
  if (!app.speaker.busy) settle();
});
app.link.on("expression", (e) => {
  const f = app.stage.get(e.characterId);
  if (!f) return;
  if (e.kind === "look") {
    const other = app.stage.get(e.value);
    if (other) f.look({ yaw: other.position.x > f.position.x ? 0.26 : -0.26, pitch: 0 }, 3);
    else f.look(e.value);
  } else if (e.kind === "mood") f.setMood(e.value);
  else if (e.kind === "gesture") f.doGesture(e.value);
});
app.link.on("trace", (e) => trace(e.stage, e.detail, e.stage === "fallback" ? "err" : ""));
app.link.on("tool", (e) => {
  trace(e.name, e.result.split("\n")[0], "tool");
  // anything ADA looked at or captured is shown, so you always know when she sees your screen
  const img = (e as any).images?.[0];
  if (img) showShot(img, e.name === "take_screenshot" ? "Screenshot saved to Pictures › ADA Screenshots" : "ADA looked at your screen", e.name === "take_screenshot" ? 7000 : 3200);
});

function showShot(src: string, label: string, ms: number) {
  $(".shot")?.remove();
  const card = h("figure", { class: "shot" }, h("img", { src, alt: label }), h("figcaption", null, label));
  document.body.append(card);
  requestAnimationFrame(() => card.classList.add("show"));
  setTimeout(() => {
    card.classList.remove("show");
    setTimeout(() => card.remove(), 400);
  }, ms);
}
app.link.on("brain", (e) => setBrain(e.label, !/offline/i.test(e.label)));
app.link.on("memory", (e) => {
  for (const m of e.added) trace("memory", m.text, "tool");
  if (e.added[0]) toast(`Remembered: ${e.added[0].text}`, "mem");
});
app.link.on("error", (e) => {
  trace("error", e.message, "err");
  toast(e.message);
  settle();
});
app.link.on("browser-model", () => void app.refresh());
app.link.on("inbox", (e) => setInboxCount(e.unread));
// background work (tasks, loops) finished: show it, and say it if asked to
app.link.on("notice", (e) => {
  toast(`${e.title}`, "mem");
  trace("automation", `${e.title}: ${String(e.text).split("\n")[0]}`, "tool");
  const c = app.char(e.characterId);
  if (e.speak && c && app.entered) app.speaker.say(c.id, String(e.text).slice(0, 600), c.voice);
});
app.link.on("link", (e) => {
  if (!e.up) setBrain("reconnecting…", false);
  else void app.refresh();
});

app.link.on("approval", (e) => {
  const c = app.char(e.characterId);
  const card = h(
    "div",
    { class: "approval", id: `ap-${e.id}`, role: "alertdialog", "aria-label": e.title },
    h("h4", null, e.title),
    h("pre", null, e.detail),
    h(
      "div",
      { class: "row" },
      h("button", { class: "b primary", onclick: () => app.link.send({ type: "approve", id: e.id, ok: true }) }, "Yes, go ahead"),
      (e as any).always ? h("button", { class: "b", title: "Don't ask again for this (change it in Settings › Platform)", onclick: () => app.link.send({ type: "approve", id: e.id, ok: true, always: true }) }, "Always allow") : null,
      h("button", { class: "b", onclick: () => app.link.send({ type: "approve", id: e.id, ok: false }) }, "No"),
      h("small", null, (e as any).always ? "or say “yes”, “always” or “no”" : "or say “yes” / “no”"),
    ),
  );
  approvals.append(card);
  const first = e.detail.split("\n")[0].slice(0, 160);
  if (c) app.speaker.say(c.id, `${e.title}. ${/^(To:|\/|[A-Z]:\\)/.test(first) ? "" : `“${first}”.`} Shall I?`, c.voice);
  trace("approval", e.title, "tool");
});
app.link.on("approval-closed", (e) => {
  $(`#ap-${e.id}`)?.remove();
  trace("approval", e.ok ? "approved" : "declined", e.ok ? "" : "err");
});

app.speaker.onStart = (id) => {
  app.stage.get(id)?.setState("talking");
  app.listener?.setPaused(true);
};
app.speaker.onLevel = (id, level) => app.stage.get(id)?.setTalk(level);
app.speaker.onEnd = (id) => app.stage.get(id)?.setState("idle");
app.speaker.onIdle = () => {
  wake.lastTalk = Date.now();
  settle();
  setTimeout(() => app.listener?.setPaused(false), 350);
};

function settle() {
  if (app.speaker.busy || buffers.size) return;
  for (const c of app.cast()) app.stage.get(c.id)?.setState(app.listener?.isLive ? "listening" : "idle");
  fadeCaptions();
}

/* ---------------- listening ---------------- */

app.listener = new Listener({
  onInterim: (t) => {
    capYou.textContent = t ? `“${t}”` : "";
    captions.classList.remove("fade");
  },
  onFinal: (t) => {
    if (!t) return;
    if (dictation.on) return dictation.hear(t);
    if (!app.listener.handsFree) app.listener.stop();
    const heard = wake.filter(t);
    if (heard === null) return;
    if (dictation.start(heard)) return;
    say(heard);
  },
  onSpeechStart: () => {
    // barge-in: you start talking, ADA stops
    if (app.speaker.busy) {
      app.speaker.stop();
      app.link.send({ type: "interrupt" });
    }
    for (const c of app.cast()) app.stage.get(c.id)?.setState("listening");
  },
  onState: (live, busy) => {
    micBtn.classList.toggle("live", live);
    micBtn.classList.toggle("busy", !!busy);
    for (const c of app.cast()) if (app.stage.get(c.id)?.state !== "talking") app.stage.get(c.id)?.setState(live ? "listening" : "idle");
  },
  onError: (m) => {
    toast(m);
    trace("voice", m, "err");
  },
});

/**
 * Wake word: with hands-free on and "Only when I say her name" set, ADA ignores speech
 * that doesn't start with her name, except right after she has spoken (a follow-up).
 */
const wake = {
  get on() {
    return store.get("wakeWord", !!(window as any).adaDesktop);
  },
  lastTalk: 0,
  names(): string[] {
    const names = app.cast().map((c) => c.name.toLowerCase());
    return [...new Set([...names, "ada", "aida", "ayda", "ader", "ada's"])];
  },
  /** The request without the name, or null when it wasn't meant for ADA. */
  filter(t: string): string | null {
    if (!this.on || !app.listener.handsFree) return t;
    const followUp = Date.now() - this.lastTalk < 9000 || app.speaker.busy || !!document.querySelector(".approval");
    const re = new RegExp(`^\\s*(?:(?:hey|hi|ok|okay|hello|yo)[,\\s]+)?(${this.names().map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b[\\s,.!?:]*`, "i");
    const m = re.exec(t);
    if (m) {
      const rest = t.slice(m[0].length).trim();
      if (!rest) {
        // just her name: wake up and wait for the request
        this.lastTalk = Date.now();
        (window as any).adaDesktop?.wake?.();
        const c = app.cast()[0];
        if (c) app.speaker.say(c.id, "Yes?", c.voice);
        return null;
      }
      (window as any).adaDesktop?.wake?.();
      return rest;
    }
    return followUp ? t : null;
  },
};

/** Dictation: "start dictation", then everything you say is typed into the app in front. */
const dictation = {
  on: false,
  start(t: string): boolean {
    if (!/^(start|begin|take)\s+(dictation|dictating|typing what i say)\b|^dictate( for me)?$|^type what i say$/i.test(t.trim())) return false;
    this.on = true;
    document.body.classList.add("dictating");
    const c = app.cast()[0];
    if (c) app.speaker.say(c.id, "Dictating. Click where the text should go. Say stop dictation when you're done.", c.voice);
    toast("Dictation on: what you say is typed into the app in front. Say “stop dictation” to finish.", "mem");
    if (!app.listener.handsFree) hfBtn.click();
    (window as any).adaDesktop?.stepAside?.();
    return true;
  },
  hear(t: string) {
    const text = t.trim();
    if (/^(stop|end|finish|cancel)\s+(dictation|dictating|typing)\b/i.test(text) || /^stop dictation$/i.test(text)) {
      this.on = false;
      document.body.classList.remove("dictating");
      toast("Dictation off.");
      const c = app.cast()[0];
      if (c) app.speaker.say(c.id, "Done.", c.voice);
      return;
    }
    let out = text
      .replace(/\s*\bnew paragraph\b[.,]?\s*/gi, "\n\n")
      .replace(/\s*\bnew line\b[.,]?\s*/gi, "\n")
      .replace(/\s*\b(comma)\b/gi, ",")
      .replace(/\s*\b(full stop|period)\b/gi, ".")
      .replace(/\s*\bquestion mark\b/gi, "?")
      .replace(/\s*\bexclamation (mark|point)\b/gi, "!");
    if (!/\n$/.test(out)) out += " ";
    capYou.textContent = `⌨ ${text}`;
    captions.classList.remove("fade");
    void fetch("/api/dictate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: out }) })
      .then(async (r) => (r.ok ? null : toast(`Couldn't type that: ${(await r.json().catch(() => ({}))).error ?? r.status}`)))
      .catch(() => toast("Couldn't reach ADA to type that."));
  },
};

function toggleMic() {
  if (!app.entered) enter();
  if (app.listener.isLive) app.listener.stop();
  else void app.listener.start(app.serverStt());
}
micBtn.addEventListener("click", (e) => {
  e.preventDefault();
  toggleMic();
});
hfBtn.addEventListener("click", (e) => {
  e.preventDefault();
  app.listener.handsFree = !app.listener.handsFree;
  hfBtn.classList.toggle("on", app.listener.handsFree);
  store.set("handsFree", app.listener.handsFree);
  app.listener.stop();
  if (app.listener.handsFree) void app.listener.start(app.serverStt());
  toast(app.listener.handsFree ? "Hands-free on. Just talk." : "Hands-free off. Tap the mic or press Space.");
});

window.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
  if (e.key === "Escape") {
    if (panelOpen()) closePanel();
    else {
      app.speaker.stop();
      app.link.send({ type: "interrupt" });
    }
  } else if (e.code === "Space" && !typing && !e.repeat) {
    e.preventDefault();
    toggleMic();
  } else if (e.key === "F11" && (window as any).adaDesktop) {
    e.preventDefault();
    toggleFullscreen();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    input.focus();
  } else if (e.key.toLowerCase() === "z" && !typing && !e.ctrlKey && !e.metaKey) {
    document.body.classList.toggle("zen");
  }
});

/* ---------------- boot ---------------- */

function enter() {
  if (app.entered) return;
  app.entered = true;
  intro.classList.add("gone");
  app.speaker.unlock();
  // start loading the natural voice now; the browser voice covers the first lines if it isn't ready yet
  if (app.characters.some((c) => c.voice.engine === "kokoro")) kokoro.load();
  app.stage.summonAll(false);
  // greet once the figures have finished weaving
  setTimeout(greetAll, 3600);
  if (store.get("handsFree", false)) hfBtn.click();
}

async function boot() {
  app.stage = new Stage($("#stage")!);
  app.webllm = new InWindowModel(app.link);
  (window as any).ada = app;
  app.link.sceneId = app.sceneId;
  app.link.connect();
  try {
    await app.refresh();
  } catch (e) {
    toast(`Can't reach ADA's server: ${(e as Error).message}`);
  }
  if (!app.scene()) app.sceneId = app.scenes[0]?.id ?? "solo";
  app.link.sceneId = app.sceneId;
  renderScenes();
  app.showCast();
  app.stage.start();
  const remembered = store.get<string | null>("webllm", null);
  if (remembered && app.webllm.supported) void app.webllm.load(remembered);
  // desktop app: Ctrl+Shift+Space from anywhere brings ADA up and starts listening
  (window as any).adaDesktop?.onSummon?.(() => {
    if (!app.entered) enter();
    if (!app.listener.isLive) toggleMic();
  });
  // compact: a small ADA in the corner of the screen while she works in other apps
  (window as any).adaDesktop?.onCompact?.((on: boolean) => {
    document.body.classList.toggle("compact", on);
    app.stage.resize();
  });
  // clicking the small corner ADA brings her back full size
  document.addEventListener("click", (e) => {
    if (document.body.classList.contains("compact") && !(e.target as HTMLElement).closest(".approval")) (window as any).adaDesktop?.compact?.(false);
  });
  // the desktop app (and a ?go link) skips the Enter click
  if ((window as any).adaDesktop || new URLSearchParams(location.search).has("go")) setTimeout(enter, 400);
}

void boot();
