import { normWords, type Word } from "./words.js";

/**
 * Voice training: you read a few sentences, ADA compares what she heard with what was written, and keeps what
 * she got wrong about YOUR names and terms as "your words", so she writes them right from then on. She also
 * reads the microphone itself (too quiet, too loud, a noisy room) and says what would help. And when you correct
 * her in passing ("no, I said Gautham"), she learns from that too. No model is changed and nothing leaves the
 * computer: what she learns is a short list you can read and edit under Settings, Voice, Your words. Pure.
 */

/** Sentences that cover the sounds of English and the things people ask her for. */
export const TRAIN_SENTENCES = [
  "Ada, what's the weather like tomorrow morning?",
  "Open my documents and find the invoice from last week.",
  "Remind me to call the office at a quarter past three.",
  "Send a message to say I'm running fifteen minutes late.",
  "Turn the volume down and play something quiet.",
  "Search the web for flights to Kochi in January.",
  "Take a screenshot and save it to the desktop.",
  "Which meetings do I have on Thursday afternoon?",
  "Read me the newest email, then archive it.",
  "Switch to Mint, and tell her a joke about rubber ducks.",
];

/** The training set: the fixed sentences, then each of your own words in two different sentences. */
export function trainingSet(personal: string[]): string[] {
  const mine = [...new Set(personal.map((p) => p.trim()).filter((p) => p.length > 1 && p.length < 40))].slice(0, 6);
  const frames: [string, string][] = [
    ["Ada, tell me about {x}.", "Add a note that says {x}."],
    ["Open {x} for me, please.", "What do you know about {x}?"],
    ["Write {x} at the top of the page.", "Search my files for {x}."],
  ];
  const out = [...TRAIN_SENTENCES];
  mine.forEach((x, i) => {
    const [a, b] = frames[i % frames.length];
    out.push(a.replace("{x}", x), b.replace("{x}", x));
  });
  return out;
}

/** Words so common that hearing one of them must never be rewritten into something else. */
const COMMON = new Set(
  "a an the and or but so if then than that this these those there here it its is are was were be been am i you he she we they me him her us them my your his our their mine yours what which who whom whose when where why how not no yes do does did done have has had having will would can could should shall may might must to of in on at by for with from up down out over under into about after before again off as all any some one two three four five six seven eight nine ten more most much many few new old good bad big small first last next other same just only also very too now today tomorrow yesterday please thanks thank ok okay open close find send read play stop start call tell say said get got give make take put go come see look turn set add show know think want need like time day week month year file page note message email".split(
    " ",
  ),
);

const tokens = (s: string): string[] =>
  s
    .replace(/[’]/g, "'")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
const key = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Letters two words share, by edits: 1 the same, 0 nothing alike. */
export function closeness(a: string, b: string): number {
  const x = key(a),
    y = key(b);
  if (!x.length && !y.length) return 1;
  if (!x.length || !y.length) return 0;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[y.length] / Math.max(x.length, y.length);
}

export interface Slip {
  /** what was meant, as written */
  said: string;
  /** what she heard in its place ("" when she dropped it) */
  heard: string;
}
export interface Compared {
  said: string;
  heard: string;
  words: number;
  right: number;
  slips: Slip[];
  /** the two, word against word: s what was read, h what she heard there, ok when they are the same */
  ops: { s?: string; h?: string; ok: boolean }[];
}

