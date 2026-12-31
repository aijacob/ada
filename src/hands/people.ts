import type { Contact } from "../config.js";
import { closest } from "../voice/names.js";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

/** Find a contact by name, nickname, first name, email or number. Returns all close matches, best first. */
export function findContacts(query: string, contacts: Contact[]): Contact[] {
  const q = norm(query.replace(/^(my|to)\s+/i, ""));
  if (!q) return [];
  const digits = query.replace(/[^\d]/g, "");
  const scored = contacts
    .map((c) => {
      const names = [c.name, ...c.aliases].map(norm);
      let score = 0;
      if (names.includes(q)) score = 100;
      else if (c.email && c.email.toLowerCase() === query.trim().toLowerCase()) score = 100;
      else if (digits.length >= 7 && c.phone.endsWith(digits.slice(-9))) score = 95;
      else if (names.some((n) => n.split(" ")[0] === q)) score = 80;
      else if (names.some((n) => n.startsWith(q) || q.startsWith(n))) score = 60;
      else if (names.some((n) => n.includes(q))) score = 40;
      return { c, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) {
    // nobody is spelled like that: who sounds like it? ("Gotham" is Gautham)
    const c = q.length >= 3 && !/\d|@/.test(query) ? closest(q, contacts, (x) => [x.name, x.name.split(" ")[0], ...x.aliases]) : null;
    return c ? [c] : [];
  }
  const top = scored[0].score;
  return scored.filter((x) => x.score === top).map((x) => x.c);
}

/**
 * Resolve "Gautham", "mum", "+971 52 961 4900" or "neha@example.com" to one contact.
 * Throws a friendly error when it is unknown or ambiguous, so ADA asks instead of guessing.
 */
export function resolveContact(query: string, contacts: Contact[], need: "phone" | "email"): { name: string; value: string } {
  const raw = query.trim();
  if (need === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return { name: raw, value: raw };
  if (need === "phone" && /^\+?[\d\s()-]{7,}$/.test(raw)) return { name: raw, value: raw.replace(/[^\d]/g, "") };
  const found = findContacts(raw, contacts);
  if (!found.length) throw new Error(`"${raw}" isn't in your contacts yet. Add them in Settings → Contacts, or tell me their ${need === "phone" ? "number" : "email address"}`);
  if (found.length > 1) throw new Error(`I have ${found.length} contacts matching "${raw}": ${found.map((c) => c.name).join(", ")}. Which one?`);
  const c = found[0];
  const value = need === "phone" ? c.phone : c.email;
  if (!value) throw new Error(`I don't have ${c.name}'s ${need === "phone" ? "WhatsApp number" : "email address"} yet`);
  return { name: c.name, value };
}

export interface NewContact {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  nickname?: unknown;
}

/**
 * Save someone to the contacts, or add a number, an email or a nickname to someone who is already there. Nothing that
 * is there is replaced without being said: a different number or email for a known person is reported, not written.
 * Returns the new list and a line to say. Pure.
 */
export function addContact(contacts: Contact[], a: NewContact, countryCode = ""): { list: Contact[]; say: string; ok: boolean } {
  const name = typeof a.name === "string" ? a.name.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (name.length < 2) return { list: contacts, say: "I need a name for the contact.", ok: false };
  let phone = typeof a.phone === "string" || typeof a.phone === "number" ? String(a.phone).trim() : "";
  const plus = phone.startsWith("+") || phone.startsWith("00");
  phone = phone.replace(/^00/, "").replace(/[^\d]/g, "");
  if (phone && !plus && phone.startsWith("0") && countryCode) phone = countryCode.replace(/\D/g, "") + phone.slice(1);
  if (phone && (phone.length < 7 || phone.length > 15)) return { list: contacts, say: `"${a.phone}" doesn't look like a complete phone number.`, ok: false };
  const email = typeof a.email === "string" ? a.email.trim().toLowerCase().replace(/\s+at\s+/g, "@").replace(/\s+dot\s+/g, ".").replace(/\s+/g, "") : "";
  if (email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) return { list: contacts, say: `"${a.email}" doesn't look like an email address.`, ok: false };
  const nick = typeof a.nickname === "string" ? a.nickname.trim().slice(0, 40) : "";
  const list = contacts.map((c) => ({ ...c, aliases: [...c.aliases] }));
  const at = list.find((c) => norm(c.name) === norm(name)) ?? list.find((c) => c.aliases.some((x) => norm(x) === norm(name)));
  if (at) {
    const added: string[] = [];
    if (phone && at.phone && at.phone !== phone) return { list: contacts, say: `${at.name} already has the number +${at.phone}. Change it under Settings, Contacts, if this one is right.`, ok: false };
    if (email && at.email && at.email.toLowerCase() !== email) return { list: contacts, say: `${at.name} already has the email ${at.email}. Change it under Settings, Contacts, if this one is right.`, ok: false };
    if (phone && !at.phone) (at.phone = phone), added.push("the number");
    if (email && !at.email) (at.email = email), added.push("the email");
    if (nick && !at.aliases.some((x) => norm(x) === norm(nick)) && norm(nick) !== norm(at.name)) (at.aliases = [...at.aliases, nick].slice(0, 10)), added.push(`the nickname ${nick}`);
    return added.length ? { list, say: `Added ${added.join(" and ")} to ${at.name}.`, ok: true } : { list: contacts, say: `${at.name} is already in your contacts with that.`, ok: false };
  }
  if (list.length >= 500) return { list: contacts, say: "Your contacts are full (500). Remove some under Settings, Contacts.", ok: false };
  let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "contact";
  for (let n = 2; list.some((c) => c.id === id); n++) id = `${id.replace(/-\d+$/, "")}-${n}`;
  list.push({ id, name, aliases: nick ? [nick] : [], phone, email });
  const has = [phone ? `the number +${phone}` : "", email ? `the email ${email}` : ""].filter(Boolean).join(" and ");
  return { list, say: `Saved ${name}${has ? ` with ${has}` : ""}.${phone || email ? "" : " There's no number or email yet, so tell me one when you have it."}`, ok: true };
}
