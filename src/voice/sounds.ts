/**
 * The sounds a person makes between words: a laugh, a sigh, a gasp. A brain writes [[sound:laugh]] where it belongs;
 * the living voice performs it there and the face goes along. Every other voice, and the text on screen, leaves it
 * out. Pure, shared by the server and the window.
 */
export const SOUNDS = ["laugh", "sigh", "gasp", "breath", "cough", "uhm", "oh"] as const;
export type SoundName = (typeof SOUNDS)[number];
export const isSound = (x: string): x is SoundName => (SOUNDS as readonly string[]).includes(x);

const ONE = SOUNDS.join("|");
/** as the brains write it, and as the voice model reads it */
export const inline = (s: SoundName) => `[[sound:${s}]]`;
const WRITTEN = new RegExp(`\\[\\[\\s*sound\\s*:\\s*(${ONE})\\s*\\]\\]`, "gi");
const PLAIN = new RegExp(`\\[(${ONE})\\]`, "gi");

/** [[sound:laugh]] as [laugh], the way the living voice reads it. */
export const forVoice = (t: string) => t.replace(WRITTEN, (_m, s: string) => ` [${s.toLowerCase()}] `);
/** Text without any of them. */
export const noSounds = (t: string) => t.replace(WRITTEN, " ").replace(PLAIN, " ").replace(/\s+/g, " ").replace(/\s+([,.!?…])/g, "$1").trim();
export const hasSound = (t: string) => new RegExp(PLAIN.source, "i").test(t);

/** Written laughter and sighs ("Hahaha!", "*sighs*") are performed too, not read out letter by letter. */
export function performed(t: string): string {
  return forVoice(t)
    .replace(/\*?\b(?:ha(?:ha)+h?|he(?:he)+|a?ha(?:ha)+)\b\*?[,.!…]*/gi, " [laugh] ")
    .replace(/\*\s*(?:soft(?:ly)? |quiet(?:ly)? |little )?(laugh|chuckle|giggle|sigh|gasp|cough)(?:s|ing)?(?: softly| quietly)?\s*\*/gi, (_m, w: string) => ` [${/^(?:laugh|chuckle|giggle)/i.test(w) ? "laugh" : w.toLowerCase()}] `)
    .replace(/(?:\[laugh\]\s*){2,}/g, "[laugh] ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Piece { sound?: SoundName; text?: string }
/** Text cut at its sounds, in order. */
export function pieces(t: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of t.matchAll(PLAIN)) {
    const text = t.slice(at, m.index).trim();
    if (text) out.push({ text });
    out.push({ sound: m[1].toLowerCase() as SoundName });
    at = m.index! + m[0].length;
  }
  const rest = t.slice(at).trim();
  if (rest) out.push({ text: rest });
  return out;
}
