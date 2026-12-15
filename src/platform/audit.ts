import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { truncate } from "../util/misc.js";

export interface AuditEntry {
  ts: number;
  /** tool | approval | command | automation | mcp | terminal | system */
  kind: string;
  /** who acted: a character id, "user", "scheduler" */
  actor: string;
  name: string;
  args?: unknown;
  result?: string;
  ok: boolean;
}

const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|authorization/i;

function scrub(v: unknown, depth = 0): unknown {
  if (depth > 4) return "…";
  if (typeof v === "string") return truncate(v, 400);
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => scrub(x, depth + 1));
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = SECRET_KEY.test(k) ? "••••" : scrub(x, depth + 1);
    return out;
  }
  return v;
}

/**
 * The audit trail: every tool ADA uses, every approval, every automation run,
 * appended to audit.jsonl in the data folder. Secrets in arguments are masked.
 */
export class AuditLog {
  private path: string;
  private recent: AuditEntry[] = [];

  constructor(dataDir: string) {
    this.path = join(dataDir, "audit.jsonl");
    if (existsSync(this.path)) {
      const lines = readFileSync(this.path, "utf8").trim().split("\n").slice(-2000);
      for (const l of lines) {
        try {
          this.recent.push(JSON.parse(l));
        } catch {
          /* skip a torn line */
        }
      }
    }
  }

  record(e: Omit<AuditEntry, "ts"> & { ts?: number }): AuditEntry {
    const entry: AuditEntry = { ts: e.ts ?? Date.now(), kind: e.kind, actor: e.actor, name: e.name, args: scrub(e.args), result: e.result === undefined ? undefined : truncate(e.result, 600), ok: e.ok };
    this.recent.push(entry);
    if (this.recent.length > 2000) this.recent.splice(0, this.recent.length - 2000);
    try {
      appendFileSync(this.path, JSON.stringify(entry) + "\n");
    } catch {
      /* the trail is best effort; never break a turn over it */
    }
    return entry;
  }

  list(o: { limit?: number; q?: string; kind?: string } = {}): AuditEntry[] {
    const q = o.q?.toLowerCase();
    return this.recent
      .filter((e) => (!o.kind || e.kind === o.kind) && (!q || JSON.stringify(e).toLowerCase().includes(q)))
      .slice(-(o.limit ?? 200))
      .reverse();
  }
}
