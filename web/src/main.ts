import "./styles.css";
import { HomeDuo } from "./ada/home";
import { api, Link } from "./app/api";
import { $, h, icon, store, toast } from "./app/dom";
import { isEcho } from "../../src/voice/echo";
import { openPanel, refreshPanel, closePanel, panelOpen } from "./app/panels";
import { dayChanged } from "./app/daypanels";
import { mindChanged } from "./app/mindpanel";
import { MeetingNotes } from "./app/meeting";
import { Segments } from "./app/segments";
import { applyMyVoice } from "./app/voiceid";
import { int16, Listener, SentenceBuffer, Speaker, type VoiceSpec } from "./app/voice";
import { forVoice } from "../../src/voice/sounds";
import { Meet } from "./ada/meet";
import { OUTFITS, type Frame } from "../../src/looks";
import { localModels, resample } from "./app/localmodels";
import { InWindowModel } from "./app/webllm";
import { kokoro } from "./app/kokoro";
import { cues } from "./app/cues";
import { runSetup, setupNeeded } from "./app/setup";
import { SpeechGate, SPEAK_DEFAULTS } from "../../src/voice/speakable";
import { langInfo, t as phrase, type Lang } from "../../src/voice/i18n";
import { normWords, tidySpeech } from "../../src/voice/words";
import { alikeSaid, correction, learnFromCorrection } from "../../src/voice/train";
import { alike } from "../../src/voice/whose";
import { Stage } from "./figure/stage";
import { fuzzyName, learnedNames } from "./app/wakename";
import { Care } from "./ollie/care";
import { WorldView } from "./world/view";
import { HomeCams } from "./home/view";
import { normLook, type Look } from "./figure/look";
import { AgentWeb, abilityOf } from "./app/agentweb";
import { Overview, VoiceLine } from "./app/overview";
import { Camera } from "./app/camera";
import { Eyes } from "./eyes/eyes";
import { THINGS } from "./ada/things";
import { handAsk, type SwipeTo } from "../../src/hand";
import { GESTURES, cameraAsk, sayWhatISee, type Expression, type Gesture } from "../../src/sight";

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
  /** her better ears: "ready" once the recogniser runs on this computer */
  ears: { state: "off", text: "" } as { state: string; text: string; pct?: number; size?: number },
  /** the living voice, the one that laughs: the same, with whether it has just been fetched */
  living: { state: "off", text: "" } as { state: string; text: string; pct?: number; size?: number; fresh?: boolean; installed?: boolean },
  webllm: null as unknown as InWindowModel,
  /** what stands behind ADA, figure or orb, and every slider of it */
  look: normLook(store.get("look", {})) as Look,
  overview: null as unknown as Overview,
  /** her sight: off until it's turned on, and everything it sees stays in this window */
  camera: null as unknown as Camera,
  /** notes of a meeting, taken by the microphone and the computer's sound */
  meeting: null as unknown as MeetingNotes,
  openPanel,
  closePanel,
  entered: false,
  async refresh() {
    const s = await api.get("state");
    this.characters = s.characters;
    this.scenes = s.scenes;
    this.config = s.config;
    this.platform = s.platform;
    if (this.listener) applyVoice();
    if (this.stage) showDuo();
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
    web?.render();
    showDuo();
  },
  serverStt(): boolean {
    const b = this.config?.brains ?? [];
    return b.some((x: any) => (x.id === "groq" || x.id === "openai") && x.apiKey);
  },
};

/** The voice settings from ADA's config (language, short replies, cues...). */
function voiceCfg(): { language: Lang; short: boolean; cues: boolean; duck: { enabled: boolean }; range: "near" | "room"; loudness: number; keepAwake: boolean } {
  const v = app.config?.voice ?? {};
  return { ...v, language: v.language ?? "en", short: v.short !== false, cues: v.cues !== false, duck: { enabled: v.duck?.enabled !== false }, range: v.range === "room" ? "room" : "near", loudness: Number(v.loudness) || 100, keepAwake: v.keepAwake !== false };
}

/** Keep the computer awake while ADA is listening hands-free (and the screen on when you talk from across the room). */
function keepAwake() {
  const v = voiceCfg();
  const on = v.keepAwake && app.listener?.handsFree && app.listener?.isLive;
  (window as any).adaDesktop?.keepAwake?.(!!on, v.range === "room");
}

