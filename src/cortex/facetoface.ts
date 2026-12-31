/**
 * What is said about seeing her: "let's talk face to face", "come closer", "take a selfie", "wear the green jacket",
 * "use Emma's voice". Her window does it (web/src/ada/meet.ts); this only finds what is meant. Pure.
 */
import { OUTFITS, wearing } from "../looks.js";

export interface MeetAsk { do: string; say: string }

const LEAD = /^(?:(?:hey|hi|ok|okay|please|now|and|so)[, ]+|(?:ada|mint)[, ]+|(?:can|could|will|would) (?:you|we|i)(?: please| just)? |let(?:'s| us| me) |i(?:'d| would)? (?:want|like) (?:you )?to |go (?:ahead and |and )?)+/;
const COLOURS: [RegExp, string][] = [
  [/\b(?:green|forest|olive)\b/, "forest"], [/\b(?:red|wine|burgundy|maroon)\b/, "wine"], [/\bnavy\b/, "navy"], [/\b(?:orange|rust|terracotta|brown)\b/, "rust"],
  [/\b(?:teal|turquoise|cyan)\b/, "teal"], [/\b(?:grey|gray|slate)\b/, "slate"], [/\b(?:purple|plum|violet)\b/, "plum"], [/\b(?:blue)\b/, "navy"], [/\b(?:black|usual|normal|old|own|always|default|original)\b/, "usual"],
];
const PLACE: [RegExp, string, string][] = [
  [/\bstudio\b/, "studio", "the studio"], [/\bsun ?rise\b/, "sunrise", "sunrise"], [/\b(?:dusk|sun ?set)\b/, "dusk", "dusk"], [/\b(?:mountains?|himalayas?)\b/, "mountains", "the mountains"], [/\b(?:night|city)\b/, "night", "the city at night"], [/\bplain\b/, "plain", "a plain wall"], [/\btime of (?:the )?day\b/, "day", "whatever the time of day is"],
];

