import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import { newId, truncate } from "../util/misc.js";

/**
 * To-do and shopping lists (and any other list you name), kept on this computer.
 * Everyday requests ("add milk to the shopping list", "what's on my list", "tick off milk") are
 * recognised without a model, so they work at once and offline.
 */
export interface ListItem {
  id: string;
  list: string;
  text: string;
  done: boolean;
  ts: number;
  doneAt?: number;
  /** where it came from, when it wasn't you: "meeting", a character's id */
  from?: string;
}

export const TODO = "to-do";
export const SHOPPING = "shopping";

/** "todo", "to do", "tasks" and "my list" are one list; "groceries" is the shopping list. */
export function listName(said: string | undefined): string {
  const s = String(said ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\b(my|the|our|a|list)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!s || /^(to[- ]?dos?|tasks?|things to do|reminders?)$/.test(s)) return TODO;
  if (/^(shopping|grocery|groceries|supermarket)$/.test(s)) return SHOPPING;
  return s.slice(0, 40);
}

/** Lists of things (shopping, packing) take several at once; a to-do is one sentence, "and" included. */
const OF_THINGS = /shop|grocer|pack|buy|ingredient|supplies|wish/;

/** "milk, eggs and bread" as three things; "call mum and dad" as one to-do. */
export function splitItems(said: string, list: string): string[] {
  const t = said.trim().replace(/[.!]+$/, "");
  if (!OF_THINGS.test(list)) return [t];
  return t
    .split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
    .map((x) => x.replace(/^(?:some|a few|a|an|the)\s+/i, "").trim())
    .filter(Boolean)
    .slice(0, 30);
}

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !/^(the|my|a|an|to|for|of|and|with)$/.test(w));
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "");

/** How well a spoken description fits an item, 0 to 1. */
export function fit(said: string, item: string): number {
  const a = words(said).map(stem);
  const b = new Set(words(item).map(stem));
  if (!a.length || !b.size) return 0;
  const hit = a.filter((w) => b.has(w)).length;
  // every word you said should be in it; a short item is a better match than a long one
  return (hit / a.length) * 0.8 + (hit / b.size) * 0.2;
}

export class Lists {
  private file: JsonFile<{ items: ListItem[] }>;

  constructor(dataDir: string, private onChange: () => void = () => {}) {
    this.file = new JsonFile(join(dataDir, "lists.json"), { items: [] });
    if (!Array.isArray(this.file.value.items)) this.file.value.items = [];
  }

  get items(): ListItem[] {
    return this.file.value.items;
  }

  private changed() {
    this.file.touch();
    this.onChange();
  }

  /** Every list with something in it, the to-do list first. */
  names(): string[] {
    const all = [...new Set(this.items.map((i) => i.list))];
    return [TODO, ...all.filter((n) => n !== TODO).sort()];
  }

  open(list?: string): ListItem[] {
    return this.items.filter((i) => !i.done && (!list || i.list === list));
  }

  /** Add things. One that's already open on that list isn't added twice. */
  add(texts: string[], list = TODO, from?: string): { added: ListItem[]; already: ListItem[] } {
    const added: ListItem[] = [];
    const already: ListItem[] = [];
    for (const raw of texts.slice(0, 50)) {
      const text = truncate(raw.replace(/\s+/g, " ").trim(), 300);
      if (!text) continue;
      const same = this.open(list).find((i) => i.text.toLowerCase() === text.toLowerCase());
      if (same) {
        already.push(same);
        continue;
      }
      const item: ListItem = { id: newId("l_"), list, text: text.charAt(0).toUpperCase() + text.slice(1), done: false, ts: Date.now(), ...(from ? { from } : {}) };
      this.items.push(item);
      added.push(item);
    }
    // finished things are kept for a while, then make room
    if (this.items.length > 1000) {
      const drop = new Set(this.items.filter((i) => i.done).slice(0, this.items.length - 1000).map((i) => i.id));
      this.file.value.items = this.items.filter((i) => !drop.has(i.id)).slice(-1000);
    }
    if (added.length) this.changed();
    return { added, already };
  }

