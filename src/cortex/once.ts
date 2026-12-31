/**
 * Say it once. A brain that used a tool likes to announce the thing again afterwards ("Opening Chrome."
 * ... "I've opened Chrome."), a small one gets stuck on a sentence, and either copies its last answer.
 * Every sentence passes through here on its way to her voice; one that says nothing new is left out.
 */
const FILLER = new Set("a an the i i'll i'm i've ill im ive me my you your yours we it its it's this that these those is are was were be been am do does did done have has had will would can could just now then here there for to of on in at and or so ok okay sure right all with up out let lets let's go going ahead please got get".split(" "));
const NOT = /\b(?:not|no|never|none|can't|cannot|couldn't|didn't|won't|wasn't|isn't|unable|failed|wrong|sorry|but|except|unless)\b/;

const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, "").replace(/(.)\1$/, "$1") : w).replace(/e$/, "");
/** The words that carry a sentence, in one shape whatever the tense. */
export function gist(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\p{N}'.:/@-]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w && !FILLER.has(w))
    .map(stem);
}

/** Does `b` say nothing that `a` hasn't said? Numbers, names and a "not" count as news. */
export function sameThing(a: string, b: string): boolean {
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (flat(a) === flat(b)) return true;
  if (NOT.test(a.toLowerCase()) !== NOT.test(b.toLowerCase())) return false;
  // a question after a statement is a question
  if (/\?\s*$/.test(a.trim()) !== /\?\s*$/.test(b.trim())) return false;
  const x = new Set(gist(a)), y = new Set(gist(b));
  if (!x.size || !y.size) return false;
  let both = 0;
  for (const w of y) if (x.has(w)) both++;
  for (const w of y) if (/\d/.test(w) && !x.has(w)) return false;
  return both === y.size ? y.size >= 2 || x.size === 1 : both / y.size >= 0.86 && y.size >= 6;
}

const END = /[.!?…]+["'”’)\]]*(?:\s+|$)|\n+/;

export class Once {
  private said: string[] = [];
  private held = "";
  /** the sentence being let through while it is still being written */
  private open = "";
  private opened = false;
  private dropped: string[] = [];
  /** how often in a row nothing new came: she is going round in circles */
  private circles = 0;

  /** `before`: what she said in her last answers. Repeating that is only stopped for whole, longer sentences. */
  constructor(private out: (t: string) => void, private before: string[] = []) {}

  /** She is stuck: the brain can be stopped. */
  get stuck() {
    return this.circles >= 3;
  }

  push(t: string) {
    this.held += t;
    for (let m = END.exec(this.held); m && m.index + m[0].length < this.held.length; m = END.exec(this.held)) {
      this.sentence(this.held.slice(0, m.index + m[0].length));
      this.held = this.held.slice(m.index + m[0].length);
    }
    // nothing it could be a repeat of: no reason to make her wait for the full stop
    if (this.held && !this.said.length && !this.before.length) this.flow();
  }
  private flow() {
    // the full stop waits, to see whether a new sentence begins after it
    const stop = /(?:[.!?…]+["'”’)\]]*\s*|\n+)$/.exec(this.held)?.index ?? this.held.length, now = this.held.slice(0, stop);
    if (!now) return;
    this.out(now);
    this.open += now;
    this.opened = true;
    this.held = this.held.slice(stop);
  }
  private sentence(s: string) {
    if (this.opened) {
      this.out(s);
      this.said.push(this.open + s);
      this.open = "";
      this.opened = false;
      return;
    }
    const text = s.trim();
    if (!text) return void (this.said.length && this.out(s));
    const twice = this.said.some((x) => sameThing(x, text)) || (gist(text).length >= 5 && this.before.some((x) => sameThing(x, text) && sameThing(text, x)));
    if (twice) {
      this.dropped.push(s);
      this.circles++;
      return;
    }
    this.circles = 0;
    this.said.push(text);
    this.out(s);
  }
  /** The brain has finished a round: whatever is left is a sentence too. */
  end() {
    const s = this.held;
    this.held = "";
    if (s || this.opened) this.sentence(s);
  }
  /** Everything was a repeat of an earlier answer: then that is the answer. */
  finish() {
    this.end();
    if (!this.said.length && this.dropped.length) this.out(this.dropped[0]);
  }
}

/** Things worth doing again with the very same words: looking, scrolling, pressing a key. */
const AGAIN = /^(?:look_|inspect_|describe_|press_|scroll|click|type_|wait|move_|drag|media_|list_windows|point|annotate|show_|hide_|switch_to|mcp__|get_|pc_control|recall|run_command|read_|reminders|lists|smart_home)/;
/** Has this exact thing been done in this answer already? Then it isn't done twice. */
export class DoneOnce {
  private done = new Map<string, string>();
  /** the last round only asked for things that were done already */
  idle = false;
  private key = (name: string, args: Record<string, unknown>) => `${name} ${JSON.stringify(Object.keys(args ?? {}).sort().map((k) => [k, typeof args[k] === "string" ? (args[k] as string).trim().toLowerCase() : args[k]]))}`;
  before(name: string, args: Record<string, unknown>): string | null {
    if (AGAIN.test(name)) return null;
    const was = this.done.get(this.key(name, args));
    return was === undefined ? null : `This was already done a moment ago in this same answer, so it wasn't done again. The result then was: ${was}\nDon't ask for it again, and don't announce it again.`;
  }
  note(name: string, args: Record<string, unknown>, result: string) {
    // what failed may be tried again
    if (!/^(?:failed|error|couldn|i couldn|that didn|no )/i.test(result)) this.done.set(this.key(name, args), result.slice(0, 1200));
  }
}
