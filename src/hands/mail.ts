import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import type { MailAccount } from "../config.js";
import { truncate } from "../util/misc.js";
import { htmlToText } from "./web.js";

/**
 * Email over IMAP (read) and SMTP (send). Works with Zoho, Gmail, Outlook,
 * iCloud, Fastmail and most hosts. Use an app password, not your main one.
 */

export interface MailSummary {
  account: string;
  uid: number;
  from: string;
  subject: string;
  date: string;
  unread: boolean;
}

async function withInbox<T>(acc: MailAccount, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
  const client = new ImapFlow({
    host: acc.imapHost,
    port: acc.imapPort,
    secure: acc.imapPort === 993,
    auth: { user: acc.user || acc.address, pass: acc.password },
    logger: false,
    socketTimeout: 20000,
  });
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    return await fn(client);
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
}

export async function listMail(acc: MailAccount, opts: { unreadOnly?: boolean; query?: string; limit?: number }): Promise<MailSummary[]> {
  return withInbox(acc, async (c) => {
    const criteria: any = opts.query ? { or: [{ subject: opts.query }, { from: opts.query }, { body: opts.query }] } : opts.unreadOnly ? { seen: false } : { since: new Date(Date.now() - 7 * 86400000) };
    if (opts.query && opts.unreadOnly) criteria.seen = false;
    const found = await c.search(criteria, { uid: true });
    const uids = (Array.isArray(found) ? found : []).slice(-(opts.limit ?? 8));
    if (!uids.length) return [];
    const out: MailSummary[] = [];
    for await (const msg of c.fetch(uids, { envelope: true, flags: true, uid: true }, { uid: true })) {
      const env = msg.envelope;
      const from = env?.from?.[0];
      out.push({
        account: acc.id,
        uid: msg.uid,
        from: from ? from.name || from.address || "unknown" : "unknown",
        subject: env?.subject || "(no subject)",
        date: env?.date ? new Date(env.date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "",
        unread: !msg.flags?.has("\\Seen"),
      });
    }
    return out.reverse();
  });
}

function findPart(node: any, type: string): string | null {
  if (!node) return null;
  if (node.type === type && node.disposition !== "attachment") return node.part ?? "1";
  for (const child of node.childNodes ?? []) {
    const p = findPart(child, type);
    if (p) return p;
  }
  return null;
}

export async function readMail(acc: MailAccount, uid: number, max = 4000): Promise<{ from: string; subject: string; date: string; text: string }> {
  return withInbox(acc, async (c) => {
    const msg = await c.fetchOne(String(uid), { envelope: true, bodyStructure: true }, { uid: true });
    if (!msg) throw new Error("I couldn't find that email");
    const plain = findPart(msg.bodyStructure, "text/plain");
    const html = plain ? null : findPart(msg.bodyStructure, "text/html");
    let text = "";
    const part = plain ?? html;
    if (part) {
      const { content } = await c.download(String(uid), part, { uid: true });
      if (!content) throw new Error("that email has no readable body");
      const chunks: Buffer[] = [];
      for await (const ch of content) chunks.push(ch as Buffer);
      text = Buffer.concat(chunks).toString("utf8");
      if (html) text = htmlToText(text).text;
    }
    const from = msg.envelope?.from?.[0];
    return {
      from: from ? `${from.name ?? ""} <${from.address ?? ""}>`.trim() : "unknown",
      subject: msg.envelope?.subject ?? "(no subject)",
      date: msg.envelope?.date ? new Date(msg.envelope.date).toLocaleString("en-GB") : "",
      text: truncate(text.replace(/\n{3,}/g, "\n\n").trim(), max),
    };
  });
}

export async function sendMail(acc: MailAccount, to: string, subject: string, body: string): Promise<string> {
  if (!acc.smtpHost) throw new Error(`no SMTP server is set for ${acc.label}`);
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) throw new Error(`"${to}" isn't a valid email address`);
  const t = nodemailer.createTransport({ host: acc.smtpHost, port: acc.smtpPort, secure: acc.smtpPort === 465, auth: { user: acc.user || acc.address, pass: acc.password } });
  const info = await t.sendMail({ from: acc.address, to, subject: subject.slice(0, 200), text: body.slice(0, 20000) });
  return info.messageId;
}

/** Save a message to the account's Drafts folder, ready to review and send from any mail app. */
export async function saveDraft(acc: MailAccount, to: string, subject: string, body: string): Promise<string> {
  const { default: MailComposer } = await import("nodemailer/lib/mail-composer/index.js");
  const raw: Buffer = await new MailComposer({ from: acc.address, to: to || undefined, subject: subject.slice(0, 200), text: body.slice(0, 20000) }).compile().build();
  const client = new ImapFlow({
    host: acc.imapHost,
    port: acc.imapPort,
    secure: acc.imapPort === 993,
    auth: { user: acc.user || acc.address, pass: acc.password },
    logger: false,
    socketTimeout: 20000,
  });
  await client.connect();
  try {
    const boxes = await client.list();
    const drafts = boxes.find((b) => b.specialUse === "\\Drafts") ?? boxes.find((b) => /^(\[gmail\]\/)?drafts?$/i.test(b.path) || /drafts?|entw(ü|u)rfe|brouillons/i.test(b.name));
    if (!drafts) throw new Error(`${acc.label} has no Drafts folder I can find`);
    await client.append(drafts.path, raw, ["\\Draft", "\\Seen"]);
    return drafts.path;
  } finally {
    await client.logout().catch(() => {});
  }
}
