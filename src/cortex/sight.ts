/**
 * "Can you see what's on my screen?" is not a yes-or-no question. However it is put, she looks first,
 * and then says what is there.
 */
const SCREEN = "(?:my|the|this|your)? ?(?:computer |pc |laptop |whole |current )?(?:screens?|monitors?|display)";
const TAIL = "(?: (?:right now|now|at the moment|currently|here|there|please|for me|at all|properly|yet|today|again|right|then))*";
const SEE = "(?:see|look at|have a look at|take a look at|check|check out|read|view|describe|explain|tell me about|look over|analy[sz]e|summari[sz]e|observe|watch)";
const WHAT = "(?:what(?:'?s| is| are|)(?: it is)?|whatever(?:'?s| is)|everything|the (?:things|stuff|text|content|contents)|things|anything|something|stuff)(?: that(?:'?s| is))?(?: (?:currently|right now|now|there|shown|showing|displayed|open|up|written|going on|happening|visible|actually|all))*";
const ASKS = [
  // "can you see my screen", "look at the screen", "are you able to see what's on my screen"
  new RegExp(`^(?:(?:can|could|do|are|will|would) you (?:able to |even |actually |really |also |now )?)?(?:please )?${SEE}(?:ing)?(?: me)?(?: at)? (?:${WHAT} (?:on|in|at) )?${SCREEN}${TAIL}(?:,? (?:and|then) (?:tell|let|describe|explain|say|reply|answer|give|summari[sz]e|read)\\b.*)?$`),
  // "what's on my screen", "tell me what is on the screen", "what do you see on my screen", "what can you see"
  new RegExp(`^(?:(?:tell|show|describe to) me )?(?:describe |explain |read (?:out |me )?)?(?:what(?:'?s| is| are|)|whats) ?(?:(?:it|that|there|shown|showing|displayed|open|up|written|going on|happening|currently|now|right now|all|this|the|text|words) )*(?:on|in|with|at) ${SCREEN}${TAIL}$`),
  new RegExp(`^(?:tell me )?what (?:can|do|are|could) you (?:see|seeing|looking at|read)(?: (?:on|in|at) (?:${SCREEN}|front of you|front of me))?${TAIL}$`),
  new RegExp(`^(?:tell me )?what am i (?:looking at|seeing|doing|working on)(?: (?:on|in) ${SCREEN})?${TAIL}$`),
  new RegExp(`^(?:do|can) you (?:know|tell(?: me)?) what(?:'?s| is) (?:on|happening on|open on|showing on) ${SCREEN}${TAIL}$`),
  new RegExp(`^(?:is there )?anything (?:interesting|important|new|urgent|wrong)? ?on ${SCREEN}${TAIL}$`),
];

/** Is this a question about what is on the screen right now? */
export function screenAsk(text: string): boolean {
  const t = text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[.!?,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:(?:hey|hi|ok|okay|so|and|now|well|um+|uh+|please|just|ada|aida|ayda|mint|tell me(?= (?:can|do|are) you)|but)\s+)+/, "")
    .replace(/(?:\s(?:ada|mint|please|thanks))+$/, "");
  return t.length > 6 && t.length < 160 && ASKS.some((re) => re.test(t));
}

/** What the brain is told, with what was seen in front of it. */
export const LOOKED =
  "They asked about their screen, and you have just looked: the result is below their message. Answer with what is actually there, in two to four spoken sentences: which app and which page, file or conversation it is, what it says or shows (real names, titles, numbers and words from it), and anything that is waiting for them, such as an error, a question or a button. Never answer only that you can see it. Leave out your own window and figure. Read out no passwords, codes or card numbers. If little could be read, say which window is in front and that you couldn't read more.";

/** With no brain to put it into words: the window, and the first things written in it. */
export function sayScreen(seen: string): string {
  const line = (k: string) => new RegExp(`^${k}: (.*)$`, "m").exec(seen)?.[1]?.trim() ?? "";
  const front = line("In front"), others = line("Open windows").split("; ").filter((w) => w && !front.includes(w) && !w.includes(front || "\0"));
  const words = (/^Written on the screen[^\n]*:\n([\s\S]*)$/m.exec(seen)?.[1] ?? "").split("\n").map((l) => l.trim()).filter((l) => (l.match(/\p{L}{2,}/gu) ?? []).length >= 3);
  if (!front && !others.length && !words.length) return "I looked, but I couldn't read anything on your screen just now.";
  const says = words.slice(0, 4).map((w) => w.replace(/[.\s]+$/, ""));
  return [front ? `You have ${front} in front.` : "", says.length ? `It says: ${says.join(". ")}.` : "", others.length ? `Also open: ${others.slice(0, 4).join(", ")}.` : ""].filter(Boolean).join(" ");
}
