import { EXPRESSIONS, type Expression } from "./sight.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { CharacterStore } from "./characters.js";
import { ConfigStore, DEFAULT_CONFIG } from "./config.js";
import { Cortex } from "./cortex/index.js";
import { matchCommand } from "./cortex/user-commands.js";
import { getEvents } from "./hands/calendar.js";
import { installedApps } from "./hands/apps.js";
import { listMail } from "./hands/mail.js";
import { launchApp, openWithSystem } from "./hands/os.js";
import { browserProfiles } from "./hands/profiles.js";
import { MemoryStore } from "./memory/store.js";
import { BrowserBridge } from "./providers/browser.js";
import { usage, UsageLog } from "./providers/usage.js";
import { weatherFor } from "./hands/weather.js";
import type { CortexEvent } from "./types.js";
import { isSlug, log, newId } from "./util/misc.js";
import { synthesize, transcribe } from "./voice/index.js";
import { fixFilenames, namesFor, promptFrom } from "./voice/hints.js";
import { langInfo } from "./voice/i18n.js";
import { Ears, EARS_LANGS, EARS_SIZE } from "./voice/ears.js";
import { Lively, LIVELY_SIZE } from "./voice/lively.js";
import { World } from "./world/index.js";
import { Home } from "./home/index.js";
import { Eyes } from "./eyes/index.js";
import { sightOf } from "./eyes/say.js";
import { set as setDevice } from "./home/devices.js";
import { cameraPicture } from "./world/cameras.js";
import { storiesByPlace } from "./world/news.js";
import { Ducker } from "./hands/duck.js";
import { detectAgents } from "./hands/agents.js";
import { HELP, findHelp } from "./cortex/help.js";
import { detectMailServers } from "./hands/mailsetup.js";
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { Archive } from "./platform/archive.js";
import { AuditLog } from "./platform/audit.js";
import { Automation, describeSchedule } from "./platform/automation.js";
import { Inbox } from "./platform/inbox.js";
import { Birthdays } from "./platform/birthdays.js";
import { Breaks } from "./platform/breaks.js";
import { Companion } from "./ollie/index.js";
import { countryList } from "./ollie/helplines.js";
import { badWord, daysUntil, normDiscord, parseDate, sayDate } from "./discord/rules.js";
import { DiscordServer } from "./discord/server.js";
import { Lists, listName, runList } from "./platform/lists.js";
import { Meetings, followUp } from "./platform/meetings.js";
import { Phone, safeName, type PhoneOut } from "./platform/phone.js";
import { Timeline } from "./platform/timeline.js";
import { Watcher, describeWatch } from "./platform/watch.js";
import { Habits } from "./cortex/habits.js";
import { checkHome } from "./hands/home.js";
import { headlines } from "./hands/news.js";
import { configureUndo } from "./hands/undo.js";
import { privacy } from "./providers/veil.js";
import { parseAnswer } from "./cortex/confirm.js";
import { fixWords } from "./voice/words.js";
import { JsonFile } from "./util/json-store.js";
import { homedir } from "node:os";
import { Knowledge } from "./platform/knowledge.js";
import { McpHub } from "./platform/mcp.js";
import { runShell, screenCommand } from "./platform/screen.js";
import { SkillLibrary } from "./platform/skills.js";
import { fromGitHub, openRoles, type Offer } from "./platform/bring.js";
import { Agents } from "./agents/index.js";
import { smallModel } from "./cortex/index.js";
import { stripExpressions } from "./cortex/expression.js";
import { BrainChain } from "./providers/index.js";
import { Checks } from "./check/index.js";
import { Mind, MIND_SIZE } from "./mind/index.js";
import { SEEDS } from "./mind/seeds.js";
import { readText } from "./hands/files.js";
import { ensureLocalBrain, ensureTaskBrain, type SetupStatus } from "./hands/localbrain.js";
import { report as healthReport, runChecks, summary as healthSummary, type Check } from "./platform/health.js";
import { psHost, psPing, psRestart, screenContext, beginRun } from "./hands/desktop.js";
import { frontApp, fullScreen, idleSeconds, noDisturb, screenPicture, warmUp } from "./hands/desktop.js";
import { bench, configureDesktop, isStopped, prefetch, recentlyLooked, shotBytes, typeText, type DesktopHooks } from "./hands/desktop.js";

export const VERSION = "1.12.0";

/** 16-bit sound as it came over the wire, as numbers from -1 to 1. */
function floats(b: Buffer): Float32Array {
  const n = b.length >> 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = b.readInt16LE(i * 2) / 32768;
  return out;
}

/** Copy the data folder (everything but earlier snapshots and downloaded models) to snapshots/<timestamp>. */
export function snapshot(dataDir: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dest = join(dataDir, "snapshots", stamp);
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(dataDir)) if (name !== "snapshots" && name !== "models") cpSync(join(dataDir, name), join(dest, name), { recursive: true });
  return dest;
}

export interface ServerOptions {
  host: string;
  port: number;
  dataDir: string;
  rootDir: string; // package root (characters/, scenes/, dist/web)
  token?: string;
  /** The desktop app hands these over: capture the screen, step out of the way before clicking. */
  desktop?: DesktopHooks;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".onnx": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
};

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  // in-window models and Whisper download their weights from Hugging Face; WebLLM's runtime from GitHub
  "connect-src 'self' blob: ws: wss: https://cdn.jsdelivr.net https://storage.googleapis.com https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

const isLoopback = (h: string) => ["127.0.0.1", "localhost", "::1"].includes(h);

/** What other agents may ask ADA to do on the screen. */
const PILOT_TOOLS = new Set(["look_at_screen", "inspect_screen", "take_screenshot", "click", "click_on", "type_text", "press_keys", "scroll", "drag", "point_at", "list_windows", "switch_to_window", "wait", "wait_for_change", "annotate"]);

