import { DEFAULT_BREAKS, normBreaks, type BreakSettings } from "./platform/breaks.js";
import { homedir } from "node:os";
import { join } from "node:path";
import type { McpServerSpec } from "./platform/mcp.js";
import { DEFAULT_PILOT, type Pilot } from "./hands/desktop.js";
import { readJson, writeJsonAtomic } from "./util/json-store.js";
import { DEFAULT_REMOTE, normRemote, type RemoteSettings } from "./hands/remote.js";
import { DEFAULT_DUCK, normDuck, type DuckSettings } from "./hands/duck.js";
import { DEFAULT_AGENTS, normAgents, type AgentsSettings } from "./hands/agents.js";
import { isLang, type Lang } from "./voice/i18n.js";
import { BRIEF_PARTS, type BriefPart } from "./cortex/briefing.js";
import { DEFAULT_FEEDS } from "./hands/news.js";
import type { HomeSettings } from "./hands/home.js";
import { DEFAULT_PHONE, type PhoneSettings } from "./platform/phone.js";
import { DEFAULT_TIMELINE, type TimelineSettings } from "./platform/timeline.js";
import { normWords, type Word } from "./voice/words.js";
import { DEFAULT_DISCORD, normDiscord, type DiscordSettings } from "./discord/rules.js";
import { CARE_DEFAULTS, type CareConfig } from "./ollie/index.js";
import { COUNTRIES } from "./ollie/helplines.js";

/** The everyday things: the briefing, the news, the day timeline, noticing habits. */
export interface DaySettings {
  /** say the briefing by herself the first time you're at the computer in the morning */
  autoBrief: boolean;
  parts: BriefPart[];
  /** news feeds (RSS or Atom) */
  feeds: string[];
  timeline: TimelineSettings;
  /** offer to do by herself what you ask for at the same time every day */
  habits: boolean;
  /** water, breaks, eyes, meals and bedtime */
  breaks: BreakSettings;
}
export const DEFAULT_DAY: DaySettings = { autoBrief: false, parts: [...BRIEF_PARTS], feeds: [...DEFAULT_FEEDS], timeline: { ...DEFAULT_TIMELINE }, habits: true, breaks: DEFAULT_BREAKS };

function normDay(x: any): DaySettings {
  const feeds = Array.isArray(x?.feeds) ? x.feeds.filter((f: unknown) => typeof f === "string" && /^https?:\/\/\S+$/.test(f.trim())).map((f: string) => f.trim().slice(0, 400)).slice(0, 12) : [...DEFAULT_FEEDS];
  const t = x?.timeline ?? {};
  return {
    autoBrief: x?.autoBrief === true,
    parts: Array.isArray(x?.parts) ? BRIEF_PARTS.filter((p) => x.parts.includes(p)) : [...BRIEF_PARTS],
    feeds,
    timeline: { on: t.on === true, days: Math.max(1, Math.min(90, Math.round(Number(t.days)) || DEFAULT_TIMELINE.days)), hide: Array.isArray(t.hide) ? t.hide.filter((h: unknown) => typeof h === "string" && h.trim()).map((h: string) => h.trim().slice(0, 60)).slice(0, 60) : [] },
    habits: x?.habits !== false,
    breaks: normBreaks(x?.breaks),
  };
}
function normCare(x: any): CareConfig {
  const time = typeof x?.checkIn?.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.checkIn.time) ? x.checkIn.time : CARE_DEFAULTS.checkIn.time;
  const country = typeof x?.country === "string" ? x.country.trim().toUpperCase() : "";
  return { on: x?.on !== false, country: COUNTRIES[country] ? country : "", young: x?.young === true, followUps: x?.followUps !== false, checkIn: { on: x?.checkIn?.on === true, time } };
}
function normPhone(x: any): PhoneSettings {
  const token = typeof x?.token === "string" ? x.token.trim().slice(0, 120) : "";
  return { on: x?.on === true, token, owner: Number.isSafeInteger(x?.owner) && x.owner > 0 ? x.owner : 0, ownerName: typeof x?.ownerName === "string" ? x.ownerName.slice(0, 40) : "", notify: x?.notify === "always" || x?.notify === "off" ? x.notify : "away" };
}
function normHome(x: any): HomeSettings {
  return { url: typeof x?.url === "string" && /^https?:\/\/\S+$/.test(x.url.trim()) ? x.url.trim().replace(/\/+$/, "").slice(0, 200) : "", token: typeof x?.token === "string" ? x.token.trim().slice(0, 400) : "" };
}

