/** Questions about something she is shown: "what am I holding?", "read this label", "what's in this photo?". */

export type LookAt = "camera" | "screen" | "file";
export interface EyesAsk {
  /** what: name one thing; see: what is there; count, find: of a kind; read: the words; tell: anything else about it */
  kind: "what" | "see" | "count" | "find" | "read" | "tell";
  at: LookAt;
  /** for a file: its name or path as said */
  file?: string;
  /** for count and find: of what */
  of?: string;
  /** the question as it was put, for a model that can answer it */
  question: string;
}

const strip = (s: string) =>
  s
    .trim()
    .replace(/’/g, "'")
    .replace(/^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please |can you |could you |would you |do you know |tell me |now )*/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/\s+(?:please|for me|now|right now|ada)$/i, "")
    .replace(/\s+/g, " ");

const PIC = "(?:photo|picture|image|pic|screenshot|jpe?g|png|webp|scan)";
const FILE = /[\w)\]-]\.(?:jpe?g|png|webp|gif|bmp|avif)\b/i;

/**
 * `camera`: whether her camera is on, and whether a hand is up in front of it, which is what makes a
 * plain "what is this?" mean the thing in your hand rather than the thing on the screen.
 */
export function eyesAsk(text: string, camera: "off" | "on" | "hand" = "off"): EyesAsk | null {
  if (text.length > 240) return null;
  const raw = strip(text), s = raw.toLowerCase();
  const say = (kind: EyesAsk["kind"], at: LookAt, more: Partial<EyesAsk> = {}): EyesAsk => ({ kind, at, question: raw, ...more });

  // a picture on the computer
  let m = new RegExp(`^(?:what(?:'s| is)|who(?:'s| is)|describe|look at|recogni[sz]e|identify|explain|analy[sz]e|what can you see|what do you see|what does|read)(?: (?:in|on|the (?:text|words|writing) (?:in|on|of)|me))? (?:the |this |that |my )?${PIC}?\\s*(?:called |named )?["“]?([^"”]+?)["”]?(?: (?:show|say|about|of|say on it))?$`).exec(s);
  const named = FILE.exec(raw) ? /["“]?((?:[a-z]:\\|~?\/|\\\\)?[^"”?<>|]*?\.(?:jpe?g|png|webp|gif|bmp|avif))\b/i.exec(raw.replace(/^(?:what(?:'s| is)|who(?:'s| is)|describe|look at|recogni[sz]e|identify|explain|analy[sz]e|what (?:can|do) you see|what does|read)(?: (?:in|on|the (?:text|words|writing) (?:in|on|of)|me))? (?:the |this |that |my )?(?:photo |picture |image |pic |screenshot )?(?:called |named )?/i, "")) : null;
  if (m && named) return say(/^read|text|words|writing/.test(s) ? "read" : /^(?:what(?:'s| is) in|describe|look at|what (?:can|do) you see|explain|analy)/.test(s) ? "tell" : "what", "file", { file: named[1].trim() });
  if (new RegExp(`^(?:what(?:'s| is) in|describe|look at|what can you see in|recogni[sz]e|identify|explain) (?:the|my) (?:last|latest|newest|most recent) ${PIC}$`).test(s)) return say("tell", "file", { file: "latest" });
  if (new RegExp(`^read (?:the )?(?:text|words)? ?(?:in|on|from)? ?(?:the|my) (?:last|latest|newest|most recent) ${PIC}$`).test(s)) return say("read", "file", { file: "latest" });

  // through the camera, said so
  const cam = /\b(?:through|with|using|on|from|in|to) (?:the |your |my )?(?:front |back )?(?:camera|webcam|eyes)\b/;
  const held = /\b(?:am i holding|(?:i'm|i am) holding|do i have here|in my hands?|(?:i'm|i am) (?:showing|pointing at)|am i (?:showing|pointing (?:at|to))|did i (?:just )?(?:pick up|hold up)|in front of (?:me|you|the camera)|on my (?:desk|table)|behind me|am i wearing)\b/;
  if (camera !== "off") {
    m = /^(?:see|find|do you see|is there|where(?:'s| is| are)|look for) (?:my |the |a |an )?([a-z' ]{2,30}?)(?: (?:here|in the room|on (?:my|the) (?:desk|table)|anywhere))$/.exec(s);
    if (m && !/^(?:me|it|this|that|us)$/.test(m[1])) return say("find", "camera", { of: m[1] });
  }
  if (held.test(s) || cam.test(s) || /^(?:look at|see) (?:this|what i(?:'m| am| have)\b.*|my \w+(?: \w+)?)$/.test(s) && camera !== "off" && !/screen|email|calendar|message|inbox|file|folder|document|list|schedule|website|page|tab/.test(s)) {
    if (/\b(?:email|calendar|file|folder|website|message)s?\b/.test(s) && !cam.test(s)) return null;
    if (/^(?:turn|switch|open|start|stop|close|take|use|show|follow|set|is (?:the|my|your) (?:camera|webcam))\b/.test(s)) return null;
    if (/^read\b|\bsay\b|\bwritten\b|\btext\b/.test(s)) return say("read", "camera");
    m = /^how many (.+?) (?:am i holding|are|do|can|is|have)\b/.exec(s);
    if (m) return say("count", "camera", { of: m[1] });
    if (/^what(?:'s| is| am i| do i| have i| did i)?\b.*\b(?:holding|in my hands?|showing|pointing|do i have here|pick up|hold up)\b|^(?:what(?:'s| is) this|look at this)\b/.test(s) && !/\b(?:brand|colou?r|made of|for|used|cost|price|worth|year|type|kind|model|size|safe|healthy|say)\b/.test(s)) return say("what", "camera");
    if (/^what (?:do|can) you see\b|^what(?:'s| is) (?:in front of|on my|behind)\b|^look at\b/.test(s)) return say("see", "camera");
    return say("tell", "camera");
  }
  if (camera !== "off") {
    if (/^what (?:do|can) you see(?: here)?$|^what(?:'s| is) (?:around|there|in the room|in the picture)$|^(?:look around|describe (?:what you see|the room|this room|me the room))$/.test(s)) return say(/^describe/.test(s) ? "tell" : "see", "camera");
    m = /^how many (people|persons|fingers|hands|[a-z ]{3,24}?)(?: (?:do|can) you see| are (?:there|here|in the room))$/.exec(s);
    if (m) return say("count", "camera", { of: m[1] });
  }
  if (camera === "hand") {
    if (/^what(?:'s| is| are) (?:this|that|these|those)(?: thing| one| called)?$|^what do you call (?:this|that)$|^(?:look at|recogni[sz]e|identify|name) (?:this|that)$/.test(s)) return say("what", "camera");
    if (/^(?:read|what does) (?:this|that|it|the label|the text)(?: label| bottle| page| box| card)?(?: say)?$/.test(s)) return say("read", "camera");
    if (/^(?:what (?:colou?r|brand|kind(?: of \w+)?|type(?: of \w+)?|model|size) is (?:this|that|it)|is (?:this|that) .{2,60}|what (?:is|are) (?:this|that|these) (?:for|used for|made of|worth)|(?:how do i use|tell me about|describe|explain) (?:this|that))$/.test(s)) return say("tell", "camera");
  }
  return null;
}
