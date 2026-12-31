/**
 * Names the way they sound. A recogniser writes "Gotham" for Gautham and "Prea" for Priya: it knows the sounds, not
 * your contacts. These compare how two names sound, so a name that was heard finds the one that was meant. Pure.
 */

/** A name as its sounds: consonants, roughly as English ears group them, and whether it starts with a vowel. */
export function soundKey(s: string): string {
  let t = s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  if (!t) return "";
  t = t
    .replace(/^(?:kn|gn|pn|wr)/, (m) => m[1])
    .replace(/^x/, "s")
    .replace(/tch|tsch|cch/g, "C")
    .replace(/sch|sh|ssi|tio/g, "S")
    .replace(/ch(?=[rl])/g, "k")
    .replace(/ch/g, "C")
    .replace(/ph/g, "f")
    .replace(/th|dh/g, "t")
    .replace(/gh(?=[^aeiou]|$)/g, "")
    .replace(/([bgjkp])h/g, "$1")
    .replace(/ck|q/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/dg|j|zh/g, "J")
    .replace(/g(?=[eiy])/g, "J")
    .replace(/w(?=[aeiou])/g, "v")
    .replace(/d/g, "t")
    .replace(/b/g, "p")
    .replace(/(.)\1+/g, "$1");
  const vowel = /^[aeiouy]/.test(t) ? "A" : "";
  return vowel + t.replace(/[aeiouywh]/g, "").replace(/(.)\1+/g, "$1");
}

/** Letters apart. */
export function apart(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return d[b.length];
}

/** How alike two names are, 0 to 1: how they sound first, how they are spelled second. */
export function alike(heard: string, name: string): number {
  const h = heard.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const n = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (!h || !n) return 0;
  if (h === n) return 1;
  const spelled = 1 - apart(h, n) / Math.max(h.length, n.length);
  const [kh, kn] = [soundKey(h), soundKey(n)];
  const sound = kh && kn ? 1 - apart(kh, kn) / Math.max(kh.length, kn.length) : 0;
  // one lone consonant says little ("Ada", "Eddie"): the spelling has to agree
  const weight = Math.min(kh.length, kn.length) >= 2 ? 0.62 : 0.4;
  return sound * weight + spelled * (1 - weight);
}

/** The one that was meant, or null when nothing is close, or two are as close as each other. */
export function closest<T>(heard: string, list: readonly T[], name: (x: T) => string | string[], need = 0.74): T | null {
  let best: T | null = null;
  let top = 0;
  let next = 0;
  for (const x of list) {
    const names = name(x);
    const score = Math.max(0, ...(Array.isArray(names) ? names : [names]).map((n) => alike(heard, n)));
    if (score > top) (next = top), (top = score), (best = x);
    else if (score > next) next = score;
  }
  return top >= need && (top - next > 0.05 || top === 1) ? best : null;
}
