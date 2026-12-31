/**
 * Everything ever said, kept and findable: ADA's own conversations and the chats you brought in from
 * elsewhere. Cut into short stretches, each with its meaning beside it, so a question finds what was
 * said about it a year ago in other words.
 */
import { cover } from "../check/guard.js";
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, closeSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tokens } from "../memory/embed.js";
import type { Chat, ChatTurn } from "./imports.js";
import { DIM, pack } from "./meaning.js";

export interface Stretch {
  /** which chat, its title and where it came from */
  chat: string;
  title: string;
  from: string;
  at: number;
  text: string;
}
export interface Found extends Stretch { score: number }
export interface Source { from: string; chats: number; stretches: number; first: number; last: number }

/** A chat as stretches of a few turns, long enough to mean something and short enough to be exact. */
export function cut(c: Chat, size = 700): Stretch[] {
  const out: Stretch[] = [];
  let text = "", at = 0, n = 0;
  const push = () => {
    if (text.trim().length > 24) out.push({ chat: c.id, title: c.title.slice(0, 120), from: c.from, at, text: cover(text.trim()) });
    text = "";
    n = 0;
  };
  let last = 0;
  for (const t of c.turns) {
    // a long silence is a new subject
    if (text && (t.at - last > 6 * 3600_000 || text.length + t.text.length > size * 1.4 || n >= 6)) push();
    if (!text) at = t.at;
    last = t.at;
    const who = c.from === "Notes" ? "" : `${t.name || (t.who === "you" ? "You" : c.from === "ADA" ? "ADA" : c.from)}: `;
    let rest = who + t.text;
    while (rest.length > size * 1.6) {
      const stop = Math.max(rest.lastIndexOf(". ", size), rest.lastIndexOf("\n", size));
      const to = stop > size * 0.4 ? stop + 1 : size;
      text += (text ? "\n" : "") + rest.slice(0, to);
      push();
      at = t.at;
      rest = rest.slice(to);
    }
    text += (text ? "\n" : "") + rest;
    n++;
  }
  push();
  return out;
}

export class Library {
  private dir: string;
  private rows: { chat: number; at: number; pos: number; len: number }[] = [];
  private chats: { id: string; title: string; from: string; turns: number; until: number }[] = [];
  private byId = new Map<string, number>();
  private vecs = new Int8Array(DIM * 1024);
  private words = new Map<string, number[]>();
  private made = 0;
  /** stretches written but not yet given a meaning */
  waiting: { row: number; text: string }[] = [];

  constructor(dataDir: string) {
    this.dir = join(dataDir, "mind");
    mkdirSync(this.dir, { recursive: true });
    this.load();
  }
  private f = (n: string) => join(this.dir, n);
  get count() {
    return this.rows.length;
  }
  get ready() {
    return this.made;
  }

  private load() {
    try {
      this.chats = existsSync(this.f("chats.json")) ? JSON.parse(readFileSync(this.f("chats.json"), "utf8")) : [];
    } catch {
      this.chats = [];
    }
    this.chats.forEach((c, i) => this.byId.set(c.id, i));
    if (!existsSync(this.f("said.jsonl"))) return;
    const b = readFileSync(this.f("said.jsonl"));
    let from = 0;
    for (let i = b.indexOf(10); i >= 0; from = i + 1, i = b.indexOf(10, from)) {
      try {
        const [chat, at, text] = JSON.parse(b.toString("utf8", from, i));
        this.index(this.rows.push({ chat, at, pos: from, len: i - from }) - 1, text);
      } catch {
        // a torn line keeps its place, so meanings stay beside their words
        this.rows.push({ chat: -1, at: 0, pos: from, len: 0 });
      }
    }
    if (existsSync(this.f("meanings.bin"))) {
      const v = readFileSync(this.f("meanings.bin"));
      this.made = Math.min(this.rows.length, Math.floor(v.length / DIM));
      this.vecs = new Int8Array(Math.max(1024, Math.ceil(this.rows.length * 1.3)) * DIM);
      this.vecs.set(new Int8Array(v.buffer, v.byteOffset, this.made * DIM));
    }
    for (let i = this.made; i < this.rows.length; i++) this.waiting.push({ row: i, text: this.text(i)?.text ?? "" });
  }
  private index(row: number, text: string) {
    for (const w of new Set(tokens(text))) {
      const l = this.words.get(w);
      if (l) l.push(row);
      else this.words.set(w, [row]);
    }
  }
  private text(row: number): Stretch | null {
    const r = this.rows[row], c = r && this.chats[r.chat];
    if (!r?.len || !c) return null;
    const fd = openSync(this.f("said.jsonl"), "r");
    try {
      const b = Buffer.alloc(r.len);
      readSync(fd, b, 0, r.len, r.pos);
      return { chat: c.id, title: c.title, from: c.from, at: r.at, text: JSON.parse(b.toString("utf8"))[2] };
    } catch {
      return null;
    } finally {
      closeSync(fd);
    }
  }