/** How ADA listens and speaks when you're not looking at the screen. */
export interface VoiceSettings {
  /** The language ADA listens in, replies in and says her own lines in. */
  language: Lang;
  /** Read out only the first few sentences; code, tables and long lists stay on screen. */
  short: boolean;
  /** A click when you press, a rising tone when ADA starts listening, a falling one when she stops. */
  cues: boolean;
  /** Lower other apps' sound while ADA listens or speaks. */
  duck: DuckSettings;
  /** Give the transcriber nearby file names, and fix spoken file names afterwards. */
  filenameHints: boolean;
  /** Headphone and keyboard media keys as a remote. */
  remote: RemoteSettings;
  /** Start the conversation fresh after this many hours of silence (0 = never). */
  freshAfterHours: number;
  /** The small walking ADA on the desktop. */
  /** ADA on the desktop: on, her size (0.6 to 1.8), how much she walks (0 to 2), her cat, or your own sprite pack */
  buddy: { enabled: boolean; /** ADA with her cat or Mint with her corgi: one of them at a time */ who: "ada" | "mint"; /** Mint's own beanbag: colour and place */ bag2: string; bag2At: number; pack: string; pet: "cat" | "none"; size: number; roam: number; met: boolean; /** her beanbag: its colour, or none, and where it stands (0 left corner, 1 right corner) */ bag: string; bagAt: number };
  /** How far away ADA listens for you: "near" (at the desk) or "room" (from across the room, quieter speech counts). */
  range: "near" | "room";
  /** How loud ADA speaks, 50 to 200 (percent). */
  loudness: number;
  /** Keep the computer from sleeping while hands-free listening is on. */
  keepAwake: boolean;
  /** Names and words she mishears: what she hears, and how to write it. */
  words: Word[];
  /** Take the "um"s out of dictation. */
  tidy: boolean;
  /** The better recogniser, on this computer: about 670 MB, once. Off: the one that comes with ADA. */
  ears: boolean;
  /** Join the talk in the room: the last two minutes of nearby speech, kept in memory only, go along with a request to her. Off unless switched on. */
  room: boolean;
}

export const DEFAULT_VOICE: VoiceSettings = {
  language: "en",
  short: true,
  cues: true,
  duck: { ...DEFAULT_DUCK },
  filenameHints: true,
  remote: JSON.parse(JSON.stringify(DEFAULT_REMOTE)),
  freshAfterHours: 12,
  buddy: { enabled: false, who: "ada", bag2: "teal", bag2At: 0, pack: "", pet: "cat", size: 1, roam: 2, met: false, bag: "violet", bagAt: 1 },
  range: "near",
  loudness: 100,
  keepAwake: true,
  words: [],
  tidy: true,
  ears: true,
  room: false,
};

export function normVoice(x: any): VoiceSettings {
  const h = Number(x?.freshAfterHours);
  return {
    language: isLang(x?.language) ? x.language : "en",
    short: x?.short !== false,
    cues: x?.cues !== false,
    duck: normDuck(x?.duck),
    filenameHints: x?.filenameHints !== false,
    remote: normRemote(x?.remote),
    freshAfterHours: Number.isFinite(h) ? Math.max(0, Math.min(168, Math.round(h))) : DEFAULT_VOICE.freshAfterHours,
    range: x?.range === "room" ? "room" : "near",
    loudness: Number.isFinite(Number(x?.loudness)) ? Math.max(50, Math.min(200, Math.round(Number(x.loudness)))) : 100,
    keepAwake: x?.keepAwake !== false,
    words: normWords(x?.words),
    tidy: x?.tidy !== false,
    ears: x?.ears !== false,
    room: x?.room === true,
    buddy: { who: x?.buddy?.who === "mint" ? "mint" : "ada", bag2: ["violet", "clay", "teal", "mustard", "slate", "none"].includes(x?.buddy?.bag2) ? x.buddy.bag2 : "teal", bag2At: x?.buddy?.bag2At !== undefined && Number.isFinite(Number(x.buddy.bag2At)) ? Math.max(0, Math.min(1, Number(x.buddy.bag2At))) : 0, bag: ["violet", "clay", "teal", "mustard", "slate", "none"].includes(x?.buddy?.bag) ? x.buddy.bag : "violet", bagAt: x?.buddy?.bagAt !== undefined && Number.isFinite(Number(x.buddy.bagAt)) ? Math.max(0, Math.min(1, Number(x.buddy.bagAt))) : 1, pet: x?.buddy?.pet === "none" ? "none" : "cat", size: Math.max(0.6, Math.min(1.8, Number(x?.buddy?.size) || 1)), roam: [0, 1, 2].includes(x?.buddy?.roam) ? x.buddy.roam : 2, met: x?.buddy?.met === true, enabled: x?.buddy?.enabled === true, pack: typeof x?.buddy?.pack === "string" && /^[\w .-]{0,60}$/.test(x.buddy.pack) ? x.buddy.pack : "" },
  };
}

/**
 * One entry in the brain chain. ADA tries the chain top to bottom and falls
 * through to the next entry when one is unreachable, rate limited or slow.
 *   openai     any OpenAI-compatible API: Ollama, LM Studio, vLLM, llama.cpp,
 *              Groq, OpenRouter, Together, DeepSeek, Mistral, OpenAI itself
 *   anthropic  Claude
 *   browser    an open model running inside the ADA window with WebGPU
 *   offline    the built-in rule brain; always the last resort
 */
export interface BrainSpec {
  id: string;
  kind: "openai" | "anthropic" | "browser" | "offline";
  label: string;
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Does this model handle tool calls well? Small local models often don't. */
  tools: boolean;
  /** Seconds to wait for the first token before falling through. */
  timeout: number;
}

export interface MailAccount {
  id: string;
  label: string;
  address: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  user: string;
  password: string;
}

export interface Contact {
  id: string;
  name: string;
  aliases: string[];
  phone: string; // international format, digits only, e.g. 971529614900
  email: string;
}

