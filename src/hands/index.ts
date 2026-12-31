import { closest } from "../voice/names.js";
import { bringFront, machine, MACHINE_ASKS, matchWindows, windows, type MachineArgs } from "./machine.js";
import { sayWeather, weatherFor } from "./weather.js";
import { arch, cpus, freemem, hostname, platform, release, totalmem, uptime } from "node:os";
import type { AdaConfig } from "../config.js";
import type { ToolDef } from "../providers/types.js";
import { truncate } from "../util/misc.js";
import { describe as describeEvent, getEvents } from "./calendar.js";
import { existsSync, statSync } from "node:fs";
import { extname } from "node:path";
import { readFile } from "node:fs/promises";
import { transcribe } from "../voice/index.js";
import { approvalLevel, type Level } from "../cortex/confirm.js";
import { composeLink, looksLikeCompose, sendKeys } from "./mailsetup.js";
import { browserProfiles, called, inBrowser, listProfiles, openProfile, shortName, usualProfile, whichProfile, type BrowserProfile } from "./profiles.js";
import { placeFor } from "./places.js";
import * as desk from "./desktop.js";
import { accessRoots, allowed, findFiles, human, listFolder, makeFolder, moveItem, readText, searchRoots, trashItem, writable, writeDocument } from "./files.js";
import { listMail, readMail, saveDraft, sendMail } from "./mail.js";
import { findInstalledApp, launchApp, openWithSystem, pressSendInWhatsApp } from "./os.js";
import { findContacts, resolveContact } from "./people.js";
import { did, keepOld } from "./undo.js";
import { looksLikeUrl, readWebpage, webSearch } from "./web.js";

