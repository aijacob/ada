/**
 * ADA's spoken language: what she listens for, what she says in her own system lines,
 * and which language she replies in. Pure data, shared by the server and the window.
 */

export type Lang = "en" | "de" | "ar";

export const LANGUAGES: { id: Lang; label: string; bcp47: string; whisper: string }[] = [
  { id: "en", label: "English", bcp47: "en-US", whisper: "en" },
  { id: "de", label: "Deutsch", bcp47: "de-DE", whisper: "de" },
  { id: "ar", label: "العربية", bcp47: "ar-AE", whisper: "ar" },
];

export function isLang(x: unknown): x is Lang {
  return x === "en" || x === "de" || x === "ar";
}

export function langInfo(l: Lang) {
  return LANGUAGES.find((x) => x.id === l) ?? LANGUAGES[0];
}

/** The instruction added to every character's prompt so replies come back in this language. */
export function replyInstruction(l: Lang): string {
  if (l === "de") return "Always reply in German (Deutsch), whatever language the tools or documents use.";
  if (l === "ar") return "Always reply in Arabic (العربية), in clear Modern Standard Arabic, whatever language the tools or documents use.";
  return "";
}

type Phrases = Record<string, string>;

const EN: Phrases = {
  restOnScreen: "The rest is on screen.",
  codeOnScreen: "I've put the code on screen.",
  tableOnScreen: "The table is on screen.",
  shallI: "Shall I?",
  sayYesAgain: "That one matters. Say yes again to go ahead.",
  sayCode: "This can't be undone. To go ahead, say: confirm {code}.",
  wrongCode: "That code doesn't match. Say confirm {code}, or no.",
  buttonCantApprove: "That needs your voice or a click, not a button. Say confirm {code}.",
  buttonCantApproveRisky: "That needs a spoken yes or a click, not a button.",
  nothingWaiting: "Nothing is waiting for your OK.",
  allowed: "Going ahead.",
  denied: "Cancelled.",
  nothingToRepeat: "I haven't said anything yet.",
  missedNothing: "Nothing new since you last checked. All quiet.",
  missedHeader: "Since {when}:",
  missedInbox: "{n} new in your inbox",
  missedApprovals: "{n} that needed your OK",
  missedJobs: "{n} background jobs finished",
  missedFailed: "{n} things failed",
  missedTop: "Most recent: {title}.",
  agentStarted: "{agent} is working on it in {project}. I'll tell you when it's done.",
  agentDone: "{agent} finished in {project}.",
  agentFailed: "{agent} stopped with a problem in {project}.",
  helpIntro: "Here's how that works.",
  helpNone: "I don't have help on that. Try asking: what can you do?",
  freshStart: "Starting a fresh conversation.",
};

const DE: Phrases = {
  restOnScreen: "Den Rest siehst du auf dem Bildschirm.",
  codeOnScreen: "Den Code habe ich auf den Bildschirm gelegt.",
  tableOnScreen: "Die Tabelle ist auf dem Bildschirm.",
  shallI: "Soll ich?",
  sayYesAgain: "Das ist wichtig. Sag noch einmal ja, dann mache ich es.",
  sayCode: "Das lässt sich nicht rückgängig machen. Sag dazu: bestätige {code}.",
  wrongCode: "Der Code passt nicht. Sag bestätige {code}, oder nein.",
  buttonCantApprove: "Dafür brauche ich deine Stimme oder einen Klick, keine Taste. Sag bestätige {code}.",
  buttonCantApproveRisky: "Dafür brauche ich ein gesprochenes Ja oder einen Klick, keine Taste.",
  nothingWaiting: "Es wartet nichts auf deine Zustimmung.",
  allowed: "Mache ich.",
  denied: "Abgebrochen.",
  nothingToRepeat: "Ich habe noch nichts gesagt.",
  missedNothing: "Nichts Neues, seit du zuletzt nachgesehen hast. Alles ruhig.",
  missedHeader: "Seit {when}:",
  missedInbox: "{n} neu im Posteingang",
  missedApprovals: "{n} brauchten deine Zustimmung",
  missedJobs: "{n} Hintergrundaufgaben fertig",
  missedFailed: "{n} Dinge sind fehlgeschlagen",
  missedTop: "Zuletzt: {title}.",
  agentStarted: "{agent} arbeitet daran in {project}. Ich sage dir Bescheid, wenn es fertig ist.",
  agentDone: "{agent} ist fertig in {project}.",
  agentFailed: "{agent} hat in {project} mit einem Problem aufgehört.",
  helpIntro: "So funktioniert das.",
  helpNone: "Dazu habe ich keine Hilfe. Frag mich: was kannst du?",
  freshStart: "Ich beginne ein neues Gespräch.",
};

