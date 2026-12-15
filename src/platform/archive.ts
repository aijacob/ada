import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tokens } from "../memory/embed.js";
import type { Turn } from "../types.js";
import { isSlug } from "../util/misc.js";

export interface ArchivedTurn extends Turn {
  scene: string;
}

/**
 * Every conversation, kept in full and searchable. The live session folds old
 * turns into a summary to stay small; the archive never forgets them.
 */
export class Archive {
  private dir: string;
  private seen = new Map<string, Set<string>>();

  constructor(dataDir: string) {
    this.dir = join(dataDir, "transcripts");
    mkdirSync(this.dir, { recursive: true });
  }

  private file(scene: string) {
    return join(this.dir, `${isSlug(scene) ? scene : "default"}.jsonl`);
  }

  private keys(scene: string): Set<string> {
    let s = this.seen.get(scene);
    if (!s) {
      s = new Set(this.read(scene, 400).map((t) => `${t.id}|${t.speaker}|${t.ts}`));
      this.seen.set(scene, s);
    }
    return s;
  }

  /** Append any turns not archived yet. */
  sync(scene: string, turns: Turn[]) {
    const seen = this.keys(scene);
    const fresh = turns.filter((t) => !seen.has(`${t.id}|${t.speaker}|${t.ts}`));
    if (!fresh.length) return;
    for (const t of fresh) seen.add(`${t.id}|${t.speaker}|${t.ts}`);
    if (seen.size > 2000) this.seen.delete(scene);
    appendFileSync(this.file(scene), fresh.map((t) => JSON.stringify({ id: t.id, speaker: t.speaker, text: t.text, ts: t.ts })).join("\n") + "\n");
  }

  read(scene: string, limit = 200): ArchivedTurn[] {
    const f = this.file(scene);
    if (!existsSync(f)) return [];
    const out: ArchivedTurn[] = [];
    for (const l of readFileSync(f, "utf8").trim().split("\n").slice(-limit)) {
      try {
        out.push({ ...JSON.parse(l), scene });
      } catch {
        /* torn line */
      }
    }
    return out;
  }

  sessions(): { scene: string; turns: number; last: number; preview: string }[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".jsonl"))
      .map((f) => {
        const scene = f.slice(0, -6);
        const all = this.read(scene, 100000);
        const last = all[all.length - 1];
        return { scene, turns: all.length, last: last?.ts ?? 0, preview: last?.text.slice(0, 120) ?? "" };
      })
      .sort((a, b) => b.last - a.last);
  }

  /** Keyword search across every conversation, best matches first. */
  search(q: string, limit = 30): (ArchivedTurn & { score: number })[] {
    const want = new Set(tokens(q));
    const phrase = q.trim().toLowerCase();
    if (!want.size && !phrase) return [];
    const hits: (ArchivedTurn & { score: number })[] = [];
    for (const s of this.sessions()) {
      for (const t of this.read(s.scene, 100000)) {
        const got = tokens(t.text);
        let score = 0;
        for (const w of got) if (want.has(w)) score += 1;
        if (phrase.length > 2 && t.text.toLowerCase().includes(phrase)) score += 3;
        if (score > 0) hits.push({ ...t, score: score / Math.sqrt(got.length + 4) });
      }
    }
    return hits.sort((a, b) => b.score - a.score || b.ts - a.ts).slice(0, limit);
  }
}
