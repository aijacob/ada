import { screenAsk } from "./sight.js";
import { profileAsk } from "../hands/profiles.js";
import { SITES } from "./reflexes.js";
import { digits, percent } from "./numbers.js";
import { placeFor } from "../hands/places.js";
import type { MachineArgs } from "../hands/machine.js";

/**
 * Everyday requests the way people really say them: "put Chrome on the left", "it's too bright", "what's my battery
 * at", "text Gautham I'm on my way". Runs before the older whole-phrase commands and hands back one step, or nothing.
 * Each pattern takes the whole sentence, so talk that only mentions these things goes on to the brain. Pure.
 */
export interface SayingContext {
  /** saved apps, by name */
  apps: Record<string, string>;
  /** people in the contacts, by first name, full name and nickname */
  contacts: string[];
}
export interface Saying {
  name: string;
  args: Record<string, unknown>;
}

const POLITE = /^(?:(?:hey|hi|ok|okay|alright|right|so|um+|uh+|well|actually|and|now|please|just|ada|aida|ayda|can you|could you|would you|will you|can we|let's|i want you to|i need you to|i'd like you to|i would like you to|i want to|i need to|i'd like to|i would like to|i wanna|you can|go ahead and|quickly|help me)[,.\s]+)+/;
/** The request without the polite bits around it, in lower case, numbers as digits. */
export function plain(text: string): string {
  let t = text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  t = t.replace(POLITE, "").replace(POLITE, "");
  for (let i = 0; i < 4; i++) t = t.replace(/[,\s]+(?:please|for me|thanks|thank you|right now|now|ada|real quick|quickly|if you can|would you|will you|can you|okay|ok|again)$/, "");
  return digits(t).trim();
}

const pc = (args: MachineArgs): Saying => ({ name: "pc_control", args: { ...args } });
const keys = (k: string): Saying => ({ name: "press_keys", args: { keys: k } });
const mac = process.platform === "darwin";
const MOD = mac ? "cmd" : "ctrl";

const PC = "(?:(?:my |the |this )?(?:computer|pc|laptop|machine|system|mac|macbook|desktop pc))";
const IT = "(?:it|this|that|this one|that one|(?:this|the|that|my|the current|the front) (?:window|app|page|one))";
const SOUND = "(?:the |my )?(?:volume|sound|audio|music volume|speakers?)";
const SCREEN = "(?:the |my )?(?:screen(?: brightness)?|brightness|display(?: brightness)?|monitor)";
const LEVEL = "((?:\\d{1,3}(?:\\s*%| ?per ?cent)?)|half(?:way)?|a quarter|3 quarters|max(?:imum)?|the max(?:imum)?|full|min(?:imum)?|the min(?:imum)?|the lowest|0)";

/** Things that sound like an app name but aren't one. */
const NOT_APP = /^(?:it|this|that|them|these|those|here|there|everything|all|up|down|in|out|off|on|early|late|the (?:shop|store|door|gate|book|deal|case|meeting|account|loop|gap|file|folder|document|tab|curtains?|blinds?|garage|window|windows|page)|my (?:eyes|account|mind|mouth|shop|store|business)|your (?:eyes|mouth|mind)|(?:the |a |my )?(?:tab|window|page|popup|pop-up|dialog))$/;

/** An app you have, or one that is plainly an app. */
function appName(s: string, c: SayingContext): string | null {
  const n = s.replace(/^(?:the|my)\s+/, "").replace(/\s+(?:app|application|program|browser|window|windows)$/, "").trim();
  if (!n || NOT_APP.test(s) || n.split(" ").length > 3) return null;
  if (n in c.apps || Object.keys(c.apps).some((k) => k.replace(/\s+/g, "") === n.replace(/\s+/g, ""))) return n;
  if (/^(?:word|excel|powerpoint|outlook|onenote|teams|edge|chrome|firefox|safari|spotify|whatsapp|telegram|slack|discord|zoom|notepad|calculator|paint|photoshop|illustrator|figma|vs code|visual studio code|file explorer|explorer|settings|task manager|steam|netflix|vlc|acrobat|terminal|photos|camera|skype|notion|obsidian|canva|blender|premiere|after effects|obs|word|google chrome|microsoft \w+)$/.test(n)) return n;
  return /\s(?:app|application|program|browser)$/.test(s) ? n : null;
}
/** Is this one of the people you know? */
function person(s: string, c: SayingContext): string | null {
  const n = s.replace(/^my\s+/, "").trim();
  return c.contacts.find((x) => x.toLowerCase() === n || x.toLowerCase().split(" ")[0] === n) ?? (/^(?:mum|mom|mother|dad|father|wife|husband|brother|sister|boss|son|daughter)$/.test(n) ? n : null);
}

export function saying(text: string, c: SayingContext): Saying | null {
  if (screenAsk(text)) return { name: "describe_screen", args: {} };
  const t = plain(text);
  if (!t || t.length > 300) return null;
  return sound(t) ?? screen(t) ?? win(t, c) ?? system(t) ?? play(t) ?? browse(t) ?? people(text, t, c) ?? note(text, t) ?? alarms(t) ?? open(t, c) ?? weather(t);
}

// ---------------------------------------------------------------- sound and light

function sound(t: string): Saying | null {
  let m = new RegExp(`^(?:set|put|turn|change|make|bring|take|get|keep|lower|raise|drop)?\\s*${SOUND}(?: level)?(?: up| down)?(?: (?:to|at|on|up to|down to))? ${LEVEL}$`).exec(t);
  if (m) {
    const level = percent(m[1].replace(/^the /, ""));
    if (level !== null) return pc({ action: "volume", level });
  }
  m = new RegExp(`^(?:turn|bring|take|put) it (?:up|down) to ${LEVEL}$`).exec(t);
  if (m) return pc({ action: "volume", level: percent(m[1])! });
  if (new RegExp(`^(?:max(?:imum)?|full) (?:volume|sound)$|^(?:turn |put )?${SOUND} (?:all the way up|to the max|at full blast|up all the way)$|^(?:turn|crank) it all the way up$`).test(t)) return pc({ action: "volume", level: 100 });
  m = new RegExp(`^(?:turn |put |bring )?${SOUND} (up|down) by (\\d{1,3})(?:\\s*%| ?per ?cent)?$|^(?:turn|bring) (up|down) ${SOUND} by (\\d{1,3})(?:\\s*%| ?per ?cent)?$`).exec(t);
  if (m) return pc({ action: "volume", change: ((m[1] ?? m[3]) === "up" ? 1 : -1) * Number(m[2] ?? m[4]) });
  if (new RegExp(`^(?:turn |put |switch )?${SOUND} off$|^(?:turn|switch) off ${SOUND}$|^mute(?: (?:it|this|that|everything|${SOUND}|${PC}))?$|^(?:be|go) silent$|^silence (?:it|the computer|everything)$|^(?:kill|cut|stop) ${SOUND}$`).test(t)) return pc({ action: "mute" });
  if (new RegExp(`^(?:turn |put |switch )?${SOUND} (?:back )?on$|^(?:turn|switch) (?:back )?on ${SOUND}$|^un-?mute(?: (?:it|this|that|everything|${SOUND}|${PC}))?$`).test(t)) return pc({ action: "unmute" });
  if (new RegExp(`^(?:what(?:'s| is)|how (?:high|loud) is|check) ${SOUND}(?: level)?(?: at| on| set to)?$|^how loud is it$`).test(t)) return pc({ action: "volume_level" });
  const bit = "(?: a (?:bit|little|little bit|touch|lot|notch)| slightly| some| more| some more| a bit more)?";
  if (new RegExp(`^(?:(?:turn|bring|put|crank) (?:it|${SOUND}) up${bit}|(?:turn|crank) up ${SOUND}${bit}|turn up${bit}|(?:make (?:it|${SOUND}) |${SOUND} |a (?:bit|little) |even )?louder${bit}|(?:raise|increase) ${SOUND}${bit}|${SOUND} up${bit}|(?:it's|that's|this is) (?:(?:way |much |far |a bit )?too|a bit|really|so) (?:quiet|soft|low)|i can(?:'t|not|t) hear (?:it|this|that|the (?:video|music|sound)))$`).test(t))
    return / a lot/.test(t) ? pc({ action: "volume", change: 25 }) : { name: "media_control", args: { action: "volume_up" } };
  if (new RegExp(`^(?:(?:turn|bring|put) (?:it|${SOUND}) down${bit}|turn down ${SOUND}${bit}|turn down${bit}|(?:make (?:it|${SOUND}) |${SOUND} |a (?:bit|little) )?(?:quieter|softer|lower)${bit}|(?:lower|reduce|decrease) ${SOUND}${bit}|${SOUND} down${bit}|(?:it's|that's|this is) (?:(?:way |much |far |a bit )?too|a bit|really|so) loud)$`).test(t))
    return / a lot/.test(t) ? pc({ action: "volume", change: -25 }) : { name: "media_control", args: { action: "volume_down" } };
  return null;
}

function screen(t: string): Saying | null {
  const m = new RegExp(`^(?:set|put|turn|change|make|bring|take|get|lower|raise)?\\s*${SCREEN}(?: up| down)?(?: (?:to|at|on|up to|down to))? ${LEVEL}$`).exec(t);
  if (m && /bright/.test(t)) {
    const level = percent(m[1].replace(/^the /, ""));
    if (level !== null) return pc({ action: "brightness", level });
  }
  const lv = new RegExp(`^(?:set|put|make|turn) ${SCREEN} (?:to |at )?${LEVEL} (?:brightness|bright)$`).exec(t);
  if (lv) {
    const level = percent(lv[1].replace(/^the /, ""));
    if (level !== null) return pc({ action: "brightness", level });
  }
  if (new RegExp(`^(?:max(?:imum)?|full) brightness$|^${SCREEN} (?:all the way up|to the max)$`).test(t)) return pc({ action: "brightness", level: 100 });
  const bit = "(?: a (?:bit|little|little bit|touch|lot|notch)| slightly| more| some more| a bit more)?";
  if (new RegExp(`^(?:make ${SCREEN} (?:a bit |a little )?brighter${bit}|brighten ${SCREEN}${bit}|brighter${bit}|(?:turn|bring) up the brightness${bit}|(?:turn|bring) the brightness up${bit}|(?:raise|increase) the brightness${bit}|brightness up${bit}|(?:${SCREEN} is|it's|this is) too (?:dark|dim)(?: to see| to read)?|i can(?:'t|not|t) see (?:the|my) screen)$`).test(t)) return pc({ action: "brightness", change: / a lot/.test(t) ? 40 : 20 });
  if (new RegExp(`^(?:make ${SCREEN} (?:a bit |a little )?(?:dimmer|darker|less bright)${bit}|dim ${SCREEN}${bit}|dim it${bit}|dimmer${bit}|(?:turn|bring) down the brightness${bit}|(?:turn|bring) the brightness down${bit}|(?:lower|reduce|decrease) the brightness${bit}|brightness down${bit}|(?:${SCREEN} is|it's|this is) (?:way |much )?too bright)$`).test(t)) return pc({ action: "brightness", change: / a lot|way|much/.test(t) ? -40 : -20 });
  if (/^(?:what(?:'s| is)|how) (?:the |my )?(?:screen )?brightness(?: level)?(?: at| set to)?$|^how bright is (?:the|my) screen$/.test(t)) return pc({ action: "brightness_level" });
  if (/^(?:(?:turn|switch|put|set) (?:on |to |it to )?(?:the )?dark (?:mode|theme)(?: on)?|(?:go|use|enable) dark (?:mode|theme)|dark mode(?: on)?|(?:turn|switch) off (?:the )?light (?:mode|theme)|make (?:it|everything) dark)$/.test(t)) return pc({ action: "dark_mode" });
  if (/^(?:(?:turn|switch|put|set) (?:on |to |it to )?(?:the )?light (?:mode|theme)(?: on)?|(?:go|use|enable) light (?:mode|theme)|light mode(?: on)?|(?:turn|switch) (?:off (?:the )?dark (?:mode|theme)|(?:the )?dark (?:mode|theme) off)|dark mode off)$/.test(t)) return pc({ action: "light_mode" });
  return null;
}

// ---------------------------------------------------------------- windows and apps

const WHERE: [RegExp, NonNullable<MachineArgs["how"]>][] = [
  [/^(?:on |to |at |onto )?(?:the |my )?left(?: (?:side|half|hand side))?(?: of (?:the |my )?screen)?$/, "left"],
  [/^(?:on |to |at |onto )?(?:the |my )?right(?: (?:side|half|hand side))?(?: of (?:the |my )?screen)?$/, "right"],
  [/^(?:on |to |at |in )?(?:the )?top(?: half)?(?: of (?:the |my )?screen)?$/, "top"],
  [/^(?:on |to |at |in )?(?:the )?bottom(?: half)?(?: of (?:the |my )?screen)?$/, "bottom"],
  [/^(?:on |to |in )?(?:the )?(?:middle|centre|center)(?: of (?:the |my )?screen)?$/, "center"],
  [/^(?:on |to |onto )?(?:the |my )?(?:other|second|next) (?:screen|monitor|display)$/, "other_screen"],
];

function win(t: string, c: SayingContext): Saying | null {
  // everything at once
  if (/^(?:minimi[sz]e|hide) (?:everything|all(?: (?:the |my )?windows)?|all of (?:them|it))$|^(?:show|clear|go to|take me to) (?:me )?(?:the |my )?desktop$/.test(t)) return keys(mac ? "f11" : "win+d");
  if (/^(?:show (?:me )?(?:all )?(?:my |the )?(?:open )?(?:windows|apps)|task view|see all (?:my )?windows)$/.test(t) && !/^show me (?:my |the )?open/.test(t)) return /open/.test(t) ? { name: "list_windows", args: {} } : keys(mac ? "ctrl+up" : "win+tab");
  if (/^(?:what(?:'s| is| are)|which|tell me what(?:'s| is)|what do i have) (?:apps |windows |programs |things )?(?:are |is |do i have )?(?:currently )?(?:open|running)(?: right now| at the moment)?(?: on (?:my|the) (?:computer|pc|screen|laptop))?$|^(?:list|show me) (?:my |the )?open (?:windows|apps)$/.test(t)) return { name: "list_windows", args: {} };

  let m = new RegExp(`^(minimi[sz]e|maximi[sz]e|close|shut|hide|restore|enlarge)(?: ${IT})?(?: down)?$`).exec(t);
  if (m) {
    const how = /^min|hide/.test(m[1]) ? "minimize" : /^max|enl/.test(m[1]) ? "maximize" : m[1] === "restore" ? "restore" : "close";
    if (t !== "hide" && t !== "shut" && t !== "close") return pc({ action: "window", how });
  }
  if (new RegExp(`^get rid of ${IT}$`).test(t) && /window|app/.test(t)) return pc({ action: "window", how: "close" });
  if (new RegExp(`^make ${IT} (?:bigger|larger|big|as big as (?:possible|it goes))$`).test(t)) return pc({ action: "window", how: "maximize" });
  if (new RegExp(`^make ${IT} smaller$`).test(t)) return pc({ action: "window", how: "restore" });
  if (new RegExp(`^make ${IT} (?:the )?full ?screen$|^(?:put|go) ${IT} (?:in|to|into) full ?screen$|^(?:exit|leave|get out of) full ?screen(?: mode)?$`).test(t)) return keys(mac ? "ctrl+cmd+f" : "f11");

  m = /^(?:put|move|snap|place|send|drag|shift|stick|throw|pin)\s+(.{2,40}?)\s+((?:on|to|at|onto|in)?\s*(?:the |my )?(?:left|right|top|bottom|middle|centre|center|other|second|next)\b.*)$/.exec(t);
  if (m) {
    const how = WHERE.find(([re]) => re.test(m![2].trim()))?.[1];
    if (how) {
      if (new RegExp(`^${IT}$`).test(m[1])) return pc({ action: "window", how });
      const app = appName(m[1], c);
      if (app) return pc({ action: "window", how, name: app });
    }
  }
  m = /^snap (left|right)$/.exec(t);
  if (m) return pc({ action: "window", how: m[1] as "left" });

  m = /^(minimi[sz]e|maximi[sz]e|hide) (.{2,40})$/.exec(t);
  if (m) {
    const app = appName(m[2], c);
    if (app) return pc({ action: "window", how: /^max/.test(m[1]) ? "maximize" : "minimize", name: app });
  }
  m = /^(?:close|quit|exit|kill|stop|shut down|shut|close down|get rid of|end) (.{2,40}?)(?: down)?$/.exec(t);
  if (m && !new RegExp(`^${PC}$`).test(m[1])) {
    const app = appName(m[1], c);
    // "stop spotify" may well mean the music: that's for the media keys
    if (app && !(t.startsWith("stop ") && /spotify|youtube|music/.test(app))) return pc({ action: "close_app", name: app });
  }
  m = /^(?:switch(?: over)? to|go(?: back)? to|bring up|bring back|bring|jump to|show me|back to|focus(?: on)?|pull up)\s+(.{2,40}?)(?: (?:to the front|up|back|forward))?$/.exec(t);
  if (m) {
    const windowed = /\s(?:window|app)$/.test(m[1]);
    const app = appName(m[1], c);
    if (app && (windowed || !(app in SITES) || app in c.apps) && !/^(?:show me|pull up)/.test(t)) return { name: "switch_to_window", args: { title: app } };
  }
  return null;
}

// ---------------------------------------------------------------- the computer

function system(t: string): Saying | null {
  if (new RegExp(`^lock(?: up)? (?:${PC}|(?:my |the )?screen|it)$|^lock screen$`).test(t)) return pc({ action: "lock" });
  if (new RegExp(`^(?:put|send) (?:${PC}|it) to sleep$|^sleep (?:mode|${PC})$|^(?:make ${PC} )?go to sleep mode$|^suspend(?: ${PC})?$`).test(t)) return pc({ action: "sleep" });
  if (/^(?:turn|switch) (?:off (?:my |the )?(?:screen|monitor|display)|(?:my |the )?(?:screen|monitor|display) off)$|^screen off$/.test(t)) return pc({ action: "screen_off" });
  if (new RegExp(`^(?:cancel|stop|abort|don't) (?:the |that )?(?:shut ?down|shutting down|restart|restarting|reboot)$|^(?:don't|do not) (?:shut down|restart|turn off)(?: ${PC})?$`).test(t)) return pc({ action: "cancel_shutdown" });
  if (new RegExp(`^(?:shut ?down|power off|turn off|switch off|power down)(?: ${PC})$|^(?:turn|switch|shut|power) ${PC} (?:off|down)$|^shut ?down(?: windows)?$|^power off$`).test(t)) return pc({ action: "shut_down" });
  if (new RegExp(`^(?:restart|reboot)(?: ${PC}| windows)?$|^turn ${PC} off and (?:back )?on(?: again)?$`).test(t)) return pc({ action: "restart" });
  if (new RegExp(`^(?:log|sign) (?:me )?(?:out|off)(?: of (?:${PC}|windows))?$`).test(t)) return pc({ action: "sign_out" });
  if (/^empty (?:out )?(?:the |my )?(?:recycle bin|trash|bin|trash can)$/.test(t)) return pc({ action: "empty_bin" });
  let m = /^(?:turn|switch) (on|off) (?:the |my )?(wi-?fi|bluetooth)$|^(?:turn|switch) (?:the |my )?(wi-?fi|bluetooth) (on|off)$|^(enable|disable) (?:the |my )?(wi-?fi|bluetooth)$|^(wi-?fi|bluetooth) (on|off)$|^(connect|disconnect) (?:the |my )?(bluetooth)$/.exec(t);
  if (m) {
    const kind = [m[2], m[3], m[6], m[7], m[10]].find(Boolean)!.startsWith("b") ? "bluetooth" : "wifi";
    const on = [m[1], m[4], m[5], m[8], m[9]].some((x) => x === "on" || x === "enable" || x === "connect");
    return pc({ action: `${kind}_${on ? "on" : "off"}` as MachineArgs["action"] });
  }
  if (new RegExp(`^(?:how much |what(?:'s| is) (?:the |my )?|check (?:the |my )?|how(?:'s| is) (?:the |my )?|what percent(?:age)? is (?:the |my )?)(?:laptop |computer )?battery(?: life| level| percentage)?(?: do i have| have i got| is left| left| at| on| like| doing| looking)*$|^(?:is (?:${PC}|it) (?:charging|plugged in))$|^battery(?: level| status| percentage)?$|^how long (?:will|does) (?:the |my )?battery last$`).test(t)) return pc({ action: "battery" });
  if (new RegExp(`^how much (?:free |disk |hard drive )?(?:space|storage)(?: space)?(?: (?:is|do i have|have i got|is there))*(?: left| free| available)*(?: (?:on|in) (?:${PC}|(?:my |the )?(?:drive|disk|hard drive|c drive)))?$|^(?:check )?(?:my |the )?(?:disk|storage) space$|^(?:is|how full is) (?:my |the )?(?:disk|hard drive|hard disk|drive|computer|storage|pc|laptop)(?: (?:almost |getting )?full)?$`).test(t)) return pc({ action: "storage" });
  if (/^(?:what(?:'s| is)|show(?: me)?|tell me) (?:my |the |this computer's )?(?:local )?ip(?: address)?$|^(?:what|which) (?:wi-?fi|network|internet)(?: network)? (?:am i|is this|are we)(?: (?:on|using|connected to))?$|^what(?:'s| is) (?:my |the )?(?:wi-?fi|network)(?: name| called)$|^am i (?:online|connected)(?: to (?:the )?(?:internet|wi-?fi))?$/.test(t)) return pc({ action: "network" });
  return null;
}

// ---------------------------------------------------------------- music, keys, the browser

const YT = (q: string): Saying => ({ name: "open_url", args: { url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` } });
function play(t: string): Saying | null {
  const media = (action: string): Saying => ({ name: "media_control", args: { action } });
  const THING = "(?:it|this|that|(?:the |my |this |that |some |any )?(?:music|song|songs|track|video|movie|film|podcast|spotify|playback|tunes))";
  if (new RegExp(`^(?:play|resume|unpause|continue|start|put on|carry on|keep)(?: (?:playing(?: )?)?${THING}| playing)?$`).test(t) && !/^(?:continue|start|carry on|put on|keep|start (?:it|this|that)|keep (?:it|this|that|.*)|carry on (?:it|this|that)|continue (?:it|this|that))$/.test(t.replace(/^keep playing.*$/, "play"))) return media("play_pause");
  if (new RegExp(`^(?:pause|stop playing|stop)(?: ${THING})$|^pause$|^stop playing$`).test(t) && !/^stop (?:it|this|that)$/.test(t)) return media("play_pause");
  if (/^(?:skip|next)(?: (?:it|this|that|(?:this |the |to the )?(?:next )?(?:song|track|one|video)))?$|^(?:play|go to) the next (?:one|song|track|video)$|^(?:i don't like|i hate) this (?:song|one)$/.test(t) && t !== "next") return media("next");
  if (/^(?:play |go to |go back to )?(?:the )?(?:previous|last) (?:one|song|track|video)$|^(?:play|start) (?:that|this|the song|it) again$|^go back a (?:song|track)$/.test(t)) return media("previous");
  let m = /^(?:play|put on|find|search(?: for)?) (.{2,80}?) on spotify$|^spotify (.{2,80})$/.exec(t);
  if (m) return { name: "open_url", args: { url: `https://open.spotify.com/search/${encodeURIComponent(m[1] ?? m[2])}` } };
  m = /^(?:play|put on|listen to|i want to hear) (?:some |a bit of |something by |songs by |music by |the song |a song by |a song called )?(.{2,60})$/.exec(t);
  if (m) {
    // music by its kind or its maker; "play devil's advocate", "play a game", "play the interviewer" are not songs
    const genre = /^(?:jazz|lofi|lo-fi|lo fi|classical(?: music)?|rock|pop|hip hop|rap|r&b|blues|country|techno|house|edm|metal|reggae|k-?pop|bollywood|malayalam|hindi|tamil|arabic|chill|relaxing|calm|sleep|study|workout|gym|party|ambient|piano|guitar|rain|white noise|nature|focus)(?: (?:music|songs?|sounds?|beats|hits|playlist))*$/.test(m[1]);
    const asked = /^(?:play |put on )(?:something by|songs by|music by|the song|a song by|a song called)\b|\b(?:song|songs|music|playlist|album)$/.test(t);
    if (genre || asked) return YT(/music|song|sounds|beats|noise|playlist/.test(m[1]) ? m[1] : `${m[1]} music`);
  }
  return null;
}

function browse(t: string): Saying | null {
  if (/^(?:keep (?:on )?scrolling|scroll(?: on| more| some more)?|(?:scroll |go |move )?further down|(?:go |move )down(?: a (?:bit|little))?|show me more)$/.test(t)) return { name: "scroll", args: { direction: "down", amount: 5 } };
  if (/^(?:(?:go |move )up(?: a (?:bit|little))?|(?:scroll |go )?further up|scroll back(?: up)?)$/.test(t)) return { name: "scroll", args: { direction: "up", amount: 5 } };
  const table: [RegExp, string][] = [
    [/^(?:refresh|reload)(?: (?:it|this|that))$/, mac ? "cmd+r" : "f5"],
    [/^take me back$|^(?:go |take me )?back(?: a page| one page| to the (?:last|previous) (?:page|one)| again)$|^(?:the )?(?:last|previous) page$/, mac ? "cmd+[" : "alt+left"],
    [/^(?:go )?forward (?:a page|one page|again)$/, mac ? "cmd+]" : "alt+right"],
    [/^copy (?:all(?: of it)?|everything)$/, `${MOD}+a then ${MOD}+c`],
    [/^paste (?:it |that |this )?(?:here|in(?: here| there)?|there)$/, `${MOD}+v`],
    [/^(?:select|highlight) (?:all(?: of (?:it|this|that|them))?|everything|the (?:whole|entire) (?:thing|page|document))$/, `${MOD}+a`],
    [/^print(?: (?:it|this|that|this page|the page|this document|the document))?$/, `${MOD}+p`],
    [/^zoom in(?: a (?:bit|little|lot)| more| some more)$|^make (?:the )?(?:text|font|writing|words|letters|page|this page) (?:bigger|larger)$/, `${MOD}+=`],
    [/^zoom out(?: a (?:bit|little|lot)| more| some more)$|^make (?:the )?(?:text|font|writing|words|letters|page|this page) smaller$/, `${MOD}+-`],
    [/^(?:open )?(?:a )?(?:new )?(?:private|incognito)(?: (?:tab|window))$/, `${MOD}+shift+n`],
    [/^(?:open )?(?:my |the )?(?:browser |browsing )?history$/, mac ? "cmd+y" : "ctrl+h"],
    [/^(?:bookmark|favou?rite) (?:this|it|that|this page|the page)$/, `${MOD}+d`],
    [/^(?:open )?(?:the )?(?:emoji|emojis)(?: (?:picker|keyboard|panel))?$/, mac ? "ctrl+cmd+space" : "win+."],
    [/^(?:open )?(?:the )?clipboard history$/, "win+v"],
    [/^(?:reopen|bring back|restore|open) (?:the |that )?(?:tab i (?:just )?closed|closed tab|last (?:closed )?tab)$/, `${MOD}+shift+t`],
  ];
  for (const [re, k] of table)
    if (re.test(t)) {
      if (k.includes(" then ")) return keys(k.split(" then ")[1]);
      return keys(k);
    }
  if (/^(?:take a )?(?:screen ?shot|screen ?grab|snapshot|picture)(?: of)? (?:this|that|it|my screen|the screen|everything|this page|the page)$|^capture (?:this|the screen|my screen)$/.test(t)) return { name: "take_screenshot", args: {} };
  if (/^(?:what(?:'s| is)|read(?: me)?(?: what(?:'s| is))?|tell me what(?:'s| is)|describe(?: what(?:'s| is))?) (?:on )?(?:my|the|this) (?:screen|page|window)$|^what (?:am i looking at|does (?:it|this|the screen|this page) say|can you see(?: on (?:my|the) screen)?|do you see(?: on (?:my|the) screen)?)$|^what(?:'s| is) this(?: on (?:my|the) screen)?$/.test(t)) return { name: "describe_screen", args: {} };
  // which of them? put the numbers up, and the next word picks one
  if (/^(?:click|open|choose|pick|select|press|go to|tap)(?: on)? (?:the )?(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|fifth|last|top|next) (?:link|result|one|video|item|option|button|thing|picture|image|post|email)$/.test(t)) return { name: "show_numbers", args: { ask: true } };
  const press = /^(?:press|hit|push|click|tap|use)(?: on)? (?:the )?(.{2,40}?) (button|link|icon|option|checkbox|menu)$/.exec(t);
  if (press && !/^(?:it|this|that|first|second)$/.test(press[1])) return { name: "click_on", args: { name: press[1] } };
  return null;
}

// ---------------------------------------------------------------- people, notes, alarms

function people(text: string, t: string, c: SayingContext): Saying | null {
  const raw = text.trim().replace(/[.!]+$/, "");
  // the words sent keep the capitals they were written with
  const tail = (s: string) => {
    const i = raw.toLowerCase().lastIndexOf(s.toLowerCase());
    return i >= 0 ? raw.slice(i) : s;
  };
  const APP = "(?: on whatsapp| by whatsapp| over whatsapp| through whatsapp)?";
  let m = new RegExp(`^(?:send|write|drop|shoot)(?: a| an)?(?: quick)? (?:whatsapp(?: message)?|message|text(?: message)?) to (.{2,30}?)${APP}(?: saying| that says| that| to say| telling (?:him|her|them)(?: that)?|:|,) (.{2,600})$`).exec(t);
  m ??= new RegExp(`^(?:tell|let) (.{2,30}?)(?: know)? on whatsapp(?: that| to|:|,)? (.{2,600})$`).exec(t);
  if (m) {
    const who = person(m[1], c);
    if (who || /whatsapp/.test(t)) return { name: "send_whatsapp", args: { to: who ?? m[1], text: sentence(tail(m[2])) } };
  }
  // "text gautham i'm on my way": only for someone who is in the contacts
  m = /^(?:text|message|whatsapp|ping|send)\s+(.+)$/.exec(t);
  if (m) {
    const words = m[1].split(" ");
    for (const n of [3, 2, 1]) {
      const who = person(words.slice(0, n).join(" "), c);
      const rest = words.slice(n).join(" ").replace(/^(?:on whatsapp |a message |a text )?(?:saying |to say |that |and say |and tell (?:him|her|them) (?:that )?|: ?|, ?)?/, "");
      if (who && rest.split(" ").length >= 1 && rest.length > 1 && !(t.startsWith("send") && !/saying|to say|that /.test(t))) return { name: "send_whatsapp", args: { to: who, text: sentence(tail(rest)) } };
    }
  }
  m = /^(?:any|do i have any|have i got any|did i get any|are there any|show me|read me|check(?: for)?)(?: new| unread)? (?:e-?mails?|mail) from (.{2,40})$/.exec(t);
  if (m) return { name: "check_email", args: { query: m[1] } };
  return null;
}
const sentence = (s: string) => s.trim().replace(/^\p{L}/u, (x) => x.toUpperCase()).replace(/\bi\b(?=['\s])/g, "I");

function note(text: string, t: string): Saying | null {
  const m = /^(?:take a (?:quick )?note|make a (?:quick )?note|note(?: down| this down| that down)?|write (?:this|that|it) down|write down|jot (?:this |that )?down|add a note|new note)(?: that| of| saying|:|,)?\s+(.{3,600})$/.exec(t);
  if (m && !/^(?:how|why|what|when|where|the (?:difference|time))\b/.test(m[1])) {
    const i = text.toLowerCase().indexOf(m[1].slice(0, 12));
    return { name: "lists", args: { action: "add", list: "notes", items: [sentence((i >= 0 ? text.slice(i) : m[1]).replace(/[.!]+$/, ""))] } };
  }
  if (/^(?:what(?:'s| is| are)|read(?: me)?|show(?: me)?|open|check|tell me) (?:in |on )?my notes$|^my notes$/.test(t)) return { name: "lists", args: { action: "show", list: "notes" } };
  return null;
}

function clock(h: number, m: number, ap: string | undefined, now: Date): string {
  if (/^p/.test(ap ?? "") && h < 12) h += 12;
  else if (/^a/.test(ap ?? "") && h === 12) h = 0;
  return `${String(h % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
/** "7", "6 30 am", "half past six", "quarter to eight": HH:MM. An alarm with no am or pm means the morning, unless it says tonight. */
export function alarmTime(s: string, now = new Date()): string | null {
  const x = digits(s.toLowerCase()).replace(/o'?clock/, "").replace(/\bin the morning\b/, "am").replace(/\bin the (?:afternoon|evening)\b|\bat night\b|\btonight\b/, "pm").replace(/\b([ap])\.? ?m\b\.?/, "$1m").replace(/\s+/g, " ").trim();
  if (x === "noon" || x === "midday") return "12:00";
  if (x === "midnight") return "00:00";
  let m = /^(half|quarter|a quarter|\d{1,2}) (past|to) (\d{1,2})(?: (am|pm))?$/.exec(x);
  if (m) {
    const mins = /half/.test(m[1]) ? 30 : /quarter/.test(m[1]) ? 15 : Number(m[1]);
    const h = Number(m[3]);
    if (h > 12 || mins > 59) return null;
    return m[2] === "past" ? clock(h, mins, m[4], now) : clock((h + 11) % 12 || 12, 60 - mins, m[4], now);
  }
  m = /^(\d{1,2})(?:[: .](\d{2}))?(?: ?(am|pm))?$/.exec(x);
  return m && Number(m[1]) < 24 && Number(m[2] ?? 0) < 60 ? clock(Number(m[1]), Number(m[2] ?? 0), m[3], now) : null;
}

function alarms(t: string): Saying | null {
  // "wake me in 20 minutes", and what the snooze button says
  const soon = /^(?:wake me(?: up)?|get me up|ring|set an alarm) (?:again )?in (half an hour|(?:\d+|an?) (?:minutes?|mins?|hours?|hrs?))(?: for (.{2,80}))?$/.exec(digits(t));
  if (soon) {
    const n = /^half/.test(soon[1]) ? 30 : (Number.parseInt(soon[1]) || 1) * (/h(?:ou)?rs?$/.test(soon[1]) ? 60 : 1);
    return { name: "set_reminder", args: { text: soon[2] ? soon[2].replace(/^./, (c) => c.toUpperCase()) : "Time to get up", in_minutes: n, alarm: true } };
  }
  let m = /^(?:set (?:an? |my )?alarm(?: clock)?(?: for| at)?|wake me(?: up)?(?: at)?|alarm (?:for|at)|get me up at) (.{1,40})$/.exec(t);
  if (m) {
    const tomorrow = /\btomorrow\b/.test(m[1]);
    const time = alarmTime(m[1].replace(/\s*\b(?:tomorrow(?: morning)?|today)\b\s*/g, (x) => (/morning/.test(x) ? " am" : "")).trim());
    if (time) return { name: "set_reminder", args: { text: /^wake|^get me up/.test(t) ? "Time to get up" : "Your alarm", time, alarm: true, ...(tomorrow ? { tomorrow: true } : {}) } };
  }
  const U = "(seconds?|secs?|minutes?|mins?|hours?|hrs?)";
  m = new RegExp(`^(?:(?:set|start|put on|give me|make)(?: me)? (?:a |an |another )?)?(?:timer(?: for| of)? (\\d+(?:\\.\\d+)?|a|an|half an) ${U}|(\\d+(?:\\.\\d+)?|a|an|half an|half a) ${U} timer)(?: and (\\d+) seconds)?$`).exec(t);
  if (m) {
    const [n, u] = [m[1] ?? m[3], m[2] ?? m[4]];
    const v = /^half/.test(n) ? 0.5 : /^an?$/.test(n) ? 1 : Number(n);
    const mins = (/^h/.test(u) ? v * 60 : /^s/.test(u) ? v / 60 : v) + (m[5] ? Number(m[5]) / 60 : 0);
    const label = `${n === "a" || n === "an" ? "one" : n} ${u.replace(/^(sec|min|hr)s?$/, (x) => ({ sec: "second", min: "minute", hr: "hour" })[x.replace(/s$/, "")]!).replace(/s$/, "")}`;
    if (mins > 0 && mins < 24 * 60) return { name: "set_reminder", args: { text: `Your ${label} timer is done`, in_minutes: mins } };
  }
  if (/^(?:how (?:long|much time)(?: is| do i have)? left(?: on (?:my|the) timer)?|how(?:'s| is) (?:my|the) timer(?: doing)?|(?:check|what(?:'s| is) on) (?:my|the) timer|how long (?:is |do i have )?left on (?:my|the) timer)$/.test(t)) return { name: "reminders", args: { action: "timer" } };
  if (/^(?:what|which|show me|list|read me|do i have any|tell me)(?: are)?(?: my| the)?(?: upcoming)? (?:reminders|alarms|timers)(?: (?:do i have(?: set)?|are (?:set|there|on)|set|have i (?:got|set)))?$|^my reminders$|^what did i ask you to remind me(?: of| about)?$/.test(t)) return { name: "reminders", args: { action: "list" } };
  m = /^(?:cancel|stop|delete|remove|turn off|forget|clear)(?: my| the| all my| all the| all)?(?: (last))? (timer|alarm|reminder|reminders|timers|alarms)(?: (?:to|about|for|at) (.{2,80}))?$/.exec(t);
  if (m) return { name: "reminders", args: { action: "cancel", kind: m[2].replace(/s$/, ""), ...(m[3] ? { query: m[3] } : {}), ...(/^\w+ all|s$/.test(t.replace(m[3] ?? "", "")) && /s$/.test(m[2]) ? { all: true } : {}) } };
  return null;
}

// ---------------------------------------------------------------- opening things

function open(t: string, c: SayingContext): Saying | null {
  // "open Chrome with my work profile" is not just "open Chrome"
  const p = profileAsk(t.replace(/^(?:can|could|may|let) (?:i|me) (?:have |get )?/, ""));
  if (p) return { name: "open_browser_profile", args: { ...(p.action === "open" ? { profile: p.profile } : {}), ...(p.browser ? { browser: p.browser } : {}), ...(p.always ? { always: true } : {}) } };
  let m = /^(?:open(?: up)?|launch|start(?: up)?|run|fire up|load(?: up)?|boot up|get)\s+(.{2,60}?)(?: up| open)?$/.exec(t);
  if (m) {
    const what = m[1].replace(/^(?:the|my)\s+/, "");
    if (placeFor(what) && !/^(?:start|get) /.test(t)) return { name: "open_place", args: { place: what } };
    const app = appName(m[1], c);
    if (app && !(app in SITES && !(app in c.apps)) && !/^get /.test(t)) return { name: "open_app", args: { name: app } };
    if (/ settings$/.test(what) && placeFor("settings")) return { name: "open_place", args: { place: placeFor(what) ? what : "settings" } };
  }
  // a file by what it is: "find my cv", "where's the invoice from december"
  m = /^(?:find|where(?:'s| is| did i (?:put|save))|locate|look for|search (?:my (?:files|computer|pc|documents) )?for)\s+(?:me )?((?:my|the|that|a)\s+.{2,80})$/.exec(t);
  if (m && /\b(?:cv|resume|résumé|file|files|document|doc|pdf|folder|photo|photos|picture|pictures|screenshot|spreadsheet|sheet|presentation|slides|deck|invoice|receipt|contract|letter|report|proposal|certificate|passport|passport scan|passport copy|statement|scan|recording|video i|notes? (?:from|about|on))\b/.test(m[1]))
    return { name: "find_files", args: { query: m[1].replace(/^(?:my|the|that|a)\s+/, "").replace(/\b(?:file|files|document|that|which|i (?:made|wrote|saved|downloaded|got|worked on|created)|on my (?:computer|pc|laptop))\b/g, " ").replace(/\s+/g, " ").trim() } };
  return null;
}

function weather(t: string): Saying | null {
  if (/^(?:how(?:'s| is) (?:the )?weather(?: (?:looking|today|outside|out there|like))*)$/.test(t)) return { name: "get_weather", args: { day: "today" } };
  if (/^(?:do i need|should i (?:take|bring|carry)|will i need) (?:an umbrella|a (?:jacket|coat|raincoat))(?: today| tomorrow)?$|^(?:how (?:hot|cold|warm) is it|is it (?:hot|cold|raining|sunny|windy))(?: outside| out| today| out there| outside today)?$/.test(t)) return { name: "get_weather", args: { day: /tomorrow/.test(t) ? "tomorrow" : "today" } };
  return null;
}

// ---------------------------------------------------------------- the words you have selected

export interface SelectionAsk {
  /** what to do with the selected words, for the brain */
  task: string;
  /** put the answer where the words were */
  replace: boolean;
  /** just read them out */
  read?: boolean;
}

/** "fix the grammar in this", "translate this to Arabic", "summarise this", "read this out loud". */
export function selectionAsk(text: string): SelectionAsk | null {
  const t = plain(text).replace(/ and (?:replace|put|paste) it(?: back| here| in(?: place)?| there)?$/, " @replace");
  const back = / @replace$/.test(t);
  const s = t.replace(/ @replace$/, "");
  const X = "(?:this|that|it|these|the selected (?:text|words|bit|part)|the selection|the highlighted (?:text|words|bit|part)|what i(?:'ve| have)? (?:selected|highlighted)|this (?:text|paragraph|sentence|email|message|section|part|bit))";
  if (new RegExp(`^read (?:me )?(?:${X})(?: out)?(?: loud| aloud)?(?: to me| for me)?$|^read (?:out|aloud) ${X}$`).test(s)) return { task: "", replace: false, read: true };
  let m = new RegExp(`^translate (?:${X} )?(?:in)?to ([a-z]+(?: \\([a-z]+\\))?)$|^(?:put|say|write) ${X} in(?:to)? ([a-z]+)$`).exec(s);
  if (m && /^(?:arabic|english|german|french|spanish|hindi|malayalam|tamil|urdu|italian|portuguese|dutch|russian|chinese|mandarin|japanese|korean|turkish|farsi|persian|bengali|telugu|kannada|marathi|punjabi|polish|swedish|greek|hebrew|indonesian|thai|vietnamese|filipino|tagalog)$/.test(m[1] ?? m[2])) return { task: `Translate it into ${(m[1] ?? m[2]).replace(/^./, (x) => x.toUpperCase())}. Keep the meaning and the tone.`, replace: back };
  if (new RegExp(`^(?:fix|correct|check|clean up) (?:the |my |any )?(?:spelling|grammar|typos?|punctuation|mistakes|errors|english|spelling and grammar|grammar and spelling)(?: (?:mistakes|errors))?(?: (?:in|of|on) ${X})?$|^(?:proofread|spell ?check) ${X}$|^fix ${X}$`).test(s) && !/^fix (?:this|that|it)$/.test(s)) return { task: "Correct the spelling, grammar and punctuation. Change nothing else: keep the words, the tone and the layout.", replace: true };
  m = new RegExp(`^(?:make|have) ${X}(?: sound| read| look)? (more |less |a bit |a little |much )?(professional|formal|friendly|friendlier|polite|politer|casual|short|shorter|concise|longer|clear|clearer|simple|simpler|better|nicer|warmer|confident|stronger|softer|firmer)$`).exec(s);
  if (m && !/^(?:better|longer|stronger|bigger|smaller)$/.test(`${m[1] ?? ""}${m[2]}`)) return { task: `Rewrite it so it is ${m[1] ?? ""}${m[2]}. Keep the meaning and every fact, name and number.`, replace: true };
  if (m) return { task: `Rewrite it so it is ${m[1] ?? ""}${m[2]}. Keep the meaning and every fact, name and number; add nothing that isn't there.`, replace: true };
  m = new RegExp(`^(?:rewrite|reword|rephrase|improve|polish|shorten|simplify|expand) ${X}(?: (.{2,80}))?$`).exec(s);
  if (m) return { task: `${s.split(" ")[0].replace(/^./, (x) => x.toUpperCase())} it${m[1] ? ` ${m[1]}` : ""}. Keep the meaning and every fact, name and number.`, replace: true };
  if (new RegExp(`^(?:turn|make|change) ${X} into (?:a )?(?:bullet points?|a list|bullets|a table)$`).test(s)) return { task: "Turn it into short bullet points, one per line starting with a dash. Leave nothing important out.", replace: true };
  if (new RegExp(`^(?:give me (?:a|the) (?:short )?(?:summary|gist) of|summari[sz]e|sum up|tldr|recap) ${X}$`).test(s)) return { task: "Summarise it in two or three spoken sentences: the point first.", replace: back };
  if (new RegExp(`^(?:explain|what does ${X} mean|what(?:'s| is) ${X} (?:about|saying|supposed to mean))(?: ${X})?(?: (?:simply|in simple (?:words|terms)|to me))?$`).test(s) && s !== "explain") return { task: "Explain it simply, in a few spoken sentences.", replace: false };
  if (new RegExp(`^(?:write|draft|help me write|give me|suggest) (?:a|an) (?:short |quick |polite |friendly )?(?:reply|response|answer) (?:to|for) ${X}$|^(?:reply|respond) to ${X}$|^how should i (?:reply|respond|answer)(?: to)? ${X}$`).test(s)) return { task: "Write a reply to it for me to send, in my voice, short and natural. Only the reply itself.", replace: false };
  return null;
}
