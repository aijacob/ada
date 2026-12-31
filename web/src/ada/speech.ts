/**
 * What the mouth does for each sound. Words become sounds (phonemes), sounds become mouth shapes,
 * and the shapes are laid along the voice: exactly, by listening to where each sound falls in the
 * audio, or by the clock when the voice comes from the system and can't be listened to.
 */
import { clamp } from "./gl";
import type { Mouth } from "./face";
import { pieces, type SoundName } from "../../../src/voice/sounds";

export type Shape = "rest" | "MBP" | "FV" | "TH" | "TD" | "L" | "S" | "SH" | "KG" | "R" | "W" | "OO" | "OH" | "AW" | "AA" | "AE" | "EH" | "IH" | "EE" | "UH" | "ER" | "H";
type S = Omit<Mouth, "s" | "sk">;
const m = (o: number, w = 0, r = 0, up = 0, lo = 0, t = 0, f = 0, p = 0): S => ({ o, w, r, up, lo, t, f, p });

export const SHAPES: Record<Shape, S> = {
  rest: m(0),
  MBP: m(0, 0, 0, 0, 0, 0, 0, 1),
  FV: m(0.05, 0.1, 0, 0.2, 0, 0, 1),
  TH: m(0.2, 0.2, 0, 0.75, 0.1, 1),
  TD: m(0.2, 0.25, 0, 0.8, 0.35, 0.8),
  L: m(0.34, 0.1, 0, 0.7, 0, 0.9),
  S: m(0.15, 0.65, 0, 1, 0.95),
  SH: m(0.24, -0.5, 0.65, 0.95, 0.85),
  KG: m(0.28, 0.1, 0, 0.5, 0.15, 0.2),
  R: m(0.24, -0.55, 0.6, 0.5, 0.1, 0.4),
  W: m(0.12, -1, 1),
  OO: m(0.2, -0.95, 1),
  OH: m(0.5, -0.65, 0.9, 0.1),
  AW: m(0.66, -0.35, 0.6, 0.2),
  AA: m(0.9, 0.1, 0.1, 0.45, 0.1),
  AE: m(0.72, 0.65, 0, 0.7, 0.1),
  EH: m(0.5, 0.5, 0, 0.75, 0.1, 0.1),
  IH: m(0.32, 0.45, 0, 0.75, 0.15, 0.2),
  EE: m(0.24, 0.95, 0, 0.9, 0.35, 0.2),
  UH: m(0.42, 0.05, 0.1, 0.45, 0, 0.1),
  ER: m(0.3, -0.45, 0.5, 0.55, 0.15, 0.3),
  H: m(0.36, 0.1, 0, 0.35),
};

/** a sound: its shape, how long it usually lasts (seconds), and what it sounds like: vowel, hum, hiss, stop, pause, or not a word at all (a laugh) */
type Kind = "v" | "n" | "f" | "s" | "-" | "*";
interface Sound { v: Shape; d: number; k: Kind; word: number; act?: SoundName }
/** how a laugh or a sigh looks: the mouth while it sounds, and between its beats; and how long it usually takes */
const ACTS: Record<SoundName, [Shape, Shape, number]> = {
  laugh: ["AE", "EH", 0.9], sigh: ["OH", "rest", 0.9], gasp: ["AA", "AA", 0.45], breath: ["H", "rest", 0.45], cough: ["UH", "rest", 0.6], uhm: ["UH", "MBP", 0.5], oh: ["OH", "OO", 0.45],
};

