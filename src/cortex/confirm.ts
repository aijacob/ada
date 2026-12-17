/**
 * How sure ADA must be before she acts, and how a spoken answer counts.
 *
 *   normal    one yes (spoken, clicked, or a headset button) is enough
 *   risky     it sends something in your name: a spoken yes twice, or one click; never a button
 *   critical  it spends money, deletes for good or runs a command: you say "confirm" and a
 *             four-digit code ADA reads out, or click; a headset button can never approve it
 */
import type { Lang } from "../voice/i18n.js";

export type Level = "normal" | "risky" | "critical";

/** Where an answer came from. A headset button is the weakest: it can be pressed by accident. */
export type Source = "click" | "voice" | "button";

const RISKY_TOOLS = new Set(["send_email", "send_whatsapp", "ask_coding_agent", "schedule_task", "start_loop"]);

export function approvalLevel(name: string, risk: "send" | "money" | "permanent" | null): Level {
  if (name === "run_command" || risk === "money" || risk === "permanent") return "critical";
  if (RISKY_TOOLS.has(name) || risk === "send") return "risky";
  return "normal";
}

/** Four digits, no two the same in a row and never a run like 1234, so it is easy to hear and hard to guess. */
export function makeCode(rand: () => number = Math.random): string {
  for (;;) {
    const d: number[] = [];
    while (d.length < 4) {
      const n = Math.floor(rand() * 10);
      if (d.length && d[d.length - 1] === n) continue;
      d.push(n);
    }
    const run = d.every((x, i) => i === 0 || x === d[i - 1] + 1) || d.every((x, i) => i === 0 || x === d[i - 1] - 1);
    if (!run) return d.join("");
  }
}

/** "4721" read out digit by digit: "4 7 2 1". */
export function spellCode(code: string): string {
  return code.split("").join(" ");
}

const DIGIT_WORDS: Record<string, string> = {
  // English
  zero: "0", oh: "0", o: "0", one: "1", won: "1", two: "2", to: "2", too: "2", three: "3", tree: "3", four: "4", for: "4", fore: "4", five: "5", six: "6", seven: "7", eight: "8", ate: "8", nine: "9", niner: "9",
  // German
  null: "0", eins: "1", ein: "1", zwei: "2", zwo: "2", drei: "3", vier: "4", fünf: "5", fuenf: "5", sechs: "6", sieben: "7", acht: "8", neun: "9",
  // Arabic
  "صفر": "0", "واحد": "1", "اثنين": "2", "اثنان": "2", "ثلاثة": "3", "ثلاث": "3", "أربعة": "4", "اربعة": "4", "خمسة": "5", "ستة": "6", "سبعة": "7", "ثمانية": "8", "تسعة": "9",
};

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";

/** Pull the digits out of a spoken code: "4 7 2 1", "four seven two one", "47 21", "٤٧٢١". */
export function digitsIn(text: string): string {
  const norm = text
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => String(ARABIC_INDIC.indexOf(c)))
    .replace(/[,.\-–]/g, " ");
  let out = "";
  for (const w of norm.split(/\s+/)) {
    if (!w) continue;
    if (/^\d+$/.test(w)) out += w;
    else if (DIGIT_WORDS[w]) out += DIGIT_WORDS[w];
  }
  return out;
}

const YES: Record<Lang, RegExp> = {
  en: /^(yes|yeah|yep|yup|sure|ok(ay)?|go ahead|do it|send it|approve[d]?|please do|allow( it)?)\b/i,
  de: /^(ja|jawohl|klar|okay|ok|mach (es|das)|los|genehmigt|erlauben|schick es)\b/i,
  ar: /^(نعم|ايوه|أيوه|اي|موافق|تمام|حسنا|حسنًا|نفذ|أرسل)/,
};
const NO: Record<Lang, RegExp> = {
  en: /^(no|nope|don't|do not|cancel|stop|wait|deny|reject|never ?mind)\b/i,
  de: /^(nein|nee|nö|abbrechen|stopp|stop|warte|ablehnen|lass es)\b/i,
  ar: /^(لا|كلا|الغ|ألغ|توقف|انتظر|ارفض)/,
};
const ALWAYS: Record<Lang, RegExp> = {
  en: /^((yes|yeah|ok(ay)?)[, ]+)?always( allow| do (it|that))?\b/i,
  de: /^((ja|ok(ay)?)[, ]+)?immer( erlauben)?\b/i,
  ar: /^(نعم[، ]+)?دائما/,
};
const CONFIRM: Record<Lang, RegExp> = {
  en: /^(confirm(ed)?|code|confirmation)\b(.*)$/i,
  de: /^(bestätige|bestaetige|bestätigt|code)\b(.*)$/i,
  ar: /^(تأكيد|اكد|أكد|الرمز)(.*)$/,
};

export type Answer = { kind: "yes" } | { kind: "always" } | { kind: "no" } | { kind: "confirm"; code: string } | { kind: "none" };

/** What a spoken reply to a waiting approval means. Every language's English words also count. */
export function parseAnswer(text: string, lang: Lang = "en"): Answer {
  const s = text.trim().replace(/^(hey |ok )?(ada|aida)[, ]+/i, "");
  for (const l of lang === "en" ? (["en"] as Lang[]) : [lang, "en" as Lang]) {
    const c = CONFIRM[l].exec(s);
    if (c) return { kind: "confirm", code: digitsIn(c[c.length - 1] ?? "") };
    if (ALWAYS[l].test(s)) return { kind: "always" };
    if (NO[l].test(s)) return { kind: "no" };
    if (YES[l].test(s)) {
      // "yes 4721" counts as a code too
      const d = digitsIn(s);
      return d.length === 4 ? { kind: "confirm", code: d } : { kind: "yes" };
    }
  }
  return { kind: "none" };
}

/**
 * The state of one waiting approval as answers arrive.
 * Returns what to do: approve, decline, or keep waiting (with a line for ADA to say).
 */
export interface Pending {
  level: Level;
  code?: string;
  yeses: number;
  /** true for a countdown pill: it goes ahead on its own unless cancelled, so any yes is fine */
  countdown?: boolean;
}

export type Verdict = { act: "approve"; always?: boolean } | { act: "decline" } | { act: "wait"; key: string; vars?: Record<string, string> };

export function judge(p: Pending, answer: Answer, source: Source): Verdict {
  if (answer.kind === "none") return { act: "wait", key: "" };
  if (answer.kind === "no") return { act: "decline" };
  // a click on the card is deliberate: it settles any level
  if (source === "click") return { act: "approve", always: answer.kind === "always" };
  if (p.countdown) return { act: "approve" };
  const code = p.code ? spellCode(p.code) : "";
  if (p.level === "critical") {
    if (source === "button") return { act: "wait", key: "buttonCantApprove", vars: { code } };
    if (answer.kind === "confirm") return answer.code === p.code ? { act: "approve" } : { act: "wait", key: "wrongCode", vars: { code } };
    return { act: "wait", key: "sayCode", vars: { code } };
  }
  if (p.level === "risky") {
    if (source === "button") return { act: "wait", key: "buttonCantApproveRisky" };
    p.yeses += 1;
    if (answer.kind === "confirm" || p.yeses >= 2) return { act: "approve" };
    return { act: "wait", key: "sayYesAgain" };
  }
  return { act: "approve", always: answer.kind === "always" };
}
