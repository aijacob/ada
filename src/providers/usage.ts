/**
 * Token usage, per day and per brain: what each API brain was sent and wrote back, and how much
 * of the prompt came from its cache. Brains on this computer (Ollama, LM Studio) are counted too,
 * marked as local, since they cost nothing. Kept for 90 days in usage.json next to ADA's data.
 */
import { join } from "node:path";
import { JsonFile } from "../util/json-store.js";

export interface Tokens {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export interface UsageRow extends Required<Tokens> {
  calls: number;
}

interface Day {
  [brain: string]: UsageRow & { label: string; local: boolean };
}

interface Stored {
  days: Record<string, Day>;
}

export interface UsageSummary {
  today: UsageRow & { api: number };
  week: UsageRow & { api: number };
  month: UsageRow & { api: number };
  brains: { id: string; label: string; local: boolean; today: UsageRow; month: UsageRow }[];
  daily: { day: string; api: number; local: number }[];
  limit: number;
}

const empty = (): UsageRow => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 });
const add = (a: UsageRow, b: Partial<UsageRow>) => {
  a.input += b.input ?? 0;
  a.output += b.output ?? 0;
  a.cacheRead += b.cacheRead ?? 0;
  a.cacheWrite += b.cacheWrite ?? 0;
  a.calls += b.calls ?? 0;
};
/** Everything the brain read and wrote, cached prompt included. */
export const total = (r: Tokens) => r.input + r.output + (r.cacheRead ?? 0) + (r.cacheWrite ?? 0);

/** The local calendar day, "2026-12-18". */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export class UsageLog {
  private file: JsonFile<Stored> | null;
  private mem: Stored = { days: {} };
  /** A daily token budget for API brains (0: none); the meter shows how much of it is used. */
  limit = 0;
  private listeners = new Set<() => void>();

  constructor(dataDir?: string) {
    this.file = dataDir ? new JsonFile<Stored>(join(dataDir, "usage.json"), { days: {} }, 2000) : null;
  }

  private get store(): Stored {
    return this.file ? this.file.value : this.mem;
  }

  /** Count one brain call. */
  record(brain: { id: string; label: string; local: boolean }, t: Tokens, now = new Date()): void {
    if (!t || (!t.input && !t.output && !t.cacheRead && !t.cacheWrite)) return;
    const key = dayKey(now);
    const day = (this.store.days[key] ??= {});
    const row = (day[brain.id] ??= { ...empty(), label: brain.label, local: brain.local });
    row.label = brain.label;
    add(row, { ...t, calls: 1 });
    this.prune(now);
    this.file?.touch();
    for (const fn of this.listeners) fn();
  }

  /** Called after each counted call (the server tells open windows). */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private prune(now: Date) {
    const oldest = dayKey(new Date(now.getTime() - 90 * 86_400_000));
    for (const k of Object.keys(this.store.days)) if (k < oldest) delete this.store.days[k];
  }

  summary(now = new Date()): UsageSummary {
    const sum = (days: number) => {
      const r = { ...empty(), api: 0 };
      for (let i = 0; i < days; i++) {
        const day = this.store.days[dayKey(new Date(now.getTime() - i * 86_400_000))] ?? {};
        for (const row of Object.values(day)) {
          add(r, row);
          if (!row.local) r.api += total(row);
        }
      }
      return r;
    };
    const brains = new Map<string, UsageSummary["brains"][number]>();
    for (let i = 0; i < 30; i++) {
      const key = dayKey(new Date(now.getTime() - i * 86_400_000));
      for (const [id, row] of Object.entries(this.store.days[key] ?? {})) {
        const b = brains.get(id) ?? { id, label: row.label, local: row.local, today: empty(), month: empty() };
        add(b.month, row);
        if (i === 0) add(b.today, row);
        brains.set(id, b);
      }
    }
    const daily: UsageSummary["daily"] = [];
    for (let i = 13; i >= 0; i--) {
      const key = dayKey(new Date(now.getTime() - i * 86_400_000));
      let api = 0,
        local = 0;
      for (const row of Object.values(this.store.days[key] ?? {})) row.local ? (local += total(row)) : (api += total(row));
      daily.push({ day: key, api, local });
    }
    return {
      today: sum(1),
      week: sum(7),
      month: sum(30),
      brains: [...brains.values()].sort((a, b) => total(b.month) - total(a.month)),
      daily,
      limit: this.limit,
    };
  }

  flush(): void {
    this.file?.flush();
  }
}

/** The one log the brains report to (set up by the server; counts in memory until then). */
export const usage: { log: UsageLog } = { log: new UsageLog() };
