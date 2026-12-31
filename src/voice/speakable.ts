/**
 * Spoken replies are shorter than written ones. A reply on screen can hold code, links,
 * tables and long lists; read aloud, those are noise. This trims a reply for the ear:
 * code and tables are mentioned rather than read, links become their site name, long
 * lists are cut to the first few, and after a few sentences ADA stops and says the rest
 * is on screen. Pure, with no imports beyond the phrase table, so the window can use it too.
 */
import { t, type Lang } from "./i18n.js";
import { forVoice } from "./sounds.js";

export interface SpeakOptions {
  /** Most sentences to read aloud. 0 means no limit. */
  maxSentences: number;
  /** Most words to read aloud. 0 means no limit. */
  maxWords: number;
  lang: Lang;
  /** Leave [laugh] and [sigh] in, for a voice that performs them. */
  sounds?: boolean;
}

export const SPEAK_DEFAULTS: SpeakOptions = { maxSentences: 4, maxWords: 70, lang: "en" };

/** Make one sentence (or line) fit for speech. Returns "" when nothing in it should be said. */
export function cleanForSpeech(s: string, sounds = false): string {
  let x = s;
  if (sounds) x = forVoice(x); // a laugh or a sigh, for the voice that can
  x = x.replace(/\[\[[^\]]*\]\]/g, " "); // expression tags
  x = x.replace(/`([^`\n]{1,40})`/g, "$1"); // short inline code reads fine
  x = x.replace(/`[^`\n]*`/g, " "); // long inline code does not
  x = x.replace(/!\[[^\]]*\]\([^)]*\)/g, " "); // images
  x = x.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1"); // [text](url) -> text
  x = x.replace(/https?:\/\/(www\.)?([a-z0-9.-]+)[^\s)]*/gi, "$2"); // url -> its site name
  x = x.replace(/^\s{0,3}#{1,6}\s+/gm, ""); // headings
  x = x.replace(/^\s*[-*+]\s+/gm, ""); // bullets
  x = x.replace(/^\s*\d+[.)]\s+/gm, ""); // numbered items
  x = x.replace(/(\*\*|__|\*|_|~~)(\S[^*_~]*?\S|\S)\1/g, "$2"); // emphasis
  x = x.replace(/[*_#>|~]+/g, " ");
  x = x.replace(/\s+/g, " ").trim();
  return /[\p{L}\p{N}]/u.test(x) ? x : "";
}

/**
 * Reads a streamed reply sentence by sentence and decides what to say.
 * push() returns the text to speak now (or null), end() returns a closing line if anything was held back.
 */
export class SpeechGate {
  private inCode = false;
  private sentences = 0;
  private words = 0;
  private held = false;
  /** cut short for length (a list, the sentence or word budget), not just code or a table */
  private cut = false;
  private saidCode = false;
  private saidTable = false;
  private listItems = 0;
  private extra: string[] = [];

  constructor(private o: SpeakOptions = SPEAK_DEFAULTS) {}

  push(chunk: string): string | null {
    const out: string[] = [];
    for (const line of chunk.split(/\n/)) {
      const fence = /^\s*(```|~~~)/.test(line);
      if (fence) {
        this.inCode = !this.inCode;
        if (this.inCode && !this.saidCode) {
          this.saidCode = true;
          this.extra.push(t(this.o.lang, "codeOnScreen"));
        }
        this.held ||= this.inCode;
        continue;
      }
      if (this.inCode) continue;
      if (/^\s*\|.*\|\s*$/.test(line)) {
        if (!this.saidTable) (this.saidTable = true), this.extra.push(t(this.o.lang, "tableOnScreen"));
        this.held = true;
        continue;
      }
      const isItem = /^\s*([-*+]|\d+[.)])\s+/.test(line);
      if (isItem) {
        this.listItems += 1;
        if (this.listItems > 3) {
          this.held = this.cut = true;
          continue;
        }
      } else if (line.trim()) this.listItems = 0;
      const clean = cleanForSpeech(line, this.o.sounds);
      if (!clean) continue;
      const w = clean.split(/\s+/).length;
      const capS = this.o.maxSentences > 0 && this.sentences >= this.o.maxSentences;
      const capW = this.o.maxWords > 0 && this.words + w > this.o.maxWords && this.words > 0;
      if (capS || capW) {
        this.held = this.cut = true;
        continue;
      }
      this.sentences += Math.max(1, (clean.match(/[.!?؟。](\s|$)/g) ?? []).length);
      this.words += w;
      out.push(clean);
    }
    // code and table notices go out as soon as they come up, once
    if (this.extra.length && this.words < (this.o.maxWords || Infinity)) out.push(...this.extra.splice(0));
    else this.extra.length = 0;
    const s = out.join(" ").trim();
    return s || null;
  }

  /** Call when the reply is complete. */
  end(): string | null {
    return this.cut ? t(this.o.lang, "restOnScreen") : null;
  }

  get trimmed() {
    return this.held;
  }
}

/** The whole reply, made speakable in one go. */
export function speakable(text: string, o: Partial<SpeakOptions> = {}): string {
  const g = new SpeechGate({ ...SPEAK_DEFAULTS, ...o });
  const parts: string[] = [];
  // split into sentences but keep line structure for lists, code and tables
  for (const line of text.split(/\n/)) {
    const pieces = /^\s*(```|~~~|\|)/.test(line) ? [line] : line.split(/(?<=[.!?؟])\s+(?=\S)/);
    for (const p of pieces) {
      const s = g.push(p);
      if (s) parts.push(s);
    }
  }
  const tail = g.end();
  if (tail) parts.push(tail);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
