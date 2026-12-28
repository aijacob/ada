/** Numbers the way people say them, turned into digits: "a hundred and twenty five" → 125, "two point five" → 2.5. Pure. */
const ONES: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const BIG: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000, billion: 1_000_000_000 };

/** The same text with every spoken number written in digits. */
export function digits(text: string): string {
  const words = text.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(one|two|three|four|five|six|seven|eight|nine)\b/gi, "$1 $2").split(/(\s+)/);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const r = read(words, i);
    if (r) {
      out.push(String(r.value) + r.tail);
      i = r.next;
    } else out.push(words[i++]);
  }
  return out.join("");
}

function read(words: string[], start: number): { value: number; next: number; tail: string } | null {
  let i = start;
  let total = 0;
  let cur = -1;
  let last = "";
  let tail = "";
  let end = start;
  const clean = (w: string) => /^([a-z]+)([.,!?%]*)$/i.exec(w ?? "");
  for (;;) {
    const m = clean(words[i]);
    if (!m) break;
    const w = m[1].toLowerCase();
    if ((w === "a" || w === "an") && cur < 0 && BIG[clean(words[i + 2])?.[1].toLowerCase() ?? ""]) cur = 1;
    else if (w in ONES && (cur < 0 || last === "big" || (last === "tens" && ONES[w] < 10 && ONES[w] > 0))) (cur = Math.max(cur, 0) + ONES[w]), (last = "ones");
    else if (w in TENS && (cur < 0 || last === "big")) (cur = Math.max(cur, 0) + TENS[w]), (last = "tens");
    else if (w === "hundred" && cur > 0 && cur < 100) (cur *= 100), (last = "big");
    else if (w in BIG && w !== "hundred" && cur > 0) (total += cur * BIG[w]), (cur = 0), (last = "big");
    else if (w === "and" && last === "big" && ((clean(words[i + 2])?.[1].toLowerCase() ?? "") in ONES || (clean(words[i + 2])?.[1].toLowerCase() ?? "") in TENS)) {
      i += 2;
      continue;
    } else if (w === "point" && cur >= 0 && (clean(words[i + 2])?.[1].toLowerCase() ?? "") in ONES) {
      let frac = "";
      let j = i + 2;
      for (; clean(words[j]) && clean(words[j])![1].toLowerCase() in ONES && ONES[clean(words[j])![1].toLowerCase()] < 10; j += 2) (frac += ONES[clean(words[j])![1].toLowerCase()]), (tail = clean(words[j])![2]);
      return { value: Number(`${total + cur}.${frac}`), next: Math.min(j - 1, words.length), tail };
    } else break;
    end = i + 1;
    tail = m[2];
    if (tail) break;
    i += 2;
  }
  if (cur < 0 || (cur === 1 && total === 0 && last === "")) return null;
  return { value: total + Math.max(cur, 0), next: end, tail };
}

/** "thirty percent", "30%", "half", "a quarter", "full": 0 to 100, or null. */
export function percent(s: string): number | null {
  const t = digits(s.toLowerCase()).replace(/\s+/g, " ").trim();
  if (/^(?:half|halfway|the middle|50 50)$/.test(t)) return 50;
  if (/^(?:a |one |1 )?quarter$/.test(t)) return 25;
  if (/^(?:3|three) quarters$/.test(t)) return 75;
  if (/^(?:full|max|maximum|the max|the maximum|all the way|all the way up|full blast)$/.test(t)) return 100;
  if (/^(?:min|minimum|the minimum|the lowest|nothing|0|off)$/.test(t)) return 0;
  const m = /^(\d{1,3})(?:\s*(?:%|per ?cent))?$/.exec(t);
  return m && Number(m[1]) <= 100 ? Number(m[1]) : null;
}