/** "Speak louder", "speak quieter", "I'm across the room", "I'm at my desk": settings by voice. */
async function voiceSetting(t: string): Promise<boolean> {
  const s = t.toLowerCase().replace(/[.!?]+$/, "").trim();
  const v = voiceCfg();
  let patch: Record<string, unknown> | null = null;
  let line = "";
  if (/^(?:speak|talk|be) (?:up|louder|a (?:bit|little) louder)$|^(?:louder|volume up|turn (?:your voice|yourself) up)$/.test(s)) {
    const l = Math.min(200, v.loudness + 25);
    patch = { loudness: l };
    line = l >= 200 ? "This is as loud as I go." : "Louder now.";
  } else if (/^(?:speak|talk|be) (?:quieter|softer|more quietly|a (?:bit|little) quieter)$|^(?:quieter|softer|volume down|turn (?:your voice|yourself) down)$/.test(s)) {
    const l = Math.max(50, v.loudness - 25);
    patch = { loudness: l };
    line = "Quieter now.";
  } else if (/^(?:i'?m|i am) (?:across the room|far away|away from (?:the|my) (?:laptop|computer|desk)|on the (?:couch|sofa|bed))$|^(?:listen|hear me) from (?:far away|across the room|a distance)$/.test(s)) {
    patch = { range: "room", loudness: Math.max(v.loudness, 150) };
    line = "Got it. I'll listen for you from across the room and speak up.";
  } else if (/^(?:i'?m|i am) (?:back )?(?:at|near) (?:the|my) (?:laptop|computer|desk)$|^(?:i'?m|i am) back$/.test(s) && v.range === "room") {
    patch = { range: "near", loudness: 100 };
    line = "Welcome back. Normal hearing and voice.";
  }
  // the talk in the room: on, off, forgotten
  if (/^(?:join (?:the|our|this) (?:conversation|chat|talk)|listen (?:in|to the room|to us)|you can listen in)$/.test(s)) (patch = { room: true }), (line = app.listener.handsFree ? "All right. I'll keep the last two minutes of talk in mind, and nothing longer. Say my name when you want me." : "All right. That works while I'm listening hands-free, so switch that on too.");
  else if (/^(?:stop listening (?:in|to the room|to us)|don'?t listen in|leave (?:the|our|this) (?:conversation|chat|talk)|stop joining (?:the|our) conversation)$/.test(s)) (room.clear(), (patch = { room: false }), (line = "Done. I only hear what's said to me again."));
  else if (/^forget (?:what|everything) you (?:just )?(?:heard|overheard)$/.test(s)) {
    room.clear();
    sayAsAda("Forgotten.");
    return true;
  } else if (/^(?:train (?:my|your|the) (?:voice|hearing|ears)|(?:start |open |do )?voice training|learn (?:my voice|how i (?:talk|speak))(?: better)?|you (?:keep|always) (?:mis)?hear(?:ing)? me(?: wrong)?)$/.test(s)) {
    openPanel("settings", "voice");
    sayAsAda("Voice training is open. Press Start, and read me what's on the screen.");
    return true;
  }
  if (!patch) return lookByVoice(s);
  try {
    const r = await api.put("config", { voice: { ...(app.config?.voice ?? {}), ...patch } });
    app.config = r.config;
    applyVoice();
  } catch {
    /* the spoken reply still lands */
  }
  sayAsAda(line);
  return true;
}

/** "Show the mountains", "turn into an orb", "open the live map": the look by voice. */
function lookByVoice(s: string): boolean {
  if (cameraByVoice(s)) return true;
  const l = app.look;
  const has = (re: RegExp) => re.test(s);
  let next: Partial<Look> | null = null;
  let line = "";
  if (has(/^(?:show|bring back|turn on|put back)(?: me)?(?: the)? (?:mountains?|himalayas?|peaks)$/)) (next = { scenery: "himalaya" }), (line = "The mountains are up.");
  else if (has(/^(?:hide|remove|turn off|take away)(?: the)? (?:mountains?|himalayas?|peaks)$/)) (next = { scenery: "nebula" }), (line = "Just the night sky, then.");
  else if (has(/^(?:show|bring back|turn on)(?: the)? ring(?: of light)?$/)) (next = { ring: true }), (line = "Ring on.");
  else if (has(/^(?:hide|remove|turn off|take away)(?: the)? ring(?: of light)?$/)) (next = { ring: false }), (line = "Ring off.");
  else if (has(/^(?:turn into|become|be|show me|switch to) (?:an?|the|your) orb$/)) (next = { body: "orb" }), (line = "Like this?");
  else if (has(/^(?:be yourself(?: again)?|turn back(?: into yourself)?|(?:turn into|become|be|show me|switch to) (?:a |the |your )?(?:figure|human|person|body))$/)) (next = { body: "figure" }), (line = "Here I am.");
  else if (has(/^(?:show|open)(?: me)?(?: the| your)? (?:live map|map of (?:your )?(?:abilities|agents)|agents|abilities)$/)) {
    toggleWeb(true);
    sayAsAda("This is everything I can do. Pick one to see more.");
    return true;
  } else if (has(/^(?:hide|close)(?: the| your)? (?:live map|agents|abilities)$/)) {
    toggleWeb(false);
    return true;
  }
  if (!next) return false;
  setLook({ ...l, ...next });
  sayAsAda(line);
  return true;
}

/** Apply the language and cue settings to the voice in and out. */
function applyVoice() {
  const v = voiceCfg();
  const info = langInfo(v.language);
  app.listener.language = info.id === "de" ? "german" : info.id === "ar" ? "arabic" : "english";
  app.listener.speechLang = info.bcp47;
  app.speaker.lang = info.id;
  app.speaker.loudness = v.loudness / 100;
  app.listener.range = v.range;
  app.listener.words = normWords(app.config?.voice?.words);
  applyMyVoice(app.listener);
  cues.enabled = v.cues;
  keepAwake();
}

/** Say a line in ADA's voice (outside a conversation turn). */
function sayAsAda(text: string) {
  const c = app.char("ada") ?? app.cast()[0];
  if (!c) return;
  caption(c.name, text);
  app.speaker.say(c.id, text, c.voice);
}
(window as any).__adaRunSetup = () => runSetup({ app, say: sayAsAda });
(window as any).__adaOpenPanel = (name: string, tab?: string) => openPanel(name, tab);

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
// the token meter: API tokens used today (and how much of a daily budget, when one is set)
const meterNum = h("span", null, "0");
const meterFill = h("i", { class: "fill" });
const meterPill = h(
  "button",
  { class: "meter", title: "API tokens used today. Click for the breakdown by brain.", "aria-label": "Token usage", onclick: () => openPanel("console", "usage") },
  h("small", null, "tokens"),
  meterNum,
  h("b", { class: "bar" }, meterFill),
);
/** Show today's usage in the top bar. */
export function setUsage(u: any) {
  if (!u?.today) return;
  const used = u.today.api ?? 0;
  meterNum.textContent = tokens(used);
  const share = u.limit > 0 ? Math.min(1, used / u.limit) : 0;
  meterPill.classList.toggle("budget", u.limit > 0);
  meterPill.classList.toggle("warn", u.limit > 0 && share >= 0.8);
  meterPill.classList.toggle("over", u.limit > 0 && used >= u.limit);
  meterFill.style.width = `${Math.round(share * 100)}%`;
  meterPill.title = `API tokens today: ${used.toLocaleString()}${u.limit > 0 ? ` of ${u.limit.toLocaleString()} (${Math.round(share * 100)}%)` : ""} · ${u.today.calls} calls · this week ${tokens(u.week.api)} · 30 days ${tokens(u.month.api)}. Click for the breakdown.`;
}
/** 1234 to "1.2k", 2500000 to "2.5M". */
export function tokens(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return String(n);
}
const iconBtn = (name: string, title: string, onclick: () => void) => h("button", { class: "ib", title, "aria-label": title, onclick }, icon(name));
const cortexBtn = iconBtn("pulse", "Cortex: show what ADA is thinking", () => toggleCortex());
const muteBtn = iconBtn(app.speaker.muted ? "mute" : "volume", "Mute voices", () => toggleMute());
const inboxBadge = h("i", { class: "badge", hidden: true });
const inboxBtn = h("button", { class: "ib inbox-btn", title: "Inbox", "aria-label": "Inbox", onclick: () => openPanel("console", "inbox") }, icon("inbox"), inboxBadge);
export function setInboxCount(n: number) {
  inboxBadge.hidden = !n;
  inboxBadge.textContent = n > 9 ? "9+" : String(n);
}
const webBtn = iconBtn("map", "Live map: everything ADA can do, lit up as she uses it", () => toggleWeb());
webBtn.classList.add("keeps");
const meetBtn = iconBtn("face", "Face to face: see her up close, change her clothes, take a picture", () => (meet.on ? meet.close() : void meet.open()));
meetBtn.classList.add("keeps");
const camBtn = iconBtn("camera", "Camera: follow you, hand signs, expressions", () => openPanel("camera"));
camBtn.classList.add("keeps", "cam-btn");
const top = h(
  "header",
  { class: "top" },
  h("img", { class: "brand", src: "/brand/ada-wordmark-dark.svg", alt: "ADA" }),
  scenesEl,
  h("div", { class: "spacer" }),
  meterPill,
  brainPill,
  h(
    "div",
    { class: "icons" },
    meetBtn,
    webBtn,
    camBtn,
    cortexBtn,
    muteBtn,
    inboxBtn,
    iconBtn("world", "The world now: quakes, storms, the space station", () => (world.open ? world.close() : void world.show())),
    iconBtn("you", "You: talk, mood, journal, health", () => openPanel("care")),
    iconBtn("day", "My day: your briefing, lists, watched pages, meetings", () => openPanel("day")),
    iconBtn("mind", "Mind: what she learned, skills, the team, how well she does", () => openPanel("mind")),
    iconBtn("console", "Console: sessions, automations, knowledge, activity", () => openPanel("console")),
    iconBtn("studio", "Studio: characters and scenes", () => openPanel("studio")),
    iconBtn("memory", "Memory", () => openPanel("memory")),
    iconBtn("commands", "Commands", () => openPanel("commands")),
    iconBtn("look", "Look: ADA and Mint, the mountains, the ring", () => openPanel("look")),
    iconBtn("settings", "Settings", () => openPanel("settings")),
    iconBtn("expand", "Full screen (F11)", () => toggleFullscreen()),
  ),
);

/** The painted ADA and Mint, with the cat and the corgi (web/src/ada). */
const duo = new HomeDuo({
  inset: () => app.stage?.inset ?? 0,
  settings: () => openPanel("look"),
  desktop: (window as any).adaDesktop ? () => void api.put("config", { voice: { ...voiceCfg(), buddy: { ...(voiceCfg() as any).buddy, enabled: true } } }).then((r: any) => ((app.config = r.config), toast("I'm on your desktop now, just above the taskbar.")), (e: Error) => toast(e.message)) : undefined,
  ready: () => showDuo(),
  bring: (who) => present(who),
  outfit: (who) => meet.s.outfit[who],
  touched: (what) => app.link.send({ type: "touch", what }),
});
/** Face to face with her (web/src/ada/meet.ts). */
const meet: Meet = new Meet({
  who: () => (app.cast()[0]?.id === "mint" || (app.cast()[0]?.id !== "ada" && duo.who === "mint") ? "mint" : "ada"),
  bring: (who) => (present(who), void meet.open(who)),
  touched: (_who, what) => app.link.send({ type: "touch", what }),
  dressed: () => tellOutfits(),
  voices: () => {
    const v = app.char(meet.who)?.voice;
    return { engine: v?.engine ?? "", voice: v?.voice ?? "", state: app.living.state, text: app.living.text, pct: app.living.pct, installed: !!app.living.installed, mb: Math.round((app.living.size ?? 425e6) / 1e6) };
  },
  voice: (pick) => void giveVoice(meet.who, pick),
  full: () => toggleFullscreen(),
  shown: (on) => {
    if (on && panelOpen()) closePanel();
    meetBtn.classList.toggle("on", on);
    showDuo();
    app.stage?.setCovered(on);
  },
});
(window as any).__meet = meet;
function tellOutfits() {
  app.link.send({ type: "outfit", ...meet.s.outfit });
  duo.dress();
  (window as any).adaDesktop?.buddy?.("outfit", meet.s.outfit);
}
/**
 * Give one of them another voice: "natural", or one of the living ones (grace, emma, archer, miles), which are fetched
 * the first time. What she sounded like before is kept, so "natural" brings that back.
 */
async function giveVoice(who: string, pick: string) {
  const c = app.char(who);
  if (!c) return;
  const was = store.get<Record<string, string>>("naturalVoice", {});
  if (pick !== "natural" && app.speaker.lang !== "en") return sayAsAda("My living voices speak English only, so I'll keep this one.");
  if (c.voice.engine === "kokoro") store.set("naturalVoice", { ...was, [who]: c.voice.voice });
  const voice = pick === "natural" ? { ...c.voice, engine: "kokoro" as const, voice: was[who] ?? (who === "mint" ? "af_bella" : "af_heart") } : { ...c.voice, engine: "lively" as const, voice: pick || (who === "mint" ? "emma" : "grace") };
  const here = !!app.living.installed;
  try {
    if (pick !== "natural" && !here) await api.post("lively/get");
    const saved = await api.put(`characters/${who}`, { ...c, voice });
    const i = app.characters.findIndex((x) => x.id === who);
    if (i >= 0) app.characters[i] = saved;
    meet.refresh();
    app.speaker.stop();
    const say = pick === "natural" ? "Back to this voice." : here ? "[[sound:laugh]] Okay, this is me now. What do you think?" : "I'm getting that voice now. I'll change over when it's here.";
    app.speaker.unlock();
    app.speaker.say(who, forVoice(say), app.char(who)!.voice);
    caption(app.char(who)!.name, say.replace(/\[\[[^\]]*\]\]\s*/g, ""));
  } catch (e) {
    toast(`Couldn't change the voice: ${(e as Error).message}`);
  }
}
(window as any).__giveVoice = giveVoice;
/** What was said about seeing her: "face to face", "come closer", "wear the green one", "take a selfie". */
function meetDo(what: string) {
  const [a, b] = what.split(":"), who = meet.on ? meet.who : app.cast()[0]?.id === "mint" ? "mint" : "ada";
  if (a === "leave") return meet.close();
  if (a === "voice") return void giveVoice(who, b);
  if (a === "outfit") {
    const now = OUTFITS.findIndex((o) => o.id === meet.s.outfit[who]);
    return meet.wear(b === "next" ? OUTFITS[(now + 1) % OUTFITS.length].id : b, who);
  }
  if (a === "place") meet.set({ place: b });
  if (a === "body" || a === "portrait" || a === "close") meet.frame(a as Frame);
  const was = meet.on;
  void meet.open(who);
  if (a === "picture") setTimeout(() => void meet.picture(), was ? 1100 : 3600);
}
/**
 * Only one of them is here at a time, and whoever is here is who answers: ADA, straight business, or Mint, the fun
 * one. Asking for the other one (by name, from a menu, or by going to her conversation) brings her everywhere at
 * once: in this window, on the desktop, and as the one who is spoken with.
 */
function present(who: string, talk = true): boolean {
  const w = who === "mint" ? "mint" : "ada", came = duo.who !== w;
  if (came) duo.save({ who: w });
  const b = (voiceCfg() as any).buddy;
  if (b && b.who !== w) void api.put("config", { voice: { ...voiceCfg(), buddy: { ...b, who: w } } }).then((r: any) => (app.config = r.config), () => {});
  // her own conversation, unless a larger round is sitting together
  const want = w === "mint" ? "mint" : "solo";
  if (talk && (app.sceneId === "solo" || app.sceneId === "mint") && app.sceneId !== want) switchScene(want);
  return came;
}
(window as any).adaPresent = present;
/** The two who are painted. */
const PAINTED_ONES = ["ada", "mint"];
/** They stand in for the figures of light when nobody else is on stage; the others keep their light. */
export function showDuo() {
  const cast = app.stage ? app.cast() : [];
  // one ADA at a time: while she walks on the desktop (in front of every window), she isn't in this one too
  const out = !!(window as any).adaDesktop && !!(voiceCfg() as any).buddy?.enabled;
  const want = !meet.on && app.look.body === "ada" && cast.length > 0 && cast.every((c) => PAINTED_ONES.includes(c.id)) && !document.body.classList.contains("compact");
  void duo.show(want && !out && app.entered);
  app.stage?.setStoodIn(want && !duo.failed);
}
(window as any).__duo = duo;
const capYou = h("div", { class: "cap-you" });
const capWho = h("div", { class: "cap-who" });
const capText = h("div", { class: "cap-text", "aria-live": "polite" });
/** The world beside her: the globe, what is happening on it, public cameras (web/src/world, from Marsad). */
const world = new WorldView({
  get: (p) => api.get(p),
  del: (p) => api.del(p),
  inset: (px) => {
    app.stage?.setInset(px);
    window.dispatchEvent(new Event("ada-layout"));
  },
  accent: () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#9b5cff",
  say: (t) => sayAsAda(t),
});
/** The cameras at home (web/src/home). */
export const homeCams = new HomeCams();
/** The companion's side of the window: answers to tap, the numbers, a breath, an exercise (web/src/ollie). */
const care: Care = new Care({
  speak: (t) => sayAsAda(t),
  busy: () => app.speaker.busy && !app.speaker.muted,
  say: (t) => say(t),
  stopped: (all) => app.link.send({ type: "care-stop", all }),
  pauseListening: (p) => app.listener?.setPaused(p),
});
(window as any).__adaCare = care;
/** Was that a good answer? She learns from it (Mind, Learning). */
const capRate = h("div", { class: "cap-rate", hidden: true });
function askRate(turnId?: string) {
  const press = (liked: boolean) => () => {
    void api.post("checks/react", { turnId, liked }).catch(() => {});
    capRate.replaceChildren(h("span", null, liked ? "Good to know." : "Noted. Tell me what you wanted instead."));
    window.setTimeout(() => (capRate.hidden = true), 2600);
  };
  capRate.hidden = !turnId;
  capRate.replaceChildren(h("button", { type: "button", title: "Good answer", "aria-label": "Good answer", onclick: press(true) }, icon("good")), h("button", { type: "button", title: "Not what I wanted", "aria-label": "Not what I wanted", onclick: press(false) }, icon("bad")));
}
const captions = h("div", { class: "captions" }, capYou, capWho, capText, capRate, care.row);
document.body.append(care.stage, world.el, homeCams.el);
(app as any).homeCams = homeCams;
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
      input.value = "";
      if (t && !lookByVoice(t.toLowerCase().replace(/[.!?]+$/, "").trim())) say(t);
    },
  },
  micBtn,
  input,
  hfBtn,
  h("button", { class: "send", type: "submit", "aria-label": "Send" }, icon("send")),
);