export function startServer(o: ServerOptions) {
  if (!isLoopback(o.host) && !o.token) {
    o.token = randomBytes(18).toString("base64url");
    log.warn("Listening beyond this machine, so an access token was generated. Open the printed link to sign in.");
  }
  const config = new ConfigStore(o.dataDir);
  // token usage per brain and day, for the meter in ADA's window
  usage.log = new UsageLog(o.dataDir);
  usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
  configureUndo(o.dataDir);
  privacy.hide = config.get().hideSecrets;
  configureDesktop({ shotDir: join(o.dataDir, "shots"), hooks: o.desktop ?? {} });
  // the desktop app keeps one PowerShell warm, so actions on Windows are quick from the start
  if (o.desktop) warmUp();
  const characters = new CharacterStore(join(o.rootDir, "characters"), o.dataDir, join(o.rootDir, "scenes"));
  const memory = new MemoryStore(o.dataDir);
  const bridge = new BrowserBridge();
  const cortex = new Cortex(config, characters, memory, bridge, o.dataDir);
  cortex.version = VERSION;
  // music ducking: lowered while ADA listens or speaks, restored after (and after a crash)
  const ducker = new Ducker(o.dataDir);
  void ducker.restoreSaved().catch(() => 0);
  const ducking = new Set<string>();
  let duckTimer: ReturnType<typeof setTimeout> | null = null;
  const setDuck = (who: string, on: boolean) => {
    const v = config.get().voice;
    if (on && v.duck.enabled && config.get().hands.enabled) ducking.add(who);
    else ducking.delete(who);
    if (duckTimer) clearTimeout(duckTimer);
    if (ducking.size) void ducker.duck(v.duck.level).catch(() => {});
    // a short grace so back-to-back sentences don't pump the music up and down
    else duckTimer = setTimeout(() => void ducker.restore().catch(() => {}), 700);
  };
  const sttHints = () => {
    const c = config.get();
    if (!c.voice.filenameHints || !c.hands.enabled) return [];
    return namesFor([...c.platform.agents.projectRoots, ...c.hands.folders]);
  };
  /** Names worth expecting when someone speaks: her own first, then the people, words and things you've told her about. */
  const spokenNames = (): string[] => {
    const c = config.get();
    return [
      ...characters.all().map((x) => x.name),
      ...c.hands.contacts.flatMap((p) => [p.name.split(" ")[0], ...p.aliases]),
      ...c.voice.words.map((w) => w.write),
      ...companion.journal.all.medicines.map((m) => m.name),
      // the everyday apps are words it knows; the ones you added may not be
      ...Object.keys(c.hands.apps ?? {}).filter((a) => !DEFAULT_CONFIG.hands.apps[a]),
    ].filter((x) => x && x.length > 1);
  };
  const ears = new Ears({
    dir: join(o.dataDir, "models"),
    vad: join(o.rootDir, "assets", "voice", "silero_vad.onnx"),
    onStatus: (s) => broadcastAll({ type: "ears", ...s, size: EARS_SIZE }),
  });
  /** Can the better recogniser take this language, and is it wanted? */
  // the build's own start-up check leaves out the big downloads, unless it asks for everything
  const trial = !!process.env.ADA_SMOKE && !process.env.ADA_SMOKE_MORE;
  const earsWanted = () => config.get().voice.ears && EARS_LANGS.has(config.get().voice.language) && !trial;
  let closing = false;
  const startEars = (download: boolean) => {
    if (closing) return;
    if (earsWanted()) void ears.start(download).catch((e) => log.warn("ears:", (e as Error).message));
    else if (ears.status.state !== "off") ears.stop();
  };
  // the voice that laughs and sighs: got when someone asks for it, awake while a character speaks with it
  const lively = new Lively({
    dir: join(o.dataDir, "models"),
    graphs: join(o.rootDir, "assets", "voice", "lively"),
    onStatus: (s) => broadcastAll({ type: "lively", ...s, size: LIVELY_SIZE, installed: lively.installed }),
  });
  const startLively = (download = false) => {
    if (closing) return;
    if ((download || characters.all().some((c) => c.voice.engine === "lively")) && !trial) void lively.start(download).catch((e) => log.warn("living voice:", (e as Error).message));
    else if (lively.status.state === "ready" || lively.status.state === "starting") lively.stop();
  };
  const webDir = join(o.rootDir, "dist", "web");
  const sockets = new Map<WebSocket, { sceneId: string }>();
  const started = Date.now();

  // ---- the agent platform ----
  const audit = new AuditLog(o.dataDir);
  const archive = new Archive(o.dataDir);
  const knowledge = new Knowledge(o.dataDir, (t) => memory.embedTexts(t));
  const inbox = new Inbox(o.dataDir, (unread) => broadcastAll({ type: "inbox", unread }));
  const mcp = new McpHub();
  const skillLibrary = new SkillLibrary(o.rootDir, o.dataDir);
  const agents = new Agents(o.dataDir);
  const checks = new Checks(o.dataDir, { on: () => config.get().checks.on, onChange: () => broadcastAll({ type: "changed", what: "checks" }) });
  /* Her mind: the language model, the network that learns, and every chat. */
  const mind = new Mind({
    dataDir: o.dataDir,
    modelsDir: join(o.rootDir, "dist", "web", "models"),
    settings: () => config.get().mind,
    seeds: () => SEEDS,
    onStatus: (st) => {
      broadcastAll({ type: "mind", ...st });
      if (st.state !== "ready" || st.learning || mindReady) return;
      mindReady = true;
      // memories, documents, skills and helpers get their meanings from it
      cortex.refresh();
      void knowledge.reindex(memory.embedderId).catch(() => 0);
      const of = (t: string[]) => mind.of(t);
      // the safety look first: it is the one that matters most
      void companion.nearby.learn(of).then(() => skillLibrary.understand(of)).then(() => agents.understand(of)).catch(() => {});
    },
  });
  let mindReady = false;
  const mindBySelf = () => !!o.desktop && !trial && (process.env.ADA_STORE !== "1" || config.get().setupDone);
  const syncMind = (get = false) => {
    if (closing) return;
    if (config.get().mind.on && !trial) void mind.start(get || mindBySelf()).catch((e) => log.warn("mind:", (e as Error).message));
    else if (mind.status.state !== "off") (mind.stop(), (mindReady = false), cortex.refresh());
  };
  let roles: { at: number; list: Offer[] } | null = null;
  const automation = new Automation(
    o.dataDir,
    {
      prompt: (id, text, label) => cortex.runHeadless(id, text, label),
      workflow: (id, steps, label) => cortex.runWorkflow(id, steps, label),
      deliver: (x) => {
        if (x.inbox) inbox.add({ source: x.source, title: x.title, body: x.body, characterId: x.characterId });
        broadcastAll({ type: "notice", characterId: x.characterId, title: x.title, text: x.body, speak: x.speak, ...(x.ring ? { ring: x.ring } : {}) });
        if (x.speak || x.inbox) toPhone(x.title, x.body);
      },
      audit: (name, args, result, ok) => audit.record({ kind: "automation", actor: "scheduler", name, args, result, ok }),
    },
    () => config.get().platform.automation,
  );

  // ---- every day: lists, the timeline, page watching, habits, meetings, the phone ----
  const lists = new Lists(o.dataDir, () => broadcastAll({ type: "changed", what: "lists" }));
  const habits = new Habits(o.dataDir);
  const birthdays = new Birthdays(o.dataDir, () => broadcastAll({ type: "changed", what: "birthdays" }));
  const breaks = new Breaks(o.dataDir, {
    settings: () => config.get().day.breaks,
    save: (p) => (config.update({ day: { ...config.get().day, breaks: { ...config.get().day.breaks, ...p } } } as any), broadcastAll({ type: "changed", what: "settings" })),
    idle: () => (o.desktop ? idleSeconds() : 0),
    there: () => sockets.size > 0 && config.get().setupDone,
    // a hard moment, a call, a presentation or a film: it can wait
    busy: async () => companion.safety.active || cortex.busyNow || noDisturb(await frontApp(), o.desktop ? await fullScreen() : false),
    tell: (n) => broadcastAll({ type: "nudge", ...n }),
    over: (id) => broadcastAll({ type: "nudge-over", id }),
    changed: () => broadcastAll({ type: "changed", what: "breaks" }),
  });
  const discord = new DiscordServer(o.dataDir, {
    settings: () => config.get().discord,
    changed: () => broadcastAll({ type: "changed", what: "discord" }),
    tell: (title, body) => {
      inbox.add({ source: "discord", title: body.slice(0, 150), body });
      toPhone(title, body);
      audit.record({ kind: "automation", actor: "ada", name: "discord", args: {}, result: body, ok: true });
    },
  });
  const meetings = new Meetings(o.dataDir);
  const timeline = new Timeline(o.dataDir, { settings: () => config.get().day.timeline, look: frontApp, idle: idleSeconds });
  const watcher = new Watcher(o.dataDir, {
    tell: (w, what) => {
      inbox.add({ source: "page", title: w.title, body: `${what}\n${w.url}` });
      broadcastAll({ type: "notice", characterId: "ada", title: w.title, text: what, speak: true });
      broadcastAll({ type: "changed", what: "watches" });
      toPhone(w.title, `${what}\n${w.url}`);
      audit.record({ kind: "automation", actor: "ada", name: "watch page", args: { url: w.url }, result: what, ok: true });
    },
  });

  /** Away: nobody has touched the computer for two minutes, or no window of ADA's is open. */
  const away = () => (o.desktop ? idleSeconds() > 120 : sockets.size === 0);
  const toPhone = (title: string, body: string) => {
    const how = config.get().phone.notify;
    if (!phone.ready || how === "off" || (how === "away" && !away())) return;
    void phone.out().text(body && body !== title ? `${title}\n\n${body}` : title);
  };

  /* A voice note from the phone is turned into text by the recogniser in ADA's window, on this
   * computer. Only when no window can do it does a connected speech service (Groq, OpenAI) help. */
  const clips = new Map<string, { audio: Buffer; mime: string; done: (r: { text?: string; error?: string }) => void }>();
  const hearClip = async (audio: Buffer, mime: string): Promise<string> => {
    const c = config.get();
    const window = [...sockets.keys()].find((ws) => ws.readyState === 1);
    let why = "ADA's window isn't open";
    if (window) {
      const id = newId("clip_");
      const r = await new Promise<{ text?: string; error?: string }>((ok) => {
        const t = setTimeout(() => ok({ error: "it took too long" }), 120_000);
        clips.set(id, { audio, mime, done: (x) => (clearTimeout(t), ok(x)) });
        window.send(JSON.stringify({ type: "transcribe", id }));
      });
      clips.delete(id);
      if (typeof r.text === "string") return fixWords(r.text, c.voice.words);
      why = r.error ?? why;
    }
    if (c.brains.some((b) => (b.id === "groq" || b.id === "openai") && b.enabled && b.apiKey)) return fixWords(await transcribe(c, audio, mime, { language: langInfo(c.voice.language).whisper }), c.voice.words);
    throw new Error(why);
  };

  /** Questions shown on the phone, and what they were about. */
  const phoneAsked = new Set<string>();
  const phone: Phone = new Phone({
    settings: () => config.get().phone,
    save: (patch) => void config.update({ phone: patch } as any),
    changed: () => broadcastAll({ type: "changed", what: "phone" }),
    stop: () => cortex.stopAll("Stopped."),
    answer: (id, ok) => phoneAsked.delete(id) && !!cortex.resolveApproval(id, ok),
    transcribe: hearClip,
    keep: (name, data) => {
      const dir = existsSync(join(homedir(), "Downloads")) ? join(homedir(), "Downloads") : homedir();
      const dot = name.lastIndexOf(".");
      const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
      let file = join(dir, name);
      for (let i = 2; existsSync(file) && i < 200; i++) file = join(dir, `${base} (${i})${ext}`);
      writeFileSync(file, data, { flag: "wx" });
      audit.record({ kind: "tool", actor: "phone", name: "receive file", args: { name }, result: file, ok: true });
      return file;
    },
    hear: async (text, out) => {
      // a typed yes or no answers the question that was put to this phone, and only that one
      const waiting = [...phoneAsked].pop();
      if (waiting) {
        const a = parseAnswer(text, config.get().voice.language).kind;
        if (a === "yes" || a === "always" || a === "no") {
          phoneAsked.delete(waiting);
          cortex.resolveApproval(waiting, a !== "no");
          return void (await out.text(a === "no" ? "Cancelled." : "Going ahead."));
        }
      }
      const sceneId = characters.scenes[0]?.id;
      if (!sceneId) return;
      const jobs: Promise<void>[] = [];
      let detail = "";
      let sent = false;
      await cortex.handle(
        sceneId,
        text,
        (e) => {
          if (e.type === "approval") {
            if (e.level === "critical") {
              // money, deleting for good: only in front of the computer, with the code
              cortex.resolveApproval(e.id, false);
              return void jobs.push(out.text(`${e.title}\n\nI only do that when you're at the computer.`));
            }
            phoneAsked.add(e.id);
            jobs.push(out.ask(e.id, e.title, e.detail).catch((err: Error) => void log.warn("phone:", err.message)));
          } else if (e.type === "approval-closed") phoneAsked.delete(e.id);
          else if (e.type === "tool") {
            if (/\n\n/.test(e.result) && ["lists", "briefing", "get_news", "my_day", "watch_page", "birthdays", "my_server", "medicine_info", "health_info", "doctor_page"].includes(e.name)) detail = e.result.slice(e.result.indexOf("\n\n") + 2);
            for (const url of e.images ?? []) {
              const shot = shotBytes(url.split("/").pop() ?? "");
              if (shot) (sent = true), jobs.push(out.photo(shot.buf).catch((err: Error) => void log.warn("phone:", err.message)));
            }
          } else if (e.type === "reply" || e.type === "say") {
            if (!e.text.trim()) return;
            sent = true;
            jobs.push(out.text(detail ? `${e.text}\n\n${detail}` : e.text));
            detail = "";
          } else if (e.type === "error") (sent = true), jobs.push(out.text(e.message));
        },
        undefined,
        "phone",
      );
      await Promise.all(jobs);
      if (!sent) await out.text("Done.");
    },
  });
  // someone to open up to: listening, check-ins, first aid, medicines (src/ollie). It all stays in one file here.
  let named = "";
  void memory.recall("the user's name is", { scopes: ["shared"], k: 1, minRelevance: 0.35, touch: false }).then(([w]) => (named = w?.text.match(/(?:name is|called) ([A-Z][\w'-]+)/)?.[1] ?? ""), () => {});
  const companion = new Companion(o.dataDir, {
    config: () => config.get().care,
    setConfig: (p) => (config.update({ care: p } as any), broadcastAll({ type: "changed", what: "settings" })),
    name: () => named,
    onChange: () => broadcastAll({ type: "changed", what: "care" }),
  });
  // the world outside: quakes, storms, the space station, public cameras (from Marsad)
  const world = new World(o.dataDir, {
    home: () => config.get().home.city,
    tell: (text, title) => {
      inbox.add({ source: "world", title, body: text });
      broadcastAll({ type: "notice", characterId: "ada", title, text, speak: true });
      toPhone(title, text);
    },
  });
  // her own eyes and hands at home: cameras, lights and plugs on this network
  const home = new Home(o.dataDir, {
    ha: () => config.get().smartHome,
    changed: () => broadcastAll({ type: "changed", what: "home" }),
    ask: (ask, cam) => broadcastAll({ type: "home-look", ask, cam }),
    tell: (s, text) => {
      broadcastAll({ type: "notice", characterId: "ada", title: text, text, speak: true });
      if (s.pic) broadcastAll({ type: "home-seen", id: s.id, cam: s.cam, name: s.name });
      toPhone(text, "");
    },
  });
  void home.cams().catch(() => {});
  // recognising what she is shown; the models that see run in ADA's window and in Ollama, on this computer
  const eyes = new Eyes(o.dataDir, {
    ask: (m) => broadcastAll({ type: "eyes-look", ...m }),
    changed: () => broadcastAll({ type: "changed", what: "eyes" }),
    ollama: () => {
      const b = config.get().brains.find((x) => x.id === "ollama");
      const root = (b?.baseUrl ?? "").replace(/\/v1\/?$/, "").replace(/\/+$/, "");
      // only a model on this computer gets to see a picture
      return b?.enabled !== false && /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(root) ? root : null;
    },
    screen: () => screenPicture(),
  });
  const worldClock = setInterval(() => void world.tick().catch(() => {}), 2 * 60_000);
  worldClock.unref?.();
  cortex.attach({ audit, archive, knowledge, inbox, mcp, skills: () => skillLibrary.active, library: skillLibrary, agents, mind, check: checks, automation, lists, timeline, watcher, phone, habits, birthdays, breaks, discord, companion, world, home, eyes, broadcastAll: (e) => broadcastAll(e) });
  setTimeout(() => syncMind(), o.desktop ? 3000 : 200).unref?.();
  // while you're away she reads what is new and trains; the moment you're back she stops
  let lastSweep = 0;
  const mindClock = setInterval(() => {
    if (!mind.ready) return;
    const quiet = o.desktop ? idleSeconds() > 240 : sockets.size === 0 || !cortex.busyNow;
    if (!quiet) return void (mind.status.learning && o.desktop && mind.halt());
    if (Date.now() - lastSweep > 20 * 60_000) (lastSweep = Date.now()), mind.sweep();
    // what you said about yourself in the chats you brought, a few at a time
    if (config.get().memory.enabled) for (const f of mind.takeFacts(4)) void memory.add({ text: `The user said (in ${f.from}): ${f.text}`, kind: "fact", scope: "shared", importance: 4, source: `chat:${f.from}` }).catch(() => {});
    if (mind.due) void mind.study().then((r) => r && log.info(`mind: studied ${r.lessons} lessons in ${r.seconds} s, ${r.better ? "better, kept" : "no better, not kept"}`)).catch((e) => log.warn("mind:", (e as Error).message));
  }, 20_000);
  mindClock.unref?.();
  // medicine times and the daily "how are you?": looked at once a minute
  let lastMinute = "";
  const careClock = setInterval(() => {
    const now = new Date();
    const minute = now.toTimeString().slice(0, 5);
    if (minute === lastMinute) return;
    lastMinute = minute;
    const c = companion.tick(now);
    if (!c) return;
    broadcastAll({ type: "notice", characterId: "ada", title: c.text.split(/[.?]/)[0], text: c.text, speak: true });
    if (c.choices) broadcastAll({ type: "care", characterId: "ada", open: true, choices: c.choices });
    // no names of medicines on the way to the phone
    toPhone(/^(It's|Did you take)/.test(c.text) ? "Time for your medicine." : "How are you today?", "");
  }, 10_000);
  careClock.unref?.();

  // the morning briefing, by herself: once a day, the first time you're there, when it's switched on
  const dayState = new JsonFile<{ briefed: string }>(join(o.dataDir, "day.json"), { briefed: "" });
  const morning = setInterval(async () => {
    const d = config.get().day;
    const now = new Date();
    const today = now.toDateString();
    // a birthday today or tomorrow: a word about it, once (the briefing says it too, when that's on)
    if (now.getHours() >= 8 && sockets.size && (!o.desktop || idleSeconds() < 90) && !(d.autoBrief && dayState.value.briefed !== today && now.getHours() < 12)) {
      const b = birthdays.due(now);
      if (b) {
        inbox.add({ source: "birthday", title: b });
        broadcastAll({ type: "notice", characterId: "ada", title: "Birthday", text: b, speak: true });
        toPhone("Birthday", b);
      }
    }
    if (!d.autoBrief || dayState.value.briefed === today || now.getHours() < 5 || now.getHours() > 11 || !sockets.size || (o.desktop && idleSeconds() > 90)) return;
    dayState.value.briefed = today;
    dayState.touch();
    const text = await cortex.brief().catch(() => "");
    if (!text) return;
    broadcastAll({ type: "notice", characterId: "ada", title: "Your morning", text: text.split("\n\n")[0], speak: true, detail: text });
  }, 30_000);
  morning.unref?.();
  breaks.start();
  const syncPlatform = () => {
    void mcp.sync(config.get().platform.mcp).catch((e) => log.warn("mcp:", e.message));
    void knowledge.reindex(memory.embedderId).catch(() => 0);
    if (config.get().platform.automation) automation.start();
    if (config.get().day.timeline.on) timeline.start();
    else timeline.stop();
    watcher.start();
    phone.sync();
    discord.sync();
    privacy.hide = config.get().hideSecrets;
  };
  syncPlatform();

  /** The request target is whatever the client typed. Anything that isn't a plain path is refused, never thrown. */
  const parseTarget = (req: IncomingMessage): URL | null => {
    if (!/^\/(?!\/)/.test(req.url ?? "")) return null;
    try {
      return new URL(req.url as string, "http://localhost");
    } catch {
      return null;
    }
  };
  const decoded = (s: string): string => {
    try {
      return decodeURIComponent(s);
    } catch {
      return "";
    }
  };

  const tokenOk = (req: IncomingMessage): boolean => {
    if (!o.token) return true;
    const want = Buffer.from(o.token);
    const url = parseTarget(req);
    if (!url) return false;
    const cookie = /(?:^|;\s*)ada_token=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    for (const got of [bearer, cookie, url.searchParams.get("token")]) {
      if (!got) continue;
      const g = Buffer.from(decoded(got));
      if (g.length === want.length && timingSafeEqual(g, want)) return true;
    }
    return false;
  };

  /**
   * Without a token, only this computer may talk to ADA, and by its own name. A website can point its
   * domain at 127.0.0.1 (DNS rebinding); its pages then count as same-origin, and the Host header is
   * the one thing that still gives them away.
   */
  const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const hostOk = (req: IncomingMessage): boolean => {
    if (o.token) return true;
    const name = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
    return LOCAL_NAMES.has(name) || name === o.host.toLowerCase();
  };

  /** Reject cross-site requests: browsers always send Origin on these. */
  const originOk = (req: IncomingMessage): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  };

  const broadcast = (sceneId: string) => (e: CortexEvent) => {
    const msg = JSON.stringify(e);
    for (const [ws, meta] of sockets) if (meta.sceneId === sceneId && ws.readyState === 1) ws.send(msg);
  };

  // (a declaration, so the parts that start up above can already use it)
  function broadcastAll(e: unknown) {
    const msg = JSON.stringify(e);
    for (const ws of sockets.keys()) if (ws.readyState === 1) ws.send(msg);
  }
  // open windows hear about new token usage (at most twice a second)
  let usageTimer: NodeJS.Timeout | null = null;
  usage.log.onChange(() => {
    usageTimer ??= setTimeout(() => {
      usageTimer = null;
      usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
      broadcastAll({ type: "usage", usage: usage.log.summary() });
    }, 500);
  });

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage, limit: number): Promise<Buffer> =>
    new Promise((ok, fail) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > limit) {
          fail(new Error("payload too large"));
          req.destroy();
        } else chunks.push(c);
      });
      req.on("end", () => ok(Buffer.concat(chunks)));
      req.on("error", fail);
    });

  const json = async (req: IncomingMessage, most = 2_000_000): Promise<any> => {
    if (!/application\/json/.test(req.headers["content-type"] ?? "")) throw Object.assign(new Error("expected JSON"), { status: 415 });
    const buf = await readBody(req, most);
    try {
      return JSON.parse(buf.toString("utf8") || "{}");
    } catch {
      throw Object.assign(new Error("invalid JSON"), { status: 400 });
    }
  };

  const state = async () => (await cortex.brain().preflight(), {
    characters: characters.all().map((c) => ({ ...c, bundled: characters.isBundled(c.id) })),
    scenes: characters.scenes,
    config: config.redacted(),
    brain: cortex.brain().label,
    browserModel: bridge.status(),
    platform: process.platform,
    memoryCount: memory.items.length,
    unread: inbox.unread(),
  });

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const method = req.method ?? "GET";
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // drop "api"
    const [area, id] = parts;

    if (area === "health") return send(res, 200, { ok: true, version: VERSION });

    // troubleshoot: run the checks, fix one thing or everything, a report, a diagnosis
    if (area === "troubleshoot") {
      if (!id && method === "GET") return send(res, 200, { checks: await runChecks(healthDeps()) });
      if (id === "fix" && method === "POST") {
        const b = await json(req);
        const r = repairs[String(b?.id ?? "")];
        if (!r) return send(res, 404, { error: "unknown repair" });
        await r.run();
        return send(res, 200, { done: r.label, checks: await runChecks(healthDeps()) });
      }
      if (id === "fixall" && method === "POST") return send(res, 200, await healAll());
      if (id === "report" && method === "GET") {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        return res.end(healthReport(await runChecks(healthDeps()), { version: VERSION, platform: `${process.platform} ${process.arch}`, logFile: process.env.ADA_LOG_FILE }));
      }
      if (id === "diagnose" && method === "POST") {
        const text = healthReport(await runChecks(healthDeps()), { version: VERSION, platform: `${process.platform} ${process.arch}`, logFile: process.env.ADA_LOG_FILE });
        const answer = await cortex
          .brain()
          .complete(
            [
              { role: "system", content: "You are ADA's repair assistant. ADA is a desktop assistant app (Electron, a local Ollama brain, built-in speech, PowerShell for screen and keyboard on Windows). Read the health report and recent log lines. Say what is most likely wrong, in plain words, and give the user up to five concrete steps to fix it, most likely first. Mention ADA's own buttons (Troubleshoot › Fix everything, Settings › Brains, Settings › Hands, Run setup again) where they help. No preamble." },
              { role: "user", content: text.slice(0, 12000) },
            ],
            { maxTokens: 700, temperature: 0.2 },
          )
          .catch(() => "");
        return send(res, 200, { answer: answer || "No brain could look at it right now. Use Fix everything, or send the report.", report: text });
      }
    }

    // the local brain's setup: where it is, and try again
    if (area === "setup" && method === "GET") return send(res, 200, setupStatus);
    if (area === "setup" && id === "retry" && method === "POST") {
      void setUpLocalBrain(true);
      return send(res, 200, { ok: true });
    }

    // "what did I miss": GET peeks, POST also marks it heard
    if (area === "missed" && (method === "GET" || method === "POST")) return send(res, 200, cortex.missed(method === "GET"));

    if (area === "agents" && method === "GET") {
      const found = detectAgents(config.get().platform.agents).map((a) => ({ id: a.id, label: a.label, path: a.path }));
      const jobs = cortex.agentJobs.jobs.map((j) => ({ id: j.id, agent: j.agent, label: j.label, project: j.project, task: j.task, status: j.status, started: j.started, ended: j.ended, file: j.file }));
      return send(res, 200, { agents: found, jobs });
    }

    // email setup from just the address: which servers, and where to make the app password
    if (area === "mail" && id === "detect" && method === "POST") {
      const b = await json(req);
      const found = await detectMailServers(String(b?.address ?? "").slice(0, 200));
      return send(res, 200, { found });
    }

    if (area === "help" && method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const page = q ? findHelp(q) : null;
      return send(res, 200, q ? { page } : { pages: HELP.map((h) => ({ id: h.id, title: h.title })) });
    }

    // screenshots ADA took, shown in the window
    if (area === "shot" && method === "GET") {
      const shot = id ? shotBytes(id) : null;
      if (!shot) return send(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": shot.mime, "cache-control": "private, no-store" });
      return res.end(shot.buf);
    }

    // the screen pilot: modes, and a stop button for everything ADA is doing
    if (area === "pilot") {
      if (method === "GET" && !id) return send(res, 200, { pilot: config.get().hands.pilot, stopped: isStopped() });
      if (method === "PUT" && !id) {
        const body = await json(req);
        config.update({ hands: { ...config.get().hands, pilot: { ...config.get().hands.pilot, ...(body ?? {}) } } } as any);
        return send(res, 200, { pilot: config.get().hands.pilot });
      }
      // the user started talking: take the first look at the screen now, so it's ready
      if (method === "POST" && id === "prefetch") {
        const cfg = config.get();
        const go = cfg.hands.enabled && (recentlyLooked() || cfg.hands.pilot.live) && prefetch();
        return send(res, 200, { warming: !!go });
      }
      // how fast this computer captures the screen (ada bench)
      if (method === "POST" && id === "bench") {
        const body = await json(req);
        return send(res, 200, await bench(Math.max(3, Math.min(30, Number(body.n) || 10))));
      }
      if (method === "POST" && id === "stop") {
        cortex.stopAll("Stopped.");
        return send(res, 200, { ok: true });
      }
      // other agents (through `ada mcp`) use ADA's hands, with ADA's permissions and approvals
      if (method === "POST" && id === "act") {
        const body = await json(req);
        const tool = String(body.tool ?? "");
        if (!PILOT_TOOLS.has(tool)) return send(res, 400, { error: `not a screen tool: ${tool}` });
        const out = await cortex.externalTool(tool, (body.args ?? {}) as Record<string, unknown>, broadcastAll as any);
        return send(res, 200, out);
      }
    }

    // dictation: what the user says is typed into the app in front
    if (area === "dictate" && method === "POST") {
      const body = await json(req);
      const text = String(body.text ?? "").slice(0, 4000);
      if (!config.get().hands.enabled) return send(res, 403, { error: "access to the computer is switched off" });
      if (!text.trim() && !body.enter) return send(res, 400, { error: "nothing to type" });
      try {
        await typeText(text, body.enter === true);
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 500, { error: (e as Error).message });
      }
    }

    /* ---- console: one view of everything that is running ---- */
    if (area === "console" && method === "GET") {
      const cfg = config.get();
      await cortex.brain().preflight();
      return send(res, 200, {
        version: VERSION,
        uptime: Math.round((Date.now() - started) / 1000),
        platform: process.platform,
        brain: cortex.brain().label,
        brains: cfg.brains.map((b) => ({ id: b.id, label: b.label, enabled: b.enabled, usable: ConfigStore.usable(b) })),
        memory: memory.items.length,
        knowledge: knowledge.count,
        inbox: { unread: inbox.unread(), total: inbox.items.length },
        automation: { ...automation.status(), enabled: cfg.platform.automation },
        mcp: mcp.status(),
        skills: skillLibrary.active.map((k) => ({ name: k.name, description: k.description, origin: k.origin })),
        shell: { enabled: cfg.platform.shell.enabled, folder: cfg.platform.shell.folder },
        sessions: archive.sessions().slice(0, 20),
        windows: sockets.size,
      });
    }

    /* ---- every day ---- */
    if (area === "lists") {
      const all = () => ({ names: lists.names(), items: lists.items });
      if (method === "GET") return send(res, 200, all());
      if (method === "POST" && !id) {
        const b = await json(req);
        if (b?.action === "clear-done") return lists.clear(listName(b.list), true), send(res, 200, all());
        const said = runList(lists, { action: String(b?.action ?? "add"), list: b?.list, items: b?.items, query: b?.query });
        return send(res, 200, { said, ...all() });
      }
      if (method === "PATCH" && id) return lists.set(id, await json(req)) ? send(res, 200, all()) : send(res, 404, { error: "not found" });
      if (method === "DELETE" && id) return lists.remove(id) ? send(res, 200, all()) : send(res, 404, { error: "not found" });
    }

    if (area === "watches") {
      const all = () => ({ watches: watcher.list.map(({ lines, ...w }) => ({ ...w, say: describeWatch(w) })) });
      if (method === "GET") return send(res, 200, all());
      if (method === "POST" && !id) {
        const b = await json(req);
        const url = String(b?.url ?? "").trim();
        if (!/^https?:\/\/\S+$/i.test(url)) return send(res, 400, { error: "give the page's full address, starting with https://" });
        const text = String(b?.text ?? "").trim().slice(0, 120);
        const price = Number(b?.price);
        const when = b?.kind === "has" || b?.kind === "gone" ? (text ? { kind: b.kind, text } : null) : b?.kind === "below" || b?.kind === "above" ? (price > 0 ? { kind: b.kind, price } : null) : { kind: "change" as const };
        if (!when) return send(res, 400, { error: "say what to look for" });
        try {
          const { already } = await watcher.add({ url, when, everyMinutes: Number(b?.everyMinutes) || undefined });
          return send(res, 200, { already, ...all() });
        } catch (e) {
          return send(res, 400, { error: (e as Error).message });
        }
      }
      if (id && method === "POST" && parts[2] === "check") {
        const w = watcher.list.find((x) => x.id === id);
        if (!w) return send(res, 404, { error: "not found" });
        return send(res, 200, { news: await watcher.check(w), ...all() });
      }
      if (id && method === "PATCH") return watcher.resume(id, (await json(req))?.on === true) ? send(res, 200, all()) : send(res, 404, { error: "not found" });
      if (id && method === "DELETE") return watcher.remove(id) ? send(res, 200, all()) : send(res, 404, { error: "not found" });
    }

    if (area === "timeline") {
      if (method === "GET") {
        const day = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("day") ?? "") ? new Date(`${url.searchParams.get("day")}T00:00:00`) : new Date(new Date().setHours(0, 0, 0, 0));
        const from = day.getTime();
        return send(res, 200, { on: config.get().day.timeline.on, paused: timeline.paused, days: timeline.days(), spans: Number.isFinite(from) ? timeline.between(from, new Date(from).setHours(24, 0, 0, 0)) : [] });
      }
      if (method === "POST" && id === "pause") {
        timeline.pause(Math.max(0, Math.min(1440, Number((await json(req))?.minutes) || 0)));
        return send(res, 200, { paused: timeline.paused });
      }
      if (method === "POST" && id === "forget") {
        const b = await json(req);
        const from = Math.max(0, Number(b?.from) || 0);
        return send(res, 200, { forgotten: timeline.forget(from, Number(b?.to) || Date.now() + 60_000) });
      }
    }

    if (area === "phone") {
      const now = () => {
        const s = config.get().phone;
        return { on: s.on, state: phone.state, problem: phone.problem, bot: phone.bot, owner: s.owner ? s.ownerName || "your phone" : "", code: s.on && s.token && phone.state === "waiting" ? phone.pairCode() : "" };
      };
      if (method === "GET") return send(res, 200, now());
      if (method === "POST" && id === "unpair") return phone.unpair(), send(res, 200, now());
      if (method === "POST" && id === "test") {
        if (!phone.ready) return send(res, 400, { error: "no phone is paired" });
        await phone.out().text("Hello from your computer.");
        return send(res, 200, { ok: true });
      }
    }

    if (area === "breaks") {
      if (method === "GET") return send(res, 200, breaks.status());
      if (method === "POST") {
        const b = await json(req), what = String(b?.action ?? "");
        // an answer to the one on the screen, or anything she can be told
        if (["done", "later", "skip"].includes(what) && !b.kinds) return send(res, 200, { said: breaks.answer(what as "done" | "later" | "skip"), ...breaks.status() });
        return send(res, 200, { said: breaks.run(b ?? {}), ...breaks.status() });
      }
    }

    if (area === "birthdays") {
      const all = () => ({ people: birthdays.list.map((p) => ({ ...p, days: daysUntil(p), date: sayDate(p) })) });
      if (method === "GET") return send(res, 200, all());
      if (method === "POST") {
        const b = await json(req);
        const d = parseDate(String(b?.date ?? ""));
        const who = String(b?.who ?? "").trim();
        if (!who || !d) return send(res, 400, { error: who ? "write the day like “14 March”" : "whose birthday?" });
        birthdays.set(who, d);
        return send(res, 200, all());
      }
      if (method === "DELETE" && id) return birthdays.remove(id) ? send(res, 200, all()) : send(res, 404, { error: "not found" });
    }

    if (area === "care") {
      const all = () => ({ ...companion.view(), countries: countryList() });
      if (method === "GET") return send(res, 200, all());
      if (method === "POST" && id === "medicines") {
        const b = await json(req);
        const name = String(b?.name ?? "").trim();
        const times = (Array.isArray(b?.times) ? b.times : []).map(String).filter((t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)).slice(0, 8);
        if (!name || !times.length) return send(res, 400, { error: name ? "add at least one time, like 09:00" : "what is it called?" });
        companion.health.addMedicine(name, times, b?.note ? String(b.note).slice(0, 120) : undefined);
        return send(res, 200, all());
      }
      if (method === "DELETE" && id === "medicines" && parts[2]) {
        companion.journal.all.medicines = companion.journal.all.medicines.filter((m) => m.id !== parts[2]);
        companion.journal.save();
        return send(res, 200, all());
      }
      if (method === "POST" && id === "note") {
        const b = await json(req);
        const text = String(b?.text ?? "").trim();
        if (!text) return send(res, 400, { error: "nothing to keep" });
        companion.journal.note(String(b?.title ?? "Journal"), text);
        return send(res, 200, all());
      }
      if (method === "POST" && id === "unlearn") return companion.reader.unlearn(), send(res, 200, all());
      if (method === "DELETE" && id === "all") return companion.journal.clear(true), companion.reset(), send(res, 200, all());
      if (method === "DELETE" && ["moods", "notes", "checks", "sessions", "threads", "symptoms"].includes(id ?? "") && /^\d+$/.test(parts[2] ?? "")) return companion.journal.remove(id as "moods", Number(parts[2])), send(res, 200, all());
      return send(res, 404, { error: "not found" });
    }

    if (area === "discord") {
      if (method === "GET") return send(res, 200, discord.status());
      if (method === "POST" && id === "picker") {
        const b = await json(req);
        try {
          await discord.postPicker(String(b?.channel ?? ""), String(b?.title ?? ""), String(b?.text ?? ""), Array.isArray(b?.roles) ? b.roles.map(String) : []);
          return send(res, 200, discord.status());
        } catch (e) {
          return send(res, 400, { error: (e as Error).message });
        }
      }
      if (method === "DELETE" && id === "picker" && parts[2]) return await discord.dropPicker(parts[2]), send(res, 200, discord.status());
      if (method === "POST" && id === "words") {
        // try a sentence against the list before it's in force
        const b = await json(req);
        const w = normDiscord({ words: b }).words;
        return send(res, 200, { hit: badWord(String(b?.text ?? "").slice(0, 2000), w.list, w.common) });
      }
    }

    if (area === "eyes") {
      const sub = parts[2];
      if (method === "GET" && !id) return send(res, 200, await eyes.view());
      if (id === "saw" && method === "POST") {
        const b = await json(req, 4_000_000);
        eyes.saw(String(b.ask ?? ""), typeof b.error === "string" ? b.error.slice(0, 160) : sightOf(b.saw));
        return send(res, 200, {});
      }
      if (id === "picture" && method === "GET" && sub) {
        const p = eyes.picture(sub);
        if (!p) return send(res, 404, { error: "that picture is gone" });
        res.writeHead(200, { "content-type": p.mime, "cache-control": "no-store", "x-content-type-options": "nosniff" });
        return res.end(p.buf);
      }
      if (id === "check" && method === "POST") return send(res, 200, await eyes.check(String((await json(req)).link ?? "").slice(0, 400)));
      if (id === "own") {
        if (method === "POST") return send(res, 200, await eyes.use(String((await json(req)).link ?? "").slice(0, 400)));
        if (method === "PATCH") return eyes.setOwn((await json(req)).on === true), send(res, 200, await eyes.view());
        if (method === "DELETE") return await eyes.forget(), send(res, 200, await eyes.view());
      }
      if (id === "teller" && method === "POST") return void eyes.getTeller(), send(res, 200, await eyes.view());
      return send(res, 404, { error: "not found" });
    }

    if (area === "home" && id !== "check") {
      const [, , sub, what] = parts;
      if (method === "GET" && !id) return send(res, 200, await home.view());
      if (id === "find" && method === "POST") return send(res, 200, await home.find());
      if (id === "finding" && method === "GET") return send(res, 200, home.finding ?? {});
      if (id === "hue" && method === "POST") return send(res, 200, { added: await home.addHue(String((await json(req)).at ?? "")) });
      if (id === "saw" && method === "POST") {
        const b = await json(req);
        home.saw(String(b.ask ?? ""), Array.isArray(b.what) ? b.what.map(String).slice(0, 40) : null);
        return send(res, 200, {});
      }
      if (id === "devices") {
        if (method === "POST" && !sub) home.addWeb(await json(req));
        else if (method === "PATCH" && sub) home.setDevice(decodeURIComponent(sub), await json(req));
        else if (method === "DELETE" && sub) home.removeDevice(decodeURIComponent(sub));
        else if (method === "POST" && sub && what === "set") {
          const d = home.devices.find((x) => x.id === decodeURIComponent(sub));
          if (!d) return send(res, 404, { error: "I don't know that one" });
          const b = await json(req);
          await setDevice(d, { ...(typeof b.on === "boolean" ? { on: b.on } : { toggle: true }), ...(Number.isFinite(b.level) ? { level: Math.max(0, Math.min(100, Math.round(b.level))) } : {}) });
          return send(res, 200, {});
        } else return send(res, 404, { error: "not found" });
        return send(res, 200, await home.view());
      }
      if (id === "seen") {
        if (method === "DELETE") return home.forgetSightings(), send(res, 200, await home.view());
        if (method === "GET" && sub) {
          res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" });
          return res.end(home.sightingPicture(sub));
        }
        if (method === "POST" && sub) {
          // a watched camera: what the window's detector saw, and the picture
          const c = await home.cam(sub);
          if (!c) return send(res, 404, { error: "I don't know that camera" });
          const s = home.note(c.id, c.name, String(url.searchParams.get("what") ?? "").split(",").slice(0, 12), await readBody(req, 3_000_000), c.watch ?? []);
          return send(res, 200, { noted: !!s });
        }
      }
      if (id === "cams") {
        if (method === "POST" && !sub) return await home.addCam(await json(req)), send(res, 200, await home.view());
        if (method === "PATCH" && sub) return home.setCam(sub, await json(req)), send(res, 200, await home.view());
        if (method === "DELETE" && sub) return home.removeCam(sub), send(res, 200, await home.view());
        const c = sub ? await home.cam(sub) : undefined;
        if (!c) return send(res, 404, { error: "I don't know that camera" });
        if (method === "GET" && what === "still") {
          const pic = await home.cameras.still(c);
          res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff" });
          return res.end(pic);
        }
        if (method === "GET" && what === "live") {
          // pictures one after another; the window shows them as a moving one
          res.writeHead(200, { "content-type": "multipart/x-mixed-replace; boundary=ada", "cache-control": "no-store", "x-content-type-options": "nosniff" });
          let full = false;
          const stop = home.cameras.live(c, (j) => {
            // a slow window skips pictures rather than falling behind
            if (full || res.destroyed) return;
            full = !res.write(Buffer.concat([Buffer.from(`--ada\r\ncontent-type: image/jpeg\r\ncontent-length: ${j.length}\r\n\r\n`), j, Buffer.from("\r\n")]));
            if (full) res.once("drain", () => (full = false));
          });
          res.once("close", stop);
          return;
        }
      }
      return send(res, 404, { error: "not found" });
    }

    if (area === "home" && id === "check" && method === "POST") {
      const h = config.get().smartHome;
      if (!h.url || !h.token) return send(res, 200, { ok: false, detail: "Enter the address and the token, then save." });
      try {
        return send(res, 200, { ok: true, detail: await checkHome(h) });
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
    }

    if (area === "brief" && method === "GET") return send(res, 200, { text: await cortex.brief() });
    if (area === "news" && method === "GET") {
      const feeds = config.get().day.feeds;
      return send(res, 200, feeds.length ? await headlines(feeds, { topic: url.searchParams.get("topic")?.slice(0, 80) || undefined, n: 20 }) : { items: [], failed: 0 });
    }
    if (area === "habits" && method === "DELETE") return habits.clear(), send(res, 200, { ok: true });

    // a voice note from the phone, handed to the window that turns it into text
    if (area === "clip" && id) {
      const c = clips.get(id);
      if (!c) return send(res, 404, { error: "not found" });
      if (method === "GET") {
        res.writeHead(200, { "content-type": /^audio\/[\w.+-]+$/.test(c.mime) ? c.mime : "application/octet-stream", "cache-control": "no-store" });
        return res.end(c.audio);
      }
      if (method === "POST") {
        const b = await json(req);
        c.done(typeof b?.text === "string" ? { text: b.text.slice(0, 8000) } : { error: String(b?.error ?? "it couldn't be read").slice(0, 200) });
        return send(res, 200, { ok: true });
      }
    }

    if (area === "meetings") {
      if (method === "GET" && !id) return send(res, 200, { live: meetings.live && { id: meetings.live.id, started: meetings.live.started }, meetings: meetings.list() });
      if (method === "GET" && id) {
        const m = meetings.get(id);
        return m ? send(res, 200, m) : send(res, 404, { error: "not found" });
      }
      if (method === "POST" && id === "start") {
        const m = meetings.start(String((await json(req))?.title ?? ""));
        audit.record({ kind: "tool", actor: "user", name: "meeting notes", args: {}, result: "started", ok: true });
        return send(res, 200, { id: m.id, started: m.started });
      }
      if (method === "POST" && id && parts[2] === "lines") {
        const n = meetings.add(id, ((await json(req))?.lines as any[]) ?? []);
        return n < 0 ? send(res, 404, { error: "that meeting is over" }) : send(res, 200, { lines: n });
      }
      if (method === "POST" && id && parts[2] === "open") {
        const m = meetings.get(id);
        if (!m?.file || !existsSync(m.file)) return send(res, 404, { error: "the document has been moved or deleted; write it up again to make a new one" });
        await openWithSystem(m.file);
        return send(res, 200, { ok: true });
      }
      if (method === "POST" && id && parts[2] === "end") {
        const brain = cortex.brain();
        await brain.preflight().catch(() => {});
        const ask = async (system: string, user: string, maxTokens: number) => (brain.offline ? "" : await brain.complete([{ role: "system", content: system }, { role: "user", content: `From the meeting:\n\n<context>\n${user}\n</context>` }], { maxTokens, temperature: 0.2 }));
        const m = await meetings.end(id, ask);
        if (!m) return send(res, 200, { meeting: null });
        audit.record({ kind: "tool", actor: "user", name: "meeting notes", args: { title: m.title }, result: m.file, ok: true });
        const mine = (m.notes?.actions ?? []).filter((a) => /^(?:me|i)$/i.test(a.who));
        const todo = mine.map(followUp);
        const about = `The notes are ready: ${m.title}. They're in Documents, ADA Meetings.`;
        const all = (e: unknown) => broadcastAll(e);
        if (todo.length) cortex.offer(all as any, "ada", `${about} ${todo.length === 1 ? "One follow-up is yours" : `${todo.length} follow-ups are yours`}: shall I put ${todo.length === 1 ? "it" : "them"} on your to-do list?`, () => (lists.add(todo, undefined, "meeting"), "They're on your list."), () => "Okay, they're in the notes.");
        else broadcastAll({ type: "say", characterId: "ada", text: about });
        broadcastAll({ type: "changed", what: "meetings" });
        const { lines, ...rest } = m;
        return send(res, 200, { meeting: rest });
      }
      if (method === "DELETE" && id) return meetings.remove(id) ? send(res, 200, { ok: true }) : send(res, 404, { error: "not found" });
    }

    if (area === "weather" && method === "GET") {
      const city = config.get().home.city;
      if (!city) return send(res, 200, { city: "" });
      try {
        return send(res, 200, { city, weather: await weatherFor(city) });
      } catch (e) {
        return send(res, 200, { city, error: (e as Error).message });
      }
    }

    if (area === "usage" && method === "GET") {
      usage.log.limit = Math.max(0, Number(config.get().brain.dailyTokenLimit) || 0);
      return send(res, 200, usage.log.summary());
    }

    if (area === "audit" && method === "GET")
      return send(res, 200, audit.list({ limit: Math.min(500, Number(url.searchParams.get("limit")) || 200), q: url.searchParams.get("q") || undefined, kind: url.searchParams.get("kind") || undefined }));

    if (area === "transcripts" && method === "GET") {
      if (id === "search") return send(res, 200, archive.search(String(url.searchParams.get("q") ?? ""), 40));
      if (id && isSlug(id)) return send(res, 200, archive.read(id, Math.min(2000, Number(url.searchParams.get("limit")) || 300)));
      return send(res, 200, archive.sessions());
    }

    if (area === "inbox") {
      if (method === "GET") return send(res, 200, { unread: inbox.unread(), items: inbox.items });
      if (id === "done" && method === "DELETE") return send(res, 200, { removed: inbox.clearDone() });
      if (id && method === "PATCH") {
        const it = inbox.update(id, await json(req));
        return it ? send(res, 200, it) : send(res, 404, { error: "not found" });
      }
      if (id && method === "DELETE") return send(res, inbox.remove(id) ? 200 : 404, { ok: true });
      if (id === "refresh" && method === "POST") {
        // pull in what needs attention from mail and the calendar
        const cfg = config.get();
        let added = 0;
        const have = new Set(inbox.items.map((i) => i.title));
        const acc = cfg.hands.mail[0];
        if (acc) {
          try {
            for (const m of (await listMail(acc, { unreadOnly: true, limit: 8 })) as any[]) {
              const title = `Unread: ${m.subject ?? "(no subject)"} · ${m.from ?? ""}`.slice(0, 160);
              if (!have.has(title)) (inbox.add({ source: "mail", title, body: String(m.preview ?? m.snippet ?? "") }), added++);
            }
          } catch (e) {
            log.warn("inbox mail:", (e as Error).message);
          }
        }
        if (cfg.hands.calendars.length) {
          try {
            const r = await getEvents(cfg.hands.calendars, "today");
            for (const ev of r.events as any[]) {
              const title = `Today: ${ev.title ?? ev.summary ?? "event"} at ${new Date(ev.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
              if (!have.has(title)) (inbox.add({ source: "calendar", title, body: String(ev.location ?? "") }), added++);
            }
          } catch (e) {
            log.warn("inbox calendar:", (e as Error).message);
          }
        }
        return send(res, 200, { added, unread: inbox.unread() });
      }
    }

    if (area === "knowledge") {
      if (method === "GET" && !id) return send(res, 200, knowledge.list());
      if (id === "search" && method === "POST") {
        const b = await json(req);
        return send(res, 200, await knowledge.search(String(b.query ?? ""), 8, 0.05));
      }
      if (method === "POST" && !id) {
        const b = await json(req);
        if (typeof b.path === "string" && b.path) {
          // a file from one of the allowed folders
          let text: string;
          try {
            text = await readText(b.path, config.get().hands.folders, 2_000_000);
          } catch (e) {
            return send(res, 400, { error: (e as Error).message });
          }
          return send(res, 200, await knowledge.add({ title: String(b.title || b.path.split(/[\\/]/).pop()), text, source: b.path, kind: b.path.split(".").pop() }));
        }
        return send(res, 200, await knowledge.add({ title: String(b.title ?? ""), text: String(b.text ?? ""), source: String(b.source ?? "pasted"), kind: String(b.kind ?? "") }));
      }
      if (method === "DELETE" && id) return send(res, knowledge.remove(id) ? 200 : 404, { ok: true });
    }

    if (area === "automation") {
      const sub = parts[2];
      if (method === "GET" && !id)
        return send(res, 200, { status: automation.status(), tasks: automation.tasks.map((t) => ({ ...t, when: describeSchedule(t.schedule) })), loops: automation.loops });
      if (id === "tasks") {
        if (method === "POST" && !sub) {
          const t = automation.saveTask(await json(req));
          if (t) audit.record({ kind: "automation", actor: "user", name: "save task", args: { name: t.name, when: describeSchedule(t.schedule) }, ok: true });
          return t ? send(res, 200, t) : send(res, 400, { error: "a task needs a valid schedule and something to do" });
        }
        if (method === "DELETE" && sub) return send(res, automation.removeTask(sub) ? 200 : 404, { ok: true });
        if (method === "POST" && sub && parts[3] === "run") return send(res, 200, { result: await automation.runTaskNow(sub) });
      }
      if (id === "loops") {
        if (method === "POST" && !sub) {
          const b = await json(req);
          const goal = String(b.goal ?? "").trim();
          if (goal.length < 8) return send(res, 400, { error: "describe the goal" });
          return send(res, 200, automation.startLoop({ goal, characterId: String(b.characterId ?? "ada"), everyMinutes: Number(b.everyMinutes), maxRuns: Number(b.maxRuns) }));
        }
        if (method === "PATCH" && sub) {
          const l = automation.setLoop(sub, (await json(req)).status);
          return l ? send(res, 200, l) : send(res, 400, { error: "unknown loop or status" });
        }
        if (method === "DELETE" && sub) return send(res, automation.removeLoop(sub) ? 200 : 404, { ok: true });
      }
    }

    if (area === "skills") {
      const view = () => ({ categories: skillLibrary.categories(), skills: skillLibrary.list.map(({ path: _p, ...k }) => k) });
      const again = () => mind.ready && void skillLibrary.understand((t) => mind.of(t)).catch(() => {});
      if (method === "GET") return send(res, 200, view());
      if (method === "POST" && id === "reload") return skillLibrary.reload(), again(), send(res, 200, view());
      if (method === "POST" && !id) {
        const x = await json(req), one = skillLibrary.save({ name: x.name, title: String(x.title ?? ""), description: String(x.description ?? ""), category: x.category, triggers: Array.isArray(x.triggers) ? x.triggers.map(String) : String(x.triggers ?? "").split(/;\s*/).filter(Boolean), body: String(x.body ?? ""), source: x.source });
        again();
        return send(res, 200, { ...view(), saved: one.name });
      }
      if (method === "PUT" && id) return skillLibrary.toggle(id, (await json(req)).on !== false), again(), send(res, 200, view());
      if (method === "DELETE" && id) return send(res, skillLibrary.remove(id) ? 200 : 404, view());
    }

    if (area === "team") {
      const view = () => ({ agents: agents.list.map((a) => ({ ...a, used: agents.used(a.name) })), jobs: cortex.jobs });
      const again = () => mind.ready && void agents.understand((t) => mind.of(t)).catch(() => {});
      if (method === "GET" && !id) return send(res, 200, view());
      // the open collection of roles, looked through on this computer
      if (method === "GET" && id === "roles") {
        if (!roles || Date.now() - roles.at > 6 * 3_600_000) roles = { at: Date.now(), list: await openRoles() };
        const q = (url.searchParams.get("q") ?? "").toLowerCase().trim(), hit = q ? roles.list.filter((r) => q.split(/\s+/).every((w) => `${r.title} ${r.body}`.toLowerCase().includes(w))).sort((a, b) => Number(b.title.toLowerCase().includes(q)) - Number(a.title.toLowerCase().includes(q))) : roles.list;
        return send(res, 200, { total: roles.list.length, found: hit.length, offers: hit.slice(0, 60) });
      }
      if (method === "POST" && id === "job") {
        const goal = String((await json(req)).goal ?? "").trim();
        if (goal.length < 6) return send(res, 400, { error: "Say what the team should do." });
        const scene = characters.scenes[0], cast = (scene?.characters ?? []).map((c) => characters.get(c)).filter((c): c is NonNullable<typeof c> => !!c), me = characters.get("ada") ?? cast[0];
        const job = cortex.startTeam(goal, { me, emit: (e) => broadcastAll(e), sceneId: scene?.id, session: cortex.session(scene?.id ?? "solo"), cast });
        return send(res, 200, job);
      }
      if (method === "POST" && !id) {
        const x = await json(req);
        agents.save({ title: String(x.title ?? ""), description: String(x.description ?? ""), body: String(x.body ?? ""), category: x.category, tools: Array.isArray(x.tools) ? x.tools.map(String) : undefined, source: x.source });
        return again(), send(res, 200, view());
      }
      if (method === "PUT" && id) return agents.toggle(id, (await json(req)).on !== false), again(), send(res, 200, view());
      if (method === "DELETE" && id) return send(res, agents.remove(id) ? 200 : 404, view());
    }

    // skills and helpers from a link: first looked at, then kept
    if (area === "bring" && method === "POST") {
      const x = await json(req);
      if (id === "keep") {
        const kept: string[] = [];
        for (const f of (Array.isArray(x.offers) ? x.offers : []).slice(0, 60) as Offer[]) kept.push((f.kind === "agent" ? agents.save({ ...f, source: String(f.source || "elsewhere") }) : skillLibrary.save({ ...f, source: String(f.source || "elsewhere") })).title);
        if (mind.ready) void skillLibrary.understand((t) => mind.of(t)).then(() => agents.understand((t) => mind.of(t))).catch(() => {});
        return send(res, 200, { kept });
      }
      return send(res, 200, await fromGitHub(String(x.link ?? "")));
    }

    if (area === "mind") {
      if (method === "GET" && !id) return send(res, 200, mind.overview());
      if (method === "GET" && id === "search") return send(res, 200, await mind.search(url.searchParams.get("q") ?? "", 14, { from: url.searchParams.get("from") || undefined }));
      if (method === "GET" && id === "chats") return send(res, 200, mind.library.list(url.searchParams.get("from") ?? "ADA"));
      if (method === "GET" && id === "training") {
        res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "content-disposition": 'attachment; filename="ada-training.jsonl"', "cache-control": "no-store" });
        for (const line of mind.trainingFile()) if (!res.write(line)) await new Promise((ok) => res.once("drain", ok));
        return void res.end();
      }
      if (method === "PUT") return config.update({ mind: await json(req) } as any), syncMind(), send(res, 200, mind.overview());
      if (method === "POST" && id === "get") return syncMind(true), send(res, 200, mind.overview());
      if (method === "POST" && id === "import") {
        const got = mind.bring(url.searchParams.get("name") ?? "chat.txt", await readBody(req, 1_200_000_000));
        return send(res, 200, { ...mind.overview(), got });
      }
      if (method === "POST" && id === "sweep") return send(res, 200, { added: mind.sweep(), ...mind.overview() });
      if (method === "POST" && id === "study") {
        if (!mind.ready) return send(res, 409, { error: "Her language model isn't awake yet." });
        void mind.study(Math.min(900, Number((await json(req)).seconds) || 240)).then((r) => broadcastAll({ type: "changed", what: "mind", study: r })).catch((e) => log.warn("mind:", (e as Error).message));
        return send(res, 200, mind.overview());
      }
      if (method === "POST" && id === "stop") return mind.halt(), send(res, 200, mind.overview());
      if (method === "DELETE" && id === "source" && parts[2]) return mind.forget(decodeURIComponent(parts[2])), send(res, 200, mind.overview());
      if (method === "DELETE" && !id) return mind.wipe(), send(res, 200, mind.overview());
    }

    if (area === "checks") {
      if (method === "GET" && !id) return send(res, 200, { ...checks.overview(Number(url.searchParams.get("days")) || 7), brains: checks.overview(Number(url.searchParams.get("days")) || 7).brains, usable: [...config.get().brains].sort((a, b) => Number(b.id === cortex.brain().next()?.id) - Number(a.id === cortex.brain().next()?.id)).filter((b) => ConfigStore.usable(b) && b.kind !== "offline" && b.kind !== "browser").map((b) => ({ id: b.id, label: `${b.label} · ${b.model}` })) });
      if (method === "GET" && id === "traces") return send(res, 200, checks.traces({ bad: url.searchParams.get("bad") === "1", limit: 80 }));
      if (method === "PUT") return config.update({ checks: await json(req) } as any), send(res, 200, checks.overview());
      if (method === "POST" && id === "react") {
        const x = await json(req), t = checks.react(x.turnId, x.liked !== false);
        if (t?.reply) mind.react(x.liked !== false, t.reply);
        return send(res, 200, { ok: !!t });
      }
      if (method === "POST" && id === "practice") {
        const spec = config.get().brains.find((b) => b.id === String((parts[2] ?? "") || cortex.brain().next()?.id));
        if (!spec || spec.kind === "offline") return send(res, 409, { error: "Practice needs a brain connected." });
        if (checks.running) return send(res, 409, { error: "A practice is already running." });
        const small = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/.test(spec.baseUrl) && smallModel(spec.model), chain = new BrainChain(() => [spec], bridge), { system, tools } = cortex.practiceSetup(small);
        void checks.practise(`${spec.label} · ${spec.model}`, (m, g, on) => chain.stream(m, g as any, on), { system, tools, clean: (x) => stripExpressions(x) }).catch((e) => log.warn("practice:", (e as Error).message));
        return send(res, 200, checks.overview());
      }
      if (method === "POST" && id === "stop") return checks.stop(), send(res, 200, checks.overview());
      if (method === "DELETE") return checks.clear(), send(res, 200, checks.overview());
    }

    if (area === "mcp") {
      if (method === "GET") return send(res, 200, mcp.status());
      if (method === "POST" && id === "restart") {
        mcp.stopAll();
        await mcp.sync(config.get().platform.mcp);
        return send(res, 200, mcp.status());
      }
    }

    if (area === "terminal" && method === "POST") {
      const cfg = config.get().platform.shell;
      if (!cfg.enabled) return send(res, 403, { error: "The terminal is switched off. Turn it on in Settings, Platform." });
      const cmd = String((await json(req)).command ?? "");
      const v = screenCommand(cmd);
      if (!v.ok) {
        audit.record({ kind: "terminal", actor: "user", name: "screen", args: { command: cmd }, result: v.reason, ok: false });
        return send(res, 200, { ok: false, out: `Refused: ${v.reason}.` });
      }
      if (!existsSync(cfg.folder)) return send(res, 400, { error: `${cfg.folder} does not exist` });
      const r = await runShell(cmd, cfg.folder, cfg.timeoutSeconds * 1000);
      audit.record({ kind: "terminal", actor: "user", name: "run", args: { command: cmd }, result: r.out, ok: r.code === 0 });
      return send(res, 200, { ok: r.code === 0, code: r.code, out: r.out, timedOut: r.timedOut });
    }

    if (area === "snapshot" && method === "POST") {
      memory.flush();
      inbox.flush();
      knowledge.flush();
      automation.flush();
      const dest = snapshot(o.dataDir);
      audit.record({ kind: "system", actor: "user", name: "snapshot", result: dest, ok: true });
      return send(res, 200, { path: dest });
    }
    if (area === "state" && method === "GET") return send(res, 200, await state());

    if (area === "characters") {
      if (method === "GET") return send(res, 200, characters.all());
      if (method === "POST" || method === "PUT") {
        const body = await json(req);
        if (id && body.id && body.id !== id) return send(res, 400, { error: "id mismatch" });
        const saved = characters.save({ ...body, id: id ?? body.id });
        cortex.refresh();
        startLively();
        return send(res, 200, saved);
      }
      if (method === "DELETE" && id) {
        const r = characters.remove(id);
        for (const sc of characters.scenes.filter((s) => s.characters.includes(id) && !characters.get(id))) characters.removeScene(sc.id);
        return send(res, r === "missing" ? 404 : 200, { result: r, state: await state() });
      }
    }

    if (area === "scenes") {
      if (method === "POST") {
        const s = characters.saveScene(await json(req));
        return s ? send(res, 200, s) : send(res, 400, { error: "a scene needs at least one known character" });
      }
      if (method === "DELETE" && id) return send(res, 200, { removed: characters.removeScene(id) });
    }

    if (area === "session" && id && isSlug(id)) {
      if (method === "GET") return send(res, 200, cortex.session(id));
      if (method === "DELETE") {
        cortex.clearSession(id);
        return send(res, 200, { ok: true });
      }
    }

    if (area === "memory") {
      if (id === "export" && method === "GET") {
        res.writeHead(200, { "content-type": "application/json", "content-disposition": 'attachment; filename="ada-memory.json"' });
        return res.end(JSON.stringify(memory.export(), null, 2));
      }
      if (id === "import" && method === "POST") return send(res, 200, { imported: await memory.import(await json(req)) });
      if (id === "search" && method === "POST") {
        const b = await json(req);
        const scopes = Array.isArray(b.scopes) ? b.scopes.filter((s: unknown) => typeof s === "string") : ["shared"];
        const found = await memory.recall(String(b.query ?? ""), { scopes, k: 10, touch: false });
        return send(res, 200, found.map(({ embedding, ...m }) => m));
      }
      if (!id && method === "GET") {
        const items = memory
          .list({ scope: url.searchParams.get("scope") || undefined, q: url.searchParams.get("q") || undefined, kind: url.searchParams.get("kind") || undefined })
          .map(({ embedding, ...m }) => m);
        return send(res, 200, items);
      }
      if (!id && method === "POST") {
        const b = await json(req);
        if (typeof b.text !== "string" || !b.text.trim()) return send(res, 400, { error: "text required" });
        const scope = typeof b.scope === "string" && /^(shared|character:[a-z0-9-]+)$/.test(b.scope) ? b.scope : "shared";
        const { item } = await memory.add({ text: b.text, scope, kind: b.kind === "pinned" ? "pinned" : "fact", importance: Number(b.importance) || 6, source: "user" });
        const { embedding, ...m } = item;
        return send(res, 200, m);
      }
      if (!id && method === "DELETE") return send(res, 200, { removed: memory.clear(url.searchParams.get("scope") || undefined) });
      if (id && method === "PATCH") {
        const m = await memory.update(id, await json(req));
        if (!m) return send(res, 404, { error: "not found" });
        const { embedding, ...rest } = m;
        return send(res, 200, rest);
      }
      if (id && method === "DELETE") return send(res, memory.remove(id) ? 200 : 404, { ok: true });
    }

    if (area === "config") {
      if (method === "GET") return send(res, 200, config.redacted());
      if (method === "PUT") {
        config.update(await json(req));
        cortex.refresh();
        // switched off, or on, or setup has just said what will be fetched
        if (earsWanted() ? ears.status.state === "off" || (ears.status.state === "missing" && earsBySelf()) : ears.status.state !== "off") startEars(earsBySelf());
        syncPlatform();
        syncMind();
        if (!config.get().platform.automation) automation.stop();
        return send(res, 200, { config: config.redacted(), brain: cortex.brain().label });
      }
    }

    if (area === "brains" && id === "test" && method === "POST") {
      const b = await json(req);
      const spec = config.get().brains.find((x) => x.id === b.id);
      if (!spec) return send(res, 404, { error: "unknown brain" });
      if (spec.kind === "offline") return send(res, 200, { ok: true, detail: "always available" });
      if (spec.kind === "browser") return send(res, 200, { ok: bridge.status().loaded, detail: bridge.status().loaded ? `loaded: ${bridge.status().model}` : "not loaded in any window" });
      const started = Date.now();
      try {
        const url = spec.kind === "anthropic" ? "https://api.anthropic.com/v1/models" : spec.baseUrl.replace(/\/+$/, "") + "/models";
        const headers: Record<string, string> = spec.kind === "anthropic" ? { "x-api-key": spec.apiKey, "anthropic-version": "2023-06-01" } : spec.apiKey ? { authorization: `Bearer ${spec.apiKey}` } : {};
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
        const j: any = await r.json().catch(() => ({}));
        const models = (j.data ?? j.models ?? []).map((m: any) => m.id ?? m.name).filter(Boolean).slice(0, 50);
        return send(res, 200, { ok: r.ok, detail: r.ok ? `answered in ${Date.now() - started} ms` : `HTTP ${r.status}`, models });
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
    }

    if (area === "hands" && id === "apps" && method === "GET") {
      return send(res, 200, { platform: process.platform, apps: await installedApps(url.searchParams.get("refresh") === "1") });
    }

    // the names of the browser profiles, for choosing the usual one
    if (area === "hands" && id === "profiles" && method === "GET") return send(res, 200, { profiles: browserProfiles().map(({ browser, dir, name, email }) => ({ browser, dir, name, email })) });

    if (area === "hands" && id === "launch" && method === "POST") {
      const b = await json(req);
      const apps = config.get().hands.apps;
      const cmd = typeof b.command === "string" ? b.command : apps[String(b.name ?? "").toLowerCase()];
      if (!cmd) return send(res, 404, { error: "unknown app" });
      // Only launch things that are in the allowlist or the discovered app list.
      const known = Object.values(apps).includes(cmd) || (await installedApps()).some((a) => a.command === cmd);
      if (!known) return send(res, 403, { error: "not an installed or allowed app" });
      try {
        await launchApp(cmd);
        return send(res, 200, { ok: true });
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
    }

    if (area === "commands" && id === "test" && method === "POST") {
      const b = await json(req);
      const m = matchCommand(String(b.text ?? ""), config.get().commands);
      return send(res, 200, m ? { matched: true, id: m.command.id, phrase: m.phrase, slots: m.slots } : { matched: false });
    }

    if (area === "hands" && id === "test" && method === "POST") {
      const b = await json(req);
      const cfg = config.get();
      try {
        if (b.kind === "calendar") {
          const r = await getEvents(cfg.hands.calendars, "week");
          return send(res, 200, { ok: !r.errors.length, detail: r.errors.length ? r.errors.join("; ") : `${r.events.length} events in the next 7 days` });
        }
        if (b.kind === "mail") {
          const acc = cfg.hands.mail.find((m) => m.id === b.id) ?? cfg.hands.mail[0];
          if (!acc) return send(res, 200, { ok: false, detail: "no account" });
          const r = await listMail(acc, { unreadOnly: true, limit: 3 });
          return send(res, 200, { ok: true, detail: `connected · ${r.length ? `${r.length}+ unread` : "no unread mail"}` });
        }
      } catch (e) {
        return send(res, 200, { ok: false, detail: (e as Error).message });
      }
      return send(res, 400, { error: "unknown test" });
    }

    if (area === "tts" && method === "POST") {
      const b = await json(req);
      const c = characters.get(String(b.characterId));
      if (!c) return send(res, 404, { error: "unknown character" });
      const { audio, type } = await synthesize(config.get(), c, String(b.text ?? ""));
      res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
      return res.end(Buffer.from(audio));
    }

    if (area === "stt" && method === "POST") {
      const mime = String(req.headers["content-type"] ?? "audio/webm");
      if (!mime.startsWith("audio/")) return send(res, 415, { error: "expected audio" });
      const c = config.get();
      const names = sttHints();
      const raw = await transcribe(c, await readBody(req, 15_000_000), mime, { hints: promptFrom(names), language: langInfo(c.voice.language).whisper });
      return send(res, 200, { text: fixWords(fixFilenames(raw, names), c.voice.words) });
    }

    if (area === "world") {
      if (method === "GET" && !id) {
        const { items, missing } = await world.events();
        return send(res, 200, { events: items, missing, watched: world.watched, home: config.get().home.city });
      }
      if (method === "GET" && id === "news") return send(res, 200, { stories: await storiesByPlace() });
      if (method === "GET" && id === "station") return send(res, 200, { path: await world.path() });
      if (method === "GET" && id === "camera" && parts[2]) {
        const pic = await cameraPicture(parts[2]);
        res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store", "x-content-type-options": "nosniff", ...(pic.modified ? { "x-taken": String(pic.modified) } : {}) });
        return res.end(Buffer.from(pic.bytes));
      }
      if (method === "DELETE" && id === "watch" && parts[2]) return world.unwatch(parts[2]), send(res, 200, { watched: world.watched });
    }

    if (area === "lively") {
      if (method === "GET") return send(res, 200, { ...lively.status, size: LIVELY_SIZE, installed: lively.installed });
      if (method === "POST" && id === "say") {
        const b = await json(req);
        if (!lively.ready) return send(res, 409, { error: "the living voice isn't ready yet" });
        // she was interrupted: nobody waits for the rest
        const gone = new AbortController();
        res.once("close", () => !res.writableEnded && gone.abort());
        const { pcm, ms } = await lively.say(String(b.text ?? ""), String(b.voice ?? ""), gone.signal);
        if (gone.signal.aborted) return;
        res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-ms": String(ms) });
        return res.end(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
      }
      if (method === "POST" && id === "get") return startLively(true), send(res, 200, lively.status);
      if (method === "POST" && id === "cancel") return lively.cancel(), send(res, 200, lively.status);
      if (method === "DELETE") return lively.remove(), send(res, 200, lively.status);
    }

    if (area === "ears") {
      if (method === "GET") return send(res, 200, { ...ears.status, size: EARS_SIZE, installed: ears.installed, wanted: config.get().voice.ears });
      if (method === "POST" && id === "hear") {
        // one clip, 16 kHz, 16-bit: the microphone button, a meeting, a voice note
        if (!ears.ready) return send(res, 409, { error: "her better ears aren't ready yet" });
        const buf = await readBody(req, 4_000_000);
        const r = await ears.hear(floats(buf), spokenNames());
        return send(res, 200, r);
      }
      if (method === "POST" && id === "get") {
        config.update({ voice: { ears: true } as any });
        startEars(true);
        return send(res, 200, ears.status);
      }
      if (method === "POST" && id === "cancel") return ears.cancel(), send(res, 200, ears.status);
      if (method === "DELETE") {
        ears.remove();
        config.update({ voice: { ears: false } as any });
        return send(res, 200, ears.status);
      }
    }

    return send(res, 404, { error: "not found" });
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL) {
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    // the desktop app carries the model runtime once: the copy the web build made for itself is the one in /ort
    if (/^\/assets\/ort-wasm[\w.-]*\.wasm$/.test(p) && !existsSync(join(webDir, p))) p = `/ort/${p.slice(8).replace(/-[\w-]{8}\.wasm$/, ".wasm")}`;
    const file = normalize(join(webDir, p));
    const safe = file.startsWith(resolve(webDir) + sep);
    const exists = safe && existsSync(file) && statSync(file).isFile();
    // models and the model runtime are real files or nothing: never the app page in their place
    if (!exists && /^\/(models|ort|vision)\//.test(p)) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("not shipped with this build");
    }
    // a recognition model of the person's own, fetched into ADA's data folder
    if (p.startsWith("/own-models/")) {
      const f = eyes.modelFile(p.slice(12));
      res.writeHead(f ? 200 : 404, { "content-type": MIME[extname(p)] ?? "application/octet-stream", ...(f ? { "content-length": statSync(f).size } : {}), "cache-control": "no-cache", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin" });
      return f && req.method !== "HEAD" ? void createReadStream(f).pipe(res) : void res.end();
    }
    const target = exists ? file : join(webDir, "index.html");
    if (!existsSync(target)) {
      res.writeHead(503, { "content-type": "text/plain" });
      return res.end("The web app is not built yet. Run: npm run build");
    }
    const ext = extname(target);
    const size = statSync(target).size;
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-length": size,
      "cache-control": target.includes(`${join("web", "assets")}`) || /^\/(models|ort|vision)\//.test(p) ? "public, max-age=31536000, immutable" : "no-cache",
      // cross-origin isolation lets the speech models use several CPU threads
      "cross-origin-opener-policy": "same-origin",
      "cross-origin-embedder-policy": "credentialless",
      "cross-origin-resource-policy": "same-origin",
    });
    if (req.method === "HEAD") return res.end();
    // big files (the speech models) stream instead of loading whole into memory
    if (size > 2_000_000) return void createReadStream(target).pipe(res);
    res.end(readFileSync(target));
  }


  const server = createServer(async (req, res) => {
    res.setHeader("content-security-policy", CSP);
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("permissions-policy", "camera=(self), microphone=(self), geolocation=()");
    res.setHeader("cross-origin-opener-policy", "same-origin");
    const url = parseTarget(req);
    if (!url) return send(res, 400, { error: "bad request" });
    if (!hostOk(req)) return send(res, 421, { error: "Open ADA at http://localhost, or start it with --token to use another name." });
    try {
      if (o.token && url.searchParams.get("token") && tokenOk(req)) {
        res.writeHead(302, {
          "set-cookie": `ada_token=${encodeURIComponent(o.token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
          // the token leaves the address; the page asked for stays (only ADA's own two)
          location: url.pathname === "/buddy.html" ? "/buddy.html" : "/",
        });
        return res.end();
      }
      if (url.pathname.startsWith("/api/")) {
        if (!tokenOk(req)) return send(res, 401, { error: "access token required" });
        if (req.method !== "GET" && !originOk(req)) return send(res, 403, { error: "cross-site request blocked" });
        return await api(req, res, url);
      }
      if (!tokenOk(req)) {
        res.writeHead(401, { "content-type": "text/plain; charset=utf-8" });
        return res.end("ADA is locked. Open the link with ?token=… printed in the terminal.");
      }
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method not allowed" });
      return serveStatic(req, res, url);
    } catch (err) {
      const e = err as Error & { status?: number };
      log.warn(`${req.method} ${url.pathname}: ${e.message}`);
      if (!res.headersSent) send(res, e.status ?? 500, { error: e.message });
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  server.on("upgrade", (req, socket, head) => {
    if (parseTarget(req)?.pathname !== "/ws" || !hostOk(req) || !tokenOk(req) || !originOk(req)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  wss.on("connection", (ws: WebSocket) => {
    const meta = { sceneId: characters.scenes[0]?.id ?? "solo" };
    sockets.set(ws, meta);
    // a window that opens mid-setup sees where it is
    if (setupStatus.state !== "idle" && setupStatus.state !== "off") ws.send(JSON.stringify({ type: "setup", ...setupStatus }));
    ws.send(JSON.stringify({ type: "ears", ...ears.status, size: EARS_SIZE }));
    ws.send(JSON.stringify({ type: "lively", ...lively.status, size: LIVELY_SIZE, installed: lively.installed }));
    ws.send(JSON.stringify({ type: "mind", ...mind.status, size: MIND_SIZE }));
    // this window's microphone, while it is open: its sound comes as binary frames and never leaves the computer
    let mic: ReturnType<Ears["listen"]> | null = null;
    const closeMic = () => (mic?.close(), (mic = null));
    ws.on("message", (raw, binary) => {
      if (binary) return void mic?.push(floats(raw as Buffer));
      let m: any;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      // no field here may be an object: turning a crafted one into text throws, and would end the server
      if (!m || typeof m !== "object" || (m.who !== undefined && typeof m.who !== "string")) return;
      if (typeof m?.sceneId === "string" && isSlug(m.sceneId)) meta.sceneId = m.sceneId;
      const emit = broadcast(meta.sceneId);
      switch (m?.type) {
        case "join":
          break;
        case "say":
          // one word about their face, only when they chose to share it (Camera › Tell her brain)
          cortex.onFace = EXPRESSIONS.includes(m.seen as Expression) && m.seen !== "neutral" ? (m.seen as Expression) : undefined;
          cortex.faceToFace = m.meet === true;
          cortex.camera = m.camera === "hand" || m.camera === "on" ? m.camera : "off";
          // the talk in the room just before (only when "join the conversation" is on): a few short lines, never kept
          cortex.room = config.get().voice.room && Array.isArray(m.room) ? m.room.filter((x: unknown) => typeof x === "string" && x.trim()).map((x: string) => x.trim().slice(0, 240)).slice(-24) : [];
          if (typeof m.text === "string") void cortex.handle(meta.sceneId, m.text, emit, typeof m.target === "string" ? m.target : undefined);
          break;
        case "touch":
          // a pat, a stroke, a poke: she may speak of it, for a few minutes; it is kept nowhere
          if (typeof m.what === "string") cortex.touches = [...cortex.touches.filter((x) => Date.now() - x.at < 180_000), { what: m.what.slice(0, 12), at: Date.now() }].slice(-30);
          break;
        case "outfit":
          if (typeof m.ada === "string") cortex.outfits.ada = m.ada.slice(0, 20);
          if (typeof m.mint === "string") cortex.outfits.mint = m.mint.slice(0, 20);
          break;
        case "greet":
          if (typeof m.characterId === "string") void cortex.greet(meta.sceneId, m.characterId, emit);
          break;
        case "mic":
          if (m.on === true) {
            closeMic();
            mic = ears.listen((h) => ws.readyState === 1 && ws.send(JSON.stringify({ ...h, type: "heard", what: h.type })), spokenNames(), m.slow === true);
          } else if (m.on === false) closeMic();
          else if (m.reset === true) mic?.reset(Number.isFinite(m.clock) ? m.clock : undefined);
          else if (typeof m.slow === "boolean") mic?.tune(spokenNames(), m.slow);
          break;
        case "interrupt":
          cortex.interrupt(meta.sceneId);
          break;
        case "care-stop":
          cortex.careStop(m.all === true);
          break;
        case "stop-all":
          cortex.stopAll("Stopped.");
          break;
        case "approve":
          // the card's buttons are a click; anything else is weighed against the approval's level
          if (typeof m.id === "string") {
            if (m.source === "button" || m.source === "voice") cortex.answerApproval(m.id, { kind: m.ok === true ? "yes" : "no" }, m.source);
            else cortex.resolveApproval(m.id, m.ok === true, m.always === true);
          }
          break;
        case "remote":
          // a headset or media-key gesture that ADA's window passed on
          if (m.action === "allow" || m.action === "deny") cortex.remoteAnswer(meta.sceneId, m.action === "allow", emit);
          break;
        case "duck":
          setDuck(String(m.who ?? "window").slice(0, 20), m.on === true);
          break;
        case "webllm":
          bridge.register(ws, typeof m.model === "string" ? m.model.slice(0, 120) : null);
          broadcastAll({ type: "browser-model", ...bridge.status() });
          break;
        case "gen-delta":
        case "gen-done":
        case "gen-error":
          bridge.handle(m);
          break;
      }
    });
    ws.on("close", () => {
      sockets.delete(ws);
      closeMic();
      bridge.drop(ws);
    });
  });

  /* ---------------- the local brain sets itself up (desktop app) ---------------- */
  let setupStatus: SetupStatus = { state: "idle", text: "" };
  async function setUpLocalBrain(force = false) {
    const c = config.get();
    const spec = c.brains.find((b) => b.id === "ollama");
    if (!spec || !spec.enabled || (!force && !c.brain.autoSetup) || process.env.ADA_SMOKE) return;
    // the Microsoft Store edition downloads Ollama only once the setup's Brain step has said so
    if (!force && process.env.ADA_STORE === "1" && !c.setupDone) return;
    const st = await ensureLocalBrain({
      baseUrl: spec.baseUrl,
      model: spec.model,
      install: true,
      onStatus: (x) => {
        setupStatus = x;
        broadcastAll({ type: "setup", ...x });
      },
    });
    if (st.state !== "ready") return;
    if (st.model && st.model !== spec.model) {
      // use the model that was set up (masked keys mean "unchanged", so no key is written to disk)
      const brains = ((config.redacted() as any).brains as any[]).map((b) => (b.id === "ollama" ? { ...b, model: st.model } : b));
      config.update({ brains });
    }
    // forget that the local brain was unreachable a moment ago
    cortex.refresh();
    broadcastAll({ type: "brain-ready", model: st.model });
    cortex.localBase = (st.base ?? "").replace(/-instruct.*$/, "");
    // and the stronger one for tasks, while she is already answering with the quick one
    if (config.get().brain.tasks !== false) {
      cortex.taskModel = (await ensureTaskBrain({ baseUrl: spec.baseUrl, onStatus: (x) => broadcastAll({ type: "setup", ...x }) })) ?? "";
      if (cortex.taskModel) log.info("tasks go to the stronger local brain");
    }
  }
  // her better ears: the desktop app gets them by itself (the Store edition once setup has said so); anywhere else, on a click
  // (the tests say ADA_NO_DOWNLOADS: nothing of 670 MB is fetched behind their back)
  const earsBySelf = () => !!o.desktop && !process.env.ADA_NO_DOWNLOADS && (process.env.ADA_STORE !== "1" || config.get().setupDone);
  setTimeout(() => startEars(earsBySelf()), o.desktop ? 1200 : 0).unref?.();
  setTimeout(() => startLively(), o.desktop ? 1800 : 0).unref?.();
  if (o.desktop) setTimeout(() => void setUpLocalBrain().catch((e) => log.warn("local brain setup failed", e.message)), 2500);

  /* ---------------- troubleshoot: checks, repairs, and healing by itself ---------------- */
  const healthDeps = () => ({
    brains: () => config.get().brains.map((b) => ({ id: b.id, kind: b.kind, label: b.label, enabled: b.enabled, baseUrl: b.baseUrl, model: b.model, usable: ConfigStore.usable(b) })),
    brainNow: () => ({ label: cortex.brain().label, offline: cortex.brain().offline }),
    webDir,
    desktop: !!o.desktop,
    ps: process.platform === "win32" && o.desktop ? { alive: psHost.alive, broken: psHost.broken, started: psHost.started, served: psHost.served, ping: psPing } : undefined,
    screen: o.desktop && config.get().hands.enabled ? async () => { const t = performance.now(); await screenContext(0); return Math.round(performance.now() - t); } : undefined,
    mailAccounts: () => config.get().hands.mail.length,
    setup: () => setupStatus,
    logFile: process.env.ADA_LOG_FILE,
  });
  const repairs: Record<string, { label: string; run: () => Promise<void> }> = {
    "ps-restart": { label: "restarted the screen helper", run: async () => psRestart() },
    "brain-restart": { label: "restarted the brain", run: async () => { cortex.refresh(); await setUpLocalBrain(true).catch(() => {}); cortex.refresh(); } },
    "brain-setup": { label: "set up the local brain", run: async () => { await setUpLocalBrain(true).catch(() => {}); } },
    unstick: { label: "cleared a stuck task", run: async () => { cortex.stopAll("Reset."); beginRun(); } },
  };
  /** Check, fix everything fixable, check again. */
  async function healAll(): Promise<{ checks: Check[]; fixed: string[]; say: string }> {
    let checks = await runChecks(healthDeps());
    const fixed: string[] = [];
    const todo = [...new Set(checks.filter((c) => c.state === "fail" && c.fix).map((c) => c.fix!.id))];
    for (const id of todo) {
      const r = repairs[id];
      if (!r) continue;
      try {
        await r.run();
        fixed.push(r.label);
      } catch (e) {
        log.warn(`repair ${id} failed: ${(e as Error).message}`);
      }
    }
    if (fixed.length) checks = await runChecks(healthDeps());
    return { checks, fixed, say: healthSummary(checks, fixed) };
  }
  cortex.troubleshoot = async () => (await healAll()).say;
  // every few minutes, quietly: if the brain or the screen helper has fallen over, bring it back
  if (o.desktop) {
    const watch = setInterval(async () => {
      try {
        if (process.platform === "win32" && psHost.broken > 0) (psRestart(), log.info("healed: screen helper restarted"));
        if (cortex.brain().offline && config.get().brains.some((b) => b.id === "ollama" && b.enabled)) {
          cortex.refresh();
          await setUpLocalBrain(true).catch(() => {});
          log.info("healed: local brain restarted");
        }
      } catch {
        /* the watchdog never takes ADA down */
      }
    }, 3 * 60_000);
    watch.unref?.();
  }

  server.listen(o.port, o.host, () => {
    const shown = isLoopback(o.host) ? "localhost" : o.host;
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : o.port;
    const link = `http://${shown}:${port}/${o.token ? `?token=${o.token}` : ""}`;
    log.info(`ADA is awake at ${link}`);
    // so `ada mcp` (and other local tools) can find this ADA: only readable by you
    try {
      writeFileSync(join(o.dataDir, "endpoint.json"), JSON.stringify({ url: `http://127.0.0.1:${port}`, token: o.token ?? "", pid: process.pid }), { mode: 0o600 });
    } catch {
      /* not fatal */
    }
    log.info(`brain chain starts with: ${cortex.brain().label} · memories: ${memory.items.length} · characters: ${characters.all().length}`);
  });

  const shutdown = () => {
    closing = true;
    ears.stop();
    lively.stop();
    clearInterval(mindClock);
    mind.flush();
    mind.stop();
    void ducker.restore().catch(() => {});
    cortex.agentJobs.stopAll();
    phone.stop();
    discord.stop();
    timeline.stop();
    watcher.stop();
    clearInterval(morning);
    clearInterval(careClock);
    clearInterval(worldClock);
    breaks.stop();
    for (const f of [breaks, lists, habits, birthdays, discord, timeline, watcher, dayState, companion.journal, world, home, skillLibrary, agents, checks]) f.flush();
    memory.flush();
    usage.log.flush();
    inbox.flush();
    knowledge.flush();
    automation.flush();
    automation.stop();
    mcp.stopAll();
    server.close();
  };
  return { server, cortex, memory, characters, config, bridge, audit, archive, knowledge, inbox, automation, mcp, lists, timeline, watcher, phone, habits, birthdays, breaks, discord, companion, world, home, meetings, mind, checks, agents, skillLibrary, shutdown, get url() {
    const addr = server.address();
    return typeof addr === "object" && addr ? `http://127.0.0.1:${addr.port}` : "";
  } };
}

// for the desktop app: the headset remote's gesture logic and the media keys it passes on
export { PressCounter, actionFor, passThroughKey } from "./hands/remote.js";
export { media as sendMediaKey } from "./hands/desktop.js";
export { handsCheck, focusWindow as focusWindowFor } from "./hands/desktop.js";
export { Pointer } from "./hands/pointer.js";
export { swipeKeys } from "./hand.js";