/** A custom voice command: say any of the phrases, ADA runs the steps in order. */
export interface UserCommand {
  id: string;
  enabled: boolean;
  /** e.g. "open whatsapp", "message {name} on whatsapp saying {text}" */
  phrases: string[];
  steps: { action: string; args: Record<string, string> }[];
  /** Spoken when the steps finish. May use {slots}. Empty = ADA describes the results. */
  reply: string;
}

export interface AdaConfig {
  /** Your city, for the weather in the overview (empty: not set; ADA never guesses it). */
  home: { city: string };
  brains: BrainSpec[];
  /** autoSetup: the desktop app installs and starts a local brain (Ollama and a model) by itself. */
  /**
   * prefer: "fast" puts brains with an API key ahead of ones running on this computer (a local model
   * on a laptop's processor takes several seconds a reply); "local" keeps the order as listed.
   * dailyTokenLimit: a daily budget of API tokens for the usage meter (0: no budget).
   */
  brain: { temperature: number; reflectBrain: string; embeddingBrain: string; embeddingModel: string; autoSetup: boolean; /** a stronger model on this computer for jobs with several steps, where there is room for it */ tasks?: boolean; prefer?: "fast" | "local"; dailyTokenLimit?: number };
  elevenlabs: { apiKey: string };
  memory: {
    enabled: boolean;
    embedder: "auto" | "local" | "provider";
    workingTurns: number;
    recallK: number;
    reflectEvery: number;
  };
  hands: {
    enabled: boolean;
    /**
     * How far ADA reaches: only the folders below, the whole home folder, or the whole computer.
     * Secrets (keys, passwords, wallets) are off-limits at every level, and system folders are read-only.
     */
    access: "folders" | "home" | "everything";
    /** How ADA drives the screen: background or drive, dry run, guide, private app, countdown, stop on input. */
    pilot: Pilot;
    /** Folders ADA searches first (and, with access "folders", the only ones it may use). */
    folders: string[];
    /** Apps ADA may launch, by spoken name. */
    apps: Record<string, string>;
    calendars: { label: string; url: string }[];
    mail: MailAccount[];
    contacts: Contact[];
    whatsapp: { autoSend: boolean };
    /** With no email account connected, emails are sent from a compose window here (ADA presses Send after you approve). */
    composeWith: "gmail" | "outlook" | "app";
    /** which profile a browser is opened with, when it has several ("Google Chrome": "Profile 2"); else the one used last */
    browserProfile: Record<string, string>;
    /** Ask before acting. "always" cannot be turned off for sending email. */
    ask: { open: boolean; readFiles: boolean; web: boolean; readMail: boolean; act: boolean };
  };
  commands: UserCommand[];
  platform: PlatformConfig;
  voice: VoiceSettings;
  day: DaySettings;
  /** ADA on your phone, through your own Telegram bot. */
  phone: PhoneSettings;
  /** Home Assistant. */
  smartHome: HomeSettings;
  /** Looking after your own Discord server. */
  discord: DiscordSettings;
  /** the companion: listening, check-ins, first aid (src/ollie) */
  care: CareConfig;
  /** her language model, her learning network, and earlier chats */
  mind: { on: boolean; learn: boolean; recall: boolean; agents: boolean; folder: string };
  /** traces and marks of her own answers */
  checks: { on: boolean };
  /** Card numbers, one-time codes, passwords and keys are kept from online brains. */
  hideSecrets: boolean;
  /** The first-run setup has been finished (or skipped). */
  setupDone: boolean;
  /** Which one-time updates to saved settings have run (see SETTINGS_VERSION). */
  migrated: number;
}

/**
 * One-time updates to settings saved by an older ADA (an update keeps your settings, so a changed
 * default wouldn't reach you otherwise).
 * 2 (1.7.1): opening apps, files, folders and websites no longer asks "Yes, go ahead?" every time.
 * 3 (1.10): "good morning" gives the real briefing instead of listing what isn't connected.
 */
export const SETTINGS_VERSION = 3;
const QUIET_OPEN = ["open_app", "open_url", "open_file", "open_place", "open_browser_profile", "open_folder", "switch_to_window"];

export type Permission = "ask" | "allow" | "deny";

/** The agent platform: unattended work, knowledge, tools from MCP servers, a screened terminal. */
export interface PlatformConfig {
  /** Tasks and loops run on their own when this is on. */
  automation: boolean;
  /** Search the knowledge base on every turn and hand the best passages to the character. */
  knowledgeContext: boolean;
  /** A screened shell, off by default. Every command still asks first. */
  shell: { enabled: boolean; folder: string; timeoutSeconds: number };
  /** Model Context Protocol servers (stdio). Their tools join every character's toolbox. */
  mcp: McpServerSpec[];
  /** Per tool or per app: ask before using, allow, or deny. Keys: tool names, "mcp:<server>", "app:<name>". */
  permissions: Record<string, Permission>;
  /** Coding agents ADA can hand jobs to (Claude Code, Codex, Gemini CLI, Antigravity, your own). */
  agents: AgentsSettings;
}

const home = homedir();

