import { join } from "node:path";
import type { MemoryItem, MemoryKind } from "../types.js";
import { JsonFile } from "../util/json-store.js";
import { clamp, log, newId } from "../util/misc.js";
import { cosine, LOCAL_EMBEDDER, localEmbed } from "./embed.js";

export interface Embedder {
  id: string;
  /** how alike this measure calls things that have nothing to do with each other (0 for most) */
  floor?: number;
  /** from here on two memories say the same thing */
  same?: number;
  embed(texts: string[]): Promise<number[][]>;
}

export const localEmbedder: Embedder = {
  id: LOCAL_EMBEDDER,
  embed: async (texts) => texts.map(localEmbed),
};

export interface RecallOptions {
  scopes: string[];
  k: number;
  /** Weights for relevance, recency and importance (Generative Agents style). */
  weights?: { relevance: number; recency: number; importance: number };
  /** Hours for recency to halve. */
  halfLifeHours?: number;
  minRelevance?: number;
  touch?: boolean;
}

export interface Recalled extends MemoryItem {
  score: number;
  relevance: number;
}

interface Shape {
  version: 1;
  items: MemoryItem[];
}

/**
 * Long-term memory. Items are scoped to "shared" (every character in a scene
 * can recall them) or "character:<id>" (private to one character). Retrieval
 * blends semantic relevance, recency and importance.
 */
export class MemoryStore {
  private file: JsonFile<Shape>;
  embedder: Embedder = localEmbedder;

  constructor(dataDir: string) {
    this.file = new JsonFile<Shape>(join(dataDir, "memory.json"), { version: 1, items: [] });
  }

  get items(): MemoryItem[] {
    return this.file.value.items;
  }

  setEmbedder(e: Embedder | undefined) {
    this.embedder = e ?? localEmbedder;
  }

  /** Embed texts with the current embedder (falls back to the local one). */
  embedTexts(texts: string[]): Promise<{ vecs: number[][]; id: string }> {
    return this.vectors(texts);
  }

  get embedderId(): string {
    return this.embedder.id;
  }

  private async vectors(texts: string[]): Promise<{ vecs: number[][]; id: string }> {
    try {
      return { vecs: await this.embedder.embed(texts), id: this.embedder.id };
    } catch (err) {
      log.warn(`embedder ${this.embedder.id} failed, using local: ${(err as Error).message}`);
      return { vecs: texts.map(localEmbed), id: LOCAL_EMBEDDER };
    }
  }

  /** Make sure every stored item has a vector from the current embedder. */
  async reindex(): Promise<number> {
    const stale = this.items.filter((m) => m.embedder !== this.embedder.id);
    for (let i = 0; i < stale.length; i += 64) {
      const batch = stale.slice(i, i + 64);
      const { vecs, id } = await this.vectors(batch.map((m) => m.text));
      batch.forEach((m, j) => {
        m.embedding = vecs[j];
        m.embedder = id;
      });
    }
    if (stale.length) this.file.touch();
    return stale.length;
  }

  /**
   * Store a memory. Near-duplicates in the same scope are merged instead:
   * the newer wording wins and importance keeps the higher value.
   */
  async add(input: { text: string; kind?: MemoryKind; scope: string; importance?: number; source?: string }): Promise<{ item: MemoryItem; merged: boolean }> {
    const text = input.text.trim().slice(0, 1000);
    const { vecs, id } = await this.vectors([text]);
    const vec = vecs[0];
    const now = Date.now();
    const twin = this.items
      .filter((m) => m.scope === input.scope && m.embedder === id)
      .map((m) => ({ m, s: cosine(m.embedding, vec) }))
      .sort((a, b) => b.s - a.s)[0];
    if (twin && twin.s > (id === this.embedder.id ? this.embedder.same ?? 0.9 : 0.9)) {
      twin.m.text = text;
      twin.m.embedding = vec;
      twin.m.importance = Math.max(twin.m.importance, clamp(Math.round(input.importance ?? 5), 1, 10));
      twin.m.lastAccessed = now;
      this.file.touch();
      return { item: twin.m, merged: true };
    }
    const item: MemoryItem = {
      id: newId("m_"),
      text,
      kind: input.kind ?? "fact",
      scope: input.scope,
      importance: clamp(Math.round(input.importance ?? 5), 1, 10),
      createdAt: now,
      lastAccessed: now,
      accessCount: 0,
      embedding: vec,
      embedder: id,
      source: input.source,
    };
    this.items.push(item);
    this.file.touch();
    return { item, merged: false };
  }