  /** Add a chat, or what is new in one it already has. Returns how many stretches were added. */
  add(c: Chat): number {
    let n = this.byId.get(c.id);
    if (n === undefined) {
      n = this.chats.push({ id: c.id, title: c.title.slice(0, 160), from: c.from, turns: 0, until: 0 }) - 1;
      this.byId.set(c.id, n);
    }
    const known = this.chats[n], fresh = c.turns.filter((t) => t.at > known.until);
    if (!fresh.length) return 0;
    known.until = Math.max(...fresh.map((t) => t.at));
    known.turns += fresh.length;
    const cutUp = cut({ ...c, turns: fresh });
    let pos = existsSync(this.f("said.jsonl")) ? statSync(this.f("said.jsonl")).size : 0, out = "";
    for (const s of cutUp) {
      const line = JSON.stringify([n, s.at, s.text]), len = Buffer.byteLength(line);
      const row = this.rows.push({ chat: n, at: s.at, pos, len }) - 1;
      pos += len + 1;
      out += line + "\n";
      this.index(row, s.text);
      this.waiting.push({ row, text: s.text });
    }
    if (out) appendFileSync(this.f("said.jsonl"), out, { mode: 0o600 });
    this.saveChats();
    return cutUp.length;
  }
  private saveChats() {
    writeFileSync(this.f("chats.tmp"), JSON.stringify(this.chats), { mode: 0o600 });
    renameSync(this.f("chats.tmp"), this.f("chats.json"));
  }

  /** The next stretches that need a meaning, and where to put them once they have one. */
  next(n: number): { row: number; text: string }[] {
    return this.waiting.slice(0, n);
  }
  give(batch: { row: number }[], vecs: ArrayLike<number>[]) {
    if (!batch.length || batch[0].row !== this.made) return;
    const need = (this.made + batch.length) * DIM;
    if (need > this.vecs.length) {
      const big = new Int8Array(Math.ceil(need * 1.5));
      big.set(this.vecs.subarray(0, this.made * DIM));
      this.vecs = big;
    }
    const at = this.made * DIM;
    vecs.forEach((v, i) => this.vecs.set(pack(v), at + i * DIM));
    appendFileSync(this.f("meanings.bin"), Buffer.from(this.vecs.buffer, at, batch.length * DIM), { mode: 0o600 });
    this.made += batch.length;
    this.waiting.splice(0, batch.length);
  }

  /** What was said about this, by meaning and by words together, the best first. */
  search(q: string, meaning: ArrayLike<number> | null, k = 6, only?: { from?: string; before?: number; after?: number; not?: string }): Found[] {
    const score = new Map<number, number>(), N = this.rows.length;
    if (!N) return [];
    if (meaning) {
      const v = pack(meaning), top: [number, number][] = [];
      let floor = -1;
      let vv = 0;
      for (let i = 0; i < DIM; i++) vv += v[i] * v[i];
      for (let r = 0; r < this.made; r++) {
        let s = 0, n = 0;
        const at = r * DIM;
        for (let i = 0; i < DIM; i++) { const x = this.vecs[at + i]; s += x * v[i]; n += x * x; }
        s /= Math.sqrt(vv * n) || 1;
        if (s > floor) {
          top.push([r, s]);
          if (top.length > 220) { top.sort((a, b) => b[1] - a[1]); top.length = 110; floor = top[109][1]; }
        }
      }
      // this model calls unrelated things about 0.45 alike: only what is above that counts
      for (const [r, s] of top) score.set(r, Math.max(0, (s - 0.45) / 0.55) * 1.6);
    }
    const ws = [...new Set(tokens(q))], hits = new Map<number, number>();
    for (const w of ws) {
      const l = this.words.get(w);
      if (!l || l.length > N * 0.4 + 5) continue;
      const rare = Math.log(1 + N / l.length);
      for (const r of l) hits.set(r, (hits.get(r) ?? 0) + rare);
    }
    const most = ws.reduce((n, w) => n + (this.words.has(w) ? Math.log(1 + N / this.words.get(w)!.length) : 1), 0) || 1;
    for (const [r, s] of hits) score.set(r, (score.get(r) ?? 0) + (s / most) * 0.9);
    const now = Date.now(), out: Found[] = [], seen = new Map<string, number>();
    for (const [r, s] of [...score].sort((a, b) => b[1] - a[1]).slice(0, 240)) {
      const row = this.rows[r], c = this.chats[row.chat];
      if (!c || (only?.from && c.from.toLowerCase() !== only.from.toLowerCase()) || (only?.before && row.at > only.before) || (only?.after && row.at < only.after) || (only?.not && c.id === only.not)) continue;
      // two stretches from one chat at most
      if ((seen.get(c.id) ?? 0) >= 2) continue;
      const t = this.text(r);
      if (!t) continue;
      seen.set(c.id, (seen.get(c.id) ?? 0) + 1);
      out.push({ ...t, score: s * (0.88 + 0.12 * Math.exp(-(now - row.at) / (200 * 86_400_000))) });
      if (out.length >= k * 2) break;
    }
    return out.sort((a, b) => b.score - a.score).slice(0, k);
  }

