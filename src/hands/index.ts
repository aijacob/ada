import { arch, cpus, freemem, hostname, platform, release, totalmem, uptime } from "node:os";
import type { AdaConfig } from "../config.js";
import type { ToolDef } from "../providers/types.js";
import { truncate } from "../util/misc.js";
import { describe as describeEvent, getEvents } from "./calendar.js";
import { allowed, findFiles, human, listFolder, readText } from "./files.js";
import { listMail, readMail, sendMail } from "./mail.js";
import { launchApp, openWithSystem, pressSendInWhatsApp } from "./os.js";
import { findContacts, resolveContact } from "./people.js";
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
    description: "Send an email for the user. The user is always shown the draft and must approve it first. Read the draft back to them in your reply.",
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
};

export const HAND_NAMES = Object.keys(HAND_TOOLS);

export interface HandContext {
  config: AdaConfig;
  /** Ask the user. Resolves true only on an explicit yes. */
  approve: (title: string, detail: string) => Promise<boolean>;
}

function account(cfg: AdaConfig, id?: string) {
  const list = cfg.hands.mail;
  if (!list.length) throw new Error("no email account is connected yet (Settings → Hands → Email)");
  return list.find((m) => m.id === id || m.label.toLowerCase() === String(id ?? "").toLowerCase()) ?? list[0];
}

export async function runHand(name: string, args: Record<string, any>, ctx: HandContext): Promise<string> {
  const cfg = ctx.config;
  if (!cfg.hands.enabled) return "Access to the computer is switched off in Settings.";
  const roots = cfg.hands.folders;
  const ask = cfg.hands.ask;
  const gate = async (needed: boolean, title: string, detail: string) => {
    if (needed && !(await ctx.approve(title, detail))) throw new Error("you said no, so I left it");
  };
  try {
    switch (name) {
      case "find_files": {
        const found = findFiles(String(args.query ?? ""), roots, { folderHint: args.folder });
        return found.length ? `Found ${found.length}:\n${found.map((f) => `- ${human(f)}`).join("\n")}` : `Nothing matching "${args.query}" in ${roots.length} allowed folders.`;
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
          const [best] = findFiles(p, roots, { limit: 1 });
          if (!best) return `I couldn't find "${p}" in your folders.`;
          p = best.path;
        }
        const real = allowed(p, roots);
        await gate(ask.open, "Open on your computer", real);
        await openWithSystem(real);
        return `Opened ${real}`;
      }
      case "open_app": {
        const want = String(args.name ?? "").toLowerCase().trim();
        const apps = cfg.hands.apps;
        const key = apps[want] ? want : Object.keys(apps).find((k) => k.includes(want) || want.includes(k));
        if (!key) return `"${want}" isn't in your allowed apps. Allowed: ${Object.keys(apps).join(", ")}.`;
        await gate(ask.open, "Open an app", key);
        await launchApp(apps[key]);
        return `Opened ${key}.`;
      }
      case "open_url": {
        const url = looksLikeUrl(String(args.url ?? ""));
        if (!url) return "That doesn't look like a web address.";
        await gate(ask.open, "Open a website", url);
        await openWithSystem(url);
        return `Opened ${url}`;
      }
      case "web_search": {
        await gate(ask.web, "Search the web", String(args.query));
        const results = await webSearch(String(args.query ?? ""));
        return results.length ? results.map((r, i) => `${i + 1}. ${r.title} (${r.url})\n   ${truncate(r.snippet, 220)}`).join("\n") : "No results.";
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