/** The live map around ADA: her characters and abilities, lit up as they're really used. */
const web: AgentWeb = new AgentWeb({
  characters: () => {
    const on = new Set(app.cast().map((c) => c.id));
    return app.characters.map((c) => ({ id: c.id, name: c.name, tagline: c.tagline, colour: c.appearance?.palette?.primary ?? "#9b5cff", expertise: c.persona?.expertise ?? [], onStage: on.has(c.id) }));
  },
  centre: () => app.stage?.ringOnScreen() ?? { x: innerWidth / 2, y: innerHeight * 0.42, r: innerHeight * 0.3, inset: 0 },
  say: (t) => void (lookByVoice(t.toLowerCase().replace(/[.!?]+$/, "").trim()) || say(t)),
  fill: (t) => ((input.value = t), input.focus()),
  bring: (id) => {
    const s = app.scenes.filter((x) => x.characters.includes(id)).sort((a, b) => a.characters.length - b.characters.length)[0];
    if (s) switchScene(s.id);
    else openPanel("studio");
  },
});
webBtn.classList.toggle("on", web.shown);
function toggleWeb(on?: boolean) {
  const shown = web.toggle(on);
  webBtn.classList.toggle("on", shown);
  document.body.classList.toggle("web-on", shown);
}
document.body.classList.toggle("web-on", web.shown);

const overview = (app.overview = new Overview({ openLook: () => openPanel("look"), openTasks: () => openPanel("console", "automations") }));
const voiceLine = new VoiceLine(() => {
  const f = app.cast().map((c) => app.stage?.get(c.id)).find((x) => x && x.state !== "idle");
  const state = f?.state ?? "idle";
  return { state, level: state === "talking" ? (f?.voice ?? 0) : state === "listening" ? app.stage.hearing : 0 };
});
document.body.classList.toggle("no-voiceline", !store.get("voiceLine", true));

/* ---------------- her sight ---------------- */

let toldDesk = 0;
app.camera = new Camera({
  watch: (w) => {
    app.stage?.setWatch(w && { x: w.x, y: w.y, roll: w.roll, walk: app.camera.settings.walk });
    // the painted ADA follows too: the one in this window, and the one on the desktop
    const p = w && { x: w.x, y: w.y, near: w.near, what: w.what, walk: app.camera.settings.walk };
    duo.person(p);
    if (!w || performance.now() - toldDesk > 90) (toldDesk = performance.now()), (window as any).adaDesktop?.buddy?.("look", p);
  },
  swipe: (to) => swipePage(to),
  gesture: (g) => onGesture(g),
  expression: (e) => onExpression(e),
  changed: () => {
    const on = app.camera.state === "on" || app.camera.state === "starting";
    camBtn.classList.toggle("on", on);
    camBtn.classList.toggle("live", on);
    refreshPanel("camera");
  },
  openPanel: () => openPanel("camera"),
});

/** In a browser a swipe moves round ADA's own page; in the desktop app it switches windows (web/src/app/handmouse.ts). */
function swipePage(to: SwipeTo) {
  if (to === "down") return panelOpen() ? closePanel() : void 0;
  if (to === "up") return openPanel("camera");
  const i = app.scenes.findIndex((s) => s.id === app.sceneId), n = app.scenes.length, next = app.scenes[(i + (to === "left" ? 1 : n - 1)) % n];
  if (next && next.id !== app.sceneId) switchScene(next.id), app.camera.flash(next.name);
}

let saidHello = 0;
/** A hand sign that was held: it can do what a headset button can, and nothing more. */
function onGesture(g: Gesture) {
  const does = app.camera.settings.map[g];
  if (does === "none") return;
  const asking = !!document.querySelector(".approval:not(.answered)");
  const busy = app.speaker.busy || app.cast().some((c) => (app.stage.get(c.id)?.state ?? "idle") !== "idle");
  const lead = app.stage.get(app.cast()[0]?.id ?? "");
  const name = GESTURES.find((x) => x.id === g)!.name.split(",")[0];
  const did = (what: string) => (trace("camera", `${name}: ${what}`, "tool"), app.camera.flash(what));
  // on the desktop she makes the sign back
  const back = asking || busy ? "" : ({ up: "thumbs", peace: "peace", wave: "wave" } as Partial<Record<Gesture, string>>)[g];
  if (back) setTimeout(() => (window as any).adaDesktop?.buddy?.("do", back), 60);
  if (does === "allow" || does === "deny") {
    // only an answer when something is being asked; otherwise a friendly nod
    if (asking) return did(does === "allow" ? "yes" : "no"), remoteAction(does);
    lead?.doGesture(does === "allow" ? "nod" : "shake");
    if (does === "allow") lead?.setMood("joy", 4);
  } else if (does === "stop") {
    if (busy) did("stop"), remoteAction("stop");
  } else if (does === "talk") {
    did("listening");
    cues.press();
    if (app.speaker.busy) (app.speaker.stop(), app.link.send({ type: "interrupt" }));
    wake.lastTalk = Date.now(); // the next words are for her, without her name
    if (!app.listener.isLive) toggleMic();
    lead?.setMood("curious", 4);
  } else if (does === "repeat") did("again"), remoteAction("repeat");
  else if (does === "missed") did("what did I miss"), say("what did I miss?");
  else if (does === "scene") {
    const i = app.scenes.findIndex((s) => s.id === app.sceneId);
    const next = app.scenes[(i + 1) % app.scenes.length];
    if (next) did(next.name), switchScene(next.id);
  } else if (does === "hello") {
    for (const c of app.cast()) (app.stage.get(c.id)?.setMood("joy", 6), app.stage.get(c.id)?.doGesture("nod"));
    lead?.doGesture("hair");
    did("hello");
    if (Date.now() - saidHello > 60_000 && !app.speaker.busy) sayAsAda(["Hi there.", "Hello!", "Hey, good to see you."][Math.floor(Math.random() * 3)]);
    saidHello = Date.now();
  }
}

/** Her manner follows your face: a smile back, a softer look when you frown. */
function onExpression(e: Expression) {
  const mood = { smiling: "joy", surprised: "curious", frowning: "concerned", yawning: "calm", "eyes closed": "calm", neutral: "" }[e];
  if (mood) for (const c of app.cast()) app.stage.get(c.id)?.setMood(mood, 7);
  if (e !== "neutral") web.light("sight", e, 2200);
}

/** "Turn on the camera", "can you see me?", "follow me", "control the mouse with my hand": said or typed. */
function cameraByVoice(s: string): boolean {
  const hand = handAsk(s);
  if (hand) {
    const c = app.camera;
    if (hand === "help") {
      openPanel("camera", "hand");
      sayAsAda("Point at the screen for a moment and your hand becomes the mouse. Thumb and finger together clicks, two fingers scroll, an open hand sweeps between windows, and a fist lets go.");
    } else if (hand === "off") sayAsAda(c.settings.hand.on ? "The mouse is all yours." : "Hand control is already off."), void c.hand(false);
    else if (!c.settings.agreed) {
      openPanel("camera", "hand");
      sayAsAda("I need my camera for that. Here's what it does; turn it on there, then switch on hand control.");
    } else void c.hand(true).then((bad) => sayAsAda(bad ? `I couldn't start that: ${bad}` : "Ready. Point at the screen with one finger for a moment, and your hand is the mouse. Make a fist to stop."));
    return true;
  }
  const ask = cameraAsk(s);
  if (!ask) return false;
  const cam = app.camera;
  if (ask === "see") sayAsAda(sayWhatISee({ on: cam.state === "on", seen: cam.seen, expression: cam.expression }));
  else if (ask === "off") {
    if (cam.state === "off") sayAsAda("My camera is already off.");
    else cam.off(), sayAsAda("Camera off.");
  } else if (ask === "unfollow") cam.save({ follow: false }), sayAsAda("I'll stay put.");
  else {
    if (ask === "follow") cam.save({ follow: true, walk: true });
    if (cam.state === "on") sayAsAda(ask === "follow" ? "I'm right with you." : "My camera is on already.");
    else if (!cam.settings.agreed) {
      // the first time, the explanation comes before the camera
      openPanel("camera");
      sayAsAda("Here's what my camera does. Turn it on there when you're ready.");
    } else void cam.on().then((ok) => sayAsAda(ok ? "I can see now." : cam.error || "The camera didn't start."));
  }
  return true;
}

