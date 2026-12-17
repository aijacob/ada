/**
 * Email setup from just the address: ADA works out the mail servers (from the domain, or for
 * your own domain from its MX records: Google Workspace, Microsoft 365, Zoho in any region),
 * and where to make the app password. Also the no-account way to send: a compose window in
 * Gmail, Outlook on the web or the mail app, with Send pressed only after you approve.
 */
import { resolveMx } from "node:dns/promises";

export interface MailServers {
  provider: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  /** where to create an app password */
  appPasswordUrl?: string;
  note?: string;
}

const GMAIL: MailServers = { provider: "Gmail", imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465, appPasswordUrl: "https://myaccount.google.com/apppasswords", note: "Turn on 2-Step Verification first, then create an app password." };
const OUTLOOK: MailServers = { provider: "Outlook / Microsoft 365", imapHost: "outlook.office365.com", imapPort: 993, smtpHost: "smtp.office365.com", smtpPort: 587, appPasswordUrl: "https://account.live.com/proofs/AppPassword", note: "Work accounts may need IMAP and SMTP switched on by the admin." };
const ICLOUD: MailServers = { provider: "iCloud", imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587, appPasswordUrl: "https://account.apple.com/account/manage", note: "Sign-In and Security › App-Specific Passwords." };
const YAHOO: MailServers = { provider: "Yahoo", imapHost: "imap.mail.yahoo.com", imapPort: 993, smtpHost: "smtp.mail.yahoo.com", smtpPort: 465, appPasswordUrl: "https://login.yahoo.com/account/security" };

/** Zoho: personal addresses use imap/smtp, your own domain uses imappro/smtppro, per data centre. */
function zoho(region: string, ownDomain: boolean): MailServers {
  const tld = region || "com";
  const pre = ownDomain ? "pro" : "";
  return { provider: `Zoho Mail (${tld})`, imapHost: `imap${pre}.zoho.${tld}`, imapPort: 993, smtpHost: `smtp${pre}.zoho.${tld}`, smtpPort: 465, appPasswordUrl: `https://accounts.zoho.${tld}/home#security/app_password`, note: "In Zoho Mail settings, make sure IMAP access is on." };
}

const BY_DOMAIN: Record<string, MailServers> = {
  "gmail.com": GMAIL,
  "googlemail.com": GMAIL,
  "outlook.com": OUTLOOK,
  "hotmail.com": OUTLOOK,
  "live.com": OUTLOOK,
  "msn.com": OUTLOOK,
  "icloud.com": ICLOUD,
  "me.com": ICLOUD,
  "mac.com": ICLOUD,
  "yahoo.com": YAHOO,
  "zoho.com": zoho("com", false),
  "zohomail.com": zoho("com", false),
  "zoho.in": zoho("in", false),
  "zoho.eu": zoho("eu", false),
};

/** The servers for a mail exchanger name (aspmx.l.google.com, mx.zoho.in, ...). */
export function serversForMx(mx: string): MailServers | null {
  const m = mx.toLowerCase();
  if (/google(mail)?\.com\.?$|googlemail\.com\.?$/.test(m)) return { ...GMAIL, provider: "Google Workspace" };
  if (/\.mail\.protection\.outlook\.com\.?$|outlook\.com\.?$/.test(m)) return { ...OUTLOOK, provider: "Microsoft 365" };
  const z = /(?:^|\.)mx\d*\.zoho(?:mail)?\.(com\.au|com\.cn|com|in|eu|jp|sa|ca)\.?$|zohocloud\.ca\.?$/.exec(m);
  if (z) return zoho(z[1] ?? "ca", true);
  if (/icloud\.com\.?$/.test(m)) return ICLOUD;
  if (/yahoodns\.net\.?$/.test(m)) return YAHOO;
  return null;
}

export async function detectMailServers(address: string, lookup: (d: string) => Promise<{ exchange: string; priority: number }[]> = resolveMx): Promise<MailServers | null> {
  const domain = address.trim().toLowerCase().split("@")[1];
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  if (BY_DOMAIN[domain]) return BY_DOMAIN[domain];
  try {
    const mx = (await lookup(domain)).sort((a, b) => a.priority - b.priority);
    for (const r of mx) {
      const s = serversForMx(r.exchange);
      if (s) return s;
    }
  } catch {
    /* no MX: unknown */
  }
  return null;
}

export type ComposeWith = "app" | "gmail" | "outlook";

/** A ready-to-send compose window: in the mail app (mailto), Gmail, or Outlook on the web. */
export function composeLink(how: ComposeWith, to: string, subject: string, body: string): string {
  // every character that isn't a plain letter or digit is escaped, apostrophes included
  const q = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  if (how === "gmail") return `https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}&su=${q(subject)}&body=${q(body)}`;
  if (how === "outlook") return `https://outlook.live.com/mail/0/deeplink/compose?to=${q(to)}&subject=${q(subject)}&body=${q(body)}`;
  return `mailto:${q(to)}?subject=${q(subject)}&body=${q(body)}`;
}

/** Is this window a place where pressing the send shortcut sends this email (and nothing else)? */
export function looksLikeCompose(title: string, how: ComposeWith): boolean {
  const t = title.toLowerCase();
  if (!t || /slack|teams|whatsapp|discord|telegram|signal|messenger|zoom|terminal|powershell|code\b|visual studio/.test(t)) return false;
  if (how === "gmail") return /gmail|compose|new message/.test(t);
  if (how === "outlook") return /outlook|new message|untitled|compose/.test(t);
  return /message|compose|outlook|mail|thunderbird|untitled/.test(t);
}

/** The keys that send a message in that compose window. */
export function sendKeys(how: ComposeWith, platform = process.platform): string {
  if (platform === "darwin") return how === "app" ? "cmd+shift+d" : "cmd+enter";
  return "ctrl+enter";
}