  /** The open item a spoken description means, if it's clear enough. */
  find(said: string, list?: string, least = 0.75): ListItem | null {
    let best: ListItem | null = null;
    let score = 0;
    for (const i of this.open(list)) {
      const f = fit(said, i.text);
      if (f > score) (best = i), (score = f);
    }
    return score >= least ? best : null;
  }

  set(id: string, patch: { done?: boolean; text?: string; list?: string }): ListItem | null {
    const i = this.items.find((x) => x.id === id);
    if (!i) return null;
    if (typeof patch.done === "boolean" && patch.done !== i.done) {
      i.done = patch.done;
      if (i.done) i.doneAt = Date.now();
      else delete i.doneAt;
    }
    if (typeof patch.text === "string" && patch.text.trim()) i.text = truncate(patch.text.trim(), 300);
    if (typeof patch.list === "string") i.list = listName(patch.list);
    this.changed();
    return i;
  }

  remove(id: string): boolean {
    const n = this.items.length;
    this.file.value.items = this.items.filter((i) => i.id !== id);
    if (this.items.length === n) return false;
    this.changed();
    return true;
  }

  clear(list: string, onlyDone = false): number {
    const n = this.items.length;
    this.file.value.items = this.items.filter((i) => i.list !== list || (onlyDone && !i.done));
    if (n !== this.items.length) this.changed();
    return n - this.items.length;
  }

  flush() {
    this.file.flush();
  }
}

export interface ListAsk {
  action: "add" | "show" | "done" | "remove" | "clear";
  list?: string;
  items?: string[];
  query?: string;
}

const LIST = "(?:(.{2,40}?)\\s+)?lists?";
const lead = /^(?:(?:hey |ok |okay )?(?:ada|aida)[,\s]+)?(?:please\s+|can you\s+|could you\s+|would you\s+)*/i;

