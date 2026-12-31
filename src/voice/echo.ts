/**
 * Her own voice, picked up by the microphone and written down as if you had said it: without this she
 * answers herself, and seems to repeat what she just said. Pure text, used by her window.
 */
const flat = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** `heard` came `ms` after she stopped speaking (0: while she was); `said` is what she said in that time. */
export function isEcho(heard: string, said: string, ms: number): boolean {
  if (ms > 5000) return false;
  const h = flat(heard).split(" ").filter(Boolean), s = ` ${flat(said)} `;
  // one word ("yes", "stop") is always yours
  if (h.length < 2 || s.length < 4) return false;
  // word for word the end of what she said, straight after it
  if (ms < 1400 && s.includes(` ${h.join(" ")} `)) return h.length > 2 || s.trimEnd().endsWith(h.join(" "));
  if (h.length < 4) return false;
  // longer: nearly all of it in the same order, a word or two misheard
  const w = s.trim().split(" ");
  let at = 0, both = 0;
  for (const x of h) {
    const i = w.indexOf(x, at);
    if (i >= 0 && i - at < 6) (both++, (at = i + 1));
  }
  return both / h.length >= 0.8;
}