/** Change the look: shown at once, kept a moment later. */
export function setLook(l: Look) {
  app.look = l;
  app.stage?.setLook(l);
  showDuo();
  clearTimeout(lookTimer);
  lookTimer = window.setTimeout(() => store.set("look", app.look), 250);
}
let lookTimer = 0;

root.append(intro, web.el, overview.el, top, cortex, captions, voiceLine.el, approvals, app.camera.el, dock);
meet.mount(root);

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
  // whose conversation it is, is who stands there
  if (id === "solo" || id === "mint") present(id === "mint" ? "mint" : "ada", false);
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

/**
 * The painted ADA has a life of her own: she walks, sits and plays while nothing is going on. The microphone
 * is open all day, so "listening" is not enough to make her stop; she turns to you while the next words are
 * for her without her name (the nine seconds after she spoke), or while you speak then.
 */
let attendTimer = 0, painted = "", pressed = false;
function paintedState(v: string, who = "ada") {
  const left = 9000 - (Date.now() - wake.lastTalk), on = v === "talking" ? "speaking" : v !== "listening" ? v : left > 0 || pressed ? "listening" : "idle";
  clearTimeout(attendTimer);
  if (on === "listening") attendTimer = window.setTimeout(() => paintedState("listening", who), pressed ? 1500 : left + 60);
  if (`${who} ${on}` === painted) return;
  painted = `${who} ${on}`;
  duo.tell("state", on, who);
  if (who === meet.who) meet.state(on);
  (window as any).adaDesktop?.buddy?.("ada", { state: on, who });
}
let capTimer = 0;
/** you asked something, and its answer hasn't come yet */
let asked = false;
function caption(who: string, text: string) {
  captions.classList.remove("fade");
  capWho.textContent = who;
  capText.textContent = text;
  capRate.hidden = true;
  clearTimeout(capTimer);
}
function fadeCaptions(after = 4500) {
  clearTimeout(capTimer);
  // while there is something to tap, the question stays
  capTimer = window.setTimeout(() => (care.row.childElementCount ? undefined : captions.classList.add("fade")), after);
}

/* ---------------- conversation ---------------- */

function say(text: string) {
  if (!app.entered) enter();
  if (ringCard) {
    const again = /\b(?:snooze|(?:five|ten|nine|a few|\d+) more minutes|not yet|later)\b/i.test(text);
    if (again) return snooze();
    stopRing();
    if (/^(?:(?:ok(?:ay)?|ada|hey|please|thanks?|thank you|all right|alright|yes|stop|enough|quiet|off|turn (?:it|that|the alarm) off|stop (?:it|that|ringing|the alarm)|i'?m (?:up|awake)|that'?s enough|got it)[\s,.!]*)+$/i.test(text.trim())) return void app.speaker.stop();
  }
  app.speaker.stop();
  care.clearRow();
  // "stop" in the middle of an exercise puts it down; anything else said over one does too, and is then answered
  if (care.running) {
    care.stop();
    if (Care.isStop(text)) return;
  }
  asked = true;
  capYou.textContent = `“${text}”`;
  captions.classList.remove("fade");
  capWho.textContent = "";
  capText.textContent = "";
  for (const c of app.cast()) app.stage.get(c.id)?.setState("listening");
  (window as any).adaDesktop?.orb?.("thinking");
  const last = heardLog[heardLog.length - 1];
  timing = { at: performance.now(), entry: last && last.sent === text ? last : null };
  lastSaid = text;
  const overheard = room.recent();
  app.link.send({ type: "say", text, seen: app.camera.forBrain, camera: app.camera.showing, meet: meet.on, ...(overheard.length ? { room: overheard } : {}) });
}

function greetAll() {
  for (const c of app.cast()) app.link.send({ type: "greet", characterId: c.id });
}

const buffers = new Map<string, { text: string; sentences: SentenceBuffer; gate?: SpeechGate | null; full?: boolean }>();