  async recall(query: string, o: RecallOptions): Promise<Recalled[]> {
    const pool = this.items.filter((m) => o.scopes.includes(m.scope));
    if (!pool.length) return [];
    const { vecs, id } = await this.vectors([query || " "]);
    const q = vecs[0];
    const w = o.weights ?? { relevance: 1.5, recency: 0.3, importance: 0.4 };
    const half = (o.halfLifeHours ?? 72) * 3600_000;
    const now = Date.now();
    const scored = pool.map((m) => {
      const floor = id === this.embedder.id ? this.embedder.floor ?? 0 : 0;
      const relevance = m.embedder === id ? Math.max(0, (cosine(m.embedding, q) - floor) / (1 - floor)) : 0;
      const recency = Math.pow(0.5, (now - m.lastAccessed) / half);
      const pinned = m.kind === "pinned" ? 0.4 : 0;
      const score = w.relevance * relevance + w.recency * recency + w.importance * (m.importance / 10) + pinned;
      return { ...m, score, relevance } as Recalled;
    });
    const out = scored
      .filter((m) => m.relevance >= (o.minRelevance ?? 0) || m.kind === "pinned")
      .sort((a, b) => b.score - a.score)
      .slice(0, o.k);
    if (o.touch !== false) {
      for (const r of out) {
        const live = this.items.find((m) => m.id === r.id);
        if (live) {
          live.lastAccessed = now;
          live.accessCount++;
        }
      }
      this.file.touch();
    }
    return out;
  }

  /** Remove the memory that best matches `query`, if it is a reasonable match. */
  async forgetMatching(query: string, scopes: string[]): Promise<MemoryItem | null> {
    const [best] = await this.recall(query, { scopes, k: 1, weights: { relevance: 1, recency: 0, importance: 0 }, touch: false });
    if (!best || best.relevance < 0.25) return null;
    this.remove(best.id);
    return best;
  }

  list(filter: { scope?: string; q?: string; kind?: string } = {}): MemoryItem[] {
    const q = filter.q?.toLowerCase();
    return this.items
      .filter((m) => (!filter.scope || m.scope === filter.scope) && (!filter.kind || m.kind === filter.kind) && (!q || m.text.toLowerCase().includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  get(id: string) {
    return this.items.find((m) => m.id === id);
  }

  async update(id: string, patch: Partial<Pick<MemoryItem, "text" | "importance" | "kind" | "scope">>): Promise<MemoryItem | null> {
    const m = this.get(id);
    if (!m) return null;
    if (typeof patch.text === "string" && patch.text.trim() && patch.text !== m.text) {
      m.text = patch.text.trim().slice(0, 1000);
      const { vecs, id: eid } = await this.vectors([m.text]);
      m.embedding = vecs[0];
      m.embedder = eid;
    }
    if (typeof patch.importance === "number") m.importance = clamp(Math.round(patch.importance), 1, 10);
    if (patch.kind && ["fact", "episode", "insight", "pinned"].includes(patch.kind)) m.kind = patch.kind;
    if (typeof patch.scope === "string" && /^(shared|character:[a-z0-9-]+)$/.test(patch.scope)) m.scope = patch.scope;
    this.file.touch();
    return m;
  }

  remove(id: string): boolean {
    const i = this.items.findIndex((m) => m.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    this.file.touch();
    return true;
  }

  clear(scope?: string): number {
    const before = this.items.length;
    this.file.value.items = scope ? this.items.filter((m) => m.scope !== scope) : [];
    this.file.touch();
    return before - this.items.length;
  }

  /** Export without vectors: portable between embedders and easy to read. */
  export() {
    return { version: 1, exportedAt: new Date().toISOString(), items: this.items.map(({ embedding, embedder, ...rest }) => rest) };
  }

  async import(data: any): Promise<number> {
    const items = Array.isArray(data?.items) ? data.items : [];
    let n = 0;
    for (const it of items.slice(0, 5000)) {
      if (typeof it?.text !== "string" || typeof it?.scope !== "string") continue;
      if (!/^(shared|character:[a-z0-9-]+)$/.test(it.scope)) continue;
      await this.add({ text: it.text, scope: it.scope, kind: it.kind, importance: it.importance, source: "import" });
      n++;
    }
    return n;
  }

  /** How many items were added since a timestamp, per scope (drives reflection). */
  countSince(ts: number, scope: string) {
    return this.items.filter((m) => m.scope === scope && m.createdAt > ts && m.kind !== "insight").length;
  }

  flush() {
    this.file.flush();
  }
}