/** "Hands" are the tools that reach outside ADA: your files, apps, the web, calendar and email. */
export const HAND_TOOLS: Record<string, ToolDef> = {
  find_files: {
    name: "find_files",
    description: "Search the user's allowed folders for files or folders whose names match. Returns paths, sizes and dates.",
    parameters: { type: "object", properties: { query: { type: "string" }, folder: { type: "string", description: "Optional: Desktop, Documents, Downloads..." } }, required: ["query"] },
  },
  list_folder: {
    name: "list_folder",
    description: "List what is inside a folder (most recent first).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  read_file: {
    name: "read_file",
    description: "Read a text file (notes, markdown, CSV, code, logs) from the allowed folders.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  open_file: {
    name: "open_file",
    description: "Open a file or folder on the user's computer with its default app. Use a path from find_files.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  open_place: {
    name: "open_place",
    description: "Open a place on the computer by name: 'my PC' (This PC), File Explorer or Finder, Downloads, Documents, Desktop, Pictures, the Recycle Bin, the computer's own Settings (or Wi-Fi, Bluetooth, Display, Sound settings), Task Manager, a drive like 'D drive'.",
    parameters: { type: "object", properties: { place: { type: "string" } }, required: ["place"] },
  },
  open_browser_profile: {
    name: "open_browser_profile",
    description: "Open one of the user's browser profiles (Chrome, Edge, Brave), e.g. their work or personal profile, optionally at a web address. Leave `profile` out to get the list of profiles. Use this, not open_app, whenever a profile or an account of the browser is named.",
    parameters: { type: "object", properties: { profile: { type: "string", description: "Its name, the account's email, a number, or 'guest'" }, browser: { type: "string", description: "chrome, edge or brave; optional" }, url: { type: "string", description: "Optional: a page to open in it" }, always: { type: "boolean", description: "Use this profile from now on whenever the browser is opened" } } },
  },
  describe_screen: {
    name: "describe_screen",
    description: "Read what's on the screen as text: the window in front, the other open windows, the buttons, links and fields visible, and the words written there. Fast, and works with any model; use look_at_screen when you need to see the picture.",
    parameters: { type: "object", properties: {} },
  },
  open_app: {
    name: "open_app",
    description: "Launch an app the user has allowed, by name (e.g. 'notepad', 'spotify', 'vs code').",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  open_url: {
    name: "open_url",
    description: "Open a website in the user's browser.",
    parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  web_search: {
    name: "web_search",
    description: "Search the web. Returns titles, links and snippets. Use read_webpage for detail.",
    parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  get_weather: {
    name: "get_weather",
    description: "The weather now, today or tomorrow. Leave city empty for the user's own city.",
    parameters: { type: "object", properties: { city: { type: "string" }, day: { type: "string", enum: ["today", "tomorrow"] } } },
  },
  read_webpage: {
    name: "read_webpage",
    description: "Fetch a web page and return its readable text.",
    parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
  },
  calendar: {
    name: "calendar",
    description: "Read the user's calendar. range: today, tomorrow, week, next (upcoming events) or date (with date as YYYY-MM-DD).",
    parameters: { type: "object", properties: { range: { type: "string", enum: ["today", "tomorrow", "week", "next", "date"] }, date: { type: "string" } }, required: ["range"] },
  },
  check_email: {
    name: "check_email",
    description: "List recent emails in the user's inbox. Set unread to only list unread ones, or query to search sender, subject and body.",
    parameters: { type: "object", properties: { unread: { type: "boolean" }, query: { type: "string" }, account: { type: "string" } } },
  },
  read_email: {
    name: "read_email",
    description: "Read one email in full, by the uid and account from check_email.",
    parameters: { type: "object", properties: { uid: { type: "integer" }, account: { type: "string" } }, required: ["uid"] },
  },
  send_email: {
    name: "send_email",
    description: "Send an email for the user. The user is always shown the draft and must approve it first. Works with no email account connected too (through Gmail, Outlook on the web or the mail app). Read the draft back to them in your reply.",
    parameters: {
      type: "object",
      properties: { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, account: { type: "string" } },
      required: ["to", "subject", "body"],
    },
  },
  send_whatsapp: {
    name: "send_whatsapp",
    description:
      "Send a WhatsApp message. 'to' is a contact name from the user's contacts or a phone number in international format. Opens the chat in WhatsApp with the message typed in; the user approves first. Read the message back to them.",
    parameters: { type: "object", properties: { to: { type: "string" }, text: { type: "string" } }, required: ["to", "text"] },
  },
  find_contact: {
    name: "find_contact",
    description: "Look up someone in the user's contacts by name or nickname: returns their phone and email.",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  system_info: {
    name: "system_info",
    description: "Basic facts about the user's computer: OS, memory, uptime.",
    parameters: { type: "object", properties: {} },
  },
  create_file: {
    name: "create_file",
    description:
      "Create a file on the user's computer: notes, lists, letters, code, CSV, Markdown or a Word document (.docx: '# ' lines become headings, '- ' lines bullets, **bold**). path can be a full path or like 'Desktop/plan.docx'; a bare name goes in Documents. Set overwrite only when the user wants an existing file replaced.",
    parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" }, overwrite: { type: "boolean" } }, required: ["path", "content"] },
  },
  create_folder: {
    name: "create_folder",
    description: "Make a new folder (and any missing parent folders).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  move_file: {
    name: "move_file",
    description: "Move or rename a file or folder. Set copy to copy instead of moving.",
    parameters: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, copy: { type: "boolean" } }, required: ["from", "to"] },
  },
  delete_file: {
    name: "delete_file",
    description: "Move a file or folder to the Recycle Bin (Trash). Never a permanent delete; the user can restore it.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  take_screenshot: {
    name: "take_screenshot",
    description: "Take a screenshot because the user asked for one. Saved as a PNG in Pictures/ADA Screenshots and shown to the user; you see it too.",
    parameters: { type: "object", properties: {} },
  },
  look_at_screen: {
    name: "look_at_screen",
    description:
      "Look at the user's screen to see what is open or to find where to click. Returns an image (pixel positions in it are what click uses) and, on Windows, the buttons and links in the window in front with their positions. Not saved.",
    parameters: { type: "object", properties: {} },
  },
  click: {
    name: "click",
    description: "Click the mouse at a position on the last look_at_screen image (x, y in that image's pixels). Prefer click_on when the thing has a label.",
    parameters: {
      type: "object",
      properties: { x: { type: "number" }, y: { type: "number" }, button: { type: "string", enum: ["left", "right"] }, double: { type: "boolean" } },
      required: ["x", "y"],
    },
  },
  click_on: {
    name: "click_on",
    description: "Click a button, link, tab or menu item by its visible label in the window in front (e.g. 'Save', 'Compose', 'New tab').",
    parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
  },
  show_numbers: {
    name: "show_numbers",
    description: "Put a big number on every button, link, tab and box in the window in front, so the user can say 'click 7' from across the room. Use when they ask for numbers, or can't name what they want to click.",
    parameters: { type: "object", properties: {} },
  },
  hide_numbers: {
    name: "hide_numbers",
    description: "Take the numbers off the screen.",
    parameters: { type: "object", properties: {} },
  },
  click_number: {
    name: "click_number",
    description: "Click the thing with this number (after show_numbers).",
    parameters: { type: "object", properties: { number: { type: "number" }, button: { type: "string", enum: ["left", "right"] }, double: { type: "boolean" } }, required: ["number"] },
  },
  type_text: {
    name: "type_text",
    description: "Type text into whatever has focus in the window in front, as if on the keyboard. Set enter to press Enter afterwards.",
    parameters: { type: "object", properties: { text: { type: "string" }, enter: { type: "boolean" } }, required: ["text"] },
  },
  press_keys: {
    name: "press_keys",
    description: "Press a key or shortcut: 'enter', 'ctrl+s', 'alt+tab', 'ctrl+shift+t', 'win+d', 'f5', 'pagedown'.",
    parameters: { type: "object", properties: { keys: { type: "string" } }, required: ["keys"] },
  },
  scroll: {
    name: "scroll",
    description: "Scroll the window under the pointer up or down.",
    parameters: { type: "object", properties: { direction: { type: "string", enum: ["up", "down"] }, amount: { type: "number", description: "1-30, default 5" } }, required: ["direction"] },
  },
  list_windows: {
    name: "list_windows",
    description: "List the apps and windows that are open right now.",
    parameters: { type: "object", properties: {} },
  },
  switch_to_window: {
    name: "switch_to_window",
    description: "Bring an open app or window to the front, by part of its title or app name.",
    parameters: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
  },
  clipboard: {
    name: "clipboard",
    description: "Read what is on the clipboard (action get) or put text on it (action set).",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["get", "set"] }, text: { type: "string" } }, required: ["action"] },
  },
  media_control: {
    name: "media_control",
    description: "Control music and volume: play_pause, next, previous, volume_up, volume_down, mute.",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["play_pause", "next", "previous", "volume_up", "volume_down", "mute"] } }, required: ["action"] },
  },
  pc_control: {
    name: "pc_control",
    description:
      "Control the computer itself: volume or brightness to a level, mute, put a window left, right or on the other screen, maximise, minimise or close it, close an app, dark or light mode, Wi-Fi and Bluetooth, lock, sleep, screen off, restart, shut down, empty the bin; or read the battery, free space, network, volume.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["volume", "mute", "unmute", "brightness", "window", "close_app", "dark_mode", "light_mode", "wifi_on", "wifi_off", "bluetooth_on", "bluetooth_off", "lock", "sleep", "screen_off", "shut_down", "restart", "sign_out", "cancel_shutdown", "empty_bin", "battery", "storage", "network", "volume_level", "brightness_level"] },
        level: { type: "number", description: "volume or brightness: 0 to 100" },
        change: { type: "number", description: "volume or brightness: a change instead, like 10 or -10" },
        how: { type: "string", enum: ["left", "right", "top", "bottom", "center", "maximize", "minimize", "restore", "close", "other_screen"], description: "window: what to do with it" },
        name: { type: "string", description: "the app or window; leave out for the one in front" },
      },
      required: ["action"],
    },
  },
  point_at: {
    name: "point_at",
    description:
      "Point at something on the screen without touching it: the companion flies there and shows a note. Give x, y from the last look_at_screen image, or a label (Windows). Use it to guide the user step by step.",
    parameters: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, label: { type: "string" }, note: { type: "string", description: "A few words shown beside the pointer" } } },
  },
  drag: {
    name: "drag",
    description: "Press, move and release the mouse: from x1, y1 to x2, y2 on the last look_at_screen image. For sliders, moving files, selecting text.",
    parameters: { type: "object", properties: { x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" } }, required: ["x1", "y1", "x2", "y2"] },
  },
  inspect_screen: {
    name: "inspect_screen",
    description: "Zoom into part of the last look_at_screen image (x, y, width, height in its pixels) to read small text or tell icons apart.",
    parameters: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, width: { type: "number" }, height: { type: "number" } }, required: ["x", "y", "width", "height"] },
  },
  annotate: {
    name: "annotate",
    description:
      "Draw on the user's screen to show them something: circle where to click, box an area, an arrow, or a short note. Positions come from the last look_at_screen image. Nothing is clicked. Pass an empty marks list to clear.",
    parameters: {
      type: "object",
      properties: {
        marks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              shape: { type: "string", enum: ["circle", "box", "arrow", "text"] },
              x: { type: "number" },
              y: { type: "number" },
              w: { type: "number" },
              h: { type: "number" },
              x2: { type: "number", description: "arrow end" },
              y2: { type: "number", description: "arrow end" },
              text: { type: "string" },
            },
            required: ["shape", "x", "y"],
          },
        },
        seconds: { type: "number", description: "How long to keep them (default 12)" },
      },
      required: ["marks"],
    },
  },
  wait_for_change: {
    name: "wait_for_change",
    description: "Wait until something on the screen changes (a page loads, a dialog opens), up to a number of seconds. Faster than a fixed wait. Then look_at_screen.",
    parameters: { type: "object", properties: { seconds: { type: "number", description: "Longest to wait, up to 15" } }, required: ["seconds"] },
  },
  wait: {
    name: "wait",
    description: "Wait a moment (up to 10 seconds) for a page or app to load before looking again.",
    parameters: { type: "object", properties: { seconds: { type: "number" } }, required: ["seconds"] },
  },
  draft_email: {
    name: "draft_email",
    description:
      "Write an email draft without sending it: saved to the Drafts folder of the user's email account (or opened in their mail app if no account is connected). Use this when they say draft, write or prepare an email.",
    parameters: { type: "object", properties: { to: { type: "string" }, subject: { type: "string" }, body: { type: "string" }, account: { type: "string" } }, required: ["subject", "body"] },
  },
  transcribe_audio: {
    name: "transcribe_audio",
    description: "Turn a voice note or recording (mp3, m4a, wav, ogg, webm) into text.",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
};

