import { randomBytes } from "node:crypto";

export function newId(prefix = ""): string {
  return prefix + Date.now().toString(36) + randomBytes(5).toString("hex");
}

export const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function isSlug(s: unknown): s is string {
  return typeof s === "string" && SLUG.test(s);
}

export function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 40) || "character"
  );
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

const levels = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type Level = keyof typeof levels;
const threshold = levels[(process.env.ADA_LOG as Level) || "info"] ?? 20;

/** The last warnings and errors, for Troubleshoot (newest last). */
export const recentProblems: { ts: number; level: "warn" | "error"; text: string }[] = [];
const keep = (level: "warn" | "error", a: unknown[]) => {
  recentProblems.push({ ts: Date.now(), level, text: a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ").slice(0, 400) });
  if (recentProblems.length > 200) recentProblems.splice(0, recentProblems.length - 200);
};

export const log = {
  debug: (...a: unknown[]) => threshold <= 10 && console.log("[ada]", ...a),
  info: (...a: unknown[]) => threshold <= 20 && console.log("[ada]", ...a),
  warn: (...a: unknown[]) => (keep("warn", a), threshold <= 30 && console.warn("[ada]", ...a)),
  error: (...a: unknown[]) => (keep("error", a), console.error("[ada]", ...a)),
};

/** Parse a server-sent-events stream into `data:` payloads. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, "");
      buf = buf.slice(idx + 1);
      if (line.startsWith("data:")) yield line.slice(5).trimStart();
    }
  }
  if (buf.startsWith("data:")) yield buf.slice(5).trimStart();
}

/** Pull the first JSON object or array out of a model reply. */
export function extractJson<T = unknown>(text: string): T | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const src = fenced ? fenced[1] : text;
  const start = src.search(/[[{]/);
  if (start < 0) return null;
  const open = src[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) {
      try {
        return JSON.parse(src.slice(start, i + 1)) as T;
      } catch {
        return null;
      }
    }
  }
  return null;
}