/** Line up what was read with what she heard, word by word. */
export function compare(said: string, heard: string): Compared {
  const a = tokens(said),
    b = tokens(heard);
  const n = a.length,
    m = b.length;
  // edit distance over words; a near miss ("Kochi", "Cochi") costs less than an unrelated word, so it lines up with it
  const cost = (i: number, j: number) => (key(a[i]) === key(b[j]) ? 0 : 1 - closeness(a[i], b[j]) * 0.5);
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost(i - 1, j - 1));
  const ops: { s?: string; h?: string; ok: boolean }[] = [];
  let i = n,
    j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(d[i][j] - (d[i - 1][j - 1] + cost(i - 1, j - 1))) < 1e-9) (ops.push({ s: a[i - 1], h: b[j - 1], ok: key(a[i - 1]) === key(b[j - 1]) }), i--, j--);
    else if (i > 0 && Math.abs(d[i][j] - (d[i - 1][j] + 1)) < 1e-9) (ops.push({ s: a[i - 1], ok: false }), i--);
    else (ops.push({ h: b[j - 1], ok: false }), j--);
  }
  ops.reverse();
  const slips: Slip[] = [];
  let run: { s: string[]; h: string[] } | null = null;
  let right = 0;
  for (const o of ops) {
    if (o.ok) {
      right++;
      if (run) (slips.push({ said: run.s.join(" "), heard: run.h.join(" ") }), (run = null));
      continue;
    }
    run ??= { s: [], h: [] };
    if (o.s) run.s.push(o.s);
    if (o.h) run.h.push(o.h);
  }
  if (run) slips.push({ said: run.s.join(" "), heard: run.h.join(" ") });
  return { said, heard, words: n, right, slips: slips.filter((s) => key(s.said) !== key(s.heard)), ops };
}

/** Share of the words she got right, 0 to 1. */
export function accuracy(rounds: Compared[]): number {
  const words = rounds.reduce((s, r) => s + r.words, 0);
  return words ? rounds.reduce((s, r) => s + r.right, 0) / words : 1;
}

const isCommon = (phrase: string) => tokens(phrase).every((w) => COMMON.has(key(w)));
const properIn = (said: string, sentence: string) => {
  // a capital inside the sentence (not its first word) marks a name
  const all = tokens(sentence);
  return tokens(said).some((w) => /^\p{Lu}/u.test(w) && key(all[0] ?? "") !== key(w));
};

/** Add what to hear for one written word, without doubling anything. */
function learn(have: Word[], write: string, hear: string): Word | null {
  const h = hear.trim().toLowerCase();
  if (!h || key(h) === key(write)) return null;
  const at = have.find((w) => key(w.write) === key(write));
  if (at) {
    const known = at.hear.split(",").map((x) => key(x));
    if (known.includes(key(h))) return null;
    at.hear = [at.hear, h].filter(Boolean).join(", ").slice(0, 200);
    return at;
  }
  const w = { hear: h, write };
  have.push(w);
  return w;
}

export interface Lessons {
  /** the whole list, with what was learned in it */
  words: Word[];
  /** only what is new */
  learned: Word[];
}

/**
 * What to keep from a training session: slips on your own words and on names. Ordinary words she misheard once are
 * left alone (rewriting "their" to "there" everywhere would do more harm than good); a slip made of common words only
 * ("got them" for "Gautham") is kept when it happened twice.
 */
