/* From Ollie, the companion in GAMEHARBOR. Copyright (c) 2026 Athul Iyju Jacob. All rights reserved.
   Not part of ADA's MIT licence: see src/ollie/LICENSE. */
/**
 * The private shelf: moods, journal notes, check-in scores, talk sessions, things coming up that she'll ask about,
 * medicines and a health log. One file on this computer, readable only by this user account. It is never sent
 * anywhere: a brain gets, at most, a line or two that fits what is being talked about, and only the parts marked so.
 */
import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";
import type { CheckResult } from "./checkins.js";
import { clip } from "./types.js";

export interface Mood { at: number; score: number; word?: string }
export interface Entry { at: number; title: string; text: string }
export interface Session { at: number; before: number; after: number; topic: string; feeling: string; take: string }
export interface Thread { at: number; what: string; due: number; asked?: number }
export interface Medicine { id: string; name: string; note?: string; times: string[]; on: boolean; taken: number[]; told?: string }
export interface Symptom { at: number; what: string; level?: number; note?: string }

export interface Shelf {
  moods: Mood[];
  notes: Entry[];
  checks: CheckResult[];
  sessions: Session[];
  threads: Thread[];
  medicines: Medicine[];
  symptoms: Symptom[];
  /** how they like to be talked to, learned from reactions: see brain.ts */
  style?: { n: number; since: number; s: Record<string, number> };
  /** how many conversations about something real, and when the first was */
  talks: { n: number; first: number; last: number };
  /** when each subject came up (only its name: "work", "sleep"), so she can say when something keeps coming back */
  themes: Record<string, number[]>;
  /** the days she has offered something unasked, so she doesn't nag */
  offers: Record<string, number>;
}

const EMPTY: Shelf = { moods: [], notes: [], checks: [], sessions: [], threads: [], medicines: [], symptoms: [], talks: { n: 0, first: 0, last: 0 }, themes: {}, offers: {} };
const DAY = 86_400_000;

export class Journal {
  private file: JsonFile<Shelf>;
  constructor(dataDir: string, private onChange: () => void = () => {}) {
    this.file = new JsonFile(join(dataDir, "companion.json"), structuredClone(EMPTY));
    this.file.value = { ...structuredClone(EMPTY), ...this.file.value };
  }
  get all(): Shelf {
    return this.file.value;
  }
  save() {
    this.file.touch();
    this.onChange();
  }
  flush() {
    this.file.flush();
  }

  mood(score: number, word?: string) {
    this.all.moods = [{ at: Date.now(), score: Math.max(0, Math.min(10, Math.round(score))), ...(word ? { word } : {}) }, ...this.all.moods].slice(0, 1000);
    this.save();
  }
  note(title: string, text: string) {
    this.all.notes = [{ at: Date.now(), title: clip(title, 80), text: text.trim().slice(0, 4000) }, ...this.all.notes].slice(0, 1000);
    this.save();
  }
  check(r: CheckResult) {
    this.all.checks = [r, ...this.all.checks].slice(0, 200);
    this.save();
  }
  session(s: Session) {
    this.all.sessions = [s, ...this.all.sessions].slice(0, 200);
    this.save();
  }
  /** once a day at most, for the thing with this name */
  mayOffer(what: string, everyDays = 1): boolean {
    return Date.now() - (this.all.offers[what] ?? 0) > everyDays * DAY;
  }
  offered(what: string) {
    this.all.offers[what] = Date.now();
    this.save();
  }
  /** They talked about something real. Counted by conversation, half a day apart, not by message. */
  talked() {
    const t = this.all.talks;
    if (Date.now() - t.last > DAY / 4) t.n++;
    t.first ||= Date.now();
    t.last = Date.now();
    this.save();
  }
  /** A subject came up. Returns how many separate times in the last three weeks, this one included. */
  theme(k: string): number {
    const now = Date.now();
    const list = (this.all.themes[k] ?? []).filter((t) => now - t < 21 * DAY);
    if (!list.length || now - list[list.length - 1] > DAY / 4) {
      list.push(now);
      this.all.themes[k] = list;
      this.save();
    }
    return list.length;
  }
  remove(kind: "moods" | "notes" | "checks" | "sessions" | "threads" | "symptoms", at: number) {
    (this.all as unknown as Record<string, { at: number }[]>)[kind] = (this.all[kind] as { at: number }[]).filter((x) => x.at !== at);
    this.save();
  }
  /** everything, or everything except the medicines */
  clear(keepMedicines = false) {
    const meds = this.all.medicines;
    this.file.value = structuredClone(EMPTY);
    if (keepMedicines) this.file.value.medicines = meds;
    this.save();
    this.flush();
  }

  /** "How has my mood been?", in a sentence or two. */
  moodLine(days = 7): string {
    const now = Date.now();
    const recent = this.all.moods.filter((m) => now - m.at < days * DAY);
    if (!recent.length) return "I don't have any moods noted yet. Tell me a number from 0 to 10 whenever you like, for example: my mood is a 6.";
    const avg = (xs: Mood[]) => xs.reduce((a, m) => a + m.score, 0) / xs.length;
    const before = this.all.moods.filter((m) => now - m.at >= days * DAY && now - m.at < 2 * days * DAY);
    const a = avg(recent);
    const best = recent.reduce((x, m) => (m.score > x.score ? m : x));
    const worst = recent.reduce((x, m) => (m.score < x.score ? m : x));
    const day = (m: Mood) => new Date(m.at).toLocaleDateString("en-GB", { weekday: "long" });
    const parts = [`Over the last ${days} days you've averaged ${a.toFixed(1).replace(/\.0$/, "")} out of 10, from ${recent.length} ${recent.length === 1 ? "note" : "notes"}.`];
    if (recent.length > 1 && best.score !== worst.score) parts.push(`Best on ${day(best)} with ${best.score}, hardest on ${day(worst)} with ${worst.score}.`);
    if (before.length) {
      const d = a - avg(before);
      parts.push(Math.abs(d) < 0.4 ? `About the same as the ${days} days before.` : d > 0 ? `That's up on the ${days} days before.` : `That's lower than the ${days} days before.`);
    }
    if (a <= 3.5 && recent.length >= 3) parts.push("That's been a hard stretch. If it goes on, a doctor or a counsellor is worth it, and I'll help you find the words.");
    return parts.join(" ");
  }

  /** How long the mood has been low, for the brain to notice. */
  lowRun(): number {
    let n = 0;
    for (const m of this.all.moods) {
      if (Date.now() - m.at > 21 * DAY || m.score > 4) break;
      n++;
    }
    return n;
  }
}
