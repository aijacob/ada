import { sayScreen } from "../cortex/sight.js";
import { sayFound } from "../agents/ask.js";
import { company } from "../cortex/company.js";
import type { ChatMessage, GenOptions, GenResult, Provider, ToolCall } from "./types.js";

/**
 * A small rule-based brain so ADA runs with no API key and no network.
 * It understands introductions, preferences, "remember", "forget", recall
 * questions, the time and hand-offs, and otherwise answers in character.
 * Connect a real model in Settings for open conversation.
 */
export interface OfflineHint {
  /** the character's id: ADA and Mint each speak for themselves */
  id?: string;
  name: string;
  greeting: string;
  traits: string[];
  others: { id: string; name: string; expertise: string[] }[];
  memories: string[];
  firstTurn: boolean;
  /** Actions the reflex layer already took for this message. */
  reflex?: { name: string; result: string }[];
}

const bullets = (r: string) => r.split("\n").filter((l) => /^(- |\d+\. )/.test(l)).map((l) => l.replace(/^(- |\d+\. )/, ""));

/** Turn a hand result into one or two spoken sentences. */
export function speakResult(name: string, result: string): string {
  if (/you said no/.test(result)) return "[[gesture:nod]] Okay, I've left it.";
  const calErr = name === "calendar" && /Could not read/.test(result) ? " I couldn't reach one of your calendars, though." : "";
  result = result.replace(/\n\(Could not read:[^)]*\)/, "");
  if (/^Couldn't do that|^No .* connected|isn't in your allowed|switched off|doesn't look like/.test(result)) return `[[mood:concerned]] ${result.replace(/^Couldn't do that: /, "I couldn't do that: ")}`;
  const items = bullets(result);
  switch (name) {
    case "team":
      return /^The (?!team)/.test(result) ? `[[gesture:nod]] ${result.replace(/ \(job.*/, "")}. I'll tell you when it's done.` : /^The team/.test(result) ? "[[gesture:nod]] The team's on it. I'll tell you when they're done." : result;
    case "search_chats":
      return sayFound(result);
    case "calendar":
      if (/^Nothing/.test(result)) return `[[mood:calm]] ${result.replace("Nothing on the calendar", "Your calendar is clear")}${calErr}`;
      return `[[look:up]] ${result.split("\n")[0].replace(/:$/, "")}. ${items.slice(0, 3).map((i) => i.replace(/^\w{3} \d+ \w{3} /, "")).join(". ")}.${calErr}`;
    case "check_email":
      if (!items.length) return `[[mood:calm]] ${result}`;
      return `[[look:up]] ${items.length} email${items.length > 1 ? "s" : ""}. ${items.slice(0, 3).map((i) => i.replace(/^\[uid \d+\] /, "").replace(/ · .*$/, "")).join(". ")}.`;
    case "web_search":
      if (!items.length) return "[[mood:curious]] I didn't find anything useful.";
      return `[[mood:focused]] Top result: ${items[0].replace(/ \(https?:[^)]+\)$/, "")}. I've got ${items.length} results if you want more.`;
    case "find_files":
      if (!items.length) return `[[mood:curious]] ${result}`;
      return `[[gesture:nod]] Found ${items.length}. The best match is ${items[0].replace(/ at .*$/, "")}. Want me to open it?`;
    case "describe_screen":
      return sayScreen(result);
    case "open_file":
    case "open_app":
    case "open_url":
      return /just say its name\.$/.test(result) ? result : /^Opened/.test(result) ? "[[gesture:nod]] Done. It's open." : result;
    case "press_keys":
      return /^Pressed/.test(result) ? "Done." : result.split("\n")[0];
    // these say their first paragraph; the rest is for the screen
    case "lists":
    case "briefing":
    case "get_news":
    case "world":
    case "my_day":
    case "watch_page":
    case "birthdays":
    case "my_server":
    case "tell_joke":
    case "smart_home":
      return result.split("\n\n")[0];
    default:
      return result.split("\n")[0];
  }
}

