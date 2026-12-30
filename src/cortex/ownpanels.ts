/**
 * "Open your settings" means ADA's own settings, not the computer's. This finds, in however many
 * words it was said, which of her own windows is meant, and which page of it. Whatever belongs to
 * the computer ("open Windows settings", "open Bluetooth settings") is left for src/hands/places.ts.
 */
export interface OwnPanel {
  /** a panel of her window, as openPanel() knows it */
  panel: string;
  tab?: string;
  say: string;
  close?: boolean;
}

interface Page { re: RegExp; panel: string; tab?: string; name: string; /** only she has one of these: "your" isn't needed */ hers?: boolean }
/** Her pages, the most particular first. */
const PAGES: Page[] = [
  { re: /voice training/, panel: "settings", tab: "voice", name: "my voice settings, with the training", hers: true },
  { re: /troubleshoot(?:ing|er)?|diagnos\w+|debug(?:ging)?|health check|problems?/, panel: "settings", tab: "troubleshoot", name: "Troubleshoot" },
  { re: /discord|server/, panel: "settings", tab: "discord", name: "my Discord settings" },
  { re: /brains?|models?|a\.? ?i\.?|llms?|intelligence|api keys?/, panel: "settings", tab: "brains", name: "my brains", hers: true },
  { re: /gestures?|hand (?:control|signs?|gestures?)|face tracking|(?:web ?)?cam(?:era)?s?/, panel: "camera", name: "my camera settings" },
  { re: /voice|speech|speaking|talking|listening|hearing|ears|wake word|microphone|mic|language/, panel: "settings", tab: "voice", name: "my voice settings" },
  { re: /(?:desktop )?(?:widget|character|figure|avatar|bean ?bag|pets?|cat|corgi|body|outfit)s?|look|appearance|themes?|backgrounds?|mountains?|ring|orb|scenery|display|design/, panel: "look", name: "Look: the characters, the mountains and the ring" },
  { re: /personalit(?:y|ies)|personas?|characters?|studio|scenes?/, panel: "studio", name: "the Studio" },
  { re: /memor(?:y|ies)/, panel: "memory", name: "what I remember", hers: true },
  { re: /mind|neural (?:net|network)s?|learning/, panel: "mind", name: "my mind", hers: true },
  { re: /(?:custom |voice )?commands?|shortcuts?/, panel: "commands", name: "your own commands" },
  { re: /reminders?|automations?|schedules?|scheduled (?:tasks|jobs)|routines?/, panel: "console", tab: "automations", name: "automations" },
  { re: /(?:token |api )?(?:usage|tokens?|costs?|budget)/, panel: "console", tab: "usage", name: "the token usage" },
  { re: /inbox/, panel: "console", tab: "inbox", name: "my inbox" },
  { re: /knowledge(?: base)?/, panel: "console", tab: "knowledge", name: "the knowledge base", hers: true },
  { re: /console|activity|history|sessions?/, panel: "console", name: "the console", hers: true },
  { re: /contacts?|people|address book/, panel: "settings", tab: "contacts", name: "contacts" },
  { re: /apps?|programs?/, panel: "settings", tab: "apps", name: "the apps I can open" },
  { re: /day|news|briefing|feeds?|calendar page/, panel: "settings", tab: "day", name: "the settings for your day" },
  { re: /(?:smart )?home|phone|devices?|cctv/, panel: "settings", tab: "home", name: "home and phone" },
  { re: /agents?|platform|skills?|terminal|specialists?|plugins?|tools|mcp/, panel: "settings", tab: "platform", name: "my platform settings" },
  { re: /hands|permissions?|access|privacy|approvals?|safety|e-?mail|calendars?|whatsapp|files?|mouse|pointer|screen|computer/, panel: "settings", tab: "hands", name: "what I may do on this computer" },
  { re: /about|versions?|updates?|licen[cs]es?/, panel: "settings", tab: "about", name: "the page about me" },
];

