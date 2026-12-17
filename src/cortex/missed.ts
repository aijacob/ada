/**
 * "What did I miss?": a short round-up of what happened since the user last asked (or last
 * talked to ADA): new inbox items, requests that waited for their OK, background jobs that
 * finished, and anything that failed. Built from the inbox and the audit trail, no model needed.
 */
import { ago, t, type Lang } from "../voice/i18n.js";

export interface MissedInput {
  since: number;
  now?: number;
  inbox: { ts: number; source: string; title: string; status: string }[];
  audit: { ts: number; kind: string; ok: boolean; name: string; result: string }[];
  lang: Lang;
}

export interface Missed {
  count: number;
  /** What ADA says. */
  say: string;
  /** Bullet lines for the screen. */
  lines: string[];
}

export function summarizeMissed(o: MissedInput): Missed {
  const now = o.now ?? Date.now();
  const inbox = o.inbox.filter((i) => i.ts > o.since && i.status === "new");
  const approvals = inbox.filter((i) => i.source === "approval");
  const others = inbox.filter((i) => i.source !== "approval");
  const jobs = o.audit.filter((a) => a.ts > o.since && (a.kind === "automation" || a.kind === "agent") && a.ok);
  const failed = o.audit.filter((a) => a.ts > o.since && !a.ok && ["automation", "agent", "tool", "mcp"].includes(a.kind) && !/declined|cancelled|blocked by permissions/i.test(a.result));
  const parts: string[] = [];
  if (others.length) parts.push(t(o.lang, "missedInbox", { n: others.length }));
  if (approvals.length) parts.push(t(o.lang, "missedApprovals", { n: approvals.length }));
  if (jobs.length) parts.push(t(o.lang, "missedJobs", { n: jobs.length }));
  if (failed.length) parts.push(t(o.lang, "missedFailed", { n: failed.length }));
  const count = others.length + approvals.length + jobs.length + failed.length;
  if (!count) return { count: 0, say: t(o.lang, "missedNothing"), lines: [] };
  const top = [...inbox].sort((a, b) => b.ts - a.ts)[0];
  const sep = o.lang === "ar" ? "، " : ", ";
  const say = `${t(o.lang, "missedHeader", { when: ago(o.lang, now - o.since) })} ${parts.join(sep)}.${top ? ` ${t(o.lang, "missedTop", { title: top.title })}` : ""}`;
  const lines = [
    ...inbox.slice(0, 8).map((i) => `${i.source}: ${i.title}`),
    ...jobs.slice(0, 5).map((j) => `done: ${j.name}`),
    ...failed.slice(0, 5).map((f) => `failed: ${f.name}: ${f.result.split("\n")[0].slice(0, 120)}`),
  ];
  return { count, say, lines };
}

/** Is this the user asking for the round-up? */
export function isMissedRequest(text: string): boolean {
  const s = text.toLowerCase().replace(/[.!?,]+/g, " ").replace(/^\s*(hey |ok )?(ada|aida)\s+/, "").replace(/\s+/g, " ").trim();
  return /^(so )?(what did i miss|what have i missed|what('s| has) happened( while i was (away|gone|out))?|catch me up|fill me in|any updates|what's new|whats new)( since .*)?$/.test(s) || /^(was habe ich verpasst|was gibt'?s neues|bring mich auf den neuesten stand)$/.test(s) || /^(ماذا فاتني|ما الجديد)$/.test(text.trim().replace(/[؟?!.]+$/, ""));
}
