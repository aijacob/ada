import { looksLikeUrl } from "../hands/web.js";
import { placeFor } from "../hands/places.js";

/**
 * Reflexes: clear requests ("open my CV", "what's on my calendar tomorrow",
 * "check my email", "search the web for...") recognised without a model.
 * They run before the brain whenever the answering brain can't call tools
 * itself (small local models, the in-window model, the offline brain), and
 * the brain then just has to talk about the result.
 */
export interface Reflex {
  name: string;
  args: Record<string, unknown>;
}

/** Drop the polite and wake-word bits from the front ("hey ada, could you please ..."), however many there are. */
const strip = (s: string) => {
  let x = s.trim().replace(/[.!?]+$/, "");
  for (let i = 0; i < 6; i++) {
    const y = x.replace(/^(please|hey|hi|ok|okay|ada|aida|ayda|can you|could you|would you|will you|i want you to|i need you to|go ahead and|just)[,\s]+/i, "");
    if (y === x) break;
    x = y;
  }
  return x.replace(/\s+(please|for me|now|thanks|thank you)$/i, "").trim();
};

/** Websites by the name people say. */
export const SITES: Record<string, string> = {
  youtube: "https://www.youtube.com",
  gmail: "https://mail.google.com",
  "google mail": "https://mail.google.com",
  google: "https://www.google.com",
  "google maps": "https://www.google.com/maps",
  maps: "https://www.google.com/maps",
  "google drive": "https://drive.google.com",
  drive: "https://drive.google.com",
  "google docs": "https://docs.google.com",
  "google sheets": "https://sheets.google.com",
  "google calendar": "https://calendar.google.com",
  "google meet": "https://meet.google.com",
  linkedin: "https://www.linkedin.com",
  instagram: "https://www.instagram.com",
  facebook: "https://www.facebook.com",
  twitter: "https://x.com",
  x: "https://x.com",
  github: "https://github.com",
  reddit: "https://www.reddit.com",
  wikipedia: "https://www.wikipedia.org",
  netflix: "https://www.netflix.com",
  amazon: "https://www.amazon.com",
  "whatsapp web": "https://web.whatsapp.com",
  "outlook web": "https://outlook.live.com",
  "zoho mail": "https://mail.zoho.com",
  chatgpt: "https://chatgpt.com",
  claude: "https://claude.ai",
  canva: "https://www.canva.com",
  figma: "https://www.figma.com",
  notion: "https://www.notion.so",
};

/** Searching a particular site ("search YouTube for lofi", "Kochi on the map"): its results page. */
const SITE_SEARCH: Record<string, (q: string) => string> = {
  google: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  youtube: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
  amazon: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}`,
  maps: (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  "google maps": (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  "the map": (q) => `https://www.google.com/maps/search/${encodeURIComponent(q)}`,
  wikipedia: (q) => `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`,
  linkedin: (q) => `https://www.linkedin.com/search/results/all/?keywords=${encodeURIComponent(q)}`,
  github: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`,
  reddit: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`,
  "google images": (q) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`,
  images: (q) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`,
  news: (q) => `https://news.google.com/search?q=${encodeURIComponent(q)}`,
};

