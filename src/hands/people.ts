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
