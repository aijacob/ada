import type { ChatMessage, GenResult } from "./types.js";

/**
 * Card numbers, one-time codes, passwords and keys never go to an online brain. They're swapped for
 * a stand-in (‹card-1›) on the way out and put back on the way in, on this computer. So "what's the
 * code in my email?" still works, and the brain never saw the code.
 *
 * What you type or say yourself is left as it is: you chose to say it. Everything ADA read for you
 * (the screen, mail, files, web pages, the clipboard) and her own earlier answers are covered.
 * Pictures of the screen are not: turn screen pictures off if that matters to you.
 */
const known = new Map<string, string>(); // stand-in → real
const named = new Map<string, string>(); // real → stand-in
const counts: Record<string, number> = {};

export const privacy = { hide: true };

function standIn(kind: string, real: string): string {
  let s = named.get(real);
  if (!s) {
    counts[kind] = (counts[kind] ?? 0) + 1;
    s = `‹${kind}-${counts[kind]}›`;
    named.set(real, s);
    known.set(s, real);
    if (named.size > 800) {
      const [oldReal, oldIn] = named.entries().next().value as [string, string];
      named.delete(oldReal);
      known.delete(oldIn);
    }
  }
  return s;
}

/** The check every real card number passes. */
export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum % 10 === 0;
}

const KEYS = /\b(?:sk-(?:ant-|proj-|or-)?[\w-]{20,}|sk_live_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{40,}|glpat-[\w-]{18,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{33,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}|\d{8,10}:AA[\w-]{33})/g;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const CARD = /(?<![\d.\/=_-])(?:[2-6]\d{3})(?:[ -]?\d{4}){2}[ -]?\d{1,7}(?![\d_-])/g;
const PASSWORD = /\b((?:pass ?word|pass ?code|passwort|kennwort|pwd)\s*(?:is|ist|:|=)\s*["']?)([^\s"',;<>]{4,80})/gi;
const CODE_AFTER = /\b((?:one[- ]time|verification|security|login|sign[- ]?in|access|confirmation|authentication|otp|2fa|two[- ]factor|einmal|bestätigungs)[\w -]{0,24}?(?:code|password|passcode|pin|number|otp)?\b[^\d\n]{0,40}?)(\d{3}[ -]\d{3}|\d{4,8})\b/gi;
const CODE_BEFORE = /\b(\d{3}[ -]\d{3}|\d{4,8})(\s+is your\b[^\n.]{0,60}?\b(?:code|otp|pin|passcode)\b)/gi;

export function hideSecrets(text: string): string {
  if (!text || text.length < 6) return text;
  return text
    .replace(PRIVATE_KEY, (m) => standIn("key", m))
    .replace(KEYS, (m) => standIn("key", m))
    .replace(CARD, (m) => {
      const d = m.replace(/\D/g, "");
      return d.length >= 13 && d.length <= 19 && luhn(d) ? standIn("card", m) : m;
    })
    .replace(PASSWORD, (_m, lead: string, v: string) => (/^(?:is|the|a|required|incorrect|wrong|invalid|must|reset|protected|manager)$/i.test(v) ? lead + v : lead + standIn("password", v)))
    .replace(CODE_BEFORE, (_m, v: string, tail: string) => standIn("code", v) + tail)
    .replace(CODE_AFTER, (m, lead: string, v: string) => (/‹/.test(lead) || /^(?:19|20)\d\d$/.test(v) ? m : lead + standIn("code", v)));
}

const STAND_IN = /‹\s*(card|code|password|key)\s*-\s*(\d+)\s*›/gi;
export function showSecrets(text: string): string {
  return text.includes("‹") ? text.replace(STAND_IN, (m, k: string, n: string) => known.get(`‹${k.toLowerCase()}-${n}›`) ?? m) : text;
}

function deep(v: unknown): unknown {
  if (typeof v === "string") return showSecrets(v);
  if (Array.isArray(v)) return v.map(deep);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)]));
  return v;
}

const NOTE = "Text like ‹card-1› or ‹code-2› stands for a private number that was hidden from you. If the user needs it, write the stand-in exactly as it is; it's filled in on their computer.";

/** The conversation as an online brain may see it. */
export function veilMessages(messages: ChatMessage[]): { messages: ChatMessage[]; hid: boolean } {
  let hid = false;
  const go = (s: string) => {
    const t = hideSecrets(s);
    if (t !== s) hid = true;
    return t;
  };
  const out = messages.map((m): ChatMessage => {
    if (m.role === "user") {
      // your own words stay; what ADA attached to them is covered
      const i = m.content.indexOf("\n\n<context>");
      return i < 0 ? m : { ...m, content: m.content.slice(0, i) + go(m.content.slice(i)) };
    }
    return { ...m, content: go(m.content) } as ChatMessage;
  });
  // ADA's earlier answers can hold a stand-in from before: the note helps there too
  if (hid && out[0]?.role === "system") out[0] = { ...out[0], content: `${out[0].content}\n\n${NOTE}` };
  return { messages: out, hid };
}

/** Put the real values back into a reply as it streams in; a stand-in can arrive in pieces. */
export function unveiler(onText: (d: string) => void) {
  let held = "";
  return {
    push(d: string) {
      held += d;
      const i = held.lastIndexOf("‹");
      // hold back only from an opening mark that hasn't closed yet, and never for long
      const open = i >= 0 && !held.slice(i).includes("›") && held.length - i < 24;
      const ready = open ? held.slice(0, i) : held;
      held = open ? held.slice(i) : "";
      if (ready) onText(showSecrets(ready));
    },
    end() {
      if (held) onText(showSecrets(held));
      held = "";
    },
  };
}

export const unveilResult = (r: GenResult): GenResult => ({ ...r, text: showSecrets(r.text), toolCalls: r.toolCalls.map((c) => ({ ...c, args: deep(c.args) as Record<string, unknown> })) });