const SETTINGS = "(?:settings?|options?|preferences?|config(?:uration)?s?|set ?up|setup page|control panel|menu|page|panel|tab|window)";
/** Her name, and the ways a recogniser writes it down when she is spoken about. */
const HER = "(?:ada|aida|ayda|eda|ida|ader|adda|mint)(?:'?s)?";
const YOUR = `(?:your(?: own)?|you're|yours|you|(?:the |this |that )?${HER}(?: own)?|(?:(?:the|this) )?(?:assistant|app|platform|program|tool)(?:'s)?)`;
/** the computer is named: hers is not meant */
const THE_PC = /\b(?:windows|system|device|pc|computer|laptop|mac(?:book|os)?|os|network|wi-?fi|bluetooth|printer|sound|taskbar)\b/;
const OPENING = /^(?:(?:open|show|see|view|find|bring up|pull up|launch|go to|go into|get to|get into|take me to|jump to|check|access|change|edit|adjust|look at|have a look at|enter|start|display)(?: up)?(?: me)?|(?:where (?:are|is|do i find|can i (?:find|see|change))|how do i (?:open|get to|find|change)))\s+/;
const LEAD = /^(?:(?:hey|hi|hello|ok|okay|so|um+|uh+|well|now|and|please|just|yes|yeah|no)[,\s]+|(?:ada|aida|ayda|mint)[,\s]+|(?:can|could|may|might|shall|should|would|will) (?:i|we|you)(?: please| just| also)?\s+|let(?:'s| us| me)(?: just)?\s+|i(?:'d| would)? (?:want|need|like|wanna|have)(?: you)?(?: to)?\s+|(?:want|need) to\s+|go ahead and\s+|help me(?: to)?\s+|try(?: to)?\s+|be able to\s+)+/;

export function ownPanel(text: string): OwnPanel | null {
  let t = text.toLowerCase().replace(/[’`]/g, "'").replace(/[.!?,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 16) return null;
  t = t.replace(/(?:\s(?:please|for me|now|right now|thanks|thank you|again|quickly|(?<!\b(?:of|for|in|from|the) )ada))+$/, "").replace(LEAD, "").trim();
  if (/^(?:close|hide|shut|exit|leave|get out of)\s/.test(t)) {
    const what = t.replace(/^(?:close|hide|shut|exit|leave|get out of)\s+/, "");
    return new RegExp(`^(?:${YOUR}\\s+)(?:\\w+\\s+){0,2}${SETTINGS}$`).test(what) ? { panel: "", close: true, say: "Closed." } : null;
  }
  // what is wanted: opened, or just named ("your settings", "Ada settings")
  const opened = OPENING.exec(t);
  const what = (opened ? t.slice(opened[0].length) : t).replace(/^(?:up|the|a|to)\s+(?=\S)/, "").replace(/\s+(?:up|open|page|window|panel)$/, "").trim();
  const go = (p: Page): OwnPanel => ({ panel: p.panel, ...(p.tab ? { tab: p.tab } : {}), say: `${/settings\b|^(?:my brains|contacts|automations|your own commands|the apps)/.test(p.name) ? "Here are" : "Here's"} ${p.name}.` });
  const pageOf = (topic: string) => PAGES.find((p) => new RegExp(`^(?:${p.re.source})$`).test(topic.trim()));
  const ALL: OwnPanel = { panel: "settings", say: "Here are my settings." };

  // "your settings", "ada's settings", "settings of ada", "settings for this app"
  if (new RegExp(`^${YOUR}\\s+(?:main |own )?${SETTINGS}$`).test(what) || new RegExp(`^(?:main )?${SETTINGS} (?:of|for|in|inside|from) ${YOUR}$`).test(what)) return ALL;
  // "your voice settings", "ada's camera options", "the settings for your voice"
  let m = new RegExp(`^${YOUR}\\s+(.{2,40}?)\\s+${SETTINGS}$`).exec(what) ?? new RegExp(`^${SETTINGS} (?:of|for|about) ${YOUR}\\s+(.{2,40})$`).exec(what);
  if (m) {
    const p = pageOf(m[1]);
    // "your Bluetooth settings" can only be the computer's; anything else that is "yours" is hers
    return p ? go(p) : THE_PC.test(m[1]) ? null : ALL;
  }
  // the page of something only she has: "open the brain settings", "voice settings", "widget settings"
  m = new RegExp(`^(.{2,40}?)\\s+${SETTINGS}$`).exec(what);
  if (m && !THE_PC.test(m[1])) {
    const p = pageOf(m[1]);
    if (p && (p.hers || /^(?:voice|personality|persona|characters?|gestures?|hand (?:control|gestures?)|widget|desktop widget|bean ?bag|pets?|wake word|agents?|skills?|discord|token|usage|commands?|automations?|troubleshoot\w*)$/.test(m[1]))) return go(p);
  }
  // "open your memory", "show me your brains", "open the studio"
  m = new RegExp(`^${YOUR}\\s+(.{2,40})$`).exec(what);
  if (opened && m && !/^(?:where|how)/.test(t)) {
    const p = pageOf(m[1]);
    if (p && !/^(?:day|look|computer|screen|files?|apps?|programs?|people|phone|home|devices?|e-?mail|whatsapp|calendars?|language|body|cat|cats|pets?|about|problems?|news)$/.test(m[1])) return go(p);
  }
  return null;
}