/** "google flights to kochi", "search youtube for lofi", "play lofi on youtube", "directions to dubai mall". */
function siteSearch(t: string): Reflex | null {
  const names = Object.keys(SITE_SEARCH).sort((a, b) => b.length - a.length).map((n) => n.replace(/ /g, "\\s+")).join("|");
  let m = new RegExp(`^(?:search|look up|find|look for)\\s+(?:on\\s+)?(${names})\\s+(?:for\\s+)?(.{2,120})$`).exec(t);
  if (m) return { name: "open_url", args: { url: SITE_SEARCH[m[1].replace(/\s+/g, " ")](m[2]) } };
  m = new RegExp(`^(?:search(?: for)?|look up|find|look for|play|watch|show me|show)\\s+(.{2,120}?)\\s+(?:on|in)\\s+(${names})$`).exec(t);
  if (m) return { name: "open_url", args: { url: SITE_SEARCH[m[2].replace(/\s+/g, " ")](m[1]) } };
  m = /^(?:google|youtube)\s+(.{2,120})$/.exec(t);
  if (m) return { name: "open_url", args: { url: SITE_SEARCH[t.startsWith("youtube") ? "youtube" : "google"](m[1]) } };
  m = /^(?:directions|navigate|route|how do i get) to (.{2,100})$/.exec(t);
  if (m) return { name: "open_url", args: { url: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(m[1])}` } };
  return null;
}

/** "control shift s" → "ctrl+shift+s"; "windows key" → "win"; "alt f4" → "alt+f4". */
export function spokenKeys(said: string): string | null {
  const MAP: Record<string, string> = { control: "ctrl", ctrl: "ctrl", shift: "shift", alt: "alt", option: "alt", command: "cmd", cmd: "cmd", windows: "win", win: "win", start: "win", enter: "enter", return: "enter", escape: "escape", esc: "escape", tab: "tab", space: "space", spacebar: "space", backspace: "backspace", delete: "delete", del: "delete", up: "up", down: "down", left: "left", right: "right", home: "home", end: "end", "page up": "pageup", "page down": "pagedown", plus: "=", minus: "-" };
  let s = said.toLowerCase().replace(/\b(key|keys|button|and|then|together)\b/g, " ").replace(/[+]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/page up/g, "pageup").replace(/page down/g, "pagedown");
  const parts = s.split(" ").filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const out: string[] = [];
  for (const p of parts) {
    if (MAP[p]) out.push(MAP[p]);
    else if (p === "pageup" || p === "pagedown") out.push(p);
    else if (/^f([1-9]|1[0-2])$/.test(p)) out.push(p);
    else if (/^[a-z0-9]$/.test(p)) out.push(p);
    else return null;
  }
  return out.join("+");
}

export function reflexes(text: string, apps: Record<string, string>): Reflex[] {
  const t = strip(text.toLowerCase().replace(/^[a-z]+,\s*/, (m) => (/^(please|hey|ok)/.test(m) ? m : "")));
  const out: Reflex[] = [];

  // Reminders and timers: "remind me to call mum in 10 minutes", "remind me at 5 pm to stretch", "set a timer for 10 minutes"
  const rem = reminderReflex(text);
  if (rem) return [rem];

  // Keyboard and clicks by voice: "type hello world", "press control s", "click Save"
  const typed = text.trim().match(/^(?:(?:hey |ok )?ada[,\s]+)?(?:please\s+)?(?:type|type in|type out|dictate)[:,]?\s+(.{1,500})$/i);
  if (typed && !/^(a|an|the) (message|email|note|document|letter)\b/i.test(typed[1])) return [{ name: "type_text", args: { text: typed[1].replace(/[.]$/, "") } }];
  const press = t.match(/^(?:press|hit|push)(?: the)? (.{1,40}?)(?: key| keys)?$/);
  if (press) {
    const keys = spokenKeys(press[1]);
    if (keys) return [{ name: "press_keys", args: { keys } }];
  }
  const click = t.match(/^(?:click|tap|press the button|click on|click the)(?: on)?(?: the)? (.{1,60}?)(?: button| link| tab)?$/);
  if (click && !/^(here|there|it|this|that)$/.test(click[1])) return [{ name: "click_on", args: { name: click[1] } }];


  // WhatsApp: "send a whatsapp to Gautham saying I'm late", "whatsapp mum that I landed"
  const wa = text.trim().replace(/[.!]+$/, "").match(/^(?:please\s+)?(?:send\s+(?:a\s+)?(?:whatsapp|message|text)\s+(?:message\s+)?to|whatsapp|message|text)\s+(.+?)\s+(?:on\s+whatsapp\s+)?(?:saying|that says|that|telling (?:him|her|them))[:,]?\s+(.+)$/i);
  if (wa && /whatsapp/i.test(text)) return [{ name: "send_whatsapp", args: { to: wa[1].replace(/\s+on\s+whatsapp$/i, ""), text: wa[2] } }];

  // Email: "email Neha saying ...", "send an email to Gautham about the invoice saying ..."
  const em = text.trim().replace(/[.!]+$/, "").match(/^(?:please\s+)?(?:e-?mail|send\s+(?:an\s+)?e-?mail\s+to|write\s+an\s+e-?mail\s+to)\s+(.+?)(?:\s+about\s+(.+?))?\s+(?:saying|that says|that)[:,]?\s+(.+)$/i);
  if (em) {
    const subject = em[2] ? em[2].charAt(0).toUpperCase() + em[2].slice(1) : em[3].split(/\s+/).slice(0, 6).join(" ");
    return [{ name: "send_email", args: { to: em[1], subject, body: em[3] } }];
  }

  // Screenshots, music and windows
  if (/^(take|grab|capture|save)\s+(a\s+)?(screenshot|screen ?shot|screen grab|picture of (my|the) screen)\b|^screenshot( please)?$/.test(t)) return [{ name: "take_screenshot", args: {} }];
  const mediaMap: [RegExp, string][] = [
    [/^(pause|stop|resume|play)( the)?( music| song| track| spotify| playback)?$/, "play_pause"],
    [/^(next|skip)( the)?( song| track)?$|^skip (this|it)$/, "next"],
    [/^(previous|last|go back a)( song| track)$/, "previous"],
    [/^(turn (it|the volume|the sound) up|volume up|louder)$/, "volume_up"],
    [/^(turn (it|the volume|the sound) down|volume down|quieter|softer)$/, "volume_down"],
    [/^(mute|unmute)( the)?( sound| volume| audio)?$/, "mute"],
  ];
  for (const [re, action] of mediaMap) if (re.test(t)) return [{ name: "media_control", args: { action } }];
  if (/^(what('s| is| are)|which) (open|running)( on my (computer|pc|screen))?$|^(list|show)( me)? (my )?(open )?windows$/.test(t)) return [{ name: "list_windows", args: {} }];
  const sw = t.match(/^(?:switch|go|change) (?:to|over to) (?:my |the )?(.{2,40}?)(?: window| app)?$/);
  if (sw && (/\b(window|app)$/.test(t) || sw[1] in apps)) return [{ name: "switch_to_window", args: { title: sw[1] } }];

  // Calendar
  if (/\b(calendar|schedule|agenda|meetings?|appointments?|events?)\b|\bwhat do i have\b|\bam i free\b|\bwhat's on\b/.test(t) && !/\b(email|mail)\b/.test(t)) {
    const range = /\btomorrow\b/.test(t) ? "tomorrow" : /\b(this|the) week\b|\bweek\b/.test(t) ? "week" : /\bnext\b|\bupcoming\b/.test(t) ? "next" : "today";
    out.push({ name: "calendar", args: { range } });
    return out;
  }

  // Email
  if (/\b(e-?mails?|inbox|mail)\b/.test(t) && /\b(check|any|read|new|unread|got|have|show|latest|what)\b/.test(t) && !/\b(send|write|draft|reply)\b/.test(t)) {
    const from = t.match(/\bfrom ([\w.@ -]{2,40})$/);
    out.push({ name: "check_email", args: { unread: /\b(unread|new)\b/.test(t), ...(from ? { query: from[1].trim() } : {}) } });
    return out;
  }

  // Searching a particular site opens its results in the browser
  const onSite = siteSearch(t);
  if (onSite) return [onSite];

  // Web search
  const search = t.match(/^(?:search|google|look up|look for|find)(?: the web| online| on the internet| the internet)?(?: for)? (.{2,120})$/);
  if (search && (/\b(web|online|internet|google|look up)\b/.test(t) || !/\b(file|folder|document|pdf|photo)\b/.test(t))) {
    if (!/^(my|the) (file|folder|document)/.test(search[1])) {
      out.push({ name: "web_search", args: { query: search[1].replace(/^(on|in) /, "") } });
      return out;
    }
  }

  // Find files
  const find = t.match(/^(?:find|search for|where is|where's|locate)(?: my| the)? (?:file |files |document |folder |photo |pdf )?(?:called |named )?(.{2,80})$/);
  if (find) {
    out.push({ name: "find_files", args: { query: find[1].replace(/\b(on my (computer|pc|laptop))\b/, "").trim() } });
    return out;
  }

  // What's on the screen, as text
  if (/^(what('s| is) (on )?(my|the) screen|what am i looking at|read (my|the) screen|what('s| is) open)$/.test(t)) return [{ name: "describe_screen", args: {} }];

  // Open: app, website, or file
  const open = t.match(/^(?:open|launch|start|run|show me|pull up|go to|visit|browse to|take me to|bring up)(?: up)? (?:the |my )?(.{2,100})$/);
  if (open) {
    const what = open[1].replace(/\b(the |an? )?(app|application|program|browser|please|for me|on my (computer|pc|laptop))\b/g, "").replace(/\s+/g, " ").trim();
    const flat = (x: string) => x.replace(/\s+/g, "");
    // "chrome", "google chrome", "chrome browser": a saved app whose name is the request or a whole word of it
    // places on the computer first: my PC, Downloads, Settings, the Recycle Bin
    const place = placeFor(open[1]);
    if (place) return [{ name: "open_place", args: { place: open[1] } }];
    const app =
      Object.keys(apps).find((k) => what === k || flat(what) === flat(k)) ??
      Object.keys(apps).find((k) => new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(what));
    if (app) out.push({ name: "open_app", args: { name: app } });
    else {
      const site = what.replace(/^(website |site |page )/, "").replace(/\s+(website|site|page|dot com)$/, "");
      const url = looksLikeUrl(site) ?? SITES[site] ?? null;
      if (url) out.push({ name: "open_url", args: { url } });
      else if (/\b(file|folder|document|doc|pdf|photo|picture|cv|resume|invoice|spreadsheet|presentation|deck|notes?|downloads|desktop|documents)\b/.test(what) || /\.\w{2,4}$/.test(what))
        out.push({ name: "open_file", args: { path: what.replace(/\b(file|folder|document)\b/g, "").trim() || what } });
      // anything else that reads like a name: look for an installed app by that name (it asks before launching)
      else if (/^(open|launch|start|run)\b/.test(t) && what && what.split(" ").length <= 3 && !/\b(it|this|that|them|these|those|door|window|mind|up|where|how|what|why|when|a|the)\b/.test(what)) out.push({ name: "open_app", args: { name: what } });
    }
    return out;
  }

  // Bare URL
  const url = looksLikeUrl(t);
  if (url && t.split(/\s+/).length === 1) out.push({ name: "open_url", args: { url } });

  if (/\b(my (computer|pc|laptop|system))\b.*\b(memory|ram|specs?|info|uptime)\b|\bsystem info\b/.test(t)) out.push({ name: "system_info", args: {} });
  return out;
}

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty five": 45, fifty: 50, sixty: 60, ninety: 90, "half an": 0.5, half: 0.5 };
const AMOUNT = "(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty five|forty|fifty|sixty|ninety|half an|half)";
const UNIT = "(seconds?|secs?|minutes?|mins?|hours?|hrs?)";

function minutesOf(n: string, unit: string): number {
  const v = /^\d/.test(n) ? Number(n) : NUM[n.toLowerCase()] ?? NaN;
  if (!Number.isFinite(v) || v <= 0) return NaN;
  if (/^h/i.test(unit)) return v * 60;
  if (/^s/i.test(unit)) return Math.max(1, Math.ceil(v / 60));
  return v;
}

/** "5", "5 pm", "17:30", "5:30 p.m." as HH:MM (24h). */
function clock(h: string, m: string | undefined, ap: string | undefined): string | null {
  let hh = Number(h);
  const mm = Number(m ?? 0);
  if (hh > 23 || mm > 59) return null;
  const pm = ap && /^p/i.test(ap);
  const am = ap && /^a/i.test(ap);
  if (pm && hh < 12) hh += 12;
  if (am && hh === 12) hh = 0;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/** A reminder or timer said in plain words, as a set_reminder call. */
export function reminderReflex(text: string): Reflex | null {
  const t = text.trim().replace(/^(?:(?:hey |ok |okay )?ada[,\s]+)?(?:please\s+|can you\s+|could you\s+)?/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  // timers
  const timer = new RegExp(`^(?:set|start) (?:a |an )?timer for ${AMOUNT} ${UNIT}$|^(?:a )?${AMOUNT} ${UNIT} timer$`, "i").exec(t);
  if (timer) {
    const n = timer[1] ?? timer[3], u = timer[2] ?? timer[4];
    const mins = minutesOf(n, u);
    if (Number.isFinite(mins)) return { name: "set_reminder", args: { text: `Your ${n} ${u.replace(/s$/, "")} timer is done`, in_minutes: mins } };
  }
  if (!/^(?:remind me|set (?:a |an )?reminder)\b/i.test(t)) return null;
  // repeating ("every day", "each Monday", "weekdays") is a routine: the brain sets that up with schedule_task
  if (/\b(every|each|daily|weekly|monthly|weekdays?|weekends?|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays)\b/i.test(t)) return null;
  const body = t.replace(/^(?:remind me|set (?:a |an )?reminder)\s*/i, "");
  const what = (s: string) => s.replace(/^(?:to|that|about|for)\s+/i, "").replace(/^me to\s+/i, "").trim();
  // "... in 10 minutes" / "in 10 minutes ..."
  const rel = new RegExp(`(?:^|\\s)(?:in|after) ${AMOUNT} ${UNIT}(?:\\s|$)`, "i").exec(body);
  if (rel) {
    const mins = minutesOf(rel[1], rel[2]);
    const rest = what((body.slice(0, rel.index) + " " + body.slice(rel.index + rel[0].length)).trim());
    if (Number.isFinite(mins) && rest) return { name: "set_reminder", args: { text: rest, in_minutes: mins } };
  }
  // "... at 5 pm" / "at 17:30 ..." (optionally "tomorrow")
  const abs = /(?:^|\s)at (\d{1,2})(?::(\d{2}))? ?(a\.?m\.?|p\.?m\.?)?(?:\s|$)/i.exec(body);
  if (abs) {
    let time = clock(abs[1], abs[2], abs[3]);
    // "at 5" without am or pm: the next 5 o'clock (the evening one if the morning has passed)
    if (time && !abs[3] && Number(abs[1]) >= 1 && Number(abs[1]) <= 11) {
      const now = new Date();
      const [h, m] = time.split(":").map(Number);
      if (h * 60 + m <= now.getHours() * 60 + now.getMinutes() && (h + 12) * 60 + m > now.getHours() * 60 + now.getMinutes()) time = clock(String(h + 12), abs[2], undefined);
    }
    let rest = (body.slice(0, abs.index) + " " + body.slice(abs.index + abs[0].length)).trim();
    const tomorrow = /\btomorrow\b/i.test(rest);
    rest = what(rest.replace(/\btomorrow\b/i, "").replace(/\s+/g, " ").trim());
    if (time && rest) {
      const args: Record<string, unknown> = { text: rest, time };
      if (tomorrow) {
        const d = new Date(Date.now() + 86_400_000);
        args.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }
      return { name: "set_reminder", args };
    }
  }
  return null;
}