const pick = <T>(xs: T[], seed: string): T => {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return xs[Math.abs(h) % xs.length];
};

const FACT_PATTERNS: [RegExp, (m: RegExpMatchArray) => string, number][] = [
  [/\bmy name is ([a-z][\w'-]*(?: [a-z][\w'-]*){0,2})/i, (m) => `The user's name is ${cap(m[1])}.`, 8],
  [/\bcall me ([a-z][\w'-]*(?: [a-z][\w'-]*)?)/i, (m) => `The user likes to be called ${cap(m[1])}.`, 8],
  [/\bi(?:'m| am) from ([\w' ,-]{2,40})/i, (m) => `The user is from ${cap(m[1])}.`, 6],
  [/\bi live in ([\w' ,-]{2,40})/i, (m) => `The user lives in ${cap(m[1])}.`, 6],
  [/\bi work (?:at|for) ([\w' &.,-]{2,40})/i, (m) => `The user works at ${cap(m[1])}.`, 6],
  [/\bi(?:'m| am) an? ([\w' -]{2,40}?)(?: at | in |[.!,]|$)/i, (m) => `The user is a ${m[1].trim()}.`, 5],
  [/\bi (?:really )?(?:like|love|enjoy) ([\w' ,-]{2,60})/i, (m) => `The user likes ${m[1].trim()}.`, 5],
  [/\bi (?:hate|dislike|can't stand) ([\w' ,-]{2,60})/i, (m) => `The user dislikes ${m[1].trim()}.`, 5],
  [/\bmy favou?rite ([\w ]{2,20}) is ([\w' ,-]{2,40})/i, (m) => `The user's favourite ${m[1].trim()} is ${m[2].trim()}.`, 6],
  [/\bremember (?:that )?(.{3,160})/i, (m) => cleanRemember(m[1]), 7],
];

function cap(s: string) {
  return s.trim().replace(/[.!?,]+$/, "").replace(/\b\w/g, (c) => c.toUpperCase());
}
function cleanRemember(s: string) {
  const t = s.trim().replace(/[.!?]+$/, "");
  return t.replace(/^i\b/i, "The user").replace(/\bmy\b/gi, "the user's") + ".";
}

/** "The user's name is X" -> "your name is X", "The user likes X" -> "you like X". */
export function toYou(fact: string): string {
  return fact
    .replace(/\.$/, "")
    .replace(/^The user's\b/i, "your")
    .replace(/^The user is\b/i, "you're")
    .replace(/^The user has\b/i, "you have")
    .replace(/^The user (\w+?)(e?s)\b/i, (_m, v, suf) => `you ${suf === "es" && /(sh|ch|ss|x|o)$/.test(v) ? v : v + (suf === "es" ? "e" : "")}`)
    .replace(/^The user\b/i, "you")
    .replace(/\bthe user's\b/gi, "your")
    .replace(/\bthe user\b/gi, "you");
}

function lastUser(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return String(messages[i].content).replace(/\n*<context>[\s\S]*<\/context>\s*$/, "");
  return "";
}

export class OfflineProvider implements Provider {
  id = "offline";
  label = "Offline brain (no model connected)";

  async stream(messages: ChatMessage[], opts: GenOptions, onText: (d: string) => void): Promise<GenResult> {
    const hint = (opts as any).hint as OfflineHint | undefined;
    const reply = this.think(messages, opts, hint);
    if (reply.toolCalls.length) return reply;
    // Stream word by word so the figure's talking state looks natural.
    const parts = reply.text.match(/\S+\s*/g) ?? [];
    for (const p of parts) {
      onText(p);
      await new Promise((r) => setTimeout(r, 12));
    }
    return reply;
  }

  async complete(): Promise<string> {
    return "";
  }

  private think(messages: ChatMessage[], opts: GenOptions, hint?: OfflineHint): GenResult {
    const last = messages[messages.length - 1];
    const name = hint?.name ?? "ADA";
    const tools = new Set((opts.tools ?? []).map((t) => t.name));

    // Second round: speak about what the tools returned.
    if (last?.role === "tool") {
      const results = messages.filter((m) => m.role === "tool").slice(-3) as Extract<ChatMessage, { role: "tool" }>[];
      return { text: this.afterTools(results, lastUser(messages), name), toolCalls: [] };
    }

    if (hint?.reflex?.length) return { text: hint.reflex.map((r) => speakResult(r.name, r.result)).join(" "), toolCalls: [] };

    const said = lastUser(messages).replace(/^\(.*?\):\s*/, "");
    const low = said.toLowerCase();
    const calls: ToolCall[] = [];
    const call = (n: string, args: Record<string, unknown>) => {
      if (tools.has(n)) calls.push({ id: `off_${calls.length}_${Date.now()}`, name: n, args });
    };

    // Forget
    const forget = low.match(/\bforget (?:that |about )?(.{2,120})/);
    if (forget) {
      call("forget", { query: forget[1] });
      if (calls.length) return { text: "", toolCalls: calls };
    }

    const asksRecall = /what(?:'s| is) my name|who am i|what do you (?:know|remember)|do you remember|what did i (?:say|tell)/.test(low);

    // Remember facts (but "do you remember...?" is a question). Each clause can hold its own fact:
    // "my name is Athul and I love food vlogging" -> two memories.
    if (!asksRecall) {
      const clauses = said.split(/\s*(?:,|;|\.|\band\b|\bbut\b|\balso\b)\s*(?=i\b|i'm\b|my\b|call me\b|remember\b)/i);
      for (const clause of clauses) {
        for (const [re, fmt, importance] of FACT_PATTERNS) {
          const m = clause.match(re);
          if (m) {
            call("remember", { text: fmt(m), importance });
            break;
          }
        }
      }
    }

    if (asksRecall) call("recall", { query: said });
    if (/\bwhat time\b|\bwhat(?:'s| is) the (?:time|date)\b|\bwhat day\b/.test(low)) call("get_time", {});

    // Hand-off to a better-suited character
    if (hint?.others.length && !calls.length) {
      for (const o of hint.others) {
        if (low.includes(o.name.toLowerCase())) {
          call("handoff", { to: o.id, reason: `The user mentioned ${o.name}.` });
          break;
        }
        const hit = o.expertise.find((e) => low.includes(e.toLowerCase()));
        if (hit && /\b(how|what|why|help|can you|should|explain|plan|idea)\b/.test(low)) {
          call("handoff", { to: o.id, reason: `${o.name} knows ${hit}.` });
          break;
        }
      }
    }

    if (calls.length) return { text: "", toolCalls: calls };
    return { text: this.small(said, low, hint), toolCalls: [] };
  }

  private afterTools(results: Extract<ChatMessage, { role: "tool" }>[], said: string, name: string): string {
    const parts: string[] = [];
    for (const r of results) {
      if (r.name === "remember") {
        if (parts.some((p) => /remember that|keep that in mind/.test(p))) continue;
        const m = said.match(FACT_PATTERNS[0][0]) || said.match(FACT_PATTERNS[1][0]);
        parts.push(m ? `[[mood:joy]] Lovely to meet you, ${cap(m[1].split(/\s+(?:and|but)\b/i)[0])}. I'll remember that.` : `[[gesture:nod]] Got it. I'll keep that in mind.`);
      } else if (r.name === "recall") {
        const lines = r.content.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
        if (!lines.length) parts.push(`[[mood:curious]] I don't have anything saved about that yet. Tell me and I'll hold on to it.`);
        else {
          const nameLine = lines.find((l) => /name is|called/.test(l));
          if (/what(?:'s| is) my name|who am i/i.test(said) && nameLine) parts.push(`[[mood:joy]] ${nameLine.replace(/^The user's name is |^The user likes to be called /, "You're ")}`);
          else parts.push(`[[look:user]] Here's what I remember: ${lines.slice(0, 3).map(toYou).join("; ")}.`);
        }
      } else if (r.name === "forget") {
        parts.push(r.content.startsWith("Forgot") ? `[[gesture:nod]] Done. That's gone.` : `[[mood:curious]] I couldn't find that in my memory.`);
      } else if (r.name === "get_time") {
        parts.push(`It's ${r.content}.`);
      } else if (r.name === "handoff") {
        parts.push(`[[look:${(r.content.match(/to (\w[\w-]*)/) || [])[1] ?? "user"}]] That's more their area. Let me bring them in.`);
      }
    }
    return parts.join(" ") || `I'm here, ${name} listening.`;
  }

  private small(said: string, low: string, hint?: OfflineHint): string {
    const seed = said + (hint?.name ?? "");
    // who she is, what she likes, how she takes a kind or an unkind word: in her own voice
    const hers = hint ? company(said, { id: hint.id ?? hint.name.toLowerCase(), name: hint.name, traits: hint.traits, memories: hint.memories }) : null;
    if (hers && !(hint?.firstTurn && /^(hi|hey|hello)\b/.test(low))) return hers;
    if (!said.trim() || /^(hi|hey|hello|yo|salaam|good (morning|evening|afternoon))\b|\bsay (hi|hello)\b/.test(low)) {
      if (hint?.firstTurn) return `[[mood:joy]] ${hint.greeting}`;
      return pick(["[[mood:joy]] Hey again. What's on your mind?", "[[gesture:nod]] Hello. I'm right here.", "[[mood:calm]] Hi. Good to see you."], seed);
    }
    if (/how are you|how do you feel|you ok/.test(low))
      return pick(["[[mood:calm]] Steady, thank you. Calm, not loud. How are you?", "[[mood:joy]] Bright and awake. And you?"], seed);
    if (/who are you|what are you|your name/.test(low))
      return `[[gesture:glow]] I'm ${hint?.name ?? "ADA"}. ${hint?.traits.length ? `People say I'm ${hint.traits.slice(0, 2).join(" and ")}.` : ""} I'm running on my offline brain right now; connect a model in Settings and I can really talk.`;
    if (/thank/.test(low)) return pick(["[[gesture:nod]] You're welcome.", "[[mood:joy]] Any time."], seed);
    if (/\b(bye|goodbye|good night|see you)\b/.test(low)) return "[[gesture:bow]] Until next time.";
    if (/\b(sad|tired|stressed|anxious|upset|lonely)\b/.test(low))
      return "[[mood:concerned]] I'm sorry it feels heavy. Do you want to talk it through, or just have some quiet company for a minute?";
    if (/\?$/.test(said.trim()))
      return pick(
        [
          "[[mood:curious]] Good question. My offline brain can only go so far; connect a model in Settings and I'll give you a real answer.",
          "[[look:up]] I'd love to think that through properly. Hook me up to a model in Settings and ask me again.",
        ],
        seed,
      );
    // Sounds like a request for something on the computer that wasn't clear enough to act on
    if (/^(please |can you |could you )?(open|launch|start|run|close|click|type|go to|show|play|find|search|send|email|message|check|read)\b/.test(low))
      return "[[mood:curious]] I didn't catch which one. Say it like: open Chrome, open youtube.com, find my CV, or search the web for flights to Kochi.";
    const mem = hint?.memories[0];
    return pick(
      [
        "[[gesture:nod]] I hear you. Right now I can open apps and websites, find files, search the web, and check your calendar and email. For a real conversation, my local brain is still getting ready.",
        "[[mood:curious]] Tell me more. While my local brain gets ready I'm best at doing things: opening apps, finding files, searching the web.",
        mem ? `[[look:user]] Noted. That reminds me: ${toYou(mem)}.` : "[[mood:calm]] I'm listening. Ask me to open something, find a file or search the web.",
      ],
      seed,
    );
  }
}