const AR: Phrases = {
  restOnScreen: "الباقي على الشاشة.",
  codeOnScreen: "وضعت الكود على الشاشة.",
  tableOnScreen: "الجدول على الشاشة.",
  shallI: "هل أفعل ذلك؟",
  sayYesAgain: "هذا مهم. قل نعم مرة أخرى للمتابعة.",
  sayCode: "لا يمكن التراجع عن هذا. للمتابعة قل: تأكيد {code}.",
  wrongCode: "الرمز غير مطابق. قل تأكيد {code} أو لا.",
  buttonCantApprove: "هذا يحتاج صوتك أو نقرة، وليس زرًا. قل تأكيد {code}.",
  buttonCantApproveRisky: "هذا يحتاج نعم منطوقة أو نقرة، وليس زرًا.",
  nothingWaiting: "لا شيء ينتظر موافقتك.",
  allowed: "سأتابع.",
  denied: "تم الإلغاء.",
  nothingToRepeat: "لم أقل شيئًا بعد.",
  missedNothing: "لا جديد منذ آخر مرة. كل شيء هادئ.",
  missedHeader: "منذ {when}:",
  missedInbox: "{n} جديدة في صندوق الوارد",
  missedApprovals: "{n} احتاجت موافقتك",
  missedJobs: "{n} مهام في الخلفية انتهت",
  missedFailed: "{n} أشياء فشلت",
  missedTop: "الأحدث: {title}.",
  agentStarted: "{agent} يعمل على ذلك في {project}. سأخبرك عندما ينتهي.",
  agentDone: "{agent} انتهى في {project}.",
  agentFailed: "{agent} توقف بسبب مشكلة في {project}.",
  helpIntro: "إليك كيف يعمل ذلك.",
  helpNone: "ليست لدي مساعدة حول ذلك. اسألني: ماذا يمكنك أن تفعلي؟",
  freshStart: "أبدأ محادثة جديدة.",
};

const TABLES: Record<Lang, Phrases> = { en: EN, de: DE, ar: AR };

/** A system line in the chosen language, with {slots} filled. Falls back to English. */
export function t(l: Lang, key: keyof typeof EN | string, vars: Record<string, string | number> = {}): string {
  const s = TABLES[l]?.[key] ?? EN[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/** "15 minutes ago", "3 hours ago", "yesterday", in the chosen language. */
export function ago(l: Lang, ms: number): string {
  const m = Math.max(1, Math.round(ms / 60000));
  const h = Math.round(m / 60);
  const d = Math.round(h / 24);
  if (l === "de") return m < 60 ? `vor ${m} Minuten` : h < 24 ? `vor ${h} Stunden` : d === 1 ? "gestern" : `vor ${d} Tagen`;
  if (l === "ar") return m < 60 ? `${m} دقيقة` : h < 24 ? `${h} ساعة` : d === 1 ? "أمس" : `${d} أيام`;
  return m < 60 ? `${m} minute${m === 1 ? "" : "s"} ago` : h < 24 ? `${h} hour${h === 1 ? "" : "s"} ago` : d === 1 ? "yesterday" : `${d} days ago`;
}