const IPA: Record<string, [Shape, number, Kind][]> = {
  p: [["MBP", 0.08, "s"]], b: [["MBP", 0.07, "s"]], m: [["MBP", 0.07, "n"]],
  f: [["FV", 0.09, "f"]], v: [["FV", 0.06, "f"]],
  "θ": [["TH", 0.09, "f"]], "ð": [["TH", 0.05, "f"]],
  t: [["TD", 0.07, "s"]], d: [["TD", 0.055, "s"]], n: [["TD", 0.06, "n"]], "ɾ": [["TD", 0.03, "n"]], "ʔ": [["TD", 0.03, "s"]], "ɲ": [["TD", 0.06, "n"]],
  l: [["L", 0.06, "n"]], "ɫ": [["L", 0.06, "n"]], "ɬ": [["L", 0.07, "f"]],
  s: [["S", 0.1, "f"]], z: [["S", 0.08, "f"]],
  "ʃ": [["SH", 0.1, "f"]], "ʒ": [["SH", 0.08, "f"]], "ʧ": [["TD", 0.03, "s"], ["SH", 0.08, "f"]], "ʤ": [["TD", 0.03, "s"], ["SH", 0.06, "f"]],
  k: [["KG", 0.08, "s"]], g: [["KG", 0.06, "s"]], "ɡ": [["KG", 0.06, "s"]], "ŋ": [["KG", 0.07, "n"]], x: [["KG", 0.09, "f"]], q: [["KG", 0.08, "s"]], "ɣ": [["KG", 0.07, "n"]],
  r: [["R", 0.06, "n"]], "ɹ": [["R", 0.06, "n"]], "ɻ": [["R", 0.06, "n"]], "ʁ": [["R", 0.06, "n"]], w: [["W", 0.06, "n"]], "ʍ": [["W", 0.07, "f"]], j: [["EE", 0.05, "n"]], h: [["H", 0.06, "f"]], "ħ": [["H", 0.08, "f"]], "ʕ": [["AA", 0.06, "n"]],
  i: [["EE", 0.09, "v"]], "ɪ": [["IH", 0.07, "v"]], "ᵻ": [["IH", 0.05, "v"]], y: [["OO", 0.09, "v"]], e: [["EH", 0.09, "v"]], "ɛ": [["EH", 0.09, "v"]], "æ": [["AE", 0.12, "v"]], a: [["AA", 0.1, "v"]], "ɑ": [["AA", 0.12, "v"]], "ɐ": [["UH", 0.07, "v"]], "ʌ": [["UH", 0.09, "v"]], "ə": [["UH", 0.05, "v"]], "ɚ": [["ER", 0.08, "v"]], "ɜ": [["ER", 0.11, "v"]], "ɝ": [["ER", 0.11, "v"]], "ɔ": [["AW", 0.11, "v"]], "ɒ": [["AW", 0.1, "v"]], o: [["OH", 0.1, "v"]], u: [["OO", 0.09, "v"]], "ʊ": [["OO", 0.07, "v"]], "ø": [["OH", 0.1, "v"]], "œ": [["OH", 0.1, "v"]], "ɯ": [["IH", 0.08, "v"]],
  // the voice model's own letters for two-part vowels
  A: [["EH", 0.08, "v"], ["EE", 0.06, "v"]], I: [["AA", 0.09, "v"], ["EE", 0.06, "v"]], O: [["OH", 0.08, "v"], ["OO", 0.06, "v"]], W: [["AA", 0.09, "v"], ["OO", 0.06, "v"]], Y: [["AW", 0.08, "v"], ["EE", 0.06, "v"]], Q: [["OH", 0.08, "v"], ["OO", 0.06, "v"]],
};

/** Sounds written the way dictionaries write them (IPA), as mouth shapes with their usual lengths. */
export function fromPhonemes(ipa: string): Sound[] {
  const out: Sound[] = [];
  let word = 0;
  const s = ipa.replace(/t͡ʃ|tʃ/g, "ʧ").replace(/d͡ʒ|dʒ/g, "ʤ").normalize("NFC");
  for (const c of s) {
    if (/\s/.test(c)) {
      if (out.length && out.at(-1)!.word === word) word++;
      continue;
    }
    if (/[.!?…]/.test(c)) out.push({ v: "rest", d: 0.28, k: "-", word });
    else if (/[,;:—–]/.test(c)) out.push({ v: "rest", d: 0.16, k: "-", word });
    else if (c === "ː" && out.length) out.at(-1)!.d *= 1.5;
    else if (c === "ˈ" || c === "ˌ") continue;
    else for (const [v, d, k] of IPA[c] ?? []) out.push({ v, d, k, word });
  }
  return out;
}