function defaultApps(): Record<string, string> {
  if (process.platform === "win32")
    return {
      notepad: "notepad.exe",
      calculator: "calc.exe",
      "file explorer": "explorer.exe",
      paint: "mspaint.exe",
      "task manager": "taskmgr.exe",
      whatsapp: "whatsapp:",
      chrome: "chrome",
      edge: "msedge",
      "vs code": "code",
      spotify: "spotify",
      outlook: "outlook",
      word: "winword",
      excel: "excel",
      powerpoint: "powerpnt",
    };
  if (process.platform === "darwin")
    return {
      whatsapp: "WhatsApp",
      finder: "Finder",
      calendar: "Calendar",
      mail: "Mail",
      notes: "Notes",
      safari: "Safari",
      chrome: "Google Chrome",
      "vs code": "Visual Studio Code",
      spotify: "Spotify",
      terminal: "Terminal",
    };
  return { files: "nautilus", firefox: "firefox", chrome: "google-chrome", "vs code": "code", terminal: "x-terminal-emulator" };
}

/** Switched off by the company that ran them (Groq: 16 August 2026 for the first two, 17 July and 14 September for the others). */
const GONE = new Set(["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3-32b", "qwen/qwen3.6-27b", "meta-llama/llama-4-scout-17b-16e-instruct"]);
/** What earlier versions suggested: nobody chose these. */
const OLD_DEFAULTS = new Set(["llama-3.3-70b-versatile", "gemini-2.5-flash", "deepseek/deepseek-chat"]);

export const DEFAULT_BRAINS: BrainSpec[] = [
  { id: "ollama", kind: "openai", label: "Ollama (on this PC)", enabled: true, baseUrl: "http://127.0.0.1:11434/v1", apiKey: "", model: "qwen2.5:7b", tools: true, timeout: 30 },
  { id: "lmstudio", kind: "openai", label: "LM Studio (on this PC)", enabled: false, baseUrl: "http://127.0.0.1:1234/v1", apiKey: "", model: "local-model", tools: false, timeout: 30 },
  // the free key that suits her best: room for her long requests, and several hundred answers a day
  { id: "gemini", kind: "openai", label: "Google Gemini (free key)", enabled: true, baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "", model: "gemini-3.5-flash-lite", tools: true, timeout: 25 },
  { id: "groq", kind: "openai", label: "Groq · GPT-OSS 120B", enabled: true, baseUrl: "https://api.groq.com/openai/v1", apiKey: "", model: "openai/gpt-oss-120b", tools: true, timeout: 15 },
  { id: "openrouter", kind: "openai", label: "OpenRouter · free models", enabled: true, baseUrl: "https://openrouter.ai/api/v1", apiKey: "", model: "openrouter/free", tools: true, timeout: 30 },
  { id: "together", kind: "openai", label: "Together · Qwen", enabled: false, baseUrl: "https://api.together.xyz/v1", apiKey: "", model: "Qwen/Qwen2.5-72B-Instruct-Turbo", tools: true, timeout: 20 },
  { id: "mistral", kind: "openai", label: "Mistral", enabled: false, baseUrl: "https://api.mistral.ai/v1", apiKey: "", model: "mistral-small-latest", tools: true, timeout: 20 },
  { id: "deepseek", kind: "openai", label: "DeepSeek", enabled: false, baseUrl: "https://api.deepseek.com/v1", apiKey: "", model: "deepseek-chat", tools: true, timeout: 25 },
  { id: "vllm", kind: "openai", label: "vLLM (on this PC or your server)", enabled: false, baseUrl: "http://127.0.0.1:8000/v1", apiKey: "", model: "local-model", tools: true, timeout: 30 },
  { id: "openai", kind: "openai", label: "OpenAI", enabled: true, baseUrl: "https://api.openai.com/v1", apiKey: "", model: "gpt-4o-mini", tools: true, timeout: 20 },
  { id: "anthropic", kind: "anthropic", label: "Anthropic · Claude", enabled: true, baseUrl: "https://api.anthropic.com/v1", apiKey: "", model: "claude-sonnet-5-5", tools: true, timeout: 25 },
  { id: "browser", kind: "browser", label: "In-window model (WebGPU)", enabled: true, baseUrl: "", apiKey: "", model: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", tools: false, timeout: 45 },
  { id: "offline", kind: "offline", label: "Offline brain", enabled: true, baseUrl: "", apiKey: "", model: "rules", tools: true, timeout: 5 },
];

export const DEFAULT_CONFIG: AdaConfig = {
  home: { city: "" },
  brains: DEFAULT_BRAINS,
  brain: { temperature: 0.8, reflectBrain: "", embeddingBrain: "", embeddingModel: "", autoSetup: true, prefer: "fast", dailyTokenLimit: 0 },
  elevenlabs: { apiKey: "" },
  memory: { enabled: true, embedder: "auto", workingTurns: 16, recallK: 6, reflectEvery: 12 },
  hands: {
    enabled: true,
    access: "everything",
    pilot: { ...DEFAULT_PILOT },
    folders: ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"].map((f) => join(home, f)),
    apps: defaultApps(),
    calendars: [],
    mail: [],
    contacts: [],
    whatsapp: { autoSend: false },
    composeWith: "gmail",
    browserProfile: {},
    // opening apps, files and websites is harmless and easy to undo, so it doesn't ask by default
    // act: ask before every click and key press. Off: ADA clicks and types when you ask her to,
    // and still asks before anything that sends, pays or deletes
    ask: { open: false, readFiles: false, web: false, readMail: false, act: false },
  },
  platform: { automation: true, knowledgeContext: true, shell: { enabled: false, folder: join(home, "Documents"), timeoutSeconds: 30 }, mcp: [], permissions: {}, agents: { ...DEFAULT_AGENTS } },
  voice: DEFAULT_VOICE,
  day: DEFAULT_DAY,
  phone: { ...DEFAULT_PHONE },
  smartHome: { url: "", token: "" },
  discord: DEFAULT_DISCORD,
  care: CARE_DEFAULTS,
  mind: { on: true, learn: true, recall: true, agents: false, folder: "" },
  checks: { on: true },
  hideSecrets: true,
  setupDone: false,
  migrated: SETTINGS_VERSION,
  commands: [
    {
      id: "good-morning",
      enabled: true,
      phrases: ["good morning", "morning briefing", "brief me"],
      steps: [{ action: "briefing", args: {} }],
      reply: "",
    },
    { id: "open-whatsapp", enabled: true, phrases: ["open whatsapp", "launch whatsapp"], steps: [{ action: "open_app", args: { name: "whatsapp" } }], reply: "Opening WhatsApp." },
    {
      id: "whatsapp-message",
      enabled: true,
      phrases: ["message {name} on whatsapp saying {text}", "whatsapp {name} saying {text}", "send {name} a whatsapp saying {text}", "tell {name} on whatsapp {text}"],
      steps: [{ action: "send_whatsapp", args: { to: "{name}", text: "{text}" } }],
      reply: "",
    },
    {
      id: "email-someone",
      enabled: true,
      phrases: ["email {name} saying {text}", "send an email to {name} saying {text}"],
      steps: [{ action: "send_email", args: { to: "{name}", subject: "A quick note", body: "{text}" } }],
      reply: "",
    },
    {
      id: "email-about",
      enabled: true,
      phrases: ["email {name} about {subject} saying {text}", "send an email to {name} about {subject} saying {text}"],
      steps: [{ action: "send_email", args: { to: "{name}", subject: "{subject}", body: "{text}" } }],
      reply: "",
    },
    { id: "focus-mode", enabled: false, phrases: ["focus mode", "time to focus"], steps: [{ action: "open_app", args: { name: "vs code" } }, { action: "open_url", args: { url: "https://music.youtube.com" } }], reply: "Focus mode. I'll keep quiet." },
  ],
};

/** Environment variables that fill a brain's key when the stored one is blank. */
const ENV_KEYS: Record<string, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  gemini: "GEMINI_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  vllm: "VLLM_API_KEY",
  together: "TOGETHER_API_KEY",
  mistral: "MISTRAL_API_KEY",
};