/** Tools that act on the screen or the keyboard: they ask first unless the user chose "Always allow". */
export const DESKTOP_TOOLS = new Set(["take_screenshot", "look_at_screen", "inspect_screen", "click", "click_on", "click_number", "show_numbers", "hide_numbers", "type_text", "press_keys", "scroll", "drag"]);

/** Labels that send, pay or delete: clicking one by its number asks first, like clicking it by name. */
const RISKY_LABEL = /\b(send|post|publish|submit|reply|forward|delete|remove|discard|erase|empty|unsubscribe|share|confirm|sign out|log ?out|uninstall|pay|buy|purchase|check ?out|order|subscribe|donate|transfer|format|wipe|reset)\b/i;

/** What guide mode never does: anything that clicks, types or changes things. */
export const GUIDE_BLOCKED = new Set(["click", "click_on", "type_text", "press_keys", "scroll", "drag", "create_file", "create_folder", "move_file", "delete_file", "send_email", "send_whatsapp", "draft_email", "open_app", "open_url", "run_command", "media_control", "pc_control"]);

export const HAND_NAMES = Object.keys(HAND_TOOLS);

export interface HandContext {
  config: AdaConfig;
  /** Ask the user. Resolves true only on an explicit yes. */
  approve: (title: string, detail: string, level?: Level) => Promise<boolean>;
}