/** English spelling, read well enough for a mouth to follow, when nothing better is at hand. */
export function fromSpelling(text: string): Sound[] {
  const rules: [RegExp, string][] = [
    [/^(?:tion|sion)/, "ʃən"], [/^(?:ture)/, "ʧɚ"], [/^igh/, "I"], [/^(?:eau)/, "O"], [/^ough/, "ɔf"], [/^(?:tch|ch)/, "ʧ"], [/^sh/, "ʃ"], [/^th/, "ð"], [/^ph/, "f"], [/^wh/, "w"], [/^ck/, "k"], [/^ng/, "ŋ"], [/^qu/, "kw"], [/^kn/, "n"], [/^wr/, "ɹ"], [/^dge/, "ʤ"],
    [/^(?:ee|ea|ie(?!s?$))/, "iː"], [/^oo/, "uː"], [/^(?:ou|ow)/, "W"], [/^(?:oi|oy)/, "Y"], [/^(?:ai|ay|ei|ey)/, "A"], [/^(?:au|aw)/, "ɔ"], [/^oa/, "O"], [/^(?:er|ir|ur)(?![aeiou])/, "ɜ"], [/^ar(?![aeiou])/, "ɑɹ"], [/^or(?![aeiou])/, "ɔɹ"], [/^ew/, "u"],
    [/^a(?=[bcdfgklmnprstvz]e\b)/, "A"], [/^i(?=[bcdfgklmnprstvz]e\b)/, "I"], [/^o(?=[bcdfgklmnprstvz]e\b)/, "O"], [/^u(?=[bcdfgklmnprstvz]e\b)/, "uː"], [/^e\b/, ""], [/^y\b/, "i"], [/^c(?=[eiy])/, "s"], [/^g(?=[eiy])/, "ʤ"],
    [/^([bcdfgklmnprstz])\1/, "$"], [/^a/, "æ"], [/^e/, "ɛ"], [/^i/, "ɪ"], [/^o/, "ɑ"], [/^u/, "ʌ"], [/^y/, "ɪ"], [/^c/, "k"], [/^j/, "ʤ"], [/^x/, "ks"], [/^r/, "ɹ"], [/^[bdfghklmnpstvwz]/, "$"],
  ];
  const small: Record<string, string> = { the: "ðə", a: "ə", i: "I", you: "juː", to: "tə", of: "ʌv", is: "ɪz", are: "ɑɹ", was: "wʌz", were: "wɜ", have: "hæv", do: "duː", what: "wʌt", who: "huː", one: "wʌn", two: "tuː", there: "ðɛɹ", they: "ðA", your: "jɔɹ", he: "hiː", she: "ʃiː", we: "wiː", me: "miː", be: "biː", no: "nO", so: "sO", go: "gO", ada: "Adə", my: "mI", by: "bI", hello: "hɛlO", said: "sɛd", some: "sʌm", come: "kʌm", love: "lʌv" };
  const digits = ["zɪɹO", "wʌn", "tuː", "θɹiː", "fɔɹ", "fIv", "sɪks", "sɛvən", "At", "nIn"];
  let ipa = "";
  for (const w of text.toLowerCase().match(/[a-z']+|\d|[.,;:!?…]|[^\x00-\x7f]+/g) ?? []) {
    if (/^[.,;:!?…]/.test(w)) ipa = ipa.trimEnd() + w + " ";
    else if (/^\d$/.test(w)) ipa += digits[+w] + " ";
    else if (/[^\x00-\x7f]/.test(w)) ipa += [...w].map((_, i) => (i % 2 ? "ɑ" : "n")).join("") + " ";
    else if (small[w]) ipa += small[w] + " ";
    else {
      let r = w.replace(/'/g, "");
      while (r) {
        const hit = rules.find(([re]) => re.test(r));
        if (!hit) { r = r.slice(1); continue; }
        const got = r.match(hit[0])![0];
        ipa += hit[1] === "$" ? (got[0] === "g" ? "g" : got[0]) : hit[1];
        r = r.slice(got.length);
      }
      ipa += " ";
    }
  }
  return fromPhonemes(ipa);
}

/** Mouth shapes with the moment each one begins, in seconds from the start of the voice. */
export interface Track { at: number[]; v: Shape[]; word: number[]; dur: number; /** laughs and sighs, and when */ acts?: { at: number; to: number; what: SoundName }[] }

/** By the clock: every sound its usual length, stretched to the time there is. */
export function byClock(sounds: Sound[], dur?: number): Track {
  const sum = sounds.reduce((n, s) => n + s.d, 0) || 1, k = dur ? dur / sum : 1;
  const tr: Track = { at: [], v: [], word: [], dur: sum * k };
  let t = 0;
  for (const s of sounds) {
    tr.at.push(t), tr.v.push(s.v), tr.word.push(s.word);
    if (s.act) (tr.acts ??= []).push({ at: t, to: t + s.d * k, what: s.act });
    t += s.d * k;
  }
  return tr;
}

/**
 * Told by the voice model itself: every symbol it spoke and how long it held it. The sound comes a
 * little before the model's own count: measured over 250 sentences in 28 voices, lips are closed for
 * "p" and "b" 60 thousandths of a second earlier than it says.
 */
export function byModel(symbols: string[], seconds: number[], early = 0.06): Track {
  const tr: Track = { at: [], v: [], word: [], dur: seconds.reduce((n, s) => n + s, 0) };
  let t = 0, word = 0, lead = 0;
  symbols.forEach((c, i) => {
    // the mark for a stressed syllable has a length of its own: it belongs to the vowel after it
    if (c === "ˈ" || c === "ˌ") return void (lead += seconds[i] ?? 0);
    const d = (seconds[i] ?? 0) + lead, s = /[.,;:!?…—\s$]/.test(c) ? [] : fromPhonemes(c);
    if (/\s/.test(c)) word++;
    s.forEach((x, j) => (tr.at.push(t + (d * j) / s.length), tr.v.push(x.v), tr.word.push(word)));
    lead = 0;
    // a pause long enough to see
    if (!s.length && d > 0.07) (tr.at.push(t), tr.v.push("rest"), tr.word.push(word));
    t += d;
  });
  tr.at = tr.at.map((x) => Math.max(0, x - early));
  return tr;
}

/** What the voice is doing every hundredth of a second: how loud, and how much of it is hiss. */
export function listen(pcm: Float32Array, rate: number) {
  const hop = Math.round(rate / 100), win = Math.round(rate * 0.02), n = Math.max(1, Math.floor((pcm.length - win) / hop));
  const loud = new Float32Array(n), hiss = new Float32Array(n);
  let peak = 1e-6;
  for (let i = 0; i < n; i++) {
    let e = 0, d = 0, prev = pcm[i * hop];
    for (let j = 1; j < win; j++) {
      const x = pcm[i * hop + j];
      e += x * x;
      d += (x - prev) * (x - prev);
      prev = x;
    }
    loud[i] = Math.sqrt(e / win);
    // a hiss changes fast from one sample to the next, a vowel slowly
    hiss[i] = e > 1e-7 ? clamp((d / (e * 4)) * 3.2 * (24000 / rate) ** -1) : 0;
    peak = Math.max(peak, loud[i]);
  }
  // loudness the way an ear hears it: 0 at 40 decibels below the loudest, 1 at the loudest
  for (let i = 0; i < n; i++) loud[i] = clamp(1 + (20 * Math.log10(loud[i] / peak + 1e-6)) / 40);
  return { loud, hiss };
}

/**
 * By ear: the sounds are known and so is the audio, so each sound is put where it fits best.
 * Every way of cutting the audio into those sounds is weighed (dynamic programming), by how well
 * loudness and hiss match and how natural the lengths are.
 */
export function byEar(sounds: Sound[], pcm: Float32Array, rate: number): Track {
  const { loud, hiss } = listen(pcm, rate);
  const T = loud.length, dur = pcm.length / rate;
  const list: Sound[] = [{ v: "rest", d: 0.08, k: "-", word: -1 }, ...sounds, ...(sounds.at(-1)?.k === "-" ? [] : [{ v: "rest", d: 0.12, k: "-", word: sounds.at(-1)?.word ?? 0 } as Sound])];
  const N = list.length;
  if (N > 900 || T < N * 1.5) return byClock(sounds, dur);
  const cost = (k: Kind, i: number) => {
    const l = loud[i], h = hiss[i];
    if (k === "v") return (l < 0.75 ? (0.75 - l) * 3 : 0) + h * 1.6;
    if (k === "n") return Math.abs(l - 0.66) * 1.6 + h * 1.2;
    if (k === "f") return (1 - h) * 1.5 + (l > 0.85 ? (l - 0.85) * 4 : 0) + (l < 0.12 ? 1 : 0);
    if (k === "s") return l * 1.3 + (1 - h) * 0.15;
    // a laugh is anything but a word: it gets what the words don't want
    if (k === "*") return 0.3;
    return l * 5;
  };
  const kinds: Kind[] = ["v", "n", "f", "s", "-", "*"], sum: Record<string, Float32Array> = {};
  for (const k of kinds) {
    const c = (sum[k] = new Float32Array(T + 1));
    for (let i = 0; i < T; i++) c[i + 1] = c[i] + cost(k, i);
  }
  // how fast this voice speaks
  let voiced = 0;
  for (const l of loud) if (l > 0.18) voiced++;
  const pace = clamp(voiced / 100 / (list.reduce((n, s) => n + (s.k === "-" ? 0 : s.d), 0) || 1), 0.45, 2.4);
  let prev = new Float32Array(T + 1).fill(1e9);
  prev[0] = 0;
  const back: Uint16Array[] = [];
  const length = (s: Sound) => Math.max(1.5, s.d * 100 * (s.k === "-" || s.k === "*" ? 1 : pace));
  const whole = list.reduce((n, s) => n + length(s), 0);
  let expect = 0;
  for (let n = 0; n < N; n++) {
    const s = list[n], want = length(s), lo = s.k === "-" ? 0 : Math.max(1, Math.floor(want * 0.3)), hi = Math.ceil(s.k === "-" ? 160 : want * 3.4 + 4);
    const cur = new Float32Array(T + 1).fill(1e9), b = new Uint16Array(T + 1), c = sum[s.k];
    const mid = ((expect + want) / whole) * T, reach = T * 0.16 + 90;
    for (let e = Math.max(0, Math.floor(mid - reach)); e <= Math.min(T, mid + reach); e++)
      for (let d = lo; d <= hi && d <= e; d++) {
        const p = prev[e - d];
        if (p > 1e8) continue;
        const odd = Math.log((d + 0.6) / (want + 0.6)), v = p + (c[e] - c[e - d]) + odd * odd * (s.k === "-" ? 0.25 : s.k === "*" ? 4 : 1.5);
        if (v < cur[e]) (cur[e] = v), (b[e] = d);
      }
    back.push(b);
    prev = cur;
    expect += want;
  }
  if (prev[T] > 1e8) return byClock(sounds, dur);
  const tr: Track = { at: [], v: [], word: [], dur };
  let e = T, ends = T;
  for (let n = N - 1; n >= 0; n--) {
    e -= back[n][e];
    const s = list[n], word = Math.max(0, s.word);
    if (s.act) {
      // the mouth opens on every beat of it, as loud as it is
      const [open, between] = ACTS[s.act], at: number[] = [], v: Shape[] = [];
      for (let i = e, now: Shape | "" = ""; i < ends; i++) {
        const next = loud[i] > 0.55 ? open : loud[i] > 0.3 ? between : "rest";
        if (next !== now && (!at.length || i / 100 - at.at(-1)! > 0.05)) (at.push(i / 100), v.push(next), (now = next));
      }
      tr.at.unshift(...at), tr.v.unshift(...v), tr.word.unshift(...at.map(() => word));
      (tr.acts ??= []).unshift({ at: e / 100, to: ends / 100, what: s.act });
      ends = e;
      continue;
    }
    ends = e;
    tr.at.unshift(e / 100);
    tr.v.unshift(s.v);
    tr.word.unshift(word);
  }
  return tr;
}

const KEYS = ["o", "w", "r", "up", "lo", "t", "f", "p"] as const;
/** The mouth at a moment, each shape flowing into the next the way real speech does. */
export function mouthAt(tr: Track, t: number, out: S = m(0)): S {
  let i = tr.at.length - 1;
  while (i > 0 && tr.at[i] > t) i--;
  const from = tr.at[i] ?? 0, to = tr.at[i + 1] ?? tr.dur, len = Math.max(0.02, to - from);
  const a = SHAPES[tr.v[i] ?? "rest"], b = SHAPES[tr.v[i + 1] ?? "rest"], z = SHAPES[tr.v[i - 1] ?? "rest"];
  const x = (t - from) / len;
  // the lips get ready early: the next sound is already forming in the last third
  const next = x > 0.62 ? ((x - 0.62) / 0.38) ** 2 * 0.5 : 0, last = x < 0.3 ? (1 - x / 0.3) ** 2 * 0.5 : 0;
  // closed lips and teeth on the lip have to be seen: they don't blend away
  const firm = tr.v[i] === "MBP" || tr.v[i] === "FV" ? 0.35 : 1;
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * next * firm + (z[k] - a[k]) * last * firm;
  if (t < 0 || t > tr.dur) for (const k of KEYS) out[k] = 0;
  return out;
}

let espeak: ((text: string, lang: string) => Promise<string[]>) | null | undefined;
/** The sounds of a sentence, with the laughs and sighs in it ("[laugh] Oh, that's good.") where they are. */
export async function sounds(text: string, lang = "en"): Promise<Sound[]> {
  const out: Sound[] = [];
  for (const p of pieces(text)) {
    const word = (out.at(-1)?.word ?? -1) + 1;
    if (p.sound) out.push({ v: ACTS[p.sound][0], d: ACTS[p.sound][2], k: "*", word, act: p.sound });
    else if (p.text) out.push(...(await ofWords(p.text, lang)).map((s) => ({ ...s, word: s.word + word })));
  }
  return out;
}
/** The sounds of a sentence: from a proper pronouncing dictionary when it's loaded, else from the spelling. */
async function ofWords(text: string, lang = "en"): Promise<Sound[]> {
  if (espeak === undefined) espeak = await import("phonemizer").then((x: any) => x.phonemize as typeof espeak, () => null);
  if (espeak) {
    try {
      const code = lang === "en" ? "en-us" : ({ zh: "cmn", pt: "pt-br" } as Record<string, string>)[lang] ?? lang;
      // punctuation is dropped by the dictionary, and the pauses matter: a piece at a time
      let ipa = "";
      for (const part of text.match(/[^.,;:!?…\n]+|[.,;:!?…\n]+/g) ?? []) ipa = /^[.,;:!?…\n]/.test(part) ? ipa.trimEnd() + part[0].replace("\n", ".") + " " : ipa + (/\p{L}|\p{N}/u.test(part) ? (await espeak(part, code)).join(" ") + " " : " ");
      const s = fromPhonemes(ipa);
      if (s.length) return s;
    } catch {
      /* the spelling will do */
    }
  }
  return fromSpelling(text);
}