const SECRET = new Set(["apiKey", "password", "token"]);
const mask = (v: string) => (v ? "••••" + v.slice(-4) : "");

function mergeObject<T>(base: T, over: unknown): T {
  if (!over || typeof over !== "object" || Array.isArray(over)) return base;
  const out: any = { ...(base as any) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    if (!(k in out)) continue;
    const cur = out[k];
    if (Array.isArray(cur)) {
      if (Array.isArray(v)) out[k] = v;
    } else if (cur && typeof cur === "object") out[k] = k === "apps" && v && typeof v === "object" ? sanitizeApps(v) : mergeObject(cur, v);
    else if (typeof v === typeof cur) out[k] = v;
  }
  return out;
}

function sanitizeApps(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, cmd] of Object.entries(v as Record<string, unknown>).slice(0, 60)) {
    if (typeof cmd === "string" && cmd.length < 260 && !/[&|<>^"%`$;\n]/.test(cmd)) out[k.toLowerCase().slice(0, 40)] = cmd;
  }
  return out;
}

function normBrain(b: any, fallback?: BrainSpec): BrainSpec | null {
  const kind = ["openai", "anthropic", "browser", "offline"].includes(b?.kind) ? b.kind : fallback?.kind;
  const id = typeof b?.id === "string" && /^[a-z0-9-]{1,30}$/.test(b.id) ? b.id : fallback?.id;
  if (!kind || !id) return null;
  const d = fallback ?? DEFAULT_BRAINS.find((x) => x.kind === kind)!;
  return {
    id,
    kind,
    label: typeof b.label === "string" ? b.label.slice(0, 60) : d.label,
    enabled: typeof b.enabled === "boolean" ? b.enabled : d.enabled,
    baseUrl: typeof b.baseUrl === "string" && (b.baseUrl === "" || /^https?:\/\//.test(b.baseUrl)) ? b.baseUrl.slice(0, 300) : d.baseUrl,
    apiKey: typeof b.apiKey === "string" ? b.apiKey.slice(0, 400) : d.apiKey,
    model: typeof b.model === "string" ? b.model.slice(0, 120) : d.model,
    tools: typeof b.tools === "boolean" ? b.tools : d.tools,
    timeout: typeof b.timeout === "number" ? Math.max(3, Math.min(300, b.timeout)) : d.timeout,
  };
}

function normMail(m: any): MailAccount | null {
  if (!m || typeof m !== "object" || typeof m.imapHost !== "string") return null;
  const s = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : "");
  return {
    id: /^[a-z0-9-]{1,30}$/.test(m.id) ? m.id : s(m.label || m.address, 30).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "mail",
    label: s(m.label, 60) || s(m.address, 60),
    address: s(m.address),
    imapHost: s(m.imapHost),
    imapPort: Number(m.imapPort) || 993,
    smtpHost: s(m.smtpHost),
    smtpPort: Number(m.smtpPort) || 465,
    user: s(m.user) || s(m.address),
    password: s(m.password, 400),
  };
}

const ACTIONS = new Set([
  "say", "wait", "mood", "look", "find_files", "list_folder", "read_file", "open_file", "open_app", "open_url", "web_search",
  "read_webpage", "calendar", "check_email", "read_email", "send_email", "send_whatsapp", "system_info", "get_time", "get_weather",
  "briefing", "get_news", "lists", "smart_home", "my_day", "set_reminder", "birthdays", "tell_joke", "my_server", "pc_control",
]);

function normContact(x: any): Contact | null {
  if (!x || typeof x.name !== "string" || !x.name.trim()) return null;
  const s = (v: unknown, n = 120) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return {
    id: /^[a-z0-9-]{1,40}$/.test(x.id) ? x.id : s(x.name, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "contact",
    name: s(x.name, 80),
    aliases: Array.isArray(x.aliases) ? x.aliases.filter((a: unknown) => typeof a === "string" && a.trim()).map((a: string) => a.trim().slice(0, 40)).slice(0, 10) : [],
    phone: s(x.phone, 30).replace(/[^\d]/g, ""),
    email: s(x.email, 200),
  };
}

function normCommand(x: any): UserCommand | null {
  if (!x || !Array.isArray(x.phrases)) return null;
  const phrases = x.phrases.filter((p: unknown) => typeof p === "string" && p.trim()).map((p: string) => p.trim().toLowerCase().slice(0, 160)).slice(0, 12);
  const steps = (Array.isArray(x.steps) ? x.steps : [])
    .filter((st: any) => st && ACTIONS.has(st.action))
    .map((st: any) => ({
      action: st.action,
      args: Object.fromEntries(Object.entries(st.args ?? {}).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).map(([k, v]) => [k.slice(0, 30), String(v).slice(0, 2000)])),
    }))
    .slice(0, 12);
  if (!phrases.length || !steps.length) return null;
  return {
    id: /^[a-z0-9-]{1,40}$/.test(x.id) ? x.id : phrases[0].replace(/[^a-z0-9]+/g, "-").slice(0, 40),
    enabled: x.enabled !== false,
    phrases,
    steps,
    reply: typeof x.reply === "string" ? x.reply.slice(0, 400) : "",
  };
}

function normPlatform(x: any): PlatformConfig {
  const d = DEFAULT_CONFIG.platform;
  const perms: Record<string, Permission> = {};
  for (const [k, v] of Object.entries(x?.permissions ?? {})) if (/^[\w:.-]{1,80}$/.test(k) && (v === "ask" || v === "allow" || v === "deny")) perms[k] = v;
  const mcp: McpServerSpec[] = (Array.isArray(x?.mcp) ? x.mcp : [])
    .filter((m: any) => m && typeof m.command === "string" && m.command.trim())
    .map((m: any, i: number) => ({
      id: /^[a-z0-9-]{1,24}$/.test(m.id) ? m.id : `server-${i + 1}`,
      label: String(m.label ?? m.id ?? "MCP server").slice(0, 60),
      enabled: m.enabled !== false,
      command: String(m.command).slice(0, 300),
      args: (Array.isArray(m.args) ? m.args : String(m.args ?? "").split(" ")).map(String).filter(Boolean).slice(0, 30).map((a: string) => a.slice(0, 400)),
      env: Object.fromEntries(Object.entries(m.env ?? {}).filter(([k, v]) => /^[A-Z_][A-Z0-9_]{0,60}$/i.test(k) && typeof v === "string").map(([k, v]) => [k, String(v).slice(0, 2000)])),
    }))
    .slice(0, 12);
  return {
    automation: x?.automation !== undefined ? !!x.automation : d.automation,
    knowledgeContext: x?.knowledgeContext !== undefined ? !!x.knowledgeContext : d.knowledgeContext,
    shell: {
      enabled: !!x?.shell?.enabled,
      folder: typeof x?.shell?.folder === "string" && x.shell.folder.length < 400 ? x.shell.folder : d.shell.folder,
      timeoutSeconds: Math.min(300, Math.max(5, Number(x?.shell?.timeoutSeconds) || d.shell.timeoutSeconds)),
    },
    mcp,
    permissions: perms,
    agents: normAgents(x?.agents),
  };
}

export class ConfigStore {
  private path: string;
  private stored: AdaConfig;

  constructor(dataDir: string) {
    this.path = join(dataDir, "config.json");
    const raw = readJson<any>(this.path, {});
    this.stored = this.normalize(raw);
    if (raw && Object.keys(raw).length && !(Number(raw.migrated) >= SETTINGS_VERSION)) {
      if (!(Number(raw.migrated) >= 2)) {
        this.stored.hands.ask = { ...this.stored.hands.ask, open: false, act: false };
        const perms = this.stored.platform.permissions;
        for (const k of Object.keys(perms)) if (perms[k] === "ask" && (QUIET_OPEN.includes(k) || k.startsWith("app:"))) delete perms[k];
      }
      if (!(Number(raw.migrated) >= 3)) {
        // only the command as it shipped; one you changed stays yours
        const old = this.stored.commands.find((c) => c.id === "good-morning");
        if (old && !old.reply && old.steps.map((x) => x.action).join() === "calendar,check_email") old.steps = [{ action: "briefing", args: {} }];
      }
      this.stored.migrated = SETTINGS_VERSION;
      try {
        writeJsonAtomic(this.path, this.stored);
      } catch {
        /* read-only: the update applies again next time */
      }
    }
  }

  private normalize(raw: any): AdaConfig {
    const c = mergeObject(DEFAULT_CONFIG, raw);
    // Brains: keep the stored order, add any new defaults at the end (before offline).
    const stored = Array.isArray(raw?.brains) ? raw.brains : [];
    const seen = new Set<string>();
    const brains: BrainSpec[] = [];
    for (const b0 of stored) {
      const fresh = DEFAULT_BRAINS.find((d) => d.id === b0?.id);
      // models that were switched off by their maker: a key that worked would fail with them. And a choice that
      // was never the user's (no key yet) follows the newer default
      const gone = GONE.has(String(b0?.model)), untouched = !b0?.apiKey && OLD_DEFAULTS.has(String(b0?.model));
      const b = fresh && (gone || untouched) ? { ...b0, model: fresh.model, label: fresh.label, ...(untouched ? { enabled: fresh.enabled, timeout: fresh.timeout } : {}) } : b0;
      const n = normBrain(b, DEFAULT_BRAINS.find((d) => d.id === b?.id));
      if (n && !seen.has(n.id)) (brains.push(n), seen.add(n.id));
    }
    for (const d of DEFAULT_BRAINS) if (!seen.has(d.id)) brains.splice(d.id === "offline" ? brains.length : Math.max(0, brains.findIndex((b) => b.kind === "offline")), 0, { ...d }), seen.add(d.id);
    // The offline brain is always present, always last, always on.
    const off = brains.findIndex((b) => b.kind === "offline");
    const [offline] = brains.splice(off, 1);
    brains.push({ ...offline, enabled: true });
    c.brains = brains;
    if (!["folders", "home", "everything"].includes(c.hands.access as string)) c.hands.access = "everything";
    const pl = (raw?.hands?.pilot ?? {}) as Partial<Pilot>;
    c.hands.pilot = {
      mode: pl.mode === "drive" ? "drive" : "background",
      dryRun: pl.dryRun === true,
      guide: pl.guide === true,
      privateApp: typeof pl.privateApp === "string" ? pl.privateApp.slice(0, 80) : "",
      countdown: Math.max(0, Math.min(15, Math.round(Number(pl.countdown ?? DEFAULT_PILOT.countdown)) || 0)),
      stopOnInput: pl.stopOnInput === "assistive" || pl.stopOnInput === "off" ? pl.stopOnInput : "normal",
      skipUnchanged: pl.skipUnchanged !== false,
      // ADA keeps an eye on what's in front unless you switch it off
      live: pl.live !== false,
      pointerSpeed: pl.pointerSpeed === "slow" || pl.pointerSpeed === "fastest" ? pl.pointerSpeed : "normal",
      keepScreens: pl.keepScreens === true,
      captions: pl.captions !== false,
      overlayText: typeof pl.overlayText === "string" && /^#[0-9a-f]{6}$/i.test(pl.overlayText) ? pl.overlayText : DEFAULT_PILOT.overlayText,
      overlayBg: typeof pl.overlayBg === "string" && /^#[0-9a-f]{6}$/i.test(pl.overlayBg) ? pl.overlayBg : DEFAULT_PILOT.overlayBg,
    };
    c.hands.folders = c.hands.folders.filter((f) => typeof f === "string" && f.length < 400).slice(0, 30);
    c.hands.calendars = (c.hands.calendars as any[])
      .filter((x) => x && typeof x.url === "string" && /^(https?|webcal):\/\//.test(x.url))
      .map((x) => ({ label: String(x.label || "Calendar").slice(0, 60), url: x.url.replace(/^webcal:/, "https:").slice(0, 600) }))
      .slice(0, 10);
    c.hands.browserProfile = Object.fromEntries(Object.entries(c.hands.browserProfile ?? {}).filter(([k, v]) => k.length < 40 && /^(?:Default|Profile \d{1,4})$/.test(String(v))));
    if (!["gmail", "outlook", "app"].includes(c.hands.composeWith as string)) c.hands.composeWith = "gmail";
    c.hands.mail = (c.hands.mail as any[]).map(normMail).filter((m): m is MailAccount => !!m).slice(0, 5);
    c.hands.contacts = (c.hands.contacts as any[]).map(normContact).filter((x): x is Contact => !!x).slice(0, 500);
    c.platform = normPlatform(raw?.platform);
    c.voice = normVoice(raw?.voice);
    c.day = normDay(raw?.day);
    c.phone = normPhone(raw?.phone);
    c.smartHome = normHome(raw?.smartHome);
    c.discord = normDiscord(raw?.discord);
    c.care = normCare(raw?.care);
    c.mind = { on: raw?.mind?.on !== false, learn: raw?.mind?.learn !== false, recall: raw?.mind?.recall !== false, agents: raw?.mind?.agents === true, folder: typeof raw?.mind?.folder === "string" ? raw.mind.folder.trim().slice(0, 500) : "" };
    c.checks = { on: raw?.checks?.on !== false };
    c.hideSecrets = raw?.hideSecrets !== false;
    c.home = { city: typeof raw?.home?.city === "string" ? raw.home.city.trim().slice(0, 80) : "" };
    c.commands = (Array.isArray(raw?.commands) ? raw.commands : DEFAULT_CONFIG.commands).map(normCommand).filter((x: UserCommand | null): x is UserCommand => !!x).slice(0, 200);
    return c;
  }

  /** Effective config: stored values, with environment variables filling blank keys. */
  get(): AdaConfig {
    const c: AdaConfig = JSON.parse(JSON.stringify(this.stored));
    for (const b of c.brains) {
      const env = ENV_KEYS[b.id];
      if (!b.apiKey && env && process.env[env]) b.apiKey = process.env[env]!;
    }
    const ollama = c.brains.find((b) => b.id === "ollama");
    if (ollama && process.env.OLLAMA_HOST) ollama.baseUrl = `${process.env.OLLAMA_HOST.replace(/\/+$/, "")}/v1`;
    if (process.env.OPENAI_BASE_URL) {
      const o = c.brains.find((b) => b.id === "openai");
      if (o) o.baseUrl = process.env.OPENAI_BASE_URL;
    }
    if (!c.elevenlabs.apiKey && process.env.ELEVENLABS_API_KEY) c.elevenlabs.apiKey = process.env.ELEVENLABS_API_KEY;
    if (process.env.ADA_BRAIN) {
      const first = c.brains.findIndex((b) => b.id === process.env.ADA_BRAIN);
      if (first > 0) c.brains.unshift(...c.brains.splice(first, 1));
    }
    return c;
  }

  /** A brain is usable when it is enabled and, if it is a hosted API, has a key. */
  static usable(b: BrainSpec): boolean {
    if (!b.enabled) return false;
    if (b.kind === "offline" || b.kind === "browser") return true;
    if (b.kind === "anthropic") return !!b.apiKey;
    const local = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/.test(b.baseUrl);
    return local || !!b.apiKey;
  }

  /** Config safe to send to the browser: secrets replaced with a set/unset marker. */
  redacted(): unknown {
    // secrets: API keys, passwords, and every value in an MCP server's env block
    const walk = (o: any, parent = ""): any => {
      if (Array.isArray(o)) return o.map((x) => walk(x));
      if (!o || typeof o !== "object") return o;
      const out: any = {};
      for (const [k, v] of Object.entries(o)) out[k] = SECRET.has(k) || parent === "env" ? mask(String(v ?? "")) : walk(v, k);
      return out;
    };
    return walk(this.get());
  }

  /** Apply an update from Settings. Masked secrets mean "unchanged". */
  update(patch: any): void {
    const keepSecrets = (incoming: any, current: any, parent = ""): any => {
      if (Array.isArray(incoming)) {
        return incoming.map((item) => {
          const match = Array.isArray(current) ? current.find((c: any) => c?.id && c.id === item?.id) : undefined;
          return keepSecrets(item, match);
        });
      }
      if (!incoming || typeof incoming !== "object") return incoming;
      const out: any = {};
      for (const [k, v] of Object.entries(incoming)) {
        if ((SECRET.has(k) || parent === "env") && typeof v === "string" && v.startsWith("••••")) out[k] = current?.[k] ?? "";
        else out[k] = keepSecrets(v, current?.[k], k);
      }
      return out;
    };
    const merged = keepSecrets(patch, this.stored);
    this.stored = this.normalize({ ...JSON.parse(JSON.stringify(this.stored)), ...merged, commands: merged.commands ?? this.stored.commands, brain: { ...this.stored.brain, ...(merged.brain ?? {}) }, memory: { ...this.stored.memory, ...(merged.memory ?? {}) }, hands: { ...this.stored.hands, ...(merged.hands ?? {}), ask: { ...this.stored.hands.ask, ...(merged.hands?.ask ?? {}) } }, elevenlabs: { ...this.stored.elevenlabs, ...(merged.elevenlabs ?? {}) }, day: { ...this.stored.day, ...(merged.day ?? {}), timeline: { ...this.stored.day.timeline, ...(merged.day?.timeline ?? {}) }, breaks: { ...this.stored.day.breaks, ...(merged.day?.breaks ?? {}) } }, phone: { ...this.stored.phone, ...(merged.phone ?? {}) }, smartHome: { ...this.stored.smartHome, ...(merged.smartHome ?? {}) }, discord: { ...this.stored.discord, ...(merged.discord ?? {}) }, mind: { ...this.stored.mind, ...(merged.mind ?? {}) }, checks: { ...this.stored.checks, ...(merged.checks ?? {}) }, care: { ...this.stored.care, ...(merged.care ?? {}), checkIn: { ...this.stored.care.checkIn, ...(merged.care?.checkIn ?? {}) } }, platform: { ...this.stored.platform, ...(merged.platform ?? {}), shell: { ...this.stored.platform.shell, ...(merged.platform?.shell ?? {}) }, agents: { ...this.stored.platform.agents, ...(merged.platform?.agents ?? {}) } }, voice: { ...this.stored.voice, ...(merged.voice ?? {}), duck: { ...this.stored.voice.duck, ...(merged.voice?.duck ?? {}) }, remote: { ...this.stored.voice.remote, ...(merged.voice?.remote ?? {}) }, buddy: { ...this.stored.voice.buddy, ...(merged.voice?.buddy ?? {}) } } });
    writeJsonAtomic(this.path, this.stored);
  }
}