function account(cfg: AdaConfig, id?: string) {
  const list = cfg.hands.mail;
  if (!list.length) throw new Error("no email account is connected yet (Settings → Hands → Email)");
  return list.find((m) => m.id === id || m.label.toLowerCase() === String(id ?? "").toLowerCase()) ?? list[0];
}

const num = (x: unknown) => (x === undefined || x === null || x === "" || !Number.isFinite(Number(x)) ? undefined : Number(x));

export async function runHand(name: string, args: Record<string, any>, ctx: HandContext): Promise<string> {
  const cfg = ctx.config;
  if (!cfg.hands.enabled) return "Access to the computer is switched off in Settings.";
  const access = cfg.hands.access ?? "folders";
  const roots = accessRoots(access, cfg.hands.folders);
  const searchIn = searchRoots(access, cfg.hands.folders);
  const ask = cfg.hands.ask;
  desk.setPilot(cfg.hands.pilot);
  if (cfg.hands.pilot?.guide && GUIDE_BLOCKED.has(name)) return "Guide mode is on, so I don't click or type. Use point_at to show the user where it is and explain the steps.";
  const gate = async (needed: boolean, title: string, detail: string) => {
    if (needed && !(await ctx.approve(title, detail, approvalLevel(name, null)))) throw new Error("you said no, so I left it");
  };
  try {
    switch (name) {
      case "find_files": {
        const found = findFiles(String(args.query ?? ""), searchIn, { folderHint: args.folder });
        return found.length ? `Found ${found.length}:\n${found.map((f) => `- ${human(f)}`).join("\n")}` : `Nothing matching "${args.query}" in your folders.`;
      }
      case "list_folder": {
        const items = listFolder(String(args.path ?? "~"), roots);
        return items.length ? items.map((f) => `- ${human(f)}`).join("\n") : "That folder is empty.";
      }
      case "read_file": {
        const p = allowed(String(args.path ?? ""), roots);
        await gate(ask.readFiles, "Read a file", p);
        return await readText(p, roots);
      }
      case "open_file": {
        let p = String(args.path ?? "");
        if (!/[\\/]/.test(p)) {
          const [best] = findFiles(p, searchIn, { limit: 1 });
          if (!best) return `I couldn't find "${p}" in your folders.`;
          p = best.path;
        }
        const real = allowed(p, roots);
        await gate(ask.open, "Open on your computer", real);
        await desk.stepAside();
        await openWithSystem(real);
        return `Opened ${real}`;
      }
      case "open_place": {
        const place = placeFor(String(args.place ?? ""));
        if (!place) return `I don't know a place called "${args.place}". Try: my PC, Downloads, Documents, Desktop, Settings, the Recycle Bin.`;
        await gate(ask.open, "Open on your computer", place.label);
        await desk.stepAside();
        if (place.kind === "folder") await openWithSystem(place.target);
        else await launchApp(place.target);
        return `Opened ${place.label}.`;
      }
      case "open_browser_profile": {
        const all = browserProfiles();
        if (!all.length) return "I couldn't find any Chrome, Edge or Brave profiles on this computer.";
        const here = inBrowser(all, args.browser ? String(args.browser) : undefined);
        if (!here.length) return `I couldn't find any profiles in ${args.browser}. ${listProfiles(all)}.`;
        const want = String(args.profile ?? "").trim();
        if (!want) return here.length === 1 ? `There is one profile: ${listProfiles(here)}.` : `You have ${here.length} profiles. ${listProfiles(here)}. Which one shall I open?`;
        const url = args.url ? looksLikeUrl(String(args.url)) ?? "" : "";
        const p = /^guest\b/i.test(want) ? { browser: here[0].browser, dir: "guest" as const, name: "a guest window" } : whichProfile(want, here) ?? whichProfile(want, all);
        if (!p) return `I couldn't find a profile called "${want}". ${listProfiles(here)}.`;
        const name = p.dir === "guest" ? p.name : called(p as BrowserProfile, here);
        const short = shortName(p.browser);
        if (args.always && p.dir !== "guest") return `From now on I open ${short} with your ${name} profile.`;
        await gate(ask.open, "Open a browser profile", `${p.browser}: ${name}`);
        await desk.stepAside();
        await openProfile(p as BrowserProfile, url);
        return p.dir === "guest" ? `Opened a guest window in ${p.browser}.` : `Opened ${short} with the ${name} profile.`;
      }
      case "describe_screen": {
        // the windows and buttons, and the words that are written there
        const [t, words] = await Promise.all([desk.screenContext(0, true), desk.screenText()]);
        return [t, words && `Written on the screen, from the top:\n${words}`].filter(Boolean).join("\n") || "I can't read the screen right now.";
      }
      case "open_app": {
        const want = String(args.name ?? "").toLowerCase().trim();
        const apps = cfg.hands.apps;
        // by name, then by how it sounds: "Spotty fly" and "Whats up" are heard now and then
        const key = apps[want] ? want : Object.keys(apps).find((k) => k.includes(want) || (k.length > 2 && want.includes(k))) ?? (want.length > 3 ? closest(want, Object.keys(apps), (k) => k, 0.8) : null);
        if (!key) {
          // not in the list: look it up among the installed apps, and always ask before launching it
          const found = access === "folders" ? null : await findInstalledApp(want);
          if (!found) return `I couldn't find an app called "${want}". Your saved apps: ${Object.keys(apps).join(", ")}.`;
          // with access to the whole computer, any installed app opens like a saved one
          await gate(ask.open || access !== "everything", "Open an app", `${found.label}\n(not in your saved apps yet; add it in Settings → Apps to skip this question)`);
          await desk.stepAside();
          await launchApp(found.command);
          return `Opened ${found.label}.`;
        }
        await gate(ask.open, "Open an app", key);
        await desk.stepAside();
        // a browser with several profiles stops at "Who's using it?": go straight into the usual one
        const usual = usualProfile(key, cfg.hands.browserProfile);
        if (usual && (await openProfile(usual).then(() => true, () => false))) return `Opened ${shortName(usual.browser)} with your ${usual.name} profile. For another one, just say its name.`;
        await launchApp(apps[key]);
        return `Opened ${key}.`;
      }
      case "open_url": {
        const url = looksLikeUrl(String(args.url ?? ""));
        if (!url) return "That doesn't look like a web address.";
        await gate(ask.open, "Open a website", url);
        // ADA steps out of the way so the browser comes to the front
        await desk.stepAside();
        await openWithSystem(url);
        return `Opened ${url}`;
      }
      case "web_search": {
        await gate(ask.web, "Search the web", String(args.query));
        const results = await webSearch(String(args.query ?? ""));
        return results.length ? results.map((r, i) => `${i + 1}. ${r.title} (${r.url})\n   ${truncate(r.snippet, 220)}`).join("\n") : "No results.";
      }
      case "get_weather": {
        const city = String(args.city ?? "").trim() || cfg.home.city;
        if (!city) return "Which city? Say \"the weather in\" and a city, or set yours in Look › Overview.";
        return sayWeather(await weatherFor(city), args.day === "tomorrow" ? "tomorrow" : "today");
      }
      case "read_webpage": {
        await gate(ask.web, "Read a web page", String(args.url));
        const page = await readWebpage(String(args.url ?? ""));
        return `${page.title}\n${page.url}\n\n${page.text}`;
      }
      case "calendar": {
        if (!cfg.hands.calendars.length) return "No calendar is connected yet. Add your calendar's iCal link in Settings → Hands → Calendar.";
        const { events, label, errors } = await getEvents(cfg.hands.calendars, String(args.range ?? "today"), args.date);
        const lines = events.map((e) => `- ${describeEvent(e)}`);
        return `${events.length ? `${events.length} events ${label}:\n${lines.join("\n")}` : `Nothing on the calendar ${label}.`}${errors.length ? `\n(Could not read: ${errors.join("; ")})` : ""}`;
      }
      case "check_email": {
        const acc = account(cfg, args.account);
        await gate(ask.readMail, "Check email", `${acc.label}${args.query ? ` for "${args.query}"` : ""}`);
        const list = await listMail(acc, { unreadOnly: !!args.unread, query: args.query ? String(args.query) : undefined });
        return list.length
          ? `${acc.label}:\n${list.map((m) => `- [uid ${m.uid}] ${m.unread ? "(unread) " : ""}${m.from}: ${m.subject} · ${m.date}`).join("\n")}`
          : `No ${args.unread ? "unread " : ""}email${args.query ? ` matching "${args.query}"` : " this week"} in ${acc.label}.`;
      }
      case "read_email": {
        const acc = account(cfg, args.account);
        await gate(ask.readMail, "Read an email", `${acc.label} · message ${args.uid}`);
        const m = await readMail(acc, Number(args.uid));
        return `From: ${m.from}\nSubject: ${m.subject}\nDate: ${m.date}\n\n${m.text}`;
      }
      case "send_email": {
        if (!cfg.hands.mail.length) return await sendByCompose(cfg, args, gate);
        const acc = account(cfg, args.account);
        const who = resolveContact(String(args.to ?? ""), cfg.hands.contacts, "email");
        const to = who.value,
          subject = String(args.subject ?? ""),
          body = String(args.body ?? "");
        // Sending always asks, whatever the settings say.
        await gate(true, `Send email from ${acc.address}`, `To: ${who.name === to ? to : `${who.name} <${to}>`}\nSubject: ${subject}\n\n${body}`);
        await sendMail(acc, to, subject, body);
        return `Sent to ${who.name}.`;
      }
      case "send_whatsapp": {
        const who = resolveContact(String(args.to ?? ""), cfg.hands.contacts, "phone");
        const text = String(args.text ?? "").trim();
        if (!text) return "What should the message say?";
        const auto = cfg.hands.whatsapp.autoSend;
        await gate(true, `WhatsApp ${who.name}`, `${text}\n\n${auto ? "ADA will press send for you." : "WhatsApp will open with this typed in; press Enter to send."}`);
        await openWithSystem(`whatsapp://send?phone=${who.value}&text=${encodeURIComponent(text)}`);
        if (auto) {
          await pressSendInWhatsApp();
          return `Sent to ${who.name} on WhatsApp.`;
        }
        return `WhatsApp is open with the message to ${who.name} typed in. Press Enter to send.`;
      }
      case "find_contact": {
        const found = findContacts(String(args.name ?? ""), cfg.hands.contacts);
        return found.length ? found.map((c) => `- ${c.name}${c.aliases.length ? ` (${c.aliases.join(", ")})` : ""}: ${c.phone ? `+${c.phone}` : "no phone"}, ${c.email || "no email"}`).join("\n") : `No contact called "${args.name}".`;
      }
      case "create_file": {
        const path = writable(String(args.path ?? ""), roots);
        const content = String(args.content ?? "");
        const exists = existsSync(path);
        if (exists && !args.overwrite) return `${path} already exists. Ask the user whether to replace it, or pick another name.`;
        if (exists) await gate(true, "Replace a file", `${path}\n\nThe current file will be overwritten.`);
        const old = exists ? keepOld(path) : null;
        const r = writeDocument(path, content, !!args.overwrite);
        if (!r.replaced) did.created(r.path);
        else if (old) did.replaced(r.path, old);
        return `${r.replaced ? "Replaced" : "Created"} ${r.path} (${content.length} characters).`;
      }
      case "create_folder": {
        const path = writable(String(args.path ?? ""), roots);
        if (existsSync(path)) return `${path} already exists.`;
        makeFolder(path);
        did.folder(path);
        return `Created the folder ${path}.`;
      }
      case "move_file": {
        const from = allowed(String(args.from ?? ""), roots);
        writable(from, roots);
        const to = writable(String(args.to ?? ""), roots);
        const copy = !!args.copy;
        if (!copy) await gate(ask.open, "Move a file", `${from}\n→ ${to}`);
        const dest = moveItem(from, to, copy);
        if (copy) did.copied(dest);
        else did.moved(from, dest);
        return `${copy ? "Copied" : "Moved"} to ${dest}.`;
      }
      case "delete_file": {
        const p = allowed(String(args.path ?? ""), roots);
        writable(p, roots);
        const folder = statSync(p).isDirectory();
        await gate(true, `Move a ${folder ? "folder" : "file"} to the bin`, `${p}\n\nYou can restore it from the ${process.platform === "darwin" ? "Trash" : "Recycle Bin"}.`);
        await trashItem(p);
        did.binned(p);
        return `Moved ${p} to the ${process.platform === "darwin" ? "Trash" : "Recycle Bin"}.`;
      }
      case "take_screenshot": {
        const shot = await desk.screenshot(true);
        return `Saved the screenshot to ${shot.saved}. [[image:${shot.previewName}]]`;
      }
      case "look_at_screen": {
        const shot = await desk.screenshot(false);
        if (shot.unchanged) return "The screen hasn't changed since your last look (no new picture). If you expected a change, wait a moment and look again.";
        const items = await desk.screenItems();
        return `The screen (${shot.width}×${shot.height} image; click positions use these pixels).${items.length ? `\nIn the window in front (click_on the label, or click the position):\n${items.join("\n")}` : ""} [[image:${shot.previewName}]]`;
      }
      case "point_at":
        return await desk.pointAt({ x: args.x, y: args.y, label: args.label, note: args.note });
      case "drag":
        return await desk.drag(args.x1, args.y1, args.x2, args.y2);
      case "inspect_screen": {
        const shot = await desk.inspect(args.x, args.y, args.width, args.height);
        return `A closer look at that part of the screen (${shot.width}×${shot.height}). [[image:${shot.previewName}]]`;
      }
      case "annotate":
        return desk.annotate(args.marks, Number(args.seconds) || 12);
      case "wait_for_change":
        return await desk.waitForChange(Number(args.seconds) || 5);
      case "wait": {
        const s = Math.max(0.2, Math.min(10, Number(args.seconds) || 1));
        await new Promise((r) => setTimeout(r, s * 1000));
        return `Waited ${s} seconds.`;
      }
      case "click":
        return await desk.click(args.x, args.y, args.button === "right" ? "right" : "left", !!args.double);
      case "click_on":
        return await desk.clickOn(String(args.name ?? ""));
      case "show_numbers": {
        const r = await desk.showNumbers();
        return args.ask && !/^(couldn|no )/i.test(r) ? "Which number?" : r;
      }
      case "pc_control": {
        const a = args as MachineArgs;
        const asks = MACHINE_ASKS[a.action];
        const pilot = cfg.hands.pilot;
        if (asks && !pilot?.dryRun && !(await ctx.approve(asks[0], asks[1], a.action === "empty_bin" ? "risky" : "normal"))) return "Okay, I left it.";
        return await machine({ action: a.action, how: a.how, name: a.name ? String(a.name).slice(0, 80) : undefined, level: num(a.level), change: num(a.change) }, !!pilot?.dryRun);
      }
      case "hide_numbers":
        return desk.hideNumbers();
      case "click_number": {
        const label = desk.numberLabel(args.number);
        if (label && RISKY_LABEL.test(label) && !(await ctx.approve(`Click "${truncate(label, 60)}"`, `Number ${args.number}, in the window in front.`, "risky"))) return "You said no, so I didn't click it.";
        return await desk.clickNumber(args.number, args.button === "right" ? "right" : "left", !!args.double);
      }
      case "type_text":
        return await desk.typeText(String(args.text ?? ""), !!args.enter);
      case "press_keys":
        return await desk.pressKeys(String(args.keys ?? ""));
      case "scroll":
        return await desk.scroll(String(args.direction ?? "down"), args.amount);
      case "list_windows": {
        const list = await desk.listWindows();
        return list.length ? `Open now:\n${list.map((w) => `- ${w}`).join("\n")}` : "No windows are open.";
      }
      case "switch_to_window": {
        const want = String(args.title ?? "").trim();
        if (!want) return "Which window?";
        const list = await windows().catch(() => []);
        const [hit] = matchWindows(want, list);
        if (hit) {
          await desk.stepAside();
          await bringFront(hit);
          return `Switched to ${want}.`;
        }
        // not open yet: open it, if it's an app you have
        const app = Object.keys(cfg.hands.apps).find((k) => k === want.toLowerCase());
        if (app) return await runHand("open_app", { name: app }, ctx);
        return await desk.focusWindow(want);
      }
      case "clipboard": {
        if (args.action === "set") {
          await desk.setClipboard(String(args.text ?? ""));
          return "Copied to the clipboard.";
        }
        const text = await desk.getClipboard();
        return text ? `On the clipboard:\n${truncate(text, 4000)}` : "The clipboard is empty (or holds a picture).";
      }
      case "media_control":
        return await desk.media(String(args.action ?? ""));
      case "draft_email": {
        const subject = String(args.subject ?? "");
        const body = String(args.body ?? "");
        const who = args.to ? resolveContact(String(args.to), cfg.hands.contacts, "email") : null;
        const to = who?.value ?? "";
        if (cfg.hands.mail.length) {
          const acc = account(cfg, args.account);
          const box = await saveDraft(acc, to, subject, body);
          return `Saved the draft in ${acc.label} → ${box}${to ? ` (to ${who!.name})` : ""}. Nothing was sent.`;
        }
        // no account connected: open it as a new message where the user writes email
        const how = cfg.hands.composeWith ?? "gmail";
        const link = composeLink(how, to, subject, body);
        if (link.length > (how === "app" ? 1900 : 7000)) return "That draft is too long to hand over directly. Connect an email account in Settings → Hands → Email, or ask me to save it as a document.";
        await desk.stepAside();
        await openWithSystem(link);
        return `Opened a new message in ${COMPOSE_LABEL[how]} with the draft filled in. Nothing was sent.`;
      }
      case "transcribe_audio": {
        const p = allowed(String(args.path ?? ""), roots);
        const ext = extname(p).toLowerCase();
        const mime = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".webm": "audio/webm" }[ext];
        if (!mime) return "I can transcribe mp3, m4a, wav, ogg and webm recordings.";
        if (statSync(p).size > 25_000_000) return "That recording is over 25 MB, too long to transcribe in one go.";
        const text = await transcribe(cfg, await readFile(p), mime);
        return text ? `Transcript of ${p}:\n${text}` : "I couldn't hear any speech in it.";
      }
      case "system_info": {
        const gb = (n: number) => `${(n / 1e9).toFixed(1)} GB`;
        return `${platform()} ${release()} (${arch()}) on ${hostname()}, ${cpus().length} CPU threads, ${gb(freemem())} free of ${gb(totalmem())} memory, up ${Math.round(uptime() / 3600)} hours.`;
      }
    }
    return `Unknown tool ${name}.`;
  } catch (e) {
    return `Couldn't do that: ${(e as Error).message}.`;
  }
}