  sources(): Source[] {
    const by = new Map<string, Source>();
    this.chats.forEach((c) => {
      const s = by.get(c.from) ?? { from: c.from, chats: 0, stretches: 0, first: Infinity, last: 0 };
      s.chats++;
      by.set(c.from, s);
    });
    for (const r of this.rows) {
      const s = by.get(this.chats[r.chat]?.from ?? "");
      if (!s) continue;
      s.stretches++;
      if (r.at) (s.first = Math.min(s.first, r.at)), (s.last = Math.max(s.last, r.at));
    }
    return [...by.values()].filter((s) => s.chats).sort((a, b) => b.stretches - a.stretches);
  }
  list(from: string, limit = 60) {
    return this.chats.filter((c) => c.from === from).sort((a, b) => b.until - a.until).slice(0, limit);
  }
  /** Walk every stretch, oldest first (for learning, and for the training file). */
  *all(): Generator<Stretch> {
    for (let i = 0; i < this.rows.length; i++) {
      const t = this.text(i);
      if (t) yield t;
    }
  }
  /** Forget everything that came from one place (or one chat): its words leave the disk, not just the list. */
  forget(which: { from?: string; chat?: string }) {
    const gone = new Set<number>();
    this.chats.forEach((c, i) => ((which.from && c.from === which.from) || (which.chat && c.id === which.chat)) && gone.add(i));
    if (!gone.size) return 0;
    const keep = this.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.len && !gone.has(r.chat)), made = keep.filter(({ i }) => i < this.made).length;
    const ids = new Map<number, number>(), chats = this.chats.filter((_, i) => !gone.has(i) && (ids.set(i, ids.size), true));
    const src = existsSync(this.f("said.jsonl")) ? readFileSync(this.f("said.jsonl")) : Buffer.alloc(0);
    const vec = Buffer.alloc(made * DIM);
    let out = "", m = 0;
    for (const { r, i } of keep) {
      const j = JSON.parse(src.toString("utf8", r.pos, r.pos + r.len));
      out += JSON.stringify([ids.get(j[0]), j[1], j[2]]) + "\n";
      if (i < this.made) Buffer.from(this.vecs.buffer, i * DIM, DIM).copy(vec, m++ * DIM);
    }
    writeFileSync(this.f("said.tmp"), out, { mode: 0o600 });
    writeFileSync(this.f("meanings.tmp"), vec, { mode: 0o600 });
    renameSync(this.f("said.tmp"), this.f("said.jsonl"));
    renameSync(this.f("meanings.tmp"), this.f("meanings.bin"));
    this.chats = chats;
    this.saveChats();
    this.rows = [];
    this.byId.clear();
    this.words.clear();
    this.waiting = [];
    this.made = 0;
    this.load();
    return gone.size;
  }
  clear() {
    for (const f of ["said.jsonl", "meanings.bin", "chats.json"]) rmSync(this.f(f), { force: true });
    this.rows = [];
    this.chats = [];
    this.byId.clear();
    this.words.clear();
    this.waiting = [];
    this.made = 0;
  }
}
export type { Chat, ChatTurn };