export function lessons(rounds: Compared[], personal: string[], have: Word[]): Lessons {
  const words = normWords(JSON.parse(JSON.stringify(have)));
  const mine = new Set(personal.map(key).filter(Boolean));
  const seen = new Map<string, number>();
  const learned: Word[] = [];
  const picks: { write: string; hear: string }[] = [];
  const phrases = personal.map((p) => tokens(p)).filter((p) => p.length > 1);
  for (const r of rounds) {
    // one of your terms of several words ("Old Port" heard as "all port") is learned whole, never word by word
    const inPhrase = new Set<string>();
    for (const p of phrases) {
      for (let at = 0; at < r.ops.length; at++) {
        let k = at,
          n = 0;
        const h: string[] = [];
        let wrong = false;
        for (; k < r.ops.length && n < p.length; k++) {
          const o = r.ops[k];
          if (o.s !== undefined && key(o.s) !== key(p[n])) break;
          if (o.s !== undefined) n++;
          if (o.h) h.push(o.h);
          wrong ||= !o.ok;
        }
        if (n < p.length) continue;
        // what she added right after it belongs to it too ("Gautham" heard as "got" and "them")
        for (; k < r.ops.length && r.ops[k].s === undefined; k++) (h.push(r.ops[k].h!), (wrong = true));
        if (wrong && h.length && h.length <= 5) {
          const write = p.join(" ");
          const kk = `${key(write)}>${key(h.join(" "))}`;
          seen.set(kk, (seen.get(kk) ?? 0) + 2);
          picks.push({ write, hear: h.join(" ") });
          for (const w of p) inPhrase.add(key(w));
        }
        at = k - 1;
      }
    }
    for (const s of r.slips) {
      if (tokens(s.said).every((w) => inPhrase.has(key(w)))) continue;
      const sw = tokens(s.said),
        hw = tokens(s.heard);
      if (!sw.length || !hw.length || sw.length > 3 || hw.length > 4) continue;
      const personalHit = sw.some((w) => mine.has(key(w))) || mine.has(key(s.said));
      if (!personalHit && !properIn(s.said, r.said)) continue;
      // her own name is taught on its own page (it wakes her), not here
      if (sw.length === 1 && /^(?:ada|mint)$/i.test(sw[0])) continue;
      const k = `${key(s.said)}>${key(s.heard)}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
      picks.push({ write: s.said, hear: s.heard });
    }
  }
  for (const p of picks) {
    const times = seen.get(`${key(p.write)}>${key(p.hear)}`) ?? 0;
    if (isCommon(p.hear) && times < 2) continue;
    if (tokens(p.hear).length === 1 && COMMON.has(key(p.hear))) continue;
    const w = learn(words, p.write, p.hear);
    if (w && !learned.includes(w)) learned.push(w);
  }
  return { words: normWords(words), learned };
}

/* ---------------- the microphone ---------------- */

export interface MicRead {
  /** how loud your voice was (root mean square of the louder parts, 0 to 1) */
  voice: number;
  /** how loud the room is when you don't speak */
  room: number;
  /** share of samples at the limit: over a little, the microphone is turned up too far */
  clipped: number;
}

/** Read one recording: your level, the room's level, and whether it hit the ceiling. */
export function micRead(pcm: ArrayLike<number>, rate = 16000): MicRead {
  const frame = Math.max(1, Math.round(rate * 0.02));
  const levels: number[] = [];
  let clip = 0;
  for (let i = 0; i + frame <= pcm.length; i += frame) {
    let s = 0;
    for (let k = i; k < i + frame; k++) {
      const v = pcm[k];
      s += v * v;
      if (v > 0.985 || v < -0.985) clip++;
    }
    levels.push(Math.sqrt(s / frame));
  }
  if (!levels.length) return { voice: 0, room: 0, clipped: 0 };
  levels.sort((a, b) => a - b);
  const at = (q: number) => levels[Math.min(levels.length - 1, Math.floor(levels.length * q))];
  return { voice: at(0.9), room: at(0.1), clipped: clip / pcm.length };
}

export interface MicAdvice {
  ok: boolean;
  /** one short sentence to say and show */
  say: string;
  /** decibels between your voice and the room */
  clear: number;
  problem?: "quiet" | "loud" | "noisy" | "silent";
}

/** What would make her hear you better, from all the recordings of one session. */
export function micAdvice(reads: MicRead[]): MicAdvice {
  if (!reads.length) return { ok: false, say: "I couldn't hear anything. Check that the right microphone is chosen.", clear: 0, problem: "silent" };
  const mid = (f: (r: MicRead) => number) => [...reads].map(f).sort((a, b) => a - b)[Math.floor(reads.length / 2)];
  const voice = mid((r) => r.voice),
    room = mid((r) => r.room),
    clipped = mid((r) => r.clipped);
  const clear = Math.round(20 * Math.log10(Math.max(voice, 1e-5) / Math.max(room, 1e-5)));
  if (voice < 0.0025) return { ok: false, say: "I could hardly hear you. Check that the right microphone is chosen and that it isn't muted.", clear, problem: "silent" };
  if (clipped > 0.002) return { ok: false, say: "Your microphone is turned up too far: the loud parts are cut off. Lower its level a little, or sit a bit further back.", clear, problem: "loud" };
  if (voice < 0.012) return { ok: false, say: "You come through very quietly. Move closer to the microphone, or raise its level in the sound settings.", clear, problem: "quiet" };
  if (clear < 12) return { ok: false, say: "The room is loud next to your voice. A headset, or sitting closer to the microphone, will help me most.", clear, problem: "noisy" };
  return { ok: true, say: clear >= 25 ? "Your microphone is clear and the room is quiet." : "Your microphone is fine.", clear };
}

/* ---------------- corrections said in passing ---------------- */

export interface Correction {
  /** what they say they said */
  meant: string;
  /** "no, ..." in front: clearly a correction, even when it sounds nothing like what she heard */
  sure: boolean;
}

/** "No, I said open Chrome." "I meant Gautham, not got them." */
export function correction(text: string): Correction | null {
  const t = text.trim().replace(/[’]/g, "'");
  const m = t.match(/^(?:(?:hey |ok |okay )?ada[,.! ]+)?((?:(?:no+|nope|wrong|not that)[,.! ]+)+)?(?:i (?:said|meant|mean)|what i (?:said|meant) (?:was|is)|i was saying)[,: ]+(.+)$/i);
  if (!m) return null;
  let meant = m[2].trim().replace(/[.!]+$/, "");
  // "... , not got them"
  meant = meant.replace(/[,;]?\s+not\s+.+$/i, "").trim();
  meant = meant.replace(/^["“'](.+)["”']$/, "$1");
  if (meant.split(/\s+/).length > 40 || meant.length < 2) return null;
  // "I said that yesterday", "I said so": talk about the past, not a correction
  if (!m[1] && /^(?:that|so|it|this|no|yes|nothing|something|hello|hi|goodbye|sorry|thanks?)\b/i.test(meant) && meant.split(/\s+/).length <= 3) return null;
  return { meant, sure: !!m[1] };
}

/** How alike two requests are as wholes: the share of words that line up. */
export function alikeSaid(a: string, b: string): number {
  const c = compare(a, b);
  const near = c.slips.reduce((s, x) => s + closeness(x.said, x.heard) * Math.min(tokens(x.said).length, tokens(x.heard).length || 0), 0);
  return c.words ? Math.min(1, (c.right + near) / Math.max(c.words, tokens(b).length)) : 0;
}

/**
 * Learn from "no, I said ...": where the two differ in a word or two that sound alike, and the right one is not an
 * everyday word, she writes it that way from now on.
 */
export function learnFromCorrection(heardBefore: string, meant: string, have: Word[]): Lessons {
  const words = normWords(JSON.parse(JSON.stringify(have)));
  const learned: Word[] = [];
  if (alikeSaid(meant, heardBefore) < 0.4) return { words, learned };
  for (const s of compare(meant, heardBefore).slips) {
    const sw = tokens(s.said),
      hw = tokens(s.heard);
    if (!sw.length || !hw.length || sw.length > 3 || hw.length > 4) continue;
    if (isCommon(s.said)) continue;
    if (hw.length === 1 && COMMON.has(key(hw[0]))) continue;
    if (closeness(s.said, s.heard) < 0.3) continue;
    const w = learn(words, s.said, s.heard);
    if (w && !learned.includes(w)) learned.push(w);
  }
  return { words: normWords(words), learned };
}

/** What to say after a session. */
export function trainingSummary(before: number, after: number, learned: Word[], mic: MicAdvice): string {
  const pct = (x: number) => `${Math.round(x * 100)} in 100`;
  const parts: string[] = [];
  parts.push(after > before + 0.005 ? `I got ${pct(before)} words right. With what I just learned, that would have been ${pct(after)}.` : `I got ${pct(before)} words right.`);
  if (learned.length) parts.push(`I'll now write ${learned.slice(0, 4).map((w) => w.write).join(", ")}${learned.length > 4 ? ` and ${learned.length - 4} more` : ""} the way you mean ${learned.length === 1 ? "it" : "them"}.`);
  else parts.push(before > 0.93 ? "There was nothing I needed to relearn." : "The words I missed were everyday ones, which I leave alone; closer to the microphone they come out right.");
  parts.push(mic.say);
  return parts.join(" ");
}