const COMPOSE_LABEL = { gmail: "Gmail", outlook: "Outlook on the web", app: "your mail app" } as const;

/**
 * No email account connected: send through the compose window of Gmail, Outlook on the web or
 * the mail app. After the user approves, ADA opens it filled in and presses Send, but only once
 * she can see that compose window in front (never into a chat app or anything else).
 */
async function sendByCompose(cfg: AdaConfig, args: Record<string, any>, gate: (needed: boolean, title: string, detail: string) => Promise<void>): Promise<string> {
  const how = cfg.hands.composeWith ?? "gmail";
  const label = COMPOSE_LABEL[how];
  const who = resolveContact(String(args.to ?? ""), cfg.hands.contacts, "email");
  const to = who.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return `I don't have an email address for "${args.to}". Tell me the address, or add them in Settings › Contacts.`;
  const subject = String(args.subject ?? "");
  const body = String(args.body ?? "");
  const link = composeLink(how, to, subject, body);
  if (link.length > (how === "app" ? 1900 : 7000)) return "That email is too long to send this way. Connect your email account in Settings › Hands › Email and I'll send it directly.";
  await gate(true, `Send email through ${label}`, `To: ${who.name === to ? to : `${who.name} <${to}>`}\nSubject: ${subject}\n\n${body}\n\n(No email account is connected, so ADA opens ${label} with this filled in and presses Send.)`);
  await desk.stepAside();
  await openWithSystem(link);
  const p = cfg.hands.pilot;
  if (p?.dryRun || p?.guide) return `Opened the message to ${who.name} in ${label}, filled in. Dry run or guide mode is on, so I didn't press Send.`;
  let title = "";
  for (let i = 0; i < 16; i++) {
    await new Promise((r) => setTimeout(r, 700));
    title = await desk.frontWindow();
    if (looksLikeCompose(title, how)) break;
  }
  if (!looksLikeCompose(title, how)) return `Opened the message to ${who.name} in ${label}, filled in, but I couldn't see the compose window in front${title ? ` (${title.slice(0, 60)} is)` : ""}, so I didn't press Send. Press Send, or ask me to.`;
  // give the page a moment to put the cursor in the message
  await new Promise((r) => setTimeout(r, how === "app" ? 800 : 2200));
  await desk.pressKeys(sendKeys(how));
  return `Sent to ${who.name} through ${label}: I pressed Send in the compose window. If it's still open, the page wasn't ready; press Send there.`;
}
