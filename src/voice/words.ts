/**
 * Your own words: names and terms the recogniser gets wrong ("got them" → "Gautham"), and tidying
 * for dictation (no "um"s, no word said twice by accident). Pure text, shared by server and window.
 */
export interface Word {
  /** what she tends to hear; several, separated by commas */
  hear: string;
  /** what it should say */
  write: string;
}

export function normWords(x: unknown): Word[] {
  return (Array.isArray(x) ? x : [])
    .filter((w: any) => w && typeof w.write === "string" && w.write.trim())
    .map((w: any) => ({ hear: String(typeof w.hear === "string" ? w.hear : "").trim().slice(0, 200), write: w.write.trim().slice(0, 80) }))
    .slice(0, 200);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Put your words right in what was heard. */
export function fixWords(text: string, words: Word[]): string {
  let t = text;
  for (const w of words) {
    // the word itself too, however it was capitalised
    const heard = [...w.hear.split(","), w.write].map((x) => x.trim()).filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
    if (!heard.length) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${heard.map((x) => esc(x).replace(/\s+/g, "[\\s-]+")).join("|")})(?![\\p{L}\\p{N}])`, "giu"), () => w.write);
  }
  return t;
}

/** Dictation without the hesitations. */
export function tidySpeech(text: string): string {
  return text
    .replace(/(^|[\s,])(?:u+m+|u+h+m*|e+r+m*|h+m+|ähm?|öhm?)(?=[\s,.!?]|$)[,.]?/giu, "$1")
    // "I I think", "the the": said twice by accident
    .replace(/\b(i|the|a|an|to|and|of|in|is|it|we|you|that|my)(?:[\s,]+\1\b)+/gi, "$1")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/^[\s,]+/, "")
    .replace(/,\s*,/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^(\p{Ll})/u, (c) => (/^\p{Lu}/u.test(text.trim()) ? c.toUpperCase() : c));
}