/** A list request said in plain words, or null when it isn't one. */
export function listAsk(text: string): ListAsk | null {
  const t = text.trim().replace(lead, "").replace(/[.!?]+$/, "").replace(/\s+(?:please|for me|thanks|thank you)$/i, "").replace(/\s+/g, " ");
  // ("ad", "at" and "had" are how "add" is often heard; the end of the sentence says it's a list)
  let m = new RegExp(`^(?:add|adds|ad|at|had|and|put|write|stick)\\s+(.{1,280}?)\\s+(?:to|on|onto|in|into)\\s+(?:my|our|the)\\s+${LIST}$`, "i").exec(t);
  // "the price list", "the mailing list": those are documents, not one of your lists
  if (m && !/\b(price|mailing|e-?mail|guest|contact|play|white|black)$/i.test(m[2] ?? "")) {
    const list = listName(m[2]);
    return { action: "add", list, items: splitItems(m[1], list) };
  }
  m = /^(?:add|put)\s+(.{1,280}?)\s+(?:to|on|in)\s+my\s+(to[- ]?dos?|tasks|shopping|groceries)$/i.exec(t);
  if (m) return { action: "add", list: listName(m[2]), items: splitItems(m[1], listName(m[2])) };
  m = /^(?:add|new|create)\s+(?:a\s+)?(?:to[- ]?do|task)(?:\s+to|:|,)?\s+(.{2,280})$/i.exec(t);
  if (m) return { action: "add", list: TODO, items: [m[1]] };

  m = new RegExp(`^(?:what(?:'s| is| do i have)|read(?: me)?|show(?: me)?|tell me(?: what's)?|check|open)(?: (?:left|still))?(?: on)?(?: me)? (?:my|our|the) ${LIST}$`, "i").exec(t);
  if (m && !/\b(price|mailing|e-?mail|guest|contact|play)$/i.test(m[1] ?? "")) return { action: "show", list: listName(m[1]) };
  if (/^(?:what(?:'s| is| are)|read(?: me)?|show(?: me)?|tell me) my (?:to[- ]?dos?|tasks)$|^what do i (?:have|need) to do(?: today)?$|^what(?:'s| is) left to do$/i.test(t)) return { action: "show", list: TODO };
  if (/^what do (?:i|we) need (?:to buy|from the (?:shop|store|supermarket))$/i.test(t)) return { action: "show", list: SHOPPING };

  m = new RegExp(`^(?:clear|empty|wipe)(?: out)? (?:my|our|the) ${LIST}$`, "i").exec(t);
  if (m) return { action: "clear", list: listName(m[1]) };
  m = new RegExp(`^(?:remove|delete|take|drop) (.{1,200}?) (?:from|off) (?:my|our|the) ${LIST}$`, "i").exec(t);
  if (m) return { action: "remove", query: m[1], ...(m[2] ? { list: listName(m[2]) } : {}) };
  m = new RegExp(`^(?:tick|check|cross|strike)(?: off)? (.{1,200}?)(?: off)?(?: (?:from|on|off) (?:my|our|the) ${LIST})?$`, "i").exec(t);
  if (m && (/^(?:tick|cross|strike)\b/i.test(t) || /\boff\b/i.test(t))) return { action: "done", query: m[1], ...(m[2] ? { list: listName(m[2]) } : {}) };
  m = /^mark (.{1,200}?) (?:as )?(?:done|complete|completed|finished|bought)$/i.exec(t);
  if (m) return { action: "done", query: m[1] };
  return null;
}

/** "I've called the bank", "the invoice is done": counts only when it clearly matches something open. */
export function doneAsk(text: string): string | null {
  const t = text.trim().replace(lead, "").replace(/[.!?]+$/, "");
  const m = /^(?:i(?:'ve| have)?|we(?:'ve| have)?) (?:just |already |finally )?(?:done|did|finished|completed|sorted|bought|got) (?:the |my )?(.{2,200})$/i.exec(t) ?? /^(?:the |my )?(.{2,200}?) (?:is|are) (?:done|finished|sorted|complete)$/i.exec(t);
  return m ? m[1] : null;
}

const joinNicely = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const called = (list: string) => (list === TODO ? "to-do list" : `${list} list`);

/** Do what was asked, and say it. The first paragraph is what ADA says; the rest is for the screen. */
export function runList(lists: Lists, a: { action?: string; list?: string; items?: unknown; query?: string }, from?: string): string {
  const list = listName(a.list);
  const items = (Array.isArray(a.items) ? a.items : a.items ? splitItems(String(a.items), list) : []).map(String).filter((x) => x.trim());
  switch (a.action) {
    case "add": {
      if (!items.length) return "What should I add?";
      const r = lists.add(items, list, from);
      if (!r.added.length) return `${r.already.length > 1 ? "They're" : "That's"} already on your ${called(list)}.`;
      const n = lists.open(list).length;
      return `Added ${joinNicely(r.added.map((i) => lower(i.text)))} to your ${called(list)}.${n > r.added.length ? ` That's ${n} things now.` : ""}`;
    }
    case "done":
    case "remove": {
      const q = String(a.query ?? items[0] ?? "");
      const hit = lists.find(q, a.list ? list : undefined, 0.5);
      if (!hit) return `I couldn't find "${truncate(q, 60)}" on your ${a.list ? called(list) : "lists"}.`;
      if (a.action === "done") lists.set(hit.id, { done: true });
      else lists.remove(hit.id);
      const left = lists.open(hit.list).length;
      return `${a.action === "done" ? "Ticked off" : "Removed"} ${lower(hit.text)}. ${left ? `${left} left on your ${called(hit.list)}.` : `Your ${called(hit.list)} is empty.`}`;
    }
    case "clear": {
      const n = lists.clear(list);
      return n ? `Cleared your ${called(list)}.` : `Your ${called(list)} was already empty.`;
    }
    default: {
      const open = lists.open(list);
      if (!open.length) return `Your ${called(list)} is empty.`;
      const first = open.slice(0, 5).map((i) => lower(i.text));
      const more = open.length - first.length;
      return `${open.length} ${open.length === 1 ? "thing" : "things"} on your ${called(list)}: ${joinNicely([...first, ...(more ? [`${more} more`] : [])])}.\n\n${open.map((i) => `- ${i.text}`).join("\n")}`;
    }
  }
}
