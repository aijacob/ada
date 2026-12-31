import { homeAsk } from "../hands/home.js";
import { birthdayAsk } from "../platform/birthdays.js";
import { breaksAsk } from "../platform/breaks.js";
import { cheerAsk } from "./cheer.js";
import { newsAsk } from "../world/news.js";
import { undoAsk } from "../hands/undo.js";
import { doneAsk, listAsk, type Lists } from "../platform/lists.js";
import { dayAsk } from "../platform/timeline.js";
import { watchAsk } from "../platform/watch.js";
import { briefAsk } from "./briefing.js";
import { healthAsk } from "../ollie/health.js";
import { worldAsk } from "../world/ask.js";
import { camAsk } from "../home/index.js";
import { eyesAsk } from "../eyes/ask.js";

/**
 * Everyday requests that need no brain: lists, the briefing, the news, your day, page watching, the
 * smart home, undo, and sending something to your phone. Each has to be clearly that request;
 * anything else goes on to the brain.
 */
export interface DayContext {
  lists: Pick<Lists, "find">;
  /** the timeline is being kept */
  timeline: boolean;
  /** Home Assistant is connected, and the names of the things in it */
  home: boolean;
  names: string[];
  /** the last thing ADA did was with a file, a moment ago */
  freshFile: boolean;
  /** said from the paired phone */
  fromPhone: boolean;
  /** a phone is paired */
  phone: boolean;
  /** what the cameras at home are called */
  cams?: string[];
  /** her own camera: off, on, or on with a hand up in front of it */
  camera?: "off" | "on" | "hand";
  /** she has just reminded you of water or a break */
  nudged?: boolean;
  /** she looks after a Discord server */
  discord: boolean;
}

export interface Step {
  name: string;
  args: Record<string, unknown>;
}

const strip = (s: string) => s.trim().replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you )*/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");

export function dayReflex(text: string, c: DayContext): Step | null {
  const u = undoAsk(text);
  if (u === "file" || (u === "maybe" && c.freshFile)) return { name: "undo_last", args: {} };
  if (briefAsk(text)) return { name: "briefing", args: {} };

  const rest = breaksAsk(text, c.nudged);
  if (rest) return { name: "breaks", args: { ...rest } };

  const l = listAsk(text);
  if (l) return { name: "lists", args: { ...l } };
  const done = doneAsk(text);
  if (done && c.lists.find(done, undefined, 0.8)) return { name: "lists", args: { action: "done", query: done } };

  const b = birthdayAsk(text);
  if (b) return { name: "birthdays", args: { ...b } };
  const health = healthAsk(text);
  if (health) return health;
  const cheer = cheerAsk(text);
  if (cheer) return { name: "tell_joke", args: { kind: cheer === "joke" ? "joke" : "motivation" } };

  if (c.discord) {
    const s = strip(text).replace(/’/g, "'");
    if (/^(?:how(?:'s| is)|what(?:'s| is) (?:happening|going on) (?:in|on)|what happened (?:in|on)|check(?: on)?) (?:my|our|the) (?:discord(?: server)?|server|community)(?: (?:doing|today|going|right now))*$/i.test(s)) return { name: "my_server", args: {} };
    const p = /^(?:post|announce|say|write|send)(?: this| a message)? (?:in|on|to) (?:my |our |the )?(?:discord(?: server)?|server)(?:(?:,)? (?:in|channel)(?: the)? #?([\w-]+)(?: channel)?)?\s*[:,]?\s+(?:saying |that )?(.{2,1800})$/is.exec(s) ?? null;
    if (p) return { name: "post_to_server", args: { channel: p[1] ?? "", text: p[2].charAt(0).toUpperCase() + p[2].slice(1) } };
  }

  const outside = /\b(?:door|gate|garden|yard|driveway|porch|garage|balcony|doorbell)\b/i.test(text) || (c.cams ?? []).some((n) => text.toLowerCase().includes(n.toLowerCase()));
  const eyes = outside ? null : eyesAsk(text, c.camera ?? "off");
  if (eyes) return { name: "look_at_picture", args: { ...eyes } };
  const cam = camAsk(text, c.cams ?? []);
  if (cam) return { name: "home_cameras", args: { ...cam } };
  const news = newsAsk(text);
  if (news) return { name: "get_news", args: { ...news } };

  const w = watchAsk(text);
  if (w) return { name: "watch_page", args: { ...w } };
  const world = worldAsk(text);
  if (world) return { name: "world", args: { ...world } };

  if (c.timeline) {
    const t = strip(text).toLowerCase();
    const span = (x: string) => {
      const m = /(?:last|past) (?:(\d+|half an|an) )?(minutes?|hours?)/.exec(x);
      if (!m) return /half an hour/.test(x) ? 30 : 60;
      const n = m[1] === "half an" ? 0.5 : Number(m[1]) || 1;
      return Math.max(1, Math.round(n * (/^h/.test(m[2]) ? 60 : 1)));
    };
    const f = /^(?:forget|delete|erase|wipe) (?:what i (?:did|was doing)|my (?:day )?timeline|my day)(?: (?:in|for|from|of))?(?: the)?(?: (.+))?$/.exec(t);
    if (f) {
      if (!f[1] || /^(?:everything|all of it|all)$/.test(f[1])) return { name: "my_day", args: { forget: "all" } };
      if (/^today$/.test(f[1])) return { name: "my_day", args: { forget: Math.max(1, new Date().getHours() * 60 + new Date().getMinutes()) } };
      if (/^(?:last|past) /.test(f[1])) return { name: "my_day", args: { forget: span(f[1]) } };
    }
    const p = /^(?:pause|stop) (?:my (?:day )?timeline|noting (?:down )?my day|watching what i do)(?: for (.+))?$/.exec(t);
    if (p) return { name: "my_day", args: { pause: p[1] ? (/half an hour/.test(p[1]) ? 30 : (Number(/\d+/.exec(p[1])?.[0]) || 1) * (/hour/.test(p[1]) ? 60 : 1)) : 60 } };
  }
  const d = dayAsk(text);
  // with the timeline off, "what did I do today?" is for the brain, which knows the conversation
  if (d && (c.timeline || d.kind === "spent" || d.kind === "last")) return { name: "my_day", args: { ask: text } };

  const h = homeAsk(text, c.names);
  if (h && (c.home || /\blights?\b|\blamps?\b|\bthermostat\b/i.test(h.command))) return { name: "smart_home", args: { command: h.command } };

  const t = strip(text);
  if (c.phone) {
    const m = /^send (?:me )?(.{2,120}?) to my phone$/i.exec(t) ?? (c.fromPhone ? /^send me (.{2,120})$/i.exec(t) : null);
    if (m && !/\b(?:an? )?(?:e-?mail|message|whatsapp|reminder)\b/i.test(m[1])) {
      if (/screen ?shot|picture of (?:my|the) screen/i.test(m[1])) return { name: "take_screenshot", args: {} };
      const file = m[1].replace(/^(?:my|the|a|that)\s+/i, "").replace(/\s+(?:file|document)$/i, "");
      if (!/^(?:it|this|that|them|something|everything)$/i.test(file)) return { name: "send_to_phone", args: { file } };
    }
  }
  return null;
}