app.link.on("route", (e) => {
  trace("route", e.reason);
  for (const id of e.speakers) app.stage.get(id)?.setState("thinking");
});
app.link.on("speaking", (e) => {
  web.light(`who:${e.characterId}`, "", 5000);
  app.stage.setActive(e.characterId);
  const c = app.char(e.characterId);
  if (c) setAccent(c);
  app.stage.get(e.characterId)?.setState("thinking");
  const c2 = app.char(e.characterId);
  const v = voiceCfg();
  // spoken replies are short: code, tables and long lists stay on screen
  // (what the companion says is said in full, and at the pace the moment needs)
  const gate = v.short && !e.full ? new SpeechGate({ ...SPEAK_DEFAULTS, lang: v.language, sounds: c2?.voice.engine === "lively" }) : null;
  buffers.set(e.characterId, {
    text: "",
    gate,
    full: !!e.full,
    sentences: new SentenceBuffer((s) => {
      const say = gate ? gate.push(s) : forVoice(s).replace(/\[\[[^\]]*\]\]/g, " ");
      if (say && c2) app.speaker.say(c2.id, say, e.pace && e.pace !== 1 ? { ...c2.voice, rate: (c2.voice.rate || 1) * e.pace } : c2.voice);
    }),
  });
});
app.link.on("token", (e) => {
  if (timing?.entry && timing.entry.wordsMs == null) timing.entry.wordsMs = Math.round(performance.now() - timing.at);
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
    const tail = b.gate?.end();
    const c3 = app.char(e.characterId);
    if (tail && c3) app.speaker.say(c3.id, tail, c3.voice);
    buffers.delete(e.characterId);
  }
  caption(app.char(e.characterId)?.name ?? "", e.text);
  // a moment about you is not something to mark
  if (asked && b && !b.full && app.config?.checks?.on !== false) askRate(e.turnId);
  asked = false;
  // on the screen too, when ADA's window is out of the way
  (window as any).adaDesktop?.caption?.(e.text);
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
app.link.on("trace", (e) => {
  trace(e.stage, e.detail, e.stage === "fallback" ? "err" : "");
  // starting to use something shows at once; its result fills in the card when it arrives
  if (e.stage === "act") {
    const id = abilityOf(String(e.detail).split(" ")[0]);
    if (id) web.light(id, "", 8000);
  } else if (e.stage === "knowledge") web.light("knowledge", `found ${e.detail}`);
  else if (e.stage === "handoff") for (const c of app.characters) if (String(e.detail).includes(`→ ${c.name}`)) web.light(`who:${c.id}`, `handed over: ${e.detail}`, 5000);
});
app.link.on("tool", (e) => {
  web.tool(e.name, String(e.result));
  trace(e.name, e.result.split("\n")[0], "tool");
  runlog.tool(e.name, e.args, e.result);
  // anything ADA looked at or captured is shown, so you always know when she sees your screen
  const img = (e as any).images?.[0];
  if (img) showShot(img, e.name === "take_screenshot" ? "Screenshot saved to Pictures › ADA Screenshots" : "ADA looked at your screen", e.name === "take_screenshot" ? 7000 : 3200);
});

/**
 * The step log: every screen action, in order, while ADA works in your apps. It stays on screen
 * (also in the small corner mode) with a Stop button, and fades a few seconds after she is done.
 */
const SCREEN_TOOLS = new Set(["look_at_screen", "inspect_screen", "take_screenshot", "click", "click_on", "type_text", "press_keys", "scroll", "drag", "point_at", "switch_to_window", "open_app", "wait", "media_control"]);
const runlog = (() => {
  const list = h("ol", { class: "runlog-steps" });
  const stopBtn = h("button", { class: "b stop", title: "Stop everything (or press Esc twice)", onclick: () => stopAll() }, "Stop");
  const box = h("aside", { class: "runlog", "aria-live": "polite" }, h("header", null, h("b", null, "Steps"), stopBtn), list);
  document.body.append(box);
  let hide = 0;
  let started = 0;
  const say = (args: any, name: string): string => {
    switch (name) {
      case "click_on":
        return `Click “${args.name}”`;
      case "click":
        return `${args.double ? "Double-click" : "Click"} at ${Math.round(args.x)}, ${Math.round(args.y)}`;
      case "type_text":
        return `Type ${String(args.text ?? "").length} characters${args.enter ? " ⏎" : ""}`;
      case "press_keys":
        return `Press ${args.keys}`;
      case "scroll":
        return `Scroll ${args.direction}`;
      case "drag":
        return "Drag";
      case "look_at_screen":
        return "Look at the screen";
      case "inspect_screen":
        return "Look closer";
      case "take_screenshot":
        return "Screenshot";
      case "point_at":
        return `Point at ${args.label ? `“${args.label}”` : "the screen"}`;
      case "switch_to_window":
        return `Switch to ${args.title}`;
      case "open_app":
        return `Open ${args.name}`;
      case "wait":
        return `Wait ${args.seconds}s`;
      default:
        return name.replace(/_/g, " ");
    }
  };
  const add = (title: string, detail: string, bad = false) => {
    if (!box.classList.contains("on")) {
      list.textContent = "";
      started = performance.now();
    }
    clearTimeout(hide);
    box.classList.add("on");
    const t = ((performance.now() - started) / 1000).toFixed(1);
    list.append(h("li", { class: bad ? "bad" : "" }, h("span", null, title), h("small", null, `${t}s · ${detail.slice(0, 90)}`)));
    while (list.children.length > 30) list.firstElementChild?.remove();
    list.scrollTop = list.scrollHeight;
  };
  return {
    tool(name: string, args: any, result: string) {
      if (!SCREEN_TOOLS.has(name)) return;
      add(say(args ?? {}, name), result.split("\n")[0], /^failed|stopped|paused|couldn|can't/i.test(result));
    },
    step(title: string, detail: string) {
      add(title, detail);
    },
    finish() {
      clearTimeout(hide);
      hide = window.setTimeout(() => box.classList.remove("on"), 6000);
    },
  };
})();

/** You started talking: if ADA has been working on the screen, her first look starts now. */
let warmedAt = 0;
function warmLook() {
  if (!(window as any).adaDesktop || Date.now() - warmedAt < 3000) return;
  warmedAt = Date.now();
  void fetch("/api/pilot/prefetch", { method: "POST" }).catch(() => {});
}

/** Stop everything: the running turn, any countdown, every screen action. */
function stopAll() {
  app.speaker.stop();
  care.stop();
  app.link.send({ type: "stop-all" });
  runlog.step("Stopped", "by you");
  runlog.finish();
}

// Esc twice within a second, while ADA's window has focus, stops everything (the desktop app also listens system-wide while she works)
let lastEsc = 0;
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const now = Date.now();
  if (now - lastEsc < 1000) {
    lastEsc = 0;
    stopAll();
  } else lastEsc = now;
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
app.link.on("done", () => runlog.finish());
app.link.on("brain", (e) => setBrain(e.label, !/offline/i.test(e.label)));
app.link.on("memory", (e) => {
  for (const m of e.added) trace("memory", m.text, "tool");
  if (e.added[0]) web.light("memory", `remembered: ${e.added[0].text}`);
  if (e.added[0]) toast(`Remembered: ${e.added[0].text}`, "mem");
});
app.link.on("error", (e) => {
  trace("error", e.message, "err");
  toast(e.message);
  settle();
});
app.link.on("browser-model", () => void app.refresh());
app.link.on("inbox", (e) => {
  setInboxCount(e.unread);
  void overview.refresh();
});
app.link.on("usage", (e) => setUsage(e.usage));
// background work (tasks, loops) finished: show it, and say it if asked to
app.link.on("notice", (e) => {
  toast(`${e.title}`, "mem");
  trace("automation", `${e.title}: ${String(e.text).split("\n")[0]}`, "tool");
  const c = app.char(e.characterId);
  if (!e.speak || !c || !app.entered || app.meeting.on) return; // (in a meeting the toast is enough)
  caption(c.name, String(e.detail ?? e.text));
  (window as any).adaDesktop?.caption?.(String(e.text));
  const tell = () => app.speaker.say(c.id, String(e.text).slice(0, 600), c.voice);
  if (!e.ring) return void tell();
  // the bell first, then what it was for; an alarm keeps ringing until you stop it
  cues.ring(e.ring, () => (e.ring === "timer" ? tell() : stopRing()));
  if (e.ring === "alarm") {
    window.setTimeout(tell, 2400);
    stopRing();
    ringCard = h(
      "div",
      { class: "approval pill", role: "alertdialog", "aria-label": e.title },
      h("div", { class: "pill-text" }, h("b", null, String(e.title).replace(/^(?:Reminder|Alarm): /, "")), h("span", null, "Say “stop”, or “snooze”")),
      h("button", { class: "b", type: "button", onclick: () => snooze() }, "Nine more minutes"),
      h("button", { class: "b primary", type: "button", onclick: () => stopRing() }, "Stop"),
    );
    ringLabel = String(e.title).replace(/^(?:Reminder|Alarm): /, "");
    cues.ring("alarm", stopRing);
    approvals.append(ringCard);
    attendCards();
  }
});
let ringCard: HTMLElement | null = null, ringLabel = "";
function stopRing() {
  cues.quiet();
  if (ringCard) (ringCard.remove(), attendCards());
  ringCard = null;
}
function snooze() {
  stopRing();
  app.link.send({ type: "say", text: `Wake me in 9 minutes${ringLabel && !/^alarm$/i.test(ringLabel) ? ` for ${ringLabel}` : ""}` });
}
/* Water, a break, your eyes: she shows it herself where she is (on the desktop, or in this window), and
 * a card here has the same buttons. One answer is enough, wherever it is given. */
let nudgeCard: HTMLElement | null = null, nudgeId = "", nudgeTimer = 0;
const nudgeGone = (id?: string) => {
  if (id && id !== nudgeId) return;
  clearTimeout(nudgeTimer);
  if (nudgeCard) (nudgeCard.remove(), attendCards());
  nudgeCard = null;
  duo.unask(id ?? nudgeId);
  (window as any).adaDesktop?.buddy?.("nudge-over", id ?? nudgeId);
};
const nudgeAnswer = (what: string) => void api.post("breaks", { action: what }).then((r: any) => r.said && toast(r.said), () => {});
app.link.on("nudge", async (e: any) => {
  if (!app.entered || app.meeting.on) return;
  nudgeGone();
  nudgeId = e.id;
  const n = { id: e.id, kind: e.kind, text: e.text, buttons: e.buttons };
  (window as any).adaDesktop?.buddy?.("nudge", n);
  // asked once: by her on the desktop when she is out there, else where she stands in this window, else on a card
  const beside = !!(await Promise.resolve((window as any).adaDesktop?.buddyOut?.()).catch(() => false));
  if (nudgeId !== e.id) return;
  if (!beside && !duo.nudge(n, (what) => (nudgeAnswer(what), nudgeGone(e.id)))) {
    const count = (secs: number, say: string) => {
      const line = nudgeCard?.querySelector(".pill-text span");
      if (!line) return;
      if (secs <= 0) return void (nudgeAnswer("done"), nudgeGone(e.id));
      line.textContent = `${say} ${secs}`;
      nudgeTimer = window.setTimeout(() => count(secs - 1, say), 1000);
    };
    nudgeCard = h(
      "div",
      { class: "approval pill nudge", role: "status" },
      h("div", { class: "pill-text" }, h("b", null, e.title), h("span", null, e.text)),
      ...e.buttons.map(([what, label]: [string, string], i: number) => h("button", { class: i ? "b" : "b primary", type: "button", onclick: () => (what === "look" ? count(20, "Something far away...") : what === "stretch" ? count(30, "Arms up, over to each side, roll your shoulders...") : (nudgeAnswer(what), nudgeGone(e.id))) }, label)),
    );
    approvals.append(nudgeCard);
    attendCards();
    captions.classList.add("fade");
  }
  nudgeTimer = window.setTimeout(() => nudgeGone(e.id), 90_000);
  const c = app.char("ada") ?? app.cast()[0];
  if (e.speak && c) app.speaker.say(c.id, String(e.text), c.voice);
});
app.link.on("nudge-over", (e: any) => nudgeGone(e.id));
app.link.on("mind", (e) => mindChanged("mind", e));
const teamSeen = new Map<string, string>();
app.link.on("team", (e: any) => {
  mindChanged("team", e);
  // the log gets a line when something is finished, not at every step
  const now = `${e.job.state}${e.job.parts.filter((p: any) => p.state === "done").length}`;
  if (teamSeen.get(e.job.id) !== now) teamSeen.set(e.job.id, now), trace("team", `${e.job.goal.slice(0, 60)}: ${e.job.parts.filter((p: any) => p.state === "done").length}/${e.job.parts.length || "?"} ${e.job.state}`, "tool");
});
app.link.on("changed", (e) => {
  dayChanged(e.what);
  mindChanged(e.what, e);
  // paired or unpaired on the phone's side: the settings here follow
  if (e.what === "phone") void app.refresh();
});
/** "Open your settings": the page she means, in this window, which comes up if it was put away. */
app.link.on("panel", (e) => {
  if (!app.entered) enter();
  if (e.panel === "meet") {
    if (e.tab !== "leave") (window as any).adaDesktop?.present?.();
    meetDo(String(e.tab ?? "open"));
  } else if (e.close) closePanel();
  else {
    (window as any).adaDesktop?.present?.();
    openPanel(e.panel, e.tab, true);
  }
  if (e.say) sayAsAda(e.say);
});
app.link.on("meeting", (e) => {
  if (e.action === "start") {
    if (app.meeting.on) sayAsAda("I'm already taking notes.");
    else void app.meeting.start();
  } else if (app.meeting.on) {
    sayAsAda("I'll write it up.");
    void app.meeting.stop();
  } else sayAsAda("I'm not taking notes just now.");
});
/** A voice note from the phone, turned into words here. */
app.link.on("transcribe", (e) => {
  void (async () => {
    try {
      const res = await fetch(`/api/clip/${e.id}`);
      if (!res.ok) return;
      const ctx = new OfflineAudioContext(1, 16000, 16000);
      const a = await ctx.decodeAudioData(await res.arrayBuffer());
      const mono = a.getChannelData(0);
      // long notes go in pieces, cut at pauses
      const parts: Float32Array[] = [];
      const cut = new Segments((pcm) => parts.push(pcm), { pause: 0.5 });
      for (let i = 0; i < mono.length; i += 2048) cut.push(mono.slice(i, i + 2048));
      cut.end();
      const text: string[] = [];
      for (const p of parts.length ? parts : [mono]) text.push(await app.listener.transcribePcm(p).catch(() => ""));
      await api.post(`clip/${e.id}`, { text: text.join(" ").trim() });
    } catch (err) {
      await api.post(`clip/${e.id}`, { error: (err as Error).message }).catch(() => {});
    }
  })();
});
/* the local brain setting itself up: a small card with progress, gone once it's ready */
const setupCard = h("div", { class: "setup-card", role: "status", "aria-live": "polite" });
document.body.append(setupCard);
let setupHide: ReturnType<typeof setTimeout> | null = null;
app.link.on("setup", (e) => {
  if (e.state === "off" || e.state === "idle") return;
  if (setupHide) clearTimeout(setupHide);
  setupCard.className = `setup-card show ${e.state}`;
  setupCard.replaceChildren(
    ...[h("b", null, e.state === "ready" ? "Local brain ready" : e.state === "failed" ? "Local brain" : e.state === "manual" ? "Local brain" : "Setting up the local brain"),
    h("span", null, e.text),
    typeof e.pct === "number" ? h("i", { class: "setup-bar" }, h("i", { style: `width:${Math.max(2, e.pct)}%` })) : null,
    e.state === "failed"
      ? h("div", { class: "row" }, h("button", { class: "b primary", onclick: () => void api.post("setup/retry", {}) }, "Try again"), h("button", { class: "b", onclick: () => setupCard.classList.remove("show") }, "Hide"))
      : null,
    ].filter((x): x is HTMLElement => !!x),
  );
  if (e.state === "ready") setupHide = setTimeout(() => setupCard.classList.remove("show"), 6000);
  if (e.state === "ready" || e.state === "failed") trace("brain", e.text, e.state === "failed" ? "err" : "");
});
app.link.on("brain-ready", () => void app.refresh());

app.link.on("link", (e) => {
  if (!e.up) setBrain("reconnecting…", false);
  else void app.refresh();
});

// what comes with a reply from the companion
app.link.on("care", (e) => {
  if (app.meeting.on && !e.safety) return;
  care.show(e as any);
  if (e.safety || e.card || e.breathe || e.beats?.length || e.beat) attend("show");
  wake.lastTalk = Date.now();
});

app.link.on("home", (e: any) => {
  closePanel();
  if (e.close) homeCams.close();
  else if (e.show) (attend("show"), homeCams.show(e.show));
});
const eyes = new Eyes(() => app.camera, (names) => (duo.sees(names), (window as any).adaDesktop?.buddy?.("sees", names.slice(0, 12))));
(window as any).__adaEyes = eyes;
(window as any).__adaThings = THINGS;
app.link.on("eyes-look", (e: any) => void eyes.answer(e));
app.link.on("changed", (e: any) => e.what === "eyes" && (eyes.forgetOwn(), refreshPanel("camera")));
app.link.on("home-look", (e: any) => void homeCams.look(e.ask, e.cam));
app.link.on("home-seen", (e: any) => homeCams.seen(e));
app.link.on("changed", (e: any) => e.what === "home" && void homeCams.refresh());
app.link.on("link", (e: any) => e.up && void homeCams.refresh());
app.link.on("world", (e) => {
  closePanel();
  // asked to see it: the window comes up; an answer in words is enough otherwise
  if ((e as any).open || (e as any).cams || (e as any).next) attend("show");
  world.handle(e as any);
});

// a short line from ADA herself ("Say yes again", the round-up, a repeat)
app.link.on("say", (e) => {
  const c = app.char(e.characterId) ?? app.cast()[0];
  // what is only to be seen (a password she made) is shown and never spoken
  caption(c?.name ?? "", e.show ? `${e.text} ${e.show}` : e.text);
  (window as any).adaDesktop?.caption?.(e.show ?? e.text);
  if (e.show) toast(e.show, "mem");
  if (c) app.speaker.say(c.id, e.text, c.voice);
  wake.lastTalk = Date.now();
});

/** Tell the desktop app there is something to look at, for when this window is put away. */
const attend = (what: "show" | "card" | "done") => void (window as any).adaDesktop?.attend?.(what);
/** A hand in the air can slip: sending, paying and deleting for good want the real mouse, the keyboard or your voice. */
function byHand(e: any): boolean {
  if (performance.now() - app.camera.mouse.pressedAt > 700 || !(e.code || e.level === "risky")) return false;
  toast(e.code ? "Not by hand for this one: say the code, or use the mouse." : "Not by hand for this one: say yes twice, or use the mouse.");
  return true;
}
const attendCards = () => attend(approvals.childElementCount ? "card" : "done");
app.link.on("approval", (e) => {
  window.setTimeout(attendCards, 60);
  const c = app.char(e.characterId);
  const countdown = (e as any).countdown as number | undefined;
  if (countdown) {
    // confirmation pill: goes ahead by itself unless you press Cancel
    const bar = h("i", { class: "pill-bar" });
    const pill = h(
      "div",
      { class: "approval pill", id: `ap-${e.id}`, role: "alertdialog", "aria-label": e.title },
      h("div", { class: "pill-text" }, h("b", null, e.title), h("span", null, `in ${countdown}s`)),
      h("button", { class: "b", onclick: () => app.link.send({ type: "approve", id: e.id, ok: false }) }, "Cancel"),
      h("button", { class: "b primary", onclick: () => app.link.send({ type: "approve", id: e.id, ok: true }) }, "Now"),
      bar,
    );
    approvals.append(pill);
    bar.style.animationDuration = `${countdown}s`;
    let left = countdown;
    const tick = setInterval(() => {
      left -= 1;
      const span = pill.querySelector(".pill-text span");
      if (span) span.textContent = left > 0 ? `in ${left}s` : "now";
      if (left <= 0 || !pill.isConnected) clearInterval(tick);
    }, 1000);
    trace("countdown", `${e.title} (${countdown}s)`, "tool");
    runlog.step(e.title, `waiting ${countdown}s, Cancel to stop`);
    return;
  }
  const card = h(
    "div",
    { class: "approval", id: `ap-${e.id}`, role: "alertdialog", "aria-label": e.title },
    h("h4", null, e.title),
    h("pre", null, e.detail),
    h(
      "div",
      { class: "row" },
      h("button", { class: "b primary", onclick: () => byHand(e) || app.link.send({ type: "approve", id: e.id, ok: true }) }, "Yes, go ahead"),
      (e as any).always ? h("button", { class: "b", title: "Don't ask again for this (change it in Settings › Platform)", onclick: () => byHand(e) || app.link.send({ type: "approve", id: e.id, ok: true, always: true }) }, "Always allow") : null,
      h("button", { class: "b", onclick: () => app.link.send({ type: "approve", id: e.id, ok: false }) }, "No"),
      h("small", null, e.code ? `or say “confirm ${String(e.code).split("").join(" ")}”` : e.level === "risky" ? "or say “yes” twice" : (e as any).always ? "or say “yes”, “always” or “no”" : "or say “yes” / “no”"),
    ),
  );
  if (e.code) card.prepend(h("div", { class: "ap-code", title: "Say “confirm” and these digits, or click Yes" }, String(e.code).split("").join(" ")));
  if (e.level) card.classList.add(`lvl-${e.level}`);
  approvals.append(card);
  const first = e.detail.split("\n")[0].slice(0, 160);
  const ask = e.prompt ? String(e.prompt) : phrase(voiceCfg().language, "shallI");
  if (c) app.speaker.say(c.id, `${e.title}. ${/^(To:|\/|[A-Z]:\\)/.test(first) ? "" : `“${first}”.`} ${ask}`, c.voice);
  trace("approval", e.title, "tool");
});
app.link.on("approval-closed", (e) => {
  $(`#ap-${e.id}`)?.remove();
  attendCards();
  trace("approval", e.ok ? "approved" : "declined", e.ok ? "" : "err");
});

app.speaker.onStart = (id) => {
  if (timing?.entry && timing.entry.voiceMs == null) {
    timing.entry.voiceMs = Math.round(performance.now() - timing.at);
    timing = null;
  }
  if (voiceCfg().duck.enabled) app.link.send({ type: "duck", who: "speak", on: true });
  app.stage.get(id)?.setState("talking");
  app.listener?.setPaused(true);
};
app.speaker.onLevel = (id, level) => app.stage.get(id)?.setTalk(level);
app.speaker.wantMouth = () => meet.on || duo.showing || !!(window as any).adaDesktop?.mouth;
app.speaker.onMouth = (id, track, text, clock) => {
  const who = id === "mint" ? "mint" : "ada";
  if (meet.on) who === meet.who && meet.speak(track, text, clock);
  else if (id === app.cast()[0]?.id || PAINTED_ONES.includes(id)) duo.speak(track, text, clock, who);
  // the one on the desktop says it too
  (window as any).adaDesktop?.mouth?.({ at: track.at, v: track.v, word: track.word, dur: track.dur, acts: track.acts, from: clock(), text: text.slice(0, 300), who });
};
app.speaker.onEnd = (id) => app.stage.get(id)?.setState("idle");
app.speaker.onIdle = () => {
  app.link.send({ type: "duck", who: "speak", on: false });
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

/**
 * The last things the microphone picked up and what came of them, for Settings › Troubleshoot
 * ("What I heard") and the desktop app's voice check.
 */
const heardLog: { at: number; text: string; sent: string | null; other?: boolean; model?: string; hearMs?: number; wordsMs?: number; voiceMs?: number }[] = [];
(window as any).__adaHeard = heardLog;
function noteHeard(text: string, sent: string | null, other = false) {
  const h = app.listener?.lastHear;
  heardLog.push({ at: Date.now(), text, sent, other, model: h?.model, hearMs: h?.ms });
  if (heardLog.length > 20) heardLog.shift();
}
/** The request being timed: from sending it to her first words and her voice (for Troubleshoot). */
let timing: { at: number; entry: any } | null = null;

/** The voice that laughs and sighs: whether it is here. */
// (the server says how the voice stands as soon as the window is connected: a good moment to say what they wear)
app.link.on("lively", (e: any) => {
  if (!app.living.size) setTimeout(tellOutfits, 400);
  const was = app.speaker.living;
  app.speaker.living = e.state === "ready";
  if (!was && app.speaker.living && app.living.state === "starting" && app.living.fresh) toast("The living voice is ready. Say: tell me something funny.");
  setTimeout(() => meet.refresh());
  app.living = { ...e, fresh: e.state === "downloading" || (e.state === "starting" && app.living.fresh) };
});
/** Her better ears: where they stand, and the line to them. */
app.link.on("ears", (e: any) => {
  const before = app.ears.state;
  app.ears = { state: e.state, text: e.text, pct: e.pct, size: e.size };
  if (e.state === "ready" && before === "downloading") toast("My hearing just got better: the new recogniser is ready.", "mem");
  if (e.state === "failed" && before !== "failed" && e.text) trace("voice", e.text, "err");
  if ((e.state === "ready") !== (before === "ready") || e.state === "ready") void app.listener?.earsChanged(app.serverStt());
});
app.link.on("heard", (e: any) => app.listener?.heard(e));

/** Something was said and written down: is it for her, and what does it ask? */
/**
 * The talk in the room, for "Ada, what do you think?": what was said near her and not to her in the last two
 * minutes. Only while the user has switched it on; in this window's memory and nowhere else; gone when it is
 * switched off, when it is used up by time, or when they say "forget what you heard".
 */
const room = {
  lines: [] as { at: number; text: string }[],
  get on() {
    return !!(voiceCfg() as any).room && !!app.listener?.handsFree;
  },
  hear(text: string, other = false) {
    if (!this.on) return void (this.lines.length = 0);
    const t = text.trim();
    if (t.split(/\s+/).length < 3) return;
    this.lines.push({ at: Date.now(), text: `${other ? "someone else" : "the user"}: ${t.slice(0, 240)}` });
    this.trim();
  },
  trim() {
    const since = Date.now() - 120_000;
    this.lines = this.lines.filter((l) => l.at > since).slice(-24);
  },
  recent(): string[] {
    if (!this.on) return (this.lines.length = 0), [];
    this.trim();
    return this.lines.map((l) => l.text);
  },
  clear() {
    this.lines.length = 0;
  },
};

/** What was last sent to her, for "no, I said ...". */
let lastSaid = "";
/** "No, I said message Gautham": learn the word she got wrong, then do what was meant. */
async function corrected(t: string): Promise<boolean> {
  const fix = correction(t);
  if (!fix || !lastSaid) return false;
  if (!fix.sure && alikeSaid(fix.meant, lastSaid) < 0.4) return false;
  const l = learnFromCorrection(lastSaid, fix.meant, normWords(app.config?.voice?.words));
  if (l.learned.length) {
    try {
      const r = await api.put("config", { voice: { ...(app.config?.voice ?? {}), words: l.words } });
      app.config = r.config;
      applyVoice();
      toast(`Learned: ${l.learned.map((w) => w.write).join(", ")}`, "mem");
      window.dispatchEvent(new Event("ada-words"));
    } catch {
      /* what was meant is still done */
    }
  }
  say(fix.meant);
  return true;
}

function hearFinal(t: string) {
  if (!t) return;
  // the end of her own sentence, coming back through the microphone
  if (!dictation.on && isEcho(t, app.speaker.saying, app.speaker.quietFor)) return noteHeard(t, null);
  if (dictation.on) return dictation.hear(t);
  if (!app.listener.handsFree) app.listener.stop();
  // the rest of a command said in two breaths ("open chrome, then ..." pause "... new tab")
  const held = /^(?:\w+[,.]?\s+)?(?:stop|cancel|never ?mind|forget it)[.!]*$/i.test(t.trim()) ? (pending.take(), "") : pending.take();
  const heard = held ? `${held} ${t.replace(/^(?:ada|ayda|aida)[,.\s]+/i, "")}` : wake.filter(t);
  noteHeard(t, heard);
  if (heard === null) return room.hear(t);
  // "stop", "cancel", "never mind": drop everything she's doing, straight away
  if (/^(?:stop|cancel|never ?mind|forget it|that's enough|enough|stop it|stop that|hold on|wait stop|abort)[.!]*$/i.test(heard.trim())) {
    app.speaker.stop();
    app.link.send({ type: "interrupt" });
    if (care.open) care.stop();
    (window as any).adaDesktop?.stopAll?.();
    capYou.textContent = "Stopped.";
    return;
  }
  // ends mid-thought ("press tab, then", "open chrome and"): wait a moment for the rest
  if (pending.hold(heard)) return;
  if (dictation.start(heard)) return;
  void corrected(heard).then((done) => done || voiceSetting(heard).then((done2) => done2 || say(heard)));
}

let listenWas = false;
app.listener = new Listener({
  onInterim: (t) => {
    capYou.textContent = t ? `“${t}”` : "";
    captions.classList.remove("fade");
  },
  onFinal: (t) => hearFinal(t),
  onSpeechStart: () => {
    // barge-in: you start talking, ADA stops
    if (app.speaker.busy) {
      app.speaker.stop();
      app.link.send({ type: "interrupt" });
    }
    for (const c of app.cast()) app.stage.get(c.id)?.setState("listening");
    (window as any).adaDesktop?.orb?.("listening");
    warmLook();
  },
  onState: (live, busy) => {
    // a rising tone when ADA starts listening, a falling one when she stops; quieter music meanwhile
    if (live !== listenWas) {
      listenWas = live;
      keepAwake();
      if (app.listener.quietly) void 0;
      else if (live) cues.start();
      else cues.stop();
    }
    if (voiceCfg().duck.enabled) app.link.send({ type: "duck", who: "listen", on: live && !app.listener.handsFree });
    micBtn.classList.toggle("live", live);
    micBtn.classList.toggle("busy", !!busy);
    for (const c of app.cast()) if (app.stage.get(c.id)?.state !== "talking") app.stage.get(c.id)?.setState(live ? "listening" : "idle");
  },
  onError: (m) => {
    toast(m);
    trace("voice", m, "err");
  },
  // you spoke while she was talking: "stop", or her name, is for her; anything else may be her own voice coming back
  onOver: (t) => {
    const her = app.speaker.saying.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ");
    const bare = t.trim().toLowerCase().replace(/[^\p{L}\p{N} ']/gu, " ").replace(/\s+/g, " ").trim();
    const stop = /^(?:(?:ok|okay|ada|hey ada|please|no) )*(?:stop(?: it| that| talking| please)?|wait|hold on|cancel|enough|that's enough|be quiet|quiet|shush|never mind|pause)(?: ada| please)?$/.test(bare);
    const named = wake.named(t);
    if (!stop && !named) return false;
    const words = bare.split(" ");
    const mine = words.filter((w) => her.includes(w)).length / words.length;
    if (mine > (stop ? 0.99 : 0.6)) return false;
    app.speaker.stop();
    app.link.send({ type: "interrupt" });
    app.listener.setPaused(false);
    if (stop) {
      noteHeard(t, t);
      if (care.open) care.stop();
      (window as any).adaDesktop?.stopAll?.();
      capYou.textContent = "Stopped.";
    } else hearFinal(t);
    return true;
  },
  onOther: (t) => {
    // someone else, or the TV: noted for "What I heard", and nothing more
    noteHeard(t, null, true);
    room.hear(t, true);
    for (const c of app.cast()) if (app.stage.get(c.id)?.state === "listening" && !app.listener.isLive) app.stage.get(c.id)?.setState("idle");
    trace("voice", `not your voice: ${t}`);
  },
});

app.listener.ears = {
  ready: () => app.ears.state === "ready" && app.link.connected,
  coming: () => app.ears.state === "starting",
  open: (slow) => app.link.send({ type: "mic", on: true, slow }),
  close: () => app.link.send({ type: "mic", on: false }),
  sound: (pcm) => app.link.sound(int16(pcm)),
  reset: (clock) => app.link.send({ type: "mic", reset: true, clock }),
  tune: (slow) => app.link.send({ type: "mic", slow }),
  hear: async (pcm) => {
    const r = await fetch("/api/ears/hear", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: int16(pcm) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  },
};
// people pause longer when they talk about themselves, and when they dictate
setInterval(() => (app.listener.setSlow(care.open || dictation.on), (app.speaker.gentle = care.open)), 400);

/** Meeting notes: while they run, the ordinary listening rests and ADA is reached by her name through the same microphone. */
app.meeting = new MeetingNotes({
  transcribe: (pcm) => app.listener.transcribePcm(pcm),
  busy: () => app.speaker.busy && !app.speaker.muted,
  mine: (t) => {
    const re = new RegExp(`^\\s*(?:(?:hey|ok|okay|so|um)[,\\s]+)?(?:${wake.names().map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b[\\s,.!?:]+(?=\\S)`, "i");
    const m = re.exec(t);
    // an approval or an offer is waiting: a plain yes or no is for her too
    const answer = Date.now() - wake.lastTalk < 9000 && /^(?:yes|no|yeah|nope|yep)\b[\s\S]{0,20}$/i.test(t.trim());
    if (!m && !answer) return false;
    const ask = m ? t.slice(m[0].length).trim() : t;
    noteHeard(t, ask);
    say(ask);
    return true;
  },
  say: (t) => sayAsAda(t),
  changed: (on) => {
    document.body.classList.toggle("in-meeting", on);
    if (on) {
      listenAfter = app.listener.isLive && app.listener.handsFree;
      app.listener.stop();
    } else if (listenAfter && app.listener.handsFree) void app.listener.start(app.serverStt());
  },
});
let listenAfter = false;
document.body.append(app.meeting.el);

/** A command that ended mid-thought, kept for a few seconds so the next breath can finish it. */
const pending = {
  text: "",
  timer: 0 as any,
  hold(t: string): boolean {
    if (!/(?:,|\b(?:then|and|and then|after that))[\s.]*$/i.test(t.trim()) || t.trim().split(/\s+/).length < 2) return false;
    this.text = t.trim().replace(/[.\s]+$/, "");
    clearTimeout(this.timer);
    capYou.textContent = `“${this.text} …”`;
    captions.classList.remove("fade");
    // nothing more came: do what was said, without the dangling word
    this.timer = setTimeout(() => {
      const t = this.take();
      if (t) say(t.replace(/[\s,]*(?:and then|then|and|after that)?[\s,]*$/i, ""));
    }, 6000);
    return true;
  },
  take(): string {
    const t = this.text;
    this.text = "";
    clearTimeout(this.timer);
    return t;
  },
};

/**
 * Wake word: with hands-free on and "Only when I say her name" set, ADA ignores speech
 * that doesn't start with her name, except right after she has spoken (a follow-up).
 */
const wake = {
  get on() {
    return store.get("wakeWord", !!(window as any).adaDesktop);
  },
  lastTalk: 0,
  /** does it start with her name? */
  named(t: string): boolean {
    return new RegExp(`^\\s*(?:(?:hey|ok|okay|no|wait)[\\s,]+)?(?:${this.names().map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i").test(t);
  },
  names(): string[] {
    const names = app.cast().map((c) => c.name.toLowerCase());
    // how speech recognition tends to spell "Ada"
    return [...new Set([...names, ...learnedNames(), "ada", "aida", "ayda", "ader", "ada's", "adah", "adda", "aider", "eda", "edda", "ayda's", "ata", "ida", "aada", "adha", "adar", "edah", "aeda", "ah da", "a da", "aa da", "ahda"])];
  },
  /** The request without the name, or null when it wasn't meant for ADA. */
  filter(t: string): string | null {
    if (!this.on || !app.listener.handsFree) return t;
    const followUp = Date.now() - this.lastTalk < 9000 || app.speaker.busy || care.open || !!document.querySelector(".approval");
    // her name first, after at most two words ("okay so Ada, …", "um, Ada …")
    const re = new RegExp(`^\\s*(?:[^\\s,.!?]+[,.!?]?\\s+){0,2}?(${this.names().map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b[\\s,.!?:]*`, "i");
    // the name at the end works too: "open Chrome, Ada"
    const tail = new RegExp(`^(.*?)[\\s,]+(?:${this.names().map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})[\\s.!?]*$`, "i").exec(t);
    if (!re.test(t) && tail && tail[1].trim().split(/\s+/).length >= 2) {
      (window as any).adaDesktop?.wake?.();
      return tail[1].trim();
    }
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
    // the recogniser garbled her name a little ("data, what time is it", "a data what time is it")
    const near = fuzzyName(t, ["ada", ...app.cast().map((c) => c.name.toLowerCase())]);
    if (near) {
      (window as any).adaDesktop?.wake?.();
      return near;
    }
    if (followUp) return t;
    // not for her: show what she heard, so it's clear she's listening
    capYou.textContent = `“${t}”  (say “Ada” first)`;
    captions.classList.remove("fade");
    trace("voice", `heard without her name: ${t}`, "");
    return null;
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
    let out = (app.config?.voice?.tidy === false ? text : tidySpeech(text))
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

/** A headset button, a media key or a hand sign. */
function remoteAction(action: string) {
  cues.press();
  if (!app.entered) enter();
  if (action === "talk") {
    if (app.speaker.busy) {
      app.speaker.stop();
      app.link.send({ type: "interrupt" });
    }
    toggleMic();
  } else if (action === "repeat") app.link.send({ type: "say", text: "repeat that" });
  else if (action === "allow" || action === "deny") app.link.send({ type: "remote", action });
  else if (action === "stop") {
    app.speaker.stop();
    if ((window as any).adaDesktop?.stopAll) (window as any).adaDesktop.stopAll();
    else app.link.send({ type: "interrupt" });
  }
}

function toggleMic() {
  if (!app.entered) enter();
  // the microphone belongs to the meeting until it's over; "Ada, …" reaches her all the same
  if (app.meeting.on) return void toast("I'm taking notes. Say “Ada, …” and I'll hear you, or end the meeting first.");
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
  if (app.meeting.on) listenAfter = app.listener.handsFree;
  else if (app.listener.handsFree) void app.listener.start(app.serverStt());
  toast(app.listener.handsFree ? "Hands-free on. Just talk." : "Hands-free off. Tap the mic or press Space.");
});

window.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
  if (e.key === "Escape") {
    if (web.closeCard()) return;
    if (panelOpen()) closePanel();
    else if (homeCams.open) homeCams.close();
    else if (world.open) world.close();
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
  if (app.characters.some((c) => c.voice.engine === "kokoro" || c.voice.engine === "lively")) kokoro.load();
  app.stage.summonAll(false);
  showDuo();
  setTimeout(() => duo.duo?.do("wave"), 2600);
  // greet once the figures have finished weaving
  setTimeout(greetAll, 3600);
  // the desktop app listens all the time and answers to her name ("Ada, open Chrome")
  const desktop = !!(window as any).adaDesktop;
  app.listener.warm();
  // first use: the guided setup comes first, then listening starts the way it set up
  if (setupNeeded(app)) {
    void runSetup({ app, say: sayAsAda }).then(() => {
      if (store.get("handsFree", desktop) && !app.listener.handsFree) hfBtn.click();
    });
    return;
  }
  if (store.get("handsFree", desktop)) hfBtn.click();
  if (desktop && store.get("handsFree", true) && !store.get("toldWake", false)) {
    store.set("toldWake", true);
    setTimeout(() => toast("I'm listening. Start with my name: “Ada, open Chrome.”"), 4200);
  }
}

async function boot() {
  app.stage = new Stage($("#stage")!);
  // light by default: the figure draws gently and the rest of the computer stays quick
  app.stage.setPerformance(store.get("perf", "light"));
  app.stage.setLook(app.look);
  app.stage.onTell = (id, what, value) => {
    if (!PAINTED_ONES.includes(id)) return;
    // "Mint, dance": said to ADA, meant for the other one
    if (what === "gesture" && String(value).startsWith("mint:")) (id = "mint"), (value = String(value).slice(5));
    // one of them at a time: "bring Mint" brings her and she takes over; whoever speaks or is told to do something is the one here
    if (what === "gesture" && String(value).startsWith("bring:")) return void present(String(value).slice(6));
    const came = what === "gesture" || (what === "state" && /talk|speak/.test(String(value))) ? present(id, what === "gesture") : false;
    // she has only just come in: what she was asked to do, she does once she is there
    if (came && what === "gesture") return void setTimeout(() => app.stage.onTell?.(id, what, value), 2200);
    // and the one on the desktop
    const d = (window as any).adaDesktop;
    if (what === "state") return void paintedState(String(value), id);
    duo.tell(what, value, id);
    if (id === meet.who) meet.tell(what, String(value));
    if (what === "gesture") d?.buddy?.(id === "mint" ? "do-mint" : "do", { spin: "twirl", hair: "hairflip", glow: "cheer", pulse: "hop", "lean-left": "left", "lean-right": "right", profile: "twirl", back: "twirl" }[String(value)] ?? value);
    else if (what === "mood") d?.buddy?.("mood", value);
  };
  app.stage.mic = () => app.listener?.level ?? 0;
  overview.show(store.get("overview", true));
  voiceLine.start();
  window.addEventListener("focus", () => app.stage.setFocused(true));
  window.addEventListener("blur", () => app.stage.setFocused(document.body.classList.contains("compact")));
  for (const ev of ["route", "speaking", "token", "say", "approval"]) app.link.on(ev, () => app.stage.poke(4000));
  app.webllm = new InWindowModel(app.link);
  (window as any).ada = app;
  app.link.sceneId = app.sceneId;
  app.link.connect();
  try {
    await app.refresh();
  } catch (e) {
    toast(`Can't reach ADA's server: ${(e as Error).message}`);
  }
  void api.get("usage").then(setUsage).catch(() => {});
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
  // push to talk (Ctrl+Alt+Space): listen for one request, from anywhere
  (window as any).adaDesktop?.onTalk?.(() => {
    if (!app.entered) enter();
    if (!app.listener.isLive) toggleMic();
    (window as any).adaDesktop?.orb?.("listening");
    // called by its keys: she looks up until you've said it
    pressed = true;
    window.setTimeout(() => (pressed = false), 7000);
    paintedState("listening");
    warmLook();
  });
  // Ctrl+Alt+D: dictate into the app in front, and again to finish
  (window as any).adaDesktop?.onDictate?.(() => {
    if (!app.entered) enter();
    if (app.meeting.on) return;
    if (dictation.on) dictation.hear("stop dictation");
    else dictation.start("start dictation");
  });
  (window as any).adaDesktop?.onPanel?.((name: string) => openPanel(name as any));
  // headset buttons and media keys, passed on by the desktop app
  (window as any).adaDesktop?.onRemote?.((action: string) => remoteAction(action));
  // hidden or minimised: the camera goes off until the window is back
  (window as any).adaDesktop?.onVisible?.((on: boolean) => app.camera.visible(on));
  app.camera.resume();
  // compact: a small ADA in the corner of the screen while she works in other apps
  (window as any).adaDesktop?.onCompact?.((on: boolean) => {
    document.body.classList.toggle("compact", on);
    app.stage.setCompact(on);
    showDuo();
    app.stage.resize();
  });
  // clicking the small corner ADA brings her back full size
  document.addEventListener("click", (e) => {
    if (document.body.classList.contains("compact") && !(e.target as HTMLElement).closest(".approval")) (window as any).adaDesktop?.compact?.(false);
  });
  // the desktop app (and a ?go link) skips the Enter click
  if ((window as any).adaDesktop || new URLSearchParams(location.search).has("go")) setTimeout(enter, 400);
}

/**
 * End-to-end check of the built-in speech: ADA says a sentence with her own voice, then
 * listens to it with her own recogniser. The desktop build runs this before it ships.
 */
(window as any).__adaSelfTest = async (sentence = "Hello Ada, please open the calendar.") => {
  const t0 = performance.now();
  const local = await localModels();
  const voiceOk = await kokoro.ready(180_000);
  if (!voiceOk) return { ok: false, local, stage: "voice", error: kokoro.error };
  const out = await kokoro.speak(sentence, "af_heart", 1);
  if (!out) return { ok: false, local, stage: "voice", error: "no audio" };
  const t1 = performance.now();
  const heard = await app.listener.transcribePcm(resample(out.pcm, out.rate, 16000)).catch((e: Error) => `error: ${e.message}`);
  const words = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);
  const want = words(sentence);
  const got = new Set(words(heard));
  const score = want.filter((w) => got.has(w)).length / want.length;
  const listenMs = Math.round(performance.now() - t1);
  // and telling voices apart: her own twice, then someone else's
  const clip = async (text: string, voice: string) => {
    const x = await kokoro.speak(text, voice, 1);
    return x ? app.listener.voiceOf(resample(x.pcm, x.rate, 16000)) : [];
  };
  const voices = await (async () => {
    const [me, again, other] = [await app.listener.voiceOf(resample(out.pcm, out.rate, 16000)), await clip("Remind me to call the office before lunch.", "af_heart"), await clip("Remind me to call the office before lunch.", "am_michael")];
    return { same: Number(alike(me, again).toFixed(2)), other: Number(alike(me, other).toFixed(2)) };
  })().catch((e: Error) => ({ same: 0, other: 0, error: e.message }));
  return { ok: score >= 0.6 && voices.same > voices.other + 0.2, voices, local, heard, score, voiceMs: Math.round(t1 - t0), listenMs, isolated: (globalThis as any).crossOriginIsolated === true };
};

/** For the checks: one sentence in one of her voices, as a microphone would give it (16 kHz), and what she then hears in it. */
(window as any).__adaClip = async (text: string, voice = "af_heart", speed = 1) => {
  if (!(await kokoro.ready(180_000))) return new Float32Array(0);
  const x = await kokoro.speak(text, voice, speed);
  return x ? resample(x.pcm, x.rate, 16000) : new Float32Array(0);
};
(window as any).__adaHearClip = (pcm: Float32Array) => app.listener.transcribePcm(pcm);

void boot();
