import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, join, resolve, sep } from "node:path";

/** Never read or open these, even inside an allowed folder. */
const SECRET =
  /(^|[\\/])(\.env(\.[\w.-]+)?|[^\\/]*\.(pem|key|p12|pfx|kdbx|keychain|ovpn|ppk)|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|credentials(\.json)?|[^\\/]*(password|passwd|secret|token)[^\\/]*|wallet\.dat|Login Data|Cookies)($|[\\/])/i;

const TEXT_EXT = new Set(
  ".txt .md .markdown .csv .tsv .json .jsonl .yaml .yml .toml .ini .log .xml .html .htm .css .js .mjs .cjs .ts .tsx .jsx .py .rb .go .rs .java .kt .c .h .cpp .cs .php .sql .sh .ps1 .bat .srt .vtt .tex .rtf".split(" "),
);

export interface Found {
  path: string;
  name: string;
  folder: boolean;
  size: number;
  modified: number;
}

export function expand(p: string): string {
  const t = p.trim().replace(/^["']|["']$/g, "");
  if (t === "~") return homedir();
  if (t.startsWith("~/") || t.startsWith("~\\")) return join(homedir(), t.slice(2));
  return t;
}

const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);

/** Resolve a path and confirm it sits inside one of the allowed folders. */
export function allowed(p: string, roots: string[]): string {
  const abs = resolve(expand(p));
  if (!existsSync(abs)) throw new Error(`I can't find ${p}`);
  const real = realpathSync(abs);
  if (SECRET.test(real)) throw new Error("that looks like a secrets file, so I won't touch it");
  const ok = roots
    .map((r) => {
      try {
        return realpathSync(resolve(expand(r)));
      } catch {
        return null;
      }
    })
    .filter((r): r is string => !!r)
    .some((r) => norm(real) === norm(r) || norm(real).startsWith(norm(r.endsWith(sep) ? r : r + sep)));
  if (!ok) throw new Error("that is outside the folders you've let me use (Settings → Hands)");
  return real;
}

export function findFiles(query: string, roots: string[], opts: { limit?: number; folderHint?: string } = {}): Found[] {
  const words = query
    .toLowerCase()
    .replace(/\b(the|my|a|an|file|files|document|folder|called|named)\b/g, " ")
    .split(/[^\p{L}\p{N}.]+/u)
    .filter((w) => w.length > 1);
  if (!words.length) return [];
  const starts = opts.folderHint ? roots.filter((r) => basename(r).toLowerCase().includes(opts.folderHint!.toLowerCase())) : roots;
  const queue: { dir: string; depth: number }[] = (starts.length ? starts : roots).map((r) => ({ dir: resolve(expand(r)), depth: 0 }));
  const hits: (Found & { score: number })[] = [];
  let scanned = 0;
  while (queue.length && scanned < 25000) {
    const { dir, depth } = queue.shift()!;
    let entries: import("node:fs").Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      scanned++;
      if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "$RECYCLE.BIN") continue;
      const full = join(dir, e.name);
      if (SECRET.test(full)) continue;
      const name = e.name.toLowerCase();
      const matched = words.filter((w) => name.includes(w)).length;
      if (matched === words.length || (words.length > 2 && matched >= words.length - 1)) {
        try {
          const st = statSync(full);
          const exact = name.replace(extname(name), "") === words.join(" ") ? 2 : 0;
          hits.push({ path: full, name: e.name, folder: e.isDirectory(), size: st.size, modified: st.mtimeMs, score: matched + exact + st.mtimeMs / 1e14 });
        } catch {
          /* unreadable */
        }
      }
      if (e.isDirectory() && depth < 6) queue.push({ dir: full, depth: depth + 1 });
    }
  }
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 8)
    .map(({ score, ...f }) => f);
}

export function listFolder(p: string, roots: string[]): Found[] {
  const dir = allowed(p, roots);
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith(".") && !SECRET.test(join(dir, e.name)))
    .map((e) => {
      const full = join(dir, e.name);
      let st = { size: 0, mtimeMs: 0 };
      try {
        st = statSync(full);
      } catch {
        /* ignore */
      }
      return { path: full, name: e.name, folder: e.isDirectory(), size: st.size, modified: st.mtimeMs };
    })
    .sort((a, b) => b.modified - a.modified)
    .slice(0, 40);
}

export async function readText(p: string, roots: string[], max = 6000): Promise<string> {
  const file = allowed(p, roots);
  const ext = extname(file).toLowerCase();
  if (!TEXT_EXT.has(ext)) throw new Error(`I can open ${ext || "that"} files but I can't read them aloud yet`);
  const st = statSync(file);
  if (st.size > 2_000_000) throw new Error("that file is too large to read");
  const text = await readFile(file, "utf8");
  return text.length > max ? text.slice(0, max) + `\n… (${Math.round(text.length / 1000)}k characters in total)` : text;
}

export const human = (f: Found) => {
  const when = new Date(f.modified).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const size = f.folder ? "folder" : f.size > 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} KB`;
  return `${f.name} (${size}, ${when}) at ${f.path}`;
};