/** `on`: she is seen face to face already, so "closer" and "step back" are about that. */
export function meetAsk(text: string, who = "ada", on = false): MeetAsk | null {
  let t = text.toLowerCase().replace(/[’`]/g, "'").replace(/[.!?,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.split(" ").length > 14) return null;
  t = t.replace(LEAD, "").replace(/(?: (?:please|for me|now|(?<!\b(?:of|with|meet) )(?:ada|mint)|thanks|thank you))+$/, "").trim();
  if (/^(?:leave|close|exit|stop|end|quit|get out of|turn off)(?: the)? face to face(?: (?:mode|view|call))?$/.test(t) || (on && /^(?:leave|close|exit|go back|back to (?:normal|the (?:home|main) (?:page|screen|view))|that's enough)$/.test(t))) return { do: "leave", say: "Talk soon." };
  if (/^(?:(?:open|start|switch to|show(?: me)?|turn on|begin|have|talk|speak|sit|chat|meet|be|do)(?: (?:the|a|with you|to you|down))* )?face to face(?: (?:mode|view|talk|chat|call|with (?:you|me|ada|mint)))*$/.test(t) || /^(?:see you (?:properly|up close|better|face to face)|(?:have|start) a video call(?: with you)?|(?:show me|see) your face|look me in the eyes?|sit down with me)$/.test(t)) return { do: "open", say: "Here I am." };
  const near = /^(?:(?:come |move |get |go |zoom |step )?(?:a (?:bit|little) )?(?:closer|nearer)|zoom in|(?:a |show me a |do a )?close[- ]?up(?: (?:view|shot))?|closer still)$/, far = /^(?:(?:step|move|go|stand|come) back(?: a (?:bit|little))?|zoom out|(?:a (?:bit|little) )?further away|(?:show me |see )?(?:your |the )?(?:full|whole) (?:body|figure|outfit)|(?:show me |see )?all of you|(?:a )?full[- ]body(?: (?:view|shot))?)$/;
  if ((on && near.test(t)) || /^(?:show me|see|do) (?:you |yourself )?(?:a |in )?close[- ]?up(?: of (?:you|your face|yourself))?$/.test(t)) return { do: "close", say: "Hi." };
  if ((on && far.test(t)) || /^(?:show me|see) (?:your |the )?(?:whole|full) (?:body|figure|outfit)$/.test(t)) return { do: "body", say: "Is this better?" };
  if (/^(?:show me |do |switch to )?(?:a |the )?portrait(?: (?:view|mode|shot))?$/.test(t)) return { do: "portrait", say: "Like this." };
  if (/^(?:take|save|make|snap|give me|send me|get|keep) (?:me )?(?:a |another |one )?(?:selfie|(?:picture|photo|photograph|snapshot|portrait) of (?:you(?:rself)?|ada|mint|her))$/.test(t)) return { do: "picture", say: "Smile." };
  let m = /^(?:wear|put on|change into|change to|dress in|try(?: on)?|switch to)(?: (?:your|the|a|an|some|something|that|in))* (.{3,40})$/.exec(t);
  const cloth = /\b(?:outfit|clothes|jacket|top|look|shirt|trousers|something|one|dress|colou?rs?)\b/;
  if (m && (cloth.test(t) || /^(?:wear|put on|change into|dress in)/.test(t))) {
    const c = COLOURS.find(([re]) => re.test(m![1])) ?? OUTFITS.filter((o) => m![1].includes(o.id)).map((o) => [/./, o.id] as [RegExp, string])[0];
    if (c) return { do: `outfit:${c[1]}`, say: c[1] === "usual" ? "Back to my usual." : `How's this? It's ${wearing(who, c[1]).replace(/ and white trainers$/, "").replace(/ over a white printed T-shirt,/, " and")}.` };
  }
  if (/^(?:change (?:your )?(?:clothes|outfit|jacket)|(?:wear|put on) something (?:else|different|new)|get changed|try (?:on )?another outfit)$/.test(t)) return { do: "outfit:next", say: "How about this one?" };
  m = /^(?:change|set|switch|put|make) (?:the |your )?(?:background|backdrop|scene behind you|place)(?: behind you)?(?: to| as)? (.{3,30})$/.exec(t) ?? (on ? /^(?:take (?:me|us) to|go to|show me) (.{3,30})$/.exec(t) : null);
  if (m) {
    const p = PLACE.find(([re]) => re.test(m![1]));
    if (p) return { do: `place:${p[1]}`, say: `There. ${p[2][0].toUpperCase()}${p[2].slice(1)}.` };
  }
  m = /^(?:use|try|get|switch to|change to|turn on|speak (?:with|in)|talk (?:with|in)|change your voice to|set your voice to|give (?:you|yourself))(?: (?:the|a|your|my))? (living|laughing|expressive|grace|emma|archer|miles|natural|normal|old|kokoro)(?:'s)?(?: voice)?$/.exec(t);
  if (m && (/voice/.test(t) || /^(?:grace|emma|archer|miles)$/.test(m[1]))) {
    const v = /^(?:natural|normal|old|kokoro)$/.test(m[1]) ? "natural" : /^(?:grace|emma|archer|miles)$/.test(m[1]) ? m[1] : "";
    return { do: `voice:${v}`, say: "" };
  }
  return null;
}

/** What you did to her with your hand just now, in words for the brain that answers. */
export function touchedLately(touches: { what: string; at: number }[], now = Date.now()): string {
  const recent = touches.filter((x) => now - x.at < 3 * 60_000);
  if (!recent.length) return "";
  const names: Record<string, string> = { head: "patted your head", stroke: "stroked your hair", cheek: "poked your cheek", hand: "touched your hand", shoulder: "tapped your shoulder", pat: "patted your head", poke: "poked you", pet: "stroked your pet" };
  const n = new Map<string, number>();
  for (const x of recent) if (names[x.what]) n.set(names[x.what], (n.get(names[x.what]) ?? 0) + 1);
  if (!n.size) return "";
  return `On the screen, in the last minutes, they ${[...n].map(([k, c]) => (c > 1 ? `${k} ${c > 4 ? "many times" : `${c} times`}` : k)).join(", and ")}. Mention it only if it fits, lightly and in your own way; it isn't what they are asking about.`;
}
