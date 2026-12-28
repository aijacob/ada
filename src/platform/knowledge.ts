import { join } from "node:path";
import { cosine } from "../memory/embed.js";
import { JsonFile } from "../util/json-store.js";
import { newId, truncate } from "../util/misc.js";

export interface KnowledgeDoc {
  id: string;
  title: string;
  source: string;
  addedAt: number;
  chars: number;
  chunks: number;
}
interface Chunk {
  id: string;
  docId: string;
  n: number;
  text: string;
  embedding: number[];
  embedder: string;
}
export interface KnowledgeHit {
  docId: string;
  title: string;
  n: number;
  text: string;
  score: number;
}

type Embed = (texts: string[]) => Promise<{ vecs: number[][]; id: string }>;

/** Strip markup so HTML pages and markdown read as plain prose. */
export function plainText(raw: string, kind = ""): string {
  let t = raw.replace(/\r\n?/g, "\n");
  if (/html?/.test(kind) || /^\s*<(!doctype|html|body|div|p)\b/i.test(t)) {
    t = t
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  return t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/** Split into ~900 character chunks on paragraph and sentence boundaries, with a little overlap. */
export function chunkText(text: string, size = 900, overlap = 120): string[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  const push = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = cur.length > overlap ? cur.slice(-overlap) : "";
  };
  for (const p of paras) {
    const pieces = p.length > size ? p.match(/[^.!?]+[.!?]*\s*/g) ?? [p] : [p];
    for (const piece of pieces) {
      if ((cur + "\n" + piece).length > size && cur.length > overlap) push();
      cur += (cur ? (pieces.length > 1 ? "" : "\n\n") : "") + piece;
      while (cur.length > size * 1.5) {
        out.push(cur.slice(0, size));
        cur = cur.slice(size - overlap);
      }
    }
  }
  if (cur.trim() && (!out.length || !out[out.length - 1].endsWith(cur.trim()))) out.push(cur.trim());
  return out;
}

/**
 * The knowledge base: documents the user hands ADA. Chunked and embedded, so
 * characters can search them and cite the source in their answers.
 */
export class Knowledge {
  private file: JsonFile<{ docs: KnowledgeDoc[]; chunks: Chunk[] }>;

  constructor(dataDir: string, private embed: Embed) {
    this.file = new JsonFile(join(dataDir, "knowledge.json"), { docs: [], chunks: [] }, 500);
  }

  list(): KnowledgeDoc[] {
    return [...this.file.value.docs].sort((a, b) => b.addedAt - a.addedAt);
  }

  get count() {
    return this.file.value.docs.length;
  }

  async add(x: { title: string; text: string; source?: string; kind?: string }): Promise<KnowledgeDoc> {
    const text = plainText(x.text, x.kind);
    if (text.length < 20) throw Object.assign(new Error("That document has no readable text."), { status: 400 });
    if (text.length > 2_000_000) throw Object.assign(new Error("That document is too large (2 MB of text at most)."), { status: 413 });
    const parts = chunkText(text);
    const { vecs, id: embedder } = await this.embed(parts);
    const doc: KnowledgeDoc = { id: newId("k_"), title: truncate(x.title.trim() || "Untitled", 120), source: truncate(x.source ?? "pasted", 400), addedAt: Date.now(), chars: text.length, chunks: parts.length };
    this.file.value.docs.push(doc);
    parts.forEach((p, n) => this.file.value.chunks.push({ id: newId("c_"), docId: doc.id, n, text: p, embedding: vecs[n], embedder }));
    this.file.touch();
    return doc;
  }

  remove(id: string): boolean {
    const v = this.file.value;
    const before = v.docs.length;
    v.docs = v.docs.filter((d) => d.id !== id);
    v.chunks = v.chunks.filter((c) => c.docId !== id);
    this.file.touch();
    return v.docs.length < before;
  }

  /** Re-embed chunks made by a different embedder (after the embedding model changes). */
  async reindex(current: string): Promise<number> {
    const stale = this.file.value.chunks.filter((c) => c.embedder !== current);
    for (let i = 0; i < stale.length; i += 64) {
      const batch = stale.slice(i, i + 64);
      const { vecs, id } = await this.embed(batch.map((c) => c.text));
      batch.forEach((c, j) => ((c.embedding = vecs[j]), (c.embedder = id)));
    }
    if (stale.length) this.file.touch();
    return stale.length;
  }

  async search(query: string, k = 5, minScore = 0.12): Promise<KnowledgeHit[]> {
    const v = this.file.value;
    if (!v.chunks.length || !query.trim()) return [];
    const { vecs, id } = await this.embed([query]);
    const q = vecs[0];
    const titles = new Map(v.docs.map((d) => [d.id, d.title]));
    return v.chunks
      .filter((c) => c.embedder === id)
      .map((c) => ({ docId: c.docId, title: titles.get(c.docId) ?? "?", n: c.n, text: c.text, score: id.startsWith("bge-") ? Math.max(0, (cosine(q, c.embedding) - 0.5) * 2) : cosine(q, c.embedding) }))
      .filter((h) => h.score >= minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }

  flush() {
    this.file.flush();
  }
}
