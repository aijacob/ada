import { looksLikeUrl } from "../hands/web.js";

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

export function reflexes(text: string, apps: Record<string, string>): Reflex[] {
  const t = strip(text.toLowerCase().replace(/^[a-z]+,\s*/, (m) => (/^(please|hey|ok)/.test(m) ? m : "")));
  const out: Reflex[] = [];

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

  // Open: app, website, or file
  const open = t.match(/^(?:open|launch|start|run|show me|pull up)(?: up)? (?:the |my )?(.{2,100})$/);
  if (open) {
    const what = open[1].replace(/\b(the |an? )?(app|application|program|browser|please|for me|on my (computer|pc|laptop))\b/g, "").replace(/\s+/g, " ").trim();
    const flat = (x: string) => x.replace(/\s+/g, "");
    // "chrome", "google chrome", "chrome browser": a saved app whose name is the request or a whole word of it
    const app =
      Object.keys(apps).find((k) => what === k || flat(what) === flat(k)) ??
      Object.keys(apps).find((k) => new RegExp(`(^|\\s)${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(what));
    if (app) out.push({ name: "open_app", args: { name: app } });
    else {
      const url = looksLikeUrl(what.replace(/^(website |site |page )/, ""));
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
